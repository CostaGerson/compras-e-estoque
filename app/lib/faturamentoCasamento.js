// v555 — casamento NF de venda ↔ pedido em andamento, feito pelo operador (movimento fiscal ou lista da Produção).
// Regras: NF só atende um pedido; as peças da NF não podem passar das peças CONCLUÍDAS na expedição (PCP) que ainda não foram
// faturadas — peça em andamento não é faturada. O casamento grava a NF em nfsFaturadas do pedido (saldo em valor e peças),
// fatura o pedido quando completa (FATURADO com contas lançadas; senão "NF sem contas") e marca a nota com o pedido.
import { prisma } from "@/lib/prisma";
import { faseDe } from "@/lib/producaoGestao";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const so = (s) => String(s || "").replace(/\D/g, "");
const semZ = (n) => String(n || "").trim().replace(/^0+(?=\d)/, "");
const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const palavras = (s) => sem(s).replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["LTDA", "EIRELI", "S/A", "SA", "ME", "EPP", "DE", "DA", "DO"].includes(w));
const nomeParecido = (a, b) => { const A = palavras(a), B = new Set(palavras(b)); if (!A.length || !B.size) return 0; return A.filter((w) => B.has(w)).length / A.length; };
const normOc = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+/, "");
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// peças do pedido: total, concluídas na expedição (PCP), já faturadas e livres para faturar
export async function pecasDoPedidoInfo(p) {
  const { pecasDoPedido } = await import("@/lib/pedidos");
  const ci = (Array.isArray(p.cronoItens) ? p.cronoItens : []).filter((i) => !i.complemento);
  const emPcp = ci.length > 0;
  const concluidas = ci.filter((i) => faseDe(i.situacao, i.etapa) === "CONCLUIDO").reduce((a, i) => a + (Number(i.pecas ?? i.qtd) || 0), 0);
  const nfs = Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : [];
  const faturadas = nfs.reduce((a, n) => a + (Number(n.pecas) || 0), 0);
  const total = pecasDoPedido(p);
  return { total, emPcp, concluidas, faturadas, livres: emPcp ? Math.max(0, concluidas - faturadas) : null, valorFaturado: r2(nfs.reduce((a, n) => a + (Number(n.valor) || 0), 0)) };
}

// dados da NF para casar (do movimento fiscal)
async function nfDe(fn) {
  const { lerNfItens } = await import("@/lib/pedidos");
  const x = fn.xml ? lerNfItens(fn.xml) : null;
  return { id: fn.id, numero: semZ(fn.numero), chave: fn.chave || fn.chaveRegistro, emissao: fn.emissao ? new Date(fn.emissao).toISOString().slice(0, 10) : null,
    documento: so(fn.documento), parceiro: fn.parceiro, valor: r2(fn.valor), pecas: x ? x.itens.reduce((a, i) => a + (Number(i.qtd) || 0), 0) : null, oc: x ? x.oc : [], pedidoNumero: fn.pedidoNumero || null };
}

// onde a NF já está casada (outro pedido)
async function pedidoComNf(numero, chave) {
  const n = semZ(numero);
  const l = await prisma.pedidoVenda.findMany({ where: { OR: [{ nfsFaturadas: { array_contains: [{ numero: n }] } }, ...(chave ? [{ nfsFaturadas: { array_contains: [{ chave }] } }] : []), { nfNumero: { contains: n } }] }, select: { numero: true, nfNumero: true, nfsFaturadas: true } });
  return l.find((p) => (Array.isArray(p.nfsFaturadas) && p.nfsFaturadas.some((x) => semZ(x.numero) === n || (chave && x.chave === chave))) || String(p.nfNumero || "").split(/[,\s]+/).map(semZ).includes(n)) || null;
}

