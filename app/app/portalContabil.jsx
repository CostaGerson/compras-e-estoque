"use client";
// v1736 — Portal da contabilidade (Onvio): acesso cifrado, leitura diária das guias e o que cada uma fez no contas a pagar
import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, RefreshCw, Trash2, Upload } from "lucide-react";
import { THEAD } from "./listaPadrao";
import { confirmar } from "./dialogo";

const C = {
  panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", accent: "#FF6B1A",
  green: "#12A150", blue: "#2E7CD6", yellow: "#C08401", red: "#D92D20", redSoft: "#FDECEA",
};

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const hora = (s) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const SIT = {
  SEM_ACESSO: ["Sem acesso cadastrado", "yellow"], PRONTO: ["Acesso salvo, ainda não lido", "blue"], OK: ["Leitura em dia", "green"], CODIGO: ["Aguardando código de verificação", "yellow"],
  SENHA: ["Usuário ou senha recusados", "red"], CAPTCHA: ["Portal pediu verificação humana", "red"], MFA: ["Portal pediu verificação no celular", "red"], ERRO: ["Não consegui ler", "red"], SESSAO: ["Sessão vencida", "yellow"],
};
const RES = { CONFERE: ["Confere", "green"], CORRIGIDA: ["Conta corrigida", "blue"], CRIADA: ["Conta criada", "blue"], CONFERIR: ["Conferir", "red"], PAGA_CONFERE: ["Paga, confere", "green"], PAGA_DIFERENTE: ["Paga com diferença", "red"], NEGOCIADA: ["Anterior à negociação", "sub"], NAO_LIDA: ["Não lida", "red"], PARCELAMENTO: ["Parcelamento", "sub"], FOLHA: ["Entra pelo RH", "sub"] };
const Chip = ({ x }) => (x ? <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap" style={{ color: C[x[1]] || C.sub, border: `1px solid ${C[x[1]] || C.line}` }}>{x[0]}</span> : null);

export default function PortalContabil({ user }) {
  const [d, setD] = useState(null);
  const [usuario, setUsuario] = useState(""), [senha, setSenha] = useState(""), [codigo, setCodigo] = useState(""), [senhaErp, setSenhaErp] = useState("");
  const [st, setSt] = useState(""), [erro, setErro] = useState(""), [msg, setMsg] = useState("");
  const arq = useRef(null);
  const receber = (j) => setD(j);
  useEffect(() => { fetch(`/api/fin/portal-contabil?u=${user.id}`).then((r) => r.json()).then((j) => (j.error ? setErro(j.error) : receber(j))).catch(() => setErro("Não consegui abrir.")); }, []);
  const acao = async (a, extra = {}) => {
    setSt(a); setErro(""); setMsg("");
    try {
      const r = await fetch("/api/fin/portal-contabil", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: a, ...extra }) });
      const j = await r.json().catch(() => ({ error: "O servidor não respondeu." }));
      if (j.docs) receber(j);
      if (!r.ok) { setErro(j.error || "Erro."); return false; }
      if (a === "SALVAR") { setSenha(""); setUsuario(""); setSenhaErp(""); setMsg("Acesso salvo."); }
      if (a === "LER") { setCodigo(""); setMsg(j.ultimo?.novos ? `${j.ultimo.novos} documento(s) novo(s) lido(s).` : "Nenhuma guia nova."); }
      if (a === "ENVIAR") setMsg(j.envio?.fora?.length ? j.envio.fora.map((f) => `${f.nome}: ${f.motivo}`).join(" · ") : `${j.envio?.grupos?.length || 0} conta(s) conferida(s).`);
      return true;
    } catch { setErro("Falha de conexão."); return false; } finally { setSt(""); }
  };
  const salvar = async () => { if (await acao("SALVAR", { usuario, senha, senhaErp })) acao("LER"); };
  const [copiado, setCopiado] = useState(false);
  const copiarScript = async () => {
    setErro("");
    try {
      const r = await fetch("/api/fin/portal-contabil", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "SCRIPT", senhaErp }) });
      const j = await r.json(); if (!r.ok) return setErro(j.error || "Erro.");
      await navigator.clipboard.writeText(j.script); setCopiado(true); setTimeout(() => setCopiado(false), 3000);
    } catch { setErro("Não consegui copiar o script."); }
  };
  const enviar = async (fs) => {
    const l = await Promise.all([...fs].map((f) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok({ nome: f.name, conteudo: r.result }); r.readAsDataURL(f); })));
    if (arq.current) arq.current.value = "";
    if (l.length) acao("ENVIAR", { arquivos: l });
  };
  if (!d) return <div className="text-sm" style={{ color: erro ? C.red : C.sub }}>{erro || "Carregando…"}</div>;
  const cx = { background: C.panel, border: `1px solid ${C.line}` }, inp = { border: `1px solid ${C.line}`, background: C.panel, color: C.text };
  const btn = "flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-60";
  const criticas = Object.values(d.contas || {}).filter((t) => /GUIAS DA CONTABILIDADE: |HONORÁRIOS: /.test(t.critica || ""));
  return (
    <div>
      <div className="grid gap-4 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
        <div className="rounded-xl p-4" style={cx}>
          <div className="text-sm font-bold mb-3 flex items-center gap-2" style={{ color: C.navy }}><KeyRound size={16} /> Acesso ao portal Onvio</div>
          {d.podeAcesso ? (
            <form onSubmit={(e) => { e.preventDefault(); salvar(); }} autoComplete="off">
              <label className="block text-xs mb-1" style={{ color: C.sub }} htmlFor="pc-u">Usuário (e-mail)</label>
              <input id="pc-u" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="off" placeholder={d.usuario ? `${d.usuario} (digite só para trocar)` : ""} className="w-full px-3 py-2 rounded-lg text-sm mb-2" style={inp} />
              <label className="block text-xs mb-1" style={{ color: C.sub }} htmlFor="pc-s">Senha</label>
              <input id="pc-s" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" placeholder={d.temSenha ? "Salva — digite só para trocar" : ""} className="w-full px-3 py-2 rounded-lg text-sm mb-3" style={inp} />
              <label className="block text-xs mb-1" style={{ color: C.sub }} htmlFor="pc-e">Sua senha do ERP (para confirmar)</label>
              <input id="pc-e" type="password" value={senhaErp} onChange={(e) => setSenhaErp(e.target.value)} autoComplete="current-password" className="w-full px-3 py-2 rounded-lg text-sm mb-3" style={inp} />
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={!!st || !senhaErp || (!usuario.trim() && !d.usuario) || (!senha && !d.temSenha)} className={`ce-bt ce-bt-p ${btn}`} style={{ background: C.accent, color: "#fff" }}>{st === "SALVAR" && <Loader2 size={14} className="animate-spin" />} Salvar e testar</button>
                {d.temSenha && <button type="button" disabled={!!st || !senhaErp} onClick={async () => { if (await confirmar("Apagar o acesso ao portal? A leitura diária para.")) acao("APAGAR", { senhaErp }); }} className={btn} style={{ border: `1px solid ${C.line}`, color: C.red }}><Trash2 size={14} /> Apagar</button>}
              </div>
              <div className="text-xs mt-3" style={{ color: C.sub }}>A senha fica criptografada e não aparece mais na tela.{d.salvoEm ? ` Salva em ${hora(d.salvoEm)} por ${d.salvoPor || "—"}.` : ""}</div>
            </form>
          ) : <div className="text-sm" style={{ color: C.sub }}>Só o master cadastra o acesso.</div>}
        </div>
        <div className="rounded-xl p-4" style={cx}>
          <div className="text-sm font-bold mb-3" style={{ color: C.navy }}>Leitura diária</div>
          <div className="mb-2"><Chip x={SIT[d.situacao] || [d.situacao, "sub"]} /></div>
          {d.mensagem && <div className="text-sm mb-2" style={{ color: C.red }}>{d.mensagem}</div>}
          <div className="text-xs mb-3" style={{ color: C.sub }}>Última leitura completa: {hora(d.ultimaOk)}. Roda todo dia a partir das 7h em Fiscal › Apurações e nos boletos de honorários. Parcelamentos da negociação não são alterados.</div>
          {d.podeAcesso && d.situacao === "CODIGO" && d.emailAtivo && <div className="text-sm mb-3" style={{ color: C.blue }}>O código está sendo buscado no e-mail da Meridian (leva até 2 minutos). Se preferir, digite abaixo.</div>}
          {d.podeAcesso && d.situacao === "CODIGO" && (
            <form className="flex flex-wrap gap-2 mb-3 items-end" onSubmit={(e) => { e.preventDefault(); acao("LER", { codigo }); }}>
              <div><label className="block text-xs mb-1" style={{ color: C.sub }} htmlFor="pc-c">Código de verificação</label>
                <input id="pc-c" value={codigo} onChange={(e) => setCodigo(e.target.value)} inputMode="numeric" autoComplete="one-time-code" className="px-3 py-2 rounded-lg text-sm" style={{ ...inp, width: 150 }} /></div>
              <button type="submit" disabled={!!st || codigo.length < 4} className={`ce-bt ce-bt-p ${btn}`} style={{ background: C.accent, color: "#fff" }}>Confirmar código</button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            {d.podeAcesso && d.temSenha && <button disabled={!!st} onClick={() => acao("LER")} className={`ce-bt ce-bt-p ${btn}`} style={{ border: `1px solid ${C.accent}`, color: C.accent }}>{st === "LER" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} {st === "LER" ? "Lendo o portal…" : "Ler agora"}</button>}
            <button disabled={!!st} onClick={() => arq.current?.click()} className={btn} style={{ border: `1px solid ${C.line}`, color: C.text }}>{st === "ENVIAR" ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Enviar guias em PDF</button>
            <input ref={arq} type="file" accept="application/pdf" multiple className="hidden" onChange={(e) => enviar(e.target.files)} />
          </div>
          {msg && <div className="text-sm mt-3 flex items-center gap-1.5" style={{ color: C.green }}><CheckCircle2 size={14} /> {msg}</div>}
          {erro && <div className="text-sm mt-3" style={{ color: C.red }}>{erro}</div>}
        </div>
      </div>
      {d.podeAcesso && d.temSenha && (
        <div className="rounded-xl p-4 mb-4" style={cx}>
          <div className="flex flex-wrap items-center gap-2 mb-2"><b className="text-sm" style={{ color: C.navy }}>Código pelo e-mail da Meridian</b><Chip x={d.emailAtivo ? ["Ligado", "green"] : d.emailVistoEm ? ["Parado", "red"] : ["Não instalado", "yellow"]} />{d.emailVistoEm && <span className="text-xs" style={{ color: C.sub }}>último contato {hora(d.emailVistoEm)}</span>}</div>
          {!d.emailAtivo && <ol className="text-sm mb-3 pl-5" style={{ listStyle: "decimal", color: C.text }}>
            <li>Digite sua senha do ERP acima e clique em <b>Copiar script</b>.</li>
            <li>Logado em contato@meridianpro.com.br, abra <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: C.blue }}>um projeto novo do Apps Script</a>, apague o que estiver lá e cole.</li>
            <li>Salve, escolha a função <b>instalar</b>, clique em Executar e autorize.</li>
          </ol>}
          <button disabled={!!st || !senhaErp} onClick={copiarScript} className={`ce-bt ce-bt-p ${btn}`} style={{ border: `1px solid ${C.accent}`, color: C.accent }}>{copiado ? "Copiado" : "Copiar script"}</button>
          <div className="text-xs mt-2" style={{ color: C.sub }}>O script só procura a mensagem da Thomson Reuters quando há login esperando, e envia apenas os 6 dígitos. O ERP não guarda a senha do e-mail.</div>
        </div>
      )}
      {criticas.map((t) => (
        <div key={t.id} className="rounded-xl p-3 mb-2 text-sm flex gap-2" style={{ background: C.redSoft, border: `1px solid ${C.red}55` }}>
          <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: C.red }} />
          <div><b>{t.titulo}</b> · {brl(t.valor)} · vence {dBR(t.vencimento)}<div>{t.critica.split(" ‖ ").find((x) => /^(GUIAS DA CONTABILIDADE|HONORÁRIOS): /.test(x)).replace(/^[^:]+: /, "")}</div></div>
        </div>
      ))}
      <div className="rounded-xl overflow-x-auto mt-4" style={cx}>
        <table className="w-full text-sm">
          <thead className="text-xs" style={THEAD}><tr>{["Guia", "Apuração", "Vencimento", "Valor", "Conta no ERP", "Resultado"].map((h, i) => <th key={h} className={`px-3 py-2 font-semibold ${i === 3 ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
          <tbody>
            {!d.docs.length && <tr><td colSpan={6} className="p-4" style={{ color: C.sub }}>Nenhuma guia lida ainda.</td></tr>}
            {d.docs.map((g) => (
              <tr key={g.id} style={{ borderTop: `1px solid ${C.line}` }}>
                <td className="px-3 py-2"><div className="font-medium">{g.descricao || g.nome}</div><div className="text-xs" style={{ color: C.sub }}>{[g.esfera, g.nome].filter(Boolean).join(" · ")}</div></td>
                <td className="px-3 py-2 whitespace-nowrap">{g.apuracao ? g.apuracao.split("-").reverse().join("/") : "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap">{dBR(g.vencimento)}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap">{g.valor != null ? brl(g.valor) : "—"}</td>
                <td className="px-3 py-2">{g.tituloId ? `#${g.tituloId} ${d.contas[g.tituloId]?.titulo || ""}` : "—"}</td>
                <td className="px-3 py-2"><Chip x={RES[g.resultado] || RES[g.tipo]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
