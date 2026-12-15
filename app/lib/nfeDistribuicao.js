// v1446 — sugestão #118: NFs emitidas contra a Meridian (Distribuição DF-e do Ambiente Nacional).
//   Uma vez por dia (ao abrir o movimento fiscal) ou no botão "Buscar agora": consulta a SEFAZ pelo último NSU com o
//   certificado A1 da empresa e guarda cada NF recebida (resumo ou XML completo). O movimento fiscal pergunta se
//   importa cada uma: Importar registra a Ciência da Operação (quando só veio o resumo), baixa o XML completo e abre o
//   fluxo normal de importação (conferência, contas a pagar, estoque). Ignorar tira da lista.
//   Regras da SEFAZ: sem documento novo (cStat 137) ou consumo indevido (656), só consultar de novo depois de 1 h.
import https from "https";
import zlib from "zlib";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { certificado, EMPRESAS_NFE } from "@/lib/nfeCert";
import { assinatura, dhBrasil, NS } from "@/lib/nfeXml";

const URL_DIST = "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx";
const URL_EVENTO_AN = "https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx";
const UF_MG = "31";
const tag = (xml, t) => (String(xml).match(new RegExp(`<(?:\\w+:)?${t}>([^<]*)</(?:\\w+:)?${t}>`)) || [])[1] || null;
const K = (emp) => `NFE|DIST|${emp}`;
const UMA_HORA = 60 * 60 * 1000;

function post(url, env, c) {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname: u.hostname, port: 443, path: u.pathname, method: "POST", key: c.keyPem, cert: c.certPem, ca: c.cadeia,
      rejectUnauthorized: false, minVersion: "TLSv1.2", timeout: 40000,
      headers: { "Content-Type": "application/soap+xml; charset=utf-8", "Content-Length": Buffer.byteLength(env) } },
    (res) => { let d = ""; res.setEncoding("utf8"); res.on("data", (x) => (d += x)); res.on("end", () => resolve({ http: res.statusCode, xml: d })); });
    req.on("timeout", () => req.destroy(new Error("a SEFAZ não respondeu em 40 s")));
    req.on("error", reject);
    req.end(env);
  });
}
const envelope = (corpo) => `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg>${corpo}</nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>`;

async function chamarDist(emp, filtro) {
  const c = await certificado(emp);
  const corpo = `<distDFeInt xmlns="${NS}" versao="1.01"><tpAmb>1</tpAmb><cUFAutor>${UF_MG}</cUFAutor><CNPJ>${EMPRESAS_NFE[emp]}</CNPJ>${filtro}</distDFeInt>`;
  const r = await post(URL_DIST, envelope(corpo), c);
  const docs = [...String(r.xml).matchAll(/<(?:\w+:)?docZip[^>]*NSU="(\d+)"[^>]*schema="([^"]+)"[^>]*>([^<]+)<\/(?:\w+:)?docZip>/g)]
    .map(([, nsu, schema, b64]) => { let xml = ""; try { xml = zlib.gunzipSync(Buffer.from(b64, "base64")).toString("utf8"); } catch {} return { nsu, schema, xml }; });
  return { http: r.http, cStat: tag(r.xml, "cStat"), xMotivo: tag(r.xml, "xMotivo"), ultNSU: tag(r.xml, "ultNSU"), maxNSU: tag(r.xml, "maxNSU"), docs, bruto: r.xml };
}

