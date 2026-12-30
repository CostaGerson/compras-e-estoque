"use client";
import { useAtualizaSozinho } from "./atualizacao";   // v1376
import InfoOcorrencias from "./ocorrencias";   // v1770
import NortContabilidade from "./nortContab";   // v1383
import BotaoDia from "./botaoDia";   // v1567
import dynamic from "next/dynamic";
const TransmissaoC = dynamic(() => import("./transmissao"), { ssr: false });   // v1657 — transmissão também nas contas a pagar/receber
import React, { useState, useEffect, useMemo, useRef } from "react";
import { PrestadorModal } from "./prestadores";
import { pixValido, mesmoPix } from "@/lib/pixChave";   // v1762
import { podeImportar } from "@/lib/acesso";
import AtrasoReceber from "./atraso";
import Lixeira from "./lixeira";
import ConferirBanco from "./conferirBanco";   // v823
import Nort from "./nort";   // v808 — guia NORT
import { Titulos as TitulosEmpresa } from "./portalFinanceiro";   // v1241 — financeiro NORT / LOJA
import { BotaoNfs } from "./cobranca";   // v903
import BoletosModal, { RemessaBradesco } from "./boletosBradesco";   // v1196 — boletos Bradesco pelo ERP
import Antecipacoes, { MarcaA as MarcaAnt, sitAntecipado, ehAntecipado, antPendente, exportarExcel, BotaoExcel, BotaoRecompra, BotaoObs, Notas } from "./antecipacoes";
import {
  Plus, X, Loader2, Upload, Repeat, Pencil, Trash2, CheckCircle2, Undo2, Search, ChevronLeft, ChevronRight,
  AlertTriangle, FileCode2, Hand, FileSpreadsheet, TrendingDown, TrendingUp, Ban, CalendarClock, Inbox, EyeOff, Grid3x3,
  Link2, ChevronDown, Wand2, Paperclip, FileText, Download, CheckSquare, Gavel, Stamp, Clock, BadgePercent,
  Info as InfoI, Handshake, Landmark, ExternalLink,
  Copy as CopyIco, Check as CheckIco, Smartphone, Send, QrCode, Building2, Mail,
} from "lucide-react";
import { alerta, confirmar, perguntar } from "./dialogo";   // v424 — popups do sistema
const ABAS_ATRASO = ["ATRASADAS", "EXECUCOES", "PERDAS"];
const ABAS_FORA = [...ABAS_ATRASO, "LIXEIRA", "ANTECIPACOES", "NORT", "REMESSA"];   // guias que não usam a lista principal

const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC",
  text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA",
  navy: "#001E41", roxo: "#3D6799", roxoSoft: "#EEF3FB",
};
// salário: o sábado conta como dia útil
const sabTxt = (r) => (r?.chaveOrigem === "MATRIZ|pessoal|SALARIO" || /^SAL[AÁ]RIO( |$)/.test(String(r?.titulo || "").toUpperCase()) ? " (com sábado)" : "");
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moeda = (v) => "R$\u00A0" + brl(v);   // v596 — espaço que não quebra: R$ e valor na mesma linha
const dBR = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const mesAtual = () => hojeISO().slice(0, 7);
const somaMes = (c, n) => { const [a, m] = c.split("-").map(Number); const d = new Date(a, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const nomeMes = (c) => { const [a, m] = c.split("-"); return `${MESES[Number(m) - 1]}/${a}`; };
const lerNum = (s) => { const t = String(s ?? "").trim().replace(/\s|R\$/g, ""); if (!t) return 0; const x = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t; const v = Number(x); return Number.isFinite(v) ? v : 0; };
const fmtDoc = (d) => { const s = String(d || "").replace(/\D/g, ""); if (s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5"); if (s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4"); return s; };
const api = async (url, method = "GET", body) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Erro");
  return d;
};
const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.readAsDataURL(file); });
const fimDoMes = (c) => { const [a, m] = c.split("-").map(Number); return `${c}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`; };
const somaDias = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); const x = new Date(a, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const segundaDaSemana = (iso) => { const [a, m, d] = iso.split("-").map(Number); const w = new Date(a, m - 1, d).getDay(); return somaDias(iso, w === 0 ? -6 : 1 - w); };
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const PERIODOS = { 1: "Mensal", 2: "Bimestral", 3: "Trimestral", 4: "Quadrimestral", 6: "Semestral", 12: "Anual" };
const rotPeriodo = (n) => PERIODOS[Number(n) || 1] || `a cada ${n} meses`;
// v697 — símbolo da recorrência; "M" discreto quando a recorrente vem da Matriz de custos
// v874 — ! amarela da observação da NF (escrita na importação): passar o mouse mostra; clicar abre o texto
function ObsNfC({ texto }) {
  if (!String(texto || "").trim()) return null;
  return <span role="button" title={`OBS DA NF: ${texto}`} onClick={(e) => { e.stopPropagation(); e.preventDefault(); alerta(`Observação da NF:\n\n${texto}`); }}
    className="inline-flex items-center justify-center rounded-full font-bold cursor-pointer shrink-0" style={{ width: 15, height: 15, fontSize: 11, lineHeight: 1, background: "#F5B800", color: "#fff" }}>!</span>;
}

function MarcaRec({ m, size = 12 }) {
  return (
    <span className="inline-flex items-center shrink-0" title={m ? "Recorrente · vem da Matriz de custos" : "Recorrente"} style={{ color: C.roxo }}>
      <Repeat size={size} />
      {m && <sup className="font-bold" style={{ fontSize: 8, marginLeft: 1, opacity: 0.75 }}>M</sup>}
    </span>
  );
}
const ehSemana = (t) => t?.forma === "SEMANAL" || String(t?.chaveImport || "").startsWith("SEMANA|") || !!t?.porPessoa;   // v1079 — folha/adiantamento por pessoa
const FORMA = { RH: ["Lançada pelo RH", Hand], MANUAL: ["Manual", Hand], NF_XML: ["Importação NF (XML)", FileCode2], EXCEL: ["Importação (planilha)", FileSpreadsheet], IMPORTACAO: ["Importação (posição de títulos)", FileSpreadsheet], RECORRENCIA: ["Recorrência", Repeat], SEMANAL: ["Conta da semana", CalendarClock] };
// toda conta que subiu por importação mostra "IMPORTAÇÃO" + a data em que subiu
const ehImportacao = (t) => ["NF_XML", "EXCEL", "IMPORTACAO"].includes(t.forma) || String(t.chaveImport || "").startsWith("POSICAO|");
// busca pelo valor: "1230,83", "1.230,83", "1230.83", "R$ 1.230" ou só o começo ("1.230") acham a conta;
// procura no valor da conta e no valor pago
function valorBate(t, q) {
  const s = String(q || "").replace(/R\$|\$|\s/gi, "").replace(/[.,]+$/, "");
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return false;
  const digitos = s.replace(/[.,]/g, "");
  // texto digitado como número (vírgula ou ponto como decimal)
  const t2 = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : (s.split(".").length > 2 ? s.replace(/\./g, "") : s);
  const alvo = Number(t2);
  return [t.valor, t.valorPago, t.valorTotal, ...(t.itensBusca || []).map((i) => i.v)].filter((v) => v != null).some((v) => {
    const n = Number(v);
    if (Number.isFinite(alvo) && Math.abs(n - alvo) < 0.005) return true;   // valor exato
    const br = n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return br.includes(s) || br.replace(/\./g, "").includes(s) || n.toFixed(2).includes(s) || n.toFixed(2).replace(".", "").startsWith(digitos);
  });
}
// v952 — busca da lista: texto (sem acento) ou valor; nas contas da semana procura também em cada freelancer/terceirizado
// v1056 — mesmo CNPJ (raiz) com nomes diferentes nas NFs (ex.: CIA FIACAO E TECIDOS CEDRO × CDP - CENTRAL DISTRIB CONTAGEM): a busca por um acha os dois
const raizDoc = (d) => { const x = String(d || "").replace(/\D/g, ""); return x.length === 14 ? x.slice(0, 8) : x; };
function buscaBate(t, n, contasPorId, nomesDoc) {
  if (valorBate(t, n)) return true;
  const na = semAc(n);
  return [t.titulo, t.parceiro, nomesDoc?.[raizDoc(t.documento)], t.numeroDoc, t.documento, t.observacao, ...(t.rateio || []).map((r) => contasPorId[r.contaId]?.nome), ...(t.itensBusca || []).map((i) => i.x)].some((x) => semAc(x).includes(na));
}
// itens da conta da semana que bateram com a busca (para mostrar na linha)
function itensAchados(t, q) {
  const n = String(q || "").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!n || !(t.itensBusca || []).length) return [];
  const na = semAc(n);
  return t.itensBusca.filter((i) => valorBate({ valor: i.v }, n) || semAc(i.x).includes(na));
}
// conta que veio de NF de compra importada (XML no contas a pagar ou NF de entrada do Compras)
// v203 — confirmação do "Excluir pagamento" (a conta volta para em aberto)
async function confirmaExcluirPgto(t, P) {
  if (ehAntecipado(t) && !t.liquidadoEm) return (await confirmar(`Desfazer a ANTECIPAÇÃO de "${t.titulo}"? Ele volta a ser conta a receber em aberto.`));
  const v = Number(t.valorPago ?? t.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
  return (await confirmar(`EXCLUIR ${P ? "PAGAMENTO" : "RECEBIMENTO"} de "${t.titulo}"?\n\n${P ? "Pago" : "Recebido"} em ${dBR(t.dataPagamento)} · R$ ${v}\n\nA conta volta a ficar EM ABERTO (a baixa pelo extrato ou comprovante é desfeita).`));
}
const ehCompra = (t) => t.forma === "NF_XML" || !!t.nfId || String(t.chaveImport || "").startsWith("NFE|");
const semRateio = (t) => !String(t.chaveImport || "").startsWith("SEMANA|") && !(t.rateio || []).some((r) => r.contaId && r.pct > 0);

function situacao(t) {
  // v186 — antecipado: recebido do banco/factoring; falta o cliente pagar (liquidação)
  if (t.status === "PAGO" && ehAntecipado(t)) { const a = sitAntecipado(t); return { ...a, k: t.liquidadoEm ? "LIQ" : "ANTEC" }; }
  if (t.status === "CANCELADO") return { k: "CANC", t: "Cancelado", c: C.sub, bg: C.panel2 };
  if (t.status === "PAGO") return { k: "PAGO", t: `Pago ${dBR(t.dataPagamento).slice(0, 5)}`, c: C.green, bg: C.greenSoft };
  const rp = t.tipo === "RECEBER" && t.cobranca === "RECOMPRADO" ? ` · recompra paga${t.liquidadoEm ? ` ${dBR(t.liquidadoEm).slice(0, 5)}` : ""}` : "";   // v1780
  if (t.vencimento < hojeISO()) return { k: "VENC", t: `Vencido${rp}`, c: C.red, bg: C.redSoft };
  if (t.previsao) return { k: "PREV", t: "Previsão", c: C.roxo, bg: C.roxoSoft };
  return { k: "ABER", t: `Em aberto${rp}`, c: C.blue, bg: C.blueSoft };
}

/* ---------- arrastar e soltar arquivos ---------- */
// Envolve qualquer card/botão de anexo: soltar o arquivo em cima chama onArquivos(FileList)
export function Soltar({ onArquivos, children, className = "", style = {}, desligado, dica = "Solte os arquivos aqui" }) {
  const [sobre, setSobre] = useState(0);
  const ev = (f) => (e) => { if (desligado) return; e.preventDefault(); e.stopPropagation(); f(e); };
  return (
    <div className={`relative ${className}`} style={style}
      onDragEnter={ev(() => setSobre((n) => n + 1))} onDragOver={ev(() => {})}
      onDragLeave={ev(() => setSobre((n) => Math.max(0, n - 1)))}
      onDrop={ev((e) => { setSobre(0); if (e.dataTransfer?.files?.length) onArquivos(e.dataTransfer.files); })}>
      {children}
      {sobre > 0 && (
        <div className="absolute inset-0 rounded-xl flex items-center justify-center text-sm font-semibold pointer-events-none z-20"
          style={{ background: "rgba(255,107,26,.12)", border: `2px dashed ${C.accent}`, color: C.accent }}>
          <Upload size={16} className="mr-1.5" /> {dica}
        </div>
      )}
    </div>
  );
}

/* ---------- campos ---------- */
function Valor({ value, onChange, width = 130, autoFocus }) {
  const [foco, setFoco] = useState(false);
  const [txt, setTxt] = useState("");
  const num = lerNum(value);   // aceita número ou texto em pt-BR ("1.234,56")
  return (
    <div className="relative inline-flex items-center" style={{ width }}>
      <span className="absolute left-2 text-[10px]" style={{ color: C.sub }}>R$</span>
      <input autoFocus={autoFocus} value={foco ? txt : brl(num)} onFocus={(e) => { setFoco(true); setTxt(brl(num)); setTimeout(() => e.target.select(), 0); }}
        onChange={(e) => setTxt(e.target.value)} onBlur={() => { setFoco(false); onChange(lerNum(txt)); }} onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
        className="w-full text-right rounded px-2 py-1.5 text-sm outline-none" style={{ border: `1px solid ${C.line}`, paddingLeft: 24, color: C.text }} />
    </div>
  );
}
const inp = "w-full rounded px-2 py-1.5 text-sm outline-none";
const inpS = { border: `1px solid ${C.line}`, color: C.text, background: "#fff" };
function Campo({ t, children, dica }) {
  return (
    <label className="block">
      <div className="text-[11px] font-semibold mb-1" style={{ color: C.sub }}>{t}{dica && <span className="font-normal"> · {dica}</span>}</div>
      {children}
    </label>
  );
}
function Chave({ on, set, t, cor = C.accent }) {
  return (
    <button type="button" onClick={() => set(!on)} className="flex items-center gap-2 text-sm">
      <span className="relative inline-block rounded-full transition-colors" style={{ width: 34, height: 19, background: on ? cor : "#C9CED6" }}>
        <span className="absolute top-0.5 rounded-full bg-white transition-all" style={{ width: 15, height: 15, left: on ? 17 : 2 }} />
      </span>
      {t}
    </button>
  );
}
function Modal({ titulo, icone: Ico, onClose, children, largura = 620, rodape }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }}>
      <div className="rounded-xl w-full flex flex-col" style={{ background: C.panel, maxWidth: largura, maxHeight: "92vh" }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-semibold flex items-center gap-2">{Ico && <Ico size={18} style={{ color: C.accent }} />} {titulo}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="overflow-auto p-5">{children}</div>
        {rodape && <div className="flex items-center justify-end gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2, borderRadius: "0 0 12px 12px" }}>{rodape}</div>}
      </div>
    </div>
  );
}
// v1065 — protesto de conta a pagar vencida: tabelionato (1º a 4º de BH), data máxima de pagamento e total a pagar
//   (principal = valor da conta; taxas = total − principal → conta-caixa TAXAS DE PROTESTO na baixa)
// v1731 — cartorio 1..4 (tabelionato) ou "DIGITAL" (protesto digital)
const nomeCartorio = (c, curto) => c === "DIGITAL" ? (curto ? "Digital" : "Protesto digital") : `${c}º ${curto ? "Tab." : "Tabelionato"}`;
function BotaoProtesto({ t, user, onFeito }) {
  const [ab, setAb] = useState(false);
  const pr = t.protesto && typeof t.protesto === "object" ? t.protesto : null;
  const principal = pr ? Number(pr.principal) : Number(t.valor);
  const [f, setF] = useState({ cartorio: pr?.cartorio || 0, prazo: pr?.prazo || "", total: pr ? String(pr.total).replace(".", ",") : "" });
  const [st, setSt] = useState(false);
  const venc = t.status === "ABERTO" && t.vencimento < new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  if (t.tipo !== "PAGAR" || t.status !== "ABERTO" || (!venc && !pr)) return null;
  const tot = Number(String(f.total || "").replace(/\./g, "").replace(",", ".")) || 0;
  const taxas = tot ? Math.round((tot - principal) * 100) / 100 : null;
  const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  async function salvar(sustar) {
    if (sustar && !(await confirmar("Sustar/retirar o protesto? A conta volta ao valor, à conta-caixa e ao vencimento de antes."))) return;
    setSt(true);
    try { await api(`/api/fin/titulos/${t.id}`, "PATCH", { usuarioId: user.id, acao: "protesto", ...(sustar ? { sustar: true } : { cartorio: f.cartorio, prazo: f.prazo, total: f.total }) }); setAb(false); onFeito?.(); }
    catch (e) { alerta(e.message); }
    setSt(false);
  }
  return (
    <>
      <button onClick={() => setAb(true)} title={pr ? `Protestado · ${nomeCartorio(pr.cartorio)} · pagar até ${pr.prazo.split("-").reverse().join("/")}` : "Protesto (conta vencida)"} aria-label={pr ? "Protestado" : "Protesto"} className="mr-2 inline-flex align-middle" style={{ color: pr ? C.red : C.sub }}><Stamp size={15} /></button>
      {ab && <Modal titulo={`Protesto · ${t.titulo}`} onClose={() => setAb(false)} largura={480}
        rodape={<>{pr && <button onClick={() => salvar(true)} disabled={st} className="mr-auto text-sm font-semibold" style={{ color: C.red }}>Sustar / retirar protesto</button>}
          <BtnS onClick={() => setAb(false)}>Cancelar</BtnS>
          <BtnP onClick={() => salvar(false)} disabled={st || !f.cartorio || !f.prazo || !(tot >= principal)}>{st ? <Loader2 size={14} className="animate-spin" /> : null} Salvar protesto</BtnP></>}>
        <div className="whitespace-normal text-left">
        <div className="text-xs mb-3" style={{ color: C.sub }}>{t.parceiro} · vencida em {(t.vencimentoOriginal || t.vencimento).split("-").reverse().join("/")} · valor da conta <b style={{ color: C.text }}>{brl(principal)}</b></div>
        <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Tabelionato de Protesto de Títulos de BH</div>
        <div className="grid grid-cols-4 gap-2 mb-3">
          {[1, 2, 3, 4].map((n) => <button key={n} type="button" onClick={() => setF({ ...f, cartorio: n })} className="py-2 rounded-lg text-sm font-bold"
            style={f.cartorio === n ? { background: "#E9EDF3", color: "#001E41" } : { border: `1px solid ${C.line}`, color: C.text, background: "#fff" }}>{n}º</button>)}
          <button type="button" onClick={() => setF({ ...f, cartorio: "DIGITAL" })} className="col-span-4 py-2 rounded-lg text-sm font-bold"
            style={f.cartorio === "DIGITAL" ? { background: "#E9EDF3", color: "#001E41" } : { border: `1px solid ${C.line}`, color: C.text, background: "#fff" }}>Protesto digital</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs" style={{ color: C.sub }}>Data máxima de pagamento<input type="date" value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} className="block w-full mt-1 px-2 py-1.5 rounded-lg text-sm" style={{ border: `1px solid ${C.line}` }} /></label>
          <label className="text-xs" style={{ color: C.sub }}>Valor total a pagar (R$)<input value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} inputMode="decimal" placeholder="0,00" className="block w-full mt-1 px-2 py-1.5 rounded-lg text-sm text-right font-semibold" style={{ border: `1px solid ${C.accent}` }} /></label>
        </div>
        {tot > 0 && <div className="grid grid-cols-2 gap-3 mt-3 text-sm">
          <div className="rounded-lg px-3 py-2" style={{ background: C.panel2 }}><div className="text-[10px] font-semibold uppercase" style={{ color: C.sub }}>Principal · conta original</div><b>{brl(principal)}</b></div>
          <div className="rounded-lg px-3 py-2" style={{ background: taxas < 0 ? C.redSoft : C.yellowSoft }}><div className="text-[10px] font-semibold uppercase" style={{ color: taxas < 0 ? C.red : C.yellow }}>Taxas · Taxas de protesto</div><b>{taxas < 0 ? "total menor que a conta" : brl(taxas)}</b></div>
        </div>}
        <div className="text-[11px] mt-3" style={{ color: C.sub }}>Ao salvar, a conta passa a valer o total, vence na data máxima e o rateio separa o principal (conta-caixa original) e as taxas (<b>2134100 TAXAS DE PROTESTO</b>, em 06. Impostos e juros da DRE). Na baixa, cada parte vai para a sua conta.</div>
        </div>
      </Modal>}
    </>
  );
}
const BtnP = ({ onClick, children, disabled, title }) => (
  <button onClick={onClick} title={title} disabled={disabled} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent, opacity: disabled ? 0.5 : 1 }}>{children}</button>
);
const BtnS = ({ onClick, children, cor, title }) => (
  <button onClick={onClick} title={title} className={`ce-bt ce-bt-p ${cor === C.red ? "ce-bt-r " : ""}flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold`} style={{ border: `1px solid ${C.line}`, color: cor || C.text, background: C.panel }}>{children}</button>
);

/* ---------- rateio (contas-caixa) ---------- */
function Rateio({ contas, valor, value, onChange }) {
  const lista = value && value.length ? value : [{ contaId: null, pct: 100 }];
  const ativas = useMemo(() => contas.filter((c) => c.ativo), [contas]);
  const porId = useMemo(() => Object.fromEntries(contas.map((c) => [c.id, c])), [contas]);
  const alt = (i, k, v) => onChange(lista.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const tot = lista.reduce((s, r) => s + (Number(r.pct) || 0), 0);
  // divide o que falta igualmente entre as linhas sem percentual
  const dividirIgual = () => {
    const n = lista.length || 1;
    const base = Math.floor((100 / n) * 100) / 100;
    onChange(lista.map((r, i) => ({ ...r, pct: i === n - 1 ? r2pct(100 - base * (n - 1)) : base })));
  };
  return (
    <div>
      {lista.map((r, i) => (
        <div key={i} className="flex items-center gap-2 mb-1.5">
          <ContaSelect conta={porId[r.contaId]} contas={ativas} onPick={(id) => alt(i, "contaId", id)} />
          {lista.length > 1 && (
            <>
              <div className="relative" style={{ width: 80 }}>
                <input value={r.pct} onChange={(e) => alt(i, "pct", lerNum(e.target.value))} className="w-full text-right rounded px-2 py-1.5 text-sm outline-none" style={{ ...inpS, paddingRight: 18 }} />
                <span className="absolute right-2 top-2 text-[10px]" style={{ color: C.sub }}>%</span>
              </div>
              <span className="text-xs text-right" style={{ color: C.sub, width: 90 }}>{brl((valor * (Number(r.pct) || 0)) / 100)}</span>
              <button type="button" onClick={() => onChange(lista.filter((_, j) => j !== i))} style={{ color: C.sub }}><X size={14} /></button>
            </>
          )}
        </div>
      ))}
      <div className="flex items-center gap-3 text-xs">
        <button type="button" onClick={() => {
          const resto = Math.max(0, Math.round((100 - tot) * 100) / 100);
          onChange([...lista, { contaId: null, pct: resto || 0 }]);
        }} className="flex items-center gap-1 font-semibold" style={{ color: "#001E41" }}><Plus size={13} /> Ratear em mais contas</button>
        {lista.length > 1 && (
          <>
            <button type="button" onClick={dividirIgual} className="font-semibold" style={{ color: "#001E41" }}>dividir igualmente</button>
            <span style={{ color: Math.abs(tot - 100) > 0.01 ? C.red : C.green }}>Total {brl(tot)}%</span>
          </>
        )}
      </div>
    </div>
  );
}
const r2pct = (n) => Math.round(Number(n || 0) * 100) / 100;
const semAc = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

// Campo de conta-caixa: abre a lista inteira ao clicar e vai filtrando conforme você digita.
function ContaSelect({ conta, contas, onPick }) {
  const rotulo = conta ? `${conta.codigo} · ${conta.nome}` : "";
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [i, setI] = useState(0);
  const caixa = useRef(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (caixa.current && !caixa.current.contains(e.target)) { setAberto(false); setBusca(""); } };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  const filtradas = useMemo(() => {
    const b = semAc(busca).trim();
    if (!b) return contas;
    const termos = b.split(/\s+/);
    return contas.filter((c) => { const alvo = semAc(`${c.codigo} ${c.nome}`); return termos.every((t) => alvo.includes(t)); });
  }, [contas, busca]);
  useEffect(() => { setI(0); }, [busca]);

  const escolher = (c) => { onPick(c.id); setAberto(false); setBusca(""); };
  const tecla = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(filtradas.length - 1, x + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (filtradas[i]) escolher(filtradas[i]); }
    else if (e.key === "Escape") { setAberto(false); setBusca(""); }
  };

  return (
    <div ref={caixa} className="relative flex-1" style={{ minWidth: 220 }}>
      <input
        value={aberto ? busca : rotulo}
        onFocus={() => { setAberto(true); setBusca(""); }}
        onClick={() => setAberto(true)}
        onChange={(e) => { setBusca(e.target.value); setAberto(true); }}
        onKeyDown={tecla}
        placeholder={conta ? rotulo : "Clique e escolha a conta-caixa"}
        className={inp} style={{ ...inpS, borderColor: conta ? C.line : C.yellow }} />
      <ChevronDown size={14} className="absolute right-2 top-2.5 pointer-events-none" style={{ color: C.sub }} />
      {aberto && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-lg overflow-auto"
          style={{ background: C.panel, border: `1px solid ${C.line}`, maxHeight: 260, boxShadow: "0 8px 24px rgba(0,0,0,.12)" }}>
          {!filtradas.length && <div className="px-3 py-2 text-xs" style={{ color: C.sub }}>Nenhuma conta com "{busca}".</div>}
          {filtradas.map((c, k) => (
            <button key={c.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(c)} onMouseEnter={() => setI(k)}
              className="w-full text-left px-3 py-1.5 text-sm flex items-center gap-2"
              style={{ background: k === i ? C.accentSoft : "transparent", color: C.text }}>
              <span className="font-mono text-xs" style={{ color: C.sub, width: 62 }}>{c.codigo}</span>
              <span className="flex-1 truncate">{c.nome}</span>
              {conta && c.id === conta.id && <CheckCircle2 size={13} style={{ color: C.green }} />}
            </button>
          ))}
          <div className="px-3 py-1.5 text-[10px]" style={{ color: C.sub, borderTop: `1px solid ${C.line}` }}>
            {filtradas.length} de {contas.length} contas · digite para filtrar por código ou nome
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================ */
// v779 — #33: prévia e envio da cobrança semanal
function CobrancaSemanalModal({ user, onClose }) {
  const [d, setD] = useState(null);
  const [st, setSt] = useState("");
  useEffect(() => { fetch(`/api/fin/cobranca-semanal?u=${user.id}`).then((r) => r.json()).then(setD).catch((e) => setD({ error: e.message })); }, []);
  const enviar = async () => {
    if (!(await confirmar(`Enviar agora os e-mails da semana para ${(d?.clientes || []).filter((c) => c.emails.length).length} cliente(s)?`))) return;
    setSt("Enviando…");
    const r = await fetch("/api/fin/cobranca-semanal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, forcar: true }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setSt(r.error ? r.error : `${r.enviados} e-mail(s) enviado(s).${r.semEmail?.length ? ` Sem e-mail: ${r.semEmail.join(", ")}.` : ""}${r.erros?.length ? ` Erros: ${r.erros.join("; ")}` : ""}`);
  };
  const m = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onMouseDown={onClose}>
      <div className="rounded-xl w-full max-w-2xl p-5 overflow-y-auto" style={{ background: "#fff", maxHeight: "85vh" }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="text-lg font-bold mb-1" style={{ color: C.navy || "#001E41" }}>Cobrança semanal por e-mail</div>
        <div className="text-xs mb-3" style={{ color: C.sub }}>Toda sexta às 17h cada cliente recebe os boletos emitidos para ele na semana (e-mail "p/ NFs e Boletos" do cadastro). Sem boletos, não envia.</div>
        {!d ? <div className="text-sm" style={{ color: C.sub }}>Carregando…</div> : d.error ? <div className="text-sm" style={{ color: C.red }}>{d.error}</div> : <>
          <div className="text-sm mb-2">Semana {String(d.de).split("-").reverse().join("/")} a {String(d.ate).split("-").reverse().join("/")}{d.jaEnviada ? " · já enviada" : ""}</div>
          {!d.clientes.length ? <div className="text-sm" style={{ color: C.sub }}>Nenhum boleto emitido nesta semana.</div> :
          <table className="w-full text-xs mb-3"><thead><tr style={{ color: C.sub }}><th className="text-left py-1">Cliente</th><th className="text-left">E-mail</th><th className="text-right">Boletos</th><th className="text-right">Total</th></tr></thead>
            <tbody>{d.clientes.map((c, i) => <tr key={i} style={{ borderTop: `1px solid ${C.line}` }}><td className="py-1">{c.cliente}</td><td style={{ color: c.emails.length ? C.text : C.red }}>{c.emails.join(", ") || "sem e-mail no cadastro"}</td><td className="text-right">{c.boletos}</td><td className="text-right">{m(c.total)}</td></tr>)}</tbody></table>}
          {st && <div className="text-sm mb-2" style={{ color: C.text }}>{st}</div>}
          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="px-3 py-1.5 rounded text-sm" style={{ color: C.sub }}>Fechar</button>
            {d.clientes.some((c) => c.emails.length) && <button onClick={enviar} className="ce-bt ce-bt-p px-3 py-1.5 rounded text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>Enviar agora</button>}
          </div>
        </>}
      </div>
    </div>
  );
}

let _destaqueId = null;
let _pendPorTit = {};   // v1027 — comprovante do celular pendente de confirmação por conta
let _abrirPend = null;
let _buscaAtual = "";   // v952 — busca da lista (mostra o item da conta da semana que bateu)
// v1241 — seletor MERIDIAN / NORT / LOJA. A Meridian continua exatamente como era; NORT e LOJA usam o financeiro da NORT
//   (as mesmas contas do Portal NORT, separadas por empresa) com formas simples: PIX, cartão e dinheiro.
// v1781 — visualização: consolidado (todas as empresas), Meridian, NORT ou loja física
const EMPRESAS_FIN = [["CONSOLIDADO", "Consolidado"], ["MERIDIAN", "Meridian"], ["NORT", "NORT"], ["LOJA", "Loja física"]];
export default function ContasPagarReceber({ user, inicial = null }) {
  const [empresa, setEmpresa0] = useState("MERIDIAN");
  const [ir, setIr] = useState(null);   // conta aberta pelo consolidado: { empresa, n, inicial | tipo, mes, busca }
  useEffect(() => { if (inicial) return; try { const e = localStorage.getItem("fin.empresa"); if (EMPRESAS_FIN.some(([k]) => k === e)) setEmpresa0(e); } catch {} }, []);
  const setEmpresa = (e) => { setIr(null); setEmpresa0(e); try { localStorage.setItem("fin.empresa", e); } catch {} };
  const abrir = (t) => {
    const mes = t.vencimento.slice(0, 7);
    setIr({ n: Date.now(), ...(t.fonte === "MERIDIAN" ? { inicial: { tipo: t.tipo, tituloId: t.id, mes, de: t.vencimento, ate: t.vencimento } } : { tipo: t.tipo, mes, busca: t.titulo }) });
    setEmpresa0(t.fonte);
  };
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <label className="flex items-center gap-2 text-xs" style={{ color: C.sub }}>Visualização
          <select value={empresa} onChange={(e) => setEmpresa(e.target.value)} className="rounded-md px-2 py-1 text-xs font-medium outline-none" style={{ ...inpS, color: C.navy }}>
            {EMPRESAS_FIN.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </label>
        {ir && <button onClick={() => setEmpresa("CONSOLIDADO")} className="flex items-center gap-1 text-xs font-medium" style={{ color: C.navy }}><ChevronLeft size={13} /> voltar ao consolidado</button>}
      </div>
      {empresa === "CONSOLIDADO" ? <ContasConsolidado user={user} onAbrir={abrir} />
        : empresa === "MERIDIAN" ? <ContasMeridian key={ir?.n || "m"} user={user} inicial={ir?.inicial || inicial} />
        : <ContasEmpresa key={`${empresa}${ir?.n || ""}`} empresa={empresa} user={user} inicial={ir} />}
    </div>
  );
}

// v1781 — todos os lançamentos das três empresas numa lista só, com o nome da empresa na frente. Clicar abre a conta na empresa dela.
const COR_EMP = { MERIDIAN: ["MERIDIAN", "#001E41", "#E9EDF3"], NORT: ["NORT", "#7A4B00", "#FFF1D6"], LOJA: ["LOJA FÍSICA", "#0B6B62", "#E0F4F1"] };
export function juntarEmpresas(tipo, dIni, dFim, meridian, nort, loja) {
  const l = [];
  for (const t of meridian || []) {
    if (t.status === "CANCELADO") continue;
    // conta "NORT - …" é da NORT, paga pela Meridian: continua no contas a pagar da Meridian, mas aqui leva o nome NORT
    const s = situacao(t), doNort = /^NORT - /.test(t.titulo || "");
    const grupo = ["ABER", "PREV"].includes(s.k) ? "ABERTO" : s.k === "VENC" ? "VENC" : s.k === "ANTEC" ? "ANTEC" : "PAGO";
    l.push({ chave: `F${t.id}`, id: t.id, fonte: "MERIDIAN", emp: doNort ? "NORT" : "MERIDIAN", pelaMeridian: doNort, tipo, titulo: t.titulo, parceiro: t.parceiro, doc: t.numeroDoc, valor: t.valor, vencimento: t.vencimento, sit: s, grupo });
  }
  for (const [emp, ts] of [["NORT", nort], ["LOJA", loja]]) for (const t of ts || []) {
    if (t.vencimento < dIni || t.vencimento > dFim) continue;   // a API traz também as atrasadas de antes do período
    const h = hojeISO(), pago = t.status === "PAGO", venc = !pago && t.vencimento < h;
    l.push({ chave: `${emp}${t.id}`, id: t.id, fonte: emp, emp, interno: !!t.meridian, tipo, titulo: t.descricao, parceiro: t.parceiro, doc: t.numeroDoc, valor: t.valor, vencimento: t.vencimento, grupo: pago ? "PAGO" : venc ? "VENC" : "ABERTO",
      sit: pago ? { t: `${tipo === "PAGAR" ? "Pago" : "Recebido"} ${dBR(t.dataPagamento).slice(0, 5)}`, c: C.green, bg: C.greenSoft } : venc ? { t: "Vencido", c: C.red, bg: C.redSoft } : { t: "Em aberto", c: C.blue, bg: C.blueSoft } });
  }
  return l.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.emp.localeCompare(b.emp) || String(a.titulo).localeCompare(String(b.titulo)));
}
function ContasConsolidado({ user, onAbrir }) {
  const [tipo, setTipo] = useState("PAGAR");
  const [dIni, setDIni] = useState(hojeISO()), [dFim, setDFim] = useState(hojeISO());
  const [l, setL] = useState(null), [falhas, setFalhas] = useState([]);
  const [busca, setBusca] = useState(""), [fSit, setFSit] = useState("TODOS"), [ord, setOrd] = useState({ k: "vencimento", d: 1 });
  const vez = useRef(0);
  const carregar = async () => {
    const n = ++vez.current, fim = dFim < dIni ? dIni : dFim;
    const emp = (e) => api(`/api/fin/empresa?u=${user.id}&empresa=${e}&tipo=${tipo}&de=${dIni}&ate=${fim}`).then((j) => j.titulos || []);
    const r = await Promise.allSettled([api(`/api/fin/titulos?u=${user.id}&tipo=${tipo}&de=${dIni.slice(0, 7)}&ate=${dIni.slice(0, 7)}&dIni=${dIni}&dFim=${fim}`).then((j) => j.periodo || []), emp("NORT"), emp("LOJA")]);
    if (n !== vez.current) return;   // resposta de um filtro antigo
    setFalhas(r.map((x, i) => (x.status === "rejected" ? `${["Meridian", "NORT", "Loja física"][i]}: ${x.reason?.message || "erro"}` : null)).filter(Boolean));
    setL(juntarEmpresas(tipo, dIni, fim, ...r.map((x) => x.value || [])));
  };
  useEffect(() => { setL(null); carregar(); }, [tipo, dIni, dFim]);
  useAtualizaSozinho(() => carregar());
  useEffect(() => { try { document.title = `ERP Meridian - ${tipo === "PAGAR" ? "Contas a pagar" : "Contas a receber"} · Consolidado`; } catch {} }, [tipo]);
  const P = tipo === "PAGAR";
  const sem = (x) => String(x || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const n = sem(busca.trim());
  const lista = (l || []).filter((t) => (fSit === "TODOS" || (fSit === "ABERTOS" ? t.grupo !== "PAGO" : t.grupo === fSit)) && (!n || sem(`${COR_EMP[t.emp][0]} ${t.titulo} ${t.parceiro} ${t.doc}`).includes(n) || brl(t.valor).includes(n)))
    .sort((a, b) => { const x = a[ord.k], y = b[ord.k]; return ord.d * (typeof x === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), "pt-BR")); });
  const soma = (f) => lista.filter(f).reduce((a, t) => a + t.valor, 0);
  const interno = soma((t) => t.interno);
  const cab = (k, t, dir) => <th className={`px-3 py-2 font-semibold ${dir ? "text-right" : ""}`}><button onClick={() => setOrd((o) => ({ k, d: o.k === k ? -o.d : 1 }))} title="Ordenar">{t}{ord.k === k ? (ord.d > 0 ? " ↑" : " ↓") : ""}</button></th>;
  const m = mesAtual(), h = hojeISO();
  return (
    <div>
      <div className="flex gap-1 mb-4" style={{ borderBottom: `1px solid ${C.line}` }}>
        {[["PAGAR", "Contas a pagar", TrendingDown], ["RECEBER", "Contas a receber", TrendingUp]].map(([k, t, I]) => (
          <button key={k} onClick={() => { setTipo(k); setFSit("TODOS"); }} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium"
            style={{ color: tipo === k ? C.accent : C.sub, borderBottom: tipo === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}><I size={15} /> {t}</button>
        ))}
      </div>
      <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        {[["Total no período", soma(() => true), C.navy, interno ? `inclui ${moeda(interno)} de acertos com a Meridian` : null], ...["MERIDIAN", "NORT", "LOJA"].map((e) => [{ MERIDIAN: "Meridian", NORT: "NORT", LOJA: "Loja física" }[e], soma((t) => t.emp === e), C.navy, `${lista.filter((t) => t.emp === e).length} conta(s)`]), ["Em aberto", soma((t) => t.grupo !== "PAGO"), C.blue], ["Vencido", soma((t) => t.grupo === "VENC"), C.red]].map(([t, v, cor, extra]) => (
          <div key={t} className="rounded-xl px-4 py-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="text-xs" style={{ color: C.sub }}>{t}</div>
            <div className="font-bold" style={{ color: l ? cor : C.sub, fontSize: 17 }}>{l ? moeda(v) : "…"}</div>
            {extra && l && <div className="text-[10px]" style={{ color: C.sub }}>{extra}</div>}
          </div>
        ))}
      </div>
      <div className="ce-filtros flex flex-wrap items-end gap-2 mb-3">
        <div className="relative"><Search size={14} className="absolute left-2.5 top-2" style={{ color: C.sub }} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa, título, nome, nº ou valor…" className="rounded-lg pl-8 pr-3 py-1.5 text-xs outline-none" style={{ ...inpS, width: 260 }} /></div>
        <label className="text-xs" style={{ color: C.sub }}>De<input type="date" value={dIni} onChange={(e) => e.target.value && setDIni(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
        <label className="text-xs" style={{ color: C.sub }}>Até<input type="date" value={dFim} min={dIni} onChange={(e) => e.target.value && setDFim(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} /></label>
        <div className="flex flex-wrap items-end gap-1">
          <BotaoDia ini={dIni} fim={dFim} onDia={(v) => { setDIni(v); setDFim(v); }} />
          {[["Semana atual", segundaDaSemana(h), somaDias(segundaDaSemana(h), 4)], ["Mês até hoje", `${m}-01`, h], ["Mês atual", `${m}-01`, fimDoMes(m)], ["Próximo mês", `${somaMes(m, 1)}-01`, fimDoMes(somaMes(m, 1))], ["Mês anterior", `${somaMes(m, -1)}-01`, fimDoMes(somaMes(m, -1))]].map(([t, a, b]) => (
            <button key={t} onClick={() => { setDIni(a); setDFim(b); }} className="px-2 py-1.5 rounded-md text-xs font-medium"
              style={dIni === a && dFim === b ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>{t}</button>
          ))}
        </div>
        <select value={fSit} onChange={(e) => setFSit(e.target.value)} className="rounded-lg px-2 py-1.5 text-xs outline-none" style={inpS}>
          <option value="TODOS">Todas as situações</option><option value="ABERTOS">Em aberto (com vencidos)</option><option value="VENC">Vencidos</option>
          {!P && <option value="ANTEC">Antecipados aguardando o cliente</option>}<option value="PAGO">{P ? "Pagos" : "Recebidos"}</option>
        </select>
      </div>
      {falhas.length > 0 && <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: C.redSoft, color: C.red }}>Lista incompleta. {falhas.join(" · ")}</div>}
      <div className="rounded-xl overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between px-4 py-2.5 text-sm font-bold" style={{ background: C.panel2, color: C.navy }}>
          <span>{dIni === dFim ? dBR(dIni) : `${dBR(dIni)} a ${dBR(dFim)}`} · {l ? `${lista.length} conta(s)` : "carregando…"}</span><span>{l ? moeda(soma(() => true)) : ""}</span></div>
        <div className="overflow-x-auto"><table className="ce-centro w-full text-xs">
          <thead><tr className="text-left" style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>{cab("vencimento", "Vencimento")}{cab("emp", "Lançamento")}{cab("parceiro", P ? "Fornecedor" : "Cliente")}{cab("valor", "Valor", true)}{cab("grupo", "Situação")}</tr></thead>
          <tbody>
            {lista.map((t) => { const [nm, cor, bg] = COR_EMP[t.emp]; return (
              <tr key={t.chave} onClick={() => onAbrir(t)} title={`Abrir em ${t.fonte === "MERIDIAN" ? "Meridian" : COR_EMP[t.fonte][0]}`} className="hover:bg-gray-50 cursor-pointer" style={{ borderBottom: `1px solid ${C.line}` }}>
                <td className="px-3 py-2 whitespace-nowrap font-semibold" style={{ color: t.grupo === "VENC" ? C.red : C.text }}>{dBR(t.vencimento)}</td>
                <td className="px-3 py-2"><div className="flex items-center gap-2" style={{ maxWidth: 480 }}>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 text-center" style={{ background: bg, color: cor, minWidth: 74 }}>{nm}</span>
                  <span className="min-w-0"><span className="font-semibold block truncate" style={{ color: C.navy }}>{t.titulo}</span>
                    <span className="block truncate" style={{ color: C.sub }}>{[t.doc, t.pelaMeridian && "no contas a pagar da Meridian", t.interno && "acerto com a Meridian"].filter(Boolean).join(" · ")}</span></span></div></td>
                <td className="px-3 py-2"><div className="truncate" style={{ maxWidth: 240 }}>{t.parceiro || "—"}</div></td>
                <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{brl(t.valor)}</td>
                <td className="px-3 py-2"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ background: t.sit.bg, color: t.sit.c }}>{t.sit.t}</span></td>
              </tr>); })}
            {l && !lista.length && <tr><td colSpan={5} className="px-3 py-8 text-center" style={{ color: C.sub }}>Nenhum lançamento neste período.</td></tr>}
          </tbody>
        </table></div>
      </div>
    </div>
  );
}

// v1241 — contas a pagar e a receber da NORT ou da loja física
function ContasEmpresa({ empresa, user, inicial = null }) {
  const [tipo, setTipo] = useState(inicial?.tipo || "RECEBER");
  const [contas, setContas] = useState(null);
  const [aguard, setAguard] = useState([]);
  const nome = empresa === "LOJA" ? "loja física" : "NORT";
  // o componente do portal fala com /api/portal/fin: aqui vai para /api/fin/empresa (usuário do financeiro + empresa)
  const apiE = async (url, opts = {}) => {
    const u = new URL(url.replace("/api/portal/fin", "/api/fin/empresa"), window.location.origin);
    let body = opts.body;
    if (opts.method === "POST") body = JSON.stringify({ ...JSON.parse(opts.body || "{}"), u: user.id, empresa });
    else { u.searchParams.set("u", String(user.id)); u.searchParams.set("empresa", empresa); }
    const r = await fetch(u.pathname + u.search, { method: opts.method || "GET", headers: { "Content-Type": "application/json" }, body, cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) throw new Error(d.error || "Erro");
    return d;
  };
  const lerAguard = () => apiE("/api/portal/fin?aguardando=1").then((j) => setAguard(j.pedidos || [])).catch(() => setAguard([]));
  useEffect(() => { apiE("/api/portal/fin?contas=1").then((j) => setContas(j.contas || [])).catch((e) => { setContas([]); alerta(e.message); }); lerAguard(); }, []);
  useEffect(() => { try { document.title = `ERP Meridian - ${tipo === "PAGAR" ? "Contas a pagar" : "Contas a receber"} · ${empresa === "LOJA" ? "Loja" : "NORT"}`; } catch {} }, [tipo]);
  return (
    <div>
      <div className="flex gap-1 mb-4" style={{ borderBottom: `1px solid ${C.line}` }}>
        {[["PAGAR", "Contas a pagar", TrendingDown], ["RECEBER", "Contas a receber", TrendingUp], ...(empresa === "NORT" ? [["CONTAB", "Contabilidade", Building2]] : [])].map(([k, t, I]) => (
          <button key={k} onClick={() => setTipo(k)} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium"
            style={{ color: tipo === k ? C.accent : C.sub, borderBottom: tipo === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}><I size={15} /> {t}</button>
        ))}
        <span className="ml-auto self-center text-xs" style={{ color: C.sub }}>Financeiro da {nome}{tipo === "CONTAB" ? "" : " · PIX, cartão e dinheiro"}</span>
      </div>
      {tipo === "RECEBER" && aguard.length > 0 && <div className="rounded-lg px-4 py-3 mb-3 text-sm" style={{ background: "#FFF6DD", border: "1px solid #C0840155" }}>
        <div className="font-semibold mb-1 flex items-center gap-1" style={{ color: "#C08401" }}><AlertTriangle size={14} /> {aguard.length} pedido(s) aguardando a baixa da entrada</div>
        <div className="text-xs mb-1" style={{ color: C.sub }}>Só seguem para layout, compras, PCP e DTF/sublimação depois que a conta "ENTRADA" (marcada TRAVA O PEDIDO) for baixada aqui.</div>
        {aguard.map((p) => <div key={p.id} className="text-xs py-0.5" style={{ color: C.text }}><b>{p.numero}</b> · {p.clienteNome}</div>)}
      </div>}
      {tipo === "CONTAB" ? <NortContabilidade user={user} /> : contas == null ? <div className="flex items-center gap-2 py-6" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Carregando…</div>
        : <TitulosEmpresa key={tipo} mesInicial={inicial?.mes} buscaInicial={inicial?.tipo === tipo ? inicial?.busca : ""} tipo={tipo} api={apiE} contas={contas} simples onMudou={lerAguard} rotulo={empresa === "LOJA" ? "Loja física" : "NORT"} />}
    </div>
  );
}

function ContasMeridian({ user, inicial = null }) {
  const [tipo, setTipo] = useState(inicial?.tipo || "PAGAR");   // v365 — pode abrir já filtrado
  const [mes, setMes] = useState(inicial?.mes || mesAtual());
  const [cobSem, setCobSem] = useState(false);   // v779
  _destaqueId = inicial?.tituloId || null;   // v761 — conta aberta pela mensagem fica destacada
  // v787 — sem depender de "d" (declarado abaixo: referência antes da declaração quebrava a tela); tenta até a linha aparecer
  useEffect(() => { if (!inicial?.tituloId) return; let n = 0; const t = setInterval(() => { const el = document.getElementById(`tit-${inicial.tituloId}`); if (el || ++n > 20) { clearInterval(t); el?.scrollIntoView({ block: "center", behavior: "smooth" }); } }, 500); return () => clearInterval(t); }, [inicial?.tituloId]);
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState(inicial?.busca || "");
  const [fSit, setFSit] = useState("TODOS");
  const [soCompra, setSoCompra] = useState(false);
  const [soRec, setSoRec] = useState(false);   // v196: só contas recorrentes   // filtro rápido: só contas vindas de NF de compra (XML)
  const [modal, setModal] = useState(null);
  const [confBanco, setConfBanco] = useState(false);   // v823
  // v835 — guia do navegador mostra a guia interna: "ERP Meridian - Contas a pagar"
  useEffect(() => {
    const n = { PAGAR: "Contas a pagar", RECEBER: "Contas a receber", ANTECIPACOES: "Antecipações", ATRASADAS: "Atrasados", EXECUCOES: "Execuções", PERDAS: "Perdas", RECORRENTES: "Recorrentes", NORT: "NORT", LIXEIRA: "Lixeira" }[tipo];
    try { document.title = `ERP Meridian - ${n || "Contas a pagar e receber"}`; } catch {}
  }, [tipo]);
  useEffect(() => () => { try { if (window.__ceTituloBase) document.title = window.__ceTituloBase; } catch {} }, []);   // saiu do contas: volta ao nome da tela
  const [aviso, setAviso] = useState("");
  // lista por período (de / até, pelo vencimento) — abre no dia de hoje
  const [dIni, setDIni] = useState(inicial?.de || hojeISO());
  const [dFim, setDFim] = useState(inicial?.ate || hojeISO());
  const [sel, setSel] = useState(() => new Set());   // contas marcadas para ação em lote
  const [selItens, setSelItens] = useState(() => new Map());   // v1571 — contas de dentro dos terceirizados/freelancers da semana: id → { valor, nome, tituloId }
  const marcarItem = (it, tid, on) => setSelItens((m) => { const n = new Map(m); on ? n.set(it.id, { valor: Number(it.valor) || 0, nome: it.nome, tituloId: Number(tid) }) : n.delete(it.id); return n; });
  const [lote, setLote] = useState(null);             // "baixar" | "excluir"

  const tipoApi = ABAS_FORA.includes(tipo) ? "RECEBER" : tipo;
  const [tickAtraso, setTickAtraso] = useState(0);
  // v172 — baixas pelo extrato: o sistema procura sozinho; só aparece quando há o que validar
  const [nBaixas, setNBaixas] = useState(0);
  // v1027 — comprovantes enviados pelo celular aguardando confirmação
  const [pendCel, setPendCel] = useState([]);
  const carregarPend = () => api(`/api/fin/comprovantes?u=${user.id}`).then((j) => setPendCel(j.pendentes || [])).catch(() => setPendCel([]));
  useEffect(() => { if (d && tipo === "PAGAR") carregarPend(); }, [d, tipo]);
  // v1485 — comprovantes de boletos (Bradesco) sem conta a pagar
  const [compSem, setCompSem] = useState([]);
  const carregarCompSem = () => api(`/api/fin/comprovantes-banco?u=${user.id}`).then((j) => setCompSem(j.itens || [])).catch(() => setCompSem([]));
  useEffect(() => { if (d && tipo === "PAGAR") carregarCompSem(); }, [d, tipo]);
  _pendPorTit = Object.fromEntries(pendCel.filter((p) => p.tituloId).map((p) => [p.tituloId, p]));
  _abrirPend = () => setModal({ t: "pendCel" });
  useEffect(() => { if (!d) return; api(`/api/fin/baixas?u=${user.id}&competencia=${mes}`).then((j) => setNBaixas((j.sugestoes || []).filter((x) => !x.lancamento.vista).length)).catch(() => setNBaixas(0)); }, [d, mes]);
  const carregar = () => api(`/api/fin/titulos?u=${user.id}&tipo=${tipoApi}&de=${mes}&ate=${mes}&dIni=${dIni}&dFim=${dFim < dIni ? dIni : dFim}`).then((j) => {
    setD(j); setErro("");
    if (j.dedupCompras?.removidas) setAviso(`${j.dedupCompras.removidas} conta(s) de compra lançada(s) em dobro foram unificadas: ficou a da NF (XML)${j.dedupCompras.baixasMovidas ? `, ${j.dedupCompras.baixasMovidas} baixa(s) passaram para ela` : ""}. As outras estão na Lixeira por 30 dias.`);
    if (j.autoMatriz?.criadas) setAviso(`${j.autoMatriz.criadas} contas recorrentes da Matriz de custos foram lançadas (previsões até 12 meses à frente). Confira dia, fornecedor e conta-caixa em Recorrências.`);
  }).catch((e) => setErro(e.message));
  useEffect(() => { if (!ABAS_FORA.includes(tipo) || !d || d.tipo !== "RECEBER") { setD(null); carregar(); } }, [tipo, mes]);
  useAtualizaSozinho(() => { if (!ABAS_FORA.includes(tipo)) carregar(); });   // v1376 — gravou algo (aqui ou em outra tela/aba): relê
  useEffect(() => { if (d && !ABAS_FORA.includes(tipo)) carregar(); }, [dIni, dFim]);
  useEffect(() => { setSel(new Set()); setSelItens(new Map()); }, [tipo]);
  // trocar o mês dos cards leva a lista para o mês inteiro; "hoje" volta para o dia
  const irMes = (m) => { setMes(m); setDIni(`${m}-01`); setDFim(fimDoMes(m)); };
  const irHoje = () => { setMes(mesAtual()); setDIni(hojeISO()); setDFim(hojeISO()); };
  // vencidos do mês dos cards: do dia 1 até ontem (ou o mês inteiro, se já passou)
  const verVencidosMes = () => { const ontem = somaDias(hojeISO(), -1), fim = fimDoMes(mes); setDIni(`${mes}-01`); setDFim(fim < ontem ? fim : ontem < `${mes}-01` ? `${mes}-01` : ontem); setFSit("VENC"); };
  useEffect(() => { if (tipo !== "PAGAR") setFSit((x) => (x === "PROTESTO" ? "TODOS" : x)); }, [tipo]);   // v1773 — protesto só existe no contas a pagar
  const verVencidos = () => { setDIni("2020-01-01"); setDFim(somaDias(hojeISO(), -1)); setFSit("VENC"); };
  const ok = (t, ms = 3000) => { setAviso(t); setTimeout(() => setAviso(""), ms); carregar(); };

  const contasPorId = useMemo(() => Object.fromEntries((d?.contas || []).map((c) => [c.id, c])), [d]);
  const P = tipo === "PAGAR";
  _buscaAtual = busca;
  const nomesDoc = useMemo(() => {   // v1056 — todos os nomes usados por cada CNPJ (raiz)
    const m = {};
    for (const t of [...(d?.periodo || []), ...(d?.titulos || []), ...(d?.atrasados || []), ...(d?.parceiros || [])]) { const k = raizDoc(t.documento || t.doc || t.cnpj); const nm = t.parceiro || t.nome; if (k && nm) m[k] = m[k]?.includes(nm) ? m[k] : `${m[k] || ""} ${nm}`; }
    return m;
  }, [d]);
  const lista = useMemo(() => {
    if (!d) return [];
    const n = busca.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    // v1056 — a busca soma com a situação escolhida (antes, v952, a busca ignorava o filtro e "em aberto" trazia os pagos)
    return (fSit === "SEMCONTA" ? d.semConta || [] : fSit === "CRITICA" ? d.comCritica || [] : fSit === "PROTESTO" ? d.protestados || [] : d.periodo || d.titulos).filter((t) => {
      if (n && !buscaBate(t, n, contasPorId, nomesDoc)) return false;
      if (soCompra && P && !ehCompra(t)) return false;
      if (soRec && !t.recorrenciaId) return false;
      const s = situacao(t).k;
      // v188 — receber: "em aberto" traz os antecipados que o cliente ainda não pagou (virtual); "em aberto real" só o que vai entrar no caixa
      const aberta = ["ABER", "VENC", "PREV"].includes(s);
      if (fSit !== "TODOS" && fSit !== "SEMCONTA" && fSit !== "CRITICA" && fSit !== "PROTESTO" && !(fSit === s
        || (fSit === "ABERTOS" && (aberta || (!P && antPendente(t)))) || (fSit === "VIRTUAL" && (aberta || antPendente(t)))
        || (fSit === "REAL" && aberta) || (fSit === "PAGO" && s === "LIQ"))) return false;
      return true;
    });
  }, [d, busca, fSit, contasPorId, soCompra, soRec, P, nomesDoc]);
  const antigos = useMemo(() => {
    const n = busca.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (n) return [];   // v952 — com busca, só o período escolhido
    return (d?.atrasados || []).filter((t) => t.vencimento < dIni && (!soCompra || !P || ehCompra(t)) && (!soRec || t.recorrenciaId));
  }, [d, dIni, busca, soCompra, soRec, P]);
  // cards = regime de caixa: as mesmas contas da lista (vencimento no período + situação + busca + filtros rápidos)
  const tot = useMemo(() => {
    const ls = lista.filter((t) => t.status !== "CANCELADO" && !(t.status === "PAGO" && /^NORT - /.test(t.titulo || "")));   // v830 — a paga da NORT aparece na lista, mas não soma nos cards
    const s = (f) => ls.filter(f).reduce((a, t) => a + t.valor, 0);
    return {
      total: s(() => true), pago: ls.filter((t) => t.status === "PAGO").reduce((a, t) => a + (t.valorPago ?? t.valor), 0),
      aberto: s((t) => t.status === "ABERTO"), virtual: s((t) => t.status === "ABERTO" || antPendente(t)), vencido: s((t) => t.status === "ABERTO" && t.vencimento < hojeISO()), previsao: s((t) => t.status === "ABERTO" && t.previsao),
      atrasados: (d?.atrasados || []).reduce((a, t) => a + t.valor, 0),
      vencidoTotal: d?.vencidoTotal || 0, vencidoTotalQtd: d?.vencidoTotalQtd || 0,
    };
  }, [d, lista]);
  // seleção: só contas em aberto; o resumo usa tudo que está na tela (período + vencidos anteriores)
  const porId = useMemo(() => Object.fromEntries([...(d?.periodo || []), ...(d?.titulos || []), ...(d?.atrasados || []), ...(d?.protestados || [])].map((t) => [t.id, t])), [d]);
  const marcados = [...sel].map((id) => porId[id]).filter((t) => t && t.status === "ABERTO");
  // v1571 — contas de dentro selecionadas (a conta inteira marcada já soma tudo: não conta de novo)
  const itensFora = [...selItens.entries()].filter(([, x]) => !sel.has(x.tituloId)).map(([id, x]) => ({ id, ...x }));
  const somaSelecao = Math.round((marcados.reduce((a, t) => a + t.valor, 0) + itensFora.reduce((a, x) => a + x.valor, 0)) * 100) / 100;
  const [relSel, setRelSel] = useState(false);   // v1137
  const marcar = (ids, on) => setSel((x) => { const n = new Set(x); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  const fazerLote = async (acao, dataPagamento) => {
    try {
      const r = await api("/api/fin/titulos/lote", "POST", { usuarioId: user.id, acao, ids: marcados.map((t) => t.id), dataPagamento });
      setLote(null); setSel(new Set());
      const ex = acao === "baixar"
        ? `${r.feitos} conta(s) ${P ? "baixada(s)" : "recebida(s)"}.`
        : `${r.excluidos} excluída(s)${r.cancelados ? `, ${r.cancelados} cancelada(s) (recorrência / semana)` : ""}.${r.boletos ? ` ${r.boletos} boleto(s) para cancelar no banco: gere e envie a remessa em Remessas e retornos.` : ""}`;
      ok(ex + (r.pulados ? ` ${r.pulados} pulada(s)${r.semValor ? " (sem valor)" : ""}.` : ""), r.boletos ? 15000 : 3000);
    } catch (e) { setErro(e.message); setLote(null); }
  };

  const acao = async (t, a, extra = {}) => {
    try {
      const r = await api(`/api/fin/titulos/${t.id}`, "PATCH", { usuarioId: user.id, acao: a, ...extra }); carregar();
      if (r?.ajustePedido) setModal({ t: "ajustePedido", d: r.ajustePedido });   // v824 — recebido diferente numa parcela de pedido
    } catch (e) { setErro(e.message); }
  };
  const abrirAjuste = async (t) => { try { const d = await api(`/api/fin/ajuste-pedido?u=${user.id}&tituloId=${t.id}`); setModal({ t: "ajustePedido", d }); } catch (e) { setErro(e.message); } };   // v824
  const excluir = async (t) => {
    if (!(await confirmar(t.recorrenciaId ? `Cancelar "${t.titulo}" de ${nomeMes(t.competencia)}? (os outros meses da recorrência continuam)` : `Excluir "${t.titulo}"? Ela fica 30 dias na Lixeira.${boletoNoBanco(t) ? AVISO_BOLETO : ""}`))) return;
    try { const r = await api(`/api/fin/titulos/${t.id}`, "DELETE", { usuarioId: user.id }); carregar(); if (r?.boleto) ok("Conta excluída. O cancelamento do boleto está em Remessas e retornos: gere a remessa e envie ao banco.", 15000); } catch (e) { setErro(e.message); }
  };

  return (
    <div>
      {/* pagar / receber */}
      <div className="flex gap-1 mb-4" style={{ borderBottom: `1px solid ${C.line}` }}>
        {[["PAGAR", "Contas a pagar", TrendingDown], ["RECEBER", "Contas a receber", TrendingUp], ["REMESSA", "Remessas e retornos", Send], ["ANTECIPACOES", "Antecipações", BadgePercent], ["ATRASADAS", "Atrasados, execuções e perdas", Clock],
          ["RECORRENTES", "Recorrentes", Repeat], ["NORT", "NORT", Handshake], ["LIXEIRA", "Lixeira", Trash2]].map(([k, t, I]) => {
          const ativo = tipo === k || (k === "ATRASADAS" && ABAS_ATRASO.includes(tipo));
          return (
          <button key={k} onClick={() => setTipo(k === "ATRASADAS" && ABAS_ATRASO.includes(tipo) ? tipo : k)} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium"
            style={{ color: ativo ? C.accent : C.sub, borderBottom: ativo ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}>
            <I size={15} /> {t}
          </button>
          );
        })}
        {/* v779 — #33: cobrança semanal por e-mail (prévia e envio manual) */}
        {tipo === "RECEBER" && user?.isMaster && <button onClick={() => setCobSem(true)} className="ce-bt ml-auto self-center shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold" style={{ color: C.accent, border: `1px solid ${C.accent}` }} title="E-mail toda sexta às 17h para cada cliente com os boletos emitidos na semana"><Mail size={13} /> Cobrança semanal</button>}
      </div>
      {cobSem && <CobrancaSemanalModal user={user} onClose={() => setCobSem(false)} />}

      {tipo === "RECORRENTES" && <Recorrentes user={user} contasPorId={contasPorId} dCtx={d} />}
      {ABAS_ATRASO.includes(tipo) && <AtrasoReceber key={tickAtraso} user={user} aba={tipo} setAba={setTipo} contasPorId={contasPorId} onEditar={(t) => setModal({ t: "titulo", item: t })} />}
      {tipo === "LIXEIRA" && <Lixeira user={user} />}
      {tipo === "NORT" && <Nort user={user} tick={tickAtraso} onEditar={(t) => setModal({ t: "titulo", item: t })} onBaixar={(t) => setModal({ t: "baixa", item: t })} />}
      {tipo === "ANTECIPACOES" && <Antecipacoes user={user} />}
      {tipo === "REMESSA" && <RemessaBradesco user={user} />}
      {tipo !== "RECORRENTES" && !ABAS_FORA.includes(tipo) && <>
      {/* NFs lançadas pelo Compras */}
      {false && P && d && d.nfsPendentes > 0 && (   /* v1452 — card removido: as contas das NFs do Compras são lançadas sozinhas */
        <button onClick={() => setModal({ t: "nfs" })} className="w-full flex items-center gap-2 px-4 py-3 mb-3 rounded-xl text-sm text-left" style={{ background: C.blueSoft, border: `1px solid ${C.blue}55`, color: C.text }}>
          <Inbox size={18} style={{ color: C.blue }} />
          <span className="flex-1"><b>{d.nfsPendentes} nota(s) fiscal(is)</b> lançada(s) pelo Compras aguardando virar conta a pagar.</span>
          <span className="font-semibold" style={{ color: C.blue }}>Ver notas →</span>
        </button>
      )}

      {/* crítica: contas sem conta-caixa */}
      {d && (d.semConta || []).length > 0 && (
        <button onClick={() => setFSit(fSit === "SEMCONTA" ? "TODOS" : "SEMCONTA")} className="w-full flex items-center gap-2 px-4 py-3 mb-4 rounded-xl text-sm text-left" style={{ background: C.redSoft, border: `1px solid ${C.red}55`, color: C.text }}>
          <AlertTriangle size={18} style={{ color: C.red }} />
          <span className="flex-1"><b>{d.semConta.length} conta(s) em aberto sem conta-caixa</b> ({moeda(d.semConta.reduce((a, t) => a + t.valor, 0))}). O rateio é obrigatório — edite cada uma e informe a conta.</span>
          <span className="font-semibold" style={{ color: C.red }}>{fSit === "SEMCONTA" ? "Voltar à lista" : "Ver contas →"}</span>
        </button>
      )}

      {/* crítica das recorrências */}
      {d && d.criticas.length > 0 && (
        <button onClick={() => setModal({ t: "conferir" })} className="w-full flex items-center gap-2 px-4 py-3 mb-4 rounded-xl text-sm text-left" style={{ background: C.yellowSoft, border: `1px solid ${C.yellow}55`, color: C.text }}>
          <CalendarClock size={18} style={{ color: C.yellow }} />
          <span className="flex-1"><b>{d.criticas.length} conta(s) recorrente(s)</b> com o valor do mês para conferir. Altere se mudou ou confirme se continua igual.</span>
          <span className="font-semibold" style={{ color: C.yellow }}>Conferir →</span>
        </button>
      )}

      {/* v1027 — comprovantes do celular pendentes de confirmação */}
      {P && pendCel.length > 0 && (
        <button onClick={() => setModal({ t: "pendCel" })} className="w-full flex items-center gap-2 px-4 py-3 mb-3 rounded-xl text-sm text-left"
          style={{ background: C.yellowSoft, border: `1px solid ${C.yellow}88`, color: C.text }}>
          <Smartphone size={18} style={{ color: C.yellow }} />
          <span className="flex-1"><b>{pendCel.length} comprovante(s) PENDENTE(S) DE CONFIRMAÇÃO</b> enviados pelo celular ({moeda(pendCel.reduce((a, p) => a + (Number(p.dados?.valor) || 0), 0))}). Confirme para baixar a conta ou rejeite.</span>
          <span className="font-semibold" style={{ color: C.yellow }}>Conferir →</span>
        </button>
      )}

      {/* v1485 — pagamentos dos comprovantes de boletos do Bradesco sem conta a pagar */}
      {P && compSem.length > 0 && (
        <button onClick={() => setModal({ t: "compSem" })} className="w-full flex items-center gap-2 px-4 py-3 mb-3 rounded-xl text-sm text-left"
          style={{ background: C.redSoft, border: `1px solid ${C.red}55`, color: C.text }}>
          <AlertTriangle size={18} style={{ color: C.red }} />
          <span className="flex-1"><b>{compSem.length} pagamento(s) dos comprovantes de boletos Bradesco sem conta a pagar</b> ({moeda(compSem.reduce((a, x) => a + (Number(x.valor) || 0), 0))}). Crie a conta retroativa (já vem preenchida) ou confirme a conta sugerida.</span>
          <span className="font-semibold" style={{ color: C.red }}>Resolver →</span>
        </button>
      )}

      {/* baixas sugeridas pelo extrato */}
      {d && nBaixas > 0 && (
        <button onClick={() => setModal({ t: "baixas" })} className="w-full flex items-center gap-2 px-4 py-3 mb-3 rounded-xl text-sm text-left"
          style={{ background: C.greenSoft, border: `1px solid ${C.green}55`, color: C.text }}>
          <Link2 size={18} style={{ color: C.green }} />
          <span className="flex-1"><b>{nBaixas} pagamento(s) do extrato</b> batem com contas lançadas deste mês. Confira e autorize a baixa.</span>
          <span className="font-semibold" style={{ color: C.green }}>Validar →</span>
        </button>
      )}

      {/* período + ações */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="flex items-center rounded-lg" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <button onClick={() => irMes(somaMes(mes, -1))} className="p-1" style={{ color: C.sub }}><ChevronLeft size={14} /></button>
          <div className="px-1 text-xs font-medium text-center" style={{ color: C.navy, minWidth: 104 }}>{nomeMes(mes)}</div>
          <button onClick={() => irMes(somaMes(mes, 1))} className="p-1" style={{ color: C.sub }}><ChevronRight size={14} /></button>
        </div>
        {(mes !== mesAtual() || dIni !== hojeISO() || dFim !== hojeISO()) && <button onClick={irHoje} className="text-xs underline" style={{ color: C.blue }}>hoje</button>}
        <div className="flex-1" />
        {d && <BotaoExcel onClick={() => {
          const ids = [...lista, ...(fSit === "VENC" ? antigos : [])].map((t) => t.id);
          const sitTxt = { TODOS: "", ABERTOS: "EM ABERTO", VENC: "VENCIDOS", PREV: "PREVISÕES", PAGO: P ? "PAGOS" : "RECEBIDOS", CANC: "CANCELADOS", SEMCONTA: "SEM CONTA-CAIXA", CRITICA: "COM CRÍTICA", PROTESTO: "PROTESTADOS", VIRTUAL: "EM ABERTO VIRTUAL", REAL: "EM ABERTO REAL", ANTEC: "ANTECIPADOS AGUARDANDO" }[fSit] ?? fSit;
          const per = ["SEMCONTA", "CRITICA", "PROTESTO"].includes(fSit) ? "QUALQUER VENCIMENTO" : `VENCIMENTO ${dBR(dIni)} A ${dBR(dFim < dIni ? dIni : dFim)}`;
          return exportarExcel(user, ids, [`CONTAS ${P ? "A PAGAR" : "A RECEBER"}`, per, sitTxt, busca && `BUSCA "${busca}"`, soCompra && P && "SÓ ENTRADA POR COMPRA"].filter(Boolean).join(" · "),
            `contas-a-${P ? "pagar" : "receber"}_${dIni}_a_${dFim < dIni ? dIni : dFim}.xlsx`);
        }} />}
        {!P && <BtnS onClick={() => setModal({ t: "boletos" })} cor={C.navy}><FileCode2 size={15} /> Boletos{marcados.length ? ` (${marcados.length})` : ""}</BtnS>}
        <BtnS onClick={() => setModal({ t: "ia" })} title="Analisar com IA"><Wand2 size={15} /> IA</BtnS>
        {/* v171 — importações saíram daqui: tudo entra pela Transmissão de arquivos · v1657 — atalho para ela aqui também */}
        <BtnS onClick={() => setModal({ t: "transmissao" })} title="Transmissão de arquivos"><Upload size={15} /> Transmissão</BtnS>
        <BtnP onClick={() => setModal({ t: "titulo", item: null })} title={P ? "Nova conta a pagar" : "Nova conta a receber"}><Plus size={15} /> Nova</BtnP>
      </div>
      {aviso && <div className="mb-3 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: C.greenSoft, color: C.green }}>{aviso}</div>}
      {erro && <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}

      {!d ? <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Carregando…</div> : (
        <>
          {/* totais do mês */}
          <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
            {[
              ...(P ? [[`Contas a pagar no período`, tot.total, C.navy, () => setFSit("TODOS"), "clique para listar todas as contas do período"],
                ["Em aberto no período", tot.aberto, C.blue, () => setFSit("ABERTOS"), "clique para listar as contas em aberto do período"]]
              : [["Em aberto virtual", tot.virtual, C.navy, () => setFSit("ABERTOS"), "a receber de fato + títulos antecipados que o cliente ainda não pagou — clique para listar"],
                ["Em aberto real", tot.aberto, C.blue, () => setFSit("REAL"), "só o que ainda vai entrar no caixa (sem os antecipados) — clique para listar"]]),
              ["Vencido no período", tot.vencido, C.red, () => setFSit("VENC"), "clique para listar os vencidos do período"],
              ["Vencido total", tot.vencidoTotal, C.red, verVencidos, `${tot.vencidoTotalQtd} conta(s) em aberto vencidas até ontem — clique para listar`],
            ].map(([t, v, c, click, dica]) => {
              const Tag = click ? "button" : "div";
              return (
                <Tag key={t} onClick={click || undefined} title={dica} className="rounded-xl px-4 py-3 text-left transition-shadow hover:shadow-sm"
                  style={{ background: C.panel, border: `1px solid ${t === "Vencido total" && v > 0 ? C.red + "55" : C.line}` }}>
                  <div className="text-xs flex items-center gap-1" style={{ color: C.sub }}>{t}{click && <Search size={12} style={{ color: C.accent }} />}</div>
                  <div className="text-lg font-bold" style={{ color: c }}>{moeda(v)}</div>
                </Tag>
              );
            })}
          </div>

          {/* filtro do período da lista */}
          {["SEMCONTA", "CRITICA", "PROTESTO"].includes(fSit) ? (
            <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
              <span className="px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5" style={{ background: C.redSoft, color: C.red }}>
                {fSit === "CRITICA" ? <><AlertTriangle size={14} /> Contas com crítica a conferir · qualquer vencimento</> : fSit === "PROTESTO" ? <><Stamp size={14} /> Contas protestadas em aberto · qualquer vencimento</> : "Todas as contas em aberto sem conta-caixa · qualquer vencimento"}
              </span>
              {fSit === "CRITICA" && lista.length > 0 && (
                <button onClick={async () => {
                  if (!(await confirmar(`Vistar as ${lista.length} crítica(s) listada(s)? As contas continuam em vermelho na lista, mas saem do botão Críticas.`))) return;
                  try { const r = await api("/api/fin/titulos/lote", "POST", { usuarioId: user.id, acao: "vistarCritica", ids: lista.map((t) => t.id) }); setFSit("TODOS"); ok(`${r.feitos} crítica(s) vistada(s).`); } catch (e) { setErro(e.message); }
                }} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.green, color: "#fff" }}><CheckCircle2 size={13} /> Vistar críticas</button>
              )}
              <button onClick={() => setFSit("TODOS")} className="text-xs underline" style={{ color: C.blue }}>voltar à lista do período</button>
            </div>
          ) : (
          <div className="ce-filtros flex flex-wrap items-end gap-2 mb-3">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-2" style={{ color: C.sub }} />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar título, fornecedor, nº da NF ou valor…" className="rounded-lg pl-8 pr-3 py-1.5 text-xs outline-none" style={{ ...inpS, width: 230 }} />
            </div>
            <label className="text-xs" style={{ color: C.sub }}>De
              <input type="date" value={dIni} onChange={(e) => e.target.value && setDIni(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} />
            </label>
            <label className="text-xs" style={{ color: C.sub }}>Até
              <input type="date" value={dFim} min={dIni} onChange={(e) => e.target.value && setDFim(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm outline-none" style={inpS} />
            </label>
            <div className="flex flex-wrap items-end gap-1">
              <BotaoDia ini={dIni} fim={dFim} onDia={(v) => { setDIni(v); setDFim(v); }} />   {/* v1567 */}
              {[["Semana atual", segundaDaSemana(hojeISO()), somaDias(segundaDaSemana(hojeISO()), 4)], ["Mês até hoje", `${mesAtual()}-01`, hojeISO()], ["Mês atual", `${mesAtual()}-01`, fimDoMes(mesAtual())], ["Próximo mês", `${somaMes(mesAtual(), 1)}-01`, fimDoMes(somaMes(mesAtual(), 1))], ["Mês anterior", `${somaMes(mesAtual(), -1)}-01`, fimDoMes(somaMes(mesAtual(), -1))]].map(([t, a, b]) => (
                <button key={t} onClick={() => { setDIni(a); setDFim(b); }} className="px-2 py-1.5 rounded-md text-xs font-medium"
                  style={dIni === a && dFim === b ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>{t}</button>
              ))}
            </div>
            <select value={fSit} onChange={(e) => { if (["PROTESTO", "SEMCONTA"].includes(e.target.value)) setBusca(""); setFSit(e.target.value); }} className="rounded-lg px-2 py-1.5 text-xs outline-none" style={inpS}>
              <option value="TODOS">Todas as situações</option><option value="ABERTOS">{P ? "Em aberto (inclui previsões)" : "Em aberto (inclui antecipados e previsões)"}</option>
              {!P && <option value="REAL">Em aberto real (sem antecipados)</option>}<option value="VENC">Vencidos</option>
              <option value="PREV">Previsões</option><option value="PAGO">{P ? "Pagos" : "Recebidos"}</option>
              {!P && <option value="ANTEC">Antecipados aguardando o cliente</option>}<option value="CANC">Cancelados</option>
              {P && <option value="PROTESTO">Protestados (todos)</option>}<option value="SEMCONTA">Sem conta-caixa (todas)</option>
            </select>
            {(d?.comCritica || []).length > 0 && <button onClick={() => setFSit("CRITICA")} title="Contas com crítica a conferir (qualquer data)"
              className="flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold"
              style={(d?.comCritica || []).length ? { background: C.redSoft, color: C.red, border: `1px solid ${C.red}55` } : { background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>
              <AlertTriangle size={14} /> Críticas · {(d?.comCritica || []).length}
            </button>}
            <button onClick={() => setSoRec((v) => !v)} title="Só as contas recorrentes (da Matriz / recorrências) — os demais filtros continuam valendo"
              className="flex items-center justify-center px-2 py-1.5 rounded-md text-xs font-bold"
              style={soRec ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { background: C.panel, color: C.roxo, border: `1px solid ${C.line}` }}>
              R{soRec ? " ✓" : ""}
            </button>
            {P && (
              <button onClick={() => setSoCompra((v) => !v)} title="Só as contas a pagar que vieram de importação de NF de compra (XML)"
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold"
                style={soCompra ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>
                <FileCode2 size={14} /> Entrada por compra{soCompra ? " ✓" : ""}
              </button>
            )}
            {/* v823 — conferir as cobranças em aberto do banco (print/PDF) com o contas a receber */}
            {!P && (
              <button onClick={() => setConfBanco(true)} title="Envie o print ou o PDF das cobranças em aberto do banco e confira com o contas a receber"
                className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: C.panel, color: C.navy, border: `1px solid ${C.navy}` }}>
                <Landmark size={14} /> Conferir com o banco
              </button>
            )}
            {confBanco && <ConferirBanco user={user} onClose={() => setConfBanco(false)} onEditar={async (id) => {
              const t = await api(`/api/fin/titulos/${id}?u=${user.id}`).catch((e) => { setAviso(e.message); return null; });
              if (t) setModal({ t: "titulo", item: t });
            }} />}
          </div>
          )}

          {/* ações em lote */}
          {(marcados.length > 0 || itensFora.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 mb-3 px-4 py-2.5 rounded-xl text-sm sticky top-0 z-10" style={{ background: C.navy, color: "#fff" }}>
              <CheckSquare size={16} style={{ color: C.accent }} />
              <b>{marcados.length + itensFora.length} selecionada(s)</b>
              <span style={{ opacity: 0.8 }}>· {moeda(somaSelecao)}</span>
              {itensFora.length > 0 && <span className="text-xs" style={{ opacity: 0.8 }} title={itensFora.map((x) => `${x.nome} · ${moeda(x.valor)}`).join("\n")}>({itensFora.length} de dentro de terceirizados/freelancers)</span>}
              <div className="flex-1" />
              {marcados.length > 0 && <>
              <button onClick={() => setLote("baixar")} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.green, color: "#fff" }}><CheckCircle2 size={14} /> {P ? "Baixar" : "Receber"}</button>
              {!P && <BotaoNfs user={user} ids={marcados.map((t) => t.id)} estilo={{ background: "#fff", color: C.navy }} />}   {/* v903 */}
              <button onClick={() => setLote("excluir")} className="ce-bt ce-bt-p ce-bt-r flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.red, color: "#fff" }}><Trash2 size={14} /> Excluir</button>
              {/* v1137 — R: relatório dos títulos selecionados (copiar como imagem ou baixar em PDF) */}
              <button onClick={() => setRelSel(true)} title="Relatório dos títulos selecionados" className="flex items-center justify-center rounded-lg text-xs font-black" style={{ width: 30, height: 30, background: "#fff", color: C.navy }}>R</button>
              </>}
              <button onClick={() => { setSel(new Set()); setSelItens(new Map()); }} className="px-2 py-1.5 text-xs underline" style={{ color: "#fff" }}>limpar</button>
            </div>
          )}

          <Tabela onAjustePedido={abrirAjuste} titulo={fSit === "SEMCONTA" ? `Em aberto sem conta-caixa · ${lista.length} conta(s)` : fSit === "CRITICA" ? `Com crítica a conferir · ${lista.length} conta(s)` : fSit === "PROTESTO" ? `Protestados em aberto · ${lista.length} conta(s)` : `${dIni === dFim ? (dIni === hojeISO() ? `Hoje · ${dBR(dIni)}` : dBR(dIni)) : `${dBR(dIni)} a ${dBR(dFim)}`} · ${lista.length} conta(s)`} itens={lista} contasPorId={contasPorId} P={P} user={user} onMudou={(m) => (typeof m === "string" ? ok(m) : carregar())}
            sel={sel} marcar={marcar}
            onEditar={(t) => setModal(ehSemana(t) ? { t: "semana", item: t } : { t: "titulo", item: t })} onBaixar={(t) => setModal({ t: "baixa", item: t })} onAcao={acao} onExcluir={excluir}
            vazio={busca || fSit !== "TODOS" ? "Nada encontrado com esses filtros." : `Nenhuma conta ${P ? "a pagar" : "a receber"} vencendo neste período.`} />

          {/* só no filtro Vencidos, depois dos vencidos do período; sem repetir o que já está na lista acima */}
          {fSit === "VENC" && antigos.length > 0 && (
            <Tabela onAjustePedido={abrirAjuste} titulo={`Vencidos de meses anteriores · ${moeda(antigos.reduce((a, t) => a + t.valor, 0))}`} cor={C.red} itens={antigos} contasPorId={contasPorId} P={P} user={user} onMudou={(m) => (typeof m === "string" ? ok(m) : carregar())}
              sel={sel} marcar={marcar}
              onEditar={(t) => setModal(ehSemana(t) ? { t: "semana", item: t } : { t: "titulo", item: t })} onBaixar={(t) => setModal({ t: "baixa", item: t })} onAcao={acao} onExcluir={excluir} />
          )}
        </>
      )}

      </>}

      {modal?.t === "titulo" && <TituloModal user={user} tipo={modal.item?.tipo || tipoApi} item={modal.item} d={d} onClose={() => setModal(null)} onSalvo={(m) => { setModal(null); ok(m); if (tipo === "NORT") setTickAtraso((x) => x + 1); if (ABAS_ATRASO.includes(tipo)) setTickAtraso((x) => x + 1); }} />}
      {modal?.t === "baixa" && <BaixaModal t={modal.item} P={modal.item.tipo ? modal.item.tipo === "PAGAR" : P} onClose={() => setModal(null)} onOk={async (dt, v, pagoPor) => { const it = modal.item; setModal(null); await acao(it, "baixar", { dataPagamento: dt, valorPago: v, ...(pagoPor ? { pagoPor } : {}) }); if (tipo === "NORT") setTickAtraso((x) => x + 1); }} />}
      {modal?.t === "ajustePedido" && <AjustePedidoModal user={user} d={modal.d} onClose={() => setModal(null)} onOk={(m) => { setModal(null); setAviso(m); carregar(); }} />}
      {modal?.t === "semana" && <SemanaModal user={user} tituloId={modal.item.id} onClose={() => { setModal(null); carregar(); }} onMudou={carregar} selItens={selItens} marcarItem={marcarItem} somaSelecao={somaSelecao} nSelecao={marcados.length + itensFora.length} />}
      {modal?.t === "conferir" && <ConferirModal user={user} itens={d.criticas} recorrencias={d.recorrencias || []} contasPorId={contasPorId} onClose={() => { setModal(null); carregar(); }} />}
      {modal?.t === "xml" && <XmlModal user={user} tipo={tipo} contas={d?.contas || []} lidosIniciais={modal.lidos} onClose={() => setModal(modal.lidos ? { t: "nfs" } : null)} onSalvo={(m) => { setModal(null); ok(m); }} />}
      {modal?.t === "nfs" && <NfsComprasModal user={user} onClose={() => { setModal(null); carregar(); }} onLancar={(lidos) => setModal({ t: "xml", lidos })} />}
      {modal?.t === "recorrencias" && <RecorrenciasModal user={user} d={d} contasPorId={contasPorId} onClose={() => { setModal(null); carregar(); }} />}
      {modal?.t === "compSem" && <ComprovantesSemConta user={user} d={d} itens={compSem} onClose={() => { setModal(null); carregarCompSem(); carregar(); }} onMudou={carregarCompSem} />}
      {modal?.t === "pendCel" && <PendentesCelModal user={user} itens={pendCel} onClose={() => { setModal(null); carregarPend(); carregar(); }} onMudou={carregarPend} />}
      {modal?.t === "baixas" && <BaixasModal user={user} competencia={mes} onClose={() => { setModal(null); carregar(); }} />}
      {modal?.t === "documento" && <DocumentoModal user={user} contas={d?.contas || []} onClose={() => setModal(null)} onSalvo={(m) => { setModal(null); ok(m); }} />}
      {modal?.t === "antecipacao" && <AntecipacaoModal user={user} onClose={() => setModal(null)} onSalvo={(m) => { setModal(null); ok(m); }} />}
      {modal?.t === "boletos" && <BoletosModal user={user} marcados={marcados} onClose={() => { setModal(null); carregar(); }} />}
      {modal?.t === "retorno" && <RetornoModal user={user} onClose={() => setModal(null)} onSalvo={(m) => { setModal(null); ok(m); }} />}
      {modal?.t === "posicao" && <PosicaoModal user={user} contas={d?.contas || []} onClose={() => setModal(null)} onSalvo={(m) => { setModal(null); ok(m); }} />}
      {modal?.t === "transmissao" && <Modal titulo="Transmissão de arquivos" icone={Upload} onClose={() => { setModal(null); carregar(); }} largura={980}>
        <TransmissaoC user={user} onMudou={carregar} />
      </Modal>}
      {modal?.t === "ia" && <AnaliseTitulosModal user={user} tipo={tipo} dIni={dIni} dFim={dFim < dIni ? dIni : dFim} contas={d?.contas || []} contasPorId={contasPorId}
        onEditar={(t) => setModal({ t: "titulo", item: t })} onClose={() => { setModal(null); carregar(); }} />}
      {lote && <LoteModal acao={lote} P={P} itens={marcados} onClose={() => setLote(null)} onOk={fazerLote} />}
      {relSel && <RelatorioTitulos P={P} itens={[...sel].map((id) => porId[id]).filter(Boolean).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || a.id - b.id)} onClose={() => setRelSel(false)} />}
    </div>
  );
}

/* A amarelo = título antecipado (v186: clicar abre o contrato) */
export function MarcaA({ t, user }) { return <MarcaAnt t={t} user={user} />; }

/* R = conta reprogramada (vencimento mudou; o original fica no histórico) */
export function MarcaR({ t }) {
  if (!t?.vencimentoOriginal) return null;
  return <span title={`Reprogramado — vencimento original ${dBR(t.vencimentoOriginal)}`} className="inline-flex items-center justify-center ml-1 rounded-full text-[9px] font-bold align-middle"
    style={{ width: 15, height: 15, background: C.roxoSoft, color: C.roxo, border: `1px solid ${C.roxo}66` }}>R</span>;
}

/* v1437 — pago pelo Multipag (conta-salário Bradesco): M laranja = aguardando retorno · verde = retorno OK · vermelho = rejeitado */
export function MarcaMultipag({ t }) {
  const pb = t?.pgtoBanco;
  if (!pb || pb.via !== "MULTIPAG") return null;
  const rt = pb.retorno, cor = !rt ? C.accent : rt.situacao === "PAGO" ? C.green : rt.situacao === "AGENDADO" ? C.blue : C.red;
  return <span title={!rt ? "Multipag: incluído, aguardando o retorno do banco" : `Retorno do Multipag: ${rt.descricao || rt.situacao}${rt.autenticacao ? ` · aut. ${rt.autenticacao}` : ""}`}
    className="inline-flex items-center justify-center ml-1 rounded-full text-[9px] font-bold align-middle" style={{ width: 15, height: 15, background: "#fff", color: cor, border: `1px solid ${cor}` }}>M</span>;
}

/* v231 — boleto: nº da remessa; registrado pelo retorno (nº e data) */
export function MarcaRemessa({ t }) {
  if (!t?.remessa && !t?.registradoEm) return null;
  const reg = !!t.registradoEm;
  const dica = [t.remessa && `Remessa nº ${t.remessa}${t.remessaEm ? ` (${dBR(t.remessaEm)})` : ""}`, reg && `Título registrado — retorno nº ${t.registradoRetorno || "—"} em ${dBR(t.registradoEm)}`].filter(Boolean).join("\n");
  return <span title={dica} className="shrink-0 px-1.5 rounded text-[9px] font-bold whitespace-nowrap"
    style={reg ? { background: C.greenSoft, color: C.green } : { background: C.blueSoft, color: C.blue }}>
    {reg ? `REG · RET ${t.registradoRetorno || "—"} · ${dBR(t.registradoEm).slice(0, 5)}` : `REM ${t.remessa}`}</span>;
}

/* ---------------- tabela ---------------- */
const pendT = (t) => t.status === "ABERTO" && !!_pendPorTit[t.id];   // v1027
// valor usado para ordenar cada coluna
const chaveOrdem = (t, col, contasPorId) => {
  switch (col) {
    case "venc": return t.vencimento || "";
    case "titulo": return String(t.titulo || "").toUpperCase();
    case "parceiro": return String(t.parceiro || "").toUpperCase();
    case "rateio": { const c = contasPorId[(t.rateio || [])[0]?.contaId]; return c ? `${c.codigo} ${c.nome}` : "￿"; }
    case "valor": return Number(t.valor || 0);
    case "fpgto": return FORMAS_PGTO[t.formaPagamento] || "￿";
    case "situacao": return situacao(t).t;
    case "origem": return `${ehImportacao(t) ? "IMPORTAÇÃO" : (FORMA[t.forma] || [t.forma || ""])[0].toUpperCase()} ${t.createdAt || ""}`;
    default: return "";
  }
};
// v887 — colunas que somem no celular (pc) e no iPad em pé (md); o valor e a situação vão para baixo da data
const OCULTA_COL = { parceiro: "ce-tab-pc", rateio: "ce-tab-md", valor: "ce-tab-pc", fpgto: "ce-tab-md", situacao: "ce-tab-pc", origem: "ce-tab-md" };
// v930 — copiar a chave PIX com um toque (celular: botão grande; computador: discreto)
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  try { const el = document.createElement("textarea"); el.value = t; el.setAttribute("readonly", ""); el.style.position = "fixed"; el.style.opacity = "0"; document.body.appendChild(el); el.select(); el.setSelectionRange(0, t.length); const ok = document.execCommand("copy"); el.remove(); return ok; } catch { return false; }
}
export function BotaoPix({ chave, grande, className = "" }) {
  const [ok, setOk] = useState(false);
  const k = String(chave || "").trim();
  if (!k) return null;
  const copiar = async (e) => { e.stopPropagation(); e.preventDefault(); if (await copiarTexto(k)) { setOk(true); setTimeout(() => setOk(false), 1800); } else alerta(`Não consegui copiar. Chave PIX: ${k}`); };
  return grande
    ? <button type="button" onClick={copiar} title={k} className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-bold ${className}`}
        style={{ minHeight: 40, padding: "8px 14px", fontSize: 13, background: ok ? C.green : C.navy, color: "#fff", touchAction: "manipulation" }}>
        {ok ? <CheckIco size={16} /> : <CopyIco size={16} />} {ok ? "PIX copiado" : "Copiar PIX"}</button>
    : <button type="button" onClick={copiar} title={`Copiar chave PIX: ${k}`} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${className}`}
        style={{ border: `1px solid ${ok ? C.green : C.line}`, color: ok ? C.green : C.navy, background: C.panel }}>
        {ok ? <CheckIco size={11} /> : <CopyIco size={11} />} {ok ? "copiado" : "PIX"}</button>;
}
function Tabela({ titulo, cor, itens: itens0, contasPorId, P, user, onMudou, onEditar, onBaixar, onAcao, onExcluir, vazio, sel, marcar, onAjustePedido }) {
  const [ordem, setOrdem] = useState(null);   // { col, dir: 1 | -1 } — clique no título da coluna: A→Z, Z→A, volta
  const itens = useMemo(() => {
    if (!ordem) return itens0;
    return [...itens0].sort((a, b) => {
      const x = chaveOrdem(a, ordem.col, contasPorId), y = chaveOrdem(b, ordem.col, contasPorId);
      const r = typeof x === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true });
      return r * ordem.dir || (a.vencimento || "").localeCompare(b.vencimento || "");
    });
  }, [itens0, ordem, contasPorId]);
  const clicarCol = (col) => setOrdem((o) => (!o || o.col !== col ? { col, dir: 1 } : o.dir === 1 ? { col, dir: -1 } : null));
  const total = itens.filter((t) => t.status !== "CANCELADO").reduce((s, t) => s + t.valor, 0);
  const abertos = itens.filter((t) => t.status === "ABERTO").map((t) => t.id);
  const todos = !!sel && abertos.length > 0 && abertos.every((id) => sel.has(id));
  return (
    <div className="rounded-xl mb-4 overflow-hidden" style={{ background: C.panel, border: `1px solid ${cor ? cor + "55" : C.line}` }}>
      <div className="flex items-center justify-between px-4 py-2.5" style={{ background: cor ? C.redSoft : C.panel2 }}>
        <div className="font-bold text-sm" style={{ color: cor || C.navy }}>{titulo}</div>
        <div className="text-sm font-bold" style={{ color: cor || C.navy }}>{moeda(total)}</div>
      </div>
      {!itens.length ? <div className="px-4 py-8 text-sm text-center" style={{ color: C.sub }}>{vazio}</div> : (
        <div className="overflow-x-auto">
          <table className="ce-centro w-full text-xs">
            <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
              {sel && <th className="pl-3 py-2 w-6"><input type="checkbox" checked={todos} disabled={!abertos.length} onChange={(e) => marcar(abertos, e.target.checked)} title="Selecionar todas em aberto" /></th>}
              {[["venc", "Vencimento"], ["titulo", "Título"], ["parceiro", P ? "Fornecedor" : "Cliente"], ["rateio", "Rateio (conta-caixa)"], ["valor", "Valor"], ["fpgto", "Forma pgto"], ["situacao", "Situação"], ["origem", "Origem"], [null, "Ações"]].map(([col, h], i) => (
                <th key={i} className={`px-3 py-2 font-semibold ${col === "valor" ? "text-right" : "text-left"} ${OCULTA_COL[col] || ""}`}>
                  {col ? (
                    <button onClick={() => clicarCol(col)} title="Ordenar" className={`inline-flex items-center gap-0.5 ${col === "valor" ? "flex-row-reverse" : ""}`} style={{ color: ordem?.col === col ? C.accent : C.sub }}>
                      {h}<span className="text-[10px]">{ordem?.col === col ? (ordem.dir === 1 ? "▲" : "▼") : "↕"}</span>
                    </button>
                  ) : h}
                </th>
              ))}
            </tr></thead>
            <tbody>{itens.map((t) => {
              const s = situacao(t);
              const [fT, FI] = FORMA[t.forma] || [t.forma, Hand];
              const conferir = t.recorrenciaId && !t.valorConfirmado && t.status === "ABERTO" && t.competencia <= mesAtual();
              return (
                <tr key={t.id} id={`tit-${t.id}`} style={{ borderBottom: `1px solid ${C.line}`, opacity: t.status === "CANCELADO" ? 0.5 : 1, background: t.id === _destaqueId ? "#FFE8D6" : sel?.has(t.id) ? C.accentSoft : pendT(t) ? C.yellowSoft : undefined, boxShadow: t.id === _destaqueId ? `inset 4px 0 0 ${C.accent}` : pendT(t) ? `inset 4px 0 0 ${C.yellow}` : undefined }} className="hover:bg-gray-50">
                  {sel && <td className="pl-3 py-2">{t.status === "ABERTO" && <input type="checkbox" checked={sel.has(t.id)} onChange={(e) => marcar([t.id], e.target.checked)} />}</td>}
                  <td className="px-3 py-2 whitespace-nowrap font-semibold" style={{ color: s.k === "VENC" ? C.red : C.text }}>{dBR(t.vencimento)}<AltInfo t={t} campo="vencimento" /><MarcaR t={t} /><MarcaMultipag t={t} />{t.emissao && <div className="text-[10px] font-normal" style={{ color: C.sub }} title="Emissão da NF">emissão {dBR(t.emissao)}</div>}
                    {/* v887 — celular: valor e situação embaixo da data (as colunas ficam ocultas) */}
                    <div className="ce-tab-cel text-[13px] font-bold tabular-nums mt-0.5" style={{ color: C.text }}>{brl(t.valor)}</div>
                    <div className="ce-tab-cel"><span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold" style={{ color: s.c, background: s.bg }}>{s.t}</span></div></td>
                  <td className="px-3 py-2" style={{ maxWidth: 280 }}>
                    <button onClick={() => onEditar(t)} className="text-left block" style={{ maxWidth: 270 }} title={[t.titulo, t.critica && `CRÍTICA: ${t.critica}`, ...(t.notas || []).map((x) => `OBS: ${x.texto}`), t.numeroDoc, t.observacao].filter(Boolean).join("\n")}>
                      <div className="font-semibold flex items-center gap-1 whitespace-nowrap overflow-hidden" style={{ color: C.navy }}>
                        <MarcaA t={t} user={user} />{t.recorrenciaId && <MarcaRec m={!!t.recMatriz} />}<span className="truncate">{t.titulo}</span><ObsNfC texto={t.obsNf} />
                        {t.nAnexos > 0 && <span className="flex items-center text-[10px] font-normal" style={{ color: C.sub }} title={`${t.nAnexos} anexo(s)`}><Paperclip size={11} />{t.nAnexos > 1 ? t.nAnexos : ""}</span>}
                        <MarcaRemessa t={t} />
                      </div>
                      {pendT(t) && <span role="button" onClick={(e) => { e.stopPropagation(); e.preventDefault(); _abrirPend?.(); }} title="Comprovante enviado pelo celular — clique para confirmar ou rejeitar"
                        className="inline-flex items-center gap-1 my-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer" style={{ background: "#F5B800", color: "#fff" }}><Smartphone size={10} /> PENDENTE DE CONFIRMAÇÃO</span>}
                      {/* v191 — uma linha só: OBS > documento/observação (o resto aparece ao abrir a conta) · v1780 — a crítica saiu da linha: fica no "i" ao lado das ações */}
                      {(t.notas || []).length ? <div className="truncate" style={{ color: C.yellow }}><b className="text-[9px]">OBS</b> {t.notas[t.notas.length - 1].texto}{t.notas.length > 1 ? ` (+${t.notas.length - 1})` : ""}</div>
                        : (t.numeroDoc || t.observacao) ? <div className="truncate" style={{ color: C.sub }}>{[t.numeroDoc, t.observacao].filter(Boolean).join(" · ")}</div> : null}
                      {t.parceiro && <div className="ce-tab-cel truncate" style={{ color: C.sub }}>{t.parceiro}</div>}
                      {itensAchados(t, _buscaAtual).slice(0, 3).map((i, k) => <div key={k} className="truncate text-[10px] font-semibold" style={{ color: C.accent }}>↳ {i.n} · {brl(i.v)}</div>)}
                    </button>
                    {P && t.status !== "PAGO" && t.status !== "CANCELADO" && t.chavePix && <div className="ce-tab-cel mt-1.5"><BotaoPix chave={t.chavePix} grande /></div>}
                  </td>
                  <td className="px-3 py-2 ce-tab-pc" style={{ maxWidth: 200 }} title={t.parceiro}><div className="truncate" style={{ maxWidth: 190 }}>{t.parceiro}</div>{t.documento && <div className="truncate" style={{ color: C.sub }}>{fmtDoc(t.documento)}</div>}</td>
                  <td className="px-3 py-2 ce-tab-md" style={{ maxWidth: 220 }}>
                    {t.status === "ABERTO" && semRateio(t) && <button onClick={() => onEditar(t)} className="px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ background: C.redSoft, color: C.red }} title="Rateio obrigatório — clique para informar a conta-caixa">SEM CONTA-CAIXA</button>}
                    {(t.rateio || []).slice(0, 1).map((r, i) => {
                      const c = contasPorId[r.contaId];
                      return <div key={i} className="truncate" style={{ maxWidth: 210 }} title={(t.rateio || []).map((x) => { const k = contasPorId[x.contaId]; return `${k ? `${k.codigo} ${k.nome}` : "?"} · ${brl(x.pct)}%`; }).join("\n")}>{c ? `${c.codigo} ${c.nome}` : "?"}{t.rateio.length > 1 && <span style={{ color: C.sub }}> · {brl(r.pct)}%</span>}</div>;
                    })}
                    {(t.rateio || []).length > 1 && <div className="text-[10px]" style={{ color: C.sub }}>+{t.rateio.length - 1} conta(s) no rateio</div>}
                  </td>
                  <td className="px-3 py-2 text-right font-bold whitespace-nowrap ce-tab-pc">
                    <AltInfo t={t} campo="valor" />{brl(t.valor)}
                    {t.pagoParcial > 0 && <div className="font-normal text-[10px]" style={{ color: C.green }}>saldo · pago {brl(t.pagoParcial)} de {brl(t.valorTotal)}</div>}
                    {conferir ? <div className="font-semibold text-[10px]" style={{ color: C.yellow }}>conferir valor</div>
                      : null}
                      {/* v1364 — recebível da NORT (cliente NORT SPORTS) → acerto Meridian × NORT */}
                      {!P && t.status === "ABERTO" && !/^NORT - /.test(t.titulo || "") && /NORT SPORTS/i.test(`${t.parceiro || ""} ${t.titulo || ""}`) && <button onClick={async () => { if (!(await confirmar(`Enviar "${t.titulo}" (${brl(t.valor)}) ao acerto Meridian × NORT?\n\nSai do contas a receber e passa a constar na guia NORT.`))) return; await onAcao(t, "acertoNort", {}); }}
                        className="ce-bt block mt-0.5 text-[10px] font-semibold px-1.5 rounded" style={{ background: C.navySoft || "#EEF3FB", color: C.navy }} title="Baixa daqui e passa a constar no acerto da guia NORT">→ acerto NORT</button>}
                      {/* v830 — conta da NORT paga: quem pagou (clique troca) */}
                      {P && t.status === "PAGO" && /^NORT - /.test(t.titulo || "") && <button onClick={async () => { const novo = t.pagoPor === "NORT" ? "MERIDIAN" : "NORT"; if (!(await confirmar(novo === "NORT" ? "Marcar como paga pela NORT? Sai da guia NORT (não é empréstimo)." : "Marcar como paga pela Meridian? Vira empréstimo à NORT na guia NORT."))) return; await onAcao(t, "pagoPor", { pagoPor: novo }); }}
                        className="block mt-0.5 text-[10px] font-semibold px-1.5 rounded" style={{ background: t.pagoPor === "NORT" ? C.panel2 : C.navySoft || "#EEF3FB", color: C.navy }} title="Clique para trocar quem pagou">
                        {t.pagoPor === "NORT" ? "NORT · pago pela NORT" : `NORT · pago pela Meridian (empréstimo)${t.pagoPor ? "" : " ?"}`}</button>}
                      {t.status === "PAGO" && t.valorPago != null && Math.abs(t.valorPago - t.valor) > 0.009 && <div className="font-normal" style={{ color: C.sub }}>{P ? "pago" : "recebido"} {brl(t.valorPago)}
                        {!P && onAjustePedido && t.ajustavel && <button onClick={() => onAjustePedido(t)}
                          className="ml-1 underline" style={{ color: "#001E41" }} title="Redistribuir a diferença nas próximas parcelas do pedido">ajustar parcelas</button>}</div>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap ce-tab-md" style={{ color: t.formaPagamento ? C.text : C.sub }}>{FORMAS_PGTO[t.formaPagamento] || t.formaPagamento || "—"}</td>
                  <td className="px-3 py-2 ce-tab-pc"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: s.c, background: s.bg }}>{s.t}</span>
                    {t.protesto && <div className="mt-0.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap" title={`${nomeCartorio(t.protesto.cartorio)} · pagar até ${String(t.protesto.prazo).split("-").reverse().join("/")} · taxas ${Number(t.protesto.taxas).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`} style={{ color: "#fff", background: C.red }}>Protestado · {nomeCartorio(t.protesto.cartorio, true)}</span></div>}</td>
                  <td className="px-3 py-2 ce-tab-md" title={`${fT} · ${t.criadoPorNome || "—"} · ${new Date(t.createdAt).toLocaleString("pt-BR")}${t.atualizadoPorNome ? ` · alterado por ${t.atualizadoPorNome}` : ""}`}>
                    {ehImportacao(t) ? (
                      <>
                        <div className="flex items-center gap-1 font-semibold" style={{ color: C.blue }}><FI size={13} /> IMPORTAÇÃO</div>
                        <div className="text-[10px]" style={{ color: C.sub }}>{new Date(t.createdAt).toLocaleDateString("pt-BR")}</div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-1" style={{ color: C.sub }}><FI size={13} /> <span className="truncate" style={{ maxWidth: 90 }}>{(t.criadoPorNome || "").split(" ")[0]}</span></div>
                        <div className="text-[10px]" style={{ color: C.sub }}>{new Date(t.createdAt).toLocaleDateString("pt-BR")}</div>
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap"><div className="flex items-center">{/* v1632 — ações alinhadas no meio */}
                    {P && t.status !== "PAGO" && t.status !== "CANCELADO" && t.chavePix && <span className="ce-tab-pc mr-2"><BotaoPix chave={t.chavePix} /></span>}
                    <BotaoObs t={t} user={user} onFeito={onMudou} />
                    {P && <BotaoProtesto t={t} user={user} onFeito={onMudou} />}
                    {!P && <BotaoRecompra t={t} user={user} onFeito={onMudou} />}
                    {(t.status === "ABERTO" || antPendente(t)) && <button onClick={() => onBaixar(t)} title={antPendente(t) ? "Cliente pagou o título antecipado — baixar" : P ? "Registrar pagamento" : "Registrar recebimento"} className="mr-2" style={{ color: C.green }}><CheckCircle2 size={15} /></button>}
                    {t.status === "PAGO" && t.liquidacao !== "RECOMPRA" && <button onClick={async () => { if (!(await confirmaExcluirPgto(t, P))) return; onAcao(t, "estornar"); }}
                      title={ehAntecipado(t) ? (t.liquidadoEm ? "Desfazer a baixa do cliente" : "Desfazer a antecipação") : P ? "Excluir pagamento" : "Excluir recebimento"} className="mr-2" style={{ color: C.red }}><Undo2 size={15} /></button>}
                    {t.status === "CANCELADO" ? <button onClick={() => onAcao(t, "reabrir")} title="Reabrir" className="mr-2" style={{ color: C.sub }}><Undo2 size={15} /></button>
                      : <button onClick={() => onEditar(t)} title="Editar" className="mr-2" style={{ color: C.sub }}><Pencil size={14} /></button>}
                    {t.status !== "PAGO" && t.status !== "CANCELADO" && <button onClick={() => onExcluir(t)} title={t.recorrenciaId ? "Cancelar este mês" : "Excluir"} style={{ color: C.sub }}>{t.recorrenciaId ? <Ban size={14} /> : <Trash2 size={14} />}</button>}
                    <span className="inline-flex align-middle ml-2"><InfoOcorrencias t={t} /></span>
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ---------------- importar documento (folha de pagamento, resumo de líquidos, recibo…) ---------------- */
const TIPO_DOC = { JA: ["Já importado", C.red, C.redSoft], FOLHA: ["Folha de pagamento", C.blue, C.blueSoft], RECIBO: ["Recibo", C.roxo, C.roxoSoft], GUIA: ["Guia", C.yellow, C.yellowSoft], OUTRO: ["Outro documento", C.sub, C.panel2], IFOOD: ["iFood · recarga", C.red, C.redSoft], COLAB: ["Colab+ · boleto", C.red, C.redSoft], CONSRH: ["Consultoria RH", C.blue, C.blueSoft] };
export function DocumentoModal({ user, contas, onClose, onSalvo, iniciais }) {
  const [arqs, setArqs] = useState([]);       // [{ nome, conteudo }]
  const [r, setR] = useState(null);           // { itens, naoReconhecidos }
  const [esc, setEsc] = useState({});         // escolha por item: { destino: id | "CRIAR" | "IGNORAR", criar: {...} }
  const [abertos, setAbertos] = useState({});
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const ref = useRef(null);
  const contasPorId = useMemo(() => Object.fromEntries(contas.map((c) => [c.id, c])), [contas]);
  const ler = async (files) => {
    const pdfs = [...files].filter((f) => /\.(pdf|txt)$/i.test(f.name));   // v1178 — + TXT do PIX copia e cola
    if (!pdfs.length) return setErro("Escolha arquivos PDF (ou o TXT do PIX).");
    setErro(""); setSt("Lendo os documentos…");
    try {
      const novos = [];
      for (const f of pdfs) novos.push({ nome: f.name, conteudo: await readB64(f) });
      // v1806 — todo PIX do iFood vem como PIX_COPIA_E_COLA.txt: nome igual com conteúdo diferente ganha número, não substitui
      const semRepetir = (nome, conteudo, l) => { let n = nome; for (let i = 2; l.some((a) => a.nome === n && a.conteudo !== conteudo); i++) n = nome.replace(/(\.\w+)$/, ` ${i}$1`); return n; };
      novos.forEach((x, i) => { x.nome = semRepetir(x.nome, x.conteudo, [...novos.slice(0, i), ...(r && /\.txt$/i.test(x.nome) ? arqs : [])]); });
      // v1633 — "Adicionar arquivos" depois da primeira leitura: soma aos que já estão (mesmo nome = substitui)
      const lista = r ? [...arqs.filter((a) => !novos.some((n) => n.nome === a.nome)), ...novos] : novos;
      await analisar(lista);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  // senhas digitadas para PDFs protegidos (as cadastradas em Senhas de PDF já são tentadas sozinhas)
  const [senhas, setSenhas] = useState({});      // nome → { senha, salvar }
  const [an, setAn] = useState({});              // análise mensal: nome → { ok, competencia }
  const [anMsg, setAnMsg] = useState(null);
  const [baixaIds, setBaixaIds] = useState([]);   // v166: extratos (análise mensal) para procurar baixas de contas
  const tentarSenhas = async () => {
    setErro(""); setSt("Abrindo com as senhas…");
    try {
      const lista = arqs.map((a) => (senhas[a.nome]?.senha ? { ...a, senha: senhas[a.nome].senha } : a));
      const j = await analisar(lista);
      for (const [nome, x] of Object.entries(senhas)) {
        if (x.salvar && x.senha && !(j.protegidos || []).some((p) => p.nome === nome))
          await api("/api/fin/titulos/documento", "POST", { usuarioId: user.id, acao: "salvarSenha", senha: x.senha, rotulo: nome.replace(/\.pdf$/i, "") }).catch(() => {});
      }
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  const enviarAnalise = async () => {
    setErro(""); setSt("Enviando para a análise mensal…");
    try {
      const itens = (r.analise || []).filter((x) => an[x.nome]?.ok).map((x) => ({ nome: x.nome, tipoId: x.tipo.id, competencia: an[x.nome].competencia, senha: x.senha }));
      const j = await api("/api/fin/titulos/documento", "POST", { usuarioId: user.id, acao: "analise", itens, arquivos: arqs.filter((a) => itens.some((i) => i.nome === a.nome)) });
      const ids = j.resultados.map((x) => x.id || x.arquivoId).filter(Boolean);
      if (ids.length) setBaixaIds((v) => [...new Set([...v, ...ids])]);
      setAnMsg(j.resultados.map((x) => (x.erro ? `${x.nome}: ${x.erro}` : `${x.tipo.banco} · ${x.tipo.documento}${x.parcial ? " parcial" : ""} → análise de ${nomeMes(itens.find((i) => i.nome === x.nome).competencia)}${x.leitura?.n != null ? ` (${x.leitura.n} lançamento(s) novo(s)${x.leitura.repetidas ? ` · ${x.leitura.repetidas} já importado(s) em outro extrato` : ""})` : ""}${x.baixas ? ` · ${x.baixas} baixa(s) para validar abaixo` : ""}`)));
      setR((y) => ({ ...y, analise: [] }));
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  async function analisar(lista) {
    {
      const j = await api("/api/fin/titulos/documento", "POST", { usuarioId: user.id, acao: "analisar", arquivos: lista });
      setArqs(lista); setR(j);
      setAn(Object.fromEntries((j.analise || []).map((x) => [x.nome, { ok: !x.jaEnviado, competencia: x.competencia }])));
      const ja = (j.analise || []).map((x) => x.arquivoId).filter(Boolean);
      if (ja.length) setBaixaIds((v) => [...new Set([...v, ...ja])]);
      setEsc(Object.fromEntries(j.itens.map((it) => [it.chave, { destino: it.jaImportado ? "IGNORAR" : it.alvo ? it.alvo.id : ["RECIBO", "GUIA", "BORDERO", "COLAB", "CONSRH"].includes(it.tipo) || (["FOLHA", "IFOOD"].includes(it.tipo) && it.novo) ? "CRIAR" : "IGNORAR", criar: it.novo || { titulo: it.descricao, parceiro: "", vencimento: "", contaId: null },
        valor: it.valor, atualizarValor: !!it.atualizarValor, vencimento: it.vencimento || "", pix: it.pix || "" }])));
      return j;
    }
  }
  const muda = (k, patch) => setEsc((x) => ({ ...x, [k]: { ...x[k], ...patch } }));
  useEffect(() => { if (iniciais?.length) ler(iniciais); }, []);
  // conferência com a Matriz de custos: corrigir na hora
  const [mtz, setMtz] = useState({});   // por item: { deptos: {codigo: depto}, st, msg }
  const DEPTOS_M = [["ADM", "Administrativo"], ["COR", "Corte"], ["SIL", "Silk"], ["BOR", "Bordado"], ["COS", "Costura"], ["EXP", "Expedição"], ["LOG", "Logística"], ["NORT", "NORT (loja)"], ["DIR", "Diretoria"]];
  const corrigirMatriz = async (it) => {
    const m = mtz[it.chave] || {};
    setMtz((x) => ({ ...x, [it.chave]: { ...m, st: "Corrigindo…", msg: "" } }));
    try {
      const pessoas = it.matriz.faltam.map((f) => ({ ...f, depto: m.deptos?.[f.codigo] || f.depto, salario: m.salarios?.[f.codigo] ?? f.salario }));
      const j = await api("/api/fin/titulos/documento", "POST", { usuarioId: user.id, acao: "corrigirMatriz", pessoas, ref: it.refTexto });
      setR((x) => ({ ...x, itens: x.itens.map((y) => (y.chave === it.chave ? { ...y, matriz: { ...y.matriz, ok: [...y.matriz.ok, ...y.matriz.faltam.map((f) => ({ folha: f.nome, matriz: f.nome.split(" ")[0] }))], faltam: [] } } : y)) }));
      setMtz((x) => ({ ...x, [it.chave]: { st: "", msg: `Matriz corrigida: ${j.incluidas} incluída(s), ${j.nomeadas} vaga(s) nomeada(s)${j.contas ? ` · contas de pessoal atualizadas (${j.contas.atualizadas} recorrência(s))` : ""}.` } }));
      // v698 — a Matriz corrigida pode ter criado a conta da folha do mês (ex.: NORT): confere de novo para já apontar para ela
      if (!it.alvo) await analisar(arqs).catch(() => null);
    } catch (e) { setMtz((x) => ({ ...x, [it.chave]: { ...m, st: "", msg: "", erro: e.message } })); }
  };
  const mudaCriar = (k, patch) => setEsc((x) => ({ ...x, [k]: { ...x[k], criar: { ...x[k].criar, ...patch } } }));
  const usados = r ? r.itens.filter((it) => esc[it.chave]?.destino !== "IGNORAR") : [];
  // iFood: relatório sempre com boleto (PDF no mesmo envio) ou PIX, e o vencimento
  const faltaIfood = usados.some((it) => it.tipo === "IFOOD" && (!esc[it.chave]?.vencimento || (!it.boleto && !String(esc[it.chave]?.pix || "").trim())));
  const faltaConta = faltaIfood || usados.some((it) => esc[it.chave]?.destino === "CRIAR" && (!esc[it.chave]?.criar?.contaId || (it.tipo === "OUTRO" && !(Number(esc[it.chave]?.valor) > 0))));
  const aplicar = async () => {
    setSt("Aplicando…"); setErro("");
    try {
      const itens = usados.map((it) => {
        const e = esc[it.chave];
        return { tipo: it.tipo, valor: it.tipo === "OUTRO" ? Number(e.valor) || 0 : it.valor, comp: it.comp, descricao: it.descricao, arquivos: it.arquivos,
          rateio: it.rateio || null, vencimento: (it.tipo === "IFOOD" || it.tipo === "COLAB" ? e.vencimento : it.vencimento) || null, pix: e.pix || "", boleto: it.boleto || null, empresa: it.empresa, guia: it.guia, recarga: it.recarga || null, atualizarValor: !!e.atualizarValor, hashes: it.hashes || [],
          ...(it.tipo === "CONSRH" ? { criticas: it.criticas || [], fatura: it.fatura || null, refTexto: it.refTexto } : {}),   // v1733
          ...(it.tipo === "FOLHA" ? { funcionarios: it.funcionarios, adiantamento: !!it.adiantamento, refTexto: it.refTexto } : {}),   // v1079 — um lançamento por pessoa
          ...(e.destino === "CRIAR" ? { criar: e.criar } : { alvoId: Number(e.destino) }) };
      });
      const j = await api("/api/fin/titulos/documento", "POST", { usuarioId: user.id, acao: "aplicar", itens, arquivos: [] });
      // anexa cada PDF na conta que recebeu o lançamento (um envio por arquivo; o que já estiver anexado é pulado)
      let anexos = 0;
      for (let i = 0; i < itens.length; i++) {
        const id = j.ids?.[i];
        if (!id) continue;
        setSt(`Anexando documentos… (${i + 1}/${itens.length})`);
        const ja = await api(`/api/fin/titulos/${id}/anexos?u=${user.id}`).then((x) => new Set((x.anexos || []).map((a) => a.nome))).catch(() => new Set());
        for (const n of itens[i].arquivos) {
          const a = arqs.find((x) => x.nome === n);
          if (!a || ja.has(n)) continue;
          await api(`/api/fin/titulos/${id}/anexos`, "POST", { usuarioId: user.id, nome: a.nome, mime: "application/pdf", conteudo: a.conteudo });
          anexos++;
        }
      }
      onSalvo(`Documentos aplicados: ${j.atualizadas} conta(s) atualizada(s)${j.criadas ? `, ${j.criadas} criada(s)` : ""}, ${anexos} documento(s) anexado(s). ${j.linhas.join(" · ")}`);
    } catch (e) { setErro(e.message); setSt(""); }
  };
  return (
    <Modal titulo="Importar documento" icone={FileText} onClose={onClose} largura={900}
      rodape={r && r.itens.length ? <>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={aplicar} disabled={!!st || !usados.length || faltaConta}>{st && <Loader2 size={14} className="animate-spin" />} Aplicar</BtnP>
      </> : null}>
      {!r && (
        <Soltar onArquivos={ler} className="text-center py-10 rounded-xl" style={{ border: `2px dashed ${C.line}` }}>
          <FileText size={36} className="mx-auto mb-3" style={{ color: C.accent }} />
          <div className="text-sm mb-1" style={{ color: C.text }}>Envie os PDFs: <b>folha de pagamento</b> e <b>resumo de líquidos</b> (Meridian ou NORT), <b>recibos</b>, guias, <b>comprovantes do banco</b> (baixa das contas), e também <b>extratos, faturas de cartão e relatórios do banco</b> da análise mensal…</div>
          <div className="text-xs mb-4" style={{ color: C.sub }}>O sistema reconhece cada documento, acha a conta certa, atualiza o valor e anexa o arquivo. Nada é gravado antes de você confirmar.</div>
          <BtnP onClick={() => ref.current?.click()} disabled={!!st}>{st ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {st || "Escolher PDFs"}</BtnP>
          <div className="text-[11px] mt-2" style={{ color: C.sub }}>ou arraste os PDFs para cá · pode escolher vários de uma vez</div>
        </Soltar>
      )}
      <input ref={ref} type="file" accept=".pdf,.txt" multiple className="hidden" onChange={(e) => { ler(e.target.files); e.target.value = ""; }} />
      {r && (
        <div className="flex flex-col gap-3">
          {/* v1633 — mais arquivos depois da primeira leitura (ex.: folha + resumo de líquidos do 13º) */}
          <Soltar onArquivos={ler} className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs" style={{ border: `1px dashed ${C.line}`, color: C.sub }}>
            <FileText size={14} style={{ color: C.accent }} /><span className="flex-1">{arqs.length} arquivo(s) lidos: {arqs.map((a) => a.nome).join(", ")}</span>
            <button onClick={() => ref.current?.click()} disabled={!!st} className="ce-bt flex items-center gap-1 font-semibold px-2.5 py-1 rounded-lg" style={{ border: `1px solid ${C.accent}`, color: C.accent, background: "#fff" }}>{st ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />} Adicionar arquivos</button>
          </Soltar>
          {r.naoReconhecidos?.length > 0 && (
            <div className="text-xs p-2.5 rounded-lg" style={{ background: C.yellowSoft, color: C.text }}>
              {r.naoReconhecidos.map((x) => <div key={x.nome}><b>{x.nome}</b>: {x.erro}</div>)}
            </div>
          )}
          {r.protegidos?.length > 0 && (
            <div className="rounded-xl p-3" style={{ border: `1px solid ${C.yellow}88`, background: C.yellowSoft }}>
              <div className="text-sm font-bold mb-1" style={{ color: C.navy }}>PDF protegido por senha</div>
              <div className="text-[11px] mb-2" style={{ color: C.sub }}>Nenhuma senha cadastrada em Senhas de PDF abriu estes arquivos. Digite a senha:</div>
              {r.protegidos.map((p) => (
                <div key={p.nome} className="flex flex-wrap items-center gap-2 mb-1.5 text-xs">
                  <b className="flex-1 min-w-[200px]">{p.nome}{p.senhaErrada && <span style={{ color: C.red }}> · senha incorreta</span>}</b>
                  <input type="password" value={senhas[p.nome]?.senha || ""} onChange={(e) => setSenhas((x) => ({ ...x, [p.nome]: { ...x[p.nome], senha: e.target.value } }))} placeholder="senha" className="px-2 py-1 rounded text-xs" style={inpS} />
                  <label className="flex items-center gap-1"><input type="checkbox" checked={!!senhas[p.nome]?.salvar} onChange={(e) => setSenhas((x) => ({ ...x, [p.nome]: { ...x[p.nome], salvar: e.target.checked } }))} /> salvar em Senhas de PDF</label>
                </div>
              ))}
              <div className="flex justify-end"><BtnP onClick={tentarSenhas} disabled={!!st}>{st && <Loader2 size={14} className="animate-spin" />} Abrir</BtnP></div>
            </div>
          )}
          {r.analise?.length > 0 && (
            <div className="rounded-xl p-3" style={{ border: `1px solid ${C.blue}55`, background: C.blueSoft }}>
              <div className="text-sm font-bold mb-1" style={{ color: C.navy }}>Documentos da análise mensal</div>
              <div className="text-[11px] mb-2" style={{ color: C.sub }}>Reconhecidos como extrato / fatura / relatório do banco. Extratos e faturas entram como <b>parciais</b>: os lançamentos já podem ser identificados e dar baixa nas contas, mas o documento do mês só é dado como enviado pelo card da Importação (extrato/fatura mensal), que cruza com os parciais e descarta as repetições.</div>
              {r.analise.map((x) => (
                <div key={x.nome} className="flex flex-wrap items-center gap-2 py-1.5 text-xs" style={{ borderTop: `1px solid ${C.line}` }}>
                  <input type="checkbox" checked={!!an[x.nome]?.ok} onChange={(e) => setAn((y) => ({ ...y, [x.nome]: { ...y[x.nome], ok: e.target.checked } }))} />
                  <span className="px-2 py-0.5 rounded-full font-semibold" style={{ background: "#fff", color: C.blue }}>{x.tipo.banco} · {x.tipo.documento}</span>
                  <span className="flex-1 min-w-[160px]" style={{ color: C.sub }}>{x.nome}{x.senha ? " · 🔒 aberto com senha" : ""}</span>
                  {x.jaEnviado && <span style={{ color: C.red }}>já enviado na análise de {nomeMes(x.jaEnviado)}</span>}
                  <label className="flex items-center gap-1" style={{ color: C.sub }}>mês
                    <input type="month" value={an[x.nome]?.competencia || ""} onChange={(e) => setAn((y) => ({ ...y, [x.nome]: { ...y[x.nome], competencia: e.target.value } }))} className="px-2 py-1 rounded text-xs" style={inpS} />
                  </label>
                </div>
              ))}
              <div className="flex justify-end mt-1"><BtnP onClick={enviarAnalise} disabled={!!st || !r.analise.some((x) => an[x.nome]?.ok)}>{st && <Loader2 size={14} className="animate-spin" />} Enviar para a análise mensal</BtnP></div>
            </div>
          )}
          {anMsg && <div className="text-xs p-2.5 rounded-lg" style={{ background: C.greenSoft, color: C.green }}>{anMsg.map((m, i) => <div key={i}>{m}</div>)}</div>}
          {baixaIds.length > 0 && <BaixasExtratoLista key={baixaIds.join(",")} user={user} ids={baixaIds} />}
          {r.comprovantes?.length > 0 && <ComprovantesBaixa user={user} lista={r.comprovantes} arqs={arqs}
            onFeito={(msg) => (r.itens.length ? setR((x) => ({ ...x, comprovantes: [], msgComp: msg })) : onSalvo(msg))} />}
          {r.msgComp && <div className="text-xs p-2.5 rounded-lg font-semibold" style={{ background: C.greenSoft, color: C.green }}>{r.msgComp}</div>}
          {!r.itens.length && !r.comprovantes?.length && !r.analise?.length && !r.protegidos?.length && !anMsg && <div className="text-sm text-center py-6" style={{ color: C.sub }}>Nenhum documento reconhecido.</div>}
          {r.itens.map((it) => {
            const e = esc[it.chave] || {};
            const [tt, tc, tb] = TIPO_DOC[it.jaImportado ? "JA" : it.tipo] || [it.tipo, C.sub, C.panel2];
            const alvo = it.opcoes.find((o) => String(o.id) === String(e.destino));
            return (
              <div key={it.chave} className="rounded-xl p-3" style={{ border: `1px solid ${C.line}`, opacity: e.destino === "IGNORAR" ? 0.6 : 1 }}>
                <div className="flex items-start gap-2 mb-2">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: tc, background: tb }}>{tt}</span>
                  <div className="flex-1">
                    <div className="text-sm font-bold" style={{ color: C.navy }}>{it.descricao}</div>
                    <div className="text-[11px]" style={{ color: C.sub }}>{it.arquivos.join(" · ")}</div>
                  </div>
                  <div className="text-lg font-bold" style={{ color: C.navy }}>{moeda(it.valor)}</div>
                </div>
                {it.tipo === "FOLHA" && (
                  <div className="text-xs mb-2">
                    <button onClick={() => setAbertos((x) => ({ ...x, [it.chave]: !x[it.chave] }))} className="underline" style={{ color: C.blue }}>
                      {abertos[it.chave] ? "esconder" : "ver"} líquido e PIX por funcionário ({it.funcionarios.length}) — vira um lançamento por pessoa
                    </button>
                    {abertos[it.chave] && (
                      <div className="mt-1 rounded-lg overflow-auto" style={{ maxHeight: 200, border: `1px solid ${C.line}` }}>
                        {(it.pessoas || it.funcionarios).map((f, k) => (
                          <div key={f.codigo || k} className="flex items-center gap-3 px-3 py-1" style={{ borderBottom: `1px solid ${C.line}` }}><span className="flex-1">{f.nome}</span>
                            {it.pessoas && <span className="text-[11px]" style={{ color: f.pix ? C.sub : C.red }}>{f.pix ? `PIX ${f.pix}` : "sem PIX no cadastro"}</span>}<b>{brl(f.liquido)}</b></div>
                        ))}
                      </div>
                    )}
                    <div className="mt-1" style={{ color: C.sub }}>{it.nota}</div>
                  </div>
                )}
                {it.tipo === "IFOOD" && (
                  <div className="text-xs mb-2 p-2.5 rounded-lg" style={{ background: C.panel2 }}>
                    <div className="mb-1.5" style={{ color: C.sub }}>
                      <button onClick={() => setAbertos((x) => ({ ...x, [it.chave]: !x[it.chave] }))} className="underline" style={{ color: C.blue }}>
                        {abertos[it.chave] ? "esconder" : "ver"} colaboradores ({it.colaboradores?.length || 0})
                      </button>
                      {it.boleto ? <> · boleto <b style={{ color: C.text }}>{it.boleto.arquivo}</b>{it.boleto.vencimento ? ` · vence ${dBR(it.boleto.vencimento)}` : ""}</> : " · sem boleto neste envio: cole o PIX copia e cola"}
                    </div>
                    {abertos[it.chave] && (
                      <div className="mb-2 rounded-lg overflow-auto" style={{ maxHeight: 180, border: `1px solid ${C.line}`, background: C.panel }}>
                        {(it.colaboradores || []).map((f) => <div key={f.codigo} className="flex justify-between px-3 py-1" style={{ borderBottom: `1px solid ${C.line}` }}><span>{f.nome}</span><b>{brl(f.liquido)}</b></div>)}
                      </div>
                    )}
                    <div className="flex flex-wrap items-end gap-3">
                      <label style={{ color: C.sub }}>Vencimento *<input type="date" value={e.vencimento || ""} onChange={(ev) => muda(it.chave, { vencimento: ev.target.value })} className={inp} style={{ ...inpS, width: 150 }} /></label>
                      {!it.boleto && (
                        <label className="flex-1" style={{ color: C.sub, minWidth: 260 }}>PIX copia e cola *
                          <input value={e.pix || ""} onChange={(ev) => muda(it.chave, { pix: ev.target.value.trim() })} className={inp + " font-mono"} style={inpS} placeholder="00020101021226…" />
                        </label>
                      )}
                    </div>
                    {(!e.vencimento || (!it.boleto && !e.pix)) && <div className="mt-1" style={{ color: C.red }}>Informe o vencimento{!it.boleto ? " e o PIX (ou envie o boleto em PDF junto com o relatório)" : ""}.</div>}
                  </div>
                )}
                {it.tipo === "GUIA" && (
                  <div className="text-xs mb-2" style={{ color: C.sub }}>
                    Vence <b style={{ color: C.text }}>{dBR(it.vencimento)}</b>
                    {it.composicao?.length > 0 && <> · {it.composicao.map((x) => `${x.desc}: ${brl(x.valor)}`).join(" · ")}</>}
                  </div>
                )}
                {it.tipo === "RECIBO" && it.itens?.length > 0 && (
                  <div className="text-xs mb-2" style={{ color: C.sub }}>{it.itens.map((x) => `${x.desc}: ${brl(x.valor)}`).join(" · ")}</div>
                )}
                {/* v1733 — consultoria de RH: cobrado × esperado pela Matriz e críticas */}
                {it.tipo === "CONSRH" && it.resumo && (
                  <div className="text-xs mb-2 p-2.5 rounded-lg" style={{ background: C.panel2, color: C.text }}>
                    Fixo <b>{moeda(it.resumo.fixo)}</b> + {it.resumo.qtd} pessoa(s) <b>{moeda(it.resumo.variavel)}</b> = <b>{moeda(it.resumo.valor)}</b>
                    <div style={{ color: C.sub }}>Esperado pela Matriz: {moeda(it.resumo.esperado)} ({it.resumo.qtdEsperada} pessoas){Math.abs(it.resumo.dif) > 0.009 ? <b style={{ color: it.resumo.dif > 0 ? C.red : C.yellow }}> · cobrado {moeda(Math.abs(it.resumo.dif))} a {it.resumo.dif > 0 ? "mais" : "menos"}</b> : " · confere"}</div>
                  </div>
                )}
                {it.tipo === "CONSRH" && (it.criticas?.length > 0 ? (
                  <div className="text-xs mb-2 p-2.5 rounded-lg" style={{ background: C.redSoft, color: C.text, border: `1px solid ${C.red}44` }}>
                    <div className="font-bold mb-1" style={{ color: C.red }}>⚠ {it.criticas.length} divergência(s) — vira crítica na conta</div>
                    {it.criticas.map((a, i) => <div key={i}>{a}</div>)}
                  </div>
                ) : it.fatura && <div className="text-xs mb-2 p-2 rounded" style={{ background: C.greenSoft, color: C.green }}>✓ Fatura{it.boleto ? " e boleto" : ""} sem erro de cobrança.</div>)}
                {it.avisos.length > 0 && <div className="text-xs mb-2 p-2 rounded" style={{ background: C.yellowSoft, color: C.text }}>{it.avisos.map((a, i) => <div key={i}>⚠ {a}</div>)}</div>}
                {it.tipo === "FOLHA" && it.matriz && !it.matriz.semMatriz && (() => {
                  const m = mtz[it.chave] || {};
                  const apelidos = it.matriz.ok.filter((x) => x.apelido);
                  return it.matriz.faltam.length ? (
                    <div className="text-xs mb-2 p-2.5 rounded-lg" style={{ background: C.redSoft, border: `1px solid ${C.red}44` }}>
                      <div className="font-bold mb-1.5" style={{ color: C.red }}>⚠ {it.matriz.faltam.length} funcionário(s) da folha não estão na Matriz de custos</div>
                      {it.matriz.faltam.map((f) => (
                        <div key={f.codigo} className="flex flex-wrap items-center gap-2 py-1" style={{ borderTop: `1px solid ${C.red}22` }}>
                          <span className="font-semibold flex-1" style={{ color: C.text, minWidth: 200 }}>{f.nome}<span className="font-normal" style={{ color: C.sub }}> · {f.funcao || "—"}{f.salario > 0 ? ` · salário ${brl(f.salario)}` : ""}{f.adiantamento ? " · adiantamento" : ""}</span></span>
                          {f.acao === "INCLUIR" && !(f.salario > 0) && (
                            <span className="flex items-center gap-1" style={{ color: C.sub }}>salário
                              <Valor value={m.salarios?.[f.codigo] || 0} width={90} onChange={(v) => setMtz((x) => ({ ...x, [it.chave]: { ...m, salarios: { ...(m.salarios || {}), [f.codigo]: v } } }))} />
                            </span>
                          )}
                          <span style={{ color: C.sub }}>{f.acao === "NOMEAR" ? `dar nome à vaga "${f.cargoMatriz}"` : "incluir no setor"}</span>
                          {f.acao === "INCLUIR" && (
                            <select value={m.deptos?.[f.codigo] || f.depto} onChange={(e) => setMtz((x) => ({ ...x, [it.chave]: { ...m, deptos: { ...(m.deptos || {}), [f.codigo]: e.target.value } } }))}
                              className="rounded px-1.5 py-0.5 text-xs outline-none" style={inpS}>
                              {DEPTOS_M.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                            </select>
                          )}
                        </div>
                      ))}
                      <div className="flex items-center gap-2 mt-2">
                        <button onClick={() => corrigirMatriz(it)} disabled={!!m.st} className="ce-bt ce-bt-p ce-bt-r flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.red, color: "#fff" }}>
                          {m.st ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />} {m.st || "Corrigir a Matriz agora"}
                        </button>
                        <span className="text-[11px]" style={{ color: C.sub }}>Entra na Matriz oficial (com histórico de versão) com o salário e a função da folha; as contas de pessoal são recalculadas.</span>
                      </div>
                      {m.erro && <div className="mt-1" style={{ color: C.red }}>{m.erro}</div>}
                    </div>
                  ) : (
                    <div className="text-xs mb-2 p-2 rounded" style={{ background: C.greenSoft, color: C.text }}>
                      ✓ Todos os {it.matriz.ok.length} funcionários da folha estão na Matriz de custos.
                      {apelidos.length > 0 && <span style={{ color: C.sub }}> Casados pelo apelido: {apelidos.map((x) => `${x.folha.split(" ")[0]} = ${x.matriz}`).join(", ")}.</span>}
                      {m.msg && <div className="font-semibold mt-0.5" style={{ color: C.green }}>{m.msg}</div>}
                    </div>
                  );
                })()}
                {it.tipo === "FOLHA" && it.matriz?.foraDaFolha?.length > 0 && (
                  <div className="text-[11px] mb-2" style={{ color: C.sub }}>Na Matriz (CLT) e fora desta folha: {it.matriz.foraDaFolha.join(", ")} — confira se saiu da empresa.</div>
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span style={{ color: C.sub }}>Conta de {it.comp ? nomeMes(it.comp) : "?"}:</span>
                  <select value={e.destino ?? "IGNORAR"} disabled={!!it.jaImportado} onChange={(ev) => muda(it.chave, { destino: ev.target.value })} className="rounded px-2 py-1.5 text-xs outline-none flex-1" style={{ ...inpS, minWidth: 280 }}>
                    {it.opcoes.map((o) => <option key={o.id} value={o.id}>{o.titulo} · {o.parceiro} · vence {dBR(o.vencimento)} · R$ {brl(o.valor)}{o.status === "PAGO" ? " · baixada" : ""}</option>)}
                    <option value="CRIAR">— criar nova conta —</option>
                    <option value="IGNORAR">— não aplicar —</option>
                  </select>
                </div>
                {it.tipo === "OUTRO" && e.destino !== "IGNORAR" && (
                  <div className="flex flex-wrap items-center gap-3 text-xs mt-2">
                    <span style={{ color: C.sub }}>Valor do documento</span>
                    <Valor value={e.valor || 0} width={120} onChange={(v) => muda(it.chave, { valor: v })} />
                    {e.destino !== "CRIAR" && (
                      <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={!!e.atualizarValor} onChange={(ev) => muda(it.chave, { atualizarValor: ev.target.checked })} /> atualizar o valor da conta</label>
                    )}
                  </div>
                )}
                {alvo && !(it.tipo === "OUTRO" && !e.atualizarValor) && (
                  <div className="text-xs mt-1.5" style={{ color: C.sub }}>
                    {alvo.status === "PAGO" ? "Já baixada — só o documento será anexado." : <>Valor: <s>{moeda(alvo.valor)}</s> → <b style={{ color: C.green }}>{moeda(it.tipo === "OUTRO" ? Number(e.valor) || 0 : it.valor)}</b>{it.vencimento && it.vencimento !== alvo.vencimento ? <> · vencimento {dBR(alvo.vencimento)} → <b>{dBR(it.vencimento)}</b></> : null} · fica confirmado e o PDF vai anexado</>}
                  </div>
                )}
                {alvo && alvo.status !== "PAGO" && it.rateio?.length > 0 && (
                  <div className="text-[11px] mt-1" style={{ color: C.sub }}>
                    Novo rateio ({it.tipo === "CONSRH" ? "fixo na administração, colaboradores por setor" : "pelo líquido de cada setor"}): {it.rateio.map((x) => `${contasPorId[x.contaId] ? `${contasPorId[x.contaId].codigo} ${contasPorId[x.contaId].nome}` : x.contaId} ${brl(x.pct)}%`).join(" · ")}
                  </div>
                )}
                {e.destino === "CRIAR" && (
                  <div className="grid gap-2 mt-2" style={{ gridTemplateColumns: "2fr 1.5fr 1fr" }}>
                    <input value={e.criar?.titulo || ""} onChange={(ev) => mudaCriar(it.chave, { titulo: ev.target.value.toUpperCase() })} placeholder="Título" className={inp} style={inpS} />
                    <input value={e.criar?.parceiro || ""} onChange={(ev) => mudaCriar(it.chave, { parceiro: ev.target.value.toUpperCase() })} placeholder="Fornecedor / pessoa" className={inp} style={inpS} />
                    <input type="date" value={e.criar?.vencimento || ""} onChange={(ev) => mudaCriar(it.chave, { vencimento: ev.target.value })} className={inp} style={inpS} />
                    <div style={{ gridColumn: "1 / -1" }}>
                      <ContaSelect conta={contasPorId[e.criar?.contaId]} contas={contas} onPick={(id) => mudaCriar(it.chave, { contaId: id, trocouConta: true })} />
                      {it.rateio?.length > 1 && !e.criar?.trocouConta && <div className="text-[11px] mt-0.5" style={{ color: C.sub }}>Rateio sugerido: {it.rateio.map((x) => `${contasPorId[x.contaId]?.codigo || x.contaId} ${brl(x.pct)}%`).join(" · ")} (escolher outra conta troca por 100% nela)</div>}
                      {!e.criar?.contaId && <div className="text-[11px] mt-0.5" style={{ color: C.red }}>Escolha a conta-caixa (obrigatória).</div>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {erro && <div className="mt-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* ---------------- importação da posição de títulos (sistema antigo) ---------------- */
const SIT_POS = {
  NOVO: ["Novo", C.green, C.greenSoft],
  RECORRENCIA: ["Previsão de recorrência", C.roxo, C.roxoSoft],
  DUPLICADO: ["Já existe", C.red, C.redSoft],
  REPETIDO: ["Repetido na planilha", C.yellow, C.yellowSoft],
  JA_IMPORTADO: ["Já importado", C.sub, C.panel2],
  FACTORING: ["Descontado (factoring)", C.yellow, C.yellowSoft],
};
const DEC_POS = { IMPORTAR: "Importar", SUBSTITUIR: "Substituir a previsão", IGNORAR: "Ignorar" };
export function PosicaoModal({ user, contas, onClose, onSalvo, iniciais }) {
  const [a, setA] = useState(null);          // resultado da análise
  const [l, setL] = useState([]);
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("TODOS");
  const ref = useRef(null);
  const contasPorId = useMemo(() => Object.fromEntries(contas.map((c) => [c.id, c])), [contas]);
  const ler = async (f) => {
    if (!f) return;
    setErro(""); setSt("Lendo e conferindo duplicidades…");
    try {
      const r = await api("/api/fin/titulos/posicao", "POST", { usuarioId: user.id, acao: "analisar", conteudo: await readB64(f) });
      setA({ ...r, arquivo: f.name }); setL(r.linhas);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  useEffect(() => { if (iniciais?.length) ler(iniciais[0]); }, []);   // v171 — vindo da Transmissão de arquivos
  const alt = (i, k, v) => setL((x) => x.map((y) => (y.linha === i ? { ...y, [k]: v } : y)));
  const vis = l.filter((x) => filtro === "TODOS" || x.situacao === filtro || (filtro === "SEM_CONTA" && !x.contaId && (x.decisao === "IMPORTAR" || x.decisao === "SUBSTITUIR")));
  const n = (dec) => l.filter((x) => x.decisao === dec);
  const soma = (arr) => arr.reduce((s, x) => s + x.valor, 0);
  // conta-caixa obrigatória: nova conta, ou previsão de recorrência que ainda não tem rateio
  const precisaConta = (x) => !x.contaId && (x.decisao === "IMPORTAR" || x.decisao === "SUBSTITUIR");
  const semConta = l.filter(precisaConta).length;
  const importar = async () => {
    setSt("Importando…"); setErro("");
    try {
      const r = await api("/api/fin/titulos/posicao", "POST", { usuarioId: user.id, acao: "importar", linhas: l });
      onSalvo(`Posição importada: ${r.criadas} conta(s) nova(s) (${moeda(r.valorCriado)})${r.substituidas ? `, ${r.substituidas} previsão(ões) de recorrência atualizada(s) (${moeda(r.valorSubstituido)})` : ""}${r.ignoradas ? `, ${r.ignoradas} ignorada(s)` : ""}${r.jaExistiam ? `, ${r.jaExistiam} já existiam` : ""}.`);
    } catch (e) { setErro(e.message); setSt(""); }
  };
  return (
    <Modal titulo="Importar posição de títulos (sistema antigo)" icone={FileSpreadsheet} onClose={onClose} largura={1180}
      rodape={a ? <>
        <span className="text-xs mr-auto" style={{ color: C.sub }}>{n("IMPORTAR").length} nova(s) · {moeda(soma(n("IMPORTAR")))} — {n("SUBSTITUIR").length} substituição(ões) · {moeda(soma(n("SUBSTITUIR")))} — {n("IGNORAR").length} ignorada(s)</span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={importar} disabled={!!st || semConta > 0 || !(n("IMPORTAR").length + n("SUBSTITUIR").length)}>{st && <Loader2 size={14} className="animate-spin" />} Importar</BtnP>
      </> : null}>
      {!a && (
        <Soltar onArquivos={(fs) => ler(fs[0])} className="text-center py-10 rounded-xl" style={{ border: `2px dashed ${C.line}` }}>
          <FileSpreadsheet size={36} className="mx-auto mb-3" style={{ color: C.accent }} />
          <div className="text-sm mb-1" style={{ color: C.text }}>Envie a <b>Posição de Títulos a Pagar ou a Receber (Analítico)</b> exportada do sistema antigo (.xls ou .xlsx).</div>
          <div className="text-xs mb-4" style={{ color: C.sub }}>Antes de gravar, o sistema confere cada linha contra as contas já lançadas, as NFs e as previsões das recorrências.</div>
          <BtnP onClick={() => ref.current?.click()} disabled={!!st}>{st ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {st || "Escolher planilha"}</BtnP>
          <input ref={ref} type="file" accept=".xls,.xlsx" className="hidden" onChange={(e) => { ler(e.target.files[0]); e.target.value = ""; }} />
          <div className="text-[11px] mt-2" style={{ color: C.sub }}>ou arraste a planilha para cá</div>
        </Soltar>
      )}
      {a && (
        <>
          <div className="text-xs mb-2" style={{ color: C.sub }}>
            <b style={{ color: C.navy }}>{a.arquivo}</b> · {l.length} título(s) em aberto · {moeda(a.total)} · contas a <b>{(a.tipos || []).join(" e ").toLowerCase()}</b>
          </div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {[["TODOS", "Todos", l.length], ...Object.keys(SIT_POS).filter((k) => a.resumo[k]).map((k) => [k, SIT_POS[k][0], a.resumo[k].qtd]), ...(semConta ? [["SEM_CONTA", "Sem conta-caixa", semConta]] : [])].map(([k, t, q]) => (
              <button key={k} onClick={() => setFiltro(k)} className="px-2.5 py-1 rounded-full text-xs font-semibold"
                style={filtro === k ? { background: "#E9EDF3", color: "#001E41" } : { background: (SIT_POS[k] || [])[2] || C.panel2, color: (SIT_POS[k] || [])[1] || C.text }}>{t} · {q}</button>
            ))}
          </div>
          <div className="overflow-auto rounded-lg" style={{ maxHeight: "58vh", border: `1px solid ${C.line}` }}>
            <table className="w-full text-xs">
              <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
                {["Linha", "Vencimento", "Título / descrição", "Parceiro", "Valor", "Situação", "Decisão", "Conta-caixa"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${h === "Valor" ? "text-right" : "text-left"}`}>{h}</th>)}
              </tr></thead>
              <tbody>{vis.map((x) => {
                const [st0, c0, bg0] = SIT_POS[x.situacao] || [x.situacao, C.sub, C.panel2];
                const opcoes = x.situacao === "JA_IMPORTADO" ? ["IGNORAR"] : x.situacao === "RECORRENCIA" && x.alvo?.status !== "PAGO" ? ["SUBSTITUIR", "IMPORTAR", "IGNORAR"] : ["IMPORTAR", "IGNORAR"];
                return (
                  <tr key={x.linha} style={{ borderBottom: `1px solid ${C.line}`, opacity: x.decisao === "IGNORAR" ? 0.55 : 1 }}>
                    <td className="px-2 py-1.5" style={{ color: C.sub }}>{x.linha}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap font-semibold" style={{ color: x.vencimento < hojeISO() ? C.red : C.text }}>{dBR(x.vencimento)}</td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 280 }}>
                      <div className="font-semibold truncate" style={{ color: C.navy }} title={x.titulo}>{x.titulo}</div>
                      <div style={{ color: C.sub }}>{x.tituloOrig}</div>
                      {x.motivo && <div className="mt-0.5" style={{ color: c0 }}>{x.motivo}</div>}
                    </td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 180 }}><div className="truncate" title={x.parceiro}>{x.parceiro}</div></td>
                    <td className="px-2 py-1.5 text-right font-bold whitespace-nowrap">{brl(x.valor)}</td>
                    <td className="px-2 py-1.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: c0, background: bg0 }}>{st0}</span></td>
                    <td className="px-2 py-1.5">
                      <select value={x.decisao} onChange={(e) => alt(x.linha, "decisao", e.target.value)} className="rounded px-1.5 py-1 text-xs outline-none" style={inpS} disabled={opcoes.length === 1}>
                        {opcoes.map((o) => <option key={o} value={o}>{DEC_POS[o]}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5" style={{ minWidth: 220 }}>
                      {x.decisao === "IGNORAR" ? <span style={{ color: C.sub }}>—</span> : (
                        <>
                          <ContaSelect conta={contasPorId[x.contaId]} contas={contas} onPick={(id) => { alt(x.linha, "contaId", id); alt(x.linha, "origemConta", "ESCOLHIDA"); }} />
                          {x.origemConta && x.origemConta !== "ESCOLHIDA" && <div className="text-[10px] mt-0.5" style={{ color: C.sub }}>sugestão: {x.origemConta.toLowerCase()}</div>}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          {semConta > 0 && <div className="mt-2 text-xs font-semibold" style={{ color: C.red }}>{semConta} linha(s) sem conta-caixa — o rateio é obrigatório. Escolha a conta (filtro "Sem conta-caixa") ou marque Ignorar para liberar a importação.</div>}
        </>
      )}
      {erro && <div className="mt-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* ---------------- antecipação (desconto de duplicatas) ---------------- */
const ACAO_ANT = { BAIXAR: ["Baixar como descontada", C.green, C.greenSoft], JA_BAIXADA: ["Já baixada", C.blue, C.blueSoft], CRIAR: ["Não está no sistema — será criada com crítica", C.red, C.redSoft] };
export function AntecipacaoModal({ user, onClose, onSalvo, iniciais }) {
  const [arq, setArq] = useState(null);
  const [a, setA] = useState(null);
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const ref = useRef(null);
  const ler = async (fs) => {
    const f = [...(fs || [])].find((x) => /\.pdf$/i.test(x.name));
    if (!f) return setErro("Escolha o PDF do contrato.");
    setErro(""); setSt("Lendo o contrato…");
    try { const arquivo = { nome: f.name, conteudo: await readB64(f) }; setA(await api("/api/fin/antecipacao", "POST", { usuarioId: user.id, acao: "analisar", arquivo })); setArq(arquivo); }
    catch (e) { setErro(e.message); }
    setSt("");
  };
  useEffect(() => { if (iniciais?.length) ler(iniciais); }, []);   // v171
  const aplicar = async () => {
    setSt("Aplicando…"); setErro("");
    try {
      const r = await api("/api/fin/antecipacao", "POST", { usuarioId: user.id, acao: "aplicar", arquivo: arq, bordero: !!a?.bordero });
      if (r.bordero) return onSalvo(`Borderô ${r.operacao}: ${r.pagar ? `${r.pagar} cheque(s) próprio(s) no contas a pagar (${moeda(r.valorPagar)}, rateio principal + deságio + taxas)` : "nenhum cheque novo a pagar"}${r.credito ? ` · crédito de ${moeda(r.valorCredito)} no contas a receber (casa com o extrato)` : ""}${r.baixadas ? ` · ${r.baixadas} recebível(is) baixado(s) como descontado(s)` : ""}${r.criadas ? ` · ${r.criadas} criado(s) com crítica` : ""}${r.encargos ? ` · ${r.encargos} encargo(s) pago(s) (${moeda(r.valorEncargos)})` : ""}${r.jaFeitos ? ` · ${r.jaFeitos} já estavam lançados` : ""}.`);   // v1724
      onSalvo(`${r.reprocessado ? "Reprocessado — " : ""}Contrato ${r.contrato}: ${r.baixadas} boleto(s) baixado(s) como descontado(s) (${moeda(r.valorBaixado)})${r.jaBaixadas ? `, ${r.jaBaixadas} já estavam baixados` : ""}${r.criadas ? `, ${r.criadas} criada(s) com crítica (não estavam no sistema: ${moeda(r.valorCriado)})` : ""} · ${r.encargos} encargo(s) lançado(s) no contas a pagar (${moeda(r.valorEncargos)}) · DRE: ${r.dre ? "crédito do extrato aberto em receita cheia − encargos" : "fica pendente até o extrato do dia entrar"}.`);
    } catch (e) { setErro(e.message); setSt(""); }
  };
  const ok = (x) => (x?.ok ? C.green : C.red);
  return (
    <Modal titulo="Importar antecipação (desconto de duplicatas)" icone={FileText} onClose={onClose} largura={1100}
      rodape={a ? <>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={aplicar} disabled={!!st}>{st && <Loader2 size={14} className="animate-spin" />} {a.jaImportado ? "Reprocessar" : "Confirmar"}</BtnP>
      </> : null}>
      {!a && (
        <Soltar onArquivos={ler} className="text-center py-10 rounded-xl" style={{ border: `2px dashed ${C.line}` }}>
          <FileText size={36} className="mx-auto mb-3" style={{ color: C.accent }} />
          <div className="text-sm mb-1" style={{ color: C.text }}>Envie o PDF do contrato de <b>desconto de duplicatas</b> (Bradesco Net Empresa › Contratos), da <b>Antecipação de Recebíveis - Duplicatas</b> ou o <b>borderô de cheques</b> da factoring (Azul Capital).</div>
          <div className="text-xs mb-4" style={{ color: C.sub }}>Os boletos do contrato são baixados pelo valor cheio (receita inteira), juros, IOF e TAC viram contas a pagar já pagas, e na DRE o crédito do extrato é aberto em receita bruta − encargos financeiros.</div>
          <BtnP onClick={() => ref.current?.click()} disabled={!!st}>{st ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {st || "Escolher PDF"}</BtnP>
          <input ref={ref} type="file" accept=".pdf" className="hidden" onChange={(e) => { ler(e.target.files); e.target.value = ""; }} />
        </Soltar>
      )}
      {a?.bordero && <BorderoPrevia a={a} />}
      {a && !a.bordero && (
        <div className="flex flex-col gap-3">
          {a.jaImportado && <div className="text-xs p-2.5 rounded-lg font-semibold" style={{ background: C.yellowSoft, color: C.yellow }}>Este contrato já foi importado em {new Date(a.jaImportado.em).toLocaleDateString("pt-BR")}. Reprocessar completa o que faltou (cria as contas que não estavam no sistema, baixa as que ainda estão em aberto) sem duplicar nada.</div>}
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
            {[["Contrato", a.contrato, `${dBR(a.data)} · ${a.itens.length} boleto(s)`], ["Valor da operação", moeda(a.valorOperacao), "receita cheia"], ["Juros", moeda(a.juros), a.taxa || ""],
              ["IOF", moeda(a.iof), ""], ["TAC + tarifa", moeda(a.tac + a.tarifa), ""], ["Valor líquido", moeda(a.valorLiquido), "o que caiu na conta"]].map(([t, v, sub]) => (
              <div key={t} className="rounded-lg p-2.5" style={{ border: `1px solid ${C.line}` }}>
                <div className="text-[11px] font-semibold uppercase" style={{ color: C.sub }}>{t}</div>
                <div className="text-base font-bold" style={{ color: C.navy }}>{v}</div>
                {sub && <div className="text-[11px]" style={{ color: C.sub }}>{sub}</div>}
              </div>
            ))}
          </div>
          <div className="text-xs flex flex-wrap gap-x-4 gap-y-1">
            <span style={{ color: ok(a.prova.parcelas) }}>Parcelas: {a.prova.parcelas.lido} de {a.prova.parcelas.pdf} {a.prova.parcelas.ok ? "✓" : "✗"}</span>
            <span style={{ color: ok(a.prova.valor) }}>Soma dos boletos {moeda(a.prova.valor.lido)} × operação {moeda(a.prova.valor.pdf)} {a.prova.valor.ok ? "✓" : "✗"}</span>
            <span style={{ color: ok(a.prova.liquido) }}>Operação − encargos = líquido {a.prova.liquido.ok ? "✓" : "✗"}</span>
            <span style={{ color: a.credito ? C.green : C.yellow }}>{a.credito ? `Crédito no extrato: ${a.credito.banco} ${dBR(a.credito.data)} ${moeda(a.credito.valor)} — será aberto na DRE` : "Crédito de " + moeda(a.valorLiquido) + " ainda não está no extrato — a DRE é ajustada quando ele entrar"}</span>
          </div>
          <div className="overflow-auto rounded-lg" style={{ maxHeight: "50vh", border: `1px solid ${C.line}` }}>
            <table className="w-full text-xs">
              <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
                {["#", "Seu nº / nosso nº", "Sacado", "Vencimento", "Situação no banco", "Valor", "Conta no sistema", "O que acontece"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${h === "Valor" ? "text-right" : "text-left"}`}>{h}</th>)}
              </tr></thead>
              <tbody>{a.itens.map((x) => {
                const [t0, c0, bg0] = ACAO_ANT[x.acao];
                return (
                  <tr key={x.parcela} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="px-2 py-1.5">{x.parcela}</td>
                    <td className="px-2 py-1.5">{x.seu || x.nosso ? <><b style={{ color: C.navy }}>{x.seu}</b><div style={{ color: C.sub }}>{x.nosso}</div></> : <span style={{ color: C.sub }}>pelo valor + vencimento</span>}</td>
                    <td className="px-2 py-1.5">{x.sacado || (x.conta ? x.conta.parceiro : "—")}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{dBR(x.vencimento)}</td>
                    <td className="px-2 py-1.5">{x.situacao}</td>
                    <td className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">{moeda(x.valor)}</td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 260 }}>{x.conta ? <><div className="truncate font-semibold">{x.conta.titulo}</div><div style={{ color: C.sub }}>{x.conta.parceiro} · {moeda(x.conta.valor)}{Math.abs(x.difValor || 0) > 0.01 ? <span style={{ color: C.red }}> (diferença {moeda(x.difValor)})</span> : null}</div></> : "—"}</td>
                    <td className="px-2 py-1.5"><span className="px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ color: c0, background: bg0 }}>{t0}</span></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </div>
      )}
      {erro && <div className="mt-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* ---------------- v1724 — borderô de cheques (factoring) ---------------- */
const ACAO_BD = { PAGAR: ["Conta a pagar do cheque (empréstimo)", C.blue, C.blueSoft], JA_LANCADO: ["Já lançado — acerta o rateio", C.sub, C.panel2], BAIXAR: ["Baixar recebível como descontado", C.green, C.greenSoft], CRIAR: ["Recebível não encontrado — criado com crítica", C.red, C.redSoft] };
function BorderoPrevia({ a }) {
  const ok = (x) => (x?.ok ? C.green : C.red);
  return (
    <div className="flex flex-col gap-3">
      {a.jaImportado && <div className="text-xs p-2.5 rounded-lg font-semibold" style={{ background: C.yellowSoft, color: C.yellow }}>Este borderô já foi importado em {new Date(a.jaImportado.em).toLocaleDateString("pt-BR")}. Reprocessar só completa o que faltou, sem duplicar.</div>}
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
        {[["Borderô", `nº ${a.operacao}`, `${a.credor} · ${dBR(a.data)}`], ["Valor dos cheques", moeda(a.total), `${a.cheques.length} cheque(s)${a.fator ? ` · fator ${a.fator}%` : ""}`],
          ["Deságio", moeda(a.cheques.reduce((s, c) => s + c.desagio, 0)), "juros (2135000)"], ["Consulta + tarifas", moeda(a.cheques.reduce((s, c) => s + c.consulta + c.tarifa, 0)), "taxas (2134000)"],
          ["Líquido creditado", moeda(a.liquido), "o que caiu na conta"]].map(([t, v, sub]) => (
          <div key={t} className="rounded-lg p-2.5" style={{ border: `1px solid ${C.line}` }}>
            <div className="text-[11px] font-semibold uppercase" style={{ color: C.sub }}>{t}</div>
            <div className="text-base font-bold" style={{ color: C.navy }}>{v}</div>
            {sub && <div className="text-[11px]" style={{ color: C.sub }}>{sub}</div>}
          </div>))}
      </div>
      <div className="text-xs flex flex-wrap gap-x-4 gap-y-1">
        <span style={{ color: ok(a.prova.valor) }}>Soma dos cheques × operação {a.prova.valor.ok ? "✓" : "✗"}</span>
        <span style={{ color: ok(a.prova.liquido) }}>Cheques − encargos = líquido {a.prova.liquido.ok ? "✓" : "✗"}</span>
        {a.creditoEmprestimo > 0 && <span style={{ color: C.sub }}>{a.creditoJa ? "Crédito já lançado no contas a receber" : `Crédito de ${moeda(a.itens.some((c) => !c.proprio) ? a.creditoEmprestimo : a.liquido)} vai para o contas a receber (1133000 ANTECIPAÇÃO FACTORING) e casa com o extrato`}</span>}
      </div>
      <div className="overflow-auto rounded-lg" style={{ maxHeight: "50vh", border: `1px solid ${C.line}` }}>
        <table className="w-full text-xs">
          <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
            {["Cheque", "Emitente", "Vencimento", "Valor", "Deságio", "Consulta + tarifa", "Principal", "Conta no sistema", "O que acontece"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${["Valor", "Deságio", "Consulta + tarifa", "Principal"].includes(h) ? "text-right" : "text-left"}`}>{h}</th>)}
          </tr></thead>
          <tbody>{a.itens.map((x) => {
            const [t0, c0, bg0] = ACAO_BD[x.acao];
            return (
              <tr key={x.cheque} style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="px-2 py-1.5 font-semibold">{x.cheque}<div style={{ color: C.sub }}>banco {x.banco}</div></td>
                <td className="px-2 py-1.5">{x.emitenteNome || x.emitente}{x.proprio && <div style={{ color: C.blue }}>cheque próprio</div>}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{dBR(x.vencimento)}</td>
                <td className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">{moeda(x.valor)}</td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap">{moeda(x.desagio)}</td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap">{moeda(x.consulta + x.tarifa)}</td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap">{moeda(x.principal)}</td>
                <td className="px-2 py-1.5" style={{ maxWidth: 240 }}>{x.conta ? <><div className="truncate font-semibold">{x.conta.titulo}</div><div style={{ color: C.sub }}>{x.conta.parceiro} · {moeda(x.conta.valor)}</div></> : "—"}</td>
                <td className="px-2 py-1.5"><span className="px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ color: c0, background: bg0 }}>{t0}</span></td>
              </tr>);
          })}</tbody>
        </table>
      </div>
      <div className="text-[11px]" style={{ color: C.sub }}>Cheque próprio é empréstimo: a conta a pagar vale o cheque inteiro e o rateio separa o principal (2131300 PGTO ANTECIPAÇÃO FACTORING) do deságio (2135000 JUROS) e da consulta/tarifa (2134000 TAXAS); na baixa, cada parte vai para a sua conta na DRE.</div>
    </div>
  );
}

/* ---------------- v334 — títulos baixados (cliente pagou a duplicata descontada) ---------------- */
const ST_BX = { RECOMPRA: ["Banco cobrou — baixar recompra", C.roxo || C.red, C.roxoSoft || C.redSoft], JA_RECOMPRA_PAGA: ["Recompra já paga", C.sub, C.panel2], LIQUIDAR: ["Liquidar", C.green, C.greenSoft], JA_LIQUIDADO: ["Já liquidado", C.sub, C.panel2], SEM_CONTA: ["Sem conta descontada", C.red, C.redSoft] };
export function BaixadosModal({ user, onClose, onSalvo, iniciais }) {
  const [arq, setArq] = useState(null);     // { nome, conteudo }
  const [a, setA] = useState(null);
  const [marc, setMarc] = useState({});
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const ref = useRef(null);
  const ler = async (fs) => {
    const f = [...(fs || [])][0]; if (!f) return;
    setErro(""); setSt("Lendo o relatório…");
    try {
      const conteudo = await readB64(f);
      const r = await api("/api/fin/baixados", "POST", { usuarioId: user.id, acao: "analisar", conteudo });
      setArq({ nome: f.name, conteudo }); setA(r);
      const m = {}; for (const l of r.itens) if (["LIQUIDAR", "RECOMPRA"].includes(l.status) && l.titulo) m[l.titulo.id] = true; setMarc(m);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  useEffect(() => { if (iniciais?.length) ler(iniciais); }, []);
  const ids = a ? a.itens.filter((l) => ["LIQUIDAR", "RECOMPRA"].includes(l.status) && l.titulo && marc[l.titulo.id]).map((l) => l.titulo.id) : [];
  const aplicar = async () => {
    setSt("Liquidando…"); setErro("");
    try {
      const r = await api("/api/fin/baixados", "POST", { usuarioId: user.id, acao: "aplicar", conteudo: arq.conteudo, ids });
      onSalvo(`${r.tipo === "PAGOS" ? "Títulos pagos" : "Títulos baixados"}: ${r.liquidados ? `${r.liquidados} liquidado(s) (cliente pagou)` : ""}${r.recompras ? `${r.recompras} recompra(s) paga(s) — títulos voltam a receber do cliente` : ""}${!r.liquidados && !r.recompras ? "nada aplicado" : ""} (${moeda(r.valor)})${r.semConta ? ` · ${r.semConta} sem conta descontada no sistema` : ""}${r.jaLiquidados ? ` · ${r.jaLiquidados} já estavam liquidados` : ""}.${r.erros?.length ? ` Erros: ${r.erros.join("; ")}` : ""}`);
    } catch (e) { setErro(e.message); setSt(""); }
  };
  return (
    <Modal titulo="Títulos pagos (cliente pagou) / Títulos baixados (banco cobrou a recompra) — Bradesco" icone={FileCode2} onClose={onClose} largura={1080}
      rodape={a ? <>
        <span className="text-xs mr-auto" style={{ color: C.sub }}>{a.tipo === "BAIXADOS" ? <>{ids.length} recompra(s) para baixar · <b>só a conta a pagar é baixada</b>; a conta a receber segue em aberto até o cliente pagar</> : `${ids.length} para liquidar`}</span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={aplicar} disabled={!!st || !ids.length}>{st && <Loader2 size={14} className="animate-spin" />} {a?.tipo === "BAIXADOS" ? "Baixar recompras selecionadas" : "Liquidar selecionados"}</BtnP>
      </> : null}>
      {erro && <div className="rounded-lg px-3 py-2 mb-3 text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!a && (
        <Soltar onArquivos={ler} className="text-center py-10 rounded-xl" style={{ border: `2px dashed ${C.line}` }}>
          <FileCode2 size={36} className="mx-auto mb-3" style={{ color: C.accent }} />
          <div className="text-sm mb-1" style={{ color: C.text }}>Envie o relatório <b>Títulos Baixados</b> ou <b>Títulos Pagos</b> (desconto de duplicatas) do Bradesco.</div>
          <div className="text-xs mb-4" style={{ color: C.sub }}>Títulos Pagos: o cliente pagou o boleto — o título é baixado. Títulos Baixados: o banco cobrou a recompra de você — baixa a conta a pagar da recompra. A conta a receber não muda: só é baixada quando o cliente paga.</div>
          <BtnP onClick={() => ref.current?.click()} disabled={!!st}>{st ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {st || "Escolher o PDF"}</BtnP>
          <input ref={ref} type="file" accept=".pdf,.PDF" className="hidden" onChange={(e) => { ler(e.target.files); e.target.value = ""; }} />
          <div className="text-[11px] mt-2" style={{ color: C.sub }}>ou arraste o arquivo para cá</div>
        </Soltar>
      )}
      {a && (
        <>
          <div className="text-xs mb-2" style={{ color: C.sub }}><b style={{ color: C.navy }}>{arq?.nome}</b> · total baixado {moeda(a.total)} · {a.casados} {a.tipo === "BAIXADOS" ? "recompra(s) para baixar" : "para liquidar"} · {a.jaLiquidados} já liquidado(s) · {a.semConta} sem conta</div>
          <div className="overflow-auto rounded-lg" style={{ maxHeight: "58vh", border: `1px solid ${C.line}` }}>
            <table className="w-full text-xs">
              <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
                {["", "NF / nosso nº", "Sacado", "Valor da nota", "Baixado", "Baixa", "Conta descontada", "Situação"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${/Valor|Baixado/.test(h) ? "text-right" : "text-left"}`}>{h}</th>)}
              </tr></thead>
              <tbody>
                {a.itens.map((l, i) => {
                  const [rot, cor, bg] = ST_BX[l.status];
                  const on = ["LIQUIDAR", "RECOMPRA"].includes(l.status) && l.titulo && marc[l.titulo.id];
                  return (
                    <tr key={i} style={{ borderTop: `1px solid ${C.line}`, background: on ? C.greenSoft : undefined }}>
                      <td className="px-2 py-1.5">{["LIQUIDAR", "RECOMPRA"].includes(l.status) && l.titulo && <input type="checkbox" checked={!!on} onChange={() => setMarc((m) => ({ ...m, [l.titulo.id]: !m[l.titulo.id] }))} />}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{l.seuNumero}<span style={{ color: C.sub }}> · {l.nossoNumero}</span></td>
                      <td className="px-2 py-1.5">{l.sacado}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{moeda(l.valorNota)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums" style={{ color: C.sub }}>{moeda(l.valorBaixado)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{dBR(l.dataBaixa)}</td>
                      <td className="px-2 py-1.5">{l.titulo ? <>{l.titulo.titulo}<span style={{ color: C.sub }}> · {moeda(l.titulo.valor)}</span></> : <span style={{ color: C.red }}>não encontrada</span>}</td>
                      <td className="px-2 py-1.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ color: cor, background: bg }}>{rot}</span>{l.status === "RECOMPRA" && <div className="text-[10px] mt-0.5" style={{ color: C.sub }}>{l.titulo?.clientePagou ? "a receber: cliente já pagou" : "a receber: segue em aberto"}</div>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}

/* ---------------- v541 — Títulos a vencer (desconto): confere se os descontados estão antecipados no sistema ---------------- */
const ST_AV = { OK: ["Antecipado no sistema", C.green, C.greenSoft], MARCAR: ["Marcar antecipado", C.accent, C.accentSoft], DIVERGENTE: ["Divergente", C.red, C.redSoft], SEM_CONTA: ["Sem conta no sistema", C.red, C.redSoft] };
export function AVencerModal({ user, onClose, onSalvo, iniciais }) {
  const [arq, setArq] = useState(null);
  const [a, setA] = useState(null);
  const [marc, setMarc] = useState({});
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const ref = useRef(null);
  const ler = async (fs) => {
    const f = [...(fs || [])][0]; if (!f) return;
    setErro(""); setSt("Lendo o relatório…");
    try {
      const conteudo = await readB64(f);
      const r = await api("/api/fin/avencer", "POST", { usuarioId: user.id, acao: "analisar", conteudo });
      setArq({ nome: f.name, conteudo }); setA(r);
      const m = {}; for (const l of r.itens) if (l.status === "MARCAR" && l.titulo) m[l.titulo.id] = true; setMarc(m);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  useEffect(() => { if (iniciais?.length) ler(iniciais); }, []);
  const ids = a ? a.itens.filter((l) => l.status === "MARCAR" && l.titulo && marc[l.titulo.id]).map((l) => l.titulo.id) : [];
  const aplicar = async () => {
    setSt("Marcando…"); setErro("");
    try {
      const r = await api("/api/fin/avencer", "POST", { usuarioId: user.id, acao: "aplicar", conteudo: arq.conteudo, ids });
      onSalvo(`Títulos a vencer: ${r.marcados} marcado(s) como antecipado(s) (${moeda(r.valor)}) · ${r.ok} já estavam certos${r.divergentes ? ` · ${r.divergentes} divergente(s)` : ""}${r.semConta ? ` · ${r.semConta} sem conta no sistema` : ""}${r.fora ? ` · ${r.fora} antecipado(s) no sistema fora do relatório` : ""}.${r.erros?.length ? ` Erros: ${r.erros.join("; ")}` : ""}`);
    } catch (e) { setErro(e.message); setSt(""); }
  };
  return (
    <Modal titulo="Títulos a vencer (desconto de duplicatas — Bradesco)" icone={FileCode2} onClose={onClose} largura={1080}
      rodape={a ? <>
        <span className="text-xs mr-auto" style={{ color: C.sub }}>{ids.length} para marcar como antecipado</span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>{ids.length ? "Cancelar" : "Fechar"}</button>
        <BtnP onClick={aplicar} disabled={!!st || !ids.length}>{st && <Loader2 size={14} className="animate-spin" />} Marcar selecionados</BtnP>
      </> : null}>
      {erro && <div className="rounded-lg px-3 py-2 mb-3 text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!a && (
        <Soltar onArquivos={ler} className="text-center py-10 rounded-xl" style={{ border: `2px dashed ${C.line}` }}>
          <FileCode2 size={36} className="mx-auto mb-3" style={{ color: C.accent }} />
          <div className="text-sm mb-1" style={{ color: C.text }}>Envie o relatório <b>Títulos a Vencer</b> (desconto de duplicatas) do Bradesco.</div>
          <div className="text-xs mb-4" style={{ color: C.sub }}>Confere se cada duplicata descontada está como antecipada no sistema; as que estão em aberto podem ser marcadas.</div>
          <BtnP onClick={() => ref.current?.click()} disabled={!!st}>{st ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {st || "Escolher o PDF"}</BtnP>
          <input ref={ref} type="file" accept=".pdf,.PDF" className="hidden" onChange={(e) => { ler(e.target.files); e.target.value = ""; }} />
        </Soltar>
      )}
      {a && (
        <>
          <div className="text-xs mb-2" style={{ color: C.sub }}><b style={{ color: C.navy }}>{arq?.nome}</b> · {a.itens.length} título(s) · total a vencer {moeda(a.total)} · <b style={{ color: C.green }}>{a.ok} ok</b> · {a.marcar} para marcar · {a.divergentes} divergente(s) · {a.semConta} sem conta</div>
          <div className="overflow-auto rounded-lg" style={{ maxHeight: "50vh", border: `1px solid ${C.line}` }}>
            <table className="w-full text-xs">
              <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
                {["", "NF / nosso nº", "Sacado", "Vencimento", "Valor da nota", "Contrato", "Conta no sistema", "Situação"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${/Valor/.test(h) ? "text-right" : "text-left"}`}>{h}</th>)}
              </tr></thead>
              <tbody>
                {a.itens.map((l, i) => {
                  const [rot, cor, bg] = ST_AV[l.status];
                  const on = l.status === "MARCAR" && l.titulo && marc[l.titulo.id];
                  return (
                    <tr key={i} style={{ borderTop: `1px solid ${C.line}`, background: on ? C.accentSoft : undefined }}>
                      <td className="px-2 py-1.5">{l.status === "MARCAR" && l.titulo && <input type="checkbox" checked={!!on} onChange={() => setMarc((m) => ({ ...m, [l.titulo.id]: !m[l.titulo.id] }))} />}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{l.seuNumero}<span style={{ color: C.sub }}> · {l.nossoNumero}</span></td>
                      <td className="px-2 py-1.5">{l.sacado}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{dBR(l.vencimento)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{moeda(l.valorNota)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap" style={{ color: C.sub }}>{l.contrato} · p{l.parcela}</td>
                      <td className="px-2 py-1.5">{l.titulo ? <>{l.titulo.titulo}<span style={{ color: C.sub }}> · {moeda(l.titulo.valor)}</span></> : <span style={{ color: C.red }}>não encontrada</span>}</td>
                      <td className="px-2 py-1.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ color: cor, background: bg }} title={l.msg || ""}>{rot}</span>{l.msg && l.status !== "MARCAR" && <div className="text-[10px] mt-0.5" style={{ color: C.sub }}>{l.msg}</div>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {a.fora?.length > 0 && <div className="mt-3 rounded-lg p-3 text-xs" style={{ background: C.yellowSoft }}>
            <b style={{ color: C.yellow }}>{a.fora.length} título(s) antecipado(s) no sistema, a vencer, que não estão no relatório do banco — confira:</b>
            {a.fora.map((x) => <div key={x.id} className="mt-1" style={{ color: C.text }}>{x.titulo} · {x.parceiro} · venc. {dBR(x.vencimento)} · {moeda(x.valor)}</div>)}
          </div>}
        </>
      )}
    </Modal>
  );
}

/* ---------------- Títulos vencidos (desconto) — só esses viram recompra ---------------- */
const ST_VC = {
  RECOMPRAR: ["Criar recompra", C.red, C.redSoft], JA_RECOMPRA: ["Já tem recompra", C.sub, C.panel2],
  JA_LIQUIDADO: ["Cliente já pagou", C.green, C.greenSoft], SEM_CONTA: ["Sem conta descontada", C.red, C.redSoft],
};
export function VencidosModal({ user, onClose, onSalvo, iniciais }) {
  const [arq, setArq] = useState(null);
  const [a, setA] = useState(null);
  const [marc, setMarc] = useState({});
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const ref = useRef(null);
  const ler = async (fs) => {
    const f = [...(fs || [])][0]; if (!f) return;
    setErro(""); setSt("Lendo o relatório…");
    try {
      const conteudo = await readB64(f);
      const r = await api("/api/fin/vencidos", "POST", { usuarioId: user.id, acao: "analisar", conteudo });
      setArq({ nome: f.name, conteudo }); setA(r);
      const m = {}; for (const l of r.itens) if (l.status === "RECOMPRAR" && l.titulo) m[l.titulo.id] = true; setMarc(m);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  useEffect(() => { if (iniciais?.length) ler(iniciais); }, []);
  const ids = a ? a.itens.filter((l) => l.status === "RECOMPRAR" && l.titulo && marc[l.titulo.id]).map((l) => l.titulo.id) : [];
  const aplicar = async () => {
    setSt("Criando recompras…"); setErro("");
    try {
      const r = await api("/api/fin/vencidos", "POST", { usuarioId: user.id, acao: "aplicar", conteudo: arq.conteudo, ids });
      onSalvo(`Títulos vencidos: ${r.recompradas} recompra(s) criada(s) (${moeda(r.valor)})${r.jaRecompra ? ` · ${r.jaRecompra} já tinham recompra` : ""}${r.jaLiquidados ? ` · ${r.jaLiquidados} o cliente já pagou` : ""}${r.semConta ? ` · ${r.semConta} sem conta descontada no sistema` : ""}.${r.erros?.length ? ` Erros: ${r.erros.join("; ")}` : ""}`);
    } catch (e) { setErro(e.message); setSt(""); }
  };
  return (
    <Modal titulo="Títulos vencidos — duplicata descontada que o cliente não pagou (Bradesco)" icone={AlertTriangle} onClose={onClose} largura={1080}
      rodape={a ? <>
        <span className="text-xs mr-auto" style={{ color: C.sub }}>{ids.length} para virar recompra</span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={aplicar} disabled={!!st || !ids.length}>{st && <Loader2 size={14} className="animate-spin" />} Criar recompra dos selecionados</BtnP>
      </> : null}>
      {erro && <div className="rounded-lg px-3 py-2 mb-3 text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!a && (
        <Soltar onArquivos={ler} className="text-center py-10 rounded-xl" style={{ border: `2px dashed ${C.line}` }}>
          <AlertTriangle size={36} className="mx-auto mb-3" style={{ color: C.accent }} />
          <div className="text-sm mb-1" style={{ color: C.text }}>Envie o relatório <b>Títulos Vencidos</b> (desconto de duplicatas) do Bradesco.</div>
          <div className="text-xs mb-4" style={{ color: C.sub }}>São as duplicatas descontadas vencidas que o cliente ainda não pagou. <b>Só os títulos deste relatório viram conta a pagar de recompra</b> (valor da nota + encargos). Antes disso, o título fica apenas atrasado.</div>
          <BtnP onClick={() => ref.current?.click()} disabled={!!st}>{st ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {st || "Escolher o PDF"}</BtnP>
          <input ref={ref} type="file" accept=".pdf,.PDF" className="hidden" onChange={(e) => { ler(e.target.files); e.target.value = ""; }} />
          <div className="text-[11px] mt-2" style={{ color: C.sub }}>ou arraste o arquivo para cá</div>
        </Soltar>
      )}
      {a && (
        <>
          <div className="text-xs mb-2" style={{ color: C.sub }}><b style={{ color: C.navy }}>{arq?.nome}</b> · total vencido {moeda(a.total)} · {a.recomprar} para recompra · {a.jaRecompra} já com recompra · {a.jaLiquidados} cliente pagou · {a.semConta} sem conta</div>
          <div className="overflow-auto rounded-lg" style={{ maxHeight: "58vh", border: `1px solid ${C.line}` }}>
            <table className="w-full text-xs">
              <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
                {["", "NF / nosso nº", "Sacado", "Vencto", "Valor da nota", "Encargos", "Total", "Conta descontada", "Situação"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${/Valor|Encargos|Total/.test(h) ? "text-right" : "text-left"}`}>{h}</th>)}
              </tr></thead>
              <tbody>
                {a.itens.map((l, i) => {
                  const [rot, cor, bg] = ST_VC[l.status];
                  const on = l.status === "RECOMPRAR" && l.titulo && marc[l.titulo.id];
                  return (
                    <tr key={i} style={{ borderTop: `1px solid ${C.line}`, background: on ? C.redSoft : undefined }}>
                      <td className="px-2 py-1.5">{l.status === "RECOMPRAR" && l.titulo && <input type="checkbox" checked={!!on} onChange={() => setMarc((m) => ({ ...m, [l.titulo.id]: !m[l.titulo.id] }))} />}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{l.seuNumero}<span style={{ color: C.sub }}> · {l.nossoNumero}</span></td>
                      <td className="px-2 py-1.5">{l.sacado}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{dBR(l.vencimento)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{moeda(l.valorNota)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums" style={{ color: C.sub }}>{moeda(l.encargos)}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums font-semibold">{moeda(l.total)}</td>
                      <td className="px-2 py-1.5">{l.titulo ? <>{l.titulo.titulo}<span style={{ color: C.sub }}> · {moeda(l.titulo.valor)}</span></> : <span style={{ color: C.red }}>não encontrada</span>}</td>
                      <td className="px-2 py-1.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{ color: cor, background: bg }}>{rot}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}

/* ---------------- retorno de cobrança CNAB 400 (Bradesco) ---------------- */
const ACAO_RET = { DESCONTAR: ["Antecipado (desconto)", "#3D6799", "#EEF3FB"], INSTRUCAO: ["Instrução do ERP", "#001E41", "#EEF3FB"],
  REGISTRAR: ["Registrar", C.blue, C.blueSoft], LIQUIDAR: ["Liquidar", C.green, C.greenSoft], CRITICA: ["Crítica (não baixa)", C.red, C.redSoft],
  AVISO: ["Aviso", C.red, C.redSoft], TARIFA: ["Tarifa", C.sub, C.panel2], INFO: ["Informativo", C.sub, C.panel2],
};
export function RetornoModal({ user, onClose, onSalvo, iniciais }) {
  const [arqs, setArqs] = useState([]);       // [{ nome, conteudo }]
  const [a, setA] = useState(null);
  const [marc, setMarc] = useState({});       // k → aplicar
  const [filtro, setFiltro] = useState("TODOS");
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const ref = useRef(null);
  const ler = async (fs) => {
    const lista = [...(fs || [])];
    if (!lista.length) return;
    setErro(""); setSt("Lendo o retorno…");
    try {
      const arquivos = [];
      for (const f of lista) arquivos.push({ nome: f.name, conteudo: await readB64(f) });
      const r = await api("/api/fin/retorno", "POST", { usuarioId: user.id, acao: "analisar", arquivos });
      setArqs(arquivos); setA(r);
      const m = {}; for (const f of r.arquivos) for (const x of f.itens) m[x.k] = x.aplicar; setMarc(m);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  useEffect(() => { if (iniciais?.length) ler(iniciais); }, []);   // v171
  const itens = a ? a.arquivos.flatMap((f) => f.itens) : [];
  const conta = (ac) => itens.filter((x) => x.acao === ac).length;
  const vis = itens.filter((x) => filtro === "TODOS" || x.acao === filtro || (filtro === "SEM_CONTA" && x.situacao === "SEM_CONTA") || (filtro === "CRIAR" && x.situacao === "CRIAR"));
  const escolhidos = itens.filter((x) => marc[x.k] && (x.alvo || x.criar));
  const tarifa = a ? a.arquivos.reduce((s, f) => s + f.tarifa, 0) : 0;
  const aplicar = async () => {
    setSt("Aplicando…"); setErro("");
    try {
      const r = await api("/api/fin/retorno", "POST", { usuarioId: user.id, acao: "aplicar", arquivos: arqs, itens: escolhidos });
      onSalvo(`Retorno aplicado: ${r.criadas ? `${r.criadas} conta(s) a receber criada(s), ` : ""}${r.liquidadas} liquidada(s) (${moeda(r.valorLiquidado)}), ${r.criticas ? `${r.criticas} com crítica (não baixadas — veja o filtro Críticas), ` : ""}${r.registradas} registrada(s)${r.tarifas ? `, tarifa ${moeda(r.valorTarifas)} lançada` : ""}.${r.erros.length ? ` Erros: ${r.erros.join("; ")}` : ""}`);
    } catch (e) { setErro(e.message); setSt(""); }
  };
  return (
    <Modal titulo="Importar retorno de cobrança (Bradesco)" icone={FileCode2} onClose={onClose} largura={1180}
      rodape={a ? <>
        <span className="text-xs mr-auto" style={{ color: C.sub }}>{escolhidos.length} registro(s) marcados · tarifas {moeda(tarifa)}</span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={aplicar} disabled={!!st || !(escolhidos.length || tarifa > 0)}>{st && <Loader2 size={14} className="animate-spin" />} Confirmar</BtnP>
      </> : null}>
      {!a && (
        <Soltar onArquivos={ler} className="text-center py-10 rounded-xl" style={{ border: `2px dashed ${C.line}` }}>
          <FileCode2 size={36} className="mx-auto mb-3" style={{ color: C.accent }} />
          <div className="text-sm mb-1" style={{ color: C.text }}>Envie o(s) arquivo(s) de <b>retorno de cobrança CNAB 400</b> do Bradesco (.RET).</div>
          <div className="text-xs mb-4" style={{ color: C.sub }}>Só pagamento (liquidação) baixa a conta. Baixa pelo banco ou por você, transferência para desconto, protesto, rejeição, cancelamento etc. viram CRÍTICA na conta, com o motivo, sem baixar. Entradas confirmadas marcam REGISTRADO e as tarifas viram conta a pagar já paga. O arquivo fica anexado.</div>
          <BtnP onClick={() => ref.current?.click()} disabled={!!st}>{st ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {st || "Escolher arquivos"}</BtnP>
          <input ref={ref} type="file" multiple accept=".ret,.RET,.txt" className="hidden" onChange={(e) => { ler(e.target.files); e.target.value = ""; }} />
          <div className="text-[11px] mt-2" style={{ color: C.sub }}>ou arraste os arquivos para cá</div>
        </Soltar>
      )}
      {a && (
        <>
          <div className="text-xs mb-2 space-y-0.5" style={{ color: C.sub }}>
            {a.arquivos.map((f) => (
              <div key={f.arquivo}><b style={{ color: C.navy }}>{f.arquivo}</b> · retorno nº {f.sequencia || "—"} de {dBR(f.dataArquivo)} · {f.itens.length} registro(s) · tarifas {moeda(f.tarifa)}
                {f.jaProcessado && <span className="ml-2 font-semibold" style={{ color: C.yellow }}>já processado em {dBR(String(f.jaProcessado).slice(0, 10))} — reenviar é seguro</span>}</div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {[["TODOS", "Todos", itens.length], ...Object.keys(ACAO_RET).filter((k) => conta(k)).map((k) => [k, ACAO_RET[k][0], conta(k)]),
              ...(itens.some((x) => x.situacao === "SEM_CONTA") ? [["SEM_CONTA", "Sem conta", itens.filter((x) => x.situacao === "SEM_CONTA").length]] : []),
              ...(itens.some((x) => x.situacao === "CRIAR") ? [["CRIAR", "Criar conta", itens.filter((x) => x.situacao === "CRIAR").length]] : [])].map(([k, t, q]) => (
              <button key={k} onClick={() => setFiltro(k)} className="px-2.5 py-1 rounded-full text-xs font-semibold"
                style={filtro === k ? { background: "#E9EDF3", color: "#001E41" } : { background: (ACAO_RET[k] || [])[2] || C.panel2, color: (ACAO_RET[k] || [])[1] || C.text }}>{t} · {q}</button>
            ))}
          </div>
          <div className="overflow-auto rounded-lg" style={{ maxHeight: "58vh", border: `1px solid ${C.line}` }}>
            <table className="w-full text-xs">
              <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
                {["", "Ocorrência", "Nº título / nosso nº", "Data", "Valor", "Conta a receber", "Situação"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${h === "Valor" ? "text-right" : "text-left"}`}>{h}</th>)}
              </tr></thead>
              <tbody>{vis.map((x) => {
                const [t0, c0, bg0] = ACAO_RET[x.acao] || [x.acao, C.sub, C.panel2];
                const pode = (!!x.alvo && ["REGISTRAR", "LIQUIDAR", "CRITICA", "DESCONTAR"].includes(x.acao) && x.situacao !== "JA_BAIXADA") || x.situacao === "CRIAR";
                const dt = x.acao === "LIQUIDAR" ? (x.dataCredito || x.dataOcorrencia) : x.dataOcorrencia;
                return (
                  <tr key={x.k} style={{ borderBottom: `1px solid ${C.line}`, opacity: pode && !marc[x.k] ? 0.55 : 1 }}>
                    <td className="px-2 py-1.5"><input type="checkbox" disabled={!pode} checked={!!marc[x.k]} onChange={(e) => setMarc((m) => ({ ...m, [x.k]: e.target.checked }))} /></td>
                    <td className="px-2 py-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: c0, background: bg0 }}>{t0}</span>
                      <div className="mt-0.5" style={{ color: C.sub }}>{x.ocorrencia} · {x.nomeOcorrencia}{x.motivos?.length ? ` · motivo ${x.motivos.join(", ")}` : ""}</div>
                    </td>
                    <td className="px-2 py-1.5"><div className="font-semibold" style={{ color: C.navy }}>{x.numeroDoc || x.controle || "—"}</div><div style={{ color: C.sub }}>{x.nosso}</div></td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{dBR(dt)}{x.acao === "LIQUIDAR" && x.dataCredito ? <div style={{ color: C.sub }}>crédito</div> : null}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap"><b>{brl(x.acao === "LIQUIDAR" ? (x.valorPago || x.valor) : x.valor)}</b>{x.juros > 0 && <div style={{ color: C.sub }}>juros {brl(x.juros)}</div>}</td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 300 }}>
                      {x.alvo ? <><div className="font-semibold truncate" title={x.alvo.titulo}>{x.alvo.titulo}</div><div className="truncate" style={{ color: C.sub }}>{x.alvo.parceiro} · venc. {dBR(x.alvo.vencimento)} · {brl(x.alvo.valor)} · {x.alvo.status}</div></>
                        : x.criar ? <><div className="font-semibold truncate" style={{ color: C.blue }}>CRIAR · NF {x.criar.nf}{x.criar.total > 1 ? ` (${x.criar.parc}/${x.criar.total})` : ""}</div><div className="truncate" style={{ color: C.sub }}>{x.criar.parceiro} · venc. {dBR(x.vencimento)} · {brl(x.valor)}</div></>
                        : <span style={{ color: C.sub }}>—</span>}
                    </td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 240, color: x.situacao === "OK" && !x.aviso ? C.green : x.situacao === "CRIAR" ? C.blue : x.situacao === "SEM_CONTA" || x.acao === "AVISO" ? C.red : C.sub }}>
                      {x.aviso || (x.situacao === "JA_REGISTRADA" ? "Já registrada" : x.situacao === "OK" && pode ? "Pronto para aplicar" : "—")}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </>
      )}
      {erro && <div className="mt-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* ---------------- v231: remessa de cobrança CNAB 400 (Bradesco) ---------------- */
const SIT_REM = {
  OK: ["No sistema", C.green, C.greenSoft], DIVERGE: ["Diverge", C.yellow, C.yellowSoft], CRITICA: ["Crítica: não consta", C.red, C.redSoft],
  CRIAR: ["Cria a conta", C.blue, C.blueSoft],   // v1223
};
export function RemessaModal({ user, onClose, onSalvo, iniciais }) {
  const [arqs, setArqs] = useState([]);
  const [a, setA] = useState(null);
  const [filtro, setFiltro] = useState("TODOS");
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const ref = useRef(null);
  const ler = async (fs) => {
    const lista = [...(fs || [])];
    if (!lista.length) return;
    setErro(""); setSt("Lendo a remessa…");
    try {
      const arquivos = [];
      for (const f of lista) arquivos.push({ nome: f.name, conteudo: await readB64(f) });
      const r = await api("/api/fin/remessa", "POST", { usuarioId: user.id, acao: "analisar", arquivos });
      setArqs(arquivos); setA(r);
      if (r.arquivos.some((f) => f.itens.some((x) => x.situacao === "CRITICA"))) setFiltro("CRITICA");
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  useEffect(() => { if (iniciais?.length) ler(iniciais); }, []);
  const itens = a ? a.arquivos.flatMap((f) => f.itens) : [];
  const conta = (k) => itens.filter((x) => x.situacao === k).length;
  const vis = itens.filter((x) => filtro === "TODOS" || x.situacao === filtro);
  const aplicar = async () => {
    setSt("Cadastrando…"); setErro("");
    try {
      const r = await api("/api/fin/remessa", "POST", { usuarioId: user.id, acao: "aplicar", arquivos: arqs });
      onSalvo(`Remessa ${r.remessas.map((x) => x.sequencia).join(", ")} cadastrada: ${r.marcadas} boleto(s) marcados nas contas a receber${r.criadas ? ` (${r.criadas} conta(s) criada(s) a partir da NF)` : ""}${r.divergentes ? `, ${r.divergentes} com divergência` : ""}${r.criticas ? ` · ${r.criticas} CRÍTICA(S): boleto não consta no sistema (${r.remessas.flatMap((x) => x.criticas.map((c) => c.numeroDoc)).join(", ")})` : ""}.${r.erros.length ? ` Erros: ${r.erros.join("; ")}` : ""}`);
    } catch (e) { setErro(e.message); setSt(""); }
  };
  return (
    <Modal titulo="Cadastrar remessa de cobrança (Bradesco)" icone={FileCode2} onClose={onClose} largura={1180}
      rodape={a ? <>
        <span className="text-xs mr-auto" style={{ color: conta("CRITICA") ? C.red : C.sub }}>
          {itens.length} boleto(s) · {conta("OK") + conta("DIVERGE")} no sistema{conta("CRITICA") ? ` · ${conta("CRITICA")} crítica(s) — não constam no sistema` : ""}
        </span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={aplicar} disabled={!!st}>{st && <Loader2 size={14} className="animate-spin" />} Cadastrar remessa</BtnP>
      </> : null}>
      {!a && (
        <Soltar onArquivos={ler} className="text-center py-10 rounded-xl" style={{ border: `2px dashed ${C.line}` }}>
          <FileCode2 size={36} className="mx-auto mb-3" style={{ color: C.accent }} />
          <div className="text-sm mb-1" style={{ color: C.text }}>Envie o(s) arquivo(s) de <b>remessa de cobrança CNAB 400</b> do Bradesco (.REM).</div>
          <div className="text-xs mb-4" style={{ color: C.sub }}>Cada boleto da remessa é procurado no contas a receber. O que não existe no sistema vira CRÍTICA. Os que existem passam a mostrar o nº da remessa; quando o retorno confirmar a entrada, mostram "registrado", o nº do retorno e a data.</div>
          <BtnP onClick={() => ref.current?.click()} disabled={!!st}>{st ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {st || "Escolher arquivos"}</BtnP>
          <input ref={ref} type="file" multiple accept=".rem,.REM,.txt" className="hidden" onChange={(e) => { ler(e.target.files); e.target.value = ""; }} />
          <div className="text-[11px] mt-2" style={{ color: C.sub }}>ou arraste os arquivos para cá</div>
        </Soltar>
      )}
      {a && (
        <>
          <div className="text-xs mb-2 space-y-0.5" style={{ color: C.sub }}>
            {a.arquivos.map((f) => (
              <div key={f.arquivo}><b style={{ color: C.navy }}>{f.arquivo}</b> · remessa nº {f.sequencia || "—"} de {dBR(f.dataArquivo)} · {f.itens.length} boleto(s) · {moeda(f.valor)}
                {f.jaProcessado && <span className="ml-2 font-semibold" style={{ color: C.yellow }}>já cadastrada em {dBR(String(f.jaProcessado).slice(0, 10))} — reenviar é seguro</span>}</div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {[["TODOS", "Todos", itens.length], ...Object.keys(SIT_REM).filter((k) => conta(k)).map((k) => [k, SIT_REM[k][0], conta(k)])].map(([k, t, q]) => (
              <button key={k} onClick={() => setFiltro(k)} className="px-2.5 py-1 rounded-full text-xs font-semibold"
                style={filtro === k ? { background: "#E9EDF3", color: "#001E41" } : { background: (SIT_REM[k] || [])[2] || C.panel2, color: (SIT_REM[k] || [])[1] || C.text }}>{t} · {q}</button>
            ))}
          </div>
          <div className="overflow-auto rounded-lg" style={{ maxHeight: "58vh", border: `1px solid ${C.line}` }}>
            <table className="w-full text-xs">
              <thead className="sticky top-0" style={{ background: C.panel2 }}><tr style={{ color: C.sub }}>
                {["Situação", "Nº título / nosso nº", "Pagador", "Vencimento", "Valor", "Conta a receber", "Observação"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${h === "Valor" ? "text-right" : "text-left"}`}>{h}</th>)}
              </tr></thead>
              <tbody>{vis.map((x) => {
                const [t0, c0, bg0] = SIT_REM[x.situacao] || [x.situacao, C.sub, C.panel2];
                return (
                  <tr key={x.k} style={{ borderBottom: `1px solid ${C.line}`, background: x.situacao === "CRITICA" ? C.redSoft : undefined }}>
                    <td className="px-2 py-1.5"><span className="px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: c0, background: bg0 }}>{t0}</span>
                      {x.ocorrencia !== "01" && <div className="mt-0.5" style={{ color: C.sub }}>{x.ocorrencia} · {x.nomeOcorrencia}</div>}</td>
                    <td className="px-2 py-1.5"><div className="font-semibold" style={{ color: C.navy }}>{x.numeroDoc || x.controle || "—"}</div><div style={{ color: C.sub }}>{x.nosso}</div></td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 220 }}><div className="truncate" title={x.parceiro}>{x.parceiro}</div><div style={{ color: C.sub }}>{fmtDoc(x.documento)}</div></td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{dBR(x.vencimento)}</td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap font-bold">{brl(x.valor)}</td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 280 }}>
                      {x.alvo ? <><div className="font-semibold truncate" title={x.alvo.titulo}>{x.alvo.titulo}</div><div className="truncate" style={{ color: C.sub }}>{x.alvo.parceiro} · venc. {dBR(x.alvo.vencimento)} · {brl(x.alvo.valor)} · {x.alvo.status}{x.alvo.registrado ? " · registrado" : ""}</div></>
                        : x.situacao === "CRIAR" ? <span className="font-semibold" style={{ color: C.blue }}>será criada: NF {x.criar?.nf} ({x.criar?.parc}/{x.criar?.total})</span>
                        : <span className="font-semibold" style={{ color: C.red }}>não consta no sistema</span>}
                    </td>
                    <td className="px-2 py-1.5" style={{ maxWidth: 260, color: x.situacao === "CRITICA" ? C.red : x.situacao === "DIVERGE" ? C.yellow : x.situacao === "CRIAR" ? C.blue : C.green }}>{x.aviso || "Pronto: recebe o nº da remessa"}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </>
      )}
      {erro && <div className="mt-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* ---------------- ações em lote ---------------- */
// v1137 — relatório dos títulos selecionados: desenhado num canvas (prévia), copiado como imagem ou salvo em PDF (A4, paginado)
function desenharRelatorio(itens, P) {
  const W = 1240, PAD = 40, LH = 34;
  const cols = [["Vencimento", 120], ["Título", 360], [P ? "Fornecedor" : "Cliente", 300], ["Nº doc.", 130], ["Situação", 130], ["Valor", 120]];
  const H = PAD + 92 + 40 + itens.length * LH + 70 + PAD;
  const esc = H * 2 <= 30000 ? 2 : Math.max(0.5, Math.min(1, 30000 / H));   // canvas tem limite de altura
  const cv = document.createElement("canvas"); cv.width = W * esc; cv.height = H * esc;
  const g = cv.getContext("2d"); g.scale(esc, esc);
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  const fonte = (px, peso = 400) => { g.font = `${peso} ${px}px Inter, "Segoe UI", Arial, sans-serif`; };
  const corta = (txt, max) => { let t = String(txt ?? ""); if (g.measureText(t).width <= max) return t; while (t && g.measureText(t + "…").width > max) t = t.slice(0, -1); return t + "…"; };
  // cabeçalho
  g.fillStyle = "#001E41"; g.fillRect(0, 0, W, 8);
  fonte(26, 800); g.fillStyle = "#001E41"; g.fillText(`Contas a ${P ? "pagar" : "receber"} — ${itens.length} título(s)`, PAD, PAD + 30);
  fonte(14); g.fillStyle = "#667085";
  const vs = itens.map((t) => t.vencimento).filter(Boolean).sort();
  g.fillText(`Meridian · vencimentos de ${dBR(vs[0])} a ${dBR(vs[vs.length - 1])} · gerado em ${new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`, PAD, PAD + 58);
  // tabela
  let y = PAD + 92;
  g.fillStyle = "#F1F3F5"; g.fillRect(PAD, y, W - 2 * PAD, 40);
  fonte(13, 700); g.fillStyle = "#667085";
  let x = PAD + 12;
  for (const [n, w] of cols) { if (n === "Valor") { g.textAlign = "right"; g.fillText(n.toUpperCase(), x + w - 12, y + 25); g.textAlign = "left"; } else g.fillText(n.toUpperCase(), x, y + 25); x += w; }
  y += 40;
  itens.forEach((t, i) => {
    if (i % 2) { g.fillStyle = "#FAFBFC"; g.fillRect(PAD, y, W - 2 * PAD, LH); }
    const st = situacao(t);
    const cel = [dBR(t.vencimento), t.titulo, t.parceiro, t.numeroDoc || "—", st.t, moeda(t.valor).replace(" ", " ")];
    x = PAD + 12;
    cols.forEach(([n, w], k) => {
      fonte(14, k === 5 || k === 1 ? 600 : 400);
      g.fillStyle = k === 4 ? st.c : "#1F2733";
      if (k === 5) { g.textAlign = "right"; g.fillText(cel[k], x + w - 12, y + 22); g.textAlign = "left"; }
      else g.fillText(corta(cel[k], w - 16), x, y + 22);
      x += w;
    });
    g.strokeStyle = "#E4E7EC"; g.beginPath(); g.moveTo(PAD, y + LH); g.lineTo(W - PAD, y + LH); g.stroke();
    y += LH;
  });
  // total
  const total = itens.reduce((a, t) => a + (Number(t.valor) || 0), 0);
  y += 14; g.fillStyle = "#001E41"; g.fillRect(PAD, y, W - 2 * PAD, 44);
  fonte(15, 600); g.fillStyle = "#fff"; g.fillText(`TOTAL (${itens.length})`, PAD + 12, y + 28);
  fonte(18, 800); g.textAlign = "right"; g.fillText(moeda(total).replace(" ", " "), W - PAD - 16, y + 29); g.textAlign = "left";
  return { cv, W, H };
}
function RelatorioTitulos({ P, itens, onClose }) {
  const [img, setImg] = useState(null);
  const [msg, setMsg] = useState("");
  const ref = useRef(null);
  useEffect(() => { const r = desenharRelatorio(itens, P); ref.current = r; setImg(r.cv.toDataURL("image/png")); }, []);
  const nome = `contas-a-${P ? "pagar" : "receber"}-${itens.length}-titulos-${hojeISO()}`;
  const copiar = async () => {
    try {
      const blob = await new Promise((ok) => ref.current.cv.toBlob(ok, "image/png"));
      await navigator.clipboard.write([new window.ClipboardItem({ "image/png": blob })]);
      setMsg("✓ Imagem copiada — cole no WhatsApp ou e-mail.");
    } catch { const a = document.createElement("a"); a.href = img; a.download = `${nome}.png`; a.click(); setMsg("O navegador não deixou copiar: a imagem foi baixada."); }
    setTimeout(() => setMsg(""), 4000);
  };
  const pdf = async () => {
    const { jsPDF } = await import("jspdf");
    const { cv, W, H } = ref.current;
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pw = 210, ph = 297, m = 8, lw = pw - 2 * m;
    const mmPorPx = lw / W, fatiaPx = Math.floor((ph - 2 * m) / mmPorPx);
    for (let y0 = 0, pg = 0; y0 < H; y0 += fatiaPx, pg++) {
      const h = Math.min(fatiaPx, H - y0);
      const c = document.createElement("canvas"); c.width = cv.width; c.height = Math.ceil(h * (cv.width / W));
      c.getContext("2d").drawImage(cv, 0, y0 * (cv.width / W), cv.width, c.height, 0, 0, cv.width, c.height);
      if (pg) doc.addPage();
      doc.addImage(c.toDataURL("image/png"), "PNG", m, m, lw, h * mmPorPx);
    }
    doc.save(`${nome}.pdf`);
  };
  return (
    <Modal titulo={`Relatório · ${itens.length} título(s) selecionado(s)`} icone={FileText} onClose={onClose} largura={900}
      rodape={<>
        {msg && <span className="mr-auto text-xs font-semibold" style={{ color: /✓/.test(msg) ? C.green : C.sub }}>{msg}</span>}
        <button onClick={copiar} disabled={!img} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent, background: "#fff" }}><CopyIco size={15} /> Copiar imagem</button>
        <BtnP onClick={pdf} disabled={!img}><Download size={15} /> Baixar PDF</BtnP>
      </>}>
      {img ? <img src={img} alt="Relatório dos títulos" className="w-full rounded-lg" style={{ border: `1px solid ${C.line}` }} />
        : <div className="text-sm flex items-center gap-2" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> Montando…</div>}
    </Modal>
  );
}
// v1810 — boleto que já foi ao banco: excluir a conta pede a baixa, que só vale depois da remessa
const boletoNoBanco = (t) => t.tipo === "RECEBER" && !!t.nossoNumero && !!(t.remessa || t.registradoEm);
const AVISO_BOLETO = "\n\nEsta conta tem boleto no banco. O cancelamento do boleto entra em Remessas e retornos e só vale depois que você gerar a remessa e enviar ao Bradesco.";
function LoteModal({ acao, P, itens, onClose, onOk }) {
  const [dt, setDt] = useState(hojeISO());
  const [s, setS] = useState(false);
  const baixar = acao === "baixar";
  const total = itens.reduce((a, t) => a + t.valor, 0);
  const zerados = itens.filter((t) => !(t.valor > 0)).length;
  const comBoleto = itens.filter(boletoNoBanco).length;
  const viramCancel = itens.filter((t) => t.recorrenciaId || (ehSemana(t) && t.vencimento >= "2026-10-09")).length;
  return (
    <Modal titulo={baixar ? `${P ? "Baixar" : "Receber"} ${itens.length} conta(s)` : `Excluir ${itens.length} conta(s)`} icone={baixar ? CheckCircle2 : Trash2} onClose={onClose} largura={520}
      rodape={<><button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP disabled={s} onClick={async () => { setS(true); await onOk(acao, baixar ? dt : undefined); setS(false); }}>{s && <Loader2 size={14} className="animate-spin" />} Confirmar</BtnP></>}>
      <div className="text-sm mb-3" style={{ color: C.text }}>Total selecionado: <b>{moeda(total)}</b></div>
      <div className="rounded-lg mb-3 overflow-y-auto" style={{ maxHeight: 220, border: `1px solid ${C.line}` }}>
        {itens.map((t) => (
          <div key={t.id} className="flex items-center gap-2 px-3 py-1.5 text-xs" style={{ borderBottom: `1px solid ${C.line}` }}>
            <span className="tabular-nums" style={{ color: C.sub, width: 70 }}>{dBR(t.vencimento)}<MarcaR t={t} /></span>
            <span className="flex-1 truncate">{t.titulo}</span>
            <span className="font-semibold tabular-nums">{brl(t.valor)}</span>
          </div>
        ))}
      </div>
      {baixar ? (
        <>
          <Campo t={P ? "Data do pagamento" : "Data do recebimento"} dica="cada conta é baixada pelo próprio valor">
            <input type="date" value={dt} onChange={(e) => setDt(e.target.value)} className={inp} style={{ ...inpS, maxWidth: 200 }} />
          </Campo>
          {zerados > 0 && <div className="mt-2 text-xs" style={{ color: C.yellow }}>{zerados} conta(s) sem valor serão puladas.</div>}
        </>
      ) : (
        <div className="text-xs p-2.5 rounded-lg" style={{ background: C.redSoft, color: C.red }}>
          As contas vão para a Lixeira (30 dias para reativar, com os anexos).{viramCancel > 0 && ` ${viramCancel} de recorrência ou da semana viram CANCELADAS (para o sistema não recriar).`}
          {comBoleto > 0 && <div className="mt-2 font-semibold">{comBoleto} conta(s) com boleto no banco. O cancelamento entra em Remessas e retornos e só vale depois que você gerar a remessa e enviar ao Bradesco.</div>}
        </div>
      )}
    </Modal>
  );
}

/* ---------------- anexos da conta ---------------- */
function Anexos({ user, tituloId, pendentes, setPendentes }) {
  const [l, setL] = useState(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (tituloId) api(`/api/fin/titulos/${tituloId}/anexos?u=${user.id}`).then((j) => setL(j.anexos)).catch((e) => setErro(e.message)); }, [tituloId]);
  const escolher = async (files) => {
    setErro("");
    const arr = [...files].filter((f) => f.size > 0);
    const grande = arr.find((f) => f.size > 15 * 1024 * 1024);
    if (grande) { setErro(`${grande.name}: maior que 15 MB.`); return; }
    if (!tituloId) { setPendentes((x) => [...x, ...arr]); return; }   // conta nova: sobe depois de salvar
    setEnviando(true);
    try {
      for (const f of arr) {
        const a = await api(`/api/fin/titulos/${tituloId}/anexos`, "POST", { usuarioId: user.id, nome: f.name, mime: f.type, conteudo: await readB64(f) });
        setL((x) => [...(x || []), a]);
      }
    } catch (e) { setErro(e.message); }
    setEnviando(false);
  };
  const apagar = async (a) => {
    if (!(await confirmar(`Remover o anexo "${a.nome}"?`))) return;
    try { await api(`/api/fin/titulos/${tituloId}/anexos`, "DELETE", { usuarioId: user.id, anexoId: a.id }); setL((x) => x.filter((y) => y.id !== a.id)); } catch (e) { setErro(e.message); }
  };
  const url = (a, baixar) => `/api/fin/titulos/${tituloId}/anexos/${a.id}/${encodeURIComponent(a.nome)}?u=${user.id}${baixar ? "&baixar=1" : ""}`;   // v1314 — nome do arquivo na URL (Salvar/Imprimir usam o nome certo)
  return (
    <Soltar onArquivos={escolher} className="mt-4 p-3 rounded-lg" style={{ background: C.panel2 }} dica="Solte para anexar">
      <div className="flex items-center justify-between mb-2">
        <div className="text-xs font-semibold flex items-center gap-1" style={{ color: C.navy }}><Paperclip size={13} /> Anexos <span className="font-normal" style={{ color: C.sub }}>· arraste arquivos para cá</span></div>
        <button onClick={() => ref.current?.click()} disabled={enviando} className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ background: C.panel, border: `1px solid ${C.line}`, color: "#001E41" }}>
          {enviando ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Anexar arquivo
        </button>
        <input ref={ref} type="file" multiple className="hidden" onChange={(e) => { escolher(e.target.files); e.target.value = ""; }} />
      </div>
      {(l || []).map((a) => (
        <div key={a.id} className="flex items-center gap-2 text-xs py-1">
          <FileText size={13} style={{ color: C.sub }} />
          <a href={url(a)} target="_blank" rel="noreferrer" className="flex-1 truncate underline" style={{ color: C.blue }}>{a.nome}</a>
          <span style={{ color: C.sub }}>{kb(a.tamanho)}</span>
          <a href={url(a, true)} title="Baixar" style={{ color: C.sub }}><Download size={13} /></a>
          {podeImportar(user, "contasPagar", "contasReceber") && <button onClick={() => apagar(a)} title="Remover" style={{ color: C.sub }}><Trash2 size={13} /></button>}
        </div>
      ))}
      {pendentes.map((f, i) => (
        <div key={i} className="flex items-center gap-2 text-xs py-1">
          <FileText size={13} style={{ color: C.sub }} />
          <span className="flex-1 truncate">{f.name}</span>
          <span style={{ color: C.sub }}>{kb(f.size)} · sobe ao salvar</span>
          <button onClick={() => setPendentes((x) => x.filter((_, j) => j !== i))} title="Tirar" style={{ color: C.sub }}><X size={13} /></button>
        </div>
      ))}
      {tituloId && l && !l.length && !pendentes.length && <div className="text-xs" style={{ color: C.sub }}>Nenhum arquivo anexado.</div>}
      {!tituloId && !pendentes.length && <div className="text-xs" style={{ color: C.sub }}>Boleto, NF, comprovante… (até 15 MB cada)</div>}
      {erro && <div className="mt-1 text-xs" style={{ color: C.red }}>{erro}</div>}
    </Soltar>
  );
}

/* ---------------- novo / editar ---------------- */
// v1131 — despesa de pedido: a conta a pagar pergunta a qual pedido pertence e pode ser dividida entre vários.
//   Cada pedido novo recebe a parte que falta, dividida por igual entre os que não foram digitados;
//   ao digitar o valor de um pedido, os demais (automáticos) se ajustam para fechar o total da conta.
const r2c = (n) => Math.round((Number(n) || 0) * 100) / 100;
function redistribuirPedidos(l, total) {
  const auto = l.filter((x) => !x.manual);
  if (!auto.length) return l;
  const resto = r2c(total - l.filter((x) => x.manual).reduce((s, x) => s + (Number(x.valor) || 0), 0));
  const base = Math.max(0, resto);
  const cada = Math.floor((base / auto.length) * 100) / 100;
  const ultimo = r2c(base - cada * (auto.length - 1));
  let k = 0;
  return l.map((x) => (x.manual ? x : { ...x, valor: ++k === auto.length ? ultimo : cada }));
}
function PedidosDespesa({ user, total, resp, lista, onResp, onLista }) {
  const [q, setQ] = useState("");
  const [achados, setAchados] = useState([]);
  const [aberto, setAberto] = useState(false);
  const [buscando, setBuscando] = useState(false);
  useEffect(() => {
    if (resp !== "SIM" || !aberto) return;
    const h = setTimeout(() => {
      setBuscando(true);
      api(`/api/fin/titulos/pedidos?u=${user.id}&q=${encodeURIComponent(q)}`).then((j) => setAchados(j.pedidos || [])).catch(() => setAchados([])).finally(() => setBuscando(false));
    }, 250);
    return () => clearTimeout(h);
  }, [q, aberto, resp]);
  const l = lista || [];
  const add = (p) => { if (!l.some((x) => x.numero === p.numero)) onLista(redistribuirPedidos([...l, { numero: p.numero, cliente: p.cliente, valor: 0, manual: false }], total)); setQ(""); setAberto(false); };
  const tirar = (i) => onLista(redistribuirPedidos(l.filter((_, j) => j !== i), total));
  const digitar = (i, v) => onLista(redistribuirPedidos(l.map((x, j) => (j === i ? { ...x, valor: r2c(v), manual: true } : x)), total));
  const auto = (i) => onLista(redistribuirPedidos(l.map((x, j) => (j === i ? { ...x, manual: false } : x)), total));
  const soma = r2c(l.reduce((s, x) => s + (Number(x.valor) || 0), 0));
  const dif = r2c(total - soma);
  const btn = (on) => (on ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { border: `1px solid ${C.line}`, color: C.text, background: C.panel });
  return (
    <div className="mt-4 p-3 rounded-lg" style={{ background: C.panel2, border: resp ? "none" : `1px solid ${C.accent}` }}>
      <div className="text-[11px] font-semibold mb-1.5" style={{ color: resp ? C.sub : C.accent }}>Esta despesa é de algum pedido?{!resp && " · obrigatório"}</div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onResp("SIM")} className="px-2.5 py-1 rounded-md text-xs font-medium" style={btn(resp === "SIM")}>Sim, de pedido(s)</button>
        <button type="button" onClick={() => onResp("NAO")} className="px-2.5 py-1 rounded-md text-xs font-medium" style={btn(resp === "NAO")}>Não, despesa geral</button>
      </div>
      {resp === "SIM" && (
        <div className="mt-3">
          {l.map((x, i) => (
            <div key={x.numero} className="flex items-center gap-2 mb-1.5 flex-wrap">
              <div className="flex-1 min-w-[160px] text-sm" style={{ color: C.text }}>
                <b>{x.numero}</b>{x.cliente && <span className="text-xs" style={{ color: C.sub }}> · {x.cliente}</span>}
              </div>
              {total > 0 && <span className="text-[11px] tabular-nums w-12 text-right" style={{ color: C.sub }}>{((Number(x.valor) || 0) / total * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>}
              <Valor value={x.valor} onChange={(v) => digitar(i, v)} width={130} />
              {x.manual
                ? <button type="button" onClick={() => auto(i)} title="Voltar a dividir automaticamente" className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ background: C.yellowSoft, color: C.yellow }}>DIGITADO ↺</button>
                : <span className="text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ background: C.panel, color: C.sub }}>AUTO</span>}
              <button type="button" onClick={() => tirar(i)} title="Tirar o pedido" style={{ color: C.red }}><X size={15} /></button>
            </div>
          ))}
          <div className="relative">
            <div className="flex items-center gap-2 rounded px-2" style={{ ...inpS, height: 34 }}>
              <Search size={14} style={{ color: C.sub }} />
              <input value={q} onChange={(e) => { setQ(e.target.value); setAberto(true); }} onFocus={() => setAberto(true)} onBlur={() => setTimeout(() => setAberto(false), 200)}
                placeholder={l.length ? "adicionar outro pedido (número ou cliente)" : "buscar o pedido pelo número ou cliente"} className="flex-1 min-w-0 text-sm outline-none bg-transparent" />
              {buscando && <Loader2 size={13} className="animate-spin" style={{ color: C.sub }} />}
            </div>
            {aberto && (
              <div className="absolute z-30 left-0 right-0 mt-1 rounded-lg shadow-lg max-h-60 overflow-auto" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
                {achados.filter((p) => !l.some((x) => x.numero === p.numero)).map((p) => (
                  <button key={p.numero} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(p)}
                    className="w-full text-left px-3 py-1.5 text-sm flex items-center gap-2 hover:bg-gray-50" style={{ borderBottom: `1px solid ${C.line}` }}>
                    <b style={{ color: C.text }}>{p.numero}</b><span className="flex-1 truncate text-xs" style={{ color: C.sub }}>{p.cliente}</span>
                    <span className="text-[11px] tabular-nums" style={{ color: C.sub }}>{moeda(p.total)}{p.status === "FATURADO" ? " · faturado" : ""}</span>
                  </button>
                ))}
                {!buscando && !achados.filter((p) => !l.some((x) => x.numero === p.numero)).length && <div className="px-3 py-2 text-xs" style={{ color: C.sub }}>Nenhum pedido encontrado.</div>}
              </div>
            )}
          </div>
          {l.length > 0 && (
            <div className="text-xs mt-2 flex flex-wrap gap-x-3" style={{ color: C.sub }}>
              <span>Conta: <b style={{ color: C.text }}>{moeda(total)}</b></span>
              <span>Dividido: <b style={{ color: C.text }}>{moeda(soma)}</b></span>
              {Math.abs(dif) >= 0.01
                ? <b style={{ color: C.red }}>{dif > 0 ? `Faltam ${moeda(dif)}` : `Sobram ${moeda(-dif)}`} — ajuste os valores digitados</b>
                : <b style={{ color: C.green }}>✓ fecha com o valor da conta</b>}
            </div>
          )}
          {!l.length && <div className="text-[11px] mt-1.5" style={{ color: C.sub }}>Escolha um ou mais pedidos. O valor da conta é dividido entre eles e você pode digitar o de cada um.</div>}
        </div>
      )}
    </div>
  );
}
// v1485 — crítica: pagamentos dos comprovantes de boletos do Bradesco sem conta a pagar
function ComprovantesSemConta({ user, d, itens: itens0, onClose, onMudou }) {
  const [itens, setItens] = useState(itens0);
  const [sel, setSel] = useState(() => new Set());
  const [fila, setFila] = useState([]);           // selecionados esperando "criar conta"
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const chave = (x) => `${x.arquivoId}#${x.pagina}`;
  const tirar = (x) => { setItens((l) => l.filter((y) => chave(y) !== chave(x))); setSel((s) => { const n = new Set(s); n.delete(chave(x)); return n; }); onMudou && onMudou(); };
  const atual = fila[0] || null;
  const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
  const baixar = async (x, tituloId) => {
    const j = await api("/api/fin/comprovantes-banco", "POST", { usuarioId: user.id, acao: "baixar", arquivoId: x.arquivoId, pagina: x.pagina, tituloId });
    setMsg(`${j.linha || "Conta baixada."}${j.identificados ? ` · ${j.identificados} lançamento(s) do extrato identificado(s)` : ""}`);
    tirar(x);
  };
  const dispensar = async (x) => {
    const m = await perguntar(`Dispensar o pagamento de ${moeda(x.valor)} para ${x.favorecido}? Ele sai da crítica sem criar conta. Motivo:`, "");
    if (m === null || m === undefined) return;
    try { await api("/api/fin/comprovantes-banco", "POST", { usuarioId: user.id, acao: "dispensar", arquivoId: x.arquivoId, pagina: x.pagina, motivo: m }); tirar(x); } catch (e) { setMsg(e.message); }
  };
  const reconferir = async () => {
    setOcupado(true); setMsg("");
    try { const j = await api("/api/fin/comprovantes-banco", "POST", { usuarioId: user.id, acao: "reaplicar", competencias: [...new Set(itens.map((x) => x.competencia))] }); setItens(j.itens || []); setSel(new Set()); setMsg(`Reconferido${j.identificados ? ` · ${j.identificados} lançamento(s) do extrato identificado(s)` : ""}.`); onMudou && onMudou(); }
    catch (e) { setMsg(e.message); }
    setOcupado(false);
  };
  const marcados = itens.filter((x) => sel.has(chave(x)));
  const pre = (x) => { const p = x.prefill || {}; const { contaFonte, fornecedorId, dataPagamento, ...f } = p; return { ...f, titulo: f.titulo || x.favorecido, parceiro: f.parceiro || x.favorecido, valor: f.valor || x.valor, vencimento: f.vencimento || x.data, rateio: f.rateio || [{ contaId: null, pct: 100 }], previsao: false }; };
  return (
    <Modal titulo="Comprovantes de boletos sem conta a pagar" icone={AlertTriangle} onClose={onClose} largura={1080}
      rodape={<>
        <span className="mr-auto text-xs" style={{ color: C.sub }}>{msg}</span>
        <button onClick={reconferir} disabled={ocupado} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, color: C.sub }} title="Casa de novo com as contas a pagar (contas lançadas depois) e com o extrato">{ocupado ? "Conferindo…" : "Reconferir"}</button>
        <button onClick={() => setFila(marcados)} disabled={!marcados.length} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-sm" style={{ background: marcados.length ? C.accent : C.line, color: "#fff" }}>
          <Plus size={14} /> Criar conta{marcados.length > 1 ? `s (${marcados.length})` : ""}</button>
      </>}>
      <div className="text-xs mb-2" style={{ color: C.sub }}>Pagamentos do relatório de comprovantes que não acharam conta a pagar. Selecione e clique em <b>Criar conta</b>: a conta vem preenchida (valor, vencimento, beneficiário do cadastro de fornecedores e conta-caixa pelo histórico) e é baixada com o comprovante. O lançamento do extrato (PAGTO ELETRON COBRANCA) de mesmo valor e data é identificado junto.</div>
      {!itens.length ? <div className="text-sm py-6 text-center" style={{ color: C.sub }}>Nada pendente.</div> : (
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
            <th className="px-2 py-1.5 text-left"><input type="checkbox" checked={marcados.length === itens.length} onChange={(e) => setSel(e.target.checked ? new Set(itens.map(chave)) : new Set())} /></th>
            {["Pago em", "Vencimento", "Beneficiário", "Valor pago", "Conta-caixa sugerida", ""].map((h) => <th key={h} className="px-2 py-1.5 text-left font-semibold">{h}</th>)}
          </tr></thead>
          <tbody>{itens.map((x) => (
            <tr key={chave(x)} style={{ borderBottom: `1px solid ${C.line}`, background: sel.has(chave(x)) ? C.accentSoft : undefined }}>
              <td className="px-2 py-1.5"><input type="checkbox" checked={sel.has(chave(x))} onChange={(e) => setSel((s) => { const n = new Set(s); e.target.checked ? n.add(chave(x)) : n.delete(chave(x)); return n; })} /></td>
              <td className="px-2 py-1.5 whitespace-nowrap">{dBR(x.data)}</td>
              <td className="px-2 py-1.5 whitespace-nowrap">{dBR(x.vencBoleto)}</td>
              <td className="px-2 py-1.5" style={{ maxWidth: 300 }}>
                <div className="font-semibold">{x.prefill?.parceiro || x.favorecido}</div>
                <div style={{ color: C.sub }}>{x.favorecido}{x.final && x.final !== x.favorecido ? ` → ${x.final}` : ""}{x.documento ? ` · ${x.documento}` : ""}{x.prefill?.fornecedorId ? " · fornecedor cadastrado" : ""}</div>
                {x.sugestao && <div className="mt-0.5 font-semibold" style={{ color: C.yellow }}>Conta parecida em aberto: {x.sugestao.titulo} · {moeda(x.sugestao.valor)} · venc. {dBR(x.sugestao.vencimento)} ({x.sugestao.confianca})</div>}
              </td>
              <td className="px-2 py-1.5 whitespace-nowrap font-semibold" style={{ color: C.red }}>{moeda(x.valor)}{(x.juros || x.multa) ? <div className="font-normal" style={{ color: C.sub }}>título {moeda(x.principal)} + encargos</div> : null}</td>
              <td className="px-2 py-1.5" style={{ color: x.prefill?.rateio?.[0]?.contaId ? C.text : C.sub }}>{x.prefill?.contaFonte || "sem histórico — escolha na conta"}</td>
              <td className="px-2 py-1.5 whitespace-nowrap text-right">
                <a href={`/api/fin/comprovantes-banco?u=${user.id}&arquivo=${x.arquivoId}&pagina=${x.pagina}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2 py-1 rounded-md mr-1" style={{ border: `1px solid ${C.line}`, color: C.sub }} title="Ver o comprovante"><FileText size={12} /></a>
                {x.sugestao && <button onClick={async () => { try { await baixar(x, x.sugestao.id); } catch (e) { setMsg(e.message); } }} className="ce-bt px-2 py-1 rounded-md font-semibold mr-1" style={{ background: C.green, color: "#fff" }} title="Baixar a conta sugerida com este comprovante">Baixar nesta</button>}
                <button onClick={() => dispensar(x)} className="px-2 py-1 rounded-md" style={{ border: `1px solid ${C.line}`, color: C.sub }} title="Não é conta a pagar (sai da crítica)">Dispensar</button>
              </td>
            </tr>))}
          </tbody>
        </table>)}
      {atual && <TituloModal user={user} tipo="PAGAR" d={d} preenchido={pre(atual)}
        aposCriar={async (id) => { await baixar(atual, id); }}
        onClose={() => setFila([])}
        onSalvo={() => setFila((l) => l.slice(1))} key={chave(atual)} />}
    </Modal>
  );
}

function TituloModal({ user, tipo, item, d, onClose, onSalvo, recorrenteInicial = false, preenchido = null, aposCriar = null }) {
  const P = tipo === "PAGAR";
  const novo = !item;
  const [f, setF] = useState(() => item ? { ...item } : { titulo: "", parceiro: "", documento: "", numeroDoc: "", valor: 0, vencimento: hojeISO(), previsao: false, rateio: [{ contaId: null, pct: 100 }], observacao: "", formaPagamento: "", chavePix: "", recorrente: !!recorrenteInicial, previsao: !!recorrenteInicial, fim: "", periodicidade: 1, ...(preenchido || {}) });   // v1485 — conta retroativa já preenchida
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [pendentes, setPendentes] = useState([]);   // anexos escolhidos antes de a conta existir
  const s = (k, v) => setF((x) => ({ ...x, [k]: v }));
  // v1131 — pedidos da despesa (só conta a pagar comum): resp SIM/NAO + divisão
  const [pedResp, setPedResp] = useState(null);
  const [pedLista, setPedLista] = useState([]);
  const pedCarregado = useRef(novo);
  useEffect(() => {
    if (!P || novo) return;
    api(`/api/fin/titulos/pedidos?u=${user.id}&titulo=${item.id}`).then((j) => { const l = j.pedidos || []; setPedLista(l); setPedResp(l.length ? "SIM" : null); pedCarregado.current = true; }).catch(() => { pedCarregado.current = false; });
  }, []);
  const totalConta = lerNum(f.valor);
  useEffect(() => { if (pedLista.length) setPedLista((l) => redistribuirPedidos(l, totalConta)); }, [totalConta]);
  const temPedidos = P && !f.recorrente && !ehSemana(item || {});
  // "usar como regra": quando a conta-caixa muda, oferece levar a mesma conta para as demais contas do fornecedor
  const contaNova = (() => { const r = (f.rateio || []).filter((x) => x.contaId && Number(x.pct) > 0); return r.length === 1 ? r[0].contaId : null; })();
  const contaAntes = (item?.rateio || []).length === 1 ? item.rateio[0].contaId : null;
  const ofereceRegra = !!contaNova && contaNova !== contaAntes && !ehSemana(item || {}) && !!String(f.parceiro || f.titulo || "").trim();
  const [regra, setRegra] = useState({ usar: false, salvar: false, termo: "" });   // v1442 — #127: opção desmarcada (mudava todas as contas sem querer)
  const termoRegra = regra.termo || String(f.parceiro || "").toUpperCase();
  const [previa, setPrevia] = useState(null);
  useEffect(() => {
    if (!ofereceRegra || !termoRegra.trim()) { setPrevia(null); return; }
    const h = setTimeout(() => {
      api("/api/fin/titulos/regra", "POST", { usuarioId: user.id, tipo, termo: termoRegra, contaId: contaNova, exceto: item?.id, dryRun: true })
        .then(setPrevia).catch(() => setPrevia(null));
    }, 400);
    return () => clearTimeout(h);
  }, [ofereceRegra, termoRegra, contaNova]);
  const [fT] = FORMA[item?.forma] || ["Manual"];
  // natureza do lançamento: conta comum ou prestador (vai para a conta da próxima sexta)
  const [nat, setNat] = useState("");
  const [avulso, setAvulso] = useState(null);   // { tituloId, sexta }
  const [abrindo, setAbrindo] = useState(false);
  const mudou = useRef(false);
  const escolherNat = async (v) => {
    setNat(v); setErro("");
    if (!v) { setAvulso(null); return; }
    setAbrindo(true);
    try {
      const g = v === "FREELANCER" ? "FREELANCER" : "FACCAO";
      const j = await api(`/api/fin/semana?u=${user.id}&proximaSexta=1&grupo=${g}`);
      setAvulso({ tituloId: j.tituloId, sexta: j.sexta });
    } catch (e) { setErro(e.message); setNat(""); }
    setAbrindo(false);
  };
  // v860 — sugestão #80: o campo Fornecedor também lista o cadastro de fornecedores e puxa CNPJ, PIX, telefone e endereço
  const [forns, setForns] = useState([]);
  useEffect(() => { if (P) fetch("/api/fornecedores").then((r) => r.json()).then((l) => setForns(Array.isArray(l) ? l.filter((x) => x.ativo !== false) : [])).catch(() => {}); }, [P]);
  const nomeF = (x) => String(x.nome || x.nomeFantasia || x.razaoSocial || "").toUpperCase().trim();
  const semAcF = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  const fornDe = (v) => { const k = semAcF(v); return k ? forns.find((x) => [x.nome, x.nomeFantasia, x.razaoSocial].some((n) => n && semAcF(n) === k)) : null; };
  const fornSel = P ? fornDe(f.parceiro) : null;
  const endF = (x) => [[x.logradouro, x.numero].filter(Boolean).join(", "), x.complemento, x.bairro, [x.municipio, x.uf].filter(Boolean).join("-"), x.cep ? `CEP ${x.cep}` : ""].filter(Boolean).join(" · ");
  // fornecedor conhecido: preenche CNPJ e o último rateio
  const escolherParceiro = (v) => {
    s("parceiro", v.toUpperCase());
    const p = (d?.parceiros || []).find((x) => x.parceiro === v.toUpperCase());
    if (p?.documento && !f.documento) s("documento", p.documento);
    if (p?.chavePix && !String(f.chavePix || "").trim()) s("chavePix", p.chavePix);   // v698 — PIX do cadastro do fornecedor
    const fo = P ? fornDe(v) : null;   // v860
    if (fo) {
      const doc = (fo.cnpjs || [])[0]?.cnpj;
      if (doc && !f.documento && !p?.documento) s("documento", String(doc).replace(/\D/g, ""));
      if (fo.chavePix && !String(f.chavePix || "").trim() && !p?.chavePix) s("chavePix", fo.chavePix);
    }
  };
  const salvar = async () => {
    setErro("");
    let pedidos;   // v1131
    if (temPedidos) {
      if (novo && !pedResp) { setErro("Responda se esta despesa é de algum pedido (ou marque \"Não, despesa geral\")."); return; }
      if (pedResp === "SIM") {
        if (!pedLista.length) { setErro("Escolha o pedido desta despesa (ou marque \"Não, despesa geral\")."); return; }
        const soma = r2c(pedLista.reduce((a0, x) => a0 + (Number(x.valor) || 0), 0));
        if (Math.abs(soma - r2c(totalConta)) >= 0.01) { setErro(`A divisão entre os pedidos soma ${moeda(soma)}, mas a conta é de ${moeda(totalConta)}.`); return; }
        pedidos = pedLista.map((x) => ({ numero: x.numero, valor: x.valor, manual: !!x.manual }));
      } else if (pedResp === "NAO" || (!novo && pedCarregado.current && !pedResp)) pedidos = [];
      if (!novo && !pedCarregado.current) pedidos = undefined;   // não conseguiu ler a divisão gravada: não mexe
    }
    // v1411 — conta a receber com boleto: trocar a forma de pagamento cancela o boleto no banco (baixa na próxima remessa)
    if (!novo && tipo === "RECEBER" && item?.nossoNumero && String(item.formaPagamento || "BOLETO").toUpperCase() === "BOLETO" && f.formaPagamento && String(f.formaPagamento).toUpperCase() !== "BOLETO"
      && !(await confirmar(`Tem certeza que deseja alterar a forma de pagamento para ${String(f.formaPagamento).toUpperCase()}?\n\nEsta conta tem boleto (nosso nº ${item.nossoNumero}). A alteração promoverá o CANCELAMENTO DO BOLETO NO BANCO: o pedido de baixa sai na próxima remessa ao Bradesco (se o boleto ainda não foi registrado, o registro é cancelado).`, { titulo: "Alterar forma de pagamento", okTexto: "Sim, alterar e cancelar o boleto", cancelar: "Não alterar" }))) return;
    setSalvando(true);
    try {
      if (novo) {
        const r = await api("/api/fin/titulos", "POST", { usuarioId: user.id, tipo, ...f, ...(pedidos !== undefined ? { pedidos } : {}), formaPagamento: f.formaPagamento || (String(f.chavePix || "").trim() ? "PIX" : "") });
        if (r.id && pendentes.length) {
          for (const arq of pendentes) await api(`/api/fin/titulos/${r.id}/anexos`, "POST", { usuarioId: user.id, nome: arq.name, mime: arq.type, conteudo: await readB64(arq) });
        }
        if (r.id && aposCriar) await aposCriar(r.id);   // v1485 — baixa com o comprovante
      }
      else await api(`/api/fin/titulos/${item.id}`, "PATCH", { usuarioId: user.id, acao: "editar", ...(pedidos !== undefined ? { pedidos } : {}), titulo: f.titulo, parceiro: f.parceiro, documento: f.documento, numeroDoc: f.numeroDoc, valor: f.valor, vencimento: f.vencimento, previsao: f.previsao, rateio: f.rateio, observacao: f.observacao, chavePix: f.chavePix || "", formaPagamento: f.formaPagamento || (String(f.chavePix || "").trim() && !item.formaPagamento ? "PIX" : item.formaPagamento || ""), ...(f.reprogramado !== undefined ? { reprogramado: f.reprogramado || "" } : {}), ...(item?.critica && f.critica === null ? { critica: null } : {}) });
      let extra = "";
      if (ofereceRegra && (regra.usar || regra.salvar) && termoRegra.trim()) {
        const r = await api("/api/fin/titulos/regra", "POST", { usuarioId: user.id, tipo, termo: termoRegra, contaId: contaNova, exceto: item?.id, salvarRegra: regra.salvar, dryRun: !regra.usar });
        extra = `${regra.usar && r.qtd ? ` ${r.qtd} outra(s) conta(s) passaram para a mesma conta-caixa.` : ""}${regra.salvar ? " Palavra-chave salva." : ""}`;
      }
      onSalvo((novo ? (f.recorrente ? "Conta recorrente criada — previsões lançadas nos próximos meses." : "Conta lançada.") : "Conta atualizada.") + extra);
    } catch (e) { setErro(e.message); setSalvando(false); }
  };
  // v203 — excluir pagamento: a conta volta para em aberto
  const excluirPgto = async () => {
    if (!(await confirmaExcluirPgto(item, P))) return;
    setSalvando(true); setErro("");
    try {
      await api(`/api/fin/titulos/${item.id}`, "PATCH", { usuarioId: user.id, acao: "estornar" });
      onSalvo(`${P ? "Pagamento" : "Recebimento"} excluído — a conta voltou para em aberto.`);
    } catch (e) { setErro(e.message); setSalvando(false); }
  };
  // freelancer/terceirizado: as mesmas regras do lançamento semanal, na conta da próxima sexta
  if (avulso) return (
    <SemanaModal user={user} tituloId={avulso.tituloId}
      onClose={() => (mudou.current ? onSalvo("Lançamento registrado na conta da semana.") : onClose())}
      onMudou={() => { mudou.current = true; }} />
  );

  return (
    <Modal titulo={novo ? `Nova conta ${P ? "a pagar" : "a receber"}` : "Editar conta"} icone={P ? TrendingDown : TrendingUp} onClose={onClose} largura={680}
      rodape={<><button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button><BtnP onClick={salvar} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</BtnP></>}>
      {/* v828 — conferir origem: abre em outra guia o que gerou a conta (NF, pedido, OS do PCP, anexos) */}
      {!novo && <OrigemConta user={user} id={item.id} />}
      {/* v1683 — conta de pessoal no total: um lançamento interno por colaborador (somam o total) */}
      {!novo && tipo === "PAGAR" && item.status === "ABERTO" && (f.rateio || []).length > 0 && (f.rateio || []).every((r) => /^(2113|2128200|2154000|2155000)/.test(String((d.contas || []).find((c) => c.id === Number(r.contaId))?.codigo || ""))) && (
        <div className="mb-3 -mt-1"><button type="button" onClick={async () => {
          if (!(await confirmar("Lançar esta conta por colaborador?\n\nCada setor do rateio é dividido entre os colaboradores CLT ativos do setor, na proporção do salário da Matriz. Os valores são estimados: confira e ajuste cada um na conta."))) return;
          try { const r = await api("/api/fin/semana", "POST", { usuarioId: user.id, acao: "detalharPessoal", tituloId: item.id }); await alerta(`${r.colaboradores} lançamento(s) por colaborador, total ${brl(r.total)}. A conta abre agora por pessoa.`); onSalvo && onSalvo(); }
          catch (e) { alerta(e.message); }
        }} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: "#fff", color: C.accent, border: `1px solid ${C.accent}` }}>Lançar por colaborador</button></div>)}
      {/* v191 — o que não cabe na linha da lista aparece aqui */}
      {!novo && (
        <div className="mb-3 p-2.5 rounded-lg text-xs grid gap-x-4 gap-y-1" style={{ background: C.panel2, color: C.text, gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
          <div><span style={{ color: C.sub }}>Situação:</span> <b>{situacao(item).t}</b></div>
          {item.emissao && <div><span style={{ color: C.sub }}>Emissão da NF:</span> <b>{dBR(item.emissao)}</b></div>}
          {item.status === "PAGO" && <div><span style={{ color: C.sub }}>{P ? "Pago" : "Recebido"}:</span> <b>{moeda(item.valorPago ?? item.valor)}</b> em {dBR(item.dataPagamento)}
            {item.liquidacao !== "RECOMPRA" && !ehAntecipado(item) && <button type="button" onClick={excluirPgto} className="ml-2 px-2 py-0.5 rounded text-[10px] font-bold" style={{ background: C.redSoft, color: C.red }}>{P ? "EXCLUIR PAGAMENTO" : "EXCLUIR RECEBIMENTO"}</button>}</div>}
          {item.formaPagamento && <div><span style={{ color: C.sub }}>Forma:</span> {FORMAS_PGTO[item.formaPagamento] || item.formaPagamento}</div>}
          {item.chavePix && <div style={{ gridColumn: "1 / -1" }}><span style={{ color: C.sub }}>Chave PIX:</span> <span className="font-mono font-bold" style={{ color: C.text }}>{item.chavePix}</span></div>}
          {item.nossoNumero && <div><span style={{ color: C.sub }}>Nosso nº:</span> {item.nossoNumero}</div>}
          {item.cobranca && <div><span style={{ color: C.sub }}>Cobrança:</span> {item.cobranca}</div>}
          {item.remessa && <div><span style={{ color: C.sub }}>Remessa:</span> nº {item.remessa}{item.remessaEm ? ` · ${dBR(item.remessaEm)}` : ""}</div>}
          {item.registradoEm && <div><span style={{ color: C.sub }}>Título registrado:</span> <b style={{ color: C.green }}>retorno nº {item.registradoRetorno || "—"} · {dBR(item.registradoEm)}</b></div>}
          {ehAntecipado(item) && <div><span style={{ color: C.sub }}>Antecipado:</span> {dBR(item.antecipadoEm || item.dataPagamento)}{item.liquidadoEm ? ` · liquidado ${dBR(item.liquidadoEm)}` : " · aguarda o cliente"}</div>}
          {item.vencimentoOriginal && <div><span style={{ color: C.sub }}>Venc. original:</span> {dBR(item.vencimentoOriginal)}</div>}
          {(item.rateio || []).length > 1 && <div style={{ gridColumn: "1 / -1" }}><span style={{ color: C.sub }}>Rateio:</span> {item.rateio.map((r) => { const c = (d?.contas || []).find((x) => x.id === r.contaId); return `${c ? `${c.codigo} ${c.nome}` : "?"} (${brl(r.pct)}%)`; }).join(" · ")}</div>}
          <div><span style={{ color: C.sub }}>Lançada por:</span> {item.criadoPorNome || "—"} · {item.createdAt ? new Date(item.createdAt).toLocaleDateString("pt-BR") : ""}</div>
          {item.atualizadoPorNome && <div><span style={{ color: C.sub }}>Alterada por:</span> {item.atualizadoPorNome}</div>}
          {(item.notas || []).length > 0 && (
            <div style={{ gridColumn: "1 / -1" }} className="mt-1">
              {item.notas.map((x, i) => <div key={i} className="px-2 py-1 mb-0.5 rounded" style={{ background: C.yellowSoft }}><b className="text-[9px]" style={{ color: C.yellow }}>OBS</b> {x.texto} <span style={{ color: C.sub }}>· {x.por || "—"} {x.em ? new Date(x.em).toLocaleString("pt-BR") : ""}</span></div>)}
            </div>
          )}
        </div>
      )}
      {!novo && item.critica && (
        <div className="mb-3 p-2.5 rounded-lg text-xs flex items-start gap-2" style={{ background: C.redSoft, color: C.red }}>
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span className="flex-1"><b>Crítica:</b> {item.critica}</span>
          {item.criticaVista !== item.critica
            ? <button onClick={async () => { try { await api("/api/fin/titulos/lote", "POST", { usuarioId: user.id, acao: "vistarCritica", ids: [item.id] }); onSalvo("Crítica vistada — a conta continua em vermelho na lista."); } catch (e) { setErro(e.message); } }}
                title="Sai do botão Críticas, mas a linha continua em vermelho" className="ce-bt px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap" style={{ background: C.green, color: "#fff" }}>vistar</button>
            : <span className="whitespace-nowrap font-semibold" style={{ color: C.green }}>✓ vistada</span>}
          <label className="flex items-center gap-1 whitespace-nowrap font-semibold cursor-pointer"><input type="checkbox" checked={f.critica === null} onChange={(e) => s("critica", e.target.checked ? null : item.critica)} /> conferida</label>
        </div>
      )}
      <datalist id="parceiros-lst">{(() => { const vis = new Set((d?.parceiros || []).map((p) => p.parceiro)); return [...(d?.parceiros || []).map((p) => <option key={p.parceiro} value={p.parceiro} />),
        ...(P ? forns.map(nomeF).filter((n) => n && !vis.has(n) && (vis.add(n), true)).map((n) => <option key={`f-${n}`} value={n}>cadastro de fornecedores</option>) : [])]; })()}</datalist>
      {novo && P && (
        <div className="mb-4 p-3 rounded-lg" style={{ background: C.panel2 }}>
          <Campo t="Natureza do lançamento" dica="freelancer e terceirizado vão para a conta da próxima sexta">
            <div className="flex flex-wrap gap-2">
              {[["", "Conta comum"], ["FREELANCER", "Freelancer"], ["TERCEIRIZADO", "Terceirizado"]].map(([k, n]) => (
                <button key={k || "COMUM"} onClick={() => escolherNat(k)} disabled={abrindo}
                  className="px-2.5 py-1 rounded-md text-xs font-medium"
                  style={nat === k ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { border: `1px solid ${C.line}`, color: C.text, background: C.panel }}>
                  {n}
                </button>
              ))}
              {abrindo && <span className="self-center text-xs flex items-center gap-1" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin" /> abrindo a semana…</span>}
            </div>
          </Campo>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><Campo t="Título"><input value={f.titulo} onChange={(e) => s("titulo", e.target.value.toUpperCase())} className={inp} style={inpS} placeholder="EX.: ALUGUEL GALPÃO" autoFocus /></Campo></div>
        <Campo t={P ? "Fornecedor" : "Cliente"}><input list="parceiros-lst" value={f.parceiro} onChange={(e) => escolherParceiro(e.target.value)} className={inp} style={inpS} placeholder={P ? "digite para buscar no cadastro" : ""} />
          {fornSel && <div className="text-[11px] mt-1 leading-snug" style={{ color: C.sub }}>
            {[fornSel.contato, fornSel.telefone || fornSel.telefones, fornSel.email].filter(Boolean).join(" · ")}{endF(fornSel) ? <div>{endF(fornSel)}</div> : null}</div>}
        </Campo>
        <Campo t="CNPJ / CPF"><input value={fmtDoc(f.documento)} onChange={(e) => s("documento", e.target.value.replace(/\D/g, ""))} className={inp} style={inpS} /></Campo>
        <Campo t="Valor"><Valor value={f.valor} onChange={(v) => s("valor", v)} width="100%" /></Campo>
        {novo ? (
          <Campo t="Vencimento"><input type="date" value={f.vencimento} onChange={(e) => s("vencimento", e.target.value)} className={inp} style={inpS} /></Campo>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Campo t={item.vencimentoOriginal ? "Vencimento original" : "Vencimento"}>
              <input type="date" value={item.vencimentoOriginal || f.vencimento} disabled={!!item.vencimentoOriginal} onChange={(e) => s("vencimento", e.target.value)} className={inp} style={{ ...inpS, opacity: item.vencimentoOriginal ? 0.6 : 1 }} />
            </Campo>
            <Campo t="Reprogramado">   {/* v826 — sem a explicação, alinhado ao vencimento */}
              <input type="date" value={f.reprogramado ?? (item.vencimentoOriginal ? item.vencimento : "")} onChange={(e) => s("reprogramado", e.target.value)} className={inp}
                style={{ ...inpS, borderColor: (f.reprogramado ?? (item.vencimentoOriginal ? item.vencimento : "")) ? C.roxo : C.line }} />
            </Campo>
          </div>
        )}
        <Campo t="Nº do documento" dica="NF, boleto, parcela"><input value={f.numeroDoc || ""} onChange={(e) => s("numeroDoc", e.target.value.toUpperCase())} className={inp} style={inpS} /></Campo>
        <div className="flex items-end pb-1.5"><Chave on={!!f.previsao} set={(v) => s("previsao", v)} t="Previsão (valor estimado)" cor={C.roxo} /></div>
        <div className="col-span-2"><Campo t="Rateio" dica="conta-caixa onde a conta entra na DRE"><Rateio contas={d?.contas || []} valor={f.valor} value={f.rateio} onChange={(v) => s("rateio", v)} /></Campo></div>
        <div className="col-span-2"><Campo t="Forma de pagamento" dica="ajuda a casar com o extrato">
          <select value={f.formaPagamento || ""} onChange={(e) => s("formaPagamento", e.target.value)} className="w-full rounded-lg px-2 py-1.5 text-sm" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }}>
            <option value="">—</option>
            {Object.entries(FORMAS_PGTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        {P && <Campo t="Chave PIX" dica="chave (CNPJ, e-mail, telefone, aleatória) fica no cadastro do fornecedor · copia e cola vale só nesta conta">
          <input value={f.chavePix || ""} onChange={(e) => s("chavePix", e.target.value)} className={inp + " font-mono"} style={inpS} placeholder="chave PIX do fornecedor" />
        </Campo>}
        <Campo t="Observação"><textarea rows={3} value={f.observacao || ""} onChange={(e) => s("observacao", e.target.value)} className={inp} style={inpS} /></Campo></div>
      </div>
      {novo ? (
        <div className="mt-4 p-3 rounded-lg" style={{ background: f.recorrente ? C.roxoSoft : C.panel2 }}>
          <Chave on={!!f.recorrente} set={(v) => setF((x) => ({ ...x, recorrente: v, previsao: v ? true : x.previsao }))} t="Conta recorrente" cor={C.roxo} />
          {f.recorrente && (
            <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
              <Campo t="Repete a cada"><select value={f.periodicidade || 1} onChange={(e) => s("periodicidade", Number(e.target.value))} className={inp} style={inpS}>
                {Object.entries(PERIODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></Campo>
              <Campo t="Até (opcional)" dica="vazio = sem fim"><input type="month" value={f.fim} onChange={(e) => s("fim", e.target.value)} className={inp} style={inpS} /></Campo>
              <div style={{ color: C.sub }} className="self-end pb-1">Vence dia <b>{Number(f.vencimento.slice(8, 10))}</b> · previsões até 12 meses à frente. Fica na guia <b>Recorrentes</b>{P ? " (não entra na Matriz de custos)" : ""}.</div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 text-[11px] p-2.5 rounded-lg" style={{ background: C.panel2, color: C.sub }}>
          Origem: <b>{ehImportacao(item) ? `IMPORTAÇÃO ${new Date(item.createdAt).toLocaleDateString("pt-BR")} · ${fT}` : fT}</b> · lançado por {item.criadoPorNome || "—"} em {new Date(item.createdAt).toLocaleString("pt-BR")}
          {item.atualizadoPorNome && <> · última alteração: {item.atualizadoPorNome} em {new Date(item.updatedAt).toLocaleString("pt-BR")}</>}
          {Array.isArray(item.reprogramacoes) && item.reprogramacoes.length > 0 && (
            <div className="mt-1.5">
              <b style={{ color: C.roxo }}>Reprogramações:</b>
              {item.reprogramacoes.map((h, i) => (
                <div key={i}>{h.desfeito ? "desfeita — voltou" : ""} {dBR(h.de)} → {dBR(h.para)} · {h.por || "—"} em {new Date(h.em).toLocaleString("pt-BR")}</div>
              ))}
            </div>
          )}
          {item.recorrenciaId && <div className="mt-1">Conta recorrente: alterar aqui muda só {nomeMes(item.competencia)}. Para mudar os próximos meses, altere na guia <b>Recorrentes</b>{item.recMatriz ? <> (ou na <b>Matriz de custos</b>, que vale sobre a recorrente)</> : null}.</div>}
        </div>
      )}
      {temPedidos && <PedidosDespesa user={user} total={totalConta} resp={pedResp} lista={pedLista} onResp={(v) => { setPedResp(v); if (v === "NAO") setPedLista([]); }} onLista={setPedLista} />}
      {ofereceRegra && (
        <div className="mt-4 p-3 rounded-lg" style={{ border: `1px dashed ${C.accent}88`, background: C.accentSoft }}>
          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
            <input type="checkbox" checked={regra.usar} onChange={(e) => setRegra((x) => ({ ...x, usar: e.target.checked }))} />
            <Wand2 size={14} style={{ color: C.accent }} /> Usar como regra para as demais contas em aberto
          </label>
          <div className="flex items-center gap-2 mt-2">
            <span className="text-xs shrink-0" style={{ color: C.sub }}>Contas que contêm</span>
            <input value={termoRegra} onChange={(e) => setRegra((x) => ({ ...x, termo: e.target.value.toUpperCase() }))}
              className="flex-1 px-2 py-1.5 rounded-lg text-xs uppercase font-mono" style={inpS} placeholder="NOME DO FORNECEDOR" />
          </div>
          <div className="text-[11px] mt-1" style={{ color: C.sub }}>
            Procura no fornecedor e no título; várias palavras: separe com ponto e vírgula. Recorrências e contas da semana ficam fora.
            {previa && <> {" "}<b style={{ color: C.navy }}>{previa.qtd} conta(s)</b> mudariam ({moeda(previa.valor)}){previa.semConta ? `, ${previa.semConta} delas sem conta-caixa` : ""}.</>}
          </div>
          <label className="flex items-center gap-2 text-xs mt-2 cursor-pointer" style={{ color: C.text }}>
            <input type="checkbox" checked={regra.salvar} onChange={(e) => setRegra((x) => ({ ...x, salvar: e.target.checked }))} />
            Salvar também como palavra-chave (identificação do extrato e próximas importações)
          </label>
        </div>
      )}
      <Anexos user={user} tituloId={novo ? null : item.id} pendentes={pendentes} setPendentes={setPendentes} />
      {erro && <div className="mt-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

function BaixaModal({ t, P, onClose, onOk }) {
  const [dt, setDt] = useState(hojeISO());
  const [v, setV] = useState(t.valor);
  const [s, setS] = useState(false);
  // v829 — conta a pagar da NORT: quem pagou? Meridian → empréstimo à NORT · NORT → só baixa
  const ehNort = P && /^NORT - /.test(String(t.titulo || ""));
  const [pagoPor, setPagoPor] = useState("");
  return (
    <Modal titulo={antPendente(t) ? "Cliente pagou o título antecipado" : P ? "Registrar pagamento" : "Registrar recebimento"} icone={CheckCircle2} onClose={onClose} largura={420}
      rodape={<><button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button><BtnP disabled={s || (ehNort && !pagoPor)} onClick={async () => { setS(true); await onOk(dt, v, ehNort ? pagoPor : undefined); }}>Confirmar</BtnP></>}>
      <div className="text-sm font-semibold mb-1" style={{ color: C.navy }}>{t.titulo}</div>
      <div className="text-xs mb-4" style={{ color: C.sub }}>{t.parceiro} · vence {dBR(t.vencimento)} · {moeda(t.valor)}</div>
      {antPendente(t) ? (
        <>
          <div className="text-xs mb-3 px-3 py-2 rounded-lg" style={{ background: C.yellowSoft, color: C.yellow }}>Título antecipado — o valor já entrou pela antecipação. Esta baixa só confirma que o cliente pagou quem antecipou{t.recompraId ? " — a recompra continua no contas a pagar até o banco cobrar" : ""}.</div>
          <Campo t="Data do pagamento do cliente"><input type="date" value={dt} onChange={(e) => setDt(e.target.value)} className={inp} style={inpS} /></Campo>
        </>
      ) : (
      <div className="grid grid-cols-2 gap-3">
        <Campo t={P ? "Data do pagamento" : "Data do recebimento"}><input type="date" value={dt} onChange={(e) => setDt(e.target.value)} className={inp} style={inpS} /></Campo>
        <Campo t="Valor" dica="com juros/desconto"><Valor value={v} onChange={setV} width="100%" /></Campo>
      </div>
      )}
      {ehNort && <div className="mt-4">
        <div className="text-[11px] font-semibold mb-1.5" style={{ color: C.sub }}>Pago por</div>
        <div className="grid grid-cols-2 gap-2">
          {[["MERIDIAN", "Meridian", "vira empréstimo à NORT na guia NORT"], ["NORT", "NORT", "só baixa a conta, sem impacto na guia NORT"]].map(([k, n, d]) => (
            <button key={k} type="button" onClick={() => setPagoPor(k)} className="rounded-lg p-2.5 text-left" style={pagoPor === k ? { background: "#E9EDF3", color: "#001E41", border: "1px solid #C5CDD8" } : { background: "#fff", color: C.text, border: `1px solid ${C.line}` }}>
              <div className="text-sm font-bold">{n}</div><div className="text-[11px]" style={{ opacity: 0.8 }}>{d}</div></button>
          ))}
        </div>
      </div>}
    </Modal>
  );
}


/* ---------------- conta da semana: freelancers e terceirizados ---------------- */
const GRUPO_ROT_FIXO = { FREELANCER: "Freelancer", FACCAO: "Facção", CORTE: "Corte", BORDADO: "Bordado", SILK: "Silk", SUBLIMACAO: "Sublimação", DTF: "DTF", OUTRO: "Outro serviço", PESSOAL: "Pessoal (por colaborador)", FERIAS: "Férias", FOLHA: "Folha", ADIANTAMENTO: "Adiantamento" };   // v1683
/* v197 — custo extra do freelancer na conta da semana: mostra a justificativa ou pede para justificar (positivo ou negativo) */
function JustificarExtra({ it, user, onSalvo }) {
  const [txt, setTxt] = useState("");
  const [s, setS] = useState(false);
  const [erro, setErro] = useState("");
  const extra = Number(it.custoExtra) || 0;
  if (it.justificativa) return <div>custo extra {moeda(extra)} · <span style={{ color: C.text }}>{it.justificativa}</span></div>;
  return (
    <div className="mt-0.5">
      <div className="font-semibold" style={{ color: C.red }}>custo extra {moeda(extra)} · sem justificativa</div>
      <div className="flex items-center gap-1 mt-0.5">
        <input value={txt} onChange={(e) => setTxt(e.target.value.toUpperCase())} placeholder="Justifique o custo extra" className="flex-1 rounded px-2 py-1 text-xs outline-none" style={{ border: `1px solid ${C.red}66`, minWidth: 160 }} />
        <button disabled={s || !txt.trim()} onClick={async () => {
          setS(true); setErro("");
          try { onSalvo(await api("/api/fin/semana", "POST", { usuarioId: user.id, acao: "justificar", id: it.id, justificativa: txt })); }
          catch (e) { setErro(e.message); } finally { setS(false); }
        }} className="ce-bt px-2 py-1 rounded text-[11px] font-semibold disabled:opacity-50" style={{ background: C.accent, color: "#fff" }}>Salvar</button>
      </div>
      {erro && <div style={{ color: C.red }}>{erro}</div>}
    </div>
  );
}
const rotGrupo = (d, g) => (d?.nomesGrupo || {})[g] || GRUPO_ROT_FIXO[g] || g;
// o cadastro do prestador usa a lista completa: setores (freelancer) ou facção + serviços (terceirizado)
const catCadastro = (d) => d.tipo === "FREELANCER"
  ? (d.catalogos.FREELANCER || [])
  : (d.grupos || []).flatMap((g) => (d.catalogos[g] || []).map((c) => ({
      ...c, grupo: g, n: g === "FACCAO" ? `Facção · ${c.n}` : `Serviço · ${c.n}`,
    })));

// v271 — baixa de UMA conta interna da semana: inteira ou parcial. Parcial: informe quanto pretende pagar e o sistema
// sugere o máximo de pedidos inteiros (facção/serviço) ou dias inteiros (freelancer) que cabem no valor — dá para ajustar a seleção.
function BaixaItemSemana({ user, tituloId, it, onClose, onFeito }) {
  const [data, setData] = useState(hojeISO());
  const [modo, setModo] = useState("INTEIRA");
  const [valor, setValor] = useState("");
  const [sug, setSug] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [dias, setDias] = useState("");
  const [obsTxt, setObsTxt] = useState("");
  const [erro, setErro] = useState("");
  const [st, setSt] = useState(false);
  const free = it.grupo === "FREELANCER";
  const sugerir = async () => {
    setErro("");
    try {
      const r = await api("/api/fin/semana", "POST", { usuarioId: user.id, acao: "sugerir", id: it.id, valor });
      setSug(r);
      if (r.tipo === "PEDIDOS") setSel(new Set(r.pedidos.filter((p) => p.sugerido).map((p) => p.pedido)));
      else setDias(String(r.dias));
    } catch (e) { setErro(e.message); }
  };
  const totalSel = sug?.tipo === "PEDIDOS" ? sug.pedidos.filter((p) => sel.has(p.pedido)).reduce((t, p) => t + p.total, 0) : (Number(dias) || 0) * (sug?.diaria || (Number(it.diaria) || 0) + (Number(it.transporte) || 0));
  const confirmar = async () => {
    setSt(true); setErro("");
    try {
      const corpo = { usuarioId: user.id, acao: "baixar", id: it.id, tituloId, data, observacao: obsTxt };
      if (modo === "PARCIAL") {
        if (free) corpo.dias = Number(dias) || 0; else corpo.pedidos = [...sel];
        if ((free && !(corpo.dias > 0)) || (!free && !corpo.pedidos.length)) throw new Error(free ? "Informe os dias a pagar." : "Escolha os pedidos a pagar.");
      }
      onFeito(await api("/api/fin/semana", "POST", corpo));
    } catch (e) { setErro(e.message); setSt(false); }
  };
  const inpS = { border: `1px solid ${C.line}` };
  return (
    <Modal titulo={`Baixar · ${it.nome}`} icone={CheckCircle2} onClose={onClose} largura={620}
      rodape={<><button onClick={onClose} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Cancelar</button>
        <BtnP onClick={confirmar} disabled={st}>{st ? "Baixando…" : modo === "INTEIRA" ? `Baixar ${moeda(it.valor)}` : `Baixar ${moeda(totalSel)}`}</BtnP></>}>
      {erro && <div className="p-2 mb-3 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      <div className="flex flex-wrap gap-3 mb-3 items-end">
        <label className="text-xs" style={{ color: C.sub }}>Data do pagamento
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm" style={inpS} /></label>
        <div className="flex gap-1 p-1 rounded-lg" style={{ background: C.panel2 }}>
          {[["INTEIRA", `Inteira · ${moeda(it.valor)}`], ["PARCIAL", "Parcial"]].map(([k, t]) => (
            <button key={k} onClick={() => setModo(k)} className="px-3 py-1.5 rounded-md text-xs font-semibold" style={{ background: modo === k ? C.panel : "transparent", color: modo === k ? C.accent : C.sub }}>{t}</button>
          ))}
        </div>
      </div>
      {modo === "PARCIAL" && (
        <div className="rounded-lg p-3 mb-3" style={{ border: `1px solid ${C.line}` }}>
          <div className="flex gap-2 items-end mb-2">
            <label className="text-xs flex-1" style={{ color: C.sub }}>Quanto pretende pagar agora
              <input value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" className="block w-full rounded-lg px-2 py-1.5 text-sm" style={inpS} /></label>
            <BtnP onClick={sugerir}>Sugerir</BtnP>
          </div>
          {sug && <div className="text-xs mb-2" style={{ color: C.sub }}>
            Sugestão: {sug.tipo === "PEDIDOS" ? `${sug.pedidos.filter((p) => p.sugerido).length} pedido(s) inteiro(s)` : `${sug.dias} dia(s)`} = <b style={{ color: C.text }}>{moeda(sug.valor)}</b>{sug.sobra > 0 ? ` · sobra ${moeda(sug.sobra)} do valor informado` : ""}. Ajuste se quiser.
          </div>}
          {sug?.tipo === "PEDIDOS" && (
            <div className="max-h-56 overflow-auto rounded" style={{ border: `1px solid ${C.line}` }}>
              {sug.pedidos.map((p) => (
                <label key={p.pedido} className="flex items-center gap-2 px-2 py-1 text-xs cursor-pointer" style={{ borderBottom: `1px solid ${C.line}`, background: sel.has(p.pedido) ? C.greenSoft : undefined }}>
                  <input type="checkbox" checked={sel.has(p.pedido)} onChange={() => setSel((x) => { const n = new Set(x); n.has(p.pedido) ? n.delete(p.pedido) : n.add(p.pedido); return n; })} />
                  <span className="flex-1">pedido {p.pedido}{p.linhas > 1 ? ` · ${p.linhas} linhas` : ""}</span>
                  <b className="tabular-nums">{moeda(p.total)}</b>
                </label>
              ))}
            </div>
          )}
          {free && sug && (
            <label className="text-xs" style={{ color: C.sub }}>Dias a pagar (de {sug.diasTotal})
              <input value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, ""))} className="block rounded-lg px-2 py-1.5 text-sm w-24" style={inpS} /></label>
          )}
          {sug && <div className="text-xs mt-2">Selecionado: <b>{moeda(totalSel)}</b> · fica em aberto: <b>{moeda((it.valor || 0) - totalSel)}</b></div>}
        </div>
      )}
      <label className="text-xs block" style={{ color: C.sub }}>OBS (opcional)
        <input value={obsTxt} onChange={(e) => setObsTxt(e.target.value)} className="block w-full rounded-lg px-2 py-1.5 text-sm" style={inpS} /></label>
      <div className="text-[11px] mt-2" style={{ color: C.sub }}>Na parcial, a parte paga vira um lançamento próprio (pago) e o saldo continua aberto nesta semana. Quando todos os lançamentos da semana estiverem pagos, a conta da semana fica paga.</div>
    </Modal>
  );
}

function SemanaModal({ user, tituloId, onClose, onMudou, selItens = null, marcarItem = null, somaSelecao = 0, nSelecao = 0 }) {   // v1571 — selItens: contas de dentro selecionadas (somam com as de fora)
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [edit, setEdit] = useState(null);   // { item? , grupo }
  const [baixa, setBaixa] = useState(null); // v271 — item em baixa
  const obs = async (it) => {
    const t = (await perguntar(`OBS de ${it.nome}:`, it.observacao || ""));
    if (t == null) return;
    try { setD(await api("/api/fin/semana", "POST", { usuarioId: user.id, acao: "obs", id: it.id, observacao: t })); } catch (e) { setErro(e.message); }
  };
  const desfazer = async (it) => {
    if (!(await confirmar(`Desfazer a baixa de ${it.nome} (${moeda(it.valor)})?`))) return;
    try { setD(await api("/api/fin/semana", "POST", { usuarioId: user.id, acao: "desfazer", id: it.id, tituloId })); onMudou && onMudou(); } catch (e) { setErro(e.message); }
  };
  const carregar = () => api(`/api/fin/semana?u=${user.id}&titulo=${tituloId}`).then((j) => { setD(j); setErro(""); }).catch((e) => setErro(e.message));
  // v1762 — voltou para esta aba (mudou um PIX no cadastro em outra): busca de novo
  useEffect(() => { const f = () => { if (document.visibilityState === "visible") carregar(); }; document.addEventListener("visibilitychange", f); window.addEventListener("focus", f); return () => { document.removeEventListener("visibilitychange", f); window.removeEventListener("focus", f); }; }, [tituloId]);
  useEffect(() => { carregar(); }, [tituloId]);

  // previsão do PCP: "desconsiderar" (adiantou por conta manual e a OS segue aberta) — sai e não volta na próxima atualização
  const ehPrevisao = (it) => /^PREVIS[AÃ]O PCP/.test(String(it.descricao || ""));
  const desconsiderar = async (it) => {
    const m = await perguntar(`Desconsiderar a previsão de ${it.nome} (${moeda(it.valor)})? Ela sai e não volta mais, mesmo com a OS aberta no PCP. Motivo:`, "ADIANTEI PELA CONTA MANUAL");
    if (m == null) return;
    try { await api("/api/fin/faccoes", "POST", { usuarioId: user.id, acao: "ignorarPrevisao", itemId: it.id, motivo: m }); await carregar(); onMudou && onMudou(); }
    catch (e) { setErro(e.message); }
  };
  const apagar = async (it) => {
    if (ehPrevisao(it)) return;   // previsão do PCP: desconsidera-se na OS, no PCP (apagar aqui faria ela voltar na próxima atualização)
    if (!(await confirmar(`Apagar o lançamento de ${it.nome}?`))) return;
    try { setD(await api("/api/fin/semana", "DELETE", { usuarioId: user.id, id: it.id, tituloId })); onMudou && onMudou(); }
    catch (e) { setErro(e.message); }
  };

  // v1170 — sugestão #110: apagar todos os lançamentos da semana de uma vez (ex.: planilha importada faltando informação)
  const [limpando, setLimpando] = useState(false);
  const limparTodos = async () => {
    const l = (d?.itens || []).filter((it) => !ehPrevisao(it));
    if (!l.length) return;
    if (!(await confirmar(`Apagar TODOS os ${l.length} lançamento(s) desta semana (${moeda(l.reduce((s, it) => s + Number(it.valor || 0), 0))})?${l.length < d.itens.length ? " As previsões do PCP ficam." : ""}`, { titulo: "Limpar todos" }))) return;
    setLimpando(true); setErro("");
    let ult = null; const falhas = [];
    for (const it of l) { try { ult = await api("/api/fin/semana", "DELETE", { usuarioId: user.id, id: it.id, tituloId }); } catch (e) { falhas.push(`${it.nome}: ${e.message}`); } }
    setLimpando(false);
    if (ult) setD(ult); else await carregar();
    onMudou && onMudou();
    if (falhas.length) setErro(`Não apagados: ${falhas.join(" · ")}`);
  };
  if (!d && !erro) return <Modal titulo="Conta da semana" icone={CalendarClock} onClose={onClose} largura={980}><div style={{ color: C.sub }}>Carregando…</div></Modal>;
  if (erro && !d) return <Modal titulo="Conta da semana" icone={CalendarClock} onClose={onClose} largura={980}><div className="p-3 rounded" style={{ background: C.redSoft, color: C.red }}>{erro}</div></Modal>;

  const sexta = dBR(String(d.titulo.vencimento).slice(0, 10));
  return (
    <Modal titulo={`${d.titulo.nome} · ${d.tipo ? "sexta" : "vence"} ${sexta}`} icone={CalendarClock} onClose={onClose} largura={1040}
      rodape={<>
        <span className="mr-auto font-bold" style={{ color: C.navy }}>
          {d.pago > 0 ? <>Em aberto {moeda(d.saldo)} <span className="font-normal text-xs" style={{ color: C.sub }}>· pago {moeda(d.pago)} de {moeda(d.total)}</span></> : <>Total da semana {moeda(d.total)}</>}
        </span>
        <BtnP onClick={onClose}>Fechar</BtnP>
      </>}>
      {erro && <div className="p-2 mb-3 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}

      <div className="flex flex-wrap items-center gap-2 mb-3">
        {d.grupos.map((g) => (
          <button key={g} onClick={() => setEdit({ grupo: g })} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold"
            style={{ border: `1px solid ${C.accent}`, color: C.accent, background: C.panel }}>
            <Plus size={14} /> {rotGrupo(d, g)}
          </button>
        ))}
        {d.tipo === "FREELANCER" && <ExcelFreelancers user={user} tituloId={tituloId} onFeito={(j) => { setD(j); onMudou && onMudou(); }} onErro={setErro} />}
        {d.itens.some((it) => !ehPrevisao(it)) && <button onClick={limparTodos} disabled={limpando} className="ce-bt ce-bt-p ce-bt-r flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.red}`, color: C.red, background: C.panel }} title="Apaga todos os lançamentos desta semana">
          {limpando ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Limpar todos</button>}
        <div className="flex-1" />
        {d.grupos.map((g) => d.porGrupo[g] ? (
          <span key={g} className="px-2 py-1 rounded text-xs font-semibold" style={{ background: C.panel2, color: C.sub }}>
            {rotGrupo(d, g)} {moeda(d.porGrupo[g])}
          </span>
        ) : null)}
      </div>

      {!d.itens.length && <div className="text-sm text-center py-8" style={{ color: C.sub }}>
        Nada lançado nesta semana ainda. Use os botões acima.
      </div>}

      {marcarItem && nSelecao > 0 && <div className="mb-2 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2" style={{ background: C.navy, color: "#fff" }}>
        <CheckSquare size={14} style={{ color: C.accent }} /> {nSelecao} selecionada(s) no contas a pagar · {moeda(somaSelecao)}<span className="font-normal" style={{ opacity: 0.8 }}>(soma as contas marcadas aqui com as marcadas na lista)</span></div>}   {/* v1571 */}
      {!!d.itens.length && (
        <div className="rounded-xl overflow-auto" style={{ border: `1px solid ${C.line}` }}>
          <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 900 }}>
            <thead><tr style={{ background: C.panel2, color: C.sub }}>
              {marcarItem && <th className="pl-2 py-2" style={{ width: 24 }} title="Selecionar para somar com as contas marcadas na lista">{(() => { const ab = d.itens.filter((x) => !x.pago); const todos = ab.length > 0 && ab.every((x) => selItens?.has(x.id)); return <input type="checkbox" checked={todos} onChange={() => ab.forEach((x) => marcarItem(x, tituloId, !todos))} />; })()}</th>}
              <th className="px-2 py-2 text-left font-semibold">Prestador</th>
              <th className="px-2 py-2 text-left font-semibold">Setor / peça</th>
              <th className="px-2 py-2 text-left font-semibold">Detalhe</th>
              <th className="px-2 py-2 text-right font-semibold">Valor</th>
              <th className="px-2 py-2"></th>
            </tr></thead>
            <tbody>
              {d.itens.map((it) => (
                <tr key={it.id} style={{ borderTop: `1px solid ${C.line}`, verticalAlign: "top", background: selItens?.has(it.id) ? C.accentSoft : undefined }}>
                  {marcarItem && <td className="pl-2 py-2">{!it.pago && <input type="checkbox" checked={!!selItens?.has(it.id)} onChange={(e) => marcarItem(it, tituloId, e.target.checked)} />}</td>}
                  <td className="px-2 py-2" style={{ width: 210, minWidth: 210 }}>
                    <div className="font-semibold">{it.nome}</div>
                    {it.pago && <div className="mt-0.5"><span className="inline-block px-1.5 rounded text-[10px] font-bold whitespace-nowrap" style={{ background: C.greenSoft, color: C.green }}>PAGO {dBR(String(it.dataPagamento).slice(0, 10))}</span></div>}   {/* v1183 — PAGO e data numa linha só */}
                    <div style={{ color: C.sub }}>{it.grupoNome || rotGrupo(d, it.grupo)} · PIX {pixValido(it.chavePix) || it.pago ? <b style={{ color: C.text }}>{it.chavePix}</b> : <b style={{ color: C.red }}>{!it.chavePix || it.chavePix === "-" ? "falta no cadastro" : `${it.chavePix} (chave inválida)`}</b>}</div>
                    {/* v1179 — no celular o valor fica junto do botão de copiar o PIX (a coluna Valor fica fora da tela) */}
                    <div className="md:hidden mt-1 text-sm font-bold tabular-nums" style={{ color: C.text }}>Valor: {moeda(it.valor)}</div>
                    {!it.pago && pixValido(it.chavePix) && <div className="mt-1"><BotaoPix chave={it.chavePix} grande /></div>}   {/* v930 */}
                  </td>
                  <td className="px-2 py-2">{it.setorNome}</td>
                  <td className="px-2 py-2" style={{ color: C.sub }}>
                    {it.grupo === "FREELANCER"
                      ? <>
                          <div>{it.dias} dia(s) × {moeda((it.diaria || 0) + (it.transporte || 0))}{it.transporte ? ` (diária ${moeda(it.diaria)} + transporte ${moeda(it.transporte)})` : ""}</div>
                          {!!it.custoExtra && <JustificarExtra it={it} user={user} onSalvo={(j) => setD(j)} />}
                        </>
                      : (it.linhas || []).map((l, i) => (
                          <div key={i}>{l.qtd} {l.item || "pç"}{l.tipo ? ` (${((d.catalogos.FACCAO || []).find((c) => c.k === l.tipo) || {}).n || l.tipo})` : ""} × {moeda(l.unitario)} · pedido {l.pedido} = <b style={{ color: C.text }}>{moeda(l.total)}</b></div>
                        ))}
                    {it.descricao && <div>{it.descricao}</div>}
                    {it.vencimentoNegociado && (
                      <div>recebido {dBR(String(it.dataRecebimento).slice(0, 10))} · {it.prazoDias} dia(s) · vence {dBR(String(it.vencimentoNegociado).slice(0, 10))}</div>
                    )}
                    {it.excepcional && <div style={{ color: C.red }}>pagamento excepcional · {it.justificativa || "sem justificativa"}</div>}
                    {it.observacao && <div>{it.observacao}</div>}
                    {/* v1437 — Multipag: comprovante e retorno do banco da pessoa */}
                    {it.pgtoBanco?.via === "MULTIPAG" && (() => {
                      const rt = it.pgtoBanco.retorno;
                      const [bg, fg, tx] = !rt ? [C.accentSoft, C.accent, "MULTIPAG · AGUARDANDO RETORNO"]
                        : rt.situacao === "PAGO" ? [C.greenSoft, C.green, `RETORNO OK ${dBR(rt.dataReal)}`] : rt.situacao === "AGENDADO" ? [C.blueSoft, C.blue, "RETORNO: AGENDADO"] : [C.redSoft, C.red, "RETORNO: REJEITADO"];
                      return <div className="mt-1"><span className="inline-block px-1.5 rounded text-[10px] font-bold" style={{ background: bg, color: fg }} title={rt ? `${rt.descricao || ""}${rt.autenticacao ? ` · aut. ${rt.autenticacao}` : ""}` : `incluído no Multipag · conta-salário ${it.pgtoBanco.agencia}/${it.pgtoBanco.conta}`}>{tx}</span>
                        {rt && rt.situacao !== "PAGO" && <span className="ml-1" style={{ color: C.red }}>{rt.descricao}</span>}</div>;
                    })()}
                    {(it.anexos || []).map((a) => <div key={a.id}><a href={`/api/fin/titulos/${tituloId}/anexos?u=${user.id}&anexo=${a.id}`} target="_blank" rel="noreferrer" className="underline" style={{ color: C.blue }}>{a.nome}</a></div>)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">{moeda(it.valor)}</td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {it.pago
                      ? <button onClick={() => desfazer(it)} title="Desfazer a baixa" className="mr-2" style={{ color: C.sub }}><Undo2 size={13} /></button>
                      : <>
                          <button onClick={() => setBaixa(it)} title="Baixar (inteira ou parcial)" className="mr-2" style={{ color: C.green }}><CheckCircle2 size={14} /></button>
                          <button onClick={() => setEdit({ item: it, grupo: it.grupo })} title="Editar" className="mr-2" style={{ color: C.sub }}><Pencil size={13} /></button>
                        </>}
                    <button onClick={() => obs(it)} title="OBS" className="mr-2" style={{ color: it.observacao ? C.accent : C.sub }}><FileText size={13} /></button>
                    {!it.pago && !ehPrevisao(it) && <button onClick={() => apagar(it)} title="Apagar" style={{ color: C.sub }}><Trash2 size={13} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {baixa && <BaixaItemSemana user={user} tituloId={tituloId} it={baixa} onClose={() => setBaixa(null)}
        onFeito={(j) => { setBaixa(null); setD(j); onMudou && onMudou(); }} />}
      {edit && (
        <ItemSemanaModal user={user} tituloId={tituloId} grupo={edit.grupo} item={edit.item}
          tipoPrestador={d.tipo === "FREELANCER" ? "FREELANCER" : "TERCEIRIZADO"}
          rotulo={rotGrupo(d, edit.grupo)} descreve={edit.grupo === d.grupoDescreve}
          catalogo={d.catalogos[edit.grupo] || []} catalogoCadastro={catCadastro(d)} prestadores={d.prestadores}
          onClose={() => setEdit(null)}
          onSalvo={(j) => { setEdit(null); setD(j); onMudou && onMudou(); }} />
      )}
    </Modal>
  );
}

// v208 — freelancers da semana pela planilha modelo: baixar o modelo (com o cadastro) e importar preenchido
function ExcelFreelancers({ user, tituloId, onFeito, onErro }) {
  const [st, setSt] = useState("");
  const ref = useRef(null);
  const baixar = async () => {
    setSt("modelo");
    try {
      const r = await fetch(`/api/fin/semana?u=${user.id}&modelo=1`);
      if (!r.ok) throw new Error("Não consegui gerar o modelo.");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a"); a.href = url; a.download = "modelo-freelancers-semana.xlsx"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { onErro(e.message); }
    setSt("");
  };
  const importar = async (file) => {
    if (!file) return;
    setSt("importar");
    try {
      const conteudo = await readB64(file);
      const sim = await api("/api/fin/semana", "POST", { usuarioId: user.id, acao: "importar", simular: true, tituloId, conteudo });
      const linhas = sim.linhas || [];
      if (!linhas.length) throw new Error("Nenhuma linha com DIAS preenchido na planilha.");
      const txt = linhas.map((x) => `${x.ok ? "✓" : "✗"} ${x.nome} · ${x.dias} dia(s)${x.ok ? ` · R$ ${Number(x.valor).toFixed(2).replace(".", ",")}${x.novo ? " · NOVO CADASTRO" : ""}` : ` · ${x.erro}`}`).join("\n");
      if (!(await confirmar(`Lançar ${sim.lancadas} freelancer(s) nesta semana (R$ ${Number(sim.total).toFixed(2).replace(".", ",")})?${sim.erros ? ` ${sim.erros} linha(s) com erro ficam de fora.` : ""}\n\n${txt}`))) { setSt(""); return; }
      const j = await api("/api/fin/semana", "POST", { usuarioId: user.id, acao: "importar", tituloId, conteudo });
      onFeito(j);
      if (j.erros) onErro(`Importados ${j.lancadas}. Com erro: ${j.linhas.filter((x) => !x.ok).map((x) => `linha ${x.linha} ${x.nome}: ${x.erro}`).join(" · ")}`);
    } catch (e) { onErro(e.message); }
    setSt("");
  };
  return (
    <>
      <button onClick={baixar} disabled={!!st} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.green}`, color: C.green, background: C.panel }}
        title="Planilha com os freelancers cadastrados (diária e transporte do cadastro): preencha os DIAS e importe">
        {st === "modelo" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Modelo Excel
      </button>
      <button onClick={() => ref.current?.click()} disabled={!!st} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.green }}>
        {st === "importar" ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Importar Excel
      </button>
      <input ref={ref} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => { importar(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
}

// as colunas da tabela de pedidos: o cabeçalho e a linha usam exatamente as mesmas larguras
const COL = {
  pedido: { width: 150, flex: "0 0 150px" },
  item: { flex: "1 1 0", width: "auto", minWidth: 0 },
  tipo: { width: 170, flex: "0 0 170px" },
  qtd: { width: 80, flex: "0 0 80px" },
  unit: { width: 120, flex: "0 0 120px" },
  total: { width: 110, flex: "0 0 110px" },
  x: { width: 20, flex: "0 0 20px" },
};

/* uma linha da semana: freelancer (diária × dias) ou facção/serviço (pedidos) */
function ItemSemanaModal({ user, tituloId, grupo, rotulo, descreve, item, tipoPrestador, catalogo, catalogoCadastro, prestadores, onClose, onSalvo }) {
  const free = grupo === "FREELANCER";
  const [f, setF] = useState(() => ({
    prestadorId: item?.prestadorId || null,
    nome: item?.nome || "",
    chavePix: item?.chavePix || "",
    setor: item?.setor || "",
    diaria: item?.diaria ?? 0,
    dias: item?.dias ?? 1,
    transporte: item?.transporte ?? 0,
    custoExtra: item?.custoExtra ?? 0,
    justificativa: item?.justificativa || "",
    descricao: item?.descricao || "",
    dataRecebimento: item?.dataRecebimento ? String(item.dataRecebimento).slice(0, 10) : "",
    prazoDias: item?.prazoDias ?? "",
    excepcional: !!item?.excepcional,
    dataPagamento: "",
    linhas: item?.linhas?.length ? item.linhas.map((l) => ({ ...l, tipo: l.tipo || (grupo === "FACCAO" ? item.setor : undefined) })) : [{ pedido: "", item: "", qtd: 0, unitario: 0, tipo: "" }],
    observacao: item?.observacao || "",
    // v822 — #73: outro serviço nasce sem pedido; editando, fica sem pedido se nenhuma linha tem pedido
    semPedido: descreve ? !(item?.linhas || []).some((l) => String(l.pedido || "").trim()) : false,
  }));
  const porLinha = grupo === "FACCAO";   // v208: facção — tipo de peça em cada linha (pedido), não no prestador
  const [prog, setProg] = useState(null);     // { sexta, vencimento, aviso }
  const [ciente, setCiente] = useState(!!item);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [novoPrestador, setNovoPrestador] = useState(null);   // nome digitado que não existe
  const [lista, setLista] = useState(prestadores);
  const semPixCadastro = !!f.prestadorId && !String(((lista || []).find((p) => p.id === f.prestadorId) || {}).chavePix || "").trim();
  const s = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  // v175 — freelancer: a diária e a passagem vêm do cadastro (turno escolhido; o primeiro por padrão)
  const [turnos, setTurnos] = useState([]);
  const aplicarTurno = (d) => d && setF((x) => ({ ...x, diaria: Number(d.diaria) || 0, transporte: Number(d.passagem) || 0 }));
  const escolher = (p) => {
    // v1435 — editando, a mesma pessoa mantém o PIX do lançamento; trocar de pessoa traz o PIX dela, mas só salva com a confirmação abaixo
    setF((x) => ({ ...x, prestadorId: p.id, nome: p.nome, chavePix: p.chavePix || x.chavePix, setor: x.setor || primeiroSetor(p, grupo, catalogo) }));
    const ds = free && Array.isArray(p.diarias) ? p.diarias : [];
    setTurnos(ds);
    if (ds.length && !item) aplicarTurno(ds[0]);
  };

  const altL = (i, k, v) => setF((x) => ({ ...x, linhas: x.linhas.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const total = free
    ? ((Number(f.diaria) || 0) + (Number(f.transporte) || 0)) * (Number(f.dias) || 0) + (Number(f.custoExtra) || 0)
    : f.linhas.reduce((s2, l) => s2 + (Number(l.qtd) || 0) * (Number(l.unitario) || 0), 0);

  // serviço: recebimento + prazo → a sexta em que o sistema programa o pagamento
  useEffect(() => {
    if (free || !f.dataRecebimento || f.prazoDias === "") { setProg(null); return; }
    let vivo = true;
    fetch(`/api/fin/semana?u=${user.id}&recebimento=${f.dataRecebimento}&prazo=${Number(f.prazoDias) || 0}`)
      .then((r) => r.json()).then((j) => { if (vivo && j.sexta) { setProg(j); setCiente(false); } })
      .catch(() => {});
    return () => { vivo = false; };
  }, [f.dataRecebimento, f.prazoDias, free]);

  // v1435 — troca de PIX num lançamento existente precisa de confirmação explícita
  // v1762 — a chave do cadastro da pessoa entra sem pedir confirmação; outra chave confirma e passa a valer também no cadastro
  const pixCad = ((lista || []).find((p) => p.id === f.prestadorId) || {}).chavePix || "";
  const pixMudou = !!String(f.chavePix || "").trim() && !(pixValido(pixCad) && mesmoPix(pixCad, f.chavePix)) && (item ? !mesmoPix(item.chavePix, f.chavePix) : pixValido(pixCad));
  const [pixOk, setPixOk] = useState(false);
  useEffect(() => { setPixOk(false); }, [f.chavePix]);
  const salvar = async () => {
    setSalvando(true); setErro("");
    try {
      const j = await api("/api/fin/semana", "POST", { usuarioId: user.id, tituloId, id: item?.id, item: { ...f, grupo, ...(pixMudou && pixOk ? { confirmaPix: String(f.chavePix || "").trim() } : {}) } });
      onSalvo(j);
    } catch (e) { setErro(e.message); setSalvando(false); }
  };

  return (
    <Modal titulo={`${item ? "Editar" : "Lançar"} ${String(rotulo || grupo).toLowerCase()}`} icone={Plus} onClose={onClose} largura={820}
      rodape={<>
        <span className="mr-auto font-bold" style={{ color: C.navy }}>
          Total {moeda(total)}
          {prog && !ciente && <span className="ml-2 font-normal text-xs" style={{ color: C.yellow }}>confirme a data do pagamento acima</span>}
        </span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={salvar} disabled={salvando || (!!prog && !ciente) || (pixMudou && !pixOk)}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</BtnP>
      </>}>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
        <Campo t="Prestador" dica="escolha ou cadastre">
          <PrestadorPicker lista={lista} valor={f.nome} onEscolher={escolher}
            onNovo={(nome) => setNovoPrestador(nome)} />
        </Campo>
        <Campo t="Chave PIX" dica={semPixCadastro ? "sem PIX no cadastro: esta chave vai para o cadastro" : undefined}><input value={f.chavePix} onChange={(e) => s("chavePix")(e.target.value)} className={inp} style={{ ...inpS, borderColor: f.chavePix ? C.line : C.yellow }} /></Campo>
        {!porLinha && <Campo t={free ? "Setor" : "Tipo de peça / serviço"}>
          <select value={f.setor} onChange={(e) => s("setor")(e.target.value)} className={inp} style={{ ...inpS, borderColor: f.setor ? C.line : C.yellow }}>
            <option value="">—</option>
            {catalogo.map((c) => <option key={c.k} value={c.k}>{c.n}</option>)}
          </select>
        </Campo>}
        {free && turnos.length > 1 && <Campo t="Turno" dica="do cadastro"><select onChange={(e) => aplicarTurno(turnos[Number(e.target.value)])} className={inp} style={inpS}>
          {turnos.map((d, i) => <option key={i} value={i}>{d.turno} · {moeda(Number(d.diaria))}{d.passagem ? ` + ${moeda(Number(d.passagem))}` : ""}</option>)}
        </select></Campo>}
        {free && <Campo t="Valor da diária"><Valor value={f.diaria} onChange={s("diaria")} width="100%" /></Campo>}
        {free && <Campo t="Transporte por dia" dica="entra no valor do dia"><Valor value={f.transporte} onChange={s("transporte")} width="100%" /></Campo>}
        {free && <Campo t="Dias trabalhados"><input value={f.dias} onChange={(e) => s("dias")(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={`${inp} text-right`} style={inpS} /></Campo>}
        {free && <Campo t="Custo extra" dica="exige justificativa"><Valor value={f.custoExtra} onChange={s("custoExtra")} width="100%" /></Campo>}
      </div>
      {free && (
        <div className="mt-2 text-xs" style={{ color: C.sub }}>
          {f.dias || 0} dia(s) × {moeda((Number(f.diaria) || 0) + (Number(f.transporte) || 0))}
          {Number(f.transporte) > 0 ? ` (diária ${moeda(f.diaria)} + transporte ${moeda(f.transporte)})` : ""}
          {Number(f.custoExtra) ? ` ${Number(f.custoExtra) > 0 ? "+" : "−"} extra ${moeda(Math.abs(Number(f.custoExtra)))}` : ""}
        </div>
      )}
      {free && Number(f.custoExtra) !== 0 && !!Number(f.custoExtra) && (
        <div className="mt-3"><Campo t="Justificativa do custo extra" dica="obrigatória">
          <input value={f.justificativa} onChange={(e) => s("justificativa")(e.target.value.toUpperCase())} className={inp}
            style={{ ...inpS, borderColor: f.justificativa ? C.line : C.yellow }} placeholder="POR QUE HOUVE ESSE EXTRA?" />
        </Campo></div>
      )}
      {descreve && (
        <div className="mt-3"><Campo t="Descreva o serviço" dica="obrigatório">
          <input value={f.descricao} onChange={(e) => s("descricao")(e.target.value.toUpperCase())} className={inp}
            style={{ ...inpS, borderColor: f.descricao ? C.line : C.yellow }} placeholder="O QUE FOI FEITO" />
        </Campo></div>
      )}

      {/* v822 — #73: outro serviço (manutenção etc.) não precisa de pedido; "Atribuir a pedido" abre as linhas por pedido */}
      {descreve && (
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: C.text }}>
            <input type="checkbox" checked={!f.semPedido} onChange={(e) => setF((x) => ({ ...x, semPedido: !e.target.checked, linhas: e.target.checked ? (x.linhas.some((l) => String(l.pedido || "").trim()) ? x.linhas : [{ pedido: "", item: "", qtd: 0, unitario: 0 }]) : x.linhas }))} />
            Atribuir a pedido <span className="text-xs" style={{ color: C.sub }}>· o serviço foi feito para um pedido específico</span>
          </label>
          {f.semPedido && <Campo t="Valor do serviço"><Valor value={f.linhas[0]?.unitario || 0} onChange={(v) => setF((x) => ({ ...x, linhas: [{ pedido: "", item: x.descricao || "", qtd: 1, unitario: v }] }))} width="180px" /></Campo>}
        </div>
      )}
      {!free && !(descreve && f.semPedido) && (
        <div className="mt-4">
          <div className="text-[11px] font-semibold mb-1" style={{ color: C.sub }}>Pedidos · dá para lançar vários</div>
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase mb-1" style={{ color: C.sub }}>
            <span style={COL.pedido}>Nº do pedido</span>
            <span style={COL.item}>Item</span>
            {porLinha && <span style={COL.tipo}>Tipo de peça</span>}
            <span style={{ ...COL.qtd, textAlign: "right", paddingRight: 8 }}>Qtd</span>
            <span style={{ ...COL.unit, textAlign: "right", paddingRight: 8 }}>Unitário</span>
            <span style={{ ...COL.total, textAlign: "right" }}>Total</span>
            <span style={COL.x} />
          </div>
          {f.linhas.map((l, i) => (
            <div key={i} className="flex items-center gap-2 mb-1.5">
              <input value={l.pedido} onChange={(e) => altL(i, "pedido", e.target.value.toUpperCase())} placeholder="PEDIDO" className={inp} style={{ ...inpS, ...COL.pedido }} />
              <input value={l.item || ""} onChange={(e) => altL(i, "item", e.target.value.toUpperCase())} placeholder="camiseta, polo…" className={inp} style={{ ...inpS, ...COL.item }} />
              {porLinha && <select value={l.tipo || ""} onChange={(e) => altL(i, "tipo", e.target.value)} className={inp} style={{ ...inpS, ...COL.tipo, borderColor: l.tipo ? C.line : C.yellow }}>
                <option value="">—</option>
                {catalogo.map((c) => <option key={c.k} value={c.k}>{c.n}</option>)}
              </select>}
              <input value={l.qtd} onChange={(e) => altL(i, "qtd", e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={`${inp} text-right`} style={{ ...inpS, ...COL.qtd }} />
              <div style={COL.unit}><Valor value={l.unitario} onChange={(v) => altL(i, "unitario", v)} width="100%" /></div>
              <span className="text-xs font-semibold tabular-nums" style={{ ...COL.total, textAlign: "right" }}>
                {moeda((Number(l.qtd) || 0) * (Number(l.unitario) || 0))}
              </span>
              <button type="button" onClick={() => setF((x) => ({ ...x, linhas: x.linhas.filter((_, j) => j !== i) }))}
                style={{ color: C.sub, ...COL.x }}><X size={14} /></button>
            </div>
          ))}
          <button type="button" onClick={() => setF((x) => ({ ...x, linhas: [...x.linhas, { pedido: "", item: "", qtd: 0, unitario: 0, tipo: x.linhas[x.linhas.length - 1]?.tipo || "" }] }))}
            className="flex items-center gap-1 text-xs font-semibold" style={{ color: "#001E41" }}><Plus size={13} /> Outro pedido</button>
        </div>
      )}

      {!free && (
        <div className="mt-4">
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
            <Campo t="Serviço recebido em"><input type="date" value={f.dataRecebimento} onChange={(e) => s("dataRecebimento")(e.target.value)} className={inp} style={{ ...inpS, borderColor: f.dataRecebimento ? C.line : C.yellow }} /></Campo>
            <Campo t="Prazo negociado" dica="dias corridos"><input value={f.prazoDias} onChange={(e) => s("prazoDias")(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className={`${inp} text-right`} style={{ ...inpS, borderColor: f.prazoDias !== "" ? C.line : C.yellow }} /></Campo>
          </div>

          {prog && (
            <div className="mt-3 rounded-lg p-3" style={{ background: f.excepcional ? C.redSoft : C.yellowSoft, border: `1px solid ${(f.excepcional ? C.red : C.yellow)}55` }}>
              <div className="text-sm" style={{ color: C.text }}>{prog.aviso}</div>
              <div className="flex flex-wrap gap-2 mt-2">
                <button type="button" onClick={() => { setCiente(true); setF((x) => ({ ...x, excepcional: false, dataPagamento: "" })); }}
                  className="px-3 py-1.5 rounded-lg text-sm font-semibold"
                  style={{ background: ciente && !f.excepcional ? "#E9EDF3" : C.panel, color: C.navy, border: `1px solid ${ciente && !f.excepcional ? "#C5CDD8" : C.line}` }}>
                  Sim, pagar em {dBR(prog.sexta)}
                </button>
                <button type="button" onClick={() => { setCiente(true); setF((x) => ({ ...x, excepcional: true, dataPagamento: x.dataPagamento || prog.vencimento })); }}
                  className="px-3 py-1.5 rounded-lg text-sm font-semibold"
                  style={{ background: f.excepcional ? "#E9EDF3" : C.panel, color: C.red, border: `1px solid ${f.excepcional ? "#C5CDD8" : C.line}` }}>
                  Pagamento excepcional
                </button>
              </div>
              {f.excepcional && (
                <div className="grid gap-3 mt-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
                  <Campo t="Data do pagamento" dica="livre"><input type="date" value={f.dataPagamento} onChange={(e) => s("dataPagamento")(e.target.value)} className={inp} style={{ ...inpS, borderColor: f.dataPagamento ? C.line : C.yellow }} /></Campo>
                  <Campo t="Justificativa" dica="obrigatória"><input value={f.justificativa} onChange={(e) => s("justificativa")(e.target.value.toUpperCase())} className={inp} style={{ ...inpS, borderColor: f.justificativa ? C.line : C.yellow }} /></Campo>
                  <div className="text-[11px] self-end pb-2" style={{ color: C.red }}>O financeiro é avisado na caixa de entrada.</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="mt-3"><Campo t="Observação"><input value={f.observacao} onChange={(e) => s("observacao")(e.target.value.toUpperCase())} className={inp} style={inpS} /></Campo></div>
      {pixMudou && (
        <label className="mt-3 p-2 rounded text-sm flex items-start gap-2 cursor-pointer" style={{ background: C.yellowSoft || "#FEF3C7", color: C.text, border: `1px solid ${C.yellow}` }}>
          <input type="checkbox" checked={pixOk} onChange={(e) => setPixOk(e.target.checked)} className="mt-0.5" />
          <span>A chave PIX vai mudar de <b className="font-mono">{(item ? item.chavePix : pixCad) || "(vazia)"}</b> para <b className="font-mono">{f.chavePix || "(vazia)"}</b>. Confirmo a troca: ela passa a valer no cadastro e nos outros lançamentos em aberto desta pessoa.</span>
        </label>
      )}
      {erro && <div className="mt-3 p-2 rounded text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}

      {novoPrestador !== null && (
        <PrestadorModal user={user} tipo={tipoPrestador} nomeSugerido={novoPrestador}
          catalogo={catalogoCadastro}
          onClose={() => setNovoPrestador(null)}
          onSalvo={(j) => {
            setLista(j.prestadores);
            const p = j.prestador;
            setF((x) => ({ ...x, prestadorId: p.id, nome: p.nome, chavePix: p.chavePix || x.chavePix, setor: x.setor || primeiroSetor(p, grupo, catalogo) }));
            setNovoPrestador(null);
          }} />
      )}
    </Modal>
  );
}

// o setor do prestador que serve para este grupo (freelancer: "COSTURA" · terceirizado: "FACCAO:POLO")
function primeiroSetor(p, grupo, catalogo) {
  for (const s of p.servicos || []) {
    const k = grupo === "FREELANCER" ? s : (String(s).startsWith(`${grupo}:`) ? String(s).slice(grupo.length + 1) : null);
    if (k && catalogo.some((c) => c.k === k)) return k;
  }
  return "";
}

// campo de prestador: lista os cadastrados e abre o cadastro quando o nome é novo
function PrestadorPicker({ lista, valor, onEscolher, onNovo }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const caixa = useRef(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (caixa.current && !caixa.current.contains(e.target)) { setAberto(false); setBusca(""); } };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);
  const filtradas = useMemo(() => {
    const b = semAcC(busca).trim();
    return (lista || []).filter((p) => !b || semAcC(p.nome).includes(b));
  }, [lista, busca]);
  return (
    <div ref={caixa} className="relative">
      <input value={aberto ? busca : valor} onFocus={() => { setAberto(true); setBusca(""); }} onClick={() => setAberto(true)}
        onChange={(e) => { setBusca(e.target.value.toUpperCase()); setAberto(true); }}
        placeholder="Clique e escolha, ou digite um nome novo" className={inp} style={{ ...inpS, borderColor: valor ? C.line : C.yellow }} />
      {aberto && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-lg overflow-auto"
          style={{ background: C.panel, border: `1px solid ${C.line}`, maxHeight: 240, boxShadow: "0 8px 24px rgba(0,0,0,.12)" }}>
          {filtradas.map((p) => (
            <button key={p.id} type="button" onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onEscolher(p); setAberto(false); setBusca(""); }}
              className="w-full text-left px-3 py-1.5 text-sm">
              <div className="font-semibold">{p.nome}</div>
              <div className="text-[11px]" style={{ color: C.sub }}><b style={{ color: C.text }}>{p.chavePix}</b>{p.capacidade ? ` · ${p.capacidade} pç/semana` : ""}</div>
            </button>
          ))}
          <button type="button" onMouseDown={(e) => e.preventDefault()}
            onClick={() => { onNovo(busca.trim()); setAberto(false); setBusca(""); }}
            className="w-full text-left px-3 py-2 text-sm font-semibold flex items-center gap-1.5"
            style={{ color: "#001E41", borderTop: `1px solid ${C.line}` }}>
            <Plus size={13} /> Cadastrar {busca.trim() ? `"${busca.trim()}"` : "um novo"}
          </button>
        </div>
      )}
    </div>
  );
}
const semAcC = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/* ---------------- conferir valores das recorrências ---------------- */
// v211 — conferência do mês: mostra o valor da recorrência; o que mudar aqui é ajuste só desta conta
// (regra: Matriz ⇄ Recorrentes se falam; contas a pagar não volta para elas).
function ConferirModal({ user, itens, recorrencias = [], contasPorId, onClose }) {
  const recPorId = useMemo(() => Object.fromEntries(recorrencias.map((r) => [r.id, r])), [recorrencias]);
  const [l, setL] = useState(itens.map((t) => {
    const rec = recPorId[t.recorrenciaId] || null;
    // a recorrência manda — menos nos impostos sobre vendas, que vêm calculados no mês (v870: ICMS 2% do faturamento, federal 9,1% da receita)
    const base = rec && !/^IMPOSTO\|/.test(rec.chaveOrigem || "") ? lerNum(rec.valor) : lerNum(t.valor);
    return { ...t, rec, base, novo: base, soEsteMes: false, feito: false };
  }));
  const [erro, setErro] = useState("");

  const confirmar = async (t) => {
    try {
      const mudou = Math.abs(t.novo - t.base) > 0.009;
      await api(`/api/fin/titulos/${t.id}`, "PATCH", {
        usuarioId: user.id, acao: "confirmar", valor: t.novo,
        aplicarFuturos: false,   // v211 — contas a pagar não mexe na Matriz nem nas Recorrentes
      });
      setL((x) => x.map((y) => (y.id === t.id ? { ...y, feito: true } : y)));
    } catch (e) { setErro(e.message); }
  };

  const pend = l.filter((t) => !t.feito);
  const desatualizados = l.filter((t) => !t.feito && t.rec && Math.abs(lerNum(t.valor) - t.base) > 0.009).length;

  return (
    <Modal titulo="Conferir valores do mês" icone={CalendarClock} onClose={onClose} largura={960}
      rodape={<>
        <span className="mr-auto text-xs" style={{ color: C.sub }}>{pend.length} para conferir</span>
        {pend.length > 0 && <BtnS onClick={async () => { for (const t of pend) await confirmar(t); }}>Confirmar todos ({pend.length})</BtnS>}
        <BtnP onClick={onClose}>Fechar</BtnP>
      </>}>
      <div className="text-xs mb-3" style={{ color: C.sub }}>
        O valor que aparece aqui é o da guia <b>Recorrentes</b> (espelho da Matriz). Confirme se continua igual
        ou digite o valor deste mês: a mudança vale <b>só para esta conta</b>. Para mudar os próximos meses,
        altere na Matriz de custos ou na guia Recorrentes.
      </div>
      {desatualizados > 0 && (
        <div className="p-2 mb-3 rounded text-xs flex items-start gap-1.5" style={{ background: C.yellowSoft, color: C.yellow }}>
          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
          {desatualizados} conta(s) estavam lançadas no contas a pagar com valor diferente do que está em Recorrentes.
          Confirmando, o contas a pagar passa a valer o da recorrência.
        </div>
      )}
      {erro && <div className="p-2 mb-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      <table className="w-full text-xs">
        <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
          {["Vencimento", "Conta", "Em Recorrentes", "Valor do mês", "", ""].map((h, i) => <th key={i} className="text-left px-2 py-1.5 font-semibold">{h}</th>)}
        </tr></thead>
        <tbody>{l.map((t) => {
          const lancado = lerNum(t.valor);
          const difLancado = t.rec && Math.abs(lancado - t.base) > 0.009;
          const mudou = Math.abs(t.novo - t.base) > 0.009;
          return (
            <tr key={t.id} style={{ borderBottom: `1px solid ${C.line}`, opacity: t.feito ? 0.5 : 1 }}>
              <td className="px-2 py-2 whitespace-nowrap">{dBR(t.vencimento)}<MarcaR t={t} /></td>
              <td className="px-2 py-2">
                <div className="font-semibold" style={{ color: C.navy }}>{t.titulo}</div>
                <div style={{ color: C.sub }}>{t.parceiro} · {(t.rateio || []).map((r) => contasPorId[r.contaId]?.nome).join(", ")}</div>
                {t.rec && <div style={{ color: C.sub }}>{t.rec.diaUtil ? `${t.rec.diaVencimento}º dia útil${sabTxt({ ...t.rec, titulo: t.rec.titulo || t.titulo })}` : `dia ${t.rec.diaVencimento}`}{(t.rec.periodicidade || 1) > 1 ? ` · ${rotPeriodo(t.rec.periodicidade)}` : ""}{t.rec.formaPagamento ? ` · ${FORMAS_PGTO[t.rec.formaPagamento] || t.rec.formaPagamento}` : ""}</div>}
              </td>
              <td className="px-2 py-2 whitespace-nowrap">
                {!t.rec ? <span style={{ color: C.sub }}>conta avulsa</span> : <b>{moeda(t.base)}</b>}
                {difLancado && <div style={{ color: C.yellow }}>lançado: {moeda(lancado)}</div>}
              </td>
              <td className="px-2 py-2">{t.feito ? <b>{moeda(t.novo)}</b> : <Valor value={t.novo} onChange={(v) => setL((x) => x.map((y) => (y.id === t.id ? { ...y, novo: v } : y)))} />}</td>
              <td className="px-2 py-2">{!t.feito && mudou && t.rec && <span className="whitespace-nowrap" style={{ color: C.sub }}>só esta conta</span>}</td>
              <td className="px-2 py-2 text-right">{t.feito ? <span style={{ color: C.green }} className="font-semibold">✓ conferido</span>
                : <button onClick={() => confirmar(t)} className="ce-bt px-3 py-1 rounded-lg font-semibold text-white whitespace-nowrap" style={{ background: C.accent }}>
                    {mudou ? "Salvar nesta conta" : "Confirmar"}
                  </button>}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </Modal>
  );
}

function OrigemConta({ user, id }) {
  const [ops, setOps] = useState(null);
  const [st, setSt] = useState(false);
  const abrir = async () => {
    setSt(true);
    const w = window.open("about:blank", "_blank");   // abre já no clique (o navegador bloqueia janela aberta depois de esperar)
    try {
      const j = await api(`/api/fin/titulos/${id}?u=${user.id}&origem=1`);
      const l = j.opcoes || [];
      const comUrl = l.filter((o) => o.url);
      if (comUrl.length === 1 && l.length === 1 && w) w.location.href = comUrl[0].url;
      else { if (w) w.close(); setOps(l); }
    } catch (e) { if (w) w.close(); setOps([{ rotulo: e.message, url: null }]); }
    setSt(false);
  };
  return (
    <div className="mb-3 -mt-1">
      <button type="button" onClick={abrir} disabled={st} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: "#fff", color: C.navy, border: `1px solid ${C.navy}` }}>
        {st ? <Loader2 size={13} className="animate-spin" /> : <ExternalLink size={13} />} Conferir origem
      </button>
      {ops && <div className="mt-2 rounded-lg p-2 text-xs" style={{ background: C.panel2 }}>
        {!ops.length ? <span style={{ color: C.sub }}>Não encontrei a origem desta conta (lançada à mão, sem NF, pedido ou anexo).</span>
          : ops.map((o, k) => o.url ? <a key={k} href={o.url} target="_blank" rel="noreferrer" className="block py-0.5 font-semibold" style={{ color: C.blue }}>↗ {o.rotulo}</a>
            : <div key={k} className="py-0.5" style={{ color: C.sub }}>{o.rotulo}</div>)}
      </div>}
    </div>
  );
}

/* v824 — parcela de pedido recebida com valor diferente: redistribui o saldo nas parcelas em aberto (total do pedido mantido) */
function AjustePedidoModal({ user, d, onClose, onOk }) {
  const [vals, setVals] = useState(() => d.abertas.map((x) => x.valor));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const soma = vals.reduce((s, v) => s + (Number(v) || 0), 0);
  const falta = Math.round((d.restante - soma) * 100) / 100;
  const salvar = async () => {
    setSalvando(true); setErro("");
    try {
      const r = await api("/api/fin/ajuste-pedido", "POST", { usuarioId: user.id, itens: d.abertas.map((x, i) => ({ id: x.id, valor: Number(vals[i]) || 0 })) });
      onOk(`${r.ajustadas} parcela(s) do pedido ${d.numero} ajustada(s).`);
    } catch (e) { setErro(e.message); setSalvando(false); }
  };
  return (
    <Modal titulo={`Ajustar as próximas parcelas · pedido ${d.numero}`} icone={Pencil} onClose={onClose} largura={720}
      rodape={<>
        <span className="mr-auto text-xs" style={{ color: Math.abs(falta) < 0.01 ? C.green : C.red }}>{Math.abs(falta) < 0.01 ? "✓ O total do pedido fica igual." : `${falta > 0 ? "Faltam" : "Sobram"} ${moeda(Math.abs(falta))} para fechar o total do pedido.`}</span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Não ajustar</button>
        <BtnP onClick={salvar} disabled={salvando}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar parcelas</BtnP>
      </>}>
      <div className="text-sm mb-3" style={{ color: C.text }}>
        {d.cliente} · total do pedido <b>{moeda(d.total)}</b>. Foi recebido <b style={{ color: d.diferenca > 0 ? C.green : C.red }}>{moeda(Math.abs(d.diferenca))} {d.diferenca > 0 ? "a mais" : "a menos"}</b> que o previsto;
        já entraram <b>{moeda(d.recebido)}</b> e faltam <b>{moeda(d.restante)}</b>, divididos igualmente nas parcelas em aberto. Altere se precisar.
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-[11px] uppercase text-left" style={{ color: C.sub }}><th className="py-1">Parcela</th><th className="py-1">Vencimento</th><th className="py-1 text-right">Valor atual</th><th className="py-1 text-right">Novo valor</th></tr></thead>
        <tbody>
          {d.pagas.map((x) => <tr key={x.id} style={{ borderTop: `1px solid ${C.line}`, color: C.sub }}><td className="py-1.5">{x.titulo}</td><td>{x.data ? `recebida ${dBR(x.data)}` : "baixada"}</td><td className="text-right">{moeda(x.valor)}</td><td className="text-right">{moeda(x.recebido)}</td></tr>)}
          {d.abertas.map((x, i) => <tr key={x.id} style={{ borderTop: `1px solid ${C.line}` }}><td className="py-1.5 font-semibold">{x.titulo}</td><td>{dBR(x.vencimento)}</td><td className="text-right" style={{ color: C.sub }}>{moeda(x.valorAtual)}</td>
            <td className="text-right"><Valor value={vals[i]} onChange={(v) => setVals((a) => a.map((y, j) => (j === i ? v : y)))} width="130px" /></td></tr>)}
        </tbody>
      </table>
      <div className="text-[11px] mt-2" style={{ color: C.sub }}>Parcela com valor zero é cancelada (saldo do pedido já recebido).</div>
      {erro && <div className="mt-3 p-2 rounded text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* ---------------- importar XML ---------------- */
const prepararNotas = (lidos) => lidos.map((n) => ({
  ...n,
  titulo: n.modelo === "NF-e" ? `COMPRA NF ${n.numero}` : `SERVIÇO NFS-e ${n.numero}`,
  rateio: n.rateioSugerido || [{ contaId: null, pct: 100 }],
  parcelas: n.parcelas.map((p) => ({ ...p, marcado: !p.jaImportada })),
}));
function XmlModal({ user, tipo, contas, onClose, onSalvo, lidosIniciais }) {
  const [notas, setNotas] = useState(lidosIniciais ? prepararNotas(lidosIniciais) : null);
  const [erros, setErros] = useState([]);
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const ler = async (files) => {
    setSt("Lendo XML…"); setErro("");
    try {
      const arquivos = await Promise.all([...files].map(async (f) => ({ nome: f.name, xml: await f.text() })));
      const j = await api("/api/fin/titulos/xml", "POST", { usuarioId: user.id, tipo, arquivos });
      setErros(j.erros);
      setNotas(prepararNotas(j.lidos));
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  const altN = (i, k, v) => setNotas((l) => l.map((n, j) => (j === i ? { ...n, [k]: v } : n)));
  const altP = (i, pi, k, v) => setNotas((l) => l.map((n, j) => (j === i ? { ...n, parcelas: n.parcelas.map((p, q) => (q === pi ? { ...p, [k]: v } : p)) } : n)));
  const itens = (notas || []).flatMap((n) => n.parcelas.filter((p) => p.marcado).map((p) => ({
    titulo: n.parcelas.length > 1 ? `${n.titulo} (${p.parcela}/${n.parcelas.length})` : n.titulo, parceiro: n.parceiro, documento: n.documento,
    numeroDoc: `${n.modelo} ${n.numero}${n.parcelas.length > 1 ? ` · PARC ${p.parcela}` : ""}`, valor: p.valor, vencimento: p.vencimento, rateio: n.rateio,
    chaveImport: p.chaveImport, xml: n.xml, nfId: n.nfId || null, previsao: false,
  })));
  const gravar = async () => {
    setSt("Gravando…"); setErro("");
    try { const j = await api("/api/fin/titulos/xml", "POST", { usuarioId: user.id, tipo, gravar: true, itens }); onSalvo(`${j.criados} conta(s) importada(s)${j.pulados ? ` · ${j.pulados} já existiam` : ""}.`); }
    catch (e) { setErro(e.message); setSt(""); }
  };
  return (
    <Modal titulo={lidosIniciais ? "Lançar notas do Compras" : "Importar XML de compra ou serviço"} icone={FileCode2} onClose={onClose} largura={980}
      rodape={notas && <><span className="mr-auto text-xs" style={{ color: C.sub }}>{itens.length} conta(s) · {moeda(itens.reduce((s, i) => s + i.valor, 0))}</span>
        <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP onClick={gravar} disabled={!itens.length || !!st}>{st && <Loader2 size={14} className="animate-spin" />} Lançar {itens.length} conta(s)</BtnP></>}>
      {!notas && (
        <Soltar onArquivos={ler}>
        <label className="flex items-center gap-3 p-6 rounded-xl cursor-pointer" style={{ border: `2px dashed ${C.line}` }}>
          <Upload size={22} style={{ color: C.accent }} />
          <div className="text-sm"><div className="font-semibold">Escolher ou arrastar XML (pode ser vários)</div><div className="text-xs" style={{ color: C.sub }}>NF-e de compra (com as duplicatas/parcelas) ou NFS-e de serviço.</div></div>
          <input type="file" accept=".xml" multiple className="hidden" onChange={(e) => ler(e.target.files)} />
        </label>
        </Soltar>
      )}
      {st && !notas && <div className="flex items-center gap-2 mt-3 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> {st}</div>}
      {erro && <div className="mt-3 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {erros.length > 0 && <div className="mt-3 p-2 rounded text-xs" style={{ background: C.yellowSoft, color: C.yellow }}>{erros.join(" · ")}</div>}
      {notas && notas.map((n, i) => (
        <div key={i} className="rounded-xl p-4 mb-3" style={{ border: `1px solid ${C.line}` }}>
          <div className="flex flex-wrap items-center gap-2 mb-3 text-xs" style={{ color: C.sub }}>
            <span className="px-2 py-0.5 rounded-full font-semibold" style={{ background: C.blueSoft, color: C.blue }}>{n.modelo} {n.numero}</span>
            <span>{n.razao} · {fmtDoc(n.documento)} · emissão {dBR(n.emissao)} · total {moeda(n.total)}</span>
            {n.rateioSugerido && <span style={{ color: C.green }}>rateio sugerido pela última conta deste fornecedor</span>}
            {n.nfId && <span style={{ color: C.blue }}>lançada pelo Compras</span>}
            {n.semXml && <span style={{ color: C.yellow }}>nota sem XML — confira parcelas e vencimento</span>}
          </div>
          <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <Campo t="Título"><input value={n.titulo} onChange={(e) => altN(i, "titulo", e.target.value.toUpperCase())} className={inp} style={inpS} /></Campo>
            <Campo t="Fornecedor"><input value={n.parceiro} onChange={(e) => altN(i, "parceiro", e.target.value.toUpperCase())} className={inp} style={inpS} /></Campo>
            <div className="col-span-2"><Campo t="Rateio"><Rateio contas={contas} valor={n.total} value={n.rateio} onChange={(v) => altN(i, "rateio", v)} /></Campo></div>
          </div>
          <table className="w-full text-xs mt-3">
            <thead><tr style={{ color: C.sub }}><th /><th className="text-left px-2 py-1">Parcela</th><th className="text-left px-2 py-1">Vencimento</th><th className="text-right px-2 py-1">Valor</th><th /></tr></thead>
            <tbody>{n.parcelas.map((p, pi) => (
              <tr key={pi} style={{ borderTop: `1px solid ${C.line}`, opacity: p.marcado ? 1 : 0.5 }}>
                <td className="px-2 py-1"><input type="checkbox" checked={p.marcado} onChange={(e) => altP(i, pi, "marcado", e.target.checked)} /></td>
                <td className="px-2 py-1">{p.parcela}</td>
                <td className="px-2 py-1"><input type="date" value={p.vencimento} onChange={(e) => altP(i, pi, "vencimento", e.target.value)} className="rounded px-2 py-1 text-xs" style={{ ...inpS, borderColor: p.semVencimento ? C.yellow : C.line }} /></td>
                <td className="px-2 py-1 text-right"><Valor value={p.valor} onChange={(v) => altP(i, pi, "valor", v)} /></td>
                <td className="px-2 py-1 text-[10px]">
                  {p.jaImportada && <span style={{ color: C.red }}>já importada</span>}
                  {p.semVencimento && !p.jaImportada && <span style={{ color: C.yellow }}>XML sem vencimento — confira a data</span>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </Modal>
  );
}

/* ---------------- recorrências a partir da matriz de custos ---------------- */
function MatrizRecModal({ user, contasPorId, onClose, onVoltar }) {
  const [d, setD] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [atu, setAtu] = useState(new Set());
  const [enc, setEnc] = useState(new Set());
  const [inicio, setInicio] = useState(mesAtual());
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const [fim, setFim] = useState(null);
  useEffect(() => {
    api(`/api/fin/recorrencias/matriz?u=${user.id}`).then((j) => {
      setD(j);
      setSel(new Set(j.propostas.filter((p) => !p.jaExiste).map((p) => p.chave)));
      setAtu(new Set(j.propostas.filter((p) => p.jaExiste && p.mudou).map((p) => p.chave)));
      setEnc(new Set(j.obsoletas.map((o) => o.id)));
    }).catch((e) => setErro(e.message));
  }, []);
  const grupos = useMemo(() => {
    const g = {};
    (d?.propostas || []).forEach((p) => (g[p.grupo] ||= []).push(p));
    return Object.entries(g);
  }, [d]);
  const tog = (k) => setSel((s) => { const x = new Set(s); x.has(k) ? x.delete(k) : x.add(k); return x; });
  const escolhidas = (d?.propostas || []).filter((p) => sel.has(p.chave) && !p.jaExiste);
  const nAcoes = escolhidas.length + atu.size + enc.size;
  const togS = (set, k) => set((s) => { const x = new Set(s); x.has(k) ? x.delete(k) : x.add(k); return x; });
  const criar = async () => {
    setSt("Gravando…"); setErro("");
    try { const j = await api("/api/fin/recorrencias/matriz", "POST", { usuarioId: user.id, chaves: [...sel], atualizar: [...atu], encerrar: [...enc], inicio }); setFim(j); } catch (e) { setErro(e.message); }
    setSt("");
  };
  return (
    <Modal titulo="Contas recorrentes da Matriz de custos" icone={Grid3x3} onClose={onClose} largura={1000}
      rodape={fim ? <BtnP onClick={onClose}>Concluir</BtnP> : <>
        <button onClick={onVoltar} className="mr-auto px-3 py-2 text-sm" style={{ color: C.sub }}>← Voltar</button>
        <span className="text-xs" style={{ color: C.sub }}>A partir de</span>
        <input type="month" value={inicio} onChange={(e) => setInicio(e.target.value)} className="rounded px-2 py-1.5 text-sm" style={inpS} />
        <BtnP onClick={criar} disabled={!nAcoes || !!st}>{st && <Loader2 size={14} className="animate-spin" />}
          {[escolhidas.length && `Criar ${escolhidas.length}`, atu.size && `atualizar ${atu.size}`, enc.size && `encerrar ${enc.size}`].filter(Boolean).join(" · ") || "Nada a fazer"}</BtnP>
      </>}>
      {fim ? (
        <div className="p-4 rounded-lg text-sm" style={{ background: C.greenSoft, color: C.green }}>
          <b>{fim.criadas} criada(s) · {fim.atualizadas} atualizada(s) · {fim.encerradas} encerrada(s)</b> — {fim.geradas} previsões lançadas até 12 meses à frente.
          <div className="mt-1" style={{ color: C.text }}>Elas aparecem na lista como <b>Previsão</b> e com "conferir valor" no mês atual: ajuste dia de vencimento, fornecedor e conta-caixa em <b>Recorrências</b>, e o valor do mês na conferência.</div>
        </div>
      ) : !d ? (erro ? null : <Loader2 size={18} className="animate-spin" />) : (
        <>
          <div className="text-xs mb-3" style={{ color: C.sub }}>
            Montado a partir da matriz <b>oficial</b> (custo do negócio {moeda(d.totalMatriz)}/mês). Os itens marcados como CDB e as provisões do pessoal viram uma única conta, <b>PROVISÃO GERAL (CDB)</b>, no dia 30.
            Os demais têm uma conta cada. Dia de vencimento, fornecedor e conta-caixa vêm sugeridos — ajuste depois em Recorrências.
          </div>
          {d.obsoletas.length > 0 && (
            <div className="mb-4 p-3 rounded-lg" style={{ background: C.yellowSoft }}>
              <div className="text-xs font-semibold mb-1" style={{ color: C.yellow }}>Recorrências geradas antes que não existem mais na matriz (ex.: salário por pessoa) — encerrar:</div>
              {d.obsoletas.map((o) => (
                <label key={o.id} className="flex items-center gap-2 text-xs py-0.5">
                  <input type="checkbox" checked={enc.has(o.id)} onChange={() => togS(setEnc, o.id)} /> {o.titulo} <span style={{ color: C.sub }}>· {moeda(o.valor)}</span>
                </label>
              ))}
            </div>
          )}
          {grupos.map(([g, ps]) => {
            const todas = ps.filter((p) => !p.jaExiste).every((p) => sel.has(p.chave));
            return (
              <div key={g} className="mb-4">
                <div className="flex items-center gap-2 px-2 py-1.5 rounded" style={{ background: C.panel2 }}>
                  <input type="checkbox" checked={todas} onChange={() => setSel((s) => { const x = new Set(s); ps.filter((p) => !p.jaExiste).forEach((p) => (todas ? x.delete(p.chave) : x.add(p.chave))); return x; })} />
                  <b style={{ color: C.navy }}>{g}</b>
                  <span className="text-xs" style={{ color: C.sub }}>· {moeda(ps.reduce((s, p) => s + p.valor, 0))}</span>
                </div>
                <table className="w-full text-xs">
                  <tbody>{ps.map((p) => (
                    <tr key={p.chave} style={{ borderBottom: `1px solid ${C.line}`, opacity: p.jaExiste && !p.mudou ? 0.45 : 1 }}>
                      <td className="px-2 py-1.5 w-6"><input type="checkbox" disabled={p.jaExiste} checked={p.jaExiste || sel.has(p.chave)} onChange={() => tog(p.chave)} /></td>
                      <td className="px-2 py-1.5"><b>{p.titulo}</b>{p.obs && <div style={{ color: C.sub }}>{p.obs}</div>}</td>
                      <td className="px-2 py-1.5" style={{ color: C.sub }}>{p.parceiro}</td>
                      <td className="px-2 py-1.5" style={{ maxWidth: 260 }}>{p.rateio.map((r, i) => <div key={i} className="truncate">{contasPorId[r.contaId] ? `${contasPorId[r.contaId].codigo} ${contasPorId[r.contaId].nome}` : "?"}{p.rateio.length > 1 && ` · ${brl(r.pct)}%`}</div>)}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{p.util ? `${p.dia}º dia útil${sabTxt({ chaveOrigem: p.chave, titulo: p.titulo })}` : `dia ${p.dia}`}</td>
                      <td className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">{brl(p.valor)}{p.jaExiste && p.mudou && <div className="font-normal" style={{ color: C.sub }}>hoje {brl(p.valorAtual)}</div>}</td>
                      <td className="px-2 py-1.5 text-[10px] whitespace-nowrap">
                        {p.jaExiste && p.mudou ? <label className="flex items-center gap-1" style={{ color: C.yellow }}><input type="checkbox" checked={atu.has(p.chave)} onChange={() => togS(setAtu, p.chave)} /> atualizar pela matriz</label>
                          : p.jaExiste ? <span style={{ color: C.green }}>já criada</span> : ""}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            );
          })}
        </>
      )}
      {erro && <div className="p-2 mt-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
    </Modal>
  );
}

/* ---------------- notas lançadas pelo Compras ---------------- */
function NfsComprasModal({ user, onClose, onLancar }) {
  const [ver, setVer] = useState("pendentes");
  const [l, setL] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [busca, setBusca] = useState("");
  const [antes, setAntes] = useState("");
  const [st, setSt] = useState("");
  const [erro, setErro] = useState("");
  const carregar = () => { setL(null); setSel(new Set()); api(`/api/fin/titulos/nfs?u=${user.id}&ver=${ver}`).then(setL).catch((e) => setErro(e.message)); };
  useEffect(carregar, [ver]);
  const vis = (l || []).filter((n) => !busca || `${n.fornecedor} ${n.numero} ${n.cnpj}`.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(busca.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")));
  const tog = (id) => setSel((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const todos = vis.length > 0 && vis.every((n) => sel.has(n.id));
  const acao = async (acao, extra = {}) => {
    setSt("…"); setErro("");
    try {
      const j = await api("/api/fin/titulos/nfs", "POST", { usuarioId: user.id, acao, ids: [...sel], ...extra });
      if (acao === "ler") return onLancar(j.lidos);
      carregar();
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  return (
    <Modal titulo="Notas fiscais lançadas pelo Compras" icone={Inbox} onClose={onClose} largura={980}
      rodape={ver === "pendentes" ? <>
        <span className="mr-auto text-xs" style={{ color: C.sub }}>{sel.size} selecionada(s)</span>
        <BtnS onClick={() => acao("ignorar")} cor={C.sub}><EyeOff size={14} /> Não lançar</BtnS>
        <BtnP onClick={() => acao("ler")} disabled={!sel.size || !!st}>{st && <Loader2 size={14} className="animate-spin" />} Lançar {sel.size || ""} como conta a pagar</BtnP>
      </> : <><span className="mr-auto text-xs" style={{ color: C.sub }}>{sel.size} selecionada(s)</span><BtnP onClick={() => acao("reativar")} disabled={!sel.size}>Voltar para pendentes</BtnP></>}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {[["pendentes", "Pendentes"], ["ignoradas", "Marcadas para não lançar"]].map(([k, t]) => (
          <button key={k} onClick={() => setVer(k)} className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={ver === k ? { background: "#E9EDF3", color: "#001E41" } : { border: `1px solid ${C.line}`, color: C.sub }}>{t}</button>
        ))}
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar fornecedor, nº, CNPJ…" className="rounded-lg px-3 py-1.5 text-xs outline-none" style={{ ...inpS, width: 220 }} />
        <div className="flex-1" />
        {ver === "pendentes" && (
          <div className="flex items-center gap-1 text-xs" style={{ color: C.sub }}>
            Não lançar as emitidas antes de
            <input type="date" value={antes} onChange={(e) => setAntes(e.target.value)} className="rounded px-2 py-1" style={inpS} />
            <button disabled={!antes} onClick={async () => { if ((await confirmar("Marcar todas as notas pendentes emitidas antes dessa data para não lançar?"))) acao("ignorarAntes", { data: antes }); }}
              className="px-2 py-1 rounded font-semibold" style={{ border: `1px solid ${C.line}`, opacity: antes ? 1 : 0.5 }}>Aplicar</button>
          </div>
        )}
      </div>
      {erro && <div className="p-2 mb-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!l ? <Loader2 size={18} className="animate-spin" /> : !vis.length ? <div className="text-sm py-8 text-center" style={{ color: C.sub }}>{ver === "pendentes" ? "Nenhuma nota aguardando o financeiro." : "Nenhuma nota marcada."}</div> : (
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
            <th className="px-2 py-1.5"><input type="checkbox" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(vis.map((n) => n.id)))} /></th>
            {["Emissão", "Fornecedor", "Nota", "Valor", "Arquivos", "Lançada pelo Compras em"].map((h) => <th key={h} className={`px-2 py-1.5 font-semibold ${h === "Valor" ? "text-right" : "text-left"}`}>{h}</th>)}
          </tr></thead>
          <tbody>{vis.map((n) => (
            <tr key={n.id} onClick={() => tog(n.id)} className="cursor-pointer hover:bg-gray-50" style={{ borderBottom: `1px solid ${C.line}`, background: sel.has(n.id) ? C.accentSoft : undefined }}>
              <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={sel.has(n.id)} onChange={() => tog(n.id)} onClick={(e) => e.stopPropagation()} /></td>
              <td className="px-2 py-1.5 whitespace-nowrap">{n.dataEmissao ? dBR(n.dataEmissao) : "—"}</td>
              <td className="px-2 py-1.5"><div className="font-semibold" style={{ color: C.navy }}>{n.fornecedor || "(sem nome)"}</div><div style={{ color: C.sub }}>{fmtDoc(n.cnpj)}</div></td>
              <td className="px-2 py-1.5 whitespace-nowrap"><span className="px-1.5 py-0.5 rounded text-[10px] font-semibold mr-1" style={{ background: n.modelo === "NFSE" ? C.roxoSoft : C.blueSoft, color: n.modelo === "NFSE" ? C.roxo : C.blue }}>{n.modelo === "NFSE" ? "NFS-e" : "NF-e"}</span>{n.numero}</td>
              <td className="px-2 py-1.5 text-right font-semibold">{n.valorTotal != null ? brl(n.valorTotal) : "—"}</td>
              <td className="px-2 py-1.5">{[n.temXml && "XML", n.temPdf && "PDF"].filter(Boolean).join(" + ") || "—"}</td>
              <td className="px-2 py-1.5" style={{ color: C.sub }}>{new Date(n.createdAt).toLocaleDateString("pt-BR")}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </Modal>
  );
}

/* ---------------- recorrências ---------------- */
// v178 — situação da recorrência neste mês: lançada (venc./status), cancelada, não gerada (e por quê)
function SituacaoRec({ r, onRecriar }) {
  const m = mesAtual();
  const t = (r.situacao || []).find((x) => x.competencia === m);
  const prox = (r.situacao || []).find((x) => x.competencia > m);
  const motivo = !r.ativo ? "recorrência inativa" : r.inicio > m ? `começa em ${nomeMes(r.inicio)}` : r.fim && r.fim < m ? `terminou em ${nomeMes(r.fim)}` : (r.periodicidade || 1) > 1 ? "não é mês dela (periódica)" : "não gerada";
  if (t && t.status !== "CANCELADO") return <span><b style={{ color: t.status === "PAGO" ? C.green : C.navy }}>{t.status === "PAGO" ? "paga" : "lançada"}</b> · vence {dBR(t.vencimento)}{prox ? <span style={{ color: C.sub }}> · próx. {dBR(prox.vencimento)}</span> : null}</span>;
  return (
    <span style={{ color: C.red }}>{t ? "cancelada/excluída" : motivo}
      {!((r.periodicidade || 1) > 1 && !t && r.ativo) && <button onClick={onRecriar} className="ml-1 underline font-semibold" style={{ color: "#001E41" }}>recriar</button>}
    </span>
  );
}

function RecorrenciasModal({ user, d, contasPorId, onClose }) {
  const [daMatriz, setDaMatriz] = useState(false);
  const [l, setL] = useState(d.recorrencias.map((r) => ({ ...r, fim: r.fim || "" })));
  const [edit, setEdit] = useState(null);
  const [erro, setErro] = useState("");
  const salvar = async (r) => {
    try {
      await api(`/api/fin/recorrencias/${r.id}`, "PATCH", { usuarioId: user.id, titulo: r.titulo, parceiro: r.parceiro, valor: r.valor, diaVencimento: r.diaVencimento, diaUtil: !!r.diaUtil, fim: r.fim || null, rateio: r.rateio, ativo: r.ativo });
      setEdit(null); setErro("");
    } catch (e) { setErro(e.message); }
  };
  const encerrar = async (r) => {
    if (!(await confirmar(`Encerrar "${r.titulo}"? As previsões a partir deste mês que ainda não foram conferidas ou pagas serão removidas. As já pagas ficam.`))) return;
    try { await api(`/api/fin/recorrencias/${r.id}`, "DELETE", { usuarioId: user.id }); setL((x) => x.filter((y) => y.id !== r.id)); } catch (e) { setErro(e.message); }
  };
  const alt = (id, k, v) => setL((x) => x.map((y) => (y.id === id ? { ...y, [k]: v } : y)));
  // v178 — conta do mês que sumiu (cancelada/excluída, recorrência inativa ou fora do período): recria a previsão
  const recriar = async (r) => {
    try {
      const j = await api(`/api/fin/recorrencias/${r.id}`, "PATCH", { usuarioId: user.id, acao: "recriar", competencia: mesAtual() });
      setErro(""); alerta(j.geradas ? `Conta de ${nomeMes(mesAtual())} recriada. Feche e confira no contas a pagar.` : "Nada a recriar.");
    } catch (e) { setErro(e.message); }
  };
  return (
    daMatriz ? <MatrizRecModal user={user} contasPorId={contasPorId} onClose={onClose} onVoltar={() => setDaMatriz(false)} /> :
    <Modal titulo="Contas recorrentes" icone={Repeat} onClose={onClose} largura={1000}
      rodape={<>{d.tipo === "PAGAR" && <span className="mr-auto"><BtnS onClick={() => setDaMatriz(true)}><Grid3x3 size={15} /> Gerar a partir da Matriz de custos</BtnS></span>}<BtnP onClick={onClose}>Fechar</BtnP></>}>
      <div className="text-xs mb-3" style={{ color: C.sub }}>Alterações aqui valem a partir deste mês, nos meses ainda não conferidos nem pagos. Para criar uma nova, use <b>Nova conta</b> com a chave "Conta recorrente".</div>
      {erro && <div className="p-2 mb-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!l.length ? <div className="text-sm py-6 text-center" style={{ color: C.sub }}>Nenhuma conta recorrente.</div> : (
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
            {["Título", "Fornecedor", "Conta-caixa", "Valor base", "Vencimento", "Início", "Até", "Este mês", ""].map((h, i) => <th key={i} className="text-left px-2 py-1.5 font-semibold">{h}</th>)}
          </tr></thead>
          <tbody>{l.map((r) => {
            const e = edit === r.id;
            return (
              <tr key={r.id} style={{ borderBottom: `1px solid ${C.line}` }}>
                <td className="px-2 py-1.5">{e ? <input value={r.titulo} onChange={(ev) => alt(r.id, "titulo", ev.target.value.toUpperCase())} className={inp} style={inpS} /> : <b style={{ color: C.navy }}>{r.titulo}</b>}</td>
                <td className="px-2 py-1.5">{e ? <input value={r.parceiro} onChange={(ev) => alt(r.id, "parceiro", ev.target.value.toUpperCase())} className={inp} style={inpS} /> : r.parceiro}</td>
                <td className="px-2 py-1.5" style={{ minWidth: 200 }}>{e ? <Rateio contas={d.contas} valor={r.valor} value={r.rateio} onChange={(v) => alt(r.id, "rateio", v)} /> : (r.rateio || []).map((x) => contasPorId[x.contaId]?.nome).join(", ")}</td>
                <td className="px-2 py-1.5">{e ? <Valor value={r.valor} onChange={(v) => alt(r.id, "valor", v)} width={110} /> : moeda(r.valor)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{e ? <>
                  <input type="number" min={1} max={31} value={r.diaVencimento} onChange={(ev) => alt(r.id, "diaVencimento", Number(ev.target.value))} className="rounded px-2 py-1 w-14" style={inpS} />
                  <label className="flex items-center gap-1 mt-1"><input type="checkbox" checked={!!r.diaUtil} onChange={(ev) => alt(r.id, "diaUtil", ev.target.checked)} /> dia útil</label>
                </> : r.diaUtil ? `${r.diaVencimento}º dia útil${sabTxt(r)}` : `dia ${r.diaVencimento}`}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{nomeMes(r.inicio)}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">{e ? <input type="month" value={r.fim} onChange={(ev) => alt(r.id, "fim", ev.target.value)} className="rounded px-2 py-1" style={inpS} /> : r.fim ? nomeMes(r.fim) : "sem fim"}</td>
                <td className="px-2 py-1.5" style={{ minWidth: 170 }}><SituacaoRec r={r} onRecriar={() => recriar(r)} /></td>
                <td className="px-2 py-1.5 whitespace-nowrap text-right">
                  {e ? <><button onClick={() => salvar(r)} className="ce-bt px-2 py-1 rounded font-semibold text-white mr-1" style={{ background: C.accent }}>Salvar</button>
                    <button onClick={() => { setEdit(null); setL(d.recorrencias.map((x) => ({ ...x, fim: x.fim || "" }))); }} className="px-2 py-1" style={{ color: C.sub }}>Cancelar</button></>
                    : <><button onClick={() => setEdit(r.id)} className="mr-2" style={{ color: C.sub }} title="Editar"><Pencil size={14} /></button>
                      <button onClick={() => encerrar(r)} style={{ color: C.red }} title="Encerrar"><Ban size={14} /></button></>}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </Modal>
  );
}

/* ============================================================
   ABA RECORRENTES — edição e crítica contra a Matriz de custos
   ============================================================ */
const FORMAS_PGTO = { PIX: "PIX", BOLETO: "Boleto", DEBITO_AUTOMATICO: "Débito automático", TED: "TED/DOC", CARTAO: "Cartão", DINHEIRO: "Dinheiro", CHEQUE: "Cheque" };

function Recorrentes({ user, contasPorId, dCtx }) {
  const [nova, setNova] = useState(null);   // v697 — "PAGAR" | "RECEBER"
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState(null);
  const [editar, setEditar] = useState(null);
  const [soDivergentes, setSoDivergentes] = useState(false);
  const [soFora, setSoFora] = useState(false);
  const [vistando, setVistando] = useState(null);   // v195
  const [busca, setBusca] = useState("");

  const carregar = () => api(`/api/fin/recorrentes?u=${user.id}`).then((j) => { setD(j); setErro(""); }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);

  const resolver = async (r, acao) => {
    const txt = `Trazer o valor da Matriz (${moeda(r.valorMatriz)}) para a conta "${r.titulo}"?`;
    if (!(await confirmar(txt))) return;
    try {
      const j = await api("/api/fin/recorrentes", "POST", { usuarioId: user.id, id: r.id, acao });
      setD(j);
      setAviso({ tipo: "ok", texto: acao === "usarMatriz"
        ? `"${r.titulo}" passou a valer ${moeda(r.valorMatriz)}${j.titulos ? ` · ${j.titulos} previsão(ões) deste mês em diante atualizadas` : ""}.`
        : `Matriz atualizada: ${j.matriz?.item} de ${moeda(j.matriz?.antes)} para ${moeda(j.matriz?.depois)}.` });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message }); }
  };

  const excluir = async (r) => {
    const aviso = [
      `Excluir a conta recorrente "${r.titulo}"?`,
      "",
      "As previsões em aberto deste mês em diante também são apagadas.",
      "Contas já pagas ou com valor conferido à mão ficam no histórico.",
    ].join("\n");
    if (r.daMatriz) { setAviso({ tipo: "erro", texto: `"${r.titulo}" vem da Matriz de custos — para excluir, tire o item da Matriz (a recorrente sai junto).` }); return; }
    if (!(await confirmar(aviso))) return;
    try {
      const j = await api("/api/fin/recorrentes", "DELETE", { usuarioId: user.id, id: r.id });
      setD(j);
      setAviso({ tipo: "ok", texto: `"${j.titulo}" excluída`
        + (j.pelaMatriz ? " · item desativado na Matriz de custos (previsões em aberto apagadas)" : j.previsoesApagadas ? ` · ${j.previsoesApagadas} previsão(ões) apagada(s) (${moeda(j.valorApagado)})` : " · não havia previsão em aberto")
        + (j.titulosMantidos ? ` · ${j.titulosMantidos} conta(s) já lançada(s) ficaram no histórico` : "")
        });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message }); }
  };

  if (erro) return <div className="p-3 rounded" style={{ background: C.redSoft, color: C.red }}>{erro}</div>;
  if (!d) return <div style={{ color: C.sub }}>Carregando…</div>;

  const divergentes = d.recorrencias.filter((r) => r.divergente);
  const fora = d.recorrencias.filter((r) => r.foraMatriz);
  const excluirFora = async () => {
    if (!(await confirmar(`Excluir as ${fora.length} conta(s) recorrente(s) a pagar que NÃO vêm da Matriz de custos?\n\n${fora.map((r) => `• ${r.titulo} — ${moeda(r.valor)}`).join("\n")}\n\nAs previsões em aberto deste mês em diante são apagadas; contas pagas ficam no histórico.`))) return;
    try {
      const j = await api("/api/fin/recorrentes", "POST", { usuarioId: user.id, acao: "excluirForaMatriz" });
      setD(j); setSoFora(false);
      setAviso({ tipo: "ok", texto: `${j.excluidas} recorrente(s) fora da Matriz excluída(s) · ${j.previsoesApagadas} previsão(ões) apagada(s).` });
    } catch (e) { setAviso({ tipo: "erro", texto: e.message }); }
  };
  const n = busca.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const lista = d.recorrencias.filter((r) => (!soDivergentes || r.divergente) && (!soFora || r.foraMatriz) &&
    (!n || [r.titulo, r.parceiro, r.observacao].some((x) => String(x || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(n))));
  const totalMes = d.recorrencias.filter((r) => r.ativo && r.tipo === "PAGAR").reduce((s, r) => s + r.valor, 0);

  return (
    <div>
      {aviso && (
        <div className="p-3 rounded mb-3 flex items-start gap-2 text-sm"
          style={{ background: aviso.tipo === "ok" ? C.greenSoft : C.redSoft, color: aviso.tipo === "ok" ? C.green : C.red }}>
          <div className="flex-1">{aviso.texto}</div>
          <button onClick={() => setAviso(null)}><X size={14} /></button>
        </div>
      )}

      {vistando && <VistarModal r={vistando} onClose={() => setVistando(null)} onOk={async (valor) => {
        try {
          const j = await api("/api/fin/recorrentes", "POST", { usuarioId: user.id, id: vistando.id, acao: "vistar", valor });
          setD(j); setVistando(null);
          setAviso({ tipo: "ok", texto: `"${j.titulo}" vistada${Math.abs(j.valor - vistando.valor) > 0.009 ? ` com ${moeda(j.valor)}${j.titulos ? ` · ${j.titulos} conta(s) em aberto atualizada(s)` : ""}` : ` · valor mantido (${moeda(j.valor)})`}.` });
        } catch (e) { setAviso({ tipo: "erro", texto: e.message }); setVistando(null); }
      }} />}

      {divergentes.length > 0 && (
        <div className="px-4 py-3 mb-4 rounded-xl text-sm" style={{ background: C.yellowSoft, border: `1px solid ${C.yellow}55`, color: C.text }}>
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} style={{ color: C.yellow }} />
            <span className="flex-1"><b>{divergentes.length} conta(s) da Matriz com valor diferente nas recorrentes.</b> Ajuste feito aqui vale até a Matriz mudar o item — use "usar a Matriz" para voltar ou "vistar" para manter.</span>
            <button onClick={() => setSoDivergentes((x) => !x)} className="font-semibold" style={{ color: C.yellow }}>
              {soDivergentes ? "ver todas" : "ver só essas →"}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="flex items-center gap-1 rounded-lg px-2" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <Search size={14} style={{ color: C.sub }} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar conta ou fornecedor"
            className="px-1 py-1.5 text-sm" style={{ background: "transparent", color: C.text, width: 230, outline: "none" }} />
        </div>
        <div className="flex-1" />
        {["PAGAR", "RECEBER"].map((tp) => (
          <button key={tp} onClick={() => setNova(tp)} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.roxoSoft, color: C.roxo }}>
            <Plus size={13} /> Nova recorrente a {tp === "PAGAR" ? "pagar" : "receber"}
          </button>
        ))}
        <div className="text-xs w-full" style={{ color: C.sub }}>
          {lista.length} de {d.recorrencias.length} · <b style={{ color: C.text }}>{moeda(totalMes)}</b>/mês em contas a pagar ativas
        </div>
      </div>

      <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 980 }}>
          <thead><tr style={{ background: C.panel2, color: C.sub }}>
            <th className="px-2 py-2 text-left font-semibold">Conta</th>
            <th className="px-2 py-2 text-left font-semibold">Fornecedor</th>
            <th className="px-2 py-2 text-right font-semibold">Valor</th>
            <th className="px-2 py-2 text-left font-semibold">Vence</th>
            <th className="px-2 py-2 text-left font-semibold">Pagamento</th>
            <th className="px-2 py-2 text-left font-semibold">Origem</th>
            <th className="px-2 py-2 text-left font-semibold">Matriz</th>
            <th className="px-2 py-2"></th>
          </tr></thead>
          <tbody>
            {lista.map((r) => (
              <tr key={r.id} style={{ borderTop: `1px solid ${C.line}`, opacity: r.ativo ? 1 : 0.5 }}>
                <td className="px-2 py-1.5">
                  <span className="inline-flex items-center gap-1"><MarcaRec m={r.daMatriz} />
                  <button onClick={() => setEditar(r)} className="text-left hover:underline font-semibold" style={{ color: C.text }}>{r.titulo}</button></span>
                  {r.tipo === "RECEBER" && <span className="ml-1 px-1.5 rounded text-[10px] font-semibold" style={{ background: C.greenSoft, color: C.green }}>A RECEBER</span>}
                  {r.fim && <span className="ml-1 text-[10px]" style={{ color: C.sub }}>até {r.fim.split("-").reverse().join("/")}</span>}
                  {!r.ativo && <span className="ml-1 px-1.5 rounded text-[10px] font-semibold" style={{ background: C.panel2, color: C.sub }}>INATIVA</span>}
                  {r.observacao && <div className="text-[11px]" style={{ color: C.sub }}>{r.observacao}</div>}
                </td>
                <td className="px-2 py-1.5" style={{ color: C.sub }}>{r.parceiro}</td>
                <td className="px-2 py-1.5 text-right tabular-nums font-semibold" style={{ color: r.divergente ? C.yellow : C.text }}>{moeda(r.valor)}</td>
                <td className="px-2 py-1.5" style={{ color: C.sub }}>
                  {r.diaUtil ? `${r.diaVencimento}º dia útil${sabTxt(r)}` : `dia ${r.diaVencimento}`}
                  {(r.periodicidade || 1) > 1 && <div style={{ color: C.accent }}>{rotPeriodo(r.periodicidade)}</div>}
                </td>
                <td className="px-2 py-1.5" style={{ color: r.formaPagamento ? C.text : C.sub }}>{FORMAS_PGTO[r.formaPagamento] || "—"}</td>
                <td className="px-2 py-1.5" style={{ color: C.sub }}>
                  {r.daMatriz ? "Matriz de custos" : "Avulsa"}
                  {r.vistada && <div className="text-[10px] font-normal flex items-center gap-1" style={{ color: C.green }}><CheckCircle2 size={10} /> vistada{r.vistoPor ? ` · ${r.vistoPor.split(" ")[0]}` : ""}{r.vistoEm ? ` ${new Date(r.vistoEm).toLocaleDateString("pt-BR")}` : ""}</div>}
                </td>
                <td className="px-2 py-1.5">
                  {!r.daMatriz ? <span style={{ color: C.sub }}>—</span>
                    : r.divergente ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span style={{ color: C.yellow }}>{moeda(r.valorMatriz)}</span>
                        <button onClick={() => resolver(r, "usarMatriz")} className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: C.yellowSoft, color: C.yellow }}>
                          usar a Matriz
                        </button>
                        <button onClick={() => setVistando(r)} className="ce-bt px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ background: C.green, color: "#fff" }}>
                          vistar conta
                        </button>
                      </div>
                    ) : <span className="flex items-center gap-1" style={{ color: C.green }}><CheckCircle2 size={12} /> de acordo</span>}
                </td>
                <td className="px-2 whitespace-nowrap">
                  <button onClick={() => setEditar(r)} title="Editar" className="mr-2" style={{ color: C.sub }}><Pencil size={13} /></button>
                  <button onClick={() => excluir(r)} title="Excluir a recorrência e as previsões futuras" style={{ color: C.sub }}><Trash2 size={13} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!lista.length && <div className="text-sm text-center py-8" style={{ color: C.sub }}>Nenhuma conta recorrente com esse filtro.</div>}

      {nova && <TituloModal user={user} tipo={nova} d={dCtx} recorrenteInicial onClose={() => setNova(null)}
        onSalvo={(m) => { setNova(null); setAviso({ tipo: "ok", texto: m }); carregar(); }} />}
      {editar && <RecorrenteModal user={user} r={editar} onClose={() => setEditar(null)} onExcluir={excluir}
        onSalvo={(j, txt) => { setEditar(null); setD(j); setAviso({ tipo: "ok", texto: txt }); }} />}
    </div>
  );
}

function RecorrenteModal({ user, r, onClose, onSalvo, onExcluir }) {
  const [f, setF] = useState({
    titulo: r.titulo, parceiro: r.parceiro, valor: lerNum(r.valor),
    diaVencimento: r.diaVencimento, diaUtil: r.diaUtil, formaPagamento: r.formaPagamento || "",
    observacao: r.observacao || "", ativo: r.ativo, fim: r.fim || "",
    periodicidade: Number(r.periodicidade) || 1,
  });
  const [atualizarMatriz, setAtualizarMatriz] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  // v192 — espelho da Matriz: custo único grava na Matriz; calculado (folha, provisão, NORT, cartão) só forma/observação
  const travado = false;   // v697 — toda recorrente se ajusta aqui; a Matriz não muda
  const novoValor = lerNum(f.valor);
  const vaiDivergir = r.valorMatriz != null && Math.abs(novoValor - r.valorMatriz) > 0.009;

  const salvar = async () => {
    setSalvando(true); setErro("");
    try {
      const j = await api("/api/fin/recorrentes", "PUT", { usuarioId: user.id, id: r.id, campos: f });
      const extras = [];
      if (j.titulos) extras.push(`${j.titulos} previsão(ões) atualizadas`);
      if (j.matriz?.ok) extras.push(`Matriz: ${j.matriz.item} para ${moeda(j.matriz.depois)}`);
      if (j.matriz && !j.matriz.ok) extras.push(`a Matriz não foi alterada — ${j.matriz.erro}`);
      onSalvo(j, `"${f.titulo}" salva${extras.length ? ` · ${extras.join(" · ")}` : ""}.`);
    } catch (e) { setErro(e.message); setSalvando(false); }
  };

  return (
    <Modal titulo={`Conta recorrente · ${r.titulo}`} icone={Repeat} onClose={onClose} largura={640}>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <Campo t="Conta"><input disabled={travado} value={f.titulo} onChange={(e) => set("titulo")(e.target.value.toUpperCase())} className="w-full rounded-lg px-2 py-1.5 text-sm uppercase" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} /></Campo>
        <Campo t="Fornecedor"><input disabled={travado} value={f.parceiro} onChange={(e) => set("parceiro")(e.target.value.toUpperCase())} className="w-full rounded-lg px-2 py-1.5 text-sm uppercase" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} /></Campo>
        <Campo t="Valor"><div style={travado ? { pointerEvents: "none", opacity: 0.6 } : undefined}><Valor value={f.valor} onChange={set("valor")} width="100%" /></div></Campo>
        <Campo t="Dia do vencimento"><input disabled={travado} value={f.diaVencimento} onChange={(e) => set("diaVencimento")(e.target.value)} inputMode="numeric" className="w-full rounded-lg px-2 py-1.5 text-sm text-right" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} /></Campo>
        <Campo t="Forma de pagamento" dica="ajuda a casar com o extrato">
          <select value={f.formaPagamento} onChange={(e) => set("formaPagamento")(e.target.value)} className="w-full rounded-lg px-2 py-1.5 text-sm" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }}>
            <option value="">—</option>
            {Object.entries(FORMAS_PGTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <Campo t="Repete a cada" dica="mensal, trimestral…">
          <select disabled={travado} value={f.periodicidade} onChange={(e) => set("periodicidade")(Number(e.target.value))} className="w-full rounded-lg px-2 py-1.5 text-sm" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }}>
            {Object.entries(PERIODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <Campo t="Encerrar em (AAAA-MM)"><input disabled={r.daMatriz} value={f.fim} onChange={(e) => set("fim")(e.target.value)} placeholder="sem fim" className="w-full rounded-lg px-2 py-1.5 text-sm" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} /></Campo>
      </div>
      <div className="flex flex-wrap gap-4 mt-3">
        <Chave on={f.diaUtil} set={set("diaUtil")} t={`vence no ${f.diaVencimento}º dia útil`} />
        <Chave on={f.ativo} set={r.daMatriz ? () => {} : set("ativo")} t="conta ativa" cor={C.green} />
      </div>
      <Campo t="Observação"><input value={f.observacao} onChange={(e) => set("observacao")(e.target.value.toUpperCase())} className="w-full rounded-lg px-2 py-1.5 text-sm uppercase" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.text }} /></Campo>

      {r.daMatriz && (
        <div className="mt-4 p-3 rounded-lg text-xs font-semibold" style={{ background: C.blueSoft, color: C.blue }}>
          Conta da Matriz de custos (M): o ajuste feito aqui vale para as contas em aberto e <u>não altera a Matriz</u>. Se o item mudar na Matriz, a Matriz prevalece. Para encerrar ou excluir, tire o item da Matriz.
        </div>
      )}
      {false && r.daMatriz && (
        <div className="mt-4 p-3 rounded-lg text-xs" style={{ background: vaiDivergir ? C.yellowSoft : C.panel2, color: C.text }}>
          <div className="font-semibold mb-1" style={{ color: vaiDivergir ? C.yellow : C.sub }}>
            Esta conta vem da Matriz de custos {r.valorMatriz != null ? `(hoje a Matriz diz ${moeda(r.valorMatriz)})` : ""}
          </div>
          {vaiDivergir ? (
            r.podeAtualizarMatriz || origemSimples(r.chaveOrigem) ? (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={atualizarMatriz} onChange={(e) => setAtualizarMatriz(e.target.checked)} />
                Atualizar também a Matriz de custos com {moeda(novoValor)}
              </label>
            ) : (
              <div style={{ color: C.sub }}>
                Este valor é calculado pela Matriz (folha, provisão ou cartão), então não dá para escrever de volta —
                ajuste na própria Matriz de custos para os dois ficarem iguais.
              </div>
            )
          ) : <div style={{ color: C.sub }}>Valor de acordo com a Matriz.</div>}
        </div>
      )}

      {erro && <div className="mt-3 p-2 rounded text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      <div className="flex items-center gap-2 mt-5">
        {onExcluir && (
          <button onClick={() => { onClose(); onExcluir(r); }} className="ce-bt ce-bt-p ce-bt-r flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-semibold"
            style={{ color: C.red, border: `1px solid ${C.red}44` }}>
            <Trash2 size={14} /> Excluir
          </button>
        )}
        <div className="flex-1" />
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ color: C.sub }}>Cancelar</button>
        <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff", opacity: salvando ? 0.6 : 1 }}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </Modal>
  );
}
/* v195 — vistar conta: conferida, mantendo ou mudando o valor */
function VistarModal({ r, onClose, onOk }) {
  const [v, setV] = useState(r.valor);
  const [s, setS] = useState(false);
  return (
    <Modal titulo={`Vistar conta · ${r.titulo}`} icone={CheckCircle2} onClose={onClose} largura={460}
      rodape={<><button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
        <BtnP disabled={s} onClick={async () => { setS(true); await onOk(lerNum(v)); }}>{s && <Loader2 size={14} className="animate-spin" />} Vistar</BtnP></>}>
      <div className="text-xs mb-3" style={{ color: C.sub }}>
        {r.parceiro} · {r.diaUtil ? `${r.diaVencimento}º dia útil` : `dia ${r.diaVencimento}`}
        {r.valorMatriz != null && <> · Matriz: <b>{moeda(r.valorMatriz)}</b></>}
      </div>
      <Campo t="Valor da conta" dica="mantenha para aceitar como está"><Valor value={v} onChange={setV} width="100%" autoFocus /></Campo>
      <div className="text-[11px] mt-3" style={{ color: C.sub }}>
        A conta passa a ser considerada conferida e sai da crítica. Se mudar o valor, as contas em aberto deste mês em diante acompanham
        {r.daMatriz ? " (só na recorrente — a Matriz de custos não muda)" : ""}. Se a Matriz ou o valor mudarem depois, a crítica volta.
      </div>
    </Modal>
  );
}
const origemSimples = (chave) => {
  const p = String(chave || "").split("|");
  return p[0] === "MATRIZ" && ["vidaVegetativa", "logistica", "administracao", "sistemas", "dividas"].includes(p[1]) && !!p[2];
};

/* ============================================================
   BAIXAS PELO EXTRATO — uma sugestão por vez, você autoriza
   ============================================================ */
// v166 — baixas pelo extrato dentro do Importar documento: lista o que bateu (valor + nome do credor/pagador),
// já marca o que tem boa confiança e baixa as marcadas depois da sua aprovação.
function BaixasExtratoLista({ user, ids }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [marc, setMarc] = useState({});
  const [st, setSt] = useState("");
  const [feitas, setFeitas] = useState({});
  useEffect(() => {
    api(`/api/fin/baixas?u=${user.id}&arquivoId=${ids.join(",")}`).then((j) => {
      setD(j); setMarc(Object.fromEntries(j.sugestoes.map((x) => [x.lancamento.id, x.confianca !== "BAIXA"])));
    }).catch((e) => setErro(e.message));
  }, []);
  const lista = d?.sugestoes || [];
  const sel = lista.filter((x) => marc[x.lancamento.id] && !feitas[x.lancamento.id]);
  const baixar = async () => {
    setErro("");
    let n = 0;
    for (const x of sel) {
      setSt(`Baixando ${++n} de ${sel.length}…`);
      try { await api("/api/fin/baixas", "POST", { usuarioId: user.id, tituloId: x.titulo.id, itemId: x.titulo.itemId, lancamentoId: x.lancamento.id, recompra: x.recompra }); setFeitas((f) => ({ ...f, [x.lancamento.id]: "ok" })); }
      catch (e) { setFeitas((f) => ({ ...f, [x.lancamento.id]: e.message })); }
    }
    setSt("");
  };
  const CONF = { ALTA: [C.green, C.greenSoft], MEDIA: [C.yellow, C.yellowSoft], BAIXA: [C.red, C.redSoft] };
  const qtdOk = Object.values(feitas).filter((v) => v === "ok").length;
  return (
    <div className="rounded-xl p-3" style={{ border: `1px solid ${C.green}55`, background: "#fff" }}>
      <div className="text-sm font-bold mb-1" style={{ color: C.navy }}>Baixas pelo extrato</div>
      <div className="text-[11px] mb-2" style={{ color: C.sub }}>Pagamentos e recebimentos do extrato que batem com contas em aberto (a pagar e a receber) pelo valor e pelo nome do credor/pagador. Confira e baixe as marcadas.</div>
      {erro && <div className="mb-2 p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!d && !erro && <div className="text-xs" style={{ color: C.sub }}><Loader2 size={13} className="inline animate-spin mr-1" /> Procurando no extrato…</div>}
      {d && !lista.length && <div className="text-xs" style={{ color: C.sub }}>Nenhum lançamento do extrato bateu com conta em aberto ({d.lancamentos} lançamento(s) × {d.titulos} conta(s)).</div>}
      {lista.length > 0 && (
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub }}><th /><th className="text-left px-2 py-1">No extrato</th><th className="text-right px-2 py-1">Valor</th><th className="text-left px-2 py-1">Conta em aberto</th><th className="text-right px-2 py-1">Valor</th><th className="text-left px-2 py-1">Por quê</th></tr></thead>
          <tbody>{lista.map((x) => {
            const f = feitas[x.lancamento.id];
            const [c, bg] = CONF[x.confianca];
            return (
              <tr key={x.lancamento.id} style={{ borderTop: `1px solid ${C.line}`, opacity: f === "ok" ? 0.55 : 1 }}>
                <td className="px-2 py-1.5 align-top">{f === "ok" ? <CheckCircle2 size={14} style={{ color: C.green }} /> : <input type="checkbox" checked={!!marc[x.lancamento.id]} onChange={(e) => setMarc((m) => ({ ...m, [x.lancamento.id]: e.target.checked }))} />}</td>
                <td className="px-2 py-1.5 align-top">
                  <div>{dBR(String(x.lancamento.data).slice(0, 10))} · {x.lancamento.historico}</div>
                  {x.lancamento.identificacao && <div className="text-[10px]" style={{ color: C.sub }}>{x.lancamento.identificacao}</div>}
                </td>
                <td className="px-2 py-1.5 align-top text-right whitespace-nowrap" style={{ color: x.lancamento.valor < 0 ? C.red : C.green }}>{moeda(x.lancamento.valor)}</td>
                <td className="px-2 py-1.5 align-top">
                  <div><span className="px-1 rounded text-[9px] font-bold mr-1" style={{ background: x.titulo.tipo === "PAGAR" ? C.redSoft : C.greenSoft, color: x.titulo.tipo === "PAGAR" ? C.red : C.green }}>{x.titulo.tipo === "PAGAR" ? "PAGAR" : "RECEBER"}</span>{x.titulo.titulo}</div>
                  <div className="text-[10px]" style={{ color: C.sub }}>{x.titulo.parceiro} · vence {dBR(String(x.titulo.vencimento).slice(0, 10))}</div>
                </td>
                <td className="px-2 py-1.5 align-top text-right whitespace-nowrap">{moeda(x.titulo.valor)}</td>
                <td className="px-2 py-1.5 align-top text-[10px]">
                  <span className="px-1 rounded font-bold mr-1" style={{ background: bg, color: c }}>{x.confianca}</span>
                  <span style={{ color: C.sub }}>{x.motivo}{x.dias ? ` · ${Math.abs(x.dias)} dia(s) ${x.dias > 0 ? "depois" : "antes"} do vencimento` : " · no vencimento"}{x.alternativas ? ` · +${x.alternativas} conta(s) parecida(s)` : ""}</span>
                  {f && f !== "ok" && <div style={{ color: C.red }}>{f}</div>}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      {lista.length > 0 && (
        <div className="flex items-center justify-end gap-3 mt-2">
          {qtdOk > 0 && <span className="text-xs font-semibold" style={{ color: C.green }}>{qtdOk} conta(s) baixada(s)</span>}
          <BtnP onClick={baixar} disabled={!sel.length || !!st}>{st && <Loader2 size={14} className="animate-spin" />} {st || `Baixar ${sel.length} selecionada(s)`}</BtnP>
        </div>
      )}
    </div>
  );
}

function BaixasModal({ user, competencia, arquivoId, onClose }) {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [i, setI] = useState(0);
  const [feitos, setFeitos] = useState([]);
  const [pulados, setPulados] = useState([]);
  const [ocupado, setOcupado] = useState(false);

  const url = arquivoId ? `/api/fin/baixas?u=${user.id}&arquivoId=${arquivoId}` : `/api/fin/baixas?u=${user.id}&competencia=${competencia}`;
  useEffect(() => { api(url).then(setD).catch((e) => setErro(e.message)); }, []);

  const atual = d?.sugestoes?.[i];
  const autorizar = async () => {
    setOcupado(true);
    try {
      await api("/api/fin/baixas", "POST", { usuarioId: user.id, tituloId: atual.titulo.id, itemId: atual.titulo.itemId, lancamentoId: atual.lancamento.id, recompra: atual.recompra });
      setFeitos((f) => [...f, atual]);
      setI((x) => x + 1);
    } catch (e) { setErro(e.message); }
    setOcupado(false);
  };
  const pular = () => { setPulados((p) => [...p, atual]); setI((x) => x + 1); };

  const CONF = { ALTA: [C.green, C.greenSoft], MEDIA: [C.yellow, C.yellowSoft], BAIXA: [C.red, C.redSoft] };
  // v177 — ao fechar, as sugestões já vistas (baixadas ou puladas) saem do aviso
  const fechar = async () => {
    const ids = (d?.sugestoes || []).slice(0, i).map((x) => x.lancamento.id);
    if (ids.length) await api("/api/fin/baixas", "POST", { usuarioId: user.id, acao: "vistas", ids }).catch(() => {});
    onClose();
  };

  return (
    <Modal titulo="Baixas pelo extrato" icone={Link2} onClose={fechar} largura={720}>
      {erro && <div className="mb-3 p-2 rounded text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!d && !erro && <div style={{ color: C.sub }}>Procurando no extrato…</div>}

      {d && !d.sugestoes.length && (
        <div className="text-sm text-center py-8" style={{ color: C.sub }}>
          Nenhum lançamento do extrato bateu com as contas previstas.<br />
          <span className="text-xs">Foram comparados {d.lancamentos} lançamento(s) com {d.titulos} conta(s) em aberto, aceitando até 12 dias de diferença na data (60 dias e juros de até 15% quando o nome do credor/pagador bate).</span>
        </div>
      )}

      {d && d.sugestoes.length > 0 && (
        <>
          <div className="flex items-center justify-between text-xs mb-3" style={{ color: C.sub }}>
            <span>{Math.min(i + 1, d.sugestoes.length)} de {d.sugestoes.length} sugestões</span>
            <span>{feitos.length} baixada(s) · {pulados.length} pulada(s)</span>
          </div>
          <div className="h-1.5 rounded-full mb-4 overflow-hidden" style={{ background: C.panel2 }}>
            <div style={{ width: `${(i / d.sugestoes.length) * 100}%`, height: "100%", background: C.accent }} />
          </div>

          {atual ? (
            <>
              <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 1fr" }}>
                <div className="rounded-xl p-3" style={{ background: C.panel2 }}>
                  <div className="text-[11px] font-semibold mb-1" style={{ color: C.sub }}>NO EXTRATO · {atual.lancamento.banco}</div>
                  <div className="font-semibold" style={{ color: C.text }}>{moeda(Math.abs(atual.lancamento.valor))}</div>
                  <div className="text-xs mt-1" style={{ color: C.text }}>{atual.lancamento.historico}</div>
                  {atual.lancamento.identificacao && <div className="text-[11px]" style={{ color: C.sub }}>{atual.lancamento.identificacao}</div>}
                  <div className="text-[11px] mt-1" style={{ color: C.sub }}>{dBR(String(atual.lancamento.data).slice(0, 10))}</div>
                </div>
                <div className="rounded-xl p-3" style={{ background: C.accentSoft }}>
                  <div className="text-[11px] font-semibold mb-1" style={{ color: C.accent }}>CONTA PREVISTA</div>
                  <div className="font-semibold" style={{ color: C.text }}>{moeda(atual.titulo.valor)}</div>
                  <div className="text-xs mt-1" style={{ color: C.text }}>{atual.titulo.titulo}</div>
                  <div className="text-[11px]" style={{ color: C.sub }}>{atual.titulo.parceiro}</div>
                  <div className="text-[11px] mt-1" style={{ color: C.sub }}>
                    vence {dBR(String(atual.titulo.vencimento).slice(0, 10))}
                    {atual.titulo.formaPagamento ? ` · ${FORMAS_PGTO[atual.titulo.formaPagamento]}` : ""}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-3 text-xs">
                <span className="px-2 py-0.5 rounded font-bold" style={{ background: CONF[atual.confianca][1], color: CONF[atual.confianca][0] }}>{atual.confianca}</span>
                <span style={{ color: C.sub }}>
                  {atual.diferenca === 0 ? "valor idêntico" : `${atual.diferenca > 0 ? "pagou" : "pagou"} ${moeda(Math.abs(atual.diferenca))} ${atual.diferenca > 0 ? "a mais" : "a menos"}`}
                  {" · "}
                  {atual.dias === 0 ? "no dia do vencimento" : `${Math.abs(atual.dias)} dia(s) ${atual.dias > 0 ? "depois" : "antes"} do vencimento`}
                  {atual.alternativas > 0 ? ` · ${atual.alternativas} outra(s) conta(s) também batem` : ""}
                </span>
              </div>

              <div className="flex justify-between gap-2 mt-5">
                <button onClick={pular} className="px-4 py-2 rounded-lg text-sm" style={{ color: C.sub }}>Pular</button>
                <button onClick={autorizar} disabled={ocupado} className="ce-bt ce-bt-p flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold"
                  style={{ background: C.green, color: "#fff", opacity: ocupado ? 0.6 : 1 }}>
                  <CheckCircle2 size={15} /> Autorizar a baixa
                </button>
              </div>
            </>
          ) : (
            <div className="text-center py-6">
              <CheckCircle2 size={36} style={{ color: C.green }} className="mx-auto" />
              <div className="font-semibold mt-2" style={{ color: C.text }}>Fim das sugestões</div>
              <div className="text-sm mt-1" style={{ color: C.sub }}>
                {feitos.length} conta(s) baixada(s){pulados.length ? ` · ${pulados.length} pulada(s), continuam em aberto` : ""}.
              </div>
              <button onClick={fechar} className="ce-bt ce-bt-p mt-4 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>Fechar</button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
export { BaixasModal };

// usados também pela tela do RH
export { Modal as ModalContas, Valor as ValorContas, C as CoresContas };
export { Rateio };   // v158: usado no movimento fiscal (ADM)

/* ============================================================
   ANALISAR COM IA — duplicidades e conta-caixa (v124)
   ============================================================ */
export function AnaliseTitulosModal({ user, tipo, dIni, dFim, contas, contasPorId, onClose }) {
  const [ini, setIni] = useState(dIni), [fim, setFim] = useState(dFim);
  const [r, setR] = useState(null), [rodando, setRodando] = useState(false), [erro, setErro] = useState("");
  const [feito, setFeito] = useState({});        // k → texto do que foi feito
  const [escolha, setEscolha] = useState({});    // k → contaId escolhida
  const [regra, setRegra] = useState({});        // k → aplicar nas demais do fornecedor
  const P = tipo === "PAGAR";
  const nomeC = (id) => (contasPorId[id] ? `${contasPorId[id].codigo} ${contasPorId[id].nome}` : "—");
  const [salvas, setSalvas] = useState(null);   // análises salvas (como na identificação)
  const mostrar = (j) => { setR(j); setFeito({}); setEscolha(Object.fromEntries(j.contas.map((c) => [c.k, c.contaSugeridaId]))); };
  const listar = () => api(`/api/fin/titulos/ia?u=${user.id}&tipo=${tipo}`).then((l) => setSalvas(Array.isArray(l) ? l : [])).catch(() => setSalvas([]));
  useEffect(() => { listar(); }, []);
  const rodar = async () => {
    setRodando(true); setErro(""); setR(null); setFeito({});
    try { mostrar(await api("/api/fin/titulos/ia", "POST", { usuarioId: user.id, tipo, dIni: ini, dFim: fim })); listar(); }
    catch (e) { setErro(e.message); }
    setRodando(false);
  };
  const abrir = async (id) => {
    setRodando(true); setErro(""); setR(null);
    try { mostrar(await api(`/api/fin/titulos/ia/${id}?u=${user.id}`)); } catch (e) { setErro(e.message); }
    setRodando(false);
  };
  const apagar = async (id) => {
    if (!(await confirmar("Apagar esta análise salva?"))) return;
    await api(`/api/fin/titulos/ia/${id}`, "DELETE", { usuarioId: user.id }).catch(() => {});
    listar();
  };
  const ignorar = (k) => {
    setFeito((f) => ({ ...f, [k]: "ignorado" }));
    if (r?.analiseId) api(`/api/fin/titulos/ia/${r.analiseId}`, "PATCH", { usuarioId: user.id, ignorar: k }).catch(() => {});
  };
  const quando = (d) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const excluir = async (g, t) => {
    try {
      await api(`/api/fin/titulos/${t.id}`, "DELETE", { usuarioId: user.id });
      setFeito((f) => ({ ...f, [`${g.k}|${t.id}`]: t.recorrenciaId ? "cancelada" : "excluída" }));
    } catch (e) { setErro(e.message); }
  };
  const aplicar = async (c) => {
    const contaId = Number(escolha[c.k]);
    if (!contaId) return setErro("Escolha a conta-caixa.");
    try {
      const j = await api("/api/fin/titulos/ia", "POST", { usuarioId: user.id, acao: "conta", id: c.titulo.id, contaId });
      let txt = j.recorrencia ? `aplicada na recorrência (${j.qtd} mês(es) em aberto)` : "aplicada";
      if (regra[c.k] && c.termo) {
        const x = await api("/api/fin/titulos/regra", "POST", { usuarioId: user.id, tipo, termo: c.termo, contaId, exceto: c.titulo.id, salvarRegra: true });
        txt += ` · +${x.qtd} conta(s) de ${c.termo}`;
      }
      setFeito((f) => ({ ...f, [c.k]: txt }));
    } catch (e) { setErro(e.message); }
  };
  const fonteTag = (f) => <span className="px-1.5 py-0.5 rounded text-[10px] font-bold" style={f === "IA" ? { background: C.roxoSoft, color: C.roxo } : { background: C.panel2, color: C.sub }}>{f}</span>;
  return (
    <Modal titulo={`Analisar com IA — contas ${P ? "a pagar" : "a receber"}`} icone={Wand2} onClose={onClose} largura={980}>
      <div className="flex flex-wrap items-end gap-2 mb-4">
        {/* v1137 — dia único */}
        <BotaoDia ini={ini} fim={fim} onDia={(v) => { setIni(v); setFim(v); }} />   {/* v1567 */}
        <label className="text-xs" style={{ color: C.sub }}>De<input type="date" value={ini} onChange={(e) => e.target.value && setIni(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm" style={{ border: `1px solid ${C.line}` }} /></label>
        <label className="text-xs" style={{ color: C.sub }}>Até<input type="date" value={fim} min={ini} onChange={(e) => e.target.value && setFim(e.target.value)} className="block rounded-lg px-2 py-1.5 text-sm" style={{ border: `1px solid ${C.line}` }} /></label>
        <BtnP onClick={rodar} disabled={rodando}>{rodando ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} {rodando ? "Analisando…" : r ? "Analisar de novo" : "Analisar"}</BtnP>
        <div className="text-xs flex-1" style={{ color: C.sub, minWidth: 260 }}>Procura contas lançadas em dobro e conta-caixa diferente do histórico (outras contas do fornecedor e a identificação do extrato).</div>
      </div>
      {erro && <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!r && !rodando && salvas && (
        <div>
          <div className="text-xs font-semibold mb-2" style={{ color: C.sub }}>{salvas.length ? "Análises salvas — abra uma anterior (sem custo) ou faça uma nova acima." : "Nenhuma análise salva ainda."}</div>
          {salvas.map((a) => (
            <div key={a.id} className="flex items-center gap-3 px-3 py-2 mb-1.5 rounded-lg text-xs" style={{ border: `1px solid ${C.line}` }}>
              <button onClick={() => abrir(a.id)} className="flex-1 text-left">
                <div className="font-semibold" style={{ color: C.navy }}>{quando(a.createdAt)} · {a.usuarioNome || "—"}{a.ia ? "" : " · só histórico"}</div>
                <div style={{ color: C.sub }}>período {dBR(a.dIni)} a {dBR(a.dFim)} · {a.analisadas} conta(s) · {a.nSugestoes} duplicidade(s) · {a.nIncong} conta(s)-caixa</div>
              </button>
              <button onClick={() => abrir(a.id)} className="px-2.5 py-1 rounded-lg font-semibold" style={{ border: `1px solid ${C.line}`, color: C.blue }}>Abrir</button>
              <button onClick={() => apagar(a.id)} title="Apagar" style={{ color: C.sub }}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      )}
      {rodando && <div className="flex items-center gap-2 py-8 justify-center text-sm" style={{ color: C.sub }}><Loader2 size={18} className="animate-spin" style={{ color: C.accent }} /> Analisando / carregando…</div>}
      {r && (
        <>
          <div className="flex items-center gap-2 mb-2 text-xs px-3 py-2 rounded-lg" style={{ background: C.panel2 }}>
            <span className="flex-1" style={{ color: C.text }}>{r.salva ? "Análise salva" : "Análise"} de <b>{r.criadaEm ? quando(r.criadaEm) : "agora"}</b>{r.usuarioNome ? ` por ${r.usuarioNome}` : ""} · período {dBR(r.dIni)} a {dBR(r.dFim)}{r.resolvidas ? ` · ${r.resolvidas} item(ns) já resolvido(s)` : ""}</span>
            <button onClick={() => { setR(null); listar(); }} className="underline" style={{ color: C.blue }}>análises salvas</button>
          </div>
          <div className="mb-3 text-xs" style={{ color: C.sub }}>
            {r.analisadas} conta(s) analisadas · {r.duplicidades.length} possível(is) duplicidade(s) · {r.contas.length} conta(s)-caixa para revisar{r.descartadas ? ` · ${r.descartadas} alerta(s) descartado(s) pela IA` : ""}
            {r.aviso && <div className="mt-1 font-semibold" style={{ color: C.yellow }}>{r.aviso}</div>}
          </div>

          <div className="font-bold text-sm mb-2" style={{ color: C.navy }}>Duplicidades</div>
          {!r.duplicidades.length && <div className="mb-4 text-xs" style={{ color: C.sub }}>Nenhuma duplicidade encontrada.</div>}
          {r.duplicidades.map((g) => (
            <div key={g.k} className="mb-3 rounded-lg" style={{ border: `1px solid ${C.line}` }}>
              <div className="px-3 py-2 text-xs flex items-center gap-2" style={{ background: C.panel2, opacity: feito[g.k] ? 0.5 : 1 }}>{fonteTag(g.fonte)}<span className="flex-1">{g.motivo}</span>
                {feito[g.k] ? <span className="font-bold text-[10px]" style={{ color: C.sub }}>IGNORADO</span> : <button onClick={() => ignorar(g.k)} className="underline" style={{ color: C.sub }} title="Não é duplicidade — não mostrar de novo nesta análise">ignorar</button>}
              </div>
              {g.titulos.map((t) => {
                const fz = feito[`${g.k}|${t.id}`];
                const manter = t.id === g.manterId;
                return (
                  <div key={t.id} className="px-3 py-2 text-xs flex items-center gap-3" style={{ borderTop: `1px solid ${C.line}`, opacity: fz ? 0.5 : 1 }}>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate" style={{ color: C.navy }}>{t.titulo} <span className="font-normal" style={{ color: C.sub }}>· {t.parceiro}{t.numeroDoc ? ` · ${t.numeroDoc}` : ""}</span></div>
                      <div style={{ color: C.sub }}>venc. {dBR(t.vencimento)} · {t.status === "PAGO" ? "PAGO" : t.previsao ? "PREVISÃO" : "EM ABERTO"}{t.recorrenciaId ? " · recorrência" : ""}{t.anexos ? ` · ${t.anexos} anexo(s)` : ""} · {nomeC(t.contaId)}</div>
                    </div>
                    <div className="font-bold whitespace-nowrap">{moeda(t.valor)}</div>
                    {manter ? <span className="px-2 py-1 rounded text-[10px] font-bold" style={{ background: C.greenSoft, color: C.green }}>MANTER</span>
                      : fz ? <span className="text-[10px] font-bold" style={{ color: C.sub }}>{fz.toUpperCase()}</span>
                      : t.status === "ABERTO" ? <button onClick={() => excluir(g, t)} className="ce-bt ce-bt-r px-2 py-1 rounded text-[11px] font-semibold" style={{ border: `1px solid ${C.red}55`, color: C.red }}>{t.recorrenciaId ? "Cancelar" : "Excluir"}</button>
                      : <span className="text-[10px]" style={{ color: C.sub }}>já paga</span>}
                  </div>
                );
              })}
            </div>
          ))}

          <div className="font-bold text-sm mt-5 mb-2" style={{ color: C.navy }}>Conta-caixa</div>
          {!r.contas.length && <div className="text-xs" style={{ color: C.sub }}>Nenhuma conta-caixa fora do padrão.</div>}
          {r.contas.map((c) => (
            <div key={c.k} className="mb-2 rounded-lg px-3 py-2 text-xs" style={{ border: `1px solid ${C.line}`, opacity: feito[c.k] ? 0.6 : 1 }}>
              <div className="flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold truncate" style={{ color: C.navy }}>{c.titulo.titulo} <span className="font-normal" style={{ color: C.sub }}>· {c.titulo.parceiro} · venc. {dBR(c.titulo.vencimento)}{c.titulo.recorrenciaId ? " · recorrência" : ""}</span></div>
                  <div className="flex items-center gap-1.5 mt-0.5">{fonteTag(c.fonte)}<span style={{ color: C.sub }}>{c.motivo}</span></div>
                </div>
                <div className="font-bold whitespace-nowrap">{moeda(c.titulo.valor)}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span style={{ color: C.red }}>atual: {c.contaAtualId ? nomeC(c.contaAtualId) : "SEM CONTA-CAIXA"}</span>
                <span style={{ color: C.sub }}>→</span>
                {feito[c.k] === "ignorado" ? <span className="font-bold text-[10px]" style={{ color: C.sub }}>IGNORADO — conta atual mantida</span> : feito[c.k] ? <span className="font-semibold" style={{ color: C.green }}>{nomeC(escolha[c.k])} · {feito[c.k]}</span> : (
                  <>
                    <div style={{ minWidth: 280, flex: 1 }}><ContaSelect conta={contasPorId[escolha[c.k]]} contas={contas.filter((x) => x.ativo !== false)} onPick={(id) => setEscolha((e) => ({ ...e, [c.k]: id }))} /></div>
                    {c.termo && !c.titulo.recorrenciaId && (
                      <label className="flex items-center gap-1" style={{ color: C.sub }} title={`Leva a conta para as demais contas em aberto com "${c.termo}" e grava a palavra-chave`}>
                        <input type="checkbox" checked={!!regra[c.k]} onChange={(e) => setRegra((x) => ({ ...x, [c.k]: e.target.checked }))} /> usar como regra ({c.termo})
                      </label>
                    )}
                    <button onClick={() => aplicar(c)} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.accent }}>Aplicar</button>
                    <button onClick={() => ignorar(c.k)} className="px-2 py-1.5 text-xs underline" style={{ color: C.sub }} title="A conta-caixa atual está certa — não mostrar de novo nesta análise">ignorar</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}

/* ---------- comprovantes do banco → baixa das contas (v124) ---------- */
const CONF_COR = { ALTA: [C.green, C.greenSoft], MEDIA: [C.yellow, C.yellowSoft], BAIXA: [C.red, C.redSoft] };
export function ComprovantesBaixa({ user, lista, arqs, onFeito }) {
  const ini = () => Object.fromEntries(lista.map((c) => [c.k, { tituloId: c.alvo && !c.jaBaixado && !c.propria ? String(c.alvo.id) : "", ok: !!(c.alvo && !c.jaBaixado && !c.propria && c.alvo.confianca !== "BAIXA") }]));
  const [esc, setEsc] = useState(ini);
  const [st, setSt] = useState(""), [erro, setErro] = useState("");
  const muda = (k, p) => setEsc((x) => ({ ...x, [k]: { ...x[k], ...p } }));
  const marcados = lista.filter((c) => esc[c.k]?.ok && esc[c.k]?.tituloId);
  const usados = {};
  marcados.forEach((c) => { usados[esc[c.k].tituloId] = (usados[esc[c.k].tituloId] || 0) + 1; });
  const repetida = Object.values(usados).some((n) => n > 1);
  const baixar = async () => {
    setSt("Baixando…"); setErro("");
    try {
      const itens = marcados.map((c) => ({ k: c.k, tituloId: Number(esc[c.k].tituloId), arquivo: c.arquivo, pagina: c.pagina, data: c.data, valor: c.valor, tipo: c.tipo, favorecido: c.final || c.favorecido, chave: c.chave, juros: c.juros || 0, multa: c.multa || 0, desconto: c.desconto || 0 }));
      const nomes = new Set(itens.map((i) => i.arquivo));
      const j = await api("/api/fin/titulos/documento", "POST", { usuarioId: user.id, acao: "baixarComprovantes", itens, arquivos: arqs.filter((a) => nomes.has(a.nome)) });
      if (j.erros?.length) setErro(j.erros.join(" · "));
      onFeito(`${j.baixadas} conta(s) baixada(s) pelos comprovantes, com o comprovante anexado.${j.erros?.length ? ` ${j.erros.length} com erro.` : ""}`);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  const total = marcados.reduce((a, c) => a + c.valor, 0);
  return (
    <div className="rounded-xl" style={{ border: `1px solid ${C.blue}55` }}>
      <div className="px-3 py-2.5 flex items-center gap-2 text-sm" style={{ background: C.blueSoft, borderRadius: "12px 12px 0 0" }}>
        <CheckSquare size={16} style={{ color: C.blue }} />
        <b style={{ color: C.navy }}>Comprovantes do banco — confirme as baixas</b>
        <span className="text-xs" style={{ color: C.sub }}>{lista.length} comprovante(s) · {lista.filter((c) => c.alvo).length} com conta encontrada</span>
      </div>
      <table className="w-full text-xs">
        <thead><tr style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>
          <th className="pl-3 py-2 w-6"></th><th className="px-2 py-2 text-left">Pago em</th><th className="px-2 py-2 text-left">Favorecido</th>
          <th className="px-2 py-2 text-right">Valor</th><th className="px-2 py-2 text-left">Conta a baixar</th>
        </tr></thead>
        <tbody>{lista.map((c) => {
          const e = esc[c.k] || {};
          const op = c.opcoes.find((o) => String(o.id) === String(e.tituloId)) || (c.alvo && String(c.alvo.id) === String(e.tituloId) ? c.alvo : null);
          const conf = op?.confianca && CONF_COR[op.confianca];
          const bloq = !!c.jaBaixado || c.propria;
          return (
            <tr key={c.k} style={{ borderBottom: `1px solid ${C.line}`, opacity: bloq || !e.ok ? 0.6 : 1, background: usados[e.tituloId] > 1 && e.ok ? C.redSoft : undefined }}>
              <td className="pl-3 py-2 align-top"><input type="checkbox" disabled={bloq || !e.tituloId} checked={!!e.ok && !!e.tituloId} onChange={(x) => muda(c.k, { ok: x.target.checked })} /></td>
              <td className="px-2 py-2 align-top whitespace-nowrap">{dBR(c.data)}<div className="text-[10px] font-bold" style={{ color: C.blue }}>{c.tipo}</div></td>
              <td className="px-2 py-2 align-top" style={{ maxWidth: 260 }}>
                <div className="font-semibold" style={{ color: C.navy }}>{c.final || c.favorecido}</div>
                {c.final && <div style={{ color: C.sub }}>via {c.favorecido}</div>}
                {c.descricao && c.descricao !== c.favorecido && <div style={{ color: C.sub }}>{c.descricao}</div>}
                {c.jaBaixado && <div className="font-semibold" style={{ color: C.red }}>Já usado na baixa de "{c.jaBaixado.titulo}"</div>}
                {c.aviso && !c.jaBaixado && <div style={{ color: C.yellow }}>{c.aviso}</div>}
              </td>
              <td className="px-2 py-2 align-top text-right font-bold whitespace-nowrap">{moeda(c.valor)}</td>
              <td className="px-2 py-2 align-top" style={{ minWidth: 300 }}>
                {bloq ? <span style={{ color: C.sub }}>—</span> : (
                  <>
                    <select value={e.tituloId || ""} onChange={(x) => muda(c.k, { tituloId: x.target.value, ok: !!x.target.value })} className="w-full rounded-lg px-2 py-1.5 text-xs" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
                      <option value="">— não baixar —</option>
                      {c.opcoes.map((o) => <option key={o.id} value={o.id}>{dBR(o.vencimento)} · {o.titulo} · {o.parceiro} · {moeda(o.valor)} ({o.confianca})</option>)}
                    </select>
                    {op && (
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        {conf && <span className="px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ color: conf[0], background: conf[1] }}>{op.confianca}</span>}
                        {c.alvo && String(c.alvo.id) === String(e.tituloId) && <span style={{ color: C.sub }}>{c.alvo.motivo}</span>}
                        {Math.abs(op.diferenca) > 0.02 && (op.explicada
                          ? <span className="font-semibold" style={{ color: C.green }}>conta {moeda(op.valor)}{c.juros ? ` + juros ${moeda(c.juros)}` : ""}{c.multa ? ` + multa ${moeda(c.multa)}` : ""}{c.desconto ? ` − desc. ${moeda(c.desconto)}` : ""} = pago {moeda(c.valor)} ✓</span>
                          : <span className="font-semibold" style={{ color: c.encargos > 0 ? C.red : C.yellow }}>pago {moeda(c.valor)} × conta {moeda(op.valor)}{c.encargos > 0 ? ` — diferença não bate com juros+multa (${moeda(c.encargos)})` : ""}</span>)}
                      </div>
                    )}
                  </>
                )}
              </td>
            </tr>
          );
        })}</tbody>
      </table>
      {erro && <div className="mx-3 my-2 text-xs p-2 rounded" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      <div className="flex items-center gap-2 px-3 py-2.5" style={{ background: C.panel2, borderRadius: "0 0 12px 12px" }}>
        <span className="text-xs flex-1" style={{ color: repetida ? C.red : C.sub }}>{repetida ? "A mesma conta foi escolhida para dois comprovantes." : `${marcados.length} baixa(s) · ${moeda(total)} · cada conta baixada leva a página do comprovante como anexo.`}</span>
        <BtnP onClick={baixar} disabled={!!st || !marcados.length || repetida}>{st ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} {st || `Baixar ${marcados.length} conta(s)`}</BtnP>
      </div>
    </div>
  );
}

// v543 — "i" amarelo ao lado do valor / vencimento alterado; o mouse mostra o que mudou
function AltInfo({ t, campo }) {
  const l = (Array.isArray(t.alteracoes) ? t.alteracoes : []).filter((a) => a.campo === campo);
  if (!l.length) return null;
  return <span className="inline-flex align-middle mx-1 cursor-help" title={l.map((a) => a.texto).join("\n")}><InfoI size={13} style={{ color: C.yellow }} /></span>;
}

/* ---------- v1027 — comprovantes enviados pelo celular ---------- */
function CartaoPendenteCel({ user, p, onFeito }) {
  const dd = p.dados || {};
  const [alvo, setAlvo] = useState(p.sugerida?.k || (p.escolher ? "" : p.opcoes?.[0]?.k) || "");
  const [data, setData] = useState(dd.data || "");
  const [valor, setValor] = useState(dd.valor ? brl(dd.valor) : "");
  const [busca, setBusca] = useState("");
  const [achadas, setAchadas] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const opcoes = useMemo(() => {
    const m = new Map();
    [...(p.opcoes || []), ...(achadas || [])].forEach((o) => { if (!m.has(o.k)) m.set(o.k, o); });
    return [...m.values()];
  }, [p.opcoes, achadas]);
  useEffect(() => {
    if (busca.trim().length < 2) { setAchadas(null); return; }
    const t = setTimeout(() => api(`/api/fin/comprovantes?u=${user.id}&busca=${encodeURIComponent(busca.trim())}`).then((j) => { setAchadas(j.contas || []); if (j.contas?.[0]) setAlvo(j.contas[0].k); }).catch(() => setAchadas([])), 400);
    return () => clearTimeout(t);
  }, [busca]);
  const escolhida = opcoes.find((o) => o.k === alvo);
  // v1722 — pagamento unificado: várias contas do favorecido que somam o comprovante
  const [marcG, setMarcG] = useState(() => new Set((p.grupo?.itens || []).map((o) => o.k)));
  const somaG = (p.grupo?.itens || []).filter((o) => marcG.has(o.k)).reduce((a, o) => a + Number(o.valor || 0), 0);
  const difG = Math.round(((dd.valor || 0) - somaG) * 100) / 100;
  const confirmarG = async () => {
    setOcupado(true); setErro("");
    try { const r = await api("/api/fin/comprovantes", "POST", { usuarioId: user.id, acao: "confirmarGrupo", id: p.id, alvos: [...marcG], data }); onFeito(r.texto); }
    catch (e) { setErro(e.message); setOcupado(false); }
  };
  const confirmarC = async () => {
    if (!alvo) { setErro("Escolha a conta."); return; }
    setOcupado(true); setErro("");
    try { const r = await api("/api/fin/comprovantes", "POST", { usuarioId: user.id, acao: "confirmar", id: p.id, alvo, data, valor: lerNum(valor) }); onFeito(r.texto); }
    catch (e) { setErro(e.message); setOcupado(false); }
  };
  const rejeitarC = async () => {
    if (!(await confirmar("Rejeitar este comprovante? Ele será excluído e a conta continua em aberto."))) return;
    setOcupado(true);
    try { const r = await api("/api/fin/comprovantes", "POST", { usuarioId: user.id, acao: "rejeitar", id: p.id }); onFeito(r.texto); }
    catch (e) { setErro(e.message); setOcupado(false); }
  };
  const optTxt = (o) => `${o.status === "PAGO" ? "[JÁ PAGA] " : ""}${o.itemId ? `[${o.grupo === "FREELANCER" ? "FREELANCER" : "TERCEIRIZADO"} · SEMANA] ` : ""}${dBR(o.vencimento)} · ${o.titulo}${o.parceiro && o.parceiro !== o.titulo ? ` · ${o.parceiro}` : ""} · R$ ${brl(o.valor)}`;
  return (
    <div className="rounded-xl mb-3 p-3" style={{ background: C.yellowSoft, border: `1px solid ${C.yellow}88`, boxShadow: `inset 4px 0 0 ${C.yellow}` }}>
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ background: "#F5B800", color: "#fff" }}>PENDENTE DE CONFIRMAÇÃO</span>
        <span className="text-[11px]" style={{ color: C.sub }}>enviado por {p.enviadoPor || "—"} em {new Date(p.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
        <a href={`/api/fin/comprovantes?u=${user.id}&id=${p.id}&arquivo=1`} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 text-xs font-semibold" style={{ color: C.blue }}><ExternalLink size={13} /> Ver comprovante</a>
      </div>
      <div className="text-sm font-bold" style={{ color: C.navy }}>{dd.favorecido || "Destinatário não lido"}{dd.tipo && dd.tipo !== "OUTRO" ? <span className="font-normal text-xs" style={{ color: C.sub }}> · {dd.tipo}</span> : null}</div>
      {dd.documento && <div className="text-[11px]" style={{ color: C.sub }}>CPF/CNPJ {fmtDoc(dd.documento)}</div>}
      {p.motivo && <div className="text-xs mt-1" style={{ color: C.yellow }}><b>Por que não baixou sozinho:</b> {p.motivo}</div>}
      {p.grupo?.itens?.length > 0 && (
        <div className="mt-2 rounded-lg p-2" style={{ background: C.panel, border: `1px solid ${C.green}55` }}>
          <div className="text-xs font-bold mb-1" style={{ color: C.green }}>Sugestão: pagamento unificado · {p.grupo.itens.length} conta(s) somam R$ {brl(p.grupo.soma)}</div>
          {p.grupo.itens.map((o) => (
            <label key={o.k} className="flex items-center gap-2 text-[11px] py-0.5 cursor-pointer" style={{ color: C.text }}>
              <input type="checkbox" checked={marcG.has(o.k)} onChange={() => setMarcG((m) => { const n = new Set(m); n.has(o.k) ? n.delete(o.k) : n.add(o.k); return n; })} />
              <span className="flex-1">{dBR(o.vencimento)} · {o.titulo}</span><b>R$ {brl(o.valor)}</b>
            </label>))}
          <div className="flex items-center gap-2 mt-1.5">
            <span className="text-[11px] flex-1" style={{ color: Math.abs(difG) > 1 ? C.red : C.sub }}>Marcadas R$ {brl(somaG)} · comprovante R$ {brl(dd.valor || 0)}{Math.abs(difG) >= 0.005 ? ` · diferença R$ ${brl(difG)}${Math.abs(difG) <= 1 ? " (fica anotada)" : " — passa de R$ 1,00"}` : " · bate"}</span>
            <button disabled={ocupado || !marcG.size || Math.abs(difG) > 1} onClick={confirmarG} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.green, opacity: ocupado || !marcG.size || Math.abs(difG) > 1 ? 0.5 : 1 }}>
              {ocupado ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Baixar {marcG.size} conta(s)</button>
          </div>
        </div>
      )}
      <div className="grid gap-2 mt-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
        <Campo t="Data do pagamento"><input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inp} style={inpS} /></Campo>
        <Campo t="Valor pago (R$)"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" className={inp} style={inpS} /></Campo>
        <Campo t="Procurar outra conta"><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="fornecedor, freelancer, título ou valor" className={inp} style={inpS} /></Campo>
      </div>
      <Campo t="Conta ou lançamento a baixar (inclui freelancers e terceirizados da semana)">
        <select value={alvo} onChange={(e) => setAlvo(e.target.value)} className={inp} style={inpS}>
          <option value="">— escolha a conta —</option>
          {opcoes.map((o) => <option key={o.k} value={o.k}>{optTxt(o)}</option>)}
        </select>
      </Campo>
      {achadas && !achadas.length && <div className="text-[11px] mt-1" style={{ color: C.sub }}>Nenhuma conta encontrada com "{busca}".</div>}
      {escolhida?.status === "PAGO" && <div className="text-[11px] mt-1" style={{ color: C.blue }}>Já está pago: confirmar só anexa o comprovante na conta.</div>}
      {/* v1182 — comprovante menor que a conta: baixa parcial */}
      {escolhida && escolhida.status !== "PAGO" && lerNum(valor) > 0 && lerNum(valor) < Number(escolhida.valor) - 0.01 && (
        <div className="text-[11px] mt-1 font-semibold" style={{ color: C.yellow }}>
          Baixa PARCIAL: paga {brl(lerNum(valor))} de {brl(Number(escolhida.valor))} · o saldo de {brl(Number(escolhida.valor) - lerNum(valor))} continua em aberto.
        </div>
      )}
      {erro && <div className="text-xs mt-1.5" style={{ color: C.red }}>{erro}</div>}
      <div className="flex justify-end gap-2 mt-2.5">
        <button disabled={ocupado} onClick={rejeitarC} className="ce-bt ce-bt-p ce-bt-r flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.panel, color: C.red, border: `1px solid ${C.red}66` }}><X size={14} /> Rejeitar</button>
        <button disabled={ocupado || !alvo} onClick={confirmarC} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.green, opacity: ocupado || !alvo ? 0.5 : 1 }}>
          {ocupado ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Confirmar e baixar</button>
      </div>
    </div>
  );
}
function PendentesCelModal({ user, itens, onClose, onMudou }) {
  const [msg, setMsg] = useState("");
  return (
    <Modal titulo="Comprovantes do celular · pendentes de confirmação" icone={Smartphone} onClose={onClose} largura={760}>
      {msg && <div className="mb-3 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: C.greenSoft, color: C.green }}>{msg}</div>}
      {!itens.length ? <div className="text-sm py-6 text-center" style={{ color: C.sub }}>Nenhum comprovante pendente.</div>
        : itens.map((p) => <CartaoPendenteCel key={p.id} user={user} p={p} onFeito={(t) => { setMsg(t); onMudou(); }} />)}
    </Modal>
  );
}
// v1032 — atalho do iPhone e WhatsApp ficam em Dados → Integrações → Comprovantes (embutido); fora dele, modal
function Moldura({ embutido, titulo, icone: Ico, onClose, largura, rodape, children }) {
  if (!embutido) return <Modal titulo={titulo} icone={Ico} onClose={onClose} largura={largura} rodape={rodape}>{children}</Modal>;
  return (
    <div className="rounded-xl mb-4" style={{ background: C.panel, border: `1px solid ${C.line}`, maxWidth: largura }}>
      <div className="font-semibold flex items-center gap-2 px-4 py-3" style={{ borderBottom: `1px solid ${C.line}`, color: C.navy }}>{Ico && <Ico size={17} style={{ color: C.accent }} />} {titulo}</div>
      <div className="p-4">{children}</div>
      {rodape && <div className="flex items-center justify-end gap-2 px-4 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2, borderRadius: "0 0 12px 12px" }}>{rodape}</div>}
    </div>
  );
}
export function AtalhoModal({ user, onClose, embutido }) {
  const [chave, setChave] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => { api(`/api/fin/comprovantes?u=${user.id}&chave=1`).then((j) => setChave(j.chave)).catch((e) => setErro(e.message)); }, []);
  const url = chave ? `${typeof window !== "undefined" ? window.location.origin : ""}/api/fin/comprovantes/enviar?t=${chave}` : "";
  const nova = async () => {
    if (!(await confirmar("Gerar uma nova chave? O atalho que já está no iPhone para de funcionar até você colar o novo endereço."))) return;
    try { setChave((await api("/api/fin/comprovantes", "POST", { usuarioId: user.id, acao: "novaChave" })).chave); } catch (e) { setErro(e.message); }
  };
  const passos = [
    <>No iPhone, abra o app <b>Atalhos</b> e toque em <b>+</b>. Dê o nome <b>Enviar ao ERP</b>.</>,
    <>Toque no <b>ⓘ</b> (detalhes) e ative <b>Mostrar na Folha de Compartilhamento</b>. Em <b>Recebe</b>, deixe <b>Imagens</b> e <b>PDFs</b>.</>,
    <>Adicione a ação <b>Obter Conteúdo do URL</b> e cole o endereço acima no campo URL.</>,
    <>Toque em <b>Mostrar Mais</b>: Método <b>POST</b> · Corpo da Solicitação <b>Formulário</b> · <b>Adicionar novo campo</b> do tipo <b>Arquivo</b>, chave <b>arquivo</b>, valor <b>Entrada do Atalho</b>.</>,
    <>Adicione a ação <b>Mostrar Resultado</b> com <b>Conteúdo do URL</b> (é a resposta do sistema).</>,
    <>Pronto. No WhatsApp, no app do banco, em Fotos ou Arquivos: <b>Compartilhar → Enviar ao ERP</b>. Um comprovante por vez.</>,
  ];
  return (
    <Moldura embutido={embutido} titulo="Comprovante pelo iPhone" icone={Smartphone} onClose={onClose} largura={embutido ? 900 : 640}>
      <div className="text-sm mb-3" style={{ color: C.text }}>
        Envie a foto ou o PDF do comprovante pelo menu Compartilhar do iPhone. O sistema lê o comprovante e:
        <ul className="list-disc ml-5 mt-1 text-xs" style={{ color: C.sub }}>
          <li><b style={{ color: C.green }}>baixa sozinho</b> quando o valor é igual, a data do pagamento é o vencimento e o nome do destinatário aparece no fornecedor (uma conta só);</li>
          <li>senão, guarda o comprovante como <b style={{ color: C.yellow }}>PENDENTE DE CONFIRMAÇÃO</b> (linha amarela): confirmar baixa e anexa; rejeitar exclui o comprovante;</li>
          <li><b style={{ color: C.navy }}>mútuos:</b> contrato, aditivo, termo de consolidação ou de quitação vai para o mútuo certo. Com as assinaturas digitais das duas partes, entra sozinho; senão, espera confirmação em Mútuos. Contrato em papel: mande todas as páginas no mesmo envio.</li>
        </ul>
      </div>
      <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Seu endereço (pessoal — não compartilhe)</div>
      {erro ? <div className="text-xs" style={{ color: C.red }}>{erro}</div> : !chave ? <Loader2 size={16} className="animate-spin" /> : (
        <div className="flex gap-2 items-center mb-1">
          <input readOnly value={url} onFocus={(e) => e.target.select()} className={inp} style={{ ...inpS, fontSize: 12 }} />
          <button onClick={async () => { if (await copiarTexto(url)) { setCopiado(true); setTimeout(() => setCopiado(false), 1800); } }} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white shrink-0" style={{ background: copiado ? C.green : C.navy }}>
            {copiado ? <CheckIco size={14} /> : <CopyIco size={14} />} {copiado ? "Copiado" : "Copiar"}</button>
        </div>
      )}
      <button onClick={nova} className="text-[11px] underline mb-4" style={{ color: C.sub }}>gerar nova chave</button>
      <div className="text-xs font-semibold mb-1.5" style={{ color: C.navy }}>Como criar o atalho (uma vez só)</div>
      <ol className="text-xs space-y-1.5">
        {passos.map((p, i) => <li key={i} className="flex gap-2"><span className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white" style={{ background: C.accent }}>{i + 1}</span><span>{p}</span></li>)}
      </ol>
      <div className="text-[11px] mt-3" style={{ color: C.sub }}>Dica: abra esta tela no próprio iPhone para copiar o endereço direto.</div>
    </Moldura>
  );
}

/* ---------- v1031 — comprovantes aos favorecidos pelo WhatsApp da empresa ---------- */
const foneTela = (f) => {
  const d = String(f || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(f || "");
};
const foneOk = (f) => { const d = String(f || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""); return d.length === 10 || d.length === 11; };
const ST_W = { A_ENVIAR: ["A ENVIAR", C.blue, C.blueSoft], ENVIADO: ["ENVIADO", C.green, C.greenSoft], ERRO: ["ERRO", C.red, C.redSoft], IGNORADO: ["NÃO ENVIAR", C.sub, C.panel2] };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function WhatsConexao({ user, estado, onMudou }) {
  const [qr, setQr] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const conectado = estado?.estado === "CONECTADO";
  // com o QR na tela, confere a cada 3 s se o celular já leu
  useEffect(() => {
    if (!qr) return;
    let vivo = true, n = 0;
    const tick = async () => {
      while (vivo && n++ < 60) {
        await espera(3000);
        try { const e = await api(`/api/fin/whats?u=${user.id}&estado=1`); if (e.estado === "CONECTADO") { setQr(null); onMudou(e); return; } } catch { /* tenta de novo */ }
        if (n % 12 === 0) { try { const r = await api("/api/fin/whats", "POST", { usuarioId: user.id, acao: "conectar" }); if (r.qr) setQr(r.qr); } catch { /* idem */ } }
      }
    };
    tick();
    return () => { vivo = false; };
  }, [qr ? 1 : 0]);
  const conectar = async () => {
    setOcupado(true); setErro("");
    try { const r = await api("/api/fin/whats", "POST", { usuarioId: user.id, acao: "conectar" }); if (r.qr) setQr(r.qr); else onMudou(r); }
    catch (e) { setErro(e.message); }
    setOcupado(false);
  };
  const desconectar = async () => {
    if (!(await confirmar("Desconectar o WhatsApp da empresa do ERP? Para voltar a enviar, será preciso ler o QR code de novo."))) return;
    setOcupado(true);
    try { onMudou(await api("/api/fin/whats", "POST", { usuarioId: user.id, acao: "desconectar" })); } catch (e) { setErro(e.message); }
    setOcupado(false);
  };
  return (
    <div className="rounded-lg p-3 mb-3" style={{ background: conectado ? C.greenSoft : C.yellowSoft, border: `1px solid ${conectado ? C.green : C.yellow}55` }}>
      <div className="flex items-center gap-2 text-sm">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: conectado ? C.green : estado?.estado === "FORA_DO_AR" ? C.red : C.yellow }} />
        <span className="flex-1">
          {conectado ? <>WhatsApp da empresa conectado{estado.numero ? <> · <b>{foneTela(estado.numero)}</b></> : null}{estado.perfil ? ` (${estado.perfil})` : ""}</>
            : estado?.estado === "FORA_DO_AR" ? <>Serviço do WhatsApp fora do ar. Se o deploy acabou de rodar, aguarde 1 minuto.</>
            : !estado ? "Conferindo a conexão…" : <>WhatsApp da empresa <b>não conectado</b>.</>}
        </span>
        {conectado ? <button disabled={ocupado} onClick={desconectar} className="text-[11px] underline" style={{ color: C.sub }}>desconectar</button>
          : estado && !qr && <button disabled={ocupado} onClick={conectar} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.green }}>
            {ocupado ? <Loader2 size={14} className="animate-spin" /> : <QrCode size={14} />} Conectar</button>}
      </div>
      {qr && (
        <div className="flex gap-4 items-center mt-3">
          <img src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`} alt="QR code" style={{ width: 220, height: 220, background: "#fff", borderRadius: 8 }} />
          <ol className="text-xs space-y-1.5" style={{ color: C.text }}>
            <li>1. Pegue o <b>celular da empresa</b> (não o seu).</li>
            <li>2. WhatsApp → <b>⋮ / Configurações</b> → <b>Aparelhos conectados</b>.</li>
            <li>3. <b>Conectar aparelho</b> e aponte para este QR code.</li>
            <li className="flex items-center gap-1" style={{ color: C.sub }}><Loader2 size={12} className="animate-spin" /> aguardando a leitura…</li>
          </ol>
        </div>
      )}
      {erro && <div className="text-xs mt-1.5" style={{ color: C.red }}>{erro}</div>}
    </div>
  );
}

export function WhatsModal({ user, onClose, embutido }) {
  const [estado, setEstado] = useState(null);
  const [itens, setItens] = useState(null);
  const [todos, setTodos] = useState(false);
  const [fones, setFones] = useState({});
  const srv = useRef({});   // v1763 — último telefone vindo do cadastro
  const [sel, setSel] = useState(() => new Set());
  const [env, setEnv] = useState(null);   // { feitos, total, atual }
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");
  const parar = useRef(false);
  useEffect(() => () => { parar.current = true; }, []);
  const carregar = () => api(`/api/fin/whats?u=${user.id}&dias=${todos ? 60 : 15}${todos ? "&todos=1" : ""}`).then((j) => {
    setEstado(j.estado); setItens(j.itens || []);
    // v1763 — sempre o telefone do cadastro de agora; só não troca o que está sendo digitado
    const antes = srv.current, novos = Object.fromEntries((j.itens || []).map((i) => [i.id, i.fone ? foneTela(i.fone) : ""]));
    srv.current = { ...antes, ...novos };
    setFones((f) => { const n = { ...f }; Object.keys(novos).forEach((k) => { if (n[k] == null || n[k] === antes[k]) n[k] = novos[k]; }); return n; });
    setSel((s) => s.size ? s : new Set((j.itens || []).filter((i) => i.status !== "ENVIADO" && i.status !== "IGNORADO" && i.fone).map((i) => i.id)));
  }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [todos]);
  useEffect(() => { const f = () => { if (document.visibilityState === "visible" && !env) carregar(); }; document.addEventListener("visibilitychange", f); window.addEventListener("focus", f); return () => { document.removeEventListener("visibilitychange", f); window.removeEventListener("focus", f); }; }, [todos, env]);
  // v1763 — saiu do campo: grava no cadastro na hora, sem precisar enviar
  const salvarFone = async (i, v) => {
    if (!foneOk(v) || foneTela(v) === srv.current[i.id]) return;
    try {
      const r = await api("/api/fin/whats", "POST", { usuarioId: user.id, acao: "telefone", id: i.id, fone: v });
      srv.current = { ...srv.current, [i.id]: foneTela(r.fone) }; setFones((f) => ({ ...f, [i.id]: foneTela(r.fone) }));
      setErro(""); setMsg(`Telefone de ${r.nome} salvo no cadastro: ${foneTela(r.fone)}.`); carregar();
    } catch (e) { setErro(e.message); }
  };
  const marcar = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const conectado = estado?.estado === "CONECTADO";
  const escolhidos = (itens || []).filter((i) => sel.has(i.id));
  const semFone = escolhidos.filter((i) => !foneOk(fones[i.id]));
  const enviarTodos = async () => {
    if (semFone.length) { setErro(`${semFone.length} selecionado(s) sem telefone válido. Informe o WhatsApp ou desmarque.`); return; }
    setErro(""); setMsg(""); parar.current = false;
    let ok = 0; const falhas = [];
    for (const [k, i] of escolhidos.entries()) {
      if (parar.current) break;
      setEnv({ feitos: k, total: escolhidos.length, atual: i.nome });
      try { await api("/api/fin/whats", "POST", { usuarioId: user.id, acao: "enviar", id: i.id, ...(fones[i.id] !== srv.current[i.id] ? { fone: fones[i.id] } : {}) }); ok++; }
      catch (e) { falhas.push(`${i.nome}: ${e.message}`); }
      // intervalo entre as mensagens (evita bloqueio do número)
      if (k < escolhidos.length - 1 && !parar.current) await espera(4000 + Math.random() * 3000);
    }
    setEnv(null); setSel(new Set());
    setMsg(`${ok} comprovante(s) enviado(s).${falhas.length ? ` ${falhas.length} com erro.` : ""}`);
    if (falhas.length) setErro(falhas.join(" · "));
    carregar();
  };
  const ignorar = async (i) => {
    try { await api("/api/fin/whats", "POST", { usuarioId: user.id, acao: "ignorar", id: i.id, voltar: i.status === "IGNORADO" }); carregar(); } catch (e) { setErro(e.message); }
  };
  const rodape = (
    <>
      <label className="flex items-center gap-1.5 text-xs mr-auto" style={{ color: C.sub }}>
        <input type="checkbox" checked={todos} onChange={(e) => { setTodos(e.target.checked); setSel(new Set()); }} /> mostrar também os já enviados / não enviar (60 dias)
      </label>
      {env ? <>
        <span className="text-xs flex items-center gap-1.5" style={{ color: C.text }}><Loader2 size={14} className="animate-spin" /> Enviando {env.feitos + 1} de {env.total}: {env.atual}</span>
        <button onClick={() => { parar.current = true; }} className="ce-bt ce-bt-p ce-bt-r px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ color: C.red, border: `1px solid ${C.red}66`, background: C.panel }}>Parar</button>
      </> : (
        <button disabled={!conectado || !escolhidos.length} onClick={enviarTodos} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white"
          style={{ background: C.green, opacity: !conectado || !escolhidos.length ? 0.5 : 1 }}><Send size={15} /> Enviar {escolhidos.length || ""} comprovante(s)</button>
      )}
    </>
  );
  return (
    <Moldura embutido={embutido} titulo="Comprovantes no WhatsApp da empresa" icone={Send} onClose={() => { parar.current = true; onClose?.(); }} largura={900} rodape={rodape}>
      <WhatsConexao user={user} estado={estado} onMudou={(e) => { setEstado(e); carregar(); }} />
      <div className="text-xs mb-2" style={{ color: C.sub }}>
        Comprovantes do celular já baixados (contas e lançamentos da semana). Cada favorecido recebe o seu, com a mensagem abaixo do nome. O telefone vem do cadastro do prestador ou do fornecedor; se você digitar um novo, ele fica salvo no cadastro na hora, mesmo sem enviar.
      </div>
      {msg && <div className="mb-2 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: C.greenSoft, color: C.green }}>{msg}</div>}
      {erro && <div className="mb-2 px-3 py-2 rounded-lg text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!itens ? <div className="py-6 flex justify-center"><Loader2 size={18} className="animate-spin" /></div>
        : !itens.length ? <div className="text-sm py-6 text-center" style={{ color: C.sub }}>Nenhum comprovante para enviar nos últimos {todos ? 60 : 15} dias.</div> : (
        <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
          <div className="flex items-center gap-2 px-3 py-2 text-[11px] font-semibold" style={{ background: C.panel2, color: C.sub }}>
            <input type="checkbox" checked={itens.length > 0 && itens.every((i) => i.status === "ENVIADO" || i.status === "IGNORADO" || sel.has(i.id))}
              onChange={(e) => setSel(e.target.checked ? new Set(itens.filter((i) => i.status !== "ENVIADO" && i.status !== "IGNORADO").map((i) => i.id)) : new Set())} />
            <span className="flex-1">FAVORECIDO · CONTA</span><span className="w-28 text-right">VALOR</span><span className="w-44">WHATSAPP</span><span className="w-24">SITUAÇÃO</span><span className="w-16" />
          </div>
          {itens.map((i) => {
            const [stT, stC, stB] = ST_W[i.status] || ST_W.A_ENVIAR;
            return (
              <div key={i.id} className="px-3 py-2 text-sm" style={{ borderTop: `1px solid ${C.line}`, opacity: i.status === "IGNORADO" ? 0.55 : 1 }}>
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={sel.has(i.id)} disabled={!!env} onChange={() => marcar(i.id)} />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate">{i.nome || i.favorecido || "—"}</div>
                    <div className="text-[11px] truncate" style={{ color: C.sub }}>{i.referencia}{i.data ? ` · pago em ${dBR(i.data)}` : ""}{i.cadastro === "MEM" || !i.cadastro ? " · sem cadastro" : ""}</div>
                  </div>
                  <div className="w-28 text-right font-semibold">{moeda(i.valor)}</div>
                  <input value={fones[i.id] ?? ""} disabled={!!env} placeholder="(81) 99999-9999" onChange={(e) => setFones((f) => ({ ...f, [i.id]: e.target.value }))}
                    onBlur={(e) => salvarFone(i, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    className={inp} style={{ ...inpS, width: 176, fontSize: 12, borderColor: sel.has(i.id) && !foneOk(fones[i.id]) ? C.red : C.line }} />
                  <span className="w-24"><span className="px-1.5 py-0.5 rounded text-[10px] font-bold" style={{ color: stC, background: stB }}>{stT}</span></span>
                  <button disabled={!!env} onClick={() => ignorar(i)} className="w-16 text-[11px] underline text-right" style={{ color: C.sub }}>{i.status === "IGNORADO" ? "voltar" : "não enviar"}</button>
                </div>
                {i.status === "ERRO" && i.erro && <div className="text-[11px] mt-1 ml-6" style={{ color: C.red }}>{i.erro}</div>}
                {i.status === "ENVIADO" && i.enviadoEm && <div className="text-[11px] mt-1 ml-6" style={{ color: C.green }}>enviado para {foneTela(i.fone)} em {new Date(i.enviadoEm).toLocaleString("pt-BR")}</div>}
              </div>
            );
          })}
        </div>
      )}
      {itens?.[0] && <div className="mt-3 text-[11px]" style={{ color: C.sub }}>Exemplo da mensagem: <span className="whitespace-pre-line" style={{ color: C.text }}>{itens[0].mensagem}</span></div>}
    </Moldura>
  );
}
