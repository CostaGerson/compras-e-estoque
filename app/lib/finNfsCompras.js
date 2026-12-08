// v1393 — NF lançada pelo Compras cuja conta a pagar já nasceu pelo movimento fiscal (XML importado): liga a NF às contas
// v1452 — o card "Notas fiscais lançadas pelo Compras" saiu: o sistema garante sozinho que toda NF do Compras tem as contas a pagar.
//   1) as contas criadas pelo movimento fiscal (fiscalNota.parcelas) são ligadas à NF (o v1393 gravava num campo que não existe
//      — notaFiscalId — e falhava calado: por isso as notas voltavam para o card);
//   2) NF com XML sem nota no movimento fiscal e sem conta: gera as contas pelas duplicatas, como no lançamento do Compras.
import { prisma } from "@/lib/prisma";

let _em = 0;
const so = (s) => String(s || "").replace(/\D/g, "");

// contas do movimento fiscal desta NF (pela chave ou pelo número + CNPJ do fornecedor)
async function contasDoFiscal(nf) {
  const docs = (nf.fornecedor?.cnpjs || []).map((c) => so(c.cnpj)).filter(Boolean);
  const or = [];
  if (nf.chave) or.push({ chave: nf.chave }, { chaveRegistro: `NFE|${nf.chave}` });
  if (docs.length) or.push({ numero: String(Number(nf.numero) || nf.numero), documento: { in: docs } }, { numero: String(nf.numero), documento: { in: docs } });
  if (!or.length) return { achou: false, ids: [] };
  const fn = await prisma.fiscalNota.findFirst({ where: { tipo: "ENTRADA", OR: or }, select: { id: true, parcelas: true } }).catch(() => null);
  return { achou: !!fn, ids: (Array.isArray(fn?.parcelas) ? fn.parcelas : []).map((p) => Number(p.tituloId)).filter(Boolean) };
}

export async function ligarNfsComprasAoFiscal(forcar = false, diag = null) {
  if (!forcar && Date.now() - _em < 3 * 60 * 1000) return 0;
  _em = Date.now();
  const pend = await prisma.notaFiscal.findMany({ where: { finIgnorada: false, titulos: { none: {} } },
    select: { id: true, numero: true, chave: true, temXml: true, arquivoXml: true, dataEmissao: true, fornecedor: { select: { cnpjs: { select: { cnpj: true } } } } }, take: 500, orderBy: { id: "desc" } });
  let n = 0;
  for (const nf of pend) {
    try {
      const f = await contasDoFiscal(nf);
      if (diag) diag.push({ nf: nf.numero, chave: nf.chave, achou: f.achou, ids: f.ids });
      if (f.ids.length) {
        const r = await prisma.finTitulo.updateMany({ where: { id: { in: f.ids }, nfId: null }, data: { nfId: nf.id } });
        if (r.count) { n++; continue; }
      }
      if (f.achou) continue;   // está no movimento fiscal (só registrada ou sem parcela): o movimento fiscal é quem decide
      if (nf.arquivoXml && nf.dataEmissao && nf.dataEmissao >= new Date("2026-10-01T00:00:00Z")) {   // antes da virada do ERP não gera conta
        const { gerarContasNf } = await import("@/lib/nfEntrada");
        const r = await gerarContasNf({ xml: nf.arquivoXml, nfId: nf.id, historico: false, quem: "SISTEMA (NF DO COMPRAS)" });
        if (r.criadas || r.jaExistiam) n++;
        // parcela que já existia por outro caminho (mesma chave): liga a conta à NF
        if (!r.criadas && r.jaExistiam && nf.chave) await prisma.finTitulo.updateMany({ where: { chaveImport: { startsWith: `NFE|${nf.chave}|` }, nfId: null, status: { not: "CANCELADO" } }, data: { nfId: nf.id } });
      }
    } catch (e) { console.log("nfs compras:", nf.id, e.message); if (diag) diag.push({ nf: nf.numero, erro: e.message }); }
  }
  return n;
}
