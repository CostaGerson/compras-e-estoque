"use client";
// v1764 — página de desdobramento estratégico 2027 (v1765: tela cheia, não mais janela): uma linha por segmento, tudo editável, salva sozinho
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2, Check, AlertTriangle, Plus, X, Compass, Wallet, Store, Calculator, Factory, Target, ListChecks, ShieldAlert, RefreshCw } from "lucide-react";
import Monitoramento from "./estrategiaPdca";   // v1803
import { lerNum, lerCiclo } from "@/lib/estrategiaPdca";
import { ANO_ESTRATEGIA, SEGMENTOS, PAGINAS, NUMERICAS, LISTAS, PERIODO_PADRAO, lerLista, listaOk, valorRuim, lerValor, somaLista, orcamentoDe, resultadoDe, blocosDe, REGISTROS, novoId, NIVEIS, NIVEL_COLS, lerNivel, lerRegistros, registrosOk, nprDe, viabilidade, capacidadeDe, pressaoDe, trimestresDe, CANAL_KPI } from "@/lib/estrategia";

const C = { line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", red: "#D92D20", green: "#12A150", panel2: "#F1F3F5" };
const ICONES = { estrategia: Compass, estrutura: Wallet, mercado: Store, viabilidade: Calculator, operacao: Factory, metas: Target, acoes: ListChecks, riscos: ShieldAlert, monitoramento: RefreshCw };   // v1802
const LARG = { dono: 90, meta: 125, margem: 100, resultado: 135, orcamento: 135, pressao: 110, giro: 130, cresc: 95, tma: 85, pepct: 80, payback: 100, tir: 85, mc: 115, fixo: 115, invest: 110, pe: 115, vpl: 115, ticket: 120, pecas: 110, terceiros: 95, fabrica: 120, fecha: 120, real26: 140, real27: 140 };
const LARG_REG = { tri: 95, persp: 115, hoje: 95, meta: 95, prazo: 125, dono: 95, sit: 120, quanto: 100, s: 80, o: 90, d: 85, npr: 65, onde: 110 };
// perguntas que ajudam a preencher
const GUIA = { clientes: "Quem decide e quem usa?", concorrentes: "Os 3 principais", forcas: "O que fazemos melhor?", fraquezas: "Onde perdemos venda?", oportunidades: "O que mudou a nosso favor?", ameacas: "O que pode nos tirar venda?", porque: "Por que o cliente escolhe a gente e não o outro?", gargalo: "Qual setor trava primeiro?", atender: "Gente, máquina ou terceiro?", s_forn: "Quem fornece?", s_ent: "Malha, arte, pedido…", s_proc: "Corte → silk → costura…", s_sai: "O que é entregue?", s_cli: "Quem recebe?" };
// v1803 — 5 forças em linguagem simples: pergunta no título e exemplo do que seria pressão alta
const FORCA = { f_rival: ["A briga por preço é forte?", "Alta: muitos vendem igual e ganha o mais barato"], f_novos: ["É fácil alguém novo entrar?", "Alta: abre com pouco dinheiro e sem barreira"], f_subst: ["O cliente resolve de outro jeito?", "Alta: ele pode trocar uniforme por outra solução ou deixar de comprar"], f_cliente: ["O cliente manda no preço?", "Alta: poucos clientes grandes, que cotam com vários"], f_fornec: ["O fornecedor manda no custo?", "Alta: poucos fornecedores, que sobem o preço e você aceita"] };
const numDe = (k) => NUMERICAS[k.split("|")[1]];   // coluna numérica (meta, margem) ou undefined
const reais = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).replace(/\u00a0/g, " ");
const pronto = (k, v) => { const c = numDe(k); const col = k.split("|")[1]; if (col in REGISTROS) return registrosOk(col, v); if (NIVEL_COLS.includes(col)) return true; return LISTAS.includes(col) ? listaOk(v) : !c || !v.trim() || c.ler(v) !== null; };   // dá para gravar?

