// v1267 — o cliente é ou não contribuinte do ICMS? (decide indIEDest, CFOP 6107/6108 e o DIFAL da venda para fora de MG)
//   1) SEFAZ da UF do cliente — consulta cadastro (CadConsultaCadastro4, Cadastro Centralizado de Contribuintes) com o certificado A1 da Meridian
//   2) reserva: inscrições estaduais ligadas ao CNPJ (publica.cnpj.ws, que reúne SINTEGRA/CCC)
//   CPF → não contribuinte. O resultado fica no cadastro do cliente (contribuinteIcms, ieSituacao, ieFonte, ieConsultaEm) e vale por 30 dias.
import { prisma } from "@/lib/prisma";
import { soap } from "@/lib/nfeSefaz";
import { certificado } from "@/lib/nfeCert";

const dig = (s) => String(s || "").replace(/\D/g, "");
const tag = (xml, t) => (String(xml).match(new RegExp(`<(?:\\w+:)?${t}>([^<]*)</(?:\\w+:)?${t}>`)) || [])[1] || null;
const blocos = (xml, t) => String(xml).match(new RegExp(`<(?:\\w+:)?${t}[\\s>][\\s\\S]*?</(?:\\w+:)?${t}>`, "g")) || [];

// webservices de consulta cadastro (produção). UF sem serviço próprio cai na consulta de reserva.
const SVRS = "https://cad.svrs.rs.gov.br/ws/cadconsultacadastro/cadconsultacadastro4.asmx";
export const WS_CAD = {
  MG: "https://nfe.fazenda.mg.gov.br/nfe2/services/CadConsultaCadastro4",
  SP: "https://nfe.fazenda.sp.gov.br/ws/cadconsultacadastro4.asmx",
  RS: "https://cad.sefazrs.rs.gov.br/ws/cadconsultacadastro/cadconsultacadastro4.asmx",
  PR: "https://nfe.sefa.pr.gov.br/nfe/CadConsultaCadastro4",
  BA: "https://nfe.sefaz.ba.gov.br/webservices/CadConsultaCadastro4/CadConsultaCadastro4.asmx",
  GO: "https://nfe.sefaz.go.gov.br/nfe/services/CadConsultaCadastro4",
  MS: "https://nfe.sefaz.ms.gov.br/ws/CadConsultaCadastro4",
  MT: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/CadConsultaCadastro4",
  PE: "https://nfe.sefaz.pe.gov.br/nfe-service/services/CadConsultaCadastro4",
  AC: SVRS, ES: SVRS, PB: SVRS, RN: SVRS, SC: SVRS,
};

export async function consultarSefaz(cnpj, uf) {
  const url = WS_CAD[uf];
  if (!url) return { error: `A SEFAZ-${uf} não oferece a consulta cadastro por webservice.` };
  let c; try { c = await certificado("MERIDIAN"); } catch (e) { return { error: e.message }; }
  if (!c) return { error: "Sem certificado digital da Meridian no ERP." };
  const corpo = `<ConsCad xmlns="http://www.portalfiscal.inf.br/nfe" versao="2.00"><infCons><xServ>CONS-CAD</xServ><UF>${uf}</UF><CNPJ>${dig(cnpj)}</CNPJ></infCons></ConsCad>`;
  let r; try { r = await soap(url, "CadConsultaCadastro4", corpo, { key: c.keyPem, cert: c.certPem, ca: c.cadeia }); } catch (e) { return { error: `SEFAZ-${uf} sem resposta: ${e.message}` }; }
  const cStat = tag(r.xml, "cStat"), xMotivo = tag(r.xml, "xMotivo");
  if (cStat === "259") return { contribuinte: false, ie: null, situacao: "SEM IE NA UF", fonte: `SEFAZ-${uf}`, xMotivo };
  if (!["111", "112"].includes(cStat)) return { error: `SEFAZ-${uf}: ${cStat || `HTTP ${r.http}`} ${xMotivo || ""}`.trim() };
  const cads = blocos(r.xml, "infCad").map((b) => ({ ie: tag(b, "IE"), cSit: tag(b, "cSit"), nome: tag(b, "xNome") }));
  const ativa = cads.find((x) => x.cSit === "1" && dig(x.ie));
  return ativa ? { contribuinte: true, ie: dig(ativa.ie), situacao: "HABILITADO", fonte: `SEFAZ-${uf}` }
    : { contribuinte: false, ie: dig(cads[0]?.ie) || null, situacao: "NÃO HABILITADO", fonte: `SEFAZ-${uf}` };
}

