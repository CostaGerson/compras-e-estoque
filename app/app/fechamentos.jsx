"use client";
// v1319 — Operação › Fechamentos: fechamento mensal dos clientes com a chave "Fechamento" no cadastro (ex.: Flip, 25→24).
//   Analítico do período (produção DTF do sistema Nort + pedidos do ERP com condição Fechamento), NF por grupo
//   (NORT: NF-e de produto · MERIDIAN: NFS-e dos serviços / NF-e dos materiais), fechar (contas + e-mail) e card do WhatsApp.
import React, { useEffect, useRef, useState } from "react";
import { Loader2, X, RefreshCw, FileText, CheckCircle2, AlertTriangle, Copy, Download, MessageCircle, Lock, Unlock } from "lucide-react";
import { LinkXml, LinkPdf } from "./docLinks";
import { alerta, confirmar } from "./dialogo";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150", greenSoft: "#E7F6EE", red: "#D92D20", redSoft: "#FDECEA", amber: "#B54708", amberSoft: "#FFF6DD" };
const iS = { background: C.panel2, border: `1px solid ${C.line}`, color: C.text };
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}/${String(iso).slice(0, 4)}` : "—");
const met = (v) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
const num = (v) => { const s = String(v ?? "").trim(); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : 0; };
const dig = (s) => String(s || "").replace(/\D/g, "");
const Chip = ({ cor, children, titulo }) => <span title={titulo} className="inline-block text-[11px] leading-4 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ color: cor, background: C.panel2 }}>{children}</span>;
const corSt = (s) => (s === "FECHADO" ? C.green : s === "A FECHAR" ? C.accent : s === "EM ABERTO" ? C.navy : C.sub);

export default function Fechamentos({ user }) {
  const [painel, setPainel] = useState(null);
  const [sel, setSel] = useState(null);   // { clienteId, comp }
  const [d, setD] = useState(null);
  const [carr, setCarr] = useState(false);
  const [emitir, setEmitir] = useState(null);   // chave do grupo
  const [fechando, setFechando] = useState(false);
  const [email, setEmail] = useState(true);
  const carregarPainel = () => fetch("/api/fechamentos").then((r) => r.json()).then((x) => {
    setPainel(Array.isArray(x) ? x : []);
    if (!sel && Array.isArray(x) && x.length) { const c = x[0]; const p = c.periodos.find((y) => y.status === "A FECHAR") || c.periodos.find((y) => y.atual) || c.periodos[0]; if (p) setSel({ clienteId: c.id, comp: p.competencia }); }
  }).catch(() => setPainel([]));
  const carregar = () => { if (!sel) return; setCarr(true); fetch(`/api/fechamentos?cliente=${sel.clienteId}&comp=${sel.comp}`).then((r) => r.json()).then((x) => { setD(x); setCarr(false); }).catch((e) => { setD({ error: e.message }); setCarr(false); }); };
  useEffect(() => { carregarPainel(); }, []);
  useEffect(() => { setD(null); carregar(); }, [sel?.clienteId, sel?.comp]);
  const post = (b) => fetch("/api/fechamentos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...b, usuarioId: user.id }) }).then((r) => r.json()).catch((e) => ({ error: e.message }));

  const fechar = async () => {
    const semNf = d.grupos.filter((g) => !g.nota).map((g) => g.nome);
    if (!(await confirmar(`Fechar ${d.cliente.nome} · ${d.periodo.rotulo} (${brl(d.total)})?\n\n${semNf.length ? `Sem NF emitida: ${semNf.join(", ")} — as contas saem sem nota.\n` : ""}Lança as contas a receber (NORT: DTF/sublimação · MERIDIAN: demais), fatura os pedidos do ERP${email ? " e envia o e-mail com o analítico ao cliente" : ""}.${d.periodo.ate >= new Date().toISOString().slice(0, 10) ? "\n\nAtenção: o período ainda não terminou." : ""}`))) return;
    setFechando(true);
    const r = await post({ acao: "fechar", clienteId: d.cliente.id, comp: d.periodo.competencia, enviarEmail: email });
    setFechando(false);
    if (r.error) return alerta(r.error);
    if (r.email && !r.email.ok) await alerta(`Fechado. O e-mail não saiu: ${r.email.erro}`);
    carregar(); carregarPainel();
  };
  const reabrir = async () => {
    if (!(await confirmar("Reabrir o fechamento? As contas lançadas sem NF são canceladas e os pedidos sem NF voltam para o fechamento. Notas emitidas continuam valendo."))) return;
    const r = await post({ acao: "reabrir", clienteId: d.cliente.id, comp: d.periodo.competencia });
    if (r.error) return alerta(r.error);
    carregar(); carregarPainel();
  };

  if (!painel) return <div className="flex items-center gap-2 text-sm py-6" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Carregando fechamentos…</div>;
  if (!painel.length) return <div className="text-sm py-6" style={{ color: C.sub }}>Nenhum cliente com fechamento mensal. Ative em Clientes › editar › "Fechamento mensal".</div>;
  const fechado = d?.registro?.status === "FECHADO";
  return (
    <div className="space-y-4">
      {/* clientes e períodos */}
      <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        {painel.map((c) => (
          <div key={c.id} className="flex items-center gap-2 flex-wrap py-1.5" style={{ borderTop: c === painel[0] ? "none" : `1px solid ${C.line}` }}>
            <span className="font-bold w-48 truncate" style={{ color: C.navy }}>{c.nome}</span>
            <span className="text-xs w-56 truncate" style={{ color: C.sub }} title={c.condicao}>{c.condicao}</span>
            {c.periodos.map((p) => {
              const ativo = sel?.clienteId === c.id && sel?.comp === p.competencia;
              return <button key={p.competencia} onClick={() => setSel({ clienteId: c.id, comp: p.competencia })} className="px-2.5 py-1 rounded-lg text-xs text-left"
                style={{ border: `1px solid ${ativo ? C.accent : C.line}`, background: ativo ? "#FFF4EC" : C.panel }}>
                <div className="font-semibold" style={{ color: C.text }}>{p.rotulo}</div>
                <div style={{ color: corSt(p.status) }}>{p.status}{p.total != null ? ` · ${brl(p.total)}` : ""}</div>
              </button>;
            })}
          </div>
        ))}
      </div>

      {carr && !d && <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Lendo ERP e sistema Nort…</div>}
      {d?.error && <div className="text-sm" style={{ color: C.red }}>{d.error}</div>}
      {d && !d.error && (
        <div className="rounded-xl" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <div className="flex items-center gap-3 flex-wrap px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            <div className="flex-1 min-w-0">
              <div className="text-lg font-bold" style={{ color: C.navy }}>{d.cliente.nome} · {d.periodo.rotulo}</div>
              <div className="text-xs" style={{ color: C.sub }}>Período {br(d.periodo.de)} a {br(d.periodo.ate)} · envio ao cliente {br(d.periodo.envio)} · {d.condicao}</div>
            </div>
            {fechado ? <Chip cor={C.green} titulo={`Fechado por ${d.registro.fechadoPor || "—"}`}>Fechado em {br(String(d.registro.fechadoEm || "").slice(0, 10))}</Chip> : <Chip cor={C.navy}>Em aberto</Chip>}
            <button onClick={carregar} title="Atualizar" className="p-1.5 rounded" style={{ color: C.sub }}>{carr ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}</button>
          </div>
          {(d.avisos || []).map((a, i) => <div key={i} className="mx-4 mt-3 px-3 py-2 rounded text-xs flex items-center gap-2" style={{ background: C.amberSoft, color: C.amber }}><AlertTriangle size={13} /> {a}</div>)}
          {!d.grupos.length && <div className="px-4 py-6 text-sm" style={{ color: C.sub }}>Nada lançado neste período (pedidos com condição Fechamento ou produção no sistema Nort).</div>}
          {d.grupos.map((g) => <Grupo key={g.chave} g={g} user={user} fechado={fechado} onEmitir={() => setEmitir(g.chave)} />)}
          {d.grupos.length > 0 && (
            <div className="flex items-start gap-4 flex-wrap px-4 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>
              <div className="flex-1 min-w-0">
                <div className="text-base font-bold" style={{ color: C.navy }}>Total do fechamento: {brl(d.total)}</div>
                <div className="text-xs mt-0.5" style={{ color: C.sub }}>{(d.parcelas || []).map((q) => `${br(q.venc)} ${brl(q.valor)}`).join(" · ")} <span>(vencimentos pela data do fechamento)</span></div>
                {fechado && d.registro?.envio?.email && <div className="text-xs mt-1" style={{ color: d.registro.envio.email.ok ? C.green : C.red }}>{d.registro.envio.email.ok ? `E-mail enviado para ${(d.registro.envio.email.para || []).join(", ")}` : `E-mail não enviado: ${d.registro.envio.email.erro}`}</div>}
              </div>
              {!fechado ? <>
                <label className="flex items-center gap-1.5 text-xs" style={{ color: C.sub }}><input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} /> enviar e-mail ao cliente</label>
                <button disabled={fechando} onClick={fechar} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff", opacity: fechando ? 0.6 : 1 }}>{fechando ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />} Fechar</button>
              </> : <button onClick={reabrir} className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}><Unlock size={14} /> Reabrir</button>}
            </div>
          )}
          {fechado && <CardWhatsapp d={d} />}
        </div>
      )}
      {emitir && d && <EmitirModal d={d} chave={emitir} user={user} post={post} onClose={(mudou) => { setEmitir(null); if (mudou) { carregar(); carregarPainel(); } }} />}
    </div>
  );
}

function Grupo({ g, user, fechado, onEmitir }) {
  const th = "px-2 py-1.5 text-[11px] font-semibold text-left", td = "px-2 py-1.5 text-xs";
  const n = g.nota;
  const linkNf = n?.emissaoId ? (n.modelo === "NFSE"
    ? <><LinkXml href={`/api/tributario?u=${user.id}&acao=nfseXml&id=${n.emissaoId}`} /><LinkPdf href={`/api/tributario?u=${user.id}&acao=nfseDanfse&id=${n.emissaoId}`} titulo="DANFSe em PDF" /></>
    : <><LinkXml href={`/api/tributario?u=${user.id}&acao=nfeXml&id=${n.emissaoId}`} /><LinkPdf href={`/api/tributario?u=${user.id}&acao=danfePdf&id=${n.emissaoId}`} /></>) : null;
  return (
    <div className="px-4 py-3" style={{ borderTop: `1px solid ${C.line}` }}>
      <div className="flex items-center gap-2 flex-wrap mb-2">
        <span className="font-bold" style={{ color: C.navy }}>{g.nome}</span>
        <span className="text-xs" style={{ color: C.sub }}>{g.nota ? "" : g.modelo === "NFSE" ? "NFS-e consolidada" : "NF-e consolidada"}</span>
        <span className="ml-auto flex items-center gap-2">
          {n ? <><Chip cor={C.green}>{n.numero}</Chip>{linkNf}</>
            : !fechado && <button onClick={onEmitir} className="ce-bt flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold" style={{ background: C.panel, color: C.accent, border: `1px solid ${C.accent}` }}><FileText size={13} /> Emitir {g.modelo === "NFSE" ? "NFS-e" : "NF-e"} {g.empresa}</button>}
          <b className="text-sm">{brl(g.total)}</b>
        </span>
      </div>
      {g.dtf.length > 0 && (
        <div className="overflow-x-auto mb-2">
          <table className="w-full"><thead><tr style={{ background: C.panel2, color: C.sub }}>
            <th className={th}>Pedido DTF (sistema Nort)</th><th className={th}>Data</th><th className={th}>Status</th><th className={`${th} text-right`}>Metros</th><th className={`${th} text-right`}>R$/m</th><th className={`${th} text-right`}>Impressão</th><th className={`${th} text-right`}>Uber</th><th className={`${th} text-right`}>Total</th></tr></thead>
            <tbody>{g.dtf.map((x) => <tr key={x.numero} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className={td}>{x.numero}</td><td className={td}>{br(x.data)}</td><td className={td}>{x.status}</td>
              <td className={`${td} text-right`} style={{ color: x.metragem == null ? C.red : C.text }}>{met(x.metragem)}</td><td className={`${td} text-right`}>{x.preco ? brl(x.preco) : "—"}</td>
              <td className={`${td} text-right`}>{brl(x.valor)}</td><td className={`${td} text-right`}>{x.uber ? brl(x.uber) : "—"}</td><td className={`${td} text-right font-semibold`}>{brl(x.total)}</td></tr>)}
              <tr style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}><td className={`${td} font-semibold`} colSpan={3}>{g.dtf.length} pedido(s)</td><td className={`${td} text-right font-semibold`}>{met(g.metros)}</td><td /><td className={`${td} text-right font-semibold`}>{brl(g.valorDtf)}</td><td className={`${td} text-right font-semibold`}>{brl(g.uber)}</td><td className={`${td} text-right font-bold`}>{brl(g.valorDtf + g.uber)}</td></tr>
            </tbody></table>
        </div>
      )}
      {g.pedidos.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full"><thead><tr style={{ background: C.panel2, color: C.sub }}>
            <th className={th}>Pedido ERP</th><th className={th}>Emissão</th><th className={th}>Itens</th><th className={`${th} text-right`}>Total</th></tr></thead>
            <tbody>{g.pedidos.map((p) => <tr key={p.numero} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className={`${td} font-semibold`}><a href={`/?v=pedido&numero=${encodeURIComponent(p.numero)}`} target="_blank" rel="noopener" className="hover:underline" style={{ color: C.navy }}>{p.numero}</a>{p.identificador ? <span className="font-normal" style={{ color: C.sub }}> · {p.identificador}</span> : null}</td>
              <td className={td}>{br(p.emissao)}</td>
              <td className={td}>{p.itens.map((i) => `${i.descricao} × ${Number(i.qtd).toLocaleString("pt-BR")} (${brl(i.preco)})`).join(" · ")}</td>
              <td className={`${td} text-right font-semibold`}>{brl(p.total)}</td></tr>)}</tbody></table>
        </div>
      )}
    </div>
  );
}

function EmitirModal({ d, chave, user, post, onClose }) {
  const [r, setR] = useState(null);
  const [n, setN] = useState(null);
  const [env, setEnv] = useState(false);
  const [res, setRes] = useState(null);
  useEffect(() => { fetch(`/api/fechamentos?cliente=${d.cliente.id}&comp=${d.periodo.competencia}&rascunho=${encodeURIComponent(chave)}`).then((x) => x.json()).then((x) => { setR(x); if (!x.error) setN(x); }).catch((e) => setR({ error: e.message })); }, []);
  const g = d.grupos.find((x) => x.chave === chave);
  const totalNfe = n?.modelo === "NFE" ? Math.round(((n.itens || []).reduce((s, i) => s + Math.round(num(i.qtd) * num(i.valorUnit) * 100) / 100, 0) + num(n.vFrete)) * 100) / 100 : null;
  const emitirJa = async () => {
    if (!(await confirmar(`Emitir ${n.modelo === "NFSE" ? "NFS-e" : "NF-e"} ${n.empresa} em ${n.ambiente === "PRODUCAO" ? "PRODUÇÃO" : "HOMOLOGAÇÃO"} de ${brl(n.modelo === "NFSE" ? num(n.valor) : totalNfe)} para ${d.cliente.nome}?`))) return;
    setEnv(true);
    const x = await post({ acao: "emitir", clienteId: d.cliente.id, comp: d.periodo.competencia, grupo: chave, nota: n });
    setEnv(false);
    if (x.error) return alerta(x.error);
    setRes(x);
  };
  const up = (k, v) => setN((s) => ({ ...s, [k]: v }));
  const upI = (k, campo, v) => setN((s) => ({ ...s, itens: s.itens.map((i, j) => (j === k ? { ...i, [campo]: v } : i)) }));
  return (
    <div onClick={() => onClose(!!res)} style={{ position: "fixed", inset: 0, background: "rgba(3,10,22,0.55)", zIndex: 60 }} className="flex items-center justify-center p-4">
      <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl overflow-hidden" style={{ maxWidth: 860, maxHeight: "90vh", overflowY: "auto", background: C.panel }}>
        <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel2 }}>
          <div className="font-semibold">{g?.nota || res ? "Nota do fechamento" : `Emitir ${g?.modelo === "NFSE" ? "NFS-e" : "NF-e"} · ${g?.nome}`}<span className="font-normal text-sm" style={{ color: C.sub }}> · {d.cliente.nome} · {d.periodo.rotulo}</span></div>
          <button onClick={() => onClose(!!res)} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5 space-y-3 text-sm">
          {!r && <div className="flex items-center gap-2" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Montando a nota…</div>}
          {r?.error && <div style={{ color: C.red }}>{r.error}</div>}
          {res ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-semibold" style={{ color: res.ok ? C.green : C.red }}>{res.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />} {res.ok ? `${res.numero} autorizada${res.ambiente === "HOMOLOGACAO" ? " (homologação — não conta no fechamento)" : ""}` : `Não autorizada: ${res.motivo || res.status}`}</div>
              {res.fiscalErro && <div style={{ color: C.red }}>Movimento fiscal: {res.fiscalErro}</div>}
              {res.fiscal?.erro && <div style={{ color: C.red }}>Movimento fiscal: {res.fiscal.erro}</div>}
              {res.boletos?.erros?.length > 0 && <div style={{ color: C.red }}>Boletos: {res.boletos.erros.join(" · ")}</div>}
              {res.email && <div style={{ color: res.email.ok ? C.green : C.amber }}>{res.email.ok ? "NF enviada ao e-mail do cliente." : `E-mail da NF: ${res.email.erro || "não enviado"}`}</div>}
              {res.titulos?.length > 0 && <div style={{ color: C.sub }}>Contas no financeiro NORT: {res.titulos.map((t) => `${br(t.venc)} ${brl(t.valor)}`).join(" · ")}</div>}
              <button onClick={() => onClose(true)} className="ce-bt ce-bt-p px-4 py-2 rounded-lg font-semibold" style={{ background: C.accent, color: "#fff" }}>OK</button>
            </div>
          ) : n && (
            <>
              {(n.avisos || []).map((a, i) => <div key={i} className="px-3 py-2 rounded text-xs" style={{ background: C.amberSoft, color: C.amber }}>{a}</div>)}
              {n.modelo === "NFSE" ? (
                <>
                  <label className="block"><div className="text-[11px] mb-0.5" style={{ color: C.sub }}>Descrição do serviço</div>
                    <textarea value={n.descricao} onChange={(e) => up("descricao", e.target.value)} rows={8} className="w-full px-2 py-1.5 rounded outline-none text-xs font-mono" style={iS} /></label>
                  <div className="flex gap-3 flex-wrap">
                    <label><div className="text-[11px] mb-0.5" style={{ color: C.sub }}>Valor</div><input value={n.valor} onChange={(e) => up("valor", e.target.value)} className="px-2 py-1.5 rounded outline-none w-32" style={iS} /></label>
                    <label><div className="text-[11px] mb-0.5" style={{ color: C.sub }}>Cód. tributação nacional</div><input value={n.cTribNac} onChange={(e) => up("cTribNac", dig(e.target.value))} className="px-2 py-1.5 rounded outline-none w-32" style={iS} /></label>
                  </div>
                </>
              ) : (
                <>
                  <table className="w-full text-xs"><thead><tr style={{ background: C.panel2, color: C.sub }}><th className="px-2 py-1 text-left">Código</th><th className="px-2 py-1 text-left">Descrição</th><th className="px-2 py-1 text-left">NCM</th><th className="px-2 py-1">Un</th><th className="px-2 py-1 text-right">Qtd</th><th className="px-2 py-1 text-right">Unitário</th><th className="px-2 py-1 text-right">Total</th></tr></thead>
                    <tbody>{n.itens.map((i, k) => <tr key={k} style={{ borderTop: `1px solid ${C.line}` }}>
                      <td className="px-2 py-1">{i.codigo}</td>
                      <td className="px-2 py-1"><input value={i.descricao} onChange={(e) => upI(k, "descricao", e.target.value.toUpperCase())} className="w-full px-1 py-0.5 rounded outline-none" style={iS} /></td>
                      <td className="px-2 py-1"><input value={i.ncm} onChange={(e) => upI(k, "ncm", dig(e.target.value).slice(0, 8))} className="w-24 px-1 py-0.5 rounded outline-none" style={{ ...iS, borderColor: dig(i.ncm).length === 8 ? C.line : C.red }} /></td>
                      <td className="px-2 py-1 text-center">{i.unidade}</td>
                      <td className="px-2 py-1 text-right"><input value={i.qtd} onChange={(e) => upI(k, "qtd", e.target.value)} className="w-20 px-1 py-0.5 rounded outline-none text-right" style={iS} /></td>
                      <td className="px-2 py-1 text-right"><input value={i.valorUnit} onChange={(e) => upI(k, "valorUnit", e.target.value)} className="w-20 px-1 py-0.5 rounded outline-none text-right" style={iS} /></td>
                      <td className="px-2 py-1 text-right font-semibold">{brl(num(i.qtd) * num(i.valorUnit))}</td></tr>)}</tbody></table>
                  <div className="flex gap-3 flex-wrap items-end">
                    <label><div className="text-[11px] mb-0.5" style={{ color: C.sub }}>Frete (Uber)</div><input value={n.vFrete} onChange={(e) => up("vFrete", e.target.value)} className="px-2 py-1.5 rounded outline-none w-28" style={iS} /></label>
                    <label className="flex-1 min-w-[260px]"><div className="text-[11px] mb-0.5" style={{ color: C.sub }}>Informações complementares</div><input value={n.infCpl} onChange={(e) => up("infCpl", e.target.value)} className="w-full px-2 py-1.5 rounded outline-none" style={iS} /></label>
                    <div className="font-bold" style={{ color: C.navy }}>Total {brl(totalNfe)}</div>
                  </div>
                  {Math.abs(totalNfe - (g?.total || 0)) > 0.01 && <div className="text-xs" style={{ color: C.amber }}>O total da nota ({brl(totalNfe)}) difere do analítico do grupo ({brl(g?.total)}).</div>}
                </>
              )}
              <div className="text-xs" style={{ color: C.sub }}>Duplicatas pela condição do fechamento: {(n.dup || []).map((q) => `${br(q.venc)} ${brl(q.valor)}`).join(" · ")}{n.empresa === "NORT" ? " · contas vão para o financeiro NORT" : " · contas no contas a receber da Meridian"}</div>
              <div className="flex items-center gap-3 pt-2" style={{ borderTop: `1px solid ${C.line}` }}>
                <label className="flex items-center gap-2"><span style={{ color: C.sub }}>Ambiente</span>
                  <select value={n.ambiente} onChange={(e) => up("ambiente", e.target.value)} className="px-2 py-1.5 rounded outline-none" style={iS}><option value="PRODUCAO">Produção</option><option value="HOMOLOGACAO">Homologação (teste)</option></select></label>
                <button disabled={env} onClick={emitirJa} className="ce-bt ce-bt-p ml-auto flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold" style={{ background: C.accent, color: "#fff", opacity: env ? 0.6 : 1 }}>{env ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} Emitir</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// card do WhatsApp: imagem (canvas) com o analítico + texto pronto
function CardWhatsapp({ d }) {
  const ref = useRef(null);
  const texto = d.registro?.envio?.whatsapp || "";
  const linhas = [];
  for (const g of d.grupos) {
    linhas.push({ t: g.nome + (g.nota?.numero ? ` · ${g.nota.numero}` : ""), v: brl(g.total), b: true });
    if (g.dtf.length) linhas.push({ t: `DTF · ${g.dtf.length} pedido(s) · ${met(g.metros)} m`, v: brl(g.valorDtf) });
    if (g.uber > 0) linhas.push({ t: "Uber", v: brl(g.uber) });
    for (const p of g.pedidos) linhas.push({ t: `Pedido ${p.numero}${p.identificador ? ` · ${p.identificador}` : ""}`, v: brl(p.total) });
  }
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const W = 720, H = 190 + linhas.length * 34 + (d.parcelas || []).length * 26 + 40;
    cv.width = W * 2; cv.height = H * 2; cv.style.width = "480px"; cv.style.height = `${Math.round(H * 480 / W)}px`;
    const x = cv.getContext("2d"); x.scale(2, 2);
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
    x.fillStyle = C.navy; x.fillRect(0, 0, W, 96);
    x.fillStyle = C.accent; x.fillRect(0, 96, W, 6);
    x.fillStyle = "#fff"; x.font = "bold 26px Arial"; x.fillText(`FECHAMENTO · ${d.cliente.nome}`.slice(0, 44), 28, 44);
    x.font = "17px Arial"; x.fillStyle = "#C9D3E0"; x.fillText(`Período ${br(d.periodo.de)} a ${br(d.periodo.ate)}`, 28, 76);
    let y = 140;
    for (const l of linhas) {
      x.font = `${l.b ? "bold " : ""}18px Arial`; x.fillStyle = l.b ? C.navy : C.text;
      x.fillText(String(l.t).slice(0, 52), l.b ? 28 : 44, y);
      x.textAlign = "right"; x.fillText(l.v, W - 28, y); x.textAlign = "left";
      x.strokeStyle = C.line; x.beginPath(); x.moveTo(28, y + 12); x.lineTo(W - 28, y + 12); x.stroke();
      y += 34;
    }
    y += 10;
    x.fillStyle = C.accent; x.font = "bold 24px Arial"; x.fillText("TOTAL", 28, y); x.textAlign = "right"; x.fillText(brl(d.total), W - 28, y); x.textAlign = "left";
    y += 32; x.font = "16px Arial"; x.fillStyle = C.sub; x.fillText(`Pagamento: ${d.condicao.toLowerCase()}`.slice(0, 70), 28, y);
    for (const q of d.parcelas || []) { y += 26; x.fillText(`• ${br(q.venc)} — ${brl(q.valor)}`, 44, y); }
  }, [d]);
  const blob = () => new Promise((ok) => ref.current.toBlob(ok, "image/png"));
  const copiarImg = async () => { try { await navigator.clipboard.write([new ClipboardItem({ "image/png": await blob() })]); alerta("Imagem copiada: cole no WhatsApp."); } catch { alerta("O navegador não deixou copiar a imagem: use Baixar."); } };
  const baixar = async () => { const u = URL.createObjectURL(await blob()); const a = document.createElement("a"); a.href = u; a.download = `Fechamento ${d.periodo.competencia} - ${d.cliente.nome}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
  const tel = dig(String(d.cliente.telefones || "").split(/[;,/]/)[0]);
  const wa = `https://wa.me/${tel ? (tel.length <= 11 ? `55${tel}` : tel) : ""}?text=${encodeURIComponent(texto)}`;
  return (
    <div className="px-4 py-4 flex gap-5 flex-wrap items-start" style={{ borderTop: `1px solid ${C.line}` }}>
      <canvas ref={ref} className="rounded-lg" style={{ border: `1px solid ${C.line}` }} />
      <div className="flex-1 min-w-[260px] space-y-2">
        <div className="font-bold flex items-center gap-1.5" style={{ color: C.navy }}><MessageCircle size={16} style={{ color: C.green }} /> Envio pelo WhatsApp</div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={copiarImg} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.panel, color: C.navy, border: `1px solid ${C.navy}` }}><Copy size={13} /> Copiar imagem</button>
          <button onClick={baixar} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.panel, color: C.navy, border: `1px solid ${C.navy}` }}><Download size={13} /> Baixar imagem</button>
          <button onClick={async () => { try { await navigator.clipboard.writeText(texto); alerta("Texto copiado."); } catch { alerta("Não consegui copiar."); } }} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.panel, color: C.navy, border: `1px solid ${C.navy}` }}><Copy size={13} /> Copiar texto</button>
          <a href={wa} target="_blank" rel="noopener" className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.green, color: "#fff" }}><MessageCircle size={13} /> Abrir WhatsApp</a>
        </div>
        <pre className="text-xs p-3 rounded whitespace-pre-wrap" style={{ background: C.panel2, color: C.text, maxHeight: 320, overflowY: "auto" }}>{texto}</pre>
      </div>
    </div>
  );
}
