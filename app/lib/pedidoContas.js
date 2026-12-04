// v1336 — regra: todo pedido vendido (não interno) TEM contas a receber — Meridian (FinTitulo), NORT ou LOJA (PortalFinTitulo).
//   Remessa só entrega; quem cobra são as contas. Este módulo diz, para cada pedido, quais contas são dele e se cobrem o total:
//   · contas do próprio pedido: "PED|<nº>|…" (entrada/parcelas), "PV:<nº>:…" (sem nota) e, no Portal, chave "PED|<nº>|…" ou nº do documento
//   · contas das NFs ligadas ao pedido (nº da NF no título/documento + mesma empresa pelo CNPJ raiz)
//   · contas vinculadas à mão (PedidoVenda.contasVinculadas: { fin: [ids], portal: [ids] }) — ex.: venda faturada em outro pedido do KM
//   · pedido de fechamento mensal já fechado: as contas são do fechamento
import { prisma } from "@/lib/prisma";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dig = (s) => String(s || "").replace(/\D/g, "");
const semZ = (n) => String(n ?? "").trim().replace(/^NF(S-E)?\s*/i, "").replace(/^0+(?=\d)/, "");
const raiz = (cnpj) => { const d = dig(cnpj); const c = d.length > 11 && d.length < 14 ? d.padStart(14, "0") : d; return c.length === 14 ? c.slice(0, 8) : c; };
const nfsDoPedido = (p) => {
  const fp = p.faturamentoPendente && typeof p.faturamentoPendente === "object" ? p.faturamentoPendente : {};
  return [...new Set([...(Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).map((x) => x?.numero), ...String(p.nfNumero || "").split(/[,\s]+/), ...String(fp.nfNumero || "").split(/[,\s]+/),
    ...(Array.isArray(p.kmNfs) ? p.kmNfs.filter((x) => !x?.cancelada).map((x) => x?.numero) : [])].map(semZ).filter((x) => /^\d{2,7}$/.test(x)))];
};
const reNf = (n) => new RegExp(`(^|[^0-9])0*${n}([^0-9]|$)`);

// pedidos: [{ numero, cnpj, total, interno, nfsFaturadas, nfNumero, faturamentoPendente, kmNfs, contasVinculadas, pagamento, status }]
export async function contasDosPedidos(pedidos) {
  const ps = (pedidos || []).filter((p) => p?.numero);
  if (!ps.length) return {};
  const nums = ps.map((p) => String(p.numero));
  const raizes = [...new Set(ps.map((p) => raiz(p.cnpj)).filter(Boolean))];
  const fin = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: { not: "CANCELADO" }, OR: [
      ...nums.flatMap((n) => [{ chaveImport: { startsWith: `PED|${n}|` } }, { chaveImport: { startsWith: `PV:${n}:` } }]),
      ...raizes.map((r) => ({ documento: { startsWith: r } })) ] },
    select: { id: true, titulo: true, numeroDoc: true, documento: true, valor: true, status: true, chaveImport: true } }).catch(() => []);
  const portal = await prisma.portalFinTitulo.findMany({ where: { tipo: "RECEBER", status: { not: "CANCELADO" }, OR: [
      ...nums.map((n) => ({ chave: { startsWith: `PED|${n}|` } })), { numeroDoc: { in: nums } }] },
    select: { id: true, descricao: true, numeroDoc: true, valor: true, status: true, chave: true } }).catch(() => []);
  const vincFin = new Set(), vincPortal = new Set();
  for (const p of ps) { const v = p.contasVinculadas || {}; for (const id of v.fin || []) vincFin.add(Number(id)); for (const id of v.portal || []) vincPortal.add(Number(id)); }
  const extraFin = vincFin.size ? await prisma.finTitulo.findMany({ where: { id: { in: [...vincFin] }, status: { not: "CANCELADO" } }, select: { id: true, titulo: true, numeroDoc: true, documento: true, valor: true, status: true, chaveImport: true } }).catch(() => []) : [];
  const extraPortal = vincPortal.size ? await prisma.portalFinTitulo.findMany({ where: { id: { in: [...vincPortal] }, status: { not: "CANCELADO" } }, select: { id: true, descricao: true, numeroDoc: true, valor: true, status: true, chave: true } }).catch(() => []) : [];
  // v1408 — regra do Igor: NF emitida = contas no valor da NF. Pedido todo faturado cobre quando as contas batem a soma das NFs (não o total do pedido).
  const todasNfs = [...new Set(ps.flatMap((p) => nfsDoPedido(p)))];
  const fNotas = todasNfs.length ? await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", numero: { in: todasNfs.flatMap((n) => [n, n.padStart(6, "0"), n.padStart(9, "0")]) } },
    select: { numero: true, documento: true, valor: true, motivo: true } }).catch(() => []) : [];
  const out = {};
  for (const p of ps) {
    const n = String(p.numero), rz = raiz(p.cnpj), nfs = nfsDoPedido(p), v = p.contasVinculadas || {};
    const lista = new Map();
    const add = (t, origem, base) => { const k = `${base}#${t.id}`; if (!lista.has(k)) lista.set(k, { id: t.id, base, titulo: t.titulo || t.descricao, valor: r2(t.valor), status: t.status, origem }); };
    for (const t of fin) {
      const ck = String(t.chaveImport || "");
      if (ck.startsWith(`PED|${n}|`) || ck.startsWith(`PV:${n}:`)) { add(t, "PEDIDO", "FIN"); continue; }
      if (rz && nfs.length && raiz(t.documento) === rz && nfs.some((nf) => reNf(nf).test(String(t.numeroDoc || "")) || new RegExp(`NF[-E\\s]*0*${nf}([^0-9]|$)`, "i").test(String(t.titulo || "")))) add(t, "NF", "FIN");
    }
    for (const t of extraFin) if ((v.fin || []).map(Number).includes(t.id)) add(t, "VINCULADA", "FIN");
    for (const t of portal) if (String(t.chave || "").startsWith(`PED|${n}|`) || String(t.numeroDoc || "") === n) add(t, "PEDIDO", "PORTAL");
    for (const t of extraPortal) if ((v.portal || []).map(Number).includes(t.id)) add(t, "VINCULADA", "PORTAL");
    const l = [...lista.values()];
    const soma = r2(l.reduce((a, x) => a + x.valor, 0));
    const fech = !!p.pagamento?.fechamento && p.status === "FATURADO";
    const notas = fNotas.filter((f) => nfs.includes(semZ(f.numero)) && (!rz || !f.documento || raiz(f.documento) === rz) && !String(f.motivo || "").includes("CANCELADA"));
    const somaNfs = r2(notas.reduce((a, f) => a + Number(f.valor || 0), 0));
    const alvo = p.status === "FATURADO" && somaNfs > 0 ? somaNfs : r2(p.total);
    const conferido = v.conferido || null;   // v1337 — quitado/conferido pelo financeiro (recebido por fora das contas do ERP)
    out[n] = { titulos: l, soma, total: r2(p.total), cobre: fech || p.interno || !!conferido || soma + 0.05 >= alvo * 0.98, alvo, fechamento: fech, conferido };
  }
  return out;
}
export async function contasDoPedido(numero) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) } });
  if (!p) return null;
  return (await contasDosPedidos([p]))[String(numero)] || null;
}

