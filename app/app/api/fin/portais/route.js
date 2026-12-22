export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioMaster, negado } from "@/lib/fin";
import { conferirSenhaErp } from "@/lib/senhaErp";
import { nomeU } from "@/lib/finTitulos";
import { listarPortais, salvarPortal, verSenha } from "@/lib/portais";

export async function GET(req) {
  const u = await usuarioMaster(new URL(req.url).searchParams.get("u"));
  if (!u) return negado();
  return Response.json(await listarPortais(!!u.isMaster));
}

// POST { usuarioId, senhaErp, acao: ABRIR | SALVAR | EXCLUIR | SENHA, ... } — só o master, com a senha do ERP conferida aqui no servidor (v1739)
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioMaster(b.usuarioId);
  if (!u?.isMaster) return negado();
  const s = await conferirSenhaErp(u.id, b.senhaErp);
  if (!s.ok) return Response.json({ error: s.error }, { status: s.status });
  try {
    if (b.acao === "SENHA") return Response.json({ senha: await verSenha(b.id, nomeU(u)) }, { headers: { "Cache-Control": "no-store" } });
    if (b.acao === "SALVAR") await salvarPortal(b, nomeU(u));
    else if (b.acao === "EXCLUIR") await prisma.finPortal.delete({ where: { id: Number(b.id) } });
    else if (b.acao !== "ABRIR") return Response.json({ error: "Ação inválida." }, { status: 400 });
    return Response.json(await listarPortais(true, true));
  } catch (e) { return Response.json({ error: e.message }, { status: 400 }); }
}
