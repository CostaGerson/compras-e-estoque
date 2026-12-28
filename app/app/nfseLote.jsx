"use client";
// v1242 — Emitir NFS-e (Emissor Nacional) dos pedidos de SERVIÇO: uma nota por pedido, em lote.
//   Tomador (mesmo para todos quando o cliente é o mesmo; CNPJ consultado na Receita), descrição e valor de cada pedido,
//   código de tributação nacional (padrão 14.05.01 — estamparia/silk) e ambiente. Mostra as já emitidas (DANFSe e XML).
import React, { useEffect, useState } from "react";
import { LinkXml, LinkPdf } from "./docLinks";   // v1259
import { Loader2, X, Search, FileText, CheckCircle2, AlertTriangle, Download } from "lucide-react";
import { alerta, confirmar } from "./dialogo";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150", greenSoft: "#E7F6EE", red: "#D92D20", redSoft: "#FDECEA", amber: "#B54708", amberSoft: "#FFF6DD" };
const inp = "w-full px-2 py-1.5 rounded-md outline-none text-sm";
const iS = { background: C.panel2, border: `1px solid ${C.line}`, color: C.text };
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dig = (s) => String(s || "").replace(/\D/g, "");
const fmtDoc = (d) => { const x = dig(d); return x.length === 14 ? x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : x; };
const num = (v) => { const s = String(v ?? "").trim(); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : 0; };
const semAc = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
const Campo = ({ t, children, cls = "" }) => <label className={`block min-w-0 ${cls}`}><div className="text-[11px] mb-0.5" style={{ color: C.sub }}>{t}</div>{children}</label>;

function Tomador({ t, set, user }) {
  const [busc, setBusc] = useState(false);
  const up = (k, v) => set({ ...t, [k]: v });
  const buscar = async () => {
    if (dig(t.doc).length !== 14) return alerta("Digite o CNPJ do tomador (14 dígitos).");
    setBusc(true);
    const r = await fetch(`/api/tributario?u=${user.id}&acao=nfseCnpj&cnpj=${dig(t.doc)}`).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setBusc(false);
    if (r.error) return alerta(r.error);
    set({ ...t, ...Object.fromEntries(Object.entries(r.tomador).filter(([, v]) => v)) });
  };
  return (
    <div className="grid grid-cols-6 gap-2">
      <Campo t="CNPJ / CPF" cls="col-span-2"><div className="flex gap-1"><input value={fmtDoc(t.doc)} onChange={(e) => up("doc", dig(e.target.value))} className={inp} style={iS} placeholder="00.000.000/0000-00" />
        <button type="button" onClick={buscar} disabled={busc} title="Buscar na Receita" className="px-2 rounded-md" style={{ border: `1px solid ${C.line}`, color: "#001E41" }}>{busc ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}</button></div></Campo>
      <Campo t="Razão social" cls="col-span-3"><input value={t.nome || ""} onChange={(e) => up("nome", e.target.value.toUpperCase())} className={inp} style={iS} /></Campo>
      <Campo t="Inscrição municipal (opcional)"><input value={t.im || ""} onChange={(e) => up("im", dig(e.target.value).slice(0, 15))} className={inp} style={iS} placeholder="—" /></Campo>
      <Campo t="CEP"><input value={t.cep || ""} onChange={(e) => up("cep", dig(e.target.value).slice(0, 8))} className={inp} style={iS} /></Campo>
      <Campo t="Logradouro" cls="col-span-3"><input value={t.logradouro || ""} onChange={(e) => up("logradouro", e.target.value.toUpperCase())} className={inp} style={iS} /></Campo>
      <Campo t="Número"><input value={t.numero || ""} onChange={(e) => up("numero", e.target.value.toUpperCase())} className={inp} style={iS} /></Campo>
      <Campo t="Complemento"><input value={t.complemento || ""} onChange={(e) => up("complemento", e.target.value.toUpperCase())} className={inp} style={iS} /></Campo>
      <Campo t="Bairro" cls="col-span-2"><input value={t.bairro || ""} onChange={(e) => up("bairro", e.target.value.toUpperCase())} className={inp} style={iS} /></Campo>
      <Campo t="Município" cls="col-span-2"><input value={t.municipio || ""} onChange={(e) => up("municipio", e.target.value.toUpperCase())} className={inp} style={iS} /></Campo>
      <Campo t="UF"><input value={t.uf || ""} onChange={(e) => up("uf", e.target.value.toUpperCase().slice(0, 2))} className={inp} style={iS} /></Campo>
      <Campo t="E-mail (NF)"><input value={t.email || ""} onChange={(e) => up("email", e.target.value)} className={inp} style={iS} /></Campo>
    </div>
  );
}

