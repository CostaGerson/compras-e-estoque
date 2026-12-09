// v1475 — Financeiro › Pedidos em andamento: o MESMO conjunto e a MESMA ordem da Operação (pedidos em andamento da tela da
//   Produção), só da MERIDIAN (NORT, loja física e portal da NORT fora), com o lado financeiro de cada pedido:
//   peças e valor a faturar, entrega prevista (fim da programação do PCP), condição, já recebido, a receber no mês e fora do mês
//   (contas do contas a receber + previsão das parcelas ainda não lançadas). Lido a cada abertura (a Operação é a fonte).
import { prisma } from "@/lib/prisma";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

// a Operação, com cache curto (as duas telas leem a mesma coisa)
let _op = null;
export async function operacaoAtual(maxIdade = 20000) {
  if (_op && Date.now() - _op.em < maxIdade) return _op.d;
  const d = await (await import("@/lib/producaoGestao")).gestaoProducao();
  _op = { em: Date.now(), d };
  return d;
}
export const emAndamentoOp = (p) => p.emAndamento ?? (!p.faturado && p.faturar !== "SEM_NOTA");
// ordem padrão da lista da Operação: etapa do PCP (a que vem antes primeiro), depois o prazo
export const ordemOp = (a, b) => ((a.faseIdx < 0 ? 99 : a.faseIdx) - (b.faseIdx < 0 ? 99 : b.faseIdx)) || String(a.prazo || "9").localeCompare(String(b.prazo || "9"));

