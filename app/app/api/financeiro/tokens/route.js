export const dynamic = "force-dynamic";
// v1739 — Dados → Integrações → Contas a pagar: tokens do próprio usuário. Gerar exige a senha do ERP.
import { usuarioMaster } from "@/lib/fin";
import { conferirSenhaErp } from "@/lib/senhaErp";
import { gerarToken, listarTokens, revogarToken, ultimasAcoes, ENDPOINTS, CAMPOS_DOC } from "@/lib/pagarApi";

const quem = (req) => usuarioMaster(req.headers.get("x-usuario-id"));
const negado = () => Response.json({ error: "Sem acesso ao financeiro." }, { status: 403 });
const situacao = async (u) => ({ tokens: await listarTokens(u.id), acoes: await ultimasAcoes(u.id), endpoints: ENDPOINTS, campos: CAMPOS_DOC, cabecalho: "x-api-key" });

export async function GET(req) { const u = await quem(req); return u ? Response.json(await situacao(u)) : negado(); }
export async function POST(req) {
  const u = await quem(req); if (!u) return negado();
  const b = await req.json().catch(() => ({}));
  const s = await conferirSenhaErp(u.id, b.senha); if (!s.ok) return Response.json({ error: s.error }, { status: s.status });
  const { token } = await gerarToken(u.id, b);
  return Response.json({ ...(await situacao(u)), token }, { status: 201 });
}
export async function DELETE(req) {
  const u = await quem(req); if (!u) return negado();
  const b = await req.json().catch(() => ({}));
  if (!(await revogarToken(b?.id, u.id))) return Response.json({ error: "Token não encontrado." }, { status: 404 });
  return Response.json(await situacao(u));
}
