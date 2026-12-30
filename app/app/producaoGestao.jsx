"use client";
// v420 — Produção › Gestão: indicadores do PCP (a cada 1 min), lista por fase do processo e o pedido em tela grande
import React, { useEffect, useMemo, useRef, useState } from "react";
import { avisarMudanca, useAtualizaSozinho } from "./atualizacao";   // v1376
import { LinkXml, LinkPdf, LinkHtml } from "./docLinks";   // v1259
import { Ban, Loader2, Search, X, ChevronUp, ChevronDown, FileText, Pencil, MessageSquare, Send, RefreshCw, AlertTriangle, Trash2, Undo2, Link2, FileCode2, Truck, Printer, Paperclip, Factory, Filter, CalendarRange, ExternalLink, BarChart3, Store, FileX, CalendarCheck, Copy, Info } from "lucide-react";
import { FppResumo } from "./compras";
import { alerta, confirmar, perguntar, escolher } from "./dialogo";   // v424 — popups do sistema
import { ImportarNfs } from "./adm";
import { imprimirPedido, dadosImpressaoPp, dadosImpressaoPedido } from "./impressaoPedido";   // v638 — Imprimir PV / OP no card
import { DetalhePcp, AutoCampo } from "./acompanhamento";   // v1301
import { CasarPedidoModal, descasar } from "./casamentoNf";   // v555   // v450 — Incluir faturamento (XML e PDF, como no movimento fiscal)
import { lancaPP, gerencial } from "@/lib/acesso";
import { EntregasTerceiros } from "./nfeEntregas";   // v1357
import { abrirEtiqueta, destinatarioDe, faltasDestinatario } from "@/lib/etiquetaEnvio";   // v1076
import NfePedidoModal from "./nfePedido";   // v1192 — emitir NF-e do pedido direto na SEFAZ
import NfseLoteModal from "./nfseLote";   // v1242 — NFS-e (Emissor Nacional) dos pedidos de serviço
import { CancelarPedidoModal, CanceladosModal } from "./cancelarPedido";   // v1812
import Fechamentos from "./fechamentos";   // v1319 — fechamento mensal de clientes
import ConteudoImportacao from "./conteudoImportacao";   // v1034   // v728 — botão Editar no card do pedido

const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC", yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA",
  navy: "#001E41", trilho: "#E9EDF3",
};
const FASE_TXT = { DESIGN: "Design · layout", COMPRAS: "Compras", PROGRAMAR: "A programar", CORTE: "Corte", PERSONALIZACAO: "Personalização", COSTURA: "Costura", EXPEDICAO: "Expedição", REVENDA: "Revenda · aguardando chegada", CONCLUIDO: "Concluído", FORA: "Fora do PCP" };
const FASE_COR = { DESIGN: "#9E47FF", COMPRAS: C.yellow, PROGRAMAR: "#B54708", CORTE: C.blue, PERSONALIZACAO: "#7C5CD6", COSTURA: "#0E8F8F", EXPEDICAO: C.accent, REVENDA: "#B54708", CONCLUIDO: C.green, FORA: C.sub };
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (s) => (s ? `${String(s).slice(8, 10)}/${String(s).slice(5, 7)}/${String(s).slice(0, 4)}` : "—");
const dh = (s) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const dOnly = (s) => (!s ? "—" : /^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? dBR(s) : new Date(s).toLocaleDateString("pt-BR"));
const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const fmtFpp = (n) => (n ? String(n).padStart(5, "0") : "—");
const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ");

