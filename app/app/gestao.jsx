"use client";
import React, { useState, useEffect, useMemo, useRef } from "react";
import ReuniaoGestao from "./reuniaoGestao";   // v785 — reunião mensal: apresentação + pautas + atas
import MetasPagina from "./metas";
import Capacidade from "./capacidade";
import QuadroEstrategia from "./estrategia";   // v1764 — desdobramento estratégico por segmento
import { gerencial } from "@/lib/acesso";
import {
  Target, Factory, Receipt, Wallet, BarChart3, History, ArrowLeft, Pencil, Save, X,
  Upload, Loader2, ChevronLeft, ChevronRight, ChevronDown, Grid3x3, Users, Compass,
} from "lucide-react";
import { createPortal } from "react-dom";

/* Paleta Meridian */
const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC",
  text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA",
  navy: "#001E41", trilho: "#E9EDF3", marca: "#C3CBD6",
};
/* Canais da receita — ordem validada para daltonismo. Não troque a ordem sem revalidar. */
const CORES_SEG = ["#2E7CD6", "#FF6B1A", "#0E9384", "#C08401", "#DD2590"];

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAIO", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const MESES_LONGO = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inteiro = (v) => Math.round(Number(v) || 0).toLocaleString("pt-BR");
const pct = (v) => (v === null || v === undefined ? "—" : `${(v * 100).toFixed(0)}%`);
const pct1 = (v) => (v === null || v === undefined ? "—" : `${(v * 100).toFixed(1).replace(".", ",")}%`);
// 1.284 · 12,9 mil · 4,2 mi — para o número grande do card
const compacto = (v, unidade) => {
  const x = Number(v) || 0;
  const pre = unidade === "R$" ? "R$ " : "";
  if (Math.abs(x) >= 1e6) return `${pre}${(x / 1e6).toFixed(2).replace(".", ",")} mi`;
  if (Math.abs(x) >= 1e4) return `${pre}${(x / 1e3).toFixed(1).replace(".", ",")} mil`;
  return unidade === "R$" ? `R$ ${brl(x)}` : inteiro(x);
};
const valorCheio = (v, unidade) => (unidade === "R$" ? `R$ ${brl(v)}` : `${inteiro(v)} peças`);

const mesesTxt = (n) => `${n} ${n === 1 ? "mês lançado" : "meses lançados"}`;

const api = async (url, method, body) => {
  const r = await fetch(url, method ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Erro na operação.");
  return d;
};
const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(file); });

/* ============================================================ */
export default function Gestao({ user, master, money, irMatriz, telaInicial }) {
  const [tela, setTela] = useState(telaInicial?.v ? { v: telaInicial.v, ano: telaInicial.ano, mes: telaInicial.mes } : { v: "painel" });
  const voltar = () => setTela({ v: "painel" });
  return (
    <div>
      {tela.v !== "painel" && (
        <div className="flex items-center gap-1 text-sm mb-4">
          <button onClick={voltar} className="flex items-center gap-1 mr-2 px-2 py-1 rounded" style={{ color: "#001E41" }}>
            <ArrowLeft size={15} /> Voltar
          </button>
          <button onClick={voltar} className="hover:underline" style={{ color: C.sub }}>Gestão</button>
          <ChevronRight size={14} style={{ color: C.sub }} />
          <span>{tela.v === "metas" ? `Metas de ${tela.ano}` : tela.v === "capacidade" ? "Capacidade × freelancer" : tela.v === "reunioes" ? "Reuniões" : tela.v === "estrategia" ? "Estratégia 2027" : `Relatório de KPIs ${tela.ano}`}</span>
        </div>
      )}
      {tela.v === "painel"
        ? <Painel user={user} master={master} money={money} irMatriz={irMatriz} abrirReunioes={() => setTela({ v: "reunioes" })} abrirEstrategia={() => setTela({ v: "estrategia" })} abrirCapacidade={() => setTela({ v: "capacidade" })} abrirRelatorio={(ano) => setTela({ v: "relatorio", ano })} abrirMetas={(ano) => setTela({ v: "metas", ano })} />
        : tela.v === "estrategia" ? <QuadroEstrategia user={user} />   // v1765 — página inteira
        : tela.v === "reunioes" ? <ReuniaoGestao user={user} irMatriz={irMatriz} mesInicial={tela.mes || null} />   // v785
        : tela.v === "metas" ? <MetasPagina key={`metas-${tela.ano}-${tela.t || ""}`} user={user} anoInicial={tela.ano} freelaInicial={tela.freela} rascunho={tela.rascunho} irMatriz={irMatriz}
            irCapacidade={(mt) => setTela({ v: "capacidade", metas: mt || null })} />
        : tela.v === "capacidade" ? <Capacidade user={user} irMatriz={irMatriz} metasTela={tela.metas}
            voltarMetas={tela.metas ? () => setTela({ v: "metas", ano: tela.metas.ano, rascunho: tela.metas.rascunho, t: Date.now() }) : null}
            usarNaMeta={(p) => setTela({ v: "metas", ano: tela.metas?.ano || new Date().getFullYear(), rascunho: tela.metas?.rascunho, freela: Math.round(p * 10000) / 100, t: Date.now() })} />
        : <Relatorio key={tela.ano} user={user} master={master} money={money} anoInicial={tela.ano} abrirMetas={(ano) => setTela({ v: "metas", ano })} />}
    </div>
  );
}

// v1716 — botão do topo da Gestão
function BotaoTopo({ Ico, onClick, title, children }) {
  return (
    <button onClick={onClick} title={title} className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors bg-white hover:bg-slate-100"
      style={{ border: `1px solid ${C.line}`, color: C.navy }}>
      <Ico size={13} style={{ color: C.sub }} /> {children}
    </button>
  );
}

