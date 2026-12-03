// v404 — Levantamento: todas as demandas registradas (por item de pedido), sugestões de equiparação e consolidado por artigo
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { montarLevantamento, itensAbertos } from "@/lib/compras";

export async function GET() {
  const itens = await itensAbertos();
  const lev = montarLevantamento(itens);
  // v734 — quem lançou cada compra avulsa (para liberar a exclusão da demanda a essa pessoa)
  const avIds = [...new Set(itens.filter((i) => /^AV\d+$/.test(i.pedidoNumero)).map((i) => Number(i.pedidoNumero.slice(2))))];
  const av = avIds.length ? await prisma.compraAvulsa.findMany({ where: { id: { in: avIds } }, select: { id: true, criadoPorNome: true } }) : [];
  const autores = Object.fromEntries(av.map((c) => [`AV${c.id}`, c.criadoPorNome || null]));
  try { await anexarBancoPcp(lev.linhas, itens); } catch (e) { lev.avisoConsumo = `Banco de consumo do PCP: ${e.message}`; }   // v1354
  return Response.json({ ...lev, autores, itens: itens.length, pedidos: new Set(itens.map((i) => i.pedidoNumero)).size });
}

// v1354 — FPP × banco de consumo do PCP nas linhas de tecido (principal e forro)
async function anexarBancoPcp(linhas, itens) {
  const { opcoesDaLinha, papelTecido } = await import("@/lib/consumoPcp");
  const { itensDoPedido } = await import("@/lib/compras");
  const alvo = linhas.filter((l) => papelTecido(l.papel) && ["KG", "M"].includes(l.unidade) && !/^AV\d+$/.test(String(l.pedidoNumero)));
  if (!alvo.length) return;
  const peds = await prisma.pedidoVenda.findMany({ where: { numero: { in: [...new Set(alvo.map((l) => l.pedidoNumero))] } }, select: { numero: true, itens: true } });
  const itPed = {};
  for (const p of peds) { const brutos = Array.isArray(p.itens) ? p.itens : []; itensDoPedido(p).forEach((i, k) => { itPed[`${p.numero}|${i.chave}`] = { ...i, parametros: brutos[k]?.parametros || [] }; }); }
  const arts = Object.fromEntries((await prisma.artigo.findMany({ where: { id: { in: [...new Set(alvo.map((l) => l.artigoId).filter(Boolean))] } }, select: { id: true, categoria: true, tipoMalha: true, largura: true, rendimento: true } })).map((a) => [a.id, a]));
  for (const l of alvo) {
    const ip = itPed[`${l.pedidoNumero}|${l.chave}`];
    const modelagem = (ip?.parametros || []).find((x) => /^MODELAGEM$/i.test(String(x?.t || "").trim()))?.v;
    if (!modelagem) { l.banco = { semModelagem: true }; continue; }
    const fppQtd = l.consumoPcp ? Number(l.quantidadeFpp) : Number(l.quantidade);
    const o = await opcoesDaLinha({ modelagem, papel: l.papel, unidade: l.unidade, artigo: arts[l.artigoId], grade: ip?.grade, qtd: l.qtdPecas });
    if (!o) continue;
    l.banco = { ...o, fpp: { quantidade: fppQtd, consumoPorPeca: l.consumoPcp ? Number(l.consumoFppPorPeca) : Number(l.consumoPorPeca) }, escolhida: l.consumoPcp?.chave || "FPP" };
  }
}