function Pizza({ p, cor, tam = 92 }) {
  const r = tam / 2 - 6, c = tam / 2, circ = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p || 0));
  return (
    <svg width={tam} height={tam} viewBox={`0 0 ${tam} ${tam}`} className="shrink-0">
      <circle cx={c} cy={c} r={r} fill="none" stroke={C.trilho} strokeWidth={11} />
      {v > 0 && <circle cx={c} cy={c} r={r} fill="none" stroke={cor} strokeWidth={11} strokeLinecap={v < 1 ? "round" : "butt"} strokeDasharray={`${circ * v} ${circ}`} transform={`rotate(-90 ${c} ${c})`} />}
      <text x={c} y={c} textAnchor="middle" dominantBaseline="central" style={{ fill: C.text, fontSize: 18, fontWeight: 600 }}>{Math.round(v * 100)}%</text>
    </svg>
  );
}
// v1141 — destaques (setinha): lista curta dentro do card, sem mudar o filtro
export function CardKpi({ rotulo, n, total, cor, ativo, onClick, sub, pecas, destaques, tituloDestaque, onPedido, extra, topo, pct }) {   // v1475 — também no Financeiro
  const [ab, setAb] = useState(false);
  return (
    <div role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === "Enter" && onClick?.()} className="rounded-xl p-4 text-left w-full cursor-pointer" style={{ background: C.panel, border: `1px solid ${ativo ? cor : C.line}`, borderTop: `3px solid ${cor}`, boxShadow: ativo ? `0 0 0 2px ${cor}33` : "none" }}>
      <div className="flex items-center gap-4">
        <Pizza p={pct ?? (total ? n / total : 0)} cor={cor} />
        <div className="flex-1 min-w-0">
          <div className="text-xs font-semibold" style={{ color: C.sub }}>{rotulo}</div>
          <div className="font-semibold" style={{ fontSize: 28, lineHeight: 1.1, color: C.text }}>{n}</div>
          <div className="text-[11px]" style={{ color: C.sub }}>{sub || `de ${total} pedido(s)`}</div>
          {pecas != null && <div className="text-xs font-semibold mt-0.5" style={{ color: C.text }}>{Number(pecas).toLocaleString("pt-BR")} peças</div>}
        </div>
        {destaques && destaques.length > 0 && <button type="button" onClick={(e) => { e.stopPropagation(); setAb(!ab); }} title={tituloDestaque} className="self-start p-1 rounded" style={{ color: ab ? cor : C.sub }}>{ab ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>}
      </div>
      {ab && destaques?.length > 0 && (
        <div className="mt-3 pt-2" style={{ borderTop: `1px solid ${C.line}` }} onClick={(e) => e.stopPropagation()}>
          {topo}
          <div className={`text-[10px] font-bold uppercase mb-1 ${topo ? "mt-3 pt-2" : ""}`} style={{ color: C.sub, borderTop: topo ? `1px solid ${C.line}` : "none" }}>{tituloDestaque}</div>
          {destaques.map((x) => (
            <button key={x.numero} type="button" onClick={() => onPedido?.(x.numero)} className="w-full flex items-center gap-2 py-1 text-xs text-left hover:bg-gray-50 rounded">
              <b style={{ color: C.navy }}>{x.numero}</b><span className="flex-1 truncate" style={{ color: C.sub }}>{x.cliente}</span>
              <span className="font-semibold whitespace-nowrap" style={{ color: x.cor || C.text }}>{x.lado}</span>
            </button>
          ))}
          {extra}
        </div>
      )}
    </div>
  );
}
// v1141 — caderno de notas da Operação: salva sozinho ~1 s depois de parar de digitar
function NotasOperacao({ user }) {
  const [txt, setTxt] = useState(null);
  const [st, setSt] = useState("");
  const tm = useRef(null);
  useEffect(() => { fetch(`/api/fin/notas?u=${user.id}&area=OPERACAO`).then((r) => r.json()).then((x) => { setTxt(String(x.texto || "").replace(/\s+/g, " ").trim() === NOTA_OP_PADRAO ? "" : (x.texto || "")); if (x.em) setSt(`salvo ${new Date(x.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}${x.por ? ` · ${x.por}` : ""}`); }).catch(() => setTxt("")); }, [user.id]);
  const mudar = (v) => {
    setTxt(v); setSt("…"); clearTimeout(tm.current);
    tm.current = setTimeout(async () => {
      setSt("salvando…");
      try { const r = await fetch("/api/fin/notas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, area: "OPERACAO", texto: v }) }); const x = await r.json(); if (!r.ok) throw new Error(x.error); setSt(`✓ salvo ${new Date(x.em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`); }
      catch { setSt("não salvou: escreva de novo ou recarregue"); }
    }, 1000);
  };
  return (
    <div className="rounded-xl p-4 mb-4" style={{ background: "#FFFDF3", border: "1px solid #EADFAE" }}>
      <div className="flex items-center gap-2 mb-2"><span className="font-semibold" style={{ color: C.navy }}>Caderno de notas</span>
        <span className="text-xs ml-auto" style={{ color: /não salvou/.test(st) ? C.red : C.sub }}>{st}</span></div>
      {txt == null ? <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>
        : <textarea value={txt} onChange={(e) => mudar(e.target.value)} placeholder={NOTA_OP_PADRAO}
            className="w-full rounded-lg p-3 text-sm outline-none" style={{ minHeight: 140, resize: "vertical", background: "#fff", border: "1px solid #EADFAE", color: C.text, lineHeight: 1.55 }} />}
    </div>
  );
}
// v1261 — todos os chips do PCP no mesmo formato: fundo cinza, letra colorida, mesmo tamanho e fonte
// v1652 — texto padrão do caderno de notas da operação (aparece acinzentado e some ao escrever)
const NOTA_OP_PADRAO = "Esse caderno de notas está disponível para todos os usuários. Quando houver alguma informação relevante que deva ser lembrada pela operação em algum momento, registre aqui, assim sempre que o encarregado de PCP ou diretor da operação entrarem nessa página, verão o que foi escrito. Lembre-se sempre de apagar o que não mais for útil.";
const Chip = ({ cor, children, titulo }) => <span title={titulo} className="inline-block text-[11px] leading-4 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ color: cor, background: C.panel2 }}>{children}</span>;
// v450 — a faturar / NF aguardando contas · v1261 — parcial (já tem NF, com saldo) separado de a faturar (concluído, sem NF)
const ChipFaturar = ({ f, saldo, nfs, semContas }) => (semContas ? <Chip cor={C.red} titulo="Faturado sem contas a receber que cubram o total: lance ou vincule as contas (card do pedido)">Sem contas</Chip>   // v1336
  : f === "FATURADO" ? <Chip cor={C.green} titulo={nfs || undefined}>Faturado</Chip>   // v1289 — a NF fica na coluna Documentos
  : f === "PARCIAL" ? <Chip cor={C.navy} titulo={`Já recebeu NF e ainda tem saldo a faturar${saldo > 0 ? `: ${brlK(saldo)}` : ""}`}>Faturado parcial</Chip>
  : f === "A_FATURAR" ? <Chip cor={C.accent} titulo="Concluído, aguardando o primeiro faturamento">A faturar</Chip>
  : f === "FECHAMENTO" ? <Chip cor={C.navy} titulo="Fatura no fechamento mensal do cliente (card Fechamentos)">Fechamento</Chip>   // v1319
  : f === "SEM_NOTA" ? <Chip cor={C.green} titulo="Faturado sem NF (a coluna Documentos mostra Sem nota)">Faturado</Chip>   /* v1555 */ : f === "NF_SEM_CONTAS" ? <Chip cor={C.red}>NF sem contas</Chip> : null);
// v1725 — faturado parcial: "i" ao lado de peças e valor; o clique mostra o já entregue (faturado) e o a entregar
function InfoParcial({ p, tipo }) {
  // v1729 — cartão fixo na tela (como o do FPD): não fica atrás nem é cortado pela rolagem da tabela
  const [pos, setPos] = useState(null);
  useEffect(() => {
    if (!pos) return;
    const f = () => setPos(null);
    window.addEventListener("scroll", f, true); window.addEventListener("resize", f); document.addEventListener("mousedown", f);
    return () => { window.removeEventListener("scroll", f, true); window.removeEventListener("resize", f); document.removeEventListener("mousedown", f); };
  }, [pos]);
  const pc = (n) => `${Number(n || 0).toLocaleString("pt-BR")} pç`;
  const aEntV = Number(p.aFaturar ?? p.total) || 0, jaV = Math.max(0, (Number(p.total) || 0) - aEntV);
  const aEntP = Number(p.pecasAberto ?? 0), jaP = Number(p.pecasFaturadas ?? Math.max(0, (p.pecas || 0) - aEntP));
  // v1728 — grade de 2 colunas: rótulos à esquerda, valores alinhados à direita, número e "pç" na mesma linha
  const L = ({ r, v, cor, b }) => <><span className="whitespace-nowrap" style={{ color: C.sub }}>{r}</span><span className={`whitespace-nowrap tabular-nums text-right ${b ? "font-bold" : "font-semibold"}`} style={{ color: cor || C.text }}>{v}</span></>;
  const W = 270;
  return (
    <>
      <button onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); const baixo = window.innerHeight - r.bottom > 170;
        setPos(pos ? null : { left: Math.max(8, Math.min(r.left + r.width / 2 - W / 2, window.innerWidth - W - 8)), ...(baixo ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) }); }}
        title="Faturado parcial: ver entregue e a entregar"><Info size={13} style={{ color: C.navy }} /></button>
      {pos && (
        <div onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} className="fixed z-50 rounded-lg p-3 shadow-xl text-xs text-left whitespace-nowrap" style={{ background: C.panel, border: `1px solid ${C.line}`, width: W, ...pos }}>
          <div className="font-bold mb-1.5" style={{ color: C.navy }}>Faturamento parcial · {tipo === "pecas" ? "peças" : "valor"}</div>
          <div className="grid items-baseline gap-x-6 gap-y-1" style={{ gridTemplateColumns: "1fr auto" }}>
            <L r="Pedido" v={tipo === "pecas" ? pc(p.pecas) : brl(p.total)} />
            <L r="Já entregue (faturado)" v={tipo === "pecas" ? pc(jaP) : brl(jaV)} cor={C.green} />
            <L r="A entregar" v={tipo === "pecas" ? pc(aEntP) : brl(aEntV)} cor={C.accent} b />
          </div>
          {p.nfsTxt && <div className="mt-1.5 pt-1.5 text-[11px] whitespace-normal" style={{ color: C.sub, borderTop: `1px solid ${C.line}` }}>{p.nfsTxt}</div>}
        </div>
      )}
    </>
  );
}
// v1556 — AAF: aguardando autorização de faturamento do vendedor. Passar o mouse mostra o motivo (se negado); clicar → autorizar (vendedor ou master)
const ChipAaf = ({ p, user, onMudou }) => {
  const [ab, setAb] = useState(false), [pos, setPos] = useState({ top: 0, left: 0 }), [ocup, setOcup] = useState(false);
  const A = p.aaf || {};
  const tit = A.status === "NEGADO" ? `Faturamento negado${A.por ? ` por ${A.por}` : ""}: ${A.obs || "—"}` : `Aguardando o vendedor${A.vendedor ? ` (${A.vendedor})` : ""} autorizar o faturamento ${A.tipo === "PARCIAL" ? "parcial" : "total"}`;
  const autorizar = async () => {
    setOcup(true);
    const r = await fetch("/api/fin/autfat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, id: A.id, acao: "autorizar" }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setOcup(false); setAb(false);
    if (r.error) return alerta(r.error);
    onMudou?.();
  };
  return (
    <span className="relative inline-block" onClick={(e) => e.stopPropagation()}>
      <button onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPos({ top: r.bottom + 4, left: Math.max(8, r.left - 60) }); setAb(!ab); }} title={tit}
        className="inline-flex items-center gap-1 text-[11px] leading-4 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ color: A.status === "NEGADO" ? C.red : C.yellow, background: C.panel2 }}>AAF{A.status === "NEGADO" ? " · negado" : ""}</button>
      {ab && <div className="fixed z-50 p-3 rounded-lg shadow-xl text-left text-xs" style={{ top: pos.top, left: pos.left, width: 260, background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="font-semibold mb-1" style={{ color: C.navy }}>Faturamento {A.tipo === "PARCIAL" ? "parcial" : "total"} · pedido {p.numero}</div>
        <div className="mb-2" style={{ color: C.sub }}>{tit}</div>
        <button disabled={ocup} onClick={autorizar} className="ce-bt ce-bt-p w-full px-3 py-1.5 rounded-md font-semibold text-white" style={{ background: C.green }}>{ocup ? "…" : "Autorizar faturamento"}</button>
        <div className="mt-1 text-[10px]" style={{ color: C.sub }}>Só o vendedor do pedido ou o master.</div>
      </div>}
    </span>
  );
};
const ChipStatus = ({ s }) => (s === "ATRASADO" ? <Chip cor={C.yellow}>Atrasado</Chip> : <Chip cor={C.blue}>Em dia</Chip>);
export const ChipFase = ({ f }) => <Chip cor={FASE_COR[f] || C.sub}>{FASE_TXT[f] || f}</Chip>;
// v641 — opções do filtro de status (um pedido pode ter mais de uma)
const FASES_UI = ["DESIGN", "COMPRAS", "PROGRAMAR", "CORTE", "PERSONALIZACAO", "COSTURA", "EXPEDICAO", "REVENDA", "CONCLUIDO"];
const STATUS_OPC = [["EM DIA", "Em dia"], ["ATRASADO", "Atrasado"], ["A_FATURAR", "A faturar"], ["PARCIAL", "Faturamento parcial"], ["FATURADO", "Faturado"], ["NF_SEM_CONTAS", "NF sem contas"], ["AAF", "AAF"], ["FECHAMENTO", "Fechamento"], ["INTERNO", "Interno (não fatura)"], ["CRITICA", "Com crítica"]];   // v1279 faturado e interno
const statusDe = (p) => [...new Set([p.status, p.faturar === "SEM_NOTA" ? "FATURADO" : p.faturar,   /* v1561 — sem nota conta como faturado */ p.semFaturar && !p.faturar ? "INTERNO" : null, p.critica ? "CRITICA" : null   /* v1409 — atraso de prazo não é crítica: só a data em vermelho */].filter(Boolean))];
// v1279 — coluna Entrega: providenciar → aguardando rota / coleta / retirada → entregue
const ENT_OPC = [["PROVIDENCIAR", "Providenciar entrega", C.yellow], ["AGUARD_ROTA", "Aguardando rota", C.blue], ["AGUARD_COLETA", "Aguardando coleta", C.navy], ["AGUARD_RETIRADA", "Aguardando retirada", C.accent], ["AGUARD_CR", "Aguardando CR", C.red], ["ENTREGUE_PARCIAL", "Entregue parcialmente", C.blue], ["ENTREGUE", "Entregue", C.green]];   // v1399
const etapaEnt = (e) => (!e ? null : e.etapa === "ENTREGUE" ? "ENTREGUE" : e.etapa === "ENTREGUE_PARCIAL" ? "ENTREGUE_PARCIAL" : e.etapa === "CONFIRMAR" && e.rotaConcluida ? "AGUARD_CR" : e.etapa === "EM_ROTA" || (e.etapa === "CONFIRMAR" && e.modo === "ROTA") ? "AGUARD_ROTA"
  : e.etapa === "AGENDAR_COLETA" || (e.etapa === "CONFIRMAR" && e.modo === "COLETA") ? "AGUARD_COLETA" : e.etapa === "CONFIRMAR" && e.modo === "RETIRADA" ? "AGUARD_RETIRADA" : "PROVIDENCIAR");
// v1022 — NF já emitida no KM (livsaida ou Monta notas): total ou parcial
const brlK = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ChipNfKm = ({ n }) => (!n ? null : n.total
  ? <span title={`NF ${n.nums} no KM · ${brlK(n.soma)}`}><Chip cor={C.green}>NF no KM</Chip></span>
  : <span title={`NF ${n.nums} no KM · ${brlK(n.soma)}${n.pecas ? ` · ${n.pecas} pç` : ""} · falta ${brlK(n.falta)}`}><Chip cor={C.navy}>Parcial · falta {brlK(n.falta)}</Chip></span>);
// v1259 — NF-e / NFS-e emitidas pelo ERP, na coluna de ações, com os mesmos links do Movimento fiscal (XML azul, PDF vermelho)
const DocsNf = ({ docs, u, onCce, onCancelar }) => (!docs?.length ? null : <span className="inline-flex items-center mr-1">{docs.map((d) => {
  const t = `${d.tipo} ${d.numero}${d.cancelada ? " (cancelada)" : ""}`;
  return <span key={`${d.tipo}${d.id}`} className="inline-flex items-center" style={d.cancelada ? { opacity: 0.45 } : undefined}>
    {d.tipo === "NF-e" && <LinkHtml href={`/api/tributario?u=${u}&acao=danfe&id=${d.id}`} titulo={`DANFE para imprimir · ${t}`} />}
    <LinkXml href={`/api/tributario?u=${u}&acao=${d.tipo === "NF-e" ? "nfeXml" : "nfseXml"}&id=${d.id}`} titulo={`XML · ${t}`} />
    <LinkPdf href={`/api/tributario?u=${u}&acao=${d.tipo === "NF-e" ? "danfePdf" : "nfseDanfse"}&id=${d.id}`} titulo={`${d.tipo === "NF-e" ? "DANFE" : "DANFSe"} em PDF · ${t}`} />
    {/* v1268 — CC-e só existe para NF-e (a NFS-e nacional não tem carta de correção: corrige-se cancelando e emitindo outra) */}
    {!d.cancelada && d.tipo === "NF-e" && onCce && <button onClick={(e) => { e.stopPropagation(); onCce(d); }} title={`Carta de correção · ${t}`} className="inline-flex items-center gap-0.5 ml-1.5 text-xs font-semibold" style={{ color: C.navy }}><Pencil size={12} /> CC-e</button>}
    {!d.cancelada && onCancelar && <button onClick={(e) => { e.stopPropagation(); onCancelar([d]); }} title={`Cancelar · ${t}`} className="inline-flex items-center gap-0.5 ml-1.5 text-xs font-semibold" style={{ color: C.red }}><X size={12} /> Cancelar</button>}
  </span>;
})}</span>);
// v1289 — coluna Documentos: só o chip de cada NF/NFS-e; clique abre o PDF em outra guia. Cancelada → fosca e riscada.
//   XML, cancelamento e CC-e ficam no Movimento fiscal.
const DocChip = ({ d, u, cheio, numero }) => {
  if (d.tipo === "CR") {   // v1430 — comprovante de recebimento (NF escaneada com o recebido / assinada)
    const h = `/api/producao/entrega?u=${u}&numero=${encodeURIComponent(numero || "")}&comprovante=1&arquivo=${d.arquivoId}&baixar=1`;   // v1529 — baixa direto
    return <a href={h} download onClick={(e) => e.stopPropagation()} title={`CR · comprovante de recebimento${d.numero ? ` da NF ${d.numero}` : ""} · baixar o PDF`}
      className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap overflow-hidden text-ellipsis${cheio ? " w-full" : ""}`} style={{ background: "#E8F1FF", color: C.navy, maxWidth: "100%" }}>CR{d.numero ? ` ${d.numero}` : cheio ? " sem NF" : ""}</a>;
  }
  const href = d.pdf ? `/api/tributario?u=${u}&acao=${d.pdf.acao}&id=${d.pdf.id}` : d.fiscalId ? `/api/fiscal/${d.fiscalId}?u=${u}&arq=pdf` : null;
  const rot = `${d.tipo === "NFS-e" ? "NFS-e" : d.tipo === "NFC-e" ? "NFC" : "NF"} ${d.numero}${d.empresa === "NORT" ? " NORT" : ""}`;   // v1402 — cupom (NFC-e) e nota da NORT identificados
  const tit = `${d.remessa ? "NF de REMESSA · " : ""}${d.tipo} ${d.numero}${d.cancelada ? " · CANCELADA" : ""}${d.pecas ? ` · ${d.pecas} pç` : ""}${d.valor ? ` · ${brlK(d.valor)}` : ""}${href ? " · abrir o PDF" : d.km ? " · emitida no KM (sem arquivo no ERP)" : ""}`;
  const est = { background: C.panel2, color: d.cancelada ? C.sub : C.green, opacity: d.cancelada ? 0.5 : 1, textDecoration: d.cancelada ? "line-through" : "none" };
  const cls = `inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap${cheio ? " w-full justify-between" : ""}`;
  const corpo = <>{d.remessa && <span title="NF de remessa (acompanha o transporte)" className="font-black" style={{ color: C.blue }}>R</span>}{rot}{cheio && <span className="font-normal" style={{ color: C.sub }}>{d.cancelada ? "cancelada" : [d.pecas ? `${d.pecas} pç` : null, d.valor ? brlK(d.valor) : null].filter(Boolean).join(" · ")}</span>}</>;   /* v1648 — peças da NF */
  return href ? <a href={href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title={tit} className={cls} style={est}>{corpo}</a>
    : <span title={tit} className={cls} style={est}>{corpo}</span>;
};
// v1289 · v1297 — coluna Documentos: uma NF → chip cinza com o nº em verde (abre o PDF); várias → chip "NFS" que abre um cartão com todas.
//   Cancelada → fosca e riscada. XML, cancelamento e CC-e ficam no Movimento fiscal.
const DocsChips = ({ docs: todos, u, aberto, setAberto, numero }) => {
  const crs = (todos || []).filter((d) => d.tipo === "CR");   // v1430 — CR ao lado das notas
  // v1546 — mais de um CR vira um chip "CR n" que abre a lista (antes cada CR quebrava linha e encavalava)
  if (crs.length) return <span className="inline-flex items-center justify-center gap-1" style={{ maxWidth: "100%" }}>{todos.some((d) => d.tipo !== "CR") && <DocsChips docs={todos.filter((d) => d.tipo !== "CR")} u={u} aberto={aberto} setAberto={setAberto} />}{crs.length === 1 ? <span className="min-w-0" style={{ maxWidth: 110 }}><DocChip d={crs[0]} u={u} numero={numero} /></span> : <DocsCartao docs={crs} u={u} rotulo="CR" titulo="Comprovantes de entrega" numero={numero} />}</span>;
  const docs = todos;
  if (!docs?.length) return <span className="text-xs" style={{ color: C.sub }}>—</span>;
  if (docs.length === 1) return <DocChip d={docs[0]} u={u} />;
  const validas = docs.filter((d) => !d.cancelada).length;
  return <DocsCartao docs={docs} u={u} aberto={aberto} setAberto={setAberto} validas={validas} />;
};
const DocsCartao = ({ docs, u, aberto: ab0, setAberto: set0, validas, rotulo = "NFS", titulo = "Notas do pedido", numero }) => {
  const [posNfs, setPosNfs] = useState({ top: 0, right: 8 });
  const [abL, setAbL] = useState(false);
  const aberto = set0 ? ab0 : abL, setAberto = set0 || setAbL;
  useEffect(() => { if (!aberto) return; const f = () => setAberto(false); window.addEventListener("scroll", f, true); window.addEventListener("resize", f); return () => { window.removeEventListener("scroll", f, true); window.removeEventListener("resize", f); }; }, [aberto]);
  return (
    <span className="relative inline-block">
      <button onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setPosNfs({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) }); setAberto(!aberto); }} title={rotulo === "CR" ? `${docs.length} comprovantes de entrega` : `${docs.length} notas (${validas} válida(s))`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: C.panel2, color: "#344054" }}>
        {rotulo} <span className="inline-flex items-center justify-center rounded-full text-[10px] font-bold" style={{ background: "#475467", color: "#fff", width: 16, height: 16, lineHeight: "16px" }}>{docs.length}</span></button>
      {aberto && <div onClick={(e) => e.stopPropagation()} className="fixed z-50 p-2 rounded-lg shadow-xl text-left" style={{ background: C.panel, border: `1px solid ${C.line}`, minWidth: 240, top: posNfs.top, right: posNfs.right, maxHeight: "60vh", overflowY: "auto" }}>   {/* v1537 — fora da tabela (que rola para o lado) para não ficar escondido */}
        <div className="flex items-center mb-1.5"><span className="text-[11px] font-semibold flex-1" style={{ color: C.sub }}>{titulo}</span><button onClick={() => setAberto(false)}><X size={13} style={{ color: C.sub }} /></button></div>
        <div className="flex flex-col gap-1">{docs.map((d, k) => <DocChip key={k} d={d} u={u} cheio numero={numero} />)}</div>
      </div>}
    </span>
  );
};
// v1735 — FPD: clicar lista o que está pronto e ainda não foi faturado (qtd, descrição, unitário, total), pela mesma conferência da NF
const FpdCartao = ({ p, user, veVal, onMontar, solto = false }) => {
  const [ab, setAb] = useState(false), [r, setR] = useState(null);
  const abrir = async (e) => {
    e.stopPropagation(); setAb(true); setR(null);
    setR(await fetch(`/api/tributario?u=${user?.id}&acao=fpd&numero=${encodeURIComponent(p.numero)}`, { cache: "no-store" }).then((x) => x.json()).catch((er) => ({ error: er.message })));
  };
  const rs = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const conf = r?.conferencia || [], l = conf.filter((c) => c.livre > 0), val = veVal && l.some((c) => c.total != null);
  const pc = l.reduce((a, c) => a + c.livre, 0), tot = l.reduce((a, c) => a + (c.total || 0), 0), pend = conf.reduce((a, c) => a + Math.max(0, c.saldo - (c.livre || 0)), 0);
  const semPar = conf.filter((c) => c.livre == null && c.saldo > 0);
  return (
    <>
      <button onClick={abrir} title={`FPD · ${p.pecasSemNf} peça(s) disponível(is) para faturar — clique para ver a lista`}
        className={`${solto ? "ml-1" : "absolute left-full ml-1.5 top-1/2 -translate-y-1/2"} inline-block text-[9px] leading-3 px-1.5 py-0.5 rounded-full font-bold`} style={{ color: "#fff", background: C.green }}>FPD</button>
      {ab && <div className="fixed inset-0 z-50 flex items-center justify-center p-6 text-left whitespace-normal" style={{ background: "rgba(0,30,65,.45)" }} onClick={(e) => { e.stopPropagation(); setAb(false); }}>
        <div className="rounded-xl w-full flex flex-col" style={{ background: C.panel, maxWidth: 760, maxHeight: "88vh" }} onClick={(e) => e.stopPropagation()}>
          <div className="flex items-start gap-3 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            <div className="flex-1"><div className="font-bold text-sm" style={{ color: C.navy }}>Disponível para faturar · pedido {p.numero}</div><div className="text-xs font-normal" style={{ color: C.sub }}>{p.cliente}</div></div>
            <button onClick={() => setAb(false)}><X size={16} style={{ color: C.sub }} /></button>
          </div>
          <div className="px-5 py-3 overflow-auto text-xs font-normal" style={{ color: C.text }}>
            {!r ? <div className="py-6 text-center" style={{ color: C.sub }}>Conferindo pedido, notas e PCP…</div>
              : r.error ? <div style={{ color: C.red }}>{r.error}</div>
              : <>
                {l.length > 0 ? <table className="w-full">
                  <thead><tr style={{ color: C.sub }}><th className="text-right font-semibold py-1 pr-3" style={{ width: 60 }}>Qtd</th><th className="text-left font-semibold">Descrição</th>{val && <><th className="text-right font-semibold" style={{ width: 90 }}>Valor unit.</th><th className="text-right font-semibold" style={{ width: 110 }}>Total</th></>}</tr></thead>
                  <tbody>{l.map((c) => <tr key={c.idx} style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="text-right font-bold py-1.5 pr-3 align-top">{c.livre}</td>
                    <td className="py-1.5"><div className="font-semibold">{c.descricao}</div><div className="text-[11px]" style={{ color: C.sub }}>{c.tamanhos?.length ? c.tamanhos.map((t) => `${t.tam}: ${t.qtd}`).join(" · ") : c.livre < c.saldo ? `${c.livre} pronta(s) de ${c.saldo} pendentes · o PCP não informa os tamanhos` : ""}</div></td>
                    {val && <><td className="text-right align-top py-1.5">{rs(c.unit)}</td><td className="text-right font-semibold align-top py-1.5">{rs(c.total)}</td></>}
                  </tr>)}</tbody>
                </table> : <div className="py-4 text-center" style={{ color: C.sub }}>{r.conferencia ? "Nada pronto para faturar agora." : `${p.pecasSemNf} peça(s) pronta(s), mas os itens deste pedido não têm par no PCP: confira na tela da nota.`}</div>}
                {pend > 0 && <div className="mt-2" style={{ color: C.sub }}>Ainda não liberadas: {pend} peça(s){conf.some((c) => c.emProducao?.length) ? ` em produção` : ""}.</div>}
                {semPar.length > 0 && <div className="mt-1" style={{ color: C.yellow }}>Sem par no PCP: {semPar.map((c) => `${c.descricao} (${c.saldo})`).join(", ")}.</div>}
                {(r.avisosSaldo || []).map((a) => <div key={a} className="mt-1" style={{ color: C.yellow }}>{a}</div>)}
              </>}
          </div>
          {l.length > 0 && <div className="flex items-center gap-3 px-5 py-3 text-white" style={{ background: C.navy }}><span className="text-xs font-semibold flex-1">TOTAL DISPONÍVEL · {pc} peça(s)</span>{val && <span className="text-base font-bold">{rs(tot)}</span>}</div>}
          <div className="flex justify-end gap-2 px-5 py-3"><button onClick={() => setAb(false)} className="px-3 py-1.5 rounded-lg text-xs" style={{ color: C.sub, border: `1px solid ${C.line}` }}>Fechar</button>
            <button onClick={() => { setAb(false); onMontar(); }} disabled={!r || !!r.error || (!!r.conferencia && !l.length)} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50" style={{ background: C.green }}>Montar a NF</button></div>
        </div>
      </div>}
    </>
  );
};
// v1268 — pedido com NF ativa (emitida pelo ERP, casada ou faturado) não pode ser excluído
const comNf = (p) => !!(p.faturado || p.parcial || (p.docs || []).some((d) => !d.cancelada));
const ChipStatusOpc = ({ v }) => (v === "EM DIA" || v === "ATRASADO" ? <ChipStatus s={v} /> : v === "INTERNO" ? <Chip cor={C.sub}>Interno</Chip> : v === "CRITICA" ? <span className="inline-flex items-center gap-1 text-xs" style={{ color: C.red }}><AlertTriangle size={13} /> Com crítica</span> : v === "AAF" ? <Chip cor={C.yellow}>AAF</Chip> : <ChipFaturar f={v} />);

// v1371 — faturamento sincronizado entre a Operação e o Movimento fiscal (mesma aba e outras abas abertas)
export const avisarFaturamento = () => avisarMudanca("faturamento");
export const useSyncFaturamento = (fn, intervalo = 30000) => useAtualizaSozinho(fn, intervalo);

export default function ProducaoGestao({ user, atalhos, ir, abrirPedido, componentes = {}, veVal = false, comercial = false }) {
  // v1565 — comercial: Comercial › Acompanhamento usa esta mesma lista (status, documentos e tela do pedido), filtrada pelo vendedor
  const [dTudo, setD] = useState(null);
  const gerCom = !comercial || gerencial(user);
  const [fVend, setFVend] = useState(null);   // null = ainda não definido (pré-preenche com o usuário quando ele é vendedor)
  const vendedores = useMemo(() => [...new Set((dTudo?.pedidos || []).map((p) => sem(p.vendedor)).filter(Boolean))].sort(), [dTudo]);
  const doUser = (v) => { const vv = sem(v), n = sem(user?.nome), c = sem(`${user?.nome || ""} ${user?.sobrenome || ""}`); return !!vv && (vv === n || vv === c || vv.split(/\s+/)[0] === n || c.startsWith(vv)); };
  useEffect(() => { if (comercial && fVend === null && dTudo) setFVend(vendedores.some(doUser) ? sem(user?.nome) : ""); }, [dTudo]);
  const d = useMemo(() => {
    if (!comercial || !dTudo) return dTudo;
    const v = sem(fVend || "");
    const pedidos = dTudo.pedidos.filter((p) => (gerCom ? true : doUser(p.vendedor)) && (!v || sem(p.vendedor).includes(v)));
    const em = pedidos.filter((p) => p.emAndamento);
    return { ...dTudo, pedidos, kpis: { andamento: em.length, emDia: em.filter((p) => p.status === "EM DIA").length, atrasados: em.filter((p) => p.status === "ATRASADO").length,
      semana: em.filter((p) => p.semana).length, faturar: em.filter((p) => p.faturar === "A_FATURAR").length, criticas: em.filter((p) => p.critica).length } };
  }, [dTudo, fVend, comercial]);
  // v729 — lançamento pela Produção (a guia Lançar pedido saiu) e pedidos do portal liberados que não entraram sozinhos
  const podeLancar = lancaPP(user);
  const gestaoAb = true;   // v1427 — indicadores sempre visíveis (sem o card Gestão operacional)
  const [portalPend, setPortalPend] = useState([]);
  const [rascunhos, setRascunhos] = useState([]);   // v777 — #62: pedidos em elaboração (fora da produção e dos indicadores)
  const lerPortalPend = () => fetch("/api/pp", { cache: "no-store", headers: { "x-usuario-id": String(user?.id || "") } }).then((r) => r.json())   // v1471 — quem não lança também vê os aguardando o financeiro
    .then((l) => { const a = Array.isArray(l) ? l : []; setPortalPend(podeLancar ? a.filter((p) => p.portalClienteId && p.portalStatus === "LIBERADO" && !p.efetivadoEm && !p.portalEncerrado) : []); setRascunhos(a.filter((p) => (p.status === "RASCUNHO" || p.status === "AGUARDANDO_APROVACAO" || p.status === "AGUARDANDO_ENTRADA") && !p.efetivadoEm)); }).catch(() => {});
  useEffect(() => { lerPortalPend(); const t = setInterval(lerPortalPend, 60000); return () => clearInterval(t); }, []);
  const editarPp = (ppId) => window.dispatchEvent(new CustomEvent("ce:ir", { detail: ppId ? { v: "editarPedido", ppId } : { v: "editarPedido", novo: true } }));
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState(null);
  const [q, setQ] = useState("");
  const [ord, setOrd] = useState({ k: "fase", dir: 1 });
  const [aberto, setAberto] = useState(null);
  useEffect(() => { const f = (e) => { if (e.detail?.v !== "pedido") setAberto(null); }; window.addEventListener("ce:ir", f); return () => window.removeEventListener("ce:ir", f); }, []);   // v1451 — ir para outra tela (lançar/editar pedido) fecha o card aberto
  const [lixeira, setLixeira] = useState(false);   // v552
  const [cancelarN, setCancelarN] = useState(null), [canceladosAb, setCanceladosAb] = useState(false);   // v1812
  const [fechAb, setFechAb] = useState(false);   // v1319
  const [casar, setCasar] = useState(null);   // v555 — nº do pedido para casar com NF
  const [fFase, setFFase] = useState([]);   // v641 — filtro por fase (clique no título da coluna)
  const [fStatus, setFStatus] = useState([]);   // v641 — filtro por status
  const [fEnt, setFEnt] = useState([]);   // v1279 — filtro da coluna Entrega
  const [docsAb, setDocsAb] = useState(null);   // v1297 — cartão com as NFs do pedido
  const [prontosDe, setProntosDe] = useState(null);   // v1300 — faturamento parcial disponível
  const [nfAuto, setNfAuto] = useState(null);   // v1300 — abre o pedido já com o monta notas dos itens prontos
  useEffect(() => { if (!docsAb) return; const f = () => setDocsAb(null); const t = setTimeout(() => window.addEventListener("click", f), 0); return () => { clearTimeout(t); window.removeEventListener("click", f); }; }, [docsAb]);
  const [menu, setMenu] = useState(null);   // "fase" | "status"
  // v553 — excluir só pela lista de pedidos da Produção, com justificativa obrigatória
  const excluir = async (p) => {
    const motivo = await perguntar(`Excluir o pedido ${p.numero} (${p.cliente})?\n\nEle vai para a lixeira (Excluídos) e deixa de aparecer na produção, compras, faturamento e previsões; o KM não o recria. Dá para restaurar.\n\nJustificativa (obrigatória):`, "");
    if (motivo === null || motivo === undefined) return;
    if (String(motivo).trim().length < 5) return alerta("Escreva a justificativa da exclusão (mínimo 5 caracteres).");
    const r = await fetch("/api/producao/lixeira", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ numero: p.numero, motivo, quem: nomeU(user) }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) return alerta(j.error || "Erro.");
    carregar();
  };
  // v645 — excluir vários de uma vez (uma justificativa para todos)
  const [marcados, setMarcados] = useState([]);
  const [cardCopia, setCardCopia] = useState(false);   // v1345
  const [nfseLote, setNfseLote] = useState(null);   // v1242 — números dos pedidos de serviço para emitir NFS-e
  const [entregaDe, setEntregaDe] = useState(null);   // v1272 — card de entrega
  const excluirVarios = async () => {
    const ps = (d?.pedidos || []).filter((p) => marcados.includes(p.numero));
    if (!ps.length) return;
    const motivo = await perguntar(`Excluir ${ps.length} pedido(s)?\n\n${ps.slice(0, 12).map((p) => `${p.numero} · ${p.cliente}`).join("\n")}${ps.length > 12 ? `\n… e mais ${ps.length - 12}` : ""}\n\nEles vão para a lixeira (Excluídos) e deixam de aparecer na produção, compras, faturamento e previsões; o KM não os recria. Dá para restaurar.\n\nJustificativa (obrigatória, vale para todos):`, "");
    if (motivo === null || motivo === undefined) return;
    if (String(motivo).trim().length < 5) return alerta("Escreva a justificativa da exclusão (mínimo 5 caracteres).");
    const erros = [];
    for (const p of ps) {
      const r = await fetch("/api/producao/lixeira", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ numero: p.numero, motivo, quem: nomeU(user) }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); erros.push(`${p.numero}: ${j.error || "erro"}`); }
    }
    setMarcados([]); carregar();
    if (erros.length) alerta(`Não excluídos:\n${erros.join("\n")}`);
  };
  // v1268 — cancelar NF-e / NFS-e emitidas pelo ERP (uma ou várias) e carta de correção da NF-e
  const postTrib = (corpo) => fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
  const cancelarDocs = async (docs) => {
    const ativos = docs.filter((x) => !x.cancelada);
    if (!ativos.length) return alerta("Nenhuma NF emitida pelo ERP para cancelar nestes pedidos (NF do KM se cancela no KM).");
    let cMotivo = 1;
    if (ativos.some((x) => x.tipo === "NFS-e")) { const m = await escolher("Motivo do cancelamento da NFS-e:", [{ valor: "1", texto: "Erro na emissão" }, { valor: "2", texto: "Serviço não prestado" }, { valor: "9", texto: "Outros" }]); if (!m) return; cMotivo = Number(m); }
    const j = await perguntar(`Cancelar ${ativos.length === 1 ? `a ${ativos[0].tipo} ${ativos[0].numero}` : `${ativos.length} notas (${ativos.map((x) => `${x.tipo} ${x.numero}`).join(", ")})`}?\n\nO cancelamento é definitivo: as contas a receber são canceladas e o pedido volta para "a faturar".\n\nJustificativa (mínimo 15 caracteres):`, "");
    if (j == null || j === false) return;
    const res = [];
    for (const x of ativos) {
      const r = await postTrib(x.tipo === "NFS-e" ? { acao: "cancelarNfse", id: x.id, cMotivo, justificativa: j } : { acao: "cancelarNfe", id: x.id, justificativa: j });
      res.push(r.error ? `✗ ${x.tipo} ${x.numero}: ${r.error}` : !r.ok ? `✗ ${x.tipo} ${x.numero}: ${r.erro || r.evento?.xMotivo || "recusado"}` : `✓ ${x.tipo} ${x.numero} cancelada${(r.desfeito?.avisos || []).length ? ` (⚠ ${r.desfeito.avisos.join("; ")})` : ""}`);
    }
    setMarcados([]); carregar();
    alerta(res.join("\n"));
  };
  const cceDoc = async (x) => {
    const t = await perguntar(`Carta de correção da NF-e ${x.numero}.\n\nNão pode corrigir valores, impostos, quantidades, remetente/destinatário nem data. A nova CC-e substitui as anteriores, então escreva a correção completa (mínimo 15 caracteres):`, "");
    if (t == null || t === false) return;
    const r = await postTrib({ acao: "cceNfe", id: x.id, correcao: t });
    alerta(r.error || (!r.ok ? `Recusada: ${r.evento?.xMotivo || "—"}` : `Carta de correção registrada (protocolo ${r.evento?.protocolo || "—"}).`));
  };
  // v1121 — só abre o pedido logo depois do clique que pediu (antes reabria toda vez que se voltava para Operação)
  useEffect(() => { if (abrirPedido?.numero && Date.now() - (abrirPedido.t || 0) < 8000) setAberto(String(abrirPedido.numero)); }, [abrirPedido?.t]);   // v450 — vindo da tarefa FATURAR
  const carregar = () => fetch("/api/producao/gestao").then(async (r) => { const x = await r.json(); if (!r.ok) throw new Error(x.error || "erro"); setD(x); setErro(""); }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);
  useSyncFaturamento(carregar, 60 * 1000);   // v1371 — faturou no Movimento fiscal (ou em outra aba): atualiza aqui

  // v1391 — pedido travado aguardando o pagamento da entrada (NORT, loja, Meridian): aparece na lista com o chip "Aguardando pagamento"
  const aguardPg = useMemo(() => rascunhos.filter((p) => p.status === "AGUARDANDO_ENTRADA" && p.numero && !(d?.pedidos || []).some((x) => x.numero === p.numero)).map((p) => {
    const br = (s) => (s && /^\d{2}\/\d{2}\/\d{4}$/.test(s) ? s.split("/").reverse().join("-") : null);
    return { aguardandoPg: true, ppId: p.id, numero: p.numero, cliente: p.clienteNome || "(sem cliente)", lancamento: p.emissao ? String(p.emissao).slice(0, 10) : String(p.createdAt || "").slice(0, 10),
      pecas: (p.itens || []).reduce((a, i) => a + (Number(i.quantidade) || 0), 0), total: Number(p.valorTotal) || 0, prazo: br(p.dtDespacho), previsto: null, fase: "AGUARDANDO_PG", faseIdx: -1,
      status: "EM DIA", nItens: p._count?.itens ?? 0, oc: p.oc || null, itensTxt: "", docs: [], tipoPedido: p.tipoPedido || null };
  }), [rascunhos, d]);
  const lista = useMemo(() => {
    if (!d) return [];
    const termos = sem(q).split(/\s+/).filter(Boolean);
    let l = [...d.pedidos, ...(!(comercial && (!gerCom || fVend)) && !filtro && !fFase.length && !fEnt.length && (!fStatus.length || fStatus.includes("EM DIA")) ? aguardPg : [])].filter((p) => !filtro || (p.emAndamento === false ? false : filtro === "emDia" ? p.status === "EM DIA" : filtro === "atrasados" ? p.status === "ATRASADO" : filtro === "semana" ? p.semana : filtro === "faturar" ? p.faturar === "A_FATURAR" : filtro === "criticas" ? !!p.critica : true));
    if (fFase.length) l = l.filter((p) => fFase.includes(p.fase) || (fFase.includes("FPD") && p.prontos?.length > 0));   // v1441 — FPD independe do status PCP
    if (fStatus.length) l = l.filter((p) => statusDe(p).some((x) => fStatus.includes(x)));
    if (fEnt.length) l = l.filter((p) => fEnt.includes(etapaEnt(p.entrega) || "SEM"));
    if (termos.length) l = l.filter((p) => { const hay = sem(`${p.numero} ${p.cliente} ${p.grupoCliente || ""} ${p.oc || ""} ${p.itensTxt} ${p.total.toFixed(2)} ${p.total.toFixed(2).replace(".", ",")}`); return termos.every((t) => hay.includes(t)); });
    const val = { fase: (p) => (p.faseIdx < 0 ? 99 : p.faseIdx), numero: (p) => p.numero, lancamento: (p) => p.lancamento || "", cliente: (p) => p.cliente || "", pecas: (p) => p.pecas, total: (p) => p.total,
      prazo: (p) => p.prazo || "9", previsto: (p) => p.previsto || "9", status: (p) => (p.status === "ATRASADO" ? 0 : 1),
      entrega: (p) => { const k = etapaEnt(p.entrega); return k ? ENT_OPC.findIndex((o) => o[0] === k) : 9; } };
    const f = val[ord.k] || val.fase;
    return [...l].sort((a, b) => { const x = f(a), y = f(b); const c = typeof x === "number" ? x - y : String(x).localeCompare(String(y)); return (c || String(a.prazo || "9").localeCompare(String(b.prazo || "9"))) * ord.dir; });
  }, [d, filtro, q, ord, fFase, fStatus, fEnt, aguardPg, fVend]);

  const Th = ({ k, children, w, centro }) => (
    <th onClick={() => setOrd((o) => ({ k, dir: o.k === k ? -o.dir : 1 }))} className={`${centro ? "text-center" : "text-left"} px-3 py-2 font-semibold cursor-pointer select-none whitespace-nowrap`} style={{ width: w }}>
      <span className="inline-flex items-center gap-1">{children}{ord.k === k && (ord.dir > 0 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}</span>
    </th>
  );
  // v641 — título de Fase/Status abre o filtro (seleção múltipla) e a ordenação
  const ThFiltro = ({ k, children, opcoes, sel, setSel, w }) => {
    const aberto = menu === k;
    const tog = (v) => setSel((a) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]));
    return (
      <th className="text-center px-3 py-2 font-semibold select-none whitespace-nowrap relative" style={{ width: w }}>
        <button onClick={(e) => { e.stopPropagation(); setMenu(aberto ? null : k); }} className="inline-flex items-center gap-1" style={{ color: sel.length ? C.accent : C.sub }}>
          {children}{sel.length ? <span className="px-1 rounded text-[10px] font-bold" style={{ background: C.accent, color: "#fff" }}>{sel.length}</span> : null}
          <Filter size={11} />{ord.k === k && (ord.dir > 0 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
        </button>
        {aberto && (
          <div onClick={(e) => e.stopPropagation()} className="absolute z-30 mt-1 rounded-lg shadow-xl py-1 font-normal" style={{ background: C.panel, border: `1px solid ${C.line}`, minWidth: 210, left: 0, color: C.text }}>
            {opcoes.map(([v, el, n]) => (
              <label key={v} className="flex items-center gap-2 px-3 py-1.5 cursor-pointer hover:bg-gray-50">
                <input type="checkbox" checked={sel.includes(v)} onChange={() => tog(v)} style={{ accentColor: C.accent }} />
                <span className="flex-1">{el}</span><span className="text-[11px]" style={{ color: C.sub }}>{n}</span>
              </label>
            ))}
            <div className="flex items-center gap-2 px-3 pt-1.5 mt-1 text-xs" style={{ borderTop: `1px solid ${C.line}` }}>
              <button onClick={() => setOrd({ k, dir: 1 })} className="flex items-center gap-0.5" style={{ color: C.sub }}><ChevronUp size={12} /> Ordenar</button>
              <button onClick={() => setOrd({ k, dir: -1 })} className="flex items-center gap-0.5" style={{ color: C.sub }}><ChevronDown size={12} /> Inverter</button>
              <span className="flex-1" />
              {sel.length > 0 && <button onClick={() => setSel([])} className="font-semibold" style={{ color: "#001E41" }}>Limpar</button>}
            </div>
          </div>
        )}
      </th>
    );
  };
  const conta = (fn) => (d ? d.pedidos.filter(fn).length : 0);
  const opFase = [...FASES_UI, "FORA"].map((f) => [f, <ChipFase f={f} />, conta((p) => p.fase === f)]).filter(([f, , n]) => n > 0 || fFase.includes(f))
    .concat([["FPD", <span className="inline-block text-[10px] px-2 py-0.5 rounded-full font-bold" style={{ color: "#fff", background: C.green }}>FPD</span>, conta((p) => p.prontos?.length > 0)]]);   // v1441
  const opEnt = [...ENT_OPC.map(([v, t, c]) => [v, <Chip cor={c}>{t}</Chip>, conta((p) => etapaEnt(p.entrega) === v)]), ["SEM", <span className="text-xs" style={{ color: C.sub }}>Sem entrega ainda</span>, conta((p) => !p.entrega)]].filter(([v, , n]) => n > 0 || fEnt.includes(v));
  const opStatus = STATUS_OPC.map(([v]) => [v, <ChipStatusOpc v={v} />, conta((p) => statusDe(p).includes(v))]).filter(([v, , n]) => n > 0 || fStatus.includes(v));
  useEffect(() => { if (!menu) return; const f = () => setMenu(null); window.addEventListener("click", f); return () => window.removeEventListener("click", f); }, [menu]);
  const k = d?.kpis;
  const pc = (f) => (d ? d.pedidos.filter((p) => (p.emAndamento ?? (!p.faturado && p.faturar !== "SEM_NOTA"))).filter(f).reduce((s0, p) => s0 + (Number(p.pecasAberto ?? p.pecas) || 0), 0) : 0);   // v1346 — só o que não foi faturado   // v422 — peças por card
  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div className="text-xs flex-1 flex items-center gap-2" style={{ color: C.sub }}>
          Lido do PCP a cada minuto{d?.sync?.em ? ` · última leitura ${dh(d.sync.em)}` : ""}
          {d?.sync?.erro && <span className="flex items-center gap-1" style={{ color: C.red }}><AlertTriangle size={12} /> {d.sync.erro}</span>}
          <button onClick={carregar} title="Atualizar" className="p-1 rounded" style={{ color: C.sub }}><RefreshCw size={13} /></button>
        </div>
        {/* v1240 — o pedido NORT agora chega como solicitação (tarefa "LANÇAR PEDIDO NORT") e é lançado aqui pelo PCP */}
        {podeLancar && !comercial && <button onClick={() => window.dispatchEvent(new CustomEvent("ce:ir", { detail: { v: "editarPedido", novo: true, nort: { canal: "NORT" } } }))} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold" style={BTN_SOB} title="Venda da NORT (até 70 peças): a Meridian cobra o custo da FPP"><Store size={13} /> Lançar pedido NORT</button>}
        {podeLancar && !comercial && <button onClick={() => editarPp(null)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold" style={BTN_SOB}><FileText size={13} /> Lançar pedido MERIDIAN</button>}
      </div>
      {podeLancar && !comercial && portalPend.length > 0 && <div className="rounded-lg px-4 py-3 mb-4 text-sm" style={{ background: C.yellowSoft, border: `1px solid ${C.yellow}55` }}>
        <div className="font-semibold mb-1 flex items-center gap-1" style={{ color: C.yellow }}><AlertTriangle size={14} /> Pedido(s) do portal liberado(s) que não entraram sozinhos — confira e efetive</div>
        {portalPend.map((p) => <div key={p.id} className="flex items-center gap-3 py-1" style={{ color: C.text }}>
          <span className="flex-1">Portal nº {String(p.portalNumero || "").padStart(4, "0")} · {p.clienteNome} · {p._count?.itens ?? 0} item(ns)</span>
          <button onClick={() => editarPp(p.id)} className="ce-bt px-3 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}>Abrir e efetivar</button></div>)}
      </div>}
      {/* v777 — #62: rascunhos — número reservado, fora do fluxo e dos indicadores até gerar o pedido */}
      {podeLancar && !comercial && rascunhos.filter((p) => p.status !== "AGUARDANDO_ENTRADA").length > 0 && <div className="rounded-lg px-4 py-3 mb-4 text-sm" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="font-semibold mb-1" style={{ color: C.text }}>Rascunhos e pedidos aguardando ({rascunhos.filter((p) => p.status !== "AGUARDANDO_ENTRADA").length}) <span className="text-xs font-normal" style={{ color: C.sub }}>· não contam em nenhum indicador até gerar o pedido</span></div>
        {rascunhos.filter((p) => p.status !== "AGUARDANDO_ENTRADA").map((p) => <div key={p.id} className="flex items-center gap-3 py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>
          {p.status === "AGUARDANDO_ENTRADA" ? <span className="text-[10px] px-2 py-0.5 rounded font-bold" style={{ background: C.yellowSoft, color: C.yellow }} title="Pedido NORT/loja: segue quando o financeiro baixar a entrada">AGUARDANDO A ENTRADA (FINANCEIRO)</span>
            : p.status === "AGUARDANDO_APROVACAO" ? <span className="text-[10px] px-2 py-0.5 rounded font-bold" style={{ background: "#FFF0E6", color: "#FF6B1A" }}>AGUARDANDO APROVAÇÃO DO DESCONTO</span>
            : <span className="text-[10px] px-2 py-0.5 rounded font-bold" style={{ background: C.yellowSoft, color: C.yellow }}>RASCUNHO{p.descontoAprov?.status === "REPROVADO" ? " · DESCONTO REPROVADO" : ""}</span>}
          <span className="font-semibold">{p.numero || "—"}</span>
          <span className="flex-1 truncate">{p.clienteNome || "(sem cliente)"} · {p._count?.itens ?? 0} item(ns){p.vendedor ? ` · ${p.vendedor}` : ""}{p.dtDespacho ? ` · despacho ${p.dtDespacho}` : ""}</span>
          {podeLancar && <button onClick={() => editarPp(p.id)} className="ce-bt px-3 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}>Continuar</button>}</div>)}
      </div>}
      {/* v618 — atalhos em cards grandes, acima dos indicadores */}
      {/* v618 — atalhos em cards grandes, acima dos indicadores · v927 — todos em branco; ao lado de Compras, o PCP do Maycon (abre em outra guia) */}
      {/* v1424 — cards compactos numa linha só, sem explicação: Compras > PCP > Estoque > Fechamentos > Análises > Gestão */}
      {(atalhos || []).length > 0 && (() => {
        const ach = (re) => atalhos.find((a) => re.test(a.key));
        const lista = [
          ach(/^compras/i),
          { key: "__pcp", label: "PCP · Cronograma", url: "https://pcp.meridianpro.com.br", icon: CalendarRange },
          ach(/estoque/i),
          { key: "__fech", label: "Fechamentos", icon: CalendarCheck, toggle: () => setFechAb(!fechAb), ab: fechAb },
          ach(/analise/i),
          ...atalhos.filter((a) => !/^compras|estoque|analise/i.test(a.key)),
        ].filter(Boolean);
        return <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(150px, 1fr))` }}>
          {lista.map((a) => { const Ico = a.icon;
            return <button key={a.key} onClick={() => (a.toggle ? a.toggle() : a.url ? window.open(a.url, "_blank", "noopener") : ir(a.key))} title={a.url ? `Abrir ${a.url}` : a.desc || a.label}
              className="card-asana flex items-center gap-2 px-3 py-2.5 rounded-xl text-left"
              style={{ background: C.panel, border: `1px solid ${a.ab ? C.accent : C.line}`, color: C.text, boxShadow: a.ab ? `0 0 0 2px ${C.accent}22` : "none" }}>
              {Ico && <Ico size={18} className="shrink-0" style={{ color: C.accent }} />}
              <span className="flex-1 min-w-0 truncate text-sm font-bold" style={{ color: C.navy }}>{a.label}</span>
              {a.url && <ExternalLink size={12} style={{ color: C.sub }} />}
              {a.toggle && (a.ab ? <ChevronUp size={14} style={{ color: C.sub }} /> : <ChevronDown size={14} style={{ color: C.sub }} />)}
            </button>; })}
        </div>; })()}
      {fechAb && <div className="mb-4"><Fechamentos user={user} /></div>}
      {erro && <div className="text-sm mb-3" style={{ color: C.red }}>{erro}</div>}
      {!d && !erro && <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Lendo o PCP…</div>}
      {d && (
        <>
          {(gestaoAb || !(atalhos || []).length) && <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
            <CardKpi rotulo="Pedidos em andamento" n={k.andamento} total={k.andamento} cor={C.navy} ativo={!filtro} onClick={() => setFiltro(null)} sub="total" pecas={pc(() => true)}
              tituloDestaque="5 maiores pedidos (peças)" onPedido={setAberto}
              destaques={d.pedidos.filter((p) => p.emAndamento ?? (!p.faturado && p.faturar !== "SEM_NOTA")).sort((a, b) => (Number(b.pecasAberto ?? b.pecas) || 0) - (Number(a.pecasAberto ?? a.pecas) || 0)).slice(0, 5).map((p) => ({ numero: p.numero, cliente: p.cliente, lado: `${Number(p.pecasAberto ?? p.pecas ?? 0).toLocaleString("pt-BR")} pç` }))}
              topo={(() => {   /* v1424 — primeiro as peças em aberto por etapa (soma = total do card) */
                const ems = d.pedidos.filter((p) => p.emAndamento ?? (!p.faturado && p.faturar !== "SEM_NOTA"));
                const t = {}; for (const p of ems) for (const [k, v] of Object.entries(p.pecasPorFase || {})) t[k] = (t[k] || 0) + v;
                const L = [["DESIGN", "Design"], ["COMPRAS", "Compras"], ["PROGRAMAR", "A programar"], ["CORTE", "Corte"], ["PERSONALIZACAO", "Personalização"], ["COSTURA", "Costura"], ["ARREMATE", "Arremate"], ["EXPEDICAO", "Expedição"], ["CONCLUIDO", "Concluído · a faturar"]];
                const ped = (k) => ems.filter((p) => (p.pecasPorFase || {})[k] > 0).length;
                return <div className="text-xs">
                  <div className="text-[10px] font-bold uppercase mb-1" style={{ color: C.sub }}>Peças em aberto por etapa</div>
                  {L.filter(([k]) => t[k] > 0).map(([k, l]) => <div key={k} className="flex justify-between py-0.5"><span style={{ color: C.sub }}>{l}</span><span><b>{Number(t[k]).toLocaleString("pt-BR")}</b> pç · {ped(k)} ped.</span></div>)}
                  <div className="flex justify-between pt-1 mt-1 font-semibold" style={{ borderTop: `1px dashed ${C.line}` }}><span>Total</span><span>{Object.values(t).reduce((a, v) => a + v, 0).toLocaleString("pt-BR")} pç</span></div>
                  {d.pcp && <div className="text-[10px] mt-1" style={{ color: C.sub }} title="Quadro do PCP: itens de A programar até Arremate, por OP (inclui OPs de pedidos internos e agrupamentos)">quadro do PCP: {Number(d.pcp.pecas || 0).toLocaleString("pt-BR")} pç · {d.pcp.pedidos} pedidos</div>}
                </div>; })()} />
            <CardKpi rotulo="Em dia" n={k.emDia} total={k.andamento} cor={C.green} ativo={filtro === "emDia"} onClick={() => setFiltro(filtro === "emDia" ? null : "emDia")} pecas={pc((p) => p.status === "EM DIA")} />
            <CardKpi rotulo="Atrasados" n={k.atrasados} total={k.andamento} cor={C.red} ativo={filtro === "atrasados"} onClick={() => setFiltro(filtro === "atrasados" ? null : "atrasados")} pecas={pc((p) => p.status === "ATRASADO")}
              tituloDestaque="5 mais atrasados" onPedido={setAberto}
              destaques={d.pedidos.filter((p) => p.status === "ATRASADO" && p.prazo).sort((a, b) => String(a.prazo).localeCompare(String(b.prazo))).slice(0, 5).map((p) => { const dias = Math.max(0, Math.round((Date.now() - new Date(`${String(p.prazo).slice(0, 10)}T12:00:00`).getTime()) / 86400000)); return { numero: p.numero, cliente: p.cliente, lado: `${dias} dia(s)`, cor: C.red }; })} />
            <CardKpi rotulo="Entrega na semana" n={k.semana} total={k.andamento} cor={C.accent} ativo={filtro === "semana"} onClick={() => setFiltro(filtro === "semana" ? null : "semana")} sub={`de ${k.andamento} · próximos 7 dias`} pecas={pc((p) => p.semana)} />
            <CardKpi rotulo="A faturar" n={k.faturar || 0} total={k.andamento} cor={C.accent} ativo={filtro === "faturar"} onClick={() => setFiltro(filtro === "faturar" ? null : "faturar")} sub={k.criticas ? `${k.criticas} com crítica` : "concluídos no PCP"} pecas={pc((p) => p.faturar === "A_FATURAR")} />
          </div>}
          {/* v1141 — caderno de notas da operação, acima da lista de pedidos */}
          {!comercial && <NotasOperacao user={user} />}
          <div className="flex items-center gap-2 mb-2">
            <div className="flex items-center gap-2 px-2 rounded" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
              <Search size={14} style={{ color: C.sub }} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, grupo, nº do pedido, valor ou item…" className="py-1.5 text-sm outline-none w-72" />
              {q && <button onClick={() => setQ("")} style={{ color: C.sub }}><X size={13} /></button>}
            </div>
            {comercial && gerCom && <AutoCampo valor={fVend || ""} setValor={setFVend} opcoes={vendedores} placeholder="VENDEDOR" largura={190} />}
            <div className="text-sm font-semibold flex-1 ml-1" style={{ color: C.navy }}>{lista.length} pedido(s){fFase.length ? ` · status PCP: ${fFase.map((x) => x === "FPD" ? "FPD" : FASE_TXT[x]).join(", ")}` : ""}{fStatus.length ? ` · posição comercial: ${fStatus.map((x) => STATUS_OPC.find((o) => o[0] === x)?.[1]).join(", ")}` : ""}{fEnt.length ? ` · entrega: ${fEnt.map((x) => ENT_OPC.find((o) => o[0] === x)?.[1] || "sem entrega").join(", ")}` : ""}{filtro ? ` · ${{ emDia: "em dia", atrasados: "atrasados", semana: "entrega na semana", faturar: "a faturar", criticas: "com crítica" }[filtro]}` : ""}</div>
            {/* v1242 — NFS-e em lote: todos os selecionados são pedidos de serviço */}
            {marcados.length > 0 && !comercial && (gerencial(user) || /ADM|FINANCEIRO/.test(String(user?.setor || ""))) && (d?.pedidos || []).filter((p) => marcados.includes(p.numero)).every((p) => p.tipoPedido === "SERVIÇO" && !comNf(p)) && <button onClick={() => setNfseLote([...marcados])} className="ce-bt ce-bt-p flex items-center gap-1 px-2.5 py-1.5 rounded text-sm font-semibold" style={{ background: C.navy, color: "#fff" }}><FileCode2 size={14} /> Emitir NFS-e de {marcados.length}</button>}
            {(() => { const ps = (d?.pedidos || []).filter((p) => marcados.includes(p.numero)); return ps.some(comNf) ? <>
              {/* v1289 — cancelamento de NF só pelo Movimento fiscal */}
              {ps.some((p) => !comNf(p)) && <span className="text-xs" style={{ color: C.sub }}>a seleção tem pedido sem NF: exclusão só separada</span>}</> : null; })()}
            {marcados.length > 0 && !comercial && !(d?.pedidos || []).filter((p) => marcados.includes(p.numero)).some(comNf) && <button onClick={excluirVarios} className="ce-bt ce-bt-p ce-bt-r flex items-center gap-1 px-2.5 py-1.5 rounded text-sm font-semibold" style={{ background: C.red, color: "#fff" }}><Trash2 size={14} /> Excluir {marcados.length} selecionado(s)</button>}
            {marcados.length > 0 && <button onClick={() => setCardCopia(true)} title="Card com os pedidos selecionados para copiar (imagem ou texto)" className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold" style={BTN_SOB}><Copy size={13} /> Card para copiar</button>}   {/* v1345 */}
            {marcados.length > 0 && <button onClick={() => setMarcados([])} className="text-xs" style={{ color: C.sub }}>limpar seleção</button>}
            {!comercial && <button onClick={() => setLixeira(true)} title="Pedidos excluídos" className="flex items-center gap-1 px-2.5 py-1.5 rounded text-sm" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.sub }}><Trash2 size={14} /> Excluídos</button>}
            {!comercial && podeLancar && <button onClick={() => setCanceladosAb(true)} title="Pedidos cancelados no todo ou em parte: ver o motivo e desfazer" className="flex items-center gap-1 px-2.5 py-1.5 rounded text-sm" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.sub }}><Ban size={14} /> Cancelados</button>}
          </div>
          <div className="rounded-lg" style={{ background: C.panel, border: `1px solid ${C.line}`, overflowX: "auto", paddingBottom: menu ? 260 : 0 }}>   {/* v1527 — sugestão #130: tela estreita rola para o lado em vez de esmagar o Cliente (espaço embaixo quando o filtro da coluna está aberto) */}
            <table className="w-full text-sm" style={{ tableLayout: "fixed", minWidth: 1852 }}>
              <thead style={{ background: C.panel2, color: C.sub }} className="text-xs">
                <tr><th className="pl-3 pr-1 py-2" style={{ width: 36 }}><input type="checkbox" title="Selecionar todos da lista" style={{ accentColor: C.accent }}
                  checked={lista.length > 0 && lista.every((p) => marcados.includes(p.numero))} onChange={(e) => setMarcados(e.target.checked ? [...new Set([...marcados, ...lista.map((p) => p.numero)])] : marcados.filter((n) => !lista.some((p) => p.numero === n)))} /></th><Th k="numero" w={96}>Pedido</Th><Th k="lancamento" w={108}>Lançamento</Th><Th k="cliente" w={260}>Cliente</Th><Th k="pecas" w={68} centro>Peças</Th><Th k="total" w={120} centro>Valor</Th><Th k="prazo" w={104} centro>Prazo</Th><Th k="previsto" w={116} centro>Prev. término</Th>{ThFiltro({ k: "fase", children: "Status PCP", opcoes: opFase, sel: fFase, setSel: setFFase, w: 190 })}{ThFiltro({ k: "status", children: "Posição comercial", opcoes: opStatus, sel: fStatus, setSel: setFStatus, w: 290 })}<th className="text-center px-3 py-2 font-semibold whitespace-nowrap" style={{ width: 180 }}>Documentos</th>{ThFiltro({ k: "entrega", children: "Entrega", opcoes: opEnt, sel: fEnt, setSel: setFEnt, w: 170 })}<th style={{ width: 112 }} /></tr>
              </thead>
              <tbody>
                {lista.map((p) => (
                  <tr key={p.numero} onClick={() => (p.aguardandoPg ? editarPp(p.ppId) : setAberto(p.numero))} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="pl-3 pr-1 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={marcados.includes(p.numero)} style={{ accentColor: C.accent }}
                      onChange={() => setMarcados((m) => (m.includes(p.numero) ? m.filter((x) => x !== p.numero) : [...m, p.numero]))} /></td>
                    <td className="px-3 py-2 font-semibold whitespace-nowrap" style={{ color: C.navy }}>{p.numero}</td>
                    <td className="px-3 py-2 whitespace-nowrap" style={{ color: C.sub }}>{dBR(p.lancamento)}</td>
                    <td className="px-3 py-2 pr-6" style={{ color: C.text }}>{p.cliente}<div className="text-[11px] truncate" style={{ color: C.sub }} title={p.itensTxt}>{p.nItens} item(ns){p.oc ? ` · OC ${p.oc}` : ""}</div>{p.cancelado && <div className="text-[10px] font-semibold" style={{ color: C.red }} title={`Motivo: ${p.cancelado.motivo}`}>{p.cancelado.tipo === "SALDO" ? "Saldo cancelado" : "Cancelado em parte"}: −{Number(p.cancelado.pecas).toLocaleString("pt-BR")} pç{veVal ? ` · −${brl(p.cancelado.valor)}` : ""}</div>}</td>
                    <td className="px-3 py-2 tabular-nums text-center" title={p.servico ? "Pedido de serviço: as peças são do cliente e não contam como peças em andamento nem faturadas" : undefined}><span className="inline-flex items-center gap-1">{p.pecas}{p.faturar === "PARCIAL" && <InfoParcial p={p} tipo="pecas" />}</span>{p.servico && <div className="text-[9px] font-semibold" style={{ color: C.sub }}>serviço</div>}</td>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap text-center"><span className="inline-flex items-center gap-1">{brl(p.total)}{p.faturar === "PARCIAL" && <InfoParcial p={p} tipo="valor" />}</span></td>
                    <td className="px-3 py-2 whitespace-nowrap text-center">{dBR(p.prazo)}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-center" style={{ color: p.criticaPrazo ? C.red : C.text, fontWeight: p.criticaPrazo ? 700 : 400 }} title={p.criticaPrazo || ""}>
                      <span className="inline-flex items-center gap-1">{dBR(p.previsto)}</span></td>
                    <td className="px-3 py-2 text-center"><span className="relative inline-flex items-center whitespace-nowrap justify-center">{p.aguardandoPg ? <Chip cor={C.yellow} titulo="Travado até o financeiro baixar a entrada (pagamento)">Aguardando financeiro</Chip> : <ChipFase f={p.fase} />}{p.prontos?.length > 0 && <FpdCartao p={p} user={user} veVal={veVal} onMontar={() => { setNfAuto({ numero: p.numero, itens: p.fase === "CONCLUIDO" || p.prontos.some((x) => x.saldo) ? null : p.prontos }); setAberto(p.numero); }} />}</span>{/^Aguardando layout/i.test(String(p.layout?.texto || "")) && <div className="text-[10px] mt-0.5" style={{ color: "#7E3AF2" }}>Aguardando layout</div>}</td>   {/* v1294 — sem nome do arte-finalista nem "itens sem layout" */}
                    <td className="px-3 py-2"><div className="flex items-center justify-center gap-1 whitespace-nowrap">{!p.faturado && p.faturar !== "SEM_NOTA" && <ChipStatus s={p.status} />}{p.faturar === "AAF" ? <ChipAaf p={p} user={user} onMudou={() => carregar()} /> : <ChipFaturar f={p.faturar} saldo={p.aFaturar} nfs={p.nfsTxt} semContas={p.semContasReceber} />}{p.nfCancelada && !p.faturado && <span title={`Obs.: ${p.nfCancelada}`}><AlertTriangle size={14} style={{ color: C.yellow }} /></span>}{p.critica && !p.faturado && <span title={p.critica}><AlertTriangle size={14} style={{ color: C.red }} /></span>}</div></td>
                    <td className="px-3 py-2 text-center">{p.faturar === "SEM_NOTA" && !(p.docs || []).some((x) => x.tipo !== "CR") ? <span className="inline-flex items-center gap-1"><Chip cor={C.sub} titulo="Faturado sem NF">Sem nota</Chip><DocsChips numero={p.numero} docs={(p.docs || []).filter((x) => x.tipo === "CR")} u={user.id} aberto={docsAb === p.numero} setAberto={(v) => setDocsAb(v ? p.numero : null)} /></span> : <DocsChips numero={p.numero} docs={p.docs} u={user.id} aberto={docsAb === p.numero} setAberto={(v) => setDocsAb(v ? p.numero : null)} />}</td>
                    <td className="px-3 py-2 text-center"><ChipEntrega e={p.entrega} onClick={() => setEntregaDe(p.numero)} /></td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">{!p.aguardandoPg && !comercial && <><button onClick={(e) => { e.stopPropagation(); setCasar(p.numero); }} title="Casar NF de venda com este pedido" className="p-1.5 rounded" style={{ color: p.pecasSemNf || p.faturar === "A_FATURAR" || p.faturar === "PARCIAL" ? C.accent : C.sub }}><Link2 size={15} /></button>{podeLancar && !p.faturado && p.faturar !== "SEM_NOTA" && <button onClick={(e) => { e.stopPropagation(); setCancelarN(p.numero); }} title="Cancelar o pedido, no todo ou em parte" className="p-1.5 rounded" style={{ color: C.sub }}><Ban size={15} /></button>}<button onClick={(e) => { e.stopPropagation(); if (comNf(p)) return alerta(`O pedido ${p.numero} tem NF emitida: cancele a NF antes de excluir.`); excluir(p); }} title={comNf(p) ? "Pedido com NF emitida: cancele a NF antes de excluir" : "Excluir pedido (lixeira)"} className="p-1.5 rounded" style={{ color: C.sub, opacity: comNf(p) ? 0.3 : 1 }}><Trash2 size={15} /></button></>}</td>
                  </tr>
                ))}
                {!lista.length && <tr><td colSpan={13} className="px-3 py-6 text-center text-sm" style={{ color: C.sub }}>Nenhum pedido.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {cardCopia && <CardCopiaPedidos titulo={`Pedidos${fStatus.length ? ` · ${fStatus.map((x) => STATUS_OPC.find((o) => o[0] === x)?.[1]).join(", ")}` : ""}`} pedidos={lista.filter((p) => marcados.includes(p.numero)).concat((d?.pedidos || []).filter((p) => marcados.includes(p.numero) && !lista.some((x) => x.numero === p.numero)))} onClose={() => setCardCopia(false)} />}
      {entregaDe && <EntregaModal numero={entregaDe} user={user} onClose={() => setEntregaDe(null)} onFeito={carregar} />}
      {aberto && <PedidoTela numero={aberto} user={user} componentes={componentes} veVal={veVal} nfAuto={nfAuto?.numero === aberto ? nfAuto : null} onClose={() => { setAberto(null); setNfAuto(null); carregar(); }} />}
      {/* v1300 — o que já está pronto para faturar e pergunta se cria o monta notas */}
      {prontosDe && <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(0,30,65,.45)" }} onClick={() => setProntosDe(null)}>
        <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full max-w-lg overflow-hidden shadow-2xl" style={{ background: C.panel }}>
          <div className="flex items-center px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            <div className="flex-1"><div className="font-bold" style={{ color: C.navy }}>Faturamento parcial disponível · pedido {prontosDe.numero}</div>
              <div className="text-xs" style={{ color: C.sub }}>{prontosDe.cliente} · {prontosDe.pecasSemNf} peça(s) concluída(s) na expedição sem NF</div></div>
            <button onClick={() => setProntosDe(null)}><X size={18} style={{ color: C.sub }} /></button>
          </div>
          <div className="p-5 text-sm">
            <div className="text-xs mb-2 font-semibold" style={{ color: C.sub }}>Itens prontos</div>
            <table className="w-full text-sm"><tbody>{prontosDe.prontos.map((x, i) => <tr key={i} style={{ borderTop: i ? `1px solid ${C.line}` : "none" }}><td className="py-1.5 pr-3">{x.itemCode && <span className="font-mono text-xs mr-1" style={{ color: C.sub }}>{x.itemCode}</span>}{x.produto || "—"}</td><td className="py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">{x.pecas} pç</td></tr>)}</tbody></table>
            <div className="mt-4 text-sm" style={{ color: C.text }}>Deseja criar um monta notas com esses itens?</div>
          </div>
          <div className="flex justify-end gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}` }}>
            <button onClick={() => setProntosDe(null)} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Agora não</button>
            <button onClick={() => { setNfAuto({ numero: prontosDe.numero, itens: prontosDe.prontos }); setAberto(prontosDe.numero); setProntosDe(null); }} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>Sim, criar monta notas</button>
          </div>
        </div>
      </div>}
      {casar && <CasarPedidoModal user={user} pedido={casar} onClose={() => setCasar(null)} onFeito={() => { carregar(); avisarFaturamento(); }} />}
      {cancelarN && <CancelarPedidoModal numero={cancelarN} user={user} onClose={() => setCancelarN(null)} onFeito={() => { carregar(); avisarFaturamento(); }} />}
      {canceladosAb && <CanceladosModal user={user} onClose={() => setCanceladosAb(false)} onFeito={() => { carregar(); avisarFaturamento(); }} />}
      {lixeira && <LixeiraPedidos user={user} onClose={() => setLixeira(false)} onRestaurado={carregar} />}
      {nfseLote && <NfseLoteModal numeros={nfseLote} user={user} onClose={() => { setNfseLote(null); setMarcados([]); carregar(); }} />}
    </div>
  );
}