export async function financeiroAndamento({ competencia } = {}) {
  const hoje = hojeISO();
  const comp = /^\d{4}-\d{2}$/.test(competencia || "") ? competencia : hoje.slice(0, 7);
  // previsão das parcelas ainda não lançadas (mesma regra de sempre; também atualiza a programação e o faturamento automático)
  const { listarPedidos, ehInterno } = await import("@/lib/pedidos");
  let prevPorNum = {};
  try { const lp = await listarPedidos({ competencia: comp }); for (const p of lp.pedidos || []) prevPorNum[p.numero] = p.previsao; } catch (e) { console.log("fin/andamento previsão:", e.message); }
  const op = await operacaoAtual(5000);
  const ems = (op.pedidos || []).filter(emAndamentoOp);
  const nums = ems.map((p) => p.numero);
  const pvs = nums.length ? await prisma.pedidoVenda.findMany({ where: { numero: { in: nums } },
    select: { numero: true, cliente: true, cnpj: true, condicao: true, interno: true, total: true, status: true, nfsFaturadas: true, nfNumero: true, faturamentoPendente: true, kmNfs: true,
      contasVinculadas: true, pagamento: true, entregaPrevista: true, cronoFimProgramado: true } }) : [];
  const PV = Object.fromEntries(pvs.map((p) => [p.numero, p]));
  // NORT / loja física / portal da NORT: fora (esta tela é só da Meridian)
  const pps = nums.length ? await prisma.pp.findMany({ where: { numero: { in: nums } }, select: { numero: true, canalVenda: true, extRef: true, portalClienteId: true, clienteNome: true } }).catch(() => []) : [];
  let nortId = null; try { nortId = (await (await import("@/lib/portalFin")).clienteNortRow())?.id || null; } catch {}
  const ehNort = (p) => {
    const pv = PV[p.numero], pp = pps.find((x) => x.numero === p.numero);
    return !!pv?.interno || ehInterno(pv?.cliente || p.cliente, pv?.cnpj) || /^NORT\b/i.test(String(p.cliente || ""))
      || !!pp?.canalVenda || String(pp?.extRef || "").startsWith("NORT|") || (nortId && pp?.portalClienteId === nortId);
  };
  const lista = ems.filter((p) => !ehNort(p)).sort(ordemOp);
  // contas a receber de cada pedido (do pedido, das NFs dele e as vinculadas à mão) — só as da Meridian
  const { contasDosPedidos } = await import("@/lib/pedidoContas");
  const cs = await contasDosPedidos(lista.map((p) => PV[p.numero]).filter(Boolean));
  const ids = [...new Set(Object.values(cs).flatMap((c) => c.titulos.filter((t) => t.base === "FIN").map((t) => t.id)))];
  const T = Object.fromEntries((ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } },
    select: { id: true, titulo: true, numeroDoc: true, valor: true, valorPago: true, status: true, vencimento: true, dataPagamento: true, antecipadoForma: true } }) : []).map((t) => [t.id, t]));
  const descT = (t) => [t.numeroDoc, t.titulo].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" · ").slice(0, 90);
  const pedidos = lista.map((p) => {
    const pv = PV[p.numero] || {};
    const tits = (cs[p.numero]?.titulos || []).filter((t) => t.base === "FIN").map((t) => T[t.id]).filter(Boolean);
    const recebido = tits.filter((t) => t.status === "PAGO").map((t) => ({ desc: descT(t), valor: r2(t.valorPago ?? t.valor), data: iso(t.dataPagamento), ...(t.antecipadoForma ? { obs: `antecipado (${t.antecipadoForma})` } : {}) }));
    const abertas = tits.filter((t) => !["PAGO", "CANCELADO"].includes(t.status)).map((t) => ({ desc: descT(t), valor: r2(t.valor), data: iso(t.vencimento), lancada: true, ...(iso(t.vencimento) < hoje ? { obs: "vencida" } : {}) }));
    const prev = prevPorNum[p.numero];
    const previstas = (prev?.parcelas || []).map((x) => ({ desc: x.tipo === "ENTRADA" ? "Entrada (a lançar)" : `Parcela ${x.n || ""}${x.de ? `/${x.de}` : ""} (prevista, após a NF/entrega)`, valor: r2(x.valor), data: x.data, previsto: true }));
    const aReceber = [...abertas, ...previstas].filter((x) => x.valor > 0.004).sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));
    const noMes = aReceber.filter((x) => !x.data || x.data.slice(0, 7) <= comp);
    const foraMes = aReceber.filter((x) => x.data && x.data.slice(0, 7) > comp);
    const soma = (l) => r2(l.reduce((s, x) => s + x.valor, 0));
    return {
      numero: p.numero, lancamento: p.lancamento || null, cliente: p.cliente, oc: p.oc || null, vendedor: p.vendedor || null, nItens: p.nItens, itensTxt: p.itensTxt || "",
      pecasFaturar: Number(p.pecasAberto ?? p.pecas) || 0, valorFaturar: r2(p.aFaturar ?? p.total), total: r2(p.total),
      entregaPrevista: p.previsto || null, prazo: p.prazo || null, status: p.status, fase: p.fase, faseIdx: p.faseIdx, critica: p.critica || null, situacaoPcp: p.situacaoPcp || null,
      condicao: pv.condicao || null,
      recebido: { total: soma(recebido), itens: recebido.sort((a, b) => String(a.data || "").localeCompare(String(b.data || ""))) },
      noMes: { total: soma(noMes), itens: noMes }, foraMes: { total: soma(foraMes), itens: foraMes },
    };
  });
  // previsão por mês (contas em aberto + previstas)
  const porMes = {};
  for (const p of pedidos) for (const x of [...p.noMes.itens, ...p.foraMes.itens]) { const c = (x.data || hoje).slice(0, 7) < hoje.slice(0, 7) ? hoje.slice(0, 7) : (x.data || hoje).slice(0, 7); porMes[c] = r2((porMes[c] || 0) + x.valor); }
  const soma = (f) => r2(pedidos.reduce((s, p) => s + f(p), 0));
  return {
    competencia: comp, hoje, sync: op.sync || null,
    resumo: { pedidos: pedidos.length, pecas: pedidos.reduce((s, p) => s + p.pecasFaturar, 0), valorFaturar: soma((p) => p.valorFaturar),
      recebido: soma((p) => p.recebido.total), noMes: soma((p) => p.noMes.total), foraMes: soma((p) => p.foraMes.total),
      pedidosNoMes: pedidos.filter((p) => p.noMes.total > 0).length, pedidosForaMes: pedidos.filter((p) => p.foraMes.total > 0).length,
      atrasados: pedidos.filter((p) => p.status === "ATRASADO").length, excluidosNort: ems.length - lista.length,
      porMes: Object.entries(porMes).sort().map(([c, v]) => ({ competencia: c, valor: v })) },
    pedidos,
  };
}
