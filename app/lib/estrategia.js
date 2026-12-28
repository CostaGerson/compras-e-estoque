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
  // v1800 — páginas 3 a 8: uma ferramenta por pergunta. "blocos" = tabelas uma embaixo da outra; "registro" = várias linhas por segmento
  { id: "mercado", nome: "Mercado", pergunta: "Quem compra, quem concorre e por que nós?", base: "5 Forças de Porter e SWOT", blocos: [
    { titulo: "5 Forças de Porter", nota: "O lucro de um mercado depende de cinco pressões. Responda à pergunta de cada coluna: marque Alta se isso aperta o seu preço ou a sua margem, Baixa se quase não atrapalha, e escreva o motivo. Muitas Altas = mercado difícil de lucrar.", colunas: [
      ["clientes", "Quem compra", "texto"], ["concorrentes", "Concorrentes", "texto"], ["f_rival", "Concorrência", "nivel"], ["f_novos", "Novos entrantes", "nivel"], ["f_subst", "Substitutos", "nivel"], ["f_cliente", "Poder do cliente", "nivel"], ["f_fornec", "Poder do fornecedor", "nivel"], ["pressao", "Pressão do mercado", "calc"]] },
    { titulo: "SWOT", nota: "Forças e fraquezas são de dentro da empresa; oportunidades e ameaças vêm do mercado.", colunas: [
      ["forcas", "Forças", "texto"], ["fraquezas", "Fraquezas", "texto"], ["oportunidades", "Oportunidades", "texto"], ["ameacas", "Ameaças", "texto"], ["porque", "Por que nós?", "texto"]] }] },
  { id: "viabilidade", nome: "Viabilidade", pergunta: "Quanto precisa vender para se pagar?", base: "Ponto de equilíbrio, payback, VPL e TIR", blocos: [
    { titulo: "Ponto de equilíbrio e retorno", nota: "Usa a meta e a margem da guia Estratégia e os custos da guia Estrutura e custos. VPL e TIR em 5 anos, com o capital de giro devolvido no fim. Não inclui o administrativo geral da empresa nem imposto sobre o lucro.", colunas: [
      ["mc", "Contribuição no ano", "calc"], ["fixo", "Custo fixo no ano", "calc"], ["invest", "Investimento", "calc"], ["giro", "Capital de giro", "num"], ["pe", "Precisa vender por mês", "calc"], ["pepct", "% da meta", "calc"], ["payback", "Payback", "calc"], ["cresc", "Crescimento ao ano", "num"], ["tma", "TMA ao ano", "num"], ["vpl", "VPL", "calc"], ["tir", "TIR ao ano", "calc"], ["parecer", "Parecer", "calc"]] }] },
  { id: "operacao", nome: "Operação", pergunta: "A fábrica dá conta? Onde está o gargalo?", base: "SIPOC e planejamento de capacidade", blocos: [
    { titulo: "Capacidade", nota: "Peças = meta ÷ ticket médio. Deixe o ticket em branco em segmento que não produz peça.", resumo: "capacidade", colunas: [
      ["ticket", "Ticket médio por peça", "num"], ["pecas", "Peças por mês", "calc"], ["terceiros", "Feito fora", "num"], ["fabrica", "Peças na fábrica por mês", "calc"], ["gargalo", "Setor gargalo", "texto"], ["atender", "O que falta para atender", "texto"]] },
    { titulo: "SIPOC", nota: "O caminho do pedido, do fornecedor ao cliente.", colunas: [
      ["s_forn", "Fornecedores", "texto"], ["s_ent", "Entradas", "texto"], ["s_proc", "Processo", "texto"], ["s_sai", "Saídas", "texto"], ["s_cli", "Clientes", "texto"]] }] },
  { id: "metas", nome: "Metas e indicadores", pergunta: "Como sei no meio do ano se vai dar certo?", base: "OKR nas metas e BSC nos indicadores", blocos: [
    { titulo: "Meta de faturamento por trimestre (R$ milhões)", nota: "A soma dos trimestres tem de fechar com a meta da guia Estratégia. O realizado do ano passado vem dos KPIs, só nos canais que eles separam. O vendido deste ano soma os pedidos pelo segmento e pela data de emissão, sem os internos, mais as vendas da loja Nort em Varejo físico.", colunas: [
      ["real26", "Realizado 2026", "calc"], ["t1", "1º trimestre", "num"], ["t2", "2º trimestre", "num"], ["t3", "3º trimestre", "num"], ["t4", "4º trimestre", "num"], ["fecha", "Soma × meta", "calc"], ["real27", "Vendido 2027", "calc"]] },
    { titulo: "OKR · objetivo de cada trimestre", nota: "Uma frase que inspire e diga aonde chegar, sem número. O número fica nos resultados-chave.", colunas: [["o1", "1º trimestre", "texto"], ["o2", "2º trimestre", "texto"], ["o3", "3º trimestre", "texto"], ["o4", "4º trimestre", "texto"]] },
    { titulo: "OKR · resultados-chave", nota: "De 2 a 4 por objetivo, sempre com número de partida e alvo. O andamento é medido todo mês na guia Monitoramento.", registro: "krs" },
    { titulo: "BSC · indicadores", nota: "Os indicadores de saúde do segmento. Tente ter ao menos um em cada perspectiva.", registro: "indicadores" }] },
  { id: "acoes", nome: "Plano de ação", pergunta: "Quem faz o quê, até quando e por quanto?", base: "5W2H", blocos: [
    { titulo: "5W2H", nota: "O valor em Quanto não soma no orçamento: se for custo do segmento, lance também na guia Estrutura e custos.", registro: "acoes" }] },
  { id: "riscos", nome: "Riscos", pergunta: "O que pode dar errado e qual o plano B?", base: "FMEA simplificado", blocos: [
    { titulo: "FMEA", nota: "Notas de 1 a 10. Detecção: 1 = percebo na hora, 10 = só descubro tarde. NPR = gravidade × ocorrência × detecção; comece pelos maiores.", registro: "riscos" }] },
  { id: "monitoramento", nome: "Monitoramento", pergunta: "Estamos no caminho? O que precisa mudar?", base: "PDCA mensal e OKR", blocos: [] },   // v1803 — tela própria (estrategiaPdca.jsx)
];
const SITUACAO = ["Não iniciado", "No caminho", "Em risco", "Concluído"];
// registros: [campo, título, tipo, opções | largura]. Tipos: texto · data · sel · valor (R$) · nota (1 a 10) · calc
export const REGISTROS = {
  // v1803 — resultados-chave do OKR (metas): "hoje" = ponto de partida, "meta" = alvo; o andamento é medido todo mês no Monitoramento
  krs: [["tri", "Trimestre", "sel", ["1º", "2º", "3º", "4º"]], ["nome", "Resultado-chave", "texto"], ["hoje", "Partida", "numero"], ["meta", "Alvo", "numero"], ["medida", "Como medir", "texto"], ["dono", "Dono", "texto"]],
  indicadores: [["persp", "Perspectiva", "sel", ["Financeira", "Clientes", "Processos", "Aprendizado"]], ["nome", "Indicador", "texto"], ["hoje", "Hoje", "texto"], ["meta", "Meta", "texto"], ["prazo", "Prazo", "data"], ["medida", "Como medir", "texto"], ["dono", "Dono", "texto"], ["sit", "Situação", "sel", SITUACAO]],
  acoes: [["oque", "O quê", "texto"], ["porque", "Por quê", "texto"], ["dono", "Quem", "texto"], ["prazo", "Quando", "data"], ["onde", "Onde", "texto"], ["como", "Como", "texto"], ["quanto", "Quanto", "valor"], ["sit", "Situação", "sel", SITUACAO]],
  riscos: [["risco", "O que pode dar errado", "texto"], ["efeito", "Efeito", "texto"], ["causa", "Causa", "texto"], ["s", "Gravidade", "nota"], ["o", "Ocorrência", "nota"], ["d", "Detecção", "nota"], ["npr", "NPR", "calc"], ["planob", "Plano B", "texto"], ["dono", "Dono", "texto"], ["prazo", "Prazo", "data"], ["sit", "Situação", "sel", SITUACAO]],
};
// v1803 — campos que não aparecem na tabela: id (liga a medição e a ação ao mês), pdca = mês do ciclo que criou a ação, feito = dia em que foi concluída
export const OCULTOS = { krs: [["id"]], indicadores: [["id"]], acoes: [["id"], ["pdca", "", "sel", ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"]], ["feito", "", "data"]] };
export const novoId = () => Math.random().toString(36).slice(2, 10);
export const blocosDe = (p) => p.blocos || [{ colunas: p.colunas }];
// v1801 — segmento do pedido: aceita o código ou o nome como vem na solicitação de lançamento
const semAc = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
export function segmentoDe(t) {
  const x = semAc(t); if (!x) return null;
  return (SEGMENTOS.find(([k, n]) => semAc(k) === x || semAc(n) === x) || [{ LICITACOES: "LICITACAO", "E COMMERCE": "VAREJO_ONLINE", ECOMMERCE: "VAREJO_ONLINE" }[x] || null])[0];
}
export const nomeSegmento = (k) => SEGMENTOS.find((s) => s[0] === k)?.[1] || null;
export const COLUNAS = [...new Map(PAGINAS.flatMap((p) => blocosDe(p).flatMap((b) => b.colunas || [])).map((c) => [c[0], c])).values()];
export const LISTAS = COLUNAS.filter((c) => c[2] === "lista").map((c) => c[0]);
export const PERIODO_PADRAO = { infra: "U" };   // M = por mês · U = uma vez no ano
// donos já anotados na folha do Igor (valem até alguém editar o campo)
export const DONO_INICIAL = { B2B: "T", LICITACAO: "I", VAREJO_FISICO: "½ T", VAREJO_ONLINE: "½ T" };

export const campoValido = (seg, col) => SEGMENTOS.some(([k]) => k === seg) && (COLUNAS.some(([k, , t]) => k === col && t !== "calc") || col in REGISTROS || /^pdca(0[1-9]|1[0-2])$/.test(String(col)));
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
  giro: { ler: lerValor, fmt: fmtValor, dica: "R$", erro: "Capital de giro: digite só o valor em R$." },
  ticket: { ler: lerValor, fmt: fmtValor, dica: "R$", erro: "Ticket médio: digite só o valor em R$." },
  ...Object.fromEntries([["cresc", "Crescimento", "Ex.: 10%"], ["tma", "TMA", "Ex.: 25%"], ["terceiros", "Feito fora", "Ex.: 20%"]].map(([k, t, dica]) => [k, { ler: lerPct, fmt: (n) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`, dica, erro: `${t}: digite um percentual de 0 a 100.` }])),
  ...Object.fromEntries([1, 2, 3, 4].map((t) => [`t${t}`, { ler: lerMeta, fmt: fmtMeta, dica: "Ex.: 0,5", erro: "Meta do trimestre: digite em milhões de reais (ex.: 0,5)." }])),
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


/* ---------- v1800 — níveis, registros e contas das páginas 3 a 8 ---------- */
export const NIVEIS = ["", "Baixa", "Média", "Alta"];
export const FORCAS = ["f_rival", "f_novos", "f_subst", "f_cliente", "f_fornec"];
export const NIVEL_COLS = COLUNAS.filter((c) => c[2] === "nivel").map((c) => c[0]);
export function lerNivel(t) { let x; try { x = JSON.parse(t || "{}"); } catch { x = {}; } return { n: [1, 2, 3].includes(Number(x?.n)) ? Number(x.n) : 0, t: String(x?.t ?? "").slice(0, 2000) }; }
export function lerRegistros(col, t) {
  let l; try { l = JSON.parse(t || "[]"); } catch { return []; }
  return (Array.isArray(l) ? l : []).slice(0, 60).map((x, i) => Object.fromEntries([...REGISTROS[col].filter((c) => c[2] !== "calc"), ...(OCULTOS[col] || [])].map(([k, , tipo, op]) => {
    if (k === "id") return [k, String(x?.id || `x${i}`).replace(/\W/g, "").slice(0, 20)];
    const v = String(x?.[k] ?? "").slice(0, 1000);
    return [k, tipo === "sel" ? (op.includes(v) ? v : "") : tipo === "nota" ? (/^([1-9]|10)$/.test(v) ? v : "") : tipo === "data" ? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "") : v];
  })));
}
export const registrosOk = (col, t) => !lerRegistros(col, t).some((x) => REGISTROS[col].some(([k, , tipo]) => tipo === "valor" && valorRuim(x[k])));
export const nprDe = (x) => (x.s && x.o && x.d ? Number(x.s) * Number(x.o) * Number(x.d) : null);

export const ANOS_VPL = 5;
const num = (vals, seg, c) => NUMERICAS[c].ler(vals[`${seg}|${c}`]);
export function fluxoDe({ mc, fixo, invest, giro, cresc }) { return [-(invest + giro), ...Array.from({ length: ANOS_VPL }, (_, i) => mc * (1 + cresc) ** i - fixo + (i === ANOS_VPL - 1 ? giro : 0))]; }
export const vplDe = (fluxo, taxa) => fluxo.reduce((s, v, i) => s + v / (1 + taxa) ** i, 0);
// TIR por bissecção; sem investimento ou sem retorno não existe
export function tirDe(fluxo) {
  if (!(fluxo[0] < 0) || !fluxo.slice(1).some((v) => v > 0)) return null;
  let a = -0.99, b = 1; while (vplDe(fluxo, b) > 0) { b *= 2; if (b > 1e6) return null; }
  if (vplDe(fluxo, a) < 0) return null;
  for (let i = 0; i < 200; i++) { const m = (a + b) / 2; if (vplDe(fluxo, m) > 0) a = m; else b = m; }
  return (a + b) / 2;
}
export function viabilidade(vals, seg) {
  const meta = num(vals, seg, "meta"), mg = num(vals, seg, "margem"), tma = num(vals, seg, "tma"), giro = num(vals, seg, "giro") || 0, cresc = (num(vals, seg, "cresc") || 0) / 100;
  const cs = LISTAS.map((c) => somaLista(vals[`${seg}|${c}`])), fixo = cs.reduce((s, x) => s + x.mes, 0) * 12, invest = cs.reduce((s, x) => s + x.unico, 0);
  const mc = meta === null || mg === null ? null : meta * 1e6 * mg / 100, sobra = mc === null ? null : mc - fixo, pe = mg ? fixo / (mg / 100) : null, pepct = pe !== null && meta ? pe / (meta * 1e6) : null;
  const total = invest + giro, fluxo = mc === null ? null : fluxoDe({ mc, fixo, invest, giro, cresc });
  const payback = sobra === null || !total ? null : sobra <= 0 ? Infinity : total / (sobra / 12);
  const falta = [meta === null && "meta", mg === null && "margem", !fixo && !total && "custos", tma === null && "TMA"].filter(Boolean);
  const vpl = fluxo && tma !== null ? vplDe(fluxo, tma / 100) : null;
  const parecer = sobra !== null && (fixo || total) && sobra <= 0 ? ["Não se paga", "ruim"] : falta.length ? [`Falta ${falta.join(", ")}`, "neutro"] : vpl < 0 ? ["Não cobre a TMA", "ruim"] : pepct > 0.8 ? ["Apertado", "medio"] : ["Viável", "bom"];
  return { meta, mc, fixo, invest, giro, sobra, pe, pepct, payback, vpl, tir: fluxo && total ? tirDe(fluxo) : null, tma, parecer };
}
export function capacidadeDe(vals, seg) {
  const meta = num(vals, seg, "meta"), tk = num(vals, seg, "ticket"), fora = num(vals, seg, "terceiros") || 0;
  const pecas = meta && tk ? meta * 1e6 / tk / 12 : null;
  return { pecas, fabrica: pecas === null ? null : pecas * (1 - fora / 100) };
}
export function pressaoDe(vals, seg) { const l = FORCAS.map((c) => lerNivel(vals[`${seg}|${c}`]).n).filter(Boolean); return { n: l.length, media: l.length ? l.reduce((a, b) => a + b, 0) / l.length : null }; }
export function trimestresDe(vals, seg) { const l = [1, 2, 3, 4].map((t) => num(vals, seg, `t${t}`)), soma = l.reduce((a, b) => a + (b || 0), 0), meta = num(vals, seg, "meta"); return { algum: l.some((x) => x !== null), soma, dif: meta === null ? null : Math.round((soma - meta) * 1e6) / 1e6 }; }
// canais que os KPIs do ERP já separam
export const CANAL_KPI = { B2B: "B2B", LICITACAO: "LICITAÇÕES", VAREJO_ONLINE: "DIGITAL" };
