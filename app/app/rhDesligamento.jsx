"use client";
// v1815 — ficha do carômetro: desligar, afastar, reativar e o andamento do desligamento (lib/rhDesligamento.js)
import React, { useState, useEffect, useRef } from "react";
import { Loader2, Upload, X, AlertTriangle, CheckCircle2, Clock, FileText } from "lucide-react";
import { Soltar, ValorContas as Valor, CoresContas as C } from "./contas";

const api = async (url, method = "GET", body) => {
  const r = await fetch(url, method === "GET" ? undefined : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || (r.status === 413 ? "Os arquivos juntos passam do limite de envio. Mande em partes." : "Erro na operação."));
  return j;
};
const ler = (f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res({ nome: f.name, mime: f.type, conteudo: String(fr.result).split(",")[1] || "" }); fr.readAsDataURL(f); });
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const hoje = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const inp = "w-full rounded px-2 py-1.5 text-sm outline-none";
const inpS = { border: `1px solid ${C.line}`, color: C.text, background: "#fff" };
export const FORMAS = [["PEDIDO", "A pedido do funcionário"], ["EMPRESA", "Decisão da empresa"], ["JUSTA_CAUSA", "Justa causa"]];
const URL_API = "/api/rh/desligamento";
const CARDS = [["TRCT", "TRCT"], ["FGTS", "Guia de FGTS do desligamento"], ["ATRASO", "FGTS em aberto"], ["OUTRO", "Outros arquivos"]];
const LEGENDA = { TRCT: "Termo de rescisão. Vira a conta da rescisão.", FGTS: "Guia com a multa ou com o mês da saída.", ATRASO: "Guias só deste funcionário, dos meses atrasados.", OUTRO: "Termo assinado, pedido de demissão, exame…" };

function Aviso({ cor = "yellow", children }) {
  const c = { yellow: [C.yellowSoft, C.yellow], red: [C.redSoft, C.red], green: [C.greenSoft, C.green] }[cor];
  return <div className="flex items-start gap-1.5 p-2 rounded-lg text-xs mt-2" style={{ background: c[0], color: C.text }}>{cor === "green" ? <CheckCircle2 size={13} className="shrink-0 mt-0.5" style={{ color: c[1] }} /> : <AlertTriangle size={13} className="shrink-0 mt-0.5" style={{ color: c[1] }} />}<div>{children}</div></div>;
}

