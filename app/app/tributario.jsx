"use client";
// v628 — Dados › Tributário: emitente, naturezas de operação e classificação fiscal dos produtos (base para emitir NF-e pelo Bling)
import React, { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Loader2, X, Star } from "lucide-react";
import { alerta, confirmar, perguntar } from "./dialogo";
import { LinkXml, LinkPdf, LinkHtml } from "./docLinks";   // v1259
import NfePedidoModal from "./nfePedido";   // v1630 — NF da Meridian para o cliente do portal (Loja Way)

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6", navy: "#001E41", green: "#12A150", red: "#D92D20" };
const CRT = [["1", "1 · Simples Nacional"], ["2", "2 · Simples Nacional — excesso de sublimite"], ["3", "3 · Regime normal (Lucro Presumido/Real)"], ["4", "4 · MEI"]];
const FINALIDADE = [[1, "1 · Normal"], [2, "2 · Complementar"], [3, "3 · Ajuste"], [4, "4 · Devolução"]];
const PRESENCA = [[0, "0 · Não se aplica"], [1, "1 · Presencial"], [2, "2 · Internet"], [3, "3 · Teleatendimento"], [9, "9 · Outros"]];
const ORIGEM = [[0, "0 · Nacional"], [1, "1 · Estrangeira — importação direta"], [2, "2 · Estrangeira — mercado interno"], [3, "3 · Nacional, importação > 40%"], [4, "4 · Nacional, processos básicos"],
  [5, "5 · Nacional, importação ≤ 40%"], [6, "6 · Estrangeira direta, sem similar"], [7, "7 · Estrangeira interna, sem similar"], [8, "8 · Nacional, importação > 70%"]];
const inp = "w-full px-2 py-1.5 rounded-lg outline-none text-sm";
const iS = { background: C.panel2, border: `1px solid ${C.line}`, color: C.text };
const fmt = (v) => (v == null ? "" : String(v).replace(".", ","));
const Campo = ({ rot, dica, children, cls = "" }) => <label className={`block text-xs ${cls}`} style={{ color: C.sub }}><span className="block mb-1">{rot}{dica && <span className="ml-1" style={{ color: "#98A2B3" }}>· {dica}</span>}</span>{children}</label>;
const Sec = ({ t, children }) => <div className="mb-4"><div className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: C.navy }}>{t}</div><div className="grid grid-cols-4 gap-3">{children}</div></div>;

