// v1212 — cadastro de parceiros (Dados › Parceiros)
export const dynamic = "force-dynamic";
import { usuarioAtivo } from "@/lib/kpi";
import { listarParceiros, salvarParceiro, excluirParceiro, AREAS } from "@/lib/parceiros";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  return Response.json({ parceiros: await listarParceiros(sp.get("todos") === "1"), areas: AREAS });
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioAtivo(b.usuarioId).catch(() => null);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const quem = [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase();
  const r = b.acao === "excluir" ? await excluirParceiro(b.id) : await salvarParceiro(b, quem);
  return Response.json(r, { status: r.error ? 400 : 200 });
}
