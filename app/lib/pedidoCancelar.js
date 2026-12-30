// v1812 — Operação › Cancelar pedido em andamento: total, parcial (peças por tamanho) ou o saldo que falta faturar.
//   TOTAL   → status CANCELADO: sai da Operação, do Financeiro (previsão e contas em aberto), de Compras, da Estratégia e dos KPIs.
//   PARCIAL → o próprio pedido diminui (itens, grade, total e saldo): tudo que lê o pedido acompanha sem regra nova.
//   SALDO   → pedido com NF parcial: cancela o que falta e encerra como FATURADO; NF e contas dela não mudam.
//   Cada cancelamento é um evento em PedidoVenda.cancelamento.eventos, com o retrato de antes: dá para desfazer (o último primeiro).
//   Conta já recebida nunca é mexida: fica o aviso e o destino combinado (devolver, crédito, retido).
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { valorFaturadoNfs, saldoAFaturar } from "@/lib/pedidos";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const json = (x) => JSON.parse(JSON.stringify(x ?? null));
const brl = (n) => `R$ ${r2(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const hojeBR = () => new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const lista = (x) => (Array.isArray(x) ? x : []);
export const DESTINOS = { DEVOLVER: "Devolver ao cliente", CREDITO: "Fica de crédito para o cliente", RETIDO: "Fica com a Meridian", DEFINIR: "A definir" };
export const eventosDe = (p) => lista(p?.cancelamento?.eventos);
export const ativos = (p) => eventosDe(p).filter((e) => !e.desfeitoEm);
export const resumoCancelado = (p) => { const l = ativos(p); return l.length ? { valor: r2(l.reduce((a, e) => a + e.valor, 0)), pecas: l.reduce((a, e) => a + (Number(e.pecas) || 0), 0), tipo: l[l.length - 1].tipo, motivo: l[l.length - 1].motivo } : null; };

const qtdItem = (it) => Number(it?.qtd) || lista(it?.grade).reduce((a, g) => a + (Number(g.qtd) || 0), 0);
const pecasDe = (p) => lista(p.itens).reduce((a, it) => a + qtdItem(it), 0) || Number(p.qtd) || 0;
const temNf = (p) => valorFaturadoNfs(p) > 0 || lista(p.nfsFaturadas).length > 0;
function pecasFaturadas(p) {
  const tot = pecasDe(p), t = Number(p.total) || 0;
  return lista(p.nfsFaturadas).reduce((a, n) => a + (Number(n.pecas) || (t > 0 ? Math.round(tot * Math.min(1, (Number(n.valor) || 0) / t)) : 0)), 0);
}
// preço efetivo por peça: o do item, com o desconto/ajuste do total do pedido (o frete não entra)
function fator(p) {
  const its = lista(p.itens).reduce((a, it) => a + qtdItem(it) * (Number(it.preco) || 0), 0);
  return its > 0 ? Math.max(0, (Number(p.total) || 0) - (Number(p.frete) || 0)) / its : 0;
}
// v1813 — o que já saiu em NF, por item e tamanho (mesmo casamento do saldo da NF-e). ok = as NFs foram lidas e batem com as peças faturadas
async function faturadoPorItem(p) {
  if (!temNf(p)) return { ok: true, de: () => 0 };
  try {
    const { jaFaturado } = await import("@/lib/nfePedido"), { casarFaturado } = await import("@/lib/saldoNf");
    const linhas = lista(p.itens).flatMap((it, i) => (lista(it.grade).length ? it.grade.map((g, k) => ({ g, k })) : [{ g: { tam: "", qtd: qtdItem(it) }, k: "" }]).filter(({ g }) => Number(g.qtd) > 0)
      .map(({ g, k }) => ({ i, k, codigo: g.cod || it.codigo || "", codigoProduto: it.codigo || "", tam: g.tam || "", descricao: g.tam ? `${it.descricao} - ${g.tam}` : it.descricao || "", base: it.descricao || "", pedida: Number(g.qtd) })));
    const nf = await jaFaturado(p, "PRODUCAO"), sobra = casarFaturado(linhas, nf.itens);
    const m = new Map(linhas.map((l) => [`${l.i}|${l.k}`, l.faturada])), soma = linhas.reduce((a, l) => a + l.faturada, 0);
    return { ok: !nf.semXml && !sobra.length && soma > 0 && soma === pecasFaturadas(p), de: (i, k = "") => m.get(`${i}|${k}`) || 0 };
  } catch (e) { console.log("cancelar/faturado por item:", e.message); return { ok: false, de: () => 0 }; }
}
const SEM_ITEM = { ok: false, de: () => 0 };
// tudo o que falta faturar, no formato da escolha da tela
const escolhaDoSaldo = (p, f) => lista(p.itens).map((it, i) => (lista(it.grade).length ? { i, grade: it.grade.map((g, k) => Math.max(0, (Number(g.qtd) || 0) - f.de(i, k))) } : { i, qtd: Math.max(0, qtdItem(it) - f.de(i)) }));
export function bloqueioCancelar(p) {
  if (!p) return "Pedido não encontrado.";
  if (p.status === "CANCELADO") return "Este pedido já está cancelado.";
  if (p.status === "FATURADO") return `Pedido já faturado${p.nfNumero ? ` (NF ${p.nfNumero})` : ""}: cancele a NF no Movimento fiscal (ou lance a nota de devolução) antes. Com a NF cancelada, o pedido volta para a faturar e pode ser cancelado aqui.`;
  if (p.semNota) return "Pedido faturado sem NF: use Faturar › Desfazer sem NF antes de cancelar.";
  if (p.faturamentoPendente) return "Há NF emitida deste pedido com as contas ainda não lançadas: lance as contas (ou cancele a NF) antes.";
  return null;
}

// contas do pedido: em aberto que o cancelamento pode mudar, as da NF (não mudam) e o que já foi recebido
async function contasDe(p) {
  const n = p.numero;
  const ts = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: { not: "CANCELADO" }, OR: [{ chaveImport: { startsWith: `PED|${n}|` } }, { chaveImport: { startsWith: `PV:${n}:` } }, { chaveImport: `NORTPED|${n}` }, { chaveImport: { startsWith: `NORTPED|${n}|` } }] }, orderBy: { vencimento: "asc" } });
  const pt = await prisma.portalFinTitulo.findMany({ where: { tipo: "RECEBER", status: { not: "CANCELADO" }, chave: { startsWith: `PED|${n}|` } }, orderBy: { vencimento: "asc" } });
  const daNf = new Set();
  if (temNf(p)) for (const f of await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", pedidoNumero: n }, select: { parcelas: true } })) for (const x of lista(f.parcelas)) if (x?.tituloId) daNf.add(Number(x.tituloId));
  const out = { abertas: [], nf: [], recebidas: [] };
  for (const [base, l] of [["FIN", ts], ["PORTAL", pt]]) for (const t of l) {
    const c = { k: `${base}#${t.id}`, id: t.id, base, titulo: t.titulo || t.descricao, valor: r2(t.valor), vencimento: iso(t.vencimento), status: t.status, boleto: !!(t.nossoNumero && (t.remessa || t.registradoEm)) };
    if (t.status === "PAGO") out.recebidas.push({ ...c, valor: r2(t.valorPago ?? t.valor), antecipada: !!t.antecipadoForma });
    else if (base === "FIN" && (daNf.has(t.id) || (temNf(p) && /\bNF\s*\d/i.test(String(t.titulo || ""))))) out.nf.push(c);
    else out.abertas.push(c);
  }
  return out;
}

