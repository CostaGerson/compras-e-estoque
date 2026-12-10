// v1319 — Fechamento mensal de clientes (ex.: Flip, período 25→24).
//   Cadastro do cliente: fechamento { ativo, diaIni, diaFim, diaEnvio, portalNort, pagamento: { dias: "30/60", tipo, forma } }.
//   Entram: pedidos do ERP do cliente lançados com a condição "Fechamento" (ainda não faturados, emissão até o fim do período)
//   + produção do portal no sistema Nort (DTF por metro + Uber) criada dentro do período.
//   Grupos de faturamento: NORT (DTF e sublimação) → NF-e de produto da NORT + contas no financeiro NORT;
//   MERIDIAN serviço → NFS-e consolidada; MERIDIAN material → NF-e consolidada; contas no financeiro Meridian.
//   Fechar: lança as contas que ainda não saíram com NF, fatura os pedidos, envia o e-mail com o analítico e devolve o card do WhatsApp.
import { prisma } from "@/lib/prisma";

const dig = (s) => String(s || "").replace(/\D/g, "");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const up = (s) => String(s || "").trim().toUpperCase();
const sem = (s) => up(s).normalize("NFD").replace(/[̀-ͯ]/g, "");
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const br = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const brl = (v) => r2(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dUTC = (iso) => new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const NCM_DTF = "49089000";   // transfers (decalcomanias) — editável na tela de emissão
export const FORMAS = { BOLETO_BRADESCO: "Boleto Bradesco", PIX: "PIX", TRANSFERENCIA: "Transferência", CARTAO_CREDITO: "Cartão de crédito", CARTAO_DEBITO: "Cartão de débito", DINHEIRO: "Dinheiro", OUTRO: "Outro" };
const FORMA_PORTAL = { BOLETO_BRADESCO: "BOLETO", PIX: "PIX", TRANSFERENCIA: "TED", CARTAO_CREDITO: "CARTAO", CARTAO_DEBITO: "CARTAO", DINHEIRO: "DINHEIRO" };

// ---------- período ----------
const ultDia = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();   // m 1..12
const dataDe = (a, m, d) => { while (m < 1) { m += 12; a--; } while (m > 12) { m -= 12; a++; } return `${a}-${String(m).padStart(2, "0")}-${String(Math.min(d, ultDia(a, m))).padStart(2, "0")}`; };
const somaMes = (comp, k) => { let [a, m] = comp.split("-").map(Number); m += k; while (m < 1) { m += 12; a--; } while (m > 12) { m -= 12; a++; } return `${a}-${String(m).padStart(2, "0")}`; };
// competência AAAA-MM = mês do fim do período. Período: diaIni do mês anterior até diaFim do mês (diaIni ≤ diaFim → mesmo mês)
export function periodo(fe, comp) {
  const [a, m] = comp.split("-").map(Number);
  const di = Number(fe.diaIni) || 1, df = Number(fe.diaFim) || ultDia(a, m);
  const de = di <= df ? dataDe(a, m, di) : dataDe(a, m - 1, di);
  const ate = dataDe(a, m, df);
  // envio: dia de envio depois do fim → mesmo mês; senão, mês seguinte
  const de2 = Number(fe.diaEnvio) || df + 1;
  const envio = de2 > df ? dataDe(a, m, de2) : dataDe(a, m + 1, de2);
  const rotulo = `${de.slice(8, 10)} ${MESES[Number(de.slice(5, 7)) - 1]} — ${ate.slice(8, 10)} ${MESES[Number(ate.slice(5, 7)) - 1]} ${ate.slice(0, 4)}`;
  return { competencia: comp, de, ate, envio, rotulo };
}
// competência do período que contém a data
export function competenciaDe(fe, iso = hojeBR()) {
  const comp = iso.slice(0, 7);
  const p = periodo(fe, comp);
  if (iso > p.ate) return somaMes(comp, 1);
  if (iso < p.de) return somaMes(comp, -1);
  return comp;
}

// ---------- condição de pagamento do fechamento ----------
function somaDias(iso, dias, uteis) {
  const d = dUTC(iso);
  if (!uteis) { d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); }
  let n = dias; while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (![0, 6].includes(d.getUTCDay())) n--; }
  return d.toISOString().slice(0, 10);
}
export function parcelasFech(fe, valor, base = hojeBR()) {
  const ds = String(fe?.pagamento?.dias || "30").split("/").map((x) => Number(x)).filter((x) => Number.isFinite(x) && x >= 0);
  const lista = ds.length ? ds : [30];
  const uteis = fe?.pagamento?.tipo === "UTEIS";
  const cada = r2(valor / lista.length);
  let acum = 0;
  return lista.map((dias, i) => { const v = i === lista.length - 1 ? r2(valor - acum) : cada; acum = r2(acum + v); return { n: i + 1, de: lista.length, dias, venc: somaDias(base, dias, uteis), valor: v }; }).filter((x) => x.valor > 0);
}
export const textoCondFech = (fe) => `${String(fe?.pagamento?.dias || "30").split("/").join(" / ")} ${fe?.pagamento?.tipo === "UTEIS" ? "DU" : "DD"} DO FECHAMENTO${fe?.pagamento?.forma ? ` · ${up(FORMAS[fe.pagamento.forma] || fe.pagamento.forma)}` : ""}`;

// ---------- montagem ----------
const variantes = (cnpj) => { const d = dig(cnpj); if (!d) return []; const p14 = d.length > 11 && d.length < 14 ? d.padStart(14, "0") : d;
  const fmt = p14.length === 14 ? p14.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : p14; return [...new Set([d, p14, p14.replace(/^0+/, ""), fmt])]; };
