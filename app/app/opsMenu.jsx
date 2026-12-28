"use client";
// v1786 — "+" da linha com a listinha de ações (saiu do adm.jsx para ser usado também nos Mútuos)
import React, { useEffect, useRef, useState } from "react";

const C = { navy: "#001E41", accent: "#FF6B1A", line: "#E4E7EC" }, LARG = 230;
// v1634/v1643 — ação da nota: item da listinha lateral aberta pelo "+" da linha
export function BtnOp({ onClick, title, cor, children }) {
  return <button onClick={onClick} title={title} className="w-full flex items-center gap-1.5 px-3 py-1.5 text-left text-xs font-semibold whitespace-nowrap hover:bg-gray-100" style={{ color: cor, background: "transparent" }}>{children}</button>;
}
// v1643 — "+" da linha: abre uma listinha flutuante ao lado do botão, por cima das outras telas; fecha ao escolher, clicar fora ou Esc
export function OpsMenu({ children, titulo = "Ações da nota" }) {
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const itens = React.Children.toArray(children).filter(Boolean);
  useEffect(() => {
    if (!pos) return;
    const fora = (e) => { if (!ref.current?.contains(e.target)) setPos(null); };
    const esc = (e) => { if (e.key === "Escape") setPos(null); };
    const rolar = () => setPos(null);
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc); window.addEventListener("scroll", rolar, true);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", rolar, true); };
  }, [pos]);
  if (!itens.length) return null;
  const abrir = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const larg = LARG, alt = itens.length * 32 + 12;
    const left = r.right + 6 + larg > window.innerWidth ? Math.max(8, r.left - larg - 6) : r.right + 6;
    const top = Math.max(8, Math.min(r.top - 4, window.innerHeight - alt - 8));
    setPos(pos ? null : { left, top });
  };
  return (
    <>
      <button onClick={abrir} title={titulo} aria-label={titulo} aria-expanded={!!pos} className="inline-flex items-center justify-center rounded-full align-middle font-bold ml-2" style={{ width: 18, height: 18, fontSize: 13, lineHeight: 1, background: pos ? C.navy : C.accent, color: "#fff" }}>{pos ? "−" : "+"}</button>
      {pos && <div ref={ref} onClick={() => setTimeout(() => setPos(null), 0)} className="fixed rounded-lg py-1.5 shadow-xl" style={{ left: pos.left, top: pos.top, width: LARG, zIndex: 1000, background: "#fff", border: `1px solid ${C.line}` }}>
        {itens}
      </div>}
    </>
  );
}