export async function consultarReserva(cnpj, uf) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(`https://publica.cnpj.ws/cnpj/${dig(cnpj)}`, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (r.status === 429) return { error: "Consulta de reserva com limite de uso: tente de novo em 1 minuto." };
    if (!r.ok) return { error: `Consulta de reserva: HTTP ${r.status}` };
    const j = await r.json();
    const ies = (j?.estabelecimento?.inscricoes_estaduais || []).filter((x) => !uf || x?.estado?.sigla === uf);
    const ativa = ies.find((x) => x.ativo && dig(x.inscricao_estadual));
    return ativa ? { contribuinte: true, ie: dig(ativa.inscricao_estadual), situacao: "ATIVA", fonte: "CNPJ.ws (SINTEGRA)" }
      : { contribuinte: false, ie: dig(ies[0]?.inscricao_estadual) || null, situacao: ies.length ? "IE INATIVA" : "SEM IE NA UF", fonte: "CNPJ.ws (SINTEGRA)" };
  } catch (e) { return { error: `Consulta de reserva: ${e.name === "AbortError" ? "sem resposta em 15 s" : e.message}` }; }
  finally { clearTimeout(t); }
}

// consulta e grava no cliente; forcar ignora o cache de 30 dias
export async function situacaoIcms({ cnpj, uf, clienteId = null, forcar = false }) {
  let d = dig(cnpj); if (d.length > 11 && d.length < 14) d = d.padStart(14, "0");
  uf = String(uf || "").toUpperCase();
  if (d.length === 11) return { contribuinte: false, situacao: "PESSOA FÍSICA", fonte: "CPF" };
  if (d.length !== 14 || !/^[A-Z]{2}$/.test(uf)) return { error: "Informe o CNPJ e a UF do cliente." };
  const c = clienteId ? await prisma.cliente.findUnique({ where: { id: clienteId } }).catch(() => null)
    : await prisma.cliente.findFirst({ where: { cnpj: { in: [...new Set([d, d.replace(/^0+/, "")])] } } }).catch(() => null);
  if (!forcar && c?.ieConsultaEm && c.contribuinteIcms != null && Date.now() - new Date(c.ieConsultaEm).getTime() < 30 * 86400e3 && (c.uf || "").toUpperCase() === uf)
    return { contribuinte: c.contribuinteIcms, ie: c.inscricaoEstadual || null, situacao: c.ieSituacao, fonte: c.ieFonte, em: c.ieConsultaEm, cache: true };
  let r = await consultarSefaz(d, uf);
  const erroSefaz = r.error || null;
  if (r.error) r = await consultarReserva(d, uf);
  if (r.error) return { error: [erroSefaz, r.error].filter(Boolean).join(" · ") };
  const em = new Date();
  if (c) await prisma.cliente.update({ where: { id: c.id }, data: { contribuinteIcms: r.contribuinte, ieSituacao: r.situacao, ieFonte: r.fonte, ieConsultaEm: em,
    ...(r.contribuinte && r.ie ? { inscricaoEstadual: r.ie } : {}) } }).catch((e) => console.log("contribuinte/gravar:", e.message));
  return { ...r, em, avisoSefaz: erroSefaz };
}

// v1273 — "Completar cadastro": Receita (BrasilAPI → Minha Receita → CNPJ.ws) + SEFAZ da UF / SINTEGRA → cadastro geral do cliente
//   Preenche o que está vazio no cadastro (não apaga o que já foi digitado) e devolve o destinatário para a NF.
export async function completarCadastro(cnpj, { clienteId = null, nomePedido = null } = {}) {
  let d = dig(cnpj); if (d.length > 11 && d.length < 14) d = d.padStart(14, "0");
  if (d.length !== 14) return { error: "CNPJ com 14 dígitos." };
  const { consultarReceita } = await import("@/lib/cnpjConsulta");
  const r = await consultarReceita(d);
  if (r.error) return r;
  const x = r.dados;
  let c = clienteId ? await prisma.cliente.findUnique({ where: { id: Number(clienteId) } }).catch(() => null)
    : await prisma.cliente.findFirst({ where: { cnpj: { in: [...new Set([d, d.replace(/^0+/, "")])] } } }).catch(() => null);
  const novo = { razaoSocial: x.nome, nomeFantasia: x.fantasia || null, logradouro: x.logradouro, numero: x.numero, complemento: x.complemento || null, bairro: x.bairro, municipio: x.municipio,
    uf: x.uf, cep: x.cep, emailNf: x.email || null, inscricaoEstadual: x.ie || null };
  const vazio = (v) => v == null || String(v).trim() === "";
  if (c) {
    const data = Object.fromEntries(Object.entries(novo).filter(([k, v]) => !vazio(v) && vazio(c[k])));
    if (dig(c.cnpj) !== d) data.cnpj = d;
    if (Object.keys(data).length) c = await prisma.cliente.update({ where: { id: c.id }, data });
  } else c = await prisma.cliente.create({ data: { ...Object.fromEntries(Object.entries(novo).filter(([, v]) => !vazio(v))), razaoSocial: x.nome || String(nomePedido || "").toUpperCase(), cnpj: d } });
  const sit = await situacaoIcms({ cnpj: d, uf: c.uf || x.uf, clienteId: c.id, forcar: true }).catch((e) => ({ error: e.message }));
  c = await prisma.cliente.findUnique({ where: { id: c.id } });
  return { ok: true, fonte: x.fonte, situacao: sit, cliente: { id: c.id },
    dest: { nome: c.razaoSocial, cnpj: d, ie: sit && !sit.error && !sit.contribuinte ? "" : c.inscricaoEstadual || "", email: c.emailNf || "", logradouro: c.logradouro || "", numero: c.numero || "",
      complemento: c.complemento || "", bairro: c.bairro || "", municipio: c.municipio || "", uf: (c.uf || "").toUpperCase(), cep: c.cep || "", telefone: dig(c.telefones).slice(0, 11) } };
}

