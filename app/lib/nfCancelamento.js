// v1264 — NF-e / NFS-e cancelada (produção): o que o ERP desfaz, igual para as duas
//   1) contas a receber da nota → CANCELADO (vão para a lixeira; conta já baixada não é mexida e vira aviso)
//   2) nota no movimento fiscal → só registrada, motivo "NF CANCELADA" (o SPED a escritura como cancelada; XML/PDF ficam)
//   3) pedido → a NF sai do faturamento, volta para "a faturar" e o PCP mostra a exclamação "NF … EMITIDA E CANCELADA"
import { prisma } from "@/lib/prisma";

const semZ = (x) => String(x || "").trim().replace(/^0+(?=\d)/, "");

export async function cancelarContasDaNota(fn, quem, justificativa) {
  const feito = [], avisos = [];
  if (!fn) return { feito, avisos };
  const parc = Array.isArray(fn.parcelas) ? fn.parcelas : [];
  const ids = [...new Set(parc.map((p) => Number(p.tituloId)).filter(Boolean))];
  const ts = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } } }) : [];
  const { paraLixeira } = await import("@/lib/finLixeira");
  let n = 0;
  for (const t of ts) {
    if (t.status === "CANCELADO") continue;
    if (t.status === "PAGO") { avisos.push(t.antecipadoForma || t.cobranca === "DESCONTADO"
      ? `Conta "${t.titulo}" (R$ ${Number(t.valor).toFixed(2)}) foi antecipada/descontada no banco: peça a baixa/recompra do título ao banco e cancele a conta depois.`
      : `Conta "${t.titulo}" (R$ ${Number(t.valor).toFixed(2)}) já está baixada: estorne a baixa e cancele à mão.`); continue; }
    if (t.nossoNumero) { try { await (await import("@/lib/boletos")).instrucoesPorEdicao(t, { ...t, status: "CANCELADO" }, quem); } catch {} }   // v1275 — boleto: baixa na próxima remessa
    await paraLixeira(t, quem, "CANCELADA").catch(() => null);
    await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem || null,
      ...(t.chaveImport ? { chaveImport: `${t.chaveImport}|CANCELADA|${t.id}`.slice(0, 190) } : {}),
      observacao: [t.observacao, `NF ${fn.numero} CANCELADA`].filter(Boolean).join(" · ").slice(0, 1000) } }).catch(async () =>
      prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem || null } }));
    n++;
  }
  if (n) feito.push(`${n} conta(s) a receber cancelada(s)`);
  await prisma.fiscalNota.update({ where: { id: fn.id }, data: { acao: "REGISTRADA", motivo: `NF CANCELADA${justificativa ? ` · ${String(justificativa).trim()}` : ""}`.slice(0, 500),   // v1289 — motivo aparece na coluna Obs. do movimento fiscal
    parcelas: parc.map((p) => ({ ...p, situacao: "CANCELADA" })) } });
  if (fn.tipo === "SAIDA") await prisma.finNfSaida.deleteMany({ where: { chave: String(fn.chave || fn.chaveRegistro || "").slice(0, 60), docId: null } }).catch(() => null);
  feito.push("nota marcada como cancelada no movimento fiscal");
  return { feito, avisos };
}

// rotulo: como a NF aparece no pedido ("16" para NF-e, "NFS-e 6" para NFS-e)
export async function voltarPedidoAFaturar(pedidoNumero, rotulo, quem) {
  const feito = [], avisos = [];
  if (!pedidoNumero) return { feito, avisos };
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(pedidoNumero) }, select: { id: true, numero: true, nfsFaturadas: true } });
  if (!p) { avisos.push(`Pedido ${pedidoNumero} não encontrado.`); return { feito, avisos }; }
  const casada = (Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).some((x) => semZ(x.numero) === semZ(rotulo));
  if (casada) {
    const { descasarNf } = await import("@/lib/faturamentoCasamento");
    const d = await descasarNf({ pedidoNumero: p.numero, numero: rotulo, quem }).catch((e) => ({ error: e.message }));
    if (d?.error) avisos.push(`Pedido ${p.numero}: ${d.error}`);
  }
  const atual = await prisma.pedidoVenda.findUnique({ where: { id: p.id }, select: { obs: true, status: true } });
  const marca = `${/^NFS-e/i.test(rotulo) ? "" : "NF "}${rotulo} EMITIDA E CANCELADA`.toUpperCase();
  const obs = String(atual?.obs || "").split(" · ").filter((x) => x && !new RegExp(`^NF ${semZ(rotulo)} DESCASADA`, "i").test(x) && x.toUpperCase() !== marca);
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { obs: [...obs, marca].join(" · ").slice(0, 1000),
    ...(atual?.status === "FATURADO" ? { status: "ANDAMENTO", faturadoEm: null } : {}), atualizadoPorNome: quem || "SISTEMA" } });
  feito.push(`pedido ${p.numero} voltou para a faturar`);
  return { feito, avisos };
}

