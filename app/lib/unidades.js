// v1650 — unidades de compra (avulsas e demais telas de compra): contáveis, embalagens, medida e peso
export const UNIDADES_COMPRA = [
  ["UN", "un · unidade"], ["PC", "pç · peça"], ["PAR", "par"], ["JG", "jogo"], ["KIT", "kit"],
  ["DZ", "dúzia (12)"], ["CENTO", "cento (100)"], ["GROSA", "grosa (144)"], ["MILHEIRO", "milheiro (1000)"],
  ["CX", "caixa"], ["PCT", "pacote"], ["FD", "fardo"], ["CARTELA", "cartela"], ["FOLHA", "folha"],
  ["ROLO", "rolo"], ["BOBINA", "bobina"], ["CONE", "cone"], ["TUBO", "tubo"], ["CARRETEL", "carretel"], ["NOVELO", "novelo"],
  ["M", "m · metro"], ["CM", "cm · centímetro"], ["M2", "m² · metro quadrado"],
  ["KG", "kg · quilo"], ["G", "g · grama"], ["L", "L · litro"], ["ML", "mL · mililitro"],
];
export const UNIDADES_COMPRA_COD = UNIDADES_COMPRA.map(([u]) => u);
// unidades contadas (sem casas decimais)
export const CONTAVEIS = new Set(["UN", "PC", "PAR", "JG", "KIT", "DZ", "CENTO", "GROSA", "MILHEIRO", "CX", "PCT", "FD", "CARTELA", "FOLHA", "ROLO", "BOBINA", "CONE", "TUBO", "CARRETEL", "NOVELO"]);