const itensDe = (p) => (Array.isArray(p.itens) ? p.itens : []).filter((i) => Number(i.qtd) > 0 || Number(i.total) > 0);
export const ehNort = (p) => /\bDTF\b|SUBLIMA/.test(sem([p.tipoPedido, ...itensDe(p).map((i) => i.descricao)].join(" ")));
const ehServico = (p) => /SERVI/.test(sem(p.tipoPedido));
export const GRUPOS = {
  "NORT|NFE": { empresa: "NORT", modelo: "NFE", nome: "NORT · DTF e sublimação", nota: "NF-e de produto (NORT)" },
  "MERIDIAN|NFSE": { empresa: "MERIDIAN", modelo: "NFSE", nome: "MERIDIAN · Serviços", nota: "NFS-e (Meridian)" },
  "MERIDIAN|NFE": { empresa: "MERIDIAN", modelo: "NFE", nome: "MERIDIAN · Materiais", nota: "NF-e (Meridian)" },
};
// v1544 — cliente do Portal NORT (ex.: Flip): a NORT cobra o fechamento inteiro. A parte da Meridian (serviços/materiais) fica no
//   financeiro NORT; quando a NORT recebe, o valor vira um lançamento no acerto Meridian × NORT (a NORT recebeu um dinheiro da Meridian).
export const cobraNort = (fe) => !!fe?.portalNort;
const viaNort = (m, g) => g.empresa === "NORT" || cobraNort(m.fechamento);
const grupoDoPedido = (p) => (ehNort(p) ? "NORT|NFE" : ehServico(p) ? "MERIDIAN|NFSE" : "MERIDIAN|NFE");

async function lerNort(portal, de, ate) {
  if (!portal) return { pedidos: [], aviso: null };
  try {
    const { configLeitura, getNort } = await import("@/lib/nortLeitura");
    const cfg = await configLeitura();
    if (!cfg.url || !cfg.token) return { pedidos: [], aviso: "Leitura do sistema Nort não configurada (Dados › Integrações › NORT)." };
    const j = await getNort(cfg, `/api/erp/fechamento?portal=${encodeURIComponent(portal)}&de=${de}&ate=${ate}`);
    const sm = Array.isArray(j.sem_metragem) ? j.sem_metragem : [];
    return { pedidos: Array.isArray(j.pedidos) ? j.pedidos : [], precos: j.precos || null,
      aviso: sm.length ? `Sistema Nort: ${sm.length} pedido(s) sem metragem (${sm.slice(0, 8).join(", ")}${sm.length > 8 ? "…" : ""}) — ficam sem valor até lançar a metragem.` : null };
  } catch (e) { return { pedidos: [], aviso: `Não consegui ler o sistema Nort: ${e.message}` }; }
}

// linhas da NF de cada grupo (consolidadas)
function itensNfDoGrupo(g) {
  const m = new Map();
  if (g.dtf.length) {
    for (const x of g.dtf) {
      if (!(Number(x.metragem) > 0) || !(Number(x.preco) > 0)) continue;
      const k = `DTF|${x.preco}`;
      const a = m.get(k) || { codigo: "DTF", descricao: "IMPRESSAO DTF (TRANSFER) - METRO LINEAR", ncm: NCM_DTF, unidade: "M", qtd: 0, valorUnit: Number(x.preco) };
      a.qtd = r3(a.qtd + Number(x.metragem)); m.set(k, a);
    }
  }
  for (const p of g.pedidos) for (const i of itensDe(p)) {
    const preco = Number(i.preco) || (Number(i.total) && Number(i.qtd) ? r2(Number(i.total) / Number(i.qtd)) : 0);
    const k = `${i.codigo || ""}|${sem(i.descricao)}|${preco}`;
    const a = m.get(k) || { codigo: i.codigo || "", descricao: up(i.descricao).slice(0, 120), ncm: "", unidade: "UN", qtd: 0, valorUnit: preco };
    a.qtd = r3(a.qtd + (Number(i.qtd) || 0)); m.set(k, a);
  }
  return [...m.values()].filter((x) => x.qtd > 0);
}

export async function clientesComFechamento() {
  const l = await prisma.cliente.findMany({ where: { ativo: true }, orderBy: { razaoSocial: "asc" }, select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true, fechamento: true } });
  return l.filter((c) => c.fechamento?.ativo);
}
const nomeCli = (c) => up(c.nomeFantasia || c.razaoSocial);

export async function montar(clienteId, comp) {
  const c = await prisma.cliente.findUnique({ where: { id: Number(clienteId) } });
  if (!c?.fechamento?.ativo) return { error: "Cliente sem fechamento mensal no cadastro." };
  const fe = c.fechamento;
  const per = periodo(fe, comp || competenciaDe(fe));
  const reg = await prisma.fechamento.findUnique({ where: { clienteId_competencia: { clienteId: c.id, competencia: per.competencia } } });
  if (reg?.status === "FECHADO" && reg.dados) return { ...reg.dados, registro: saidaReg(reg) };
  const avisos = [];
  // pedidos do ERP com a condição Fechamento, ainda não faturados, lançados até o fim do período
  // v1544 — cliente com fechamento: todo pedido dele em andamento (vendido) entra no fechamento, com ou sem a condição "Fechamento"
  const peds = (await prisma.pedidoVenda.findMany({ where: { status: "ANDAMENTO", interno: false, cnpj: { in: variantes(c.cnpj) } }, orderBy: { numero: "asc" } }))
    .filter((p) => !(Array.isArray(p.nfsFaturadas) && p.nfsFaturadas.length) && (!p.semNota || p.pagamento?.fechamento))
    .filter((p) => !p.emissao || p.emissao.toISOString().slice(0, 10) <= per.ate);
  const nort = await lerNort(fe.portalNort, per.de, per.ate);
  if (nort.aviso) avisos.push(nort.aviso);
  const grupos = {};
  const novo = (k) => (grupos[k] ||= { chave: k, ...GRUPOS[k], pedidos: [], dtf: [], metros: 0, uber: 0, valorDtf: 0, valorPedidos: 0, total: 0 });
  for (const x of nort.pedidos) {
    const g = novo("NORT|NFE");
    g.dtf.push({ numero: x.numero, data: x.data, status: x.status, metragem: x.metragem, preco: x.preco, valor: r2(x.valor), uber: r2(x.uber), total: r2(x.total) });
    g.metros = r3(g.metros + (Number(x.metragem) || 0)); g.uber = r2(g.uber + (Number(x.uber) || 0)); g.valorDtf = r2(g.valorDtf + (Number(x.valor) || 0));
  }
  for (const p of peds) {
    const g = novo(grupoDoPedido(p));
    g.pedidos.push({ numero: p.numero, emissao: p.emissao ? p.emissao.toISOString().slice(0, 10) : null, identificador: p.identificador || null, tipoPedido: p.tipoPedido || null, total: r2(p.total),
      itens: itensDe(p).map((i) => ({ codigo: i.codigo || null, descricao: i.descricao, qtd: Number(i.qtd) || 0, preco: Number(i.preco) || 0, total: r2(i.total || Number(i.qtd) * Number(i.preco)) })) });
    g.valorPedidos = r2(g.valorPedidos + Number(p.total || 0));
  }
  const notas = Array.isArray(reg?.notas) ? reg.notas : [];
  const lista = Object.keys(GRUPOS).filter((k) => grupos[k]).map((k) => {
    const g = grupos[k];
    g.total = r2(g.valorDtf + g.uber + g.valorPedidos);
    g.itensNf = itensNfDoGrupo(g);
    g.nota = notas.find((n) => n.grupo === k && n.ok) || null;
    return g;
  });
  const total = r2(lista.reduce((s, g) => s + g.total, 0));
  return { cliente: { id: c.id, nome: nomeCli(c), razao: up(c.razaoSocial), cnpj: dig(c.cnpj), emailNf: c.emailNf || null, telefones: c.telefones || null }, fechamento: fe, condicao: textoCondFech(fe),
    periodo: per, grupos: lista, total, parcelas: parcelasFech(fe, total), avisos, registro: reg ? saidaReg(reg) : null };
}
const saidaReg = (r) => ({ id: r.id, status: r.status, notas: r.notas || [], titulos: r.titulos || [], envio: r.envio || null, fechadoEm: r.fechadoEm, fechadoPor: r.fechadoPor });

