"use client";
// v1357 — notas de entrega (terceiros envolvidos): uma por local, referentes à NF de venda; ao fim, CC-e na venda com os números
import React, { useEffect, useState } from "react";
import { Loader2, X, Truck, FileCheck2 } from "lucide-react";
import { alerta, confirmar, perguntar } from "./dialogo";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150", red: "#D92D20" };
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const DOC = { CONTA_ORDEM: "Remessa por conta e ordem", REMESSA: "Remessa" };

export function EntregasTerceiros({ numero, user, onClose }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState("");
  const carregar = () => fetch(`/api/tributario?u=${user.id}&acao=entregasPedido&numero=${encodeURIComponent(numero)}`).then((r) => r.json()).then(setD).catch((e) => setD({ error: e.message }));
  useEffect(() => { carregar(); }, [numero]);
  const post = (b) => fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...b }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
  async function emitir(v, pe) {
    if (!(await confirmar(`Emitir a nota de entrega para ${pe.destinatario?.nome || pe.nome} (${pe.pecas} peça(s), ${brl(pe.valor)}) em ${v.venda.ambiente === "PRODUCAO" ? "PRODUÇÃO" : "HOMOLOGAÇÃO"}, referente à NF ${v.venda.numero}?`))) return;
    setBusy(`${v.venda.id}|${pe.local}`);
    const r = await post({ acao: "entregaTerceiro", vendaId: v.venda.id, local: pe.local });
    setBusy("");
    if (r.error) return alerta(r.error);
    if (r.nota?.status !== "AUTORIZADA") alerta(`Nota de entrega não autorizada: ${r.nota?.cStat || ""} · ${r.nota?.xMotivo || ""}`);
    else {
      if (await confirmar(`Nota de envio ${r.nota.numero} autorizada. Deseja imprimir o documento de envio (2 vias)?`)) window.open(`/api/tributario?u=${user.id}&acao=docEnvioImprimir&id=${r.nota.id}&boletos=`, "_blank");
      if (r.entregasCompletas) await cce(v, true);
    }
    carregar();
  }
  async function cce(v, perguntarAntes = false) {
    if (perguntarAntes && !(await confirmar(`Deseja emitir a carta de correção na NF de venda ${v.venda.numero} com as notas de envio?`))) return;
    const ct = await fetch(`/api/tributario?u=${user.id}&acao=cceTexto&vendaId=${v.venda.id}`).then((x) => x.json()).catch(() => ({}));
    if (!ct?.texto) return alerta("Ainda não há nota de envio emitida para esta venda.");
    const texto = await perguntar("Texto da carta de correção (confira ou altere e clique em OK para emitir):", ct.texto, { multilinha: true, titulo: "Carta de correção" });
    if (!texto || texto.trim().length < 15) return;
    setBusy(`cce|${v.venda.id}`);
    const r = await post({ acao: "cceEntregas", vendaId: v.venda.id, forcar: true, texto: texto.trim() });
    setBusy("");
    if (r.error) return alerta(r.error);
    if (r.pendente) return alerta("Ainda não há nota de entrega emitida para esta venda.");
    if (r.ok && r.evento?.id) { if (await confirmar("Carta de correção registrada na NF de venda.\n\nDeseja imprimir a carta de correção?")) window.open(`/api/tributario?u=${user.id}&acao=cceImprimir&id=${r.evento.id}`, "_blank"); }   // v1367
    else alerta(r.jaRegistrada ? "A carta de correção com todas as notas de entrega já está registrada." : `CC-e não registrada: ${r.evento?.xMotivo || ""}`);
    carregar();
  }
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-6" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full max-w-3xl flex flex-col overflow-hidden shadow-2xl" style={{ background: C.panel, maxHeight: "88vh" }}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <Truck size={18} style={{ color: C.accent }} />
          <div className="flex-1 font-bold" style={{ color: C.navy }}>Notas de entrega · pedido {numero}</div>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-5 overflow-auto text-sm space-y-3">
          <div className="text-xs" style={{ color: C.sub }}>Terceiros envolvidos: a NF de venda vai para o cliente e cada local recebe a sua nota de entrega (sem destaque de ICMS), referente à venda. Quando todas saem, o ERP registra a carta de correção na venda com os números das notas de entrega.</div>
          {!d && <Loader2 size={16} className="animate-spin" style={{ color: C.sub }} />}
          {d?.error && <div style={{ color: C.red }}>{d.error}</div>}
          {d && !d.error && !d.aplica && <div style={{ color: C.sub }}>Este pedido não tem entrega com terceiros por nota fiscal.</div>}
          {d?.aplica && !d.vendas.length && <div style={{ color: C.sub }}>Nenhuma NF de venda emitida pelo ERP para este pedido ainda. Emita a NF-e de venda primeiro.</div>}
          {d?.vendas?.map((v) => (
            <div key={v.venda.id} className="rounded-lg p-3" style={{ border: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-2 mb-2">
                <b style={{ color: C.navy }}>NF de venda {v.venda.numero}/{v.venda.serie}</b>
                <span className="text-xs" style={{ color: C.sub }}>{v.venda.ambiente === "PRODUCAO" ? "produção" : "homologação"} · {brl(v.venda.valor)}</span>
                <span className="ml-auto text-xs flex items-center gap-1" style={{ color: v.cce ? C.green : C.sub }}><FileCheck2 size={13} /> {v.cce ? `CC-e nº ${v.cce.nSeq} registrada` : "CC-e pendente"}</span>
                {v.cce?.id && <a href={`/api/tributario?u=${user.id}&acao=cceImprimir&id=${v.cce.id}`} target="_blank" rel="noreferrer" className="text-xs underline" style={{ color: C.navy }}>imprimir</a>}
                <button onClick={() => cce(v, false)} disabled={!!busy || !v.emitidas.length} className="text-xs px-2 py-0.5 rounded" style={{ border: `1px solid ${C.line}`, color: C.navy, opacity: v.emitidas.length ? 1 : 0.5 }}>{busy === `cce|${v.venda.id}` ? "…" : "Registrar CC-e"}</button>
              </div>
              {v.emitidas.map((x) => (
                <div key={x.id} className="flex items-center gap-2 text-xs py-1" style={{ borderTop: `1px solid ${C.line}` }}>
                  <span style={{ color: C.green }}>✓</span> Nota de entrega <b>{x.numero}/{x.serie}</b> · {x.destNome} · {brl(x.valor)}
                  <a href={`/api/tributario?u=${user.id}&acao=danfe&id=${x.id}`} target="_blank" rel="noreferrer" className="ml-auto underline" style={{ color: C.navy }}>DANFE</a>
                </div>))}
              {v.pendentes.map((pe) => (
                <div key={pe.local} className="flex items-center gap-2 text-xs py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>
                  <div className="flex-1">
                    <b>{pe.destinatario?.nome || pe.nome}</b> <span style={{ color: C.sub }}>· {DOC[pe.documento] || pe.documento} · {pe.destinatario?.doc ? `CNPJ/CPF ${pe.destinatario.doc}` : <span style={{ color: C.red }}>sem CNPJ/CPF</span>} · {pe.pecas} pç · {brl(pe.valor)}</span>
                    <div style={{ color: C.sub }}>{pe.itens.map((i) => `${i.codigo}${i.tam ? ` ${i.tam}` : ""}: ${i.qtd}`).join(" · ")}</div>
                  </div>
                  <button onClick={() => emitir(v, pe)} disabled={!!busy || v.venda.status !== "AUTORIZADA"} className="ce-bt px-3 py-1 rounded font-semibold" style={{ background: C.accent, color: "#fff", opacity: busy ? 0.6 : 1 }}>{busy === `${v.venda.id}|${pe.local}` ? "Emitindo…" : "Emitir nota de entrega"}</button>
                </div>))}
              {!v.pendentes.length && v.semLocal.length > 0 && <div className="text-xs py-1" style={{ color: C.red }}>Itens desta venda sem local de entrega na grade do pedido: {v.semLocal.map((i) => `${i.codigo}${i.tam ? ` ${i.tam}` : ""}: ${i.qtd}`).join(" · ")}</div>}
              {!v.pendentes.length && !v.semLocal.length && <div className="text-xs pt-1" style={{ color: C.green }}>Todas as entregas desta venda emitidas.</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
