// v1196 — cobrança Bradesco pelo ERP: emitir boleto (registro), alterar vencimento/valor, abatimento, baixa, protesto
//   e sustação. Cada pedido vira uma instrução PENDENTE; "Gerar remessa" junta as pendentes num arquivo CNAB 400 no
//   padrão do KM (lib/cnabBradesco) e o retorno do banco confirma ou rejeita (lib/finRetorno).
import { prisma } from "@/lib/prisma";
import { gerarRemessa, nomeRemessa, dvNossoNumero, CONTA_PADRAO } from "@/lib/cnabBradesco";
import { dataUTC, mesDe } from "@/lib/finTitulos";
import { nfDaConta } from "@/lib/finRetorno";

const K_CFG = "COBRANCA|BRADESCO";
export const TIPOS = {
  REGISTRO: { oc: "01", nome: "Emitir boleto (registro)", confirma: ["02"] },
  BAIXA: { oc: "02", nome: "Baixar / cancelar boleto", confirma: ["09", "10"] },
  ABATIMENTO: { oc: "04", nome: "Conceder abatimento", confirma: ["12"] },
  CANC_ABATIMENTO: { oc: "05", nome: "Cancelar abatimento", confirma: ["13"] },
  VENCIMENTO: { oc: "06", nome: "Alterar vencimento", confirma: ["14"] },
  PROTESTO: { oc: "09", nome: "Protestar", confirma: ["19"] },
  SUSTAR: { oc: "18", nome: "Sustar protesto e baixar", confirma: ["20", "09", "10"] },
  VALOR: { oc: "31", nome: "Alterar valor", confirma: ["33"] },
};
export const REJEICAO = ["03", "24", "27", "30", "32"];
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const so = (s) => String(s || "").replace(/\D/g, "");
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const dISO = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

export async function configCobranca() {
  const c = await prisma.finConfig.findUnique({ where: { chave: K_CFG } }).catch(() => null);
  let v = {}; try { v = JSON.parse(c?.valor || "{}"); } catch {}
  // nosso número do ERP numa faixa própria (o KM está em ~15.6 mil) · remessa continua a numeração do KM (MX0000163 em 27/11/2026)
  const base = { proxNossoNumero: 100000, proxRemessa: 164, ...v };
  // v1324 — KM e ERP usam a MESMA numeração de remessa no Bradesco (cabeçalho MX0000nnn): número repetido = "remessa já processada".
  //   A próxima é sempre maior que a última do ERP e a última do KM importada (Contas a receber › Remessas).
  const km = await prisma.finRemessa.findMany({ select: { sequencia: true, nome: true, dataArquivo: true } }).catch(() => []);
  const ultKm = km.map((r) => ({ ...r, n: Number(String(r.sequencia || "").replace(/\D/g, "")) || 0 })).sort((a, b) => b.n - a.n)[0] || null;
  const ultErp = await prisma.boletoRemessa.findFirst({ orderBy: { sequencial: "desc" }, select: { sequencial: true } }).catch(() => null);
  base.proxRemessa = Math.max(Number(base.proxRemessa) || 0, (ultKm?.n || 0) + 1, (ultErp?.sequencial || 0) + 1);
  base.ultimaKm = ultKm ? { n: ultKm.n, nome: ultKm.nome, data: ultKm.dataArquivo } : null;
  return base;
}
export async function salvarConfig(p) {
  const atual = await configCobranca();
  const v = { ...atual };
  if (p.proxNossoNumero != null) { const n = Number(so(p.proxNossoNumero)); if (!(n > 0 && n < 1e11)) return { error: "Nosso número inválido." }; v.proxNossoNumero = n; }
  if (p.proxRemessa != null) { const n = Number(so(p.proxRemessa)); if (!(n > 0 && n < 1e7)) return { error: "Nº da remessa inválido." }; v.proxRemessa = n; }
  await prisma.finConfig.upsert({ where: { chave: K_CFG }, create: { chave: K_CFG, valor: JSON.stringify(v) }, update: { valor: JSON.stringify(v) } });
  return { ok: true, config: v };
}

// seu número no padrão do KM: "NF-parcela/total" (ex.: 2112-1/1)
function seuNumero(t) {
  if (t.numeroDoc && /^\S{1,10}$/.test(t.numeroDoc.trim())) return t.numeroDoc.trim();
  const nf = nfDaConta(t);
  if (nf) { const s = `${nf.nf}-${nf.parc || 1}/${nf.total || 1}`; if (s.length <= 10) return s; }
  return `T${t.id}`.slice(0, 10);
}
const nossoBase = (t) => { const d = String(t.nossoNumero || "").replace(/\D/g, ""); return d.length >= 12 ? d.slice(0, 11) : d.padStart(11, "0").slice(-11); };

// v1447 — conta entre NORT e Meridian é sempre PIX, nunca boleto (decisão do Igor, 08/12/2026)
const CNPJS_GRUPO = ["48011287000181", "55116246000115"];
export const entreEmpresas = (t) => CNPJS_GRUPO.includes(so(t?.documento)) || /^(NORT SPORTS|MERIDIAN LTDA)\b/i.test(String(t?.parceiro || "").trim());
export async function pixEntreEmpresas() {
  if (globalThis.__pixGrupo && Date.now() - globalThis.__pixGrupo < 5 * 60 * 1000) return { pulou: true };
  globalThis.__pixGrupo = Date.now();
  const ts = await prisma.finTitulo.findMany({ where: { tipo: { in: ["RECEBER", "PAGAR"] }, status: { in: ["ABERTO", "EXECUCAO"] }, OR: [{ documento: { in: CNPJS_GRUPO } }, { parceiro: { startsWith: "NORT SPORTS" } }, { parceiro: { startsWith: "MERIDIAN LTDA" } }] },
    select: { id: true, formaPagamento: true, documento: true, parceiro: true } });
  let contas = 0, instr = 0;
  for (const t of ts.filter(entreEmpresas)) {
    if (t.formaPagamento !== "PIX") { await prisma.finTitulo.update({ where: { id: t.id }, data: { formaPagamento: "PIX" } }).catch(() => null); contas++; }
    const r = await prisma.boletoInstrucao.updateMany({ where: { tituloId: t.id, status: "PENDENTE", tipo: "REGISTRO" }, data: { status: "CANCELADA" } }).catch(() => ({ count: 0 }));
    instr += r.count || 0;
  }
  return { contas, instrucoes: instr };
}

