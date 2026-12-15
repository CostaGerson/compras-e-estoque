// v1635 — cadastro da Loja Way (cliente do portal) com os dados para a NF enviados pela loja (uma vez)
import { prisma } from "@/lib/prisma";

const K = "FIX|V1635|CADASTRO_WAY";
const DADOS = {
  razaoSocial: "66.277.010 GABRIEL TAKASHI LACERDA NUNES HORI", nomeFantasia: "LOJA WAY", cnpj: "66277010000187", inscricaoEstadual: "159279058115",
  logradouro: "RUA DO COMERCIO", numero: "144", complemento: "CASA", bairro: "JARDIM DOS OLIVAS", municipio: "GUARULHOS", uf: "SP", cep: "07263560",
  emailNf: "lojaway.br@gmail.com", telefones: "11977095293", contribuinteIcms: true,
};

export async function cadastroWay() {
  if (globalThis.__v1635) return; globalThis.__v1635 = true;
  if (await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null)) return;
  const us = await prisma.usuario.findMany({ where: { setor: "CLIENTE", portalClienteId: { not: null } }, select: { portalClienteId: true } });
  const ids = [...new Set(us.map((x) => x.portalClienteId))];
  const cs = ids.length ? await prisma.cliente.findMany({ where: { id: { in: ids } }, select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true } }) : [];
  const way = cs.find((c) => /\bWAY\b/i.test(`${c.nomeFantasia || ""} ${c.razaoSocial || ""}`));
  if (!way) { console.error("[v1635] cliente do portal Loja Way não encontrado"); return; }
  // outro cadastro com o mesmo CNPJ (cnpj é único): não sobrescreve, só avisa no log
  const outro = await prisma.cliente.findFirst({ where: { cnpj: DADOS.cnpj, NOT: { id: way.id } }, select: { id: true, razaoSocial: true } });
  const data = outro ? (({ cnpj, ...x }) => x)(DADOS) : DADOS;
  await prisma.cliente.update({ where: { id: way.id }, data });
  await prisma.finConfig.upsert({ where: { chave: K }, create: { chave: K, valor: JSON.stringify({ clienteId: way.id, em: new Date().toISOString(), cnpjEmOutro: outro?.id || null }) }, update: { valor: "ok" } });
  console.log(`[v1635] cadastro da Loja Way (cliente ${way.id}) atualizado${outro ? ` — CNPJ já está no cliente ${outro.id} (${outro.razaoSocial}): CNPJ não alterado` : ""}`);
}
