"use client";
// v381 — Comercial › Acompanhamento: pedidos do vendedor (master/diretoria: todos) com a situação no PCP
import React, { useEffect, useMemo, useState } from "react";
import { Search, Loader2, ChevronDown, ChevronRight, RefreshCw, AlertTriangle, CheckCircle2, Clock } from "lucide-react";

const C = {
  panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41",
  accent: "#FF6B1A", accentSoft: "#FFF0E6", green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA",
};
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dBR = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const SIT = {
  LEVANTAMENTO: [C.sub, C.panel2], "A PROGRAMAR": [C.yellow, C.yellowSoft], "EM PRODUÇÃO": [C.blue, C.blueSoft], "CONCLUÍDO": [C.green, C.greenSoft],
  FATURADO: [C.green, C.greenSoft], CANCELADO: [C.sub, C.panel2], "FORA DO PCP": [C.red, C.redSoft], "SEM PCP": [C.sub, C.panel2], "EM COMPRAS": [C.accent, C.accentSoft],   // v621
};
const PROG = { ATRASADO: [C.red, C.redSoft, AlertTriangle, "Atrasado"], ADIANTADO: [C.green, C.greenSoft, CheckCircle2, "Adiantado"], OK: [C.blue, C.blueSoft, CheckCircle2, "Em dia"], SEM: [C.sub, C.panel2, Clock, "Sem programação"] };

const semAc = (t) => String(t || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
// v1554 — chip no padrão da Operação (fundo cinza claro, texto colorido, caixa normal)
const rotSit = (t) => String(t || "").toLowerCase().replace(/(^|·\s*)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bpcp\b/gi, "PCP");
const Chip = ({ cor, children, ativo, onClick, titulo }) => {
  const st = { color: ativo ? "#fff" : cor, background: ativo ? cor : C.panel2 };
  return onClick ? <button onClick={onClick} title={titulo} className="inline-block text-[11px] leading-4 px-2.5 py-1 rounded-full font-semibold whitespace-nowrap" style={st}>{children}</button>
    : <span title={titulo} className="inline-block text-[11px] leading-4 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={st}>{children}</span>;
};
// v1554 — autocompletar com a cara do ERP (em vez da lista do navegador)
export function AutoCampo({ valor, setValor, opcoes, placeholder, largura = 200 }) {
  const [ab, setAb] = useState(false);
  const [i, setI] = useState(-1);
  const q = semAc(valor);
  const l = useMemo(() => opcoes.filter((o) => !q || semAc(o).includes(q)).slice(0, 12), [opcoes, q]);
  const escolher = (o) => { setValor(o); setAb(false); setI(-1); };
  return (
    <div className="relative" style={{ minWidth: largura }}>
      <div className="flex items-center gap-1 rounded-lg px-2.5 py-1.5" style={{ background: C.panel, border: `1px solid ${valor ? C.accent : C.line}` }}>
        <input value={valor} placeholder={placeholder} className="flex-1 text-sm outline-none uppercase bg-transparent"
          onChange={(e) => { setValor(e.target.value); setAb(true); setI(-1); }} onFocus={() => setAb(true)} onBlur={() => setTimeout(() => setAb(false), 150)}
          onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setAb(true); setI((x) => Math.min(l.length - 1, x + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); } else if (e.key === "Enter" && ab && l[i]) { e.preventDefault(); escolher(l[i]); } else if (e.key === "Escape") setAb(false); }} />
        {valor ? <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setValor(""); setAb(false); }} style={{ color: C.sub }}>×</button> : <ChevronDown size={13} style={{ color: C.sub }} />}
      </div>
      {ab && l.length > 0 && !(l.length === 1 && semAc(l[0]) === q) && (
        <div className="absolute z-30 left-0 right-0 mt-1 py-1 rounded-lg shadow-lg overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}`, maxHeight: 280 }}>
          {l.map((o, k) => (
            <button key={o} onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(o)} onMouseEnter={() => setI(k)}
              className="block w-full text-left px-3 py-1.5 text-xs font-semibold truncate" style={{ color: C.navy, background: k === i ? C.accentSoft : "transparent" }}>{o}</button>))}
        </div>)}
    </div>
  );
}