export async function solicitar(tituloId, tipo, dados = {}, quem) {
  const T = TIPOS[tipo];
  if (!T) return { error: "Instrução inválida." };
  const t = await prisma.finTitulo.findUnique({ where: { id: Number(tituloId) || 0 } });
  if (!t || t.tipo !== "RECEBER") return { error: "Conta a receber não encontrada." };
  if (!["ABERTO", "EXECUCAO"].includes(t.status) && tipo !== "BAIXA") return { error: `A conta está ${t.status.toLowerCase()}.` };
  // a mesma instrução ainda não enviada é substituída (ex.: mudou o vencimento de novo); instruções diferentes seguem juntas
  const pend = await prisma.boletoInstrucao.findFirst({ where: { tituloId: t.id, status: "PENDENTE", tipo } });
  if (pend && tipo === "REGISTRO") return { error: "O boleto já está esperando a próxima remessa." };
  const alt = Array.isArray(t.alteracoes) ? t.alteracoes : [];
  const marca = (campo, texto) => [...alt, { campo, texto, em: new Date().toISOString(), por: quem || null, manual: true }];
  const data = {};
  let d = {};
  if (tipo === "REGISTRO") {
    if (entreEmpresas(t)) { if (t.formaPagamento !== "PIX") await prisma.finTitulo.update({ where: { id: t.id }, data: { formaPagamento: "PIX" } }).catch(() => null); return { error: "Conta entre NORT e Meridian é sempre PIX — não emite boleto." }; }   // v1447
    if (t.nossoNumero && t.registradoEm) return { error: "Esse título já tem boleto registrado no banco." };
    if (!t.documento || ![11, 14].includes(so(t.documento).length)) return { error: "A conta não tem CNPJ/CPF do cliente." };
    const cfg = await configCobranca();
    let nn = t.nossoNumero ? nossoBase(t) : null;
    if (!nn) {
      nn = String(cfg.proxNossoNumero).padStart(11, "0");
      await salvarConfig({ proxNossoNumero: cfg.proxNossoNumero + 1 });
      data.nossoNumero = nn + dvNossoNumero(CONTA_PADRAO.carteira, nn);
    }
    data.numeroDoc = seuNumero(t); data.formaPagamento = "BOLETO"; data.cobranca = "EMITIDO";
    d = { nossoNumero: nn, documento: data.numeroDoc };
  } else {
    if (!t.nossoNumero) return { error: "A conta não tem boleto (nosso número). Emita o boleto primeiro." };
    if (tipo === "VENCIMENTO") {
      const v = String(dados.vencimento || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < hoje()) return { error: "Informe o novo vencimento (hoje ou depois)." };
      const de = dISO(t.vencimento);
      const rep = Array.isArray(t.reprogramacoes) ? t.reprogramacoes : [];
      Object.assign(data, { vencimento: dataUTC(v), competencia: mesDe(v), vencimentoOriginal: t.vencimentoOriginal || t.vencimento, vencimentoBoleto: dataUTC(v),
        reprogramacoes: [...rep, { de, para: v, em: new Date().toISOString(), por: quem || null, motivo: "BOLETO: ALTERAÇÃO DE VENCIMENTO NO BANCO" }],
        alteracoes: marca("vencimento", `Vencimento ${de.split("-").reverse().join("/")} → ${v.split("-").reverse().join("/")} (instrução ao banco)`) });
      d = { vencimento: v, de };
    } else if (tipo === "VALOR") {
      const v = r2(dados.valor);
      if (!(v > 0)) return { error: "Informe o novo valor." };
      Object.assign(data, { valor: v, valorBruto: v, alteracoes: marca("valor", `Valor ${Number(t.valor).toFixed(2)} → ${v.toFixed(2)} (instrução ao banco)`) });
      d = { valor: v, de: Number(t.valor) };
    } else if (tipo === "ABATIMENTO") {
      const a = r2(dados.abatimento);
      if (!(a > 0) || a >= Number(t.valor)) return { error: "Abatimento deve ser maior que zero e menor que o valor do boleto." };
      Object.assign(data, { valor: r2(Number(t.valor) - a), valorBruto: t.valorBruto || t.valor, alteracoes: marca("valor", `Abatimento de ${a.toFixed(2)} no boleto (instrução ao banco)`) });
      d = { abatimento: a, de: Number(t.valor) };
    } else if (tipo === "CANC_ABATIMENTO") {
      const ult = await prisma.boletoInstrucao.findFirst({ where: { tituloId: t.id, tipo: "ABATIMENTO", status: { in: ["ENVIADA", "CONFIRMADA"] } }, orderBy: { id: "desc" } });
      const a = r2(ult?.dados?.abatimento);
      if (!a) return { error: "Não há abatimento enviado para cancelar." };
      Object.assign(data, { valor: r2(Number(t.valor) + a), alteracoes: marca("valor", `Abatimento de ${a.toFixed(2)} cancelado (instrução ao banco)`) });
      d = { abatimento: a };
    } else if (tipo === "BAIXA") { data.cobranca = "BAIXA SOLICITADA"; d = { motivo: dados.motivo || null }; }
    else if (tipo === "PROTESTO") { data.cobranca = "PROTESTO SOLICITADO"; }
    else if (tipo === "SUSTAR") { data.cobranca = "SUSTAÇÃO SOLICITADA"; }
  }
  if (pend) await prisma.boletoInstrucao.update({ where: { id: pend.id }, data: { status: "CANCELADA", retornoTxt: "substituída por outra igual" } }).catch(() => null);
  await prisma.finTitulo.update({ where: { id: t.id }, data: { ...data, atualizadoPorNome: quem || null } });
  const i = await prisma.boletoInstrucao.create({ data: { tituloId: t.id, tipo, ocorrencia: T.oc, dados: d, criadoPorNome: quem || null } });
  return { ok: true, instrucao: i };
}

export async function cancelarInstrucao(id, quem = null) {
  const i = await prisma.boletoInstrucao.findUnique({ where: { id: Number(id) || 0 } });
  if (!i || i.status !== "PENDENTE") return { error: "Só dá para desfazer instrução que ainda não foi para a remessa." };
  // v1448 — vai para a lixeira da remessa (30 dias para restaurar)
  await prisma.boletoInstrucao.update({ where: { id: i.id }, data: { status: "CANCELADA", dados: { ...(i.dados && typeof i.dados === "object" ? i.dados : {}), _lixeira: { em: new Date().toISOString(), por: quem || null } } } });
  return { ok: true, aviso: i.tipo === "REGISTRO" ? null : "A conta mantém o que foi alterado; ajuste-a se precisar." };
}

async function pagadorDe(t) {
  const doc = so(t.documento);
  let c = doc ? await prisma.cliente.findFirst({ where: { cnpj: { in: [doc, t.documento] } } }).catch(() => null) : null;
  if (!c && doc) { const h = (await prisma.cliente.findMany({ where: { cnpj: { not: null } }, select: { id: true, cnpj: true } })).find((x) => so(x.cnpj) === doc); if (h) c = await prisma.cliente.findUnique({ where: { id: h.id } }); }
  return { doc, nome: c?.razaoSocial || t.parceiro, logradouro: c?.logradouro || "", numero: c?.numero || "", bairro: c?.bairro || "", cep: so(c?.cep), municipio: c?.municipio || "", uf: c?.uf || "" };
}
// v1379 — todo boleto diz a que se refere: a NF (com a parcela) ou, sem NF, o pedido
export function referenciaBoleto(t) {
  const nf = nfDaConta(t);
  if (nf) return `Referente à NF ${nf.nf}${nf.parc ? ` - parcela ${nf.parc}${nf.total ? `/${nf.total}` : ""}` : ""}.`;
  const ped = (String(t.chaveImport || "").match(/^(?:PED|NORTPED)\|([^|]+)/) || [])[1] || (String(`${t.titulo || ""} ${t.numeroDoc || ""}`).match(/PEDIDO\s*(?:N[ºO°]?\s*)?(\d{5,})/i) || [])[1];
  return ped ? `Referente ao pedido ${ped}.` : null;
}
const boletoDe = async (t) => ({ controle: String(t.id), nossoNumero: nossoBase(t), documento: seuNumero(t), vencimento: dISO(t.vencimento), valor: Number(t.valorBruto || t.valor),
  emissao: dISO(t.emissao) || hoje(), pagador: await pagadorDe(t), referencia: referenciaBoleto(t) });