function Texto({ valor, onChange, onBlur, rotulo, centro, dica, pequeno }) {
  const ref = useRef(null);
  useLayoutEffect(() => { const e = ref.current; if (e) { e.style.height = "auto"; e.style.height = `${e.scrollHeight}px`; } }, [valor]);
  return <textarea ref={ref} rows={1} value={valor} placeholder={dica} aria-label={rotulo} onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
    className="w-full block resize-none overflow-hidden bg-transparent rounded px-2 py-1.5 outline-none focus:bg-orange-50"
    style={{ fontSize: pequeno ? 12 : 14, color: C.text, textAlign: "center", fontWeight: centro ? 600 : 400 }} />;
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

const CORES = { bom: C.green, medio: "#9A6700", ruim: C.red, neutro: C.sub };
// v1800 — força de Porter: pressão (baixa, média, alta) e o motivo
function Nivel({ valor, rotulo, dica, onChange, onBlur }) {
  const x = lerNivel(valor), cor = ["", C.green, "#9A6700", C.red][x.n] || C.sub;
  return <div className="p-1"><select value={x.n} aria-label={`Pressão · ${rotulo}`} onChange={(e) => onChange(JSON.stringify({ ...x, n: Number(e.target.value) }))} onBlur={onBlur} className="w-full bg-transparent text-xs font-semibold outline-none" style={{ color: cor, textAlignLast: "center" }}>{NIVEIS.map((n, i) => <option key={i} value={i}>{n || "Pressão…"}</option>)}</select>
    <Texto pequeno valor={x.t} rotulo={rotulo} dica={dica || "Por quê?"} onChange={(t) => onChange(JSON.stringify({ ...x, t }))} onBlur={onBlur} /></div>;
}
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// v1800 — várias linhas por segmento: indicadores, 5W2H e FMEA
function Registros({ col, vals, mudar, sair, titulo }) {
  const campos = REGISTROS[col], borda = `1px solid ${C.line}`, hoje = hojeISO(), todos = SEGMENTOS.flatMap(([s]) => lerRegistros(col, vals[`${s}|${col}`]));
  const novo = useRef(null), corpo = useRef(null);
  useEffect(() => { if (novo.current) { const a = corpo.current?.querySelector(`[data-seg="${novo.current}"]`); novo.current = null; a?.previousElementSibling?.querySelector("select,textarea,input")?.focus(); } });
  const resumo = col === "acoes" ? `${todos.length} ação(ões) · ${reais(todos.reduce((t, x) => t + (lerValor(x.quanto) || 0), 0))}` : col === "riscos" ? `${todos.length} risco(s) · ${todos.filter((x) => nprDe(x) >= 200).length} crítico(s), com NPR de 200 ou mais` : col === "krs" ? `${todos.length} resultado(s)-chave` : `${todos.length} indicador(es)`;
  return <table data-sem-ordenar className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 1390, tableLayout: "fixed" }}>
    <thead><tr style={{ background: C.navy, color: "#fff" }}><th className="px-3 py-2 font-semibold text-center text-sm" style={{ width: 130, position: "sticky", left: 0, background: C.navy, zIndex: 1 }}>Segmento</th>{campos.map(([k, t]) => <th key={k} className="px-2 py-2 font-semibold text-center text-sm" style={{ width: LARG_REG[k] }}>{t}</th>)}<th style={{ width: 30 }} /></tr></thead>
    <tbody ref={corpo}>{SEGMENTOS.map(([s, nome]) => { const k0 = `${s}|${col}`, l = lerRegistros(col, vals[k0]), grava = (n) => mudar(k0, JSON.stringify(n)), fora = () => sair(k0);
      const seg = <td rowSpan={l.length + 1} className="px-3 py-2 font-semibold text-center align-middle text-sm" style={{ border: borda, borderLeft: `3px solid ${C.accent}`, color: C.navy, background: C.panel2, position: "sticky", left: 0, zIndex: 1 }}>{nome}</td>;
      return <React.Fragment key={s}>
        {l.map((x, i) => { const set = (c, v) => grava(l.map((y, n) => (n === i ? { ...y, [c]: v, ...(c === "sit" && col === "acoes" ? { feito: v === "Concluído" ? hoje : "" } : {}) } : y))), atrasado = x.prazo && x.prazo < hoje && x.sit !== "Concluído"; return <tr key={i}>{i === 0 && seg}
          {campos.map(([c, t, tipo, op]) => { const rot = `${t} — ${nome} · linha ${i + 1}`, v = x[c] ?? "", cls = "w-full bg-transparent rounded px-1 py-1.5 text-center outline-none focus:bg-orange-50"; return <td key={c} className="p-0.5 align-middle" style={{ border: borda }}>
            {tipo === "texto" ? <Texto pequeno valor={v} rotulo={rot} centro={c === "dono"} onChange={(z) => set(c, z)} onBlur={fora} />
              : tipo === "calc" ? <div className="text-center font-bold" title={`${titulo}: gravidade × ocorrência × detecção`} style={{ color: nprDe(x) === null ? C.sub : nprDe(x) >= 200 ? C.red : nprDe(x) >= 100 ? CORES.medio : C.navy }}>{nprDe(x) ?? "—"}</div>
              : tipo === "sel" || tipo === "nota" ? <select value={v} aria-label={rot} onChange={(e) => set(c, e.target.value)} onBlur={fora} className={cls} style={{ textAlignLast: "center", color: v === "Em risco" ? C.red : v === "Concluído" ? C.green : v ? C.text : C.sub }}><option value="">—</option>{(op || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).map((o) => <option key={o} value={o}>{o}</option>)}</select>
              : <input type={tipo === "data" ? "date" : "text"} inputMode={tipo === "valor" || tipo === "numero" ? "decimal" : undefined} placeholder={tipo === "valor" ? "R$" : undefined} value={v} aria-label={rot} title={tipo === "data" && atrasado ? "Prazo vencido" : undefined} onChange={(e) => set(c, e.target.value)} onBlur={() => { const n = tipo === "valor" ? lerValor(v) : null; if (n !== null) { const z = n.toLocaleString("pt-BR", { minimumFractionDigits: 2 }); if (z !== v) set(c, z); } fora(); }} className={cls} style={{ color: (tipo === "valor" && valorRuim(v)) || (tipo === "numero" && v && lerNum(v) === null) || (tipo === "data" && atrasado) ? C.red : C.text }} />}
          </td>; })}
          <td className="text-center" style={{ border: borda }}><button type="button" title="Tirar a linha" aria-label={`Tirar linha ${i + 1} — ${nome}`} onClick={() => grava(l.filter((_, n) => n !== i))} style={{ color: C.sub }}><X size={12} /></button></td></tr>; })}
        <tr data-seg={s}>{!l.length && seg}<td colSpan={campos.length + 1} className="px-2 py-1.5" style={{ border: borda }}><button type="button" aria-label={`Adicionar — ${nome}`} onClick={() => { novo.current = s; grava([...l, { id: novoId() }]); }} className="inline-flex items-center gap-1 text-[11px] hover:underline" style={{ color: C.sub }}><Plus size={11} /> adicionar</button></td></tr>
      </React.Fragment>; })}</tbody>
    <tfoot><tr style={{ background: C.panel2, color: C.navy }}><td className="px-3 py-2 font-semibold text-center text-sm" style={{ border: borda, position: "sticky", left: 0, background: C.panel2 }}>Total</td><td colSpan={campos.length + 1} className="px-3 py-2 font-semibold" style={{ border: borda }}>{resumo}</td></tr></tfoot>
  </table>;
}
// v1800 — a soma das metas cabe na fábrica?
function ResumoCapacidade({ vals, base }) {
  const l = SEGMENTOS.map(([s]) => capacidadeDe(vals, s).fabrica).filter((x) => x !== null), total = l.reduce((a, b) => a + b, 0), md = base?.pecas?.media, mx = base?.pecas?.max;
  if (!l.length || !md) return <div className="text-xs mb-2" style={{ color: C.sub }}>{md ? `Em ${base.anterior.ano} a fábrica entregou em média ${pc(md)} peças por mês; o melhor mês teve ${pc(mx)}. Preencha o ticket médio para comparar com a meta.` : "Preencha o ticket médio para ver as peças necessárias."}</div>;
  const e = total <= md ? ["cabe na média do ano passado", C.green] : total <= mx ? ["passa da média: só cabe no ritmo do melhor mês", CORES.medio] : ["passa até do melhor mês: precisa de mais capacidade ou de terceiros", C.red];
  return <div className="text-xs mb-2 rounded-lg px-3 py-2" style={{ background: C.panel2, color: C.text }}>A meta pede <b>{pc(total)} peças por mês</b> na fábrica e <b style={{ color: e[1] }}>{e[0]}</b>. Em {base.anterior.ano}: média de {pc(md)}, melhor mês com {pc(mx)}.{l.length < SEGMENTOS.length ? ` Contei ${l.length} segmento(s) com ticket preenchido.` : ""}</div>;
}
const pc = (n) => Math.round(n).toLocaleString("pt-BR");
const mi = (n) => `R$ ${(n / 1e6).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi`;
const pct = (n) => `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`;
// colunas calculadas: [texto, cor, explicação]
function calculada(c, vals, s, base) {
  const v = viabilidade(vals, s), dinheiro = (n) => (n === null ? ["—", C.sub] : [reais(n), n < 0 ? C.red : C.navy]);
  if (c === "orcamento") { const n = orcamentoDe(vals, s); return n ? dinheiro(n) : ["—", C.sub]; }
  if (c === "resultado") return dinheiro(resultadoDe(vals, s));
  if (c === "mc") return dinheiro(v.mc);
  if (c === "fixo" || c === "invest") return v[c] ? dinheiro(v[c]) : ["—", C.sub];
  if (c === "pe") return v.pe ? dinheiro(v.pe / 12) : ["—", C.sub];
  if (c === "pepct") return v.pepct ? [pct(v.pepct), v.pepct > 1 ? C.red : v.pepct > 0.8 ? CORES.medio : C.green] : ["—", C.sub];
  if (c === "payback") return v.payback === null ? ["—", C.sub] : v.payback === Infinity ? ["Não se paga", C.red] : [`${Math.ceil(v.payback).toLocaleString("pt-BR")} ${Math.ceil(v.payback) === 1 ? "mês" : "meses"}`, C.navy];
  if (c === "vpl") return dinheiro(v.vpl);
  if (c === "tir") return v.tir === null ? ["—", C.sub] : [v.tir > 10 ? "mais de 1.000%" : pct(v.tir), v.tma !== null && v.tir < v.tma / 100 ? C.red : C.navy];
  if (c === "parecer") return [v.parecer[0], CORES[v.parecer[1]]];
  if (c === "pecas" || c === "fabrica") { const n = capacidadeDe(vals, s)[c]; return n === null ? ["—", C.sub] : [pc(n), C.navy]; }
  if (c === "pressao") { const p = pressaoDe(vals, s); if (!p.n) return ["—", C.sub]; if (p.n < 5) return [`${p.n} de 5`, C.sub, "Marque as 5 forças"]; return p.media < 1.67 ? ["Baixa", C.green] : p.media < 2.34 ? ["Média", CORES.medio] : ["Alta", C.red]; }
  if (c === "fecha") { const t = trimestresDe(vals, s); if (!t.algum || t.dif === null) return ["—", C.sub]; return Math.abs(t.dif) < 0.005 ? ["Fecha", C.green] : [`${t.dif < 0 ? "Faltam" : "Passou"} ${mi(Math.abs(t.dif) * 1e6)}`, C.red]; }
  if (c === "real27") { const p = base?.pedidos; return !p?.n ? ["—", C.sub, "Ainda sem pedidos no ano"] : [mi(p.por[s] || 0), C.navy, s === "VAREJO_FISICO" ? "Pedidos emitidos no ano neste segmento + vendas da loja Nort" : "Pedidos emitidos no ano neste segmento"]; }
  if (c === "real26") { const b = base?.anterior, canal = CANAL_KPI[s]; if (!canal) return ["não medido", C.sub, "Os KPIs não separam a receita deste segmento"]; if (!b?.meses) return ["—", C.sub]; return [mi(b.canais[canal] || 0), C.navy, `Canal ${canal} nos KPIs · ${b.meses} mês(es) lançado(s) em ${b.ano}`]; }
  return ["—", C.sub];
}

