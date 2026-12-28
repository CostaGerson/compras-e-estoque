"use client";
// v1803 — Estratégia › Monitoramento: PDCA mensal por segmento, com o OKR e os indicadores do BSC
import React, { useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Lock, Plus, X, Unlock } from "lucide-react";
import { ANO_ESTRATEGIA, SEGMENTOS, REGISTROS, lerRegistros, lerValor, valorRuim, fmtValor, novoId } from "@/lib/estrategia";
import { MESES, DECISOES, colPdca, p2, triDe, tempoDoMes, cicloDe, vendasMes, acumulado, okrDe, bscDe, chaveBsc, acoesDoMes, corretivasDe, faltaFechar, faseDe, lerNum } from "@/lib/estrategiaPdca";
import { confirmar } from "./dialogo";

const C = { line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", red: "#D92D20", green: "#12A150", yellow: "#9A6700", panel2: "#F1F3F5" };
const COR = { verde: C.green, amarelo: "#E0A100", vermelho: C.red }, NOME_FAROL = { verde: "No alvo", amarelo: "Atenção", vermelho: "Fora da meta" };
const borda = `1px solid ${C.line}`;
const reais = (n) => (n === null || n === undefined ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).replace(/\u00a0/g, " "));
const pct = (n) => (n === null || n === undefined ? "—" : `${Math.round(n * 100)}%`);
const dBR = (s) => (s ? s.split("-").reverse().slice(0, 2).join("/") : "sem prazo");
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

function Farol({ f, texto }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={f ? NOME_FAROL[f] : "Sem dado para comparar"}><span aria-label={f ? NOME_FAROL[f] : "Sem dado"} style={{ width: 10, height: 10, borderRadius: 99, background: COR[f] || "#fff", border: f ? 0 : `1px solid #98A2B3`, display: "inline-block" }} />{texto}</span>;
}
function Barra({ v, f }) { return <div className="rounded-full overflow-hidden" style={{ height: 6, background: C.line }}><div style={{ width: `${Math.min(100, Math.round((v || 0) * 100))}%`, height: "100%", background: COR[f] || C.sub }} /></div>; }
function Quadro({ letra, titulo, dica, ativo, children }) {
  return <section aria-label={titulo} className="rounded-lg bg-white" style={{ border: ativo ? `1px solid ${C.accent}` : borda }}>
    <div className="flex items-center gap-2 px-3 py-2" style={{ borderBottom: borda }}><span className="inline-flex items-center justify-center rounded font-bold text-sm" style={{ width: 26, height: 26, background: ativo ? C.accent : C.navy, color: "#fff" }}>{letra}</span><b className="text-sm" style={{ color: C.navy }}>{titulo}</b><span className="text-xs" style={{ color: C.sub }}>{dica}</span></div>
    <div className="p-3 text-sm" style={{ color: C.text }}>{children}</div>
  </section>;
}
const Rot = ({ children }) => <div className="text-xs font-semibold mt-3 mb-1 first:mt-0" style={{ color: C.sub }}>{children}</div>;
const Vazio = ({ children, onClick, acao }) => <div className="text-xs" style={{ color: C.sub }}>{children} {acao && <button type="button" onClick={onClick} className="underline" style={{ color: C.accent }}>{acao}</button>}</div>;
function Meses({ mes, setMes }) {
  return <div className="inline-flex items-center rounded-lg bg-white" style={{ border: borda }}>
    <button type="button" aria-label="Mês anterior" disabled={mes === 1} onClick={() => setMes(mes - 1)} className="px-2 py-1.5" style={{ opacity: mes === 1 ? 0.3 : 1 }}><ChevronLeft size={15} /></button>
    <select aria-label="Mês" value={mes} onChange={(e) => setMes(Number(e.target.value))} className="bg-transparent text-sm font-semibold outline-none" style={{ color: C.navy }}>{MESES.map((m, i) => <option key={m} value={i + 1}>{m}/{ANO_ESTRATEGIA}</option>)}</select>
    <button type="button" aria-label="Próximo mês" disabled={mes === 12} onClick={() => setMes(mes + 1)} className="px-2 py-1.5" style={{ opacity: mes === 12 ? 0.3 : 1 }}><ChevronRight size={15} /></button>
  </div>;
}

