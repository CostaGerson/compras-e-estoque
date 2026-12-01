// v1035 — EFD ICMS/IPI (SPED Fiscal) gerada pelo ERP · etapa 1: blocos 0, C, D, (E provisório), H/K vazios, 1 e 9.
// Fonte: XMLs do Movimento fiscal (FiscalNota) da MERIDIAN no mês — NF-e de entrada e de saída e CT-e de frete tomado.
// Leiaute: 020 para 2026, 021 para 2027 (Guia Prático 3.2.x). Arquivo em ISO-8859-1, campos separados por "|".
// Correções em relação ao arquivo do KM (ver claude/sped-efd-analise-set26.md):
//  · código do item = artigo do ERP (não reaproveita código de outro produto); sem artigo, código do fornecedor (Fnnnnnnnn-cProd)
//  · NCM vem do XML do item · CFOP do frete de indústria 1352/2352 (2352 quando a prestação começa fora de MG)
//  · CST de entrada com a origem do XML (importado a 4% sai 1xx/2xx) · uso e consumo em 1556/2556 sem crédito
//  · compra de produto acabado de terceiro (NCM 61/62/63/65) = revenda (tipo 00, CFOP x102) · C190 sempre fecha com o C100
// v1238 — etapa 2: apuração com o RET 45.000047072-14 (TTS). Cada venda beneficiada transfere o débito para a sub-apuração (C195/C197
//   MG23000998 · estorno de débito, apuração 1, operações industriais); a sub-apuração (1900 IND 3 / 1910 / 1920) recebe o crédito presumido
//   (1921 MG020002) que deixa o recolhimento efetivo em 2% do valor da operação, recolhido em DAE 219-6 (1926). E110/E116 da apuração normal.
//   Códigos, indicador e alíquota em FinConfig "SPED|RET" (JSON). Estorno dos créditos de entrada (MG50000100) ainda NÃO é lançado: aguarda a contadora.
import { XMLParser } from "fast-xml-parser";
import { prisma } from "@/lib/prisma";
import { normRegra } from "@/lib/fin";

// ---------- empresa e contador (padrão = o que o KM informa; FinConfig "SPED|EMPRESA" / "SPED|CONTADOR" sobrepõe) ----------
const EMPRESA = { nome: "MERIDIAN LTDA", fantasia: "MERIDIAN LTDA", cnpj: "48011287000181", uf: "MG", ie: "0044450590058", codMun: "3106200", im: "",
  cep: "31255160", end: "RUA VIANA DO CASTELO", num: "916", compl: "", bairro: "SAO FRANCISCO", fone: "3136564398", email: "contato@meridianpro.com.br",
  perfil: "A", ativ: "0", clasInd: "00" };
const CONTADOR = { nome: "CLERIA MENDES COELHO", cpf: "87196719620", crc: "89441603", cnpj: "10429133000131", cep: "30410480", end: "RUA JOAO LUCIO BRANDAO", num: "183",
  compl: "SEM COMPLEMENTO", bairro: "BAIRRO PRADO", fone: "3132927400", fax: "3132927400", email: "cleria.mendes@dectaweb.com.br", codMun: "3106200" };
export const RET_NUM = "45.000047072-14";
// v1238 — RET na EFD (FinConfig "SPED|RET" sobrepõe)
const RET_PADRAO = { indApur: "3", codTransfDeb: "MG23000998", codCredPres: "MG020002", codEstorno: "MG50000100", aliqEfetiva: 2,
  codRecRet: "219-6", codRecNormal: "121-3", diaVenc: 10, lancarEstorno: false };
// produtos do RET (art. 15): NCM 61.01–61.17, 62.01–62.17, 63.01–63.04, 65.05, 9404.90.00
export const ncmRet = (ncm) => { const n = String(ncm || ""); const c4 = Number(n.slice(0, 4));
  return (c4 >= 6101 && c4 <= 6117) || (c4 >= 6201 && c4 <= 6217) || (c4 >= 6301 && c4 <= 6304) || c4 === 6505 || n.startsWith("940490"); };
// vendas de produção própria (não revenda, não remessa): x101, x103, x105, x107, x109, x116, x118, x122
export const cfopRet = (cfop) => /^[56](101|103|105|107|109|116|118|122)$/.test(String(cfop || ""));

// v1238 — endereço atual da Meridian vem do emitente (Dados › Tributário), não mais o do KM (R. Viana do Castelo)
async function enderecoAtual() {
  // v1256 — lê o emitente pelo mesmo caminho da NF-e (dadosTributarios), não a chave crua (que não tinha o endereço novo)
  let t = {};
  try { const { dadosTributarios } = await import("@/lib/tributario"); t = (await dadosTributarios()).empresas?.MERIDIAN || {}; } catch {}
  if (!t.logradouro) return EMPRESA;
  return { ...EMPRESA, end: tx(t.logradouro, 60), num: t.numero || EMPRESA.num, compl: t.complemento || "", bairro: tx(t.bairro || EMPRESA.bairro, 60), cep: so(t.cep) || EMPRESA.cep,
    codMun: so(t.codigoMunicipio) || EMPRESA.codMun, ...(t.telefone ? { fone: so(t.telefone) } : {}), ...(t.email ? { email: String(t.email).toLowerCase() } : {}) };
}

async function config(chave, padrao) {
  const c = await prisma.finConfig.findUnique({ where: { chave } }).catch(() => null);
  try { return { ...padrao, ...(c?.valor ? JSON.parse(c.valor) : {}) }; } catch { return padrao; }
}

// ---------- formatação ----------
const so = (s) => String(s ?? "").replace(/\D/g, "");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const v2 = (n) => r2(n).toFixed(2).replace(".", ",");
const v5 = (n) => (Math.round((Number(n) || 0) * 1e5) / 1e5).toFixed(5).replace(".", ",");
const dt = (d) => { if (!d) return ""; const s = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10); const [a, m, x] = s.split("-"); return `${x}${m}${a}`; };
const isoD = (d) => (d ? (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10) : null);
// texto: sem "|", sem quebras, sem controle; o arquivo é gravado em Latin-1 (caracteres fora dele viram "?")
const tx = (s, max = 255) => String(s ?? "").replace(/[|\r\n\t]+/g, " ").replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
export const versaoLeiaute = (ano) => (Number(ano) >= 2027 ? "021" : Number(ano) === 2026 ? "020" : Number(ano) === 2025 ? "019" : "018");

// unidade: o que o XML traz × o que o artigo usa
export function unid(u) {
  const t = normRegra(u).replace(/\s+/g, "");
  if (/^(M|MT|MTS|METRO|METROS|MTR)$/.test(t)) return "MT";
  if (/^(KG|KGS|KILO|KILOS|QUILO|QUILOS)$/.test(t)) return "KG";
  if (/^(UN|UND|UNID|UNIDADE|UNIDADES|UNI|U)$/.test(t)) return "UN";
  if (/^(PC|PCS|PECA|PECAS|PÇ)$/.test(t)) return "PC";
  if (/^(CN|CONE|CONES)$/.test(t)) return "CN";
  if (/^(CM)$/.test(t)) return "CM";
  return (t || "UN").slice(0, 6);
}
const UNID_DESCR = { MT: "METRO", KG: "QUILOGRAMA", UN: "UNIDADE", PC: "PECA", CN: "CONE", CM: "CENTIMETRO", LT: "LITRO", CX: "CAIXA", RL: "ROLO", PCT: "PACOTE" };

