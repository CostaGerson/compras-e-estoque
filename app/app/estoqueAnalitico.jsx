"use client";
// v1205 — analítico do artigo no saldo de estoque: resumo, matriz de cores com o saldo de cada uma,
//   entradas × saídas por mês e preço pago ao longo do tempo (NFs de compra).
import React, { useEffect, useMemo, useState } from "react";
import { X, Loader2 } from "lucide-react";

const C = { panel: "#FFFFFF", panel2: "#F5F6F8", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF1E8", navy: "#001E41", green: "#12A150", red: "#E5484D", blue: "#2E6BD6" };
const nf = (v, d = 2) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: d });
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const U = { KG: "kg", M: "m", UN: "un", PC: "pç", MT: "m", PACOTE: "pct" };
const un = (u) => U[String(u || "").toUpperCase()] || String(u || "").toLowerCase();
const mesTxt = (m) => { const [a, mm] = m.split("-"); return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(mm) - 1]}/${a.slice(2)}`; };
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");

export function BotaoA({ onClick }) {
  return <button onClick={(e) => { e.stopPropagation(); onClick(); }} title="Analítico do artigo" className="ce-bt inline-flex items-center justify-center rounded-md text-[11px] font-black"
    style={{ width: 22, height: 22, border: `1px solid ${C.navy}`, color: C.navy, background: "#fff" }}>A</button>;
}

function Card({ rot, val, sub, cor }) {
  return <div className="rounded-lg px-3 py-2" style={{ background: C.panel2 }}><div className="text-[10px] uppercase tracking-wide" style={{ color: C.sub }}>{rot}</div>
    <div className="text-lg font-bold tabular-nums" style={{ color: cor || C.text }}>{val}</div>{sub && <div className="text-[11px]" style={{ color: C.sub }}>{sub}</div>}</div>;
}

// barras entrada × saída por mês
function GraficoMovs({ serie, u }) {
  if (!serie.length) return <div className="text-xs py-6 text-center" style={{ color: C.sub }}>Sem movimentação registrada.</div>;
  const W = 560, H = 170, P = { l: 44, r: 8, t: 10, b: 24 };
  const max = Math.max(1, ...serie.flatMap((s) => [s.entrada, s.saida]));
  const bw = (W - P.l - P.r) / serie.length, y = (v) => P.t + (H - P.t - P.b) * (1 - v / max);
  const ticks = [0, max / 2, max];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }}>
      {ticks.map((t, i) => <g key={i}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke={C.line} /><text x={P.l - 4} y={y(t) + 3} fontSize="9" textAnchor="end" fill={C.sub}>{nf(t, 0)}</text></g>)}
      {serie.map((s, i) => {
        const x = P.l + i * bw, w = Math.max(3, bw / 2 - 4);
        return <g key={s.mes}>
          <rect x={x + 3} y={y(s.entrada)} width={w} height={H - P.b - y(s.entrada)} fill={C.green} rx="2"><title>{`${mesTxt(s.mes)} · entrada ${nf(s.entrada)} ${u}`}</title></rect>
          <rect x={x + 3 + w + 2} y={y(s.saida)} width={w} height={H - P.b - y(s.saida)} fill={C.red} rx="2"><title>{`${mesTxt(s.mes)} · saída ${nf(s.saida)} ${u}`}</title></rect>
          <text x={x + bw / 2} y={H - 8} fontSize="9" textAnchor="middle" fill={C.sub}>{mesTxt(s.mes)}</text>
        </g>;
      })}
    </svg>
  );
}

// linha do preço pago (R$/unidade) por compra
function GraficoPreco({ precos, u }) {
  if (!precos.length) return <div className="text-xs py-6 text-center" style={{ color: C.sub }}>Sem compras com preço registradas.</div>;
  const W = 560, H = 170, P = { l: 52, r: 10, t: 12, b: 24 };
  const vs = precos.map((p) => p.valor), min = Math.min(...vs), max = Math.max(...vs), pad = (max - min) * 0.15 || max * 0.1 || 1;
  const lo = Math.max(0, min - pad), hi = max + pad;
  const t0 = new Date(precos[0].data).getTime(), t1 = new Date(precos[precos.length - 1].data).getTime();
  const x = (d) => P.l + (t1 > t0 ? (new Date(d).getTime() - t0) / (t1 - t0) : 0.5) * (W - P.l - P.r);
  const y = (v) => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo));
  const pts = precos.map((p) => `${x(p.data)},${y(p.valor)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }}>
      {[lo, (lo + hi) / 2, hi].map((t, i) => <g key={i}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke={C.line} /><text x={P.l - 4} y={y(t) + 3} fontSize="9" textAnchor="end" fill={C.sub}>{brl(t)}</text></g>)}
      <polyline points={pts} fill="none" stroke={C.accent} strokeWidth="2" />
      {precos.map((p, i) => <circle key={i} cx={x(p.data)} cy={y(p.valor)} r="3.5" fill="#fff" stroke={C.accent} strokeWidth="2"><title>{`${dBR(p.data)} · NF ${p.nf || "—"} · ${brl(p.valor)}/${u} · ${nf(p.quantidade)} ${u}`}</title></circle>)}
      <text x={P.l} y={H - 8} fontSize="9" fill={C.sub}>{dBR(precos[0].data)}</text>
      <text x={W - P.r} y={H - 8} fontSize="9" textAnchor="end" fill={C.sub}>{dBR(precos[precos.length - 1].data)}</text>
    </svg>
  );
}

