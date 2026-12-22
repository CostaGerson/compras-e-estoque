// v1736 — guias de tributos da contabilidade (portal Onvio › Fiscal › APURACOES): leitura e regras, sem banco.
//   DAE (MG), DARF (Receita) e DRAM (PBH). O valor lido no texto é SEMPRE conferido com o código de barras: se não bater, a guia
//   não corrige conta nenhuma (fica para conferir).
//   PARCELAMENTOS não entra: a negociação (PARCFED/PARCEST) tem as parcelas próprias no contas a pagar e não muda por aqui.
export const APURACAO_INICIAL = "2026-09";   // apurações anteriores foram todas negociadas (set/2026)
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sem = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const numBR = (s) => { const x = Number(String(s || "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(x) ? r2(x) : 0; };
const isoBR = (s) => { const m = String(s || "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const MESES = ["JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
export const somaMes = (c, n) => { const [a, m] = c.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
export const mesBR = (c) => (c ? c.split("-").reverse().join("/") : "?");

// código de barras de arrecadação (começa com 8): 4 blocos de 11 dígitos + DV; o valor está nas posições 5 a 15
export function barras(texto) {
  const t = String(texto || "").replace(/[Oo](?=[\s\]|)])/g, "0");
  const re = /(8\d{10})[^\dA-Z\n]{0,3}(\d)[^\dA-Z\n]{0,8}(\d{11})[^\dA-Z\n]{0,3}(\d)[^\dA-Z\n]{0,8}(\d{11})[^\dA-Z\n]{0,3}(\d)[^\dA-Z\n]{0,8}(\d{11})[^\dA-Z\n]{0,3}(\d)/g;
  for (const m of t.matchAll(re)) {
    const cod = m[1] + m[3] + m[5] + m[7];
    if (!/[68]/.test(cod[2])) continue;   // 6 e 8 = valor em reais
    return { codigo: cod, linha: `${m[1]}-${m[2]} ${m[3]}-${m[4]} ${m[5]}-${m[6]} ${m[7]}-${m[8]}`, valor: Number(cod.slice(4, 15)) / 100 };
  }
  return null;
}

// a pasta do portal: "Fiscal/APURACOES/2026/11.2026/ESTADUAL" → { apuracao, esfera, sub }
export function pastaGuia(path) {
  const m = sem(path).match(/^FISCAL\/APURACOES\/\d{4}\/(\d{2})[.\-](\d{4})(?:\/([^/]+))?(?:\/(.+))?$/);
  return m ? { apuracao: `${m[2]}-${m[1]}`, esfera: m[3] || "", sub: m[4] || "" } : null;
}

// lê a guia. L = linhas do documento. Devolve null quando o documento não é guia (demonstrativo, livro, relatório).
export function lerGuia(L) {
  const t = (L || []).join("\n"), T = sem(t);
  if (/48\D?011\D?287|MERIDIAN/.test(T) === false) { if (/55\D?116\D?246|\bNORT\b/.test(T)) return null; }
  const b = barras(t);
  let g = null;
  if (/ARRECADACAO ESTADUAL/.test(T)) {
    const p = t.match(/(\d{2}) a (\d{2})\/(\d{2})\/(\d{4})\s+(?:\S+\s+)??(\d{2}\/\d{2}\/\d{4})\s+([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)\s+([\d.,]+)/);
    const rec = T.match(/RECEITA:?\s*(\d{4}-\d)\s*([^\n]*)/);
    const tot = T.match(/TOTAL\s*R\$\s*([\d.]+,\d{2})/);
    const usd = (s) => r2(Number(String(s).replace(/,/g, "")));
    const mesRef = T.match(/(\d{2})\s*\/\s*(\d{4})(?=\s|$)/g)?.map((x) => x.replace(/\s/g, "")).find((x) => Number(x.slice(0, 2)) <= 12);
    const val = [...T.matchAll(/(\d{2}\/\d{2}\/\d{4})/g)].map((m) => isoBR(m[1]));
    g = {
      esfera: "ESTADUAL", codigo: rec?.[1] || null, descricao: (rec?.[2] || "ICMS").replace(/\s+/g, " ").trim(),
      apuracao: p ? `${p[4]}-${p[3]}` : mesRef ? `${mesRef.slice(3)}-${mesRef.slice(0, 2)}` : null,
      vencimentoOriginal: p ? isoBR(p[5]) : null, vencimento: val[0] || null,   // validade (até quando pode pagar com este valor)
      valor: tot ? numBR(tot[1]) : 0, principal: p ? usd(p[6]) : null, multa: p ? usd(p[7]) : 0, juros: p ? usd(p[8]) : 0, itens: [],
    };
  } else if (/RECEITAS FEDERAIS|SIMPLES NACIONAL/.test(T) && /DOCUMENTO DE ARRECADACAO/.test(T)) {
    const itens = [];
    for (let i = 0; i < L.length; i++) {
      // os valores vêm na mesma linha ou na de baixo
      const junto = /^\W*\d{4}\s+[A-Z]/.test(sem(L[i])) && !/\d,\s?\d{2}\s*$/.test(L[i]) ? `${L[i]} ${L[i + 1] || ""}` : L[i];
      const m = sem(junto).match(/^\W*(\d{4})\s+([A-Z].*?)\s+((?:[\d.]+, ?\d{2}\s*)+)$/);
      if (!m) continue;
      const vs = m[3].replace(/, /g, ",").trim().split(/\s+/).map(numBR);
      itens.push({ codigo: m[1], descricao: m[2].trim(), principal: vs[0], valor: vs[vs.length - 1] });
    }
    const pa = T.match(new RegExp(`(${MESES.join("|")})\\s*/\\s*(\\d{4})`));
    const tri = T.match(/(\d)\D{0,3}TRIMESTRE\/(\d{4})/);
    const paN = T.match(/PA:(\d{2})\/(\d{4})/);
    const tot = T.match(/(?:^|\n)\W*TOTAIS\b[^\n]*?([\d.]+, ?\d{2})\s*$/m) || T.match(/\bVALOR:\s*([\d.]+,\d{2})/) || T.match(/VALOR TOTAL\D{0,25}([\d.]+,\d{2})/);
    const ate = T.match(/PAGAR ATE:?\s*(\d{2}\/\d{2}\/\d{4})/) || T.match(/VENCIMENTO:\s*(\d{2}\/\d{2}\/\d{4})/);
    g = {
      esfera: "FEDERAL", codigo: itens.map((i) => i.codigo).join("+") || null, descricao: itens.map((i) => i.descricao).join(" + ") || "DARF", trimestre: tri ? `${tri[1]}/${tri[2]}` : null,
      apuracao: pa ? `${pa[2]}-${String(MESES.indexOf(pa[1]) + 1).padStart(2, "0")}` : paN ? `${paN[2]}-${paN[1]}` : null,
      vencimento: ate ? isoBR(ate[1]) : null, valor: tot ? numBR(tot[1].replace(/, /, ",")) : r2(itens.reduce((a, i) => a + i.valor, 0)),
      principal: itens.length ? r2(itens.reduce((a, i) => a + i.principal, 0)) : null, itens,
      parcelamento: /SISPAR|PARCELAMENTO|DIVIDA ATIVA|\b1124\b/.test(T),
    };
  } else if (/RECOLHIMENTO E ARRECADACAO MUNICIPAL|\bDRAM\b/.test(T)) {
    const c = T.match(/COMPETENCIA:?\s*(\d{2})\/(\d{4})/);
    const tot = T.match(/(?:^|\n)\s*TOTAL\s*(?:R\$)?\s*([\d.]+,\d{2})/);
    const ap = T.match(/ISSQN APURADO\s*(?:R\$)?\s*([\d.]+,\d{2})/);
    const v = T.match(/(\d{2}\/\d{2}\/\d{4})\s+(?:R\$\s*)?[\d.]+,\d{2}/) || T.match(/NAO RECEBER APOS\s*(\d{2}\/\d{2}\/\d{4})/);
    const retido = /ISSQN RETIDO/.test(T);
    g = {
      esfera: "MUNICIPAL", codigo: retido ? "ISSQN RETIDO" : "ISSQN PROPRIO", descricao: retido ? "ISSQN RETIDO DE SERVIÇOS TOMADOS" : "ISSQN PRÓPRIO (SERVIÇOS PRESTADOS)", retido,
      apuracao: c ? `${c[2]}-${c[1]}` : null, vencimento: v ? isoBR(v[1]) : null, valor: tot ? numBR(tot[1]) : 0, principal: ap ? numBR(ap[1]) : null, itens: [],
    };
  }
  if (!g) return null;
  g.linha = b?.linha || null;
  g.barras = b?.valor ?? null;
  // sem valor no texto → vale o do código de barras; os dois presentes têm de ser iguais
  if (!(g.valor > 0) && b) g.valor = b.valor;
  g.ok = g.valor > 0 && !!g.vencimento && !!b && Math.abs(b.valor - g.valor) < 0.01;
  g.motivo = g.ok ? null : !(g.valor > 0) ? "valor não lido" : !g.vencimento ? "vencimento não lido" : !b ? "código de barras não lido" : `valor lido R$ ${brl(g.valor)} ≠ código de barras R$ ${brl(b.valor)}`;
  return g;
}

const COD_IRPJ_CSLL = ["2089", "2372", "3373", "2362", "0220", "6012", "2484"];
const COD_RETIDO = ["1708", "5952", "0561", "3208", "5936", "8045", "0588", "3280", "5987", "5960", "5979"];
const COD_PREV = ["1082", "1138", "1099", "1646", "1170", "1200"];

// para onde vai a guia: a previsão mensal (IMPOSTO|…) ou uma conta própria. A apuração do mês M é paga em M+1.
export function destinoGuia(g, pasta) {
  const ap = pasta?.apuracao || g?.apuracao;
  if (!g || !ap) return null;
  if (/PARCELAMENTO/.test(pasta?.esfera || "") || g.parcelamento) return { tipo: "PARCELAMENTO" };
  const base = { apuracao: ap, comp: somaMes(ap, 1) };
  if (g.esfera === "ESTADUAL") return { ...base, tipo: "PREVISAO", chave: "IMPOSTO|ESTADUAL", grupo: `ESTADUAL|${ap}` };
  if (g.esfera === "MUNICIPAL") {
    const k = g.retido ? "RETIDO" : "PROPRIO";
    return { ...base, tipo: "AVULSA", grupo: `ISS${k}|${ap}`, titulo: `${g.retido ? "ISSQN RETIDO (SERVIÇOS TOMADOS)" : "ISSQN PRÓPRIO (SERVIÇOS PRESTADOS)"} ${mesBR(ap)}`, parceiro: "PREFEITURA DE BELO HORIZONTE" };
  }
  const cods = g.itens.map((i) => i.codigo), sub = sem(pasta?.sub || "");
  if (cods.some((c) => COD_PREV.includes(c))) return { tipo: "FOLHA" };   // INSS/DCTFWeb: já entra pelo RH
  if (g.trimestre || cods.some((c) => COD_IRPJ_CSLL.includes(c)) || /IRPJ|CSLL/.test(sub))
    return { ...base, tipo: "AVULSA", grupo: `IRPJCSLL|${ap}`, titulo: `IRPJ E CSLL ${g.trimestre ? `${g.trimestre[0]}º TRIMESTRE/${g.trimestre.slice(2)}` : mesBR(ap)}`, parceiro: "RECEITA FEDERAL" };
  if (/RETID/.test(sub) || (cods.length && cods.every((c) => COD_RETIDO.includes(c))))
    return { ...base, tipo: "AVULSA", grupo: `RETFED|${ap}`, titulo: `TRIBUTOS FEDERAIS RETIDOS DE FORNECEDORES ${mesBR(ap)}`, parceiro: "RECEITA FEDERAL" };
  return { ...base, tipo: "PREVISAO", chave: "IMPOSTO|FEDERAL", grupo: `FEDERAL|${ap}` };
}

// guias do mesmo grupo: a mais nova de cada código de receita (a recalculada substitui a anterior)
export function guiasVigentes(lista) {
  const m = {};
  for (const x of lista) { const k = x.guia.codigo || x.nome; if (!m[k] || String(x.criado) > String(m[k].criado)) m[k] = x; }
  return Object.values(m).sort((a, b) => b.guia.valor - a.guia.valor);
}

// ---------- crítica ----------
const MARCA = "GUIAS DA CONTABILIDADE: ";
export function trocarCritica(atual, texto) {
  const outras = String(atual || "").split(" ‖ ").filter((x) => x && !x.startsWith(MARCA));
  return [texto ? `${MARCA}${texto}`.slice(0, 1200) : null, ...outras].filter(Boolean).join(" ‖ ") || null;
}
const sinal = (d) => `${d > 0 ? "+" : "−"} R$ ${brl(Math.abs(d))}`;
// calc = { valor, txt } do ERP (null quando não há previsão); guias = vigentes do grupo
export function textoCritica({ apuracao, calc, guias, chave, pago }) {
  const total = r2(guias.reduce((a, x) => a + x.guia.valor, 0));
  const partes = [];
  const enc = (g) => { const e = r2((g.multa || 0) + (g.juros || 0)); return e > 0 ? `, com R$ ${brl(e)} de multa/juros por atraso` : ""; };
  if (pago != null && Math.abs(pago - total) > 0.01) partes.push(`conta já paga por R$ ${brl(pago)} e as guias somam R$ ${brl(total)} (${sinal(r2(total - pago))})`);
  if (calc && Math.abs(calc.valor - total) > 1) {
    partes.push(`calculado R$ ${brl(calc.valor)} (${calc.txt}) × contabilidade R$ ${brl(total)} (${sinal(r2(total - calc.valor))})`);
    // no estadual o cálculo (2%) corresponde à guia do regime especial (219-6); as outras não têm previsão
    const princ = chave === "IMPOSTO|ESTADUAL" ? guias.find((x) => x.guia.codigo === "0219-6") : guias.length === 1 ? guias[0] : null;
    for (const x of guias) {
      if (x === princ) { const d = r2(x.guia.valor - calc.valor); if (guias.length > 1 || enc(x.guia)) partes.push(`${x.guia.descricao}: R$ ${brl(x.guia.valor)}${Math.abs(d) > 1 ? ` (${sinal(d)} do calculado${enc(x.guia)})` : " (confere)"}`); }
      else partes.push(`${x.guia.descricao}: R$ ${brl(x.guia.valor)} (${princ ? "sem previsão no ERP" : "parte do total"}${enc(x.guia)})`);
    }
  }
  if (!calc) for (const x of guias) partes.push(`${x.guia.descricao}: R$ ${brl(x.guia.valor)} sem previsão no ERP${enc(x.guia)}`);
  return partes.length ? `apuração ${mesBR(apuracao)} — ${partes.join(" · ")}` : null;
}