async function registro(m) {
  return prisma.fechamento.upsert({ where: { clienteId_competencia: { clienteId: m.cliente.id, competencia: m.periodo.competencia } },
    create: { clienteId: m.cliente.id, cliente: m.cliente.nome, cnpj: m.cliente.cnpj, competencia: m.periodo.competencia, de: m.periodo.de, ate: m.periodo.ate },
    update: {} });
}

// lista do card: por cliente, o período anterior (a fechar) e o atual (em aberto)
export async function painel() {
  const cs = await clientesComFechamento();
  const out = [];
  for (const c of cs) {
    const atual = competenciaDe(c.fechamento);
    const regs = await prisma.fechamento.findMany({ where: { clienteId: c.id }, orderBy: { competencia: "desc" }, take: 12 });
    // v1429 — o ERP fecha a partir do período que começa em 25/11/2026 (o de 25/10–24/11 foi fechado fora do sistema)
    const inicio = String(c.fechamento?.inicio || "2026-11-25").slice(0, 10);
    const comps = [...new Set([atual, somaMes(atual, -1), ...regs.map((r) => r.competencia)])].filter((k) => periodo(c.fechamento, k).de >= inicio).sort().reverse().slice(0, 6);
    out.push({ id: c.id, nome: nomeCli(c), cnpj: dig(c.cnpj), condicao: textoCondFech(c.fechamento), fechamento: c.fechamento,
      periodos: comps.map((k) => { const r = regs.find((x) => x.competencia === k); const p = periodo(c.fechamento, k);
        return { ...p, atual: k === atual, status: r?.status || (k > atual ? "FUTURO" : k === atual ? "EM ABERTO" : "A FECHAR"), total: r?.dados?.total ?? null, fechadoEm: r?.fechadoEm || null }; }) });
  }
  return out;
}

// ---------- NF do grupo ----------
const quemDe = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase() || null;
function descricaoNfse(m, g) {
  const linhas = g.pedidos.map((p) => `PEDIDO ${p.numero}${p.identificador ? ` (${up(p.identificador)})` : ""}: ${p.itens.map((i) => `${up(i.descricao)} ${Number(i.qtd).toLocaleString("pt-BR")} PÇ`).join("; ")} = ${brl(p.total)}`);
  return [`SERVIÇOS PRESTADOS NO PERÍODO DE ${br(m.periodo.de)} A ${br(m.periodo.ate)} (FECHAMENTO MENSAL).`, ...linhas, `PAGAMENTO: ${textoCondFech(m.fechamento)}.`].join("\n").slice(0, 2000);
}

// rascunho da NF do grupo para conferir na tela
export async function rascunhoNota(clienteId, comp, chave) {
  const m = await montar(clienteId, comp);
  if (m.error) return m;
  const g = m.grupos.find((x) => x.chave === chave);
  if (!g) return { error: "Grupo sem valores neste fechamento." };
  if (g.nota) return { error: `Este grupo já tem nota: ${g.nota.numero}.` };
  const dup = parcelasFech(m.fechamento, g.total);
  if (g.modelo === "NFSE") {
    const { configNfse } = await import("@/lib/nfseNacional");
    const cfg = await configNfse();
    return { grupo: chave, modelo: "NFSE", empresa: g.empresa, ambiente: cfg.ambiente, cTribNac: cfg.cTribNac, valor: g.total, descricao: descricaoNfse(m, g), dup };
  }
  const itens = g.itensNf.map((i) => ({ ...i }));
  const { ncmPeloNome } = await import("@/lib/nfePedido");
  for (const i of itens) if (!i.ncm) i.ncm = ncmPeloNome(i.descricao)?.ncm || "";
  const { dadosTributarios } = await import("@/lib/tributario");
  const t = await dadosTributarios();
  const infCpl = [`Fechamento mensal ${br(m.periodo.de)} a ${br(m.periodo.ate)}`, g.pedidos.length ? `Pedidos ${g.pedidos.map((p) => p.numero).join(", ")}` : "", g.dtf.length ? `Producao DTF ${g.dtf.length} pedido(s) - ${g.metros.toLocaleString("pt-BR")} m` : ""].filter(Boolean).join(" | ");
  return { grupo: chave, modelo: "NFE", empresa: g.empresa, ambiente: t.empresas[g.empresa]?.ambiente || "PRODUCAO", itens, vFrete: g.uber, valor: g.total, infCpl, dup,
    avisos: [...(itens.some((i) => !i.ncm) ? ["Há itens sem NCM: preencha antes de emitir."] : []), ...(g.dtf.some((x) => !(Number(x.metragem) > 0)) ? ["Há pedidos DTF sem metragem: ficam fora da nota."] : [])] };
}