/* ---------------- PAINEL (tela inicial da Gestão) ---------------- */
function Painel({ user, master, money, abrirRelatorio, abrirMetas, irMatriz, abrirCapacidade, abrirReunioes, abrirEstrategia }) {
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [vista, setVista] = useState("mes");   // v329 — "mes" ou "ano" (ano até aqui)
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");

  const carregar = async () => {
    setErro("");
    try { setD(await api(`/api/kpi/painel?u=${user.id}&ano=${ano}&mes=${mes}`)); }
    catch (e) { setErro(e.message); setD(null); }
  };
  useEffect(() => { setD(null); carregar(); }, [ano, mes]);

  const andar = (n) => {
    let m = mes + n, a = ano;
    if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; }
    setAno(a); setMes(m);
  };

  const anoAnterior = (d?.anos || []).find((x) => x < ano) ?? ano - 1;
  const anosLista = [...new Set([...(d?.anos || []), ano, ano - 1, ano + 1, hoje.getFullYear()])].sort((a, b) => b - a);
  // v329 — cards do ano até aqui: realizado de jan até o mês selecionado; v1714 — contra a meta do ANO gravada em METAS (k.metaAno)
  const somaAte = (serie) => { const v = (serie || []).slice(0, mes).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  const kpisAno = (lista) => {
    const fat = lista.find((k) => k.chave === "faturamentoValor"), pec = lista.find((k) => k.chave === "pecasFaturadas");
    const fy = fat && somaAte(fat.serie), py = pec && somaAte(pec.serie);
    return lista.map((k) => k.chave === "ticketMedio"
      ? { ...k, valor: fy && py ? fy / py : null, meta: k.metaAno ?? null, acumulado: true }
      : { ...k, valor: somaAte(k.serie), meta: k.metaAno ?? null, acumulado: true });
  };
  const cards = d ? (vista === "ano" ? kpisAno(d.kpis) : d.kpis) : [];

  return (
    <div>
      {/* período */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="flex items-center gap-0.5 rounded-md text-xs" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <button onClick={() => andar(-1)} className="p-1" style={{ color: C.sub }} title="Mês anterior"><ChevronLeft size={14} /></button>
          <select value={mes} onChange={(e) => setMes(Number(e.target.value))} className="font-medium outline-none bg-transparent" style={{ color: C.navy }}>
            {MESES_LONGO.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </select>
          <select value={ano} onChange={(e) => setAno(Number(e.target.value))} className="font-medium outline-none bg-transparent" style={{ color: C.navy }}>
            {anosLista.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <button onClick={() => andar(1)} className="p-1" style={{ color: C.sub }} title="Próximo mês"><ChevronRight size={14} /></button>
        </div>
        {/* v329 — alterna entre o mês e o acumulado do ano até o mês */}
        <div className="flex rounded-md overflow-hidden text-xs font-medium" style={{ border: `1px solid ${C.line}` }}>
          {[["mes", "Mês"], ["ano", "Ano até aqui"]].map(([v, t]) => (
            <button key={v} onClick={() => setVista(v)} className="px-2 py-1" style={{ background: vista === v ? "#E9EDF3" : C.panel, color: vista === v ? "#001E41" : C.sub }}>{t}</button>
          ))}
        </div>
        {d && (
          <div className="text-xs" style={{ color: C.sub }}>
            {d.calendario.fechado
              ? "Ano fechado"
              : `${d.calendario.decorridos} ${d.calendario.decorridos === 1 ? "mês decorrido" : "meses decorridos"} · ${d.calendario.restantes} para fechar o ano`}
          </div>
        )}
        <div className="flex-1" />
        {/* v1764 — botão pequeno: quadro de desdobramento estratégico 2027 (master e diretoria) */}
        {gerencial(user) && abrirEstrategia && (
          <button onClick={abrirEstrategia} title="Desdobramento estratégico 2027 por segmento" className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-white hover:bg-slate-100"
            style={{ border: `1px solid ${C.line}`, color: C.navy }}><Compass size={13} style={{ color: C.sub }} /> Estratégia 2027</button>
        )}
        {/* v1716 — botões do topo num padrão só, sóbrio: fundo branco, borda cinza, ícone discreto */}
        {d?.podeEditar && <BotaoTopo Ico={Target} onClick={() => abrirMetas(ano)}>Metas {ano}</BotaoTopo>}
        {abrirReunioes && <BotaoTopo Ico={Users} onClick={abrirReunioes} title="Reuniões realizadas: ata e material utilizado">Reuniões</BotaoTopo>}
        {d?.podeEditar && abrirCapacidade && <BotaoTopo Ico={Factory} onClick={abrirCapacidade} title="Capacidade × freelancer: quanto gastar e quantos contratar para a meta">Capacidade</BotaoTopo>}
        {irMatriz && <BotaoTopo Ico={Grid3x3} onClick={irMatriz} title="Abre a Matriz de custos (Financeiro)">Matriz</BotaoTopo>}
        {abrirRelatorio && <BotaoTopo Ico={BarChart3} onClick={() => abrirRelatorio(ano)} title="Relatório de KPIs do ano">KPIs {ano}</BotaoTopo>}
      </div>

      {erro && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!d && !erro && <div style={{ color: C.sub }}>Carregando…</div>}

      {d && (
        <>
          {/* ---- os 5 KPIs do mês ---- */}
          <div className="grid gap-4 mb-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            {cards.map((k) => (
              <CardKpi key={k.chave} k={k} mes={mes} ano={ano} user={user} master={master || d.veValores} money={money} acumulado={vista === "ano"}
                canais={k.chave === "receitaValor" && !d.restrito ? canaisDaVista(d, vista, mes) : null} />
            ))}
            {d.restrito && !d.kpis.length && (
              <div className="rounded-xl p-5 text-sm" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.sub }}>
                <b style={{ color: C.navy }}>Metas e evolução da meta do seu setor</b><br />Entram aqui quando o cronômetro do chão de fábrica estiver no ar.
              </div>
            )}
          </div>

          {/* ---- indicadores do ano ---- */}
          <div className="flex items-center gap-2 mb-3">
            <div className="text-xs font-bold tracking-wider" style={{ color: C.navy }}>
              INDICADORES DO ANO · {ano} ATÉ AQUI
            </div>
            <div className="flex-1 h-px" style={{ background: C.line }} />
          </div>
          <div className="grid gap-4 mb-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
            <Indicador rotulo="Ticket médio" valor={master || d.veValores ? `R$ ${brl(d.anuais.ticketMedio)}` : "•••••"}
              detalhe={`faturamento ÷ peças faturadas`} delta={d.anuais.vsAnterior?.ticketMedio} anoRef={anoAnterior} Ico={Receipt} />
            <Indicador rotulo="Média mensal de peças faturadas" valor={d.anuais.mediaPecasFaturadas == null ? "—" : inteiro(d.anuais.mediaPecasFaturadas)}
              detalhe={mesesTxt(d.anuais.bases?.pecasFaturadas || 0)} delta={d.anuais.vsAnterior?.mediaPecasFaturadas} anoRef={anoAnterior} Ico={Factory} />
            <Indicador rotulo="Média mensal de faturamento" valor={d.anuais.mediaFaturamento == null ? "—" : master || d.veValores ? compacto(d.anuais.mediaFaturamento, "R$") : "•••••"}
              detalhe={mesesTxt(d.anuais.bases?.faturamento || 0)} delta={d.anuais.vsAnterior?.mediaFaturamento} anoRef={anoAnterior} Ico={Wallet} />
          </div>

          {!d.restrito && <>
          {/* ---- acesso aos relatórios ---- */}
          <div className="flex items-center gap-2 mb-3">
            <div className="text-xs font-bold tracking-wider" style={{ color: C.navy }}>RELATÓRIO DE KPIs</div>
            <div className="flex-1 h-px" style={{ background: C.line }} />
          </div>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
            <CardAcesso Ico={BarChart3} titulo={`KPIs ${ano}`} sub="Vendas, faturamento e receita do ano corrente, mês a mês, contra a meta"
              onClick={() => abrirRelatorio(ano)} destaque />
            <CardAcesso Ico={History} titulo="Histórico" sub={`Anos fechados — ${(d.anos || []).filter((a) => a < ano).join(", ") || "sem histórico"}`}
              onClick={() => abrirRelatorio(anoAnterior)} />
          </div>
          </>}
        </>
      )}

    </div>
  );
}

/* cor do medidor pelo quanto da meta foi atingido */
function corMeta(p) {
  if (p === null || p === undefined) return [C.sub, C.trilho];
  if (p >= 1) return [C.green, "#CDEBDA"];
  if (p >= 0.8) return [C.accent, "#FFE0CC"];
  if (p >= 0.5) return [C.yellow, "#F6E6BC"];
  return [C.red, "#F7CFCB"];
}

/* Card de KPI: número + medidor contra a meta + os 12 meses do ano */
/* Medidor circular: trilho = passo claro da mesma cor; o texto do meio usa cor de texto, não a da série */
function Rosca({ p, cor, trilho, tamanho = 96, espessura = 11 }) {
  const r = (tamanho - espessura) / 2;
  const circ = 2 * Math.PI * r;
  const cheio = Math.max(0, Math.min(1, p || 0));
  const c = tamanho / 2;
  return (
    <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} className="shrink-0"
      role="img" aria-label={p === null ? "sem meta" : `${Math.round(p * 100)}% da meta`}>
      <circle cx={c} cy={c} r={r} fill="none" stroke={trilho} strokeWidth={espessura} />
      {cheio > 0 && (
        <circle cx={c} cy={c} r={r} fill="none" stroke={cor} strokeWidth={espessura} strokeLinecap="round"
          strokeDasharray={`${circ * cheio} ${circ}`} transform={`rotate(-90 ${c} ${c})`} />
      )}
      <text x={c} y={c} textAnchor="middle" dominantBaseline="central"
        style={{ fill: C.text, fontSize: 19, fontWeight: 600 }}>
        {p === null ? "—" : `${Math.round(p * 100)}%`}
      </text>
      <text x={c} y={c + 17} textAnchor="middle" dominantBaseline="central"
        style={{ fill: C.sub, fontSize: 9.5 }}>
        {p === null ? "sem meta" : "da meta"}
      </text>
    </svg>
  );
}

// v1776 — receita por canal do mês ou somada de janeiro até o mês
function canaisDaVista(d, vista, mes) {
  if (vista !== "ano") return d.canais || [];
  const ms = (d.canaisMeses || []).slice(0, mes), nomes = [...new Set([...(d.canais || []).map((c) => c.segmento), ...ms.flatMap((m) => Object.keys(m || {}))])];
  return nomes.map((segmento) => ({ segmento, cor: (d.canais || []).find((c) => c.segmento === segmento)?.cor, valor: ms.reduce((a, m) => a + (Number(m?.[segmento]) || 0), 0) }));
}

