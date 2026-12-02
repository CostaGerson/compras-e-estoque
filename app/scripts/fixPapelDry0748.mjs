// v1309 — FPPs Dry (00382–00392): papel da sublimação total = 0,748 m/camisa (≈1,34 pç/m).
//   0,736 m medido (v1303: corpo 0,716 + gola 0,02) + margem de segurança e sobra da calandra (decisão do Gerson, 02/12/2026).
//   Só a aplicação SUBLIMACAO · TOTAL. Uma vez. Os resultados gravados (custo, breakeven) se atualizam ao abrir e salvar a FPP.
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
const FLAG = "AJUSTE|fpp-dry-papel-0748-v1309";
const PAPEL = "0.748";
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
  console.log(`[v1309] papel dry 0,748 m/pç: ${feitos.join(" · ") || "nada"}`);
  await prisma.finConfig.create({ data: { chave: FLAG, valor: JSON.stringify(feitos) } });
}
main().catch((e) => console.error("[v1309]", e.message)).finally(() => prisma.$disconnect());
