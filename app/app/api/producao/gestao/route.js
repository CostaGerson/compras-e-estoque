// v420 — Produção › Gestão: lista + detalhe do pedido, obs e comentários com marcação
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { gestaoProducao, detalhePedido } from "@/lib/producaoGestao";

export async function GET(req) {
  { const sp0 = new URL(req.url).searchParams; if (sp0.get("puxarLayouts")) return Response.json(await (await import("@/lib/layoutFluxo")).puxarLayoutsDoPedido(sp0.get("puxarLayouts"))); }   // v1394
  const sp = new URL(req.url).searchParams;
  if (sp.get("auditoriaSefaz")) return Response.json(await (await import("@/lib/nfCancelamento")).auditoriaSefaz({ apos: Number(sp.get("apos")) || 0, limite: Number(sp.get("limite")) || 30, numeros: sp.get("numeros") ? sp.get("numeros").split(",") : null }).catch((e) => ({ erro: e.message })));   // v1549
  if (sp.get("cancelarIds")) return Response.json(await (await import("@/lib/nfCancelamento")).conferirCanceladasSefaz({ forcar: true, ids: sp.get("cancelarIds").split(",") }).catch((e) => ({ erro: e.message })));
  if (sp.get("conferirCanceladas")) return Response.json(await (await import("@/lib/nfCancelamento")).conferirCanceladasSefaz({ forcar: true, limite: Number(sp.get("limite")) || 40 }).catch((e) => ({ erro: e.message })));   // v1548
  if (sp.get("pixAbertos")) return Response.json({ atualizados: await (await import("@/lib/prestadores")).pixNosAbertos().catch((e) => e.message) });   // v1597
  if (sp.get("juntarSaldos")) return Response.json(await (await import("@/lib/finComprovantes")).juntarSaldosPequenos("SISTEMA").catch((e) => ({ erro: e.message })));   // v1566
  if (sp.get("recalcSemana")) return Response.json(await (await import("@/lib/finSemana")).recalcularAbertas().catch((e) => ({ erro: e.message })));   // v1570
  // v1572 — todas as NFs de um cliente em qualquer fonte (cadastro, movimento fiscal, KM, pedidos), sem limite de data
  if (sp.get("notasCliente")) {
    const q = sp.get("notasCliente").trim(), dig = q.replace(/\D/g, ""), nome = dig.length >= 8 ? null : q;
    const clis = await prisma.cliente.findMany({ where: { OR: [...(nome ? [{ razaoSocial: { contains: nome, mode: "insensitive" } }, { nomeFantasia: { contains: nome, mode: "insensitive" } }] : []), ...(dig.length >= 8 ? [{ cnpj: { startsWith: dig } }] : [])] }, select: { id: true, razaoSocial: true, cnpj: true, notas: true } });
    const docs = [...new Set([dig, ...clis.map((c) => c.cnpj)].filter((x) => x && x.length >= 8))];
    const nomes = [...new Set([nome, ...clis.map((c) => c.razaoSocial)].filter(Boolean))];
    const OR = (campoNome, campoDoc) => [...nomes.map((n) => ({ [campoNome]: { contains: n.split(" ").slice(0, 2).join(" "), mode: "insensitive" } })), ...docs.map((d) => ({ [campoDoc]: { startsWith: d } }))];
    const fis = await prisma.fiscalNota.findMany({ where: { OR: OR("parceiro", "documento") }, select: { id: true, tipo: true, modelo: true, numero: true, emissao: true, valor: true, chave: true, motivo: true, parceiro: true, documento: true, pedidoNumero: true }, orderBy: { emissao: "asc" } });
    const km = await prisma.kmNfSaida.findMany({ where: { OR: OR("cliente", "cnpj") }, orderBy: { emissao: "asc" } });
    const peds = await prisma.pedidoVenda.findMany({ where: { OR: OR("cliente", "cnpj") }, select: { numero: true, cliente: true, status: true, emissao: true, total: true, nfNumero: true, nfsFaturadas: true, fonte: true }, orderBy: { emissao: "asc" } });
    const kmPed = peds.length ? await prisma.kmNotaPedido.findMany({ where: { pedido: { in: peds.map((p) => p.numero) } } }) : [];
    const tit = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", OR: OR("parceiro", "documento") }, select: { id: true, numeroDoc: true, valor: true, vencimento: true, status: true, parceiro: true } });
    return Response.json({ clientes: clis, fiscal: fis.map((x) => ({ ...x, valor: Number(x.valor) })), km: km.map((x) => ({ ...x, valor: Number(x.valor) })), pedidos: peds.map((p) => ({ ...p, total: Number(p.total) })), kmNotaPedido: kmPed.map((x) => ({ ...x, valor: Number(x.valor) })), titulos: tit.map((t) => ({ ...t, valor: Number(t.valor) })) });
  }
  if (sp.get("remessasEntrega")) return Response.json(await (await import("@/lib/pedidoEntrega")).remessasPendentes().catch((e) => ({ erro: e.message })));   // v1578
  if (sp.get("aplicarRetorno") && sp.get("seq") && sp.get("alvo")) {   // v1594 — aplica um registro de retorno já guardado numa conta (casamento manual)
    const r = await prisma.finRetorno.findFirst({ where: { sequencia: sp.get("aplicarRetorno") }, orderBy: { id: "desc" } });
    if (!r) return Response.json({ erro: "retorno não encontrado" });
    return Response.json(await (await import("@/lib/finRetorno")).aplicarRetornos([{ arquivo: r.nome, seq: sp.get("seq"), alvo: { id: Number(sp.get("alvo")) } }], [{ nome: r.nome, conteudo: r.conteudo }], { quem: "SISTEMA (retorno reaplicado)" }));
  }
  if (sp.get("analisarRetorno")) {   // v1590 — reanalisa um retorno guardado (pela sequência) e mostra os registros de um nº de documento
    const r = await prisma.finRetorno.findFirst({ where: { sequencia: sp.get("analisarRetorno") }, orderBy: { id: "desc" } });
    if (!r) return Response.json({ erro: "retorno não encontrado" });
    const x = await (await import("@/lib/finRetorno")).analisarRetornos([{ nome: r.nome, conteudo: r.conteudo }]);
    const q = sp.get("doc") || "";
    const arqs = (x.arquivos || []).map((a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Array.isArray(v) ? v.filter((g) => !q || JSON.stringify(g).includes(q)) : v])));
    return Response.json({ arquivos: arqs });
  }
  if (sp.get("buscaRetorno")) {   // v1589 — procura um texto (nosso número, valor) nos arquivos de retorno guardados
    const q = sp.get("buscaRetorno"); const out = [];
    for (const r of await prisma.finRetorno.findMany({ select: { id: true, nome: true, sequencia: true, dataArquivo: true, conteudo: true }, orderBy: { id: "desc" }, take: 120 })) {
      const txt = Buffer.from(r.conteudo, "base64").toString("latin1");
      for (const l of txt.split(/\r?\n/)) if (l.includes(q)) out.push({ id: r.id, nome: r.nome, seq: r.sequencia, data: r.dataArquivo, linha: l });
    }
    return Response.json(out);
  }
  // v1563 — diagnóstico de pedidos (situação, faturamento, entrega, AAF)
  if (sp.get("diagPed")) { const ns = sp.get("diagPed").split(","); const ps = await prisma.pedidoVenda.findMany({ where: { OR: ns.map((n) => ({ numero: { contains: n.trim() } })) }, select: { numero: true, status: true, semNota: true, nfNumero: true, faturadoEm: true, nfsFaturadas: true, entregaGestao: true, interno: true, pagamento: true } });
    const aut = await prisma.pedidoAutFat.findMany({ where: { pedidoNumero: { in: ps.map((p) => p.numero) } } }).catch(() => []);
    return Response.json(ps.map((p) => ({ ...p, nfsFaturadas: (p.nfsFaturadas || []).map?.((x) => `${x.numero}@${x.emissao}`), pagamento: !!p.pagamento?.fechamento, aut: aut.filter((x) => x.pedidoNumero === p.numero).map((x) => x.status) }))); }
  // v1547 — situação de NF-e na SEFAZ pela chave
  if (sp.get("consultaNfe")) { const { consultarChave } = await import("@/lib/nfeSefaz"); return Response.json(await consultarChave(sp.get("consultaNfe"), sp.get("emp") || "MERIDIAN").catch((e) => ({ erro: e.message }))); }
  // v1540 — lança o restante da venda de um pedido NORT/loja já faturado (faturado antes da v1539)
  if (sp.get("restante")) return Response.json(await (await import("@/lib/entradaPedido")).liberarRestante(sp.get("restante"), "SISTEMA").catch((e) => ({ error: e.message })) || { nada: true });
  // v1525 — NFs de saída do KM (e do movimento fiscal) por nome/CNPJ do cliente
  if (sp.get("diagKmCliente")) {
    const q = sp.get("diagKmCliente").trim(), dig = q.replace(/\D/g, "");
    const desde = new Date(Date.now() - Number(sp.get("dias") || 365) * 864e5);
    const km = await prisma.kmNfSaida.findMany({ where: { emissao: { gte: desde }, OR: [{ cliente: { contains: q, mode: "insensitive" } }, ...(dig.length >= 8 ? [{ cnpj: { startsWith: dig } }] : [])] }, orderBy: { emissao: "desc" } });
    const fis = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", emissao: { gte: desde }, OR: [{ parceiro: { contains: q, mode: "insensitive" } }, ...(dig.length >= 8 ? [{ documento: { startsWith: dig } }] : [])] }, orderBy: { emissao: "desc" }, select: { numero: true, emissao: true, valor: true, parceiro: true, documento: true, natureza: true, pedidoNumero: true } });
    const ult = await prisma.kmNfSaida.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } });
    return Response.json({ ultimaSyncKm: ult?.updatedAt || null, km: km.map((x) => ({ numero: x.numero, emissao: x.emissao, valor: Number(x.valor), pedido: x.pedido, cliente: x.cliente, cnpj: x.cnpj, cancelada: !!x.canceladaEm })),
      fiscal: fis.map((x) => ({ ...x, valor: Number(x.valor) })) });
  }
  // v749 — diagnóstico: pedidos do portal e onde estão (pedido de venda, status, interno)
  if (sp.get("diagPortal")) {
    const pps = await prisma.pp.findMany({ where: { portalClienteId: { not: null } }, orderBy: { id: "desc" }, take: 30,
      select: { id: true, portalNumero: true, numero: true, status: true, portalStatus: true, efetivadoEm: true, interno: true, clienteNome: true } });
    const pv = await prisma.pedidoVenda.findMany({ where: { numero: { in: pps.map((p) => p.numero).filter(Boolean) } }, select: { numero: true, status: true, interno: true, fonte: true, cliente: true } });
    const V = Object.fromEntries(pv.map((v) => [v.numero, v]));
    return Response.json(pps.map((p) => ({ ...p, pedidoVenda: p.numero ? V[p.numero] || "NÃO EXISTE" : null })));
  }
  // v1298 — diagnóstico: contas a receber (qualquer cliente/status, inclusive canceladas) com estes valores
  if (sp.get("diagValor")) {
    const vs = sp.get("diagValor").split(",").map((x) => Number(x)).filter((x) => x > 0);
    const ts = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", OR: vs.map((v) => ({ valor: { gte: v - 0.02, lte: v + 0.02 } })) }, take: 100,
      select: { id: true, titulo: true, numeroDoc: true, documento: true, valor: true, status: true, vencimento: true, chaveImport: true, observacao: true } });
    return Response.json(ts.map((t) => ({ ...t, valor: Number(t.valor) })));
  }
  // v1327 — diagnóstico: contas marcadas como pagas num dia (baixa manual em lote por engano)
  if (sp.get("diagPagos")) {
    const d = sp.get("diagPagos"), ini = new Date(`${d}T03:00:00Z`), fim = new Date(ini.getTime() + 864e5);
    const ts = await prisma.finTitulo.findMany({ where: { status: "PAGO", OR: [{ updatedAt: { gte: ini, lt: fim } }, { dataPagamento: new Date(`${d}T00:00:00Z`) }] }, orderBy: [{ tipo: "asc" }, { vencimento: "asc" }],
      select: { id: true, tipo: true, titulo: true, parceiro: true, valor: true, valorPago: true, vencimento: true, dataPagamento: true, lancamentoId: true, atualizadoPorNome: true, updatedAt: true, nossoNumero: true, cobranca: true } });
    return Response.json(ts.map((t) => ({ ...t, valor: Number(t.valor), valorPago: t.valorPago != null ? Number(t.valorPago) : null })));
  }
  // v1333 — em que pedido do KM cada NF foi gerada (Monta notas)
  if (sp.get("diagNfErradas")) return Response.json(await (await import("@/lib/pedidos")).corrigirNfsPeloKm({ executar: false }));   // v1334 — prévia
  if (sp.get("diagNfKm")) {
    const nums = sp.get("diagNfKm").split(",").map((x) => x.trim().replace(/^0+(?=\d)/, "")).filter(Boolean);
    const l = await prisma.kmNotaPedido.findMany({ where: { numero: { in: nums } }, orderBy: [{ numero: "asc" }, { pedido: "asc" }] }).catch((e) => ({ error: e.message }));
    const tot = await prisma.kmNotaPedido.count().catch(() => null);
    return Response.json({ registros: tot, nfs: Array.isArray(l) ? l.map((x) => ({ ...x, valor: Number(x.valor), valorNf: x.valorNf != null ? Number(x.valorNf) : null })) : l });
  }
  // v1342 — diagnóstico: NFs do KM dos pedidos (por pedido e por CNPJ do cliente, últimos 120 dias)
  if (sp.get("diagKmPedidos")) {
    const nums = sp.get("diagKmPedidos").split(",").map((x) => x.trim()).filter(Boolean);
    const pv = await prisma.pedidoVenda.findMany({ where: { numero: { in: nums } }, select: { numero: true, cliente: true, cnpj: true, total: true } });
    const cnpjs = [...new Set(pv.map((p) => String(p.cnpj || "").replace(/\D/g, "")).filter(Boolean))];
    const desde = new Date(Date.now() - 120 * 864e5);
    const np = await prisma.kmNotaPedido.findMany({ where: { pedido: { in: nums } } });
    const nomes = [...new Set(pv.map((p) => String(p.cliente || "").trim().split(/\s+/)[0]).filter((x) => x.length >= 4))];   // v1344 — também pelo nome do cliente
    const ns = await prisma.kmNfSaida.findMany({ where: { OR: [{ pedido: { in: nums } }, { cnpj: { in: cnpjs }, emissao: { gte: desde } }, ...nomes.map((n) => ({ cliente: { contains: n, mode: "insensitive" }, emissao: { gte: desde } }))] }, orderBy: { emissao: "desc" } });
    const totKm = await prisma.kmNfSaida.count({ where: { emissao: { gte: desde } } });
    const ult = await prisma.kmNfSaida.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } });
    const N = (x) => (x == null ? null : Number(x));
    return Response.json({ ultimaSyncKm: ult?.updatedAt || null, totKm, pedidos: pv.map((p) => ({ ...p, total: N(p.total) })),
      notaPedido: np.map((x) => ({ ...x, valor: N(x.valor), valorNf: N(x.valorNf) })), nfsKm: ns.map((x) => ({ numero: x.numero, emissao: x.emissao, valor: N(x.valor), pedido: x.pedido, cliente: x.cliente, cnpj: x.cnpj, cancelada: !!x.canceladaEm })) });
  }
  // v1348 — NFs do Monta notas do KM de pedidos que não existem no ERP (pedido refeito no KM só para gerar a NF) e o pedido do ERP que bate
  if (sp.get("diagKmOrfaos")) {
    const so = (x) => String(x || "").replace(/\D/g, ""), z = (x) => String(x || "").replace(/^0+(?=\d)/, "");
    const km = await prisma.kmNotaPedido.findMany({ orderBy: { emissao: "desc" } });
    const ped = new Set((await prisma.pedidoVenda.findMany({ where: { numero: { in: [...new Set(km.map((x) => x.pedido))] } }, select: { numero: true } })).map((x) => x.numero));
    const excl = await (await import("@/lib/pedidoLixeira")).numerosExcluidos();
    const orf = km.filter((x) => !ped.has(x.pedido));
    const fns = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", numero: { in: [...new Set(orf.map((x) => z(x.numero)))] } }, select: { id: true, numero: true, documento: true, parceiro: true, valor: true, pedidoNumero: true, motivo: true, natureza: true } });
    const and = await prisma.pedidoVenda.findMany({ where: { status: { in: ["ANDAMENTO", "FATURADO"] } }, select: { numero: true, cliente: true, cnpj: true, total: true, vlEntregar: true, status: true, fonte: true, emissao: true, nfsFaturadas: true, nfNumero: true } });
    const out = orf.map((k) => {
      const fn = fns.find((f) => z(f.numero) === z(k.numero));
      const doc8 = so(fn?.documento).padStart(14, "0").slice(0, 8);
      const cands = fn ? and.filter((p) => so(p.cnpj) && so(p.cnpj).padStart(14, "0").slice(0, 8) === doc8).map((p) => {
        const saldo = p.vlEntregar != null ? Number(p.vlEntregar) : Number(p.total);
        const casada = (Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).some((n) => z(n.numero) === z(k.numero)) || String(p.nfNumero || "").split(/[,\s]+/).map(z).includes(z(k.numero));
        return { numero: p.numero, status: p.status, fonte: p.fonte, total: Number(p.total), saldo, casada, bateTotal: Math.abs(Number(p.total) - Number(k.valor)) <= Math.max(1, Number(k.valor) * 0.01), bateSaldo: Math.abs(saldo - Number(k.valor)) <= Math.max(1, Number(k.valor) * 0.01) };
      }).filter((c) => c.casada || c.bateTotal || c.bateSaldo) : [];
      return { nf: k.numero, pedidoKm: k.pedido, naLixeira: excl.has(k.pedido), emissao: k.emissao, valor: Number(k.valor), pecas: k.pecas, cliente: fn?.parceiro || null, nfNoMovimento: !!fn, nfLigadaA: fn?.pedidoNumero || null, candidatos: cands };
    });
    return Response.json({ totalMontaNotas: km.length, orfas: out.length, lista: out });
  }
  if (sp.get("contasPedido")) { const r = await (await import("@/lib/pedidoContas")).contasParaVincular(sp.get("contasPedido")); return Response.json(r, { status: r?.error ? 400 : 200 }); }   // v1336
  if (sp.get("diagBoletos")) return Response.json(await (await import("@/lib/boletos")).diagBoletos({ de: sp.get("de") || undefined, ate: sp.get("ate") || undefined, nfs: sp.get("nfs") ? sp.get("nfs").split(",") : null }));   // v1321
  if (sp.get("diagContas")) return Response.json(await (await import("@/lib/pedidos")).diagContasDoPedido(sp.get("diagContas")));   // v1295
  const n = sp.get("numero");
  if (n) {
    const d = await detalhePedido(n);
    return d ? Response.json(d) : Response.json({ error: "Pedido não encontrado." }, { status: 404 });
  }
  return Response.json(await gestaoProducao());
}

