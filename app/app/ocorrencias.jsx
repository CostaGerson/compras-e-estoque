"use client";
// v1770 — "i" ao lado das ações: só aparece quando o título tem algo anormal; passar o mouse ou clicar mostra o detalhamento
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { ocorrencias } from "@/lib/finOcorrencias";

const LARG = 340;
export default function InfoOcorrencias({ t }) {
  const l = ocorrencias(t);
  const cor = t?.critica && t.criticaVista !== t.critica ? "#D92D20" : "#C08401";   // v1780 — vermelho: crítica ainda não vistada
  const [pos, setPos] = useState(null);
  const [fixo, setFixo] = useState(false);   // clicou: fica aberto até clicar fora
  const ref = useRef(null), cx = useRef(null), sair = useRef(null);
  const fechar = () => { setPos(null); setFixo(false); };
  const abrir = () => {
    clearTimeout(sair.current);
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const w = Math.min(LARG, window.innerWidth - 16), baixo = window.innerHeight - r.bottom, emCima = baixo < 240 && r.top > baixo;
    setPos({ width: w, left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)), maxHeight: Math.max(120, (emCima ? r.top : baixo) - 16),
      ...(emCima ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
  };
  const soltar = () => { if (!fixo) sair.current = setTimeout(() => setPos(null), 180); };   // dá tempo de levar o mouse até o quadro
  useEffect(() => () => clearTimeout(sair.current), []);
  useEffect(() => {
    if (!pos) return;
    const fora = (e) => { if (!ref.current?.contains(e.target) && !cx.current?.contains(e.target)) fechar(); };
    const rolou = (e) => { if (!cx.current?.contains(e.target)) fechar(); };
    const esc = (e) => { if (e.key === "Escape") fechar(); };
    document.addEventListener("pointerdown", fora); window.addEventListener("scroll", rolou, true); window.addEventListener("resize", fechar); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); window.removeEventListener("scroll", rolou, true); window.removeEventListener("resize", fechar); document.removeEventListener("keydown", esc); };
  }, [!!pos]);
  if (!l.length) return null;
  return (
    <>
      <button ref={ref} type="button" aria-label="Ver o que há de diferente neste título" aria-expanded={!!pos}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") abrir(); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") soltar(); }}
        onClick={(e) => { e.stopPropagation(); if (fixo) fechar(); else { abrir(); setFixo(true); } }}
        className="inline-flex align-middle" style={{ color: cor }}><Info size={16} /></button>
      {pos && createPortal(
        <div ref={cx} role="dialog" onPointerEnter={() => clearTimeout(sair.current)} onPointerLeave={(e) => { if (e.pointerType === "mouse") soltar(); }} onClick={(e) => e.stopPropagation()}
          className="fixed rounded-lg shadow-xl text-xs overflow-y-auto" style={{ ...pos, zIndex: 90, background: "#fff", border: "1px solid #EADFAE", color: "#1F2937", padding: "10px 12px" }}>
          <div className="font-bold mb-1.5" style={{ color: "#C08401" }}>Informações deste título</div>
          {l.map((o, i) => (
            <div key={i} className="py-1.5" style={{ borderTop: i ? "1px solid #F1EBD3" : undefined, lineHeight: 1.45, overflowWrap: "anywhere" }}><b>{o.tipo}:</b> {o.texto}</div>
          ))}
        </div>, document.body)}
    </>
  );
}
