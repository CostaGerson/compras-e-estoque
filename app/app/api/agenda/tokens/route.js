export const dynamic = "force-dynamic";
// Dados → Integrações → Agenda: tokens do próprio usuário. Gerar exige a senha do ERP, porque o token age em nome da pessoa.
import { prisma } from "@/lib/prisma";
import { usuarioPP, negadoPP } from "@/lib/pp";
import { gerarToken, listarTokens, revogarToken, ultimasAcoes, ENDPOINTS, CAMPOS_DOC } from "@/lib/agendaApi";

const erros = (globalThis.__agendaSenhaErros ||= new Map());   // 5 senhas erradas → espera 10 min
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
  const e = erros.get(u.id);
  if (e && e.n >= 5 && Date.now() - e.em < 600e3) return Response.json({ error: "Muitas senhas erradas. Espere 10 minutos." }, { status: 429 });
  const s = (await prisma.usuario.findUnique({ where: { id: u.id }, select: { senha: true } }))?.senha;
  if (!s || String(b?.senha ?? "") !== s) {
    erros.set(u.id, { n: (e && Date.now() - e.em < 600e3 ? e.n : 0) + 1, em: Date.now() });
    return Response.json({ error: "Senha do ERP incorreta." }, { status: 403 });
  }
  erros.delete(u.id);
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