export default function Acompanhamento({ user }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [todos, setTodos] = useState(false);
  const [busca, setBusca] = useState("");
  const [fSit, setFSit] = useState("");
  const [fVend, setFVend] = useState("");   // v384 — filtros com autocompletar
  const [fCli, setFCli] = useState("");
  const [de, setDe] = useState(""), [ate, setAte] = useState("");   // v1301 — período de emissão
  const [aberto, setAberto] = useState(null);

  const carregar = async () => {
    setErro(""); setD(null);
    try {
      const r = await fetch(`/api/comercial/acompanhamento?u=${user.id}${todos ? "&todos=1" : ""}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) { setErro(j.error || "Erro ao carregar."); return; }
      setD(j);
    } catch { setErro("Falha de conexão."); }
  };
  useEffect(() => { carregar(); }, [todos]);

  const lista = useMemo(() => {
    const b = busca.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const v = fVend.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""), c = fCli.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return (d?.pedidos || []).filter((p) => (!fSit || p.situacao === fSit)
      && (!v || String(p.vendedor || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(v))
      && (!c || `${p.cliente || ""} ${p.grupoCliente || ""}`.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(c))
      && (!de || String(p.emissao || "").slice(0, 10) >= de) && (!ate || String(p.emissao || "").slice(0, 10) <= ate)
      && (!b || b.split(/\s+/).every((t) => `${p.numero} ${p.cliente} ${p.grupoCliente || ""} ${p.vendedor || ""} ${p.situacao || ""} ${p.etapa || ""} ${dBR(p.emissao)} ${dBR(p.entrega)} ${brl(p.total)} ${p.oc || ""}`.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(t))));
  }, [d, busca, fSit, fVend, fCli, de, ate]);
  const vendedores = useMemo(() => [...new Set((d?.pedidos || []).map((p) => p.vendedor).filter(Boolean))].sort(), [d]);
  const clientes = useMemo(() => [...new Set((d?.pedidos || []).map((p) => p.cliente).filter(Boolean))].sort(), [d]);
  const cont = useMemo(() => { const m = {}; for (const p of d?.pedidos || []) m[p.situacao] = (m[p.situacao] || 0) + 1; return m; }, [d]);
  // v1554 — abre já com o vendedor do usuário (quem não é vendedor escolhe)
  const [vendIni, setVendIni] = useState(false);
  useEffect(() => {
    if (!d?.todos || vendIni || !vendedores.length) return;
    setVendIni(true);
    const n = semAc(user?.nome), pri = n.split(/\s+/)[0];
    const meu = vendedores.find((v) => semAc(v) === n) || vendedores.find((v) => semAc(v) === pri) || vendedores.find((v) => semAc(v) === semAc(`${user?.nome || ""} ${user?.sobrenome || ""}`));
    if (meu) setFVend(meu);
  }, [d, vendedores]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div>
          <div className="text-lg font-bold" style={{ color: C.navy }}>Acompanhamento de pedidos</div>
          <div className="text-xs" style={{ color: C.sub }}>{d?.todos ? "Todos os vendedores (master/diretoria)." : `Seus pedidos${d?.vendedor ? ` · ${d.vendedor}` : ""}.`} Situação = a do item menos avançado no PCP.</div>
        </div>
        <div className="flex-1" />
        <label className="flex items-center gap-1.5 text-xs" style={{ color: C.sub }}><input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> incluir faturados</label>
        <button onClick={carregar} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.panel2, color: C.navy }}><RefreshCw size={13} /> Atualizar</button>
      </div>

      {d && (<>
        {/* v1301 — busca no canto superior esquerdo e, ao lado, vendedor, cliente e período de emissão */}
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <div className="flex items-center gap-2 rounded-lg px-3 py-1.5" style={{ background: C.panel, border: `1px solid ${busca ? C.accent : C.line}`, width: 320 }}>
            <Search size={14} style={{ color: C.sub }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar: pedido, cliente, vendedor, valor, OC…" className="flex-1 text-sm outline-none" />
            {busca && <button onClick={() => setBusca("")} style={{ color: C.sub }}>×</button>}
          </div>
          {d.todos && <AutoCampo valor={fVend} setValor={setFVend} opcoes={vendedores} placeholder="Vendedor" largura={180} />}
          <AutoCampo valor={fCli} setValor={setFCli} opcoes={clientes} placeholder="Cliente" largura={260} />
          <div className="flex items-center gap-1.5 text-xs" style={{ color: C.sub }}>Emissão de
            <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm" style={{ background: C.panel, border: `1px solid ${de ? C.accent : C.line}`, color: C.text }} />
            até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm" style={{ background: C.panel, border: `1px solid ${ate ? C.accent : C.line}`, color: C.text }} />
            {(de || ate) && <button onClick={() => { setDe(""); setAte(""); }} style={{ color: "#001E41" }}>limpar</button>}
          </div>
          <span className="text-xs" style={{ color: C.sub }}>{lista.length} pedido(s)</span>
        </div>
        <div className="flex flex-wrap gap-2 mb-3">
          {Object.entries(cont).map(([k, n]) => { const [c] = SIT[k] || SIT["SEM PCP"]; return (
            <Chip key={k} cor={c} ativo={fSit === k} onClick={() => setFSit(fSit === k ? "" : k)}>{rotSit(k)} · {n}</Chip>); })}
        </div>
      </>)}

      {erro && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!d && !erro && <div style={{ color: C.sub }}><Loader2 size={16} className="animate-spin inline" /> Carregando…</div>}
      {d && (
        <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <table className="w-full text-sm" style={{ minWidth: 820 }}>
            <thead className="text-xs"><tr style={{ background: C.panel2, color: C.sub }}>
              {["", "Pedido", "Emissão", "Cliente", ...(d.todos ? ["Vendedor"] : []), "Valor total", "Entrega", "Situação"].map((h, i) => (
                <th key={i} className={`px-3 py-2 font-semibold ${h === "Valor total" ? "text-right" : "text-left"}`}>{h}</th>))}
            </tr></thead>
            <tbody>
              {!lista.length && <tr><td colSpan={9} className="px-3 py-8 text-center" style={{ color: C.sub }}>Nenhum pedido{busca || fSit || fVend || fCli || de || ate ? " com estes filtros" : ""}.</td></tr>}
              {lista.map((p) => { const [c, bg] = SIT[p.situacao] || SIT["SEM PCP"]; const ab = aberto === p.numero; return (
                <React.Fragment key={p.numero}>
                  <tr onClick={() => setAberto(ab ? null : p.numero)} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}`, background: ab ? C.panel2 : undefined }}>
                    <td className="pl-3 pr-1 py-2" style={{ color: C.sub }}>{ab ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                    <td className="px-3 py-2 font-semibold whitespace-nowrap" style={{ color: C.navy }}>{p.numero}</td>
                    <td className="px-3 py-2 whitespace-nowrap" style={{ color: C.sub }}>{dBR(p.emissao)}</td>
                    <td className="px-3 py-2" style={{ maxWidth: 360, color: C.text }}><div className="truncate" title={p.cliente}>{p.cliente}</div>
                      <div className="text-[11px] truncate" style={{ color: C.sub }}>{p.itens || 0} item(ns){p.oc ? ` · OC ${p.oc}` : ""}</div></td>
                    {d.todos && <td className="px-3 py-2 whitespace-nowrap" style={{ color: C.sub }}>{p.vendedor || "—"}</td>}
                    <td className="px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{p.total ? `R$ ${brl(p.total)}` : "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap" style={{ color: C.sub }}>{dBR(p.entrega)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Chip cor={c}>{rotSit(p.situacao)}{p.etapa ? ` · ${rotSit(p.etapa)}` : ""}</Chip>
                      {p.parcial && <span className="ml-1"><Chip cor={C.yellow}>Faturado em parte</Chip></span>}
                    </td>
                  </tr>
                  {ab && <tr style={{ background: C.panel2 }}><td colSpan={9} className="px-4 pb-4 pt-1"><DetalhePcp user={user} numero={p.numero} /></td></tr>}
                </React.Fragment>
              ); })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// v1301 — também usado no card do pedido na Operação (op: acesso pela Operação; vazio: mostra o fallback)
