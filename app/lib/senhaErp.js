// v1739 — confirma a senha do ERP no servidor antes de uma ação sensível. 5 erros → espera 10 minutos.
//   (as rotas internas identificam a pessoa só pelo id enviado; aqui a senha é obrigatória) · v1782 — senha em hash
import { prisma } from "@/lib/prisma";
import { conferirUsuario } from "@/lib/senhaHash";
const erros = (globalThis.__senhaErpErros ||= new Map());
export async function conferirSenhaErp(usuarioId, senha) {
  const e = erros.get(usuarioId), vale = e && Date.now() - e.em < 600e3;
  if (vale && e.n >= 5) return { ok: false, status: 429, error: "Muitas senhas erradas. Espere 10 minutos." };
  erros.set(usuarioId, { n: (vale ? e.n : 0) + 1, em: Date.now() });   // conta antes de conferir: pedidos simultâneos não passam do limite
  const u = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { id: true, senha: true, senhaHash: true } });
  if (!(await conferirUsuario(u, senha))) return { ok: false, status: 403, error: "Senha do ERP incorreta." };
  erros.delete(usuarioId);
  return { ok: true };
}
