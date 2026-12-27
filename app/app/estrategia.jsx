"use client";
// v1764 — quadro de desdobramento estratégico 2027: uma linha por segmento, tudo editável, salva sozinho
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X, Loader2, Check, AlertTriangle } from "lucide-react";
import { confirmar } from "./dialogo";
import { ANO_ESTRATEGIA, SEGMENTOS, COLUNAS, lerValor } from "@/lib/estrategia";

const C = { line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", red: "#D92D20", green: "#12A150", panel2: "#F1F3F5" };
const LARG = { definicao: 220, posicionamento: 220, objetivo: 220, modus: 220, dono: 80, orcamento: 140 };
const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Texto({ valor, onChange, onBlur, rotulo, centro }) {
  const ref = useRef(null);
  useLayoutEffect(() => { const e = ref.current; if (e) { e.style.height = "auto"; e.style.height = `${e.scrollHeight}px`; } }, [valor]);
  return <textarea ref={ref} rows={centro ? 1 : 2} value={valor} aria-label={rotulo} onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
    className="w-full block resize-none overflow-hidden bg-transparent rounded px-2 py-1.5 text-sm outline-none focus:bg-orange-50"
    style={{ color: C.text, textAlign: centro ? "center" : "left", fontWeight: centro ? 600 : 400 }} />;
}

export default function QuadroEstrategia({ user, onClose }) {
  const [vals, setVals] = useState(null);
  const [erro, setErro] = useState("");
  const [estado, setEstado] = useState("");   // "" | pendente | salvo | erro
  const pend = useRef({}), timer = useRef(null), fila = useRef(null);

  useEffect(() => {
    fetch(`/api/estrategia?u=${user.id}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Não consegui abrir o quadro."); setVals(d.valores); })
      .catch((e) => setErro(e.message));
  }, [user.id]);

  // grava os campos alterados, um envio por vez (a última versão digitada sempre vence)
  const gravar = () => {
    clearTimeout(timer.current);
    if (fila.current) return fila.current;
    fila.current = (async () => {
      let falha = "";
      const recusado = {};   // valor recusado (ex.: orçamento com texto) não trava os outros campos
      try {
        for (;;) {
          const item = Object.entries(pend.current).find(([k, v]) => recusado[k] !== v);
          if (!item) break;
          const [k, valor] = item, [seg, col] = k.split("|");
          const r = await fetch("/api/estrategia", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, seg, col, valor }) });
          if (!r.ok) { const d = await r.json().catch(() => ({})); falha = d.error || "Não consegui salvar."; recusado[k] = valor; continue; }
          if (pend.current[k] === valor) delete pend.current[k];
        }
      } catch { falha = "Sem conexão com o sistema — não consegui salvar."; }
      fila.current = null;
      setErro(falha); setEstado((s) => (falha ? "erro" : s ? "salvo" : s));
      return !falha;
    })();
    return fila.current;
  };
  const gravarRef = useRef(gravar); gravarRef.current = gravar;
  useEffect(() => {
    const sair = (e) => { if (Object.keys(pend.current).length) { gravarRef.current(); e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", sair);
    return () => { window.removeEventListener("beforeunload", sair); if (Object.keys(pend.current).length) gravarRef.current(); };
  }, []);

  const mudar = (k, v) => {
    setVals((x) => ({ ...x, [k]: v })); pend.current[k] = v; setEstado("pendente");
    clearTimeout(timer.current);
    if (!k.endsWith("|orcamento")) timer.current = setTimeout(() => gravarRef.current(), 900);   // orçamento grava ao sair do campo
  };
  const sairValor = (k) => {
    if (!(k in pend.current)) return;
    const n = lerValor(vals[k]);
    if (n !== null) { const t = brl(n).replace(/\u00a0/g, " "); setVals((x) => ({ ...x, [k]: t })); pend.current[k] = t; }
    gravar();
  };
  const fechar = async () => {
    if (Object.keys(pend.current).length && !(await gravar())) {
      if (!(await confirmar("Há alterações que não foram salvas. Fechar mesmo assim?"))) return;
      pend.current = {};
    }
    onClose();
  };
  const total = vals ? SEGMENTOS.reduce((s, [k]) => s + (lerValor(vals[`${k}|orcamento`]) || 0), 0) : 0;
  const borda = `1px solid ${C.line}`;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:p-4 overflow-auto" style={{ background: "rgba(0,30,65,0.35)" }}>
      <div role="dialog" aria-modal="true" aria-label={`Desdobramento estratégico ${ANO_ESTRATEGIA}`} className="rounded-xl my-2 sm:my-6 bg-white w-full" style={{ maxWidth: 1320 }}>
        <div className="flex items-center gap-3 px-5 py-3" style={{ borderBottom: borda }}>
          <div className="font-bold" style={{ color: C.navy }}>Desdobramento estratégico {ANO_ESTRATEGIA}</div>
          <div className="flex-1" />
          {estado === "pendente" && <span className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin" /> Salvando…</span>}
          {estado === "salvo" && <span className="flex items-center gap-1 text-xs" style={{ color: C.green }}><Check size={13} /> Salvo</span>}
          {estado === "erro" && <button onClick={() => { setEstado("pendente"); gravar(); }} className="flex items-center gap-1 text-xs font-semibold" style={{ color: C.red }}><AlertTriangle size={13} /> Não salvou — tentar de novo</button>}
          <button onClick={fechar} title="Fechar" style={{ color: C.sub }}><X size={18} /></button>
        </div>
        {erro && <div className="mx-5 mt-3 p-2 rounded text-sm" style={{ background: "#FDECEA", color: C.red }}>{erro}</div>}
        {!vals ? (!erro && <div className="p-5 text-sm" style={{ color: C.sub }}>Carregando…</div>) : (
          <div className="p-3 sm:p-5 overflow-x-auto">
            <table data-sem-ordenar className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 1230, tableLayout: "fixed" }}>
              <thead>
                <tr style={{ background: C.navy, color: "#fff" }}>
                  <th className="text-left px-3 py-2 font-semibold" style={{ width: 130, position: "sticky", left: 0, background: C.navy, zIndex: 1 }}>Segmento</th>
                  {COLUNAS.map(([c, t]) => <th key={c} className="px-3 py-2 font-semibold" style={{ width: LARG[c], textAlign: c === "dono" ? "center" : c === "orcamento" ? "right" : "left" }}>{t}</th>)}
                </tr>
              </thead>
              <tbody>
                {SEGMENTOS.map(([s, nome]) => (
                  <tr key={s}>
                    <td className="px-3 py-2 font-semibold align-top" style={{ border: borda, borderLeft: `3px solid ${C.accent}`, color: C.navy, background: C.panel2, position: "sticky", left: 0, zIndex: 1 }}>{nome}</td>
                    {COLUNAS.map(([c, t]) => {
                      const k = `${s}|${c}`, v = vals[k] ?? "", rot = `${t} — ${nome}`;
                      return (
                        <td key={c} className="p-1 align-top" style={{ border: borda }}>
                          {c === "orcamento"
                            ? <input value={v} inputMode="decimal" placeholder="R$" aria-label={rot} onChange={(e) => mudar(k, e.target.value)} onBlur={() => sairValor(k)}
                                className="w-full bg-transparent rounded px-2 py-1.5 text-sm text-right outline-none focus:bg-orange-50" style={{ color: v && lerValor(v) === null ? C.red : C.text }} />
                            : <Texto valor={v} rotulo={rot} centro={c === "dono"} onChange={(x) => mudar(k, x)} onBlur={() => { if (k in pend.current) gravar(); }} />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: C.panel2, color: C.navy }}>
                  <td colSpan={COLUNAS.length} className="px-3 py-2 font-semibold text-right" style={{ border: borda }}>Orçamento total</td>
                  <td className="px-3 py-2 font-bold text-right" style={{ border: borda }}>{brl(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