// v552 — pedidos excluídos (lixeira): não influenciam nada no sistema; restaurar devolve tudo
function LixeiraPedidos({ user, onClose, onRestaurado }) {
  const [l, setL] = useState(null);
  const carregar = () => fetch("/api/producao/lixeira").then((r) => r.json()).then(setL).catch(() => setL([]));
  useEffect(() => { carregar(); }, []);
  const restaurar = async (x) => {
    if (!(await confirmar(`Restaurar o pedido ${x.numero} (${x.cliente || ""})? Ele volta para a produção, compras e faturamento.`))) return;
    const r = await fetch("/api/producao/lixeira", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "restaurar", numero: x.numero, quem: nomeU(user) }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) return alerta(j.error || "Erro.");
    carregar(); onRestaurado?.();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full max-w-3xl flex flex-col overflow-hidden shadow-2xl" style={{ background: C.panel, maxHeight: "85vh" }}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <Trash2 size={18} style={{ color: C.red }} /><div className="font-bold flex-1" style={{ color: C.navy }}>Pedidos excluídos</div>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="overflow-auto p-4">
          {!l ? <Loader2 size={18} className="animate-spin" style={{ color: C.sub }} /> : !l.length ? <div className="text-sm text-center py-6" style={{ color: C.sub }}>Nenhum pedido excluído.</div> : (
            <table className="w-full text-sm">
              <thead className="text-xs" style={{ color: C.sub }}><tr><th className="text-left px-2 py-1.5">Pedido</th><th className="text-left px-2">Cliente</th><th className="text-right px-2">Valor</th><th className="text-left px-2">Excluído</th><th /></tr></thead>
              <tbody>{l.map((x) => (
                <tr key={x.id} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td className="px-2 py-2 font-semibold" style={{ color: C.navy }}>{x.numero}</td>
                  <td className="px-2 py-2">{x.cliente}{x.motivo && <div className="text-[11px]" style={{ color: C.sub }}>Motivo: {x.motivo}</div>}</td>
                  <td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{x.total != null ? brl(x.total) : "—"}</td>
                  <td className="px-2 py-2 text-xs" style={{ color: C.sub }}>{dh(x.createdAt)}{x.excluidoPorNome ? ` · ${x.excluidoPorNome}` : ""}</td>
                  <td className="px-2 py-2 text-right"><button onClick={() => restaurar(x)} className="flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold ml-auto" style={{ border: `1px solid ${C.line}`, color: C.blue }}><Undo2 size={12} /> Restaurar</button></td>
                </tr>))}</tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

// v1073 — pedido SEM NF: contas a receber lançadas à mão (sugestão pelo prazo de pagamento do pedido, editável)
function SemNfModal({ numero, user, onClose, onFim }) {
  const [d, setD] = useState(null);
  const [linhas, setLinhas] = useState([]);
  const [erro, setErro] = useState("");
  const [salv, setSalv] = useState(false);
  const [semContas, setSemContas] = useState(false);   // v1291 — faturar sem NF sem lançar contas a receber
  const post = (b) => fetch("/api/producao/gestao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ numero, autorNome: nomeU(user), ...b }) }).then((x) => x.json()).catch(() => ({ error: "falha de conexão" }));
  useEffect(() => { post({ acao: "semNotaPrevia" }).then((r) => { if (r.error) return setErro(r.error); setD(r); if (r.interno) setSemContas(true); setLinhas(r.parcelas.length ? r.parcelas.map((x) => ({ valor: String(x.valor.toFixed(2)).replace(".", ","), venc: x.venc, obs: "" })) : r.jaLanc?.length ? [] : [{ valor: "", venc: new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), obs: "" }]); }); }, [numero]);   // v1727 — já coberto: sem linha vazia
  const nv = (s) => Number(String(s || "").replace(/\./g, "").replace(",", ".")) || 0;
  const soma = Math.round(linhas.reduce((a, l) => a + nv(l.valor), 0) * 100) / 100;
  const set = (i, k, v) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const jaSoma = Math.round((d?.jaLanc || []).reduce((a, x) => a + Number(x.valor || 0), 0) * 100) / 100;
  const coberto = !!d && (d.jaLanc || []).length > 0 && jaSoma >= Number(d.aFaturar || 0) - 0.01;   // v1727
  async function gravar() {
    setErro("");
    if (semContas) {
      if (!(await confirmar(`Faturar o pedido ${numero} sem NF e SEM lançar contas a receber?`))) return;
      setSalv(true); const r = await post({ acao: "semNota", valor: true, semContas: true }); setSalv(false);
      if (r.error) return setErro(r.error);
      return onFim(`Pedido ${numero} faturado sem NF, sem contas a receber lançadas.`);
    }
    const ps = linhas.filter((l) => !(coberto && !nv(l.valor))).map((l) => ({ valor: nv(l.valor), venc: l.venc, obs: l.obs }));   // v1727 — já coberto: linha vazia é ignorada
    if (ps.some((l) => !(l.valor > 0) || !l.venc)) return setErro("Preencha valor e vencimento de todas as parcelas.");
    if (d && !coberto && Math.abs(soma + jaSoma - d.aFaturar) > 0.01 && Math.abs(soma - d.aFaturar) > 0.01 && !(await confirmar(`A soma das parcelas (${brl(soma)}) é diferente do valor a faturar (${brl(d.aFaturar)}). Lançar mesmo assim?`))) return;
    setSalv(true);
    const r = await post({ acao: "semNota", valor: true, parcelas: ps });
    setSalv(false);
    if (r.error) return setErro(r.error);
    if (!(r.lancadas || []).length) return onFim(`Pedido ${numero} faturado sem NF. As contas a receber já lançadas no pedido cobrem o valor: nada novo lançado.`);
    onFim(`Pedido ${numero} faturado sem NF. Lançado no contas a receber: ${(r.lancadas || []).map((l) => `${l.tipo} ${brl(l.valor)} vence ${dBR(l.data)}`).join(" · ")}.`);
  }
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full max-w-2xl flex flex-col overflow-hidden shadow-2xl" style={{ background: C.panel, maxHeight: "85vh" }}>
        <div className="flex items-center px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="flex-1"><div className="font-bold" style={{ color: C.navy }}>Faturar sem NF · pedido {numero}</div>
            {d && <div className="text-xs" style={{ color: C.sub }}>{d.cliente} · total {brl(d.total)} · a faturar {brl(d.aFaturar)}</div>}</div>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-5 overflow-auto text-sm">
          {!d && !erro && <Loader2 className="animate-spin" size={18} style={{ color: C.sub }} />}
          {d && <>
            <div className="text-xs mb-3" style={{ color: C.sub }}>O pedido sai do "a faturar" e a demanda de faturamento é concluída. Confira e ajuste as contas a receber abaixo (sugestão pelo prazo de pagamento do pedido).</div>
            {<label className="flex items-center gap-2 text-sm font-semibold mb-3 cursor-pointer select-none" style={{ color: C.navy }}>
              <input type="checkbox" checked={semContas} onChange={(e) => setSemContas(e.target.checked)} style={{ accentColor: C.accent }} /> Não lançar contas a receber
              {d.interno && <span className="text-xs font-normal" style={{ color: C.sub }}>(pedido interno)</span>}</label>}   {/* v1339 — disponível para todo pedido */}
            {!d.interno && !semContas && <div className="text-xs mb-3 rounded-lg px-3 py-2" style={{ background: C.panel2, color: C.sub }}>Pedido vendido precisa de contas a receber. Se as contas já existem (ex.: cobradas na NF de outro pedido), use <b>Contas a receber › Vincular</b> no card do pedido.</div>}
            {!semContas && <>
            {d.jaLanc?.length > 0 && <div className="text-xs mb-3 rounded-lg px-3 py-2" style={{ background: C.panel2, color: C.sub }}>Já no contas a receber (lançadas no pedido): {d.jaLanc.map((x) => `${x.rotulo || `PARC ${x.n}/${x.de}`} ${brl(x.valor)} · ${dBR(x.venc)}`).join(" · ")} — {coberto ? <b style={{ color: C.green }}>já cobre o pedido: não precisa lançar nada, é só faturar.</b> : "aqui entra só o que falta."}</div>}
            <table className="w-full text-sm"><thead><tr className="text-xs" style={{ color: C.sub }}><th className="text-left py-1 w-10">#</th><th className="text-left py-1">Valor (R$)</th><th className="text-left py-1">Vencimento</th><th className="text-left py-1">Obs.</th><th /></tr></thead>
              <tbody>{linhas.map((l, i) => (
                <tr key={i}>
                  <td className="py-1 text-xs" style={{ color: C.sub }}>{i + 1}/{linhas.length}</td>
                  <td className="py-1 pr-2"><input value={l.valor} onChange={(e) => set(i, "valor", e.target.value)} inputMode="decimal" className="w-28 px-2 py-1 rounded text-right" style={{ border: `1px solid ${C.line}` }} /></td>
                  <td className="py-1 pr-2"><input type="date" value={l.venc} onChange={(e) => set(i, "venc", e.target.value)} className="px-2 py-1 rounded" style={{ border: `1px solid ${C.line}` }} /></td>
                  <td className="py-1 pr-2"><input value={l.obs} onChange={(e) => set(i, "obs", e.target.value)} placeholder="ex.: PIX, boleto…" className="w-full px-2 py-1 rounded" style={{ border: `1px solid ${C.line}` }} /></td>
                  <td className="py-1">{linhas.length > 1 && <button onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))} title="Remover parcela"><Trash2 size={14} style={{ color: C.sub }} /></button>}</td>
                </tr>))}</tbody>
            </table>
            <div className="flex items-center gap-3 mt-2">
              <button onClick={() => setLinhas((ls) => [...ls, { valor: "", venc: ls[ls.length - 1]?.venc || "", obs: "" }])} className="ce-bt text-xs font-semibold px-2 py-1 rounded" style={{ color: C.accent, border: `1px solid ${C.accent}` }}>+ parcela</button>
              {(() => { const ja = (d.jaLanc || []).reduce((a, x) => a + (Number(x.valor) || 0), 0), falta = Math.round((d.aFaturar - ja) * 100) / 100, dif = soma - falta;   // v1541 — desconta o que já está lançado (entrada)
                return <span className="ml-auto text-xs" style={{ color: Math.abs(dif) > 0.01 ? C.red : C.green }}>Soma {brl(soma)}{ja > 0 ? ` + já lançado ${brl(ja)}` : ""} {Math.abs(dif) > 0.01 ? `· diferença ${brl(dif)}` : "· confere com o a faturar"}</span>; })()}
            </div>
            </>}
          </>}
          {erro && <div className="text-xs mt-3 font-semibold" style={{ color: C.red }}>{erro}</div>}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}` }}>
          <button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button>
          <button onClick={gravar} disabled={!d || salv} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1" style={{ background: C.accent, color: "#fff", opacity: !d || salv ? 0.6 : 1 }}>{salv && <Loader2 size={14} className="animate-spin" />} {semContas ? "Faturar sem NF (sem contas)" : coberto && !linhas.length ? "Faturar sem NF" : "Lançar contas e faturar sem NF"}</button>
        </div>
      </div>
    </div>
  );
}

// ---------- pedido em tela grande ----------
// v1272 — entrega do pedido faturado: chip (gerenciar → em rota / coleta a agendar → confirmar → entregue) e card
// v1649 — entrega parcial: chip "Entregue parcialmente" com a bolinha do nº de entregas (abre cada entrega com data e NF);
//   havendo NF nova a entregar, embaixo vai o andamento dela (Providenciar entrega, Aguardando rota…)
const ChipEntrega = ({ e, onClick }) => {
  if (!e) return null;
  const k = etapaEnt(e), o = ENT_OPC.find((x) => x[0] === k);
  const lista = Array.isArray(e.lista) ? e.lista : [];
  const parcial = e.parcialEntregue || e.etapa === "ENTREGUE_PARCIAL";
  if (!parcial && !(e.etapa === "ENTREGUE" && lista.length > 1))
    return <button type="button" onClick={(ev) => { ev.stopPropagation(); onClick?.(); }} title={e.texto || ""}><Chip cor={o?.[2] || C.sub}>{o?.[1] || e.etapa}{e.etapa === "ENTREGUE" && e.entregueEm ? ` ${dOnly(String(e.entregueEm).slice(0, 10))}` : ""}</Chip></button>;
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      <span className="inline-flex items-center gap-1">
        <button type="button" onClick={(ev) => { ev.stopPropagation(); onClick?.(); }} title={e.texto || ""}><Chip cor={parcial ? C.blue : C.green}>{parcial ? "Entregue parcialmente" : `Entregue ${dOnly(String(e.entregueEm).slice(0, 10))}`}</Chip></button>
        <EntregasCartao lista={lista} pendentes={e.pendentes || []} />
      </span>
      {e.parcialEntregue && o && <button type="button" onClick={(ev) => { ev.stopPropagation(); onClick?.(); }} title={e.texto || ""}><Chip cor={o[2]}>NF {(e.pendentes || []).join(", ")}: {o[1].toLowerCase()}</Chip></button>}
    </span>
  );
};
const MODO_ENT = { ROTA: "rota", RETIRADA: "retirada", COLETA: "coleta" };
function EntregasCartao({ lista, pendentes }) {
  const [pos, setPos] = useState(null);
  useEffect(() => { if (!pos) return; const f = () => setPos(null); window.addEventListener("scroll", f, true); window.addEventListener("resize", f); document.addEventListener("mousedown", f);
    return () => { window.removeEventListener("scroll", f, true); window.removeEventListener("resize", f); document.removeEventListener("mousedown", f); }; }, [pos]);
  return (
    <>
      <button type="button" onClick={(ev) => { ev.stopPropagation(); const r = ev.currentTarget.getBoundingClientRect(); setPos(pos ? null : { top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) }); }}
        title={`${lista.length} entrega(s) — clique para ver`} className="inline-flex items-center justify-center rounded-full text-[10px] font-bold" style={{ background: "#475467", color: "#fff", width: 16, height: 16, lineHeight: "16px" }}>{lista.length}</button>
      {pos && <div onMouseDown={(ev) => ev.stopPropagation()} onClick={(ev) => ev.stopPropagation()} className="fixed z-50 p-2 rounded-lg shadow-xl text-left text-xs" style={{ background: C.panel, border: `1px solid ${C.line}`, minWidth: 240, top: pos.top, right: pos.right }}>
        <div className="flex items-center mb-1.5"><span className="text-[11px] font-semibold flex-1" style={{ color: C.sub }}>Entregas do pedido</span><button onClick={() => setPos(null)}><X size={13} style={{ color: C.sub }} /></button></div>
        <div className="flex flex-col gap-1">{lista.map((x, k) => (
          <div key={k} className="flex items-center justify-between gap-3 px-2 py-1 rounded-full font-semibold" style={{ background: C.panel2, color: C.green }}>
            <span>{k + 1}ª · {x.data ? dOnly(x.data) : "—"}</span>
            <span className="font-normal" style={{ color: C.sub }}>{x.nfs.length ? `NF ${x.nfs.join(", ")}` : x.semNota ? "sem nota" : "—"}{x.modo ? ` · ${MODO_ENT[x.modo] || x.modo.toLowerCase()}` : ""}</span>
          </div>))}
          {pendentes.length > 0 && <div className="px-2 py-1 rounded-full font-semibold" style={{ background: "#FEF0C7", color: C.yellow }}>a entregar · NF {pendentes.join(", ")}</div>}
        </div>
      </div>}
    </>
  );
}
const lerB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result)); fr.readAsDataURL(file); });
function EntregaModal({ numero, user, onClose, onFeito }) {
  const [d, setD] = useState(null), [modo, setModo] = useState(null), [f, setF] = useState({}), [busy, setBusy] = useState(false), [trocar, setTrocar] = useState(false);
  const [conf, setConf] = useState({ data: "", arqs: [], obs: "" });   // v1663 — vários arquivos no CR
  useEffect(() => { fetch(`/api/producao/entrega?u=${user.id}&numero=${encodeURIComponent(numero)}`).then((r) => r.json()).then((x) => {
    if (x.error) { alerta(x.error); return onClose(); }
    setD(x); setModo(x.estado?.modo || x.estado?.sugestao || "ROTA"); setF({ data: x.hoje, endereco: x.endereco, contato: x.contato, telefone: x.telefone, obs: "" }); setConf((c) => ({ ...c, data: x.hoje }));
  }); }, [numero]);
  const post = async (corpo) => {   // v1398 — sem resposta em 25 s: avisa em vez de ficar em "salvando…"
    setBusy(true); const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 25000);
    const r = await fetch("/api/producao/entrega", { signal: ctl.signal, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, numero, ...corpo }) })
      .then(async (x) => { const j = await x.json().catch(() => null); return j || { error: `O servidor respondeu ${x.status} sem dados${x.status >= 502 ? " (atualização no ar? espere 1 minuto e tente de novo)" : ""}.` }; })
      .catch((e) => ({ error: e.name === "AbortError" ? "O servidor não respondeu em 25 segundos. Nada foi alterado na tela; atualize a página e confira se a entrega foi registrada." : e.message }));
    clearTimeout(tm); setBusy(false); return r;
  };
  const jaEntregue = async () => {   // v1395
    const corpo = { acao: "confirmar", data: d?.hoje, jaEntregue: true, comprovante: null, obs: ["ENTREGA JÁ REALIZADA ANTERIORMENTE", f.obs].filter(Boolean).join(" · ") };
    let r = await post(corpo);
    // v1397 — sem contas a receber cobrindo o total: pode dispensar as contas e concluir
    if (r.error && r.semContas) { if (!(await confirmar(`${r.error}\n\nDispensar as contas a receber e marcar como entregue mesmo assim?`))) return; r = await post({ ...corpo, dispensarContas: true }); }
    if (r.error) return alerta(r.error); onFeito?.(); onClose();
  };
  const definir = async () => { const r = await post({ acao: "definir", modo, ...f }); if (r.error) return alerta(r.error); onFeito?.(); onClose(); };
  const confirmarEnt = async () => {   // v1673 — antes "confirmar" escondia o popup de confirmação (o "Já entregue" caía no aviso do anexo)
    if (!conf.data) return alerta("Informe a data da entrega.");
    if (!conf.arqs.length && !String(conf.obs || "").trim()) return alerta("Anexe a NF com o recebido (CR), PDF ou foto — ou explique na observação por que não tem.");   // v1430 · v1673: a observação dispensa o anexo
    const comprovantes = []; for (const a of conf.arqs) comprovantes.push({ nome: a.name, mime: a.type, base64: await lerB64(a) });   // v1663
    let r = await post({ acao: "confirmar", data: conf.data, comprovantes, obs: conf.obs });
    if (r.error && r.semContas && (await confirmar(`${r.error}\n\nDispensar as contas a receber e confirmar a entrega mesmo assim?`))) r = await post({ acao: "confirmar", data: conf.data, comprovantes, obs: conf.obs, dispensarContas: true });   // v1397
    if (r.error) return alerta(r.error); onFeito?.(); onClose();
  };
  const inpS = { border: `1px solid ${C.line}`, background: "#fff" };
  const e = d?.estado;
  const escolhendo = d && (!e || ["GERENCIAR"].includes(e.etapa) || trocar);
  return (
    <div onClick={onClose} className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: "rgba(3,10,22,0.5)" }}>
      <div onClick={(x) => x.stopPropagation()} className="w-full rounded-xl overflow-hidden" style={{ maxWidth: 560, background: C.panel }}>
        <div className="flex items-center px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}><Truck size={16} style={{ color: C.navy }} /><span className="ml-2 font-semibold" style={{ color: C.navy }}>Entrega do pedido {numero}</span>
          <button onClick={onClose} className="ml-auto" style={{ color: C.sub }}><X size={16} /></button></div>
        {!d ? <div className="p-6 text-center"><Loader2 size={18} className="animate-spin inline" /></div> : <div className="p-4 space-y-3 text-sm">
          <div className="text-xs" style={{ color: C.sub }}>{d.cliente} · NF {d.nfs.join(", ") || "—"}{d.formaEntrega ? ` · forma do pedido: ${d.formaEntrega.toLowerCase()}` : ""}</div>
          {e && <div className="flex items-center gap-2"><ChipEntrega e={e} /><span className="text-xs" style={{ color: C.sub }}>{e.texto}</span></div>}
          {e?.etapa === "ENTREGUE" && (d.comprovantes?.length ? <div className="flex flex-wrap gap-x-3 gap-y-1">{d.comprovantes.map((a, k) => <a key={a.id} href={`/api/producao/entrega?u=${user.id}&numero=${encodeURIComponent(numero)}&comprovante=1&arquivo=${a.id}`} target="_blank" rel="noopener" className="text-xs font-semibold" style={{ color: C.accent }}>{d.comprovantes.length > 1 ? `Comprovante ${k + 1}` : "Ver comprovante de entrega"}</a>)}</div>
            : e.temComprovante && <a href={`/api/producao/entrega?u=${user.id}&numero=${encodeURIComponent(numero)}&comprovante=1`} target="_blank" rel="noopener" className="text-xs font-semibold" style={{ color: C.accent }}>Ver comprovante de entrega</a>)}
          {e?.etapa === "CONFIRMAR" && !trocar && <div className="rounded-lg p-3 space-y-2" style={{ border: `1px solid ${C.line}` }}>
            <div className="font-semibold" style={{ color: C.navy }}>Confirma que o pedido foi entregue?</div>
            <label className="block text-xs" style={{ color: C.sub }}>Data da entrega<input type="date" value={conf.data} max={d.hoje} onChange={(x) => setConf({ ...conf, data: x.target.value })} className="block mt-0.5 px-2 py-1.5 rounded text-sm" style={inpS} /></label>
            <label className="block text-xs" style={{ color: C.sub }}>NF escaneada com o recebido (PDF ou fotos) — pode escolher vários arquivos · sem anexo, explique na observação<input type="file" multiple accept="application/pdf,image/*" onChange={(x) => { const fs = [...(x.target.files || [])]; x.target.value = ""; setConf((c) => ({ ...c, arqs: [...c.arqs, ...fs] })); }} className="block mt-0.5 text-xs" /></label>
            {conf.arqs.length > 0 && <div className="space-y-0.5">{conf.arqs.map((a, k) => <div key={k} className="flex items-center gap-2 text-xs" style={{ color: C.navy }}><span className="truncate">{a.name}</span><button type="button" onClick={() => setConf((c) => ({ ...c, arqs: c.arqs.filter((_, j) => j !== k) }))} style={{ color: C.red }}>remover</button></div>)}</div>}
            <label className="block text-xs" style={{ color: C.sub }}>Observação<input value={conf.obs} onChange={(x) => setConf({ ...conf, obs: x.target.value })} className="block w-full mt-0.5 px-2 py-1.5 rounded text-sm" style={inpS} /></label>
            <div className="flex items-center gap-2 pt-1"><button disabled={busy} onClick={confirmarEnt} className="ce-bt ce-bt-p px-3 py-1.5 rounded font-semibold text-white" style={{ background: C.green }}>{busy ? "salvando…" : "Confirmar entrega"}</button>
              <button onClick={() => setTrocar(true)} className="text-xs" style={{ color: C.sub }}>trocar a forma de entrega</button></div>
          </div>}
          {["EM_ROTA", "AGENDAR_COLETA"].includes(e?.etapa) && !trocar && <div className="text-xs" style={{ color: C.sub }}>{e.etapa === "EM_ROTA" ? "Quando o motorista concluir a parada, a Brenda recebe a tarefa de confirmar a entrega subindo a NF assinada (CR)." : "Quando a demanda ADM de agendamento for concluída, o pedido passa para \"Confirmar entrega\"."}
            <button onClick={() => setTrocar(true)} className="ml-2 underline">trocar a forma de entrega</button></div>}
          {escolhendo && <div className="space-y-2">
            <div className="grid grid-cols-4 gap-2">{[["ROTA", "Rota de entrega", "motorista Meridian"], ["RETIRADA", "Retirada", "o cliente busca"], ["COLETA", "Coleta", "transportadora"], ["JA", "Já entregue", "entrega feita antes"]].map(([k, t, sub]) => (
              <button key={k} type="button" onClick={() => setModo(k)} className="rounded-lg p-2 text-left" style={{ border: `2px solid ${modo === k ? C.accent : C.line}`, background: modo === k ? C.accentSoft : "#fff" }}>
                <div className="font-semibold text-sm" style={{ color: C.navy }}>{t}{e?.sugestao === k ? " ★" : ""}</div><div className="text-[11px]" style={{ color: C.sub }}>{sub}</div></button>))}</div>
            {modo === "ROTA" && <div className="grid grid-cols-2 gap-2">
              <label className="text-xs" style={{ color: C.sub }}>Data da rota<input type="date" value={f.data || ""} onChange={(x) => setF({ ...f, data: x.target.value })} className="block w-full mt-0.5 px-2 py-1.5 rounded text-sm" style={inpS} /></label>
              <label className="text-xs" style={{ color: C.sub }}>Contato<input value={f.contato || ""} onChange={(x) => setF({ ...f, contato: x.target.value })} className="block w-full mt-0.5 px-2 py-1.5 rounded text-sm" style={inpS} /></label>
              <label className="text-xs col-span-2" style={{ color: C.sub }}>Endereço de entrega<input value={f.endereco || ""} onChange={(x) => setF({ ...f, endereco: x.target.value })} className="block w-full mt-0.5 px-2 py-1.5 rounded text-sm" style={inpS} /></label>
              <label className="text-xs" style={{ color: C.sub }}>Telefone<input value={f.telefone || ""} onChange={(x) => setF({ ...f, telefone: x.target.value })} className="block w-full mt-0.5 px-2 py-1.5 rounded text-sm" style={inpS} /></label>
            </div>}
            {(modo === "COLETA" || modo === "RETIRADA") && <div className="space-y-1">   {/* v1430 */}
              <label className="block text-xs" style={{ color: C.sub }}>{modo === "RETIRADA" ? "Data prevista da retirada" : "Data prevista da coleta"}<input type="date" value={f.data || ""} onChange={(x) => setF({ ...f, data: x.target.value })} className="block mt-0.5 px-2 py-1.5 rounded text-sm" style={inpS} /></label>
              <div className="text-xs" style={{ color: C.sub }}>Cria para a Brenda, na data informada, a tarefa {modo === "RETIRADA" ? "\"Entregar ao cliente\"" : "\"Entregar à transportadora\""} (NF, pedido e cliente). Ela conclui subindo o PDF da NF escaneada com o recebido, que vai para os documentos do pedido (CR).</div></div>}
            {/* v1395 — entrega já realizada anteriormente: marca como entregue na data informada e encerra a tarefa de providenciar entrega */}
            {modo === "JA" && <div className="text-xs" style={{ color: C.sub }}>O pedido passa para Entregue (entrega feita anteriormente) e a tarefa de providenciar entrega é encerrada.</div>}
            {modo !== "ROTA" && <label className="block text-xs" style={{ color: C.sub }}>Observação<input value={f.obs || ""} onChange={(x) => setF({ ...f, obs: x.target.value })} className="block w-full mt-0.5 px-2 py-1.5 rounded text-sm" style={inpS} /></label>}
            <button disabled={busy} onClick={modo === "JA" ? jaEntregue : definir} className="ce-bt ce-bt-p px-3 py-1.5 rounded font-semibold text-white" style={{ background: modo === "JA" ? C.green : C.accent }}>{busy ? "salvando…" : modo === "ROTA" ? "Lançar rota de entrega" : modo === "COLETA" ? "Programar coleta" : modo === "JA" ? "Marcar como já entregue" : "Marcar retirada"}</button>
          </div>}
        </div>}
      </div>
    </div>
  );
}
// v1698 — DRE do pedido: receita × matéria-prima retirada do estoque por FME (o devolvido sai do custo)
function DrePedido({ p }) {
  const [d, setD] = useState(null);
  useEffect(() => { fetch(`/api/fme?pedido=${encodeURIComponent(p.numero)}`, { cache: "no-store" }).then((r) => r.json()).then(setD).catch(() => setD({ itens: [], total: 0 })); }, [p.numero]);
  const n3 = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  // v1706 — DRE: receita − matéria-prima (FME) − despesas (contas a pagar do pedido: terceirizados, serviços…) − fretes (CT-e)
  const receita = Number(p.total) || 0, mp = Number(d?.total) || 0, desp = Number(p.despesas?.total) || 0;
  const fretes = (p.faturamento?.fretes || []).reduce((t, f) => t + (Number(f.valorFrete) || 0), 0);
  const res = receita - mp - desp - fretes;
  const pct = (v) => (receita ? `${((v / receita) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—");
  const kpis = [["Receita (valor do pedido)", brl(receita), C.text, ""], ["Matéria-prima (FME)", d ? `− ${brl(mp)}` : "…", C.red, pct(mp)],
    ["Despesas (contas a pagar)", `− ${brl(desp)}`, C.red, pct(desp)], ["Fretes (CT-e)", `− ${brl(fretes)}`, C.red, pct(fretes)],
    ["Resultado do pedido", d ? brl(res) : "…", res >= 0 ? C.green : C.red, d ? `margem ${pct(res)}` : ""]];
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="text-sm font-bold mb-2" style={{ color: C.navy }}>DRE do pedido</div>
      <div className="grid gap-3 text-sm mb-3" style={{ gridTemplateColumns: "repeat(5, minmax(0,1fr))" }}>
        {kpis.map(([l, v, c, x]) => (
          <div key={l} className="text-center"><div className="text-xs" style={{ color: C.sub }}>{l}</div><div className="font-semibold" style={{ color: c }}>{v}</div>
            {x && <div className="text-[11px]" style={{ color: C.sub }}>{x}{l !== "Resultado do pedido" ? " da receita" : ""}</div>}</div>))}
      </div>
      {d?.itens?.length > 0 ? (
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub }}>{["FME", "Data", "Material", "Retirado", "Devolvido", "Consumido", "Custo unit.", "Custo"].map((h) => <th key={h} className="px-2 py-1 text-center font-semibold">{h}</th>)}</tr></thead>
          <tbody>{d.itens.map((i) => (
            <tr key={i.id} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="px-2 py-1 text-center font-semibold">{i.fme}</td><td className="px-2 py-1 text-center">{new Date(i.data).toLocaleDateString("pt-BR")}</td>
              <td className="px-2 py-1 text-center">{i.material}{i.cor ? ` · ${i.cor}` : ""}</td>
              <td className="px-2 py-1 text-center">{n3(i.retirado)} {i.unidade}</td><td className="px-2 py-1 text-center" style={{ color: i.devolvido ? C.green : C.sub }}>{i.devolvido ? `${n3(i.devolvido)} ${i.unidade}` : "—"}</td>
              <td className="px-2 py-1 text-center font-semibold">{n3(i.consumido)} {i.unidade}</td><td className="px-2 py-1 text-center">{i.valorUnitario ? brl(i.valorUnitario) : "—"}</td><td className="px-2 py-1 text-center font-semibold">{brl(i.custo)}</td>
            </tr>))}</tbody>
        </table>
      ) : <div className="text-xs" style={{ color: C.sub }}>{d ? "Nenhuma retirada de matéria-prima (FME) para este pedido ainda." : "Carregando…"}</div>}
    </div>
  );
}

