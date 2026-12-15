// v1189 — NF-e 4.00: monta o XML (infNFe), calcula os impostos por regime e assina (XMLDSig RSA-SHA1, C14N).
//   O XML é gerado já na forma canônica (sem espaços, sem tags vazias, atributos em ordem), então a C14N do
//   infNFe é a própria string com o xmlns herdado do <NFe> — dispensa biblioteca de XML.
//   Regras de imposto copiadas das notas autorizadas em produção:
//   · MERIDIAN (CRT 3, KM): ICMS00 12% (regime especial e-PTA-RE 45.000047072-14), IPI NT CST 53 (cEnq 999),
//     PIS 0,65% / COFINS 3% (CST 01) e o grupo IBS/CBS de 2026 (IBS UF 0,10%, CBS 0,90%, base = valor − ICMS − PIS − COFINS).
//   · NORT (CRT 1, Bling): ICMSSN102 (CSOSN 102), PIS/COFINS Outr CST 49 zerados, sem IPI e sem IBS/CBS.
import crypto from "crypto";
import { difalItem, textoDifal } from "@/lib/difal";   // v1267

export const NS = "http://www.portalfiscal.inf.br/nfe";
const DS = "http://www.w3.org/2000/09/xmldsig#";
export const HOMOLOG_NOME = "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";

const r2 = (x) => Math.round((Number(x) + Number.EPSILON) * 100) / 100;
const f2 = (x) => r2(x).toFixed(2);
const f4 = (x) => (Math.round(Number(x) * 10000) / 10000).toFixed(4);
const dig = (v) => String(v || "").replace(/\D/g, "");
// texto: sem acento, sem quebra, sem espaço duplo; escape C14N (& < >)
export const limpa = (v, max = 0) => {
  let s = String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\r\n\t]+/g, " ")
    // v1361 — o schema da NF-e só aceita caracteres até U+00FF: travessão, aspas curvas e afins viram ASCII; o resto sai (rejeição 225)
    .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019\u201A\u2032]/g, "'").replace(/[\u201C\u201D\u201E\u2033]/g, '"').replace(/\u2026/g, "...").replace(/[\u2022\u00B7]/g, "-")
    .replace(/[^\x20-\xFF]/g, "").replace(/\s{2,}/g, " ").trim();
  if (max && s.length > max) s = s.slice(0, max).trim();
  return s;
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const el = (t, v, max) => { if (v == null || v === "") return ""; const s = esc(limpa(v, max)); return s === "" ? "" : `<${t}>${s}</${t}>`; };
const raw = (t, v) => (v == null || v === "" ? "" : `<${t}>${v}</${t}>`);

export function dvChave(c43) {
  let soma = 0, p = 2;
  for (let i = c43.length - 1; i >= 0; i--) { soma += Number(c43[i]) * p; p = p === 9 ? 2 : p + 1; }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}
export function dhBrasil(d = new Date()) {   // AAAA-MM-DDThh:mm:ss-03:00 (Brasília, sem horário de verão)
  const t = new Date(d.getTime() - 3 * 3600000).toISOString().slice(0, 19);
  return `${t}-03:00`;
}

