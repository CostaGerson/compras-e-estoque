// v1756 — aditivo de prazo e termo de quitação do mútuo em .docx, no padrão dos modelos da Meridian (Calibri 10, A4).
// Só texto fixo aqui: nomes, documentos e valores vêm do contrato (FinContrato.partes).
import { zipSync, strToU8 } from "fflate";

const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const dataExt = (s) => { const [a, m, d] = String(s).slice(0, 10).split("-"); return `${d === "01" ? "1º" : d} de ${MES[Number(m) - 1]} de ${a}`; };
const U = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const D = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const C = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
const ate999 = (n) => { if (n === 100) return "cem"; const p = []; if (n >= 100) p.push(C[Math.floor(n / 100)]); const r = n % 100; if (r) p.push(r < 20 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ` e ${U[r % 10]}` : "")); return p.join(" e "); };
function inteiroExt(n) {
  const mi = Math.floor(n / 1e6), mil = Math.floor((n % 1e6) / 1000), r = n % 1000, p = [];
  if (mi) p.push(`${ate999(mi)} ${mi > 1 ? "milhões" : "milhão"}`);
  if (mil) p.push(mil === 1 ? "mil" : `${ate999(mil)} mil`);
  if (r) p.push(ate999(r));
  if (p.length < 2) return p[0] || "zero";
  const ult = p.pop(); return `${p.join(", ")}${r && (r < 100 || r % 100 === 0) || !r ? " e " : ", "}${ult}`;
}
export function valorExt(v) {
  const c = Math.round(Number(v) * 100), i = Math.floor(c / 100), k = c % 100;
  const t = `${inteiroExt(i)}${i >= 1e6 && i % 1e6 === 0 ? " de" : ""} ${i === 1 ? "real" : "reais"}`;
  return k ? `${t} e ${inteiroExt(k)} ${k === 1 ? "centavo" : "centavos"}` : t;
}
const moeda = (v) => `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* ---------- docx mínimo ---------- */
const esc = (s) => String(s ?? "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// **negrito** dentro do texto
const runs = (t) => String(t).split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((x) => { const b = x.startsWith("**"); return `<w:r><w:rPr>${b ? "<w:b/>" : ""}<w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t xml:space="preserve">${esc(b ? x.slice(2, -2) : x).replace(/R\$ (?=\d)/g, "R$\u00a0").replace(/(\d)-(?=\d{2}\b)/g, '$1</w:t><w:noBreakHyphen/><w:t xml:space="preserve">')}</w:t></w:r>`; }).join("");
const pX = (t, { jc = "both", antes = 0, depois = 140, junto = false } = {}) => `<w:p><w:pPr>${junto ? "<w:keepNext/>" : ""}<w:spacing w:before="${antes}" w:after="${depois}" w:line="264" w:lineRule="auto"/><w:jc w:val="${jc}"/></w:pPr>${t ? runs(t) : ""}</w:p>`;
const cel = (a, antes) => `<w:tc><w:tcPr><w:tcW w:w="4252" w:type="dxa"/></w:tcPr>${a ? pX("_______________________________", { jc: "center", depois: 0, antes, junto: true }) + a.map((t, i) => pX(t, { jc: "center", depois: 0, junto: i < a.length - 1 })).join("") : pX("", {})}</w:tc>`;
function assinaturasX(l, antes = 400) {
  let t = "";
  for (let i = 0; i < l.length; i += 2) t += `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cel(l[i], antes)}${cel(l[i + 1], antes)}</w:tr>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="8504" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4252"/><w:gridCol w:w="4252"/></w:tblGrid>${t}</w:tbl>`;
}
// o Word exige um parágrafo depois da tabela: de 1 pt, para não empurrar a página
const FIM = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';
const p = (t, o = {}) => [{ t, ...o }];
const assinaturas = (l, antes = 400) => [{ sig: l, antes }];
const paraDocx = (bl) => bl.map((b) => (b.sig ? assinaturasX(b.sig, b.antes) : b.fim ? FIM : pX(b.t, b))).join("");
function montar(blocos, titulo) {
  const corpo = paraDocx(blocos);
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const f = {
    "[Content_Types].xml": `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    "_rels/.rels": `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "docProps/core.xml": `${X}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(titulo)}</dc:title><dc:creator>Meridian</dc:creator></cp:coreProperties>`,
    "word/styles.xml": `${X}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    "word/document.xml": `${X}<w:document ${W}><w:body>${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)]))));
}

