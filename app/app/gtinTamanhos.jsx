"use client";
// v1353 — GTIN/EAN por tamanho no cadastro do produto (vai no cEAN da NF-e). Cole a tabela (EAN, tamanho) ou edite linha a linha.
import React, { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150", red: "#D92D20" };
const TAMS = ["PP", "P", "M", "G", "GG", "XG", "XGG", "EG", "EGG", "G1", "G2", "G3", "G4", "UN"];
const inp = { border: `1px solid ${C.line}`, background: "#fff" };

export default function GtinTamanhos({ codigo, descricao, user }) {
  const [l, setL] = useState(null);
  const [st, setSt] = useState("");
  const [salv, setSalv] = useState(false);
  const carregar = () => fetch(`/api/produtos/gtin?codigo=${encodeURIComponent(codigo)}`, { cache: "no-store" }).then((r) => r.json())
    .then((x) => setL((Array.isArray(x) ? x : []).map((y) => ({ tamanho: y.tamanho, gtin: y.gtin, orig: y.gtin })))).catch(() => setL([]));
  useEffect(() => { if (codigo) carregar(); }, [codigo]);
  if (!codigo) return <div className="text-xs" style={{ color: C.sub }}>Salve o item com o código para cadastrar o GTIN por tamanho.</div>;
  const set = (i, k, v) => setL((a) => a.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const colar = (txt) => {
    // linhas "EAN  TAM …" ou "TAM  EAN …" (Excel/planilha)
    const novas = String(txt).split(/\r?\n/).map((ln) => { const ps = ln.split(/\t|;|\s{2,}|\s/).map((x) => x.trim()).filter(Boolean);
      const g = ps.find((x) => /^\d{8,14}$/.test(x)); const t = ps.find((x) => TAMS.includes(x.toUpperCase()));
      return g ? { tamanho: (t || "").toUpperCase(), gtin: g } : null; }).filter(Boolean);
    if (!novas.length) return false;
    setL((a) => { const m = [...a]; for (const n of novas) { const i = m.findIndex((x) => x.tamanho === n.tamanho); if (i >= 0) m[i] = { ...m[i], gtin: n.gtin }; else m.push(n); } return m; });
    setSt(`${novas.length} linha(s) coladas — confira e salve.`); return true;
  };
  async function salvar() {
    setSalv(true); setSt("");
    const apagar = (l0) => l0.filter((x) => x.orig && !String(x.gtin || "").trim());
    const linhas = [...l.filter((x) => String(x.gtin || "").trim()).map((x) => ({ codigo, tamanho: x.tamanho, gtin: x.gtin, descricao })), ...apagar(l).map((x) => ({ codigo, tamanho: x.tamanho, gtin: "" }))];
    const r = await fetch("/api/produtos/gtin", { method: "POST", headers: { "Content-Type": "application/json", "x-usuario-id": String(user?.id || "") }, body: JSON.stringify({ linhas }) }).then((x) => x.json()).catch((e) => ({ erros: [e.message] }));
    setSalv(false);
    setSt([r.gravados ? `${r.gravados} GTIN salvo(s)` : "", r.apagados ? `${r.apagados} apagado(s)` : "", ...(r.erros || [])].filter(Boolean).join(" · ") || "Nada a salvar.");
    carregar();
  }
  return (
    <div className="rounded-lg p-3 mb-3" style={{ background: C.panel, border: `1px solid ${C.line}` }} onPaste={(e) => { const t = e.clipboardData.getData("text"); if (t.includes("\n") && colar(t)) e.preventDefault(); }}>
      <div className="flex items-center gap-2 mb-2">
        <div className="text-sm font-bold flex-1" style={{ color: C.navy }}>GTIN/EAN por tamanho <span className="text-xs font-normal" style={{ color: C.sub }}>· sai na NF-e de cada tamanho · cole a tabela (EAN e tamanho) aqui</span></div>
        <button onClick={() => setL((a) => [...(a || []), { tamanho: "", gtin: "" }])} className="text-xs flex items-center gap-1" style={{ color: C.navy }}><Plus size={13} /> tamanho</button>
        <button onClick={salvar} disabled={salv || !l} className="px-2.5 py-1 rounded-md text-xs font-semibold" style={{ background: "#fff", color: C.navy, border: `1px solid ${C.line}` }}>{salv ? <Loader2 size={12} className="animate-spin" /> : "Salvar GTIN"}</button>
      </div>
      {!l ? <Loader2 size={14} className="animate-spin" style={{ color: C.sub }} /> : !l.length ? <div className="text-xs" style={{ color: C.sub }}>Nenhum GTIN cadastrado. Cole a tabela ou clique em "+ tamanho".</div> :
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
          {l.map((x, i) => (
            <div key={i} className="flex items-center gap-1">
              <input value={x.tamanho} onChange={(e) => set(i, "tamanho", e.target.value.toUpperCase())} placeholder="Tam." className="px-1.5 py-1 rounded text-xs w-12 text-center" style={inp} />
              <input value={x.gtin} onChange={(e) => set(i, "gtin", e.target.value.replace(/\D/g, "").slice(0, 14))} placeholder="GTIN" className="px-1.5 py-1 rounded text-xs flex-1 tabular-nums" style={inp} />
              <button onClick={() => set(i, "gtin", "")} title="Apagar (ao salvar)"><Trash2 size={12} style={{ color: C.sub }} /></button>
            </div>))}
        </div>}
      {st && <div className="text-xs mt-2" style={{ color: /dígito|precisa|sem código/.test(st) ? C.red : C.sub }}>{st}</div>}
    </div>
  );
}
