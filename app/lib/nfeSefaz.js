// v1188 — comunicação com a SEFAZ-MG (NF-e 4.00) com TLS mútuo pelo certificado A1 da empresa.
//   Etapa 1: consulta de status do serviço (NfeStatusServico4) — prova certificado, rede da VPS e resposta da SEFAZ.
//   As próximas (autorização, retorno, cancelamento, CC-e, inutilização) usam o mesmo `soap()`.
import https from "https";
import { certificado } from "@/lib/nfeCert";

const UF_MG = "31";
// webservices da SEFAZ-MG (autorizador próprio)
const ws = (h) => ({ status: `https://${h}/nfe2/services/NFeStatusServico4`, autorizacao: `https://${h}/nfe2/services/NFeAutorizacao4`,
  retAutorizacao: `https://${h}/nfe2/services/NFeRetAutorizacao4`, consulta: `https://${h}/nfe2/services/NFeConsultaProtocolo4`, evento: `https://${h}/nfe2/services/NFeRecepcaoEvento4`, inutilizacao: `https://${h}/nfe2/services/NFeInutilizacao4` });
export const WS_MG = { HOMOLOGACAO: ws("hnfe.fazenda.mg.gov.br"), PRODUCAO: ws("nfe.fazenda.mg.gov.br") };
// v1382 — NFC-e (modelo 65): webservices próprios da SEFAZ-MG
const wsC = (h) => Object.fromEntries(Object.entries(ws(h)).map(([k, v]) => [k, v.replace("/nfe2/services/", "/nfce/services/")]));
export const WS_MG_NFCE = { HOMOLOGACAO: wsC("hnfce.fazenda.mg.gov.br"), PRODUCAO: wsC("nfce.fazenda.mg.gov.br") };
const wsDe = (amb, modelo) => (Number(modelo) === 65 ? WS_MG_NFCE : WS_MG)[amb];
const tag = (xml, t) => (String(xml).match(new RegExp(`<(?:\\w+:)?${t}>([^<]*)</(?:\\w+:)?${t}>`)) || [])[1] || null;

export async function soap(url, servico, corpo, { key, cert, ca }) {
  const env = `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/${servico}">${corpo}</nfeDadosMsg></soap12:Body></soap12:Envelope>`;
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname, method: "POST", key, cert, ca,
      // a cadeia da SEFAZ é ICP-Brasil, fora da lista de CAs do Node: a autenticação que importa aqui é a NOSSA (TLS mútuo)
      rejectUnauthorized: false, minVersion: "TLSv1.2", timeout: 30000,
      headers: { "Content-Type": "application/soap+xml; charset=utf-8", "Content-Length": Buffer.byteLength(env) },
    }, (res) => { let d = ""; res.setEncoding("utf8"); res.on("data", (c) => (d += c)); res.on("end", () => resolve({ http: res.statusCode, xml: d })); });
    req.on("timeout", () => req.destroy(new Error("a SEFAZ não respondeu em 30 s")));
    req.on("error", reject);
    req.end(env);
  });
}

export async function statusServico(emp, ambiente = "HOMOLOGACAO") {
  const amb = ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
  const c = await certificado(emp);
  const corpo = `<consStatServ xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><tpAmb>${amb === "PRODUCAO" ? 1 : 2}</tpAmb><cUF>${UF_MG}</cUF><xServ>STATUS</xServ></consStatServ>`;
  const t0 = Date.now();
  let r;
  try { r = await soap(WS_MG[amb].status, "NFeStatusServico4", corpo, { key: c.keyPem, cert: c.certPem, ca: c.cadeia }); }
  catch (e) { return { ok: false, empresa: emp, ambiente: amb, erro: `Sem comunicação com a SEFAZ-MG: ${e.message}` }; }
  const cStat = tag(r.xml, "cStat"), xMotivo = tag(r.xml, "xMotivo");
  return {
    ok: cStat === "107", empresa: emp, ambiente: amb, http: r.http, cStat, xMotivo, tMed: tag(r.xml, "tMed"), dhRecbto: tag(r.xml, "dhRecbto"), ms: Date.now() - t0,
    ...(cStat ? {} : { erro: `Resposta inesperada da SEFAZ (HTTP ${r.http}).`, resposta: String(r.xml).slice(0, 800) }),
  };
}

