"use client";
// v168 — Sugestões de melhoria
//  · SugestaoBotao: lâmpada ao lado do Sair, para qualquer usuário descrever uma melhoria
//  · Desenvolvimento (só o master): julgar cada sugestão — acatar (depois que a alteração subiu) ou recusar com motivo.
//    O autor recebe mensagem do sistema e e-mail.
import React, { useState, useEffect } from "react";
import { Lightbulb, X, Send, Loader2, CheckCircle2, XCircle, Clock, RotateCcw, Search, Eye, Paperclip, FileText, Upload, MessageCircleQuestion } from "lucide-react";

// v206 — anexos da sugestão: arrastar arquivos ou colar print (Ctrl+V)
const MAX_MB = 10, MAX_ARQ = 10;
const readB64 = (f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result)); fr.readAsDataURL(f); });
const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);
const urlAnexo = (user, a, baixar) => `/api/sugestoes?u=${user.id}&anexo=${a.id}${baixar ? "&baixar=1" : ""}`;
export function AnexosSugestao({ user, anexos }) {
  if (!anexos?.length) return null;
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {anexos.map((a) => /^image\//.test(a.mime || "") ? (
        <a key={a.id} href={urlAnexo(user, a)} target="_blank" rel="noreferrer" title={a.nome}>
          <img src={urlAnexo(user, a)} alt={a.nome} className="rounded-lg object-cover" style={{ width: 120, height: 80, border: `1px solid ${C.line}` }} />
        </a>
      ) : (
        <a key={a.id} href={urlAnexo(user, a)} target="_blank" rel="noreferrer" className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs" style={{ background: C.panel2, color: C.navy }}>
          <FileText size={13} /> {a.nome} <span style={{ color: C.sub }}>· {kb(a.tamanho)}</span>
        </a>
      ))}
    </div>
  );
}

const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085",
  accent: "#FF6B1A", accentSoft: "#FFF0E6", green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA", navy: "#001E41",
};
const api = async (url, method = "GET", body) => {
  const r = await fetch(url, method === "GET" ? undefined : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Erro na operação.");
  return j;
};
const dataHora = (s) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const ST = {
  NOVA: ["Nova", C.blue, C.blueSoft, Lightbulb],
  EM_ANALISE: ["Em análise", C.yellow, C.yellowSoft, Clock],
  AGUARDANDO: ["Aguardando o autor", "#7E3AF2", "#F3E8FF", MessageCircleQuestion],   // v1006
  ACATADA: ["Acatada", C.green, C.greenSoft, CheckCircle2],
  RECUSADA: ["Recusada", C.red, C.redSoft, XCircle],
};
function Chip({ status }) {
  const [t, c, bg, Ico] = ST[status] || ST.NOVA;
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ color: c, background: bg }}><Ico size={12} /> {t}</span>;
}
function Janela({ titulo, onClose, children, rodape, largura = 560 }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onMouseDown={onClose}>
      <div className="rounded-xl w-full max-h-[88vh] flex flex-col shadow-2xl" style={{ background: C.panel, maxWidth: largura }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <Lightbulb size={18} style={{ color: C.accent }} />
          <div className="font-semibold flex-1" style={{ color: C.navy }}>{titulo}</div>
          <button onClick={onClose} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {rodape && <div className="flex items-center justify-end gap-2 px-5 py-3" style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }}>{rodape}</div>}
      </div>
    </div>
  );
}
const btn = (bg, cor, extra = {}) => ({ background: bg, color: cor, ...extra });

/* ---------- botão + tela central de sugestão ---------- */
export function SugestaoBotao({ user, tela }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button onClick={() => setAberto(true)} title="Sugerir uma melhoria no sistema" className="flex items-center justify-center rounded-full"
        style={{ width: 30, height: 30, background: C.accentSoft, color: "#001E41" }}>
        <Lightbulb size={16} />
      </button>
      {aberto && <SugestaoModal user={user} tela={tela} onClose={() => setAberto(false)} />}
    </>
  );
}