/* ---------- textos ---------- */
const up = (s) => String(s || "").toUpperCase();
const fem = (x) => x?.genero === "F";
const primeiro = (n) => up(n).split(" ")[0];
function conferir(c) {
  const x = c.partes || {}, falta = [];
  for (const [k, r] of [["mutuante", "mutuante"], ["mutuario", "mutuário"]]) if (!x[k]?.nome || !x[k]?.doc || !x[k]?.texto) falta.push(`dados do ${r}`);
  if (!x.firmadoEm) falta.push("data do contrato");
  if (falta.length) throw new Error(`Preencha antes: ${falta.join(", ")}.`);
  return x;
}
const tituloContrato = (x) => x.titulo || "Contrato de Mútuo";
const preambulo = (x, c, oQue) => `Pelo presente instrumento particular, de um lado **${up(x.mutuante.nome)}**, ${x.mutuante.texto}, doravante ${fem(x.mutuante) ? "denominada" : "denominado"} simplesmente **MUTUANTE**; e, de outro lado, **${up(x.mutuario.nome)}**, ${x.mutuario.texto}, doravante ${fem(x.mutuario) ? "denominada" : "denominado"} simplesmente **${fem(x.mutuario) ? "MUTUÁRIA" : "MUTUÁRIO"}**, ${oQue} ao ${tituloContrato(x)} firmado em **${dataExt(x.firmadoEm)}**, no valor de **${moeda(c.capital)} (${valorExt(c.capital)})**, mediante as cláusulas seguintes:`;
const assina = (x) => [[`**${up(x.mutuante.nome)}**`, `CPF: ${x.mutuante.doc}`, "MUTUANTE"], [`**${up(x.mutuario.nome)}**`, `CPF: ${x.mutuario.doc}`, fem(x.mutuario) ? "MUTUÁRIA" : "MUTUÁRIO"]];
const testem = (x) => ((x.testemunhas || []).length ? [...p("", { depois: 0, junto: true }), ...assinaturas(x.testemunhas.map((t) => [`**${up(t.nome)}**`, `CPF: ${t.doc}`, "TESTEMUNHA"]), 160)] : []);
const ORD = ["", "PRIMEIRA", "SEGUNDA", "TERCEIRA", "QUARTA", "QUINTA", "SEXTA"];

