"use client";
// v1713 — aviso do desenvolvedor com anexos: botão, arrastar arquivos ou colar print (Ctrl+V)
import React, { useState } from "react";
import { X, Paperclip, FileText, Upload } from "lucide-react";

const C = { panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6", blue: "#2E7CD6", navy: "#001E41", red: "#D92D20" };
const MAX_MB = 10, MAX_ARQ = 10;
const ehImagem = (mime) => /^image\/(png|jpe?g|gif|webp|bmp)$/i.test(mime || "");
const readB64 = (f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result)); fr.readAsDataURL(f); });
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);

// miniaturas (imagem) e links (arquivo) do aviso recebido/enviado
export function AnexosAviso({ user, anexos }) {
  if (!anexos?.length) return null;
  const url = (a) => `/api/mensagens/anexo?u=${user.id}&id=${a.id}`;
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {anexos.map((a) => (
        <a key={a.id} href={url(a)} target="_blank" rel="noreferrer" title={a.nome} onClick={(e) => e.stopPropagation()}
          className={ehImagem(a.mime) ? "" : "flex items-center gap-1 px-2 py-1 rounded-lg text-xs"} style={ehImagem(a.mime) ? undefined : { background: C.panel2, color: C.navy }}>
          {ehImagem(a.mime)
            ? <img src={url(a)} alt={a.nome} loading="lazy" className="rounded-lg object-cover" style={{ width: 160, height: 105, border: `1px solid ${C.line}`, background: "#fff" }} />
            : <><FileText size={13} /> {a.nome} <span style={{ color: C.sub }}>· {kb(a.tamanho)}</span></>}
        </a>
      ))}
    </div>
  );
}

// caixa de texto do aviso + anexos. arqs: [{ nome, mime, tamanho, url (dataURL) }]
export function CampoAviso({ texto, setTexto, arqs, setArqs }) {
  const [sobre, setSobre] = useState(0);
  const [erro, setErro] = useState("");
  const adicionar = async (files) => {
    setErro("");
    const novos = [];
    for (const f of [...(files || [])]) {
      if (f.size > MAX_MB * 1048576) { setErro(`${f.name}: maior que ${MAX_MB} MB.`); continue; }
      const nome = f.name && f.name !== "image.png" ? f.name : `print-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
      try { novos.push({ nome, mime: f.type || "application/octet-stream", tamanho: f.size, url: await readB64(f) }); } catch { setErro(`${nome}: não foi possível ler o arquivo.`); }
    }
    if (arqs.length + novos.length > MAX_ARQ) setErro(`No máximo ${MAX_ARQ} anexos.`);
    setArqs((a) => [...a, ...novos].slice(0, MAX_ARQ));
  };
  const colar = (e) => {
    // texto copiado do Word/Excel também traz uma imagem junto: nesse caso cola o texto
    if (e.clipboardData?.getData("text/plain")) return;
    const fs = [...(e.clipboardData?.items || [])].filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter(Boolean);
    if (fs.length) { e.preventDefault(); adicionar(fs); }
  };
  const ev = (f) => (e) => { e.preventDefault(); e.stopPropagation(); f(e); };
  return (
    <>
      <div onDragEnter={ev(() => setSobre((n) => n + 1))} onDragOver={ev(() => {})} onDragLeave={ev(() => setSobre((n) => Math.max(0, n - 1)))}
        onDrop={ev((e) => { setSobre(0); adicionar(e.dataTransfer?.files); })} className="relative rounded" style={{ outline: sobre ? `2px dashed ${C.accent}` : "none", outlineOffset: 2 }}>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} onPaste={colar} rows={6} placeholder="Escreva o aviso… (cole um print com Ctrl+V ou arraste arquivos aqui)"
          className="w-full px-3 py-2 rounded outline-none" style={{ background: sobre ? C.accentSoft : C.panel2, color: C.text, border: `1px solid ${C.line}`, resize: "vertical" }} />
        {sobre > 0 && <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-sm font-semibold" style={{ color: C.accent }}><Upload size={18} className="mr-1.5" /> Solte para anexar</div>}
      </div>
      <div className="flex items-center gap-2 mt-1 flex-wrap">
        <label className="flex items-center gap-1 text-xs font-semibold cursor-pointer" style={{ color: C.blue }}>
          <Paperclip size={13} /> Anexar arquivo
          <input type="file" multiple className="hidden" onChange={(e) => { adicionar([...e.target.files]); e.target.value = ""; }} />
        </label>
        <span className="text-[11px]" style={{ color: C.sub }}>até {MAX_ARQ} arquivos de {MAX_MB} MB</span>
      </div>
      {erro && <div className="text-xs mt-1 font-semibold" style={{ color: C.red }}>{erro}</div>}
      {arqs.length > 0 && <div className="flex flex-wrap gap-2 mt-2">
        {arqs.map((a, i) => (
          <div key={i} className="relative rounded-lg overflow-hidden flex items-center" style={{ border: `1px solid ${C.line}`, background: C.panel2 }} title={a.nome}>
            {ehImagem(a.mime) ? <img src={a.url} alt={a.nome} className="object-cover" style={{ width: 110, height: 72 }} />
              : <div className="flex items-center gap-1 pl-2 pr-7 py-2 text-xs" style={{ color: C.navy, maxWidth: 220 }}><FileText size={13} className="shrink-0" /><span className="truncate">{a.nome}</span></div>}
            <button type="button" onClick={() => setArqs((l) => l.filter((_, k) => k !== i))} title="Tirar" className="absolute top-0.5 right-0.5 rounded-full flex items-center justify-center"
              style={{ width: 18, height: 18, background: "rgba(0,30,65,.7)", color: "#fff" }}><X size={11} /></button>
          </div>
        ))}
      </div>}
    </>
  );
}