async function destinatario(cli) {
  const c = await prisma.cliente.findUnique({ where: { id: cli.id } });
  const { ibgeMunicipio } = await import("@/lib/nfePedido");
  const doc = dig(c.cnpj);
  const dest = { cnpj: doc.length === 14 ? doc : "", cpf: doc.length === 11 ? doc : "", nome: c.razaoSocial || c.nomeFantasia, ie: c.inscricaoEstadual || "",
    logradouro: c.logradouro || "", numero: c.numero || "", complemento: c.complemento || "", bairro: c.bairro || "", municipio: c.municipio || "",
    uf: (c.uf || "MG").toUpperCase(), cep: c.cep || "", codigoMunicipio: ibgeMunicipio(c.municipio, c.uf), email: c.emailNf || "", telefone: dig(c.telefones).slice(0, 11) };
  let contrib = !!(dest.ie && !/ISENT/i.test(dest.ie));
  try { const { situacaoIcms } = await import("@/lib/contribuinte"); const s = await situacaoIcms({ cnpj: doc, uf: dest.uf, clienteId: c.id }); if (s && !s.error) { contrib = !!s.contribuinte; if (contrib && s.ie) dest.ie = s.ie; } } catch {}
  if (!contrib) dest.ie = "";
  dest.indIEDest = contrib ? 1 : 9;
  return { dest, contrib };
}

// emite a NF do grupo: nota = { itens?, descricao?, valor?, cTribNac?, ambiente?, infCpl? } (conferida na tela)
export async function emitirNota(clienteId, comp, chave, nota, u) {
  const quem = quemDe(u);
  const m = await montar(clienteId, comp);
  if (m.error) return m;
  if (m.registro?.status === "FECHADO") return { error: "Fechamento já encerrado." };
  const g = m.grupos.find((x) => x.chave === chave);
  if (!g) return { error: "Grupo sem valores neste fechamento." };
  if (g.nota) return { error: `Este grupo já tem nota: ${g.nota.numero}.` };
  const reg = await registro(m);
  const ref = `FECH ${reg.id}`;
  const forma = m.fechamento?.pagamento?.forma || null;
  let res;
  if (g.modelo === "NFSE") {
    const { configNfse, emitirNfse } = await import("@/lib/nfseNacional");
    const { consultarCnpj } = await import("@/lib/nfsePedido");
    const cfg = await configNfse();
    const tc = await consultarCnpj(m.cliente.cnpj);
    if (tc.error) return { error: `Tomador: ${tc.error}` };
    const ambiente = nota?.ambiente === "HOMOLOGACAO" ? "HOMOLOGACAO" : nota?.ambiente === "PRODUCAO" ? "PRODUCAO" : cfg.ambiente;
    const valor = Number(String(nota?.valor ?? g.total).replace(",", ".")) || g.total;
    const r = await emitirNfse({ empresa: "MERIDIAN", ambiente, toma: tc.tomador, serv: { cTribNac: nota?.cTribNac || cfg.cTribNac, descricao: String(nota?.descricao || descricaoNfse(m, g)).slice(0, 2000) }, valor, pedidoNumero: ref, quem, dados: { tomador: tc.tomador, fechamento: reg.id } });
    if (r.error) return r;
    res = { ok: !!r.ok, modelo: "NFSE", empresa: "MERIDIAN", ambiente: r.nota?.ambiente, emissaoId: r.nota?.id, numero: r.nota?.numero ? `NFS-e ${r.nota.numero}` : null, status: r.nota?.status, motivo: r.nota?.xMotivo || r.erro || null, valor };
    if (r.ok && r.nota?.ambiente === "PRODUCAO") {
      try {
        const x = await prisma.nfseEmissao.findUnique({ where: { id: r.nota.id } });
        res.fiscal = await registrarFiscal({ nome: `NFSe-${x.chaveAcesso}.xml`, xml: x.xmlNfse }, m, g, !cobraNort(m.fechamento), u);
        if (forma === "BOLETO_BRADESCO" && res.fiscal?.fiscalNotaId) res.boletos = await (await import("@/lib/boletos")).emitirBoletosDaNota(res.fiscal.fiscalNotaId, quem).catch((e) => ({ erros: [e.message] }));
        await (await import("@/lib/nfPdfContas")).pdfNfseNasContas(r.nota.id, res.fiscal?.fiscalNotaId, quem).catch(() => 0);
        res.email = await (await import("@/lib/nfEnvioCliente")).enviarNfseAoCliente(r.nota.id, { boletoIds: res.boletos?.contas || [] }).catch((e) => ({ ok: false, erro: e.message }));
      } catch (e) { res.fiscalErro = e.message; }
    }
  } else {
    const { dest, contrib } = await destinatario(m.cliente);
    if (dest.uf !== "MG" && !contrib) return { error: "Cliente não contribuinte fora de MG (DIFAL): emita esta nota pela tela do pedido." };
    for (const [k, rot] of [["logradouro", "endereço"], ["bairro", "bairro"], ["municipio", "município"], ["codigoMunicipio", "código IBGE do município"], ["cep", "CEP"]]) if (!String(dest[k] || "").trim()) return { error: `Cliente sem ${rot} no cadastro.` };
    const { naturezaPara } = await import("@/lib/tributario");
    const { aliquotaIcms } = await import("@/lib/icmsInterestadual");
    const { TPAG_DA_FORMA } = await import("@/lib/nfePedido");
    const nat = await naturezaPara("VENDA");
    const fora = dest.uf !== "MG";
    const cfop = (fora ? nat?.cfopForaEstado : nat?.cfopEstado) || (fora ? "6101" : "5101");
    const fonte = Array.isArray(nota?.itens) && nota.itens.length ? nota.itens : g.itensNf;
    const itens = fonte.map((i) => ({ codigo: String(i.codigo || "").slice(0, 60), descricao: up(i.descricao).slice(0, 120), ncm: dig(i.ncm), cfop, unidade: i.unidade || "UN", qtd: Number(String(i.qtd).replace(",", ".")) || 0,
      valorUnit: Number(String(i.valorUnit).replace(",", ".")) || 0, desconto: 0, pICMS: fora ? aliquotaIcms("MG", dest.uf) : 12 })).filter((i) => i.qtd > 0 && i.valorUnit > 0);
    if (!itens.length) return { error: "Nenhum item com quantidade e preço." };
    if (itens.some((i) => i.ncm.length !== 8)) return { error: "Há item sem NCM (8 dígitos)." };
    const vFrete = r2(nota?.vFrete ?? g.uber);
    const total = r2(itens.reduce((s, i) => s + r2(i.qtd * i.valorUnit), 0) + vFrete);
    const dup = parcelasFech(m.fechamento, total).map((x) => ({ venc: x.venc, valor: x.valor }));
    const n = { natOp: nat?.nome || "VENDA DE PRODUCAO DO ESTABELECIMENTO", indPres: nat?.presenca ?? 9, indFinal: contrib ? 0 : 1, dest, itens, difalUf: null,
      modFrete: vFrete > 0 ? 0 : 9, volumes: [], transportadora: null, vFrete, infCpl: String(nota?.infCpl || "").slice(0, 2000) || `Fechamento mensal ${br(m.periodo.de)} a ${br(m.periodo.ate)}`,
      dup, pag: [{ indPag: dup.some((x) => x.venc > hojeBR()) ? 1 : 0, tPag: TPAG_DA_FORMA[forma] || "15" }] };
    const { emitir } = await import("@/lib/nfeEmissao");
    const r = await emitir(n, { empresa: g.empresa, ambiente: nota?.ambiente, quem, origem: "FECHAMENTO", pedidoNumero: ref });
    if (r.error) return r;
    res = { ok: !!r.ok, modelo: "NFE", empresa: g.empresa, ambiente: r.nota?.ambiente, emissaoId: r.nota?.id, numero: r.nota?.numero ? `NF ${r.nota.numero}` : null, status: r.nota?.status, motivo: r.nota?.xMotivo || null, valor: total };
    if (r.ok && r.nota?.ambiente === "PRODUCAO") {
      try {
        const x = await prisma.nfeEmissao.findUnique({ where: { id: r.nota.id } });
        res.fiscal = await registrarFiscal({ nome: `${x.chave}-procNFe.xml`, xml: x.xmlProc }, m, g, g.empresa === "MERIDIAN" && !cobraNort(m.fechamento), u);
        if (g.empresa === "MERIDIAN") {
          if (forma === "BOLETO_BRADESCO" && res.fiscal?.fiscalNotaId) res.boletos = await (await import("@/lib/boletos")).emitirBoletosDaNota(res.fiscal.fiscalNotaId, quem).catch((e) => ({ erros: [e.message] }));
          await (await import("@/lib/nfPdfContas")).pdfNfeNasContas(r.nota.id, quem).catch(() => 0);
        }
        res.email = await (await import("@/lib/nfEnvioCliente")).enviarNfeAoCliente(r.nota.id, { boletoIds: res.boletos?.contas || [] }).catch((e) => ({ ok: false, erro: e.message }));
      } catch (e) { res.fiscalErro = e.message; }
    }
  }
  // guarda no fechamento (só a de produção autorizada conta como a nota do grupo)
  const ok = res.ok && res.ambiente === "PRODUCAO";
  const fr = await prisma.fechamento.findUnique({ where: { id: reg.id } });
  const notas = [...(Array.isArray(fr.notas) ? fr.notas : []), { grupo: chave, empresa: res.empresa, modelo: res.modelo, ambiente: res.ambiente, emissaoId: res.emissaoId, numero: res.numero, status: res.status,
    valor: res.valor, ok, fiscalNotaId: res.fiscal?.fiscalNotaId || null, em: new Date().toISOString(), por: quem }];
  await prisma.fechamento.update({ where: { id: reg.id }, data: { notas } });
  // NORT: contas no financeiro NORT já com o nº da NF
  if (ok && viaNort(m, g)) res.titulos = await contasGrupo(reg.id, m, g, res.numero, quem);
  return res;
}

