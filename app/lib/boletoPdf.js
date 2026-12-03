// v1275 — boleto Bradesco em PDF (recibo do pagador + ficha de compensação), mesmo conteúdo do boleto HTML (lib/boletoHtml)
//   Código de barras ITF (2 de 5 intercalado) desenhado em retângulos; juros 0,03% a.d. e multa 1% a partir do dia seguinte ao vencimento.
import fs from "fs";
import path from "path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { CONTA_PADRAO, codigoBarras, linhaDigitavel, dvNossoNumero } from "@/lib/cnabBradesco";

const ITF = ["00110", "10001", "01001", "11000", "00101", "10100", "01100", "00011", "10010", "01010"];
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
const mais1 = (s) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const cnpjF = (s) => { const d = String(s || "").replace(/\D/g, ""); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d; };
const limpa = (s) => String(s ?? "").normalize("NFC").replace(/[^\x20-\x7E -ÿ]/g, "");
const MM = 72 / 25.4;

function barras(pg, cod, x, y, larg, alt) {
  const seq = ["0000"];
  for (let i = 0; i < cod.length; i += 2) { const a = ITF[cod[i]], b = ITF[cod[i + 1]]; let s = ""; for (let k = 0; k < 5; k++) s += a[k] + b[k]; seq.push(s); }
  seq.push("100");
  const p = seq.join("");
  const total = [...p].reduce((t, c) => t + (c === "1" ? 3 : 1), 0), u = larg / total;
  let cx = x;
  [...p].forEach((c, i) => { const w = (c === "1" ? 3 : 1) * u; if (i % 2 === 0) pg.drawRectangle({ x: cx, y, width: w, height: alt, color: rgb(0, 0, 0) }); cx += w; });
}