// resumo (resNFe) ou XML completo (nfeProc) → campos da lista
function dadosDoc(d) {
  const x = d.xml;
  const res = /^resNFe/.test(d.schema), proc = /^procNFe/.test(d.schema);
  if (!res && !proc) return null;   // eventos (resEvento/procEvento) não entram na lista
  const chave = res ? tag(x, "chNFe") : ((x.match(/Id="NFe(\d{44})"/) || [])[1] || tag(x, "chNFe"));
  const emit = res ? null : (x.match(/<emit>[\s\S]*?<\/emit>/) || [""])[0];
  return {
    chave, tipo: res ? "RESUMO" : "NFE",
    cnpjEmit: res ? tag(x, "CNPJ") || tag(x, "CPF") : tag(emit, "CNPJ") || tag(emit, "CPF"),
    emitente: res ? tag(x, "xNome") : tag(emit, "xNome"),
    valor: Number(res ? tag(x, "vNF") : tag((x.match(/<ICMSTot>[\s\S]*?<\/ICMSTot>/) || [""])[0], "vNF")) || null,
    emissao: (res ? tag(x, "dhEmi") : tag(x, "dhEmi")) || null,
    numero: res ? (chave ? String(Number(chave.slice(25, 34))) : null) : tag(x, "nNF"),
    situacaoSefaz: res ? tag(x, "cSitNFe") : "1",
  };
}

async function gravarDoc(emp, d) {
  const dd = dadosDoc(d); if (!dd || !dd.chave) return false;
  const ja = await prisma.nfeDistDoc.findUnique({ where: { empresa_chave: { empresa: emp, chave: dd.chave } } }).catch(() => null);
  const data = { nsu: d.nsu, schema: d.schema, tipo: dd.tipo, cnpjEmit: dd.cnpjEmit, emitente: dd.emitente, valor: dd.valor, numero: dd.numero,
    emissao: dd.emissao ? new Date(dd.emissao) : null, xml: d.xml, situacaoSefaz: dd.situacaoSefaz };
  if (ja) { if (ja.tipo === "NFE" && dd.tipo === "RESUMO") return false; await prisma.nfeDistDoc.update({ where: { id: ja.id }, data }); return false; }
  await prisma.nfeDistDoc.create({ data: { ...data, empresa: emp, chave: dd.chave, situacao: "NOVA" } });
  return true;
}

// consulta pelo último NSU (até 20 lotes de 50 por vez). forcar = botão "Buscar agora" (ainda respeita o bloqueio de 1 h da SEFAZ)
export async function buscarNovas(emp = "MERIDIAN", { forcar = false } = {}) {
  const cfg0 = await prisma.finConfig.findUnique({ where: { chave: K(emp) } }).catch(() => null);
  const cfg = cfg0 ? JSON.parse(cfg0.valor || "{}") : { ultNSU: "0" };
  const agora = Date.now();
  if (cfg.bloqueadoAte && agora < new Date(cfg.bloqueadoAte).getTime()) return { ok: true, pulou: true, motivo: `A SEFAZ só aceita nova consulta depois das ${new Date(cfg.bloqueadoAte).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}.` };
  if (!forcar && cfg.em && agora - new Date(cfg.em).getTime() < 12 * UMA_HORA) return { ok: true, pulou: true };
  let ult = cfg.ultNSU || "0", novas = 0, ultimo = null;
  try {
    for (let i = 0; i < 20; i++) {
      const r = await chamarDist(emp, `<distNSU><ultNSU>${String(ult).padStart(15, "0")}</ultNSU></distNSU>`);
      ultimo = r;
      if (r.cStat === "656") {   // consumo indevido: a SEFAZ devolve o ultNSU a usar (outro sistema — ex.: o KM — já consultou)
        if (r.ultNSU && Number(r.ultNSU) > Number(ult)) ult = r.ultNSU;
        cfg.bloqueadoAte = new Date(agora + UMA_HORA).toISOString(); break;
      }
      if (r.cStat !== "138" && r.cStat !== "137") break;
      for (const d of r.docs) if (await gravarDoc(emp, d)) novas++;
      if (r.ultNSU) ult = r.ultNSU;
      if (r.cStat === "137" || !r.maxNSU || Number(r.ultNSU) >= Number(r.maxNSU)) { cfg.bloqueadoAte = new Date(agora + UMA_HORA).toISOString(); break; }
    }
  } catch (e) {
    await salvarCfg(emp, { ...cfg, em: new Date().toISOString(), erro: e.message });
    return { ok: false, erro: e.message };
  }
  await salvarCfg(emp, { ...cfg, ultNSU: ult, em: new Date().toISOString(), cStat: ultimo?.cStat || null, xMotivo: ultimo?.xMotivo || null, erro: null });
  await marcarJaImportadas(emp);
  return { ok: !!ultimo && ["137", "138", "656"].includes(ultimo.cStat), novas, cStat: ultimo?.cStat, xMotivo: ultimo?.xMotivo };
}
const salvarCfg = (emp, v) => prisma.finConfig.upsert({ where: { chave: K(emp) }, update: { valor: JSON.stringify(v) }, create: { chave: K(emp), valor: JSON.stringify(v) } }).catch(() => null);

