"use client";
// v1467 — Dados › Clientes NORT: cadastro dos clientes finais da NORT (vem sozinho dos pedidos; aqui dá para corrigir, incluir e inativar)
import React, { useEffect, useState } from "react";
import { Search, Plus, X, Loader2, Users } from "lucide-react";
import ClienteFinalForm from "./clienteFinal";
import { vazioClienteFinal } from "@/lib/clienteFinal";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", accent: "#FF6B1A", red: "#D92D20", green: "#1E7A45" };
const dataBR = (d) => (d ? new Date(d).toISOString().slice(0, 10).split("-").reverse().join("/") : "");

export default function ClientesNort({ user }) {
  const [l, setL] = useState(null);
  const [q, setQ] = useState("");
  const [inativos, setInativos] = useState(false);
  const [edit, setEdit] = useState(null);   // { id?, dados }
  const [erro, setErro] = useState("");
  const carregar = () => fetch(`/api/nort/clientes?u=${user.id}&q=${encodeURIComponent(q)}${inativos ? "&inativos=1" : ""}`).then((r) => r.json())
    .then((j) => { if (j.error) setErro(j.error); setL(j.clientes || []); }).catch((e) => setErro(e.message));
  useEffect(() => { const t = setTimeout(carregar, 250); return () => clearTimeout(t); }, [q, inativos]);
  const alternar = async (c) => {
    await fetch("/api/nort/clientes", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, id: c.id, ativo: !c.ativo }) });
    carregar();
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Users size={20} style={{ color: C.navy }} />
        <h2 className="text-lg font-bold mr-2" style={{ color: C.navy }}>Clientes NORT</h2>
        <span className="text-xs" style={{ color: C.sub }}>Clientes finais dos pedidos da NORT (ERP, loja física, site e portal). Entram sozinhos a cada pedido.</span>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-2 top-2.5" style={{ color: C.sub }} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou CPF/CNPJ" className="pl-7 pr-2 py-1.5 rounded-lg text-sm outline-none" style={{ background: C.panel2, border: `1px solid ${C.line}`, width: 240 }} />
          </div>
          <label className="text-xs flex items-center gap-1" style={{ color: C.sub }}><input type="checkbox" checked={inativos} onChange={(e) => setInativos(e.target.checked)} /> inativos</label>
          <button onClick={() => setEdit({ dados: vazioClienteFinal() })} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}><Plus size={14} /> Novo cliente</button>
        </div>
      </div>
      {erro && <div className="p-2 rounded mb-3 text-sm" style={{ background: "#FDECEA", color: C.red }}>{erro}</div>}
      {!l ? <Loader2 size={18} className="animate-spin" /> : (
        <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <table className="w-full text-sm">
            <thead><tr style={{ background: C.panel2, color: C.sub }} className="text-xs text-left">
              {["Cliente", "CPF / CNPJ", "Cidade", "WhatsApp", "E-mail", "Pedidos", "Último pedido", ""].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}
            </tr></thead>
            <tbody>
              {l.map((c) => { const d = c.dados || {}; return (
                <tr key={c.id} className="hover:bg-gray-50 cursor-pointer" style={{ borderTop: `1px solid ${C.line}`, opacity: c.ativo ? 1 : 0.5 }} onClick={() => setEdit({ id: c.id, dados: { tipo: c.tipo, ...d } })}>
                  <td className="px-3 py-2"><b style={{ color: C.navy }}>{c.nome}</b>{c.tipo === "PJ" && d.contato ? <div className="text-xs" style={{ color: C.sub }}>{d.contato}</div> : null}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{c.tipo === "PJ" ? d.cnpj : d.cpf}</td>
                  <td className="px-3 py-2">{d.cidade ? `${d.cidade}/${d.uf || ""}` : ""}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{d.whatsapp}</td>
                  <td className="px-3 py-2">{d.email}</td>
                  <td className="px-3 py-2 text-center">{c.pedidos || ""}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{c.ultimoPedido ? `${c.ultimoPedido} · ${dataBR(c.ultimoEm)}` : c.origem === "MANUAL" ? "cadastro manual" : ""}</td>
                  <td className="px-3 py-2 text-right"><button onClick={(e) => { e.stopPropagation(); alternar(c); }} className="text-xs underline" style={{ color: c.ativo ? C.red : C.green }}>{c.ativo ? "inativar" : "reativar"}</button></td>
                </tr>); })}
              {!l.length && <tr><td colSpan={8} className="px-3 py-6 text-center" style={{ color: C.sub }}>Nenhum cliente encontrado.</td></tr>}
            </tbody>
          </table>
          <div className="px-3 py-2 text-xs" style={{ color: C.sub, borderTop: `1px solid ${C.line}` }}>{l.length} cliente{l.length === 1 ? "" : "s"}</div>
        </div>
      )}
      {edit && <Editar user={user} edit={edit} onClose={() => setEdit(null)} onSalvo={() => { setEdit(null); carregar(); }} />}
    </div>
  );
}

function Editar({ user, edit, onClose, onSalvo }) {
  const [d, setD] = useState(edit.dados);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const salvar = async () => {
    setSalvando(true); setErro("");
    const r = await fetch("/api/nort/clientes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, id: edit.id || null, dados: d }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setSalvando(false);
    if (r.error) setErro(r.error); else onSalvo();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,.35)" }} onClick={onClose}>
      <div className="rounded-xl p-5 w-full max-w-3xl max-h-[90vh] overflow-auto" style={{ background: C.panel }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center mb-4">
          <div className="font-bold text-lg" style={{ color: C.navy }}>{edit.id ? "Cliente NORT" : "Novo cliente NORT"}</div>
          <button onClick={onClose} className="ml-auto" style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <ClienteFinalForm valor={d} onChange={setD} />
        {erro && <div className="p-2 rounded mt-3 text-sm" style={{ background: "#FDECEA", color: C.red }}>{erro}</div>}
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 rounded-lg text-sm" style={{ color: C.sub }}>Cancelar</button>
          <button disabled={salvando} onClick={salvar} className="ce-bt ce-bt-p px-4 py-1.5 rounded-lg text-sm font-semibold flex items-center gap-1" style={{ background: C.navy, color: "#fff" }}>{salvando && <Loader2 size={14} className="animate-spin" />} Salvar</button>
        </div>
      </div>
    </div>
  );
}