// c = { nome, op, capital, vencimento, partes }, numero = nº do aditivo, novo/assinatura = AAAA-MM-DD
export function docxAditivo(c, { numero = 1, novo, assinatura }) {
  const x = conferir(c), mr = fem(x.mutuario) ? "MUTUÁRIA" : "MUTUÁRIO", erro = x.vencErrado || null;
  if (!erro && !c.vencimento) throw new Error("O contrato está sem vencimento.");
  if (novo <= (erro?.desde || c.vencimento)) throw new Error("O novo vencimento precisa ser depois do atual.");
  const vencido = !erro && c.vencimento < assinatura, desde = erro?.desde || c.vencimento, cl = [];
  cl.push(["DO OBJETO", ["O presente aditivo tem por objeto a prorrogação do prazo de pagamento previsto na Cláusula Segunda do contrato original."]]);
  cl.push(["DO NOVO PRAZO", [erro
    ? `Constou da Cláusula Segunda do contrato original, por erro material, o vencimento em ${dataExt(erro.constou)}, data anterior à própria assinatura do contrato. As partes retificam essa data e ajustam que o vencimento da obrigação de restituição do valor mutuado passa a ser em **${dataExt(novo)}**, mantidas a forma de pagamento e as demais condições pactuadas.`
    : `Fica ajustado que o vencimento da obrigação de restituição do valor mutuado, ${numero > 1 ? "atualmente fixado, por aditivo anterior," : "originalmente fixado"} em ${dataExt(c.vencimento)}, passa a ser em **${dataExt(novo)}**, mantidas a forma de pagamento e as condições pactuadas.`]]);
  cl.push(["DA VALIDADE DAS CONDIÇÕES", [
    erro ? `Ainda que o presente aditivo seja assinado em data posterior, as partes reconhecem que as condições nele previstas são válidas e produzem efeitos desde **${dataExt(desde)}**, data de assinatura do contrato original.`
    : vencido ? `O presente aditivo é assinado após o vencimento de ${dataExt(c.vencimento)}. Ainda assim, as partes reconhecem que as condições nele previstas são válidas e produzem efeitos desde **${dataExt(desde)}**, sem interrupção da vigência do contrato.`
    : `Ainda que a assinatura de qualquer das partes ocorra após ${dataExt(c.vencimento)}, as partes reconhecem que as condições previstas neste aditivo são válidas e produzem efeitos desde **${dataExt(desde)}**, sem interrupção da vigência do contrato.`,
    `Em razão disso, não se caracteriza mora ou inadimplência ${fem(x.mutuario) ? "da" : "do"} ${mr} quanto à restituição do valor mutuado no período entre essa data e a assinatura deste aditivo.`]]);
  if (x.cpfErrado) cl.push(["DA RETIFICAÇÃO", [`O CPF ${fem(x.mutuante) ? "da" : "do"} MUTUANTE é ${x.mutuante.doc}, como consta da qualificação do contrato original, ficando retificado o número diverso indicado no campo de assinatura daquele instrumento.`]]);
  cl.push(["DA RATIFICAÇÃO", [`Permanecem inalteradas e plenamente ratificadas todas as demais cláusulas e condições do contrato original${numero > 1 ? " e do aditivo anterior" : ""}, inclusive ${x.juros ? "juros remuneratórios, " : ""}garantias, penalidades e foro.`]]);
  const tit = `${numero > 1 ? `${numero}º ` : ""}ADITIVO - ${primeiro(x.mutuante.nome)} X ${primeiro(x.mutuario.nome)}${c.op ? ` - OP ${String(c.op).padStart(2, "0")}` : ""}`;
  const corpo = [...p(`**${tit}**`, { jc: "center", depois: 200 }), ...p(`**${numero > 1 ? `${numero}º ` : ""}ADITIVO CONTRATUAL AO CONTRATO DE MÚTUO**`),
    ...p(preambulo(x, c, "resolvem celebrar o presente **ADITIVO CONTRATUAL**")),
    ...cl.flatMap(([t, ps], i) => [...p(`**CLÁUSULA ${ORD[i + 1]} – ${t}**`, { antes: 80, depois: 60, junto: true }), ...ps.flatMap((y) => p(y))]),
    ...p("E, por estarem assim justos e acordados, assinam o presente aditivo em duas vias de igual teor e forma.", { antes: 80 }),
    ...p(`Belo Horizonte, ${dataExt(assinatura)}`, { jc: "center", antes: 80, depois: 0, junto: true }), ...assinaturas(assina(x)), ...testem(x)  , { fim: 1 }];
  return { nome: `Aditivo ${numero} - ${c.nome.replace(/\s*-\s*(GIRO|ARREMATE W3)\s*$/i, "")} - ate ${novo.split("-").reverse().join("-")}.docx`, buf: montar(corpo, tit), blocos: corpo, titulo: tit };
}