// contas do cliente para vincular ao pedido (mesmo CNPJ raiz, últimos 12 meses)
export async function contasParaVincular(numero) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) }, select: { numero: true, cnpj: true, cliente: true, total: true, contasVinculadas: true } });
  if (!p) return { error: "Pedido não encontrado." };
  const rz = raiz(p.cnpj);
  if (!rz) return { error: "Pedido sem CNPJ do cliente." };
  const desde = new Date(Date.now() - 365 * 864e5);
  const ts = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: { not: "CANCELADO" }, documento: { startsWith: rz }, OR: [{ vencimento: { gte: desde } }, { status: "ABERTO" }] },
    orderBy: { vencimento: "desc" }, take: 300, select: { id: true, titulo: true, numeroDoc: true, valor: true, vencimento: true, status: true } });
  const atual = await contasDoPedido(p.numero);
  return { pedido: p.numero, cliente: p.cliente, total: r2(p.total), atual, vinculadas: p.contasVinculadas || { fin: [], portal: [] },
    contas: ts.map((t) => ({ id: t.id, titulo: t.titulo, numeroDoc: t.numeroDoc, valor: r2(t.valor), vencimento: t.vencimento ? t.vencimento.toISOString().slice(0, 10) : null, status: t.status })) };
}
export async function vincularContas(numero, ids, quem) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) }, select: { id: true, obs: true, contasVinculadas: true } });
  if (!p) return { error: "Pedido não encontrado." };
  const lista = [...new Set((ids || []).map(Number).filter(Boolean))];
  const ok = lista.length ? (await prisma.finTitulo.findMany({ where: { id: { in: lista }, tipo: "RECEBER" }, select: { id: true } })).map((x) => x.id) : [];
  const v = { ...(p.contasVinculadas || {}), fin: ok };
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { contasVinculadas: v,
    obs: [p.obs, `CONTAS A RECEBER VINCULADAS (${ok.length}) POR ${quem || "—"} EM ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`].filter(Boolean).join(" · ").slice(0, 1000) } });
  return { ok: true, vinculadas: ok.length, contas: await contasDoPedido(numero) };
}

// v1337 — pedido quitado/conferido pelo financeiro: sai da crítica "Sem contas" sem vincular contas
export async function marcarConferido(numero, quem, obs) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) }, select: { id: true, obs: true, contasVinculadas: true } });
  if (!p) return { error: "Pedido não encontrado." };
  const em = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { contasVinculadas: { ...(p.contasVinculadas || {}), conferido: { por: quem || null, em: new Date().toISOString(), obs: obs || null } },
    obs: [p.obs, `PAGO E CONFERIDO PELO FINANCEIRO (${quem || "—"}, ${em})${obs ? `: ${String(obs).toUpperCase()}` : ""}`].filter(Boolean).join(" · ").slice(0, 1000) } });
  return { ok: true };
}