export const juntar = (...rs) => ({ feito: rs.flatMap((r) => r?.feito || []), avisos: rs.flatMap((r) => r?.avisos || []) });

// ---------------- v1548 — movimento financeiro especial e conferência das NFs canceladas fora do ERP ----------------
// conta da nota antecipada/descontada (ou já recebida): cancelar a nota mexe com o banco → só o Igor
export async function movimentoEspecial(fn) {
  if (!fn) return [];
  const ids = [...new Set((Array.isArray(fn.parcelas) ? fn.parcelas : []).map((p) => Number(p.tituloId)).filter(Boolean))];
  const ts = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids }, status: { not: "CANCELADO" } }, select: { id: true, titulo: true, valor: true, status: true, antecipadoForma: true, cobranca: true } }) : [];
  return ts.filter((t) => t.antecipadoForma || t.cobranca === "DESCONTADO" || t.status === "PAGO")
    .map((t) => ({ id: t.id, titulo: t.titulo, valor: Number(t.valor), motivo: t.antecipadoForma || t.cobranca === "DESCONTADO" ? "antecipado/descontado" : "já recebido" }));
}
export const ehIgor = (u) => !!u && (Number(u.id) === 1 || (!!(u.isMaster || u.diretoria) && /^IGOR\b/i.test(String(u.nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim())));   // v1552 — id 1 = Igor
export const AVISO_ESPECIAL = "Essa nota possui movimento financeiro especial, verificar com Igor.";
// antes de cancelar NF-e / NFS-e emitida pelo ERP
export async function bloqueioCancelamento({ chave, u }) {
  if (ehIgor(u)) return null;
  const fn = chave ? await prisma.fiscalNota.findFirst({ where: { OR: [{ chave }, { chaveRegistro: { contains: chave } }] } }) : null;
  const esp = await movimentoEspecial(fn);
  return esp.length ? `${AVISO_ESPECIAL} (${esp.map((t) => `${t.titulo} · ${t.motivo}`).join("; ")})` : null;
}

// NF de saída cancelada na SEFAZ sem passar pelo ERP (ex.: cancelada no KM): o ERP desfaz igual ao cancelamento daqui.
//   Com movimento especial (antecipada/descontada/recebida) só marca a nota e avisa o Igor por tarefa.
let _confEm = 0;
export async function conferirCanceladasSefaz({ forcar = false, limite = 40, dias = 120, ids = null } = {}) {
  if (!forcar && Date.now() - _confEm < 6 * 3600e3) return null;
  _confEm = Date.now();
  const desde = new Date(Date.now() - dias * 864e5);
  const l = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", modelo: "NF-e", empresa: "MERIDIAN", chave: { not: null }, ...(ids ? { id: { in: ids.map(Number) } } : { emissao: { gte: desde } }), OR: [{ motivo: null }, { NOT: { motivo: { contains: "CANCELADA" } } }] },   // v1745 — sem motivo (NULL) o NOT sozinho deixava a nota de fora: a conferência não via nenhuma nota vigente
    orderBy: { emissao: "desc" }, select: { id: true, chave: true } });
  const { consultarChave } = await import("@/lib/nfeSefaz");
  const out = { conferidas: 0, canceladas: [] };
  for (const x of l) {
    if (out.conferidas >= limite) break;
    const k = `sefazSit:${x.chave}`;
    const ja = await prisma.finConfig.findUnique({ where: { chave: k } });
    if (!ids && ja && Date.now() - new Date(ja.valor).getTime() < 7 * 864e5) continue;   // cada nota no máximo uma vez por semana
    const r = await consultarChave(x.chave).catch(() => null);
    out.conferidas++;
    if (!r?.ok || !r.cStat) continue;
    await prisma.finConfig.upsert({ where: { chave: k }, create: { chave: k, valor: new Date().toISOString() }, update: { valor: new Date().toISOString() } });
    if (!r.cancelada) continue;
    const fn = await prisma.fiscalNota.findUnique({ where: { id: x.id } });
    const ev = (r.eventos || []).find((e) => e.tpEvento === "110111");
    const quando = ev?.dh ? String(ev.dh).slice(0, 10).split("-").reverse().join("/") : "";
    const esp = await movimentoEspecial(fn);
    if (esp.length) {
      await prisma.fiscalNota.update({ where: { id: fn.id }, data: { motivo: `NF CANCELADA NA SEFAZ${quando ? ` EM ${quando}` : ""} · MOVIMENTO FINANCEIRO ESPECIAL: VERIFICAR COM IGOR`.slice(0, 500) } });
      try {
        const us = await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true, isMaster: true, setor: true, diretoria: true } });
        const igor = us.find(ehIgor);
        if (igor && !(await prisma.finConfig.findUnique({ where: { chave: `tarefa-nfcanc:${fn.id}` } }))) {
          const { criar } = await import("@/lib/tarefas"); const { setorTarefaDe } = await import("@/lib/acesso");
          const t = await criar({ titulo: `NF ${fn.numero} CANCELADA NA SEFAZ COM MOVIMENTO FINANCEIRO · ${fn.parceiro || ""}`.slice(0, 200),
            descricao: [`A NF ${fn.numero} (${fn.parceiro || "—"}, R$ ${Number(fn.valor || 0).toFixed(2).replace(".", ",")}) foi cancelada na SEFAZ${quando ? ` em ${quando}` : ""} fora do ERP.`,
              "Contas com movimento especial (não foram mexidas):", ...esp.map((t) => `• ${t.titulo} · R$ ${t.valor.toFixed(2).replace(".", ",")} · ${t.motivo}`),
              "", "Antecipada/descontada: peça a baixa/recompra ao banco e depois cancele as contas. Recebida: confira o que fazer com o valor."].join("\n"),
            setor: setorTarefaDe(igor), responsavelId: igor.id, prazo: new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), tipo: "URGENTE" }, igor);
          if (!t.error) await prisma.finConfig.create({ data: { chave: `tarefa-nfcanc:${fn.id}`, valor: String(t.tarefa.id) } }).catch(() => null);
        }
      } catch (e) { console.log("nfcanc/tarefa:", e.message); }
      // a nota sai do pedido (itens e quantidades liberados para novo faturamento); as contas ficam para o Igor resolver com o banco
      const rp = await voltarPedidoAFaturar(fn.pedidoNumero, String(fn.numero), "SISTEMA (SEFAZ)").catch((e) => ({ avisos: [e.message] }));
      out.canceladas.push({ numero: fn.numero, especial: true, ...rp });
      continue;
    }
    const r1 = await cancelarContasDaNota(fn, "SISTEMA (SEFAZ)", `CANCELADA NA SEFAZ${quando ? ` EM ${quando}` : ""}`).catch((e) => ({ avisos: [e.message] }));
    const r2 = await voltarPedidoAFaturar(fn.pedidoNumero, String(fn.numero), "SISTEMA (SEFAZ)").catch((e) => ({ avisos: [e.message] }));
    out.canceladas.push({ numero: fn.numero, ...juntar(r1, r2) });
  }
  return out;
}

