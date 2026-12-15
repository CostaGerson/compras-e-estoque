// v1626 — "Aplicar" no detalhe do artigo da FPP com os dados completos: cria (ou reaproveita) o artigo no estoque, com saldo zero,
//   já disponível para outras FPPs e compras. Origem "CADASTRO_FPP" (não fica escondido como os artigos de origem "FPP").
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const categoria = ["MALHA", "TECIDO"].includes(b.categoria) ? b.categoria : null;
  const nome = String(b.nome || "").trim().toUpperCase();
  const d = b.det || {};
  const tem = (v) => v != null && String(v).trim() !== "";
  if (!categoria || !nome) return Response.json({ error: "Artigo sem nome ou categoria." }, { status: 400 });
  const falta = [!tem(d.fornecedorId) && "fornecedor", !tem(d.cor) && "cor", !tem(d.largura) && "largura",
    categoria === "MALHA" && !tem(d.rendimento) && "rendimento", categoria === "MALHA" && !["RAMADA", "TUBULAR"].includes(d.tipoMalha) && "tipo da malha"].filter(Boolean);
  if (falta.length) return Response.json({ error: `Faltam dados para o estoque: ${falta.join(", ")}.` }, { status: 400 });
  const { artigoDaFpp } = await import("@/lib/compras");
  const det = { ...d, fornecedorId: Number(d.fornecedorId) || null };
  const id = await artigoDaFpp({ categoria, nome, unidade: categoria === "MALHA" ? "KG" : "M", det, valorUnitario: Number(String(b.custo || "").replace(",", ".")) > 0 ? Number(String(b.custo).replace(",", ".")) : null },
    { id: Number(b.fppId) || null }, prisma, { criar: true });
  const a = await prisma.artigo.findUnique({ where: { id }, select: { id: true, nome: true, origem: true } });
  if (a && a.origem === "FPP") await prisma.artigo.update({ where: { id }, data: { origem: "CADASTRO_FPP" } });
  return Response.json({ ok: true, id, nome: a?.nome || nome });
}