export default function NfseLoteModal({ numeros, user, onClose }) {
  const [d, setD] = useState(null), [peds, setPeds] = useState([]), [tomComum, setTomComum] = useState(null), [ambiente, setAmbiente] = useState("PRODUCAO"), [cTrib, setCTrib] = useState("130501003"), [forma, setForma] = useState("BOLETO_BRADESCO");
  const [rodando, setRodando] = useState(false), [res, setRes] = useState({});
  const carregar = async () => {
    const x = await fetch(`/api/tributario?u=${user.id}&acao=nfseRascunhos&numeros=${numeros.join(",")}`).then((r) => r.json()).catch((e) => ({ error: e.message }));
    if (x.error) { await alerta(x.error); return onClose(); }
    setD(x); setCTrib(x.config?.cTribNac || "130501003"); setAmbiente(x.config?.ambiente || "PRODUCAO"); { const f = (x.pedidos || []).map((p) => p.forma).find(Boolean); if (f) setForma(f); }
    const ps = (x.pedidos || []).filter((p) => !p.erro);
    setPeds(ps.map((p) => ({ ...p, valorTxt: String(p.valor.toFixed(2)).replace(".", ","), marcado: !p.jaAutorizada })));
    // mesmo cliente em todos: um tomador só
    const nomes = [...new Set(ps.map((p) => semAc(p.cliente)))];
    if (nomes.length === 1) setTomComum(ps.find((p) => dig(p.tomador?.doc).length >= 11)?.tomador || ps[0]?.tomador || { doc: "", nome: ps[0]?.cliente || "" });
  };
  useEffect(() => { carregar(); }, []);
  if (!d) return <Moldura onClose={onClose}><div className="p-8 flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Montando as NFS-e…</div></Moldura>;

  const setP = (i, patch) => setPeds((l) => l.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const alvo = peds.filter((p) => p.marcado);
  const total = alvo.reduce((s, p) => s + num(p.valorTxt), 0);
  const tomDe = (p) => tomComum || p.tomador;
  const emitir = async () => {
    for (const p of alvo) {
      const t = tomDe(p);
      if (![11, 14].includes(dig(t?.doc).length)) return alerta(`Pedido ${p.numero}: informe o CNPJ do tomador (use a lupa para buscar na Receita).`);
      if (!String(t?.nome || "").trim()) return alerta(`Pedido ${p.numero}: informe a razão social do tomador.`);
      if (!(num(p.valorTxt) > 0)) return alerta(`Pedido ${p.numero}: valor zerado.`);
    }
    if (!alvo.length) return alerta("Marque ao menos um pedido.");
    const msg = ambiente === "PRODUCAO"
      ? `Emitir ${alvo.length} NFS-e EM PRODUÇÃO (valem como nota fiscal) no total de ${brl(total)}?\n\nTomador: ${tomComum ? `${tomComum.nome} · ${fmtDoc(tomComum.doc)}` : "um por pedido"}\nServiço: ${cTrib}`
      : `Emitir ${alvo.length} NFS-e de TESTE (produção restrita, sem valor fiscal)?`;
    if (!(await confirmar(msg))) return;
    setRodando(true);
    for (const p of alvo) {
      setRes((r) => ({ ...r, [p.numero]: { enviando: true } }));
      const nota = { tomador: tomDe(p), descricao: p.descricao, valor: num(p.valorTxt), cTribNac: cTrib, ambiente, formaPagamento: forma };
      const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "emitirNfsePedido", numero: p.numero, nota }) })
        .then((x) => x.json()).catch((e) => ({ error: e.message }));
      setRes((x) => ({ ...x, [p.numero]: r }));
      if (r.ok) setP(peds.indexOf(p), { marcado: false });
    }
    setRodando(false);
  };
  const links = (n) => n?.chaveAcesso ? <span className="flex items-center">   {/* v1259 — padrão do Movimento fiscal */}
    <LinkXml href={`/api/tributario?u=${user.id}&acao=nfseXml&id=${n.id}`} /><LinkPdf href={`/api/tributario?u=${user.id}&acao=nfseDanfse&id=${n.id}`} titulo="DANFSe em PDF" /></span> : null;

  return (
    <Moldura onClose={rodando ? () => {} : onClose} largura={980}
      titulo={`Emitir NFS-e · ${peds.length} pedido(s) de serviço`}
      rodape={<>
        <span className="text-sm mr-auto" style={{ color: C.sub }}>{alvo.length} nota(s) · <b style={{ color: C.navy }}>{brl(total)}</b></span>
        <button onClick={onClose} disabled={rodando} className="px-4 py-2 rounded-lg text-sm font-semibold" style={{ border: `1px solid ${C.line}`, color: C.text }}>Fechar</button>
        <button onClick={emitir} disabled={rodando || !alvo.length} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: ambiente === "PRODUCAO" ? C.accent : C.navy, color: "#fff", opacity: rodando || !alvo.length ? 0.6 : 1 }}>
          {rodando ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Emitir {alvo.length} NFS-e{ambiente === "PRODUCAO" ? "" : " de teste"}</button>
      </>}>
      {(d.pedidos || []).filter((p) => p.erro).map((p) => <div key={p.numero} className="text-sm mb-2" style={{ color: C.red }}>{p.numero}: {p.erro}</div>)}
      <div className="grid grid-cols-4 gap-3 mb-4">
        <Campo t="Ambiente"><select value={ambiente} onChange={(e) => setAmbiente(e.target.value)} className={inp} style={iS}>
          <option value="PRODUCAO">Produção (nota fiscal válida)</option><option value="HOMOLOGACAO">Produção restrita (teste, sem valor fiscal)</option></select></Campo>
        <Campo t="Código do serviço (silk = 130501003)"><input value={cTrib} onChange={(e) => setCTrib(dig(e.target.value).slice(0, 9))} className={inp} style={iS} /></Campo>
        <Campo t="Forma de pagamento (do pedido)"><select value={forma} onChange={(e) => setForma(e.target.value)} className={inp} style={iS}>
          {[["BOLETO_BRADESCO", "Boleto Bradesco (emite o boleto)"], ["PIX", "PIX"], ["TRANSFERENCIA", "Transferência"], ["CARTAO_CREDITO", "Cartão de crédito"], ["CARTAO_DEBITO", "Cartão de débito"], ["DINHEIRO", "Dinheiro"], ["OUTRO", "Outro"]].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Campo>
        <div className="text-[11px] self-end pb-1" style={{ color: C.sub }}>9 dígitos: 6 do código nacional + 3 do código de BH. 13.05.01.003 = serigrafia (silk-screen) em peças do cliente. O ISS é calculado pela Sefin com a alíquota de Belo Horizonte.</div>
      </div>
      {tomComum && <div className="rounded-lg p-3 mb-4" style={{ border: `1px solid ${C.line}` }}>
        <div className="text-xs font-bold mb-2" style={{ color: C.navy }}>TOMADOR (o mesmo nas {peds.length} notas)</div>
        <Tomador t={tomComum} set={setTomComum} user={user} />
      </div>}
      <div className="space-y-3">
        {peds.map((p, i) => { const r = res[p.numero]; const emit = (p.emitidas || []).filter((x) => x.status === "AUTORIZADA"); return (
          <div key={p.numero} className="rounded-lg p-3" style={{ border: `1px solid ${r?.ok ? C.green : r?.error || r?.erro ? C.red : C.line}`, background: r?.ok ? C.greenSoft : C.panel }}>
            <div className="flex items-center gap-3 mb-2">
              <input type="checkbox" checked={!!p.marcado} disabled={rodando} onChange={(e) => setP(i, { marcado: e.target.checked })} style={{ accentColor: C.accent }} />
              <b style={{ color: C.navy }}>Pedido {p.numero}</b><span className="text-sm flex-1 truncate" style={{ color: C.sub }}>{p.cliente}{p.condicao ? ` · ${p.condicao}` : ""}</span>
              <span className="text-xs" style={{ color: C.sub }}>Valor (R$)</span>
              <input value={p.valorTxt} onChange={(e) => setP(i, { valorTxt: e.target.value })} className="w-28 px-2 py-1 rounded-md text-sm text-right outline-none" style={iS} />
            </div>
            {emit.length > 0 && <div className="text-xs mb-2 px-2 py-1 rounded flex items-center gap-2" style={{ background: C.amberSoft, color: C.amber }}><AlertTriangle size={12} /> Já tem NFS-e: {emit.map((x) => `nº ${x.numero || "—"} (${x.ambiente === "PRODUCAO" ? "produção" : "teste"})`).join(", ")} {links(emit[0])}</div>}
            {!tomComum && <div className="mb-2"><Tomador t={p.tomador} set={(t) => setP(i, { tomador: t })} user={user} /></div>}
            <textarea value={p.descricao} onChange={(e) => setP(i, { descricao: e.target.value })} rows={4} className="w-full px-2 py-1.5 rounded-md text-xs outline-none leading-5" style={iS} />
            {r?.enviando && <div className="text-xs mt-1 flex items-center gap-1" style={{ color: C.sub }}><Loader2 size={12} className="animate-spin" /> enviando à Sefin Nacional…</div>}
            {r?.ok && <div className="text-xs mt-1 flex items-center gap-3 flex-wrap" style={{ color: C.green }}><CheckCircle2 size={13} /> <b>NFS-e nº {r.nota?.numero || "—"} autorizada</b> {links(r.nota)}
              {r.faturamento?.erro && <span style={{ color: C.amber }}>{r.faturamento.erro}</span>}{r.faturamento?.ok && <span style={{ color: C.sub }}>· faturamento e conta a receber lançados</span>}{r.nota?.mensagem && <span style={{ color: C.amber }}>{r.nota.mensagem}</span>}</div>}
            {(r?.error || r?.erro) && <div className="text-xs mt-1 flex items-start gap-1" style={{ color: C.red }}><AlertTriangle size={13} className="shrink-0 mt-0.5" /> {r.error || r.erro}</div>}
          </div>); })}
      </div>
    </Moldura>
  );
}

function Moldura({ children, onClose, titulo, rodape, largura = 560 }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div className="rounded-xl w-full max-h-[94vh] flex flex-col" style={{ background: C.panel, maxWidth: largura }} onClick={(e) => e.stopPropagation()}>
        {titulo && <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}><b style={{ color: C.navy }}>{titulo}</b><button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button></div>}
        <div className="p-5 overflow-auto">{children}</div>
        {rodape && <div className="flex items-center gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}` }}>{rodape}</div>}
      </div>
    </div>
  );
}