// v1809 — rascunho no navegador: o que foi digitado e ainda não chegou ao servidor. { "SEG|coluna": { v: digitado, b: valor do servidor quando começou } }
const igual = (k, a, b) => { const c = k.split("|")[1], n = (t) => (LISTAS.includes(c) ? JSON.stringify(lerLista(t)) : NIVEL_COLS.includes(c) ? JSON.stringify(lerNivel(t)) : c in REGISTROS ? JSON.stringify(lerRegistros(c, t)) : c.startsWith("pdca") ? JSON.stringify({ ...lerCiclo(t), fechado: null }) : String(t ?? "")); return n(a) === n(b); };
const chaveRasc = (id) => `estrategia-${ANO_ESTRATEGIA}-rascunho-${id}`;
const lerRasc = (id) => { try { return JSON.parse(localStorage.getItem(chaveRasc(id)) || "{}") || {}; } catch { return {}; } };
const mudarRasc = (id, k, x) => { try { const r = lerRasc(id); if (x) r[k] = x; else delete r[k]; if (Object.keys(r).length) localStorage.setItem(chaveRasc(id), JSON.stringify(r)); else localStorage.removeItem(chaveRasc(id)); } catch { /* navegador sem armazenamento */ } };
const nomeCampo = (k) => { const [s, c] = k.split("|"); return `${SEGMENTOS.find((x) => x[0] === s)?.[1] || s} · ${PAGINAS.flatMap((p) => blocosDe(p).flatMap((b) => (b.registro ? [[b.registro, b.titulo]] : b.colunas || []))).find((x) => x[0] === c)?.[1] || c}`; };

