// v478 — cotações: geradas no PIC (uma por fornecedor), resposta do fornecedor e aplicação do preço nos itens do PIC
import { prisma } from "@/lib/prisma";
import { gerarOcsItens, rotasDeColeta } from "@/lib/pic";   // v479 · v486

const num = (v) => { if (v === "" || v == null) return null; const n = Number(String(v).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : null; };
const out = (c) => ({ ...c, prazoEntrega: c.prazoEntrega ? c.prazoEntrega.toISOString().slice(0, 10) : null });

export async function criarCotacoes(grupos, pics, quem) {
  const criadas = [];
  for (const g of grupos || []) {
    const itens = (g.itens || []).map((i) => ({ nome: String(i.nome || ""), det: i.det || "", quantidade: Number(i.quantidade) || 0, unidade: i.unidade || null,
      picItemIds: (i.picItemIds || []).map(Number).filter(Boolean), valorUnitario: null, prazo: null, obs: null }));
    if (!itens.length) continue;
    // v1051 — juntar na cotação aberta do mesmo fornecedor (sem OC): soma as linhas iguais; a cotação volta a "gerada" para reenviar
    if (g.juntarEm) {
      const ex = await prisma.cotacao.findUnique({ where: { id: Number(g.juntarEm) } });
      if (ex && ["GERADA", "ENVIADA", "RESPONDIDA"].includes(ex.status)) {
        const novos = juntarItens(Array.isArray(ex.itens) ? ex.itens : [], itens);
        const ps = [...new Set(`${ex.pics || ""}, ${pics || ""}`.split(",").map((x) => x.trim()).filter(Boolean))].join(", ");
        criadas.push({ ...out(await prisma.cotacao.update({ where: { id: ex.id }, data: { itens: novos, pics: ps || null, status: "GERADA" } })), juntada: true });
        continue;
      }
    }
    const c = await prisma.cotacao.create({ data: { numero: `TMP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, fornecedorId: g.fornecedor?.id ? Number(g.fornecedor.id) : null,
      fornecedorNome: String(g.fornecedor?.nomeFantasia || g.fornecedor?.nome || g.fornecedor?.razaoSocial || "").toUpperCase() || "SEM NOME", pics: pics || null, itens, criadoPorNome: quem || null } });
    const numero = `COT ${String(c.id).padStart(4, "0")}`;
    criadas.push(out(await prisma.cotacao.update({ where: { id: c.id }, data: { numero } })));
  }
  return { ok: true, cotacoes: criadas };
}

const chaveLinha = (i) => `${String(i.nome || "").trim().toUpperCase()}|${String(i.det || "").trim().toUpperCase()}|${i.unidade || ""}`;
function juntarItens(atuais, novos) {
  const l = atuais.map((i) => ({ ...i, picItemIds: [...(i.picItemIds || [])] }));
  for (const n of novos) {
    const x = l.find((i) => chaveLinha(i) === chaveLinha(n));
    if (x) { x.quantidade = Math.round(((Number(x.quantidade) || 0) + (Number(n.quantidade) || 0)) * 1000) / 1000; x.picItemIds = [...new Set([...x.picItemIds, ...n.picItemIds])]; }
    else l.push(n);
  }
  return l;
}
// v1059 — unidade comercial do item da cotação: { tipo: ROLO|PEÇA|…, fator: X, unidade: M|KG|…, qtd } (qtd = nº de rolos/peças, editável)
// v1070 — com unidade comercial, o valor unitário da cotação é POR EMBALAGEM (grosa, caixa, rolo…): no PIC/OC vira valor da unidade base
export const fatorComercial = (i) => (i?.comercial && Number(i.comercial.qtd) > 0 && Number(i.comercial.fator) > 0 ? Number(i.comercial.fator) : 1);
export const valorBase = (i, v) => (v == null ? null : Math.round((Number(v) / fatorComercial(i)) * 1e6) / 1e6);
export const baseComercial = (i) => (i?.comercial && Number(i.comercial.qtd) > 0 && Number(i.comercial.fator) > 0 ? Math.round(Number(i.comercial.qtd) * Number(i.comercial.fator) * 1000) / 1000 : null);
export async function salvarComercial(id, k, com) {
  const c = await prisma.cotacao.findUnique({ where: { id: Number(id) || 0 } });
  if (!c) return { error: "Cotação não encontrada." };
  if (c.status === "OC") return { error: "Cotação já virou OC." };
  const its = Array.isArray(c.itens) ? [...c.itens] : [];
  if (!its[k]) return { error: "Item não encontrado." };
  // v1101 — o valor já respondido acompanha a unidade: R$ 15,12/m vira R$ 1.512,00 por rolo de 100 m (e volta ao tirar o rolo)
  const fAnt = fatorComercial(its[k]);
  const conv = (f) => (its[k].valorUnitario == null || fAnt === f ? {} : { valorUnitario: Math.round((Number(its[k].valorUnitario) / fAnt) * f * 1e6) / 1e6 });
  if (!com) { const { comercial, ...r } = its[k]; its[k] = { ...r, ...conv(1) }; }
  else {
    const tipo = String(com.tipo || "").trim().toUpperCase().slice(0, 20), fator = num(com.fator), qtd = num(com.qtd), unidade = String(com.unidade || its[k].unidade || "").trim().toUpperCase().slice(0, 6);
    if (!tipo || !(fator > 0) || !(qtd > 0)) return { error: "Informe a embalagem (rolo, peça…), quanto tem em cada uma e quantas comprar." };
    its[k] = { ...its[k], ...conv(fator), comercial: { tipo, fator, unidade, qtd } };
  }
  return { ok: true, cotacao: out(await prisma.cotacao.update({ where: { id: c.id }, data: { itens: its } })) };
}
// v1051 — juntar cotações abertas do mesmo fornecedor numa só (as outras são canceladas)
export async function juntarCotacoes(destId, ids) {
  const d = await prisma.cotacao.findUnique({ where: { id: Number(destId) || 0 } });
  if (!d || !["GERADA", "ENVIADA", "RESPONDIDA"].includes(d.status)) return { error: "Cotação de destino não encontrada ou já com OC." };
  const os = await prisma.cotacao.findMany({ where: { id: { in: (ids || []).map(Number).filter((x) => x && x !== d.id) }, status: { in: ["GERADA", "ENVIADA", "RESPONDIDA"] } } });
  const fora = os.filter((o) => (d.fornecedorId ? o.fornecedorId !== d.fornecedorId : o.fornecedorNome !== d.fornecedorNome));
  if (fora.length) return { error: `${fora.map((o) => o.numero).join(", ")} é de outro fornecedor.` };
  if (!os.length) return { error: "Nada para juntar." };
  let itens = Array.isArray(d.itens) ? d.itens : [];
  for (const o of os) itens = juntarItens(itens, (Array.isArray(o.itens) ? o.itens : []).map((i) => ({ ...i, picItemIds: i.picItemIds || [] })));
  const ps = [...new Set([d.pics, ...os.map((o) => o.pics)].join(",").split(",").map((x) => x.trim()).filter(Boolean))].join(", ");
  const novo = await prisma.cotacao.update({ where: { id: d.id }, data: { itens, pics: ps || null, status: "GERADA", obs: [d.obs, `Juntou ${os.map((o) => o.numero).join(", ")}`].filter(Boolean).join(" · ").slice(0, 2000) } });
  await prisma.cotacao.updateMany({ where: { id: { in: os.map((o) => o.id) } }, data: { status: "CANCELADA", obs: `Juntada na ${d.numero}` } });
  return { ok: true, cotacao: out(novo), juntadas: os.map((o) => o.numero) };
}

export async function listarCotacoes() {
  const l = await prisma.cotacao.findMany({ where: { status: { not: "CANCELADA" } }, orderBy: { id: "desc" }, take: 150 });
  const fIds = [...new Set(l.map((c) => c.fornecedorId).filter(Boolean))];
  const fs = Object.fromEntries((await prisma.fornecedor.findMany({ where: { id: { in: fIds } } })).map((f) => [f.id, f]));
  const ocL = await prisma.ordemCompra.findMany({ where: { id: { in: l.map((c) => c.ocId).filter(Boolean) } }, select: { id: true, numero: true, formaRecebimento: true, fornecedorId: true, createdAt: true } });
  const ocs = Object.fromEntries(ocL.map((o) => [o.id, o.numero]));
  const rotasOc = await rotasDeColeta(ocL);   // v486
  const formaOc = Object.fromEntries(ocL.map((o) => [o.id, o.formaRecebimento]));
  // v528 — valor previsto na FPP de cada item (média ponderada da demanda dos itens de pedido que geraram o PIC)
  const pids = [...new Set(l.flatMap((c) => (Array.isArray(c.itens) ? c.itens : []).flatMap((i) => i.picItemIds || [])))];
  const pis = pids.length ? await prisma.picItem.findMany({ where: { id: { in: pids } }, select: { id: true, picId: true, artigoId: true, info: true } }) : [];
  const cis = pis.length ? await prisma.compraItem.findMany({ where: { picId: { in: [...new Set(pis.map((x) => x.picId))] } }, select: { picId: true, demanda: true } }) : [];
  const prev = {};   // picItemId → { q, v }
  for (const pi of pis) {
    let q = 0, v = 0;
    for (const ci of cis) if (ci.picId === pi.picId) for (const d of Array.isArray(ci.demanda) ? ci.demanda : [])
      if ((d.equiparadoA || d.artigoId) === pi.artigoId && Number(d.valorUnitario) > 0) { q += Number(d.quantidade) || 0; v += (Number(d.quantidade) || 0) * Number(d.valorUnitario); }
    if (q > 0) prev[pi.id] = { q, v };
  }
  // v913 — pedidos de origem de cada item (para dispensar compras pela cotação)
  const origens = (i) => { const m = new Map(); for (const id of i.picItemIds || []) for (const o of (pis.find((x) => x.id === id)?.info?.pedidos || [])) m.set(`${o.pedido}|${o.chave}`, { pedido: o.pedido, chave: o.chave, cliente: o.cliente || null, quantidade: o.quantidade, avulsa: !!o.avulsa }); return [...m.values()]; };
  // v1059 — categoria do artigo (unidade comercial padrão: tecido plano = rolo de 100 m, malha = peça de 20 kg)
  const catArt = Object.fromEntries((pis.length ? await prisma.artigo.findMany({ where: { id: { in: [...new Set(pis.map((x) => x.artigoId))] } }, select: { id: true, categoria: true } }) : []).map((a) => [a.id, a.categoria]));
  const categoria = (i) => { const pi = pis.find((x) => (i.picItemIds || []).includes(x.id)); return pi ? catArt[pi.artigoId] || null : null; };
  const previsto = (i) => { let q = 0, v = 0; for (const id of i.picItemIds || []) if (prev[id]) { q += prev[id].q; v += prev[id].v; } return q > 0 ? Math.round((v / q) * 10000) / 10000 : null; };
  const arqs = await prisma.cotacaoArquivo.findMany({ where: { cotacaoId: { in: l.map((c) => c.id) } }, select: { id: true, cotacaoId: true, nome: true, mime: true, tamanho: true, criadoPorNome: true, createdAt: true }, orderBy: { id: "asc" } });   // v481
  return l.map((c) => ({ ...out(c), itens: (Array.isArray(c.itens) ? c.itens : []).map((i) => ({ ...i, previstoFpp: previsto(i) == null ? null : Math.round(previsto(i) * fatorComercial(i) * 10000) / 10000, origens: origens(i), alertasFpp: (i.picItemIds || []).flatMap((id) => pis.find((x) => x.id === id)?.info?.alertasFpp || []), categoria: categoria(i), artigoId: pis.find((x) => (i.picItemIds || []).includes(x.id))?.artigoId || null }))   /* v1069 — D da cotação dispensa só o artigo */, arquivos: arqs.filter((a) => a.cotacaoId === c.id), ocNumero: ocs[c.ocId] || null, ocForma: formaOc[c.ocId] || null, rota: rotasOc[c.ocId] || null, fornecedor: fs[c.fornecedorId] ? { id: c.fornecedorId, nome: fs[c.fornecedorId].nomeFantasia || fs[c.fornecedorId].nome, nomeFantasia: fs[c.fornecedorId].nomeFantasia, razaoSocial: fs[c.fornecedorId].razaoSocial, telefone: fs[c.fornecedorId].telefone, telefones: fs[c.fornecedorId].telefones } : { nome: c.fornecedorNome } }));
}

// v1400 — quantidade que aparece na cotação (embalagens comerciais ou a quantidade do item)
export const qtdCotacao = (i) => (i?.comercial && Number(i.comercial.qtd) > 0 && Number(i.comercial.fator) > 0 ? Number(i.comercial.qtd) : Number(i?.quantidade) || 0);

// resposta do fornecedor: { id, itens: [{ valorUnitario, prazo, obs }] (mesma ordem), condicao, prazoEntrega, obs }
export async function responderCotacao(b) {
  const c = await prisma.cotacao.findUnique({ where: { id: Number(b.id) } });
  if (!c) return { error: "Cotação não encontrada." };
  const its = (Array.isArray(c.itens) ? c.itens : []).map((i, k) => {
    const r = (b.itens || [])[k] || {};
    const naoTem = !!r.naoTem;   // v484 — fornecedor não tem o item
    // v1400 — atendimento parcial: o fornecedor atende só parte da quantidade (o restante volta para o PIC ao gerar a OC)
    const qTot = qtdCotacao(i), qa = num(r.qtdAtende);
    const parcial = !naoTem && !!r.parcial && qa > 0 && qa < qTot;
    return { ...i, naoTem, parcial, qtdAtende: parcial ? qa : null, valorUnitario: naoTem ? null : num(r.valorUnitario), prazo: !naoTem && /^\d{4}-\d{2}-\d{2}$/.test(String(r.prazo || "")) ? r.prazo : null, obs: String(r.obs || "").trim() || null };
  });
  const algum = its.some((i) => i.valorUnitario != null || i.naoTem);
  const n = await prisma.cotacao.update({ where: { id: c.id }, data: { itens: its, condicao: String(b.condicao || "").trim() || null,
    prazoEntrega: /^\d{4}-\d{2}-\d{2}$/.test(String(b.prazoEntrega || "")) ? new Date(`${b.prazoEntrega}T12:00:00Z`) : null, obs: String(b.obs || "").trim() || null,
    ...(["GERADA", "ENVIADA"].includes(c.status) && algum ? { status: "RESPONDIDA", respondidaEm: new Date(), enviadaEm: c.enviadaEm || new Date() } : {}) } });
  return { ok: true, cotacao: out(n) };
}

// aplica preço e fornecedor da cotação nos itens do PIC que ainda não estão em OC
export async function aplicarCotacao(id) {
  const c = await prisma.cotacao.findUnique({ where: { id: Number(id) } });
  if (!c) return { error: "Cotação não encontrada." };
  if (!c.fornecedorId) return { error: "Fornecedor da cotação não está no cadastro." };
  let n = 0, emOc = 0;
  for (const i of Array.isArray(c.itens) ? c.itens : []) {
    if (i.valorUnitario == null) continue;
    for (const pid of i.picItemIds || []) {
      const pi = await prisma.picItem.findUnique({ where: { id: pid }, include: { ocItens: { select: { id: true } } } });
      if (!pi) continue;
      if (pi.ocItens.length) { emOc++; continue; }
      await prisma.picItem.update({ where: { id: pi.id }, data: { fornecedorId: c.fornecedorId, valorUnitario: valorBase(i, i.valorUnitario) } });
      n++;
    }
  }
  if (!n) return { error: emOc ? "Os itens desta cotação já estão em OC." : "Preencha o valor unitário de algum item da cotação." };
  await prisma.cotacao.update({ where: { id: c.id }, data: { status: "APLICADA", aplicadaEm: new Date() } });
  return { ok: true, aplicados: n, emOc };
}

export async function cancelarCotacao(id) {
  await prisma.cotacao.update({ where: { id: Number(id) }, data: { status: "CANCELADA" } });
  return { ok: true };
}

// v479 — card copiado, baixado ou aberto no WhatsApp: a cotação passa a "enviada"
export async function marcarEnviada(id) {
  const c = await prisma.cotacao.findUnique({ where: { id: Number(id) } });
  if (!c) return { error: "Cotação não encontrada." };
  if (c.status === "GERADA") await prisma.cotacao.update({ where: { id: c.id }, data: { status: "ENVIADA", enviadaEm: new Date() } });
  return { ok: true };
}

// v479 — gera a OC a partir da cotação: valor negociado por item, prazo, forma de recebimento
// b: { id, itens: [{ valorNegociado }], prazoEntrega, forma, diasAposFaturamento, condicao, quem }
// v488 — várias cotações do mesmo fornecedor numa OC só
// b: { cotacoes: [{ id, itens: [{ valorNegociado }] }] (ou id + itens de uma só), prazoEntrega, forma, diasAposFaturamento, condicao, quem }
export async function gerarOcDaCotacao(b) {
  const lista = Array.isArray(b.cotacoes) && b.cotacoes.length ? b.cotacoes : [{ id: b.id, itens: b.itens }];
  const cs = [];
  for (const x of lista) { const c = await prisma.cotacao.findUnique({ where: { id: Number(x.id) } }); if (!c) return { error: "Cotação não encontrada." }; cs.push({ c, itens: x.itens || [] }); }
  if (cs.some(({ c }) => c.status === "OC")) return { error: `${cs.filter(({ c }) => c.status === "OC").map(({ c }) => c.numero).join(", ")} já gerou OC.` };
  if (cs.some(({ c }) => !c.fornecedorId)) return { error: "O fornecedor da cotação não está no cadastro: cadastre e gere a cotação de novo." };
  if (new Set(cs.map(({ c }) => c.fornecedorId)).size > 1) return { error: "Só junta numa OC cotações do mesmo fornecedor." };
  const forma = ["COLETA", "TRANSPORTADORA", "ENTREGA_PROPRIA"].includes(b.forma) ? b.forma : null;
  if (!forma) return { error: "Escolha a forma de recebimento." };
  const fid = cs[0].c.fornecedorId;
  const ids = [], novos = [];
  for (const { c, itens } of cs) {
    const its = (Array.isArray(c.itens) ? c.itens : []).map((i, k) => ({ ...i, valorNegociado: i.naoTem ? null : num(itens[k]?.valorNegociado) ?? i.valorUnitario }));
    if (its.some((i) => !i.naoTem && !(i.valorNegociado > 0))) return { error: `Informe o valor negociado dos itens da ${c.numero}.` };
    novos.push({ c, its });
    // v1059 — unidade comercial: a OC sai com a quantidade comercial (ex.: 4 rolos × 100 m = 400 m); a diferença fica na 1ª linha do PIC
    // v1400 — atendimento parcial: separa no PIC a parte atendida (vai para a OC) do restante (volta para o PIC, sem fornecedor)
    for (const i of its) {
      if (i.naoTem || !i.parcial || !(i.qtdAtende > 0)) continue;
      const fr = Math.min(1, i.qtdAtende / (qtdCotacao(i) || i.qtdAtende));
      const pis = await prisma.picItem.findMany({ where: { id: { in: (i.picItemIds || []).map(Number) } }, orderBy: { id: "asc" }, include: { ocItens: { select: { id: true } } } });
      const livres = pis.filter((p) => !p.ocItens.length);
      let alvo = Math.round(livres.reduce((s0, p) => s0 + Number(p.quantidade), 0) * fr * 1000) / 1000;
      const atendidos = [];
      for (const p of livres) {
        const q = Number(p.quantidade);
        if (alvo <= 1e-9) continue;   // sobra inteira: fica no PIC
        if (q <= alvo + 1e-9) { atendidos.push(p.id); alvo = Math.round((alvo - q) * 1000) / 1000; continue; }
        // divide a linha: a parte atendida fica nesta, o restante vira uma linha nova no PIC
        const resto = Math.round((q - alvo) * 1000) / 1000;
        await prisma.picItem.update({ where: { id: p.id }, data: { quantidade: alvo } });
        await prisma.picItem.create({ data: { picId: p.picId, artigoId: p.artigoId, ppItemId: p.ppItemId, quantidade: resto, info: { ...(p.info || {}), restanteDe: p.id, restanteCotacao: c.numero }, fornecedoresCotacao: p.fornecedoresCotacao ?? [] } });
        atendidos.push(p.id); alvo = 0;
      }
      i.picItemIdsOriginais = i.picItemIds;
      i.picItemIds = atendidos;
      i.restanteNoPic = Math.round((qtdCotacao(i) - i.qtdAtende) * 1000) / 1000;
    }
    for (const i of its) {
      if (i.parcial) continue;   // v1400 — parcial: a quantidade atendida já foi separada acima
      const base = i.naoTem ? null : baseComercial(i);
      if (!base) continue;
      const pis = await prisma.picItem.findMany({ where: { id: { in: (i.picItemIds || []).map(Number) } }, orderBy: { id: "asc" }, include: { ocItens: { select: { id: true } } } });
      const livres = pis.filter((p) => !p.ocItens.length);
      if (!livres.length) continue;
      const soma = livres.reduce((s0, p) => s0 + Number(p.quantidade), 0);
      const dif = Math.round((base - soma) * 1000) / 1000;
      if (Math.abs(dif) > 1e-9) await prisma.picItem.update({ where: { id: livres[0].id }, data: { quantidade: Math.max(0.001, Math.round((Number(livres[0].quantidade) + dif) * 1000) / 1000) } });
    }
    for (const i of its) if (!i.naoTem) for (const pid of i.picItemIds || []) {   // v484 — "não tem" fica fora da OC
      const pi = await prisma.picItem.findUnique({ where: { id: pid }, include: { ocItens: { select: { id: true } } } });
      if (!pi || pi.ocItens.length || ids.includes(pi.id)) continue;
      await prisma.picItem.update({ where: { id: pi.id }, data: { fornecedorId: fid, valorUnitario: valorBase(i, i.valorNegociado) } });
      ids.push(pi.id);
    }
  }
  if (!ids.length) return { error: "Os itens destas cotações já estão em OC (ou o fornecedor não tem nenhum)." };
  const r = await gerarOcsItens(ids, b.quem, b.juntarOc ? { [fid]: Number(b.juntarOc) } : null);   // v1072 — ou na OC aberta do mesmo fornecedor
  if (r.error) return r;
  const oc = r.ocs[0];
  const prazo = /^\d{4}-\d{2}-\d{2}$/.test(String(b.prazoEntrega || "")) ? new Date(`${b.prazoEntrega}T12:00:00Z`) : null;
  if (oc.juntada) {
    const o0 = await prisma.ordemCompra.findUnique({ where: { id: oc.id } });
    await prisma.ordemCompra.update({ where: { id: oc.id }, data: { formaRecebimento: o0.formaRecebimento || forma, prazoFabrica: o0.prazoFabrica || prazo,
      condicaoFaturamento: o0.condicaoFaturamento || String(b.condicao || cs[0].c.condicao || "").trim() || null } });
  } else await prisma.ordemCompra.update({ where: { id: oc.id }, data: { cotacaoId: cs[0].c.id, formaRecebimento: forma,
    diasAposFaturamento: forma === "TRANSPORTADORA" ? (parseInt(b.diasAposFaturamento, 10) || null) : null,
    prazoFabrica: prazo, condicaoFaturamento: String(b.condicao || cs[0].c.condicao || "").trim() || null } });
  for (const { c, its } of novos) await prisma.cotacao.update({ where: { id: c.id }, data: { status: "OC", ocId: oc.id, itens: its, aplicadaEm: new Date() } });
  return { ok: true, oc: { id: oc.id, numero: oc.numero }, forma, cotacoes: novos.map(({ c }) => c.numero) };
}

// v491 — liga a cotação (e as outras com o mesmo nome de fornecedor) ao cadastro de fornecedores
export async function vincularFornecedor(id, fornecedorId) {
  const c = await prisma.cotacao.findUnique({ where: { id: Number(id) } });
  const f = await prisma.fornecedor.findUnique({ where: { id: Number(fornecedorId) || 0 } });
  if (!c || !f) return { error: "Cotação ou fornecedor não encontrado." };
  const nome = String(f.nomeFantasia || f.nome || f.razaoSocial || "").toUpperCase();
  const r = await prisma.cotacao.updateMany({ where: { OR: [{ id: c.id }, { fornecedorId: null, fornecedorNome: c.fornecedorNome }] }, data: { fornecedorId: f.id, fornecedorNome: nome } });
  return { ok: true, cotacoes: r.count };
}
