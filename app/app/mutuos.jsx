"use client";
// v1756 — Mútuos: contratos, documentos assinados, aditivos, quitação e avisos de vencimento
// v1786 — coluna "Documentos e ações" à direita: ícones para baixar cada documento e "+" com todas as operações do contrato
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Download, FileSignature, FileText, FolderDown, FolderOpen, Loader2, Merge, Pencil, Trash2, Upload, X } from "lucide-react";
import { alerta, confirmar, perguntar } from "./dialogo";
import { abrirPdf } from "./docLinks";
import { BtnOp, OpsMenu } from "./opsMenu";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6", green: "#12A150", greenSoft: "#E7F6EE", yellow: "#9A6700", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA", navy: "#001E41", blue: "#2E7CD6", blueSoft: "#EAF2FC" };
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const inp = { border: `1px solid ${C.line}`, background: "#fff", color: C.text };
const b64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onerror = no; r.onload = () => ok(String(r.result).split(",")[1] || ""); r.readAsDataURL(f); });

const ehPrazo = (x) => ["ADITIVO", "CONSOLIDACAO"].includes(x.tipo) && x.situacao === "MINUTA";
const o2 = (n) => `OP ${String(n).padStart(2, "0")}`;
// v1786 — termo de consolidação gerado: as operações já aparecem em uma linha só (os contratos se juntam quando o assinado é anexado)
function juntar(l) {
  const out = [], feitos = new Set();
  for (const c of l) {
    const k = c.consolidacao; if (!k) { out.push(c); continue; }
    if (feitos.has(k.docId)) continue; feitos.add(k.docId);
    const g = l.filter((x) => x.consolidacao?.docId === k.docId), a = [...g].sort((x, y) => String(x.vencimento).localeCompare(String(y.vencimento)))[0], s = (q) => g.reduce((t, x) => t + (x[q] || 0), 0);
    out.push({ ...a, id: g[0].id, nome: k.nome, op: k.op, capital: s("capital"), jurosMes: s("jurosMes"), taxaMensal: g.every((x) => x.taxaMensal === a.taxaMensal) ? a.taxaMensal : null, dataContrato: null, partes: g[0].partes, semContrato: false,
      docs: [...new Map(g.flatMap((x) => x.docs).map((x) => [x.id, x])).values()], observacao: g.filter((x) => x.observacao).map((x) => `${o2(x.op)}: ${x.observacao}`).join("\n\n") || null, origem: g });
  }
  return out;
}
function situacao(c) {
  if (c.quitado) return ["QUITADO", C.green, C.greenSoft, 9];
  if (c.socio) return ["SÓCIO · SEM CONTRATO", C.sub, C.panel2, 5];
  if (c.quitacao) return [`QUITAR EM ${dBR(c.quitacao.vencimento)}`, C.blue, C.blueSoft, 3];
  const min = c.docs.find(ehPrazo);
  if (c.faltam != null && c.faltam < 0) return [`VENCIDO HÁ ${-c.faltam} DIA(S)`, C.red, C.redSoft, 0, min];
  if (c.faltam != null && c.faltam <= 7) return [c.faltam === 0 ? "VENCE HOJE" : `VENCE EM ${c.faltam} DIA(S)`, C.accent, C.accentSoft, 1, min];
  if (c.faltam != null && c.faltam <= 30) return [`VENCE EM ${c.faltam} DIAS`, C.yellow, C.yellowSoft, 2, min];
  return ["EM DIA", C.green, C.greenSoft, 4, min];
}
const Selo = ({ cor, bg, children, title }) => <span title={title} className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: cor, background: bg }}>{children}</span>;
const Btn = ({ cor = C.navy, cheio, children, ...p }) => <button {...p} className="ce-bt ce-bt-p inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50" style={cheio ? { background: cor, color: "#fff", border: `1px solid ${cor}` } : { border: `1px solid ${C.line}`, color: cor, background: "#fff" }}>{children}</button>;
const Campo = ({ l, children }) => <label className="block text-xs mb-3"><span className="block mb-1 font-semibold" style={{ color: C.sub }}>{l}</span>{children}</label>;
const podeJuntar = (x, c) => !x.quitado && !x.socio && !x.quitacao && x.credor === c.credor && !!x.partes?.mutuario?.doc && x.partes.mutuario.doc === c.partes?.mutuario?.doc;
const todosDocs = (c) => [...new Map([...c.docs, ...(c.origem || []).flatMap((x) => x.docs)].map((x) => [x.id, x])).values()];
// ícone do documento: verde = assinado, amarelo = falta assinar; clicar baixa (no celular o PDF abre o compartilhar)
const CURTO = { CONTRATO: "Contrato", ADITIVO: "Aditivo", CONSOLIDACAO: "Consolidação", PROMISSORIA: "Promissória", QUITACAO: "Quitação", COMPROVANTE: "Comprovante" };
const ANEXAR = { CONTRATO: "Anexar contrato assinado", ADITIVO: "Anexar aditivo assinado", CONSOLIDACAO: "Anexar termo assinado", QUITACAO: "Anexar quitação assinada", PROMISSORIA: "Anexar promissória assinada" };
const temPdf = (x) => x.situacao !== "ASSINADO" && ["ADITIVO", "CONSOLIDACAO", "QUITACAO"].includes(x.tipo);   // gerado pelo sistema: tem Word e PDF
function ChipDoc({ x, d, user }) {
  const falta = x.situacao === "MINUTA", pdf = temPdf(x) || x.mime === "application/pdf";
  const href = `/api/fin/mutuos?u=${user.id}&doc=${x.id}${temPdf(x) ? "&pdf=1" : ""}&baixar=1`;
  return <a href={href} download onClick={pdf ? (e) => abrirPdf(e, href) : undefined} title={`${d.tipos[x.tipo] || x.tipo} · ${falta ? "falta assinar" : "assinado"}${x.novoVencimento ? ` · até ${dBR(x.novoVencimento)}` : ""}\n${x.nome}\nClique para baixar`}
    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap hover:underline" style={{ background: falta ? C.yellowSoft : C.panel2, color: falta ? C.yellow : C.green }}>
    <FileText size={12} style={{ color: pdf ? C.red : C.blue }} />{CURTO[x.tipo] || "Documento"}{x.novoVencimento ? ` ${dBR(x.novoVencimento).replace(/\/20(\d\d)$/, "/$1")}` : ""}</a>;
}
function Janela({ titulo, onClose, children, largura = 560 }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-auto" style={{ background: "rgba(0,30,65,0.35)" }}>
      <div className="rounded-xl my-8 w-full" style={{ background: C.panel, maxWidth: largura }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}><div className="font-bold" style={{ color: C.navy }}>{titulo}</div><button onClick={onClose} aria-label="Fechar" style={{ color: C.sub }}><X size={18} /></button></div>
        <div className="p-5">{children}</div>
      </div>
    </div>);
}