// ── impostos de um item ──
export function impostosItem(crt, it, aliq = {}) {
  const vProd = r2(it.qtd * it.valorUnit), vDesc = r2(it.desconto || 0), base = r2(vProd - vDesc + (it.frete || 0) + (it.outros || 0));
  const orig = Number(it.origem) || 0;
  if (String(crt) === "1" || String(crt) === "2") {
    const csosn = it.tributacao === "SEM_DESTAQUE" ? "400" : it.csosn || "102";   // v1357 — nota de entrega: CSOSN 400 (grupo ICMSSN102)
    const gSN = ["102", "103", "300", "400"].includes(csosn) ? "102" : csosn;
    return { vProd, vDesc, base, vBC: 0, vICMS: 0, vPIS: 0, vCOFINS: 0, vIBS: 0, vCBS: 0, vIPI: 0, ibs: null,
      xml: `<ICMS><ICMSSN${gSN}><orig>${orig}</orig><CSOSN>${csosn}</CSOSN></ICMSSN${gSN}></ICMS>`
        + `<PIS><PISOutr><CST>49</CST><vBC>0.00</vBC><pPIS>0.0000</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>`
        + `<COFINS><COFINSOutr><CST>49</CST><vBC>0.00</vBC><pCOFINS>0.0000</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>` };
  }
  // v1631 — NF de devolução (finNFe 4): ICMS com a alíquota da nota de origem (sem ICMS na origem → CST 90 sem destaque),
  //   PIS/COFINS sem tributação (CST 49 na saída, 98 na entrada), IPI não tributado (53 saída / 03 entrada) e o IPI da origem em impostoDevol
  if (it.devol) {
    const dv = it.devol, entrada = !!dv.entrada;
    const pI = Number(dv.pICMS) || 0, bICMS = pI > 0 ? r2(base * (dv.fatorBase ?? 1)) : 0, vI = r2(bICMS * pI / 100);
    const pIBSd = aliq.ibsUf ?? 0.1, pIBSmd = aliq.ibsMun ?? 0, pCBSd = aliq.cbs ?? 0.9;
    const bI = r2(base - vI), vU = r2(bI * pIBSd / 100), vM = r2(bI * pIBSmd / 100), vC = r2(bI * pCBSd / 100);
    const cstPC = entrada ? "98" : "49";
    return { vProd, vDesc, base, vBC: bICMS, vICMS: vI, vPIS: 0, vCOFINS: 0, vIBSUF: vU, vIBSMun: vM, vIBS: r2(vU + vM), vCBS: vC, bIBS: bI, vIPI: 0, vIPIDevol: r2(dv.vIPIDevol || 0),
      xml: (pI > 0 ? `<ICMS><ICMS00><orig>${orig}</orig><CST>00</CST><modBC>3</modBC><vBC>${f2(bICMS)}</vBC><pICMS>${f2(pI)}</pICMS><vICMS>${f2(vI)}</vICMS></ICMS00></ICMS>`
          : `<ICMS><ICMS90><orig>${orig}</orig><CST>90</CST></ICMS90></ICMS>`)
        + `<IPI><cEnq>999</cEnq><IPINT><CST>${entrada ? "03" : "53"}</CST></IPINT></IPI>`
        + `<PIS><PISOutr><CST>${cstPC}</CST><vBC>0.00</vBC><pPIS>0.0000</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>`
        + `<COFINS><COFINSOutr><CST>${cstPC}</CST><vBC>0.00</vBC><pCOFINS>0.0000</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>`
        + `<IBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib><gIBSCBS><vBC>${f2(bI)}</vBC>`
        + `<gIBSUF><pIBSUF>${f2(pIBSd)}</pIBSUF><vIBSUF>${f2(vU)}</vIBSUF></gIBSUF><gIBSMun><pIBSMun>${f2(pIBSmd)}</pIBSMun><vIBSMun>${f2(vM)}</vIBSMun></gIBSMun>`
        + `<vIBS>${f2(vU + vM)}</vIBS><gCBS><pCBS>${f2(pCBSd)}</pCBS><vCBS>${f2(vC)}</vCBS></gCBS></gIBSCBS></IBSCBS>` };
  }
  // v1357 — nota de entrega (remessa por conta e ordem / remessa): sem destaque de ICMS (CST 41), PIS/COFINS não tributados (CST 08)
  if (it.tributacao === "SEM_DESTAQUE") {
    const pIBS0 = aliq.ibsUf ?? 0.1, pIBSm0 = aliq.ibsMun ?? 0, pCBS0 = aliq.cbs ?? 0.9;
    const bI = base, vU = r2(bI * pIBS0 / 100), vM = r2(bI * pIBSm0 / 100), vC = r2(bI * pCBS0 / 100);
    return { vProd, vDesc, base, vBC: 0, vICMS: 0, vPIS: 0, vCOFINS: 0, vIBSUF: vU, vIBSMun: vM, vIBS: r2(vU + vM), vCBS: vC, bIBS: bI, vIPI: 0,
      xml: `<ICMS><ICMS40><orig>${orig}</orig><CST>41</CST></ICMS40></ICMS><IPI><cEnq>999</cEnq><IPINT><CST>53</CST></IPINT></IPI>`
        + `<PIS><PISNT><CST>08</CST></PISNT></PIS><COFINS><COFINSNT><CST>08</CST></COFINSNT></COFINS>`
        + `<IBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib><gIBSCBS><vBC>${f2(bI)}</vBC>`
        + `<gIBSUF><pIBSUF>${f2(pIBS0)}</pIBSUF><vIBSUF>${f2(vU)}</vIBSUF></gIBSUF><gIBSMun><pIBSMun>${f2(pIBSm0)}</pIBSMun><vIBSMun>${f2(vM)}</vIBSMun></gIBSMun>`
        + `<vIBS>${f2(vU + vM)}</vIBS><gCBS><pCBS>${f2(pCBS0)}</pCBS><vCBS>${f2(vC)}</vCBS></gCBS></gIBSCBS></IBSCBS>` };
  }
  const pICMS = it.pICMS ?? aliq.icms ?? 12, pPIS = aliq.pis ?? 0.65, pCOF = aliq.cofins ?? 3, pIBS = aliq.ibsUf ?? 0.1, pIBSm = aliq.ibsMun ?? 0, pCBS = aliq.cbs ?? 0.9;
  const vICMS = r2(base * pICMS / 100), vPIS = r2(base * pPIS / 100), vCOFINS = r2(base * pCOF / 100);
  const bIBS = r2(base - vICMS - vPIS - vCOFINS), vIBSUF = r2(bIBS * pIBS / 100), vIBSMun = r2(bIBS * pIBSm / 100), vCBS = r2(bIBS * pCBS / 100);
  const ipi = it.ipiCst && it.ipiCst !== "53"
    ? `<IPI><cEnq>999</cEnq><IPITrib><CST>${it.ipiCst}</CST><vBC>${f2(base)}</vBC><pIPI>0.00</pIPI><vIPI>0.00</vIPI></IPITrib></IPI>`
    : `<IPI><cEnq>999</cEnq><IPINT><CST>53</CST></IPINT></IPI>`;
  return { vProd, vDesc, base, vBC: base, vICMS, vPIS, vCOFINS, vIBSUF, vIBSMun, vIBS: r2(vIBSUF + vIBSMun), vCBS, bIBS, vIPI: 0,
    xml: `<ICMS><ICMS00><orig>${orig}</orig><CST>00</CST><modBC>3</modBC><vBC>${f2(base)}</vBC><pICMS>${f2(pICMS)}</pICMS><vICMS>${f2(vICMS)}</vICMS></ICMS00></ICMS>`
      + ipi
      + `<PIS><PISAliq><CST>01</CST><vBC>${f2(base)}</vBC><pPIS>${f2(pPIS)}</pPIS><vPIS>${f2(vPIS)}</vPIS></PISAliq></PIS>`
      + `<COFINS><COFINSAliq><CST>01</CST><vBC>${f2(base)}</vBC><pCOFINS>${f2(pCOF)}</pCOFINS><vCOFINS>${f2(vCOFINS)}</vCOFINS></COFINSAliq></COFINS>`
      + `<IBSCBS><CST>000</CST><cClassTrib>000001</cClassTrib><gIBSCBS><vBC>${f2(bIBS)}</vBC>`
      + `<gIBSUF><pIBSUF>${f2(pIBS)}</pIBSUF><vIBSUF>${f2(vIBSUF)}</vIBSUF></gIBSUF><gIBSMun><pIBSMun>${f2(pIBSm)}</pIBSMun><vIBSMun>${f2(vIBSMun)}</vIBSMun></gIBSMun>`
      + `<vIBS>${f2(vIBSUF + vIBSMun)}</vIBS><gCBS><pCBS>${f2(pCBS)}</pCBS><vCBS>${f2(vCBS)}</vCBS></gCBS></gIBSCBS></IBSCBS>` };
}

