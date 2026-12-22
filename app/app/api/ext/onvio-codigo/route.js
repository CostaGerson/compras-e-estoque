// v1742 — script do Google (conta contato@) → código de verificação do Onvio. Token próprio no cabeçalho X-Api-Key.
export const dynamic = "force-dynamic";
import { tokenConfere, perguntar, receber } from "@/lib/onvioCodigo";
export async function POST(req) {
  if (!(await tokenConfere(req.headers.get("x-api-key")))) return Response.json({ error: "Token inválido." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (b.acao === "perguntar") return Response.json(await perguntar());
  if (b.acao === "codigo") return Response.json(await receber(b.codigo));
  return Response.json({ error: "Ação inválida." }, { status: 400 });
}
