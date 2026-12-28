"use client";
// v1383 — Contabilidade da NORT: NFs do mês (emitidas e recebidas), extratos Bradesco e C6, contato da contabilidade,
//   relatório (planilha) e pacote para enviar no fim do mês
import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Upload, Download, Send, Trash2, FileText, Loader2, Building2, FileSpreadsheet } from "lucide-react";
import { alerta, confirmar } from "./dialogo";
import { useAtualizaSozinho } from "./atualizacao";

const C = { navy: "#001E41", accent: "#FF6B1A", sub: "#667085", line: "#E4E7EC", panel: "#fff", panel2: "#F9FAFB", green: "#12A150", greenSoft: "#E7F6EC", red: "#D92D20", redSoft: "#FEECEB", text: "#1D2939" };
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1]); fr.readAsDataURL(file); });
const mesAnterior = () => { const d = new Date(Date.now() - 3 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const soma = (c, k) => { const [a, m] = c.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 + k, 1)); return d.toISOString().slice(0, 7); };

function CardExtrato({ titulo, tipos, docs, onSubir, onExcluir, u }) {
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-2 mb-3"><Building2 size={16} style={{ color: C.navy }} /><div className="font-bold text-sm" style={{ color: C.navy }}>{titulo}</div></div>
      <div className="grid grid-cols-2 gap-2">
        {tipos.map(([k, fmt]) => {
          const d = docs.find((x) => x.tipo === k);
          return (
            <label key={k} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onSubir(k, e.dataTransfer.files); }}
              className="rounded-lg p-3 cursor-pointer text-xs block" style={{ border: `1px dashed ${d ? C.green : C.line}`, background: d ? C.greenSoft : C.panel2 }}>
              <input type="file" className="hidden" accept={fmt === "PDF" ? ".pdf" : ".ofx"} onChange={(e) => { onSubir(k, e.target.files); e.target.value = ""; }} />
              <div className="font-semibold mb-1" style={{ color: d ? C.green : C.sub }}>{fmt}</div>
              {d ? <div className="flex items-center gap-1"><a href={`/api/fin/nortContab?u=${u}&competencia=x&doc=${d.id}`.replace("competencia=x", `competencia=${d.competencia || "2000-01"}`)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="underline truncate" style={{ color: C.text }} title={d.nomeOriginal || d.nome}>{d.nome}</a>
                <button onClick={(e) => { e.preventDefault(); onExcluir(d); }} title="Excluir"><Trash2 size={12} style={{ color: C.sub }} /></button></div>
                : <div style={{ color: C.sub }}><Upload size={12} className="inline mr-1" />clique ou solte o {fmt}</div>}
            </label>
          );
        })}
      </div>
    </div>
  );
}

