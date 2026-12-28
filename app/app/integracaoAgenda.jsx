"use client";
// Integrações → Agenda: token individual e documentação da API das tarefas (/api/agenda/tarefas)
// Integrações → Rotas usa a mesma tela, com props (base, textos): /api/rotas/tokens
import React, { useEffect, useState } from "react";
import { KeyRound, Copy, Loader2, CheckCircle2, Trash2 } from "lucide-react";
import { alerta, confirmar } from "./dialogo";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", accent: "#FF6B1A", green: "#12A150", red: "#D92D20" };
const COR = { GET: ["#EAF2FC", "#2E7CD6"], POST: ["#FFF0E6", "#FF6B1A"], PATCH: ["#F3E8FF", "#7E3AF2"], DELETE: ["#FDECEA", "#D92D20"] };
const quando = (d) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "nunca");
const inp = { background: C.panel, color: C.text, border: `1px solid ${C.line}` };

const TXT_AGENDA = { base: "/api/agenda/tokens", titulo: "Meus tokens da agenda", campos: "Campos da tarefa (criar e editar)", alvo: "tarefa",
  intro: <>Deixa um agente externo (ex.: Muse) ler, criar, editar, concluir e apagar as <b>suas</b> tarefas. O token vai no cabeçalho <code>x-api-key</code> e age em seu nome.</> };
