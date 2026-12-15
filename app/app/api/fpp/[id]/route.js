import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../lib/prisma";
import { registrarNegociacao, criarComNumero } from "../../../../lib/fppNumero";
import { sincronizarArtigosFpp, refazerDemandasDaFpp } from "../../../../lib/compras";

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const f = await prisma.fpp.findUnique({ where: { id: Number(params.id) } });
  if (!f) return NextResponse.json({ error: "Ficha não encontrada." }, { status: 404 });
  return NextResponse.json(f);
}

export async function DELETE(_req, { params }) {
  // v1623 — FPP excluída: os itens padrão dela saem de uso (somem do lançamento de pedido e do portal do cliente)
  await prisma.itemPadrao.updateMany({ where: { fppId: Number(params.id), ativo: true }, data: { ativo: false, atualizadoPorNome: "FPP EXCLUÍDA" } }).catch(() => null);
  await prisma.fpp.delete({ where: { id: Number(params.id) } });
  return NextResponse.json({ ok: true });
}

// PATCH: atualiza uma ficha existente (edição)
import { maiusc, up } from "@/lib/fppMaiusc";
export async function PATCH(req, { params }) {
  const b = await req.json();
  const data = {};
  if (b.item != null) data.item = String(b.item).toUpperCase();
  if (b.nomeComercial !== undefined) data.nomeComercial = b.nomeComercial ? String(b.nomeComercial).toUpperCase() : null;
  if (b.tipo != null) data.tipo = ["PLANO", "REVENDA"].includes(b.tipo) ? b.tipo : "MALHA";   // v512 — revenda
  if (b.clienteGrupoId !== undefined) { data.clienteGrupoId = Number(b.clienteGrupoId) || null; if (data.clienteGrupoId) b.clienteId = null; }   // v1052 — FPP do grupo
  if (b.clienteNome && b.clienteId == null && !(Number(b.clienteGrupoId) > 0)) { const { clienteDaFpp } = await import("@/lib/fppCliente"); b.clienteId = await clienteDaFpp(b.clienteNome); b.clienteNome = String(b.clienteNome).trim().toUpperCase(); }   // v805
  if (b.clienteId !== undefined) data.clienteId = b.clienteId != null ? Number(b.clienteId) : null;
  if (b.clienteNome !== undefined) data.clienteNome = b.clienteNome || null;
  if (b.negociacao !== undefined) data.negociacao = b.negociacao ? String(b.negociacao).toUpperCase() : null;
  if (b.qtde !== undefined) data.qtde = b.qtde != null ? Number(b.qtde) : null;
  if (b.condicaoPagamento !== undefined) data.condicaoPagamento = b.condicaoPagamento ? up(b.condicaoPagamento) : null;
  if (b.leadTime !== undefined) data.leadTime = b.leadTime != null ? Number(b.leadTime) : null;
  if (b.entradas !== undefined) data.entradas = maiusc(b.entradas || {});   // v973
  if (b.overrides !== undefined) data.overrides = b.overrides || Prisma.DbNull;
  if (b.resultados !== undefined) data.resultados = b.resultados || {};
  if (b.custoProducao !== undefined) data.custoProducao = b.custoProducao != null ? Number(b.custoProducao) : null;
  if (b.custoFinal !== undefined) data.custoFinal = b.custoFinal != null ? Number(b.custoFinal) : null;
  if (b.valorProposto !== undefined) data.valorProposto = b.valorProposto != null ? Number(b.valorProposto) : null;
  if (b.margem !== undefined) data.margem = b.margem != null ? Number(b.margem) : null;
  if (b.totalItem !== undefined) data.totalItem = b.totalItem != null ? Number(b.totalItem) : null;
  const antes = data.nomeComercial !== undefined ? await prisma.fpp.findUnique({ where: { id: Number(params.id) }, select: { nomeComercial: true } }).catch(() => null) : null;
  const f = await prisma.fpp.update({ where: { id: Number(params.id) }, data });
  // v1620 — nome comercial mudou: os itens padrão desta FPP que usavam o nome antigo passam a usar o novo (o portal do cliente lê o item padrão)
  try {
    const nrm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
    if (antes && f.nomeComercial && nrm(antes.nomeComercial) !== nrm(f.nomeComercial)) {
      const ips = await prisma.itemPadrao.findMany({ where: { fppId: f.id }, select: { id: true, nomeInterno: true } });
      for (const ip of ips) if (!antes.nomeComercial || nrm(ip.nomeInterno) === nrm(antes.nomeComercial)) await prisma.itemPadrao.update({ where: { id: ip.id }, data: { nomeInterno: f.nomeComercial } });
    }
  } catch (e) { console.error("item padrão da FPP", e); }
  await registrarNegociacao(f.negociacao);
  let mudouArt = false;
  try { mudouArt = await sincronizarArtigosFpp(f); } catch (e) { console.error("artigos da FPP", e); }
  try { await refazerDemandasDaFpp(f.id); } catch (e) { console.error("demandas da FPP", e); }   // v525 — itens no levantamento acompanham a FPP
  try { const { alertarFppAlterada } = await import("@/lib/compras"); await alertarFppAlterada(f.id, b.atualizadoPorNome || b.quem || null); } catch (e) { console.error("alerta FPP", e); }   // v1304 — já em PIC/cotação/OC: só a crítica
  if (mudouArt) return NextResponse.json(await prisma.fpp.findUnique({ where: { id: f.id } }));
  return NextResponse.json(f);
}

// POST { acao: "clonar", criadoPorId, criadoPorNome } → cria uma FPP NOVA copiando esta (a original não muda)
export async function POST(req, { params }) {
  const b = await req.json().catch(() => ({}));
  if (b.acao !== "clonar") return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
  const o = await prisma.fpp.findUnique({ where: { id: Number(params.id) } });
  if (!o) return NextResponse.json({ error: "Ficha não encontrada." }, { status: 404 });
  const nome = `CÓPIA DE ${o.nomeComercial || o.item || "FPP"}`.toUpperCase();
  const { id, numero, createdAt, updatedAt, ...resto } = o;
  const f = await criarComNumero({
    ...resto, nomeComercial: nome, entradas: { ...(o.entradas || {}), nomeComercial: nome, grupoCores: undefined, corPrincipal: undefined },   // v968 — a cópia sai do grupo de cores
    criadoPorId: b.criadoPorId != null ? Number(b.criadoPorId) : o.criadoPorId, criadoPorNome: b.criadoPorNome || o.criadoPorNome,
  });
  await (await import("@/lib/fppEstampas")).copiarEstampas(o.id, f.id);   // v806 — arquivos das estampas vão junto
  return NextResponse.json(f);
}