export async function previaCancelar(numero) {
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!p) return { error: "Pedido não encontrado." };
  const c = await contasDe(p), fatPecas = pecasFaturadas(p), pecas = pecasDe(p), saldo = saldoAFaturar(p), f = fator(p);
  const fi = await faturadoPorItem(p), porItem = fi.ok ? fi : SEM_ITEM;
  const compras = await prisma.compraItem.findMany({ where: { pedidoNumero: p.numero }, select: { status: true, liberadoEm: true } });
  return {
    numero: p.numero, cliente: p.cliente, total: r2(p.total), saldo, pecas, pecasFaturadas: fatPecas, pecasSaldo: Math.max(0, pecas - fatPecas), temNf: temNf(p), interno: !!p.interno,
    situacao: p.cronoSituacao || null, bloqueio: bloqueioCancelar(p), porItem: fi.ok,
    itens: lista(p.itens).map((it, i) => ({ i, codigo: it.codigo || null, descricao: it.descricao || `Item ${i + 1}`, qtd: qtdItem(it), preco: Math.round((Number(it.preco) || 0) * f * 1e6) / 1e6, grade: lista(it.grade).map((g, k) => { const q = Number(g.qtd) || 0, ft = porItem.de(i, k); return { tam: g.tam, qtd: q, faturada: ft, saldo: q - ft }; }) }))
      .map((x) => { const ft = x.grade.length ? x.grade.reduce((a, g) => a + g.faturada, 0) : porItem.de(x.i); return { ...x, faturada: ft, saldo: x.qtd - ft }; }).filter((x) => x.qtd > 0),
    contas: c.abertas, contasNf: c.nf, recebidas: c.recebidas, recebido: r2(c.recebidas.reduce((a, x) => a + x.valor, 0)),
    compras: { emCompras: compras.filter((x) => !x.liberadoEm && !["ENTREGUE", "ESTOQUE"].includes(x.status)).length, atendidos: compras.filter((x) => x.liberadoEm || ["ENTREGUE", "ESTOQUE"].includes(x.status)).length },
    eventos: eventosDe(p).map(({ antes, ppAntes, compras: _c, ...e }) => e),
  };
}

