// v1272 — linha do tempo do pedido: lançamento → compras → produção → faturamento → transporte → recebimento
//   Compras: do vínculo do item (FPP) até a matéria-prima recebida (baixa da última OC ligada ao pedido) — detalhe: cotação, OC, NF → estoque
//   Produção: da MP recebida até o último item concluído no PCP — detalhe item a item (etapas)
//   Faturamento: do PCP pronto até a última NF emitida · Transporte: da NF até a entrega confirmada (rota concluída, retirada ou coleta)
//   Ciclo: do lançamento até a última parcela recebida (aberto = até hoje)
import { prisma } from "@/lib/prisma";

const d10 = (x) => (x ? new Date(x).toISOString().slice(0, 10) : null);
const dias = (a, b) => (a && b ? Math.max(0, Math.round((new Date(d10(b)) - new Date(d10(a))) / 86400e3)) : null);
const maxD = (l) => l.filter(Boolean).map(d10).sort().pop() || null;
const minD = (l) => l.filter(Boolean).map(d10).sort()[0] || null;
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

async function comprasDoPedido(numero, vinc) {
  const picIds = [...new Set(vinc.map((v) => v.picId).filter(Boolean))];
  const linhas = [];
  let ocs = [];
  if (picIds.length) {
    const pis = await prisma.picItem.findMany({ where: { picId: { in: picIds } }, select: { id: true, picId: true, info: true, pic: { select: { numero: true, createdAt: true } } } });
    const meus = pis.filter((x) => { const ps = Array.isArray(x.info?.pedidos) ? x.info.pedidos : []; return !ps.length || ps.some((y) => String(y?.pedido || "") === String(numero)); });
    const ois = meus.length ? await prisma.ocItem.findMany({ where: { picItemId: { in: meus.map((x) => x.id) } }, select: { picItemId: true, oc: { select: { id: true, numero: true, status: true, createdAt: true, nfNumero: true, nfEmissao: true, nfEm: true, baixaEm: true, previsaoEntrega: true, picId: true, fornecedor: { select: { nome: true } } } } } }) : [];
    const porOc = new Map();
    for (const oi of ois) if (oi.oc && oi.oc.status !== "CANCELADA") porOc.set(oi.oc.id, { ...oi.oc, pic: meus.find((m) => m.id === oi.picItemId)?.pic });
    ocs = [...porOc.values()];
    for (const oc of ocs) {
      linhas.push({ oc: oc.numero, fornecedor: oc.fornecedor?.nome || null, status: oc.status,
        cotacao: { de: d10(oc.pic?.createdAt), ate: d10(oc.createdAt), dias: dias(oc.pic?.createdAt, oc.createdAt), pic: oc.pic?.numero || null },
        emOc: { de: d10(oc.createdAt), ate: d10(oc.nfEmissao || oc.nfEm), dias: dias(oc.createdAt, oc.nfEmissao || oc.nfEm) },
        nfEstoque: { nf: oc.nfNumero || null, de: d10(oc.nfEmissao || oc.nfEm), ate: d10(oc.baixaEm), dias: dias(oc.nfEmissao || oc.nfEm, oc.baixaEm) },
        previsao: d10(oc.previsaoEntrega) });
    }
  }
  const estoque = vinc.filter((v) => v.status === "ESTOQUE");
  if (estoque.length) linhas.push({ estoque: true, itens: estoque.length, ate: maxD(estoque.map((v) => v.autorizadoEm)) });
  const inicio = minD(vinc.map((v) => v.createdAt));
  const pendente = ocs.some((o) => !o.baixaEm) || vinc.some((v) => !["ESTOQUE", "OC", "NF", "ENTREGUE"].includes(v.status)) || estoque.some((v) => !v.autorizadoEm);
  const fim = pendente ? null : maxD([...ocs.map((o) => o.baixaEm), ...vinc.map((v) => v.autorizadoEm)]);
  return { inicio, fim, linhas, previsto: pendente ? maxD(ocs.map((o) => o.previsaoEntrega)) : null };
}

function producaoDoPcp(pcp) {
  if (!pcp) return null;
  const itens = (pcp.itens || []).filter((i) => !i.complemento);
  const porItem = itens.map((i) => {
    const es = (pcp.etapas || []).filter((e) => e.itemCode === i.itemCode);
    const fechada = (e) => e.concluida || !!e.saida;
    const ini = minD(es.map((e) => e.entrada || e.inicio));
    const tudo = es.length && es.every(fechada);
    const fim = tudo ? maxD(es.map((e) => e.saida || e.planejadoFim)) : null;
    return { item: i.produto || i.itemCode, codigo: i.itemCode, pecas: i.pecas || null, inicio: ini, fim, dias: dias(ini, fim || hoje()), emCurso: !tudo,
      previsto: tudo ? null : maxD(es.map((e) => e.planejadoFim)),
      etapas: es.sort((a, b) => String(a.entrada || a.inicio || "").localeCompare(String(b.entrada || b.inicio || ""))).map((e) => ({ etapa: e.etapa, prestador: e.prestador || null,
        de: d10(e.entrada || e.inicio), ate: fechada(e) ? d10(e.saida || e.planejadoFim) : null, previsto: fechada(e) ? null : d10(e.planejadoFim) })) };
  });
  const todos = porItem.length && porItem.every((x) => !x.emCurso);
  return { inicio: minD(porItem.map((x) => x.inicio)), fim: todos ? maxD(porItem.map((x) => x.fim)) : null, previsto: todos ? null : maxD(porItem.map((x) => x.previsto)), itens: porItem };
}