// NF autorizada → movimento fiscal. Meridian: lança as contas pela condição do fechamento. NORT: só registra (contas vão para o financeiro NORT).
async function registrarFiscal(arq, m, g, lancar, u) {
  if (!arq.xml) return { erro: "Sem XML autorizado." };
  const { analisar, gravar } = await import("@/lib/fiscal");
  const a = await analisar([arq]);
  const n = a.notas?.[0];
  if (!n) return { erro: a.erros?.join(" · ") || "XML não lido pelo movimento fiscal." };
  if (lancar) {
    const parc = parcelasFech(m.fechamento, Number(n.valor), n.emissao || hojeBR());
    const modelo = n.parcelas?.[0] || {};
    n.parcelas = parc.map((q) => ({ ...modelo, parcela: String(q.n), vencimento: q.venc, valor: q.valor, valorNf: undefined, semVencimento: false, marcado: true, situacao: "NOVA", tituloId: null, chaveImport: `${n.chaveRegistro}|${q.n}` }));
    n.decisao = "LANCAR";
  } else { n.decisao = "REGISTRAR"; n.motivoSemConta = g.empresa === "MERIDIAN" ? "FECHAMENTO · COBRADO PELA NORT (ACERTO MERIDIAN × NORT)" : "FECHAMENTO · CONTAS NO FINANCEIRO NORT"; }
  const gr = await gravar([{ ...n, naoCasar: true }], u);
  const fn = await prisma.fiscalNota.findFirst({ where: { chaveRegistro: n.chaveRegistro }, select: { id: true } });
  return { ok: true, resultado: Array.isArray(gr) ? gr[0] : gr, fiscalNotaId: fn?.id || null };
}