export default function Tributario({ user, tiposPeca = [] }) {
  const [aba, setAba] = useState("naturezas"), [d, setD] = useState(null), [erro, setErro] = useState(""), [nat, setNat] = useState(null);
  const carregar = () => fetch(`/api/tributario?u=${user.id}`).then((r) => r.json()).then((x) => { if (x.error) throw new Error(x.error); setD(x); }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);
  const post = async (acao, dados, extra = {}) => {
    const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao, dados, ...extra }) });
    const x = await r.json().catch(() => ({})); if (!r.ok || x.error) { alerta(x.error || "Erro ao salvar."); return false; } carregar(); return true;
  };
  if (erro) return <div className="text-sm" style={{ color: C.red }}>{erro}</div>;
  if (!d) return <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Carregando…</div>;
  return (
    <div className={aba === "produtos" || aba === "icms" ? "w-full" : "max-w-6xl"}>   {/* v679 — tabelas largas ocupam a página toda */}
      <p className="text-sm mb-4" style={{ color: C.sub }}>Dados fiscais que o sistema manda ao <b>Bling</b> para emitir a NF-e do pedido: o emitente, a <b>natureza de operação</b> (CFOP e tributação, escolhida pelo documento de entrega do pedido) e a <b>classificação fiscal</b> de cada tipo de peça (NCM, origem, unidade). Confira os impostos com a contabilidade.</p>
      <div className="flex gap-1 mb-4">
        {[["naturezas", "Naturezas de operação"], ["produtos", "Produtos (NCM)"], ["icms", "ICMS interestadual"], ["empresa", "Emitente"], ["transp", "Transportadoras"]].map(([k, t]) => <button key={k} onClick={() => setAba(k)} className="px-3 py-1.5 rounded-md text-sm"
          style={{ background: aba === k ? "#E9EDF3" : C.panel, color: aba === k ? "#001E41" : C.sub, border: `1px solid ${aba === k ? "#C5CDD8" : C.line}` }}>{t}</button>)}
      </div>
      {aba === "empresa" && <Empresa d={d} post={post} user={user} />}
      {aba === "produtos" && <Produtos d={d} post={post} tiposPeca={tiposPeca} />}
      {aba === "icms" && <IcmsInter d={d} />}
      {aba === "transp" && <Transportadoras user={user} />}
      {aba === "naturezas" && <>
        <div className="flex justify-end mb-2"><button onClick={() => setNat({ tipo: "SAIDA", finalidade: 1, presenca: 9 })} className="ce-bt ce-bt-p px-3 py-1.5 rounded-md text-sm font-semibold text-white flex items-center gap-1" style={{ background: C.accent }}><Plus size={14} /> Nova natureza</button></div>
        <div className="rounded-lg overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-left" style={{ background: C.panel2, color: C.sub }}><th className="px-3 py-2">Natureza de operação</th><th className="px-3 py-2">Uso no pedido</th><th className="px-3 py-2">CFOP (UF / fora)</th>
              <th className="px-3 py-2">ICMS</th><th className="px-3 py-2">PIS / COFINS</th><th className="px-3 py-2">Bling</th><th /></tr></thead>
            <tbody>{d.naturezas.map((n) => <tr key={n.id} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="px-3 py-2 font-semibold" style={{ color: C.navy }}>{n.padrao && <Star size={12} className="inline mr-1" style={{ color: C.accent }} fill={C.accent} />}{n.nome}<div className="text-[11px] font-normal" style={{ color: C.sub }}>{n.tipo === "ENTRADA" ? "entrada" : "saída"} · finalidade {n.finalidade}</div></td>
              <td className="px-3 py-2 text-xs">{d.usos[n.uso] || "—"}</td>
              <td className="px-3 py-2 text-xs">{n.cfopEstado || "—"} / {n.cfopForaEstado || "—"}</td>
              <td className="px-3 py-2 text-xs">{n.icmsCst ? `${n.icmsCst}${n.icmsAliquota != null ? ` · ${fmt(n.icmsAliquota)}%` : ""}` : <span style={{ color: C.red }}>a preencher</span>}</td>
              <td className="px-3 py-2 text-xs">{n.pisCst || "—"} / {n.cofinsCst || "—"}</td>
              <td className="px-3 py-2 text-xs">{n.blingId ? <span style={{ color: C.green }}>id {n.blingId}</span> : <span style={{ color: C.sub }}>sem id</span>}</td>
              <td className="px-3 py-2 text-right whitespace-nowrap"><button onClick={() => setNat(n)} className="p-1" style={{ color: C.sub }} title="Editar"><Pencil size={14} /></button>
                <button onClick={async () => { if (await confirmar(`Excluir a natureza "${n.nome}"?`)) post("excluirNatureza", null, { id: n.id }); }} className="p-1" style={{ color: C.red }} title="Excluir"><Trash2 size={14} /></button></td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
      {nat && <NaturezaForm n={nat} usos={d.usos} crt={d.empresa.crt} onClose={() => setNat(null)} onSalvar={async (x) => { if (await post("natureza", x)) setNat(null); }} />}
    </div>
  );
}

function NaturezaForm({ n, usos, crt, onClose, onSalvar }) {
  const [f, setF] = useState({ ...n, ...Object.fromEntries(["icmsAliquota", "icmsReducao", "icmsStAliquota", "ipiAliquota", "pisAliquota", "cofinsAliquota", "issAliquota"].map((k) => [k, fmt(n[k])])) });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const I = (k, props = {}) => <input value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} className={inp} style={iS} {...props} />;
  const simples = crt === "1" || crt === "2" || crt === "4";
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }}>
      <div className="w-full rounded-xl overflow-hidden flex flex-col" style={{ maxWidth: 900, maxHeight: "92vh", background: C.panel }}>
        <div className="flex items-center px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}><b className="flex-1" style={{ color: C.navy }}>{n.id ? "Editar natureza de operação" : "Nova natureza de operação"}</b><button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button></div>
        <div className="flex-1 overflow-y-auto p-5">
          <Sec t="Identificação">
            <Campo rot="Natureza de operação" cls="col-span-2">{I("nome", { placeholder: "VENDA DE PRODUÇÃO DO ESTABELECIMENTO" })}</Campo>
            <Campo rot="Tipo"><select value={f.tipo} onChange={(e) => set("tipo", e.target.value)} className={inp} style={iS}><option value="SAIDA">Saída</option><option value="ENTRADA">Entrada</option></select></Campo>
            <Campo rot="Finalidade"><select value={f.finalidade} onChange={(e) => set("finalidade", Number(e.target.value))} className={inp} style={iS}>{FINALIDADE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
            <Campo rot="Uso no pedido" dica="escolhe a natureza no faturamento" cls="col-span-2"><select value={f.uso || ""} onChange={(e) => set("uso", e.target.value)} className={inp} style={iS}><option value="">—</option>{Object.entries(usos).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
            <Campo rot="Padrão do uso"><label className="flex items-center gap-2 py-1.5 text-sm" style={{ color: C.text }}><input type="checkbox" checked={!!f.padrao} onChange={(e) => set("padrao", e.target.checked)} /> usar esta como padrão</label></Campo>
            <Campo rot="ID no Bling" dica="natureza cadastrada no Bling">{I("blingId", { placeholder: "ex.: 15102345" })}</Campo>
            <Campo rot="CFOP dentro do estado">{I("cfopEstado", { placeholder: "5101", maxLength: 4 })}</Campo>
            <Campo rot="CFOP fora do estado">{I("cfopForaEstado", { placeholder: "6101", maxLength: 4 })}</Campo>
            <Campo rot="Consumidor final"><label className="flex items-center gap-2 py-1.5 text-sm" style={{ color: C.text }}><input type="checkbox" checked={!!f.consumidorFinal} onChange={(e) => set("consumidorFinal", e.target.checked)} /> operação com consumidor final</label></Campo>
            <Campo rot="Presença do comprador"><select value={f.presenca} onChange={(e) => set("presenca", Number(e.target.value))} className={inp} style={iS}>{PRESENCA.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
          </Sec>
          <Sec t={`ICMS ${simples ? "(Simples Nacional: CSOSN)" : "(CST)"}`}>
            <Campo rot={simples ? "CSOSN" : "CST"} dica={simples ? "ex.: 101, 102, 400, 500, 900" : "ex.: 00, 20, 40, 41, 90"}>{I("icmsCst")}</Campo>
            <Campo rot={simples ? "Alíquota do crédito (%)" : "Alíquota (%)"}>{I("icmsAliquota", { placeholder: "0,00" })}</Campo>
            <Campo rot="Redução da base (%)">{I("icmsReducao", { placeholder: "0,00" })}</Campo>
            <Campo rot="Alíquota ICMS ST (%)">{I("icmsStAliquota", { placeholder: "0,00" })}</Campo>
          </Sec>
          <Sec t="IPI">
            <Campo rot="CST IPI" dica="ex.: 50, 51, 52, 53, 99">{I("ipiCst")}</Campo>
            <Campo rot="Enquadramento">{I("ipiEnquadramento", { placeholder: "999" })}</Campo>
            <Campo rot="Alíquota IPI (%)">{I("ipiAliquota", { placeholder: "0,00" })}</Campo>
            <div />
          </Sec>
          <Sec t="PIS / COFINS">
            <Campo rot="CST PIS" dica="ex.: 01, 07, 49, 99">{I("pisCst")}</Campo>
            <Campo rot="Alíquota PIS (%)">{I("pisAliquota", { placeholder: "0,65" })}</Campo>
            <Campo rot="CST COFINS">{I("cofinsCst")}</Campo>
            <Campo rot="Alíquota COFINS (%)">{I("cofinsAliquota", { placeholder: "3,00" })}</Campo>
          </Sec>
          {f.uso === "SERVICO" && <Sec t="Serviço (NFS-e)"><Campo rot="Alíquota ISS (%)">{I("issAliquota", { placeholder: "2,00" })}</Campo></Sec>}
          <div className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: C.navy }}>Informações complementares</div>
          <textarea value={f.infoComplementar || ""} onChange={(e) => set("infoComplementar", e.target.value)} rows={3} placeholder="Texto que sai na NF com esta natureza (ex.: DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL…)" className={inp} style={{ ...iS, resize: "vertical" }} />
        </div>
        <div className="flex justify-end gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}` }}>
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm" style={{ color: C.sub }}>Cancelar</button>
          <button onClick={() => onSalvar(f)} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent }}>Salvar</button>
        </div>
      </div>
    </div>
  );
}