function avaliar(p, info, nf) {
  const doc = ((d) => (d.length > 11 && d.length < 14 ? d.padStart(14, "0") : d))(so(p.cnpj));   // v1255 — CNPJ do KM sem zeros
  const mesmoCnpj = doc && nf.documento && doc === nf.documento, mesmaEmpresa = doc.length === 14 && nf.documento.length === 14 && doc.slice(0, 8) === nf.documento.slice(0, 8);
  const nome = nomeParecido(p.cliente, nf.parceiro);
  const ocOk = p.oc && (nf.oc || []).some((o) => normOc(o) && (normOc(p.oc).includes(normOc(o)) || normOc(o).includes(normOc(p.oc))));
  const saldo = p.vlEntregar != null ? Number(p.vlEntregar) : Number(p.total) - info.valorFaturado;
  const valorOk = saldo > 0 && nf.valor <= saldo * 1.05 + 0.01;
  const valorExato = saldo > 0 && Math.abs(nf.valor - saldo) <= Math.max(1, saldo * 0.02);
  let cabe = true, motivo = null;
  if (nf.pecas != null && info.emPcp && nf.pecas > info.livres) { cabe = false; motivo = `NF com ${nf.pecas} peça(s); só ${info.livres} concluída(s) na expedição e não faturada(s)`; }
  if (nf.emissao && p.emissao && new Date(p.emissao).toISOString().slice(0, 10) > nf.emissao) { cabe = false; motivo = "pedido emitido depois da NF"; }
  const score = (mesmoCnpj ? 50 : mesmaEmpresa ? 40 : 0) + Math.round(nome * 25) + (ocOk ? 40 : 0) + (valorExato ? 20 : valorOk ? 8 : 0) + (cabe ? 10 : -30);
  return { score, cabe, motivo, mesmoCliente: mesmoCnpj || mesmaEmpresa || nome >= 0.5, ocOk, valorExato };
}
const linhaPedido = (p, info, a) => ({ numero: p.numero, cliente: p.cliente, oc: p.oc || null, total: r2(p.total), saldo: r2(p.vlEntregar != null ? p.vlEntregar : Number(p.total) - info.valorFaturado),
  pecas: info.total, concluidas: info.emPcp ? info.concluidas : null, faturadas: info.faturadas, livres: info.livres, emPcp: info.emPcp, situacaoPcp: p.cronoSituacao || null, ...a });

const SEL = { kmNumeros: true, id: true, numero: true, cliente: true, cnpj: true, oc: true, total: true, vlEntregar: true, qtEntregar: true, qtd: true, emissao: true, cronoItens: true, cronoSituacao: true, nfsFaturadas: true, status: true, interno: true, obs: true, itens: true };

// pedidos em andamento que a NF pode atender (melhores primeiro)
export async function candidatosParaNf(nf0) {
  const nf = { ...nf0, numero: semZ(nf0.numero), documento: so(nf0.documento), valor: r2(nf0.valor) };
  const ps = await prisma.pedidoVenda.findMany({ where: { status: "ANDAMENTO", interno: false }, select: SEL });
  const out = [];
  for (const p of ps) {
    const info = await pecasDoPedidoInfo(p);
    const a = avaliar(p, info, nf);
    if (!a.mesmoCliente && !a.ocOk) continue;
    out.push(linhaPedido(p, info, a));
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 8);
}
export async function candidatosParaNota(fiscalNotaId) {
  const fn = await prisma.fiscalNota.findUnique({ where: { id: Number(fiscalNotaId) } });
  if (!fn || fn.tipo !== "SAIDA") return { error: "NF de saída não encontrada." };
  const nf = await nfDe(fn);
  const ja = await pedidoComNf(nf.numero, nf.chave);
  return { nf, casadaCom: ja?.numero || null, candidatos: ja ? [] : await candidatosParaNf(nf) };
}