export async function painelCobranca() {
  await pixEntreEmpresas().catch(() => null);   // v1447
  const pend = await prisma.boletoInstrucao.findMany({ where: { status: { in: ["PENDENTE", "ENVIADA", "REJEITADA"] } }, orderBy: { id: "desc" }, take: 300 });
  const tits = await prisma.finTitulo.findMany({ where: { id: { in: [...new Set(pend.map((x) => x.tituloId))] } }, select: { id: true, titulo: true, parceiro: true, valor: true, vencimento: true, nossoNumero: true, numeroDoc: true } });
  const porT = Object.fromEntries(tits.map((t) => [t.id, t]));
  const remessas = await prisma.boletoRemessa.findMany({ orderBy: { id: "desc" }, take: 20, select: { id: true, sequencial: true, arquivo: true, qtd: true, criadoPorNome: true, createdAt: true } });
  return { config: await configCobranca(), tipos: Object.fromEntries(Object.entries(TIPOS).map(([k, v]) => [k, v.nome])),
    instrucoes: pend.map((i) => ({ ...i, titulo: porT[i.tituloId] ? { ...porT[i.tituloId], valor: Number(porT[i.tituloId].valor) } : null })), remessas };
}

// v1275 — ids: só as instruções escolhidas na guia Remessa (vazio = todas as pendentes)
export async function gerarRemessaPendentes(quem, ids = null) {
  const sel = Array.isArray(ids) && ids.length ? ids.map(Number).filter(Boolean) : null;
  await pixEntreEmpresas().catch(() => null);   // v1447 — registro de boleto NORT × Meridian sai da fila
  globalThis.__pixGrupo = 0;
  const pend = await prisma.boletoInstrucao.findMany({ where: { status: "PENDENTE", ...(sel ? { id: { in: sel } } : {}) }, orderBy: { id: "asc" } });
  if (!pend.length) return { error: "Nenhuma instrução esperando remessa." };
  const cfg = await configCobranca();
  const titulos = [], usados = [], erros = [];
  for (const i of pend) {
    const t = await prisma.finTitulo.findUnique({ where: { id: i.tituloId } });
    if (i.tipo === "REGISTRO" && entreEmpresas(t)) { await prisma.boletoInstrucao.update({ where: { id: i.id }, data: { status: "CANCELADA" } }).catch(() => null); erros.push(`${t.titulo}: NORT × Meridian é PIX (registro cancelado)`); continue; }   // v1447
    if (!t?.nossoNumero) { erros.push(`conta ${i.tituloId}: sem nosso número`); continue; }
    const b = await boletoDe(t);
    if (i.tipo === "REGISTRO" && (!b.pagador.logradouro || b.pagador.cep.length !== 8)) { erros.push(`${t.titulo} (${t.parceiro}): cliente sem endereço/CEP no cadastro`); continue; }
    if (i.tipo === "VENCIMENTO") b.vencimento = i.dados?.vencimento || b.vencimento;
    titulos.push({ ...b, ocorrencia: i.ocorrencia, abatimento: i.tipo === "ABATIMENTO" || i.tipo === "CANC_ABATIMENTO" ? Number(i.dados?.abatimento || 0) : 0 });
    usados.push(i);
  }
  if (!titulos.length) return { error: `Nada a enviar: ${erros.join(" · ")}` };
  const data = hoje();
  const nDia = (await prisma.boletoRemessa.count({ where: { createdAt: { gte: new Date(`${data}T03:00:00Z`) } } })) + 1;
  const conteudo = gerarRemessa({ sequencial: cfg.proxRemessa, data, titulos });
  const arquivo = nomeRemessa(data, 50 + nDia);   // CBDDMM51.REM… (o KM usa 01, 02… no mesmo dia)
  const rem = await prisma.boletoRemessa.create({ data: { sequencial: cfg.proxRemessa, arquivo, conteudo, qtd: titulos.length, criadoPorNome: quem || null } });
  await salvarConfig({ proxRemessa: cfg.proxRemessa + 1 });
  for (const i of usados) {
    await prisma.boletoInstrucao.update({ where: { id: i.id }, data: { status: "ENVIADA", remessaId: rem.id } });
    if (i.tipo === "REGISTRO") await prisma.finTitulo.update({ where: { id: i.tituloId }, data: { remessa: String(cfg.proxRemessa), remessaEm: dataUTC(data) } });
  }
  return { ok: true, remessa: { id: rem.id, arquivo, sequencial: rem.sequencial, qtd: titulos.length }, erros };
}
// v1324 — remessa recusada pelo banco (ex.: "já processada"): as instruções voltam para a fila e saem na próxima remessa, com número novo
// v1420 — vistar crítica: instrução rejeitada ou remessa recusada deixa de aparecer na guia
export async function vistar({ instrucaoId, remessaId }, quem) {
  if (instrucaoId) { await prisma.boletoInstrucao.update({ where: { id: Number(instrucaoId) }, data: { vistoEm: new Date(), vistoPor: quem || null } }); return { ok: true }; }
  if (remessaId) { await prisma.boletoRemessa.update({ where: { id: Number(remessaId) }, data: { vistaEm: new Date(), vistaPor: quem || null } }); return { ok: true }; }
  return { error: "Nada para vistar." };
}
export async function refazerRemessa(id, quem) {
  const rem = await prisma.boletoRemessa.findUnique({ where: { id: Number(id) || 0 } });
  if (!rem) return { error: "Remessa não encontrada." };
  const ins = await prisma.boletoInstrucao.findMany({ where: { remessaId: rem.id, status: { in: ["ENVIADA", "REJEITADA"] } } });
  for (const i of ins) {
    await prisma.boletoInstrucao.update({ where: { id: i.id }, data: { status: "PENDENTE", remessaId: null, retornoTxt: `REMESSA ${rem.sequencial} RECUSADA PELO BANCO · REFEITA POR ${quem || "ERP"}`.slice(0, 500) } });
    if (i.tipo === "REGISTRO") await prisma.finTitulo.update({ where: { id: i.tituloId }, data: { remessa: null, remessaEm: null } }).catch(() => null);
  }
  if (!/^RECUSADA /.test(rem.arquivo)) await prisma.boletoRemessa.update({ where: { id: rem.id }, data: { arquivo: `RECUSADA ${rem.arquivo}`.slice(0, 190) } });
  return { ok: true, voltaram: ins.length };
}
export async function arquivoRemessa(id) {
  return prisma.boletoRemessa.findUnique({ where: { id: Number(id) || 0 } });
}
export async function boletosHtml(ids) {
  const { htmlBoletos } = await import("@/lib/boletoHtml");
  const { dadosTributarios } = await import("@/lib/tributario");
  const e = (await dadosTributarios()).empresa;
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: ids.map(Number).filter(Boolean) }, tipo: "RECEBER" }, orderBy: { vencimento: "asc" } });
  const bs = [];
  for (const t of ts) if (t.nossoNumero) bs.push(await boletoDe(t));
  if (!bs.length) return null;
  const end = `${e.logradouro}, ${e.numero} - ${e.bairro} - ${e.municipio}/${e.uf} ${e.cep}${e.telefone ? ` - ${e.telefone}` : ""}`;
  return htmlBoletos(bs, { beneficiarioEndereco: end });
}

