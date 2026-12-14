// v1599 — baixas em duplicidade pelo mesmo comprovante (uma vez):
//   o comprovante de uma parcela paga com juros (ex.: NF 157266 4/5, venc. 11/11, paga 18/11) baixou também a parcela seguinte
//   de mesmo valor (5/5, venc. 11/12) — juros "pagos" antes do vencimento. A parcela certa fica como está (com os juros);
//   a outra volta para EM ABERTO, sem o anexo e sem a observação da baixa.
//   Assinatura: conta PAGA por comprovante, com valor pago > valor, paga mais de 1 dia ANTES do vencimento, e outra conta PAGA
//   do mesmo fornecedor com a mesma data e o mesmo valor pago.
import { prisma } from "@/lib/prisma";

const K = "FIX|V1599|COMPROVANTE_DUPLICADO";
const DIA = 86400000;
const so = (s) => String(s || "").replace(/\D/g, "");
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const brl = (v) => "R$ " + (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mesmoForn = (a, b) => (so(a.documento).length >= 11 && so(a.documento) === so(b.documento)) || (!!a.parceiro && a.parceiro === b.parceiro);

export async function desfazerDuplicadas() {
  if (globalThis.__v1599) return; globalThis.__v1599 = true;
  if (await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null)) return;
  const pagos = await prisma.finTitulo.findMany({
    where: { tipo: "PAGAR", status: "PAGO", observacao: { contains: "BAIXA POR COMPROVANTE" }, dataPagamento: { gte: new Date("2026-06-01T00:00:00Z") } },
    select: { id: true, titulo: true, parceiro: true, documento: true, valor: true, valorPago: true, vencimento: true, dataPagamento: true, observacao: true },
  });
  const feitos = [];
  for (const t of pagos) {
    const vp = Number(t.valorPago ?? t.valor);
    const antes = Math.round((new Date(t.vencimento) - new Date(t.dataPagamento)) / DIA);
    if (!(vp > Number(t.valor) + 0.01 && antes > 1)) continue;                       // juros antes do vencimento
    const mesmoDia = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", status: "PAGO", id: { not: t.id }, dataPagamento: t.dataPagamento },
      select: { id: true, titulo: true, parceiro: true, documento: true, valor: true, valorPago: true, vencimento: true, dataPagamento: true } });
    const certa = mesmoDia.find((o) => o.id !== t.id && iso(o.dataPagamento) === iso(t.dataPagamento) && Math.abs(Number(o.valorPago ?? o.valor) - vp) < 0.005
      && mesmoForn(o, t) && Math.round((new Date(o.vencimento) - new Date(o.dataPagamento)) / DIA) <= 1);
    if (!certa) continue;
    const obs = String(t.observacao || "").split(" · ").filter((x) => !/^BAIXA POR COMPROVANTE|^CONTA R\$ .*= PAGO R\$/.test(x));
    obs.push(`V1599: BAIXA DESFEITA — O COMPROVANTE DE ${iso(t.dataPagamento).split("-").reverse().join("/")} (${brl(vp)}) É DA CONTA #${certa.id} (${certa.titulo})`);
    await prisma.$transaction([
      prisma.finTitulo.update({ where: { id: t.id }, data: { status: "ABERTO", dataPagamento: null, valorPago: null, observacao: obs.join(" · ").slice(0, 500), atualizadoPorNome: "SISTEMA (V1599)" } }),
      prisma.finTituloAnexo.deleteMany({ where: { tituloId: t.id, nome: { startsWith: "COMPROVANTE" } } }),
    ]);
    // o comprovante no card do mês passa a apontar para a conta certa (e não baixa de novo)
    const arqs = await prisma.finArquivo.findMany({ where: { tipo: { codigo: "BRADESCO_COMPROVANTES" } }, select: { id: true, itens: true } });
    for (const a of arqs) {
      const lista = a.itens?.comprovantes || [];
      let mudou = false;
      for (const c of lista) if (Number(c.tituloId) === t.id) { c.status = "JA"; c.tituloId = certa.id; mudou = true; }
      if (mudou) await prisma.finArquivo.update({ where: { id: a.id }, data: { itens: { ...a.itens, comprovantes: lista } } });
    }
    feitos.push(`#${t.id} ${t.titulo} (venc ${iso(t.vencimento)}) → em aberto; comprovante fica na #${certa.id} ${certa.titulo}`);
  }
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), feitos }).slice(0, 5000) } });
  console.log(`[v1599] baixas duplicadas desfeitas: ${feitos.length}\n${feitos.join("\n")}`);
}