// v1786 — vários mútuos entre as mesmas partes viram um só, com um vencimento. l = [{ nome, op, capital, deposito, vencimento, partes, assinado }]
// juros = { taxa, dia } escreve a taxa no termo; sem ele, fica o que já foi ajustado em cada mútuo
export function docxConsolidacao(l, { nome, op, novo, assinatura, juros = null }) {
  if (l.length < 2) throw new Error("Escolha pelo menos dois mútuos.");
  const xs = l.map(conferir), x = xs[0], dig = (s) => String(s || "").replace(/\D/g, "");
  if (xs.some((y) => dig(y.mutuante.doc) !== dig(x.mutuante.doc) || dig(y.mutuario.doc) !== dig(x.mutuario.doc))) throw new Error("Só dá para consolidar mútuos com o mesmo mutuante e o mesmo mutuário.");
  if (l.some((c) => !c.vencimento || !c.deposito)) throw new Error("Há operação sem data de depósito ou sem vencimento.");
  if (l.some((c) => novo <= c.vencimento) || novo <= assinatura) throw new Error("O novo vencimento precisa ser depois dos atuais.");
  const total = Math.round(l.reduce((s, c) => s + Number(c.capital) * 100, 0)) / 100, mr = fem(x.mutuario) ? "MUTUÁRIA" : "MUTUÁRIO", ao = fem(x.mutuario) ? "à" : "ao", o2 = (n) => `OP ${String(n).padStart(2, "0")}`;
  const falta = l.some((c) => !c.assinado), tx = juros ? String(juros.taxa).replace(".", ",") : null;
  const cl = [
    ["DA CONSOLIDAÇÃO", [`As partes reconhecem os mútuos abaixo, cujos valores já foram entregues ${ao} ${mr}, e os reúnem em uma única obrigação, no valor total de **${moeda(total)} (${valorExt(total)})**:`,
      ...l.map((c, i) => `${String.fromCharCode(97 + i)}) **${o2(c.op)}**: ${moeda(c.capital)}, com depósito em ${dataExt(c.deposito)} e vencimento em ${dataExt(c.vencimento)}${c.assinado ? `, objeto do ${tituloContrato(xs[i])} firmado em ${dataExt(xs[i].firmadoEm)}` : ", sem contrato assinado até esta data"}${i < l.length - 1 ? ";" : "."}`),
      ...(falta ? ["Os mútuos sem contrato assinado ficam formalizados por este termo."] : [])]],
    ["DO NOVO PRAZO", [`O valor consolidado será restituído ${fem(x.mutuante) ? "à" : "ao"} MUTUANTE até **${dataExt(novo)}**, data que substitui os vencimentos indicados na Cláusula Primeira.`]],
    ["DOS JUROS", [juros ? `Sobre o valor consolidado incidem juros remuneratórios de **${tx}% ao mês**, equivalentes a **${moeda(Math.round(total * juros.taxa) / 100)}** mensais, pagos todo dia ${juros.dia}, até a restituição do valor.` : "A consolidação não altera as condições de remuneração já ajustadas entre as partes para cada mútuo."]],
    ["DA VALIDADE DAS CONDIÇÕES", [`As condições deste termo produzem efeitos desde o vencimento de cada mútuo, quando anterior à assinatura, sem interrupção da vigência. Não se caracteriza mora ou inadimplência ${fem(x.mutuario) ? "da" : "do"} ${mr} quanto à restituição dos valores nesse período.`]],
    ["DA RATIFICAÇÃO", ["A consolidação não representa quitação nem novação das obrigações. Permanecem ratificadas as demais cláusulas dos contratos assinados, inclusive garantias, penalidades e foro, que passam a valer para o valor consolidado."]],
  ];
  const tit = `TERMO DE CONSOLIDAÇÃO - ${primeiro(x.mutuante.nome)} X ${primeiro(x.mutuario.nome)} - ${o2(op)}`;
  const qual = (y) => `**${up(y.nome)}**, ${y.texto}, doravante ${fem(y) ? "denominada" : "denominado"} simplesmente`;
  const corpo = [...p(`**${tit}**`, { jc: "center", depois: 160 }), ...p("**TERMO DE CONSOLIDAÇÃO E ADITIVO DE PRAZO DE CONTRATOS DE MÚTUO**"),
    ...p(`Pelo presente instrumento particular, de um lado ${qual(x.mutuante)} **MUTUANTE**; e, de outro lado, ${qual(x.mutuario)} **${mr}**, resolvem celebrar o presente **TERMO DE CONSOLIDAÇÃO E ADITIVO DE PRAZO**, mediante as cláusulas seguintes:`),
    ...cl.flatMap(([t, ps], i) => [...p(`**CLÁUSULA ${ORD[i + 1]} – ${t}**`, { antes: 60, depois: 60, junto: true }), ...ps.flatMap((y) => p(y, { depois: 100 }))]),
    ...p("E, por estarem assim justos e acordados, assinam o presente termo em duas vias de igual teor e forma.", { antes: 60 }),
    ...p(`Belo Horizonte, ${dataExt(assinatura)}`, { jc: "center", antes: 60, depois: 0, junto: true }), ...assinaturas(assina(x)), ...testem(x), { fim: 1 }];
  return { nome: `Termo de consolidacao - ${nome.replace(/\s*-\s*(GIRO|ARREMATE W3)\s*$/i, "")} - ate ${novo.split("-").reverse().join("-")}.docx`, buf: montar(corpo, tit), blocos: corpo, titulo: tit };
}

