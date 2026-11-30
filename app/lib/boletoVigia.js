// v1227 — vigia dos boletos: conta a receber de boleto que não entrou em remessa, ou entrou e o banco não confirmou o registro,
// em mais de 2 dias úteis → crítica no contas a receber e mensagem para o financeiro (uma vez por conta e por motivo).
import { prisma } from "@/lib/prisma";
import { feriados } from "@/lib/diasUteis";

export const PRAZO_DU = 2;
const INICIO = new Date("2026-10-01T00:00:00Z");   // v1228 — retornos no sistema desde 05/10 (antes disso, KM / posição de títulos)
const P_REM = "BOLETO SEM REMESSA", P_REG = "BOLETO SEM REGISTRO NO BANCO";
const nossa = (c) => String(c || "").startsWith(P_REM) || String(c || "").startsWith(P_REG);
const dBR = (d) => new Date(d).toISOString().slice(0, 10).split("-").reverse().join("/");
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 });

// dias úteis completos depois do dia `desde` (AAAA-MM-DD) até hoje (BRT)
const diaBRT = (d) => new Date(new Date(d).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
export function duDesde(desde, hoje = new Date()) {
  const fim = diaBRT(hoje);
  const d = new Date(`${desde}T00:00:00Z`);
  let n = 0; const F = {};
  for (d.setUTCDate(d.getUTCDate() + 1); d.toISOString().slice(0, 10) <= fim; d.setUTCDate(d.getUTCDate() + 1)) {
    const a = d.getUTCFullYear(); F[a] ||= feriados(a);
    const w = d.getUTCDay();
    if (w > 0 && w < 6 && !F[a].has(d.toISOString().slice(5, 10))) n++;
  }
  return n;
}

export async function vigiarBoletos() {
  const ts = await prisma.finTitulo.findMany({
    where: { tipo: "RECEBER", formaPagamento: "BOLETO", createdAt: { gte: INICIO }, NOT: { titulo: { startsWith: "NORT - " } },
      OR: [{ status: "ABERTO" }, { critica: { startsWith: "BOLETO SEM" } }] },
    select: { id: true, titulo: true, parceiro: true, valor: true, vencimento: true, status: true, createdAt: true, remessa: true, remessaEm: true,
      registradoEm: true, cobranca: true, antecipadoForma: true, critica: true },
  });
  const novos = [];
  let criticas = 0, limpas = 0;
  for (const t of ts) {
    let motivo = null, tipo = null;
    const ativo = t.status === "ABERTO" && !t.antecipadoForma && !t.registradoEm && !t.cobranca;
    if (ativo && !t.remessa && duDesde(diaBRT(t.createdAt)) > PRAZO_DU) {
      tipo = "REM"; motivo = `${P_REM}: conta lançada em ${dBR(t.createdAt)} e o boleto não entrou em nenhuma remessa há mais de ${PRAZO_DU} dias úteis — gerar o boleto e subir a remessa.`;
    } else if (ativo && t.remessa && t.remessaEm && duDesde(new Date(t.remessaEm).toISOString().slice(0, 10)) > PRAZO_DU) {
      tipo = "REG"; motivo = `${P_REG}: está na remessa ${t.remessa} de ${dBR(t.remessaEm)} e nenhum retorno confirmou o registro em ${PRAZO_DU} dias úteis — conferir no banco se a remessa foi processada (suba os retornos) e, se não, reenviar.`;
    }
    if (motivo) {
      if (t.critica && !nossa(t.critica)) continue;   // já tem outra crítica: não sobrescreve
      if (t.critica !== motivo) { await prisma.finTitulo.update({ where: { id: t.id }, data: { critica: motivo.slice(0, 500) } }); criticas++; }
      const k = `VIGIA|BOLETO|${t.id}|${tipo}`;
      if (!(await prisma.finConfig.findUnique({ where: { chave: k } }).catch(() => null))) {
        await prisma.finConfig.create({ data: { chave: k, valor: new Date().toISOString() } }).catch(() => null);
        novos.push({ t, tipo });
      }
    } else if (nossa(t.critica)) { await prisma.finTitulo.update({ where: { id: t.id }, data: { critica: null, criticaVista: null } }); limpas++; }
  }
  if (novos.length) {
    const linha = ({ t }) => `• ${t.titulo} · ${t.parceiro} · R$ ${brl(t.valor)} · venc. ${dBR(t.vencimento)}${t.remessa ? ` · remessa ${t.remessa}` : ""}`;
    const rem = novos.filter((x) => x.tipo === "REM"), reg = novos.filter((x) => x.tipo === "REG");
    const txt = ["⚠ Boletos parados há mais de 2 dias úteis (veja o filtro Críticas no contas a receber):",
      ...(reg.length ? ["", `Na remessa, mas SEM REGISTRO confirmado pelo banco (${reg.length}):`, ...reg.map(linha)] : []),
      ...(rem.length ? ["", `Sem remessa (${rem.length}):`, ...rem.map(linha)] : [])].join("\n");
    const { notificarFinanceiro } = await import("@/lib/rh");
    await notificarFinanceiro(txt, null).catch((e) => console.error("[v1227] mensagem:", e.message));
  }
  return { criticas, limpas, avisados: novos.length };
}

export function agendarVigiaBoletos() {
  const rodar = async () => { try { const r = await vigiarBoletos(); if (r.criticas || r.limpas || r.avisados) console.log(`[v1227] boletos: ${r.criticas} crítica(s), ${r.limpas} limpa(s), ${r.avisados} avisado(s)`); } catch (e) { console.error("[v1227] vigia boletos:", e.message); } };
  setTimeout(rodar, 90 * 1000); setInterval(rodar, 60 * 60 * 1000);
}