// NFs de venda do movimento fiscal ainda sem pedido que podem atender o pedido
export async function nfsParaPedido(numero) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) }, select: SEL });
  if (!p) return { error: "Pedido não encontrado." };
  const info = await pecasDoPedidoInfo(p);
  const desde = new Date((p.emissao ? new Date(p.emissao).getTime() : Date.now() - 365 * 864e5) - 5 * 864e5);
  const doc = so(p.cnpj);
  const fns = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", emissao: { gte: desde }, acao: { not: "CONTABILIDADE" }, OR: [...(doc.length === 14 ? [{ documento: { startsWith: doc.slice(0, 8) } }] : doc ? [{ documento: doc }] : []), { parceiro: { contains: palavras(p.cliente)[0] || "@@" } }] },
    orderBy: { emissao: "desc" }, take: 60 });
  const usados = await prisma.pedidoVenda.findMany({ select: { numero: true, nfNumero: true, nfsFaturadas: true } });
  const ligada = new Map();
  for (const x of usados) { for (const n of Array.isArray(x.nfsFaturadas) ? x.nfsFaturadas : []) ligada.set(semZ(n.numero), x.numero); for (const n of String(x.nfNumero || "").split(/[,\s]+/).filter(Boolean)) ligada.set(semZ(n), x.numero); }
  const out = [];
  for (const fn of fns) {
    if (/CANCELAD/i.test(fn.motivo || "") || (fn.natureza && !/VENDA/i.test(fn.natureza))) continue;
    const nf = await nfDe(fn);
    const dono = ligada.get(nf.numero);
    if (dono && dono !== p.numero) continue;
    const a = avaliar(p, info, nf);
    if (!a.mesmoCliente && !a.ocOk) continue;
    out.push({ ...nf, jaNestePedido: dono === p.numero, ...a, contas: (Array.isArray(fn.parcelas) ? fn.parcelas : []).filter((x) => x.tituloId).length });
  }
  return { pedido: linhaPedido(p, info, {}), nfs: out.sort((a, b) => Number(a.jaNestePedido) - Number(b.jaNestePedido) || b.score - a.score) };
}

