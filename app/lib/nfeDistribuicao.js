// v1446 — sugestão #118: NFs emitidas contra a Meridian (Distribuição DF-e do Ambiente Nacional).
//   Uma vez por dia (ao abrir o movimento fiscal) ou no botão "Buscar agora": consulta a SEFAZ pelo último NSU com o
//   certificado A1 da empresa e guarda cada NF recebida (resumo ou XML completo). O movimento fiscal pergunta se
//   importa cada uma: Importar registra a Ciência da Operação (quando só veio o resumo), baixa o XML completo e abre o
//   fluxo normal de importação (conferência, contas a pagar, estoque). Ignorar tira da lista.
//   Regras da SEFAZ: sem documento novo (cStat 137) ou consumo indevido (656), só consultar de novo depois de 1 h.
import https from "https";
import zlib from "zlib";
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
  const tp = tipo === "NAO_REALIZADA" ? 210240 : 210220;
  if (tp === 210240 && String(justificativa || "").trim().length < 15) return { error: "A justificativa precisa ter pelo menos 15 caracteres." };
  const r = await manifestar(d.empresa, d.chave, tp, tp === 210240 ? justificativa : null).catch((e) => ({ ok: false, xMotivo: e.message }));
  if (!r.ok) return { error: `A SEFAZ recusou: ${[r.cStat, r.xMotivo].filter(Boolean).join(" · ")}` };
  await prisma.nfeDistDoc.update({ where: { id: d.id }, data: { situacao: "REJEITADA" } });
  return { ok: true, protocolo: r.protocolo, msg: `${tp === 210240 ? "Operação não realizada" : "Desconhecimento da operação"} registrado na SEFAZ${r.protocolo ? ` · protocolo ${r.protocolo}` : ""}.` };
}

// Importar: devolve o XML completo (registra a ciência e baixa pela chave quando só havia o resumo)
export async function xmlParaImportar(id) {
  const d = await prisma.nfeDistDoc.findUnique({ where: { id: Number(id) } });
  if (!d) return { error: "NF não encontrada." };
  if (d.tipo === "NFE") return { ok: true, xml: d.xml, nome: `NFe${d.chave}.xml` };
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
