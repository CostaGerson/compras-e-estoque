// v1739 — uma vez: CONTABILIDADE passa a R$ 2.431,50 (valor dos boletos) na Matriz e na recorrente; tira a crítica de janeiro/2027
import { prisma } from "@/lib/prisma";
const CHAVE = "AJUSTE|contabilidade-valor-v1739", K = "MATRIZ|administracao|i52";
export async function ajustarValorContabilidade() {
  if (await prisma.finConfig.findUnique({ where: { chave: CHAVE } })) return;
  const { alterarItemMatriz, atualizar } = await import("@/lib/finRecorrentes"), quem = "IGOR COSTA (AJUSTE V1739)";
  const m = await alterarItemMatriz(K, { valor: 2431.5 }, quem);
  const rec = await prisma.finRecorrencia.findFirst({ where: { chaveOrigem: K } });
  if (rec && Math.abs(Number(rec.valor) - 2431.5) > 0.009) await atualizar(rec.id, { valor: 2431.5 }, { quem });
  if (rec) for (const t of await prisma.finTitulo.findMany({ where: { recorrenciaId: rec.id, critica: { contains: "HONORÁRIOS: " } } })) {
    const c = String(t.critica).split(" ‖ ").filter((x) => !x.startsWith("HONORÁRIOS: ")).join(" ‖ ") || null;
    await prisma.finTitulo.update({ where: { id: t.id }, data: { critica: c } });
  }
  await prisma.finConfig.create({ data: { chave: CHAVE, valor: JSON.stringify({ em: new Date().toISOString(), matriz: m?.ok }) } });
}