// casa a NF (do movimento fiscal) com o pedido
export async function casarNf({ pedidoNumero, fiscalNotaId, quem }) {
  const fn = await prisma.fiscalNota.findUnique({ where: { id: Number(fiscalNotaId) } });
  if (!fn || fn.tipo !== "SAIDA") return { error: "NF de saída não encontrada no movimento fiscal." };
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(pedidoNumero) }, select: SEL });
  if (!p) return { error: "Pedido não encontrado." };
  if (p.status !== "ANDAMENTO") return { error: `Pedido ${p.numero} não está em andamento (${p.status}).` };
  const nf = await nfDe(fn);
  const ja = await pedidoComNf(nf.numero, nf.chave);
  if (ja) return ja.numero === p.numero ? { ok: true, pedido: p.numero, jaCasada: true } : { error: `A NF ${nf.numero} já está casada com o pedido ${ja.numero}.` };
  // v1334 — a NF foi gerada no KM para outro pedido: não casa
  { const { pedidosKmDaNf } = await import("@/lib/pedidos"); const ds = await pedidosKmDaNf(nf.numero);
    const kmP = [String(p.numero), ...String(p.kmNumeros || "").split(/[,\s]+/).filter(Boolean)];
    if (ds.length && !ds.some((x) => kmP.includes(x))) return { error: `A NF ${nf.numero} foi gerada no KM para o pedido ${ds.join(", ")}, não para o ${p.numero}.` }; }
  const info = await pecasDoPedidoInfo(p);
  const a = avaliar(p, info, nf);
  if (!a.cabe) return { error: `Não dá para casar a NF ${nf.numero} com o pedido ${p.numero}: ${a.motivo}. Peça em andamento não pode ser faturada.` };
  const { faturarOuPendurar } = await import("@/lib/pedidos");
  const lista = [...(Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []), { chave: nf.chave, numero: nf.numero, emissao: nf.emissao, valor: nf.valor, pecas: nf.pecas || 0, modo: "MANUAL", itens: {}, casadoPor: quem || null, casadoEm: new Date().toISOString(), fiscalNotaId: fn.id }];
  const valorFat = r2(lista.reduce((s, x) => s + (Number(x.valor) || 0), 0));
  const pecasFat = lista.reduce((s, x) => s + (Number(x.pecas) || 0), 0);
  const completo = info.total > 0 && pecasFat > 0 ? pecasFat >= info.total : valorFat >= Number(p.total) * 0.98;
  const nums = lista.map((x) => x.numero).join(", ");
  if (completo) {
    await faturarOuPendurar(p.id, p.cnpj, { status: "FATURADO", nfNumero: nums.slice(0, 190), faturadoEm: new Date(`${nf.emissao || new Date().toISOString().slice(0, 10)}T00:00:00Z`), nfsFaturadas: lista, vlEntregar: 0, qtEntregar: 0,
      obs: [p.obs, `FATURADO PELA(S) NF ${nums} — CASADA(S) POR ${quem || "—"}`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || "SISTEMA" }, "CASAMENTO MANUAL");
  } else {
    await prisma.pedidoVenda.update({ where: { id: p.id }, data: { nfsFaturadas: lista, vlEntregar: r2(Math.max(0, Number(p.total) - valorFat)), qtEntregar: info.total ? Math.max(0, info.total - pecasFat) : p.qtEntregar,
      obs: [String(p.obs || "").replace(/ · PARCIALMENTE FATURADO[^·]*/g, ""), `PARCIALMENTE FATURADO: NF ${nums} — ${pecasFat} de ${info.total || "?"} peças, ${brl(valorFat)}`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || "SISTEMA" } });
  }
  await prisma.fiscalNota.update({ where: { id: fn.id }, data: { pedidoNumero: p.numero } }).catch(() => null);
  try { const { efetivarFaturamentos } = await import("@/lib/pedidos"); await efetivarFaturamentos(); } catch {}
  return { ok: true, pedido: p.numero, nf: nf.numero, completo, pecas: nf.pecas, aviso: nf.pecas == null ? "NF sem XML: as peças não foram conferidas com a expedição." : !info.emPcp ? "Pedido fora do PCP: peças não conferidas com a expedição." : null };
}

// desfaz o casamento
export async function descasarNf({ pedidoNumero, numero, quem }) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(pedidoNumero) }, select: { ...SEL, faturamentoPendente: true } });
  if (!p) return { error: "Pedido não encontrado." };
  const n = semZ(numero);
  const antes = Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : [];
  const sai = antes.find((x) => semZ(x.numero) === n);
  if (!sai) return { error: `A NF ${n} não está casada com o pedido ${p.numero}.` };
  const lista = antes.filter((x) => semZ(x.numero) !== n);
  const { pecasDoPedido } = await import("@/lib/pedidos");
  const total = pecasDoPedido(p);
  const valorFat = r2(lista.reduce((s, x) => s + (Number(x.valor) || 0), 0)), pecasFat = lista.reduce((s, x) => s + (Number(x.pecas) || 0), 0);
  const nums = lista.map((x) => x.numero).join(", ") || null;
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { status: "ANDAMENTO", nfsFaturadas: lista, nfNumero: nums, faturadoEm: null, faturamentoPendente: null,
    vlEntregar: r2(Math.max(0, Number(p.total) - valorFat)), qtEntregar: total ? Math.max(0, total - pecasFat) : null,
    obs: [String(p.obs || "").split(" · ").filter((x) => !/^(FATURADO PELA|PARCIALMENTE FATURADO|FATURADO:)/.test(x)).join(" · "), `NF ${n} DESCASADA POR ${quem || "—"}`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || null } });
  await prisma.fiscalNota.updateMany({ where: { tipo: "SAIDA", numero: n, pedidoNumero: p.numero }, data: { pedidoNumero: null } }).catch(() => null);
  return { ok: true };
}

