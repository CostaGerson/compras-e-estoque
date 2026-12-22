// v1737 — portais onde ficam as contas do mês (link, usuário, senha cifrada). Só o master vê usuário e senha.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

function chave() { return crypto.createHash("sha256").update(`portais-fin|${process.env.NFE_CERT_KEY || process.env.DATABASE_URL || "ce"}`).digest(); }
export function cifrar(txt) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", chave(), iv);
  const enc = Buffer.concat([c.update(String(txt), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
export function decifrar(s) {
  const [iv, tag, enc] = String(s).split(".").map((x) => Buffer.from(x, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", chave(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}
export function linkValido(u) {
  const t = String(u || "").trim(); if (!t) return null;
  try { const x = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`); return /^https?:$/.test(x.protocol) && x.hostname.includes(".") ? x.href : false; } catch { return false; }
}
// contas recorrentes que costumam vir de um portal: fora folha, sócios, mútuos, impostos e PIX combinado
const FORA = /FOLHA|SAL[ÁA]RIO|PR[ÓO]-?LABORE|M[ÚU]TUO|D[ÍI]VIDA|TRIBUTOS|FGTS|INSS|PROVIS|ADIANTAMENTO|EST[ÁA]GIO|HIGIENIZA|PADARIA|INSUMOS|CONFRATERN|BENEF[ÍI]CIOS NORT|TAR\. MNT|A DEFINIR/i;
export function sugestoes(recs, portais) {
  const usadas = new Set(portais.map((p) => p.recorrenciaId).filter(Boolean));
  return recs.filter((r) => !usadas.has(r.id) && (r.formaPagamento !== "PIX" || /[ÁA]GUA|ENERGIA|INTERNET|TELEF/i.test(r.titulo)) && !FORA.test(`${r.titulo} ${r.parceiro}`));
}

// aberto = o master confirmou a senha do ERP nesta requisição: só então vai o usuário de cada portal
export async function listarPortais(master, aberto = false) {
  const [l, recs, on] = await Promise.all([
    prisma.finPortal.findMany({ orderBy: [{ ativo: "desc" }, { nome: "asc" }] }),
    prisma.finRecorrencia.findMany({ where: { tipo: "PAGAR", ativo: true }, select: { id: true, titulo: true, parceiro: true, diaVencimento: true, formaPagamento: true }, orderBy: { titulo: "asc" } }),
    import("@/lib/onvio").then((m) => m.infoOnvio()),
  ]);
  const nomeRec = Object.fromEntries(recs.map((r) => [r.id, `${r.titulo} · ${r.parceiro}`]));
  return {
    master, aberto, recorrencias: recs, sugestoes: master ? sugestoes(recs, l) : [],
    onvio: { usuario: aberto ? on.usuario : null, temSenha: on.temSenha, situacao: on.situacao, ultimaOk: on.ultimaOk },
    portais: l.map(({ senha, consultas, ...p }) => ({ ...p, usuario: aberto ? p.usuario : null, temUsuario: !!p.usuario, temSenha: !!senha, conta: nomeRec[p.recorrenciaId] || null, ultimaConsulta: master ? (consultas || []).at?.(-1) || null : null })),
  };
}

export async function salvarPortal(b, quem) {
  const nome = String(b.nome || "").trim().toUpperCase().slice(0, 80);
  if (!nome) throw new Error("Informe o nome do portal.");
  const url = linkValido(b.url);
  if (url === false) throw new Error("O link não é válido.");
  const dia = Number(b.dia) || null;
  if (dia && (dia < 1 || dia > 31)) throw new Error("O dia vai de 1 a 31.");
  const data = {
    nome, url, usuario: String(b.usuario || "").trim().slice(0, 160) || null, buscar: String(b.buscar || "").trim().slice(0, 200) || null, dia,
    recorrenciaId: Number(b.recorrenciaId) || null, observacao: String(b.observacao || "").trim().slice(0, 500) || null, ativo: b.ativo !== false, atualizadoPorNome: quem,
    ...(b.senha ? { senha: cifrar(b.senha) } : b.limparSenha ? { senha: null } : {}),
  };
  return b.id ? prisma.finPortal.update({ where: { id: Number(b.id) }, data }) : prisma.finPortal.create({ data: { ...data, criadoPorNome: quem } });
}

// mostra a senha e registra quem viu
export async function verSenha(id, quem) {
  const p = await prisma.finPortal.findUnique({ where: { id: Number(id) } });
  if (!p?.senha) throw new Error("Este portal não tem senha salva.");
  await prisma.finPortal.update({ where: { id: p.id }, data: { consultas: [...(Array.isArray(p.consultas) ? p.consultas : []), { por: quem, em: new Date().toISOString() }].slice(-30) } });
  return decifrar(p.senha);
}
