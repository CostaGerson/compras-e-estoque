// v158 — ADM › Movimento fiscal: importação de NFs (XML e PDF) de ENTRADA e de SAÍDA emitidas pelo sistema antigo.
// Entrada (a Meridian/NORT é destinatária) → contas a PAGAR. Saída (a Meridian/NORT é emitente) → contas a RECEBER.
// Cada nota fica registrada em FiscalNota (com XML/PDF); as contas criadas usam a mesma chave de importação do
// resto do sistema (NFE|chave|parcela e NFSE|cnpj|numero|parcela), então a mesma parcela nunca entra duas vezes.
import { XMLParser } from "fast-xml-parser";
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { r2, so, mesDe, dataUTC, validarRateio, nomeU } from "@/lib/finTitulos";
import { abaterEntradaNaNf, registrarAbatimento, faturarPeloUpload } from "@/lib/entradaNf";
import { lerCteObj, lerDacte, pareceDacte } from "@/lib/cte";   // v557 — CT-e

export const PROPRIAS = { "48011287": "MERIDIAN", "55116246": "NORT" };
export const empresaDoDoc = (d) => { const s = so(d); return s.length === 14 ? PROPRIAS[s.slice(0, 8)] || null : null; };
const DIA = 86400000;
const up = (s) => String(s ?? "").toUpperCase().replace(/\s+/g, " ").trim();
const sem = (s) => up(s).normalize("NFD").replace(/[̀-ͯ]/g, "");
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const brNum = (s) => { const n = Number(String(s || "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const isoBR = (s) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(String(s || "")); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
export const hashTexto = (t) => createHash("sha256").update(Buffer.from(String(t || ""), "utf8")).digest("hex");
export const hashB64 = (b) => createHash("sha256").update(Buffer.from(String(b || ""), "base64")).digest("hex");

/* ---------------- natureza: a nota gera conta? ---------------- */
const NAO_FIN = ["REMESSA", "RETORNO", "DEVOLU", "INDUSTRIALIZ", "COMODATO", "CONSERTO", "CONSIGNA", "DEMONSTRA", "AMOSTRA", "BRINDE", "BONIFICA", "TRANSFER", "ANULA", "ESTORNO"];
// devolve null se é operação financeira (venda/compra/serviço) ou o motivo para só registrar
export function motivoSemConta(natureza, cfops = []) {
  const n = sem(natureza);
  const k = NAO_FIN.find((w) => n.includes(w));
  if (k && !(n.includes("VENDA") && !/DEVOLU|RETORNO|REMESSA/.test(n))) return `natureza "${up(natureza)}" não gera conta`;
  if (n && (n.includes("VENDA") || n.includes("COMPRA") || n.includes("SERVI") || n.includes("PRESTA"))) return null;
  const c = cfops.map(String).filter((x) => /^\d{4}$/.test(x));
  if (c.length) {
    const resto = (x) => Number(x.slice(1));
    const naoFin = (x) => (resto(x) >= 900 && resto(x) !== 933) || (resto(x) >= 200 && resto(x) < 300) || [410, 411, 553, 556, 660, 661, 662].includes(resto(x));
    if (c.every(naoFin)) return `CFOP ${c.join(", ")} não gera conta (remessa, retorno ou devolução)`;
  }
  return null;
}

/* ---------------- XML ---------------- */
const P = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true, parseTagValue: false });
// procura a 1ª chave (sem diferenciar maiúsculas) em qualquer nível; "dentro" restringe a um ramo (prestador, tomador)
function achar(obj, nomes, dentro) {
  const alvo = nomes.map((n) => n.toLowerCase());
  let achado;
  const vis = (o, ok) => {
    if (achado !== undefined || o == null || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o)) {
      const kl = k.toLowerCase();
      const ok2 = ok || (dentro ? dentro.some((d) => kl.includes(d)) : true);
      if (ok2 && alvo.includes(kl) && (typeof v !== "object" || v?.["#text"] != null)) { achado = typeof v === "object" ? v["#text"] : v; return; }
      vis(v, ok2);
      if (achado !== undefined) return;
    }
  };
  vis(obj, !dentro);
  return achado;
}

function lado(emitDoc, destDoc, tpNF) {
  const eE = empresaDoDoc(emitDoc), eD = empresaDoDoc(destDoc);
  if (eE && String(tpNF) !== "0") return { tipo: "SAIDA", empresa: eE, parte: "dest" };
  if (eE) return { tipo: "ENTRADA", empresa: eE, parte: "dest", aviso: "nota de entrada emitida pela própria empresa" };
  if (eD) return { tipo: "ENTRADA", empresa: eD, parte: "emit" };
  return { tipo: "ENTRADA", empresa: null, parte: "emit", aviso: "a nota não traz o CNPJ da Meridian nem da NORT — confira" };
}

export function lerXmlFiscal(xml, nome = "") {
  let d;
  try { d = P.parse(String(xml)); } catch { throw new Error("XML inválido."); }
  const cte = lerCteObj(d, nome);   // v557 — CT-e: conta a pagar do frete + dados logísticos
  if (cte) return cte;
  const inf = d?.nfeProc?.NFe?.infNFe || d?.NFe?.infNFe;
  if (inf) {
    const ide = inf.ide || {}, emit = inf.emit || {}, dest = inf.dest || {};
    const chave = so(inf["@_Id"]);
    const emitDoc = so(emit.CNPJ || emit.CPF), destDoc = so(dest.CNPJ || dest.CPF);
    const l = lado(emitDoc, destDoc, ide.tpNF);
    const parte = l.parte === "emit" ? emit : dest;
    const emissao = String(ide.dhEmi || ide.dEmi || "").slice(0, 10);
    const valor = num(inf.total?.ICMSTot?.vNF);
    const cfops = [...new Set(arr(inf.det).map((x) => String(x?.prod?.CFOP || "")).filter(Boolean))];
    const dups = arr(inf.cobr?.dup);
    const parcelas = dups.length
      ? dups.map((p, i) => ({ parcela: String(p.nDup || i + 1).replace(/^0+(?=\d)/, ""), vencimento: String(p.dVenc || emissao).slice(0, 10), valor: r2(num(p.vDup)) }))
      : [{ parcela: "1", vencimento: emissao, valor: r2(valor), semVencimento: true }];
    return {
      modelo: "NF-e", tipo: l.tipo, empresa: l.empresa, aviso: l.aviso || null,
      chave, chaveRegistro: `NFE|${chave}`, numero: String(ide.nNF || chave.slice(25, 34)).replace(/^0+(?=\d)/, ""), serie: ide.serie != null ? String(ide.serie) : null,
      emissao, parceiro: up(l.parte === "emit" ? emit.xFant || emit.xNome : dest.xNome), razao: up(parte.xNome),
      documento: so(parte.CNPJ || parte.CPF) || null, emitDoc, natureza: up(ide.natOp) || null, cfops, valor: r2(valor), parcelas,
    };
  }
  // NFS-e: ABRASF, padrão nacional e variações municipais
  const valor = num(achar(d, ["vLiq", "ValorLiquidoNfse", "ValorLiquido", "vServ", "ValorServicos", "ValorTotal", "ValorNota"]));
  if (!valor) throw new Error(`${nome || "arquivo"}: não reconheci como NF-e nem NFS-e.`);
  const prestDoc = so(achar(d, ["CNPJ", "Cnpj", "CPF", "Cpf"], ["prestador", "emit"]));
  const tomaDoc = so(achar(d, ["CNPJ", "Cnpj", "CPF", "Cpf"], ["tomador", "toma"]));
  const prestNome = up(achar(d, ["xFant", "NomeFantasia", "xNome", "RazaoSocial", "Nome"], ["prestador", "emit"]));
  const tomaNome = up(achar(d, ["xNome", "RazaoSocial", "Nome"], ["tomador", "toma"]));
  const numero = String(achar(d, ["nNFSe", "Numero", "NumeroNfse", "nDFSe"]) || "").replace(/^0+(?=\d)/, "");
  const emissao = String(achar(d, ["dhEmi", "DataEmissao", "dhProc", "DataEmissaoNfse", "Competencia", "dCompet"]) || "").slice(0, 10);
  const l = lado(prestDoc, tomaDoc, "1");
  const ehSaida = l.tipo === "SAIDA";
  return {
    modelo: "NFS-e", tipo: l.tipo, empresa: l.empresa, aviso: l.aviso || null,
    chave: null, chaveRegistro: `NFSE|${prestDoc}|${numero}`, numero, serie: null, emissao,
    parceiro: ehSaida ? tomaNome : prestNome, razao: ehSaida ? tomaNome : prestNome, documento: (ehSaida ? tomaDoc : prestDoc) || null, emitDoc: prestDoc,
    natureza: "PRESTAÇÃO DE SERVIÇO", cfops: [], valor: r2(valor),
    servicoTexto: String(achar(d, ["xDescServ", "Discriminacao", "discriminacao", "xServ", "Descricao"]) || "").slice(0, 2000) || null,   // v826 — para a receita do serviço
    parcelas: [{ parcela: "1", vencimento: emissao, valor: r2(valor), semVencimento: true }],
  };
}

