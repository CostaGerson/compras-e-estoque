export const dynamic = "force-dynamic";
export const maxDuration = 300;
import { prisma } from "@/lib/prisma";
import { usuarioMaster, negado, competenciaValida, garantirContas, sugerirTermo, descartarPagamentosFatura } from "@/lib/fin";
import { carregarPrestadores, prestadorDoHistorico, descPrestador, contaDoPrestador } from "@/lib/finPrestadorNome";
import { indiceHistorico, candidatos, topConta, chaveHist, tokens, iaDisponivel, perguntarIA, acharCnpj, consultarCnpj } from "@/lib/finIA";

const r2 = (n) => Math.round(n * 100) / 100;
const LOTE = 50;
const LOTE_WEB = 8;

const SYS_WEB = `Você é o analista financeiro da Meridian, indústria de uniformes corporativos em Belo Horizonte/MG (compra tecidos, malhas e aviamentos; usa facções, bordado, silk, sublimação, DTF; tem frota, frete e equipe administrativa).
Você recebe lançamentos de extrato/fatura SEM NENHUM PRECEDENTE no histórico da empresa. Descubra do que se trata e escolha a conta-caixa.
Como pesquisar:
- Para EMPRESAS, estabelecimentos, marcas, sites e apps (nome fantasia, razão social, descritor de cartão como "MP *LOJAX", "PAG*FULANO", "EC *", "IFD*"), use a busca na internet: descubra o ramo (posto, restaurante, software, loja de tecidos, gráfica, transportadora...). Se vier "Dados do CNPJ", já use-os e só pesquise se ainda faltar clareza.
- Descritores comuns: "MP*" = Mercado Pago, "PAG*"/"PAGSEGURO" = PagSeguro, "IFD*"/"IFOOD" = iFood, "UBER*"/"99*" = transporte, "EC *" = maquininha.
- NÃO pesquise nomes de PESSOAS FÍSICAS (privacidade). Para PIX/TED a pessoas, deduza pelo contexto (valor, banco, padrão: na Meridian pagamentos a pessoas costumam ser facção, freelancer de corte/costura/expedição, ou pessoal) e dê confiança BAIXA.
- Faça no máximo 1 ou 2 buscas por lançamento; agrupe quando possível.
Regras de conta: 1xxxxxx receitas (entradas), 2xxxxxx despesas (saídas), 3000000 CONCILIAÇÃO (transferência entre contas da própria empresa). Nunca invente conta fora do plano; respeite o sinal (C = entrada, D = saída).
Ao final, responda com a lista JSON entre <json> e </json>:
<json>[{"g": <número do grupo>, "contaCodigo": "2111100" | null, "confianca": "ALTA"|"MEDIA"|"BAIXA", "achado": "o que você descobriu, em até 15 palavras (ex.: posto de combustível em Contagem/MG)", "motivo": "por que essa conta, frase curta", "termo": "PALAVRA-CHAVE curta para o futuro" | null}]</json>`;

const SYS_SUG = `Você é o analista financeiro da Meridian (indústria de uniformes). Classifica lançamentos de extratos e faturas em contas-caixa.
Para cada grupo de lançamentos A IDENTIFICAR você recebe: histórico, banco, sinal (C = entrada, D = saída), quantidade, valor total e os CANDIDATOS vindos do histórico de identificações da empresa (histórico parecido → conta usada e quantas vezes).
Regras:
- O histórico da empresa é a fonte principal. Se a chave exata tem uma conta dominante, use-a com confiança ALTA.
- Contas 1xxxxxx são receitas (entradas), 2xxxxxx despesas (saídas), 3000000 é CONCILIAÇÃO (transferência entre contas da própria empresa — Meridian Ltda, Meridian Artigos Militares, Igor Santos Costa como sócio pode ser empréstimo/pró-labore, confira pelo histórico).
- Sem candidato bom, use o seu conhecimento (nome de fornecedor, tipo de serviço) e dê confiança MEDIA ou BAIXA. Se não der para saber, contaCodigo = null.
- Nunca invente conta fora do plano enviado. Respeite o sinal: entrada raramente vai para despesa e vice-versa (só estornos).
- Empréstimo concedido (a Meridian empresta dinheiro a alguém — funcionário, freelancer, terceiro — e recebe de volta): a saída vai para 2131600 EMPRÉSTIMO CONCEDIDO e a devolução para 1136000 RECEBIMENTO DE EMPRÉSTIMO CONCEDIDO. Não é despesa nem receita. Use só com indício (histórico já identificado assim, "EMPREST", "ADIANT", valor redondo a pessoa sem serviço).
- Quando vier a linha "CADASTRO:", o nome no histórico bate com um freelancer ou terceirizado cadastrado na Meridian: trate como pagamento a esse prestador (saída) e use a conta da função/serviço dele (freelancer de corte, costura, silk, prensa, logística; facção do produto; bordado, silk, sublimação…), ou a conta que o histórico já usa para ele. Confiança ALTA se for saída e o nome bater bem; se for entrada, desconfie (pode ser estorno ou homônimo). No motivo cite o prestador.
- termo: a palavra-chave curta que identificaria esse lançamento no futuro (nome do fornecedor/cliente, sem datas e números). null se for genérico demais.
Responda SOMENTE um JSON (lista), sem texto fora dele: [{"g": <número do grupo>, "contaCodigo": "2112100" | null, "confianca": "ALTA"|"MEDIA"|"BAIXA", "motivo": "frase curta em português", "termo": "TEXTO" | null}]`;