export default function Mutuos({ user }) {
  const [d, setD] = useState(null), [erro, setErro] = useState(""), [aviso, setAviso] = useState(""), [st, setSt] = useState("");
  const [modal, setModal] = useState(null), [verQuit, setVerQuit] = useState(false), [verGerais, setVerGerais] = useState(false);
  const carregar = () => fetch(`/api/fin/mutuos?u=${user.id}`, { cache: "no-store" }).then((r) => r.json()).then((x) => (x.error ? setErro(x.error) : setD(x))).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);
  const post = async (corpo, msg) => {
    setSt(corpo.acao); setErro("");
    const r = await fetch("/api/fin/mutuos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setSt(""); if (r.error) { alerta(r.error); return null; }
    await carregar(); if (msg) setAviso(typeof msg === "function" ? msg(r) : msg); return r;
  };
  const lista = useMemo(() => juntar(d?.contratos || []).filter((c) => verQuit || !c.quitado).sort((a, b) => situacao(a)[3] - situacao(b)[3] || String(a.vencimento || "").localeCompare(String(b.vencimento || "")) || a.op - b.op), [d, verQuit]);
  if (!d) return <div className="p-6 text-center">{erro ? <span style={{ color: C.red }}>{erro}</span> : <Loader2 size={18} className="animate-spin inline" />}</div>;
  const vivos = d.contratos.filter((c) => !c.quitado), quit = d.contratos.length - vivos.length, soma = (l, k) => l.reduce((s, c) => s + (c[k] || 0), 0);
  const venc = vivos.filter((c) => !c.quitacao && !c.socio && c.faltam < 0), perto = vivos.filter((c) => !c.quitacao && !c.socio && c.faltam >= 0 && c.faltam <= 7), aQuitar = vivos.filter((c) => c.quitacao);
  const minutas = [...new Map(vivos.flatMap((c) => c.docs.filter(ehPrazo)).map((x) => [x.id, x])).values()];
  const drive = async () => { const link = await perguntar("Cole o link da pasta do Google Drive.\nEla precisa estar aberta para quem tem o link. O que já foi importado não duplica."); if (link) post({ acao: "drive", link }, (r) => `Drive: ${r.novos} arquivo(s) novo(s), ${r.repetidos} já estava(m)${r.erros.length ? ` · ${r.erros.length} com erro: ${r.erros.slice(0, 3).join("; ")}` : ""}.`); };
  const Kpi = ({ t, v, s, cor }) => <div className="rounded-xl p-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}><div className="text-[11px] font-semibold" style={{ color: C.sub }}>{t}</div><div className="text-lg font-bold" style={{ color: cor || C.navy }}>{v}</div><div className="text-[11px]" style={{ color: C.sub }}>{s}</div></div>;
  return (
    <div>
      <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <Kpi t="Capital em aberto" v={brl(soma(vivos, "capital"))} s={`${juntar(vivos).length} contrato(s)`} />
        <Kpi t="Juros por mês" v={brl(soma(vivos, "jurosMes"))} s="pela taxa de cada contrato" />
        <Kpi t="Vencidos" v={brl(soma(venc, "capital"))} s={`${venc.length} contrato(s)`} cor={venc.length ? C.red : C.green} />
        <Kpi t="Vencem em até 7 dias" v={brl(soma(perto, "capital"))} s={`${perto.length} contrato(s)`} cor={perto.length ? C.accent : C.green} />
        <Kpi t="Aditivos e termos sem assinatura" v={String(minutas.length)} s="o vencimento novo vale quando você anexa o assinado" cor={minutas.length ? C.yellow : C.green} />
      </div>
      {[...new Map(aQuitar.map((c) => [c.quitacao.id, c.quitacao])).values()].map((q) => { const l = aQuitar.filter((c) => c.quitacao.id === q.id); return (
        <div key={q.id} className="mb-3 px-3 py-2 rounded-lg text-xs font-semibold" style={{ background: C.blueSoft, color: C.navy }}>Quitação programada de {l[0].credor}: {brl(q.valor)} em {dBR(q.vencimento)} ({l.map((c) => `OP ${String(c.op).padStart(2, "0")}`).join(", ")}). Ao baixar a conta “{q.titulo}”, os contratos ficam quitados sozinhos.</div>); })}
      {aviso && <div className="mb-3 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2" style={{ background: C.greenSoft, color: C.green }}><CheckCircle2 size={14} /> {aviso}<button className="ml-auto" aria-label="Fechar" onClick={() => setAviso("")}><X size={13} /></button></div>}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="text-xs flex items-center gap-1.5" style={{ color: C.sub }}><CalendarClock size={14} /> Avisos na caixa de entrada e no celular: 30 dias, 7 dias, 1 dia, no dia e a cada semana depois de vencido.</div>
        <div className="flex-1" />
        {quit > 0 && <Btn cor={C.sub} onClick={() => setVerQuit(!verQuit)}>{verQuit ? "Ocultar" : "Mostrar"} quitados ({quit})</Btn>}
        <Btn cor={C.sub} onClick={() => setVerGerais(!verGerais)}>Modelos e controle ({d.gerais.length})</Btn>
        <Btn cor={C.sub} onClick={drive} disabled={!!st}>{st === "drive" ? <Loader2 size={13} className="animate-spin" /> : <FolderDown size={13} />} {st === "drive" ? "Importando…" : "Importar do Drive"}</Btn>
        {minutas.length > 0 && <a href={`/api/fin/mutuos?u=${user.id}&zip=aditivos`} className="ce-bt ce-bt-p inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}><Download size={13} /> Baixar {minutas.length} para assinar</a>}
        <Btn cor={C.navy} onClick={() => setModal({ t: "quitacao" })}>Programar quitação</Btn>
      </div>
      {verGerais && <div className="rounded-xl p-3 mb-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}><Docs l={d.gerais} {...{ d, user, post, setModal }} /></div>}
      <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="w-full text-xs">
          <thead><tr className="text-left" style={{ color: C.sub, borderBottom: `1px solid ${C.line}` }}>{["Operação", "Mutuante → mutuário", "Capital", "Taxa", "Juros/mês", "Depósito", "Vencimento", "Documentos e ações"].map((h, i) => <th key={i} className={`px-3 py-2 font-semibold ${[2, 3, 4].includes(i) ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>{lista.map((c) => { const [t, cor, bg, , min] = situacao(c), docs = c.docs.filter((x) => x.situacao !== "SUBSTITUIDA" && !(c.consolidacao && x.situacao === "MINUTA" && x.tipo === "CONTRATO")), semAss = docs.filter((x) => x.situacao === "MINUTA"); return (
            <tr key={c.id} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="px-3 py-2 font-semibold whitespace-nowrap"><span className="inline-flex items-center gap-1.5" style={{ color: C.navy }}>{c.nome}{c.observacao && <button onClick={() => alerta(`${c.nome}\n\n${c.observacao}`)} title={c.observacao} aria-label="Ver observação" style={{ color: C.yellow }}><AlertTriangle size={13} /></button>}</span>
                <div className="flex flex-col items-start gap-1 mt-1"><Selo cor={cor} bg={bg}>{t}</Selo>{min && <Selo cor={C.yellow} bg={C.yellowSoft}>{min.tipo === "CONSOLIDACAO" ? "CONSOLIDAÇÃO" : "ADITIVO"} ATÉ {dBR(min.novoVencimento)} SEM ASSINATURA</Selo>}{c.semContrato && <Selo cor={C.red} bg={C.redSoft} title="Nenhum contrato assinado arquivado nesta operação">FALTA CONTRATO ASSINADO</Selo>}</div>
                {c.origem?.length > 0 && <div className="mt-1.5 font-normal text-[11px]" style={{ color: C.sub }}>{c.origem.map((x) => <div key={x.id}><b>{o2(x.op)}</b> · {brl(x.capital)} · depósito {dBR(x.dataContrato)} · vencia {dBR(x.vencimento)}</div>)}</div>}</td>
              <td className="px-3 py-2 whitespace-nowrap"><div>{c.partes?.mutuante?.nome || c.credor || "—"}</div><div style={{ color: C.sub }}>→ {c.partes?.mutuario?.nome || "—"}</div></td>
              <td className="px-3 py-2 text-right font-bold whitespace-nowrap">{brl(c.capital)}</td><td className="px-3 py-2 text-right whitespace-nowrap">{c.taxaMensal == null ? "—" : `${String(c.taxaMensal).replace(".", ",")}%`}</td><td className="px-3 py-2 text-right whitespace-nowrap">{brl(c.jurosMes)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{dBR(c.dataContrato)}</td><td className="px-3 py-2 whitespace-nowrap font-semibold">{dBR(c.vencimento)}</td>
              <td className="px-3 py-2" style={{ minWidth: 250 }}><div className="flex items-center gap-1">
                <div className="flex flex-wrap items-center gap-1 flex-1">{docs.map((x) => <ChipDoc key={x.id} {...{ x, d, user }} />)}{!docs.length && <span style={{ color: C.sub }}>Sem documentos</span>}</div>
                <OpsMenu titulo={`Ações · ${c.nome}`}>
                  {semAss.map((x) => <BtnOp key={x.id} cor={C.green} title={x.nome} onClick={() => setModal({ t: "assinado", x })}><Upload size={13} /> {ANEXAR[x.tipo] || "Anexar documento assinado"}</BtnOp>)}
                  {!c.quitado && !c.socio && !c.consolidacao && <BtnOp cor={C.navy} title="Prorrogar o vencimento" onClick={() => setModal({ t: "aditivo", c })}><FileSignature size={13} /> {min ? "Refazer aditivo" : "Criar aditivo"}</BtnOp>}
                  {!c.quitado && !c.socio && !c.quitacao && (c.consolidacao || d.contratos.filter((x) => podeJuntar(x, c)).length > 1) && <BtnOp cor={C.navy} title="Reunir os mútuos deste credor em um só" onClick={() => setModal({ t: "consolidar", c })}><Merge size={13} /> {c.consolidacao ? "Refazer consolidação" : "Consolidar mútuos"}</BtnOp>}
                  {c.consolidacao && <BtnOp cor={C.red} title="O termo sem assinatura é descartado e as operações voltam a ter uma linha cada" onClick={async () => { if (await confirmar("Desfazer a consolidação?\n\nO termo sem assinatura é descartado e as operações voltam a ter uma linha cada.")) post({ acao: "desfazerConsolidacao", docId: c.consolidacao.docId }, "Consolidação desfeita."); }}><X size={13} /> Desfazer consolidação</BtnOp>}
                  <BtnOp cor={C.navy} onClick={() => setModal({ t: "anexar", c })}><Upload size={13} /> Anexar outro documento</BtnOp>
                  {!c.consolidacao && <BtnOp cor={C.navy} onClick={() => setModal({ t: "termo", c })}><FileText size={13} /> Termo de quitação</BtnOp>}
                  <BtnOp cor={C.navy} onClick={() => setModal({ t: "partes", c })}><Pencil size={13} /> Dados das partes</BtnOp>
                  {todosDocs(c).length > 0 && <BtnOp cor={C.navy} title="Inclui os substituídos, o Word e a exclusão" onClick={() => setModal({ t: "docs", c })}><FolderOpen size={13} /> Todos os documentos ({todosDocs(c).length})</BtnOp>}
                </OpsMenu></div></td>
            </tr>); })}
            {!lista.length && <tr><td colSpan={8} className="px-3 py-6 text-center" style={{ color: C.sub }}>Nenhum mútuo em aberto.</td></tr>}
          </tbody>
        </table>
      </div>
      {modal && <Modais key={`${modal.t}${modal.x?.id || modal.c?.id || ""}`} m={modal} fechar={() => setModal(null)} {...{ d, user, post, st, setModal }} />}
    </div>);
}

function Docs({ l, d, user, post, setModal }) {
  if (!l.length) return <div className="text-xs" style={{ color: C.sub }}>Nenhum documento arquivado.</div>;
  const S = { ASSINADO: [C.green, "assinado"], MINUTA: [C.yellow, "falta assinar"], SUBSTITUIDA: [C.sub, "substituída"] };
  return (
    <table className="w-full text-xs rounded-lg overflow-hidden" style={{ background: "#fff" }}>
      <thead><tr className="text-left" style={{ color: C.sub }}><th className="px-3 py-1.5">Tipo</th><th className="px-3">Arquivo</th><th className="px-3">Data</th><th className="px-3">Novo vencimento</th><th className="px-3">Situação</th><th /></tr></thead>
      <tbody>{l.map((x) => { const geral = ["MODELO", "CONTROLE"].includes(x.tipo), [cor, t] = geral ? [C.sub, "—"] : S[x.situacao] || S.ASSINADO; return (
        <tr key={x.id} style={{ borderTop: `1px solid ${C.line}`, opacity: x.situacao === "SUBSTITUIDA" ? 0.55 : 1 }}>
          <td className="px-3 py-1.5 font-semibold whitespace-nowrap">{d.tipos[x.tipo] || x.tipo}</td>
          <td className="px-3"><a href={`/api/fin/mutuos?u=${user.id}&doc=${x.id}`} target="_blank" rel="noopener" className="hover:underline" style={{ color: C.blue }}>{x.nome}</a>{x.observacao && <div style={{ color: C.sub }}>{x.observacao}</div>}</td>
          <td className="px-3 whitespace-nowrap">{dBR(x.dataDoc)}</td><td className="px-3 whitespace-nowrap">{x.novoVencimento ? dBR(x.novoVencimento) : "—"}</td>
          <td className="px-3 font-semibold whitespace-nowrap" style={{ color: cor }}>{t}</td>
          <td className="px-3 text-right whitespace-nowrap">
            {x.situacao === "MINUTA" && !geral && <button onClick={() => setModal({ t: "assinado", x })} className="font-semibold underline mr-2" style={{ color: "#001E41" }}>anexar assinado</button>}
            {x.situacao !== "ASSINADO" && ["ADITIVO", "CONSOLIDACAO", "QUITACAO"].includes(x.tipo) && <a href={`/api/fin/mutuos?u=${user.id}&doc=${x.id}&pdf=1`} target="_blank" rel="noopener" className="font-semibold underline mr-2" style={{ color: C.red }}>PDF</a>}
            <a href={`/api/fin/mutuos?u=${user.id}&doc=${x.id}&baixar=1`} title="Baixar" className="inline-block align-middle mr-2" style={{ color: C.navy }}><Download size={14} /></a>
            <button title="Excluir do arquivo" onClick={async () => { if (await confirmar(`Excluir "${x.nome}" do arquivo?\n\nNão dá para desfazer.`)) post({ acao: "excluirDoc", id: x.id }, "Documento excluído."); }} className="align-middle" style={{ color: C.sub }}><Trash2 size={14} /></button></td>
        </tr>); })}</tbody>
    </table>);
}

function Modais({ m, fechar, d, user, post, st, setModal }) {
  const c = m.t === "docs" ? juntar(d.contratos).find((x) => x.id === m.c.id) || m.c : m.c, p0 = c?.partes || {}, ref = useRef(null);
  const [f, setF] = useState(() => (m.t === "aditivo" ? { novo: "", data: d.hoje } : m.t === "consolidar" ? { ids: c.consolidacao?.ids || d.contratos.filter((x) => podeJuntar(x, c)).map((x) => x.id), novo: c.consolidacao?.novo || "", data: d.hoje, juros: !!c.consolidacao?.juros, taxa: String(c.consolidacao?.juros?.taxa ?? c.taxaMensal ?? "").replace(".", ","), dia: c.consolidacao?.juros?.dia || "" } : m.t === "termo" ? { data: c.quitadoEm || c.quitacao?.vencimento || d.hoje, ressalva: "" } : m.t === "partes" ? { en: p0.mutuante?.nome || "", ed: p0.mutuante?.doc || "", et: p0.mutuante?.texto || "", eg: p0.mutuante?.genero || "M", on: p0.mutuario?.nome || "", od: p0.mutuario?.doc || "", ot: p0.mutuario?.texto || "", og: p0.mutuario?.genero || "M", firm: p0.firmadoEm || "", conta: p0.conta || "", juros: !!p0.juros, np: !!p0.promissoria, socio: !!p0.socio } : m.t === "quitacao" ? { credor: "", ids: [], titulo: "" } : { tipo: "CONTRATO", data: d.hoje, novo: "" }));
  const [arq, setArq] = useState(null), [comp, setComp] = useState([]), refC = useRef(null), [tits, setTits] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const I = (k, tipo = "text") => <input type={tipo} value={f[k]} onChange={set(k)} className="w-full rounded-lg px-2 py-2 text-sm" style={inp} />;
  const fim = async (corpo, msg) => { const r = await post(corpo, msg); if (r) fechar(); return r; };
  const Arq = <Campo l="Arquivo"><input ref={ref} type="file" className="hidden" onChange={(e) => { setArq(e.target.files?.[0] || null); e.target.value = ""; }} /><button type="button" onClick={() => ref.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setArq(e.dataTransfer.files?.[0] || null); }} className="w-full rounded-lg px-3 py-4 text-sm" style={{ border: `2px dashed ${C.line}`, color: arq ? C.text : C.sub }}>{arq ? arq.name : "Arraste ou clique para escolher"}</button></Campo>;
  // v1786 — quitação: um ou mais comprovantes de pagamento, obrigatório, em qualquer formato
  const maisComp = (l) => { const n = [...(l || [])]; setComp((a) => [...a, ...n.filter((x) => !a.some((y) => y.name === x.name && y.size === x.size))]); };
  const Comp = <div className="text-xs mb-3"><div className="mb-1 font-semibold" style={{ color: C.sub }}>Comprovantes de pagamento (obrigatório, um ou mais, qualquer formato)</div>
    {comp.map((x, i) => <div key={i} className="flex items-center gap-2 px-3 py-1.5 mb-1 rounded-lg" style={{ background: C.panel2 }}><FileText size={13} style={{ color: C.green }} /><span className="flex-1 truncate">{x.name}</span><button type="button" aria-label={`Tirar ${x.name}`} title="Tirar" onClick={() => setComp(comp.filter((_, k) => k !== i))} style={{ color: C.sub }}><X size={13} /></button></div>)}
    <input ref={refC} type="file" multiple className="hidden" onChange={(e) => { maisComp(e.target.files); e.target.value = ""; }} />
    <button type="button" onClick={() => refC.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); maisComp(e.dataTransfer.files); }} className="w-full rounded-lg px-3 py-3 text-sm" style={{ border: `2px dashed ${comp.length ? C.line : C.accent}`, color: C.sub }}>{comp.length ? "Adicionar outro comprovante" : "Arraste ou clique para escolher"}</button></div>;
  const comprovantes = () => Promise.all(comp.map(async (x) => ({ nome: x.name, conteudo: await b64(x) })));
  const Rod = ({ t, onClick, off }) => <div className="flex justify-end gap-2 mt-2"><Btn cor={C.sub} onClick={fechar}>Cancelar</Btn><Btn cheio cor={C.accent} disabled={!!st || off} onClick={onClick}>{st && <Loader2 size={13} className="animate-spin" />} {t}</Btn></div>;
  if (m.t === "docs") return <Janela titulo={`Documentos · ${c.nome}`} onClose={fechar} largura={960}><div className="overflow-auto"><Docs l={todosDocs(c)} {...{ d, user, post, setModal }} /></div></Janela>;
  if (m.t === "aditivo") return <Janela titulo={`Aditivo de prazo · ${c.nome}`} onClose={fechar}>
    <div className="text-xs mb-3" style={{ color: C.sub }}>Vencimento atual: <b>{dBR(c.vencimento)}</b>. Se já venceu na data da assinatura, o texto diz que as condições valem desde o vencimento. O contrato só muda de data quando você anexar o assinado.</div>
    <Campo l="Novo vencimento">{I("novo", "date")}</Campo><Campo l="Data da assinatura">{I("data", "date")}</Campo>
    <Rod t="Gerar aditivo" off={!f.novo} onClick={() => fim({ acao: "minuta", tipo: "ADITIVO", contratoId: c.id, novoVencimento: f.novo, data: f.data }, (r) => `Pronto: ${r.nome}. Baixe pelo ícone na linha, colha as assinaturas e anexe o assinado pelo +.`)} /></Janela>;
  if (m.t === "consolidar") {
    const l = d.contratos.filter((x) => podeJuntar(x, c)), sel = l.filter((x) => f.ids.includes(x.id)), tot = sel.reduce((s, x) => s + x.capital, 0);
    return <Janela titulo={`Consolidar mútuos · ${c.credor}`} onClose={fechar}>
      <div className="text-xs mb-3" style={{ color: C.sub }}>Um termo reúne as operações em uma só, com um vencimento. Os aditivos sem assinatura dessas operações são substituídos. Os contratos se juntam quando você anexar o termo assinado.</div>
      {l.map((x) => <label key={x.id} className="flex items-center gap-2 text-xs mb-1"><input type="checkbox" checked={f.ids.includes(x.id)} onChange={(e) => setF({ ...f, ids: e.target.checked ? [...f.ids, x.id] : f.ids.filter((i) => i !== x.id) })} /> {x.nome} · {brl(x.capital)} · vence {dBR(x.vencimento)}</label>)}
      <div className="text-xs font-semibold my-2">Total: {brl(tot)}</div>
      <Campo l="Novo vencimento">{I("novo", "date")}</Campo><Campo l="Data da assinatura">{I("data", "date")}</Campo>
      <label className="flex items-center gap-1.5 text-xs mb-2"><input type="checkbox" checked={f.juros} onChange={set("juros")} /> Escrever a taxa de juros no termo</label>
      {f.juros ? <div className="grid grid-cols-2 gap-x-3"><Campo l="Juros ao mês (%)">{I("taxa")}</Campo><Campo l="Pagos todo dia">{I("dia", "number")}</Campo></div> : <div className="text-xs mb-3" style={{ color: C.sub }}>Sem marcar, o termo diz que a remuneração já ajustada em cada mútuo não muda.</div>}
      <Rod t="Gerar termo" off={!f.novo || sel.length < 2 || (f.juros && (!f.taxa || !f.dia))} onClick={() => fim({ acao: "consolidar", contratoIds: sel.map((x) => x.id), novoVencimento: f.novo, data: f.data, juros: f.juros ? { taxa: f.taxa, dia: f.dia } : null }, (r) => `Pronto: ${r.nome}. Baixe pelo ícone na linha e anexe o assinado pelo +.`)} /></Janela>;
  }
  if (m.t === "termo") return <Janela titulo={`Termo de quitação · ${c.nome}`} onClose={fechar}><div className="text-xs mb-3" style={{ color: C.sub }}>O mutuante declara que recebeu {brl(c.capital)}. Colha a assinatura só depois do pagamento. Para arquivar o termo assinado, é obrigatório anexar o comprovante de pagamento (um ou mais).</div><Campo l="Data do pagamento">{I("data", "date")}</Campo><Campo l="Ainda há juros a pagar depois? Em que data (o termo ressalva)">{I("ressalva", "date")}</Campo>
    <Rod t="Gerar termo" onClick={() => fim({ acao: "minuta", tipo: "QUITACAO", contratoId: c.id, data: f.data, ressalva: f.ressalva || null }, (r) => `Pronto: ${r.nome}.`)} /></Janela>;
  if (m.t === "assinado") return <Janela titulo="Anexar o documento assinado" onClose={fechar}><div className="text-xs mb-3" style={{ color: C.sub }}>{m.x.nome}{m.x.novoVencimento ? <> · {m.x.tipo === "CONSOLIDACAO" ? "as operações viram um só contrato, com vencimento em" : "o contrato passa a vencer em"} <b>{dBR(m.x.novoVencimento)}</b></> : null}</div>{Arq}{m.x.tipo === "QUITACAO" && Comp}
    <Rod t="Anexar" off={!arq || (m.x.tipo === "QUITACAO" && !comp.length)} onClick={async () => fim({ acao: "assinado", minutaId: m.x.id, nome: arq.name, conteudo: await b64(arq), dataDoc: m.x.dataDoc, comprovantes: await comprovantes() }, (r) => `Documento assinado arquivado${r.consolidado ? ` e operações reunidas na ${r.consolidado}` : r.aplicado ? " e vencimento atualizado" : ""}.`)} /></Janela>;
  if (m.t === "anexar") return <Janela titulo={`Anexar documento · ${c.nome}`} onClose={fechar}>
    <Campo l="Tipo"><select value={f.tipo} onChange={set("tipo")} className="w-full rounded-lg px-2 py-2 text-sm" style={inp}>{Object.entries(d.tipos).filter(([k]) => k !== "CONSOLIDACAO").map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
    {Arq}{f.tipo === "QUITACAO" && Comp}<Campo l="Data do documento">{I("data", "date")}</Campo>{f.tipo === "ADITIVO" && <Campo l="Novo vencimento (aditivo assinado)">{I("novo", "date")}</Campo>}
    <Rod t="Anexar" off={!arq || (f.tipo === "QUITACAO" && !comp.length)} onClick={async () => fim({ acao: "anexar", comprovantes: f.tipo === "QUITACAO" ? await comprovantes() : null, contratoId: c.id, tipo: f.tipo, nome: arq.name, conteudo: await b64(arq), dataDoc: f.data, novoVencimento: f.novo || null }, "Documento arquivado.")} /></Janela>;
  if (m.t === "partes") return <Janela titulo={`Dados das partes · ${c.nome}`} onClose={fechar} largura={680}>
    <div className="text-xs mb-3" style={{ color: C.sub }}>Entram no aditivo e no termo de quitação.</div>
    {[["Mutuante", "e"], ["Mutuário", "o"]].map(([t, k]) => <div key={k} className="grid gap-x-3" style={{ gridTemplateColumns: "2fr 1fr 90px" }}><Campo l={t}>{I(`${k}n`)}</Campo><Campo l="CPF/CNPJ">{I(`${k}d`)}</Campo><Campo l="Texto"><select value={f[`${k}g`]} onChange={set(`${k}g`)} className="w-full rounded-lg px-2 py-2 text-sm" style={inp}><option value="M">Masc.</option><option value="F">Fem.</option></select></Campo>
      <div style={{ gridColumn: "1 / -1" }}><Campo l="Qualificação (nacionalidade, estado civil, documentos, endereço)"><textarea rows={2} value={f[`${k}t`]} onChange={set(`${k}t`)} className="w-full rounded-lg px-2 py-2 text-sm" style={inp} /></Campo></div></div>)}
    <div className="grid grid-cols-2 gap-x-3"><Campo l="Contrato assinado em">{I("firm", "date")}</Campo><Campo l="Conta para pagamento">{I("conta")}</Campo></div>
    <div className="flex gap-4 text-xs mb-2"><label className="flex items-center gap-1.5"><input type="checkbox" checked={f.juros} onChange={set("juros")} /> Contrato prevê juros</label><label className="flex items-center gap-1.5"><input type="checkbox" checked={f.np} onChange={set("np")} /> Tem nota promissória</label><label className="flex items-center gap-1.5"><input type="checkbox" checked={f.socio} onChange={set("socio")} /> Sócio, sem contrato</label></div>
    <Rod t="Salvar" onClick={() => fim({ acao: "partes", contratoId: c.id, partes: { ...p0, mutuante: { nome: f.en.trim(), doc: f.ed.trim(), texto: f.et.trim(), genero: f.eg }, mutuario: { nome: f.on.trim(), doc: f.od.trim(), texto: f.ot.trim(), genero: f.og }, firmadoEm: f.firm || null, conta: f.conta.trim(), juros: f.juros, promissoria: f.np, socio: f.socio } }, "Dados das partes salvos.")} /></Janela>;
  // quitação: escolhe o credor, os contratos e a conta a pagar
  const credores = [...new Set(d.contratos.filter((x) => !x.quitado).map((x) => x.credor))].filter(Boolean), doCredor = d.contratos.filter((x) => !x.quitado && x.credor === f.credor);
  const escolher = async (credor) => {
    setF({ credor, ids: d.contratos.filter((x) => !x.quitado && x.credor === credor).map((x) => x.id), titulo: "" }); setTits(null); if (!credor) return;
    const r = await fetch(`/api/fin/titulos?u=${user.id}&tipo=PAGAR&de=${d.hoje.slice(0, 4)}-01-01&ate=${Number(d.hoje.slice(0, 4)) + 1}-12-31&busca=${encodeURIComponent(credor)}`).then((x) => x.json()).catch(() => ({}));
    setTits((r.titulos || []).filter((t) => t.status === "ABERTO" && `${t.titulo} ${t.parceiro}`.toUpperCase().includes(credor)).sort((a, b) => b.valor - a.valor).slice(0, 15));
  };
  return <Janela titulo="Programar quitação" onClose={fechar}>
    <div className="text-xs mb-3" style={{ color: C.sub }}>Liga os contratos à conta a pagar que os quita. Se forem todos os do credor, os juros mensais com vencimento depois dessa conta saem do contas a pagar (vão para a lixeira) e da Matriz.</div>
    <Campo l="Credor"><select value={f.credor} onChange={(e) => escolher(e.target.value)} className="w-full rounded-lg px-2 py-2 text-sm" style={inp}><option value="">Escolha…</option>{credores.map((x) => <option key={x}>{x}</option>)}</select></Campo>
    {doCredor.map((x) => <label key={x.id} className="flex items-center gap-2 text-xs mb-1"><input type="checkbox" checked={f.ids.includes(x.id)} onChange={(e) => setF({ ...f, ids: e.target.checked ? [...f.ids, x.id] : f.ids.filter((i) => i !== x.id) })} /> {x.nome} · {brl(x.capital)}</label>)}
    {f.credor && <div className="text-xs font-semibold my-2">Total: {brl(doCredor.filter((x) => f.ids.includes(x.id)).reduce((s, x) => s + x.capital, 0))}</div>}
    {f.credor && <Campo l="Conta a pagar da quitação">{!tits ? <Loader2 size={14} className="animate-spin" /> : <select value={f.titulo} onChange={set("titulo")} className="w-full rounded-lg px-2 py-2 text-sm" style={inp}><option value="">Escolha…</option>{tits.map((t) => <option key={t.id} value={t.id}>{t.titulo} · {brl(t.valor)} · {dBR(t.vencimento)}</option>)}</select>}</Campo>}
    <Rod t="Programar" off={!f.titulo || !f.ids.length} onClick={() => fim({ acao: "quitacao", contratoIds: f.ids, tituloId: Number(f.titulo) }, (r) => `Quitação programada: ${brl(r.valor)}${r.juros?.retiradas?.length ? ` · ${r.juros.retiradas.length} conta(s) de juros retirada(s)` : ""}.`)} /></Janela>;
}
