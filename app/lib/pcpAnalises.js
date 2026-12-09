// v928 — sugestão #90 (Maycon): o ERP lê todo mês as análises do PCP (GET /api/ext/analises) e grava nas Análises operacionais.
//   Fluxo (analises-pcp-erp.md, PCP v111):
//   1. o ERP grava no PCP o custo interno do mês de cada setor (pessoal pela Matriz + freelancers identificados) — POST /api/ext/analises/custos;
//   2. lê as análises do mês e grava as peças (corte, expedição, silk, bordado, costura) em OpAnalise, como a importação da planilha;
//   3. roda sozinho a cada 15 min quando o custo muda (v1482) e pelo botão "Ler do PCP".
//   O DTF ainda não tem análise no ERP: vem guardado no resumo da leitura.
import { prisma } from "@/lib/prisma";
import { conexao } from "@/lib/cronograma";
import { gravarAnalises, custoDoSetor, CATEGORIAS_OP, PECAS_PERS } from "@/lib/opAnalise";
import { tipoDaPeca } from "@/lib/finOsKm";

const K_ST = "PCP_ANALISES|STATUS";
const TIPO_SETOR = { corte: "CORTE", expedicao: "EXPEDICAO", silk: "SILK", bordado: "BORDADO", costura: "COSTURA" };
const sa = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const num = (v) => (typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".")) || 0);
const mesAnterior = () => { const s = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7); const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 2, 1)); return d.toISOString().slice(0, 7); };

async function pcp(path, body) {
  const { url, token } = await conexao();
  if (!token) throw new Error("Token do PCP não configurado.");
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 60000);
  try {
    const r = await fetch(`${url}${path}`, { method: body ? "POST" : "GET", headers: { "X-Api-Key": token, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: ac.signal, cache: "no-store" });
    const txt = await r.text();
    let j = null; try { j = JSON.parse(txt); } catch { throw new Error(`${path}: resposta não é JSON (HTTP ${r.status})`); }
    if (!r.ok || j?.ok === false) throw new Error(`${path}: ${j?.error || `HTTP ${r.status}`}`);
    return j;
  } catch (e) { throw new Error(e.name === "AbortError" ? `${path}: o PCP não respondeu em 60 s` : e.message); }
  finally { clearTimeout(t); }
}

// "porCategoria" pode vir como objeto { CAMISETA: 10 } ou lista [{ categoria, pecas }]
const paresCat = (x) => (Array.isArray(x) ? x.map((c) => [c.categoria ?? c.nome ?? c.tipo ?? c.chave, num(c.pecas ?? c.qtde ?? c.quantidade ?? c.qtd)]) : Object.entries(x || {}).map(([k, v]) => [k, typeof v === "object" ? num(v?.pecas ?? v?.qtde) : num(v)]));
const catErp = (setor, nome) => { const k = sa(nome); const cats = CATEGORIAS_OP[setor] || []; return cats.find(([c]) => c === k)?.[0] || cats.find(([, n]) => sa(n) === k)?.[0] || null; };
const ehTerc = (i) => i?.terceirizado === true || /TERCEIR/i.test(String(i?.origem || ""));
// tipo da tabela de facção do PCP ("camiseta_mc", "moletom_faixa", "camiseta_gv"…) → categoria da costura do ERP
function catCostura(chave, label) {
  const x = sa(`${chave || ""} ${label || ""}`);
  if (!x) return null;
  const com = /FAIXA|RECORTE/.test(x) ? "_COM" : "_SEM";
  if (/POLO/.test(x)) return /RECORTE/.test(x) ? "POLO_RECORTE" : "POLO_COMUM";
  if (/MOLETOM/.test(x)) return `MOLETOM_${/COLEGIAL/.test(x) ? "COLEGIAL" : "NORMAL"}${com}`;
  if (/CAMISETA/.test(x) && /GOLA_V|(^|_)GV(_|$)/.test(x)) return /(^|_)ML(_|$)|MANGA_LONGA/.test(x) ? "CAMISETA_GOLA_V_ML" : "CAMISETA_GOLA_V";   // v1506
  if (/CAMISETA/.test(x)) return `CAMISETA_${/(^|_)ML(_|$)|MANGA_LONGA/.test(x) ? "ML" : "MC"}${com}`;
  return catErp("COSTURA", label) || catErp("COSTURA", chave);
}
const tipoPers = (prod) => (/AVENTAL/.test(sa(prod)) ? "AVENTAL" : tipoDaPeca(prod));