export default function Monitoramento({ user, vals, setVals, base, mudar, sair, gravar, Texto, irPara }) {
  const hoje = hojeISO(), vendas = base?.pedidos?.meses, anoHoje = Number(hoje.slice(0, 4));
  const [mes, setMes] = useState(anoHoje > ANO_ESTRATEGIA ? 12 : anoHoje < ANO_ESTRATEGIA ? 1 : Number(hoje.slice(5, 7))), [seg, setSeg] = useState(null), [erro, setErro] = useState(""), [ocup, setOcup] = useState(false);
  if (!vendas) return <div className="text-sm" style={{ color: C.red }}>Não consegui ler as vendas do ERP. Recarregue a página.</div>;
  const trocarMes = (m) => { setErro(""); setMes(m); }, abrir = (s) => { setErro(""); setSeg(s); };

  /* ---------- visão geral ---------- */
  if (!seg) {
    const th = "px-3 py-2 font-semibold text-center text-sm", td = "px-3 py-2.5 text-center";
    const linhas = SEGMENTOS.map(([s, nome]) => ({ s, nome, v: vendasMes(vals, vendas, s, mes, hoje), a: acumulado(vals, vendas, s, mes, hoje), o: okrDe(vals, s, mes), at: acoesDoMes(vals, s, mes, hoje).filter((x) => x.atrasada).length, f: faseDe(vals, vendas, s, mes, hoje) }));
    const soma = (f) => linhas.reduce((t, l) => t + (f(l) || 0), 0), semSeg = base.pedidos.semSegmento;
    return <div>
      <div className="flex flex-wrap items-center gap-3 mb-3"><Meses mes={mes} setMes={trocarMes} />
        <span className="text-xs" style={{ color: C.sub }}>Farol: verde a partir de 95% da meta, amarelo de 80% a 95%, vermelho abaixo.{tempoDoMes(mes, hoje) === "corrente" && " Mês em andamento: compara com a parte da meta até hoje."}</span></div>
      <div className="overflow-x-auto rounded-lg bg-white" style={{ border: borda }}><table data-sem-ordenar className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 1000 }}>
        <thead><tr style={{ background: C.navy, color: "#fff" }}>{["Segmento", "Meta do mês", "Vendido", "Desvio", "Mês", "Acumulado", "OKR do trimestre", "Ações atrasadas", "Fase"].map((t) => <th key={t} className={th}>{t}</th>)}</tr></thead>
        <tbody>{linhas.map(({ s, nome, v, a, o, at, f }) => <tr key={s} tabIndex={0} role="button" aria-label={`Abrir ${nome}`} onClick={() => abrir(s)} onKeyDown={(e) => { if (e.key === "Enter") abrir(s); }} className="cursor-pointer hover:bg-orange-50" style={{ borderTop: borda }}>
          <td className={`${td} font-semibold`} style={{ color: C.navy, background: C.panel2, borderLeft: `3px solid ${C.accent}` }}>{nome}</td>
          <td className={td}>{reais(v.meta)}</td><td className={td}>{v.tempo === "futuro" ? "—" : reais(v.vendido)}</td>
          <td className={`${td} font-semibold`} style={{ color: v.desvio === null ? C.sub : v.desvio < 0 ? C.red : C.green }}>{reais(v.desvio)}</td>
          <td className={td}><Farol f={v.farol} texto={pct(v.razao)} /></td><td className={td}><Farol f={a.farol} texto={pct(a.razao)} /></td>
          <td className={td}><Farol f={o.farol} texto={pct(o.nota)} /></td><td className={td} style={{ color: at ? C.red : C.sub, fontWeight: at ? 700 : 400 }}>{at || "—"}</td>
          <td className={td}><span className="inline-flex items-center gap-1.5"><b style={{ color: f[0] === "✓" ? C.green : C.accent }}>{f[0]}</b>{f[1]}</span></td></tr>)}</tbody>
        <tfoot><tr style={{ background: C.panel2, color: C.navy, borderTop: borda }}><td className={`${td} font-semibold`}>Total</td><td className={`${td} font-bold`}>{reais(soma((l) => l.v.meta))}</td><td className={`${td} font-bold`}>{reais(soma((l) => l.v.vendido))}</td><td className={`${td} font-bold`}>{reais(soma((l) => l.v.desvio))}</td><td colSpan={5} /></tr></tfoot>
      </table></div>
      <div className="text-xs mt-2" style={{ color: C.sub }}>Clique no segmento para abrir o PDCA. Vendido = pedidos pela data de emissão; Varejo físico soma as vendas da loja Nort.{semSeg > 0 && <b style={{ color: C.red }}> {semSeg} pedido(s) do ano sem segmento não entram aqui.</b>}</div>
    </div>;
  }

  /* ---------- PDCA do segmento ---------- */
  const nome = SEGMENTOS.find((x) => x[0] === seg)[1], k = `${seg}|${colPdca(mes)}`, ciclo = cicloDe(vals, seg, mes), F = ciclo.fechado;
  const v = vendasMes(vals, vendas, seg, mes, hoje), ac = acumulado(vals, vendas, seg, mes, hoje), fase = faseDe(vals, vendas, seg, mes, hoje);
  const okr = F ? { ...okrDe(vals, seg, mes), objetivo: F.objetivo, nota: F.nota, farol: F.farolOkr, krs: F.krs } : okrDe(vals, seg, mes), bsc = F?.bsc || bscDe(vals, seg, mes), acoes = F ? F.acoes : acoesDoMes(vals, seg, mes, hoje);
  const muda = (x) => mudar(k, JSON.stringify({ ...ciclo, ...x })), fora = () => sair(k);
  const kA = `${seg}|acoes`, todas = lerRegistros("acoes", vals[kA]), corr = corretivasDe(vals, seg, mes);
  const mudaReg = (col, i, x) => mudar(`${seg}|${col}`, JSON.stringify(lerRegistros(col, vals[`${seg}|${col}`]).map((y, n) => (n === i ? { ...y, ...x } : y))));
  const mudaAcao = (i, x) => mudaReg("acoes", i, { ...x, ...(x.sit === undefined ? {} : { feito: x.sit === "Concluído" ? hoje : "" }) });
  const SIT = REGISTROS.acoes.find((c) => c[0] === "sit")[3], falta = F ? [] : faltaFechar(vals, vendas, seg, mes, hoje), pre = mes > 1 ? corretivasDe(vals, seg, mes - 1).filter((x) => x.oque.trim()) : [];
  const inp = "rounded px-2 py-1 text-sm outline-none bg-transparent focus:bg-orange-50", feitas = acoes.filter((x) => x.feita).length, atras = acoes.filter((x) => x.atrasada).length;
  const agir = async (acao) => {
    if (!(await confirmar(acao === "fechar" ? `Fechar ${MESES[mes - 1]}/${ANO_ESTRATEGIA} de ${nome}? O mês fica travado como histórico.` : `Reabrir ${MESES[mes - 1]}/${ANO_ESTRATEGIA} de ${nome}? Os números voltam a ser os atuais.`))) return;
    setOcup(true); setErro("");
    try {
      if ((await gravar()) === false) throw new Error("Há algo sem salvar. Corrija o aviso no topo e tente de novo.");
      const r = await fetch("/api/estrategia", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, seg, mes, acao }) }), d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Não consegui concluir.");
      setVals((x) => ({ ...x, [k]: d.valor }));
    } catch (e) { setErro(e.message); }
    setOcup(false);
  };
  const metaDig = lerValor(ciclo.meta), selSit = (x, on, rot) => <select value={x.sit} aria-label={rot} disabled={!!F} onChange={(e) => on(e.target.value)} className="bg-transparent text-xs outline-none shrink-0" style={{ color: x.sit === "Concluído" ? C.green : x.sit === "Em risco" ? C.red : C.sub }}><option value="">Situação…</option>{SIT.map((o) => <option key={o}>{o}</option>)}</select>;

  return <div>
    <div className="flex flex-wrap items-center gap-3 mb-3">
      <button type="button" onClick={() => abrir(null)} className="inline-flex items-center gap-1 text-sm" style={{ color: C.sub }}><ArrowLeft size={15} /> Todos</button>
      <select aria-label="Segmento" value={seg} onChange={(e) => abrir(e.target.value)} className="rounded-lg bg-white px-2 py-1.5 text-sm font-semibold outline-none" style={{ border: borda, color: C.navy }}>{SEGMENTOS.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select>
      <Meses mes={mes} setMes={trocarMes} />
      <span className="text-sm" style={{ color: C.sub }}>Fase: <b style={{ color: F ? C.green : C.accent }}>{F ? "Fechado" : `${fase[0]} · ${fase[1]}`}</b></span>
      <div className="flex-1" />
      {F ? <span className="inline-flex items-center gap-2 text-xs" style={{ color: C.sub }}><Lock size={13} /> Fechado por {F.por} em {dBR(F.em)}{user.isMaster && <button type="button" disabled={ocup} onClick={() => agir("reabrir")} className="ce-bt inline-flex items-center gap-1 rounded px-2 py-1" style={{ border: borda, color: C.navy }}><Unlock size={12} /> Reabrir</button>}</span>
        : <button type="button" disabled={ocup || falta.length > 0} title={falta.length ? `Falta: ${falta.join("; ")}` : ""} onClick={() => agir("fechar")} className="ce-bt-p inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold" style={{ background: falta.length ? C.panel2 : C.accent, color: falta.length ? C.sub : "#fff" }}><Lock size={14} /> Fechar o mês</button>}
    </div>
    {erro && <div className="mb-3 p-2 rounded text-sm" style={{ background: "#FDECEA", color: C.red }}>{erro}</div>}
    {falta.length > 0 && v.tempo === "passado" && <div className="mb-3 text-xs rounded-lg px-3 py-2" style={{ background: C.panel2, color: C.text }}><b>Falta para fechar:</b> {falta.join(" · ")}</div>}

    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 460px), 1fr))" }}>
      <Quadro letra="P" titulo="Planejar" dica="aonde queremos chegar" ativo={fase[0] === "P"}>
        <Rot>Meta do mês</Rot>
        <div className="flex flex-wrap items-center gap-2"><b className="text-lg" style={{ color: C.navy }}>{reais(v.meta)}</b>
          {!F && <input value={ciclo.meta} inputMode="decimal" aria-label="Mudar a meta do mês" placeholder="Outro valor, R$" onChange={(e) => muda({ meta: e.target.value })} onBlur={() => { if (metaDig !== null && fmtValor(metaDig) !== ciclo.meta) muda({ meta: fmtValor(metaDig) }); setTimeout(gravar, 0); }} className={inp} style={{ width: 140, border: borda, color: valorRuim(ciclo.meta) ? C.red : C.text }} />}
          <span className="text-xs" style={{ color: C.sub }}>{F ? "" : metaDig !== null ? "digitada; os outros meses do trimestre dividem o resto" : v.meta === null ? "" : `meta do ${triDe(mes)}º trimestre dividida pelos meses`}</span></div>
        {v.meta === null && <Vazio onClick={() => irPara("metas")} acao="Preencher metas">Sem meta para o {triDe(mes)}º trimestre.</Vazio>}
        <Rot>Objetivo do {triDe(mes)}º trimestre (OKR)</Rot>
        {okr.objetivo ? <div>{okr.objetivo}</div> : <Vazio onClick={() => irPara("metas")} acao="Definir objetivo">Ainda sem objetivo.</Vazio>}
        <Rot>Resultados-chave</Rot>
        {okr.krs.length ? <ul className="space-y-1">{okr.krs.map((x) => <li key={x.id} className="flex gap-2"><span className="flex-1">{x.nome}</span><span className="whitespace-nowrap" style={{ color: C.sub }}>{x.hoje || "?"} → <b style={{ color: C.navy }}>{x.meta || "?"}</b></span></li>)}</ul> : <Vazio>Nenhum neste trimestre.</Vazio>}
        {pre.length > 0 && <><Rot>Veio do ciclo de {MESES[mes - 2]}</Rot><ul className="space-y-1">{pre.map((x) => <li key={x.id}>{x.oque} <span style={{ color: C.sub }}>· {x.dono || "sem dono"} · {dBR(x.prazo)}</span></li>)}</ul></>}
      </Quadro>

      <Quadro letra="D" titulo="Executar" dica={`${acoes.length} ação(ões) · ${feitas} feita(s) · ${atras} atrasada(s)`} ativo={fase[0] === "D"}>
        {acoes.length ? <ul>{acoes.map((x, n) => <li key={x.id || n} className="flex items-center gap-2 py-1.5" style={{ borderTop: n ? borda : 0 }}>
          <span className="flex-1 min-w-0"><span style={{ textDecoration: x.feita ? "line-through" : "none", color: x.feita ? C.sub : C.text }}>{x.oque}</span><span className="block text-xs" style={{ color: x.atrasada ? C.red : C.sub }}>{x.dono || "sem dono"} · {dBR(x.prazo)}{x.atrasada ? " · atrasada" : ""}{x.corretiva ? " · corretiva" : ""}</span></span>
          {F ? <span className="text-xs" style={{ color: C.sub }}>{x.sit || "—"}</span> : selSit(x, (s) => mudaAcao(x.i, { sit: s }), `Situação — ${x.oque}`)}</li>)}</ul>
          : <Vazio onClick={() => irPara("acoes")} acao="Abrir o plano de ação">Nenhuma ação para este mês.</Vazio>}
      </Quadro>

      <Quadro letra="C" titulo="Checar" dica="o que aconteceu de verdade" ativo={fase[0] === "C"}>
        <div className="grid grid-cols-2 gap-3">{[["No mês", v.vendido, v.alvo, v.razao, v.farol, v.tempo], ["Acumulado no ano", ac.vendido, ac.alvo, ac.razao, ac.farol]].map(([t, vd, al, rz, f, tp]) => <div key={t}><div className="text-xs font-semibold" style={{ color: C.sub }}>{t}</div>
          <div className="text-lg font-bold" style={{ color: C.navy }}>{v.tempo === "futuro" && t === "No mês" ? "—" : reais(vd)}</div><Barra v={rz} f={f} /><div className="text-xs mt-1" style={{ color: C.sub }}><Farol f={f} texto={`${pct(rz)} de ${reais(al)}${tp === "corrente" ? " até hoje" : ""}`} /></div></div>)}</div>
        <Rot>Resultados-chave (OKR) {okr.nota !== null && <span style={{ fontWeight: 400 }}>· andamento {pct(okr.nota)}</span>}</Rot>
        {okr.krs.length ? okr.krs.map((x) => <div key={x.id} className="mb-2"><div className="flex items-center gap-2"><span className="flex-1 min-w-0">{x.nome}</span>
          {F ? <b>{x.atual ?? "—"}</b> : <input value={ciclo.krs[x.id] ?? ""} inputMode="decimal" aria-label={`Medição — ${x.nome}`} placeholder={x.atual !== null ? `último: ${x.atual.toLocaleString("pt-BR")}` : "quanto está?"} disabled={v.tempo === "futuro"} onChange={(e) => muda({ krs: { ...ciclo.krs, [x.id]: e.target.value } })} onBlur={fora} className={`${inp} text-center`} style={{ width: 120, border: borda, color: ciclo.krs[x.id] && lerNum(ciclo.krs[x.id]) === null ? C.red : C.text }} />}
          <span className="text-xs text-right" style={{ width: 82, color: C.sub }}>{x.prog === null ? "sem número" : `${pct(x.prog)} do alvo`}</span></div><Barra v={x.prog} f={okr.farol} /></div>) : <Vazio>Nenhum neste trimestre.</Vazio>}
        <Rot>Indicadores (BSC)</Rot>
        {bsc.length ? bsc.map((x) => <div key={x.id} className="flex items-center gap-2 mb-1.5"><span className="flex-1 min-w-0">{x.nome}<span className="block text-xs" style={{ color: C.sub }}>{[x.persp, x.meta && `meta ${x.meta}`, x.antes && `antes ${x.antes}`].filter(Boolean).join(" · ")}</span></span>
          {F ? <b>{x.doMes || "—"}</b> : <input value={ciclo.krs[chaveBsc(x.id)] ?? ""} aria-label={`Medição — ${x.nome}`} placeholder="valor do mês" disabled={v.tempo === "futuro"} onChange={(e) => muda({ krs: { ...ciclo.krs, [chaveBsc(x.id)]: e.target.value } })} onBlur={fora} className={`${inp} text-center`} style={{ width: 120, border: borda }} />}
          {F ? <span className="text-xs" style={{ color: C.sub }}>{x.sit}</span> : selSit(x, (s) => mudaReg("indicadores", x.i, { sit: s }), `Situação — ${x.nome}`)}</div>) : <Vazio onClick={() => irPara("metas")} acao="Criar indicadores">Nenhum indicador.</Vazio>}
      </Quadro>

      <Quadro letra="A" titulo="Agir" dica="por que aconteceu e o que muda" ativo={fase[0] === "A"}>
        <Rot>Causa do desvio (5 porquês)</Rot>
        {ciclo.porques.map((p, i) => (F ? p.trim() : i === 0 || ciclo.porques[i - 1].trim() || p.trim()) ? <div key={i} className="flex items-start gap-2 mb-1"><span className="text-xs pt-2" style={{ width: 14, color: C.sub }}>{i + 1}</span>
          {F ? <div className="flex-1 py-1">{p}</div> : <div className="flex-1 rounded [&_textarea]:!text-left" style={{ border: borda }}><Texto pequeno valor={p} rotulo={`${i + 1}º porquê`} dica={i ? "E por que isso aconteceu?" : "Por que ficou fora da meta?"} onChange={(t) => muda({ porques: ciclo.porques.map((y, n) => (n === i ? t : y)) })} onBlur={fora} /></div>}</div> : null)}
        {F && !ciclo.porques.some((p) => p.trim()) && <Vazio>Sem desvio registrado.</Vazio>}
        <Rot>Decisão</Rot>
        <div className="flex flex-wrap gap-2">{DECISOES.map(([d, t]) => <button key={d} type="button" disabled={!!F} aria-pressed={ciclo.decisao === d} onClick={() => muda({ decisao: ciclo.decisao === d ? "" : d })} className="ce-bt-p rounded-lg px-3 py-1.5 text-xs" style={{ border: borda, background: ciclo.decisao === d ? "#E9EDF3" : "#fff", color: C.navy, fontWeight: ciclo.decisao === d ? 700 : 400 }}>{t}</button>)}</div>
        {ciclo.decisao === "MUDAR" && !F && <div className="text-xs mt-1" style={{ color: C.sub }}>Depois de fechar o mês, ajuste os números em <button type="button" onClick={() => irPara("metas")} className="underline" style={{ color: C.accent }}>Metas e indicadores</button>.</div>}
        {(!F || ciclo.nota) && <div className="mt-2 rounded [&_textarea]:!text-left" style={{ border: F ? 0 : borda }}>{F ? ciclo.nota : <Texto pequeno valor={ciclo.nota} rotulo="Observação da decisão" dica="Observação (opcional)" onChange={(t) => muda({ nota: t })} onBlur={fora} />}</div>}
        <Rot>Ações corretivas <span style={{ fontWeight: 400 }}>· entram no Plano de ação e no P do mês seguinte</span></Rot>
        {corr.map((x) => <div key={x.id} className="flex items-center gap-1 mb-1">
          {F ? <span className="flex-1">{x.oque} <span className="text-xs" style={{ color: C.sub }}>· {x.dono} · {dBR(x.prazo)}</span></span> : <>
            <input value={x.oque} placeholder="O quê?" aria-label="Ação corretiva — o quê" onChange={(e) => mudaAcao(x.i, { oque: e.target.value })} onBlur={() => sair(kA)} className={`${inp} flex-1 min-w-0`} style={{ border: borda }} />
            <input value={x.dono} placeholder="Quem?" aria-label="Ação corretiva — quem" onChange={(e) => mudaAcao(x.i, { dono: e.target.value })} onBlur={() => sair(kA)} className={inp} style={{ width: 90, border: borda }} />
            <input type="date" value={x.prazo} aria-label="Ação corretiva — quando" onChange={(e) => mudaAcao(x.i, { prazo: e.target.value })} onBlur={() => sair(kA)} className={inp} style={{ width: 130, border: borda }} />
            <button type="button" aria-label="Tirar ação corretiva" title="Tirar" onClick={() => mudar(kA, JSON.stringify(todas.filter((_, n) => n !== x.i)))} style={{ color: C.sub }}><X size={13} /></button></>}
        </div>)}
        {F ? !corr.length && <Vazio>Nenhuma.</Vazio> : <button type="button" onClick={() => mudar(kA, JSON.stringify([...todas, { id: novoId(), pdca: p2(mes), sit: "Não iniciado" }]))} className="inline-flex items-center gap-1 text-xs hover:underline" style={{ color: C.sub }}><Plus size={12} /> adicionar ação corretiva</button>}
      </Quadro>
    </div>
  </div>;
}
