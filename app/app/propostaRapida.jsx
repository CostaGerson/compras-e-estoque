"use client";
// v1808 — Comercial › Proposta rápida: proposta sem FPP. Com os dados mínimos (cliente, itens, pagamento) sai o mesmo PDF da
//   proposta gerada pela FPP (propostaPdf.js); depois pode ir ao CRM. Não grava FPP nem calcula custo.
import React, { useState, useEffect, useRef } from "react";
import { Plus, Trash2, FileText, Send, ImagePlus, X } from "lucide-react";
import { alerta, confirmar } from "./dialogo";
import { gerarPropostaPdf } from "./propostaPdf";
import { ClienteCombo, PagamentoFpp, CONDS_PADRAO, fracoesPag, textoPagFpp, linhasPagProposta } from "./comercial";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150", red: "#D92D20" };
const brl = (n) => "R$ " + (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// "1.250,50" · "1.250" · "35,90" · "35.90" → centavos
export function centavos(t) {
  let s = String(t ?? "").replace(/[^\d.,]/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = parseFloat(s);
  return isFinite(n) ? Math.round(n * 100) : 0;
}
const inteiro = (t) => parseInt(String(t ?? "").replace(/\D/g, ""), 10) || 0;
const EXT_OK = /\.(png|jpe?g|webp|gif|svg|pdf)$/i;
const RASC = "ce_proposta_rapida";
let seq = 0;
const novoItem = () => ({ k: `i${Date.now()}_${++seq}`, nome: "", det: "", qtd: "", valor: "", arquivos: [] });
const vazio = () => ({ cliente: "", itens: [novoItem()], cond: "", pag: null, prazo: "", validade: "15", frete: "A combinar" });
// rascunho da aba (sem as imagens): sair da tela e voltar não perde o que foi digitado
function lerRascunho() {
  try {
    const r = JSON.parse(sessionStorage.getItem(RASC) || "null");
    if (r?.itens?.length) return { ...vazio(), ...r, itens: r.itens.map((it) => ({ ...novoItem(), ...it, k: novoItem().k, arquivos: [] })) };
  } catch {}
  return vazio();
}

const inp = { background: "#fff", border: `1px solid ${C.line}`, color: C.text };
const Campo = ({ t, children, className = "" }) => <label className={`block min-w-0 ${className}`}><span className="block text-xs mb-1" style={{ color: C.sub }}>{t}</span>{children}</label>;
const Bloco = ({ t, children }) => <div className="rounded-2xl p-4 mb-3" style={{ background: C.panel, border: `1px solid ${C.line}` }}>{t && <div className="text-sm font-bold mb-3" style={{ color: C.navy }}>{t}</div>}{children}</div>;

function Miniatura({ file, onDel }) {
  const [url, setUrl] = useState(null);
  const pdf = /\.pdf$/i.test(file.name);
  useEffect(() => { if (pdf) return; const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file, pdf]);
  return (
    <span className="relative inline-flex items-center justify-center rounded-md" title={file.name} style={{ width: 52, height: 52, border: `1px solid ${C.line}`, background: C.panel2 }}>
      {pdf ? <FileText size={20} style={{ color: C.sub }} /> : url && <img src={url} alt={file.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />}
      <button type="button" onClick={onDel} title="Tirar" className="absolute rounded-full flex items-center justify-center" style={{ top: -7, right: -7, width: 18, height: 18, background: C.navy, color: "#fff" }}><X size={11} /></button>
    </span>
  );
}

export default function PropostaRapida({ user }) {
  const [d, setD] = useState(lerRascunho);
  const [clientes, setClientes] = useState([]), [grupos, setGrupos] = useState([]);
  const [meta, setMeta] = useState(null), [dono, setDono] = useState("");
  const [gerando, setGerando] = useState(""), [enviando, setEnviando] = useState(false), [res, setRes] = useState(null);
  const ocupado = useRef(false);
  const up = (campos) => { setRes(null); setD((x) => ({ ...x, ...campos })); };
  const upItem = (k, campos) => { setRes(null); setD((x) => ({ ...x, itens: x.itens.map((it) => (it.k === k ? { ...it, ...campos } : it)) })); };

  useEffect(() => {
    fetch("/api/clientes").then((r) => r.json()).then((l) => setClientes(Array.isArray(l) ? l : [])).catch(() => {});
    fetch("/api/clientes/grupos").then((r) => r.json()).then((l) => setGrupos(Array.isArray(l) ? l : [])).catch(() => {});
    fetch("/api/crm/meta").then((r) => r.json()).then((m) => {
      setMeta(m);
      const eu = String(user?.nome || "").trim().split(/\s+/)[0].toLowerCase();
      const meu = eu && (m.users || []).find((u) => `${u.full_name || ""} ${u.login || ""}`.toLowerCase().split(/[\s.@_-]+/).includes(eu));
      if (meu) setDono(meu.id);   // quem gera é o dono; sem correspondência, escolhe na lista
    }).catch(() => setMeta({ error: true }));
  }, []);
  useEffect(() => { try { sessionStorage.setItem(RASC, JSON.stringify({ ...d, itens: d.itens.map(({ arquivos, ...it }) => it) })); } catch {} }, [d]);

  const itens = d.itens.map((it) => ({ ...it, q: inteiro(it.qtd), c: centavos(it.valor) }));
  const total = itens.reduce((s, it) => s + it.q * it.c, 0) / 100;
  const pecas = itens.reduce((s, it) => s + it.q, 0);
  const fr = d.pag ? fracoesPag(d.pag, total) : null;
  const prazoTxt = inteiro(d.prazo) ? `${inteiro(d.prazo)} DIAS APÓS APROVAÇÃO` : "";
  const validadeTxt = inteiro(d.validade) ? `${inteiro(d.validade)} DIAS` : "";

  const escolherCond = (k) => {
    if (k === "OUTRA") return up({ cond: k, pag: d.pag || { entrada: { valor: "50%" }, parcelas: [{ dias: "30", tipo: "CORRIDOS", base: "NF", valor: "%" }] } });
    const c = CONDS_PADRAO.find((x) => x[0] === k);
    up({ cond: k, pag: k === "ANTECIPADO" ? { entrada: { valor: "100%" }, parcelas: [] } : c ? c[2] : null });
  };
  const anexar = (it, lista) => {
    const fs = Array.from(lista || []), ruins = fs.filter((f) => !EXT_OK.test(f.name));
    if (ruins.length) alerta(`Use imagem (PNG, JPG, WEBP, SVG) ou PDF. Não entrou: ${ruins.map((f) => f.name).join(", ")}`);
    upItem(it.k, { arquivos: [...it.arquivos, ...fs.filter((f) => EXT_OK.test(f.name))] });
  };

  function falta() {
    const f = [];
    if (!d.cliente.trim()) f.push("cliente");
    itens.forEach((it, i) => {
      const x = [!it.nome.trim() && "produto", !it.q && "quantidade", !it.c && "valor unitário"].filter(Boolean);
      if (x.length) f.push(`item ${i + 1}: ${x.join(", ")}`);
    });
    if (!d.pag) f.push("condição de pagamento");
    else if (total > 0 && !fr.ok) f.push("as parcelas precisam somar 100% do total");
    return f;
  }
  function conferir() {
    const f = falta();
    if (f.length) alerta(`Falta preencher:\n\n${f.map((x) => `• ${x}`).join("\n")}`);
    return !f.length;
  }

  async function enviarCrm() {
    if (!conferir()) return;
    if (!dono) return alerta("Escolha o dono da proposta no CRM.");
    if (ocupado.current) return;
    ocupado.current = true; setEnviando(true); setRes(null);
    const cliente = d.cliente.trim();
    try {
      const r = await fetch("/api/crm/proposta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        clienteNome: cliente, ownerId: dono, stage: "proposta", title: `Proposta ${cliente} · ${new Date().toLocaleDateString("pt-BR")}`,
        paymentTerms: textoPagFpp(d.pag, total), deliveryTerms: prazoTxt || null, leadTimeDias: inteiro(d.prazo) || null, notes: "PROPOSTA RÁPIDA (SEM FPP)",
        items: itens.map((it) => ({ description: it.nome.trim(), details: it.det.trim(), qty: it.q, unit_price_cents: it.c })),
      }) });
      const j = await r.json().catch(() => ({}));
      setRes(r.ok ? { ok: true, url: j.url } : { erro: j.error || "Falha ao enviar ao CRM." });
    } catch { setRes({ erro: "Falha ao enviar ao CRM." }); }
    ocupado.current = false; setEnviando(false);
  }

  async function gerar() {
    if (!conferir()) return;
    setGerando("Gerando…");
    const texto = textoPagFpp(d.pag, total);
    try {
      await gerarPropostaPdf({
        cliente: d.cliente.trim(),
        itens: itens.map((it, i) => ({ n: i + 1, arquivos: it.arquivos, nome: it.nome.trim(), det: it.det.trim(), qtd: it.q, unit: it.c / 100, total: (it.q * it.c) / 100 })),
        pagamento: [{ texto, itens: itens.map((it) => it.nome.trim()).join(", "), linhas: linhasPagProposta(fr, total) }],
        prazo: prazoTxt, validade: validadeTxt, frete: d.frete,
      }, setGerando);
    } catch (e) { setGerando(""); return alerta(e.message || "Não foi possível gerar a proposta."); }
    setGerando("");
    if (dono && !meta?.error && !res?.ok && (await confirmar("Proposta gerada. Deseja enviar esta proposta também ao CRM?"))) enviarCrm();
  }

  async function limpar() { if (await confirmar("Limpar a proposta e começar outra?")) { setRes(null); setD(vazio()); } }

  return (
    <div style={{ maxWidth: 1100 }}>
      <Bloco>
        <ClienteCombo clientes={clientes} grupos={grupos} value={d.cliente} onType={(v) => up({ cliente: v })} onPick={(c) => up({ cliente: c.razaoSocial || c.nomeFantasia || "" })}
          onPickGrupo={(g) => up({ cliente: g.nome })} onCreated={(c) => { setClientes((l) => [...l, c]); up({ cliente: c.razaoSocial }); }} />
      </Bloco>

      <Bloco t="Itens">
        {itens.map((it, i) => (
          <div key={it.k} className="rounded-lg p-3 mb-2" style={{ background: C.panel2 }}>
            <div className="flex flex-wrap gap-2 items-end">
              <div style={{ flex: "3 1 220px" }}><Campo t={`Item ${i + 1} · produto`}><input value={it.nome} onChange={(e) => upItem(it.k, { nome: e.target.value.toLocaleUpperCase("pt-BR") })} placeholder="Ex.: CAMISA POLO PIQUET" className="w-full px-2 py-1.5 rounded text-sm" style={inp} /></Campo></div>
              <div style={{ flex: "1 1 80px" }}><Campo t="Qtde"><input value={it.qtd} onChange={(e) => upItem(it.k, { qtd: e.target.value.replace(/\D/g, "") })} inputMode="numeric" className="w-full px-2 py-1.5 rounded text-sm" style={inp} /></Campo></div>
              <div style={{ flex: "1 1 110px" }}><Campo t="Valor unitário (R$)"><input value={it.valor} onChange={(e) => upItem(it.k, { valor: e.target.value.replace(/[^\d.,]/g, "") })} inputMode="decimal" placeholder="0,00" className="w-full px-2 py-1.5 rounded text-sm" style={inp} /></Campo></div>
              <div className="text-sm font-bold whitespace-nowrap text-right" style={{ color: C.navy, flex: "1 1 110px", paddingBottom: 7 }}>{brl((it.q * it.c) / 100)}</div>
              {itens.length > 1 && <button type="button" title="Excluir item" onClick={() => up({ itens: d.itens.filter((x) => x.k !== it.k) })} style={{ color: C.red, paddingBottom: 9 }}><Trash2 size={15} /></button>}
            </div>
            <div className="mt-2"><Campo t="Descrição (opcional)"><input value={it.det} onChange={(e) => upItem(it.k, { det: e.target.value })} placeholder="Tecido · cor · personalização…" className="w-full px-2 py-1.5 rounded text-sm" style={inp} /></Campo></div>
            <div className="flex items-center gap-3 flex-wrap mt-3">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer" style={{ ...inp, color: C.navy }}>
                <ImagePlus size={14} /> Layout do item (opcional)
                <input type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.pdf" className="hidden" onChange={(e) => { anexar(it, e.target.files); e.target.value = ""; }} />
              </label>
              {it.arquivos.map((f, j) => <Miniatura key={`${f.name}${f.size}${j}`} file={f} onDel={() => upItem(it.k, { arquivos: it.arquivos.filter((_, x) => x !== j) })} />)}
            </div>
          </div>
        ))}
        <button type="button" onClick={() => up({ itens: [...d.itens, novoItem()] })} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ ...inp, color: C.navy }}><Plus size={14} /> Adicionar item</button>
      </Bloco>

      <Bloco t="Condições">
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
          <Campo t="Pagamento"><select value={d.cond} onChange={(e) => escolherCond(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={inp}>
            <option value="">Escolha…</option>
            <option value="ANTECIPADO">100% antecipado</option>
            {CONDS_PADRAO.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            <option value="OUTRA">Outra (montar parcelas)</option>
          </select></Campo>
          <Campo t="Prazo de entrega (dias)"><input value={d.prazo} onChange={(e) => up({ prazo: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="A definir" className="w-full px-2 py-1.5 rounded text-sm" style={inp} /></Campo>
          <Campo t="Validade (dias)"><input value={d.validade} onChange={(e) => up({ validade: e.target.value.replace(/\D/g, "") })} inputMode="numeric" placeholder="A definir" className="w-full px-2 py-1.5 rounded text-sm" style={inp} /></Campo>
          <Campo t="Frete"><input value={d.frete} onChange={(e) => up({ frete: e.target.value })} className="w-full px-2 py-1.5 rounded text-sm" style={inp} /></Campo>
          {!!meta?.users?.length && <Campo t="Dono (CRM)"><select value={dono} onChange={(e) => setDono(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={inp}>
            <option value="">Escolha…</option>{meta.users.map((u) => <option key={u.id} value={u.id}>{u.full_name || u.login}</option>)}
          </select></Campo>}
        </div>
        {d.cond === "OUTRA" && <div className="mt-4 overflow-x-auto"><PagamentoFpp pag={d.pag} onChange={(p) => up({ pag: p })} total={total} fr={fr} /></div>}
      </Bloco>

      <div className="rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div><div className="text-xs" style={{ color: C.sub }}>{pecas.toLocaleString("pt-BR")} peça(s) · {itens.length} item(ns)</div><div className="text-xl font-bold" style={{ color: C.navy }}>{brl(total)}</div></div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" onClick={limpar} className="px-3 py-2 rounded-lg text-sm" style={{ color: C.sub }}>Limpar</button>
          {!!meta?.users?.length && <button type="button" onClick={enviarCrm} disabled={enviando} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold" style={{ ...inp, opacity: enviando ? 0.6 : 1 }}><Send size={15} /> {enviando ? "Enviando…" : "Enviar ao CRM"}</button>}
          <button type="button" onClick={gerar} disabled={!!gerando} className="ce-bt ce-bt-p flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff", opacity: gerando ? 0.6 : 1 }}><FileText size={15} /> {gerando || "Gerar proposta (PDF)"}</button>
        </div>
        {res?.ok && <div className="w-full text-xs text-right" style={{ color: C.green }}>Proposta criada no CRM ✓ {res.url && <a href={res.url} target="_blank" rel="noreferrer" style={{ color: C.accent, textDecoration: "underline" }}>abrir a proposta</a>}</div>}
        {res?.erro && <div className="w-full text-xs text-right" style={{ color: C.red }}>{res.erro}</div>}
      </div>
    </div>
  );
}
