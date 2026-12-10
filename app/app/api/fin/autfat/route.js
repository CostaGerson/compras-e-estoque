// v1556 — deliberação do faturamento pelo vendedor (AAF): GET ?u=&id= · POST { usuarioId, id, acao: autorizar|negar, obs }
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { lerAutFat, decidir, podeDecidir } from "@/lib/autFat";

const usuario = async (id) => { const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 } }); return u?.ativo ? u : null; };
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const u = await usuario(sp.get("u"));
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const a = await lerAutFat(sp.get("id"));
  if (!a) return Response.json({ error: "Deliberação não encontrada." }, { status: 404 });
  return Response.json({ ...a, pode: await podeDecidir(a, u) });
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuario(b.usuarioId);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const r = await decidir(b.id, b.acao, b.obs, u);
  return Response.json(r, { status: r.error ? 400 : 200 });
}