export default function IntegracaoAgenda({ user, txt = TXT_AGENDA }) {
  const [d, setD] = useState(null);
  const [novo, setNovo] = useState("");
  const [nome, setNome] = useState(txt.nome || "Muse");
  const [perm, setPerm] = useState({});
  const [senha, setSenha] = useState("");
  const [oc, setOc] = useState(false);
  const [copiado, setCopiado] = useState("");
  const api = (method = "GET", body) => fetch(txt.base, { method, cache: "no-store", headers: { "content-type": "application/json", "x-usuario-id": String(user?.id || "") }, ...(body ? { body: JSON.stringify(body) } : {}) })
    .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Erro."); return j; });
  useEffect(() => { api().then(setD).catch((e) => setD({ erro: e.message })); }, []);
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const copiar = (txt, k) => { navigator.clipboard?.writeText(txt); setCopiado(k); setTimeout(() => setCopiado(""), 1500); };
  const gerar = async (e) => {
    e.preventDefault(); setOc(true);
    try { const r = await api("POST", { nome, senha, ...perm }); setD(r); setNovo(r.token); } catch (x) { alerta(x.message); }
    setSenha(""); setOc(false);
  };
  const revogar = async (t) => {
    if (!(await confirmar(`Revogar o token "${t.nome}"? Quem usa ele perde o acesso na hora.`))) return;
    try { setD(await api("DELETE", { id: t.id })); setNovo(""); } catch (x) { alerta(x.message); }
  };
  if (!d) return <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Carregando…</div>;
  if (d.erro) return <div className="text-sm" style={{ color: C.red }}>{d.erro}</div>;
  const caixa = "rounded-xl overflow-hidden mb-4", cx = { background: C.panel, border: `1px solid ${C.line}` };
  const Tit = ({ children }) => <div className="px-4 py-2 text-xs font-semibold" style={{ background: C.panel2, color: C.sub }}>{children}</div>;
  const exemplo = (e) => `curl ${e.metodo === "GET" ? "" : `-X ${e.metodo} `}"${origem}${e.caminho}${e.query || ""}" \\\n  -H "x-api-key: SEU_TOKEN"${e.corpo ? ` \\\n  -H "content-type: application/json" \\\n  -d '${JSON.stringify(e.corpo)}'` : ""}`;
  return (
    <div className="max-w-4xl">
      <div className="text-sm mb-4" style={{ color: C.sub }}>{txt.intro} Endereço base: <b>{origem}</b></div>
      {d.podeMontar === false && <div className="text-xs mb-4 px-3 py-2 rounded" style={{ background: "#FFF4CC", color: "#6B4D00" }}>Seu usuário não monta rotas: com o seu token, o agente lê, cria, edita e cancela demandas, mas não monta rota nem conclui/reabre.</div>}
      <div className="rounded-xl p-4 mb-4" style={cx}>
        <div className="flex items-center gap-2 mb-2"><KeyRound size={16} style={{ color: C.accent }} /><span className="font-semibold" style={{ color: C.navy }}>{txt.titulo}</span></div>
        {novo && <div className="rounded-lg p-3 mb-3" style={{ background: "#E3F5EA" }}>
          <div className="text-xs mb-1" style={{ color: "#1E7A45" }}><b>Copie agora:</b> o token só aparece desta vez. Ele vale como senha.</div>
          <div className="flex items-center gap-2 flex-wrap"><code className="flex-1 min-w-[240px] text-sm break-all" style={{ color: C.text }}>{novo}</code>
            <button onClick={() => copiar(novo, "tk")} className="ce-bt ce-bt-p px-3 py-2 rounded text-sm font-semibold flex items-center gap-1" style={{ background: C.accent, color: "#fff" }}>{copiado === "tk" ? <CheckCircle2 size={14} /> : <Copy size={14} />} {copiado === "tk" ? "Copiado" : "Copiar token"}</button></div>
        </div>}
        {d.tokens.map((t) => (
          <div key={t.id} className="flex items-center gap-3 py-2 text-sm flex-wrap" style={{ borderTop: `1px solid ${C.line}` }}>
            <b style={{ color: C.text }}>{t.nome}</b><code className="text-xs" style={{ color: C.sub }}>{t.mascara}</code>{t.permissoes && <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: C.panel2, color: C.navy }}>{t.permissoes}</span>}
            <span className="flex-1 text-xs" style={{ color: C.sub }}>criado em {quando(t.criadoEm)} · último uso: {quando(t.usadoEm)}</span>
            <button onClick={() => revogar(t)} className="ce-bt ce-bt-r px-2 py-1 rounded text-xs flex items-center gap-1" style={{ border: `1px solid ${C.red}`, color: C.red }}><Trash2 size={12} /> Revogar</button>
          </div>))}
        {!d.tokens.length && <div className="text-sm" style={{ color: C.sub }}>Nenhum token ativo.</div>}
        <form onSubmit={gerar} className="flex items-end gap-2 flex-wrap mt-3 pt-3" style={{ borderTop: `1px solid ${C.line}` }}>
          <label className="text-xs" style={{ color: C.sub }}>Quem vai usar<input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} className="block mt-1 px-2 py-2 rounded text-sm outline-none" style={inp} /></label>
          <label className="text-xs" style={{ color: C.sub }}>Sua senha do ERP<input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} className="block mt-1 px-2 py-2 rounded text-sm outline-none" style={inp} /></label>
          {(txt.perms || []).length > 0 && <div className="w-full order-first mb-1 text-sm" style={{ color: C.text }}>
            <div className="text-xs mb-1" style={{ color: C.sub }}>Permissões da chave (ler já vem incluído)</div>
            {txt.perms.map(([k, t]) => <label key={k} className="flex items-center gap-2 py-0.5"><input type="checkbox" checked={!!perm[k]} onChange={(e) => setPerm({ ...perm, [k]: e.target.checked })} /> {t}</label>)}
          </div>}
          <button disabled={oc || !senha} className="ce-bt ce-bt-p px-3 py-2 rounded text-sm font-semibold flex items-center gap-1" style={{ background: C.accent, color: "#fff", opacity: oc || !senha ? 0.5 : 1 }}>{oc && <Loader2 size={14} className="animate-spin" />} Gerar token</button>
        </form>
      </div>
      <div className={caixa} style={cx}><Tit>Endereços</Tit>
        {d.endpoints.map((e) => (
          <div key={e.metodo + e.caminho} className="px-4 py-2.5 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
            <div className="flex items-start gap-3">
              <span className="text-[11px] font-bold px-1.5 py-0.5 rounded mt-0.5" style={{ background: COR[e.metodo][0], color: COR[e.metodo][1] }}>{e.metodo}</span>
              <div className="flex-1 min-w-0"><code className="break-all" style={{ color: C.navy }}>{e.caminho}</code><div className="text-xs" style={{ color: C.sub }}>{e.desc}</div></div>
              <button onClick={() => copiar(exemplo(e), e.metodo)} title="Copiar exemplo" className="p-1" style={{ color: copiado === e.metodo ? C.green : C.sub }}>{copiado === e.metodo ? <CheckCircle2 size={14} /> : <Copy size={14} />}</button>
            </div>
            <pre className="text-[11px] mt-2 p-2 rounded overflow-x-auto" style={{ background: C.panel2, color: C.text }}>{exemplo(e)}</pre>
          </div>))}
      </div>
      <div className={caixa} style={cx}><Tit>{txt.campos}</Tit>
        {d.campos.map(([k, t]) => <div key={k} className="flex gap-3 px-4 py-1.5 text-xs" style={{ borderTop: `1px solid ${C.line}` }}><code className="shrink-0" style={{ color: C.navy, width: 120 }}>{k}</code><span style={{ color: C.sub }}>{t}</span></div>)}
      </div>
      <div className={caixa} style={cx}><Tit>Últimas ações pela API</Tit>
        {d.acoes.map((a) => <div key={a.id} className="px-4 py-1.5 text-xs" style={{ borderTop: `1px solid ${C.line}`, color: C.text }}>{quando(a.em)} · <b>{a.acao}</b>{a.alvo ?? (a.tarefaId ? ` a ${txt.alvo} #${a.tarefaId}` : "")} · token {a.tokenNome}</div>)}
        {!d.acoes.length && <div className="px-4 py-2 text-xs" style={{ color: C.sub }}>Nenhuma ainda.</div>}
      </div>
    </div>
  );
}