// ressalva = data em que ainda vencem os juros: a quitação fica só do principal até lá
export function docxQuitacao(c, { data, ressalva = null }) {
  const x = conferir(c), mr = fem(x.mutuario) ? "MUTUÁRIA" : "MUTUÁRIO", o = fem(x.mutuante) ? "A" : "O", ao = fem(x.mutuario) ? "à" : "ao", pelo = fem(x.mutuario) ? "pela" : "pelo";
  const tit = `TERMO DE QUITAÇÃO - ${primeiro(x.mutuante.nome)} X ${primeiro(x.mutuario.nome)}${c.op ? ` - OP ${String(c.op).padStart(2, "0")}` : ""}`;
  const cl = [
    ["DO PAGAMENTO", [`${o} MUTUANTE declara ter recebido ${fem(x.mutuario) ? "da" : "do"} ${mr}, em **${dataExt(data)}**, a quantia de **${moeda(c.capital)} (${valorExt(c.capital)})**, correspondente à restituição integral do valor mutuado.`]],
    ["DA QUITAÇÃO", [ressalva
      ? `Com o recebimento, ${o.toLowerCase()} MUTUANTE dá ${ao} ${mr} plena, geral e irrevogável quitação do valor principal do contrato e de seus aditivos, ressalvados apenas os juros já ajustados entre as partes, com pagamento em **${dataExt(ressalva)}**. Pagos esses juros, nada mais será devido, a qualquer título.`
      : `Com o recebimento, ${o.toLowerCase()} MUTUANTE dá ${ao} ${mr} plena, geral e irrevogável quitação do contrato e de seus aditivos, nada mais tendo a reclamar, a qualquer título, inclusive principal, juros, multa e correção monetária.`]],
    ...(x.promissoria ? [["DA NOTA PROMISSÓRIA", [`${o} MUTUANTE devolve neste ato, devidamente inutilizada, a Nota Promissória emitida ${pelo} ${mr} em garantia do contrato, que perde qualquer efeito.`]]] : []),
  ];
  const corpo = [...p(`**${tit}**`, { jc: "center", depois: 200 }), ...p("**TERMO DE QUITAÇÃO DE CONTRATO DE MÚTUO**"),
    ...p(preambulo(x, c, "firmam o presente **TERMO DE QUITAÇÃO** relativo")),
    ...cl.flatMap(([t, ps], i) => [...p(`**CLÁUSULA ${ORD[i + 1]} – ${t}**`, { antes: 80, depois: 60, junto: true }), ...ps.flatMap((y) => p(y))]),
    ...p("E, por estarem assim justos e acordados, assinam o presente termo em duas vias de igual teor e forma.", { antes: 80 }),
    ...p(`Belo Horizonte, ${dataExt(data)}`, { jc: "center", antes: 80, depois: 0, junto: true }), ...assinaturas(assina(x)), ...testem(x)  , { fim: 1 }];
  return { nome: `Termo de quitacao - ${c.nome.replace(/\s*-\s*(GIRO|ARREMATE W3)\s*$/i, "")}.docx`, buf: montar(corpo, tit), blocos: corpo, titulo: tit };
}

