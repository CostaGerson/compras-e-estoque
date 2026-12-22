// v1733 — consultoria de RH no banco: separa o valor fixo do valor por pessoa na Matriz (uma vez) e acha a conta do mês
import { prisma } from "@/lib/prisma";
import { FIXO_INICIAL, PADRAO_CONSULTORIA, itemConsultoria } from "@/lib/consultoriaRh";

const CHAVE = "AJUSTE|consultoria-rh-v1733";
let pronto = false;
export async function garantirConsultoriaRh() {
  if (pronto) return;
  if (await prisma.finConfig.findUnique({ where: { chave: CHAVE } })) { pronto = true; return; }
  const m = await prisma.finMatriz.findFirst({ where: { oficial: true } });
  if (!m) return;
  const dados = JSON.parse(JSON.stringify(m.dados || {}));
  const it = (dados.administracao || []).find((i) => /FRECCIA/i.test(i.parceiro || "") || /CONS\w*\.?\s+(DE\s+)?RH\b/i.test(i.natureza || ""));
  if (!it) { await prisma.finConfig.create({ data: { chave: CHAVE, valor: "SEM ITEM" } }).catch(() => null); pronto = true; return; }
  const antes = Number(it.valor) || 0;
  it.consultoriaRH = true;
  it.valor = FIXO_INICIAL;
  dados.parametros = { ...(dados.parametros || {}), consultoriaRH: { ...PADRAO_CONSULTORIA } };
  // a fatura cobra só os sócios IGOR e PEDRO
  for (const p of dados.pessoal || []) if (p.regime === "DIRETOR" && /^MAYCON/i.test(p.nome || "") && p.consRh === undefined) p.consRh = 0;
  await prisma.$transaction([
    prisma.finConfig.create({ data: { chave: CHAVE, valor: JSON.stringify({ em: new Date().toISOString(), antes, fixo: FIXO_INICIAL }) } }),
    prisma.finMatrizVersao.create({ data: { matrizId: m.id, dados: m.dados, usuarioNome: m.atualizadoPor, resumo: "antes de: consultoria RH dividida em fixo (administração) e valor por funcionário (pessoal)" } }),
    prisma.finMatriz.update({ where: { id: m.id }, data: { dados, atualizadoPor: "SISTEMA (v1733)" } }),
  ]);
  pronto = true;
}

export async function recConsultoria() {
  const m = await prisma.finMatriz.findFirst({ where: { oficial: true }, select: { dados: true } });
  const it = itemConsultoria(m?.dados);
  const rec = it ? await prisma.finRecorrencia.findFirst({ where: { chaveOrigem: `MATRIZ|administracao|${it.id}` }, select: { id: true, titulo: true, parceiro: true, valor: true } }) : null;
  return { dados: m?.dados || null, item: it, rec };
}
