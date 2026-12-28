// v1764 — desdobramento estratégico por segmento (Gestão › Estratégia 2027)
export const ANO_ESTRATEGIA = 2027;
export const SEGMENTOS = [
  ["B2B", "B2B"], ["LICITACAO", "Licitação"], ["VAREJO_FISICO", "Varejo físico"], ["VAREJO_ONLINE", "Varejo online"],
  ["MODA", "Moda"], ["OUTSOURCING", "Outsourcing"], ["TECNOLOGIA", "Tecnologia"], ["EDUCACAO", "Educação"],
];
// v1799 — páginas do desdobramento: página nova = mais um item aqui. Tipo da coluna:
//   texto · num (NUMERICAS) · lista (itens com nome, valor e mensal/único: somam no orçamento) · calc (calculada, não se digita)
export const PAGINAS = [
  { id: "estrategia", nome: "Estratégia", colunas: [
    ["definicao", "Definição", "texto"], ["posicionamento", "Posicionamento", "texto"], ["objetivo", "Objetivo", "texto"], ["modus", "Modus operandi", "texto"], ["dono", "Dono", "texto"],
    ["meta", "Meta (R$ milhões)", "num"], ["margem", "Margem prevista", "num"], ["resultado", "Resultado previsto", "calc"], ["orcamento", "Orçamento", "calc"]] },
  { id: "estrutura", nome: "Estrutura e custos", colunas: [
    ["dono", "Dono", "texto"], ["canais", "Canais de venda", "lista"], ["time", "Time necessário", "lista"], ["infra", "Infra necessária", "lista"], ["assinaturas", "Assinaturas e softwares", "lista"], ["orcamento", "Orçamento", "calc"]] },
];
export const COLUNAS = [...new Map(PAGINAS.flatMap((p) => p.colunas).map((c) => [c[0], c])).values()];
export const LISTAS = COLUNAS.filter((c) => c[2] === "lista").map((c) => c[0]);
export const PERIODO_PADRAO = { infra: "U" };   // M = por mês · U = uma vez no ano
// donos já anotados na folha do Igor (valem até alguém editar o campo)
export const DONO_INICIAL = { B2B: "T", LICITACAO: "I", VAREJO_FISICO: "½ T", VAREJO_ONLINE: "½ T" };

export const campoValido = (seg, col) => SEGMENTOS.some(([k]) => k === seg) && COLUNAS.some(([k, , t]) => k === col && t !== "calc");
export const chaveCampo = (ano, seg, col) => `ESTRATEGIA|${ano}|${seg}|${col}`;

// "1.234,56" · "R$ 50000" · "1500.5" → número; vazio ou inválido → null
export function lerValor(t) {
  let s = String(t ?? "").replace(/[R$\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) / 100 : null;
}

// v1768 — meta em milhões de reais: "2,5" · "R$ 2,50 mi" · "2.500.000" (valor cheio) → 2.5; entre 1.000 e 10.000 é ambíguo → null
export function lerMeta(t) {
  const s = String(t ?? "").trim(), semMi = s.replace(/\s*(mi|milh[aã]o|milh[oõ]es)\.?$/i, "");
  const limpo = semMi.replace(/[R$\s]/g, "");
  if (!limpo) return null;
  const x = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(limpo) ? limpo.replace(/\./g, "") : limpo;
  if (!/^\d+(\.\d+)?$/.test(x)) return null;
  let n = Number(x);
  if (semMi === s && n >= 1000) { if (n < 10000) return null; n /= 1e6; }
  return Math.round(n * 1e6) / 1e6;
}
export const fmtMeta = (n) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 6 })} mi`;
export const fmtValor = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
// colunas numéricas: como ler, como mostrar e o aviso de valor inválido
export const NUMERICAS = {
  meta: { ler: lerMeta, fmt: fmtMeta, dica: "Ex.: 2,5", erro: "Meta: digite em milhões de reais (ex.: 2,5)." },
  margem: { ler: lerPct, fmt: (n) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`, dica: "Ex.: 35%", erro: "Margem: digite um percentual de 0 a 100 (ex.: 35)." },
};
export function lerPct(t) {
  const s = String(t ?? "").replace(/[%\s]/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(s) && Number(s) <= 100 ? Math.round(Number(s) * 100) / 100 : null;
}

/* ---------- listas de custos ---------- */
// texto gravado → [{ n: nome, v: valor como digitado, p: "M" | "U" }]
export function lerLista(t) {
  let l; try { l = JSON.parse(t || "[]"); } catch { return []; }
  return (Array.isArray(l) ? l : []).slice(0, 60).map((x) => ({ n: String(x?.n ?? "").slice(0, 200), v: String(x?.v ?? "").slice(0, 30), p: x?.p === "U" ? "U" : "M" }));
}
export const valorRuim = (v) => !!String(v).trim() && lerValor(v) === null;
export const listaOk = (t) => !lerLista(t).some((x) => valorRuim(x.v));
export const somaLista = (t) => { const l = lerLista(t), s = (p) => l.filter((x) => x.p === p).reduce((a, x) => a + (lerValor(x.v) || 0), 0); return { mes: s("M"), unico: s("U"), ano: Math.round((s("M") * 12 + s("U")) * 100) / 100 }; };
// orçamento do ano = custos mensais × 12 + custos de uma vez só; resultado = meta × margem − orçamento
export const orcamentoDe = (vals, seg) => Math.round(LISTAS.reduce((a, c) => a + somaLista(vals[`${seg}|${c}`]).ano, 0) * 100) / 100;
export function resultadoDe(vals, seg) {
  const meta = lerMeta(vals[`${seg}|meta`]), mg = lerPct(vals[`${seg}|margem`]);
  return meta === null || mg === null ? null : Math.round((meta * 1e6 * mg / 100 - orcamentoDe(vals, seg)) * 100) / 100;
}