// v1302 — "Atualizar cadastro" na tela da NF-e: o destinatário editado na tela vira o cadastro do cliente
//   e atualiza os pedidos dele (lançamentos ainda não faturados: nome, IE, endereço; pedidos de venda em andamento: nome)
export async function atualizarCadastroDoDest(dest, quem) {
  let d = dig(dest?.cnpj); if (d.length > 11 && d.length < 14) d = d.padStart(14, "0");
  if (![11, 14].includes(d.length)) return { error: "Informe o CNPJ/CPF do destinatário." };
  const t = (v) => (v == null ? null : String(v).trim() || null), U = (v) => (t(v) ? t(v).toUpperCase() : null);
  const data = { razaoSocial: U(dest.nome), inscricaoEstadual: t(dest.ie) ? dig(dest.ie) || U(dest.ie) : null, logradouro: U(dest.logradouro), numero: U(dest.numero), complemento: U(dest.complemento),
    bairro: U(dest.bairro), municipio: U(dest.municipio), uf: U(dest.uf), cep: dig(dest.cep) || null };
  if (t(dest.email)) {
    const { validarEmails, juntarEmails } = await import("@/lib/nfEnvioCliente");
    const er = await validarEmails(dest.email); if (er.length) return { error: `E-mail inválido: ${er.join(" · ")}` };
    data.emailNf = juntarEmails([dest.email]);
  }
  if (!data.razaoSocial) return { error: "Informe a razão social." };
  let c = await prisma.cliente.findFirst({ where: { cnpj: { in: [...new Set([d, d.replace(/^0+/, "")])] } } });
  c = c ? await prisma.cliente.update({ where: { id: c.id }, data: { ...data, cnpj: d } }) : await prisma.cliente.create({ data: { ...data, cnpj: d, ativo: true } });
  const end = [[data.logradouro, data.numero].filter(Boolean).join(", "), data.complemento, data.bairro, [data.municipio, data.uf].filter(Boolean).join("/"), data.cep].filter(Boolean).join(" - ");
  const docs = [...new Set([d, d.replace(/^0+/, "")])];
  // v1402 — pedidos NORT/loja (CNPJ da NORT, nome "NORT - CLIENTE FINAL") não são renomeados
  const canal = await prisma.pp.findMany({ where: { clienteCnpj: { in: docs }, canalVenda: { not: null }, numero: { not: null } }, select: { numero: true } }).catch(() => []);
  const pps = await prisma.pp.updateMany({ where: { clienteCnpj: { in: docs }, canalVenda: null, status: { notIn: ["FATURADO", "CANCELADO"] } },
    data: { clienteNome: data.razaoSocial, ...(data.inscricaoEstadual ? { clienteIe: data.inscricaoEstadual } : {}), ...(end ? { clienteEndereco: end } : {}) } }).catch(() => ({ count: 0 }));
  const pvs = await prisma.pedidoVenda.updateMany({ where: { cnpj: { in: docs }, status: "ANDAMENTO", ...(canal.length ? { numero: { notIn: canal.map((x) => x.numero) } } : {}) }, data: { cliente: data.razaoSocial, ...(quem ? { atualizadoPorNome: quem } : {}) } }).catch(() => ({ count: 0 }));
  return { ok: true, clienteId: c.id, lancamentos: pps.count, pedidos: pvs.count };
}

