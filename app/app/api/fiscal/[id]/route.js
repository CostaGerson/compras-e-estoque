export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioMaster, usuarioSoMaster, soMaster, negado } from "@/lib/fin";
import { nomeU } from "@/lib/finTitulos";
import { excluirRegistro } from "@/lib/fiscal";

// GET ?u=&arq=xml|pdf → arquivo da nota
export async function GET(req, { params }) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  const n = await prisma.fiscalNota.findUnique({ where: { id: Number(params.id) }, select: { numero: true, modelo: true, xml: true, xmlNome: true, pdf: true, pdfNome: true, motivo: true } });
  const cancelada = /CANCELADA/.test(String(n?.motivo || ""));   // v1269 — PDF com a marca d'água
  const marca = async (b) => (cancelada ? (await import("@/lib/pdfCancelada")).marcaCancelada(b) : b);
  const pdf = sp.get("arq") === "pdf";
  // v1259 — PDF gerado do XML quando a nota não tem PDF guardado (NF-e → DANFE · NFS-e nacional → DANFSe)
  if (n && pdf && !n.pdf && n.xml) {
    try {
      const ger = /<infNFe/.test(n.xml) ? (await import("@/lib/danfePdf")).pdfDanfe(n.xml)
        : /<infNFSe/.test(n.xml) ? (await import("@/lib/danfsePdf")).pdfDanfse(n.xml, { municipios: Object.fromEntries([[(n.xml.match(/<cLocIncid>(\d+)</) || [])[1], (n.xml.match(/<xLocIncid>([^<]*)</) || [])[1]]]) }) : null;
      if (ger) return new Response(await marca(await ger), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${sp.get("baixar") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(`${n.modelo || "NF"} ${n.numero}.pdf`)}` } });
    } catch (e) { return Response.json({ error: `Não consegui gerar o PDF do XML: ${e.message}` }, { status: 500 }); }
  }
  if (!n || !(pdf ? n.pdf : n.xml)) return Response.json({ error: "Arquivo não encontrado." }, { status: 404 });
  const buf = pdf ? await marca(Buffer.from(n.pdf, "base64")).catch(() => Buffer.from(n.pdf, "base64")) : Buffer.from(n.xml, "utf8");
  const nome = (pdf ? n.pdfNome : n.xmlNome) || `NF ${n.numero}.${pdf ? "pdf" : "xml"}`;
  return new Response(buf, { headers: {
    "Content-Type": pdf ? "application/pdf" : "application/xml; charset=utf-8",
    "Content-Disposition": `${sp.get("baixar") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(nome)}`,
  } });
}

// DELETE { usuarioId } → exclui o registro (contas criadas por ele vão para a lixeira)
export async function DELETE(req, { params }) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioSoMaster(b.usuarioId, "nfEntrada", "contasPagar", "contasReceber", "faturamento");
  if (!u) return soMaster();
  const r = await excluirRegistro(params.id, nomeU(u));
  if (r.error) return Response.json(r, { status: 400 });
  return Response.json(r);
}
