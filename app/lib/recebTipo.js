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
// v1214 — linha com dado faltando (NF, pagador ou CNPJ); no desconto de duplicatas a NF é só referência
export const incompleta = (l) => !l.nomePagador || !l.cnpj || (!l.nf && tipoRecebimento(l) !== "DESCONTO DE DUPLICATAS");
// [{ tipo, linhas }]: primeiro as incompletas, depois por tipo; dentro de cada grupo pelo comparador (data ou título)
export function gruposPorTipo(ls, cmp) {
  const m = new Map();
  const inc = ls.filter(incompleta);
  if (inc.length) m.set("DADOS INCOMPLETOS", inc);
  for (const l of ordenarPorTipo(ls.filter((x) => !incompleta(x)))) { const t = tipoRecebimento(l); if (!m.has(t)) m.set(t, []); m.get(t).push(l); }
  return [...m].map(([tipo, linhas]) => ({ tipo, incompletas: tipo === "DADOS INCOMPLETOS", linhas: cmp ? [...linhas].sort(cmp) : linhas }));
}