// NF que já entrou no sistema (por qualquer caminho) sai da pergunta.
// v1524 — além da chave no movimento fiscal: chave na NF do Compras, mesmo emitente + nº no movimento fiscal
//   e conta a pagar do mesmo fornecedor (CNPJ) com o nº da NF.
const nNum = (x) => String(x || "").replace(/\D/g, "").replace(/^0+/, "");
async function marcarJaImportadas(emp) {
  const ab = await prisma.nfeDistDoc.findMany({ where: { empresa: emp, situacao: { in: ["NOVA", "CIENCIA"] } }, select: { id: true, chave: true, cnpjEmit: true, numero: true } });
  if (!ab.length) return;
  const chaves = ab.map((d) => d.chave);
  const tem = new Set();
  for (const n of await prisma.fiscalNota.findMany({ where: { OR: [{ chaveRegistro: { in: chaves.map((c) => `NFE|${c}`) } }, { chave: { in: chaves } }] }, select: { chave: true, chaveRegistro: true } }))
    tem.add(n.chave || n.chaveRegistro.slice(4));
  for (const n of await prisma.notaFiscal.findMany({ where: { chave: { in: chaves } }, select: { chave: true } }).catch(() => [])) tem.add(n.chave);
  const cnpjs = [...new Set(ab.map((d) => d.cnpjEmit).filter(Boolean))];
  const porEmit = new Set();
  if (cnpjs.length) {
    for (const n of await prisma.fiscalNota.findMany({ where: { tipo: "ENTRADA", documento: { in: cnpjs } }, select: { documento: true, numero: true } })) porEmit.add(`${n.documento}|${nNum(n.numero)}`);
    for (const t of await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", status: { not: "CANCELADO" }, documento: { in: cnpjs } }, select: { documento: true, numeroDoc: true, titulo: true } })) {
      const doc = String(t.numeroDoc || "").split(/[-\/ ]/)[0];
      if (nNum(doc)) porEmit.add(`${t.documento}|${nNum(doc)}`);
      for (const m of String(t.titulo || "").matchAll(/\bNF[\s.:Ee-]*(\d{2,})/gi)) porEmit.add(`${t.documento}|${nNum(m[1])}`);
    }
  }
  const ids = ab.filter((d) => tem.has(d.chave) || (d.cnpjEmit && nNum(d.numero) && porEmit.has(`${d.cnpjEmit}|${nNum(d.numero)}`))).map((d) => d.id);
  if (ids.length) await prisma.nfeDistDoc.updateMany({ where: { id: { in: ids } }, data: { situacao: "IMPORTADA" } });
}

export async function listarDist(emp = "MERIDIAN") {
  await marcarJaImportadas(emp).catch(() => null);
  const cfg0 = await prisma.finConfig.findUnique({ where: { chave: K(emp) } }).catch(() => null);
  const docs = await prisma.nfeDistDoc.findMany({ where: { empresa: emp, situacao: { in: ["NOVA", "CIENCIA"] } }, orderBy: [{ emissao: "desc" }, { id: "desc" }], take: 300,
    select: { id: true, chave: true, tipo: true, cnpjEmit: true, emitente: true, valor: true, numero: true, emissao: true, situacao: true, situacaoSefaz: true } });
  return { docs: docs.map((d) => ({ ...d, valor: d.valor != null ? Number(d.valor) : null })), config: cfg0 ? JSON.parse(cfg0.valor || "{}") : null };
}

