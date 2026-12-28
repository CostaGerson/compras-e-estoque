export const dynamic = "force-dynamic";
// v1466 — link do conector do Claude do próprio usuário: GET situação · POST gera (substitui o anterior) · DELETE desativa
import { prisma } from "@/lib/prisma";
import { usuarioAtivo } from "@/lib/tarefas";
import { usuarioSessao, semSessao } from "@/lib/sessao";   // v1782 — gerar ou desligar o link exige a sessão da própria pessoa
import { conferirSenhaErp } from "@/lib/senhaErp";
import { gerarToken } from "@/lib/mcpClaude";

const base = () => (process.env.APP_URL || "https://erp.meridianpro.com.br").replace(/\/$/, "");
export async function GET(req) {
  const u = await usuarioAtivo(new URL(req.url).searchParams.get("u"));
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const x = await prisma.usuario.findUnique({ where: { id: u.id }, select: { mcpTokenHash: true, mcpCriadoEm: true, mcpGeral: true, isMaster: true } });
  return Response.json({ ativo: !!x?.mcpTokenHash, criadoEm: x?.mcpCriadoEm || null, geral: !!(x?.isMaster && x.mcpGeral) });
}
export async function POST(req) {
  const u = await usuarioSessao(req);
  if (!u) return semSessao();
  const token = await gerarToken(u.id);
  return Response.json({ ok: true, url: `${base()}/api/mcp/${token}` });
}
export async function DELETE(req) {
  const u = await usuarioSessao(req);
  if (!u) return semSessao();
  await prisma.usuario.update({ where: { id: u.id }, data: { mcpTokenHash: null, mcpCriadoEm: null, mcpGeral: false } });
  return Response.json({ ok: true });
}
// v1783 — PATCH { geral, senha } liga ou desliga o acesso geral (só master; ligar pede a senha do ERP)
//          PATCH { registro: true } → últimas alterações feitas pelo conector
export async function PATCH(req) {
  const u = await usuarioSessao(req);
  if (!u) return semSessao();
  if (!u.isMaster) return Response.json({ error: "Só o master usa o acesso geral." }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.registro) return Response.json({ registro: await prisma.mcpLog.findMany({ where: { usuarioId: u.id }, orderBy: { id: "desc" }, take: 30, select: { id: true, metodo: true, caminho: true, sensivel: true, confirmado: true, status: true, erro: true, em: true } }) });
  if (typeof b.geral !== "boolean") return Response.json({ error: "Nada para alterar." }, { status: 400 });
  if (b.geral) { const s = await conferirSenhaErp(u.id, b.senha); if (!s.ok) return Response.json({ error: s.error }, { status: s.status }); }
  await prisma.usuario.update({ where: { id: u.id }, data: { mcpGeral: b.geral } });
  return Response.json({ ok: true, geral: b.geral });
}
