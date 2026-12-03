// v1352 — GTIN/EAN por produto (código do item) e tamanho: vai no cEAN/cEANTrib da NF-e
import { prisma } from "@/lib/prisma";

const dig = (s) => String(s || "").replace(/\D/g, "");
export function dvGtinOk(g) {
  const d = [...g].map(Number), b = d.slice(0, -1).reverse();
  const t = b.reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (t % 10)) % 10 === d[d.length - 1];
}
// normaliza: planilha que comeu o zero da frente (11 dígitos → GTIN-12); aceita 8, 12, 13 e 14 com dígito verificador certo
export function normalizarGtin(v) {
  let g = dig(v);
  if (!g) return { gtin: null };
  if (g.length === 11) g = `0${g}`;
  if (![8, 12, 13, 14].includes(g.length)) return { erro: `GTIN ${v}: ${g.length} dígitos (precisa ter 8, 12, 13 ou 14).` };
  if (!dvGtinOk(g)) return { erro: `GTIN ${v}: dígito verificador não confere.` };
  return { gtin: g };
}
export const tamNorm = (t) => String(t || "").trim().toUpperCase();
export async function mapaGtin(codigos) {
  const cs = [...new Set((codigos || []).map((c) => String(c || "").trim()).filter(Boolean))];
  if (!cs.length) return {};
  const l = await prisma.produtoGtin.findMany({ where: { codigo: { in: cs } } }).catch(() => []);
  return Object.fromEntries(l.map((x) => [`${x.codigo}|${x.tamanho}`, x.gtin]));
}
export async function listarGtin(codigo) {
  return prisma.produtoGtin.findMany({ where: codigo ? { codigo: String(codigo).trim() } : {}, orderBy: [{ codigo: "asc" }, { id: "asc" }] });
}
// grava linhas [{ codigo, tamanho, gtin, descricao }]; gtin vazio apaga
export async function salvarGtin(linhas, quem) {
  const out = { gravados: 0, apagados: 0, erros: [] };
  for (const x of linhas || []) {
    const codigo = String(x.codigo || "").trim(), tamanho = tamNorm(x.tamanho);
    if (!codigo) { out.erros.push(`linha sem código (${x.gtin || ""})`); continue; }
    const n = normalizarGtin(x.gtin);
    if (n.erro) { out.erros.push(`${codigo} ${tamanho}: ${n.erro}`); continue; }
    if (!n.gtin) { const r = await prisma.produtoGtin.deleteMany({ where: { codigo, tamanho } }); out.apagados += r.count; continue; }
    const data = { gtin: n.gtin, descricao: x.descricao ? String(x.descricao).trim().slice(0, 200) : null, atualizadoPor: quem || null };
    await prisma.produtoGtin.upsert({ where: { codigo_tamanho: { codigo, tamanho } }, create: { codigo, tamanho, ...data }, update: data });
    out.gravados++;
  }
  return out;
}
// carga inicial enviada pelo Gerson em 03/12/2026 (camiseta institucional PéDireito)
const CARGA_PEDIREITO = [["CT.001.0013", "35399212574 35399212581 35399212598 35399212604 35399212611", "BRANCO (LOGO PRETO)"],
  ["CT.001.0014", "35399212628 35399212635 35399212642 35399212659 35399212666", "MARINHO (LOGO BEGE CLARO)"],
  ["CT.001.0015", "35399212673 35399212680 35399212697 35399212703 35399212710", "MUSGO (LOGO OFFWHITE)"],
  ["CT.001.0016", "35399212727 35399212734 35399212741 35399212758 35399212765", "MARROM (LOGO BEGE CLARO)"],
  ["CT.001.0017", "35399212772 35399212789 35399212796 35399212802 35399212819", "GLACIAL (LOGO PRETO)"],
  ["CT.001.0018", "35399212826 35399212833 35399212840 35399212857 35399212864", "PRETO (LOGO BRANCO)"]];
let _carga = false;
export async function cargaInicialGtin() {
  if (_carga) return; _carga = true;
  const ja = await prisma.produtoGtin.count({ where: { codigo: "CT.001.0013" } }).catch(() => 1);
  if (ja) return;
  const TAMS = ["PP", "P", "M", "G", "GG"];
  await salvarGtin(CARGA_PEDIREITO.flatMap(([codigo, gs, cor]) => gs.split(" ").map((g, i) => ({ codigo, tamanho: TAMS[i], gtin: g, descricao: `CAMISETA INSTITUCIONAL PÉDIREITO - ${cor}` }))), "CARGA INICIAL (03/12/2026)");
}
