"use client";
// v158 — ADM › Movimento fiscal (NFs de entrada/saída → contas a pagar/receber) e Demandas ADM; Logística › Rota
import { podeImportar } from "@/lib/acesso";
import React, { useState, useEffect, useMemo, useRef } from "react";
import { CasarNotaModal } from "./casamentoNf";   // v555
import { unzipSync } from "fflate";
import {
  Upload, Loader2, Search, Trash2, FileCode2, FileText, AlertTriangle, CheckCircle2, X, Plus, ArrowDownLeft, ArrowUpRight,
  Link2, Circle, CirclePlay, ChevronDown, List, Columns3, Pencil, CalendarDays, Flag, Route as IcoRota, Truck, Ban, FilePen,
} from "lucide-react";
import { Soltar, Rateio, ModalContas as Modal, ValorContas as Valor, CoresContas as C } from "./contas";
import { BotoesCritica } from "./nfRegistro";   // v365
import { alerta, confirmar, perguntar, escolher } from "./dialogo";   // v424 — popups do sistema
import ParametrizarNf, { VolumesNf } from "./parametrizarNf";
import { FaturamentoDisponivel, pedidosFaturaveis, valorDisponivel, useSyncFaturamento } from "./producaoGestao";   // v1371
import NfePedidoModal from "./nfePedido";
import NfDevolucaoModal from "./nfDevolucao";   // v1631 — NF de devolução (compra ao fornecedor · entrada de devolução de venda)
import { abrirPdf } from "./docLinks";   // v1391 — PDF compartilhável no celular   // v1381 — NF da NORT ao cliente (faturamento tardio)   // v619 — NF de compra → artigo interno → estoque

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moeda = (v) => "R$ " + brl(v);
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const iniMes = () => hojeISO().slice(0, 8) + "01";
const fimMes = () => { const d = new Date(); return `${hojeISO().slice(0, 8)}${String(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()).padStart(2, "0")}`; };
const fmtDoc = (d) => { const s = String(d || "").replace(/\D/g, ""); if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5"); if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4"); return s; };
const api = async (url, method = "GET", body) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Erro");
  return d;
};
const u8b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const inp = "w-full rounded px-2 py-1.5 text-sm outline-none";
const inpS = { border: `1px solid ${C.line}`, color: C.text, background: "#fff" };
const BtnP = ({ onClick, children, disabled }) => (
  <button onClick={onClick} disabled={disabled} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent, opacity: disabled ? 0.5 : 1 }}>{children}</button>
);
const Campo = ({ t, children }) => (
  <label className="block"><div className="text-[11px] font-semibold mb-1" style={{ color: C.sub }}>{t}</div>{children}</label>
);
const Chip = ({ on, onClick, children }) => (
  <button onClick={onClick} className="px-3 py-1 rounded-full text-xs font-semibold" style={{ background: on ? C.navy : C.panel2, color: on ? "#fff" : C.sub }}>{children}</button>
);
const FORMAS_PGTO = { PIX: "PIX", BOLETO: "Boleto", DEBITO_AUTOMATICO: "Débito automático", TED: "TED/DOC", CARTAO: "Cartão", DINHEIRO: "Dinheiro", CHEQUE: "Cheque" };
const TIPO = {
  ENTRADA: { t: "ENTRADA", s: "A PAGAR", c: C.blue, bg: C.blueSoft, I: ArrowDownLeft },   // v1693 — entrada azul (vermelho só para problema)
  SAIDA: { t: "SAÍDA", s: "A RECEBER", c: C.green, bg: C.greenSoft, I: ArrowUpRight },
};
// v801 — subtipo da NF pela natureza da operação (cards do Movimento fiscal)
const semAc = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export function subtipoNf(n) {
  const t = semAc(n.natureza), ent = n.tipo === "ENTRADA";
  if (n.modelo === "CT-e") return "Frete (CT-e)";
  if (/RETORNO/.test(t)) return ent ? "Retorno de remessa" : "Retorno";
  if (/DEVOLU/.test(t)) return "Devolução";
  if (/INDUSTRIALIZ/.test(t)) return "Industrialização";
  if (/REMESSA|CONSIGNA|COMODATO|CONSERTO|DEMONSTRA/.test(t)) return "Remessa";
  if (/BONIFICA|BRINDE|AMOSTRA/.test(t)) return "Bonificação / amostra";
  if (/TRANSFER/.test(t)) return "Transferência";
  if (n.modelo === "NFS-e" || /SERVI|PRESTA/.test(t)) return "Serviço";
  if (/VENDA|COMPRA/.test(t)) return ent ? "Compra" : "Venda";
  if (n.km && !ent) return "Venda";
  return "Outras";
}
const GRUPOS_NF = {
  ent: (n) => n.tipo === "ENTRADA",
  sai: (n) => n.tipo === "SAIDA",
  contas: (n) => n.acao !== "REGISTRADA" && !n.km && (n.parcelas || []).some((p) => p.situacao === "CRIADA"),
  reg: (n) => n.acao === "REGISTRADA",
};
const subContas = (n) => (n.tipo === "ENTRADA" ? "A pagar" : "A receber");

const ST_PARC = { ABERTO: [C.blue, C.blueSoft, "aberto"], PAGO: [C.green, C.greenSoft, "baixado"], CANCELADO: [C.sub, C.panel2, "cancelado"], EXCLUIDA: [C.sub, C.panel2, "excluída"] };

// arquivos soltos (.xml / .pdf) ou compactados (.zip) → [{ nome, xml } | { nome, b64 }]
async function lerArquivos(files) {
  const out = [];
  for (const f of [...files]) {
    if (/\.zip$/i.test(f.name)) {
      const ent = unzipSync(new Uint8Array(await f.arrayBuffer()));
      for (const [nome, u8] of Object.entries(ent)) {
        const n = nome.split("/").pop();
        if (/\.xml$/i.test(n)) out.push({ nome: n, xml: new TextDecoder("utf-8").decode(u8) });
        else if (/\.pdf$/i.test(n)) out.push({ nome: n, b64: u8b64(u8) });
      }
    } else if (/\.xml$/i.test(f.name)) out.push({ nome: f.name, xml: await f.text() });
    else if (/\.pdf$/i.test(f.name)) out.push({ nome: f.name, b64: u8b64(new Uint8Array(await f.arrayBuffer())) });
  }
  return out;
}

// v159 — parcelas: ao mudar o valor de uma, o que falta para o total da nota é dividido igualmente entre as
// parcelas novas que ainda não foram digitadas à mão (centavos de arredondamento vão para a última).
// Parcelas ligadas/já lançadas contam como valor fixo. Sem nenhuma livre, a última parcela nova absorve a diferença.
export function redistribuir(parcelas, total, idx, valor) {
  const r2 = (x) => Math.round(Number(x || 0) * 100) / 100;
  const l = parcelas.map((p, k) => (k === idx ? { ...p, valor: r2(valor), editada: true } : { ...p }));
  const novas = l.map((p, k) => k).filter((k) => l[k].situacao === "NOVA");
  let livres = novas.filter((k) => k !== idx && !l[k].editada);
  if (!livres.length) { const ult = [...novas].reverse().find((k) => k !== idx); livres = ult != null ? [ult] : []; }
  if (!livres.length) return l;
  const fixo = l.reduce((s, p, k) => s + (livres.includes(k) ? 0 : Number(p.valor || 0)), 0);
  const resto = Math.max(0, Math.round((r2(total) - fixo) * 100));
  const base = Math.floor(resto / livres.length);
  livres.forEach((k, j) => { l[k].valor = (base + (j === livres.length - 1 ? resto - base * livres.length : 0)) / 100; });
  return l;
}
const totalParcelas = (n) => n.totalParcelas ?? (Math.round(n.parcelas.reduce((s, p) => s + Number(p.valor || 0), 0) * 100) / 100 || Number(n.valor || 0));