// v1189 — autorização síncrona (indSinc=1). Se a SEFAZ devolver 103 (lote recebido), consulta o recibo até 5 vezes.
const bloco = (xml, t) => (String(xml).match(new RegExp(`<(?:\\w+:)?${t}[\\s>][\\s\\S]*?</(?:\\w+:)?${t}>`)) || [])[0] || null;
export async function autorizar(emp, ambiente, nfeAssinada, modelo = 55) {
  const amb = ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
  const c = await certificado(emp);
  const tls = { key: c.keyPem, cert: c.certPem, ca: c.cadeia };
  const lote = String(Date.now()).slice(-15);
  const corpo = `<enviNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><idLote>${lote}</idLote><indSinc>1</indSinc>${nfeAssinada}</enviNFe>`;
  let r;
  try { r = await soap(wsDe(amb, modelo).autorizacao, "NFeAutorizacao4", corpo, tls); }
  catch (e) { return { ok: false, pendente: true, erro: `Sem comunicação com a SEFAZ-MG: ${e.message}` }; }
  let cStat = tag(r.xml, "cStat"), xMotivo = tag(r.xml, "xMotivo"), prot = bloco(r.xml, "protNFe");
  if (!prot && cStat === "103") {
    const nRec = tag(r.xml, "nRec");
    for (let i = 0; i < 5 && !prot; i++) {
      await new Promise((ok) => setTimeout(ok, 2000 + i * 1500));
      const q = await soap(wsDe(amb, modelo).retAutorizacao, "NFeRetAutorizacao4",
        `<consReciNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><tpAmb>${amb === "PRODUCAO" ? 1 : 2}</tpAmb><nRec>${nRec}</nRec></consReciNFe>`, tls).catch(() => null);
      if (q) { prot = bloco(q.xml, "protNFe"); if (!prot && tag(q.xml, "cStat") !== "105") { cStat = tag(q.xml, "cStat"); xMotivo = tag(q.xml, "xMotivo"); break; } }
    }
    if (!prot && cStat === "103") return { ok: false, pendente: true, cStat, xMotivo: `Lote em processamento (recibo ${nRec}). Consulte de novo em instantes.`, nRec };
  }
  if (!prot) return { ok: false, cStat, xMotivo: xMotivo || `Resposta inesperada da SEFAZ (HTTP ${r.http}).`, resposta: cStat ? undefined : String(r.xml).slice(0, 800) };
  const pc = tag(prot, "cStat"), pm = tag(prot, "xMotivo");
  const protNFe = prot.replace(/<(\/?)\w+:/g, "<$1");   // tira prefixo de namespace, se vier
  return { ok: pc === "100" || pc === "150", denegada: ["110", "301", "302", "303"].includes(pc), cStat: pc, xMotivo: pm, protocolo: tag(prot, "nProt"), dhRecbto: tag(prot, "dhRecbto"),
    nfeProc: `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${nfeAssinada}${protNFe.includes("xmlns=") ? protNFe : protNFe.replace(/^<protNFe/, '<protNFe xmlns="http://www.portalfiscal.inf.br/nfe"')}</nfeProc>` };
}