const ender = (tag, e, fone) => `<${tag}>${el("xLgr", e.logradouro, 60)}${el("nro", e.numero || "SN", 60)}${el("xCpl", e.complemento, 60)}${el("xBairro", e.bairro, 60)}`
  + `${raw("cMun", dig(e.codigoMunicipio))}${el("xMun", e.municipio, 60)}${raw("UF", e.uf)}${raw("CEP", dig(e.cep))}<cPais>1058</cPais><xPais>BRASIL</xPais>${raw("fone", fone ? dig(fone) : "")}</${tag}>`;

/**
 * n = { emit:{razaoSocial,fantasia,cnpj,ie,crt,logradouro,…,telefone,email}, ambiente:"HOMOLOGACAO"|"PRODUCAO", serie, numero, dhEmi?,
 *       natOp, finNFe=1, tpNF=1, indFinal, indPres=9, refNFe:[chave], dest:{cnpj|cpf,nome,ie,email,logradouro,…,uf,codigoMunicipio},
 *       itens:[{codigo,descricao,ncm,cfop,unidade,qtd,valorUnit,desconto,origem,pICMS,csosn,ipiCst,xPed,nItemPed}],
 *       modFrete=9, volumes:{qVol,esp,pesoL,pesoB}, pag:[{tPag,vPag,xPag,indPag}], dup:[{numero,venc,valor}], infCpl, aliq:{icms,…}, respTec:{cnpj,contato,email,fone} }
 */
