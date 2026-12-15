// v417 — compras avulsas (operação ou complemento de um pedido): itens com nome, quantidade, fornecedor e "bom para"
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { UNIDADES_COMPRA_COD } from "@/lib/unidades";   // v1650
import { painelDemandas } from "@/lib/pic";   // v493
import { pedidoDoItemAvulsa, pedidosDoItemAvulsa } from "@/lib/compras";   // v496 · v1604
import { notificar } from "@/lib/push";   // v472
import { sincronizarAvulsa } from "@/lib/compras";   // v419 — vai para o levantamento

const up = (s) => String(s || "").replace(/\s+/g, " ").trim().toUpperCase();
const n = (v) => { const x = parseFloat(String(v ?? "").replace(/\./g, "").replace(",", ".")); return isFinite(x) ? x : 0; };
const STATUS = ["ABERTA", "COMPRADA", "RECEBIDA", "CANCELADA"];

function limpar(b) {
  const itens = (Array.isArray(b.itens) ? b.itens : []).filter((i) => up(i.nome)).map((i) => ({
    nome: up(i.nome), quantidade: n(i.quantidade), unidade: UNIDADES_COMPRA_COD.includes(i.unidade) ? i.unidade : "UN",   // v1650
    fornecedorId: i.fornecedorId ? Number(i.fornecedorId) : null, fornecedorNome: up(i.fornecedorNome) || null,
    bomPara: /^\d{4}-\d{2}-\d{2}$/.test(String(i.bomPara || "")) ? i.bomPara : null, recebido: !!i.recebido,
    pedidoRef: String(i.pedidoRef || "").trim() || null, pedidoCliente: String(i.pedidoCliente || "").trim() || null,   // v475 — pedido por item
    // v1604 — sugestão #136: o mesmo item para mais pedidos (sem repetir o principal)
    pedidosExtra: (() => { const pr = String(i.pedidoRef || "").trim(); if (!pr) return [];
      const vis = new Set([pr]); return (Array.isArray(i.pedidosExtra) ? i.pedidosExtra : []).map((x) => ({ pedidoRef: String(x?.pedidoRef || "").trim(), pedidoCliente: String(x?.pedidoCliente || "").trim() || null }))
        .filter((x) => x.pedidoRef && !vis.has(x.pedidoRef) && vis.add(x.pedidoRef)); })(),
    obs: String(i.obs || "").trim().slice(0, 300) || null,
  }));
  // v475 — destino vem dos itens: algum item com pedido → PEDIDO; o pedido do cabeçalho só quando todos são do mesmo
  const peds = [...new Set(itens.flatMap((i) => [i.pedidoRef, ...i.pedidosExtra.map((x) => x.pedidoRef)]).filter(Boolean))];
  if (Array.isArray(b.itens)) return {
    numero: String(b.numero || "").trim() || null, destino: peds.length ? "PEDIDO" : "OPERACAO",
    pedidoRef: peds.length === 1 ? peds[0] : null, pedidoCliente: peds.length === 1 ? itens.find((i) => i.pedidoRef === peds[0])?.pedidoCliente || null : null,
    obs: String(b.obs || "").trim() || null, itens,
  };
  return {
    numero: String(b.numero || "").trim() || null, destino: b.destino === "PEDIDO" ? "PEDIDO" : "OPERACAO",
    pedidoRef: b.destino === "PEDIDO" ? String(b.pedidoRef || "").trim() || null : null,
    pedidoCliente: b.destino === "PEDIDO" ? String(b.pedidoCliente || "").trim() || null : null,   // v471
    obs: String(b.obs || "").trim() || null, itens,
  };
}

