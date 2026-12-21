// v1364 — faturamento Meridian → NORT (pedido de estoque da loja ou produção para cliente da NORT)
//   · NF com METADE do custo de produção da FPP, sem duplicatas (a NF não gera contas)
//   · conta a receber da NORT (acerto, guia NORT) com o custo TOTAL das peças da NF — o Portal NORT espelha como conta a pagar
//   · pedido de ESTOQUE: as peças da NF entram no estoque da SEDE (Peças prontas); para a loja, FME SEDE → LOJA
//   · produção para cliente da NORT: faturado pela Meridian = disponível para entrega no Portal NORT
import { prisma } from "@/lib/prisma";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => Number(String(v ?? "").replace(",", ".")) || 0;
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dUTC = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);

// pedido da NORT? (lançado pelo canal NORT/loja ou vindo do sistema da NORT)
// v1730 — todo pedido para a NORT (cliente com o CNPJ da NORT) segue a dinâmica NORT, com ou sem a marcação do canal:
//   NF da Meridian com metade do custo da FPP, conta = acerto NORT (custo total), sem as contas a receber de venda normal.
export const RAIZ_NORT = "55116246";
export const ehCnpjNort = (d) => String(d || "").replace(/\D/g, "").startsWith(RAIZ_NORT);
export async function pedidoNortInfo(p) {
  if (!p?.numero) return null;
  const pp = await prisma.pp.findFirst({ where: { numero: String(p.numero) }, select: { id: true, canalVenda: true, extRef: true, nortEstoque: true, nortAcertoNf: true, interno: true, clienteCnpj: true } }).catch(() => null);
  if (!pp) return null;
  if (pp.canalVenda || String(pp.extRef || "").startsWith("NORT|")) return { ppId: pp.id, canal: pp.canalVenda || "NORT", estoque: !!pp.nortEstoque, acertoNf: !!pp.nortAcertoNf };
  let doc = pp.clienteCnpj || p.cnpj;
  if (!doc && !pp.interno) doc = (await prisma.pedidoVenda.findUnique({ where: { numero: String(p.numero) }, select: { cnpj: true } }).catch(() => null))?.cnpj;
  if (!pp.interno && ehCnpjNort(doc)) return { ppId: pp.id, canal: "NORT", estoque: !!pp.nortEstoque, acertoNf: true, porCnpj: true };
  return null;
}
export async function numerosPedidosNort() {
  const l = await prisma.pp.findMany({ where: { numero: { not: null }, OR: [{ canalVenda: { not: null } }, { extRef: { startsWith: "NORT|" } }, { clienteCnpj: { not: null }, interno: false }] }, select: { numero: true, canalVenda: true, extRef: true, clienteCnpj: true } }).catch(() => []);
  return new Set(l.filter((x) => x.canalVenda || String(x.extRef || "").startsWith("NORT|") || ehCnpjNort(x.clienteCnpj)).map((x) => x.numero));
}
// v1730 — pedido para a NORT: a conta é o acerto; as contas a receber de venda normal (entrada / parcelas do pedido) em aberto saem
export async function cancelarContasVendaNort(numero, quem) {
  const ts = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: "ABERTO", chaveImport: { startsWith: `PED|${numero}|` } }, select: { id: true, observacao: true } });
  for (const t of ts) await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem || "SISTEMA",
    observacao: [t.observacao, `PEDIDO PARA A NORT: A CONTA É O ACERTO NORT (CUSTO DA FPP), NÃO A VENDA`].filter(Boolean).join(" · ").slice(0, 4000) } });
  if (ts.length) try { await (await import("@/lib/comissoes")).sincronizarComissoes(numero, quem || "SISTEMA"); } catch {}
  return ts.length;
}
const CORTE_POR_CNPJ = "2026-12-21";   // NF emitida antes da regra por CNPJ fica como saiu (ex.: venda normal 26115030 · NF 2152)

