// KPIs da Meridian: vendas, faturamento (R$ e peças), peças produzidas e receita por canal.
// Hoje os números são lançados à mão ou importados do Excel; cada campo vira cálculo automático
// conforme o módulo dono dele nascer (pedidos → vendas; NF de saída → faturamento; cobranças → receita).
import { gerencial, tipoDe } from "@/lib/acesso";
import { prisma } from "@/lib/prisma";
import { KPI_MESES, KPI_RECEITAS, KPI_ANOS, SEGMENTOS_PADRAO } from "@/lib/kpiSeed";
import { VENDAS_CLIENTES_2026 } from "@/lib/kpiClientes2026";

export const MESES_NOME = ["JAN", "FEV", "MAR", "ABR", "MAIO", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
export { SEGMENTOS_PADRAO };

// cores do gráfico de canais — ordem validada para daltonismo (não troque a ordem sem revalidar)
export const CORES_SEGMENTO = ["#2E7CD6", "#FF6B1A", "#0E9384", "#C08401", "#DD2590"];

// Qualquer usuário ativo vê os KPIs; só master/FINANCEIRO lança ou corrige números.
export async function usuarioAtivo(id) {
  const uid = Number(id);
  if (!uid) return null;
  const u = await prisma.usuario.findUnique({
    where: { id: uid },
    select: { id: true, nome: true, sobrenome: true, isMaster: true, setor: true, ativo: true, diretoria: true },
  });
  return u && u.ativo ? u : null;
}
// v170 — lança KPI e metas: master e diretoria
export const ehMaster = (u) => gerencial(u);
// v167 — enxerga valores (master ou diretoria)
export const veValores = (u) => gerencial(u) || tipoDe(u) === "COMERCIAL";
// KPIs que cada tipo enxerga na Gestão
export function kpisDoTipo(u) {
  if (gerencial(u)) return null;   // todos
  const t = tipoDe(u);
  if (t === "COMERCIAL") return ["vendasValor", "vendasPecas", "faturamentoValor", "ticketMedio"];
  if (t === "PRODUCAO") return ["pecasFaturadas", "vendasPecas"];
  return [];
}
export const negadoKpi = (msg = "Acesso negado.") => Response.json({ error: msg }, { status: 403 });

const n = (v) => (v === null || v === undefined ? null : Number(v));
const soma = (l) => l.reduce((s, v) => s + (v || 0), 0);
const div = (a, b) => (b ? a / b : null);

// Carrega os números das planilhas na primeira vez (não sobrescreve nada depois).
// Peças vendidas 2026 (histórico): relatório "Posição Geral de Vendas" 01/01–30/09/2026,
// só vendedores IGOR, GERSON e PEDRO, por mês de EMISSÃO do pedido. Mexe só em vendasPecas.
// Fora: JS TÊXTIL e FONTESLOG — remessas, não vendas; ANAC — vendas de 2025 (v1719). Ranking por cliente em lib/kpiClientes2026.js.
export const PECAS_VENDIDAS_2026 = { 1: 4596, 2: 2130, 3: 6644, 4: 5874, 5: 6895, 6: 10430, 7: 16462, 8: 12316, 9: 12853 };
const CHAVE_PECAS_2026 = "AJUSTE|kpi-pecas-vendidas-2026-v1719";
export async function importarPecasVendidas2026() {
  const ja = await prisma.finConfig.findUnique({ where: { chave: CHAVE_PECAS_2026 } }).catch(() => null);
  if (ja) return false;
  for (const [mes, pecas] of Object.entries(PECAS_VENDIDAS_2026)) {
    await prisma.kpiMes.upsert({
      where: { ano_mes: { ano: 2026, mes: Number(mes) } },
      create: { ano: 2026, mes: Number(mes), vendasPecas: pecas, atualizadoPorNome: "RELATÓRIO DE VENDAS 2026" },
      update: { vendasPecas: pecas },
    });
  }
  await prisma.kpiVendaCliente.deleteMany({ where: { ano: 2026, origem: "HISTORICO" } });   // inclui o "entregues" da v101, que saiu
  const data = [
    ...VENDAS_CLIENTES_2026.map(([mes, cliente, pecas]) => ({ ano: 2026, mes, kpi: "vendasPecas", cliente, pecas })),
    ...VENDAS_CLIENTES_2026.map(([mes, cliente, pecas, valor]) => ({ ano: 2026, mes, kpi: "vendasValor", cliente, pecas, valor })),
  ].map((x) => ({ ...x, origem: "HISTORICO" }));
  await prisma.kpiVendaCliente.createMany({ data, skipDuplicates: true });
  await prisma.finConfig.upsert({
    where: { chave: CHAVE_PECAS_2026 },
    create: { chave: CHAVE_PECAS_2026, valor: new Date().toISOString() },
    update: { valor: new Date().toISOString() },
  });
  return true;
}

// Top 10 por cliente de cada KPI no mês.
// vendas (peças e R$): tabela KpiVendaCliente (histórico do relatório de vendas);
// receita: planilha de recebimentos; faturamento: NFs de saída do mês (sem remessa, devolução e retorno) —
// ainda sem NFs classificadas, o menu avisa. Peças produzidas não tem ranking até existir o chão de fábrica.
export const KPIS_RANKING = {
  vendasPecas: { unidade: "peças", fonte: "Pedidos emitidos no mês" },
  vendasValor: { unidade: "R$", fonte: "Pedidos emitidos no mês" },
  faturamentoValor: { unidade: "R$", fonte: "NFs de saída emitidas no mês", vazio: "Ainda não há NFs de saída classificadas neste mês." },
  receitaValor: { unidade: "R$", fonte: "Recebimentos do mês (análise financeira); antecipações abertas por cliente; mês sem planilha: contas a receber baixadas no mês" },
};
const NAO_VENDA = /REMESSA|DEVOLU|RETORNO/;
export async function rankingClientes(ano, mes, kpi = "vendasPecas", limite = 10, acumulado = false) {
  const cfg = KPIS_RANKING[kpi];
  if (!cfg) return { error: "KPI inválido." };
  const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
  let mapa = new Map(), lidos = 0;
  const docs = new Map();   // v647 — CNPJ de cada nome (quando a fonte traz), para achar o grupo
  const nomeDoc = new Map();   // v1717 — CNPJ → nome usado no ranking de receita
  const somar = (nome, v, cnpj) => { lidos++; const k = String(nome || "NÃO IDENTIFICADO").trim().toUpperCase() || "NÃO IDENTIFICADO"; mapa.set(k, (mapa.get(k) || 0) + Number(v || 0)); if (cnpj) docs.set(k, String(cnpj).replace(/\D/g, "")); };
  // v1715 — acumulado: soma os clientes de janeiro até o mês (cada mês na fonte dele)
  const mesesSem = [];
  for (const m of acumulado ? [...Array(mes)].map((_, i) => i + 1) : [mes]) {
    const antes = lidos;
    if (kpi === "faturamentoValor") {
      // v674 — NFs de saída de venda do Movimento fiscal (mesma base do card) · v1723 — em qualquer mês que tenha nota lá;
      //   sem nota no Movimento fiscal, as NFs de saída importadas (base antiga)
      const fx = await (await import("@/lib/kpiAuto")).rankingFaturamentoNfs(ano, m, true);
      for (const x of fx) somar(x.cliente, x.v, x.cnpj);
      if (!fx.length) {
        const de = new Date(Date.UTC(ano, m - 1, 1)), ate = new Date(Date.UTC(ano, m, 1));
        const nfs = await prisma.finNfSaida.findMany({ where: { emissao: { gte: de, lt: ate } }, select: { destNome: true, destCnpj: true, valor: true, natureza: true } });
        for (const n of nfs) if (!NAO_VENDA.test(n.natureza || "")) somar(n.destNome, n.valor, n.destCnpj);
      }
    } else if (kpi === "receitaValor") {
      const comp = `${ano}-${String(m).padStart(2, "0")}`;
      // v1717 — antecipação aberta nos clientes dos títulos antecipados (não no banco); o mesmo CNPJ soma numa linha só
      const { recebidosPorCliente } = await import("@/lib/finRecebimentos");
      for (const x of await recebidosPorCliente(comp)) {
        const dg = String(x.cnpj || "").replace(/\D/g, "");
        if (dg && x.cliente && !nomeDoc.has(dg)) nomeDoc.set(dg, x.cliente);
        somar(nomeDoc.get(dg) || x.cliente, x.v, dg || null);
      }
      // v1723 — mês sem a planilha de recebimentos importada: contas a receber baixadas no mês (descontadas entram na data do contrato)
      if (lidos === antes) {
        const de = new Date(Date.UTC(ano, m - 1, 1)), ate = new Date(Date.UTC(ano, m, 1));
        const ts = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: "PAGO", dataPagamento: { gte: de, lt: ate } }, select: { parceiro: true, documento: true, valor: true, valorPago: true } });
        for (const t of ts) {
          if (/AZUL\s+CAPITAL|LA\s+ROSSI/i.test(t.parceiro || "")) continue;   // empréstimo, não receita
          const dg = String(t.documento || "").replace(/\D/g, "");
          if (dg && t.parceiro && !nomeDoc.has(dg)) nomeDoc.set(dg, t.parceiro);
          somar(nomeDoc.get(dg) || t.parceiro, Number(t.valorPago ?? t.valor), dg || null);
        }
      }
    } else if ((await import("@/lib/kpiAuto")).ehMesAuto(ano, m) || (ano === 2026 && m === 10)) {   // v1719 — OUT/2026 também: o relatório antigo vai só até setembro · v618 — vendas por cliente dos pedidos lançados
      for (const x of await (await import("@/lib/kpiAuto")).rankingVendasPedidos(ano, m, kpi)) somar(x.cliente, x.v, x.cnpj);
      if (ano === 2026 && m === 10) {   // v1775 — vendas do KM que não viraram pedido aqui (se o pedido for criado depois, não soma de novo)
        const { VENDAS_KM_OUT_2026: fora } = await import("@/lib/kpiClientes2026");
        const ja = new Set((await prisma.pedidoVenda.findMany({ where: { numero: { in: fora.map((x) => x[0]) } }, select: { numero: true } })).map((x) => x.numero));
        for (const [numero, cliente, cnpj, pecas, valor] of fora) if (!ja.has(numero)) somar(cliente, cfg.unidade === "R$" ? valor : pecas, cnpj);
      }
    } else {
      const l = await prisma.kpiVendaCliente.findMany({ where: { ano, mes: m, kpi } });
      for (const x of l) somar(x.cliente, cfg.unidade === "R$" ? x.valor : x.pecas);
    }
    if (lidos === antes) mesesSem.push(m);
  }
  const arred = (v) => (cfg.unidade === "R$" ? r2(v) : Math.round(v));
  const porCliente = [...mapa.entries()].map(([cliente, v]) => ({ cliente, valor: arred(v) })).filter((x) => x.valor > 0);
  // v675 — colocação de cada cliente como se estivesse fora do grupo (ranking só de clientes)
  [...porCliente].sort((a, b) => b.valor - a.valor || a.cliente.localeCompare(b.cliente)).forEach((x, i) => { x.posicao = i + 1; });
  // v647 — clientes de um grupo entram juntos na ordenação (o grupo abre a posição de cada cliente)
  const grupos = await prisma.clienteGrupo.findMany({ include: { clientes: { select: { razaoSocial: true, nomeFantasia: true, cnpj: true } } } }).catch(() => []);
  const nz = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const porNome = new Map(), porDoc = new Map();
  for (const g of grupos) {
    if (g.cnpj) porDoc.set(g.cnpj, g);
    for (const c of g.clientes) { if (c.cnpj) porDoc.set(String(c.cnpj).replace(/\D/g, ""), g); for (const n of [c.razaoSocial, c.nomeFantasia]) if (nz(n)) porNome.set(nz(n), g); }
  }
  const agr = new Map(); const soltos = [];
  for (const x of porCliente) {
    const g = porDoc.get(docs.get(x.cliente)) || porNome.get(nz(x.cliente));
    if (!g) { soltos.push(x); continue; }
    const e = agr.get(g.id) || { cliente: g.nome, grupo: true, grupoId: g.id, valor: 0, membros: [] };
    e.valor += x.valor; e.membros.push(x); agr.set(g.id, e);
  }
  const lista = [...soltos, ...[...agr.values()].map((e) => ({ ...e, valor: arred(e.valor), membros: e.membros.sort((a, b) => b.valor - a.valor) }))]
    .sort((a, b) => b.valor - a.valor || a.cliente.localeCompare(b.cliente));
  const total = r2(lista.reduce((s, x) => s + x.valor, 0));
  return { ano, mes, acumulado, mesesSem: acumulado ? mesesSem : [], kpi, unidade: cfg.unidade, fonte: cfg.fonte, vazio: cfg.vazio || null, total, clientes: porCliente.length, top: lista.slice(0, limite) };
}