// retorno: confirma/rejeita a instrução ENVIADA do título (chamado por finRetorno)
export async function instrucaoDoRetorno(tituloId, ocorrencia) {
  const env = await prisma.boletoInstrucao.findMany({ where: { tituloId, status: "ENVIADA" }, orderBy: { id: "asc" } });
  if (!env.length) return null;
  if (REJEICAO.includes(ocorrencia)) return { i: env[0], rejeita: true };
  const i = env.find((x) => TIPOS[x.tipo]?.confirma.includes(ocorrencia));
  return i ? { i, rejeita: false } : null;
}
export async function aplicarInstrucaoRetorno(i, rejeita, texto) {
  await prisma.boletoInstrucao.update({ where: { id: i.id }, data: { status: rejeita ? "REJEITADA" : "CONFIRMADA", retornoTxt: String(texto || "").slice(0, 500) } });
  const cob = { BAIXA: "BAIXADO", SUSTAR: "BAIXADO", PROTESTO: "EM PROTESTO" }[i.tipo];
  if (!rejeita && cob) await prisma.finTitulo.update({ where: { id: i.tituloId }, data: { cobranca: cob } }).catch(() => null);
  if (!rejeita) return null;
  const volta = await voltarInstrucaoRejeitada(i).catch((e) => `não voltei a conta: ${e.message}`);
  const { efeitoInstrucao } = await import("@/lib/finRetorno");
  await prisma.finTitulo.update({ where: { id: i.tituloId }, data: { critica: `Banco rejeitou "${TIPOS[i.tipo]?.nome}": ${texto}. ${efeitoInstrucao(i.tipo, i.dados || {}, true)}${volta ? ` ${volta}.` : ""}`.slice(0, 500) } }).catch(() => null);
  return volta;
}
// v1640 — instrução rejeitada pelo banco: a conta volta para como estava antes da instrução (só se ninguém mexeu depois)
async function voltarInstrucaoRejeitada(i) {
  const t = await prisma.finTitulo.findUnique({ where: { id: i.tituloId } });
  if (!t || t.status === "CANCELADO" || (t.status === "PAGO" && !(t.antecipadoForma || t.cobranca === "DESCONTADO"))) return null;   // antecipado (motivo 60) também volta
  const d = i.dados || {};
  const marca = (campo, txt) => [...(Array.isArray(t.alteracoes) ? t.alteracoes : []), { campo, txt, em: new Date().toISOString(), por: "RETORNO DO BANCO" }].slice(-50);
  if (i.tipo === "VENCIMENTO" && d.de && d.vencimento) {
    if (dISO(t.vencimento) !== d.vencimento) return `vencimento não voltou: a conta já está com ${dISO(t.vencimento).split("-").reverse().join("/")}`;
    const rep = Array.isArray(t.reprogramacoes) ? t.reprogramacoes : [];
    const orig = t.vencimentoOriginal && dISO(t.vencimentoOriginal) === d.de ? null : t.vencimentoOriginal;
    await prisma.finTitulo.update({ where: { id: t.id }, data: { vencimento: dataUTC(d.de), competencia: mesDe(d.de), vencimentoBoleto: dataUTC(d.de), vencimentoOriginal: orig,
      reprogramacoes: [...rep, { de: d.vencimento, para: d.de, em: new Date().toISOString(), por: "RETORNO DO BANCO", motivo: "BANCO REJEITOU A ALTERAÇÃO DE VENCIMENTO: VOLTOU PARA A DATA ANTERIOR" }],
      alteracoes: marca("vencimento", `Vencimento ${d.vencimento.split("-").reverse().join("/")} → ${d.de.split("-").reverse().join("/")} (banco rejeitou a alteração)`) } });
    return `vencimento voltou para ${d.de.split("-").reverse().join("/")}`;
  }
  if (i.tipo === "VALOR" && d.de != null && d.valor != null) {
    if (Math.abs(Number(t.valorBruto || t.valor) - Number(d.valor)) > 0.009) return "valor não voltou: a conta já foi alterada de novo";
    await prisma.finTitulo.update({ where: { id: t.id }, data: { valor: r2(d.de), valorBruto: r2(d.de), alteracoes: marca("valor", `Valor ${Number(d.valor).toFixed(2)} → ${Number(d.de).toFixed(2)} (banco rejeitou a alteração)`) } });
    return `valor voltou para R$ ${Number(d.de).toFixed(2).replace(".", ",")}`;
  }
  if ((i.tipo === "ABATIMENTO" || i.tipo === "CANC_ABATIMENTO") && d.abatimento) {
    const v = r2(Number(t.valor) + (i.tipo === "ABATIMENTO" ? 1 : -1) * Number(d.abatimento));
    await prisma.finTitulo.update({ where: { id: t.id }, data: { valor: v, alteracoes: marca("valor", `${i.tipo === "ABATIMENTO" ? "Abatimento" : "Cancelamento do abatimento"} de ${Number(d.abatimento).toFixed(2)} rejeitado pelo banco: valor volta para ${v.toFixed(2)}`) } });
    return `valor voltou para R$ ${v.toFixed(2).replace(".", ",")}`;
  }
  const sol = { BAIXA: "BAIXA SOLICITADA", PROTESTO: "PROTESTO SOLICITADO", SUSTAR: "SUSTAÇÃO SOLICITADA" }[i.tipo];
  if (sol && t.cobranca === sol) {
    const ant = i.tipo === "SUSTAR" ? "EM PROTESTO" : t.registradoEm ? "REGISTRADO" : "EMITIDO";
    await prisma.finTitulo.update({ where: { id: t.id }, data: { cobranca: ant } });
    return `cobrança voltou para ${ant}`;
  }
  return null;
}

// ---------- v1275 — boleto automático na emissão da NF, PDF anexado, alterações viram instrução da próxima remessa ----------
export async function dadosBoletoPdf(ids) {
  const { dadosTributarios } = await import("@/lib/tributario");
  const e = (await dadosTributarios()).empresa;
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: ids.map(Number).filter(Boolean) }, tipo: "RECEBER" }, orderBy: { vencimento: "asc" } });
  const bs = [];
  for (const t of ts) if (t.nossoNumero) bs.push(await boletoDe(t));
  return { bs, end: `${e.logradouro}, ${e.numero} - ${e.bairro} - ${e.municipio}/${e.uf} ${e.cep}${e.telefone ? ` - ${e.telefone}` : ""}` };
}
export async function boletosPdf(ids) {
  const { bs, end } = await dadosBoletoPdf(ids);
  if (!bs.length) return null;
  const { pdfBoletos } = await import("@/lib/boletoPdf");
  return pdfBoletos(bs, { beneficiarioEndereco: end });
}