// { acao: "obs", numero, obs } · { acao: "comentar", numero, texto, mencoes: [ids], autorId, autorNome }
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const numero = String(b.numero || "");
  const p = await prisma.pedidoVenda.findFirst({ where: { numero }, select: { id: true, numero: true, cliente: true } });
  if (!p) return Response.json({ error: "Pedido não encontrado." }, { status: 404 });
  // v1515 — valor que vai ser faturado (NF) diferente da soma dos itens (ex.: mix de produtos): total e saldo a faturar passam a ser esse valor
  if (b.acao === "valorFaturar") {
    const { usuarioGerencial } = await import("@/lib/fin");
    const u = await usuarioGerencial(b.usuarioId);
    if (!u) return Response.json({ error: "Só master e diretoria." }, { status: 403 });
    const v = Math.round(Number(b.valor) * 100) / 100;
    if (!(v > 0)) return Response.json({ error: "Valor inválido." }, { status: 400 });
    const pv = await prisma.pedidoVenda.findUnique({ where: { id: p.id }, select: { total: true, vlEntregar: true, obs: true } });
    const fat = Math.max(0, Number(pv.total) - Number(pv.vlEntregar ?? pv.total));
    const quem = [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase();
    const brl = (x) => Number(x).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    await prisma.pedidoVenda.update({ where: { id: p.id }, data: { total: v, vlEntregar: Math.max(0, Math.round((v - fat) * 100) / 100), atualizadoPorNome: quem,
      obs: [pv.obs, `VALOR A FATURAR ${brl(v)} (ITENS SOMAVAM ${brl(pv.total)} — MIX DE PRODUTOS) · ${quem} · ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`].filter(Boolean).join(" · ").slice(0, 1000) } });
    try { const { operacaoAtual } = await import("@/lib/finAndamento"); await operacaoAtual(0); } catch {}
    return Response.json({ ok: true, total: v });
  }
  // v819 — pedido a faturar "sem nota" (ou desfazer): sai do a faturar e a demanda FATURAR em aberto é concluída
  if (b.acao === "semNota") {
    const v = !!b.valor;
    if (v) {   // v1544 · v1551 — cliente com fechamento: o pedido entra no fechamento em aberto (sem contas próprias)
      const F = await import("@/lib/fechamentos");
      const bl = await F.bloqueioFechamento(await prisma.pedidoVenda.findUnique({ where: { id: p.id }, select: { cnpj: true, interno: true } })).catch(() => null);
      if (bl) {
        const r = await F.entrarNoFechamento(p.numero, b.autorNome || "SISTEMA");
        if (r.error) return Response.json({ error: r.error }, { status: 400 });
        await prisma.admDemanda.updateMany({ where: { pedidoNumero: p.numero, tipo: "FATURAR", status: { not: "CONCLUIDA" } }, data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: b.autorNome || "SISTEMA", retorno: "PEDIDO NO FECHAMENTO DO CLIENTE" } }).catch(() => null);
        return Response.json(r);
      }
    }
    await prisma.pedidoVenda.update({ where: { id: p.id }, data: { semNota: v, semNotaPor: v ? b.autorNome || null : null, semNotaEm: v ? new Date() : null } });
    let lanc = { lancadas: [] };
    if (v && b.semContas) {   // v1291 — faturado sem NF e sem contas a receber (registro na observação do pedido)
      // v1339 — volta a valer para qualquer pedido (vendido ou interno)
      const pv = await prisma.pedidoVenda.findUnique({ where: { id: p.id }, select: { obs: true } });
      await prisma.pedidoVenda.update({ where: { id: p.id }, data: { obs: [pv?.obs, `FATURADO SEM NF E SEM CONTAS A RECEBER · ${b.autorNome || "SISTEMA"} · ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`].filter(Boolean).join("\n").slice(0, 1000) } }).catch(() => null);
    } else if (v && Array.isArray(b.parcelas)) {   // v1073 — contas a receber lançadas à mão
      const r = await (await import("@/lib/pedidoEfetivar")).lancarSemNotaManual(p.numero, b.autorNome || "SISTEMA", b.parcelas).catch((e) => ({ error: e.message }));
      if (r.error) { await prisma.pedidoVenda.update({ where: { id: p.id }, data: { semNota: false, semNotaPor: null, semNotaEm: null } }); return Response.json({ error: r.error }, { status: 400 }); }
      lanc = r;
    } else if (v) { try { lanc = await (await import("@/lib/pedidoEfetivar")).lancarSemNota(p.numero, b.autorNome || "SISTEMA"); } catch (e) { console.log("semNota/contas:", e.message); return Response.json({ error: `Marcado sem nota, mas as contas não foram lançadas: ${e.message}` }, { status: 500 }); } }   // v820 — sem nota continua no contas a receber
    if (v) await prisma.admDemanda.updateMany({ where: { pedidoNumero: p.numero, tipo: "FATURAR", status: { not: "CONCLUIDA" } },
      data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: b.autorNome || "SISTEMA", retorno: "PEDIDO MARCADO SEM NOTA" } }).catch(() => null);
    return Response.json({ ok: true, lancadas: lanc.lancadas });
  }
  // v1336 — contas a receber do pedido: vincular contas existentes
  if (b.acao === "contasConferidas") { const r = await (await import("@/lib/pedidoContas")).marcarConferido(p.numero, b.autorNome || null, b.obs || null); return Response.json(r, { status: r.error ? 400 : 200 }); }   // v1337
  if (b.acao === "vincularContas") {
    const r = await (await import("@/lib/pedidoContas")).vincularContas(p.numero, b.ids, b.autorNome || null);
    return Response.json(r, { status: r.error ? 400 : 200 });
  }
  // v1073 — prévia das contas a receber do pedido sem NF (sugestão pelo prazo de pagamento, editável na tela)
  if (b.acao === "semNotaPrevia") {
    const r = await (await import("@/lib/pedidoEfetivar")).previaSemNota(p.numero);
    return Response.json(r, { status: r.error ? 400 : 200 });
  }
  // v1074 — pedido do portal (Loja Way): código de rastreio → no portal aparece DESPACHADO com o código
  if (b.acao === "rastreio") {
    const r = await (await import("@/lib/portalCliente")).gravarRastreio(p.numero, b.codigo, b.autorNome || null);
    return Response.json(r, { status: r.error ? 400 : 200 });
  }
  if (b.acao === "obs") {
    await prisma.pedidoVenda.update({ where: { id: p.id }, data: { obs: String(b.obs || "").slice(0, 1000) || null, atualizadoPorNome: b.autorNome || null } });
    return Response.json({ ok: true });
  }
  if (b.acao === "comentar") {
    const texto = String(b.texto || "").trim().slice(0, 2000);
    if (!texto) return Response.json({ error: "Comentário vazio." }, { status: 400 });
    const ids = [...new Set((b.mencoes || []).map(Number).filter(Boolean))];
    const us = ids.length ? await prisma.usuario.findMany({ where: { id: { in: ids }, ativo: true }, select: { id: true, nome: true, sobrenome: true } }) : [];
    const c = await prisma.pedidoComentario.create({ data: { pedidoNumero: p.numero, autorId: b.autorId ? Number(b.autorId) : null, autorNome: b.autorNome || null, texto,
      mencoes: us.map((u) => ({ id: u.id, nome: [u.nome, u.sobrenome].filter(Boolean).join(" ") })) } });
    // quem foi marcado recebe mensagem
    const de = b.autorId ? Number(b.autorId) : null;
    if (de && us.length) await prisma.mensagem.createMany({ data: us.filter((u) => u.id !== de).map((u) => ({ deId: de, paraId: u.id, texto: `💬 Pedido ${p.numero} · ${p.cliente}: ${texto}`.slice(0, 2000) })) }).catch(() => null);
    return Response.json(c);
  }
  return Response.json({ error: "Ação?" }, { status: 400 });
}