// v1354 — { itemId, idx, escolha: "FPP" | chave da referência do banco do PCP } — troca o consumo da linha e guarda no produto
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const it = await prisma.compraItem.findUnique({ where: { id: Number(b.itemId) } });
  if (!it || it.status !== "LEVANTAMENTO") return Response.json({ error: "Item não está no levantamento." }, { status: 400 });
  const dem = Array.isArray(it.demanda) ? [...it.demanda] : [];
  const d = dem[Number(b.idx)];
  if (!d) return Response.json({ error: "Linha não encontrada." }, { status: 400 });
  const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
  const { codigoDaChave } = await import("@/lib/consumoPcp");
  if (b.escolha === "FPP") {
    if (d.consumoPcp) dem[Number(b.idx)] = (({ consumoPcp, quantidadeFpp, consumoFppPorPeca, ...resto }) => ({ ...resto, quantidade: r3(quantidadeFpp), consumoPorPeca: consumoFppPorPeca }))(d);
    await prisma.compraItem.update({ where: { id: it.id }, data: { demanda: dem } });
    await prisma.produtoConsumo.deleteMany({ where: { codigo: codigoDaChave(it.chave), papel: d.papel, pedidoNumero: it.pedidoNumero } }).catch(() => null);
    return Response.json({ ok: true });
  }
  // recalcula a opção escolhida no servidor (não confia no navegador)
  const linhas = [{ ...d, itemId: it.id, idx: Number(b.idx), pedidoNumero: it.pedidoNumero, chave: it.chave, qtdPecas: Number(it.quantidade) }];
  await anexarBancoPcp(linhas, [it]);
  const op = (linhas[0].banco?.opcoes || []).find((o) => o.chave === b.escolha);
  if (!op) return Response.json({ error: "Referência do banco do PCP não encontrada para este item." }, { status: 400 });
  if (!(op.quantidade > 0)) return Response.json({ error: d.unidade === "KG" ? "O artigo está sem rendimento (m/kg) no cadastro: sem ele não dá para converter os metros em kg." : "Consumo zerado." }, { status: 400 });
  const qtdFpp = d.consumoPcp ? Number(d.quantidadeFpp) : Number(d.quantidade), cFpp = d.consumoPcp ? Number(d.consumoFppPorPeca) : Number(d.consumoPorPeca);
  const quem = String(b.quem || "").toUpperCase() || null;
  dem[Number(b.idx)] = { ...d, quantidadeFpp: qtdFpp, consumoFppPorPeca: cFpp, quantidade: r3(op.quantidade), consumoPorPeca: op.consumoPorPeca,
    consumoPcp: { chave: op.chave, modelagem: linhas[0].banco.modelagem, tipo: op.tipo, largura: op.largura, mPorPeca: op.mPorPeca, consumoPorPeca: op.consumoPorPeca, qtdPecas: Number(it.quantidade), confianca: op.confianca, mapas: op.mapas, por: quem, em: new Date().toISOString() } };
  await prisma.compraItem.update({ where: { id: it.id }, data: { demanda: dem } });
  // guarda no produto: crítica na FPP e sugestão nas próximas FPPs
  const fpp = it.fppId ? await prisma.fpp.findUnique({ where: { id: it.fppId }, select: { id: true, numero: true, item: true, clienteId: true, clienteNome: true, entradas: true } }) : null;
  const artigoNome = fpp ? String((d.papel === "FORRO" ? fpp.entradas?.nomeArtigoForro : fpp.entradas?.nomeArtigo) || d.nome || "").trim().toUpperCase() : String(d.nome || "").toUpperCase();
  const dados = { modelagem: linhas[0].banco.modelagem, tecido: op.tecido, tipo: op.tipo, largura: op.largura, mPorPeca: op.mPorPeca, rendimento: linhas[0].banco.rendimento ?? null,
    unidade: d.unidade, consumoPorPeca: op.consumoPorPeca, consumoFpp: cFpp || null, fppId: fpp?.id || null, fppNumero: fpp?.numero || null, clienteId: fpp?.clienteId || null,
    cliente: fpp?.clienteNome || it.cliente || null, item: fpp?.item ? String(fpp.item).toUpperCase() : null, artigoNome, pedidoNumero: it.pedidoNumero, escolhidoPor: quem, vistoPor: null, vistoEm: null };
  await prisma.produtoConsumo.upsert({ where: { codigo_papel: { codigo: codigoDaChave(it.chave), papel: d.papel } }, create: { codigo: codigoDaChave(it.chave), papel: d.papel, ...dados }, update: dados });
  return Response.json({ ok: true, quantidade: r3(op.quantidade) });
}

// { de, para } junta as demandas do artigo "de" (menos detalhado) no "para"; { de, para: null } desfaz
export async function PATCH(req) {
  const b = await req.json().catch(() => ({}));
  const de = Number(b.de), para = b.para != null ? Number(b.para) : null;
  if (!de) return Response.json({ error: "Informe o artigo." }, { status: 400 });
  let n = 0;
  for (const it of await itensAbertos()) {
    let mudou = false;
    const dem = (it.demanda || []).map((d) => {
      if (d.artigoId !== de) return d;
      if (para ? d.equiparadoA : !d.equiparadoA) return d;
      mudou = true; n++;
      return { ...d, equiparadoA: para };
    });
    if (mudou) await prisma.compraItem.update({ where: { id: it.id }, data: { demanda: dem } });
  }
  return Response.json({ ok: true, linhas: n });
}