export function montarNFe(n) {
  const e = n.emit, crt = String(e.crt || "3"), hom = n.ambiente !== "PRODUCAO";
  const cnpj = dig(e.cnpj), serie = Number(n.serie) || 1, numero = Number(n.numero);
  if (!/^\d{14}$/.test(cnpj)) throw new Error("CNPJ do emitente inválido.");
  if (!(numero > 0 && numero < 1e9)) throw new Error("Número da NF-e inválido.");
  const dhEmi = n.dhEmi || dhBrasil();
  const aamm = dhEmi.slice(2, 4) + dhEmi.slice(5, 7);
  let cNF = n.cNF || String(crypto.randomInt(10000000, 99999999));
  if (Number(cNF) === numero) cNF = String((Number(cNF) + 1) % 1e8).padStart(8, "0");
  const mod = Number(n.modelo) === 65 ? 65 : 55;   // v1382 — NFC-e
  const c43 = `31${aamm}${cnpj}${mod}${String(serie).padStart(3, "0")}${String(numero).padStart(9, "0")}1${cNF}`;
  const cDV = dvChave(c43), chave = c43 + cDV, id = `NFe${chave}`;
  const d = n.dest || {}, ufDest = d.uf || "MG";
  const idDest = ufDest === "EX" ? 3 : ufDest === "MG" ? 1 : 2;
  // v1249 — CNPJ que perdeu os zeros à esquerda no cadastro (vindo do KM como número: 982885000171) volta a ter 14 dígitos
  const docDest = ((x) => (x.length > 11 && x.length < 14 ? x.padStart(14, "0") : x))(dig(d.cnpj || d.cpf));
  const ieDest = d.ie && !/isento/i.test(d.ie) ? dig(d.ie) : "";
  const indIEDest = d.indIEDest || (ieDest ? 1 : (docDest.length === 14 && /isento/i.test(d.ie || "") ? 2 : 9));
  const indFinal = mod === 65 ? 1 : n.indFinal != null ? Number(n.indFinal) : (indIEDest === 9 ? 1 : 0);
  const indPres = mod === 65 ? ([1, 4].includes(Number(n.indPres)) ? Number(n.indPres) : 1) : Number(n.indPres ?? 9);
  if (mod === 65 && idDest !== 1) throw new Error("NFC-e só para venda dentro de MG.");
  if (!n.itens?.length) throw new Error("NF-e sem itens.");

  let det = "", T = { vBC: 0, vICMS: 0, vProd: 0, vDesc: 0, vPIS: 0, vCOFINS: 0, vIPI: 0, bIBS: 0, vIBSUF: 0, vIBSMun: 0, vCBS: 0, vFrete: 0, vIPIDevol: 0, vOutro: 0 };   // v1631 — vIPIDevol
  // v1245 — valor do frete cobrado na nota: rateado pelos itens (entra na base do ICMS) e somado ao total
  const freteTot = r2(n.vFrete || 0);
  if (freteTot > 0) {
    const tot = n.itens.reduce((s2, it) => s2 + r2(it.qtd * it.valorUnit), 0) || 1;
    let acum = 0;
    n.itens = n.itens.map((it, i) => { const f = i === n.itens.length - 1 ? r2(freteTot - acum) : r2(freteTot * r2(it.qtd * it.valorUnit) / tot); acum = r2(acum + f); return { ...it, frete: f }; });
  }
  // v1267 — DIFAL (venda para não contribuinte de outra UF): grupo ICMSUFDest em cada item, totais e texto em infCpl
  const ufDifal = n.difalUf && idDest === 2 && indFinal === 1 && indIEDest === 9 ? String(n.difalUf).toUpperCase() : null;
  let vDifalTot = 0, vFcpTot = 0;
  n.itens.forEach((it, i) => {
    const im = impostosItem(crt, it, n.aliq);
    if (ufDifal) {
      const df0 = difalItem(im.base, ufDifal);
      if (!df0) throw new Error(`Sem a tabela de DIFAL da UF ${ufDifal}.`);
      // v1577 — NF de remessa: o grupo vai (a SEFAZ exige, rejeição 694), mas zerado: o DIFAL é da NF de venda
      const df = n.difalZero ? { ...df0, vBCUFDest: 0, vBCFCPUFDest: 0, fcp: 0, vFCPUFDest: 0, vICMSUFDest: 0 } : df0;
      vDifalTot = r2(vDifalTot + df.vICMSUFDest); vFcpTot = r2(vFcpTot + df.vFCPUFDest);
      const g = `<ICMSUFDest><vBCUFDest>${f2(df.vBCUFDest)}</vBCUFDest>${df.fcp > 0 ? `<vBCFCPUFDest>${f2(df.vBCFCPUFDest)}</vBCFCPUFDest><pFCPUFDest>${f2(df.fcp)}</pFCPUFDest>` : ""}`
        + `<pICMSUFDest>${f2(df.interna)}</pICMSUFDest><pICMSInter>${f2(it.pICMS ?? df.inter)}</pICMSInter><pICMSInterPart>100.00</pICMSInterPart>`
        + `${df.fcp > 0 ? `<vFCPUFDest>${f2(df.vFCPUFDest)}</vFCPUFDest>` : ""}<vICMSUFDest>${f2(df.vICMSUFDest)}</vICMSUFDest><vICMSUFRemet>0.00</vICMSUFRemet></ICMSUFDest>`;
      im.xml = im.xml.includes("<IBSCBS>") ? im.xml.replace("<IBSCBS>", `${g}<IBSCBS>`) : im.xml + g;
    }
    T.vFrete = r2(T.vFrete + (it.frete || 0));
    T.vOutro = r2(T.vOutro + (it.outros || 0));   // v1636 — outras despesas acessórias (ex.: custos adicionais do pedido)
    for (const k of Object.keys(T)) T[k] = r2(T[k] + (im[k] || 0));
    const cfop = String(it.cfop || "");
    if (!/^\d{4}$/.test(cfop)) throw new Error(`Item ${i + 1}: CFOP inválido.`);
    if (!/^\d{8}$/.test(dig(it.ncm))) throw new Error(`Item ${i + 1}: NCM inválido.`);
    det += `<det nItem="${i + 1}"><prod>${el("cProd", it.codigo || String(i + 1), 60)}<cEAN>${/^\d{8}$|^\d{12,14}$/.test(String(it.gtin || "")) ? it.gtin : "SEM GTIN"}</cEAN>${el("xProd", it.descricao, 120)}${raw("NCM", dig(it.ncm))}`
      + `${raw("CFOP", cfop)}${el("uCom", it.unidade || "UN", 6)}<qCom>${f4(it.qtd)}</qCom><vUnCom>${f4(it.valorUnit)}</vUnCom><vProd>${f2(im.vProd)}</vProd>`
      + `<cEANTrib>${/^\d{8}$|^\d{12,14}$/.test(String(it.gtin || "")) ? it.gtin : "SEM GTIN"}</cEANTrib>${el("uTrib", it.unidade || "UN", 6)}<qTrib>${f4(it.qtd)}</qTrib><vUnTrib>${f4(it.valorUnit)}</vUnTrib>`
      + `${it.frete ? `<vFrete>${f2(it.frete)}</vFrete>` : ""}${im.vDesc ? `<vDesc>${f2(im.vDesc)}</vDesc>` : ""}${it.outros ? `<vOutro>${f2(it.outros)}</vOutro>` : ""}<indTot>1</indTot>${el("xPed", it.xPed, 15)}${raw("nItemPed", it.nItemPed)}</prod>`
      + `<imposto>${im.xml}</imposto>${it.devol && Number(it.devol.vIPIDevol) > 0 ? `<impostoDevol><pDevol>${f2(Math.min(100, Number(it.devol.pDevol) || 100))}</pDevol><IPI><vIPIDevol>${f2(it.devol.vIPIDevol)}</vIPIDevol></IPI></impostoDevol>` : ""}</det>`;
  });
  const vNF = r2(T.vProd - T.vDesc + T.vFrete + T.vOutro + T.vIPIDevol);   // v1631 — IPI devolvido soma no total
  const ide = `<ide><cUF>31</cUF><cNF>${cNF}</cNF>${el("natOp", n.natOp, 60)}<mod>${mod}</mod><serie>${serie}</serie><nNF>${numero}</nNF>`
    + `<dhEmi>${dhEmi}</dhEmi>${mod === 65 ? "" : `<dhSaiEnt>${dhEmi}</dhSaiEnt>`}<tpNF>${n.tpNF ?? 1}</tpNF><idDest>${idDest}</idDest><cMunFG>${dig(e.codigoMunicipio) || "3106200"}</cMunFG>`
    + `<tpImp>${mod === 65 ? 4 : 1}</tpImp><tpEmis>1</tpEmis><cDV>${cDV}</cDV><tpAmb>${hom ? 2 : 1}</tpAmb><finNFe>${n.finNFe || 1}</finNFe><indFinal>${indFinal}</indFinal>`
    + `<indPres>${indPres}</indPres>${[2, 3, 4, 9].includes(indPres) ? `<indIntermed>${n.indIntermed || 0}</indIntermed>` : ""}<procEmi>0</procEmi><verProc>ERP Meridian 1.0</verProc>`
    + (n.refNFe || []).map((k) => `<NFref><refNFe>${dig(k)}</refNFe></NFref>`).join("") + `</ide>`;
  const emit = `<emit><CNPJ>${cnpj}</CNPJ>${el("xNome", e.razaoSocial, 60)}${el("xFant", e.fantasia, 60)}${ender("enderEmit", e, e.telefone)}`
    + `${raw("IE", dig(e.ie))}<CRT>${crt}</CRT></emit>`;
  const dest = docDest ? `<dest>${docDest.length === 14 ? `<CNPJ>${docDest}</CNPJ>` : `<CPF>${docDest}</CPF>`}${el("xNome", hom ? HOMOLOG_NOME : d.nome, 60)}`
    + `${d.logradouro ? ender("enderDest", { ...d, uf: ufDest }, d.telefone) : ""}<indIEDest>${indIEDest}</indIEDest>${indIEDest === 1 ? raw("IE", ieDest) : ""}${el("email", d.email, 60)}</dest>` : "";
  const tot = `<total><ICMSTot><vBC>${f2(T.vBC)}</vBC><vICMS>${f2(T.vICMS)}</vICMS><vICMSDeson>0.00</vICMSDeson>${ufDifal ? `<vFCPUFDest>${f2(vFcpTot)}</vFCPUFDest><vICMSUFDest>${f2(vDifalTot)}</vICMSUFDest><vICMSUFRemet>0.00</vICMSUFRemet>` : ""}<vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST>`
    + `<vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>${f2(T.vProd)}</vProd><vFrete>${f2(T.vFrete)}</vFrete><vSeg>0.00</vSeg><vDesc>${f2(T.vDesc)}</vDesc><vII>0.00</vII>`
    + `<vIPI>0.00</vIPI><vIPIDevol>${f2(T.vIPIDevol)}</vIPIDevol><vPIS>${f2(T.vPIS)}</vPIS><vCOFINS>${f2(T.vCOFINS)}</vCOFINS><vOutro>${f2(T.vOutro)}</vOutro><vNF>${f2(vNF)}</vNF></ICMSTot>`
    + (crt === "3" ? `<IBSCBSTot><vBCIBSCBS>${f2(T.bIBS)}</vBCIBSCBS><gIBS><gIBSUF><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSUF>${f2(T.vIBSUF)}</vIBSUF></gIBSUF>`
      + `<gIBSMun><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vIBSMun>${f2(T.vIBSMun)}</vIBSMun></gIBSMun><vIBS>${f2(T.vIBSUF + T.vIBSMun)}</vIBS><vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus></gIBS>`
      + `<gCBS><vDif>0.00</vDif><vDevTrib>0.00</vDevTrib><vCBS>${f2(T.vCBS)}</vCBS><vCredPres>0.00</vCredPres><vCredPresCondSus>0.00</vCredPresCondSus></gCBS></IBSCBSTot>` : "")
    + `</total>`;
  // v1245 — transportadora e vários volumes (caixa, fardo, rolo…)
  const vols = (Array.isArray(n.volumes) ? n.volumes : n.volumes ? [n.volumes] : []).filter((v) => Number(v.qVol) > 0);
  const kg = (x) => (Number(String(x ?? "").replace(",", ".")) || 0).toFixed(3);
  const tr = n.transportadora, trDoc = dig(tr?.cnpj || tr?.cpf);
  const transporta = tr && (trDoc || tr.nome) ? `<transporta>${trDoc.length === 14 ? `<CNPJ>${trDoc}</CNPJ>` : trDoc.length === 11 ? `<CPF>${trDoc}</CPF>` : ""}${el("xNome", tr.nome, 60)}`
    + `${tr.ie && !/isent/i.test(tr.ie) ? raw("IE", dig(tr.ie)) : ""}${el("xEnder", tr.endereco, 60)}${el("xMun", tr.municipio, 60)}${raw("UF", tr.uf)}</transporta>` : "";
  const transp = mod === 65 ? "<transp><modFrete>9</modFrete></transp>" : `<transp><modFrete>${n.modFrete ?? 9}</modFrete>${Number(n.modFrete) === 9 ? "" : transporta}`
    + vols.map((v) => `<vol><qVol>${Number(v.qVol)}</qVol>${el("esp", v.esp, 60)}${el("marca", v.marca, 60)}<pesoL>${kg(v.pesoL || v.pesoB)}</pesoL><pesoB>${kg(v.pesoB || v.pesoL)}</pesoB></vol>`).join("") + `</transp>`;
  // v1277 — rejeição 851: a soma das duplicatas tem de ser igual ao vLiq. Com entrada já recebida abatida, ela entra como vDesc da fatura.
  const somaDup = r2((n.dup || []).reduce((s, x) => s + r2(Number(x.valor) || 0), 0));
  const cobr = mod !== 65 && n.dup?.length ? `<cobr><fat><nFat>${numero}</nFat><vOrig>${f2(vNF)}</vOrig><vDesc>${f2(Math.max(0, r2(vNF - somaDup)))}</vDesc><vLiq>${f2(somaDup)}</vLiq></fat>`
    + n.dup.map((x, i) => `<dup><nDup>${String(i + 1).padStart(3, "0")}</nDup><dVenc>${x.venc}</dVenc><vDup>${f2(x.valor)}</vDup></dup>`).join("") + `</cobr>` : "";
  const pags = n.pag?.length ? n.pag : [{ tPag: "90", vPag: 0 }];
  // v1627 — regra YA04-10 (rej. 391): cartão (03/04) e PIX (17) exigem o grupo card; não integrado = tpIntegra 2
  const pag = `<pag>${pags.map((p) => `<detPag>${p.indPag != null ? `<indPag>${p.indPag}</indPag>` : ""}<tPag>${p.tPag}</tPag>${p.tPag === "99" ? el("xPag", p.xPag || "OUTROS", 60) : ""}<vPag>${f2(p.tPag === "90" ? 0 : (p.vPag ?? vNF))}</vPag>${["03", "04", "17"].includes(p.tPag) ? "<card><tpIntegra>2</tpIntegra></card>" : ""}</detPag>`).join("")}</pag>`;
  const infCpl = [n.infCpl, ufDifal && !n.difalZero ? textoDifal(ufDifal, vDifalTot, vFcpTot) : ""].filter(Boolean).join(" | ");
  const infAdic = infCpl ? `<infAdic>${el("infCpl", infCpl, 5000)}</infAdic>` : "";
  const rt = n.respTec || {};
  const respTec = `<infRespTec><CNPJ>${dig(rt.cnpj || cnpj)}</CNPJ>${el("xContato", rt.contato || e.razaoSocial, 60)}${el("email", rt.email || e.email || "contato@nortsports.com.br", 60)}${raw("fone", dig(rt.fone || e.telefone || "3136564398"))}</infRespTec>`;
  const infNFe = `<infNFe Id="${id}" versao="4.00">${ide}${emit}${dest}${det}${tot}${transp}${cobr}${pag}${infAdic}${respTec}</infNFe>`;
  // v1382 — NFC-e: QR Code versão 2 (on-line) com o CSC da empresa
  let supl = "";
  if (mod === 65) {
    const csc = String(e.csc || "").trim(), idT = String(Number(dig(e.cscId)) || "");
    if (!csc || !idT) throw new Error("Cadastre o CSC e o ID do CSC da NFC-e da empresa (Dados › Tributário › Emitente).");
    const base = `${chave}|2|${hom ? 2 : 1}|${idT}`;
    const hash = crypto.createHash("sha1").update(base + csc, "utf8").digest("hex").toUpperCase();
    supl = `<infNFeSupl><qrCode><![CDATA[https://portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml?p=${base}|${hash}]]></qrCode><urlChave>${hom ? "http://hnfce.fazenda.mg.gov.br/portalnfce" : "https://portalsped.fazenda.mg.gov.br/portalnfce"}</urlChave></infNFeSupl>`;
  }
  return { chave, id, cNF, dhEmi, serie, numero, infNFe, supl, modelo: mod, totais: { ...T, vNF, ...(ufDifal ? { difal: { uf: ufDifal, vICMSUFDest: vDifalTot, vFCPUFDest: vFcpTot } } : {}) } };
}

