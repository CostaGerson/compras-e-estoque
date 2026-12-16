export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { checarEstoqueMinimo } from "@/lib/estoqueMinimo";

const up = (v) => (v ? String(v).trim().toUpperCase() : null);
const dec = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  let s = String(v).trim().replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
};

const selArtigo = { id: true, nome: true, artigoInterno: true, cor: true, unidade: true, quantidade: true };

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  // v1698 — pedidos para a FME (autocompletar)
  if (sp.get("pedidos")) {
    const ps = await prisma.pedidoVenda.findMany({ where: { status: { not: "CANCELADO" } }, orderBy: { numero: "desc" }, take: 1500, select: { numero: true, cliente: true, status: true, emissao: true } });
    return Response.json(ps);
  }
  // v1698 — artigos das FPPs do pedido (aparecem primeiro na busca do material)
  if (sp.get("artigosPedido")) {
    const cis = await prisma.compraItem.findMany({ where: { pedidoNumero: String(sp.get("artigosPedido")) }, select: { demanda: true } });
    const ids = new Set();
    for (const c of cis) for (const d of Array.isArray(c.demanda) ? c.demanda : []) { if (d?.artigoId) ids.add(Number(d.artigoId)); if (d?.equiparadoA) ids.add(Number(d.equiparadoA)); }
    return Response.json({ ids: [...ids] });
  }
  // v1700 — sugestão de retirada: consumo previsto na FPP (consumo/peça × peças do pedido) − já retirado em FMEs,
  //   arredondado para volumes inteiros do estoque (ex.: previsto 51 m, rolos de 50 → 100 m em 2 rolos)
  if (sp.get("sugestao")) {
    const ped = String(sp.get("pedido") || ""), aid = Number(sp.get("artigoId")) || 0;
    const art = await prisma.artigo.findUnique({ where: { id: aid }, select: { quantidade: true, unidade: true } });
    if (!art || !ped) return Response.json({ error: "?" }, { status: 400 });
    const nU = (u) => { const t = String(u || "").toUpperCase(); return /^(M|MT|MTS|METRO|METROS)$/.test(t) ? "M" : /^(KG|KGS|QUILO)/.test(t) ? "KG" : /^(UN|UND|UNID|PC|PCS|PECA)/.test(t) ? "UN" : t; };
    const cis = await prisma.compraItem.findMany({ where: { pedidoNumero: ped }, select: { demanda: true } });
    let previsto = 0, uDem = null;
    for (const c of cis) for (const d of Array.isArray(c.demanda) ? c.demanda : []) {
      if (d?.dispensado) continue;
      if (Number(d?.equiparadoA || d?.artigoId) !== aid && Number(d?.artigoId) !== aid) continue;
      previsto += Number(d.quantidade) || 0; uDem = uDem || d.unidade;
    }
    previsto = Math.round(previsto * 1000) / 1000;
    const its = await prisma.fmeItem.findMany({ where: { pedidoNumero: ped, artigoId: aid, fme: { excluidoEm: null } }, select: { qtdRetirada: true, qtdDevolvida: true } });
    const jaRetirado = Math.round(its.reduce((t, i) => t + (Number(i.qtdRetirada) || 0) - (Number(i.qtdDevolvida) || 0), 0) * 1000) / 1000;
    const saldo = Number(art.quantidade) || 0;
    const mesmaUn = !uDem || nU(uDem) === nU(art.unidade);
    const falta = Math.max(0, Math.round((previsto - jaRetirado) * 1000) / 1000);
    // volumes ainda no estoque: o saldo fica nos mais novos (o consumo sai dos mais antigos)
    const vols = await prisma.estoqueVolume.findMany({ where: { artigoId: aid, excluidoEm: null }, orderBy: [{ entradaEm: "desc" }, { id: "desc" }], select: { id: true, quantidade: true } });
    let resta = saldo; const pecas = [];
    for (const v of vols) { if (resta <= 1e-9) break; const q = Math.min(Number(v.quantidade) || 0, resta); if (q > 1e-9) { pecas.push({ id: v.id, qtd: Math.round(q * 1000) / 1000, inteiro: q >= (Number(v.quantidade) || 0) - 1e-9 }); resta -= q; } }
    let escolha = [];
    if (falta > 0 && mesmaUn && pecas.length) {
      const pool = [...pecas]; let r = falta;
      while (r > 1e-9 && pool.length) {
        const cabem = pool.filter((x) => x.qtd >= r - 1e-9).sort((a, b) => a.qtd - b.qtd);
        if (cabem.length) { escolha.push(cabem[0]); pool.splice(pool.indexOf(cabem[0]), 1); r = 0; break; }
        pool.sort((a, b) => b.qtd - a.qtd); const g = pool.shift(); escolha.push(g); r -= g.qtd;
      }
    }
    const somaVol = Math.round(escolha.reduce((t, x) => t + x.qtd, 0) * 1000) / 1000;
    const sugerido = !mesmaUn || falta <= 0 ? 0 : escolha.length ? somaVol : Math.min(falta, saldo);
    return Response.json({ previsto, unidadePrevisto: uDem, jaRetirado, falta, saldo, unidade: art.unidade, mesmaUn,
      volumes: escolha.map((x) => ({ codigo: `VOL${String(x.id).padStart(7, "0")}`, qtd: x.qtd, inteiro: x.inteiro })), sugerido: Math.round(sugerido * 1000) / 1000 });
  }
  // v1698 — matéria-prima retirada para um pedido (DRE do pedido)
  if (sp.get("pedido")) {
    const its = await prisma.fmeItem.findMany({ where: { pedidoNumero: String(sp.get("pedido")), fme: { excluidoEm: null } }, orderBy: { id: "asc" },
      include: { fme: { select: { numero: true, data: true, responsavelSetor: true } }, artigo: { select: { nome: true, artigoInterno: true, cor: true, unidade: true, valorUnitario: true } } } });
    const l = its.map((i) => { const ret = Number(i.qtdRetirada) || 0, dev = Number(i.qtdDevolvida) || 0, vu = Number(i.valorUnitario ?? i.artigo?.valorUnitario ?? 0) || 0;
      return { id: i.id, fme: i.fme.numero, data: i.fme.data, solicitante: i.fme.responsavelSetor, material: i.artigo?.artigoInterno || i.nomeItem || i.artigo?.nome, cor: i.cor || i.artigo?.cor, unidade: i.unidade || i.artigo?.unidade,
        retirado: ret, devolvido: dev, consumido: Math.round((ret - dev) * 1000) / 1000, valorUnitario: vu, custo: Math.round((ret - dev) * vu * 100) / 100 }; });
    return Response.json({ itens: l, total: Math.round(l.reduce((s0, x) => s0 + x.custo, 0) * 100) / 100 });
  }
  // v1699 — lixeira: some de vez depois de 30 dias
  const limite = new Date(Date.now() - 30 * 86400e3);
  const velhas = await prisma.fme.findMany({ where: { excluidoEm: { lt: limite } }, select: { id: true } }).catch(() => []);
  if (velhas.length) { const ids = velhas.map((x) => x.id); await prisma.estoqueMovimentacao.deleteMany({ where: { fmeId: { in: ids } } }).catch(() => null); await prisma.fme.deleteMany({ where: { id: { in: ids } } }).catch(() => null); }
  const lixeira = !!sp.get("lixeira");
  const fmes = await prisma.fme.findMany({ where: lixeira ? { excluidoEm: { not: null } } : { excluidoEm: null },
    orderBy: { createdAt: "desc" },
    include: { itens: { include: { artigo: { select: selArtigo } } } },
  });
  return Response.json(fmes);
}

