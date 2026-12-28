"use client";
// v186 — Contas a receber › Antecipações: títulos antecipados (por título ou por contrato), % antecipado,
// liquidação (cliente pagou quem antecipou) e contrato de origem (o "A" amarelo).
import BotaoDia from "./botaoDia";   // v1567
import InfoOcorrencias from "./ocorrencias";   // v1770
import React, { useState, useEffect, useMemo } from "react";
import { X, Loader2, Search, CheckCircle2, Undo2, AlertTriangle, FileText, Plus, ChevronDown, ChevronRight, Download, Percent, FileSpreadsheet, ArrowLeftCircle, Plus as Mais, Trash2 } from "lucide-react";
import { alerta, confirmar } from "./dialogo";   // v424 — popups do sistema

const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC",
  text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", amarelo: "#F5B800", red: "#D92D20", redSoft: "#FDECEA",
  navy: "#001E41", roxo: "#3D6799", roxoSoft: "#EEF3FB",
};
export const FORMAS_ANT = { BRADESCO: "Bradesco", AZUL_CAPITAL: "Factoring Azul Capital", PORTAL_PROPRIO: "Portal próprio" };
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moeda = (v) => "R$ " + brl(v);
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fimDoMes = (iso) => { const [a, m] = iso.split("-").map(Number); return `${iso.slice(0, 7)}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`; };
const somaDias = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); const x = new Date(a, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const lerNum = (s) => { const t = String(s ?? "").trim().replace(/\s|R\$/g, ""); if (!t) return null; const x = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t; const v = Number(x); return Number.isFinite(v) ? v : null; };
const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.readAsDataURL(file); });
const api = async (url, method = "GET", body) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Erro");
  return d;
};
// v187 — exporta para Excel as contas que estão na tela (na ordem da tela)
export async function exportarExcel(user, ids, titulo, nome) {
  if (!ids.length) { alerta("Nenhuma conta na tela para exportar."); return; }
  const r = await fetch("/api/fin/titulos/xlsx", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ids, titulo, nome }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); alerta(j.error || "Erro ao gerar o Excel."); return; }
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a"); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function BotaoExcel({ onClick }) {
  const [x, setX] = useState(false);
  return (
    <button onClick={async () => { setX(true); try { await onClick(); } finally { setX(false); } }} disabled={x} title="Exportar para Excel as contas que estão na tela, com todas as informações de cada lançamento"
      className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold disabled:opacity-60" style={{ background: "#E7F6EE", color: "#12A150", border: "1px solid #12A15055" }}>
      {x ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />} Excel
    </button>
  );
}
const inpS = { background: C.panel, border: `1px solid ${C.line}`, color: C.text };

// situação do antecipado (vinda do servidor em sitAnt, ou calculada pelos campos)
export function sitAntecipado(t) {
  // v546 — pago (cliente pagou) · recompra solicitada · recomprado (aguarda o cliente) · a vencer · vencido
  const k = t.sitAnt || (t.cobranca === "RECOMPRADO" ? (t.status === "PAGO" ? "LIQUIDADO" : "RECOMPRADO") : t.liquidadoEm ? (t.liquidacao === "RECOMPRA" ? "RECOMPRADO" : "LIQUIDADO") : t.recompraId ? "COBRADO" : t.vencimento < hojeISO() ? "VENCIDO" : "A_VENCER");
  // v1740 — portal próprio do cliente: a baixa é o crédito no extrato, não o vencimento do título
  if (t.antecipadoForma === "PORTAL_PROPRIO" && ["A_VENCER", "VENCIDO"].includes(k)) {
    const lim = t.antecipadoEm ? new Date(Date.parse(`${String(t.antecipadoEm).slice(0, 10)}T00:00:00Z`) + 7 * 864e5).toISOString().slice(0, 10) : null;
    return lim && lim < hojeISO() ? { k, t: "Crédito do portal não achado no extrato", c: C.red, bg: C.redSoft } : { k, t: "Antecipado — aguarda crédito no extrato", c: C.yellow, bg: C.yellowSoft };
  }
  const dPago = t.cobranca === "RECOMPRADO" ? t.dataPagamento : t.liquidadoEm;
  return {
    A_VENCER: { k, t: "A vencer", c: C.yellow, bg: C.yellowSoft },
    VENCIDO: { k, t: "Vencido — aguarda relatório do banco", c: C.red, bg: C.redSoft },
    COBRADO: { k, t: "Em aberto · aguarda cliente (recompra lançada)", c: C.red, bg: C.redSoft },
    LIQUIDADO: { k, t: `Pago pelo cliente${dPago ? ` ${dBR(dPago).slice(0, 5)}` : ""}`, c: C.green, bg: C.greenSoft },
    RECOMPRADO: { k, t: `Em aberto · aguarda cliente (recompra paga${t.liquidadoEm ? ` ${dBR(t.liquidadoEm).slice(0, 5)}` : ""})`, c: C.roxo, bg: C.roxoSoft },
  }[k];
}
export const ehAntecipado = (t) => t && (t.antecipadoForma || t.cobranca === "DESCONTADO");
export const antPendente = (t) => ehAntecipado(t) && t.status === "PAGO" && !t.liquidadoEm;
const aguardaCliente = (t) => antPendente(t) || (t.cobranca === "RECOMPRADO" && t.status === "ABERTO");   // v546

