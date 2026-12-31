"use client";
import React, { useState, useEffect, useMemo } from "react";
import {
  Grid3x3, Save, Undo2, Plus, Trash2, X, Loader2, HelpCircle, History, Copy, Pencil, Users, Leaf, Truck, Briefcase,
  Cpu, Landmark, Factory, SlidersHorizontal, LayoutDashboard, UserX, UserCheck, AlertTriangle, PiggyBank, Columns3, RotateCcw, Target,
} from "lucide-react";
import { calcularMatriz, calcFuncionario, calcFreelancer, DEPTOS, REGIMES, FORMULAS } from "@/lib/matriz";
import { compararComOficial, trazerDaOficial } from "@/lib/matrizCenario";
import CapacidadeSimulacao from "./capacidadeSim";
import { confirmar, perguntar } from "./dialogo";   // v424 — popups do sistema

const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC",
  text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA",
  navy: "#001E41",
};

/* ---------- formatos ---------- */
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moeda = (v) => "R$ " + brl(v);
const pct = (v, c = 2) => ((Number(v) || 0) * 100).toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c }) + "%";
const int = (v) => Math.round(Number(v) || 0).toLocaleString("pt-BR");
// valor resumido: R$ 7,20M · R$ 67,75K
const curto = (v) => { const x = Number(v) || 0, a = Math.abs(x), f = (y) => y.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });   // v219: no máximo 2 casas
  return a >= 1e6 ? `R$ ${f(x / 1e6)}M` : a >= 1e3 ? `R$ ${f(x / 1e3)}K` : moeda(x); };
const lerNum = (s) => {
  const t = String(s ?? "").trim().replace(/\s|R\$|%/g, "");
  if (!t) return 0;
  const x = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const v = Number(x);
  return Number.isFinite(v) ? v : 0;
};
const novoId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const dataHora = (v) => { const d = new Date(v); return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };

const api = async (url, method = "GET", body) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Erro");
  return d;
};

/* ---------- campos ---------- */
function NumInput({ value, onChange, tipo = "moeda", casas = 2, className = "", style, width = 110, disabled }) {
  const [foco, setFoco] = useState(false);
  const [txt, setTxt] = useState("");
  const mostra = tipo === "pct" ? brlN((Number(value) || 0) * 100, casas) : brlN(value, casas);
  return (
    <div className="relative inline-flex items-center" style={{ width }}>
      {tipo === "moeda" && <span className="absolute left-2 text-[10px]" style={{ color: C.sub }}>R$</span>}
      <input disabled={disabled} value={foco ? txt : mostra}
        onFocus={(e) => { setFoco(true); setTxt(mostra); setTimeout(() => e.target.select(), 0); }}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={() => { setFoco(false); const v = lerNum(txt); onChange(tipo === "pct" ? v / 100 : v); }}
        onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
        className={`w-full text-right rounded px-2 py-1 text-xs outline-none ${className}`}
        style={{ border: `1px solid ${C.line}`, paddingLeft: tipo === "moeda" ? 22 : 8, paddingRight: tipo === "pct" ? 18 : 8, background: disabled ? C.panel2 : "#fff", color: C.text, ...style }} />
      {tipo === "pct" && <span className="absolute right-2 text-[10px]" style={{ color: C.sub }}>%</span>}
    </div>
  );
}
const brlN = (v, c = 2) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });
function TxtInput({ value, onChange, placeholder, width, upper = true }) {
  return (
    <input value={value || ""} placeholder={placeholder} onChange={(e) => onChange(upper ? e.target.value.toUpperCase() : e.target.value)}
      className="rounded px-2 py-1 text-xs outline-none w-full" style={{ border: `1px solid ${C.line}`, width }} />
  );
}

function Modal({ titulo, icone: Ico, onClose, children, largura = 560, rodape }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }}>
      <div className="rounded-xl w-full flex flex-col" style={{ background: C.panel, maxWidth: largura, maxHeight: "90vh" }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold flex items-center gap-2">{Ico && <Ico size={18} style={{ color: C.accent }} />} {titulo}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="overflow-auto p-5">{children}</div>
        {rodape && <div className="flex justify-end gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2, borderRadius: "0 0 12px 12px" }}>{rodape}</div>}
      </div>
    </div>
  );
}

function ComoCalcula({ itens }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button onClick={() => setAberto(true)} className="ce-bt ce-bt-p flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg" style={{ color: C.blue, background: C.blueSoft }}>
        <HelpCircle size={14} /> Como é calculado
      </button>
      {aberto && (
        <Modal titulo="Como é calculado" icone={HelpCircle} onClose={() => setAberto(false)} largura={680}>
          <table className="w-full text-sm">
            <tbody>{itens.map(([k, v]) => (
              <tr key={k} style={{ borderBottom: `1px solid ${C.line}` }}>
                <td className="py-2 pr-4 font-semibold align-top whitespace-nowrap" style={{ color: C.navy }}>{k}</td>
                <td className="py-2" style={{ color: C.text }}>{v}</td>
              </tr>
            ))}</tbody>
          </table>
        </Modal>
      )}
    </>
  );
}

const ABAS = [
  ["painel", "Painel", LayoutDashboard],
  ["pessoal", "Pessoal", Users],
  ["vidaVegetativa", "Vida vegetativa", Leaf],
  ["logistica", "Logística/Manutenção", Truck],
  ["administracao", "Administração", Briefcase],
  ["sistemas", "Sistemas", Cpu],
  ["dividas", "Dívidas", Landmark],
  ["producao", "Produção", Factory],
  ["parametros", "Parâmetros", SlidersHorizontal],
];

