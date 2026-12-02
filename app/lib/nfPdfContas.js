// v1307 — PDF da NF emitida pelo ERP (DANFE / DANFSe) anexado às contas a receber geradas por ela.
//   Antes só o XML ia para os anexos (a nota emitida aqui não tem PDF guardado: o PDF é gerado do XML).
import { prisma } from "@/lib/prisma";
import crypto from "crypto";

const limpo = (s) => String(s || "").replace(/["\\/:*?<>|\r\n]+/g, " ").trim().slice(0, 60);

export async function anexarPdfNasContas(fiscalNotaId, pdf, nome, quem = "SISTEMA") {
  if (!fiscalNotaId || !pdf) return 0;
  const fn = await prisma.fiscalNota.findUnique({ where: { id: Number(fiscalNotaId) }, select: { parcelas: true } });
  const ids = [...new Set((Array.isArray(fn?.parcelas) ? fn.parcelas : []).map((p) => Number(p.tituloId)).filter(Boolean))];
  if (!ids.length) return 0;
  const conteudo = Buffer.from(pdf).toString("base64");
  const hash = crypto.createHash("sha256").update(conteudo).digest("hex");
  let n = 0;
  for (const tituloId of ids) {
    const ja = await prisma.finTituloAnexo.findFirst({ where: { tituloId, OR: [{ hash }, { nome }] }, select: { id: true } });
    if (ja) continue;
    await prisma.finTituloAnexo.create({ data: { tituloId, nome, mime: "application/pdf", tamanho: Buffer.from(pdf).length, conteudo, hash, criadoPorNome: quem } }).then(() => n++).catch(() => null);
  }
  return n;
}

// NF-e emitida pelo ERP → DANFE nas contas
export async function pdfNfeNasContas(emissaoId, quem) {
  const x = await prisma.nfeEmissao.findUnique({ where: { id: Number(emissaoId) } });
  if (!x?.xmlProc || x.ambiente !== "PRODUCAO") return 0;
  const fn = await prisma.fiscalNota.findFirst({ where: { OR: [{ chave: x.chave }, { chaveRegistro: x.chave }, { chaveRegistro: `NFE|${x.chave}` }] }, select: { id: true } });
  if (!fn) return 0;
  const { pdfDanfe } = await import("@/lib/danfePdf");
  return anexarPdfNasContas(fn.id, await pdfDanfe(x.xmlProc), `DANFE ${x.numero} - ${limpo(x.destNome)}.pdf`, quem);
}
// NFS-e emitida pelo ERP → DANFSe nas contas
export async function pdfNfseNasContas(emissaoId, fiscalNotaId, quem) {
  const x = await prisma.nfseEmissao.findUnique({ where: { id: Number(emissaoId) } });
  if (!x || x.ambiente !== "PRODUCAO" || !fiscalNotaId) return 0;
  const { danfse } = await import("@/lib/nfseNacional");
  const d = await danfse(x.id);
  if (!d?.pdf) return 0;
  return anexarPdfNasContas(fiscalNotaId, d.pdf, `DANFSe ${x.numero || x.nDps} - ${limpo(x.tomadorNome)}.pdf`, quem);
}