export function DetalhePcp({ user, numero, op = false, vazio = null }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [abertoItem, setAbertoItem] = useState(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/comercial/acompanhamento?u=${user.id}&numero=${encodeURIComponent(numero)}${op ? "&op=1" : ""}`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json(); if (!vivo) return; if (!r.ok) setErro(j.error || "Erro"); else setD(j); })
      .catch(() => vivo && setErro("Falha de conexão."));
    return () => { vivo = false; };
  }, [numero]);
  if (erro) return <div className="p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>;
  if (!d) return <div className="text-xs py-2" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin inline" /> Lendo o PCP…</div>;
  if (!d.itens.length) return vazio || <div className="text-xs py-2" style={{ color: C.sub }}>Este pedido não está no PCP.</div>;
  return (
    <div className="rounded-lg overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      {d.agrupado && <div className="px-3 py-1.5 text-[11px]" style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>Produzido junto com outros pedidos na OP {d.ops.join(", ")} (agrupamento).</div>}
      <table className="w-full text-xs">
        <thead><tr style={{ color: C.sub }}>
          {["Peça", "Peças", "Situação", "Desde", "Programação", "Entrega"].map((h) => <th key={h} className="px-3 py-1.5 text-left font-semibold">{h}</th>)}
        </tr></thead>
        <tbody>
          {d.itens.map((i) => { const [c, bg] = SIT[i.situacao] || SIT["SEM PCP"]; const [pc, pbg, PI, pt] = PROG[i.prog?.k] || PROG.SEM; const ab = abertoItem === i.itemCode; return (
            <React.Fragment key={i.itemCode}>
              <tr className="cursor-pointer" onClick={() => setAbertoItem(ab ? null : i.itemCode)} style={{ borderTop: `1px solid ${C.line}`, opacity: i.complemento || i.removido ? 0.55 : 1 }}>
                <td className="px-3 py-1.5"><div className="font-semibold" style={{ color: C.text, textDecoration: i.removido ? "line-through" : "none" }}>{i.produto}</div>
                  {i.removido && <div className="text-[10px] font-bold" style={{ color: C.red }} title="O item saiu do pedido no ERP, mas o PCP ainda o mantém: o PCP precisa excluir">REMOVIDO DO PEDIDO · AINDA NO PCP</div>}
                  <div className="text-[10px]" style={{ color: C.sub }}>{i.itemCode}{i.complemento ? " · complemento (corte)" : ""}{i.prestador ? ` · ${i.prestador}` : ""}</div></td>
                <td className="px-3 py-1.5 tabular-nums">{i.complemento ? `corte ${i.quantidade}` : i.pecas}</td>
                <td className="px-3 py-1.5 whitespace-nowrap"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ color: c, background: bg }}>{i.situacao}{i.etapa && i.situacao === "EM PRODUÇÃO" ? ` · ${i.etapa}` : ""}</span></td>
                <td className="px-3 py-1.5 whitespace-nowrap">{dBR(i.desde)}</td>
                <td className="px-3 py-1.5"><span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: pc, background: pbg }}><PI size={11} /> {pt}</span>
                  <div className="text-[10px] mt-0.5" style={{ color: C.sub }}>{i.prog?.t}</div></td>
                <td className="px-3 py-1.5 whitespace-nowrap" style={{ color: i.entrega && i.situacao !== "CONCLUÍDO" && i.entrega < new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) ? C.red : C.text }}
                  title={i.entrega && i.situacao !== "CONCLUÍDO" && i.entrega < new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) ? "prazo de entrega já passou" : undefined}>{dBR(i.entrega)}</td>
              </tr>
              {ab && i.etapas.length > 0 && (
                <tr><td colSpan={6} className="px-6 pb-2">
                  <table className="w-full text-[11px]"><thead><tr style={{ color: C.sub }}>
                    {["Etapa", "Prestador", "Programado", "Real", ""].map((h) => <th key={h} className="py-0.5 text-left font-semibold">{h}</th>)}</tr></thead>
                    <tbody>{i.etapas.map((e, k) => (
                      <tr key={k} style={{ borderTop: `1px solid ${C.line}` }}>
                        <td className="py-0.5">{e.etapa}{e.subetapa ? ` · ${e.subetapa}` : ""}</td><td className="py-0.5" style={{ color: C.sub }}>{e.prestador || "—"}</td>
                        <td className="py-0.5">{dBR(e.inicio)} → {dBR(e.planejadoFim)}</td><td className="py-0.5">{dBR(e.entrada)} → {e.saida ? dBR(e.saida) : "em curso"}</td>
                        <td className="py-0.5" style={{ color: e.concluida ? C.green : C.blue }}>{e.concluida ? "concluída" : "aberta"}</td>
                      </tr>))}</tbody></table>
                </td></tr>
              )}
            </React.Fragment>
          ); })}
        </tbody>
      </table>
    </div>
  );
}