// ── assinatura (enveloped, C14N inclusiva, RSA-SHA1 + SHA-1 — padrão da NF-e 4.00) ──
export function assinar(infNFe, id, c, supl = "") {   // v1382 — NFC-e: infNFeSupl entre o infNFe e a assinatura
  return `<NFe xmlns="${NS}">${infNFe}${supl}${assinatura(infNFe, "infNFe", id, c)}</NFe>`;
}
// v1244 — assinatura de qualquer grupo (infNFe, infEvento, infInut): o elemento já vem canônico e herda o xmlns do pai
export function assinatura(inf, tag, id, { keyPem, certPem }) {
  const canon = inf.replace(new RegExp(`^<${tag} `), `<${tag} xmlns="${NS}" `);
  const digest = crypto.createHash("sha1").update(canon, "utf8").digest("base64");
  const si = `<SignedInfo><CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>`
    + `<SignatureMethod Algorithm="${DS}rsa-sha1"></SignatureMethod><Reference URI="#${id}"><Transforms>`
    + `<Transform Algorithm="${DS}enveloped-signature"></Transform><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform></Transforms>`
    + `<DigestMethod Algorithm="${DS}sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const siCanon = si.replace(/^<SignedInfo>/, `<SignedInfo xmlns="${DS}">`);
  const valor = crypto.createSign("RSA-SHA1").update(siCanon, "utf8").sign(keyPem, "base64");
  const x509 = String(certPem).replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
  return `<Signature xmlns="${DS}">${si}<SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${x509}</X509Certificate></X509Data></KeyInfo></Signature>`;
}
