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

// ---------- v1615 — sugestão de consumo para FPP sem consumo certo ----------
// Modelagens dos itens de pedido com o mesmo tipo de peça (palavras do ITEM da FPP; "manga longa" = "ML") → referências do banco do PCP
// (tecido principal) → área de malha por peça (largura × m/peça; tubular conta a largura em dobro) → mediana → metros na largura do
// artigo da FPP → variação por tamanho (dos mapas com grade; senão 6,5% por tamanho) → média ponderada pela grade + 5% de margem.
const PARADAS_SUG = new Set(["DE", "DA", "DO", "COM", "E", "EM", "SEM", "PARA", "A", "O", "MASCULINA", "FEMININA", "MASCULINO", "FEMININO", "UNISSEX"]);
const SINONIMOS = [[/\bMANGA LONGA\b/g, " ML "], [/\bM\/L\b/g, " ML "], [/\bMANGA CURTA\b/g, " MC "], [/\bM\/C\b/g, " MC "], [/\bCAMISA POLO\b/g, " POLO "], [/\bGOLA REDONDA\b/g, " "]];
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const normDesc = (s) => { let x = ` ${semAcento(s).replace(/[^A-Z0-9\/ ]/g, " ")} `; for (const [re, v] of SINONIMOS) x = x.replace(re, v); return x.replace(/\s+/g, " "); };
const TAMS = ["PP", "P", "M", "G", "GG", "XG", "EXG", "EXGG", "EXGGG"];
const mediana = (l) => { const s = [...l].sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };

export async function sugerirConsumo({ item, tipo = "MALHA", largura, rendimento, gramatura, tipoMalha, grade }) {
  const palavras = normDesc(item).trim().split(" ").filter((w) => w.length > 1 && !PARADAS_SUG.has(w));
  if (!palavras.length) return { error: "Preencha o item (peça) da FPP." };
  const peds = await prisma.pedidoVenda.findMany({ select: { numero: true, cliente: true, itens: true }, orderBy: { emissao: "desc" }, take: 4000 });
  const linhas = [];
  for (const p of peds) for (const it of Array.isArray(p.itens) ? p.itens : []) {
    const d = normDesc(it?.descricao);
    const par = Array.isArray(it.parametros) ? it.parametros : [];
    const tec = semAcento(par.filter((x) => /TECIDO|MALHA|ARTIGO/i.test(String(x?.t || ""))).map((x) => x.v).join(" "));
    const ehMalha = /MALHA|\bPV\b|PIQUET|DRY|HELANCA|MOLETOM|RIBANA|SUPLEX|POLIAMIDA/.test(`${tec} ${d}`);
    if ((tipo === "MALHA") !== ehMalha) continue;
    const m = normModelagem(par.find((x) => /^MODELAGEM$/i.test(String(x?.t || "").trim()))?.v);
    if (m) linhas.push({ d, m, ex: `${p.numero} · ${it.descricao}` });
  }
  // todas as palavras do item; sem mapa, tira a última palavra (ex.: "DRY", a cor) até sobrar só a peça
  let mods = [], base = [], usadas = palavras;
  for (let k = palavras.length; k >= 1 && !base.length; k--) {
    usadas = palavras.slice(0, k);
    const mod = {};
    for (const l of linhas) if (usadas.every((w) => l.d.includes(` ${w} `))) { const o = (mod[l.m] ||= { modelagem: l.m, itens: 0, exemplos: [] }); o.itens++; if (o.exemplos.length < 2) o.exemplos.push(l.ex); }
    mods = Object.values(mod).sort((a, b) => b.itens - a.itens).slice(0, 12);
    for (const o of mods) {
      const refs = await referencias(o.modelagem).catch(() => []);
      for (const r of refs) {
        if (String(r.tecido).toLowerCase() !== "principal" || !(Number(r.consumoMedio) > 0) || !(Number(r.largura) > 0)) continue;
        const larg = Number(r.largura) * (r.tipo === "Tubular" ? 2 : 1);
        base.push({ modelagem: o.modelagem, exemplo: o.exemplos[0] || "", tipo: r.tipo, largura: Number(r.largura), consumoMedio: Number(r.consumoMedio), mapas: r.mapas || 0,
          area: r4(larg * Number(r.consumoMedio)), porTamanho: r.porTamanho || null });
      }
    }
  }
  if (!base.length) return { palavras, base: [], error: `Nenhuma modelagem de "${palavras[0]}"${tipo === "MALHA" ? " em malha" : " em tecido plano"} com mapa de tecido principal no banco do PCP.` };
  const area = mediana(base.map((b) => b.area));
  let L = Number(largura) > 0 ? Number(largura) : null; if (L && L > 10) L = L / 100;
  const tub = String(tipoMalha || "").toUpperCase() === "TUBULAR";
  const largEf = L ? L * (tub ? 2 : 1) : null;
  // variação entre tamanhos: média dos passos relativos dos mapas com grade; padrão 6,5%
  const passos = [];
  for (const b of base) if (b.porTamanho) { const v = TAMS.map((t) => Number(b.porTamanho[t]) || null); for (let i = 1; i < v.length; i++) if (v[i] && v[i - 1]) passos.push(v[i] / v[i - 1] - 1); }
  const passo = passos.length >= 2 ? Math.min(0.12, Math.max(0.03, mediana(passos))) : 0.065;
  const g = (Array.isArray(grade) && grade.length ? grade : [{ tam: "M", qtd: 1 }, { tam: "G", qtd: 2 }, { tam: "GG", qtd: 1 }]).filter((x) => TAMS.includes(x.tam) && Number(x.qtd) > 0);
  const iG = TAMS.indexOf("G");
  const mG = largEf ? area / largEf : null;   // consumo médio do banco ≈ tamanho G
  const rendM = Number(rendimento) > 0 ? Number(rendimento) : (L && Number(gramatura) > 0 ? 1000 / (L * Number(gramatura)) : null);   // m/kg
  const tamanhos = g.map((x) => { const f = Math.pow(1 + passo, TAMS.indexOf(x.tam) - iG); const m = mG != null ? mG * f * (1 + MARGEM) : null;
    return { tam: x.tam, qtd: Number(x.qtd), metros: m != null ? r4(m) : null, kg: m != null && rendM ? r4(m / rendM) : null, pcKg: m != null && rendM ? Math.round((rendM / m) * 100) / 100 : null }; });
  const pesos = tamanhos.reduce((s, x) => s + x.qtd, 0) || 1;
  const metros = mG != null ? r4(tamanhos.reduce((s, x) => s + x.qtd * x.metros, 0) / pesos) : null;
  const kg = metros != null && rendM ? r4(metros / rendM) : null;
  const pcKg = metros != null && rendM ? Math.round((rendM / metros) * 100) / 100 : null;
  // v1616 — margem de erro: o consumo sugerido é o de um encaixe só de GG (a média da grade fica como referência)
  const fGG = Math.pow(1 + passo, TAMS.indexOf("GG") - iG);
  const mGG = mG != null ? r4(mG * fGG * (1 + MARGEM)) : null;
  const gg = { metros: mGG, kg: mGG != null && rendM ? r4(mGG / rendM) : null, pcKg: mGG != null && rendM ? Math.round((rendM / mGG) * 100) / 100 : null };
  return { gg, palavras: usadas, palavrasItem: palavras, modelagens: mods.length, base, area: r4(area), largura: L, tubular: tub, larguraEfetiva: largEf, passo: r4(passo), passoDoBanco: passos.length >= 2, margem: MARGEM,
    rendimentoM: rendM != null ? r3(rendM) : null, rendimentoCalculado: !(Number(rendimento) > 0) && rendM != null, tamanhos, metros, kg, pcKg,
    valor: tipo === "MALHA" ? gg.pcKg : gg.metros, unidade: tipo === "MALHA" ? "pç/kg" : "m/peça",
    aviso: !largEf ? "Sem a largura do artigo no + da matéria-prima: preencha para calcular." : tipo === "MALHA" && !rendM ? "Sem o rendimento (m/kg) ou a gramatura do artigo: não dá para passar de metros para kg." : null };
}