// v677 — classes de produto (NCM + tributação) da planilha NCM_Produtos; um NCM por classe (o tipo de peça do item)
function Produtos({ d, post, tiposPeca }) {
  const base = [...new Set([...d.produtos.map((p) => p.tipoPeca), ...tiposPeca, "SERVIÇO"])];
  const [extras, setExtras] = useState([]);
  const tipos = [...base, ...extras.filter((x) => !base.includes(x))];
  const vazio = (t) => ({ tipoPeca: t, origem: 0, unidade: t === "SERVIÇO" ? "UN" : "PC", gtin: "SEM GTIN" });
  const [rows, setRows] = useState(() => Object.fromEntries(base.map((t) => [t, { ...vazio(t), ...(d.produtos.find((p) => p.tipoPeca === t) || {}) }])));
  const set = (t, k, v) => setRows((r) => ({ ...r, [t]: { ...(r[t] || vazio(t)), [k]: v } }));
  const [nova, setNova] = useState("");
  const [st, setSt] = useState(false);
  const salvarTudo = async () => { setSt(true); for (const t of tipos) { const r = rows[t] || vazio(t); if (r.ncm || r.codigoServico || d.produtos.some((p) => p.tipoPeca === t)) { if (!(await post("produto", { ...r, tipoPeca: t }))) break; } } setSt(false); };
  const fNcm = (n) => { const x = String(n || "").replace(/\D/g, ""); return x.length === 8 ? `${x.slice(0, 4)}.${x.slice(4, 6)}.${x.slice(6)}` : n || ""; };
  const pequeno = { ...iS, padding: "4px 6px" };
  return (
    <div>
      <div className="text-xs mb-2" style={{ color: C.sub }}>Um NCM por <b>classe</b> de produto (o tipo de peça escolhido no item do pedido), com a tributação de cada uma — base para as naturezas de operação. Referência: planilha <b>NCM Produtos</b> (ICMS: CST 00 = tributado integralmente, alíquota 18% em MG, interestadual pela tabela · PIS/COFINS lucro presumido: CST 01 = alíquota básica, 0,65% e 3% · IPI: CST 51 = saída tributada com alíquota zero, alíquota 0%). CST é o código da situação tributária, não percentual..</div>
      <div className="rounded-lg overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="w-full text-xs">
          <thead><tr className="text-left align-bottom" style={{ background: C.panel2, color: C.sub }}>
            {["Classe", "O que entra", "NCM", "CEST", "Origem", "Unid.", "GTIN", "ICMS · CST (cód.)", "ICMS · alíq. MG %", "PIS/COFINS · CST (cód.)", "PIS · alíq. %", "COFINS · alíq. %", "IPI · CST (cód.)", "IPI · alíq. %", "Cód. serviço"].map((h, k) => <th key={h} className={`px-2 py-2 leading-tight align-bottom ${k < 2 ? "text-left" : "text-center"}`}>{h}</th>)}   {/* v680 — títulos alinhados com o conteúdo */}
          </tr></thead>
          <tbody>{tipos.map((t) => { const r = rows[t] || vazio(t); const sv = t === "SERVIÇO"; const I = (k, w = 70, props = {}) => <input value={r[k] ?? ""} onChange={(e) => set(t, k, e.target.value)} className="rounded outline-none text-xs text-center" style={{ ...pequeno, width: w }} {...props} />;
            return (
            <tr key={t} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="px-2 py-1 font-semibold whitespace-nowrap" style={{ color: C.navy }}>{t}{tiposPeca.includes(t) && <span className="ml-1 text-[9px] px-1 rounded" style={{ background: C.accentSoft, color: C.accent }} title="Tipo de peça usado no lançamento de pedido">peça</span>}</td>
              <td className="px-2 py-1" style={{ minWidth: 300 }}><input value={r.descricao ?? ""} onChange={(e) => set(t, "descricao", e.target.value)} title={r.descricao || ""} className="rounded outline-none text-xs w-full" style={pequeno} /></td>   {/* v680 — campo largo */}
              <td className="px-2 py-1 text-center"><input value={fNcm(r.ncm)} onChange={(e) => set(t, "ncm", e.target.value)} disabled={sv} placeholder={sv ? "—" : "0000.00.00"} className="rounded outline-none text-xs tabular-nums text-center" style={{ ...pequeno, width: 108 }} /></td>
              <td className="px-2 py-1 text-center">{I("cest", 64, { disabled: sv })}</td>
              <td className="px-2 py-1 text-center"><select value={r.origem ?? 0} onChange={(e) => set(t, "origem", Number(e.target.value))} disabled={sv} className="rounded outline-none text-xs" style={{ ...pequeno, width: 96 }}>{ORIGEM.map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></td>
              <td className="px-2 py-1 text-center">{I("unidade", 44)}</td>
              <td className="px-2 py-1 text-center">{I("gtin", 72, { disabled: sv })}</td>
              <td className="px-2 py-1 text-center">{I("icmsCst", 40)}</td>
              <td className="px-2 py-1 text-center">{I("icmsAliquotaInterna", 44)}</td>
              <td className="px-2 py-1 text-center">{I("pisCofinsCst", 40)}</td>
              <td className="px-2 py-1 text-center">{I("pisAliquota", 48)}</td>
              <td className="px-2 py-1 text-center">{I("cofinsAliquota", 44)}</td>
              <td className="px-2 py-1 text-center">{I("ipiCst", 40)}</td>
              <td className="px-2 py-1 text-center">{I("ipiAliquota", 40)}</td>
              <td className="px-2 py-1 text-center">{I("codigoServico", 60, { disabled: !sv, placeholder: sv ? "ex.: 14.09" : "" })}</td>
            </tr>); })}</tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 mt-3">
        <input value={nova} onChange={(e) => setNova(e.target.value.toUpperCase())} placeholder="nova classe (ex.: COLETE)" className="rounded-lg outline-none text-sm px-2 py-1.5" style={{ ...iS, width: 220 }} />
        <button onClick={() => { const n = nova.trim(); if (n && !tipos.includes(n)) { setExtras((x) => [...x, n]); setRows((r) => ({ ...r, [n]: { ...vazio(n), icmsCst: "00", icmsAliquotaInterna: 18, pisCofinsCst: "01", pisAliquota: 0.65, cofinsAliquota: 3, ipiCst: "51", ipiAliquota: 0 } })); } setNova(""); }} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-sm font-semibold flex items-center gap-1" style={{ color: C.accent, border: `1px solid ${C.accent}` }}><Plus size={14} /> Classe</button>
        <span className="flex-1" />
        <button disabled={st} onClick={salvarTudo} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-1.5" style={{ background: C.accent, opacity: st ? 0.6 : 1 }}>{st && <Loader2 size={14} className="animate-spin" />} Salvar classes</button>
      </div>
    </div>
  );
}

// v677 — tabela de alíquotas de ICMS nas operações interestaduais (origem × destino); diagonal = alíquota interna
function IcmsInter({ d }) {
  const T = d.icmsInterestadual || {};
  const ufs = Object.keys(T);
  const [orig, setOrig] = useState("MG");
  return (
    <div>
      <div className="text-xs mb-2" style={{ color: C.sub }}>ICMS nas operações interestaduais (%) · linha = estado de <b>origem</b>, coluna = <b>destino</b>; a diagonal é a alíquota interna. <b>Verifique em cada estado a incidência do FCP</b> (Fundo de Combate à Pobreza). Destaque: saídas de <b>{orig}</b>.</div>
      <div className="flex items-center gap-2 mb-2 text-xs" style={{ color: C.sub }}>Origem em destaque <select value={orig} onChange={(e) => setOrig(e.target.value)} className="rounded outline-none text-xs px-1 py-0.5" style={iS}>{ufs.map((u) => <option key={u}>{u}</option>)}</select></div>
      <div className="rounded-lg overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="text-[11px] tabular-nums">
          <thead><tr style={{ background: C.panel2, color: C.sub }}><th className="px-1.5 py-1 sticky left-0" style={{ background: C.panel2 }}>orig.\dest.</th>{ufs.map((u) => <th key={u} className="px-1.5 py-1">{u}</th>)}</tr></thead>
          <tbody>{ufs.map((o) => <tr key={o} style={{ borderTop: `1px solid ${C.line}`, background: o === orig ? C.accentSoft : undefined }}>
            <td className="px-1.5 py-1 font-bold sticky left-0" style={{ color: C.navy, background: o === orig ? C.accentSoft : C.panel }}>{o}</td>
            {ufs.map((x) => <td key={x} className="px-1.5 py-1 text-center" style={{ fontWeight: o === x ? 700 : 400, color: o === x ? C.navy : C.text }}>{fmt(T[o][x])}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

function Empresa({ d, post, user }) {
  // v1188 — duas emitentes (Meridian e NORT), certificado A1 e teste de comunicação com a SEFAZ-MG
  const [emp, setEmp] = useState("MERIDIAN");
  const [f, setF] = useState((d.empresas || {}).MERIDIAN || d.empresa);
  useEffect(() => { setF((d.empresas || {})[emp] || d.empresa); }, [emp, d]);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const I = (k, props = {}) => <input value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} className={inp} style={iS} {...props} />;
  return (
    <div>
      <div className="flex gap-1 mb-3">
        {[["MERIDIAN", "Meridian"], ["NORT", "NORT Sports"]].map(([k, t]) => <button key={k} onClick={() => setEmp(k)} className="px-3 py-1.5 rounded-md text-sm font-semibold"
          style={{ background: emp === k ? "#E9EDF3" : C.panel, color: emp === k ? "#001E41" : C.sub, border: `1px solid ${emp === k ? "#C5CDD8" : C.line}` }}>{t}</button>)}
      </div>
      <Certificado emp={emp} info={(d.certificados || {})[emp]} user={user} ambiente={f.ambiente} />
      <div className="rounded-lg p-5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <Sec t="Emitente">
          <Campo rot="Razão social" cls="col-span-2">{I("razaoSocial")}</Campo><Campo rot="Nome fantasia">{I("fantasia")}</Campo><Campo rot="CNPJ">{I("cnpj")}</Campo>
          <Campo rot="Inscrição estadual">{I("ie")}</Campo><Campo rot="Inscrição municipal" dica="NFS-e">{I("im")}</Campo><Campo rot="CNAE principal">{I("cnae")}</Campo>
          <Campo rot="Regime tributário (CRT)"><select value={f.crt} onChange={(e) => set("crt", e.target.value)} className={inp} style={iS}>{CRT.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
        </Sec>
        <Sec t="Endereço">
          <Campo rot="Logradouro" cls="col-span-2">{I("logradouro")}</Campo><Campo rot="Número">{I("numero")}</Campo><Campo rot="Complemento">{I("complemento")}</Campo>
          <Campo rot="Bairro">{I("bairro")}</Campo><Campo rot="Município">{I("municipio")}</Campo><Campo rot="UF">{I("uf", { maxLength: 2 })}</Campo><Campo rot="CEP">{I("cep")}</Campo>
          <Campo rot="Código IBGE do município">{I("codigoMunicipio")}</Campo><Campo rot="Telefone">{I("telefone")}</Campo><Campo rot="E-mail" cls="col-span-2">{I("email")}</Campo>
        </Sec>
        <Sec t="NF-e (SEFAZ-MG)">
          <Campo rot="Ambiente" cls="col-span-2"><select value={f.ambiente} onChange={(e) => set("ambiente", e.target.value)} className={inp} style={iS}><option value="HOMOLOGACAO">Homologação (teste, sem valor fiscal)</option><option value="PRODUCAO">Produção</option></select></Campo>
          <Campo rot="Série da NF-e" dica="use uma série só do ERP">{I("serie")}</Campo>
          <Campo rot="Nº mínimo da próxima NF-e" dica="produção: continua a numeração (ex.: KM foi até 2120 → 2121)">{I("numeroInicial")}</Campo>
          <Campo rot="Números bloqueados" dica="produção: o ERP nunca usa estes números (separe por vírgula)">{I("numerosBloqueados")}</Campo>
          {/* v1382 — NFC-e (cupom fiscal sem dados do cliente) */}
          <Campo rot="Série da NFC-e (cupom)" dica="série só do ERP, diferente da usada no Bling/PDV">{I("serieNfce")}</Campo>
          <Campo rot="Nº mínimo da próxima NFC-e" dica="produção: opcional">{I("numeroInicialNfce")}</Campo>
          <Campo rot="ID do CSC (NFC-e)" dica="gerado no SIARE da SEFAZ-MG (ex.: 000001)">{I("cscId")}</Campo>
          <Campo rot="CSC (NFC-e)" dica="código de segurança do contribuinte · SIARE da SEFAZ-MG">{I("csc")}</Campo>
        </Sec>
        <div className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: C.navy }}>Informações complementares padrão (todas as NFs)</div>
        <textarea value={f.infoComplementar || ""} onChange={(e) => set("infoComplementar", e.target.value)} rows={3} className={inp} style={{ ...iS, resize: "vertical" }} />
        <div className="flex justify-end mt-3"><button onClick={() => post("empresa", f, { empresaId: emp })} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent }}>Salvar emitente</button></div>
      </div>
    </div>
  );
}

// v1188 — certificado A1 (.pfx): enviado com a senha, validado no servidor (CNPJ e validade) e guardado cifrado
function Certificado({ emp, info, user, ambiente }) {
  const [cert, setCert] = useState(info || null);
  const [arq, setArq] = useState(null), [senha, setSenha] = useState(""), [st, setSt] = useState(""), [teste, setTeste] = useState(null);
  useEffect(() => { setCert(info || null); setArq(null); setSenha(""); setTeste(null); }, [emp, info]);
  const api = async (corpo) => {
    const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, empresa: emp, ...corpo }) });
    return r.json().catch(() => ({}));
  };
  const ler = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.readAsDataURL(file); });
  const enviar = async () => {
    if (!arq) return alerta("Escolha o arquivo .pfx do certificado.");
    setSt("Validando o certificado…");
    const x = await api({ acao: "certificado", conteudo: await ler(arq), senha });
    setSt("");
    if (x.error) return alerta(x.error);
    setCert({ ...x.certificado, dias: Math.floor((new Date(x.certificado.ate) - Date.now()) / 86400000) }); setArq(null); setSenha("");
  };
  const testar = async () => { setSt("Consultando a SEFAZ-MG…"); setTeste(await api({ acao: "testarSefaz", ambiente })); setSt(""); };
  const excluir = async () => { if (!(await confirmar(`Remover o certificado digital da ${emp}?`))) return; await api({ acao: "excluirCertificado" }); setCert(null); setTeste(null); };
  const dBR = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
  return (
    <div className="rounded-lg p-4 mb-3" style={{ background: C.panel, border: `1px solid ${cert ? (cert.dias < 30 ? C.accent : C.green) : C.line}` }}>
      <div className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: C.navy }}>Certificado digital A1 (e-CNPJ)</div>
      {cert ? (
        <div className="text-sm flex flex-wrap items-center gap-x-4 gap-y-1">
          <span style={{ color: C.green }}>✓ <b>{cert.cn}</b></span>
          <span style={{ color: cert.dias < 30 ? C.accent : C.sub }}>válido até <b>{dBR(cert.ate)}</b> ({cert.dias} dias)</span>
          <span className="text-xs" style={{ color: C.sub }}>{cert.emissor}{cert.enviadoPor ? ` · enviado por ${cert.enviadoPor} em ${dBR(cert.enviadoEm)}` : ""}</span>
          <span className="ml-auto flex gap-2">
            <button onClick={testar} disabled={!!st} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.navy }}>Testar comunicação com a SEFAZ ({ambiente === "PRODUCAO" ? "produção" : "homologação"})</button>
            <button onClick={excluir} className="text-xs underline" style={{ color: C.sub }}>remover</button>
          </span>
        </div>
      ) : <div className="text-xs mb-2" style={{ color: C.sub }}>Sem certificado: envie o arquivo .pfx e a senha. A senha só é usada para abrir o arquivo e não fica guardada.</div>}
      <div className="flex flex-wrap items-end gap-2 mt-2">
        <label className="text-xs" style={{ color: C.sub }}>{cert ? "Trocar certificado (.pfx)" : "Arquivo do certificado (.pfx)"}
          <input type="file" accept=".pfx,.p12" onChange={(e) => setArq(e.target.files?.[0] || null)} className="block text-xs mt-1" /></label>
        <label className="text-xs" style={{ color: C.sub }}>Senha<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} className={inp} style={{ ...iS, width: 180 }} autoComplete="new-password" /></label>
        <button onClick={enviar} disabled={!arq || !!st} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent, opacity: arq ? 1 : 0.5 }}>Enviar certificado</button>
        {st && <span className="flex items-center gap-1 text-xs" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin" /> {st}</span>}
      </div>
      {teste && (
        <div className="mt-2 text-xs rounded-lg px-3 py-2" style={{ background: teste.ok ? "#E7F6EE" : "#FDECEA", color: teste.ok ? C.green : C.red }}>
          {teste.ok ? <>SEFAZ-MG respondeu: <b>{teste.cStat} · {teste.xMotivo}</b>{teste.tMed ? ` · tempo médio ${teste.tMed} s` : ""} · {teste.ms} ms</>
            : <>{teste.erro || `SEFAZ-MG: ${teste.cStat} · ${teste.xMotivo}`}</>}
        </div>
      )}
      {cert && <NfeEmitidas emp={emp} user={user} />}
    </div>
  );
}

