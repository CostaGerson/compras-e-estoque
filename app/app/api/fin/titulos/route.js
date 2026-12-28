export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioMaster, negado, garantirContas } from "@/lib/fin";
import { garantirRecorrenciasMatriz } from "@/lib/finMatrizRecDb";
import { separarMutuos, ajustarSalarioSabado } from "@/lib/finAjustes";
import { garantirSemanas, limparSemanasAntigas } from "@/lib/finSemana";
import { gerarRecorrencias, ajustarFinsDeSemana, tituloOut, COM_ANEXOS, validarRateio, nomeU, r2, so, mesAtual, dataUTC, mesDe, somaMes } from "@/lib/finTitulos";

const TIPOS = ["PAGAR", "RECEBER"];

// GET ?u=&tipo=PAGAR&de=AAAA-MM&ate=AAAA-MM[&dIni=AAAA-MM-DD&dFim=AAAA-MM-DD]
//   → títulos do mês (cards) + lista do período de datas + vencido total + críticas + contas + sugestões
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  // v1335 — conferência KM × ERP: todas as contas a receber (qualquer situação, inclusive canceladas e excluídas), formato compacto
  if (sp.get("exportReceber")) {
    const ts = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER" }, select: { id: true, titulo: true, numeroDoc: true, documento: true, parceiro: true, nossoNumero: true, valor: true, valorBruto: true,
      vencimento: true, status: true, dataPagamento: true, antecipadoForma: true, cobranca: true, chaveImport: true } });
    return Response.json(ts.map((t) => [t.id, t.titulo, t.numeroDoc, t.documento, t.parceiro, t.nossoNumero, Number(t.valorBruto || t.valor), t.vencimento ? t.vencimento.toISOString().slice(0, 10) : null,
      t.status, t.dataPagamento ? t.dataPagamento.toISOString().slice(0, 10) : null, t.antecipadoForma || null, t.cobranca || null, t.chaveImport || null]));
  }
  const tipo = TIPOS.includes(sp.get("tipo")) ? sp.get("tipo") : "PAGAR";
  await garantirContas();
  { const { limparExpirados } = await import("@/lib/finLixeira"); await limparExpirados(); }   // lixeira: some o que passou de 30 dias
  // compra lançada em dobro (NF XML + posição/documento/manual): fica só a da NF
  const dedupCompras = tipo === "PAGAR" ? await (await import("@/lib/finDedupCompras")).deduplicarComprasXml().catch(() => null) : null;
  if (tipo === "PAGAR") { const { corrigirVencimentosVista } = await import("@/lib/fiscal"); await corrigirVencimentosVista().catch((e) => console.log("v339 vencimentos:", e.message)); }   // uma vez
  if (tipo === "PAGAR") await separarMutuos().catch(() => null);   // mútuos por sócio (uma vez)
  if (tipo === "PAGAR") await ajustarSalarioSabado().catch(() => null);   // salário: 5º dia útil com sábado (uma vez)
  const autoMatriz = tipo === "PAGAR" ? await garantirRecorrenciasMatriz().catch(() => null) : null;
  if (tipo === "PAGAR") { const { sincronizarMatriz } = await import("@/lib/finMatrizRecDb"); await sincronizarMatriz().catch((e) => console.log("espelho da Matriz:", e.message)); }   // v192
  if (tipo === "PAGAR") { const { garantirGuiasRecorrentes } = await import("@/lib/finGuias"); await garantirGuiasRecorrentes().catch(() => null); }   // INSS/FGTS mensais = última guia
  await gerarRecorrencias(tipo);
  if (tipo === "PAGAR") { const { detalharPessoalPendentes } = await import("@/lib/finPessoalItens"); await detalharPessoalPendentes().catch((e) => console.log("pessoal por colaborador:", e.message)); }   // v1683
  if (tipo === "PAGAR") { const { impostosSobreVendas } = await import("@/lib/finImpostosVendas"); await impostosSobreVendas().catch((e) => console.log("Impostos sobre vendas:", e.message)); }   // v200
  if (tipo === "PAGAR") { const { lancarLote0910 } = await import("@/lib/finLote0910"); await lancarLote0910().catch((e) => console.log("Lote 09/10:", e.message)); }   // v179 — uma vez
  await ajustarFinsDeSemana().catch(() => null);
  { const { preencherEmissao } = await import("@/lib/finEmissao"); await preencherEmissao().catch((e) => console.log("Emissão das NFs:", e.message)); }   // v203
  { const { sincronizarAntecipados } = await import("@/lib/finAntecipados"); await sincronizarAntecipados().catch(() => null); }   // v186: antecipados não pagos viram conta a pagar   // sáb/dom → segunda; folha e adiantamento → sexta
  const de0 = sp.get("de") || mesAtual();
  if (tipo === "PAGAR") await limparSemanasAntigas().catch(() => null);
  { const { pixEntreEmpresas } = await import("@/lib/boletos"); await pixEntreEmpresas().catch((e) => console.log("pix NORT×Meridian:", e.message)); }   // v1447
  if (tipo === "PAGAR") { const { comissoesPorRecebimento } = await import("@/lib/comissoes"); await comissoesPorRecebimento().catch((e) => console.log("comissão/recebimento:", e.message)); }   // v1442 — #111
  { const { padronizarNort } = await import("@/lib/finNort"); await padronizarNort().catch(() => null); }   // "NORT - NOME DA CONTA"
  if (tipo === "PAGAR") { const { separarProLabore } = await import("@/lib/finMatrizRecDb"); await separarProLabore().catch(() => null); }
  if (tipo === "PAGAR") { const { separarEstagio } = await import("@/lib/finMatrizRecDb"); await separarEstagio().catch(() => null); }
  if (tipo === "PAGAR") { const { separarGuiasNort } = await import("@/lib/finMatrizRecDb"); await separarGuiasNort().catch(() => null); }
  if (tipo === "PAGAR") { const { encargosSociosAdm } = await import("@/lib/finMatrizRecDb"); await encargosSociosAdm().catch(() => null); }   // implantação: semanas antes de 09/10/2026 saem (uma vez)
  if (tipo === "PAGAR") await garantirSemanas(de0).catch(() => null);   // as duas contas de cada sexta
  if (tipo === "PAGAR") await import("@/lib/finSemana").then((m) => m.fecharSemanasZeradas()).catch((e) => console.log("semana/fechar zeradas:", e.message));   // v1743
  const de = sp.get("de") || mesAtual(), ate = sp.get("ate") || de;
  const hoje = mesAtual();
  const okD = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const dIni = okD(sp.get("dIni")) ? sp.get("dIni") : null, dFim = okD(sp.get("dFim")) ? sp.get("dFim") : dIni;
  const hojeD = new Date(); const hojeUTC = new Date(Date.UTC(hojeD.getFullYear(), hojeD.getMonth(), hojeD.getDate()));
  if (dIni && dFim && tipo === "PAGAR") {   // garante as sextas do período (até 24 meses)
    let n = 0;
    for (let c = mesDe(dIni); c <= mesDe(dFim) && n < 24; c = somaMes(c, 1), n++) await garantirSemanas(c).catch(() => null);
  }
  const { SEM_NORT, SEM_NORT_LISTA } = await import("@/lib/finNort");   // v808 — contas NORT ficam só na guia NORT
  const fora = { status: { notIn: ["EXECUCAO", "PERDA"] }, ...SEM_NORT_LISTA, AND: [{ NOT: { titulo: { startsWith: "RECEBIDO DIRETO DO CLIENTE" } } }] };   // v1592 — a entrada do PIX direto (título antecipado) não aparece como outra conta: fica no título original   // v830 — a paga da NORT aparece nos pagos   // v135: execução e perda têm guias próprias
  const [titulos, atrasados, criticas, contas, parceiros, recs, periodo, vencTot] = await Promise.all([
    prisma.finTitulo.findMany({ where: { tipo, ...fora, competencia: { gte: de, lte: ate } }, orderBy: [{ vencimento: "asc" }, { id: "asc" }], include: COM_ANEXOS }),
    // em aberto de meses anteriores (vencidos) — aparecem sempre
    prisma.finTitulo.findMany({ where: { ...SEM_NORT, tipo, status: "ABERTO", competencia: { lt: de } }, orderBy: { vencimento: "asc" }, include: COM_ANEXOS }),
    // recorrências do mês atual (e anteriores em aberto) com valor ainda não conferido
    prisma.finTitulo.findMany({ where: { ...SEM_NORT, tipo, recorrenciaId: { not: null }, valorConfirmado: false, status: "ABERTO", competencia: { lte: hoje } }, orderBy: { vencimento: "asc" } }),
    prisma.finConta.findMany({ orderBy: { codigo: "asc" }, select: { id: true, codigo: true, nome: true, ativo: true } }),
    prisma.finTitulo.findMany({ where: { tipo }, distinct: ["parceiro"], select: { parceiro: true, documento: true }, orderBy: { parceiro: "asc" }, take: 2000 }),
    prisma.finRecorrencia.findMany({ where: { tipo }, orderBy: { titulo: "asc" } }),
    // lista do período escolhido (de / até, por vencimento)
    dIni ? prisma.finTitulo.findMany({ where: { tipo, ...fora, vencimento: { gte: dataUTC(dIni), lte: dataUTC(dFim) } }, orderBy: [{ vencimento: "asc" }, { id: "asc" }], include: COM_ANEXOS }) : null,
    // vencido total: tudo em aberto com vencimento antes de hoje, de qualquer mês
    prisma.finTitulo.aggregate({ where: { ...SEM_NORT, tipo, status: "ABERTO", vencimento: { lt: hojeUTC } }, _sum: { valor: true }, _count: true }),
  ]);
  // crítica: contas em aberto sem conta-caixa (as contas da semana se rateiam pelos itens e ficam fora)
  const abertas = await prisma.finTitulo.findMany({ where: { ...SEM_NORT, tipo, status: "ABERTO" }, orderBy: { vencimento: "asc" }, include: COM_ANEXOS });
  const semConta = abertas.filter((t) => !String(t.chaveImport || "").startsWith("SEMANA|")
    && !(Array.isArray(t.rateio) && t.rateio.some((r) => Number(r.contaId) && Number(r.pct) > 0)));
  // contas com crítica a conferir (qualquer data) — filtro "Críticas"
  const comCritica = (await prisma.finTitulo.findMany({ where: { ...SEM_NORT, tipo, critica: { not: null }, status: { notIn: ["CANCELADO"] } }, orderBy: { vencimento: "asc" }, include: COM_ANEXOS }))
    .filter((t) => t.criticaVista !== t.critica);   // v196: vistadas saem do botão (a linha continua vermelha)
  const protestados = tipo === "PAGAR" ? abertas.filter((t) => t.protesto && typeof t.protesto === "object") : [];   // v1773 — filtro "Protestados" (qualquer vencimento)
  if (tipo === "PAGAR") { try { await (await import("@/lib/finNfsCompras")).ligarNfsComprasAoFiscal(); } catch (e) { console.log("nfs compras/fiscal:", e.message); } }   // v1393
  const nfsPendentes = tipo === "PAGAR" ? await prisma.notaFiscal.count({ where: { finIgnorada: false, titulos: { none: {} } } }) : 0;
  // v178 — situação de cada recorrência no mês atual e no próximo (para achar a que "sumiu")
  const recTit = recs.length ? await prisma.finTitulo.findMany({ where: { recorrenciaId: { in: recs.map((r) => r.id) }, competencia: { gte: hoje, lte: somaMes(hoje, 1) } },
    select: { id: true, recorrenciaId: true, competencia: true, status: true, vencimento: true, valor: true } }) : [];
  const situacaoRec = (r) => recTit.filter((t) => t.recorrenciaId === r.id).sort((a, b) => a.competencia.localeCompare(b.competencia))
    .map((t) => ({ id: t.id, competencia: t.competencia, status: t.status, vencimento: t.vencimento.toISOString().slice(0, 10), valor: Number(t.valor) }));
  // v273 — conta da semana com baixas parciais: em aberto aparece só o SALDO (valor − itens já pagos)
  // v1079 — folha / adiantamento com lançamento por pessoa: tratados como a conta da semana (saldo, busca e abrir por pessoa)
  const vis = [...new Set([...titulos, ...atrasados, ...(periodo || [])].map((t) => t.id))];
  const porPessoa = new Set(vis.length ? (await prisma.finSemanaItem.groupBy({ by: ["tituloId"], where: { tituloId: { in: vis }, grupo: { in: ["FOLHA", "ADIANTAMENTO", "FERIAS", "PESSOAL"] } } }).catch(() => [])).map((g) => g.tituloId) : []);
  const ehSem = (t) => String(t.chaveImport || "").startsWith("SEMANA|") || porPessoa.has(t.id);
  const semAb = [...titulos, ...atrasados, ...(periodo || [])].filter((t) => t.status === "ABERTO" && ehSem(t)).map((t) => t.id);
  const pagosSem = semAb.length ? await prisma.finSemanaItem.groupBy({ by: ["tituloId"], where: { tituloId: { in: [...new Set(semAb)] }, pago: true }, _sum: { valor: true } }).catch(() => []) : [];
  const pagoDe = Object.fromEntries(pagosSem.map((g) => [g.tituloId, Number(g._sum.valor || 0)]));
  // v697 — conta recorrente que vem da Matriz de custos ganha o "M" na lista
  const recM = new Set(recs.filter((r) => /^(MATRIZ|NORT)\|/.test(String(r.chaveOrigem || ""))).map((r) => r.id));
  const tituloOutM = (t) => { const o = tituloOut(t); return o.recorrenciaId && recM.has(o.recorrenciaId) ? { ...o, recMatriz: true } : o; };
  // v831 — "ajustar parcelas" só aparece quando as parcelas em aberto do pedido ainda não fecham o total
  const ajustaveis = new Set();
  if (tipo === "RECEBER") {
    const cand = [...titulos, ...(periodo || [])].filter((t) => t.status === "PAGO" && String(t.chaveImport || "").startsWith("PED|") && t.valorPago != null && Math.abs(Number(t.valorPago) - Number(t.valor)) >= 0.01);
    const { ajusteParcelasPedido } = await import("@/lib/finAjustePedido");
    const vistos = new Map();
    for (const t of cand) { const nped = String(t.chaveImport).split("|")[1]; if (!vistos.has(nped)) vistos.set(nped, !!(await ajusteParcelasPedido(t).catch(() => null))); if (vistos.get(nped)) ajustaveis.add(t.id); }
  }
  const saida = (t) => {
    const o0 = tituloOutM(t), p = pagoDe[t.id];
    const o = ajustaveis.has(t.id) ? { ...o0, ajustavel: true } : o0;
    return p > 0 && t.status === "ABERTO" ? { ...o, valorTotal: o.valor, pagoParcial: Math.round(p * 100) / 100, valor: Math.round((o.valor - p) * 100) / 100 } : o;
  };
  // v338 — vencido total desconta o pago parcial de TODAS as contas da semana vencidas (não só as anteriores ao período)
  const semVenc = await prisma.finTitulo.findMany({ where: { tipo, status: "ABERTO", vencimento: { lt: hojeUTC }, chaveImport: { startsWith: "SEMANA|" } }, select: { id: true } }).catch(() => []);
  const faltam = semVenc.map((t) => t.id).filter((id) => !(id in pagoDe));
  if (faltam.length) for (const g of await prisma.finSemanaItem.groupBy({ by: ["tituloId"], where: { tituloId: { in: faltam }, pago: true }, _sum: { valor: true } }).catch(() => [])) pagoDe[g.tituloId] = Number(g._sum.valor || 0);
  const vencPago = semVenc.reduce((s0, t) => s0 + (pagoDe[t.id] || 0), 0);
  // v952 — busca dentro das contas da semana (freelancers e terceirizados): nome, setor, PIX, pedidos e valor de cada item
  const semIds = [...new Set([...titulos, ...atrasados, ...(periodo || [])].filter(ehSem).map((t) => t.id))];
  const itensSem = {};
  if (semIds.length) for (const it of await prisma.finSemanaItem.findMany({ where: { tituloId: { in: semIds } }, select: { tituloId: true, nome: true, setor: true, chavePix: true, descricao: true, linhas: true, valor: true, observacao: true, justificativa: true } }).catch(() => [])) {
    const ped = Array.isArray(it.linhas) ? it.linhas.map((l) => [l?.pedido, l?.item].filter(Boolean).join(" ")).join(" ") : "";
    (itensSem[it.tituloId] ||= []).push({ n: it.nome, v: Number(it.valor), x: [it.nome, it.setor, it.chavePix, it.descricao, ped, it.observacao, it.justificativa].filter(Boolean).join(" ") });
  }
  const comItens = (o0) => { const o = porPessoa.has(o0.id) ? { ...o0, porPessoa: true } : o0; return itensSem[o.id] ? { ...o, itensBusca: itensSem[o.id] } : o; };
  return Response.json({
    tipo, de, ate, autoMatriz, dIni, dFim, dedupCompras,
    periodo: periodo ? periodo.map((t) => comItens(saida(t))) : null,
    semConta: semConta.map(tituloOutM), comCritica: comCritica.map(tituloOutM), protestados: protestados.map(tituloOutM),
    vencidoTotal: Number(vencTot._sum.valor || 0) - vencPago, vencidoTotalQtd: vencTot._count || 0,
    titulos: titulos.map((t) => comItens(saida(t))), atrasados: atrasados.map((t) => comItens(saida(t))), criticas: criticas.map(tituloOutM),
    contas, parceiros: tipo === "PAGAR" ? await (await import("@/lib/finPix")).pixDosParceiros(parceiros).catch(() => parceiros) : parceiros, nfsPendentes, recorrencias: recs.map((r) => ({ ...r, valor: Number(r.valor), situacao: situacaoRec(r) })),
  });
}