// análise do PCP → registro da análise operacional do ERP (mesmo formato da importação da planilha)
export function paraErp(tipo, a, mes) {
  const setor = TIPO_SETOR[tipo];
  const T = a?.totais || {}, K = a?.calculo || {}, itens = Array.isArray(a?.itens) ? a.itens : [];
  const base = { competencia: mes, detalhe: itens.slice(0, 3000), extraPcp: { rev: a?.rev, custos: a?.custos || null, custosOrigem: a?.custosOrigem || null, calculo: K } };
  if (setor === "CORTE" || setor === "EXPEDICAO") {
    const qtds = {}; let fora = 0;
    for (const [nome, q] of paresCat(T.porCategoria)) { const k = catErp(setor, nome); if (k) qtds[k] = (qtds[k] || 0) + q; else fora += q; }
    const mercado = {};
    for (const c of Array.isArray(K.porCategoria) ? K.porCategoria : []) { const k = catErp(setor, c.categoria); if (k && c.valorMercado != null) mercado[k] = num(c.valorMercado); }
    // v1493 — peça sem categoria no PCP entra no total (categoria SEM_CATEGORIA, mercado = média ponderada das demais);
    //   quando o PCP classificar depois, a próxima leitura move as peças para a categoria certa
    const semCat = Math.round(num(T.pecasSemCategoria) + fora);
    if (semCat > 0) {
      qtds.SEM_CATEGORIA = (qtds.SEM_CATEGORIA || 0) + semCat;
      let sq = 0, sv = 0;
      for (const [k, q] of Object.entries(qtds)) if (k !== "SEM_CATEGORIA" && mercado[k] != null) { sq += q; sv += q * mercado[k]; }
      if (sq) mercado.SEM_CATEGORIA = r2(sv / sq);
    }
    return { ...base, qtds, semCategoria: 0, total: Object.values(qtds).reduce((s, v) => s + v, 0),
      ...(K.pecasEstimadas ? { pecasEstimadas: num(K.pecasEstimadas) } : {}), mercado: Object.keys(mercado).length ? mercado : null,
      detalhe: itens.map((i) => ({ pedido: String(i.pedido ?? ""), cliente: i.cliente, produto: i.produto, categoria: catErp(setor, i.categoria) || "SEM_CATEGORIA", qtde: num(i.qtde ?? i.pecas), concluido: i.data })) };
  }
  if (setor === "SILK") {   // grade peça × nº de cores, como a planilha
    const qtds = {}; let semCat = 0, unidSem = 0;
    for (const i of itens) {
      if (ehTerc(i)) continue;
      const pecas = num(i.pecas), cores = Math.max(1, Math.round(num(i.cores) || 1));
      // v1489 — item sem peça reconhecível no nome (ex.: "SILK BOLSO SADA") entra como serviço de silk, em vez de sair da grade
      let cat = tipoPers(i.produto);
      if (!cat || !PECAS_PERS.some(([k]) => k === cat)) cat = "SERVICO";
      const k = `${cat}__C${Math.min(cores, 6)}`; qtds[k] = (qtds[k] || 0) + pecas;
    }
    const vm = num(K.vm), tinta = num(K.tinta);
    return { ...base, qtds, semCategoria: semCat, total: Object.values(qtds).reduce((s, v) => s + v, 0),
      mercado: vm ? Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`C${n}`, r2(n * vm)])) : null,
      extra: { unidades: num(T.impressoes), unidSemCat: unidSem, mercadoUnit: vm || null, tintaUnit: tinta || null, tinta: K.custoTinta != null ? r2(K.custoTinta) : null,
        terceirizado: { pecas: num(T.pecasTerceirizadas), unidades: num(T.impressoesTerceirizadas), valor: K.custoTerceirizacao != null ? r2(K.custoTerceirizacao) : null, fornecedores: {} }, fonte: "PCP" },
      detalhe: itens.map((i) => ({ pedido: String(i.pedido ?? ""), cliente: i.cliente, produto: i.produto, categoria: tipoPers(i.produto) || "SERVICO", qtde: num(i.pecas), nivel: num(i.cores), unidades: num(i.impressoes), origem: ehTerc(i) ? `Terceirizado · ${i.provider || ""}` : "Interno", concluido: i.data })) };
  }
  if (setor === "BORDADO") {   // flat por peça: valor = média do valor de referência das peças internas
    const int = itens.filter((i) => !ehTerc(i));
    const pecas = int.reduce((s, i) => s + num(i.pecas), 0) || num(T.pecas);
    const valor = int.reduce((s, i) => s + num(i.valor), 0) || num(K.custoMercado);
    return { ...base, qtds: pecas ? { PECA: pecas } : {}, semCategoria: 0, total: pecas, mercado: pecas ? { PECA: valor / pecas } : null,
      // v1497 — bordado medido em milheiros (mil pontos), como a análise do PCP: milheiros bordados dentro e R$ de mercado por milheiro
      extra: { milheiros: num(K.base) || (num(K.u) ? num(K.u) / 1000 : null), vmMilheiro: num(K.vm) || null, valorTabela: r2(valor), terceirizado: { pecas: num(T.pecasTerceirizadas), valor: K.custoTerceirizacao != null ? r2(K.custoTerceirizacao) : null, fornecedores: {} }, fonte: "PCP" },
      detalhe: itens.map((i) => ({ pedido: String(i.pedido ?? ""), cliente: i.cliente, produto: i.produto, categoria: "PECA", qtde: num(i.pecas), preco: r2(i.vUnit ?? i.porPeca), valor: r2(i.valor), origem: ehTerc(i) ? `Terceirizado · ${i.provider || ""}` : "Interno", concluido: i.data })) };
  }
  if (setor === "COSTURA") {   // peças INTERNAS por tipo da tabela de facção do PCP → categorias da costura do ERP; valor de mercado = valor de facção médio
    const qtds = {}, soma = {}; let fora = 0;
    for (const [chave, t] of Object.entries(T.porTipo || {})) {
      const pecas = num(t?.pecasInt), valor = num(t?.valorInt);
      if (!pecas) continue;
      // v1491 — sem tipo de facção no PCP (ou tipo que o ERP não conhece): conta como peça interna, na categoria SEM_TIPO
      const k = (chave === "_sem" ? null : catCostura(chave, t?.label)) || "SEM_TIPO";
      qtds[k] = (qtds[k] || 0) + pecas; soma[k] = (soma[k] || 0) + valor;
    }
    // v1506 — valor de facção por peça sem arredondar: o terceirizado do ERP fecha com a "facção equivalente" do PCP
    const mercado = Object.fromEntries(Object.keys(soma).filter((k) => qtds[k]).map((k) => [k, Math.round((soma[k] / qtds[k]) * 1e6) / 1e6]));
    return { ...base, qtds, semCategoria: Math.round(fora), total: Object.values(qtds).reduce((s, v) => s + v, 0), mercado: Object.keys(mercado).length ? mercado : null,
      detalhe: itens.map((i) => ({ pedido: String(i.pedido ?? ""), cliente: i.cliente, produto: i.produto, categoria: catCostura(i.tipo, i.tipoLabel) || "SEM_TIPO", tipoPcp: i.tipoLabel || i.tipo, qtde: num(i.pecas), valor: r2(i.valor), origem: ehTerc(i) ? `Terceirizado · ${i.provider || ""}` : "Interno", concluido: i.data })) };
  }
  return null;
}