// financeiro do pedido: NFs casadas e as contas a receber delas
export async function financeiroPedido(p) {
  const nfs = Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : [];
  const out = [];
  for (const n of nfs) {
    const fn = n.fiscalNotaId ? await prisma.fiscalNota.findUnique({ where: { id: n.fiscalNotaId }, select: { id: true, parcelas: true, documento: true } })
      : await prisma.fiscalNota.findFirst({ where: { tipo: "SAIDA", numero: semZ(n.numero), ...(so(p.cnpj).length === 14 ? { documento: { startsWith: so(p.cnpj).slice(0, 8) } } : {}) }, select: { id: true, parcelas: true, documento: true } });
    const ids = (Array.isArray(fn?.parcelas) ? fn.parcelas : []).map((x) => Number(x.tituloId)).filter(Boolean);
    const ts = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } }, select: { id: true, titulo: true, valor: true, vencimento: true, status: true, dataPagamento: true, valorPago: true, cobranca: true, antecipadoForma: true }, orderBy: { vencimento: "asc" } }) : [];
    out.push({ numero: n.numero, emissao: n.emissao ? String(n.emissao).slice(0, 10) : null, valor: r2(n.valor), pecas: n.pecas || null, modo: n.modo || null, casadoPor: n.casadoPor || null, fiscalNotaId: fn?.id || null,
      contas: ts.map((t) => ({ id: t.id, titulo: t.titulo, valor: r2(t.valor), vencimento: t.vencimento.toISOString().slice(0, 10), status: t.status, dataPagamento: t.dataPagamento ? t.dataPagamento.toISOString().slice(0, 10) : null,
        antecipado: !!t.antecipadoForma || t.cobranca === "DESCONTADO" })) });
  }
  const contas = out.flatMap((n) => n.contas);
  // v1709 — a entrada do pedido (conta própria, antes da NF) também conta no recebido/em aberto do pedido
  let entrada = null;
  try {
    const e = await prisma.finTitulo.findFirst({ where: { tipo: "RECEBER", status: { not: "CANCELADO" }, chaveImport: `PED|${p.numero}|ENTRADA` },
      select: { id: true, titulo: true, valor: true, vencimento: true, status: true, dataPagamento: true } });
    if (e && !contas.some((c) => c.id === e.id)) {
      entrada = { id: e.id, titulo: e.titulo, valor: r2(e.valor), vencimento: e.vencimento.toISOString().slice(0, 10), status: e.status, dataPagamento: e.dataPagamento ? e.dataPagamento.toISOString().slice(0, 10) : null };
      contas.push(entrada);
    }
  } catch (e) { console.log("financeiro/entrada:", e.message); }
  // v557 — fretes (CT-e) das NFs casadas (entrega) e das OCs com itens do pedido (compra)
  let fretes = [];
  try { fretes = await (await import("@/lib/fretes")).fretesDoPedido(p, out.map((n) => n.fiscalNotaId)); } catch (e) { console.log("financeiro/fretes:", e.message); }
  return { nfs: out, fretes, entrada, contasTotal: r2(contas.reduce((s, c) => s + c.valor, 0)), recebido: r2(contas.filter((c) => c.status === "PAGO").reduce((s, c) => s + c.valor, 0)),
    emAberto: r2(contas.filter((c) => c.status === "ABERTO").reduce((s, c) => s + c.valor, 0)) };
}