const SYS_INC = `Você é o auditor financeiro da Meridian (indústria de uniformes). Revise lançamentos JÁ identificados que o sistema marcou como suspeitos: a conta usada diverge do histórico da empresa, ou o sinal não combina com o tipo de conta, ou uma palavra-chave genérica pode ter pego o lançamento errado (conflito de nomes).
Contas 1xxxxxx = receitas, 2xxxxxx = despesas, 3000000 = conciliação entre contas da própria empresa.
Para cada item decida: "TROCAR" (a conta atual está errada; diga a conta certa do plano) ou "OK" (é um caso legítimo, ex.: estorno, compra pontual diferente). Seja criterioso: só TROCAR com evidência.
Responda SOMENTE um JSON (lista): [{"i": <número do item>, "acao": "TROCAR"|"OK", "contaCodigo": "2112100" | null, "motivo": "frase curta em português"}]`;

// v944 — prioridade e confiança da análise:
//  1º CONTAS A PAGAR/RECEBER: título pago/recebido no mês, valor igual ou até 5% de diferença e ao menos uma palavra em comum
//     entre o histórico do extrato e o título (ou o fornecedor/cliente) → conta do rateio do título.
//     Confiança ALTA com diferença até 1% e um único título candidato; MEDIA nos demais casos.
//  2º histórico de identificações (mesmo histórico → ALTA quando ≥80% das vezes na mesma conta; parecido → MEDIA/BAIXA)
//  3º cadastro de freelancer/terceirizado
//  A IA só entra quando pedida (botão "Analisar com IA" dentro da análise profunda) e não mexe no que veio do contas a pagar.
const TOL = 0.05;
function casarTitulos(lancs, titulos) {
  const usados = new Set(), res = new Map();
  const tt = titulos.map((t) => ({ t, v: Math.abs(Number(t.valorPago ?? t.valor)), tok: new Set([...tokens(t.titulo), ...tokens(t.parceiro)]) }));
  // maiores primeiro: menos chance de um valor pequeno "roubar" o título
  for (const l of [...lancs].sort((a, b) => Math.abs(Number(b.valor)) - Math.abs(Number(a.valor)))) {
    const v = Math.abs(Number(l.valor)), tipo = Number(l.valor) < 0 ? "PAGAR" : "RECEBER";
    const lt = tokens(`${l.historico} ${l.identificacao || ""}`);
    const cands = [];
    for (const x of tt) {
      if (usados.has(x.t.id) || x.t.tipo !== tipo || !x.v) continue;
      if (x.t.lancamentoId && x.t.lancamentoId !== l.id) continue;
      const dif = Math.abs(v - x.v) / x.v;
      if (dif > TOL) continue;
      const comuns = lt.filter((w) => x.tok.has(w));
      if (!comuns.length) continue;
      cands.push({ x, dif, comuns });
    }
    if (!cands.length) continue;
    cands.sort((a, b) => b.comuns.length - a.comuns.length || a.dif - b.dif);
    const m = cands[0];
    usados.add(m.x.t.id);
    res.set(l.id, { titulo: m.x.t, dif: m.dif, comuns: m.comuns, varios: cands.length > 1 });
  }
  return res;
}
// v1481 — 1º de tudo: os pagamentos a freelancers e terceirizados estão item a item nas contas da semana
//   (FREELANCERS/TERCEIRIZADOS DA SEMANA, pagamento excepcional): cada PIX do extrato casa com o item da pessoa
//   pelo valor (igual, ou até 1%) e pelo nome (a maior parte das palavras do nome do item está no histórico, ou a chave PIX).
function casarItensSemana(lancs, itens) {
  const so = (s) => String(s || "").replace(/\D/g, "");
  const usados = new Set(), res = new Map();
  const its = itens.map((it) => ({ it, v: Math.abs(Number(it.valor) || 0), tk: tokens(it.nome), pix: so(it.chavePix) }));
  for (const l of [...lancs].filter((x) => Number(x.valor) < 0).sort((a, b) => Math.abs(Number(b.valor)) - Math.abs(Number(a.valor)))) {
    const v = Math.abs(Number(l.valor)), txt = `${l.historico} ${l.identificacao || ""} ${l.documento || ""}`;
    const lt = new Set(tokens(txt)), dig = so(txt);
    const cands = [];
    for (const x of its) {
      if (usados.has(x.it.id) || !x.v) continue;
      if (x.it.lancamentoId && x.it.lancamentoId !== l.id) continue;
      const dif = Math.abs(v - x.v) / x.v;
      if (dif > 0.01) continue;
      const comuns = x.tk.filter((w) => lt.has(w));
      const share = x.tk.length ? comuns.length / x.tk.length : 0;
      const pixOk = x.pix.length >= 11 && dig.includes(x.pix);
      if (!(pixOk || (comuns.length >= 2 && share >= 0.5) || (x.tk.length === 1 && comuns.length === 1))) continue;
      cands.push({ x, dif, comuns, share, pixOk });
    }
    if (!cands.length) continue;
    cands.sort((a, b) => Number(b.pixOk) - Number(a.pixOk) || b.share - a.share || a.dif - b.dif);
    const m = cands[0];
    usados.add(m.x.it.id);
    res.set(l.id, { item: m.x.it, dif: m.dif, comuns: m.comuns, pixOk: m.pixOk, varios: cands.length > 1 && cands[1].share === m.share });
  }
  return res;
}
const contaDoRateio = (t) => {
  const r = Array.isArray(t.rateio) ? t.rateio.filter((x) => x && x.contaId) : [];
  if (!r.length) return null;
  r.sort((a, b) => Number(b.pct || 0) - Number(a.pct || 0));
  return { contaId: Number(r[0].contaId), rateado: r.length > 1 };
};