// lê (e grava) as análises do mês. dry = só mostra o que gravaria (para conferir o formato)
export async function lerAnalisesPcp({ mes = null, dry = false, quem = "PCP (automático)", custos = true } = {}) {
  const m = /^\d{4}-\d{2}$/.test(mes || "") ? mes : mesAnterior();
  const res = { mes: m, em: new Date().toISOString(), ok: true, erro: null, custos: [], setores: {}, dtf: null, mesEncerrado: null };
  try {
    if (custos && !dry) {   // 1. custo interno de cada setor (o mesmo das nossas análises) vai para o PCP
      const lista = [];
      for (const [tipo, setor] of Object.entries(TIPO_SETOR)) {
        const c = await custoDoSetor(setor, m).catch(() => null);
        const a = await prisma.opAnalise.findUnique({ where: { setor_competencia: { setor, competencia: m } } }).catch(() => null);
        const pessoal = a?.pessoalManual ?? c?.pessoal, free = a?.freelancerManual ?? c?.freelancer;
        // v1478 — o PCP só aceita R$ >= 0: valor negativo (estorno no mês) ou inválido vai como 0 e fica anotado
        const ok = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? r2(Number(v)) : 0);
        if (Number(pessoal) < 0 || Number(free) < 0) (res.avisos ||= []).push(`${tipo}: custo negativo no mês (pessoal ${r2(pessoal)}, freelancer ${r2(free)}) — enviado como 0`);
        if (ok(pessoal) > 0 || ok(free) > 0) lista.push({ mes: m, tipo, pessoal: ok(pessoal), freelancer: ok(free), por: "ERP Meridian" });
      }
      // v1478 — falha ao gravar os custos no PCP não impede ler as análises do mês
      if (lista.length) { try { await pcp("/api/ext/analises/custos", { custos: lista }); res.custos = lista.map((x) => `${x.tipo}: ${x.pessoal + x.freelancer}`); } catch (e) { (res.avisos ||= []).push(`custos não gravados no PCP: ${e.message}`); } }
    }
    const j = await pcp(`/api/ext/analises?mes=${m}`);
    res.mesEncerrado = j.mesEncerrado ?? null; res.rev = j.rev ?? null;
    for (const [tipo, a] of Object.entries(j.analises || {})) {
      if (tipo === "dtf") { res.dtf = { totais: a?.totais || null, calculo: a?.calculo || null }; continue; }
      if (!TIPO_SETOR[tipo]) continue;
      const reg = paraErp(tipo, a, m);
      if (!reg) continue;
      res.setores[TIPO_SETOR[tipo]] = { pecas: reg.total, semCategoria: reg.semCategoria, categorias: Object.keys(reg.qtds).length,
        ...(dry ? { amostra: { totais: a?.totais, calculoChaves: Object.keys(a?.calculo || {}), item: (a?.itens || [])[0] || null }, qtds: reg.qtds } : {}) };
      if (!dry && reg.total > 0) {
        const { extraPcp, ...r } = reg;
        await gravarAnalises(TIPO_SETOR[tipo], [{ ...r, extra: { ...(r.extra || {}), pcp: extraPcp } }], { nome: `PCP · análise de ${m}`, quem });
      }
    }
    if (!dry) {
      try { const { atualizarParamsFpp } = await import("@/lib/fppAnalises"); await atualizarParamsFpp({ forcar: true }); } catch {}
      try { const { sincronizarPecasKpi } = await import("@/lib/opAnalise"); await sincronizarPecasKpi(); } catch {}
    }
  } catch (e) { res.ok = false; res.erro = e.message; }
  if (!dry) await prisma.finConfig.upsert({ where: { chave: K_ST }, create: { chave: K_ST, valor: JSON.stringify(res) }, update: { valor: JSON.stringify(res) } }).catch(() => null);
  return res;
}
export async function statusAnalisesPcp() {
  try { return JSON.parse((await prisma.finConfig.findUnique({ where: { chave: K_ST } }))?.valor || "null"); } catch { return null; }
}

