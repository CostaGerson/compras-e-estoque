"use client";
// v1212 — Dados › Parceiros: factorings, FIDCs, gestoras, bancos… (nome, CNPJ, contato, e-mail, telefone e área)
import React, { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, X, Handshake } from "lucide-react";
import { alerta, confirmar } from "./dialogo";

const C = { panel: "#FFFFFF", panel2: "#F5F6F8", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF1E8", navy: "#001E41" };
const VAZIO = { nome: "", cnpj: "", contato: "", email: "", telefone: "", area: "FACTORING", obs: "", ativo: true };

export default function Parceiros({ user }) {
  const [d, setD] = useState(null), [f, setF] = useState(null), [q, setQ] = useState("");
  const carregar = () => fetch("/api/parceiros?todos=1").then((r) => r.json()).then(setD).catch(() => setD({ parceiros: [], areas: {} }));
  useEffect(() => { carregar(); }, []);
  const salvar = async () => {
    const r = await fetch("/api/parceiros", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...f }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    if (r.error) return alerta(r.error);
    setF(null); carregar();
  };
  const excluir = async (p) => {
    if (!(await confirmar(`Excluir o parceiro ${p.nome}?`, { titulo: "Excluir parceiro" }))) return;
    await fetch("/api/parceiros", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "excluir", id: p.id }) });
    carregar();
  };
  const lista = (d?.parceiros || []).filter((p) => !q || `${p.nome} ${p.cnpj || ""} ${p.contato || ""} ${p.email || ""}`.toUpperCase().includes(q.toUpperCase()));
  const I = (k, rot, ph) => <label className="text-xs" style={{ color: C.sub }}>{rot}<input value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={ph}
    className="block w-full mt-0.5 px-2 py-1.5 rounded-md text-sm outline-none" style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text }} /></label>;
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar parceiro…" className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, width: 280 }} />
        <span className="text-xs" style={{ color: C.sub }}>{lista.length} parceiro(s)</span>
        <button onClick={() => setF({ ...VAZIO })} className="ce-bt ce-bt-p ml-auto flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent }}><Plus size={16} /> Novo parceiro</button>
      </div>
      <div className="rounded-xl overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="w-full text-sm">
          <thead><tr className="text-xs" style={{ background: C.panel2, color: C.sub }}><th className="text-left px-3 py-2">Nome</th><th className="text-left px-3">CNPJ</th><th className="text-left px-3">Área</th><th className="text-left px-3">Contato</th><th className="text-left px-3">E-mail</th><th className="text-left px-3">Telefone</th><th className="px-3" /></tr></thead>
          <tbody>
            {!d ? <tr><td className="px-3 py-4" colSpan={7} style={{ color: C.sub }}>Carregando…</td></tr> : !lista.length ? <tr><td className="px-3 py-4" colSpan={7} style={{ color: C.sub }}>Nenhum parceiro.</td></tr> : lista.map((p) => (
              <tr key={p.id} style={{ borderTop: `1px solid ${C.line}`, opacity: p.ativo ? 1 : 0.5 }}>
                <td className="px-3 py-2"><b>{p.nome}</b>{p.obs ? <div className="text-[11px]" style={{ color: C.sub }}>{p.obs}</div> : null}</td>
                <td className="px-3 whitespace-nowrap">{p.cnpj || "—"}</td>
                <td className="px-3"><span className="text-[11px] px-2 py-0.5 rounded-full" style={{ background: C.accentSoft, color: C.accent }}>{d.areas?.[p.area] || p.area}</span></td>
                <td className="px-3">{p.contato || "—"}</td><td className="px-3">{p.email || "—"}</td><td className="px-3 whitespace-nowrap">{p.telefone || "—"}</td>
                <td className="px-3 text-right whitespace-nowrap"><button onClick={() => setF({ ...VAZIO, ...p })} title="Editar" style={{ color: C.navy }}><Pencil size={14} /></button> <button onClick={() => excluir(p)} title="Excluir" className="ml-2" style={{ color: C.sub }}><Trash2 size={14} /></button></td>
              </tr>))}
          </tbody>
        </table>
      </div>
      {f && (
        <div onClick={() => setF(null)} className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(3,10,22,.5)" }}>
          <div onClick={(e) => e.stopPropagation()} className="w-full rounded-xl p-5" style={{ maxWidth: 560, background: C.panel }}>
            <div className="flex items-center mb-3"><Handshake size={18} style={{ color: C.accent }} /><b className="ml-2" style={{ color: C.navy }}>{f.id ? "Editar parceiro" : "Novo parceiro"}</b><button className="ml-auto" onClick={() => setF(null)}><X size={18} /></button></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">{I("nome", "Nome / razão social", "Ex.: LA ROSSI FACTOR")}</div>
              {I("cnpj", "CNPJ / CPF", "00.000.000/0000-00")}
              <label className="text-xs" style={{ color: C.sub }}>Área de atuação<select value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} className="block w-full mt-0.5 px-2 py-1.5 rounded-md text-sm" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
                {Object.entries(d?.areas || {}).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>
              {I("contato", "Contato", "Nome da pessoa")}
              {I("telefone", "Telefone", "(31) 99999-9999")}
              <div className="col-span-2">{I("email", "E-mail", "contato@empresa.com.br")}</div>
              <div className="col-span-2">{I("obs", "Observação", "Contrato, fator, condições…")}</div>
              <label className="text-xs flex items-center gap-2" style={{ color: C.sub }}><input type="checkbox" checked={f.ativo !== false} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo</label>
            </div>
            <div className="flex justify-end gap-2 mt-4"><button onClick={() => setF(null)} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Cancelar</button><button onClick={salvar} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: C.accent }}>Salvar</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
