// v1738 — uma vez: vencimento da CONTABILIDADE no dia 1 (Matriz e recorrente) e os 3 boletos em aberto do portal (out, nov e dez/2026)
import { prisma } from "@/lib/prisma";
const CHAVE = "AJUSTE|honorarios-v1738";
const DOCS = [
  ["ca814999eab64303a86c917157839630", "BOLETO HONORARIOS CONTABEIS - 10.2026.pdf", "2026-10-28T13:25:39.682Z"],
  ["bd3e6c65e38c4e7c929c15ef73946b1a", "BOLETO HONORARIOS CONTABEIS - 11.2026.pdf", "2026-11-25T13:32:26.955Z"],
  ["5f54cb93f6844d77b068fc24ffc2ac17", "BOLETO HONORARIOS CONTABEIS - 12.2026.pdf", "2026-12-22T12:34:06.837Z"],
];
export async function ajustarHonorarios() {
  if (await prisma.finConfig.findUnique({ where: { chave: CHAVE } })) return;
  const quem = "PORTAL DA CONTABILIDADE", K = "MATRIZ|administracao|i52";
  const { alterarItemMatriz, atualizar } = await import("@/lib/finRecorrentes");
  const m = await alterarItemMatriz(K, { diaVencimento: 1 }, quem);
  const rec = await prisma.finRecorrencia.findFirst({ where: { chaveOrigem: K } });
  if (rec && rec.diaVencimento !== 1) await atualizar(rec.id, { diaVencimento: 1 }, { quem });
  const { readFile } = await import("fs/promises"), { join } = await import("path");
  const { processarBoletos } = await import("@/lib/guiasPortal");
  const l = [];
  for (const [id, nome, criado] of DOCS) l.push({ id, nome, criado, path: "Financeiro/Boleto/2026", buf: await readFile(join(process.cwd(), "scripts/honorarios", nome)) });
  const r = await processarBoletos(l, quem);
  await prisma.finConfig.create({ data: { chave: CHAVE, valor: JSON.stringify({ em: new Date().toISOString(), matriz: m, contas: r }) } });
  console.log("[v1738] honorários:", JSON.stringify(r));
}