// itens escolhidos → { itens novos, cancelados, peças, valor }. escolha: [{ i, grade: [n por posição] } | { i, qtd }]
export function aplicarItens(p, escolha, fat = SEM_ITEM) {
  const f = fator(p), novos = json(lista(p.itens)) || [], canc = [];
  for (const e of lista(escolha)) {
    const it = novos[Number(e?.i)];
    if (!it) return { error: "Item não encontrado no pedido: atualize a tela." };
    const nome = it.descricao || `Item ${Number(e.i) + 1}`, total = qtdItem(it), tams = [];
    let q = 0;
    if (lista(it.grade).length) {
      for (const [k, v] of lista(e.grade).entries()) {
        const n = Number(v) || 0; if (!n) continue;
        const g = it.grade[k];
        if (!g || !Number.isInteger(n) || n < 0 || n > (Number(g.qtd) || 0)) return { error: `${nome}: quantidade a cancelar maior que a do pedido${g ? ` no tamanho ${g.tam}` : ""}.` };
        if (n > (Number(g.qtd) || 0) - fat.de(Number(e.i), k)) return { error: `${nome}, tamanho ${g.tam}: ${fat.de(Number(e.i), k)} peça(s) já foram faturadas. Só dá para cancelar ${(Number(g.qtd) || 0) - fat.de(Number(e.i), k)}.` };   // v1813
        g.qtd = (Number(g.qtd) || 0) - n; tams.push({ tam: g.tam, qtd: n }); q += n;
      }
    } else {
      q = Number(e.qtd) || 0;
      if (!Number.isInteger(q) || q < 0 || q > total) return { error: `${nome}: quantidade a cancelar maior que a do pedido.` };
    }
    if (!lista(it.grade).length && q > total - fat.de(Number(e.i))) return { error: `${nome}: ${fat.de(Number(e.i))} peça(s) já foram faturadas. Só dá para cancelar ${total - fat.de(Number(e.i))}.` };
    if (!q) continue;
    it.qtd = total - q; it.total = r2(it.qtd * (Number(it.preco) || 0)); it.qtdCancelada = (Number(it.qtdCancelada) || 0) + q;
    canc.push({ i: Number(e.i), codigo: it.codigo || null, descricao: nome, qtd: q, restam: it.qtd, tams, valor: r2(q * (Number(it.preco) || 0) * f) });
  }
  return { itens: novos, canc, pecas: canc.reduce((a, x) => a + x.qtd, 0), valor: r2(canc.reduce((a, x) => a + x.valor, 0)) };
}

// muda o valor de uma conta em aberto (0 = cancela). Boleto que já foi ao banco recebe a instrução (guia Remessa)
async function mudarConta(c, novo, quem, txt) {
  if (c.base === "PORTAL") {
    await prisma.portalFinTitulo.update({ where: { id: c.id }, data: novo > 0 ? { valor: novo, atualizadoPorNome: quem } : { status: "CANCELADO", atualizadoPorNome: quem } });
    return { boleto: false };
  }
  const t = await prisma.finTitulo.findUnique({ where: { id: c.id } });
  if (!t || !["ABERTO", "EXECUCAO"].includes(t.status)) throw new Error(`a conta "${c.titulo}" não está mais em aberto`);
  const data = novo > 0 ? { valor: novo, ...(t.valorBruto != null ? { valorBruto: novo } : {}) } : { status: "CANCELADO" };
  let ins = [];
  // a baixa/alteração do boleto vem antes: se falhar, a conta continua como estava
  if (t.nossoNumero) ins = await (await import("@/lib/boletos")).instrucoesPorEdicao(t, { ...t, ...data }, quem);
  await prisma.finTitulo.update({ where: { id: t.id }, data: { ...data, atualizadoPorNome: quem, alteracoes: [...lista(t.alteracoes), { campo: "valor", texto: txt, em: new Date().toISOString(), por: quem || null }].slice(-20) } });
  return { boleto: ins.length > 0 };
}

// lançamento (PP) acompanha o pedido, para uma edição futura não trazer de volta o que foi cancelado
async function ppDoPedido(numero) {
  return prisma.pp.findUnique({ where: { numero }, select: { id: true, status: true, valorTotal: true, itens: { orderBy: { id: "asc" }, select: { id: true, codigo: true, quantidade: true, valorTotal: true, valorUnitario: true, gradeJson: true } } } });
}
function ppItensNovos(pp, p, canc) {
  if (!pp?.itens?.length || pp.itens.length !== lista(p.itens).length) return null;   // espelho sem itens (KM): nada a acompanhar
  const out = [];
  for (const c of canc) {
    const it = pp.itens[c.i]; if (!it) return null;
    let g = []; try { g = JSON.parse(it.gradeJson || "[]"); } catch { return null; }
    for (const t of c.tams) { let falta = t.qtd; for (const x of g) if (falta > 0 && x.tam === t.tam) { const tira = Math.min(falta, Number(x.qtd) || 0); x.qtd = (Number(x.qtd) || 0) - tira; falta -= tira; } if (falta > 0) return null; }
    out.push({ id: it.id, gradeJson: c.tams.length ? JSON.stringify(g) : it.gradeJson, quantidade: c.restam, valorTotal: r2(c.restam * (Number(it.valorUnitario) || 0)) });
  }
  return out;
}

