// v1242 — NFS-e pelo Emissor Nacional (Sefin Nacional · padrão nacional, leiaute DPS 1.00). Belo Horizonte migrou em 2026.
//   Monta a DPS, assina (XMLDSig no infDPS, como a NF-e), compacta (gzip + base64) e envia com TLS mútuo pelo certificado A1
//   da empresa (o mesmo da NF-e). A Sefin valida, calcula o ISS pelos parâmetros do município e devolve a NFS-e.
//   POST {base}/nfse  { dpsXmlGZipB64 }  → 201 { chaveAcesso, nfseXmlGZipB64, alertas } | 4xx { erros: [{ Codigo, Descricao, Complemento }] }
import https from "https";
import zlib from "zlib";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { certificado } from "@/lib/nfeCert";

export const SEFIN = { PRODUCAO: "https://sefin.nfse.gov.br/SefinNacional", HOMOLOGACAO: "https://sefin.producaorestrita.nfse.gov.br/SefinNacional" };
export const ADN = { PRODUCAO: "https://adn.nfse.gov.br", HOMOLOGACAO: "https://adn.producaorestrita.nfse.gov.br" };
export const CONSULTA_PUBLICA = "https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=";
const NS = "http://www.sped.fazenda.gov.br/nfse";
const DS = "http://www.w3.org/2000/09/xmldsig#";
const K_CFG = "NFSE|CONFIG";
// v1253 — BH exige o código municipal (cTribMun, 3 dígitos) além do nacional: silk = 13.05.01.003 "Serigrafia (silk-screen) e congêneres".
//   cTribNac guarda os 9 dígitos (6 nacionais + 3 municipais); o 14.05.01 antigo não é administrado por BH (E0312).
// v1254 — não optante do Simples não pode mandar indTotTrib (E0713): informa o percentual aproximado dos tributos (Lei 12.741).
//   Lucro Presumido em serviço: PIS 0,65 + COFINS 3 + IRPJ 4,8 + CSLL 2,88 = 11,33% federal; ISS de BH no silk (13.05) = 3%.
const TRIB_APROX = { fed: 11.33, est: 0, mun: 3 };
export const CFG_PADRAO = { serie: "2", cTribNac: "130501003", ambiente: "PRODUCAO", verAplic: "ERP-MERIDIAN-1.0" };

const dig = (s) => String(s || "").replace(/\D/g, "");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const amb = (a) => (a === "HOMOLOGACAO" ? "HOMOLOGACAO" : "PRODUCAO");
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const tag = (t, v) => (v === undefined || v === null || v === "" ? "" : `<${t}>${esc(v)}</${t}>`);
const limpa = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

export async function configNfse() {
  let c = { ...CFG_PADRAO };
  try { c = { ...c, ...JSON.parse((await prisma.finConfig.findUnique({ where: { chave: K_CFG } }))?.valor || "{}") }; } catch {}
  if (dig(c.cTribNac) === "140501") c.cTribNac = CFG_PADRAO.cTribNac;   // v1253 — padrão antigo recusado por BH
  return c;
}
export async function salvarConfigNfse(b) {
  const atual = await configNfse();
  const c = { ...atual, ...(b.serie ? { serie: dig(b.serie).slice(0, 5) || atual.serie } : {}), ...(b.cTribNac ? { cTribNac: dig(b.cTribNac).slice(0, 9) } : {}),
    ...(b.ambiente ? { ambiente: amb(b.ambiente) } : {}) };
  await prisma.finConfig.upsert({ where: { chave: K_CFG }, create: { chave: K_CFG, valor: JSON.stringify(c) }, update: { valor: JSON.stringify(c) } });
  return c;
}

// hora de Brasília no formato da Sefin: 2026-11-30T17:40:12-03:00
const dhBR = (d = new Date()) => `${new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 19)}-03:00`;
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

// próximo nº da DPS: maior usado (autorizada ou com resultado incerto) + 1 · rejeitada não consome número
export async function proximoNDps(empresa, ambiente, serie) {
  const u = await prisma.nfseEmissao.findFirst({ where: { empresa, ambiente: amb(ambiente), serie: String(serie), status: { in: ["AUTORIZADA", "ERRO", "CANCELADA"] } }, orderBy: { nDps: "desc" } });
  return (u?.nDps || 0) + 1;
}

