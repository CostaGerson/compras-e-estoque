// v1356 — destinatário de documento fiscal (entrega com terceiros): busca por CNPJ/CPF ou nome em clientes, fornecedores e terceirizados;
//   CNPJ que não está em nenhum cadastro → consulta na Receita.  GET ?q=
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";

const dig = (s) => String(s || "").replace(/\D/g, "");
const up = (s) => String(s || "").trim().toUpperCase();
const end = (x) => ({ logradouro: up(x.logradouro), numero: up(x.numero), complemento: up(x.complemento), bairro: up(x.bairro), municipio: up(x.municipio), uf: up(x.uf), cep: dig(x.cep) });

export async function GET(req) {
  const q = String(new URL(req.url).searchParams.get("q") || "").trim();
  const d = dig(q);
  if (d.length < 5 && q.length < 3) return Response.json({ lista: [] });
  const porDoc = d.length >= 8;
  const docs = porDoc ? [...new Set([d, d.replace(/^0+/, ""), d.padStart(14, "0")])] : [];
  const nome = up(q);
  const out = [];
  const cli = await prisma.cliente.findMany({ where: porDoc ? { OR: docs.map((x) => ({ cnpj: { startsWith: x } })) } : { OR: [{ razaoSocial: { contains: nome, mode: "insensitive" } }, { nomeFantasia: { contains: nome, mode: "insensitive" } }] }, take: 10 }).catch(() => []);
  for (const c of cli) out.push({ origem: "CLIENTE", id: c.id, doc: dig(c.cnpj), nome: up(c.razaoSocial || c.nomeFantasia), fantasia: up(c.nomeFantasia), ie: dig(c.inscricaoEstadual), ...end(c), email: String(c.emailNf || "").toLowerCase(), telefone: c.telefones || "" });
  const fcs = porDoc ? await prisma.fornecedorCnpj.findMany({ where: { OR: docs.map((x) => ({ cnpj: { startsWith: x } })) }, include: { fornecedor: true }, take: 10 }).catch(() => []) : [];
  const fns = porDoc ? [] : await prisma.fornecedor.findMany({ where: { OR: [{ nome: { contains: nome, mode: "insensitive" } }, { razaoSocial: { contains: nome, mode: "insensitive" } }, { nomeFantasia: { contains: nome, mode: "insensitive" } }] }, include: { cnpjs: true }, take: 10 }).catch(() => []);
  for (const x of fcs) out.push({ origem: "FORNECEDOR", id: x.fornecedor.id, doc: dig(x.cnpj), nome: up(x.razaoSocial || x.fornecedor.razaoSocial || x.fornecedor.nome), fantasia: up(x.fornecedor.nomeFantasia), ie: dig(x.fornecedor.inscricaoEstadual), ...end(x.fornecedor), email: String(x.fornecedor.emailNf || x.fornecedor.email || "").toLowerCase(), telefone: x.fornecedor.telefones || x.fornecedor.telefone || "" });
  for (const f of fns) out.push({ origem: "FORNECEDOR", id: f.id, doc: dig(f.cnpjs?.[0]?.cnpj), nome: up(f.razaoSocial || f.nome), fantasia: up(f.nomeFantasia), ie: dig(f.inscricaoEstadual), ...end(f), email: String(f.emailNf || f.email || "").toLowerCase(), telefone: f.telefones || f.telefone || "" });
  const pre = await prisma.prestador.findMany({ where: porDoc ? { documento: { not: null } } : { nome: { contains: nome, mode: "insensitive" } }, take: porDoc ? 500 : 10 }).catch(() => []);
  for (const p of pre) {
    const pd = dig(p.documento);
    if (porDoc && (!pd || !docs.some((x) => pd === x || pd.padStart(14, "0") === x.padStart(14, "0") || pd.startsWith(x)))) continue;
    out.push({ origem: p.tipo === "FREELANCER" ? "FREELANCER" : "TERCEIRIZADO", id: p.id, doc: dig(p.documento), nome: up(p.nome), fantasia: "", ie: "", logradouro: up(p.endereco), numero: "", complemento: "", bairro: "", municipio: "", uf: "", cep: "", email: "", telefone: p.telefone || "" });
  }
  // CNPJ completo fora dos cadastros → Receita
  if (porDoc && (d.length === 14 || (d.length > 11 && d.length < 14)) && !out.some((x) => x.doc.padStart(14, "0") === d.padStart(14, "0") && x.municipio)) {
    try {
      const { consultarReceita } = await import("@/lib/cnpjConsulta");
      const r = await consultarReceita(d);
      if (r.dados) out.push({ origem: "RECEITA", id: null, doc: r.dados.doc, nome: up(r.dados.nome), fantasia: up(r.dados.fantasia), ie: dig(r.dados.ie), logradouro: up(r.dados.logradouro), numero: up(r.dados.numero), complemento: up(r.dados.complemento), bairro: up(r.dados.bairro), municipio: up(r.dados.municipio), uf: up(r.dados.uf), cep: dig(r.dados.cep), cMun: r.dados.cMun || "", email: r.dados.email || "", telefone: "", fonte: r.dados.fonte });
      else if (!out.length) return Response.json({ lista: [], aviso: r.error || "CNPJ não encontrado." });
    } catch (e) { if (!out.length) return Response.json({ lista: [], aviso: e.message }); }
  }
  return Response.json({ lista: out.slice(0, 15) });
}