// v472 — avulsa recebida: aviso ao Leandro (encarregado do PCP) por mensagem e notificação no celular
async function avisarRecebida(c, porId) {
  const us = (await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true } }))
    .filter((u) => /(^|\s)LEANDRO(\s|$)/.test(`${u.nome || ""} ${u.sobrenome || ""}`.toUpperCase()));
  if (!us.length) return;
  const itens = (Array.isArray(c.itens) ? c.itens : []).map((i) => `${i.nome} (${String(i.quantidade).replace(".", ",")} ${String(i.unidade || "").toLowerCase()}${pedidosDoItemAvulsa(c, i).length ? ` · pedido ${pedidosDoItemAvulsa(c, i).join(", ")}` : ""})`);
  const nome = `AVULSA ${c.numero || `#${c.id}`}${c.destino === "PEDIDO" && c.pedidoRef ? ` · PEDIDO ${c.pedidoRef}` : ""}`;
  for (const u of us) {
    const de = Number(porId) || u.id;
    await prisma.mensagem.create({ data: { deId: de, paraId: u.id, texto: `COMPRA ${nome} RECEBIDA NA FÁBRICA: ${itens.join("; ")}.`.slice(0, 2000) } }).catch(() => null);
    await notificar(u.id, { titulo: `Compra ${nome} recebida ✅`, texto: itens.slice(0, 3).join("; ") + (itens.length > 3 ? ` e mais ${itens.length - 3}` : ""), tag: `avulsa-${c.id}` }).catch(() => null);
  }
}