export const idDps = (cMun, cnpj, serie, nDps) => `DPS${String(cMun).padStart(7, "0")}2${dig(cnpj).padStart(14, "0")}${String(serie).padStart(5, "0")}${String(nDps).padStart(15, "0")}`;

// infDPS (sem xmlns: entra na assinatura como filho de <DPS xmlns=…>)
//   emit: { cnpj, im?, fone?, email?, codigoMunicipio } · toma: { doc, nome, im?, cMun?, cep?, logradouro?, numero?, complemento?, bairro?, fone?, email? }
//   serv: { cTribNac, descricao, cLocPrestacao? } · valor
export function montarInfDps({ ambiente, serie, nDps, emit, toma, serv, valor, dCompet, verAplic }) {
  const id = idDps(emit.codigoMunicipio, emit.cnpj, serie, nDps);
  const td = dig(toma.doc);
  const endToma = toma.cMun && dig(toma.cep).length === 8 && toma.logradouro && toma.bairro
    ? `<end><endNac>${tag("cMun", dig(toma.cMun))}${tag("CEP", dig(toma.cep))}</endNac>${tag("xLgr", limpa(toma.logradouro, 255))}${tag("nro", limpa(toma.numero || "S/N", 60))}${tag("xCpl", limpa(toma.complemento, 156))}${tag("xBairro", limpa(toma.bairro, 60))}</end>`
    : "";
  const inf = `<infDPS Id="${id}">`
    + tag("tpAmb", amb(ambiente) === "PRODUCAO" ? "1" : "2") + tag("dhEmi", dhBR(new Date(Date.now() - 120e3))) + tag("verAplic", verAplic || CFG_PADRAO.verAplic)
    + tag("serie", String(serie)) + tag("nDPS", String(nDps)) + tag("dCompet", dCompet || hojeBR()) + tag("tpEmit", "1") + tag("cLocEmi", dig(emit.codigoMunicipio))
    + `<prest>${tag("CNPJ", dig(emit.cnpj))}${tag("fone", dig(emit.fone).length >= 6 ? dig(emit.fone) : "")}${tag("email", limpa(emit.email, 80))}`
    + `<regTrib>${tag("opSimpNac", emit.simples ? "3" : "1")}${tag("regEspTrib", "0")}</regTrib></prest>`
    + `<toma>${td.length === 14 ? tag("CNPJ", td) : tag("CPF", td)}${tag("IM", limpa(toma.im, 15))}${tag("xNome", limpa(toma.nome, 300))}${endToma}`
    + `${tag("fone", dig(toma.fone).length >= 6 ? dig(toma.fone) : "")}${tag("email", limpa(toma.email, 80))}</toma>`
    + `<serv><locPrest>${tag("cLocPrestacao", dig(serv.cLocPrestacao || emit.codigoMunicipio))}</locPrest>`
    + `<cServ>${tag("cTribNac", dig(serv.cTribNac).slice(0, 6))}${tag("cTribMun", dig(serv.cTribMun || dig(serv.cTribNac).slice(6, 9)))}${tag("xDescServ", limpa(serv.descricao, 2000))}</cServ></serv>`
    + `<valores><vServPrest>${tag("vServ", r2(valor).toFixed(2))}</vServPrest>`
    + `<trib><tribMun>${tag("tribISSQN", "1")}${tag("tpRetISSQN", "1")}</tribMun><totTrib>${emit.simples ? tag("indTotTrib", "0") : `<pTotTrib>${tag("pTotTribFed", Number(TRIB_APROX.fed).toFixed(2))}${tag("pTotTribEst", Number(TRIB_APROX.est).toFixed(2))}${tag("pTotTribMun", Number(TRIB_APROX.mun).toFixed(2))}</pTotTrib>`}</totTrib></trib></valores>`
    + `</infDPS>`;
  return { inf, id };
}