export default function NortContabilidade({ user }) {
  const [comp, setComp] = useState(mesAnterior());
  const [d, setD] = useState(null);
  const [contato, setContato] = useState({ nome: "", email: "", telefone: "", obs: "" });
  const [msg, setMsg] = useState("");
  const [st, setSt] = useState("");
  const carregar = () => fetch(`/api/fin/nortContab?u=${user.id}&competencia=${comp}`, { cache: "no-store" }).then((r) => r.json()).then((x) => { if (x.error) return alerta(x.error); setD(x); setContato(x.contato || {}); }).catch((e) => alerta(e.message));
  useEffect(() => { setD(null); carregar(); }, [comp]);
  useAtualizaSozinho(carregar);
  const post = (b) => fetch("/api/fin/nortContab", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, competencia: comp, ...b }) }).then((r) => r.json()).catch((e) => ({ error: e.message }));
  const subir = async (tipo, files) => {
    const l = Array.from(files || []); if (!l.length) return;
    setSt("Guardando…"); const erros = [];
    for (const f of l) { const r = await post({ tipo, nome: f.name, conteudo: await readB64(f) }); if (r.error) erros.push(r.error); }
    setSt(""); if (erros.length) alerta(erros.join("\n")); carregar();
  };
  const excluir = async (doc) => { if (!(await confirmar(`Excluir ${doc.nome}?`))) return; await fetch(`/api/fin/nortContab?u=${user.id}&id=${doc.id}`, { method: "DELETE" }); carregar(); };
  const salvarContato = async () => { const r = await post({ acao: "contato", contato }); if (r.error) return alerta(r.error); alerta("Contato da contabilidade da NORT salvo."); };
  const enviar = async () => {
    if (!contato.email) return alerta("Preencha o e-mail da contabilidade da NORT.");
    if (!(await confirmar(`Enviar o pacote contábil da NORT de ${MESES[Number(comp.slice(5, 7)) - 1]}/${comp.slice(0, 4)} para ${contato.email}?\n\nVai em anexo um ZIP com o relatório das NFs, os XMLs, DANFEs, eventos e os extratos.`))) return;
    setSt("Montando e enviando o pacote…");
    const r = await post({ acao: "enviar", email: contato.email, mensagem: msg });
    setSt("");
    if (r.error) return alerta(r.error);
    alerta(`Enviado para ${r.para.join(", ")}: ${r.arquivos} arquivo(s), ${kb(r.tamanho)}.`); carregar();
  };
  const docs = (d?.docs || []).map((x) => ({ ...x, competencia: comp }));
  const emi = d?.emitidas || [], mov = d?.movimento || [];
  const ent = mov.filter((x) => x.tipo === "ENTRADA"), sai = mov.filter((x) => x.tipo === "SAIDA");
  const tot = (l) => l.filter((x) => x.situacao !== "CANCELADA").reduce((a, x) => a + x.valor, 0);
  const Tab = ({ titulo, l, parte }) => (
    <div className="rounded-xl mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="flex items-center px-4 py-2.5" style={{ borderBottom: `1px solid ${C.line}` }}><div className="font-bold text-sm flex-1" style={{ color: C.navy }}>{titulo} · {l.length}</div><div className="text-sm font-semibold" style={{ color: C.navy }}>{brl(tot(l))}</div></div>
      {!l.length ? <div className="px-4 py-4 text-xs" style={{ color: C.sub }}>Nenhuma no mês.</div> :
        <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr style={{ color: C.sub }}>{["Data", "Modelo", "Nº", parte, "CPF/CNPJ", "Natureza", "Valor", "Situação"].map((h, i) => <th key={i} className={`px-3 py-1.5 font-semibold ${h === "Valor" ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
          <tbody>{l.map((x) => <tr key={`${x.modelo}-${x.id}`} style={{ borderTop: `1px solid ${C.line}`, color: x.situacao === "CANCELADA" ? C.sub : C.text, textDecoration: x.situacao === "CANCELADA" ? "line-through" : "none" }}>
            <td className="px-3 py-1.5">{dBR(x.data)}</td><td className="px-3 py-1.5">{x.modelo}</td><td className="px-3 py-1.5 font-semibold">{x.numero}{x.serie ? `/${x.serie}` : ""}</td>
            <td className="px-3 py-1.5">{x.parceiro}</td><td className="px-3 py-1.5">{x.documento || "—"}</td><td className="px-3 py-1.5">{x.natureza || "—"}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">{brl(x.valor)}</td><td className="px-3 py-1.5">{x.situacao === "CANCELADA" ? "Cancelada" : x.situacao === "AUTORIZADA" ? "Autorizada" : x.situacao === "LANCADA" ? "Lançada" : "Registrada"}</td></tr>)}</tbody></table></div>}
    </div>
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex items-center gap-1 rounded-lg px-1 py-1" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
          <button onClick={() => setComp(soma(comp, -1))} className="p-1"><ChevronLeft size={16} /></button>
          <div className="text-sm font-bold w-36 text-center" style={{ color: C.navy }}>{MESES[Number(comp.slice(5, 7)) - 1]}/{comp.slice(0, 4)}</div>
          <button onClick={() => setComp(soma(comp, 1))} className="p-1"><ChevronRight size={16} /></button>
        </div>
        <span className="text-xs" style={{ color: C.sub }}>Contabilidade da NORT · NFs do mês, extratos e pacote para o contador</span>
        <span className="flex-1" />
        {st && <span className="text-xs flex items-center gap-1" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin" /> {st}</span>}
        <a href={`/api/fin/nortContab?u=${user.id}&competencia=${comp}&xlsx=1`} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy, background: C.panel }}><FileSpreadsheet size={14} /> Relatório (Excel)</a>
        <a href={`/api/fin/nortContab?u=${user.id}&competencia=${comp}&zip=1`} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy, background: C.panel }}><Download size={14} /> Baixar pacote (ZIP)</a>
      </div>
      {!d ? <div className="text-sm flex items-center gap-2" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Carregando…</div> : <>
        <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          <CardExtrato titulo="Extrato conta Bradesco" tipos={[["BRADESCO_PDF", "PDF"], ["BRADESCO_OFX", "OFX"]]} docs={docs} onSubir={subir} onExcluir={excluir} u={user.id} />
          <CardExtrato titulo="Extrato conta C6" tipos={[["C6_PDF", "PDF"], ["C6_OFX", "OFX"]]} docs={docs} onSubir={subir} onExcluir={excluir} u={user.id} />
          <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
            <div className="font-bold text-sm mb-2" style={{ color: C.navy }}>Contato da contabilidade da NORT</div>
            {[["nome", "Nome / escritório"], ["email", "E-mail (pode separar vários por ;)"], ["telefone", "Telefone / WhatsApp"], ["obs", "Observação"]].map(([k, p]) => (
              <input key={k} value={contato[k] || ""} onChange={(e) => setContato((c) => ({ ...c, [k]: e.target.value }))} placeholder={p} className="w-full rounded px-2 py-1.5 text-xs mb-1.5 outline-none" style={{ border: `1px solid ${C.line}` }} />))}
            <button onClick={salvarContato} className="ce-bt px-3 py-1 rounded text-xs font-semibold" style={{ background: C.navy, color: "#fff" }}>Salvar contato</button>
          </div>
        </div>
        <div className="rounded-xl p-4 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="font-bold text-sm mb-1" style={{ color: C.navy }}>Outros arquivos do mês</div>
          <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); subir("OUTRO", e.dataTransfer.files); }} className="block rounded-lg p-3 text-xs cursor-pointer mb-2" style={{ border: `1px dashed ${C.line}`, background: C.panel2, color: C.sub }}>
            <input type="file" multiple className="hidden" onChange={(e) => { subir("OUTRO", e.target.files); e.target.value = ""; }} /><Upload size={12} className="inline mr-1" />clique ou solte arquivos (guias, folha, comprovantes…)</label>
          {docs.filter((x) => x.tipo === "OUTRO").map((x) => <div key={x.id} className="flex items-center gap-2 text-xs py-0.5"><FileText size={12} style={{ color: C.sub }} /><a href={`/api/fin/nortContab?u=${user.id}&competencia=${comp}&doc=${x.id}`} target="_blank" rel="noreferrer" className="underline">{x.nome}</a><span style={{ color: C.sub }}>{kb(x.tamanho)}</span><button onClick={() => excluir(x)}><Trash2 size={12} style={{ color: C.sub }} /></button></div>)}
        </div>
        <Tab titulo="NFs emitidas pelo ERP (NF-e e NFC-e)" l={emi} parte="Destinatário" />
        <Tab titulo="Outras NFs de saída (movimento fiscal da NORT)" l={sai} parte="Destinatário" />
        <Tab titulo="NFs recebidas (entradas no movimento fiscal da NORT)" l={ent} parte="Emitente" />
        <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="font-bold text-sm mb-2" style={{ color: C.navy }}>Enviar para a contabilidade</div>
          <textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Mensagem (opcional)" rows={2} className="w-full rounded px-2 py-1.5 text-xs mb-2 outline-none" style={{ border: `1px solid ${C.line}` }} />
          <div className="flex items-center gap-3">
            <button onClick={enviar} disabled={!!st} className="ce-bt ce-bt-p flex items-center gap-1 px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent, opacity: st ? 0.6 : 1 }}><Send size={14} /> Enviar pacote do mês</button>
            <span className="text-xs" style={{ color: C.sub }}>{contato.email ? `para ${contato.email} · NORT em cópia` : "preencha o e-mail da contabilidade acima"}</span>
          </div>
          {(d.envios || []).length > 0 && <div className="mt-2 text-[11px]" style={{ color: C.sub }}>{d.envios.map((e, i) => <div key={i}>Enviado em {new Date(e.em).toLocaleString("pt-BR")} para {e.para.join(", ")} · {e.arquivos} arquivo(s){e.por ? ` · ${e.por}` : ""}</div>)}</div>}
        </div>
      </>}
    </div>
  );
}