// ---------- XML ----------
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", parseTagValue: false, trimValues: true });
function lerNfe(xml) {
  const doc = parser.parse(xml);
  const inf = (doc?.nfeProc?.NFe || doc?.NFe)?.infNFe;
  if (!inf) return null;
  const tot = inf.total?.ICMSTot || {};
  const itens = arr(inf.det).map((d) => {
    const p = d.prod || {}, im = d.imposto || {};
    const gI = im.ICMS && typeof im.ICMS === "object" ? Object.values(im.ICMS).find((x) => x && typeof x === "object") || {} : {};
    const ipiT = im.IPI?.IPITrib || {}, ipiN = im.IPI?.IPINT || {};
    return {
      n: Number(d["@_nItem"]) || 0, cProd: tx(p.cProd, 60), xProd: tx(p.xProd), ncm: so(p.NCM), cfop: so(p.CFOP), uCom: p.uCom, qCom: num(p.qCom), vUn: num(p.vUnCom),
      vProd: num(p.vProd), vDesc: num(p.vDesc), vFrete: num(p.vFrete), vSeg: num(p.vSeg), vOutro: num(p.vOutro),
      orig: gI.orig != null ? String(gI.orig) : "0", cst: gI.CST != null ? String(gI.CST).padStart(2, "0") : null, csosn: gI.CSOSN != null ? String(gI.CSOSN) : null,
      vBC: num(gI.vBC), pICMS: num(gI.pICMS), vICMS: num(gI.vICMS), pRedBC: num(gI.pRedBC),
      vBCST: num(gI.vBCST), pICMSST: num(gI.pICMSST), vICMSST: num(gI.vICMSST) + num(gI.vFCPST), vCredSN: num(gI.vCredICMSSN), pCredSN: num(gI.pCredSN),
      cstIpi: ipiT.CST || ipiN.CST || null, vBCIPI: num(ipiT.vBC), pIPI: num(ipiT.pIPI), vIPI: num(ipiT.vIPI),
      vPIS: num(Object.values(im.PIS || {})[0]?.vPIS), vCOFINS: num(Object.values(im.COFINS || {})[0]?.vCOFINS),
    };
  });
  const pessoa = (x) => {
    if (!x) return null;
    const e = x.enderEmit || x.enderDest || {};
    return { doc: so(x.CNPJ || x.CPF), cnpj: so(x.CNPJ), cpf: so(x.CPF), nome: tx(x.xNome, 100), ie: so(x.IE), codMun: so(e.cMun), end: tx(e.xLgr, 60), num: tx(e.nro, 10),
      compl: tx(e.xCpl, 60), bairro: tx(e.xBairro, 60), pais: so(e.cPais) || "1058" };
  };
  const pag = arr(inf.pag?.detPag);
  return {
    chave: String(inf["@_Id"] || "").replace(/^NFe/, ""), mod: so(inf.ide?.mod) || "55", serie: so(inf.ide?.serie) || "0", nNF: so(inf.ide?.nNF), tpNF: so(inf.ide?.tpNF),
    dhEmi: String(inf.ide?.dhEmi || inf.ide?.dEmi || "").slice(0, 10), modFrete: so(inf.transp?.modFrete) || "9",
    temDup: arr(inf.cobr?.dup).length > 0, semPag: pag.length > 0 && pag.every((x) => so(x.tPag) === "90"),
    emit: pessoa(inf.emit), dest: pessoa(inf.dest), infCpl: String(inf.infAdic?.infCpl || ""),
    tot: { vNF: num(tot.vNF), vProd: num(tot.vProd), vDesc: num(tot.vDesc), vFrete: num(tot.vFrete), vSeg: num(tot.vSeg), vOutro: num(tot.vOutro), vBC: num(tot.vBC), vICMS: num(tot.vICMS),
      vBCST: num(tot.vBCST), vST: num(tot.vST) + num(tot.vFCPST), vIPI: num(tot.vIPI) + num(tot.vIPIDevol), vPIS: num(tot.vPIS), vCOFINS: num(tot.vCOFINS) },
    itens,
  };
}
function lerCte(xml) {
  const doc = parser.parse(xml);
  const inf = (doc?.cteProc?.CTe || doc?.CTe)?.infCte;
  if (!inf) return null;
  const ide = inf.ide || {}, emit = inf.emit || {}, en = emit.enderEmit || {};
  const g = inf.imp?.ICMS && typeof inf.imp.ICMS === "object" ? Object.entries(inf.imp.ICMS)[0] || [] : [];
  const gi = g[1] || {};
  let cst = gi.CST != null ? String(gi.CST).padStart(2, "0") : g[0] === "ICMSSN" ? "90" : g[0] === "ICMSOutraUF" ? "90" : "90";
  return {
    chave: String(inf["@_Id"] || "").replace(/^CTe/, ""), serie: so(ide.serie) || "0", nCT: so(ide.nCT), dhEmi: String(ide.dhEmi || "").slice(0, 10), tpCTe: so(ide.tpCTe) || "0",
    ufIni: String(ide.UFIni || ""), cMunIni: so(ide.cMunIni), cMunFim: so(ide.cMunFim),
    emit: { doc: so(emit.CNPJ || emit.CPF), cnpj: so(emit.CNPJ), cpf: so(emit.CPF), nome: tx(emit.xNome, 100), ie: so(emit.IE), codMun: so(en.cMun), end: tx(en.xLgr, 60), num: tx(en.nro, 10),
      compl: tx(en.xCpl, 60), bairro: tx(en.xBairro, 60), pais: "1058" },
    vTPrest: num(inf.vPrest?.vTPrest), vRec: num(inf.vPrest?.vRec), cst, vBC: num(gi.vBC || gi.vBCOutraUF), pICMS: num(gi.pICMS || gi.pICMSOutraUF), vICMS: num(gi.vICMS || gi.vICMSOutraUF),
  };
}

// ---------- classificação da entrada ----------
const TEXTIL = /^(50|51|52|53|54|55|56|58|59|60)/;
const AVIAM = /^(9606|9607|5806|5807|5808|5809|5810|4821|3926|8308|5604|4016)/;
const ACABADO = /^(61|62|6301|6302|6303|6304|6505)/;
// finalidade: MP (industrialização) · REVENDA · CONSUMO
export function finalidade({ artigo, ncm }) {
  if (ACABADO.test(ncm || "") && !artigo) return "REVENDA";
  if (artigo || TEXTIL.test(ncm || "") || AVIAM.test(ncm || "")) return "MP";
  return "CONSUMO";
}
const MESMO = new Set(["124", "125", "151", "152", "201", "202", "203", "204", "208", "209", "410", "411", "414", "415", "551", "552", "553", "554", "555", "556", "557", "651", "652", "653", "901", "902", "903", "904", "905", "906", "907", "908", "909", "910", "911", "912", "913", "914", "915", "916", "917", "918", "919", "920", "921", "922", "923", "924", "925", "926", "934", "949"]);
// CFOP do fornecedor (5/6/7xxx) → CFOP de entrada (1/2/3xxx) pela finalidade
export function cfopEntrada(cfopForn, fin) {
  const c = so(cfopForn);
  const pre = { 5: "1", 6: "2", 7: "3", 1: "1", 2: "2", 3: "3" }[c[0]] || "1";
  const fim = c.slice(1);
  if (MESMO.has(fim)) return pre + fim;
  if (/^40[0-9]$/.test(fim)) return pre + (fin === "MP" ? "401" : fin === "REVENDA" ? "403" : "407");
  return pre + (fin === "MP" ? "101" : fin === "REVENDA" ? "102" : "556");
}
// v1243 — bonificação (1910/2910) não aproveita crédito de ICMS (contadora, 30/11)
const CREDITA = new Set(["101", "102", "401", "403", "911", "124", "125", "201", "202", "410", "411", "352", "353"]);