// Manifestação do destinatário no Ambiente Nacional:
//   210210 Ciência da Operação (libera o XML completo) · 210220 Desconhecimento da Operação · 210240 Operação não Realizada (com justificativa)
const DESC_EVENTO = { 210210: "Ciencia da Operacao", 210220: "Desconhecimento da Operacao", 210240: "Operacao nao Realizada" };
async function manifestar(emp, chave, tp, xJust = null) {
  const c = await certificado(emp);
  const id = `ID${tp}${chave}01`;
  const just = xJust ? `<xJust>${String(xJust).replace(/[<>&"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 255)}</xJust>` : "";
  const inf = `<infEvento Id="${id}"><cOrgao>91</cOrgao><tpAmb>1</tpAmb><CNPJ>${EMPRESAS_NFE[emp]}</CNPJ><chNFe>${chave}</chNFe><dhEvento>${dhBrasil()}</dhEvento>`
    + `<tpEvento>${tp}</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>${DESC_EVENTO[tp]}</descEvento>${just}</detEvento></infEvento>`;
  const ev = `<evento xmlns="${NS}" versao="1.00">${inf}${assinatura(inf, "infEvento", id, c)}</evento>`;
  const corpo = `<envEvento xmlns="${NS}" versao="1.00"><idLote>${String(Date.now()).slice(-15)}</idLote>${ev}</envEvento>`;
  const env = `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">${corpo}</nfeDadosMsg></soap12:Body></soap12:Envelope>`;
  const r = await post(URL_EVENTO_AN, env, c);
  const ret = (String(r.xml).match(/<(?:\w+:)?retEvento[\s\S]*?<\/(?:\w+:)?retEvento>/) || [""])[0];
  const cStat = tag(ret, "cStat") || tag(r.xml, "cStat");
  return { ok: ["135", "136", "573"].includes(cStat), cStat, xMotivo: tag(ret, "xMotivo") || tag(r.xml, "xMotivo"), protocolo: tag(ret, "nProt") };   // 573 = evento já registrado
}
const ciencia = (emp, chave) => manifestar(emp, chave, 210210);

// v1524 — Rejeitar: registra na SEFAZ o desconhecimento (210220) ou a operação não realizada (210240, justificativa de 15 a 255 caracteres)
export async function rejeitar(id, { tipo, justificativa, quem } = {}) {
  const d = await prisma.nfeDistDoc.findUnique({ where: { id: Number(id) } });
  if (!d) return { error: "NF não encontrada." };
  if (d.tipo === "CTE") return desacordoCte(d.id, justificativa);   // v1559 — CT-e: desacordo do tomador
  const tp = tipo === "NAO_REALIZADA" ? 210240 : 210220;
  if (tp === 210240 && String(justificativa || "").trim().length < 15) return { error: "A justificativa precisa ter pelo menos 15 caracteres." };
  const r = await manifestar(d.empresa, d.chave, tp, tp === 210240 ? justificativa : null).catch((e) => ({ ok: false, xMotivo: e.message }));
  if (!r.ok) return { error: `A SEFAZ recusou: ${[r.cStat, r.xMotivo].filter(Boolean).join(" · ")}` };
  await prisma.nfeDistDoc.update({ where: { id: d.id }, data: { situacao: "REJEITADA" } });
  return { ok: true, protocolo: r.protocolo, msg: `${tp === 210240 ? "Operação não realizada" : "Desconhecimento da operação"} registrado na SEFAZ${r.protocolo ? ` · protocolo ${r.protocolo}` : ""}.` };
}

