// v1750 — editar a FME: quantidade retirada, devolvida e pedido de cada material, e cada movimento (saída / retorno).
//   O estoque recebe só a diferença; os movimentos da FME acompanham, com o valor anterior na observação.
import { prisma } from "@/lib/prisma";

const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
export const numQtd = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  if (typeof v === "number") return isFinite(v) ? r3(v) : null;
  let s = String(v).trim().replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(s) ? r3(s) : null;
};
const br = (n) => r3(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const erro = (m) => Object.assign(new Error(m), { usuario: true });
const nomeIt = (it) => it.nomeItem || it.artigo?.nome || "material";
const marca = (obs, txt, quem) => `${obs || ""}${obs ? " · " : ""}${txt} POR ${quem} EM ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`.slice(-300);
const pedidoDaObs = (o) => (String(o || "").match(/PEDIDO (\S+)/) || [])[1] || null;

const carregar = (tx, id) => tx.fme.findUnique({ where: { id: Number(id) || 0 }, include: { itens: { include: { artigo: { select: { id: true, nome: true, unidade: true } } } }, movimentacoes: { where: { excluidoEm: null }, orderBy: { id: "asc" } } } });
// movimentos de um material (o mesmo artigo pode estar em dois pedidos da FME: separa pelo pedido da observação)
const movsDo = (f, it) => {
  const l = f.movimentacoes.filter((m) => m.artigoId === it.artigoId);
  return f.itens.filter((x) => x.artigoId === it.artigoId).length > 1 ? l.filter((m) => pedidoDaObs(m.observacao) === (it.pedidoNumero || null)) : l;
};
// o estoque muda pela diferença do consumido; não deixa ficar negativo
async function mexerEstoque(tx, it, consumidoDepois) {
  const dif = r3((Number(it.qtdRetirada) || 0) - (Number(it.qtdDevolvida) || 0) - consumidoDepois);   // > 0 volta ao estoque
  if (!dif) return;
  if (dif < 0) {
    const r = await tx.artigo.updateMany({ where: { id: it.artigoId, quantidade: { gte: -dif } }, data: { quantidade: { decrement: -dif } } });
    if (!r.count) throw erro(`Saldo insuficiente de ${nomeIt(it)}: a mudança tira mais ${br(-dif)} ${it.unidade || ""} do estoque.`);
  } else await tx.artigo.update({ where: { id: it.artigoId }, data: { quantidade: { increment: dif } } });
}
// movimento apagado na edição: sai da FME (não volta se a FME for restaurada da lixeira) e fica marcado como excluído
const apagarMov = (tx, f, m, quem) => tx.estoqueMovimentacao.update({ where: { id: m.id }, data: { excluidoEm: new Date(), excluidoPorNome: quem, fmeId: null, observacao: marca(m.observacao, `${f.numero}: MOVIMENTO EXCLUÍDO (${br(m.quantidade)})`, quem) } });
const mudarMov = (tx, m, qtd, quem) => (r3(m.quantidade) === r3(qtd) ? null : tx.estoqueMovimentacao.update({ where: { id: m.id }, data: { quantidade: r3(qtd), observacao: marca(m.observacao, `EDITADO: ERA ${br(m.quantidade)}`, quem) } }));

function conferir(it, ret, dev) {
  if (ret === null || !(ret > 0)) throw erro(`Informe a quantidade retirada de ${nomeIt(it)}.`);
  if (dev === null || dev < 0) throw erro(`Quantidade devolvida inválida em ${nomeIt(it)}.`);
  if (dev > ret + 1e-9) throw erro(`O devolvido (${br(dev)}) não pode passar do retirado (${br(ret)}) em ${nomeIt(it)}.`);
}
async function tirarItem(tx, f, it, quem) {
  if (f.itens.length === 1) throw erro("É o único material da FME: use Excluir FME.");
  await mexerEstoque(tx, it, 0);
  for (const m of movsDo(f, it)) await apagarMov(tx, f, m, quem);
  await tx.fmeItem.delete({ where: { id: it.id } });
}

// itens: [{ id, retirado, devolvido, pedido, remover }] — só os que mudam
export async function editarFme(id, itens, { quem, usuarioId, perfil }) {
  const arts = new Set();
  await prisma.$transaction(async (tx) => {
    let f = await carregar(tx, id);
    if (!f || f.excluidoEm) throw erro("FME não encontrada (ou na lixeira).");
    for (const x of Array.isArray(itens) ? itens : []) {
      f = await carregar(tx, id);
      const it = f.itens.find((i) => i.id === Number(x.id));
      if (!it) throw erro("Material não encontrado na FME.");
      arts.add(it.artigoId);
      if (x.remover) { await tirarItem(tx, f, it, quem); continue; }
      const ret = numQtd(x.retirado), dev = x.devolvido === "" || x.devolvido == null ? 0 : numQtd(x.devolvido);
      conferir(it, ret, dev);
      const ped = String(x.pedido ?? it.pedidoNumero ?? "").trim() || null, mudouPed = ped !== (it.pedidoNumero || null);
      if (mudouPed && ped && !(await tx.pedidoVenda.findFirst({ where: { numero: ped, status: { not: "CANCELADO" } }, select: { id: true } }))) throw erro(`Pedido ${ped} não encontrado.`);
      const movs = movsDo(f, it), saida = movs.find((m) => m.tipo === "SAIDA"), voltas = movs.filter((m) => m.tipo === "RETORNO");
      await mexerEstoque(tx, it, r3(ret - dev));
      if (saida) await mudarMov(tx, saida, ret, quem);
      let falta = r3(dev - (Number(it.qtdDevolvida) || 0));
      if (falta > 0) {
        const u = voltas[voltas.length - 1];
        if (u) await mudarMov(tx, u, r3(Number(u.quantidade) + falta), quem);
        else await tx.estoqueMovimentacao.create({ data: { artigoId: it.artigoId, tipo: "RETORNO", quantidade: falta, fmeId: f.id, usuarioId: usuarioId || null, perfil: perfil || null, criadoPorNome: quem, observacao: `DEVOLUÇÃO${it.pedidoNumero ? ` · PEDIDO ${it.pedidoNumero}` : ""}` } });
      } else for (const u of [...voltas].reverse()) {   // reduz das devoluções mais novas para as mais antigas
        if (falta >= 0) break;
        const q = r3(u.quantidade), tira = Math.min(q, -falta);
        if (tira >= q) await apagarMov(tx, f, u, quem); else await mudarMov(tx, u, r3(q - tira), quem);
        falta = r3(falta + tira);
      }
      if (mudouPed) for (const m of (await carregar(tx, id)).movimentacoes.filter((m) => movs.some((y) => y.id === m.id) || (m.artigoId === it.artigoId && !movs.length))) {
        const semPed = String(m.observacao || "").replace(/ · PEDIDO \S+/, "");
        await tx.estoqueMovimentacao.update({ where: { id: m.id }, data: { observacao: (ped ? semPed.replace(/^([^·]*?)( ·|$)/, `$1 · PEDIDO ${ped}$2`) : semPed).slice(0, 300) } });
      }
      await tx.fmeItem.update({ where: { id: it.id }, data: { qtdRetirada: ret, qtdDevolvida: dev, ...(mudouPed ? { pedidoNumero: ped, pedidoProducao: ped } : {}) } });
    }
  });
  return [...arts];
}

// um movimento do histórico: nova quantidade ou exclusão (qtd = null)
export async function editarMovimento(id, movId, qtd, { quem }) {
  let art = null;
  await prisma.$transaction(async (tx) => {
    const f = await carregar(tx, id);
    if (!f || f.excluidoEm) throw erro("FME não encontrada (ou na lixeira).");
    const m = f.movimentacoes.find((x) => x.id === Number(movId));
    if (!m || !["SAIDA", "RETORNO"].includes(m.tipo)) throw erro("Movimento não encontrado na FME.");
    const its = f.itens.filter((i) => movsDo(f, i).some((x) => x.id === m.id));
    if (its.length !== 1) throw erro("Este material aparece mais de uma vez na FME: edite pelo botão Editar FME.");
    const it = its[0]; art = it.artigoId;
    if (qtd === null && m.tipo === "SAIDA") return tirarItem(tx, f, it, quem);
    const nova = qtd === null ? 0 : numQtd(qtd);
    if (qtd !== null && !(nova > 0)) throw erro("Quantidade inválida.");
    const ret = m.tipo === "SAIDA" ? nova : r3(it.qtdRetirada);
    const dev = m.tipo === "RETORNO" ? r3((Number(it.qtdDevolvida) || 0) - Number(m.quantidade) + nova) : r3(it.qtdDevolvida);
    conferir(it, ret, dev);
    await mexerEstoque(tx, it, r3(ret - dev));
    if (qtd === null) await apagarMov(tx, f, m, quem); else await mudarMov(tx, m, nova, quem);
    await tx.fmeItem.update({ where: { id: it.id }, data: { qtdRetirada: ret, qtdDevolvida: dev } });
  });
  return [art];
}
