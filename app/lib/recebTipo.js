// v1213 — tipo do recebimento (PIX, TED, desconto de duplicatas…): agrupa a planilha de recebimentos. Sem prisma: usado no cliente e no servidor.
const semAc = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
export const TIPOS_RECEB = ["PIX", "TED / TRANSFERÊNCIA", "DESCONTO DE DUPLICATAS", "ANTECIPAÇÃO / FACTORING", "BOLETO", "DEPÓSITO", "OUTROS"];
export function tipoRecebimento(l) {
  const t = semAc(l?.titulo);
  if (/DESCONTO\s+DE\s+DUPLICATA/.test(t)) return "DESCONTO DE DUPLICATAS";
  if (/ANTECIPA|FACTORING|FIDC/.test(t)) return "ANTECIPAÇÃO / FACTORING";
  if (t.includes("PIX")) return "PIX";
  if (/\bTED\b|TRANSFER|\bDOC\b/.test(t)) return "TED / TRANSFERÊNCIA";
  if (t.includes("COBRANCA") || t.includes("BOLETO")) return "BOLETO";
  if (t.includes("DEPOSITO")) return "DEPÓSITO";
  return "OUTROS";
}
// ordena por tipo, depois data e ordem
export function ordenarPorTipo(ls) {
  const ix = (l) => TIPOS_RECEB.indexOf(tipoRecebimento(l));
  return [...ls].sort((a, b) => ix(a) - ix(b) || String(a.data || "").localeCompare(String(b.data || "")) || (a.ordem || 0) - (b.ordem || 0) || (a.id || 0) - (b.id || 0));
}
// [{ tipo, linhas }] na ordem dos tipos
export function gruposPorTipo(ls) {
  const m = new Map();
  for (const l of ordenarPorTipo(ls)) { const t = tipoRecebimento(l); if (!m.has(t)) m.set(t, []); m.get(t).push(l); }
  return [...m].map(([tipo, linhas]) => ({ tipo, linhas }));
}