// v556 — remove (uma vez) os casamentos NF ↔ pedido feitos pelas regras automáticas (itens, valor, KM, upload) a partir de out/2026.
// Ficam só os manuais (casamento na conferência/Produção e "Incluir faturamento"). Pedido volta para em andamento com o saldo.
const K_REMOVE = "FAT|REMOVE_AUTO_V556";
const MANUAIS = ["CASAMENTO MANUAL", "INCLUIR FATURAMENTO"];
const MARCAS = /^(FATURADO PELA\(S\) NF|FATURADO PELO VALOR DA NF|PARCIALMENTE FATURADO|FATURADO: NF)/;
export async function removerCasamentosAutomaticos({ desde = "2026-10-01" } = {}) {
  if (await prisma.finConfig.findUnique({ where: { chave: K_REMOVE } }).catch(() => null)) return null;
  const { pecasDoPedido, QUEM_KM } = await import("@/lib/pedidos");
  const d0 = new Date(`${desde}T00:00:00-03:00`);
  const l = await prisma.pedidoVenda.findMany({ where: { interno: false, updatedAt: { gte: d0 }, OR: [
    { status: "FATURADO", atualizadoPorNome: { in: ["SISTEMA", QUEM_KM] } }, { NOT: { faturamentoPendente: { equals: null } } }, { NOT: { nfsFaturadas: { equals: null } } }] },
    select: { id: true, numero: true, status: true, total: true, qtd: true, cronoItens: true, qtEntregar: true, obs: true, nfsFaturadas: true, faturamentoPendente: true, nfNumero: true, faturadoEm: true, atualizadoPorNome: true } });
  const log = [];
  for (const p of l) {
    const todas = Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : [];
    const manuais = todas.filter((x) => x.modo === "MANUAL");
    const pend = p.faturamentoPendente && !MANUAIS.includes(p.faturamentoPendente.origem) ? p.faturamentoPendente : null;
    const fatAuto = p.status === "FATURADO" && ["SISTEMA", QUEM_KM].includes(p.atualizadoPorNome) && !(manuais.length && /CASADA|INCLU[ÍI]DA|CASAMENTO MANUAL|INCLUIR FATURAMENTO/.test(String(p.obs || "")));
    if (!pend && !fatAuto && manuais.length === todas.length) continue;
    const total = pecasDoPedido(p);
    const vf = r2(manuais.reduce((s, x) => s + (Number(x.valor) || 0), 0)), pf = manuais.reduce((s, x) => s + (Number(x.pecas) || 0), 0);
    await prisma.pedidoVenda.update({ where: { id: p.id }, data: {
      status: "ANDAMENTO", nfsFaturadas: manuais, nfNumero: manuais.map((x) => x.numero).join(", ") || null, faturadoEm: null,
      faturamentoPendente: pend ? null : p.faturamentoPendente, vlEntregar: r2(Math.max(0, Number(p.total) - vf)), qtEntregar: total ? Math.max(0, total - pf) : null,
      obs: String(p.obs || "").split(" · ").filter((x) => !MARCAS.test(x)).join(" · ") || null, atualizadoPorNome: "SISTEMA (V556)" } });
    log.push({ pedido: p.numero, antes: p.status, nfs: todas.filter((x) => x.modo !== "MANUAL").map((x) => x.numero).concat(fatAuto ? String(p.nfNumero || "").split(/[,\s]+/).filter(Boolean) : []), pendente: pend?.nfNumero || null });
  }
  await prisma.finConfig.create({ data: { chave: K_REMOVE, valor: JSON.stringify({ em: new Date().toISOString(), desde, revertidos: log.length, pedidos: log }).slice(0, 60000) } });
  return log;
}

