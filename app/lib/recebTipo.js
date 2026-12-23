// v1213/v1216 — natureza do recebimento: agrupa a planilha. Sem prisma: usado no cliente e no servidor.
const semAc = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
export const NAT_PIX = "PIX/TED RECEBIDO", NAT_COB = "LIQUIDAÇÃO DE COBRANÇA", NAT_ANT = "ANTECIPAÇÃO DE RECEBÍVEIS", NAT_OUT = "OUTROS";
export const NATUREZAS = [NAT_PIX, NAT_COB, NAT_ANT, NAT_OUT];
export const TIPOS_RECEB = NATUREZAS;
export function naturezaDe(l) {
  if (NATUREZAS.includes(l?.titulo)) return l.titulo;
  const t = semAc(l?.titulo), o = semAc(l?.obs), n = semAc(l?.nf);
  if (/DESCONTO\s+DE\s+DUPLICATA|ANTECIPA|FACTORING|FIDC/.test(t) || /^ANTECIPA|DESCONTO DE DUPLICATA|^REF\. NF.*CONTRATO /.test(o) || /ANTECIPA/.test(n)) return NAT_ANT;
  if (/COBRANCA|BOLETO|\bLIQ\b/.test(t)) return NAT_COB;
  if (/PIX|\bTED\b|TRANSFER|\bDOC\b/.test(t)) return NAT_PIX;
  return NAT_OUT;
}
export const tipoRecebimento = naturezaDe;
// bloco da planilha da contabilidade conforme a natureza (fora do "A confirmar")
export const blocoDaNatureza = (nat) => (nat === NAT_COB ? "BOLETO" : "CREDITO");
// linha com dado faltando (pagador, CNPJ ou NF); na antecipação a NF é opcional
// v1219 — NF "NÃO SE APLICA": identificado só com a OBS preenchida (CNPJ e pagador dispensados)
export const NF_NA = "NÃO SE APLICA";
export const nfNaoSeAplica = (l) => String(l?.nf || "").toUpperCase() === NF_NA;
// v1743 — antecipação de NF cancelada: fica fora do total da planilha
export const NF_CANCELADA = "NF CANCELADA: NÃO É RECEITA";
export const ehNfCancelada = (l) => String(l?.obs || "").includes(NF_CANCELADA);
export const incompleta = (l) => (nfNaoSeAplica(l) ? !String(l.obs || "").trim() : !l.nomePagador || !l.cnpj || (!l.nf && naturezaDe(l) !== NAT_ANT));
// pendente: ainda "A confirmar" ou incompleta → fica no topo
export const pendente = (l) => l.bloco === "CONFIRMAR" || incompleta(l);
export function ordenarPorTipo(ls) {
  const ix = (l) => NATUREZAS.indexOf(naturezaDe(l));
  return [...ls].sort((a, b) => ix(a) - ix(b) || String(a.data || "").localeCompare(String(b.data || "")) || (a.ordem || 0) - (b.ordem || 0) || (a.id || 0) - (b.id || 0));
}
