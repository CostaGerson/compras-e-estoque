// v1739 — confirma a senha do ERP no servidor antes de uma ação sensível. 5 erros → espera 10 minutos.
//   (as rotas internas identificam a pessoa só pelo id enviado; aqui a senha é obrigatória)
import { prisma } from "@/lib/prisma";
const erros = (globalThis.__senhaErpErros ||= new Map());
export async function conferirSenhaErp(usuarioId, senha) {
  const e = erros.get(usuarioId), vale = e && Date.now() - e.em < 600e3;
  if (vale && e.n >= 5) return { ok: false, status: 429, error: "Muitas senhas erradas. Espere 10 minutos." };
  const s = (await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { senha: true } }))?.senha;
  if (!s || typeof senha !== "string" || senha !== s) { erros.set(usuarioId, { n: (vale ? e.n : 0) + 1, em: Date.now() }); return { ok: false, status: 403, error: "Senha do ERP incorreta." }; }
  erros.delete(usuarioId);
  return { ok: true };
}