export default function AnaliticoArtigo({ itens, master, Bolinha, onClose }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    fetch(`/api/estoque/analitico?ids=${itens.map((a) => a.id).join(",")}`).then((r) => r.json()).then(setD).catch(() => setD({ error: "Não foi possível carregar." }));
  }, [itens]);
  const a0 = itens[0];
  const u = un(a0?.unidade);
  const cores = useMemo(() => (d?.artigos || []).slice().sort((x, y) => (y.quantidade || 0) - (x.quantidade || 0)), [d]);
  const maxQ = Math.max(1, ...cores.map((c) => c.quantidade || 0));
  const saldo = cores.reduce((s, c) => s + (c.quantidade || 0), 0);
  const vols = cores.reduce((s, c) => s + (c.volumes || 0), 0);
  const valor = cores.reduce((s, c) => s + (c.valorUnitario || 0) * (c.quantidade || 0), 0);
  const unidades = [...new Set(cores.map((c) => c.unidade))];
  const ult = d?.precos?.length ? d.precos[d.precos.length - 1] : null;
  const giro = d && d.totalSaidas && saldo ? saldo / (d.totalSaidas / Math.max(1, d.serie.length)) : null;   // meses de estoque no ritmo de saída
  const info = cores.find((c) => c.composicao || c.largura || c.gramatura) || cores[0] || {};
  return (
    <div onClick={onClose} className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: "rgba(3,10,22,.55)" }}>
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden flex flex-col" style={{ maxWidth: 1080, maxHeight: "92vh", background: C.panel, boxShadow: "0 20px 60px rgba(0,0,0,.35)" }}>
        <div className="flex items-start gap-3 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: C.accent }}>Analítico do artigo</div>
            <div className="text-lg font-bold" style={{ color: C.navy }}>{a0?.artigoInterno || a0?.nome}</div>
            <div className="text-xs" style={{ color: C.sub }}>{a0?.fornecedor?.nome || "—"} · {itens.length} cor(es){[info.composicao, info.largura && `${nf(info.largura)} m`, info.gramatura && `${nf(info.gramatura, 0)} g/m²`].filter(Boolean).length ? ` · ${[info.composicao, info.largura && `${nf(info.largura)} m`, info.gramatura && `${nf(info.gramatura, 0)} g/m²`].filter(Boolean).join(" · ")}` : ""}</div>
          </div>
          <button onClick={onClose} className="ml-auto"><X size={20} style={{ color: C.sub }} /></button>
        </div>
        {!d ? <div className="p-10 text-center text-sm" style={{ color: C.sub }}><Loader2 size={18} className="inline animate-spin" /> Montando o analítico…</div> : d.error ? <div className="p-6 text-sm" style={{ color: C.red }}>{d.error}</div> : (
          <div className="p-5 overflow-auto space-y-4">
            <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
              <Card rot="Saldo" val={unidades.length === 1 ? `${nf(saldo)} ${u}` : "várias un."} sub={`${vols} volume(s)`} cor={C.accent} />
              {master && <Card rot="Valor em estoque" val={brl(valor)} />}
              {master && <Card rot="Último preço" val={ult ? brl(ult.valor) : "—"} sub={ult ? `NF ${ult.nf || "—"} · ${dBR(ult.data)}` : null} />}
              {master && <Card rot="Preço médio pago" val={d.precoMedio ? brl(d.precoMedio) : "—"} sub={`${d.precos.length} compra(s)`} />}
              <Card rot="Entradas" val={`${nf(d.totalEntradas)} ${u}`} cor={C.green} />
              <Card rot="Saídas" val={`${nf(d.totalSaidas)} ${u}`} cor={C.red} />
              <Card rot="Cobertura" val={giro ? `${nf(giro, 1)} mês(es)` : "—"} sub={giro ? "no ritmo médio de saída" : "sem saídas"} />
            </div>

            <div className="rounded-xl p-3" style={{ border: `1px solid ${C.line}` }}>
              <div className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: C.navy }}>Matriz de cores · saldo disponível</div>
              <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }}>
                {cores.map((c) => {
                  const baixo = c.estoqueMinimo != null && (c.quantidade || 0) < c.estoqueMinimo;
                  return (
                    <div key={c.id} className="rounded-lg p-2" style={{ border: `1px solid ${baixo ? C.red : C.line}`, opacity: c.quantidade > 0 ? 1 : 0.5 }}>
                      <div className="flex items-center gap-1.5">
                        <span style={{ transform: "scale(1.6)", transformOrigin: "left center", display: "inline-flex", marginRight: 8 }}>{Bolinha ? <Bolinha cor={c.cor} hex={c.corHex} mescla={c.corMescla} /> : null}</span>
                        <span className="text-xs font-semibold truncate" title={c.cor}>{c.cor || "sem cor"}</span>
                      </div>
                      <div className="flex items-baseline justify-between mt-1">
                        <b className="text-sm tabular-nums" style={{ color: baixo ? C.red : C.text }}>{nf(c.quantidade)} {un(c.unidade)}</b>
                        <span className="text-[11px]" style={{ color: C.sub }}>{c.volumes} vol.</span>
                      </div>
                      <div className="h-1.5 rounded-full mt-1" style={{ background: C.panel2 }}><div className="h-1.5 rounded-full" style={{ width: `${Math.max(2, ((c.quantidade || 0) / maxQ) * 100)}%`, background: baixo ? C.red : C.accent }} /></div>
                      {(c.codigo || baixo) && <div className="text-[10px] mt-0.5" style={{ color: baixo ? C.red : C.sub }}>{c.codigo ? `cód. ${c.codigo}` : ""}{baixo ? ` · abaixo do mínimo (${nf(c.estoqueMinimo)})` : ""}</div>}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4" style={{ gridTemplateColumns: master ? "repeat(auto-fit, minmax(420px, 1fr))" : "1fr" }}>
              <div className="rounded-xl p-3" style={{ border: `1px solid ${C.line}` }}>
                <div className="flex items-center text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.navy }}>Entradas × saídas por mês
                  <span className="ml-auto flex gap-3 normal-case font-normal" style={{ color: C.sub }}><span><span style={{ color: C.green }}>■</span> entrada</span><span><span style={{ color: C.red }}>■</span> saída</span></span></div>
                <GraficoMovs serie={d.serie} u={u} />
              </div>
              {master && <div className="rounded-xl p-3" style={{ border: `1px solid ${C.line}` }}>
                <div className="text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.navy }}>Preço pago ao longo do tempo (R$/{u})</div>
                <GraficoPreco precos={d.precos} u={u} />
              </div>}
            </div>
            <div className="text-[11px]" style={{ color: C.sub }}>Último movimento: {d.ultimoMovimento ? new Date(d.ultimoMovimento).toLocaleString("pt-BR").slice(0, 17) : "—"} · passe o mouse nas barras e pontos para ver os valores.</div>
          </div>
        )}
      </div>
    </div>
  );
}
