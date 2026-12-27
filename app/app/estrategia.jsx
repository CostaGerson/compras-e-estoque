"use client";
// v1764 — página de desdobramento estratégico 2027 (v1765: tela cheia, não mais janela): uma linha por segmento, tudo editável, salva sozinho
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2, Check, AlertTriangle } from "lucide-react";
import { ANO_ESTRATEGIA, SEGMENTOS, COLUNAS, NUMERICAS } from "@/lib/estrategia";

const C = { line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", red: "#D92D20", green: "#12A150", panel2: "#F1F3F5" };
const LARG = { definicao: "auto", posicionamento: "auto", objetivo: "auto", modus: "auto", dono: 80, meta: 160, orcamento: 140 };
const numDe = (k) => NUMERICAS[k.split("|")[1]];   // coluna numérica (meta, orçamento) ou undefined

function Texto({ valor, onChange, onBlur, rotulo, centro }) {
  const ref = useRef(null);
  useLayoutEffect(() => { const e = ref.current; if (e) { e.style.height = "auto"; e.style.height = `${e.scrollHeight}px`; } }, [valor]);
  return <textarea ref={ref} rows={1} value={valor} aria-label={rotulo} onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
    className="w-full block resize-none overflow-hidden bg-transparent rounded px-2 py-1.5 text-sm outline-none focus:bg-orange-50"
    style={{ color: C.text, textAlign: "center", fontWeight: centro ? 600 : 400 }} />;
}

export default function QuadroEstrategia({ user }) {
  const [vals, setVals] = useState(null);
  const [erro, setErro] = useState("");
  const [estado, setEstado] = useState("");   // "" | pendente | salvo | erro
  const pend = useRef({}), timer = useRef(null), fila = useRef(null), vivo = useRef(true);

  useEffect(() => {
    fetch(`/api/estrategia?u=${user.id}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Não consegui abrir o quadro."); 
        const v = d.valores;
        for (const k of Object.keys(v)) { const c = numDe(k), n = c ? c.ler(v[k]) : null; if (n !== null) v[k] = c.fmt(n); }
        setVals(v); })
      .catch((e) => setErro(e.message));
  }, [user.id]);

  // grava os campos alterados, um envio por vez (a última versão digitada sempre vence)
  const gravar = () => {
    clearTimeout(timer.current);
    if (fila.current) return fila.current;
    fila.current = (async () => {
      let falha = "", repetir = false;
      const recusado = {};   // valor recusado (ex.: orçamento com texto) não trava os outros campos
      try {
        for (;;) {
          const item = Object.entries(pend.current).find(([k, v]) => recusado[k] !== v);
          if (!item) break;
          const [k, valor] = item, [seg, col] = k.split("|");
          const r = await fetch("/api/estrategia", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, seg, col, valor }) });
          if (!r.ok) { const d = await r.json().catch(() => ({})); falha = d.error || "Não consegui salvar."; if (r.status >= 500) repetir = true; recusado[k] = valor; continue; }
          if (pend.current[k] === valor) delete pend.current[k];
        }
      } catch { repetir = true; falha = "Sem conexão com o sistema — não consegui salvar."; }
      fila.current = null;
      if (repetir && vivo.current) { clearTimeout(timer.current); timer.current = setTimeout(() => gravarRef.current(), 5000); }   // v1767 — tenta de novo sozinho
      setErro(falha); setEstado((s) => (falha ? "erro" : s ? "salvo" : s));
      return !falha;
    })();
    return fila.current;
  };
  const gravarRef = useRef(gravar); gravarRef.current = gravar;
  useEffect(() => {
    const sair = (e) => { if (Object.keys(pend.current).length) { gravarRef.current(); e.preventDefault(); e.returnValue = ""; } };
    const escondeu = () => { if (document.hidden && Object.keys(pend.current).length) gravarRef.current(); };   // trocou de aba ou minimizou
    vivo.current = true;
    window.addEventListener("beforeunload", sair);
    document.addEventListener("visibilitychange", escondeu);
    return () => { vivo.current = false; clearTimeout(timer.current); document.removeEventListener("visibilitychange", escondeu); window.removeEventListener("beforeunload", sair); if (Object.keys(pend.current).length) gravarRef.current(); };
  }, []);

  const mudar = (k, v) => {
    setVals((x) => ({ ...x, [k]: v })); pend.current[k] = v; setEstado("pendente");
    clearTimeout(timer.current);
    // v1767 — tudo grava enquanto digita; meta/orçamento ainda incompleto/inválido espera ficar válido (ou sair do campo)
    if (!numDe(k) || !v.trim() || numDe(k).ler(v) !== null) timer.current = setTimeout(() => gravarRef.current(), 700);
  };
  const sairValor = (k) => {
    const c = numDe(k), n = c.ler(vals[k]), t = n === null ? null : c.fmt(n);
    if (t !== null && t !== vals[k]) { setEstado("pendente"); setVals((x) => ({ ...x, [k]: t })); pend.current[k] = t; }
    if (k in pend.current) gravar();
  };
  const total = (col) => SEGMENTOS.reduce((s, [k]) => s + (NUMERICAS[col].ler(vals[`${k}|${col}`]) || 0), 0);
  const borda = `1px solid ${C.line}`;

  return (
    <div className="w-full">
        <div className="flex items-center gap-3 mb-3">
          <div className="font-bold text-lg" style={{ color: C.navy }}>Desdobramento estratégico {ANO_ESTRATEGIA}</div>
          <div className="flex-1" />
          {estado === "pendente" && <span className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin" /> Salvando…</span>}
          {estado === "salvo" && <span className="flex items-center gap-1 text-xs" style={{ color: C.green }}><Check size={13} /> Salvo</span>}
          {estado === "erro" && <button onClick={() => { setEstado("pendente"); gravar(); }} className="flex items-center gap-1 text-xs font-semibold" style={{ color: C.red }}><AlertTriangle size={13} /> Não salvou — tentar de novo</button>}
        </div>
        {erro && <div className="mb-3 p-2 rounded text-sm" style={{ background: "#FDECEA", color: C.red }}>{erro}</div>}
        {!vals ? (!erro && <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>) : (
          <div className="overflow-x-auto rounded-lg bg-white" style={{ border: borda }}>
            <table data-sem-ordenar className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 1390, tableLayout: "fixed", height: "calc(100vh - 210px)" }}>
              <thead>
                <tr style={{ background: C.navy, color: "#fff" }}>
                  <th className="text-center px-3 py-2 font-semibold" style={{ width: 130, position: "sticky", left: 0, background: C.navy, zIndex: 1 }}>Segmento</th>
                  {COLUNAS.map(([c, t]) => <th key={c} className="px-3 py-2 font-semibold" style={{ width: LARG[c], textAlign: "center" }}>{t}</th>)}
                </tr>
              </thead>
              <tbody>
                {SEGMENTOS.map(([s, nome]) => (
                  <tr key={s}>
                    <td className="px-3 py-2 font-semibold text-center align-middle" style={{ border: borda, borderLeft: `3px solid ${C.accent}`, color: C.navy, background: C.panel2, position: "sticky", left: 0, zIndex: 1 }}>{nome}</td>
                    {COLUNAS.map(([c, t]) => {
                      const k = `${s}|${c}`, v = vals[k] ?? "", rot = `${t} — ${nome}`;
                      return (
                        <td key={c} className="p-1 align-middle cursor-text" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.firstElementChild?.focus(); }} style={{ border: borda }}>
                          {NUMERICAS[c]
                            ? <input value={v} inputMode="decimal" placeholder={NUMERICAS[c].dica} aria-label={rot} onChange={(e) => mudar(k, e.target.value)} onBlur={() => sairValor(k)}
                                className="w-full bg-transparent rounded px-2 py-1.5 text-sm text-center outline-none focus:bg-orange-50" style={{ color: v && NUMERICAS[c].ler(v) === null ? C.red : C.text }} />
                            : <Texto valor={v} rotulo={rot} centro={c === "dono"} onChange={(x) => mudar(k, x)} onBlur={() => { if (k in pend.current) gravar(); }} />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: C.panel2, color: C.navy }}>
                  <td colSpan={COLUNAS.length - 1} className="px-3 py-2 font-semibold text-right" style={{ border: borda }}>Total</td>
                  {["meta", "orcamento"].map((c) => <td key={c} className="px-3 py-2 font-bold text-center" style={{ border: borda }}>{NUMERICAS[c].fmt(Math.round(total(c) * 1e6) / 1e6)}</td>)}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
    </div>
  );
}
