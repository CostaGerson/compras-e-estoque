// v1255 — DANFSe (documento auxiliar da NFS-e de padrão nacional) em PDF, gerado no servidor a partir do XML autorizado.
//   O ADN nem sempre devolve o PDF e a consulta pública pede captcha: o ERP monta o próprio, com a chave de acesso e o link de consulta.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const un = (s) => String(s ?? "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const blk = (x, t) => (String(x || "").match(new RegExp(`<${t}[\\s>][\\s\\S]*?</${t}>`)) || [])[0] || "";
const v = (x, t) => un((String(x || "").match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1] || "");
const n2 = (s) => (s === "" || s == null ? "" : Number(s).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const dBR = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
const hBR = (s) => (s ? s.slice(11, 19) : "");
const docF = (s) => (s.length === 14 ? s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : s.length === 11 ? s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : s);
const cepF = (s) => (s && s.length === 8 ? `${s.slice(0, 5)}-${s.slice(5)}` : s || "");
const limpa = (s) => String(s ?? "").replace(/[\r\t]+/g, " ").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");
const fone = (s) => { const d = String(s || "").replace(/\D/g, ""); return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : d; };

export async function pdfDanfse(xml, { municipios = {} } = {}) {
  const inf = blk(xml, "infNFSe"), emit = blk(inf, "emit"), ee = blk(emit, "enderNac"), val = blk(inf, "valores");
  const dps = blk(inf, "infDPS"), toma = blk(dps, "toma"), te = blk(toma, "end"), serv = blk(dps, "serv"), vd = blk(dps, "valores"), tt = blk(vd, "totTrib");
  const chave = ((inf.match(/Id="NFS(\d+)"/) || [])[1]) || "";
  const prod = v(dps, "tpAmb") === "1";
  const doc = await PDFDocument.create();
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 22, LW = W - 2 * M;
  const pg = doc.addPage([W, H]);
  let y = H - M;
  const txt = (s, x, yy, size = 8, bold = false, max = 0) => {
    let t = limpa(s).replace(/\n/g, " "); const f = bold ? FB : F;
    if (max) while (t && f.widthOfTextAtSize(t, size) > max) t = t.slice(0, -1);
    pg.drawText(t, { x, y: yy, size, font: f, color: rgb(0, 0, 0) });
  };
  const quebra = (s, size, max) => {
    const out = [];
    for (const par of limpa(s).split("\n")) {
      let atual = "";
      for (const w of par.split(" ")) { const t = atual ? `${atual} ${w}` : w; if (F.widthOfTextAtSize(t, size) > max && atual) { out.push(atual); atual = w; } else atual = t; }
      out.push(atual);
    }
    return out;
  };
  const box = (x, yy, w, h, fundo = false) => pg.drawRectangle({ x, y: yy - h, width: w, height: h, borderColor: rgb(0, 0, 0), borderWidth: 0.6, ...(fundo ? { color: rgb(0.93, 0.93, 0.93) } : {}) });
  const cel = (x, yy, w, h, rot, valor, { bold = false, size = 8.5 } = {}) => { box(x, yy, w, h); txt(rot, x + 3, yy - 8, 6); txt(valor, x + 3, yy - h + 4, size, bold, w - 6); };
  const faixa = (t) => { box(M, y, LW, 13, true); txt(t, M + 4, y - 9.5, 7.5, true); y -= 13; };

  // cabeçalho
  box(M, y, LW, 50);
  txt("DANFSe v1.0", M + 6, y - 16, 13, true);
  txt("Documento Auxiliar da NFS-e", M + 6, y - 28, 8);
  txt(prod ? "" : "NFS-e SEM VALOR FISCAL (produção restrita)", M + 6, y - 42, 8, true);
  txt(`NFS-e nº ${v(inf, "nNFSe")}`, M + 330, y - 16, 12, true);
  txt(`DPS nº ${v(dps, "nDPS")} · série ${v(dps, "serie")}`, M + 330, y - 28, 8);
  txt(`Emitida em ${dBR(v(inf, "dhProc"))} ${hBR(v(inf, "dhProc"))} · Competência ${dBR(v(dps, "dCompet"))}`, M + 330, y - 40, 7.5, false, LW - 335);
  y -= 50;
  cel(M, y, LW, 22, "CHAVE DE ACESSO DA NFS-e", chave, { bold: true, size: 9 });
  y -= 26;

  faixa("EMITENTE / PRESTADOR DO SERVIÇO");
  cel(M, y, 330, 22, "NOME / RAZÃO SOCIAL", v(emit, "xNome"), { bold: true }); cel(M + 330, y, 130, 22, "CNPJ / CPF", docF(v(emit, "CNPJ") || v(emit, "CPF"))); cel(M + 460, y, LW - 460, 22, "INSCRIÇÃO MUNICIPAL", v(emit, "IM"));
  y -= 22;
  cel(M, y, 330, 22, "ENDEREÇO", `${v(ee, "xLgr")}, ${v(ee, "nro")}${v(ee, "xCpl") ? ` ${v(ee, "xCpl")}` : ""} - ${v(ee, "xBairro")}`); cel(M + 330, y, 130, 22, "MUNICÍPIO / UF", `${v(inf, "xLocEmi")} / ${v(ee, "UF")}`); cel(M + 460, y, LW - 460, 22, "CEP", cepF(v(ee, "CEP")));
  y -= 22;
  cel(M, y, 330, 22, "E-MAIL", v(emit, "email").toLowerCase()); cel(M + 330, y, 130, 22, "TELEFONE", fone(v(emit, "fone"))); cel(M + 460, y, LW - 460, 22, "SIMPLES NACIONAL", v(blk(dps, "regTrib"), "opSimpNac") === "1" ? "Não optante" : "Optante");
  y -= 26;

  faixa("TOMADOR DO SERVIÇO");
  cel(M, y, 330, 22, "NOME / RAZÃO SOCIAL", v(toma, "xNome"), { bold: true }); cel(M + 330, y, 130, 22, "CNPJ / CPF", docF(v(toma, "CNPJ") || v(toma, "CPF"))); cel(M + 460, y, LW - 460, 22, "INSCRIÇÃO MUNICIPAL", v(toma, "IM"));
  y -= 22;
  const munToma = municipios[v(te, "cMun")] || v(te, "cMun");
  cel(M, y, 330, 22, "ENDEREÇO", `${v(te, "xLgr")}, ${v(te, "nro")}${v(te, "xCpl") ? ` ${v(te, "xCpl")}` : ""} - ${v(te, "xBairro")}`); cel(M + 330, y, 130, 22, "MUNICÍPIO", munToma); cel(M + 460, y, LW - 460, 22, "CEP", cepF(v(te, "CEP")));
  y -= 22;
  cel(M, y, 330, 22, "E-MAIL", v(toma, "email").toLowerCase()); cel(M + 330, y, LW - 330, 22, "TELEFONE", fone(v(toma, "fone")));
  y -= 26;

  faixa("SERVIÇO PRESTADO");
  const cs = blk(serv, "cServ");
  const ctn = v(cs, "cTribNac"), ctm = v(cs, "cTribMun");
  cel(M, y, 120, 22, "CÓDIGO DE TRIBUTAÇÃO", `${ctn.replace(/^(\d{2})(\d{2})(\d{2})$/, "$1.$2.$3")}${ctm ? `.${ctm}` : ""}`, { bold: true });
  cel(M + 120, y, LW - 120, 22, "DESCRIÇÃO DO CÓDIGO (MUNICIPAL)", v(inf, "xTribMun") || v(inf, "xTribNac"));
  y -= 22;
  cel(M, y, 255, 22, "LOCAL DA PRESTAÇÃO", v(inf, "xLocPrestacao")); cel(M + 255, y, LW - 255, 22, "MUNICÍPIO DE INCIDÊNCIA DO ISSQN", v(inf, "xLocIncid"));
  y -= 22;
  const desc = quebra(v(cs, "xDescServ"), 8, LW - 8);
  const hD = Math.min(260, 16 + desc.length * 10);
  box(M, y, LW, hD); txt("DISCRIMINAÇÃO DO SERVIÇO", M + 3, y - 8, 6);
  desc.slice(0, Math.floor((hD - 14) / 10)).forEach((l, i) => txt(l, M + 4, y - 19 - i * 10, 8));
  y -= hD + 4;

  faixa("VALORES E TRIBUTAÇÃO DO ISSQN");
  const wv = LW / 6;
  const ret = v(blk(vd, "tribMun"), "tpRetISSQN") === "1" ? "Não retido" : "Retido pelo tomador";
  [["VALOR DO SERVIÇO", n2(v(blk(vd, "vServPrest"), "vServ"))], ["DESCONTOS", n2(v(vd, "vDescIncond") || 0)], ["BASE DE CÁLCULO", n2(v(val, "vBC"))],
    ["ALÍQUOTA", `${n2(v(val, "pAliqAplic"))}%`], ["ISSQN", n2(v(val, "vISSQN"))], ["RETENÇÃO DO ISSQN", ret]].forEach(([r, x], i) => cel(M + i * wv, y, wv, 22, r, x));
  y -= 22;
  cel(M, y, LW - 2 * wv, 24, "TRIBUTOS APROXIMADOS (LEI 12.741/2012)",
    v(tt, "pTotTribFed") ? `Federal ${n2(v(tt, "pTotTribFed"))}% · Estadual ${n2(v(tt, "pTotTribEst"))}% · Municipal ${n2(v(tt, "pTotTribMun"))}%` : "Não informado");
  cel(M + LW - 2 * wv, y, 2 * wv, 24, "VALOR LÍQUIDO DA NFS-e (R$)", n2(v(val, "vLiq")), { bold: true, size: 11 });
  y -= 28;

  faixa("INFORMAÇÕES COMPLEMENTARES");
  const comp = [v(serv, "xInfComp"), v(dps, "xInfComp")].filter(Boolean).join(" ");
  const linhas = quebra(`${comp ? `${comp}  ` : ""}Consulte a autenticidade em www.nfse.gov.br/ConsultaPublica com a chave de acesso. Nº DFS-e ${v(inf, "nDFSe")}. Gerado pelo ERP Meridian a partir do XML autorizado.`, 7.5, LW - 8);
  box(M, y, LW, 14 + linhas.length * 9);
  linhas.forEach((l, i) => txt(l, M + 4, y - 10 - i * 9, 7.5));
  if (!prod) pg.drawText("SEM VALOR FISCAL", { x: 110, y: 330, size: 54, font: FB, color: rgb(0.85, 0.85, 0.85), rotate: { type: "degrees", angle: 35 }, opacity: 0.6 });
  return Buffer.from(await doc.save());
}