// POST { usuarioId, competencia, ia? } → { sugestoes:[], incongruencias:[], ia, aviso }
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioMaster(b.usuarioId);
  if (!u) return negado();
  const comp = b.competencia;
  if (!competenciaValida(comp)) return Response.json({ error: "Competência inválida." }, { status: 400 });
  await garantirContas();
  const pagFatura = await descartarPagamentosFatura(comp);

  const usarIA = !!b.ia;   // v944 — análise profunda (sem IA) é o padrão; a IA só quando pedida
  const [ano, mes] = comp.split("-").map(Number);
  const [contas, ls, regras, idx, prestadores, titulosPagos] = await Promise.all([
    prisma.finConta.findMany({ orderBy: { codigo: "asc" } }),
    prisma.finLancamento.findMany({ where: { competencia: comp, desmembrado: false, substituido: false } }),
    prisma.finRegra.findMany({ select: { id: true, termo: true } }),
    indiceHistorico(comp),
    carregarPrestadores(),   // v798
    prisma.finTitulo.findMany({ where: { status: "PAGO", dataPagamento: { gte: new Date(Date.UTC(ano, mes - 1, 1)), lt: new Date(Date.UTC(ano, mes, 1)) } },
      select: { id: true, tipo: true, titulo: true, parceiro: true, valor: true, valorPago: true, dataPagamento: true, rateio: true, lancamentoId: true } }),   // v944
  ]);
  // v1481 — itens das contas da semana (freelancers/terceirizados) com vencimento ou pagamento no mês (±7 dias nas pontas)
  const itensSemana = await prisma.finSemanaItem.findMany({ where: { titulo: { tipo: "PAGAR", status: { not: "CANCELADO" }, OR: [
      { vencimento: { gte: new Date(Date.UTC(ano, mes - 1, 1) - 7 * 864e5), lt: new Date(Date.UTC(ano, mes, 1) + 7 * 864e5) } },
      { dataPagamento: { gte: new Date(Date.UTC(ano, mes - 1, 1) - 7 * 864e5), lt: new Date(Date.UTC(ano, mes, 1) + 7 * 864e5) } }] } },
    select: { id: true, tituloId: true, nome: true, chavePix: true, contaId: true, valor: true, lancamentoId: true, grupo: true, setor: true,
      titulo: { select: { titulo: true, vencimento: true, dataPagamento: true } } } }).catch((e) => { console.log("ia/itens da semana:", e.message); return []; });
  if (!idx.total) return Response.json({ error: "Ainda não há histórico de identificações. Importe o histórico primeiro." }, { status: 400 });
  const cId = Object.fromEntries(contas.map((c) => [c.id, c]));
  const cCod = Object.fromEntries(contas.map((c) => [c.codigo, c]));
  const nomeC = (id) => (cId[id] ? `${cId[id].codigo} ${cId[id].nome}` : "?");
  const plano = contas.filter((c) => c.ativo).map((c) => `${c.codigo} ${c.nome}`).join("\n");
  const regraTermo = Object.fromEntries(regras.map((r) => [r.id, r.termo]));

  // ---------- 1. A IDENTIFICAR: agrupa por histórico parecido + sinal ----------
  // v944 — 1º contas a pagar/receber: cada lançamento casado vira uma sugestão própria
  const aIdent = ls.filter((x) => !x.contaId);
  const casadosSem = casarItensSemana(aIdent, itensSemana);   // v1481 — 1º: item da pessoa nas contas da semana
  const casados = casarTitulos(aIdent.filter((x) => !casadosSem.has(x.id)), titulosPagos);
  const sugTitulos = [];
  const altHistorico = (l) => {
    const cand = candidatos(idx, l);
    const top = cand.exata ? topConta(cand.exata.contas) : null;
    const base = top || (cand.parecidos[0] ? topConta(cand.parecidos[0].c.contas) : null);
    if (base && cId[base.contaId]) return { contaId: base.contaId, confianca: top && top.share >= 0.8 && top.tot >= 2 ? "ALTA" : top ? "MEDIA" : "BAIXA",
      motivo: `${top ? "Mesmo histórico" : "Histórico parecido"}: ${base.n} de ${base.tot} vezes em ${nomeC(base.contaId)}`, termo: sugerirTermo(l.historico), fonte: "HISTÓRICO" };
    const prest = prestadorDoHistorico(prestadores, `${l.historico} ${l.identificacao || ""}`, l.documento);
    const cp = prest && Number(l.valor) < 0 ? contaDoPrestador(prest, contas) : null;
    if (cp) return { contaId: cp.id, confianca: prest.score >= 0.8 ? "ALTA" : "MEDIA", motivo: `Nome do cadastro: ${descPrestador(prest)} → ${nomeC(cp.id)}`, termo: prest.nome.toUpperCase(), fonte: "HISTÓRICO" };
    return { contaId: null, confianca: null, motivo: "Sem histórico parecido.", termo: null, fonte: null };
  };
  for (const l of aIdent) {
    const m = casadosSem.get(l.id);
    if (!m || !cId[m.item.contaId]) { if (m) casadosSem.delete(l.id); continue; }
    const v = Number(l.valor), it = m.item, t = it.titulo || {};
    const dt = (d) => (d ? new Date(d).toISOString().slice(0, 10).split("-").reverse().join("/") : "");
    sugTitulos.push({
      g: `S${it.id}`, ids: [l.id], historico: l.historico, banco: l.banco, sinal: "D", total: r2(v), qtd: 1, data: new Date(l.data).toISOString().slice(0, 10),
      contaId: it.contaId, confianca: m.dif <= 0.001 && !m.varios ? "ALTA" : "MEDIA",
      motivo: `Contas a pagar · ${t.titulo || "contas da semana"} de ${dt(t.dataPagamento || t.vencimento)}: ${it.nome} (${it.setor}) R$ ${Number(it.valor).toFixed(2).replace(".", ",")}` +
        `${m.dif > 0.0001 ? ` (diferença ${(m.dif * 100).toFixed(1).replace(".", ",")}%)` : ""} · ${m.pixOk ? "chave PIX igual" : `nome: ${m.comuns.join(" ")}`}${m.varios ? " · havia outro item possível" : ""}`,
      termo: null, prestador: it.nome, fonte: "CONTAS A PAGAR (SEMANA)", achado: null, semHist: false, tituloId: it.tituloId, semanaItemId: it.id,
      alternativa: altHistorico(l),
    });
  }
  for (const l of aIdent) {
    if (casadosSem.has(l.id)) continue;
    const m = casados.get(l.id);
    if (!m) continue;
    const cr = contaDoRateio(m.titulo);
    if (!cr || !cId[cr.contaId]) { casados.delete(l.id); continue; }
    const v = Number(l.valor), t = m.titulo;
    const dp = t.dataPagamento ? t.dataPagamento.toISOString().slice(0, 10).split("-").reverse().join("/") : "";
    sugTitulos.push({
      g: `T${t.id}`, ids: [l.id], historico: l.historico, banco: l.banco, sinal: v > 0 ? "C" : "D", total: r2(v), qtd: 1, data: new Date(l.data).toISOString().slice(0, 10),
      contaId: cr.contaId, confianca: m.dif <= 0.01 && !m.varios ? "ALTA" : "MEDIA",
      motivo: `Conta a ${t.tipo === "PAGAR" ? "pagar" : "receber"} "${t.titulo}" (${t.parceiro}) ${t.tipo === "PAGAR" ? "paga" : "recebida"} em ${dp} · R$ ${Number(t.valorPago ?? t.valor).toFixed(2).replace(".", ",")}` +
        `${m.dif > 0.0001 ? ` (diferença ${(m.dif * 100).toFixed(1).replace(".", ",")}%)` : ""} · em comum: ${m.comuns.join(", ")}${cr.rateado ? " · título rateado: usei a conta de maior %" : ""}${m.varios ? " · havia mais de um título possível" : ""}`,
      termo: null, prestador: null, fonte: "CONTAS A PAGAR/RECEBER", achado: null, semHist: false, tituloId: t.id,
      alternativa: altHistorico(l),   // v944 — se a sugestão do título for recusada, vale a do histórico
    });
  }
  const gMap = new Map();
  for (const l of aIdent.filter((x) => !casados.has(x.id) && !casadosSem.has(x.id))) {
    const v = Number(l.valor);
    const k = `${v > 0 ? "C" : "D"}|${l.banco}|${chaveHist(l.historico)}`;
    let g = gMap.get(k);
    if (!g) { g = { historico: l.historico, banco: l.banco, sinal: v > 0 ? "C" : "D", ids: [], total: 0, ex: l }; gMap.set(k, g); }
    g.ids.push(l.id); g.total += v;
  }
  const grupos = [...gMap.values()].map((g, i) => {
    const cand = candidatos(idx, g.ex);
    const top = cand.exata ? topConta(cand.exata.contas) : null;
    const lista = [
      ...(cand.exata ? [{ tipo: "EXATO", exemplo: cand.exata.exemplo, contas: cand.exata.contas }] : []),
      ...cand.parecidos.map((p) => ({ tipo: `PARECIDO ${Math.round(p.s * 100)}%`, exemplo: p.c.exemplo, contas: p.c.contas })),
    ];
    // palpite do próprio sistema (vale se a IA estiver fora)
    const pTop = !top && cand.parecidos[0] ? topConta(cand.parecidos[0].c.contas) : null;
    // v798 — nome de freelancer/terceirizado cadastrado no histórico
    const prest = prestadorDoHistorico(prestadores, `${g.historico} ${g.ex.identificacao || ""}`, g.ex.documento);
    const cPrest = prest ? contaDoPrestador(prest, contas) : null;
    const base = top || (prest && cPrest && g.sinal === "D" ? { contaId: cPrest.id, prest: true } : pTop);
    return {
      g: i + 1, ...g, total: r2(g.total), candidatos: lista, prest,
      ...(base?.prest ? { sistema: { contaId: base.contaId, confianca: prest.score >= 0.8 ? "ALTA" : "MEDIA", motivo: `Nome do cadastro: ${descPrestador(prest)} → ${nomeC(base.contaId)}` } } : {}),
      ...(base?.prest ? {} : { sistema: base ? { contaId: base.contaId, confianca: top && top.share >= 0.8 && top.tot >= 2 ? "ALTA" : top ? "MEDIA" : "BAIXA",
        motivo: `${top ? "Mesmo histórico" : "Histórico parecido"}: ${base.n} de ${base.tot} vezes em ${nomeC(base.contaId)}` } : null }),
    };
  });

  // grupos sem precedente no histórico → pesquisa na internet (com cache)
  grupos.forEach((g) => {
    const c = candidatos(idx, g.ex, 1);
    g.chavePesq = `${g.sinal}|${chaveHist(g.historico)}`;
    g.semHist = !g.prest && !c.exata && (!c.parecidos.length || c.parecidos[0].s < 0.5);   // v798 — prestador cadastrado: não pesquisa na internet (pessoa)
  });
  const semHist = grupos.filter((g) => g.semHist);
  const salvas = semHist.length ? await prisma.finPesquisa.findMany({ where: { chave: { in: semHist.map((g) => g.chavePesq) } } }) : [];
  const salvaPor = Object.fromEntries(salvas.map((p) => [p.chave, p]));
  if (b.refazerPesquisa) {
    await prisma.finPesquisa.deleteMany({ where: { chave: { in: semHist.map((g) => g.chavePesq) } } });
    for (const k of Object.keys(salvaPor)) delete salvaPor[k];
  }

  // ---------- 2. SUSPEITOS entre os identificados ----------
  const suspeitos = [];
  for (const l of ls.filter((x) => x.contaId)) {
    const conta = cId[l.contaId];
    if (!conta) continue;
    const v = Number(l.valor);
    const motivos = [];
    const cand = candidatos(idx, l, 3);
    const top = cand.exata ? topConta(cand.exata.contas) : null;
    if (top && top.contaId !== l.contaId && top.tot >= 3 && top.share >= 0.6 && (cand.exata.contas[l.contaId] || 0) / top.tot < 0.3)
      motivos.push(`histórico usa ${nomeC(top.contaId)} em ${top.n} de ${top.tot} vezes`);
    if (conta.codigo !== "3000000" && ((v > 0 && conta.codigo.startsWith("2")) || (v < 0 && conta.codigo.startsWith("1"))))
      motivos.push(v > 0 ? "entrada numa conta de despesa" : "saída numa conta de receita");
    if (l.regraId && regraTermo[l.regraId] && regraTermo[l.regraId].split(";").some((t) => t.trim().length <= 4) && top && top.contaId !== l.contaId)
      motivos.push(`palavra-chave curta "${regraTermo[l.regraId]}" pode ter conflito de nome`);
    if (motivos.length) suspeitos.push({ l, conta, motivos, cand, top });
  }
  suspeitos.sort((a, b) => Math.abs(Number(b.l.valor)) - Math.abs(Number(a.l.valor)));
  const susp = suspeitos.slice(0, 120).map((s, i) => ({ i: i + 1, ...s }));

  // ---------- 3. IA ----------
  let ia = false, aviso = "";
  const respSug = {}, respInc = {};
  if (usarIA && iaDisponivel() && (grupos.length || susp.length)) {
    const fmtContas = (c) => Object.entries(c).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${nomeC(id)} ×${n}`).join("; ");
    const txtG = (g) => `#${g.g} | ${g.sinal} | ${g.banco} | ${g.historico} | ${g.ids.length} lanç. | R$ ${g.total.toFixed(2)}\n` +
      (g.prest ? `   CADASTRO: ${descPrestador(g.prest)} (nome bate ${Math.round(g.prest.score * 100)}%)${g.sistema?.contaId ? " · conta provável " + nomeC(g.sistema.contaId) : ""}\n` : "") +
      (g.candidatos.length ? g.candidatos.map((c) => `   ${c.tipo}: "${c.exemplo}" → ${fmtContas(c.contas)}`).join("\n") : "   (sem candidatos no histórico)");
    const txtS = (s) => `#${s.i} | ${Number(s.l.valor) > 0 ? "C" : "D"} | ${s.l.banco} | ${s.l.data.toISOString().slice(0, 10)} | ${s.l.historico}${s.l.identificacao ? " / " + s.l.identificacao : ""} | R$ ${Number(s.l.valor).toFixed(2)}\n` +
      `   conta atual: ${s.conta.codigo} ${s.conta.nome} (por ${s.l.identificadoPor || "?"})\n   alerta: ${s.motivos.join("; ")}\n` +
      (s.cand.exata ? `   histórico exato → ${fmtContas(s.cand.exata.contas)}\n` : "") +
      s.cand.parecidos.slice(0, 2).map((p) => `   parecido "${p.c.exemplo}" → ${fmtContas(p.c.contas)}`).join("\n");
    const tarefas = [];
    // a) grupos com histórico: IA decide com base nos candidatos
    const comHist = grupos.filter((g) => !g.semHist);
    for (let i = 0; i < comHist.length; i += LOTE) {
      const lote = comHist.slice(i, i + LOTE);
      tarefas.push(perguntarIA(SYS_SUG, `PLANO DE CONTAS:\n${plano}\n\nGRUPOS A IDENTIFICAR:\n${lote.map(txtG).join("\n")}`).then((r) => r.forEach((x) => (respSug[x.g] = x))));
    }
    // b) grupos sem histórico: pesquisa salva ou pesquisa na internet (+ dados do CNPJ)
    const novos = semHist.filter((g) => {
      const p = salvaPor[g.chavePesq];
      if (p) respSug[g.g] = { g: g.g, contaCodigo: p.contaCodigo, confianca: p.confianca, motivo: p.motivo, termo: p.termo, achado: p.achado, salva: true };
      return !p;
    });
    if (novos.length) {
      await Promise.all(novos.map(async (g) => {
        const cnpj = acharCnpj(`${g.historico} ${g.ex.identificacao || ""} ${g.ex.documento || ""}`);
        g.cnpj = cnpj ? await consultarCnpj(cnpj) : null;
      }));
      const txtW = (g) => `#${g.g} | ${g.sinal} | ${g.banco} | ${g.historico}${g.ex.identificacao ? " / " + g.ex.identificacao : ""} | ${g.ids.length} lanç. | R$ ${g.total.toFixed(2)}` +
        (g.cnpj ? `\n   Dados do CNPJ: ${g.cnpj.razao}${g.cnpj.fantasia ? " (" + g.cnpj.fantasia + ")" : ""} · atividade: ${g.cnpj.atividade} · ${g.cnpj.cidade}` : "");
      for (let i = 0; i < novos.length; i += LOTE_WEB) {
        const lote = novos.slice(i, i + LOTE_WEB);
        tarefas.push(perguntarIA(SYS_WEB, `PLANO DE CONTAS:\n${plano}\n\nLANÇAMENTOS SEM HISTÓRICO:\n${lote.map(txtW).join("\n")}`, { web: true, maxBuscas: lote.length * 2 })
          .then(async (r) => {
            for (const x of r) {
              const g = lote.find((y) => y.g === Number(x.g));
              if (!g) continue;
              respSug[g.g] = { ...x, web: true };
              const dado = { historico: g.historico, achado: x.achado || null, contaCodigo: x.contaCodigo || null, confianca: x.confianca || null, motivo: x.motivo || null, termo: x.termo || null };
              await prisma.finPesquisa.upsert({ where: { chave: g.chavePesq }, update: dado, create: { chave: g.chavePesq, ...dado } }).catch(() => {});
            }
          }));
      }
    }
    for (let i = 0; i < susp.length; i += LOTE) {
      const lote = susp.slice(i, i + LOTE);
      tarefas.push(perguntarIA(SYS_INC, `PLANO DE CONTAS:\n${plano}\n\nITENS SUSPEITOS:\n${lote.map(txtS).join("\n")}`).then((r) => r.forEach((x) => (respInc[x.i] = x))));
    }
    const res = await Promise.allSettled(tarefas);
    const falhas = res.filter((r) => r.status === "rejected");
    ia = falhas.length < res.length;
    if (falhas.length) aviso = `IA: ${falhas[0].reason?.message || "falha"}${ia ? " (parte da análise ficou só com o histórico)" : " — usei só o histórico."}`;
  } else if (usarIA && !iaDisponivel()) aviso = "Chave da IA não configurada na VPS — sugestões feitas só com o histórico.";

  // v1484 — uma linha por lançamento: a mesma pessoa pode receber salário e freelancer (contas diferentes) no mês.
  //   O agrupamento por histórico continua só para consultar histórico/IA/internet uma vez por nome.
  const lPor = new Map(aIdent.map((l) => [l.id, l]));
  const sugestoes = grupos.flatMap((g) => g.ids.map((id, k) => ({ g, id, k }))).map(({ g, id, k }) => {
    const r = respSug[g.g], l = lPor.get(id);
    const conta = r && r.contaCodigo ? cCod[r.contaCodigo] : null;
    const contaId = conta ? conta.id : r ? null : g.sistema?.contaId || null;
    return {
      g: g.ids.length > 1 ? `${g.g}.${k + 1}` : g.g, ids: [id], historico: l?.historico || g.historico, banco: l?.banco || g.banco, sinal: g.sinal,
      total: r2(Number(l?.valor ?? g.total)), qtd: 1, data: l?.data ? new Date(l.data).toISOString().slice(0, 10) : null,
      grupoTotal: g.ids.length > 1 ? g.total : null, grupoQtd: g.ids.length > 1 ? g.ids.length : null, grupoChave: g.ids.length > 1 ? g.g : null,
      contaId, confianca: r ? r.confianca : g.sistema?.confianca || null,
      motivo: (g.prest && !(r?.motivo || "").toUpperCase().includes(g.prest.pal[0] || "#") ? `Cadastro: ${descPrestador(g.prest)} · ` : "") + (r ? r.motivo : g.sistema?.motivo || "Sem histórico parecido."),
      termo: g.prest ? g.prest.nome.toUpperCase() : r ? r.termo || null : g.sistema ? sugerirTermo(g.historico) : null,   // v798
      prestador: g.prest ? descPrestador(g.prest) : null,
      fonte: r ? (r.salva ? "PESQUISA SALVA" : r.web ? "INTERNET" : "IA") : g.sistema ? "HISTÓRICO" : null,
      achado: r?.achado || null, semHist: !!g.semHist,
    };
  });
  // v944 — contas a pagar/receber primeiro; depois as com conta; maior valor primeiro
  sugestoes.unshift(...sugTitulos);
  // v1484 — lançamentos da mesma pessoa ficam juntos (ordem pelo total dela), por data
  const ordV = (x) => Math.abs(x.grupoTotal ?? x.total);
  sugestoes.sort((a, b) => (b.tituloId ? 1 : 0) - (a.tituloId ? 1 : 0) || (b.contaId ? 1 : 0) - (a.contaId ? 1 : 0) || ordV(b) - ordV(a)
    || String(a.grupoChave ?? a.g).localeCompare(String(b.grupoChave ?? b.g)) || String(a.data || "").localeCompare(String(b.data || "")));

  const incongruencias = susp.map((s) => {
    const r = respInc[s.i];
    if (r && r.acao === "OK") return null;
    const sugId = r && r.contaCodigo ? cCod[r.contaCodigo]?.id : s.top && s.top.contaId !== s.l.contaId ? s.top.contaId : null;
    return {
      i: s.i, id: s.l.id, data: s.l.data.toISOString().slice(0, 10), banco: s.l.banco, historico: s.l.historico, valor: Number(s.l.valor),
      contaAtualId: s.l.contaId, contaSugeridaId: sugId || null, alertas: s.motivos, motivo: r ? r.motivo : s.motivos.join("; "),
      fonte: r ? "IA" : "HISTÓRICO",
    };
  }).filter(Boolean);

  const resultado = { ia, aviso, pagFatura, porTitulo: sugTitulos.length, pesquisados: usarIA ? semHist.length : 0, historico: idx.total, sugestoes, incongruencias, descartadas: susp.length - incongruencias.length };
  const salva = await prisma.finAnaliseIA.create({
    data: { competencia: comp, usuarioNome: [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase(), ia, nSugestoes: sugestoes.length, nIncong: incongruencias.length, resultado },
  });
  return Response.json({ ...resultado, analiseId: salva.id, criadaEm: salva.createdAt, usuarioNome: salva.usuarioNome });
}

// GET ?u=&competencia= → análises salvas do mês (mais nova primeiro)
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  const comp = sp.get("competencia");
  if (!competenciaValida(comp)) return Response.json({ error: "Competência inválida." }, { status: 400 });
  const lista = await prisma.finAnaliseIA.findMany({
    where: { competencia: comp }, orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, usuarioNome: true, ia: true, nSugestoes: true, nIncong: true },
  });
  return Response.json(lista);
}