/* ---------- o mesmo documento em PDF (abrir na tela e assinar pelo gov.br) ---------- */
export async function pdfDe(blocos, titulo) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create(); doc.setTitle(titulo); doc.setAuthor("Meridian");
  const F = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, MX = 85, MY = 62, SZ = 9.5, LH = 12.6, LW = W - 2 * MX, cor = rgb(0, 0, 0);
  const limpa = (t) => String(t).replace(/\u00a0/g, " ").replace(/[^\x20-\x7E\xA0-\xFF–—]/g, "");
  let pg = doc.addPage([W, H]), y = H - MY;
  const palavras = (t) => String(t || "").replace(/R\$ (?=\d)/g, "R$\u0001").split(/(\*\*[^*]+\*\*)/).filter(Boolean).flatMap((x) => { const b = x.startsWith("**"), q = b ? x.slice(2, -2) : x; return q.split(/( )/).filter((w) => w !== "").map((w) => ({ w: limpa(w.replace(/\u0001/g, " ")), f: b ? B : F, esp: w === " " })); });
  const larg = (x) => x.f.widthOfTextAtSize(x.w, SZ);
  // junta o que está grudado (ex.: negrito + vírgula) para não quebrar no meio
  const linhas = (t, max) => { const g = []; for (const x of palavras(t)) { if (x.esp) g.push(null); else if (!g.length || g[g.length - 1] === null) g.push([x]); else g[g.length - 1].push(x); }
    const tok = g.filter(Boolean).map((a) => ({ a, w: a.reduce((s, x) => s + larg(x), 0) })), esp = F.widthOfTextAtSize(" ", SZ), out = []; let l = [], w = 0;
    for (const k of tok) { if (l.length && w + esp + k.w > max) { out.push({ l, w }); l = []; w = 0; } w += (l.length ? esp : 0) + k.w; l.push(k); }
    if (l.length) out.push({ l, w }); return { out, esp }; };
  const linha = (ln, esp, x0, max, jc, ult) => { let x = x0 + (jc === "center" ? (max - ln.w) / 2 : 0); const e = jc === "both" && !ult && ln.l.length > 1 ? esp + (max - ln.w) / (ln.l.length - 1) : esp; for (const k of ln.l) { for (const q of k.a) { pg.drawText(q.w, { x, y: y - SZ, size: SZ, font: q.f, color: cor }); x += larg(q); } x += e; } };
  const altura = (b) => (b.fim ? 0 : b.sig ? Math.ceil(b.sig.length / 2) * (b.antes / 20 + LH * 4) : (b.antes || 0) / 20 + Math.max(1, linhas(b.t, LW).out.length) * LH + (b.depois ?? 140) / 20);
  blocos.forEach((b, i) => {
    if (b.fim) return;
    // "junto": não separa o título da cláusula nem a data das assinaturas
    let prec = b.sig ? altura(b) : Math.min(altura(b), LH * 3), k = i; while (blocos[k]?.junto && blocos[k + 1]) { k++; prec += blocos[k].sig ? altura(blocos[k]) : Math.min(altura(blocos[k]), LH * 2); }
    if (y - prec < MY) { pg = doc.addPage([W, H]); y = H - MY; }
    if (b.sig) { for (let n = 0; n < b.sig.length; n += 2) { y -= b.antes / 20 + LH; const topo = y; let fundo = y;
      [b.sig[n], b.sig[n + 1]].forEach((s, c) => { if (!s) return; const x0 = MX + c * (LW / 2); y = topo; pg.drawLine({ start: { x: x0 + 18, y }, end: { x: x0 + LW / 2 - 18, y }, thickness: 0.6, color: cor }); y -= 3; for (const t of s) { const { out, esp } = linhas(t, LW / 2 - 8); for (const ln of out) { linha(ln, esp, x0 + 4, LW / 2 - 8, "center", true); y -= LH; } } fundo = Math.min(fundo, y); }); y = fundo; } return; }
    y -= (b.antes || 0) / 20; const { out, esp } = linhas(b.t, LW);
    out.forEach((ln, n) => { if (y - LH < MY) { pg = doc.addPage([W, H]); y = H - MY; } linha(ln, esp, MX, LW, b.jc || "both", n === out.length - 1); y -= LH; });
    if (!out.length) y -= 2; y -= (b.depois ?? 140) / 20;
  });
  return Buffer.from(await doc.save());
}
