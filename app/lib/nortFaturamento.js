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
export async function pedidoNortInfo(p) {
  if (!p?.numero) return null;
  const pp = await prisma.pp.findFirst({ where: { numero: String(p.numero) }, select: { id: true, canalVenda: true, extRef: true, nortEstoque: true, nortAcertoNf: true, interno: true } }).catch(() => null);
  if (!pp || !(pp.canalVenda || String(pp.extRef || "").startsWith("NORT|"))) return null;
  return { ppId: pp.id, canal: pp.canalVenda || "NORT", estoque: !!pp.nortEstoque, acertoNf: !!pp.nortAcertoNf };
}
export async function numerosPedidosNort() {
  const l = await prisma.pp.findMany({ where: { numero: { not: null }, OR: [{ canalVenda: { not: null } }, { extRef: { startsWith: "NORT|" } }] }, select: { numero: true } }).catch(() => []);
  return new Set(l.map((x) => x.numero));
}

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
  const nfs = await prisma.nfeEmissao.findMany({ where: { pedidoNumero: p.numero, ambiente: "PRODUCAO", status: "AUTORIZADA", NOT: { origem: "PEDIDO_ENTREGA" } }, select: { numero: true, dados: true } });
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
  const l = await prisma.nfeEmissao.findMany({ where: { empresa: "MERIDIAN", ambiente: "PRODUCAO", status: "AUTORIZADA", origem: "PEDIDO", destDoc: "55116246000115", pedidoNumero: { not: null } }, select: { id: true, numero: true, pedidoNumero: true }, orderBy: { id: "desc" }, take: 100 });
  let n = 0;
  for (const x of l) {
    if (await prisma.finTitulo.findFirst({ where: { chaveImport: { in: [`NORTPED|${x.pedidoNumero}|NF${x.numero}`, `NORTPED|${x.pedidoNumero}`] } }, select: { id: true } })) continue;
    const r = await faturarNort(x.pedidoNumero, x.id, null, null).catch((e) => ({ erro: e.message }));
    if (r?.acerto) n++;
  }
  return n;
}
