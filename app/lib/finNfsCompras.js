// v1393 — NF lançada pelo Compras cuja conta a pagar já nasceu pelo movimento fiscal (XML importado): liga a NF às contas
//   (sai do card "Notas fiscais lançadas pelo Compras")
import { prisma } from "@/lib/prisma";

let _em = 0;
export async function ligarNfsComprasAoFiscal(forcar = false) {
  if (!forcar && Date.now() - _em < 3 * 60 * 1000) return 0;
  _em = Date.now();
  const pend = await prisma.notaFiscal.findMany({ where: { titulos: { none: {} } }, select: { id: true, numero: true, chave: true, fornecedor: { select: { cnpjs: { select: { cnpj: true } } } } }, take: 500, orderBy: { id: "desc" } });
  let n = 0;
  for (const nf of pend) {
    const docs = (nf.fornecedor?.cnpjs || []).map((c) => String(c.cnpj || "").replace(/\D/g, "")).filter(Boolean);
    const or = [];
    if (nf.chave) or.push({ chave: nf.chave }, { chaveRegistro: nf.chave });
    if (docs.length) or.push({ numero: String(Number(nf.numero) || nf.numero), documento: { in: docs } }, { numero: String(nf.numero), documento: { in: docs } });
    if (!or.length) continue;
    const fn = await prisma.fiscalNota.findFirst({ where: { tipo: "ENTRADA", OR: or }, select: { parcelas: true } }).catch(() => null);
    const ids = (Array.isArray(fn?.parcelas) ? fn.parcelas : []).map((p) => Number(p.tituloId)).filter(Boolean);
    if (!ids.length) continue;
    const r = await prisma.finTitulo.updateMany({ where: { id: { in: ids }, notaFiscalId: null }, data: { notaFiscalId: nf.id } });
    if (r.count) n++;
  }
  return n;
}