/* ============================================================ */
export default function MatrizCustos({ user, irMetas, abrirId }) {
  const [lista, setLista] = useState(null);
  const [atualId, setAtualId] = useState(null);
  const [doc, setDoc] = useState(null);       // registro salvo
  const [dados, setDados] = useState(null);   // rascunho em edição
  const [mexidos, setMexidos] = useState([]); // abas alteradas (resumo da versão)
  const [oficialDados, setOficialDados] = useState(null);
  const [aba, setAba] = useState("painel");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [modal, setModal] = useState(null);
  const [aviso, setAviso] = useState("");

  const sujo = mexidos.length > 0;

  const carregarLista = async () => {
    const l = await api(`/api/fin/matriz?u=${user.id}`);
    setLista(l);
    return l;
  };
  const abrir = async (id) => {
    setErro("");
    const m = await api(`/api/fin/matriz/${id}?u=${user.id}`);
    setDoc(m); setDados(m.dados); setAtualId(id); setMexidos([]);
    if (m.oficial) setOficialDados(m.dados);
  };
  useEffect(() => {
    carregarLista().then(async (l) => {
      const of = (abrirId && l.find((x) => x.id === abrirId)) || l.find((x) => x.oficial) || l[0];   // v234: abre a simulação recém-criada
      if (of) await abrir(of.id);
    }).catch((e) => setErro(e.message));
  }, []);
  // dados da oficial para comparar quando estiver num cenário
  useEffect(() => {
    if (!doc || doc.oficial || oficialDados) return;
    const of = (lista || []).find((x) => x.oficial);
    if (of) api(`/api/fin/matriz/${of.id}?u=${user.id}`).then((m) => setOficialDados(m.dados)).catch(() => {});
  }, [doc]);
  useEffect(() => {
    const h = (e) => { if (sujo) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [sujo]);

  // v215 — cenário simula com os próprios números (ignora as metas da Gestão)
  // v240 — cenário também fecha o ano: meses fechados com o realizado (DRE) que vem da oficial
  const fechOf = oficialDados?.metasGestao?.realizado ? oficialDados.metasGestao : null;
  // v242 — simulação com metas mês a mês (Capacidade): usa as metas dela e o realizado mais recente da oficial
  const fechCen = dados?.fechamento?.porMes
    ? { ...dados.fechamento, ...(fechOf && (!dados.fechamento.ano || Number(dados.fechamento.ano) === Number(fechOf.ano)) ? { realizado: fechOf.realizado, fechados: fechOf.fechados, mes: fechOf.mes,
        fatMeses: dados.fechamento.fatMeses.map((f, i) => (fechOf.fechados?.[i] ? fechOf.fatMeses?.[i] ?? f : f)) } : {}) }
    : fechOf;
  const calc = useMemo(() => (dados ? calcularMatriz(doc?.oficial ? dados : { ...dados, metasGestao: null, fechamento: fechCen }) : null), [dados, doc, fechCen]);
  const calcOf = useMemo(() => (oficialDados && doc && !doc.oficial ? calcularMatriz(oficialDados) : null), [oficialDados, doc]);
  // v217 — o que a oficial tem e este cenário não (itens novos, dívidas e parcelamentos reais)
  const difOf = useMemo(() => (dados && oficialDados && doc && !doc.oficial ? compararComOficial(dados, oficialDados) : null), [dados, oficialDados, doc]);
  const [verDif, setVerDif] = useState(false);
  const [comParam, setComParam] = useState(false);
  const trazer = () => {
    const r = trazerDaOficial(dados, oficialDados, { parametros: comParam });
    setDados(r.dados); setVerDif(false);
    setMexidos((m) => (m.includes("Atualizado pela oficial") ? m : [...m, "Atualizado pela oficial"]));
  };

  const muda = (chave, valor) => {
    setDados((d) => ({ ...d, [chave]: typeof valor === "function" ? valor(d[chave]) : valor }));
    const nome = (ABAS.find((a) => a[0] === chave) || [null, chave === "freelancer" ? "Produção" : chave])[1];
    setMexidos((m) => (m.includes(nome) ? m : [...m, nome]));
  };

  const salvar = async () => {
    setSalvando(true); setErro("");
    try {
      const r = await api(`/api/fin/matriz/${doc.id}`, "PUT", { usuarioId: user.id, dados, resumo: mexidos.join(", "), versaoBase: doc.updatedAt });
      setDoc((d) => ({ ...d, dados, updatedAt: r.updatedAt, atualizadoPor: r.atualizadoPor }));
      if (doc.oficial) setOficialDados(dados);
      setMexidos([]); setAviso("Alterações salvas."); setTimeout(() => setAviso(""), 2500);
      carregarLista();
    } catch (e) { setErro(e.message); }
    setSalvando(false);
  };
  const descartar = async () => { if ((await confirmar("Descartar as alterações não salvas?"))) { setDados(doc.dados); setMexidos([]); } };
  const trocar = async (id) => {
    if (sujo && !(await confirmar("Há alterações não salvas. Trocar mesmo assim (elas serão perdidas)?"))) return;
    await abrir(Number(id)).catch((e) => setErro(e.message));
  };
  // v270 — ajuste da simulação à capacidade real (escolha por simulação: equipe atual, A ou B)
  const [capSel, setCapSel] = useState("");
  const [verCap, setVerCap] = useState(false);   // v274
  const [ajustando, setAjustando] = useState(false);
  const ajustarCapacidade = async () => {
    const c = capSel || dados?.simulacaoCapacidade?.cenario || "ATUAL";
    const nomes = { ATUAL: "equipe de hoje e % de freelancer atual", A: "A (a necessidade extra vira freelancer)", B: "B (acima de 1 freelancer/dia vira contratação)" };
    if (sujo && !(await confirmar("Há alterações não salvas: o ajuste parte do que está gravado. Continuar?"))) return;
    if (!(await confirmar(`Ajustar "${doc.nome}" à capacidade real — ${nomes[c]}?\n\nA simulação é refeita a partir da OFICIAL, mantendo a meta de peças (mês a mês), o ticket e a margem desta simulação. Edições manuais de pessoal e despesas desta simulação são substituídas (a versão anterior fica no Histórico).`))) return;
    setAjustando(true); setErro("");
    try {
      const r = await api(`/api/fin/matriz/${doc.id}`, "POST", { usuarioId: user.id, acao: "capacidade", cenario: c });
      await abrir(doc.id); setCapSel("");
      setAviso(`Simulação ajustada (${c === "ATUAL" ? "equipe de hoje" : `cenário ${c}`}) para ${Number(r.alvo).toLocaleString("pt-BR")} pç/mês${r.pct != null ? ` · ${(r.pct * 100).toFixed(2).replace(".", ",")}% de freelancer` : ""}${r.contratados ? ` · ${r.contratados} contratação(ões) hipotética(s)` : ""}.`);
    } catch (e) { setErro(e.message); }
    setAjustando(false);
  };
  const novoCenario = async () => {
    // v217 — por padrão o cenário nasce da OFICIAL (com tudo: dívidas, parcelamentos, pessoal e metas da Gestão)
    const of = (lista || []).find((x) => x.oficial);
    const daOficial = doc.oficial || !of || (await confirmar(`Copiar da matriz OFICIAL (atual)?\n\nOK = cópia da oficial · Cancelar = cópia deste cenário "${doc.nome}"`));
    const nome = (await perguntar(`Nome do cenário (cópia ${daOficial ? "da oficial" : `de "${doc.nome}"`}; alterações não salvas não entram):`, `CENÁRIO ${new Date().toLocaleDateString("pt-BR")}`));
    if (!nome) return;
    const r = await api("/api/fin/matriz", "POST", { usuarioId: user.id, nome, copiarDe: daOficial && of ? of.id : doc.id }).catch((e) => setErro(e.message));
    if (r) { await carregarLista(); await abrir(r.id); }
  };
  const resetar = async () => {
    if (!(await confirmar(`Resetar "${doc.nome}" para ficar exatamente igual à matriz oficial?\n\nTodas as alterações deste cenário serão substituídas. Depois clique em Salvar (a versão anterior fica no Histórico).`))) return;
    try {
      let of = oficialDados;
      const reg = (lista || []).find((x) => x.oficial);
      if (reg) { const m = await api(`/api/fin/matriz/${reg.id}?u=${user.id}`); of = m.dados; setOficialDados(m.dados); }
      if (!of) throw new Error("Matriz oficial não encontrada.");
      setDados(JSON.parse(JSON.stringify(of)));
      setMexidos((m) => (m.includes("Reset para a oficial") ? m : [...m, "Reset para a oficial"]));
    } catch (e) { setErro(e.message); }
  };
  const renomear = async () => {
    const nome = (await perguntar("Novo nome:", doc.nome));
    if (!nome) return;
    await api(`/api/fin/matriz/${doc.id}`, "PATCH", { usuarioId: user.id, nome });
    setDoc((d) => ({ ...d, nome: nome.toUpperCase() })); carregarLista();
  };
  const apagar = async () => {
    if (!(await confirmar(`Apagar o cenário "${doc.nome}"?`))) return;
    await api(`/api/fin/matriz/${doc.id}`, "DELETE", { usuarioId: user.id }).catch((e) => setErro(e.message));
    const l = await carregarLista();
    setMexidos([]);
    await abrir((l.find((x) => x.oficial) || l[0]).id);
  };

  if (erro && !dados) return <div className="p-4 rounded-lg text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>;
  if (!dados || !calc) return <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Carregando matriz…</div>;

  return (
    <div>
      {/* v220 — no topo: como é calculado + metas */}
      <div className="flex justify-end items-center gap-2 mb-2">
        <ComoCalcula itens={FORMULAS.painel} />
        {irMetas && <button onClick={() => irMetas(new Date().getFullYear())} className="ce-bt ce-bt-p flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg"
          style={{ color: C.accent, border: `1px solid ${C.accent}`, background: "#fff" }}><Target size={14} /> Metas de {new Date().getFullYear()}</button>}
      </div>
      {/* barra da matriz */}
      <div className="flex flex-wrap items-center gap-2 mb-4 p-3 rounded-xl" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <Grid3x3 size={18} style={{ color: C.accent }} />
        <select value={atualId || ""} onChange={(e) => trocar(e.target.value)} className="rounded-lg px-2 py-1.5 text-sm font-semibold outline-none" style={{ border: `1px solid ${C.line}`, color: C.navy }}>
          {(lista || []).map((m) => <option key={m.id} value={m.id}>{m.oficial ? "★ " : ""}{m.nome}</option>)}
        </select>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold" style={doc.oficial ? { background: C.navy, color: "#fff" } : { background: C.yellowSoft, color: C.yellow }}>
          {doc.oficial ? "OFICIAL" : "CENÁRIO · simulação"}
        </span>
        <span className="text-xs" style={{ color: C.sub }}>Atualizada {dataHora(doc.updatedAt)}{doc.atualizadoPor ? ` · ${doc.atualizadoPor}` : ""}</span>
        <div className="flex-1" />
        <BtnSec onClick={novoCenario} Ico={Copy} t="Novo cenário" />
        {!doc.oficial && (
          <span className="flex items-center gap-1 text-xs" style={{ color: C.sub }} title="Ajusta a simulação à capacidade real de entrega de peças (Capacidade × freelancer, últimos 3 meses)">
            Capacidade:
            <select value={capSel || dados?.simulacaoCapacidade?.cenario || "ATUAL"} onChange={(e) => setCapSel(e.target.value)} className="rounded-lg px-1.5 py-1 text-xs outline-none" style={{ border: `1px solid ${C.line}` }}>
              <option value="ATUAL">Equipe de hoje · % freelancer atual</option>
              <option value="A">A · a necessidade extra vira freelancer</option>
              <option value="B">B · acima de 1 freelancer/dia vira contratação</option>
            </select>
            <button onClick={ajustarCapacidade} disabled={!!ajustando} className="ce-bt px-2 py-1 rounded-lg font-semibold text-white" style={{ background: C.blue }}>{ajustando ? "Ajustando…" : "Aplicar"}</button>
          </span>
        )}
        {!doc.oficial && <BtnSec onClick={resetar} Ico={RotateCcw} t="Resetar p/ oficial" />}
        {!doc.oficial && <BtnSec onClick={renomear} Ico={Pencil} t="Renomear" />}
        {!doc.oficial && <BtnSec onClick={apagar} Ico={Trash2} t="Apagar" cor={C.red} />}
        <BtnSec onClick={() => setModal("versoes")} Ico={History} t="Histórico" />
        {sujo && <BtnSec onClick={descartar} Ico={Undo2} t="Descartar" />}
        <button onClick={salvar} disabled={!sujo || salvando} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold text-white"
          style={{ background: sujo ? C.accent : "#C9CED6" }}>
          {salvando ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Salvar
        </button>
      </div>
      {sujo && <div className="mb-3 px-3 py-2 rounded-lg text-xs flex items-center gap-2" style={{ background: C.yellowSoft, color: C.yellow }}><AlertTriangle size={14} /> Alterações não salvas em: <b>{mexidos.join(", ")}</b></div>}
      {difOf && (difOf.faltam.length + difOf.dividas.length + difOf.quitadas.length + difOf.desligados.length + difOf.parametros.length > 0) && (
        <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: C.blueSoft, color: C.navy }}>
          <div className="flex flex-wrap items-center gap-2">
            <AlertTriangle size={14} style={{ color: C.blue }} />
            <span className="flex-1">Este cenário está diferente da oficial em dados reais:
              {difOf.faltam.length > 0 && <> <b>{difOf.faltam.length}</b> item(ns) que a oficial tem e o cenário não ({[...new Set(difOf.faltam.map((f) => f.rot))].map((r) => `${r} ${difOf.faltam.filter((f) => f.rot === r).length}`).join(" · ")});</>}
              {difOf.dividas.length > 0 && <> <b>{difOf.dividas.length}</b> dívida(s)/parcelamento(s) com valor desatualizado;</>}
              {difOf.quitadas.length > 0 && <> <b>{difOf.quitadas.length}</b> dívida(s) que já saíram da oficial;</>}
              {difOf.desligados.length > 0 && <> <b>{difOf.desligados.length}</b> pessoa(s) já desligada(s) na oficial;</>}
              {difOf.parametros.length > 0 && <> parâmetros diferentes ({difOf.parametros.join(", ")});</>}
            </span>
            <button onClick={() => setVerDif((v) => !v)} className="font-semibold underline">{verDif ? "esconder" : "ver"}</button>
            {difOf.parametros.length > 0 && <label className="flex items-center gap-1"><input type="checkbox" checked={comParam} onChange={(e) => setComParam(e.target.checked)} /> parâmetros também</label>}
            <button onClick={trazer} className="ce-bt px-2.5 py-1 rounded font-semibold text-white" style={{ background: C.blue }}>Trazer da oficial</button>
          </div>
          {verDif && <div className="mt-2 grid gap-0.5" style={{ color: C.text }}>
            {difOf.faltam.map((f, i) => <div key={`f${i}`}>+ {f.rot}: {f.item.natureza || f.item.nome} {f.item.valor != null ? `· R$ ${brl(f.item.valor)}` : ""}</div>)}
            {difOf.dividas.map((f, i) => <div key={`d${i}`}>↻ Dívidas: {f.item.natureza} · R$ {brl(f.antes.valor)} → R$ {brl(f.item.valor)}</div>)}
            {difOf.quitadas.map((f, i) => <div key={`q${i}`}>− Dívidas: {f.item.natureza} (não está mais na oficial)</div>)}
            {difOf.desligados.map((f, i) => <div key={`p${i}`}>− Pessoal: {f.item.nome} (desligado na oficial)</div>)}
            {difOf.sobram.length > 0 && <div style={{ color: C.sub }}>Fica como está (é simulação deste cenário): {difOf.sobram.map((f) => f.item.natureza || f.item.nome).join(", ")}</div>}
          </div>}
        </div>
      )}
      {doc?.critica && <div className="mb-3 px-3 py-2 rounded-lg text-xs flex items-center gap-2" style={{ background: C.redSoft, color: C.red }}><AlertTriangle size={14} className="shrink-0" /> <span className="flex-1">{doc.critica}</span><button onClick={() => setAba("producao")} className="font-semibold underline shrink-0">Ver tabela</button></div>}
      {aviso && <div className="mb-3 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: C.greenSoft, color: C.green }}>{aviso}</div>}
      {erro && <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}

      {/* guias */}
      <div className="flex gap-1 mb-5 overflow-x-auto" style={{ borderBottom: `1px solid ${C.line}` }}>
        {ABAS.map(([k, t, I]) => (
          <button key={k} onClick={() => setAba(k)} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium whitespace-nowrap"
            style={{ color: aba === k ? C.accent : C.sub, borderBottom: aba === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}>
            <I size={15} /> {t}
          </button>
        ))}
      </div>

      {verCap && <CapacidadeSimulacao user={user} dados={doc?.dados || dados} matrizId={doc?.oficial ? null : doc?.id} sujo={sujo} onClose={() => setVerCap(false)}
        onSalvo={async (r) => {
          setVerCap(false); await abrir(doc.id);
          setAviso(`Freelancers/dia salvos na simulação · ${(r.pct * 100).toFixed(2).replace(".", ",")}% de freelancer (razão interna ${((1 - r.pct) * 100).toFixed(2).replace(".", ",")}%).`);
        }} />}
      {aba === "painel" && <Painel calc={calc} calcOf={calcOf} ir={setAba} cenario={!doc.oficial} pr={dados.producao} prOf={oficialDados?.producao} mg={doc.oficial ? dados.metasGestao : null}
        extraAcao={!doc.oficial ? <button type="button" onClick={() => setVerCap(true)} className="ce-bt text-[11px] font-semibold px-2 py-0.5 rounded-md" style={{ color: C.navy, border: `1px solid ${C.navy}`, background: "#fff" }}>Contratações</button> : null}
        setPr={(k, v) => muda("producao", (x) => ({ ...x, [k]: v }))} />}
      {aba === "pessoal" && <Pessoal dados={dados} calc={calc} muda={muda} cenario={!doc.oficial} />}
      {aba === "vidaVegetativa" && <Lista titulo="Vida vegetativa" sub="Custos fixos do imóvel e da estrutura." itens={dados.vidaVegetativa} set={(f) => muda("vidaVegetativa", f)} cdb />}
      {aba === "logistica" && <Lista titulo="Logística / Manutenção" sub="Veículos, seguros, impostos e manutenção." itens={dados.logistica} set={(f) => muda("logistica", f)} cdb />}
      {aba === "administracao" && <Lista titulo="Administração" sub="Contribuições, serviços, assinaturas e eventos." itens={dados.administracao} set={(f) => muda("administracao", f)} cdb variavelRh={calc.pessoas.reduce((a, p) => a + p.c.consRh, 0)} />}
      {aba === "sistemas" && <Lista titulo="Sistemas especializados" sub="Softwares de produção e gestão." itens={dados.sistemas} set={(f) => muda("sistemas", f)} cdb />}
      {aba === "dividas" && <Lista titulo="Dívidas" sub={dados.notas?.dividas || "Parcelas mensais de dívidas e empréstimos."} itens={dados.dividas} set={(f) => muda("dividas", f)} />}
      {aba === "producao" && <Producao dados={dados} calc={calc} muda={muda} mg={doc.oficial ? dados.metasGestao : null} />}
      {aba === "parametros" && <Parametros dados={dados} muda={muda} />}

      {modal === "versoes" && <Versoes user={user} doc={doc} sujo={sujo} onClose={() => setModal(null)} onRestaurado={async () => { setModal(null); await abrir(doc.id); }} />}
    </div>
  );
}

function BtnSec({ onClick, Ico, t, cor }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: cor || C.text, background: C.panel }}>
      <Ico size={14} /> {t}
    </button>
  );
}

