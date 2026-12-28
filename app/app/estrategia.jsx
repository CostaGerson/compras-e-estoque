"use client";
// v1764 — página de desdobramento estratégico 2027 (v1765: tela cheia, não mais janela): uma linha por segmento, tudo editável, salva sozinho
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2, Check, AlertTriangle, Plus, X } from "lucide-react";
import { ANO_ESTRATEGIA, SEGMENTOS, PAGINAS, NUMERICAS, LISTAS, PERIODO_PADRAO, lerLista, listaOk, valorRuim, lerValor, somaLista, orcamentoDe, resultadoDe } from "@/lib/estrategia";

const C = { line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", red: "#D92D20", green: "#12A150", panel2: "#F1F3F5" };
const LARG = { dono: 90, meta: 125, margem: 100, resultado: 135, orcamento: 135 };
const numDe = (k) => NUMERICAS[k.split("|")[1]];   // coluna numérica (meta, margem) ou undefined
const reais = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).replace(/\u00a0/g, " ");
const pronto = (k, v) => { const c = numDe(k); return LISTAS.includes(k.split("|")[1]) ? listaOk(v) : !c || !v.trim() || c.ler(v) !== null; };   // dá para gravar?

function Texto({ valor, onChange, onBlur, rotulo, centro }) {
  const ref = useRef(null);
  useLayoutEffect(() => { const e = ref.current; if (e) { e.style.height = "auto"; e.style.height = `${e.scrollHeight}px`; } }, [valor]);
  return <textarea ref={ref} rows={1} value={valor} aria-label={rotulo} onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
    className="w-full block resize-none overflow-hidden bg-transparent rounded px-2 py-1.5 text-sm outline-none focus:bg-orange-50"
    style={{ color: C.text, textAlign: "center", fontWeight: centro ? 600 : 400 }} />;
}

// v1799 — célula com itens: nome, valor e "por mês" ou "uma vez"; o total vai para o orçamento
function Lista({ valor, col, rotulo, onChange, onBlur }) {
  const l = lerLista(valor), s = somaLista(valor), caixa = useRef(null), novo = useRef(false);
  const mudar = (i, x) => onChange(JSON.stringify(l.map((y, k) => (k === i ? { ...y, ...x } : y))));
  const mais = () => { novo.current = true; onChange(JSON.stringify([...l, { n: "", v: "", p: PERIODO_PADRAO[col] || "M" }])); };
  useEffect(() => { if (novo.current) { novo.current = false; const c = caixa.current?.querySelectorAll("[data-nome]"); c?.[c.length - 1]?.focus(); } }, [l.length]);
  return <div ref={caixa} className="px-1 py-1">
    {l.map((x, i) => <div key={i} className="flex items-center gap-1 mb-0.5 text-xs">
      <input data-nome value={x.n} placeholder="Nome" aria-label={`Nome · ${rotulo} · item ${i + 1}`} title={x.n} onChange={(e) => mudar(i, { n: e.target.value })} onBlur={onBlur} onKeyDown={(e) => { if (e.key === "Enter") mais(); }} className="flex-1 min-w-0 bg-transparent rounded px-1 py-1 outline-none focus:bg-orange-50" style={{ color: C.text }} />
      <input value={x.v} inputMode="decimal" placeholder="R$" aria-label={`Valor · ${rotulo} · item ${i + 1}`} onChange={(e) => mudar(i, { v: e.target.value })} onBlur={() => { const n = lerValor(x.v), t = n === null ? x.v : n.toLocaleString("pt-BR", { minimumFractionDigits: 2 }); if (t !== x.v) mudar(i, { v: t }); onBlur(); }} onKeyDown={(e) => { if (e.key === "Enter") mais(); }} className="bg-transparent rounded px-1 py-1 text-right outline-none focus:bg-orange-50" style={{ width: 68, color: valorRuim(x.v) ? C.red : C.text }} />
      <button type="button" onClick={() => mudar(i, { p: x.p === "M" ? "U" : "M" })} title="Clique para trocar: por mês (conta 12 vezes no ano) ou uma vez só" className="rounded px-1 py-0.5 text-[10px] shrink-0" style={{ width: 34, background: C.panel2, color: C.sub }}>{x.p === "M" ? "/mês" : "1 vez"}</button>
      <button type="button" onClick={() => onChange(JSON.stringify(l.filter((_, k) => k !== i)))} title="Tirar" aria-label={`Tirar ${x.n || "item"}`} className="shrink-0" style={{ color: C.sub }}><X size={12} /></button>
    </div>)}
    <div className="flex items-center text-[11px]" style={{ color: C.sub }}><button type="button" onClick={mais} className="inline-flex items-center gap-1 px-1 py-0.5 hover:underline" aria-label={`Adicionar · ${rotulo}`}><Plus size={11} /> adicionar</button>
      {s.ano > 0 && <span className="ml-auto pr-1 font-semibold" style={{ color: C.navy }}>{s.mes > 0 && `${reais(s.mes)}/mês`}{s.mes > 0 && s.unico > 0 && " + "}{s.unico > 0 && `${reais(s.unico)} 1 vez`}</span>}</div>
  </div>;
}