// NF autorizada com pagamento em boleto: registro de cada conta criada + PDF do boleto anexado à conta
export async function emitirBoletosDaNota(fiscalNotaId, quem) {
  const fn = await prisma.fiscalNota.findUnique({ where: { id: Number(fiscalNotaId) || 0 }, select: { id: true, numero: true, parcelas: true, documento: true } });
  if (!fn) return { error: "Nota não encontrada no movimento fiscal." };
  const ids = [...new Set((Array.isArray(fn.parcelas) ? fn.parcelas : []).filter((x) => x.tituloId && x.situacao === "CRIADA").map((x) => Number(x.tituloId)))];
  const feitos = [], erros = [];
  for (const id of ids) {
    const t = await prisma.finTitulo.findUnique({ where: { id }, select: { id: true, documento: true, status: true } });
    if (t && !so(t.documento) && fn.documento) await prisma.finTitulo.update({ where: { id }, data: { documento: so(fn.documento) } }).catch(() => null);
    const r = await solicitar(id, "REGISTRO", {}, quem);
    if (r.error) erros.push(`conta ${id}: ${r.error}`); else feitos.push(id);
  }
  for (const id of feitos) {
    try {
      const pdf = await boletosPdf([id]);
      if (pdf) {
        await prisma.finTituloAnexo.create({ data: { tituloId: id, nome: `${await nomeBoleto([id])}.pdf`, mime: "application/pdf", tamanho: pdf.length, conteudo: pdf.toString("base64"), criadoPorNome: quem || "SISTEMA" } }); }
    } catch (e) { erros.push(`PDF da conta ${id}: ${e.message}`); }
  }
  return { ok: true, boletos: feitos.length, contas: feitos, erros };
}

// conta a receber editada (vencimento / valor) ou cancelada: o banco precisa saber na próxima remessa
//   registro ainda não enviado → nada (a remessa leva os dados atuais) · já enviado/registrado → instrução de alteração/baixa
export async function instrucoesPorEdicao(antes, depois, quem) {
  if (!antes || antes.tipo !== "RECEBER" || !antes.nossoNumero) return [];
  const regs = await prisma.boletoInstrucao.findMany({ where: { tituloId: antes.id, tipo: "REGISTRO" }, orderBy: { id: "desc" } });
  const reg = regs[0] || ((antes.registradoEm || antes.remessa) ? { status: "ENVIADA", externo: true } : null);   // boleto do KM já registrado também recebe as alterações
  if (!reg || reg.status === "CANCELADA" || reg.status === "REJEITADA") return [];
  // v1410 — trocar a forma de pagamento de BOLETO para outra (PIX, depósito…) também cancela o boleto: pedido de baixa na próxima remessa
  const saiuBoleto = depois && String(antes.formaPagamento || "BOLETO").toUpperCase() === "BOLETO" && depois.formaPagamento && String(depois.formaPagamento).toUpperCase() !== "BOLETO";
  const cancelada = depois && ((["CANCELADO"].includes(depois.status) && antes.status !== "CANCELADO") || saiuBoleto);
  if (reg.status === "PENDENTE") {
    if (cancelada || !depois) await prisma.boletoInstrucao.update({ where: { id: reg.id }, data: { status: "CANCELADA", retornoTxt: saiuBoleto ? "forma de pagamento trocada antes da remessa" : "conta cancelada antes da remessa" } });
    return [];
  }
  const feitas = [];
  const nova = async (tipo, dados) => {
    const ja = await prisma.boletoInstrucao.findFirst({ where: { tituloId: antes.id, status: "PENDENTE", tipo } });
    if (ja) await prisma.boletoInstrucao.update({ where: { id: ja.id }, data: { status: "CANCELADA", retornoTxt: "substituída por outra igual" } });
    feitas.push(await prisma.boletoInstrucao.create({ data: { tituloId: antes.id, tipo, ocorrencia: TIPOS[tipo].oc, dados, criadoPorNome: quem || null } }));
  };
  if (!depois || cancelada) { await nova("BAIXA", { motivo: saiuBoleto ? `forma de pagamento trocada para ${String(depois.formaPagamento).toUpperCase()}` : "conta cancelada no ERP" }); return feitas; }
  const vA = dISO(antes.vencimento), vD = dISO(depois.vencimento);
  if (vD && vA !== vD && vD >= hoje()) { await nova("VENCIMENTO", { vencimento: vD, de: vA }); await prisma.finTitulo.update({ where: { id: antes.id }, data: { vencimentoBoleto: dataUTC(vD) } }).catch(() => null); }
  const valA = r2(antes.valorBruto || antes.valor), valD = r2(depois.valorBruto || depois.valor);
  if (valD > 0 && Math.abs(valA - valD) > 0.009) await nova("VALOR", { valor: valD, de: valA });
  return feitas;
}

// v1754 — operações de uma remessa, lidas do próprio arquivo .REM (o que de fato foi ao banco), com a situação atual de cada uma
export async function operacoesRemessa(id) {
  const r = await prisma.boletoRemessa.findUnique({ where: { id: Number(id) || 0 }, select: { id: true, conteudo: true } });
  if (!r) return { error: "Remessa não encontrada." };
  const itens = String(r.conteudo || "").split(/\r?\n/).filter((l) => l[0] === "1").map((l) => {
    const v = l.slice(120, 126);
    return { nn: l.slice(70, 81), oc: l.slice(108, 110), doc: l.slice(110, 120).trim(), venc: /^\d{6}$/.test(v) && Number(v) ? `20${v.slice(4)}-${v.slice(2, 4)}-${v.slice(0, 2)}` : null, valor: Number(l.slice(126, 139)) / 100 || 0, nome: l.slice(234, 274).trim() };
  });
  if (!itens.length) return { operacoes: [] };
  const ts = await prisma.finTitulo.findMany({ where: { OR: [...new Set(itens.map((i) => i.nn))].filter((n) => Number(n)).map((n) => ({ nossoNumero: { startsWith: n } })) }, select: { id: true, titulo: true, parceiro: true, valor: true, valorBruto: true, vencimento: true, nossoNumero: true } });
  const ins = await prisma.boletoInstrucao.findMany({ where: { tituloId: { in: ts.map((t) => t.id) } }, orderBy: { id: "desc" } });
  return { operacoes: itens.map((i, k) => {
    const t = ts.find((x) => String(x.nossoNumero || "").startsWith(i.nn)) || null;
    const daConta = t ? ins.filter((x) => x.tituloId === t.id && x.ocorrencia === i.oc) : [];
    const x = daConta.find((y) => y.remessaId === r.id) || daConta.find((y) => y.status !== "CANCELADA") || daConta[0] || null;
    const tipo = x?.tipo || Object.keys(TIPOS).find((q) => TIPOS[q].oc === i.oc) || null;
    return { id: k, tipo, nome: TIPOS[tipo]?.nome || `Ocorrência ${i.oc}`, dados: x?.dados || null, status: x?.status || null, retornoTxt: x?.retornoTxt || null, outraRemessa: !!x && x.remessaId !== r.id,
      conta: { titulo: t?.titulo || i.doc || "—", parceiro: t?.parceiro || i.nome || "—", valor: t ? Number(t.valorBruto || t.valor) : i.valor, vencimento: t?.vencimento ? dISO(t.vencimento) : i.venc, nossoNumero: t?.nossoNumero || i.nn } };
  }) };
}