// próximo número FME0001, FME0002…
async function proximoNumero() {
  const ult = await prisma.fme.findFirst({ orderBy: { id: "desc" }, select: { numero: true } });
  let n = 0;
  if (ult?.numero) { const m = String(ult.numero).match(/(\d+)/); if (m) n = parseInt(m[1], 10); }
  return "FME" + String(n + 1).padStart(4, "0");
}

export async function POST(req) {
  const b = await req.json();
  // v1698 — solicitante = usuário logado; o setor sai do cadastro dele (sem campo na tela)
  const SETORES = ["FINANCEIRO", "PCP", "COMPRAS", "ESTOQUE", "CORTE", "EXPEDICAO", "ADMINISTRATIVO", "RH", "PRODUCAO", "COMERCIAL", "BORDADO", "SILK"];
  let setor = b.setorDemandante || b.setor;
  if (!setor && b.solicitanteId) { const us = await prisma.usuario.findUnique({ where: { id: Number(b.solicitanteId) || 0 }, select: { setor: true } }).catch(() => null); setor = us?.setor; }
  if (!SETORES.includes(setor)) setor = "PRODUCAO";
  const solicitante = up(b.solicitante || b.responsavelSetor);
  const responsavelEstoque = b.responsavelEstoque ? Number(b.responsavelEstoque) : null;
  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (!setor) return Response.json({ error: "Informe o setor demandante" }, { status: 400 });
  if (!itens.length) return Response.json({ error: "Inclua ao menos um material" }, { status: 400 });

  // valida cada item: existe, ativo, e tem saldo suficiente
  const prep = [];
  for (const it of itens) {
    const artigoId = Number(it.artigoId);
    const qtd = dec(it.qtdRetirada ?? it.quantidade);
    if (!artigoId) return Response.json({ error: "Item sem material selecionado" }, { status: 400 });
    if (!qtd || qtd <= 0) return Response.json({ error: "Quantidade inválida em um dos itens" }, { status: 400 });
    const art = await prisma.artigo.findUnique({ where: { id: artigoId } });
    if (!art || !art.ativo) return Response.json({ error: "Material inexistente no estoque" }, { status: 400 });
    const saldo = Number(art.quantidade) || 0;
    if (qtd > saldo) return Response.json({ error: `Saldo insuficiente de ${art.nome} (disponível ${saldo})` }, { status: 400 });
    prep.push({ art, qtd, pp: up(it.pedidoProducao), ped: it.pedidoNumero ? String(it.pedidoNumero).trim() : null });
  }

  const numero = await proximoNumero();

  // cria a FME, os itens, as movimentações de SAÍDA e baixa o saldo — numa transação
  const fme = await prisma.$transaction(async (tx) => {
    const novo = await tx.fme.create({
      data: { numero, setorDemandante: setor, responsavelSetor: solicitante, responsavelEstoque },
    });
    for (const p of prep) {
      await tx.fmeItem.create({
        data: {
          fmeId: novo.id, artigoId: p.art.id, qtdRetirada: p.qtd,
          pedidoProducao: p.pp || p.ped, pedidoNumero: p.ped, valorUnitario: p.art.valorUnitario ?? null, nomeItem: p.art.artigoInterno || p.art.nome, cor: p.art.cor, unidade: p.art.unidade,
        },
      });
      await tx.estoqueMovimentacao.create({
        data: { artigoId: p.art.id, tipo: "SAIDA", quantidade: p.qtd, fmeId: novo.id, usuarioId: responsavelEstoque, perfil: b.perfil || null, criadoPorNome: solicitante || null,
          observacao: `${numero}${p.ped ? ` · PEDIDO ${p.ped}` : ""}`.slice(0, 300) },
      });
      await tx.artigo.update({ where: { id: p.art.id }, data: { quantidade: (Number(p.art.quantidade) || 0) - p.qtd } });
    }
    return novo;
  });

  // após baixar o estoque, avisa se algum artigo cruzou o estoque mínimo
  for (const p of prep) await checarEstoqueMinimo(prisma, p.art.id, responsavelEstoque).catch(() => {});

  const completo = await prisma.fme.findUnique({ where: { id: fme.id }, include: { itens: { include: { artigo: { select: selArtigo } } } } });
  return Response.json(completo, { status: 201 });
}