export async function linhaDoTempo(p, { vinc, pcp, fin, entrega }) {
  const marcos = [];
  const lanc = p.createdAt || p.emissao;
  marcos.push({ tipo: "LANCAMENTO", titulo: "Lançamento do pedido", inicio: lanc, quem: p.criadoPorNome || null, obs: p.fonte ? `origem: ${p.fonte}` : null });
  // compras
  let comp = null;
  if (vinc.length) {
    comp = await comprasDoPedido(p.numero, vinc).catch((e) => ({ erro: e.message, inicio: minD(vinc.map((v) => v.createdAt)), fim: null, linhas: [] }));
    marcos.push({ tipo: "COMPRAS", titulo: "Compras", inicio: comp.inicio, fim: comp.fim, previsto: comp.previsto, emCurso: !comp.fim, dias: dias(comp.inicio, comp.fim || hoje()),
      obs: comp.fim ? "até a última matéria-prima recebida" : "aguardando matéria-prima", detalhe: { tipo: "COMPRAS", linhas: comp.linhas } });
  }
  // produção (PCP)
  const prod = producaoDoPcp(pcp);
  if (prod && (prod.inicio || prod.itens.length)) {
    const ini = comp?.fim || prod.inicio;
    marcos.push({ tipo: "PRODUCAO", titulo: "Produção", inicio: ini, fim: prod.fim, previsto: prod.previsto, emCurso: !prod.fim, dias: dias(ini, prod.fim || hoje()),
      obs: comp?.fim ? "da matéria-prima recebida ao último item concluído no PCP" : "do início no PCP ao último item concluído", detalhe: { tipo: "PRODUCAO", itens: prod.itens } });
  }
  // faturamento
  const nfs = (fin?.nfs || []).filter((n) => n.emissao);
  const ultNf = maxD(nfs.map((n) => n.emissao));
  const prontoPcp = prod?.fim || null;
  // v1274 — NF emitida antes do fim da produção (faturamento antecipado): o marco fica na data da NF
  const antecipado = !!(ultNf && prontoPcp && ultNf < prontoPcp);
  if (prontoPcp || ultNf) {
    const fatTudo = p.status === "FATURADO";
    const ini = antecipado ? ultNf : prontoPcp || ultNf;
    marcos.push({ tipo: "FATURAMENTO", titulo: "Faturamento", inicio: ini, fim: fatTudo ? ultNf : null, emCurso: !fatTudo, dias: dias(ini, (fatTudo ? ultNf : null) || hoje()),
      obs: [nfs.length ? `NF ${nfs.map((n) => n.numero).join(", ")}` : "aguardando a emissão da NF", antecipado ? "faturamento antecipado (NF antes do fim da produção)" : null].filter(Boolean).join(" · ") });
  }
  // transporte: da NF (ou do fim da produção, se a NF foi antecipada) até a entrega
  if (ultNf) {
    const ent = entrega?.entregueEm ? d10(entrega.entregueEm) : null;
    const iniT = antecipado ? prontoPcp : ultNf;
    marcos.push({ tipo: "TRANSPORTE", titulo: "Transporte", inicio: iniT, fim: ent, emCurso: !ent, dias: dias(iniT, ent || hoje()),
      obs: entrega?.texto || (ent ? "entrega confirmada" : "aguardando a entrega") });
  }
  // contas a receber (vencimentos e recebimentos)
  const contas = (fin?.nfs || []).flatMap((n) => (n.contas || []).map((c) => ({ ...c, nf: n.numero })));
  const vencimentos = contas.sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))).map((c) => ({ titulo: c.titulo, nf: c.nf, valor: c.valor, vencimento: c.vencimento, status: c.status, pagoEm: c.dataPagamento || null, antecipado: !!c.antecipado }));
  for (const v of vencimentos) marcos.push({ tipo: "RECEBER", titulo: `Conta a receber · ${v.titulo || `NF ${v.nf}`}`, inicio: v.vencimento, valor: v.valor, status: v.status, pagoEm: v.pagoEm,
    obs: v.status === "PAGO" ? `recebida em ${v.pagoEm ? v.pagoEm.split("-").reverse().join("/") : "—"}` : v.status === "CANCELADO" ? "cancelada" : v.vencimento < hoje() ? "vencida" : "em aberto" });
  // ciclo completo
  const validas = vencimentos.filter((v) => v.status !== "CANCELADO");
  const recebidoTudo = validas.length && validas.every((v) => v.status === "PAGO") && p.status === "FATURADO";
  const fimCiclo = recebidoTudo ? maxD(validas.map((v) => v.pagoEm || v.vencimento)) : null;
  const ciclo = { inicio: d10(lanc), fim: fimCiclo, dias: dias(lanc, fimCiclo || hoje()), aberto: !fimCiclo };
  return { marcos, ciclo };
}