// guia Remessa: instruções esperando remessa com a conta e o cliente
export async function listaRemessa() {
  globalThis.__pixGrupo = 0; await pixEntreEmpresas().catch(() => null);   // v1447 — NORT × Meridian não vai para a remessa
  const pend = await prisma.boletoInstrucao.findMany({ where: { status: "PENDENTE" }, orderBy: { id: "asc" } });
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: [...new Set(pend.map((x) => x.tituloId))] } },
    select: { id: true, titulo: true, parceiro: true, documento: true, valor: true, valorBruto: true, vencimento: true, nossoNumero: true, numeroDoc: true } });
  const T = Object.fromEntries(ts.map((t) => [t.id, t]));
  const enviadas = await prisma.boletoInstrucao.findMany({ where: { status: { in: ["ENVIADA", "REJEITADA"] }, vistoEm: null }, orderBy: { id: "desc" }, take: 200 });   // v1420 — rejeitada vistada some
  const ts2 = await prisma.finTitulo.findMany({ where: { id: { in: [...new Set(enviadas.map((x) => x.tituloId))] } }, select: { id: true, titulo: true, parceiro: true, valor: true } });
  const T2 = Object.fromEntries(ts2.map((t) => [t.id, t]));
  const remessas = await prisma.boletoRemessa.findMany({ where: { vistaEm: null }, orderBy: { id: "desc" }, take: 30, select: { id: true, sequencial: true, arquivo: true, qtd: true, criadoPorNome: true, createdAt: true } });
  // v1420 — remessa recusada: cada boleto/instrução dela (lido do próprio arquivo) — situação atual da última instrução da mesma conta e ocorrência
  const recs = remessas.filter((x) => /^RECUSADA /.test(x.arquivo));
  if (recs.length) {
    const cont0 = await prisma.boletoRemessa.findMany({ where: { id: { in: recs.map((x) => x.id) } }, select: { id: true, conteudo: true } });
    const todasSeq = Object.fromEntries((await prisma.boletoRemessa.findMany({ select: { id: true, sequencial: true, arquivo: true } })).map((x) => [x.id, x]));
    for (const r of recs) {
      const linhas = String(cont0.find((x) => x.id === r.id)?.conteudo || "").split(/\r?\n/).filter((l) => l[0] === "1");
      const itens = linhas.map((l) => ({ nn: l.slice(70, 81), oc: l.slice(108, 110) }));
      const ts = await prisma.finTitulo.findMany({ where: { OR: itens.map((i) => ({ nossoNumero: { startsWith: i.nn } })) }, select: { id: true, nossoNumero: true, titulo: true, parceiro: true, cobranca: true, status: true, registradoEm: true, remessa: true } }).catch(() => []);
      const sit = { total: itens.length, confirmadas: 0, aguardando: 0, naFila: 0, rejeitadas: 0, outras: 0, remessas: new Set(), problemas: [] };
      for (const i of itens) {
        const t = ts.find((x) => String(x.nossoNumero || "").startsWith(i.nn));
        const ult = t ? (await prisma.boletoInstrucao.findFirst({ where: { tituloId: t.id, ocorrencia: i.oc, status: { not: "CANCELADA" } }, orderBy: { id: "desc" } })
          || await prisma.boletoInstrucao.findFirst({ where: { tituloId: t.id, ocorrencia: i.oc }, orderBy: { id: "desc" } })) : null;
        const rem = ult?.remessaId ? todasSeq[ult.remessaId] : null;
        if (rem && rem.id !== r.id && !/^RECUSADA /.test(rem.arquivo)) sit.remessas.add(rem.sequencial);
        if (ult?.status === "CONFIRMADA") sit.confirmadas++;
        else if (ult?.status === "ENVIADA" && rem && !/^RECUSADA /.test(rem.arquivo)) sit.aguardando++;
        else if (ult?.status === "PENDENTE") sit.naFila++;
        else if (ult?.status === "REJEITADA") { sit.rejeitadas++; sit.problemas.push(`${t?.titulo || i.nn} — rejeitada: ${ult.retornoTxt || ""}`); }
        else { sit.outras++; sit.problemas.push(`${t ? `${t.titulo} · ${t.parceiro}` : `nosso nº ${i.nn}`} — ${ult ? `instrução ${ult.status}${ult.retornoTxt ? ` (${ult.retornoTxt})` : ""}` : "sem instrução no ERP"}${t ? ` · conta ${t.status}${t.cobranca ? `, ${t.cobranca}` : ""}${t.registradoEm ? `, registrado em ${dISO(t.registradoEm)}` : ""}${t.remessa ? `, remessa ${t.remessa}` : ""}` : ""}`); }
      }
      r.situacao = { ...sit, remessas: [...sit.remessas].sort() };
    }
  }
  const out = (i, t) => ({ id: i.id, tipo: i.tipo, nome: TIPOS[i.tipo]?.nome || i.tipo, dados: i.dados, status: i.status, retornoTxt: i.retornoTxt, criadoPorNome: i.criadoPorNome, createdAt: i.createdAt, remessaId: i.remessaId,
    conta: t ? { id: t.id, titulo: t.titulo, parceiro: t.parceiro, documento: t.documento || null, valor: Number(t.valorBruto || t.valor), vencimento: t.vencimento ? dISO(t.vencimento) : null, nossoNumero: t.nossoNumero || null, numeroDoc: t.numeroDoc || null } : null });
  return { config: await configCobranca(), pendentes: pend.map((i) => out(i, T[i.tituloId])), enviadas: enviadas.map((i) => out(i, T2[i.tituloId])), remessas };
}

// v1314 — nome padrão do arquivo do boleto: "BOLETO REF NF 2122 - CLIENTE" (com a parcela quando a NF tem mais de uma)
export async function nomeBoleto(ids) {
  const l = (Array.isArray(ids) ? ids : [ids]).map(Number).filter(Boolean);
  if (!l.length) return "BOLETO";
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: l } }, select: { id: true, titulo: true, numeroDoc: true, parceiro: true } });
  const nf = (t) => (String(t.numeroDoc || "").match(/NF(?:-?e|S-?e)?\s*0*(\d+)/i) || String(t.titulo || "").match(/NF(?:S-?E)?\s*0*(\d+)/i) || String(t.numeroDoc || "").match(/^0*(\d{3,})-\d+\/\d+$/) || [])[1] || null;
  const parc = (t) => { const m = String(t.titulo || "").match(/\((\d+)\/(\d+)\)/) || String(t.numeroDoc || "").match(/-(\d+)\/(\d+)$/) || String(t.numeroDoc || "").match(/PARC\s*(\d+)/i); return m ? (m[2] && Number(m[2]) > 1 ? `${m[1]} DE ${m[2]}` : m[2] ? null : m[1]) : null; };
  const limpo = (s) => String(s || "").replace(/\//g, "-").replace(/["\\:*?<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 70);
  const t0 = ts[0];
  if (!t0) return "BOLETO";
  const n = nf(t0), cli = limpo(t0.parceiro);
  if (!n) return `BOLETO ${limpo(t0.numeroDoc || t0.titulo || t0.id)}${cli ? ` - ${cli}` : ""}`;
  const p = ts.length === 1 ? parc(t0) : null;
  return `BOLETO REF NF ${n} - ${cli || "CLIENTE"}${p ? ` (PARC ${p})` : ""}`;
}