// v1330 — completa em lote os cadastros de clientes pela Receita: só preenche o que está vazio (não sobrescreve)
//   Roda em segundo plano (1 consulta a cada ~1,5 s para não ser bloqueado); progresso em FinConfig "CLIENTES|RECEITA_LOTE".
const K_LOTE = "CLIENTES|RECEITA_LOTE";
async function gravarLote(v) { const valor = JSON.stringify(v); await prisma.finConfig.upsert({ where: { chave: K_LOTE }, create: { chave: K_LOTE, valor }, update: { valor } }).catch(() => null); }
export async function statusLoteReceita() { try { return JSON.parse((await prisma.finConfig.findUnique({ where: { chave: K_LOTE } }))?.valor || "null"); } catch { return null; } }
export async function iniciarLoteReceita(quem, { todos = false } = {}) {
  if (globalThis.__loteReceita) return { error: "Já está rodando.", status: await statusLoteReceita() };
  const cs = await prisma.cliente.findMany({ where: { ativo: true, cnpj: { not: null } }, select: { id: true, cnpj: true, razaoSocial: true, nomeFantasia: true, logradouro: true, numero: true, bairro: true, municipio: true, uf: true, cep: true, inscricaoEstadual: true, emailNf: true, complemento: true } });
  const vazio = (v) => v == null || String(v).trim() === "";
  const alvo = cs.filter((c) => { const d = dig(c.cnpj); return d.length >= 12 && d.length <= 14 && (todos || ["logradouro", "bairro", "municipio", "uf", "cep"].some((k) => vazio(c[k]))); });
  // primeiro os clientes com boleto esperando remessa (instrução de registro pendente)
  try {
    const pend = await prisma.boletoInstrucao.findMany({ where: { status: "PENDENTE" }, select: { tituloId: true } });
    const docs = new Set((await prisma.finTitulo.findMany({ where: { id: { in: pend.map((x) => x.tituloId) } }, select: { documento: true } })).map((t) => dig(t.documento)));
    alvo.sort((x, y) => (docs.has(dig(y.cnpj)) ? 1 : 0) - (docs.has(dig(x.cnpj)) ? 1 : 0));
  } catch {}
  const st = { inicio: new Date().toISOString(), por: quem || null, total: alvo.length, feitos: 0, atualizados: 0, semNovidade: 0, erros: [], fim: null };
  await gravarLote(st);
  globalThis.__loteReceita = true;
  (async () => {
    const { consultarReceita } = await import("@/lib/cnpjConsulta");
    try {
      for (const c of alvo) {
        try {
          const r = await consultarReceita(c.cnpj);
          if (r.error) st.erros.push(`${c.nomeFantasia || c.razaoSocial || c.cnpj}: ${r.error}`.slice(0, 160));
          else {
            const x = r.dados;
            const novo = { razaoSocial: x.nome, nomeFantasia: x.fantasia || null, logradouro: x.logradouro, numero: x.numero, complemento: x.complemento || null, bairro: x.bairro, municipio: x.municipio,
              uf: x.uf, cep: x.cep, emailNf: x.email || null, inscricaoEstadual: x.ie || null };
            const data = Object.fromEntries(Object.entries(novo).filter(([k, v]) => !vazio(v) && vazio(c[k])));
            if (Object.keys(data).length) { await prisma.cliente.update({ where: { id: c.id }, data }); st.atualizados++; } else st.semNovidade++;
          }
        } catch (e) { st.erros.push(`${c.nomeFantasia || c.razaoSocial || c.cnpj}: ${e.message}`.slice(0, 160)); }
        st.feitos++;
        if (st.feitos % 5 === 0) await gravarLote(st);
        await new Promise((ok) => setTimeout(ok, 1500));
      }
    } finally { st.fim = new Date().toISOString(); await gravarLote(st); globalThis.__loteReceita = false; }
  })();
  return { ok: true, status: st };
}

// v1402 — devolve o nome "NORT - CLIENTE FINAL" aos pedidos NORT/loja renomeados pelo "Atualizar cadastro" da NF para a NORT
export async function restaurarNomesNort() {
  const K = "FIX|v1402|NOMES-NORT";
  if (await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null)) return 0;
  const pps = await prisma.pp.findMany({ where: { canalVenda: { not: null }, numero: { not: null } }, select: { id: true, numero: true, clienteNome: true, clienteFinal: true } });
  let n = 0;
  for (const p of pps) {
    const cf = p.clienteFinal && typeof p.clienteFinal === "object" ? p.clienteFinal : {};
    const nf = String((cf.tipo === "PJ" ? cf.razaoSocial || cf.nome : cf.nome) || "").trim().toUpperCase();
    if (!nf) continue;
    const nome = `NORT - ${nf}`.slice(0, 120);
    if (p.clienteNome !== nome) { await prisma.pp.update({ where: { id: p.id }, data: { clienteNome: nome } }); n++; }
    await prisma.pedidoVenda.updateMany({ where: { numero: p.numero, NOT: { cliente: nome } }, data: { cliente: nome } }).catch(() => null);
  }
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), n }) } }).catch(() => null);
  return n;
}