export default function QuadroEstrategia({ user }) {
  const [vals, setVals] = useState(null);
  const [erro, setErro] = useState(""), [pag, setPag] = useState(PAGINAS[0].id);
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
    if (pronto(k, v)) timer.current = setTimeout(() => gravarRef.current(), 700);
  };
  const sairValor = (k) => {
    const c = numDe(k), n = c.ler(vals[k]), t = n === null ? null : c.fmt(n);
    if (t !== null && t !== vals[k]) { setEstado("pendente"); setVals((x) => ({ ...x, [k]: t })); pend.current[k] = t; }
    if (k in pend.current) gravar();
  };
  const pagina = PAGINAS.find((p) => p.id === pag), cols = pagina.colunas, soma = (f) => SEGMENTOS.reduce((t, [k]) => t + (f(k) || 0), 0);
  const metaDe = (k) => NUMERICAS.meta.ler(vals[`${k}|meta`]) || 0, mgDe = (k) => NUMERICAS.margem.ler(vals[`${k}|margem`]);
  const calc = { orcamento: (k) => orcamentoDe(vals, k), resultado: (k) => resultadoDe(vals, k) };
  // rodapé: soma; na margem, a média ponderada pela meta dos segmentos que já têm margem
  const rodape = (c, tipo) => {
    if (c === "meta") return NUMERICAS.meta.fmt(Math.round(soma(metaDe) * 1e6) / 1e6);
    if (c === "margem") { const l = SEGMENTOS.map(([k]) => k).filter((k) => mgDe(k) !== null && metaDe(k) > 0), m = l.reduce((t, k) => t + metaDe(k), 0); return m ? NUMERICAS.margem.fmt(Math.round(l.reduce((t, k) => t + metaDe(k) * mgDe(k), 0) / m * 10) / 10) : "—"; }
    if (tipo === "calc") return reais(soma(calc[c]));
    if (tipo === "lista") return reais(soma((k) => somaLista(vals[`${k}|${c}`]).ano));
    return "";
  };
  const DICA = { resultado: "Meta × margem prevista − orçamento", orcamento: "Soma da página Estrutura e custos: valores por mês × 12 + valores de uma vez", margem: "Margem de contribuição: o que sobra da venda depois de material, produção, impostos e comissão" };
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
        <div role="tablist" className="flex flex-wrap items-center gap-2 mb-3">{PAGINAS.map((p, i) => <button key={p.id} role="tab" aria-selected={p.id === pag} onClick={() => setPag(p.id)} className="ce-bt-p rounded-lg px-3 py-1.5 text-xs" style={{ border: `1px solid ${C.line}`, background: p.id === pag ? "#E9EDF3" : "#fff", color: C.navy, fontWeight: p.id === pag ? 700 : 500 }}>{i + 1}. {p.nome}</button>)}</div>
        {erro && <div className="mb-3 p-2 rounded text-sm" style={{ background: "#FDECEA", color: C.red }}>{erro}</div>}
        {!vals ? (!erro && <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>) : (
          <div className="overflow-x-auto rounded-lg bg-white" style={{ border: borda }}>
            <table data-sem-ordenar className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 1390, tableLayout: "fixed", height: "calc(100vh - 250px)" }}>
              <thead>
                <tr style={{ background: C.navy, color: "#fff" }}>
                  <th className="text-center px-3 py-2 font-semibold" style={{ width: 130, position: "sticky", left: 0, background: C.navy, zIndex: 1 }}>Segmento</th>
                  {cols.map(([c, t]) => <th key={c} title={DICA[c]} className="px-3 py-2 font-semibold" style={{ width: LARG[c], textAlign: "center" }}>{t}</th>)}
                </tr>
              </thead>
              <tbody>
                {SEGMENTOS.map(([s, nome]) => (
                  <tr key={s}>
                    <td className="px-3 py-2 font-semibold text-center align-middle" style={{ border: borda, borderLeft: `3px solid ${C.accent}`, color: C.navy, background: C.panel2, position: "sticky", left: 0, zIndex: 1 }}>{nome}</td>
                    {cols.map(([c, t, tipo]) => {
                      const k = `${s}|${c}`, v = vals[k] ?? "", rot = `${t} — ${nome}`;
                      if (tipo === "calc") { const n = calc[c](s); return <td key={c} title={DICA[c]} className="px-2 py-1 align-middle text-center font-semibold" style={{ border: borda, color: n === null || (c === "orcamento" && !n) ? C.sub : n < 0 ? C.red : C.navy }}>{n === null || (c === "orcamento" && !n) ? "—" : reais(n)}</td>; }
                      if (tipo === "lista") return <td key={c} className="p-0 align-middle" style={{ border: borda }}><Lista valor={v} col={c} rotulo={rot} onChange={(x) => mudar(k, x)} onBlur={() => { if (k in pend.current && pronto(k, pend.current[k])) gravar(); }} /></td>;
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
                  <td className="px-3 py-2 font-semibold text-center" style={{ border: borda, position: "sticky", left: 0, background: C.panel2 }}>Total do ano</td>
                  {cols.map(([c, , tipo]) => <td key={c} title={c === "margem" ? "Média ponderada pela meta" : DICA[c]} className="px-2 py-2 font-bold text-center" style={{ border: borda }}>{rodape(c, tipo)}</td>)}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
    </div>
  );
}