// v1321 — diagnóstico: remessas do ERP × remessas do KM × retornos, e situação dos boletos em aberto
export async function diagBoletos({ de = "2026-11-01", ate = "2027-04-30", nfs = null } = {}) {
  const cfg = await configCobranca();
  const erp = await prisma.boletoRemessa.findMany({ orderBy: { id: "desc" }, take: 25 });
  const km = await prisma.finRemessa.findMany({ orderBy: { id: "desc" }, take: 30 });
  const ret = await prisma.finRetorno.findMany({ orderBy: { id: "desc" }, take: 60, select: { id: true, sequencia: true, nome: true, dataArquivo: true, createdAt: true, resumo: true } });
  const kmTxt = km.map((r) => ({ r, t: Buffer.from(r.conteudo || "", "base64").toString("latin1") }));
  const retTxt = await prisma.finRetorno.findMany({ orderBy: { id: "desc" }, take: 80, select: { id: true, nome: true, conteudo: true } });
  const retT = retTxt.map((r) => ({ r, t: Buffer.from(r.conteudo || "", "base64").toString("latin1") }));
  const ts = await prisma.finTitulo.findMany({ where: nfs ? { tipo: "RECEBER", OR: nfs.map((n) => ({ titulo: { contains: n } })) } : { tipo: "RECEBER", status: "ABERTO", vencimento: { gte: new Date(`${de}T00:00:00Z`), lte: new Date(`${ate}T23:59:59Z`) } }, orderBy: { vencimento: "asc" },
    select: { id: true, titulo: true, parceiro: true, valor: true, vencimento: true, nossoNumero: true, numeroDoc: true, remessa: true, remessaEm: true, cobranca: true, critica: true, status: true, chaveImport: true, forma: true, createdAt: true, antecipadoForma: true, registradoEm: true, dataPagamento: true } });
  const ins = await prisma.boletoInstrucao.findMany({ where: { tituloId: { in: ts.map((t) => t.id) } }, orderBy: { id: "asc" } });
  const hdr = (t) => { const l = t.split(/\r?\n/)[0] || ""; return { seqHeader: l.slice(110, 117), data: l.slice(94, 100), empresa: l.slice(26, 46), linhas: t.split(/\r?\n/).filter(Boolean).length }; };
  return {
    config: cfg,
    remessasErp: erp.map((r) => ({ id: r.id, sequencial: r.sequencial, arquivo: r.arquivo, qtd: r.qtd, em: r.createdAt, por: r.criadoPorNome, ...hdr(r.conteudo) })),
    remessasKm: kmTxt.map(({ r, t }) => ({ id: r.id, sequencia: r.sequencia, nome: r.nome, data: r.dataArquivo, em: r.createdAt, ...hdr(t) })),
    retornos: ret.map((r) => ({ id: r.id, sequencia: r.sequencia, nome: r.nome, data: r.dataArquivo, em: r.createdAt, resumo: r.resumo ? { registros: r.resumo.registros ?? r.resumo.total ?? null } : null })),
    titulos: ts.map((t) => { const nn = nossoBase(t);
      return { id: t.id, st: t.status, ant: t.antecipadoForma, reg: t.registradoEm, pg: t.dataPagamento, ck: t.chaveImport, forma: t.forma, criado: t.createdAt, titulo: t.titulo, parceiro: t.parceiro, valor: Number(t.valor), venc: t.vencimento, nosso: t.nossoNumero, remessa: t.remessa, remessaEm: t.remessaEm, cobranca: t.cobranca, critica: t.critica,
        instrucoes: ins.filter((i) => i.tituloId === t.id).map((i) => ({ id: i.id, tipo: i.tipo, oc: i.ocorrencia, status: i.status, remessaId: i.remessaId, ret: i.retornoTxt, em: i.createdAt })),
        emRemessaKm: nn && nn !== "00000000000" ? kmTxt.filter(({ t: x }) => x.includes(nn)).map(({ r }) => r.nome) : [],
        emRemessaErp: nn && nn !== "00000000000" ? erp.filter((r) => r.conteudo.includes(nn)).map((r) => r.arquivo) : [],
        emRetorno: nn && nn !== "00000000000" ? retT.filter(({ t: x }) => x.includes(nn)).map(({ r }) => r.nome) : [] }; }),
  };
}

// v1325 — reprocessar no banco: boletos sem remessa e boletos com remessa sem confirmação de registro (critério do vigia, v1227),
//   + instruções de registro enviadas sem confirmação. Prévia (executar=false) ou gera UMA remessa com o nº pedido (ex.: 1000).
//   incluirIds: contas extras (ex.: pagas no ERP, mas sem registro) que entram mesmo fora do critério.
export async function reprocessarBoletos({ executar = false, seq = null, incluirIds = [], excluirIds = [], quem = null } = {}) {
  const ts = await prisma.finTitulo.findMany({
    where: { tipo: "RECEBER", OR: [{ formaPagamento: "BOLETO" }, { nossoNumero: { not: null } }], createdAt: { gte: new Date("2026-10-01T00:00:00Z") }, NOT: { titulo: { startsWith: "NORT - " } } },
    select: { id: true, titulo: true, parceiro: true, valor: true, vencimento: true, status: true, createdAt: true, remessa: true, remessaEm: true, registradoEm: true, cobranca: true,
      antecipadoForma: true, nossoNumero: true, documento: true, formaPagamento: true, critica: true } });
  const enviadas = await prisma.boletoInstrucao.findMany({ where: { tipo: "REGISTRO", status: { in: ["ENVIADA", "PENDENTE", "REJEITADA"] } } });
  const instrDe = new Map(enviadas.map((i) => [i.tituloId, i]));
  const extra = new Set((incluirIds || []).map(Number)), fora = new Set((excluirIds || []).map(Number));
  const cand = [];
  for (const t of ts) {
    if (fora.has(t.id)) continue;
    const semConfirm = !t.registradoEm && !["REGISTRADO", "LIQUIDADO", "DESCONTADO", "BAIXADO"].includes(String(t.cobranca || ""));
    const ativo = t.status === "ABERTO" && !t.antecipadoForma && semConfirm;
    const ins = instrDe.get(t.id);
    if (!(ativo || extra.has(t.id) || (ins && t.status === "ABERTO"))) continue;
    if (t.formaPagamento !== "BOLETO" && !t.nossoNumero && !extra.has(t.id)) continue;
    const motivo = ins ? `instrução de registro ${ins.status.toLowerCase()}` : t.remessa ? `remessa ${t.remessa} sem confirmação` : "sem remessa";
    cand.push({ id: t.id, titulo: t.titulo, parceiro: t.parceiro, valor: Number(t.valor), venc: dISO(t.vencimento), status: t.status, nosso: t.nossoNumero, remessa: t.remessa, motivo, cnpj: so(t.documento) });
  }
  if (!executar) return { candidatos: cand, config: await configCobranca() };
  const n = Number(seq) || 0;
  if (n) { const cfg = await configCobranca(); if (n < cfg.proxRemessa) return { error: `O nº ${n} é menor que o próximo permitido (${cfg.proxRemessa}).` }; await salvarConfig({ proxRemessa: n }); }
  const ids = [], erros = [];
  for (const c of cand) {
    const ins = instrDe.get(c.id);
    if (ins) {
      if (ins.status !== "PENDENTE") await prisma.boletoInstrucao.update({ where: { id: ins.id }, data: { status: "PENDENTE", remessaId: null, retornoTxt: `REENVIO (REPROCESSAMENTO) · ${quem || "ERP"}` } });
      ids.push(ins.id); continue;
    }
    const t = await prisma.finTitulo.findUnique({ where: { id: c.id } });
    if (!t.documento || ![11, 14].includes(so(t.documento).length)) { erros.push(`${c.titulo} (${c.parceiro}): sem CNPJ/CPF`); continue; }
    const data = {};
    let nn = t.nossoNumero ? nossoBase(t) : null;
    if (!nn) { const cfg = await configCobranca(); nn = String(cfg.proxNossoNumero).padStart(11, "0"); await salvarConfig({ proxNossoNumero: cfg.proxNossoNumero + 1 }); data.nossoNumero = nn + dvNossoNumero(CONTA_PADRAO.carteira, nn); }
    if (!t.numeroDoc) data.numeroDoc = seuNumero(t);
    data.formaPagamento = "BOLETO";
    if (!t.cobranca) data.cobranca = "EMITIDO";
    await prisma.finTitulo.update({ where: { id: t.id }, data: { ...data, atualizadoPorNome: quem || null } });
    const i = await prisma.boletoInstrucao.create({ data: { tituloId: t.id, tipo: "REGISTRO", ocorrencia: TIPOS.REGISTRO.oc, dados: { nossoNumero: nn, documento: data.numeroDoc || t.numeroDoc, reprocessamento: true }, criadoPorNome: quem || null } });
    ids.push(i.id);
  }
  if (!ids.length) return { error: `Nada a enviar. ${erros.join(" · ")}` };
  const r = await gerarRemessaPendentes(quem, ids);
  return { ...r, erros: [...erros, ...(r.erros || [])], candidatos: cand.length };
}