/* v189 — seta vermelha: recomprar o título antecipado (conta a pagar 2 dias úteis antes do vencimento) */
export function BotaoRecompra({ t, user, onFeito }) {
  const [aberto, setAberto] = useState(false);
  if (!antPendente(t) || t.recompraId) return null;
  return (
    <>
      <button onClick={(e) => { e.stopPropagation(); setAberto(true); }} title="Recomprar: criar conta a pagar 2 dias úteis antes do vencimento (título que não deveria ter sido antecipado)"
        className="mr-2" style={{ color: C.red }}><ArrowLeftCircle size={15} /></button>
      {aberto && <RecompraModal t={t} user={user} onClose={() => setAberto(false)} onOk={(m) => { setAberto(false); onFeito && onFeito(m); }} />}
    </>
  );
}
function RecompraModal({ t, user, onClose, onOk }) {
  const [motivo, setMotivo] = useState("TÍTULO CANCELADO ENVIADO AO BANCO POR ERRO");
  const [erro, setErro] = useState("");
  const [s, setS] = useState(false);
  const ir = async () => {
    setS(true); setErro("");
    try { const r = await api("/api/fin/antecipacao", "POST", { usuarioId: user.id, acao: "recomprar", id: t.id, motivo }); onOk(`Conta a pagar de recompra criada: ${moeda(r.valor)} vencendo ${dBR(r.vencimento)}.`); }
    catch (e) { setErro(e.message); setS(false); }
  };
  return (
    <Modal titulo="Recomprar título antecipado" onClose={onClose} largura={520}
      rodape={<><button onClick={onClose} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Cancelar</button>
        <button onClick={ir} disabled={s} className="ce-bt ce-bt-p ce-bt-r flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.red, color: "#fff" }}>{s && <Loader2 size={14} className="animate-spin" />} Criar conta a pagar</button></>}>
      <div className="text-sm font-semibold" style={{ color: C.navy }}>{t.titulo} · {t.parceiro}</div>
      <div className="text-xs mb-3" style={{ color: C.sub }}>{moeda(t.valor)} · vence {dBR(t.vencimento)} · {FORMAS_ANT[t.antecipadoForma] || "Bradesco"}</div>
      <div className="text-xs mb-3 px-3 py-2 rounded-lg" style={{ background: C.redSoft, color: C.red }}>Cria uma conta a pagar com os dados deste título, vencendo 2 dias úteis antes do vencimento original. A conta a receber não muda: continua em aberto até o cliente pagar (se a nota foi cancelada, cancele a conta).</div>
      <label className="text-xs" style={{ color: C.sub }}>Motivo
        <input value={motivo} onChange={(e) => setMotivo(e.target.value.toUpperCase())} className="block w-full rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
      {erro && <div className="mt-2 text-xs" style={{ color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* v189 — OBS: observações do lançamento, visíveis na lista */
export function Notas({ t }) {
  const l = Array.isArray(t?.notas) ? t.notas : [];
  if (!l.length) return null;
  return <div className="mt-0.5">{l.map((x, i) => (
    <div key={i} className="flex items-start gap-1 px-1.5 py-0.5 mb-0.5 rounded" style={{ background: C.yellowSoft, color: C.text }}>
      <span className="font-bold text-[9px] mt-px" style={{ color: C.yellow }}>OBS</span>
      <span>{x.texto} <span style={{ color: C.sub }}>· {(x.por || "").split(" ")[0]} {x.em ? new Date(x.em).toLocaleDateString("pt-BR") : ""}</span></span>
    </div>
  ))}</div>;
}
export function BotaoObs({ t, user, onFeito }) {
  const [aberto, setAberto] = useState(false);
  const n = Array.isArray(t.notas) ? t.notas.length : 0;
  return (
    <>
      <button onClick={(e) => { e.stopPropagation(); setAberto(true); }} title="OBS — observações deste lançamento" className="mr-2 inline-flex items-center" style={{ color: n ? C.yellow : C.sub }}>
        <Mais size={15} />{n > 0 && <span className="text-[9px] font-bold">{n}</span>}
      </button>
      {aberto && <ObsModal t={t} user={user} onClose={() => setAberto(false)} onFeito={() => { setAberto(false); onFeito && onFeito(); }} />}
    </>
  );
}
function ObsModal({ t, user, onClose, onFeito }) {
  const [texto, setTexto] = useState("");
  const [notas, setNotas] = useState(Array.isArray(t.notas) ? t.notas : []);
  const [erro, setErro] = useState("");
  const [s, setS] = useState(false);
  const enviar = async (acao, extra) => {
    setS(true); setErro("");
    try { const r = await api(`/api/fin/titulos/${t.id}`, "PATCH", { usuarioId: user.id, acao, ...extra }); setNotas(r.notas || []); setTexto(""); return true; }
    catch (e) { setErro(e.message); return false; } finally { setS(false); }
  };
  return (
    <Modal titulo={`OBS · ${t.titulo}`} onClose={onFeito} largura={520}
      rodape={<><button onClick={onFeito} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Fechar</button>
        <button disabled={s || !texto.trim()} onClick={async () => { if (await enviar("nota", { texto })) onFeito(); }} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50" style={{ background: C.accent, color: "#fff" }}>{s && <Loader2 size={14} className="animate-spin" />} Salvar OBS</button></>}>
      <div className="text-xs mb-2" style={{ color: C.sub }}>{t.parceiro} · {moeda(t.valor)} · vence {dBR(t.vencimento)}</div>
      {notas.map((x, i) => (
        <div key={i} className="flex items-start gap-2 px-2 py-1.5 mb-1 rounded-lg text-xs" style={{ background: C.yellowSoft }}>
          <div className="flex-1">{x.texto}<div style={{ color: C.sub }}>{x.por || "—"} · {x.em ? new Date(x.em).toLocaleString("pt-BR") : ""}</div></div>
          <button onClick={async () => (await confirmar("Apagar esta OBS?")) && enviar("nota-excluir", { indice: i })} title="Apagar" style={{ color: C.sub }}><Trash2 size={13} /></button>
        </div>
      ))}
      <textarea autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} placeholder="Escreva a observação…" className="w-full mt-2 rounded-lg px-3 py-2 text-sm outline-none" style={inpS} />
      {erro && <div className="mt-2 text-xs" style={{ color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* "A" amarelo — título antecipado; clicar abre o contrato */
export function MarcaA({ t, user }) {
  const [aberto, setAberto] = useState(false);
  if (!ehAntecipado(t)) return null;
  return (
    <>
      <span role="button" onClick={(e) => { e.stopPropagation(); e.preventDefault(); if (user) setAberto(true); }}
        title={`Antecipado (${FORMAS_ANT[t.antecipadoForma] || "Bradesco"}) — clique para ver o contrato`}
        className="inline-flex items-center justify-center mr-1 rounded-full text-[10px] font-extrabold align-middle shrink-0 cursor-pointer"
        style={{ width: 17, height: 17, background: C.amarelo, color: C.navy, border: `1px solid ${C.yellow}` }}>A</span>
      {aberto && <ContratoAntModal user={user} tituloId={t.id} onClose={() => setAberto(false)} />}
    </>
  );
}

function Modal({ titulo, onClose, children, largura = 760, rodape }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div className="rounded-2xl w-full flex flex-col" style={{ background: C.panel, maxWidth: largura, maxHeight: "92vh" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-bold" style={{ color: C.navy }}>{titulo}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {rodape && <div className="px-5 py-3 flex justify-end gap-2" style={{ borderTop: `1px solid ${C.line}` }}>{rodape}</div>}
      </div>
    </div>
  );
}
const Etq = ({ s }) => <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: s.c, background: s.bg }}>{s.t}</span>;

async function abrirPdf(user, id) {
  const r = await fetch(`/api/fin/antecipacao?u=${user.id}&acao=pdf&id=${id}`);
  if (!r.ok) { alerta("Contrato sem arquivo."); return; }
  const url = URL.createObjectURL(await r.blob());
  window.open(url, "_blank");
}

/* contrato que originou a antecipação */
export function ContratoAntModal({ user, tituloId, contratoId, onClose }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    api(`/api/fin/antecipacao?u=${user.id}&acao=contrato&${tituloId ? `titulo=${tituloId}` : `id=${contratoId}`}`).then(setD).catch((e) => setErro(e.message));
  }, [tituloId, contratoId]);
  const c = d?.contrato;
  return (
    <Modal titulo={c ? `Contrato ${c.contrato}` : "Contrato da antecipação"} onClose={onClose}
      rodape={<>{c?.temArquivo && <button onClick={() => abrirPdf(user, c.id)} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold" style={{ background: C.navy, color: "#fff" }}><Download size={14} /> Abrir contrato (PDF)</button>}
        <button onClick={onClose} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Fechar</button></>}>
      {erro && <div className="text-sm" style={{ color: C.red }}>{erro}</div>}
      {!d && !erro && <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Carregando…</div>}
      {d && (
        <>
          {!c && <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: C.yellowSoft, color: C.yellow }}><b>{FORMAS_ANT[d.forma] || d.forma}</b> · {d.semContrato}</div>}
          {c && (
            <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
              {[["Forma", FORMAS_ANT[c.forma] || c.forma], ["Data", dBR(c.data)], ["Títulos", c.qtd], ["Valor dos títulos", moeda(c.valorOperacao)],
                ["Encargos", moeda(c.juros + c.iof + c.tac + c.tarifa)], ["Líquido recebido", moeda(c.valorLiquido)], ["Taxa", c.taxa || "—"], ["Lançado por", c.criadoPorNome || "—"]].map(([k, v]) => (
                <div key={k} className="rounded-lg px-3 py-2" style={{ background: C.panel2 }}>
                  <div className="text-[10px]" style={{ color: C.sub }}>{k}</div><div className="text-sm font-bold" style={{ color: C.navy }}>{v}</div>
                </div>
              ))}
            </div>
          )}
          {c && (c.juros + c.iof + c.tac + c.tarifa) > 0 && (
            <div className="text-xs mb-3" style={{ color: C.sub }}>Juros {moeda(c.juros)} · IOF {moeda(c.iof)} · TAC {moeda(c.tac)} · Tarifa {moeda(c.tarifa)}{c.forma === "BRADESCO" ? (c.lancamentoId ? " · crédito do extrato aberto na DRE ✓" : " · crédito do extrato ainda não encontrado") : ""}</div>
          )}
          <TabelaTitulos itens={d.titulos} />
        </>
      )}
    </Modal>
  );
}

function TabelaTitulos({ itens, sel, marcar, acoes }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
          {sel && <th className="pl-3 py-2 w-6" />}
          {["Vencimento", "Título", "Cliente", "Valor", "Forma pgto", "Antecipação", "Situação", acoes ? "Ações" : ""].map((h, i) => <th key={i} className={`px-3 py-2 font-semibold ${["Título", "Cliente", "Ações", ""].includes(h) ? "text-left" : "text-center"}`}>{h}</th>)}
        </tr></thead>
        <tbody>{itens.map((t) => {
          const s = sitAntecipado(t);
          return (
            <tr key={t.id} style={{ borderBottom: `1px solid ${C.line}`, background: sel?.has(t.id) ? C.accentSoft : t.critica || s.k === "COBRADO" ? C.redSoft : undefined, boxShadow: t.critica || s.k === "COBRADO" ? `inset 3px 0 0 ${C.red}` : undefined }}>
              {sel && <td className="pl-3 py-2">{aguardaCliente(t) && <input type="checkbox" checked={sel.has(t.id)} onChange={(e) => marcar([t.id], e.target.checked)} />}</td>}
              <td className="px-3 py-2 whitespace-nowrap font-semibold text-center">{dBR(t.vencimento)}</td>
              <td className="px-3 py-2" style={{ maxWidth: 280 }} title={[t.titulo, t.critica && `CRÍTICA: ${t.critica}`, ...(t.notas || []).map((x) => `OBS: ${x.texto}`), t.recompra && `Conta a pagar: ${moeda(t.recompra.valor)} venc. ${dBR(t.recompra.vencimento)} (${t.recompra.status})`, t.numeroDoc, t.observacao].filter(Boolean).join("\n")}>
                <div className="font-semibold truncate" style={{ color: C.navy, maxWidth: 270 }}>{t.titulo}</div>
                {t.critica ? <div className="font-semibold flex items-center gap-1 truncate" style={{ color: C.red, maxWidth: 270 }}><AlertTriangle size={11} className="shrink-0" /><span className="truncate">{t.critica}</span></div>
                  : (t.notas || []).length ? <div className="truncate" style={{ color: C.yellow, maxWidth: 270 }}><b className="text-[9px]">OBS</b> {t.notas[t.notas.length - 1].texto}{t.notas.length > 1 ? ` (+${t.notas.length - 1})` : ""}</div>
                  : t.recompra ? <div className="truncate" style={{ color: t.recompra.status === "PAGO" ? C.roxo : C.red, maxWidth: 270 }}>Conta a pagar: {moeda(t.recompra.valor)} · venc. {dBR(t.recompra.vencimento)}</div>
                  : (t.numeroDoc || t.observacao) ? <div className="truncate" style={{ color: C.sub, maxWidth: 270 }}>{[t.numeroDoc, t.observacao].filter(Boolean).join(" · ")}</div> : null}
              </td>
              <td className="px-3 py-2" style={{ maxWidth: 200 }} title={t.parceiro}><div className="truncate" style={{ maxWidth: 190 }}>{t.parceiro}</div></td>
              <td className="px-3 py-2 text-center font-bold whitespace-nowrap">{brl(t.valor)}</td>
              <td className="px-3 py-2 whitespace-nowrap text-center">{t.formaPagamento === "DESCONTO" ? "Boleto" : t.formaPagamento || "—"}</td>
              <td className="px-3 py-2 whitespace-nowrap text-center">
                <div className="font-semibold" style={{ color: C.yellow }}>{FORMAS_ANT[t.antecipadoForma] || "Bradesco"}</div>
                <div style={{ color: C.sub }}>{dBR(t.antecipadoEm || t.dataPagamento)}</div>
              </td>
              <td className="px-3 py-2 text-center"><Etq s={s} /></td>
              <td className="px-3 py-2 whitespace-nowrap">{acoes && acoes(t)}<span className="inline-flex align-middle ml-2"><InfoOcorrencias t={t} /></span></td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

/* registrar antecipação (factoring Azul Capital, portal próprio, Bradesco sem PDF) */
function ManualModal({ user, onClose, onOk }) {
  const [forma, setForma] = useState("AZUL_CAPITAL");
  const [data, setData] = useState(hojeISO());
  const [contrato, setContrato] = useState("");
  const [liquido, setLiquido] = useState("");
  const [custos, setCustos] = useState({ juros: "", iof: "", tarifa: "", taxa: "" });   // v260
  const [lido, setLido] = useState(null);
  const [arquivo, setArquivo] = useState(null);
  const [abertos, setAbertos] = useState(null);
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState(() => new Set());
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    // todos os títulos a receber em aberto (de 2 anos atrás a 2 anos à frente)
    api(`/api/fin/titulos?u=${user.id}&tipo=RECEBER&dIni=${somaDias(hojeISO(), -730)}&dFim=${somaDias(hojeISO(), 730)}`)
      .then((j) => setAbertos([...(j.periodo || []), ...(j.atrasados || [])].filter((t, i, a) => t.status === "ABERTO" && a.findIndex((x) => x.id === t.id) === i)))
      .catch((e) => setErro(e.message));
  }, []);
  const vis = useMemo(() => {
    const n = busca.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    // v260 — tabela colada da tela do banco (vencimento … valor por linha): acha cada título por vencimento + valor
    const pares = [...n.matchAll(/(\d{2})\/(\d{2})\/(\d{4})\D[^]*?(\d{1,3}(?:\.\d{3})*,\d{2})/g)].map((m) => ({ v: `${m[3]}-${m[2]}-${m[1]}`, c: Math.round(lerNum(m[4]) * 100) }));
    if (pares.length) {
      const usados = new Set();
      return pares.map((p) => (abertos || []).find((t) => !usados.has(t.id) && t.vencimento === p.v && Math.round(t.valor * 100) === p.c && usados.add(t.id))).filter(Boolean)
        .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    }
    // vários números colados (nossos números da tela do banco): mostra os títulos de qualquer um deles
    const nums = n.split(/[\s,;]+/).filter(Boolean);
    if (nums.length > 1 && nums.every((x) => /^\d+$/.test(x)))
      return (abertos || []).filter((t) => nums.some((x) => String(t.nossoNumero || "").replace(/^0+/, "") === x.replace(/^0+/, "") || String(t.numeroDoc || "") === x)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    return (abertos || []).filter((t) => !n || [t.titulo, t.parceiro, t.numeroDoc, t.nossoNumero, brl(t.valor)].some((x) => String(x || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(n))).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  }, [abertos, busca]);
  const escolhidos = (abertos || []).filter((t) => sel.has(t.id));
  const total = escolhidos.reduce((s, t) => s + t.valor, 0);
  const salvar = async () => {
    setSalvando(true); setErro("");
    try {
      const arq = arquivo ? { nome: arquivo.name, mime: arquivo.type || "application/pdf", conteudo: await readB64(arquivo) } : null;
      const r = await api("/api/fin/antecipacao", "POST", { usuarioId: user.id, acao: "manual", forma, data, contrato, liquido: lerNum(liquido), ids: [...sel], arquivo: arq,
        juros: custos.juros === "" ? null : lerNum(custos.juros), iof: lerNum(custos.iof) || 0, tarifa: lerNum(custos.tarifa) || 0, taxa: custos.taxa || null });
      onOk(`Antecipação ${r.contrato} registrada: ${r.titulos} título(s), ${moeda(r.valor)} (líquido ${moeda(r.liquido)}).`);
    } catch (e) { setErro(e.message); setSalvando(false); }
  };
  // v260 — comprovante do Bradesco (Antecipação de Recebíveis): preenche os campos e marca os títulos cuja soma bate
  const lerArquivo = async (f) => {
    setArquivo(f || null); setLido(null);
    if (!f || !/pdf/i.test(f.type || f.name)) return;
    try {
      const j = await api("/api/fin/antecipacao", "POST", { usuarioId: user.id, acao: "comprovante", arquivo: { nome: f.name, conteudo: await readB64(f) } });
      const fmt = (v) => (v ? brl(v) : "");
      setForma("BRADESCO"); if (j.data) setData(j.data); if (j.contrato) setContrato(j.contrato);
      setLiquido(fmt(j.valorLiquido)); setCustos({ juros: fmt(j.juros), iof: fmt(j.iof), tarifa: fmt(j.tarifa), taxa: j.taxa || "" });
      if (j.sugeridos?.length) setSel(new Set(j.sugeridos));
      setLido(j);
    } catch { /* não é comprovante: segue como anexo */ }
  };
  return (
    <Modal titulo="Registrar antecipação" onClose={onClose} largura={860}
      rodape={<><button onClick={onClose} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Cancelar</button>
        <button onClick={salvar} disabled={salvando || !sel.size} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-50" style={{ background: C.accent, color: "#fff" }}>
          {salvando && <Loader2 size={14} className="animate-spin" />} Antecipar {sel.size} título(s) · {moeda(total)}</button></>}>
      <div className="text-xs mb-3" style={{ color: C.sub }}>Contratos do Bradesco em PDF entram pela Transmissão de arquivos. Aqui: factoring, portal próprio ou Bradesco sem o PDF. Os títulos ficam recebidos na data da antecipação e aguardam o pagamento do cliente.</div>
      <div className="grid gap-3 mb-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
        <label className="text-xs" style={{ color: C.sub }}>Forma de antecipação
          <select value={forma} onChange={(e) => setForma(e.target.value)} className="block w-full rounded-lg px-2 py-2 text-sm outline-none" style={inpS}>
            {Object.entries(FORMAS_ANT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <label className="text-xs" style={{ color: C.sub }}>Data da antecipação
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="block w-full rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
        <label className="text-xs" style={{ color: C.sub }}>Nº do contrato (opcional)
          <input value={contrato} onChange={(e) => setContrato(e.target.value.toUpperCase())} className="block w-full rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
        <label className="text-xs" style={{ color: C.sub }}>Líquido recebido (opcional)
          <input value={liquido} onChange={(e) => setLiquido(e.target.value)} placeholder={brl(total)} className="block w-full rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
        <label className="text-xs" style={{ color: C.sub }}>Contrato / borderô (PDF, opcional)
          <input type="file" accept=".pdf,image/*" onChange={(e) => lerArquivo(e.target.files?.[0] || null)} className="block w-full text-xs mt-1" /></label>
        {[["juros", "Juros"], ["iof", "IOF"], ["tarifa", "Tarifa"]].map(([k, t]) => (
          <label key={k} className="text-xs" style={{ color: C.sub }}>{t} (opcional)
            <input value={custos[k]} onChange={(e) => setCustos((x) => ({ ...x, [k]: e.target.value }))} placeholder={k === "juros" ? "títulos − líquido" : "0,00"} className="block w-full rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
        ))}
      </div>
      {lido && (
        <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: lido.sugeridos?.length ? C.greenSoft : C.yellowSoft || C.redSoft, color: lido.sugeridos?.length ? C.green : C.navy }}>
          Comprovante lido: operação {moeda(lido.valorOperacao)} · líquido {moeda(lido.valorLiquido)} · vencimentos de {dBR(lido.primeiro)} a {dBR(lido.ultimo)}.{" "}
          {lido.sugeridos?.length ? <>Marquei os {lido.sugeridos.length} único(s) título(s) que somam exatamente o valor da operação — confira antes de salvar.</>
            : lido.combinacoes > 1 ? <>Há mais de uma combinação de títulos com essa soma: cole na busca os <b>nossos números</b> da tela do banco e clique em "Marcar os encontrados".</>
            : <>Não achei títulos em aberto que somem o valor da operação: marque à mão.</>}
          {sel.size > 0 && Math.abs(total - lido.valorOperacao) > 0.009 && <b> Marcados: {moeda(total)} (diferença {moeda(total - lido.valorOperacao)}).</b>}
        </div>
      )}
      <div className="relative mb-2">
        <Search size={14} className="absolute left-2.5 top-2.5" style={{ color: C.sub }} />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar título, cliente, NF ou valor — ou cole a tabela de títulos do banco (vencimento e valor)…" className="w-full rounded-lg pl-8 pr-3 py-2 text-sm outline-none" style={inpS} />
      </div>
      {busca.trim() && vis.length > 0 && (
        <button onClick={() => setSel((x) => new Set([...x, ...vis.map((t) => t.id)]))} className="mb-2 text-xs font-semibold underline" style={{ color: "#001E41" }}>Marcar os {vis.length} encontrados</button>
      )}
      {erro && <div className="mb-2 px-3 py-2 rounded-lg text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!abertos ? <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Carregando títulos em aberto…</div> : (
        <div className="rounded-lg overflow-y-auto" style={{ border: `1px solid ${C.line}`, maxHeight: 340 }}>
          <table className="w-full text-xs"><tbody>{vis.map((t) => (
            <tr key={t.id} onClick={() => setSel((x) => { const n = new Set(x); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n; })} className="cursor-pointer hover:bg-gray-50"
              style={{ borderBottom: `1px solid ${C.line}`, background: sel.has(t.id) ? C.accentSoft : undefined }}>
              <td className="pl-3 py-2 w-6"><input type="checkbox" readOnly checked={sel.has(t.id)} /></td>
              <td className="px-2 py-2 whitespace-nowrap">{dBR(t.vencimento)}</td>
              <td className="px-2 py-2 font-semibold" style={{ color: C.navy }}>{t.titulo}</td>
              <td className="px-2 py-2">{t.parceiro}</td>
              <td className="px-3 py-2 text-right font-bold">{brl(t.valor)}</td>
            </tr>
          ))}</tbody></table>
          {!vis.length && <div className="px-4 py-6 text-center text-sm" style={{ color: C.sub }}>Nenhum título em aberto.</div>}
        </div>
      )}
    </Modal>
  );
}

function LiquidarModal({ itens, onClose, onOk }) {
  const [data, setData] = useState(hojeISO());
  const [salvando, setSalvando] = useState(false);
  return (
    <Modal titulo="Confirmar pagamento do cliente" onClose={onClose} largura={460}
      rodape={<><button onClick={onClose} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Cancelar</button>
        <button disabled={salvando} onClick={async () => { setSalvando(true); await onOk(data); }} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.green, color: "#fff" }}>
          {salvando && <Loader2 size={14} className="animate-spin" />} Baixar</button></>}>
      <div className="text-sm mb-3"><b>{itens.length} título(s) antecipado(s)</b> · {moeda(itens.reduce((s, t) => s + t.valor, 0))}. O cliente pagou: a conta a receber fica baixada. Se ele pagou direto à Meridian, o banco ainda vai cobrar, e a recompra entra ou continua no contas a pagar.</div>
      <label className="text-xs" style={{ color: C.sub }}>Data do pagamento do cliente
        <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
    </Modal>
  );
}

/* ---------------- guia Antecipações ---------------- */
export default function Antecipacoes({ user }) {
  const h = hojeISO(), m1 = `${h.slice(0, 7)}-01`;
  const [dIni, setDIni] = useState(m1);
  const [dFim, setDFim] = useState(fimDoMes(h));
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [visao, setVisao] = useState("TITULO");
  const [busca, setBusca] = useState("");
  const [fForma, setFForma] = useState("");
  const [fSit, setFSit] = useState("");
  const [abertoC, setAbertoC] = useState(null);
  const [modal, setModal] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const carregar = () => api(`/api/fin/antecipacao?u=${user.id}&acao=titulos&dIni=${dIni}&dFim=${dFim < dIni ? dIni : dFim}`).then((j) => { setD(j); setErro(""); }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [dIni, dFim]);
  const ok = (t) => { setAviso(t); setTimeout(() => setAviso(""), 4000); setModal(null); setSel(new Set()); carregar(); };

  const lista = useMemo(() => {
    const n = busca.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return (d?.titulos || []).filter((t) => (!fForma || t.antecipadoForma === fForma)
      && (!fSit || fSit === "TODOS" || (fSit === "EM_ABERTO" ? ["A_VENCER", "VENCIDO"].includes(t.sitAnt) : t.sitAnt === fSit))
      && (!n || [t.titulo, t.parceiro, t.numeroDoc, brl(t.valor), t.critica].some((x) => String(x || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(n))));
  }, [d, busca, fForma, fSit]);
  const tot = useMemo(() => {
    const s = (f) => (d?.titulos || []).filter(f).reduce((a, t) => a + t.valor, 0);
    const q = (f) => (d?.titulos || []).filter(f).length;
    const k = (x) => (t) => t.sitAnt === x;
    return Object.fromEntries(["A_VENCER", "VENCIDO", "LIQUIDADO", "COBRADO", "RECOMPRADO"].map((x) => [x, { v: s(k(x)), n: q(k(x)) }]));
  }, [d]);
  const contratos = useMemo(() => {
    const g = new Map();
    for (const t of lista) {
      const k = t.antecipacaoId || `SEM|${t.antecipadoForma}|${t.antecipadoEm || t.dataPagamento}`;
      if (!g.has(k)) g.set(k, { k, c: (d?.contratos || []).find((c) => c.id === t.antecipacaoId) || null, forma: t.antecipadoForma, data: t.antecipadoEm || t.dataPagamento, itens: [] });
      g.get(k).itens.push(t);
    }
    return [...g.values()].sort((a, b) => String(b.data).localeCompare(String(a.data)));
  }, [lista, d]);
  const marcados = lista.filter((t) => sel.has(t.id) && aguardaCliente(t));
  const marcar = (ids, on) => setSel((x) => { const n = new Set(x); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const liquidar = async (ids, data) => {
    try { const r = await api("/api/fin/antecipacao", "POST", { usuarioId: user.id, acao: "liquidar", ids, data }); ok(`${r.liquidados} título(s) antecipado(s) baixado(s) — cliente pagou.`); }
    catch (e) { setErro(e.message); setModal(null); }
  };
  const desfazer = async (t) => {
    const liq = !!t.liquidadoEm;
    if (!(await confirmar(liq ? `Desfazer a baixa (pagamento do cliente) de "${t.titulo}"?` : `Desfazer a ANTECIPAÇÃO de "${t.titulo}"? Ele volta a ser conta a receber em aberto.`))) return;
    try { await api("/api/fin/antecipacao", "POST", { usuarioId: user.id, acao: liq ? "desliquidar" : "desfazer", id: t.id }); ok(liq ? "Baixa desfeita." : "Antecipação desfeita."); }
    catch (e) { setErro(e.message); }
  };
  const acoes = (t) => (
    <>
      {antPendente(t) && !t.recompraId && <button onClick={() => setModal({ t: "liq", itens: [t] })} title="Cliente pagou — baixar" className="mr-2" style={{ color: C.green }}><CheckCircle2 size={15} /></button>}
      {antPendente(t) && t.recompraId && <button onClick={() => setModal({ t: "liq", itens: [t] })} title="Cliente pagou — baixar (a recompra continua a pagar até o banco cobrar)" className="mr-2" style={{ color: C.green }}><CheckCircle2 size={15} /></button>}
      {t.sitAnt === "RECOMPRADO" && t.status === "ABERTO" && <button onClick={() => setModal({ t: "liq", itens: [t] })} title="Cliente pagou (depois da recompra) — baixar" className="mr-2" style={{ color: C.green }}><CheckCircle2 size={15} /></button>}
      <BotaoRecompra t={t} user={user} onFeito={ok} />
      <BotaoObs t={t} user={user} onFeito={carregar} />
      {t.liquidacao !== "RECOMPRA" && <button onClick={() => desfazer(t)} title={t.liquidadoEm ? "Desfazer a baixa" : "Desfazer a antecipação"} className="mr-2" style={{ color: C.sub }}><Undo2 size={15} /></button>}
      {t.antecipacaoId && <button onClick={() => setModal({ t: "contrato", id: t.antecipacaoId })} title="Ver contrato" style={{ color: C.yellow }}><FileText size={14} /></button>}
    </>
  );
  const atalhos = [["Mês até hoje", m1, h], ["Mês", m1, fimDoMes(h)], ["Próximos 30 dias", h, somaDias(h, 30)], ["12 meses", somaDias(h, -365), somaDias(h, 365)]];

  return (
    <div>
      <div className="flex flex-wrap items-end gap-2 mb-4">
        <label className="text-xs" style={{ color: C.sub }}>Vencimento de
          <input type="date" value={dIni} onChange={(e) => e.target.value && setDIni(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
        <label className="text-xs" style={{ color: C.sub }}>Até
          <input type="date" value={dFim} min={dIni} onChange={(e) => e.target.value && setDFim(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
        <div className="flex gap-1 pb-0.5">
          <BotaoDia ini={dIni} fim={dFim} onDia={(v) => { setDIni(v); setDFim(v); }} />   {/* v1567 */}
          {atalhos.map(([t, a, b]) => (
            <button key={t} onClick={() => { setDIni(a); setDFim(b); }} className="px-2.5 py-1.5 rounded-lg text-xs font-semibold"
              style={dIni === a && dFim === b ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>{t}</button>
          ))}
        </div>
        <div className="flex-1" />
        {d && <BotaoExcel onClick={() => exportarExcel(user, lista.map((t) => t.id), `CONTAS A RECEBER › ANTECIPAÇÕES · VENCIMENTO ${dBR(dIni)} A ${dBR(dFim)}${fForma ? ` · ${FORMAS_ANT[fForma]}` : ""}${fSit ? ` · ${fSit}` : ""}${busca ? ` · BUSCA "${busca}"` : ""}`, `antecipacoes_${dIni}_a_${dFim}.xlsx`)} />}
        <button onClick={() => setModal({ t: "manual" })} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}><Plus size={15} /> Registrar antecipação</button>
      </div>
      {aviso && <div className="mb-3 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: C.greenSoft, color: C.green }}>{aviso}</div>}
      {erro && <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}

      {!d ? <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Carregando…</div> : (
        <>
          <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
            <div className="rounded-xl px-4 py-3" style={{ background: C.yellowSoft, border: `1px solid ${C.amarelo}88` }}>
              <div className="text-xs flex items-center gap-1" style={{ color: C.yellow }}><Percent size={12} /> Do contas a receber antecipado</div>
              <div className="text-2xl font-extrabold" style={{ color: C.navy }}>{brl(d.pct)}%</div>
              <div className="text-[10px]" style={{ color: C.sub }}>{moeda(d.antecipado)} de {moeda(d.totalReceber)} (por valor, vencimento no período)</div>
            </div>
            {/* v546 — cards clicáveis: filtram a lista pela situação */}
            {[["Antecipado no período", { v: d.antecipado, n: (d.titulos || []).length }, C.navy, "TODOS"], ["Pago pelo cliente", tot.LIQUIDADO, C.green, "LIQUIDADO"], ["A vencer", tot.A_VENCER, C.yellow, "A_VENCER"],
              ["Vencidos", tot.VENCIDO, C.red, "VENCIDO"], ["Recompra solicitada", tot.COBRADO, C.red, "COBRADO"], ["Recomprado · aguarda cliente", tot.RECOMPRADO, C.roxo, "RECOMPRADO"]].map(([t, x, c, f]) => (
              <button key={t} onClick={() => setFSit(fSit === f ? "" : f)} className="rounded-xl px-4 py-3 text-left hover:shadow-sm"
                style={{ background: fSit === f ? C.panel2 : C.panel, border: `${fSit === f ? 2 : 1}px solid ${fSit === f ? c : ["VENCIDO", "COBRADO"].includes(f) && x.v > 0 ? C.red + "55" : C.line}` }}>
                <div className="text-xs flex items-center gap-1" style={{ color: C.sub }}>{t}<Search size={11} style={{ color: C.accent }} /></div>
                <div className="text-lg font-bold" style={{ color: c }}>{moeda(x.v)}</div>
                <div className="text-[10px]" style={{ color: C.sub }}>{x.n} título(s)</div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div className="flex rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
              {[["TITULO", "Por título"], ["CONTRATO", "Por contrato"]].map(([k, t]) => (
                <button key={k} onClick={() => setVisao(k)} className="px-3 py-1.5 text-xs font-semibold" style={visao === k ? { background: "#E9EDF3", color: "#001E41" } : { background: C.panel, color: C.sub }}>{t}</button>
              ))}
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-2.5" style={{ color: C.sub }} />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar título, cliente, NF ou valor…" className="rounded-lg pl-8 pr-3 py-2 text-sm outline-none" style={{ ...inpS, width: 230 }} />
            </div>
            <select value={fForma} onChange={(e) => setFForma(e.target.value)} className="rounded-lg px-2 py-2 text-sm outline-none" style={inpS}>
              <option value="">Todas as formas</option>{Object.entries(FORMAS_ANT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={fSit} onChange={(e) => setFSit(e.target.value)} className="rounded-lg px-2 py-2 text-sm outline-none" style={inpS}>
              <option value="">Todas as situações</option><option value="EM_ABERTO">Em aberto (vencidos e a vencer)</option><option value="A_VENCER">A vencer</option><option value="VENCIDO">Vencido (aguarda relatório do banco)</option>
              <option value="COBRADO">Recompra solicitada (conta a pagar gerada)</option><option value="RECOMPRADO">Recomprado (recompra paga · aguarda cliente)</option><option value="LIQUIDADO">Pago pelo cliente</option>
            </select>
          </div>

          {marcados.length > 0 && (
            <div className="flex items-center gap-2 mb-3 px-4 py-2.5 rounded-xl text-sm" style={{ background: C.navy, color: "#fff" }}>
              <b>{marcados.length} selecionado(s)</b><span style={{ opacity: 0.8 }}>· {moeda(marcados.reduce((a, t) => a + t.valor, 0))}</span>
              <div className="flex-1" />
              <button onClick={() => setModal({ t: "liq", itens: marcados })} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.green, color: "#fff" }}><CheckCircle2 size={14} /> Cliente pagou — baixar</button>
              <button onClick={() => setSel(new Set())} className="px-2 py-1.5 text-xs underline" style={{ color: "#fff" }}>limpar</button>
            </div>
          )}

          <div className="rounded-xl overflow-hidden mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="flex items-center justify-between px-4 py-2.5" style={{ background: C.panel2 }}>
              <div className="font-bold text-sm" style={{ color: C.navy }}>{visao === "TITULO" ? `${lista.length} título(s) antecipado(s)` : `${contratos.length} contrato(s)`} · {dBR(dIni)} a {dBR(dFim)}</div>
              <div className="text-sm font-bold" style={{ color: C.navy }}>{moeda(lista.reduce((a, t) => a + t.valor, 0))}</div>
            </div>
            {!lista.length ? <div className="px-4 py-8 text-sm text-center" style={{ color: C.sub }}>Nenhum título antecipado com vencimento neste período.</div>
              : visao === "TITULO" ? <TabelaTitulos itens={lista} sel={sel} marcar={marcar} acoes={acoes} />
              : (
                <table className="w-full text-xs">
                  <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
                    {["", "Contrato", "Forma", "Data", "Títulos", "Valor dos títulos", "Encargos", "Líquido", "Situação", ""].map((x, i) => <th key={i} className={`px-3 py-2 font-semibold ${x === "Contrato" || !x ? "text-left" : "text-center"}`}>{x}</th>)}
                  </tr></thead>
                  <tbody>{contratos.map((g) => {
                    const ab = abertoC === g.k, c = g.c;
                    const val = g.itens.reduce((a, t) => a + t.valor, 0);
                    const nPend = g.itens.filter((t) => ["A_VENCER", "VENCIDO"].includes(t.sitAnt)).length, nCob = g.itens.filter((t) => t.sitAnt === "COBRADO").length;
                    const nCrit = g.itens.filter((t) => t.critica).length;
                    return (
                      <React.Fragment key={g.k}>
                        <tr onClick={() => setAbertoC(ab ? null : g.k)} className="cursor-pointer hover:bg-gray-50" style={{ borderBottom: `1px solid ${C.line}`, background: nCob ? C.redSoft : undefined }}>
                          <td className="pl-3 py-2 w-6" style={{ color: C.sub }}>{ab ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                          <td className="px-3 py-2 font-semibold" style={{ color: C.navy }}>{c?.contrato || "Sem contrato vinculado"}{nCrit > 0 && <span className="ml-1 font-semibold" style={{ color: C.red }}>· {nCrit} crítica(s)</span>}</td>
                          <td className="px-3 py-2 font-semibold text-center" style={{ color: C.yellow }}>{FORMAS_ANT[g.forma] || g.forma}</td>
                          <td className="px-3 py-2 text-center">{dBR(c?.data || g.data)}</td>
                          <td className="px-3 py-2 text-center">{g.itens.length}{c && c.qtd !== g.itens.length ? <span style={{ color: C.sub }}> de {c.qtd}</span> : ""}</td>
                          <td className="px-3 py-2 text-center font-bold">{brl(c ? c.valorOperacao : val)}</td>
                          <td className="px-3 py-2 text-center">{c ? brl(c.juros + c.iof + c.tac + c.tarifa) : "—"}</td>
                          <td className="px-3 py-2 text-center">{c ? brl(c.valorLiquido) : "—"}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-center">
                            {nCob > 0 && <span className="mr-1"><Etq s={{ t: `${nCob} cobrado(s)`, c: C.red, bg: C.redSoft }} /></span>}
                            {nPend > 0 ? <Etq s={{ t: `${nPend} aguardando`, c: C.yellow, bg: C.yellowSoft }} /> : !nCob && <Etq s={{ t: "Todos liquidados", c: C.green, bg: C.greenSoft }} />}
                          </td>
                          <td className="px-3 py-2">{c && <button onClick={(e) => { e.stopPropagation(); setModal({ t: "contrato", id: c.id }); }} title="Ver contrato" style={{ color: C.yellow }}><FileText size={14} /></button>}</td>
                        </tr>
                        {ab && <tr><td colSpan={10} className="px-3 py-2" style={{ background: C.bg }}><TabelaTitulos itens={g.itens} sel={sel} marcar={marcar} acoes={acoes} /></td></tr>}
                      </React.Fragment>
                    );
                  })}</tbody>
                </table>
              )}
          </div>
          <div className="text-[11px]" style={{ color: C.sub }}>
            O título que aparece no relatório de Títulos Vencidos do Bradesco vira recompra no contas a pagar. A recompra só é baixada quando o banco cobra (Títulos Baixados), e o título original só é baixado quando o cliente paga.
          </div>
        </>
      )}
      {modal?.t === "manual" && <ManualModal user={user} onClose={() => setModal(null)} onOk={ok} />}
      {modal?.t === "liq" && <LiquidarModal itens={modal.itens} onClose={() => setModal(null)} onOk={(dt) => liquidar(modal.itens.map((t) => t.id), dt)} />}
      {modal?.t === "contrato" && <ContratoAntModal user={user} contratoId={modal.id} onClose={() => setModal(null)} />}
    </div>
  );
}
