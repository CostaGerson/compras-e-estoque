"use client";
// v1172 — nomes pré-cadastrados de malha/aviamento, tamanho e zíper (aviamento), OBS
// v1152 — entrada manual de estoque (inventário): card central com os dados da etiqueta padrão,
// confirmação, entrada no estoque e impressão da etiqueta Zebra (10 × 8,5 cm pré-selecionada ou 5 × 5 cm).
// Tecido plano é pesado: a metragem sai do peso, da largura e da gramatura padrão do tipo de tecido.
import React, { useEffect, useMemo, useState } from "react";
import { Loader2, X, PackagePlus, Printer, Settings2, ExternalLink, RefreshCw, Copy } from "lucide-react";
import { alerta, confirmar } from "./dialogo";
import { fornecedoresParecidos } from "@/lib/artigoPadrao";
import { htmlEtiquetas, imprimirEtiquetas, TAMANHOS, TAMANHO_PADRAO, nomeTamanho, acharZebra, zebraCfg, salvarZebraCfg } from "./etiquetaZebra";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", navy: "#001E41", red: "#D92D20" };
const num = (v) => { if (v == null || v === "") return null; const t = String(v).trim(); const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(n) ? n : null; };
const nBR = (n, d = 2) => Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: d });
const nomeF = (f) => f.nomeFantasia || f.nome || f.razaoSocial || `#${f.id}`;
const iS = { background: "#fff", border: `1px solid ${C.line}`, color: C.text };

export function Campo({ t, obrig, children, larg }) {
  return (
    <div style={larg ? { gridColumn: "1 / -1" } : undefined}>
      <div className="text-[11px] font-semibold mb-1" style={{ color: C.sub }}>{t}{obrig && <span style={{ color: C.red }}> *</span>}</div>
      {children}
    </div>
  );
}
export const Inp = (p) => <input {...p} className="w-full px-2.5 rounded-lg text-sm outline-none" style={{ ...iS, height: 36, ...(p.style || {}) }} />;
export function Opcoes({ ops, valor, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ops.map(([k, t]) => (
        <button key={k} type="button" onClick={() => onChange(k)} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold"
          style={valor === k ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>{t}</button>
      ))}
    </div>
  );
}

// v1154 — sugestões em lista própria (rolável, do tamanho do card) no lugar da lista do navegador
export function InpSugest({ value, onChange, opcoes, placeholder }) {
  const [ab, setAb] = useState(false);
  const q = String(value || "").trim().toUpperCase();
  const l = (q ? opcoes.filter((o) => o.toUpperCase().includes(q) && o.toUpperCase() !== q) : opcoes).slice(0, 80);
  return (
    <div className="relative">
      <Inp value={value} onChange={(e) => { onChange(e.target.value.toUpperCase()); setAb(true); }} onFocus={() => setAb(true)} onBlur={() => setTimeout(() => setAb(false), 180)} placeholder={placeholder} />
      {ab && l.length > 0 && (
        <div className="absolute z-20 left-0 right-0 mt-1 rounded-lg shadow-lg overflow-auto" style={{ background: "#fff", border: `1px solid ${C.line}`, maxHeight: 200 }}>
          {l.map((o) => <button key={o} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(o); setAb(false); }} className="w-full text-left px-3 py-1.5 text-sm hover:bg-gray-50" style={{ color: C.text }}>{o}</button>)}
        </div>
      )}
    </div>
  );
}
// fornecedor: busca nos cadastrados; parecido com um existente não pode ser cadastrado de novo
export function FornecedorBusca({ forns, valor, onEscolher, onCriado }) {
  const [q, setQ] = useState(""), [ab, setAb] = useState(false), [criando, setCriando] = useState(false);
  const sel = forns.find((f) => f.id === valor);
  const lista = q.trim() ? forns.filter((f) => [f.nome, f.nomeFantasia, f.razaoSocial].filter(Boolean).join(" ").toUpperCase().includes(q.trim().toUpperCase())).slice(0, 12) : forns.slice(0, 12);
  const parecidos = q.trim() ? fornecedoresParecidos(q, forns, nomeF) : [];
  const exato = forns.some((f) => nomeF(f).toUpperCase().trim() === q.trim().toUpperCase());
  const criar = async () => {
    setCriando(true);
    const r = await fetch("/api/fornecedores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: q.trim().toUpperCase() }) });
    const x = await r.json().catch(() => ({})); setCriando(false);
    if (!r.ok || x.error) return alerta(x.error || "Não deu para cadastrar o fornecedor.");
    onCriado(x); onEscolher(x.id); setQ(""); setAb(false);
  };
  return (
    <div className="relative">
      <Inp value={ab ? q : sel ? nomeF(sel) : q} placeholder="buscar fornecedor" onFocus={() => { setAb(true); setQ(""); }} onBlur={() => setTimeout(() => setAb(false), 200)}
        onChange={(e) => { setQ(e.target.value); onEscolher(null); setAb(true); }} style={{ borderColor: valor ? C.green : C.line }} />
      {ab && (
        <div className="absolute z-20 left-0 right-0 mt-1 rounded-lg shadow-lg overflow-auto" style={{ background: "#fff", border: `1px solid ${C.line}`, maxHeight: 200 }}>
          {lista.map((f) => <button key={f.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onEscolher(f.id); setQ(""); setAb(false); }} className="w-full text-left px-3 py-1.5 text-sm hover:bg-gray-50">{nomeF(f)}</button>)}
          {q.trim() && !exato && parecidos.length > 0 && <div className="px-3 py-2 text-[11px] font-semibold" style={{ color: C.red, borderTop: `1px solid ${C.line}` }}>Já existe fornecedor parecido: escolha da lista.</div>}
          {q.trim() && !exato && !parecidos.length && <button type="button" disabled={criando} onMouseDown={(e) => e.preventDefault()} onClick={criar} className="w-full text-left px-3 py-2 text-sm font-semibold" style={{ color: "#001E41", borderTop: `1px solid ${C.line}` }}>{criando ? "Cadastrando…" : `+ Cadastrar "${q.trim().toUpperCase()}"`}</button>}
        </div>
      )}
    </div>
  );
}

