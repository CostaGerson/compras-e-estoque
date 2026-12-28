"use client";
// v1737 — Financeiro › Portais e senhas: link, usuário e senha de cada portal onde ficam as contas do mês
import React, { useEffect, useState } from "react";
import { Copy, ExternalLink, Eye, EyeOff, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { THEAD } from "./listaPadrao";
import { confirmar } from "./dialogo";

const C = { panel: "#FFFFFF", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", accent: "#FF6B1A", green: "#12A150", blue: "#2E7CD6", yellow: "#C08401", red: "#D92D20" };
const cx = { background: C.panel, border: `1px solid ${C.line}` }, inp = { border: `1px solid ${C.line}`, background: C.panel, color: C.text };
const VAZIO = { id: null, nome: "", url: "", usuario: "", senha: "", buscar: "", dia: "", recorrenciaId: "", observacao: "", ativo: true };
const Campo = ({ rot, id, children, largo }) => <div className={largo ? "sm:col-span-2" : ""}><label className="block text-xs mb-1" style={{ color: C.sub }} htmlFor={id}>{rot}</label>{children}</div>;
const Chip = ({ t, cor }) => <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap" style={{ color: cor, border: `1px solid ${cor}` }}>{t}</span>;
const Link = ({ url }) => (url ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline" style={{ color: C.blue }}>{new URL(url).hostname.replace(/^www\./, "")} <ExternalLink size={12} /></a> : <span style={{ color: C.sub }}>sem link</span>);

export default function Portais({ user, abrirOnvio }) {
  const [d, setD] = useState(null), [chave, setChave] = useState(""), [dig, setDig] = useState(""), [f, setF] = useState(null), [ver, setVer] = useState({}), [erro, setErro] = useState(""), [st, setSt] = useState(false), [copiado, setCopiado] = useState("");
  useEffect(() => { fetch(`/api/fin/portais?u=${user.id}`).then((r) => r.json()).then((j) => (j.error ? setErro(j.error) : setD(j))).catch(() => setErro("Não consegui abrir.")); }, []);
  const chamar = async (corpo) => {
    setErro(""); setSt(true);
    try {
      const r = await fetch("/api/fin/portais", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, senhaErp: chave || dig, ...corpo }) });
      const j = await r.json().catch(() => ({ error: "O servidor não respondeu." }));
      if (!r.ok) { setErro(j.error || "Erro."); return null; }
      if (j.portais) setD(j);
      return j;
    } catch { setErro("Falha de conexão."); return null; } finally { setSt(false); }
  };
  const abrir = async (e) => { e.preventDefault(); const j = await chamar({ acao: "ABRIR" }); if (j) { setChave(dig); } setDig(""); };
  const salvar = async (e) => { e.preventDefault(); if (await chamar({ acao: "SALVAR", ...f })) { setF(null); setVer({}); } };
  const pegar = async (p) => ver[p.id] ?? (await chamar({ acao: "SENHA", id: p.id }))?.senha ?? null;
  const mostrar = async (p) => { if (ver[p.id]) return setVer(({ [p.id]: _, ...r }) => r); const s = await pegar(p); if (s) setVer((v) => ({ ...v, [p.id]: s })); };
  const copiar = async (k, t) => { if (!t) return; await navigator.clipboard?.writeText(t).catch(() => null); setCopiado(k); setTimeout(() => setCopiado(""), 1500); };
  if (!d) return <div className="text-sm" style={{ color: erro ? C.red : C.sub }}>{erro || "Carregando…"}</div>;
  const m = d.master && !!chave, set = (k) => (e) => setF({ ...f, [k]: e.target.value }), ic = "p-1.5 rounded";
  const sugerir = (r) => setF({ ...VAZIO, nome: r.parceiro, recorrenciaId: r.id, dia: r.diaVencimento ? Math.max(1, r.diaVencimento - 5) : "", buscar: "Boleto / fatura do mês" });
  const linhas = [{ onvio: true, id: "onvio", nome: "ONVIO · CONTABILIDADE", url: "https://onvio.com.br/clientcenter/pt/", usuario: d.onvio.usuario, temSenha: d.onvio.temSenha, buscar: "Guias federais, estaduais e municipais; boleto de honorários", conta: "Tributos sobre vendas, IRPJ/CSLL, ISSQN, Contabilidade", ativo: true }, ...d.portais];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="text-sm flex-1" style={{ color: C.sub, minWidth: 220 }}>Portais onde ficam as contas do mês. As senhas são criptografadas; só o master vê, e cada consulta fica registrada.</div>
        {m && <button onClick={() => { setErro(""); setF({ ...VAZIO }); }} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}><Plus size={15} /> Novo portal</button>}
      </div>
      {d.master && !chave && (
        <form onSubmit={abrir} className="rounded-xl p-4 mb-4 flex flex-wrap items-end gap-3" style={cx}>
          <div><label className="block text-xs mb-1" style={{ color: C.sub }} htmlFor="pt-erp">Sua senha do ERP, para ver e editar os acessos</label><input id="pt-erp" type="password" autoComplete="current-password" value={dig} onChange={(e) => setDig(e.target.value)} className="px-3 py-2 rounded-lg text-sm" style={{ ...inp, width: 240 }} /></div>
          <button type="submit" disabled={st || !dig} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-60" style={{ background: C.accent, color: "#fff" }}>{st && <Loader2 size={14} className="animate-spin" />} Abrir</button>
        </form>
      )}
      {f && (
        <form onSubmit={salvar} autoComplete="off" className="rounded-xl p-4 mb-4" style={cx}>
          <div className="flex items-center justify-between mb-3"><b className="text-sm" style={{ color: C.navy }}>{f.id ? "Editar portal" : "Novo portal"}</b><button type="button" onClick={() => setF(null)} aria-label="Fechar" style={{ color: C.sub }}><X size={16} /></button></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rot="Nome" id="pt-n"><input id="pt-n" autoFocus value={f.nome} onChange={set("nome")} placeholder="EX.: COPASA" className="w-full px-3 py-2 rounded-lg text-sm uppercase" style={inp} /></Campo>
            <Campo rot="Link de acesso" id="pt-l"><input id="pt-l" value={f.url || ""} onChange={set("url")} placeholder="https://" className="w-full px-3 py-2 rounded-lg text-sm" style={inp} /></Campo>
            <Campo rot="Usuário" id="pt-u"><input id="pt-u" value={f.usuario || ""} onChange={set("usuario")} autoComplete="off" className="w-full px-3 py-2 rounded-lg text-sm" style={inp} /></Campo>
            <Campo rot="Senha" id="pt-s"><input id="pt-s" type="password" value={f.senha || ""} onChange={set("senha")} autoComplete="new-password" placeholder={f.temSenha ? "Salva — digite só para trocar" : ""} className="w-full px-3 py-2 rounded-lg text-sm" style={inp} /></Campo>
            <Campo rot="O que buscar" id="pt-b"><input id="pt-b" value={f.buscar || ""} onChange={set("buscar")} placeholder="Ex.: 2ª via do boleto do mês" className="w-full px-3 py-2 rounded-lg text-sm" style={inp} /></Campo>
            <Campo rot="Dia em que a conta fica disponível" id="pt-d"><input id="pt-d" type="number" min="1" max="31" value={f.dia || ""} onChange={set("dia")} className="w-full px-3 py-2 rounded-lg text-sm" style={inp} /></Campo>
            <Campo rot="Conta recorrente que ele alimenta" id="pt-r" largo><select id="pt-r" value={f.recorrenciaId || ""} onChange={set("recorrenciaId")} className="w-full px-3 py-2 rounded-lg text-sm" style={inp}><option value="">Nenhuma</option>{d.recorrencias.map((r) => <option key={r.id} value={r.id}>{r.titulo} · {r.parceiro} · dia {r.diaVencimento}</option>)}</select></Campo>
            <Campo rot="Observação" id="pt-o" largo><input id="pt-o" value={f.observacao || ""} onChange={set("observacao")} placeholder="Ex.: pede código no celular do Igor" className="w-full px-3 py-2 rounded-lg text-sm" style={inp} /></Campo>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-4">
            <button type="submit" disabled={st || !f.nome.trim()} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-60" style={{ background: C.accent, color: "#fff" }}>{st && <Loader2 size={14} className="animate-spin" />} Salvar</button>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.ativo !== false} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo</label>
          </div>
        </form>
      )}
      {erro && <div className="text-sm mb-3" style={{ color: C.red }}>{erro}</div>}
      <div className="rounded-xl overflow-x-auto" style={cx}>
        <table className="w-full text-sm">
          <thead className="text-xs" style={THEAD}><tr>{["Portal", "Usuário", "Senha", "O que buscar", "Conta no ERP", "Leitura", ""].map((h, i) => <th key={i} className="px-3 py-2 text-left font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {linhas.map((p) => (
              <tr key={p.id} style={{ borderTop: `1px solid ${C.line}`, opacity: p.ativo ? 1 : 0.55 }}>
                <td className="px-3 py-2.5"><div className="font-semibold">{p.nome}</div><div className="text-xs"><Link url={p.url} /></div></td>
                <td className="px-3 py-2.5">{!m ? <span style={{ color: C.sub }}>{d.master ? "••••••" : "só o master"}</span> : p.usuario ? <span className="inline-flex items-center gap-1 break-all">{p.usuario}<button onClick={() => copiar(`u${p.id}`, p.usuario)} title="Copiar usuário" className={ic} style={{ color: copiado === `u${p.id}` ? C.green : C.sub }}><Copy size={13} /></button></span> : "—"}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{!p.temSenha ? <span style={{ color: C.yellow }}>não salva</span> : <span className="inline-flex items-center"><span className="font-mono mr-1">{ver[p.id] || "••••••"}</span>
                  {m && !p.onvio && <><button onClick={() => mostrar(p)} title={ver[p.id] ? "Esconder" : "Ver senha"} className={ic} style={{ color: C.sub }}>{ver[p.id] ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                    <button onClick={async () => copiar(`s${p.id}`, await pegar(p))} title="Copiar senha" className={ic} style={{ color: copiado === `s${p.id}` ? C.green : C.sub }}><Copy size={13} /></button></>}</span>}</td>
                <td className="px-3 py-2.5">{p.buscar || "—"}{p.dia ? <div className="text-xs" style={{ color: C.sub }}>a partir do dia {p.dia}</div> : null}{p.observacao ? <div className="text-xs" style={{ color: C.sub }}>{p.observacao}</div> : null}</td>
                <td className="px-3 py-2.5">{p.conta || "—"}</td>
                <td className="px-3 py-2.5">{!p.onvio ? <Chip t="Só registrado" cor={C.sub} /> : d.onvio.situacao === "OK" ? <Chip t="Diária" cor={C.green} /> : <Chip t={d.onvio.temSenha ? "Conferir acesso" : "Falta o acesso"} cor={C.yellow} />}</td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {p.onvio ? <button onClick={abrirOnvio} className="ce-bt ce-bt-p inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg" style={{ border: `1px solid ${C.accent}`, color: C.accent }}><RefreshCw size={12} /> Abrir</button>
                    : m && <><button onClick={() => { setErro(""); setF({ ...VAZIO, ...p, senha: "" }); }} title="Editar" className={ic} style={{ color: C.sub }}><Pencil size={14} /></button>
                      <button onClick={async () => { if (await confirmar(`Excluir o portal "${p.nome}" e a senha salva?`)) chamar({ acao: "EXCLUIR", id: p.id }); }} title="Excluir" className={ic} style={{ color: C.sub }}><Trash2 size={14} /></button></>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {m && d.sugestoes.length > 0 && (
        <div className="mt-4">
          <div className="text-xs font-semibold mb-2" style={{ color: C.sub }}>Contas recorrentes ainda sem portal — clique para cadastrar</div>
          <div className="flex flex-wrap gap-2">{d.sugestoes.map((r) => <button key={r.id} onClick={() => { sugerir(r); window.scrollTo?.({ top: 0 }); }} className="text-xs px-3 py-1.5 rounded-full" style={{ ...cx, color: C.text }}>+ {r.parceiro} <span style={{ color: C.sub }}>· {r.titulo}</span></button>)}</div>
        </div>
      )}
    </div>
  );
}