// v1549 — auditoria: situação na SEFAZ × situação no ERP, nota a nota (NF-e/NFC-e de saída com chave). Só lê; devolve as divergências.
export async function auditoriaSefaz({ apos = 0, limite = 30, numeros = null } = {}) {
  const l = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", modelo: { in: ["NF-e", "NFC-e"] }, chave: { not: null }, ...(numeros ? { numero: { in: numeros } } : { id: { gt: Number(apos) || 0 } }) }, orderBy: { id: "asc" }, take: numeros ? 200 : limite,   // v1569 — numeros: confere só essas NFs
    select: { id: true, numero: true, empresa: true, chave: true, motivo: true, parceiro: true, valor: true, emissao: true, pedidoNumero: true } });
  const { consultarChave } = await import("@/lib/nfeSefaz");
  const div = [], erros = [], cartas = [], todas = [];
  for (const x of l) {
    const ch = String(x.chave).replace(/\D/g, "");
    if (ch.length !== 44) continue;
    const emp = ch.slice(6, 20) === "55116246000115" ? "NORT" : "MERIDIAN";
    const r = await consultarChave(ch, emp).catch((e) => ({ ok: false, erro: e.message }));
    if (!r?.ok || !r.cStat) { erros.push({ id: x.id, numero: x.numero, erro: r?.erro || r?.xMotivo || "sem resposta" }); continue; }
    if (r.cartas?.length) cartas.push({ id: x.id, numero: x.numero, empresa: emp, parceiro: x.parceiro, cartas: r.cartas });
    const sefaz = r.cancelada ? "CANCELADA" : r.cStat === "100" || r.cStat === "150" ? "VIGENTE" : `${r.cStat} ${r.xMotivo}`;
    const erp = /CANCELADA/i.test(String(x.motivo || "")) ? "CANCELADA" : "VIGENTE";
    todas.push(`${x.numero} ${emp} ${x.parceiro || ""}: ERP ${erp} · SEFAZ ${sefaz}`);
    if (sefaz !== erp) div.push({ id: x.id, numero: x.numero, empresa: emp, parceiro: x.parceiro, valor: Number(x.valor || 0), emissao: x.emissao, pedido: x.pedidoNumero, erp, sefaz });
  }
  return { ultimo: l.length ? l[l.length - 1].id : null, conferidas: l.length, fim: l.length < limite, divergencias: div, cartas, erros, ...(numeros ? { todas } : {}) };
}
