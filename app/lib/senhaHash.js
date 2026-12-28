// v1782 — senhas dos usuários só como hash (scrypt com sal). Formato: s1$<sal>$<hash>. O campo antigo "senha" fica sempre vazio.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

const deriva = (senha, sal) => new Promise((ok, ko) => crypto.scrypt(String(senha), sal, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? ko(e) : ok(k))));
export async function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  return `s1$${sal.toString("base64")}$${(await deriva(senha, sal)).toString("base64")}`;
}
export async function confere(senha, hash) {
  const [v, sal, h] = String(hash || "").split("$");
  if (v !== "s1" || !sal || !h || typeof senha !== "string" || !senha) return false;
  const a = Buffer.from(h, "base64"), b = await deriva(senha, Buffer.from(sal, "base64"));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// confere a senha de um usuário já lido; senha antiga em texto vira hash na hora. Devolve o hash em uso ou null.
export async function conferirUsuario(u, senha) {
  if (!u) return null;
  if (u.senhaHash) return (await confere(senha, u.senhaHash)) ? u.senhaHash : null;
  if (!u.senha || typeof senha !== "string" || u.senha !== senha) return null;
  const senhaHash = await hashSenha(senha);
  await prisma.usuario.updateMany({ where: { id: u.id, senha: u.senha, senhaHash: null }, data: { senhaHash, senha: "" } });
  return (await prisma.usuario.findUnique({ where: { id: u.id }, select: { senhaHash: true } }))?.senhaHash || null;
}
// ao subir: converte as senhas que ainda estão em texto (as criadas pelo seed também)
export async function converterSenhas() {
  const l = await prisma.usuario.findMany({ where: { senha: { not: "" } }, select: { id: true, senha: true, senhaHash: true } });
  let n = 0;
  for (const u of l) {
    const r = await prisma.usuario.updateMany({ where: { id: u.id, senha: u.senha }, data: { senha: "", ...(u.senhaHash ? {} : { senhaHash: await hashSenha(u.senha) }) } });
    n += r.count;
  }
  return n;
}
export const semSegredos = (u) => { if (!u) return u; const { senha, senhaHash, resetHash, resetExpira, mcpTokenHash, ...r } = u; return { ...r, temSenha: !!(senhaHash || senha) }; };
