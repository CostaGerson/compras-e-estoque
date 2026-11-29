// v1205 — analítico de um artigo (grupo de cores do mesmo artigo interno + fornecedor): saldos por cor,
//   entradas/saídas por mês e preço pago ao longo do tempo (itens das NFs de compra)
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { hexDoArtigo } from "@/lib/corCasamento";

const n = (v) => (v == null ? null : Number(v));
const mesBR = (d) => new Date(new Date(d).getTime() - 3 * 3600e3).toISOString().slice(0, 7);

export async function GET(req) {
  const ids = String(new URL(req.url).searchParams.get("ids") || "").split(",").map(Number).filter(Boolean).slice(0, 300);
  if (!ids.length) return Response.json({ error: "Informe os artigos." }, { status: 400 });
  const arts = await prisma.artigo.findMany({ where: { id: { in: ids } }, include: { fornecedor: { select: { nome: true, razaoSocial: true } } } });
  const vols = await prisma.estoqueVolume.groupBy({ by: ["artigoId"], where: { artigoId: { in: ids }, excluidoEm: null }, _count: { _all: true } }).catch(() => []);
  const vPor = Object.fromEntries(vols.map((v) => [v.artigoId, v._count._all]));
  const movs = await prisma.estoqueMovimentacao.findMany({ where: { artigoId: { in: ids }, excluidoEm: null }, select: { artigoId: true, tipo: true, quantidade: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  const itens = await prisma.nfItem.findMany({ where: { artigoId: { in: ids }, valorUnitario: { not: null } }, select: { artigoId: true, quantidade: true, valorUnitario: true, nf: { select: { numero: true, dataEmissao: true, createdAt: true } } } });
  // entradas e saídas por mês (últimos 12 meses com movimento)
  const meses = {};
  for (const m of movs) {
    const k = mesBR(m.createdAt), q = Number(m.quantidade) || 0;
    const o = (meses[k] ||= { mes: k, entrada: 0, saida: 0 });
    if (m.tipo === "ENTRADA" || m.tipo === "RETORNO") o.entrada += q; else if (m.tipo !== "AJUSTE") o.saida += q;
  }
  const serie = Object.values(meses).sort((a, b) => a.mes.localeCompare(b.mes)).slice(-12).map((x) => ({ ...x, entrada: Math.round(x.entrada * 1000) / 1000, saida: Math.round(x.saida * 1000) / 1000 }));
  const precos = itens.map((i) => ({ artigoId: i.artigoId, data: (i.nf?.dataEmissao || i.nf?.createdAt)?.toISOString().slice(0, 10) || null, valor: Number(i.valorUnitario), quantidade: Number(i.quantidade), nf: i.nf?.numero }))
    .filter((p) => p.data && p.valor > 0).sort((a, b) => a.data.localeCompare(b.data));
  const totQ = precos.reduce((s, p) => s + p.quantidade, 0);
  const medio = totQ ? precos.reduce((s, p) => s + p.valor * p.quantidade, 0) / totQ : null;
  const ultMov = movs.length ? movs[movs.length - 1].createdAt : null;
  const totEnt = movs.filter((m) => m.tipo === "ENTRADA" || m.tipo === "RETORNO").reduce((s, m) => s + Number(m.quantidade), 0);
  const totSai = movs.filter((m) => !["ENTRADA", "RETORNO", "AJUSTE"].includes(m.tipo)).reduce((s, m) => s + Number(m.quantidade), 0);
  return Response.json({
    artigos: arts.map((a) => ({ id: a.id, nome: a.nome, interno: a.artigoInterno, cor: a.cor, codigo: a.codigo, unidade: a.unidade, quantidade: n(a.quantidade), volumes: vPor[a.id] || 0,
      valorUnitario: n(a.valorUnitario), estoqueMinimo: a.estoqueMinimoAtivo ? n(a.estoqueMinimo) : null, composicao: a.composicao, largura: n(a.largura), gramatura: n(a.gramatura),
      categoria: a.categoria, tipoEstoque: a.tipoEstoque, fornecedor: a.fornecedor?.nome || a.fornecedor?.razaoSocial || null, dataCompra: a.dataCompra, corHex: hexDoArtigo(a).hex, corMescla: hexDoArtigo(a).mescla })),
    serie, precos, precoMedio: medio, ultimoMovimento: ultMov, totalEntradas: totEnt, totalSaidas: totSai,
  });
}
