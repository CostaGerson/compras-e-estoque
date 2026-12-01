// v1255 — documentos fiscais emitidos pelo ERP para cada pedido (produção, autorizados): NF-e (DANFE HTML, PDF, XML) e NFS-e (PDF, XML)
import { prisma } from "@/lib/prisma";

export async function docsDosPedidos(numeros) {
  const ns = [...new Set((numeros || []).map(String).filter(Boolean))];
  if (!ns.length) return {};
  const [nfe, nfse] = await Promise.all([
    prisma.nfeEmissao.findMany({ where: { pedidoNumero: { in: ns }, ambiente: "PRODUCAO", status: { in: ["AUTORIZADA", "CANCELADA"] } }, select: { id: true, numero: true, status: true, valor: true, pedidoNumero: true }, orderBy: { numero: "asc" } }).catch(() => []),
    prisma.nfseEmissao.findMany({ where: { pedidoNumero: { in: ns }, ambiente: "PRODUCAO", status: "AUTORIZADA" }, select: { id: true, numero: true, valor: true, pedidoNumero: true }, orderBy: { id: "asc" } }).catch(() => []),
  ]);
  const out = {};
  for (const x of nfe) (out[x.pedidoNumero] ||= []).push({ tipo: "NF-e", id: x.id, numero: String(x.numero), valor: Number(x.valor), cancelada: x.status === "CANCELADA" });
  for (const x of nfse) (out[x.pedidoNumero] ||= []).push({ tipo: "NFS-e", id: x.id, numero: String(x.numero || ""), valor: Number(x.valor) });
  return out;
}
