// v1382 — DANFE NFC-e (cupom) em HTML para impressora térmica 80 mm ou A4, com o QR Code da consulta
import QRCode from "qrcode";

const tag = (x, t) => (String(x).match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1] || "";
const bloco = (x, t) => (String(x).match(new RegExp(`<${t}[\\s>][\\s\\S]*?</${t}>`)) || [])[0] || "";
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TPAG = { "01": "Dinheiro", "03": "Cartão de crédito", "04": "Cartão de débito", "15": "Boleto", "17": "PIX", "18": "Transferência", "99": "Outros" };

export async function htmlDanfce(xml, { autoPrint = true } = {}) {
  const emit = bloco(xml, "emit"), ide = bloco(xml, "ide"), dest = bloco(xml, "dest"), tot = bloco(xml, "ICMSTot"), prot = bloco(xml, "infProt");
  const chave = (String(xml).match(/Id="NFe(\d{44})"/) || [])[1] || "";
  const qr = tag(xml, "qrCode").replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
  const urlChave = tag(xml, "urlChave");
  const svg = qr ? await QRCode.toString(qr, { type: "svg", margin: 0, width: 160 }) : "";
  const itens = [...String(xml).matchAll(/<det nItem="(\d+)">([\s\S]*?)<\/det>/g)].map(([, n, d]) => ({ n, cod: tag(d, "cProd"), desc: tag(d, "xProd"), q: Number(tag(d, "qCom")), un: tag(d, "uCom"), vu: Number(tag(d, "vUnCom")), v: Number(tag(d, "vProd")) }));
  const pags = [...String(xml).matchAll(/<detPag>([\s\S]*?)<\/detPag>/g)].map(([, p]) => ({ t: TPAG[tag(p, "tPag")] || tag(p, "tPag"), v: Number(tag(p, "vPag")) }));
  const docD = tag(dest, "CPF") || tag(dest, "CNPJ");
  const hom = tag(ide, "tpAmb") === "2";
  const end = bloco(emit, "enderEmit");
  const dh = tag(ide, "dhEmi");
  return `<!doctype html><html><head><meta charset="utf-8"><title>NFC-e ${tag(ide, "nNF")}</title><style>
body{font-family:Arial,sans-serif;font-size:11px;color:#000;margin:0}
.c{width:76mm;margin:0 auto;padding:3mm}.ce{text-align:center}.b{font-weight:bold}hr{border:0;border-top:1px dashed #000;margin:4px 0}
table{width:100%;border-collapse:collapse}td{padding:1px 0;vertical-align:top}.r{text-align:right}.qr svg{width:40mm;height:40mm}
@media print{@page{margin:0}}</style></head><body><div class="c">
<div class="ce b">${esc(tag(emit, "xNome"))}</div>
<div class="ce">CNPJ ${esc(tag(emit, "CNPJ"))} · IE ${esc(tag(emit, "IE"))}</div>
<div class="ce">${esc(tag(end, "xLgr"))}, ${esc(tag(end, "nro"))} ${esc(tag(end, "xCpl"))} - ${esc(tag(end, "xBairro"))} - ${esc(tag(end, "xMun"))}/${esc(tag(end, "UF"))}</div>
<hr><div class="ce b">DANFE NFC-e - Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica</div>
${hom ? `<div class="ce b">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL</div>` : ""}<hr>
<table><tr class="b"><td>Item</td><td>Descrição</td><td class="r">Qtd</td><td class="r">Unit.</td><td class="r">Total</td></tr>
${itens.map((i) => `<tr><td>${i.n}</td><td>${esc(i.desc)}</td><td class="r">${i.q.toLocaleString("pt-BR")} ${esc(i.un)}</td><td class="r">${brl(i.vu)}</td><td class="r">${brl(i.v)}</td></tr>`).join("")}</table><hr>
<table><tr><td>Qtde. total de itens</td><td class="r">${itens.length}</td></tr>
${Number(tag(tot, "vDesc")) ? `<tr><td>Descontos R$</td><td class="r">${brl(tag(tot, "vDesc"))}</td></tr>` : ""}
<tr class="b"><td>Valor a pagar R$</td><td class="r">${brl(tag(tot, "vNF"))}</td></tr>
<tr><td>Forma de pagamento</td><td class="r">Valor pago R$</td></tr>${pags.map((p) => `<tr><td>${esc(p.t)}</td><td class="r">${brl(p.v)}</td></tr>`).join("")}</table><hr>
<div class="ce">Consulte pela chave de acesso em<br>${esc(urlChave)}</div>
<div class="ce b" style="word-break:break-all">${chave.replace(/(\d{4})/g, "$1 ").trim()}</div><hr>
<div class="ce">${docD ? `CONSUMIDOR ${docD.length === 11 ? "CPF" : "CNPJ"} ${esc(docD)} ${esc(tag(dest, "xNome"))}` : "CONSUMIDOR NÃO IDENTIFICADO"}</div><hr>
<div class="ce b">NFC-e nº ${esc(tag(ide, "nNF"))} Série ${esc(tag(ide, "serie"))} ${dh ? `${dh.slice(8, 10)}/${dh.slice(5, 7)}/${dh.slice(0, 4)} ${dh.slice(11, 19)}` : ""}</div>
<div class="ce">${prot ? `Protocolo de autorização: ${esc(tag(prot, "nProt"))}<br>Data de autorização: ${esc(tag(prot, "dhRecbto").replace("T", " ").slice(0, 19))}` : "SEM PROTOCOLO DE AUTORIZAÇÃO"}</div>
<div class="ce qr" style="margin-top:6px">${svg}</div>
${tag(xml, "infCpl") ? `<hr><div>${esc(tag(xml, "infCpl"))}</div>` : ""}
</div>${autoPrint ? `<script>window.onload=()=>setTimeout(()=>window.print(),300)</script>` : ""}</body></html>`;
}