// XMLDSig enveloped no infDPS (C14N, RSA-SHA1 — o mesmo esquema da NF-e)
export function assinarDps(inf, id, { keyPem, certPem }) {
  const canon = inf.replace(/^<infDPS /, `<infDPS xmlns="${NS}" `);
  const digest = crypto.createHash("sha1").update(canon, "utf8").digest("base64");
  const si = `<SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>`
    + `<SignatureMethod Algorithm="${DS}rsa-sha1"></SignatureMethod><Reference URI="#${id}"><Transforms>`
    + `<Transform Algorithm="${DS}enveloped-signature"></Transform><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms>`
    + `<DigestMethod Algorithm="${DS}sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const siCanon = si.replace(/^<SignedInfo>/, `<SignedInfo xmlns="${DS}">`);
  const valor = crypto.createSign("RSA-SHA1").update(siCanon, "utf8").sign(keyPem, "base64");
  const x509 = String(certPem).replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
  return `<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="${NS}" versao="1.00">${inf}<Signature xmlns="${DS}">${si}<SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${x509}</X509Certificate></X509Data></KeyInfo></Signature></DPS>`;
}

function requisicao(url, { method = "GET", corpo = null, tls, aceitar = "application/json" }) {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const body = corpo ? JSON.stringify(corpo) : null;
    const req = https.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method, key: tls.key, cert: tls.cert, ca: tls.ca,
      rejectUnauthorized: false, minVersion: "TLSv1.2", timeout: 60000,   // a autenticação que importa é a nossa (TLS mútuo)
      headers: { Accept: aceitar, ...(body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {}) },
    }, (res) => { const ch = []; res.on("data", (c) => ch.push(c)); res.on("end", () => resolve({ http: res.statusCode, tipo: res.headers["content-type"] || "", buf: Buffer.concat(ch) })); });
    req.on("timeout", () => req.destroy(new Error("a Sefin Nacional não respondeu em 60 s")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}
const tlsDe = async (empresa) => { const c = await certificado(empresa); if (!c) throw new Error(`Sem certificado digital da ${empresa} no ERP (Tributário › Certificado).`); return { key: c.keyPem, cert: c.certPem, ca: c.cadeia, c }; };
const txtErros = (j) => {
  const l = [...(Array.isArray(j?.erros) ? j.erros : []), ...(Array.isArray(j?.erro) ? j.erro : j?.erro ? [j.erro] : [])];
  if (l.length) return l.map((e) => [e.Codigo || e.codigo, e.Descricao || e.descricao, e.Complemento || e.complemento].filter(Boolean).join(" · ")).join(" | ");
  return j?.message || j?.title || j?.mensagem || null;
};
const tagXml = (xml, t) => (String(xml || "").match(new RegExp(`<(?:\\w+:)?${t}>([^<]*)</(?:\\w+:)?${t}>`)) || [])[1] || null;

// emite: grava a tentativa (com a DPS) e o resultado
export async function emitirNfse({ empresa = "MERIDIAN", ambiente, toma, serv, valor, pedidoNumero = null, quem = null, dados = null }) {
  const { dadosTributarios } = await import("@/lib/tributario");
  const T = await dadosTributarios();
  const emp = T.empresas?.[empresa === "NORT" ? "NORT" : "MERIDIAN"] || T.empresa;
  const cfg = await configNfse();
  const am = amb(ambiente || cfg.ambiente);
  if (!emp?.cnpj || !emp?.codigoMunicipio) return { error: "Dados do emitente incompletos (CNPJ / município) em Tributário." };
  if (!(r2(valor) > 0)) return { error: "Valor do serviço zerado." };
  if (![11, 14].includes(dig(toma?.doc).length)) return { error: "Informe o CNPJ (ou CPF) do tomador." };
  if (!String(toma?.nome || "").trim()) return { error: "Informe o nome do tomador." };
  if (!/^\d{6}(\d{3})?$/.test(dig(serv?.cTribNac))) return { error: "Código de tributação inválido: use 6 dígitos (nacional) + 3 (municipal de BH), ex.: 13.05.01.003." };
  if (String(serv?.descricao || "").trim().length < 5) return { error: "Descreva o serviço." };
  let tls; try { tls = await tlsDe(empresa === "NORT" ? "NORT" : "MERIDIAN"); } catch (e) { return { error: e.message }; }
  const nDps = await proximoNDps(empresa, am, cfg.serie);
  const emit = { cnpj: emp.cnpj, codigoMunicipio: emp.codigoMunicipio, fone: emp.telefone, email: emp.email, simples: String(emp.crt) === "1" };
  const { inf, id } = montarInfDps({ ambiente: am, serie: cfg.serie, nDps, emit, toma, serv, valor, verAplic: cfg.verAplic });
  const xml = assinarDps(inf, id, { keyPem: tls.key, certPem: tls.cert });
  const reg = await prisma.nfseEmissao.create({ data: { empresa, ambiente: am, serie: String(cfg.serie), nDps, idDps: id, status: "ERRO", mensagem: "enviando…",
    tomadorNome: String(toma.nome).toUpperCase().slice(0, 300), tomadorDoc: dig(toma.doc), valor: r2(valor), cTribNac: dig(serv.cTribNac), descricao: String(serv.descricao).slice(0, 2000),
    pedidoNumero: pedidoNumero ? String(pedidoNumero) : null, xmlDps: xml, dados: dados || undefined, criadoPorNome: quem } });
  let r;
  try { r = await requisicao(`${SEFIN[am]}/nfse`, { method: "POST", corpo: { dpsXmlGZipB64: zlib.gzipSync(Buffer.from(xml, "utf8")).toString("base64") }, tls }); }
  catch (e) {
    await prisma.nfseEmissao.update({ where: { id: reg.id }, data: { status: "ERRO", mensagem: `Sem resposta da Sefin: ${e.message}. Confira no Emissor Nacional antes de emitir de novo (DPS ${nDps}).` } });
    return { ok: false, erro: `Sem resposta da Sefin Nacional (${e.message}). A DPS ${nDps} pode ter sido processada: confira antes de emitir de novo.`, id: reg.id, incerto: true };
  }
  let j = null; try { j = JSON.parse(r.buf.toString("utf8")); } catch {}
  if (r.http >= 200 && r.http < 300 && j?.chaveAcesso) {
    let nfse = null; try { nfse = j.nfseXmlGZipB64 ? zlib.gunzipSync(Buffer.from(j.nfseXmlGZipB64, "base64")).toString("utf8") : null; } catch {}
    const numero = tagXml(nfse, "nNFSe");
    const alertas = Array.isArray(j.alertas) && j.alertas.length ? txtErros({ erros: j.alertas }) : null;
    const n = await prisma.nfseEmissao.update({ where: { id: reg.id }, data: { status: "AUTORIZADA", chaveAcesso: String(j.chaveAcesso), numero, xmlNfse: nfse, mensagem: alertas } });
    if (n.ambiente === "PRODUCAO") import("@/lib/nfEnvioCliente").then((m) => m.enviarNfseAoCliente(n.id)).catch((e) => console.log("nfse/email:", e.message));   // v1283
    return { ok: true, nota: saida(n) };
  }
  const msg = txtErros(j) || `HTTP ${r.http}: ${r.buf.toString("utf8").slice(0, 400)}`;
  // DPS já processada antes (resposta perdida): a Sefin recusa a repetida — fica como ERRO para conferir, sem reaproveitar o número
  const repetida = /E0014|j[aá] (existe|foi|processad)/i.test(msg);
  const n = await prisma.nfseEmissao.update({ where: { id: reg.id }, data: { status: repetida ? "ERRO" : "REJEITADA", mensagem: msg.slice(0, 2000) } });
  return { ok: false, erro: msg, nota: saida(n) };
}

export const saida = (x) => ({ id: x.id, empresa: x.empresa, ambiente: x.ambiente, serie: x.serie, nDps: x.nDps, chaveAcesso: x.chaveAcesso, numero: x.numero, status: x.status,
  mensagem: x.mensagem, tomadorNome: x.tomadorNome, tomadorDoc: x.tomadorDoc, valor: Number(x.valor), pedidoNumero: x.pedidoNumero, createdAt: x.createdAt,
  consulta: x.chaveAcesso && x.ambiente === "PRODUCAO" ? `${CONSULTA_PUBLICA}${x.chaveAcesso}` : null });

export async function listarNfse({ pedido, empresa } = {}) {
  const l = await prisma.nfseEmissao.findMany({ where: { ...(pedido ? { pedidoNumero: String(pedido) } : {}), ...(empresa ? { empresa } : {}) }, orderBy: { id: "desc" }, take: 300 });
  return l.map(saida);
}
// v1255 — DANFSe em PDF gerado pelo ERP a partir do XML autorizado (o ADN não devolvia o PDF e a consulta pública pede captcha).
//   ?oficial=1 ainda tenta o PDF do Ambiente de Dados Nacional.
export async function danfse(id, { oficial = false } = {}) {
  const x = await prisma.nfseEmissao.findUnique({ where: { id: Number(id) || 0 } });
  if (!x?.chaveAcesso) return { error: "NFS-e não autorizada." };
  const nome = `NFSe-${x.numero || x.nDps}-${x.chaveAcesso}.pdf`;
  if (oficial) {
    try {
      const tls = await tlsDe(x.empresa);
      const r = await requisicao(`${ADN[x.ambiente]}/danfse/${x.chaveAcesso}`, { tls, aceitar: "application/pdf" });
      if (r.http === 200 && /pdf/i.test(r.tipo)) return { pdf: r.buf, nome };
    } catch {}
  }
  if (!x.xmlNfse) return { error: "Sem o XML da NFS-e no ERP.", consulta: x.ambiente === "PRODUCAO" ? `${CONSULTA_PUBLICA}${x.chaveAcesso}` : null };
  const t = (k) => (String(x.xmlNfse).match(new RegExp(`<${k}>([^<]*)</${k}>`)) || [])[1] || "";
  const municipios = { [t("cLocIncid")]: t("xLocIncid"), [t("cLocEmi") || t("cLocIncid")]: t("xLocEmi") };
  const { pdfDanfse } = await import("@/lib/danfsePdf");
  let pdf = await pdfDanfse(x.xmlNfse, { municipios });
  if (x.status === "CANCELADA") pdf = await (await import("@/lib/pdfCancelada")).marcaCancelada(pdf);   // v1269
  return { pdf, nome };
}
export async function xmlNfse(id) {
  const x = await prisma.nfseEmissao.findUnique({ where: { id: Number(id) || 0 } });
  return x ? { xml: x.xmlNfse || x.xmlDps, nome: `${x.xmlNfse ? "NFSe" : "DPS"}-${x.numero || x.nDps}.xml` } : null;
}

// v1264 — cancelamento da NFS-e (evento e101101) na Sefin Nacional
//   POST {base}/nfse/{chave}/eventos { pedidoRegistroEventoXmlGZipB64 } · pedRegEvento/infPedReg Id = "PRE" + chave (50) + tpEvento (6)
//   cMotivo: 1 erro na emissão · 2 serviço não prestado · 9 outros · xMotivo 15–255
export const MOTIVOS_CANC = { 1: "Erro na emissão", 2: "Serviço não prestado", 9: "Outros" };
export function montarPedidoCancelamento({ chave, cnpj, ambiente, cMotivo, xMotivo, verAplic }, { keyPem, certPem }) {
  const id = `PRE${chave}101101`;
  const inf = `<infPedReg Id="${id}">` + tag("tpAmb", amb(ambiente) === "PRODUCAO" ? "1" : "2") + tag("verAplic", verAplic || CFG_PADRAO.verAplic)
    + tag("dhEvento", dhBR(new Date(Date.now() - 120e3))) + tag("CNPJAutor", dig(cnpj)) + tag("chNFSe", chave)
    + `<e101101>${tag("xDesc", "Cancelamento de NFS-e")}${tag("cMotivo", String(cMotivo))}${tag("xMotivo", limpa(xMotivo, 255))}</e101101></infPedReg>`;
  const canon = inf.replace(/^<infPedReg /, `<infPedReg xmlns="${NS}" `);
  const digest = crypto.createHash("sha1").update(canon, "utf8").digest("base64");
  const si = `<SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>`
    + `<SignatureMethod Algorithm="${DS}rsa-sha1"></SignatureMethod><Reference URI="#${id}"><Transforms>`
    + `<Transform Algorithm="${DS}enveloped-signature"></Transform><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms>`
    + `<DigestMethod Algorithm="${DS}sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const valor = crypto.createSign("RSA-SHA1").update(si.replace(/^<SignedInfo>/, `<SignedInfo xmlns="${DS}">`), "utf8").sign(keyPem, "base64");
  const x509 = String(certPem).replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
  return `<?xml version="1.0" encoding="UTF-8"?><pedRegEvento xmlns="${NS}" versao="1.00">${inf}<Signature xmlns="${DS}">${si}<SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${x509}</X509Certificate></X509Data></KeyInfo></Signature></pedRegEvento>`;
}