// v1630 — NF da Meridian para o cliente do portal: escolhe o cliente e os pedidos; a nota sai pelo CMV (FPP × peças + adicionais)
function NfPortalEscolha({ user, onClose }) {
  const [d, setD] = useState(null), [sel, setSel] = useState([]), [abrir, setAbrir] = useState(null);
  const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const ler = (cid) => { setD(null); fetch(`/api/tributario?u=${user.id}&acao=pedidosPortal${cid ? `&cliente=${cid}` : ""}`).then((r) => r.json())
    .then((x) => { if (x.error) { alerta(x.error); return onClose(); } setD(x); setSel((x.pedidos || []).filter((p) => !p.nfs.length && p.cmv > 0 && !/LIBERADO|ABERTO|RECEBENDO/i.test(p.status || "")).map((p) => p.id)); /* v1642 — pedido só liberado (ainda não produzido) não vem marcado */ }).catch((e) => { alerta(e.message); onClose(); }); };
  useEffect(() => { ler(); }, []);
  if (abrir) return <NfePedidoModal numero={`portal-${abrir.join("-")}`} user={user} portal={{ clienteId: d.clienteId, ppIds: abrir }} onClose={() => { setAbrir(null); ler(d.clienteId); }} />;
  const ps = d?.pedidos || [], esc = ps.filter((p) => sel.includes(p.id));
  const tot = esc.reduce((a, p) => ({ pecas: a.pecas + p.pecas, cmv: a.cmv + p.cmv }), { pecas: 0, cmv: 0 });
  const todos = ps.length > 0 && esc.length === ps.length;
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-4" style={{ background: "rgba(0,0,0,.45)" }}>
      <div className="w-full max-w-3xl rounded-xl my-6 p-4 text-xs" style={{ background: C.panel, color: C.text }}>
        <div className="flex items-center gap-2 mb-2">
          <b className="text-sm" style={{ color: C.navy }}>NF-e da Meridian para o cliente do portal</b>
          {d?.clientes?.length > 1 && <select value={d.clienteId || ""} onChange={(e) => ler(e.target.value)} className="px-2 py-1 rounded-md outline-none" style={{ border: `1px solid ${C.line}` }}>{d.clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>}
          <button onClick={onClose} className="ml-auto"><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="mb-2" style={{ color: C.sub }}>Escolha os pedidos que entram na nota. Sai uma NF-e só, emitida pela Meridian para {d?.clientes?.find((c) => c.id === d.clienteId)?.nome || "o cliente"}, com os itens dos pedidos somados por produto, pelo valor da FPP × peças; os custos adicionais do pedido entram como outras despesas acessórias.</div>
        {!d ? <div className="py-6 flex items-center gap-2" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> Carregando os pedidos…</div> : !ps.length ? <div className="py-6" style={{ color: C.sub }}>Nenhum pedido deste cliente.</div> : (
          <div className="rounded-lg overflow-auto" style={{ border: `1px solid ${C.line}`, maxHeight: 460 }}>
            <table className="w-full">
              <thead><tr style={{ background: "#F1F3F5", color: C.sub }}>
                <th className="px-2 py-1.5 text-left"><input type="checkbox" checked={todos} onChange={() => setSel(todos ? [] : ps.map((p) => p.id))} /></th>
                <th className="text-left">Lançado</th><th className="text-left">Pedido</th><th className="text-left">Itens</th><th className="text-right">Peças</th><th className="text-right pr-2">CMV</th><th className="text-left">NF</th></tr></thead>
              <tbody>{ps.map((p) => (
                <tr key={p.id} style={{ borderTop: `1px solid ${C.line}` }} className="cursor-pointer" onClick={() => setSel(sel.includes(p.id) ? sel.filter((x) => x !== p.id) : [...sel, p.id])}>
                  <td className="px-2 py-1.5"><input type="checkbox" readOnly checked={sel.includes(p.id)} /></td>
                  <td className="whitespace-nowrap">{p.lancadoEm ? new Date(p.lancadoEm).toLocaleDateString("pt-BR") : ""}</td>
                  <td><b style={{ color: C.navy }}>{p.numero}</b>{p.numeroMeridian && <div style={{ color: C.sub }}>PV {p.numeroMeridian}</div>}</td>
                  <td><div className="truncate" style={{ maxWidth: 280 }}>{p.itens}</div></td>
                  <td className="text-right">{p.pecas}</td>
                  <td className="text-right pr-2 whitespace-nowrap">{brl(p.cmv)}{p.adicionais ? <div className="text-[10px]" style={{ color: C.sub }}>com {brl(p.adicionais)} de custos adicionais</div> : null}</td>
                  <td>{p.nfs.length ? <span style={{ color: C.amber || C.accent }}>NF {p.nfs.join(", ")}</span> : <span style={{ color: C.sub }}>—</span>}</td>
                </tr>))}</tbody>
            </table>
          </div>)}
        <div className="flex items-center gap-2 mt-3">
          <span><b>{esc.length}</b> pedido(s) · <b>{tot.pecas}</b> peças · <b>{brl(tot.cmv)}</b></span>
          <button onClick={onClose} className="ml-auto px-3 py-1.5 rounded-lg" style={{ background: "#F1F3F5" }}>Cancelar</button>
          <button onClick={() => setAbrir(esc.map((p) => p.id))} disabled={!esc.length} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg font-semibold text-white" style={{ background: C.accent, opacity: esc.length ? 1 : 0.5 }}>Montar a NF-e</button>
        </div>
      </div>
    </div>
  );
}