// v1402 — DANFE NFC-e em PDF (bobina 80 mm), com o QR Code de consulta
export async function pdfDanfce(xml) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const emit = bloco(xml, "emit"), ide = bloco(xml, "ide"), dest = bloco(xml, "dest"), tot = bloco(xml, "ICMSTot"), prot = bloco(xml, "infProt"), end = bloco(emit, "enderEmit");
  const chave = (String(xml).match(/Id="NFe(\d{44})"/) || [])[1] || "";
  const qr = tag(xml, "qrCode").replace(/^<!\[CDATA\[|\]\]>$/g, "").trim(), urlChave = tag(xml, "urlChave");
  const itens = [...String(xml).matchAll(/<det nItem="(\d+)">([\s\S]*?)<\/det>/g)].map(([, n, d]) => ({ n, desc: tag(d, "xProd"), q: Number(tag(d, "qCom")), un: tag(d, "uCom"), vu: Number(tag(d, "vUnCom")), v: Number(tag(d, "vProd")) }));
  const pags = [...String(xml).matchAll(/<detPag>([\s\S]*?)<\/detPag>/g)].map(([, p]) => ({ t: TPAG[tag(p, "tPag")] || tag(p, "tPag"), v: Number(tag(p, "vPag")) }));
  const docD = tag(dest, "CPF") || tag(dest, "CNPJ"), hom = tag(ide, "tpAmb") === "2", dh = tag(ide, "dhEmi");
  const W = 227, M = 10, lw = W - 2 * M;   // 80 mm
  const pdf = await PDFDocument.create();
  const f = await pdf.embedFont(StandardFonts.Helvetica), fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const limpa = (s) => String(s ?? "").normalize("NFC").replace(/[^\x20-\x7E -ÿ]/g, "");
  const linhas = [];   // [texto, tamanho, negrito, alinhamento]
  const quebra = (t, sz, b) => { const fo = b ? fb : f, out = []; let l = ""; for (const w of limpa(t).split(" ")) { const tt = l ? `${l} ${w}` : w; if (fo.widthOfTextAtSize(tt, sz) > lw && l) { out.push(l); l = w; } else l = tt; } if (l) out.push(l); return out; };
  const add = (t, sz = 7, b = false, al = "c") => { for (const l of quebra(t, sz, b)) linhas.push([l, sz, b, al]); };
  const sep = () => linhas.push(["---", 5, false, "sep"]);
  const par = (a, b2, sz = 7, bb = false) => linhas.push([[limpa(a), limpa(b2)], sz, bb, "par"]);
  add(tag(emit, "xNome"), 8, true); add(`CNPJ ${tag(emit, "CNPJ")}  IE ${tag(emit, "IE")}`);
  add(`${tag(end, "xLgr")}, ${tag(end, "nro")} ${tag(end, "xCpl")} - ${tag(end, "xBairro")} - ${tag(end, "xMun")}/${tag(end, "UF")}`);
  sep(); add("DANFE NFC-e - Documento Auxiliar da Nota Fiscal de Consumidor Eletronica", 7, true);
  if (hom) add("EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL", 7, true);
  sep();
  for (const i of itens) { add(`${i.n} ${i.desc}`, 7, false, "l"); par(`${i.q.toLocaleString("pt-BR")} ${i.un} x ${brl(i.vu)}`, brl(i.v)); }
  sep(); par("Qtde. total de itens", String(itens.length));
  if (Number(tag(tot, "vDesc"))) par("Descontos R$", brl(tag(tot, "vDesc")));
  par("Valor a pagar R$", brl(tag(tot, "vNF")), 8, true); par("Forma de pagamento", "Valor pago R$");
  for (const p of pags) par(p.t, brl(p.v));
  sep(); add("Consulte pela chave de acesso em"); add(urlChave); add(chave.replace(/(\d{4})/g, "$1 ").trim(), 7, true);
  sep(); add(docD ? `CONSUMIDOR ${docD.length === 11 ? "CPF" : "CNPJ"} ${docD} ${tag(dest, "xNome")}` : "CONSUMIDOR NAO IDENTIFICADO");
  sep(); add(`NFC-e n ${tag(ide, "nNF")} Serie ${tag(ide, "serie")} ${dh ? `${dh.slice(8, 10)}/${dh.slice(5, 7)}/${dh.slice(0, 4)} ${dh.slice(11, 19)}` : ""}`, 7, true);
  add(prot ? `Protocolo de autorizacao: ${tag(prot, "nProt")}` : "SEM PROTOCOLO DE AUTORIZACAO");
  if (prot) add(`Data de autorizacao: ${tag(prot, "dhRecbto").replace("T", " ").slice(0, 19)}`);
  const qrPx = 120;
  const altura = linhas.reduce((a, [, sz, , al]) => a + (al === "sep" ? 6 : sz + 2.5), 0) + (qr ? qrPx + 10 : 0) + 2 * M;
  const pg = pdf.addPage([W, Math.max(200, altura)]);
  let y = pg.getHeight() - M;
  for (const [t, sz, b, al] of linhas) {
    const fo = b ? fb : f;
    if (al === "sep") { y -= 3; pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: rgb(0.5, 0.5, 0.5), dashArray: [2, 2] }); y -= 3; continue; }
    y -= sz;
    if (al === "par") { pg.drawText(t[0], { x: M, y, size: sz, font: fo }); const w = fo.widthOfTextAtSize(t[1], sz); pg.drawText(t[1], { x: W - M - w, y, size: sz, font: fo }); }
    else { const w = fo.widthOfTextAtSize(t, sz); pg.drawText(t, { x: al === "l" ? M : (W - w) / 2, y, size: sz, font: fo }); }
    y -= 2.5;
  }
  if (qr) {
    const png = await QRCode.toBuffer(qr, { type: "png", margin: 0, width: 360 });
    const img = await pdf.embedPng(png);
    y -= qrPx + 6; pg.drawImage(img, { x: (W - qrPx) / 2, y, width: qrPx, height: qrPx });
  }
  return Buffer.from(await pdf.save());
}