// v1174 — impressão direta na Zebra (ZPL pelo Zebra Browser Print): status, resolução e escuridão
const URL_BP = "https://www.zebra.com/us/en/support-downloads/software/printer-software/browser-print.html";
export function ZebraPainel() {
  const [z, setZ] = useState(undefined);   // undefined = procurando · false = não achou · { device }
  const [cfg, setCfg] = useState(() => zebraCfg());
  const procurar = () => { setZ(undefined); acharZebra({ forcar: true }).then(setZ).catch(() => setZ(false)); };
  useEffect(() => { procurar(); }, []);
  const muda = (p) => setCfg(salvarZebraCfg(p));
  return (
    <div className="rounded-lg px-3 py-2 mb-3 text-xs flex items-center gap-x-3 gap-y-1.5 flex-wrap" style={{ background: z ? C.greenSoft : C.panel2, border: `1px solid ${z ? C.green : C.line}` }}>
      {z === undefined ? <span className="flex items-center gap-1" style={{ color: C.sub }}><Loader2 size={12} className="animate-spin" /> Procurando a Zebra…</span>
        : z ? <span style={{ color: C.green }}><b>Impressão direta:</b> {z.device.name}</span>
        : <span style={{ color: C.sub }}>Impressão direta indisponível: instale o <a href={URL_BP} target="_blank" rel="noreferrer" className="underline font-semibold" style={{ color: C.accent }}>Zebra Browser Print</a> no PC da Zebra (sem ele, imprime pelo navegador).</span>}
      <button type="button" onClick={procurar} title="Procurar de novo" style={{ color: C.sub }}><RefreshCw size={12} /></button>
      <span className="ml-auto flex items-center gap-2" style={{ color: C.sub }}>
        <label className="flex items-center gap-1">Resolução
          <select value={cfg.dpi} onChange={(e) => muda({ dpi: Number(e.target.value) })} className="rounded px-1 py-0.5" style={iS}><option value={203}>203 dpi</option><option value={300}>300 dpi</option></select></label>
        <label className="flex items-center gap-1">Escuridão
          <input type="number" min={0} max={30} value={cfg.escuridao} onChange={(e) => muda({ escuridao: Number(e.target.value) })} className="w-12 rounded px-1 py-0.5 text-right" style={iS} /></label>
        <label className="flex items-center gap-1">Velocidade
          <select value={cfg.velocidade} onChange={(e) => muda({ velocidade: Number(e.target.value) })} className="rounded px-1 py-0.5" style={iS}>{[2, 3, 4, 5, 6].map((v) => <option key={v} value={v}>{v} pol/s</option>)}</select></label>
      </span>
    </div>
  );
}
export async function imprimirComAviso(lista, tamanho) {
  const r = await imprimirEtiquetas(lista, { tamanho });
  if (r?.direta) alerta(`${lista.length} etiqueta(s) enviada(s) para a Zebra (${r.impressora}).`);
}

function Gramaturas({ user, tecidos, gram, onSalvo, onClose }) {
  const [g, setG] = useState(() => Object.fromEntries(tecidos.filter((t) => t !== "OUTROS").map((t) => [t, gram[t] != null ? String(gram[t]).replace(".", ",") : ""])));
  const [st, setSt] = useState(false);
  const salvar = async () => {
    setSt(true);
    const r = await fetch("/api/estoque/manual", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "gramaturas", gramaturas: g }) });
    const x = await r.json().catch(() => ({})); setSt(false);
    if (!r.ok || x.error) return alerta(x.error || "Não salvou.");
    onSalvo(x.gramaturas); onClose();
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.35)" }}>
      <div className="w-full rounded-xl p-4" style={{ maxWidth: 420, background: C.panel, boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
        <div className="flex items-center mb-3"><b style={{ color: C.navy }}>Gramatura padrão dos tecidos (g/m²)</b><button className="ml-auto" onClick={onClose}><X size={16} /></button></div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 max-h-[60vh] overflow-auto">
          {Object.keys(g).map((t) => (
            <label key={t} className="flex items-center gap-2 text-xs"><span className="flex-1" style={{ color: C.text }}>{t}</span>
              <input value={g[t]} onChange={(e) => setG((o) => ({ ...o, [t]: e.target.value }))} inputMode="decimal" placeholder="g/m²" className="w-20 px-2 py-1 rounded text-right text-sm" style={iS} /></label>
          ))}
        </div>
        <div className="flex justify-end gap-2 mt-4"><button onClick={onClose} className="px-3 py-1.5 text-sm" style={{ color: C.sub }}>Cancelar</button>
          <button onClick={salvar} disabled={st} className="ce-bt ce-bt-p px-4 py-1.5 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>{st ? "Salvando…" : "Salvar"}</button></div>
      </div>
    </div>
  );
}