// v1611 — busca uma NF pela chave de acesso (consChNFe), sem esperar a fila do NSU: entra na lista para importar
export async function buscarPorChave(emp = "MERIDIAN", chave0) {
  const chave = String(chave0 || "").replace(/\D/g, "");
  if (chave.length !== 44) return { error: "A chave de acesso tem 44 dígitos." };
  const ja = await prisma.nfeDistDoc.findUnique({ where: { empresa_chave: { empresa: emp, chave } } }).catch(() => null);
  if (ja && ["IMPORTADA", "REJEITADA"].includes(ja.situacao)) return { ok: true, msg: `A NF ${ja.numero || ""} de ${ja.emitente || ja.cnpjEmit || ""} já está no sistema (${ja.situacao.toLowerCase()}).` };
  const r = await chamarDist(emp, `<consChNFe><chNFe>${chave}</chNFe></consChNFe>`).catch((e) => ({ cStat: null, xMotivo: e.message, docs: [] }));
  const docs = (r.docs || []).filter((x) => /^(resNFe|procNFe)/.test(x.schema));
  if (!docs.length) {
    const txt = [r.cStat, r.xMotivo].filter(Boolean).join(" · ") || "sem resposta";
    return { error: r.cStat === "137" || r.cStat === "632" || r.cStat === "640"
      ? `A SEFAZ ainda não liberou esta NF para a Meridian (${txt}). NF recém-autorizada costuma levar algumas horas para chegar ao Ambiente Nacional — tente mais tarde.`
      : `A SEFAZ não devolveu a NF: ${txt}.` };
  }
  for (const d of docs) await gravarDoc(emp, d);
  const nd = await prisma.nfeDistDoc.findUnique({ where: { empresa_chave: { empresa: emp, chave } } }).catch(() => null);
  if (nd && nd.situacao === "IGNORADA") await prisma.nfeDistDoc.update({ where: { id: nd.id }, data: { situacao: "NOVA" } });
  await marcarJaImportadas(emp);
  const fim = await prisma.nfeDistDoc.findUnique({ where: { empresa_chave: { empresa: emp, chave } } }).catch(() => null);
  if (!fim) return { error: "A SEFAZ respondeu, mas a NF não pôde ser gravada." };
  if (!["NOVA", "CIENCIA"].includes(fim.situacao)) return { ok: true, msg: `A NF ${fim.numero || ""} de ${fim.emitente || ""} já tinha entrado no sistema.` };
  return { ok: true, id: fim.id, msg: `NF ${fim.numero || ""} de ${fim.emitente || fim.cnpjEmit || ""} encontrada e incluída na lista para importar.` };
}

// Importar: devolve o XML completo (registra a ciência e baixa pela chave quando só havia o resumo)
export async function xmlParaImportar(id) {
  const d = await prisma.nfeDistDoc.findUnique({ where: { id: Number(id) } });
  if (!d) return { error: "NF não encontrada." };
  if (d.tipo === "NFE") return { ok: true, xml: d.xml, nome: `NFe${d.chave}.xml` };
  if (d.tipo === "CTE") return { ok: true, xml: d.xml, nome: `CTe${d.chave}.xml` };   // v1559
  if (d.situacao !== "CIENCIA") {
    const c = await ciencia(d.empresa, d.chave).catch((e) => ({ ok: false, xMotivo: e.message }));
    if (!c.ok) return { error: `A SEFAZ recusou a ciência da operação: ${[c.cStat, c.xMotivo].filter(Boolean).join(" · ")}` };
    await prisma.nfeDistDoc.update({ where: { id: d.id }, data: { situacao: "CIENCIA" } });
  }
  const r = await chamarDist(d.empresa, `<consChNFe><chNFe>${d.chave}</chNFe></consChNFe>`).catch((e) => ({ cStat: null, xMotivo: e.message, docs: [] }));
  const proc = (r.docs || []).find((x) => /^procNFe/.test(x.schema));
  if (!proc) return { aguardar: true, msg: `Ciência registrada na SEFAZ. O XML completo da NF ${d.numero || ""} ainda não foi liberado (${[r.cStat, r.xMotivo].filter(Boolean).join(" · ") || "sem resposta"}) — tente Importar de novo em alguns minutos.` };
  await gravarDoc(d.empresa, proc);
  return { ok: true, xml: proc.xml, nome: `NFe${d.chave}.xml` };
}

export async function ignorar(id) {
  await prisma.nfeDistDoc.update({ where: { id: Number(id) }, data: { situacao: "IGNORADA" } });
  return { ok: true };
}