// ---------- montagem ----------
export async function gerarEfd(competencia, opcoes = {}) {
  const [ano, mes] = String(competencia).split("-").map(Number);
  if (!ano || !mes) throw new Error("Competência AAAA-MM?");
  const ini = new Date(Date.UTC(ano, mes - 1, 1)), fim = new Date(Date.UTC(ano, mes, 0));
  const fimDia = new Date(Date.UTC(ano, mes, 1));
  const emp = await config("SPED|EMPRESA", await enderecoAtual()), cont = await config("SPED|CONTADOR", CONTADOR);
  const ret = await config("SPED|RET", RET_PADRAO);
  const criticas = [];
  const crit = (tipo, texto, ref = null) => criticas.push({ tipo, texto, ref });

  // --- documentos do mês ---
  const sel = { id: true, tipo: true, modelo: true, numero: true, serie: true, chave: true, emissao: true, parceiro: true, documento: true, valor: true, motivo: true, acao: true,
    xml: true, temXml: true, ocId: true, estoqueEm: true, createdAt: true };
  const saidasDb = await prisma.fiscalNota.findMany({ where: { empresa: "MERIDIAN", tipo: "SAIDA", modelo: { in: ["NF-e"] }, emissao: { gte: ini, lte: fim } }, select: sel, orderBy: [{ emissao: "asc" }, { numero: "asc" }] });
  // v1246 — SIMULAÇÃO: entram também as NF-e emitidas pelo ERP em homologação no mês (autorizadas e canceladas)
  if (opcoes.simulacao) {
    const hs = await prisma.nfeEmissao.findMany({ where: { empresa: "MERIDIAN", ambiente: "HOMOLOGACAO", status: { in: ["AUTORIZADA", "CANCELADA"] }, createdAt: { gte: ini, lt: fimDia } }, orderBy: { numero: "asc" } }).catch(() => []);
    for (const h of hs) saidasDb.push({ id: `H${h.id}`, tipo: "SAIDA", modelo: "NF-e", numero: String(h.numero), serie: String(h.serie), chave: h.chave, emissao: h.createdAt,
      parceiro: h.destNome, xml: h.xmlProc || h.xml, temXml: true, motivo: h.status === "CANCELADA" ? "NF CANCELADA" : null });
    if (hs.length) crit("SIMULACAO", `Simulação: ${hs.length} NF-e de homologação do ERP incluídas como saídas (${hs.filter((h) => h.status === "CANCELADA").length} cancelada(s)). Não transmita este arquivo.`);
  }
  // entradas: Movimento fiscal + NFs do Compras + XMLs do Contas a pagar (a mesma chave vale uma vez, nessa ordem)
  const janela = new Date(ini.getTime() - 90 * 86400e3);
  const fnEnt = await prisma.fiscalNota.findMany({ where: { empresa: "MERIDIAN", tipo: "ENTRADA", modelo: { in: ["NF-e", "CT-e"] }, emissao: { gte: janela, lte: fim } }, select: sel, orderBy: [{ emissao: "asc" }] });
  const vistas = new Set(fnEnt.map((n) => n.chave).filter(Boolean));
  const entradasCand = [...fnEnt.map((n) => ({ ...n, origem: "MOVIMENTO FISCAL" }))];
  const ncs = await prisma.notaFiscal.findMany({ where: { dataEmissao: { gte: janela, lte: fimDia }, temXml: true, modelo: "NFE" },
    select: { id: true, numero: true, chave: true, dataEmissao: true, arquivoXml: true, createdAt: true, fornecedor: { select: { nome: true, razaoSocial: true } } } }).catch(() => []);
  for (const n of ncs) {
    if (!n.arquivoXml || (n.chave && vistas.has(n.chave))) continue;
    if (n.chave) vistas.add(n.chave);
    entradasCand.push({ id: `C${n.id}`, tipo: "ENTRADA", modelo: "NF-e", numero: n.numero, chave: n.chave, emissao: n.dataEmissao, parceiro: n.fornecedor?.razaoSocial || n.fornecedor?.nome || "",
      xml: n.arquivoXml, temXml: true, ocId: null, estoqueEm: null, createdAt: n.createdAt, motivo: null, origem: "COMPRAS" });
  }
  const tts = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", arquivoXml: { not: null }, status: { not: "CANCELADO" }, OR: [{ emissao: { gte: janela, lte: fim } }, { emissao: null, vencimento: { gte: janela } }] },
    select: { id: true, numeroDoc: true, parceiro: true, emissao: true, arquivoXml: true, createdAt: true } }).catch(() => []);
  for (const t of tts) {
    const m = /Id="NFe(\d{44})"/.exec(t.arquivoXml || "");
    const ch = m?.[1];
    if (!ch || vistas.has(ch)) continue;
    if (ch.slice(6, 20) === so(emp.cnpj)) continue;   // nota da própria empresa
    vistas.add(ch);
    const em = /<dhEmi>(\d{4}-\d{2}-\d{2})/.exec(t.arquivoXml)?.[1] || /<dEmi>(\d{4}-\d{2}-\d{2})/.exec(t.arquivoXml)?.[1];
    if (!em || em > isoD(fim) || em < isoD(janela)) continue;
    entradasCand.push({ id: `T${t.id}`, tipo: "ENTRADA", modelo: "NF-e", numero: String(Number(ch.slice(25, 34))), chave: ch, emissao: new Date(`${em}T00:00:00Z`), parceiro: t.parceiro,
      xml: t.arquivoXml, temXml: true, ocId: null, estoqueEm: null, createdAt: t.createdAt, motivo: null, origem: "CONTAS A PAGAR" });
  }
  const ocIds = [...new Set(entradasCand.map((n) => n.ocId).filter(Boolean))];
  const ocs = ocIds.length ? await prisma.ordemCompra.findMany({ where: { id: { in: ocIds } }, select: { id: true, baixaEm: true } }) : [];
  const baixaOc = Object.fromEntries(ocs.map((o) => [o.id, o.baixaEm]));
  // data de entrada: a do SPED já entregue (KM) para a mesma chave → lançamento no estoque → baixa da OC →
  // importação no sistema (só se até 20 dias depois da emissão; importação tardia não é entrada) → emissão
  const datasKm = opcoes.datasEntrada || {};
  const dataEntrada = (n) => {
    if (n.chave && datasKm[n.chave]) return datasKm[n.chave];
    const e = isoD(n.emissao);
    const br = (d) => isoD(new Date(d.getTime() - 3 * 3600e3));
    let s = n.estoqueEm ? br(n.estoqueEm) : n.ocId && baixaOc[n.ocId] ? br(baixaOc[n.ocId]) : null;
    if (!s && n.createdAt && e && (n.createdAt - new Date(`${e}T00:00:00Z`)) <= 20 * 86400e3) s = br(n.createdAt);
    s = s || e;
    return e && s < e ? e : s;
  };
  const doMes = (s) => s && s >= isoD(ini) && s <= isoD(fim);
  const entradasDb = entradasCand.filter((n) => doMes(dataEntrada(n)));
  // v1240 — notas que um SPED já entregue escriturou num mês anterior ficam fora (senão o crédito entra duas vezes)
  const jaAnt = entradasCand.filter((n) => n.chave && datasKm[n.chave] && datasKm[n.chave] < isoD(ini));
  if (jaAnt.length) crit("ESCRITURADA", `${jaAnt.length} nota(s) de entrada já escriturada(s) em SPED de mês anterior ficaram fora deste mês (ex.: ${jaAnt.slice(0, 5).map((n) => n.numero).join(", ")}).`);
  const ctes = entradasDb.filter((n) => n.modelo === "CT-e");
  const nfesEnt = entradasDb.filter((n) => n.modelo === "NF-e");

  // artigos ligados aos itens das NFs de entrada (OC corrigida pela NF, ou NF lançada no estoque)
  const idsEnt = nfesEnt.map((n) => n.id).filter((x) => typeof x === "number");
  const ocLig = idsEnt.length ? await prisma.ocItem.findMany({ where: { nfItem: { not: null } }, select: { nfItem: true, artigoId: true } }) : [];
  const artPorItem = {};
  for (const o of ocLig) { const [f, i] = String(o.nfItem).split("|").map(Number); if (idsEnt.includes(f)) artPorItem[`${f}|${i}`] = o.artigoId; }
  const chavesEnt = nfesEnt.map((n) => n.chave).filter(Boolean);
  const nfsEst = chavesEnt.length ? await prisma.notaFiscal.findMany({ where: { chave: { in: chavesEnt } }, select: { chave: true, itens: { select: { artigoId: true, descricaoNf: true } } } }) : [];
  const artPorDescr = {};
  for (const nf of nfsEst) for (const it of nf.itens) if (it.artigoId) artPorDescr[`${nf.chave}|${normRegra(it.descricaoNf)}`] = it.artigoId;
  const artigos = Object.fromEntries((await prisma.artigo.findMany({ where: { id: { in: [...new Set([...Object.values(artPorItem), ...Object.values(artPorDescr)])] } },
    select: { id: true, nome: true, cor: true, codigo: true, unidade: true, categoria: true } })).map((a) => [a.id, a]));

  // --- cadastros (0150, 0190, 0200) ---
  const part = new Map(), unids = new Set(), itensCad = new Map();
  const addPart = (p) => {
    if (!p?.doc) return "";
    if (p.doc === so(emp.cnpj)) return "";
    if (!part.has(p.doc)) part.set(p.doc, p);
    return p.doc;
  };
  const addItem = (cod, descr, u, tipo, ncm) => {
    unids.add(u);
    if (!itensCad.has(cod)) itensCad.set(cod, { cod, descr: tx(descr, 200), u, tipo, ncm: ncm && ncm.length === 8 ? ncm : "" });
    else { const x = itensCad.get(cod); if (!x.ncm && ncm?.length === 8) x.ncm = ncm; }
    if (!ncm || ncm.length !== 8) crit("NCM", `Item ${cod} (${tx(descr, 60)}): NCM inválido no XML ("${ncm || ""}").`);
    return cod;
  };

  const C = [], D = [];   // registros dos blocos
  let deb = 0, cred = 0, debIpi = 0, credIpi = 0;
  const e510 = new Map();
  const somaE510 = (cfop, cst, cont, bc, ipi) => { const k = `${cfop}|${cst || ""}`; const x = e510.get(k) || { cfop, cst: cst || "", cont: 0, bc: 0, ipi: 0 }; x.cont += cont; x.bc += bc; x.ipi += ipi; e510.set(k, x); };
  const infRet = (t) => /45\.?000047072/.test(String(t || ""));
  const usaRet = { n: 0, obs: false };
  const sub = { transf: 0, opr: 0, docs: 0 };   // v1238 — sub-apuração do RET

  // --- saídas (NF-e própria: C100 + C110 + C190, sem C170) ---
  for (const n of saidasDb) {
    if (String(n.motivo || "").includes("CANCELADA")) {
      C.push(["C100", "1", "0", "", "55", "02", n.serie || "1", n.numero, n.chave || "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""]);
      continue;
    }
    if (!n.xml) { crit("SEM_XML", `NF de saída ${n.numero}: sem XML no sistema — fora do SPED.`, n.id); continue; }
    const x = lerNfe(n.xml);
    if (!x) { crit("XML", `NF de saída ${n.numero}: XML inválido.`, n.id); continue; }
    const entradaPropria = x.tpNF === "0";
    const cp = addPart(x.dest);
    const grupos = new Map();
    for (const it of x.itens) {
      const cst = it.orig + (it.cst || "90");
      const k = `${cst}|${it.cfop}|${it.pICMS}`;
      const g = grupos.get(k) || { cst, cfop: it.cfop, aliq: it.pICMS, opr: 0, bc: 0, icms: 0, bcst: 0, st: 0, red: 0, ipi: 0 };
      g.opr += it.vProd - it.vDesc + it.vFrete + it.vSeg + it.vOutro + it.vIPI + it.vICMSST;
      g.bc += it.vBC; g.icms += it.vICMS; g.bcst += it.vBCST; g.st += it.vICMSST; g.ipi += it.vIPI;
      if (it.pRedBC > 0) g.red += it.vProd - it.vDesc + it.vFrete + it.vSeg + it.vOutro - it.vBC;
      grupos.set(k, g);
      somaE510(it.cfop, it.cstIpi || (entradaPropria ? "49" : "99"), it.vProd - it.vDesc + it.vFrete + it.vSeg + it.vOutro + it.vIPI, it.vBCIPI, it.vIPI);
    }
    const gs = [...grupos.values()];
    const dif = r2(x.tot.vNF - gs.reduce((s, g) => s + r2(g.opr), 0));
    if (gs.length && Math.abs(dif) <= 0.05) gs.sort((a, b) => b.opr - a.opr)[0].opr += dif;   // centavos do arredondamento ficam no maior grupo
    else if (Math.abs(dif) > 0.05) crit("TOTAL", `NF de saída ${n.numero}: itens (${v2(x.tot.vNF - dif)}) ≠ total da nota (${v2(x.tot.vNF)}).`, n.id);
    C.push(["C100", entradaPropria ? "0" : "1", "0", cp, "55", "00", x.serie, x.nNF, x.chave, dt(x.dhEmi), dt(x.dhEmi), v2(x.tot.vNF), x.temDup ? "1" : x.semPag ? "2" : "0",
      v2(x.tot.vDesc), "0,00", v2(x.tot.vProd), x.modFrete, v2(x.tot.vFrete), v2(x.tot.vSeg), v2(x.tot.vOutro), v2(x.tot.vBC), v2(x.tot.vICMS), v2(x.tot.vBCST), v2(x.tot.vST), v2(x.tot.vIPI),
      v2(x.tot.vPIS), v2(x.tot.vCOFINS), "", ""]);
    if (infRet(x.infCpl)) { C.push(["C110", "RET", ""]); usaRet.n++; }
    // v1238 — RET: débito das vendas beneficiadas vai para a sub-apuração (C195 + C197, um por alíquota)
    const benef = new Map();
    if (!entradaPropria) for (const it of x.itens) {
      if (!(it.vICMS > 0 && ncmRet(it.ncm) && cfopRet(it.cfop) && /^(00|20)$/.test(it.cst || ""))) continue;
      const b = benef.get(it.pICMS) || { aliq: it.pICMS, bc: 0, icms: 0, opr: 0 };
      b.bc += it.vBC; b.icms += it.vICMS; b.opr += it.vProd - it.vDesc + it.vFrete + it.vSeg + it.vOutro;
      benef.set(it.pICMS, b);
    }
    const ajustes = [];   // C195/C197 vão depois do C190 (ordem do leiaute)
    if (benef.size) {
      ajustes.push(["C195", "TTS", ""]); usaRet.obs = true; sub.docs++;
      for (const b of benef.values()) {
        ajustes.push(["C197", ret.codTransfDeb, `TRANSF. P/ SUB-APURACAO ${ret.indApur} - RET ${RET_NUM}`, "", v2(b.bc), v2(b.aliq), v2(b.icms), "0,00"]);
        sub.transf += r2(b.icms); sub.opr += r2(b.opr);
      }
      if (!infRet(x.infCpl)) crit("RET", `NF de saída ${x.nNF}: venda com produto do RET sem citar o e-PTA-RE nas informações complementares — tratada como beneficiada.`, n.id);
    } else if (infRet(x.infCpl) && !entradaPropria) crit("RET", `NF de saída ${x.nNF}: cita o RET mas nenhum item é beneficiado (NCM/CFOP/CST fora do regime) — fica na apuração normal.`, n.id);
    for (const g of gs) {
      C.push(["C190", g.cst, g.cfop, v2(g.aliq), v2(g.opr), v2(g.bc), v2(g.icms), v2(g.bcst), v2(g.st), v2(g.red), v2(g.ipi), ""]);
      if (entradaPropria) cred += r2(g.icms); else deb += r2(g.icms);
    }
    C.push(...ajustes);
    if (entradaPropria) credIpi += x.tot.vIPI; else debIpi += x.tot.vIPI;
  }

  // --- entradas de terceiros (C100 + C170 + C190) ---
  for (const n of nfesEnt) {
    if (!n.xml) { crit("SEM_XML", `NF de entrada ${n.numero} (${n.parceiro}): sem XML no sistema — fora do SPED.`, n.id); continue; }
    const x = lerNfe(n.xml);
    if (!x) { crit("XML", `NF de entrada ${n.numero}: XML inválido.`, n.id); continue; }
    if (x.emit?.doc === so(emp.cnpj)) { crit("PROPRIA", `NF ${n.numero}: emitida pela própria Meridian registrada como entrada — confira no Movimento fiscal.`, n.id); continue; }
    const cp = addPart(x.emit);
    const dE = dataEntrada(n);
    const linhas = [], grupos = new Map();
    let totBc = 0, totIcms = 0, totBcSt = 0, totSt = 0, totIpi = 0;
    x.itens.forEach((it, idx) => {
      const artId = artPorItem[`${n.id}|${idx}`] || artPorDescr[`${n.chave}|${normRegra(it.xProd)}`] || null;
      const art = artId ? artigos[artId] : null;
      const uXml = unid(it.uCom);
      const usaArt = art && unid(art.unidade) === uXml;
      if (art && !usaArt) crit("UNIDADE", `NF ${n.numero} item ${idx + 1} (${tx(it.xProd, 50)}): unidade da NF ${uXml} ≠ do artigo ${unid(art.unidade)} — usado o código do fornecedor.`, n.id);
      const fin = finalidade({ artigo: art, ncm: it.ncm });
      const tipoItem = fin === "MP" ? "01" : fin === "REVENDA" ? "00" : "07";
      const cod = usaArt ? `A${art.id}` : `F${x.emit.doc.slice(0, 8)}-${it.cProd || idx + 1}`.slice(0, 60);
      addItem(cod, usaArt ? [art.nome, art.cor, art.codigo].filter(Boolean).join(" ") : it.xProd, uXml, tipoItem, it.ncm);
      const cfop = cfopEntrada(it.cfop, fin);
      const credita = CREDITA.has(cfop.slice(1));
      // ICMS: crédito do destacado (ou do Simples, vCredICMSSN); uso e consumo e demais sem crédito
      let bc = 0, aliq = 0, icms = 0;
      if (credita) {
        if (it.csosn) { if (it.vCredSN > 0) { bc = it.vProd - it.vDesc; aliq = it.pCredSN; icms = it.vCredSN; } }
        else { bc = it.vBC; aliq = it.pICMS; icms = it.vICMS; }
      }
      const cst = it.orig + (it.cst || "90");
      if (["1", "2", "3", "8"].includes(it.orig) === false && Math.abs(it.pICMS - 4) < 1e-6 && cfop[0] === "2") crit("CST_ORIGEM", `NF ${n.numero} item ${idx + 1}: alíquota interestadual de 4% com origem ${it.orig} (nacional) — confira com o fornecedor.`, n.id);
      // IPI: crédito na compra de matéria-prima com IPI destacado (CST 00); sem crédito, 49
      const credIpiIt = fin === "MP" && it.vIPI > 0;
      const cstIpi = credIpiIt ? "00" : "49";
      const vIpiCred = credIpiIt ? it.vIPI : 0;
      const vItem = it.vProd;
      linhas.push(["C170", String(idx + 1), cod, tx(it.xProd), v5(it.qCom), uXml, v2(vItem), v2(it.vDesc), "0", cst, cfop, "", v2(bc), v2(aliq), v2(icms),
        v2(it.vBCST), v2(it.pICMSST), v2(it.vICMSST), "0", cstIpi, "", v2(credIpiIt ? it.vBCIPI : 0), v2(credIpiIt ? it.pIPI : 0), v2(vIpiCred),
        "", "", "", "", "", "", "", "", "", "", "", "", "", ""]);
      const k = `${cst}|${cfop}|${aliq}`;
      const g = grupos.get(k) || { cst, cfop, aliq, opr: 0, bc: 0, icms: 0, bcst: 0, st: 0, red: 0, ipi: 0 };
      g.opr += it.vProd - it.vDesc + it.vFrete + it.vSeg + it.vOutro + it.vIPI + it.vICMSST;
      g.bc += bc; g.icms += icms; g.bcst += it.vBCST; g.st += it.vICMSST; g.ipi += vIpiCred;
      grupos.set(k, g);
      totBc += bc; totIcms += icms; totBcSt += it.vBCST; totSt += it.vICMSST; totIpi += vIpiCred;
      somaE510(cfop, cstIpi, it.vProd - it.vDesc + it.vFrete + it.vSeg + it.vOutro + it.vIPI, credIpiIt ? it.vBCIPI : 0, vIpiCred);
    });
    const gs = [...grupos.values()];
    const dif = r2(x.tot.vNF - gs.reduce((s, g) => s + r2(g.opr), 0));
    if (gs.length && Math.abs(dif) <= 0.05) gs.sort((a, b) => b.opr - a.opr)[0].opr += dif;
    else if (Math.abs(dif) > 0.05) crit("TOTAL", `NF de entrada ${n.numero}: itens (${v2(x.tot.vNF - dif)}) ≠ total da nota (${v2(x.tot.vNF)}).`, n.id);
    C.push(["C100", "0", "1", cp, x.mod || "55", "00", x.serie, x.nNF, x.chave, dt(x.dhEmi), dt(dE), v2(x.tot.vNF), x.temDup ? "1" : x.semPag ? "2" : "0",
      v2(x.tot.vDesc), "0,00", v2(x.tot.vProd), x.modFrete, v2(x.tot.vFrete), v2(x.tot.vSeg), v2(x.tot.vOutro), v2(totBc), v2(totIcms), v2(totBcSt), v2(totSt), v2(totIpi), "", "", "", ""]);
    C.push(...linhas);
    for (const g of gs) { C.push(["C190", g.cst, g.cfop, v2(g.aliq), v2(g.opr), v2(g.bc), v2(g.icms), v2(g.bcst), v2(g.st), v2(g.red), v2(g.ipi), ""]); cred += r2(g.icms); }
    credIpi += totIpi;
  }

  // --- CT-e de frete tomado (D100 + D190) ---
  for (const n of ctes) {
    if (String(n.motivo || "").includes("outro tomador")) continue;   // frete pago por outro tomador: não é nosso
    if (!n.xml) { crit("SEM_XML", `CT-e ${n.numero}: sem XML no sistema — fora do SPED.`, n.id); continue; }
    const x = lerCte(n.xml);
    if (!x) { crit("XML", `CT-e ${n.numero}: XML inválido.`, n.id); continue; }
    const fr = await prisma.freteCte.findUnique({ where: { fiscalNotaId: n.id }, select: { tipo: true } }).catch(() => null);
    const cp = addPart(x.emit);
    const cfop = (x.ufIni && x.ufIni !== emp.uf ? "2" : "1") + "352";   // indústria: aquisição de serviço de transporte
    const credita = ["00", "20", "90"].includes(x.cst) && x.vICMS > 0;
    const bc = credita ? x.vBC : 0, aliq = credita ? x.pICMS : 0, icms = credita ? x.vICMS : 0;
    D.push(["D100", "0", "1", cp, "57", "00", x.serie, "", x.nCT, x.chave, dt(x.dhEmi), dt(dataEntrada(n)), x.tpCTe, "", v2(x.vTPrest), v2(x.vTPrest - x.vRec > 0 ? x.vTPrest - x.vRec : 0),
      fr?.tipo === "ENTREGA" ? "0" : "1", v2(x.vTPrest), v2(bc), v2(icms), v2(credita ? 0 : x.vTPrest), "", "", x.cMunIni, x.cMunFim]);
    D.push(["D190", "0" + x.cst, cfop, v2(aliq), v2(x.vTPrest), v2(bc), v2(icms), "0,00", ""]);
    cred += r2(icms);
  }

  // --- Bloco 0 ---
  const R0 = [];
  const versao = versaoLeiaute(ano);
  R0.push(["0000", versao, "0", dt(ini), dt(fim), tx(emp.nome, 100), so(emp.cnpj), "", emp.uf, so(emp.ie), so(emp.codMun), tx(emp.im), "", emp.perfil, emp.ativ]);
  R0.push(["0001", "0"]);
  if (emp.ativ === "0") R0.push(["0002", emp.clasInd]);
  R0.push(["0005", tx(emp.fantasia, 60), so(emp.cep), tx(emp.end, 60), tx(emp.num, 10), tx(emp.compl, 60), tx(emp.bairro, 60), so(emp.fone), "", tx(emp.email)]);
  R0.push(["0100", tx(cont.nome, 100), so(cont.cpf), tx(cont.crc, 15), so(cont.cnpj), so(cont.cep), tx(cont.end, 60), tx(cont.num, 10), tx(cont.compl, 60), tx(cont.bairro, 60),
    so(cont.fone), so(cont.fax), tx(cont.email), so(cont.codMun)]);
  for (const p of [...part.values()].sort((a, b) => a.doc.localeCompare(b.doc))) {
    if (!p.codMun) crit("PARTICIPANTE", `${p.nome}: município sem código IBGE no XML.`);
    R0.push(["0150", p.doc, p.nome, p.pais || "1058", p.cnpj, p.cnpj ? "" : p.cpf, p.ie && p.ie !== "0" ? p.ie : "", p.codMun, "", p.end, p.num, p.compl, p.bairro]);
  }
  // v1246 — Bloco K (leiaute restrito aos saldos, K010 = 2): K200 com o estoque de matéria-prima do ERP no fim do período
  const K = [];
  if (opcoes.blocoK) {
    const NCM_CAT = { MALHA: "60063200", TECIDO: "54075200", AVIAMENTO: "96071900" };
    const sald = await prisma.estoqueSaldo.groupBy({ by: ["artigoId"], _sum: { saldo: true } }).catch(() => []);
    const ids = sald.filter((x) => Number(x._sum.saldo) > 0.0005).map((x) => x.artigoId);
    const arts = ids.length ? await prisma.artigo.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true, cor: true, unidade: true, categoria: true } }) : [];
    const porId = Object.fromEntries(arts.map((a) => [a.id, a]));
    const provisorios = [];
    K.push(["K010", "2"], ["K100", dt(ini), dt(fim)]);
    let nK = 0;
    for (const x of sald) {
      const a = porId[x.artigoId]; const q = Number(x._sum.saldo);
      if (!a || !(q > 0.0005) || a.categoria === "OUTROS") continue;
      const cod = `A${a.id}`;
      const ja = itensCad.get(cod);
      const ncm = ja?.ncm || NCM_CAT[a.categoria] || "";
      if (!ja?.ncm) provisorios.push(cod);
      const u = unid(a.unidade === "M" ? "MT" : a.unidade);
      if (!ja) { unids.add(u); itensCad.set(cod, { cod, descr: tx(`${a.nome}${a.cor ? ` ${a.cor}` : ""}`, 200), u, tipo: "01", ncm }); }
      K.push(["K200", dt(fim), cod, (Math.round(q * 1000) / 1000).toFixed(3).replace(".", ","), "0", ""]);
      nK++;
    }
    crit("BLOCO_K", `Bloco K (K010 = 2, só saldos) · matéria-prima (01): ${nK} item(ns) com o saldo atual do estoque do ERP (malha, tecido e aviamento).${provisorios.length ? ` ${provisorios.length} sem NCM de nota no mês: NCM provisório pela categoria.` : ""}`);
    // v1251 — produto em processo (03) e acabado (04): OPs do PCP + peças prontas em estoque; facção/silk = produção interna (IND_EST 0)
    try {
      const { estoqueProducao } = await import("@/lib/spedEstoque");
      const cfgEst = await config("SPED|ESTOQUE", { depositos: ["SEDE", "LOJA", "ML"] });
      const ep = await estoqueProducao({ depositos: cfgEst.depositos });
      for (const [tipo, l] of [["03", ep.processo], ["04", ep.acabado]]) for (const x of l) {
        if (!itensCad.has(x.cod)) { unids.add("PC"); itensCad.set(x.cod, { cod: x.cod, descr: tx(x.descr, 200), u: "PC", tipo, ncm: x.ncm || "61091000" }); }
        K.push(["K200", dt(fim), x.cod, String(x.qtd) + ",000", "0", ""]);
      }
      const pc = (l) => l.reduce((a, x) => a + x.qtd, 0);
      crit("BLOCO_K", `Produto em processo (03): ${ep.processo.length} item(ns), ${pc(ep.processo)} peça(s) das OPs em corte, personalização, costura/facção e expedição. Produto acabado (04): ${ep.acabado.length} item(ns), ${pc(ep.acabado)} peça(s) — concluídas no PCP e não faturadas + peças prontas em estoque (${ep.pecasProntas} item(ns): ${cfgEst.depositos.join(", ")}). Facção e silk como produção interna (estoque próprio).`);
      for (const a of ep.avisos) crit("PENDENTE", a);
    } catch (e) { crit("PENDENTE", `Bloco K: não foi possível montar em processo/acabado (${e.message}).`); }
    crit("PENDENTE", "K200 é a posição do estoque no momento em que o arquivo é gerado: para o mês fechado, gere no último dia útil ou no dia 1º. Custos (Bloco H, inventário de 31/12) entram quando os custos forem informados.");
  }
  for (const u of [...unids].sort()) R0.push(["0190", u, UNID_DESCR[u] || u]);
  for (const it of [...itensCad.values()].sort((a, b) => a.cod.localeCompare(b.cod))) R0.push(["0200", it.cod, it.descr, "", "", it.u, it.tipo, it.ncm, "", "", "", "", ""]);
  if (usaRet.n) R0.push(["0450", "RET", `REGIME ESPECIAL E-PTA-RE ${RET_NUM} - TTS/CONFECCOES (SEF/MG)`]);
  if (usaRet.obs) R0.push(["0460", "TTS", `VENDA COM CREDITO PRESUMIDO - RET ${RET_NUM} - DEBITO TRANSFERIDO PARA A SUB-APURACAO ${ret.indApur}`]);

  // --- Bloco E · apuração normal (v1238) ---
  deb = r2(deb); cred = r2(cred); sub.transf = r2(sub.transf); sub.opr = r2(sub.opr);
  const [aa, mm] = [ano, mes];
  const mesSeg = mm === 12 ? [aa + 1, 1] : [aa, mm + 1];
  const venc = `${String(ret.diaVenc).padStart(2, "0")}${String(mesSeg[1]).padStart(2, "0")}${mesSeg[0]}`;
  const mesRef = `${String(mm).padStart(2, "0")}${aa}`;
  const ajCredDoc = sub.transf;                                   // C197 estorno de débito (transferência) abate a apuração normal
  const sdNormal = r2(deb - cred - ajCredDoc);
  const recNormal = Math.max(0, sdNormal), credorNormal = Math.max(0, -sdNormal);
  const E = [["E001", "0"], ["E100", dt(ini), dt(fim)],
    ["E110", v2(deb), "0,00", "0,00", "0,00", v2(cred), v2(ajCredDoc), "0,00", "0,00", "0,00", v2(recNormal), "0,00", v2(recNormal), v2(credorNormal), "0,00"]];
  if (recNormal > 0) E.push(["E116", "000", v2(recNormal), venc, ret.codRecNormal, "", "", "", "ICMS APURACAO NORMAL", mesRef]);
  // --- Bloco 1 · sub-apuração do RET (1900/1910/1920/1921/1926) ---
  const R1 = [["1010", "N", "N", "N", "N", "N", "N", "N", "N", "N", "N", "N", "N", "N"]];
  const efetivo = r2(sub.opr * Number(ret.aliqEfetiva) / 100);
  const credPres = r2(Math.max(0, sub.transf - efetivo));
  const sdSub = r2(sub.transf - credPres);
  if (sub.docs) {
    R1.push(["1900", ret.indApur, `RET ${RET_NUM} - TTS CONFECCOES - CREDITO PRESUMIDO (RECOLHIMENTO EFETIVO ${ret.aliqEfetiva}%)`]);
    R1.push(["1910", dt(ini), dt(fim)]);
    R1.push(["1920", v2(sub.transf), "0,00", "0,00", "0,00", v2(credPres), "0,00", "0,00", v2(sdSub), "0,00", v2(sdSub), "0,00", "0,00"]);
    if (credPres > 0) R1.push(["1921", ret.codCredPres, `CREDITO PRESUMIDO RET ${RET_NUM} - ${ret.aliqEfetiva}% EFETIVO S/ ${v2(sub.opr)}`, v2(credPres)]);
    if (sdSub > 0) R1.push(["1926", "000", v2(sdSub), venc, ret.codRecRet, "", "", "", `ICMS INDUSTRIA TTD/TTS - RET ${RET_NUM}`, mesRef]);
  }
  crit("RET", `Apuração normal: débitos R$ ${v2(deb)} − créditos R$ ${v2(cred)} − transferido ao RET R$ ${v2(ajCredDoc)} = ${sdNormal >= 0 ? `a recolher R$ ${v2(recNormal)} (DAE ${ret.codRecNormal})` : `saldo credor R$ ${v2(credorNormal)}`}.`);
  crit("RET", `Sub-apuração ${ret.indApur} (RET): ${sub.docs} venda(s), operações R$ ${v2(sub.opr)}, débito transferido R$ ${v2(sub.transf)} − crédito presumido R$ ${v2(credPres)} (${ret.codCredPres}) = a recolher R$ ${v2(sdSub)} (${ret.aliqEfetiva}%, DAE ${ret.codRecRet}, venc. ${venc.slice(0, 2)}/${venc.slice(2, 4)}).`);
  crit("PENDENTE", "Saldo credor do mês anterior (E110 e 1920) sai zerado: os SPEDs do KM não têm apuração (Bloco E). Pedir à contadora o saldo credor do mês anterior para lançar.");
  if (!ret.lancarEstorno) crit("PENDENTE", `Estorno dos créditos de entrada (${ret.codEstorno}): sai por uma NF de estorno 5949 da Meridian para ela mesma no fechamento do mês, pela proporção das saídas beneficiadas (orientação da contadora, 30/11). O ERP ainda não gera essa nota: até lá, o saldo credor da apuração normal fica maior que o real.`);
  // v1243 — contadora (30/11): crédito presumido nas saídas beneficiadas = MG020002 (1921); bonificação sem crédito de ICMS
  crit("PENDENTE", `A confirmar com a contadora: livro ${ret.indApur} = IND_APUR_ICMS ${ret.indApur} ("Apuração 1") e débito transferido com ${ret.codTransfDeb}.`);
  E.push(["E500", "0", dt(ini), dt(fim)]);
  for (const x of [...e510.values()].sort((a, b) => a.cfop.localeCompare(b.cfop) || a.cst.localeCompare(b.cst))) E.push(["E510", x.cfop, x.cst, v2(x.cont), v2(x.bc), v2(x.ipi)]);
  debIpi = r2(debIpi); credIpi = r2(credIpi);
  const sdIpi = r2(debIpi - credIpi);
  E.push(["E520", "0,00", v2(debIpi), v2(credIpi), "0,00", "0,00", v2(Math.max(0, -sdIpi)), v2(Math.max(0, sdIpi))]);

  // --- montagem final com aberturas/encerramentos e Bloco 9 ---
  const blocos = [
    ["0", R0],
    ["B", []],
    ["C", C],
    ["D", D],
    ["E", E.slice(1)],
    ["G", []],
    ["H", []],
    ["K", K],
    ["1", R1],
  ];
  const regs = [];
  for (const [b, rs] of blocos) {
    if (b === "0") { regs.push(...rs.slice(0, 2)); regs.push(...rs.slice(2)); regs.push(["0990", String(rs.length + 1)]); continue; }
    const tem = rs.length > 0 && !(b === "1" && false);
    regs.push([`${b}001`, b === "B" ? "1" : tem ? "0" : "1"]);
    regs.push(...rs);
    regs.push([`${b}990`, String(rs.length + 2)]);
  }
  // 0001 vem logo depois do 0000 (já está); 9900 conta cada tipo de registro
  const cont9 = new Map();
  for (const r of regs) cont9.set(r[0], (cont9.get(r[0]) || 0) + 1);
  const r9 = [["9001", "0"]];
  const tipos = [...cont9.keys(), "9001", "9900", "9990", "9999"];
  for (const t of tipos) r9.push(["9900", t, t === "9900" ? String(tipos.length) : String(cont9.get(t) || 1)]);
  r9.push(["9990", String(r9.length + 2)]);
  regs.push(...r9);
  regs.push(["9999", String(regs.length + 1)]);
  const texto = regs.map((r) => `|${r.join("|")}|`).join("\r\n") + "\r\n";

  return {
    competencia, versao, texto, criticas,
    // v1241 — documentos de entrada do mês (para o ZIP dos XMLs que faltam no SPED guardado)
    entradasDocs: entradasDb.filter((n) => n.xml).map((n) => ({ chave: n.chave, numero: n.numero, modelo: n.modelo, parceiro: n.parceiro, xml: n.xml })),
    resumo: {
      saidas: saidasDb.length, entradas: nfesEnt.length, porOrigem: nfesEnt.reduce((m, n) => ({ ...m, [n.origem]: (m[n.origem] || 0) + 1 }), {}),
      datasDoArquivoGuardado: Object.keys(datasKm).length, ctes: ctes.length, participantes: part.size, itens: itensCad.size, linhas: regs.length,
      icmsDebitos: deb, icmsCreditos: cred, ipiDebitos: debIpi, ipiCreditos: credIpi,
      ret: { vendas: sub.docs, operacoes: sub.opr, debitoTransferido: sub.transf, creditoPresumido: credPres, recolherRet: sdSub, recolherNormal: recNormal, saldoCredorNormal: credorNormal },
      contagem: Object.fromEntries([...cont9.entries()].filter(([k]) => /^(0150|0200|C100|C170|C190|D100)$/.test(k))),
    },
  };
}