// contas a receber de um grupo (sem NF de produção ou NORT): MERIDIAN → contas a receber; NORT → financeiro NORT (Portal)
async function contasGrupo(fechId, m, g, nfNumero, quem) {
  const parc = parcelasFech(m.fechamento, g.total, hojeBR());
  const forma = m.fechamento?.pagamento?.forma || null;
  const comp = `${m.periodo.competencia.slice(5, 7)}/${m.periodo.competencia.slice(0, 4)}`;
  const desc = (q) => `${nfNumero ? `${nfNumero} - ` : ""}FECHAMENTO ${comp} - ${m.cliente.nome}${q.de > 1 ? ` (PARC ${q.n} DE ${q.de})` : ""}`.slice(0, 160);
  const obs = `FECHAMENTO MENSAL ${br(m.periodo.de)} A ${br(m.periodo.ate)} · ${g.nome}${g.pedidos.length ? ` · PEDIDOS ${g.pedidos.map((p) => p.numero).join(", ")}` : ""}${g.dtf.length ? ` · DTF ${g.dtf.length} PEDIDO(S) ${g.metros.toLocaleString("pt-BR")} M` : ""}`.slice(0, 1000);
  const out = [];
  if (viaNort(m, g)) {
    const { clienteNortRow, garantirPlano } = await import("@/lib/portalFin");
    const daMeridian = g.empresa === "MERIDIAN";
    const cli = await clienteNortRow();
    if (!cli) throw new Error("Cliente NORT SPORTS não cadastrado: contas do financeiro NORT não geradas.");
    await garantirPlano(cli.id);
    const conta = await prisma.portalFinConta.findFirst({ where: { clienteId: cli.id, codigo: "1.01" }, select: { id: true } });
    for (const q of parc) {
      const chave = `FECH|${fechId}|${g.chave}|${q.n}`;
      const d = { clienteId: cli.id, tipo: "RECEBER", descricao: desc(q), parceiro: m.cliente.nome, numeroDoc: nfNumero || `FECH ${comp}`, parcela: q.n, parcelas: q.de, grupoParcelas: `FECH|${fechId}|${g.chave}`,
        valor: q.valor, vencimento: dUTC(q.venc), contaId: conta?.id || null, formaPagamento: FORMA_PORTAL[forma] || null, empresa: "NORT",
        observacao: daMeridian ? `${obs} · VALOR DA MERIDIAN COBRADO PELA NORT: ao receber, vira lançamento no acerto Meridian × NORT`.slice(0, 1000) : obs };
      if (daMeridian) d.descricao = `${desc(q)} · ${g.modelo === "NFSE" ? "SERVIÇOS" : "MATERIAIS"} MERIDIAN`.slice(0, 160);
      const ja = await prisma.portalFinTitulo.findUnique({ where: { chave } });
      const t = ja ? (ja.status === "PAGO" ? ja : await prisma.portalFinTitulo.update({ where: { id: ja.id }, data: { ...d, atualizadoPorNome: quem } }))
        : await prisma.portalFinTitulo.create({ data: { ...d, chave, status: "ABERTO", criadoPorNome: quem } });
      out.push({ grupo: g.chave, empresa: "NORT", id: t.id, valor: q.valor, venc: q.venc });
    }
  } else {
    const { servicoDe } = await import("@/lib/servicosLista");
    const sv = g.modelo === "NFSE" ? servicoDe(null, g.pedidos.flatMap((p) => p.itens.map((i) => i.descricao)).join(" ")) : null;
    const cc = await prisma.finConta.findUnique({ where: { codigo: sv?.conta || "1111000" }, select: { id: true } }).catch(() => null);
    for (const q of parc) {
      const chave = `FECH|${fechId}|${g.chave}|${q.n}`;
      const d = { tipo: "RECEBER", titulo: desc(q), parceiro: m.cliente.nome, documento: m.cliente.cnpj || null, numeroDoc: nfNumero || `FECH ${comp}${q.de > 1 ? ` · ${q.n}/${q.de}` : ""}`,
        emissao: dUTC(hojeBR()), valor: q.valor, vencimento: dUTC(q.venc), competencia: q.venc.slice(0, 7), previsao: false, rateio: cc ? [{ contaId: cc.id, pct: 100 }] : [], forma: "FECHAMENTO", observacao: obs };
      const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: chave }, select: { id: true, status: true } });
      const t = ja ? (ja.status !== "ABERTO" && ja.status !== "CANCELADO" ? ja : await prisma.finTitulo.update({ where: { id: ja.id }, data: { ...d, status: "ABERTO", atualizadoPorNome: quem } }))
        : await prisma.finTitulo.create({ data: { ...d, chaveImport: chave, criadoPorNome: quem } });
      out.push({ grupo: g.chave, empresa: "MERIDIAN", id: t.id, valor: q.valor, venc: q.venc });
    }
  }
  const fr = await prisma.fechamento.findUnique({ where: { id: fechId } });
  await prisma.fechamento.update({ where: { id: fechId }, data: { titulos: [...(Array.isArray(fr.titulos) ? fr.titulos : []).filter((x) => x.grupo !== g.chave), ...out] } });
  return out;
}