// ---------------- v1559 — CT-e emitidos contra a Meridian (CTeDistribuicaoDFe) + desacordo do tomador (evento 610110) ----------------
const URL_DIST_CTE = "https://www1.cte.fazenda.gov.br/CTeDistribuicaoDFe/CTeDistribuicaoDFe.asmx";
const NS_CTE = "http://www.portalfiscal.inf.br/cte";
const KC = (emp) => `CTE|DIST|${emp}`;
const envelopeCte = (corpo) => `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><cteDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/cte/wsdl/CTeDistribuicaoDFe"><cteDadosMsg>${corpo}</cteDadosMsg></cteDistDFeInteresse></soap12:Body></soap12:Envelope>`;
async function chamarDistCte(emp, ultNSU) {
  const c = await certificado(emp);
  const corpo = `<distDFeInt xmlns="${NS_CTE}" versao="1.00"><tpAmb>1</tpAmb><cUFAutor>${UF_MG}</cUFAutor><CNPJ>${EMPRESAS_NFE[emp]}</CNPJ><distNSU><ultNSU>${String(ultNSU).padStart(15, "0")}</ultNSU></distNSU></distDFeInt>`;
  const r = await post(URL_DIST_CTE, envelopeCte(corpo), c);
  const docs = [...String(r.xml).matchAll(/<(?:\w+:)?docZip[^>]*NSU="(\d+)"[^>]*schema="([^"]+)"[^>]*>([^<]+)<\/(?:\w+:)?docZip>/g)]
    .map(([, nsu, schema, b64]) => { let xml = ""; try { xml = zlib.gunzipSync(Buffer.from(b64, "base64")).toString("utf8"); } catch {} return { nsu, schema, xml }; });
  return { http: r.http, cStat: tag(r.xml, "cStat"), xMotivo: tag(r.xml, "xMotivo"), ultNSU: tag(r.xml, "ultNSU"), maxNSU: tag(r.xml, "maxNSU"), docs, bruto: String(r.xml).slice(0, 600) };
}
async function gravarCte(emp, d) {
  const x = d.xml;
  if (/^procEventoCTe/i.test(d.schema) || /<eventoCTe/.test(x)) {   // cancelamento do CT-e pelo emitente
    const ch = tag(x, "chCTe"), tp = tag(x, "tpEvento");
    if (ch && tp === "110111") await prisma.nfeDistDoc.updateMany({ where: { empresa: emp, chave: ch }, data: { situacaoSefaz: "3" } }).catch(() => null);
    return false;
  }
  if (!/^procCTe/i.test(d.schema) && !/<cteProc/.test(x)) return false;
  const chave = (x.match(/Id="CTe(\d{44})"/) || [])[1]; if (!chave) return false;
  const emit = (x.match(/<emit>[\s\S]*?<\/emit>/) || [""])[0];
  const data = { nsu: d.nsu, schema: d.schema, tipo: "CTE", cnpjEmit: tag(emit, "CNPJ") || tag(emit, "CPF"), emitente: tag(emit, "xNome"),
    valor: Number(tag((x.match(/<vPrest>[\s\S]*?<\/vPrest>/) || [""])[0], "vTPrest")) || null, numero: tag(x, "nCT"), emissao: tag(x, "dhEmi") ? new Date(tag(x, "dhEmi")) : null, xml: x, situacaoSefaz: "1" };
  const ja = await prisma.nfeDistDoc.findUnique({ where: { empresa_chave: { empresa: emp, chave } } }).catch(() => null);
  if (ja) { await prisma.nfeDistDoc.update({ where: { id: ja.id }, data: { ...data, situacaoSefaz: ja.situacaoSefaz === "3" ? "3" : "1" } }); return false; }
  await prisma.nfeDistDoc.create({ data: { ...data, empresa: emp, chave, situacao: "NOVA" } });
  return true;
}
export async function buscarCtes(emp = "MERIDIAN", { forcar = false } = {}) {
  const cfg0 = await prisma.finConfig.findUnique({ where: { chave: KC(emp) } }).catch(() => null);
  const cfg = cfg0 ? JSON.parse(cfg0.valor || "{}") : { ultNSU: "0" };
  const agora = Date.now();
  if (cfg.bloqueadoAte && agora < new Date(cfg.bloqueadoAte).getTime()) return { ok: true, pulou: true };
  if (!forcar && cfg.em && agora - new Date(cfg.em).getTime() < 12 * UMA_HORA) return { ok: true, pulou: true };
  let ult = cfg.ultNSU || "0", novas = 0, ultimo = null;
  try {
    for (let i = 0; i < 20; i++) {
      const r = await chamarDistCte(emp, ult); ultimo = r;
      if (r.cStat === "656") { if (r.ultNSU && Number(r.ultNSU) > Number(ult)) ult = r.ultNSU; cfg.bloqueadoAte = new Date(agora + UMA_HORA).toISOString(); break; }
      if (r.cStat !== "138" && r.cStat !== "137") break;
      for (const d of r.docs) if (await gravarCte(emp, d)) novas++;
      if (r.ultNSU) ult = r.ultNSU;
      if (r.cStat === "137" || !r.maxNSU || Number(r.ultNSU) >= Number(r.maxNSU)) { cfg.bloqueadoAte = new Date(agora + UMA_HORA).toISOString(); break; }
    }
  } catch (e) { await prisma.finConfig.upsert({ where: { chave: KC(emp) }, update: { valor: JSON.stringify({ ...cfg, em: new Date().toISOString(), erro: e.message }) }, create: { chave: KC(emp), valor: JSON.stringify({ ...cfg, erro: e.message }) } }).catch(() => null); return { ok: false, erro: e.message }; }
  await prisma.finConfig.upsert({ where: { chave: KC(emp) }, update: { valor: JSON.stringify({ ...cfg, ultNSU: ult, em: new Date().toISOString(), cStat: ultimo?.cStat, xMotivo: ultimo?.xMotivo, erro: null }) },
    create: { chave: KC(emp), valor: JSON.stringify({ ultNSU: ult, em: new Date().toISOString(), cStat: ultimo?.cStat, xMotivo: ultimo?.xMotivo }) } }).catch(() => null);
  // CT-e já no movimento fiscal sai da lista
  const ab = await prisma.nfeDistDoc.findMany({ where: { empresa: emp, tipo: "CTE", situacao: "NOVA" }, select: { id: true, chave: true } });
  if (ab.length) {
    const tem = new Set((await prisma.fiscalNota.findMany({ where: { OR: [{ chave: { in: ab.map((x) => x.chave) } }, { chaveRegistro: { in: ab.map((x) => `CTE|${x.chave}`) } }] }, select: { chave: true, chaveRegistro: true } })).map((n) => n.chave || String(n.chaveRegistro).replace(/^CTE\|/, "")));
    const ids = ab.filter((x) => tem.has(x.chave)).map((x) => x.id);
    if (ids.length) await prisma.nfeDistDoc.updateMany({ where: { id: { in: ids } }, data: { situacao: "IMPORTADA" } });
  }
  return { ok: !!ultimo && ["137", "138", "656"].includes(ultimo.cStat), novas, cStat: ultimo?.cStat, xMotivo: ultimo?.xMotivo, bruto: ultimo && !["137", "138", "656"].includes(ultimo.cStat) ? ultimo.bruto : undefined };
}

