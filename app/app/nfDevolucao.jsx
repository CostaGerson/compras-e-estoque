"use client";
// v1631 — NF-e de devolução a partir de uma nota do Movimento fiscal (Meridian):
//   nota de ENTRADA → devolução de compra ao fornecedor (saída) · nota de SAÍDA → entrada de devolução de venda (cliente devolveu).
import React, { useEffect, useState } from "react";
import { Loader2, X, Trash2, Plus, FileText, AlertTriangle, Undo2 } from "lucide-react";
import { alerta, confirmar } from "./dialogo";
import { LinkXml, LinkPdf, LinkHtml } from "./docLinks";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150", red: "#D92D20", amber: "#B54708" };
const inp = "w-full px-2 py-1 rounded-md outline-none text-xs";
const iS = { background: C.panel2, border: `1px solid ${C.line}`, color: C.text };
const num = (v) => { if (v === "" || v == null) return 0; const s = String(v).trim(); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : 0; };
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const MODFRETE = [[9, "9 · Sem frete"], [0, "0 · Remetente (CIF)"], [1, "1 · Destinatário (FOB)"], [2, "2 · Terceiros"], [3, "3 · Próprio, por conta do remetente"], [4, "4 · Próprio, por conta do destinatário"]];
const ESPECIES = ["CAIXA", "FARDO", "ROLO", "SACO", "PACOTE", "VOLUME"];

