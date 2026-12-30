"use client";
// v1812 — Operação › cancelar pedido em andamento (todo, parte das peças ou o saldo de um pedido com NF parcial) e a lista de cancelados
import React, { useEffect, useMemo, useState } from "react";
import { Ban, Loader2, Undo2, X } from "lucide-react";
import { alerta, confirmar } from "./dialogo";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6", navy: "#001E41", red: "#D92D20", redSoft: "#FDECEA", green: "#12A150", yellow: "#C08401", yellowSoft: "#FFF6DD" };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v) => (Number(v) || 0).toLocaleString("pt-BR");
const dBR = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const paraTxt = (v) => r2(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const deTxt = (t) => { const s = String(t ?? "").replace(/[R$\s]/g, ""); if (!s) return null; const x = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s; return /^\d+(\.\d+)?$/.test(x) ? r2(x) : null; };
const DESTINOS = [["DEVOLVER", "Devolver ao cliente"], ["CREDITO", "Fica de crédito para o cliente"], ["RETIDO", "Fica com a Meridian"], ["DEFINIR", "A definir"]];
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
// v1813 — devolução: data, valor e PIX viram a conta a pagar
const faltaDev = (x, max) => (!x.data ? "Informe a data de pagamento da devolução." : x.data < hojeISO() ? "A data da devolução deve ser hoje ou depois." : !(deTxt(x.valor) > 0) || deTxt(x.valor) > max + 0.005 ? `Valor a devolver: até ${brl(max)}.` : "");
function CamposDevolucao({ x, setX }) {
  return <div className="flex flex-wrap gap-3 mt-2">
    <label className="text-xs">Data do pagamento<input type="date" aria-label="Data do pagamento da devolução" min={hojeISO()} value={x.data} onChange={(e) => setX({ ...x, data: e.target.value })} className={`${inp} block mt-0.5`} style={inpS} /></label>
    <label className="text-xs">Valor a devolver (R$)<input aria-label="Valor a devolver" value={x.valor} onChange={(e) => setX({ ...x, valor: e.target.value })} className={`${inp} block mt-0.5 text-right`} style={{ ...inpS, width: 130 }} /></label>
    <label className="text-xs flex-1" style={{ minWidth: 200 }}>Chave PIX do cliente (opcional)<input aria-label="Chave PIX do cliente" value={x.pix} onChange={(e) => setX({ ...x, pix: e.target.value })} className={`${inp} block w-full mt-0.5`} style={inpS} /></label>
    <div className="text-xs w-full">Entra no Contas a pagar nessa data, como devolução de venda.</div></div>;
}
const URL_ = "/api/producao/cancelamento";
const post = (user, corpo) => fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then(async (r) => (await r.json().catch(() => null)) || { error: `O servidor respondeu ${r.status}.` }).catch(() => ({ error: "Sem conexão. Atualize a página e confira se o cancelamento foi registrado antes de repetir." }));
const inp = "px-2 py-1 rounded text-sm outline-none";
const inpS = { border: `1px solid ${C.line}`, background: "#fff", color: C.text };

function Janela({ titulo, sub, onClose, rodape, largura = 860, children }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()} className="rounded-xl w-full flex flex-col overflow-hidden shadow-2xl" style={{ background: C.panel, maxHeight: "90vh", maxWidth: largura }}>
        <div className="flex items-center gap-2 px-5 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <Ban size={18} style={{ color: C.red }} /><div className="flex-1"><div className="font-bold" style={{ color: C.navy }}>{titulo}</div>{sub && <div className="text-xs" style={{ color: C.sub }}>{sub}</div>}</div>
          <button onClick={onClose} aria-label="Fechar"><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="overflow-auto p-5 text-sm" style={{ color: C.text }}>{children}</div>
        {rodape && <div className="flex items-center gap-3 px-5 py-3" style={{ borderTop: `1px solid ${C.line}` }}>{rodape}</div>}
      </div>
    </div>
  );
}