// arquivos do desligamento: o sistema reconhece cada um, em qualquer card que ele for solto
function Documentos({ user, pessoa, data, arqs, setArqs, lido, setLido, recebidos = {}, onErro }) {
  const [st, setSt] = useState(false);
  const ref = useRef(null), vez = useRef(0);
  const analisar = async (l) => {
    const n = ++vez.current;
    setSt(true);
    try { const j = await api(URL_API, "POST", { usuarioId: user.id, acao: "analisar", pessoaId: pessoa.id, data, arquivos: l }); if (n === vez.current) { setLido(j); onErro(""); } }
    catch (e) { if (n === vez.current) onErro(e.message); }
    if (n === vez.current) setSt(false);
  };
  useEffect(() => { analisar(arqs); }, [data]);
  const juntar = async (fs) => {
    const novos = await Promise.all([...fs].map(ler));
    const l = [...arqs.filter((a) => !novos.some((x) => x.nome === a.nome)), ...novos];
    setArqs(l); analisar(l);
  };
  const tirar = (nome) => { const l = arqs.filter((a) => a.nome !== nome); setArqs(l); analisar(l); };
  const abertos = lido?.abertos || [];
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2 mb-1.5">
        <div className="text-xs font-bold" style={{ color: C.navy }}>Arquivos</div>
        <span className="text-[11px] flex-1" style={{ color: C.sub }}>Arraste todos de uma vez: o sistema reconhece cada um.</span>
        {st && <Loader2 size={13} className="animate-spin" style={{ color: C.sub }} />}
        <button onClick={() => ref.current?.click()} className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.navy }}><Upload size={13} /> Escolher arquivos</button>
        <input ref={ref} type="file" multiple className="hidden" onChange={(e) => { juntar(e.target.files); e.target.value = ""; }} />
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
        {CARDS.filter(([k]) => k !== "ATRASO" || abertos.length || recebidos.ATRASO || (lido?.itens || []).some((i) => i.tipo === "ATRASO")).map(([k, t]) => {
          const itens = arqs.map((a) => ({ a, i: (lido?.itens || []).find((x) => x.nome === a.nome) })).filter(({ i }) => (i?.tipo || "OUTRO") === k);
          const falta = k === "ATRASO" && abertos.length > 0;
          return (
            <Soltar key={k} onArquivos={juntar} className="p-2.5 rounded-lg" style={{ background: "#fff", border: `1px solid ${falta ? C.red : C.line}` }}>
              <div className="text-xs font-bold flex items-center gap-1" style={{ color: falta ? C.red : C.navy }}>{falta && <AlertTriangle size={13} />}{t}{(itens.length > 0 || recebidos[k]) && k !== "OUTRO" && !falta && <CheckCircle2 size={13} style={{ color: C.green }} />}</div>
              {falta ? <div className="text-[11px] mt-0.5" style={{ color: C.red }}>FGTS em aberto: {abertos.join(", ")}. Suba as guias atualizadas do funcionário.</div>
                : !itens.length && <div className="text-[11px] mt-0.5" style={{ color: C.sub }}>{recebidos[k] ? "Já recebido. Um novo arquivo substitui o valor." : LEGENDA[k]}</div>}
              {itens.map(({ a, i }) => (
                <div key={a.nome} className="mt-1.5 pt-1.5 text-[11px]" style={{ borderTop: `1px solid ${C.line}`, color: C.text }}>
                  <div className="flex items-center gap-1"><FileText size={12} className="shrink-0" style={{ color: C.sub }} /><span className="flex-1 truncate" title={a.nome}>{a.nome}</span><button onClick={() => tirar(a.nome)} title="Tirar" style={{ color: C.sub }}><X size={13} /></button></div>
                  {i?.valor != null && <div>R$ <b>{brl(i.valor)}</b>{i.meses?.length ? ` · ${i.meses.join(", ")}` : ""} · prazo real {dBR(i.real)} · <b>vence {dBR(i.vencimento)}</b></div>}
                  {(i?.erros || []).map((e) => <div key={e} style={{ color: C.red }}>{e}</div>)}
                  {(i?.avisos || []).map((e) => <div key={e} style={{ color: C.yellow }}>{e}</div>)}
                </div>
              ))}
            </Soltar>
          );
        })}
      </div>
      {(lido?.abatimentos || []).length > 0 && (
        <div className="p-2.5 rounded-lg mt-2 text-xs" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }}>
          <div className="font-bold mb-1" style={{ color: C.navy }}>Desconto nas guias mensais em aberto</div>
          {lido.abatimentos.map((x) => <div key={x.mes}>{x.mes}: R$ {brl(x.valor)} {x.para != null ? <>sai da conta #{x.tituloId}{x.previsao ? " (previsão)" : ""}, de {brl(x.de)} para <b>{brl(x.para)}</b></> : <span style={{ color: C.yellow }}>não será descontado: {x.motivo}</span>}</div>)}
          <div className="text-[11px] mt-1" style={{ color: C.sub }}>Só o FGTS do funcionário. Multa e encargos não estavam nessas contas.</div>
        </div>
      )}
    </div>
  );
}

