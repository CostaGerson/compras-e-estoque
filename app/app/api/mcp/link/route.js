export const dynamic = "force-dynamic";
// v1466 — link do conector do Claude do próprio usuário: GET situação · POST gera (substitui o anterior) · DELETE desativa
import { prisma } from "@/lib/prisma";
import { usuarioAtivo } from "@/lib/tarefas";
import { gerarToken } from "@/lib/mcpClaude";

const base = () => (process.env.APP_URL || "https://erp.meridianpro.com.br").replace(/\/$/, "");
export async function GET(req) {
  const u = await usuarioAtivo(new URL(req.url).searchParams.get("u"));
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const x = await prisma.usuario.findUnique({ where: { id: u.id }, select: { mcpTokenHash: true, mcpCriadoEm: true } });
  return Response.json({ ativo: !!x?.mcpTokenHash, criadoEm: x?.mcpCriadoEm || null });
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioAtivo(b.usuarioId);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const token = await gerarToken(u.id);
  return Response.json({ ok: true, url: `${base()}/api/mcp/${token}` });
}
export async function DELETE(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioAtivo(b.usuarioId);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  await prisma.usuario.update({ where: { id: u.id }, data: { mcpTokenHash: null, mcpCriadoEm: null } });
  return Response.json({ ok: true });
}