export async function cancelarNfse(id, { cMotivo = 1, xMotivo } = {}, quem = null) {
  const x = await prisma.nfseEmissao.findUnique({ where: { id: Number(id) || 0 } });
  if (!x) return { error: "NFS-e não encontrada." };
  if (x.status !== "AUTORIZADA" || !x.chaveAcesso) return { error: `Só NFS-e autorizada pode ser cancelada (situação: ${x.status}).` };
  if (limpa(xMotivo, 255).length < 15) return { error: "O motivo do cancelamento precisa ter pelo menos 15 caracteres." };
  const cm = [1, 2, 9].includes(Number(cMotivo)) ? Number(cMotivo) : 1;
  const { dadosTributarios } = await import("@/lib/tributario");
  const T = await dadosTributarios();
  const emp = T.empresas?.[x.empresa === "NORT" ? "NORT" : "MERIDIAN"] || T.empresa;
  let tls; try { tls = await tlsDe(x.empresa === "NORT" ? "NORT" : "MERIDIAN"); } catch (e) { return { error: e.message }; }
  const cfg = await configNfse();
  const xml = montarPedidoCancelamento({ chave: x.chaveAcesso, cnpj: emp.cnpj, ambiente: x.ambiente, cMotivo: cm, xMotivo, verAplic: cfg.verAplic }, { keyPem: tls.key, certPem: tls.cert });
  let r;
  try { r = await requisicao(`${SEFIN[amb(x.ambiente)]}/nfse/${x.chaveAcesso}/eventos`, { method: "POST", corpo: { pedidoRegistroEventoXmlGZipB64: zlib.gzipSync(Buffer.from(xml, "utf8")).toString("base64") }, tls }); }
  catch (e) { return { ok: false, erro: `Sem resposta da Sefin Nacional (${e.message}). Confira no Emissor Nacional se a NFS-e foi cancelada antes de tentar de novo.` }; }
  let j = null; try { j = JSON.parse(r.buf.toString("utf8")); } catch {}
  const dados0 = x.dados && typeof x.dados === "object" ? x.dados : {};
  if (!(r.http >= 200 && r.http < 300)) {
    const msg = txtErros(j) || `HTTP ${r.http}: ${r.buf.toString("utf8").slice(0, 400)}`;
    await prisma.nfseEmissao.update({ where: { id: x.id }, data: { dados: { ...dados0, cancelamentoTentativa: { em: new Date().toISOString(), erro: msg.slice(0, 1000), quem } } } }).catch(() => null);
    return { ok: false, erro: msg };
  }
  let ev = null; try { ev = j?.eventoXmlGZipB64 ? zlib.gunzipSync(Buffer.from(j.eventoXmlGZipB64, "base64")).toString("utf8") : null; } catch {}
  await prisma.nfseEmissao.update({ where: { id: x.id }, data: { status: "CANCELADA",
    mensagem: `Cancelada em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}${quem ? ` por ${quem}` : ""}: ${MOTIVOS_CANC[cm]} — ${limpa(xMotivo, 255)}`,
    dados: { ...dados0, cancelamento: { em: new Date().toISOString(), cMotivo: cm, xMotivo: limpa(xMotivo, 255), quem, pedido: xml, evento: ev } } } });
  let desfeito = null;
  if (x.ambiente === "PRODUCAO") {
    const C = await import("@/lib/nfCancelamento");
    const cnpjE = String(x.chaveAcesso).slice(9, 23);
    const fn = await prisma.fiscalNota.findFirst({ where: { tipo: "SAIDA", modelo: "NFS-e", OR: [{ chave: x.chaveAcesso }, { chaveRegistro: { contains: x.chaveAcesso } },
      { numero: String(x.numero || "").replace(/^0+(?=\d)/, ""), chaveRegistro: { contains: cnpjE } }] } });
    const r1 = await C.cancelarContasDaNota(fn, quem).catch((e) => ({ avisos: [`Contas / movimento fiscal: ${e.message}`] }));
    if (!fn) r1.avisos = [...(r1.avisos || []), "A NFS-e não estava no movimento fiscal."];
    const r2 = await C.voltarPedidoAFaturar(x.pedidoNumero || fn?.pedidoNumero, `NFS-e ${x.numero}`, quem).catch((e) => ({ avisos: [e.message] }));
    desfeito = C.juntar(r1, r2);
  }
  return { ok: true, numero: x.numero, desfeito };
}
