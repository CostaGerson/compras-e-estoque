// v1247 — DANFE em PDF (retrato, A4) gerado no servidor com pdf-lib, a partir do XML da NF-e (nfeProc ou NFe assinada).
//   Várias folhas: os itens que não cabem continuam nas folhas seguintes (cabeçalho com emitente, número e chave em todas).
//   Usado no pacote mensal da contabilidade e no download "DANFE PDF" da lista de NF-e.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { code128C } from "@/lib/danfe";

const un = (s) => String(s ?? "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const blk = (x, t) => (String(x || "").match(new RegExp(`<${t}[\\s>][\\s\\S]*?</${t}>`)) || [])[0] || "";
const blks = (x, t) => String(x || "").match(new RegExp(`<${t}[\\s>][\\s\\S]*?</${t}>`, "g")) || [];
const v = (x, t) => un((String(x || "").match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1] || "");
const n2 = (s, d = 2) => (s === "" || s == null ? "" : Number(s).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const nq = (s) => Number(s || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 4 });
const dBR = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
const hBR = (s) => (s ? s.slice(11, 19) : "");
const cnpjF = (s) => (s.length === 14 ? s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : s.length === 11 ? s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : s);
const cepF = (s) => (s && s.length === 8 ? `${s.slice(0, 5)}-${s.slice(5)}` : s || "");
const chaveF = (c) => c.replace(/(\d{4})(?=\d)/g, "$1 ");
const MODFRETE = { 0: "0-Remetente", 1: "1-Destinatário", 2: "2-Terceiros", 3: "3-Próprio/Remetente", 4: "4-Próprio/Destinatário", 9: "9-Sem frete" };
// a fonte padrão (WinAnsi) não tem todos os caracteres: troca o que não couber
const limpa = (s) => String(s ?? "").replace(/[\r\n\t]+/g, " ").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

export async function pdfDanfe(xml) {
  const inf = blk(xml, "infNFe"), ide = blk(inf, "ide"), emit = blk(inf, "emit"), ee = blk(emit, "enderEmit"), dest = blk(inf, "dest"), ed = blk(dest, "enderDest");
  const tot = blk(inf, "ICMSTot"), transp = blk(inf, "transp"), tr = blk(transp, "transporta"), cobr = blk(inf, "cobr"), prot = blk(xml, "infProt");
  const chave = (inf.match(/Id="NFe(\d{44})"/) || [])[1] || "";
  const hom = v(ide, "tpAmb") === "2", autorizada = ["100", "150"].includes(v(prot, "cStat"));
  const nNF = v(ide, "nNF").padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3"), serie = v(ide, "serie").padStart(3, "0");
  const itens = blks(inf, "det").map((d) => {
    const p = blk(d, "prod"), icms = blk(d, "ICMS"), ipi = blk(d, "IPI");
    return [v(p, "cProd"), v(p, "xProd"), v(p, "NCM"), v(icms, "orig") + (v(icms, "CST") || v(icms, "CSOSN")), v(p, "CFOP"), v(p, "uCom"), nq(v(p, "qCom")), n2(v(p, "vUnCom")),
      n2(v(p, "vProd")), n2(v(icms, "vBC") || 0), n2(v(icms, "vICMS") || 0), n2(v(ipi, "vIPI") || 0), n2(v(icms, "pICMS") || 0)];
  });

  const doc = await PDFDocument.create();
  // v1366 — logo da Meridian no quadro do emitente (o mesmo padrão do DANFE da tela), em preto
  let logoImg = null;
  if ((v(emit, "CNPJ") || "") === "48011287000181") { try { logoImg = await doc.embedPng(await logoPreto()); } catch (e) { console.log("danfe/logo:", e.message); } }
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 18, LW = W - 2 * M;
  let pg, y;
  const folhasPg = [];   // "FOLHA x/y" é escrito no fim, quando o total de folhas é conhecido
  const txt = (s, x, yy, size = 7, bold = false, max = 0) => {
    let t = limpa(s); const f = bold ? FB : F;
    if (max) while (t && f.widthOfTextAtSize(t, size) > max) t = t.slice(0, -1);
    pg.drawText(t, { x, y: yy, size, font: f, color: rgb(0, 0, 0) });
  };
  const txtR = (s, xr, yy, size = 7, bold = false) => { const t = limpa(s); txt(t, xr - (bold ? FB : F).widthOfTextAtSize(t, size), yy, size, bold); };
  const box = (x, yy, w, h) => pg.drawRectangle({ x, y: yy - h, width: w, height: h, borderColor: rgb(0, 0, 0), borderWidth: 0.6 });
  // célula com rótulo pequeno e valor
  const cel = (x, yy, w, h, rot, val, { bold = false, size = 8, dir = false } = {}) => {
    box(x, yy, w, h); txt(rot, x + 2, yy - 6, 5);
    if (dir) txtR(val, x + w - 2, yy - h + 3, size, bold); else txt(val, x + 2, yy - h + 3, size, bold, w - 4);
  };
  const titulo = (t) => { txt(t, M, y - 7, 6.5, true); y -= 9; };

  const cabecalho = (folha) => {
    // canhoto só na 1ª folha
    if (folha === 1) {
      cel(M, y, LW - 110, 22, `RECEBEMOS DE ${v(emit, "xNome")} OS PRODUTOS CONSTANTES DA NOTA FISCAL INDICADA AO LADO`, "", {});
      cel(M, y - 22, 110, 18, "DATA DE RECEBIMENTO", ""); cel(M + 110, y - 22, LW - 220, 18, "IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR", "");
      box(M + LW - 110, y, 110, 40); txt("NF-e", M + LW - 60, y - 12, 10, true); txt(`Nº ${nNF}`, M + LW - 100, y - 24, 8, true); txt(`Série ${serie}`, M + LW - 100, y - 34, 8, true);
      y -= 46; pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, dashArray: [3, 2] }); y -= 6;
    }
    // emitente | DANFE | chave
    const hE = 92;
    box(M, y, 230, hE);
    const centro = (s, yy, size, bold) => { const t = limpa(s); const w = (bold ? FB : F).widthOfTextAtSize(t, size); txt(t, M + 115 - Math.min(w, 222) / 2, yy, size, bold, 222); };
    let yt = y - 16;
    if (logoImg) { const h = 26, w = (logoImg.width / logoImg.height) * h; pg.drawImage(logoImg, { x: M + 115 - Math.min(w, 200) / 2, y: y - 6 - h, width: Math.min(w, 200), height: Math.min(w, 200) / w * h }); yt = y - 44; }
    centro(v(emit, "xNome"), yt, 9, true);
    centro(`${v(ee, "xLgr")}, ${v(ee, "nro")}${v(ee, "xCpl") ? ` - ${v(ee, "xCpl")}` : ""}`, yt - 12, 7);
    centro(`${v(ee, "xBairro")} - ${cepF(v(ee, "CEP"))}`, yt - 21, 7);
    centro(`${v(ee, "xMun")} - ${v(ee, "UF")}${v(ee, "fone") ? `  Fone: ${v(ee, "fone")}` : ""}`, yt - 30, 7);
    box(M + 230, y, 95, hE);
    txt("DANFE", M + 258, y - 14, 11, true); txt("Documento Auxiliar da", M + 240, y - 24, 6); txt("Nota Fiscal Eletrônica", M + 240, y - 31, 6);
    txt("0 - ENTRADA", M + 240, y - 42, 6); txt("1 - SAÍDA", M + 240, y - 50, 6); box(M + 300, y - 38, 14, 14); txt(v(ide, "tpNF"), M + 304, y - 49, 9, true);
    txt(`Nº ${nNF}`, M + 238, y - 64, 8, true); txt(`SÉRIE ${serie}`, M + 238, y - 74, 8, true); folhasPg.push({ pg, y: y - 84 });
    const xc = M + 325, wc = LW - 325;
    box(xc, y, wc, 40);
    // código de barras 128-C da chave
    const w = code128C(chave); const tot = [...w].reduce((s, d) => s + Number(d), 0); const esc = (wc - 16) / tot; let xb = xc + 8;
    [...w].forEach((d, i) => { const l = Number(d) * esc; if (i % 2 === 0) pg.drawRectangle({ x: xb, y: y - 36, width: l, height: 30, color: rgb(0, 0, 0) }); xb += l; });
    cel(xc, y - 40, wc, 22, "CHAVE DE ACESSO", chaveF(chave), { bold: true, size: 7.5 });
    box(xc, y - 62, wc, 30); txt("Consulta de autenticidade no portal nacional da NF-e", xc + 4, y - 72, 6.5); txt("www.nfe.fazenda.gov.br/portal ou no site da Sefaz Autorizadora", xc + 4, y - 80, 6.5);
    y -= hE;
    cel(M, y, 325, 20, "NATUREZA DA OPERAÇÃO", v(ide, "natOp"));
    cel(M + 325, y, LW - 325, 20, "PROTOCOLO DE AUTORIZAÇÃO DE USO", autorizada ? `${v(prot, "nProt")} - ${dBR(v(prot, "dhRecbto"))} ${hBR(v(prot, "dhRecbto"))}` : "NÃO AUTORIZADA");
    y -= 20;
    cel(M, y, 185, 20, "INSCRIÇÃO ESTADUAL", v(emit, "IE")); cel(M + 185, y, 185, 20, "INSC. ESTADUAL DO SUBST. TRIBUT.", v(emit, "IEST")); cel(M + 370, y, LW - 370, 20, "CNPJ / CPF", cnpjF(v(emit, "CNPJ") || v(emit, "CPF")));
    y -= 24;
  };

  const colunas = [["CÓDIGO", 52], ["DESCRIÇÃO DO PRODUTO / SERVIÇO", 135], ["NCM/SH", 34], ["CST", 18], ["CFOP", 20], ["UN", 16], ["QUANT.", 30], ["V. UNIT.", 34], ["V. TOTAL", 38], ["BC ICMS", 36], ["V. ICMS", 30], ["V. IPI", 26], ["% ICMS", 0]];
  colunas[colunas.length - 1][1] = LW - colunas.slice(0, -1).reduce((s, c) => s + c[1], 0);
  const cabItens = () => {
    titulo("DADOS DOS PRODUTOS / SERVIÇOS");
    let x = M; for (const [t, w] of colunas) { box(x, y, w, 12); txt(t, x + 1.5, y - 8, 5, true, w - 2); x += w; }
    y -= 12;
  };
  const linhaItem = (it) => {
    let x = M;
    colunas.forEach(([, w], i) => {
      if (i >= 6) txtR(it[i], x + w - 2, y - 8, 6.5); else txt(it[i], x + 1.5, y - 8, 6.5, false, w - 3);
      x += w;
    });
    y -= 11;
    pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.2, color: rgb(0.6, 0.6, 0.6) });
  };
  const marcaDagua = () => {
    if (hom || !autorizada) pg.drawText(hom ? "SEM VALOR FISCAL" : "NÃO AUTORIZADA", { x: 90, y: 330, size: 54, font: FB, color: rgb(0.85, 0.85, 0.85), rotate: { type: "degrees", angle: 35 }, opacity: 0.6 });
  };

  const PN = 62;
  // ── folha 1 ──
  pg = doc.addPage([W, H]); y = H - M; marcaDagua();
  cabecalho(1);
  titulo("DESTINATÁRIO / REMETENTE");
  cel(M, y, 350, 20, "NOME / RAZÃO SOCIAL", v(dest, "xNome")); cel(M + 350, y, 120, 20, "CNPJ / CPF", cnpjF(v(dest, "CNPJ") || v(dest, "CPF"))); cel(M + 470, y, LW - 470, 20, "DATA DA EMISSÃO", dBR(v(ide, "dhEmi")));
  y -= 20;
  cel(M, y, 270, 20, "ENDEREÇO", `${v(ed, "xLgr")}, ${v(ed, "nro")}${v(ed, "xCpl") ? ` ${v(ed, "xCpl")}` : ""}`); cel(M + 270, y, 130, 20, "BAIRRO / DISTRITO", v(ed, "xBairro")); cel(M + 400, y, 70, 20, "CEP", cepF(v(ed, "CEP"))); cel(M + 470, y, LW - 470, 20, "DATA DA SAÍDA", dBR(v(ide, "dhSaiEnt")));
  y -= 20;
  cel(M, y, 200, 20, "MUNICÍPIO", v(ed, "xMun")); cel(M + 200, y, 30, 20, "UF", v(ed, "UF")); cel(M + 230, y, 120, 20, "FONE / FAX", v(ed, "fone")); cel(M + 350, y, 120, 20, "INSCRIÇÃO ESTADUAL", v(dest, "IE")); cel(M + 470, y, LW - 470, 20, "HORA DA SAÍDA", hBR(v(ide, "dhSaiEnt")));
  y -= 24;
  const dups = blks(cobr, "dup");
  if (dups.length) {
    titulo("FATURA / DUPLICATAS");
    const wd = LW / 6;
    dups.slice(0, 12).forEach((d, i) => { const x = M + (i % 6) * wd, yy = y - Math.floor(i / 6) * 22; box(x, yy, wd, 22); txt(`Nº ${v(d, "nDup")}  Venc. ${dBR(v(d, "dVenc"))}`, x + 3, yy - 9, 6.5); txt(`R$ ${n2(v(d, "vDup"))}`, x + 3, yy - 18, 7.5, true); });
    y -= 22 * Math.ceil(Math.min(dups.length, 12) / 6) + 4;
  }
  titulo("CÁLCULO DO IMPOSTO");
  const wt = LW / 7;
  [["BASE DE CÁLC. DO ICMS", "vBC"], ["VALOR DO ICMS", "vICMS"], ["BASE CÁLC. ICMS S.T.", "vBCST"], ["VALOR DO ICMS SUBST.", "vST"], ["V. TOTAL PRODUTOS", "vProd"], ["VALOR DO PIS", "vPIS"], ["VALOR DA COFINS", "vCOFINS"]]
    .forEach(([r, k], i) => cel(M + i * wt, y, wt, 20, r, n2(v(tot, k) || 0), { dir: true }));
  y -= 20;
  [["VALOR DO FRETE", "vFrete"], ["VALOR DO SEGURO", "vSeg"], ["DESCONTO", "vDesc"], ["OUTRAS DESPESAS", "vOutro"], ["VALOR TOTAL IPI", "vIPI"], ["V. APROX. TRIBUTOS", "vTotTrib"], ["V. TOTAL DA NOTA", "vNF"]]
    .forEach(([r, k], i) => cel(M + i * wt, y, wt, 20, r, n2(v(tot, k) || 0), { dir: true, bold: k === "vNF" }));
  y -= 24;
  titulo("TRANSPORTADOR / VOLUMES TRANSPORTADOS");
  cel(M, y, 210, 20, "NOME / RAZÃO SOCIAL", v(tr, "xNome")); cel(M + 210, y, 100, 20, "FRETE POR CONTA", MODFRETE[v(transp, "modFrete")] || v(transp, "modFrete"));
  cel(M + 310, y, 60, 20, "CÓDIGO ANTT", ""); cel(M + 370, y, 60, 20, "PLACA", v(blk(transp, "veicTransp"), "placa")); cel(M + 430, y, LW - 430, 20, "CNPJ / CPF", cnpjF(v(tr, "CNPJ") || v(tr, "CPF")));
  y -= 20;
  cel(M, y, 270, 20, "ENDEREÇO", v(tr, "xEnder")); cel(M + 270, y, 130, 20, "MUNICÍPIO", v(tr, "xMun")); cel(M + 400, y, 30, 20, "UF", v(tr, "UF")); cel(M + 430, y, LW - 430, 20, "INSCRIÇÃO ESTADUAL", v(tr, "IE"));
  y -= 20;
  const vols = blks(transp, "vol");
  for (const vo of (vols.length ? vols : [""])) {
    const wv = LW / 6;
    [["QUANTIDADE", v(vo, "qVol")], ["ESPÉCIE", v(vo, "esp")], ["MARCA", v(vo, "marca")], ["NUMERAÇÃO", v(vo, "nVol")], ["PESO BRUTO", v(vo, "pesoB") ? n2(v(vo, "pesoB"), 3) : ""], ["PESO LÍQUIDO", v(vo, "pesoL") ? n2(v(vo, "pesoL"), 3) : ""]]
      .forEach(([r, val], i) => cel(M + i * wv, y, wv, 18, r, val));
    y -= 18;
  }
  y -= 4;
  // dados adicionais ficam no rodapé da folha 1
  const adic = [v(blk(inf, "infAdic"), "infCpl"), v(blk(inf, "infAdic"), "infAdFisco")].filter(Boolean).join(" | ");
  // v1362 — dados adicionais do tamanho do texto (antes cortava em 9 linhas) e rodapé com folha x de y e a hora da impressão
  const linhas = []; { let atual = ""; for (const w of limpa(adic).split(" ")) { const t = atual ? `${atual} ${w}` : w; if (F.widthOfTextAtSize(t, 6.5) > LW * 0.68 - 6) { linhas.push(atual); atual = w; } else atual = t; } if (atual) linhas.push(atual); }
  const ROD = 10, hAd = Math.max(60, 20 + linhas.length * 8), yAd = M + ROD + hAd;
  cabItens();
  let feitos = 0;
  while (feitos < itens.length && y - 11 > yAd + 12) linhaItem(itens[feitos++]);
  y = yAd + 9;
  titulo("DADOS ADICIONAIS");
  box(M, y, LW * 0.68, hAd - 6); box(M + LW * 0.68, y, LW * 0.32, hAd - 6);
  txt("INFORMAÇÕES COMPLEMENTARES", M + 2, y - 6, 5); txt("RESERVADO AO FISCO", M + LW * 0.68 + 2, y - 6, 5);
  linhas.forEach((l, i) => txt(l, M + 3, y - 14 - i * 8, 6.5));

  // ── folhas seguintes ──
  while (feitos < itens.length) {
    pg = doc.addPage([W, H]); y = H - M; marcaDagua();
    cabecalho(folhasPg.length + 1);
    cabItens();
    while (feitos < itens.length && y - 11 > M + ROD) linhaItem(itens[feitos++]);
  }
  const quando = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  folhasPg.forEach((f, i) => { pg = f.pg; txt(`FOLHA ${i + 1}/${folhasPg.length}`, M + 238, f.y, 7);
    txt(`Folha ${i + 1} de ${folhasPg.length}`, M, M - 8, 6.5); txtR(`NF-e nº ${nNF} · série ${serie} · Impresso pelo ERP Meridian em ${quando}`, W - M, M - 8, 6.5); });
  return Buffer.from(await doc.save());
}

// logo branca sobre azul → preta sobre branco, sem as bordas (cache em memória)
let _logo = null;
async function logoPreto() {
  if (_logo) return _logo;
  const fs = await import("fs"), path = await import("path");
  const sharp = (await import("sharp")).default;
  const src = fs.readFileSync(path.join(process.cwd(), "public", "meridian-logo.png"));
  _logo = await sharp(src).flatten({ background: "#001E41" }).grayscale().negate().threshold(110).trim().png().toBuffer();
  return _logo;
}
