// v1658 — ANAC (OC NE 2026NE000458): a NF 2156 ficou no 26100017 (pedido criado à mão, duplicado do 26100016 do KM).
//   Decisão do Igor (15/12/2026): a NF passa para o 26100016 (faturado) e o 26100017 vai para a lixeira como duplicado. Uma vez.
import { prisma } from "@/lib/prisma";

const K = "FIX|V1658|ANAC_26100016";
const CERTO = "26100016", DUP = "26100017", NF = "2156";
const QUEM = "IGOR COSTA";

export async function anacDuplicado() {
  if (globalThis.__v1658) return; globalThis.__v1658 = true;
  if (await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null)) return;
  const log = [];
  const certo = await prisma.pedidoVenda.findUnique({ where: { numero: CERTO } });
  const dup = await prisma.pedidoVenda.findUnique({ where: { numero: DUP } });
  const fn = await prisma.fiscalNota.findFirst({ where: { tipo: "SAIDA", numero: NF, documento: { startsWith: "07947821" } } });
  if (!certo || !fn) { console.error("[v1658] pedido ou NF não encontrados"); return; }
  if (certo.status === "FATURADO") { log.push("26100016 já faturado"); }
  else {
    // 1) tira a NF do duplicado
    if (dup) {
      const lista = (Array.isArray(dup.nfsFaturadas) ? dup.nfsFaturadas : []).filter((x) => String(x?.numero || "").replace(/^0+/, "") !== NF);
      await prisma.pedidoVenda.update({ where: { id: dup.id }, data: { status: "ANDAMENTO", nfsFaturadas: lista, nfNumero: null, faturadoEm: null, faturamentoPendente: null,
        obs: `DUPLICADO DO ${CERTO} (MESMA OC NE 2026NE000458) · NF ${NF} PASSADA PARA O ${CERTO}`, atualizadoPorNome: `${QUEM} (V1658)` } });
      log.push(`NF ${NF} retirada do ${DUP}`);
    }
    await prisma.nfeEmissao.updateMany({ where: { numero: Number(NF), pedidoNumero: DUP }, data: { pedidoNumero: CERTO } }).catch(async () => {
      await prisma.nfeEmissao.updateMany({ where: { numero: NF, pedidoNumero: DUP }, data: { pedidoNumero: CERTO } }).catch((e) => log.push(`nfeEmissao: ${e.message}`)); });
    // contas do pedido duplicado (se nasceram com a chave dele) passam para o certo
    const tits = await prisma.finTitulo.findMany({ where: { chaveImport: { startsWith: `PED|${DUP}|` } }, select: { id: true, chaveImport: true } }).catch(() => []);
    for (const t of tits) await prisma.finTitulo.update({ where: { id: t.id }, data: { chaveImport: t.chaveImport.replace(`PED|${DUP}|`, `PED|${CERTO}|`) } }).catch((e) => log.push(`título ${t.id}: ${e.message}`));
    if (tits.length) log.push(`${tits.length} conta(s) com a chave do ${DUP} passaram para o ${CERTO}`);
    // 2) fatura o certo com a NF 2156 (todas as peças dele)
    const { pecasDoPedido, faturarOuPendurar } = await import("@/lib/pedidos");
    const pecas = pecasDoPedido(certo) || 0;
    const em = fn.emissao ? new Date(fn.emissao).toISOString().slice(0, 10) : "2026-12-11";
    const nfs = [{ chave: fn.chave, numero: NF, emissao: em, valor: Number(fn.valor), pecas, modo: "MANUAL", itens: {}, casadoPor: QUEM, casadoEm: new Date().toISOString(), fiscalNotaId: fn.id }];
    await faturarOuPendurar(certo.id, certo.cnpj, { status: "FATURADO", nfNumero: NF, faturadoEm: new Date(`${em}T00:00:00Z`), nfsFaturadas: nfs, vlEntregar: 0, qtEntregar: 0,
      obs: [certo.obs, `FATURADO PELA(S) NF ${NF} — CASADA(S) POR ${QUEM} (NF estava no ${DUP}, duplicado)`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: QUEM }, "CASAMENTO MANUAL");
    await prisma.fiscalNota.update({ where: { id: fn.id }, data: { pedidoNumero: CERTO } }).catch(() => null);
    try { const { efetivarFaturamentos } = await import("@/lib/pedidos"); await efetivarFaturamentos(); } catch {}
    log.push(`${CERTO} faturado pela NF ${NF} (${pecas} pç)`);
  }
  // 3) duplicado para a lixeira
  if (await prisma.pedidoVenda.findUnique({ where: { numero: DUP } })) {
    const { excluirPedido } = await import("@/lib/pedidoLixeira");
    const r = await excluirPedido(DUP, { motivo: `DUPLICADO DO ${CERTO} (MESMA OC NE 2026NE000458, MESMO VALOR) — A NF ${NF} FICOU NO ${CERTO}`, quem: QUEM });
    log.push(r.error ? `lixeira: ${r.error}` : `${DUP} na lixeira`);
  }
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), log }) } });
  console.log("[v1658]", log.join(" · "));
}
