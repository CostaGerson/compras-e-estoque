// v1206 — casar a cor digitada à mão com a cor do catálogo (cartela) do mesmo fornecedor.
//   Pontua pelo nome da cor (sem código), pelo código da cor e pela proximidade do artigo; casar = o artigo
//   manual passa a usar a cor e o código do catálogo (e o Pantone), ligado ao artigo da cartela.
import { prisma } from "@/lib/prisma";
import { corHex, nomeSemCodigo, codigoDaCor } from "@/lib/coresCatalogo";

const sa = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const N = (t) => sa(t).replace(/[-./()*]+/g, " ").replace(/\s+/g, " ").trim();
const tokens = (t) => new Set(N(t).split(" ").filter((w) => w.length > 1 && !/^\d+$/.test(w)));
const jac = (a, b) => { const A = tokens(a), B = tokens(b); if (!A.size || !B.size) return 0; let i = 0; for (const x of A) if (B.has(x)) i++; return i / (A.size + B.size - i); };
const hx = (h) => (h ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) : null);
const dist = (a, b) => { const x = hx(a), y = hx(b); return x && y ? Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0)) : 999; };

export async function sugestoesCor(artigoId) {
  const a = await prisma.artigo.findUnique({ where: { id: Number(artigoId) || 0 }, include: { fornecedor: { select: { nome: true } } } });
  if (!a) return { error: "Artigo não encontrado." };
  if (a.origem === "CARTELA") return { artigo: { id: a.id }, sugestoes: [], motivo: "O artigo já é do catálogo." };
  if (!a.fornecedorId) return { artigo: { id: a.id }, sugestoes: [], motivo: "O artigo não tem fornecedor." };
  const cat = await prisma.artigo.findMany({ where: { ativo: true, origem: "CARTELA", fornecedorId: a.fornecedorId }, select: { id: true, nome: true, artigoInterno: true, cor: true, codigo: true, especificacao: true, categoria: true } });
  if (!cat.length) return { artigo: { id: a.id }, sugestoes: [], motivo: "O fornecedor não tem catálogo cadastrado." };
  const nomeA = nomeSemCodigo(a.cor || ""), codA = N(a.codigo || codigoDaCor(a.cor) || "");
  const hexA = corHex({ artigo: a.nome, cor: a.cor, especificacao: a.especificacao, fornecedor: a.fornecedor?.nome }).h;
  const out = [];
  for (const c of cat) {
    const nomeC = nomeSemCodigo(c.cor || ""), codC = N(c.codigo || codigoDaCor(c.cor) || "");
    let s = 0;
    if (nomeA && nomeC && nomeA === nomeC) s += 60; else s += 45 * jac(nomeA, nomeC);
    if (codA && codC && codA === codC) s += 30;
    const art = Math.max(jac(a.nome, c.nome), jac(a.artigoInterno || "", c.artigoInterno || c.nome));
    s += 25 * art;
    if (a.categoria && c.categoria && a.categoria === c.categoria) s += 5;
    const hexC = corHex({ artigo: c.nome, cor: c.cor, especificacao: c.especificacao, fornecedor: a.fornecedor?.nome }).h;
    const d = dist(hexA, hexC);
    if (d < 40) s += 10; else if (d < 80) s += 4;
    if (s >= 35) out.push({ id: c.id, nome: c.nome, interno: c.artigoInterno, cor: c.cor, codigo: c.codigo, especificacao: c.especificacao, hex: hexC, score: Math.round(s) });
  }
  out.sort((x, y) => y.score - x.score);
  return { artigo: { id: a.id, nome: a.nome, cor: a.cor, codigo: a.codigo, hex: hexA, casamento: a.corCasamento || null }, sugestoes: out.slice(0, 8), forte: out[0] && out[0].score >= 70 ? out[0] : null };
}

export async function casarCor(artigoId, catalogoId, quem) {
  const a = await prisma.artigo.findUnique({ where: { id: Number(artigoId) || 0 } });
  const c = await prisma.artigo.findUnique({ where: { id: Number(catalogoId) || 0 } });
  if (!a || !c || c.origem !== "CARTELA") return { error: "Cor do catálogo não encontrada." };
  if (a.fornecedorId !== c.fornecedorId) return { error: "O catálogo é de outro fornecedor." };
  const r = await prisma.artigo.update({ where: { id: a.id }, data: { cor: c.cor, codigo: c.codigo || a.codigo, especificacao: a.especificacao || c.especificacao || null,
    corCasamento: "CASADO", corCatalogoId: c.id, corCasadaPor: quem || null } });
  return { ok: true, artigo: { id: r.id, cor: r.cor, codigo: r.codigo }, texto: `Cor casada com o catálogo: ${c.cor}${c.codigo ? ` (cód. ${c.codigo})` : ""}.` };
}
export async function recusarCasamento(artigoId) {
  await prisma.artigo.update({ where: { id: Number(artigoId) || 0 }, data: { corCasamento: "RECUSADO" } });
  return { ok: true };
}

// bolinha: sempre uma cor — cartela/Pantone/nome da cor; sem cor reconhecida, tenta o nome do artigo; por fim um cinza neutro
export function hexDoArtigo(a) {
  const forn = a.fornecedor?.nome;
  let r = a.cor ? corHex({ artigo: a.nome, cor: a.cor, especificacao: a.especificacao, fornecedor: forn }) : { h: null };
  if (!r.h) r = corHex({ artigo: a.nome, cor: `${a.nome || ""} ${a.artigoInterno || ""}`, especificacao: null, fornecedor: forn });
  return { hex: r.h || "#B8BCC4", aprox: !r.h || r.o === "nome", mescla: !!r.m };
}