function SugestaoModal({ user, tela, onClose }) {
  const [texto, setTexto] = useState("");
  const [arqs, setArqs] = useState([]);        // [{ nome, mime, tamanho, url (dataURL) }]
  const [sobre, setSobre] = useState(0);
  const [st, setSt] = useState(null);          // null | "enviando" | { ok, msg }
  const adicionar = async (files) => {
    const novos = [];
    for (const f of [...(files || [])]) {
      if (f.size > MAX_MB * 1048576) { setSt({ ok: false, msg: `${f.name}: maior que ${MAX_MB} MB.` }); continue; }
      const nome = f.name && f.name !== "image.png" ? f.name : `print-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
      novos.push({ nome, mime: f.type || "application/octet-stream", tamanho: f.size, url: await readB64(f) });
    }
    setArqs((a) => { const l = [...a, ...novos]; if (l.length > MAX_ARQ) setSt({ ok: false, msg: `No máximo ${MAX_ARQ} anexos.` }); return l.slice(0, MAX_ARQ); });
  };
  const colar = (e) => {
    const fs = [...(e.clipboardData?.items || [])].filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter(Boolean);
    if (fs.length) { e.preventDefault(); adicionar(fs); }
  };
  const ev = (f) => (e) => { e.preventDefault(); e.stopPropagation(); f(e); };
  const [minhas, setMinhas] = useState(null);
  const [verMinhas, setVerMinhas] = useState(false);
  const carregar = () => api(`/api/sugestoes?u=${user.id}`).then((j) => setMinhas(j.sugestoes.filter((s) => s.usuarioId === user.id))).catch(() => setMinhas([]));
  useEffect(() => { carregar(); }, []);
  const enviar = async () => {
    setSt("enviando");
    try {
      await api("/api/sugestoes", "POST", { usuarioId: user.id, texto, tela, anexos: arqs.map((a) => ({ nome: a.nome, mime: a.mime, conteudo: a.url.split(",")[1] || "" })) });
      setSt({ ok: true, msg: "Sugestão enviada! Você recebe uma mensagem e um e-mail quando ela for analisada." });
      setTexto(""); setArqs([]); carregar();
    } catch (e) { setSt({ ok: false, msg: e.message }); }
  };
  return (
    <Janela titulo="Sugerir uma melhoria" onClose={onClose} largura={620}
      rodape={<>
        <button onClick={() => setVerMinhas((v) => !v)} className="mr-auto text-xs font-semibold flex items-center gap-1" style={{ color: C.blue }}>
          <Eye size={14} /> {verMinhas ? "Escrever sugestão" : `Minhas sugestões${minhas ? ` (${minhas.length})` : ""}`}
        </button>
        <button onClick={onClose} className="px-4 py-2 rounded text-sm" style={btn(C.panel, C.sub, { border: `1px solid ${C.line}` })}>Fechar</button>
        {!verMinhas && <button onClick={enviar} disabled={st === "enviando" || texto.trim().length < 10} className="ce-bt ce-bt-p px-4 py-2 rounded text-sm font-semibold flex items-center gap-1.5"
          style={btn(C.accent, "#fff", { opacity: st === "enviando" || texto.trim().length < 10 ? 0.5 : 1 })}>
          {st === "enviando" ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar sugestão
        </button>}
      </>}>
      {!verMinhas ? (
        <>
          <p className="text-sm mb-3" style={{ color: C.sub }}>
            Descreva o que você gostaria que o sistema fizesse melhor: o que acontece hoje, o que deveria acontecer e onde.
            {tela ? <> Você está em <b style={{ color: C.text }}>{tela}</b>.</> : null}
          </p>
          <div onDragEnter={ev(() => setSobre((n) => n + 1))} onDragOver={ev(() => {})} onDragLeave={ev(() => setSobre((n) => Math.max(0, n - 1)))}
            onDrop={ev((e) => { setSobre(0); adicionar(e.dataTransfer?.files); })} className="relative rounded-lg"
            style={{ outline: sobre ? `2px dashed ${C.accent}` : "none", outlineOffset: 2 }}>
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} onPaste={colar} autoFocus rows={8} maxLength={4000}
              placeholder="Ex.: na tela de contas a pagar, poder filtrar pelo fornecedor e exportar a lista em Excel… (cole um print com Ctrl+V ou arraste arquivos aqui)"
              className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={{ border: `1px solid ${C.line}`, color: C.text, background: sobre ? C.accentSoft : "#fff", resize: "vertical" }} />
            {sobre > 0 && <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-sm font-semibold" style={{ color: C.accent }}><Upload size={18} className="mr-1.5" /> Solte para anexar</div>}
          </div>
          <div className="flex items-center gap-2 mt-1">
            <label className="flex items-center gap-1 text-xs font-semibold cursor-pointer" style={{ color: C.blue }}>
              <Paperclip size={13} /> Anexar arquivo
              <input type="file" multiple className="hidden" onChange={(e) => { adicionar(e.target.files); e.target.value = ""; }} />
            </label>
            <span className="text-[11px]" style={{ color: C.sub }}>ou arraste aqui · print: Print Screen e Ctrl+V na caixa de texto · até {MAX_ARQ} arquivos de {MAX_MB} MB</span>
            <span className="text-[11px] ml-auto" style={{ color: C.sub }}>{texto.length}/4000</span>
          </div>
          {arqs.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {arqs.map((a, i) => (
                <div key={i} className="relative rounded-lg overflow-hidden flex items-center" style={{ border: `1px solid ${C.line}`, background: C.panel2 }} title={a.nome}>
                  {/^image\//.test(a.mime) ? <img src={a.url} alt={a.nome} className="object-cover" style={{ width: 110, height: 72 }} />
                    : <div className="flex items-center gap-1 px-2 py-2 text-xs" style={{ color: C.navy, maxWidth: 200 }}><FileText size={13} /><span className="truncate">{a.nome}</span></div>}
                  <button onClick={() => setArqs((l) => l.filter((_, k) => k !== i))} title="Tirar" className="absolute top-0.5 right-0.5 rounded-full flex items-center justify-center"
                    style={{ width: 18, height: 18, background: "rgba(0,30,65,.7)", color: "#fff" }}><X size={11} /></button>
                </div>
              ))}
            </div>
          )}
          {st && st !== "enviando" && <div className="text-sm mt-2 px-3 py-2 rounded-lg" style={{ background: st.ok ? C.greenSoft : C.redSoft, color: st.ok ? C.green : C.red }}>{st.msg}</div>}
        </>
      ) : (
        <div className="flex flex-col gap-2">
          {!minhas && <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>}
          {minhas && !minhas.length && <div className="text-sm" style={{ color: C.sub }}>Você ainda não enviou sugestões.</div>}
          {(minhas || []).map((s) => (
            <div key={s.id} className="rounded-lg p-3" style={{ border: `1px solid ${C.line}` }}>
              <div className="flex items-center gap-2 mb-1"><span className="text-xs font-bold" style={{ color: C.sub }}>#{s.id}</span><Chip status={s.status} /><span className="text-[11px] ml-auto" style={{ color: C.sub }}>{dataHora(s.createdAt)}</span></div>
              <div className="text-sm whitespace-pre-wrap" style={{ color: C.text }}>{s.texto}</div>
              <AnexosSugestao user={user} anexos={s.anexos} />
              <ConversaSugestao s={s} user={user} podeResponder onFeito={carregar} />
              {s.resposta && <div className="text-xs mt-2 px-2 py-1.5 rounded" style={{ background: s.status === "RECUSADA" ? C.redSoft : C.greenSoft, color: s.status === "RECUSADA" ? C.red : C.green }}>{s.status === "RECUSADA" ? "Motivo" : "Observação"}: {s.resposta}</div>}
            </div>
          ))}
        </div>
      )}
    </Janela>
  );
}

/* ---------- Desenvolvimento (master) ---------- */
const FILTROS = [["ABERTAS", "Em aberto"], ["NOVA", "Novas"], ["EM_ANALISE", "Em análise"], ["AGUARDANDO", "Aguardando o autor"], ["ACATADA", "Acatadas"], ["RECUSADA", "Recusadas"], ["TODAS", "Todas"]];
const ABERTAS = ["NOVA", "EM_ANALISE", "AGUARDANDO"];

// v1006 — aprofundar: conversa entre quem analisa e o autor
export function ConversaSugestao({ s, user, podeResponder, onFeito }) {
  const conv = Array.isArray(s.conversa) ? s.conversa : [];
  const [t, setT] = useState("");
  const [oc, setOc] = useState(false);
  const [erro, setErro] = useState("");
  const aberta = ABERTAS.includes(s.status);
  const enviar = async () => {
    setOc(true); setErro("");
    try { await api(`/api/sugestoes/${s.id}`, "PATCH", { usuarioId: user.id, acao: "RESPONDER", texto: t }); setT(""); onFeito && onFeito(); } catch (e) { setErro(e.message); }
    setOc(false);
  };
  if (!conv.length && !(podeResponder && aberta && s.status === "AGUARDANDO")) return null;
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      {conv.map((x, k) => (
        <div key={k} className="text-xs rounded-lg px-2.5 py-1.5" style={x.de === "MASTER" ? { background: "#F3E8FF", color: C.text, marginRight: 40 } : { background: C.blueSoft, color: C.text, marginLeft: 40 }}>
          <div className="font-semibold mb-0.5" style={{ color: x.de === "MASTER" ? "#7E3AF2" : C.blue }}>{x.de === "MASTER" ? "❓ " : "💬 "}{x.nome} · {dataHora(x.em)}</div>
          <div className="whitespace-pre-wrap">{x.texto}</div>
        </div>
      ))}
      {podeResponder && aberta && conv.some((x) => x.de === "MASTER") && <div>
        <textarea value={t} onChange={(e) => setT(e.target.value)} rows={2} placeholder="Sua resposta…" className="w-full rounded-lg px-2 py-1.5 text-sm outline-none" style={{ border: `1px solid ${C.line}` }} />
        {erro && <div className="text-xs" style={{ color: C.red }}>{erro}</div>}
        <div className="flex justify-end mt-1"><button onClick={enviar} disabled={oc || t.trim().length < 2} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1" style={btn(C.blue, "#fff", { opacity: oc || t.trim().length < 2 ? 0.5 : 1 })}>{oc ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Responder</button></div>
      </div>}
    </div>
  );
}

export default function Desenvolvimento({ user }) {
  const [l, setL] = useState(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("ABERTAS");
  const [busca, setBusca] = useState("");
  const [acao, setAcao] = useState(null);   // { s, tipo: ACATAR | RECUSAR }
  const [aviso, setAviso] = useState("");
  const carregar = () => api(`/api/sugestoes?u=${user.id}`).then((j) => { setL(j.sugestoes); setErro(""); }).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, []);
  const conta = (k) => (l || []).filter((s) => (k === "TODAS" ? true : k === "ABERTAS" ? ABERTAS.includes(s.status) : s.status === k)).length;
  const lista = (l || []).filter((s) => (filtro === "TODAS" ? true : filtro === "ABERTAS" ? ABERTAS.includes(s.status) : s.status === filtro))
    .filter((s) => !busca || `${s.texto} ${s.usuarioNome} ${s.tela || ""} #${s.id}`.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(busca.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")));
  const simples = async (s, tipo) => {
    try { await api(`/api/sugestoes/${s.id}`, "PATCH", { usuarioId: user.id, acao: tipo }); carregar(); }
    catch (e) { setErro(e.message); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="min-w-[260px]" style={{ maxWidth: 560 }}>   {/* v920 — busca à esquerda */}
          <div className="text-lg font-bold" style={{ color: C.navy }}>Desenvolvimento</div>
          <div className="text-xs" style={{ color: C.sub }}>Sugestões de melhoria dos usuários. Acate depois que a alteração subir, ou recuse com o motivo — o autor recebe mensagem e e-mail.</div>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2.5" style={{ color: C.sub }} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar…" className="rounded-lg pl-8 pr-3 py-2 text-sm outline-none" style={{ border: `1px solid ${C.line}`, width: 220 }} />
        </div>
        <div className="flex-1" />
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        {FILTROS.map(([k, t]) => (
          <button key={k} onClick={() => setFiltro(k)} className="px-3 py-1.5 rounded-lg text-xs font-semibold"
            style={filtro === k ? { background: "#E9EDF3", color: "#001E41" } : { background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>{t} ({conta(k)})</button>
        ))}
      </div>
      {aviso && <div className="p-3 rounded-lg mb-3 text-sm" style={{ background: C.greenSoft, color: C.green }}>{aviso}</div>}
      {erro && <div className="p-3 rounded-lg mb-3 text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {!l && !erro && <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Carregando…</div>}
      {l && !lista.length && <div className="rounded-xl p-8 text-center text-sm" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.sub }}>Nenhuma sugestão aqui.</div>}
      <div className="flex flex-col gap-3">
        {lista.map((s) => (
          <div key={s.id} className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}`, borderLeft: `4px solid ${(ST[s.status] || ST.NOVA)[1]}` }}>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="text-xs font-bold" style={{ color: C.sub }}>#{s.id}</span>
              <Chip status={s.status} />
              <span className="text-sm font-semibold" style={{ color: C.text }}>{s.usuarioNome}</span>
              {s.setor && <span className="text-[11px] px-1.5 py-0.5 rounded" style={{ background: C.panel2, color: C.sub }}>{s.setor}</span>}
              {s.tela && <span className="text-[11px]" style={{ color: C.sub }}>em {s.tela}</span>}
              <span className="text-[11px] ml-auto" style={{ color: C.sub }}>{dataHora(s.createdAt)}</span>
            </div>
            <div className="text-sm whitespace-pre-wrap" style={{ color: C.text }}>{s.texto}</div>
            <AnexosSugestao user={user} anexos={s.anexos} />
            <ConversaSugestao s={s} user={user} podeResponder={s.usuarioId === user.id} onFeito={carregar} />
            {s.resposta && <div className="text-xs mt-2 px-2 py-1.5 rounded" style={{ background: s.status === "RECUSADA" ? C.redSoft : C.greenSoft, color: s.status === "RECUSADA" ? C.red : C.green }}>
              {s.status === "RECUSADA" ? "Motivo da recusa" : "Observação"}: {s.resposta}</div>}
            {s.respondidoEm && <div className="text-[11px] mt-1" style={{ color: C.sub }}>{s.status === "ACATADA" ? "Acatada" : "Recusada"} por {s.respondidoPor} em {dataHora(s.respondidoEm)}</div>}
            <div className="flex flex-wrap gap-2 mt-3">
              {s.status === "NOVA" && <button onClick={() => simples(s, "ANALISE")} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1" style={btn(C.yellowSoft, C.yellow)}><Clock size={13} /> Em análise</button>}
              {ABERTAS.includes(s.status) && <button onClick={() => setAcao({ s, tipo: "APROFUNDAR" })} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1" style={btn("#F3E8FF", "#7E3AF2")}><MessageCircleQuestion size={13} /> Aprofundar</button>}   {/* v1006 */}
              {ABERTAS.includes(s.status) && <>
                <button onClick={() => setAcao({ s, tipo: "ACATAR" })} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1" style={btn(C.green, "#fff")}><CheckCircle2 size={13} /> Acatado</button>
                <button onClick={() => setAcao({ s, tipo: "RECUSAR" })} className="ce-bt ce-bt-p ce-bt-r px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1" style={btn(C.redSoft, C.red)}><XCircle size={13} /> Recusar</button>
              </>}
              {["ACATADA", "RECUSADA"].includes(s.status) && <button onClick={() => simples(s, "REABRIR")} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1" style={btn(C.panel2, C.sub)}><RotateCcw size={13} /> Reabrir</button>}
            </div>
          </div>
        ))}
      </div>
      {acao?.tipo === "APROFUNDAR" && <Aprofundar user={user} s={acao.s} onClose={() => setAcao(null)} onFeito={(m) => { setAcao(null); setAviso(m); setTimeout(() => setAviso(""), 7000); carregar(); }} />}
      {acao && acao.tipo !== "APROFUNDAR" && <Decidir user={user} {...acao} onClose={() => setAcao(null)} onFeito={(m) => { setAcao(null); setAviso(m); setTimeout(() => setAviso(""), 7000); carregar(); }} />}
    </div>
  );
}

// v1006 — perguntas ao autor: vão para a caixa de entrada dele (e e-mail); ele responde por lá ou pela lâmpada
function Aprofundar({ user, s, onClose, onFeito }) {
  const [t, setT] = useState("");
  const [st, setSt] = useState(null);
  const enviar = async () => {
    setSt("enviando");
    try {
      const r = await api(`/api/sugestoes/${s.id}`, "PATCH", { usuarioId: user.id, acao: "APROFUNDAR", texto: t });
      const em = r.avisos?.email === true ? "e-mail enviado" : r.avisos?.email ? `e-mail ${r.avisos.email}` : "autor sem e-mail";
      onFeito(`Perguntas enviadas a ${s.usuarioNome} · ${r.avisos?.mensagem ? "chegou na caixa de entrada" : "a sugestão é sua"} · ${em}.`);
    } catch (e) { setSt(e.message); }
  };
  return (
    <Janela titulo={`Aprofundar a sugestão #${s.id}`} onClose={onClose}
      rodape={<>
        <button onClick={onClose} className="px-4 py-2 rounded text-sm" style={btn(C.panel, C.sub, { border: `1px solid ${C.line}` })}>Cancelar</button>
        <button onClick={enviar} disabled={t.trim().length < 3 || st === "enviando"} className="ce-bt ce-bt-p px-4 py-2 rounded text-sm font-semibold flex items-center gap-1.5" style={btn("#7E3AF2", "#fff", { opacity: t.trim().length < 3 || st === "enviando" ? 0.5 : 1 })}>
          {st === "enviando" ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar perguntas</button>
      </>}>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{s.usuarioNome} · {dataHora(s.createdAt)}</div>
      <div className="text-sm rounded-lg p-3 mb-3 whitespace-pre-wrap" style={{ background: C.panel2, color: C.text }}>{s.texto}</div>
      <ConversaSugestao s={s} user={user} />
      <div className="text-xs mb-1 mt-3" style={{ color: C.sub }}>Perguntas / observações para o autor — ele recebe na caixa de entrada e por e-mail, e responde por lá</div>
      <textarea value={t} onChange={(e) => setT(e.target.value)} rows={4} autoFocus className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={{ border: `1px solid ${C.line}` }} placeholder="Ex.: em qual tela isso acontece? Pode mandar um print do que espera ver?" />
      {typeof st === "string" && st !== "enviando" && <div className="text-sm mt-2" style={{ color: C.red }}>{st}</div>}
    </Janela>
  );
}

function Decidir({ user, s, tipo, onClose, onFeito }) {
  const [resp, setResp] = useState("");
  const [conf, setConf] = useState(false);
  const [st, setSt] = useState(null);
  const acatar = tipo === "ACATAR";
  const pode = acatar ? conf : resp.trim().length >= 5;
  const enviar = async () => {
    setSt("enviando");
    try {
      const r = await api(`/api/sugestoes/${s.id}`, "PATCH", { usuarioId: user.id, acao: tipo, resposta: resp });
      const em = r.avisos?.email === true ? "e-mail enviado" : `e-mail ${r.avisos?.email || "não enviado"}`;
      onFeito(`Sugestão #${s.id} ${acatar ? "acatada" : "recusada"} · ${r.avisos?.mensagem ? "mensagem enviada" : "sem mensagem (é sua)"} · ${em}.`);
    } catch (e) { setSt(e.message); }
  };
  return (
    <Janela titulo={acatar ? `Acatar a sugestão #${s.id}` : `Recusar a sugestão #${s.id}`} onClose={onClose}
      rodape={<>
        <button onClick={onClose} className="px-4 py-2 rounded text-sm" style={btn(C.panel, C.sub, { border: `1px solid ${C.line}` })}>Cancelar</button>
        <button onClick={enviar} disabled={!pode || st === "enviando"} className="ce-bt ce-bt-p px-4 py-2 rounded text-sm font-semibold flex items-center gap-1.5"
          style={btn(acatar ? C.green : C.red, "#fff", { opacity: !pode || st === "enviando" ? 0.5 : 1 })}>
          {st === "enviando" ? <Loader2 size={14} className="animate-spin" /> : acatar ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
          {acatar ? "Confirmar acatamento" : "Recusar e avisar"}
        </button>
      </>}>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{s.usuarioNome} · {dataHora(s.createdAt)}</div>
      <div className="text-sm rounded-lg p-3 mb-4 whitespace-pre-wrap" style={{ background: C.panel2, color: C.text }}>{s.texto}</div>
      {acatar ? (
        <>
          <label className="flex items-start gap-2 text-sm mb-3" style={{ color: C.text }}>
            <input type="checkbox" checked={conf} onChange={(e) => setConf(e.target.checked)} className="mt-1" />
            <span>A alteração <b>já subiu</b> para o sistema. O autor vai receber uma mensagem e um e-mail avisando que a sugestão foi acatada.</span>
          </label>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Observação para o autor (opcional)</div>
          <textarea value={resp} onChange={(e) => setResp(e.target.value)} rows={3} className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={{ border: `1px solid ${C.line}` }}
            placeholder="Ex.: ficou na tela de contas a pagar, botão Exportar." />
        </>
      ) : (
        <>
          <div className="text-xs mb-1" style={{ color: C.sub }}>Justificativa da recusa (obrigatória — o autor recebe por mensagem e e-mail)</div>
          <textarea value={resp} onChange={(e) => setResp(e.target.value)} rows={4} autoFocus className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={{ border: `1px solid ${C.line}` }} />
        </>
      )}
      {typeof st === "string" && st !== "enviando" && <div className="text-sm mt-2" style={{ color: C.red }}>{st}</div>}
    </Janela>
  );
}
