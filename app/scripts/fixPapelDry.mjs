// v1303 — FPPs Dry (00382–00392): papel da sublimação total de 1,53 → 1,36 camisa/m (rendimento real medido em 02/12/2026:
//   4 pedidos Guimatex, 54 camisas adultas em 38,64 m = 0,716 m/camisa + gola sublimada em retângulo, 50 golas/m = 0,02 m → 0,736 m/camisa).
//   Só a aplicação SUBLIMACAO · TOTAL. Uma vez. Os resultados gravados (custo, breakeven) se atualizam ao abrir e salvar a FPP.
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
const FLAG = "AJUSTE|fpp-dry-papel-136-v1303";
const PCM = 1.36, PAPEL = String(Math.round((1 / PCM) * 1e6) / 1e6);
async function main() {
  if (await prisma.finConfig.findUnique({ where: { chave: FLAG } })) return;
  const fpps = await prisma.fpp.findMany({ where: { numero: { gte: 382, lte: 392 } } });
  const feitos = [];
  for (const f of fpps) {
    const e = f.entradas || {};
    const ps = Array.isArray(e.personalizacoes) ? e.personalizacoes : [];
    let de = null;
    const novas = ps.map((a) => {
      if (a?.metodo !== "SUBLIMACAO" || a?.local !== "TOTAL") return a;
      de = a.papel;
      const { pcm, ...resto } = a;
      return { ...resto, papel: PAPEL };
    });
    if (de == null) continue;
    await prisma.fpp.update({ where: { id: f.id }, data: { entradas: { ...e, personalizacoes: novas } } });
    feitos.push(`${String(f.numero).padStart(5, "0")}: ${de} → ${PAPEL}`);
  }
  console.log(`[v1303] papel dry 1,36 pç/m: ${feitos.join(" · ") || "nada"}`);
  await prisma.finConfig.create({ data: { chave: FLAG, valor: JSON.stringify(feitos) } });
}
main().catch((e) => console.error("[v1303]", e.message)).finally(() => prisma.$disconnect());
