"use client";
// v1705 — FME em card PNG (mesmo padrão dos cards de cobrança: manual de marca Meridian, Montserrat, Oxford/Gelo/laranja)
import React, { useEffect, useState } from "react";
import { Loader2, Download, Copy, X, Image as ImageIcon, CheckCircle2, Printer } from "lucide-react";
import { alerta } from "./dialogo";

const MB = { ox: "#0C2342", steel: "#3D6799", gelo: "#F1F6FE", cinz: "#3E5066", lar: "#EE6500", linha: "#DCE5F2" };
const C = { panel: "#FFFFFF", line: "#E4E7EC", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150" };
const num = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const dataBR = (d) => { try { return new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }); } catch { return ""; } };
const carregarImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
function cortar(ctx, txt, max) {
  let s = String(txt || "");
  if (ctx.measureText(s).width <= max) return s;
  while (s.length > 1 && ctx.measureText(s + "…").width > max) s = s.slice(0, -1);
  return s + "…";
}

export async function desenharCardFme(fme, responsavel = "") {
  try { await document.fonts?.ready; await Promise.all(["300", "400", "600", "700", "800"].map((w) => document.fonts?.load?.(`${w} 20px Montserrat`))); } catch { /* segue */ }
  const F = "Montserrat, Arial, sans-serif";
  const itens = fme.itens || [];
  const W = 1080, P = 72, linhaH = 60;
  const H = 130 + 70 + 40 + 112 + 60 + 40 + itens.length * linhaH + 150 + 60 + 96;
  const logo = (await carregarImg("/meridian-logo.svg")) || (await carregarImg("/meridian-logo.png"));
  const cv = document.createElement("canvas");
  const esc = 2; cv.width = W * esc; cv.height = H * esc;
  const ctx = cv.getContext("2d"); ctx.scale(esc, esc);
  const ret = (x, y, w, h, cor) => { ctx.fillStyle = cor; ctx.fillRect(x, y, w, h); };
  const txt = (t, x, y, { peso = 400, tam = 20, cor = MB.cinz, al = "left", esp = 0 } = {}) => {
    ctx.font = `${peso} ${tam}px ${F}`; ctx.fillStyle = cor; ctx.textAlign = al;
    try { ctx.letterSpacing = `${esp}px`; } catch { /* sem suporte */ }
    ctx.fillText(t, x, y);
    try { ctx.letterSpacing = "0px"; } catch { /* sem suporte */ }
  };
  ret(0, 0, W, H, "#FFFFFF");
  // cabeçalho
  ret(0, 0, W, 130, MB.ox);
  if (logo) { const h = 40, w = (logo.width / logo.height) * h; ctx.drawImage(logo, P, 45, Math.min(w, 260), h); }
  else txt("MERIDIAN", P, 80, { peso: 800, tam: 34, cor: MB.gelo });
  txt("FICHA DE MOVIMENTAÇÃO DE ESTOQUE", W - P, 64, { peso: 700, tam: 17, cor: MB.gelo, al: "right", esp: 2 });
  txt(`Belo Horizonte, ${dataBR(fme.data || fme.createdAt)}`, W - P, 92, { peso: 300, tam: 16, cor: "#AFC3E0", al: "right" });
  let y = 130 + 70;
  txt(String(fme.numero || "FME"), P, y, { peso: 800, tam: 40, cor: MB.ox });
  const pedidos = [...new Set(itens.map((i) => i.pedidoNumero || i.pedidoProducao).filter(Boolean))];
  if (pedidos.length) txt(`PEDIDO${pedidos.length > 1 ? "S" : ""} ${pedidos.join(" · ")}`, W - P, y, { peso: 800, tam: 24, cor: MB.lar, al: "right" });
  y += 40;
  // resumo
  ret(P, y, W - 2 * P, 112, MB.gelo); ret(P, y, 6, 112, MB.ox);
  const cols3 = [["SOLICITANTE", fme.responsavelSetor || "—"], ["RESPONSÁVEL ESTOQUE", (responsavel || "—").toUpperCase()], ["ITENS", `${itens.length} material(is)`]];
  const cw = (W - 2 * P) / 3;
  cols3.forEach(([r, v], i) => {
    const x = P + i * cw + 30;
    if (i) ret(P + i * cw, y + 24, 1, 64, "#C9D6EA");
    txt(r, x, y + 44, { peso: 600, tam: 14, cor: MB.steel, esp: 1.5 });
    ctx.font = `800 22px ${F}`;
    txt(cortar(ctx, v, cw - 44), x, y + 82, { peso: 800, tam: 22, cor: MB.ox });
  });
  y += 112 + 60;
  // tabela
  const cols = [["MATERIAL", P, "left"], ["COR", P + 400, "left"], ["PEDIDO", P + 560, "left"], ["RETIRADO", P + 820, "right"], ["DEVOLVIDO", W - P, "right"]];
  for (const [t, x, al] of cols) txt(t, x, y, { peso: 600, tam: 14, cor: MB.steel, al, esp: 1.5 });
  y += 16; ret(P, y, W - 2 * P, 2, MB.ox);
  itens.forEach((it) => {
    const yy = y + 38;
    const un = String(it.unidade || it.artigo?.unidade || "").toLowerCase();
    ctx.font = `700 20px ${F}`;
    txt(cortar(ctx, it.nomeItem || it.artigo?.artigoInterno || it.artigo?.nome || "", 380), cols[0][1], yy, { peso: 700, tam: 20, cor: MB.ox });
    ctx.font = `400 20px ${F}`;
    txt(cortar(ctx, it.cor || it.artigo?.cor || "—", 150), cols[1][1], yy, { tam: 20 });
    txt(String(it.pedidoNumero || it.pedidoProducao || "—"), cols[2][1], yy, { tam: 20 });
    txt(`${num(it.qtdRetirada)} ${un}`, cols[3][1], yy, { peso: 800, tam: 20, cor: MB.lar, al: "right" });
    txt(Number(it.qtdDevolvida) ? `${num(it.qtdDevolvida)} ${un}` : "—", cols[4][1], yy, { tam: 20, al: "right" });
    y += linhaH; ret(P, y, W - 2 * P, 1, MB.linha);
  });
  // assinaturas
  y += 120;
  const aw = (W - 2 * P - 80) / 2;
  [["Assinatura do retirante", P], ["Assinatura do estoque", P + aw + 80]].forEach(([t, x]) => {
    ret(x, y, aw, 2, MB.cinz);
    txt(t, x + aw / 2, y + 30, { peso: 300, tam: 16, cor: MB.cinz, al: "center" });
  });
  // rodapé
  ret(0, H - 96, W, 96, MB.ox); ret(0, H - 96, W, 4, MB.steel);
  txt("Devoluções ao estoque são lançadas na FME e saem do custo do pedido.", P, H - 52, { peso: 300, tam: 16, cor: MB.gelo });
  txt("Meridian Ltda · CNPJ 48.011.287/0001-81", P, H - 26, { peso: 300, tam: 15, cor: "#AFC3E0" });
  txt("meridianpro.com.br", W - P, H - 26, { peso: 600, tam: 15, cor: "#AFC3E0", al: "right" });
  ctx.textAlign = "left";
  return cv.toDataURL("image/png");
}