// v1813 — devolução do que o cliente já pagou: conta a pagar na data combinada, em DEVOLUÇÃO DE VENDA (2141000, abate a receita na DRE)
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
function lerDevolucao(d, recebidas) {
  const max = r2(recebidas.filter((x) => x.base === "FIN").reduce((a, x) => a + x.valor, 0)), valor = r2(d?.valor), data = String(d?.data || "");
  if (!(max > 0)) return { error: "Não há valor recebido pela Meridian para devolver neste pedido." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(+new Date(`${data}T00:00:00Z`)) || data < hojeISO()) return { error: "Informe a data de pagamento da devolução (hoje ou depois)." };
  if (!(valor > 0) || valor > max + 0.005) return { error: `O valor a devolver deve ficar entre zero e ${brl(max)}.` };
  return { data, valor, pix: String(d?.pix || "").trim().slice(0, 140) || null };
}
async function criarDevolucao(p, ev, dv, quem) {
  const conta = await prisma.finConta.findUnique({ where: { codigo: "2141000" }, select: { id: true } }) || await prisma.finConta.create({ data: { codigo: "2141000", nome: "DEVOLUÇÃO DE VENDA" } });
  const t = await prisma.finTitulo.create({ data: { tipo: "PAGAR", status: "ABERTO", titulo: `DEVOLUÇÃO AO CLIENTE - PEDIDO ${p.numero}`, parceiro: p.cliente, documento: String(p.cnpj || "").replace(/\D/g, "") || null, numeroDoc: p.numero, valor: dv.valor,
    vencimento: new Date(`${dv.data}T00:00:00Z`), competencia: dv.data.slice(0, 7), previsao: false, forma: "PEDIDO", formaPagamento: "PIX", chavePix: dv.pix, rateio: [{ contaId: conta.id, pct: 100 }],
    chaveImport: `DEVPED|${p.numero}|${ev.id}`, criadoPorNome: quem || null, observacao: `DEVOLUÇÃO DO VALOR PAGO PELO CLIENTE · PEDIDO ${p.numero} CANCELADO EM ${hojeBR()} · MOTIVO: ${ev.motivo.toUpperCase()}`.slice(0, 1000) } });
  ev.devolucao = { id: t.id, valor: dv.valor, data: dv.data }; ev.destino = "DEVOLVER";
}
// cancelamento já registrado sem a devolução lançada
export async function lancarDevolucao(numero, eventoId, d, quem) {
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  const evs = json(eventosDe(p)), ev = evs.find((e) => e.id === eventoId && !e.desfeitoEm);
  if (!ev) return { error: "Cancelamento não encontrado: atualize a tela." };
  if (ev.devolucao) return { error: "A devolução deste cancelamento já foi lançada." };
  const dv = lerDevolucao(d, (await contasDe(p)).recebidas); if (dv.error) return dv;
  await criarDevolucao(p, ev, dv, quem);   // chaveImport única: dois cliques não lançam em dobro
  ev.avisos = lista(ev.avisos).filter((a) => !/lance a devolução/i.test(a));
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { cancelamento: { eventos: evs }, atualizadoPorNome: quem || null } });
  return { ok: true, devolucao: ev.devolucao };
}