const Marcar = ({ v, set, children }) => <label className="flex items-start gap-1.5 text-xs mt-2" style={{ color: C.text }}><input type="checkbox" className="mt-0.5" checked={v} onChange={(e) => set(e.target.checked)} /><span>{children}</span></label>;
const Botoes = ({ st, onOk, texto, cor, onCancelar }) => (
  <div className="flex items-center gap-2 mt-3">
    <button onClick={onOk} disabled={!!st} className={`ce-bt ce-bt-p ${cor === C.red ? "ce-bt-r " : ""}flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold`} style={{ background: cor, color: "#fff" }}>{st && <Loader2 size={13} className="animate-spin" />}{texto}</button>
    <button onClick={onCancelar} className="px-3 py-1.5 text-xs" style={{ color: C.sub }}>Voltar</button>
  </div>
);
function Dispensa({ abertos, v, set }) {
  const [liga, setLiga] = useState(false);
  if (!abertos.length) return null;
  return <>
    <Marcar v={liga} set={(x) => { setLiga(x); if (!x) set(""); }}>O FGTS desses meses já foi pago para este funcionário</Marcar>
    {liga && <input value={v} onChange={(e) => set(e.target.value.toUpperCase())} placeholder="Explique como e quando foi pago" className={`${inp} mt-1`} style={inpS} />}
  </>;
}

