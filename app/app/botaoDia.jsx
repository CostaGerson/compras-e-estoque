"use client";
// v1567 — botão "Dia" dos filtros de período: abre um seletor com HOJE e um calendário (substitui o campo de data "Dia" e o atalho "Hoje")
import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", accent: "#FF6B1A", accentSoft: "#FFF0E6" };
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const dBR = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "");
const pad = (n) => String(n).padStart(2, "0");

// ini/fim: período atual · onDia(iso): escolhe o dia (De e Até no mesmo dia)
export default function BotaoDia({ ini, fim, onDia }) {
  const [ab, setAb] = useState(false);
  const h = hojeISO();
  const sel = ini && ini === fim ? ini : null;
  const [ref, setRef] = useState((sel || h).slice(0, 7));
  const box = useRef(null);
  useEffect(() => { if (ab) setRef((sel || h).slice(0, 7)); }, [ab]);
  useEffect(() => {
    if (!ab) return;
    const f = (e) => { if (box.current && !box.current.contains(e.target)) setAb(false); };
    const k = (e) => { if (e.key === "Escape") setAb(false); };
    document.addEventListener("mousedown", f); document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", f); document.removeEventListener("keydown", k); };
  }, [ab]);
  const escolher = (iso) => { onDia(iso); setAb(false); };
  const [a, m] = ref.split("-").map(Number);
  const prim = new Date(Date.UTC(a, m - 1, 1)).getUTCDay();
  const nDias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const cel = [...Array(prim).fill(null), ...Array.from({ length: nDias }, (_, i) => `${a}-${pad(m)}-${pad(i + 1)}`)];
  const mover = (d) => { const x = new Date(Date.UTC(a, m - 1 + d, 1)); setRef(`${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}`); };
  const ativo = !!sel;
  return (
    <div ref={box} className="relative inline-block">
      <button type="button" onClick={() => setAb(!ab)} title="Dia único: De e Até no mesmo dia" className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap"
        style={ativo ? { background: C.accentSoft, color: C.accent, border: `1px solid ${C.accent}55` } : { background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>
        <CalendarDays size={13} /> {ativo ? (sel === h ? "Hoje" : `Dia ${dBR(sel)}`) : "Dia"}
      </button>
      {ab && (
        <div className="absolute z-40 mt-1 left-0 rounded-xl shadow-xl p-3" style={{ background: C.panel, border: `1px solid ${C.line}`, width: 248 }}>
          <button type="button" onClick={() => escolher(h)} className="w-full mb-2 px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-between"
            style={sel === h ? { background: C.accent, color: "#fff" } : { background: C.accentSoft, color: C.accent }}>
            <span>HOJE</span><span className="font-semibold">{dBR(h)}</span>
          </button>
          <div className="flex items-center justify-between mb-1">
            <button type="button" onClick={() => mover(-1)} className="p-1 rounded hover:bg-gray-100" style={{ color: C.sub }}><ChevronLeft size={15} /></button>
            <span className="text-xs font-bold" style={{ color: C.navy }}>{MESES[m - 1]} {a}</span>
            <button type="button" onClick={() => mover(1)} className="p-1 rounded hover:bg-gray-100" style={{ color: C.sub }}><ChevronRight size={15} /></button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {["D", "S", "T", "Q", "Q", "S", "S"].map((x, i) => <div key={i} className="text-[10px] font-semibold py-1" style={{ color: C.sub }}>{x}</div>)}
            {cel.map((d, i) => !d ? <div key={i} /> : (
              <button type="button" key={d} onClick={() => escolher(d)} className="text-xs py-1.5 rounded-md hover:bg-gray-100"
                style={d === sel ? { background: C.accent, color: "#fff", fontWeight: 700 } : d === h ? { color: C.accent, fontWeight: 700, boxShadow: `inset 0 0 0 1px ${C.accent}66` } : { color: C.text }}>{Number(d.slice(8))}</button>))}
          </div>
        </div>
      )}
    </div>
  );
}