export async function cancelarPedido(numero, b, quem) {
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  const bl = bloqueioCancelar(p); if (bl) return { error: bl };
  const motivo = String(b.motivo || "").trim().slice(0, 500);
  if (motivo.length < 5) return { error: "Escreva o motivo do cancelamento (mínimo 5 caracteres)." };
  const nf = temNf(p), saldo = saldoAFaturar(p), totalAtual = r2(p.total);
  const fi = await faturadoPorItem(p);
  let tipo = b.tipo === "PARCIAL" ? "PARCIAL" : nf ? "SALDO" : "TOTAL", r = null, valor, pecas;
  if (tipo === "PARCIAL") {
    r = aplicarItens(p, b.itens, fi.ok ? fi : SEM_ITEM); if (r.error) return r;
    valor = b.valor != null && b.valor !== "" ? r2(b.valor) : r.valor;
    if (!r.pecas && !(valor > 0 && !pecasDe(p))) return { error: "Informe as peças a cancelar." };
    if (!(valor >= 0)) return { error: "Valor cancelado inválido." };
    const max = Math.max(0, pecasDe(p) - pecasFaturadas(p));
    if (r.pecas > max) return { error: `Só ${max} peça(s) deste pedido ainda não foram faturadas: não dá para cancelar ${r.pecas}.` };
    if (valor > saldo + 0.01) return { error: `O valor cancelado (${brl(valor)}) passa do que falta faturar (${brl(saldo)}).` };
    pecas = r.pecas;
    if (pecasDe(p) > 0 && r.pecas === max) return { error: nf ? "Você marcou todas as peças que faltam faturar: use \"Cancelar o saldo\"." : "Você marcou todas as peças do pedido: use o cancelamento total." };
    if (valor >= saldo - 0.01) return { error: "O valor cancelado zera o pedido, mas ainda sobram peças. Confira o valor." };
  } else { valor = nf ? saldo : totalAtual; pecas = Math.max(0, pecasDe(p) - pecasFaturadas(p));
    if (nf && fi.ok) { const x = aplicarItens(p, escolhaDoSaldo(p, fi), fi); if (!x.error && x.pecas === pecas) r = x; }   // v1813 — o pedido fica só com o que foi faturado
  }

  // contas: total e saldo cancelam as em aberto do pedido; parcial usa os valores conferidos na tela
  const c = await contasDe(p), mudar = [];
  if (tipo === "PARCIAL") {
    for (const x of lista(b.contas)) {
      const t = c.abertas.find((y) => y.k === x.k), v = r2(x.valor);
      if (!t) return { error: "Uma conta mudou desde que a tela abriu: feche e abra de novo." };
      if (!(v >= 0) || v > t.valor + 0.005) return { error: `${t.titulo}: o novo valor deve ficar entre zero e ${brl(t.valor)}.` };
      if (Math.abs(v - t.valor) > 0.005) mudar.push({ ...t, novo: v });
    }
  } else if (tipo === "SALDO") {
    for (const t of c.abertas) { const x = lista(b.contas).find((y) => y.k === t.k), v = x ? r2(x.valor) : t.valor; if (!(v >= 0) || v > t.valor + 0.005) return { error: `${t.titulo}: valor inválido.` }; if (Math.abs(v - t.valor) > 0.005) mudar.push({ ...t, novo: v }); }
  } else for (const t of c.abertas) mudar.push({ ...t, novo: 0 });
  const recebido = r2(c.recebidas.reduce((a, x) => a + x.valor, 0));
  const destino = DESTINOS[b.destino] ? b.destino : null;
  if (tipo === "TOTAL" && recebido > 0 && !destino) return { error: `O cliente já pagou ${brl(recebido)}: escolha o que fazer com esse valor.` };

  const dv = destino === "DEVOLVER" ? lerDevolucao(b.devolucao, c.recebidas) : null; if (dv?.error) return dv;
  const pp = await ppDoPedido(p.numero), ppIts = r ? ppItensNovos(pp, p, r.canc) : null;
  const ev = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, tipo, em: new Date().toISOString(), por: quem || null, motivo, valor, pecas, itens: r?.canc || [], recebido, destino, contas: [], compras: [], avisos: [],
    antes: json({ status: p.status, total: totalAtual, qtd: p.qtd, itens: p.itens, vlEntregar: p.vlEntregar == null ? null : r2(p.vlEntregar), qtEntregar: p.qtEntregar, faturadoEm: p.faturadoEm, nfNumero: p.nfNumero }),
    ppAntes: pp ? json({ status: pp.status, valorTotal: pp.valorTotal == null ? null : r2(pp.valorTotal), itens: ppIts ? pp.itens.filter((x) => ppIts.some((y) => y.id === x.id)).map((x) => ({ id: x.id, quantidade: Number(x.quantidade), valorTotal: x.valorTotal == null ? null : r2(x.valorTotal), gradeJson: x.gradeJson })) : [] }) : null };
  const obs = [p.obs, `${{ TOTAL: "PEDIDO CANCELADO", SALDO: "SALDO CANCELADO", PARCIAL: "CANCELAMENTO PARCIAL" }[tipo]} EM ${hojeBR()} POR ${quem || "—"}: ${pecas} PÇ, ${brl(valor)} · MOTIVO: ${motivo.toUpperCase()}`].filter(Boolean).join(" · ").slice(-1000);
  const novoTotal = r2(totalAtual - valor);
  const dados = tipo === "TOTAL" ? { status: "CANCELADO", vlEntregar: 0, qtEntregar: 0 }
    : tipo === "SALDO" ? { status: "FATURADO", total: novoTotal, ...(r ? { itens: r.itens, qtd: pecasFaturadas(p) } : {}), vlEntregar: 0, qtEntregar: 0, faturadoEm: (() => { const d = [...lista(p.nfsFaturadas), ...lista(p.kmNfs)].map((x) => String(x?.emissao || "").slice(0, 10)).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().pop(); return d ? new Date(`${d}T00:00:00Z`) : new Date(); })(),
        nfNumero: p.nfNumero || lista(p.nfsFaturadas).map((x) => x.numero).filter(Boolean).join(", ").slice(0, 190) || null }
      : { itens: r.itens, total: novoTotal, qtd: Math.max(0, (Number(p.qtd) || pecasDe(p)) - pecas),
          ...(p.vlEntregar != null ? { vlEntregar: r2(Math.max(0, Number(p.vlEntregar) - valor)) } : {}), ...(p.qtEntregar != null ? { qtEntregar: Math.max(0, Number(p.qtEntregar) - pecas) } : {}) };
  const gravar = (ex = {}) => ({ cancelamento: json({ eventos: [...eventosDe(p), ev] }), ...ex });
  // pedido e lançamento juntos; se alguém mexeu no pedido nesse meio-tempo, nada é gravado
  const feito = await prisma.$transaction(async (tx) => {
    const u = await tx.pedidoVenda.updateMany({ where: { id: p.id, status: p.status, total: p.total }, data: { ...dados, ...gravar(), obs, atualizadoPorNome: quem || null } });
    if (!u.count) return false;
    if (pp) {
      if (tipo === "TOTAL") await tx.pp.update({ where: { id: pp.id }, data: { status: "CANCELADO" } });
      else {
        if (ppIts) for (const { id, ...d } of ppIts) await tx.ppItem.update({ where: { id }, data: d });
        if (ppIts || tipo === "SALDO") await tx.pp.update({ where: { id: pp.id }, data: { ...(ppIts ? { valorTotal: novoTotal } : {}), ...(tipo === "SALDO" ? { status: "FATURADO" } : {}) } });
      }
    }
    return true;
  });
  if (!feito) return { error: "O pedido mudou enquanto você cancelava: feche e abra de novo." };
  if (tipo === "PARCIAL" && pp && !ppIts) ev.avisos.push("O lançamento do pedido não acompanhou as peças: ao editar o pedido, confira as quantidades.");

  const txt = (t) => (t.novo > 0 ? `Valor ${brl(t.valor)} → ${brl(t.novo)}` : `Conta cancelada (${brl(t.valor)})`) + ` pelo cancelamento ${tipo === "PARCIAL" ? "parcial " : tipo === "SALDO" ? "do saldo " : ""}do pedido ${p.numero}, por ${quem || "—"} em ${hojeBR()}.`;
  let boletos = 0;
  for (const t of mudar) {
    try { const x = await mudarConta(t, t.novo, quem, txt(t)); if (x.boleto) boletos++; ev.contas.push({ id: t.id, base: t.base, titulo: t.titulo, de: t.valor, para: t.novo, status: t.status }); }
    catch (e) { ev.avisos.push(`Conta "${t.titulo}" (${brl(t.valor)}) não foi ajustada: ${e.message}. Ajuste no Contas a receber.`); }
  }
  if (dv) try { await criarDevolucao(p, ev, dv, quem); } catch (e) { ev.avisos.push(`A devolução de ${brl(dv.valor)} não foi lançada (${e.message}): lance em Cancelados › Lançar devolução.`); }
  if (boletos) ev.avisos.push(`${boletos} boleto(s) já estavam no banco: gere e envie a remessa em Contas a receber › Remessas e retornos.`);
  await comprasDoCancelamento(p, tipo, r, ev, quem).catch((e) => ev.avisos.push(`Compras não foram ajustadas (${e.message}): confira em Compras.`));
  try { await (await import("@/lib/comissoes")).sincronizarComissoes(p.numero, quem); } catch (e) { ev.avisos.push(`Comissão não recalculada (${e.message}).`); }
  if (/PRODU|PROGRAM|EXPEDI|CONCLU/i.test(String(p.cronoSituacao || ""))) ev.avisos.push(tipo === "PARCIAL" ? "O pedido já está no PCP: avise o PCP para acertar as quantidades no quadro." : "O pedido já está no PCP: avise o PCP para tirar o card do quadro.");
  if (tipo === "PARCIAL" && p.entregaModo && p.entregaModo !== "UNICA") ev.avisos.push("Pedido com mais de um local de entrega: acerte a grade de cada local em Editar.");
  if (recebido > 0 && destino && destino !== "DEVOLVER") ev.avisos.push(`Já recebido do cliente: ${brl(recebido)} — ${DESTINOS[destino].toLowerCase()}. As contas recebidas não foram alteradas.`);
  if (nf) ev.avisos.push("As NFs já emitidas e as contas delas não mudaram.");
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: gravar() });
  await depois(p, pp);
  return { ok: true, tipo, valor, pecas, contas: ev.contas.length, devolucao: ev.devolucao || null, avisos: ev.avisos };
}