// v1482 — os custos mudam conforme os lançamentos do extrato são identificados: a cada 15 min (6h–22h) o ERP confere
//   o custo de cada setor nos 3 últimos meses (atual, anterior e o de antes). Mudou → grava no PCP e relê as análises
//   (que recalculam a FPP). Sem mudança, mês atual e anterior ainda são relidos a cada 3 h (as peças do PCP também mudam).
const mesAtual = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
const somaMes = (c, n) => new Date(Date.UTC(+c.slice(0, 4), +c.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
const K_ENV = (m) => `PCP_ANALISES|ENVIO|${m}`;
export async function assinaturaCustos(m) {
  const out = [];
  for (const setor of Object.values(TIPO_SETOR)) {
    const c = await custoDoSetor(setor, m).catch(() => null);
    const a = await prisma.opAnalise.findUnique({ where: { setor_competencia: { setor, competencia: m } }, select: { pessoalManual: true, freelancerManual: true } }).catch(() => null);
    out.push(`${setor}:${r2(a?.pessoalManual ?? c?.pessoal)}:${r2(a?.freelancerManual ?? c?.freelancer)}`);
  }
  return out.join("|");
}
export async function sincronizarAnalisesPcp({ forcar = false } = {}) {
  const atual = mesAtual(), feitos = [];
  for (const [m, reler] of [[somaMes(atual, -2), false], [somaMes(atual, -1), true], [atual, true]]) {
    const sig = await assinaturaCustos(m);
    let ant = null; try { ant = JSON.parse((await prisma.finConfig.findUnique({ where: { chave: K_ENV(m) } }))?.valor || "null"); } catch {}
    const velho = reler && (!ant?.em || Date.now() - new Date(ant.em).getTime() > 3600 * 1000);
    if (!forcar && ant?.sig === sig && !velho) continue;
    const r = await lerAnalisesPcp({ mes: m, quem: "PCP (automático)", custos: forcar || ant?.sig !== sig }).catch((e) => ({ ok: false, erro: e.message }));
    if (r.ok) await prisma.finConfig.upsert({ where: { chave: K_ENV(m) }, create: { chave: K_ENV(m), valor: JSON.stringify({ sig, em: r.em }) }, update: { valor: JSON.stringify({ sig, em: r.em }) } }).catch(() => null);
    console.log(`[análises PCP] ${m} (${ant?.sig !== sig ? "custo mudou" : "releitura"}): ${r.ok ? Object.entries(r.setores || {}).map(([s, x]) => `${s} ${x.pecas}`).join(" · ") : r.erro}`);
    feitos.push({ mes: m, ok: r.ok, erro: r.erro || null });
  }
  return feitos;
}
export function agendarAnalisesPcp() {
  if (globalThis.__anPcp) return; globalThis.__anPcp = true;
  let rodando = false;
  const tick = async () => {
    if (rodando) return;
    const hora = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(new Date())) % 24;
    if (hora < 6 || hora >= 22) return;
    rodando = true;
    try { await sincronizarAnalisesPcp(); } catch (e) { console.error("[análises PCP]", e.message); } finally { rodando = false; }
  };
  setInterval(() => tick().catch(() => null), 15 * 60 * 1000);
  setTimeout(() => tick().catch(() => null), 3 * 60 * 1000);
}