/* ---------------- PAINEL ---------------- */
function Painel({ calc, calcOf, ir, cenario, pr, prOf, setPr, mg, extraAcao }) {
  const b = calc.blocos;
  const linhaBloco = [
    ["vidaVegetativa", "Vida vegetativa", Leaf, b.vidaVegetativa],
    ["pessoal", `Pessoal (${calc.headcount})`, Users, b.pessoal],
    ["logistica", "Logística/Manutenção", Truck, b.logistica],
    ["administracao", "Administração", Briefcase, b.administracao],
    ["sistemas", "Sistemas", Cpu, b.sistemas],
    ["dividas", "Dívidas", Landmark, b.dividas],
  ];
  const Dif = ({ a, o, tipo = "moeda", inverso }) => {
    if (!calcOf) return null;
    const d = a - o;
    if (Math.abs(d) < 0.005) return <span className="text-[10px]" style={{ color: C.sub }}>= oficial</span>;
    const bom = inverso ? d < 0 : d > 0;
    return <span className="text-[10px] font-semibold" style={{ color: bom ? C.green : C.red }}>{d > 0 ? "+" : ""}{tipo === "pct" ? pct(d) : tipo === "int" ? int(d) : brl(d)} vs oficial</span>;
  };
  const ind = [
    ["Custo da operação", calc.custoOperacao, calc.custoOperacaoDia, calcOf?.custoOperacao, true],
    ["Custo do negócio (com dívidas)", calc.custoNegocio, calc.custoNegocioDia, calcOf?.custoNegocio, true],
    ["Operação precificada", calc.operacaoPrecificada, null, calcOf?.operacaoPrecificada, true],
    ["Custo administrativo", calc.custoAdministrativo, null, calcOf?.custoAdministrativo, true],
  ];
  const alavancas = [
    ["ticketMedio", "Ticket médio", "moeda", 2, (v) => moeda(v)],
    ["margemContribuicao", "Margem de contribuição", "pct", 2, (v) => pct(v)],
    ["metaPecas", "Peças faturadas (mês)", "num", 0, (v) => int(v)],
  ];
  return (
    <div className="space-y-5">
      {cenario && (
        <div className="rounded-xl p-4" style={{ background: C.navy, color: "#fff" }}>
          <div className="flex flex-wrap items-end gap-5">
            <div className="flex-1 min-w-[200px]">
              <div className="font-bold flex items-center gap-1.5"><SlidersHorizontal size={16} style={{ color: C.accent }} /> Simule aqui</div>
              <div className="text-xs mt-0.5" style={{ color: "#9FB0C7" }}>Mude os valores e veja metas, lucro e breakeven recalcularem na hora. Salve para guardar o cenário.</div>
            </div>
            {alavancas.map(([k, t, tipo, casas, fmt]) => (
              <div key={k}>
                <div className="text-[11px] font-semibold mb-1" style={{ color: "#C9D3E0" }}>{t}</div>
                <NumInput tipo={tipo} casas={casas} value={pr[k]} onChange={(v) => setPr(k, v)} width={130} style={{ fontSize: 14, fontWeight: 700, padding: "6px 8px", paddingLeft: tipo === "moeda" ? 24 : 8 }} />
                {prOf && <div className="text-[10px] mt-1" style={{ color: Number(pr[k]) === Number(prOf[k]) ? "#9FB0C7" : C.accent }}>oficial: {fmt(prOf[k])}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
      {/* distribuição (pizza) + blocos */}
      <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <Cartao titulo="Distribuição do custo do negócio">
          <Pizza fatias={linhaBloco.map(([k, t, , v]) => ({ k, t, v, cor: COR_BLOCO[k] }))} total={calc.custoNegocio} ir={ir} />
        </Cartao>
      <div className="grid gap-3 content-start" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
        {linhaBloco.map(([k, t, I, v]) => (
          <button key={k} onClick={() => ir(k)} className="text-left p-4 rounded-xl hover:shadow-md transition-shadow" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="flex items-center gap-1.5 text-xs" style={{ color: C.sub }}><span className="w-2.5 h-2.5 rounded-sm" style={{ background: COR_BLOCO[k] }} /><I size={14} style={{ color: C.accent }} /> {t}</div>
            <div className="text-lg font-bold mt-1" style={{ color: C.navy }}>{moeda(v)}</div>
            <div className="text-[10px]" style={{ color: C.sub }}>{pct(calc.custoNegocio ? v / calc.custoNegocio : 0, 1)} do custo do negócio</div>
            {calcOf && <Dif a={v} o={calcOf.blocos[k]} inverso />}
          </button>
        ))}
      </div>
      </div>

      <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        {/* custos */}
        <Cartao titulo="Custos">
          <table className="w-full text-sm">
            <thead><tr className="text-xs" style={{ color: C.sub }}><th className="text-left font-semibold py-1">Indicador</th><th className="text-right font-semibold">Mensal</th><th className="text-right font-semibold">Anual</th><th className="text-right font-semibold">Diário</th></tr></thead>
            <tbody>{ind.map(([t, m, d, o]) => (
              <tr key={t} style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="py-2">{t}<div><Dif a={m} o={o} inverso /></div></td>
                <td className="text-right font-semibold">{brl(m)}</td>
                <td className="text-right">{brl(m * 12)}</td>
                <td className="text-right" style={{ color: C.sub }}>{d != null ? brl(d) : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </Cartao>

        {/* metas e resultado */}
        <CardMetasResultado calc={calc} calcOf={calcOf} pr={pr} mg={mg} extraAcao={extraAcao} />

        {/* produção */}
        <Cartao titulo="Custo por peça">
          <Kv k="Razão interna (produção própria)" v={pct(calc.razaoInterna)} extra={<span className="text-[10px]" style={{ color: C.sub }}>freelancer: {pct(calc.pctFreelancer)}</span>} />
          <Kv k="Razão custo produção / peça" v={moeda(calc.razaoProd)} />
          <Kv k="Razão custo logístico / peça" v={moeda(calc.razaoLog)} />
          <Kv k="Custo interno por peça" v={moeda(calc.custoPecaInterno)} />
        </Cartao>

        {/* CDB */}
        <Cartao titulo="Reserva mensal (CDB)" Ico={PiggyBank}>
          <div className="text-2xl font-bold mb-2" style={{ color: C.navy }}>{moeda(calc.cdb)}</div>
          <Kv k="Provisões do pessoal (13º, férias, aviso, multa, R. férias)" v={moeda(calc.cdbPessoal)} />
          {calc.cdbItens.map((i) => <Kv key={i.id} k={i.natureza} v={moeda(i.valor)} />)}
          <div className="text-[10px] mt-2" style={{ color: C.sub }}>Marque ou desmarque itens como CDB nas guias de cada área.</div>
        </Cartao>
      </div>

      {/* pessoal por depto */}
      <Cartao titulo="Pessoal por departamento">
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          {DEPTOS.map(([k, t]) => (
            <div key={k} className="p-2.5 rounded-lg" style={{ background: C.panel2 }}>
              <div className="text-xs" style={{ color: C.sub }}>{t}</div>
              <div className="font-bold" style={{ color: C.navy }}>{moeda(calc.porDepto[k])}</div>
              <div className="text-[10px]" style={{ color: k === "DIR" || k === "ADM" ? C.sub : C.green }}>{k === "DIR" || k === "ADM" ? "fora da operação" : "operação precificada"}</div>
            </div>
          ))}
        </div>
      </Cartao>
    </div>
  );
}
const COR_BLOCO = { pessoal: "#001E41", vidaVegetativa: "#FF6B1A", dividas: "#D92D20", administracao: "#2E7CD6", logistica: "#12A150", sistemas: "#C08401" };
function Pizza({ fatias, total, ir }) {
  const [ativo, setAtivo] = useState(null);
  const R = 90, cx = 100, cy = 100;
  const ord = [...fatias].filter((f) => f.v > 0).sort((a, b) => b.v - a.v);
  let ang = -Math.PI / 2;
  const arcos = ord.map((f) => {
    const a = total ? (f.v / total) * Math.PI * 2 : 0;
    const a0 = ang, a1 = ang + a; ang = a1;
    const m = (a0 + a1) / 2, off = ativo === f.k ? 6 : 0;
    const dx = Math.cos(m) * off, dy = Math.sin(m) * off;
    const p = (t) => [cx + dx + R * Math.cos(t), cy + dy + R * Math.sin(t)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    const d = a >= Math.PI * 2 - 1e-6
      ? `M ${cx - R} ${cy} a ${R} ${R} 0 1 0 ${2 * R} 0 a ${R} ${R} 0 1 0 ${-2 * R} 0`
      : `M ${cx + dx} ${cy + dy} L ${x0} ${y0} A ${R} ${R} 0 ${a > Math.PI ? 1 : 0} 1 ${x1} ${y1} Z`;
    const lx = cx + dx + R * 0.62 * Math.cos(m), ly = cy + dy + R * 0.62 * Math.sin(m);
    return { ...f, d, lx, ly, pc: total ? f.v / total : 0 };
  });
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 200 200" style={{ width: 210, height: 210, flex: "none" }}>
        {arcos.map((a) => (
          <path key={a.k} d={a.d} fill={a.cor} stroke="#fff" strokeWidth="1.5" style={{ cursor: "pointer", opacity: ativo && ativo !== a.k ? 0.55 : 1, transition: "opacity .15s" }}
            onMouseEnter={() => setAtivo(a.k)} onMouseLeave={() => setAtivo(null)} onClick={() => ir(a.k)}>
            <title>{`${a.t}: ${moeda(a.v)} (${pct(a.pc, 1)})`}</title>
          </path>
        ))}
        {arcos.filter((a) => a.pc >= 0.06).map((a) => (
          <text key={a.k} x={a.lx} y={a.ly} textAnchor="middle" dominantBaseline="middle" fontSize="11" fontWeight="700" fill="#fff" style={{ pointerEvents: "none" }}>{pct(a.pc, 0)}</text>
        ))}
      </svg>
      <div className="flex-1 min-w-[170px] text-sm">
        {arcos.map((a) => (
          <button key={a.k} onClick={() => ir(a.k)} onMouseEnter={() => setAtivo(a.k)} onMouseLeave={() => setAtivo(null)}
            className="w-full flex items-center gap-2 py-1.5 text-left" style={{ borderBottom: `1px solid ${C.line}`, background: ativo === a.k ? C.panel2 : "transparent" }}>
            <span className="w-3 h-3 rounded-sm flex-none" style={{ background: a.cor }} />
            <span className="flex-1">{a.t}</span>
            <span className="text-xs" style={{ color: C.sub }}>{pct(a.pc, 1)}</span>
            <span className="font-semibold text-right" style={{ minWidth: 92 }}>{brl(a.v)}</span>
          </button>
        ))}
        <div className="flex justify-between pt-2 font-bold" style={{ color: C.navy }}><span>Custo do negócio</span><span>{moeda(total)}</span></div>
      </div>
    </div>
  );
}


// v219 — card "Metas e resultado" (também aparece na página de Metas da Gestão, com o impacto ao vivo)
// v238 — resultados de MÊS e ANO lado a lado (uma linha por indicador) + números únicos em blocos pequenos
export function CardMetasResultado({ calc, calcOf, pr, mg, rotuloRef = "oficial", nota, cheio, extraAcao }) {
  const Dif = ({ a, o, tipo = "moeda", inverso }) => {
    if (!calcOf || o == null || a == null) return null;
    const d = a - o;
    if (Math.abs(d) < 0.005) return <div className="text-[9px]" style={{ color: C.sub }}>= {rotuloRef}</div>;
    const bom = inverso ? d < 0 : d > 0;
    return <div className="text-[9px] font-semibold" style={{ color: bom ? C.green : C.red }}>{d > 0 ? "+" : ""}{tipo === "pct" ? pct(d) : tipo === "int" ? int(d) : curto(d)}</div>;
  };
  const tk = Number(pr?.ticketMedio) || 0;
  // v244 — com o fechamento do ano: peças do ano = realizado + metas; cenário mostra a média mensal do ano
  const pcsMes = calc.mesPcs ?? (mg && tk ? calc.metaMensal / tk : pr?.metaPecas);
  const pcsAno = calc.pcsAnoProj ?? mg?.pcsAno ?? (tk ? calc.metaFatAnual / tk : (pr?.metaPecas || 0) * 12);
  const cor = (v) => (v >= 0 ? C.green : C.red);
  const linhas = [
    { k: "Faturamento", sub: calc.projecao
        ? `ano: realizado ${curto(calc.projecao.meses.filter((x) => x.tipo !== "SIMULADO").reduce((t, x) => t + x.fat, 0))} + ${mg?.historico ? "previsão" : "metas"} ${curto(calc.projecao.meses.filter((x) => x.tipo === "SIMULADO").reduce((t, x) => t + x.fat, 0))}`
        : mg ? `mês: ${mg.nomeMes}` : "média do ano", m: curto(calc.mesFat ?? calc.metaMensal), a: curto(calc.fatAnoProj ?? calc.metaFatAnual),
      dm: <Dif a={calc.mesFat ?? calc.metaMensal} o={calcOf ? calcOf.mesFat ?? calcOf.metaMensal : null} />, da: <Dif a={calc.fatAnoProj ?? calc.metaFatAnual} o={calcOf ? calcOf.fatAnoProj ?? calcOf.metaFatAnual : null} /> },
    { k: "Peças", sub: "faturadas = produzidas", m: int(pcsMes), a: int(pcsAno) },
    { k: "Lucro no cenário", sub: `${pct(calc.anoCenario)} do faturamento do ano`, m: curto(calc.mesCenarioR), a: curto(calc.anoCenarioR), c: cor(calc.anoCenarioR), cm: cor(calc.mesCenarioR),
      da: <Dif a={calc.anoCenario} o={calcOf?.anoCenario} tipo="pct" /> },
    { k: "Lucro real", sub: `${pct(calc.anoReal)} do faturamento do ano`, m: curto(calc.mesRealR), a: curto(calc.anoRealR), c: cor(calc.anoRealR), cm: cor(calc.mesRealR),
      da: <Dif a={calc.anoReal} o={calcOf?.anoReal} tipo="pct" /> },
    ...(calc.projecao ? [{ k: "Resultado", sub: "lucro + investimento + NORT (DRE)", m: curto(calc.mesResultadoR), a: curto(calc.anoResultadoR), c: cor(calc.anoResultadoR), cm: cor(calc.mesResultadoR),
      da: <Dif a={calc.anoResultadoR} o={calcOf?.anoResultadoR} /> }] : []),
  ];
  // v246 — só balanço e breakeven (sem rolagem no card); a explicação do fechamento vai no título da coluna ANO*
  const blocos = [
    ["Balanço meta × custo", brlN(calc.balanco, 2), `se paga com ${int(calc.pecasCobrem)} pç/mês`, calc.balanco >= 1 ? C.green : C.red],
    ["Breakeven", `${int(calc.breakevenPecas)} pç/mês`, "lucro real zera"],
  ];
  // v252 — botão METAS: faturamento mês a mês considerado no fechamento do ano (realizado + metas/previsão)
  const [verMetas, setVerMetas] = useState(false);
  const P = calc.projecao;
  const rotTipo = (t) => (t === "REALIZADO" ? "Realizado" : t === "FECHADO_SEM_DRE" ? "Fechado s/ DRE" : mg?.historico ? "Previsão" : "Meta");
  const corTipo = (t) => (t === "REALIZADO" ? C.navy : t === "FECHADO_SEM_DRE" ? C.yellow : C.accent);
  const MM = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
  const botaoMetas = P ? <button type="button" onClick={() => setVerMetas(true)} className="ce-bt text-[11px] font-semibold px-2 py-0.5 rounded-md" style={{ color: C.accent, border: `1px solid ${C.accent}`, background: C.accentSoft || "#FFF0E6" }}>{mg?.historico ? "Meses" : "Metas"}</button> : null;
  return (
    <Cartao titulo={mg?.historico ? "Histórico e previsão" : "Metas e resultado"} cheio={cheio} acao={extraAcao ? <span className="flex items-center gap-1.5">{extraAcao}{botaoMetas}</span> : botaoMetas}>
      {verMetas && P && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={() => setVerMetas(false)}>
          <div className="rounded-xl p-4 w-full max-w-[640px] max-h-[90vh] overflow-auto" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center mb-1">
              <div className="font-bold flex-1" style={{ color: C.navy }}>{mg?.historico ? "Faturamento mês a mês (realizado + previsão)" : "Metas mensais de faturamento consideradas"}</div>
              <button onClick={() => setVerMetas(false)} className="text-sm px-2" style={{ color: C.sub }}>✕</button>
            </div>
            <div className="text-[11px] mb-3" style={{ color: C.sub }}>{mg?.historico ? "Meses apurados com o realizado (KPI + DRE); em aberto, a média dos apurados." : "Meses fechados com o realizado (KPI + DRE); em aberto, a meta que a simulação precisa bater para o resultado do ano."} Mês simulado: resultado = lucro real.</div>
            <table className="w-full text-[12px] tabular-nums">
              <thead><tr style={{ color: C.sub }} className="text-[10px] font-bold tracking-wider">
                <th className="text-left py-1">MÊS</th><th className="text-left">TIPO</th><th className="text-right">FATURAMENTO</th><th className="text-right">PEÇAS</th><th className="text-right">LUCRO REAL</th><th className="text-right">RESULTADO</th>
              </tr></thead>
              <tbody>
                {P.meses.map((x) => (
                  <tr key={x.mes} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="py-1.5 font-semibold">{MM[x.mes - 1]}</td>
                    <td><span className="text-[10px] font-bold" style={{ color: corTipo(x.tipo) }}>{rotTipo(x.tipo)}</span></td>
                    <td className="text-right font-semibold">{brlN(x.fat, 2)}</td>
                    <td className="text-right">{int(x.pcs)}</td>
                    <td className="text-right" style={{ color: x.real >= 0 ? C.green : C.red }}>{curto(x.real)}</td>
                    <td className="text-right" style={{ color: x.res >= 0 ? C.green : C.red }}>{curto(x.res)}</td>
                  </tr>
                ))}
                <tr className="font-bold" style={{ borderTop: `2px solid ${C.navy}` }}>
                  <td className="py-1.5" colSpan={2}>ANO</td>
                  <td className="text-right">{brlN(P.fatAno, 2)}</td>
                  <td className="text-right">{int(P.pcsAno)}</td>
                  <td className="text-right" style={{ color: P.realAno >= 0 ? C.green : C.red }}>{curto(P.realAno)}</td>
                  <td className="text-right" style={{ color: P.resAno >= 0 ? C.green : C.red }}>{curto(P.resAno)}</td>
                </tr>
                <tr style={{ color: C.sub }}>
                  <td className="py-1" colSpan={2}>MÉDIA/MÊS</td>
                  <td className="text-right">{brlN(P.fatAno / 12, 2)}</td>
                  <td className="text-right">{int(P.pcsAno / 12)}</td>
                  <td className="text-right">{curto(P.realAno / 12)}</td>
                  <td className="text-right">{curto(P.resAno / 12)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
      {nota !== undefined ? (nota && <div className="text-[11px] mb-1" style={{ color: C.sub }}>{nota}</div>) : mg && <div className="text-[11px] mb-1" style={{ color: C.sub }}>Metas do botão METAS da Gestão; ano = realizado + metas batidas. Para testar outra meta, use um cenário.</div>}
      <div>
        <div className="grid text-[10px] font-bold tracking-wider pb-1" style={{ gridTemplateColumns: "1fr 92px 92px", color: C.sub }}>
          <span></span><span className="text-right" title={calc.projecao?.media ? "Média mensal do ano (ano ÷ 12)" : "Mês da análise"}>{calc.projecao?.media ? "MÉDIA/MÊS" : "MÊS"}</span><span className="text-right" title={calc.projecao ? `Fechamento do ano: ${calc.projecao.nReal} mês(es) realizado(s) (lucro e resultado da DRE) + ${calc.projecao.nSim} ${mg?.historico ? "previsto(s) pela média dos meses apurados" : "simulado(s) com a meta batida"}. Mês simulado: resultado = lucro (sem investimento/NORT previstos).` : ""}>{calc.projecao ? "ANO*" : "ANO"}</span>
        </div>
        {linhas.map((l) => (
          <div key={l.k} className="grid items-start py-1.5 text-[13px]" style={{ gridTemplateColumns: "1fr 92px 92px", borderTop: `1px solid ${C.line}` }}>
            <div className="min-w-0"><div className="truncate">{l.k}</div><div className="text-[10px] truncate" style={{ color: C.sub }}>{l.sub}</div></div>
            <div className="text-right font-semibold whitespace-nowrap tabular-nums" style={{ color: l.cm || l.c || C.text }}>{l.m}{l.dm}</div>
            <div className="text-right font-semibold whitespace-nowrap tabular-nums" style={{ color: l.c || C.text }}>{l.a}{l.da}</div>
          </div>
        ))}
      </div>
      {calc.projecao?.semDre?.length > 0 && <div className="text-[10px] mt-1" style={{ color: C.yellow }}>Mês fechado sem DRE ({calc.projecao.semDre.map((m) => ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"][m - 1]).join(", ")}) entrou simulado.</div>}
      <div className="grid grid-cols-2 gap-1.5 mt-2">
        {blocos.map(([t, v, sub, c]) => (
          <div key={t} className="rounded-lg px-2.5 py-1.5" style={{ background: C.panel2 }}>
            <div className="text-[10px] font-semibold" style={{ color: C.sub }}>{t}</div>
            <div className="text-[13px] font-bold tabular-nums" style={{ color: c || C.navy }}>{v}</div>
            {sub && <div className="text-[9px] truncate" style={{ color: C.sub }} title={sub}>{sub}</div>}
          </div>
        ))}
      </div>
    </Cartao>
  );
}

function Cartao({ titulo, children, Ico, cheio, acao }) {
  // cheio (v227): ocupa a altura toda e distribui as linhas (alinha com o card ao lado)
  return (
    <div className={`rounded-xl p-4 ${cheio ? "h-full flex flex-col" : ""}`} style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="font-bold mb-3 flex items-center gap-1.5" style={{ color: C.navy }}>{Ico && <Ico size={16} style={{ color: C.accent }} />}<span className="flex-1">{titulo}</span>{acao}</div>
      {cheio ? <div className="flex-1 flex flex-col justify-between">{children}</div> : children}
    </div>
  );
}
function Kv(p) { return <KvBase {...p} />; }
function KvBase({ k, v, cor, extra, compacto }) {
  return (
    <div className={`flex items-start justify-between gap-3 ${compacto ? "py-1 text-[13px] leading-snug" : "py-1.5 text-sm"}`} style={{ borderTop: `1px solid ${C.line}` }}>
      <div>{k}{extra && <div>{extra}</div>}</div>
      <div className="font-semibold text-right whitespace-nowrap" style={{ color: cor || C.text }}>{v}</div>
    </div>
  );
}

/* ---------------- LISTAS (vida vegetativa, logística, adm, sistemas, dívidas) ---------------- */
function Lista({ titulo, sub, itens = [], set, cdb, variavelRh = null }) {
  const total = itens.filter((i) => i.ativo !== false).reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const alt = (id, k, v) => set((l) => l.map((i) => (i.id === id ? { ...i, [k]: v } : i)));
  const add = () => set((l) => [...(l || []), { id: novoId("i"), natureza: "", valor: 0, cdb: false, obs: "" }]);
  const del = async (it) => { if ((await confirmar(`Remover "${it.natureza || "item"}"?`))) set((l) => l.filter((i) => i.id !== it.id)); };
  return (
    <div className="rounded-xl" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
        <div className="flex-1">
          <div className="font-bold" style={{ color: C.navy }}>{titulo}</div>
          <div className="text-xs" style={{ color: C.sub }}>{sub}</div>
        </div>
        <div className="text-right">
          <div className="text-xs" style={{ color: C.sub }}>Total mensal</div>
          <div className="text-lg font-bold" style={{ color: C.navy }}>{moeda(total)}</div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub, background: C.panel2 }}>
            <th className="text-left px-4 py-2 font-semibold">Natureza</th>
            <th className="text-left px-2 py-2 font-semibold" title="Vai para a conta recorrente do contas a pagar">Fornecedor</th>
            <th className="text-right px-2 py-2 font-semibold">Valor mensal</th>
            {cdb && <th className="text-center px-2 py-2 font-semibold" title="Entra na reserva mensal do CDB">CDB</th>}
            <th className="text-left px-2 py-2 font-semibold">Observação</th>
            <th className="text-center px-2 py-2 font-semibold" title="Desmarque para tirar do cálculo sem apagar">Ativo</th>
            <th />
          </tr></thead>
          <tbody>{itens.map((i) => (
            <tr key={i.id} style={{ borderTop: `1px solid ${C.line}`, opacity: i.ativo === false ? 0.45 : 1 }}>
              <td className="px-4 py-1.5" style={{ minWidth: 220 }}><TxtInput value={i.natureza} onChange={(v) => alt(i.id, "natureza", v)} placeholder="NATUREZA" />
                {i.semRecorrencia && <div className="text-[10px] mt-0.5" style={{ color: C.sub }} title="As parcelas já estão lançadas uma a uma no contas a pagar">parcelas no contas a pagar · não gera recorrência</div>}
                {i.consultoriaRH && <div className="text-[10px] mt-0.5" style={{ color: C.sub }}>só a mensalidade fixa · o valor por colaborador está no custo de cada funcionário{variavelRh != null ? ` (${moeda(variavelRh)}) · boleto previsto ${moeda((Number(i.valor) || 0) + variavelRh)}` : ""}</div>}</td>
              <td className="px-2 py-1.5" style={{ minWidth: 200 }}><TxtInput value={i.parceiro || ""} onChange={(v) => alt(i.id, "parceiro", v)} placeholder="A DEFINIR" /></td>
              <td className="px-2 py-1.5 text-right"><NumInput value={i.valor} onChange={(v) => alt(i.id, "valor", v)} width={120} /></td>
              {cdb && <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={!!i.cdb} onChange={(e) => alt(i.id, "cdb", e.target.checked)} /></td>}
              <td className="px-2 py-1.5" style={{ minWidth: 220 }}><TxtInput value={i.obs} onChange={(v) => alt(i.id, "obs", v)} upper={false} placeholder="—" /></td>
              <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={i.ativo !== false} onChange={(e) => alt(i.id, "ativo", e.target.checked)} /></td>
              <td className="px-2 py-1.5"><button onClick={() => del(i)} style={{ color: C.sub }}><Trash2 size={14} /></button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="px-4 py-3" style={{ borderTop: `1px solid ${C.line}` }}>
        <button onClick={add} className="flex items-center gap-1 text-xs font-semibold" style={{ color: "#001E41" }}><Plus size={14} /> Adicionar item</button>
      </div>
    </div>
  );
}

/* ---------------- PESSOAL ---------------- */
const COLS_TODAS = [
  ["F", "Salário"], ["G", "Bônus"], ["liquido", "Líquido"], ["inssPatronal", "INSS patr."], ["inssFunc", "INSS func."], ["fgts", "FGTS"],
  ["vt", "VT"], ["vtDesc", "VT desc."], ["vr", "VR"], ["ps", "PS"], ["ass", "ASS"], ["saldoLivre", "Saldo livre"], ["consRh", "Cons. RH"],
  ["decimo", "13º"], ["ferias", "Férias"], ["aviso", "Aviso"], ["multa", "Multa"], ["rFerias", "R. férias"], ["total", "TOTAL"],
];
function Pessoal({ dados, calc, muda, cenario }) {
  const [edit, setEdit] = useState(null);
  const [todas, setTodas] = useState(false);
  const [verDeslig, setVerDeslig] = useState(false);
  const par = dados.parametros;
  // v1815 — na oficial, desligado sai da lista (fica no carômetro); afastado e desconsiderado aparecem, fora da conta
  const saiu = (p) => p.ativo === false && p.situacao !== "AFASTADO";
  const lista = dados.pessoal.filter((p) => !saiu(p) || (cenario && verDeslig));
  const deslig = cenario ? dados.pessoal.filter(saiu).length : 0;
  const salvarP = (p) => {
    muda("pessoal", (l) => (l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p]));
    setEdit(null);
  };
  const duplicar = (p) => muda("pessoal", (l) => {
    const i = l.findIndex((x) => x.id === p.id);
    const copia = { ...p, id: novoId("p"), nome: `CÓPIA DE ${p.nome || p.cargo || "FUNCIONÁRIO"}`.toUpperCase() };
    return [...l.slice(0, i + 1), copia, ...l.slice(i + 1)];
  });
  const alternar = (p) => muda("pessoal", (l) => l.map((x) => {
    if (x.id !== p.id) return x;
    const { situacao, desconsiderado, ...r } = x;
    return x.ativo === false ? { ...r, ativo: true } : desconsiderado ? { ...r, ...(situacao ? { situacao } : {}) } : { ...x, desconsiderado: true };
  }));
  const novo = () => setEdit({ id: novoId("p"), nome: "", cargo: "", depto: "COS", regime: "CLT", salario: 0, bonus: 0, vt: 287.5, descontaVt: true, vr: 100, ps: 54.9, assPct: 0.05, saldoLivre: 0, rFerias: 0, ativo: true, obs: "" });
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="text-sm" style={{ color: C.sub }}>{calc.headcount} ativos · custo mensal <b style={{ color: C.navy }}>{moeda(calc.blocos.pessoal)}</b></div>
        <div className="flex-1" />
        <label className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><input type="checkbox" checked={todas} onChange={(e) => setTodas(e.target.checked)} /> <Columns3 size={13} /> Todas as colunas</label>
        {deslig > 0 && <label className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><input type="checkbox" checked={verDeslig} onChange={(e) => setVerDeslig(e.target.checked)} /> Mostrar quem saiu ({deslig})</label>}
        <ComoCalcula itens={FORMULAS.pessoal} />
        <button onClick={novo} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent }}><Plus size={15} /> Funcionário</button>
      </div>
      <div className="rounded-xl overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub, background: C.panel2 }}>
            <th className="text-left px-3 py-2 font-semibold sticky left-0" style={{ background: C.panel2 }}>Funcionário</th>
            <th className="text-left px-2 py-2 font-semibold">Regime</th>
            {todas ? COLS_TODAS.map(([k, t]) => <th key={k} className="text-right px-2 py-2 font-semibold whitespace-nowrap">{t}</th>) : (
              <>
                <th className="text-right px-2 py-2 font-semibold">Salário</th>
                <th className="text-right px-2 py-2 font-semibold">Bônus</th>
                <th className="text-right px-2 py-2 font-semibold">Encargos</th>
                <th className="text-right px-2 py-2 font-semibold">Benefícios</th>
                <th className="text-right px-2 py-2 font-semibold">Provisões</th>
                <th className="text-right px-2 py-2 font-semibold">TOTAL</th>
              </>
            )}
            <th />
          </tr></thead>
          <tbody>{DEPTOS.map(([dk, dt]) => {
            const ps = lista.filter((p) => p.depto === dk);
            if (!ps.length) return null;
            return (
              <React.Fragment key={dk}>
                <tr style={{ background: C.accentSoft }}>
                  <td colSpan={todas ? COLS_TODAS.length + 3 : 9} className="px-3 py-1.5 font-bold" style={{ color: C.navy }}>
                    {dt} <span className="font-normal" style={{ color: C.sub }}>· {moeda(calc.porDepto[dk])}{dk === "DIR" || dk === "ADM" ? " · fora da operação precificada" : ""}</span>
                  </td>
                </tr>
                {ps.map((p) => {
                  const c = calcFuncionario(p, par);
                  const enc = c.inssPatronal + c.inssFunc + c.fgts;
                  const ben = c.vt + c.vtDesc + c.vr + c.ps + c.ass + c.saldoLivre + c.consRh;
                  const off = p.ativo === false || !!p.desconsiderado, tag = p.situacao === "AFASTADO" ? "AFASTADO" : p.ativo === false ? "DESLIGADO" : p.desconsiderado ? "DESCONSIDERADO" : p.situacao === "EM_DESLIGAMENTO" ? "EM DESLIGAMENTO" : null;
                  return (
                    <tr key={p.id} style={{ borderTop: `1px solid ${C.line}`, opacity: off ? 0.45 : 1 }} className="hover:bg-gray-50">
                      <td className="px-3 py-1.5 sticky left-0" style={{ background: C.panel, minWidth: 200 }}>
                        <button onClick={() => setEdit(p)} className="text-left">
                          <div className="font-semibold" style={{ color: C.navy }}>{p.nome || <i style={{ color: C.yellow }}>VAGA</i>}{tag && <span className="ml-1.5 px-1.5 rounded text-[9px] font-bold align-middle" style={{ background: C.yellowSoft || "#FFF6DD", color: C.yellow }}>{tag}</span>}{p.hipotetico && <span className="ml-1.5 px-1.5 rounded text-[9px] font-bold align-middle" style={{ background: C.yellowSoft || "#FFF6DD", color: C.yellow }} title={p.obs || ""}>HIPOTÉTICO</span>}</div>
                          <div style={{ color: C.sub }}>{p.cargo}{p.adiantamento && <span className="ml-1 px-1 rounded text-[9px] font-semibold" style={{ background: C.blueSoft, color: C.blue }} title="Recebe adiantamento salarial (40% do salário base) no dia 20, abatido da folha do dia 5">ADIANT.</span>}</div>
                        </button>
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: C.sub }}>{REGIMES[p.regime] || p.regime}</td>
                      {todas ? COLS_TODAS.map(([k]) => (
                        <td key={k} className="text-right px-2 py-1.5 whitespace-nowrap" style={{ fontWeight: k === "total" ? 700 : 400, color: c[k] < 0 ? C.red : undefined }}>{c[k] ? brl(c[k]) : "—"}</td>
                      )) : (
                        <>
                          <td className="text-right px-2 py-1.5">{brl(c.F)}</td>
                          <td className="text-right px-2 py-1.5">{c.G ? brl(c.G) : "—"}</td>
                          <td className="text-right px-2 py-1.5">{brl(enc)}</td>
                          <td className="text-right px-2 py-1.5">{brl(ben)}</td>
                          <td className="text-right px-2 py-1.5">{brl(c.provisoes)}</td>
                          <td className="text-right px-2 py-1.5 font-bold" style={{ color: C.navy }}>{brl(c.total)}</td>
                        </>
                      )}
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <button onClick={() => setEdit(p)} title="Editar" className="mr-2" style={{ color: C.sub }}><Pencil size={14} /></button>
                        {cenario && <button onClick={() => duplicar(p)} title="Duplicar funcionário" className="mr-2" style={{ color: C.sub }}><Copy size={14} /></button>}
                        {(cenario || p.ativo !== false) && <button onClick={() => alternar(p)} title={off ? "Voltar a considerar no cálculo" : "Desconsiderar (sai do cálculo e continua no RH)"} style={{ color: off ? C.green : C.sub }}>{off ? <UserCheck size={14} /> : <UserX size={14} />}</button>}
                      </td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}</tbody>
          <tfoot><tr style={{ borderTop: `2px solid ${C.navy}` }}>
            <td className="px-3 py-2 font-bold sticky left-0" style={{ background: C.panel }} colSpan={2}>TOTAL ({calc.headcount})</td>
            {todas ? COLS_TODAS.map(([k]) => (
              <td key={k} className="text-right px-2 py-2 font-bold whitespace-nowrap">{brl(calc.pessoas.reduce((s, p) => s + (p.c[k] || 0), 0))}</td>
            )) : <td colSpan={6} className="text-right px-2 py-2 font-bold" style={{ color: C.navy }}>{moeda(calc.blocos.pessoal)}</td>}
            <td />
          </tr></tfoot>
        </table>
      </div>
      {edit && <EditarFuncionario p={edit} par={par} onClose={() => setEdit(null)} onSalvar={salvarP}
        onExcluir={dados.pessoal.some((x) => x.id === edit.id) ? async () => { if ((await confirmar("Excluir este funcionário da matriz? (ele some também do carômetro; para só tirar da conta, use Desconsiderar)"))) { muda("pessoal", (l) => l.filter((x) => x.id !== edit.id)); setEdit(null); } } : null} />}
    </div>
  );
}

function EditarFuncionario({ p: inicial, par, onClose, onSalvar, onExcluir }) {
  const [p, setP] = useState(inicial);
  const s = (k, v) => setP((x) => ({ ...x, [k]: v }));
  const c = calcFuncionario(p, par);
  const est = p.regime === "ESTAGIO";
  return (
    <Modal titulo={inicial.nome || inicial.cargo ? `Funcionário · ${inicial.nome || inicial.cargo}` : "Novo funcionário"} icone={Users} onClose={onClose} largura={860}
      rodape={<>
        {onExcluir && <button onClick={onExcluir} className="mr-auto px-3 py-2 rounded-lg text-sm" style={{ color: C.red }}>Excluir</button>}
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ color: C.sub }}>Cancelar</button>
        <button onClick={() => onSalvar(p)} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent }}>Aplicar</button>
      </>}>
      <div className="grid gap-5" style={{ gridTemplateColumns: "1fr 260px" }}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Campo t="Nome"><TxtInput value={p.nome} onChange={(v) => s("nome", v)} placeholder="VAGA" /></Campo>
            <Campo t="Cargo"><TxtInput value={p.cargo} onChange={(v) => s("cargo", v)} /></Campo>
            <Campo t="Departamento" dica="DIR e ADM ficam fora da operação precificada">
              <select value={p.depto} onChange={(e) => s("depto", e.target.value)} className="w-full rounded px-2 py-1 text-xs" style={{ border: `1px solid ${C.line}` }}>
                {DEPTOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
              </select>
            </Campo>
            <Campo t="Regime">
              <select value={p.regime} onChange={(e) => s("regime", e.target.value)} className="w-full rounded px-2 py-1 text-xs" style={{ border: `1px solid ${C.line}` }}>
                {Object.entries(REGIMES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
              </select>
            </Campo>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Campo t={p.regime === "DIRETOR" ? "Pró-labore" : est ? "Bolsa" : "Salário"}><NumInput value={p.salario} onChange={(v) => s("salario", v)} width="100%" /></Campo>
            <Campo t="Bônus"><NumInput value={p.bonus} onChange={(v) => s("bonus", v)} width="100%" /></Campo>
            <Campo t="Saldo livre"><NumInput value={p.saldoLivre} onChange={(v) => s("saldoLivre", v)} width="100%" /></Campo>
            <Campo t="Vale-transporte"><NumInput value={p.vt} onChange={(v) => s("vt", v)} width="100%" /></Campo>
            <Campo t="Vale-refeição"><NumInput value={p.vr} onChange={(v) => s("vr", v)} width="100%" /></Campo>
            <Campo t="Plano de saúde"><NumInput value={p.ps} onChange={(v) => s("ps", v)} width="100%" /></Campo>
            <Campo t="Assiduidade" dica="% do salário"><NumInput tipo="pct" value={p.assPct} onChange={(v) => s("assPct", v)} width="100%" /></Campo>
            <Campo t="R. férias"><NumInput value={p.rFerias} onChange={(v) => s("rFerias", v)} width="100%" /></Campo>
            {par.consultoriaRH && <Campo t="Consultoria RH" dica="0 = não é cobrado"><NumInput value={c.consRh} onChange={(v) => s("consRh", v)} width="100%" /></Campo>}
            <Campo t="Adiantamento salarial" dica="dia 20">
              <label className="flex items-center gap-1.5 text-xs mt-1.5"><input type="checkbox" checked={!!p.adiantamento} onChange={(e) => s("adiantamento", e.target.checked)} /> recebe 40% do salário base</label>
            </Campo>
            <Campo t="Desconto de VT">
              <label className="flex items-center gap-1.5 text-xs mt-1.5"><input type="checkbox" checked={!!p.descontaVt} onChange={(e) => s("descontaVt", e.target.checked)} /> desconta {pct(par.vtDesconto, 0)} do salário</label>
            </Campo>
          </div>
          <Campo t="Observação"><TxtInput value={p.obs} onChange={(v) => s("obs", v)} upper={false} /></Campo>
        </div>
        <div className="rounded-lg p-3 text-xs self-start" style={{ background: C.panel2 }}>
          <div className="font-bold mb-2" style={{ color: C.navy }}>Cálculo ao vivo</div>
          {[["Líquido", c.liquido], ["INSS patronal", c.inssPatronal], ["INSS funcionário", c.inssFunc], ["FGTS", c.fgts], ["Desconto VT", c.vtDesc], ["Assiduidade", c.ass], ...(c.consRh ? [["Consultoria RH", c.consRh]] : []),
            ["13º", c.decimo], ["Férias", c.ferias], ["Aviso", c.aviso], ["Multa FGTS", c.multa]].map(([k, v]) => (
            <div key={k} className="flex justify-between py-0.5"><span style={{ color: C.sub }}>{k}</span><span style={{ color: v < 0 ? C.red : C.text }}>{brl(v)}</span></div>
          ))}
          <div className="flex justify-between pt-2 mt-2 font-bold text-sm" style={{ borderTop: `1px solid ${C.line}`, color: C.navy }}><span>Custo mensal</span><span>{moeda(c.total)}</span></div>
          <div className="flex justify-between py-0.5" style={{ color: C.sub }}><span>Provisões (CDB)</span><span>{brl(c.provisoes)}</span></div>
          {est && <div className="mt-2 text-[10px]" style={{ color: C.sub }}>Estágio: sem INSS, FGTS, férias, aviso e multa.</div>}
          {p.regime === "DIRETOR" && <div className="mt-2 text-[10px]" style={{ color: C.sub }}>Diretor: 13º sobre pró-labore + bônus; sem aviso e multa.</div>}
          {(() => {
            const adiant = p.adiantamento ? c.F * 0.4 : 0;
            const linhas = [
              ["Dia 5 · folha", c.liquido - c.vtDesc + c.G + c.ass - adiant],
              ...(adiant ? [["Dia 20 · adiantamento", adiant]] : []),
              ["Dia 20 · INSS e FGTS", c.inssPatronal + c.inssFunc + c.fgts],
              ["Dia 29 · iFood", c.vt + c.vtDesc + c.vr + c.saldoLivre],
              ["Dia 10 · plano de saúde", c.ps],
              ["Dia 25 · consultoria RH", c.consRh],
              ["Dia 30 · provisões (CDB)", c.provisoes],
            ].filter(([, v]) => Math.abs(v) > 0.004);
            return (
              <div className="pt-2 mt-2" style={{ borderTop: `1px solid ${C.line}` }}>
                <div className="font-bold mb-1" style={{ color: C.navy }}>Quando sai do caixa</div>
                {linhas.map(([k, v]) => (
                  <div key={k} className="flex justify-between py-0.5"><span style={{ color: C.sub }}>{k}</span><span>{brl(v)}</span></div>
                ))}
                <div className="flex justify-between pt-1 mt-1 font-semibold" style={{ borderTop: `1px solid ${C.line}` }}>
                  <span style={{ color: C.sub }}>soma</span><span>{brl(linhas.reduce((a, [, v]) => a + v, 0))}</span>
                </div>
                <div className="text-[10px] mt-1" style={{ color: C.sub }}>
                  O desconto de 6% do VT sai do iFood, não da folha do dia 5.
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </Modal>
  );
}

function Campo({ t, children, dica }) {
  return (
    <label className="block">
      <div className="text-[11px] font-semibold mb-1" style={{ color: C.sub }}>{t}{dica && <span className="font-normal"> · {dica}</span>}</div>
      {children}
    </label>
  );
}
function Linha({ t, children, dica }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
      <div>{t}{dica && <div className="text-[10px]" style={{ color: C.sub }}>{dica}</div>}</div>
      <div>{children}</div>
    </div>
  );
}

/* ---------------- PRODUÇÃO ---------------- */
function Producao({ dados, calc, muda, mg }) {
  const pr = dados.producao;
  const s = (k, v) => muda("producao", (x) => ({ ...x, [k]: v }));
  return (
    <div className="space-y-5">
      <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <Cartao titulo="Custo por peça (semestre)">
          {/* v270 — custo interno por peça = contribuição bruta das Análises operacionais (realidade atual) */}
          <Linha t="Custo produção / peça" dica={calc.custoPecaAuto
            ? `contribuição bruta das Análises operacionais (corte + personalização + costura + expedição, média de 3 meses${dados.operacaoReal?.meses?.length ? `: ${dados.operacaoReal.meses.map((m) => m.slice(5, 7) + "/" + m.slice(2, 4)).join(", ")}` : ""})`
            : pr.custoPecaObs}>
            <div className="flex items-center gap-2">
              {dados.operacaoReal?.bruta > 0 && <label className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><input type="checkbox" checked={pr.custoPecaAuto !== false} onChange={(e) => s("custoPecaAuto", e.target.checked)} /> das Análises</label>}
              {calc.custoPecaAuto ? <span className="font-semibold">{moeda(calc.custoPeca)}</span> : <NumInput value={pr.custoPeca} onChange={(v) => s("custoPeca", v)} />}
            </div>
          </Linha>
          <Linha t="Razão interna" dica={mg?.pctFreelancer != null ? `1 − ${pct(calc.pctFreelancer)} de freelancer (${mg.historico ? `oficial: ${mg.periodoFree || "últimos 3 meses"}, folha × freelancers do extrato` : "meta da página Metas"})` : pr.razaoInternaAuto ? `Calculada: 1 − ${pct(calc.pctFreelancer)} de freelancer (tabelas abaixo)` : `Valor manual (${pct(calc.pctFreelancer)} de freelancer)`}>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><input type="checkbox" checked={!!pr.razaoInternaAuto} onChange={(e) => s("razaoInternaAuto", e.target.checked)} /> automática</label>
              {pr.razaoInternaAuto ? <span className="font-semibold">{pct(calc.razaoInterna)}</span> : <NumInput tipo="pct" value={pr.razaoInternaManual} onChange={(v) => s("razaoInternaManual", v)} width={90} />}
            </div>
          </Linha>
          <Linha t="Razão custo prod. / operação precificada" dica="custo produção × razão interna"><b>{moeda(calc.razaoProd)}</b></Linha>
          <Linha t="Custo logístico / peça"><NumInput value={pr.custoLogPeca} onChange={(v) => s("custoLogPeca", v)} /></Linha>
          <Linha t="Razão custo logístico / peça" dica={calc.razaoLogAuto ? `Análise da logística: custo realizado por peça (DRE, sem frete entrega)${dados.operacaoReal?.logMeses?.length ? ` · ${dados.operacaoReal.logMeses.map((c) => c.slice(5, 7) + "/" + c.slice(2, 4)).join(", ")}` : ""}` : pr.razaoLogObs}>
            <div className="flex items-center gap-2">
              {dados.operacaoReal?.logistica > 0 && <label className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><input type="checkbox" checked={pr.razaoLogAuto !== false} onChange={(e) => s("razaoLogAuto", e.target.checked)} /> da Logística</label>}
              {calc.razaoLogAuto ? <span className="font-semibold">{moeda(calc.razaoLog)}</span> : <NumInput value={pr.razaoLog} onChange={(v) => s("razaoLog", v)} />}
            </div>
          </Linha>
        </Cartao>
        <Cartao titulo={mg?.historico ? "Histórico" : "Metas"}>
          {mg?.historico ? <>
            <div className="text-[11px] py-1" style={{ color: C.sub }}>Oficial = histórico realizado ({mg.periodo}); meses em aberto pela média dos apurados. Metas ficam nas simulações.</div>
            <Linha t="Ticket médio" dica={mg.fonteTicket}><b>{moeda(pr.ticketMedio)}</b></Linha>
            <Linha t="Peças faturadas (média do mês)" dica="realizado + previsão do ano ÷ 12"><b>{int(pr.metaPecas)}</b></Linha>
            <Linha t="Margem de contribuição"><NumInput tipo="pct" value={pr.margemContribuicao} onChange={(v) => s("margemContribuicao", v)} width={90} /></Linha>
          </> : mg ? <>
            <div className="text-[11px] py-1" style={{ color: C.sub }}>Vêm do botão METAS da Gestão ({mg.nomeMes}). Para mudar, altere lá ou simule num cenário.</div>
            <Linha t="Ticket médio" dica={mg.fonteTicket}><b>{moeda(pr.ticketMedio)}</b></Linha>
            <Linha t="Meta de peças faturadas (média do mês)" dica="meta de peças do ano ÷ 12"><b>{int(pr.metaPecas)}</b></Linha>
            <Linha t="Margem de contribuição">{mg.margem != null ? <b>{pct(pr.margemContribuicao)}</b> : <NumInput tipo="pct" value={pr.margemContribuicao} onChange={(v) => s("margemContribuicao", v)} width={90} />}</Linha>
          </> : <>
          <Linha t="Ticket médio (semestre)"><NumInput value={pr.ticketMedio} onChange={(v) => s("ticketMedio", v)} /></Linha>
          <Linha t="Meta de peças faturadas (mês)"><NumInput tipo="num" casas={0} value={pr.metaPecas} onChange={(v) => s("metaPecas", v)} /></Linha>
          <Linha t="Margem de contribuição"><NumInput tipo="pct" value={pr.margemContribuicao} onChange={(v) => s("margemContribuicao", v)} width={90} /></Linha>
          </>}
          <Linha t="Meta de faturamento (mês)"><b>{moeda(calc.metaMensal)}</b></Linha>
          <Linha t="Breakeven (peças/mês)"><b>{int(calc.breakevenPecas)}</b></Linha>
        </Cartao>
      </div>
      <TabelaFreelancer titulo="Expedição · Pessoal x Freelancer" tab={dados.freelancer.expedicao} set={(f) => muda("freelancer", (x) => ({ ...x, expedicao: f(x.expedicao) }))} />
      <TabelaFreelancer titulo="Corte · Pessoal x Freelancer" tab={dados.freelancer.corte} set={(f) => muda("freelancer", (x) => ({ ...x, corte: f(x.corte) }))} />
      <div className="text-xs" style={{ color: C.sub }}>{mg?.pctFreelancer != null
        ? <>Freelancer {mg.historico ? `oficial (${mg.periodoFree || "últimos 3 meses fechados"}: folha da Matriz × freelancers do extrato identificado, todos os setores — o mesmo das Análises e da Capacidade)` : "pela meta da página Metas (Gestão)"}: <b>{pct(calc.pctFreelancer)}</b> → razão interna {pct(1 - calc.pctFreelancer)}. As tabelas acima ficam como referência.</>
        : !pr.razaoInternaAuto
          ? <>Razão interna manual {pct(calc.razaoInterna)} → <b>{pct(calc.pctFreelancer)}</b> de freelancer{dados?.simulacaoCapacidade ? ` (Simulação ${dados.simulacaoCapacidade.cenario} da Capacidade)` : ""}. Tabelas acima (referência): {pct(calc.pctFreelancerTabela)}.</>
          : <>Freelancer geral (expedição + corte): <b>{pct(calc.pctFreelancer)}</b> → razão interna {pct(1 - calc.pctFreelancer)}.</>}</div>
    </div>
  );
}
function TabelaFreelancer({ titulo, tab = [], set }) {
  const { linhas, tot } = calcFreelancer(tab);
  const alt = (id, k, v) => set((l) => l.map((m) => (m.id === id ? { ...m, [k]: v } : m)));
  const add = () => set((l) => [...l, { id: novoId("m"), mes: "", pessoal: 0, freelancer: 0, pecas: 0 }]);
  const del = (id) => set((l) => l.filter((m) => m.id !== id));
  return (
    <Cartao titulo={titulo}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub }}>
            {["Mês", "Pessoal", "Freelancers", "Custo total", "Peças processadas", "Custo incorrido / peça", "% freelancer", ""].map((h, i) => <th key={i} className={`py-1.5 px-2 font-semibold ${i ? "text-right" : "text-left"}`}>{h}</th>)}
          </tr></thead>
          <tbody>{linhas.map((m) => (
            <tr key={m.id} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="px-2 py-1"><TxtInput value={m.mes} onChange={(v) => alt(m.id, "mes", v)} width={80} /></td>
              <td className="px-2 py-1 text-right"><NumInput value={m.pessoal} onChange={(v) => alt(m.id, "pessoal", v)} /></td>
              <td className="px-2 py-1 text-right"><NumInput value={m.freelancer} onChange={(v) => alt(m.id, "freelancer", v)} /></td>
              <td className="px-2 py-1 text-right font-semibold">{brl(m.custo)}</td>
              <td className="px-2 py-1 text-right"><NumInput tipo="num" casas={0} value={m.pecas} onChange={(v) => alt(m.id, "pecas", v)} width={90} /></td>
              <td className="px-2 py-1 text-right font-semibold" style={{ color: C.navy }}>{brlN(m.custoPeca, 2)}</td>
              <td className="px-2 py-1 text-right" style={{ color: C.sub }}>{m.custo ? pct(m.freelancer / m.custo, 1) : "—"}</td>
              <td className="px-2 py-1"><button onClick={() => del(m.id)} style={{ color: C.sub }}><Trash2 size={13} /></button></td>
            </tr>
          ))}</tbody>
          <tfoot><tr style={{ borderTop: `2px solid ${C.navy}` }} className="font-bold">
            <td className="px-2 py-1.5">TOTAL</td>
            <td className="px-2 py-1.5 text-right">{brl(tot.pessoal)}</td>
            <td className="px-2 py-1.5 text-right">{brl(tot.freelancer)}</td>
            <td className="px-2 py-1.5 text-right">{brl(tot.custo)}</td>
            <td className="px-2 py-1.5 text-right">{int(tot.pecas)}</td>
            <td className="px-2 py-1.5 text-right" style={{ color: C.accent }}>{brlN(tot.custoPeca, 2)}</td>
            <td className="px-2 py-1.5 text-right">{tot.custo ? pct(tot.freelancer / tot.custo, 1) : "—"}</td>
            <td />
          </tr></tfoot>
        </table>
      </div>
      <button onClick={add} className="flex items-center gap-1 text-xs font-semibold mt-2" style={{ color: "#001E41" }}><Plus size={14} /> Adicionar mês</button>
    </Cartao>
  );
}

/* ---------------- PARÂMETROS ---------------- */
function Parametros({ dados, muda }) {
  const p = dados.parametros;
  const s = (k, v) => muda("parametros", (x) => ({ ...x, [k]: v }));
  const itens = [
    ["inssPatronal", "INSS patronal", "pct"], ["inssFunc", "INSS do funcionário", "pct"], ["fgts", "FGTS", "pct"],
    ["vtDesconto", "Desconto de VT", "pct"], ["multaFgts", "Multa do FGTS (provisão)", "pct"], ["diasUteis", "Dias úteis no mês", "num"],
  ];
  return (
    <div className="max-w-xl">
      <Cartao titulo="Parâmetros de cálculo">
        <div className="text-xs mb-2" style={{ color: C.sub }}>Valem para todos os funcionários desta matriz. Mudar aqui recalcula tudo.</div>
        {itens.map(([k, t, tipo]) => (
          <div key={k} className="flex items-center justify-between py-2 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
            <span>{t}</span>
            <NumInput tipo={tipo} casas={tipo === "num" ? 0 : 2} value={p[k]} onChange={(v) => s(k, v)} width={100} />
          </div>
        ))}
        {/* v1733 — consultoria de RH cobrada por pessoa */}
        {p.consultoriaRH && [["porColaborador", "Consultoria RH · por colaborador (R$/mês)"], ["porSocio", "Consultoria RH · por sócio (R$/mês)"]].map(([k, t]) => (
          <div key={k} className="flex items-center justify-between py-2 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
            <span>{t}</span>
            <NumInput value={p.consultoriaRH[k]} onChange={(v) => s("consultoriaRH", { ...p.consultoriaRH, [k]: v })} width={100} />
          </div>
        ))}
      </Cartao>
    </div>
  );
}

/* ---------------- HISTÓRICO DE VERSÕES ---------------- */
function Versoes({ user, doc, sujo, onClose, onRestaurado }) {
  const [l, setL] = useState(null);
  const [erro, setErro] = useState("");
  useEffect(() => { api(`/api/fin/matriz/${doc.id}/versoes?u=${user.id}`).then(setL).catch((e) => setErro(e.message)); }, []);
  const restaurar = async (v) => {
    if (!(await confirmar(`Restaurar a versão de ${dataHora(v.createdAt)}?${sujo ? " As alterações não salvas serão perdidas." : ""} A versão atual fica guardada no histórico.`))) return;
    try { await api(`/api/fin/matriz/${doc.id}/versoes`, "POST", { usuarioId: user.id, versaoId: v.id }); onRestaurado(); } catch (e) { setErro(e.message); }
  };
  return (
    <Modal titulo={`Histórico · ${doc.nome}`} icone={History} onClose={onClose} largura={620}>
      {erro && <div className="p-2 rounded mb-2 text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!l ? <Loader2 size={18} className="animate-spin" /> : !l.length ? <div className="text-sm" style={{ color: C.sub }}>Nenhuma alteração salva ainda.</div> : l.map((v) => (
        <div key={v.id} className="flex items-center gap-3 py-2 text-sm" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="flex-1">
            <div className="font-semibold">{dataHora(v.createdAt)} <span className="font-normal text-xs" style={{ color: C.sub }}>· {v.usuarioNome || "—"}</span></div>
            <div className="text-xs" style={{ color: C.sub }}>Versão salva {v.resumo}</div>
          </div>
          <button onClick={() => restaurar(v)} className="ce-bt px-3 py-1 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent }}>Restaurar</button>
        </div>
      ))}
    </Modal>
  );
}
