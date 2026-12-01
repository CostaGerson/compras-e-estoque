// v1267 — ICMS DIFAL na venda de MG para consumidor final NÃO contribuinte de outra UF (EC 87/2015, LC 190/2022)
//   Tabela e memória de cálculo da contabilidade (Canal Contábil, "PLANILHA DIFAL NÃO CONTRIBUINTE - CALCULO.xlsx", 01/12/2026):
//   · POR FORA:   DIFAL = V × (interna − interestadual)
//   · POR DENTRO: base = (V − V × inter) / (1 − interna) → DIFAL = base × interna − V × inter
//   · BASE DUPLA (AL, RJ, SE — com FCP no divisor): base = V / (1 − interna − FCP) → DIFAL = base × interna − V × inter · FCP = base × FCP
//   Recolhimento: GNRE código 100102 (SP: DARE 10101 · ES: DUA 386-7), guia paga acompanha a mercadoria.
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// UF: [tipo, alíquota interestadual de MG, alíquota interna do destino, FCP, código da guia]
export const TABELA_DIFAL = {
  AC: ["FORA", 7, 19, 0, "100102"], AL: ["DUPLA", 7, 20.5, 1, "100102"], AM: ["FORA", 7, 20, 0, "100102"], AP: ["FORA", 7, 18, 0, "100102"],
  BA: ["DENTRO", 7, 20.5, 0, "100102"], CE: ["FORA", 7, 20, 0, "100102"], DF: ["FORA", 7, 20, 0, "100102"], ES: ["FORA", 7, 17, 0, "386-7"],
  GO: ["DENTRO", 7, 19, 0, "100102"], MA: ["DENTRO", 7, 23, 0, "100102"], MS: ["DENTRO", 7, 17, 0, "100102"], MT: ["FORA", 7, 17, 0, "100102"],
  PA: ["DENTRO", 7, 19, 0, "100102"], PB: ["DENTRO", 7, 20, 0, "100102"], PE: ["DENTRO", 7, 20.5, 0, "100102"], PI: ["DENTRO", 7, 22.5, 0, "100102"],
  PR: ["DENTRO", 12, 19.5, 0, "100102"], RJ: ["DUPLA", 12, 20, 2, "100102"], RN: ["FORA", 7, 20, 0, "100102"], RO: ["FORA", 7, 19.5, 0, "100102"],
  RR: ["FORA", 7, 20, 0, "100102"], RS: ["DENTRO", 12, 17, 0, "100102"], SC: ["DENTRO", 12, 17, 0, "100102"], SE: ["DUPLA", 7, 19, 1, "100102"],
  SP: ["DENTRO", 12, 18, 0, "10101"], TO: ["DENTRO", 7, 20, 0, "100102"],
};
export const GUIA_LINK = { SP: "https://www4.fazenda.sp.gov.br/DareICMS/DareAvulso", ES: "https://internet.sefaz.es.gov.br/agenciavirtual/area_publica/e-dua/icms.php",
  OUTRAS: "https://www.gnre.pe.gov.br:444/gnre/portal/GNRE_Principal.jsp" };

export const parametrosDifal = (uf) => {
  const t = TABELA_DIFAL[String(uf || "").toUpperCase()];
  return t ? { uf: String(uf).toUpperCase(), tipo: t[0], inter: t[1], interna: t[2], fcp: t[3], guia: t[4], link: GUIA_LINK[uf] || GUIA_LINK.OUTRAS } : null;
};

// V = valor do item na nota (produto − desconto + frete rateado)
export function difalItem(V, uf) {
  const p = parametrosDifal(uf);
  if (!p) return null;
  const v = Number(V) || 0, i = p.inter / 100, a = p.interna / 100, f = p.fcp / 100;
  let base, vDifal, vFcp = 0;
  if (p.tipo === "FORA") { base = v; vDifal = v * (a - i); vFcp = v * f; }
  else if (p.tipo === "DUPLA") { base = v / (1 - a - f); vDifal = base * a - v * i; vFcp = base * f; }
  else { base = (v - v * i) / (1 - a); vDifal = base * a - v * i; vFcp = base * f; }
  return { ...p, vBCUFDest: r2(base), vBCFCPUFDest: r2(base), vICMSUFDest: r2(Math.max(0, vDifal)), vFCPUFDest: r2(Math.max(0, vFcp)) };
}

export function textoDifal(uf, vDifal, vFcp) {
  const p = parametrosDifal(uf);
  if (!p) return "";
  const brl = (x) => (Number(x) || 0).toFixed(2).replace(".", ",");
  return `ICMS DIFAL NAO CONTRIBUINTE (EC 87/2015) UF ${p.uf}: R$ ${brl(vDifal)}${vFcp > 0 ? ` - FCP: R$ ${brl(vFcp)}` : ""} - recolhido por ${p.uf === "SP" ? "DARE" : p.uf === "ES" ? "DUA" : "GNRE"} cod. ${p.guia}`;
}