// compras: total/saldo tira o que ainda não foi atendido (OC já enviada não muda); parcial tira o item zerado e refaz a demanda do que está no levantamento
async function comprasDoCancelamento(p, tipo, r, ev, quem) {
  const C = await import("@/lib/compras"), txt = `PEDIDO CANCELADO${tipo === "PARCIAL" ? " EM PARTE" : ""}`;
  const chaves = C.itensDoPedido(p), travadas = new Set(), tardias = [];
  const guarda = async (where) => { for (const v of await prisma.compraItem.findMany({ where })) if (v.status !== "ENTREGUE" && !v.liberadoEm && !(v.status === "ESTOQUE" && v.reservaLiberada)) ev.compras.push(json(v)); };
  const tirar = async (where) => { await guarda(where); for (const o of (await C.tirarDeCompras(where, prisma, { quem, motivo: txt })).travadas || []) travadas.add(o); };
  if (tipo !== "PARCIAL") await tirar({ pedidoNumero: p.numero });
  else for (const c of r.canc) {
    const chave = chaves[c.i]?.chave; if (!chave) continue;
    c.chave = chave;
    if (c.restam === 0) {
      await tirar({ pedidoNumero: p.numero, chave });
      await prisma.compraDispensaItem.upsert({ where: { pedidoNumero_chave: { pedidoNumero: p.numero, chave } }, create: { pedidoNumero: p.numero, chave, motivo: "ITEM CANCELADO", porNome: quem || null }, update: {} });   // não volta para a Sincronização
      continue;
    }
    const v = await prisma.compraItem.findUnique({ where: { pedidoNumero_chave: { pedidoNumero: p.numero, chave } } });
    if (!v) continue;
    if (v.status !== "LEVANTAMENTO" || !v.fppId) { tardias.push(c.descricao); continue; }
    const fpp = await prisma.fpp.findUnique({ where: { id: v.fppId } }); if (!fpp) { tardias.push(c.descricao); continue; }
    ev.compras.push(json(v));
    const demanda = (await C.demandaDoItem(fpp, c.restam, undefined, null, v.corFpp || null, r.itens[c.i]?.grade || null)).map((d) => ({ ...d, equiparadoA: lista(v.demanda).find((x) => x.artigoId === d.artigoId)?.equiparadoA || null }));
    await prisma.compraItem.update({ where: { id: v.id }, data: { quantidade: c.restam, demanda } });
  }
  if (travadas.size) ev.avisos.push(`OC já enviada ao fornecedor (${[...travadas].join(", ")}): não foi alterada. Fale com o fornecedor ou o material vai para o estoque.`);
  if (tardias.length) ev.avisos.push(`Compra já em andamento ou atendida, com a quantidade antiga: ${[...new Set(tardias)].join("; ")}. Ajuste em Compras se for o caso.`);
}

