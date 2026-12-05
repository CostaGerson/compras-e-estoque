// v1440 — regularização (uma vez): pedido 26100046 · HIPERATIVA PROMO (Corrida Bombeiro). A pedido do cliente, parte foi faturada
//   nas NFs 2100 (Fundação Salvar do Corpo de Bombeiros) e 2104 (Diretório Acadêmico Dois de Julho), CNPJs diferentes; o resto saiu
//   sem nota. As duas NFs passam a ser do pedido (no KM elas estão nos pedidos 26110004 e 26110005: viram nº do pedido no KM, para a
//   conferência pelo KM não tirá-las de novo) e o pedido fica faturado sem nota em NOVEMBRO pelo que falta.
import { prisma } from "@/lib/prisma";
import { lerNfItens } from "@/lib/pedidos";

const K = "FIX|V1440|HIPERATIVA_26100046";
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export async function regularizarHiperativa() {
  if (globalThis.__v1440) return; globalThis.__v1440 = true;
  if (await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null)) return;
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: "26100046" } });
  const nfs = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", numero: { in: ["2100", "2104"] } } });
  if (!p || nfs.length !== 2) { console.error("[v1440] pedido ou NFs não encontrados"); return; }
  const lista = (Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).filter((x) => !["2100", "2104"].includes(String(x?.numero)));
  for (const n of nfs.sort((a, b) => Number(a.numero) - Number(b.numero))) {
    const pecas = n.xml ? Math.round(lerNfItens(n.xml).itens.reduce((a, i) => a + (Number(i.qtd) || 0), 0)) : 0;
    lista.push({ chave: n.chave || n.chaveRegistro, numero: n.numero, emissao: n.emissao, valor: r2(n.valor), modo: "MANUAL", pecas, itens: {}, obs: "V1440 — FATURADA A PEDIDO DO CLIENTE PARA OUTRO CNPJ" });
  }
  const kms = [...new Set([...String(p.kmNumeros || "").split(/[,\s]+/), "26110004", "26110005"].filter(Boolean))].join(", ");
  const valorNf = r2(lista.reduce((a, x) => a + (Number(x.valor) || 0), 0));
  const nota = `V1440 (05/12/2026): NFs 2100 E 2104 LIGADAS A ESTE PEDIDO (FATURADAS A PEDIDO DO CLIENTE PARA OUTROS CNPJS) · R$ ${valorNf.toFixed(2).replace(".", ",")} EM NF · O RESTANTE FATURADO SEM NOTA EM NOV/2026`;
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: {
    nfsFaturadas: lista, nfNumero: lista.map((x) => x.numero).join(", ").slice(0, 190), kmNumeros: kms,
    status: "FATURADO", faturadoEm: new Date("2026-11-19T00:00:00Z"), vlEntregar: 0, qtEntregar: 0,
    semNota: true, semNotaEm: new Date("2026-11-30T15:00:00Z"), semNotaPor: p.semNotaPor || "IGOR COSTA",
    obs: [p.obs, nota].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: "SISTEMA (V1440)" } });
  await prisma.fiscalNota.updateMany({ where: { id: { in: nfs.map((n) => n.id) } }, data: { pedidoNumero: "26100046" } });
  await prisma.finConfig.create({ data: { chave: K, valor: `${new Date().toISOString()} · NF ${valorNf}` } }).catch(() => null);
  console.log(`[v1440] pedido 26100046: NFs 2100 e 2104 ligadas; sem nota em nov/2026`);
}
