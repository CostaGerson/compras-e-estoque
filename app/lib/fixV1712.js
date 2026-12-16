// v1712 — um pagamento baixando DUAS parcelas (uma vez):
//   a parcela vencida foi baixada à mão (valor da conta, sem comprovante) e o comprovante do mesmo boleto (com juros/multa)
//   baixou a parcela SEGUINTE da mesma NF, que ainda nem tinha vencido. Correção:
//   · a parcela certa (vencida) recebe o valor pago com encargos, a observação da baixa e o comprovante;
//   · a parcela seguinte volta para EM ABERTO (sem a baixa e sem o comprovante);
//   · Doptex: as 2ªs parcelas foram pagas de fato em 16/12/2026 (DDA) → baixa com o valor do DDA;
//   · Emive: conta de dezembro (paga 16/12/2026, DDA) + recorrência mensal a partir de jan/2027.
import { prisma } from "@/lib/prisma";

const K = "FIX|V1712|PARCELA_SEGUINTE";
const brl = (v) => "R$ " + (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const d = (s) => new Date(`${s}T00:00:00Z`);
// [conta baixada errado (seguinte), conta certa (vencida)]
const PARES = [[2315, 2314], [2683, 2682], [2740, 2739], [2760, 2759], [2782, 2781], [2785, 2784], [2259, 2258]];
// pagamento real das 2ªs parcelas Doptex (DDA de 16/12/2026)
const DDA = { 2760: 2771.07, 2782: 499.18, 2785: 1191.89 };

export async function corrigirParcelaSeguinte() {
  if (globalThis.__v1712) return; globalThis.__v1712 = true;
  if (await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null)) return;
  const feitos = [];
  for (const [w, c] of PARES) {
    const [W, R] = await Promise.all([prisma.finTitulo.findUnique({ where: { id: w } }), prisma.finTitulo.findUnique({ where: { id: c } })]);
    if (!W || !R || W.status !== "PAGO" || R.status !== "PAGO" || !/BAIXA POR COMPROVANTE/.test(W.observacao || "")) { feitos.push(`#${w}: pulada (mudou desde a análise)`); continue; }
    const partes = String(W.observacao || "").split(" · ");
    const daBaixa = partes.filter((x) => /^BAIXA POR COMPROVANTE|^CONTA R\$ .*= PAGO R\$/.test(x));
    const resto = partes.filter((x) => !daBaixa.includes(x));
    const vp = Number(W.valorPago ?? W.valor), quando = W.dataPagamento.toISOString().slice(0, 10).split("-").reverse().join("/");
    const encargos = Math.round((vp - Number(R.valor)) * 100) / 100;
    const obsR = [R.observacao, ...daBaixa.map((x) => x.replace(/^CONTA R\$ [\d.,]+/, `CONTA ${brl(R.valor)}`)), `V1712: COMPROVANTE DE ${quando} (${brl(vp)}) MOVIDO DA #${W.id}, QUE AINDA NÃO TINHA VENCIDO`].filter(Boolean).join(" · ").slice(0, 1000);
    resto.push(`V1712: BAIXA DESFEITA — O COMPROVANTE DE ${quando} (${brl(vp)}) ERA DA PARCELA VENCIDA #${R.id}`);
    const pagoDDA = DDA[W.id];
    const dadosW = pagoDDA
      ? { status: "PAGO", dataPagamento: d("2026-12-16"), valorPago: pagoDDA,
          observacao: [...resto, `PAGO EM 16/12/2026 (DDA) · CONTA ${brl(W.valor)} + JUROS ${brl(pagoDDA - Number(W.valor))} = PAGO ${brl(pagoDDA)}`].join(" · ").slice(0, 1000) }
      : { status: "ABERTO", dataPagamento: null, valorPago: null, observacao: resto.join(" · ").slice(0, 1000) };
    await prisma.$transaction([
      prisma.finTituloAnexo.updateMany({ where: { tituloId: W.id, nome: { startsWith: "COMPROVANTE" } }, data: { tituloId: R.id } }),
      prisma.finTitulo.update({ where: { id: R.id }, data: { valorPago: vp, observacao: obsR, atualizadoPorNome: "SISTEMA (V1712)" } }),
      prisma.finTitulo.update({ where: { id: W.id }, data: { ...dadosW, atualizadoPorNome: "SISTEMA (V1712)" } }),
    ]);
    // o comprovante no card do mês passa a apontar para a conta certa
    const arqs = await prisma.finArquivo.findMany({ where: { tipo: { codigo: "BRADESCO_COMPROVANTES" } }, select: { id: true, itens: true } });
    for (const a of arqs) {
      const lista = a.itens?.comprovantes || []; let mudou = false;
      for (const x of lista) if (Number(x.tituloId) === W.id) { x.tituloId = R.id; mudou = true; }
      if (mudou) await prisma.finArquivo.update({ where: { id: a.id }, data: { itens: { ...a.itens, comprovantes: lista } } });
    }
    feitos.push(`#${R.id} ${R.titulo}: pago ${brl(vp)} (encargos ${brl(encargos)}) · #${W.id} ${W.titulo}: ${pagoDDA ? `pago 16/12 ${brl(pagoDDA)} (DDA)` : "EM ABERTO"}`);
  }
  // Emive — dezembro (DDA 16/12) + recorrência mensal
  try {
    const nov = await prisma.finTitulo.findUnique({ where: { id: 4499 } });
    const ja = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", parceiro: { contains: "EMIVE" }, competencia: "2026-12", status: { not: "CANCELADO" } }, select: { id: true } });
    if (nov && !ja) {
      const t = await prisma.finTitulo.create({ data: { tipo: "PAGAR", titulo: nov.titulo, parceiro: nov.parceiro, documento: nov.documento, valor: 304.72, vencimento: d("2026-12-16"), competencia: "2026-12",
        previsao: false, valorConfirmado: true, rateio: nov.rateio || [], forma: "MANUAL", formaPagamento: "BOLETO", pagoPor: nov.pagoPor || undefined,
        status: "PAGO", dataPagamento: d("2026-12-16"), valorPago: 304.72, observacao: "V1712: PAGO EM 16/12/2026 (DDA) · CONTA DE DEZEMBRO QUE NÃO TINHA SIDO LANÇADA", criadoPorNome: "SISTEMA (V1712)" } });
      feitos.push(`Emive: conta #${t.id} de dezembro paga 16/12 (R$ 304,72)`);
    }
    if (nov && !(await prisma.finRecorrencia.findFirst({ where: { parceiro: nov.parceiro, ativo: true }, select: { id: true } }))) {
      const r = await prisma.finRecorrencia.create({ data: { tipo: "PAGAR", titulo: nov.titulo, parceiro: nov.parceiro, documento: nov.documento, valor: 304.72, diaVencimento: 16,
        formaPagamento: "BOLETO", rateio: nov.rateio || [], inicio: "2027-01", ativo: true, observacao: "V1712 — MONITORAMENTO EMIVE (DIA DO VENCIMENTO A CONFERIR NO BOLETO)", criadoPorNome: "SISTEMA (V1712)" } });
      feitos.push(`Emive: recorrência #${r.id} mensal a partir de jan/2027 (dia 16)`);
    }
  } catch (e) { feitos.push(`Emive: erro ${e.message}`); }
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), feitos }).slice(0, 5000) } });
  console.log(`[v1712]\n${feitos.join("\n")}`);
}
