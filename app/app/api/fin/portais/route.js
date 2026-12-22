export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioMaster, negado } from "@/lib/fin";
import { nomeU } from "@/lib/finTitulos";
import { listarPortais, salvarPortal, verSenha } from "@/lib/portais";

export async function GET(req) {
  const u = await usuarioMaster(new URL(req.url).searchParams.get("u"));
  if (!u) return negado();
  return Response.json(await listarPortais(!!u.isMaster));
}

// POST { usuarioId, acao: SALVAR | EXCLUIR | SENHA, ... } — só o master
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioMaster(b.usuarioId);
  if (!u?.isMaster) return negado();
  try {
    if (b.acao === "SENHA") return Response.json({ senha: await verSenha(b.id, nomeU(u)) }, { headers: { "Cache-Control": "no-store" } });
    if (b.acao === "SALVAR") await salvarPortal(b, nomeU(u));
    else if (b.acao === "EXCLUIR") await prisma.finPortal.delete({ where: { id: Number(b.id) } });
    else return Response.json({ error: "Ação inválida." }, { status: 400 });
    return Response.json(await listarPortais(true));
  } catch (e) { return Response.json({ error: e.message }, { status: 400 }); }
}