async function depois(p, pp) {
  try { await (await import("@/lib/finAndamento")).operacaoAtual(0); } catch (e) { console.log("cancelar/operacao:", e.message); }
  if (pp) setTimeout(() => { import("@/lib/personalizacaoExt").then((m) => m.sincronizarPedido(pp.id)).catch((e) => console.log("cancelar/perso:", e.message)); }, 500);
  if (p.fonte === "SISTEMA") setTimeout(() => { import("@/lib/cronograma").then((m) => m.getPcp?.(`/api/ext/erp-aviso?pedido=${encodeURIComponent(p.numero)}`)).catch(() => null); }, 1000);
}

// desfaz o último cancelamento: pedido, lançamento, contas e compras voltam ao retrato
export async function desfazerCancelamento(numero, quem) {
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!p) return { error: "Pedido não encontrado." };
  const ev = ativos(p).pop();
  if (!ev) return { error: "Este pedido não tem cancelamento para desfazer." };
  const a = ev.antes, avisos = [];
  if (ev.tipo === "TOTAL" ? p.status !== "CANCELADO" : ev.tipo === "SALDO" ? p.status !== "FATURADO" : p.status !== "ANDAMENTO") return { error: "O pedido mudou de situação depois do cancelamento: não dá para desfazer." };
  // só volta o que o cancelamento mudou; pedido editado ou faturado depois não é sobrescrito
  if (ev.tipo !== "TOTAL" && Math.abs(r2(p.total) - r2(a.total - ev.valor)) > 0.01) return { error: "O pedido foi alterado depois do cancelamento: ajuste pelo Editar." };
  const mudouItens = ev.itens.length > 0;
  if (mudouItens) {
    const pos = json(aplicarItens({ ...p, itens: a.itens, total: a.total }, ev.itens.map((x) => { const g = lista(a.itens?.[x.i]?.grade), falta = x.tams.map((t) => ({ ...t })); return { i: x.i, qtd: x.qtd, grade: g.map((y) => { const t = falta.find((z) => z.tam === y.tam && z.qtd > 0); const n = t ? Math.min(t.qtd, Number(y.qtd) || 0) : 0; if (t) t.qtd -= n; return n; }) }; })));
    const q = (l) => JSON.stringify(lista(l).map((x) => [x.codigo || null, qtdItem(x)]));
    if (pos.error || q(pos.itens) !== q(p.itens)) return { error: "Os itens do pedido foram alterados depois do cancelamento: ajuste pelo Editar." };
  }
  const evs = eventosDe(p).map((e) => (e.id === ev.id ? { ...e, desfeitoEm: new Date().toISOString(), desfeitoPor: quem || null } : e));
  const pp = await ppDoPedido(p.numero);
  const semNfNova = ev.tipo !== "PARCIAL" || lista(p.nfsFaturadas).length === 0;
  const ok = await prisma.$transaction(async (tx) => {
    const u = await tx.pedidoVenda.updateMany({ where: { id: p.id, status: p.status, total: p.total }, data: { status: a.status, total: a.total, qtd: a.qtd, ...(mudouItens ? { itens: a.itens } : {}),
      ...(semNfNova ? { vlEntregar: a.vlEntregar, qtEntregar: a.qtEntregar } : { vlEntregar: r2(Number(p.vlEntregar ?? 0) + ev.valor), qtEntregar: Number(p.qtEntregar ?? 0) + ev.pecas }),
      ...(ev.tipo === "SALDO" ? { faturadoEm: a.faturadoEm ? new Date(a.faturadoEm) : null, nfNumero: a.nfNumero } : {}),
      cancelamento: { eventos: evs }, obs: [p.obs, `CANCELAMENTO DESFEITO EM ${hojeBR()} POR ${quem || "—"}`].filter(Boolean).join(" · ").slice(-1000), atualizadoPorNome: quem || null } });
    if (!u.count) return false;
    if (pp && ev.ppAntes) {
      for (const { id, ...d } of ev.ppAntes.itens) if (pp.itens.some((x) => x.id === id)) await tx.ppItem.update({ where: { id }, data: d });
      await tx.pp.update({ where: { id: pp.id }, data: { ...(ev.tipo === "PARCIAL" ? {} : { status: ev.ppAntes.status }), ...(ev.ppAntes.itens.length ? { valorTotal: ev.ppAntes.valorTotal } : {}) } });
    }
    return true;
  });
  if (!ok) return { error: "O pedido mudou agora há pouco: atualize a tela e tente de novo." };
  if (ev.devolucao) {
    const t = await prisma.finTitulo.findUnique({ where: { id: ev.devolucao.id } });
    if (t?.status === "ABERTO") await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem } });
    else if (t && t.status !== "CANCELADO") avisos.push(`A devolução de ${brl(ev.devolucao.valor)} já está ${t.status === "PAGO" ? "paga" : t.status.toLowerCase()} no Contas a pagar e não foi mexida: confira.`);
  }
  for (const c of ev.contas) {
    try {
      if (c.base === "PORTAL") { const t = await prisma.portalFinTitulo.findUnique({ where: { id: c.id } }); if (t && (c.para > 0 ? t.status === "ABERTO" : t.status === "CANCELADO")) await prisma.portalFinTitulo.update({ where: { id: c.id }, data: { status: c.status || "ABERTO", valor: c.de, atualizadoPorNome: quem } }); else avisos.push(`${c.titulo}: a conta mudou depois, não foi alterada.`); continue; }
      const t = await prisma.finTitulo.findUnique({ where: { id: c.id } });
      if (!t || (c.para > 0 ? t.status !== "ABERTO" || Math.abs(Number(t.valor) - c.para) > 0.005 : t.status !== "CANCELADO")) { avisos.push(`${c.titulo}: a conta mudou depois, não foi alterada.`); continue; }
      const data = { status: c.status || "ABERTO", valor: c.de, ...(t.valorBruto != null ? { valorBruto: c.de } : {}) };
      if (t.nossoNumero) {
        const pend = await prisma.boletoInstrucao.updateMany({ where: { tituloId: t.id, tipo: c.para > 0 ? "VALOR" : "BAIXA", status: "PENDENTE" }, data: { status: "CANCELADA", retornoTxt: "cancelamento do pedido desfeito" } });
        if (!pend.count) {
          if (c.para > 0) await (await import("@/lib/boletos")).instrucoesPorEdicao(t, { ...t, ...data }, quem);
          else if (await prisma.boletoInstrucao.findFirst({ where: { tituloId: t.id, tipo: "BAIXA", status: { in: ["ENVIADA", "CONFIRMADA"] } }, select: { id: true } })) avisos.push(`${c.titulo}: o boleto já foi baixado no banco e não vale mais. Emita outro.`);
        }
      }
      await prisma.finTitulo.update({ where: { id: t.id }, data: { ...data, atualizadoPorNome: quem } });
    } catch (e) { avisos.push(`${c.titulo}: não voltei a conta (${e.message}).`); }
  }
  // compras: o que tinha saído volta para o levantamento (o PIC e a cotação são refeitos por lá)
  for (const v of lista(ev.compras)) {
    const { id: _i, createdAt, updatedAt, entrega, autorizadoEm, liberadoEm, picId, ...d } = v;
    const x = { ...d, entrega: entrega ? new Date(entrega) : null, status: v.status === "ESTOQUE" ? "ESTOQUE" : "LEVANTAMENTO", picId: null };
    await prisma.compraItem.upsert({ where: { pedidoNumero_chave: { pedidoNumero: v.pedidoNumero, chave: v.chave } }, create: x, update: { quantidade: d.quantidade, demanda: d.demanda } }).catch((e) => avisos.push(`Compra de "${v.descricao || v.chave}" não voltou (${e.message}).`));
  }
  if (lista(ev.compras).some((v) => ["PIC", "OC", "NF"].includes(v.status))) avisos.push("Itens que estavam em PIC ou OC voltaram para o levantamento de Compras: confira para não comprar em dobro.");
  await prisma.compraDispensaItem.deleteMany({ where: { pedidoNumero: p.numero, motivo: "ITEM CANCELADO", chave: { in: ev.itens.filter((x) => x.restam === 0).map((x) => x.chave).filter(Boolean) } } }).catch(() => null);
  try { await (await import("@/lib/comissoes")).sincronizarComissoes(p.numero, quem); } catch {}
  await depois(p, pp);
  return { ok: true, avisos };
}

export async function listarCancelados() {
  const l = await prisma.pedidoVenda.findMany({ where: { NOT: { cancelamento: { equals: Prisma.DbNull } } }, select: { numero: true, cliente: true, total: true, status: true, cancelamento: true } });
  return l.flatMap((p) => { const at = ativos(p), ult = at[at.length - 1]; return at.map((e) => ({ numero: p.numero, cliente: p.cliente, status: p.status, id: e.id, tipo: e.tipo, em: e.em, por: e.por, motivo: e.motivo, valor: e.valor, pecas: e.pecas, recebido: e.recebido, destino: e.destino ? DESTINOS[e.destino] : null, devolucao: e.devolucao || null, devolver: ["DEVOLVER", "DEFINIR"].includes(e.destino) && !e.devolucao && e.recebido > 0,
    itens: lista(e.itens).map((x) => ({ descricao: x.descricao, qtd: x.qtd, tams: x.tams })), contas: lista(e.contas).map((c) => ({ titulo: c.titulo, de: c.de, para: c.para })), avisos: e.avisos || [], podeDesfazer: e.id === ult.id })); }).sort((a, b) => String(b.em).localeCompare(String(a.em)));
}
