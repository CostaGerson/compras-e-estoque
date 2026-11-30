// v1207 — observações (notas) de uma negociação de FPPs, salvas automaticamente
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioAtivo } from "@/lib/kpi";

const chave = (nome) => `NEG|OBS|${String(nome || "").trim().toUpperCase().slice(0, 150)}`;

export async function GET(req) {
  const nome = new URL(req.url).searchParams.get("nome");
  if (!nome) return Response.json({ texto: "" });
  const c = await prisma.finConfig.findUnique({ where: { chave: chave(nome) } }).catch(() => null);
  let v = {}; try { v = JSON.parse(c?.valor || "{}"); } catch {}
  return Response.json({ texto: v.texto || "", por: v.por || null, em: v.em || null });
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioAtivo(b.usuarioId).catch(() => null);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  if (!b.nome) return Response.json({ error: "Negociação não informada." }, { status: 400 });
  const v = { texto: String(b.texto || "").slice(0, 20000), por: [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase(), em: new Date().toISOString() };
  await prisma.finConfig.upsert({ where: { chave: chave(b.nome) }, create: { chave: chave(b.nome), valor: JSON.stringify(v) }, update: { valor: JSON.stringify(v) } });
  return Response.json({ ok: true, por: v.por, em: v.em });
}