// POST → novo título manual (ou recorrência, que gera as previsões)
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioMaster(b.usuarioId);
  if (!u) return negado();
  const tipo = TIPOS.includes(b.tipo) ? b.tipo : "PAGAR";
  const titulo = String(b.titulo || "").trim().toUpperCase();
  const parceiro = String(b.parceiro || "").trim().toUpperCase();
  const valor = r2(b.valor);
  if (!titulo || !parceiro) return Response.json({ error: "Informe título e " + (tipo === "PAGAR" ? "fornecedor." : "cliente.") }, { status: 400 });
  if (!(valor > 0)) return Response.json({ error: "Informe um valor maior que zero." }, { status: 400 });
  if (!b.vencimento) return Response.json({ error: "Informe o vencimento." }, { status: 400 });
  const rt = validarRateio(b.rateio);
  if (rt.erro) return Response.json({ error: rt.erro }, { status: 400 });
  // v1131 — despesa dividida entre pedidos (só conta a pagar comum)
  const PD = tipo === "PAGAR" && !b.recorrente && Array.isArray(b.pedidos) ? await import("@/lib/finTituloPedidos") : null;
  const vp = PD ? PD.validarPedidos(b.pedidos, valor) : { itens: null };
  if (vp.erro) return Response.json({ error: vp.erro }, { status: 400 });
  if (PD && vp.itens?.length) { const falta = await PD.conferirPedidosExistem(vp.itens); if (falta) return Response.json({ error: falta }, { status: 400 }); }
  if (tipo === "PAGAR" && b.chavePix) { const { lembrarPix } = await import("@/lib/finPix"); await lembrarPix(parceiro, b.documento, b.chavePix); }   // v698
  const base = { tipo, titulo, parceiro, documento: so(b.documento) || null, rateio: rt.rateio, observacao: b.observacao || null, formaPagamento: b.formaPagamento ? String(b.formaPagamento).toUpperCase() : null, chavePix: String(b.chavePix || "").trim() || null };

  if (b.recorrente) {
    const inicio = mesDe(b.vencimento);
    const fim = b.fim ? String(b.fim).slice(0, 7) : null;
    if (fim && fim < inicio) return Response.json({ error: "O fim da recorrência é antes do início." }, { status: 400 });
    const dia = Number(String(b.vencimento).slice(8, 10));
    const periodicidade = Math.max(1, Math.min(12, Number(b.periodicidade) || 1));   // v697
    const { chavePix, ...baseRec } = base;   // v822 — #78: a recorrência não tem chave PIX (criar dava erro); vai nos títulos gerados
    const r = await prisma.finRecorrencia.create({ data: { ...baseRec, valor, diaVencimento: dia, periodicidade, inicio, fim, criadoPorNome: nomeU(u) } });
    const n = await gerarRecorrencias(tipo);
    // o 1º mês é o que foi lançado agora: já nasce conferido e respeita a chave de previsão
    await prisma.finTitulo.updateMany({ where: { recorrenciaId: r.id, competencia: inicio }, data: { valorConfirmado: true, previsao: !!b.previsao, numeroDoc: b.numeroDoc || null, criadoPorId: u.id } });
    if (chavePix) await prisma.finTitulo.updateMany({ where: { recorrenciaId: r.id, chavePix: null }, data: { chavePix } });
    const primeiro = await prisma.finTitulo.findFirst({ where: { recorrenciaId: r.id }, orderBy: { competencia: "asc" }, select: { id: true } });
    return Response.json({ ok: true, recorrenciaId: r.id, gerados: n, id: primeiro?.id || null });
  }
  const t = await prisma.finTitulo.create({
    data: { ...base, numeroDoc: b.numeroDoc || null, valor, vencimento: dataUTC(b.vencimento), competencia: mesDe(b.vencimento), previsao: !!b.previsao, forma: "MANUAL", criadoPorId: u.id, criadoPorNome: nomeU(u) },
  });
  if (PD && vp.itens?.length) await PD.gravarPedidosTitulo(t.id, vp.itens, nomeU(u));
  return Response.json(tituloOut(t));
}