// v1189 — NF-e emitidas pelo ERP (etapa 2: nota de teste em homologação)
function NfeEmitidas({ emp, user }) {
  const [notas, setNotas] = useState(null), [st, setSt] = useState(""), [ult, setUlt] = useState(null), [evs, setEvs] = useState([]);
  const [nfPortal, setNfPortal] = useState(false);   // v1630
  const carregar = () => {
    fetch(`/api/tributario?u=${user.id}&acao=nfe&empresa=${emp}`).then((r) => r.json()).then((x) => setNotas(x.notas || [])).catch(() => setNotas([]));
    fetch(`/api/tributario?u=${user.id}&acao=nfeEventos&empresa=${emp}`).then((r) => r.json()).then((x) => setEvs(x.eventos || [])).catch(() => setEvs([]));
  };
  // v1244 — cancelamento, carta de correção e inutilização
  const post = (corpo) => fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
  const fimEvento = async (r, oque) => {
    setSt(""); carregar();
    if (r.error) return alerta(r.error);
    const e = r.evento || {};
    if (!r.ok) return alerta(`${oque} recusado pela SEFAZ: ${e.cStat || ""} · ${e.xMotivo || ""}`);
    const d = r.desfeito;
    alerta(`${oque} registrado na SEFAZ (protocolo ${e.protocolo || "-"}).${d ? `\n\n${[...(d.feito || []), ...(d.avisos || []).map((a) => `⚠ ${a}`)].join("\n")}` : ""}`);
  };
  const cancelarNf = async (n) => {
    const j = await perguntar(`Cancelar a NF-e ${n.numero} (${n.destNome}, ${brl(n.valor)})?${n.ambiente === "PRODUCAO" ? "\n\nEm produção o cancelamento é definitivo: a nota sai do pedido e as contas a receber dela são canceladas." : ""}\n\nJustificativa (mínimo 15 caracteres):`, "");
    if (j == null || j === false) return;
    setSt("Enviando o cancelamento à SEFAZ-MG…");
    fimEvento(await post({ acao: "cancelarNfe", id: n.id, justificativa: j }), "Cancelamento");
  };
  const cce = async (n) => {
    const t = await perguntar(`Carta de correção da NF-e ${n.numero}.\n\nNão pode corrigir valores, impostos, quantidades, remetente/destinatário nem data. A nova CC-e substitui as anteriores, então escreva a correção completa (mínimo 15 caracteres):`, "");
    if (t == null || t === false) return;
    setSt("Enviando a carta de correção à SEFAZ-MG…");
    fimEvento(await post({ acao: "cceNfe", id: n.id, correcao: t }), "Carta de correção");
  };
  // v1245 — 6 NF-e de teste: SEGURA e NORT, pagamentos, fretes, Braspress, caixa/fardo/rolo
  const testesVariados = async () => {
    if (!(await confirmar("Emitir 6 NF-e de TESTE da Meridian em homologação (sem valor fiscal) para a SEGURA UNIFORMES e a NORT, com pagamentos, fretes e volumes diferentes?"))) return;
    setSt("Emitindo as 6 notas de teste na SEFAZ-MG…");
    const r = await post({ acao: "emitirTestesVariados" });
    setSt(""); carregar();
    if (r.error) return alerta(r.error);
    alerta((r.notas || []).map((x) => `${x.ok ? "✓" : "✗"} ${x.nota ? `NF ${x.nota.numero}` : ""} ${x.titulo}${x.ok ? "" : ` — ${x.erro || `${x.nota?.cStat} ${x.nota?.xMotivo}`}`}`).join("\n"));
  };
  const inutilizarNums = async () => {
    const faixa = await perguntar(`Inutilizar números da ${emp} (série do ERP). Use para números que pularam e nunca vão ser usados.\n\nNúmero ou faixa (ex.: 15 ou 15-18):`, "");
    if (!faixa) return;
    const [a, b] = String(faixa).split(/[-–a ]+/).map((x) => Number(String(x).replace(/\D/g, "")));
    const ambiente = (await confirmar("Os números são da série de PRODUÇÃO?\n\nOK = produção · Cancelar = homologação (teste)")) ? "PRODUCAO" : "HOMOLOGACAO";
    const j = await perguntar("Justificativa (mínimo 15 caracteres):", "Numeracao pulada por falha no envio, sem emissao de NF-e");
    if (!j) return;
    setSt("Enviando a inutilização à SEFAZ-MG…");
    fimEvento(await post({ acao: "inutilizarNfe", empresa: emp, ambiente, nIni: a, nFin: b || a, justificativa: j }), "Inutilização");
  };
  useEffect(() => { setUlt(null); carregar(); }, [emp]);
  const testar = async () => {
    if (!(await confirmar(`Emitir uma NF-e de TESTE da ${emp} em homologação (sem valor fiscal)?`))) return;
    setSt("Montando, assinando e enviando à SEFAZ-MG…");
    const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, empresa: emp, acao: "emitirTeste" }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setSt("");
    if (r.error) return alerta(r.error);
    setUlt(r.nota); carregar();
  };
  const cor = (s) => (s === "AUTORIZADA" ? C.green : s === "PENDENTE" ? C.accent : s === "CANCELADA" ? C.sub : C.red);
  function brl(v) { return Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
  const TIPO = { CANCELAMENTO: "Cancelamento", CCE: "CC-e", INUTILIZACAO: "Inutilização" };
  const linkEv = (e) => <a key={e.id} href={`/api/tributario?u=${user.id}&acao=nfeEventoXml&id=${e.id}`} className="underline mr-2" style={{ color: e.status === "REGISTRADO" ? C.navy : C.red }}
    title={`${e.texto}${e.status !== "REGISTRADO" ? ` — ${e.cStat || ""} ${e.xMotivo || ""}` : ""}`}>{TIPO[e.tipo]}{e.tipo === "CCE" ? ` ${e.nSeq}` : ""}{e.status !== "REGISTRADO" ? " (recusado)" : ""}</a>;
  const inuts = evs.filter((e) => e.tipo === "INUTILIZACAO");
  return (
    <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${C.line}` }}>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: C.navy }}>NF-e emitidas pelo ERP</div>
        {emp === "MERIDIAN" && <button onClick={() => setNfPortal(true)} disabled={!!st} title="Uma NF-e da Meridian para o cliente do portal (ex.: Loja Way) com os pedidos escolhidos, pelo CMV" className="ce-bt ce-bt-p ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.navy }}>NF para cliente do portal (Loja Way)</button>}
        {nfPortal && <NfPortalEscolha user={user} onClose={() => { setNfPortal(false); carregar(); }} />}
        <button onClick={inutilizarNums} disabled={!!st} className=" px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy }}>Inutilizar números</button>
        {emp === "MERIDIAN" && <button onClick={testesVariados} disabled={!!st} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent }}>6 notas de teste variadas</button>}
        <button onClick={testar} disabled={!!st} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.accent }}>Emitir NF-e de teste (homologação)</button>
      </div>
      {inuts.length > 0 && <div className="text-[11px] mb-2" style={{ color: C.sub }}>Inutilizações: {inuts.map((e) => <span key={e.id} className="mr-3">
        série {e.serie} nº {e.nIni}{e.nFin !== e.nIni ? `–${e.nFin}` : ""} · {e.ambiente === "PRODUCAO" ? "produção" : "homologação"} · {linkEv(e)}</span>)}</div>}
      {st && <div className="flex items-center gap-1 text-xs mb-2" style={{ color: C.sub }}><Loader2 size={13} className="animate-spin" /> {st}</div>}
      {ult && (
        <div className="mb-2 text-xs rounded-lg px-3 py-2" style={{ background: ult.status === "AUTORIZADA" ? "#E7F6EE" : "#FDECEA", color: cor(ult.status) }}>
          {ult.status === "AUTORIZADA" ? <>✓ NF-e {ult.numero} série {ult.serie} <b>autorizada</b> · protocolo {ult.protocolo}</> : <>NF-e {ult.numero}: <b>{ult.cStat} · {ult.xMotivo}</b></>}
        </div>
      )}
      {notas === null ? <div className="text-xs" style={{ color: C.sub }}>Carregando…</div> : !notas.length ? <div className="text-xs" style={{ color: C.sub }}>Nenhuma NF-e emitida pelo ERP ainda.</div> : (
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub }}><th className="text-left py-1">Nº / série</th><th className="text-left">Ambiente</th><th className="text-left">Destinatário</th><th className="text-right">Valor</th><th className="text-left pl-3">Situação</th><th></th></tr></thead>
          <tbody>{notas.map((n) => (
            <tr key={n.id} style={{ borderTop: `1px solid ${C.line}`, verticalAlign: "top" }}>
              <td className="py-1 whitespace-nowrap"><b>{n.numero}</b> / {n.serie}<div style={{ color: C.sub }}>{new Date(n.createdAt).toLocaleString("pt-BR").slice(0, 17)}</div></td>
              <td>{n.ambiente === "PRODUCAO" ? "Produção" : "Homologação"}{n.origem === "TESTE" ? " · teste" : ""}</td>
              <td>{n.destNome}</td>
              <td className="text-right whitespace-nowrap">{brl(n.valor)}</td>
              <td className="pl-3"><b style={{ color: cor(n.status) }}>{n.status}</b>{n.status !== "AUTORIZADA" && n.xMotivo ? <div style={{ color: C.sub }}>{n.cStat} · {n.xMotivo}</div> : n.protocolo ? <div style={{ color: C.sub }}>prot. {n.protocolo}</div> : null}</td>
              <td className="text-right whitespace-nowrap"><LinkHtml href={`/api/tributario?u=${user.id}&acao=danfe&id=${n.id}`} /><LinkXml href={`/api/tributario?u=${user.id}&acao=nfeXml&id=${n.id}`} /><LinkPdf href={`/api/tributario?u=${user.id}&acao=danfePdf&id=${n.id}`} />
                {n.status === "AUTORIZADA" && <div className="mt-0.5"><button onClick={() => cce(n)} disabled={!!st} className="underline mr-2" style={{ color: C.navy }}>CC-e</button><button onClick={() => cancelarNf(n)} disabled={!!st} className="underline" style={{ color: C.red }}>Cancelar</button></div>}
                {evs.some((e) => e.emissaoId === n.id) && <div className="mt-0.5 text-[11px]">{evs.filter((e) => e.emissaoId === n.id).map(linkEv)}</div>}</td>
            </tr>))}</tbody>
        </table>
      )}
    </div>
  );
}

// v1245 — transportadoras usadas na NF-e (a Braspress já vem cadastrada)
function Transportadoras({ user }) {
  const [l, setL] = useState(null), [st, setSt] = useState("");
  useEffect(() => { fetch(`/api/tributario?u=${user.id}&acao=transportadoras`).then((r) => r.json()).then((x) => setL(x.transportadoras || [])).catch(() => setL([])); }, []);
  const up = (i, k, v) => setL((o) => o.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  const salvar = async () => {
    setSt("Salvando…");
    const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "transportadoras", lista: l }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setSt(""); if (r.error) return alerta(r.error); setL(r.transportadoras); alerta("Transportadoras salvas.");
  };
  if (!l) return <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>;
  const col = [["nome", "Razão social", 260], ["cnpj", "CNPJ", 140], ["ie", "IE", 120], ["endereco", "Endereço", 260], ["municipio", "Município", 140], ["uf", "UF", 50]];
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="text-xs mb-3" style={{ color: C.sub }}>Aparecem no campo Transportadora da NF-e do pedido. Espécies de volume disponíveis na nota: CAIXA, FARDO, ROLO, SACO, PACOTE e VOLUME.</div>
      <table className="text-xs"><thead><tr style={{ color: C.sub }}>{col.map(([k, t]) => <th key={k} className="text-left pr-2">{t}</th>)}<th></th></tr></thead>
        <tbody>{l.map((t, i) => <tr key={t.id || i}>{col.map(([k, , w]) => <td key={k} className="pr-2 py-1"><input value={t[k] || ""} onChange={(e) => up(i, k, e.target.value)} className={inp} style={{ ...iS, width: w }} /></td>)}
          <td><button onClick={() => setL((o) => o.filter((_, j) => j !== i))}><Trash2 size={14} style={{ color: C.sub }} /></button></td></tr>)}</tbody></table>
      <div className="flex gap-2 mt-3">
        <button onClick={() => setL((o) => [...o, { nome: "", cnpj: "", ie: "", endereco: "", municipio: "", uf: "" }])} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy }}><Plus size={13} /> transportadora</button>
        <button onClick={salvar} disabled={!!st} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.accent }}>{st || "Salvar"}</button>
      </div>
    </div>
  );
}