export async function pdfBoletos(boletos, { conta = CONTA_PADRAO, beneficiarioEndereco = "" } = {}) {
  const c = { ...CONTA_PADRAO, ...conta };
  const doc = await PDFDocument.create();
  const F = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
  let logo = null; try { logo = await doc.embedJpg(fs.readFileSync(path.join(process.cwd(), "public", "bradesco-boleto.jpg"))); } catch {}
  const ag = `${c.agencia}-${c.agenciaDv}/${c.conta}-${c.contaDv}`;
  for (const b of boletos) {
    const pg = doc.addPage([595.28, 841.89]);
    const W = 595.28, M = 10 * MM, L = W - 2 * M;
    const txt = (t, x, y, s = 8, f = F) => pg.drawText(limpa(t), { x, y, size: s, font: f });
    const caixa = (x, yTop, w, h, rot, val, { s = 9, bold = false, dir = false } = {}) => {
      pg.drawRectangle({ x, y: yTop - h, width: w, height: h, borderColor: rgb(0, 0, 0), borderWidth: 0.6 });
      txt(rot, x + 2, yTop - 7, 5.8);
      if (val != null && val !== "") { const f = bold ? B : F; const v = limpa(val); let sz = s; while (f.widthOfTextAtSize(v, sz) > w - 4 && sz > 5) sz -= 0.5;
        txt(v, dir ? x + w - 2 - f.widthOfTextAtSize(v, sz) : x + 2, yTop - h + 3, sz, f); }
    };
    const cod = codigoBarras(b, c), linha = linhaDigitavel(cod);
    const nn = `${c.carteira}/${String(b.nossoNumero).padStart(11, "0")}-${dvNossoNumero(c.carteira, b.nossoNumero)}`;
    const p = b.pagador || {};
    const juros = Math.round(Number(b.valor) * (c.jurosDiaPct / 100) * 100) / 100;
    const endP = `${p.logradouro || ""}${p.numero ? `, ${p.numero}` : ""} - ${p.bairro || ""} - ${p.cep || ""} - ${p.municipio || ""} / ${p.uf || ""}`;
    const pag = `${p.nome || ""} - CPF/CNPJ ${String(p.doc || "").replace(/\D/g, "")}`;
    const cab = (y, direita, grande = false) => {
      if (logo) pg.drawImage(logo, { x: M, y: y + 2, height: 22, width: 22 * logo.width / logo.height }); else txt("Bradesco", M, y + 6, 14, B);
      pg.drawLine({ start: { x: M + 120, y: y + 2 }, end: { x: M + 120, y: y + 24 }, thickness: 1.5 });
      txt("237-2", M + 128, y + 6, 15, B);
      pg.drawLine({ start: { x: M + 178, y: y + 2 }, end: { x: M + 178, y: y + 24 }, thickness: 1.5 });
      const s = grande ? 10.5 : 9; txt(direita, W - M - (grande ? B : F).widthOfTextAtSize(limpa(direita), s), y + 6, s, grande ? B : F);
      pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.5 });
    };
    // recibo do pagador
    let y = 841.89 - M - 26;
    cab(y, "Recibo do Pagador");
    const H = 20;
    caixa(M, y, L * 0.45, H, "Beneficiário", c.razao); caixa(M + L * 0.45, y, L * 0.35, H, "CNPJ/CPF", cnpjF(c.cnpj)); caixa(M + L * 0.8, y, L * 0.2, H, "Vencimento", dBR(b.vencimento), { bold: true, dir: true }); y -= H;
    caixa(M, y, L, H, "Endereço beneficiário", beneficiarioEndereco); y -= H;
    caixa(M, y, L * 0.4, H, "Nosso número", nn); caixa(M + L * 0.4, y, L * 0.3, H, "Número do documento", b.documento); caixa(M + L * 0.7, y, L * 0.3, H, "Agência / código do beneficiário", ag, { dir: true }); y -= H;
    caixa(M, y, L * 0.4, H, "Data do documento", dBR(b.emissao)); caixa(M + L * 0.4, y, L * 0.3, H, "Espécie doc. / aceite", "DM / N"); caixa(M + L * 0.7, y, L * 0.3, H, "( = ) Valor do documento", brl(b.valor), { bold: true, dir: true }); y -= H;
    caixa(M, y, L, 28, "Pagador", ""); txt(pag, M + 2, y - 16, 9); txt(endP, M + 2, y - 25, 7); y -= 28;
    txt("Autenticação mecânica", W - M - F.widthOfTextAtSize("Autenticação mecânica", 7), y - 9, 7);
    y -= 26;
    for (let x = M; x < W - M; x += 6) pg.drawLine({ start: { x, y }, end: { x: x + 3, y }, thickness: 0.5 });
    // ficha de compensação
    y -= 40;
    cab(y, linha, true);
    caixa(M, y, L * 0.75, H, "Local de pagamento", "Pagar preferencialmente nas agências do BRADESCO"); caixa(M + L * 0.75, y, L * 0.25, H, "Vencimento", dBR(b.vencimento), { bold: true, dir: true }); y -= H;
    caixa(M, y, L * 0.75, H, "Beneficiário", `${c.razao} - CNPJ ${cnpjF(c.cnpj)}`); caixa(M + L * 0.75, y, L * 0.25, H, "Agência / código do beneficiário", ag, { dir: true }); y -= H;
    const w5 = L * 0.75 / 5;
    [["Data do documento", dBR(b.emissao)], ["Nº do documento", b.documento], ["Espécie doc.", "DM"], ["Aceite", "N"], ["Data do processamento", dBR(b.emissao)]].forEach(([r, v], k) => caixa(M + k * w5, y, w5, H, r, v));
    caixa(M + L * 0.75, y, L * 0.25, H, "Nosso número", nn, { dir: true }); y -= H;
    [["Uso do banco", ""], ["Carteira", c.carteira], ["Espécie", "R$"], ["Quantidade", ""], ["Valor", ""]].forEach(([r, v], k) => caixa(M + k * w5, y, w5, H, r, v));
    caixa(M + L * 0.75, y, L * 0.25, H, "( = ) Valor do documento", brl(b.valor), { bold: true, dir: true }); y -= H;
    const yI = y;
    caixa(M, y, L * 0.75, H * 4, "Instruções de responsabilidade do BENEFICIÁRIO. Qualquer dúvida sobre este boleto, contate o BENEFICIÁRIO.", "");
    txt(`Cobrar juros de R$ ${brl(juros)} por dia de atraso para pagamento a partir de ${dBR(mais1(b.vencimento))}.`, M + 4, yI - 22, 8.5);
    txt(`Cobrar multa de ${brl(c.multaPct)}% para pagamento a partir de ${dBR(mais1(b.vencimento))}.`, M + 4, yI - 34, 8.5);
    if (b.referencia) txt(b.referencia, M + 4, yI - 46, 8.5);   // v1379
    ["( - ) Desconto / abatimento", "( + ) Mora / multa / juros", "( + ) Outros acréscimos", "( = ) Valor cobrado"].forEach((r) => { caixa(M + L * 0.75, y, L * 0.25, H, r, ""); y -= H; });
    caixa(M, y, L, 28, "Pagador", ""); txt(pag, M + 2, y - 16, 9); txt(endP, M + 2, y - 25, 7); y -= 28;
    barras(pg, cod, M, y - 50, 103 * MM, 13 * MM);
    txt("Autenticação mecânica / FICHA DE COMPENSAÇÃO", W - M - F.widthOfTextAtSize("Autenticação mecânica / FICHA DE COMPENSAÇÃO", 7), y - 10, 7);
  }
  return Buffer.from(await doc.save());
}