// texto → bytes Latin-1 (o que não cabe vira "?")
export function latin1(texto) {
  const b = Buffer.alloc(texto.length);
  for (let i = 0; i < texto.length; i++) { const c = texto.charCodeAt(i); b[i] = c < 256 ? c : 63; }
  return b;
}

// ---------- comparação com outro SPED (ex.: o do KM) ----------
// lê C100/C190/D100 de um arquivo EFD e compara nota a nota pela chave
export function lerResumoEfd(texto) {
  const docs = new Map();
  let atual = null;
  const n = (s) => Number(String(s || "0").replace(",", ".")) || 0;
  for (const l of String(texto).split(/\r?\n/)) {
    const f = l.split("|");
    if (f[1] === "C100") { atual = { tipo: "NF-e", oper: f[2] === "0" ? "ENTRADA" : "SAIDA", numero: f[8], chave: f[9], sit: f[6], vlDoc: n(f[12]), icms: n(f[22]), ipi: n(f[25]), cfops: new Set() }; if (f[9]) docs.set(f[9], atual); }
    else if (f[1] === "C190" && atual) atual.cfops.add(f[3]);
    else if (f[1] === "D100") { atual = { tipo: "CT-e", oper: f[2] === "0" ? "ENTRADA" : "SAIDA", numero: f[9], chave: f[10], sit: f[6], vlDoc: n(f[15]), icms: n(f[20]), ipi: 0, cfops: new Set() }; if (f[10]) docs.set(f[10], atual); }
    else if (f[1] === "D190" && atual) atual.cfops.add(f[3]);
  }
  return docs;
}
export function compararEfd(nosso, outro) {
  const a = lerResumoEfd(nosso), b = lerResumoEfd(outro);
  const so = [], soOutro = [], dif = [];
  const fmt = (x) => ({ tipo: x.tipo, oper: x.oper, numero: x.numero, chave: x.chave, vlDoc: r2(x.vlDoc), icms: r2(x.icms), cfops: x.sit === "02" ? "CANCELADA" : [...x.cfops].join(",") });
  for (const [k, x] of a) {
    const y = b.get(k);
    if (!y) { so.push(fmt(x)); continue; }
    const d = [];
    if (Math.abs(x.vlDoc - y.vlDoc) > 0.009) d.push(`valor ${v2(y.vlDoc)} → ${v2(x.vlDoc)}`);
    if (Math.abs(x.icms - y.icms) > 0.009) d.push(`ICMS ${v2(y.icms)} → ${v2(x.icms)}`);
    const ca = [...x.cfops].sort().join(","), cb = [...y.cfops].sort().join(",");
    if (ca !== cb) d.push(`CFOP ${cb} → ${ca}`);
    if (x.sit !== y.sit) d.push(`situação ${y.sit} → ${x.sit}`);
    if (d.length) dif.push({ ...fmt(x), diferencas: d });
  }
  for (const [k, y] of b) if (!a.has(k)) soOutro.push(fmt(y));
  const tot = (m, oper, campo) => r2([...m.values()].filter((x) => x.oper === oper && x.sit !== "02").reduce((s, x) => s + x[campo], 0));
  return {
    totais: {
      nosso: { docs: a.size, entradas: tot(a, "ENTRADA", "vlDoc"), saidas: tot(a, "SAIDA", "vlDoc"), icmsEntradas: tot(a, "ENTRADA", "icms"), icmsSaidas: tot(a, "SAIDA", "icms") },
      outro: { docs: b.size, entradas: tot(b, "ENTRADA", "vlDoc"), saidas: tot(b, "SAIDA", "vlDoc"), icmsEntradas: tot(b, "ENTRADA", "icms"), icmsSaidas: tot(b, "SAIDA", "icms") },
    },
    soNoErp: so, soNoOutro: soOutro, diferentes: dif,
  };
}

// datas de entrada (DT_E_S / DT_A_P) das entradas de um SPED já entregue, por chave
export function datasEntradaEfd(texto) {
  const m = {};
  for (const l of String(texto).split(/\r?\n/)) {
    const f = l.split("|");
    const d = f[1] === "C100" && f[2] === "0" ? f[12] : f[1] === "D100" && f[2] === "0" ? f[12] : null;
    const ch = f[1] === "C100" ? f[9] : f[1] === "D100" ? f[10] : null;
    if (ch && /^\d{8}$/.test(d || "")) m[ch] = `${d.slice(4)}-${d.slice(2, 4)}-${d.slice(0, 2)}`;
  }
  return m;
}