export default function QuadroEstrategia({ user }) {
  const [vals, setVals] = useState(null);
  const [erro, setErro] = useState(""), [pag, setPag] = useState(PAGINAS[0].id), [base, setBase] = useState(null);
  const [estado, setEstado] = useState("");   // "" | pendente | salvo | erro
  const pend = useRef({}), timer = useRef(null), fila = useRef(null), vivo = useRef(true);
  const srv = useRef({}), [conflitos, setConflitos] = useState([]);   // v1809 — último valor sabido no servidor; rascunhos que outra pessoa também mudou
  const anotar = (k, v) => { pend.current[k] = v; mudarRasc(user.id, k, { v, b: srv.current[k] ?? "" }); };

  useEffect(() => {
    fetch(`/api/estrategia?u=${user.id}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Não consegui abrir o quadro."); 
        const v = d.valores, conf = [];
        srv.current = { ...v };
        for (const [k, x] of Object.entries(lerRasc(user.id))) {   // v1809 — recupera o que não chegou a ser salvo
          if (typeof x?.v !== "string" || igual(k, x.v, v[k])) mudarRasc(user.id, k, null);
          else if (igual(k, x.b, v[k])) { v[k] = x.v; pend.current[k] = x.v; }
          else conf.push([k, x.v]);
        }
        setConflitos(conf);
        for (const k of Object.keys(v)) { const c = numDe(k), n = c ? c.ler(v[k]) : null; if (n !== null) v[k] = c.fmt(n); }
        setVals(v); setBase(d.base || null);
        if (Object.keys(pend.current).length) { setEstado("pendente"); gravarRef.current(); } })
      .catch((e) => setErro(e.message));
  }, [user.id]);

  // grava os campos alterados, um envio por vez (a última versão digitada sempre vence)
  const gravar = () => {
    clearTimeout(timer.current);
    if (fila.current) return fila.current;
    // v1809 — sem nada a enviar, não abre a fila: ela terminava antes de ser guardada e ficava "ocupada" para sempre, e nada mais era salvo
    if (!Object.keys(pend.current).length) { setErro(""); setEstado((s) => (s ? "salvo" : s)); return Promise.resolve(true); }
    const envio = (async () => {
      let falha = "", repetir = false;
      const recusado = {};   // valor recusado (ex.: orçamento com texto) não trava os outros campos
      try {
        for (;;) {
          const item = Object.entries(pend.current).find(([k, v]) => recusado[k] !== v && pronto(k, v));
          if (!item) break;
          const [k, valor] = item, [seg, col] = k.split("|");
          const r = await fetch("/api/estrategia", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, seg, col, valor }) });
          if (!r.ok) { const d = await r.json().catch(() => ({})); falha = d.error || "Não consegui salvar."; if (r.status >= 500) repetir = true; recusado[k] = valor; continue; }
          srv.current[k] = valor;
          if (pend.current[k] === valor) { delete pend.current[k]; mudarRasc(user.id, k, null); } else if (k in pend.current) mudarRasc(user.id, k, { v: pend.current[k], b: valor });
        }
      } catch { repetir = true; falha = "Sem conexão com o sistema — não consegui salvar."; }
      if (repetir && vivo.current) { clearTimeout(timer.current); timer.current = setTimeout(() => gravarRef.current(), 5000); }   // v1767 — tenta de novo sozinho
      const ruim = Object.entries(pend.current).filter(([k, v]) => !pronto(k, v)).map(([k]) => nomeCampo(k));
      setErro(falha); setEstado((s) => (falha ? "erro" : ruim.length ? "invalido" : s ? "salvo" : s));
      return !falha && !ruim.length;
    })();
    fila.current = envio;
    envio.finally(() => { if (fila.current === envio) fila.current = null; });
    return envio;
  };
  const gravarRef = useRef(gravar); gravarRef.current = gravar;
  useEffect(() => {
    // v1809 — fechando a página: manda todos de uma vez (a fila manda um por vez e não daria tempo)
    const tudo = () => { for (const [k, valor] of Object.entries(pend.current)) if (pronto(k, valor)) { const [seg, col] = k.split("|"); fetch("/api/estrategia", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, seg, col, valor }) }).catch(() => {}); } };
    const sair = (e) => { if (Object.keys(pend.current).length) { tudo(); e.preventDefault(); e.returnValue = ""; } };
    const escondeu = () => { if (document.hidden && Object.keys(pend.current).length) gravarRef.current(); };   // trocou de aba ou minimizou
    vivo.current = true;
    window.addEventListener("beforeunload", sair);
    document.addEventListener("visibilitychange", escondeu);
    return () => { vivo.current = false; clearTimeout(timer.current); document.removeEventListener("visibilitychange", escondeu); window.removeEventListener("beforeunload", sair); if (Object.keys(pend.current).length) gravarRef.current(); };
  }, []);

  const mudar = (k, v) => {
    setVals((x) => ({ ...x, [k]: v })); anotar(k, v); setEstado(pronto(k, v) ? "pendente" : "invalido");
    clearTimeout(timer.current);
    // v1767 — tudo grava enquanto digita; meta/orçamento ainda incompleto/inválido espera ficar válido (ou sair do campo)
    if (pronto(k, v)) timer.current = setTimeout(() => gravarRef.current(), 700);
  };
  const sairValor = (k) => {
    const c = numDe(k), n = c.ler(vals[k]), t = n === null ? null : c.fmt(n);
    if (t !== null && t !== vals[k]) { setEstado("pendente"); setVals((x) => ({ ...x, [k]: t })); anotar(k, t); }
    if (k in pend.current) gravar();
  };
  const pagina = PAGINAS.find((p) => p.id === pag), soma = (f) => SEGMENTOS.reduce((t, [k]) => t + (f(k) || 0), 0);
  const sair = (k) => { if (k in pend.current && pronto(k, pend.current[k])) gravar(); };
  const metaDe = (k) => NUMERICAS.meta.ler(vals[`${k}|meta`]) || 0, mgDe = (k) => NUMERICAS.margem.ler(vals[`${k}|margem`]);
  // rodapé: soma; na margem, a média ponderada pela meta dos segmentos que já têm margem
  const rodape = (c, tipo) => {
    if (c === "meta") return NUMERICAS.meta.fmt(Math.round(soma(metaDe) * 1e6) / 1e6);
    if (c === "margem") { const l = SEGMENTOS.map(([k]) => k).filter((k) => mgDe(k) !== null && metaDe(k) > 0), m = l.reduce((t, k) => t + metaDe(k), 0); return m ? NUMERICAS.margem.fmt(Math.round(l.reduce((t, k) => t + metaDe(k) * mgDe(k), 0) / m * 10) / 10) : "—"; }
    if (/^t[1-4]$/.test(c)) return NUMERICAS.meta.fmt(Math.round(soma((k) => NUMERICAS[c].ler(vals[`${k}|${c}`])) * 1e6) / 1e6);
    if (c === "giro") return reais(soma((k) => viabilidade(vals, k).giro));
    if (c === "orcamento") return reais(soma((k) => orcamentoDe(vals, k)));
    if (c === "resultado") return reais(soma((k) => resultadoDe(vals, k)));
    if (["mc", "fixo", "invest", "vpl"].includes(c)) return reais(soma((k) => viabilidade(vals, k)[c]));
    if (c === "pe") return reais(soma((k) => (viabilidade(vals, k).pe || 0) / 12));
    if (c === "pecas" || c === "fabrica") return pc(soma((k) => capacidadeDe(vals, k)[c]));
    if (c === "real26") { const b = base?.anterior; return b?.meses ? mi(Object.values(b.canais).reduce((x, y) => x + y, 0)) : "—"; }
    if (c === "real27") { const p = base?.pedidos; return !p?.n ? "—" : p.semSegmento ? <span title={`${p.semSegmento} pedido(s) sem segmento: estão no total, mas em nenhuma linha`}>{mi(p.total)} *</span> : mi(p.total); }
    if (tipo === "lista") return reais(soma((k) => somaLista(vals[`${k}|${c}`]).ano));
    return "";
  };
  const DICA = { mc: "Meta × margem prevista", fixo: "Custos por mês da guia Estrutura e custos × 12", invest: "Itens de uma vez só da guia Estrutura e custos", giro: "Dinheiro preso até o cliente pagar: estoque e prazo de recebimento", pe: "Ponto de equilíbrio: custo fixo ÷ margem", pepct: "Quanto da meta é preciso vender só para empatar. Acima de 80% é apertado", payback: "Meses para recuperar investimento e capital de giro", tma: "Taxa mínima de atratividade: o retorno mínimo que vale a pena. Não use menos do que custa o seu dinheiro emprestado", vpl: "Valor de hoje dos próximos 5 anos, descontado pela TMA. Positivo = cria valor", tir: "Retorno ao ano do projeto. Compare com a TMA", parecer: "Viável: VPL positivo e ponto de equilíbrio até 80% da meta", pressao: "Média das 5 forças", pecas: "Meta ÷ ticket médio ÷ 12", fabrica: "Peças por mês, menos o que é feito fora", terceiros: "Parte produzida por facções e terceiros", resultado: "Meta × margem prevista − orçamento", orcamento: "Soma da página Estrutura e custos: valores por mês × 12 + valores de uma vez", margem: "Margem de contribuição: o que sobra da venda depois de material, produção, impostos e comissão" };
  const borda = `1px solid ${C.line}`;

  return (
    <div className="w-full">
        <div className="flex items-center gap-3 mb-3">
          <div className="font-bold text-lg" style={{ color: C.navy }}>Desdobramento estratégico {ANO_ESTRATEGIA}</div>
          <div className="flex-1" />
          {estado === "pendente" && <span className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin" /> Salvando…</span>}
          {estado === "salvo" && <span className="flex items-center gap-1 text-xs" style={{ color: C.green }}><Check size={13} /> Salvo</span>}
          {estado === "invalido" && <span className="flex items-center gap-1 text-xs font-semibold" style={{ color: C.red }}><AlertTriangle size={13} /> Ainda não salvo: corrija o valor em vermelho</span>}
          {estado === "erro" && <button onClick={() => { setEstado("pendente"); gravar(); }} className="flex items-center gap-1 text-xs font-semibold" style={{ color: C.red }}><AlertTriangle size={13} /> Não salvou — tentar de novo</button>}
        </div>
        {/* v1802 — mesmas guias do Financeiro */}
        <div role="tablist" className="flex flex-wrap mb-4" style={{ borderBottom: `1px solid ${C.line}` }}>
          {PAGINAS.map((p) => { const ativo = p.id === pag, I = ICONES[p.id]; return (
            <button key={p.id} role="tab" aria-selected={ativo} onClick={() => setPag(p.id)} className="flex items-center gap-1.5 px-2.5 py-2 text-sm font-medium whitespace-nowrap"
              style={{ color: ativo ? C.accent : C.sub, borderBottom: ativo ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}><I size={15} /> {p.nome}</button>); })}
        </div>
        {pagina.pergunta && <div className="mb-3 text-sm" style={{ color: C.text }}><b style={{ color: C.navy }}>{pagina.pergunta}</b> <span style={{ color: C.sub }}>· {pagina.base}</span></div>}
        {erro && <div className="mb-3 p-2 rounded text-sm" style={{ background: "#FDECEA", color: C.red }}>{erro}</div>}
        {conflitos.map(([k, v]) => { const tirar = () => setConflitos((l) => l.filter((x) => x[0] !== k)); return <div key={k} className="mb-3 p-2 rounded text-sm flex items-center gap-3" style={{ background: "#FFF6E5", color: C.text }}>
          <span className="flex-1 min-w-0"><b>{nomeCampo(k)}</b>: você tinha um texto não salvo, e o campo mudou depois. <span className="break-words" style={{ color: C.sub }}>{(() => { const c = k.split("|")[1]; return LISTAS.includes(c) ? lerLista(v).map((x) => `${x.n} ${x.v}`).join("; ") : NIVEL_COLS.includes(c) ? [NIVEIS[lerNivel(v).n], lerNivel(v).t].filter(Boolean).join(": ") : c in REGISTROS ? `${lerRegistros(c, v).length} linha(s)` : c.startsWith("pdca") ? "ciclo do mês" : v; })()}</span></span>
          <button type="button" className="font-semibold shrink-0" style={{ color: C.accent }} onClick={() => { tirar(); mudar(k, v); }}>Usar o meu</button>
          <button type="button" className="shrink-0" style={{ color: C.sub }} onClick={() => { tirar(); mudarRasc(user.id, k, null); }}>Descartar</button></div>; })}
        {!vals ? (!erro && <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>) : (
          <>
            {pag === "monitoramento" && <Monitoramento user={user} vals={vals} setVals={setVals} base={base} mudar={mudar} sair={sair} gravar={gravar} Texto={Texto} irPara={setPag} />}
            {blocosDe(pagina).map((b) => { const cols = b.colunas; return <div key={b.titulo || pagina.id} className="mb-6">
              {b.titulo && <div className="mb-2"><div className="font-bold text-sm" style={{ color: C.navy }}>{b.titulo}</div>{b.nota && <div className="text-xs" style={{ color: C.sub }}>{b.nota}</div>}</div>}
              {b.resumo === "capacidade" && <ResumoCapacidade vals={vals} base={base} />}
              <div className="overflow-x-auto rounded-lg bg-white" style={{ border: borda }}>{b.registro ? <Registros col={b.registro} titulo={b.titulo} vals={vals} mudar={mudar} sair={sair} /> : (
            <table data-sem-ordenar className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 1390, tableLayout: "fixed", height: b.titulo ? undefined : "calc(100vh - 250px)" }}>
              <thead>
                <tr style={{ background: C.navy, color: "#fff" }}>
                  <th className="text-center px-3 py-2 font-semibold" style={{ width: 130, position: "sticky", left: 0, background: C.navy, zIndex: 1 }}>Segmento</th>
                  {cols.map(([c, t]) => <th key={c} title={FORCA[c]?.[1] || DICA[c]} className="px-3 py-2 font-semibold" style={{ width: LARG[c], textAlign: "center" }}>{t}{FORCA[c] && <div className="text-[11px] font-normal" style={{ color: "#C9D3E0" }}>{FORCA[c][0]}</div>}</th>)}
                </tr>
              </thead>
              <tbody>
                {SEGMENTOS.map(([s, nome]) => (
                  <tr key={s}>
                    <td className="px-3 py-2 font-semibold text-center align-middle" style={{ border: borda, borderLeft: `3px solid ${C.accent}`, color: C.navy, background: C.panel2, position: "sticky", left: 0, zIndex: 1 }}>{nome}</td>
                    {cols.map(([c, t, tipo]) => {
                      const k = `${s}|${c}`, v = vals[k] ?? "", rot = `${t} — ${nome}`;
                      if (tipo === "calc") { const [tx, cor, ex] = calculada(c, vals, s, base); return <td key={c} title={ex || DICA[c]} className="px-2 py-1 align-middle text-center font-semibold" style={{ border: borda, color: cor }}>{tx}</td>; }
                      if (tipo === "nivel") return <td key={c} className="p-0 align-middle" style={{ border: borda }}><Nivel valor={v} rotulo={rot} dica={s === SEGMENTOS[0][0] ? FORCA[c]?.[1] : undefined} onChange={(x) => mudar(k, x)} onBlur={() => sair(k)} /></td>;
                      if (tipo === "lista") return <td key={c} className="p-0 align-middle" style={{ border: borda }}><Lista valor={v} col={c} rotulo={rot} onChange={(x) => mudar(k, x)} onBlur={() => { if (k in pend.current && pronto(k, pend.current[k])) gravar(); }} /></td>;
                      return (
                        <td key={c} className="p-1 align-middle cursor-text" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.firstElementChild?.focus(); }} style={{ border: borda }}>
                          {NUMERICAS[c]
                            ? <input value={v} inputMode="decimal" placeholder={NUMERICAS[c].dica} aria-label={rot} onChange={(e) => mudar(k, e.target.value)} onBlur={() => sairValor(k)}
                                className="w-full bg-transparent rounded px-2 py-1.5 text-sm text-center outline-none focus:bg-orange-50" style={{ color: v && NUMERICAS[c].ler(v) === null ? C.red : C.text }} />
                            : <Texto valor={v} rotulo={rot} dica={GUIA[c]} centro={c === "dono"} onChange={(x) => mudar(k, x)} onBlur={() => { if (k in pend.current) gravar(); }} />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              {cols.some((c) => ["num", "calc", "lista"].includes(c[2]) && c[0] !== "pressao") && <tfoot>
                <tr style={{ background: C.panel2, color: C.navy }}>
                  <td className="px-3 py-2 font-semibold text-center" style={{ border: borda, position: "sticky", left: 0, background: C.panel2 }}>{b.titulo ? "Total" : "Total do ano"}</td>
                  {cols.map(([c, , tipo]) => <td key={c} title={c === "margem" ? "Média ponderada pela meta" : DICA[c]} className="px-2 py-2 font-bold text-center" style={{ border: borda }}>{rodape(c, tipo)}</td>)}
                </tr>
              </tfoot>}
            </table>
              )}</div>
            </div>; })}
            {pag === "viabilidade" && base?.admMes > 0 && (() => { const sb = soma((k) => viabilidade(vals, k).sobra), ad = base.admMes * 12; return <div className="text-xs rounded-lg px-3 py-2 -mt-3" style={{ background: C.panel2, color: C.text }}>Os segmentos juntos sobram <b>{reais(sb)}</b> no ano, depois dos custos fixos deles. O administrativo da empresa custou {reais(base.admMes)} por mês em {base.anterior.ano}; repetindo isso, {sb - ad >= 0 ? <>restam <b style={{ color: C.green }}>{reais(sb - ad)}</b></> : <>faltam <b style={{ color: C.red }}>{reais(ad - sb)}</b></>}.</div>; })()}
          </>
        )}
    </div>
  );
}