/* ---------------- PDF (DANFE ou NFS-e) — melhor esforço, tudo editável na conferência ---------------- */
export function dvChaveOk(ch) {
  if (!/^\d{44}$/.test(ch)) return false;
  let soma = 0, peso = 2;
  for (let i = 42; i >= 0; i--) { soma += Number(ch[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11, dv = r < 2 ? 0 : 11 - r;
  return dv === Number(ch[43]);
}
// v549 — além do dígito verificador, a chave precisa ter estrutura válida (UF, ano/mês, CNPJ, modelo 55/65);
// antes um trecho deslocado ("81 3126 1048…") passava no DV por acaso e virava NF 100000205
const UFS = new Set(["11","12","13","14","15","16","17","21","22","23","24","25","26","27","28","29","31","32","33","35","41","42","43","50","51","52","53"]);
const chaveValida = (c) => dvChaveOk(c) && UFS.has(c.slice(0, 2)) && Number(c.slice(4, 6)) >= 1 && Number(c.slice(4, 6)) <= 12 && ["55", "65"].includes(c.slice(20, 22));
function acharChave(texto, nome = "") {
  const doNome = (String(nome).match(/\d{44}/g) || []).find(chaveValida);
  if (doNome) return doNome;
  const t = String(texto || "");
  // 1) 11 grupos de 4 dígitos (como o DANFE imprime)
  for (const m of t.matchAll(/(?:\d{4}[ .]?){10}\d{4}/g)) { const c = m[0].replace(/\D/g, ""); if (c.length === 44 && chaveValida(c)) return c; }
  // 2) qualquer sequência
  const runs = t.match(/\d[\d .]{42,70}\d/g) || [];
  for (const r of runs) {
    const d = r.replace(/\D/g, "");
    for (let i = 0; i + 44 <= d.length; i++) { const c = d.slice(i, i + 44); if (chaveValida(c)) return c; }
  }
  return null;
}
const docsDoTexto = (t) => {
  const out = [];
  // v549 — primeiro os CNPJ/CPF formatados (o nº do protocolo de 15 dígitos virava "CNPJ"); sem formatação só se não houver nenhum
  for (const m of String(t).matchAll(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2}/g)) { const d = so(m[0]); if (!out.includes(d)) out.push(d); }
  if (!out.length) for (const m of String(t).matchAll(/(?<!\d)\d{14}(?!\d)|(?<!\d)\d{11}(?!\d)/g)) { const d = m[0]; if (!out.includes(d)) out.push(d); }
  return out;
};
const valorApos = (t, rx) => { const m = rx.exec(t); return m ? brNum(m[1]) : 0; };

export function lerPdfFiscal(texto, nome = "") {
  if (pareceDacte(texto, nome)) { const c = lerDacte(texto, nome); if (c) return c; }   // v557 — DACTE
  const t = String(texto || "").replace(/\s+/g, " ");
  const chave = acharChave(t, nome);
  const docs = docsDoTexto(t.replace(/\d{44}/g, " "));
  const emissao = isoBR((/EMISS[ÃA]O[^0-9]{0,40}(\d{2}\/\d{2}\/\d{4})/i.exec(t) || [])[1]) || isoBR((/(\d{2}\/\d{2}\/\d{4})/.exec(t) || [])[1]);
  let natureza = ((/NATUREZA\s+DA\s+OPERA[ÇC][ÃA]O\s*[:\-]?\s*([A-ZÀ-Úa-zà-ú][A-ZÀ-Úa-zà-ú .\/\-]{3,60})/i.exec(t) || [])[1] || "").trim();
  if (natureza && !/VENDA|COMPRA|SERVI|PRESTA|REMESSA|RETORNO|DEVOLU|INDUSTRIALIZ|BONIFICA|BRINDE|AMOSTRA|CONSIGNA|COMODATO|CONSERTO|TRANSFER/i.test(natureza)) natureza = "";
  natureza = up(natureza.replace(/\s+(PROTOCOLO|INSCRI|CHAVE|N[ºO°]\.?)\b.*$/i, "")) || null;
  // duplicatas: só no trecho FATURA/DUPLICATA (até o cálculo do imposto)
  const ini = t.search(/FATURA|DUPLICATA/i);
  const fimRel = ini >= 0 ? t.slice(ini).search(/C[ÁA]LCULO\s+DO\s+IMPOSTO|TRANSPORTADOR|DADOS\s+DO\s+PRODUTO/i) : -1;
  const trecho = ini >= 0 ? t.slice(ini, fimRel > 0 ? ini + fimRel : ini + 1500) : "";
  const parcelas = [];
  for (const m of trecho.matchAll(/(?:N[ÚU]M(?:ERO)?\.?\s*)?(\d{1,3}(?:\/\d{1,3})?)\s*(?:VENC(?:IMENTO|\.)?\s*)?(\d{2}\/\d{2}\/\d{4})\s*(?:VALOR\s*)?(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/gi)) {
    parcelas.push({ parcela: String(Number(m[1].split("/")[0]) || parcelas.length + 1), vencimento: isoBR(m[2]), valor: r2(brNum(m[3])) });
  }
  // v549 — DANFE que imprime as duplicatas antes da palavra FATURA ("Número Data Vcto Valor 001 27/11/2026 902,17")
  if (!parcelas.length) for (const m of t.matchAll(/N[úu]mero\s+Data\s+Vcto\s+Valor\s+(\d{1,3})\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{1,3}(?:\.\d{3})*,\d{2})/gi))
    parcelas.push({ parcela: String(Number(m[1]) || parcelas.length + 1), vencimento: isoBR(m[2]), valor: r2(brNum(m[3])) });
  if (chave) {
    const emitDoc = chave.slice(6, 20);
    const outro = docs.find((d) => d !== emitDoc) || "";
    const l = lado(emitDoc, outro, "1");
    let valor = valorApos(t, /VALOR\s+(?:DA\s+)?NOTA\s*R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i) || valorApos(t, /VALOR\s+TOTAL\s+DA\s+NOTA[^0-9]{0,60}(\d{1,3}(?:\.\d{3})*,\d{2})/i) || valorApos(t, /V\.?\s*TOTAL\s+(?:DA\s+)?N(?:OTA|F)[^0-9]{0,40}(\d{1,3}(?:\.\d{3})*,\d{2})/i);
    const somaDup = r2(parcelas.reduce((s, p) => s + p.valor, 0));
    if (!valor && somaDup) valor = somaDup;
    const numero = String(Number(chave.slice(25, 34)));
    return {
      modelo: chave.slice(20, 22) === "65" ? "NFC-e" : "NF-e", tipo: l.tipo, empresa: l.empresa, aviso: l.aviso || null,
      chave, chaveRegistro: `NFE|${chave}`, numero, serie: String(Number(chave.slice(22, 25))), emissao,
      parceiro: up(l.parte === "emit" ? "" : (/DESTINAT[ÁA]RIO\s+(.{3,80}?)\s+NOME\/RAZ/i.exec(t) || [])[1] || ""), razao: "", documento: (l.parte === "emit" ? emitDoc : outro) || null, emitDoc, natureza, cfops: [], valor: r2(valor),
      parcelas: parcelas.length ? parcelas : [{ parcela: "1", vencimento: emissao, valor: r2(valor), semVencimento: true }],
      conferir: "lido do PDF (DANFE) — confira cliente/fornecedor, valor e vencimentos",
    };
  }
  // sem chave: NFS-e em PDF da prefeitura
  const numero = ((/N[ÚU]MERO\s+(?:DA\s+)?NFS-?E\s*[:\-]?\s*(\d+)/i.exec(t) || /NFS-?E\s*N?[º°o.]*\s*[:\-]?\s*(\d{1,12})/i.exec(t) || /N[ÚU]MERO\s+(?:DA\s+)?NOTA\s*[:\-]?\s*(\d+)/i.exec(t) || [])[1] || "").replace(/^0+(?=\d)/, "");
  const valor = valorApos(t, /VALOR\s+L[ÍI]QUIDO(?:\s+DA\s+(?:NOTA|NFS-?E))?[^0-9]{0,40}(\d{1,3}(?:\.\d{3})*,\d{2})/i)
    || valorApos(t, /VALOR\s+(?:TOTAL\s+)?(?:DO\s+SERVI[ÇC]O|DOS\s+SERVI[ÇC]OS|DA\s+NOTA|DA\s+NFS-?E)[^0-9]{0,40}(\d{1,3}(?:\.\d{3})*,\d{2})/i);
  const prestDoc = docs[0] || "", tomaDoc = docs.find((d) => d !== prestDoc) || "";
  const l = lado(prestDoc, tomaDoc, "1");
  return {
    modelo: "NFS-e", tipo: l.tipo, empresa: l.empresa, aviso: l.aviso || null,
    chave: null, chaveRegistro: numero && prestDoc ? `NFSE|${prestDoc}|${numero}` : "", numero, serie: null, emissao,
    parceiro: "", razao: "", documento: (l.tipo === "SAIDA" ? tomaDoc : prestDoc) || null, emitDoc: prestDoc, natureza: "PRESTAÇÃO DE SERVIÇO", cfops: [], valor: r2(valor),
    parcelas: [{ parcela: "1", vencimento: emissao, valor: r2(valor), semVencimento: true }],
    conferir: "PDF sem chave de acesso — confira todos os dados",
  };
}

/* ---------------- títulos ---------------- */
export const tipoTitulo = (tipo) => (tipo === "SAIDA" ? "RECEBER" : "PAGAR");
export function tituloPadrao(n) {
  if (n.modelo === "CT-e") return (n.tituloCte || `FRETE CT-e ${n.numero}`).slice(0, 190);   // v557
  const base = n.tipo === "SAIDA" ? `NF ${n.numero}` : n.modelo === "NFS-e" ? `SERVIÇO NFS-e ${n.numero}` : `COMPRA NF ${n.numero}`;
  return n.empresa === "NORT" ? `NORT - ${base}` : base;
}
const chaveParcela = (n, p) => `${n.chaveRegistro}|${p.parcela}`;

async function nomeDoDoc(doc) {
  if (!doc) return "";
  const f = await prisma.fornecedorCnpj.findUnique({ where: { cnpj: doc }, select: { razaoSocial: true, fornecedor: { select: { nome: true, nomeFantasia: true, razaoSocial: true } } } }).catch(() => null);
  if (f) return up(f.fornecedor?.nome || f.fornecedor?.nomeFantasia || f.razaoSocial || f.fornecedor?.razaoSocial);
  const fmt = doc.length === 14 ? doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : doc;
  const c = await prisma.cliente.findFirst({ where: { cnpj: { in: [doc, fmt] } }, select: { razaoSocial: true, nomeFantasia: true } }).catch(() => null);
  if (c) return up(c.nomeFantasia || c.razaoSocial);
  const t = await prisma.finTitulo.findFirst({ where: { documento: doc }, orderBy: { createdAt: "desc" }, select: { parceiro: true } }).catch(() => null);
  return up(t?.parceiro);
}

// conta já lançada por outro caminho (posição de títulos, manual…): mesmo tipo, valor e vencimento ±5 dias,
// com o mesmo CNPJ ou o número da NF no título — conta que já é de outra NF não conta
async function contaParecida(tipo, n, p) {
  if (!p.vencimento || !(p.valor > 0)) return null;
  const d = dataUTC(p.vencimento);
  const l = await prisma.finTitulo.findMany({
    where: { tipo, status: { not: "CANCELADO" }, valor: { gte: p.valor - 0.01, lte: p.valor + 0.01 }, vencimento: { gte: new Date(+d - 5 * DIA), lte: new Date(+d + 5 * DIA) } },
    select: { id: true, titulo: true, numeroDoc: true, documento: true, chaveImport: true, status: true, parceiro: true, vencimento: true },
  });
  const rxNum = n.numero ? new RegExp(`(^|[^0-9])0*${n.numero}([^0-9]|$)`) : null;
  return l.find((t) => {
    const ck = String(t.chaveImport || "");
    if (/^(NFE|NFSE)\|/.test(ck) && !ck.startsWith(n.chaveRegistro)) return false;
    return (n.documento && t.documento === n.documento) || (rxNum && (rxNum.test(t.titulo) || rxNum.test(String(t.numeroDoc || ""))));
  }) || null;
}

let contaVendaId;
async function rateioPadrao(tipoT, n) {
  // v557 — CT-e: frete compra (2111210) ou frete entrega (2111220)
  if (n.modelo === "CT-e") {
    const c = await prisma.finConta.findUnique({ where: { codigo: n.cte?.tipo === "ENTREGA" ? "2111220" : "2111210" }, select: { id: true } }).catch(() => null);
    if (c) return { rateio: [{ contaId: c.id, pct: 100 }], origem: n.cte?.tipo === "ENTREGA" ? "FRETE ENTREGA" : "FRETE COMPRA" };
  }
  // v826 — NF de serviço emitida: receita do serviço (silk, bordado, DTF, sublimação, facção, prensagem) pela descrição
  if (tipoT === "RECEBER" && n.modelo === "NFS-e" && n.empresa !== "NORT") {
    const { servicoDe } = await import("@/lib/servicosLista");
    const sv = servicoDe(null, `${n.servicoTexto || ""} ${n.natureza || ""}`);
    if (sv) { const c = await prisma.finConta.findUnique({ where: { codigo: sv.conta }, select: { id: true } }).catch(() => null); if (c) return { rateio: [{ contaId: c.id, pct: 100 }], origem: sv.contaNome }; }
  }
  const ant = n.documento ? await prisma.finTitulo.findMany({ where: { tipo: tipoT, documento: n.documento }, orderBy: { createdAt: "desc" }, take: 10, select: { rateio: true } }) : [];
  const r = ant.map((a) => a.rateio).find((x) => Array.isArray(x) && x.some((y) => y.contaId && y.pct > 0));
  if (r) return { rateio: r, origem: "ÚLTIMA CONTA DESTE PARCEIRO" };
  if (tipoT === "RECEBER" && n.empresa !== "NORT") {
    if (contaVendaId === undefined) contaVendaId = (await prisma.finConta.findUnique({ where: { codigo: "1111000" }, select: { id: true } }).catch(() => null))?.id || null;
    if (contaVendaId) return { rateio: [{ contaId: contaVendaId, pct: 100 }], origem: "VENDA DE UNIFORMES" };
  }
  return { rateio: [], origem: null };
}

/* ---------------- 1) análise (não grava) ---------------- */
// arquivos: [{ nome, xml }] ou [{ nome, b64 }] (PDF). abrirPdf vem de fora para facilitar os testes.
export async function analisar(arquivos, { abrirPdf, senhas = [] } = {}) {
  const notas = [], erros = [];
  const pdfs = [];
  for (const a of arquivos || []) {
    const nome = String(a.nome || "arquivo");
    try {
      if (a.xml != null) {
        const n = lerXmlFiscal(a.xml, nome);
        if (notas.some((x) => x.chaveRegistro === n.chaveRegistro)) { erros.push(`${nome}: repetido no envio.`); continue; }
        notas.push({ ...n, xml: String(a.xml), xmlNome: nome, hashXml: hashTexto(a.xml), fonte: "XML" });
      } else if (a.b64) {
        const r = abrirPdf ? await abrirPdf(Buffer.from(a.b64, "base64"), senhas) : { ok: false, erro: "leitor de PDF indisponível" };
        if (!r.ok) { erros.push(`${nome}: ${r.precisaSenha ? "PDF com senha (cadastre em Dados financeiros › Senhas de PDF)" : r.erro || "não abriu"}.`); continue; }
        pdfs.push({ ...lerPdfFiscal(r.texto, nome), pdf: a.b64, pdfNome: nome, hashPdf: hashB64(a.b64), fonte: "PDF" });
      } else erros.push(`${nome}: formato não aceito (só XML e PDF).`);
    } catch (e) { erros.push(`${nome}: ${e.message}`); }
  }
  // PDF que é a mesma nota de um XML do envio vira o PDF dessa nota
  for (const p of pdfs) {
    const par = notas.find((n) => (p.chave && n.chave === p.chave) || (!p.chave && p.chaveRegistro && n.chaveRegistro === p.chaveRegistro));
    if (par) { if (!par.pdf) Object.assign(par, { pdf: p.pdf, pdfNome: p.pdfNome, hashPdf: p.hashPdf, fonte: "XML+PDF" }); continue; }
    const dup = notas.find((n) => n.fonte === "PDF" && p.chaveRegistro && n.chaveRegistro === p.chaveRegistro);
    if (dup) { erros.push(`${p.pdfNome}: repetido no envio.`); continue; }
    notas.push(p);
  }
  // completa, compara com o que já existe e sugere a decisão
  const out = [];
  for (const n of notas) {
    const tipoT = tipoTitulo(n.tipo);
    if (!n.parceiro && n.documento) n.parceiro = await nomeDoDoc(n.documento);
    if (!n.razao) n.razao = n.parceiro;
    let existente = n.chaveRegistro ? await prisma.fiscalNota.findUnique({ where: { chaveRegistro: n.chaveRegistro }, select: { id: true, temXml: true, temPdf: true, parcelas: true, acao: true } }).catch(() => null) : null;
    // v548 — PDF (DANFE/NFS-e) de nota que já está no movimento fiscal (pelo XML) mas sem a chave lida no PDF:
    // casa pelo nº da nota + CNPJ/CPF do parceiro (ou do emitente) e o PDF só completa os anexos
    if (!existente && n.fonte === "PDF" && n.numero) {
      const docs = [...new Set([so(n.documento), so(n.emitDoc)].filter(Boolean))];
      const cand = await prisma.fiscalNota.findMany({ where: { numero: String(n.numero).replace(/^0+(?=\d)/, ""), ...(docs.length ? { documento: { in: docs } } : {}) }, select: { id: true, temXml: true, temPdf: true, parcelas: true, acao: true, chaveRegistro: true, emissao: true, valor: true } }).catch(() => []);
      const ok = cand.filter((c) => !n.valor || Math.abs(Number(c.valor) - Number(n.valor)) <= Math.max(1, Number(c.valor) * 0.01));
      if ((ok.length || cand.length) === 1) { existente = (ok[0] || cand[0]); n.chaveRegistro = existente.chaveRegistro; }
    }
    if (existente?.acao === ACAO_CONTAB) existente = null;   // v360 — veio só da contabilidade: segue como nota nova (substitui o aviso)
    const semConta = n.modelo === "CT-e" ? (n.freteTomadorProprio ? null : "frete pago por outro tomador") : motivoSemConta(n.natureza, n.cfops);
    // v557 — CT-e: NFs que o frete atende (as que já estão no sistema)
    if (n.modelo === "CT-e" && n.cte) {
      try { const { nfsDasChaves } = await import("@/lib/fretes"); n.freteNfs = await nfsDasChaves(n.cte.chavesNf); } catch (e) { console.log("fiscal/cte:", e.message); n.freteNfs = []; }
    }
    const parcelas = [];
    for (const p of n.parcelas) {
      const ck = chaveParcela(n, p);
      const ja = n.chaveRegistro ? await prisma.finTitulo.findFirst({ where: { chaveImport: ck, status: { not: "CANCELADO" } }, select: { id: true, titulo: true, status: true } }) : null;
      if (ja) { parcelas.push({ ...p, chaveImport: ck, situacao: "JA_LANCADA", tituloId: ja.id, tituloDesc: `${ja.titulo} (${ja.status === "PAGO" ? "paga" : "em aberto"})`, marcado: true }); continue; }
      const par = await contaParecida(tipoT, n, p);
      if (par) parcelas.push({ ...p, chaveImport: ck, situacao: "LIGAR", tituloId: par.id, tituloDesc: `${par.titulo} · ${par.parceiro} (${par.status === "PAGO" ? "paga" : "em aberto"})`, marcado: true });
      else parcelas.push({ ...p, chaveImport: ck, situacao: "NOVA", marcado: true });
    }
    // v387 — NF de pedido com entrada: parcelas descontam a entrada (o KM fatura a NF cheia)
    let entradaPedido = null;
    try { entradaPedido = await abaterEntradaNaNf(n, parcelas); } catch (e) { console.log("fiscal/entrada:", e.message); }
    if (entradaPedido?.aviso) n.conferir = [n.conferir, entradaPedido.aviso].filter(Boolean).join(" · ");
    const { rateio, origem } = await rateioPadrao(tipoT, n);
    // v1667 — nota já importada e LANÇADA cujas contas foram todas excluídas/canceladas: pode lançar de novo (o registro é refeito)
    let relancarId = null;
    if (existente && existente.acao === "LANCADA" && !semConta) {
      const ids = (Array.isArray(existente.parcelas) ? existente.parcelas : []).map((p) => Number(p.tituloId)).filter(Boolean);
      const vivas = ids.length ? await prisma.finTitulo.count({ where: { id: { in: ids }, status: { not: "CANCELADO" } } }) : 0;
      if (!vivas) { relancarId = existente.id; existente = null; n.conferir = [n.conferir, "já importada, mas as contas dela foram excluídas: lança de novo"].filter(Boolean).join(" · "); }
    }
    const completa = existente && ((n.pdf && !existente.temPdf) || (n.xml && !existente.temXml));
    const decisao = existente ? (completa ? "COMPLETAR" : "IGNORAR") : semConta ? "REGISTRAR" : "LANCAR";
    // v555 — NF de venda: pedidos em andamento que ela pode atender (o operador escolhe ou deixa para depois)
    let pedidosCandidatos = null;
    if (n.tipo === "SAIDA" && !existente && !semConta) {
      try {
        const { lerNfItens } = await import("@/lib/pedidos");
        const x = n.xml ? lerNfItens(n.xml) : null;
        const { candidatosParaNf } = await import("@/lib/faturamentoCasamento");
        pedidosCandidatos = await candidatosParaNf({ numero: n.numero, documento: n.documento, parceiro: n.razao || n.parceiro, valor: n.valor, emissao: n.emissao,
          pecas: x ? x.itens.reduce((a, i) => a + (Number(i.qtd) || 0), 0) : null, oc: x ? x.oc : [] });
      } catch (e) { console.log("fiscal/candidatos:", e.message); }
    }
    out.push({ pedidosCandidatos,
      ...n, tipoTitulo: tipoT, titulo: tituloPadrao(n), parcelas, rateio, rateioOrigem: origem, motivoSemConta: semConta, entradaPedido,
      existenteId: existente?.id || null, relancarId, existenteFalta: completa ? (n.pdf && !existente.temPdf ? "PDF" : "XML") : null, decisao,
    });
  }
  return { notas: out, erros };
}

/* ---------------- 2) gravação ---------------- */
async function anexar(tituloId, arquivos, quem) {
  let n = 0;
  for (const a of arquivos) {
    if (!a || !a.conteudo) continue;
    const ja = await prisma.finTituloAnexo.findFirst({ where: { tituloId, hash: a.hash }, select: { id: true } });
    if (ja) continue;
    await prisma.finTituloAnexo.create({ data: { tituloId, nome: a.nome, mime: a.mime, tamanho: Buffer.from(a.conteudo, "base64").length, conteudo: a.conteudo, hash: a.hash, criadoPorNome: quem } });
    n++;
  }
  return n;
}
const arquivosDa = (n) => [
  n.xml ? { nome: n.xmlNome || `NF ${n.numero}.xml`, mime: "application/xml", conteudo: Buffer.from(String(n.xml), "utf8").toString("base64"), hash: n.hashXml || hashTexto(n.xml) } : null,
  n.pdf ? { nome: n.pdfNome || `NF ${n.numero}.pdf`, mime: "application/pdf", conteudo: n.pdf, hash: n.hashPdf || hashB64(n.pdf) } : null,
].filter(Boolean);

// v163 — nota paga/recebida à vista: as contas novas já nascem baixadas (data e forma informadas na importação)
export const FORMAS_VISTA = ["PIX", "BOLETO", "DEBITO_AUTOMATICO", "TED", "CARTAO", "DINHEIRO", "CHEQUE"];

function validarNota(n) {
  const nome = `${n.modelo || "NF"} ${n.numero || "?"}`;
  if (!["ENTRADA", "SAIDA"].includes(n.tipo)) return `${nome}: escolha entrada ou saída.`;
  if (!String(n.numero || "").trim()) return `${nome}: informe o número da nota.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(n.emissao || ""))) return `${nome}: informe a data de emissão.`;
  if (!(r2(n.valor) > 0)) return `${nome}: informe o valor da nota.`;
  if (n.decisao === "LANCAR") {
    if (!up(n.parceiro)) return `${nome}: informe o ${n.tipo === "SAIDA" ? "cliente" : "fornecedor"}.`;
    const marc = (n.parcelas || []).filter((p) => p.marcado);
    if (!marc.length) return `${nome}: marque ao menos uma parcela (ou escolha "Só registrar").`;
    for (const p of marc) {
      if (p.situacao !== "NOVA") continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.vencimento || ""))) return `${nome}: parcela ${p.parcela} sem vencimento.`;
      if (!(r2(p.valor) > 0)) return `${nome}: parcela ${p.parcela} sem valor.`;
    }
    if (marc.some((p) => p.situacao === "NOVA")) { const rt = validarRateio(n.rateio); if (rt.erro) return `${nome}: ${rt.erro}`; }
    if (n.pagoVista) {
      if (!FORMAS_VISTA.includes(n.formaPgto)) return `${nome}: escolha a forma de pagamento da nota paga à vista.`;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(n.dataPgto || ""))) return `${nome}: informe a data do pagamento à vista.`;
    }
  }
  return null;
}

// notas: as notas da análise, revisadas na tela. Retorna o resumo por nota.
export async function gravar(notas, u) {
  const quem = nomeU(u);
  const res = [];
  const paraOc = [];   // v494 — notas subidas pela OC
  for (const n0 of notas || []) {
    const n = { ...n0, parceiro: up(n0.parceiro), documento: so(n0.documento) || null, numero: String(n0.numero || "").trim().replace(/^0+(?=\d)/, ""), valor: r2(n0.valor) };
    if (n.decisao === "IGNORAR") {
      // v1676 — nota já no movimento fiscal subida pela OC: liga à OC mesmo assim (antes ficava solta e parecia excluída)
      if (n0.ocId && n.chaveRegistro) paraOc.push({ ocId: Number(n0.ocId), chaveRegistro: n.chaveRegistro });
      res.push({ numero: n.numero, situacao: "IGNORADA", ...(n0.ocId ? { ligadaOc: true } : {}) }); continue;
    }
    // PDF de NFS-e: a chave do registro sai dos dados conferidos na tela (prestador + número)
    if (!n.chaveRegistro || (n.fonte === "PDF" && n.modelo === "NFS-e" && n.decisao !== "COMPLETAR")) {   // v548 — completar: mantém a chave da nota já registrada
      const prest = so(n.tipo === "SAIDA" ? n.emitDoc : n.documento);
      n.chaveRegistro = n.chave ? `NFE|${n.chave}` : prest && n.numero ? `NFSE|${prest}|${n.numero}` : `ARQ|${n.hashPdf || n.hashXml}`;
    }
    if (n0.ocId) paraOc.push({ ocId: Number(n0.ocId), chaveRegistro: n.chaveRegistro });
    const tipoT = tipoTitulo(n.tipo);
    const arqs = arquivosDa(n);

    if (n.decisao === "COMPLETAR") {
      const ex = await prisma.fiscalNota.findUnique({ where: { chaveRegistro: n.chaveRegistro } });
      if (!ex) { res.push({ numero: n.numero, situacao: "ERRO", motivo: "registro não encontrado" }); continue; }
      const data = {};
      if (n.pdf && !ex.temPdf) Object.assign(data, { pdf: n.pdf, pdfNome: n.pdfNome, hashPdf: n.hashPdf, temPdf: true });
      if (n.xml && !ex.temXml) Object.assign(data, { xml: n.xml, xmlNome: n.xmlNome, hashXml: n.hashXml, temXml: true });
      await prisma.fiscalNota.update({ where: { id: ex.id }, data });
      if (n.modelo === "CT-e" && n.cte && n.xml) { try { const { gravarFrete } = await import("@/lib/fretes"); await gravarFrete(ex.id, n, { completar: true }); } catch (e) { console.log("fiscal/frete:", e.message); } }   // v557 — XML completa os dados do frete
      let an = 0;
      for (const p of Array.isArray(ex.parcelas) ? ex.parcelas : []) if (p.tituloId) an += await anexar(p.tituloId, arqs, quem).catch(() => 0);
      res.push({ numero: n.numero, situacao: "COMPLETADA", anexos: an, ...(ex.estoqueStatus === "PENDENTE" ? { estoque: { id: ex.id } } : {}) });
      continue;
    }

    const erro = validarNota(n);
    if (erro) { res.push({ numero: n.numero, situacao: "ERRO", motivo: erro }); continue; }
    // v360 — havia só o aviso da importação da contabilidade: dá lugar ao lançamento de verdade
    await prisma.fiscalNota.deleteMany({ where: { chaveRegistro: n.chaveRegistro, acao: ACAO_CONTAB } }).catch(() => null);

    // v1667 — relançar nota cujas contas foram excluídas: o registro antigo sai e o novo herda a OC e o estoque
    let herda = null;
    if (n0.relancarId && n.decisao !== "IGNORAR") {
      const old = await prisma.fiscalNota.findFirst({ where: { id: Number(n0.relancarId), chaveRegistro: n.chaveRegistro }, select: { id: true, ocId: true, estoqueStatus: true, estoqueEm: true, estoquePorNome: true, parcelas: true } });
      const ids = old ? (Array.isArray(old.parcelas) ? old.parcelas : []).map((p) => Number(p.tituloId)).filter(Boolean) : [];
      if (old && !(ids.length && await prisma.finTitulo.count({ where: { id: { in: ids }, status: { not: "CANCELADO" } } }))) {
        herda = { ocId: old.ocId, estoqueStatus: old.estoqueStatus, estoqueEm: old.estoqueEm, estoquePorNome: old.estoquePorNome };
        await prisma.fiscalNota.delete({ where: { id: old.id } });
      }
    }
    let reg;
    try {
      reg = await prisma.fiscalNota.create({
        data: {
          tipo: n.tipo, empresa: n.empresa || "MERIDIAN", modelo: n.modelo || "NF-e", chave: n.chave || null, chaveRegistro: n.chaveRegistro,
          numero: n.numero, serie: n.serie || null, emissao: dataUTC(n.emissao), competencia: mesDe(n.emissao),
          parceiro: n.parceiro || "SEM NOME", documento: n.documento, natureza: n.natureza || null, valor: n.valor,
          acao: n.decisao === "LANCAR" ? "LANCADA" : "REGISTRADA", motivo: n.decisao === "LANCAR" ? null : n.motivoSemConta || "SÓ REGISTRO",
          xml: n.xml || null, xmlNome: n.xml ? n.xmlNome : null, hashXml: n.xml ? n.hashXml : null, temXml: !!n.xml,
          pdf: n.pdf || null, pdfNome: n.pdf ? n.pdfNome : null, hashPdf: n.pdf ? n.hashPdf : null, temPdf: !!n.pdf,
          parcelas: [], criadoPorId: u.id, criadoPorNome: quem,
        },
      });
    } catch (e) {
      if (String(e.code) === "P2002") {
        // v619 — já importada mas ainda sem entrada no estoque: abre a parametrização de novo
        const ex = await prisma.fiscalNota.findUnique({ where: { chaveRegistro: n.chaveRegistro }, select: { id: true, estoqueStatus: true } }).catch(() => null);
        res.push({ numero: n.numero, situacao: "JA_IMPORTADA", ...(ex?.estoqueStatus === "PENDENTE" ? { estoque: { id: ex.id } } : {}) });
        continue;
      }
      throw e;
    }
    if (herda) {   // v1667
      await prisma.fiscalNota.update({ where: { id: reg.id }, data: { ...(herda.ocId ? { ocId: herda.ocId } : {}), ...(herda.estoqueStatus === "LANCADO" ? { estoqueStatus: "LANCADO", estoqueEm: herda.estoqueEm, estoquePorNome: herda.estoquePorNome } : {}) } }).catch(() => null);
      reg = await prisma.fiscalNota.findUnique({ where: { id: reg.id } });
    }
    // v619 — NF de compra com XML: fica pendente de parametrização / entrada no estoque
    try { const { precisaEstoque } = await import("@/lib/nfEstoque"); if (reg.estoqueStatus !== "LANCADO") { if (precisaEstoque(n)) await prisma.fiscalNota.update({ where: { id: reg.id }, data: { estoqueStatus: "PENDENTE" } }); reg.estoqueStatus = precisaEstoque(n) ? "PENDENTE" : null; } } catch (e) { console.log("fiscal/estoque:", e.message); }

    const parc = [];
    const r = { numero: n.numero, parceiro: n.parceiro, tipo: n.tipo, situacao: n.decisao === "LANCAR" ? "LANCADA" : "REGISTRADA", criadas: 0, ligadas: 0, valor: 0,
      ...(reg.estoqueStatus === "PENDENTE" ? { estoque: { id: reg.id } } : {}) };
    if (n.decisao === "LANCAR") {
      const marc = n.parcelas.filter((p) => p.marcado);
      const rt = validarRateio(n.rateio);
      const titulo0 = up(n.titulo) || tituloPadrao(n);
      for (const p of marc) {
        if (p.situacao !== "NOVA" && p.tituloId) {
          const t = await prisma.finTitulo.findUnique({ where: { id: Number(p.tituloId) }, select: { id: true, numeroDoc: true, chaveImport: true } });
          if (t) {
            await anexar(t.id, arqs, quem);
            // v1225 — conta que já existia (ex.: do pedido) passa a carregar o nº da NF e a parcela: remessa e retorno do banco acham a conta
            if (n.tipo === "SAIDA" && n.numero) await prisma.finTitulo.update({ where: { id: t.id }, data: {
              ...(!t.numeroDoc ? { numeroDoc: `${String(n.numero).replace(/^0+(?=\d)/, "")}-${p.parcela}/${n.parcelas.length}` } : {}),
              ...(!t.chaveImport && n.chaveRegistro ? { chaveImport: chaveParcela(n, p) } : {}) } }).catch(() => null);
            parc.push({ parcela: p.parcela, vencimento: p.vencimento, valor: r2(p.valor), tituloId: t.id, situacao: p.situacao === "LIGAR" ? "LIGADA" : "JA_LANCADA" });
            r.ligadas++;
            continue;
          }
        }
        // libera a chave de uma conta antiga cancelada
        const ck = chaveParcela(n, p);
        const velha = await prisma.finTitulo.findFirst({ where: { chaveImport: ck }, select: { id: true, status: true } });
        if (velha?.status === "CANCELADO") await prisma.finTitulo.update({ where: { id: velha.id }, data: { chaveImport: `${ck}|CANCELADA|${velha.id}`.slice(0, 190) } });
        else if (velha) { parc.push({ parcela: p.parcela, vencimento: p.vencimento, valor: r2(p.valor), tituloId: velha.id, situacao: "JA_LANCADA" }); await anexar(velha.id, arqs, quem); r.ligadas++; continue; }
        const multi = n.parcelas.length > 1;
        const t = await prisma.finTitulo.create({
          data: {
            tipo: tipoT, titulo: (multi ? `${titulo0} (${p.parcela}/${n.parcelas.length})` : titulo0).slice(0, 190), parceiro: n.parceiro, documento: n.documento,
            numeroDoc: `${n.modelo} ${n.numero}${multi ? ` · PARC ${p.parcela}` : ""}`, valor: r2(p.valor), vencimento: dataUTC(p.vencimento), competencia: mesDe(p.vencimento),
            previsao: false, rateio: rt.rateio, forma: "NF_XML", formaPagamento: n.pagoVista ? n.formaPgto : p.semVencimento ? null : "BOLETO", chaveImport: ck,
            ...(n.pagoVista ? { status: "PAGO", dataPagamento: dataUTC(n.dataPgto), valorPago: r2(p.valor), valorConfirmado: true } : {}),
            observacao: `MOVIMENTO FISCAL · NF DE ${n.tipo === "SAIDA" ? "SAÍDA" : "ENTRADA"} ${n.numero} · EMISSÃO ${n.emissao.split("-").reverse().join("/")}${n.entradaPedido?.abate > 0 ? ` · ${n.entradaPedido.aviso}` : ""}`,
            ...(n.entradaPedido?.critica ? { critica: n.entradaPedido.critica.slice(0, 500) } : {}),
            criadoPorId: u.id, criadoPorNome: quem,
          },
        });
        await anexar(t.id, arqs, quem);
        parc.push({ parcela: p.parcela, vencimento: p.vencimento, valor: r2(p.valor), tituloId: t.id, situacao: "CRIADA", ...(n.pagoVista ? { baixada: true } : {}) });
        r.criadas++; r.valor = r2(r.valor + r2(p.valor));
        if (n.pagoVista) r.baixadas = (r.baixadas || 0) + 1;
      }
    }
    await prisma.fiscalNota.update({ where: { id: reg.id }, data: { parcelas: parc } });
    { const obs = String(n0.obsNf || "").trim().slice(0, 1000);   // v874 — observação da NF: na nota e nas contas dela
      if (obs) { await prisma.fiscalNota.update({ where: { id: reg.id }, data: { obsNf: obs } }); const ids = parc.map((p) => p.tituloId).filter(Boolean); if (ids.length) await prisma.finTitulo.updateMany({ where: { id: { in: ids } }, data: { obsNf: obs } }); } }
    // v557 — CT-e: dados logísticos do frete (Análise da logística › Frete compra / Frete entrega)
    if (n.modelo === "CT-e" && n.cte) { try { const { gravarFrete } = await import("@/lib/fretes"); const f = await gravarFrete(reg.id, n); r.frete = f?.tipo || null; } catch (e) { console.log("fiscal/frete:", e.message); r.freteErro = e.message; } }
    // v555 — casamento escolhido na conferência: a NF atende este pedido (confere as peças com a expedição)
    if (n.tipo === "SAIDA" && n0.pedidoCasar) {
      try { const { casarNf } = await import("@/lib/faturamentoCasamento"); const c = await casarNf({ pedidoNumero: n0.pedidoCasar, fiscalNotaId: reg.id, quem }); r.casamento = c.error ? { pedido: n0.pedidoCasar, erro: c.error } : { pedido: c.pedido, completo: c.completo, aviso: c.aviso }; }
      catch (e) { r.casamento = { pedido: n0.pedidoCasar, erro: e.message }; }
    }
    // v392 — NF de saída subida com contas: fatura o pedido na hora (v555: não quando o operador casou ou escolheu "não casar agora")
    else if (n.tipo === "SAIDA" && n.decisao === "LANCAR" && !n0.naoCasar && (r.criadas > 0 || r.ligadas > 0)) { try { const f = await faturarPeloUpload(n); if (f) r.pedido = f; } catch (e) { console.log("fiscal/pedido:", e.message); } }
    if (n.decisao === "LANCAR" && r.criadas > 0 && n.entradaPedido?.abate > 0) { try { await registrarAbatimento(n.entradaPedido, n.numero); r.entradaAbatida = n.entradaPedido.abate; } catch (e) { console.log("fiscal/abatimento:", e.message); } }

    // entrada de NF-e: cadastra/completa o fornecedor pelo emitente
    if (n.tipo === "ENTRADA" && n.xml && n.modelo === "NF-e" && !empresaDoDoc(n.emitDoc)) {
      try {
        const { parseXmlNfe } = await import("@/lib/nf");
        const { fornecedorDoEmitente } = await import("@/lib/nfEntrada");
        await fornecedorDoEmitente(parseXmlNfe(n.xml));
      } catch {}
    }
    // saída: alimenta a base de NFs de saída (ranking de faturamento, recebimentos)
    if (n.tipo === "SAIDA") {
      const dados = {
        competencia: mesDe(n.emissao), numero: n.numero, serie: n.serie || null, emissao: dataUTC(n.emissao), valor: n.valor,
        destNome: n.parceiro || "SEM DESTINATÁRIO", destCnpj: n.documento ? (n.documento.length === 14 ? n.documento.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : n.documento.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")) : null,
        natureza: n.natureza || null,
      };
      const chave = (n.chave || n.chaveRegistro).slice(0, 60);
      await prisma.finNfSaida.upsert({ where: { chave }, create: { chave, ...dados }, update: dados }).catch(() => null);
    }
    res.push(r);
  }
  // v494 — liga as notas subidas pela OC (também as que já estavam importadas)
  for (const x of paraOc) {
    try { const reg = await prisma.fiscalNota.findUnique({ where: { chaveRegistro: x.chaveRegistro }, select: { id: true } }); if (reg) { const { ligarNfOc } = await import("@/lib/ocNf"); await ligarNfOc(x.ocId, reg.id); } } catch (e) { console.log("fiscal→oc:", e.message); }
  }
  // v373 — NF de saída lançada: o pedido correspondente sai de "em andamento" (total) ou fica só com o saldo (parcial)
  if (res.some((r) => r.tipo === "SAIDA" && ["LANCADA", "REGISTRADA"].includes(r.situacao))) {
    try { const { faturarPelasNfsItens } = await import("@/lib/pedidos"); await faturarPelasNfsItens(); } catch (e) { console.log("fiscal→pedidos:", e.message); }
    try { const { fluxoFaturamento } = await import("@/lib/faturamentoFluxo"); await fluxoFaturamento(); } catch (e) { console.log("fiscal→fluxo:", e.message); }   // v450
  }
  return res;
}

/* ---------------- v360 — NF de saída que só chegou pelo ZIP da contabilidade ---------------- */
export const ACAO_CONTAB = "CONTABILIDADE";
export const CRITICA_CONTAB = "NF subida por importação na contabilidade, verificar contas";
export const ORIGEM_CONTAB = "IMPORTAÇÃO CONTABILIDADE";
const chaveNum = (s) => String(s || "").trim().split(/[-\/ ]/)[0].replace(/^0+(?=\d)/, "");

// v363 — garante no movimento fiscal as NFs dos ZIPs/XMLs de saída já enviados na contabilidade (cada arquivo só uma vez)
export async function sincronizarSaidasContab() {
  const K = "FISCAL|SYNC_CONTAB";
  const cfg = await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null);
  let feitos = []; try { feitos = JSON.parse(cfg?.valor || "[]"); } catch {}
  const docs = await prisma.finContabDoc.findMany({ where: { categoria: { in: ["SAIDAS", "SAIDA_XML"] }, id: { notIn: feitos.length ? feitos : [0] } }, select: { id: true, competencia: true, formato: true, conteudo: true, nomeOriginal: true } });
  if (!docs.length) return 0;
  const { unzipSync } = await import("fflate");
  const { processarZipSaidas, chaveCancelada } = await import("@/lib/finNfSaida");
  let n = 0;
  for (const d of docs) {
    const buf = Buffer.from(d.conteudo, "base64");
    if (d.formato === "ZIP") { const r = await processarZipSaidas(d.competencia, buf, d.id, unzipSync); n += (r.semMovimento || 0) + (r.soRegistro || 0); }
    else { const t = buf.toString("utf8"); if (!chaveCancelada(t) && await registrarDaContabilidade(t, d.nomeOriginal || "nota.xml")) n++; }
    feitos.push(d.id);
  }
  await prisma.finConfig.upsert({ where: { chave: K }, create: { chave: K, valor: JSON.stringify(feitos) }, update: { valor: JSON.stringify(feitos) } });
  return n;
}
// v365 — contas a receber já lançadas por fora do movimento fiscal (pela chave da NF ou pelo nº da NF do mesmo cliente)
async function contasJaLancadas(n) {
  const doc = so(n.documento);
  const ts = await prisma.finTitulo.findMany({
    where: { tipo: "RECEBER", status: { not: "CANCELADO" }, OR: [
      ...(n.chave ? [{ chaveImport: { startsWith: `NFE|${n.chave}` } }] : []),
      ...(n.numero ? [{ numeroDoc: { startsWith: String(n.numero) }, ...(doc ? { documento: doc } : {}) }, ...(doc ? [{ documento: doc, titulo: { contains: `NF ${n.numero}` } }] : [])] : []),
    ] },
    select: { id: true, vencimento: true, valor: true, numeroDoc: true },
  }).catch(() => []);
  return ts.filter((t) => !t.numeroDoc || chaveNum(t.numeroDoc) === String(n.numero))
    .map((t, i) => ({ parcela: String(i + 1), vencimento: new Date(t.vencimento).toISOString().slice(0, 10), valor: r2(t.valor), tituloId: t.id, situacao: "LIGADA" }));
}
// v365 — notas com crítica da contabilidade cujas contas foram lançadas depois por fora: ligam e saem da crítica
async function revisarCriticasContab() {
  const l = await prisma.fiscalNota.findMany({ where: { acao: ACAO_CONTAB }, select: { id: true, chave: true, numero: true, documento: true } });
  for (const n of l) {
    const lig = await contasJaLancadas(n);
    if (lig.length) await prisma.fiscalNota.update({ where: { id: n.id }, data: { acao: "LANCADA", motivo: null, parcelas: lig } });
  }
}
// cria o registro (sem contas) quando a nota ainda não está no movimento fiscal; devolve "CRITICA", "REGISTRO" ou null.
// Só nota que gera recebível ganha a crítica; cancelada, remessa e afins só ficam registradas (não têm conta).
export async function registrarDaContabilidade(xmlTexto, nomeXml, pdf = null, { cancelada = false } = {}) {
  let n; try { n = lerXmlFiscal(xmlTexto, nomeXml); } catch { return null; }
  if (!n?.chaveRegistro || n.tipo !== "SAIDA") return null;
  const ja = await prisma.fiscalNota.findFirst({ where: { OR: [{ chaveRegistro: n.chaveRegistro }, ...(n.chave ? [{ chave: n.chave }] : [])] }, select: { id: true } });
  if (ja) return null;
  const semConta = cancelada ? "NF CANCELADA" : motivoSemConta(n.natureza, n.cfops);
  // v365 — contas a receber já lançadas por fora do movimento fiscal (pela chave da NF ou pelo nº da NF do mesmo cliente): liga, sem crítica
  const ligadas = semConta ? [] : await contasJaLancadas(n);
  try {
    await prisma.fiscalNota.create({ data: {
      tipo: "SAIDA", empresa: n.empresa || "MERIDIAN", modelo: n.modelo || "NF-e", chave: n.chave || null, chaveRegistro: n.chaveRegistro,
      numero: n.numero, serie: n.serie || null, emissao: n.emissao ? dataUTC(n.emissao) : null, competencia: mesDe(n.emissao),
      parceiro: n.parceiro || "SEM NOME", documento: n.documento, natureza: n.natureza || null, valor: n.valor,
      acao: semConta ? "REGISTRADA" : ligadas.length ? "LANCADA" : ACAO_CONTAB, motivo: semConta || (ligadas.length ? null : CRITICA_CONTAB),
      xml: xmlTexto, xmlNome: nomeXml, hashXml: hashTexto(xmlTexto), temXml: true,
      ...(pdf ? { pdf: pdf.b64, pdfNome: pdf.nome, hashPdf: hashB64(pdf.b64), temPdf: true } : {}),
      parcelas: ligadas, criadoPorNome: ORIGEM_CONTAB,
    } });
    return semConta || ligadas.length ? "REGISTRO" : "CRITICA";
  } catch (e) { if (String(e.code) === "P2002") return null; throw e; }
}

/* ---------------- v365 — ações sobre nota com crítica ---------------- */
// Lançar contas: refaz a importação normal com o XML guardado (parcelas do XML, rateio padrão) e grava como LANÇADA.
export async function lancarCritica(id, u) {
  const n0 = await prisma.fiscalNota.findUnique({ where: { id: Number(id) } });
  if (!n0) return { error: "Nota não encontrada." };
  if (!n0.xml) return { error: "Esta nota não tem XML guardado — importe o XML pelo movimento fiscal." };
  const temContas = Array.isArray(n0.parcelas) && n0.parcelas.length;
  if (n0.acao !== ACAO_CONTAB && !(n0.acao === "LANCADA" && !temContas)) return { error: "Esta nota não está com crítica." };
  if (n0.acao !== ACAO_CONTAB) await prisma.fiscalNota.update({ where: { id: n0.id }, data: { acao: ACAO_CONTAB } });   // sem contas: pode ser substituída
  const { notas, erros } = await analisar([{ nome: n0.xmlNome || `NF ${n0.numero}.xml`, xml: n0.xml }]);
  const n = notas[0];
  if (!n) return { error: erros[0] || "Não consegui ler o XML." };
  if (n0.pdf) Object.assign(n, { pdf: n0.pdf, pdfNome: n0.pdfNome, hashPdf: n0.hashPdf });
  n.decisao = "LANCAR";
  n.parcelas = n.parcelas.map((p) => ({ ...p, marcado: true }));
  const rt = validarRateio(n.rateio);
  if (rt.erro) return { error: `Sem conta contábil padrão para este cliente (${rt.erro}). Lance pela importação do movimento fiscal escolhendo a conta.` };
  const [r] = await gravar([n], u);
  if (!r || r.situacao === "ERRO") return { error: r?.motivo || "Erro ao lançar." };
  const novo = await prisma.fiscalNota.findUnique({ where: { chaveRegistro: n.chaveRegistro }, select: { id: true, parcelas: true } });
  if (n0.criadoPorNome === ORIGEM_CONTAB && novo) await prisma.fiscalNota.update({ where: { id: novo.id }, data: { criadoPorNome: ORIGEM_CONTAB } });   // mantém a origem
  const vencs = (Array.isArray(novo?.parcelas) ? novo.parcelas : []).map((p) => p.vencimento).filter(Boolean).sort();
  return { ok: true, numero: n.numero, criadas: r.criadas || 0, ligadas: r.ligadas || 0, de: vencs[0] || n.emissao, ate: vencs[vencs.length - 1] || n.emissao, busca: n.parceiro };
}
// Vistar: tira a crítica sem lançar contas (fica só registrada, com quem vistou e quando).
export async function vistarCritica(id, u) {
  const n0 = await prisma.fiscalNota.findUnique({ where: { id: Number(id) }, select: { id: true, acao: true, parcelas: true } });
  if (!n0) return { error: "Nota não encontrada." };
  const hoje = new Date().toISOString().slice(0, 10).split("-").reverse().join("/");
  await prisma.fiscalNota.update({ where: { id: n0.id }, data: { acao: "REGISTRADA", motivo: `VISTADA SEM CONTA POR ${nomeU(u)} EM ${hoje}` } });
  return { ok: true };
}

/* ---------------- 3) lista e exclusão ---------------- */
export async function listar({ de, ate, tipo, busca, km = false }) {
  await sincronizarSaidasContab().catch((e) => console.log("fiscal/sync contabilidade:", e.message));   // v363
  await revisarCriticasContab().catch((e) => console.log("fiscal/revisar críticas:", e.message));   // v365
  const where = {};
  if (de || ate) where.emissao = { ...(de ? { gte: dataUTC(de) } : {}), ...(ate ? { lte: dataUTC(ate) } : {}) };
  if (tipo === "ENTRADA" || tipo === "SAIDA") where.tipo = tipo;
  const b = sem(busca);
  const l = await prisma.fiscalNota.findMany({
    where, orderBy: [{ emissao: "desc" }, { id: "desc" }], take: 2000,
    select: { id: true, tipo: true, empresa: true, modelo: true, chave: true, numero: true, serie: true, emissao: true, parceiro: true, documento: true, natureza: true,
      valor: true, acao: true, motivo: true, temXml: true, temPdf: true, parcelas: true, criadoPorNome: true, createdAt: true, pedidoNumero: true, estoqueStatus: true, obsNf: true, etqDispensa: true, chaveRegistro: true },
  });
  // v1264 — notas de saída emitidas pelo ERP: id da emissão para cancelar / CC-e direto do movimento fiscal
  const erpDe = new Map();
  try {
    const sai = l.filter((n) => n.tipo === "SAIDA");
    // v1634 — todas as notas com chave (a entrada de devolução emitida pela Meridian também é do ERP) + CC-e registradas
    const chaves = l.map((n) => n.chave).filter((c) => /^\d{44}$/.test(String(c || "")));
    const ems = chaves.length ? await prisma.nfeEmissao.findMany({ where: { chave: { in: chaves } }, select: { id: true, chave: true, status: true, ambiente: true, numero: true } }) : [];
    const evs = ems.length ? await prisma.nfeEvento.findMany({ where: { emissaoId: { in: ems.map((e) => e.id) }, tipo: "CCE", status: "REGISTRADO" }, select: { id: true, emissaoId: true, nSeq: true }, orderBy: { nSeq: "asc" } }).catch(() => []) : [];
    for (const e of ems) erpDe.set(e.chave, { tipo: "NF-e", id: e.id, status: e.status, ambiente: e.ambiente, cces: evs.filter((x) => x.emissaoId === e.id).map((x) => ({ id: x.id, nSeq: x.nSeq })) });
    const nfs = sai.filter((n) => n.modelo === "NFS-e" && /^NFSE\|/.test(String(n.chaveRegistro || "")));
    if (nfs.length) {
      const es = await prisma.nfseEmissao.findMany({ where: { ambiente: "PRODUCAO", numero: { in: [...new Set(nfs.map((n) => String(n.numero)))] }, chaveAcesso: { not: null } }, select: { id: true, numero: true, chaveAcesso: true, status: true, ambiente: true } });
      for (const e of es) erpDe.set(`NFSE|${String(e.chaveAcesso).slice(9, 23)}|${String(e.numero).replace(/^0+(?=\d)/, "")}`, { tipo: "NFS-e", id: e.id, status: e.status, ambiente: e.ambiente });
    }
  } catch (e) { console.log("fiscal/erp:", e.message); }
  // v1289 — motivo do cancelamento (coluna Obs.): gravado no motivo ("NF CANCELADA · …") ou, nas canceladas antes, lido do evento/emissão do ERP
  const motCanc = new Map();
  try {
    const canc = l.filter((n) => String(n.motivo || "").includes("CANCELADA") && !String(n.motivo).includes(" · "));
    const ch = canc.map((n) => n.chave).filter(Boolean);
    if (ch.length) for (const e of await prisma.nfeEvento.findMany({ where: { tipo: "CANCELAMENTO", status: "REGISTRADO", chave: { in: ch } }, select: { chave: true, texto: true } })) motCanc.set(e.chave, e.texto);
    for (const n of canc.filter((n) => n.modelo === "NFS-e")) {
      const e = await prisma.nfseEmissao.findFirst({ where: { ambiente: "PRODUCAO", status: "CANCELADA", numero: String(n.numero).replace(/^0+(?=\d)/, "") }, select: { dados: true } }).catch(() => null);
      const c = e?.dados?.cancelamento; if (c?.xMotivo) motCanc.set(n.chaveRegistro, c.xMotivo);
    }
  } catch (e) { console.log("fiscal/motivo cancelamento:", e.message); }
  // v555 — pedido atendido por cada NF de saída (casamento manual ou pelas regras automáticas)
  const pedDaNf = new Map();
  if (l.some((n) => n.tipo === "SAIDA")) {
    const semZ = (x) => String(x || "").trim().replace(/^0+(?=\d)/, "");
    for (const p of await prisma.pedidoVenda.findMany({ where: { OR: [{ NOT: { nfsFaturadas: { equals: null } } }, { nfNumero: { not: null } }] }, select: { numero: true, nfNumero: true, nfsFaturadas: true, status: true } }).catch(() => [])) {
      for (const x of Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []) pedDaNf.set(semZ(x.numero), { numero: p.numero, status: p.status });
      for (const x of String(p.nfNumero || "").split(/[,\s]+/).filter(Boolean)) if (!pedDaNf.has(semZ(x))) pedDaNf.set(semZ(x), { numero: p.numero, status: p.status });
    }
  }
  // v624 — NF de compra sem etiquetas de volume emitidas: crítica até emitir
  const comEstoque = l.filter((n) => n.estoqueStatus).map((n) => n.id);
  const comEtq = new Set(comEstoque.length ? (await prisma.estoqueVolume.groupBy({ by: ["fiscalNotaId"], where: { fiscalNotaId: { in: comEstoque } }, _count: { _all: true } }).catch(() => [])).map((x) => x.fiscalNotaId) : []);
  for (const n of l) if (n.estoqueStatus) n.semEtiquetas = !comEtq.has(n.id) && !n.etqDispensa;   // v876 — dispensada não critica
  const ids = [...new Set(l.flatMap((n) => (Array.isArray(n.parcelas) ? n.parcelas : []).map((p) => p.tituloId)).filter(Boolean))];
  const ts = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } }, select: { id: true, status: true, vencimento: true, valor: true, valorPago: true, nossoNumero: true } }) : [];
  const porId = Object.fromEntries(ts.map((t) => [t.id, t]));
  // v408 — NFs emitidas no KM sem XML/PDF no sistema (só no Movimento fiscal)
  let doKm = [];
  if (km && tipo !== "ENTRADA") { try { doKm = await (await import("@/lib/kmNfs")).pendentesMovimento({ de, ate, busca }); } catch (e) { console.log("fiscal/km:", e.message); } }
  // v1751 — histórico de notas do KM (tabela à parte, só consulta)
  if (km) { try { doKm = [...doKm, ...(await (await import("@/lib/nfHistorico")).historicoMovimento({ de, ate, tipo })).filter((n) => !b || sem(`${n.numero} ${n.parceiro} ${n.documento || ""} ${n.natureza || ""} ${n.chave}`).includes(b) || n.valor.toFixed(2).includes(b.replace(",", ".")))]; } catch (e) { console.log("fiscal/histórico:", e.message); } }
  const out = l
    .map((n) => ({
      ...n, valor: Number(n.valor), emissao: n.emissao ? new Date(n.emissao).toISOString().slice(0, 10) : null,
      // v1259 — sem PDF guardado, o ERP gera do XML: DANFE (NF-e) e DANFSe (NFS-e de saída, padrão nacional)
      temPdf: n.temPdf || (n.temXml && (n.modelo === "NF-e" || (n.modelo === "NFS-e" && n.tipo === "SAIDA"))),
      erp: erpDe.get(n.chave) || (n.tipo === "SAIDA" ? erpDe.get(n.chaveRegistro) : null) || null,   // v1634 — entrada emitida pelo ERP (devolução) também
      pedido: n.tipo === "SAIDA" ? (n.pedidoNumero ? { numero: n.pedidoNumero } : pedDaNf.get(String(n.numero).replace(/^0+(?=\d)/, "")) || null) : null,
      origem: n.criadoPorNome === ORIGEM_CONTAB ? "IMPORTAÇÃO CONTABILIDADE" : "MOVIMENTO FISCAL",   // v363
      cancelada: String(n.motivo || "").includes("CANCELADA"),   // v1289
      obsCancel: String(n.motivo || "").includes("CANCELADA") ? (String(n.motivo).split(" · ").slice(1).join(" · ") || motCanc.get(n.chave) || motCanc.get(n.chaveRegistro) || "motivo não registrado") : null,
      // v363 — crítica: nota que gera conta e não tem conta lançada
      critica: n.acao === ACAO_CONTAB ? (n.motivo || CRITICA_CONTAB) : n.acao === "LANCADA" && !(Array.isArray(n.parcelas) && n.parcelas.length) ? "NF sem conta lançada, verificar contas" : null,
      boletos: [...new Set((Array.isArray(n.parcelas) ? n.parcelas : []).map((p) => porId[p.tituloId]).filter((t) => t?.nossoNumero && t.status !== "CANCELADO").map((t) => t.id))],   // v1275
      parcelas: (Array.isArray(n.parcelas) ? n.parcelas : []).map((p) => {
        const t = porId[p.tituloId];
        return { ...p, status: t ? t.status : "EXCLUIDA", vencimento: t ? new Date(t.vencimento).toISOString().slice(0, 10) : p.vencimento, valor: t ? Number(t.valor) : p.valor };
      }),
    }))
    .filter((n) => !b || sem(`${n.numero} ${n.parceiro} ${n.documento || ""} ${n.natureza || ""} ${n.chave || ""}`).includes(b) || String(n.valor.toFixed(2)).includes(b.replace(",", ".")));
  if (!doKm.length) return out;
  return [...doKm, ...out].sort((a, c) => String(c.emissao || "").localeCompare(String(a.emissao || "")));
}

// apaga o registro: contas CRIADAS por ele vão para a lixeira (só se nenhuma estiver baixada);
// das contas só LIGADAS sai apenas o anexo que esta importação colocou
export async function excluirRegistro(id, quem) {
  const n = await prisma.fiscalNota.findUnique({ where: { id: Number(id) } });
  if (!n) return { ok: true };
  // v1269 — nota de saída emitida pelo ERP e ainda autorizada não sai do movimento fiscal: cancele antes
  if (n.tipo === "SAIDA") {
    const ativaNfe = /^\d{44}$/.test(String(n.chave || "")) && await prisma.nfeEmissao.findFirst({ where: { chave: n.chave, ambiente: "PRODUCAO", status: "AUTORIZADA" }, select: { id: true } }).catch(() => null);
    const m = String(n.chaveRegistro || "").match(/^NFSE\|(\d{14})\|(\d+)$/);
    const ativaNfse = m && (await prisma.nfseEmissao.findMany({ where: { ambiente: "PRODUCAO", status: "AUTORIZADA", numero: m[2] }, select: { chaveAcesso: true } }).catch(() => [])).some((x) => String(x.chaveAcesso || "").slice(9, 23) === m[1]);
    if (ativaNfe || ativaNfse) return { error: `A ${n.modelo} ${n.numero} foi emitida pelo ERP e está autorizada: cancele a nota antes de excluir o registro.` };
  }
  const parc = Array.isArray(n.parcelas) ? n.parcelas : [];
  const criadas = parc.filter((p) => p.situacao === "CRIADA" && p.tituloId);
  const ts = criadas.length ? await prisma.finTitulo.findMany({ where: { id: { in: criadas.map((p) => p.tituloId) } } }) : [];
  // v1666 — devolve as contas baixadas para a tela oferecer o estorno ali mesmo
  const pagas = ts.filter((t) => t.status === "PAGO");
  if (pagas.length) return { error: "Há conta desta nota já baixada. Estorne a baixa no contas a pagar/receber antes de excluir.",
    baixadas: pagas.map((t) => ({ id: t.id, tipo: t.tipo, parceiro: t.parceiro, valor: Number(t.valorPago ?? t.valor), dataPagamento: t.dataPagamento ? t.dataPagamento.toISOString().slice(0, 10) : null })) };
  const { excluirTitulo } = await import("@/lib/finLote");
  for (const t of ts) await excluirTitulo(t, quem);
  // v1666 — a entrada que a nota deu no estoque é estornada junto
  let estoque = null;
  if (n.tipo === "ENTRADA") { try { estoque = await (await import("@/lib/nfEstoque")).estornarEntradaNf(n.id, quem); } catch (e) { console.log("fiscal/estorno estoque:", e.message); } }
  const hashes = [n.hashXml, n.hashPdf].filter(Boolean);
  const ligadas = parc.filter((p) => p.situacao !== "CRIADA" && p.tituloId).map((p) => p.tituloId);
  if (ligadas.length && hashes.length) await prisma.finTituloAnexo.deleteMany({ where: { tituloId: { in: ligadas }, hash: { in: hashes } } });
  if (n.tipo === "SAIDA") await prisma.finNfSaida.deleteMany({ where: { chave: (n.chave || n.chaveRegistro).slice(0, 60), docId: null } }).catch(() => null);
  await prisma.fiscalNota.delete({ where: { id: n.id } });
  // v1670 — nota ligada a uma OC (excluída por Dados › Notas fiscais): a OC deixa de mostrar a NF e volta de "NF emitida"
  if (n.ocId) { try { await (await import("@/lib/ocNf")).refazNfOc(n.ocId); } catch (e) { console.log("fiscal/oc:", e.message); } }
  return { ok: true, contas: ts.length, estoqueArtigos: estoque?.artigos || 0 };
}

/* ---------------- 4) registro geral (Dados › Notas fiscais) ---------------- */
// v164 — todas as NFs: as do movimento fiscal + as de entrada lançadas antes pelo Compras (NotaFiscal) que não
// estão no movimento fiscal (mesma chave de acesso = mesma nota, vale a do movimento fiscal).
export async function registro({ de, ate }) {
  const fiscal = await listar({ de, ate });   // v363 — origem vem do registro (movimento fiscal ou importação da contabilidade)
  const chaves = new Set(fiscal.map((n) => n.chave).filter(Boolean));
  const where = {};
  if (de || ate) where.dataEmissao = { ...(de ? { gte: dataUTC(de) } : {}), ...(ate ? { lte: new Date(dataUTC(ate).getTime() + 86399999) } : {}) };
  const antigas = await prisma.notaFiscal.findMany({
    where, orderBy: { dataEmissao: "desc" }, take: 5000,
    select: { id: true, numero: true, chave: true, dataEmissao: true, valorTotal: true, temPdf: true, temXml: true, modelo: true, historico: true, status: true, finIgnorada: true,
      fornecedor: { select: { nome: true, razaoSocial: true, cnpjs: { select: { cnpj: true }, take: 1 } } },
      titulos: { select: { id: true, status: true, vencimento: true, valor: true } } },
  }).catch(() => []);
  const compras = antigas.filter((n) => !n.chave || !chaves.has(n.chave)).map((n) => ({
    id: `C${n.id}`, idCompras: n.id, origem: n.historico ? "HISTÓRICO COMPRAS" : "COMPRAS", tipo: "ENTRADA", empresa: "MERIDIAN",
    modelo: n.modelo === "NFSE" ? "NFS-e" : "NF-e", chave: n.chave, numero: String(n.numero || "").replace(/^0+(?=\d)/, ""), serie: null,
    emissao: n.dataEmissao ? new Date(n.dataEmissao).toISOString().slice(0, 10) : null,
    parceiro: n.fornecedor?.razaoSocial || n.fornecedor?.nome || "SEM NOME", documento: n.fornecedor?.cnpjs?.[0]?.cnpj?.replace(/\D/g, "") || null,
    natureza: null, valor: Number(n.valorTotal || 0), acao: n.finIgnorada ? "REGISTRADA" : "LANCADA", temXml: n.temXml, temPdf: n.temPdf,
    parcelas: n.titulos.map((t, k) => ({ parcela: k + 1, tituloId: t.id, status: t.status, vencimento: new Date(t.vencimento).toISOString().slice(0, 10), valor: Number(t.valor) })),
  }));
  // v1367 — cartas de correção registradas pelo ERP: aparecem nos arquivos da nota (imprimir)
  const ccs = chaves.size ? await prisma.nfeEvento.findMany({ where: { tipo: "CCE", status: "REGISTRADO", chave: { in: [...chaves] } }, select: { id: true, chave: true, nSeq: true }, orderBy: { nSeq: "asc" } }).catch(() => []) : [];
  for (const n of fiscal) { const l = ccs.filter((c) => c.chave === n.chave); if (l.length) n.cces = l.map((c) => ({ id: c.id, nSeq: c.nSeq })); }
  return [...fiscal, ...compras].sort((a, b) => String(b.emissao || "").localeCompare(String(a.emissao || "")));
}

// v339 — correção única: marcar e desmarcar "pago à vista" no lançamento deixava as parcelas novas vencendo na
// data do pagamento (emissão). Devolve o vencimento do XML às contas EM ABERTO que ficaram com a data da emissão
// quando o XML trazia outra. Conta paga ou com data mexida à mão (diferente da emissão) não é tocada.
export async function corrigirVencimentosVista() {
  const FLAG = "FIX|V339_VENC_VISTA";
  if (await prisma.finConfig.findUnique({ where: { chave: FLAG } })) return { ja: true };
  const notas = await prisma.fiscalNota.findMany({ where: { acao: "LANCADA", temXml: true, createdAt: { gte: new Date("2026-09-01T00:00:00Z") } }, select: { id: true, xml: true, emissao: true, parcelas: true } });
  let corrigidas = 0;
  for (const n of notas) {
    let lida; try { lida = lerXmlFiscal(n.xml); } catch { continue; }
    const emi = n.emissao.toISOString().slice(0, 10);
    const reg = Array.isArray(n.parcelas) ? n.parcelas : [];
    let mudou = false;
    for (const rp of reg) {
      if (rp.situacao !== "CRIADA" || !rp.tituloId) continue;
      const xp = lida.parcelas.find((x) => String(x.parcela) === String(rp.parcela) && !x.semVencimento);
      if (!xp || xp.vencimento === emi) continue;
      const t = await prisma.finTitulo.findUnique({ where: { id: Number(rp.tituloId) }, select: { id: true, status: true, vencimento: true, forma: true } });
      if (!t || t.status !== "ABERTO" || t.forma !== "NF_XML" || t.vencimento.toISOString().slice(0, 10) !== emi) continue;
      await prisma.finTitulo.update({ where: { id: t.id }, data: { vencimento: dataUTC(xp.vencimento), competencia: mesDe(xp.vencimento) } });
      rp.vencimento = xp.vencimento; mudou = true; corrigidas++;
    }
    if (mudou) await prisma.fiscalNota.update({ where: { id: n.id }, data: { parcelas: reg } });
  }
  await prisma.finConfig.create({ data: { chave: FLAG, valor: String(corrigidas) } }).catch(() => null);
  return { corrigidas };
}
