// v1354 — Consumo de tecido por modelagem: banco do PCP (mapas do Audaces), lido pela API externa do PCP.
//   A demanda de compras continua saindo da FPP; no levantamento o comprador vê FPP × banco do PCP e escolhe.
//   A escolha fica guardada por código de produto (ProdutoConsumo): crítica na FPP quando difere e sugestão em FPP nova.
import { prisma } from "@/lib/prisma";
import { getPcp } from "@/lib/cronograma";

export const MARGEM = 0.05;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
export const normModelagem = (s) => String(s || "").trim().toUpperCase().replace(/\s+/g, " ").replace(/^([A-Z]+)\s*0*(\d+)$/, (_, a, n) => `${a} ${n.padStart(2, "0")}`);
// tamanhos como o PCP lê (GG/G1 → GG, XG/G2 → XG, EXG/G3 → EXG, EXGG/G4, EXGGG/G5; calça pelo número)
export function tamBase(t) {
  const s = String(t || "").trim().toUpperCase().replace(/\s+/g, "");
  if (!s) return "";
  const m = s.match(/^(\d{2})/); if (m) return m[1];
  const partes = s.split("/");
  const MAPA = { G1: "GG", G2: "XG", G3: "EXG", XGG: "EXG", G4: "EXGG", G5: "EXGGG", EG: "XG", EGG: "EXG" };
  for (const p of partes) if (["PP", "P", "M", "G", "GG", "XG", "EXG", "EXGG", "EXGGG"].includes(p)) return p;
  return MAPA[partes[0]] || partes[0];
}
export const papelTecido = (papel) => (papel === "FORRO" ? "forro" : papel === "PRINCIPAL" ? "principal" : null);
export const tipoDoArtigo = (a) => (!a ? null : a.categoria === "MALHA" ? (a.tipoMalha === "TUBULAR" ? "Tubular" : a.tipoMalha === "RAMADA" ? "Aberto" : null) : "Aberto");
export const chaveRef = (r) => `${r.tecido}|${r.tipo}|${Number(r.largura).toFixed(2)}`;

// referências da modelagem (cache 15 min por modelagem)
const cache = new Map();
export async function referencias(modelagem) {
  const m = normModelagem(modelagem);
  if (!m) return [];
  const c = cache.get(m);
  if (c && Date.now() - c.em < 15 * 60 * 1000) return c.l;
  let l = [];
  try {
    const j = await getPcp(`/api/ext/consumo/referencias?modelagem=${encodeURIComponent(m)}`);
    l = Array.isArray(j?.referencias) ? j.referencias : [];
  } catch (e) { if (!/HTTP 404/.test(e.message)) { console.log("consumoPcp:", e.message); if (c) return c.l; throw e; } }
  cache.set(m, { em: Date.now(), l });
  return l;
}

// conta local (mesma regra da rota calcular): m/peça do tamanho (ou média) × qtd, +5%; kg = metros ÷ rendimento (m/kg)
export function calcular(ref, grade, qtdTotal, rendimento) {
  const g = (Array.isArray(grade) ? grade : []).map((x) => ({ tam: x.tam ?? x.tamanho, qtd: Number(x.qtd) || 0 })).filter((x) => x.qtd > 0);
  const soma = g.reduce((s, x) => s + x.qtd, 0);
  const fator = soma > 0 && qtdTotal > 0 ? qtdTotal / soma : 1;   // item com quantidade diferente da grade: proporcional
  const linhas = soma > 0 ? g.map((x) => ({ ...x, qtd: x.qtd * fator })) : [{ tam: null, qtd: Number(qtdTotal) || 0 }];
  let metros = 0, porMedia = 0;
  for (const x of linhas) {
    const tb = tamBase(x.tam), v = tb && ref.porTamanho && Number(ref.porTamanho[tb]) > 0 ? Number(ref.porTamanho[tb]) : null;
    if (v == null) porMedia += x.qtd;
    metros += x.qtd * (v ?? (Number(ref.consumoMedio) || 0));
  }
  const pecas = linhas.reduce((s, x) => s + x.qtd, 0);
  const metrosComMargem = metros * (1 + MARGEM);
  const kg = Number(rendimento) > 0 ? metrosComMargem / Number(rendimento) : null;
  return { pecas: r3(pecas), metros: r3(metros), metrosComMargem: r3(metrosComMargem), kg: kg != null ? r3(kg) : null,
    mPorPeca: pecas ? r4(metrosComMargem / pecas) : 0, porMedia: r3(porMedia) };
}

const rotRef = (r) => `${r.tipo} ${String(Number(r.largura).toFixed(2)).replace(".", ",")}`;
// opções do banco para uma linha de demanda (papel PRINCIPAL/FORRO): quantidade na unidade da demanda (KG ou M)
export async function opcoesDaLinha({ modelagem, papel, unidade, artigo, grade, qtd }) {
  const tecido = papelTecido(papel);
  if (!tecido || !modelagem) return null;
  const refs = (await referencias(modelagem)).filter((r) => String(r.tecido).toLowerCase() === tecido);
  if (!refs.length) return { semHistorico: true, modelagem: normModelagem(modelagem), opcoes: [] };
  const rend = artigo?.rendimento != null ? Number(artigo.rendimento) : null;
  const tipoA = tipoDoArtigo(artigo), larg = artigo?.largura != null ? Number(artigo.largura) : null;
  const opcoes = refs.map((r) => {
    const c = calcular(r, grade, qtd, rend);
    const quantidade = unidade === "KG" ? c.kg : c.metrosComMargem;
    return { chave: chaveRef(r), rotulo: rotRef(r), tecido: r.tecido, tipo: r.tipo, largura: Number(r.largura), consumoMedio: Number(r.consumoMedio), mapas: r.mapas || 0,
      confianca: r.confianca || null, aviso: r.confianca === "baixa" ? "baseado em 1 mapa" : null, ...c, quantidade,
      consumoPorPeca: qtd ? r4((quantidade || 0) / qtd) : 0, semRendimento: unidade === "KG" && !(rend > 0) };
  });
  // pré-seleção: mesmo tipo do artigo e largura mais próxima (tubular é sempre 1,18); senão a de mais mapas
  const mesmo = tipoA ? opcoes.filter((o) => o.tipo === tipoA) : [];
  const base = mesmo.length ? mesmo : opcoes;
  const sugerida = [...base].sort((a, b) => (larg != null && a.tipo !== "Tubular" ? Math.abs(a.largura - larg) - Math.abs(b.largura - larg) : 0) || b.mapas - a.mapas)[0];
  return { modelagem: normModelagem(modelagem), opcoes, sugerida: sugerida?.chave || null, rendimento: rend };
}

// código do produto a partir da chave do item ("CT.001.0013#2" → "CT.001.0013")
export const codigoDaChave = (ch) => String(ch || "").split("#")[0].trim();

// consumo guardado do produto (escolhido no levantamento): para a FPP
export async function consumosParaFpp({ fppId, clienteId, item, artigo }) {
  const ors = [];
  if (fppId) ors.push({ fppId: Number(fppId) });
  if (item && artigo) ors.push({ item: String(item).toUpperCase(), artigoNome: String(artigo).toUpperCase(), ...(clienteId ? { clienteId: Number(clienteId) } : {}) });
  if (!ors.length) return [];
  return prisma.produtoConsumo.findMany({ where: { OR: ors }, orderBy: { updatedAt: "desc" }, take: 20 });
}
