export const dynamic = "force-dynamic";
// v1466 — servidor MCP do Claude (Streamable HTTP, respostas JSON). O token do link identifica o usuário.
import { usuarioDoToken, tratar } from "@/lib/mcpClaude";

const J = (b, status = 200) => new Response(b === null ? null : JSON.stringify(b), { status, headers: b === null ? {} : { "content-type": "application/json" } });

export async function POST(req, { params }) {
  const u = await usuarioDoToken(params.token);
  if (!u) return J({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Link do conector inválido ou desativado. Gere um novo no Meu perfil do ERP." } }, 401);
  let b;
  try { b = await req.json(); } catch { return J({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }, 400); }
  if (Array.isArray(b)) {
    const r = (await Promise.all(b.map((m) => tratar(m, u)))).filter(Boolean);
    return r.length ? J(r) : J(null, 202);
  }
  const r = await tratar(b, u);
  return r ? J(r) : J(null, 202);
}
export async function GET() { return new Response("Use POST (MCP Streamable HTTP).", { status: 405, headers: { allow: "POST" } }); }
export async function DELETE() { return J(null, 204); }