function CardKpi({ k, mes, ano, user, master, money, acumulado = false, canais = null }) {
  const btCanais = useRef(null);
  const [verCanais, setVerCanais] = useState(false);
  const [hover, setHover] = useState(null);
  const [ranking, setRanking] = useState(null);   // ranking de clientes aberto: { mes, acum } (v1715 — acum: de janeiro até o mês)
  const btSemNota = useRef(null);
  const [verSemNota, setVerSemNota] = useState(false);   // v1440 — pedidos faturados sem NF no card
  const esconder = k.unidade === "R$" && !master;
  const semNota = !acumulado && Array.isArray(k.semNota) && k.semNota.length ? k.semNota : null;
  const comRanking = !!user && ["vendasPecas", "vendasValor", "faturamentoValor", "receitaValor"].includes(k.chave) && !esconder;
  const temValor = k.valor !== null && k.valor !== undefined;
  const p = temValor && k.meta ? k.valor / k.meta : null;
  const [cor, trilho] = corMeta(p);
  
  // v1776 — selo da receita: mês sem extrato importado não é "manual", está aguardando a DRE; no ano, vale a fonte dos meses que têm valor
  const fts = k.fontes ? (acumulado ? k.fontes.slice(0, mes) : [k.fontes[mes - 1]]) : null;
  const selo = fts ? (fts.includes("MANUAL") ? "manual" : fts.includes("DRE") ? "automático" : "aguardando extrato") : k.auto ? "automático" : k.derivado ? "= faturadas" : "manual";
  const faltaMes = acumulado && fts ? fts.map((f, j) => (f == null ? MESES[j] : null)).filter(Boolean) : [];
  // média mensal até o momento: só os meses com valor (o ticket médio do ano já é uma média)
  const comValor = acumulado ? k.serie.slice(0, mes).filter((x) => x != null) : [];
  const mediaMes = k.chave !== "ticketMedio" && comValor.length ? comValor.reduce((a, b) => a + b, 0) / comValor.length : null;
  const i = hover === null ? mes - 1 : hover;
  const vSerie = k.serie[i], mSerie = k.metaSerie[i];

  return (
    <div className="rounded-xl p-4 flex flex-col relative" style={{ background: C.panel, border: `1px solid ${C.line}`, borderTop: `3px solid ${cor}` }}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-semibold" style={{ color: C.sub }}>
          {k.rotulo} <span style={{ fontWeight: 400 }}>({k.unidade === "R$" ? "R$" : "peças"})</span>
          {semNota && <button ref={btSemNota} onClick={() => setVerSemNota(!verSemNota)} title="Inclui faturamento sem nota — clique para ver os pedidos"
            className="ml-1 inline-flex items-center justify-center rounded-full font-bold align-middle" style={{ width: 15, height: 15, fontSize: 10, background: C.yellowSoft, color: C.yellow, border: `1px solid ${C.yellow}` }}>!</button>}
        </div>
        {selo !== "automático" && <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0"
          style={{ background: k.derivado ? C.blueSoft : C.panel2, color: k.derivado ? C.blue : C.sub }} title={k.fonte}>
          {selo}
        </span>}   {/* v1778 — automático é o normal: só aparece o que foge disso */}
      </div>

      {/* medidor circular + número do mês */}
      <div className="mt-2 flex items-center gap-4">
        <Rosca p={p} cor={cor} trilho={trilho} />
        <div className="min-w-0">
          {comRanking && temValor ? (
            <button onClick={() => setRanking(ranking ? null : { mes, acum: acumulado })} title={acumulado ? "Ver os 10 maiores clientes do ano até aqui" : "Ver os 10 maiores clientes do mês"}
              className="font-semibold flex items-center gap-1 whitespace-nowrap" style={{ fontSize: 21, lineHeight: 1.15, color: C.text }}>{/* v868 — valor numa linha só */}
              {compacto(k.valor, k.unidade)}
              <ChevronDown size={16} className="shrink-0" style={{ color: C.accent, transform: ranking ? "rotate(180deg)" : "none" }} />
            </button>
          ) : (
          <div className="font-semibold whitespace-nowrap" style={{ fontSize: 21, lineHeight: 1.15, color: temValor ? C.text : C.sub }}>
            {!temValor ? "—" : esconder ? "•••••" : compacto(k.valor, k.unidade)}
          </div>
          )}
          <div className="text-[11px] mt-0.5" style={{ color: C.sub }}>
            {k.meta ? (esconder ? "meta •••••" : `meta ${acumulado ? "do ano " : ""}${compacto(k.meta, k.unidade)}`) : (acumulado ? "sem meta no ano" : "sem meta no mês")}
          </div>
          {p !== null && k.meta && (
            <div className="text-[11px]" style={{ color: p >= 1 ? C.green : C.sub }}>
              {p >= 1
                ? `${esconder ? "•••••" : compacto(k.valor - k.meta, k.unidade)} acima`
                : `faltam ${esconder ? "•••••" : compacto(k.meta - k.valor, k.unidade)}`}
            </div>
          )}
          {mediaMes !== null && (
            <div className="text-[11px] mt-0.5 font-semibold" style={{ color: C.navy }} title={`Média de ${comValor.length} ${comValor.length === 1 ? "mês" : "meses"} com valor até ${MESES[mes - 1]}${mes === new Date().getMonth() + 1 && ano === new Date().getFullYear() ? " (mês atual ainda em andamento)" : ""}`}>
              média mensal {esconder ? "•••••" : compacto(mediaMes, k.unidade)}
            </div>
          )}
        </div>
      </div>

      {/* os 12 meses do ano: cinza = outros meses, laranja = o mês aberto, traço = meta */}
      <div className="mt-3">
        <MiniColunas serie={k.serie} metaSerie={k.metaSerie} destaque={acumulado ? mes - 1 : mes - 1} hover={hover} setHover={setHover} cor={cor} faixa={acumulado ? mes : 0}
          onClique={comRanking ? (i) => k.serie[i] != null && setRanking({ mes: i + 1, acum: false }) : null} />
        <div className="text-[11px] mt-1" style={{ color: C.sub, minHeight: 16 }}>
          {hover === null
            ? (acumulado ? `Acumulado de janeiro a ${MESES[mes - 1]}${faltaMes.length ? ` · sem ${faltaMes.join(", ")} (falta o extrato)` : ""}` : k.fonte)
            : `${MESES[i]}: ${vSerie == null ? "sem lançamento" : esconder ? "•••••" : valorCheio(vSerie, k.unidade)}${mSerie ? ` · meta ${esconder ? "•••••" : valorCheio(mSerie, k.unidade)}` : ""}${comRanking && vSerie != null ? " · clique para ver os clientes" : ""}`}
        </div>
      </div>
      {canais && (
        <button ref={btCanais} onClick={() => setVerCanais(!verCanais)} aria-expanded={verCanais} className="self-start mt-2 flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium bg-white hover:bg-slate-100"
          style={{ border: `1px solid ${C.line}`, color: C.navy }}><BarChart3 size={13} style={{ color: C.sub }} /> Por canal</button>
      )}
      {canais && verCanais && (
        <Quadro ancora={btCanais} largura={360} titulo={`Receita por canal · ${acumulado && mes > 1 ? `${MESES[0]} a ${MESES[mes - 1]}/${ano}` : `${MESES_LONGO[mes - 1]}/${ano}`}`} onClose={() => setVerCanais(false)}>
          <ReceitaCanais canais={canais} master={master} />
        </Quadro>
      )}
      {semNota && verSemNota && <ListaSemNota ancora={btSemNota} lista={semNota} unidade={k.unidade} mostra={!esconder && master} onClose={() => setVerSemNota(false)} />}
      {ranking && <RankingClientes user={user} ano={ano} mes={ranking.mes} acum={ranking.acum} kpi={k.chave} rotulo={`${k.rotulo}${k.unidade === "R$" ? "" : " (peças)"}`} onClose={() => setRanking(null)} />}
    </div>
  );
}

