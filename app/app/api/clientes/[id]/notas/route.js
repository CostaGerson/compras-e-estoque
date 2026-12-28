import { NextResponse } from "next/server";
import { prisma } from "../../../../../lib/prisma";
import { vendaDaNf } from "@/lib/kpiAuto";
import { usuarioAtivo, veValores } from "@/lib/kpi";

export const dynamic = "force-dynamic";

// v1773 — compras do cliente: notas importadas no cadastro + NFs de venda do Movimento fiscal e do histórico do KM (mesmo CNPJ, sem canceladas e remessas)
// As que vêm do fiscal são só leitura (auto) e o valor delas só sai para quem vê valores.
export async function GET(req, { params }) {
  const id = Number(params.id);
  const [notas, cli, u] = await Promise.all([
    prisma.clienteNota.findMany({ where: { clienteId: id }, orderBy: [{ dataEmissao: "desc" }, { createdAt: "desc" }] }),
    prisma.cliente.findUnique({ where: { id }, select: { cnpj: true } }),
    usuarioAtivo(new URL(req.url).searchParams.get("u")),
  ]);
  let doc = String(cli?.cnpj || "").replace(/\D/g, "");
  if (doc.length === 12 || doc.length === 13) doc = doc.padStart(14, "0");   // v1774 — CNPJ gravado sem o zero à esquerda
  if (!u || doc.length < 11) return NextResponse.json(notas);
  const ve = veValores(u);
  const docs = [...new Set([doc, String(cli.cnpj).trim()])];
  const [fis, his] = await Promise.all([
    prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", documento: { in: docs } }, select: { id: true, chave: true, numero: true, emissao: true, valor: true, natureza: true, motivo: true, temXml: true, xml: true, pedidoNumero: true } }),
    prisma.nfHistorico.findMany({ where: { tipo: "SAIDA", canceladaEm: null, documento: { in: docs } }, select: { id: true, chave: true, numero: true, emissao: true, valor: true, natureza: true, xml: true } }),
  ]);
  const semZ = (x) => String(x || "").replace(/^0+(?=\d)/, "");
  const vistas = new Set(notas.map((n) => n.chave).filter(Boolean)), numeros = new Set(notas.map((n) => semZ(n.numero)).filter(Boolean));
  const extra = [];
  for (const [n, k] of [...fis.map((n) => [n, "F"]), ...his.map((n) => [{ ...n, temXml: true }, "H"])]) {
    if ((n.chave && vistas.has(n.chave)) || numeros.has(semZ(n.numero))) continue;
    if (n.chave) vistas.add(n.chave);
    const v = vendaDaNf(n); if (!v) continue;
    numeros.add(semZ(n.numero));
    extra.push({ id: `${k}${n.id}`, auto: true, chave: n.chave, numero: n.numero, pedidoVenda: n.pedidoNumero || null, dataEmissao: n.emissao, valorTotal: ve ? v.valor : null });
  }
  return NextResponse.json([...notas, ...extra].sort((a, b) => +new Date(b.dataEmissao || 0) - +new Date(a.dataEmissao || 0)));
}
