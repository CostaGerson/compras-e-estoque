// v1782 — sessão assinada (cookie HttpOnly) criada no login. As rotas sensíveis usam a sessão, não o id enviado pela tela.
//   Trocar a senha ou bloquear o usuário derruba as sessões dele.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

const NOME = "ce_sessao", DIAS = 30;
const chave = () => {
  const k = process.env.SESSAO_KEY || process.env.DATABASE_URL;
  if (!k) throw new Error("Sem chave para assinar a sessão.");
  return crypto.createHash("sha256").update(`sessao|${k}`).digest();
};
export const chaveInterna = () => crypto.createHmac("sha256", chave()).update("interno").digest("base64url");   // v1785 — chamadas do próprio servidor (conector do Claude)
const assina = (id, exp, marca) => crypto.createHmac("sha256", chave()).update(`${id}.${exp}.${marca || ""}`).digest("base64url");
const seguro = (req) => (req.headers.get("x-forwarded-proto") || new URL(req.url).protocol).startsWith("https");
const linha = (req, valor, idade) => `${NOME}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${idade}${seguro(req) ? "; Secure" : ""}`;

export function cookieSessao(req, u) {
  const exp = Date.now() + DIAS * 864e5;
  return linha(req, `${u.id}.${exp}.${assina(u.id, exp, u.senhaHash)}`, DIAS * 86400);
}
export const cookieFim = (req) => linha(req, "", 0);
export async function usuarioSessao(req) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${NOME}=(\\d+)\\.(\\d+)\\.([\\w-]+)`));
  if (!m || Number(m[2]) < Date.now()) return null;
  const u = await prisma.usuario.findUnique({ where: { id: Number(m[1]) }, select: { id: true, isMaster: true, diretoria: true, ativo: true, senhaHash: true, nome: true, sobrenome: true, setor: true, permissoes: true } });
  if (!u?.ativo) return null;
  const a = Buffer.from(m[3]), b = Buffer.from(assina(m[1], m[2], u.senhaHash));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? u : null;
}
export const semSessao = () => Response.json({ error: "Por segurança, saia do sistema e entre de novo para continuar.", entrarDeNovo: true }, { status: 401 });