// ---------- fechar ----------
export function textoWhatsapp(m) {
  const L = [`*FECHAMENTO ${m.cliente.nome}*`, `Período: ${br(m.periodo.de)} a ${br(m.periodo.ate)}`, ""];
  for (const g of m.grupos) {
    L.push(`*${g.nome}*${g.nota?.numero ? ` · ${g.nota.numero}` : ""}`);
    if (g.dtf.length) L.push(`DTF: ${g.dtf.length} pedido(s) · ${g.metros.toLocaleString("pt-BR")} m · ${brl(g.valorDtf)}`);
    if (g.uber > 0) L.push(`Uber: ${brl(g.uber)}`);
    for (const p of g.pedidos) L.push(`Pedido ${p.numero}${p.identificador ? ` (${p.identificador})` : ""}: ${brl(p.total)}`);
    L.push(`Subtotal: *${brl(g.total)}*`, "");
  }
  L.push(`*TOTAL: ${brl(m.total)}*`, `Pagamento: ${textoCondFech(m.fechamento).toLowerCase()}`);
  for (const q of parcelasFech(m.fechamento, m.total)) L.push(`• ${br(q.venc)}: ${brl(q.valor)}`);
  return L.join("\n");
}
function htmlEmail(m) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const td = 'style="padding:4px 8px;border-bottom:1px solid #e5e7eb"', tdr = 'style="padding:4px 8px;border-bottom:1px solid #e5e7eb;text-align:right"';
  let h = `<div style="font-family:Arial,sans-serif;font-size:13px;color:#111"><p>Olá,</p><p>Segue o fechamento de <b>${esc(m.cliente.nome)}</b> do período de <b>${br(m.periodo.de)}</b> a <b>${br(m.periodo.ate)}</b>.</p>`;
  for (const g of m.grupos) {
    h += `<h3 style="margin:16px 0 6px;color:#001E41">${esc(g.nome)}${g.nota?.numero ? ` · ${esc(g.nota.numero)}` : ""}</h3><table style="border-collapse:collapse;width:100%;max-width:720px">`;
    if (g.dtf.length) {
      h += `<tr><th align="left" ${td}>Pedido DTF</th><th align="left" ${td}>Data</th><th ${tdr}>Metros</th><th ${tdr}>R$/m</th><th ${tdr}>Impressão</th><th ${tdr}>Uber</th><th ${tdr}>Total</th></tr>`;
      for (const x of g.dtf) h += `<tr><td ${td}>${esc(x.numero)}</td><td ${td}>${br(x.data)}</td><td ${tdr}>${x.metragem != null ? Number(x.metragem).toLocaleString("pt-BR") : "—"}</td><td ${tdr}>${x.preco ? brl(x.preco) : "—"}</td><td ${tdr}>${brl(x.valor)}</td><td ${tdr}>${x.uber ? brl(x.uber) : "—"}</td><td ${tdr}>${brl(x.total)}</td></tr>`;
    }
    if (g.pedidos.length) {
      h += `<tr><th align="left" ${td}>Pedido</th><th align="left" ${td} colspan="5">Itens</th><th ${tdr}>Total</th></tr>`;
      for (const p of g.pedidos) h += `<tr><td ${td}>${esc(p.numero)}</td><td ${td} colspan="5">${esc([p.identificador, p.itens.map((i) => `${i.descricao} × ${Number(i.qtd).toLocaleString("pt-BR")}`).join("; ")].filter(Boolean).join(" · "))}</td><td ${tdr}>${brl(p.total)}</td></tr>`;
    }
    h += `<tr><td ${td} colspan="6"><b>Subtotal</b></td><td ${tdr}><b>${brl(g.total)}</b></td></tr></table>`;
  }
  h += `<p style="font-size:15px"><b>Total do fechamento: ${brl(m.total)}</b></p><p>Pagamento: ${esc(textoCondFech(m.fechamento).toLowerCase())}<br>${parcelasFech(m.fechamento, m.total).map((q) => `${br(q.venc)} — ${brl(q.valor)}`).join("<br>")}</p>`;
  h += `<p>As notas fiscais e boletos seguem em e-mails próprios.</p><p>Obrigado!</p></div>`;
  return h;
}

export async function fechar(clienteId, comp, u, { enviarEmail = true } = {}) {
  const quem = quemDe(u);
  const m = await montar(clienteId, comp);
  if (m.error) return m;
  if (m.registro?.status === "FECHADO") return { error: "Fechamento já encerrado." };
  if (!m.grupos.length || !(m.total > 0)) return { error: "Nada a fechar neste período." };
  const reg = await registro(m);
  const titulos = [];
  for (const g of m.grupos) {
    if (g.total <= 0) continue;
    const comNfMeridian = g.nota && g.empresa === "MERIDIAN" && !cobraNort(m.fechamento);   // contas já saíram pelo movimento fiscal
    const jaNort = g.nota && viaNort(m, g) && (Array.isArray(reg.titulos) ? reg.titulos : []).some((t) => t.grupo === g.chave);
    if (comNfMeridian || jaNort) continue;
    titulos.push(...await contasGrupo(reg.id, m, g, g.nota?.numero || null, quem));
  }
  // pedidos do ERP: faturados pelo fechamento
  const comp2 = `${m.periodo.competencia.slice(5, 7)}/${m.periodo.competencia.slice(0, 4)}`;
  for (const g of m.grupos) for (const p of g.pedidos) {
    const pv = await prisma.pedidoVenda.findUnique({ where: { numero: p.numero } });
    if (!pv || pv.status !== "ANDAMENTO") continue;
    const nf = g.nota?.numero || null;
    await prisma.pedidoVenda.update({ where: { id: pv.id }, data: { status: "FATURADO", faturadoEm: new Date(), vlEntregar: 0, qtEntregar: 0,
      ...(nf ? { nfNumero: nf } : { semNota: true, semNotaPor: quem, semNotaEm: new Date() }),
      obs: [pv.obs, `FATURADO NO FECHAMENTO ${comp2}${nf ? ` (${nf})` : " (SEM NOTA)"}`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || "SISTEMA" } });
    await prisma.pp.updateMany({ where: { numero: p.numero }, data: { status: "FATURADO" } }).catch(() => null);
  }
  const snap = { ...m, registro: undefined };
  const wpp = textoWhatsapp(m);
  let email = null;
  if (enviarEmail) {
    try {
      const { emailsNfDoCliente } = await import("@/lib/nfEnvioCliente");
      const { enviarEmail: env, emailDisponivel, EMAIL_EMPRESA } = await import("@/lib/email");
      const { emails } = await emailsNfDoCliente({ doc: m.cliente.cnpj });
      if (!emails.length) email = { ok: false, erro: "Cliente sem e-mail de NF/cobrança no cadastro." };
      else if (!(await emailDisponivel())) email = { ok: false, erro: "E-mail do ERP não configurado." };
      else { await env({ para: emails, cc: [EMAIL_EMPRESA.MERIDIAN], assunto: `Fechamento ${comp2} - ${m.cliente.nome} - ${brl(m.total)}`, html: htmlEmail(m), texto: wpp.replace(/\*/g, "") }); email = { ok: true, para: emails };
      }
    } catch (e) { email = { ok: false, erro: e.message }; }
  }
  const fr = await prisma.fechamento.update({ where: { id: reg.id }, data: { status: "FECHADO", dados: snap, fechadoEm: new Date(), fechadoPor: quem, envio: { email, whatsapp: wpp, em: new Date().toISOString() } } });
  return { ok: true, titulos, email, whatsapp: wpp, registro: saidaReg(fr) };
}

// reabre (só se nenhuma conta foi paga): cancela as contas sem NF, volta os pedidos para o a faturar do fechamento
export async function reabrir(clienteId, comp, u) {
  const quem = quemDe(u);
  const reg = await prisma.fechamento.findUnique({ where: { clienteId_competencia: { clienteId: Number(clienteId), competencia: comp } } });
  if (!reg || reg.status !== "FECHADO") return { error: "Fechamento não está encerrado." };
  const ts = Array.isArray(reg.titulos) ? reg.titulos : [];
  for (const t of ts) {
    const x = t.empresa === "NORT" ? await prisma.portalFinTitulo.findUnique({ where: { id: t.id }, select: { status: true } }) : await prisma.finTitulo.findUnique({ where: { id: t.id }, select: { status: true } });
    if (x?.status === "PAGO") return { error: "Há conta do fechamento já paga: não dá para reabrir." };
  }
  const comNf = new Set((Array.isArray(reg.notas) ? reg.notas : []).filter((n) => n.ok).map((n) => n.grupo));
  for (const t of ts) {
    if (comNf.has(t.grupo)) continue;
    if (t.empresa === "NORT") await prisma.portalFinTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem } }).catch(() => null);
    else await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem } }).catch(() => null);
  }
  for (const g of reg.dados?.grupos || []) for (const p of g.pedidos || []) {
    if (comNf.has(g.chave)) continue;   // pedido com NF emitida segue faturado
    const pv = await prisma.pedidoVenda.findUnique({ where: { numero: p.numero } });
    if (!pv || pv.status !== "FATURADO") continue;
    await prisma.pedidoVenda.update({ where: { id: pv.id }, data: { status: "ANDAMENTO", semNota: false, semNotaPor: null, semNotaEm: null, vlEntregar: pv.total,
      obs: String(pv.obs || "").replace(/ · FATURADO NO FECHAMENTO [^·]*/g, "").slice(0, 1000), atualizadoPorNome: quem } });
    await prisma.pp.updateMany({ where: { numero: p.numero, status: "FATURADO" }, data: { status: "LANCADO" } }).catch(() => null);
  }
  await prisma.fechamento.update({ where: { id: reg.id }, data: { status: "ABERTO", dados: null, titulos: ts.filter((t) => comNf.has(t.grupo)), fechadoEm: null, fechadoPor: null } });
  return { ok: true };
}

