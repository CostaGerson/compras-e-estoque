export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { conferirUsuario, semSegredos } from "@/lib/senhaHash";
import { cookieSessao, cookieFim } from "@/lib/sessao";

const erros = (globalThis.__loginErros ||= new Map());   // v1782 — 10 senhas erradas (usuário + endereço) → espera 10 min
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const login = String(b.login || "").trim().toLowerCase();
  const senha = String(b.senha || "");
  if (!login) return Response.json({ error: "Informe usuário e senha" }, { status: 400 });
  const k = `${login}|${req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") || "").split(",").pop().trim()}`;
  const e = erros.get(k), vale = e && Date.now() - e.em < 600e3;
  if (vale && e.n >= 10) return Response.json({ error: "Muitas tentativas. Espere 10 minutos." }, { status: 429 });
  const u = await prisma.usuario.findUnique({ where: { login } });
  // v1197 — o usuário "estoque" entra sem senha (só a guia Estoque); os demais continuam exigindo senha
  const semSenha = !!u && u.senha === "" && !u.senhaHash && !u.isMaster && !u.diretoria && Array.isArray(u.permissoes) && u.permissoes.includes("SO_ESTOQUE");
  if (!senha && !semSenha) return Response.json({ error: "Informe usuário e senha" }, { status: 400 });
  const hash = semSenha ? null : await conferirUsuario(u, senha);
  if (!u || (!semSenha && !hash)) {
    if (erros.size > 5000) erros.clear();
    erros.set(k, { n: (vale ? e.n : 0) + 1, em: Date.now() });
    return Response.json({ error: "Usuário ou senha inválidos" }, { status: 401 });
  }
  erros.delete(k);
  if (!u.ativo) return Response.json({ error: "Usuário bloqueado. Fale com o master." }, { status: 403 });
  return Response.json(semSegredos(u), { headers: { "set-cookie": cookieSessao(req, { id: u.id, senhaHash: hash }) } });
}
// sair
export async function DELETE(req) { return Response.json({ ok: true }, { headers: { "set-cookie": cookieFim(req) } }); }