export async function garantirKpis() {
  const ja = await prisma.kpiMes.count();
  if (ja > 0) { await importarPecasVendidas2026().catch(() => null); return false; }
  await prisma.kpiMes.createMany({ data: KPI_MESES, skipDuplicates: true });
  await prisma.kpiReceita.createMany({ data: KPI_RECEITAS, skipDuplicates: true });
  for (const a of KPI_ANOS) await prisma.kpiAno.upsert({ where: { ano: a.ano }, create: a, update: {} });
  await importarPecasVendidas2026().catch(() => null);
  return true;
}

// Meses decorridos e restantes do ano (base do MtG — "quanto por mês falta para bater a meta").
export function calendario(ano, hoje = new Date()) {
  const anoHoje = hoje.getFullYear();
  if (ano < anoHoje) return { decorridos: 12, restantes: 0, fechado: true };
  if (ano > anoHoje) return { decorridos: 0, restantes: 12, fechado: false };
  const fim = new Date(Date.UTC(ano, 11, 31));
  const dias = Math.max(0, Math.round((fim - hoje) / 86400000));
  return { decorridos: hoje.getMonth() + 1, restantes: Math.max(1, Math.round(dias / 30)), fechado: false };
}

// v212 — receita realizada vem da DRE (lançamentos do extrato nas contas do grupo Receita).
// Mês sem lançamento no financeiro (ex.: anos antigos) usa a receita lançada à mão no KPI.
// v235 — canal de cada conta de receita da DRE (o que não é venda de canal vai para OUTROS)
export const CANAL_CONTA = {
  1111000: "B2B", 1112000: "B2B", 1116000: "B2B", 1118000: "B2B",   // uniformes, matéria-prima, facção, antecipação de duplicatas
  1115000: "LICITAÇÕES", 1114000: "AGENCIADA", 1113000: "DIGITAL",
  1121000: "PATRIMONIO", 1210000: "PATRIMONIO", 1220000: "PATRIMONIO",
};
// receita realizada do mês pela DRE (total e por canal); só meses com lançamentos importados
export async function receitaDaDre(ano) {
  const { mapaDeContas } = await import("@/lib/finDre");
  const contas = (await mapaDeContas()).filter((c) => c.grupo === "RECEITA");
  const ids = contas.map((c) => c.id), codDe = Object.fromEntries(contas.map((c) => [c.id, Number(c.codigo)]));
  const where = { competencia: { startsWith: `${ano}-` }, desmembrado: false, substituido: false };
  const [todos, rec] = await Promise.all([
    prisma.finLancamento.groupBy({ by: ["competencia"], where, _count: { _all: true } }),
    ids.length ? prisma.finLancamento.groupBy({ by: ["competencia", "contaId"], where: { ...where, contaId: { in: ids } }, _sum: { valor: true } }) : [],
  ]);
  const tot = {}, canais = {};
  const r2 = (v) => Math.round(v * 100) / 100;
  for (const t of todos) {
    const m = Number(t.competencia.slice(5, 7));
    const ls = rec.filter((y) => y.competencia === t.competencia);
    tot[m] = r2(ls.reduce((s, x) => s + Number(x._sum?.valor || 0), 0));
    const c = {};
    for (const x of ls) { const k = CANAL_CONTA[codDe[x.contaId]] || "OUTROS"; c[k] = r2((c[k] || 0) + Number(x._sum?.valor || 0)); }
    for (const k of Object.keys(c)) if (!c[k]) delete c[k];
    canais[m] = c;
  }
  return { tot, canais };
}