export function CardFmeModal({ fme, responsavel, onClose }) {
  const [img, setImg] = useState(null);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => { desenharCardFme(fme, responsavel).then(setImg).catch(() => setImg("")); }, [fme?.id]);
  const nome = `${String(fme.numero || "fme").toLowerCase()}.png`;
  const baixar = () => { const a = document.createElement("a"); a.href = img; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); };
  const copiar = async () => {
    try { const blob = await (await fetch(img)).blob(); await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]); setCopiado(true); setTimeout(() => setCopiado(false), 2500); }
    catch { alerta("Seu navegador não deixou copiar a imagem — use Baixar PNG."); }
  };
  const imprimir = () => {
    const w = window.open("", "_blank"); if (!w) return alerta("O navegador bloqueou a janela de impressão.");
    w.document.write(`<html><head><title>${fme.numero}</title><style>@page{margin:8mm}body{margin:0}img{width:100%}</style></head><body><img src="${img}" onload="setTimeout(()=>{window.print();},200)"></body></html>`);
    w.document.close();
  };
  const B = "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold";
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div className="rounded-xl w-full max-h-[94vh] flex flex-col" style={{ background: C.panel, maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <b className="flex items-center gap-2 flex-1" style={{ color: C.navy }}><ImageIcon size={18} style={{ color: C.accent }} /> {fme.numero}</b>
          <button onClick={copiar} disabled={!img} className={B} style={{ border: `1px solid ${C.line}`, color: copiado ? C.green : C.navy }}>{copiado ? <CheckCircle2 size={13} /> : <Copy size={13} />} {copiado ? "Copiado" : "Copiar"}</button>
          <button onClick={imprimir} disabled={!img} className={B} style={{ border: `1px solid ${C.line}`, color: C.navy }}><Printer size={13} /> Imprimir</button>
          <button onClick={baixar} disabled={!img} className={`ce-bt ${B} text-white`} style={{ background: C.accent }}><Download size={13} /> Baixar PNG</button>
          <button onClick={onClose} className="ml-1"><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-5 overflow-auto">
          {img ? <img src={img} alt={`Card ${fme.numero}`} className="w-full rounded-lg" style={{ border: `1px solid ${C.line}` }} />
            : <div className="flex items-center gap-2 text-xs p-6" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> Gerando…</div>}
        </div>
      </div>
    </div>
  );
}
