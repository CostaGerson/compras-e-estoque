"use client";
import { createPortal } from "react-dom";   // v1140
import { BuscaLista, THEAD } from "./listaPadrao";   // v994
import { podeImportar, gerencial, tem, temAlguma } from "@/lib/acesso";
import Dfc from "./dfc";
import React, { useState, useEffect, useMemo, useRef, useLayoutEffect } from "react";
import {
  Upload, FileText, Trash2, CheckCircle2, AlertTriangle, Clock, KeyRound, Eye, EyeOff, Plus, X, Lock, Save,
  FolderArchive, Loader2, Copy, HelpCircle, Scissors, Pencil, Tag, Search, RefreshCw, ListTree, Wand2,
  ChevronUp, ChevronDown, ChevronsUp, FlaskConical, ArrowUpDown, ShieldCheck, Link2, Undo2, ChevronRight as ChevR,
  LayoutDashboard, Sparkles, CalendarRange, Scale, Grid3x3, ArrowLeftRight, LineChart, Construction, BookOpen, ArrowLeft, TrendingUp, TrendingDown, PieChart as PieIco, FileStack,
  Building2, Database, Table2, Mail, Send, Download, FileSpreadsheet, Paperclip, FileCode2, CreditCard, Gauge, Check,
} from "lucide-react";
import { unzipSync } from "fflate";
import MatrizCustos from "./matriz";
import ContasPagarReceber, { BaixasModal } from "./contas";
import Alavancagem from "./alavancagem";
import Mutuos from "./mutuos";
import Patrimonio from "./patrimonio";   // v368
import PrevistoRealizado from "./prevReal";   // v382
import Transmissao from "./transmissao";
import Uploads from "./uploads";
import ConferenciaIntegracao from "./conferencia";
import FinAndamento from "./finAndamento";   // v1475 — substitui a tela antiga (pedidosAndamento.jsx): mesmos pedidos e ordem da Operação
import SpedErp from "./spedErp";   // v1035
import PortalContabil from "./portalContabil";   // v1736
import Portais from "./portais";   // v1737
import { alerta, confirmar } from "./dialogo";   // v424 — popups do sistema
import { NATUREZAS, naturezaDe, pendente, blocoDaNatureza, NAT_PIX, NAT_COB, NAT_ANT, NF_NA, nfNaoSeAplica } from "@/lib/recebTipo";   // v1213/v1216
// v1214 — ordenação das linhas dentro de cada grupo
const cmpReceb = (o) => (a, b) => {
  const s = o.dir === "desc" ? -1 : 1;
  const k = o.k === "titulo" ? String(a.titulo || "").localeCompare(String(b.titulo || "")) || String(a.nomePagador || "").localeCompare(String(b.nomePagador || "")) : 0;
  return s * (k || String(a.data || "").localeCompare(String(b.data || "")) || (a.ordem || 0) - (b.ordem || 0) || a.id - b.id);
};

/* Paleta Meridian (igual ao restante do sistema) */
const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC",
  text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA",
  navy: "#001E41",
};

const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const mesAnterior = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const nomeComp = (c) => { const [a, m] = c.split("-"); return `${MESES[Number(m) - 1]}/${a}`; };
const somaMes = (c, n) => { const [a, m] = c.split("-").map(Number); const d = new Date(a, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const hojeISOf = () => new Date().toISOString().slice(0, 10);
// período padrão da identificação: o mês inteiro, ou do dia 1º de janeiro até hoje no modo anual
const periodoPadrao = (comp, ano) => {
  if (ano) {
    const h = hojeISOf();
    const fim = `${ano}-12-31`;
    return { de: `${ano}-01-01`, ate: h < fim ? h : fim };
  }
  const [a, m] = String(comp || "").split("-").map(Number);
  if (!a || !m) return { de: "", ate: "" };
  const ult = new Date(a, m, 0).getDate();
  return { de: `${comp}-01`, ate: `${comp}-${String(ult).padStart(2, "0")}` };
};
const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
const dataHora = (v) => { const d = new Date(v); return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const u8ToB64 = (u8) => { let s = ""; const k = 0x8000; for (let i = 0; i < u8.length; i += k) s += String.fromCharCode.apply(null, u8.subarray(i, i + k)); return btoa(s); };
const readU8 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(new Uint8Array(fr.result)); fr.readAsArrayBuffer(file); });
const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(file); });

function statusCard(n, esperado, justificativa, arqs = []) {
  if (arqs.some((a) => a.prova && a.prova.ok === false)) return { k: "erro", label: "Erro de leitura", cor: C.red, bg: C.redSoft, Ico: AlertTriangle };
  if (arqs.some((a) => a.dre && a.dre.ok === false)) return { k: "erro", label: "Diverge da DRE", cor: C.red, bg: C.redSoft, Ico: AlertTriangle };   // v784
  if (n >= esperado) return { k: "ok", label: "Enviado", cor: C.green, bg: C.greenSoft, Ico: CheckCircle2 };
  if (justificativa) return { k: "just", label: n > 0 ? "Parcial · justificado" : "Justificado", cor: C.blue, bg: C.blueSoft, Ico: CheckCircle2 };
  if (n > 0) return { k: "parc", label: `Parcial ${n}/${esperado}`, cor: C.yellow, bg: C.yellowSoft, Ico: AlertTriangle };
  return { k: "pend", label: "Pendente", cor: C.red, bg: C.redSoft, Ico: Clock };
}

/* ============================================================ */
export default function Financeiro({ user, telaInicial, irMetas }) {
  // tela: dash | meses | mes | contas | regras | senhas
  // v170 — quem não é master/diretoria vê só o operacional (documentos financeiros e contas)
  const ger = gerencial(user);
  const [tela, setTela] = useState(telaInicial?.v ? { v: telaInicial.v } : { v: "dash" });
  // v1136 — caderno flutuante: aberto/fechado lembrado neste navegador
  const [notasAbertas, setNotasAbertas0] = useState(false);
  useEffect(() => { try { if (localStorage.getItem("fin.notas.aberto") === "1") setNotasAbertas0(true); } catch {} }, []);
  const setNotasAbertas = (v) => { setNotasAbertas0(v); try { localStorage.setItem("fin.notas.aberto", v ? "1" : "0"); } catch {} };
  const [ano, setAno] = useState(new Date().getFullYear());
  const ir = (t) => { setTela(t); if (typeof window !== "undefined") document.querySelector("main .overflow-auto")?.scrollTo({ top: 0 }); };
  const migalhas = [{ t: "Financeiro", go: () => ir({ v: "dash" }) }];
  if (["meses", "mes", "identAno", "conferencia"].includes(tela.v)) migalhas.push({ t: `Análise financeira ${tela.v === "mes" ? tela.comp.slice(0, 4) : ["identAno", "conferencia"].includes(tela.v) ? tela.ano : ano}`, go: () => ir({ v: "meses" }) });
  if (tela.v === "mes") migalhas.push({ t: nomeComp(tela.comp) });
  if (tela.v === "conferencia") migalhas.push({ t: `Conferência de integração ${tela.ano}` });
  if (tela.v === "identAno") migalhas.push({ t: `Identificação ${tela.ano}${tela.nomeGrupoDre ? ` · ${tela.nomeGrupoDre}` : ""}` });
  if (["dados", "contas", "regras", "senhas"].includes(tela.v)) migalhas.push({ t: "Dados financeiros", go: () => ir({ v: "dados" }) });
  if (tela.v === "contas") migalhas.push({ t: "Plano de contas" });
  if (tela.v === "regras") migalhas.push({ t: "Palavras-chave" });
  if (tela.v === "senhas") migalhas.push({ t: "Senhas de PDF" });
  if (["portais", "portal"].includes(tela.v)) migalhas.push({ t: "Portais e senhas", go: () => ir({ v: "portais" }) });
  if (tela.v === "portal") migalhas.push({ t: "Portal da contabilidade" });
  if (tela.v === "matriz") migalhas.push({ t: "Matriz de custos" });
  if (tela.v === "pagrec") migalhas.push({ t: "Contas a pagar e receber" });
  if (tela.v === "dfc") migalhas.push({ t: "DFC · fluxo de caixa futuro" });
  if (["alavancagem", "credito", "mutuos"].includes(tela.v)) migalhas.push({ t: "Alavancagem e crédito" });
  if (tela.v === "patrimonio") migalhas.push({ t: "Patrimônio" });
  if (tela.v === "pedidos") migalhas.push({ t: "Pedidos em andamento" });
  if (tela.v === "transmissao") migalhas.push({ t: "Transmissão de arquivos" });
  return (
    <div>
      {tela.v !== "dash" && <NotasFlutuante user={user} aberto={notasAbertas} setAberto={setNotasAbertas} />}   {/* v1136 */}
      {migalhas.length > 1 && (
        <div className="flex items-center gap-1 text-[13px] mb-2 flex-wrap">
          <button onClick={migalhas[migalhas.length - 2].go} className="flex items-center gap-1 mr-2 px-2 py-0.5 rounded" style={{ color: "#001E41" }}><ArrowLeft size={14} /> Voltar</button>
          {migalhas.map((m, i) => (
            <React.Fragment key={i}>
              {i > 0 && <ChevR size={13} style={{ color: C.sub }} />}
              {m.go && i < migalhas.length - 1 ? <button onClick={m.go} style={{ color: C.sub }}>{m.t}</button> : <span className="font-semibold">{m.t}</span>}
            </React.Fragment>
          ))}
        </div>
      )}
      {tela.v === "dash" && (ger ? <FinDashboard user={user} ir={ir} /> : <FinOperacional user={user} ir={ir} />)}
      {tela.v === "dados" && <DadosFinanceiros user={user} ir={ir} />}
      {tela.v === "transmissao" && <PaginaTransmissao user={user} />}
      {tela.v === "meses" && (
        <AnaliseMensal user={user} ano={ano} setAno={setAno}
          abrir={(comp) => ir({ v: "mes", comp, aba: ger ? "dre" : "importacao" })}
          abrirGrupo={(grupoDre, nomeGrupoDre) => ir({ v: "identAno", ano, grupoDre, nomeGrupoDre })}
          abrirAlav={() => ir({ v: "alavancagem" })}
          abrirIdent={(a) => ir({ v: "identAno", ano: a })}
          abrirConferencia={ger ? (a) => ir({ v: "conferencia", ano: a }) : null} />
      )}
      {tela.v === "identAno" && (
        <Identificacao key={`ano-${tela.ano}-${tela.grupoDre || ""}`} user={user} comp={`${tela.ano}-01`}
          ano={tela.ano} grupoDre={tela.grupoDre} nomeGrupoDre={tela.nomeGrupoDre} />
      )}
      {tela.v === "conferencia" && ger && <ConferenciaIntegracao user={user} ano={tela.ano} />}
      {tela.v === "mes" && <MesFinanceiro user={user} tela={tela} setTela={setTela} />}
      {tela.v === "contas" && <PlanoContas user={user} />}
      {tela.v === "regras" && <Regras user={user} comp={mesAnterior()} />}
      {tela.v === "senhas" && <Senhas user={user} />}
      {tela.v === "portais" && <Portais user={user} abrirOnvio={() => ir({ v: "portal" })} />}
      {tela.v === "portal" && <PortalContabil user={user} />}
      {tela.v === "matriz" && ger && <MatrizCustos user={user} irMetas={irMetas} abrirId={telaInicial?.id || null} />}
      {tela.v === "pagrec" && <ContasPagarReceber user={user} inicial={telaInicial?.v === "pagrec" ? telaInicial.rec : null} />}
      {/* v841 — alavancagem e posição de crédito num card só, com guias */}
      {["alavancagem", "credito", "mutuos"].includes(tela.v) && ger && <>
        <div className="flex gap-1 mb-4" style={{ borderBottom: `1px solid ${C.line}` }}>
          {[["alavancagem", "Alavancagem"], ["mutuos", "Mútuos"], ["credito", "Posição de crédito"]].map(([v, t]) => (
            <button key={v} onClick={() => setTela({ ...tela, v })} className="px-4 py-2 text-sm font-semibold -mb-px"
              style={{ color: tela.v === v ? C.accent : C.sub, borderBottom: `2px solid ${tela.v === v ? C.accent : "transparent"}` }}>{t}</button>
          ))}
        </div>
        {tela.v === "mutuos" ? <Mutuos user={user} /> : <Alavancagem user={user} master aba={tela.v === "credito" ? "credito" : "dividas"} />}
      </>}
      {tela.v === "dfc" && ger && <Dfc user={user} />}
      {tela.v === "pedidos" && ger && <FinAndamento user={user} />}
      {tela.v === "patrimonio" && ger && <Patrimonio user={user} />}
    </div>
  );
}

/* ---------------- v173 — Transmissão de arquivos: botão pequeno → página com o card e o histórico ---------------- */
// v1737 — portais onde ficam as contas do mês
function BotaoPortais({ ir }) {
  return (
    <button onClick={() => ir({ v: "portais" })} title="Links, usuários e senhas dos portais onde ficam as contas do mês" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-shadow hover:shadow-md"
      style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.navy }}><KeyRound size={14} /> Portais e senhas</button>
  );
}
function BotaoTransmissao({ ir }) {
  return (
    <button onClick={() => ir({ v: "transmissao" })} title="Enviar documentos: o sistema identifica e leva cada um para o lugar certo"
      className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-shadow hover:shadow-md"
      style={{ background: C.accent, color: "#fff" }}>
      <Upload size={14} /> Transmissão
    </button>
  );
}
function PaginaTransmissao({ user }) {
  const [tick, setTick] = useState(0);
  return (
    <div>
      <Transmissao user={user} Historico={ImportarHistorico} onMudou={() => setTick((t) => t + 1)} />
      <div className="text-sm font-bold mb-2 mt-6" style={{ color: C.navy }}>Histórico de documentos importados</div>
      <div className="text-xs mb-3" style={{ color: C.sub }}>Os mesmos documentos da guia Dados › Uploads (tudo o que foi enviado fica guardado lá).</div>
      <Uploads key={tick} user={user} />
    </div>
  );
}

/* ---------------- v170 — início do financeiro para quem não é gerencial ---------------- */
function FinOperacional({ user, ir }) {
  const cards = [
    temAlguma(user, "contasPagar", "contasReceber") && ["pagrec", ArrowLeftRight, "Contas a pagar e receber", "Lançar, editar, excluir e importar títulos; vencimentos e baixas"],
    tem(user, "docsFinanceiros") && ["meses", CalendarRange, "Documentos financeiros", "Extratos, faturas, contratos e guias do mês: importação, identificação, contabilidade e recebimentos"],
  ].filter(Boolean);
  return (
    <div>
      <div className="flex flex-wrap justify-end gap-2 mb-3">
        <BotaoTransmissao ir={ir} />
        <BotaoPortais ir={ir} />
        <button onClick={() => ir({ v: "dados" })} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.navy }}>
          <Database size={14} style={{ color: C.accent }} /> Dados
        </button>
      </div>
      <div className="grid gap-4 mb-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {cards.map(([v, Ico, t, sub]) => (
          <button key={v} onClick={() => ir({ v })} title={sub} className="text-left rounded-xl px-3 py-2.5 transition-shadow hover:shadow-lg" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.navy }}>
            <div className="flex items-center gap-2">
              <Ico size={16} className="shrink-0" style={{ color: C.accent }} />
              <div className="text-[13px] font-bold leading-tight">{t}</div>
            </div>
            <div className="text-[10.5px] mt-1 leading-snug" style={{ color: C.sub, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{sub}</div>
          </button>
        ))}
      </div>
      {!cards.length && <div className="text-sm" style={{ color: C.sub }}>Seu usuário não tem permissões no financeiro.</div>}
      <div className="text-xs" style={{ color: C.sub }}>DRE, painéis, matriz de custos, DFC e alavancagem são dados gerenciais (master e diretoria).</div>
    </div>
  );
}

/* ---------------- DASHBOARD (dia · mês · ano) ---------------- */
function useResumo(user, ano, rk = 0) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [tick, setTick] = useState(0);
  // v369 — sem cache e relido a cada 2 min e ao voltar para a aba
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    const vis = () => { if (document.visibilityState === "visible") f(); };
    const t = setInterval(f, 120000);
    window.addEventListener("focus", f); document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); window.removeEventListener("focus", f); document.removeEventListener("visibilitychange", vis); };
  }, []);
  useEffect(() => { setD(null); setErro(""); }, [ano, rk]);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/fin/resumo?u=${user.id}&ano=${ano}&t=${Date.now()}`, { cache: "no-store" }).then((r) => r.json().then((j) => { if (!vivo) return; if (r.ok) { setD(j); setErro(""); } else setErro(j.error || "Erro"); })).catch(() => vivo && setErro("Falha de conexão."));
    return () => { vivo = false; };
  }, [ano, rk, tick]);
  return [d, erro];
}
const moeda = (n) => "R$ " + brl(n);
const r2c = (n) => Math.round((Number(n) || 0) * 100) / 100;   // v301

function Kpi({ rotulo, valor, cor, sub, Ico, semQuebra = false }) {
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: C.sub }}>{Ico && <Ico size={14} />} {rotulo}</div>
      <div className={`text-xl font-bold mt-1 ${semQuebra ? "whitespace-nowrap tabular-nums" : ""}`} style={{ color: cor || C.text }}>{valor}</div>
      {sub && <div className="text-xs mt-0.5" style={{ color: C.sub }}>{sub}</div>}
    </div>
  );
}

// v309 — previsão pelos títulos: a receber × a pagar com vencimento no período
function BlocoPrevisao({ titulo, p, onClick }) {
  if (!p) return null;
  return (
    <button onClick={onClick} className="text-left rounded-xl p-4 transition-shadow hover:shadow-md" style={{ background: C.panel, border: `1px solid ${C.line}` }} title="Abrir contas a pagar e receber">
      <div className="text-sm font-bold mb-3" style={{ color: C.navy }}>{titulo}</div>
      <div className="grid gap-3 ce-tres-valores">
        {/* v369 — o que ainda falta (em aberto): baixas e recebimentos já mexem nos números */}
        <div><div className="text-[11px]" style={{ color: C.sub }}>A receber</div><div className="font-bold" style={{ color: C.blue }}>{moeda(p.abertoReceber)}</div></div>
        <div><div className="text-[11px]" style={{ color: C.sub }}>A pagar</div><div className="font-bold" style={{ color: C.red }}>{moeda(-p.abertoPagar)}</div></div>
        <div><div className="text-[11px]" style={{ color: C.sub }}>Saldo previsto</div><div className="font-bold" style={{ color: p.abertoReceber - p.abertoPagar >= 0 ? C.green : C.red }}>{moeda(p.abertoReceber - p.abertoPagar)}</div></div>
      </div>
      <div className="text-[11px] mt-2" style={{ color: C.sub }}>
        em aberto: {p.qtdAbertoReceber ?? p.qtdReceber} a receber · {p.qtdAbertoPagar ?? p.qtdPagar} a pagar
        {(p.abertoReceber !== p.receber || p.abertoPagar !== p.pagar) && <> · já realizado: recebido {moeda(p.receber - p.abertoReceber)} · pago {moeda(-(p.pagar - p.abertoPagar))}</>}
      </div>
    </button>
  );
}
function BlocoPeriodo({ titulo, p }) {
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="text-sm font-bold mb-3" style={{ color: C.navy }}>{titulo}</div>
      <div className="grid gap-3 ce-tres-valores">
        <div><div className="text-[11px]" style={{ color: C.sub }}>Entradas</div><div className="font-bold" style={{ color: C.blue }}>{moeda(p.entradas)}</div></div>
        <div><div className="text-[11px]" style={{ color: C.sub }}>Saídas</div><div className="font-bold" style={{ color: C.red }}>{moeda(p.saidas)}</div></div>
        <div><div className="text-[11px]" style={{ color: C.sub }}>Resultado</div><div className="font-bold" style={{ color: p.resultado >= 0 ? C.green : C.red }}>{moeda(p.resultado)}</div></div>
      </div>
      <div className="text-[11px] mt-2" style={{ color: p.pend ? C.accent : C.sub }}>{p.n} lançamento(s){p.pend ? ` · ${p.pend} a identificar` : ""}</div>
    </div>
  );
}

function BarrasAno({ meses, onClick }) {
  const ks = Object.keys(meses);
  const max = Math.max(1, ...ks.map((k) => Math.max(meses[k].entradas, -meses[k].saidas)));
  const H = 140;
  return (
    <div className="flex items-end gap-2" style={{ height: H + 34 }}>
      {ks.map((k, i) => {
        const m = meses[k];
        const he = (m.entradas / max) * H, hs = (-m.saidas / max) * H;
        return (
          <button key={k} onClick={() => onClick(k)} className="flex-1 flex flex-col items-center gap-1 group" title={`${nomeComp(k)}\nEntradas ${moeda(m.entradas)}\nSaídas ${moeda(m.saidas)}\nResultado ${moeda(m.resultado)}`}>
            <div className="flex items-end gap-0.5 w-full justify-center" style={{ height: H }}>
              <div style={{ width: "38%", height: Math.max(he, m.entradas ? 2 : 0), background: C.blue, borderRadius: "3px 3px 0 0", opacity: 0.85 }} />
              <div style={{ width: "38%", height: Math.max(hs, m.saidas ? 2 : 0), background: C.red, borderRadius: "3px 3px 0 0", opacity: 0.75 }} />
            </div>
            <div className="text-[10px] font-semibold" style={{ color: C.sub }}>{MESES[i].slice(0, 3)}</div>
            <div className="text-[9px]" style={{ color: m.resultado >= 0 ? C.green : C.red }}>{m.n ? (m.resultado / 1000).toFixed(0) + "k" : ""}</div>
          </button>
        );
      })}
    </div>
  );
}

function FinDashboard({ user, ir }) {
  const anoAtual = new Date().getFullYear();
  const [d, erro] = useResumo(user, anoAtual);
  const [anual, erroAnual] = useAnual(user, anoAtual);
  const hoje = new Date();
  return (
    <div>
      <div className="flex flex-wrap justify-end gap-2 mb-3">
        <BotaoTransmissao ir={ir} />
        <BotaoPortais ir={ir} />
        <button onClick={() => ir({ v: "dados" })} title="Plano de contas, palavras-chave e senhas de PDF"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-shadow hover:shadow-md"
          style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.navy }}>
          <Database size={14} style={{ color: C.accent }} /> Dados
        </button>
      </div>
      <div className="grid gap-2 mb-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>{/* v862 — compactos: os 7 numa linha só */}
        {[
          ["matriz", Grid3x3, "Matriz de custos", "Pessoal, estrutura, dívidas, metas e custo por peça"],
          ["pagrec", ArrowLeftRight, "Contas a pagar e receber", "Títulos em aberto, vencimentos e baixas"],
          ["dfc", LineChart, "DFC · fluxo de caixa futuro", "Saldo previsto por dia, com sugestões de operação"],
          ["meses", CalendarRange, "Análise financeira", "Indicadores do ano, DRE do mês, importação e identificação"],
          ["alavancagem", TrendingDown, "Alavancagem e crédito", "Contratos, mútuos, investimentos, passivo tributário e limites por banco"],
          ["pedidos", FileStack, "Pedidos em andamento", "PV e OP: valor, condição, entrada e previsão de receitas"],
          ["patrimonio", Building2, "Patrimônio", "Bens da empresa, valores e NF de compra"],
        ].map(([v, Ico, t, sub]) => (
          <button key={v} onClick={() => ir({ v })} title={sub} className="text-left rounded-xl px-3.5 py-3.5 transition-shadow hover:shadow-lg flex items-center" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.navy }}>
            <div className="flex items-center gap-2">{/* v864 — ícone na linha do título · v1311 — sem o texto explicativo (fica no tooltip) */}
              <Ico size={19} className="shrink-0" style={{ color: C.accent }} />
              <div className="text-[15px] font-bold leading-tight">{t}</div>
            </div>
          </button>
        ))}
      </div>
      {anual && <IndicadoresAno d={anual} ano={anoAtual}
        abrirGrupo={(grupoDre, nomeGrupoDre) => ir({ v: "identAno", ano: anoAtual, grupoDre, nomeGrupoDre })}
        abrirAlav={() => ir({ v: "alavancagem" })} />}
      {erroAnual && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erroAnual}</div>}

      {erro && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!d && !erro && <div style={{ color: C.sub }}>Carregando…</div>}
      {d && (
        <>
          <div className="grid gap-4 mb-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
            {/* v309 — dia e mês: previsão pelas contas a pagar × receber; ano: entradas e saídas realizadas */}
            {d.previsao ? <>
              <BlocoPrevisao titulo={`Previsão do dia · ${hoje.toLocaleDateString("pt-BR")}`} p={d.previsao.dia} onClick={() => ir({ v: "pagrec" })} />
              <BlocoPrevisao titulo={`Previsão do mês · ${MESES[hoje.getMonth()]}/${anoAtual}`} p={d.previsao.mes} onClick={() => ir({ v: "pagrec" })} />
            </> : <>
              <BlocoPeriodo titulo={`Hoje · ${hoje.toLocaleDateString("pt-BR")}`} p={d.periodo.dia} />
              <BlocoPeriodo titulo={`Mês · ${MESES[hoje.getMonth()]}/${anoAtual}`} p={d.periodo.mes} />
            </>}
            <BlocoPeriodo titulo={`Ano · ${anoAtual}`} p={d.periodo.ano} />
          </div>
          <NotasFin user={user} />

        </>
      )}
    </div>
  );
}

/* ---------------- DADOS FINANCEIROS ----------------
   Plano de contas, palavras-chave e senhas de PDF. Usado dentro do Financeiro (botão Dados)
   e na guia Dados › Dados financeiros. As duas telas leem e gravam a mesma base,
   então alterar numa altera na outra. */
const DADOS_FIN = [
  ["contas", BookOpen, "Plano de contas", "Contas-caixa da DRE"],
  ["regras", Wand2, "Palavras-chave", "Identificação automática"],
  ["senhas", KeyRound, "Senhas de PDF", "Abertura automática"],
];
export function DadosFinanceiros({ user, ir }) {
  const [sub, setSub] = useState(null);   // usado só quando aberto pela guia Dados (sem ir)
  if (!ir && sub) {
    const nome = DADOS_FIN.find((x) => x[0] === sub)?.[2];
    return (
      <div>
        <div className="flex items-center gap-1 text-sm mb-4">
          <button onClick={() => setSub(null)} className="flex items-center gap-1 mr-2 px-2 py-1 rounded" style={{ color: "#001E41" }}><ArrowLeft size={15} /> Voltar</button>
          <button onClick={() => setSub(null)} style={{ color: C.sub }}>Dados financeiros</button>
          <ChevR size={13} style={{ color: C.sub }} />
          <span className="font-semibold">{nome}</span>
        </div>
        {sub === "contas" && <PlanoContas user={user} />}
        {sub === "regras" && <Regras user={user} comp={mesAnterior()} />}
        {sub === "senhas" && <Senhas user={user} />}
      </div>
    );
  }
  const abrir = (v) => (ir ? ir({ v }) : setSub(v));
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
      {DADOS_FIN.map(([v, Ico, t, s]) => (
        <button key={v} onClick={() => abrir(v)} className="flex items-center gap-3 text-left rounded-xl px-4 py-3 transition-shadow hover:shadow-md" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <Ico size={20} style={{ color: C.accent }} />
          <div>
            <div className="font-bold text-sm">{t}</div>
            <div className="text-xs" style={{ color: C.sub }}>{s}</div>
          </div>
        </button>
      ))}
    </div>
  );
}

/* ---------------- MÓDULOS EM CONSTRUÇÃO ---------------- */
function EmConstrucao({ titulo, Ico, texto }) {
  return (
    <div className="rounded-2xl p-10 text-center" style={{ background: C.panel, border: `1px dashed ${C.line}` }}>
      <Ico size={36} style={{ color: C.accent, margin: "0 auto" }} />
      <div className="text-lg font-bold mt-3" style={{ color: C.navy }}>{titulo}</div>
      <div className="text-sm mt-1 max-w-lg mx-auto" style={{ color: C.sub }}>{texto}</div>
      <div className="inline-flex items-center gap-1.5 mt-4 px-3 py-1 rounded-full text-xs font-semibold" style={{ background: C.accentSoft, color: C.accent }}>
        <Construction size={13} /> Em construção
      </div>
    </div>
  );
}
function PagarReceber() {
  const [aba, setAba] = useState("pagar");
  return (
    <div>
      <div className="flex gap-1 mb-3" style={{ borderBottom: `1px solid ${C.line}` }}>
        {[["pagar", "Contas a pagar", TrendingDown], ["receber", "Contas a receber", TrendingUp]].map(([k, t, I]) => (
          <button key={k} onClick={() => setAba(k)} className="flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium"
            style={{ color: aba === k ? C.accent : C.sub, borderBottom: aba === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}>
            <I size={15} /> {t}
          </button>
        ))}
      </div>
      {aba === "pagar"
        ? <EmConstrucao titulo="Contas a pagar" Ico={TrendingDown} texto="Fornecedores, impostos, folha e demais títulos: vencimento, valor, conta-caixa e baixa pelo extrato." />
        : <EmConstrucao titulo="Contas a receber" Ico={TrendingUp} texto="Pedidos e boletos de clientes: vencimento, valor, situação e baixa pela cobrança e pelo extrato." />}
    </div>
  );
}


/* ---------------- INDICADORES DO ANO (DRE + alavancagem) ---------------- */
const compactoBR = (v) => {
  const n = Number(v) || 0, a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e6) return `${s}R$ ${(a / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi`;
  if (a >= 1e3) return `${s}R$ ${(a / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `${s}R$ ${a.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
};
const pctBR = (v) => (v == null ? "—" : `${(v * 100).toFixed(1).replace(".", ",")}%`);

function useAnual(user, ano) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    setD(null); setErro("");
    if (ano == null) return;   // v170 — sem painel gerencial
    fetch(`/api/fin/anual?u=${user.id}&ano=${ano}`)
      .then((r) => r.json().then((j) => (r.ok ? setD(j) : setErro(j.error || "Erro"))))
      .catch(() => setErro("Falha de conexão."));
  }, [ano]);
  return [d, erro];
}

function Ind({ rotulo, valor, pct, cor, forte, destaque, titulo, onClick }) {   // v308 — mesmo tamanho; só "destaque" muda o visual
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} title={onClick ? `${titulo || rotulo} · clique para ver os lançamentos` : titulo}
      className={`rounded-lg px-3 py-2 text-left w-full h-full flex flex-col${onClick ? " transition-shadow hover:shadow-md" : ""}`}
      style={{ minHeight: 70, background: C.panel, border: `1px solid ${C.line}`, borderLeft: `3px solid ${cor || C.line}`, cursor: onClick ? "pointer" : "default" }}>
      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: C.sub }}>
        <span className="truncate">{rotulo}</span>
        {onClick && <Search size={10} className="shrink-0" style={{ color: C.accent }} />}
      </div>
      <div className="font-bold whitespace-nowrap tabular-nums" style={{ fontSize: destaque ? "clamp(14px, 1.05vw, 17px)" : "clamp(14px, 1vw, 16px)", color: cor || C.text, lineHeight: 1.3 }}>
        {compactoBR(valor)}
      </div>
      {pct != null && <div className="text-[10px]" style={{ color: C.sub }}>{pctBR(pct)} da receita</div>}
    </Tag>
  );
}

function IndicadoresAno({ d, ano, abrirGrupo, abrirAlav }) {
  const t = d.totais;
  const a = d.alavancagem;
  const nenhum = !t.meses;
  const ir = (grupo, nome) => abrirGrupo && abrirGrupo(grupo, nome);

  return (
    <div className="mb-5">
      <div className="flex items-baseline gap-2 mb-2">
        <div className="text-sm font-bold" style={{ color: C.navy }}>DRE de {ano} até o momento</div>
        <div className="text-xs" style={{ color: C.sub }}>
          {nenhum ? "nenhum mês lançado ainda"
            : `${t.meses} ${t.meses === 1 ? "mês lançado" : "meses lançados"} · ${nomeComp(t.primeiro)} a ${nomeComp(t.ultimo)}`}
        </div>
      </div>

      {nenhum ? (
        <div className="rounded-xl px-4 py-3 text-sm mb-4" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.sub }}>
          Assim que você importar e identificar o primeiro mês, os indicadores do ano aparecem aqui.
        </div>
      ) : (
        <>
          {/* v314 — 9 colunas: linha 1 vai da receita ao resultado da operação; linha 2 começa no saldo da operação */}
          <div className="grid gap-2 mb-4 ce-dre9">
            <Ind rotulo="Receita" valor={t.receita} cor={C.blue} titulo="Vendas, serviços e patrimônio, já líquidas de devolução"
              onClick={() => ir("RECEITA", "Receita")} />
            <Ind rotulo="CMV" valor={t.cmv} cor={C.red} pct={t.receita ? t.cmv / t.receita : null} titulo="Tudo que varia com a produção"
              onClick={() => ir("CMV", "CMV")} />
            <Ind rotulo="Margem de contribuição" valor={t.margem} cor={t.margem >= 0 ? C.green : C.red} pct={t.margemPct} forte />
            <Ind rotulo="Despesa adm e vegetativa" valor={t.adm} cor={C.red} pct={t.receita ? t.adm / t.receita : null}
              onClick={() => ir("DESPESA_ADM", "Despesa adm e vegetativa")} />
            <Ind rotulo="EBITDA" valor={t.ebitda} cor={t.ebitda >= 0 ? C.green : C.red} pct={t.ebitdaPct} forte />
            <Ind rotulo="Impostos e juros" valor={t.impostos} cor={C.red} pct={t.receita ? t.impostos / t.receita : null}
              onClick={() => ir("IMPOSTOS_JUROS", "Impostos e juros")} />
            <Ind rotulo="Lucro líquido" valor={t.lucro} cor={t.lucro >= 0 ? C.green : C.red} pct={t.lucroPct} forte />
            <Ind rotulo="Investimento" valor={t.investimento} cor={C.yellow} pct={t.receita ? t.investimento / t.receita : null}
              onClick={() => ir("INVESTIMENTO", "Investimento")} />
            <Ind rotulo="Resultado da operação" valor={t.resultado} cor={t.resultado >= 0 ? C.green : C.red} destaque />

            <Ind rotulo="Saldo da operação" valor={t.saldoOperacao} cor={t.saldoOperacao >= 0 ? C.green : C.red} forte
              titulo="Saldo inicial do primeiro mês lançado + resultado acumulado" />
            <Ind rotulo="Recursos externos" valor={t.externo} cor={t.externo >= 0 ? C.blue : C.red}
              titulo="Empréstimo, factoring, capital social, mútuo e NORT (loja) — entrada menos pagamento"
              onClick={() => ir("EXT_BANCARIO,EXT_SOCIOS,EXT_FACTORING,EXT_CAPITAL,EXT_MUTUO,EXT_SEM_JUROS,EXT_CONCEDIDO,NORT", "Recursos externos")} />
            {Math.abs(t.aIdentificar || 0) >= 0.01 && <Ind rotulo="A identificar" valor={t.aIdentificar} cor={C.accent}
              titulo="Lançamentos ainda sem conta: já estão no saldo final; ao identificar, só mudam de linha na DRE" />}
            <Ind rotulo="Saldo final" valor={t.saldoFinal} cor={t.saldoFinal >= 0 ? C.green : C.red} destaque />
            <Ind rotulo="Média mensal de receita" valor={t.mediaReceita} cor={C.blue} />
            <Ind rotulo="Alavancagem total" valor={a?.atual?.total} cor={C.red} forte
              titulo="Dívidas + tributos em aberto" onClick={abrirAlav} />
          </div>
          {/* v307 — linha Caixa × DRE removida (o saldo final já é a soma dos resultados dos meses) */}
        </>
      )}

    </div>
  );
}

/* ---------------- ANÁLISE MENSAL (cards do ano) ---------------- */
function AnaliseMensal({ user, ano, setAno, abrir, abrirGrupo, abrirAlav, abrirIdent, abrirConferencia }) {
  const [rk, setRk] = useState(0);
  const [d, erro] = useResumo(user, ano, rk);
  const ger = gerencial(user);
  const [anual, erroAnual] = useAnual(user, ger ? ano : null);
  const [hist, setHist] = useState(false);
  const [guia, setGuia] = useState("meses");   // v382 — meses | prevreal
  const alavMes = useMemo(
    () => Object.fromEntries((anual?.meses || []).map((m) => [m.competencia, m.alavancagem])),
    [anual]
  );
  return (
    <div>
      <div className="flex items-center gap-3 mb-5">
        <div className="flex items-center rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
          <button onClick={() => setAno(ano - 1)} className="px-3 py-2 font-bold" style={{ color: C.sub }}>‹</button>
          <div className="px-4 py-2 font-bold text-lg">{ano}</div>
          <button onClick={() => setAno(ano + 1)} disabled={ano >= new Date().getFullYear()} className="px-3 py-2 font-bold" style={{ color: C.sub, opacity: ano >= new Date().getFullYear() ? 0.3 : 1 }}>›</button>
        </div>
        {abrirIdent && <button onClick={() => abrirIdent(ano)} title={`Identificação de todos os lançamentos de ${ano} (dá para mudar as datas além do ano)`}
          className="ce-bt flex items-center justify-center rounded-lg font-bold text-lg" style={{ width: 42, height: 42, background: C.navy, color: "#fff" }}>I</button>}
        {abrirConferencia && <button onClick={() => abrirConferencia(ano)} title="Conferência de integração: o mesmo número em telas diferentes (Gestão, Matriz, Recebimentos, DRE, Alavancagem…)"
          className="flex items-center gap-1.5 px-3 rounded-lg text-sm font-semibold" style={{ height: 42, border: `1px solid ${C.line}`, background: C.panel, color: C.navy }}><ShieldCheck size={15} /> Conferência</button>}
        <div className="text-sm flex-1" style={{ color: C.sub }}>Clique no mês para abrir a DRE, a importação e a identificação.</div>
      </div>
      {/* v382 — guias da análise financeira */}
      {ger && (
        <div className="flex gap-1 mb-4" style={{ borderBottom: `1px solid ${C.line}` }}>
          {[["meses", "Meses", CalendarRange], ["prevreal", "Previsto × realizado", Scale]].map(([k, t, I]) => (
            <button key={k} onClick={() => setGuia(k)} className="flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium"
              style={{ color: guia === k ? C.accent : C.sub, borderBottom: guia === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}><I size={15} /> {t}</button>
          ))}
        </div>
      )}
      {guia === "prevreal" && ger ? <PrevistoRealizado user={user} /> : <>
      {anual && <IndicadoresAno d={anual} ano={ano} abrirGrupo={abrirGrupo} abrirAlav={abrirAlav} />}
      {erroAnual && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erroAnual}</div>}
      {erro && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!d && !erro && <div style={{ color: C.sub }}>Carregando…</div>}
      {d && (
        <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))" }}>
          {Object.entries(d.meses).map(([k, m], i) => {
            const futuro = k > new Date().toISOString().slice(0, 7);
            const doc = m.docs;
            const temAlgo = m.n > 0 || doc.enviados > 0;
            const completo = (m.hist > 0 || (doc.pend === 0 && doc.erro === 0)) && m.pend === 0 && m.n > 0;
            const [stTxt, stCor, stBg] = futuro ? ["—", C.sub, C.panel2] : !temAlgo ? ["Sem dados", C.sub, C.panel2] : completo ? ["Completo", C.green, C.greenSoft] : ["Em andamento", C.accent, C.accentSoft];
            const pctId = m.n ? Math.round(((m.n - m.pend) / m.n) * 100) : 0;
            return (
              <button key={k} onClick={() => !futuro && abrir(k)} disabled={futuro} className="text-left rounded-xl p-4 transition-shadow hover:shadow-lg"
                style={{ background: C.panel, border: `1px solid ${C.line}`, borderTop: `3px solid ${completo ? C.green : temAlgo ? C.accent : C.line}`, opacity: futuro ? 0.45 : 1 }}>
                <div className="flex items-center justify-between">
                  <div className="font-bold text-base">{MESES[i]}</div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full" style={{ color: stCor, background: stBg }}>{stTxt}</span>
                </div>
                {temAlgo ? (
                  <>
                    {ger && <div className="grid grid-cols-2 gap-1 mt-3 text-xs">
                      <span style={{ color: C.sub }}>Entradas</span><span className="text-right font-semibold" style={{ color: C.blue }}>{moeda(m.entradas)}</span>
                      <span style={{ color: C.sub }}>Saídas</span><span className="text-right font-semibold" style={{ color: C.red }}>{moeda(m.saidas)}</span>
                      <span style={{ color: C.sub }}>Resultado</span><span className="text-right font-bold" style={{ color: m.resultado >= 0 ? C.green : C.red }}>{moeda(m.resultado)}</span>
                    </div>}
                    <div className="mt-3">
                      <div className="flex justify-between text-[10px]" style={{ color: C.sub }}><span>Identificado</span><span>{pctId}%</span></div>
                      <div className="h-1.5 rounded-full mt-0.5" style={{ background: C.panel2 }}><div className="h-1.5 rounded-full" style={{ width: `${pctId}%`, background: pctId === 100 ? C.green : C.accent }} /></div>
                    </div>
                    {m.hist > 0 ? (
                    <div className="text-[10px] mt-2" style={{ color: C.blue }}>Histórico do sistema anterior · {m.hist} lanç.{m.pend ? ` · ${m.pend} a identificar` : ""}</div>
                    ) : (
                    <div className="text-[10px] mt-2" style={{ color: doc.pend || doc.erro ? C.red : C.sub }}>
                      Documentos: {doc.ok}/{doc.total}{doc.just ? ` · ${doc.just} justif.` : ""}{doc.pend ? ` · ${doc.pend} pend.` : ""}{doc.erro ? ` · ${doc.erro} c/ erro` : ""}
                    </div>
                    )}
                  </>
                ) : !futuro && <div className="text-xs mt-3" style={{ color: C.sub }}>Nenhum documento enviado.</div>}
                {!futuro && alavMes[k] && (
                  <div className="mt-3 pt-2" style={{ borderTop: `1px dashed ${C.line}` }}>
                    <div className="flex items-baseline justify-between text-[10px]" style={{ color: C.sub }}>
                      <span>Alavancagem no fim do mês</span>
                      {(() => {
                        const ant = alavMes[somaMes(k, -1)];
                        if (!ant || !ant.total) return null;
                        const dif = alavMes[k].total - ant.total;
                        return (
                          <span className="font-semibold" style={{ color: dif > 0 ? C.red : dif < 0 ? C.green : C.sub }}>
                            {dif > 0 ? "▲" : dif < 0 ? "▼" : "="} {compactoBR(Math.abs(dif))}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="font-bold text-sm" style={{ color: C.text }}>{compactoBR(alavMes[k].total)}</div>
                    <div className="text-[10px]" style={{ color: C.sub }}>
                      dívida {compactoBR(alavMes[k].divida)} · tributos {compactoBR(alavMes[k].tributos)} · mensal {compactoBR(alavMes[k].mensal)}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
      </>}
    </div>
  );
}

/* ---------------- IMPORTAR HISTÓRICO (sistema anterior) ---------------- */
export function ImportarHistorico({ user, fechar, iniciais }) {
  const [texto, setTexto] = useState("");
  const [nome, setNome] = useState("");
  const [prev, setPrev] = useState(null);
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const [fim, setFim] = useState(null);
  const enviar = async (simular, t = texto) => {
    setErro(""); setSt(simular ? "Lendo arquivo…" : "Gravando lançamentos…");
    try {
      const r = await fetch("/api/fin/historico", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, texto: t, simular }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Erro");
      simular ? setPrev(j) : setFim(j);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  const escolher = async (f) => {
    if (!f) return;
    const u8 = await readU8(f);
    let t = new TextDecoder("utf-8").decode(u8);
    if (t.includes("\uFFFD")) t = new TextDecoder("windows-1252").decode(u8);
    setNome(f.name); setTexto(t); setPrev(null); setFim(null);
    enviar(true, t);
  };
  useEffect(() => { if (iniciais?.length) escolher(iniciais[0]); }, []);   // v171 — vindo da Transmissão de arquivos
  const SIT = { NOVO: ["Novo", C.green, C.greenSoft], SUBSTITUI: ["Substitui histórico", C.accent, C.accentSoft], BLOQUEADO: ["Fica de fora", C.red, C.redSoft] };
  const validos = prev ? prev.meses.filter((m) => m.situacao !== "BLOQUEADO") : [];
  const bloqueados = prev ? prev.meses.filter((m) => m.situacao === "BLOQUEADO") : [];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(3,10,22,0.55)" }}>
      <div className="rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col" style={{ background: C.panel }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ background: C.panel2, borderBottom: `1px solid ${C.line}`, borderRadius: "12px 12px 0 0" }}>
          <div className="font-bold" style={{ color: C.navy }}>Importar histórico de identificações</div>
          <button onClick={() => fechar(!!fim)}><X size={18} /></button>
        </div>
        <div className="p-5 overflow-auto">
          {!fim && (
            <label className="flex items-center gap-3 p-4 rounded-lg cursor-pointer" style={{ border: `2px dashed ${C.line}` }}>
              <Upload size={20} style={{ color: C.accent }} />
              <div className="text-sm">
                <div className="font-semibold">{nome || "Escolher o .txt do Extrato do sistema anterior"}</div>
                <div className="text-xs" style={{ color: C.sub }}>Cada mês do arquivo entra já identificado pela conta-caixa. Reimportar substitui o histórico do mês.</div>
              </div>
              <input type="file" accept=".txt,.csv,.tsv" className="hidden" onChange={(e) => escolher(e.target.files[0])} />
            </label>
          )}
          {st && <div className="flex items-center gap-2 mt-4 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> {st}</div>}
          {erro && <div className="p-3 rounded mt-4 text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
          {(fim || prev) && (() => {
            const p = fim || prev;
            return (
              <>
                {fim && <div className="p-3 rounded mb-4 text-sm font-semibold" style={{ background: C.greenSoft, color: C.green }}>{fim.gravados.toLocaleString("pt-BR")} lançamentos gravados.</div>}
                <div className="overflow-x-auto mt-4">
                  <table className="w-full text-xs">
                    <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
                      {["Mês", "Lanç.", "Sem conta", "Entradas", "Saídas", "Resultado", "Conciliação", "Situação"].map((h) => <th key={h} className="text-left px-2 py-1.5 font-semibold">{h}</th>)}
                    </tr></thead>
                    <tbody>{p.meses.map((m) => {
                      const [t, c, bg] = SIT[m.situacao];
                      return (
                        <tr key={m.competencia} style={{ borderBottom: `1px solid ${C.line}` }}>
                          <td className="px-2 py-1.5 font-semibold">{nomeComp(m.competencia)}</td>
                          <td className="px-2 py-1.5">{m.n}</td>
                          <td className="px-2 py-1.5" style={{ color: m.semConta ? C.red : C.sub }}>{m.semConta}</td>
                          <td className="px-2 py-1.5" style={{ color: C.blue }}>{moeda(m.entradas)}</td>
                          <td className="px-2 py-1.5" style={{ color: C.red }}>{moeda(m.saidas)}</td>
                          <td className="px-2 py-1.5 font-semibold" style={{ color: m.resultado >= 0 ? C.green : C.red }}>{moeda(m.resultado)}</td>
                          <td className="px-2 py-1.5" style={{ color: Math.abs(m.conciliacao) > 0.009 ? C.yellow : C.sub }}>{moeda(m.conciliacao)}</td>
                          <td className="px-2 py-1.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ color: c, background: bg }}>{t}</span></td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
                {bloqueados.length > 0 && !fim && (
                  <div className="text-xs mt-3" style={{ color: C.red }}>
                    {bloqueados.map((m) => nomeComp(m.competencia)).join(", ")}: já têm lançamentos de documentos deste sistema e não serão importados.
                  </div>
                )}
                {Object.keys(p.naoAchadas || {}).length > 0 && (
                  <div className="text-xs mt-2" style={{ color: C.yellow }}>Contas não encontradas no plano (ficam sem conta): {Object.entries(p.naoAchadas).map(([k, v]) => `${k} (${v})`).join(", ")}</div>
                )}
                <div className="text-xs mt-2" style={{ color: C.sub }}>Lançamentos "INDEFINIDO" do sistema anterior entram como <b>a identificar</b>.</div>
              </>
            );
          })()}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3" style={{ background: C.panel2, borderTop: `1px solid ${C.line}`, borderRadius: "0 0 12px 12px" }}>
          {fim ? (
            <button onClick={() => fechar(true)} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent }}>Concluir</button>
          ) : (
            <>
              <button onClick={() => fechar(false)} className="px-4 py-2 rounded-lg text-sm" style={{ color: C.sub }}>Cancelar</button>
              <button disabled={!validos.length || !!st} onClick={() => enviar(false)} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white"
                style={{ background: C.accent, opacity: !validos.length || st ? 0.5 : 1 }}>
                Importar {validos.reduce((s, m) => s + m.n, 0).toLocaleString("pt-BR")} lançamentos ({validos.length} {validos.length === 1 ? "mês" : "meses"})
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- MÊS: DRE · IMPORTAÇÃO · IDENTIFICAÇÃO · CONTABILIDADE · RECEBIMENTOS ---------------- */
function MesFinanceiro({ user, tela, setTela }) {
  const comp = tela.comp;
  const setComp = (c) => setTela((t) => ({ ...t, comp: c }));
  const setAba = (aba, extra = {}) => setTela((t) => ({ ...t, aba, ...extra }));
  const abas = [["dre", "DRE do mês", PieIco], ["painel", "Painel de previsão", Gauge], ["importacao", "Importação", FileStack],
    ["identificacao", "Identificação", Tag], ["contabilidade", "Contabilidade", Building2], ["recebimentos", "Recebimentos", Table2]]
    .filter(([k]) => gerencial(user) || !["dre", "painel"].includes(k));   // v170 — DRE e painel são gerenciais
  return (
    <div>
      <div className="flex gap-1 mb-3" style={{ borderBottom: `1px solid ${C.line}` }}>
        {abas.map(([k, t, Ico]) => (
          <button key={k} onClick={() => setAba(k, { contaFiltro: null })} className="flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium"
            style={{ color: tela.aba === k ? C.accent : C.sub, borderBottom: tela.aba === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}>
            <Ico size={15} /> {t}
          </button>
        ))}
      </div>
      {tela.aba === "dre" && gerencial(user) && <DreGerencial user={user} comp={comp} setComp={setComp} abrirConta={(contaId) => setAba("identificacao", { contaFiltro: contaId })} />}
      {tela.aba === "painel" && gerencial(user) && <PainelPrevisao user={user} comp={comp} setComp={setComp} />}
      {tela.aba === "importacao" && <Importacao user={user} comp={comp} setComp={setComp} />}
      {tela.aba === "identificacao" && <Identificacao key={`${comp}-${tela.contaFiltro || ""}`} user={user} comp={comp} setComp={setComp} contaInicial={tela.contaFiltro} />}
      {tela.aba === "contabilidade" && <Contabilidade user={user} comp={comp} setComp={setComp} irRecebimentos={() => setAba("recebimentos")} />}
      {tela.aba === "recebimentos" && <Recebimentos user={user} comp={comp} setComp={setComp} />}
    </div>
  );
}

const CORES_PIZZA = ["#001E41", "#FF6B1A", "#2E7CD6", "#12A150", "#C08401", "#3D6799", "#D92D20", "#0E9384", "#DD2590", "#4E5BA6", "#B54708", "#667085"];

function Pizza({ fatias, sel, onSel, tamanho = 260 }) {
  const total = fatias.reduce((a, f) => a + f.valor, 0);
  const R = tamanho / 2, r0 = R * 0.55;
  let ang = -Math.PI / 2;
  const pt = (a, r) => [R + r * Math.cos(a), R + r * Math.sin(a)];
  const [hover, setHover] = useState(null);
  if (!total) return <div className="flex items-center justify-center text-sm" style={{ width: tamanho, height: tamanho, color: C.sub }}>Sem valores</div>;
  const f0 = fatias.find((f) => f.key === (hover ?? sel));
  return (
    <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} style={{ overflow: "visible" }}>
      {fatias.map((f) => {
        const frac = f.valor / total;
        const a0 = ang, a1 = ang + frac * Math.PI * 2; ang = a1;
        const meio = (a0 + a1) / 2, ativo = f.key === sel || f.key === hover;
        const dx = ativo ? Math.cos(meio) * 8 : 0, dy = ativo ? Math.sin(meio) * 8 : 0;
        const grande = a1 - a0 > Math.PI ? 1 : 0;
        const [x0, y0] = pt(a0, R - 2), [x1, y1] = pt(a1, R - 2), [x2, y2] = pt(a1, r0), [x3, y3] = pt(a0, r0);
        const d = frac >= 0.9999
          ? `M ${R} 2 A ${R - 2} ${R - 2} 0 1 1 ${R - 0.01} 2 Z M ${R} ${R - r0} A ${r0} ${r0} 0 1 0 ${R + 0.01} ${R - r0} Z`
          : `M ${x0} ${y0} A ${R - 2} ${R - 2} 0 ${grande} 1 ${x1} ${y1} L ${x2} ${y2} A ${r0} ${r0} 0 ${grande} 0 ${x3} ${y3} Z`;
        return (
          <path key={f.key} d={d} fill={f.cor} transform={`translate(${dx} ${dy})`} stroke="#fff" strokeWidth={1.5} fillRule="evenodd"
            style={{ cursor: "pointer", opacity: sel && !ativo ? 0.45 : 1, transition: "transform .15s, opacity .15s" }}
            onMouseEnter={() => setHover(f.key)} onMouseLeave={() => setHover(null)} onClick={() => onSel(f.key === sel ? null : f.key)} />
        );
      })}
      <text x={R} y={R - 8} textAnchor="middle" style={{ fontSize: 11, fill: C.sub, fontWeight: 600 }}>{f0 ? f0.rotulo.slice(0, 26) : "Total"}</text>
      <text x={R} y={R + 12} textAnchor="middle" style={{ fontSize: 15, fill: C.text, fontWeight: 700 }}>{moeda(f0 ? f0.valor : total)}</text>
      <text x={R} y={R + 28} textAnchor="middle" style={{ fontSize: 11, fill: C.sub }}>{f0 ? `${((f0.valor / total) * 100).toFixed(1)}%` : `${fatias.length} contas`}</text>
    </svg>
  );
}

function DreMes({ user, comp, setComp, abrirConta, semSeletor }) {
  const [dados, setDados] = useState(null);
  const [lado, setLado] = useState("D"); // D despesas · C receitas
  const [sel, setSel] = useState(null);
  useEffect(() => {
    setDados(null); setSel(null);
    fetch(`/api/fin/lancamentos?u=${user.id}&competencia=${comp}`).then((r) => r.json()).then(setDados);
  }, [comp]);
  const contas = useMemo(() => Object.fromEntries((dados?.contas || []).map((c) => [c.id, c])), [dados]);
  const ls = useMemo(() => (dados?.lancamentos || []).filter((l) => !l.desmembrado && !l.substituido), [dados]);
  const conc = (dados?.contas || []).find((c) => c.codigo === "3000000");
  const semConc = ls.filter((l) => !(conc && l.contaId === conc.id));
  const ent = semConc.filter((l) => l.valor > 0).reduce((a, l) => a + l.valor, 0);
  const sai = semConc.filter((l) => l.valor < 0).reduce((a, l) => a + l.valor, 0);
  const pend = ls.filter((l) => !l.contaId);
  const concSaldo = conc ? ls.filter((l) => l.contaId === conc.id).reduce((a, l) => a + l.valor, 0) : 0;

  const fatias = useMemo(() => {
    const m = {};
    for (const l of semConc) {
      if (lado === "D" ? l.valor >= 0 : l.valor <= 0) continue;
      const k = l.contaId || "sem";
      m[k] = (m[k] || 0) + Math.abs(l.valor);
    }
    const arr = Object.entries(m).map(([k, v]) => ({ key: k, valor: v, rotulo: k === "sem" ? "A IDENTIFICAR" : contas[k]?.nome || "?", codigo: k === "sem" ? "" : contas[k]?.codigo }))
      .sort((a, b) => b.valor - a.valor);
    return arr.map((f, i) => ({ ...f, cor: f.key === "sem" ? "#F79009" : CORES_PIZZA[i % CORES_PIZZA.length] }));
  }, [semConc, lado, contas]);
  const totalLado = fatias.reduce((a, f) => a + f.valor, 0);
  const itensSel = sel ? semConc.filter((l) => String(l.contaId || "sem") === String(sel) && (lado === "D" ? l.valor < 0 : l.valor > 0)).sort((a, b) => a.valor - b.valor) : [];
  const fSel = fatias.find((f) => f.key === sel);

  return (
    <div>
      {!semSeletor && (
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <SeletorMes comp={comp} setComp={setComp} />
        </div>
      )}
      {!dados && <div style={{ color: C.sub }}>Carregando…</div>}
      {dados && (
        <>
          <div className="grid gap-3 mb-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
            <Kpi rotulo="Entradas" valor={moeda(ent)} cor={C.blue} Ico={TrendingUp} />
            <Kpi rotulo="Saídas" valor={moeda(sai)} cor={C.red} Ico={TrendingDown} />
            <Kpi rotulo="Resultado" valor={moeda(ent + sai)} cor={ent + sai >= 0 ? C.green : C.red} sub={ent ? `margem ${(((ent + sai) / ent) * 100).toFixed(1)}%` : ""} />
            <Kpi rotulo="A identificar" valor={`${pend.length}`} cor={pend.length ? C.accent : C.green} sub={pend.length ? moeda(pend.reduce((a, l) => a + l.valor, 0)) : "tudo identificado"} />
            <Kpi rotulo="Conciliação" valor={moeda(concSaldo)} cor={Math.abs(concSaldo) < 0.005 ? C.green : C.red} sub={Math.abs(concSaldo) < 0.005 ? "fecha em zero ✓" : "deveria fechar em zero"} />
          </div>

          <div className="rounded-xl p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div className="text-sm font-bold" style={{ color: C.navy }}>Concentração por conta-caixa</div>
              <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
                {[["D", "Despesas"], ["C", "Receitas"]].map(([k, t]) => (
                  <button key={k} onClick={() => { setLado(k); setSel(null); }} className="px-3 py-1.5 text-sm" style={{ background: lado === k ? "#E9EDF3" : C.panel, color: lado === k ? "#001E41" : C.sub }}>{t}</button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-8 items-start">
              <Pizza fatias={fatias} sel={sel} onSel={setSel} />
              <div className="flex-1" style={{ minWidth: 280 }}>
                {fatias.map((f) => (
                  <button key={f.key} onClick={() => setSel(f.key === sel ? null : f.key)} className="w-full flex items-center gap-2 px-2 py-1 rounded text-xs text-left"
                    style={{ background: f.key === sel ? C.accentSoft : "transparent" }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: f.cor }} className="shrink-0" />
                    <span className="font-mono" style={{ color: C.sub, width: 56 }}>{f.codigo}</span>
                    <span className="flex-1 font-semibold truncate">{f.rotulo}</span>
                    <span style={{ color: C.sub, width: 48, textAlign: "right" }}>{((f.valor / totalLado) * 100).toFixed(1)}%</span>
                    <span className="font-semibold" style={{ width: 110, textAlign: "right" }}>{moeda(f.valor)}</span>
                  </button>
                ))}
                {!fatias.length && <div className="text-sm" style={{ color: C.sub }}>Sem lançamentos.</div>}
              </div>
            </div>
          </div>

          {fSel && (
            <div className="rounded-xl mt-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
                <span style={{ width: 12, height: 12, borderRadius: 3, background: fSel.cor }} />
                <div className="flex-1 font-bold text-sm">{fSel.codigo} {fSel.rotulo} · {itensSel.length} lançamento(s) · {moeda(fSel.valor)}</div>
                <button onClick={() => abrirConta(sel === "sem" ? "_sem" : sel)} className="ce-bt flex items-center gap-1 px-3 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}>
                  <Tag size={12} /> Abrir na identificação
                </button>
                <button onClick={() => setSel(null)} style={{ color: C.sub }}><X size={16} /></button>
              </div>
              <div className="overflow-auto" style={{ maxHeight: 420 }}>
                <table className="w-full text-xs">
                  <tbody>
                    {itensSel.map((l) => (
                      <tr key={l.id} style={{ borderBottom: `1px solid ${C.panel2}` }}>
                        <td className="px-4 py-1.5" style={{ color: C.sub, width: 130 }}>{l.banco}</td>
                        <td className="px-2 py-1.5" style={{ color: C.sub, width: 80 }}>{dBR(l.data)}</td>
                        <td className="px-2 py-1.5">{l.historico}{l.identificacao && <div className="text-[10px]" style={{ color: C.sub }}>{l.identificacao}</div>}</td>
                        <td className="px-4 py-1.5 text-right font-semibold" style={{ color: corValor(l.valor), width: 110 }}>{brl(l.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- IMPORTAÇÃO MENSAL ---------------- */
function SeletorMes({ comp, setComp }) {
  return (
    <div className="flex items-center rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
      <button onClick={() => setComp(somaMes(comp, -1))} className="px-3 py-2 font-bold" style={{ color: C.sub }}>‹</button>
      <div className="px-3 py-2 font-semibold" style={{ minWidth: 150, textAlign: "center" }}>{nomeComp(comp)}</div>
      <button onClick={() => setComp(somaMes(comp, 1))} className="px-3 py-2 font-bold" style={{ color: C.sub }}>›</button>
    </div>
  );
}

/* ---------------- DRE GERENCIAL ---------------- */
const lerNumBR = (t) => {
  const s = String(t || "").replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};
function ValorIn({ value, onChange, width = 132, placeholder = "—", negativo = false }) {
  const [foco, setFoco] = useState(false);
  const [txt, setTxt] = useState("");
  const vazio = value === null || value === undefined || value === "";
  return (
    <div className="relative inline-flex items-center" style={{ width }}>
      <span className="absolute left-2 text-[10px]" style={{ color: C.sub }}>R$</span>
      <input value={foco ? txt : (vazio ? "" : brl(value))} placeholder={placeholder}
        onFocus={(e) => { setFoco(true); setTxt(vazio ? "" : brl(value)); setTimeout(() => e.target.select(), 0); }}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={() => { setFoco(false); onChange(txt.trim() === "" ? null : lerNumBR(txt)); }}
        onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
        className="w-full text-right rounded px-2 py-1.5 text-sm outline-none"
        style={{ border: `1px solid ${C.line}`, paddingLeft: 24, color: negativo && Number(value) < 0 ? C.red : C.text, background: "#fff" }} />
    </div>
  );
}

function LinhaDre({ rotulo, valor, pct, grupo, detalhe, aberto, onToggle, abrirConta, forte, tom }) {
  const cor = forte ? (valor >= 0 ? C.green : C.red) : (grupo === "RECEITA" ? C.blue : C.text);
  const clicavel = !!detalhe?.length;
  return (
    <>
      <div onClick={clicavel ? onToggle : undefined}
        className="flex items-center gap-3 px-4 py-2.5"
        style={{
          borderTop: `1px solid ${C.line}`, cursor: clicavel ? "pointer" : "default",
          background: tom === "resultado" ? C.panel2 : tom === "final" ? C.navy : C.panel,
          color: tom === "final" ? "#fff" : C.text,
        }}>
        <span style={{ width: 16, color: tom === "final" ? "rgba(255,255,255,.6)" : C.sub }}>
          {clicavel ? (aberto ? <ChevronDown size={14} /> : <ChevR size={14} />) : null}
        </span>
        <span className={forte ? "font-bold text-sm flex-1" : "text-sm flex-1"}>{rotulo}</span>
        {detalhe && <span className="text-[11px]" style={{ color: tom === "final" ? "rgba(255,255,255,.6)" : C.sub }}>{detalhe.length} conta(s)</span>}
        <span style={{ width: 64, textAlign: "right", fontSize: 11, color: tom === "final" ? "rgba(255,255,255,.7)" : C.sub }}>
          {pct == null ? "" : `${(pct * 100).toFixed(1)}%`}
        </span>
        <span className="font-bold" style={{ width: 140, textAlign: "right", color: tom === "final" ? "#fff" : cor, fontSize: forte ? 15 : 14 }}>
          {brl(valor)}
        </span>
      </div>
      {aberto && clicavel && (
        <div style={{ background: "#FAFBFC", borderTop: `1px solid ${C.line}` }}>
          {detalhe.map((d) => (
            <button key={d.contaId} onClick={() => abrirConta(d.contaId)}
              className="w-full flex items-center gap-3 px-4 py-1.5 text-xs text-left hover:underline">
              <span style={{ width: 16 }} />
              <span className="flex-1 truncate" style={{ color: C.text }}>{d.nome}</span>
              <span style={{ width: 64, textAlign: "right", color: C.sub }}>
                {valor ? `${((d.valor / valor) * 100).toFixed(1)}%` : ""}
              </span>
              <span className="font-semibold" style={{ width: 140, textAlign: "right", color: corValor(d.valor) }}>{brl(d.valor)}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function DreGerencial({ user, comp, setComp, abrirConta }) {
  const [vista, setVista] = useState("dre"); // dre | concentracao | depara
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const carregar = () => {
    setD(null); setErro("");
    fetch(`/api/fin/dre?u=${user.id}&competencia=${comp}&mapa=1`)
      .then((r) => r.json().then((j) => (r.ok ? setD(j) : setErro(j.error || "Erro"))))
      .catch(() => setErro("Falha de conexão."));
  };
  useEffect(() => { carregar(); setAberto(null); }, [comp]);

  const salvarSaldo = async (v) => {
    setSalvando(true);
    try {
      const r = await fetch("/api/fin/dre", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: user.id, competencia: comp, saldoInicial: v }),
      });
      const j = await r.json();
      if (r.ok) setD(j); else setErro(j.error || "Erro ao salvar.");
    } catch { setErro("Falha de conexão."); }
    setSalvando(false);
  };

  const mudarGrupo = async (contaId, grupo) => {
    setSalvando(true);
    try {
      const r = await fetch("/api/fin/dre", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: user.id, competencia: comp, mapa: [{ contaId, grupo }] }),
      });
      const j = await r.json();
      if (r.ok) setD(j); else setErro(j.error || "Erro ao salvar.");
    } catch { setErro("Falha de conexão."); }
    setSalvando(false);
  };

  const o = d?.operacao;
  const tg = (k) => (aberto === k ? null : k);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <SeletorMes comp={comp} setComp={setComp} />
        <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
          {[["dre", "DRE gerencial"], ["concentracao", "Concentração"], ["depara", "De–para das contas"]].map(([k, t]) => (
            <button key={k} onClick={() => setVista(k)} className="px-3 py-1.5 text-sm"
              style={{ background: vista === k ? "#E9EDF3" : C.panel, color: vista === k ? "#001E41" : C.sub }}>{t}</button>
          ))}
        </div>
        {salvando && <Loader2 size={15} className="animate-spin" style={{ color: C.accent }} />}
      </div>

      {erro && <div className="rounded-lg px-4 py-3 mb-4 text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!d && !erro && <div style={{ color: C.sub }}>Carregando…</div>}

      {d && vista === "concentracao" && <DreMes user={user} comp={comp} setComp={setComp} abrirConta={abrirConta} semSeletor />}

      {d && vista === "depara" && (
        <div className="rounded-xl overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="px-4 py-3 flex flex-wrap items-center gap-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            <div className="text-sm flex-1" style={{ color: C.sub, minWidth: 280 }}>
              O de–para já vem igual ao do sistema antigo, conta por conta. Mude aqui o que quiser — vale para todos os meses.
            </div>
            {(() => {
              const conf = (d.contas || []).filter((c) => c.conferir);
              return conf.length ? (
                <span className="text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5" style={{ background: C.yellowSoft, color: C.yellow }}>
                  <AlertTriangle size={13} /> {conf.length} conta(s) fora do de–para oficial — confira o grupo
                </span>
              ) : (
                <span className="text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5" style={{ background: C.greenSoft, color: C.green }}>
                  <CheckCircle2 size={13} /> Todas as contas estão no de–para oficial
                </span>
              );
            })()}
          </div>
          <div className="overflow-auto" style={{ maxHeight: 620 }}>
            <table className="w-full text-sm">
              <thead className="sticky top-0" style={{ background: C.panel2 }}>
                <tr style={{ color: C.sub }}>
                  <th className="text-left px-4 py-2 font-semibold" style={{ width: 110 }}>Código</th>
                  <th className="text-left px-2 py-2 font-semibold">Conta-caixa</th>
                  <th className="text-left px-2 py-2 font-semibold" style={{ width: 280 }}>Grupo da DRE</th>
                </tr>
              </thead>
              <tbody>
                {(d.contas || []).map((c) => (
                  <tr key={c.id} style={{ borderTop: `1px solid ${C.line}`, opacity: c.ativo ? 1 : 0.55, background: c.conferir ? C.yellowSoft : "transparent" }}>
                    <td className="px-4 py-1.5 font-mono text-xs" style={{ color: C.sub }}>{c.codigo}</td>
                    <td className="px-2 py-1.5">
                      {c.nome}
                      {!c.ativo && <span className="text-[10px] ml-2" style={{ color: C.sub }}>inativa</span>}
                      {c.conferir && <span className="text-[10px] ml-2 font-semibold" style={{ color: C.yellow }}>conta nova · confira o grupo</span>}
                      {c.manual && <span className="text-[10px] ml-2" style={{ color: C.accent }}>ajustada à mão</span>}
                    </td>
                    <td className="px-2 py-1.5">
                      <select value={c.grupo} onChange={(e) => mudarGrupo(c.id, e.target.value)}
                        className="w-full rounded px-2 py-1 text-sm outline-none"
                        style={{ border: `1px solid ${c.manual ? C.accent : C.line}`, background: "#fff", color: C.text }}>
                        {(d.grupos?.todos || []).map((g) => <option key={g.k} value={g.k}>{g.n}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {d && vista === "dre" && o && (
        <>
          {!!d.semConta && (
            <div className="rounded-lg px-4 py-3 mb-4 text-sm flex items-center gap-2" style={{ background: C.yellowSoft, color: C.yellow }}>
              <AlertTriangle size={15} />
              Ainda há {brl(d.semConta)} em lançamentos sem conta-caixa — eles ficam fora da DRE até serem identificados.
            </div>
          )}
          <div className="grid gap-3 mb-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
            <Kpi rotulo="Receita" valor={moeda(o.receita)} cor={C.blue} Ico={TrendingUp} sub={`${d.lancamentos} lançamentos no mês`} />
            <Kpi rotulo="Margem de contribuição" valor={moeda(o.margem)} cor={o.margem >= 0 ? C.green : C.red}
              sub={o.margemPct == null ? "" : `${(o.margemPct * 100).toFixed(1)}% da receita`} />
            <Kpi rotulo="EBITDA" valor={moeda(o.ebitda)} cor={o.ebitda >= 0 ? C.green : C.red}
              sub={o.ebitdaPct == null ? "" : `${(o.ebitdaPct * 100).toFixed(1)}% da receita`} />
            <Kpi rotulo="Lucro líquido" valor={moeda(o.lucro)} cor={o.lucro >= 0 ? C.green : C.red}
              sub={o.lucroPct == null ? "" : `${(o.lucroPct * 100).toFixed(1)}% da receita`} />
            <Kpi rotulo="Saldo final do mês" valor={moeda(d.saldoFinal)} cor={d.saldoFinal >= 0 ? C.green : C.red}
              sub={Math.abs(d.aIdentificar || 0) >= 0.01 ? `inclui ${moeda(d.aIdentificar)} a identificar` : "depois dos recursos externos"} />
          </div>

          <div className="rounded-xl overflow-hidden mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="flex items-center justify-between px-4 py-3 flex-wrap gap-2">
              <div className="text-sm font-bold" style={{ color: C.navy }}>Resultado da operação · {nomeComp(comp)}</div>
              <div className="flex items-center gap-2 text-xs" style={{ color: C.sub }}>
                Saldo inicial do mês
                <ValorIn value={d.saldoInicial} onChange={salvarSaldo} negativo />
              </div>
            </div>
            {(d.grupos?.operacao || []).map((g, i) => {
              const vals = { RECEITA: o.receita, CMV: o.cmv, DESPESA_ADM: o.adm, IMPOSTOS_JUROS: o.impostos, INVESTIMENTO: o.investimento };
              const linhas = [
                <LinhaDre key={g.k} rotulo={g.n} valor={vals[g.k]} pct={o.receita ? vals[g.k] / o.receita : null} grupo={g.k}
                  detalhe={d.detalhes?.[g.k]} aberto={aberto === g.k} onToggle={() => setAberto(tg(g.k))} abrirConta={abrirConta} />,
              ];
              if (g.k === "CMV") linhas.push(
                <LinhaDre key="m" rotulo="03. Margem de contribuição" valor={o.margem} pct={o.receita ? o.margem / o.receita : null} forte tom="resultado" />);
              if (g.k === "DESPESA_ADM") linhas.push(
                <LinhaDre key="e" rotulo="05. EBITDA" valor={o.ebitda} pct={o.receita ? o.ebitda / o.receita : null} forte tom="resultado" />);
              if (g.k === "IMPOSTOS_JUROS") linhas.push(
                <LinhaDre key="l" rotulo="07. Lucro líquido" valor={o.lucro} pct={o.receita ? o.lucro / o.receita : null} forte tom="resultado" />);
              if (g.k === "INVESTIMENTO") linhas.push(
                <LinhaDre key="r" rotulo="09. Resultado da operação" valor={o.resultado} pct={o.receita ? o.resultado / o.receita : null} forte tom="resultado" />,
                <LinhaDre key="si" rotulo="10. Saldo inicial do mês" valor={d.saldoInicial} pct={null} />,
                <LinhaDre key="so" rotulo="11. Saldo da operação" valor={o.saldoOperacao} pct={null} forte tom="resultado" />);
              return linhas;
            })}
          </div>

          <div className="rounded-xl overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="px-4 py-3">
              <div className="text-sm font-bold" style={{ color: C.navy }}>Recursos externos</div>
              <div className="text-xs mt-0.5" style={{ color: C.sub }}>
                Empréstimo, factoring, capital social, mútuo e NORT (loja) não são resultado: entram no caixa e saem depois. Ficam fora da DRE e só afetam o saldo final.
              </div>
            </div>
            <div className="flex items-center gap-3 px-4 py-2 text-[11px] font-semibold uppercase" style={{ background: C.panel2, color: C.sub }}>
              <span className="flex-1">Fonte</span>
              <span style={{ width: 140, textAlign: "right" }}>Entrada</span>
              <span style={{ width: 140, textAlign: "right" }}>Pagamento</span>
              <span style={{ width: 140, textAlign: "right" }}>Líquido</span>
            </div>
            {(d.externos || []).map((e) => (
              <div key={e.k} className="flex items-center gap-3 px-4 py-2 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
                <span className="flex-1">{e.n}</span>
                <span style={{ width: 140, textAlign: "right", color: e.entrada ? C.blue : C.sub }}>{brl(e.entrada)}</span>
                <span style={{ width: 140, textAlign: "right", color: e.pagamento ? C.red : C.sub }}>{brl(e.pagamento)}</span>
                <span className="font-semibold" style={{ width: 140, textAlign: "right", color: corValor(e.entrada - e.pagamento) }}>{brl(e.entrada - e.pagamento)}</span>
              </div>
            ))}
            <div className="flex items-center gap-3 px-4 py-2.5 text-sm font-bold" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
              <span className="flex-1">Resultado dos recursos externos</span>
              <span style={{ width: 140, textAlign: "right" }}>{brl(d.entradaExterna)}</span>
              <span style={{ width: 140, textAlign: "right" }}>{brl(d.pagamentoExterno)}</span>
              <span style={{ width: 140, textAlign: "right", color: corValor(d.resultadoExterno) }}>{brl(d.resultadoExterno)}</span>
            </div>
            {/* v306 — o que ainda não tem conta entra aqui; ao identificar, só muda de linha (o saldo final não muda) */}
            {Math.abs(d.aIdentificar || 0) >= 0.01 && (
              <div className="flex items-center gap-3 px-4 py-2.5 text-sm font-semibold" style={{ borderTop: `1px solid ${C.line}`, color: C.accent }}>
                <span className="flex-1">A identificar <span className="font-normal text-xs" style={{ color: C.sub }}>(lançamentos ainda sem conta — ao identificar, mudam de linha)</span></span>
                <span style={{ width: 140, textAlign: "right" }}>{brl(d.aIdentificar)}</span>
              </div>
            )}
            {Math.abs(d.foraSemConc || 0) >= 0.01 && (
              <div className="flex items-center gap-3 px-4 py-2.5 text-sm font-semibold" style={{ borderTop: `1px solid ${C.line}`, color: C.sub }}>
                <span className="flex-1">Fora da DRE <span className="font-normal text-xs">(transferências entre contas)</span></span>
                <span style={{ width: 140, textAlign: "right" }}>{brl(d.foraSemConc)}</span>
              </div>
            )}
            <div className="flex items-center gap-3 px-4 py-3" style={{ background: C.navy, color: "#fff" }}>
              <span className="flex-1 font-bold text-sm">Saldo final do mês</span>
              <span className="font-bold" style={{ fontSize: 16 }}>{moeda(d.saldoFinal)}</span>
            </div>
          </div>

          {!!d.fora && (
            <div className="text-xs mt-3" style={{ color: C.sub }}>
              Fora da DRE (transferências e conciliação): {brl(d.fora)} — por definição fecha em zero quando tudo está conciliado.
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------- PAINEL DE PREVISÃO (v310) ----------------
   O painel da competência C é a previsão do MÊS SEGUINTE. Posição automática ao vivo das contas;
   prioridade (pagar) e quitação provável (receber) escolhidas nas listas de atrasados; cenários calculados;
   salvar guarda o painel datado; o painel seguinte compara previsto × realizado. */
const compAnt = (c) => { const d = new Date(Date.UTC(Number(c.slice(0, 4)), Number(c.slice(5, 7)) - 2, 1)); return d.toISOString().slice(0, 7); };
const nomeMesAno = (c) => (c ? `${MESES[Number(c.slice(5, 7)) - 1]}/${c.slice(0, 4)}` : "");

function CardAuto({ rotulo, valor, cor, sub, onClick, Ico = Link2, compacto = false }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={`text-left rounded-lg px-3 ${compacto ? "py-1" : "py-2.5"} w-full ${onClick ? "transition-shadow hover:shadow-md" : ""}`} style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: C.sub }}>
        <Ico size={11} /> <span className="truncate">{rotulo}</span>{onClick && <Search size={10} className="ml-auto shrink-0" style={{ color: C.accent }} />}
      </div>
      <div className="font-bold mt-0.5 whitespace-nowrap tabular-nums" style={{ color: cor || C.text, fontSize: compacto ? "clamp(12px, 0.95vw, 15px)" : "clamp(13px, 1.05vw, 16px)" }}>{moeda(valor)}</div>
      {sub && <div className="text-[10px]" style={{ color: C.sub }}>{sub}</div>}
    </Tag>
  );
}
// v356 — linha com valor clicável (abre a lista que compõe o valor)
function LinhaClique({ titulo, sub, valor, cor, onClick }) {
  return (
    <button onClick={onClick} className="w-full flex items-center justify-between gap-2 py-2 text-left rounded hover:bg-gray-50" style={{ borderBottom: `1px solid ${C.line}` }}>
      <div><div className="text-xs font-semibold" style={{ color: C.text }}>{titulo}</div>{sub && <div className="text-[11px]" style={{ color: C.sub }}>{sub}</div>}</div>
      <div className="font-bold tabular-nums whitespace-nowrap flex items-center gap-1.5" style={{ color: cor || C.navy }}>{brl(valor)}<Search size={13} style={{ color: C.accent }} /></div>
    </button>
  );
}
function LinhaVal({ rotulo, valor, cor, forte, sub }) {
  return (
    <div className="flex items-center justify-between py-2" style={{ borderTop: `1px solid ${C.line}`, fontSize: 13 }}>   {/* v1514 — mesmo tamanho em rótulo e valor; detalhe embaixo */}
      <span className="min-w-0" style={{ color: C.text }}>{String(rotulo).trim()}{sub && <span className="block" style={{ fontSize: 11, color: C.sub }}>{sub}</span>}</span>
      <span className={`${forte ? "font-bold" : "font-semibold"} whitespace-nowrap tabular-nums pl-3`} style={{ color: cor || C.text, fontSize: 13 }}>{moeda(valor)}</span>
    </div>
  );
}
// lista de títulos com seleção opcional
function ListaTitulos({ itens, sel, onToggle, onTodos, vazio = "Nada aqui.", compacto = false }) {
  if (!itens?.length) return <div className="text-sm py-2" style={{ color: C.sub }}>{vazio}</div>;
  const py = compacto ? "py-1" : "py-1.5";
  const todos = !!onTodos && itens.every((t) => sel?.has(t.id));
  return (
    <table className={`w-full ${compacto ? "text-[11px] leading-tight" : "text-xs"}`}>
      <thead><tr style={{ color: C.sub }}>
        {onToggle && <th className="py-1 pr-2 text-left">{onTodos && <input type="checkbox" checked={todos} title={todos ? "Desmarcar todos" : "Marcar todos"}
          onChange={() => onTodos(itens.map((t) => t.id), !todos)} className="cursor-pointer" />}</th>}
        {["Vencimento", "Título", "Parceiro", "Valor"].map((h, i) => <th key={i} className={`py-1 font-semibold ${h === "Valor" ? "text-right" : "text-left"}`}>{h}</th>)}
      </tr></thead>
      <tbody>{itens.map((t) => (
        <tr key={t.id} style={{ borderTop: `1px solid ${C.line}`, background: sel?.has(t.id) ? C.accentSoft : undefined, cursor: onToggle ? "pointer" : "default" }} onClick={() => onToggle?.(t.id)}>
          {onToggle && <td className={`${py} pr-2`}><input type="checkbox" readOnly checked={!!sel?.has(t.id)} /></td>}
          <td className={`${py} whitespace-nowrap`}>{dBR(t.vencimento)}</td>
          <td className={py}>{t.titulo}{t.numeroDoc ? <span style={{ color: C.sub }}> · {t.numeroDoc}</span> : null}</td>
          <td className={py} style={{ color: C.sub }}>{t.parceiro}</td>
          <td className={`${py} text-right font-semibold tabular-nums`}>{brl(t.valor)}{t.pagoParcial ? <div className="font-normal text-[10px]" style={{ color: C.green }}>saldo · pago {brl(t.pagoParcial)}</div> : null}</td>
        </tr>))}</tbody>
    </table>
  );
}
// detalhe de um card do receber: real, virtual (antecipados não liquidados) e atrasados por modalidade
// v342 — pedidos que compõem entregas/recebimentos programados e total em andamento
function PedidosPainelModal({ titulo, k, lista, mes, onClose }) {
  const [gerando, setGerando] = useState(false);
  const itens = (k === "entregasMes" ? lista.filter((p) => p.ent) : k === "recebimentosMes" ? lista.filter((p) => p.rec) : lista)
    .slice().sort((a, b) => String(a.entrega || "9").localeCompare(String(b.entrega || "9")) || String(a.numero).localeCompare(String(b.numero)));
  const valor = (p) => (k === "recebimentosMes" ? p.noMes : p.saldo);
  const parcs = (p) => (k === "recebimentosMes" ? p.parcelas.filter((x) => String(x.data).slice(0, 7) === mes) : p.parcelas);
  const tot = itens.reduce((a, p) => a + valor(p), 0), pecas = itens.reduce((a, p) => a + (p.pecas || 0), 0);
  if (!lista.length) return (
    <Modal titulo={titulo} icone={Search} onClose={onClose} largura={520}>
      <div className="text-sm" style={{ color: C.sub }}>A lista dos pedidos é montada pelo botão <b>Atualizar</b> do painel. Clique em Atualizar e abra de novo.</div>
    </Modal>
  );
  // v345 — baixar a lista em Excel (mesmas colunas; uma linha por parcela de pagamento)
  const baixar = async () => {
    setGerando(true);
    try {
      const XLSX = await import("xlsx");
      const dt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`) : null);
      const linhas = [];
      for (const p of itens) {
        const ps = parcs(p);
        const base = { Pedido: p.numero, Cliente: p.cliente, "Peças": p.pecas || 0, "Entrega prevista": dt(p.entrega), "Origem da data": p.origem || "", Atrasado: p.atrasado ? "SIM" : "", "Concluído no PCP": p.pronto ? "SIM" : "" };
        if (!ps.length) linhas.push({ ...base, "Pagamento previsto": null, "Valor da parcela": null, "Valor do pedido": valor(p) });
        else ps.forEach((x, i) => linhas.push({ ...base, "Pagamento previsto": dt(x.data), "Valor da parcela": x.valor, Tipo: x.tipo === "ENTRADA" ? "ENTRADA" : "PARCELA", "Valor do pedido": i === 0 ? valor(p) : null }));
      }
      const ws = XLSX.utils.json_to_sheet(linhas, { header: ["Pedido", "Cliente", "Peças", "Entrega prevista", "Origem da data", "Atrasado", "Concluído no PCP", "Pagamento previsto", "Tipo", "Valor da parcela", "Valor do pedido"], cellDates: true, dateNF: "dd/mm/yyyy" });
      ws["!cols"] = [{ wch: 12 }, { wch: 42 }, { wch: 8 }, { wch: 14 }, { wch: 9 }, { wch: 9 }, { wch: 10 }, { wch: 16 }, { wch: 10 }, { wch: 15 }, { wch: 15 }];
      const rg = XLSX.utils.decode_range(ws["!ref"]);
      for (let r = 1; r <= rg.e.r; r++) for (const c of [9, 10]) { const cel = ws[XLSX.utils.encode_cell({ r, c })]; if (cel && typeof cel.v === "number") cel.z = "#,##0.00"; }
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Pedidos");
      const nome = `${titulo.replace(/[()\/]/g, "").replace(/\s+/g, "_").toLowerCase()}.xlsx`;
      XLSX.writeFile(wb, nome);
    } catch (e) { alerta(`Erro ao gerar o Excel: ${e.message}`); }
    setGerando(false);
  };
  return (
    <Modal titulo={titulo} icone={Search} onClose={onClose} largura={980}>
      <div className="flex justify-end mb-2">
        <button onClick={baixar} disabled={gerando} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60" style={{ background: "#E7F6EE", color: "#12A150", border: "1px solid #12A15055" }}>
          {gerando ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />} Baixar Excel
        </button>
      </div>
      <div className="text-xs mb-2" style={{ color: C.sub }}>{itens.length} pedido(s) · {pecas.toLocaleString("pt-BR")} peça(s) · <b style={{ color: C.navy }}>{brl(tot)}</b>{k === "recebimentosMes" ? " (parcelas do mês)" : " (saldo a faturar)"}</div>
      <div className="overflow-auto rounded-lg" style={{ maxHeight: "62vh", border: `1px solid ${C.line}` }}>
        <table className="w-full text-xs">
          <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
            {["Pedido", "Cliente", "Peças", "Entrega prevista", "Pagamento previsto", "Valor"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${h === "Valor" || h === "Peças" ? "text-right" : "text-left"}`}>{h}</th>)}
          </tr></thead>
          <tbody>{itens.map((p) => (
            <tr key={p.id} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="px-2 py-1.5 font-semibold whitespace-nowrap">{p.numero}</td>
              <td className="px-2 py-1.5">{p.cliente}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{(p.pecas || 0).toLocaleString("pt-BR")}</td>
              <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: p.atrasado ? C.red : undefined }}>{p.entrega ? dBR(p.entrega) : "—"}{p.origem && <span className="ml-1 px-1 rounded text-[9px] font-bold" style={{ background: p.origem === "PCP" ? C.blueSoft : C.panel2, color: p.origem === "PCP" ? C.blue : C.sub }}>{p.origem}</span>}{p.atrasado ? " · atrasado" : p.pronto ? <span style={{ color: C.green }}> · concluído no PCP</span> : ""}</td>
              <td className="px-2 py-1.5">{parcs(p).length ? parcs(p).map((x, i) => <div key={i} className="whitespace-nowrap">{dBR(x.data)} · {brl(x.valor)}{x.tipo === "ENTRADA" ? " (entrada)" : ""}</div>) : "—"}</td>
              <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{brl(valor(p))}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Modal>
  );
}

function DetalheReceber({ titulo, b, onClose }) {
  return (
    <Modal titulo={titulo} icone={Search} onClose={onClose} largura={520}>
      <LinhaVal rotulo="Real" sub={`${b.qtd} título(s) em aberto, sem antecipados`} valor={b.real} cor={C.blue} forte />
      <LinhaVal rotulo="Virtual" sub={`real + ${b.qtdAntecipados} antecipado(s) ainda não liquidado(s)`} valor={b.virtual} cor={C.blue} />
      <LinhaVal rotulo="Antecipados não liquidados" sub="já incluídos no virtual" valor={b.antecipados} cor={C.sub} />
      <div className="font-bold uppercase mt-4 mb-1" style={{ color: C.navy, fontSize: 11 }}>Atrasados por modalidade</div>
      <LinhaVal rotulo="Em cobrança" sub={`${b.qtdCobranca} título(s)`} valor={b.cobranca} cor={b.cobranca ? C.yellow : C.sub} />
      <LinhaVal rotulo="Em execução" sub={`${b.qtdExecucao} título(s)`} valor={b.execucao} cor={b.execucao ? C.red : C.sub} />
    </Modal>
  );
}

function PainelPrevisao({ user, comp, setComp }) {
  const [p, setP] = useState(null);
  const [erro, setErro] = useState("");
  const [rasc, setRasc] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [ok, setOk] = useState("");
  const [modal, setModal] = useState(null);   // { tipo, ... }
  // v350 — telas largas: o painel inteiro cabe na tela (sem rolar a página); cada card da 1ª linha rola por dentro
  const telaRef = useRef(null);
  const [alturaTela, setAlturaTela] = useState(null);
  useLayoutEffect(() => {
    const medir = () => {
      const el = telaRef.current;
      if (!el || window.innerWidth < 1536) { setAlturaTela(null); return; }
      const topo = el.getBoundingClientRect().top + window.scrollY;
      setAlturaTela(Math.round(Math.max(560, window.innerHeight - topo - 16)));
    };
    medir(); window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  });
  const carregar = () => fetch(`/api/fin/painel?u=${user.id}&competencia=${comp}`)
    .then((r) => r.json().then((j) => (r.ok ? setP(j) : setErro(j.error || "Erro")))).catch(() => setErro("Falha de conexão."));
  useEffect(() => { setP(null); setErro(""); setRasc({}); setOk(""); setModal(null); carregar(); }, [comp]);

  const val = (k) => (k in rasc ? rasc[k] : p?.manual?.[k] ?? null);
  const set = (k) => (v) => { setRasc((r) => ({ ...r, [k]: v })); setOk(""); };
  const sujo = Object.keys(rasc).length > 0;

  const bancos = useMemo(() => (rasc.bancos !== undefined ? rasc.bancos : p?.bancos || []), [rasc.bancos, p]);
  const setBanco = (i, k, v) => setRasc((r) => ({ ...r, bancos: (r.bancos !== undefined ? r.bancos : p?.bancos || []).map((b, j) => (j === i ? { ...b, [k]: v } : b)) }));
  const addBanco = () => setRasc((r) => ({ ...r, bancos: [...(r.bancos !== undefined ? r.bancos : p?.bancos || []), { nome: "", saldo: 0, limite: 0, tomado: null }] }));
  const delBanco = (i) => setRasc((r) => ({ ...r, bancos: (r.bancos !== undefined ? r.bancos : p?.bancos || []).filter((_, j) => j !== i) }));

  // seleções (prioridade a pagar e quitação provável a receber)
  const selPrior = useMemo(() => new Set(val("prioridade") || []), [rasc.prioridade, p]);
  const selQuit = useMemo(() => new Set(val("quitacaoProvavel") || []), [rasc.quitacaoProvavel, p]);
  const alternar = (k, atual) => (id) => { const s = new Set(atual); s.has(id) ? s.delete(id) : s.add(id); set(k)([...s]); };
  const marcarTodos = (k, atual) => (ids, on) => { const s = new Set(atual); ids.forEach((id) => (on ? s.add(id) : s.delete(id))); set(k)([...s]); };   // v314

  const salvar = async (retrato) => {
    setSalvando(true); setErro("");
    try {
      const r = await fetch("/api/fin/painel", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: user.id, competencia: comp, dados: rasc, retrato }) });
      const j = await r.json();
      if (r.ok) { setP(j); setRasc({}); setOk(retrato ? "Painel salvo e guardado com a data." : "Alterações gravadas."); }
      else setErro(j.error || "Erro ao salvar.");
    } catch { setErro("Falha de conexão."); }
    setSalvando(false);
  };

  // v1516 — o que é digitado (saldos e limites dos bancos, antecipação disponível, prioridades…) grava sozinho em 1 s:
  //   continua salvo ao recarregar a página até ser alterado de novo
  useEffect(() => {
    if (!Object.keys(rasc).length || !comp) return;
    const t = setTimeout(async () => {
      const enviado = rasc;
      try {
        const r = await fetch("/api/fin/painel", { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ usuarioId: user.id, competencia: comp, dados: enviado, retrato: false }) });
        const j = await r.json();
        if (!r.ok) { setErro(j.error || "Não gravou."); return; }
        setP(j);
        setRasc((cur) => { const n = { ...cur }; for (const k of Object.keys(enviado)) if (cur[k] === enviado[k]) delete n[k]; return n; });
        setOk("Gravado.");
      } catch { setErro("Falha de conexão ao gravar."); }
    }, 1000);
    return () => clearTimeout(t);
  }, [rasc]);

  // v337 — Atualizar: contas ao vivo + pedidos do PCP/KM (mantém o que foi digitado nos demais campos)
  const [atualizando, setAtualizando] = useState(false);
  const atualizar = async () => {
    setAtualizando(true); setErro(""); setOk("");
    try {
      const r = await fetch("/api/fin/painel", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: user.id, competencia: comp, acao: "atualizar" }) });
      const j = await r.json();
      if (r.ok) {
        setP(j);
        setRasc((x) => { const y = { ...x }; delete y.pedidosEntregar; delete y.recebimentoMes; delete y.pedidosAndamento; return y; });
        setOk(`Atualizado com as contas e os pedidos de agora${j.avisos?.length ? ` · ${j.avisos.join(" · ")}` : ""}.`);
      } else setErro(j.error || "Erro ao atualizar.");
    } catch { setErro("Falha de conexão."); }
    setAtualizando(false);
  };

  // tudo recalculado na tela com o que está sendo digitado (o servidor faz a mesma conta ao salvar)
  const calc = useMemo(() => {
    if (!p) return null;
    const l = bancos.map((b) => {
      const saldo = Number(b.saldo) || 0, limite = Number(b.limite) || 0;
      const tomado = Math.max(0, -saldo);   // v355 — saldo negativo = cheque em uso
      return { saldo, limite, tomado, disponivel: Math.max(0, saldo) + Math.max(0, limite - tomado) };
    });
    const s = (f) => l.reduce((a, b) => a + b[f], 0);
    const caixa = { saldoGeral: s("saldo"), saldoPositivo: l.reduce((a, b) => a + Math.max(0, b.saldo), 0), limiteTotal: s("limite"), limiteTomado: s("tomado"), disponivelTotal: s("disponivel") };
    const prior = (p.listas.pagarAtrasadas || []).filter((t) => selPrior.has(t.id));
    const quit = (p.listas.receberAtrasados || []).filter((t) => selQuit.has(t.id));
    const iniM = `${p.mesPrevisto}-01`;   // v338 — o que vence no mês previsto já está em "a pagar/receber no mês"
    const tP = prior.reduce((a, t) => a + t.valor, 0), tQ = quit.reduce((a, t) => a + t.valor, 0);   // v340 — soma da lista
    const xP = prior.filter((t) => t.vencimento < iniM).reduce((a, t) => a + t.valor, 0), xQ = quit.filter((t) => t.vencimento < iniM).reduce((a, t) => a + t.valor, 0);
    const n = (k) => Number(val(k)) || 0;
    const R = p.pos.receber, P = p.pos.pagar;
    // v371 — cenário geral = a receber geral + execução + em andamento − antecipação − a pagar geral − contas atrasadas (sem duplicar: o a pagar geral só tem o que vence de hoje em diante)
    const V0 = P.virtual || { real: 0, previsoesProx: 0, quitacao: { total: 0 } };
    const pagarGeral = V0.real + (V0.quitacao?.total || 0);   // v377 — previsões saíram (1 mês de operação digitado no LB)
    const geral = R.geral.real + R.atrasado.execucao + n("pedidosAndamento") - pagarGeral - P.atrasadas;   // v383 — antecipação não muda o geral/LB
    // v357 — antecipação preenchida entra no a receber do mês (e sai do a receber geral)
    const entradas = R.mes.real + xQ + n("recebimentoMes") + n("antecipacaoDisp"), saidas = P.mes + xP;
    const mes = caixa.saldoPositivo + entradas - saidas;
    // v371 — LB = geral + venda de patrimônio − passivo trabalhista − CMV em andamento − impostos (9,1% do total em andamento)
    const impostosAnd = (Number(p.manual?.andamento?.valor) || 0) * 0.091;
    // v380 — custo para entrega: digitado ou, vazio, custo da operação da Matriz (sem dívidas) × meses para entregar
    const custoEntregaAuto = Number(P.virtual?.producao?.custoEntrega) || 0;
    const custoEntrega = val("lbMesOperacao") != null && val("lbMesOperacao") !== "" ? n("lbMesOperacao") : custoEntregaAuto;
    const lb = geral + n("lbVendaPatrimonio") - n("passivoTributario") - n("cmvAndamento") - custoEntrega - impostosAnd;
    return { caixa, prior, quit, tP, tQ, xP, xQ, entradas, saidas, pagarGeral, impostosAnd, custoEntrega, custoEntregaAuto, cen: { geral, mes, lb, cobrindo: mes - caixa.limiteTomado, semCobrir: mes,
      antecipandoCobrindo: mes - caixa.limiteTomado, antecipandoSemCobrir: mes } };
  }, [p, bancos, selPrior, selQuit, rasc]);

  const abrirSalvo = async (idx, c = comp) => {
    const r = await fetch(`/api/fin/painel?u=${user.id}&competencia=${c}&acao=salvo&idx=${idx}`); const j = await r.json();
    if (r.ok) setModal({ tipo: "salvo", s: j }); else alerta(j.error || "Erro");
  };
  const excluirSalvo = async (s) => {
    if (!(await confirmar(`Excluir o painel salvo em ${dataHora(s.em)}?`))) return;
    const r = await fetch(`/api/fin/painel?u=${user.id}&competencia=${comp}&idx=${s.i}&em=${encodeURIComponent(s.em)}`, { method: "DELETE" }); const j = await r.json();
    if (r.ok) { setP(j); setOk("Painel salvo excluído."); } else alerta(j.error || "Erro");
  };
  const abrirComparacao = async () => {
    const r = await fetch(`/api/fin/painel?u=${user.id}&competencia=${comp}&acao=comparar`); const j = await r.json();
    if (r.ok) setModal({ tipo: "comparar", c: j }); else alerta(j.error || "Erro");
  };

  const caixaBloco = "rounded-xl p-4";
  const caixaSt = { background: C.panel, border: `1px solid ${C.line}` };
  const R = p?.pos?.receber, P = p?.pos?.pagar;
  const Cn = calc?.cen;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <SeletorMes comp={comp} setComp={setComp} />
        {p && <div className="text-sm font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5" style={{ background: C.blueSoft, color: C.blue }}>Previsão de {nomeMesAno(p.mesPrevisto)}</div>}
        <div className="flex-1" />
        {/* v385 — painéis salvos ficam só ao lado de Informações relevantes; previsto × realizado na guia da Análise financeira */}
        {ok && <span className="text-xs font-semibold" style={{ color: C.green }}>{ok}</span>}
        <button disabled={atualizando || salvando} onClick={atualizar} title="Puxa os valores mais recentes: contas a pagar e a receber e pedidos do PCP"
          className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.blue}`, color: C.blue, background: C.panel, opacity: atualizando ? 0.6 : 1 }}>
          <RefreshCw size={15} className={atualizando ? "animate-spin" : ""} /> {atualizando ? "Atualizando…" : "Atualizar"}
        </button>
        <button disabled={salvando} onClick={() => salvar(true)} title="Grava e guarda este painel com a data de hoje"
          className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent, opacity: salvando ? 0.45 : 1 }}>
          {salvando ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Salvar painel
        </button>
      </div>

      {erro && <div className="rounded-lg px-4 py-3 mb-4 text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!p && !erro && <div style={{ color: C.sub }}>Carregando…</div>}

      {p && calc && (
        /* v349/v350 — tela inteira sem rolar (telas largas): 1ª linha ocupa a altura que sobra e cada card rola por dentro;
           2ª linha: cenários, informações relevantes e painéis salvos */
        <div ref={telaRef} className="flex flex-col gap-4" style={alturaTela ? { height: alturaTela } : undefined}>
        {/* v354 — 1ª linha ocupa toda a altura que sobra; 2ª linha só o necessário (compacta) */}
        <div className="grid gap-4 grid-cols-1 md:grid-cols-2 2xl:grid-cols-4" style={alturaTela ? { flex: "1 1 0", minHeight: 0, gridAutoRows: "100%" } : undefined}>
          {/* posição automática — v357: MÊS (a receber, a pagar, cenários) ao lado do GERAL (a receber, a pagar, atrasadas, a receber atrasado) */}
          <div className={`${caixaBloco} overflow-auto min-h-0 2xl:col-span-2`} style={caixaSt}>
            <div className="text-sm font-bold mb-2" style={{ color: C.navy }}>Posição automática · {nomeMesAno(p.mesPrevisto)}</div>
            {(() => {
              const antec = Number(val("antecipacaoDisp")) || 0, entreg = Number(val("recebimentoMes")) || 0;
              const V = P.virtual, vt = V ? calc.pagarGeral : null;   // v371 — sem CMV e passivo (estão no cenário LB)
              const cab = (t) => <div className="text-[11px] font-bold uppercase" style={{ color: C.navy }}>{t}</div>;
              // v359 — linhas pareadas (mês | geral) para os cards ficarem alinhados lado a lado
              const mesL = [
                <CardAuto compacto rotulo="A receber no mês" valor={calc.entradas} cor={C.blue}
                  sub={[`no mês ${brl(R.mes.real)}`, calc.xQ ? `quitação provável ${brl(calc.xQ)}` : null, entreg ? `pedidos em andamento (previsto) ${brl(entreg)}` : null, antec ? `antecipação ${brl(antec)}` : null].filter(Boolean).join(" + ")}
                  onClick={() => setModal({ tipo: "receber", titulo: `A receber em ${nomeMesAno(p.mesPrevisto)}`, b: R.mes })} />,
                <CardAuto compacto rotulo="A pagar no mês" valor={calc.saidas} cor={C.red}
                  sub={[`no mês ${brl(P.mes)}${P.mesPrevisoes ? ` (inclui ${brl(P.mesPrevisoes)} em previsões)` : ""}`, calc.xP ? `prioridade ${brl(calc.xP)}` : null].filter(Boolean).join(" + ")} />,
                <div title={`saldos positivos ${brl(calc.caixa.saldoPositivo)} + a receber no mês ${brl(calc.entradas)} − a pagar no mês ${brl(calc.saidas)}`}>
                  <CardAuto compacto rotulo="Cenário sem cobrir os limites" valor={Cn.semCobrir} cor={Cn.semCobrir >= 0 ? C.green : C.red} sub="saldos positivos + a receber − a pagar" Ico={TrendingUp} /></div>,
                <div title={`sem cobrir ${brl(Cn.semCobrir)} − limites em uso ${brl(calc.caixa.limiteTomado)}`}>
                  <CardAuto compacto rotulo="Cenário cobrindo os limites" valor={Cn.cobrindo} cor={Cn.cobrindo >= 0 ? C.green : C.red} sub={`− limites em uso ${brl(calc.caixa.limiteTomado)}`} Ico={TrendingUp} /></div>,
              ];
              const geralL = [
                <CardAuto compacto rotulo="A receber geral" valor={R.geral.real + R.atrasado.execucao} cor={C.blue}   /* v379 — tudo: atrasado (cobrança + execução) + a vencer no mês + depois */
                  sub={`atrasado ${brl(R.atrasado.cobranca + R.atrasado.execucao)} + a vencer no mês ${brl(R.mes.real - R.mes.cobranca)} + depois ${brl(R.foraMes.real)}`}
                  onClick={() => setModal({ tipo: "receber", titulo: "A receber · posição geral", b: R.geral })} />,
                V ? <CardAuto compacto rotulo="A pagar geral" valor={vt} cor={C.red} onClick={() => setModal({ tipo: "pagarVirtual" })}
                  sub={[`a vencer ${brl(V.real)}`, V.quitacao.total ? `dívidas ${brl(V.quitacao.total)}` : null].filter(Boolean).join(" + ")} /> : <div />,
                <CardAuto compacto rotulo="Contas atrasadas" valor={P.atrasadas} cor={P.atrasadas ? C.red : C.green} sub={`${P.qtdAtrasadas} conta(s)`} onClick={() => setModal({ tipo: "pagarAtrasadas" })} />,
                <div title={`a receber geral ${brl(R.geral.real + R.atrasado.execucao)} (inclui execução) + em andamento ${brl(Number(val("pedidosAndamento")) || 0)} − a pagar geral ${brl(calc.pagarGeral)} − contas atrasadas ${brl(P.atrasadas)}`}>
                  <CardAuto compacto rotulo="Cenário geral" valor={Cn.geral} cor={Cn.geral >= 0 ? C.green : C.red} sub="a receber geral + em andamento − a pagar geral − atrasadas" Ico={TrendingUp} /></div>,
              ];
              return (
                <div className="grid gap-1.5 grid-cols-2">
                  {cab(`Mês · ${nomeMesAno(p.mesPrevisto)}`)}{cab("Geral")}
                  {mesL.map((m, i) => [<div key={`m${i}`} className="grid">{m}</div>, <div key={`g${i}`} className="grid">{geralL[i]}</div>])}
                  {/* v366 — cenário LB (liquidação de balanço): só o valor, como os outros; clicar abre os campos e o detalhe */}
                  <div className="col-span-2 grid">
                    <CardAuto compacto rotulo="Cenário LB · liquidação de balanço" valor={Cn.lb} cor={Cn.lb >= 0 ? C.green : C.red}
                      sub="cenário geral + patrimônio − passivo − CMV − custo para entrega − impostos" Ico={TrendingUp} onClick={() => setModal({ tipo: "lb" })} />
                  </div>
                </div>
              );
            })()}
            {/* v311 — bancos: só os resultados aqui; clicar abre a edição */}
            <div className="text-[11px] font-bold uppercase mt-3 mb-1 flex items-center justify-between" style={{ color: C.navy }}>
              <span>Caixa</span>
              <button onClick={() => setModal({ tipo: "bancos" })} className="flex items-center gap-1 text-xs font-semibold normal-case" style={{ color: "#001E41" }}><Pencil size={12} /> editar saldos e limites</button>
            </div>
            <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
              {[["Saldo geral", calc.caixa.saldoGeral, calc.caixa.saldoGeral >= 0 ? C.green : C.red], ["Limite total", calc.caixa.limiteTotal, C.sub],
                ["Limites em uso", calc.caixa.limiteTomado, calc.caixa.limiteTomado > calc.caixa.limiteTotal ? C.red : calc.caixa.limiteTomado ? C.yellow : C.sub], ["Disponível", calc.caixa.disponivelTotal, C.blue]].map(([t, v, c]) => (
                <CardAuto compacto key={t} rotulo={t} valor={v} cor={c} Ico={Building2} onClick={() => setModal({ tipo: "bancos" })} />
              ))}
            </div>
          </div>

          {/* v356 — contas atrasadas, prioridade, previsão e quitação provável num card só: só os valores; clicar abre a lista */}
          <div className={`${caixaBloco} overflow-auto min-h-0`} style={caixaSt}>
            <div className="text-sm font-bold" style={{ color: C.navy }}>Atrasados e prioridades</div>
            <div className="text-xs mb-2 mt-0.5" style={{ color: C.sub }}>Clique num valor para ver os lançamentos que o compõem.</div>
            <div className="text-[11px] font-bold uppercase mt-2 mb-0.5" style={{ color: C.navy }}>A pagar</div>
            {[["Contas atrasadas", `${P.qtdAtrasadas} conta(s) vencidas e em aberto, inclusive previsões`, P.atrasadas, P.atrasadas ? C.red : C.green, () => setModal({ tipo: "pagarAtrasadas" })],
              ["Prioridade do mês", `${calc.prior.length} conta(s) atrasadas escolhidas para pagar no mês`, calc.tP, C.red, () => setModal({ tipo: "listaPrior" })]].map(([t, sub, v, cor, abrir]) => (
              <LinhaClique key={t} titulo={t} sub={sub} valor={v} cor={cor} onClick={abrir} />
            ))}
            <div className="text-[11px] font-bold uppercase mt-4 mb-0.5" style={{ color: C.navy }}>A receber</div>
            <LinhaClique titulo="A receber atrasado" sub={`cobrança ${brl(R.atrasado.cobranca)} · execução ${brl(R.atrasado.execucao)}`} valor={R.atrasado.total} cor={R.atrasado.total ? C.yellow : C.green} onClick={() => setModal({ tipo: "listaRecAtrasados" })} />
            <LinhaClique titulo="Quitação provável" sub={`${calc.quit.length} título(s) atrasados que devem entrar no mês`} valor={calc.tQ} cor={C.blue} onClick={() => setModal({ tipo: "listaQuit" })} />
          </div>

          {/* previsões de entrega / recebimento */}
          <div className={`${caixaBloco} overflow-auto min-h-0`} style={caixaSt}>
            <div className="text-sm font-bold" style={{ color: C.navy }}>Previsões de entrega / recebimento</div>
            <div className="text-xs mb-2 mt-0.5" style={{ color: C.sub }}>Pedidos vêm do PCP pelo botão <b>Atualizar</b>{p.manual?.atualizadoAuto?.em ? <> (última: {dataHora(p.manual.atualizadoAuto.em)})</> : " (ainda não atualizado)"}; antecipação disponível é digitada.</div>
            {/* v341 — valor e quantidade de pedidos */}
            {[["entregasMes", `Entregas programadas (${nomeMesAno(p.mesPrevisto)})`, "pedido(s) com entrega no mês"],
              ["recebimentosMes", `Recebimentos programados (${nomeMesAno(p.mesPrevisto)})`, "pedido(s) com parcela no mês"],
              ["andamento", "Total em andamento", "pedido(s) em aberto"]].map(([k, t, u]) => {
              const d = p.manual?.[k];
              return (
                <div key={k} className="flex items-center justify-between py-1.5 rounded" style={{ borderBottom: `1px solid ${C.line}`, cursor: d ? "pointer" : "default" }}
                  onClick={() => d && setModal({ tipo: "pedidos", k, titulo: t })}
                  title={k === "andamento" && d?.aReceber != null ? `Ainda a receber destes pedidos (sem entradas já lançadas): ${brl(d.aReceber)} — é o valor que entra no cenário geral` : undefined}>
                  <div><div className="text-xs font-semibold" style={{ color: C.text }}>{t}</div>
                    <div className="text-[11px]" style={{ color: C.sub }}>{d ? `${d.qtd} ${u}` : "clique em Atualizar"}{k === "andamento" && d?.aReceber != null ? ` · a faturar (tela Pedidos em andamento) · a receber ainda não lançado ${brl(d.aReceber)}` : ""}{k === "recebimentosMes" && d?.lancadas != null ? ` · parcelas ainda não lançadas (+ ${brl(d.lancadas)} já nas contas = ${brl((d.valor || 0) + (d.lancadas || 0))} da tela Pedidos em andamento)` : ""}{k === "entregasMes" && d ? " · valor a faturar dos pedidos com entrega prevista no mês (sem portal)" : ""}</div></div>
                  <div className="font-bold tabular-nums flex items-center gap-1.5" style={{ color: C.navy }}>{d ? brl(d.valor) : "—"}{d && <Search size={13} style={{ color: C.accent }} />}</div>
                </div>
              );
            })}
            <label className="flex items-center justify-between py-1.5">
              <div><div className="text-xs font-semibold" style={{ color: C.text }}>Antecipação disponível</div>
                <div className="text-[11px]" style={{ color: C.sub }}>{p.antecipaveis ? `${p.antecipaveis.qtd} título(s) a vencer não antecipados · ${brl(p.antecipaveis.valor)}` : ""}</div></div>
              <ValorIn value={val("antecipacaoDisp")} onChange={set("antecipacaoDisp")} width={132} negativo />
            </label>
          </div>

        </div>
        <div className="grid gap-4 grid-cols-1 md:grid-cols-2 2xl:grid-cols-4" style={alturaTela ? { flex: "0 0 auto" } : undefined}>
          {/* informações relevantes */}
          <div className={`rounded-xl px-4 py-3 flex flex-col ${p.salvos?.length > 0 ? "md:col-span-1 2xl:col-span-3" : "md:col-span-2 2xl:col-span-4"}`} style={caixaSt}>
            <div className="text-sm font-bold mb-1.5" style={{ color: C.navy }}>Informações relevantes</div>
            <textarea value={val("infoRelevante") || ""} onChange={(e) => set("infoRelevante")(e.target.value)} rows={3}
              placeholder="Anotações do mês: negociações em andamento, acordos, o que explica os números…"
              className="w-full flex-1 rounded-lg px-3 py-2 text-sm outline-none" style={{ border: `1px solid ${C.line}`, background: "#fff", resize: "none", minHeight: 56 }} />
            {p.atualizadoPorNome && <div className="text-[11px] mt-1" style={{ color: C.sub }}>Última atualização: {p.atualizadoPorNome}{p.atualizadoEm ? ` · ${dataHora(p.atualizadoEm)}` : ""}{sujo ? " · alterações não salvas" : ""}</div>}
          </div>

          {/* painéis salvos */}
          {p.salvos?.length > 0 && (
            <div className="rounded-xl px-4 py-3 overflow-auto" style={{ ...caixaSt, maxHeight: alturaTela ? 170 : undefined }}>
              <div className="text-sm font-bold mb-2" style={{ color: C.navy }}>Painéis salvos</div>
              {[...p.salvos].map((s, i) => ({ ...s, i })).reverse().map((s) => (
                <div key={s.i} className="flex items-center gap-2" style={{ borderTop: `1px solid ${C.line}` }}>
                  <button onClick={() => abrirSalvo(s.i)} className="flex-1 flex items-center justify-between py-1.5 text-sm text-left">
                    <span><b>{dataHora(s.em)}</b><span style={{ color: C.sub }}>{s.por ? ` · ${s.por}` : ""}</span></span>
                    {s.cenarios && <span className="text-xs" style={{ color: C.sub }}>cenário do mês <b style={{ color: s.cenarios.mes >= 0 ? C.green : C.red }}>{brl(s.cenarios.mes)}</b></span>}
                  </button>
                  <button onClick={() => excluirSalvo(s)} title="Excluir este painel salvo" className="p-1 rounded hover:bg-red-50" style={{ color: C.red }}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
        </div>
      )}

      {/* janelas */}
      {modal?.tipo === "bancos" && calc && (
        <Modal titulo="Caixa — saldos e limites dos bancos" icone={Building2} onClose={() => setModal(null)} largura={960}>
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs" style={{ color: C.sub }}>Saldo de cada banco. Saldo negativo = limite em uso (em vermelho quando passa do limite).</div>
              <button onClick={addBanco} className="flex items-center gap-1 text-xs font-semibold" style={{ color: "#001E41" }}><Plus size={13} /> Banco</button>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase mb-1" style={{ color: C.sub }}>
              <span className="flex-1">Banco</span><span style={{ width: 150, textAlign: "right" }}>Saldo</span><span style={{ width: 150, textAlign: "right" }}>Limite</span>
              <span style={{ width: 150, textAlign: "right" }}>Limites em uso</span><span style={{ width: 130, textAlign: "right" }}>Disponível</span><span style={{ width: 20 }} />
            </div>
            {bancos.map((b, i) => {
              const saldo = Number(b.saldo) || 0, limite = Number(b.limite) || 0;
              const tomado = Math.max(0, -saldo);   // v355 — saldo negativo = cheque em uso
              const disp = Math.max(0, saldo) + Math.max(0, limite - tomado);
              return (
                <div key={i} className="flex items-center gap-2 py-1">
                  <input value={b.nome || ""} onChange={(e) => setBanco(i, "nome", e.target.value.toUpperCase())} placeholder="BANCO"
                    className="flex-1 rounded px-2 py-1.5 text-sm outline-none" style={{ border: `1px solid ${C.line}`, background: "#fff" }} />
                  <ValorIn value={b.saldo} onChange={(v) => setBanco(i, "saldo", v ?? 0)} width={150} negativo />
                  <ValorIn value={b.limite} onChange={(v) => setBanco(i, "limite", v ?? 0)} width={150} />
                  <span className="rounded px-2 py-1.5 text-sm text-right tabular-nums whitespace-nowrap" title={tomado > limite ? `passou ${brl(tomado - limite)} do limite` : "calculado pelo saldo negativo"}
                    style={{ width: 150, border: `1px solid ${tomado > limite ? C.red : C.line}`, background: C.panel2, color: tomado > limite ? C.red : tomado > 0 ? C.yellow : C.sub, fontWeight: tomado > limite ? 700 : 400 }}>{brl(tomado)}</span>
                  <span className="text-sm font-semibold whitespace-nowrap tabular-nums" style={{ width: 130, textAlign: "right", color: disp > 0 ? C.green : C.sub }}>{brl(disp)}</span>
                  <button onClick={() => delBanco(i)} style={{ color: C.sub, width: 20 }}><Trash2 size={13} /></button>
                </div>
              );
            })}
            <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
              <Kpi semQuebra rotulo="Saldo geral" valor={moeda(calc.caixa.saldoGeral)} cor={calc.caixa.saldoGeral >= 0 ? C.green : C.red} />
              <Kpi semQuebra rotulo="Limite total" valor={moeda(calc.caixa.limiteTotal)} cor={C.sub} />
              <Kpi semQuebra rotulo="Limites em uso" valor={moeda(calc.caixa.limiteTomado)} cor={calc.caixa.limiteTomado > calc.caixa.limiteTotal ? C.red : calc.caixa.limiteTomado ? C.yellow : C.sub} />
              <Kpi semQuebra rotulo="Valor disponível" valor={moeda(calc.caixa.disponivelTotal)} cor={C.blue} />
            </div>
            <div className="text-[11px] mt-2" style={{ color: C.sub }}>As alterações entram no painel ao fechar; use Salvar painel para gravar.</div>
        </Modal>

      )}
      {modal?.tipo === "receber" && <DetalheReceber titulo={modal.titulo} b={modal.b} onClose={() => setModal(null)} />}
      {modal?.tipo === "pagarVirtual" && P.virtual && (() => {
        const V = P.virtual;
        const vt = calc.pagarGeral;
        const mes1 = nomeMesAno(V.mesSeguinte);
        return (
          <Modal titulo="Contas a pagar · real e virtual" icone={Search} onClose={() => setModal(null)} largura={620}>
            <LinhaVal rotulo="Real" sub={`${V.qtdReal} conta(s) a vencer (de hoje em diante) de ${nomeMesAno(p.mesPrevisto)} em diante, sem previsões · as vencidas estão em contas atrasadas${V.parcelasDividaFora ? ` · parcelas de contratos depois de ${nomeMesAno(V.mesSeguinte)} (${brl(V.parcelasDividaFora)}) estão na quitação` : ""}`} valor={V.real} cor={C.red} forte />
            <LinhaVal rotulo="Virtual" sub="a vencer + quitação das dívidas (previsões de operação ficam no cenário LB, digitadas)" valor={vt} cor={C.red} forte />
            <div className="text-[11px] font-bold uppercase mt-3 mb-1" style={{ color: C.navy }}>Composição do virtual</div>
            <LinhaVal rotulo="Real" valor={V.real} cor={C.sub} />
            <LinhaVal rotulo={`Quitação das dívidas em ${mes1}`} sub={V.quitacao.erro ? `erro na alavancagem: ${V.quitacao.erro}` : `saldo devedor de ${V.quitacao.contratos.length} contrato(s) após as parcelas até ${mes1} (já no contas a pagar) · sem tributárias (estão no real)`} valor={V.quitacao.total} cor={C.sub} />
            {V.quitacao.contratos.length > 0 && <div className="ml-3 mb-1">{V.quitacao.contratos.map((c, i) => (
              <div key={i} className="flex justify-between text-[11px] py-0.5" style={{ color: C.sub }}><span>{c.nome}{c.credor ? ` · ${c.credor}` : ""}{c.parcelasDescontadas ? ` · −${c.parcelasDescontadas} parcela(s)` : ""}</span><span className="tabular-nums">{brl(c.saldo)}</span></div>
            ))}</div>}
            <div className="text-[11px] mt-2" style={{ color: C.sub }}>Os campos digitados entram ao salvar o painel.</div>
          </Modal>
        );
      })()}
      {modal?.tipo === "pedidos" && <PedidosPainelModal titulo={modal.titulo} k={modal.k} lista={p.manual?.pedidosLista || []} mes={p.mesPrevisto} onClose={() => setModal(null)} />}
      {modal?.tipo === "foraMes" && <DetalheReceber titulo={`A receber depois de ${nomeMesAno(p.mesPrevisto)}`} b={R.foraMes} onClose={() => setModal(null)} />}
      {modal?.tipo === "pagarAtrasadas" && (
        <Modal titulo="Contas a pagar atrasadas" icone={AlertTriangle} onClose={() => setModal(null)} largura={760}>
          <ListaTitulos itens={p.listas.pagarAtrasadas} vazio="Nenhuma conta atrasada." />
        </Modal>
      )}
      {modal?.tipo === "lb" && (() => { const V = P.virtual || {}; return (
        <Modal titulo="Cenário LB · liquidação de balanço" icone={TrendingUp} onClose={() => setModal(null)} largura={640}>
          <LinhaVal rotulo="Cenário geral" sub="automático · a receber, a pagar geral (com quitação das dívidas) e atrasadas já estão nele" valor={Cn.geral} cor={Cn.geral >= 0 ? C.green : C.red} />
          <label className="flex items-center justify-between py-1.5 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
            <span style={{ color: C.sub }}>+ Venda de patrimônio <span className="text-[11px]">· digitado</span></span><ValorIn value={val("lbVendaPatrimonio")} onChange={set("lbVendaPatrimonio")} width={150} /></label>
          <label className="flex items-center justify-between py-1.5 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
            <span style={{ color: C.sub }}>− Passivo trabalhista <span className="text-[11px]">· digitado</span></span><ValorIn value={val("passivoTributario")} onChange={set("passivoTributario")} width={150} /></label>
          <div style={{ borderTop: `1px solid ${C.line}` }}>
            <label className="flex items-center justify-between py-1.5"><span className="text-xs" style={{ color: C.text }}>− CMV dos pedidos em andamento <span style={{ color: C.sub }}>(digitado)</span></span><ValorIn value={val("cmvAndamento")} onChange={set("cmvAndamento")} width={150} /></label>
            {/* v370 — base para digitar o CMV: peças em aberto × ritmo de produção do ano */}
            {(() => { const pr = V.producao || {}; return (
              <div className="ml-3 mb-1 rounded-lg px-3 py-2 text-[11px] grid gap-0.5" style={{ background: C.panel2, color: C.sub }}>
                <div><b style={{ color: C.text }}>{pr.pecasAberto != null ? pr.pecasAberto.toLocaleString("pt-BR") : "—"}</b> peças em aberto no PCP{pr.cronoEm ? ` (lido ${dataHora(pr.cronoEm)})` : " (atualize em Pedidos em andamento)"}</div>
                <div><b style={{ color: C.text }}>{(pr.mediaMes || 0).toLocaleString("pt-BR")}</b> peças/mês produzidas em {String(p.mesPrevisto).slice(0, 4)} ({(pr.pecasAno || 0).toLocaleString("pt-BR")} em {pr.mesesAno || 0} mês(es), pela expedição)</div>
                <div>mais <b style={{ color: C.text }}>{pr.mesesOperacao != null ? `${String(pr.mesesOperacao).replace(".", ",")} mês(es)` : "—"}</b> de operação para entregar todos os pedidos em andamento</div>
              </div>
            ); })()}
          </div>
          {(() => { const pr = P.virtual?.producao || {}; const digitado = val("lbMesOperacao") != null && val("lbMesOperacao") !== ""; return (
          <div style={{ borderTop: `1px solid ${C.line}` }}>
            <label className="flex items-center justify-between py-1.5 text-sm">
              <span style={{ color: C.sub }}>− Custo para entrega <span className="text-[11px]">· {digitado ? "digitado" : "pré-preenchido pela Matriz"}</span>
                {digitado && calc.custoEntregaAuto > 0 && <button onClick={() => set("lbMesOperacao")(null)} className="ml-2 text-[11px] underline" style={{ color: "#001E41" }}>voltar ao calculado</button>}</span>
              <ValorIn value={digitado ? val("lbMesOperacao") : calc.custoEntregaAuto || null} onChange={set("lbMesOperacao")} width={150} /></label>
            <div className="ml-3 mb-1 text-[11px]" style={{ color: C.sub }}>
              {pr.custoMesOperacao != null ? <>custo da operação na Matriz oficial (sem dívidas) <b style={{ color: C.text }}>{moeda(pr.custoMesOperacao)}</b>/mês × <b style={{ color: C.text }}>{pr.mesesOperacao != null ? String(pr.mesesOperacao).replace(".", ",") : "—"}</b> mês(es) para entregar = <b style={{ color: C.text }}>{moeda(calc.custoEntregaAuto)}</b></>
                : `sem Matriz oficial${pr.erroMatriz ? ` (${pr.erroMatriz})` : ""} — digite o valor`}
            </div>
          </div>); })()}
          <LinhaVal rotulo="− Impostos dos pedidos em andamento" sub={`automático · 9,1% do total em andamento ${brl(Number(p.manual?.andamento?.valor) || 0)}`} valor={calc.impostosAnd} cor={C.red} />
          <LinhaVal rotulo="Cenário LB" valor={Cn.lb} cor={Cn.lb >= 0 ? C.green : C.red} forte />
          <div className="text-[11px] mt-2" style={{ color: C.sub }}>Os valores digitados entram no painel na hora; use Salvar painel para gravar.</div>
        </Modal>
      ); })()}
      {modal?.tipo === "dividasLB" && (() => { const D = P.dividasLB || {}; return (
        <Modal titulo="Dívidas · quitação imediata (alavancagem)" icone={Search} onClose={() => setModal(null)} largura={680}>
          {D.erro && <div className="text-xs mb-2" style={{ color: C.red }}>{D.erro}</div>}
          {(D.contratos || []).map((c, i) => <LinhaVal key={i} rotulo={`${c.nome}${c.credor ? ` · ${c.credor}` : ""}`} sub={c.grupo} valor={c.saldo} cor={C.red} />)}
          <LinhaVal rotulo="Quitação hoje" valor={D.quitacaoHoje || 0} cor={C.red} forte />
          <LinhaVal rotulo="(−) Parcelas dessas dívidas já lançadas no a pagar" sub="já saem do cenário geral" valor={D.lancadas || 0} cor={C.sub} />
          <LinhaVal rotulo="Entra no cenário LB" valor={D.liquido || 0} cor={C.red} forte />
        </Modal>
      ); })()}
      {/* v356 — listas que compõem os valores do card de atrasados e prioridades */}
      {modal?.tipo === "listaPrior" && (
        <Modal titulo={`Prioridade do mês · ${brl(calc.tP)}`} icone={AlertTriangle} onClose={() => setModal(null)} largura={760}>
          <div className="flex justify-end mb-2"><button onClick={() => setModal({ tipo: "prioridade" })} className="ce-bt flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent }}><Plus size={13} /> Selecionar</button></div>
          <ListaTitulos itens={calc.prior} vazio="Nenhuma conta escolhida. Use Selecionar para marcar as atrasadas que serão pagas no mês." />
        </Modal>
      )}
      {modal?.tipo === "listaRecAtrasados" && (
        <Modal titulo={`A receber atrasado · ${brl(R.atrasado.total)}`} icone={AlertTriangle} onClose={() => setModal(null)} largura={760}>
          {[["COBRANCA", "Em cobrança", R.atrasado.cobranca], ["EXECUCAO", "Em execução", R.atrasado.execucao]].map(([k, t, v]) => (
            <div key={k} className="mb-3">
              <div className="text-xs font-bold uppercase mb-1 flex justify-between" style={{ color: C.navy }}><span>{t}</span><span>{brl(v)}</span></div>
              <ListaTitulos itens={(p.listas.receberAtrasados || []).filter((x) => x.modalidade === k)} vazio="Nenhum." />
            </div>
          ))}
        </Modal>
      )}
      {modal?.tipo === "listaQuit" && (
        <Modal titulo={`Quitação provável · ${brl(calc.tQ)}`} icone={Search} onClose={() => setModal(null)} largura={760}>
          <div className="flex justify-end mb-2"><button onClick={() => setModal({ tipo: "receberAtrasados" })} className="ce-bt flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent }}><Plus size={13} /> Selecionar</button></div>
          <ListaTitulos itens={calc.quit} vazio="Nenhum atrasado escolhido. Use Selecionar para marcar os que devem entrar no mês." />
        </Modal>
      )}
      {modal?.tipo === "prioridade" && (
        <Modal titulo="Prioridade do mês — escolha as atrasadas que serão pagas" icone={Plus} onClose={() => setModal(null)} largura={760}>
          <div className="text-xs mb-2" style={{ color: C.sub }}>Selecionadas: <b style={{ color: C.red }}>{brl(calc.tP)}</b> ({calc.prior.length}). Clique na linha para marcar ou desmarcar.</div>
          <ListaTitulos itens={p.listas.pagarAtrasadas} sel={selPrior} onToggle={alternar("prioridade", selPrior)} onTodos={marcarTodos("prioridade", selPrior)} vazio="Nenhuma conta atrasada." />
        </Modal>
      )}
      {modal?.tipo === "receberAtrasados" && (
        <Modal titulo="A receber atrasado — marque a quitação provável no mês" icone={Search} onClose={() => setModal(null)} largura={760}>
          <div className="text-xs mb-2" style={{ color: C.sub }}>Quitação provável: <b style={{ color: C.blue }}>{brl(calc.tQ)}</b> ({calc.quit.length}). Clique na linha para marcar ou desmarcar.</div>
          {[["COBRANCA", "Em cobrança", R.atrasado.cobranca], ["EXECUCAO", "Em execução", R.atrasado.execucao]].map(([k, t, v]) => (
            <div key={k} className="mb-3">
              <div className="text-xs font-bold uppercase mb-1 flex justify-between" style={{ color: C.navy }}><span>{t}</span><span>{brl(v)}</span></div>
              <ListaTitulos itens={p.listas.receberAtrasados.filter((x) => x.modalidade === k)} sel={selQuit} onToggle={alternar("quitacaoProvavel", selQuit)} onTodos={marcarTodos("quitacaoProvavel", selQuit)} vazio="Nenhum." />
            </div>
          ))}
        </Modal>
      )}
      {modal?.tipo === "salvo" && <PainelSalvoModal s={modal.s} onClose={() => setModal(null)} />}
      {modal?.tipo === "comparar" && <PrevistoRealizadoModal c={modal.c} onClose={() => setModal(null)} />}
    </div>
  );
}

function PainelSalvoModal({ s, onClose }) {
  const c = s.cenarios || {}, R = s.pos?.receber, P = s.pos?.pagar;
  return (
    <Modal titulo={`Painel salvo em ${dataHora(s.em)} · previsão de ${nomeMesAno(s.mesPrevisto)}`} icone={FileText} onClose={onClose} largura={720}>
      {s.por && <div className="text-xs mb-2" style={{ color: C.sub }}>por {s.por}</div>}
      <div className="text-[11px] font-bold uppercase mt-1" style={{ color: C.navy }}>Posição</div>
      <LinhaVal rotulo="Contas atrasadas" valor={P?.atrasadas} cor={C.red} />
      <LinhaVal rotulo="A pagar no mês" valor={P?.mes} />
      <LinhaVal rotulo="A pagar · total sem previsões" valor={P?.totalSemPrevisao} />
      <LinhaVal rotulo="A receber · posição geral (real)" valor={R?.geral?.real} cor={C.blue} />
      <LinhaVal rotulo="A receber no mês (real)" valor={R?.mes?.real} cor={C.blue} />
      <LinhaVal rotulo="A receber atrasado" valor={R?.atrasado?.total} cor={C.yellow} />
      <LinhaVal rotulo="Prioridade do mês" sub={`${s.selecionados?.prioridade?.length || 0} conta(s)`} valor={s.selecionados?.totPrioridade} cor={C.red} />
      <LinhaVal rotulo="Quitação provável" sub={`${s.selecionados?.quitacao?.length || 0} título(s)`} valor={s.selecionados?.totQuitacao} cor={C.blue} />
      <LinhaVal rotulo="Saldo geral dos bancos" valor={s.caixa?.saldoGeral} />
      <LinhaVal rotulo="Limites em uso" valor={s.caixa?.limiteTomado} cor={C.yellow} />
      <div className="text-[11px] font-bold uppercase mt-3" style={{ color: C.navy }}>Cenários</div>
      {[["Geral", c.geral], ["Do mês", c.mes], ["Cobrindo os limites", c.cobrindo], ["Sem cobrir", c.semCobrir], ["Antecipando e cobrindo", c.antecipandoCobrindo], ["Antecipando sem cobrir", c.antecipandoSemCobrir]].map(([t, v]) => (
        <LinhaVal key={t} rotulo={t} valor={v} cor={v >= 0 ? C.green : C.red} forte={t === "Do mês"} />
      ))}
      {s.manual?.infoRelevante && <div className="text-xs mt-3 whitespace-pre-wrap p-2 rounded" style={{ background: C.panel2 }}>{s.manual.infoRelevante}</div>}
    </Modal>
  );
}

function PrevistoRealizadoModal({ c, onClose }) {
  const s = c.salvo, r = c.realizado, cen = s.cenarios || {};
  const L = ({ t, prev, real, sub }) => (
    <tr style={{ borderTop: `1px solid ${C.line}` }}>
      <td className="py-1.5">{t}{sub && <div className="text-[10px]" style={{ color: C.sub }}>{sub}</div>}</td>
      <td className="text-right tabular-nums">{prev == null ? "—" : brl(prev)}</td>
      <td className="text-right tabular-nums font-semibold">{real == null ? "—" : brl(real)}</td>
      <td className="text-right tabular-nums" style={{ color: prev != null && real != null ? (real - prev >= 0 ? C.green : C.red) : C.sub }}>{prev != null && real != null ? brl(real - prev) : "—"}</td>
    </tr>
  );
  const rec = (s.pos?.receber?.mes?.real || 0) + (s.selecionados?.totQuitacao || 0) + (Number(s.manual?.recebimentoMes) || 0);
  const pag = (s.pos?.pagar?.mes || 0) + (s.selecionados?.totPrioridade || 0);
  return (
    <Modal titulo={`Previsto × realizado · ${nomeMesAno(c.mes)}`} icone={ArrowLeftRight} onClose={onClose} largura={760}>
      <div className="text-xs mb-2" style={{ color: C.sub }}>Painel salvo em {dataHora(s.em)}{s.por ? ` por ${s.por}` : ""} × o que as contas pagas e recebidas mostram em {nomeMesAno(c.mes)}.</div>
      <table className="w-full text-sm">
        <thead><tr style={{ color: C.sub }} className="text-xs"><th className="text-left py-1">Item</th><th className="text-right">Previsto</th><th className="text-right">Realizado</th><th className="text-right">Diferença</th></tr></thead>
        <tbody>
          <L t="Entradas do mês" sub="previsto: a receber no mês + quitação provável + entregas · realizado: recebido no mês" prev={rec} real={r.recebidoNoMes} />
          <L t="Saídas do mês" sub="previsto: a pagar no mês + prioridade · realizado: pago no mês" prev={pag} real={r.pagoNoMes} />
          <L t="Resultado do mês" prev={rec - pag} real={r.resultadoNoMes} />
          <L t="Quitação provável" sub={`${r.quitacao.qtdRealizado} de ${r.quitacao.qtd} título(s) recebidos`} prev={r.quitacao.previsto} real={r.quitacao.realizado} />
          <L t="Prioridade do mês" sub={`${r.prioridade.qtdRealizado} de ${r.prioridade.qtd} conta(s) pagas`} prev={r.prioridade.previsto} real={r.prioridade.realizado} />
          <L t="Cenário do mês × saldo dos bancos" sub={r.bancos ? "realizado: saldo geral dos bancos lançado no painel seguinte" : "preencha os bancos do painel seguinte para comparar"} prev={cen.mes} real={r.bancos ? r.bancos.saldoGeral : null} />
        </tbody>
      </table>
      <div className="text-xs mt-3" style={{ color: C.sub }}>Contas do mês que estavam previstas: a receber {r.receberMes.realizados}/{r.receberMes.qtd} recebidas · a pagar {r.pagarMes.realizados}/{r.pagarMes.qtd} pagas.</div>
    </Modal>
  );
}

function Importacao({ user, comp, setComp }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [baixas, setBaixas] = useState(null);     // nº de baixas sugeridas pelo extrato do mês
  const [verBaixas, setVerBaixas] = useState(false);
  const [pedirSenha, setPedirSenha] = useState(null); // { tipo, file, b64, errada }
  const [aviso, setAviso] = useState("");
  const descartarSobras = async (tipo) => {
    if (!(await confirmar(`Descartar os lançamentos dos parciais de ${tipo.banco} · ${tipo.documento} que não apareceram no mensal?`))) return;
    await fetch("/api/fin/arquivos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "descartarSobras", competencia: comp, tipoId: tipo.id }) });
    carregar();
  };

  const carregar = async () => {
    setErro("");
    try {
      const r = await fetch(`/api/fin/importacao?u=${user.id}&competencia=${comp}`);
      const d = await r.json();
      if (!r.ok) { setErro(d.error || "Erro ao carregar."); setDados(null); return; }
      setDados(d);
    } catch { setErro("Falha de conexão."); }
  };
  const procurarBaixas = async () => {
    try {
      const r = await fetch(`/api/fin/baixas?u=${user.id}&competencia=${comp}`);
      const j = await r.json();
      setBaixas(r.ok ? (j.sugestoes || []).filter((x) => !x.lancamento.vista).length : null);   // v177 — só as ainda não vistas
    } catch { setBaixas(null); }
  };
  useEffect(() => { setDados(null); setBaixas(null); setVerBaixas(false); carregar(); }, [comp]);
  useEffect(() => { if (dados) procurarBaixas(); }, [dados]);

  const cards = useMemo(() => {
    if (!dados) return [];
    return dados.tipos.map((t) => {
      const arqs = dados.arquivos.filter((a) => a.tipoId === t.id);
      const just = dados.justificativas.find((j) => j.tipoId === t.id) || null;
      const ofx = (dados.ofx || []).find((o) => o.tipoId === t.id) || null;
      const parciais = (dados.parciais || []).filter((p) => p.tipoId === t.id);
      return { tipo: t, arqs, just, ofx, parciais, ehExtrato: /_EXTRATO$/.test(t.codigo || ""), st: statusCard(arqs.length, t.qtdEsperada, just, arqs) };
    });
  }, [dados]);

  const bancos = useMemo(() => {
    const m = [];
    cards.forEach((c) => { let g = m.find((x) => x.banco === c.tipo.banco); if (!g) m.push(g = { banco: c.tipo.banco, cards: [] }); g.cards.push(c); });
    return m;
  }, [cards]);

  // clicar numa pílula rola até o(s) documento(s) daquele status (cliques seguidos passam para o próximo)
  const cursor = useRef({});
  const irPara = (ks) => {
    const alvo = cards.filter((c) => ks.includes(c.st.k));
    if (!alvo.length) return;
    const i = (cursor.current[ks.join()] || 0) % alvo.length;
    cursor.current[ks.join()] = i + 1;
    const el = document.getElementById(`doc-${alvo[i].tipo.id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.animate([{ boxShadow: `0 0 0 0 ${C.accent}` }, { boxShadow: `0 0 0 4px ${C.accent}` }, { boxShadow: `0 0 0 0 ${C.accent}` }], { duration: 1400 });
  };

  const tot = useMemo(() => ({
    total: cards.length,
    ok: cards.filter((c) => c.st.k === "ok").length,
    just: cards.filter((c) => c.st.k === "just").length,
    pend: cards.filter((c) => c.st.k === "pend" || c.st.k === "parc").length,
    erro: cards.filter((c) => c.st.k === "erro").length,
  }), [cards]);

  // envia 1 arquivo; se pedir senha, abre o modal
  const enviar = async (tipo, file, b64, senha, salvarSenha, rotuloSenha) => {
    const r = await fetch("/api/fin/arquivos", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: user.id, competencia: comp, tipoId: tipo ? tipo.id : "auto", nome: file.name, conteudo: b64, senha, salvarSenha, rotuloSenha }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 423 && d.precisaSenha) { setPedirSenha({ tipo, file, b64, errada: !!d.senhaErrada }); return "senha"; }
    if (!r.ok) { alerta(`${file.name}: ${d.error || "erro ao enviar"}`); return "erro"; }
    const cs = d.consolidacao;
    setAviso([`${file.name}: ${d.leitura?.n ?? 0} lançamento(s) lido(s)`,
      cs && !cs.erro ? `${cs.aproveitados} já estavam nos parciais (mantida a identificação) · ${cs.novos} novo(s)${cs.descartadas ? ` · ${cs.descartadas} do parcial fora do mensal descartado(s)` : ""}${cs.sobras ? ` · ${cs.sobras} do parcial ainda sem par` : ""}` : "",
      d.baixas ? `${d.baixas} baixa(s) para validar` : ""].filter(Boolean).join(" · "));
    return "ok";
  };

  const onArquivos = async (tipo, files) => {
    for (const f of Array.from(files || [])) {
      if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") { alerta(`${f.name}: envie um PDF.`); continue; }
      const b64 = await readB64(f);
      const res = await enviar(tipo, f, b64);
      if (res === "senha") break; // um PDF com senha por vez
    }
    carregar();
  };

  // ---- importação em lote (ZIP e/ou vários PDFs): classifica cada arquivo sozinho ----
  const loteInp = useRef(null);
  const [lote, setLote] = useState(null); // [{ nome, b64, st, msg, tipo }]

  const abrirLote = async (files) => {
    const itens = [];
    for (const f of Array.from(files || [])) {
      if (/\.zip$/i.test(f.name)) {
        try {
          const ent = unzipSync(await readU8(f));
          Object.entries(ent).forEach(([caminho, u8]) => {
            const nome = caminho.split("/").pop();
            if (!nome || caminho.includes("__MACOSX") || nome.startsWith(".")) return;
            if (!/\.pdf$/i.test(nome)) { itens.push({ nome, st: "ignorado", msg: "Não é PDF" }); return; }
            itens.push({ nome, b64: u8ToB64(u8), st: "fila" });
          });
        } catch { itens.push({ nome: f.name, st: "erro", msg: "ZIP inválido" }); }
      } else if (/\.pdf$/i.test(f.name)) {
        itens.push({ nome: f.name, b64: await readB64(f), st: "fila" });
      } else itens.push({ nome: f.name, st: "ignorado", msg: "Não é PDF nem ZIP" });
    }
    setLote(itens);
    for (let i = 0; i < itens.length; i++) if (itens[i].st === "fila") await processarLote(i, itens[i]);
    carregar();
  };

  const processarLote = async (i, it, extra = {}) => {
    const upd = (patch) => setLote((l) => l && l.map((x, k) => (k === i ? { ...x, ...patch } : x)));
    upd({ st: "enviando", msg: "" });
    const r = await fetch("/api/fin/arquivos", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: user.id, competencia: comp, tipoId: extra.tipoId || "auto", nome: it.nome, conteudo: it.b64, senha: extra.senha, salvarSenha: extra.salvarSenha, rotuloSenha: extra.rotuloSenha }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      const lidos = d.leitura?.detalhe
        ? `${d.leitura.n} itens · ${d.leitura.conciliado === true ? "conferido com o extrato ✓" : d.leitura.conciliado === false ? "ainda não bate com o extrato (ver Identificação)" : "aguardando extrato"}`
        : d.leitura?.n ? `${d.leitura.n} lançamentos lidos` : "";
      const pv = d.leitura?.prova;
      if (pv && pv.ok === false) return upd({ st: "erro", tipo: d.tipo, msg: `Enviado, mas a leitura não confere: ${pv.msg}` });
      return upd({ st: "ok", tipo: d.tipo, msg: [d.protegido ? "PDF com senha aberto" : "", lidos, pv?.ok ? "prova real ✓" : ""].filter(Boolean).join(" · ") });
    }
    if (r.status === 423) return upd({ st: "senha", msg: d.senhaErrada ? "Senha incorreta" : "PDF com senha" });
    if (r.status === 409) return upd({ st: "duplicado", msg: d.error });
    if (d.naoReconhecido) return upd({ st: "manual", msg: d.error });
    return upd({ st: "erro", msg: d.error || "Erro ao enviar" });
  };

  const excluir = async (a) => {
    if (!(await confirmar(`Excluir o arquivo ${a.nome}?\nOs lançamentos lidos dele (inclusive os já identificados) também serão excluídos.`))) return;
    await fetch(`/api/fin/arquivos/${a.id}?u=${user.id}`, { method: "DELETE" });
    carregar();
  };

  // OFX do extrato: não gera lançamento, vai direto para o pacote da contabilidade
  const enviarOfx = async (tipo, files) => {
    for (const f of Array.from(files || [])) {
      if (!/\.ofx$/i.test(f.name)) { alerta(`${f.name}: envie um arquivo .OFX.`); continue; }
      const b64 = await readB64(f);
      const r = await fetch("/api/fin/contab", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: user.id, competencia: comp, categoria: "EXTRATO", tipoId: tipo.id, nome: f.name, conteudo: b64 }),
      });
      const d = await r.json().catch(() => ({}));
      const e = d.resultados?.find((x) => !x.ok);
      if (!r.ok || e) alerta(`${f.name}: ${e?.erro || d.error || "erro ao enviar"}`);
    }
    carregar();
  };
  const excluirOfx = async (o) => {
    if (!(await confirmar(`Excluir ${o.nome} do pacote da contabilidade?`))) return;
    await fetch(`/api/fin/contab/${o.id}?u=${user.id}`, { method: "DELETE" });
    carregar();
  };

  return (
    <div>
      {/* topo: competência + resumo */}
      <div className="flex flex-wrap items-center gap-4 mb-5">
        <SeletorMes comp={comp} setComp={setComp} />
        {dados && (
          <div className="flex flex-wrap gap-2">
            <Pilula cor={C.green} bg={C.greenSoft} txt={`${tot.ok} de ${tot.total} enviados`} />
            {tot.just > 0 && <Pilula cor={C.blue} bg={C.blueSoft} txt={`${tot.just} justificado${tot.just > 1 ? "s" : ""}`} onClick={() => irPara(["just"])} />}
            {tot.erro > 0 && <Pilula cor={C.red} bg={C.redSoft} txt={`${tot.erro} com erro de leitura`} onClick={() => irPara(["erro"])} />}
            {tot.pend > 0
              ? <Pilula cor={C.red} bg={C.redSoft} txt={`${tot.pend} pendente${tot.pend > 1 ? "s" : ""}`} onClick={() => irPara(["pend", "parc"])} />
              : <Pilula cor={tot.erro ? C.red : C.green} bg={tot.erro ? C.redSoft : C.greenSoft} txt={tot.erro ? "Corrigir leituras" : "Mês completo"} />}
          </div>
        )}
      </div>
      {dados && (
        <div className="h-2 rounded-full mb-6 overflow-hidden flex" style={{ background: C.panel2 }}>
          <div style={{ width: `${(tot.ok / tot.total) * 100}%`, background: C.green }} />
          <div style={{ width: `${(tot.just / tot.total) * 100}%`, background: C.blue }} />
        </div>
      )}

      {erro && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {aviso && <div className="p-3 rounded-lg mb-4 text-xs flex items-start gap-2" style={{ background: C.greenSoft, color: C.green }}><CheckCircle2 size={15} className="shrink-0" /><span className="flex-1">{aviso}</span><button onClick={() => setAviso("")}><X size={14} /></button></div>}
      {!dados && !erro && <div style={{ color: C.sub }}>Carregando…</div>}

      {!!baixas && (
        <button onClick={() => setVerBaixas(true)} className="w-full flex items-center gap-2 px-4 py-3 mb-5 rounded-xl text-sm text-left"
          style={{ background: C.greenSoft, border: `1px solid ${C.green}55`, color: C.text }}>
          <Link2 size={18} style={{ color: C.green }} />
          <span className="flex-1">
            <b>{baixas} pagamento(s) do extrato</b> batem com contas previstas deste mês. Confira um a um e autorize a baixa.
          </span>
          <span className="font-semibold" style={{ color: C.green }}>Validar →</span>
        </button>
      )}
      {verBaixas && <BaixasModal user={user} competencia={comp} onClose={() => { setVerBaixas(false); procurarBaixas(); }} />}

      {bancos.map((g) => (
        <div key={g.banco} className="mb-7">
          <div className="flex items-center gap-2 mb-3">
            <div className="text-xs font-bold tracking-wider" style={{ color: C.navy }}>{g.banco}</div>
            <div className="flex-1 h-px" style={{ background: C.line }} />
          </div>
          <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", alignItems: "start" }}>   {/* v765 — card do tamanho do conteúdo, sem espaço vazio */}
            {g.cards.map((c) => (
              <CardDoc key={c.tipo.id} c={c} user={user} comp={comp}
                onArquivos={(fs) => onArquivos(c.tipo, fs)} onExcluir={excluir} onMudou={carregar}
                onOfx={(fs) => enviarOfx(c.tipo, fs)} onExcluirOfx={excluirOfx} onDescartar={() => descartarSobras(c.tipo)} />
            ))}
          </div>
        </div>
      ))}

      {lote && (
        <LoteModal itens={lote} tipos={dados?.tipos || []} comp={comp}
          onReenviar={(i, extra) => processarLote(i, lote[i], extra).then(carregar)}
          onClose={() => { setLote(null); carregar(); }} />
      )}

      {pedirSenha && (
        <SenhaModal info={pedirSenha} onClose={() => { setPedirSenha(null); carregar(); }}
          onEnviar={async (senha, salvar, rotulo) => {
            const p = pedirSenha; setPedirSenha(null);
            await enviar(p.tipo, p.file, p.b64, senha, salvar, rotulo);
            carregar();
          }} />
      )}
    </div>
  );
}

// prova real da leitura de cada arquivo
function ProvaChip({ a }) {
  const p = a.prova;
  if (!p) return <span className="text-[10px] px-1.5 rounded shrink-0" style={{ background: C.panel2, color: C.sub }} title="Ainda não lido">não lido</span>;
  const [txt, cor, bg] = p.ok === true ? ["✓ conferido", C.green, C.greenSoft] : p.ok === false ? ["✗ não confere", C.red, C.redSoft] : ["sem total", C.yellow, C.yellowSoft];
  return <span className="text-[10px] px-1.5 rounded font-semibold shrink-0 cursor-help" style={{ background: bg, color: cor }} title={p.msg}>{txt}</span>;
}

function Pilula({ cor, bg, txt, onClick }) {
  if (onClick) return <button onClick={onClick} title="Clique para ir até o documento" className="px-3 py-1 rounded-full text-xs font-semibold hover:underline" style={{ color: cor, background: bg }}>{txt} ↓</button>;
  return <span className="px-3 py-1 rounded-full text-xs font-semibold" style={{ color: cor, background: bg }}>{txt}</span>;
}

function CardDoc({ c, user, comp, onArquivos, onExcluir, onMudou, onOfx, onExcluirOfx, onDescartar }) {
  const { tipo, arqs, just, st, ofx, ehExtrato, parciais } = c;
  const inp = useRef(null);
  const inpOfx = useRef(null);
  const [drag, setDrag] = useState(false);
  const [texto, setTexto] = useState(just?.texto || "");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setTexto(just?.texto || ""); }, [just?.texto, comp]);

  const falta = arqs.length < tipo.qtdEsperada;
  const imp = podeImportar(user, "docsFinanceiros");   // v167 — importar/excluir: só o master
  const podeMais = imp && (tipo.multiplo || arqs.length === 0);   // v172 — o card é a entrada do documento MENSAL
  const mensalLanc = /_(EXTRATO|FATURA)$/.test(tipo.codigo || "");
  const aceitaOfx = imp && ehExtrato && !ofx;   // v762
  const alterado = (texto || "").trim().toUpperCase() !== (just?.texto || "");

  const salvarJust = async () => {
    setSalvando(true);
    await fetch("/api/fin/justificativas", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: user.id, competencia: comp, tipoId: tipo.id, texto }),
    });
    setSalvando(false);
    onMudou();
  };

  return (
    <div id={`doc-${tipo.id}`} className="rounded-xl flex flex-col"
      style={{ scrollMarginTop: 80, background: C.panel, border: `1px solid ${drag ? C.accent : st.k === "pend" ? "#F5C2BD" : C.line}`, borderTop: `3px solid ${st.cor}` }}
      onDragOver={(e) => { if (!podeMais && !aceitaOfx) return; e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false);   // v762 — o OFX continua entrando depois do PDF
        const fs = Array.from(e.dataTransfer.files || []), ofxs = fs.filter((f) => /\.ofx$/i.test(f.name)), outros = fs.filter((f) => !/\.ofx$/i.test(f.name));
        if (ofxs.length && aceitaOfx) onOfx(ofxs);
        if (outros.length && podeMais) onArquivos(outros); }}>
      <div className="p-4 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-semibold" style={{ color: C.text }}>{tipo.documento}</div>
            {tipo.descricao && <div className="text-xs mt-0.5" style={{ color: C.sub }}>{tipo.descricao}</div>}
          </div>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold shrink-0" style={{ color: st.cor, background: st.bg }}>
            <st.Ico size={12} /> {st.label}
          </span>
        </div>
        {tipo.qtdEsperada > 1 && (
          <div className="text-xs mt-2" style={{ color: C.sub }}>{arqs.length} de {tipo.qtdEsperada} arquivos esperados</div>
        )}
      </div>

      {arqs.filter((a) => a.prova && a.prova.ok === false).map((a) => (
        <div key={"e" + a.id} className="mx-4 mb-2 rounded-lg p-2 text-[11px]" style={{ background: C.redSoft, color: C.red }}>
          <b>{a.nome}:</b> {a.prova.msg} <span style={{ color: C.text }}>— exclua e envie de novo; se continuar, o formato mudou e o leitor precisa de ajuste.</span>
        </div>
      ))}
      {/* v784 — conferência com a DRE: lançamento do documento fora da DRE ou com sinal trocado */}
      {arqs.filter((a) => a.dre && a.dre.ok === false).map((a) => (
        <div key={"d" + a.id} className="mx-4 mb-2 rounded-lg p-2 text-[11px]" style={{ background: C.redSoft, color: C.red }}>
          <b>{a.nome} × DRE:</b> {a.dre.msg}
        </div>
      ))}
      {arqs.length > 0 && (
        <div className="px-4 pb-2 flex flex-col gap-1">
          {arqs.map((a) => (
            <div key={a.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5" style={{ background: C.panel2 }}>
              <FileText size={15} style={{ color: C.accent }} className="shrink-0" />
              <a href={`/api/fin/arquivos/${a.id}?u=${user.id}`} target="_blank" rel="noopener" className="flex-1 min-w-0">
                <div className="text-xs font-medium truncate" style={{ color: C.text }} title={a.nome}>{a.nome}</div>
                <div className="text-[11px]" style={{ color: C.sub }}>{kb(a.tamanho)} · {dataHora(a.createdAt)}{a.enviadoPorNome ? ` · ${a.enviadoPorNome}` : ""}</div>
              </a>
              <ProvaChip a={a} />
              {a.dre && a.dre.ok !== null && <span className="text-[10px] px-1.5 rounded font-semibold shrink-0 cursor-help" title={a.dre.msg}
                style={{ background: a.dre.ok ? C.greenSoft : C.redSoft, color: a.dre.ok ? C.green : C.red }}>{a.dre.ok ? "✓ DRE" : "✗ DRE"}</span>}
              {a.protegido && <Lock size={13} style={{ color: C.sub }} title="PDF com senha" />}
              {imp && <button onClick={() => onExcluir(a)} title="Excluir" style={{ color: C.sub }}><Trash2 size={14} /></button>}
            </div>
          ))}
        </div>
      )}

      <div className="px-4 pb-4">
        {/* v172 — parciais (Transmissão): lançamentos já no mês, aguardando o mensal */}
        {parciais?.length > 0 && (
          <div className="mb-2 rounded-lg px-2 py-1.5 text-[11px]" style={{ background: arqs.length ? C.yellowSoft : C.blueSoft, color: C.text }}>
            <div className="font-semibold" style={{ color: arqs.length ? C.yellow : C.blue }}>
              {arqs.length ? `${parciais.reduce((a, p) => a + p.n, 0)} lançamento(s) de parciais não apareceram no mensal` : `${parciais.length} parcial(is) · aguardando o ${tipo.documento.toLowerCase()} mensal`}
            </div>
            {parciais.map((p) => <div key={p.id} style={{ color: C.sub }}>{p.de.split("-").reverse().slice(0, 2).join("/")} a {p.ate.split("-").reverse().slice(0, 2).join("/")} · {p.n} lanç. · {p.identificados} identificado(s)</div>)}
            {arqs.length > 0 && imp && <button onClick={onDescartar} className="mt-1 font-semibold underline" style={{ color: C.red }}>Descartar (o mensal manda)</button>}
          </div>
        )}
        {podeMais && (
          <>
            <input ref={inp} type="file" accept="application/pdf,.pdf" multiple={tipo.multiplo} className="hidden"
              onChange={(e) => { onArquivos(e.target.files); e.target.value = ""; }} />
            <button onClick={() => inp.current?.click()}
              className="w-full flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium"
              style={{ border: `1px dashed ${C.accent}`, color: "#001E41", background: drag ? C.accentSoft : "transparent" }}>
              <Upload size={15} /> {arqs.length ? "Enviar mais" : mensalLanc ? `Enviar ${/FATURA/.test(tipo.codigo) ? "fatura" : "extrato"} mensal` : "Enviar PDF"}
            </button>
          </>
        )}

        {/* extrato: slot do OFX (vai direto para o pacote da contabilidade) */}
        {ehExtrato && (
          <div className="mt-2 rounded-lg px-2 py-1.5 flex items-center gap-2" style={{ background: ofx ? C.panel2 : "transparent", border: ofx ? "none" : `1px dashed ${C.line}` }}>
            <FileCode2 size={15} className="shrink-0" style={{ color: ofx ? C.blue : C.sub }} />
            {ofx ? (
              <>
                <a href={`/api/fin/contab/${ofx.id}?u=${user.id}`} className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate" style={{ color: C.text }} title={ofx.nome}>{ofx.nome}</div>
                  <div className="text-[11px]" style={{ color: C.sub }}>OFX · {kb(ofx.tamanho)} · na contabilidade</div>
                </a>
                {imp && <button onClick={() => onExcluirOfx(ofx)} title="Excluir OFX" style={{ color: C.sub }}><Trash2 size={14} /></button>}
              </>
            ) : aceitaOfx ? (
              <>
                <input ref={inpOfx} type="file" accept=".ofx" className="hidden" onChange={(e) => { onOfx(e.target.files); e.target.value = ""; }} />
                <button onClick={() => inpOfx.current?.click()} className="flex-1 text-left text-xs" style={{ color: "#001E41" }}>OFX não enviado · <b>enviar ou arrastar o OFX aqui</b></button>
              </>
            ) : <span className="flex-1 text-xs" style={{ color: C.sub }}>OFX não enviado</span>}
          </div>
        )}

        {falta && (
          <div className="mt-3">
            <div className="text-xs font-semibold mb-1" style={{ color: just ? C.blue : C.red }}>
              Justificativa {arqs.length ? "do envio parcial" : "da falta de envio"} *
            </div>
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2}
              placeholder="EX.: CONTA SEM MOVIMENTO NO MÊS"
              className="w-full rounded-lg px-2 py-1.5 text-xs uppercase"
              style={{ border: `1px solid ${just ? C.line : "#F5C2BD"}`, background: C.panel, color: C.text, resize: "vertical" }} />
            <div className="flex items-center justify-between mt-1">
              <div className="text-[11px]" style={{ color: C.sub }}>
                {just && !alterado ? `${just.usuarioNome || ""} · ${dataHora(just.updatedAt)}` : ""}
              </div>
              {alterado && (
                <button onClick={salvarJust} disabled={salvando}
                  className="ce-bt flex items-center gap-1 px-3 py-1 rounded text-xs font-semibold"
                  style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>
                  <Save size={12} /> {texto.trim() ? "Salvar" : "Remover"}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SenhaModal({ info, onClose, onEnviar }) {
  const [senha, setSenha] = useState("");
  const [ver, setVer] = useState(false);
  const [salvar, setSalvar] = useState(true);
  const [rotulo, setRotulo] = useState(info.tipo ? `${info.tipo.banco} · ${info.tipo.documento}` : "");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }}>
      <div className="rounded-xl w-full max-w-md p-5" style={{ background: C.panel }}>
        <div className="flex items-center justify-between mb-3">
          <div className="font-semibold flex items-center gap-2"><KeyRound size={18} style={{ color: C.accent }} /> PDF protegido por senha</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="text-xs mb-3" style={{ color: C.sub }}>{info.file.name}</div>
        {info.errada && <div className="text-xs mb-2 p-2 rounded" style={{ background: C.redSoft, color: C.red }}>Senha incorreta. Tente de novo.</div>}
        <div className="flex items-center rounded-lg mb-3" style={{ border: `1px solid ${C.line}` }}>
          <input autoFocus type={ver ? "text" : "password"} value={senha} onChange={(e) => setSenha(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && senha) onEnviar(senha, salvar, rotulo); }}
            placeholder="Senha do PDF" className="flex-1 px-3 py-2 text-sm rounded-lg" style={{ outline: "none" }} />
          <button onClick={() => setVer((v) => !v)} className="px-3" style={{ color: C.sub }}>{ver ? <EyeOff size={16} /> : <Eye size={16} />}</button>
        </div>
        <label className="flex items-center gap-2 text-sm mb-2 cursor-pointer">
          <input type="checkbox" checked={salvar} onChange={(e) => setSalvar(e.target.checked)} /> Salvar senha para os próximos envios
        </label>
        {salvar && (
          <input value={rotulo} onChange={(e) => setRotulo(e.target.value)} className="w-full px-3 py-2 text-xs rounded-lg mb-3 uppercase"
            style={{ border: `1px solid ${C.line}` }} placeholder="Descrição (ex.: C6 · FATURA)" />
        )}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ background: C.panel2, color: C.text }}>Cancelar</button>
          <button disabled={!senha} onClick={() => onEnviar(senha, salvar, rotulo)} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold"
            style={{ background: C.accent, color: "#fff", opacity: senha ? 1 : 0.5 }}>Abrir e enviar</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- RESULTADO DA IMPORTAÇÃO EM LOTE ---------------- */
const ST_LOTE = {
  fila:      { txt: "Na fila",      cor: C.sub,    bg: C.panel2 },
  enviando:  { txt: "Lendo…",       cor: C.blue,   bg: C.blueSoft },
  ok:        { txt: "Classificado", cor: C.green,  bg: C.greenSoft },
  duplicado: { txt: "Já enviado",   cor: C.sub,    bg: C.panel2 },
  senha:     { txt: "Senha",        cor: C.yellow, bg: C.yellowSoft },
  manual:    { txt: "Escolher",     cor: C.yellow, bg: C.yellowSoft },
  ignorado:  { txt: "Ignorado",     cor: C.sub,    bg: C.panel2 },
  erro:      { txt: "Erro",         cor: C.red,    bg: C.redSoft },
};

function LoteModal({ itens, tipos, comp, onReenviar, onClose }) {
  const [senhas, setSenhas] = useState({});
  const [escolha, setEscolha] = useState({});
  const ok = itens.filter((x) => x.st === "ok").length;
  const processando = itens.some((x) => x.st === "fila" || x.st === "enviando");
  const pendentes = itens.filter((x) => x.st === "senha" || x.st === "manual").length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }}>
      <div className="rounded-xl w-full max-w-3xl flex flex-col" style={{ background: C.panel, maxHeight: "88vh" }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div>
            <div className="font-semibold flex items-center gap-2"><FolderArchive size={18} style={{ color: C.accent }} /> Importação em lote · {nomeComp(comp)}</div>
            <div className="text-xs mt-0.5" style={{ color: C.sub }}>
              {processando ? "Lendo e classificando os arquivos…" : `${ok} de ${itens.length} classificados${pendentes ? ` · ${pendentes} precisam de você` : ""}`}
            </div>
          </div>
          <button onClick={onClose} disabled={processando} style={{ color: C.sub, opacity: processando ? 0.4 : 1 }}><X size={18} /></button>
        </div>
        <div className="overflow-auto px-5 py-3 flex flex-col gap-2">
          {itens.map((it, i) => {
            const st = ST_LOTE[it.st] || ST_LOTE.erro;
            return (
              <div key={i} className="rounded-lg px-3 py-2" style={{ border: `1px solid ${C.line}` }}>
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0" style={{ color: st.cor, background: st.bg, minWidth: 92, justifyContent: "center" }}>
                    {it.st === "enviando" && <Loader2 size={11} className="animate-spin" />}
                    {it.st === "duplicado" && <Copy size={11} />}
                    {it.st === "manual" && <HelpCircle size={11} />}
                    {it.st === "senha" && <KeyRound size={11} />}
                    {st.txt}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium truncate" title={it.nome}>{it.nome}</div>
                    <div className="text-[11px]" style={{ color: it.st === "ok" ? C.green : it.st === "erro" ? C.red : C.sub }}>
                      {(it.st === "ok" || it.st === "erro") && it.tipo ? `→ ${it.tipo.banco} · ${it.tipo.documento} · ` : ""}{it.msg || ""}
                    </div>
                  </div>
                </div>
                {it.st === "senha" && (
                  <div className="flex gap-2 mt-2 pl-[104px]">
                    <input type="password" placeholder="Senha do PDF" value={senhas[i] || ""} onChange={(e) => setSenhas((s) => ({ ...s, [i]: e.target.value }))}
                      className="flex-1 px-2 py-1 text-xs rounded" style={{ border: `1px solid ${C.line}` }} />
                    <button disabled={!senhas[i]} onClick={() => onReenviar(i, { senha: senhas[i], salvarSenha: true, rotuloSenha: "" })}
                      className="ce-bt px-3 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff", opacity: senhas[i] ? 1 : 0.5 }}>
                      Abrir e salvar senha
                    </button>
                  </div>
                )}
                {it.st === "manual" && (
                  <div className="flex gap-2 mt-2 pl-[104px]">
                    <select value={escolha[i] || ""} onChange={(e) => setEscolha((s) => ({ ...s, [i]: e.target.value }))}
                      className="flex-1 px-2 py-1 text-xs rounded" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
                      <option value="">Escolha o documento…</option>
                      {tipos.map((t) => <option key={t.id} value={t.id}>{t.banco} · {t.documento}</option>)}
                    </select>
                    <button disabled={!escolha[i]} onClick={() => onReenviar(i, { tipoId: Number(escolha[i]) })}
                      className="ce-bt px-3 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff", opacity: escolha[i] ? 1 : 0.5 }}>
                      Enviar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="px-5 py-3 flex justify-end" style={{ borderTop: `1px solid ${C.line}` }}>
          <button onClick={onClose} disabled={processando} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold"
            style={{ background: C.accent, color: "#fff", opacity: processando ? 0.5 : 1 }}>Concluir</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- SENHAS DE PDF ---------------- */
function Senhas({ user }) {
  const [lista, setLista] = useState([]);
  const [ver, setVer] = useState({});
  const [rotulo, setRotulo] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");

  const carregar = async () => {
    const r = await fetch(`/api/fin/senhas?u=${user.id}`);
    const d = await r.json().catch(() => []);
    setLista(Array.isArray(d) ? d : []);
  };
  useEffect(() => { carregar(); }, []);

  const add = async () => {
    setErro("");
    const r = await fetch("/api/fin/senhas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, rotulo, senha }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setErro(d.error || "Erro ao salvar.");
    setRotulo(""); setSenha(""); carregar();
  };
  const del = async (s) => {
    if (!(await confirmar(`Excluir a senha "${s.rotulo}"?`))) return;
    await fetch(`/api/fin/senhas/${s.id}?u=${user.id}`, { method: "DELETE" });
    carregar();
  };

  return (
    <div className="max-w-2xl">
      <div className="text-sm mb-4" style={{ color: C.sub }}>
        Ao enviar um PDF protegido, o sistema testa estas senhas automaticamente. Se nenhuma servir, ele pede a senha na hora.
      </div>
      <div className="rounded-xl p-4 mb-4 flex flex-wrap gap-2 items-end" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex-1" style={{ minWidth: 200 }}>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Descrição</div>
          <input value={rotulo} onChange={(e) => setRotulo(e.target.value)} placeholder="EX.: C6 · FATURA" className="w-full px-3 py-2 rounded-lg text-sm uppercase" style={{ border: `1px solid ${C.line}` }} />
        </div>
        <div style={{ width: 200 }}>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Senha</div>
          <input value={senha} onChange={(e) => setSenha(e.target.value)} type="password" className="w-full px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }} />
        </div>
        <button onClick={add} className="ce-bt ce-bt-p flex items-center gap-1 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>
          <Plus size={15} /> Adicionar
        </button>
        {erro && <div className="w-full text-xs" style={{ color: C.red }}>{erro}</div>}
      </div>
      <div className="rounded-xl overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>   {/* v994 — tabela */}
        <table className="w-full text-sm">
          <thead className="text-xs" style={THEAD}><tr><th className="px-4 py-2 text-left font-semibold">Rótulo</th><th className="px-3 py-2 text-left font-semibold">Senha</th><th className="px-3 py-2" /></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={3} className="p-4 text-sm" style={{ color: C.sub }}>Nenhuma senha cadastrada.</td></tr>}
            {lista.map((s) => (
              <tr key={s.id} style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="px-4 py-2.5 font-medium"><span className="inline-flex items-center gap-2"><KeyRound size={15} style={{ color: C.accent }} />{s.rotulo}</span></td>
                <td className="px-3 py-2.5 font-mono" style={{ color: C.sub }}>{ver[s.id] ? s.senha : "••••••"}</td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  <button onClick={() => setVer((v) => ({ ...v, [s.id]: !v[s.id] }))} className="mr-3" style={{ color: C.sub }}>{ver[s.id] ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                  <button onClick={() => del(s)} style={{ color: C.sub }}><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ======================================================================
   IDENTIFICAÇÃO DE LANÇAMENTOS (conta-caixa)
   ====================================================================== */
const ROXO = "#3D6799";
const brl = (n) => (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dBR = (iso) => (iso ? iso.split("-").reverse().join("/") : "");
const normC = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const sugerirTermoC = (h) => normC(h).replace(/\b\d{2} \d{2}( \d{2,4})?\b/g, " ").replace(/\b\d+\b/g, " ").replace(/\s+/g, " ").trim();
const corConta = (conta) => !conta ? C.text : conta.codigo[0] === "1" ? C.green : conta.codigo[0] === "2" ? C.red : ROXO;
const corValor = (v) => (v < 0 ? C.red : C.blue);
const api = async (url, method, body) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Erro");
  return d;
};

function Identificacao({ user, comp, setComp, contaInicial, ano, grupoDre, nomeGrupoDre }) {
  const anual = !!ano;
  const gruposDre = useMemo(() => new Set(String(grupoDre || "").split(",").filter(Boolean)), [grupoDre]);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [agrupar, setAgrupar] = useState(anual || grupoDre ? "conta" : "banco");
  const [fBanco, setFBanco] = useState("");
  const [fConta, setFConta] = useState(contaInicial ? String(contaInicial) : "");
  const [semPar, setSemPar] = useState(null);   // v945 — Casar contas: ids da conciliação sem par (valor igual, sinal trocado)
  const [periodo, setPeriodo] = useState(() => periodoPadrao(comp, ano));
  const [soGrupo, setSoGrupo] = useState(false);
  const [fStatus, setFStatus] = useState("todos");
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState(new Set());
  const [fechados, setFechados] = useState(() => new Set());   // v295 — contas caixa recolhidas (só o total)
  const [modal, setModal] = useState(null); // {tipo:'identificar'|'editar'|'novo'|'desmembrar', itens|lanc}
  const [aviso, setAviso] = useState("");
  const [lendo, setLendo] = useState(false);
  const [ord, setOrd] = useState({ k: "data", dir: 1 });
  const ordenarPor = (k) => setOrd((o) => (o.k === k ? { k, dir: -o.dir } : { k, dir: 1 }));

  // v210 — identificação do ano: se o período sair do ano, carrega os meses do período (de/ate)
  const periodoRef = useRef(periodo); periodoRef.current = periodo;
  const [carregado, setCarregado] = useState(null);   // { de: AAAA-MM, ate: AAAA-MM } já carregado
  const carregar = async () => {
    setErro("");
    try {
      const pe = periodoRef.current || {};
      const fora = anual && pe.de && pe.ate && (pe.de.slice(0, 4) !== String(ano) || pe.ate.slice(0, 4) !== String(ano));
      const q = fora ? `de=${pe.de}&ate=${pe.ate}` : anual ? `ano=${ano}` : `competencia=${comp}`;
      if (anual) setCarregado(fora ? { de: pe.de.slice(0, 7), ate: pe.ate.slice(0, 7) } : { de: `${ano}-01`, ate: `${ano}-12` });
      const r = await fetch(`/api/fin/lancamentos?u=${user.id}&${q}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Erro ao carregar.");
      setDados(d);
    } catch (e) { setErro(e.message); }
  };
  useEffect(() => { setDados(null); setSel(new Set()); const pd = periodoPadrao(comp, ano); periodoRef.current = pd; setPeriodo(pd); carregar(); }, [comp, ano]);
  // período fora dos meses carregados → busca de novo (com uma pequena espera enquanto digita)
  useEffect(() => {
    if (!anual || !carregado || !/^\d{4}-\d{2}-\d{2}$/.test(periodo.de || "") || !/^\d{4}-\d{2}-\d{2}$/.test(periodo.ate || "")) return;
    if (periodo.de.slice(0, 7) >= carregado.de && periodo.ate.slice(0, 7) <= carregado.ate) return;
    const t = setTimeout(() => carregar(), 600);
    return () => clearTimeout(t);
  }, [periodo.de, periodo.ate]);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(""), 5000); return () => clearTimeout(t); }, [aviso]);

  const contasById = useMemo(() => Object.fromEntries((dados?.contas || []).map((c) => [c.id, c])), [dados]);
  const bancos = useMemo(() => [...new Set((dados?.lancamentos || []).map((l) => l.banco))].sort(), [dados]);

  const visiveis = useMemo(() => {
    if (!dados) return [];
    const b = normC(busca);
    return dados.lancamentos.filter((l) => {
      if (l.desmembrado || l.substituido) return false;
      if (fBanco && l.banco !== fBanco) return false;
      if (fConta === "_sem" ? l.contaId : fConta && String(l.contaId) !== fConta) return false;
      if (fStatus === "pend" && l.contaId) return false;
      if (fStatus === "ok" && !l.contaId) return false;
      if (periodo.de && l.data < periodo.de) return false;
      if (periodo.ate && l.data > periodo.ate) return false;
      if (soGrupo && gruposDre.size && !gruposDre.has(contasById[l.contaId]?.grupoDre)) return false;
      if (b && !normC(`${l.historico} ${l.identificacao || ""} ${l.documento || ""} ${brl(l.valor)} ${contasById[l.contaId]?.nome || ""}`).includes(b)) return false;
      return true;
    });
  }, [dados, fBanco, fConta, fStatus, busca, contasById, periodo, soGrupo, gruposDre]);
  useEffect(() => { setSemPar(null); }, [dados, fBanco, fConta, fStatus, busca, periodo]);   // v945 — filtro mudou: refaz o casamento

  const grupos = useMemo(() => {
    const m = new Map();
    const chave = (l) => agrupar === "banco" ? l.banco : (l.contaId ? contasById[l.contaId]?.codigo : "~");
    for (const l of visiveis) { const k = chave(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
    const doGrupo = (k) => {
      if (!gruposDre.size || agrupar !== "conta" || k === "~") return false;
      const c = (dados.contas || []).find((x) => x.codigo === k);
      return !!c && gruposDre.has(c.grupoDre);
    };
    const ks = [...m.keys()].sort((a, b) => {
      const ga = doGrupo(a), gb = doGrupo(b);
      if (ga !== gb) return ga ? -1 : 1;                  // o que compõe o card clicado sobe
      return a === "~" ? -1 : b === "~" ? 1 : a.localeCompare(b);
    });
    return ks.map((k) => {
      const chaveOrd = (l) => ord.k === "banco" ? l.banco : ord.k === "historico" ? l.historico : ord.k === "descricao" ? (contasById[l.contaId]?.nome || "") : ord.k === "valor" ? l.valor : l.data;
      const base = (a, b) => a.data.localeCompare(b.data) || (a.arquivoId || 0) - (b.arquivoId || 0) || a.ordem - b.ordem || a.id - b.id;
      const itens = m.get(k).slice().sort((a, b) => {
        const va = chaveOrd(a), vb = chaveOrd(b);
        const c = typeof va === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
        return c * ord.dir || base(a, b);
      });
      const conta = agrupar === "conta" && k !== "~" ? (dados.contas.find((c) => c.codigo === k)) : null;
      const titulo = agrupar === "banco" ? k : k === "~" ? "A IDENTIFICAR" : `${conta.codigo} · ${conta.nome}`;
      const inicial = agrupar === "banco" && !fConta && fStatus === "todos" && !busca ? (dados.saldos[k] || 0) : 0;
      return { k, titulo, conta, itens, inicial, doGrupo: doGrupo(k) };
    });
  }, [visiveis, agrupar, contasById, dados, fConta, fStatus, busca, ord, gruposDre]);

  const tot = useMemo(() => {
    const ls = (dados?.lancamentos || []).filter((l) => !l.desmembrado && !l.substituido);
    const conc = (dados?.contas || []).find((c) => c.codigo === "3000000");
    return {
      n: ls.length,
      pend: ls.filter((l) => !l.contaId).length,
      ent: ls.filter((l) => l.valor > 0 && !(conc && l.contaId === conc.id)).reduce((a, l) => a + l.valor, 0),
      sai: ls.filter((l) => l.valor < 0 && !(conc && l.contaId === conc.id)).reduce((a, l) => a + l.valor, 0),
      conc: conc ? ls.filter((l) => l.contaId === conc.id).reduce((a, l) => a + l.valor, 0) : 0,
      temConc: conc ? ls.some((l) => l.contaId === conc.id) : false,
    };
  }, [dados]);

  const somaSel = useMemo(() => visiveis.filter((l) => sel.has(l.id)).reduce((a, l) => a + l.valor, 0), [sel, visiveis]);
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleGrupo = (g) => setSel((s) => { const n = new Set(s); const todos = g.itens.every((l) => n.has(l.id)); g.itens.forEach((l) => (todos ? n.delete(l.id) : n.add(l.id))); return n; });

  const lerPendentes = async () => {
    setLendo(true);
    try {
      const d = await api("/api/fin/processar", "POST", { usuarioId: user.id, competencia: comp });
      const n = d.arquivos.reduce((a, x) => a + (x.n || 0), 0);
      const falhas = d.arquivos.filter((x) => x.ok === false);
      const conf = d.conferencia || [];
      setAviso(`${d.arquivos.length} arquivo(s) lido(s) · ${n} itens${conf.length ? ` · conferência: ${conf.filter((c) => c.ok).length} ok, ${conf.filter((c) => !c.ok).length} com crítica` : ""}${falhas.length ? ` · ${falhas.length} com erro` : ""}`);
    } catch (e) { alerta(e.message); }
    setLendo(false);
    carregar();
  };

  const aplicarPalavras = async () => {
    setLendo(true);
    try { const d = await api("/api/fin/regras/aplicar", "POST", { usuarioId: user.id, competencia: comp }); setAviso(d.identificados ? `${d.identificados} lançamento(s) identificados por palavra-chave` : "Nenhuma palavra-chave casou com os lançamentos pendentes."); }
    catch (e) { alerta(e.message); }
    setLendo(false); carregar();
  };

  const excluir = async (l) => {
    const msg = l.paiId ? "Excluir uma parte desfaz o desmembramento inteiro. Continuar?" : `Excluir o lançamento "${l.historico}"?`;
    if (!(await confirmar(msg))) return;
    await fetch(`/api/fin/lancamentos/${l.id}?u=${user.id}`, { method: "DELETE" });
    carregar();
  };
  const excluirSel = async () => {
    if (!(await confirmar(`Excluir ${sel.size} lançamento(s)?`))) return;
    for (const id of sel) await fetch(`/api/fin/lancamentos/${id}?u=${user.id}`, { method: "DELETE" });
    setSel(new Set()); carregar();
  };
  // v946 — tira a conta dos selecionados: voltam para "a identificar"
  const removerIdent = async () => {
    const ids = visiveis.filter((l) => sel.has(l.id) && l.contaId).map((l) => l.id);
    if (!ids.length || !(await confirmar(`Remover a identificação de ${ids.length} lançamento(s)? Eles voltam para "a identificar".`))) return;
    try {
      const j = await api("/api/fin/lancamentos/identificar", "POST", { usuarioId: user.id, ids, remover: true });
      setAviso(`${j.removidos} lançamento(s) voltaram para "a identificar".`);
    } catch (e) { setAviso(e.message); }
    setSel(new Set()); carregar();
  };

  const Th = ({ children, right, w, k }) => (
    <th className="px-2 py-2 text-[11px] font-bold uppercase tracking-wide" onClick={k ? () => ordenarPor(k) : undefined}
      style={{ color: ord.k === k ? C.accent : C.navy, textAlign: right ? "right" : "left", width: w, whiteSpace: "nowrap", cursor: k ? "pointer" : "default", userSelect: "none" }}>
      <span className="inline-flex items-center gap-1" style={{ flexDirection: right ? "row-reverse" : "row" }}>
        {children}
        {k && (ord.k === k ? (ord.dir > 0 ? <ChevronUp size={12} /> : <ChevronDown size={12} />) : <ArrowUpDown size={11} style={{ opacity: 0.35 }} />)}
      </span>
    </th>
  );
  const sel2 = { border: `1px solid ${C.line}`, background: C.panel, color: C.text };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        {anual
          ? <div className="px-3 py-2 rounded-lg font-semibold" style={{ border: `1px solid ${C.line}`, background: C.panel }}>Ano {ano}</div>
          : <SeletorMes comp={comp} setComp={setComp} />}
        {dados?.arquivosPendentes > 0 && (
          <button onClick={lerPendentes} disabled={lendo} className="ce-bt ce-bt-p flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold" style={{ background: C.navy, color: "#fff" }}>
            {lendo ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Ler {dados.arquivosPendentes} arquivo(s) pendente(s)
          </button>
        )}
        <button onClick={() => setModal({ tipo: "novo" })} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent, background: C.panel }}>
          <Plus size={15} /> Lançamento
        </button>
        {tot.pend > 0 && (
          <button onClick={aplicarPalavras} disabled={lendo} className="flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.line}`, color: C.text, background: C.panel }}>
            <Wand2 size={15} style={{ color: C.accent }} /> Aplicar palavras-chave
          </button>
        )}
        {dados && (
          <button onClick={() => setModal({ tipo: "ia" })} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold" style={{ background: C.navy, color: "#fff" }}>
            <Sparkles size={15} style={{ color: C.accent }} /> Análise profunda
          </button>
        )}
        {dados && (
          <div className="flex flex-wrap gap-2 ml-auto">
            <Pilula cor={C.text} bg={C.panel2} txt={`${tot.n} lançamentos`} />
            {(() => {
              const pf = dados.lancamentos.filter((l) => l.substituido && String(l.substGrupo || "").startsWith("PAGFAT|"));
              return pf.length > 0 && (
                <span title={pf.map((l) => `${l.data.split("-").reverse().join("/")} · ${l.banco} · ${l.historico} · R$ ${brl(l.valor)} = fatura ${l.substGrupo.slice(7)}`).join("\n")}>
                  <Pilula cor={C.blue} bg={C.blueSoft} txt={`${pf.length} pagamento(s) de fatura desconsiderado(s)`} />
                </span>
              );
            })()}
            <Pilula cor={tot.pend ? C.accent : C.green} bg={tot.pend ? C.accentSoft : C.greenSoft} txt={tot.pend ? `${tot.pend} a identificar` : "Tudo identificado"} />
            <Pilula cor={C.blue} bg={C.blueSoft} txt={`Entradas R$ ${brl(tot.ent)}`} />
            <Pilula cor={C.red} bg={C.redSoft} txt={`Saídas R$ ${brl(tot.sai)}`} />
            {tot.temConc && <Pilula cor={Math.abs(tot.conc) < 0.005 ? C.green : C.red} bg={Math.abs(tot.conc) < 0.005 ? C.greenSoft : C.redSoft} txt={`Conciliação R$ ${brl(tot.conc)}`} />}
          </div>
        )}
      </div>

      {!anual && dados && <Conferencia user={user} comp={comp} dados={dados} onMudou={carregar} setAviso={setAviso} />}
      {!anual && dados && <OrigensLanc user={user} comp={comp} dados={dados} onMudou={carregar} />}

      {dados?.ajusteCartaoBB && (
        <div className="rounded-lg px-4 py-3 mb-3 text-sm" style={{ background: C.blueSoft, color: C.blue }}>
          <div className="flex items-start gap-2">
            <CreditCard size={15} className="shrink-0 mt-0.5" />
            <div>
              <b>Cartão de crédito BB saiu de "pgto dívidas bancárias".</b>{" "}
              {dados.ajusteCartaoBB.descartados} lançamento(s) desconsiderado(s)
              {dados.ajusteCartaoBB.valorDescartado ? ` · R$ ${brl(dados.ajusteCartaoBB.valorDescartado)}` : ""}.
              {dados.ajusteCartaoBB.estornosAbertos > 0 && (
                <> {dados.ajusteCartaoBB.estornosAbertos} estorno(s) voltaram para "a identificar".</>
              )}
              {dados.ajusteCartaoBB.regrasDesligadas?.length > 0 && (
                <> Palavra(s)-chave desligada(s): {dados.ajusteCartaoBB.regrasDesligadas.join(" · ")}.</>
              )}
              {dados.ajusteCartaoBB.outrosLancamentos > 0 && (
                <div className="mt-1" style={{ color: C.yellow }}>
                  Há {dados.ajusteCartaoBB.outrosLancamentos} lançamento(s) de cartão em dívidas bancárias de
                  outro(s) banco(s) ({dados.ajusteCartaoBB.outrosBancos.join(", ")}), somando
                  R$ {brl(dados.ajusteCartaoBB.valorOutros)}. Não mexi neles — me avise se quiser o mesmo tratamento.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {gruposDre.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg px-4 py-2.5 mb-3 text-sm" style={{ background: C.accentSoft, color: C.text }}>
          <PieIco size={15} style={{ color: C.accent }} />
          <span>
            Veio de <b>{nomeGrupoDre || grupoDre}</b> da DRE — as contas-caixa desse grupo estão no topo da lista.
          </span>
          <button onClick={() => setSoGrupo((v) => !v)} className="ml-auto px-3 py-1 rounded text-xs font-semibold"
            style={{ background: soGrupo ? "#E9EDF3" : C.panel, color: C.navy, border: `1px solid ${C.accent}` }}>
            {soGrupo ? "Mostrando só este grupo" : "Mostrar só este grupo"}
          </button>
        </div>
      )}

      {/* filtros */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="flex items-center rounded-lg px-2" style={sel2}>
          <Search size={14} style={{ color: C.sub }} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar histórico, valor…" className="px-2 py-1.5 text-sm" style={{ outline: "none", width: 220 }} />
        </div>
        <div className="flex items-center gap-1 rounded-lg px-2 py-1" style={sel2}>
          <CalendarRange size={14} style={{ color: C.sub }} />
          <input type="date" value={periodo.de} onChange={(e) => setPeriodo((x) => ({ ...x, de: e.target.value }))}
            className="text-sm" style={{ outline: "none", border: "none", background: "transparent" }} />
          <span style={{ color: C.sub }}>a</span>
          <input type="date" value={periodo.ate} onChange={(e) => setPeriodo((x) => ({ ...x, ate: e.target.value }))}
            className="text-sm" style={{ outline: "none", border: "none", background: "transparent" }} />
          {(() => { const pd = periodoPadrao(comp, ano); return (periodo.de !== pd.de || periodo.ate !== pd.ate) ? (
            <button onClick={() => setPeriodo(pd)} title="Voltar ao período inteiro" style={{ color: "#001E41" }}><Undo2 size={13} /></button>
          ) : null; })()}
        </div>
        <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm" style={sel2}>
          <option value="todos">Todos</option><option value="pend">A identificar</option><option value="ok">Identificados</option>
        </select>
        <select value={fBanco} onChange={(e) => setFBanco(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm" style={sel2}>
          <option value="">Todos os bancos</option>{bancos.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select value={fConta} onChange={(e) => setFConta(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm" style={{ ...sel2, maxWidth: 260 }}>
          <option value="">Todas as contas</option><option value="_sem">— sem conta —</option>
          {(dados?.contas || []).map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nome}</option>)}
        </select>
        {(() => {
          // v945 — conta CONCILIAÇÃO selecionada: casa entradas e saídas de mesmo valor (por ordem de data); o que sobra fica amarelo
          const cc = (dados?.contas || []).find((c) => String(c.id) === fConta);
          if (!cc || cc.codigo !== "3000000") return null;
          const casar = () => {
            if (semPar) { setSemPar(null); return; }
            const b = new Map();
            for (const l of visiveis) {
              const k = Math.round(Math.abs(l.valor) * 100);
              if (!b.has(k)) b.set(k, { p: [], n: [] });
              (l.valor > 0 ? b.get(k).p : b.get(k).n).push(l);
            }
            const sobra = new Set();
            for (const { p, n } of b.values()) {
              const ord = (a, x) => String(a.data).localeCompare(String(x.data));
              p.sort(ord); n.sort(ord);
              const q = Math.min(p.length, n.length);
              [...p.slice(q), ...n.slice(q)].forEach((l) => sobra.add(l.id));
            }
            setSemPar(sobra);
            setAviso(sobra.size ? `${sobra.size} lançamento(s) da conciliação sem par (em amarelo) · R$ ${brl(visiveis.filter((l) => sobra.has(l.id)).reduce((a, l) => a + l.valor, 0))}` : "Todas as contas da conciliação têm par.");
          };
          return (
            <button onClick={casar} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold ml-auto"
              style={semPar ? { background: C.yellowSoft, color: C.yellow, border: `1px solid ${C.yellow}` } : { background: C.navy, color: "#fff" }}>
              <ArrowLeftRight size={14} /> {semPar ? `Sem par: ${semPar.size} · limpar` : "Casar contas"}
            </button>
          );
        })()}
        <div className={`flex rounded-lg overflow-hidden ${(dados?.contas || []).some((c) => String(c.id) === fConta && c.codigo === "3000000") ? "" : "ml-auto"}`} style={{ border: `1px solid ${C.line}` }}>
          {[["banco", "Por banco"], ["conta", "Por conta-caixa"]].map(([k, t]) => (
            <button key={k} onClick={() => setAgrupar(k)} className="px-3 py-1.5 text-sm" style={{ background: agrupar === k ? "#E9EDF3" : C.panel, color: agrupar === k ? "#001E41" : C.sub }}>{t}</button>
          ))}
        </div>
      </div>

      {sel.size > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 mb-3 rounded-lg sticky top-0 z-10" style={{ background: C.navy, color: "#fff" }}>
          <div className="text-sm font-semibold">{sel.size} selecionado(s) · R$ {brl(somaSel)}</div>
          <button onClick={() => setModal({ tipo: "identificar", itens: visiveis.filter((l) => sel.has(l.id)) })} className="ce-bt flex items-center gap-1 px-3 py-1 rounded text-sm font-semibold" style={{ background: C.green }}>
            <Tag size={14} /> Identificar
          </button>
          {visiveis.some((l) => sel.has(l.id) && l.contaId) && (
            <button onClick={removerIdent} className="flex items-center gap-1 px-3 py-1 rounded text-sm" style={{ background: "rgba(255,255,255,.12)" }}><Undo2 size={14} /> Remover identificação</button>
          )}
          <button onClick={excluirSel} className="flex items-center gap-1 px-3 py-1 rounded text-sm" style={{ background: "rgba(255,255,255,.12)" }}><Trash2 size={14} /> Excluir</button>
          <button onClick={() => setSel(new Set())} className="ml-auto text-sm opacity-80">Limpar seleção</button>
        </div>
      )}

      {aviso && <div className="p-3 rounded-lg mb-3 text-sm" style={{ background: C.greenSoft, color: C.green }}>{aviso}</div>}
      {erro && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!dados && !erro && <div style={{ color: C.sub }}>Carregando…</div>}
      {dados && dados.lancamentos.length === 0 && (
        <div className="p-6 rounded-xl text-sm" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.sub }}>
          Nenhum lançamento em {nomeComp(comp)}. Envie os extratos na aba <b>Importação mensal</b>{dados.arquivosPendentes ? " ou clique em “Ler extratos pendentes”." : "."}
        </div>
      )}

      {dados && grupos.length > 0 && (
        <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 960 }}>
            <thead style={{ borderBottom: `2px solid ${C.line}` }}>
              <tr>
                <th style={{ width: 28 }} />
                <Th w={130} k="banco">Banco</Th><Th w={86} k="data">Data</Th><Th k="historico">Histórico</Th>
                <Th w={200} k="descricao">Descrição</Th><Th right w={100} k="valor">Valor</Th><Th right w={105}>Saldo</Th><th style={{ width: 128 }} />
              </tr>
            </thead>
            {grupos.map((g) => {
              let saldo = g.inicial;
              const soma = g.itens.reduce((a, l) => a + l.valor, 0);
              const fechado = fechados.has(g.k);
              return (
                <tbody key={g.k}>
                  <tr style={{ background: C.panel2, borderTop: `1px solid ${C.line}` }}>
                    <td className="px-2 py-2"><input type="checkbox" checked={g.itens.every((l) => sel.has(l.id))} onChange={() => toggleGrupo(g)} /></td>
                    <td colSpan={fechado ? 4 : 4} className="px-2 py-2 font-bold" style={{ color: g.k === "~" ? C.accent : C.navy }}>
                      {/* v295 — setinha: recolhe os lançamentos e deixa só o total da conta caixa */}
                      <button onClick={() => setFechados((x) => { const n = new Set(x); n.has(g.k) ? n.delete(g.k) : n.add(g.k); return n; })}
                        title={fechado ? "Mostrar lançamentos" : "Esconder lançamentos (só o total)"} className="inline-flex items-center mr-1 align-middle" style={{ color: C.sub }}>
                        {fechado ? <ChevR size={15} /> : <ChevronDown size={15} />}
                      </button>
                      {g.titulo} <span className="font-normal" style={{ color: C.sub }}>· {g.itens.length} lanç.{fechado ? "" : ` · soma R$ ${brl(soma)}`}</span>
                    </td>
                    {fechado ? <>
                      <td className="px-2 py-2 text-right font-bold" style={{ color: corValor(soma) }}>{brl(soma)}</td>
                      <td className="px-2 py-2 text-right font-bold" style={{ color: corValor(g.inicial + soma) }} title={`saldo anterior ${brl(g.inicial)}`}>{brl(g.inicial + soma)}</td>
                    </> : <>
                      <td className="px-2 py-2 text-right font-semibold" style={{ color: C.sub }}>SALDO ANTERIOR</td>
                      <td className="px-2 py-2 text-right font-bold">{brl(g.inicial)}</td>
                    </>}
                    <td />
                  </tr>
                  {!fechado && g.itens.map((l) => {
                    saldo += l.valor;
                    const conta = l.contaId ? contasById[l.contaId] : null;
                    const cor = corConta(conta);
                    return (
                      <tr key={l.id} style={{ borderTop: `1px solid ${C.line}`, background: sel.has(l.id) ? C.accentSoft : semPar?.has(l.id) ? "#FEF3C7" : undefined, boxShadow: conta ? undefined : `inset 3px 0 0 ${C.accent}` }}>
                        <td className="px-2 py-1.5"><input type="checkbox" checked={sel.has(l.id)} onChange={() => toggle(l.id)} /></td>
                        <td className="px-2 py-1.5 font-semibold" style={{ color: cor }}>{l.banco}</td>
                        <td className="px-2 py-1.5" style={{ color: cor }}>{dBR(l.data)}</td>
                        <td className="px-2 py-1.5" style={{ color: cor }} title={l.documento ? `Documento ${l.documento}` : undefined}>
                          <span style={{ fontSize: 11 }}>{l.historico}</span>
                          {l.origem === "PARTE" && <span className="ml-1 px-1 rounded text-[10px]" style={{ background: C.panel2, color: C.sub }}>parte</span>}
                          {l.origem === "DETALHE" && <span className="ml-1 px-1 rounded text-[10px]" style={{ background: C.blueSoft, color: C.blue }}>detalhe</span>}
                          {l.origem === "HISTORICO" && <span className="ml-1 px-1 rounded text-[10px]" style={{ background: C.blueSoft, color: C.blue }}>histórico</span>}
                          {l.origem === "MANUAL" && <span className="ml-1 px-1 rounded text-[10px]" style={{ background: C.panel2, color: C.sub }}>manual</span>}
                          {l.identificadoPor === "REGRA" && <Wand2 size={11} className="inline ml-1" style={{ color: C.sub }} title="Identificado por palavra-chave" />}
                          {l.identificacao && <div className="text-[10px]" style={{ color: C.sub }}>{l.identificacao}</div>}
                        </td>
                        <td className="px-2 py-1.5 font-semibold" style={{ color: cor }} title={conta ? conta.codigo : undefined}>{conta?.nome || <span style={{ color: C.accent }}>A IDENTIFICAR</span>}</td>
                        <td className="px-2 py-1.5 text-right font-semibold" style={{ color: corValor(l.valor) }}>{brl(l.valor)}</td>
                        <td className="px-2 py-1.5 text-right" style={{ color: corValor(saldo) }}>{brl(saldo)}</td>
                        <td className="px-2 py-1">
                          <div className="flex justify-end gap-1">
                            <IconBtn t="Desmembrar" onClick={() => setModal({ tipo: "desmembrar", lanc: l })} disabled={!!l.paiId}><Scissors size={13} /></IconBtn>
                            <IconBtn t="Editar" onClick={() => setModal({ tipo: "editar", lanc: l })}><Pencil size={13} /></IconBtn>
                            <IconBtn t="Excluir" onClick={() => excluir(l)}><Trash2 size={13} /></IconBtn>
                            <button title="Identificar" onClick={() => setModal({ tipo: "identificar", itens: [l] })}
                              className="flex items-center justify-center rounded" style={{ width: 26, height: 26, background: conta ? C.panel2 : C.green, color: conta ? C.green : "#fff" }}>
                              <Tag size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      )}

      {modal?.tipo === "ia" && (
        <AnaliseIAModal user={user} comp={comp} contas={dados.contas.filter((c) => c.ativo)} todas={dados.contas}
          onClose={(mudou) => { setModal(null); if (mudou) carregar(); }} />
      )}
      {modal?.tipo === "identificar" && (
        <IdentificarModal user={user} itens={modal.itens} contas={dados.contas.filter((c) => c.ativo)}
          onClose={() => setModal(null)}
          onSalvo={(d) => { setModal(null); setSel(new Set()); setAviso(`${d.atualizados} identificado(s)${d.regras ? ` · ${d.regras} palavra(s)-chave salva(s)` : ""}${d.porRegra ? ` · +${d.porRegra} identificado(s) por elas` : ""}`); carregar(); }} />
      )}
      {(modal?.tipo === "editar" || modal?.tipo === "novo") && (
        <EditarLancModal user={user} comp={comp} lanc={modal.lanc} bancos={bancos} contas={dados?.contas || []}
          onClose={() => setModal(null)} onSalvo={() => { setModal(null); carregar(); }} />
      )}
      {modal?.tipo === "desmembrar" && (
        <DesmembrarModal user={user} lanc={modal.lanc} contas={dados.contas.filter((c) => c.ativo)}
          onClose={() => setModal(null)} onSalvo={() => { setModal(null); carregar(); }} />
      )}
    </div>
  );
}

/* ---------- v753 — de onde vêm os lançamentos do mês (documento de outro mês, parcial, sem documento) ---------- */
function OrigensLanc({ user, comp, dados, onMudou }) {
  const [aberto, setAberto] = useState(false);
  const os = dados.origens || [];
  const fora = os.filter((o) => o.arquivoId && (o.parcial || o.competencia !== comp));
  if (!os.length) return null;
  const excluir = async (o) => {
    if (!(await confirmar(`Excluir o documento ${o.nome}${o.competencia !== comp ? ` (de ${o.competencia})` : ""}?\nTodos os lançamentos lidos dele saem, de todos os meses (e da DRE).`))) return;
    const r = await fetch(`/api/fin/arquivos/${o.arquivoId}?u=${user.id}`, { method: "DELETE" });
    if (!r.ok) alerta((await r.json().catch(() => ({}))).error || "Não foi possível excluir.");
    onMudou?.();
  };
  return (
    <div className="rounded-lg mb-3 text-sm" style={{ background: C.panel, border: `1px solid ${fora.length ? C.accent : C.line}` }}>
      <button onClick={() => setAberto((v) => !v)} className="w-full text-left px-3 py-2 flex items-center gap-2">
        <FileText size={14} style={{ color: C.accent }} />
        <b>Origem dos lançamentos do mês</b>
        <span style={{ color: C.sub }}>· {os.length} origem(ns){fora.length ? ` · ${fora.length} documento(s) parcial(is) ou de outro mês` : ""}</span>
        <span className="ml-auto text-xs" style={{ color: C.sub }}>{aberto ? "fechar" : "ver"}</span>
      </button>
      {aberto && <div className="px-3 pb-2">
        {os.map((o) => <div key={o.arquivoId || 0} className="flex items-center gap-2 py-1" style={{ borderTop: `1px solid ${C.line}` }}>
          <span className="flex-1 truncate">{o.nome}{o.banco ? <span style={{ color: C.sub }}> · {o.banco}{o.documento ? ` ${o.documento}` : ""}</span> : null}</span>
          {o.arquivoId && o.competencia !== comp && <span className="text-xs px-1.5 rounded" style={{ background: C.accentSoft, color: C.accent }}>documento de {o.competencia}</span>}
          {o.enviadoEm && <span className="text-xs whitespace-nowrap" style={{ color: C.sub }} title={o.enviadoPor ? `enviado por ${o.enviadoPor}` : ""}>enviado em {dataHora(o.enviadoEm)}{o.enviadoPor ? ` · ${o.enviadoPor.split(" ")[0]}` : ""}</span>}
          {o.parcial && <span className="text-xs px-1.5 rounded" style={{ background: C.panel2, color: C.sub }}>parcial</span>}
          <span className="text-xs" style={{ color: C.sub }}>{o.n} lanç.</span>
          {o.arquivoId && podeImportar(user, "docsFinanceiros") && <button onClick={() => excluir(o)} title="Excluir o documento e os lançamentos dele" style={{ color: C.red }}><Trash2 size={14} /></button>}
        </div>)}
      </div>}
    </div>
  );
}

/* ---------- Conferência: detalhamentos x consolidados do extrato ---------- */
function Conferencia({ user, comp, dados, onMudou, setAviso }) {
  const [aberto, setAberto] = useState(false);
  const [vinc, setVinc] = useState(null); // grupo para vínculo manual
  const porId = useMemo(() => Object.fromEntries(dados.lancamentos.map((l) => [l.id, l])), [dados]);
  const conf = dados.conferencia || [];
  const ok = conf.filter((c) => c.ok);
  const erros = conf.filter((c) => !c.ok && !c.aviso);
  const avisos = conf.filter((c) => !c.ok && c.aviso);
  const consol = (dados.consolidados || []).map((c) => ({ ...c, l: porId[c.id] })).filter((c) => c.l);
  const leitura = dados.leitura || [];
  if (!conf.length && !consol.length && !leitura.length) return null;
  const problemas = erros.length + consol.length + leitura.length;

  const acao = async (body, msg) => {
    try { await api("/api/fin/conciliar", "POST", { usuarioId: user.id, competencia: comp, ...body }); if (msg) setAviso(msg); onMudou(); }
    catch (e) { alerta(e.message); }
  };
  const conferido = async (l) => { await api(`/api/fin/lancamentos/${l.id}`, "PATCH", { usuarioId: user.id, revisado: true }); onMudou(); };

  return (
    <div className="rounded-xl mb-4" style={{ background: C.panel, border: `1px solid ${problemas ? "#F5C2BD" : C.line}` }}>
      <button onClick={() => setAberto((a) => !a)} className="w-full flex items-center gap-3 px-4 py-3 text-left">
        <ShieldCheck size={18} style={{ color: problemas ? C.red : C.green }} />
        <div className="flex-1">
          <div className="text-sm font-semibold">Conferência com o extrato</div>
          <div className="text-xs" style={{ color: C.sub }}>
            {leitura.length > 0 && <><b style={{ color: C.red }}>{leitura.length} arquivo(s) com leitura que não confere</b> · </>}
            {ok.length} detalhamento(s) conferido(s)
            {erros.length > 0 && <> · <b style={{ color: C.red }}>{erros.length} não bate(m)</b></>}
            {consol.length > 0 && <> · <b style={{ color: C.red }}>{consol.length} consolidado(s) sem detalhamento</b></>}
            {avisos.length > 0 && <> · {avisos.length} para o mês seguinte</>}
          </div>
        </div>
        <ChevR size={16} style={{ color: C.sub, transform: aberto ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
      </button>
      {aberto && (
        <div className="px-4 pb-4 flex flex-col gap-2">
          <div className="flex justify-end"><button onClick={() => acao({ acao: "refazer" }, "Conferência refeita.")} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy }}><RefreshCw size={12} /> Conferir de novo</button></div>
          {leitura.map((a) => (
            <div key={"l" + a.id} className="rounded-lg p-3 text-xs" style={{ background: C.redSoft }}>
              <div className="font-semibold" style={{ color: C.red }}>Leitura não confere · {a.banco} · {a.documento}</div>
              <div className="mt-0.5">{a.nome}: {a.msg}</div>
              <div className="mt-0.5" style={{ color: C.sub }}>Os lançamentos deste arquivo podem estar incompletos. Exclua e envie de novo na aba Importação; se persistir, o layout do banco mudou.</div>
            </div>
          ))}
          {erros.map((c) => (
            <div key={c.chave} className="rounded-lg p-3 text-xs" style={{ background: C.redSoft }}>
              <div className="font-semibold" style={{ color: C.red }}>{c.rotulo}</div>
              <div className="mt-0.5" style={{ color: C.text }}>{c.msg}</div>
              <button onClick={() => setVinc(c)} className="mt-2 flex items-center gap-1 px-2 py-1 rounded font-semibold" style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}` }}>
                <Link2 size={12} /> Vincular manualmente
              </button>
            </div>
          ))}
          {consol.map((c) => (
            <div key={c.id} className="rounded-lg p-3 text-xs flex items-start gap-3" style={{ background: C.yellowSoft }}>
              <div className="flex-1">
                <div className="font-semibold" style={{ color: C.yellow }}>Consolidado sem detalhamento · falta: {c.doc}</div>
                <div className="mt-0.5">{c.l.banco} · {dBR(c.l.data)} · {c.l.historico} · <b style={{ color: corValor(c.l.valor) }}>R$ {brl(c.l.valor)}</b></div>
              </div>
              <button onClick={() => conferido(c.l)} className="px-2 py-1 rounded font-semibold shrink-0" style={{ background: C.panel, border: `1px solid ${C.line}` }}>Marcar como conferido</button>
            </div>
          ))}
          {avisos.map((c) => (
            <div key={c.chave} className="rounded-lg p-3 text-xs" style={{ background: C.panel2 }}>
              <b>{c.rotulo}</b> · {c.msg}
            </div>
          ))}
          {ok.length > 0 && (
            <details className="text-xs mt-1">
              <summary className="cursor-pointer" style={{ color: C.sub }}>Ver {ok.length} conferido(s)</summary>
              <div className="mt-2 flex flex-col gap-1">
                {ok.map((c) => (
                  <div key={c.chave} className="flex items-center gap-2 rounded px-2 py-1" style={{ background: C.greenSoft }}>
                    <CheckCircle2 size={12} style={{ color: C.green }} className="shrink-0" />
                    <div className="flex-1"><b>{c.rotulo}</b> · {c.msg}</div>
                    {!/já detalhados|Sem valores/.test(c.msg) && (
                      <button onClick={async () => { if ((await confirmar("Desfazer esta troca? O lançamento consolidado volta para o extrato."))) acao({ acao: "desfazer", chave: c.chave }, "Troca desfeita."); }}
                        title="Desfazer" style={{ color: C.sub }}><Undo2 size={13} /></button>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      {vinc && <VinculoModal grupo={vinc} porId={porId} lancamentos={dados.lancamentos} onClose={() => setVinc(null)}
        onConfirmar={async (ids) => { setVinc(null); await acao({ acao: "forcar", chave: vinc.chave, ids }, "Vínculo manual feito."); }} />}
    </div>
  );
}

function VinculoModal({ grupo, porId, lancamentos, onClose, onConfirmar }) {
  const sinal = grupo.total >= 0 ? 1 : -1;
  const sugeridos = (grupo.candidatos || []).map((id) => porId[id]).filter((l) => l && !l.substituido);
  const [todos, setTodos] = useState(!sugeridos.length);
  const [sel, setSel] = useState(new Set());
  const lista = todos
    ? lancamentos.filter((l) => l.origem === "EXTRATO" && !l.substituido && !l.desmembrado && Math.sign(l.valor) === sinal)
    : sugeridos;
  const somaSel = lista.filter((l) => sel.has(l.id)).reduce((a, l) => a + l.valor, 0);
  const dif = Math.round((somaSel - grupo.total) * 100) / 100;
  const tg = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <Modal titulo="Vincular manualmente" icone={Link2} onClose={onClose} largura={760}>
      <div className="rounded-lg p-3 mb-3 text-xs" style={{ background: C.panel2 }}>
        <div className="font-semibold">{grupo.rotulo}</div>
        <div style={{ color: C.sub }}>Detalhamento soma <b style={{ color: corValor(grupo.total) }}>R$ {brl(grupo.total)}</b>. Escolha o(s) lançamento(s) do extrato que ele substitui.</div>
      </div>
      <label className="flex items-center gap-2 text-xs mb-2 cursor-pointer" style={{ color: C.sub }}>
        <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Mostrar todos os lançamentos do mês ({sinal < 0 ? "saídas" : "entradas"})
      </label>
      <div className="overflow-auto rounded-lg" style={{ maxHeight: 320, border: `1px solid ${C.line}` }}>
        {lista.length === 0 && <div className="p-3 text-xs" style={{ color: C.sub }}>Nenhum lançamento disponível.</div>}
        {lista.map((l) => (
          <label key={l.id} className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer" style={{ borderBottom: `1px solid ${C.panel2}`, background: sel.has(l.id) ? C.accentSoft : undefined }}>
            <input type="checkbox" checked={sel.has(l.id)} onChange={() => tg(l.id)} />
            <span style={{ width: 110, color: C.sub }}>{l.banco}</span><span style={{ width: 72, color: C.sub }}>{dBR(l.data)}</span>
            <span className="flex-1 truncate">{l.historico}</span>
            <span style={{ width: 90, textAlign: "right", color: corValor(l.valor), fontWeight: 600 }}>{brl(l.valor)}</span>
          </label>
        ))}
      </div>
      {sel.size > 0 && (
        <div className="text-xs mt-3" style={{ color: Math.abs(dif) < 0.005 ? C.green : C.yellow }}>
          Selecionado R$ {brl(somaSel)} · {Math.abs(dif) < 0.005 ? "bate exatamente ✓" : `diferença de R$ ${brl(dif)} será lançada à parte (sem conta) para você identificar`}
        </div>
      )}
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ background: C.panel2 }}>Cancelar</button>
        <button disabled={!sel.size} onClick={() => onConfirmar([...sel])} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff", opacity: sel.size ? 1 : 0.5 }}>Vincular</button>
      </div>
    </Modal>
  );
}

function IconBtn({ t, onClick, disabled, children }) {
  return (
    <button title={t} onClick={onClick} disabled={disabled} className="flex items-center justify-center rounded"
      style={{ width: 26, height: 26, border: `1px solid ${C.line}`, color: C.sub, background: C.panel, opacity: disabled ? 0.35 : 1 }}>{children}</button>
  );
}

function Modal({ titulo, icone: Ico, onClose, children, largura = 560 }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }}>
      <div className="rounded-xl w-full flex flex-col" style={{ background: C.panel, maxWidth: largura, maxHeight: "90vh" }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold flex items-center gap-2">{Ico && <Ico size={18} style={{ color: C.accent }} />} {titulo}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="overflow-auto p-5">{children}</div>
      </div>
    </div>
  );
}

// escolha de conta-caixa por código ou nome
function ContaPicker({ contas, value, onChange, autoFocus }) {
  const [q, setQ] = useState("");
  const [aberto, setAberto] = useState(false);
  const atual = contas.find((c) => c.id === value);
  const lista = useMemo(() => {
    const n = normC(q);
    return contas.filter((c) => !n || c.codigo.startsWith(n.replace(/\s/g, "")) || normC(c.nome).includes(n)).slice(0, 60);
  }, [q, contas]);
  return (
    <div className="relative">
      <input autoFocus={autoFocus} value={aberto ? q : atual ? `${atual.codigo} · ${atual.nome}` : q}
        onFocus={() => { setAberto(true); setQ(""); }} onBlur={() => setTimeout(() => setAberto(false), 150)}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && lista[0]) { onChange(lista[0].id); setAberto(false); e.target.blur(); } }}
        placeholder="Digite código ou nome da conta-caixa…" className="w-full px-3 py-2 rounded-lg text-sm"
        style={{ border: `1px solid ${C.line}`, color: atual && !aberto ? corConta(atual) : C.text, fontWeight: atual && !aberto ? 600 : 400 }} />
      {aberto && (
        <div className="absolute z-20 w-full mt-1 rounded-lg overflow-auto shadow-lg" style={{ background: C.panel, border: `1px solid ${C.line}`, maxHeight: 260 }}>
          {lista.length === 0 && <div className="px-3 py-2 text-xs" style={{ color: C.sub }}>Nenhuma conta encontrada.</div>}
          {lista.map((c) => (
            <button key={c.id} onMouseDown={() => { onChange(c.id); setAberto(false); }} className="w-full text-left px-3 py-1.5 text-xs flex gap-2 hover:bg-gray-50">
              <span className="font-semibold" style={{ color: corConta(c), width: 60 }}>{c.codigo}</span><span>{c.nome}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- ANÁLISE COM IA ---------------- */
const CONF = { ALTA: [C.green, C.greenSoft], MEDIA: [C.yellow, C.yellowSoft], BAIXA: [C.red, C.redSoft] };
function AnaliseIAModal({ user, comp, contas, todas, onClose }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState("sug");
  const [sug, setSug] = useState([]);
  const [inc, setInc] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [mudou, setMudou] = useState(false);
  const [msg, setMsg] = useState("");
  const porId = useMemo(() => Object.fromEntries(todas.map((c) => [c.id, c])), [todas]);
  const [lista, setLista] = useState(null); // análises salvas do mês
  const [modo, setModo] = useState("inicio"); // inicio | lista | rodando | abrindo | res
  const mostrar = (j) => {
    setD(j);
    setSug(j.sugestoes.map((s) => ({ ...s, marcado: !!s.contaId && s.confianca === "ALTA", salvarTermo: false })));
    setInc(j.incongruencias);
    setAba(!j.sugestoes.length && j.incongruencias.length ? "inc" : "sug");
    setModo("res");
  };
  const [comIA, setComIA] = useState(false);
  // v944 — rodar() = análise profunda (contas a pagar/receber + histórico, sem custo); rodar({ ia: true }) = com IA
  const rodar = ({ ia = false, refazerPesquisa = false } = {}) => {
    setD(null); setErro(""); setMsg(""); setModo("rodando"); setComIA(ia);
    api("/api/fin/ia", "POST", { usuarioId: user.id, competencia: comp, ia, refazerPesquisa })
      .then(mostrar).catch((e) => { setErro(e.message); setModo("lista"); });
  };
  const abrir = (id) => {
    setD(null); setErro(""); setMsg(""); setModo("abrindo");
    fetch(`/api/fin/ia/${id}?u=${user.id}`).then((r) => r.json().then((j) => (r.ok ? mostrar(j) : Promise.reject(new Error(j.error || "Erro")))))
      .catch((e) => { setErro(e.message); setModo("lista"); });
  };
  const listar = () => {
    setModo("lista"); setErro("");
    return fetch(`/api/fin/ia?u=${user.id}&competencia=${comp}`).then((r) => r.json()).then((l) => { setLista(Array.isArray(l) ? l : []); return l; });
  };
  const excluir = async (id) => {
    if (!(await confirmar("Apagar esta análise salva?"))) return;
    await api(`/api/fin/ia/${id}`, "DELETE", { usuarioId: user.id }).catch(() => {});
    listar();
  };
  useEffect(() => { listar().then((l) => { if (!Array.isArray(l) || !l.length) rodar(); }).catch(() => rodar()); }, []);
  const muda = (g, k, v) => setSug((l) => l.map((s) => (s.g === g ? { ...s, [k]: v } : s)));
  // v944 — recusar a sugestão do contas a pagar/receber: passa a valer a do histórico
  const recusar = (g) => setSug((l) => l.map((s) => (s.g === g && s.alternativa ? { ...s, ...s.alternativa, alternativa: null, tituloId: null, recusada: s.motivo, marcado: false, salvarTermo: false } : s)));
  const marcados = sug.filter((s) => s.marcado && s.contaId);
  const [ordS, setOrdS] = useState({ k: null, dir: 1 });
  const PESO = { ALTA: 3, MEDIA: 2, BAIXA: 1 };
  const valS = (s, k) => k === "conf" ? (PESO[s.confianca] || 0) : k === "qtd" ? s.qtd : k === "valor" ? Math.abs(s.total) : k === "hist" ? s.historico : k === "conta" ? (porId[s.contaId]?.codigo || "") : 0;
  const sugOrd = useMemo(() => {
    if (!ordS.k) return sug;
    return [...sug].sort((a, b) => {
      const va = valS(a, ordS.k), vb = valS(b, ordS.k);
      const c = typeof va === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
      return c * ordS.dir || Math.abs(b.total) - Math.abs(a.total);
    });
  }, [sug, ordS]);
  // 1º clique: confiança/qtd/valor do maior para o menor; texto de A a Z. 2º clique inverte.
  const ordenarS = (k) => setOrdS((o) => (o.k === k ? { k, dir: -o.dir } : { k, dir: k === "hist" || k === "conta" ? 1 : -1 }));
  const aplicar = async () => {
    setSalvando(true); setMsg("");
    let n = 0, r = 0;
    try {
      for (const s of marcados) {
        const regras = s.salvarTermo && s.termo ? [{ termo: s.termo, dc: s.sinal }] : [];
        const j = await api("/api/fin/lancamentos/identificar", "POST", { usuarioId: user.id, ids: s.ids, contaId: s.contaId, regras });
        n += s.ids.length; r += j.regras || 0;
      }
      const feitos = new Set(marcados.map((s) => s.g));
      setSug((l) => l.filter((s) => !feitos.has(s.g)));
      setMudou(true);
      setMsg(`${n} lançamento(s) identificados${r ? ` · ${r} palavra(s)-chave salvas` : ""}.`);
    } catch (e) { setMsg(e.message); }
    setSalvando(false);
  };
  const trocar = async (it) => {
    try {
      await api("/api/fin/lancamentos/identificar", "POST", { usuarioId: user.id, ids: [it.id], contaId: it.contaSugeridaId });
      setInc((l) => l.filter((x) => x.i !== it.i)); setMudou(true);
    } catch (e) { setMsg(e.message); }
  };
  const ignorar = (it) => {
    setInc((l) => l.filter((x) => x.i !== it.i));
    if (d?.analiseId) api(`/api/fin/ia/${d.analiseId}`, "PATCH", { usuarioId: user.id, ignorar: it.i }).catch(() => {});
  };
  const nomeConta = (id) => (porId[id] ? `${porId[id].codigo} · ${porId[id].nome}` : "—");
  const tab = (k, t, n) => (
    <button onClick={() => setAba(k)} className="px-4 py-2 text-sm font-medium" style={{ color: aba === k ? C.accent : C.sub, borderBottom: aba === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}>
      {t} <span className="ml-1 px-1.5 rounded-full text-[10px]" style={{ background: C.panel2 }}>{n}</span>
    </button>
  );
  return (
    <Modal titulo={`Análise profunda · ${nomeComp(comp)}`} icone={Sparkles} onClose={() => onClose(mudou)} largura={1100}>
      {(modo === "rodando" || modo === "abrindo" || modo === "inicio") && (
        <div className="flex flex-col items-center gap-2 py-12 text-sm" style={{ color: C.sub }}>
          <Loader2 size={24} className="animate-spin" style={{ color: C.accent }} />
          {modo === "rodando" ? (comIA ? "Comparando com o histórico, consultando a IA e pesquisando na internet o que não tem histórico… (pode levar alguns minutos)" : "Cruzando com o contas a pagar/receber do mês e com o histórico de identificações…") : "Carregando…"}
        </div>
      )}
      {erro && <div className="p-3 rounded text-sm mb-3" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {modo === "lista" && lista && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm" style={{ color: C.sub }}>{lista.length ? "Análises salvas deste mês. Abra uma anterior (sem custo) ou faça uma nova." : "Nenhuma análise salva neste mês."}</div>
            <div className="flex gap-2">
              <button onClick={() => rodar()} className="ce-bt ce-bt-p flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent }}>
                <Sparkles size={15} /> Nova análise profunda
              </button>
              <button onClick={() => rodar({ ia: true })} title="Use só se a análise profunda não resolver (tem custo)" className="ce-bt ce-bt-p flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.navy}`, color: C.navy }}>
                <Wand2 size={15} /> Analisar com IA
              </button>
            </div>
          </div>
          {lista.map((a, i) => (
            <div key={a.id} className="flex items-center gap-3 px-3 py-2.5 rounded-lg mb-2" style={{ border: `1px solid ${C.line}`, background: i === 0 ? C.panel2 : C.panel }}>
              <Sparkles size={16} style={{ color: a.ia ? C.accent : C.sub }} />
              <div className="flex-1 text-sm">
                <div className="font-semibold">{dataHora(a.createdAt)}{i === 0 && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: C.accentSoft, color: C.accent }}>mais recente</span>}</div>
                <div className="text-xs" style={{ color: C.sub }}>{a.usuarioNome || "—"} · {a.nSugestoes} sugestão(ões) · {a.nIncong} incongruência(s) · {a.ia ? "com IA" : "análise profunda"}</div>
              </div>
              <button onClick={() => abrir(a.id)} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent }}>Abrir</button>
              <button onClick={() => excluir(a.id)} title="Apagar" style={{ color: C.sub }}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
      {modo === "res" && d && (
        <>
          <div className="flex flex-wrap items-center gap-2 mb-3 pb-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            <div className="text-sm flex-1">
              <b>Análise de {dataHora(d.criadaEm || Date.now())}</b>{d.usuarioNome && <span style={{ color: C.sub }}> · {d.usuarioNome}</span>}
              {d.salva && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: C.blueSoft, color: C.blue }}>salva{d.resolvidas ? ` · ${d.resolvidas} já resolvida(s)` : ""}</span>}
            </div>
            <button onClick={listar} className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.text }}>Análises anteriores</button>
            <button onClick={() => rodar()} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.accent }}><Sparkles size={13} /> Nova análise profunda</button>
            <button onClick={() => rodar({ ia: true })} title="Use só se a análise profunda não resolver (tem custo)" className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.navy}`, color: C.navy }}><Wand2 size={13} /> Analisar com IA</button>
          </div>
          <div className="text-xs mb-3 flex flex-wrap gap-3" style={{ color: C.sub }}>
            <span>Base: <b>{d.historico.toLocaleString("pt-BR")}</b> identificações de outros meses</span>
            <span style={{ color: d.ia ? C.green : C.blue }}>{d.ia ? "Com IA" : "Análise profunda (sem IA)"}</span>
            {d.porTitulo > 0 && <span style={{ color: C.green }}>{d.porTitulo} casado(s) com o contas a pagar/receber</span>}
            {d.descartadas > 0 && <span>{d.descartadas} alerta(s) descartado(s) pela IA como corretos</span>}
            {d.pagFatura > 0 && <span style={{ color: C.blue }}>{d.pagFatura} pagamento(s) de fatura desconsiderado(s) — batem com a fatura</span>}
            {d.pesquisados > 0 && <span>🔎 {d.pesquisados} sem histórico, pesquisados na internet</span>}
            {d.pesquisados > 0 && d.ia && <button onClick={() => rodar({ ia: true, refazerPesquisa: true })} className="underline" style={{ color: C.blue }}>Refazer pesquisas</button>}
          </div>
          {d.aviso && <div className="p-2 rounded mb-3 text-xs" style={{ background: C.yellowSoft, color: C.yellow }}>{d.aviso}</div>}
          {msg && <div className="p-2 rounded mb-3 text-xs font-semibold" style={{ background: C.greenSoft, color: C.green }}>{msg}</div>}
          <div className="flex gap-1 mb-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            {tab("sug", "Sugestões para identificar", sug.length)}
            {tab("inc", "Incongruências", inc.length)}
          </div>

          {aba === "sug" && (sug.length === 0 ? <div className="text-sm py-6 text-center" style={{ color: C.sub }}>Nada a identificar neste mês.</div> : (
            <>
              <div className="flex items-center gap-3 mb-2 text-xs">
                <button onClick={() => setSug((l) => l.map((s) => ({ ...s, marcado: !!s.contaId })))} style={{ color: C.blue }}>Marcar todas com conta</button>
                <button onClick={() => setSug((l) => l.map((s) => ({ ...s, marcado: false })))} style={{ color: C.sub }}>Desmarcar</button>
                <span style={{ color: C.sub }}>Já vêm marcadas as de confiança ALTA. Ajuste a conta onde precisar.</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
                    {[["", null], ["Histórico", "hist"], ["Qtd", "qtd"], ["Valor", "valor"], ["Conta sugerida", "conta"], ["Confiança", "conf"], ["Motivo", null], ["Palavra-chave", null]].map(([h, k], i) => (
                      <th key={i} onClick={() => k && ordenarS(k)} className="text-left px-2 py-1.5 font-semibold select-none" style={{ cursor: k ? "pointer" : "default", color: ordS.k === k && k ? C.accent : undefined }}>
                        {h}{k && <span className="ml-1">{ordS.k === k ? (ordS.dir === 1 ? "▲" : "▼") : <span style={{ opacity: 0.3 }}>↕</span>}</span>}
                      </th>
                    ))}
                  </tr></thead>
                  <tbody>{sugOrd.map((s) => {
                    const [cc, cb] = CONF[s.confianca] || [C.sub, C.panel2];
                    return (
                      <tr key={s.g} style={{ borderBottom: `1px solid ${C.line}`, background: s.marcado ? C.accentSoft : undefined }}>
                        <td className="px-2 py-1.5"><input type="checkbox" checked={!!s.marcado} disabled={!s.contaId} onChange={(e) => muda(s.g, "marcado", e.target.checked)} /></td>
                        <td className="px-2 py-1.5" style={{ maxWidth: 260 }}>
                          <div className="font-semibold">{s.historico}</div>
                          <div style={{ color: C.sub }}>{s.data ? `${s.data.slice(8, 10)}/${s.data.slice(5, 7)} · ` : ""}{s.banco} · {s.sinal === "C" ? "entrada" : "saída"}{s.grupoQtd ? ` · ${s.grupoQtd} lanç. deste histórico no mês (${brl(s.grupoTotal)})` : ""}</div>
                        </td>
                        <td className="px-2 py-1.5">{s.qtd}</td>
                        <td className="px-2 py-1.5 font-semibold whitespace-nowrap" style={{ color: s.total >= 0 ? C.blue : C.red }}>{brl(s.total)}</td>
                        <td className="px-2 py-1.5" style={{ minWidth: 230 }}><ContaPicker contas={contas} value={s.contaId} onChange={(id) => setSug((l) => l.map((x) => (x.g === s.g ? { ...x, contaId: id, marcado: true } : x)))} /></td>
                        <td className="px-2 py-1.5">{s.confianca && <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ color: cc, background: cb }}>{s.confianca}</span>}
                          {s.fonte && <div className="text-[9px] mt-0.5" style={{ color: C.sub }}>{s.fonte}</div>}</td>
                        <td className="px-2 py-1.5" style={{ color: C.sub, maxWidth: 260 }}>
                          {s.achado && <div className="font-semibold mb-0.5" style={{ color: C.navy }}>🔎 {s.achado}</div>}
                          {s.motivo}
                          {s.alternativa && <div><button onClick={() => recusar(s.g)} className="mt-1 px-2 py-0.5 rounded text-[10px] font-semibold" style={{ border: `1px solid ${C.line}`, color: C.red }}>Recusar · usar o histórico</button></div>}
                          {s.recusada && <div className="text-[10px] mt-0.5" style={{ color: C.sub, textDecoration: "line-through" }} title={s.recusada}>Contas a pagar/receber recusado</div>}
                        </td>
                        <td className="px-2 py-1.5" style={{ minWidth: 160 }}>
                          <label className="flex items-center gap-1">
                            <input type="checkbox" checked={!!s.salvarTermo} onChange={(e) => muda(s.g, "salvarTermo", e.target.checked)} />
                            <input value={s.termo || ""} onChange={(e) => muda(s.g, "termo", e.target.value.toUpperCase())} placeholder="—"
                              className="w-full px-2 py-1 rounded" style={{ border: `1px solid ${C.line}` }} />
                          </label>
                        </td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
              <div className="flex justify-end mt-4">
                <button onClick={aplicar} disabled={!marcados.length || salvando} className="ce-bt ce-bt-p flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white"
                  style={{ background: C.accent, opacity: !marcados.length || salvando ? 0.5 : 1 }}>
                  {salvando ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                  Identificar {marcados.reduce((n, s) => n + s.qtd, 0)} lançamento(s)
                </button>
              </div>
            </>
          ))}

          {aba === "inc" && (inc.length === 0 ? <div className="text-sm py-6 text-center" style={{ color: C.sub }}>Nenhuma incongruência encontrada.</div> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
                  {["Data", "Histórico", "Valor", "Conta atual", "Trocar para", "Motivo", ""].map((h, i) => <th key={i} className="text-left px-2 py-1.5 font-semibold">{h}</th>)}
                </tr></thead>
                <tbody>{inc.map((it) => (
                  <tr key={it.i} style={{ borderBottom: `1px solid ${C.line}` }}>
                    <td className="px-2 py-1.5 whitespace-nowrap">{it.data.split("-").reverse().join("/")}</td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 260 }}><div className="font-semibold">{it.historico}</div><div style={{ color: C.sub }}>{it.banco}</div></td>
                    <td className="px-2 py-1.5 font-semibold whitespace-nowrap" style={{ color: it.valor >= 0 ? C.blue : C.red }}>{brl(it.valor)}</td>
                    <td className="px-2 py-1.5" style={{ color: C.red }}>{nomeConta(it.contaAtualId)}</td>
                    <td className="px-2 py-1.5" style={{ minWidth: 220 }}><ContaPicker contas={contas} value={it.contaSugeridaId} onChange={(id) => setInc((l) => l.map((x) => (x.i === it.i ? { ...x, contaSugeridaId: id } : x)))} /></td>
                    <td className="px-2 py-1.5" style={{ color: C.sub, maxWidth: 260 }}>{it.motivo}<div className="text-[9px] mt-0.5">{it.fonte}</div></td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      <button onClick={() => trocar(it)} disabled={!it.contaSugeridaId} className="ce-bt px-2 py-1 rounded font-semibold text-white mr-1" style={{ background: C.accent, opacity: it.contaSugeridaId ? 1 : 0.4 }}>Trocar</button>
                      <button onClick={() => ignorar(it)} className="px-2 py-1 rounded" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Ignorar</button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}

function IdentificarModal({ user, itens, contas, onClose, onSalvo }) {
  const um = itens.length === 1 ? itens[0] : null;
  const [contaId, setContaId] = useState(um?.contaId || null);
  const [ident, setIdent] = useState(um?.identificacao || "");
  const [criarRegra, setCriarRegra] = useState(false);   // v951 — abre desmarcada
  const [soBanco, setSoBanco] = useState(false);
  const [soSinal, setSoSinal] = useState(true);
  // uma linha de palavra-chave por histórico diferente (lançamentos iguais viram uma linha só)
  const [linhas, setLinhas] = useState(() => {
    const m = new Map();
    for (const l of itens) {
      const t = sugerirTermoC(l.historico) || normC(l.historico);
      if (!m.has(t)) m.set(t, { termo: t, on: true, itens: [] });
      m.get(t).itens.push(l);
    }
    return [...m.values()].map((g) => {
      const bancos = [...new Set(g.itens.map((l) => l.banco))];
      const sinal = g.itens.every((l) => l.valor < 0) ? "D" : g.itens.every((l) => l.valor > 0) ? "C" : null;
      return { ...g, banco: bancos.length === 1 ? bancos[0] : null, sinal, soma: g.itens.reduce((a, l) => a + l.valor, 0) };
    }).sort((a, b) => b.itens.length - a.itens.length || a.termo.localeCompare(b.termo));
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const soma = itens.reduce((a, l) => a + l.valor, 0);
  const setLinha = (i, patch) => setLinhas((ls) => ls.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const marcadas = linhas.filter((x) => x.on && x.termo.trim());
  const todasOn = linhas.every((x) => x.on);

  const salvar = async () => {
    if (!contaId) return setErro("Escolha a conta-caixa.");
    setSalvando(true); setErro("");
    try {
      const d = await api("/api/fin/lancamentos/identificar", "POST", {
        usuarioId: user.id, ids: itens.map((l) => l.id), contaId, identificacao: um ? ident : undefined,
        regras: criarRegra ? marcadas.map((x) => ({ termo: x.termo, banco: soBanco ? x.banco : null, dc: soSinal ? x.sinal : null, usos: x.itens.length })) : [],
      });
      onSalvo(d);
    } catch (e) { setErro(e.message); setSalvando(false); }
  };

  return (
    <Modal titulo={um ? "Identificar lançamento" : `Identificar ${itens.length} lançamentos`} icone={Tag} onClose={onClose} largura={um ? 560 : 720}>
      <div className="rounded-lg p-3 mb-4 text-xs" style={{ background: C.panel2 }}>
        {um ? (
          <>
            <div className="font-semibold mb-1">{um.historico}</div>
            <div style={{ color: C.sub }}>{um.banco} · {dBR(um.data)}{um.documento ? ` · doc ${um.documento}` : ""} · <b style={{ color: corValor(um.valor) }}>R$ {brl(um.valor)}</b></div>
          </>
        ) : (
          <div>{itens.length} lançamentos · {linhas.length} histórico(s) diferente(s) · soma <b style={{ color: corValor(soma) }}>R$ {brl(soma)}</b></div>
        )}
      </div>
      <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Conta-caixa *</div>
      <ContaPicker contas={contas} value={contaId} onChange={setContaId} autoFocus />
      {um && (
        <>
          <div className="text-xs font-semibold mb-1 mt-3" style={{ color: C.sub }}>Identificação (opcional)</div>
          <input value={ident} onChange={(e) => setIdent(e.target.value)} placeholder="EX.: NF 1234 / PEDIDO 26070040"
            className="w-full px-3 py-2 rounded-lg text-sm uppercase" style={{ border: `1px solid ${C.line}` }} />
        </>
      )}
      <div className="rounded-lg p-3 mt-4" style={{ border: `1px dashed ${C.line}` }}>
        <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
          <input type="checkbox" checked={criarRegra} onChange={(e) => setCriarRegra(e.target.checked)} />
          <Wand2 size={14} style={{ color: C.accent }} /> Salvar como palavra-chave {linhas.length > 1 ? `(${marcadas.length} de ${linhas.length})` : ""} — entra no topo da prioridade
        </label>
        {criarRegra && (
          <>
            <div className="text-[11px] mt-2 mb-2" style={{ color: C.sub }}>
              Sempre que o histórico contiver o texto, usar esta conta. Deixe só a parte que identifica (ex.: o nome do cliente ou fornecedor). Várias palavras na mesma linha: separe com ponto e vírgula.
            </div>
            {linhas.length > 1 && (
              <label className="flex items-center gap-2 text-[11px] mb-1 cursor-pointer" style={{ color: C.sub }}>
                <input type="checkbox" checked={todasOn} onChange={(e) => setLinhas((ls) => ls.map((x) => ({ ...x, on: e.target.checked })))} /> Marcar / desmarcar todas
              </label>
            )}
            <div className="flex flex-col gap-1.5 overflow-auto" style={{ maxHeight: 300 }}>
              {linhas.map((x, i) => (
                <div key={i} className="flex items-center gap-2">
                  {linhas.length > 1 && <input type="checkbox" checked={x.on} onChange={(e) => setLinha(i, { on: e.target.checked })} />}
                  <input value={x.termo} onChange={(e) => setLinha(i, { termo: e.target.value.toUpperCase() })} disabled={!x.on}
                    className="flex-1 px-2 py-1.5 rounded-lg text-xs uppercase font-mono" style={{ border: `1px solid ${C.line}`, opacity: x.on ? 1 : 0.45 }} />
                  {linhas.length > 1 && (
                    <span className="text-[10px] text-right shrink-0" style={{ color: C.sub, width: 120 }} title={x.itens.map((l) => `${dBR(l.data)} ${l.historico} ${brl(l.valor)}`).join("\n")}>
                      {x.itens.length} lanç. · <b style={{ color: corValor(x.soma) }}>{brl(x.soma)}</b>
                    </span>
                  )}
                </div>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs mt-3 cursor-pointer" style={{ color: C.sub }}>
              <input type="checkbox" checked={soBanco} onChange={(e) => setSoBanco(e.target.checked)} /> Valer só para o banco de cada lançamento{um ? ` (${um.banco})` : ""}
            </label>
            <label className="flex items-center gap-2 text-xs mt-1 cursor-pointer" style={{ color: C.sub }}>
              <input type="checkbox" checked={soSinal} onChange={(e) => setSoSinal(e.target.checked)} /> Valer só para o mesmo sentido (entrada ou saída) de cada lançamento
            </label>
          </>
        )}
      </div>
      {erro && <div className="text-xs mt-3" style={{ color: C.red }}>{erro}</div>}
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ background: C.panel2 }}>Cancelar</button>
        <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.green, color: "#fff", opacity: salvando ? 0.6 : 1 }}>
          {salvando ? "Salvando…" : criarRegra && marcadas.length ? `Identificar e salvar ${marcadas.length} palavra(s)-chave` : "Identificar"}
        </button>
      </div>
    </Modal>
  );
}

function EditarLancModal({ user, comp, lanc, bancos, contas, onClose, onSalvo }) {
  const novo = !lanc;
  const [f, setF] = useState(() => lanc ? { ...lanc, valor: String(lanc.valor).replace(".", ",") } : {
    banco: bancos[0] || "", data: `${comp}-01`, historico: "", documento: "", identificacao: "", valor: "", contaId: null,
  });
  const [erro, setErro] = useState("");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const salvar = async () => {
    const valor = Number(String(f.valor).replace(/\./g, "").replace(",", "."));
    if (!f.banco || !f.data || !f.historico || !valor) return setErro("Preencha banco, data, histórico e valor (use - para saída).");
    try {
      const body = { usuarioId: user.id, banco: f.banco, data: f.data, historico: f.historico, documento: f.documento, identificacao: f.identificacao, valor };
      if (novo) await api("/api/fin/lancamentos", "POST", { ...body, competencia: comp, contaId: f.contaId });
      else await api(`/api/fin/lancamentos/${lanc.id}`, "PATCH", { ...body, ...(f.contaId !== lanc.contaId ? { contaId: f.contaId } : {}) });
      onSalvo();
    } catch (e) { setErro(e.message); }
  };
  const inp = "w-full px-3 py-2 rounded-lg text-sm";
  const st = { border: `1px solid ${C.line}` };
  return (
    <Modal titulo={novo ? "Novo lançamento" : "Editar lançamento"} icone={Pencil} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Banco</div>
          <input list="fin-bancos" value={f.banco} onChange={(e) => set("banco", e.target.value.toUpperCase())} className={inp} style={st} />
          <datalist id="fin-bancos">{bancos.map((b) => <option key={b} value={b} />)}<option value="CAIXA FÍSICO" /></datalist>
        </div>
        <div>
          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Data</div>
          <input type="date" value={f.data} onChange={(e) => set("data", e.target.value)} className={inp} style={st} />
        </div>
        <div className="col-span-2">
          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Histórico</div>
          <input value={f.historico} onChange={(e) => set("historico", e.target.value)} className={inp + " uppercase"} style={st} />
        </div>
        <div>
          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Documento</div>
          <input value={f.documento || ""} onChange={(e) => set("documento", e.target.value)} className={inp} style={st} />
        </div>
        <div>
          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Valor (− para saída)</div>
          <input value={f.valor} onChange={(e) => set("valor", e.target.value)} placeholder="-1.234,56" className={inp + " text-right"} style={st} />
        </div>
        <div className="col-span-2">
          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Identificação</div>
          <input value={f.identificacao || ""} onChange={(e) => set("identificacao", e.target.value)} className={inp + " uppercase"} style={st} />
        </div>
        <div className="col-span-2">
          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Conta-caixa</div>
          <ContaPicker contas={contas.filter((c) => c.ativo)} value={f.contaId} onChange={(v) => set("contaId", v)} />
        </div>
      </div>
      {erro && <div className="text-xs mt-3" style={{ color: C.red }}>{erro}</div>}
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ background: C.panel2 }}>Cancelar</button>
        <button onClick={salvar} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>Salvar</button>
      </div>
    </Modal>
  );
}

function DesmembrarModal({ user, lanc, contas, onClose, onSalvo }) {
  const fmt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
  const [partes, setPartes] = useState([{ valor: fmt(lanc.valor), contaId: lanc.contaId, historico: "" }, { valor: "", contaId: null, historico: "" }]);
  const [erro, setErro] = useState("");
  const n = (v) => Number(String(v || "").replace(/\./g, "").replace(",", ".")) || 0;
  const soma = partes.reduce((a, p) => a + n(p.valor), 0);
  const resto = Math.round((lanc.valor - soma) * 100) / 100;
  const set = (i, k, v) => setPartes((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const salvar = async () => {
    try {
      await api(`/api/fin/lancamentos/${lanc.id}/desmembrar`, "POST", { usuarioId: user.id, partes: partes.map((p) => ({ ...p, valor: n(p.valor) })) });
      onSalvo();
    } catch (e) { setErro(e.message); }
  };
  return (
    <Modal titulo="Desmembrar lançamento" icone={Scissors} onClose={onClose} largura={720}>
      <div className="rounded-lg p-3 mb-4 text-xs" style={{ background: C.panel2 }}>
        <div className="font-semibold mb-1">{lanc.historico}</div>
        <div style={{ color: C.sub }}>{lanc.banco} · {dBR(lanc.data)} · total <b style={{ color: corValor(lanc.valor) }}>R$ {brl(lanc.valor)}</b></div>
      </div>
      {partes.map((p, i) => (
        <div key={i} className="grid gap-2 mb-2 items-center" style={{ gridTemplateColumns: "110px 1fr 1fr 28px" }}>
          <input value={p.valor} onChange={(e) => set(i, "valor", e.target.value)} placeholder="Valor" className="px-2 py-2 rounded-lg text-sm text-right" style={{ border: `1px solid ${C.line}` }} />
          <ContaPicker contas={contas} value={p.contaId} onChange={(v) => set(i, "contaId", v)} />
          <input value={p.historico} onChange={(e) => set(i, "historico", e.target.value)} placeholder="Histórico (opcional)" className="px-2 py-2 rounded-lg text-sm uppercase" style={{ border: `1px solid ${C.line}` }} />
          <button onClick={() => setPartes((ps) => ps.filter((_, j) => j !== i))} disabled={partes.length <= 2} style={{ color: C.sub, opacity: partes.length <= 2 ? 0.3 : 1 }}><X size={16} /></button>
        </div>
      ))}
      <div className="flex items-center justify-between mt-2">
        <button onClick={() => setPartes((ps) => [...ps, { valor: resto ? fmt(resto) : "", contaId: null, historico: "" }])} className="flex items-center gap-1 text-sm font-medium" style={{ color: "#001E41" }}>
          <Plus size={14} /> Adicionar parte
        </button>
        <div className="text-sm" style={{ color: Math.abs(resto) < 0.005 ? C.green : C.red }}>
          {Math.abs(resto) < 0.005 ? "Soma confere ✓" : `Falta distribuir R$ ${brl(resto)}`}
        </div>
      </div>
      {erro && <div className="text-xs mt-3" style={{ color: C.red }}>{erro}</div>}
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ background: C.panel2 }}>Cancelar</button>
        <button onClick={salvar} disabled={Math.abs(resto) >= 0.005} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold"
          style={{ background: C.accent, color: "#fff", opacity: Math.abs(resto) >= 0.005 ? 0.5 : 1 }}>Desmembrar</button>
      </div>
    </Modal>
  );
}

/* ---------------- PLANO DE CONTAS ---------------- */
function PlanoContas({ user }) {
  const [lista, setLista] = useState([]);
  const [novo, setNovo] = useState({ codigo: "", nome: "" });
  const [edit, setEdit] = useState({});
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const carregar = async () => { const r = await fetch(`/api/fin/contas?u=${user.id}`); setLista(await r.json().catch(() => [])); };
  useEffect(() => { carregar(); }, []);
  const add = async () => {
    setErro("");
    try { await api("/api/fin/contas", "POST", { usuarioId: user.id, ...novo }); setNovo({ codigo: "", nome: "" }); carregar(); } catch (e) { setErro(e.message); }
  };
  const salvar = async (c, patch) => {
    try { await api(`/api/fin/contas/${c.id}`, "PATCH", { usuarioId: user.id, ...patch }); setEdit((e) => { const n = { ...e }; delete n[c.id]; return n; }); carregar(); } catch (e) { alerta(e.message); }
  };
  const nat = (cod) => cod[0] === "1" ? ["RECEITA", C.green] : cod[0] === "2" ? ["DESPESA", C.red] : ["CONCILIAÇÃO", ROXO];
  const vis = lista.filter((c) => !busca || c.codigo.includes(busca) || normC(c.nome).includes(normC(busca)));
  return (
    <div className="max-w-3xl">
      <div className="text-sm mb-4" style={{ color: C.sub }}>
        Contas-caixa usadas na identificação. Código começando com <b style={{ color: C.green }}>1</b> = receita, <b style={{ color: C.red }}>2</b> = despesa, <b style={{ color: ROXO }}>3</b> = conciliação. Contas inativas não aparecem na hora de identificar. Os grupos do DRE virão em uma próxima etapa.
      </div>
      <div className="rounded-xl p-4 mb-4 flex flex-wrap gap-2 items-end" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div style={{ width: 130 }}>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Código</div>
          <input value={novo.codigo} onChange={(e) => setNovo({ ...novo, codigo: e.target.value })} placeholder="2112400" className="w-full px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }} />
        </div>
        <div className="flex-1" style={{ minWidth: 200 }}>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Nome</div>
          <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} className="w-full px-3 py-2 rounded-lg text-sm uppercase" style={{ border: `1px solid ${C.line}` }} />
        </div>
        <button onClick={add} className="ce-bt ce-bt-p flex items-center gap-1 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}><Plus size={15} /> Adicionar</button>
        {erro && <div className="w-full text-xs" style={{ color: C.red }}>{erro}</div>}
      </div>
      <BuscaLista value={busca} onChange={setBusca} placeholder="Buscar conta…" rotulo="" className="w-72 mb-3" />   {/* v994 */}
      <div className="rounded-xl overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="w-full text-sm">
          <thead className="text-xs" style={THEAD}><tr>
            <th className="px-4 py-2 text-left font-semibold" style={{ width: 110 }}>Código</th><th className="px-3 py-2 text-left font-semibold">Conta</th>
            <th className="px-3 py-2 text-left font-semibold">Natureza</th><th className="px-3 py-2 text-left font-semibold">Situação</th><th className="px-3 py-2" />
          </tr></thead>
          <tbody>
        {vis.map((c) => {
          const [nt, cor] = nat(c.codigo);
          const e = edit[c.id];
          return (
            <tr key={c.id} style={{ borderTop: `1px solid ${C.line}`, opacity: c.ativo ? 1 : 0.5 }}>
              {e ? (
                <td colSpan={5} className="px-4 py-2"><div className="flex items-center gap-3">
                  <input value={e.codigo} onChange={(ev) => setEdit({ ...edit, [c.id]: { ...e, codigo: ev.target.value } })} className="px-2 py-1 rounded text-sm" style={{ border: `1px solid ${C.line}`, width: 100 }} />
                  <input value={e.nome} onChange={(ev) => setEdit({ ...edit, [c.id]: { ...e, nome: ev.target.value } })} className="flex-1 px-2 py-1 rounded text-sm uppercase" style={{ border: `1px solid ${C.line}` }} />
                  <button onClick={() => salvar(c, e)} className="ce-bt px-3 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}>Salvar</button>
                  <button onClick={() => setEdit((x) => { const n = { ...x }; delete n[c.id]; return n; })} style={{ color: C.sub }}><X size={15} /></button>
                </div></td>
              ) : (
                <>
                  <td className="px-4 py-2 font-mono font-semibold tabular-nums" style={{ color: cor }}>{c.codigo}</td>
                  <td className="px-3 py-2">{c.nome}</td>
                  <td className="px-3 py-2"><span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ color: cor, background: C.panel2 }}>{nt}</span></td>
                  <td className="px-3 py-2 text-xs" style={{ color: C.sub }}>{c.ativo ? "Ativa" : "Inativa"}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <button onClick={() => setEdit({ ...edit, [c.id]: { codigo: c.codigo, nome: c.nome } })} className="mr-3 align-middle" style={{ color: C.sub }} title="Editar"><Pencil size={14} /></button>
                    <button onClick={() => salvar(c, { ativo: !c.ativo })} className="text-xs" style={{ color: C.sub }}>{c.ativo ? "Inativar" : "Ativar"}</button>
                  </td>
                </>
              )}
            </tr>
          );
        })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- PALAVRAS-CHAVE (REGRAS) ---------------- */
const CMP_TXT = { CONTEM: "Contém", INICIA: "Começa com", TERMINA: "Termina com", IGUAL: "Igual a" };
const CAMPO_TXT = { TODOS: "Todos", HISTORICO: "Histórico", IDENTIFICACAO: "Identificação" };
const BANCOS_FIN = ["BRADESCO PJ", "ITAU PJ", "INTER PJ", "C6BANK EXTRATO", "BB PJ", "CAIXA PJ"];

function Regras({ user, comp }) {
  const [lista, setLista] = useState(null);
  const [contas, setContas] = useState([]);
  const [busca, setBusca] = useState("");
  const [fConta, setFConta] = useState("");
  const [fAtivo, setFAtivo] = useState("todas");
  const [modal, setModal] = useState(null); // null | {} (nova) | regra
  const carregar = async () => {
    const [r, c] = await Promise.all([fetch(`/api/fin/regras?u=${user.id}`), fetch(`/api/fin/contas?u=${user.id}`)]);
    const d = await r.json().catch(() => []); setLista(Array.isArray(d) ? d : []);
    const dc = await c.json().catch(() => []); setContas(Array.isArray(dc) ? dc : []);
  };
  useEffect(() => { carregar(); }, []);

  const patch = async (r, body) => { await api(`/api/fin/regras/${r.id}`, "PATCH", { usuarioId: user.id, ...body }); carregar(); };
  const del = async (r) => { if (!(await confirmar(`Excluir a palavra-chave "${r.termo}"?`))) return; await fetch(`/api/fin/regras/${r.id}?u=${user.id}`, { method: "DELETE" }); carregar(); };

  const filtradas = !lista ? [] : lista.map((r, i) => ({ ...r, pos: i + 1 })).filter((r) => {
    if (fAtivo === "ativas" && !r.ativo) return false;
    if (fAtivo === "inativas" && r.ativo) return false;
    if (fConta && String(r.contaId) !== fConta) return false;
    const b = normC(busca);
    if (b && !normC(`${r.termo} ${r.descricao || ""} ${r.conta?.codigo} ${r.conta?.nome}`).includes(b)) return false;
    return true;
  });
  const sel2 = { border: `1px solid ${C.line}`, background: C.panel, color: C.text };
  const inativas = lista ? lista.filter((r) => !r.ativo).length : 0;

  return (
    <div>
      <div className="text-sm mb-4" style={{ color: C.sub, maxWidth: 900 }}>
        Ao ler um extrato, cada lançamento sem conta é comparado com as palavras-chave <b>na ordem abaixo</b>: a primeira que casar define a conta-caixa.
        Por isso as mais específicas (nome de fornecedor) devem ficar acima das genéricas (TARIFA, JUROS…). Identificações feitas à mão nunca são alteradas.
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <button onClick={() => setModal({})} className="ce-bt ce-bt-p flex items-center gap-1 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>
          <Plus size={15} /> Nova palavra-chave
        </button>
        <div className="flex items-center rounded-lg px-2" style={sel2}>
          <Search size={14} style={{ color: C.sub }} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar palavra, descrição, conta…" className="px-2 py-1.5 text-sm" style={{ outline: "none", width: 240 }} />
        </div>
        <select value={fConta} onChange={(e) => setFConta(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm" style={{ ...sel2, maxWidth: 260 }}>
          <option value="">Todas as contas</option>
          {contas.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nome}</option>)}
        </select>
        <select value={fAtivo} onChange={(e) => setFAtivo(e.target.value)} className="px-2 py-1.5 rounded-lg text-sm" style={sel2}>
          <option value="todas">Ativas e inativas</option><option value="ativas">Só ativas</option><option value="inativas">Só inativas{inativas ? ` (${inativas})` : ""}</option>
        </select>
        {lista && <div className="ml-auto text-xs" style={{ color: C.sub }}>{filtradas.length} de {lista.length} palavras-chave</div>}
      </div>

      {!lista && <div style={{ color: C.sub }}>Carregando…</div>}
      {lista && (
        <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 1050 }}>
            <thead style={{ ...THEAD, borderBottom: `1px solid ${C.line}` }}>
              <tr className="text-[11px] uppercase" style={{ color: C.navy }}>
                <th className="px-2 py-2 text-left" style={{ width: 78 }}>Prioridade</th>
                <th className="px-2 py-2 text-left">Descrição</th>
                <th className="px-2 py-2 text-left">Comparar</th>
                <th className="px-2 py-2 text-left">Palavras-chave</th>
                <th className="px-2 py-2 text-left">Campo</th>
                <th className="px-2 py-2 text-left">Banco</th>
                <th className="px-2 py-2 text-center">D/C</th>
                <th className="px-2 py-2 text-left">Conta-caixa</th>
                <th className="px-2 py-2 text-right">Usos</th>
                <th className="px-2 py-2 text-center">Ativa</th>
                <th style={{ width: 70 }} />
              </tr>
            </thead>
            <tbody>
              {filtradas.map((r) => (
                <tr key={r.id} style={{ borderTop: `1px solid ${C.line}`, opacity: r.ativo ? 1 : 0.5 }}>
                  <td className="px-2 py-1">
                    <div className="flex items-center gap-0.5">
                      <span className="font-mono" style={{ color: C.sub, width: 28 }}>{r.pos}</span>
                      <button title="Subir" onClick={() => patch(r, { mover: "cima" })} style={{ color: C.sub }}><ChevronUp size={14} /></button>
                      <button title="Descer" onClick={() => patch(r, { mover: "baixo" })} style={{ color: C.sub }}><ChevronDown size={14} /></button>
                      <button title="Mandar para o topo" onClick={() => patch(r, { mover: "topo" })} style={{ color: C.sub }}><ChevronsUp size={14} /></button>
                    </div>
                  </td>
                  <td className="px-2 py-1">{r.descricao}{r.origem === "BASE" && <span className="ml-1 text-[9px] px-1 rounded" style={{ background: C.panel2, color: C.sub }}>base</span>}</td>
                  <td className="px-2 py-1" style={{ color: C.sub }}>{CMP_TXT[r.comparar]}</td>
                  <td className="px-2 py-1 font-mono font-semibold">{r.termo.split(";").map((t, i) => <span key={i} className="inline-block mr-1 mb-0.5 px-1.5 rounded" style={{ background: C.accentSoft }}>{t}</span>)}</td>
                  <td className="px-2 py-1" style={{ color: C.sub }}>{CAMPO_TXT[r.campo]}</td>
                  <td className="px-2 py-1" style={{ color: C.sub }}>{r.banco || "Todos"}</td>
                  <td className="px-2 py-1 text-center font-bold" style={{ color: r.dc === "D" ? C.red : r.dc === "C" ? C.blue : C.sub }}>{r.dc || "—"}</td>
                  <td className="px-2 py-1 font-semibold" style={{ color: corConta(r.conta) }}>
                    {r.conta?.codigo} · {r.conta?.nome}{r.conta && !r.conta.ativo && <span className="ml-1 text-[9px] px-1 rounded" style={{ background: C.redSoft, color: C.red }}>conta inativa</span>}
                  </td>
                  <td className="px-2 py-1 text-right" style={{ color: C.sub }}>{r.usos}</td>
                  <td className="px-2 py-1 text-center"><input type="checkbox" checked={r.ativo} onChange={(e) => patch(r, { ativo: e.target.checked })} /></td>
                  <td className="px-2 py-1">
                    <div className="flex justify-end gap-1">
                      <IconBtn t="Editar" onClick={() => setModal(r)}><Pencil size={13} /></IconBtn>
                      <IconBtn t="Excluir" onClick={() => del(r)}><Trash2 size={13} /></IconBtn>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal && <RegraModal user={user} comp={comp} regra={modal.id ? modal : null} contas={contas}
        onClose={() => setModal(null)} onSalvo={() => { setModal(null); carregar(); }} />}
    </div>
  );
}

function RegraModal({ user, comp, regra, contas, onClose, onSalvo }) {
  const [f, setF] = useState(() => regra ? { ...regra } : { descricao: "", comparar: "CONTEM", termo: "", campo: "TODOS", banco: "", dc: "", contaId: null, ativo: true });
  const [erro, setErro] = useState("");
  const [teste, setTeste] = useState(null);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setTeste(null); };
  const corpo = () => ({ descricao: f.descricao, comparar: f.comparar, termo: f.termo, campo: f.campo, banco: f.banco || null, dc: f.dc || null, contaId: f.contaId, ativo: f.ativo });
  const salvar = async () => {
    if (!f.termo.trim() || !f.contaId) return setErro("Informe a palavra-chave e a conta-caixa.");
    try {
      if (regra) await api(`/api/fin/regras/${regra.id}`, "PATCH", { usuarioId: user.id, ...corpo() });
      else await api("/api/fin/regras", "POST", { usuarioId: user.id, ...corpo() });
      onSalvo();
    } catch (e) { setErro(e.message); }
  };
  const testar = async () => {
    if (!f.termo.trim()) return;
    try { setTeste(await api("/api/fin/regras/testar", "POST", { usuarioId: user.id, competencia: comp, regra: corpo() })); } catch (e) { setErro(e.message); }
  };
  const inp = "w-full px-3 py-2 rounded-lg text-sm";
  const st = { border: `1px solid ${C.line}`, background: C.panel };
  const Rot = ({ children }) => <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>{children}</div>;
  return (
    <Modal titulo={regra ? "Editar palavra-chave" : "Nova palavra-chave"} icone={Wand2} onClose={onClose} largura={680}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Rot>Palavras-chave * <span className="font-normal">(várias: separe com ;)</span></Rot>
          <input autoFocus value={f.termo} onChange={(e) => set("termo", e.target.value.toUpperCase())} placeholder="EX.: DOPTEX;TECELAGEM SAO JOAO" className={inp + " font-mono"} style={st} />
        </div>
        <div className="col-span-2">
          <Rot>Conta-caixa *</Rot>
          <ContaPicker contas={contas.filter((c) => c.ativo || c.id === f.contaId)} value={f.contaId} onChange={(v) => set("contaId", v)} />
        </div>
        <div>
          <Rot>Comparar</Rot>
          <select value={f.comparar} onChange={(e) => set("comparar", e.target.value)} className={inp} style={st}>
            {Object.entries(CMP_TXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </div>
        <div>
          <Rot>Procurar em</Rot>
          <select value={f.campo} onChange={(e) => set("campo", e.target.value)} className={inp} style={st}>
            {Object.entries(CAMPO_TXT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </div>
        <div>
          <Rot>Banco</Rot>
          <select value={f.banco || ""} onChange={(e) => set("banco", e.target.value)} className={inp} style={st}>
            <option value="">Todos</option>{BANCOS_FIN.map((b) => <option key={b}>{b}</option>)}
            {f.banco && !BANCOS_FIN.includes(f.banco) && <option>{f.banco}</option>}
          </select>
        </div>
        <div>
          <Rot>Débito / Crédito</Rot>
          <select value={f.dc || ""} onChange={(e) => set("dc", e.target.value)} className={inp} style={st}>
            <option value="">Ambos</option><option value="D">Só saídas (D)</option><option value="C">Só entradas (C)</option>
          </select>
        </div>
        <div className="col-span-2">
          <Rot>Descrição (opcional)</Rot>
          <input value={f.descricao || ""} onChange={(e) => set("descricao", e.target.value)} className={inp + " uppercase"} style={st} />
        </div>
        <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={f.ativo} onChange={(e) => set("ativo", e.target.checked)} /> Ativa</label>
      </div>

      <div className="mt-4 rounded-lg p-3" style={{ border: `1px dashed ${C.line}` }}>
        <div className="flex items-center justify-between">
          <div className="text-xs" style={{ color: C.sub }}>Veja quais lançamentos de {nomeComp(comp)} esta palavra-chave pegaria.</div>
          <button onClick={testar} className="ce-bt flex items-center gap-1 px-3 py-1 rounded text-xs font-semibold" style={{ background: C.navy, color: "#fff" }}><FlaskConical size={13} /> Testar</button>
        </div>
        {teste && (
          <div className="mt-2">
            <div className="text-xs font-semibold mb-1">{teste.total} lançamento(s) · {teste.semConta} ainda sem conta</div>
            <div className="overflow-auto" style={{ maxHeight: 180 }}>
              {teste.itens.map((l) => (
                <div key={l.id} className="flex gap-2 text-[11px] py-0.5" style={{ borderBottom: `1px solid ${C.panel2}` }}>
                  <span style={{ width: 90, color: C.sub }}>{l.banco}</span><span style={{ width: 70, color: C.sub }}>{dBR(l.data)}</span>
                  <span className="flex-1 truncate">{l.historico}</span>
                  <span style={{ color: corValor(l.valor), width: 80, textAlign: "right" }}>{brl(l.valor)}</span>
                </div>
              ))}
            </div>
            <div className="text-[11px] mt-1" style={{ color: C.sub }}>Obs.: na leitura vale a prioridade — se uma palavra-chave acima casar antes, ela vence.</div>
          </div>
        )}
      </div>

      {erro && <div className="text-xs mt-3" style={{ color: C.red }}>{erro}</div>}
      <div className="flex justify-end gap-2 mt-5">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ background: C.panel2 }}>Cancelar</button>
        <button onClick={salvar} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>Salvar</button>
      </div>
    </Modal>
  );
}

/* ============================================================
   CONTABILIDADE — pacote mensal de documentos
   ============================================================ */
const MESES_AB = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const mesAnoCurto = (c) => { const [a, m] = String(c || "").split("-"); return `${MESES_AB[Number(m) - 1] || "?"} ${String(a).slice(2)}`; };

function Contabilidade({ user, comp, setComp, irRecebimentos }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState(null);

  const carregar = async () => {
    setErro("");
    try {
      const r = await fetch(`/api/fin/contab?u=${user.id}&competencia=${comp}`);
      const j = await r.json();
      if (!r.ok) { setErro(j.error || "Erro ao carregar."); setD(null); return; }
      setD(j); setEmail(j.email || "");
    } catch { setErro("Falha de conexão."); }
  };
  useEffect(() => { setD(null); setAviso(null); carregar(); }, [comp]);

  // v396 — arquivo solto fora de um card não abre no navegador
  useEffect(() => {
    const evita = (e) => { if (Array.from(e.dataTransfer?.types || []).includes("Files")) e.preventDefault(); };
    window.addEventListener("dragover", evita); window.addEventListener("drop", evita);
    return () => { window.removeEventListener("dragover", evita); window.removeEventListener("drop", evita); };
  }, []);
  const subir = async (categoria, tipoId, files) => {
    const itens = Array.from(files || []);
    if (!itens.length) return;
    let ok = 0; const problemas = [], extra = [];
    for (const f of itens) {
      const b64 = await readB64(f);
      const r = await fetch("/api/fin/contab", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuarioId: user.id, competencia: comp, categoria, tipoId, nome: f.name, conteudo: b64 }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && j.error) { problemas.push(`${f.name}: ${j.error}`); continue; }
      (j.resultados || []).forEach((x) => {
        if (x.ok) ok++; else problemas.push(`${x.nome}: ${x.erro}`);
        if (x.saidas) extra.push(`${x.saidas.lidas} nota(s) lida(s), ${x.saidas.pdfs} DANFE(s)${x.saidas.canceladas ? `, ${x.saidas.canceladas} cancelada(s) fora do cruzamento` : ""}${x.saidas.semMovimento ? `, ${x.saidas.semMovimento} sem lançamento no movimento fiscal (em vermelho lá)` : ""}${x.saidas.soRegistro ? `, ${x.saidas.soRegistro} só registrada(s) no movimento fiscal` : ""}`);   // v360
      });
    }
    setAviso({ tipo: problemas.length ? "erro" : "ok", texto: `${ok} arquivo(s) guardado(s).${extra.length ? " " + extra.join(" · ") + "." : ""}${problemas.length ? " Problemas: " + problemas.join(" · ") : ""}` });
    carregar();
  };

  const excluir = async (doc) => {
    if (!(await confirmar(doc.arquivoId ? `Excluir ${doc.nome}? Ele também sai da Importação e os lançamentos dele saem da DRE.` : `Excluir ${doc.nome} do pacote da contabilidade?`))) return;   // v751
    await fetch(`/api/fin/contab/${doc.id}?u=${user.id}`, { method: "DELETE" });
    carregar();
  };

  const gerarRecebimentos = async () => {
    const r = await fetch(`/api/fin/recebimentos/xlsx?u=${user.id}&competencia=${comp}&salvar=1`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setAviso({ tipo: "erro", texto: j.error || "Gere a planilha na guia Recebimentos primeiro." }); return; }
    setAviso({ tipo: "ok", texto: `Planilha de recebimentos guardada (${j.linhas} linha(s)).` });
    carregar();
  };

  // v1247 — pacote das NF-e emitidas pelo ERP (XML + DANFE PDF + eventos). Sai sozinho no dia 2 do mês seguinte.
  const gerarPacoteNfe = async () => {
    setAviso({ tipo: "ok", texto: "Montando o pacote das NF-e do ERP (XML, DANFE em PDF e eventos)…" });
    let r = await fetch(`/api/fin/contab/pacoteNfe?u=${user.id}&competencia=${comp}`);
    let j = await r.json().catch(() => ({}));
    if (r.status === 409 && j.error && window.confirm(`${j.error}\n\nTrocar pelo pacote do ERP?`)) { r = await fetch(`/api/fin/contab/pacoteNfe?u=${user.id}&competencia=${comp}&forcar=1`); j = await r.json().catch(() => ({})); }
    if (!r.ok) { setAviso({ tipo: "erro", texto: j.error || "Não foi possível montar o pacote." }); return; }
    setAviso({ tipo: "ok", texto: j.vazio ? "Nenhuma NF-e de produção emitida pelo ERP neste mês." : `Pacote guardado: ${j.notas} nota(s), ${j.pdfs} DANFE(s) em PDF, ${j.eventos} evento(s).` });
    carregar();
  };

  const salvarEmail = async () => {
    await fetch("/api/fin/contab", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, email }) });
    carregar();
  };

  const enviar = async () => {
    if (!email) { setAviso({ tipo: "erro", texto: "Preencha o e-mail da contabilidade." }); return; }
    if (!(await confirmar(`Enviar ${docs.length} arquivo(s) de ${nomeComp(comp)} para ${email}?`))) return;
    setEnviando(true);
    const r = await fetch("/api/fin/contab/enviar", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: user.id, competencia: comp, email, mensagem: msg }),
    });
    const j = await r.json().catch(() => ({}));
    setEnviando(false);
    setAviso(r.ok ? { tipo: "ok", texto: `Enviado para ${email}: ${j.arquivos} arquivo(s), ${kb(j.tamanho)}.` } : { tipo: "erro", texto: j.error || "Erro no envio." });
    carregar();
  };

  const docs = d?.docs || [];
  const doExtrato = (tipoId, formato) => docs.find((x) => x.categoria === "EXTRATO" && x.tipoId === tipoId && x.formato === formato) || null;
  const daCategoria = (k) => docs.filter((x) => x.categoria === k);

  const faltaExtrato = (d?.bancos || []).filter((b) => !doExtrato(b.id, "PDF") || !doExtrato(b.id, "OFX")).length;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4 mb-5">
        <SeletorMes comp={comp} setComp={setComp} />
        {d && (
          <div className="flex flex-wrap gap-2">
            <Pilula cor={C.green} bg={C.greenSoft} txt={`${docs.length} arquivo(s) no pacote`} />
            {faltaExtrato > 0 && <Pilula cor={C.red} bg={C.redSoft} txt={`${faltaExtrato} banco(s) sem PDF ou OFX`} />}
            {d.notasSaida > 0 && <Pilula cor={C.blue} bg={C.blueSoft} txt={`${d.notasSaida} nota(s) de saída lida(s)`} />}
          </div>
        )}
      </div>

      {erro && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {aviso && (
        <div className="p-3 rounded mb-4 flex items-start gap-2 text-sm"
          style={{ background: aviso.tipo === "ok" ? C.greenSoft : C.redSoft, color: aviso.tipo === "ok" ? C.green : C.red }}>
          <div className="flex-1">{aviso.texto}</div>
          <button onClick={() => setAviso(null)}><X size={14} /></button>
        </div>
      )}
      {!d && !erro && <div style={{ color: C.sub }}>Carregando…</div>}

      {d && (
        <>
          <div className="rounded-xl p-3 mb-6 text-xs flex items-start gap-2" style={{ background: C.blueSoft, color: C.text }}>
            <HelpCircle size={15} className="shrink-0 mt-0.5" style={{ color: C.blue }} />
            <div>
              O <b>PDF do extrato</b> chega sozinho quando você envia na guia <b>Importação</b> — aqui ele aparece já renomeado no padrão
              (<b>EXTRATO BRADESCO {mesAnoCurto(comp)} PDF</b>). O <b>OFX</b> pode ser enviado aqui ou lá no mesmo card.
              Os <b>XMLs das notas de saída</b> alimentam o cruzamento da guia Recebimentos.
            </div>
          </div>

          {/* v1035 — SPED Fiscal gerado pelo ERP */}
          <SpedErp user={user} comp={comp} />

          {/* ---- extratos ---- */}
          <div className="flex items-center gap-2 mb-3">
            <div className="text-xs font-bold tracking-wider" style={{ color: C.navy }}>EXTRATOS · PDF + OFX POR BANCO</div>
            <div className="flex-1 h-px" style={{ background: C.line }} />
          </div>
          <div className="grid gap-4 mb-8" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
            {d.bancos.map((b) => (
              <CardContabExtrato key={b.id} banco={b} user={user} comp={comp}
                pdf={doExtrato(b.id, "PDF")} ofx={doExtrato(b.id, "OFX")}
                onSubir={(fs) => subir("EXTRATO", b.id, fs)} onExcluir={excluir} />
            ))}
          </div>

          {/* ---- outros documentos ---- */}
          <div className="flex items-center gap-2 mb-3">
            <div className="text-xs font-bold tracking-wider" style={{ color: C.navy }}>DEMAIS DOCUMENTOS DO MÊS</div>
            <div className="flex-1 h-px" style={{ background: C.line }} />
          </div>
          <div className="grid gap-4 mb-8" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))" }}>
            {d.categorias.map((cat) => (
              <CardContabCategoria key={cat.k} cat={cat} user={user} docs={daCategoria(cat.k)}
                onSubir={(fs) => subir(cat.k, null, fs)} onExcluir={excluir}
                acao={cat.k === "RECEBIMENTOS" ? { txt: "Gerar da guia Recebimentos", fn: gerarRecebimentos, ver: irRecebimentos }
                  : cat.k === "SAIDAS" ? { txt: "Gerar das NF-e do ERP", fn: gerarPacoteNfe } : null} />
            ))}
          </div>

          {/* ---- envio ---- */}
          <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}`, borderTop: `3px solid ${C.accent}` }}>
            <div className="font-semibold flex items-center gap-2 mb-1" style={{ color: C.text }}>
              <Send size={16} style={{ color: C.accent }} /> Enviar o pacote para a contabilidade
            </div>
            <div className="text-xs mb-3" style={{ color: C.sub }}>
              Um ZIP com tudo deste mês, organizado em pastas: <b>CONTABILIDADE MERIDIAN {mesAnoCurto(comp)}.zip</b>
            </div>

            <div className="flex flex-wrap gap-3 items-end">
              <div style={{ minWidth: 280 }}>
                <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>E-mail da contabilidade</div>
                <div className="flex gap-2">
                  <input value={email} onChange={(e) => setEmail(e.target.value)} onBlur={salvarEmail}
                    placeholder="contabilidade@escritorio.com.br" type="email"
                    className="flex-1 rounded-lg px-3 py-2 text-sm" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} />
                </div>
              </div>
              <div className="flex-1" style={{ minWidth: 260 }}>
                <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Recado no e-mail (opcional)</div>
                <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="EX.: FALTOU O EXTRATO DO INTER, CONTA SEM MOVIMENTO"
                  className="w-full rounded-lg px-3 py-2 text-sm uppercase" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} />
              </div>
              <a href={`/api/fin/contab/zip?u=${user.id}&competencia=${comp}`}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold"
                style={{ border: `1px solid ${C.accent}`, color: C.accent, opacity: docs.length ? 1 : 0.4, pointerEvents: docs.length ? "auto" : "none" }}>
                <Download size={15} /> Baixar ZIP
              </a>
              <button onClick={enviar} disabled={enviando || !docs.length || !d.emailPronto}
                className="ce-bt ce-bt-p flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold"
                style={{ background: C.accent, color: "#fff", opacity: enviando || !docs.length || !d.emailPronto ? 0.5 : 1 }}>
                {enviando ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} {enviando ? "Enviando…" : "Enviar por e-mail"}
              </button>
            </div>

            {!d.emailPronto && (
              <div className="mt-3 p-2 rounded text-xs" style={{ background: C.yellowSoft, color: C.yellow }}>
                O envio por e-mail ainda não está ligado na VPS. Acrescente no <b>/opt/compras-e-estoque/.env</b>:
                <span className="font-mono"> RESEND_API_KEY=re_… </span> e
                <span className="font-mono"> RESEND_FROM=Meridian &lt;financeiro@seu-dominio.com.br&gt; </span>
                e suba os containers de novo. Enquanto isso, use <b>Baixar ZIP</b>.
              </div>
            )}

            {d.envios.length > 0 && (
              <div className="mt-4">
                <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Envios deste mês</div>
                <div className="flex flex-col gap-1">
                  {d.envios.map((e) => (
                    <div key={e.id} className="text-[11px] flex flex-wrap items-center gap-2 rounded px-2 py-1" style={{ background: C.panel2 }}>
                      <span className="px-1.5 rounded font-semibold" style={{ background: e.status === "ENVIADO" ? C.greenSoft : C.redSoft, color: e.status === "ENVIADO" ? C.green : C.red }}>{e.status}</span>
                      <span style={{ color: C.text }}>{e.email}</span>
                      <span style={{ color: C.sub }}>{e.arquivos} arq · {kb(e.tamanho)} · {dataHora(e.createdAt)}{e.enviadoPorNome ? ` · ${e.enviadoPorNome}` : ""}</span>
                      {e.erro && <span style={{ color: C.red }}>{e.erro}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SlotArquivo({ doc, formato, user, onExcluir, onPedir, dica }) {
  const inp = useRef(null);
  return (
    <div className="rounded-lg px-2 py-1.5 flex items-center gap-2"
      style={{ background: doc ? C.panel2 : "transparent", border: doc ? "none" : `1px dashed ${C.line}` }}>
      {formato === "PDF" ? <FileText size={15} className="shrink-0" style={{ color: doc ? C.accent : C.sub }} />
        : <FileCode2 size={15} className="shrink-0" style={{ color: doc ? C.blue : C.sub }} />}
      {doc ? (
        <>
          <a href={`/api/fin/contab/${doc.id}?u=${user.id}`} target="_blank" rel="noopener" className="flex-1 min-w-0">
            <div className="text-xs font-medium truncate" style={{ color: C.text }} title={doc.nome}>{doc.nome}</div>
            <div className="text-[11px]" style={{ color: C.sub }}>
              {kb(doc.tamanho)} · {doc.arquivoId ? "cópia da Importação" : dataHora(doc.createdAt)}
            </div>
          </a>
          {podeImportar(user, "docsFinanceiros") && <button onClick={() => onExcluir(doc)} style={{ color: C.sub }}
            title={doc.arquivoId ? "Exclui também o documento da Importação e os lançamentos dele (saem da DRE)" : "Excluir"}>
            <Trash2 size={14} />
          </button>}
        </>
      ) : !podeImportar(user, "docsFinanceiros") ? <span className="flex-1 text-xs" style={{ color: C.sub }}>{formato} não enviado</span> : (
        <>
          <input ref={inp} type="file" accept={formato === "PDF" ? ".pdf" : ".ofx"} className="hidden"
            onChange={(e) => { onPedir(e.target.files); e.target.value = ""; }} />
          <button onClick={() => inp.current?.click()} className="flex-1 text-left text-xs" style={{ color: C.sub }}>
            Enviar <b>{formato}</b>{dica ? ` · ${dica}` : ""}
          </button>
        </>
      )}
    </div>
  );
}

// v396 — arrastar e soltar arquivos num card (contador evita o "pisca" ao passar por cima dos elementos de dentro)
function useSoltar(pode, onFiles) {
  const [n, setN] = useState(0);
  const tem = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
  return {
    drag: n > 0,
    props: !pode ? {} : {
      onDragEnter: (e) => { if (!tem(e)) return; e.preventDefault(); setN((x) => x + 1); },
      onDragOver: (e) => { if (!tem(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; },
      onDragLeave: (e) => { if (!tem(e)) return; setN((x) => Math.max(0, x - 1)); },
      onDrop: (e) => { if (!tem(e)) return; e.preventDefault(); e.stopPropagation(); setN(0); if (e.dataTransfer.files?.length) onFiles(e.dataTransfer.files); },
    },
  };
}

function CardContabExtrato({ banco, user, comp, pdf, ofx, onSubir, onExcluir }) {
  const sol = useSoltar(podeImportar(user, "docsFinanceiros"), onSubir);
  const n = (pdf ? 1 : 0) + (ofx ? 1 : 0);
  const st = n === 2 ? ["Completo", C.green, C.greenSoft, CheckCircle2] : n === 1 ? ["Falta 1", C.yellow, C.yellowSoft, AlertTriangle] : ["Pendente", C.red, C.redSoft, Clock];
  const Ico = st[3];
  return (
    <div className="rounded-xl flex flex-col" {...sol.props} title="Arraste o PDF e/ou o OFX do extrato para cá"
      style={{ background: sol.drag ? C.accentSoft : C.panel, border: `1px ${sol.drag ? "dashed" : "solid"} ${sol.drag ? C.accent : C.line}`, borderTop: `3px solid ${st[1]}` }}>
      <div className="p-4 pb-2 flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold" style={{ color: C.text }}>{banco.banco}</div>
          <div className="text-xs mt-0.5" style={{ color: C.sub }}>Extrato de conta corrente</div>
        </div>
        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold shrink-0" style={{ color: st[1], background: st[2] }}>
          <Ico size={12} /> {st[0]}
        </span>
      </div>
      <div className="px-4 pb-4 flex flex-col gap-1.5">
        <SlotArquivo doc={pdf} formato="PDF" user={user} onExcluir={onExcluir} onPedir={onSubir} dica="ou envie na Importação" />
        <SlotArquivo doc={ofx} formato="OFX" user={user} onExcluir={onExcluir} onPedir={onSubir} />
      </div>
    </div>
  );
}

function CardContabCategoria({ cat, user, docs, onSubir, onExcluir, acao }) {
  const inp = useRef(null);
  const sol = useSoltar(podeImportar(user, "docsFinanceiros"), onSubir);
  const drag = sol.drag;
  const ok = docs.length > 0;
  const aceita = cat.formatos.map((f) => "." + f.toLowerCase()).join(",");
  return (
    <div className="rounded-xl flex flex-col"
      style={{ background: drag ? C.accentSoft : C.panel, border: `1px ${drag ? "dashed" : "solid"} ${drag ? C.accent : C.line}`, borderTop: `3px solid ${ok ? C.green : C.red}` }}
      {...sol.props} title={`Arraste ${cat.multiplo ? "os arquivos" : "o arquivo"} para cá`}>
      <div className="p-4 pb-2 flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold" style={{ color: C.text }}>{cat.label}</div>
          <div className="text-xs mt-0.5" style={{ color: C.sub }}>{cat.descricao}</div>
        </div>
        <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold shrink-0"
          style={{ color: ok ? C.green : C.red, background: ok ? C.greenSoft : C.redSoft }}>
          {ok ? <><CheckCircle2 size={12} /> {docs.length}</> : <><Clock size={12} /> Pendente</>}
        </span>
      </div>

      {docs.length > 0 && (
        <div className="px-4 pb-2 flex flex-col gap-1" style={{ maxHeight: 220, overflowY: "auto" }}>
          {docs.map((doc) => (
            <div key={doc.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5" style={{ background: C.panel2 }}>
              <Paperclip size={14} className="shrink-0" style={{ color: C.accent }} />
              <a href={`/api/fin/contab/${doc.id}?u=${user.id}`} target="_blank" rel="noopener" className="flex-1 min-w-0">
                <div className="text-xs font-medium truncate" style={{ color: C.text }} title={doc.nomeOriginal || doc.nome}>{doc.nome}</div>
                <div className="text-[11px]" style={{ color: C.sub }}>{kb(doc.tamanho)} · {dataHora(doc.createdAt)}</div>
              </a>
              {podeImportar(user, "docsFinanceiros") && <button onClick={() => onExcluir(doc)} title="Excluir" style={{ color: C.sub }}><Trash2 size={14} /></button>}
            </div>
          ))}
        </div>
      )}

      <div className="px-4 pb-4 mt-auto flex flex-col gap-2">
        {podeImportar(user, "docsFinanceiros") && <>
        <input ref={inp} type="file" accept={aceita} multiple={cat.multiplo} className="hidden"
          onChange={(e) => { onSubir(e.target.files); e.target.value = ""; }} />
        <button onClick={() => inp.current?.click()}
          className="w-full flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium"
          style={{ border: `1px dashed ${C.accent}`, color: "#001E41", background: drag ? C.accentSoft : "transparent" }}>
          <Upload size={15} /> {docs.length ? "Enviar mais" : `Enviar ${cat.formatos.join(" / ")}`}
        </button>
        {cat.multiplo && <div className="text-[11px] text-center" style={{ color: C.sub }}>aceita vários arquivos ou um ZIP</div>}
        </>}
        {acao && (
          <div className="flex gap-2">
            <button onClick={acao.fn} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold"
              style={{ background: C.panel2, color: C.navy }}>
              <FileSpreadsheet size={13} /> {acao.txt}
            </button>
            {acao.ver && <button onClick={acao.ver} className="px-3 rounded-lg text-xs font-semibold" style={{ background: C.panel2, color: C.sub }} title="Abrir a guia Recebimentos">
              <ChevR size={14} />
            </button>}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   RECEBIMENTOS — planilha editável (base dos impostos)
   ============================================================ */
const BLOCO_COR = { CREDITO: [C.blue, C.blueSoft], BOLETO: [C.green, C.greenSoft], CONFIRMAR: [C.yellow, C.yellowSoft] };

function Cel({ valor, tipo = "texto", largura, onSalvar, placeholder, fundo, title }) {
  const [v, setV] = useState(valor ?? "");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { setV(valor ?? ""); }, [valor]);
  const mudou = String(v ?? "") !== String(valor ?? "");
  const gravando = useRef(false);
  const gravar = async () => {
    if (!mudou || gravando.current) return;
    gravando.current = true; setSalvando(true);
    await onSalvar(v);
    gravando.current = false; setSalvando(false);
  };
  // v1523 — salva sozinho 1,2 s depois de parar de digitar (data: assim que muda)
  useEffect(() => {
    if (!mudou) return;
    const t = setTimeout(gravar, tipo === "data" ? 300 : 1200);
    return () => clearTimeout(t);
  }, [v]);
  return (
    <input
      value={v} onChange={(e) => setV(e.target.value)} onBlur={gravar}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setV(valor ?? ""); }}
      type={tipo === "data" ? "date" : "text"} placeholder={placeholder} title={title}
      className={`rounded px-1.5 py-1 text-xs w-full ${tipo === "valor" ? "text-right" : ""} ${tipo === "texto" ? "uppercase" : ""}`}
      style={{ width: largura, border: `1px solid ${mudou ? C.accent : "transparent"}`, background: salvando ? C.accentSoft : fundo || "transparent", color: C.text, fontWeight: fundo ? 600 : undefined }} />
  );
}

// v367 — nome do pagador com autocompletar dos clientes cadastrados; escolher um corrige o CNPJ.
// Sem nenhum cliente parecido: fica o que foi digitado e o CNPJ em branco para digitar.
function CelCliente({ valor, clientes, onEscolher }) {
  const [v, setV] = useState(valor ?? "");
  const [aberto, setAberto] = useState(false);
  const [i, setI] = useState(0);
  const [pos, setPos] = useState(null);   // lista em position:fixed para não ser cortada pela rolagem da tabela
  const marcarPos = (el) => { const r = el.getBoundingClientRect(); setPos({ top: r.bottom + 2, left: r.left, width: Math.max(r.width, 320) }); };
  useEffect(() => { setV(valor ?? ""); }, [valor]);
  const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const q = norm(v).trim();
  const ops = q.length < 2 ? [] : (clientes || []).filter((c) => norm(`${c.nome} ${c.fantasia || ""} ${c.cnpj || ""}`).includes(q) || q.split(/\s+/).every((w) => norm(`${c.nome} ${c.fantasia || ""}`).includes(w))).slice(0, 8);
  const escolher = (c) => { setAberto(false); setV(c.nome); onEscolher(c.nome, c.cnpj); };
  const sair = () => {
    setTimeout(() => {
      setAberto(false);
      if (String(v ?? "") === String(valor ?? "")) return;
      onEscolher(String(v).toUpperCase().trim(), ops.length ? undefined : "");   // sem cliente parecido → CNPJ em branco
    }, 150);
  };
  return (
    <div className="relative">
      <input value={v} onChange={(e) => { setV(e.target.value); setAberto(true); setI(0); marcarPos(e.currentTarget); }} onFocus={(e) => { setAberto(true); marcarPos(e.currentTarget); }} onBlur={sair}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, ops.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
          else if (e.key === "Enter") { if (aberto && ops[i]) { e.preventDefault(); escolher(ops[i]); } else e.currentTarget.blur(); }
          else if (e.key === "Escape") { setV(valor ?? ""); setAberto(false); }
        }}
        placeholder="—" className="rounded px-1.5 py-1 text-xs w-full uppercase"
        style={{ border: `1px solid ${String(v ?? "") !== String(valor ?? "") ? C.accent : "transparent"}`, background: "transparent", color: C.text }} />
      {aberto && ops.length > 0 && pos && (
        <div className="fixed z-50 rounded-lg shadow-lg overflow-auto" style={{ top: pos.top, left: pos.left, width: pos.width, background: C.panel, border: `1px solid ${C.line}`, maxHeight: 240 }}>
          {ops.map((c, k) => (
            <button key={`${c.cnpj}${k}`} onMouseDown={(e) => { e.preventDefault(); escolher(c); }}
              className="w-full text-left px-2 py-1.5 text-xs" style={{ background: k === i ? C.accentSoft : "transparent" }}>
              <div className="font-semibold" style={{ color: C.text }}>{c.nome}</div>
              <div style={{ color: C.sub }}>{c.cnpj || "sem CNPJ"}{c.fantasia && c.fantasia !== c.nome ? ` · ${c.fantasia}` : ""}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// v362 — tipo do recebimento: créditos ENTRADA/RESTANTE/TOTAL; boletos parcela k/n ou TOTAL
// v1208 — quadro de sugestões de NF/origem de um recebimento (tempo real)
function SugestoesNf({ linha, user, onClose, onAplicado }) {
  const [r, setR] = useState(null), [ap, setAp] = useState(false);
  useEffect(() => { fetch(`/api/fin/recebimentos/${linha.id}?u=${user.id}`).then((x) => x.json()).then(setR).catch(() => setR({ error: "Não foi possível buscar." })); }, [linha.id]);
  const dBR = (x) => (x ? new Date(x).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");
  const aplicar = async (nfs, desconto) => {
    setAp(true);
    const x = await fetch(`/api/fin/recebimentos/${linha.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, nfs, desconto: !!desconto }) }).then((y) => y.json()).catch((e) => ({ error: e.message }));
    setAp(false);
    if (x.error) return alert(x.error);
    onAplicado();
  };
  return (
    <div onClick={onClose} className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,.4)" }}>
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl p-4 text-xs" style={{ maxWidth: 720, maxHeight: "86vh", overflowY: "auto", background: C.panel }}>
        <div className="flex items-center mb-1"><b className="text-sm" style={{ color: C.navy }}>Origem do recebimento · R$ {brl(linha.valor)}</b><button className="ml-auto" onClick={onClose}><X size={16} /></button></div>
        <div className="mb-3" style={{ color: C.sub }}>{linha.nomePagador || "—"}{(r?.cnpj || linha.cnpj) ? ` · ${r?.cnpj || linha.cnpj}` : ""} · {dBR(linha.data)}</div>
        {!r ? <div style={{ color: C.sub }}><Loader2 size={14} className="inline animate-spin" /> Buscando NFs do cliente (todos os meses) e contas a receber em aberto…</div> : r.error ? <div style={{ color: C.red }}>{r.error}</div> : <>
          {r.aviso && <div className="mb-2 px-2 py-1.5 rounded-md" style={{ background: C.yellowSoft, color: C.yellow }}>{r.aviso}</div>}
          <div className="font-bold mb-1" style={{ color: C.navy }}>Sugestões</div>
          {!r.sugestoes.length ? <div className="mb-3" style={{ color: C.sub }}>Nada bate com R$ {brl(linha.valor)}. Veja as NFs em aberto do cliente abaixo.</div> : r.sugestoes.map((s, i) => (
            <div key={i} className="flex items-center gap-2 rounded-lg px-2 py-1.5 mb-1" style={{ border: `1px solid ${C.line}`, background: i === 0 ? C.yellowSoft : undefined }}>
              <div className="flex-1 min-w-0">
                <b>{s.nfs.map((x) => (x.numero ? `NF ${x.numero}` : x.conta?.titulo || "conta")).join(" + ")}</b>
                <span style={{ color: C.sub }}> · {s.motivo}{s.cliente ? "" : " · outro cliente"}</span>
                <div className={s.desconto ? "" : "truncate"} style={{ color: C.sub }}>{s.nfs.map((x) => `${x.numero ? `NF ${x.numero}` : "conta"}: R$ ${brl(x.valor)}${x.valorNf && x.valorNf !== x.valor ? ` de R$ ${brl(x.valorNf)}` : ""}${x.emissao ? ` · emitida ${dBR(x.emissao)}` : ""}${x.tipo ? ` · ${x.tipo}` : ""}`).join(" | ")}</div>
              </div>
              <button disabled={ap} onClick={() => aplicar(s.nfs, s.desconto)} className="ce-bt px-2 py-1 rounded-md font-semibold text-white" style={{ background: C.accent }}>{s.nfs.length > 1 ? `Usar (divide em ${s.nfs.length})` : "Usar"}</button>
            </div>))}
          <div className="font-bold mt-3 mb-1" style={{ color: C.navy }}>NFs {r.grupo ? `do grupo ${r.grupo}` : "do cliente"} com saldo a receber ({r.abertas.length})</div>
          {!r.abertas.length ? <div style={{ color: C.sub }}>Nenhuma NF em aberto encontrada para este cliente{!r.cnpj ? " (sem CNPJ/nome reconhecido — preencha o CNPJ da linha)" : ""}.</div> : (
            <table className="w-full"><tbody>{r.abertas.map((a) => (
              <tr key={a.numero} style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="py-1"><b>NF {a.numero}</b>{a.grupo ? <div className="truncate" style={{ color: C.sub, maxWidth: 200 }}>{a.destNome}</div> : null}</td><td>{dBR(a.emissao)}</td><td className="text-right">R$ {brl(a.valorNf)}</td><td className="text-right" style={{ color: C.green }}>saldo R$ {brl(a.saldo)}</td>
                <td className="text-right"><button disabled={ap} onClick={() => aplicar([{ numero: a.numero, valor: linha.valor, tipo: Math.abs(a.saldo - Number(linha.valor)) < 0.02 ? (a.saldo === a.valorNf ? "TOTAL" : "RESTANTE") : "ENTRADA", destNome: a.destNome, destCnpj: a.destCnpj }])} className="underline" style={{ color: C.navy }}>usar</button></td>
              </tr>))}</tbody></table>)}
        </>}
      </div>
    </div>
  );
}

function TipoReceb({ valor, boleto, onSalvar }) {
  const n = Number((String(valor || "").match(/\/(\d+)$/) || [])[1]) || 0;
  const ops = boleto
    ? ["TOTAL", ...(n > 1 ? Array.from({ length: n }, (_, i) => `${i + 1}/${n}`) : [2, 3, 4, 5, 6].flatMap((m) => Array.from({ length: m }, (_, i) => `${i + 1}/${m}`)))]
    : ["ENTRADA", "RESTANTE", "TOTAL"];
  if (valor && !ops.includes(valor)) ops.unshift(valor);
  return (
    <select value={valor || ""} onChange={(e) => onSalvar(e.target.value)} className="rounded px-1 py-1 text-xs w-full"
      style={{ border: `1px solid ${C.line}`, background: "#fff", color: valor ? C.text : C.sub, fontWeight: valor === "TOTAL" ? 700 : 400 }}>
      <option value="">—</option>
      {ops.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

// v1523 — lixeira dos recebimentos: o que foi excluído fica 30 dias e não volta sozinho na geração do extrato
function LixeiraRecebimentos({ user, comp, onClose, onRestaurou }) {
  const [itens, setItens] = useState(null);
  const [erro, setErro] = useState("");
  const [rest, setRest] = useState(null);
  const ler = () => fetch(`/api/fin/recebimentos/lixeira?u=${user.id}&competencia=${comp}`).then((r) => r.json()).then((j) => (j.error ? setErro(j.error) : setItens(j.itens || []))).catch(() => setErro("Falha de conexão."));
  useEffect(() => { ler(); }, [comp]);
  const restaurar = async (x) => {
    setRest(x.id);
    const r = await fetch("/api/fin/recebimentos/lixeira", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, id: x.id }) });
    const j = await r.json().catch(() => ({}));
    setRest(null);
    if (!r.ok) { setErro(j.error || "Erro ao restaurar."); return; }
    onRestaurou(); ler();
  };
  const dBr = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div className="rounded-xl w-full max-h-[90vh] flex flex-col" style={{ background: C.panel, maxWidth: 900 }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <b className="flex items-center gap-2" style={{ color: C.navy }}><Trash2 size={17} /> Lixeira dos recebimentos · {comp.split("-").reverse().join("/")}</b>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-5 overflow-auto">
          <div className="text-xs mb-3" style={{ color: C.sub }}>Linhas excluídas ficam aqui por 30 dias e não voltam quando o extrato é relido. Restaurar devolve a linha como estava.</div>
          {erro && <div className="text-sm mb-2" style={{ color: C.red }}>{erro}</div>}
          {!itens ? <div className="text-sm flex items-center gap-2" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> Carregando…</div>
            : !itens.length ? <div className="text-sm" style={{ color: C.sub }}>Nenhuma linha excluída neste mês nos últimos 30 dias.</div> : (
            <table className="w-full text-xs">
              <thead><tr style={{ color: C.sub }}>{["Data", "Natureza", "Valor", "NF", "Pagador", "Excluída em", "Por", "Restam", ""].map((h) => <th key={h} className="text-left py-1.5 px-1">{h}</th>)}</tr></thead>
              <tbody>{itens.map((x) => (
                <tr key={x.id} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td className="py-1.5 px-1">{dBr(x.data)}</td>
                  <td className="px-1">{x.titulo || "—"}</td>
                  <td className="px-1 text-right font-semibold">{brl(x.valor)}</td>
                  <td className="px-1">{x.nf || "—"}</td>
                  <td className="px-1 truncate" style={{ maxWidth: 240 }} title={x.obs || ""}>{x.nomePagador || "—"}</td>
                  <td className="px-1">{new Date(x.excluidoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</td>
                  <td className="px-1">{x.excluidoPor || "—"}</td>
                  <td className="px-1">{x.diasRestantes} dia(s)</td>
                  <td className="px-1 text-right">
                    <button onClick={() => restaurar(x)} disabled={rest === x.id} className="ce-bt flex items-center gap-1 px-2 py-1 rounded-lg font-semibold text-white" style={{ background: C.navy }}>
                      {rest === x.id ? <Loader2 size={12} className="animate-spin" /> : <Undo2 size={12} />} Restaurar</button>
                  </td>
                </tr>))}
              </tbody>
            </table>)}
        </div>
      </div>
    </div>
  );
}

function Recebimentos({ user, comp, setComp }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState("");
  const [ia, setIa] = useState(null);
  const [sel, setSel] = useState(() => new Set());   // v362 — linhas marcadas para excluir juntas
  const [lixeira, setLixeira] = useState(false);   // v1523
  const marcar = (ids, on) => setSel((s0) => { const n = new Set(s0); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const excluirSel = async () => {
    if (!sel.size || !(await confirmar(`Excluir ${sel.size} linha(s) selecionada(s)? Elas ficam 30 dias na Lixeira.`))) return;
    const r = await fetch("/api/fin/recebimentos", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ids: [...sel] }) });
    const j = await r.json().catch(() => ({}));
    setAviso(r.ok ? { tipo: "ok", texto: `${j.excluidas} linha(s) movida(s) para a Lixeira (30 dias para restaurar).` } : { tipo: "erro", texto: j.error || "Erro ao excluir." });
    setSel(new Set()); carregar();
  };

  const carregar = async () => {
    setErro("");
    try {
      const r = await fetch(`/api/fin/recebimentos?u=${user.id}&competencia=${comp}`);
      const j = await r.json();
      if (!r.ok) { setErro(j.error || "Erro ao carregar."); setD(null); return; }
      setD(j);
    } catch { setErro("Falha de conexão."); }
  };
  // v1212 — sem botões: ao abrir o mês, gera do extrato/cobranças (preserva o que foi editado) e sugere as NFs, sozinho
  const [auto, setAuto] = useState("");
  const [ord, setOrd] = useState({ k: "data", dir: "asc" });   // v1214
  const ordenar = (k) => setOrd((o) => (o.k === k ? { k, dir: o.dir === "asc" ? "desc" : "asc" } : { k, dir: "asc" }));
  useEffect(() => {
    let vivo = true;
    setD(null); setAviso(null); setSel(new Set());
    (async () => {
      await carregar();
      setAuto("Atualizando com o extrato e sugerindo NFs…");
      const post = (b) => fetch("/api/fin/recebimentos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, competencia: comp, ...b }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const g = await post({});
      const j = await post({ acao: "sugerir" });
      if (!vivo) return;
      setAuto("");
      if (j || g) setD(j || g);
    })();
    return () => { vivo = false; };
  }, [comp]);

  // v1208 — sugestão de NF/origem em tempo real: NFs do cliente de qualquer mês, contas a receber em aberto, somas de NFs
  const [sugNf, setSugNf] = useState(null);   // linha com o quadro de sugestões aberto
  const sugerirTodas = async () => {
    setOcupado("sugerir");
    const r = await fetch("/api/fin/recebimentos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, competencia: comp, acao: "sugerir" }) });
    const j = await r.json().catch(() => ({}));
    setOcupado("");
    if (!r.ok) { setAviso({ tipo: "erro", texto: j.error || "Erro ao sugerir." }); return; }
    setD(j);
    setAviso({ tipo: "ok", texto: `${j.analisadas} entrada(s) sem NF analisadas: ${j.nfs} com NF/origem sugerida (amarelo)${j.somas ? ` · ${j.somas} parecem ser soma de várias NFs/contas (veja a OBS)` : ""}${j.descontos ? ` · ${j.descontos} desconto(s) de duplicatas abertos nas parcelas do contrato` : ""}. Clique no ✦ da NF para ver todas as opções.` });
  };
  const gerar = async () => {
    setOcupado("gerar");
    const r = await fetch("/api/fin/recebimentos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, competencia: comp }) });
    const j = await r.json().catch(() => ({}));
    setOcupado("");
    if (!r.ok) { setAviso({ tipo: "erro", texto: j.error || "Erro ao gerar." }); return; }
    setD(j);
    setAviso({ tipo: "ok", texto: `${j.criadas} linha(s) geradas do extrato e das cobranças`
      + (j.preservadas ? ` · ${j.preservadas} linha(s) suas preservadas` : "")
      + (j.ignoradas ? ` · ${j.ignoradas} crédito(s) da própria Meridian (R$ ${brl(j.ignoradasValor)}) ficaram de fora: é conciliação entre contas, não recebimento` : "")
      + "." });
  };

  const novaLinha = async (bloco, titulo) => {
    const r = await fetch("/api/fin/recebimentos", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, competencia: comp, bloco, titulo }) });
    if (r.ok) carregar();
  };

  const editar = async (id, campo, valor) => {
    // v1214 — atualiza a tela na hora (cards e posição da linha); o servidor confirma em seguida
    if (!["valor", "data"].includes(campo)) setD((x) => x && { ...x, linhas: x.linhas.map((l) => (l.id === id ? { ...l, [campo]: valor === "" ? null : valor, ...(campo === "nf" ? { nfSugerida: false } : {}), ...(campo === "titulo" && l.bloco !== "CONFIRMAR" ? { bloco: blocoDaNatureza(valor) } : {}) } : l)) });
    const r = await fetch(`/api/fin/recebimentos/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, campo, valor }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setAviso({ tipo: "erro", texto: j.error || "Erro ao salvar." }); return; }
    setD((x) => x && { ...x, linhas: x.linhas.map((l) => (l.id === id ? { ...l, ...j.linha } : l)) });
  };

  const excluir = async (l) => {
    if (!(await confirmar(`Excluir a linha de ${brl(l.valor)}? Ela fica 30 dias na Lixeira.`))) return;
    await fetch(`/api/fin/recebimentos/${l.id}?u=${user.id}`, { method: "DELETE" });
    carregar();
  };

  const cruzar = async () => {
    setOcupado("ia");
    const r = await fetch("/api/fin/recebimentos/ia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, competencia: comp }) });
    const j = await r.json().catch(() => ({}));
    setOcupado("");
    if (!r.ok) { setAviso({ tipo: "erro", texto: j.error || "Erro na análise." }); return; }
    if (!j.sugestoes?.length) { setAviso({ tipo: "ok", texto: j.msg || "A IA não encontrou nada novo para cruzar." }); return; }
    setIa(j);
  };

  const guardar = async () => {
    setOcupado("guardar");
    const r = await fetch(`/api/fin/recebimentos/xlsx?u=${user.id}&competencia=${comp}&salvar=1`);
    const j = await r.json().catch(() => ({}));
    setOcupado("");
    setAviso(r.ok ? { tipo: "ok", texto: `Planilha guardada no pacote da contabilidade: ${j.doc?.nome || ""}` } : { tipo: "erro", texto: j.error || "Erro ao guardar." });
  };

  const porBloco = useMemo(() => {
    const m = {};
    (d?.linhas || []).forEach((l) => { (m[l.bloco] = m[l.bloco] || []).push(l); });
    return m;
  }, [d]);

  const semNf = (d?.linhas || []).filter((l) => l.bloco !== "CONFIRMAR" && !l.nf && naturezaDe(l) !== NAT_ANT).length;
  const naSemObs = (d?.linhas || []).filter((l) => nfNaoSeAplica(l) && !String(l.obs || "").trim()).length;   // v1219   // v1213: antecipação tem a NF só como referência
  // v1216 — seções: pendentes (a confirmar / incompletas) no topo, depois uma por natureza; a linha muda de seção na hora em que é completada
  // v1299 — busca abrangente: qualquer campo da linha (pagador, CNPJ, NF, obs., natureza, tipo, valor em qualquer formato, data)
  const [busca, setBusca] = useState("");
  const normB = (x) => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const casaBusca = (l) => {
    const termos = normB(busca).split(/\s+/).filter(Boolean);
    if (!termos.length) return true;
    const v = Number(l.valor) || 0;
    const dt = String(l.data || "").slice(0, 10);
    const txt = normB([...Object.values(l).filter((x) => x != null && typeof x !== "object"), naturezaDe(l), brl(v), v.toFixed(2), v.toFixed(2).replace(".", ","), String(v),
      dt.split("-").reverse().join("/"), nfNaoSeAplica(l) ? "NAO SE APLICA N/A" : "", naturezaDe(l) === NAT_ANT ? "ANTECIPADO ANTECIPACAO" : "", String(l.cnpj || "").replace(/\D/g, "")].join(" | "));
    return termos.every((t) => txt.includes(t) || txt.replace(/[.\-/]/g, "").includes(t.replace(/[.\-/]/g, "")));
  };
  const secoes = useMemo(() => {
    const ls = (d?.linhas || []).filter(casaBusca), cmp = cmpReceb(ord);
    const pend = ls.filter(pendente).sort(cmp);
    const out = [{ k: "PEND", label: "⚠ PENDENTES — A CONFIRMAR / DADOS INCOMPLETOS", cor: [C.red, C.redSoft], bloco: "CONFIRMAR", titulo: null, linhas: pend }];
    const COR = { [NAT_PIX]: [C.blue, C.blueSoft], [NAT_COB]: [C.green, C.greenSoft], [NAT_ANT]: ["#6B4FA3", "#F1ECFB"] };
    for (const n of NATUREZAS) out.push({ k: n, label: n, cor: COR[n] || [C.sub, C.panel2], bloco: blocoDaNatureza(n), titulo: n, linhas: ls.filter((l) => !pendente(l) && naturezaDe(l) === n).sort(cmp) });
    return out.filter((x) => x.linhas.length || (!busca.trim() && [NAT_PIX, NAT_COB, NAT_ANT].includes(x.k)));
  }, [d, ord, busca]);
  const semCnpj = (d?.linhas || []).filter((l) => l.bloco !== "CONFIRMAR" && !l.cnpj && !nfNaoSeAplica(l)).length;
  const totalConc = (d?.linhas || []).filter((l) => l.bloco !== "CONFIRMAR").reduce((s, l) => s + Number(l.valor), 0);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: C.sub }} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar: cliente, CNPJ, NF, valor, obs., antecipado…"
            className="pl-8 pr-7 py-2 rounded-lg text-sm outline-none" style={{ width: 320, background: C.panel, border: `1px solid ${busca ? C.accent : C.line}`, color: C.text }} />
          {busca && <button onClick={() => setBusca("")} className="absolute right-2 top-1/2 -translate-y-1/2" title="Limpar"><X size={13} style={{ color: C.sub }} /></button>}
        </div>
        <SeletorMes comp={comp} setComp={setComp} />
        {busca.trim() && <span className="text-xs" style={{ color: C.sub }}>{secoes.reduce((a, x) => a + x.linhas.length, 0)} linha(s) encontrada(s) · R$ {brl(secoes.reduce((a, x) => a + x.linhas.reduce((b, l) => b + Number(l.valor), 0), 0))}</span>}
        {auto && <span className="flex items-center gap-1.5 text-xs" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin" /> {auto}</span>}
        <a href={`/api/fin/recebimentos/xlsx?u=${user.id}&competencia=${comp}`}
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold"
          style={{ background: C.panel2, color: C.navy, opacity: d?.linhas?.length ? 1 : 0.4, pointerEvents: d?.linhas?.length ? "auto" : "none" }}>
          <Download size={15} /> Baixar XLSX
        </a>
        <button onClick={guardar} disabled={!d?.linhas?.length || !!ocupado}
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold"
          style={{ background: C.panel2, color: C.navy, opacity: !d?.linhas?.length || ocupado ? 0.4 : 1 }}>
          {ocupado === "guardar" ? <Loader2 size={15} className="animate-spin" /> : <Building2 size={15} />} Guardar na contabilidade
        </button>
        <button onClick={() => setLixeira(true)} title="Linhas excluídas nos últimos 30 dias: restaure com um clique"
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold" style={{ background: C.panel2, color: C.navy }}>
          <Trash2 size={15} /> Lixeira
        </button>
        <span className="text-xs" style={{ color: C.sub }}>As alterações salvam sozinhas</span>
      </div>
      {lixeira && <LixeiraRecebimentos user={user} comp={comp} onClose={() => setLixeira(false)} onRestaurou={() => carregar()} />}

      {d && (
        <div className="flex flex-wrap gap-2 mb-4">
          <Pilula cor={C.navy} bg={C.panel2} txt={`${(d.linhas || []).length} linha(s) · R$ ${brl(totalConc)}`} />
          {semNf > 0 && <Pilula cor={C.red} bg={C.redSoft} txt={`${semNf} sem NF`} />}
          {naSemObs > 0 && <Pilula cor={C.red} bg={C.redSoft} txt={`${naSemObs} "não se aplica" sem OBS`} />}
          {semCnpj > 0 && <Pilula cor={C.yellow} bg={C.yellowSoft} txt={`${semCnpj} sem CNPJ`} />}
          {(d.linhas || []).some((l) => l.nfSugerida) && <Pilula cor={C.yellow} bg={C.yellowSoft} txt={`${d.linhas.filter((l) => l.nfSugerida).length} NF(s) sugerida(s) em amarelo — confira`} />}
          {sel.size > 0 && (
            <button onClick={excluirSel} className="ce-bt ce-bt-r flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold" style={{ background: C.red, color: "#fff" }}>
              <Trash2 size={12} /> Excluir {sel.size} selecionada(s)
            </button>
          )}
        </div>
      )}

      {erro && <div className="p-3 rounded mb-4" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {aviso && (
        <div className="p-3 rounded mb-4 flex items-start gap-2 text-sm"
          style={{ background: aviso.tipo === "ok" ? C.greenSoft : C.redSoft, color: aviso.tipo === "ok" ? C.green : C.red }}>
          <div className="flex-1">{aviso.texto}</div>
          <button onClick={() => setAviso(null)}><X size={14} /></button>
        </div>
      )}
      {!d && !erro && <div style={{ color: C.sub }}>Carregando…</div>}

      {d && !d.linhas.length && (
        <div className="rounded-xl p-6 text-center text-sm" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.sub }}>
          Nenhuma linha em {nomeComp(comp)}. A planilha é montada sozinha com os créditos de terceiros do extrato e os boletos recebidos —
          importe o extrato do mês na guia <b>Importação</b>.
        </div>
      )}

      {sugNf && <SugestoesNf linha={sugNf} user={user} onClose={() => setSugNf(null)} onAplicado={() => { setSugNf(null); carregar(); }} />}
      {d && secoes.map((b) => {
        const ls = b.linhas;
        const [cor, bg] = b.cor;
        const soma = ls.reduce((s, l) => s + Number(l.valor), 0);
        return (
          <div key={b.k} className="mb-7">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 rounded-full text-xs font-bold" style={{ color: cor, background: bg }}>{b.label}</span>
              <span className="text-xs" style={{ color: C.sub }}>{ls.length} linha(s) · R$ {brl(soma)}</span>
              <div className="flex-1 h-px" style={{ background: C.line }} />
              <button onClick={() => novaLinha(b.bloco, b.titulo)} className="flex items-center gap-1 text-xs font-semibold" style={{ color: "#001E41" }}>
                <Plus size={13} /> Nova linha
              </button>
            </div>
            <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <style>{`.receb-centro th,.receb-centro td,.receb-centro input,.receb-centro select{text-align:center!important;text-align-last:center}.receb-centro td>div{justify-content:center}`}</style>
              <table className="receb-centro w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 1140 }}>
                <thead>
                  <tr style={{ background: C.panel2, color: C.sub }}>
                    <th className="px-2 py-2" style={{ width: 28 }}>
                      <input type="checkbox" checked={ls.length > 0 && ls.every((l) => sel.has(l.id))} onChange={(e) => marcar(ls.map((l) => l.id), e.target.checked)} title="Marcar todas deste bloco" />
                    </th>
                    {["DATA", "NATUREZA", "VALOR (R$)", "NF", "NOME PAGADOR", "CNPJ", "TIPO", "OBS", ""].map((h, i) => {
                      const k = h === "DATA" ? "data" : h === "NATUREZA" ? "titulo" : null;
                      return (
                        <th key={i} className={`px-2 py-2 text-left font-semibold ${h === "VALOR (R$)" ? "text-right" : ""}`}
                          onClick={k ? () => ordenar(k) : undefined} style={k ? { cursor: "pointer", color: ord.k === k ? C.navy : undefined } : undefined}
                          title={k ? `Ordenar por ${h.toLowerCase()}` : undefined}>
                          {h}{k && ord.k === k ? (ord.dir === "asc" ? " ▲" : " ▼") : ""}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {ls.map((l) => (
                    <tr key={l.id} style={{ borderTop: `1px solid ${C.line}`, background: sel.has(l.id) ? C.redSoft : undefined }}>
                      <td className="px-2 py-0.5"><input type="checkbox" checked={sel.has(l.id)} onChange={(e) => marcar([l.id], e.target.checked)} /></td>
                      <td className="px-1 py-0.5" style={{ width: 120 }}>
                        <Cel valor={l.data ? String(l.data).slice(0, 10) : ""} tipo="data" onSalvar={(v) => editar(l.id, "data", v)} />
                      </td>
                      <td className="px-1 py-0.5" style={{ width: 190 }}>
                        <select value={naturezaDe(l)} onChange={(e) => editar(l.id, "titulo", e.target.value)} className="rounded px-1 py-1 text-xs w-full"
                          style={{ border: `1px solid ${C.line}`, background: "#fff", color: C.text }} title="Natureza do recebimento">
                          {NATUREZAS.map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </td>
                      <td className="px-1 py-0.5" style={{ width: 110 }}>
                        <Cel valor={brl(l.valor)} tipo="valor" onSalvar={(v) => editar(l.id, "valor", v)} />
                      </td>
                      <td className="px-1 py-0.5" style={{ width: 110 }}>
                        <div className="flex items-center gap-0.5">
                          <div className="flex-1 min-w-0"><Cel valor={l.nf} onSalvar={(v) => editar(l.id, "nf", v)} placeholder="—"
                            fundo={l.nfSugerida ? C.yellowSoft : undefined} title={l.nfSugerida ? "NF sugerida pelo sistema — confira; ao editar deixa de ser sugestão" : undefined} /></div>
                          <button onClick={() => editar(l.id, "nf", nfNaoSeAplica(l) ? "" : NF_NA)} title={nfNaoSeAplica(l) ? "Desfazer “não se aplica”" : "NF não se aplica (exige OBS)"}
                            className="px-1 rounded text-[9px] font-bold" style={{ color: nfNaoSeAplica(l) ? "#fff" : C.sub, background: nfNaoSeAplica(l) ? C.navy : C.panel2 }}>N/A</button>
                          {l.bloco !== "BOLETO" && <button onClick={() => setSugNf(l)} title="Buscar a NF/origem deste recebimento (NFs do cliente de qualquer mês e contas a receber em aberto)" style={{ color: C.blue }}><Sparkles size={12} /></button>}
                        </div>
                      </td>
                      <td className="px-1 py-0.5">
                        <CelCliente valor={l.nomePagador} clientes={d.clientes} onEscolher={async (nome, cnpj) => { await editar(l.id, "nomePagador", nome); if (cnpj !== undefined) await editar(l.id, "cnpj", cnpj || ""); }} />
                      </td>
                      <td className="px-1 py-0.5" style={{ width: 150 }}>
                        <Cel valor={l.cnpj} onSalvar={(v) => editar(l.id, "cnpj", v)} placeholder="—" />
                      </td>
                      <td className="px-1 py-0.5" style={{ width: 100 }}>
                        <TipoReceb valor={l.tipoReceb} boleto={l.bloco === "BOLETO" || naturezaDe(l) === NAT_COB} onSalvar={(v) => editar(l.id, "tipoReceb", v)} />
                      </td>
                      <td className="px-1 py-0.5" style={{ width: 200 }}>
                        <Cel valor={l.obs} onSalvar={(v) => editar(l.id, "obs", v)} placeholder={nfNaoSeAplica(l) ? "obrigatória (NF não se aplica)" : "—"}
                          fundo={nfNaoSeAplica(l) && !String(l.obs || "").trim() ? C.redSoft : undefined} />
                      </td>
                      <td className="px-2 py-0.5 whitespace-nowrap" style={{ width: 70 }}>
                        {l.origem === "IA" && <Sparkles size={11} className="inline mr-1" style={{ color: ROXO }} title="Preenchido pela IA" />}
                        {l.origem === "MANUAL" && <Pencil size={11} className="inline mr-1" style={{ color: C.sub }} title="Linha manual" />}
                        {l.editado && l.origem === "AUTO" && <Pencil size={11} className="inline mr-1" style={{ color: C.accent }} title="Editado à mão — o gerar não sobrescreve" />}
                        {l.bloco === "CONFIRMAR" && <button onClick={() => editar(l.id, "bloco", blocoDaNatureza(naturezaDe(l)))} title="Confirmar: vai para a seção da natureza" className="mr-1" style={{ color: C.green }}><Check size={13} /></button>}
                        <button onClick={() => excluir(l)} title="Excluir linha" style={{ color: C.sub }}><Trash2 size={13} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop: `2px solid ${C.line}`, background: C.panel2 }}>
                    <td className="px-2 py-2 font-bold" style={{ color: C.navy }} colSpan={3}>TOTAL</td>
                    <td className="px-2 py-2 text-right font-bold" style={{ color: C.navy }}>R$ {brl(soma)}</td>
                    <td colSpan={6} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        );
      })}

      {ia && <CruzarIAModal user={user} dados={ia} onClose={() => setIa(null)} onAplicado={(n) => { setIa(null); setAviso({ tipo: "ok", texto: `${n} linha(s) preenchida(s) pela IA.` }); carregar(); }} />}
    </div>
  );
}

function CruzarIAModal({ user, dados, onClose, onAplicado }) {
  const [marcados, setMarcados] = useState(() => new Set(dados.sugestoes.filter((s) => s.confianca === "ALTA").map((s) => s.id)));
  const [salvando, setSalvando] = useState(false);
  const alternar = (id) => setMarcados((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const aplicar = async () => {
    const lista = dados.sugestoes.filter((s) => marcados.has(s.id));
    if (!lista.length) return;
    setSalvando(true);
    const r = await fetch("/api/fin/recebimentos/ia", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuarioId: user.id, aplicar: lista.map((s) => ({ id: s.id, nf: s.nf, nome: s.nome, cnpj: s.cnpj, obs: s.obs })) }),
    });
    const j = await r.json().catch(() => ({}));
    setSalvando(false);
    if (r.ok) onAplicado(j.aplicadas || lista.length);
  };

  return (
    <Modal titulo="Cruzamento com a IA · valor recebido x nota fiscal" icone={Sparkles} onClose={onClose} largura={1000}>
      <div className="text-xs mb-3" style={{ color: C.sub }}>
        {dados.analisadas} linha(s) analisada(s) · {dados.sugestoes.length} sugestão(ões). As de confiança <b>ALTA</b> já vêm marcadas. Confira antes de aplicar.
      </div>
      <div style={{ maxHeight: 420, overflowY: "auto" }}>
        <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ background: C.panel2, color: C.sub }}>
              <th className="px-2 py-2 w-8"></th>
              <th className="px-2 py-2 text-left font-semibold">Recebimento</th>
              <th className="px-2 py-2 text-left font-semibold">NF</th>
              <th className="px-2 py-2 text-left font-semibold">Pagador · CNPJ</th>
              <th className="px-2 py-2 text-left font-semibold">Por quê</th>
            </tr>
          </thead>
          <tbody>
            {dados.sugestoes.map((s) => {
              const [cor, bg] = CONF[s.confianca] || [C.sub, C.panel2];
              return (
                <tr key={s.id} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td className="px-2 py-2 align-top">
                    <input type="checkbox" checked={marcados.has(s.id)} onChange={() => alternar(s.id)} />
                  </td>
                  <td className="px-2 py-2 align-top" style={{ color: C.text }}>
                    <div className="font-semibold">R$ {brl(s.atual.valor)}</div>
                    <div style={{ color: C.sub }}>{dBR(String(s.atual.data || "").slice(0, 10))} · {s.atual.titulo || "—"}</div>
                    <div style={{ color: C.sub }}>{s.atual.nome || "—"}</div>
                  </td>
                  <td className="px-2 py-2 align-top">
                    <div className="font-semibold" style={{ color: C.navy }}>{s.nf || "—"}</div>
                    <span className="px-1.5 rounded text-[10px] font-bold" style={{ color: cor, background: bg }}>{s.confianca}</span>
                  </td>
                  <td className="px-2 py-2 align-top" style={{ color: C.text }}>
                    <div>{s.nome || "—"}</div>
                    <div style={{ color: C.sub }}>{s.cnpj || "—"}</div>
                    {s.obs && <div style={{ color: C.yellow }}>{s.obs}</div>}
                  </td>
                  <td className="px-2 py-2 align-top" style={{ color: C.sub, maxWidth: 260 }}>{s.motivo || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ color: C.sub }}>Cancelar</button>
        <button onClick={aplicar} disabled={salvando || !marcados.size}
          className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold"
          style={{ background: C.accent, color: "#fff", opacity: salvando || !marcados.size ? 0.5 : 1 }}>
          {salvando ? "Aplicando…" : `Aplicar ${marcados.size} linha(s)`}
        </button>
      </div>
    </Modal>
  );
}

// v1118 — caderno de notas do financeiro: salva sozinho ~1 s depois de parar de digitar
// v1136 — o mesmo caderno flutua nas demais telas do financeiro (N amarelo no canto); useNotasFin é o estado comum
function useNotasFin(user) {
  const [txt, setTxt] = useState(null);
  const [st, setSt] = useState("");
  const tm = useRef(null);
  useEffect(() => { fetch(`/api/fin/notas?u=${user.id}`).then((r) => r.json()).then((x) => { setTxt(x.texto || ""); if (x.em) setSt(`salvo ${new Date(x.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}${x.por ? ` · ${x.por}` : ""}`); }).catch(() => setTxt("")); }, [user.id]);
  const mudar = (v) => {
    setTxt(v); setSt("…"); clearTimeout(tm.current);
    tm.current = setTimeout(async () => {
      setSt("salvando…");
      try { const r = await fetch("/api/fin/notas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, texto: v }) }); const x = await r.json(); if (!r.ok) throw new Error(x.error); setSt(`✓ salvo ${new Date(x.em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`); }
      catch { setSt("não salvou: escreva de novo ou recarregue"); }
    }, 1000);
  };
  return { txt, st, mudar };
}
function NotasFin({ user }) {
  const { txt, st, mudar } = useNotasFin(user);
  return (
    <div className="rounded-2xl p-4 mb-5" style={{ background: "#FFFDF3", border: `1px solid #EADFAE` }}>
      <div className="flex items-center gap-2 mb-2"><span className="font-semibold" style={{ color: C.navy }}>Caderno de notas</span>
        <span className="text-xs ml-auto" style={{ color: /não salvou/.test(st) ? C.red : C.sub }}>{st}</span></div>
      {txt == null ? <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>
        : <textarea value={txt} onChange={(e) => mudar(e.target.value)} placeholder="Anotações do financeiro: lembretes, combinados com bancos e fornecedores, pendências… Salva sozinho."
            className="w-full rounded-lg p-3 text-sm outline-none" style={{ minHeight: 220, resize: "vertical", background: "#fff", border: `1px solid #EADFAE`, color: C.text, lineHeight: 1.55 }} />}
    </div>
  );
}

// v1136 — N amarelo fixo no canto superior direito das telas do financeiro (menos o início, onde o caderno já aparece).
//   Clicar abre o caderno num bloco pequeno no canto: não cobre a tela, a página continua clicável e rolável,
//   e ele só fecha clicando no N de novo.
function NotasFlutuante({ user, aberto, setAberto }) {
  const [topo, setTopo] = useState(72);
  const [montado, setMontado] = useState(false);   // v1140 — portal no body: um pai com transform/animação prendia o "fixed"
  useEffect(() => setMontado(true), []);
  useEffect(() => {
    const medir = () => { const el = document.querySelector(".ce-conteudo"); if (el) setTopo(Math.max(8, Math.round(el.getBoundingClientRect().top) + 8)); };
    medir(); window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);
  if (!montado) return null;
  return createPortal(
    <>
      <button type="button" onClick={() => setAberto(!aberto)} title={aberto ? "Fechar o caderno de notas" : "Caderno de notas do financeiro"}
        className="fixed flex items-center justify-center rounded-full font-black shadow-md"
        style={{ top: topo, right: 14, width: 30, height: 30, zIndex: 65, fontSize: 15, background: aberto ? "#C08401" : "#F5C518", color: aberto ? "#fff" : "#5A4300", border: "2px solid #fff" }}>N</button>
      {aberto && <NotasBloco user={user} topo={topo} />}
    </>, document.body);
}
function NotasBloco({ user, topo }) {
  const { txt, st, mudar } = useNotasFin(user);
  return (
    <div className="fixed rounded-xl shadow-xl flex flex-col"
      style={{ top: topo + 38, right: 14, width: "min(340px, calc(100vw - 28px))", height: "min(300px, 45vh)", zIndex: 65, background: "#FFFDF3", border: "1px solid #EADFAE", resize: "both", overflow: "hidden", minWidth: 220, minHeight: 140 }}>
      <div className="flex items-center gap-2 px-3 pt-2 pb-1">
        <span className="text-xs font-bold" style={{ color: C.navy }}>Caderno de notas</span>
        <span className="text-[10px] ml-auto truncate" style={{ color: /não salvou/.test(st) ? C.red : C.sub }}>{st}</span>
      </div>
      {txt == null ? <div className="px-3 text-xs" style={{ color: C.sub }}>Carregando…</div>
        : <textarea value={txt} onChange={(e) => mudar(e.target.value)} placeholder="Anotações do financeiro… Salva sozinho."
            className="flex-1 mx-2 mb-2 rounded-lg p-2 text-[13px] outline-none" style={{ resize: "none", background: "#fff", border: "1px solid #EADFAE", color: C.text, lineHeight: 1.5 }} />}
    </div>
  );
}
