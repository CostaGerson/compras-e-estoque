// v1354 — consumo do banco do PCP guardado por produto, para a FPP: GET ?fppId=&clienteId=&item=&artigo= · POST { id, quem } (visto do vendedor)
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { consumosParaFpp } from "@/lib/consumoPcp";

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  const l = await consumosParaFpp({ fppId: q.get("fppId"), clienteId: q.get("clienteId"), item: q.get("item"), artigo: q.get("artigo") }).catch(() => []);
  return Response.json(l.map((x) => ({ ...x, largura: Number(x.largura), mPorPeca: Number(x.mPorPeca), rendimento: x.rendimento != null ? Number(x.rendimento) : null,
    consumoPorPeca: Number(x.consumoPorPeca), consumoFpp: x.consumoFpp != null ? Number(x.consumoFpp) : null })));
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  await prisma.produtoConsumo.update({ where: { id: Number(b.id) }, data: { vistoPor: String(b.quem || "").toUpperCase() || null, vistoEm: new Date() } }).catch(() => null);
  return Response.json({ ok: true });
}