/* v1776 — quadro preso à tela junto do botão que o abriu, com rolagem própria; fecha ao clicar fora ou com Esc */
function Quadro({ ancora, titulo, largura = 420, onClose, rodape, children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useEffect(() => {
    const medir = () => {
      const r = ancora.current?.getBoundingClientRect(); if (!r) return;
      const w = Math.min(largura, window.innerWidth - 16), abaixo = window.innerHeight - r.bottom - 16, acima = r.top - 16, sobe = abaixo < 260 && acima > abaixo;
      setPos({ width: w, left: Math.max(8, Math.min(r.left - 12, window.innerWidth - w - 8)), maxHeight: Math.min(460, Math.max(160, sobe ? acima : abaixo)), ...(sobe ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
    };
    medir();
    const fora = (e) => { if (!ref.current?.contains(e.target) && !ancora.current?.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    const rolou = (e) => { if (!ref.current?.contains(e.target)) medir(); };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    window.addEventListener("resize", medir); window.addEventListener("scroll", rolou, true);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); window.removeEventListener("resize", medir); window.removeEventListener("scroll", rolou, true); };
  }, []);
  if (!pos) return null;
  return createPortal(
    <div ref={ref} role="dialog" className="fixed rounded-xl shadow-xl text-xs flex flex-col overflow-hidden" style={{ ...pos, zIndex: 60, background: C.panel, border: `1px solid ${C.line}`, color: C.text }}>
      <div className="flex items-center gap-2 px-3 py-2 shrink-0" style={{ borderBottom: `1px solid ${C.line}` }}>
        <b style={{ color: C.navy }}>{titulo}</b>
        <button onClick={onClose} aria-label="Fechar" className="ml-auto p-1" style={{ color: C.sub }}><X size={14} /></button>
      </div>
      <div className="overflow-y-auto px-3" style={{ minHeight: 0 }}>
        {children}
      </div>
      {rodape}
    </div>, document.body);
}

/* pedidos faturados sem nota */
function ListaSemNota({ ancora, lista, unidade, mostra, onClose }) {
  const val = (v) => (mostra ? valorCheio(v, "R$") : "•••••");
  const linha = { gridTemplateColumns: "1fr 64px 100px" };
  return (
    <Quadro ancora={ancora} onClose={onClose} titulo={`Faturado sem nota neste ${unidade === "R$" ? "valor" : "total de peças"} · ${lista.length} pedido(s)`} rodape={
      <div className="grid gap-2 px-3 py-2 font-semibold shrink-0" style={{ ...linha, borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
        <div>Total sem nota</div>
        <div className="text-right whitespace-nowrap">{inteiro(lista.reduce((a, x) => a + (x.pecas || 0), 0))} pç</div>
        <div className="text-right whitespace-nowrap">{val(lista.reduce((a, x) => a + (x.valor || 0), 0))}</div>
      </div>}>
        {lista.map((x, n) => (
          <div key={x.numero} className="grid gap-2 items-center py-1.5" style={{ ...linha, borderTop: n ? `1px solid ${C.line}` : undefined }}>
            <div className="min-w-0"><b>{x.numero}</b>
              <div className="truncate" title={x.cliente} style={{ color: C.sub }}>{x.cliente}</div>
              {x.nfs?.length > 0 && <div style={{ color: C.sub }}>além das NFs {x.nfs.join(", ")}</div>}</div>
            <div className="text-right whitespace-nowrap">{inteiro(x.pecas)} pç</div>
            <div className="text-right whitespace-nowrap">{val(x.valor)}</div>
          </div>
        ))}
    </Quadro>
  );
}

/* Menu suspenso: os 10 clientes que mais compraram peças no mês */
function RankingClientes({ user, ano, mes, acum = false, kpi, rotulo, onClose }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const ref = useRef(null);
  useEffect(() => {
    setD(null); setErro("");
    api(`/api/kpi/clientes?u=${user.id}&ano=${ano}&mes=${mes}&kpi=${kpi}${acum ? "&acum=1" : ""}`).then(setD).catch((e) => setErro(e.message || "Erro"));
  }, [ano, mes, kpi, acum]);
  useEffect(() => {
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, []);
  const max = Math.max(1, ...(d?.top || []).map((x) => x.valor));
  const [abertoG, setAbertoG] = useState(null);   // v647 — grupo aberto: posição de cada cliente
  const fmt = (v) => (d?.unidade === "R$" ? `R$ ${brl(v)}` : inteiro(v));
  return (
    <div ref={ref} className="absolute left-3 right-3 z-30 rounded-xl p-3 shadow-xl" style={{ top: 96, background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs font-bold" style={{ color: C.navy }}>Top 10 clientes · {rotulo} · {acum && mes > 1 ? `${MESES[0]} a ${MESES[mes - 1]}/${ano}` : `${MESES_LONGO[mes - 1]}/${ano}`}</div>
        <button onClick={onClose} style={{ color: C.sub }}><X size={14} /></button>
      </div>
      {erro && <div className="text-xs" style={{ color: C.red }}>{erro}</div>}
      {!d && !erro && <div className="text-xs" style={{ color: C.sub }}>Carregando…</div>}
      {d && !d.top.length && <div className="text-xs" style={{ color: C.sub }}>{d.vazio || `Nada por cliente registrado ${acum ? "no período" : "neste mês"}. Fonte: ${d.fonte.toLowerCase()}.`}</div>}
      {d && d.top.length > 0 && (
        <>
          <div className="flex flex-col gap-1.5">
            {d.top.map((c, i) => (
              <div key={c.cliente} className="text-xs">
                <div className={`flex items-center gap-2 ${c.grupo ? "cursor-pointer" : ""}`} onClick={c.grupo ? () => setAbertoG(abertoG === c.grupoId ? null : c.grupoId) : undefined}>
                  <span className="font-bold tabular-nums" style={{ color: i < 3 ? C.accent : C.sub, width: 18 }}>{i + 1}º</span>
                  <span className="flex-1 truncate flex items-center gap-1" title={c.grupo ? `Grupo · ${c.membros.map((m) => m.cliente).join(", ")}` : c.cliente} style={{ color: C.text }}>
                    {c.grupo && <ChevronDown size={12} style={{ color: C.accent, transform: abertoG === c.grupoId ? "none" : "rotate(-90deg)", flexShrink: 0 }} />}
                    <span className="truncate">{c.cliente}</span>
                    {c.grupo && <span className="px-1 rounded text-[9px] font-bold shrink-0" style={{ background: C.trilho, color: C.sub }}>GRUPO · {c.membros.length}</span>}
                  </span>
                  <span className="font-semibold tabular-nums" style={{ color: C.text }}>{fmt(c.valor)}</span>
                </div>
                <div className="h-1 rounded-full mt-0.5" style={{ marginLeft: 26, background: C.trilho }}>
                  <div className="h-1 rounded-full" style={{ width: `${(c.valor / max) * 100}%`, background: i < 3 ? C.accent : C.marca }} />
                </div>
                {c.grupo && abertoG === c.grupoId && (
                  <div className="mt-1 mb-1 flex flex-col gap-1" style={{ marginLeft: 26 }}>
                    {c.membros.map((m, j) => (
                      <div key={m.cliente} className="flex items-center gap-2 text-[11px]">
                        <span className="tabular-nums" style={{ color: C.sub, width: 18 }} title="Colocação do cliente fora do grupo">{m.posicao ?? j + 1}º</span>
                        <span className="flex-1 truncate" title={m.cliente} style={{ color: C.text }}>{m.cliente}</span>
                        <span className="tabular-nums" style={{ color: C.sub }}>{fmt(m.valor)} · {c.valor ? Math.round((m.valor / c.valor) * 100) : 0}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="text-[11px] mt-2 pt-2" style={{ color: C.sub, borderTop: `1px solid ${C.line}` }}>
            {fmt(d.top.reduce((s, x) => s + x.valor, 0))} de {fmt(d.total)}{d.unidade === "R$" ? "" : " peças"} · {d.clientes} {d.clientes === 1 ? "cliente" : "clientes"} {acum ? "no período" : "no mês"}
            <div>Fonte: {d.fonte.toLowerCase()}</div>
            {d.mesesSem?.length > 0 && <div style={{ color: C.yellow }}>Sem dado por cliente em: {d.mesesSem.map((m) => MESES[m - 1]).join(", ")}</div>}
          </div>
        </>
      )}
    </div>
  );
}

/* 12 colunas finas + marca da meta; hover devolve o índice do mês */
function MiniColunas({ serie, metaSerie, destaque, hover, setHover, cor, onClique, faixa = 0 }) {
  const alt = 52;
  const max = Math.max(1, ...serie.map((v) => v || 0), ...metaSerie.map((v) => v || 0));
  return (
    <div className="flex items-end gap-[3px]" style={{ height: alt }} onMouseLeave={() => setHover(null)}>
      {serie.map((v, i) => {
        const h = ((v || 0) / max) * alt;
        const hm = ((metaSerie[i] || 0) / max) * alt;
        const atual = i === destaque;
        const ativo = hover === i;
        const noPeriodo = faixa > 0 && i < faixa;   // v329 — meses do acumulado do ano
        return (
          <div key={i} className="relative flex-1 flex items-end" style={{ height: alt, cursor: onClique && v != null ? "pointer" : "default" }}
            onMouseEnter={() => setHover(i)} onClick={onClique ? () => onClique(i) : undefined}>
            {/* marca da meta */}
            {hm > 0 && <div className="absolute left-0 right-0" style={{ bottom: Math.min(alt - 2, hm), height: 2, background: C.marca, borderRadius: 2 }} />}
            <div style={{
              width: "100%", height: Math.max(v ? 3 : 0, h),
              background: atual ? cor : ativo ? C.sub : noPeriodo ? C.accentSoft : C.trilho,
              borderRadius: "4px 4px 0 0",
            }} />
          </div>
        );
      })}
    </div>
  );
}

/* Receita repartida por canal (conteúdo do quadro do card de Receita) */
function ReceitaCanais({ canais, master }) {
  const [hover, setHover] = useState(null);
  // v1777 — do menor para o maior; a cor é fixada antes de ordenar, para cada canal manter a sua
  const ativos = canais.filter((c) => c.valor > 0).map((c, i) => ({ ...c, cor: c.cor || CORES_SEG[i % CORES_SEG.length] })).sort((a, b) => a.valor - b.valor);
  const soma = ativos.reduce((s, c) => s + c.valor, 0) || 0;
  return (
    <div className="py-3 flex flex-col">
      <div className="font-semibold" style={{ fontSize: 24, lineHeight: 1.1, color: soma ? C.text : C.sub }}>
        {!soma ? "—" : master ? compacto(soma, "R$") : "•••••"}
      </div>

      {soma > 0 ? (
        <>
          <div className="flex mt-3 rounded-full overflow-hidden" style={{ height: 10, gap: 2 }}>
            {ativos.map((c, i) => (
              <div key={c.segmento} title={c.segmento}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                style={{ width: `${(c.valor / soma) * 100}%`, background: c.cor || CORES_SEG[i % CORES_SEG.length], opacity: hover === null || hover === i ? 1 : 0.45 }} />
            ))}
          </div>
          <div className="mt-3 flex flex-col gap-1">
            {ativos.map((c, i) => (
              <div key={c.segmento} className="flex items-center gap-2 text-xs"
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                style={{ opacity: hover === null || hover === i ? 1 : 0.5 }}>
                <span className="shrink-0 rounded" style={{ width: 10, height: 10, background: c.cor || CORES_SEG[i % CORES_SEG.length] }} />
                <span className="flex-1 truncate" style={{ color: C.text }}>{c.segmento}</span>
                <span style={{ color: C.sub }}>{pct(c.valor / soma)}</span>
                <span className="font-medium tabular-nums" style={{ color: C.text, minWidth: 92, textAlign: "right" }}>
                  {master ? `R$ ${brl(c.valor)}` : "•••••"}
                </span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="text-xs mt-3" style={{ color: C.sub }}>Sem receita no período: ela vem da DRE quando o extrato é importado.</div>
      )}
    </div>
  );
}

function Indicador({ rotulo, valor, detalhe, delta, anoRef, Ico }) {
  const bom = delta === null || delta === undefined ? null : delta >= 0;
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: C.sub }}>
        <Ico size={14} style={{ color: C.accent }} /> {rotulo}
      </div>
      <div className="mt-1 font-semibold" style={{ fontSize: 26, lineHeight: 1.15, color: C.text }}>{valor}</div>
      <div className="flex items-center gap-2 text-[11px] mt-1" style={{ color: C.sub }}>
        <span>{detalhe}</span>
        {bom !== null && (
          <span className="px-1.5 rounded font-semibold" style={{ background: bom ? C.greenSoft : C.redSoft, color: bom ? C.green : C.red }}>
            {delta >= 0 ? "+" : ""}{pct1(delta)} vs {anoRef}
          </span>
        )}
      </div>
    </div>
  );
}

function CardAcesso({ Ico, titulo, sub, onClick, destaque }) {
  return (
    <button onClick={onClick} className="rounded-xl p-4 text-left flex items-start gap-3"
      style={{ background: C.panel, border: `1px solid ${destaque ? C.accent : C.line}` }}>
      <span className="rounded-lg p-2 shrink-0" style={{ background: destaque ? C.accentSoft : C.panel2 }}>
        <Ico size={18} style={{ color: destaque ? C.accent : C.navy }} />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold" style={{ color: C.text }}>{titulo}</span>
        <span className="block text-xs mt-0.5" style={{ color: C.sub }}>{sub}</span>
      </span>
    </button>
  );
}

/* ---------------- RELATÓRIO DE KPIs (no formato da planilha) ---------------- */
function Relatorio({ user, master, money, anoInicial, abrirMetas }) {
  const [ano, setAno] = useState(anoInicial || new Date().getFullYear());
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [editar, setEditar] = useState(null);   // { mes }
  const impInp = useRef(null);
  const [importando, setImportando] = useState(false);

  const carregar = async () => {
    setErro("");
    try { setD(await api(`/api/kpi?u=${user.id}&ano=${ano}`)); }
    catch (e) { setErro(e.message); setD(null); }
  };
  useEffect(() => { setD(null); carregar(); }, [ano]);

  const importar = async (file) => {
    if (!file) return;
    setImportando(true);
    try {
      const r = await api("/api/kpi/importar", "POST", { usuarioId: user.id, conteudo: await readB64(file) });
      setAviso({ tipo: "ok", texto: `Importado: ${r.meses} mês(es), ${r.receitas} linha(s) de receita${r.metas.length ? `, metas de ${r.metas.join(" e ")}` : ""}.${r.avisos?.length ? " " + r.avisos.join(" ") : ""}` });
      carregar();
    } catch (e) { setAviso({ tipo: "erro", texto: e.message }); }
    setImportando(false);
  };

  if (erro) return <div className="p-3 rounded" style={{ background: C.redSoft, color: C.red }}>{erro}</div>;
  if (!d) return <div style={{ color: C.sub }}>Carregando…</div>;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <select value={ano} onChange={(e) => setAno(Number(e.target.value))}
          className="rounded-lg px-3 py-2 text-sm font-semibold" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.navy }}>
          {d.anos.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <div className="text-xs" style={{ color: C.sub }}>
          comparado com {d.anoAnterior} · {d.calendario.fechado ? "ano fechado" : `${d.calendario.restantes} ${d.calendario.restantes === 1 ? "mês" : "meses"} para fechar`}
        </div>
        <div className="flex-1" />
        {d.podeEditar && (
          <>
            <input ref={impInp} type="file" accept=".xlsx,.xls" className="hidden"
              onChange={(e) => { importar(e.target.files?.[0]); e.target.value = ""; }} />
            <button onClick={() => impInp.current?.click()} disabled={importando}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold"
              style={{ background: C.panel2, color: C.navy, opacity: importando ? 0.5 : 1 }}>
              {importando ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Importar Excel
            </button>
            <button onClick={() => abrirMetas(ano)} className="ce-bt ce-bt-p flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold"
              style={{ border: `1px solid ${C.accent}`, color: C.accent }}>
              <Target size={15} /> Metas do ano
            </button>
          </>
        )}
      </div>

      {aviso && (
        <div className="p-3 rounded mb-4 flex items-start gap-2 text-sm"
          style={{ background: aviso.tipo === "ok" ? C.greenSoft : C.redSoft, color: aviso.tipo === "ok" ? C.green : C.red }}>
          <div className="flex-1">{aviso.texto}</div>
          <button onClick={() => setAviso(null)}><X size={14} /></button>
        </div>
      )}

      <ResumoAno d={d} master={master} />

      <TabelaVendas d={d} master={master} onEditar={(m) => d.podeEditar && setEditar({ mes: m })} />
      <TabelaFaturamento d={d} master={master} onEditar={(m) => d.podeEditar && setEditar({ mes: m })} />
      <TabelaReceita d={d} master={master} onEditar={(m) => d.podeEditar && setEditar({ mes: m })} />

      {editar && <LancamentoModal user={user} d={d} mes={editar.mes} onClose={() => setEditar(null)}
        onSalvo={(novo) => { setD((x) => ({ ...novo, anos: x.anos, podeEditar: x.podeEditar, segmentosPadrao: x.segmentosPadrao })); setEditar(null); }} />}
    </div>
  );
}

// v1610 — cards do relatório de KPIs no mesmo padrão dos da Gestão: rosca contra a meta do ano, borda na cor da meta e os 12 meses
function ResumoAno({ d, master }) {
  const fim = Math.max(1, Math.min(12, d.calendario?.decorridos || 12));
  const L = d.linhas || [];
  const tk = (l) => (l.faturamento.atual != null && l.faturamento.pecas ? l.faturamento.atual / l.faturamento.pecas : null);
  const itens = [
    { rot: "Vendas", un: "R$", real: d.totais.vendas, meta: d.metas.vendas, gap: d.gap.vendas,
      serie: L.map((l) => l.vendas.atual ?? null), metaSerie: L.map((l) => metaMesGestao(l.metaVendasValor, d.metas.vendas)), fonte: "Pedidos lançados no ano" },
    { rot: "Faturamento", un: "R$", real: d.totais.faturamento, meta: d.metas.faturamento, gap: d.gap.faturamento,
      serie: L.map((l) => l.faturamento.atual ?? null), metaSerie: L.map((l) => metaMesGestao(l.faturamento.metaValor, d.metas.faturamento)), fonte: "NFs de venda + faturados sem nota no ano" },
    { rot: "Receita", un: "R$", real: d.totais.receita, meta: d.metas.receita, gap: d.gap.receita,
      serie: L.map((l) => l.receita.total ?? null), metaSerie: L.map((l) => metaMesGestao(l.metaReceitaValor, d.metas.receita)), fonte: "Cobranças recebidas no ano" },
    { rot: "Ticket médio", un: "R$", real: d.ticketMedio, meta: d.metas.ticketMedio, ticket: true,
      serie: L.map(tk), metaSerie: L.map(() => d.metas.ticketMedio ?? null),
      fonte: `${inteiro(d.totais.pecasFaturadas)} peças faturadas · média de ${d.mediaMensal.pecasFaturadas == null ? "—" : inteiro(d.mediaMensal.pecasFaturadas)}/mês` },
  ];
  return (
    <div className="grid gap-4 mb-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
      {itens.map((it) => <CardAno key={it.rot} it={it} fim={fim} master={master} ano={d.ano} />)}
    </div>
  );
}

function CardAno({ it, fim, master, ano }) {
  const [hover, setHover] = useState(null);
  const temValor = it.real != null;
  const p = temValor && it.meta ? it.real / it.meta : null;
  const [cor, trilho] = corMeta(p);
  const v = (x) => (master ? (it.ticket ? `R$ ${brl(x)}` : compacto(x, it.un)) : "•••••");
  const i = hover;
  return (
    <div className="rounded-xl p-4 flex flex-col" style={{ background: C.panel, border: `1px solid ${C.line}`, borderTop: `3px solid ${cor}` }}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-semibold" style={{ color: C.sub }}>{it.rot} <span style={{ fontWeight: 400 }}>{it.ticket ? "do ano" : "acumulado"} (R$)</span></div>
        <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0" style={{ background: C.panel2, color: C.sub }}>{ano} até {MESES[fim - 1].toLowerCase()}</span>
      </div>
      <div className="mt-2 flex items-center gap-4">
        <Rosca p={p} cor={cor} trilho={trilho} />
        <div className="min-w-0">
          <div className="font-semibold whitespace-nowrap" style={{ fontSize: 21, lineHeight: 1.15, color: temValor ? C.text : C.sub }}>{temValor ? v(it.real) : "—"}</div>
          <div className="text-[11px] mt-0.5" style={{ color: C.sub }}>{it.meta ? `meta ${it.ticket ? "" : "do ano "}${v(it.meta)}` : "sem meta no ano"}</div>
          {p !== null && (
            <div className="text-[11px]" style={{ color: p >= 1 ? C.green : C.sub }}>
              {p >= 1 ? `${v(it.real - it.meta)} acima` : `faltam ${v(it.meta - it.real)}`}
            </div>
          )}
          {!it.ticket && it.gap?.gap > 0 && it.gap?.mtg ? <div className="text-[11px]" style={{ color: C.sub }}>{v(it.gap.mtg)}/mês até dezembro</div> : null}
        </div>
      </div>
      <div className="mt-3">
        <MiniColunas serie={it.serie} metaSerie={it.metaSerie} destaque={fim - 1} hover={hover} setHover={setHover} cor={cor} faixa={fim} />
        <div className="text-[11px] mt-1" style={{ color: C.sub, minHeight: 16 }}>
          {i === null ? it.fonte
            : `${MESES[i]}: ${it.serie[i] == null ? "sem lançamento" : master ? (it.ticket ? `R$ ${brl(it.serie[i])}` : valorCheio(it.serie[i], it.un)) : "•••••"}${it.metaSerie[i] ? ` · meta ${master ? (it.ticket ? `R$ ${brl(it.metaSerie[i])}` : valorCheio(it.metaSerie[i], it.un)) : "•••••"}` : ""}`}
        </div>
      </div>
    </div>
  );
}

const Th = ({ children, dir }) => (
  <th className={`px-2 py-2 font-semibold whitespace-nowrap ${dir ? "text-center" : "text-left"}`} style={{ color: C.sub }}>{children}</th>
);
const Td = ({ children, dir, forte, cor }) => (
  <td className={`px-2 py-1.5 whitespace-nowrap tabular-nums ${dir ? "text-center" : "text-left"}`}
    style={{ color: cor || C.text, fontWeight: forte ? 600 : 400 }}>{children}</td>
);
function Secao({ titulo, children }) {
  return (
    <div className="mb-7">
      <div className="flex items-center gap-2 mb-2">
        <div className="text-xs font-bold tracking-wider" style={{ color: C.navy }}>{titulo}</div>
        <div className="flex-1 h-px" style={{ background: C.line }} />
      </div>
      <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>{children}</div>
    </div>
  );
}
const corMom = (v) => (v === null || v === undefined ? C.sub : v >= 1 ? C.green : C.red);
const mon = (v, master) => (v === null || v === undefined ? "—" : master ? brl(v) : "•••••");

// v223 — YoY do mês, acumulado YoY, atingido × meta do mês e acumulado × meta
function indicadores(linhas, atual, anterior, meta) {
  let aA = 0, aP = 0, aM = 0, temP = false, temM = false;
  const meses = linhas.map((l) => {
    const a = atual(l), p = anterior(l), m = meta(l);
    if (a == null) return { yoy: null, acYoy: null, ating: null, acAting: null };
    aA += a; if (p != null) { aP += p; temP = true; } if (m != null) { aM += m; temM = true; }
    return { yoy: p ? a / p : null, acYoy: temP && aP ? aA / aP : null, ating: m ? a / m : null, acAting: temM && aM ? aA / aM : null };
  });
  const tri = [0, 1, 2, 3].map((t) => {
    const ls = linhas.slice(t * 3, t * 3 + 3).filter((l) => atual(l) != null);
    const sa = ls.reduce((x, l) => x + atual(l), 0), sm = ls.reduce((x, l) => x + (meta(l) || 0), 0);
    return { ating: ls.length && sm ? sa / sm : null };
  });
  return { meses, tri };
}
const xFmt = (v) => (v == null ? "—" : `${v.toFixed(2)}x`);
const pctFmt = (v) => (v == null ? "—" : `${(v * 100).toFixed(0)}%`);
const metaMesGestao = (mensal, anual) => (mensal != null ? mensal : anual != null ? anual / 12 : null);

function LinhaTrimestre({ cols }) {
  return (
    <tr style={{ background: C.panel2, borderTop: `1px solid ${C.line}` }}>
      {cols.map((c, i) => <Td key={i} dir={i > 0} forte>{c}</Td>)}
    </tr>
  );
}

function TabelaVendas({ d, master, onEditar }) {
  const ind = indicadores(d.linhas, (l) => l.vendas.atual, (l) => l.vendas.anterior, (l) => metaMesGestao(l.metaVendasValor, d.metas.vendas));
  return (
    <Secao titulo={`VENDAS ${d.ano} — PEDIDOS LANÇADOS NO MÊS`}>
      <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 760 }}>
        <thead><tr style={{ background: C.panel2 }}>
          <Th>Mês</Th><Th dir>{d.anoAnterior}</Th><Th dir>{d.ano}</Th><Th dir>Peças</Th><Th dir>YoY mês</Th><Th dir>Acumulado YoY</Th><Th dir>Meta do mês</Th><Th dir>Atingido × meta</Th><Th dir>Acumulado × meta</Th><Th></Th>
        </tr></thead>
        <tbody>
          {d.linhas.map((l, i) => (
            <React.Fragment key={l.mes}>
              <tr style={{ borderTop: `1px solid ${C.line}` }}>
                <Td forte>{l.nome}</Td>
                <Td dir cor={C.sub}>{mon(l.vendas.anterior, master)}</Td>
                <Td dir forte>{mon(l.vendas.atual, master)}</Td>
                <Td dir>{l.vendas.pecas == null ? "—" : inteiro(l.vendas.pecas)}</Td>
                <Td dir cor={corMom(ind.meses[i].yoy)}>{xFmt(ind.meses[i].yoy)}</Td>
                <Td dir cor={corMom(ind.meses[i].acYoy)}>{xFmt(ind.meses[i].acYoy)}</Td>
                <Td dir cor={C.sub}>{mon(metaMesGestao(l.metaVendasValor, d.metas.vendas), master)}</Td>
                <Td dir cor={corMom(ind.meses[i].ating)}>{pctFmt(ind.meses[i].ating)}</Td>
                <Td dir cor={corMom(ind.meses[i].acAting)}>{pctFmt(ind.meses[i].acAting)}</Td>
                <td className="px-2"><button onClick={() => onEditar(l.mes)} title="Lançar/corrigir" style={{ color: C.sub }}><Pencil size={13} /></button></td>
              </tr>
              {i % 3 === 2 && (() => { const t = d.trimestres[(i - 2) / 3]; return (
                <LinhaTrimestre cols={[t.nome, mon(t.vendas.anterior, master), mon(t.vendas.atual, master), "", t.vendas.mom ? `${t.vendas.mom.toFixed(2)}x` : "—", "", "", pctFmt(ind.tri[(i - 2) / 3].ating), "", ""]} />
              ); })()}
            </React.Fragment>
          ))}
          {!!d.semNota?.vendas && (
            <tr style={{ borderTop: `1px solid ${C.line}` }}>
              <Td cor={C.sub}>SEM NOTA</Td><Td dir></Td><Td dir cor={C.sub}>{mon(d.semNota.vendas, master)}</Td>
              <Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><td />
            </tr>
          )}
          <tr style={{ borderTop: `2px solid ${C.line}` }}>
            <Td forte>TOTAL</Td><Td dir></Td><Td dir forte>{mon(d.totais.vendas, master)}</Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><td />
          </tr>
          <tr>
            <Td cor={C.sub}>MÉDIA MENSAL<span style={{ fontWeight: 400 }}> · {mesesTxt(d.mediaMensal.bases?.vendas || 0)}</span></Td>
            <Td dir></Td><Td dir cor={C.sub}>{mon(d.mediaMensal.vendas, master)}</Td>
            <Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><td />
          </tr>
        </tbody>
      </table>
    </Secao>
  );
}

function TabelaFaturamento({ d, master, onEditar }) {
  const ind = indicadores(d.linhas, (l) => l.faturamento.atual, (l) => l.faturamento.anterior, (l) => metaMesGestao(l.faturamento.metaValor, d.metas.faturamento));
  return (
    <Secao titulo={`FATURAMENTO ${d.ano} — NOTAS EMITIDAS`}>
      <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 980 }}>
        <thead><tr style={{ background: C.panel2 }}>
          <Th>Mês</Th><Th dir>{d.anoAnterior}</Th><Th dir>{d.ano}</Th><Th dir>Meta R$</Th><Th dir>Meta peças</Th>
          <Th dir>YoY mês</Th><Th dir>Acumulado YoY</Th><Th dir>Atingido × meta</Th><Th dir>Acumulado × meta</Th><Th dir>Peças faturadas (= produzidas)</Th>
          <Th></Th>
        </tr></thead>
        <tbody>
          {d.linhas.map((l, i) => {
            const pMeta = l.faturamento.metaValor && l.faturamento.atual ? l.faturamento.atual / l.faturamento.metaValor : null;
            return (
              <React.Fragment key={l.mes}>
                <tr style={{ borderTop: `1px solid ${C.line}` }}>
                  <Td forte>{l.nome}</Td>
                  <Td dir cor={C.sub}>{mon(l.faturamento.anterior, master)}</Td>
                  <Td dir forte cor={pMeta == null ? C.text : pMeta >= 1 ? C.green : C.text}>{mon(l.faturamento.atual, master)}</Td>
                  <Td dir cor={C.sub}>{mon(l.faturamento.metaValor, master)}</Td>
                  <Td dir cor={C.sub}>{l.faturamento.metaPecas == null ? "—" : inteiro(l.faturamento.metaPecas)}</Td>
                  <Td dir cor={corMom(ind.meses[i].yoy)}>{xFmt(ind.meses[i].yoy)}</Td>
                  <Td dir cor={corMom(ind.meses[i].acYoy)}>{xFmt(ind.meses[i].acYoy)}</Td>
                  <Td dir cor={corMom(ind.meses[i].ating)}>{pctFmt(ind.meses[i].ating)}</Td>
                  <Td dir cor={corMom(ind.meses[i].acAting)}>{pctFmt(ind.meses[i].acAting)}</Td>
                  <Td dir>{l.faturamento.pecas == null ? "—" : inteiro(l.faturamento.pecas)}</Td>
                  <td className="px-2"><button onClick={() => onEditar(l.mes)} title="Lançar/corrigir" style={{ color: C.sub }}><Pencil size={13} /></button></td>
                </tr>
                {i % 3 === 2 && (() => { const t = d.trimestres[(i - 2) / 3]; return (
                  <LinhaTrimestre cols={[t.nome, mon(t.faturamento.anterior, master), mon(t.faturamento.atual, master),
                    mon(t.faturamento.metaValor, master), inteiro(t.faturamento.metaPecas),
                    t.faturamento.mom ? `${t.faturamento.mom.toFixed(2)}x` : "—", "", pctFmt(ind.tri[(i - 2) / 3].ating), "", inteiro(t.faturamento.pecas), ""]} />
                ); })()}
              </React.Fragment>
            );
          })}
          {!!d.semNota?.faturamento && (
            <tr style={{ borderTop: `1px solid ${C.line}` }}>
              <Td cor={C.sub}>SEM NOTA</Td><Td dir></Td><Td dir cor={C.sub}>{mon(d.semNota.faturamento, master)}</Td>
              <Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><td />
            </tr>
          )}
          <tr style={{ borderTop: `2px solid ${C.line}` }}>
            <Td forte>TOTAL</Td><Td dir></Td><Td dir forte>{mon(d.totais.faturamento, master)}</Td>
            <Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td>
            <Td dir forte>{inteiro(d.totais.pecasFaturadas)}</Td><td />
          </tr>
          <tr>
            <Td cor={C.sub}>MÉDIA MENSAL<span style={{ fontWeight: 400 }}> · {mesesTxt(d.mediaMensal.bases?.faturamento || 0)}</span></Td>
            <Td dir></Td><Td dir cor={C.sub}>{mon(d.mediaMensal.faturamento, master)}</Td>
            <Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td>
            <Td dir cor={C.sub}>{d.mediaMensal.pecasFaturadas == null ? "—" : inteiro(d.mediaMensal.pecasFaturadas)}</Td>
<td />
          </tr>
          <tr>
            <Td cor={C.sub}>TICKET MÉDIO</Td><Td dir></Td><Td dir forte>{master ? `R$ ${brl(d.ticketMedio)}` : "•••••"}</Td>
            <Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><td />
          </tr>
        </tbody>
      </table>
    </Secao>
  );
}

function TabelaReceita({ d, master, onEditar }) {
  const ind = indicadores(d.linhas, (l) => l.receita.total, (l) => l.receita.anterior, (l) => metaMesGestao(l.metaReceitaValor, d.metas.receita));
  return (
    <Secao titulo={`RECEITA ${d.ano} — COBRANÇAS RECEBIDAS, POR CANAL`}>
      <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 900 }}>
        <thead><tr style={{ background: C.panel2 }}>
          <Th>Mês</Th>
          {d.segmentos.map((s, i) => (
            <th key={s} className="px-2 py-2 font-semibold text-center whitespace-nowrap" style={{ color: C.sub }}>
              <span className="inline-block rounded mr-1 align-middle" style={{ width: 8, height: 8, background: CORES_SEG[i % CORES_SEG.length] }} />
              {s}
            </th>
          ))}
          <Th dir>Total {d.ano}</Th><Th dir>Total {d.anoAnterior}</Th><Th dir>YoY mês</Th><Th dir>Acumulado YoY</Th><Th dir>Meta do mês</Th><Th dir>Atingido × meta</Th><Th dir>Acumulado × meta</Th><Th></Th>
        </tr></thead>
        <tbody>
          {d.linhas.map((l, i) => (
            <tr key={l.mes} style={{ borderTop: `1px solid ${C.line}` }}>
              <Td forte>{l.nome}</Td>
              {d.segmentos.map((s) => <Td key={s} dir cor={l.receita.segmentos[s] ? C.text : C.sub}>{l.receita.segmentos[s] ? mon(l.receita.segmentos[s], master) : "—"}</Td>)}
              <Td dir forte>{mon(l.receita.total, master)}</Td>
              <Td dir cor={C.sub}>{mon(l.receita.anterior, master)}</Td>
              <Td dir cor={corMom(ind.meses[i].yoy)}>{xFmt(ind.meses[i].yoy)}</Td>
              <Td dir cor={corMom(ind.meses[i].acYoy)}>{xFmt(ind.meses[i].acYoy)}</Td>
              <Td dir cor={C.sub}>{mon(metaMesGestao(l.metaReceitaValor, d.metas.receita), master)}</Td>
              <Td dir cor={corMom(ind.meses[i].ating)}>{pctFmt(ind.meses[i].ating)}</Td>
              <Td dir cor={corMom(ind.meses[i].acAting)}>{pctFmt(ind.meses[i].acAting)}</Td>
              <td className="px-2"><button onClick={() => onEditar(l.mes)} title="Lançar/corrigir" style={{ color: C.sub }}><Pencil size={13} /></button></td>
            </tr>
          ))}
          <tr style={{ borderTop: `2px solid ${C.line}` }}>
            <Td forte>TOTAL</Td>
            {d.segmentos.map((s) => (
              <Td key={s} dir forte>{mon(d.linhas.reduce((acc, l) => acc + (l.receita.segmentos[s] || 0), 0), master)}</Td>
            ))}
            <Td dir forte>{mon(d.totais.receita, master)}</Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><Td dir></Td><td />
          </tr>
        </tbody>
      </table>
    </Secao>
  );
}

/* ---------------- lançamento manual do mês ---------------- */
const Campo = ({ rotulo, valor, onChange, dica }) => (
  <label className="block">
    <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>{rotulo}</div>
    <input value={valor ?? ""} onChange={(e) => onChange(e.target.value)} inputMode="decimal" placeholder={dica || "—"}
      className="w-full rounded-lg px-2 py-1.5 text-sm text-right tabular-nums"
      style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} />
  </label>
);

function LancamentoModal({ user, d, mes, onClose, onSalvo }) {
  const l = d.linhas[mes - 1];
  const ini = {
    vendasValor: l.vendas.atual, vendasPecas: l.vendas.pecas,
    faturamentoValor: l.faturamento.atual, pecasFaturadas: l.faturamento.pecas,
    observacao: l.observacao || "",
  };
  const [f, setF] = useState(() => Object.fromEntries(Object.entries(ini).map(([k, v]) => [k, v == null ? "" : typeof v === "number" ? String(v).replace(".", ",") : v])));
  const [rec, setRec] = useState(() => {
    const o = {};
    d.segmentos.forEach((s) => { const m = l.receita.segmentosManual || l.receita.segmentos; o[s] = m[s] != null ? String(m[s]).replace(".", ",") : ""; });
    return o;
  });
  const [novoSeg, setNovoSeg] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const salvar = async () => {
    setSalvando(true); setErro("");
    try {
      const novo = await api("/api/kpi", "PUT", {
        usuarioId: user.id, ano: d.ano, mes,
        campos: f,
        receita: Object.fromEntries(Object.entries(rec).map(([s, v]) => [s, v === "" ? null : v])),
      });
      onSalvo(novo);
    } catch (e) { setErro(e.message); setSalvando(false); }
  };

  const total = Object.values(rec).reduce((s, v) => s + (Number(String(v).replace(/\./g, "").replace(",", ".")) || 0), 0);

  return (
    <Modal titulo={`Lançar ${MESES_LONGO[mes - 1]} / ${d.ano}`} onClose={onClose} largura={760}>
      <div className="text-xs mb-3 p-2 rounded" style={{ background: C.blueSoft, color: C.text }}>
        Enquanto os módulos de pedidos, NF de saída e chão de fábrica não existem, estes números são lançados à mão.
        Deixe em branco o que ainda não souber.
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <Campo rotulo="Vendas (R$)" valor={f.vendasValor} onChange={set("vendasValor")} />
        <Campo rotulo="Vendas (peças)" valor={f.vendasPecas} onChange={set("vendasPecas")} />
        <Campo rotulo="Faturamento (R$)" valor={f.faturamentoValor} onChange={set("faturamentoValor")} />
        <Campo rotulo="Peças faturadas" valor={f.pecasFaturadas} onChange={set("pecasFaturadas")} />
      </div>
      <div className="text-[10px] mt-1" style={{ color: C.sub }}>Peças faturadas: com análise da expedição no mês, vêm dela (o valor digitado é ignorado).</div>

      <div className="text-xs mt-4 p-2 rounded" style={{ background: C.panel2, color: C.sub }}>As metas do mês são definidas na página <b>Metas</b> (vendas e ticket → faturamento e receita).</div>

      <div className="text-xs font-bold tracking-wider mt-5 mb-2" style={{ color: C.navy }}>RECEITA POR CANAL (R$)</div>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        {Object.keys(rec).map((s, i) => (
          <label key={s} className="block">
            <div className="text-xs font-semibold mb-1 flex items-center gap-1.5" style={{ color: C.sub }}>
              <span className="inline-block rounded" style={{ width: 8, height: 8, background: CORES_SEG[i % CORES_SEG.length] }} /> {s}
            </div>
            <input value={rec[s]} onChange={(e) => setRec((x) => ({ ...x, [s]: e.target.value }))} inputMode="decimal"
              className="w-full rounded-lg px-2 py-1.5 text-sm text-right tabular-nums"
              style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} />
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-2">
        <input value={novoSeg} onChange={(e) => setNovoSeg(e.target.value)} placeholder="NOVO CANAL"
          className="rounded-lg px-2 py-1 text-xs uppercase" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} />
        <button onClick={() => { const s = novoSeg.toUpperCase().trim(); if (s && !(s in rec)) setRec((x) => ({ ...x, [s]: "" })); setNovoSeg(""); }}
          className="text-xs font-semibold" style={{ color: "#001E41" }}>+ acrescentar canal</button>
        <div className="flex-1" />
        <div className="text-xs" style={{ color: C.sub }}>soma: <b style={{ color: C.text }}>R$ {brl(total)}</b></div>
      </div>

      <label className="block mt-4">
        <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Observação</div>
        <input value={f.observacao} onChange={set("observacao")} placeholder="EX.: MÊS COM FÉRIAS COLETIVAS"
          className="w-full rounded-lg px-2 py-1.5 text-sm uppercase" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} />
      </label>

      {erro && <div className="mt-3 p-2 rounded text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ color: C.sub }}>Cancelar</button>
        <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold"
          style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>
          <Save size={15} /> {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </Modal>
  );
}

function Modal({ titulo, onClose, children, largura = 560 }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-auto" style={{ background: "rgba(0,30,65,0.35)" }}>
      <div className="rounded-xl my-8" style={{ background: C.panel, width: "100%", maxWidth: largura }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-bold" style={{ color: C.navy }}>{titulo}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
