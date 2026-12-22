// v1741 — uma vez: baixa dos boletos de honorários de out e nov/2026 (contas #340 e #341), pagos em 22/12/2026 com multa e juros, com os comprovantes do Bradesco
import { prisma } from "@/lib/prisma";
const CHAVE = "AJUSTE|baixa-honorarios-v1741";
const L = [
  { id: 340, doc: "13494", arq: "comprovante-10.2026.pdf", multa: 48.63, juros: 39.67, pago: 2519.8, ctrl: "0001954" },
  { id: 341, doc: "13590", arq: "comprovante-11.2026.pdf", multa: 48.63, juros: 17, pago: 2497.13, ctrl: "0001955" },
];
export async function baixarHonorarios() {
  if (await prisma.finConfig.findUnique({ where: { chave: CHAVE } })) return;
  const { readFile } = await import("fs/promises"), { join } = await import("path"), { hashB64, jaImportados } = await import("@/lib/finHash");
  const { PATCH } = await import("@/app/api/fin/titulos/[id]/route");
  const u = await prisma.usuario.findFirst({ where: { isMaster: true, ativo: true, nome: { equals: "IGOR", mode: "insensitive" } }, select: { id: true } });
  const brl = (v) => v.toFixed(2).replace(".", ","), out = [];
  for (const x of L) {
    const t = await prisma.finTitulo.findUnique({ where: { id: x.id } });
    if (!u || !t || t.numeroDoc !== x.doc || Number(t.valor) !== 2431.5) { out.push(`${x.id}: não confere`); continue; }
    if (t.status === "ABERTO") {
      const r = await PATCH(new Request("http://interno", { method: "POST", body: JSON.stringify({ usuarioId: u.id, acao: "baixar", dataPagamento: "2026-12-22", valorPago: x.pago }) }), { params: { id: String(x.id) } });
      if (!r.ok) { out.push(`${x.id}: ${(await r.json()).error}`); continue; }
      await prisma.finTitulo.update({ where: { id: x.id }, data: { observacao: [t.observacao, `BAIXA POR COMPROVANTE BOLETO 22/12/2026 (BRADESCO, DOC ${x.ctrl}): R$ 2431,50 + MULTA R$ ${brl(x.multa)} + JUROS R$ ${brl(x.juros)}`].filter(Boolean).join(" · ").slice(0, 4000) } });
    }
    const buf = await readFile(join(process.cwd(), "scripts/honorarios", x.arq)), conteudo = buf.toString("base64"), hash = hashB64(conteudo);
    if (!(await jaImportados([hash]))[hash]) await prisma.finTituloAnexo.create({ data: { tituloId: x.id, nome: `COMPROVANTE BOLETO 22-12-2026 DGC ORGANIZACAO CONTABIL ${x.doc}.pdf`, tipo: "comprovante", mime: "application/pdf", tamanho: buf.length, conteudo, hash, criadoPorNome: "IGOR COSTA" } });
    out.push(`${x.id}: baixada`);
  }
  await prisma.finConfig.create({ data: { chave: CHAVE, valor: JSON.stringify({ em: new Date().toISOString(), out }) } });
}
