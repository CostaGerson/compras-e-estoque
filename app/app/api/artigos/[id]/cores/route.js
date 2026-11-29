// v1206 — equiparar a cor do artigo manual com a cor do catálogo (cartela) do mesmo fornecedor
export const dynamic = "force-dynamic";
import { usuarioAtivo } from "@/lib/kpi";
import { sugestoesCor, casarCor, recusarCasamento } from "@/lib/corCasamento";

export async function GET(req, { params }) {
  return Response.json(await sugestoesCor(params.id));
}
export async function POST(req, { params }) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioAtivo(b.usuarioId).catch(() => null);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const quem = [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase();
  const r = b.acao === "recusar" ? await recusarCasamento(params.id) : await casarCor(params.id, b.catalogoId, quem);
  return Response.json(r, { status: r.error ? 400 : 200 });
}
