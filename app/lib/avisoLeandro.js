// v483 — avisos ao encarregado do PCP (v1774: Vanilda; o nome do arquivo ficou): mensagem no sistema + notificação no celular
import { prisma } from "@/lib/prisma";
import { notificar } from "@/lib/push";
import { ehEncarregadoPcp } from "@/lib/acesso";

export async function usuariosLeandro() {
  return (await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true } }))
    .filter(ehEncarregadoPcp);
}
export async function avisarLeandro({ texto, titulo, resumo, tag, deId }) {
  const us = await usuariosLeandro();
  for (const u of us) {
    await prisma.mensagem.create({ data: { deId: Number(deId) || u.id, paraId: u.id, texto: String(texto).slice(0, 2000) } }).catch(() => null);
    await notificar(u.id, { titulo, texto: resumo || "", tag }).catch(() => null);
  }
  return us.length;
}