export function CancelarPedidoModal({ numero, user, onClose, onFeito }) {
  const [d, setD] = useState(null), [erro, setErro] = useState(""), [modo, setModo] = useState(null), [busy, setBusy] = useState(false), [fim, setFim] = useState(null);
  const [q, setQ] = useState({});            // "item|posição do tamanho" → peças a cancelar
  const [valorTxt, setValorTxt] = useState(null);   // null = calculado
  const [contas, setContas] = useState({});  // k → novo valor digitado (sem a chave = sugestão)
  const [motivo, setMotivo] = useState(""), [destino, setDestino] = useState(""), [dev, setDev] = useState(null);
  useEffect(() => { fetch(`${URL_}?u=${user.id}&numero=${encodeURIComponent(numero)}`, { cache: "no-store" }).then((r) => r.json()).then((x) => (x.error ? setErro(x.error) : setD(x))).catch(() => setErro("Não consegui abrir o pedido.")); }, [numero]);
  const n = (k) => Math.max(0, Math.floor(Number(q[k]) || 0));
  const itens = useMemo(() => (d?.itens || []).map((it) => { const c = it.grade.length ? it.grade.reduce((a, _, k) => a + n(`${it.i}|${k}`), 0) : n(`${it.i}|`); return { ...it, c, v: c * it.preco }; }), [d, q]);
  const pecas = itens.reduce((a, x) => a + x.c, 0), calc = r2(itens.reduce((a, x) => a + x.v, 0));
  const parcial = modo === "PARCIAL";
  const valor = parcial ? (valorTxt === null ? calc : deTxt(valorTxt)) : d?.saldo;
  const passou = itens.some((it) => (it.grade.length ? it.grade.some((g, k) => n(`${it.i}|${k}`) > g.saldo) : it.c > it.saldo));
  // sugestão: cada conta em aberto diminui na mesma proporção do pedido (o total cancela todas; no saldo, ficam as da NF)
  const sug = (c) => (parcial ? r2(c.valor * (d.total > 0 ? Math.max(0, 1 - (valor || 0) / d.total) : 1)) : 0);
  const novo = (c) => (modo === "TOTAL" && !d.temNf ? 0 : contas[c.k] !== undefined ? deTxt(contas[c.k]) : sug(c));
  const maxDev = r2((d?.recebidas || []).filter((x) => x.base === "FIN").reduce((a, x) => a + x.valor, 0));
  const devX = dev || { data: "", valor: modo === "TOTAL" && !d?.temNf ? paraTxt(maxDev) : "", pix: "" };
  const contaRuim = d?.contas.some((c) => { const v = novo(c); return v === null || v > c.valor + 0.005; });
  const falta = !modo ? "Escolha o tipo de cancelamento." : parcial && !(pecas > 0 || (!d.pecas && valor > 0)) ? "Informe as peças a cancelar." : passou ? (d.temNf ? "Há quantidade maior que o saldo a faturar." : "Há quantidade maior que a do pedido.") : parcial && pecas > d.pecasSaldo ? `Só ${num(d.pecasSaldo)} peça(s) ainda não foram faturadas.`
    : parcial && d.pecas > 0 && pecas === d.pecasSaldo ? `Você marcou todas as peças: use "${d.temNf ? "Cancelar o saldo" : "Cancelar tudo"}".` : valor === null ? "Valor cancelado inválido." : parcial && valor > d.saldo + 0.01 ? "O valor passa do que falta faturar." : contaRuim ? "Confira o novo valor das contas." : !parcial && !d.temNf && d.recebido > 0 && !destino ? "Escolha o destino do valor já recebido." : destino === "DEVOLVER" && faltaDev(devX, maxDev) ? faltaDev(devX, maxDev) : motivo.trim().length < 5 ? "Escreva o motivo." : "";
  const enviar = async () => {
    if (falta) return setErro(falta);
    const txt = parcial ? `Cancelar ${num(pecas)} peça(s) do pedido ${numero}, ${brl(valor)}?` : d.temNf ? `Cancelar o saldo do pedido ${numero} (${brl(d.saldo)}) e encerrar como faturado?` : `Cancelar o pedido ${numero} inteiro, ${brl(d.total)}?`;
    if (!(await confirmar(`${txt}\n\nDá para desfazer depois em Cancelados.`))) return;
    setBusy(true); setErro("");
    const r = await post(user, { acao: "cancelar", numero, tipo: parcial ? "PARCIAL" : "TOTAL", motivo, destino: destino || null, ...(destino === "DEVOLVER" ? { devolucao: { data: devX.data, valor: deTxt(devX.valor), pix: devX.pix } } : {}), ...(parcial ? { valor, itens: itens.filter((x) => x.c > 0).map((x) => (x.grade.length ? { i: x.i, grade: x.grade.map((_, k) => n(`${x.i}|${k}`)) } : { i: x.i, qtd: x.c })) } : {}), contas: d.contas.map((c) => ({ k: c.k, valor: novo(c) })) });
    setBusy(false);
    if (r.error) return setErro(r.error);
    setFim(r); onFeito?.();
  };
  const Opc = ({ k, t, s }) => <button type="button" aria-pressed={modo === k} onClick={() => { setModo(k); setErro(""); }} className="rounded-lg p-3 text-left flex-1" style={{ border: `2px solid ${modo === k ? C.accent : C.line}`, background: modo === k ? C.accentSoft : "#fff" }}><div className="font-semibold" style={{ color: C.navy }}>{t}</div><div className="text-xs" style={{ color: C.sub }}>{s}</div></button>;
  if (fim) return (
    <Janela titulo={`Pedido ${numero}: ${fim.tipo === "PARCIAL" ? "cancelado em parte" : fim.tipo === "SALDO" ? "saldo cancelado" : "cancelado"}`} onClose={onClose} largura={620} rodape={<button onClick={onClose} className="ce-bt ce-bt-p ml-auto px-4 py-2 rounded-lg text-sm font-semibold" style={{ background: C.navy, color: "#fff" }}>Fechar</button>}>
      <div>{num(fim.pecas)} peça(s) e {brl(fim.valor)} saíram da operação e da previsão.{fim.contas > 0 ? ` ${fim.contas} conta(s) a receber ajustada(s).` : ""}</div>
      {fim.devolucao && <div className="mt-2">Devolução de <b>{brl(fim.devolucao.valor)}</b> lançada no Contas a pagar para {dBR(fim.devolucao.data)}.</div>}
      {fim.avisos.length > 0 && <div className="mt-3 rounded-lg p-3" style={{ background: C.yellowSoft }}><div className="font-semibold mb-1" style={{ color: C.yellow }}>Falta fazer</div><ul className="list-disc pl-5 space-y-1">{fim.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
    </Janela>);
  return (
    <Janela titulo={`Cancelar pedido ${numero}`} sub={d && `${d.cliente} · ${num(d.pecas)} pç · ${brl(d.total)}${d.temNf ? ` · falta faturar ${num(d.pecasSaldo)} pç, ${brl(d.saldo)}` : ""}`} onClose={onClose}
      rodape={d && !d.bloqueio ? <><span className="text-xs flex-1" style={{ color: erro ? C.red : C.sub }}>{erro || falta}</span><button onClick={onClose} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Voltar</button>
        <button onClick={enviar} disabled={busy || !!falta} className="ce-bt ce-bt-p ce-bt-r px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5" style={{ background: C.red, color: "#fff", opacity: busy || falta ? 0.5 : 1 }}>{busy && <Loader2 size={14} className="animate-spin" />} Confirmar cancelamento</button></> : null}>
      {!d ? (erro ? <div style={{ color: C.red }}>{erro}</div> : <Loader2 size={18} className="animate-spin" style={{ color: C.sub }} />) : d.bloqueio ? <div className="rounded-lg p-3" style={{ background: C.yellowSoft }}>{d.bloqueio}</div> : <div className="space-y-4">
        <div className="flex gap-2">
          <Opc k="TOTAL" t={d.temNf ? "Cancelar o saldo" : "Cancelar tudo"} s={d.temNf ? "Cancela o que falta faturar e encerra o pedido. As NFs emitidas não mudam." : "O pedido sai da operação, das compras e do financeiro."} />
          <Opc k="PARCIAL" t="Cancelar parte" s="Escolha as peças. O pedido continua com o restante." />
        </div>
        {modo && d.temNf && !d.porItem && <div className="rounded-lg p-3" style={{ background: C.yellowSoft }}>Não consegui ler nas NFs quais itens já saíram. {parcial ? `O limite é o total: ${num(d.pecasSaldo)} peça(s). Confira na NF antes de escolher os itens.` : "O saldo é cancelado pelo total do pedido."}</div>}
        {/* v1813 — o que sai no cancelamento do saldo: só o que não foi faturado */}
        {modo === "TOTAL" && d.temNf && d.porItem && <div className="rounded-lg overflow-x-auto" style={{ border: `1px solid ${C.line}` }}>
          <table className="w-full text-sm"><thead style={{ background: C.panel2, color: C.sub }} className="text-xs"><tr><th className="text-left px-3 py-2">Item</th><th className="text-right px-3">Pedido</th><th className="text-right px-3">Já faturado</th><th className="text-right px-3">Será cancelado</th></tr></thead>
            <tbody>{d.itens.map((it) => <tr key={it.i} style={{ borderTop: `1px solid ${C.line}` }}><td className="px-3 py-2">{it.descricao}{it.saldo > 0 && it.grade.length > 0 && <div className="text-[11px]" style={{ color: C.sub }}>{it.grade.filter((g) => g.saldo > 0).map((g) => `${g.tam} ${num(g.saldo)}`).join(" · ")}</div>}</td><td className="px-3 text-right tabular-nums">{num(it.qtd)}</td><td className="px-3 text-right tabular-nums">{num(it.faturada)}</td><td className="px-3 text-right tabular-nums font-semibold" style={{ color: it.saldo > 0 ? C.red : C.sub }}>{it.saldo > 0 ? num(it.saldo) : "—"}</td></tr>)}
              <tr style={{ borderTop: `1px solid ${C.line}`, background: C.panel2 }} className="font-semibold"><td className="px-3 py-2">Total</td><td className="px-3 text-right">{num(d.pecas)}</td><td className="px-3 text-right">{num(d.pecasFaturadas)}</td><td className="px-3 text-right whitespace-nowrap">{num(d.pecasSaldo)} pç · {brl(d.saldo)}</td></tr></tbody></table></div>}
        {parcial && d.itens.length > 0 && <div className="rounded-lg overflow-x-auto" style={{ border: `1px solid ${C.line}` }}>
          <table className="w-full text-sm"><thead style={{ background: C.panel2, color: C.sub }} className="text-xs"><tr><th className="text-left px-3 py-2">Item</th><th className="text-left px-3">Peças a cancelar</th><th className="text-right px-3">Total</th><th className="text-right px-3">Valor</th></tr></thead>
            <tbody>{itens.filter((it) => it.saldo > 0).map((it) => <tr key={it.i} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="px-3 py-2" style={{ maxWidth: 260 }}>{it.descricao}<div className="text-[11px]" style={{ color: C.sub }}>{num(it.qtd)} pç no pedido{it.faturada > 0 ? ` · ${num(it.faturada)} já faturada(s)` : ""}</div>
                <button type="button" className="text-[11px] font-semibold" style={{ color: C.accent }} onClick={() => setQ((x) => { const y = { ...x }, tudo = it.c < it.saldo; if (it.grade.length) it.grade.forEach((g, k) => { y[`${it.i}|${k}`] = tudo && g.saldo > 0 ? String(g.saldo) : ""; }); else y[`${it.i}|`] = tudo ? String(it.saldo) : ""; return y; })}>{it.c < it.saldo ? (it.faturada > 0 ? "cancelar o saldo do item" : "cancelar o item todo") : "limpar"}</button></td>
              <td className="px-3 py-2"><div className="flex flex-wrap gap-2">{(it.grade.length ? it.grade.map((g, k) => [`${it.i}|${k}`, g.tam, g.saldo]) : [[`${it.i}|`, "", it.saldo]]).filter(([, , m]) => m > 0).map(([k, tam, m]) => <label key={k} className="text-center text-[11px]" style={{ color: C.sub }}>{tam ? `${tam} ` : ""}({num(m)})<input aria-label={`Cancelar ${it.descricao} ${tam}`} value={q[k] || ""} inputMode="numeric" placeholder="0" onChange={(e) => setQ((x) => ({ ...x, [k]: e.target.value.replace(/\D/g, "") }))} className={`${inp} block text-center`} style={{ ...inpS, width: 58, borderColor: n(k) > m ? C.red : C.line }} /></label>)}</div></td>
              <td className="px-3 py-2 text-right tabular-nums font-semibold">{it.c ? num(it.c) : "—"}</td><td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{it.c ? brl(it.v) : "—"}</td></tr>)}</tbody></table></div>}
        {parcial && <div className="flex items-center gap-3 flex-wrap"><label className="flex items-center gap-2">Valor cancelado (R$)<input aria-label="Valor cancelado" value={valorTxt === null ? paraTxt(calc) : valorTxt} onChange={(e) => setValorTxt(e.target.value)} className={`${inp} text-right`} style={{ ...inpS, width: 120 }} /></label>
          {valorTxt !== null && <button type="button" onClick={() => setValorTxt(null)} className="text-xs font-semibold" style={{ color: C.accent }}>usar o calculado ({brl(calc)})</button>}
          <span className="ml-auto">Fica: <b>{num(d.pecas - pecas)} pç · {brl(d.total - (valor || 0))}</b></span></div>}
        {modo && d.contas.length > 0 && <div><div className="font-semibold mb-1" style={{ color: C.navy }}>Contas a receber em aberto</div>
          {!parcial && !d.temNf ? <div className="text-xs mb-1" style={{ color: C.sub }}>Serão canceladas.</div> : <div className="text-xs mb-1" style={{ color: C.sub }}>{parcial ? "Sugestão proporcional ao que foi cancelado. Ajuste se combinou diferente; zero cancela a conta." : "Zero cancela a conta. Se alguma é da parte já faturada, digite o valor que fica."}</div>}
          <table className="w-full text-sm"><tbody>{d.contas.map((c) => <tr key={c.k} style={{ borderTop: `1px solid ${C.line}` }}><td className="py-1.5">{c.titulo}{c.boleto && <span className="text-[11px]" style={{ color: C.yellow }}> · boleto no banco</span>}</td><td className="py-1.5 whitespace-nowrap" style={{ color: C.sub }}>{dBR(c.vencimento)}</td><td className="py-1.5 text-right whitespace-nowrap">{brl(c.valor)}</td>
            <td className="py-1.5 pl-3 text-right" style={{ width: 150 }}>{!parcial && !d.temNf ? <span style={{ color: C.red }}>cancela</span> : <input aria-label={`Novo valor · ${c.titulo}`} value={contas[c.k] !== undefined ? contas[c.k] : paraTxt(sug(c))} onChange={(e) => setContas((x) => ({ ...x, [c.k]: e.target.value }))} className={`${inp} text-right`} style={{ ...inpS, width: 120 }} />}</td></tr>)}</tbody></table></div>}
        {modo && d.recebido > 0 && <div className="rounded-lg p-3" style={{ background: C.yellowSoft }}><div><b>Já recebido do cliente: {brl(d.recebido)}.</b> Essas contas não mudam.</div>
          {<label className="flex items-center gap-2 mt-2">O que fazer com o valor?<select aria-label="Destino do valor recebido" value={destino} onChange={(e) => setDestino(e.target.value)} className={inp} style={inpS}><option value="">{parcial || d.temNf ? "Nada a devolver" : "Escolha…"}</option>{DESTINOS.filter(([k]) => k !== "DEVOLVER" || maxDev > 0).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>}
          {destino === "DEVOLVER" && <CamposDevolucao x={devX} setX={setDev} />}</div>}
        {modo && <label className="block">Motivo do cancelamento<textarea aria-label="Motivo do cancelamento" rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} className={`${inp} block w-full mt-1`} style={inpS} /></label>}
      </div>}
    </Janela>
  );
}

export function CanceladosModal({ user, onClose, onFeito }) {
  const [l, setL] = useState(null), [erro, setErro] = useState(""), [busy, setBusy] = useState(null), [dev, setDev] = useState(null);   // dev: { id, data, valor, pix }
  const ler = () => fetch(`${URL_}?u=${user.id}&lista=1`, { cache: "no-store" }).then((r) => r.json()).then((x) => (x.error ? setErro(x.error) : setL(x.itens))).catch(() => setErro("Não consegui ler os cancelados."));
  useEffect(() => { ler(); }, []);
  const desfazer = async (x) => {
    if (!(await confirmar(`Desfazer o cancelamento do pedido ${x.numero} (${x.cliente})?\n\nAs peças, o valor e as contas a receber voltam como estavam.`))) return;
    setBusy(x.id); const r = await post(user, { acao: "desfazer", numero: x.numero }); setBusy(null);
    if (r.error) return alerta(r.error);
    if (r.avisos?.length) alerta(`Cancelamento desfeito. Confira:\n\n${r.avisos.map((a) => `• ${a}`).join("\n")}`);
    ler(); onFeito?.();
  };
  const lancar = async (x) => {
    const f = faltaDev(dev, x.recebido); if (f) return alerta(f);
    setBusy(x.id); const r = await post(user, { acao: "devolucao", numero: x.numero, evento: x.id, devolucao: { data: dev.data, valor: deTxt(dev.valor), pix: dev.pix } }); setBusy(null);
    if (r.error) return alerta(r.error);
    setDev(null); alerta(`Devolução de ${brl(r.devolucao.valor)} lançada no Contas a pagar para ${dBR(r.devolucao.data)}.`); ler();
  };
  const TIPO = { TOTAL: "Pedido inteiro", PARCIAL: "Em parte", SALDO: "Saldo" };
  return (
    <Janela titulo="Pedidos cancelados" sub={l ? `${l.length} cancelamento(s) · ${num(l.reduce((a, x) => a + (x.pecas || 0), 0))} pç · ${brl(l.reduce((a, x) => a + x.valor, 0))}` : null} onClose={onClose} largura={980}>
      {erro ? <div style={{ color: C.red }}>{erro}</div> : !l ? <Loader2 size={18} className="animate-spin" style={{ color: C.sub }} /> : !l.length ? <div className="text-center py-6" style={{ color: C.sub }}>Nenhum pedido cancelado.</div> : (
        <table className="w-full text-sm"><thead className="text-xs" style={{ color: C.sub }}><tr><th className="text-left px-2 py-1.5">Pedido</th><th className="text-left px-2">Cliente e motivo</th><th className="text-left px-2">Cancelado</th><th className="text-right px-2">Peças</th><th className="text-right px-2">Valor</th><th className="text-left px-2">Quando</th><th /></tr></thead>
          <tbody>{l.map((x) => <tr key={`${x.numero}|${x.id}`} style={{ borderTop: `1px solid ${C.line}`, verticalAlign: "top" }}>
            <td className="px-2 py-2 font-semibold" style={{ color: C.navy }}>{x.numero}</td>
            <td className="px-2 py-2">{x.cliente}<div className="text-xs" style={{ color: C.sub }}>{x.motivo}</div>{x.recebido > 0 && (x.destino || x.tipo !== "PARCIAL") && <div className="text-xs" style={{ color: C.yellow }}>Recebido {brl(x.recebido)}{x.destino ? ` · ${x.destino}` : ""}{x.devolucao ? `: ${brl(x.devolucao.valor)} no Contas a pagar em ${dBR(x.devolucao.data)}` : ""}</div>}
              {x.devolver && dev?.id !== x.id && <button type="button" onClick={() => setDev({ id: x.id, data: "", valor: paraTxt(x.recebido), pix: "" })} className="text-xs font-semibold mt-1" style={{ color: C.accent }}>Lançar devolução</button>}
              {dev?.id === x.id && <div className="rounded-lg p-2 mt-1" style={{ background: C.yellowSoft }}><CamposDevolucao x={dev} setX={setDev} /><div className="flex gap-3 mt-2"><button type="button" disabled={busy === x.id} onClick={() => lancar(x)} className="ce-bt ce-bt-p px-3 py-1 rounded text-xs font-semibold" style={{ background: C.navy, color: "#fff" }}>Lançar no Contas a pagar</button><button type="button" onClick={() => setDev(null)} className="text-xs" style={{ color: C.sub }}>Voltar</button></div></div>}</td>
            <td className="px-2 py-2">{TIPO[x.tipo]}{x.itens.map((i, k) => <div key={k} className="text-xs" style={{ color: C.sub }}>{num(i.qtd)} × {i.descricao}{i.tams.length ? ` (${i.tams.map((t) => `${t.tam} ${t.qtd}`).join(", ")})` : ""}</div>)}</td>
            <td className="px-2 py-2 text-right tabular-nums">{num(x.pecas)}</td><td className="px-2 py-2 text-right tabular-nums whitespace-nowrap">{brl(x.valor)}</td>
            <td className="px-2 py-2 text-xs whitespace-nowrap" style={{ color: C.sub }}>{new Date(x.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}<div>{x.por}</div></td>
            <td className="px-2 py-2 text-right">{x.podeDesfazer && <button disabled={busy === x.id} onClick={() => desfazer(x)} className="flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold ml-auto" style={{ border: `1px solid ${C.line}`, color: C.navy }}>{busy === x.id ? <Loader2 size={12} className="animate-spin" /> : <Undo2 size={12} />} Desfazer</button>}</td></tr>)}</tbody></table>)}
    </Janela>
  );
}