export default function EntradaManualEstoque({ user, onClose, inicial = null, substituir = null }) {   // v1199 — substituir: { movId, etiquetaAntiga }
  const [cfg, setCfg] = useState(null);
  const [forns, setForns] = useState([]);
  const [nomes, setNomes] = useState([]);
  const [f, setF] = useState({ tipo: "", tipoTecido: "", nome: "", cor: "", codigo: "", fornecedorId: null, largura: "", construcao: "", pesoKg: "", gramatura: "", quantidade: "", unidade: "", unidadesPacote: "", origem: "",
    nomeLista: "", tamanho: "", tamanhoUnidade: "", tamanhoUnidadeOutro: "", tipoZiper: "", obs: "", ...(inicial || {}) });   // v1172 · v1199 inicial
  const [salvando, setSalvando] = useState(false);
  const [etq, setEtq] = useState(null);   // etiqueta pronta → tela de impressão
  const [tam, setTam] = useState(TAMANHO_PADRAO);
  const [editGram, setEditGram] = useState(false);
  const [serie, setSerie] = useState(0);   // v1198 — volumes lançados em sequência pelo "Clonar"
  // v1198 — clonar: volta ao formulário com tudo preenchido e o peso (ou a quantidade) em branco, para o próximo volume
  const clonar = () => { setF((o) => ({ ...o, pesoKg: "", quantidade: "" })); setEtq(null); setSerie((n) => n + 1);
    setTimeout(() => { try { document.querySelector("[data-peso-volume]")?.focus(); } catch {} }, 80); };
  const s = (k, v) => setF((o) => ({ ...o, [k]: v }));
  useEffect(() => {
    fetch(`/api/estoque/manual?u=${user.id}`).then((r) => r.json()).then(setCfg).catch(() => setCfg({ error: true }));
    fetch("/api/fornecedores").then((r) => r.json()).then((l) => setForns(Array.isArray(l) ? l : [])).catch(() => null);
    fetch("/api/artigos?estoque=1").then((r) => r.json()).then((l) => setNomes(Array.isArray(l) ? l.map((a) => ({ nome: a.artigoInterno || a.nome, cat: a.categoria })) : [])).catch(() => null);
  }, []);
  useEffect(() => {   // v1154 — voltou da guia do cadastro: recarrega os fornecedores
    const h = () => fetch("/api/fornecedores").then((r) => r.json()).then((l) => Array.isArray(l) && setForns(l)).catch(() => null);
    window.addEventListener("focus", h); return () => window.removeEventListener("focus", h);
  }, []);
  const tecido = f.tipo === "TECIDO", malha = f.tipo === "MALHA";
  const gramPadrao = tecido && f.tipoTecido && f.tipoTecido !== "OUTROS" ? cfg?.gramaturas?.[f.tipoTecido] : null;
  const gramUsada = num(f.gramatura) || gramPadrao || null;
  const metros = tecido && num(f.pesoKg) > 0 && gramUsada > 0 && num(f.largura) > 0 ? (num(f.pesoKg) * 1000) / (gramUsada * num(f.largura)) : null;
  const aviam = f.tipo === "AVIAMENTO";
  const listaNomes = malha ? cfg?.nomesMalha : aviam ? cfg?.nomesAviamento : null;   // v1172 — nomes pré-cadastrados
  const ziper = aviam && /^Z[IÍ]PER\b/i.test(f.nome.trim());
  const catNome = malha ? "MALHA" : tecido ? "TECIDO" : f.tipo === "AVIAMENTO" ? "AVIAMENTO" : "OUTROS";
  const sugNomes = useMemo(() => [...new Set(nomes.filter((n) => n.cat === catNome).map((n) => n.nome).filter(Boolean))].slice(0, 300), [nomes, catNome]);

  const faltas = () => {
    const l = [];
    if (!f.tipo) l.push("tipo");
    if (tecido && !f.tipoTecido) l.push("nome do tecido");
    if (listaNomes && !f.nomeLista) l.push("nome");
    if (!f.nome.trim()) l.push("nome do artigo");
    if (ziper && !f.tipoZiper) l.push("zíper fixo ou destacável");
    if (aviam && f.tamanho.trim()) { if (!(num(f.tamanho) > 0)) l.push("tamanho válido"); if (!f.tamanhoUnidade || (f.tamanhoUnidade === "OUTRO" && !f.tamanhoUnidadeOutro.trim())) l.push("unidade do tamanho"); }
    if (!f.cor.trim()) l.push("cor");
    if (!f.fornecedorId) l.push("fornecedor (escolha na lista)");
    if ((malha || tecido) && !(num(f.largura) > 0)) l.push("largura");
    if (malha && !f.construcao) l.push("construção");
    if (tecido) { if (!(num(f.pesoKg) > 0)) l.push("peso"); if (!(gramUsada > 0)) l.push("gramatura"); }
    else { if (!f.unidade) l.push("unidade"); if (!(num(f.quantidade) > 0)) l.push("quantidade"); if (f.unidade === "PCT" && !(num(f.unidadesPacote) > 0)) l.push("unidades no pacote"); }
    if (!f.origem.trim()) l.push("origem");
    return l;
  };
  const concluir = async () => {
    const l = faltas();
    if (l.length) return alerta(`Falta preencher: ${l.join(", ")}.`);
    const qtdTxt = tecido ? `${nBR(metros, 2)} m (${nBR(num(f.pesoKg), 3)} kg × ${nBR(gramUsada, 0)} g/m² × ${nBR(num(f.largura), 2)} m)` : `${f.quantidade} ${f.unidade}${f.unidade === "PCT" ? ` de ${f.unidadesPacote} un` : ""}`;
    if (substituir && !(await confirmar(`Deseja realmente SUBSTITUIR a etiqueta ${substituir.etiquetaAntiga}?\n\nO lançamento antigo vai para a lixeira do estoque e entra este no lugar:\n${f.nome.toUpperCase()} · ${f.cor.toUpperCase()} · ${qtdTxt}`, { titulo: "Substituir etiqueta" }))) return;
    if (!substituir && !serie && !(await confirmar(`Deseja de fato inserir no estoque?\n\n${f.nome.toUpperCase()}${ziper ? ` ${f.tipoZiper}` : ""}${aviam && f.tamanho.trim() ? ` · ${f.tamanho} ${f.tamanhoUnidade === "OUTRO" ? f.tamanhoUnidadeOutro.toUpperCase() : f.tamanhoUnidade}` : ""} · ${f.cor.toUpperCase()}\n${qtdTxt}${f.obs.trim() ? `\nOBS: ${f.obs.toUpperCase()}` : ""}\nOrigem: ${f.origem.toUpperCase()}`, { titulo: "Entrada no estoque" }))) return;
    setSalvando(true);
    const r = await fetch("/api/estoque/manual", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: substituir ? "substituir" : "entrar", movId: substituir?.movId, ...f, gramatura: tecido ? gramUsada : f.gramatura }) });
    const x = await r.json().catch(() => ({})); setSalvando(false);
    if (!r.ok || x.error) return alerta(x.error || "Não foi possível dar a entrada.");
    setEtq(x.etiqueta);
  };

  // v1199 — terminou a substituição: lembra de destruir a etiqueta antiga
  const fechar = async () => { if (substituir && etq) await alerta(`Substituição concluída.\n\nDESTRUA a etiqueta antiga ${substituir.etiquetaAntiga} e cole a nova (${etq.codigo}) no volume.`, { titulo: "Destrua a etiqueta antiga" }); onClose(etq ? true : false); };
  const preview = useMemo(() => (etq ? htmlEtiquetas([etq], { tamanho: tam, autoPrint: false }) : ""), [etq, tam]);
  const [W, H] = TAMANHOS[tam] || TAMANHOS[TAMANHO_PADRAO];
  const escala = 3.2;   // px por mm na prévia

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }}>
      <div className="w-full rounded-xl overflow-hidden flex flex-col anim-modal" style={{ maxWidth: 760, maxHeight: "94vh", background: C.panel, boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          {etq ? <Printer size={18} style={{ color: C.accent }} /> : <PackagePlus size={18} style={{ color: C.accent }} />}
          <b style={{ color: C.navy }}>{etq ? "Etiqueta do volume" : substituir ? `Substituir etiqueta ${substituir.etiquetaAntiga}` : "Entrada manual no estoque"}</b>
          <button className="ml-auto" onClick={fechar} title="Fechar"><X size={18} /></button>
        </div>
        {!cfg ? <div className="p-6 text-sm flex items-center gap-2" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> Carregando…</div>
          : etq ? (
          <div className="p-5 overflow-auto">
            {substituir && <div className="text-sm mb-2 px-3 py-2 rounded-lg" style={{ background: "#FEF0C7", color: "#B54708" }}>Etiqueta {substituir.etiquetaAntiga} substituída por <b>{etq.codigo}</b>. Imprima a nova e <b>destrua a antiga</b>.</div>}
            <div className="text-sm mb-3" style={{ color: C.green }}>✓ Entrada feita no estoque{serie ? ` (volume ${serie + 1} da sequência)` : ""}. Confira a etiqueta e imprima.</div>
            <ZebraPainel />
            <div className="flex items-center gap-2 mb-3 text-sm">
              <span style={{ color: C.sub }}>Tamanho</span>
              <Opcoes ops={Object.keys(TAMANHOS).map((k) => [k, nomeTamanho(k)])} valor={tam} onChange={setTam} />
            </div>
            <div className="flex justify-center p-4 rounded-lg" style={{ background: C.panel2 }}>
              <iframe title="Prévia da etiqueta" srcDoc={preview} style={{ width: W * escala, height: H * escala, border: "1px solid #bbb", background: "#fff", zoom: 1 }}
                onLoad={(e) => { try { const d = e.target.contentDocument; d.body.style.zoom = String(escala / (96 / 25.4)); } catch {} }} />
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={fechar} className="px-3 py-2 text-sm" style={{ color: C.sub }}>Fechar</button>
              {!substituir && <button onClick={clonar} title="Lançar outro volume do mesmo artigo: tudo preenchido, só falta o peso" className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.navy}`, color: C.navy }}><Copy size={15} /> Clonar</button>}
              <button onClick={() => imprimirEtiquetas([etq], { tamanho: tam, navegador: true })} className="px-3 py-2 text-xs" style={{ color: C.sub }}>Imprimir pelo navegador</button>
              <button onClick={() => imprimirComAviso([etq], tam)} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}><Printer size={15} /> Imprimir</button>
            </div>
          </div>
        ) : (
          <div className="p-5 overflow-auto">
            {serie > 0 && <div className="mb-3 px-3 py-2 rounded-lg text-sm" style={{ background: "#EEF3FB", color: C.navy }}>Volume {serie + 1} do mesmo artigo: tudo veio do anterior. Informe o <b>{tecido ? "peso" : "quantidade"}</b> e conclua (sem nova confirmação).</div>}
            <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(2, minmax(0,1fr))" }}>
              <Campo t="Tipo" obrig larg><Opcoes ops={cfg.tipos.map((t) => [t, t])} valor={f.tipo} onChange={(v) => setF((o) => ({ ...o, tipo: v, tipoTecido: v === "TECIDO" ? o.tipoTecido : "", nome: v === "TECIDO" && o.tipoTecido && o.tipoTecido !== "OUTROS" ? o.tipoTecido : o.tipo === "TECIDO" ? "" : o.nome, construcao: v === "MALHA" ? o.construcao : "",
                ...(v !== o.tipo && (["MALHA", "AVIAMENTO"].includes(v) || ["MALHA", "AVIAMENTO"].includes(o.tipo)) ? { nome: "", nomeLista: "", tipoZiper: "" } : {}), ...(v !== "AVIAMENTO" ? { tamanho: "", tamanhoUnidade: "", tamanhoUnidadeOutro: "", tipoZiper: "" } : {}) }))} /></Campo>
              {/* v1158 — tecido: o NOME é um dos tipos cadastrados (substitui o campo nome) */}
              {tecido && <Campo t="Nome" obrig larg>
                <div className="flex items-center gap-2 flex-wrap">
                  <select value={f.tipoTecido} onChange={(e) => { const t = e.target.value; setF((o) => ({ ...o, tipoTecido: t, nome: t && t !== "OUTROS" ? t : "" })); }} className="px-2 rounded-lg text-sm" style={{ ...iS, height: 36, minWidth: 240 }}>
                    <option value="">Escolha…</option>{cfg.tecidos.map((t) => <option key={t} value={t}>{t}{cfg.gramaturas?.[t] ? ` · ${cfg.gramaturas[t]} g/m²` : ""}</option>)}
                  </select>
                  <button type="button" onClick={() => setEditGram(true)} className="flex items-center gap-1 text-xs font-semibold" style={{ color: "#001E41" }}><Settings2 size={13} /> gramaturas padrão</button>
                </div>
              </Campo>}
              {/* v1172 — malha e aviamento: nomes pré-cadastrados (OUTROS = digitar) */}
              {listaNomes && <Campo t="Nome" obrig larg>
                <select value={f.nomeLista} onChange={(e) => { const t = e.target.value; setF((o) => ({ ...o, nomeLista: t, nome: t && t !== "OUTROS" ? t : "", tipoZiper: "" })); }} className="px-2 rounded-lg text-sm" style={{ ...iS, height: 36, minWidth: 260 }}>
                  <option value="">Escolha…</option>{listaNomes.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </Campo>}
              {((!tecido && !listaNomes) || (tecido && f.tipoTecido === "OUTROS") || (listaNomes && f.nomeLista === "OUTROS")) && <Campo t={tecido ? "Nome (outro tecido)" : listaNomes ? "Nome (outro)" : "Nome"} obrig larg>
                <InpSugest value={f.nome} onChange={(v) => s("nome", v)} opcoes={sugNomes} placeholder="só o artigo: fornecedor e cor vão nos campos próprios" />
              </Campo>}
              {ziper && <Campo t="Zíper" obrig larg><Opcoes ops={(cfg.tiposZiper || ["FIXO", "DESTACÁVEL"]).map((t) => [t, t === "FIXO" ? "Fixo" : "Destacável"])} valor={f.tipoZiper} onChange={(v) => s("tipoZiper", v)} /></Campo>}
              {aviam && <Campo t="Tamanho" larg>
                <div className="flex items-center gap-2 flex-wrap">
                  <div style={{ width: 110 }}><Inp value={f.tamanho} onChange={(e) => s("tamanho", e.target.value)} inputMode="decimal" placeholder="ex.: 20" /></div>
                  <Opcoes ops={cfg.unidadesTamanho || [["M", "Metros"], ["CM", "Centímetros"], ["OUTRO", "Outro"]]} valor={f.tamanhoUnidade} onChange={(v) => s("tamanhoUnidade", v)} />
                  {f.tamanhoUnidade === "OUTRO" && <div style={{ width: 120 }}><Inp value={f.tamanhoUnidadeOutro} onChange={(e) => s("tamanhoUnidadeOutro", e.target.value.toUpperCase())} placeholder="unidade" /></div>}
                </div>
              </Campo>}
              <Campo t="Cor" obrig><Inp value={f.cor} onChange={(e) => s("cor", e.target.value.toUpperCase())} /></Campo>
              <Campo t="Código"><Inp value={f.codigo} onChange={(e) => s("codigo", e.target.value.toUpperCase())} /></Campo>
              <Campo t="Fornecedor" obrig larg>
                <div className="flex gap-2">
                  <div className="flex-1 min-w-0"><FornecedorBusca forns={forns} valor={f.fornecedorId} onEscolher={(id) => s("fornecedorId", id)} onCriado={(x) => setForns((l) => [...l, x])} /></div>
                  {/* v1154 — cadastro de fornecedores em outra guia; ao voltar, a lista recarrega */}
                  <button type="button" onClick={() => window.open("/?v=fornecedores", "_blank")} title="Abrir o cadastro de fornecedores em outra guia" className="ce-bt flex items-center gap-1 px-3 rounded-lg text-xs font-semibold shrink-0" style={{ height: 36, border: `1px solid ${C.accent}`, color: C.accent, background: "#fff" }}><ExternalLink size={13} /> Cadastro</button>
                  <button type="button" onClick={() => fetch("/api/fornecedores").then((r) => r.json()).then((l) => setForns(Array.isArray(l) ? l : [])).catch(() => null)} title="Recarregar a lista de fornecedores" className="flex items-center justify-center rounded-lg shrink-0" style={{ width: 36, height: 36, border: `1px solid ${C.line}`, color: C.sub }}><RefreshCw size={14} /></button>
                </div>
              </Campo>
              {(malha || tecido) && <Campo t="Largura (m)" obrig><Inp value={f.largura} onChange={(e) => s("largura", e.target.value)} inputMode="decimal" placeholder="ex.: 1,60" /></Campo>}
              {malha && <Campo t="Construção" obrig><Opcoes ops={[["TUBULAR", "Tubular"], ["RAMADA", "Ramada"]]} valor={f.construcao} onChange={(v) => s("construcao", v)} /></Campo>}
              {malha && <Campo t="Gramatura (g/m²)"><Inp value={f.gramatura} onChange={(e) => s("gramatura", e.target.value)} inputMode="decimal" placeholder="opcional" /></Campo>}
              {tecido ? <>
                <Campo t="Peso (kg)" obrig><Inp data-peso-volume value={f.pesoKg} onChange={(e) => s("pesoKg", e.target.value)} inputMode="decimal" placeholder="peso na balança" /></Campo>
                <Campo t={`Gramatura (g/m²)${gramPadrao ? ` · padrão ${gramPadrao}` : ""}`} obrig={!gramPadrao}><Inp value={f.gramatura} onChange={(e) => s("gramatura", e.target.value)} inputMode="decimal" placeholder={gramPadrao ? String(gramPadrao) : "informe"} /></Campo>
                <div className="rounded-lg px-3 py-2 text-sm self-end" style={{ background: metros ? C.greenSoft : C.panel2, color: metros ? C.green : C.sub, gridColumn: "1 / -1" }}>
                  {metros ? <>Metragem calculada: <b>{nBR(metros, 2)} m</b> <span className="text-xs">= {nBR(num(f.pesoKg), 3)} kg × 1000 ÷ ({nBR(gramUsada, 0)} g/m² × {nBR(num(f.largura), 2)} m)</span></> : "A metragem é calculada pelo peso, largura e gramatura."}
                </div>
              </> : <>
                <Campo t="Quantidade" obrig><Inp data-peso-volume={tecido ? undefined : ""} value={f.quantidade} onChange={(e) => s("quantidade", e.target.value)} inputMode="decimal" /></Campo>
                <Campo t="Unidade de medida" obrig><Opcoes ops={cfg.unidades} valor={f.unidade} onChange={(v) => s("unidade", v)} /></Campo>
                {f.unidade === "PCT" && <Campo t="Unidades dentro do pacote" obrig><Inp value={f.unidadesPacote} onChange={(e) => s("unidadesPacote", e.target.value)} inputMode="numeric" /></Campo>}
              </>}
              <Campo t="OBS" larg><Inp value={f.obs} onChange={(e) => s("obs", e.target.value.toUpperCase())} maxLength={200} placeholder="opcional (sai na etiqueta)" /></Campo>
              <Campo t="Origem" obrig larg>
                <InpSugest value={f.origem} onChange={(v) => s("origem", v)} opcoes={cfg.origens} placeholder="escolha ou escreva" />
              </Campo>
            </div>
            <div className="text-[11px] mt-3" style={{ color: C.sub }}>Cada entrada manual é um volume e gera uma etiqueta.</div>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => onClose(false)} className="px-3 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
              <button onClick={concluir} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.7 : 1 }}>{salvando ? "Inserindo…" : substituir ? "Substituir" : "Concluir"}</button>
            </div>
          </div>
        )}
      </div>
      {editGram && cfg && <Gramaturas user={user} tecidos={cfg.tecidos} gram={cfg.gramaturas || {}} onSalvo={(g) => setCfg((c) => ({ ...c, gramaturas: g }))} onClose={() => setEditGram(false)} />}
    </div>
  );
}

// v1173 — etiquetas de um artigo (botão "Imprimir etiqueta" no card do estoque): reimprime os volumes ou gera um volume só de etiqueta
export function EtiquetasArtigo({ user, artigo, onClose }) {
  const [d, setD] = useState(null);
  const [sel, setSel] = useState([]);
  const [tam, setTam] = useState(TAMANHO_PADRAO);
  const [nova, setNova] = useState({ quantidade: "", origem: "", obs: "" });
  const [abrNova, setAbrNova] = useState(false);
  const [st, setSt] = useState(false);
  const carregar = () => fetch(`/api/estoque/manual?u=${user.id}&artigo=${artigo.id}`).then((r) => r.json()).then((x) => {
    setD(x); if (Array.isArray(x.etiquetas)) setSel(x.etiquetas.length ? [x.etiquetas[0].volumeId] : []);
    if (!x.etiquetas?.length) { setAbrNova(true); setNova((o) => ({ ...o, quantidade: x.saldo > 0 ? String(x.saldo).replace(".", ",") : "" })); }
  }).catch(() => setD({ error: "Não carregou as etiquetas." }));
  useEffect(() => { carregar(); }, [artigo.id]);
  const lista = d?.etiquetas || [];
  const escolhidas = lista.filter((e) => sel.includes(e.volumeId));
  const preview = useMemo(() => (escolhidas[0] ? htmlEtiquetas([escolhidas[0]], { tamanho: tam, autoPrint: false }) : ""), [escolhidas[0]?.volumeId, tam, d]);
  const [W, H] = TAMANHOS[tam] || TAMANHOS[TAMANHO_PADRAO];
  const escala = 3.2;
  const gerar = async () => {
    if (!(num(nova.quantidade) > 0)) return alerta("Informe a quantidade do volume.");
    setSt(true);
    const r = await fetch("/api/estoque/manual", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "etiqueta", artigoId: artigo.id, ...nova }) });
    const x = await r.json().catch(() => ({})); setSt(false);
    if (!r.ok || x.error) return alerta(x.error || "Não gerou a etiqueta.");
    setD((o) => ({ ...o, etiquetas: [x.etiqueta, ...(o?.etiquetas || [])] })); setSel([x.etiqueta.volumeId]); setAbrNova(false); setNova({ quantidade: "", origem: "", obs: "" });
  };
  const tog = (id) => setSel((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden flex flex-col" style={{ maxWidth: 760, maxHeight: "94vh", background: C.panel, boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <Printer size={18} style={{ color: C.accent }} />
          <b style={{ color: C.navy }}>Etiqueta · {artigo.artigoInterno || artigo.nome}{artigo.cor ? ` · ${artigo.cor}` : ""}</b>
          <button className="ml-auto" onClick={onClose} title="Fechar"><X size={18} /></button>
        </div>
        {!d ? <div className="p-6 text-sm flex items-center gap-2" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> Carregando…</div>
          : d.error ? <div className="p-6 text-sm" style={{ color: C.red }}>{d.error}</div> : (
          <div className="p-5 overflow-auto">
            {lista.length > 0 && <>
              <div className="text-xs font-semibold mb-1.5" style={{ color: C.sub }}>Volumes deste artigo ({lista.length}) · marque os que vai imprimir</div>
              <div className="rounded-lg overflow-auto mb-3" style={{ border: `1px solid ${C.line}`, maxHeight: 170 }}>
                {lista.map((e) => (
                  <label key={e.volumeId} className="flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer" style={{ borderBottom: `1px solid ${C.line}`, background: sel.includes(e.volumeId) ? C.accentSoft : "#fff" }}>
                    <input type="checkbox" checked={sel.includes(e.volumeId)} onChange={() => tog(e.volumeId)} />
                    <b className="font-mono text-xs">{e.codigo}</b>
                    <span>{nBR(e.quantidade, 3)} {e.unidade}</span>
                    <span className="text-xs" style={{ color: C.sub }}>{e.origem || ""}{e.entrada ? ` · ${new Date(e.entrada).toLocaleDateString("pt-BR")}` : ""}</span>
                  </label>
                ))}
              </div>
            </>}
            {!lista.length && <div className="text-sm mb-2" style={{ color: C.sub }}>Este artigo ainda não tem volume etiquetado. Gere uma etiqueta (não altera o saldo).</div>}
            {abrNova ? (
              <div className="rounded-lg p-3 mb-3 grid gap-2" style={{ background: C.panel2, gridTemplateColumns: "repeat(3, minmax(0,1fr))" }}>
                <Campo t={`Quantidade do volume (${d.unidade || ""})`} obrig><Inp value={nova.quantidade} onChange={(e) => setNova((o) => ({ ...o, quantidade: e.target.value }))} inputMode="decimal" /></Campo>
                <Campo t="Origem"><Inp value={nova.origem} onChange={(e) => setNova((o) => ({ ...o, origem: e.target.value.toUpperCase() }))} placeholder="ESTOQUE" /></Campo>
                <Campo t="OBS"><Inp value={nova.obs} onChange={(e) => setNova((o) => ({ ...o, obs: e.target.value.toUpperCase() }))} maxLength={200} /></Campo>
                <div className="flex justify-end gap-2" style={{ gridColumn: "1 / -1" }}>
                  {lista.length > 0 && <button onClick={() => setAbrNova(false)} className="px-3 py-1.5 text-sm" style={{ color: C.sub }}>Cancelar</button>}
                  <button onClick={gerar} disabled={st} className="ce-bt ce-bt-p px-4 py-1.5 rounded-lg text-sm font-semibold" style={{ background: C.navy, color: "#fff" }}>{st ? "Gerando…" : "Gerar etiqueta"}</button>
                </div>
              </div>
            ) : <button onClick={() => setAbrNova(true)} className="text-xs font-semibold mb-3" style={{ color: "#001E41" }}>+ Nova etiqueta (outro volume)</button>}
            <ZebraPainel />
            <div className="flex items-center gap-2 mb-3 text-sm">
              <span style={{ color: C.sub }}>Tamanho</span>
              <Opcoes ops={Object.keys(TAMANHOS).map((k) => [k, nomeTamanho(k)])} valor={tam} onChange={setTam} />
            </div>
            {preview && <div className="flex justify-center p-4 rounded-lg" style={{ background: C.panel2 }}>
              <iframe title="Prévia da etiqueta" srcDoc={preview} style={{ width: W * escala, height: H * escala, border: "1px solid #bbb", background: "#fff" }}
                onLoad={(e) => { try { e.target.contentDocument.body.style.zoom = String(escala / (96 / 25.4)); } catch {} }} />
            </div>}
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={onClose} className="px-3 py-2 text-sm" style={{ color: C.sub }}>Fechar</button>
              {escolhidas.length > 0 && <button onClick={() => imprimirEtiquetas(escolhidas, { tamanho: tam, navegador: true })} className="px-3 py-2 text-xs" style={{ color: C.sub }}>Imprimir pelo navegador</button>}
              <button onClick={() => imprimirComAviso(escolhidas, tam)} disabled={!escolhidas.length} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff", opacity: escolhidas.length ? 1 : 0.5 }}>
                <Printer size={15} /> Imprimir{escolhidas.length > 1 ? ` (${escolhidas.length})` : ""}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// v1199 — lixeira do estoque: lançamentos excluídos/substituídos nos últimos 30 dias, com restauração
export function LixeiraEstoque({ user, onClose }) {
  const [itens, setItens] = useState(null);
  const carregar = () => fetch(`/api/estoque/manual?u=${user.id}&lixeira=1`).then((r) => r.json()).then((x) => setItens(x.itens || [])).catch(() => setItens([]));
  useEffect(() => { carregar(); }, []);
  const TIPO = { LANCAMENTO: "Lançamento excluído", ARTIGO: "Artigo inteiro excluído", SUBSTITUICAO: "Etiqueta substituída" };
  const restaurar = async (l) => {
    if (!(await confirmar(`Restaurar "${l.descricao}"?\n\nOs lançamentos voltam para o estoque e o saldo recebe ${Number(l.ajuste).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} de volta.`, { titulo: "Restaurar da lixeira" }))) return;
    const r = await fetch("/api/estoque/manual", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "restaurar", id: l.id }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok || x.error) return alerta(x.error || "Não foi possível restaurar.");
    carregar();
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }}>
      <div className="w-full rounded-xl overflow-hidden flex flex-col" style={{ maxWidth: 860, maxHeight: "90vh", background: C.panel, boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <b style={{ color: C.navy }}>Lixeira do estoque</b><span className="text-xs" style={{ color: C.sub }}>· excluídos nos últimos 30 dias (depois disso somem)</span>
          <button className="ml-auto" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="p-5 overflow-auto text-sm">
          {itens === null ? <div style={{ color: C.sub }}><Loader2 size={14} className="inline animate-spin" /> Carregando…</div> : !itens.length ? <div style={{ color: C.sub }}>A lixeira está vazia.</div> : (
            <table className="w-full">
              <thead><tr className="text-xs" style={{ color: C.sub }}><th className="text-left py-1">Quando / quem</th><th className="text-left">O quê</th><th className="text-left">Etiquetas</th><th className="text-left">Some em</th><th></th></tr></thead>
              <tbody>{itens.map((l) => (
                <tr key={l.id} style={{ borderTop: `1px solid ${C.line}`, verticalAlign: "top" }}>
                  <td className="py-1.5 whitespace-nowrap">{new Date(l.createdAt).toLocaleString("pt-BR").slice(0, 17)}<div className="text-xs" style={{ color: C.sub }}>{l.excluidoPorNome || "—"}</div></td>
                  <td><b>{TIPO[l.tipo] || l.tipo}</b><div className="text-xs" style={{ color: C.sub }}>{l.descricao}</div></td>
                  <td className="text-xs" style={{ maxWidth: 200 }}>{(l.etiquetas || []).join(", ") || "—"}</td>
                  <td className="text-xs whitespace-nowrap">{new Date(l.expiraEm).toLocaleDateString("pt-BR")}</td>
                  <td className="text-right"><button onClick={() => restaurar(l)} className="ce-bt px-2 py-1 rounded-md text-xs font-semibold" style={{ border: `1px solid ${C.navy}`, color: C.navy }}>Restaurar</button></td>
                </tr>))}</tbody>
            </table>)}
        </div>
      </div>
    </div>
  );
}
