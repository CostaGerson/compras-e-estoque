export const dynamic = "force-dynamic";
// Dados → Integrações → Agenda: tokens do próprio usuário. Gerar exige a senha do ERP, porque o token age em nome da pessoa.
import { conferirSenhaErp } from "@/lib/senhaErp";
import { usuarioPP, negadoPP } from "@/lib/pp";
import { gerarToken, listarTokens, revogarToken, ultimasAcoes, ENDPOINTS, CAMPOS_DOC } from "@/lib/agendaApi";

const quem = async (req) => { const u = await usuarioPP(req); return u && Number.isInteger(u.id) && !u.servicoPcp ? u : null; };
const situacao = async (u) => ({ tokens: await listarTokens(u.id), acoes: await ultimasAcoes(u.id), endpoints: ENDPOINTS, campos: CAMPOS_DOC, cabecalho: "x-api-key" });

export async function GET(req) {
  const u = await quem(req);
  return u ? Response.json(await situacao(u)) : negadoPP();
}
export async function POST(req) {
  const u = await quem(req);
  if (!u) return negadoPP();
  const b = await req.json().catch(() => ({}));
  const s = await conferirSenhaErp(u.id, b?.senha); if (!s.ok) return Response.json({ error: s.error }, { status: s.status });   // v1782
  const { token } = await gerarToken(u.id, b.nome);
  return Response.json({ ...(await situacao(u)), token }, { status: 201 });
}
export async function DELETE(req) {
  const u = await quem(req);
  if (!u) return negadoPP();
  const b = await req.json().catch(() => ({}));
  if (!(await revogarToken(b?.id, u.id))) return Response.json({ error: "Token não encontrado." }, { status: 404 });
  return Response.json(await situacao(u));
}