export async function GET(req) {
  // v471 — busca de pedidos em andamento (nº ou cliente) para ligar a avulsa ao pedido
  const q = new URL(req.url).searchParams.get("pedidos");
  if (q != null) {
    const t = String(q).trim();
    const l = await prisma.pedidoVenda.findMany({
      where: { status: "ANDAMENTO", ...(t ? { OR: [{ numero: { contains: t, mode: "insensitive" } }, { cliente: { contains: t, mode: "insensitive" } }] } : {}) },
      orderBy: [{ emissao: "desc" }], take: 15, select: { numero: true, cliente: true, qtd: true, total: true, emissao: true },
    });
    return Response.json(l.map((p) => ({ ...p, total: Number(p.total), emissao: p.emissao ? p.emissao.toISOString().slice(0, 10) : null })));
  }
  const l = await prisma.compraAvulsa.findMany({ where: { status: { not: "CANCELADA" } }, orderBy: { createdAt: "desc" }, include: { _count: { select: { anexos: true } } } });   // v515 — nº de anexos
  // v493 — etapa de cada item (a mesma do painel de compras)
  const cis = await prisma.compraItem.findMany({ where: { pedidoNumero: { in: l.map((c) => `AV${c.id}`) } }, select: { id: true, pedidoNumero: true, chave: true, status: true, cliente: true } });
  // v496 — corrige o "cliente" gravado nos itens (antes todos herdavam o pedido do cabeçalho)
  for (const c of l) {
    let k = 0;
    for (const it of Array.isArray(c.itens) ? c.itens : []) {
      if (!it.nome) continue;
      const chave = `ITEM${++k}`, refs = pedidosDoItemAvulsa(c, it);   // v1604
      const certo = `AVULSA ${c.numero || `#${c.id}`} · ${refs.length ? `PEDIDO${refs.length > 1 ? "S" : ""} ${refs.join(", ")}` : "OPERAÇÃO"}`;
      const ci = cis.find((x) => x.pedidoNumero === `AV${c.id}` && x.chave === chave);
      if (ci && ci.cliente !== certo) await prisma.compraItem.update({ where: { id: ci.id }, data: { cliente: certo } }).catch(() => null);
    }
  }
  const painel = cis.some((x) => ["PIC", "OC", "NF", "ENTREGUE"].includes(x.status)) ? await painelDemandas().catch(() => []) : [];
  const porOrigem = {};
  for (const p of painel) for (const o of p.origens || []) porOrigem[o] = p;
  const out = l.map((c) => {
    let k = 0;
    const itens = (Array.isArray(c.itens) ? c.itens : []).map((i) => {
      if (!i.nome) return i;
      const chave = `ITEM${++k}`, num = `AV${c.id}`;
      const ci = cis.find((x) => x.pedidoNumero === num && x.chave === chave);
      const p = porOrigem[`${num}|${chave}`];
      const etapa = !ci ? null : p ? p.etapa : ci.status;
      return { ...i, etapa, pic: p?.pic || null, oc: p?.oc ? { id: p.oc.id, numero: p.oc.numero, nf: p.oc.nf } : null, rota: p?.rota || null, previsao: p?.previsao || null };
    });
    return { ...c, itens };
  });
  return Response.json(out);
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const d = limpar(b);
  if (!d.itens.length) return Response.json({ error: "Inclua ao menos um item com nome." }, { status: 400 });
  // v473 — numeração própria, sequencial a partir de 00001
  const numero = await prisma.$transaction(async (tx) => {
    const k = "COMPRAS|AVULSA_SEQ";
    const c0 = await tx.finConfig.findUnique({ where: { chave: k } });
    const n = (parseInt(c0?.valor, 10) || 0) + 1;
    await tx.finConfig.upsert({ where: { chave: k }, create: { chave: k, valor: String(n) }, update: { valor: String(n) } });
    return String(n).padStart(5, "0");
  });
  const c = await prisma.compraAvulsa.create({ data: { ...d, numero, criadoPorNome: b.quem || null } });
  await sincronizarAvulsa(c);
  return Response.json(c);
}
// v1434 — alterar/excluir a solicitação: só quem pediu (ou o master) e só enquanto todos os itens estão no levantamento; do PIC em diante (cotação, OC, NF) não muda mais
async function podeMexer(id, b) {
  const c = await prisma.compraAvulsa.findUnique({ where: { id }, select: { id: true, numero: true, criadoPorNome: true } });
  if (!c) return "Compra avulsa não encontrada.";
  const cis = await prisma.compraItem.findMany({ where: { pedidoNumero: `AV${id}` }, select: { status: true } });
  if (cis.some((x) => ["PIC", "OC", "NF", "ENTREGUE"].includes(x.status))) return `A solicitação ${c.numero || `#${id}`} já está em PIC/cotação/OC: não dá mais para alterar nem excluir.`;
  const u = b.usuarioId ? await prisma.usuario.findUnique({ where: { id: Number(b.usuarioId) || 0 }, select: { nome: true, sobrenome: true, isMaster: true } }) : null;
  const quem = up(b.quem || (u ? [u.nome, u.sobrenome].filter(Boolean).join(" ") : ""));
  if (!u?.isMaster && c.criadoPorNome && up(c.criadoPorNome) !== quem) return `Só quem pediu (${c.criadoPorNome}) altera ou exclui esta solicitação.`;
  return null;
}
export async function PATCH(req) {
  const b = await req.json().catch(() => ({}));
  const id = Number(b.id);
  if (b.itens && !b.soBomPara) { const e = await podeMexer(id, b); if (e) return Response.json({ error: e }, { status: 400 }); }
  const data = b.itens ? limpar(b) : {};
  if (STATUS.includes(b.status)) data.status = b.status;
  const ant = await prisma.compraAvulsa.findUnique({ where: { id }, select: { status: true } });
  const c = await prisma.compraAvulsa.update({ where: { id }, data });
  await sincronizarAvulsa(c);
  if (c.status === "RECEBIDA" && ant?.status !== "RECEBIDA") await avisarRecebida(c, b.usuarioId).catch((e) => console.log("avulsa/aviso:", e.message));   // v472
  return Response.json(c);
}
export async function DELETE(req) {
  const b = await req.json().catch(() => ({}));
  { const e = await podeMexer(Number(b.id), b); if (e) return Response.json({ error: e }, { status: 400 }); }
  const c = await prisma.compraAvulsa.update({ where: { id: Number(b.id) }, data: { status: "CANCELADA" } });
  await sincronizarAvulsa(c);
  return Response.json({ ok: true });
}
