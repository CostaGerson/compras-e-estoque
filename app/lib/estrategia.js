// v1764 — desdobramento estratégico por segmento (Gestão › Estratégia 2027)
export const ANO_ESTRATEGIA = 2027;
export const SEGMENTOS = [
  ["B2B", "B2B"], ["LICITACAO", "Licitação"], ["VAREJO_FISICO", "Varejo físico"], ["VAREJO_ONLINE", "Varejo online"],
  ["MODA", "Moda"], ["OUTSOURCING", "Outsourcing"], ["TECNOLOGIA", "Tecnologia"], ["EDUCACAO", "Educação"],
];
export const COLUNAS = [
  ["definicao", "Definição"], ["posicionamento", "Posicionamento"], ["objetivo", "Objetivo"], ["modus", "Modus operandi"], ["dono", "Dono"], ["orcamento", "Orçamento"],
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