export async function faturarNort(numero, emissaoId, itensNota, u) {
  const quem = u?.nome ? [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase() : "SISTEMA";
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  const info = await pedidoNortInfo(p);
  if (!p || !info) return { aplica: false };
  const pp = await prisma.pp.findUnique({ where: { id: info.ppId }, include: { itens: { orderBy: { id: "asc" }, select: { id: true, itemPadraoId: true, fppId: true, descricao: true } } } });
  const em = await prisma.nfeEmissao.findUnique({ where: { id: Number(emissaoId) }, select: { numero: true, chave: true, dados: true } });
  const its = (Array.isArray(itensNota) ? itensNota : em?.dados?.itensPedido || []).filter((i) => num(i.qtd) > 0);
  const itensP = Array.isArray(p.itens) ? p.itens : [];
  const fppDe = (i) => Number(itensP[i.idx]?.fppId || pp.itens[i.idx]?.fppId) || null;
  const fpps = Object.fromEntries((await prisma.fpp.findMany({ where: { id: { in: its.map(fppDe).filter(Boolean) } }, select: { id: true, numero: true, custoProducao: true } })).map((f) => [f.id, f]));
  const out = { nf: em?.numero, acerto: null, estoque: null, faturado: false, avisos: [] };
  // acerto: custo total das peças desta NF
  // v1380 — também no pedido antigo (acerto ao efetivar) quando esse acerto não existe: a NF para a NORT nunca fica sem conta
  const semAcertoGeral = !info.acertoNf && !(await prisma.finTitulo.findFirst({ where: { chaveImport: `NORTPED|${p.numero}`, status: { not: "CANCELADO" } }, select: { id: true } }));
  if (info.acertoNf || semAcertoGeral) {
    let valor = 0; const linhas = [];
    for (const i of its) { const f = fpps[fppDe(i)]; const c = Number(f?.custoProducao) || 0; if (!c) { out.avisos.push(`${i.descricao}: FPP sem custo de produção (fora do acerto)`); continue; }
      valor += num(i.qtd) * c; linhas.push(`${num(i.qtd)} × ${i.descricao} (FPP ${String(f.numero || "").padStart(5, "0")} · R$ ${c.toFixed(2).replace(".", ",")})`); }
    valor = r2(valor);
    if (valor > 0) {
      const chave = `NORTPED|${p.numero}|NF${em?.numero}`;
      const dados = { tipo: "RECEBER", titulo: `NORT - PEDIDO ${p.numero} · NF ${em?.numero}`.slice(0, 190), parceiro: "NORT SPORTS", numeroDoc: `${p.numero} · NF ${em?.numero}`, emissao: dUTC(hojeSP()),
        valor, vencimento: dUTC(hojeSP()), competencia: hojeSP().slice(0, 7), previsao: false, rateio: [], forma: "PEDIDO",
        observacao: `Acerto NORT do pedido ${p.numero} · NF ${em?.numero} (a NF saiu com metade do custo): custo total de produção pela FPP.\n${linhas.join("\n")}`.slice(0, 4000) };
      const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: chave }, select: { id: true } });
      if (ja) await prisma.finTitulo.update({ where: { id: ja.id }, data: { ...dados, atualizadoPorNome: quem } });
      else await prisma.finTitulo.create({ data: { ...dados, chaveImport: chave, criadoPorNome: quem } });
      out.acerto = valor;
      if (info.porCnpj) out.contasCanceladas = await cancelarContasVendaNort(p.numero, quem);   // v1730
    }
  }
  // estoque da SEDE (pedido de estoque da loja)
  if (info.estoque) {
    const { registrarMovimentos, modeloNort } = await import("@/lib/nortInteg");
    const ips = [...new Set(its.map((i) => Number(pp.itens[i.idx]?.itemPadraoId)).filter(Boolean))];
    const nis = ips.length ? await prisma.nortItem.findMany({ where: { itemPadraoId: { in: ips } }, select: { nome: true, itemPadraoId: true } }) : [];
    const movs = [];
    its.forEach((i) => {
      const ip = Number(pp.itens[i.idx]?.itemPadraoId);
      const mod = nis.find((x) => x.itemPadraoId === ip);
      if (!mod) { out.avisos.push(`${i.descricao}: sem item no estoque da NORT (não entrou no estoque)`); return; }
      const nome = `${modeloNort(mod.nome)} ${String(i.tam || "").toUpperCase()}`.trim();
      movs.push({ id: `FAT-NF${em?.numero}-${i.idx}-${i.tam || "U"}`, nome, deposito: "SEDE", tipo: "ENTRADA", quantidade: num(i.qtd), ref: `NF ${em?.numero} · PEDIDO ${p.numero}` });
    });
    const rm = movs.length ? await registrarMovimentos(movs) : { gravados: 0, erros: [] };
    out.estoque = { pecas: movs.reduce((s, m) => s + m.quantidade, 0), gravados: rm.gravados };
    out.avisos.push(...(rm.erros || []));
  }
  // situação do pedido: peças faturadas pelas NF-e do ERP (sem as notas de entrega)
  const nfs = await prisma.nfeEmissao.findMany({ where: { pedidoNumero: p.numero, ambiente: "PRODUCAO", status: "AUTORIZADA", NOT: { origem: { in: ["PEDIDO_ENTREGA", "PEDIDO_REMESSA"] } } }, select: { numero: true, dados: true } });
  const pecasFat = nfs.reduce((s, x) => s + (x.dados?.itensPedido || []).reduce((a, i) => a + num(i.qtd), 0), 0);
  const total = Number(p.qtd) || itensP.reduce((s, i) => s + num(i.qtd), 0);
  const nums = nfs.map((x) => String(x.numero)).join(", ");
  const completo = total > 0 && pecasFat >= total;
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: completo
    ? { status: "FATURADO", faturadoEm: dUTC(hojeSP()), nfNumero: nums.slice(0, 190), qtEntregar: 0, vlEntregar: 0, faturamentoPendente: null, atualizadoPorNome: quem,
        obs: [p.obs, `FATURADO PARA A NORT: NF ${nums}${info.estoque ? " · PEÇAS NO ESTOQUE DA SEDE" : " · DISPONÍVEL PARA ENTREGA NO PORTAL NORT"}`].filter(Boolean).join(" · ").slice(0, 1000) }
    : { nfNumero: nums.slice(0, 190), qtEntregar: Math.max(0, total - pecasFat), faturamentoPendente: null, atualizadoPorNome: quem } });
  if (completo) await prisma.pp.update({ where: { id: pp.id }, data: { status: "FATURADO" } }).catch(() => null);
  out.faturado = completo;
  return out;
}

