// v1486 — pagamentos em cartório (protesto) no extrato: o lançamento a identificar com o mesmo valor do total
//   de uma conta a pagar protestada (protesto.total) é identificado sozinho. Conta com rateio (principal na conta
//   original + TAXAS DE PROTESTO) → o lançamento é desmembrado nas mesmas proporções.
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

const DIA = 86400000;
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const RX_CARTORIO = /TABELIONATO|CARTORIO|CART[OÓ]RIO|PROTESTO|TABELIAO/i;

export async function identificarCartorios(competencia, { quem = "PROTESTO (AUTOMÁTICO)" } = {}) {
  const ls = (await prisma.finLancamento.findMany({
    where: { competencia, contaId: null, substituido: false, desmembrado: false, paiId: null, valor: { lt: 0 } },
    select: { id: true, competencia: true, arquivoId: true, banco: true, data: true, historico: true, documento: true, identificacao: true, valor: true, ordem: true },
  })).filter((l) => RX_CARTORIO.test(`${l.historico} ${l.identificacao || ""}`) || /COBRANCA|BOLETO/i.test(l.historico));   // boleto do cartório costuma vir como "PAG COBRANCA NET"
  if (!ls.length) return { identificados: 0 };
  const tits = (await prisma.finTitulo.findMany({
    where: { tipo: "PAGAR", status: { in: ["ABERTO", "PAGO"] }, protesto: { not: Prisma.DbNull } },
    select: { id: true, titulo: true, parceiro: true, valor: true, valorPago: true, rateio: true, protesto: true, status: true, dataPagamento: true },
  }).catch(() => [])).filter((t) => t.protesto && typeof t.protesto === "object" && Number(t.protesto.total) > 0);
  const usados = new Set(), feitos = [];
  for (const l of ls.sort((a, b) => a.data - b.data)) {
    const v = r2(-Number(l.valor)), dl = new Date(l.data).getTime();
    const c = tits.filter((t) => {
      if (usados.has(t.id)) return false;
      const tot = [t.protesto.total, t.valor, t.valorPago].map(Number).filter((x) => x > 0);
      if (!tot.some((x) => Math.abs(r2(x) - v) <= 0.01)) return false;
      const em = t.protesto.em ? new Date(t.protesto.em).getTime() - 10 * DIA : 0;
      const prazo = t.protesto.prazo ? new Date(`${t.protesto.prazo}T00:00:00Z`).getTime() + 10 * DIA : Infinity;
      if (dl < em || dl > prazo) return false;
      if (t.status === "PAGO" && t.dataPagamento && Math.abs(new Date(t.dataPagamento).getTime() - dl) > 6 * DIA) return false;
      return true;
    });
    if (c.length !== 1) continue;   // nenhum ou mais de um com o mesmo valor: não chuta
    const t = c[0];
    const rat = (Array.isArray(t.rateio) ? t.rateio : []).filter((x) => x && x.contaId && Number(x.pct) > 0);
    if (!rat.length) continue;
    const ident = `PROTESTO · ${String(t.parceiro || t.titulo || "").toUpperCase()}`.slice(0, 120);
    if (rat.length === 1) {
      await prisma.finLancamento.update({ where: { id: l.id }, data: { contaId: Number(rat[0].contaId), regraId: null, identificadoPor: quem, ...(l.identificacao ? {} : { identificacao: ident }) } });
    } else {
      const soma = rat.reduce((s, x) => s + Number(x.pct), 0);
      let resto = r2(Number(l.valor));
      const partes = rat.map((x, i) => {
        const val = i === rat.length - 1 ? resto : r2(Number(l.valor) * Number(x.pct) / soma);
        resto = r2(resto - val);
        return { contaId: Number(x.contaId), valor: val };
      }).filter((p) => p.valor);
      await prisma.$transaction([
        prisma.finLancamento.update({ where: { id: l.id }, data: { desmembrado: true } }),
        prisma.finLancamento.createMany({ data: partes.map((p) => ({
          competencia: l.competencia, arquivoId: l.arquivoId, banco: l.banco, data: l.data, historico: l.historico, documento: l.documento,
          identificacao: l.identificacao || ident, valor: p.valor, origem: "PARTE", paiId: l.id, ordem: l.ordem, contaId: p.contaId, identificadoPor: quem })) }),
      ]);
    }
    usados.add(t.id);
    feitos.push({ lancamentoId: l.id, tituloId: t.id, valor: v, titulo: t.titulo, partes: rat.length });
  }
  if (feitos.length) console.log(`[v1486] ${competencia}: ${feitos.length} pagamento(s) de cartório identificados pelo protesto`);
  return { identificados: feitos.length, feitos };
}