/* =================================================================== */
/* MOVIMENTO FISCAL                                                     */
/* =================================================================== */
export default function MovimentoFiscal({ user, componentes = {}, veVal = false }) {
  // v1371 — card Faturamento disponível: pedidos a faturar ou com FPD, com as ações da Operação (sincronizado com ela)
  const [fatD, setFatD] = useState(null);
  const [fatErro, setFatErro] = useState("");
  const lerFat = () => fetch("/api/producao/gestao", { cache: "no-store" }).then(async (r) => { const x = await r.json(); if (!r.ok) throw new Error(x.error || "erro"); setFatD(x); setFatErro(""); }).catch((e) => setFatErro(e.message));
  useEffect(() => { lerFat(); }, []);
  useSyncFaturamento(lerFat, 30000);
  const fatL = useMemo(() => pedidosFaturaveis(fatD), [fatD]);
  // v1381 — NORT: pedidos com a NF da Meridian para a NORT emitida e ainda sem a NF da NORT ao cliente final
  const [nortFat, setNortFat] = useState(null);
  const [nfNort, setNfNort] = useState(null);
  const lerNortFat = () => fetch(`/api/tributario?u=${user.id}&acao=nortFaturaveis`, { cache: "no-store" }).then((r) => r.json()).then((x) => setNortFat(x.pedidos ? x : { pedidos: [], erro: x.error })).catch((e) => setNortFat({ pedidos: [], erro: e.message }));
  useEffect(() => { lerNortFat(); }, []);
  useSyncFaturamento(lerNortFat, 60000);
  const [de, setDe] = useState(iniMes());
  const [ate, setAte] = useState(fimMes());
  const [grupo, setGrupo] = useState("");   // v801 — card clicado: ent | sai | contas | reg
  const [sub, setSub] = useState("");       // v801 — subtipo escolhido na setinha do card
  const [menuSub, setMenuSub] = useState("");
  const [busca, setBusca] = useState("");
  const [lista0, setLista] = useState(null);
  // v1370 — seletor de empresa (como no Financeiro): notas da Meridian ou da NORT
  const [empFis, setEmpFis0] = useState("MERIDIAN");
  useEffect(() => { try { const e = localStorage.getItem("fis.empresa"); if (e === "NORT" || e === "MERIDIAN") setEmpFis0(e); } catch {} }, []);
  const setEmpFis = (e) => { setEmpFis0(e); setSelNf([]); setGrupo((g) => (g === "fat" || g === "fatn" ? "" : g)); try { localStorage.setItem("fis.empresa", e); } catch {} };
  const lista = useMemo(() => (lista0 == null ? null : lista0.filter((n) => (n.empresa || "MERIDIAN") === empFis)), [lista0, empFis]);
  const [erro, setErro] = useState("");
  const [importar, setImportar] = useState(null);   // null | [] (abre vazio) | arquivos soltos
  const [paramId, setParamId] = useState(null);   // v619
  const [volId, setVolId] = useState(null);   // v620
  const [devId, setDevId] = useState(null);   // v1631
  const [soEtq, setSoEtq] = useState(false);   // v624 — só NFs com etiquetas não emitidas
  // v876 — dispensar as etiquetas de volume de uma NF (ou desfazer)
  const dispensarEtq = async (n, desfazer = false) => {
    let motivo = "";
    if (desfazer) { if (!(await confirmar(`Voltar a pedir as etiquetas de volume da NF ${n.numero}?`))) return; }
    else { motivo = await perguntar(`Dispensar as etiquetas de volume da NF ${n.numero} (${n.parceiro})?\nA crítica "etiquetas não emitidas" sai desta nota.\n\nMotivo (opcional):`, "Material não precisa de etiqueta"); if (motivo === null) return; }
    try { await api("/api/fiscal", "POST", { usuarioId: user.id, acao: "dispensarEtiquetas", id: n.id, motivo, desfazer }); carregar(); } catch (e) { alerta(e.message); }
  };
  const [casarNota, setCasarNota] = useState(null);   // v555 — id da NF de saída para casar com pedido
  // v1264 — cancelar NF-e / NFS-e e carta de correção (NF-e) emitidas pelo ERP, direto do movimento fiscal
  const postTrib = (corpo) => fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
  const [eventoSt, setEventoSt] = useState("");
  const ultChave = useRef("");
  const copiarChave = async (k, quieto = false) => {   // v1442 — #119: copiar a chave da NF
    let ok = false;
    try { await navigator.clipboard.writeText(k); ok = true; } catch { try { const t = document.createElement("textarea"); t.value = k; document.body.appendChild(t); t.select(); ok = document.execCommand("copy"); t.remove(); } catch {} }
    if (!quieto) alerta(ok ? `Chave copiada:\n${k}` : `Não consegui copiar. Chave:\n${k}`);
  };
  const fimEv = (r, oque) => {
    setEventoSt("");
    if (r.error) return alerta(r.error);
    if (!r.ok && oque === "Cancelamento" && (String(r.evento?.cStat) === "501" || /prazo de cancelamento/i.test(String(r.evento?.xMotivo || r.erro || "")))) {   // v1442 — #119: fora das 24 h a SEFAZ-MG não cancela pelo webservice
      if (ultChave.current) copiarChave(ultChave.current, true);
      return alerta(`A SEFAZ recusou: passou o prazo de 24 h do cancelamento.\n\nEm MG o cancelamento fora do prazo (extemporâneo) é pedido no SIARE (Fale Conosco › NF-e › cancelamento extemporâneo), com multa. A chave da nota já foi copiada para colar lá.\n\nDepois de deferido, importe o XML do cancelamento no movimento fiscal.`);
    }
    if (!r.ok) return alerta(`${oque} recusado: ${r.erro || [r.evento?.cStat, r.evento?.xMotivo].filter(Boolean).join(" · ") || "sem detalhe"}`);
    const d = r.desfeito;
    alerta(`${oque} registrado${r.evento?.protocolo ? ` (protocolo ${r.evento.protocolo})` : ""}.${d ? `\n\n${[...(d.feito || []), ...(d.avisos || []).map((a) => `⚠ ${a}`)].join("\n")}` : ""}`);
    carregar();
  };
  const cancelarNota = async (n) => {
    ultChave.current = n.chave || "";
    const nfse = n.erp.tipo === "NFS-e";
    let cMotivo = 1;
    if (nfse) { const m = await escolher(`Motivo do cancelamento da NFS-e ${n.numero}:`, [{ valor: "1", texto: "Erro na emissão" }, { valor: "2", texto: "Serviço não prestado" }, { valor: "9", texto: "Outros" }]); if (!m) return; cMotivo = Number(m); }
    const j = await perguntar(`Cancelar a ${n.erp.tipo} ${n.numero} (${n.parceiro}, ${brl(n.valor)})?\n\nO cancelamento é definitivo: as contas a receber da nota são canceladas e o pedido volta para "a faturar".\n\nJustificativa (mínimo 15 caracteres):`, "");
    if (j == null || j === false) return;
    setEventoSt(`Enviando o cancelamento da ${n.erp.tipo} ${n.numero}…`);
    fimEv(await postTrib(nfse ? { acao: "cancelarNfse", id: n.erp.id, cMotivo, justificativa: j } : { acao: "cancelarNfe", id: n.erp.id, justificativa: j }), "Cancelamento");
  };
  // v1269 — seleção de notas: total selecionado e cancelamento em lote das emitidas pelo ERP
  const [selNf, setSelNf] = useState([]);
  const cancelarVarias = async () => {
    const ns = (lista || []).filter((n) => selNf.includes(n.id) && n.erp?.status === "AUTORIZADA" && n.erp.ambiente === "PRODUCAO");
    if (!ns.length) return alerta("Nenhuma das notas selecionadas foi emitida pelo ERP e está autorizada (NF do KM se cancela no KM).");
    let cMotivo = 1;
    if (ns.some((n) => n.erp.tipo === "NFS-e")) { const m = await escolher("Motivo do cancelamento das NFS-e:", [{ valor: "1", texto: "Erro na emissão" }, { valor: "2", texto: "Serviço não prestado" }, { valor: "9", texto: "Outros" }]); if (!m) return; cMotivo = Number(m); }
    const tot = ns.reduce((a, n) => a + Number(n.valor || 0), 0);
    const j = await perguntar(`Cancelar ${ns.length} nota(s) — ${moeda(tot)}?\n\n${ns.slice(0, 15).map((n) => `${n.erp.tipo} ${n.numero} · ${n.parceiro} · ${moeda(n.valor)}`).join("\n")}${ns.length > 15 ? `\n… e mais ${ns.length - 15}` : ""}\n\nO cancelamento é definitivo: as contas a receber são canceladas e os pedidos voltam para "a faturar".\n\nJustificativa (mínimo 15 caracteres):`, "");
    if (j == null || j === false) return;
    const res = [];
    for (const n of ns) {
      setEventoSt(`Cancelando ${n.erp.tipo} ${n.numero}… (${res.length + 1}/${ns.length})`);
      const r = await postTrib(n.erp.tipo === "NFS-e" ? { acao: "cancelarNfse", id: n.erp.id, cMotivo, justificativa: j } : { acao: "cancelarNfe", id: n.erp.id, justificativa: j });
      res.push(r.error ? `✗ ${n.erp.tipo} ${n.numero}: ${r.error}` : !r.ok ? `✗ ${n.erp.tipo} ${n.numero}: ${r.erro || r.evento?.xMotivo || "recusado"}` : `✓ ${n.erp.tipo} ${n.numero} cancelada${(r.desfeito?.avisos || []).length ? ` (⚠ ${r.desfeito.avisos.join("; ")})` : ""}`);
    }
    setEventoSt(""); setSelNf([]); carregar();
    alerta(res.join("\n"));
  };
  const cceNota = async (n) => {
    // v1368 — já tem CC-e: escolher entre ver/imprimir uma delas ou registrar uma nova (a nova parte do texto da última)
    const ex = await fetch(`/api/tributario?u=${user.id}&acao=ccesDaNota&id=${n.erp.id}`).then((r) => r.json()).catch(() => ({ cces: [] }));
    const l = ex.cces || [];
    if (l.length) {
      const op = await escolher(`NF-e ${n.numero}: ${l.length} carta(s) de correção registrada(s).`, [{ valor: "NOVA", texto: "Registrar nova carta de correção (substitui as anteriores)" },
        ...l.map((c) => ({ valor: String(c.id), texto: `Ver / imprimir a CC-e nº ${c.nSeq} · ${new Date(c.createdAt).toLocaleDateString("pt-BR")}${c.criadoPorNome ? ` · ${c.criadoPorNome}` : ""}` }))]);
      if (op == null) return;
      if (op !== "NOVA") return window.open(`/api/tributario?u=${user.id}&acao=cceImprimir&id=${op}`, "_blank");
    }
    const t = await perguntar(`Carta de correção da NF-e ${n.numero}.\n\nNão pode corrigir valores, impostos, quantidades, remetente/destinatário nem data. A nova CC-e substitui as anteriores, então escreva a correção completa (mínimo 15 caracteres):`, l[0]?.texto || "", { multilinha: true, titulo: "Carta de correção" });
    if (t == null || t === false) return;
    setEventoSt(`Enviando a carta de correção da NF-e ${n.numero}…`);
    const r = await postTrib({ acao: "cceNfe", id: n.erp.id, correcao: t });
    if (r.ok && r.evento?.id) { setEventoSt(""); carregar(); if (await confirmar(`Carta de correção registrada${r.evento.protocolo ? ` (protocolo ${r.evento.protocolo})` : ""}.\n\nDeseja imprimir a carta de correção?`)) window.open(`/api/tributario?u=${user.id}&acao=cceImprimir&id=${r.evento.id}`, "_blank"); return; }   // v1368
    fimEv(r, "Carta de correção");
  };
  const [msg, setMsg] = useState("");

  const carregar = async () => {
    setErro("");
    try { setLista(await api(`/api/fiscal?u=${user.id}&de=${de}&ate=${ate}&busca=${encodeURIComponent(busca)}`)); }
    catch (e) { setErro(e.message); setLista([]); }
  };
  useEffect(() => { const t = setTimeout(carregar, 250); return () => clearTimeout(t); }, [de, ate, busca]);
  useSyncFaturamento(carregar, 60000);   // v1376 — gravou algo (aqui, na Operação, no Financeiro ou em outra aba): relê as notas

  const tot = useMemo(() => {
    const l = (lista || []).filter((n) => !n.km);   // v408 — NF do KM sem arquivo não entra nos totais
    const s = (f) => l.filter(f).reduce((a, n) => a + n.valor, 0);
    const cont = (t) => l.filter((n) => n.tipo === t).flatMap((n) => n.parcelas).filter((p) => p.situacao === "CRIADA").length;
    return {
      ent: l.filter((n) => n.tipo === "ENTRADA").length, entV: s((n) => n.tipo === "ENTRADA"),
      sai: l.filter((n) => n.tipo === "SAIDA").length, saiV: s((n) => n.tipo === "SAIDA"),
      reg: l.filter((n) => n.acao === "REGISTRADA").length, contab: l.filter((n) => n.critica).length, pagar: cont("ENTRADA"), receber: cont("SAIDA"),
      km: (lista || []).filter((n) => n.km).length,
    };
  }, [lista]);

  // v801 — filtro pelos cards (com subtipo na setinha)
  const subDe = (k, n) => (k === "contas" ? subContas(n) : subtipoNf(n));
  const subsDe = (k) => {
    if (!GRUPOS_NF[k]) return [];   // v1371 — card Faturamento disponível
    const m = new Map();
    for (const n of (lista || []).filter((x) => !x.km).filter(GRUPOS_NF[k])) { const x = subDe(k, n); m.set(x, (m.get(x) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const visiveis = useMemo(() => (grupo === "fat" || grupo === "fatn" ? [] : (lista || []).filter((n) => !grupo || (GRUPOS_NF[grupo](n) && (!sub || subDe(grupo, n) === sub)))), [lista, grupo, sub]);

  const excluir = async (n) => {
    if (n.erp?.status === "AUTORIZADA") return alerta(`A ${n.erp.tipo} ${n.numero} foi emitida pelo ERP e está autorizada: cancele a nota antes de excluir o registro.`);
    if (!(await confirmar(`Excluir o registro da NF ${n.numero} (${n.parceiro})?\n\nAs contas criadas por esta importação vão para a lixeira do contas a pagar/receber.`))) return;
    const del = () => fetch(`/api/fiscal/${n.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id }) }).then(async (r) => ({ ok: r.ok, x: await r.json().catch(() => ({})) }));
    let { ok, x } = await del();
    // v1666 — conta já baixada: pergunta e estorna a baixa aqui mesmo, depois exclui
    if (!ok && x.baixadas?.length) {
      const lista = x.baixadas.map((t) => `• ${t.parceiro || "—"} · R$ ${brl(t.valor)} · ${t.tipo === "RECEBER" ? "recebida" : "paga"} em ${dBR(t.dataPagamento)}`).join("\n");
      if (!(await confirmar(`Esta nota tem ${x.baixadas.length} conta(s) já baixada(s):\n\n${lista}\n\nEstornar a(s) baixa(s) agora e excluir a nota? A conta volta para em aberto e vai para a lixeira com a nota.`))) return;
      for (const t of x.baixadas) { try { await api(`/api/fin/titulos/${t.id}`, "PATCH", { usuarioId: user.id, acao: "estornar" }); } catch (e) { return alerta(`Não consegui estornar a baixa de ${t.parceiro || "—"}: ${e.message}`); } }
      ({ ok, x } = await del());
    }
    if (!ok) return alerta(x.error || "Erro");
    setMsg(`NF ${n.numero} excluída${x.contas ? ` · ${x.contas} conta(s) na lixeira` : ""}${x.estoqueArtigos ? ` · entrada no estoque estornada (${x.estoqueArtigos} artigo(s))` : ""}.`); carregar();
  };
  const vistarKm = async (n) => {   // v408
    if (!(await confirmar(`Vistar a NF ${n.numero} (${n.parceiro}) do KM?\n\nA crítica sai sem os arquivos no sistema.`))) return;
    try { await api("/api/fiscal", "POST", { usuarioId: user.id, acao: "vistarKm", id: n.kmId }); setMsg(`NF ${n.numero} do KM vistada.`); carregar(); }
    catch (e) { alerta(e.message); }
  };
  // v1751 — histórico do KM: o arquivo (.json.gz) é aberto aqui e enviado em lotes; só guarda XML/PDF para consulta
  const [hist, setHist] = useState("");
  const importarHist = async (arq) => {
    if (!arq) return;
    let novas = 0, rep = 0; const erros = [];
    try {
      setErro(""); setHist("Lendo o arquivo…");
      const notas = JSON.parse(await new Response(/\.gz$/i.test(arq.name) ? arq.stream().pipeThrough(new DecompressionStream("gzip")) : arq).text());
      if (!Array.isArray(notas) || !notas.length) throw new Error("o arquivo não tem notas.");
      for (let i = 0; i < notas.length; i += 25) {
        setHist(`Guardando ${Math.min(i + 25, notas.length)} de ${notas.length}…`);
        const x = await api("/api/fiscal/historico", "POST", { usuarioId: user.id, notas: notas.slice(i, i + 25).map(({ xml, canceladaEm, motivo, eventos }) => ({ xml, canceladaEm, motivo, eventos })) });
        novas += x.novas; rep += x.repetidas; erros.push(...x.erros);
      }
      setMsg(`Histórico do KM: ${novas} nota(s) guardada(s)${rep ? ` · ${rep} já estava(m)` : ""}${erros.length ? ` · ${erros.length} com erro: ${erros.slice(0, 5).join("; ")}` : ""}. Só consulta: nenhuma conta foi criada.`);
      setDe("2025-01-01"); carregar();
    } catch (e) { setErro(`Histórico do KM: ${e.message}${novas ? ` (${novas} já guardada(s); pode enviar o arquivo de novo)` : ""}`); }
    setHist("");
  };
  const atalho = (k) => {
    const h = hojeISO();
    if (k === "mes") { setDe(iniMes()); setAte(fimMes()); }
    if (k === "ant") { const d = new Date(); const a = new Date(d.getFullYear(), d.getMonth() - 1, 1); const ini = `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, "0")}-01`; setDe(ini); setAte(`${ini.slice(0, 8)}${String(new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate()).padStart(2, "0")}`); }
    if (k === "ano") { setDe(`${h.slice(0, 4)}-01-01`); setAte(`${h.slice(0, 4)}-12-31`); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex-1 min-w-[260px]">
          <div className="flex items-center gap-3">
            <div className="text-lg font-bold" style={{ color: C.navy }}>Movimento fiscal</div>
            <div className="inline-flex rounded-md p-0.5" style={{ background: "#F1F3F6", border: `1px solid ${C.line}` }}>
              {[["MERIDIAN", "Meridian"], ["NORT", "NORT"]].map(([k, t]) => (
                <button key={k} onClick={() => setEmpFis(k)} className="px-2.5 py-0.5 text-xs rounded"
                  style={empFis === k ? { background: "#fff", color: "#001E41", fontWeight: 600, boxShadow: "0 1px 2px rgba(0,30,65,.12)" } : { background: "transparent", color: C.sub }}>{t}</button>
              ))}
            </div>
          </div>
          <div className="text-xs" style={{ color: C.sub }}>NFs de entrada viram contas a pagar · NFs de saída viram contas a receber · CT-e vira conta a pagar do frete e vai para a Análise da logística (XML e/ou PDF)</div>
        </div>
        {podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento") && <Soltar onArquivos={(f) => setImportar([...f])} dica="Solte aqui" className="rounded-xl">
          <BtnP onClick={() => setImportar([])}><Upload size={15} /> Importar NFs</BtnP>
        </Soltar>}
        {user.isMaster && <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer" style={{ border: `1px solid ${C.line}`, color: C.sub, background: "#fff" }} title="Guarda as notas do KM só para consulta: não cria contas nem altera nada">
          {hist ? <><Loader2 size={14} className="animate-spin" /> {hist}</> : <><Upload size={14} /> Histórico do KM</>}
          <input type="file" accept=".gz,.json" className="hidden" disabled={!!hist} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; importarHist(f); }} /></label>}
      </div>

      {empFis === "MERIDIAN" && podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento") && <NfsContraMeridian user={user} onImportar={(arqs) => setImportar(arqs)} />}   {/* v1446 — #118 */}
      <Soltar onArquivos={(f) => { if (podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento")) setImportar([...f]); }} dica="Solte os XMLs/PDFs para importar">
        <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
          {[
            empFis === "NORT" && ["fatn", "Faturamento disponível", nortFat ? nortFat.pedidos.length : "…", nortFat ? `${moeda(nortFat.pedidos.reduce((a, p) => a + (p.valor || 0), 0))} · NF da NORT ao cliente` : "lendo os pedidos…", C.accent],
            empFis === "MERIDIAN" && ["fat", "Faturamento disponível", fatD ? fatL.length : "…", fatD ? `${moeda(fatL.reduce((a, p) => a + valorDisponivel(p), 0))} · ${fatL.filter((p) => p.faturar !== "A_FATURAR").length} com FPD` : "lendo os pedidos…", C.accent],
            ["ent", "NFs de entrada", tot.ent, moeda(tot.entV), C.blue],
            ["sai", "NFs de saída", tot.sai, moeda(tot.saiV), C.green],
            ["contas", "Contas geradas", tot.pagar + tot.receber, `${tot.pagar} a pagar · ${tot.receber} a receber`, C.navy],
            ["reg", "Só registradas", tot.reg, "remessa, retorno, devolução…", C.sub],
          ].filter(Boolean).map(([k, t, v, s, c]) => {
            const on = grupo === k, subs = subsDe(k);
            return (
              <div key={k} onClick={() => { setMenuSub(""); if (on && !sub) setGrupo(""); else { setGrupo(k); setSub(""); } }} title={on ? "Clique para ver todas" : "Clique para ver só estas"}
                className="relative rounded-xl p-4 cursor-pointer select-none" style={{ background: C.panel, border: `${on ? 2 : 1}px solid ${on ? c : C.line}`, margin: on ? 0 : 1 }}>
                <div className="flex items-start gap-2">
                  <div className="text-[11px] font-semibold uppercase flex-1" style={{ color: C.sub }}>{t}</div>
                  {subs.length > 0 && <button onClick={(e) => { e.stopPropagation(); setMenuSub(menuSub === k ? "" : k); }} title="Escolher um tipo"
                    className="flex items-center gap-1 -mt-1 -mr-1 px-1.5 py-0.5 rounded text-[11px] font-semibold" style={{ background: on && sub ? c : C.panel2, color: on && sub ? "#fff" : C.sub }}>
                    {on && sub ? sub : null}<ChevronDown size={14} /></button>}
                </div>
                <div className="text-2xl font-bold" style={{ color: c }}>{on && sub ? `${(lista || []).filter((n) => !n.km && GRUPOS_NF[k](n) && subDe(k, n) === sub).length}` : v}</div>
                <div className="text-xs" style={{ color: C.sub }}>{on && sub ? `de ${v} · ${sub.toLowerCase()}` : s}</div>
                {menuSub === k && <>
                  <div className="fixed inset-0 z-20" onClick={(e) => { e.stopPropagation(); setMenuSub(""); }} />
                  <div className="absolute right-2 top-9 z-30 rounded-lg py-1 shadow-lg min-w-[200px]" style={{ background: "#fff", border: `1px solid ${C.line}` }} onClick={(e) => e.stopPropagation()}>
                    {[["", `Todas (${v})`], ...subs.map(([x, q]) => [x, `${x} (${q})`])].map(([x, rot]) => (
                      <button key={x || "_"} onClick={() => { setGrupo(k); setSub(x); setMenuSub(""); }} className="block w-full text-left px-3 py-1.5 text-xs hover:bg-gray-50"
                        style={{ color: on && sub === x ? c : C.text, fontWeight: on && sub === x ? 700 : 500 }}>{rot}</button>
                    ))}
                  </div>
                </>}
              </div>
            );
          })}
        </div>
      </Soltar>

      {grupo === "fat" && <div className="rounded-xl" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center gap-2 px-4 pt-3">
          <div className="text-sm font-bold flex-1" style={{ color: C.navy }}>Faturamento disponível</div>
          <button onClick={() => { setGrupo(""); setSub(""); }} className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold" style={{ background: C.navy, color: "#fff" }}>Voltar às notas <X size={12} /></button>
        </div>
        <FaturamentoDisponivel user={user} d={fatD} erro={fatErro} recarregar={() => { lerFat(); carregar(); }} componentes={componentes} veVal={veVal} />
      </div>}
      {grupo === "fatn" && <div className="rounded-xl" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="flex-1"><div className="text-sm font-bold" style={{ color: C.navy }}>Faturamento disponível · NORT</div>
            <div className="text-xs" style={{ color: C.sub }}>Pedidos da NORT para cliente com a NF da Meridian para a NORT já emitida · falta a NF da NORT para o cliente final{nortFat?.ambiente === "HOMOLOGACAO" ? " · NORT em HOMOLOGAÇÃO (Dados › Tributário)" : ""}</div></div>
          <button onClick={() => { setGrupo(""); setSub(""); }} className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold" style={{ background: C.navy, color: "#fff" }}>Voltar às notas <X size={12} /></button>
        </div>
        {nortFat?.erro && <div className="mx-4 mt-3 text-xs" style={{ color: C.red }}>{nortFat.erro}</div>}
        <div className="overflow-x-auto"><table className="w-full text-xs">
          <thead><tr style={{ color: C.sub }}>{["Pedido", "Cliente final", "NF Meridian → NORT", "Peças", "Valor (pedido)", "NF NORT → cliente", ""].map((h, i) => <th key={i} className={`px-3 py-2 font-semibold ${i >= 3 && i <= 4 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
          <tbody>
            {(nortFat?.pedidos || []).map((p) => <tr key={p.numero} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="px-3 py-2 font-semibold" style={{ color: C.navy }}>{p.numero}</td>
              <td className="px-3 py-2">{p.cliente || "—"}<div className="text-[11px]" style={{ color: p.doc ? C.sub : C.red }}>{p.doc ? `CPF/CNPJ ${p.doc}` : "sem CPF/CNPJ no pedido"}</div></td>
              <td className="px-3 py-2">{p.servico ? <span style={{ color: C.sub }}>serviço NORT (sem NF Meridian)</span> : p.nfsMeridian.map((x) => `NF ${x}`).join(", ")}</td>
              <td className="px-3 py-2 text-right tabular-nums">{p.pecasMeridian - p.pecasNort}{p.pecasNort ? ` de ${p.pecasMeridian}` : ""}</td>
              <td className="px-3 py-2 text-right tabular-nums">{moeda(p.valor)}</td>
              <td className="px-3 py-2">{p.nfsNort.length ? p.nfsNort.map((x) => `NF ${x}`).join(", ") : "—"}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap">
                {p.servico && <button onClick={async () => {   /* v1390 — serviço NORT sem NF */
                  if (!(await confirmar(`Faturar o pedido ${p.numero} (${p.cliente}) SEM NF pela NORT?\n\nO pedido sai do faturamento disponível e o restante da venda vai para o contas a receber da NORT.`))) return;
                  const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "nortSemNf", numero: p.numero }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
                  if (r.error) return alerta(r.error);
                  alerta(`Pedido ${p.numero} faturado sem NF.${r.restante?.restante ? ` Restante de ${moeda(r.restante.restante)} lançado no contas a receber da NORT.` : ""}`); lerNortFat();
                }} className="px-2.5 py-1 rounded-md text-xs font-semibold mr-1" style={{ background: "#fff", color: C.navy, border: `1px solid ${C.line}` }}>Faturar sem NF</button>}
                <button onClick={() => setNfNort(p.numero)} className="px-2.5 py-1 rounded-md text-xs font-semibold" style={{ background: "#fff", color: C.accent, border: `1px solid ${C.accent}` }}>Emitir NF-e da NORT</button></td>
            </tr>)}
            {nortFat && !nortFat.pedidos.length && <tr><td colSpan={7} className="px-3 py-8 text-center" style={{ color: C.sub }}>Nenhum pedido aguardando a NF da NORT para o cliente.</td></tr>}
            {!nortFat && <tr><td colSpan={7} className="px-3 py-6 text-center" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin inline" /></td></tr>}
          </tbody>
        </table></div>
      </div>}
      {nfNort && <NfePedidoModal numero={nfNort} user={user} empresa="NORT" onClose={() => { setNfNort(null); lerNortFat(); carregar(); }} />}
      <div className="rounded-xl" style={{ background: C.panel, border: `1px solid ${C.line}`, display: grupo === "fat" || grupo === "fatn" ? "none" : undefined }}>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="relative" style={{ width: 260 }}>
            <Search size={14} className="absolute left-2 top-2.5" style={{ color: C.sub }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nº, cliente/fornecedor, CNPJ, valor" className={inp} style={{ ...inpS, paddingLeft: 26 }} />
          </div>
          <span className="text-xs ml-2" style={{ color: C.sub }}>Emissão de</span>
          <input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="rounded px-2 py-1 text-xs" style={inpS} />
          <span className="text-xs" style={{ color: C.sub }}>até</span>
          <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="rounded px-2 py-1 text-xs" style={inpS} />
          <Chip onClick={() => atalho("mes")}>Mês</Chip><Chip onClick={() => atalho("ant")}>Mês anterior</Chip><Chip onClick={() => atalho("ano")}>Ano</Chip><Chip onClick={() => { setDe("2025-01-01"); setAte(`${hojeISO().slice(0, 4)}-12-31`); }}>Tudo</Chip>
          {grupo && <button onClick={() => { setGrupo(""); setSub(""); }} className="ml-auto inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold" style={{ background: C.navy, color: "#fff" }}>
            {{ fat: "Faturamento disponível", fatn: "Faturamento disponível", ent: "Entradas", sai: "Saídas", contas: "Contas geradas", reg: "Só registradas" }[grupo]}{sub ? ` · ${sub}` : ""} <X size={12} /></button>}
        </div>
        {msg && <div className="mx-4 mt-3 p-2 rounded text-xs flex items-center gap-2" style={{ background: C.greenSoft, color: C.green }}><CheckCircle2 size={14} /> {msg}<button className="ml-auto" onClick={() => setMsg("")}><X size={13} /></button></div>}
        {erro && <div className="mx-4 mt-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
        {tot.km > 0 && <div className="mx-4 mt-2 p-2 rounded text-xs font-semibold flex items-center gap-2" style={{ background: C.redSoft, color: C.red }}><AlertTriangle size={14} className="shrink-0" /> {tot.km} NF(s) emitida(s) no KM sem XML/PDF no sistema — importe os arquivos aqui (a crítica some sozinha).</div>}
        {selNf.length > 0 && (() => { const ns = (lista || []).filter((n) => selNf.includes(n.id)); const canc = ns.filter((n) => n.erp?.status === "AUTORIZADA" && n.erp.ambiente === "PRODUCAO");
          return <div className="mx-4 mt-2 p-2 rounded text-xs flex items-center gap-3" style={{ background: C.panel2, color: C.text }}>
            <span className="font-semibold">{ns.length} nota(s) selecionada(s) · total <span className="text-sm">{moeda(ns.reduce((a, n) => a + Number(n.valor || 0), 0))}</span></span>
            {canc.length > 0 && podeImportar(user, "contasReceber", "faturamento", "nfEntrada") && <button onClick={cancelarVarias} className="flex items-center gap-1 px-2.5 py-1 rounded font-semibold" style={{ background: C.red, color: "#fff" }}><Ban size={13} /> Cancelar {canc.length} nota(s){canc.length < ns.length ? ` emitida(s) pelo ERP` : ""}</button>}
            <button onClick={() => setSelNf([])} className="ml-auto" style={{ color: C.sub }}>limpar seleção</button>
          </div>; })()}
        {eventoSt && <div className="mx-4 mt-2 p-2 rounded text-xs font-semibold flex items-center gap-2" style={{ background: C.panel2, color: C.text }}><Loader2 size={14} className="animate-spin" /> {eventoSt}</div>}
        {tot.contab > 0 && <div className="mx-4 mt-2 p-2 rounded text-xs font-semibold" style={{ background: C.redSoft, color: C.red }}>{tot.contab} NF(s) sem conta lançada — verificar contas (importe o XML da nota aqui para lançar as contas; o aviso some).</div>}
        {/* v1151 — críticas no mesmo formato, uma abaixo da outra, com espaço antes da tabela */}
        {(lista || []).some((n) => n.semEtiquetas) && <div className="mx-4 mt-2 p-2 rounded text-xs font-semibold flex flex-wrap items-center gap-2" style={{ background: C.redSoft, color: C.red }}>
          <AlertTriangle size={14} className="shrink-0" /> <span className="flex-1 min-w-0">{(lista || []).filter((n) => n.semEtiquetas).length} NF(s) de compra com etiquetas de volume não emitidas — emita quando o material for recebido.</span>
          <button onClick={() => setSoEtq((v) => !v)} className="px-2 py-0.5 rounded font-semibold shrink-0" style={{ border: `1px solid ${C.red}`, background: soEtq ? C.red : "#fff", color: soEtq ? "#fff" : C.red }}>{soEtq ? "Mostrar todas" : "Ver só estas"}</button>
        </div>}
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ color: C.sub }}>
                <th className="pl-3 py-2 w-6"><input type="checkbox" title="Selecionar todas" checked={!!visiveis.length && visiveis.every((n) => selNf.includes(n.id))}
                  onChange={(e) => setSelNf(e.target.checked ? [...new Set([...selNf, ...visiveis.filter((n) => !n.km).map((n) => n.id)])] : selNf.filter((id) => !visiveis.some((n) => n.id === id)))} style={{ accentColor: C.accent }} /></th>
                {["Tipo", "Emissão", "Nota", "Cliente / fornecedor", "Natureza", "Valor", "Contas", "Arquivos", "Op.", "Obs.", ""].map((h, i) => (
                  <th key={i} className={`px-3 py-2 font-semibold ${h === "Valor" ? "text-right" : ["Contas", "Arquivos", "Op.", "Obs."].includes(h) ? "text-center" : "text-left"}`}>{h}
</th>   /* v1293 — título centralizado nas colunas Contas/Arquivos/Obs. */
                ))}
              </tr>
            </thead>
            <tbody>
              {lista === null && <tr><td colSpan={12} className="px-3 py-6 text-center" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin inline" /></td></tr>}
              {lista && !!lista.length && !visiveis.length && <tr><td colSpan={12} className="px-3 py-8 text-center" style={{ color: C.sub }}>Nenhuma nota deste tipo no período.</td></tr>}
              {lista && !lista.length && <tr><td colSpan={12} className="px-3 py-8 text-center" style={{ color: C.sub }}>Nenhuma nota neste período. Use <b>Importar NFs</b> ou arraste os arquivos para os cards acima.</td></tr>}
              {visiveis.filter((n) => !soEtq || n.semEtiquetas).map((n) => {
                const T = TIPO[n.tipo] || TIPO.ENTRADA;
                return (
                  <tr key={n.id} style={{ borderTop: `1px solid ${C.line}`, ...(n.critica ? { background: C.redSoft, color: C.red } : {}) }}>   {/* v360/v363 — crítica (sem conta lançada) */}
                    <td className="pl-3 py-2">{!n.km && <input type="checkbox" checked={selNf.includes(n.id)} onChange={(e) => setSelNf(e.target.checked ? [...selNf, n.id] : selNf.filter((x) => x !== n.id))} style={{ accentColor: C.accent }} />}</td>
                    <td className="px-3 py-2"><span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold" style={{ background: T.bg, color: T.c }}><T.I size={12} /> {T.t}</span></td>
                    <td className="px-3 py-2">{dBR(n.emissao)}</td>
                    <td className="px-3 py-2 font-semibold whitespace-nowrap">{n.modelo} {n.numero}<ObsNf texto={n.obsNf} />{n.empresa === "NORT" && <span className="ml-1 px-1.5 rounded text-[10px]" style={{ background: C.roxoSoft, color: C.roxo }}>NORT</span>}{n.historico && <div className="text-[10px] font-normal" style={{ color: C.sub }}>histórico KM</div>}{n.origem === "IMPORTAÇÃO CONTABILIDADE" && <div className="text-[10px] font-normal" style={{ color: C.sub }}>via contabilidade</div>}{n.km && <div className="text-[10px] font-normal" style={{ color: C.sub }}>emitida no KM</div>}</td>
                    <td className="px-3 py-2"><div className="font-semibold">{n.parceiro}</div><div style={{ color: C.sub }}>{fmtDoc(n.documento)}</div>
                      {n.tipo === "SAIDA" && !n.km && (n.pedido
                        ? <div className="mt-0.5"><a href={`/?v=pedido&numero=${encodeURIComponent(n.pedido.numero)}`} target="_blank" rel="noopener" title="Abrir o pedido na Operação (nova guia)" className="px-1.5 py-0.5 rounded text-[10px] font-semibold hover:underline" style={{ background: C.panel2 || "#F1F3F5", color: C.sub || "#667085" }}>Pedido {n.pedido.numero}</a></div>
                        : n.acao !== "REGISTRADA" && podeImportar(user, "contasReceber", "faturamento", "nfEntrada") && <button onClick={() => setCasarNota(n.id)} className="mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent, background: "#fff" }}>Casar com pedido</button>)}</td>
                    <td className="px-3 py-2" style={{ color: C.sub, maxWidth: 200 }}>{n.natureza || "—"}</td>
                    <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{moeda(n.valor)}</td>
                    <td className="px-3 py-2 text-center">
                      {n.km
                        ? <span className="font-semibold" style={{ color: C.red }}>{n.critica}{podeImportar(user, "contasReceber", "faturamento", "nfEntrada") && <span className="inline-flex gap-1 ml-1 align-middle">
                            <button onClick={() => setImportar([])} className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: C.accent, color: "#fff" }}>Importar</button>
                            <button onClick={() => vistarKm(n)} className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ border: `1px solid ${C.green}`, color: C.green, background: "#fff" }}>Vistar</button></span>}</span>
                        : n.critica
                        ? <span className="font-semibold" style={{ color: C.red }}>{n.critica}{podeImportar(user, "contasReceber", "faturamento", "nfEntrada") && <BotoesCritica user={user} n={n} onFeito={carregar} C={C} />}</span>
                        : n.acao === "REGISTRADA"
                        ? <span className="px-2 py-0.5 rounded-full" style={{ background: C.panel2, color: C.sub }} title={n.motivo || ""}>{n.historico ? "só consulta" : "só registro"}</span>
                        : <div className="flex flex-wrap gap-1 justify-center">{n.parcelas.map((p, i) => {
                            const [c, bg, t] = ST_PARC[p.status] || ST_PARC.ABERTO;
                            return <span key={i} className="px-1.5 py-0.5 rounded whitespace-nowrap" style={{ background: bg, color: c }} title={p.situacao === "CRIADA" ? "conta criada por esta importação" : "ligada a conta que já existia"}>
                              {p.situacao !== "CRIADA" && <Link2 size={10} className="inline mr-0.5" />}{dBR(p.vencimento).slice(0, 5)} · {brl(p.valor)} · {t}</span>;
                          })}</div>}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {/* v1634 — só os documentos (XML, PDF, boletos, CC-e); as ações ficam no "+" do título da coluna */}
                      <div className="whitespace-nowrap">
                      {n.temXml && <a href={`/api/fiscal/${n.id}?u=${user.id}&arq=xml&baixar=1`} download className="inline-flex items-center gap-0.5 mr-2 font-semibold" style={{ color: C.blue }}><FileCode2 size={13} /> XML</a>}
                      {n.temPdf && <a href={`/api/fiscal/${n.id}?u=${user.id}&arq=pdf&baixar=1`} download onClick={(e) => abrirPdf(e, `/api/fiscal/${n.id}?u=${user.id}&arq=pdf&baixar=1`)} className="inline-flex items-center gap-0.5 font-semibold" style={{ color: C.red }}><FileText size={13} /> PDF</a>}
                      {n.boletos?.length > 0 && <a href={`/api/fin/boletos?u=${user.id}&boletosPdf=${n.boletos.join(",")}&baixar=1&nome=${encodeURIComponent(`Boletos NF ${n.numero}`)}`} download title={`${n.boletos.length} boleto(s) Bradesco desta nota`} className="inline-flex items-center gap-0.5 ml-2 font-semibold" style={{ color: C.red }}><FileText size={13} /> Boleto{n.boletos.length > 1 ? `s (${n.boletos.length})` : ""}</a>}
                      {/* v1643 — ações da nota numa listinha lateral (por cima das outras telas) */}
                      {(n.cces || []).map((c) => <a key={c.seq} href={`/api/fiscal/${n.id}?u=${user.id}&arq=cce&seq=${c.seq}&baixar=1`} download title={`Carta de correção ${c.seq} de ${dBR(c.em)}: ${c.texto || ""}`} className="inline-flex items-center gap-0.5 ml-2 font-semibold" style={{ color: C.navy || "#001E41" }}><FilePen size={13} /> CC-e{n.cces.length > 1 ? ` ${c.seq}` : ""}</a>)}
                      {(n.erp?.cces || []).map((c) => <a key={c.id} href={`/api/tributario?u=${user.id}&acao=cceImprimir&id=${c.id}`} target="_blank" rel="noopener" title={`Carta de correção ${c.nSeq} registrada`} className="inline-flex items-center gap-0.5 ml-2 font-semibold" style={{ color: C.navy || "#001E41" }}><FilePen size={13} /> CC-e{n.erp.cces.length > 1 ? ` ${c.nSeq}` : ""}</a>)}
                      </div>
                      {n.estoqueStatus === "PENDENTE" && <div className="mt-1 text-[10px] font-semibold" style={{ color: C.accent }}>falta dar entrada no estoque</div>}
                      {n.estoqueStatus === "IGNORADO" && <div className="mt-1 text-[10px]" style={{ color: C.sub }}>estoque ignorado</div>}
                      {n.estoqueStatus === "LANCADO" && <div className="mt-1 text-[10px] font-semibold" style={{ color: C.green }}>✓ no estoque</div>}
                    </td>
                    <td className="px-2 py-2 text-center">   {/* v1660 — operações numa coluna própria */}
                      <OpsMenu>
                        {/^\d{44}$/.test(String(n.chave || "")) && <BtnOp onClick={() => copiarChave(n.chave)} title={`Copiar a chave de acesso: ${n.chave}`} cor={C.navy || "#001E41"}><FileCode2 size={11} /> Copiar chave</BtnOp>}
                        {n.erp?.status === "AUTORIZADA" && n.erp.ambiente === "PRODUCAO" && podeImportar(user, "contasReceber", "faturamento", "nfEntrada") && <>
                          {n.erp.tipo === "NF-e" ? <BtnOp onClick={() => cceNota(n)} title="Nova carta de correção (CC-e)" cor={C.navy || "#001E41"}><FilePen size={11} /> Nova CC-e</BtnOp>
                            : <span title="A NFS-e (padrão nacional) não tem carta de correção: para corrigir, cancele e emita outra" className="px-1.5 py-0.5 cursor-help" style={{ color: C.sub, opacity: 0.6 }}>sem CC-e</span>}
                          <BtnOp onClick={() => cancelarNota(n)} title={`Cancelar a ${n.erp.tipo} ${n.numero}`} cor={C.red}><Ban size={11} /> Cancelar</BtnOp>
                        </>}
                        {/* v1631 — NF de devolução: entrada → devolver ao fornecedor · saída → cliente devolveu */}
                        {!n.km && !n.historico && (n.empresa || "MERIDIAN") === "MERIDIAN" && n.modelo === "NF-e" && (n.temXml || n.erp) && !n.cancelada && n.erp?.status !== "CANCELADA" && !/DEVOLU/i.test(n.natureza || "")
                          && podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento") && <BtnOp onClick={() => setDevId(n.id)} cor={C.navy || "#001E41"}
                          title={n.tipo === "ENTRADA" ? "Emitir NF de devolução desta compra para o fornecedor" : "Cliente devolveu a mercadoria: emitir a NF de entrada de devolução"}>↩ {n.tipo === "ENTRADA" ? "Devolver ao fornecedor" : "Devolução do cliente"}</BtnOp>}
                        {["PENDENTE", "IGNORADO"].includes(n.estoqueStatus) && <BtnOp onClick={() => setParamId(n.id)} title="Parametrizar os itens e dar entrada no estoque" cor={C.accent}>Dar entrada no estoque</BtnOp>}
                        {n.estoqueStatus === "LANCADO" && <BtnOp onClick={() => setVolId(n.id)} title="Identificar volumes e imprimir etiquetas" cor={n.semEtiquetas ? C.red : C.text}>{n.semEtiquetas ? "Emitir etiquetas" : "Etiquetas"}</BtnOp>}
                        {n.semEtiquetas && podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento") && <BtnOp onClick={() => dispensarEtq(n)} title="Esta NF não precisa de etiquetas de volume: tira a crítica" cor={C.sub}>Dispensar etiquetas</BtnOp>}
                        {n.etqDispensa && podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento") && <BtnOp onClick={() => dispensarEtq(n, true)} cor={C.accent}>Desfazer dispensa</BtnOp>}
                      </OpsMenu>
                      {n.etqDispensa && <span className="block mt-1 text-[10px]" style={{ color: C.sub }} title={`Etiquetas dispensadas: ${n.etqDispensa}`}>etiquetas dispensadas</span>}
                    </td>
                    {/* v1293 — Obs.: nota cancelada com o motivo do cancelamento */}
                    <td className="px-3 py-2 text-[11px]" style={{ maxWidth: 260 }}>
                      {/* v1681 — "etiquetas não emitidas" fica na Obs., com o x para apagar (= dispensar as etiquetas desta nota) */}
                      {n.semEtiquetas && <span className="flex w-fit mx-auto items-center gap-1 mb-1 px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: C.redSoft, color: C.red }} title="Emita as etiquetas quando o material for recebido">⚠ etiquetas não emitidas
                        {podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento") && <button onClick={() => dispensarEtq(n)} title="Apagar: esta nota não precisa de etiquetas" className="ml-0.5 font-bold" style={{ color: C.red }}>×</button>}</span>}
                      {(n.cancelada || n.erp?.status === "CANCELADA")
                      ? <span title={n.obsCancel || ""}><span className="text-[10px] font-semibold px-1.5 py-0.5 rounded" style={{ background: C.redSoft, color: C.red }}>CANCELADA</span>{n.obsCancel && n.obsCancel !== "motivo não registrado" ? <span className="ml-1" style={{ color: C.sub }}>{n.obsCancel}</span> : null}</span>
                      : <ObsEditavel n={n} pode={!n.km && !n.historico && podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento")} user={user} onFeito={carregar} />}
                      {(n.cancelada || n.erp?.status === "CANCELADA") && <ObsEditavel n={n} pode={!n.km && !n.historico && podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento")} user={user} onFeito={carregar} compacto />}</td>
                    <td className="px-3 py-2">{!n.km && !n.historico && podeImportar(user, "nfEntrada", "contasPagar", "contasReceber", "faturamento") && <button onClick={() => excluir(n)} title={n.erp?.status === "AUTORIZADA" ? "Nota autorizada: cancele antes de excluir" : "Excluir registro"} style={{ opacity: n.erp?.status === "AUTORIZADA" ? 0.3 : 1, color: C.sub }}><Trash2 size={14} /></button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {volId && <VolumesNf user={user} id={volId} onFim={() => setVolId(null)} />}
      {devId && <NfDevolucaoModal id={devId} user={user} onClose={() => { setDevId(null); carregar(); }} />}
      {paramId && <ParametrizarNf user={user} id={paramId} onFim={(x) => { setParamId(null); if (x) carregar(); }} />}
      {importar && <ImportarNfs user={user} iniciais={importar} onClose={() => setImportar(null)} onFim={(m) => { setImportar(null); setMsg(m); carregar(); }} />}
      {casarNota && <CasarNotaModal user={user} fiscalNotaId={casarNota} onClose={() => setCasarNota(null)} onFeito={carregar} />}
    </div>
  );
}

// v874 — ! amarela da observação da NF: passar o mouse mostra; clicar abre o texto
// v1634/v1643 — ação da nota: item da listinha lateral aberta pelo "+" da linha
function BtnOp({ onClick, title, cor, children }) {
  return <button onClick={onClick} title={title} className="w-full flex items-center gap-1.5 px-3 py-1.5 text-left text-xs font-semibold whitespace-nowrap hover:bg-gray-100" style={{ color: cor, background: "transparent" }}>{children}</button>;
}
// v1643 — "+" da linha: abre uma listinha flutuante ao lado do botão, por cima das outras telas; fecha ao escolher, clicar fora ou Esc
function OpsMenu({ children }) {
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const itens = React.Children.toArray(children).filter(Boolean);
  useEffect(() => {
    if (!pos) return;
    const fora = (e) => { if (!ref.current?.contains(e.target)) setPos(null); };
    const esc = (e) => { if (e.key === "Escape") setPos(null); };
    const rolar = () => setPos(null);
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc); window.addEventListener("scroll", rolar, true);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); window.removeEventListener("scroll", rolar, true); };
  }, [pos]);
  if (!itens.length) return null;
  const abrir = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const larg = 230, alt = itens.length * 32 + 12;
    const left = r.right + 6 + larg > window.innerWidth ? Math.max(8, r.left - larg - 6) : r.right + 6;
    const top = Math.max(8, Math.min(r.top - 4, window.innerHeight - alt - 8));
    setPos(pos ? null : { left, top });
  };
  return (
    <>
      <button onClick={abrir} title="Ações da nota" className="inline-flex items-center justify-center rounded-full align-middle font-bold ml-2" style={{ width: 18, height: 18, fontSize: 13, lineHeight: 1, background: pos ? C.navy || "#001E41" : C.accent, color: "#fff" }}>{pos ? "−" : "+"}</button>
      {pos && <div ref={ref} onClick={() => setTimeout(() => setPos(null), 0)} className="fixed rounded-lg py-1.5 shadow-xl" style={{ left: pos.left, top: pos.top, width: 230, zIndex: 1000, background: "#fff", border: `1px solid ${C.line}` }}>
        {itens}
      </div>}
    </>
  );
}
// v1634 — observação da nota no Movimento fiscal: clicar para escrever ou alterar (grava em FiscalNota.obsNf)
function ObsEditavel({ n, pode, user, onFeito, compacto }) {
  const [ed, setEd] = useState(false), [v, setV] = useState(n.obsNf || ""), [st, setSt] = useState(false);
  const salvar = async () => {
    if (String(v).trim() === String(n.obsNf || "").trim()) return setEd(false);
    setSt(true);
    try { await api("/api/fiscal", "POST", { usuarioId: user.id, acao: "obsNf", id: n.id, obs: v }); setEd(false); onFeito?.(); } catch (e) { alerta(e.message); }
    setSt(false);
  };
  if (ed) return <textarea autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={salvar} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); salvar(); } if (e.key === "Escape") { setV(n.obsNf || ""); setEd(false); } }}
    disabled={st} rows={2} placeholder="Observação da nota (Enter grava)" className="w-full rounded px-1.5 py-1 text-[11px] outline-none" style={{ border: `1px solid ${C.accent}`, minWidth: 160, resize: "vertical" }} />;
  const t = String(n.obsNf || "").trim();
  if (!t) return compacto ? null : <span role={pode ? "button" : undefined} onClick={pode ? () => setEd(true) : undefined} title={pode ? "Clique para escrever uma observação" : ""} className={`block text-center ${pode ? "cursor-pointer hover:underline" : ""}`} style={{ color: C.sub }}>{pode ? "+ obs" : "—"}</span>;
  return <span role={pode ? "button" : undefined} onClick={pode ? () => setEd(true) : undefined} title={pode ? "Clique para alterar" : t} className={`block ${compacto ? "mt-1" : ""} ${pode ? "cursor-pointer" : ""}`} style={{ color: C.text, whiteSpace: "pre-wrap" }}>{t}</span>;
}
export function ObsNf({ texto }) {
  if (!String(texto || "").trim()) return null;
  return <span role="button" title={`OBS DA NF: ${texto}`} onClick={(e) => { e.stopPropagation(); e.preventDefault(); alerta(`Observação da NF:\n\n${texto}`); }}
    className="inline-flex items-center justify-center ml-1 rounded-full font-bold cursor-pointer align-middle shrink-0" style={{ width: 15, height: 15, fontSize: 11, lineHeight: 1, background: "#F5B800", color: "#fff" }}>!</span>;
}
const DECISOES = [["LANCAR", "Lançar contas"], ["REGISTRAR", "Só registrar"], ["IGNORAR", "Ignorar"]];

// v162 — a importação fica aberta recebendo arquivos (arrastar várias vezes ou escolher), junta XML + PDF da mesma
// nota e só confere quando o usuário pede. Na conferência dá para soltar mais arquivos (o que já foi mexido é mantido)
// e gravar uma nota por vez ("Gravar esta") ou todas de uma vez.
const chaveNota = (n) => n.chaveRegistro || n.chave || n.xmlNome || n.pdfNome || "";
const tamArq = (a) => (a.xml != null ? a.xml.length : (a.b64 || "").length);
export function juntarNotas(antigas, novas) {
  const m = new Map((antigas || []).map((n) => [chaveNota(n), n]));
  return novas.map((n) => {
    const o = m.get(chaveNota(n));
    if (!o) return n;
    if (o.fonte === n.fonte) return o;                       // mesma nota, mesmos arquivos: mantém o que foi editado
    const rateio = (o.rateio || []).some((r) => r.contaId) ? o.rateio : n.rateio;
    return { ...n, aberta: o.aberta, rateio, titulo: o.titulo || n.titulo, decisao: n.existenteId ? n.decisao : o.decisao };
  });
}

// v555 — conferência da NF de venda: o operador escolhe o pedido em andamento que ela atende (ou deixa para depois)
function CasarPedidoNota({ n, i, altN }) {
  const l = n.pedidosCandidatos || [];
  const esc = n.naoCasar ? "__NAO__" : n.pedidoCasar || "";
  const set = (v) => { altN(i, "pedidoCasar", v === "__NAO__" ? null : v || null); altN(i, "naoCasar", v === "__NAO__"); };
  return (
    <div className="mt-3 rounded-lg p-3" style={{ border: `1px solid ${C.accent}55`, background: C.accentSoft }}>
      <div className="text-xs font-bold mb-1" style={{ color: C.navy }}>Pedido que esta NF atende</div>
      <div className="text-[11px] mb-2" style={{ color: C.sub }}>Casando, o faturamento fica no pedido (produção e financeiro). As peças da NF precisam estar concluídas na expedição — peça em andamento não é faturada.</div>
      {!l.length && <div className="text-xs mb-2" style={{ color: C.sub }}>Nenhum pedido em andamento parecido com esta NF (mesmo cliente ou O.C.).</div>}
      <div className="space-y-1">
        {l.map((p) => (
          <label key={p.numero} className={`flex items-start gap-2 rounded px-2 py-1.5 text-xs ${p.cabe ? "cursor-pointer" : "opacity-60"}`} style={{ background: esc === p.numero ? "#fff" : "transparent", border: `1px solid ${esc === p.numero ? C.accent : "transparent"}` }}>
            <input type="radio" name={`casar-${i}`} disabled={!p.cabe} checked={esc === p.numero} onChange={() => set(p.numero)} className="mt-0.5" />
            <div className="flex-1 min-w-0">
              <div><b style={{ color: C.navy }}>Pedido {p.numero}</b> · {p.cliente}{p.oc ? ` · OC ${p.oc}` : ""}{p.ocOk ? <b style={{ color: C.green }}> · O.C. confere</b> : ""}</div>
              <div style={{ color: C.sub }}>saldo {moeda(p.saldo)} de {moeda(p.total)}{p.valorExato ? <b style={{ color: C.green }}> · valor confere</b> : ""} · peças: {p.pecas || "?"} no pedido{p.emPcp ? ` · ${p.concluidas} concluída(s) na expedição · ${p.faturadas} já faturada(s) · ${p.livres} livre(s) para faturar` : " · fora do PCP (peças não conferidas)"}</div>
              {!p.cabe && <div className="font-semibold" style={{ color: C.red }}>{p.motivo}</div>}
            </div>
          </label>
        ))}
        <label className="flex items-center gap-2 rounded px-2 py-1.5 text-xs cursor-pointer" style={{ background: esc === "__NAO__" ? "#fff" : "transparent", border: `1px solid ${esc === "__NAO__" ? C.sub : "transparent"}` }}>
          <input type="radio" name={`casar-${i}`} checked={esc === "__NAO__"} onChange={() => set("__NAO__")} /> <span><b>Não casar agora</b> <span style={{ color: C.sub }}>— a NF fica no movimento fiscal sem pedido; os concluídos continuam com a crítica de falta de NF</span></span>
        </label>
      </div>
      {!esc && <div className="text-[11px] mt-1" style={{ color: C.sub }}>Sem escolha: a NF fica sem pedido — o casamento é sempre manual (aqui ou na Produção).</div>}
    </div>
  );
}

export function ImportarNfs({ user, iniciais, onClose, onFim, pedidoNumero, ocId }) {   // v494 — ocId: NF subida pela OC   // v450 — pedidoNumero: "Incluir faturamento" do pedido
  const [arqs, setArqs] = useState([]);       // arquivos já lidos, aguardando conferência
  const [notas, setNotas] = useState(null);
  const [erros, setErros] = useState([]);
  const [contas, setContas] = useState([]);
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const [feitas, setFeitas] = useState([]);   // notas gravadas uma a uma
  const [res, setRes] = useState(null);
  const leu = useRef(false);

  useEffect(() => { api(`/api/fin/contas?u=${user.id}`).then(setContas).catch(() => setContas([])); }, []);
  useEffect(() => { if (iniciais?.length && !leu.current) { leu.current = true; adicionar(iniciais); } }, []);

  const conferir = async (lista, antigas) => {
    if (!lista.length) { setNotas(antigas ? [] : null); return; }
    setErro(""); setSt(`Conferindo ${lista.length} arquivo(s)…`);
    try {
      const j = await api("/api/fiscal", "POST", { usuarioId: user.id, acao: "analisar", arquivos: lista.map(({ tam, ...a }) => a) });
      setErros(j.erros || []);
      const novas = (j.notas || []).map((n) => ({ ...n, aberta: n.decisao !== "IGNORAR", totalParcelas: totalParcelas(n),
        ...(pedidoNumero && n.tipo === "SAIDA" && (n.pedidosCandidatos || []).some((p) => p.numero === String(pedidoNumero) && p.cabe) ? { pedidoCasar: String(pedidoNumero) } : {}) }));   // v555 — "Incluir faturamento" do pedido já vem escolhido
      const prox = antigas ? juntarNotas(antigas, novas) : novas;
      // v548 — só PDFs de notas que já estão no movimento fiscal: o PDF entra nos anexos direto, sem conferência nem lançamento
      if (!antigas && prox.length && prox.every((n) => n.decisao === "COMPLETAR" || n.decisao === "IGNORAR") && prox.some((n) => n.decisao === "COMPLETAR")) {
        setSt("Anexando o PDF às notas já registradas…");
        const r = await mandar(prox.filter((n) => n.decisao === "COMPLETAR"));
        setSt(""); setRes([...feitas, ...r, ...prox.filter((n) => n.decisao === "IGNORAR").map((n) => ({ numero: n.numero, situacao: "IGNORADA" }))]);
        return;
      }
      setNotas(prox);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  const adicionar = async (files) => {
    setErro(""); setSt("Lendo arquivos…");
    let lidos = [];
    try { lidos = await lerArquivos(files); } catch (e) { setErro(e.message); }
    setSt("");
    if (!lidos.length) { setErro("Nenhum XML ou PDF encontrado (aceita .xml, .pdf e .zip)."); return; }
    let lista = arqs;
    const chaves = new Set(arqs.map((a) => `${a.nome}|${a.tam}`));
    const novos = lidos.map((a) => ({ ...a, tam: tamArq(a) })).filter((a) => !chaves.has(`${a.nome}|${a.tam}`));
    lista = [...arqs, ...novos];
    setArqs(lista);
    if (notas && novos.length) await conferir(lista, notas);   // já na conferência: confere de novo mantendo as edições
  };
  const tirar = (k) => setArqs((l) => l.filter((_, j) => j !== k));

  const altN = (i, k, v) => setNotas((l) => l.map((n, j) => {
    if (j !== i) return n;
    if (k !== "valor") return { ...n, [k]: v };
    // valor da nota mudou (PDF): passa a ser o total e as parcelas não digitadas são refeitas
    const livres = n.parcelas.map((p, q) => q).filter((q) => n.parcelas[q].situacao === "NOVA" && !n.parcelas[q].editada);
    const parcelas = livres.length ? redistribuir(n.parcelas.map((p, q) => (q === livres[0] ? { ...p, editada: false } : p)), v, -1, 0) : n.parcelas;
    return { ...n, valor: v, totalParcelas: v, parcelas };
  }));
  // à vista: liga/desliga e acerta a data de pagamento; as parcelas novas vencem na data do pagamento
  const altVista = (i, mud) => setNotas((l) => l.map((n, j) => {
    if (j !== i) return n;
    const m = { ...n, ...mud };
    if (m.pagoVista && !m.formaPgto) m.formaPgto = "PIX";
    if (m.pagoVista && !m.dataPgto) m.dataPgto = m.emissao || hojeISO();
    // v339 — guarda o vencimento da nota antes de trocar; desmarcar o à vista devolve as datas originais
    if (m.pagoVista) m.parcelas = m.parcelas.map((p) => (p.situacao === "NOVA" ? { ...p, vencOrig: p.vencOrig !== undefined ? p.vencOrig : { vencimento: p.vencimento, semVencimento: !!p.semVencimento }, vencimento: m.dataPgto, semVencimento: false } : p));
    else m.parcelas = m.parcelas.map((p) => (p.vencOrig ? { ...p, vencimento: p.vencOrig.vencimento, semVencimento: p.vencOrig.semVencimento, vencOrig: undefined } : p));
    return m;
  }));
  const altValor = (i, pi, v) => setNotas((l) => l.map((n, j) => (j === i ? { ...n, parcelas: redistribuir(n.parcelas, totalParcelas(n), pi, v) } : n)));
  const altP = (i, pi, mud) => setNotas((l) => l.map((n, j) => (j === i ? { ...n, parcelas: n.parcelas.map((p, q) => (q === pi ? { ...p, ...mud } : p)) } : n)));

  const resumo = useMemo(() => {
    const l = notas || [];
    const lan = l.filter((n) => n.decisao === "LANCAR");
    const novas = (t) => lan.filter((n) => n.tipo === t).flatMap((n) => n.parcelas.filter((p) => p.marcado && p.situacao === "NOVA"));
    return {
      pagar: novas("ENTRADA"), receber: novas("SAIDA"),
      gravar: l.filter((n) => n.decisao !== "IGNORAR").length,
      semConta: lan.filter((n) => n.parcelas.some((p) => p.marcado && p.situacao === "NOVA") && !(n.rateio || []).some((r) => r.contaId)).length,
    };
  }, [notas]);

  const mandar = async (lote) => {
    try { return (await api("/api/fiscal", "POST", { usuarioId: user.id, acao: "gravar", notas: lote.map((n) => ({ ...n, ...(pedidoNumero ? { pedidoNumero } : {}), ...(ocId ? { ocId } : {}) })) })).resultados || []; }
    catch (e) { return lote.map((n) => ({ numero: n.numero, situacao: "ERRO", motivo: e.message })); }
  };
  // tira da fila a nota gravada e os arquivos dela (para não voltar numa nova conferência)
  const tirarGravada = (n) => {
    const nomes = new Set([n.xmlNome, n.pdfNome].filter(Boolean));
    setArqs((l) => l.filter((a) => !nomes.has(a.nome)));
    setNotas((l) => l.filter((x) => x !== n));
  };
  const gravarUma = async (i) => {
    const n = notas[i]; setErro(""); setSt(`Gravando NF ${n.numero || ""}…`);
    const r = await mandar([n]);
    setSt("");
    if (r.some((x) => x.situacao === "ERRO")) { setErro(`NF ${n.numero}: ${r.find((x) => x.situacao === "ERRO").motivo}`); return; }
    setFeitas((f) => [...f, ...r]); tirarGravada(n);
  };
  const gravar = async () => {
    setErro("");
    const fila = (notas || []).filter((n) => n.decisao !== "IGNORAR");
    const out = [];
    for (let i = 0; i < fila.length; i += 8) {
      setSt(`Gravando ${Math.min(fila.length, i + 8)} de ${fila.length}…`);
      out.push(...(await mandar(fila.slice(i, i + 8))));
    }
    setSt("");
    // v530 — nota com erro (sem conta-caixa, parcela sem vencimento…) não fecha a importação: as gravadas saem
    // da fila e as com erro ficam na conferência, com o motivo, para corrigir e gravar de novo
    const errs = out.map((r, i) => [r, fila[i]]).filter(([r]) => r.situacao === "ERRO");
    if (errs.length && out.length === fila.length) {
      const ok = out.filter((r) => r.situacao !== "ERRO");
      setFeitas((f) => [...f, ...ok]);
      out.forEach((r, i) => { if (r.situacao !== "ERRO") tirarGravada(fila[i]); });
      setErro(`Não gravada(s): ${errs.map(([r, n]) => `NF ${n.numero || r.numero} — ${r.motivo}`).join(" · ")}`);
      return;
    }
    setRes([...feitas, ...out]);
  };
  const fechar = () => (feitas.length ? setRes(feitas) : onClose());
  const [paramFeitas, setParamFeitas] = useState([]);   // v619

  // v619 — NF de compra gravada: abre a parametrização (uma por vez) antes do resumo
  const filaParam = (res || []).filter((r) => r.estoque?.id && !paramFeitas.includes(r.estoque.id));
  if (res && filaParam.length) return <ParametrizarNf user={user} id={filaParam[0].estoque.id} onFim={() => setParamFeitas((l) => [...l, filaParam[0].estoque.id])} />;
  if (res) {
    const c = (s) => res.filter((r) => r.situacao === s).length;
    const baixadas = res.reduce((s, r) => s + (r.baixadas || 0), 0);
    const criadas = res.reduce((s, r) => s + (r.criadas || 0), 0), ligadas = res.reduce((s, r) => s + (r.ligadas || 0), 0);
    const problemas = res.filter((r) => ["ERRO", "JA_IMPORTADA"].includes(r.situacao));
    const cas = res.filter((r) => r.casamento);   // v555
    const m0 = cas.map((r) => (r.casamento.erro ? `NF ${r.numero}: NÃO casada com o pedido ${r.casamento.pedido} — ${r.casamento.erro}` : `NF ${r.numero} casada com o pedido ${r.casamento.pedido}${r.casamento.completo ? " (faturado)" : " (parcial)"}${r.casamento.aviso ? ` — ${r.casamento.aviso}` : ""}`)).join(" · ");
    const m = `${m0 ? `${m0} · ` : ""}${c("LANCADA")} NF(s) lançada(s) · ${criadas} conta(s) criada(s)${ligadas ? ` · ${ligadas} ligada(s) a contas existentes` : ""}${c("REGISTRADA") ? ` · ${c("REGISTRADA")} só registrada(s)` : ""}${c("COMPLETADA") ? ` · ${c("COMPLETADA")} nota(s) já registrada(s) com o PDF anexado (sem novo lançamento)` : ""}${baixadas ? ` · ${baixadas} já baixada(s) (à vista)` : ""}${c("JA_IMPORTADA") ? ` · ${c("JA_IMPORTADA")} já estava(m) no movimento fiscal (nada novo lançado)` : ""}${c("ERRO") ? ` · ${c("ERRO")} com erro: ${res.filter((r) => r.situacao === "ERRO").map((r) => `NF ${r.numero} — ${r.motivo}`).join("; ")}` : ""}${c("IGNORADA") ? ` · ${c("IGNORADA")} ignorada(s) (já tinha XML e PDF)` : ""}.`;   // v530 — o aviso diz por que nada foi lançado
    return (
      <Modal titulo="Importação concluída" icone={CheckCircle2} onClose={() => onFim(m)} largura={640}
        rodape={<BtnP onClick={() => onFim(m)}>Fechar</BtnP>}>
        <div className="text-sm mb-3">{m}</div>
        {problemas.length > 0 && (
          <div className="rounded-lg p-3 text-xs" style={{ background: C.yellowSoft, color: C.yellow }}>
            {problemas.map((r, i) => <div key={i}>NF {r.numero}: {r.situacao === "JA_IMPORTADA" ? "já estava importada" : r.motivo}</div>)}
          </div>
        )}
      </Modal>
    );
  }

  const nX = arqs.filter((a) => a.xml != null).length, nP = arqs.length - nX;
  const contagem = `${arqs.length} arquivo(s) — ${nX} XML · ${nP} PDF`;
  const rodape = notas
    ? <>
        <span className="mr-auto text-xs" style={{ color: C.sub }}>
          {feitas.length > 0 && <b style={{ color: C.green }}>{feitas.length} gravada(s) · </b>}
          {resumo.pagar.length} a pagar ({moeda(resumo.pagar.reduce((s, p) => s + Number(p.valor || 0), 0))}) · {resumo.receber.length} a receber ({moeda(resumo.receber.reduce((s, p) => s + Number(p.valor || 0), 0))})
          {resumo.semConta > 0 && <span style={{ color: C.red }}> · {resumo.semConta} nota(s) sem conta-caixa</span>}
        </span>
        <button onClick={fechar} className="px-4 py-2 text-sm" style={{ color: C.sub }}>{feitas.length ? "Concluir" : "Cancelar"}</button>
        {resumo.gravar > 0 && <BtnP onClick={gravar} disabled={!!st}>{st && <Loader2 size={14} className="animate-spin" />} {st || `Gravar ${resumo.gravar === 1 ? "a nota" : `as ${resumo.gravar} notas`}`}</BtnP>}
      </>
    : <>
        <span className="mr-auto text-xs" style={{ color: C.sub }}>{arqs.length ? contagem : "Solte quantos arquivos quiser, em quantas vezes quiser."}</span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={() => conferir(arqs)} disabled={!arqs.length || !!st}>{st && <Loader2 size={14} className="animate-spin" />} {st || `Conferir ${arqs.length} arquivo(s)`}</BtnP>
      </>;

  return (
    <Modal titulo="Importar NFs de entrada e saída" icone={Upload} onClose={fechar} largura={1040} rodape={rodape}>
      <Soltar onArquivos={adicionar} dica="Solte para adicionar">
        <label className={`flex items-center gap-3 rounded-xl cursor-pointer ${notas ? "px-4 py-2.5 mb-3" : "p-6"}`} style={{ border: `2px dashed ${C.line}` }}>
          <Upload size={notas ? 16 : 22} style={{ color: C.accent }} />
          {notas
            ? <div className="text-xs"><b>Adicionar mais arquivos</b> <span style={{ color: C.sub }}>— arraste aqui ou clique · {contagem}. O que você já conferiu é mantido.</span></div>
            : <div className="text-sm">
                <div className="font-semibold">Escolher ou arrastar NFs (XML, PDF ou .zip — pode misturar entrada e saída)</div>
                <div className="text-xs" style={{ color: C.sub }}>
                  Pode soltar várias vezes: os arquivos ficam juntos aqui até você clicar em <b>Conferir</b>.
                  O sistema identifica pelo CNPJ: Meridian/NORT emitente = <b>saída → contas a receber</b>; destinatária = <b>entrada → contas a pagar</b>. CT-e (frete) = <b>conta a pagar do frete</b> e entra na Análise da logística.
                  XML e PDF da mesma nota juntos viram um registro só (o PDF fica anexado). PDF sozinho é lido e você confere os dados.
                </div>
              </div>}
          <input type="file" multiple accept=".xml,.pdf,.zip" className="hidden" onChange={(e) => { adicionar(e.target.files); e.target.value = ""; }} />
        </label>
      </Soltar>
      {!notas && arqs.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {arqs.map((a, k) => {
            const I = a.xml != null ? FileCode2 : FileText;
            return (
              <span key={k} className="inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-lg text-[11px]" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>
                <I size={12} style={{ color: a.xml != null ? C.blue : C.red }} /> {a.nome}
                <button onClick={() => tirar(k)} className="p-0.5 rounded" style={{ color: C.sub }} title="Tirar da lista"><X size={12} /></button>
              </span>
            );
          })}
        </div>
      )}
      {st && <div className="flex items-center gap-2 my-3 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> {st}</div>}
      {erro && <div className="my-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {notas && erros.length > 0 && <div className="mb-3 p-2 rounded text-xs" style={{ background: C.yellowSoft, color: C.yellow }}>{erros.map((e, i) => <div key={i}>{e}</div>)}</div>}
      {notas && !notas.length && <div className="text-sm" style={{ color: C.sub }}>{feitas.length ? `Todas as notas foram gravadas (${feitas.length}). Solte mais arquivos ou clique em Concluir.` : "Nenhuma nota reconhecida."}</div>}
      {notas && notas.map((n, i) => <NotaConferencia key={chaveNota(n) || i} n={n} i={i} contas={contas} altN={altN} altP={altP} altValor={altValor} altVista={altVista} onGravar={st ? null : () => gravarUma(i)} />)}
    </Modal>
  );
}

// v557 — CT-e na conferência: tipo do frete, NFs atendidas e dados da carga (vão para a Análise da logística)
function FreteConferencia({ n }) {
  const c = n.cte;
  const nfs = n.freteNfs || [];
  return (
    <div className="mt-3 rounded-lg p-3 text-xs" style={{ border: `1px solid ${C.accent}55`, background: C.accentSoft }}>
      <div className="flex items-center gap-2 font-bold mb-1" style={{ color: C.navy }}><Truck size={14} style={{ color: C.accent }} /> Frete {c.tipo === "ENTREGA" ? "entrega" : "compra"} <span className="font-normal" style={{ color: C.sub }}>— vai para Análise da logística › {c.tipo === "ENTREGA" ? "Frete entrega" : "Frete compra"}</span></div>
      <div style={{ color: C.text }}>{[c.origemCidade, c.origemUf].filter(Boolean).join(" - ") || "?"} → {[c.destinoCidade, c.destinoUf].filter(Boolean).join(" - ") || "?"}
        {c.volumes != null ? ` · ${c.volumes} volume(s)` : ""}{c.pesoKg != null ? ` · ${c.pesoKg} kg` : ""}{c.previsaoEntrega ? ` · previsão ${dBR(c.previsaoEntrega)}` : ""}</div>
      {c.remetente && <div style={{ color: C.sub }}>Remetente: {c.remetente}{c.destinatario ? ` · Destinatário: ${c.destinatario}` : ""}</div>}
      <div className="mt-1">
        {nfs.map((x) => (
          <div key={x.chave}><b>NF {x.numero}</b>{x.fonte ? <span style={{ color: C.sub }}> · {x.parceiro || ""} · {dBR(x.emissao)} · {moeda(x.valor)}{x.ocId ? " · ligada a OC" : ""}</span> : <span style={{ color: C.yellow }}> · ainda não está no sistema (liga sozinha quando a NF for subida)</span>}</div>
        ))}
        {!nfs.length && <div style={{ color: C.yellow }}>O CT-e não traz a chave da NF atendida.</div>}
        {c.valorCarga ? <div style={{ color: C.sub }}>Valor da carga no CT-e {moeda(c.valorCarga)} · frete = {brl((Number(n.valor) / c.valorCarga) * 100)}% da carga</div> : null}
      </div>
    </div>
  );
}

function NotaConferencia({ n, i, contas, altN, altP, altValor, altVista, onGravar }) {
  const somaP = Math.round(n.parcelas.reduce((s, p) => s + Number(p.valor || 0), 0) * 100) / 100;
  const totP = totalParcelas(n);
  const difP = Math.round((somaP - totP) * 100) / 100;
  const T = TIPO[n.tipo] || TIPO.ENTRADA;
  const pdf = n.fonte === "PDF";
  const ign = n.decisao === "IGNORAR";
  const avisos = [n.aviso, n.conferir, n.motivoSemConta && `sugestão: só registrar — ${n.motivoSemConta}`,
    n.existenteId && (n.existenteFalta ? `já importada — este envio completa o ${n.existenteFalta}` : "já importada")].filter(Boolean);
  const decisoes = n.existenteId ? (n.existenteFalta ? [["COMPLETAR", `Completar ${n.existenteFalta}`], ["IGNORAR", "Ignorar"]] : [["IGNORAR", "Ignorar"]]) : DECISOES;
  return (
    <div className="rounded-xl mb-3" style={{ border: `1px solid ${C.line}`, opacity: ign ? 0.6 : 1 }}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-xs" style={{ borderBottom: n.aberta ? `1px solid ${C.line}` : "none", background: C.panel2, borderRadius: n.aberta ? "12px 12px 0 0" : 12 }}>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold" style={{ background: T.bg, color: T.c }}><T.I size={12} /> {T.t} → {T.s}</span>
        <span className="font-semibold">{n.modelo} {n.numero || "?"}</span>
        {n.empresa === "NORT" && <span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: C.roxoSoft, color: C.roxo }}>NORT</span>}
        <span style={{ color: C.sub }}>{n.parceiro || "sem nome"} · {fmtDoc(n.documento)} · emissão {dBR(n.emissao)} · <b style={{ color: C.text }}>{moeda(n.valor)}</b></span>
        <span className="px-1.5 rounded text-[10px]" style={{ background: "#fff", color: C.sub, border: `1px solid ${C.line}` }}>{n.fonte}</span>
        {n.existenteId && <span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: C.blueSoft, color: C.blue }}>{n.existenteFalta ? `já importada · falta ${n.existenteFalta}` : "já importada"}</span>}
        <div className="ml-auto flex gap-1">
          {decisoes.map(([k, t]) => (
            <button key={k} onClick={() => altN(i, "decisao", k)} className="px-2.5 py-1 rounded-full text-[11px] font-semibold"
              style={{ background: n.decisao === k ? (k === "LANCAR" ? C.accent : C.navy) : "#fff", color: n.decisao === k ? "#fff" : C.sub, border: `1px solid ${C.line}` }}>{t}</button>
          ))}
          <button onClick={() => altN(i, "aberta", !n.aberta)} className="px-2 text-[11px]" style={{ color: C.sub }}>{n.aberta ? "fechar" : "abrir"}</button>
          {!ign && onGravar && <button onClick={onGravar} className="ml-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-white" style={{ background: C.green }} title="Grava só esta nota agora">Gravar esta</button>}
        </div>
      </div>
      {n.aberta && (
        <div className="p-4">
          {avisos.length > 0 && <div className="mb-3 p-2 rounded text-xs flex gap-2" style={{ background: C.yellowSoft, color: C.yellow }}><AlertTriangle size={14} className="shrink-0" /><div>{avisos.map((a, k) => <div key={k}>{a}</div>)}</div></div>}
          {["LANCAR", "REGISTRAR"].includes(n.decisao) && (
            <>
              {pdf && (
                <div className="grid gap-3 mb-3" style={{ gridTemplateColumns: "150px 110px 140px 150px 1fr" }}>
                  <Campo t="Tipo">
                    <select value={n.tipo} onChange={(e) => altN(i, "tipo", e.target.value)} className={inp} style={inpS}>
                      <option value="ENTRADA">Entrada (pagar)</option><option value="SAIDA">Saída (receber)</option>
                    </select></Campo>
                  <Campo t="Nº da nota"><input value={n.numero || ""} onChange={(e) => altN(i, "numero", e.target.value.replace(/\D/g, ""))} className={inp} style={inpS} /></Campo>
                  <Campo t="Emissão"><input type="date" value={n.emissao || ""} onChange={(e) => altN(i, "emissao", e.target.value)} className={inp} style={inpS} /></Campo>
                  <Campo t="Valor da nota"><Valor value={n.valor} onChange={(v) => altN(i, "valor", v)} width="100%" /></Campo>
                  <Campo t={`CNPJ/CPF do ${n.tipo === "SAIDA" ? "cliente" : "fornecedor"}`}><input value={fmtDoc(n.documento)} onChange={(e) => altN(i, "documento", e.target.value.replace(/\D/g, ""))} className={inp} style={inpS} /></Campo>
                </div>
              )}
              <div className="grid gap-3 mb-3" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <Campo t={n.modelo === "CT-e" ? "Transportadora" : n.tipo === "SAIDA" ? "Cliente" : "Fornecedor"}><input value={n.parceiro || ""} onChange={(e) => altN(i, "parceiro", e.target.value.toUpperCase())} className={inp} style={{ ...inpS, borderColor: n.parceiro ? C.line : C.yellow }} /></Campo>
                {n.decisao === "LANCAR" && <Campo t="Título da conta"><input value={n.titulo || ""} onChange={(e) => altN(i, "titulo", e.target.value.toUpperCase())} className={inp} style={inpS} /></Campo>}
              </div>
              {/* v874 — observação da NF: fica com ! amarela no movimento fiscal e nas contas a pagar/receber desta nota */}
              <Campo t="Observação da NF (opcional) — aparece como ! amarela nas listas">
                <textarea value={n.obsNf || ""} onChange={(e) => altN(i, "obsNf", e.target.value)} rows={2} placeholder="Ex.: conferir quantidade com o pedido de compra; pagar só depois da entrega…" className={inp} style={{ ...inpS, resize: "vertical", borderColor: n.obsNf ? C.yellow : undefined }} />
              </Campo>
              <div className="mb-3" />
            </>
          )}
          {n.decisao === "LANCAR" && (
            <>
              <Campo t={`Conta-caixa${n.rateioOrigem ? ` · sugerida: ${n.rateioOrigem.toLowerCase()}` : ""}`}>
                <Rateio contas={contas} valor={n.valor} value={n.rateio} onChange={(v) => altN(i, "rateio", v)} />
              </Campo>
              {n.parcelas.some((p) => p.marcado && p.situacao === "NOVA") && (
                <div className="mt-3 flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg text-xs" style={{ background: n.pagoVista ? C.greenSoft : C.panel2, border: `1px solid ${n.pagoVista ? C.green : C.line}` }}>
                  <label className="flex items-center gap-2 font-semibold cursor-pointer" style={{ color: n.pagoVista ? C.green : C.text }}>
                    <input type="checkbox" checked={!!n.pagoVista} onChange={(e) => altVista(i, { pagoVista: e.target.checked })} />
                    {n.tipo === "SAIDA" ? "Recebida à vista — importar e baixar" : "Paga à vista — importar e baixar"}
                  </label>
                  {n.pagoVista && <>
                    <span className="flex items-center gap-1.5" style={{ color: C.sub }}>Forma
                      <select value={n.formaPgto || ""} onChange={(e) => altVista(i, { formaPgto: e.target.value })} className="rounded px-2 py-1 text-xs" style={inpS}>
                        {Object.entries(FORMAS_PGTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select></span>
                    <span className="flex items-center gap-1.5" style={{ color: C.sub }}>Data do {n.tipo === "SAIDA" ? "recebimento" : "pagamento"}
                      <input type="date" value={n.dataPgto || ""} onChange={(e) => altVista(i, { dataPgto: e.target.value })} className="rounded px-2 py-1 text-xs" style={inpS} /></span>
                    <span style={{ color: C.green }}>as contas novas já entram baixadas</span>
                  </>}
                </div>
              )}
              <table className="w-full text-xs mt-3">
                <thead><tr style={{ color: C.sub }}><th /><th className="text-left px-2 py-1">Parcela</th><th className="text-left px-2 py-1">Vencimento</th><th className="text-right px-2 py-1">Valor</th><th className="text-left px-2 py-1">Situação</th></tr></thead>
                <tbody>{n.parcelas.map((p, pi) => (
                  <tr key={pi} style={{ borderTop: `1px solid ${C.line}`, opacity: p.marcado ? 1 : 0.5 }}>
                    <td className="px-2 py-1"><input type="checkbox" checked={!!p.marcado} onChange={(e) => altP(i, pi, { marcado: e.target.checked })} /></td>
                    <td className="px-2 py-1">{p.parcela}</td>
                    <td className="px-2 py-1">{p.situacao === "NOVA"
                      ? <input type="date" value={p.vencimento || ""} onChange={(e) => altP(i, pi, { vencimento: e.target.value, semVencimento: false, vencOrig: undefined })} className="rounded px-2 py-1 text-xs" style={{ ...inpS, borderColor: p.semVencimento ? C.yellow : C.line }} />
                      : dBR(p.vencimento)}</td>
                    <td className="px-2 py-1 text-right">{p.situacao === "NOVA" ? <Valor value={p.valor} onChange={(v) => altValor(i, pi, v)} /> : moeda(p.valor)}</td>
                    <td className="px-2 py-1 text-[11px]">
                      {p.situacao === "NOVA" && <span style={{ color: p.semVencimento ? C.yellow : C.green }}>{p.semVencimento ? "nota sem vencimento — confira a data" : n.pagoVista ? "conta nova · já baixada" : "conta nova"}</span>}
                      {p.situacao === "JA_LANCADA" && <span style={{ color: C.blue }}><Link2 size={11} className="inline" /> já lançada: {p.tituloDesc} — só anexa os arquivos</span>}
                      {p.situacao === "LIGAR" && <span style={{ color: C.blue }}><Link2 size={11} className="inline" /> parece com {p.tituloDesc} — liga e anexa
                        <button onClick={() => altP(i, pi, { situacao: "NOVA", tituloId: null })} className="ml-2 underline" style={{ color: C.accent }}>criar conta nova</button></span>}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
              {n.parcelas.length > 1 && (
                <div className="text-[11px] text-right mt-1" style={{ color: Math.abs(difP) > 0.009 ? C.red : C.sub }}>
                  Soma das parcelas {moeda(somaP)} de {moeda(totP)}{Math.abs(difP) > 0.009 ? ` · diferença ${moeda(difP)}` : " · confere"}
                </div>
              )}
            </>
          )}
          {n.modelo === "CT-e" && n.cte && n.decisao !== "IGNORAR" && <FreteConferencia n={n} />}
          {n.decisao === "REGISTRAR" && <div className="text-xs" style={{ color: C.sub }}>A nota fica registrada no movimento fiscal (com os arquivos), sem gerar conta.</div>}
          {n.tipo === "SAIDA" && Array.isArray(n.pedidosCandidatos) && n.decisao !== "IGNORAR" && <CasarPedidoNota n={n} i={i} altN={altN} />}
          {n.decisao === "COMPLETAR" && <div className="text-xs" style={{ color: C.sub }}>O {n.existenteFalta} entra no registro que já existe e é anexado às contas dele.</div>}
        </div>
      )}
    </div>
  );
}

/* =================================================================== */
/* DEMANDAS ADM                                                         */
/* =================================================================== */
const COLS = [["A_FAZER", "A fazer", C.blue], ["FAZENDO", "Em andamento", C.yellow], ["CONCLUIDA", "Concluídas", C.green]];

export function DemandasAdm({ user, master }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [modo, setModo] = useState("lista");
  const [ver, setVer] = useState("ABERTAS");
  const [editar, setEditar] = useState(null);     // {} nova | demanda
  const [concluir, setConcluir] = useState(null);
  const [abrir, setAbrir] = useState(null);

  const carregar = async () => { try { setD(await api(`/api/adm/demandas?u=${user.id}`)); } catch (e) { setErro(e.message); setD({ demandas: [], equipe: [] }); } };
  useEffect(() => { carregar(); }, []);

  const mudar = async (dm, status) => {
    if (status === "CONCLUIDA") { setConcluir(dm); return; }
    try { await api(`/api/adm/demandas/${dm.id}`, "PATCH", { usuarioId: user.id, status }); carregar(); } catch (e) { alerta(e.message); }
  };
  const excluir = async (dm) => {
    if (!(await confirmar(`Excluir a demanda "${dm.titulo}"?`))) return;
    try { await api(`/api/adm/demandas/${dm.id}`, "DELETE", { usuarioId: user.id }); setAbrir(null); carregar(); } catch (e) { alerta(e.message); }
  };
  const todas = d?.demandas || [];
  const lista = todas.filter((x) => ver === "TODAS" || (ver === "ABERTAS" ? x.status !== "CONCLUIDA" : x.status === "CONCLUIDA"));
  const hoje = hojeISO();
  const atrasadas = todas.filter((x) => x.status !== "CONCLUIDA" && x.prazo && x.prazo < hoje).length;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex-1 min-w-[260px]">
          <div className="text-lg font-bold" style={{ color: C.navy }}>Demandas ADM</div>
          <div className="text-xs" style={{ color: C.sub }}>
            {todas.filter((x) => x.status !== "CONCLUIDA").length} em aberto{atrasadas ? <span style={{ color: C.red }}> · {atrasadas} atrasada(s)</span> : ""} · {todas.filter((x) => x.status === "CONCLUIDA").length} concluída(s)
          </div>
        </div>
        <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
          {[["lista", List, "Lista"], ["quadro", Columns3, "Quadro"]].map(([k, I, t]) => (
            <button key={k} onClick={() => setModo(k)} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold" style={{ background: modo === k ? C.navy : C.panel, color: modo === k ? "#fff" : C.sub }}><I size={13} /> {t}</button>
          ))}
        </div>
        {master && <BtnP onClick={() => setEditar({})}><Plus size={15} /> Nova demanda</BtnP>}
      </div>
      {erro && <div className="mb-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!d && <Loader2 size={18} className="animate-spin" style={{ color: C.sub }} />}

      {d && modo === "lista" && (
        <div className="rounded-xl" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="flex gap-1 px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            {[["ABERTAS", "Em aberto"], ["CONCLUIDAS", "Concluídas"], ["TODAS", "Todas"]].map(([k, t]) => <Chip key={k} on={ver === k} onClick={() => setVer(k)}>{t}</Chip>)}
          </div>
          {COLS.filter(([k]) => lista.some((x) => x.status === k)).map(([k, t, cor]) => (
            <div key={k}>
              <div className="px-4 pt-3 pb-1 text-xs font-bold uppercase" style={{ color: cor }}>{t} · {lista.filter((x) => x.status === k).length}</div>
              {lista.filter((x) => x.status === k).map((x) => <LinhaDemanda key={x.id} x={x} hoje={hoje} onAbrir={() => setAbrir(x)} onMudar={mudar} user={user} onMudou={carregar} />)}
            </div>
          ))}
          {!lista.length && <div className="px-4 py-8 text-center text-xs" style={{ color: C.sub }}>{master ? "Nenhuma demanda aqui. Crie em Nova demanda." : "Nenhuma demanda para você."}</div>}
        </div>
      )}

      {d && modo === "quadro" && (
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(3, minmax(240px, 1fr))" }}>
          {COLS.map(([k, t, cor]) => {
            const col = todas.filter((x) => x.status === k);
            return (
              <div key={k} className="rounded-xl p-3" style={{ background: C.panel2 }}
                onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = Number(e.dataTransfer.getData("text/plain")); const dm = todas.find((x) => x.id === id); if (dm && dm.status !== k) mudar(dm, k); }}>
                <div className="flex items-center gap-2 mb-2 text-sm font-semibold"><span className="w-2 h-2 rounded-full" style={{ background: cor }} /> {t} <span style={{ color: C.sub }}>{col.length}</span></div>
                {col.map((x) => (
                  <div key={x.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", String(x.id))} onClick={() => setAbrir(x)}
                    className="rounded-lg p-3 mb-2 cursor-pointer hover:shadow" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                    <div className="text-sm font-semibold" style={{ textDecoration: x.status === "CONCLUIDA" ? "line-through" : "none" }}>{x.titulo}</div>
                    <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px]" style={{ color: C.sub }}>
                      {x.prioridade === "URGENTE" && <span className="px-1.5 rounded font-semibold" style={{ background: C.redSoft, color: C.red }}>URGENTE</span>}
                      <Prazo x={x} hoje={hoje} />
                      <span>{x.responsavelNome || "ADMINISTRATIVO"}</span>
                    </div>
                  </div>
                ))}
                {!col.length && <div className="text-[11px] text-center py-4" style={{ color: C.sub }}>arraste para cá</div>}
              </div>
            );
          })}
        </div>
      )}

      {editar && <DemandaModal user={user} dm={editar} equipe={d?.equipe || []} onClose={() => setEditar(null)} onOk={() => { setEditar(null); carregar(); }} />}
      {concluir && <ConcluirModal user={user} dm={concluir} onClose={() => setConcluir(null)} onOk={() => { setConcluir(null); setAbrir(null); carregar(); }} />}
      {abrir && (
        <Modal titulo={abrir.titulo} icone={Flag} onClose={() => setAbrir(null)} largura={560}
          rodape={<>
            {master && <button onClick={() => excluir(abrir)} className="mr-auto text-xs flex items-center gap-1" style={{ color: C.red }}><Trash2 size={13} /> Excluir</button>}
            {master && <button onClick={() => { setEditar(abrir); setAbrir(null); }} className="px-3 py-2 text-sm flex items-center gap-1" style={{ color: C.sub }}><Pencil size={13} /> Editar</button>}
            {abrir.status === "A_FAZER" && <button onClick={() => { mudar(abrir, "FAZENDO"); setAbrir(null); }} className="px-3 py-2 text-sm font-semibold" style={{ color: C.yellow }}>Iniciar</button>}
            {abrir.status !== "CONCLUIDA" ? <BtnP onClick={() => mudar(abrir, "CONCLUIDA")}><CheckCircle2 size={15} /> Concluir</BtnP>
              : <button onClick={() => { mudar(abrir, "A_FAZER"); setAbrir(null); }} className="px-3 py-2 text-sm font-semibold" style={{ color: C.sub }}>Reabrir</button>}
          </>}>
          <div className="flex flex-wrap gap-3 text-xs mb-3" style={{ color: C.sub }}>
            {abrir.prioridade === "URGENTE" && <span className="px-1.5 rounded font-semibold" style={{ background: C.redSoft, color: C.red }}>URGENTE</span>}
            <Prazo x={abrir} hoje={hoje} />
            <span>Responsável: <b style={{ color: C.text }}>{abrir.responsavelNome || "TODO O ADMINISTRATIVO"}</b></span>
            <span>Criada por {abrir.criadoPorNome} em {dBR(abrir.createdAt)}</span>
          </div>
          {abrir.tipo === "NF_DEVOLUCAO" && abrir.dados?.devolucao ? <NfDevolucaoInfo dm={abrir} /> : <div className="text-sm whitespace-pre-wrap mb-3">{abrir.descricao || <span style={{ color: C.sub }}>Sem descrição.</span>}</div>}   {/* v1086 */}
          <AcoesPedido user={user} dm={abrir} onMudou={async () => { const l = await api(`/api/adm/demandas?u=${user.id}`).catch(() => null); if (l) { setD(l); setAbrir((l.demandas || []).find((y) => y.id === abrir.id) || null); } }} />
          {abrir.cotacao && (
            <div className="rounded-lg p-3 text-sm mb-3" style={{ background: C.panel2 }}>
              <div className="text-[11px] font-semibold mb-1" style={{ color: C.sub }}>COTAÇÃO DE FRETE</div>
              <div>Valor: <b>{moeda(abrir.cotacao.valor)}</b> · Prazo: <b>{abrir.cotacao.prazo}</b></div>
              <div>Transportadoras: {abrir.cotacao.transportadoras}</div>
              {abrir.cotacao.temAnexo && <a href={`/api/adm/demandas/${abrir.id}?u=${user.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 mt-1 font-semibold" style={{ color: C.blue }}><FileText size={13} /> {abrir.cotacao.anexoNome || "cotação"}</a>}
            </div>
          )}
          {abrir.status === "CONCLUIDA" && (
            <div className="rounded-lg p-3 text-sm" style={{ background: C.greenSoft }}>
              <div className="text-[11px] font-semibold mb-1" style={{ color: C.green }}>RETORNO · {abrir.concluidaPorNome} em {dBR(abrir.concluidaEm)}</div>
              <div className="whitespace-pre-wrap">{abrir.retorno}</div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function Prazo({ x, hoje }) {
  if (!x.prazo) return <span>sem prazo</span>;
  const atras = x.status !== "CONCLUIDA" && x.prazo < hoje;
  const hj = x.prazo === hoje;
  return <span className="inline-flex items-center gap-0.5 font-semibold" style={{ color: atras ? C.red : hj ? C.green : C.sub }}><CalendarDays size={11} /> {hj ? "Hoje" : dBR(x.prazo)}{atras ? " · atrasada" : ""}</span>;
}

// v450 — tarefas do pedido: abrir o pedido (FATURAR), escolher a forma de entrega e criar a demanda de rota (PROGRAMAR ENTREGA)
const FORMAS_ENT = [["PROPRIA", "Própria"], ["TRANSPORTADORA", "Transportadora"], ["FRETEBRAS", "Fretebras"], ["RETIRADA", "Retirada"]];
const TIPOS_PED = ["FATURAR", "PROGRAMAR_ENTREGA", "ENTREGA_TRANSPORTADORA", "ENTREGA_FRETEBRAS", "PROGRAMAR_RETIRADA"];
const irPara = (detail) => window.dispatchEvent(new CustomEvent("ce:ir", { detail }));
export function AcoesPedido({ user, dm, compacto, onMudou }) {
  const [oc, setOc] = useState(false);
  if (!dm.pedidoNumero || !TIPOS_PED.includes(dm.tipo)) return null;
  const aberta = dm.status !== "CONCLUIDA";
  const forma = dm.dados?.forma || null;
  const criarRota = async () => {
    setOc(true);
    try { const r = await api(`/api/adm/demandas/${dm.id}?u=${user.id}&prefill=1`); irPara({ v: "rota", nova: r.nova }); } catch (e) { alerta(e.message); }
    setOc(false);
  };
  const escolher = async (f) => {
    setOc(true);
    try { await api(`/api/adm/demandas/${dm.id}`, "PATCH", { usuarioId: user.id, acao: "forma", forma: f }); onMudou?.(); } catch (e) { alerta(e.message); }
    setOc(false);
  };
  const btn = "px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 whitespace-nowrap";
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${compacto ? "" : "mb-3"}`} onClick={(e) => e.stopPropagation()}>
      <button onClick={() => irPara({ v: "pedido", numero: dm.pedidoNumero })} className={btn} style={{ background: dm.tipo === "FATURAR" ? C.accent : C.panel2, color: dm.tipo === "FATURAR" ? "#fff" : C.text }}>
        <FileText size={12} /> {dm.tipo === "FATURAR" && !compacto ? "Abrir pedido · Incluir faturamento" : `Pedido ${dm.pedidoNumero}`}</button>
      {aberta && dm.tipo === "PROGRAMAR_ENTREGA" && forma === "PROPRIA" && <button disabled={oc} onClick={criarRota} className={btn} style={{ background: C.navy, color: "#fff" }}>Criar demanda de rota</button>}
      {aberta && dm.tipo === "PROGRAMAR_ENTREGA" && !forma && !compacto && <>
        <span className="text-xs" style={{ color: C.sub }}>Forma de entrega:</span>
        {FORMAS_ENT.map(([k, t]) => <button key={k} disabled={oc} onClick={() => escolher(k)} className={btn} style={{ border: `1px solid ${C.line}`, color: C.text }}>{t}</button>)}
      </>}
      {aberta && dm.tipo === "PROGRAMAR_ENTREGA" && !forma && compacto && <span className="text-[11px] font-semibold" style={{ color: C.yellow }}>escolher forma</span>}
    </div>
  );
}

function LinhaDemanda({ x, hoje, onAbrir, onMudar, user, onMudou }) {
  const feita = x.status === "CONCLUIDA";
  return (
    <div className="flex items-center gap-3 px-4 py-2 hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}` }}>
      <button onClick={() => onMudar(x, feita ? "A_FAZER" : "CONCLUIDA")} title={feita ? "Reabrir" : "Concluir"} style={{ color: feita ? C.green : C.sub }}>
        {feita ? <CheckCircle2 size={18} /> : <Circle size={18} />}
      </button>
      <button onClick={onAbrir} className="flex-1 text-left text-sm" style={{ textDecoration: feita ? "line-through" : "none", color: feita ? C.sub : C.text }}>
        {x.titulo}{x.descricao && <span className="ml-2 text-xs" style={{ color: C.sub }}>· {x.descricao.slice(0, 80)}{x.descricao.length > 80 ? "…" : ""}</span>}
      </button>
      {x.prioridade === "URGENTE" && <span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: C.redSoft, color: C.red }}>URGENTE</span>}
      {user && <AcoesPedido user={user} dm={x} compacto onMudou={onMudou} />}
      <span className="text-xs w-40 truncate" style={{ color: C.sub }}>{x.responsavelNome || "ADMINISTRATIVO"}</span>
      <span className="text-xs w-28"><Prazo x={x} hoje={hoje} /></span>
      {x.status === "A_FAZER" && <button onClick={() => onMudar(x, "FAZENDO")} title="Iniciar" style={{ color: C.yellow }}><CirclePlay size={16} /></button>}
    </div>
  );
}

function DemandaModal({ user, dm, equipe, onClose, onOk }) {
  const [f, setF] = useState({ titulo: dm.titulo || "", descricao: dm.descricao || "", prazo: dm.prazo || "", prioridade: dm.prioridade || "NORMAL", responsavelId: dm.responsavelId || "" });
  const [st, setSt] = useState(false);
  const [erro, setErro] = useState("");
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const salvar = async () => {
    setSt(true); setErro("");
    try {
      const body = { usuarioId: user.id, ...f, responsavelId: f.responsavelId ? Number(f.responsavelId) : null };
      if (dm.id) await api(`/api/adm/demandas/${dm.id}`, "PATCH", body); else await api("/api/adm/demandas", "POST", body);
      onOk();
    } catch (e) { setErro(e.message); setSt(false); }
  };
  return (
    <Modal titulo={dm.id ? "Editar demanda" : "Nova demanda"} icone={Flag} onClose={onClose} largura={560}
      rodape={<><button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button><BtnP onClick={salvar} disabled={st || !f.titulo.trim()}>{st && <Loader2 size={14} className="animate-spin" />} Salvar</BtnP></>}>
      <div className="grid gap-3">
        <Campo t="O que precisa ser feito"><input autoFocus value={f.titulo} onChange={(e) => set("titulo", e.target.value.toUpperCase())} className={inp} style={inpS} /></Campo>
        <Campo t="Detalhes"><textarea value={f.descricao} onChange={(e) => set("descricao", e.target.value)} rows={4} className={inp} style={inpS} /></Campo>
        <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 150px 150px" }}>
          <Campo t="Responsável">
            <select value={f.responsavelId} onChange={(e) => set("responsavelId", e.target.value)} className={inp} style={inpS}>
              <option value="">Todo o administrativo</option>
              {equipe.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          </Campo>
          <Campo t="Prazo"><input type="date" value={f.prazo} onChange={(e) => set("prazo", e.target.value)} className={inp} style={inpS} /></Campo>
          <Campo t="Prioridade">
            <select value={f.prioridade} onChange={(e) => set("prioridade", e.target.value)} className={inp} style={inpS}>
              <option value="NORMAL">Normal</option><option value="URGENTE">Urgente</option>
            </select>
          </Campo>
        </div>
        {!equipe.length && <div className="text-xs" style={{ color: C.yellow }}>Nenhum usuário no setor ADMINISTRATIVO ainda — crie em Usuários para a auxiliar receber as demandas.</div>}
        {erro && <div className="p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      </div>
    </Modal>
  );
}

function ConcluirModal({ user, dm, onClose, onOk }) {
  const [ret, setRet] = useState(dm.retorno || "");
  const [st, setSt] = useState(false);
  const [erro, setErro] = useState("");
  const cotar = dm.tipo === "COTACAO_FRETE";   // v425 — cotação de frete
  const [cot, setCot] = useState({ valor: "", prazo: "", transportadoras: "", anexo: null, anexoNome: "", anexoMime: "" });
  const lerArq = (f) => { if (!f) return; const r = new FileReader(); r.onload = () => setCot((c) => ({ ...c, anexo: String(r.result).split(",")[1], anexoNome: f.name, anexoMime: f.type || "application/octet-stream" })); r.readAsDataURL(f); };
  const pronto = cotar ? !!(cot.anexo && cot.valor && cot.prazo.trim() && cot.transportadoras.trim()) : !!ret.trim();
  const ok = async () => {
    setSt(true); setErro("");
    try { await api(`/api/adm/demandas/${dm.id}`, "PATCH", { usuarioId: user.id, status: "CONCLUIDA", retorno: ret, ...(cotar ? { cotacao: cot } : {}) }); onOk(); }
    catch (e) { setErro(e.message); setSt(false); }
  };
  if (cotar) return (
    <Modal titulo={`Concluir: ${dm.titulo}`} icone={CheckCircle2} onClose={onClose} largura={560}
      rodape={<><button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button><BtnP onClick={ok} disabled={st || !pronto}>{st && <Loader2 size={14} className="animate-spin" />} Concluir cotação</BtnP></>}>
      <div className="grid gap-3">
        <Campo t="Documento da cotação (PDF ou imagem)">
          <label className="flex items-center gap-2 px-3 py-2 rounded cursor-pointer text-sm" style={{ border: `1px dashed ${cot.anexo ? C.green : C.line}`, color: cot.anexo ? C.green : C.sub }}>
            <Upload size={15} /> {cot.anexoNome || "Escolher arquivo"}
            <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => lerArq(e.target.files?.[0])} />
          </label>
        </Campo>
        <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <Campo t="Valor do frete (R$)"><input value={cot.valor} onChange={(e) => setCot({ ...cot, valor: e.target.value })} inputMode="decimal" className={inp} style={inpS} /></Campo>
          <Campo t="Prazo de entrega"><input value={cot.prazo} onChange={(e) => setCot({ ...cot, prazo: e.target.value })} placeholder="ex.: 3 dias úteis" className={inp} style={inpS} /></Campo>
        </div>
        <Campo t="Transportadoras cotadas"><textarea value={cot.transportadoras} onChange={(e) => setCot({ ...cot, transportadoras: e.target.value })} rows={2} placeholder="ex.: Braspress R$ 320 · Jamef R$ 290 (escolhida)" className={inp} style={inpS} /></Campo>
        <Campo t="Observação (opcional)"><textarea value={ret} onChange={(e) => setRet(e.target.value)} rows={2} className={inp} style={inpS} /></Campo>
        {erro && <div className="p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      </div>
    </Modal>
  );
  return (
    <Modal titulo={`Concluir: ${dm.titulo}`} icone={CheckCircle2} onClose={onClose} largura={520}
      rodape={<><button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button><BtnP onClick={ok} disabled={st || !ret.trim()}>{st && <Loader2 size={14} className="animate-spin" />} Concluir</BtnP></>}>
      <Campo t="Retorno: o que foi feito (o financeiro recebe esta mensagem)"><textarea autoFocus value={ret} onChange={(e) => setRet(e.target.value)} rows={4} className={inp} style={inpS} /></Campo>
      {erro && <div className="mt-2 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* =================================================================== */
/* LOGÍSTICA › ROTA                                                     */
/* =================================================================== */
export function Rota() {
  return (
    <div className="rounded-2xl p-8 text-center" style={{ background: C.panel, border: `1px dashed ${C.line}` }}>
      <IcoRota size={34} style={{ color: C.accent }} className="mx-auto" />
      <div className="text-lg font-bold mt-2" style={{ color: C.navy }}>Rota</div>
      <div className="text-sm mt-1" style={{ color: C.sub }}>Em construção — aqui vão entrar as rotas de entrega e coleta (motorista, paradas, pedidos e retorno).</div>
      <div className="inline-flex items-center gap-1 text-xs mt-3 px-3 py-1 rounded-full" style={{ background: C.panel2, color: C.sub }}><Truck size={13} /> próximas demandas da logística</div>
    </div>
  );
}

// v1086 — demanda do ADM: emitir NF de devolução ao fornecedor (dados da NF de origem, emitente, itens e arquivos)
function NfDevolucaoInfo({ dm }) {
  const d = dm.dados || {};
  const [copiou, setCopiou] = useState("");
  const brl = (v) => `R$ ${(Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const copiar = async (t, k) => { try { await navigator.clipboard.writeText(t); } catch { const x = document.createElement("textarea"); x.value = t; document.body.appendChild(x); x.select(); document.execCommand("copy"); x.remove(); } setCopiou(k); setTimeout(() => setCopiou(""), 1500); };
  const Cp = ({ t, k }) => t ? <button onClick={() => copiar(String(t), k)} className="text-[11px] px-1.5 py-0.5 rounded ml-1" style={{ border: `1px solid ${C.line}`, color: copiou === k ? C.green : C.sub }}>{copiou === k ? "copiado" : "copiar"}</button> : null;
  const Linha = ({ r, v, k }) => <div className="flex items-center gap-1 text-sm py-0.5"><span className="w-40 shrink-0 text-xs" style={{ color: C.sub }}>{r}</span><span className="font-semibold break-all" style={{ color: C.text }}>{v || "—"}</span><Cp t={v} k={k} /></div>;
  return (
    <div className="mb-3 rounded-lg p-3" style={{ background: C.panel2 }}>
      <div className="text-xs font-bold uppercase tracking-wide mb-1" style={{ color: C.sub }}>NF de origem (do fornecedor)</div>
      <Linha r="Chave de acesso" v={d.chave} k="chave" />
      <Linha r="Número / série" v={`${d.nfNumero || "—"}${d.nfSerie ? ` / ${d.nfSerie}` : ""}`} k="num" />
      <Linha r="Emissão · valor" v={`${d.nfEmissao ? d.nfEmissao.split("-").reverse().join("/") : "—"} · ${brl(d.nfValor)}`} k="em" />
      <div className="flex gap-2 my-2">
        {d.temXml && <a href={`/api/compras/oc/nf?id=${d.nfId}&arq=xml`} download className="text-xs px-2.5 py-1 rounded font-semibold" style={{ background: C.navy, color: "#fff" }}>XML da NF</a>}
        {d.temPdf && <a href={`/api/compras/oc/nf?id=${d.nfId}&arq=pdf`} download className="text-xs px-2.5 py-1 rounded font-semibold" style={{ background: C.navy, color: "#fff" }}>PDF (DANFE)</a>}
        {!d.temXml && !d.temPdf && <span className="text-xs" style={{ color: C.yellow }}>NF sem arquivo anexado na OC.</span>}
      </div>
      <div className="text-xs font-bold uppercase tracking-wide mt-2 mb-1" style={{ color: C.sub }}>Destinatário da devolução (fornecedor)</div>
      <Linha r="Razão social" v={d.emitente?.razaoSocial} k="rz" />
      <Linha r="CNPJ" v={d.emitente?.cnpj} k="cnpj" />
      <Linha r="Inscrição estadual" v={d.emitente?.ie} k="ie" />
      <Linha r="Endereço" v={d.emitente?.endereco} k="end" />
      <div className="text-xs font-bold uppercase tracking-wide mt-2 mb-1" style={{ color: C.sub }}>Natureza e CFOP sugeridos</div>
      <Linha r="Natureza da operação" v={d.natureza} k="nat" />
      <Linha r="CFOP" v={d.cfopSugerido} k="cfop" />
      <div className="text-xs font-bold uppercase tracking-wide mt-2 mb-1" style={{ color: C.sub }}>Itens a devolver</div>
      <div className="overflow-auto"><table className="w-full text-xs" style={{ minWidth: 620 }}>
        <thead><tr style={{ color: C.sub }} className="text-left"><th className="py-1">Item da NF</th><th>Produto</th><th>NCM</th><th>CFOP NF</th><th className="text-right">Qtd.</th><th className="text-right">Unit.</th><th className="text-right">Total</th></tr></thead>
        <tbody>{(d.itens || []).map((i, k) => <tr key={k} style={{ borderTop: `1px solid ${C.line}` }}><td className="py-1">{i.itemNf || "—"}</td><td>{i.nome}{i.codigo ? ` (${i.codigo})` : ""}</td><td>{i.ncm || "—"}</td><td>{i.cfopNf || "—"}</td>
          <td className="text-right">{String(i.quantidade).replace(".", ",")} {String(i.unidade || "").toLowerCase()}</td><td className="text-right">{brl(i.valorUnitario)}</td><td className="text-right font-semibold">{brl(i.total)}</td></tr>)}</tbody>
      </table></div>
      <div className="text-sm font-bold text-right mt-1" style={{ color: C.navy }}>Total da devolução {brl(d.total)}</div>
      <div className="text-xs mt-2" style={{ color: C.text }}><b>Motivo:</b> {d.motivo}</div>
      <div className="text-xs mt-1" style={{ color: C.sub }}>{d.ocNumero} · ao concluir, escreva no retorno o número da NF de devolução emitida.</div>
    </div>
  );
}

// v1446 — sugestão #118: NFs emitidas contra a Meridian na SEFAZ (Distribuição DF-e) — pergunta se importa cada uma
function NfsContraMeridian({ user, onImportar }) {
  const [d, setD] = useState(null);
  const [st, setSt] = useState("");
  const [aberto, setAberto] = useState(false);
  const ler = () => fetch(`/api/fiscal/dfe?u=${user.id}`, { cache: "no-store" }).then((r) => r.json()).then(setD).catch(() => setD({ docs: [], erro: true }));
  useEffect(() => { ler(); }, []);
  const post = (corpo) => fetch("/api/fiscal/dfe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then((r) => r.json());
  const buscar = async () => { setSt("Consultando a SEFAZ…"); const r = await post({ acao: "buscar" }).catch((e) => ({ error: e.message })); setSt(""); if (r.error) return alerta(r.error); setD(r);
    const b = r.busca || {}; alerta(b.pulou ? (b.motivo || "Consulta recente: nada novo.") : b.ok ? `${b.novas || 0} NF(s) nova(s).` : `A SEFAZ não respondeu como esperado: ${b.erro || [b.cStat, b.xMotivo].filter(Boolean).join(" · ")}`); };
  // v1611 — NF que ainda não veio pela fila: busca direto pela chave de acesso
  const porChave = async () => {
    const ch = await perguntar("Cole a chave de acesso da NF (44 dígitos):", "");
    if (ch == null || !String(ch).trim()) return;
    if (String(ch).replace(/\D/g, "").length !== 44) return alerta("A chave de acesso tem 44 dígitos.");
    setSt("Buscando a NF pela chave…");
    const r = await post({ acao: "chave", chave: ch }).catch((e) => ({ error: e.message })); setSt("");
    if (r.docs) setD(r);
    if (r.error) return alerta(r.error);
    if (r.id) setAberto(true);
    alerta(r.msg);
  };
  const importar = async (x) => {
    setSt(`Baixando o XML da NF ${x.numero || ""}…`);
    const r = await post({ acao: "importar", id: x.id }).catch((e) => ({ error: e.message })); setSt("");
    if (r.error) return alerta(r.error);
    if (r.aguardar) { ler(); return alerta(r.msg); }
    onImportar([new File([r.xml], r.nome, { type: "text/xml" })]);
  };
  // v1524 — rejeitar na SEFAZ (manifestação do destinatário)
  const rejeitarNf = async (x) => {
    if (x.tipo === "CTE") {   // v1559 — o tomador não cancela CT-e: registra o desacordo e o emitente cancela/anula
      const just = await perguntar(`CT-e ${x.numero || ""} de ${x.emitente || x.cnpjEmit} (${x.valor != null ? moeda(x.valor) : ""}): o tomador não pode cancelar, mas registra na SEFAZ a "Prestação do serviço em desacordo" para o emitente cancelar. Motivo (mín. 15 caracteres):`, "SERVICO NAO CONTRATADO PELA MERIDIAN");
      if (just == null) return;
      if (String(just).trim().length < 15) return alerta("O motivo precisa ter pelo menos 15 caracteres.");
      setSt(`Registrando o desacordo do CT-e ${x.numero || ""}…`);
      const r = await post({ acao: "rejeitar", id: x.id, justificativa: just }).catch((e) => ({ error: e.message })); setSt("");
      if (r.error) return alerta(r.error);
      alerta(r.msg); return ler();
    }
    const tipo = await escolher(`Rejeitar na SEFAZ a NF ${x.numero || ""} de ${x.emitente || x.cnpjEmit} (${x.valor != null ? moeda(x.valor) : ""})? Fica registrado no Ambiente Nacional em nome da Meridian e não dá para desfazer.`,
      [{ valor: "DESCONHECIMENTO", texto: "Desconhecimento da operação — não reconheço essa compra" }, { valor: "NAO_REALIZADA", texto: "Operação não realizada — compra cancelada, devolvida ou mercadoria não recebida" }]);
    if (!tipo) return;
    let justificativa = null;
    if (tipo === "NAO_REALIZADA") {
      justificativa = await perguntar("Justificativa (mínimo 15 caracteres), vai para a SEFAZ:", "MERCADORIA NAO RECEBIDA");
      if (justificativa == null) return;
      if (String(justificativa).trim().length < 15) return alerta("A justificativa precisa ter pelo menos 15 caracteres.");
    }
    setSt(`Registrando na SEFAZ a rejeição da NF ${x.numero || ""}…`);
    const r = await post({ acao: "rejeitar", id: x.id, tipo, justificativa }).catch((e) => ({ error: e.message })); setSt("");
    if (r.error) return alerta(r.error);
    alerta(r.msg); ler();
  };
  const ignorarNf = async (x) => { if (!(await confirmar(`Ignorar a NF ${x.numero || ""} de ${x.emitente || x.cnpjEmit}? Ela sai desta lista (não entra no movimento fiscal).`))) return; await post({ acao: "ignorar", id: x.id }); ler(); };
  const docs = d?.docs || [];
  // v1553 — seleção de várias NFs: importar, ignorar ou rejeitar em lote
  const [sel, setSel] = useState(() => new Set());
  const escolhidas = docs.filter((x) => sel.has(x.id));
  const tog = (id) => setSel((o) => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const todas = docs.length > 0 && docs.every((x) => sel.has(x.id));
  const loteImportar = async () => {
    const l = escolhidas.filter((x) => x.situacaoSefaz !== "3"); if (!l.length) return;
    const files = [], esperando = [], erros = [];
    for (const [i, x] of l.entries()) {
      setSt(`Baixando o XML ${i + 1}/${l.length} (NF ${x.numero || ""})…`);
      const r = await post({ acao: "importar", id: x.id }).catch((e) => ({ error: e.message }));
      if (r.error) erros.push(`NF ${x.numero}: ${r.error}`); else if (r.aguardar) esperando.push(x.numero); else files.push(new File([r.xml], r.nome, { type: "text/xml" }));
    }
    setSt(""); setSel(new Set());
    if (esperando.length || erros.length) await alerta([esperando.length ? `Aguardando o XML completo da SEFAZ (ciência dada): NF ${esperando.join(", ")}.` : "", ...erros].filter(Boolean).join("\n"));
    if (files.length) onImportar(files); else ler();
  };
  const loteIgnorar = async () => {
    if (!escolhidas.length || !(await confirmar(`Ignorar ${escolhidas.length} NF(s)? Elas saem desta lista (não entram no movimento fiscal).`))) return;
    for (const [i, x] of escolhidas.entries()) { setSt(`Ignorando ${i + 1}/${escolhidas.length}…`); await post({ acao: "ignorar", id: x.id }).catch(() => null); }
    setSt(""); setSel(new Set()); ler();
  };
  const loteRejeitar = async () => {
    const l = escolhidas.filter((x) => x.situacaoSefaz !== "3"); if (!l.length) return;
    const tipo = await escolher(`Rejeitar na SEFAZ ${l.length} NF(s) (${moeda(l.reduce((a, x) => a + (Number(x.valor) || 0), 0))})? Fica registrado no Ambiente Nacional em nome da Meridian e não dá para desfazer.`,
      [{ valor: "DESCONHECIMENTO", texto: "Desconhecimento da operação — não reconheço essas compras" }, { valor: "NAO_REALIZADA", texto: "Operação não realizada — compras canceladas, devolvidas ou mercadoria não recebida" }]);
    if (!tipo) return;
    let justificativa = null;
    if (tipo === "NAO_REALIZADA") {
      justificativa = await perguntar("Justificativa (mínimo 15 caracteres), vai para a SEFAZ em todas:", "MERCADORIA NAO RECEBIDA");
      if (justificativa == null) return;
      if (String(justificativa).trim().length < 15) return alerta("A justificativa precisa ter pelo menos 15 caracteres.");
    }
    const ok = [], erros = [];
    for (const [i, x] of l.entries()) {
      setSt(`Rejeitando na SEFAZ ${i + 1}/${l.length} (NF ${x.numero || ""})…`);
      const r = await post({ acao: "rejeitar", id: x.id, tipo, justificativa }).catch((e) => ({ error: e.message }));
      if (r.error) erros.push(`NF ${x.numero}: ${r.error}`); else ok.push(x.numero);
    }
    setSt(""); setSel(new Set());
    alerta([ok.length ? `Rejeitada(s) na SEFAZ: NF ${ok.join(", ")}.` : "", ...erros].filter(Boolean).join("\n")); ler();
  };
  const cfg = d?.config;
  return (
    <div className="rounded-xl mb-4" style={{ border: `1px solid ${docs.length ? C.accent : C.line}`, background: "#fff" }}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <b className="text-sm" style={{ color: C.navy }}>NFs e CT-e emitidos contra a Meridian (SEFAZ)</b>
        {d == null ? <Loader2 size={13} className="animate-spin" style={{ color: C.sub }} />
          : <span className="text-xs px-2 py-0.5 rounded-full font-semibold" style={{ background: docs.length ? C.accent : "#F1F3F6", color: docs.length ? "#fff" : C.sub }}>{docs.length} para decidir</span>}
        <span className="text-[11px]" style={{ color: C.sub }}>{cfg?.em ? `consultado ${new Date(cfg.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "ainda não consultado"}{cfg?.erro ? ` · erro: ${cfg.erro}` : ""} · consulta sozinho 1x por dia</span>
        <div className="flex-1" />
        {st && <span className="text-xs flex items-center gap-1" style={{ color: C.sub }}><Loader2 size={12} className="animate-spin" /> {st}</span>}
        <button onClick={buscar} disabled={!!st} className="px-2.5 py-1 rounded text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy }}>Buscar agora</button>
        <button onClick={porChave} disabled={!!st} className="px-2.5 py-1 rounded text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy }} title="NF que ainda não apareceu: busca direto na SEFAZ pela chave de acesso">Buscar pela chave</button>
        {docs.length > 0 && <button onClick={() => setAberto((x) => !x)} className="px-2.5 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}>{aberto ? "Fechar" : "Ver e importar"}</button>}
      </div>
      {aberto && docs.length > 0 && <div className="overflow-x-auto" style={{ borderTop: `1px solid ${C.line}` }}>
        {escolhidas.length > 0 && <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-xs" style={{ background: C.panel2 }}>
          <b style={{ color: C.navy }}>{escolhidas.length} selecionada(s) · {moeda(escolhidas.reduce((a, x) => a + (Number(x.valor) || 0), 0))}</b>
          <button onClick={loteImportar} disabled={!!st} className="px-2.5 py-1 rounded font-semibold" style={{ background: C.accent, color: "#fff" }}>Importar selecionadas</button>
          <button onClick={loteIgnorar} disabled={!!st} className="px-2.5 py-1 rounded font-semibold" style={{ border: `1px solid ${C.line}`, color: C.sub, background: "#fff" }}>Ignorar selecionadas</button>
          <button onClick={loteRejeitar} disabled={!!st} className="px-2.5 py-1 rounded font-semibold" style={{ border: `1px solid ${C.red}`, color: C.red, background: "#fff" }}>Rejeitar selecionadas</button>
          <button onClick={() => setSel(new Set())} className="underline" style={{ color: C.sub }}>limpar seleção</button>
        </div>}
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub }}><th className="pl-3 py-2 w-6"><input type="checkbox" checked={todas} onChange={() => setSel(todas ? new Set() : new Set(docs.map((x) => x.id)))} title="Selecionar todas" /></th><th className="px-3 py-2 text-left">Emissão</th><th className="px-3 py-2 text-left">NF</th><th className="px-3 py-2 text-left">Emitente</th><th className="px-3 py-2 text-right">Valor</th><th className="px-3 py-2 text-left">Situação</th><th /></tr></thead>
          <tbody>{docs.map((x) => (
            <tr key={x.id} style={{ borderTop: `1px solid ${C.line}`, background: sel.has(x.id) ? "#FFF7ED" : undefined }}>
              <td className="pl-3 py-1.5"><input type="checkbox" checked={sel.has(x.id)} onChange={() => tog(x.id)} /></td>
              <td className="px-3 py-1.5 whitespace-nowrap">{x.emissao ? new Date(x.emissao).toLocaleDateString("pt-BR") : "—"}</td>
              <td className="px-3 py-1.5 whitespace-nowrap font-semibold">{x.tipo === "CTE" && <span className="mr-1 px-1.5 rounded text-[10px]" style={{ background: C.navy, color: "#fff" }}>CT-e</span>}{x.numero || "—"}</td>
              <td className="px-3 py-1.5">{x.emitente || "—"} <span style={{ color: C.sub }}>{x.cnpjEmit || ""}</span></td>
              <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap">{x.valor != null ? moeda(x.valor) : "—"}</td>
              <td className="px-3 py-1.5 whitespace-nowrap" style={{ color: x.situacaoSefaz === "3" ? C.red : C.sub }}>{x.situacaoSefaz === "3" ? "cancelada na SEFAZ" : x.situacaoSefaz === "2" ? "denegada" : x.situacao === "CIENCIA" ? "ciência dada · aguardando XML" : x.tipo === "NFE" ? "XML completo" : "resumo"}</td>
              <td className="px-3 py-1.5 text-right whitespace-nowrap">
                <button onClick={() => importar(x)} disabled={!!st || x.situacaoSefaz === "3"} className="px-2 py-0.5 rounded font-semibold mr-1" style={{ background: C.accent, color: "#fff", opacity: x.situacaoSefaz === "3" ? 0.4 : 1 }}>Importar</button>
                <button onClick={() => ignorarNf(x)} disabled={!!st} className="px-2 py-0.5 rounded font-semibold mr-1" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Ignorar</button>
                <button onClick={() => rejeitarNf(x)} disabled={!!st || x.situacaoSefaz === "3"} title="Manifestação do destinatário na SEFAZ: desconhecimento ou operação não realizada" className="px-2 py-0.5 rounded font-semibold" style={{ border: `1px solid ${C.red}`, color: C.red, opacity: x.situacaoSefaz === "3" ? 0.4 : 1 }}>Rejeitar</button>
              </td>
            </tr>))}</tbody>
        </table>
      </div>}
    </div>
  );
}
