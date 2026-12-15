// v1654 — PCP: compras ainda abertas do pedido (pergunta antes de concluir). X-Api-Key igual a /api/ext/compras. ?pedido=NUM
export const dynamic = "force-dynamic";
import { tokenExterno } from "@/lib/compras";
import { comprasPendentesDoPedido } from "@/lib/pic";

export async function GET(req) {
  const tk = req.headers.get("x-api-key") || "";
  if (!tk || tk !== (await tokenExterno())) return Response.json({ error: "Token inválido." }, { status: 401 });
  const u = new URL(req.url);
  const pedidos = String(u.searchParams.get("pedido") || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 30);
  const out = {};
  for (const p of pedidos) out[p] = await comprasPendentesDoPedido(p);
  return Response.json({ pedidos: out });
}
