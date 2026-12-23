export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";

const selArtigo = { id: true, nome: true, artigoInterno: true, cor: true, unidade: true, quantidade: true };

// GET /api/fme/[id] -> FME com itens e TODO o histórico de movimentação (saídas e retornos)
export async function GET(req, { params }) {
  const id = Number(params.id);
  const fme = await prisma.fme.findUnique({
    where: { id },
    include: {
      itens: { include: { artigo: { select: selArtigo } } },
      movimentacoes: {
        orderBy: { createdAt: "asc" },
        include: { artigo: { select: { id: true, nome: true, cor: true, unidade: true } } },
      },
    },
  });
  if (!fme) return Response.json({ error: "FME não encontrada" }, { status: 404 });
  if (!fme.excluidoEm) fme.movimentacoes = fme.movimentacoes.filter((m) => !m.excluidoEm);
  return Response.json(fme);
}

const nomeU = async (id) => { const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 }, select: { nome: true, sobrenome: true, ativo: true } }).catch(() => null); return u?.ativo ? [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase() : null; };

// v1699 — DELETE /api/fme/[id] { usuarioId } → FME para a lixeira: o consumido (retirado − devolvido) volta ao estoque,
//   os movimentos dela saem do histórico e o custo sai da DRE dos pedidos. Fica 30 dias na lixeira.
export async function DELETE(req, { params }) {
  const b = await req.json().catch(() => ({}));
  const quem = await nomeU(b.usuarioId);
  if (!quem) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const f = await prisma.fme.findUnique({ where: { id: Number(params.id) }, include: { itens: true } });
  if (!f || f.excluidoEm) return Response.json({ error: "FME não encontrada." }, { status: 404 });
  await prisma.$transaction(async (tx) => {
    for (const it of f.itens) {
      const volta = (Number(it.qtdRetirada) || 0) - (Number(it.qtdDevolvida) || 0);
      if (volta > 0) { const a = await tx.artigo.findUnique({ where: { id: it.artigoId }, select: { quantidade: true } }); await tx.artigo.update({ where: { id: it.artigoId }, data: { quantidade: Math.round(((Number(a?.quantidade) || 0) + volta) * 1000) / 1000, abaixoMinimoAvisado: false } }); }
    }
    await tx.estoqueMovimentacao.updateMany({ where: { fmeId: f.id, excluidoEm: null }, data: { excluidoEm: new Date(), excluidoPorNome: quem } });
    await tx.fme.update({ where: { id: f.id }, data: { excluidoEm: new Date(), excluidoPorNome: quem } });
  });
  return Response.json({ ok: true, texto: `${f.numero} na lixeira: o material voltou ao estoque e o custo saiu dos pedidos.` });
}

// v1699 — POST /api/fme/[id] { usuarioId, acao: "restaurar" } → volta da lixeira (baixa de novo o estoque)
export async function POST(req, { params }) {
  const b = await req.json().catch(() => ({}));
  const quem = await nomeU(b.usuarioId);
  if (!quem) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  if (b.acao !== "restaurar") return Response.json({ error: "Ação?" }, { status: 400 });
  const f = await prisma.fme.findUnique({ where: { id: Number(params.id) }, include: { itens: { include: { artigo: { select: { id: true, nome: true, quantidade: true, unidade: true } } } } } });
  if (!f || !f.excluidoEm) return Response.json({ error: "FME não está na lixeira." }, { status: 404 });
  for (const it of f.itens) {
    const sai = (Number(it.qtdRetirada) || 0) - (Number(it.qtdDevolvida) || 0);
    if (sai > (Number(it.artigo?.quantidade) || 0) + 1e-9) return Response.json({ error: `Saldo insuficiente de ${it.artigo?.nome} para restaurar (precisa ${sai} ${it.artigo?.unidade}, tem ${Number(it.artigo?.quantidade)}).` }, { status: 400 });
  }
  await prisma.$transaction(async (tx) => {
    for (const it of f.itens) {
      const sai = (Number(it.qtdRetirada) || 0) - (Number(it.qtdDevolvida) || 0);
      if (sai > 0) await tx.artigo.update({ where: { id: it.artigoId }, data: { quantidade: Math.round(((Number(it.artigo?.quantidade) || 0) - sai) * 1000) / 1000 } });
    }
    await tx.estoqueMovimentacao.updateMany({ where: { fmeId: f.id, excluidoEm: { not: null } }, data: { excluidoEm: null, excluidoPorNome: null } });
    await tx.fme.update({ where: { id: f.id }, data: { excluidoEm: null, excluidoPorNome: null } });
  });
  return Response.json({ ok: true, texto: `${f.numero} restaurada.` });
}

// v1750 — PATCH /api/fme/[id] { usuarioId, perfil, itens: [{ id, retirado, devolvido, pedido, remover }] } → edita os materiais
//         PATCH { usuarioId, movId, quantidade } → corrige um movimento · { usuarioId, movId, excluir: true } → apaga o movimento
export async function PATCH(req, { params }) {
  const b = await req.json().catch(() => ({}));
  const quem = await nomeU(b.usuarioId);
  if (!quem) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const { editarFme, editarMovimento } = await import("@/lib/fmeEdicao");
  const ctx = { quem, usuarioId: Number(b.usuarioId), perfil: b.perfil || null };
  try {
    const arts = b.movId ? await editarMovimento(params.id, b.movId, b.excluir ? null : b.quantidade ?? "", ctx) : await editarFme(params.id, b.itens, ctx);
    const { checarEstoqueMinimo } = await import("@/lib/estoqueMinimo");
    for (const a of arts) await checarEstoqueMinimo(prisma, a, ctx.usuarioId).catch(() => {});
    return Response.json({ ok: true });
  } catch (e) {
    if (!e.usuario) console.log("fme/editar:", e.message);
    return Response.json({ error: e.usuario ? e.message : "Erro ao salvar a FME." }, { status: e.usuario ? 400 : 500 });
  }
}