// v1380 — NF-e da Meridian para a NORT já autorizadas sem o acerto (pedido antigo sem acerto ao efetivar): lança o acerto da NF
let _garAc = 0;
export async function garantirAcertosNort() {
  if (Date.now() - _garAc < 10 * 60 * 1000) return 0;
  _garAc = Date.now();
  const l = await prisma.nfeEmissao.findMany({ where: { empresa: "MERIDIAN", ambiente: "PRODUCAO", status: "AUTORIZADA", origem: "PEDIDO", destDoc: "55116246000115", pedidoNumero: { not: null } }, select: { id: true, numero: true, pedidoNumero: true, createdAt: true }, orderBy: { id: "desc" }, take: 100 });
  // v1730 — pedido NORT só pelo CNPJ: só as NF emitidas a partir da regra nova (as antigas ficam como saíram, nos dois passos abaixo)
  const vale = new Set();
  for (const x of l) { const inf = await pedidoNortInfo({ numero: x.pedidoNumero }); if (inf && (!inf.porCnpj || new Date(x.createdAt).toISOString().slice(0, 10) >= CORTE_POR_CNPJ)) vale.add(x.id); }
  let n = 0;
  // v1381 — a NF para a NORT não gera conta (a conta é o acerto): cancela a conta "NF …" que o movimento fiscal criou antes (ex.: NF 2132)
  for (const x of l) {
    // v1543 — só pedido da NORT/loja (com acerto); venda normal para a NORT (ex.: 26115030, NF 2152) fica com a conta da NF
    if (!vale.has(x.id)) continue;   // v1543 · v1730
    const em = await prisma.nfeEmissao.findUnique({ where: { id: x.id }, select: { chave: true } });
    const fn = em?.chave ? await prisma.fiscalNota.findFirst({ where: { OR: [{ chave: em.chave }, { chaveRegistro: em.chave }] }, select: { id: true, parcelas: true } }) : null;
    const ids = (Array.isArray(fn?.parcelas) ? fn.parcelas : []).map((pc) => Number(pc.tituloId)).filter(Boolean);
    if (!ids.length) continue;
    const ts = await prisma.finTitulo.findMany({ where: { id: { in: ids }, status: "ABERTO", nossoNumero: null }, select: { id: true, observacao: true } });
    for (const t of ts) await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: "SISTEMA", observacao: [t.observacao, `NF ${x.numero} PARA A NORT: A CONTA É O ACERTO NORT DO PEDIDO ${x.pedidoNumero}`].filter(Boolean).join(" · ").slice(0, 1000) } }).catch(() => null);
    if (ts.length) await prisma.fiscalNota.update({ where: { id: fn.id }, data: { acao: "REGISTRADA", motivo: "NF PARA A NORT · CONTA NO ACERTO NORT", parcelas: fn.parcelas.map((pc) => ({ ...pc, situacao: "CANCELADA" })) } }).catch(() => null);
  }
  for (const x of l) {
    if (!vale.has(x.id)) continue;   // v1730
    if (await prisma.finTitulo.findFirst({ where: { chaveImport: { in: [`NORTPED|${x.pedidoNumero}|NF${x.numero}`, `NORTPED|${x.pedidoNumero}`] } }, select: { id: true } })) continue;
    const r = await faturarNort(x.pedidoNumero, x.id, null, null).catch((e) => ({ erro: e.message }));
    if (r?.acerto) n++;
  }
  return n;
}