async function dadosDoAno(ano) {
  { const { sincronizarPecasKpi } = await import("@/lib/opAnalise"); await sincronizarPecasKpi(ano).catch(() => null); }   // v278 — peças = análise da expedição
  const { kpiAutomatico, aplicarAutomatico } = await import("@/lib/kpiAuto");   // v618 — vendas, faturamento e peças pelo sistema
  const [meses0, receitas, metaAno, dre, auto] = await Promise.all([
    prisma.kpiMes.findMany({ where: { ano }, orderBy: { mes: "asc" } }),
    prisma.kpiReceita.findMany({ where: { ano }, orderBy: [{ mes: "asc" }, { segmento: "asc" }] }),
    prisma.kpiAno.findUnique({ where: { ano } }),
    receitaDaDre(ano).catch(() => ({ tot: {}, canais: {} })),
    kpiAutomatico(ano).catch((e) => { console.log("kpi/auto:", e.message); return {}; }),
  ]);
  const meses = aplicarAutomatico(ano, meses0, auto);
  return { meses, receitas, metaAno, dre: dre.tot || {}, dreCanais: dre.canais || {}, auto };
}

// Relatório completo do ano, no formato da planilha (com o ano anterior ao lado).
export async function relatorio(ano) {
  const [cur, ant] = await Promise.all([dadosDoAno(ano), dadosDoAno(ano - 1)]);
  const cal = calendario(ano);

  const porMes = (ds) => { const m = {}; ds.meses.forEach((x) => (m[x.mes] = x)); return m; };
  const recPorMes = (ds) => {
    const m = {};
    ds.receitas.forEach((r) => { (m[r.mes] = m[r.mes] || {})[r.segmento] = Number(r.valor); });
    return m;
  };
  // v235 — mês com DRE: a receita por canal vem da DRE (contas de receita); sem DRE, o lançamento manual
  const C = porMes(cur), A = porMes(ant), RC = recPorMes(cur), RA = recPorMes(ant);

  const dreSeg = [cur, ant].flatMap((ds) => Object.values(ds.dreCanais || {}).flatMap((c) => Object.keys(c)));
  const segmentos = [...new Set([...SEGMENTOS_PADRAO, ...cur.receitas.map((r) => r.segmento), ...ant.receitas.map((r) => r.segmento), ...dreSeg])];

  let acVendas = 0, acVendasAnt = 0, acFat = 0, acFatAnt = 0;
  const linhas = MESES_NOME.map((nome, i) => {
    const mes = i + 1;
    const c = C[mes] || {}, a = A[mes] || {};
    const vAtual = n(c.vendasValor), vAnt = n(a.vendasValor);
    const fAtual = n(c.faturamentoValor), fAnt = n(a.faturamentoValor);
    acVendas += vAtual || 0; acVendasAnt += vAnt || 0;
    acFat += fAtual || 0; acFatAnt += fAnt || 0;
    const rc = RC[mes] || {}, ra = RA[mes] || {};
    const rcMan = soma(Object.values(rc)), raMan = soma(Object.values(ra));
    const rcTot = cur.dre[mes] ?? rcMan, raTot = ant.dre[mes] ?? raMan;   // v212: realizado = DRE
    return {
      mes, nome,
      vendas: { atual: vAtual, anterior: vAnt, pecas: n(c.vendasPecas), mom: div(vAtual, vAnt), acumulado: div(acVendas, acVendasAnt) },
      // Enquanto o chão de fábrica não existe, as peças produzidas são as mesmas da planilha
      // ("Peças Faturadas"). Assim que o mês tiver número próprio, ele manda.
      // v216 — peças produzidas = peças faturadas (um indicador só)
      producao: { pecas: n(c.pecasFaturadas), proprio: false, meta: n(c.metaFaturamentoPecas) },
      faturamento: {
        atual: fAtual, anterior: fAnt, pecas: n(c.pecasFaturadas), pecasAnterior: n(a.pecasFaturadas),
        metaValor: n(c.metaFaturamentoValor), metaPecas: n(c.metaFaturamentoPecas),
        mom: div(fAtual, fAnt), acumulado: div(acFat, acFatAnt),
        semNota: Array.isArray(c.semNota) && c.semNota.length ? c.semNota : null,   // v1440 — pedidos faturados sem NF que entram no mês
      },
      receita: { segmentos: cur.dre[mes] != null ? cur.dreCanais[mes] || {} : rc, segmentosManual: rc, total: rcTot || null, anterior: raTot || null, pop: div(rcTot, raTot),
        fonte: cur.dre[mes] != null ? "DRE" : rcMan ? "MANUAL" : null, manual: rcMan || null },
      metaVendasValor: n(c.metaVendasValor), metaReceitaValor: n(c.metaReceitaValor), metaVendasPecas: n(c.metaVendasPecas),
      auto: !!c.automatico,   // v618 — vendas/faturamento/peças calculados pelo sistema
      observacao: c.observacao || null,
    };
  });

  const T = [0, 1, 2, 3].map((t) => {
    const ls = linhas.slice(t * 3, t * 3 + 3);
    const sv = soma(ls.map((l) => l.vendas.atual)), svA = soma(ls.map((l) => l.vendas.anterior));
    const sf = soma(ls.map((l) => l.faturamento.atual)), sfA = soma(ls.map((l) => l.faturamento.anterior));
    return {
      nome: `T${t + 1}`,
      vendas: { atual: sv, anterior: svA, mom: div(sv, svA) },
      faturamento: {
        atual: sf, anterior: sfA, mom: div(sf, sfA),
        pecas: soma(ls.map((l) => l.faturamento.pecas)),
        metaValor: soma(ls.map((l) => l.faturamento.metaValor)),
        metaPecas: soma(ls.map((l) => l.faturamento.metaPecas)),
      },
      receita: { total: soma(ls.map((l) => l.receita.total)) },
    };
  });

  // "SEM NOTA": valor do ano que não pertence a nenhum mês (como na planilha)
  const semNota = { vendas: n(cur.metaAno?.semNotaVendas) || 0, faturamento: n(cur.metaAno?.semNotaFaturamento) || 0 };
  const totVendas = soma(linhas.map((l) => l.vendas.atual)) + semNota.vendas;
  const totFat = soma(linhas.map((l) => l.faturamento.atual)) + semNota.faturamento;
  const totPecas = soma(linhas.map((l) => l.faturamento.pecas));
  const totProd = soma(linhas.map((l) => l.producao.pecas));
  const totReceita = soma(linhas.map((l) => l.receita.total));
  // médias dividem pelos MESES COM NÚMERO LANÇADO, não pelos meses do calendário
  const baseDe = (f) => linhas.filter((l) => f(l) !== null && f(l) !== undefined).length;
  const bases = {
    vendas: baseDe((l) => l.vendas.atual),
    faturamento: baseDe((l) => l.faturamento.atual),
    pecasFaturadas: baseDe((l) => l.faturamento.pecas),
    pecasProduzidas: baseDe((l) => l.producao.pecas),
    receita: baseDe((l) => l.receita.total),
  };
  const media = (total, b) => (b ? total / b : null);

  const metas = {
    vendas: n(cur.metaAno?.metaVendas),
    faturamento: n(cur.metaAno?.metaFaturamento),
    receita: n(cur.metaAno?.metaReceita),
    pecasFaturadas: n(cur.metaAno?.metaPecasFaturadas),
    vendasPecas: n(cur.metaAno?.metaVendasPecas),
    ticketMedio: n(cur.metaAno?.metaTicketMedio),
    pecasProduzidas: n(cur.metaAno?.metaPecasProduzidas),
    margem: n(cur.metaAno?.metaMargem),
  };
  const gapMtg = (meta, realizado) => {
    if (!meta) return { gap: null, mtg: null };
    const gap = meta - realizado;
    return { gap, mtg: cal.restantes ? gap / cal.restantes : null };
  };

  return {
    ano, anoAnterior: ano - 1, segmentos, calendario: cal, semNota,
    linhas, trimestres: T,
    totais: { vendas: totVendas, faturamento: totFat, pecasFaturadas: totPecas, pecasProduzidas: totProd, receita: totReceita },
    mediaMensal: {
      vendas: media(totVendas, bases.vendas),
      faturamento: media(totFat, bases.faturamento),
      pecasFaturadas: media(totPecas, bases.pecasFaturadas),
      pecasProduzidas: media(totProd, bases.pecasProduzidas),
      receita: media(totReceita, bases.receita),
      bases,
      base: bases.faturamento,   // compatibilidade
    },
    ticketMedio: div(totFat, totPecas),
    metas,
    gap: {
      vendas: gapMtg(metas.vendas, totVendas),
      faturamento: gapMtg(metas.faturamento, totFat),
      receita: gapMtg(metas.receita, totReceita),
    },
  };
}