export default function NfDevolucaoModal({ id, user, onClose }) {
  const [d, setD] = useState(null), [n, setN] = useState(null), [st, setSt] = useState(""), [res, setRes] = useState(null);
  const carregar = async () => {
    const x = await fetch(`/api/tributario?u=${user.id}&acao=devolucao&id=${id}`, { cache: "no-store" }).then((r) => r.json()).catch((e) => ({ error: e.message }));
    if (x.error) { await alerta(x.error); return onClose(); }
    setD(x); setN(x.nota);
  };
  useEffect(() => { carregar(); }, [id]);
  if (!d || !n) return <Moldura onClose={onClose}><div className="p-8 flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Lendo a nota de origem…</div></Moldura>;

  const compra = d.tipo === "DEVOLUCAO_COMPRA";
  const fora = String(n.dest?.uf || "MG").toUpperCase() !== "MG";
  const set = (k, v) => setN((o) => ({ ...o, [k]: v }));
  const setDest = (k, v) => setN((o) => ({ ...o, dest: { ...o.dest, [k]: v } }));
  const setIt = (i, k, v) => setN((o) => ({ ...o, itens: o.itens.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }));
  const trocaUso = (k) => { const u = d.usos.find((x) => x.k === k); setN((o) => ({ ...o, natOp: u.natOp, itens: o.itens.map((x) => ({ ...x, cfop: fora ? u.fora : u.dentro })) })); setD((o) => ({ ...o, uso: k })); };
  const linha = (it) => { const q = num(it.qtd), fr = it.qtdOrigem > 0 ? q / it.qtdOrigem : 1; return Math.round((q * num(it.valorUnit) - (it.descOrigem || 0) * fr + (it.freteOrigem || 0) * fr + (it.ipiOrigem || 0) * fr) * 100) / 100; };
  const total = n.itens.reduce((s, it) => s + linha(it), 0);
  const pecas = n.itens.reduce((s, it) => s + num(it.qtd), 0);
  const hom = n.ambiente !== "PRODUCAO";
  const I = (v, on, est = {}) => <input value={v ?? ""} onChange={(e) => on(e.target.value)} className={inp} style={{ ...iS, ...est }} />;

  const emitir = async () => {
    if (!pecas) return alerta("Informe a quantidade a devolver de ao menos um item.");
    const passa = n.itens.find((i) => num(i.qtd) > i.saldo + 0.0001);
    if (passa) return alerta(`${passa.descricao}: a quantidade passa do saldo (${passa.saldo}).`);
    if (!/Motivo:\s*\S{3,}/i.test(String(n.infCpl || ""))) return alerta("Escreva o motivo da devolução nas informações complementares, depois de \"Motivo:\".");
    if (!(await confirmar(`Emitir a NF-e de ${compra ? "DEVOLUÇÃO DE COMPRA (saída) para o fornecedor" : "ENTRADA de DEVOLUÇÃO DE VENDA do cliente"} ${n.dest.nome} em ${hom ? "HOMOLOGAÇÃO (sem valor fiscal)" : "PRODUÇÃO"}?\n\nReferente à NF ${d.origem.numero}. ${pecas} unidade(s), ${brl(total)}.`))) return;
    setSt("Montando, assinando e enviando à SEFAZ-MG…");
    const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "emitirDevolucao", id, nota: n }) })
      .then((x) => x.json()).catch((e) => ({ error: e.message }));
    setSt("");
    if (r.error) return alerta(r.error);
    setRes({ ...r.nota, registro: r.registro });
    if (r.nota?.status === "AUTORIZADA") { window.open(`/api/tributario?u=${user.id}&acao=danfe&id=${r.nota.id}`, "_blank"); carregar(); }
  };

  return (
    <Moldura onClose={onClose} titulo={`${compra ? "NF-e de devolução de compra" : "NF-e de entrada · devolução de venda"} · NF ${d.origem.numero} · ${d.origem.parceiro}`}>
      <div className="p-4 space-y-3 text-xs" style={{ color: C.text }}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2 py-1 rounded-lg font-semibold" style={{ background: compra ? "#FFF0E6" : "#E7F0FB", color: compra ? C.accent : C.navy }}>{compra ? "SAÍDA · devolução ao fornecedor" : "ENTRADA · cliente devolveu"}</span>
          <button type="button" title="Clique para trocar o ambiente desta nota" onClick={async () => { if (hom && !(await confirmar("Emitir esta nota em PRODUÇÃO (vale como nota fiscal)?"))) return; set("ambiente", hom ? "PRODUCAO" : "HOMOLOGACAO"); }}
            className="px-3 py-1 rounded-lg font-semibold" style={{ background: hom ? "#FEF0C7" : "#E7F6EE", color: hom ? C.amber : C.green }}>{hom ? "Homologação (teste)" : "Produção"}</button>
          <span className="ml-auto" style={{ color: C.sub }}>Origem: NF {d.origem.numero}{d.origem.serie ? `/${d.origem.serie}` : ""} de {String(d.origem.emissao).split("-").reverse().join("/")} · {brl(d.origem.valor)} · {d.origem.natOp}</span>
        </div>
        {d.controle && <div className="rounded-lg px-3 py-2 flex flex-wrap gap-x-5 gap-y-1" style={{ background: C.panel2 }}>   {/* v1645 — controle do saldo devolvível */}
          <span>Nota de origem <b>{brl(d.controle.valorOrigem)}</b></span>
          <span>Já devolvido <b style={{ color: d.controle.jaDevolvidoValor ? C.amber : C.text }}>{brl(d.controle.jaDevolvidoValor)}</b>{d.controle.fontes?.length ? ` (${d.controle.fontes.length} nota${d.controle.fontes.length > 1 ? "s" : ""})` : ""}</span>
          <span>Saldo devolvível <b style={{ color: C.green }}>{brl(d.controle.saldoValor)}</b></span>
          <span style={{ color: !d.controle.sefaz || d.controle.sefaz.pulada ? C.sub : d.controle.sefaz.ok ? C.green : C.red }}>SEFAZ: {!d.controle.sefaz || d.controle.sefaz.pulada ? "não consultada (homologação)" : d.controle.sefaz.ok ? "origem conferida agora" : "sem resposta — a emissão consulta de novo"}</span>
          {total > d.controle.saldoValor + 0.01 && <span className="font-semibold" style={{ color: C.red }}>Esta devolução ({brl(total)}) passa do saldo devolvível.</span>}
        </div>}
        {d.avisos?.length > 0 && <div className="rounded-lg px-3 py-2 space-y-0.5" style={{ background: "#FEF0C7", color: C.amber }}>{d.avisos.map((a, i) => <div key={i} className="flex gap-1"><AlertTriangle size={13} /> {a}</div>)}</div>}

        <Sec t={compra ? "Destinatário (fornecedor da nota de origem)" : "Remetente da mercadoria (cliente da nota de origem)"}>
          <div className="grid grid-cols-6 gap-2">
            <div className="col-span-3"><Campo rot="Razão social">{I(n.dest.nome, (v) => setDest("nome", v))}</Campo></div>
            <Campo rot="CNPJ / CPF">{I(n.dest.cnpj || n.dest.cpf, () => {}, { opacity: 0.7 })}</Campo>
            <Campo rot="IE">{I(n.dest.ie, (v) => setDest("ie", v))}</Campo>
            <Campo rot="E-mail">{I(n.dest.email, (v) => setDest("email", v))}</Campo>
            <div className="col-span-2"><Campo rot="Endereço">{I(n.dest.logradouro, (v) => setDest("logradouro", v))}</Campo></div>
            <Campo rot="Número">{I(n.dest.numero, (v) => setDest("numero", v))}</Campo>
            <Campo rot="Complemento">{I(n.dest.complemento, (v) => setDest("complemento", v))}</Campo>
            <Campo rot="Bairro">{I(n.dest.bairro, (v) => setDest("bairro", v))}</Campo>
            <Campo rot="CEP">{I(n.dest.cep, (v) => setDest("cep", v))}</Campo>
            <div className="col-span-2"><Campo rot="Município">{I(n.dest.municipio, (v) => setDest("municipio", v))}</Campo></div>
            <Campo rot="UF">{I(n.dest.uf, (v) => setDest("uf", v.toUpperCase().slice(0, 2)))}</Campo>
          </div>
        </Sec>

        {compra && <Sec t="Uso do material comprado (define o CFOP)">
          <div className="flex flex-wrap gap-1.5">{d.usos.map((u) => <button key={u.k} onClick={() => trocaUso(u.k)} className="px-3 py-1 rounded-lg font-semibold"
            style={d.uso === u.k ? { background: "#E9EDF3", color: "#001E41" } : { background: C.panel2, color: C.text }}>{u.nome} · {fora ? u.fora : u.dentro}</button>)}</div>
        </Sec>}

        <Sec t={`Itens a devolver · ${pecas} un. · ${brl(total)}`}>
          <div className="flex flex-wrap items-center gap-3 mb-2" style={{ color: C.sub }}>
            <span>Devolução parcial: informe quanto de cada item volta. Preço, ICMS e IPI seguem a nota de origem, na proporção.</span>
            <span className="ml-auto flex gap-3"><button onClick={() => set("itens", n.itens.map((x) => ({ ...x, qtd: x.saldo })))} className="underline" style={{ color: C.navy }}>tudo</button>
              <button onClick={() => set("itens", n.itens.map((x) => ({ ...x, qtd: 0 })))} className="underline" style={{ color: C.navy }}>zerar</button></span>
          </div>
          <table className="w-full">
            <thead><tr style={{ color: C.sub }} className="text-[10px] uppercase"><th className="text-left">Item</th><th className="text-left">Descrição</th><th>NCM</th><th title="CFOP da nota de origem → CFOP da devolução">CFOP</th><th>ICMS</th><th title="na nota / saldo a devolver">Nota / saldo</th><th>Devolver</th><th>Unit.</th><th className="text-right">Total</th></tr></thead>
            <tbody>{n.itens.map((it, i) => {
              const passa = num(it.qtd) > it.saldo + 0.0001;
              return (
                <tr key={i} style={{ opacity: !num(it.qtd) ? 0.5 : 1 }}>
                  <td style={{ width: 70, color: C.sub }}>{it.nItem} · {it.codigo}</td>
                  <td style={{ minWidth: 240 }}>{it.descricao}</td>
                  <td style={{ width: 80 }}>{I(it.ncm, (v) => setIt(i, "ncm", v))}</td>
                  <td style={{ width: 96 }} className="whitespace-nowrap"><span style={{ color: C.sub }}>{it.cfopOrigem} → </span><input value={it.cfop} onChange={(e) => setIt(i, "cfop", e.target.value.replace(/\D/g, "").slice(0, 4))} className={inp} style={{ ...iS, width: 52, display: "inline-block" }} /></td>
                  <td className="text-center" style={{ width: 50, color: C.sub }}>{it.pICMS ? `${String(it.pICMS).replace(".", ",")}%` : "—"}</td>
                  <td className="text-center whitespace-nowrap" style={{ width: 80, color: C.sub }}>{String(it.qtdOrigem).replace(".", ",")} / {String(it.saldo).replace(".", ",")} {String(it.unidade).toLowerCase()}</td>
                  <td style={{ width: 70 }}>{I(it.qtd, (v) => setIt(i, "qtd", v), passa ? { borderColor: C.red, color: C.red } : { fontWeight: 700 })}</td>
                  <td className="text-right whitespace-nowrap" style={{ width: 80 }}>{brl(it.valorUnit)}</td>
                  <td className="text-right whitespace-nowrap px-1" style={{ width: 90 }}>{brl(linha(it))}</td>
                </tr>);
            })}</tbody>
          </table>
        </Sec>

        <Sec t="Transporte e observações">
          <div className="grid grid-cols-3 gap-2">
            <Campo rot="Frete"><select value={n.modFrete} onChange={(e) => set("modFrete", Number(e.target.value))} className={inp} style={iS}>{MODFRETE.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></Campo>
            <div className="col-span-2"><Campo rot="Natureza da operação">{I(n.natOp, (v) => set("natOp", v))}</Campo></div>
            <div className="col-span-3">
              <div className="text-[10px] uppercase" style={{ color: C.sub }}>Volumes</div>
              {(n.volumes || []).map((v, i, arr) => {
                const up = (k, x) => set("volumes", arr.map((y, j) => (j === i ? { ...y, [k]: x } : y)));
                return <div key={i} className="flex gap-1 mt-1 items-center">
                  <div style={{ width: 60 }}>{I(v.qVol, (x) => up("qVol", x))}</div>
                  <select value={v.esp || "CAIXA"} onChange={(e) => up("esp", e.target.value)} className={inp} style={{ ...iS, width: 110 }}>{ESPECIES.map((e) => <option key={e}>{e}</option>)}</select>
                  <div style={{ width: 90 }}>{I(v.pesoB, (x) => up("pesoB", x))}</div><span className="text-[10px]" style={{ color: C.sub }}>kg</span>
                  <button onClick={() => set("volumes", arr.filter((_, j) => j !== i))}><Trash2 size={13} style={{ color: C.sub }} /></button>
                </div>;
              })}
              <button onClick={() => set("volumes", [...(n.volumes || []), { qVol: 1, esp: "CAIXA", pesoB: "" }])} className="flex items-center gap-1 mt-1 font-semibold" style={{ color: "#001E41" }}><Plus size={13} /> volume</button>
            </div>
            <div className="col-span-3"><Campo rot="Informações complementares (escreva o motivo)"><textarea value={n.infCpl || ""} onChange={(e) => set("infCpl", e.target.value)} rows={3} className={inp} style={iS} /></Campo></div>
          </div>
        </Sec>

        {res && (
          <div className="rounded-lg px-3 py-2 text-sm" style={{ background: res.status === "AUTORIZADA" ? "#E7F6EE" : "#FDECEA", color: res.status === "AUTORIZADA" ? C.green : C.red }}>
            {res.status === "AUTORIZADA" ? <>✓ NF-e <b>{res.numero}</b> série {res.serie} autorizada · protocolo {res.protocolo}
              {res.ambiente === "PRODUCAO" ? (res.registro?.erro ? <div style={{ color: C.red }}>{res.registro.erro}</div> : <div>Registrada no Movimento fiscal (sem contas).{compra ? "" : " Se o cliente já pagou ou tem conta em aberto, ajuste a conta a receber da venda."}</div>)
                : <div style={{ color: C.sub }}>Homologação: não entra no Movimento fiscal.</div>}</> : <>NF-e não autorizada: <b>{res.cStat} · {res.xMotivo}</b></>}
          </div>
        )}
        {d.emitidas?.length > 0 && (
          <Sec t="Devoluções já emitidas desta nota">
            {d.emitidas.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-3 py-0.5">
                <b>nº {x.numero}/{x.serie}</b><span>{x.ambiente === "PRODUCAO" ? "produção" : "homologação"}</span><span>{brl(x.valor)}</span>
                <b style={{ color: x.status === "AUTORIZADA" ? C.green : C.red }}>{x.status}</b>{x.status !== "AUTORIZADA" && <span style={{ color: C.sub }}>{x.cStat} · {x.xMotivo}</span>}
                <span className="ml-auto flex items-center"><LinkHtml href={`/api/tributario?u=${user.id}&acao=danfe&id=${x.id}`} /><LinkXml href={`/api/tributario?u=${user.id}&acao=nfeXml&id=${x.id}`} /><LinkPdf href={`/api/tributario?u=${user.id}&acao=danfePdf&id=${x.id}`} /></span>
              </div>))}
          </Sec>
        )}
        <div className="flex items-center gap-2 pt-1">
          {st && <span className="flex items-center gap-1" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> {st}</span>}
          <button onClick={onClose} className="ml-auto px-4 py-2 rounded-lg text-sm" style={{ background: C.panel2 }}>Fechar</button>
          <button onClick={emitir} disabled={!!st} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-1" style={{ background: C.accent }}><FileText size={15} /> Emitir NF-e de devolução</button>
        </div>
      </div>
    </Moldura>
  );
}

function Campo({ rot, children }) { return <label className="text-[10px] uppercase block min-w-0" style={{ color: C.sub }}><div className="h-5 flex items-end whitespace-nowrap overflow-hidden text-ellipsis">{rot}</div><div className="mt-0.5 normal-case">{children}</div></label>; }
function Sec({ t, children }) { return <div className="rounded-lg p-3" style={{ border: `1px solid ${C.line}` }}><div className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: C.navy }}>{t}</div>{children}</div>; }
function Moldura({ titulo, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4" style={{ background: "rgba(0,0,0,.45)" }}>
      <div className="w-full max-w-5xl rounded-xl my-6" style={{ background: C.panel }}>
        <div className="flex items-center px-4 py-3 gap-2" style={{ borderBottom: `1px solid ${C.line}` }}>
          <Undo2 size={16} style={{ color: C.accent }} /><b className="text-sm" style={{ color: C.navy }}>{titulo || "NF-e de devolução"}</b>
          <button onClick={onClose} className="ml-auto"><X size={18} style={{ color: C.sub }} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
