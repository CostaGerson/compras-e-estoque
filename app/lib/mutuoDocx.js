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
const p = (t, { jc = "both", antes = 0, depois = 140, junto = false } = {}) => `<w:p><w:pPr>${junto ? "<w:keepNext/>" : ""}<w:spacing w:before="${antes}" w:after="${depois}" w:line="264" w:lineRule="auto"/><w:jc w:val="${jc}"/></w:pPr>${t ? runs(t) : ""}</w:p>`;
const cel = (a, antes) => `<w:tc><w:tcPr><w:tcW w:w="4252" w:type="dxa"/></w:tcPr>${a ? p("_______________________________", { jc: "center", depois: 0, antes, junto: true }) + a.map((t, i) => p(t, { jc: "center", depois: 0, junto: i < a.length - 1 })).join("") : p("", {})}</w:tc>`;
function assinaturas(l, antes = 400) {
  let t = "";
  for (let i = 0; i < l.length; i += 2) t += `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cel(l[i], antes)}${cel(l[i + 1], antes)}</w:tr>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="8504" w:type="dxa"/><w:jc w:val="center"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4252"/><w:gridCol w:w="4252"/></w:tblGrid>${t}</w:tbl>`;
}
// o Word exige um parágrafo depois da tabela: de 1 pt, para não empurrar a página
const FIM = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';
function montar(corpo, titulo) {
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
const testem = (x) => ((x.testemunhas || []).length ? p("", { depois: 0, junto: true }) + assinaturas(x.testemunhas.map((t) => [`**${up(t.nome)}**`, `CPF: ${t.doc}`, "TESTEMUNHA"]), 160) : "");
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
  const corpo = p(`**${tit}**`, { jc: "center", depois: 200 }) + p(`**${numero > 1 ? `${numero}º ` : ""}ADITIVO CONTRATUAL AO CONTRATO DE MÚTUO**`)
    + p(preambulo(x, c, "resolvem celebrar o presente **ADITIVO CONTRATUAL**"))
    + cl.map(([t, ps], i) => p(`**CLÁUSULA ${ORD[i + 1]} – ${t}**`, { antes: 80, depois: 60, junto: true }) + ps.map((y) => p(y)).join("")).join("")
    + p("E, por estarem assim justos e acordados, assinam o presente aditivo em duas vias de igual teor e forma.", { antes: 80 })
    + p(`Belo Horizonte, ${dataExt(assinatura)}`, { jc: "center", antes: 80, depois: 0, junto: true }) + assinaturas(assina(x)) + testem(x) + FIM;
  return { nome: `Aditivo ${numero} - ${c.nome.replace(/\s*-\s*(GIRO|ARREMATE W3)\s*$/i, "")} - ate ${novo.split("-").reverse().join("-")}.docx`, buf: montar(corpo, tit) };
}

export function docxQuitacao(c, { data }) {
  const x = conferir(c), mr = fem(x.mutuario) ? "MUTUÁRIA" : "MUTUÁRIO", o = fem(x.mutuante) ? "A" : "O", ao = fem(x.mutuario) ? "à" : "ao", pelo = fem(x.mutuario) ? "pela" : "pelo";
  const tit = `TERMO DE QUITAÇÃO - ${primeiro(x.mutuante.nome)} X ${primeiro(x.mutuario.nome)}${c.op ? ` - OP ${String(c.op).padStart(2, "0")}` : ""}`;
  const cl = [
    ["DO PAGAMENTO", [`${o} MUTUANTE declara ter recebido ${fem(x.mutuario) ? "da" : "do"} ${mr}, em **${dataExt(data)}**, a quantia de **${moeda(c.capital)} (${valorExt(c.capital)})**, correspondente à restituição integral do valor mutuado.`]],
    ["DA QUITAÇÃO", [`Com o recebimento, ${o} MUTUANTE dá ${ao} ${mr} plena, geral e irrevogável quitação do contrato e de seus aditivos, nada mais tendo a reclamar, a qualquer título, inclusive principal, juros, multa e correção monetária.`.replace("recebimento, O ", "recebimento, o ").replace("recebimento, A ", "recebimento, a ")]],
    ...(x.promissoria ? [["DA NOTA PROMISSÓRIA", [`${o} MUTUANTE devolve neste ato, devidamente inutilizada, a Nota Promissória emitida ${pelo} ${mr} em garantia do contrato, que perde qualquer efeito.`]]] : []),
  ];
  const corpo = p(`**${tit}**`, { jc: "center", depois: 200 }) + p("**TERMO DE QUITAÇÃO DE CONTRATO DE MÚTUO**")
    + p(preambulo(x, c, "firmam o presente **TERMO DE QUITAÇÃO** relativo"))
    + cl.map(([t, ps], i) => p(`**CLÁUSULA ${ORD[i + 1]} – ${t}**`, { antes: 80, depois: 60, junto: true }) + ps.map((y) => p(y)).join("")).join("")
    + p("E, por estarem assim justos e acordados, assinam o presente termo em duas vias de igual teor e forma.", { antes: 80 })
    + p(`Belo Horizonte, ${dataExt(data)}`, { jc: "center", antes: 80, depois: 0, junto: true }) + assinaturas(assina(x)) + testem(x) + FIM;
  return { nome: `Termo de quitacao - ${c.nome.replace(/\s*-\s*(GIRO|ARREMATE W3)\s*$/i, "")}.docx`, buf: montar(corpo, tit) };
}