// Meta do mês: a lançada; se não houver, a do ano dividida por 12.
const metaMes = (mensal, anual) => (mensal != null ? mensal : anual != null ? anual / 12 : null);

// Painel da guia Gestão: os 5 KPIs do mês (contra a meta) + os indicadores do ano.
export async function painel(ano, mes) {
  const r = await relatorio(ano);
  const l = r.linhas[mes - 1] || r.linhas[0];
  const serie = (f) => r.linhas.map(f);
  const tkt = (x) => (x.faturamento.atual && x.faturamento.pecas ? x.faturamento.atual / x.faturamento.pecas : null);
  const metaTicket = (x) => {
    if (r.metas.ticketMedio != null) return r.metas.ticketMedio;
    const f = metaMes(x.faturamento.metaValor, r.metas.faturamento), p = metaMes(x.faturamento.metaPecas, r.metas.pecasFaturadas);
    return f && p ? f / p : null;
  };

  const kpis = [
    {
      auto: l.auto,   // v674 — calculado pelo sistema (selo "automático" no card)
      chave: "vendasValor", rotulo: "Vendas", unidade: "R$",
      valor: l.vendas.atual, meta: metaMes(l.metaVendasValor, r.metas.vendas),
      serie: serie((x) => x.vendas.atual), metaSerie: serie((x) => metaMes(x.metaVendasValor, r.metas.vendas)),
      fonte: l.auto ? "Pedidos lançados no mês (sem internos e cancelados)" : "Lançamento manual — virá dos pedidos lançados no mês",
    },
    {
      auto: l.auto, chave: "vendasPecas", rotulo: "Vendas", unidade: "peças",
      // v213: meta própria de vendas em peças (METAS); sem ela, a de peças faturadas (regra antiga)
      valor: l.vendas.pecas, meta: metaMes(l.metaVendasPecas, r.metas.vendasPecas) ?? l.faturamento.metaPecas,
      serie: serie((x) => x.vendas.pecas), metaSerie: serie((x) => metaMes(x.metaVendasPecas, r.metas.vendasPecas) ?? x.faturamento.metaPecas),
      fonte: l.auto ? "Peças dos pedidos lançados no mês (sem internos, cancelados e serviços)" : "Lançamento manual — virá dos pedidos lançados no mês",
    },
    {
      auto: l.auto, chave: "faturamentoValor", rotulo: "Faturamento", unidade: "R$",
      valor: l.faturamento.atual, meta: metaMes(l.faturamento.metaValor, r.metas.faturamento),
      serie: serie((x) => x.faturamento.atual), metaSerie: serie((x) => metaMes(x.faturamento.metaValor, r.metas.faturamento)),
      fonte: l.auto ? "NFs de venda emitidas no mês + pedidos faturados sem nota" : "Lançamento manual — virá das NFs de saída emitidas",
      semNota: l.faturamento.semNota,
    },
    {
      // v214 — ticket médio do mês = faturamento ÷ peças faturadas; meta = a de METAS (ano), ou a implícita nas metas do mês
      auto: l.auto, chave: "ticketMedio", rotulo: "Ticket médio", unidade: "R$",
      valor: tkt(l), meta: metaTicket(l),
      serie: serie(tkt), metaSerie: serie(metaTicket),
      fonte: "Faturamento ÷ peças faturadas do mês",
    },
    {
      auto: l.auto, chave: "pecasFaturadas", rotulo: "Peças faturadas", unidade: "peças",
      valor: l.faturamento.pecas, meta: metaMes(l.faturamento.metaPecas, r.metas.pecasFaturadas),
      serie: serie((x) => x.faturamento.pecas), metaSerie: serie((x) => metaMes(x.faturamento.metaPecas, r.metas.pecasFaturadas)),
      fonte: l.auto ? "Peças das NFs de venda do mês (CFOP de venda) + pedidos faturados sem nota (peças produzidas = faturadas)" : "Lançamento manual (peças produzidas = faturadas) — virá das NFs de saída",
      semNota: l.faturamento.semNota,
    },
    {
      auto: l.receita.fonte === "DRE", fontes: serie((x) => x.receita.fonte), chave: "receitaValor", rotulo: "Receita", unidade: "R$",
      valor: l.receita.total, meta: metaMes(l.metaReceitaValor, r.metas.receita),
      serie: serie((x) => x.receita.total), metaSerie: serie((x) => metaMes(x.metaReceitaValor, r.metas.receita)),
      fonte: l.receita.fonte === "MANUAL" ? "Lançamento manual (mês ainda sem DRE)" : l.receita.fonte == null ? "Vem sozinha da DRE quando o extrato do mês for importado" : "DRE da análise financeira (contas do grupo Receita)",
    },
  ];

  // v1714 — meta do ANO de cada card = a gravada em METAS. Não é a soma das metas mensais: os meses fechados
  // guardam a meta antiga, e ela não acompanha uma meta do ano revista. Sem meta anual gravada, vale a soma dos meses.
  const M = r.metas;
  const anuais = {
    vendasValor: M.vendas, vendasPecas: M.vendasPecas ?? M.pecasFaturadas, faturamentoValor: M.faturamento,
    pecasFaturadas: M.pecasFaturadas, receitaValor: M.receita,
    ticketMedio: M.ticketMedio ?? div(M.faturamento, M.pecasFaturadas),
  };
  for (const k of kpis) {
    const ms = k.metaSerie.filter((x) => x != null);
    k.metaAno = anuais[k.chave] ?? (k.chave !== "ticketMedio" && ms.length ? soma(ms) : null);
  }

  const canais = r.segmentos
    .map((s, i) => ({ segmento: s, valor: l.receita.segmentos[s] || 0, cor: CORES_SEGMENTO[i % CORES_SEGMENTO.length] }))
    .filter((c) => c.valor > 0 || r.segmentos.length <= 5);

  const ant = await relatorio(ano - 1).catch(() => null);
  const variacao = (a, b) => (b ? a / b - 1 : null);

  return {
    ano, mes, nomeMes: MESES_NOME[mes - 1], kpis, canais,
    canaisMeses: r.linhas.map((x) => x.receita.segmentos || {}),   // v1776 — por canal também no "Ano até aqui"
    receitaMes: l.receita.total,
    anuais: {
      ticketMedio: r.ticketMedio,
      mediaPecasFaturadas: r.mediaMensal.pecasFaturadas,
      mediaFaturamento: r.mediaMensal.faturamento,
      bases: r.mediaMensal.bases,
      vsAnterior: ant ? {
        ticketMedio: variacao(r.ticketMedio, ant.ticketMedio),
        mediaPecasFaturadas: variacao(r.mediaMensal.pecasFaturadas, ant.mediaMensal.pecasFaturadas),
        mediaFaturamento: variacao(r.mediaMensal.faturamento, ant.mediaMensal.faturamento),
      } : null,
    },
    totais: r.totais, metas: r.metas, gap: r.gap, calendario: r.calendario,
  };
}

// Anos que já têm número lançado (para o seletor do relatório).
export async function anosDisponiveis() {
  const [m, r] = await Promise.all([
    prisma.kpiMes.findMany({ distinct: ["ano"], select: { ano: true }, orderBy: { ano: "desc" } }),
    prisma.kpiReceita.findMany({ distinct: ["ano"], select: { ano: true }, orderBy: { ano: "desc" } }),
  ]);
  const anos = [...new Set([...m.map((x) => x.ano), ...r.map((x) => x.ano), new Date().getFullYear()])];
  return anos.sort((a, b) => b - a);
}