// v1381 — Movimento fiscal da NORT › Faturamento disponível: pedidos NORT para cliente que já têm a NF da Meridian para a NORT
//   e ainda não foram (todo) faturados pela NORT ao cliente final (faturamento tardio)
export async function nortFaturaveis() {
  const { dadosTributarios } = await import("@/lib/tributario");
  const ambN = (await dadosTributarios()).empresas?.NORT?.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
  const pecas = (x) => (Array.isArray(x.dados?.itensPedido) ? x.dados.itensPedido : []).reduce((a, i) => a + num(i.qtd), 0);
  const mer = await prisma.nfeEmissao.findMany({ where: { empresa: "MERIDIAN", ambiente: "PRODUCAO", status: "AUTORIZADA", origem: "PEDIDO", destDoc: "55116246000115", pedidoNumero: { not: null } }, select: { numero: true, pedidoNumero: true, dados: true, valor: true } });
  // v1389 — serviço NORT (impressão DTF / sublimação): a NORT fatura direto ao cliente, sem NF da Meridian antes
  const serv = await prisma.pp.findMany({ where: { canalVenda: "NORT", tipoPedido: "SERVIÇO", numero: { not: null }, efetivadoEm: { not: null } }, select: { numero: true } }).catch(() => []);
  const numsServ = new Set(serv.map((x) => x.numero));
  const nums = [...new Set([...mer.map((x) => x.pedidoNumero), ...numsServ])];
  if (!nums.length) return { ambiente: ambN, pedidos: [] };
  const nor = await prisma.nfeEmissao.findMany({ where: { empresa: "NORT", ambiente: ambN, status: "AUTORIZADA", pedidoNumero: { in: nums } }, select: { numero: true, pedidoNumero: true, dados: true } });
  const pvs = await prisma.pedidoVenda.findMany({ where: { numero: { in: nums } }, select: { numero: true, cliente: true, total: true, qtd: true, itens: true, status: true, semNota: true } });
  const pps = await prisma.pp.findMany({ where: { numero: { in: nums } }, select: { numero: true, nortEstoque: true, clienteFinal: true } });
  const out = [];
  for (const n of nums) {
    const pp = pps.find((x) => x.numero === n);
    if (pp?.nortEstoque) continue;
    const pv = pvs.find((x) => x.numero === n);
    const ms = mer.filter((x) => x.pedidoNumero === n), ns = nor.filter((x) => x.pedidoNumero === n);
    const ehServ = numsServ.has(n);
    if (ehServ && (pv?.semNota || !["ANDAMENTO", "FATURADO"].includes(pv?.status || "ANDAMENTO"))) continue;
    const totIt = Number(pv?.qtd) || (Array.isArray(pv?.itens) ? pv.itens.reduce((a, i) => a + num(i.qtd), 0) : 0);
    const pm = ehServ ? totIt : ms.reduce((a, x) => a + pecas(x), 0), pn = ns.reduce((a, x) => a + pecas(x), 0);
    if (pm > 0 && pn >= pm) continue;
    const cf = pp?.clienteFinal && typeof pp.clienteFinal === "object" ? pp.clienteFinal : {};
    const totP = Number(pv?.qtd) || (Array.isArray(pv?.itens) ? pv.itens.reduce((a, i) => a + num(i.qtd), 0) : 0);
    out.push({ servico: ehServ || undefined, numero: n, cliente: String((cf.tipo === "PJ" ? cf.razaoSocial || cf.nome : cf.nome) || pv?.cliente || "").toUpperCase(), pedidoCliente: pv?.cliente || null,
      doc: String(cf.tipo === "PJ" ? cf.cnpj || "" : cf.cpf || cf.cnpj || "").replace(/\D/g, "") || null,
      nfsMeridian: ms.map((x) => x.numero), nfsNort: ns.map((x) => x.numero), pecasMeridian: pm, pecasNort: pn, pecasPedido: totP,
      valor: totP > 0 ? r2((Number(pv?.total) || 0) / totP * Math.max(0, pm - pn)) : r2(Number(pv?.total) || 0) });
  }
  return { ambiente: ambN, pedidos: out.sort((a, b) => String(a.numero).localeCompare(String(b.numero))) };
}

// v1390 — serviço NORT faturado SEM NF: marca o pedido (sem contas da Meridian) e lança o restante no financeiro da NORT
export async function faturarNortSemNf(numero, quem) {
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) }, select: { id: true, obs: true, status: true } });
  if (!p) return { error: "Pedido não encontrado." };
  const hoje = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date());
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { semNota: true, semNotaPor: quem || null, semNotaEm: new Date(),
    obs: [p.obs, `FATURADO PELA NORT SEM NF · ${quem || "SISTEMA"} · ${hoje}`].filter(Boolean).join(" · ").slice(0, 1000) } });
  let restante = null;
  try { restante = await (await import("@/lib/entradaPedido")).liberarRestante(numero, quem); } catch (e) { console.log("nort sem nf/restante:", e.message); }
  return { ok: true, restante };
}