// v1244 — eventos (cancelamento 110111, CC-e 110110) e inutilização de numeração
export async function enviarEvento(emp, ambiente, eventoAssinado, modelo = 55) {
  const amb = ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
  const c = await certificado(emp);
  const corpo = `<envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><idLote>${String(Date.now()).slice(-15)}</idLote>${eventoAssinado}</envEvento>`;
  let r;
  try { r = await soap(wsDe(amb, modelo).evento, "NFeRecepcaoEvento4", corpo, { key: c.keyPem, cert: c.certPem, ca: c.cadeia }); }
  catch (e) { return { ok: false, erro: `Sem comunicação com a SEFAZ-MG: ${e.message}` }; }
  const ret = bloco(r.xml, "retEvento");
  if (!ret) return { ok: false, cStat: tag(r.xml, "cStat"), xMotivo: tag(r.xml, "xMotivo") || `Resposta inesperada da SEFAZ (HTTP ${r.http}).` };
  const retEvento = ret.replace(/<(\/?)\w+:/g, "<$1");
  const cStat = tag(retEvento, "cStat");
  const ok = ["135", "136", "155"].includes(cStat);
  return { ok, cStat, xMotivo: tag(retEvento, "xMotivo"), protocolo: tag(retEvento, "nProt"), dhRegistro: tag(retEvento, "dhRegEvento"),
    procEvento: ok ? `<?xml version="1.0" encoding="UTF-8"?><procEventoNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">${eventoAssinado}${retEvento.includes("xmlns=") ? retEvento : retEvento.replace(/^<retEvento/, '<retEvento xmlns="http://www.portalfiscal.inf.br/nfe"')}</procEventoNFe>` : null };
}
export async function inutilizar(emp, ambiente, inutAssinado) {
  const amb = ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
  const c = await certificado(emp);
  let r;
  try { r = await soap(WS_MG[amb].inutilizacao, "NFeInutilizacao4", inutAssinado, { key: c.keyPem, cert: c.certPem, ca: c.cadeia }); }
  catch (e) { return { ok: false, erro: `Sem comunicação com a SEFAZ-MG: ${e.message}` }; }
  const ret = bloco(r.xml, "retInutNFe");
  const cStat = tag(ret || r.xml, "cStat");
  const ok = cStat === "102";
  const retLimpo = ret ? ret.replace(/<(\/?)\w+:/g, "<$1") : "";
  return { ok, cStat, xMotivo: tag(ret || r.xml, "xMotivo") || `Resposta inesperada da SEFAZ (HTTP ${r.http}).`, protocolo: tag(ret || "", "nProt"), dhRegistro: tag(ret || "", "dhRecbto"),
    procInut: ok ? `<?xml version="1.0" encoding="UTF-8"?><ProcInutNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${inutAssinado}${retLimpo.includes("xmlns=") ? retLimpo : retLimpo.replace(/^<retInutNFe/, '<retInutNFe xmlns="http://www.portalfiscal.inf.br/nfe"')}</ProcInutNFe>` : null };
}

// v1547 — consulta a situação de uma NF-e pela chave (NFeConsultaProtocolo4): autorizada (100), cancelada (101/135 com evento 110111)…
export async function consultarChave(chave, emp = "MERIDIAN", ambiente = "PRODUCAO") {
  const ch = String(chave || "").replace(/\D/g, "");
  if (ch.length !== 44) return { ok: false, erro: "Chave inválida." };
  const amb = ambiente === "HOMOLOGACAO" ? "HOMOLOGACAO" : "PRODUCAO";
  const c = await certificado(emp);
  const corpo = `<consSitNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><tpAmb>${amb === "PRODUCAO" ? 1 : 2}</tpAmb><xServ>CONSULTAR</xServ><chNFe>${ch}</chNFe></consSitNFe>`;
  let r;
  try { r = await soap(wsDe(amb, ch.slice(20, 22) === "65" ? 65 : 55).consulta, "NFeConsultaProtocolo4", corpo, { key: c.keyPem, cert: c.certPem, ca: c.cadeia }); }
  catch (e) { return { ok: false, erro: `Sem comunicação com a SEFAZ-MG: ${e.message}` }; }
  const eventos = [...String(r.xml).matchAll(/<(?:\w+:)?retEvento[\s\S]*?<\/(?:\w+:)?retEvento>/g)].map(([x]) => ({ tpEvento: tag(x, "tpEvento"), xEvento: tag(x, "xEvento"), cStat: tag(x, "cStat"), dh: tag(x, "dhRegEvento"), protocolo: tag(x, "nProt") }));
  // v1549 — cartas de correção (texto do evento 110110)
  const cartas = [...String(r.xml).matchAll(/<(?:\w+:)?procEventoNFe[\s\S]*?<\/(?:\w+:)?procEventoNFe>/g)].map(([x]) => x).filter((x) => tag(x, "tpEvento") === "110110")
    .map((x) => ({ nSeq: tag(x, "nSeqEvento"), dh: tag(x, "dhEvento"), correcao: (tag(x, "xCorrecao") || "").replace(/&amp;/g, "&"), protocolo: tag(x, "nProt") }));
  const cStat = tag(r.xml, "cStat");
  return { ok: true, cartas, cStat, xMotivo: tag(r.xml, "xMotivo"), cancelada: cStat === "101" || cStat === "151" || eventos.some((e) => e.tpEvento === "110111" && ["135", "136", "155"].includes(e.cStat)), eventos };
}