// v1346 — toda NF nasce do Monta notas de um pedido (KM) ou do "Emitir NF-e" do pedido: a origem diz o pedido, então a NF casa sozinha
//   (sem conferência de cliente/peças). Fontes: KmNotaPedido (Monta notas), NfeEmissao autorizada e FiscalNota de saída com o pedido.
//   Pedido completo → FATURADO (ou "NF sem contas" até as contas existirem); senão → faturamento parcial com o saldo de valor e peças.
const QUEM_ORIGEM = "AUTOMÁTICO (ORIGEM DA NF)";
let _ultAuto = 0;
export async function autoCasarPelaOrigem({ forcar = false, pedidos = null } = {}) {
  if (!forcar && Date.now() - _ultAuto < 3 * 60 * 1000) return null;
  _ultAuto = Date.now();
  const { faturarOuPendurar, pecasDoPedido, lerNfItens } = await import("@/lib/pedidos");
  // v1349 — pedidos do ERP redigitados no KM (outro número) para emitir a NF: ligação indicada pelo Gerson em 03/12/2026
  for (const [n, k] of [["26115010", "26110006"], ["26115024", "26110010"], ["26070053", "26060035"]]) await prisma.pedidoVenda.updateMany({ where: { numero: n, kmNumeros: null }, data: { kmNumeros: k } }).catch(() => null);
  const ps = await prisma.pedidoVenda.findMany({ where: { status: "ANDAMENTO", ...(pedidos ? { numero: { in: pedidos.map(String) } } : {}) }, select: { ...SEL, semNota: true, faturamentoPendente: true, kmNumeros: true } });
  if (!ps.length) return [];
  const kmDe = (p) => [p.numero, ...String(p.kmNumeros || "").split(/[,\s]+/).filter(Boolean)];
  const nums = ps.flatMap(kmDe);
  const [km, nfe, fns, canc] = await Promise.all([
    prisma.kmNotaPedido.findMany({ where: { pedido: { in: nums } } }).catch(() => []),
    prisma.nfeEmissao.findMany({ where: { pedidoNumero: { in: nums }, ambiente: "PRODUCAO", status: "AUTORIZADA", NOT: { origem: { in: ["PEDIDO_ENTREGA", "PEDIDO_REMESSA"] } } }, select: { numero: true, chave: true, valor: true, pedidoNumero: true, createdAt: true } }).catch(() => []),
    prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", pedidoNumero: { in: nums } }, select: { id: true, numero: true, chave: true, chaveRegistro: true, valor: true, emissao: true, pedidoNumero: true, motivo: true, natureza: true, xml: true, documento: true } }).catch(() => []),
    prisma.kmNfSaida.findMany({ where: { NOT: { canceladaEm: null } }, select: { numero: true } }).catch(() => []),
  ]);
  const cancKm = new Set(canc.map((x) => semZ(x.numero)));
  const venda = (fn) => !/CANCELAD/i.test(fn.motivo || "") && !(fn.natureza && !/VENDA|SERVI/i.test(fn.natureza));
  // NF de saída do movimento fiscal pelo número/chave (XML: peças; valor da NF)
  const nfNums = [...new Set([...km.map((x) => semZ(x.numero)), ...nfe.map((x) => semZ(x.numero))])];
  const fnsNum = nfNums.length ? await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", numero: { in: nfNums } }, select: { id: true, numero: true, chave: true, chaveRegistro: true, valor: true, emissao: true, pedidoNumero: true, motivo: true, natureza: true, xml: true, documento: true } }).catch(() => []) : [];
  const log = [];
  for (const p of ps) {
    if (p.semNota) continue;
    const ja = new Set((Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).map((x) => semZ(x.numero)));
    const doc8 = so(p.cnpj).padStart(14, "0").slice(0, 8);
    const fnDe = (n) => fnsNum.find((f) => semZ(f.numero) === n && (!so(f.documento) || so(f.documento).padStart(14, "0").slice(0, 8) === doc8 || f.pedidoNumero === p.numero)) || fns.find((f) => semZ(f.numero) === n && f.pedidoNumero === p.numero) || null;
    const novas = new Map();
    for (const k of km.filter((x) => kmDe(p).includes(x.pedido))) {
      const n = semZ(k.numero); if (ja.has(n) || cancKm.has(n)) continue;
      const fn = fnDe(n); if (fn && !venda(fn)) continue;
      novas.set(n, { numero: n, chave: fn?.chave || fn?.chaveRegistro || null, emissao: k.emissao ? new Date(k.emissao).toISOString().slice(0, 10) : fn?.emissao ? new Date(fn.emissao).toISOString().slice(0, 10) : null,
        valor: r2(k.valor), pecas: Number(k.pecas) || 0, fiscalNotaId: fn?.id || null, origem: "KM MONTA NOTAS" });
    }
    for (const e of nfe.filter((x) => x.pedidoNumero === p.numero)) {
      const n = semZ(e.numero); if (ja.has(n) || novas.has(n)) continue;
      const fn = fnDe(n); if (fn && !venda(fn)) continue;
      const x = fn?.xml ? lerNfItens(fn.xml) : null;
      novas.set(n, { numero: n, chave: e.chave, emissao: new Date(fn?.emissao || e.createdAt).toISOString().slice(0, 10), valor: r2(e.valor), pecas: x ? x.itens.reduce((a, i) => a + (Number(i.qtd) || 0), 0) : 0, fiscalNotaId: fn?.id || null, origem: "EMITIR NF-E DO PEDIDO" });
    }
    for (const fn of fns.filter((x) => x.pedidoNumero === p.numero)) {
      const n = semZ(fn.numero); if (ja.has(n) || novas.has(n) || !venda(fn) || cancKm.has(n)) continue;
      const x = fn.xml ? lerNfItens(fn.xml) : null;
      novas.set(n, { numero: n, chave: fn.chave || fn.chaveRegistro, emissao: fn.emissao ? new Date(fn.emissao).toISOString().slice(0, 10) : null, valor: r2(fn.valor), pecas: x ? x.itens.reduce((a, i) => a + (Number(i.qtd) || 0), 0) : 0, fiscalNotaId: fn.id, origem: "NF DO PEDIDO NO MOVIMENTO FISCAL" });
    }
    if (!novas.size) continue;
    // NF já casada com outro pedido (casamento manual antigo) não entra de novo
    const livres = [];
    for (const nf of novas.values()) {
      const dono = await pedidoComNf(nf.numero, nf.chave);
      const kmDaNf = (await prisma.kmNotaPedido.findMany({ where: { numero: nf.numero }, select: { pedido: true } }).catch(() => [])).map((x) => x.pedido);
      if (!dono || dono.numero === p.numero || (kmDaNf.some((x) => kmDe(p).includes(x)) && kmDaNf.includes(dono.numero))) livres.push(nf);   // NF de vários pedidos no Monta notas: cada um com a sua parte
    }
    if (!livres.length) continue;
    const agora = new Date().toISOString();
    const lista = [...(Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []), ...livres.map((nf) => ({ chave: nf.chave, numero: nf.numero, emissao: nf.emissao, valor: nf.valor, pecas: nf.pecas, modo: "ORIGEM", itens: {}, casadoPor: `${QUEM_ORIGEM} · ${nf.origem}`, casadoEm: agora, fiscalNotaId: nf.fiscalNotaId }))];
    const total = pecasDoPedido(p);
    const valorFat = r2(lista.reduce((s, x) => s + (Number(x.valor) || 0), 0));
    const pecasFat = lista.reduce((s, x) => s + (Number(x.pecas) || 0), 0);
    const completo = valorFat >= Number(p.total) * 0.98 || (total > 0 && pecasFat >= total);
    const numsTxt = lista.map((x) => x.numero).join(", ");
    if (completo) {
      const ult = livres.map((x) => x.emissao).filter(Boolean).sort().pop() || agora.slice(0, 10);
      await faturarOuPendurar(p.id, p.cnpj, { status: "FATURADO", nfNumero: numsTxt.slice(0, 190), faturadoEm: new Date(`${ult}T00:00:00Z`), nfsFaturadas: lista, vlEntregar: 0, qtEntregar: 0,
        obs: [String(p.obs || "").replace(/ · PARCIALMENTE FATURADO[^·]*/g, ""), `FATURADO PELA(S) NF ${numsTxt} — LIGADA(S) PELA ORIGEM`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: QUEM_ORIGEM }, "ORIGEM DA NF");
    } else {
      await prisma.pedidoVenda.update({ where: { id: p.id }, data: { nfsFaturadas: lista, nfNumero: numsTxt.slice(0, 190), vlEntregar: r2(Math.max(0, Number(p.total) - valorFat)), qtEntregar: total ? Math.max(0, total - pecasFat) : p.qtEntregar,
        obs: [String(p.obs || "").replace(/ · PARCIALMENTE FATURADO[^·]*/g, ""), `PARCIALMENTE FATURADO: NF ${numsTxt} — ${pecasFat} de ${total || "?"} peças, ${brl(valorFat)}`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: QUEM_ORIGEM } });
    }
    for (const nf of livres) if (nf.fiscalNotaId) await prisma.fiscalNota.update({ where: { id: nf.fiscalNotaId }, data: { pedidoNumero: p.numero } }).catch(() => null);
    log.push({ pedido: p.numero, nfs: livres.map((x) => `${x.numero} (${x.origem})`), completo, valorFat, pecasFat });
  }
  if (log.length) { try { const { efetivarFaturamentos } = await import("@/lib/pedidos"); await efetivarFaturamentos(); } catch {} }
  return log;
}
