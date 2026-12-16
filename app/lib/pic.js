// v469 — PIC (pedido interno de compras) a partir do cruzamento com o estoque e OCs agrupadas por fornecedor
import { prisma } from "@/lib/prisma";
import { simularCruzamento, necessidade, ehAvulsa, pedidoDoItemAvulsa, pedidosDoItemAvulsa, aDefinir, gravarEquiparacaoAuto } from "@/lib/compras";
const juntaEnd = (o) => [[o.logradouro, o.numero].filter(Boolean).join(", "), o.complemento, o.bairro, [o.municipio, o.uf].filter(Boolean).join(" - "), o.cep ? `CEP ${o.cep}` : null].filter(Boolean).join(", ");

const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const num = (v) => { if (v === "" || v == null) return null; if (typeof v === "number") return Number.isFinite(v) ? v : null;   // v533 — número já vem com ponto decimal (correção pela NF): não tirar o ponto
  const n = Number(String(v).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const nomeForn = (f) => (f ? f.nomeFantasia || f.nome || f.razaoSocial || `#${f.id}` : null);

// gera o PIC com os itens que o estoque não atende (os marcados "compra" no cruzamento)
export async function gerarPic(quem) {
  const { artigos, atendidos, itens } = await simularCruzamento();
  const at = new Set(atendidos);
  const doCruz = itens.filter((i) => !at.has(i.id) && Object.keys(necessidade(i)).length);
  // v483 — itens reprovados no cruzamento (o operador mandou comprar mesmo havendo estoque)
  const reprov = (await prisma.compraItem.findMany({ where: { status: "REPROVADO" } })).filter((i) => Object.keys(necessidade(i)).length);
  const compra = [...doCruz, ...reprov];
  if (!compra.length) return { error: "Nenhum item para comprar: o estoque atende todo o levantamento." };
  // pedidos de origem por artigo
  const origem = {};
  for (const i of compra) for (const [a, q] of Object.entries(necessidade(i))) (origem[a] ||= []).push({ pedido: i.pedidoNumero, chave: i.chave, cliente: i.cliente, quantidade: r3(q), avulsa: ehAvulsa(i.pedidoNumero), reprovado: i.status === "REPROVADO" });
  const porArt = Object.fromEntries(artigos.map((a) => [String(a.artigoId), { ...a }]));
  for (const i of reprov) {
    for (const [a, q] of Object.entries(necessidade(i))) {
      if (!porArt[a]) { const d = (i.demanda || []).find((x) => String(x.equiparadoA || x.artigoId) === a) || {};
        porArt[a] = { artigoId: Number(a), nome: d.nome, cor: d.cor, codigo: d.codigo, largura: d.largura, unidade: d.unidade, embalagem: d.embalagem || null, fornecedorId: d.fornecedorId, comprar: 0, paraCompra: 0, sobra: 0 }; }
      porArt[a].comprar = r3((porArt[a].comprar || 0) + q); porArt[a].paraCompra = r3((porArt[a].paraCompra || 0) + q);
    }
  }
  const artDef = new Set(compra.filter(aDefinir).flatMap((i) => Object.keys(necessidade(i))));   // v592 — avulsa sem quantidade: o comprador define no PIC
  const linhas = Object.values(porArt).filter((a) => (a.comprar > 0 || artDef.has(String(a.artigoId))) && origem[a.artigoId]);
  if (!linhas.length) return { error: "O que falta já está coberto pela sobra do estoque." };
  const arts = Object.fromEntries((await prisma.artigo.findMany({ where: { id: { in: linhas.map((a) => a.artigoId) } }, select: { id: true, fornecedorId: true, valorUnitario: true } })).map((a) => [a.id, a]));
  const pic = await prisma.pic.create({ data: { numero: `TMP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, criadoPorNome: quem || null } });
  const numero = `PIC ${String(pic.id).padStart(4, "0")}`;
  await prisma.pic.update({ where: { id: pic.id }, data: { numero } });
  for (const a of linhas) {
    const q = a.embalagem ? Math.ceil(a.comprar / a.embalagem - 1e-9) * a.embalagem : a.comprar;
    await prisma.picItem.create({ data: {
      picId: pic.id, artigoId: a.artigoId, quantidade: r3(q),
      fornecedorId: arts[a.artigoId]?.fornecedorId || a.fornecedorId || null,
      valorUnitario: arts[a.artigoId]?.valorUnitario ?? null,
      info: { nome: a.nome, cor: a.cor || null, codigo: a.codigo || null, largura: a.largura || null, unidade: a.unidade, embalagem: a.embalagem || null, demanda: a.paraCompra, sobra: a.sobra, pedidos: origem[a.artigoId] },
    } });
  }
  await gravarEquiparacaoAuto(compra);   // v625
  await prisma.compraItem.updateMany({ where: { id: { in: compra.map((i) => i.id) } }, data: { status: "PIC", picId: pic.id } });
  // v613 — item com o tecido/malha principal coberto pelo estoque (falta só aviamento) já vai para o PCP
  const libNoPic = (await reavaliarLiberacao([pic.id])).filter((x) => !x.avulsa).length;
  return { ok: true, id: pic.id, numero, itens: compra.length, artigos: linhas.length, liberados: libNoPic };
}

// v1653 — valor da FPP de cada item do PIC (todos os artigos, não só aviamento):
//   1) média ponderada do valor da demanda (FPP) dos itens de pedido que geraram o PIC;
//   2) compra avulsa ligada a pedido(s): procura o artigo (ou um de nome parecido) na demanda das FPPs desses pedidos.
const normNome = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export async function previstoFppPorPicItem(pis) {
  const out = {};
  if (!pis?.length) return out;
  const cis = await prisma.compraItem.findMany({ where: { picId: { in: [...new Set(pis.map((x) => x.picId))] } }, select: { picId: true, demanda: true } });
  for (const pi of pis) {
    let q = 0, v = 0;
    for (const ci of cis) if (ci.picId === pi.picId) for (const d of Array.isArray(ci.demanda) ? ci.demanda : [])
      if ((d.equiparadoA || d.artigoId) === pi.artigoId && Number(d.valorUnitario) > 0) { q += Number(d.quantidade) || 0; v += (Number(d.quantidade) || 0) * Number(d.valorUnitario); }
    if (q > 0) out[pi.id] = { q, v };
  }
  // avulsas ligadas a pedido: "AVULSA 00035 · PEDIDO 26115040"
  const pedsDe = (pi) => [...new Set((pi.info?.pedidos || []).flatMap((o) => (o.avulsa ? [...String(o.cliente || "").matchAll(/PEDIDOS?\s+([\d,\s]+)/gi)].flatMap((m) => m[1].split(/[,\s]+/)) : [o.pedido])).map((x) => String(x).trim()).filter((x) => /^\d{5,}$/.test(x)))];
  const falta = pis.filter((pi) => !out[pi.id] && pedsDe(pi).length);
  if (!falta.length) return out;
  const nums = [...new Set(falta.flatMap(pedsDe))];
  const cps = await prisma.compraItem.findMany({ where: { pedidoNumero: { in: nums } }, select: { pedidoNumero: true, demanda: true } });
  for (const pi of falta) {
    const ps = new Set(pedsDe(pi)), nome = normNome(pi.info?.nome);
    const ds = cps.filter((c) => ps.has(c.pedidoNumero)).flatMap((c) => (Array.isArray(c.demanda) ? c.demanda : [])).filter((d) => Number(d.valorUnitario) > 0);
    let m = ds.filter((d) => (d.equiparadoA || d.artigoId) === pi.artigoId);
    if (!m.length && nome.length >= 4) {   // nome parecido (ex.: "RIP STOP PRETO" × "RIPSTOP"): só se apontar para um artigo só
      const c = ds.filter((d) => { const n = normNome(d.nome); return n.length >= 4 && (nome.startsWith(n) || n.startsWith(nome)); });
      if (new Set(c.map((d) => d.equiparadoA || d.artigoId)).size === 1) m = c;
    }
    let q = 0, v = 0;
    for (const d of m) { const qq = Number(d.quantidade) || 1; q += qq; v += qq * Number(d.valorUnitario); }
    if (q > 0) out[pi.id] = { q, v };
  }
  return out;
}

export async function listarPics() {
  const pics = await prisma.pic.findMany({ where: { status: { not: "CANCELADO" } }, orderBy: { id: "desc" }, take: 60,
    include: { itens: { orderBy: { id: "asc" }, include: { ocItens: { select: { ocId: true, oc: { select: { numero: true } } } } } } } });
  const fIds = [...new Set(pics.flatMap((p) => p.itens.map((i) => i.fornecedorId)).filter(Boolean))];
  const forn = Object.fromEntries((await prisma.fornecedor.findMany({ where: { id: { in: fIds } } })).map((f) => [f.id, nomeForn(f)]));
  // v484 — situação das cotações de cada item do PIC (valor, não tem, aguardando)
  const cots = await prisma.cotacao.findMany({ where: { status: { not: "CANCELADA" } }, select: { numero: true, fornecedorNome: true, status: true, itens: true } });
  const cotPorItem = {};
  for (const c of cots) for (const i of Array.isArray(c.itens) ? c.itens : []) for (const pid of i.picItemIds || [])
    (cotPorItem[pid] ||= []).push({ numero: c.numero, fornecedor: c.fornecedorNome, situacao: i.naoTem ? "NAO_TEM" : i.valorUnitario != null ? "VALOR" : "AGUARDANDO", valor: i.valorUnitario ?? null });
  const prevF = await previstoFppPorPicItem(pics.flatMap((p) => p.itens.filter((i) => !i.ocItens.length)));   // v1653
  const prevDe = (id) => (prevF[id] ? Math.round((prevF[id].v / prevF[id].q) * 10000) / 10000 : null);
  return pics.map((p) => ({ id: p.id, numero: p.numero, data: p.data, status: p.status, criadoPorNome: p.criadoPorNome, obs: p.obs,
    itens: p.itens.map((i) => ({ id: i.id, artigoId: i.artigoId, quantidade: Number(i.quantidade), fornecedorId: i.fornecedorId, fornecedor: forn[i.fornecedorId] || null, fornecedoresCotacao: Array.isArray(i.fornecedoresCotacao) ? i.fornecedoresCotacao : [],
      cotacoes: cotPorItem[i.id] || [], semCotacao: !!(cotPorItem[i.id]?.length && cotPorItem[i.id].every((x) => x.situacao === "NAO_TEM")),
      valorUnitario: i.valorUnitario != null ? Number(i.valorUnitario) : null, previstoFpp: prevDe(i.id), info: i.info || {}, oc: i.ocItens[0] ? { id: i.ocItens[0].ocId, numero: i.ocItens[0].oc.numero } : null })) }));
}

// comprador preenche fornecedor, valor e quantidade: [{ id, fornecedorId, valorUnitario, quantidade }]
// v477 — picId opcional: itens de PICs diferentes na mesma gravação
export async function salvarItensPic(picId, itens) {
  const ids = (itens || []).map((x) => Number(x.id)).filter(Boolean);
  const l = await prisma.picItem.findMany({ where: picId ? { picId: Number(picId) } : { id: { in: ids } }, include: { ocItens: { select: { id: true } } } });
  const porId = Object.fromEntries(l.map((i) => [i.id, i]));
  for (const x of itens || []) {
    const i = porId[Number(x.id)]; if (!i || i.ocItens.length) continue;
    const q = num(x.quantidade);
    await prisma.picItem.update({ where: { id: i.id }, data: {
      fornecedorId: x.fornecedorId ? Number(x.fornecedorId) : null,
      ...(Array.isArray(x.fornecedoresCotacao) ? { fornecedoresCotacao: x.fornecedoresCotacao.filter((f) => f && f.id).slice(0, 4).map((f) => ({ id: Number(f.id), nome: String(f.nome || "") })) } : {}),   // v482
      valorUnitario: num(x.valorUnitario),
      ...(q != null && q > 0 ? { quantidade: r3(q) } : {}),
    } });
  }
  return { ok: true };
}

// v477 — OCs com itens de um ou vários PICs (os mesmos fornecedores viram uma OC só)
// v1072 — juntarEm: { fornecedorId: ocId } → os itens entram na OC ABERTA do mesmo fornecedor em vez de abrir outra
export async function gerarOcsItens(itemIds, quem, juntarEm = null, usarCredito = []) {   // v1086 — usarCredito: fornecedores cujo crédito de devolução entra na OC
  const its = await prisma.picItem.findMany({ where: { id: { in: (itemIds || []).map(Number).filter(Boolean) } }, include: { ocItens: { select: { id: true } } } });
  const livres = its.filter((i) => !i.ocItens.length);
  const prontos = livres.filter((i) => i.fornecedorId && i.valorUnitario != null && Number(i.valorUnitario) > 0 && Number(i.quantidade) > 0);
  if (!prontos.length) return { error: "Preencha fornecedor e valor unitário dos itens para gerar as OCs." };
  const grupos = {};
  for (const i of prontos) (grupos[i.fornecedorId] ||= []).push(i);
  const ocs = [];
  for (const [fid, gi] of Object.entries(grupos)) {
    const pics = [...new Set(gi.map((i) => i.picId))];
    const alvoId = juntarEm && Number(juntarEm[fid]);
    const alvo = alvoId ? await prisma.ordemCompra.findUnique({ where: { id: alvoId } }) : null;
    if (alvo && alvo.status === "ABERTA" && alvo.fornecedorId === Number(fid)) {
      await prisma.ocItem.createMany({ data: gi.map((i) => ({ ocId: alvo.id, artigoId: i.artigoId, picItemId: i.id, quantidade: i.quantidade, valorUnitario: i.valorUnitario })) });
      if (alvo.picId && pics.some((p) => p !== alvo.picId)) await prisma.ordemCompra.update({ where: { id: alvo.id }, data: { picId: null } });
      for (const i of gi) await prisma.artigo.update({ where: { id: i.artigoId }, data: { valorUnitario: i.valorUnitario, fornecedorId: i.fornecedorId } }).catch(() => null);
      ocs.push({ id: alvo.id, numero: alvo.numero, itens: gi.length, pics: pics.length, juntada: true });
      continue;
    }
    const oc = await prisma.ordemCompra.create({ data: { numero: `TMP-${Date.now()}-${fid}-${Math.random().toString(36).slice(2, 6)}`, fornecedorId: Number(fid), picId: pics.length === 1 ? pics[0] : null, criadoPorNome: quem || null,
      itens: { create: gi.map((i) => ({ artigoId: i.artigoId, picItemId: i.id, quantidade: i.quantidade, valorUnitario: i.valorUnitario })) } } });
    const numero = `OC ${String(oc.id).padStart(4, "0")}`;
    await prisma.ordemCompra.update({ where: { id: oc.id }, data: { numero } });
    for (const i of gi) await prisma.artigo.update({ where: { id: i.artigoId }, data: { valorUnitario: i.valorUnitario, fornecedorId: i.fornecedorId } }).catch(() => null);
    ocs.push({ id: oc.id, numero, itens: gi.length, pics: pics.length });
  }
  for (const pid of [...new Set(its.map((i) => i.picId))]) await fecharPicSeCompleto(pid);
  const comCred = new Set((usarCredito || []).map(Number));
  if (comCred.size) {
    const { reservarNaOc } = await import("@/lib/devolucoes");
    for (const o of ocs) { const oc = await prisma.ordemCompra.findUnique({ where: { id: o.id }, select: { fornecedorId: true } }); if (oc && comCred.has(oc.fornecedorId)) { const r = await reservarNaOc(o.id, quem).catch(() => null); if (r?.ok) o.credito = r.valor; } }
  }
  return { ok: true, ocs, faltam: livres.length - prontos.length };
}
// PIC com todos os itens em OC: PIC = OC, itens de compra = OC, avulsas completas = COMPRADA
async function fecharPicSeCompleto(picId) {
  const resto = await prisma.picItem.count({ where: { picId, ocItens: { none: {} } } });
  if (resto) return;
  await prisma.pic.update({ where: { id: picId }, data: { status: "OC" } });
  const its = await prisma.compraItem.findMany({ where: { picId }, select: { pedidoNumero: true } });
  await prisma.compraItem.updateMany({ where: { picId }, data: { status: "OC" } });
  for (const av of [...new Set(its.map((x) => x.pedidoNumero).filter(ehAvulsa))]) {
    const n = await prisma.compraItem.count({ where: { pedidoNumero: av, status: { in: ["LEVANTAMENTO", "PIC"] } } });
    if (!n) await prisma.compraAvulsa.updateMany({ where: { id: Number(av.slice(2)), status: "ABERTA" }, data: { status: "COMPRADA" } });
  }
}

// OCs: uma por fornecedor, com os itens do PIC que têm fornecedor e valor e ainda não estão em OC
export async function gerarOcs(picId, quem) {
  const pic = await prisma.pic.findUnique({ where: { id: Number(picId) }, include: { itens: { include: { ocItens: { select: { id: true } } } } } });
  if (!pic) return { error: "PIC não encontrado." };
  return gerarOcsItens(pic.itens.map((i) => i.id), quem);
}

// desfaz o PIC (antes de qualquer OC): os itens voltam ao levantamento
export async function cancelarPic(picId) {
  const pic = await prisma.pic.findUnique({ where: { id: Number(picId) }, include: { itens: { include: { ocItens: { select: { id: true } } } } } });
  if (!pic) return { error: "PIC não encontrado." };
  const ocAtiva = await prisma.ocItem.findFirst({ where: { picItemId: { in: pic.itens.map((i) => i.id) }, oc: { status: { not: "CANCELADA" } } }, include: { oc: { select: { numero: true } } } });
  if (ocAtiva) return { error: `Já há OC gerada deste PIC (${ocAtiva.oc.numero}). Cancele a OC antes de desfazer.` };
  // v1055 — os itens voltam ao levantamento: as cotações abertas perdem as linhas deste PIC (cotação vazia é cancelada)
  //   e as ligações que travavam a exclusão (OC cancelada, estratificação de NF) são soltas antes
  const ids = pic.itens.map((i) => i.id);
  const cots = (await prisma.cotacao.findMany({ where: { status: { in: ["GERADA", "ENVIADA", "RESPONDIDA"] } } })).filter((c) => (Array.isArray(c.itens) ? c.itens : []).some((i) => (i.picItemIds || []).some((x) => ids.includes(x))));
  const tiradas = [];
  for (const c of cots) {
    const its = (Array.isArray(c.itens) ? c.itens : []).map((i) => ({ ...i, picItemIds: (i.picItemIds || []).filter((x) => !ids.includes(x)) })).filter((i) => i.picItemIds.length);
    await prisma.cotacao.update({ where: { id: c.id }, data: its.length ? { itens: its } : { itens: its, status: "CANCELADA", obs: [c.obs, `Cancelada: ${pic.numero} desfeito`].filter(Boolean).join(" · ") } });
    tiradas.push(c.numero);
  }
  await prisma.ocItem.updateMany({ where: { picItemId: { in: ids } }, data: { picItemId: null } });
  await prisma.nfEstratificacao.updateMany({ where: { picItemId: { in: ids } }, data: { picItemId: null } });
  await prisma.compraItem.updateMany({ where: { picId: pic.id }, data: { status: "LEVANTAMENTO", picId: null } });
  await prisma.pic.delete({ where: { id: pic.id } });
  return { ok: true, cotacoes: tiradas };
}

// v1046 — cancelar a OC: os itens voltam para a cotação (sem OC), podem ir para outra OC ou ser dispensados.
// OC recebida não cancela (use reabrir a baixa antes). Os itens que a OC tinha ficam registrados na observação dela.
const dBRc = (d) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
async function devolverItensDaOc(o, quem, motivo) {
  const its = o.itens || [];
  const arts = its.length ? Object.fromEntries((await prisma.artigo.findMany({ where: { id: { in: its.map((i) => i.artigoId) } }, select: { id: true, nome: true } })).map((a) => [a.id, a.nome])) : {};
  const resumo = its.map((i) => `${arts[i.artigoId] || `#${i.artigoId}`} ${String(r3(i.quantidade)).replace(".", ",")} × ${String(Number(i.valorUnitario)).replace(".", ",")}`).join("; ");
  const pids = [...new Set([o.picId, ...its.map((i) => i.picItem?.picId)].filter(Boolean))];
  if (its.length) await prisma.ocItem.deleteMany({ where: { ocId: o.id } });
  const nota = `CANCELADA em ${dBRc(new Date())}${quem ? ` por ${quem}` : ""}${motivo ? ` · motivo: ${motivo}` : ""}${resumo ? ` · itens: ${resumo}` : ""}`;
  await prisma.ordemCompra.update({ where: { id: o.id }, data: { status: "CANCELADA", obs: [o.obs, nota].filter(Boolean).join("\n").slice(0, 4000) } });
  // cotações que viraram esta OC voltam a respondidas (dá para gerar outra OC ou dispensar)
  await prisma.cotacao.updateMany({ where: { OR: [{ ocId: o.id }, ...(o.cotacaoId ? [{ id: o.cotacaoId, status: "OC" }] : [])] }, data: { status: "RESPONDIDA", ocId: null, aplicadaEm: null } });
  // PIC volta a aberto; itens de compra em OC/NF voltam a PIC; avulsa comprada volta a aberta
  for (const pid of pids) {
    await prisma.pic.updateMany({ where: { id: pid, status: "OC" }, data: { status: "ABERTO" } });
    const cis = await prisma.compraItem.findMany({ where: { picId: pid, status: { in: ["OC", "NF"] }, liberadoEm: null }, select: { id: true, pedidoNumero: true } });
    if (cis.length) await prisma.compraItem.updateMany({ where: { id: { in: cis.map((x) => x.id) } }, data: { status: "PIC" } });
    for (const av of [...new Set(cis.map((x) => x.pedidoNumero).filter(ehAvulsa))]) await prisma.compraAvulsa.updateMany({ where: { id: Number(av.slice(2)), status: "COMPRADA" }, data: { status: "ABERTA" } });
  }
  // rota de coleta da OC que ainda não saiu
  await prisma.rotaDemanda.updateMany({ where: { ocId: o.id, status: { in: ["ABERTA", "NO_BLOCO"] } }, data: { status: "CANCELADA" } }).catch(() => null);
  return { pics: pids.length, itens: its.length };
}
export async function cancelarOc(ocId, quem, motivo) {
  const o = await prisma.ordemCompra.findUnique({ where: { id: Number(ocId) || 0 }, include: { itens: { include: { picItem: { select: { picId: true } } } } } });
  if (!o) return { error: "OC não encontrada." };
  if (o.status === "RECEBIDA") return { error: "OC já recebida (baixada): reabra a baixa antes de cancelar." };
  if (o.status === "CANCELADA" && !o.itens.length) return { error: "OC já cancelada." };
  const r = await devolverItensDaOc(o, quem, String(motivo || "").trim().slice(0, 300) || null);
  await (await import("@/lib/devolucoes")).liberarReservaOc(o.id).catch(() => null);   // v1086 — crédito reservado volta ao saldo
  return { ok: true, ...r };
}
// v1088 — trocar o artigo de um item do PIC (sem OC) por um similar do cadastro; guarda o original em info.trocadoDe
export async function trocarArtigoPic(picItemId, artigoId, quem, motivo) {
  const it = await prisma.picItem.findUnique({ where: { id: Number(picItemId) || 0 }, include: { ocItens: { select: { id: true } }, artigo: { select: { id: true, nome: true, cor: true, codigo: true, unidade: true } } } });
  if (!it) return { error: "Item do PIC não encontrado." };
  if (it.ocItens.length) return { error: "O item já está numa OC: cancele o item na OC primeiro." };
  const a = await prisma.artigo.findUnique({ where: { id: Number(artigoId) || 0 }, select: { id: true, nome: true, cor: true, codigo: true, unidade: true, fornecedorId: true, valorUnitario: true, ativo: true } });
  if (!a || !a.ativo) return { error: "Artigo não encontrado." };
  if (a.id === it.artigoId) return { error: "É o mesmo artigo." };
  const info = { ...(it.info || {}), nome: a.nome, cor: a.cor || null, codigo: a.codigo || null, unidade: a.unidade || null,
    trocadoDe: { artigoId: it.artigoId, nome: it.artigo?.nome, cor: it.artigo?.cor || null, em: new Date().toISOString(), por: quem || null, motivo: motivo ? String(motivo).slice(0, 200) : null } };
  await prisma.picItem.update({ where: { id: it.id }, data: { artigoId: a.id, info, fornecedoresCotacao: [],
    ...(a.fornecedorId ? { fornecedorId: a.fornecedorId } : {}), ...(a.valorUnitario != null && Number(a.valorUnitario) > 0 ? { valorUnitario: a.valorUnitario } : { valorUnitario: null }) } });
  return { ok: true, artigo: a.nome };
}
// v1087 — cancelar um item da OC: o item volta ao PIC (sem OC) para outra compra; OC sem itens é cancelada
export async function cancelarItemOc(ocItemId, quem, motivo) {
  const it = await prisma.ocItem.findUnique({ where: { id: Number(ocItemId) || 0 }, include: { artigo: { select: { nome: true } }, picItem: { select: { id: true, picId: true } },
    oc: { include: { itens: { include: { picItem: { select: { picId: true } } } } } } } });
  if (!it) return { error: "Item não encontrado." };
  const o = it.oc;
  if (["RECEBIDA", "CANCELADA"].includes(o.status)) return { error: "OC recebida ou cancelada: use Devolver itens." };
  const m = String(motivo || "").trim().toUpperCase().slice(0, 300);
  if (m.length < 3) return { error: "Informe o motivo do cancelamento do item." };
  if (o.itens.length === 1) { const r = await cancelarOc(o.id, quem, `ÚLTIMO ITEM CANCELADO: ${m}`); return r.error ? r : { ok: true, ocCancelada: true }; }
  await prisma.ocItem.delete({ where: { id: it.id } });
  const pid = it.picItem?.picId || o.picId;
  if (pid) {
    await prisma.pic.updateMany({ where: { id: pid, status: "OC" }, data: { status: "ABERTO" } });
    await prisma.compraItem.updateMany({ where: { picId: pid, status: "OC", liberadoEm: null }, data: { status: "PIC" } });
  }
  const nota = `ITEM CANCELADO em ${dBRc(new Date())}${quem ? ` por ${quem}` : ""}: ${it.artigo?.nome || `#${it.artigoId}`} ${String(r3(it.quantidade)).replace(".", ",")} × ${String(Number(it.valorUnitario)).replace(".", ",")} · ${m}`;
  await prisma.ordemCompra.update({ where: { id: o.id }, data: { obs: [o.obs, nota].filter(Boolean).join("\n").slice(0, 4000) } });
  return { ok: true, voltouAoPic: !!it.picItem };
}
// OCs canceladas antes da v1046 (só mudava a situação): os itens continuavam presos. Solta uma vez ao subir.
export async function soltarOcsCanceladas() {
  const l = await prisma.ordemCompra.findMany({ where: { status: "CANCELADA", itens: { some: {} } }, include: { itens: { include: { picItem: { select: { picId: true } } } } } });
  for (const o of l) await devolverItensDaOc(o, "sistema (v1046)", "OC cancelada antes da v1046: itens devolvidos para cotação").catch((e) => console.log("[v1046]", o.numero, e.message));
  return l.map((o) => o.numero);
}
export async function listarOcs({ ids } = {}) {   // v1080 — ids: só estas OCs (rota da OC › Ver OC)
  const l = await prisma.ordemCompra.findMany({ ...(ids ? { where: { id: { in: ids.map(Number) } } } : { take: 100 }), orderBy: { id: "desc" }, include: { fornecedor: true, itens: { include: { artigo: { select: { nome: true, cor: true, codigo: true, unidade: true } }, picItem: { select: { picId: true, info: true } } } } } });
  const piPorOc = {};
  for (const o of l) piPorOc[o.id] = [...new Set(o.itens.map((i) => i.picItem?.picId).filter(Boolean))];
  const picIds = [...new Set([...l.map((o) => o.picId), ...Object.values(piPorOc).flat()].filter(Boolean))];
  const pics = Object.fromEntries((await prisma.pic.findMany({ where: { id: { in: picIds } }, select: { id: true, numero: true } })).map((p) => [p.id, p.numero]));
  const cotL = await prisma.cotacao.findMany({ where: { OR: [{ id: { in: l.map((o) => o.cotacaoId).filter(Boolean) } }, { ocId: { in: l.map((o) => o.id) } }] }, select: { id: true, numero: true, ocId: true } });   // v488
  const cotsDaOc = (o) => [...new Set(cotL.filter((c) => c.ocId === o.id || c.id === o.cotacaoId).map((c) => c.numero))].sort().join(", ") || null;
  const rotas = await rotasDeColeta(l);   // v486
  const fnL = await prisma.fiscalNota.findMany({ where: { ocId: { in: l.map((o) => o.id) } }, select: { id: true, ocId: true, numero: true, emissao: true, valor: true, temXml: true, temPdf: true, acao: true, parcelas: true, parceiro: true }, orderBy: { emissao: "asc" } });   // v494
  const arqs = await prisma.ocArquivo.findMany({ where: { ocId: { in: l.map((o) => o.id) } }, select: { id: true, ocId: true, tipo: true, nome: true, tamanho: true, createdAt: true }, orderBy: { id: "asc" } });
  const devs = await prisma.ocDevolucao.findMany({ where: { ocId: { in: l.map((o) => o.id) }, status: { not: "CANCELADA" } }, select: { ocId: true, ocItemId: true, quantidade: true, status: true, createdAt: true, motivo: true } }).catch(() => []);   // v1086
  return l.map((o) => ({ creditoUsado: o.creditoUsado != null ? Number(o.creditoUsado) : null, creditoStatus: o.creditoStatus || null,
    devolucoes: devs.filter((d) => d.ocId === o.id).map((d) => ({ ...d, quantidade: Number(d.quantidade) })), id: o.id, numero: o.numero, status: o.status, createdAt: o.createdAt, criadoPorNome: o.criadoPorNome, obs: o.obs,
    condicaoFaturamento: o.condicaoFaturamento, prazoFabrica: o.prazoFabrica, prazoTransportadora: o.prazoTransportadora, pic: (piPorOc[o.id].length ? piPorOc[o.id] : [o.picId]).map((x) => pics[x]).filter(Boolean).join(", ") || null,
    fornecedor: { id: o.fornecedor.id, nome: nomeForn(o.fornecedor), razaoSocial: o.fornecedor.razaoSocial, contato: o.fornecedor.contato || o.fornecedor.preposto, telefone: o.fornecedor.telefone || o.fornecedor.telefones, email: o.fornecedor.email, endereco: juntaEnd(o.fornecedor) },
    cotacao: cotsDaOc(o), rota: rotas[o.id] || null, arquivos: arqs.filter((a) => a.ocId === o.id),
    entrega: entregaDaOc(o, rotas[o.id]), previsaoEntrega: o.previsaoEntrega ? o.previsaoEntrega.toISOString().slice(0, 10) : null,   // v497
    nfs: fnL.filter((n) => n.ocId === o.id).map((n) => ({ id: n.id, numero: n.numero, emissao: n.emissao?.toISOString().slice(0, 10) || null, valor: Number(n.valor), temXml: n.temXml, temPdf: n.temPdf, acao: n.acao, contas: (Array.isArray(n.parcelas) ? n.parcelas : []).length, parceiro: n.parceiro })), formaRecebimento: o.formaRecebimento, diasAposFaturamento: o.diasAposFaturamento,
    nfNumero: o.nfNumero, nfEmissao: o.nfEmissao ? o.nfEmissao.toISOString().slice(0, 10) : null,
    baixa: o.baixaEm ? { em: o.baixaEm, por: o.baixaPorNome, justificativa: o.baixaJustificativa } : null,   // v532
    itens: o.itens.map((i) => ({ id: i.id, artigoId: i.artigoId, picItemId: i.picItemId || null, alertasFpp: i.picItem?.info?.alertasFpp || [], origens: (i.picItem?.info?.pedidos || []).map((x) => ({ pedido: x.pedido, chave: x.chave, cliente: x.cliente || null, quantidade: x.quantidade, avulsa: !!x.avulsa })), nfNome: i.nfItem && fnL.some((n) => n.ocId === o.id && String(n.id) === String(i.nfItem).split("|")[0]) ? i.nfNome || null : null, nome: i.artigo.nome,   /* v1707 — só com a NF ainda na OC */ cor: i.artigo.cor, codigo: i.artigo.codigo, unidade: i.artigo.unidade, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario) })),
    total: Math.round(o.itens.reduce((s, i) => s + Number(i.quantidade) * Number(i.valorUnitario), 0) * 100) / 100 }));
}
export async function salvarOc(b) {
  const o = await prisma.ordemCompra.findUnique({ where: { id: Number(b.id) } });
  if (!o) return { error: "OC não encontrada." };
  if (b.status === "CANCELADA" && o.status !== "CANCELADA") return cancelarOc(o.id, b.quem || null, b.motivo || null);   // v1046 — cancelar devolve os itens para a cotação
  const dt = (v) => (v ? new Date(`${String(v).slice(0, 10)}T12:00:00Z`) : null);
  // v487 — itens da OC (quantidade e valor unitário): atualiza o item do PIC, o preço do artigo e a cotação de origem
  if (Array.isArray(b.itens)) {
    if (["RECEBIDA", "CANCELADA"].includes(o.status)) return { error: "OC recebida ou cancelada não pode ser alterada." };
    const its = await prisma.ocItem.findMany({ where: { ocId: o.id } });
    for (const x of b.itens) {
      const i = its.find((y) => y.id === Number(x.id)); if (!i) continue;
      const q = num(x.quantidade), v = num(x.valorUnitario);
      if (!(q > 0) || !(v > 0)) return { error: "Quantidade e valor unitário precisam ser maiores que zero." };
      await prisma.ocItem.update({ where: { id: i.id }, data: { quantidade: r3(q), valorUnitario: v, ...(x.nfItem !== undefined ? { nfItem: x.nfItem || null, nfNome: x.nfNome || null } : {}) } });   // v535 — nfItem: ligação com o item da NF
      if (i.picItemId) await prisma.picItem.update({ where: { id: i.picItemId }, data: { quantidade: r3(q), valorUnitario: v } }).catch(() => null);
      await prisma.artigo.update({ where: { id: i.artigoId }, data: { valorUnitario: v } }).catch(() => null);
    }
  }
  await prisma.ordemCompra.update({ where: { id: o.id }, data: {
    ...(b.condicaoFaturamento !== undefined ? { condicaoFaturamento: String(b.condicaoFaturamento || "").trim() || null } : {}),
    ...(b.prazoFabrica !== undefined ? { prazoFabrica: dt(b.prazoFabrica) } : {}),
    ...(b.prazoTransportadora !== undefined ? { prazoTransportadora: dt(b.prazoTransportadora) } : {}),
    ...(b.previsaoEntrega !== undefined ? { previsaoEntrega: dt(b.previsaoEntrega) } : {}),   // v497
    ...(b.obs !== undefined ? { obs: String(b.obs || "").trim() || null } : {}),
    ...(["ABERTA", "ENVIADA", "NF_EMITIDA", "CANCELADA"].includes(b.status) && o.status !== "RECEBIDA" ? { status: b.status } : {}),   // v532 — RECEBIDA só pela baixa
    ...(b.formaRecebimento !== undefined ? { formaRecebimento: ["COLETA", "TRANSPORTADORA", "ENTREGA_PROPRIA"].includes(b.formaRecebimento) ? b.formaRecebimento : null } : {}),
    ...(b.diasAposFaturamento !== undefined ? { diasAposFaturamento: parseInt(b.diasAposFaturamento, 10) || null } : {}),
  } });
  await sincronizarCotacaoDaOc(o.id).catch((e) => console.log("oc→cotação:", e.message));   // v487
  // v479 — NF do fornecedor na OC: OC = NF emitida e os itens de compra dos artigos dela = NF
  if (b.nfNumero !== undefined) {
    const nf = String(b.nfNumero || "").trim();
    await prisma.ordemCompra.update({ where: { id: o.id }, data: nf
      ? { nfNumero: nf, nfEmissao: dt(b.nfEmissao), nfEm: new Date(), ...(["ABERTA", "ENVIADA"].includes(o.status) ? { status: "NF_EMITIDA" } : {}) }
      : { nfNumero: null, nfEmissao: null, nfEm: null, ...(o.status === "NF_EMITIDA" ? { status: "ENVIADA" } : {}) } });
    await statusNfItens(o.id);
  }
  return { ok: true };
}

// v479 — item de compra passa a "NF emitida" quando todos os artigos dele estão em OCs com NF (e volta a "OC" se a NF sair)
export async function statusNfItens(ocId) {
  const oc = await prisma.ordemCompra.findUnique({ where: { id: ocId }, include: { itens: { include: { picItem: { select: { picId: true } } } } } });
  const picIds = [...new Set(oc.itens.map((i) => i.picItem?.picId).filter(Boolean))];
  for (const pid of picIds) {
    const ocis = await prisma.ocItem.findMany({ where: { picItem: { picId: pid } }, include: { oc: { select: { nfNumero: true, status: true } } } });
    const comNf = new Set(ocis.filter((x) => x.oc.nfNumero && x.oc.status !== "CANCELADA").map((x) => x.artigoId));
    const its = await prisma.compraItem.findMany({ where: { picId: pid, status: { in: ["OC", "NF"] } } });
    for (const it of its) {
      const arts = Object.keys(necessidade(it)).map(Number);
      const st = arts.length && arts.every((a) => comNf.has(a)) ? "NF" : "OC";
      if (st !== it.status) await prisma.compraItem.update({ where: { id: it.id }, data: { status: st } });
    }
  }
}

// v486 — rota de coleta de cada OC (pelo vínculo ocId ou pelo "COLETA OC 000x" no o que fazer)
// v1072 — junta OCs ABERTAS do mesmo fornecedor (sem NF e sem rota de coleta) numa só; as outras são canceladas vazias
export async function juntarOcs(destId, ids, quem = null) {
  const d = await prisma.ordemCompra.findUnique({ where: { id: Number(destId) || 0 } });
  if (!d) return { error: "OC não encontrada." };
  const os = await prisma.ordemCompra.findMany({ where: { id: { in: (ids || []).map(Number).filter((x) => x && x !== d.id) } } });
  if (!os.length) return { error: "Nenhuma OC para juntar." };
  const todas = [d, ...os];
  if (todas.some((o) => o.status !== "ABERTA")) return { error: "Só junta OCs ainda abertas (não enviadas ao fornecedor)." };
  if (todas.some((o) => o.fornecedorId !== d.fornecedorId)) return { error: "Só junta OCs do mesmo fornecedor." };
  if (os.some((o) => o.nfNumero)) return { error: "Uma das OCs já tem NF do fornecedor." };
  const rot = await prisma.rotaDemanda.findFirst({ where: { ocId: { in: os.map((o) => o.id) }, status: { not: "CANCELADA" } } }).catch(() => null);
  if (rot) return { error: "Uma das OCs já tem rota de coleta: cancele a rota antes de juntar." };
  await prisma.ocItem.updateMany({ where: { ocId: { in: os.map((o) => o.id) } }, data: { ocId: d.id } });
  await prisma.cotacao.updateMany({ where: { ocId: { in: os.map((o) => o.id) } }, data: { ocId: d.id } });
  const pics = new Set(todas.map((o) => o.picId));
  await prisma.ordemCompra.update({ where: { id: d.id }, data: { ...(pics.size > 1 ? { picId: null } : {}),
    obs: [d.obs, `Juntou ${os.map((o) => o.numero).join(", ")}${quem ? ` (${quem})` : ""}`].filter(Boolean).join(" · ") } });
  await prisma.ordemCompra.updateMany({ where: { id: { in: os.map((o) => o.id) } }, data: { status: "CANCELADA", obs: `Juntada na ${d.numero}` } });
  return { ok: true, juntadas: os.map((o) => o.numero), numero: d.numero };
}
export async function rotasDeColeta(ocs) {
  if (!ocs.length) return {};
  const sel = { id: true, ocId: true, tarefa: true, data: true, status: true, blocoId: true, concluidaEm: true, destinoTipo: true, destinoId: true, createdAt: true };
  const ds = await prisma.rotaDemanda.findMany({ where: { status: { not: "CANCELADA" }, OR: [{ ocId: { in: ocs.map((o) => o.id) } }, ...ocs.map((o) => ({ tarefa: { contains: `COLETA ${o.numero}`, mode: "insensitive" } }))] }, select: sel, orderBy: { id: "desc" } });
  // v499 — coleta criada à mão (sem "COLETA OC x"): demanda de coleta no mesmo fornecedor, criada depois da OC
  const fIds = [...new Set(ocs.filter((o) => o.fornecedorId && o.formaRecebimento === "COLETA").map((o) => o.fornecedorId))];
  const porForn = fIds.length ? await prisma.rotaDemanda.findMany({ where: { status: { not: "CANCELADA" }, objetivo: "COLETA", destinoTipo: "FORNECEDOR", destinoId: { in: fIds }, ocId: null }, select: sel, orderBy: { data: "asc" } }) : [];
  const out = {}, usados = new Set();
  const fmt = (d) => ({ id: d.id, data: d.data.toISOString().slice(0, 10), status: d.status, blocoId: d.blocoId, concluidaEm: d.concluidaEm });
  for (const o of ocs) {
    const d = ds.find((x) => x.ocId === o.id) || ds.find((x) => String(x.tarefa || "").toUpperCase().includes(`COLETA ${o.numero}`.toUpperCase()));
    if (d) { out[o.id] = fmt(d); usados.add(d.id); }
  }
  for (const o of [...ocs].sort((a, z) => new Date(a.createdAt || 0) - new Date(z.createdAt || 0))) {
    if (out[o.id] || o.formaRecebimento !== "COLETA" || !o.fornecedorId) continue;
    const ini = o.createdAt ? new Date(new Date(o.createdAt).getTime() - 2 * 86400e3) : null;
    const d = porForn.find((x) => !usados.has(x.id) && x.destinoId === o.fornecedorId && (!ini || x.createdAt >= ini || x.data >= ini));
    if (d) { out[o.id] = fmt(d); usados.add(d.id); }
  }
  return out;
}

// v486 — painel de compras: todos os itens de PIC com a etapa em que estão
// EM_COTACAO (sem OC) → AGUARDANDO_NF (OC sem NF) → EM_COLETA / EM_TRANSPORTADORA / ENTREGA_FORNECEDOR (OC com NF) → RECEBIDA
export async function painelDemandas({ avulsasAbertas = false, soAvulsas = true } = {}) {
  const its = await prisma.picItem.findMany({ where: { pic: { status: { not: "CANCELADO" } } }, orderBy: { id: "desc" }, take: 500,
    include: { pic: { select: { numero: true, data: true } }, ocItens: { include: { oc: true } } } });
  const ocs = [...new Map(its.flatMap((i) => i.ocItens.map((x) => [x.oc.id, x.oc]))).values()];
  const rotas = await rotasDeColeta(ocs);
  const fIds = [...new Set([...its.map((i) => i.fornecedorId), ...ocs.map((o) => o.fornecedorId)].filter(Boolean))];
  const forn = Object.fromEntries((await prisma.fornecedor.findMany({ where: { id: { in: fIds } } })).map((f) => [f.id, nomeForn(f)]));
  const cots = await prisma.cotacao.findMany({ where: { status: { not: "CANCELADA" } }, select: { numero: true, fornecedorNome: true, itens: true } });
  const cotPor = {};
  for (const c of cots) for (const i of Array.isArray(c.itens) ? c.itens : []) for (const pid of i.picItemIds || []) (cotPor[pid] ||= []).push({ n: c.numero, f: c.fornecedorNome, s: i.naoTem ? "NAO_TEM" : i.valorUnitario != null ? "VALOR" : "AGUARDANDO" });
  const dt = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  // v496 — pedido de cada item de avulsa lido da própria avulsa (não do texto gravado no PIC)
  const avIds = [...new Set(its.flatMap((i) => (i.info?.pedidos || []).filter((x) => x.avulsa).map((x) => Number(String(x.pedido).slice(2)))).filter(Boolean))];
  const avMap = {};
  for (const c of await prisma.compraAvulsa.findMany({ where: { id: { in: avIds } } })) {
    let k = 0;
    for (const it of Array.isArray(c.itens) ? c.itens : []) if (it.nome) avMap[`AV${c.id}|ITEM${++k}`] = pedidosDoItemAvulsa(c, it);   // v1604 — lista de pedidos
  }
  // v502 — data de criação da demanda (o item de compra mais antigo que originou a linha)
  const cisPic = await prisma.compraItem.findMany({ where: { picId: { in: [...new Set(its.map((i) => i.picId))] } }, select: { pedidoNumero: true, chave: true, createdAt: true } });
  const criadoPor = Object.fromEntries(cisPic.map((x) => [`${x.pedidoNumero}|${x.chave}`, x.createdAt]));
  const linhas = its.map((i) => {
    const oc = i.ocItens[0]?.oc || null, inf = i.info || {};
    let etapa = "EM_COTACAO", previsao = null;
    if (oc) {
      if (oc.status === "CANCELADA") etapa = "EM_COTACAO";
      else if (oc.status === "RECEBIDA") etapa = "RECEBIDA";
      else if (!oc.nfNumero) etapa = "AGUARDANDO_NF";
      else if (oc.formaRecebimento === "TRANSPORTADORA") etapa = "EM_TRANSPORTADORA";
      else if (oc.formaRecebimento === "ENTREGA_PROPRIA") etapa = "ENTREGA_FORNECEDOR";
      else etapa = "EM_COLETA";
    }
    if (etapa === "EM_COTACAO" && !(cotPor[i.id] || []).length) etapa = "SEM_COTACAO";   // v1044 — no PIC, mas nenhuma cotação gerada para o item
    if (oc) previsao = entregaDaOc(oc, rotas[oc.id])?.previsao || null;   // v497 — mesma previsão da OC
    return { id: i.id, pic: i.pic.numero, picData: i.pic.data, nome: inf.nome || `Artigo #${i.artigoId}`, det: [inf.cor, inf.codigo].filter(Boolean).join(" · "), quantidade: Number(i.quantidade), unidade: inf.unidade,
      pedidos: [...new Set((inf.pedidos || []).map((x) => (x.avulsa ? `Avulsa ${String(x.cliente || "").split("·")[0].replace("AVULSA", "").trim() || x.pedido}` : `Ped. ${x.pedido}${x.cliente ? ` · ${String(x.cliente).trim()}` : ""}`)))],   // v999 — com o cliente
      // v489 — destino: pedido(s) indexado(s) ou operação (avulsa sem pedido)
      destinos: [...new Set((inf.pedidos || []).flatMap((x) => { if (!x.avulsa) return [`PED ${x.pedido}`]; const p = avMap[`${x.pedido}|${x.chave}`] || []; return p.length ? p.map((n) => `PED ${n}`) : ["OPERACAO"]; }))],
      origens: (inf.pedidos || []).map((x) => `${x.pedido}|${x.chave}`),   // v493
      criadoEm: (inf.pedidos || []).map((x) => criadoPor[`${x.pedido}|${x.chave}`]).filter(Boolean).sort((a, b) => a - b)[0] || i.pic.data,
      fornecedor: forn[oc?.fornecedorId || i.fornecedorId] || null, etapa, previsao,
      oc: oc ? { id: oc.id, numero: oc.numero, nf: oc.nfNumero, forma: oc.formaRecebimento, valor: Number(i.ocItens[0].valorUnitario) } : null,
      rota: oc ? rotas[oc.id] || null : null, cotacoes: cotPor[i.id] || [],
      origem: (inf.pedidos || []).some((x) => !x.avulsa) ? ((inf.pedidos || []).some((x) => x.avulsa) ? "AP" : "P") : "A" };   // v495 — A avulsa · P pedido
  });
  if (!avulsasAbertas) return linhas;
  // v495 — compras avulsas ainda antes do PIC (levantamento, atendidas pelo estoque, reprovadas)
  const abertos = await prisma.compraItem.findMany({ where: { pedidoNumero: { startsWith: "AV" }, status: { in: ["LEVANTAMENTO", "ESTOQUE", "REPROVADO"] } }, orderBy: { id: "desc" } });
  const avs = Object.fromEntries((await prisma.compraAvulsa.findMany({ where: { id: { in: abertos.map((x) => Number(x.pedidoNumero.slice(2))).filter(Boolean) } }, select: { id: true, numero: true, status: true } })).map((a) => [a.id, a]));
  const avFull = Object.fromEntries((await prisma.compraAvulsa.findMany({ where: { id: { in: Object.keys(avs).map(Number) } } })).map((c) => [c.id, c]));
  const pedAv = (num, chave) => { const c = avFull[Number(num.slice(2))]; if (!c) return null; let k = 0; for (const it of Array.isArray(c.itens) ? c.itens : []) if (it.nome && `ITEM${++k}` === chave) return pedidosDoItemAvulsa(c, it); return []; };
  const extra = abertos.filter((x) => avs[Number(x.pedidoNumero.slice(2))] && avs[Number(x.pedidoNumero.slice(2))].status !== "CANCELADA").map((x) => {
    const d = (Array.isArray(x.demanda) ? x.demanda : [])[0] || {};
    const pr = pedAv(x.pedidoNumero, x.chave);
    return { id: `C${x.id}`, pic: null, nome: x.descricao || d.nome, det: "", quantidade: Number(x.quantidade), unidade: d.unidade,
      pedidos: [`Avulsa ${avs[Number(x.pedidoNumero.slice(2))]?.numero || x.pedidoNumero}`], destinos: pr.length ? pr.map((n) => `PED ${n}`) : ["OPERACAO"], origens: [`${x.pedidoNumero}|${x.chave}`],
      fornecedor: d.fornecedor || null, etapa: x.status, previsao: x.entrega ? x.entrega.toISOString().slice(0, 10) : null, oc: null, rota: null, cotacoes: [], origem: "A", criadoEm: x.createdAt };
  });
  return [...extra, ...(soAvulsas ? linhas.filter((l) => l.origem !== "P") : linhas)];   // v504 — painel principal: tudo + avulsas pendentes
}

// v487 — a cotação que originou a OC acompanha a OC: valor negociado, quantidade, prazo e condição
export async function sincronizarCotacaoDaOc(ocId) {
  const o = await prisma.ordemCompra.findUnique({ where: { id: ocId }, include: { itens: true } });
  if (!o) return;
  const cs = await prisma.cotacao.findMany({ where: { OR: [{ ocId: o.id }, ...(o.cotacaoId ? [{ id: o.cotacaoId }] : [])] } });   // v488 — todas as cotações da OC
  for (const c of cs) {
  const porPi = Object.fromEntries(o.itens.filter((i) => i.picItemId).map((i) => [i.picItemId, i]));
  const itens = (Array.isArray(c.itens) ? c.itens : []).map((ci) => {
    const ois = (ci.picItemIds || []).map((p) => porPi[p]).filter(Boolean);
    if (!ois.length) return ci;
    return { ...ci, quantidade: r3(ois.reduce((s0, x) => s0 + Number(x.quantidade), 0)), valorNegociado: Number(ois[0].valorUnitario) };
  });
  await prisma.cotacao.update({ where: { id: c.id }, data: { itens, condicao: o.condicaoFaturamento || c.condicao, prazoEntrega: o.prazoFabrica || c.prazoEntrega } });
  }
}

// v497 — situação de entrega da OC e a previsão de chegada
// coleta: a data da rota (reagendou a coleta, muda aqui) · transportadora/fornecedor: a previsão informada na NF/OC,
// ou emissão da NF + dias após o faturamento, ou o prazo da OC
export function entregaDaOc(o, rota) {
  const dt = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  if (o.status === "CANCELADA") return null;
  if (o.status === "RECEBIDA") return { status: "RECEBIDA", previsao: null };
  if (o.formaRecebimento === "COLETA") {
    if (rota?.status === "CONCLUIDA") return { status: "COLETADA", previsao: dt(rota.concluidaEm) || rota.data, fonte: "rota" };
    return { status: "EM_COLETA", previsao: rota?.data || dt(o.previsaoEntrega) || dt(o.prazoFabrica), fonte: rota ? "rota" : "oc" };
  }
  const calc = o.nfEmissao && o.diasAposFaturamento ? dt(new Date(new Date(o.nfEmissao).getTime() + o.diasAposFaturamento * 86400e3)) : null;
  const previsao = dt(o.previsaoEntrega) || calc || dt(o.prazoFabrica);
  if (o.formaRecebimento === "TRANSPORTADORA") return { status: "EM_TRANSPORTADORA", previsao, fonte: o.previsaoEntrega ? "informada" : calc ? "calculada" : "oc" };
  if (o.formaRecebimento === "ENTREGA_PROPRIA") return { status: "ENTREGA_FORNECEDOR", previsao, fonte: o.previsaoEntrega ? "informada" : "oc" };
  return { status: null, previsao };
}

// ---------------- v532 — baixa da OC (material recebido) ----------------
const MAX_ARQ = 15 * 1024 * 1024;
// arquivos: [{ nome, mime, conteudo(base64) }] — comprovante, foto do material, canhoto…
export async function baixarOc({ ocId, justificativa, arquivos }, quem) {
  const o = await prisma.ordemCompra.findUnique({ where: { id: Number(ocId) || 0 } });
  if (!o) return { error: "OC não encontrada." };
  if (o.status === "RECEBIDA") return { error: "Esta OC já foi baixada." };
  if (o.status === "CANCELADA") return { error: "OC cancelada não pode ser baixada." };
  const temNf = (await prisma.fiscalNota.count({ where: { ocId: o.id } })) > 0 || (await prisma.ocArquivo.count({ where: { ocId: o.id, tipo: { in: ["XML", "PDF"] } } })) > 0;
  const just = String(justificativa || "").trim();
  if (!temNf && just.length < 5) return { error: "Sem NF anexada: escreva a justificativa para baixar a OC." };
  for (const a of arquivos || []) {
    const conteudo = String(a.conteudo || "").replace(/^data:[^,]*,/, "");
    const tamanho = Math.floor((conteudo.length * 3) / 4);
    if (!conteudo) continue;
    if (tamanho > MAX_ARQ) return { error: `${a.nome}: maior que 15 MB.` };
  }
  for (const a of arquivos || []) {
    const conteudo = String(a.conteudo || "").replace(/^data:[^,]*,/, "");
    if (!conteudo) continue;
    await prisma.ocArquivo.create({ data: { ocId: o.id, tipo: "BAIXA", nome: String(a.nome || "arquivo").slice(0, 200), mime: a.mime || null, tamanho: Math.floor((conteudo.length * 3) / 4), conteudo, criadoPorNome: quem || null } });
  }
  await prisma.ordemCompra.update({ where: { id: o.id }, data: { status: "RECEBIDA", baixaEm: new Date(), baixaPorNome: quem || null, baixaJustificativa: just || null } });
  const lib = await liberarItensRecebidos(o.id);
  return { ok: true, ...lib };
}

// desfaz a baixa (os arquivos da baixa ficam) — itens liberados voltam para "NF"/"OC"
export async function reabrirOc(ocId) {
  const o = await prisma.ordemCompra.findUnique({ where: { id: Number(ocId) || 0 } });
  if (!o || o.status !== "RECEBIDA") return { error: "OC não está baixada." };
  await prisma.ordemCompra.update({ where: { id: o.id }, data: { status: o.nfNumero ? "NF_EMITIDA" : "ENVIADA", baixaEm: null, baixaPorNome: null, baixaJustificativa: null } });
  const pids = await picsDaOc(o.id);
  const antes = await prisma.compraItem.count({ where: { picId: { in: pids }, liberadoEm: { not: null } } });
  await reavaliarLiberacao(pids);   // v613 — só volta quem perdeu a matéria-prima principal
  await statusNfItens(o.id).catch(() => null);
  const depois = await prisma.compraItem.count({ where: { picId: { in: pids }, liberadoEm: { not: null } } });
  return { ok: true, voltaram: Math.max(0, antes - depois) };
}

async function picsDaOc(ocId) {
  const oc = await prisma.ordemCompra.findUnique({ where: { id: ocId }, include: { itens: { include: { picItem: { select: { picId: true } } } } } });
  return [...new Set([oc.picId, ...oc.itens.map((i) => i.picItem?.picId)].filter(Boolean))];
}

// v613 — matéria-prima principal do item (tecido/malha principal; produto de revenda/avulsa = o próprio material):
// é ela que libera o item para o PCP do Maycon. Aviamentos (e forro/MP extra) não barram a programação.
export function artigosPrincipais(it) {
  const dem = Array.isArray(it.demanda) ? it.demanda : [];
  let p = dem.filter((d) => ["PRINCIPAL", "REVENDA", "AVULSA"].includes(d.papel));
  if (!p.length) p = dem.filter((d) => d.categoria !== "AVIAMENTO");
  if (!p.length) p = dem;
  return [...new Set(p.map((d) => String(d.equiparadoA || d.artigoId)))];
}
// situação de compra de cada artigo do PIC: [true = OC recebida, false = OC em aberto / sem OC]
async function comprasDoPic(pid) {
  const ocis = await prisma.ocItem.findMany({ where: { picItem: { picId: pid } }, include: { oc: { select: { status: true } } } });
  const porArt = {};
  for (const x of ocis) { if (x.oc.status === "CANCELADA") continue; (porArt[x.artigoId] ||= []).push(x.oc.status === "RECEBIDA"); }
  const semOc = await prisma.picItem.findMany({ where: { picId: pid, ocItens: { none: {} } }, select: { artigoId: true } });
  for (const s0 of semOc) (porArt[s0.artigoId] ||= []).push(false);
  return porArt;
}
// reavalia os itens dos PICs: principal garantido (não precisou comprar = estoque, ou OCs dele recebidas) → liberado para o PCP;
// tudo recebido → ENTREGUE; OC reaberta → volta. Chamado ao gerar o PIC, ao baixar e ao reabrir OC.
export async function reavaliarLiberacao(pids) {
  const liberados = [];
  for (const pid of [...new Set(pids)].filter(Boolean)) {
    const porArt = await comprasDoPic(pid);
    const ok = (a) => !porArt[a] || (porArt[a].length && porArt[a].every(Boolean));
    const its = await prisma.compraItem.findMany({ where: { picId: pid, status: { in: ["PIC", "OC", "NF", "ENTREGUE"] } } });
    for (const it of its) {
      const comprados = Object.keys(necessidade(it)).filter((a) => porArt[a]);
      const princOk = artigosPrincipais(it).every(ok);
      const tudoOk = comprados.length > 0 && comprados.every(ok);
      const agora = new Date(), data = {};
      if (tudoOk && it.status !== "ENTREGUE") data.status = "ENTREGUE";
      if (!tudoOk && it.status === "ENTREGUE") data.status = "NF";
      if ((princOk || tudoOk) && !it.liberadoEm) { data.liberadoEm = agora; data.autorizadoEm = agora; }
      if (!princOk && !tudoOk && it.liberadoEm) { data.liberadoEm = null; data.autorizadoEm = null; }
      if (!Object.keys(data).length) continue;
      await prisma.compraItem.update({ where: { id: it.id }, data });
      if (data.liberadoEm) liberados.push({ pedido: it.pedidoNumero, chave: it.chave, descricao: it.descricao, avulsa: ehAvulsa(it.pedidoNumero), aviamentosPendentes: !tudoOk });
    }
  }
  return liberados;
}
export async function liberarItensRecebidos(ocId) {
  const liberados = await reavaliarLiberacao(await picsDaOc(ocId));
  const peds = liberados.filter((x) => !x.avulsa);
  return { liberados: peds.length, pedidos: [...new Set(peds.map((x) => x.pedido))] };
}

// v1654 — compras ainda abertas de um pedido (PCP pergunta antes de concluir): itens de PIC/cotação/OC não recebidos
//   (inclusive compras avulsas ligadas ao pedido) e demanda ainda no levantamento
export async function comprasPendentesDoPedido(numero) {
  const n = String(numero || "").replace(/\D/g, "");
  if (!n) return [];
  const doPed = (o) => (o.avulsa ? new RegExp(`PEDIDOS?[\\s\\d,]*\\b${n}\\b`, "i").test(String(o.cliente || "")) : String(o.pedido || "").replace(/\D/g, "") === n);
  const pis = await prisma.picItem.findMany({ where: { pic: { status: { not: "CANCELADO" } } },
    select: { id: true, quantidade: true, info: true, pic: { select: { numero: true } }, ocItens: { select: { oc: { select: { numero: true, status: true } } } } } });
  const out = [];
  for (const pi of pis) {
    const inf = pi.info || {};
    const ps = (Array.isArray(inf.pedidos) ? inf.pedidos : []).filter(doPed);
    if (!ps.length) continue;
    const ocs = pi.ocItens.map((x) => x.oc).filter((o) => o && o.status !== "CANCELADA");
    if (ocs.some((o) => o.status === "RECEBIDA")) continue;
    const q = ps.reduce((s, o) => s + (Number(o.quantidade) || 0), 0);
    out.push({ nome: [inf.nome, inf.cor].filter(Boolean).join(" "), quantidade: Math.round(q * 1000) / 1000, unidade: inf.unidade || "",
      etapa: ocs.length ? `${ocs[0].numero} (${ocs[0].status === "NF_EMITIDA" ? "NF emitida" : ocs[0].status === "ENVIADA" ? "enviada" : "aberta"})` : `${pi.pic.numero}${ps.some((o) => o.avulsa) ? " · avulsa" : ""}`, avulsa: ps.some((o) => o.avulsa) });
  }
  const lev = await prisma.compraItem.findMany({ where: { pedidoNumero: n, status: "LEVANTAMENTO" }, select: { chave: true, demanda: true } });
  for (const ci of lev) for (const d of Array.isArray(ci.demanda) ? ci.demanda : [])
    out.push({ nome: [d.nome, d.cor].filter(Boolean).join(" "), quantidade: Number(d.quantidade) || 0, unidade: d.unidade || "", etapa: "levantamento", avulsa: false });
  return out;
}
