// v1241 — entrada dos pedidos NORT e da loja física: a conta da entrada nasce aberta e o pedido fica AGUARDANDO_ENTRADA
//   (fora de layout, compras, PCP e DTF/sublimação na NORT) até o financeiro baixar. Baixou → o pedido é efetivado sozinho.
//   O restante vira conta a receber quando o pedido fica pronto/expedido (fase Expedição ou Concluído; na loja, venda pronta).
//   Contas no financeiro da NORT (PortalFinTitulo), empresa NORT ou LOJA — seletor MERIDIAN / NORT / LOJA do Contas a pagar e receber.
import { prisma } from "@/lib/prisma";

const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const brl = (v) => `R$ ${r2(v).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
export const RE_ENTRADA = /\|VF\|E$|^LOJA\|\d+\|P\d+$/;

async function vendaLoja(pp) {
  return pp?.canalVenda === "LOJA" ? prisma.lojaVenda.findFirst({ where: { ppId: pp.id } }).catch(() => null) : null;
}
// contas de entrada do pedido (geradas se faltarem)
async function contasEntrada(pp, quem) {
  const { clienteNortRow, contasVendaFinal } = await import("@/lib/portalFin");
  const cli = await clienteNortRow();
  if (!cli) return { erro: "Cliente NORT SPORTS não cadastrado: não há onde lançar a entrada." };
  const v = await vendaLoja(pp);
  if (v) {   // loja física: um título por pagamento recebido no balcão
    const { sincronizarPortal } = await import("@/lib/lojaCaixa");
    await sincronizarPortal(v);
    return { titulos: await prisma.portalFinTitulo.findMany({ where: { clienteId: cli.id, chave: { startsWith: `LOJA|${v.numero}|P` } } }), loja: v };
  }
  const r = await contasVendaFinal(pp, pp.numero, quem);
  if (r?.aviso) return { erro: r.aviso };
  return { titulos: await prisma.portalFinTitulo.findMany({ where: { clienteId: cli.id, chave: `PED|${pp.numero}|VF|E` } }) };
}
async function reservarNumero(pp) {
  if (pp.numero) return pp.numero;
  const { salvarRascunho } = await import("@/lib/pedidoEfetivar");
  const r = await salvarRascunho(pp.id);
  return r.numero;
}
async function avisarFinanceiro(pp, total) {
  const us = await prisma.usuario.findMany({ where: { ativo: true, OR: [{ isMaster: true }, { setor: "FINANCEIRO" }] }, select: { id: true } }).catch(() => []);
  const canal = pp.canalVenda === "LOJA" ? "LOJA FÍSICA" : "NORT";
  const txt = `💰 ENTRADA ${canal} — pedido ${pp.numero} (${pp.clienteNome || ""}): ${brl(total)} aguardando baixa. O pedido só segue para layout, compras e produção depois da baixa (Financeiro › Contas a pagar e receber › ${canal === "NORT" ? "NORT" : "LOJA"}).`;
  if (us.length) await prisma.mensagem.createMany({ data: us.map((u) => ({ deId: u.id, paraId: u.id, texto: txt.slice(0, 2000) })) }).catch(() => null);
}

// chamado no começo do efetivar: null = pode seguir · objeto = pedido segurado (resposta para a tela)
export async function portaoEntrada(pp, quem) {
  if (!pp || pp.efetivadoEm || !pp.canalVenda) return null;
  // só segura quando há entrada: pedido NORT com entrada > 0 · venda personalizada da loja com pagamento no balcão
  const lv = await vendaLoja(pp);
  if (lv) { if (!lv.totais?.producao || !(Array.isArray(lv.pagamentos) && lv.pagamentos.some((x) => Number(x.valor) > 0))) return null; }
  else {
    const { limparVendaFinal } = await import("@/lib/portalFin");
    if (!(Number(limparVendaFinal(pp.vendaFinal)?.entrada?.valor) > 0)) return null;
  }
  const numero = await reservarNumero(pp);
  const full = { ...pp, numero };
  const c = await contasEntrada(full, quem);
  if (c.erro) return { ok: false, erros: [c.erro], avisos: [] };
  const abertas = c.titulos.filter((t) => t.status === "ABERTO");
  if (!abertas.length) return null;   // sem entrada, ou já baixada
  const total = r2(abertas.reduce((s, t) => s + Number(t.valor), 0));
  const jaAguardava = pp.status === "AGUARDANDO_ENTRADA";
  await prisma.pp.update({ where: { id: pp.id }, data: { status: "AGUARDANDO_ENTRADA" } });
  if (!jaAguardava) await avisarFinanceiro(full, total);
  if (c.loja) await prisma.lojaVenda.update({ where: { id: c.loja.id }, data: { pedidoNumero: numero, producaoErro: null } }).catch(() => null);
  return { ok: false, aguardandoEntrada: true, numero, entrada: total, empresa: pp.canalVenda === "LOJA" ? "LOJA" : "NORT" };
}

// depois de baixar uma conta no financeiro NORT/LOJA: se era a entrada e o pedido esperava, efetiva
export async function aposBaixa(t, u) {
  if (!t?.chave || !RE_ENTRADA.test(t.chave)) return null;
  let pp = t.ppId ? await prisma.pp.findUnique({ where: { id: t.ppId } }) : null;
  if (!pp && t.chave.startsWith("LOJA|")) {
    const v = await prisma.lojaVenda.findUnique({ where: { numero: Number(t.chave.split("|")[1]) || 0 } }).catch(() => null);
    pp = v?.ppId ? await prisma.pp.findUnique({ where: { id: v.ppId } }) : null;
  }
  if (!pp && t.chave.startsWith("PED|")) pp = await prisma.pp.findFirst({ where: { numero: t.chave.split("|")[1] } });
  if (!pp || pp.efetivadoEm || pp.status !== "AGUARDANDO_ENTRADA") return null;
  const quem = nomeU(u) || "FINANCEIRO";
  await prisma.pp.update({ where: { id: pp.id }, data: { status: "RASCUNHO" } });
  const { efetivarPedido } = await import("@/lib/pedidoEfetivar");
  const r = await efetivarPedido(pp.id, quem);
  if (r?.aguardandoEntrada) return { numero: pp.numero, aindaFalta: r.entrada };   // há outra entrada em aberto
  if (!r?.ok) {
    await prisma.pp.update({ where: { id: pp.id }, data: { status: "AGUARDANDO_ENTRADA" } }).catch(() => null);
    return { numero: pp.numero, erro: (r?.erros || ["não efetivou"]).join(" ") };
  }
  try { const { gerarCriacaoLayout } = await import("@/lib/layoutFluxo"); await gerarCriacaoLayout(pp.id, u); } catch (e) { console.log("entrada/layout:", e.message); }
  const v = await vendaLoja(pp);
  if (v) await prisma.lojaVenda.update({ where: { id: v.id }, data: { pedidoNumero: r.numero, producaoErro: null } }).catch(() => null);
  return { numero: r.numero, efetivado: true };
}

// pedido pronto/expedido: lança a conta do restante (idempotente)
export async function liberarRestante(numero, quem = null) {
  const pp = await prisma.pp.findFirst({ where: { numero: String(numero), canalVenda: { not: null } } });
  if (!pp) return null;
  const v = await vendaLoja(pp);
  const { clienteNortRow, contasVendaFinal } = await import("@/lib/portalFin");
  const cli = await clienteNortRow();
  // v1539 — pedido com conta de entrada própria (PED|n|VF|E): o restante sai pelo pedido no faturamento, venha de onde vier (loja inclusive)
  const entradaPed = cli ? await prisma.portalFinTitulo.findFirst({ where: { clienteId: cli.id, chave: `PED|${pp.numero}|VF|E` }, select: { id: true } }) : null;
  if (v) {
    if (v.status === "CANCELADA") return null;
    if (!v.restanteEm) {
      const n = await prisma.lojaVenda.update({ where: { id: v.id }, data: { restanteEm: new Date() } });
      const { sincronizarPortal } = await import("@/lib/lojaCaixa");
      await sincronizarPortal(n);
    }
    if (!entradaPed) return v.restanteEm ? null : { loja: v.numero };
  }
  if (!cli) return null;
  if (await prisma.portalFinTitulo.findFirst({ where: { clienteId: cli.id, chave: `PED|${pp.numero}|VF|R` }, select: { id: true } })) return null;
  const r = await contasVendaFinal(pp, pp.numero, quem, { restante: true });
  return r?.restante ? { numero: pp.numero, restante: r.restante } : null;
}
// lista da Produção: pedidos NORT/loja em fase de expedição/concluído → restante
export async function liberarRestantesDaLista(lista) {
  const alvo = (lista || []).filter((p) => ["EXPEDICAO", "CONCLUIDO"].includes(p.fase)).map((p) => p.numero);
  if (!alvo.length) return;
  const pps = await prisma.pp.findMany({ where: { numero: { in: alvo }, canalVenda: { not: null } }, select: { numero: true } });
  for (const p of pps) await liberarRestante(p.numero).catch((e) => console.log("restante:", p.numero, e.message));
}
// loja: pedido só de peça do estoque (só personalizar) fica pronto quando a NORT termina o DTF/sublimação
export async function restantePelaPersonalizacao(numero) {
  const ds = await prisma.personalizacaoDemanda.findMany({ where: { pedidoNumero: String(numero), status: { not: "CANCELADA" } }, select: { status: true } });
  if (!ds.length || !ds.every((d) => ["PRONTA", "ENTREGUE"].includes(d.status))) return null;
  const pp = await prisma.pp.findFirst({ where: { numero: String(numero), canalVenda: { not: null } }, include: { itens: { select: { parametrosJson: true } } } });
  if (!pp) return null;
  const soPersonalizar = pp.itens.length && pp.itens.every((it) => { try { return /^SIM/.test(String(JSON.parse(it.parametrosJson || "{}")["PEÇA DO ESTOQUE DA LOJA"] || "")); } catch { return false; } });
  return soPersonalizar ? liberarRestante(numero) : null;
}