// ---------- v1448 — lixeira da remessa (30 dias): instruções tiradas da fila, remessas vistadas e arquivos de remessa excluídos ----------
const DIAS_LIX = 30;
export async function lixeiraRemessa() {
  const lim = new Date(Date.now() - DIAS_LIX * 86400000);
  const ins = (await prisma.boletoInstrucao.findMany({ where: { status: "CANCELADA", updatedAt: { gte: lim } }, orderBy: { updatedAt: "desc" }, take: 300 }))
    .filter((i) => i.dados?._lixeira);
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: [...new Set(ins.map((i) => i.tituloId))] } }, select: { id: true, titulo: true, parceiro: true, valor: true, valorBruto: true } });
  const T = Object.fromEntries(ts.map((t) => [t.id, t]));
  const rems = await prisma.boletoRemessa.findMany({ where: { vistaEm: { gte: lim } }, orderBy: { vistaEm: "desc" }, select: { id: true, sequencial: true, arquivo: true, qtd: true, vistaEm: true, vistaPor: true } });
  const arqs = await prisma.finConfig.findMany({ where: { chave: { startsWith: "LIXEIRA|REM|" } } });
  const arquivos = [];
  for (const a of arqs) { let v = {}; try { v = JSON.parse(a.valor); } catch {} if (new Date(v.em || 0) < lim) { await prisma.finConfig.delete({ where: { chave: a.chave } }).catch(() => null); continue; } arquivos.push({ chave: a.chave, nome: v.dados?.nome, em: v.em, por: v.por }); }
  const expira = (em) => new Date(new Date(em).getTime() + DIAS_LIX * 86400000).toISOString();
  return { itens: [
    ...ins.map((i) => ({ tipo: "INSTRUCAO", id: i.id, nome: `${TIPOS[i.tipo]?.nome || i.tipo} · ${T[i.tituloId]?.titulo || `conta ${i.tituloId}`} · ${T[i.tituloId]?.parceiro || ""}`, valor: T[i.tituloId] ? Number(T[i.tituloId].valorBruto || T[i.tituloId].valor) : null, em: i.dados._lixeira.em, por: i.dados._lixeira.por, expira: expira(i.dados._lixeira.em) })),
    ...rems.map((r) => ({ tipo: "REMESSA", id: r.id, nome: `Remessa ${r.sequencial} · ${r.arquivo} · ${r.qtd} instrução(ões)`, em: r.vistaEm, por: r.vistaPor, expira: expira(r.vistaEm) })),
    ...arquivos.map((a) => ({ tipo: "ARQUIVO", id: a.chave, nome: `Arquivo de remessa ${a.nome || ""}`, em: a.em, por: a.por, expira: expira(a.em) })),
  ].sort((a, b) => String(b.em).localeCompare(String(a.em))) };
}
export async function restaurarLixeiraRemessa(tipo, id) {
  if (tipo === "INSTRUCAO") {
    const i = await prisma.boletoInstrucao.findUnique({ where: { id: Number(id) || 0 } });
    if (!i || i.status !== "CANCELADA") return { error: "Instrução não está na lixeira." };
    const t = await prisma.finTitulo.findUnique({ where: { id: i.tituloId } });
    if (!t || !["ABERTO", "EXECUCAO"].includes(t.status)) return { error: `A conta está ${String(t?.status || "excluída").toLowerCase()}: não dá para voltar a instrução.` };
    if (i.tipo === "REGISTRO" && entreEmpresas(t)) return { error: "Conta entre NORT e Meridian é sempre PIX — o boleto não volta." };
    if (await prisma.boletoInstrucao.findFirst({ where: { tituloId: i.tituloId, tipo: i.tipo, status: "PENDENTE" } })) return { error: "Já existe a mesma instrução esperando a remessa." };
    const { _lixeira, ...dados } = i.dados || {};
    await prisma.boletoInstrucao.update({ where: { id: i.id }, data: { status: "PENDENTE", dados } });
    if (i.tipo === "REGISTRO") await prisma.finTitulo.update({ where: { id: t.id }, data: { formaPagamento: "BOLETO" } }).catch(() => null);
    return { ok: true };
  }
  if (tipo === "REMESSA") { await prisma.boletoRemessa.update({ where: { id: Number(id) }, data: { vistaEm: null, vistaPor: null } }); return { ok: true }; }
  if (tipo === "ARQUIVO") {
    const a = await prisma.finConfig.findUnique({ where: { chave: String(id) } });
    if (!a) return { error: "Arquivo não está mais na lixeira." };
    const v = JSON.parse(a.valor);
    const d = { ...v.dados }; delete d.id;
    for (const k of ["dataArquivo", "createdAt"]) if (d[k]) d[k] = new Date(d[k]);
    if (!(await prisma.finRemessa.findUnique({ where: { hash: d.hash } }))) await prisma.finRemessa.create({ data: d });
    await prisma.finConfig.delete({ where: { chave: a.chave } });
    return { ok: true };
  }
  return { error: "Item inválido." };
}
// arquivo de remessa (do KM) excluído: guarda a cópia por 30 dias
export async function remessaParaLixeira(id, quem) {
  const r = await prisma.finRemessa.findUnique({ where: { id: Number(id) } });
  if (!r) return;
  await prisma.finConfig.create({ data: { chave: `LIXEIRA|REM|${r.id}|${Date.now()}`, valor: JSON.stringify({ em: new Date().toISOString(), por: quem || null, dados: r }) } });
}