let _usuarios = null;
// v1341 — botões sóbrios e menu único de faturamento no card do pedido
const BTN_SOB = { background: "#fff", color: "#344054", border: "1px solid #D0D5DD" };
function MenuFaturar({ opcoes, destaque }) {
  const [ab, setAb] = useState(null);   // v1378 — posição do menu (fixed): não fica preso/cortado dentro de tabela com rolagem
  const ref = useRef(null);
  useEffect(() => { if (!ab) return; const f = (e) => { if (ref.current && !ref.current.contains(e.target)) setAb(null); }; const r = () => setAb(null);
    document.addEventListener("mousedown", f); window.addEventListener("scroll", r, true); window.addEventListener("resize", r);
    return () => { document.removeEventListener("mousedown", f); window.removeEventListener("scroll", r, true); window.removeEventListener("resize", r); }; }, [ab]);
  if (!opcoes.length) return null;
  const abrir = (e) => {
    if (ab) return setAb(null);
    const r = e.currentTarget.getBoundingClientRect(), alt = opcoes.length * 44 + 10;
    const cima = r.bottom + 4 + alt > window.innerHeight && r.top - alt > 0;
    setAb({ right: Math.max(8, window.innerWidth - r.right), ...(cima ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
  };
  return (
    <div ref={ref} className="relative">
      <button onClick={abrir} className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold"
        style={destaque ? { background: "#fff", color: C.accent, border: `1px solid ${C.accent}` } : BTN_SOB}><FileText size={13} /> Faturar <ChevronDown size={13} /></button>
      {ab && <div className="fixed z-[70] rounded-md py-1 shadow-lg" style={{ ...ab, background: "#fff", border: "1px solid #D0D5DD", minWidth: 230 }}>
        {opcoes.map(([t, d, fn]) => (
          <button key={t} onClick={() => { setAb(null); fn(); }} className="block w-full text-left px-3 py-1.5 hover:bg-gray-50">
            <div className="text-xs font-semibold" style={{ color: "#344054" }}>{t}</div>
            <div className="text-[11px]" style={{ color: C.sub }}>{d}</div>
          </button>
        ))}
      </div>}
    </div>
  );
}

// v1345 — card para copiar (imagem ou texto) com os pedidos selecionados na Operação, com as mesmas informações da tela
const FAT_TXT = { FATURADO: ["Faturado", C.green], PARCIAL: ["Faturado parcial", C.navy], A_FATURAR: ["A faturar", C.accent], FECHAMENTO: ["Fechamento", C.navy], AAF: ["AAF · aguardando autorização", C.yellow], SEM_NOTA: ["Faturado", C.green], NF_SEM_CONTAS: ["NF sem contas", C.red] };
function CardCopiaPedidos({ pedidos, titulo, onClose }) {
  const ref = useRef(null);
  const [st, setSt] = useState("");
  const ch = (t, cor) => <span style={{ display: "inline-block", fontSize: 11, lineHeight: "16px", padding: "1px 8px", borderRadius: 999, fontWeight: 600, whiteSpace: "nowrap", color: cor, background: "#F2F4F7", marginRight: 4 }}>{t}</span>;
  const fat = (p) => (p.semContasReceber ? ["Sem contas", C.red] : FAT_TXT[p.faturar] || null);
  const ent = (p) => { const k = etapaEnt(p.entrega); const o = ENT_OPC.find((x) => x[0] === k); return p.entrega ? [o?.[1] || p.entrega.etapa, o?.[2] || C.sub] : null; };
  const docs = (p) => (p.nfsTxt || "").trim();
  const tot = pedidos.reduce((a, p) => a + (Number(p.total) || 0), 0), pcs = pedidos.reduce((a, p) => a + (Number(p.pecas) || 0), 0);
  const aFat = pedidos.reduce((a, p) => a + (["A_FATURAR", "PARCIAL"].includes(p.faturar) ? Number(p.aFaturar) || 0 : 0), 0);
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const th = { textAlign: "left", padding: "6px 8px", fontSize: 11, fontWeight: 600, color: "#667085", background: "#F9FAFB", borderBottom: "1px solid #EAECF0", whiteSpace: "nowrap" };
  const td = { padding: "6px 8px", fontSize: 12, color: "#101828", borderBottom: "1px solid #EAECF0", verticalAlign: "top" };
  const texto = () => [`*${titulo}* · ${hoje}`, ...pedidos.map((p) => { const f = fat(p), e = ent(p);
      return `• *${p.numero}* · ${p.cliente}${p.oc ? ` · OC ${p.oc}` : ""}\n   ${p.pecas} pç · ${brl(p.total)} · prazo ${dBR(p.prazo)} · prev. ${dBR(p.previsto)}\n   ${FASE_TXT[p.fase] || p.fase || "—"} · ${p.status === "ATRASADO" ? "Atrasado" : "Em dia"}${f ? ` · ${f[0]}` : ""}${p.faturar === "PARCIAL" && p.aFaturar > 0 ? ` (saldo ${brl(p.aFaturar)})` : ""}${docs(p) ? ` · ${docs(p)}` : ""}${e ? ` · ${e[0]}` : ""}`; }),
    `*Total:* ${pedidos.length} pedido(s) · ${pcs} pç · ${brl(tot)}${aFat > 0 ? ` · a faturar ${brl(aFat)}` : ""}`].join("\n");
  async function copiarImagem() {
    try {
      const el = ref.current; const w = el.scrollWidth, h = el.scrollHeight, k = 2;
      const html = new XMLSerializer().serializeToString(el);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="font-family:Montserrat,Arial,sans-serif">${html}</div></foreignObject></svg>`;
      const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
      await img.decode();
      const cv = document.createElement("canvas"); cv.width = w * k; cv.height = h * k; const cx = cv.getContext("2d"); cx.scale(k, k); cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0);
      const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setSt("Imagem copiada: cole no WhatsApp ou no e-mail.");
    } catch (e) { setSt(`Não deu para copiar a imagem (${e.message}). Use "Copiar texto".`); }
  }
  async function copiarTexto() { try { await navigator.clipboard.writeText(texto()); setSt("Texto copiado (formato WhatsApp)."); } catch (e) { setSt(`Falha ao copiar: ${e.message}`); } }
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full max-w-6xl flex flex-col overflow-hidden shadow-2xl" style={{ background: C.panel, maxHeight: "90vh" }}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="flex-1 font-bold" style={{ color: C.navy }}>Card para copiar · {pedidos.length} pedido(s)</div>
          {st && <span className="text-xs" style={{ color: C.sub }}>{st}</span>}
          <button onClick={copiarImagem} className="px-2.5 py-1 rounded-md text-xs font-semibold" style={BTN_SOB}>Copiar imagem</button>
          <button onClick={copiarTexto} className="px-2.5 py-1 rounded-md text-xs font-semibold" style={BTN_SOB}>Copiar texto</button>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="overflow-auto p-4" style={{ background: "#F2F4F7" }}>
          <div ref={ref} style={{ background: "#fff", borderRadius: 10, padding: 14, display: "inline-block", minWidth: "100%", boxSizing: "border-box", fontFamily: "Montserrat, Arial, sans-serif" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: "#001E41" }}>{titulo}</span><span style={{ fontSize: 11, color: "#667085" }}>Meridian · {hoje}</span></div>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr>{["Pedido", "Lançamento", "Cliente", "Peças", "Valor", "Prazo", "Prev. término", "Status PCP", "Posição comercial", "Documentos", "Entrega"].map((t) => <th key={t} style={th}>{t}</th>)}</tr></thead>
              <tbody>{pedidos.map((p) => { const f = fat(p), e = ent(p); return (
                <tr key={p.numero}>
                  <td style={{ ...td, fontWeight: 700, color: "#001E41", whiteSpace: "nowrap" }}>{p.numero}</td>
                  <td style={{ ...td, color: "#667085", whiteSpace: "nowrap" }}>{dBR(p.lancamento)}</td>
                  <td style={td}>{p.cliente}<div style={{ fontSize: 10, color: "#667085" }}>{p.nItens} item(ns){p.oc ? ` · OC ${p.oc}` : ""}</div></td>
                  <td style={{ ...td, textAlign: "right" }}>{p.pecas}</td>
                  <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{brl(p.total)}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{dBR(p.prazo)}</td>
                  <td style={{ ...td, whiteSpace: "nowrap", color: p.criticaPrazo ? C.red : "#101828", fontWeight: p.criticaPrazo ? 700 : 400 }}>{dBR(p.previsto)}</td>
                  <td style={td}>{ch(FASE_TXT[p.fase] || p.fase || "—", FASE_COR[p.fase] || C.sub)}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{!p.faturado && ch(p.status === "ATRASADO" ? "Atrasado" : "Em dia", p.status === "ATRASADO" ? C.yellow : C.blue)}{f && ch(f[0], f[1])}{p.faturar === "PARCIAL" && p.aFaturar > 0 && <div style={{ fontSize: 10, color: "#667085", marginTop: 2 }}>saldo {brl(p.aFaturar)}</div>}</td>
                  <td style={td}>{docs(p) ? ch(docs(p), C.green) : "—"}</td>
                  <td style={td}>{e ? ch(e[0], e[1]) : "—"}</td>
                </tr>); })}</tbody>
              <tfoot><tr><td style={{ ...td, fontWeight: 700 }} colSpan={3}>Total · {pedidos.length} pedido(s)</td><td style={{ ...td, textAlign: "right", fontWeight: 700 }}>{pcs}</td><td style={{ ...td, textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>{brl(tot)}</td>
                <td style={{ ...td, color: "#667085" }} colSpan={6}>{aFat > 0 ? `a faturar ${brl(aFat)}` : ""}</td></tr></tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PedidoTela({ numero, user, onClose, componentes = {}, veVal = false, nfAuto = null, direto = null }) {   // v1371 — direto: abre só a ação de faturamento (Movimento fiscal)
  const [p, setP] = useState(null);
  const [erro, setErro] = useState("");
  const [obs, setObs] = useState("");
  const [salvObs, setSalvObs] = useState(false);
  const [verFpp, setVerFpp] = useState(null);
  const [guia, setGuia] = useState("geral");   // v423 — visão geral | financeiro · v638 — OP (ordem de produção, item a item)
  const [imprimindo, setImprimindo] = useState("");
  const [fatura, setFatura] = useState(direto === "INCLUIR");   // v450 — Incluir faturamento
  const [itensLanc, setItensLanc] = useState(false);   // v1301 — itens: status PCP (padrão) ou grade/FPP do lançamento
  const [entregasT, setEntregasT] = useState(direto === "ENTREGAS");   // v1357
  const [nfe, setNfe] = useState(direto === "NFE" ? "NFE" : direto === "NFS" ? "NFS" : !!nfAuto);   // true (automático, pelo tipo do pedido) · "NFE" · "NFS" (v1341)   // v1192 — Emitir NF-e · v1300 — já aberto com os itens prontos
  const [casarNf, setCasarNf] = useState(false);   // v555
  const [cancAb, setCancAb] = useState(false);   // v1812
  const [contasAb, setContasAb] = useState(false);   // v1336
  const [semNf, setSemNf] = useState(direto === "SEMNF");   // v1073 — pedido sem NF: contas a receber lançadas à mão
  const [entregaAb, setEntregaAb] = useState(false);   // v1272
  const [abertoMarco, setAbertoMarco] = useState(null);   // v1272 — detalhe de compras / produção na linha do tempo
  const recarregar = () => { carregar(); avisarFaturamento(); };   // v1371
  const carregar = () => fetch(`/api/producao/gestao?numero=${encodeURIComponent(numero)}`).then(async (r) => { const x = await r.json(); if (!r.ok) throw new Error(x.error || "erro"); setP(x); setObs(x.obs || ""); }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [numero]);
  // v1074 — pedido do portal (Loja Way): código de rastreio → no portal aparece DESPACHADO com o código
  async function pedirRastreio(atual = "", aposFaturar = false) {
    const cod = await perguntar(`${aposFaturar ? "Pedido do portal faturado. " : ""}Código de rastreio do envio do pedido ${numero}${aposFaturar ? " (deixe em branco se ainda não tiver — dá para incluir depois no botão Rastreio)" : " (em branco apaga)"}:`, atual || "");
    if (cod == null) return;
    if (aposFaturar && !String(cod).trim()) return;
    const r = await fetch("/api/producao/gestao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "rastreio", numero, codigo: cod, autorNome: nomeU(user) }) }).then((x) => x.json()).catch(() => ({ error: "falha de conexão" }));
    if (r.error) return alerta(r.error);
    carregar();
  }
  async function salvarObs() {
    setSalvObs(true);
    await fetch("/api/producao/gestao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "obs", numero, obs, autorNome: nomeU(user) }) });
    setSalvObs(false); carregar();
  }
  // v638 — Imprimir PV / OP: lançamento do sistema → mesmo layout do editor; veio do KM → PDF do KM; sem nada → dados do pedido
  async function imprimir(tipo) {
    if (!p) return;
    let semValores = false;   // v1442 — #112: PV com ou sem valores
    if (tipo === "PV") { const r = await escolher("Imprimir a PV com os valores?", [{ valor: "COM", texto: "Com valores" }, { valor: "SEM", texto: "Sem valores (expedição)" }]); if (!r) return; semValores = r === "SEM"; }
    const arq = tipo === "PV" ? "arquivoPedidoPdf" : "arquivoOpPdf";
    const temPdf = tipo === "PV" ? p.pp?.temPv : p.pp?.temOp;
    if (p.pp && p.pp.origem === "PEDIDOS" && temPdf && !semValores) { window.open(`/api/pp/${p.pp.id}?arquivo=${arq}&_u=${user?.id}`, "_blank"); return; }
    setImprimindo(tipo);
    try {
      if (p.pp && p.pp.origem !== "PEDIDOS") {
        const d = await fetch(`/api/pp/${p.pp.id}`, { cache: "no-store", headers: { "x-usuario-id": String(user?.id || "") } }).then(async (r) => { const x = await r.json(); if (!r.ok) throw new Error(x.error || "erro"); return x; });
        const { f, itens } = dadosImpressaoPp(d, veVal);
        const anexos = (d.anexos || []).filter((a) => a.categoria !== "NF_CLIENTE").map((a) => ({ nome: a.nome, mime: a.tipo, categoria: a.categoria || null, src: `/api/pp/${p.pp.id}?anexo=${a.id}&_u=${user?.id}` }));   // v650
        imprimirPedido(tipo, f, itens, { componentes, alerta, anexos, semValores });
      } else {
        const { f, itens } = dadosImpressaoPedido(p);
        imprimirPedido(tipo, f, itens, { componentes, alerta, semValores });
      }
    } catch (e) { alerta(e.message); }
    setImprimindo("");
  }
  const editarFpp = (id) => { window.dispatchEvent(new CustomEvent("ce:ir", { detail: { v: "fpp", fppId: id, voltar: { v: "pedido", numero } } })); onClose(); };
  // v1341 — menu Faturar
  const podeEmitir = gerencial(user) || /ADM|FINANCEIRO/.test(String(user?.setor || ""));
  const temServico = !!p && (p.tipoPedido === "SERVIÇO" || (p.itens || []).some((i) => /^\s*SERVI[ÇC]O/i.test(String(i.descricao || ""))));
  const podeSemNf = !!p && p.statusPedido !== "FATURADO" && (p.faturar === "A_FATURAR" || p.faturar === "PARCIAL" || p.faturar === "SEM_NOTA" || (!p.faturar && !p.interno));
  const semNfClick = async () => {
    if (p.faturar !== "SEM_NOTA") return setSemNf(true);
    if (!(await confirmar(`Desfazer o "sem NF" do pedido ${numero}? Ele volta para o "a faturar". As contas já lançadas continuam no contas a receber (ajuste lá se precisar).`))) return;
    const r = await fetch("/api/producao/gestao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "semNota", numero, valor: false, autorNome: nomeU(user) }) }).then((x) => x.json()).catch(() => ({ error: "falha de conexão" }));
    if (r.error) return alerta(r.error);
    carregar();
  };
  const modais = (<>
        {entregaAb && <EntregaModal numero={numero} user={user} onClose={() => setEntregaAb(false)} onFeito={carregar} />}
        {verFpp && <FppResumo fppId={verFpp.fppId} item={verFpp} veValores onClose={() => setVerFpp(null)} onUsar={null} />}
        {casarNf && <CasarPedidoModal user={user} pedido={numero} onClose={() => setCasarNf(false)} onFeito={recarregar} />}
        {entregasT && <EntregasTerceiros numero={numero} user={user} onClose={() => { setEntregasT(false); recarregar(); }} />}
        {nfe && ((nfe === "NFS" || (nfe === true && p?.tipoPedido === "SERVIÇO")) ? <NfseLoteModal numeros={[numero]} user={user} onClose={() => { setNfe(false); recarregar(); }} />
          : <NfePedidoModal numero={numero} user={user} soItens={nfe === "REMESSA" ? null : nfAuto?.itens || null} remessa={nfe === "REMESSA"} onClose={() => { setNfe(false); recarregar(); }} />)}
        {fatura && <ImportarNfs user={user} pedidoNumero={numero} onClose={() => { setFatura(false); recarregar(); }} onFim={() => { setFatura(false); recarregar(); if (p?.portal && !p.portal.rastreio) pedirRastreio("", true); }} />}
        {cancAb && <CancelarPedidoModal numero={numero} user={user} onClose={() => setCancAb(false)} onFeito={() => { avisarFaturamento(); onClose(); }} />}
        {contasAb && <ContasPedidoModal numero={numero} user={user} onClose={(mudou) => { setContasAb(false); if (mudou) carregar(); }} />}
        {semNf && <SemNfModal numero={numero} user={user} onClose={() => setSemNf(false)} onFim={(msg) => { setSemNf(false); recarregar(); alerta(msg); if (p?.portal && !p.portal.rastreio) pedirRastreio("", true); }} />}
  </>);
  // v1371 — modo direto (Movimento fiscal › Faturamento disponível): só a ação; fechou, volta para a lista
  const algumAberto = !!(nfe || semNf || fatura || entregasT || casarNf || contasAb || cancAb);
  const abriu = useRef(false);
  useEffect(() => { if (!direto) return; if (algumAberto) abriu.current = true; else if (abriu.current) onClose(); }, [direto, algumAberto]);
  if (direto) return modais;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full max-w-6xl flex flex-col overflow-hidden shadow-2xl" style={{ background: C.bg, maxHeight: "90vh" }}>
        <div className="flex items-start gap-3 px-5 py-3" style={{ background: C.panel, borderBottom: `1px solid ${C.line}` }}>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-lg font-bold" style={{ color: C.navy }}>Pedido {numero}</span>
              {/* v1290 — sem chips de status no card (ficam na lista da Operação) */}
{/* v819 — a faturar → "sem nota" (sai do a faturar e da demanda FATURAR); desfazer volta
                  v1073 — marcar abre o lançamento manual das contas a receber; vale também para pedido ainda em produção */}

              {p?.portal && <button onClick={() => pedirRastreio(p.portal.rastreio)} title={p.portal.rastreio ? `Rastreio ${p.portal.rastreio}${p.portal.entregueEm ? " · entregue" : ""}` : "Incluir código de rastreio (aparece no portal da loja)"}
                className="text-xs px-2 py-0.5 rounded-full font-semibold flex items-center gap-1" style={{ border: `1px solid ${p.portal.rastreio ? C.green : C.accent}`, color: p.portal.rastreio ? C.green : C.accent, background: "#fff" }}>
                <Truck size={12} /> {p.portal.rastreio ? <span className="font-mono">{p.portal.rastreio}</span> : "Rastreio"}{p.portal.entregueEm ? " · entregue" : ""}</button>}
              {/* v1076 — pedido do portal concluído: etiqueta de envio 10 × 15 (padrão Correios) */}
              {p?.portal && (p.fase === "CONCLUIDO" || p.statusPedido === "FATURADO" || p.faturar === "SEM_NOTA") && <button onClick={async () => {
                const dest = destinatarioDe(p.portal.clienteFinal);
                const f = faltasDestinatario(dest);
                if (f.length && !(await confirmar(`Endereço do cliente final incompleto (falta: ${f.join(", ")}). Gerar a etiqueta mesmo assim?`))) return;
                const v = await perguntar("Quantos volumes (caixas)? Sai uma etiqueta por volume.", "1");
                if (v == null) return;
                const vol = Math.max(1, Math.min(50, Math.round(Number(String(v).replace(",", "."))) || 1));
                if (!abrirEtiqueta({ dest, pedido: numero, pedidoPortal: p.portal.numero, cliente: String(p.cliente || "").split(" - ")[0], rastreio: p.portal.rastreio, volumes: vol, pecas: p.pecas })) alerta("O navegador bloqueou a janela da etiqueta: libere pop-ups para este site.");
              }} title="Etiqueta de envio 10 × 15 cm (padrão Correios)" className="ce-bt text-xs px-2 py-0.5 rounded-full font-semibold flex items-center gap-1" style={{ border: `1px solid ${C.navy}`, color: C.navy, background: "#fff" }}><Printer size={12} /> Etiqueta</button>}
            </div>
            {p && <div className="text-sm" style={{ color: C.text }}>{p.cliente}</div>}
            {/* v1077 — custos adicionais lançados no portal (acesso interno): somam no CMV */}
            {p?.portal?.custosExtras?.length > 0 && <div className="text-xs mt-0.5" style={{ color: C.red }}>Custos adicionais (portal): {p.portal.custosExtras.map((x) => `${x.descricao} ${brl(x.valor)}`).join(" · ")} — total {brl(p.portal.custosExtras.reduce((a, x) => a + (Number(x.valor) || 0), 0))}</div>}
          </div>
          {/* v728 — Editar: abre o pedido na tela de lançamento (itens, grade, prazo, pagamento, anexos…) */}
          {p && lancaPP(user) && <button onClick={async () => {
              let ppId = p.pp && p.pp.origem !== "PEDIDOS" ? p.pp.id : null;
              if (!ppId || p.fonte !== "SISTEMA") {   // v730 — pedido do KM: assumir no sistema (o KM deixa de atualizar este pedido)
                if (p.fonte !== "SISTEMA" && !(await confirmar(`O pedido ${numero} veio do KM. Ao editar e salvar, ele passa a ser do sistema e o KM deixa de atualizá-lo (alterações feitas no KM não chegam mais aqui). As contas a receber já lançadas continuam.\n\nEditar mesmo assim?`))) return;
                const r = await fetch("/api/pp/assumir", { method: "POST", headers: { "Content-Type": "application/json", "x-usuario-id": String(user?.id || "") }, body: JSON.stringify({ numero }) });
                const x = await r.json().catch(() => ({}));
                if (!r.ok || !x.ppId) return alerta(x.error || "Não foi possível abrir o pedido para edição.");
                ppId = x.ppId;
              }
              window.dispatchEvent(new CustomEvent("ce:ir", { detail: { v: "editarPedido", ppId, numero } })); onClose();
            }}
            title="Editar o pedido como no lançamento" className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold" style={BTN_SOB}><Pencil size={13} /> Editar</button>}
          {p && p.tipoPedido !== "SERVIÇO" && <button onClick={() => imprimir("OP")} disabled={!!imprimindo} title="Ordem de produção — sem valores" className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold" style={BTN_SOB}>{imprimindo === "OP" ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />} OP</button>}
          {p && veVal && <button onClick={() => imprimir("PV")} disabled={!!imprimindo} title="Pedido de venda — com valores" className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold" style={BTN_SOB}>{imprimindo === "PV" ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />} PV</button>}
          {/* v1341 — tudo do faturamento num botão só: Faturar ▾ */}
          {p && <MenuFaturar opcoes={[
            p.tipoPedido !== "SERVIÇO" && podeEmitir && ["Emitir NF-e", "Direto na SEFAZ-MG", () => setNfe("NFE")],
            p.tipoPedido !== "SERVIÇO" && podeEmitir && ["Emitir NF de remessa", "NF montada do pedido com natureza de remessa · sem contas, não fatura", () => setNfe("REMESSA")],   // v1574
            temServico && podeEmitir && ["Emitir NFS-e", "Pelo Emissor Nacional (serviços do pedido)", () => setNfe("NFS")],
            podeSemNf && [p.faturar === "SEM_NOTA" ? "Desfazer sem NF" : "Faturar sem NF", p.faturar === "SEM_NOTA" ? "Volta o pedido para o a faturar" : "Lança as contas a receber à mão (ou não) e tira do a faturar", semNfClick],
            ["Incluir NF emitida", "XML e PDF de uma NF já emitida", () => setFatura(true)],
            p.entregaModo === "TERCEIROS" && podeEmitir && ["Notas de entrega (terceiros)", "Uma por local, referentes à NF de venda + carta de correção", () => setEntregasT(true)],   // v1357
          ].filter(Boolean)} destaque={p.faturar === "A_FATURAR"} />}
          {p && lancaPP(user) && p.faturar !== "FATURADO" && p.faturar !== "SEM_NOTA" && <button onClick={() => setCancAb(true)} title="Cancelar o pedido, no todo ou em parte" className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold" style={{ ...BTN_SOB, color: C.red }}><Ban size={13} /> Cancelar</button>}
          {p && !p.interno && <button onClick={() => setContasAb(true)} title="Contas a receber deste pedido: ver e vincular contas já lançadas" className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold" style={BTN_SOB}>Contas a receber</button>}   {/* v1336 */}
          {p && user?.isMaster && <button onClick={async () => {   /* v1651 — dispensar compras do pedido inteiro (só master): todas as solicitações de compra dele saem */
              const motivo = await perguntar(`Dispensar as compras do pedido ${numero} (${p.cliente || ""})?\n\nTodas as solicitações de compra dele saem de Compras em qualquer etapa (levantamento, PIC, cotação). OC já enviada ao fornecedor não muda: o material que chegar vai para o estoque.\n\nMotivo (opcional):`, "");
              if (motivo === null || motivo === false) return;
              const r = await fetch("/api/compras/pedidos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pedidoNumero: numero, motivo: String(motivo || "").trim() || "DISPENSADO PELA OPERAÇÃO", quem: [user.nome, user.sobrenome].filter(Boolean).join(" ").toUpperCase() }) });
              const x = await r.json().catch(() => ({}));
              if (!r.ok) return alerta(`Não foi possível dispensar: ${x.error || "erro"}`);
              alerta(`Compras do pedido ${numero} dispensadas.${(x.travadas || []).length ? `\n\nA ${x.travadas.join(", ")} já foi enviada ao fornecedor e não mudou: o material que chegar vai para o estoque.` : ""}`);
            }} title="Dispensar compras: todas as solicitações de compra deste pedido saem de Compras (só master)" aria-label="Dispensar compras"
            className="inline-flex items-center justify-center rounded-full text-[11px] font-black shrink-0" style={{ width: 22, height: 22, background: "#F5B700", color: "#fff" }}>D</button>}
          <button onClick={onClose}><X size={20} style={{ color: C.sub }} /></button>
        </div>
        {p?.critica && <div className="flex items-center gap-2 px-5 py-2 text-sm font-semibold" style={{ background: C.redSoft, color: C.red }}><AlertTriangle size={15} /> {p.critica}</div>}
        {false && p?.criticaPrazo && <div className="flex items-center gap-2 px-5 py-2 text-sm font-semibold" style={{ background: C.redSoft, color: C.red, borderTop: p.critica ? `1px solid ${C.red}33` : "none" }}><AlertTriangle size={15} /> {p.criticaPrazo}</div>}
        {p?.parcial && !p?.critica && p.faturamento?.valorPendente > 0 && <div className="px-5 py-2 text-xs" style={{ background: C.yellowSoft, color: C.yellow }}>Faturamento parcial: falta{p.faturamento.pecasPendentes != null ? ` ${p.faturamento.pecasPendentes} peça(s) ·` : ""} {brl(p.faturamento.valorPendente)} — o saldo segue acompanhado no PCP do Maycon.</div>}
        <div className="flex gap-1 px-5" style={{ background: C.panel, borderBottom: `1px solid ${C.line}` }}>
          {[["geral", "Visão geral"], ["op", "OP"], ["financeiro", "Financeiro"]].map(([k, t]) => (
            <button key={k} onClick={() => setGuia(k)} className="px-4 py-2 text-sm" style={{ color: guia === k ? C.accent : C.sub, fontWeight: guia === k ? 700 : 500, borderBottom: guia === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}>{t}</button>
          ))}
        </div>
        {erro && <div className="p-5 text-sm" style={{ color: C.red }}>{erro}</div>}
        {!p && !erro && <div className="p-5 flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Carregando…</div>}
        {p && guia === "op" && <GuiaOp p={p} user={user} componentes={componentes} verFpp={setVerFpp} anexos={<AnexosCard p={p} user={user} veVal={veVal} />} />}
        {p && guia === "financeiro" && (
          <div className="flex-1 overflow-auto p-4 space-y-4">
            <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="grid gap-3 text-sm" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
                {[["Valor do pedido", brl(p.total)], ["Condição", p.condicao || "—"], ["Faturado", brl(p.faturamento.faturado)], ["Pendente a faturar", brl(p.faturamento.valorPendente)]].map(([l, v]) => (
                  <div key={l}><div className="text-xs" style={{ color: C.sub }}>{l}</div><div className="font-semibold" style={{ color: C.text }}>{v}</div></div>
                ))}
              </div>
            </div>
              <DrePedido p={p} />   {/* v1698 — matéria-prima retirada por FME (menos devoluções) */}
              {/* v555 — faturamento casado: NFs, peças (pedido × concluídas × faturadas) e contas a receber das NFs */}
              <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="text-sm font-bold flex-1" style={{ color: C.navy }}>Faturamento</div>
                  <button onClick={() => setCasarNf(true)} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent }}><Link2 size={13} /> Casar NF</button>
                </div>
                <div className="grid gap-3 mb-3 text-sm" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
                  {[["Faturado", brl(p.faturamento.faturado), C.green], ["A entregar (valor)", brl(p.faturamento.valorPendente), C.accent], ["Peças do pedido", p.faturamento.pecasTotal ?? "—"],
                    ["Concluídas na expedição", p.faturamento.pecasConcluidas ?? "—"], ["Peças faturadas", p.faturamento.pecasFaturadas ?? 0], ["Peças a entregar", p.faturamento.pecasPendentes ?? "—"],
                    ["Contas a receber lançadas", brl(p.faturamento.contasTotal)], ["Recebido", brl(p.faturamento.recebido), C.green], ["Em aberto", brl(p.faturamento.emAberto), C.accent]].map(([l, v, cor]) => (
                    <div key={l}><div className="text-xs" style={{ color: C.sub }}>{l}</div><div className="font-semibold" style={{ color: cor || C.text }}>{v}</div></div>
                  ))}
                </div>
                {p.faturamento.entrada && <div className="text-xs mb-2 flex items-center gap-2 py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>   {/* v1709 */}
                  <b style={{ color: C.navy }}>Entrada do pedido</b><span style={{ color: C.sub }}>venc. {dOnly(p.faturamento.entrada.vencimento)}</span>
                  <span className="ml-auto font-semibold" style={{ color: p.faturamento.entrada.status === "PAGO" ? C.green : C.text }}>{brl(p.faturamento.entrada.valor)} · {p.faturamento.entrada.status === "PAGO" ? `recebida ${dOnly(p.faturamento.entrada.dataPagamento)}` : "em aberto"}</span></div>}
                {p.pecasSemNf > 0 && <div className="text-xs font-semibold mb-2 flex items-center gap-1" style={{ color: C.red }}><AlertTriangle size={13} /> {p.pecasSemNf} peça(s) concluída(s) na expedição sem NF casada.</div>}
                {(p.faturamento.casadas || []).length ? p.faturamento.casadas.map((n) => (
                  <div key={n.numero} className="py-2" style={{ borderTop: `1px solid ${C.line}` }}>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-semibold">NF {n.numero}</span><span style={{ color: C.sub }}>{dOnly(n.emissao)}</span>{n.pecas ? <span style={{ color: C.sub }}>{n.pecas} pç</span> : null}
                      {n.modo === "MANUAL" && <span style={{ color: C.sub }}>casada{n.casadoPor ? ` por ${n.casadoPor}` : ""}</span>}
                      <span className="ml-auto font-semibold">{brl(n.valor)}</span>
                      <button onClick={async () => { if (await confirmar(`Descasar a NF ${n.numero} deste pedido? O pedido volta a ter o saldo a faturar.`)) { if (await descasar(user, numero, n.numero)) carregar(); } }} title="Descasar" style={{ color: C.sub }}><X size={13} /></button>
                    </div>
                    {n.contas.length ? n.contas.map((c) => (
                      <div key={c.id} className="flex items-center gap-3 text-[11px] pl-4 pt-1" style={{ color: C.sub }}>
                        <span>venc. {dOnly(c.vencimento)}</span><span>{c.titulo}</span>{c.antecipado && <span style={{ color: C.yellow }}>antecipado</span>}
                        <span className="ml-auto" style={{ color: c.status === "PAGO" ? C.green : C.text }}>{brl(c.valor)} · {c.status === "PAGO" ? `recebido ${dOnly(c.dataPagamento)}` : c.status === "ABERTO" ? "em aberto" : c.status.toLowerCase()}</span>
                      </div>
                    )) : <div className="text-[11px] pl-4 pt-1" style={{ color: C.yellow }}>sem contas a receber lançadas para esta NF</div>}
                  </div>
                )) : <div className="text-xs" style={{ color: C.sub }}>Nenhuma NF casada com o pedido.{p.faturamento.nfs.length ? ` NFs do KM: ${p.faturamento.nfs.map((x) => x.numero).join(", ")}.` : ""}</div>}
              </div>
              {/* v1131 — despesas: contas a pagar lançadas para este pedido (inteiras ou a parte da divisão entre pedidos) */}
              <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <div className="text-sm font-bold flex-1" style={{ color: C.navy }}>Despesas do pedido (contas a pagar)</div>
                  {(p.despesas?.itens || []).length > 0 && <span className="text-xs" style={{ color: C.sub }}>total <b style={{ color: C.text }}>{brl(p.despesas.total)}</b> · pago <b style={{ color: C.green }}>{brl(p.despesas.pago)}</b> · em aberto <b style={{ color: C.accent }}>{brl(p.despesas.emAberto)}</b>{Number(p.total) > 0 ? ` · ${(p.despesas.total / Number(p.total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do pedido` : ""}</span>}
                </div>
                {(p.despesas?.itens || []).length ? p.despesas.itens.map((x) => (
                  <div key={x.tituloId} className="py-1.5 text-xs flex flex-wrap items-center gap-x-3 gap-y-0.5" style={{ borderTop: `1px solid ${C.line}` }}>
                    <span style={{ color: C.sub }}>venc. {dOnly(x.vencimento)}</span>
                    <span className="font-semibold" style={{ color: C.text }}>{x.titulo}</span>
                    <span style={{ color: C.sub }}>{x.parceiro}{x.numeroDoc ? ` · doc ${x.numeroDoc}` : ""}</span>
                    {x.dividida && <span className="px-1.5 rounded font-semibold" style={{ background: C.yellowSoft, color: C.yellow }} title={`Conta de ${brl(x.valorConta)} dividida entre pedidos`}>parte de {brl(x.valorConta)}</span>}
                    {x.origem && <span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: "#EEF3FB", color: "#3D6799" }} title={x.origem === "TERCEIRIZADO" ? "Linhas deste pedido no lançamento de terceirizados/serviços" : "Conta a pagar que cita o nº do pedido"}>{x.origem === "TERCEIRIZADO" ? "terceirizado" : "cita o pedido"}</span>}
                    <span className="ml-auto font-semibold" style={{ color: x.status === "PAGO" ? C.green : C.text }}>{brl(x.valor)} · {x.status === "PAGO" ? `paga ${dOnly(x.dataPagamento)}` : "em aberto"}</span>
                  </div>
                )) : <div className="text-xs" style={{ color: C.sub }}>Nenhuma conta a pagar lançada para este pedido.</div>}
              </div>
              {/* v1034 — conteúdo de importação dos materiais (RET: acima de 40% perde o recolhimento de 2%) */}
              <ConteudoImportacao numero={numero} veVal={veVal} />
              {/* v557 — fretes (CT-e): entrega pelas NFs casadas · compra pelas OCs com itens do pedido */}
              <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <div className="flex items-center gap-2 mb-2">
                  <Truck size={15} style={{ color: C.accent }} />
                  <div className="text-sm font-bold flex-1" style={{ color: C.navy }}>Fretes</div>
                  {(p.faturamento.fretes || []).length > 0 && <span className="text-xs" style={{ color: C.sub }}>total {brl((p.faturamento.fretes || []).reduce((s, f) => s + f.valorFrete, 0))}</span>}
                </div>
                {(p.faturamento.fretes || []).length ? p.faturamento.fretes.map((f) => {
                  const a = (k) => `/api/logistica/fretes?u=${user.id}&id=${f.id}&arq=${k}${k.endsWith("xml") ? "&baixar=1" : ""}`;
                  return (
                    <div key={f.id} className="py-2 text-xs" style={{ borderTop: `1px solid ${C.line}` }}>
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="px-1.5 py-0.5 rounded font-semibold" style={{ background: f.tipo === "COMPRA" ? "#FFF1E8" : "#E8F1FD", color: f.tipo === "COMPRA" ? C.accent : "#1570EF" }}>{f.tipo === "COMPRA" ? "Compra" : "Entrega"}</span>
                        <span className="font-semibold">CT-e {f.numero}</span><span style={{ color: C.sub }}>{dOnly(f.emissao)} · {f.transportadora}</span>
                        <span style={{ color: C.sub }}>NF {f.nfs.map((x) => x.numero).join(", ") || "—"}</span>
                        <span className="ml-auto font-semibold">{brl(f.valorFrete)}{f.pct != null ? <span style={{ color: C.sub }}> · {brl(f.pct)}% da NF</span> : null}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 pl-1 pt-1" style={{ color: C.sub }}>
                        <span>{f.origem || "?"} → {f.destino || "?"}{f.volumes != null ? ` · ${f.volumes} vol.` : ""}</span>
                        <span>{f.entregue ? `entregue ${dOnly(f.entregue)} · ${f.diasTransporte} dia(s) de transporte` : `em trânsito${f.previsaoEntrega ? ` · previsão ${dOnly(f.previsaoEntrega)}` : ""}`}</span>
                        {f.contas.map((c) => <span key={c.id} style={{ color: c.status === "PAGO" ? C.green : C.text }}>conta {brl(c.valor)} · {c.status === "PAGO" ? "paga" : `vence ${dOnly(c.vencimento)}`}</span>)}
                        <span className="ml-auto flex gap-2">
                          {f.ctePdf && <a href={a("cte-pdf")} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold" style={{ color: C.red }}><FileText size={12} /> CT-e</a>}
                          {f.cteXml && <a href={a("cte-xml")} className="inline-flex items-center gap-0.5 font-semibold" style={{ color: "#1570EF" }}><FileCode2 size={12} /> CT-e</a>}
                          {f.nfs.some((x) => x.temPdf) && <a href={a("nf-pdf")} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold" style={{ color: C.red }}><FileText size={12} /> NF</a>}
                          {f.nfs.some((x) => x.temXml) && <a href={a("nf-xml")} className="inline-flex items-center gap-0.5 font-semibold" style={{ color: "#1570EF" }}><FileCode2 size={12} /> NF</a>}
                        </span>
                      </div>
                    </div>
                  );
                }) : <div className="text-xs" style={{ color: C.sub }}>Nenhum CT-e ligado às NFs deste pedido (frete entrega) nem às OCs dos materiais dele (frete compra).</div>}
              </div>
          </div>
        )}
        {p && guia === "geral" && (
          <div className="flex-1 overflow-auto grid gap-4 p-4" style={{ gridTemplateColumns: "minmax(0,1.6fr) minmax(320px,1fr)" }}>
            <div className="space-y-4 min-w-0">
              <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <div className="grid gap-3 text-sm" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))" }}>
                  {[["Cliente", p.cliente], ["OC do cliente", p.oc || "—"], ["Vendedor", p.vendedor || "—"], ["Condição", p.condicao || "—"],
                    ["Emissão", dBR(p.emissao)], ["Entrega", dBR(p.prazo)], ["Prev. término", dBR(p.previsto)], ["Valor", brl(p.total)]].map(([l, v]) => (
                    <div key={l} className="min-w-0"><div className="text-xs" style={{ color: C.sub }}>{l}</div>
                      <div className="font-semibold truncate flex items-center gap-1" style={{ color: l === "Prev. término" && p.criticaPrazo ? C.red : C.text }} title={l === "Prev. término" && p.criticaPrazo ? p.criticaPrazo : String(v)}>{v}</div></div>
                  ))}
                </div>
                <div className="mt-3">
                  <div className="text-xs mb-1" style={{ color: C.sub }}>Observação</div>
                  <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} className="w-full px-2 py-1.5 rounded text-sm" style={{ border: `1px solid ${C.line}` }} />
                  {obs !== (p.obs || "") && <button onClick={salvarObs} disabled={salvObs} className="ce-bt mt-1 px-3 py-1 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}>{salvObs ? "Salvando…" : "Salvar observação"}</button>}
                </div>
                {p.nfObs && <div className="mt-2"><div className="text-xs mb-0.5" style={{ color: C.sub }}>Observação da NF</div><div className="text-xs" style={{ color: C.text }}>{p.nfObs}</div></div>}
              </div>

              <AnexosCard p={p} user={user} veVal={veVal} />

              <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <div className="flex items-center mb-2"><div className="text-sm font-bold flex-1" style={{ color: C.navy }}>Itens</div>
                  <button onClick={() => setItensLanc((v) => !v)} className="text-xs underline" style={{ color: C.sub }}>{itensLanc ? "ver status no PCP" : "ver grade e FPP"}</button></div>
                {/* v1301 — itens como no Acompanhamento do comercial: status PCP de cada item; clique abre a linha do tempo (etapas) */}
                {!itensLanc && <DetalhePcp user={user} numero={numero} op vazio={<div className="text-xs py-2" style={{ color: C.sub }}>Este pedido ainda não está no PCP. <button onClick={() => setItensLanc(true)} className="underline" style={{ color: "#001E41" }}>ver itens do lançamento</button></div>} />}
                {itensLanc && p.itens.map((i) => (
                  <div key={i.chave} className="flex items-center gap-3 py-2" style={{ borderTop: `1px solid ${C.line}` }}>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold" style={{ color: C.text }}>{i.codigo ? `${i.codigo} · ` : ""}{i.descricao}</div>
                      <div className="text-xs" style={{ color: C.sub }}>{i.qtd} peças{i.preco ? ` · ${brl(i.preco)}/pç` : ""}{i.grade?.length ? ` · ${i.grade.map((g) => `${g.tam}:${g.qtd}`).join(" ")}` : ""}</div>
                    </div>
                    {i.fase && <ChipFase f={i.fase} />}
                    {i.fppId ? (
                      <div className="flex gap-1">
                        <button onClick={() => setVerFpp(i)} className="flex items-center gap-1 text-xs px-2 py-1 rounded" style={{ border: `1px solid ${C.line}`, color: C.text }}><FileText size={12} /> FPP {fmtFpp(i.fppNumero)}</button>
                        <button onClick={() => editarFpp(i.fppId)} className="flex items-center gap-1 text-xs px-2 py-1 rounded" style={{ border: `1px solid ${C.line}`, color: "#001E41" }}><Pencil size={12} /> Editar</button>
                      </div>
                    ) : <span className="text-xs" style={{ color: C.sub }}>sem FPP</span>}
                  </div>
                ))}
              </div>

            </div>

            <div className="space-y-4 min-w-0">
              <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <div className="text-sm font-bold mb-1" style={{ color: C.navy }}>Linha do tempo</div>
                {p.ciclo && <div className="text-xs mb-3 rounded-md px-2 py-1.5" style={{ background: C.panel2, color: C.text }}>
                  Ciclo completo: <b>{dOnly(p.ciclo.inicio)} → {p.ciclo.fim ? dOnly(p.ciclo.fim) : "em aberto"}</b> · {p.ciclo.dias ?? "—"} dia(s){p.ciclo.aberto ? " até hoje (do lançamento à última parcela recebida)" : " (do lançamento à última parcela recebida)"}</div>}
                {p.erroPcp && <div className="text-xs mb-2" style={{ color: C.red }}>PCP indisponível: {p.erroPcp}</div>}
                <div className="space-y-0">
                  {p.ocorrencias.map((o, i) => {
                    const cor = o.tipo === "RECEBER" ? (o.status === "PAGO" ? C.green : o.status === "CANCELADO" ? C.sub : C.accent) : o.emCurso ? C.accent : FASE_COR[o.tipo] || { COMPRAS: C.yellow, PRODUCAO: "#0E8F8F", FATURAMENTO: C.green, TRANSPORTE: C.blue }[o.tipo] || C.navy;
                    const temDet = !!o.detalhe;
                    return (
                    <div key={i} className="flex gap-3">
                      <div className="flex flex-col items-center"><span className="rounded-full mt-1" style={{ width: 10, height: 10, background: cor }} />{i < p.ocorrencias.length - 1 && <span className="flex-1" style={{ width: 2, background: C.line }} />}</div>
                      <div className="pb-3 min-w-0 flex-1">
                        <button type="button" disabled={!temDet} onClick={() => setAbertoMarco(abertoMarco === i ? null : i)} className="text-left w-full">
                          <div className="text-sm font-semibold flex items-center gap-1" style={{ color: C.text }}>{o.titulo}{o.emCurso && <span className="ml-1 text-[11px]" style={{ color: C.accent }}>em curso</span>}
                            {o.dias != null && o.tipo !== "LANCAMENTO" && o.tipo !== "RECEBER" && <span className="ml-1 text-[11px] font-normal" style={{ color: C.sub }}>· {o.dias} dia(s)</span>}
                            {temDet && (abertoMarco === i ? <ChevronUp size={13} style={{ color: C.sub }} /> : <ChevronDown size={13} style={{ color: C.sub }} />)}</div>
                          <div className="text-xs" style={{ color: C.sub }}>
                            {o.tipo === "LANCAMENTO" ? dh(o.inicio) : o.tipo === "RECEBER" ? `vence ${dOnly(o.inicio)} · ${brl(o.valor)}` : `${dOnly(o.inicio)} → ${o.fim ? dOnly(o.fim) : o.previsto ? `previsto ${dOnly(o.previsto)}` : "…"}`}
                            {o.quem ? ` · ${o.quem}` : ""}
                          </div>
                          {o.obs && <div className="text-[11px]" style={{ color: C.sub }}>{o.obs}</div>}
                        </button>
                        {abertoMarco === i && o.detalhe?.tipo === "COMPRAS" && <div className="mt-1 space-y-1">
                          {!o.detalhe.linhas.length && <div className="text-[11px]" style={{ color: C.sub }}>Sem OC ligada a este pedido.</div>}
                          {o.detalhe.linhas.map((l, k) => l.estoque ? <div key={k} className="text-[11px] rounded px-2 py-1" style={{ background: C.panel2 }}>{l.itens} item(ns) atendido(s) pelo estoque{l.ate ? ` · liberado ${dOnly(l.ate)}` : ""}</div>
                            : <div key={k} className="text-[11px] rounded px-2 py-1" style={{ background: C.panel2 }}>
                              <div className="font-semibold" style={{ color: C.text }}>{l.oc} · {l.fornecedor || "—"} <span className="font-normal" style={{ color: C.sub }}>({String(l.status || "").toLowerCase()})</span></div>
                              <div style={{ color: C.sub }}>Em cotação{l.cotacao.pic ? ` (PIC ${l.cotacao.pic})` : ""}: {dOnly(l.cotacao.de)} → {dOnly(l.cotacao.ate)}{l.cotacao.dias != null ? ` · ${l.cotacao.dias} d` : ""}</div>
                              <div style={{ color: C.sub }}>Em OC: {dOnly(l.emOc.de)} → {l.emOc.ate ? dOnly(l.emOc.ate) : "aguardando a NF"}{l.emOc.dias != null ? ` · ${l.emOc.dias} d` : ""}</div>
                              <div style={{ color: C.sub }}>NF{l.nfEstoque.nf ? ` ${l.nfEstoque.nf}` : ""} → estoque: {l.nfEstoque.de ? dOnly(l.nfEstoque.de) : "—"} → {l.nfEstoque.ate ? dOnly(l.nfEstoque.ate) : l.previsao ? `previsto ${dOnly(l.previsao)}` : "…"}{l.nfEstoque.dias != null ? ` · ${l.nfEstoque.dias} d` : ""}</div>
                            </div>)}
                        </div>}
                        {abertoMarco === i && o.detalhe?.tipo === "PRODUCAO" && <div className="mt-1 space-y-1">
                          {o.detalhe.itens.map((it, k) => <div key={k} className="text-[11px] rounded px-2 py-1" style={{ background: C.panel2 }}>
                            <div className="font-semibold" style={{ color: C.text }}>{it.item}{it.pecas ? ` · ${it.pecas} pç` : ""} <span className="font-normal" style={{ color: C.sub }}>{dOnly(it.inicio)} → {it.fim ? dOnly(it.fim) : it.previsto ? `previsto ${dOnly(it.previsto)}` : "…"}{it.dias != null ? ` · ${it.dias} d` : ""}</span></div>
                            {it.etapas.map((e2, j) => <div key={j} style={{ color: C.sub }}>• {e2.etapa}{e2.prestador ? ` (${e2.prestador})` : ""}: {dOnly(e2.de)} → {e2.ate ? dOnly(e2.ate) : e2.previsto ? `previsto ${dOnly(e2.previsto)}` : "em curso"}</div>)}
                          </div>)}
                        </div>}
                      </div>
                    </div>);
                  })}
                </div>
              </div>
              <Comentarios numero={numero} user={user} lista={p.comentarios} onNovo={carregar} />
            </div>
          </div>
        )}
        {modais}
      </div>
    </div>
  );
}

// v642 — anexos do pedido (visão geral e guia OP)
function AnexosCard({ p, user, veVal }) {
  const abrirAnexo = (a) => window.open(`/api/pp/${p.pp.id}?anexo=${a.id}&_u=${user?.id}`, "_blank");
  return (
              <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <div className="flex items-center gap-2 mb-2"><Paperclip size={15} style={{ color: C.accent }} /><div className="text-sm font-bold flex-1" style={{ color: C.navy }}>Anexos</div>{p.anexos.length > 0 && <span className="text-xs" style={{ color: C.sub }}>{p.anexos.length}</span>}</div>
                {p.anexos.length ? (
                  <div className="flex flex-wrap gap-2">
                    {p.anexos.map((a) => (
                      <button key={a.id} onClick={() => abrirAnexo(a)} title={`${a.nome}${a.criadoPorNome ? ` · ${a.criadoPorNome}` : ""}`} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs max-w-[260px]" style={{ border: `1px solid ${C.line}`, background: C.panel2 }}>
                        {a.categoria && <span className="px-1 rounded text-[10px] font-semibold" style={{ background: C.accentSoft, color: C.accent }}>{ANEXO_CAT[a.categoria] || a.categoria}</span>}
                        <span className="truncate" style={{ color: C.text }}>{a.nome}</span>
                      </button>
                    ))}
                  </div>
                ) : <div className="text-xs" style={{ color: C.sub }}>{p.pp ? "Nenhum anexo no lançamento." : "Pedido sem lançamento no sistema — sem anexos."}</div>}
                {p.pp?.origem === "PEDIDOS" && (p.pp.temPv || p.pp.temOp) && (
                  <div className="flex gap-2 mt-2">
                    {p.pp.temOp && <button onClick={() => window.open(`/api/pp/${p.pp.id}?arquivo=arquivoOpPdf&_u=${user?.id}`, "_blank")} className="flex items-center gap-1 text-xs px-2 py-1 rounded" style={{ border: `1px solid ${C.line}`, color: C.red }}><FileText size={12} /> OP do KM</button>}
                    {veVal && p.pp.temPv && <button onClick={() => window.open(`/api/pp/${p.pp.id}?arquivo=arquivoPedidoPdf&_u=${user?.id}`, "_blank")} className="flex items-center gap-1 text-xs px-2 py-1 rounded" style={{ border: `1px solid ${C.line}`, color: C.red }}><FileText size={12} /> PV do KM</button>}
                  </div>
                )}
              </div>
  );
}
// v638 — guia OP: todos os dados de cada item do pedido (grade, parâmetros de produção, tecido/FPP, foto) e a fase de cada um no PCP
const ANEXO_CAT = { OC: "OC", SOLICITACAO: "Solicitação", LAYOUT: "Layout", OUTRO: "Outro", NF_CLIENTE: "NF do cliente (portal)" };   // v1078
function GuiaOp({ p, user, componentes, verFpp, anexos }) {
  const tot = p.itens.reduce((s, i) => s + (Number(i.qtd) || 0), 0);
  const porFase = {};
  for (const i of p.itens) { const f = i.fase || "FORA"; porFase[f] = (porFase[f] || 0) + (Number(i.qtd) || 0); }
  return (
    <div className="flex-1 overflow-auto p-4 space-y-4">
      <div className="rounded-xl p-4 flex flex-wrap items-center gap-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <Factory size={18} style={{ color: C.accent }} />
        <div><div className="text-xs" style={{ color: C.sub }}>Ordem de produção</div><div className="font-bold" style={{ color: C.navy }}>{p.numero} · {p.itens.length} item(ns) · {tot.toLocaleString("pt-BR")} peças</div></div>
        <div className="flex flex-wrap gap-2 ml-auto">
          {Object.entries(porFase).sort((a, b) => (FASE_ORD[a[0]] ?? 99) - (FASE_ORD[b[0]] ?? 99)).map(([f, q]) => (
            <span key={f} className="flex items-center gap-1 text-xs"><ChipFase f={f} /><span style={{ color: C.sub }}>{q.toLocaleString("pt-BR")} pç</span></span>
          ))}
        </div>
        {p.erroPcp && <div className="w-full text-xs" style={{ color: C.red }}>PCP indisponível: {p.erroPcp}</div>}
      </div>
      {anexos}
      {p.itens.map((i, k) => {
        const comps = componentes[i.tipoPeca] || [];
        const pars = [...(i.parametros || [])].sort((a, b) => { const x = comps.indexOf(a.t), y = comps.indexOf(b.t); return (x < 0 ? 999 : x) - (y < 0 ? 999 : y); });
        const grade = (i.grade || []).filter((g) => Number(g.qtd) > 0);
        return (
          <div key={i.chave} className="rounded-xl overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="flex flex-wrap items-center gap-2 px-4 py-2.5" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
              <span className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold" style={{ background: C.navy, color: "#fff" }}>{k + 1}</span>
              <span className="text-sm font-bold" style={{ color: C.text }}>{i.descricao || "—"}</span>
              <span className="text-xs" style={{ color: C.sub }}>{[i.tipoPeca, i.codigo ? `cód. ${i.codigo}` : ""].filter(Boolean).join(" · ")}</span>
              <span className="ml-auto text-sm font-bold" style={{ color: C.navy }}>{(Number(i.qtd) || 0).toLocaleString("pt-BR")} pç</span>
            </div>
            <div className="flex gap-4 p-4">
              <div className="shrink-0 rounded-lg overflow-hidden flex items-center justify-center" style={{ width: 150, height: 150, background: C.panel2, border: `1px solid ${C.line}` }}>
                {i.foto ? <img src={i.foto} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <span className="text-xs" style={{ color: C.sub }}>sem layout</span>}
              </div>
              <div className="flex-1 min-w-0 space-y-3">
                {/* fase no PCP */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs rounded-lg px-3 py-2" style={{ background: i.fase ? `${FASE_COR[i.fase] || C.sub}12` : C.panel2 }}>
                  <span className="font-semibold" style={{ color: C.sub }}>PCP</span>
                  {i.fase ? <ChipFase f={i.fase} /> : <span style={{ color: C.sub }}>{p.fase === "DESIGN" || p.fase === "COMPRAS" || p.fase === "PROGRAMAR" ? `${FASE_TXT[p.fase]} (ainda não está no PCP)` : "item não encontrado no PCP"}</span>}
                  {i.etapa && <span><span style={{ color: C.sub }}>etapa </span><b>{i.etapa}</b></span>}
                  {i.situacao && <span><span style={{ color: C.sub }}>situação </span><b>{i.situacao}</b></span>}
                  {i.previsto && <span><span style={{ color: C.sub }}>prev. término </span><b style={{ color: p.prazo && String(i.previsto).slice(0, 10) > p.prazo ? C.red : undefined }}>{dOnly(i.previsto)}</b></span>}
                  {i.op && i.op !== p.numero && <span><span style={{ color: C.sub }}>OP PCP </span><b>{i.op}</b></span>}
                </div>
                {/* grade */}
                {grade.length > 0 && (
                  <table className="text-xs" style={{ borderCollapse: "collapse" }}>
                    <tbody>
                      <tr>{grade.map((g) => <th key={g.tam} className="px-2.5 py-1 font-semibold" style={{ border: `1px solid ${C.line}`, background: C.panel2, color: C.sub }}>{g.tam}</th>)}<th className="px-2.5 py-1" style={{ border: `1px solid ${C.line}`, background: C.navy, color: "#fff" }}>TOTAL</th></tr>
                      <tr>{grade.map((g) => <td key={g.tam} className="px-2.5 py-1 text-center" style={{ border: `1px solid ${C.line}` }}>{g.qtd}</td>)}<td className="px-2.5 py-1 text-center font-bold" style={{ border: `1px solid ${C.line}` }}>{(Number(i.qtd) || 0).toLocaleString("pt-BR")}</td></tr>
                    </tbody>
                  </table>
                )}
                {/* parâmetros de produção */}
                {pars.length ? (
                  <div className="grid gap-x-4 gap-y-1 text-xs" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
                    {pars.map((x) => (
                      <div key={x.t} className="flex gap-2 py-0.5" style={{ borderBottom: `1px dashed ${C.line}` }}>
                        <span className="shrink-0 font-semibold" style={{ color: C.sub, minWidth: 90 }}>{x.t}</span><span className="min-w-0" style={{ color: C.text }}>{x.v}</span>
                      </div>
                    ))}
                  </div>
                ) : <div className="text-xs" style={{ color: C.sub }}>Sem parâmetros de produção informados.</div>}
                {/* v650 — arquivos do item */}
                {(i.anexos || []).length > 0 && p.pp && (
                  <div>
                    <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Arquivos do item</div>
                    <div className="flex flex-wrap gap-2">
                      {i.anexos.map((a) => { const url = `/api/pp/${p.pp.id}?item=${a.itemId}&k=${a.k}&_u=${user?.id}`; const img = /^image\//.test(a.mime || "") || /\.(png|jpe?g|gif|webp)$/i.test(a.nome || "");
                        return <a key={`${a.itemId}-${a.k}`} href={url} target="_blank" rel="noreferrer" title={a.nome} className="flex flex-col items-center gap-1 rounded-lg p-1.5 text-[11px]" style={{ border: `1px solid ${C.line}`, background: C.panel2, width: 110 }}>
                          {img ? <img src={url} alt="" style={{ width: 96, height: 72, objectFit: "cover", borderRadius: 4 }} /> : <span className="flex items-center justify-center" style={{ width: 96, height: 72, color: C.red }}><FileText size={28} /></span>}
                          <span className="truncate w-full text-center" style={{ color: C.text }}>{a.nome}</span>
                        </a>; })}
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-2 text-xs">
                  {i.fppId ? <button onClick={() => verFpp(i)} className="flex items-center gap-1 px-2 py-1 rounded" style={{ border: `1px solid ${C.line}`, color: C.text }}><FileText size={12} /> FPP {fmtFpp(i.fppNumero)}</button> : <span style={{ color: C.sub }}>sem FPP</span>}
                  {i.compra && <span style={{ color: C.sub }}>compras: <b style={{ color: C.text }}>{i.compra}</b></span>}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
const FASE_ORD = { COMPRAS: 0, PROGRAMAR: 1, CORTE: 2, PERSONALIZACAO: 3, COSTURA: 4, EXPEDICAO: 5, CONCLUIDO: 6, FORA: 7 };

function Comentarios({ numero, user, lista, onNovo }) {
  const [txt, setTxt] = useState("");
  const [mencoes, setMencoes] = useState([]);
  const [us, setUs] = useState(_usuarios || []);
  const [sug, setSug] = useState(null);   // termo depois do @
  const [env, setEnv] = useState(false);
  const ref = useRef(null);
  useEffect(() => { if (!_usuarios) fetch("/api/usuarios/lista").then((r) => r.json()).then((l) => { _usuarios = Array.isArray(l) ? l : []; setUs(_usuarios); }).catch(() => {}); }, []);
  function mudar(v) {
    setTxt(v);
    const m = v.match(/@([\p{L}]*)$/u);
    setSug(m ? m[1] : null);
  }
  function marcar(u) {
    const nome = nomeU(u);
    setTxt((t) => t.replace(/@([\p{L}]*)$/u, `@${nome} `));
    setMencoes((m) => (m.some((x) => x.id === u.id) ? m : [...m, { id: u.id, nome }]));
    setSug(null); ref.current?.focus();
  }
  async function enviar() {
    if (!txt.trim()) return;
    setEnv(true);
    const ativos = mencoes.filter((m) => txt.includes(`@${m.nome}`));
    const r = await fetch("/api/producao/gestao", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "comentar", numero, texto: txt, mencoes: ativos.map((m) => m.id), autorId: user?.id, autorNome: nomeU(user) }) });
    setEnv(false);
    if (!r.ok) return alerta("Não foi possível comentar.");
    setTxt(""); setMencoes([]); onNovo();
  }
  const sugs = sug != null ? us.filter((u) => sem(nomeU(u)).includes(sem(sug))).slice(0, 6) : [];
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="text-sm font-bold mb-2 flex items-center gap-1" style={{ color: C.navy }}><MessageSquare size={14} /> Comentários</div>
      <div className="space-y-2 mb-3 max-h-72 overflow-auto">
        {!lista.length && <div className="text-xs" style={{ color: C.sub }}>Nenhum comentário.</div>}
        {lista.map((c) => (
          <div key={c.id} className="rounded-lg px-3 py-2" style={{ background: C.panel2 }}>
            <div className="text-[11px]" style={{ color: C.sub }}><b style={{ color: C.text }}>{c.autorNome || "—"}</b> · {dh(c.createdAt)}</div>
            <div className="text-sm whitespace-pre-wrap" style={{ color: C.text }}>{c.texto}</div>
          </div>
        ))}
      </div>
      <div className="relative">
        <textarea ref={ref} value={txt} onChange={(e) => mudar(e.target.value)} rows={3} placeholder="Escreva um comentário… use @ para marcar alguém"
          className="w-full px-2 py-1.5 rounded text-sm" style={{ border: `1px solid ${C.line}` }} />
        {sugs.length > 0 && (
          <div className="absolute z-10 left-0 right-0 rounded-md shadow-lg" style={{ background: "#fff", border: `1px solid ${C.line}`, bottom: "100%" }}>
            {sugs.map((u) => <button key={u.id} type="button" onMouseDown={(e) => { e.preventDefault(); marcar(u); }} className="block w-full text-left px-3 py-1.5 text-sm hover:bg-gray-50">{nomeU(u)} <span className="text-xs" style={{ color: C.sub }}>{u.setor || ""}</span></button>)}
          </div>
        )}
        <div className="flex items-center justify-between mt-1">
          <span className="text-[11px]" style={{ color: C.sub }}>Quem for marcado recebe uma mensagem.</span>
          <button onClick={enviar} disabled={env || !txt.trim()} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded text-xs font-semibold" style={{ background: C.accent, color: "#fff", opacity: txt.trim() ? 1 : 0.5 }}><Send size={12} /> Comentar</button>
        </div>
      </div>
    </div>
  );
}

// v1336 — contas a receber do pedido: as que já são dele (pedido, NFs, vinculadas) · v1374 — sem a vinculação de contas do cliente
function ContasPedidoModal({ numero, user, onClose }) {
  const [d, setD] = useState(null);
  const [sel, setSel] = useState([]);
  const [salv, setSalv] = useState(false);
  const [mudou, setMudou] = useState(false);
  const carregar = () => fetch(`/api/producao/gestao?contasPedido=${encodeURIComponent(numero)}`).then((r) => r.json()).then((x) => { setD(x); setSel((x.vinculadas?.fin || []).map(Number)); }).catch((e) => setD({ error: e.message }));
  useEffect(() => { carregar(); }, [numero]);
  const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
  const daPedido = new Set((d?.atual?.titulos || []).filter((t) => t.base === "FIN" && t.origem !== "VINCULADA").map((t) => t.id));
  const somaSel = (d?.contas || []).filter((c) => sel.includes(c.id) && !daPedido.has(c.id)).reduce((a, c) => a + c.valor, 0);
  const gravar = async () => {
    setSalv(true);
    const r = await fetch("/api/producao/gestao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "vincularContas", numero, ids: sel, autorNome: nomeU(user) }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setSalv(false);
    if (r.error) return alerta(r.error);
    setMudou(true); carregar();
  };
  const at = d?.atual;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-6" style={{ background: "rgba(0,30,65,.45)" }} onClick={() => onClose(mudou)}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full max-w-3xl flex flex-col overflow-hidden shadow-2xl" style={{ background: C.panel, maxHeight: "85vh" }}>
        <div className="flex items-center px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="flex-1"><div className="font-bold" style={{ color: C.navy }}>Contas a receber · pedido {numero}</div>
            {d && !d.error && <div className="text-xs" style={{ color: C.sub }}>{d.cliente} · total {brl(d.total)} · contas do pedido {brl(at?.soma)} {at?.cobre ? "· cobre o total ✓" : "· NÃO cobre o total"}</div>}</div>
          <button onClick={() => onClose(mudou)}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-5 overflow-auto text-sm space-y-4">
          {!d && <Loader2 className="animate-spin" size={18} style={{ color: C.sub }} />}
          {d?.error && <div style={{ color: C.red }}>{d.error}</div>}
          {d && !d.error && <>
            <div>
              <div className="font-semibold mb-1" style={{ color: C.navy }}>Contas deste pedido</div>
              {!(at?.titulos || []).length ? <div className="text-xs" style={{ color: C.red }}>Nenhuma conta ligada ao pedido.</div> :
                <table className="w-full text-xs"><tbody>{at.titulos.map((t) => <tr key={t.base + t.id} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td className="py-1">{t.titulo}</td><td className="text-right">{brl(t.valor)}</td><td className="pl-3" style={{ color: t.status === "PAGO" ? C.green : C.sub }}>{t.status}</td>
                  <td className="pl-3" style={{ color: C.sub }}>{t.origem === "NF" ? "pela NF" : t.origem === "VINCULADA" ? "vinculada" : t.base === "PORTAL" ? "financeiro NORT/LOJA" : "do pedido"}</td></tr>)}</tbody></table>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}

// v1371 — Movimento fiscal › Faturamento disponível: pedidos "a faturar" ou com FPD (peças concluídas sem NF), com as ações
//   de faturamento da Operação num menu por linha. Faturar aqui atualiza a Operação na hora (e vice-versa).
export function FaturamentoDisponivel({ user, d, erro, recarregar, componentes = {}, veVal = false }) {
  const [q, setQ] = useState("");
  const [acao, setAcao] = useState(null);   // { numero, direto, nfAuto }
  const [aberto, setAberto] = useState(null);
  useEffect(() => { const f = (e) => { if (e.detail?.v !== "pedido") { setAberto(null); setAcao(null); } }; window.addEventListener("ce:ir", f); return () => window.removeEventListener("ce:ir", f); }, []);   // v1451
  const [casar, setCasar] = useState(null);
  const [docsAb, setDocsAb] = useState(null);
  useEffect(() => { if (!docsAb) return; const f = () => setDocsAb(null); const t = setTimeout(() => window.addEventListener("click", f), 0); return () => { clearTimeout(t); window.removeEventListener("click", f); }; }, [docsAb]);
  const podeEmitir = gerencial(user) || /ADM|FINANCEIRO/.test(String(user?.setor || ""));
  const lista = useMemo(() => {
    const l = pedidosFaturaveis(d);
    const termos = sem(q).split(/\s+/).filter(Boolean);
    return (termos.length ? l.filter((p) => { const h = sem(`${p.numero} ${p.cliente} ${p.grupoCliente || ""} ${p.oc || ""} ${p.itensTxt || ""}`); return termos.every((t) => h.includes(t)); }) : l)
      .sort((a, b) => (a.faturar === "A_FATURAR" ? 0 : 1) - (b.faturar === "A_FATURAR" ? 0 : 1) || String(a.previsto || a.prazo || "9").localeCompare(String(b.previsto || b.prazo || "9")));
  }, [d, q]);
  const fechar = () => { setAcao(null); recarregar?.(); avisarFaturamento(); };
  const th = "px-3 py-2 font-semibold whitespace-nowrap";
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
        <div className="flex items-center gap-2 px-2 rounded" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
          <Search size={14} style={{ color: C.sub }} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, grupo, nº do pedido, OC ou item…" className="py-1.5 text-xs outline-none w-64" />
          {q && <button onClick={() => setQ("")} style={{ color: C.sub }}><X size={13} /></button>}
        </div>
        <span className="text-xs" style={{ color: C.sub }}>{lista.length} pedido(s) · {brl(lista.reduce((a, p) => a + valorDisponivel(p), 0))} disponível para faturar</span>
        <span className="text-[11px] ml-auto" style={{ color: C.sub }}>Atualiza junto com a Operação</span>
      </div>
      {erro && <div className="mx-4 mt-3 text-xs" style={{ color: C.red }}>{erro}</div>}
      {!d && !erro && <div className="px-4 py-6 text-xs flex items-center gap-2" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> Lendo os pedidos…</div>}
      {d && <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub }}>
            <th className={`${th} text-left`}>Pedido</th><th className={`${th} text-left`}>Cliente</th><th className={`${th} text-left`}>Disponível</th><th className={`${th} text-right`}>Valor</th>
            <th className={`${th} text-left`}>Previsto</th><th className={`${th} text-left`}>Situação</th><th className={`${th} text-left`}>NFs</th><th className={th} />
          </tr></thead>
          <tbody>
            {lista.map((p) => {
              const fpd = p.faturar !== "A_FATURAR" && p.prontos?.length > 0;
              const servico = p.tipoPedido === "SERVIÇO" || /SERVI[ÇC]O/i.test(String(p.itensTxt || ""));
              const ab = (direto, nfAuto = null) => setAcao({ numero: p.numero, direto, nfAuto });
              return (
                <tr key={p.numero} style={{ borderTop: `1px solid ${C.line}` }} className="hover:bg-gray-50">
                  <td className="px-3 py-2 font-semibold whitespace-nowrap"><button onClick={() => setAberto(p.numero)} style={{ color: C.navy }} title="Abrir o pedido">{p.numero}</button></td>
                  <td className="px-3 py-2">{p.cliente}<div className="text-[11px]" style={{ color: C.sub }}>{p.nItens} item(ns){p.oc ? ` · OC ${p.oc}` : ""}</div></td>
                  <td className="px-3 py-2 text-left whitespace-nowrap">{fpd
                    ? <span title={(p.prontos || []).map((x) => `${x.pecas} pç · ${x.produto || x.itemCode || ""}`).join("\n")}><b>{p.pecasSemNf}</b> de {p.pecas} pç <FpdCartao p={p} user={user} veVal={veVal} solto onMontar={() => ab("NFE", { numero: p.numero, itens: p.prontos })} /></span>
                    : <span><b>{Math.max(0, (Number(p.pecas) || 0) - (Number(p.pecasFaturadas) || 0))}</b> pç · tudo concluído</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{brl(valorDisponivel(p))}{fpd && <div className="text-[10px]" style={{ color: C.sub }}>proporcional às peças prontas</div>}</td>
                  <td className="px-3 py-2 text-left whitespace-nowrap">{dBR(p.previsto || p.prazo)}</td>
                  <td className="px-3 py-2 text-left"><span className="inline-flex items-center gap-1 whitespace-nowrap">{p.faturar === "AAF" ? <Chip cor={C.yellow} titulo={p.aaf?.obs ? `Negado: ${p.aaf.obs}` : "Aguardando autorização de faturamento do vendedor"}>AAF</Chip> : <ChipFaturar f={p.faturar} saldo={p.aFaturar} nfs={p.nfsTxt} semContas={p.semContasReceber} />}{p.interno && <Chip cor={C.sub}>Interno</Chip>}</span></td>
                  <td className="px-3 py-2 text-left"><DocsChips numero={p.numero} docs={p.docs} u={user.id} aberto={docsAb === p.numero} setAberto={(v) => setDocsAb(v ? p.numero : null)} /></td>
                  <td className="px-3 py-2 text-right"><div className="inline-flex"><MenuFaturar destaque opcoes={[
                    !servico && podeEmitir && [fpd ? "Emitir NF-e das peças prontas" : "Emitir NF-e", fpd ? `${p.pecasSemNf} peça(s) concluída(s) sem NF · SEFAZ-MG` : "Direto na SEFAZ-MG", () => ab("NFE", fpd ? { numero: p.numero, itens: p.fase === "CONCLUIDO" || p.prontos.some((x) => x.saldo) ? null : p.prontos } : null)],
                    servico && podeEmitir && ["Emitir NFS-e", "Pelo Emissor Nacional", () => ab("NFS")],
                    ["Faturar sem NF", "Lança as contas a receber à mão (ou não) e tira do a faturar", () => ab("SEMNF")],
                    ["Incluir NF emitida", "XML e PDF de uma NF já emitida", () => ab("INCLUIR")],
                    ["Casar com NF do movimento", "Liga a NF já registrada a este pedido", () => setCasar(p.numero)],
                    ["Abrir o pedido", "Card completo, como na Operação", () => setAberto(p.numero)],
                  ].filter(Boolean)} /></div></td>
                </tr>
              );
            })}
            {!lista.length && <tr><td colSpan={8} className="px-3 py-8 text-center" style={{ color: C.sub }}>Nada disponível para faturar.</td></tr>}
          </tbody>
        </table>
      </div>}
      {acao && <PedidoTela key={`${acao.numero}-${acao.direto}`} numero={acao.numero} user={user} componentes={componentes} veVal={veVal} direto={acao.direto} nfAuto={acao.nfAuto} onClose={fechar} />}
      {aberto && <PedidoTela numero={aberto} user={user} componentes={componentes} veVal={veVal} onClose={() => { setAberto(null); recarregar?.(); avisarFaturamento(); }} />}
      {casar && <CasarPedidoModal user={user} pedido={casar} onClose={() => setCasar(null)} onFeito={() => { recarregar?.(); avisarFaturamento(); }} />}
    </div>
  );
}
// pedidos com faturamento disponível: concluídos a faturar ou com peças concluídas sem NF (FPD)
export const pedidosFaturaveis = (d) => (d?.pedidos || []).filter((p) => !p.faturado && !(p.tipoPedido === "SERVIÇO" && /^NORT\b/.test(String(p.cliente || ""))) /* v1389 — serviço NORT fatura pela NORT */ && p.faturar !== "SEM_NOTA" && (p.faturar === "A_FATURAR" || (p.prontos?.length > 0 && Number(p.pecasSemNf) > 0)));
export const valorDisponivel = (p) => (p.faturar === "A_FATURAR" ? Number(p.aFaturar) || Number(p.total) || 0
  : Math.round((Number(p.total) || 0) / Math.max(1, Number(p.pecas) || 1) * (Number(p.pecasSemNf) || 0) * 100) / 100);