// tomador não cancela CT-e (só o emitente): registra "Prestação do Serviço em Desacordo" (610110) no autorizador do CT-e
const URL_EVENTO_CTE = {
  MG: "https://cte.fazenda.mg.gov.br/cte/services/CTeRecepcaoEventoV4",
  SP: "https://nfe.fazenda.sp.gov.br/CTeWS/WS/CTeRecepcaoEventoV4.asmx",
  MT: "https://cte.sefaz.mt.gov.br/ctews2/services/CTeRecepcaoEventoV4",
  MS: "https://producao.cte.ms.gov.br/ws/CTeRecepcaoEventoV4",
  PR: "https://cte.fazenda.pr.gov.br/cte4/CTeRecepcaoEventoV4",
  SVSP: "https://nfe.fazenda.sp.gov.br/CTeWS/WS/CTeRecepcaoEventoV4.asmx",
  SVRS: "https://cte.svrs.rs.gov.br/ws/CTeRecepcaoEventoV4/CTeRecepcaoEventoV4.asmx",
};
const UF_COD = { 31: "MG", 35: "SP", 51: "MT", 50: "MS", 41: "PR", 16: "SVSP", 26: "SVSP", 14: "SVSP" };
export async function desacordoCte(id, obs) {
  const d = await prisma.nfeDistDoc.findUnique({ where: { id: Number(id) } });
  if (!d || d.tipo !== "CTE") return { error: "CT-e não encontrado." };
  const xObs = String(obs || "").replace(/[<>&"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 255);
  if (xObs.length < 15) return { error: "A observação precisa ter pelo menos 15 caracteres." };
  const c = await certificado(d.empresa);
  const cUF = d.chave.slice(0, 2), aut = UF_COD[Number(cUF)] || "SVRS";
  const idEv = `ID610110${d.chave}001`;
  const inf = `<infEvento Id="${idEv}"><cOrgao>${cUF}</cOrgao><tpAmb>1</tpAmb><CNPJ>${EMPRESAS_NFE[d.empresa]}</CNPJ><chCTe>${d.chave}</chCTe><dhEvento>${dhBrasil()}</dhEvento><tpEvento>610110</tpEvento><nSeqEvento>1</nSeqEvento>`
    + `<detEvento versaoEvento="4.00"><evPrestDesacordo><descEvento>Prestacao do Servico em Desacordo</descEvento><indDesacordoOper>1</indDesacordoOper><xObs>${xObs}</xObs></evPrestDesacordo></detEvento></infEvento>`;
  const ev = `<eventoCTe xmlns="${NS_CTE}" versao="4.00">${inf}${assinaturaCte(inf, idEv, c)}</eventoCTe>`;
  const env = `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><cteDadosMsg xmlns="http://www.portalfiscal.inf.br/cte/wsdl/CTeRecepcaoEventoV4">${ev}</cteDadosMsg></soap12:Body></soap12:Envelope>`;
  const r = await post(URL_EVENTO_CTE[aut], env, c).catch((e) => ({ xml: "", erro: e.message }));
  const cStat = tag(r.xml, "cStat"), xMotivo = tag(r.xml, "xMotivo") || r.erro;
  if (!["134", "135", "136"].includes(String(cStat))) return { error: `A SEFAZ (${aut}) recusou o desacordo: ${[cStat, xMotivo].filter(Boolean).join(" · ") || `HTTP ${r.http || "?"}`}` };
  await prisma.nfeDistDoc.update({ where: { id: d.id }, data: { situacao: "REJEITADA" } });
  return { ok: true, msg: `Desacordo do CT-e ${d.numero} registrado na SEFAZ${tag(r.xml, "nProt") ? ` · protocolo ${tag(r.xml, "nProt")}` : ""}. Peça ao emitente (${d.emitente || ""}) o cancelamento ou a anulação.` };
}
// assinatura do infEvento no namespace do CT-e (mesma rotina da NF-e, outro namespace na canonicalização)
function assinaturaCte(inf, id, c) {
  const DS = "http://www.w3.org/2000/09/xmldsig#";
  const canon = inf.replace(/^<infEvento /, `<infEvento xmlns="${NS_CTE}" `);
  const digest = crypto.createHash("sha1").update(canon, "utf8").digest("base64");
  const si = `<SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod><SignatureMethod Algorithm="${DS}rsa-sha1"></SignatureMethod><Reference URI="#${id}"><Transforms><Transform Algorithm="${DS}enveloped-signature"></Transform><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms><DigestMethod Algorithm="${DS}sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const valor = crypto.createSign("RSA-SHA1").update(si.replace(/^<SignedInfo>/, `<SignedInfo xmlns="${DS}">`), "utf8").sign(c.keyPem, "base64");
  const x509 = String(c.certPem).replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
  return `<Signature xmlns="${DS}">${si}<SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${x509}</X509Certificate></X509Data></KeyInfo></Signature>`;
}