// v1544 — conta do fechamento com valor da Meridian, cobrada pela NORT, foi recebida: lançamento no acerto Meridian × NORT
//   (conta a receber "NORT - …" na guia NORT = a NORT deve esse valor à Meridian). Estorno da baixa cancela o lançamento.
export async function acertoDaBaixaFechamento(t, quem = null) {
  const m = /^FECH\|(\d+)\|MERIDIAN\|/.exec(String(t?.chave || ""));
  if (!m) return null;
  const chave = `NORTFECH|${t.id}`;
  const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: chave }, select: { id: true, status: true } });
  if (t.status !== "PAGO") {
    if (ja && ja.status === "ABERTO") await prisma.finTitulo.update({ where: { id: ja.id }, data: { status: "CANCELADO", atualizadoPorNome: quem || "SISTEMA" } });
    return { cancelado: !!ja };
  }
  const valor = r2(Number(t.valorPago ?? t.valor));
  const dt = t.dataPagamento ? new Date(t.dataPagamento) : new Date();
  const fe = await prisma.fechamento.findUnique({ where: { id: Number(m[1]) }, select: { cliente: true, competencia: true } }).catch(() => null);
  const comp = fe?.competencia ? `${fe.competencia.slice(5, 7)}/${fe.competencia.slice(0, 4)}` : "";
  const dados = { tipo: "RECEBER", titulo: `NORT - FECHAMENTO ${comp} ${fe?.cliente || t.parceiro || ""} · VALOR MERIDIAN RECEBIDO PELA NORT`.replace(/\s+/g, " ").slice(0, 190), parceiro: "NORT SPORTS",
    numeroDoc: t.numeroDoc || `FECH ${comp}`, emissao: dt, valor, vencimento: dt, competencia: dt.toISOString().slice(0, 7), previsao: false, rateio: [], forma: "PEDIDO",
    observacao: `${t.descricao || ""} · recebido pela NORT em ${dt.toISOString().slice(0, 10).split("-").reverse().join("/")}: a NORT deve este valor à Meridian.`.slice(0, 1000) };
  if (ja) await prisma.finTitulo.update({ where: { id: ja.id }, data: { ...dados, status: "ABERTO", atualizadoPorNome: quem || "SISTEMA" } });
  else await prisma.finTitulo.create({ data: { ...dados, chaveImport: chave, criadoPorNome: quem || "SISTEMA" } });
  return { valor };
}

// v1544 — pedido de cliente com fechamento mensal não é faturado sozinho: entra no fechamento em aberto
export async function bloqueioFechamento(p) {
  if (!p || p.interno || !dig(p.cnpj)) return null;
  const c = await prisma.cliente.findFirst({ where: { ativo: true, cnpj: { in: variantes(p.cnpj) } }, select: { razaoSocial: true, nomeFantasia: true, fechamento: true } }).catch(() => null);
  if (!c?.fechamento?.ativo) return null;
  const per = periodo(c.fechamento, competenciaDe(c.fechamento));
  return `Pedido de ${nomeCli(c)}, cliente com fechamento mensal: ele entra no fechamento em aberto (${br(per.de)} a ${br(per.ate)}) e é faturado em Fechamentos, junto com os demais.`;
}

// v1551 — "faturar sem NF" de pedido de cliente com fechamento: sai do a faturar e entra no fechamento em aberto (as contas saem no fechamento)
export async function entrarNoFechamento(numero, quem) {
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!p) return { error: "Pedido não encontrado." };
  const c = await prisma.cliente.findFirst({ where: { ativo: true, cnpj: { in: variantes(p.cnpj) } }, select: { fechamento: true } }).catch(() => null);
  if (!c?.fechamento?.ativo) return { error: "Cliente sem fechamento mensal." };
  const per = periodo(c.fechamento, competenciaDe(c.fechamento));
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { semNota: true, semNotaPor: quem || null, semNotaEm: new Date(), pagamento: { ...(p.pagamento || {}), fechamento: true },
    obs: [p.obs, `NO FECHAMENTO ${per.competencia.slice(5, 7)}/${per.competencia.slice(0, 4)} (${br(per.de)} A ${br(per.ate)}) · ${quem || "SISTEMA"}`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || "SISTEMA" } });
  return { ok: true, fechamento: true, periodo: per, lancadas: [{ tipo: `NO FECHAMENTO (envio ${br(per.envio)})`, valor: r2(p.vlEntregar ?? p.total), data: per.envio }] };
}
