// v1264 — NF-e / NFS-e cancelada (produção): o que o ERP desfaz, igual para as duas
//   1) contas a receber da nota → CANCELADO (vão para a lixeira; conta já baixada não é mexida e vira aviso)
//   2) nota no movimento fiscal → só registrada, motivo "NF CANCELADA" (o SPED a escritura como cancelada; XML/PDF ficam)
//   3) pedido → a NF sai do faturamento, volta para "a faturar" e o PCP mostra a exclamação "NF … EMITIDA E CANCELADA"
import { prisma } from "@/lib/prisma";

const semZ = (x) => String(x || "").trim().replace(/^0+(?=\d)/, "");

export async function cancelarContasDaNota(fn, quem, justificativa) {
  const feito = [], avisos = [];
  if (!fn) return { feito, avisos };
  const parc = Array.isArray(fn.parcelas) ? fn.parcelas : [];
  const ids = [...new Set(parc.map((p) => Number(p.tituloId)).filter(Boolean))];
  const ts = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } } }) : [];
  const { paraLixeira } = await import("@/lib/finLixeira");
  let n = 0;
  for (const t of ts) {
    if (t.status === "CANCELADO") continue;
    if (t.status === "PAGO") { avisos.push(`Conta "${t.titulo}" (R$ ${Number(t.valor).toFixed(2)}) já está baixada: estorne a baixa e cancele à mão.`); continue; }
    if (t.nossoNumero) { try { await (await import("@/lib/boletos")).instrucoesPorEdicao(t, { ...t, status: "CANCELADO" }, quem); } catch {} }   // v1275 — boleto: baixa na próxima remessa
    await paraLixeira(t, quem, "CANCELADA").catch(() => null);
    await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem || null,
      ...(t.chaveImport ? { chaveImport: `${t.chaveImport}|CANCELADA|${t.id}`.slice(0, 190) } : {}),
      observacao: [t.observacao, `NF ${fn.numero} CANCELADA`].filter(Boolean).join(" · ").slice(0, 1000) } }).catch(async () =>
      prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem || null } }));
    n++;
  }
  if (n) feito.push(`${n} conta(s) a receber cancelada(s)`);
  await prisma.fiscalNota.update({ where: { id: fn.id }, data: { acao: "REGISTRADA", motivo: `NF CANCELADA${justificativa ? ` · ${String(justificativa).trim()}` : ""}`.slice(0, 500),   // v1289 — motivo aparece na coluna Obs. do movimento fiscal
    parcelas: parc.map((p) => ({ ...p, situacao: "CANCELADA" })) } });
  if (fn.tipo === "SAIDA") await prisma.finNfSaida.deleteMany({ where: { chave: String(fn.chave || fn.chaveRegistro || "").slice(0, 60), docId: null } }).catch(() => null);
  feito.push("nota marcada como cancelada no movimento fiscal");
  return { feito, avisos };
}

// rotulo: como a NF aparece no pedido ("16" para NF-e, "NFS-e 6" para NFS-e)
export async function voltarPedidoAFaturar(pedidoNumero, rotulo, quem) {
  const feito = [], avisos = [];
  if (!pedidoNumero) return { feito, avisos };
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(pedidoNumero) }, select: { id: true, numero: true, nfsFaturadas: true } });
  if (!p) { avisos.push(`Pedido ${pedidoNumero} não encontrado.`); return { feito, avisos }; }
  const casada = (Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).some((x) => semZ(x.numero) === semZ(rotulo));
  if (casada) {
    const { descasarNf } = await import("@/lib/faturamentoCasamento");
    const d = await descasarNf({ pedidoNumero: p.numero, numero: rotulo, quem }).catch((e) => ({ error: e.message }));
    if (d?.error) avisos.push(`Pedido ${p.numero}: ${d.error}`);
  }
  const atual = await prisma.pedidoVenda.findUnique({ where: { id: p.id }, select: { obs: true, status: true } });
  const marca = `${/^NFS-e/i.test(rotulo) ? "" : "NF "}${rotulo} EMITIDA E CANCELADA`.toUpperCase();
  const obs = String(atual?.obs || "").split(" · ").filter((x) => x && !new RegExp(`^NF ${semZ(rotulo)} DESCASADA`, "i").test(x) && x.toUpperCase() !== marca);
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { obs: [...obs, marca].join(" · ").slice(0, 1000),
    ...(atual?.status === "FATURADO" ? { status: "ANDAMENTO", faturadoEm: null } : {}), atualizadoPorNome: quem || "SISTEMA" } });
  feito.push(`pedido ${p.numero} voltou para a faturar`);
  return { feito, avisos };
}

export const juntar = (...rs) => ({ feito: rs.flatMap((r) => r?.feito || []), avisos: rs.flatMap((r) => r?.avisos || []) });
