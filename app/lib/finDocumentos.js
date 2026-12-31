// "Importar documento" das contas a pagar: lê o PDF, entende o que é, acha a conta certa,
// atualiza o valor e anexa o arquivo.
//  · FOLHA      — Folha de Pagamento (Alterdata): total líquido + líquido por funcionário
//  · LIQUIDOS   — Resumo de Líquidos (Alterdata): líquido por funcionário + total
//    Folha e resumo da mesma empresa/mês viram UM lançamento: o SALÁRIO do 5º dia útil do mês seguinte
//    (MERIDIAN → recorrência SALÁRIO da Matriz; NORT → NORT — FOLHA 5º DIA ÚTIL). O que vale é o líquido.
//    Sócios (IGOR, PEDRO, MAYCON) não estão na folha: o pró-labore é fixo e fica nas contas próprias.
//  · RECIBO     — Recibo de pagamento (ex.: estagiário): valor, referência, nome e data
// Para incluir outro tipo: um detector novo em DETECTORES.
import { prisma } from "@/lib/prisma";
import { linhasPdf } from "@/lib/finParse";
import { normRegra } from "@/lib/fin";
import { dataUTC, mesDe, r2, vencNoMes } from "@/lib/finTitulos";
import { conferirFolhaMatriz, deptoDaFuncao } from "@/lib/finFolhaMatriz";
import { CONTA_DEPTO } from "@/lib/finMatrizRec";
import { lerCabecalho, recargasDaConta, temOutraRecarga, temEstaRecarga, ehComplementar, tituloRecarga, valorPix, casarPix } from "@/lib/finRecargas";
import { ehFatura as ehFaturaRh, ehBoleto as ehBoletoRh, lerFatura as lerFaturaRh, lerBoletoRh, conferirConsultoria, rateioConsultoria, juntarCritica } from "@/lib/consultoriaRh";