export function Desligar({ user, pessoa, onVoltar, onFeito }) {
  const [f, setF] = useState({ data: hoje(), forma: "", motivo: "" });
  const [arqs, setArqs] = useState([]), [lido, setLido] = useState(null);
  const [prev, setPrev] = useState({ trct: null, fgts: null }), [semFgts, setSemFgts] = useState(false), [disp, setDisp] = useState("");
  const [st, setSt] = useState(false), [erro, setErro] = useState("");
  const s = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const trct = (lido?.itens || []).find((i) => i.tipo === "TRCT");
  const faltaTrct = !lido?.temTrct, faltaFgts = !lido?.temFgts;
  const enviar = async () => {
    if (!f.forma) return setErro("Escolha a forma do desligamento.");
    if (f.motivo.trim().length < 3) return setErro("Preencha o motivo do desligamento.");
    if (faltaTrct && prev.trct == null) return setErro("Sem o TRCT, informe a previsão do valor da rescisão.");
    if (faltaFgts && !semFgts && prev.fgts == null) return setErro("Sem a guia do FGTS, informe a previsão do valor.");
    setSt(true); setErro("");
    try {
      const r = await api(URL_API, "POST", { usuarioId: user.id, acao: "desligar", pessoaId: pessoa.id, ...f, arquivos: arqs, previsao: { trct: faltaTrct ? prev.trct : null, fgts: faltaFgts ? prev.fgts : null }, semFgts, atrasoDispensa: disp });
      onFeito(r.concluido ? "DESLIGADO" : "EM_DESLIGAMENTO", `${r.resumo}.`);
    } catch (e) { setErro(e.message); setSt(false); }
  };
  return (
    <div className="mb-3 p-3 rounded-lg" style={{ background: C.redSoft }}>
      <div className="text-sm font-bold mb-2" style={{ color: C.red }}>Desligar {pessoa.nome}</div>
      <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1.6fr" }}>
        <label className="text-xs" style={{ color: C.sub }}>Data do desligamento<input type="date" value={trct?.data || f.data} disabled={!!trct?.data} onChange={(e) => s("data", e.target.value)} className={inp} style={inpS} />{trct?.data && <span className="text-[10px]">pelo TRCT</span>}</label>
        <label className="text-xs" style={{ color: C.sub }}>Forma do desligamento
          <select value={f.forma} onChange={(e) => s("forma", e.target.value)} className={inp} style={inpS}><option value="">Escolha…</option>{FORMAS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </label>
        <label className="text-xs" style={{ color: C.sub, gridColumn: "1 / -1" }}>Motivo (obrigatório)<input value={f.motivo} onChange={(e) => s("motivo", e.target.value.toUpperCase())} className={inp} style={inpS} /></label>
      </div>
      {trct?.forma && f.forma && trct.forma !== f.forma && <Aviso>O TRCT diz "{trct.causa}". Confira a forma escolhida.</Aviso>}
      <Documentos user={user} pessoa={pessoa} data={f.data} arqs={arqs} setArqs={setArqs} lido={lido} setLido={setLido} onErro={setErro} />
      <Dispensa abertos={lido?.abertos || []} v={disp} set={setDisp} />
      {lido && (faltaTrct || faltaFgts) && (
        <div className="p-2.5 rounded-lg mt-2" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
          <div className="text-xs font-bold" style={{ color: C.navy }}>Previsão de valores</div>
          <div className="text-[11px] mb-1.5" style={{ color: C.sub }}>Vai para o contas a pagar como previsão. Quando o arquivo entrar, o valor oficial substitui.</div>
          <div className="flex flex-wrap gap-3">
            {faltaTrct && <label className="text-xs" style={{ color: C.sub }}>Rescisão (TRCT)<div><Valor value={prev.trct || 0} width={150} onChange={(v) => setPrev((x) => ({ ...x, trct: v > 0 ? v : null }))} /></div></label>}
            {faltaFgts && !semFgts && <label className="text-xs" style={{ color: C.sub }}>FGTS do desligamento<div><Valor value={prev.fgts || 0} width={150} onChange={(v) => setPrev((x) => ({ ...x, fgts: v > 0 ? v : null }))} /></div></label>}
          </div>
          {faltaFgts && <Marcar v={semFgts} set={setSemFgts}>Este desligamento não tem guia de FGTS</Marcar>}
        </div>
      )}
      {erro && <Aviso cor="red">{erro}</Aviso>}
      <Botoes st={st} onOk={enviar} texto="Confirmar desligamento" cor={C.red} onCancelar={onVoltar} />
      <div className="text-[11px] mt-2" style={{ color: C.sub }}>{pessoa.nome} fica em processo de desligamento, ainda na Matriz, até os arquivos entrarem e as contas serem pagas.</div>
    </div>
  );
}

// afastar (data + motivo) e reativar (justificativa): os dois aceitam arquivos
export function Movimento({ user, pessoa, tipo, onVoltar, onFeito }) {
  const af = tipo === "afastar", re = tipo === "reativar", volta = pessoa.situacao === "AFASTADO";
  const [data, setData] = useState(hoje()), [texto, setTexto] = useState(""), [arqs, setArqs] = useState([]);
  const [st, setSt] = useState(false), [erro, setErro] = useState("");
  const ref = useRef(null);
  const nome = af ? "Afastar" : re ? (volta ? "Reativar" : "Readmitir") : "Cancelar o desligamento de";
  const juntar = async (fs) => { const n = await Promise.all([...fs].map(ler)); setArqs((l) => [...l.filter((a) => !n.some((x) => x.nome === a.nome)), ...n]); };
  const enviar = async () => {
    if (texto.trim().length < 3) return setErro(af ? "Preencha o motivo do afastamento." : "Preencha a justificativa.");
    setSt(true); setErro("");
    try {
      const r = await api(URL_API, "POST", { usuarioId: user.id, acao: tipo, pessoaId: pessoa.id, data, motivo: texto, justificativa: texto, arquivos: arqs });
      onFeito(af ? "AFASTADO" : "ATIVO", [`${r.resumo}.`, ...(r.avisos || [])].join(" "));
    } catch (e) { setErro(e.message); setSt(false); }
  };
  return (
    <div className="mb-3 p-3 rounded-lg" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
      <div className="text-sm font-bold mb-2" style={{ color: C.navy }}>{nome} {pessoa.nome}</div>
      <div className="grid gap-2" style={{ gridTemplateColumns: af ? "1fr 3fr" : "1fr" }}>
        {af && <label className="text-xs" style={{ color: C.sub }}>Afastado desde<input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inp} style={inpS} /></label>}
        <label className="text-xs" style={{ color: C.sub }}>{af ? "Motivo (obrigatório)" : "Justificativa (obrigatória)"}<input value={texto} onChange={(e) => setTexto(e.target.value.toUpperCase())} className={inp} style={inpS} /></label>
      </div>
      {(af || re) && (
        <Soltar onArquivos={juntar} className="mt-2 p-2.5 rounded-lg text-xs" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
          <div className="flex items-center gap-2"><span className="flex-1" style={{ color: C.sub }}>{af ? "Atestado, laudo, comunicado do INSS…" : "Documentos do retorno (opcional)"}</span>
            <button onClick={() => ref.current?.click()} className="flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy }}><Upload size={13} /> Anexar</button>
            <input ref={ref} type="file" multiple className="hidden" onChange={(e) => { juntar(e.target.files); e.target.value = ""; }} /></div>
          {arqs.map((a) => <div key={a.nome} className="flex items-center gap-1 mt-1"><span className="flex-1 truncate">{a.nome}</span><button onClick={() => setArqs((l) => l.filter((x) => x !== a))} title="Tirar" style={{ color: C.sub }}><X size={13} /></button></div>)}
        </Soltar>
      )}
      {af && !arqs.length && <div className="text-[11px] mt-1" style={{ color: C.yellow }}>Sem arquivo. Dá para anexar depois, nos documentos da ficha.</div>}
      {erro && <Aviso cor="red">{erro}</Aviso>}
      <Botoes st={st} onOk={enviar} texto={af ? "Confirmar afastamento" : re ? `Confirmar ${volta ? "retorno" : "readmissão"}` : "Cancelar desligamento"} cor={af ? C.navy : re ? C.blue : C.red} onCancelar={onVoltar} />
      <div className="text-[11px] mt-2" style={{ color: C.sub }}>{af ? "Continua no carômetro e na Matriz como afastado. Salário e benefícios saem das contas até a reativação." : re ? "O salário volta para a Matriz e para as previsões da folha." : "As contas em aberto da rescisão são canceladas e o que saiu das guias mensais do FGTS volta."}</div>
    </div>
  );
}

