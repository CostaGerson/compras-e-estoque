// v1764 — desdobramento estratégico por segmento (Gestão › Estratégia 2027)
export const ANO_ESTRATEGIA = 2027;
export const SEGMENTOS = [
  ["B2B", "B2B"], ["LICITACAO", "Licitação"], ["VAREJO_FISICO", "Varejo físico"], ["VAREJO_ONLINE", "Varejo online"],
  ["MODA", "Moda"], ["OUTSOURCING", "Outsourcing"], ["TECNOLOGIA", "Tecnologia"], ["EDUCACAO", "Educação"],
];
export const COLUNAS = [
  ["definicao", "Definição"], ["posicionamento", "Posicionamento"], ["objetivo", "Objetivo"], ["modus", "Modus operandi"], ["dono", "Dono"], ["meta", "Meta (R$ milhões)"], ["orcamento", "Orçamento"],
];
// donos já anotados na folha do Igor (valem até alguém editar o campo)
export const DONO_INICIAL = { B2B: "T", LICITACAO: "I", VAREJO_FISICO: "½ T", VAREJO_ONLINE: "½ T" };

export const campoValido = (seg, col) => SEGMENTOS.some(([k]) => k === seg) && COLUNAS.some(([k]) => k === col);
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
  orcamento: { ler: lerValor, fmt: fmtValor, dica: "R$", erro: "Orçamento: digite só o valor em R$." },
};
