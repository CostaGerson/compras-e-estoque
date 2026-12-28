"use client";
// v1475 — Financeiro › Pedidos em andamento: a mesma lista e a mesma ordem da Operação (só Meridian), com o lado financeiro.
//   Colunas: pedido · lançamento · cliente · peças a faturar · valor a faturar · entrega prevista (fim da programação do PCP) ·
//   condição · já recebido · a receber no mês · fora do mês · situação (status PCP da Operação). Clicar nos valores abre os lançamentos.
import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Search, X, RefreshCw, Download, ChevronLeft, ChevronRight } from "lucide-react";
import { CardKpi, ChipFase, PedidoTela, useSyncFaturamento } from "./producaoGestao";
import { COMPONENTES } from "@/lib/componentesPedido";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA" };
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dBR = (s) => (s ? `${String(s).slice(8, 10)}/${String(s).slice(5, 7)}/${String(s).slice(0, 4)}` : "—");
const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const mesTxt = (c) => `${MESES[Number(c.slice(5, 7)) - 1]}/${c.slice(0, 4)}`;
const mesCurto = (c) => `${MESES[Number(c.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}/${c.slice(2, 4)}`;
const somaMes = (c, n) => { const d = new Date(`${c}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const hojeComp = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);

// valor clicável: abre a lista de lançamentos (descrição, data, valor)
function Valor({ v, itens, titulo, cor, rotuloData }) {
  const [ab, setAb] = useState(false);
  useEffect(() => { if (!ab) return; const f = () => setAb(false); window.addEventListener("click", f); return () => window.removeEventListener("click", f); }, [ab]);
  if (!(v > 0.004)) return <span style={{ color: C.sub }}>—</span>;
  return (
    <span className="relative inline-block">
      <button type="button" onClick={(e) => { e.stopPropagation(); setAb(!ab); }} className="font-semibold tabular-nums underline decoration-dotted underline-offset-2" style={{ color: cor || C.text }}>{num(v)}</button>
      {ab && <div onClick={(e) => e.stopPropagation()} className="absolute z-40 right-0 mt-1 p-3 rounded-lg shadow-xl text-left" style={{ background: C.panel, border: `1px solid ${C.line}`, minWidth: 340 }}>
        <div className="text-[10px] font-bold uppercase mb-1.5" style={{ color: C.sub }}>{titulo}</div>
        {itens.map((x, i) => (
          <div key={i} className="flex items-start gap-3 py-1 text-xs" style={{ borderTop: i ? `1px solid ${C.line}` : "none" }}>
            <span className="tabular-nums whitespace-nowrap" style={{ color: x.obs === "vencida" ? C.red : C.sub }}>{x.data ? dBR(x.data) : "—"}</span>
            <span className="flex-1 min-w-0" style={{ color: C.text }}>{x.desc}{x.previsto && <span style={{ color: C.yellow }}> · prevista</span>}{x.obs && <span style={{ color: x.obs === "vencida" ? C.red : C.sub }}> · {x.obs}</span>}</span>
            <span className="tabular-nums font-semibold whitespace-nowrap">{num(x.valor)}</span>
          </div>))}
        <div className="flex justify-between pt-1.5 mt-1 text-xs font-bold" style={{ borderTop: `1px dashed ${C.line}` }}><span>Total</span><span className="tabular-nums">{num(v)}</span></div>
        <div className="text-[10px] mt-1" style={{ color: C.sub }}>{rotuloData}</div>
      </div>}
    </span>
  );
}

export default function FinAndamento({ user }) {
  const [comp, setComp] = useState(hojeComp());
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [q, setQ] = useState("");
  const [lendo, setLendo] = useState(false);
  const [aberto, setAberto] = useState(null);
  const carregar = (c = comp) => { setLendo(true); return fetch(`/api/fin/andamento?u=${user.id}&competencia=${c}`, { cache: "no-store" }).then(async (r) => { const x = await r.json(); if (!r.ok) throw new Error(x.error || "erro"); setD(x); setErro(""); })
    .catch((e) => setErro(e.message)).finally(() => setLendo(false)); };
  useEffect(() => { carregar(comp); }, [comp]);
  useEffect(() => { const t = setInterval(() => carregar(comp), 60000); return () => clearInterval(t); }, [comp]);   // acompanha a Operação
  useSyncFaturamento(() => carregar(comp), 60000);
  const lista = useMemo(() => {
    const ts = sem(q).split(/\s+/).filter(Boolean);
    return (d?.pedidos || []).filter((p) => !ts.length || ts.every((t) => sem(`${p.numero} ${p.cliente} ${p.oc || ""} ${p.itensTxt} ${p.condicao || ""} ${num(p.valorFaturar)}`).includes(t)));
  }, [d, q]);
  const excel = () => {
    const cab = ["Pedido", "Lançamento", "Cliente", "Peças a faturar", "Valor a faturar", "Entrega prevista", "Condição", "Já recebido", "A receber no mês", "Fora do mês", "Situação"];
    const L = lista.map((p) => [p.numero, dBR(p.lancamento), p.cliente, p.pecasFaturar, num(p.valorFaturar), dBR(p.entregaPrevista), p.condicao || "", num(p.recebido.total), num(p.noMes.total), num(p.foraMes.total), p.fase]);
    const csv = "﻿" + [cab, ...L].map((l) => l.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `pedidos-em-andamento-${comp}.csv`; a.click();
  };
  const R = d?.resumo;
  const totRec = R ? R.noMes + R.foraMes : 0;
  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div className="flex items-center rounded-lg" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
          <button onClick={() => setComp(somaMes(comp, -1))} className="px-2 py-1.5" style={{ color: C.sub }}><ChevronLeft size={15} /></button>
          <span className="px-2 text-sm font-semibold" style={{ color: C.navy, minWidth: 130, textAlign: "center" }}>{mesTxt(comp)}</span>
          <button onClick={() => setComp(somaMes(comp, 1))} className="px-2 py-1.5" style={{ color: C.sub }}><ChevronRight size={15} /></button>
        </div>
        <div className="text-xs flex-1 flex items-center gap-2" style={{ color: C.sub }}>
          Mesmos pedidos da Operação (só Meridian){d?.sync?.em ? ` · PCP lido ${new Date(d.sync.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : ""}
          <button onClick={() => carregar(comp)} title="Atualizar" className="p-1 rounded" style={{ color: C.sub }}>{lendo ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}</button>
        </div>
        {d && <button onClick={excel} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold" style={{ border: `1px solid ${C.green}`, color: C.green, background: C.panel }}><Download size={13} /> Excel ({lista.length})</button>}
      </div>
      {erro && <div className="text-sm mb-3" style={{ color: C.red }}>{erro}</div>}
      {!d && !erro && <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Lendo a Operação…</div>}
      {d && <>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
          <CardKpi rotulo="Pedidos em andamento · a faturar" n={R.pedidos} total={R.pedidos} cor={C.navy} sub={`${brl(R.valorFaturar)} a faturar`} pecas={R.pecas} />
          <CardKpi rotulo={`A receber em ${mesCurto(comp)}`} n={brl(R.noMes)} pct={totRec ? R.noMes / totRec : 0} cor={C.green} sub={`${R.pedidosNoMes} pedido(s) · contas em aberto e previstas`} />
          <CardKpi rotulo="Fora do mês" n={brl(R.foraMes)} pct={totRec ? R.foraMes / totRec : 0} cor={C.accent} sub={`${R.pedidosForaMes} pedido(s) · depois de ${mesCurto(comp)}`} />
        </div>
        {R.porMes?.length > 0 && <div className="rounded-xl p-3 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="text-[11px] font-bold uppercase mb-2" style={{ color: C.navy }}>Previsão por mês</div>
          <div className="flex gap-2 flex-wrap">{R.porMes.map((m) => <button key={m.competencia} onClick={() => setComp(m.competencia)} className="px-3 py-1.5 rounded-lg text-left"
            style={{ background: m.competencia === comp ? C.accentSoft : C.panel2, border: `1px solid ${m.competencia === comp ? C.accent : C.line}` }}>
            <div className="text-[10px] font-semibold uppercase" style={{ color: C.sub }}>{mesCurto(m.competencia)}</div><div className="text-sm font-bold" style={{ color: C.navy }}>{brl(m.valor)}</div></button>)}</div>
        </div>}
        <div className="flex items-center gap-2 mb-2">
          <div className="flex items-center gap-2 px-2 rounded" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
            <Search size={14} style={{ color: C.sub }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, nº do pedido, valor ou item…" className="py-1.5 text-sm outline-none w-72" />
            {q && <button onClick={() => setQ("")} style={{ color: C.sub }}><X size={13} /></button>}
          </div>
          <div className="text-sm font-semibold ml-1" style={{ color: C.navy }}>{lista.length} pedido(s)</div>
        </div>
        <div className="rounded-xl overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <table className="w-full text-[13px]">
            <thead><tr className="text-xs" style={{ background: C.panel2, color: C.sub }}>
              {[["Pedido"], ["Lançamento"], ["Cliente"], ["Peças a faturar", "r"], ["Valor a faturar", "r"], ["Entrega prevista", "c"], ["Condição"], ["Já recebido", "r"], [`A receber em ${mesCurto(comp)}`, "r"], ["Fora do mês", "r"], ["Situação", "c"]]
                .map(([h, al]) => <th key={h} className={`px-2 py-2 font-semibold whitespace-nowrap ${al === "r" ? "text-right" : al === "c" ? "text-center" : "text-left"}`}>{h}</th>)}
            </tr></thead>
            <tbody>
              {!lista.length && <tr><td colSpan={11} className="px-3 py-8 text-center" style={{ color: C.sub }}>Nenhum pedido.</td></tr>}
              {lista.map((p) => (
                <tr key={p.numero} onClick={() => setAberto(p.numero)} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}` }}>
                  <td className="px-2 py-2 font-bold whitespace-nowrap" style={{ color: C.navy }}>{p.numero}</td>
                  <td className="px-2 py-2 whitespace-nowrap tabular-nums" style={{ color: C.sub }}>{dBR(p.lancamento)}</td>
                  <td className="px-2 py-2" style={{ maxWidth: 230 }}><div className="truncate" title={p.cliente}>{p.cliente}</div>
                    <div className="text-[11px] truncate" style={{ color: C.sub }}>{p.nItens} item(ns){p.oc ? ` · OC ${p.oc}` : ""}</div></td>
                  <td className="px-2 py-2 text-right tabular-nums">{Number(p.pecasFaturar).toLocaleString("pt-BR")}</td>
                  <td className="px-2 py-2 text-right tabular-nums font-semibold">{num(p.valorFaturar)}</td>
                  <td className="px-2 py-2 text-center whitespace-nowrap tabular-nums" style={{ color: p.status === "ATRASADO" ? C.red : C.text }} title={p.prazo ? `prazo do pedido ${dBR(p.prazo)}` : ""}>{dBR(p.entregaPrevista)}</td>
                  <td className="px-2 py-2 text-xs" style={{ color: C.sub, maxWidth: 130 }}><div className="truncate" title={p.condicao || ""}>{p.condicao || "—"}</div></td>
                  <td className="px-2 py-2 text-right"><Valor v={p.recebido.total} itens={p.recebido.itens} titulo={`Recebido · pedido ${p.numero}`} cor={C.green} rotuloData="data do recebimento" /></td>
                  <td className="px-2 py-2 text-right"><Valor v={p.noMes.total} itens={p.noMes.itens} titulo={`A receber até ${mesCurto(comp)} · pedido ${p.numero}`} cor={C.navy} rotuloData="data prevista do recebimento (vencida = já devia ter entrado)" /></td>
                  <td className="px-2 py-2 text-right"><Valor v={p.foraMes.total} itens={p.foraMes.itens} titulo={`A receber depois de ${mesCurto(comp)} · pedido ${p.numero}`} cor={C.blue} rotuloData="data prevista do recebimento" /></td>
                  <td className="px-2 py-2 text-center whitespace-nowrap"><ChipFase f={p.fase} /></td>
                </tr>))}
            </tbody>
            {lista.length > 0 && <tfoot><tr className="text-xs font-bold" style={{ borderTop: `2px solid ${C.line}`, background: C.panel2 }}>
              <td className="px-2 py-2" colSpan={3}>Total</td>
              <td className="px-2 py-2 text-right tabular-nums">{lista.reduce((s, p) => s + p.pecasFaturar, 0).toLocaleString("pt-BR")}</td>
              <td className="px-2 py-2 text-right tabular-nums">{num(lista.reduce((s, p) => s + p.valorFaturar, 0))}</td>
              <td colSpan={2} />
              <td className="px-2 py-2 text-right tabular-nums">{num(lista.reduce((s, p) => s + p.recebido.total, 0))}</td>
              <td className="px-2 py-2 text-right tabular-nums">{num(lista.reduce((s, p) => s + p.noMes.total, 0))}</td>
              <td className="px-2 py-2 text-right tabular-nums">{num(lista.reduce((s, p) => s + p.foraMes.total, 0))}</td>
              <td />
            </tr></tfoot>}
          </table>
        </div>
      </>}
      {aberto && <PedidoTela numero={aberto} user={user} componentes={COMPONENTES} veVal onClose={() => { setAberto(null); carregar(comp); }} />}
    </div>
  );
}
