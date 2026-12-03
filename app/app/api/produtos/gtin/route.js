// v1353 — GTIN/EAN por produto e tamanho: GET ?codigo= · POST { linhas: [{ codigo, tamanho, gtin, descricao }] } (gtin vazio apaga)
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { listarGtin, salvarGtin, cargaInicialGtin } from "@/lib/gtin";

export async function GET(req) {
  await cargaInicialGtin().catch(() => null);
  const c = new URL(req.url).searchParams.get("codigo");
  return Response.json(await listarGtin(c || null));
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const uid = Number(req.headers.get("x-usuario-id")) || null;
  const u = uid ? await prisma.usuario.findUnique({ where: { id: uid }, select: { nome: true, sobrenome: true } }).catch(() => null) : null;
  const r = await salvarGtin(b.linhas, u ? [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase() : null);
  return Response.json(r, { status: r.erros.length && !r.gravados && !r.apagados ? 400 : 200 });
}