const MESES = ["JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
const num = (s) => { const x = Number(String(s || "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(x) ? x : 0; };
const iso = (d) => d.toISOString().slice(0, 10);
const dBR = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
const somaMes = (c, n) => { const [a, m] = c.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return iso(d).slice(0, 7); };
const nomeMes = (c) => { const [a, m] = c.split("-").map(Number); return `${MESES[m - 1].toLowerCase()}/${a}`; };
const empresaDe = (txt) => (/\bNORT\b/.test(normRegra(txt)) ? "NORT" : "MERIDIAN");
// v1079 — folha / resumo de ADIANTAMENTO (Alterdata): o título do relatório fala em adiantamento (nas primeiras linhas;
//   a rubrica "606 Adiantamento" que aparece como desconto na folha do 5º dia útil não conta)
const ehAdiantamento = (L) => L.slice(0, 14).some((l) => /ADIANTAMENTO/.test(normRegra(l)) && !/^\d{3}\s/.test(l.trim()));
// v1139 — fopag do 13º (mesmo formato Alterdata): 1ª parcela (vence 30/11) ou 2ª (vence 15/12)
const RE13 = /13\s*[º°ªO]?\.?\s*SAL|D[EÉ]C(IMO|\.)\s*TERCEIRO|13\s*[º°ªO]\.?\s*\(|PARCELA\s+(DO\s+)?13|\b13\s*[º°ª]\s*(PARC|INTEGRAL|$)/i;   // v1633 — "13o. Salário", "2ª Parcela 13º"
const eh13 = (L) => L.slice(0, 16).some((l) => RE13.test(l.toUpperCase()) && !/^\d{3}\s/.test(l.trim()));
function parcela13(L, r) {
  if (!eh13(L)) return null;
  const cab = L.slice(0, 16).join(" ").toUpperCase();
  if (/2\s*[ªA°º]\.?\s*PARC|SEGUNDA\s+PARC|PARCELA\s*(FINAL|2)|INTEGRAL/.test(cab)) return 2;   // v1638 — "2a. Parc."
  if (/1\s*[ªA°º]\.?\s*PARC|PRIMEIRA\s+PARC|PARCELA\s*1|ADIANTAMENTO/.test(cab)) return 1;
  return r?.comp && r.comp.slice(5, 7) === "12" ? 2 : 1;
}
const ref = (txt) => {   // "01/09/2026 a 30/09/2026" → { de, ate, comp }
  const m = txt.match(/(\d{2})\/(\d{2})\/(\d{4})\s*a\s*(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? { de: `${m[3]}-${m[2]}-${m[1]}`, ate: `${m[6]}-${m[5]}-${m[4]}`, comp: `${m[6]}-${m[5]}` } : null;
};

export async function textoDoc(buf, senha) {
  const pags = await linhasPdf(buf, senha);
  return pags.flat().map((l) => l.its.map((i) => i.s).join(" ").replace(/\s+/g, " ").trim()).filter(Boolean);
}

// ---------------- detectores ----------------
const DETECTORES = [
  {
    tipo: "LIQUIDOS",
    casa: (L) => L.some((l) => /RESUMO DE L[IÍ]QUIDOS/i.test(l)),
    ler(L) {
      const t = L.join("\n");
      const r = ref(t);
      const funcionarios = [];
      for (const l of L) { const m = l.match(/^(\d{6})\s+(.+?)\s+(\d{1,3}(?:\.\d{3})*,\d{2})$/); if (m) funcionarios.push({ codigo: m[1], nome: m[2].toUpperCase(), liquido: num(m[3]) }); }
      const tot = t.match(/Total por Empresa\s*=>\s*([\d.]+,\d{2})/i);
      const decimo = parcela13(L, r);
      return { empresa: empresaDe(L.slice(0, 3).join(" ")), ref: r, total: tot ? num(tot[1]) : r2(funcionarios.reduce((s, f) => s + f.liquido, 0)), funcionarios, adiantamento: !decimo && ehAdiantamento(L), decimo };
    },
  },
  {
    tipo: "FOLHA",
    casa: (L) => L.some((l) => /^FOLHA DE (PAGAMENTO|ADIANTAMENTO|13|D[EÉ]CIMO)/i.test(l)) && L.some((l) => /Total L[ií]quido/i.test(l)),
    ler(L) {
      const t = L.join("\n");
      const emp = (L.find((l) => /^Empresa\s*:/i.test(l)) || "").replace(/^Empresa\s*:\s*/i, "");
      const funcionarios = [];
      let atual = null;
      for (const l of L) {
        const h = l.match(/^(\d{6})\s+(.+?)\s+([\d.]+,\d{2})\s+Fun[cç][aã]o\s*:?\s*(.*?)(?:\s+Livro.*)?$/i);
        if (h) { atual = { codigo: h[1], nome: h[2].toUpperCase(), salario: num(h[3]), funcao: h[4].toUpperCase().trim(), adiantamento: false, liquido: null }; funcionarios.push(atual); continue; }
        if (atual && /^606\s+Adiantamento/i.test(l)) atual.adiantamento = true;
        const tot = l.match(/^([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+\*+\s+([\d.]+,\d{2})$/);
        if (tot && atual && atual.liquido == null) atual.liquido = num(tot[3]);
      }
      const liq = t.match(/Total L[ií]quido\s*\**\s*([\d.]+,\d{2})/i);
      const bruto = t.match(/Total Geral da Folha\s*\**\s*([\d.]+,\d{2})/i);
      const qtd = t.match(/Total Funcion[aá]rios\s+(\d+)/i);
      return {
        empresa: empresaDe(emp), ref: ref(t), total: liq ? num(liq[1]) : 0, bruto: bruto ? num(bruto[1]) : null,
        qtdFuncionarios: qtd ? Number(qtd[1]) : funcionarios.length,
        funcionarios: funcionarios.filter((f) => f.liquido > 0), adiantamento: !parcela13(L, ref(t)) && ehAdiantamento(L), decimo: parcela13(L, ref(t)),
        semLiquido: funcionarios.filter((f) => !(f.liquido > 0)).map((f) => f.nome),
      };
    },
  },
  {
    tipo: "RECIBO",
    casa: (L) => L.some((l) => /^RECIBO DE PAGAMENTO/i.test(l)),
    ler(L) {
      const t = L.join("\n");
      const v = t.match(/Valor:\s*R\$\s*([\d.]+,\d{2})/i) || t.match(/TOTAL\s+([\d.]+,\d{2})/i);
      const rm = normRegra(t).match(/REFERENCIA\s+([A-Z]+)\s+(\d{4})/);
      const comp = rm && MESES.indexOf(rm[1]) >= 0 ? `${rm[2]}-${String(MESES.indexOf(rm[1]) + 1).padStart(2, "0")}` : null;
      const dm = normRegra(t).match(/(\d{1,2}) DE ([A-Z]+) DE (\d{4})/);
      const data = dm && MESES.indexOf(dm[2]) >= 0 ? `${dm[3]}-${String(MESES.indexOf(dm[2]) + 1).padStart(2, "0")}-${dm[1].padStart(2, "0")}` : null;
      const i = L.findIndex((l) => /^_{10,}$/.test(l));
      const nome = i >= 0 ? (L[i + 1] || "").toUpperCase() : "";
      const pagador = t.match(/Recebi de\s+(.+?),/i)?.[1] || "";
      const itens = [];
      for (const l of L) {
        const m = l.match(/^(.+?)\s+([\d.]+,\d{2})$/);
        if (m && /^(SALARIO|PASSAGEM|BOLSA|AUXILIO|VALE)/.test(normRegra(m[1])) && !itens.some((x) => x.desc === m[1])) itens.push({ desc: m[1], valor: num(m[2]) });
      }
      return { empresa: empresaDe(pagador), comp, data, valor: v ? num(v[1]) : 0, nome, itens };
    },
  },
];

// ---- guias: DARF (INSS/DCTFWeb) e GFD (FGTS Digital) ----
const dataBR = (s) => { const m = String(s || "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const CNPJS = { "48011287": "MERIDIAN", "55116246": "NORT" };
const empresaCnpj = (txt) => { const m = String(txt || "").replace(/\D/g, " ").match(/\b(48011287|55116246)/); return m ? CNPJS[m[1]] : empresaDe(txt); };
DETECTORES.push(
  {
    tipo: "DARF",
    casa: (L) => L.some((l) => /Documento de Arrecada[cç][aã]o/i.test(l)) && L.some((l) => /de Receitas Federais/i.test(l)),
    ler(L) {
      const t = L.join("\n");
      const cnpjL = L.find((l) => /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\s+/.test(l)) || "";
      const pa = t.match(/([A-Za-zçÇ]+)\/(\d{4})\s+(\d{2}\/\d{2}\/\d{4})\s+([\d.]+-\d)/);
      const mesPA = pa ? MESES.indexOf(normRegra(pa[1])) : -1;
      const valor = t.match(/Valor Total do Documento\s*\n?\s*([\d.]+,\d{2})/i) || t.match(/Valor:\s*([\d.]+,\d{2})/i);
      const itens = [];
      for (let i = 0; i < L.length; i++) {
        const h = L[i].match(/^(\d{4})\s+(.+)$/);
        const v = (L[i + 1] || "").match(/^([\d.]+,\d{2})(?:\s+([\d.]+,\d{2}))?$/);
        if (h && v) itens.push({ codigo: h[1], desc: h[2].trim(), sub: (L[i + 2] || "").trim(), valor: num(v[2] || v[1]) });
      }
      const prev = itens.some((x) => ["1082", "1138", "1099", "1646", "1170", "1200"].includes(x.codigo));
      return {
        empresa: empresaCnpj(cnpjL || t), cnpj: cnpjL.split(" ")[0] || null,
        comp: mesPA >= 0 ? `${pa[2]}-${String(mesPA + 1).padStart(2, "0")}` : null,
        vencimento: pa ? dataBR(pa[3]) : dataBR(t.match(/Pagar at[eé]:?\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1]),
        numero: pa?.[4] || null, valor: valor ? num(valor[1]) : r2(itens.reduce((a, x) => a + x.valor, 0)), itens,
        guia: prev ? "INSS" : "DARF",
      };
    },
  },
  {
    tipo: "GFD",
    casa: (L) => L.some((l) => /GFD\s*-\s*Guia do FGTS Digital/i.test(l)),
    ler(L) {
      const t = L.join("\n");
      const tag = t.match(/\b\d{8}\s+(\d{2})\/(\d{4})\s+([A-ZÁÉÍÓÚÇ]+)/);
      const linha = t.match(/(\d{2})\/(\d{4})\s+(\d+)\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})/);
      // v1815 — guia com vários meses: vale a linha "Total FGTS"; sem a tag, multa ou FGTS rescisório dizem que é de rescisão
      const tf = t.match(/Total FGTS:\s*([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})/i);
      const partes = tf ? { mensal: num(tf[1]), rescisorio: num(tf[2]), indenizacao: num(tf[3]), encargos: num(tf[4]) }
        : linha ? { mensal: num(linha[4]), rescisorio: num(linha[5]), indenizacao: num(linha[6]), encargos: num(linha[7]) } : null;
      const resc = !tag && !!partes && partes.rescisorio + partes.indenizacao > 0;
      const tot = t.match(/Total da Guia:\s*([\d.]+,\d{2})/i);
      const empL = L.find((l) => /^\d{2}\.\d{3}\.\d{3}\s+\S/.test(l)) || "";
      return {
        empresa: empresaCnpj(empL || t), comp: tag ? `${tag[2]}-${tag[1]}` : resc && linha ? `${linha[2]}-${linha[1]}` : null,
        vencimento: dataBR(L.find((l) => /^\d{2}\/\d{2}\/\d{4}$/.test(l))),
        natureza: tag ? normRegra(tag[3]) : resc ? "RESCISORIA" : "MENSAL", valor: tot ? num(tot[1]) : 0,
        trabalhadores: linha ? Number(linha[3]) : null,
        partes, individual: !tag && !!linha && Number(linha[3]) === 1,   // guia de um funcionário só (regularização ou rescisão)
        // uma linha por mês: { mes: "2026-11" | "13/2026", mensal, rescisorio, indenizacao, encargos }
        linhas: [...t.matchAll(/^(13º|\d{2})\/(\d{4})\s+\d+\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})/gm)]
          .map((m) => ({ mes: m[1] === "13º" ? `13/${m[2]}` : `${m[2]}-${m[1]}`, mensal: num(m[3]), rescisorio: num(m[4]), indenizacao: num(m[5]), encargos: num(m[6]) })),
        pix: (t.match(/^000201\S.*$/m) || [])[0]?.trim() || null,
        guia: "FGTS",
      };
    },
  },
);

// ---- v1733 — consultoria de RH (Freccia): fatura por colaborador e boleto ----
DETECTORES.unshift({ tipo: "FATURARH", casa: ehFaturaRh, ler: lerFaturaRh }, { tipo: "BOLETORH", casa: ehBoletoRh, ler: lerBoletoRh });

// ---- iFood: relatório de recarga (+ boleto, se vier junto) ----
DETECTORES.push(
  {
    tipo: "IFOOD",
    casa: (L) => L.some((l) => /^Relat[oó]rio de recarga/i.test(l)) && L.some((l) => /iFood Benef[ií]cios/i.test(l)),
    ler(L) {
      const t = L.join("\n");
      const tot = t.match(/Valor total da recarga[^\n]*\n\s*R\$\s*([\d.,]+)/i);
      const cab = lerCabecalho(t);   // v1806 — o número pode ter letras (#964d)
      const colaboradores = [];
      const ROW = /^(.+?)\s+(\d{3}\.\d{3}\.\d{3}-\d{2})((?:\s+R\$[\d.,]+){9})$/;
      for (let i = 0; i < L.length; i++) {
        const m = L[i].match(ROW);
        if (!m) continue;
        const v = m[3].trim().split(/\s+/).map((x) => num(x.replace("R$", "")));
        let nome = m[1];
        for (let j = i + 1; j < L.length && /^[A-ZÀ-Ú][A-ZÀ-Ú ]*$/.test(L[j]) && !ROW.test(L[j]) && L[j].length < 40 && !/IFOOD|AVENIDA|CNPJ/.test(L[j]); j++) nome += ` ${L[j]}`;
        colaboradores.push({ nome: nome.toUpperCase(), cpf: m[2], alimentacao: v[0], comer: v[1], mobilidade: v[2], outros: v[3] + v[4] + v[5] + v[6] + v[7], livre: v[8],
          total: r2(v.reduce((a, x) => a + x, 0)) });
      }
      return {
        empresa: empresaCnpj(cab.cnpj || t), recarga: cab.recarga, data: cab.data ? dataBR(cab.data) : null,
        valor: tot ? num(tot[1].replace(/\.(?=\d{3},)/g, "")) : r2(colaboradores.reduce((a, c) => a + c.total, 0)), colaboradores,
      };
    },
  },
  {
    // v1178 — boleto Colab+ (programa de benefícios do iFood, cobrado por vida): vence dia 25
    tipo: "COLAB",
    casa: (L) => L.some((l) => /COLAB\+/i.test(l)) && L.some((l) => /IFOOD/i.test(l)) && L.some((l) => /vencimento/i.test(l)),
    ler(L) {
      const t = L.join("\n");
      const venc = t.match(/vencimento[^\d]{0,60}(\d{2}\/\d{2}\/\d{4})/i) || t.match(/(\d{2}\/\d{2}\/\d{4})/);
      const valor = t.match(/valor (?:do documento|cobrado)[^\d]{0,80}([\d.]+,\d{2})/i);
      const linha = t.match(/\d{5}\.\d{5}\s+\d{5}\.\d{6}\s+\d{5}\.\d{6}\s+\d\s+\d{14}/);
      const vidas = t.match(/QUANTIDADE DE VIDAS\s*(\d+)/i), porVida = t.match(/VALOR POR VIDAS?\s*([\d.]*\d,\d{2})/i);
      // valor: os 10 últimos dígitos da linha digitável (em centavos); senão o "Valor do Documento"
      const vLinha = linha ? Number(linha[0].replace(/\D/g, "").slice(-10)) / 100 : 0;
      const vDoc = (t.match(/R\$\s*([\d.]+,\d{2})/) || [])[1];
      return { vencimento: venc ? dataBR(venc[1]) : null, valor: vLinha || (vDoc ? num(vDoc) : valor ? num(valor[1]) : 0), linha: linha?.[0] || null, empresa: empresaCnpj(t),
        vidas: vidas ? Number(vidas[1]) : null, porVida: porVida ? num(porVida[1]) : null };
    },
  },
  {
    tipo: "BOLETO",
    casa: (L) => L.some((l) => /linha digit[aá]vel|benefici[aá]rio/i.test(l)) && L.some((l) => /vencimento/i.test(l)),
    ler(L) {
      const t = L.join("\n");
      const venc = t.match(/vencimento[^\d]{0,40}(\d{2}\/\d{2}\/\d{4})/i);
      const valor = t.match(/valor (?:do documento|cobrado|a pagar|total)[^\d]{0,40}([\d.]+,\d{2})/i);
      const linha = t.match(/\d{5}\.\d{5}\s+\d{5}\.\d{6}\s+\d{5}\.\d{6}\s+\d\s+\d{14}/);
      const benef = (L.find((l) => /benefici[aá]rio/i.test(l)) || "") + " " + (L[L.findIndex((l) => /benefici[aá]rio/i.test(l)) + 1] || "");
      return { vencimento: venc ? dataBR(venc[1]) : null, valor: valor ? num(valor[1]) : 0, linha: linha?.[0] || null,
        beneficiario: benef.toUpperCase(), ifood: /IFOOD/.test(normRegra(t)), empresa: empresaCnpj(t) };
    },
  },
);

// ---- v879 — Borderô de cheques (factoring / ESC, ex.: Azul Capital): cada cheque vira uma conta a pagar
//      valor = valor do cheque · vencimento = vencimento do cheque · parceiro = quem comprou o cheque ----
DETECTORES.push({
  tipo: "BORDERO",
  // v1708 — também o layout novo da Azul Capital: "Borderô de Cheques" + "Operação nº 1346 · 16/12/2026"
  casa: (L) => L.some((l) => /^Border[ôo]\s+(de\s+)?Cheques/i.test(l)) && L.some((l) => /N[ºo°]\s*Opera[çc][ãa]o|Opera[çc][ãa]o\s+n[ºo°]\s*\d+/i.test(l)),
  ler(L) {
    const t = L.join("\n");
    if (/Opera[çc][ãa]o\s+n[ºo°]\s*\d+/i.test(t) && !/N[ºo°]\s*Opera[çc][ãa]o:/i.test(t)) return lerBorderoNovo(L);
    const op = (t.match(/N[ºo°]\s*Opera[çc][ãa]o:\s*(\d+)/i) || [])[1] || null;
    const iC = L.findIndex((l) => /^CNPJ:/i.test(l));
    const credor = String(iC > 0 ? L[iC - 1] : "").replace(/\s+FACTOR\s*$/i, "").trim().toUpperCase();
    const cnpj = ((t.match(/CNPJ:\s*([\d./-]{14,18})/i) || [])[1] || "").replace(/\D/g, "");
    const dataOp = (t.match(/Data Opera[çc][ãa]o:\s*(\d{2}\/\d{2}\/\d{4})/i) || [])[1] || null;
    const fator = (t.match(/Fator:\s*([\d,]+)\s*%/i) || [])[1] || null;
    const V = "([\\d.]+,\\d{2})";
    const re = new RegExp(`(\\d{11,14})\\s+(\\d{1,4})\\s+(\\d{1,4})\\s+(\\d{3,12})\\s+(\\d{2}\\/\\d{2}\\/\\d{4})\\s+(\\d{2}\\/\\d{2}\\/\\d{4})\\s+(\\d+)\\s+${V}\\s+${V}(?:\\s+${V}){4}\\s+${V}`, "g");
    const cheques = [];
    let m;
    while ((m = re.exec(t))) cheques.push({ emitente: m[1], banco: m[3], cheque: m[4], vencimento: dataBR(m[5]), valor: num(m[8]), factoring: num(m[9]), liquido: num(m[11]) });
    const res = t.match(/Valor Liquido\s*\n?\s*([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})\s+([\d.]+,\d{2})/i);
    return { operacao: op, credor, cnpj, dataOperacao: dataOp ? dataBR(dataOp) : null, fator, cheques,
      valorOperacao: res ? num(res[1]) : null, tarifas: res ? num(res[3]) : null, liquido: res ? num(res[4]) : null, empresa: "MERIDIAN" };
  },
});

// v1708 — borderô no layout novo (Azul Capital, dez/2026): cheques com CNPJ formatado e nome do emitente;
//   valor do cheque, deságio, consulta e líquido; resumo com tarifas e líquido a creditar
function lerBorderoNovo(L) {
  const t = L.join("\n");
  const [, op, dataOp] = t.match(/Opera[çc][ãa]o\s+n[ºo°]\s*(\d+)\s*[·\-–]?\s*(\d{2}\/\d{2}\/\d{4})?/i) || [];
  const iC = L.findIndex((l) => /^CNPJ:/i.test(l));
  const credor = String(iC > 0 ? L[iC - 1] : "").replace(/\s+FACTOR\s*$/i, "").trim().toUpperCase();
  const cnpj = ((t.match(/CNPJ:\s*([\d./-]{14,18})/i) || [])[1] || "").replace(/\D/g, "");
  const fator = (t.match(/(\d+,\d+)\s*%/) || [])[1] || null;
  const V = "([\\d.]+,\\d{2})";
  const re = new RegExp(`^([\\d./-]{11,18})\\s+(.+?)\\s+(\\d{1,4})\\s+(\\d{1,4})\\s+(\\d{3,12})\\s+(\\d{2}\\/\\d{2}\\/\\d{4})\\s+(\\d{2}\\/\\d{2}\\/\\d{4})\\s+(\\d+)\\s+${V}\\s+${V}\\s+${V}\\s+${V}$`);
  const cheques = [];
  for (const l of L) { const m = l.match(re); if (m) cheques.push({ emitente: m[1].replace(/\D/g, ""), emitenteNome: m[2], banco: m[4], cheque: m[5], vencimento: dataBR(m[6]), valor: num(m[9]), desagio: num(m[10]), consulta: num(m[11]), factoring: Math.round((num(m[10]) + num(m[11])) * 100) / 100, liquido: num(m[12]) }); }
  const vOp = (t.match(/Valor da opera[çc][ãa]o[ \t]+R\$\s*([\d.]+,\d{2})/i) || [])[1];
  const tar = (t.match(/\(.\)\s*Tarifas[ \t]+R\$\s*([\d.]+,\d{2})/i) || [])[1];
  const liq = (t.match(/L[ií]quido a creditar[ \t]+R\$\s*([\d.]+,\d{2})/i) || [])[1];
  return { operacao: op || null, credor, cnpj, dataOperacao: dataOp ? dataBR(dataOp) : null, fator, cheques,
    valorOperacao: vOp ? num(vOp) : null, tarifas: tar ? num(tar) : null, liquido: liq ? num(liq) : null, empresa: "MERIDIAN" };
}

export async function lerDocumento(nome, buf, senha) {
  const L = await textoDoc(buf, senha);
  const d = DETECTORES.find((x) => x.casa(L));
  if (!d) return { arquivo: nome, tipo: "DESCONHECIDO", texto: L.slice(0, 120), erro: "Não reconheci este documento (folha, resumo de líquidos, recibo, guia de INSS ou FGTS, borderô de cheques)." };
  const r = { ...d.ler(L), arquivo: nome, tipo: d.tipo };
  // v1633 — folha/líquidos do 13º sem o título no PDF: o nome do arquivo diz (ex.: "Liquido 13 2a parcela.pdf", "decimo terceiro")
  if ((d.tipo === "LIQUIDOS" || d.tipo === "FOLHA") && !r.decimo && /(^|[^\d])13([^\d]|$)|d[eé]cimo/i.test(String(nome || ""))) {
    const n = String(nome).toLowerCase();
    r.decimo = /1\s*[ªaº°o]?\s*parc|primeira|adiant/.test(n) ? 1 : /2\s*[ªaº°o]?\s*parc|segunda|final|integral/.test(n) ? 2 : (r.ref?.comp || "").slice(5, 7) === "11" ? 1 : 2;
    r.adiantamento = false;
  }
  return r;
}

// ---------------- conta de destino ----------------
async function contasDoMes(comp) {
  return prisma.finTitulo.findMany({
    where: { tipo: "PAGAR", competencia: comp, status: { not: "CANCELADO" } },
    orderBy: { vencimento: "asc" },
    select: { id: true, titulo: true, parceiro: true, valor: true, vencimento: true, status: true, recorrenciaId: true, rateio: true,
      previsao: true, observacao: true, chavePix: true, anexos: { select: { nome: true } } },   // v1806 — recargas do iFood já lançadas na conta
  });
}
const saida = (t) => t && ({ id: t.id, titulo: t.titulo, parceiro: t.parceiro, valor: Number(t.valor), vencimento: iso(t.vencimento), status: t.status });

// Junta os documentos em lançamentos e acha a conta de cada um
export async function analisarDocumentos(docs) {
  const itens = [];
  // folha + resumo de líquidos da mesma empresa e mês → um lançamento
  const folhas = new Map();
  for (const d of docs.filter((x) => x.tipo === "FOLHA" || x.tipo === "LIQUIDOS")) {
    const k = `${d.empresa}|${d.decimo ? `${(d.ref?.comp || String(new Date().getFullYear())).slice(0, 4)}-13` : d.ref?.comp || "?"}${d.decimo ? `|13P${d.decimo}` : d.adiantamento ? "|ADIANT" : ""}`;
    if (!folhas.has(k)) folhas.set(k, []);
    folhas.get(k).push(d);
  }
  const recs = await prisma.finRecorrencia.findMany({ where: { chaveOrigem: { in: ["MATRIZ|pessoal|SALARIO", "NORT|FOLHA5", "MATRIZ|pessoal|ADIANTAMENTO", "NORT|ADIANTAMENTO",
    "MATRIZ|pessoal|DECIMO13|1", "MATRIZ|pessoal|DECIMO13|2", "NORT|DECIMO13|1", "NORT|DECIMO13|2"] } }, select: { id: true, chaveOrigem: true } });
  const recDe = Object.fromEntries(recs.map((r) => [r.chaveOrigem, r.id]));
  for (const [k, ds] of folhas) {
    const [empresa, compRef, kindA] = k.split("|");
    const adiant = kindA === "ADIANT";   // v1079 — adiantamento: pago no dia 20 do próprio mês
    const dec = /^13P[12]$/.test(kindA || "") ? Number(kindA.slice(3)) : null;   // v1139 — 13º: 1ª parcela 30/11 · 2ª 15/12
    const ano13 = dec ? compRef.slice(0, 4) : null;
    const folha = ds.find((x) => x.tipo === "FOLHA"), liq = ds.find((x) => x.tipo === "LIQUIDOS");
    const valor = r2((folha || liq).total);
    const comp = dec ? `${ano13}-${dec === 1 ? "11" : "12"}` : compRef !== "?" ? (adiant ? compRef : somaMes(compRef, 1)) : null;   // folha de setembro → paga no 5º dia útil de outubro; adiantamento no dia 20 do mês
    const avisos = [];
    if (folha && liq) {
      if (Math.abs(folha.total - liq.total) > 0.01) avisos.push(`Folha (${folha.total.toFixed(2)}) e resumo de líquidos (${liq.total.toFixed(2)}) não batem.`);
      const porCod = Object.fromEntries(liq.funcionarios.map((f) => [f.codigo, f]));
      for (const f of folha.funcionarios) {
        const o = porCod[f.codigo];
        if (!o) avisos.push(`${f.nome} está na folha e não no resumo de líquidos.`);
        else if (Math.abs(o.liquido - f.liquido) > 0.01) avisos.push(`${f.nome}: folha ${f.liquido.toFixed(2)} × resumo ${o.liquido.toFixed(2)}.`);
      }
    }
    const somaFunc = r2((liq || folha).funcionarios.reduce((s, f) => s + f.liquido, 0));
    if (Math.abs(somaFunc - valor) > 0.01) avisos.push(`A soma dos líquidos (${somaFunc.toFixed(2)}) difere do total (${valor.toFixed(2)}).`);
    const opcoes = comp ? await contasDoMes(comp) : [];
    // todos da folha (com líquido) precisam estar na Matriz de custos — só a da Meridian
    const base = (folha || liq).funcionarios.map((f) => ({ ...f, ...(folha?.funcionarios.find((x) => x.codigo === f.codigo) || {}) }));
    const matriz = await conferirFolhaMatriz(base, empresa);
    // rateio do salário pelo setor de cada funcionário (Matriz; quem não está nela, pela função) — peso = líquido
    const contas = await prisma.finConta.findMany({ select: { id: true, codigo: true } });
    const idConta = Object.fromEntries(contas.map((c) => [c.codigo, c.id]));
    let rateio;
    const cNort = adiant ? "2155000" : "2154000";
    if (empresa === "NORT") rateio = idConta[cNort] ? [{ contaId: idConta[cNort], pct: 100 }] : null;
    else {
      const setor = {};
      for (const o of matriz?.ok || []) setor[o.folha] = o.depto;
      for (const f of matriz?.faltam || []) setor[f.nome] = f.depto;
      const porConta = {};
      for (const f of base) {
        const cod = CONTA_DEPTO[setor[f.nome] || deptoDaFuncao(f.funcao || "")] || "2128200";
        porConta[cod] = (porConta[cod] || 0) + f.liquido;
      }
      const tot = Object.values(porConta).reduce((a, v) => a + v, 0);
      const linhas = Object.entries(porConta).filter(([c]) => idConta[c]).sort((a, b) => b[1] - a[1])
        .map(([c, v]) => ({ contaId: idConta[c], codigo: c, pct: r2((v / tot) * 100) }));
      if (linhas.length) { const dif = r2(100 - linhas.reduce((a, l) => a + l.pct, 0)); linhas[0].pct = r2(linhas[0].pct + dif); }
      rateio = linhas.length ? linhas.map(({ contaId, pct }) => ({ contaId, pct })) : null;
    }
    const chave = adiant ? (empresa === "NORT" ? "NORT|ADIANTAMENTO" : "MATRIZ|pessoal|ADIANTAMENTO") : empresa === "NORT" ? "NORT|FOLHA5" : "MATRIZ|pessoal|SALARIO";
    const ehT13 = (t) => /13\s*[º°O]?\s*SAL|D[EÉ]CIMO/.test(normRegra(t.titulo).replace(/º/g, "O")) || /13[º°]/.test(t.titulo);
    // v1603 — 13º: primeiro a conta da recorrência do 13º da Matriz (DECIMO13|parcela); senão uma conta de 13º da mesma parcela,
    //   nunca a de sócios / pró-labore (a fopag da 2ª parcela caiu na "13° SOCIOS" e o calendário ficou pendente)
    const recDec = dec ? recDe[empresa === "NORT" ? `NORT|DECIMO13|${dec}` : `MATRIZ|pessoal|DECIMO13|${dec}`] : null;
    const mesmaEmp = (t) => (empresa === "NORT") === /NORT/.test(normRegra(`${t.titulo} ${t.parceiro}`));
    const naoSocio = (t) => !/S[OÓ]CIO|PR[OÓ]\s*-?\s*LABORE/.test(normRegra(`${t.titulo} ${t.parceiro}`));
    const daParcela = (t) => { const m = normRegra(t.titulo).match(/\b([12])\s*[ªA°º]?\s*PARC/); return !m || Number(m[1]) === dec; };
    let alvo = dec ? (recDec && opcoes.find((t) => t.recorrenciaId === recDec && t.status === "ABERTO"))
        || opcoes.find((t) => ehT13(t) && mesmaEmp(t) && naoSocio(t) && daParcela(t) && t.status === "ABERTO") || null
      : opcoes.find((t) => recDe[chave] && t.recorrenciaId === recDe[chave]);
    if (!alvo && adiant && !dec) alvo = opcoes.find((t) => /ADIANT/.test(normRegra(t.titulo)) && (empresa === "NORT") === /NORT/.test(normRegra(`${t.titulo} ${t.parceiro}`)) && t.status === "ABERTO");
    if (!alvo && !adiant && !dec) alvo = opcoes.find((t) => /^SAL[AÁ]RIO/.test(t.titulo) && (empresa === "NORT") === /NORT/.test(`${t.titulo} ${t.parceiro}`))
      || (empresa === "NORT" ? opcoes.find((t) => /NORT/.test(t.titulo) && /FOLHA|SAL[AÁ]RIO/.test(t.titulo) && !/ADIANT/.test(t.titulo)) : null);
    // v1079 — um lançamento por pessoa (como os freelancers): líquido da fopag + chave PIX do cadastro do RH
    const { pessoasDaFolha } = await import("@/lib/finFolhaMatriz");
    const pessoas = await pessoasDaFolha(base, empresa, empresa === "NORT" ? { NORT: cNort } : CONTA_DEPTO);
    const semPix = pessoas.filter((x) => !x.pix).map((x) => x.nome);
    if (semPix.length) avisos.push(`Sem chave PIX no cadastro do RH (o lançamento da pessoa sai sem PIX): ${semPix.join(", ")}.`);
    itens.push({
      chave: `FOLHA|${k}`, tipo: "FOLHA", adiantamento: adiant, decimo: dec, empresa, comp, refTexto: dec ? `13º ${dec}ª PARCELA ${ano13}` : compRef !== "?" ? nomeMes(compRef) : "?",
      descricao: `${dec ? `13º salário ${ano13} · ${dec}ª parcela` : `${adiant ? "Adiantamento" : "Folha"} de ${compRef !== "?" ? nomeMes(compRef) : "?"}`} — ${empresa} · líquido de ${(liq || folha).funcionarios.length} funcionário(s) · um lançamento por pessoa com o PIX`,
      pessoas: pessoas.map((x) => ({ nome: x.nome, liquido: x.liquido, depto: x.depto, pix: x.pix || null })),
      valor, arquivos: ds.map((x) => x.arquivo), docs: ds.map((x) => x.tipo),
      funcionarios: (liq || folha).funcionarios, bruto: folha?.bruto ?? null, avisos,
      nota: "Sócios (IGOR, PEDRO, MAYCON) não entram na folha — o pró-labore fixo de R$ 6.000 fica nas contas próprias.",
      matriz, ref: compRef, rateio,
      alvo: saida(alvo), opcoes: opcoes.map(saida),
      // v698 — sem conta da folha no mês (ex.: NORT sem funcionário na Matriz): já vem pronta para criar
      novo: alvo ? null : {
        titulo: dec ? `${empresa === "NORT" ? "NORT - " : ""}13º SALÁRIO ${ano13} - ${dec}ª PARCELA` : adiant ? (empresa === "NORT" ? "NORT - FOLHA ADIANTAMENTO" : "ADIANTAMENTO SALARIAL") : empresa === "NORT" ? "NORT - FOLHA 5º DIA ÚTIL" : "SALÁRIO", parceiro: empresa === "NORT" ? "FOLHA DE PAGAMENTO NORT" : "FOLHA DE PAGAMENTO",
        vencimento: dec ? `${ano13}-${dec === 1 ? "11-30" : "12-15"}` : comp ? (adiant ? `${comp}-20` : (() => { try { return vencNoMes(comp, 5, true, true).toISOString().slice(0, 10); } catch { return ""; } })()) : "",
        contaId: rateio?.[0]?.contaId || null,
      },
    });
  }
  // recibos
  for (const d of docs.filter((x) => x.tipo === "RECIBO")) {
    // v1393 — o recibo é pago no 5º dia útil junto com os salários: vai para a conta do mês do pagamento (pela data do recibo),
    //   não para o mês de referência (a passagem é paga antecipada, referente ao mês seguinte)
    const compPg = (() => { if (!d.data) return null; const m = mesDe(d.data); try { return d.data <= vencNoMes(m, 5, true, true).toISOString().slice(0, 10) ? m : somaMesDoc(m, 1); } catch { return m; } })();
    const comp = compPg || d.comp || null;
    const opcoes = comp ? await contasDoMes(comp) : [];
    const pal = normRegra(d.nome).split(" ").filter((w) => w.length >= 3);
    const palavra = (t, w) => new RegExp(`(^| )${w}( |$)`).test(normRegra(`${t.titulo} ${t.parceiro}`));
    const recsEst = await prisma.finRecorrencia.findMany({ where: { chaveOrigem: { startsWith: "MATRIZ|pessoal|ESTAGIO|" } }, select: { id: true } });
    const idsEst = new Set(recsEst.map((x) => x.id));
    const alvo = opcoes.find((t) => idsEst.has(t.recorrenciaId) && pal.length && palavra(t, pal[0]))
      || opcoes.find((t) => pal.length && palavra(t, pal[0]) && (pal[1] ? palavra(t, pal[1]) || /ESTAGI|RECIBO/.test(normRegra(t.titulo)) : true))
      || opcoes.find((t) => idsEst.has(t.recorrenciaId));
    // sugestão de conta-caixa para criar: última conta usada pelo mesmo nome
    const ant = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", parceiro: d.nome }, orderBy: { createdAt: "desc" }, select: { rateio: true } });
    itens.push({
      chave: `RECIBO|${d.nome}|${comp}`, tipo: "RECIBO", empresa: d.empresa, comp, refTexto: comp ? nomeMes(comp) : "?",
      descricao: `Recibo de ${d.nome || "?"} — ${comp ? nomeMes(comp) : "?"}`,
      valor: r2(d.valor), arquivos: [d.arquivo],
      itens: d.itens, data: d.data, nome: d.nome, avisos: d.valor > 0 ? [] : ["Não achei o valor do recibo."],
      alvo: saida(alvo), opcoes: opcoes.map(saida),
      novo: { titulo: `${/ESTAGI/.test(normRegra(d.nome)) ? "" : "ESTAGIÁRIO — "}${d.nome}`.slice(0, 120), parceiro: d.nome, vencimento: d.data || (comp ? `${comp}-05` : null),
        contaId: Array.isArray(ant?.rateio) && ant.rateio.length ? ant.rateio[0].contaId : null },
    });
  }
  // iFood: relatório de recarga → conta do iFood do mês (Meridian: IFOOD da Matriz; NORT: NORT - VT / VA / BENEFÍCIOS)
  const boletos = docs.filter((x) => x.tipo === "BOLETO");
  const boletoUsado = new Set();
  const pixes = docs.filter((x) => x.tipo === "PIX"), pixUsado = new Set();   // v1178
  const recargas = docs.filter((x) => x.tipo === "IFOOD").sort((a, b) => b.valor - a.valor), alvoUsado = new Set();
  const comBoleto = new Map();
  for (const d of recargas) {   // o de mesmo valor primeiro; "do iFood" só quando não há outra recarga para confundir
    const b = boletos.find((x) => !boletoUsado.has(x.arquivo) && Math.abs(x.valor - d.valor) <= 0.01) || (recargas.length === 1 ? boletos.find((x) => x.ifood) : null);
    if (b) { comBoleto.set(d.arquivo, b); boletoUsado.add(b.arquivo); }
  }
  const casados = casarPix(recargas.filter((d) => !comBoleto.has(d.arquivo)), pixes);
  for (const d of recargas) {
    const nort = d.empresa === "NORT";
    const comp = d.data ? mesDe(d.data) : new Date().toISOString().slice(0, 7);
    const opcoes = [...(await contasDoMes(comp)), ...(await contasDoMes(somaMes(comp, 1)))];
    const rec = await prisma.finRecorrencia.findUnique({ where: { chaveOrigem: nort ? "NORT|BENEFICIOS" : "MATRIZ|pessoal|IFOOD" }, select: { id: true } });
    // v1806 — a conta do iFood do mês só recebe UMA recarga; a complementar (férias, 13º…) vira conta separada, com o próprio PIX
    const ehIfood = (t) => (rec && t.recorrenciaId === rec.id) || (/IFOOD|BENEF/.test(normRegra(t.titulo)) && !/COLL?AB(?!ORA)/.test(normRegra(t.titulo)) && nort === /NORT/.test(normRegra(t.titulo)));
    const doIfood = opcoes.filter(ehIfood).sort((x, y) => (rec && y.recorrenciaId === rec.id ? 1 : 0) - (rec && x.recorrenciaId === rec.id ? 1 : 0));
    const livre = (t) => t.status === "ABERTO" && !alvoUsado.has(t.id) && !temOutraRecarga(t, d.recarga);
    const doMes = (c) => doIfood.find((t) => mesDe(t.vencimento) === c && livre(t));
    const mesma = opcoes.find((t) => temEstaRecarga(t, d.recarga) && !temOutraRecarga(t, d.recarga));   // relatório corrigido da mesma recarga
    const ocupada = doIfood.find((t) => mesDe(t.vencimento) === comp && (alvoUsado.has(t.id) || temOutraRecarga(t, d.recarga)));
    let alvo = mesma ? (mesma.status === "ABERTO" ? mesma : null) : doMes(comp) || (ocupada ? null : doMes(somaMes(comp, 1))) || null;
    const avisos = [];
    if (mesma) avisos.push(mesma.status === "ABERTO" ? `A recarga #${d.recarga} já está na conta #${mesma.id}: o valor dela será atualizado.` : `A recarga #${d.recarga} já foi lançada e baixada na conta #${mesma.id}. Só lance de novo se for outra cobrança.`);
    else if (!alvo && ocupada) avisos.push(`A conta "${ocupada.titulo}" do mês já tem outra recarga: esta entra em conta separada, com o próprio PIX ou boleto.`);
    else if (alvo && ehComplementar(alvo, d.valor)) {
      avisos.push(`Recarga de ${d.valor.toFixed(2)}, bem abaixo da previsão do mês (${Number(alvo.valor).toFixed(2)}): tratada como complementar, em conta separada. A conta do mês continua esperando a recarga principal. Se esta for a principal, escolha a conta do mês abaixo.`);
      alvo = null;
    }
    if (alvo) alvoUsado.add(alvo.id);
    const bol = comBoleto.get(d.arquivo) || null;
    // v1178 — PIX copia e cola em TXT no mesmo envio
    const pixD = bol ? null : casados.porRecarga.get(d.arquivo) || null;
    if (pixD) pixUsado.add(pixD.arquivo);
    if (!bol && casados.duvida.has(d.arquivo)) avisos.push("Há mais de um PIX ou recarga neste envio e não dá para saber qual é de qual: cole aqui o PIX desta recarga (ou envie uma recarga por vez).");
    if (pixD && valorPix(pixD.pix) && Math.abs(valorPix(pixD.pix) - d.valor) > 0.01) avisos.push(`PIX de ${valorPix(pixD.pix).toFixed(2)} diferente do relatório (${d.valor.toFixed(2)}).`);
    // comprovação que veio junto (memória de cálculo, crédito de férias…): vai anexada nesta recarga, sem mexer no valor
    const apoio = recargas.length === 1 ? docs.filter((x) => x.tipo === "DESCONHECIDO" && !x.pix && !x.boleto && /IFOOD/.test(normRegra(x.arquivo)) && nort === /\bNORT\b/.test(normRegra(x.arquivo))) : [];
    for (const x of apoio) x.tipo = "APOIO";
    if (apoio.length) avisos.push(`Vai anexado junto, sem mudar o valor: ${apoio.map((x) => x.arquivo).join(", ")}.`);
    const soma = r2(d.colaboradores.reduce((a, c) => a + c.total, 0));
    if (d.colaboradores.length && Math.abs(soma - d.valor) > 0.01) avisos.push(`A soma dos colaboradores (${soma.toFixed(2)}) difere do total (${d.valor.toFixed(2)}).`);
    if (bol && bol.valor && Math.abs(bol.valor - d.valor) > 0.01) avisos.push(`Boleto de ${bol.valor.toFixed(2)} diferente do relatório (${d.valor.toFixed(2)}).`);
    // rateio pelo setor de cada colaborador: mobilidade → VT, o resto → benefícios (adm ou produção)
    const contasI = await prisma.finConta.findMany({ select: { id: true, codigo: true } });
    const idI = Object.fromEntries(contasI.map((c) => [c.codigo, c.id]));
    let rateio = null, matriz = null;
    if (nort) rateio = idI["2156000"] ? [{ contaId: idI["2156000"], pct: 100 }] : null;
    else if (d.valor > 0) {
      matriz = await conferirFolhaMatriz(d.colaboradores.map((c) => ({ nome: c.nome, codigo: c.cpf })), "MERIDIAN");
      const setor = {};
      for (const o of matriz.ok) setor[o.folha] = o.depto;
      for (const f of matriz.faltam) setor[f.nome] = f.depto;
      const m = {};
      for (const c of d.colaboradores) {
        const adm = ["ADM", "DIR"].includes(setor[c.nome] || "ADM");
        const vt = adm ? "2128300" : "2113400", ben = adm ? "2128100" : "2113700";
        m[vt] = (m[vt] || 0) + c.mobilidade;
        m[ben] = (m[ben] || 0) + c.total - c.mobilidade;
      }
      const tot = Object.values(m).reduce((a, v) => a + v, 0) || 1;
      const l = Object.entries(m).filter(([c, v]) => idI[c] && v > 0).map(([c, v]) => ({ contaId: idI[c], pct: r2((v / tot) * 100) })).sort((a, b) => b.pct - a.pct);
      if (l.length) { const dif = r2(100 - l.reduce((a, x) => a + x.pct, 0)); l[0].pct = r2(l[0].pct + dif); }
      rateio = l.length ? l : null;
      if (matriz.faltam.length) avisos.push(`Não estão na Matriz: ${matriz.faltam.map((f) => f.nome).join(", ")} (rateio pelo setor sugerido).`);
    }
    itens.push({
      chave: `IFOOD|${d.recarga || d.arquivo}`, tipo: "IFOOD", empresa: d.empresa, comp, refTexto: nomeMes(comp),
      descricao: `iFood — recarga #${d.recarga || "?"} de ${d.data ? dBR(d.data) : "?"} — ${d.empresa} · ${d.colaboradores.length} colaborador(es)`,
      valor: r2(d.valor), arquivos: [d.arquivo, ...(bol ? [bol.arquivo] : []), ...(pixD ? [pixD.arquivo] : []), ...apoio.map((x) => x.arquivo)], avisos, rateio, recarga: d.recarga, pix: pixD?.pix || null,
      vencimento: bol?.vencimento || null, boleto: bol ? { arquivo: bol.arquivo, linha: bol.linha, vencimento: bol.vencimento, valor: bol.valor } : null,
      colaboradores: d.colaboradores.map((c) => ({ codigo: c.cpf, nome: c.nome, liquido: c.total })),
      alvo: saida(alvo), opcoes: opcoes.filter((t) => t.id === alvo?.id || (!alvoUsado.has(t.id) && !temOutraRecarga(t, d.recarga))).map(saida),
      novo: mesma && !alvo ? null : { titulo: tituloRecarga({ nort, recarga: d.recarga, nomes: d.colaboradores.map((c) => c.nome) }), parceiro: "IFOOD BENEFÍCIOS", vencimento: bol?.vencimento || null, contaId: rateio?.[0]?.contaId || null },
    });
  }
  // v1178 — PIX copia e cola solto (TXT sem relatório no envio): vai para a conta do iFood do mês, copiável no contas a pagar
  for (const p of pixes.filter((x) => !pixUsado.has(x.arquivo))) docs.push({ arquivo: p.arquivo, tipo: "DESCONHECIDO", texto: ["IFOOD", p.empresa === "NORT" ? "NORT" : ""], pix: p.pix });
  // v1178 — boleto Colab+ (iFood benefícios): conta do mês (COLAB) ou conta nova com o boleto em anexo
  const contasC = await prisma.finConta.findMany({ select: { id: true, codigo: true } });
  const idC = Object.fromEntries(contasC.map((c) => [c.codigo, c.id]));
  for (const d of docs.filter((x) => x.tipo === "COLAB")) {
    const nort = d.empresa === "NORT";
    const comp = d.vencimento ? mesDe(d.vencimento) : new Date().toISOString().slice(0, 7);
    const opcoes = await contasDoMes(comp);
    const alvo = opcoes.find((t) => /COLL?AB(?!ORA)/.test(normRegra(t.titulo)) && nort === /NORT/.test(normRegra(t.titulo)) && t.status === "ABERTO") || null;
    const conta = nort ? idC["2156000"] : idC["2128100"];
    const ant = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", titulo: { contains: "COLAB" } }, orderBy: { createdAt: "desc" }, select: { rateio: true } });
    const rateio = Array.isArray(ant?.rateio) && ant.rateio.length ? ant.rateio : conta ? [{ contaId: conta, pct: 100 }] : null;
    itens.push({
      chave: `COLAB|${d.empresa}|${comp}|${d.arquivo}`, tipo: "COLAB", empresa: d.empresa, comp, refTexto: nomeMes(comp),
      descricao: `Colab+ (iFood benefícios) — ${d.empresa} · ${nomeMes(comp)}${d.vidas ? ` · ${d.vidas} vida(s)${d.porVida ? ` × R$ ${d.porVida.toFixed(2).replace(".", ",")}` : ""}` : ""}`,
      valor: r2(d.valor), arquivos: [d.arquivo], avisos: d.vencimento ? [] : ["Não li o vencimento do boleto."], rateio, vencimento: d.vencimento,
      boleto: { arquivo: d.arquivo, linha: d.linha, vencimento: d.vencimento, valor: d.valor },
      alvo: saida(alvo), opcoes: opcoes.map(saida),
      novo: { titulo: nort ? "NORT - COLAB+ — MENSALIDADE" : "COLAB+ — MENSALIDADE", parceiro: "IFOOD BENEFÍCIOS", vencimento: d.vencimento, contaId: rateio?.[0]?.contaId || null },
    });
  }
  // v1733 — consultoria de RH: fatura + boleto (juntos ou um de cada vez) → conta recorrente do mês do vencimento
  {
    const porMes = {};
    for (const d of docs.filter((x) => x.tipo === "FATURARH" || x.tipo === "BOLETORH")) {
      const c = d.vencimento ? mesDe(d.vencimento) : new Date().toISOString().slice(0, 7);
      const g = (porMes[c] = porMes[c] || []);
      // dois do mesmo tipo no mesmo mês: um lançamento para cada (não mistura)
      const livre = g.find((x) => !x[d.tipo]);
      if (livre) livre[d.tipo] = d; else g.push({ [d.tipo]: d });
    }
    if (Object.keys(porMes).length) {
      const { garantirConsultoriaRh, recConsultoria } = await import("@/lib/consultoriaRhDb");
      await garantirConsultoriaRh().catch(() => null);
      const { dados, rec } = await recConsultoria();
      const { lerPessoal } = await import("@/lib/rh");
      const { pessoas } = await lerPessoal();
      for (const [comp, grupos] of Object.entries(porMes)) for (const [gi, g] of grupos.entries()) {
        const fat = g.FATURARH || null, bol = g.BOLETORH || null;
        const opcoes = await contasDoMes(comp);
        const cand = opcoes.filter((t) => (rec && t.recorrenciaId === rec.id) || /FRECCIA/.test(normRegra(`${t.titulo} ${t.parceiro}`)));
        const alvo = cand.find((t) => rec && t.recorrenciaId === rec.id) || cand.find((t) => t.status === "ABERTO") || cand[0] || null;
        const { erros, avisos, resumo, porSetor } = conferirConsultoria({ fat, bol, dados, pessoas });
        // o outro documento já enviado antes para a mesma conta
        if (alvo && !(fat && bol)) {
          const outro = await prisma.rhEnvio.findFirst({ where: { tituloId: alvo.id, categoria: fat ? "CONSRH_BOLETO" : "CONSRH_FATURA" }, orderBy: { createdAt: "desc" }, select: { valor: true } });
          const v = r2((fat || bol).valor);
          if (outro?.valor != null && Math.abs(Number(outro.valor) - v) > 0.009) erros.push(`${fat ? "Fatura" : "Boleto"} de R$ ${v.toFixed(2).replace(".", ",")} diferente ${fat ? "do boleto" : "da fatura"} já enviado(a), de R$ ${Number(outro.valor).toFixed(2).replace(".", ",")}.`);
          if (!outro) avisos.push(fat ? "Falta o boleto: envie junto ou depois, no mesmo card." : "Falta a fatura: sem ela não dá para conferir os colaboradores cobrados.");
        }
        if (alvo?.status === "PAGO") avisos.push("A conta deste mês já está baixada: os documentos só serão anexados.");
        const contasR = await prisma.finConta.findMany({ select: { id: true, codigo: true } });
        const idR = Object.fromEntries(contasR.map((c) => [c.codigo, c.id]));
        const rateio = fat ? rateioConsultoria(porSetor, idR) : null;
        itens.push({
          chave: `CONSRH|${comp}|${gi}`, tipo: "CONSRH", empresa: "MERIDIAN", comp, refTexto: fat?.ref ? nomeMes(fat.ref) : nomeMes(comp),
          descricao: `Consultoria RH${fat ? ` · fatura ${fat.numero || ""} (${fat.colaboradores.length} pessoas)` : ""}${bol ? " · boleto" : ""} · vence ${dBR((bol || fat).vencimento)}`,
          valor: r2(bol?.valor || fat?.valor), vencimento: (bol || fat).vencimento, arquivos: [fat?.arquivo, bol?.arquivo].filter(Boolean),
          avisos, criticas: erros, resumo, rateio, fatura: fat ? { arquivo: fat.arquivo, valor: r2(fat.valor) } : null, boleto: bol ? { arquivo: bol.arquivo, linha: bol.linha, vencimento: bol.vencimento, valor: bol.valor } : null,
          alvo: saida(alvo), opcoes: opcoes.map(saida),
          novo: { titulo: rec?.titulo || "CONSULTORIA RH", parceiro: rec?.parceiro || "FRECCIA CONSULTORIA", vencimento: (bol || fat).vencimento, contaId: rateio?.[0]?.contaId || idR["2122000"] || null },
        });
      }
    }
  }
  // boletos soltos (sem relatório no envio) viram "outro documento" com valor e vencimento
  for (const b of boletos.filter((x) => !boletoUsado.has(x.arquivo))) {
    docs.push({ arquivo: b.arquivo, tipo: "DESCONHECIDO", texto: [b.beneficiario, b.ifood ? "IFOOD" : ""], boleto: b });
  }

  // outros documentos (iFood, rescisão, adiantamento…): sugere a conta pelo assunto e anexa
  for (const d of docs.filter((x) => x.tipo === "DESCONHECIDO")) {
    const txt = normRegra(`${d.arquivo} ${(d.texto || []).join(" ")}`);
    const assunto = /IFOOD/.test(txt) ? "IFOOD" : /RESCIS/.test(txt) ? "RESCIS" : /ADIANTAMENTO/.test(txt) ? "ADIANT" : /FERIAS/.test(txt) ? "FERIAS" : null;
    const nort = /\bNORT\b/.test(txt) || txt.replace(/ /g, "").includes("55116246");
    const hoje = new Date().toISOString().slice(0, 7);
    const opcoes = [...(await contasDoMes(hoje)), ...(await contasDoMes(somaMes(hoje, 1)))];
    const pistas = { IFOOD: /IFOOD|BENEF/, RESCIS: /RESCIS/, ADIANT: /ADIANT/, FERIAS: /FERIAS/ };
    const alvo = assunto ? opcoes.find((t) => pistas[assunto].test(normRegra(t.titulo)) && !(assunto === "IFOOD" && /COLL?AB(?!ORA)/.test(normRegra(t.titulo))) && nort === /NORT/.test(normRegra(t.titulo)) && t.status === "ABERTO"
      && !(d.pix && (t.chavePix || recargas.length))) || null : null;   // v1806 — PIX solto não troca o PIX de uma recarga já lançada
    // valor do documento, se der para achar (total)
    const L = d.texto || [];
    let valor = 0;
    for (const re of [/Total L[ií]quido[^\d]*([\d.]+,\d{2})/i, /Total por Empresa\s*=>\s*([\d.]+,\d{2})/i, /Valor (?:Total|a pagar|do documento)[^\d]*([\d.]+,\d{2})/i, /TOTAL[^\d]*([\d.]+,\d{2})/i]) {
      const m = L.join("\n").match(re); if (m) { valor = num(m[1]); break; }
    }
    if (d.boleto?.valor) valor = d.boleto.valor;
    const jaRecarga = assunto === "IFOOD" && (recargas.length > 0 || (alvo && recargasDaConta(alvo).length > 0));   // v1806 — o valor é o do relatório de recarga
    itens.push({
      chave: `OUTRO|${d.arquivo}`, tipo: "OUTRO", vencimento: d.boleto?.vencimento || null, empresa: nort ? "NORT" : "MERIDIAN", comp: alvo ? mesDe(alvo.vencimento) : hoje, refTexto: "",
      descricao: `${assunto ? { IFOOD: "iFood", RESCIS: "Rescisão", ADIANT: "Adiantamento", FERIAS: "Férias" }[assunto] + " — " : ""}${d.pix ? "PIX copia e cola · " : ""}${d.arquivo}`,
      valor: r2(valor), arquivos: [d.arquivo], avisos: [d.pix ? `PIX copia e cola lido do TXT: vai para a chave PIX da conta escolhida (copiável no contas a pagar).` : assunto ? "Documento sem leitura automática: confira a conta e o valor." : "Não reconheci o documento: escolha a conta para anexar (o valor só muda se você marcar)."],
      atualizarValor: !!(alvo && valor > 0 && !jaRecarga), alvo: saida(alvo), opcoes: opcoes.map(saida), pix: d.pix || null,   // v1178
      novo: { titulo: d.arquivo.replace(/\.(pdf|txt)$/i, "").toUpperCase().slice(0, 120), parceiro: "", vencimento: null, contaId: null },
    });
  }
  // guias de INSS (DARF previdenciário) e FGTS (GFD)
  const recsG = await prisma.finRecorrencia.findMany({ where: { chaveOrigem: { in: ["MATRIZ|pessoal|INSS", "MATRIZ|pessoal|FGTS", "NORT|INSS", "NORT|FGTS", "NORT|ENCARGOS"] } }, select: { id: true, chaveOrigem: true } });
  const recG = Object.fromEntries(recsG.map((r) => [r.chaveOrigem, r.id]));
  const contasG = await prisma.finConta.findMany({ select: { id: true, codigo: true } });
  const idG = Object.fromEntries(contasG.map((c) => [c.codigo, c.id]));
  for (const d of docs.filter((x) => x.tipo === "DARF" || x.tipo === "GFD")) {
    const nort = d.empresa === "NORT";
    const tipoG = d.guia;   // INSS | FGTS | DARF
    const comp = d.vencimento ? mesDe(d.vencimento) : null;
    const opcoes = comp ? await contasDoMes(comp) : [];
    const rescisoria = tipoG === "FGTS" && d.natureza && d.natureza !== "MENSAL";
    const refTxt = d.comp ? nomeMes(d.comp) : "?";
    const avisos = [];
    let alvo = null;
    if (!rescisoria && !d.individual && tipoG !== "DARF") {
      const chaves = nort ? [`NORT|${tipoG}`, "NORT|ENCARGOS"] : [`MATRIZ|pessoal|${tipoG}`];
      for (const k of chaves) if (!alvo && recG[k]) alvo = opcoes.find((t) => t.recorrenciaId === recG[k] && t.status !== "PAGO") || null;
      if (!alvo) alvo = opcoes.find((t) => new RegExp(`(^| )${tipoG}( |$)`).test(normRegra(t.titulo)) && !/RESCIS|ATRASAD/.test(normRegra(t.titulo)) && nort === /NORT/.test(normRegra(`${t.titulo} ${t.parceiro}`)) && t.status !== "PAGO") || null;
      if (alvo && Number(alvo.valor) > 0 && Math.abs(Number(alvo.valor) - d.valor) / Number(alvo.valor) > 0.15)
        avisos.push(`A guia (${d.valor.toFixed(2)}) está ${d.valor > alvo.valor ? "acima" : "abaixo"} da previsão (${Number(alvo.valor).toFixed(2)}) em mais de 15%.`);
    }
    if (rescisoria || d.individual) avisos.push("Guia de um funcionário só: se for de desligamento, envie por RH › Carômetro › ficha do funcionário. Por lá a conta sai no nome dele e o valor é descontado da guia mensal do mês certo.");   // v1815
    if (tipoG === "DARF") avisos.push("DARF sem códigos previdenciários — escolha a conta de destino.");
    // rateio: NORT → INSS/FGTS da loja; Meridian → mesmo rateio do SALÁRIO do mês (setores da folha),
    // e no INSS a parte dos sócios (contribuinte individual: 1099 e 1138-04) vai para IMPOSTOS SOBRE PESSOAL ADM
    let rateio = null;
    if (nort) rateio = idG["2157000"] ? [{ contaId: idG["2157000"], pct: 100 }] : null;
    else {
      const sal = opcoes.find((t) => recDe["MATRIZ|pessoal|SALARIO"] && t.recorrenciaId === recDe["MATRIZ|pessoal|SALARIO"]);
      const base = Array.isArray(sal?.rateio) && sal.rateio.length ? sal.rateio : null;
      const socios = tipoG === "INSS" ? r2((d.itens || []).filter((x) => x.codigo === "1099" || (x.codigo === "1138" && /INDIVIDUA/.test(normRegra(x.sub)))).reduce((a, x) => a + x.valor, 0)) : 0;
      if (base && d.valor > 0) {
        const fatorFolha = (d.valor - socios) / d.valor;
        const m = {};
        for (const x of base) m[x.contaId] = (m[x.contaId] || 0) + Number(x.pct) * fatorFolha;
        const cSoc = idG["2115121"] || idG["2115120"];
        if (socios > 0 && cSoc) m[cSoc] = (m[cSoc] || 0) + (socios / d.valor) * 100;
        const l = Object.entries(m).map(([contaId, pct]) => ({ contaId: Number(contaId), pct: r2(pct) })).filter((x) => x.pct > 0).sort((a, b) => b.pct - a.pct);
        if (l.length) { const dif = r2(100 - l.reduce((a, x) => a + x.pct, 0)); l[0].pct = r2(l[0].pct + dif); }
        rateio = l.length ? l : null;
      }
      if (!base && tipoG !== "DARF") avisos.push("O SALÁRIO do mês ainda não tem rateio da folha — importe a folha antes para o rateio sair por setor (senão fica o rateio atual da conta).");
      if (socios > 0) avisos.push(`Inclui R$ ${socios.toFixed(2)} dos sócios (contribuinte individual) — vai para IMPOSTOS SOBRE PESSOAL ADM no rateio.`);
    }
    const irrf = (d.itens || []).find((x) => x.codigo === "0561");
    const nomeG = tipoG === "FGTS" ? (rescisoria ? "FGTS RESCISÓRIO" : "FGTS") : tipoG === "INSS" ? "INSS (DARF previdenciário)" : "DARF";
    itens.push({
      chave: `GUIA|${tipoG}|${d.empresa}|${d.comp}|${d.natureza || ""}|${d.valor}`, tipo: "GUIA", guia: tipoG, empresa: d.empresa, comp, refTexto: refTxt,
      descricao: `${nomeG} de ${refTxt} — ${d.empresa}${irrf ? ` (inclui IRRF ${irrf.valor.toFixed(2)})` : ""}`,
      valor: r2(d.valor), vencimento: d.vencimento, arquivos: [d.arquivo], avisos, rateio,
      composicao: tipoG === "FGTS" ? (d.partes ? Object.entries(d.partes).filter(([, v]) => v > 0).map(([k, v]) => ({ desc: { mensal: "FGTS mensal", rescisorio: "FGTS rescisório", indenizacao: "Indenização compensatória (multa)", encargos: "Encargos" }[k], valor: v })) : [])
        : (d.itens || []).map((x) => ({ desc: `${x.codigo} ${x.sub || x.desc}`, valor: x.valor })),
      alvo: saida(alvo), opcoes: opcoes.map(saida),
      novo: { titulo: `${nort ? "NORT - " : ""}${nomeG} ${d.comp ? d.comp.split("-").reverse().join("/") : ""}`.trim(), parceiro: tipoG === "FGTS" ? "CAIXA ECONÔMICA FEDERAL" : "RECEITA FEDERAL",
        vencimento: d.vencimento, contaId: rateio?.[0]?.contaId || null },
    });
  }
  // v879 — borderô de cheques: uma conta a pagar por cheque (valor do cheque, no vencimento do cheque)
  for (const d of docs.filter((x) => x.tipo === "BORDERO")) {
    const curto = /AZUL CAPITAL/.test(d.credor) ? "AZUL CAPITAL" : d.credor || "FACTORING";
    const ant = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", parceiro: { startsWith: curto.split(" ").slice(0, 2).join(" ") } }, orderBy: { createdAt: "desc" }, select: { rateio: true, parceiro: true } });
    if (!d.cheques.length) itens.push({ chave: `BORDERO|${d.operacao}|${d.arquivo}`, tipo: "BORDERO", empresa: "MERIDIAN", comp: null, refTexto: "", descricao: `Borderô ${d.operacao || "?"} — ${curto}`,
      valor: 0, arquivos: [d.arquivo], avisos: ["Não consegui ler os cheques deste borderô."], alvo: null, opcoes: [], novo: null });
    for (const c of d.cheques) {
      const comp = c.vencimento ? mesDe(c.vencimento) : null;
      const opcoes = comp ? await contasDoMes(comp) : [];
      const alvo = opcoes.find((t) => new RegExp(`\\bBD\\s*${d.operacao}\\b|BORDER[OÔ]\\s*${d.operacao}\\b|CHEQUE\\s*${c.cheque}\\b`).test(normRegra(`${t.titulo} ${t.parceiro}`)));
      itens.push({
        chave: `BORDERO|${d.operacao}|${c.cheque}`, tipo: "BORDERO", empresa: "MERIDIAN", comp, refTexto: comp ? nomeMes(comp) : "?",
        descricao: `Borderô ${d.operacao} · cheque ${c.cheque} — ${curto} · vence ${dBR(c.vencimento)}`,
        valor: r2(c.valor), arquivos: [d.arquivo], vencimento: c.vencimento,
        avisos: [`Operação de ${dBR(d.dataOperacao)}: líquido recebido R$ ${(d.liquido ?? c.liquido).toFixed(2).replace(".", ",")} (factoring R$ ${c.factoring.toFixed(2).replace(".", ",")}${d.tarifas ? `, tarifas R$ ${d.tarifas.toFixed(2).replace(".", ",")}` : ""}). A conta a pagar é o valor do cheque.`],
        alvo: saida(alvo), opcoes: opcoes.map(saida),
        novo: { titulo: `ANTECIPAÇÃO BD${d.operacao} · CHEQUE ${c.cheque}`.slice(0, 120), parceiro: ant?.parceiro || curto, vencimento: c.vencimento,
          contaId: Array.isArray(ant?.rateio) && ant.rateio.length ? ant.rateio[0].contaId : null },
      });
    }
  }
  return itens;
}

// ---------------- aplicar ----------------
// item: { tipo, valor, comp, descricao, arquivos:[nomes], alvoId? , criar?: { titulo, parceiro, vencimento, contaId } }
export async function aplicarDocumentos(itens, arquivos, { quem, usuarioId } = {}) {
  const porNome = Object.fromEntries((arquivos || []).map((a) => [a.nome, a]));
  const r = { atualizadas: 0, criadas: 0, anexos: 0, linhas: [], ids: [], repetidos: 0 };
  const { jaImportados } = await import("@/lib/finHash");
  const ja = await jaImportados(itens.flatMap((it) => it.hashes || []));
  // v1806 — PIX do iFood repetido (em outra conta ou neste envio): confere tudo antes de gravar qualquer coisa
  const pixEnvio = new Set();
  for (const it of itens.filter((x) => x.tipo === "IFOOD" && !((x.hashes || []).length && x.hashes.every((h) => h && ja[h])))) {
    const pix = String(it.pix || "").trim();
    if (!/^000201/.test(pix)) continue;
    if (pixEnvio.has(pix)) throw new Error(`${it.descricao}: o mesmo PIX foi usado em duas recargas deste envio.`);
    pixEnvio.add(pix);
    const dup = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", chavePix: pix, status: { not: "CANCELADO" } }, select: { id: true, titulo: true, observacao: true, anexos: { select: { nome: true } } } });
    if (dup && !(dup.id === Number(it.alvoId) && !temOutraRecarga(dup, it.recarga))) throw new Error(`${it.descricao}: este PIX já está na conta "${dup.titulo}" (#${dup.id}). Cada recarga tem o próprio PIX: confira qual é o desta.`);
  }
  for (const it of itens) {
    // trava no servidor: arquivo já anexado numa conta ativa não atualiza nada de novo
    // v1637 — anexado em outra conta (lançado lá por engano): tira o anexo de lá e aplica nesta
    const outra = Number(it.alvoId) && (it.hashes || []).length && it.hashes.every((h) => h && ja[h]) && !it.hashes.some((h) => ja[h].tituloId === Number(it.alvoId));
    if (outra) {
      for (const h of it.hashes) { const t0 = ja[h].tituloId; await prisma.finTituloAnexo.deleteMany({ where: { tituloId: t0, hash: h } }).catch(() => null); r.linhas.push(`${ja[h].nome}: tirado da conta #${t0} (${ja[h].titulo}) — confira o valor dela`); delete ja[h]; }
    }
    if ((it.hashes || []).length && it.hashes.every((h) => h && ja[h])) {
      r.ids.push(null); r.repetidos++;
      r.linhas.push(`${it.descricao}: já importado antes — ignorado`);
      continue;
    }
    const valor = r2(it.valor);
    if (it.tipo === "IFOOD") {   // relatório do iFood sempre com boleto (PDF) ou PIX e o vencimento
      if (!/^\d{4}-\d{2}-\d{2}$/.test(it.vencimento || "")) throw new Error(`${it.descricao}: informe o vencimento do boleto.`);
      if (!it.boleto && !String(it.pix || "").trim()) throw new Error(`${it.descricao}: o relatório precisa do boleto em PDF ou do PIX copia e cola.`);
    }
    let id = Number(it.alvoId) || null;
    // v1806 — trava no servidor: a conta que já tem outra recarga não é sobrescrita; esta recarga vira conta separada
    if (it.tipo === "IFOOD") {
      const t = id ? await prisma.finTitulo.findUnique({ where: { id }, include: { anexos: { select: { nome: true } } } }) : null;
      if (t && temOutraRecarga(t, it.recarga)) {
        r.linhas.push(`${t.titulo} (#${t.id}) já tem outra recarga e não foi alterada`);
        it.criar = { titulo: tituloRecarga({ nort: it.empresa === "NORT", recarga: it.recarga }), parceiro: "IFOOD BENEFÍCIOS", contaId: it.rateio?.[0]?.contaId || (Array.isArray(t.rateio) ? t.rateio[0]?.contaId : null) };
        if (!it.rateio?.length && Array.isArray(t.rateio)) it.rateio = t.rateio;
        id = null;
      }
      if (!id && it.criar) it.criar = { ...it.criar, vencimento: it.vencimento };   // vale o vencimento da recarga
    }
    if (id) {
      const t = await prisma.finTitulo.findUnique({ where: { id } });
      if (!t) throw new Error(`Conta ${id} não encontrada.`);
      if (it.tipo === "OUTRO" && !(it.atualizarValor && valor > 0)) {
        r.linhas.push(`${t.titulo}: documento anexado`);
      } else if (t.status === "ABERTO") {
        const antes = Number(t.valor);
        await prisma.finTitulo.update({
          where: { id },
          data: {
            valor, previsao: false, valorConfirmado: true, pontual: true, atualizadoPorNome: quem || null,   // v212: valor do documento não volta pela Matriz
            ...(Array.isArray(it.rateio) && it.rateio.length ? { rateio: it.rateio.map((x) => ({ contaId: Number(x.contaId), pct: r2(x.pct) })) } : {}),
            ...(it.vencimento ? { vencimento: dataUTC(it.vencimento) } : {}),
            observacao: [t.observacao, `${it.descricao} · R$ ${valor.toFixed(2).replace(".", ",")}`].filter(Boolean).join(" · ").slice(0, 500),
          },
        });
        r.atualizadas++;
        r.linhas.push(`${t.titulo}: ${antes.toFixed(2)} → ${valor.toFixed(2)}`);
      } else {
        r.linhas.push(`${t.titulo}: já ${t.status === "PAGO" ? "baixada" : t.status.toLowerCase()} — só anexei o documento`);
      }
    } else if (it.criar) {
      const c = it.criar;
      if (!Number(c.contaId)) throw new Error(`${it.descricao}: escolha a conta-caixa (o rateio é obrigatório).`);
      if (!c.vencimento) throw new Error(`${it.descricao}: informe o vencimento.`);
      const t = await prisma.finTitulo.create({
        data: {
          tipo: "PAGAR", titulo: String(c.titulo || it.descricao).toUpperCase().slice(0, 120), parceiro: String(c.parceiro || "").toUpperCase() || "SEM PARCEIRO",
          valor, vencimento: dataUTC(c.vencimento), competencia: mesDe(c.vencimento), previsao: false, valorConfirmado: true,
          rateio: Array.isArray(it.rateio) && it.rateio.length && !c.trocouConta ? it.rateio.map((x) => ({ contaId: Number(x.contaId), pct: r2(x.pct) })) : [{ contaId: Number(c.contaId), pct: 100 }],
          observacao: (it.tipo === "IFOOD" ? `${it.descricao} · R$ ${valor.toFixed(2).replace(".", ",")}` : it.descricao).slice(0, 500), forma: "MANUAL",
          criadoPorId: usuarioId || null, criadoPorNome: quem || null,
        },
      });
      id = t.id; r.criadas++;
      r.linhas.push(`${t.titulo}: criada com R$ ${valor.toFixed(2)}`);
    } else { r.ids.push(null); continue; }
    r.ids.push(id);
    // v1178 — PIX copia e cola (TXT ou colado): vai para a chave PIX da conta, copiável como o dos freelancers
    if (String(it.pix || "").trim()) {
      await prisma.finTitulo.update({ where: { id }, data: { chavePix: String(it.pix).trim(), formaPagamento: "PIX" } }).catch(() => null);
      r.linhas.push("PIX copia e cola gravado na conta (copiável)");
    } else if (it.tipo === "COLAB" || ((it.tipo === "IFOOD" || it.tipo === "CONSRH") && it.boleto)) {
      await prisma.finTitulo.update({ where: { id }, data: { formaPagamento: "BOLETO" } }).catch(() => null);
    }
    // v1733 — consultoria de RH: divergência da fatura/boleto vira crítica na conta e avisa o financeiro
    if (it.tipo === "CONSRH") {
      const erros = (Array.isArray(it.criticas) ? it.criticas : []).map(String);
      const t = await prisma.finTitulo.findUnique({ where: { id }, select: { critica: true, titulo: true } });
      const nova = juntarCritica(t?.critica, erros, { troca: !!it.fatura });
      if (nova !== (t?.critica || null)) await prisma.finTitulo.update({ where: { id }, data: { critica: nova, criticaVista: null } });
      if (erros.length) {
        r.linhas.push(`${erros.length} crítica(s) na conta`);
        const { notificarFinanceiro } = await import("@/lib/rh");
        await notificarFinanceiro(`Consultoria RH (${it.refTexto || it.comp}): a fatura/boleto de R$ ${valor.toFixed(2).replace(".", ",")} tem divergência — ${erros.join(" ")} Conta "${t?.titulo}". Por ${quem || "—"}.`, usuarioId).catch(() => null);
      }
    }
    // v1079 — folha / adiantamento: um lançamento por pessoa dentro da conta (como os freelancers), líquido + PIX do cadastro
    if (it.tipo === "FOLHA" && Array.isArray(it.funcionarios) && it.funcionarios.length && (await prisma.finTitulo.findUnique({ where: { id }, select: { status: true } }))?.status === "ABERTO") {
      const p = await lancarFolhaPorPessoa(id, it, quem);
      r.linhas.push(`${p.criados} lançamento(s) por pessoa${p.mantidos ? ` (${p.mantidos} já pago(s) mantido(s))` : ""}${p.semPix ? ` · ${p.semPix} sem PIX` : ""}`);
    }
    // iFood: PIX vira anexo .txt e o financeiro é avisado
    if (it.tipo === "IFOOD") {
      try {
        const { hashB64 } = await import("@/lib/finHash");
        const pix = String(it.pix || "").trim();
        if (pix && !(it.arquivos || []).some((n) => /\.txt$/i.test(n))) {   // v1178 — o TXT enviado já vai anexado
          const conteudo = Buffer.from(pix, "utf8").toString("base64"), hash = hashB64(conteudo);
          if (!(await prisma.finTituloAnexo.findFirst({ where: { tituloId: id, hash }, select: { id: true } })))
            await prisma.finTituloAnexo.create({ data: { tituloId: id, nome: "PIX_COPIA_E_COLA.txt", mime: "text/plain", tamanho: pix.length, conteudo, hash, criadoPorNome: quem || null } });
        }
        const { notificarFinanceiro } = await import("@/lib/rh");
        const t = await prisma.finTitulo.findUnique({ where: { id }, select: { titulo: true } });
        await notificarFinanceiro(`iFood ${it.empresa || ""}: recarga de R$ ${valor.toFixed(2).replace(".", ",")}, vencimento ${dBR(it.vencimento)}. `
          + `${pix ? `PIX copia e cola: ${pix}` : "Boleto em PDF anexado"} · conta "${t?.titulo}". Por ${quem || "—"}.`, usuarioId);
      } catch { /* aviso não trava */ }
    }
    // registro para o calendário de obrigações do RH
    try {
      const { categoriaEnvio } = await import("@/lib/rh");
      const t = await prisma.finTitulo.findUnique({ where: { id }, select: { titulo: true, competencia: true } });
      const emp = it.empresa || (/NORT/.test(String(t?.titulo).toUpperCase()) ? "NORT" : "MERIDIAN");
      for (const [i, n] of (it.arquivos || []).entries()) {
        const h = it.hashes?.[i] || null;
        if (h && await prisma.rhEnvio.findFirst({ where: { hash: h }, select: { id: true } })) continue;
        const { mesAtual: mesHoje } = await import("@/lib/finTitulos");
        await prisma.rhEnvio.create({ data: { competencia: it.tipo === "IFOOD" ? mesHoje() : t?.competencia || it.comp || "", empresa: emp, categoria: it.tipo === "CONSRH" ? (it.boleto?.arquivo === n ? "CONSRH_BOLETO" : "CONSRH_FATURA") : categoriaEnvio(it, t), arquivo: n, tituloId: id, valor, hash: h, criadoPorNome: quem || null } });
      }
    } catch { /* o registro não pode travar o lançamento */ }
    for (const n of it.arquivos || []) {
      const a = porNome[n];
      if (!a?.conteudo) continue;
      const ja = await prisma.finTituloAnexo.findFirst({ where: { tituloId: id, nome: a.nome }, select: { id: true } });
      if (ja) continue;
      await prisma.finTituloAnexo.create({
        data: { tituloId: id, nome: a.nome, mime: /\.txt$/i.test(a.nome) ? "text/plain" : "application/pdf", tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, criadoPorNome: quem || null },
      });
      r.anexos++;
    }
  }
  // guias de INSS/FGTS: a conta criada avulsa assume a previsão do mês e o valor vira o da recorrência
  if (itens.some((it) => it.tipo === "GUIA")) {
    const { vincularProLaboreAvulso } = await import("@/lib/finMatrizRecDb");
    await vincularProLaboreAvulso().catch(() => 0);
    const { registrarValorGuia } = await import("@/lib/finGuias");
    for (const [i, it] of itens.entries()) if (it.tipo === "GUIA" && r.ids[i]) await registrarValorGuia(r.ids[i], quem).catch(() => null);
  }
  return r;
}

// v1079 — itens por pessoa da folha / adiantamento (FinSemanaItem, grupo FOLHA | ADIANTAMENTO): refaz os em aberto,
//   mantém os já pagos; o valor e o rateio da conta passam a ser a soma dos itens (recalcular)
export async function lancarFolhaPorPessoa(tituloId, it, quem) {
  const grupo = it.adiantamento ? "ADIANTAMENTO" : "FOLHA";
  const empresa = it.empresa === "NORT" ? "NORT" : "MERIDIAN";
  const cNort = it.adiantamento ? "2155000" : "2154000";
  const { pessoasDaFolha } = await import("@/lib/finFolhaMatriz");
  const pessoas = await pessoasDaFolha(it.funcionarios.filter((f) => Number(f.liquido) > 0), empresa, empresa === "NORT" ? { NORT: cNort } : CONTA_DEPTO);
  const contas = await prisma.finConta.findMany({ where: { codigo: { in: [...new Set([...pessoas.map((x) => x.contaCodigo).filter(Boolean), "2128200"])] } }, select: { id: true, codigo: true } });
  const idC = Object.fromEntries(contas.map((c) => [c.codigo, c.id]));
  const existentes = await prisma.finSemanaItem.findMany({ where: { tituloId: Number(tituloId), grupo: { in: ["FOLHA", "ADIANTAMENTO"] } } });
  const pagos = new Set(existentes.filter((x) => x.pago).map((x) => x.nome));
  await prisma.finSemanaItem.deleteMany({ where: { tituloId: Number(tituloId), grupo: { in: ["FOLHA", "ADIANTAMENTO", "PESSOAL"] }, pago: false } });   // v1683 — o estimado por colaborador sai, entra a FOPAG
  const ref = it.refTexto ? String(it.refTexto).toUpperCase() : "";
  let criados = 0, semPix = 0;
  for (const p of pessoas) {
    const nome = String(p.nome).trim().toUpperCase();
    if (pagos.has(nome)) continue;
    if (!p.pix) semPix++;
    await prisma.finSemanaItem.create({ data: {
      tituloId: Number(tituloId), grupo, nome, chavePix: p.pix || "", setor: p.depto || "ADM", contaId: idC[p.contaCodigo] || idC["2128200"],
      valor: r2(p.liquido), linhas: [], descricao: `${it.decimo ? "" : grupo === "ADIANTAMENTO" ? "ADIANTAMENTO" : "SALÁRIO"}${ref ? `${it.decimo ? "" : " "}${ref}` : ""} · LÍQUIDO DA FOPAG`,
      observacao: p.pix ? null : "SEM CHAVE PIX NO CADASTRO DO RH", criadoPorNome: quem || null } });
    criados++;
  }
  const { recalcular } = await import("@/lib/finSemana");
  await recalcular(tituloId);
  return { criados, mantidos: pagos.size, semPix };
}

function somaMesDoc(c, n) { const [a, m] = c.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7); }