function Conta({ rotulo, t, falta, nada }) {
  const pago = t?.status === "PAGO", canc = t?.status === "CANCELADO";
  return (
    <div className="flex items-center gap-2 text-xs py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>
      {pago || nada ? <CheckCircle2 size={14} style={{ color: C.green }} /> : <Clock size={14} style={{ color: C.yellow }} />}
      <span className="font-semibold" style={{ color: C.navy, minWidth: 130 }}>{rotulo}</span>
      <span className="flex-1" style={{ color: C.text }}>{t ? <>#{t.id} · R$ {brl(t.valor)} · vence {dBR(t.vencimento)}</> : nada || "sem conta"}{t?.critica && <div style={{ color: C.red }}>{t.critica}</div>}</span>
      <span style={{ color: pago ? C.green : canc ? C.red : C.yellow }}>{pago ? `pago em ${dBR(t.dataPagamento)}` : canc ? "conta cancelada" : falta || (t ? "a pagar" : "")}</span>
    </div>
  );
}

// desligamento em andamento (documentos que faltam, contas) e histórico
export function Andamento({ user, pessoa, situacao, versao, onFeito, onCancelar }) {
  const [l, setL] = useState(null);
  const [arqs, setArqs] = useState([]), [lido, setLido] = useState(null), [semFgts, setSemFgts] = useState(false), [disp, setDisp] = useState("");
  const [st, setSt] = useState(false), [erro, setErro] = useState("");
  const carregar = () => api(`${URL_API}?u=${user.id}&pessoaId=${pessoa.id}`).then((j) => setL(j.processos)).catch((e) => setErro(e.message));
  useEffect(() => { carregar(); }, [versao]);
  const p = (l || []).find((x) => x.tipo === "DESLIGAMENTO" && x.status === "ABERTO");
  const antigos = (l || []).filter((x) => x !== p);
  const enviar = async () => {
    setSt(true); setErro("");
    try {
      const r = await api(URL_API, "POST", { usuarioId: user.id, acao: "anexar", pessoaId: pessoa.id, arquivos: arqs, semFgts, atrasoDispensa: disp });
      setArqs([]); setLido(null); setSemFgts(false); setDisp(""); await carregar();
      onFeito(r.concluido ? "DESLIGADO" : "EM_DESLIGAMENTO", `${r.resumo}.`);
    } catch (e) { setErro(e.message); }
    setSt(false);
  };
  if (!l) return erro ? <Aviso cor="red">{erro}</Aviso> : null;
  const TIPO = { DESLIGAMENTO: "Desligamento", AFASTAMENTO: "Afastamento", REATIVACAO: "Reativação" };
  return (
    <>
      {p && situacao === "EM_DESLIGAMENTO" && (
        <div className="mb-3 p-3 rounded-lg" style={{ background: C.yellowSoft }}>
          <div className="flex items-center gap-2"><div className="text-sm font-bold flex-1" style={{ color: C.navy }}>Em processo de desligamento</div><button onClick={onCancelar} className="text-xs" style={{ color: C.red }}>Cancelar desligamento</button></div>
          <div className="text-xs mb-2" style={{ color: C.text }}>{dBR(p.data)} · {p.formaTexto} · {p.motivo}</div>
          <Conta rotulo="Rescisão" t={p.trct} falta={!p.trctOk && "previsão, falta o TRCT"} nada={p.trctOk && !p.trct && "sem valor a pagar"} />
          <Conta rotulo="FGTS" t={p.fgts} falta={!p.fgtsOk && "previsão, falta a guia"} nada={p.semFgts && "sem guia"} />
          {p.atraso.map((t) => <Conta key={t.id} rotulo="FGTS em atraso" t={t} />)}
          {p.faltam.length > 0 ? <Aviso>Falta: {p.faltam.join(", ")}.</Aviso> : <Aviso cor="green">Documentos completos. O desligamento termina sozinho quando as contas forem pagas.</Aviso>}
          <Documentos user={user} pessoa={pessoa} data={p.data} arqs={arqs} setArqs={setArqs} lido={lido} setLido={setLido} recebidos={{ TRCT: p.trctOk, FGTS: p.fgtsOk, ATRASO: p.atraso.length > 0 }} onErro={setErro} />
          <Dispensa abertos={lido?.abertos || []} v={disp} set={setDisp} />
          {!p.fgtsOk && !p.semFgts && !lido?.temFgts && <Marcar v={semFgts} set={setSemFgts}>Este desligamento não tem guia de FGTS</Marcar>}
          {erro && <Aviso cor="red">{erro}</Aviso>}
          {(arqs.length > 0 || semFgts || disp) && <button onClick={enviar} disabled={st} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold mt-3" style={{ background: C.accent, color: "#fff" }}>{st && <Loader2 size={13} className="animate-spin" />} Enviar</button>}
        </div>
      )}
      {antigos.length > 0 && (
        <div className="mb-3 p-2.5 rounded-lg text-xs" style={{ background: C.panel2, color: C.text }}>
          <div className="font-bold mb-1" style={{ color: C.navy }}>Histórico</div>
          {antigos.map((x) => <div key={x.id}>{dBR(x.data)} · {TIPO[x.tipo]}{x.formaTexto ? ` (${x.formaTexto.toLowerCase()})` : ""}{x.status === "CANCELADO" ? " cancelado" : x.status === "ABERTO" ? " em vigor" : ""}: {x.motivo}{x.fimMotivo && x.fimMotivo !== x.motivo ? ` · ${x.fimMotivo}` : ""} <span style={{ color: C.sub }}>({x.criadoPorNome})</span></div>)}
        </div>
      )}
    </>
  );
}
