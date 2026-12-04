// v699 — link público de dados unitários: o vendedor (ou o portal do cliente) gera; cada pessoa preenche o tamanho e os dados da sua peça
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { limparDU, normTam } from "@/lib/dadosUnitarios";

export const novoToken = () => crypto.randomBytes(12).toString("base64url");
const LIM_TOTAL = 5000, LIM_ENVIO = 50;

const dataLimite = (v) => { if (!v) return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d : null; };
export const linkAberto = (l) => !!l && l.aberto && !(l.limite && new Date(l.limite).getTime() < Date.now());

export async function criarLink({ titulo, clienteNome, campos, tamanhos, limite, ppId, itemIdx }, { u, portalClienteId }) {
  // v707 — o link só existe para pedido já criado e ainda não enviado para a produção
  const pp = Number(ppId) ? await prisma.pp.findUnique({ where: { id: Number(ppId) }, select: { id: true, efetivadoEm: true, portalClienteId: true } }) : null;
  if (!pp) return { error: "Crie o pedido (salve o rascunho / envie o pedido) antes de gerar o link." };
  if (pp.efetivadoEm) return { error: "Este pedido já foi enviado para a produção: não recebe mais detalhes pelo link." };
  if (portalClienteId && pp.portalClienteId !== portalClienteId) return { error: "Pedido não encontrado." };
  const lim = dataLimite(limite);
  if (!lim) return { error: "Defina o dia e o horário limite para o preenchimento." };
  if (lim.getTime() < Date.now()) return { error: "O limite já passou: escolha um dia e horário futuros." };
  const du = limparDU({ campos, linhas: [] });
  if (!du) return { error: "Defina ao menos um dado (local) antes de gerar o link." };
  const tams = (Array.isArray(tamanhos) ? tamanhos : []).map(normTam).filter(Boolean).slice(0, 40);
  if (!tams.length) return { error: "Informe os tamanhos que podem ser escolhidos." };
  const l = await prisma.dadoUnitarioLink.create({ data: {
    token: novoToken(), titulo: String(titulo || "PEDIDO").toUpperCase().slice(0, 120), clienteNome: clienteNome ? String(clienteNome).toUpperCase().slice(0, 120) : null,
    campos: du.campos, tamanhos: tams, limite: lim, ppId: pp.id, itemIdx: Number.isInteger(Number(itemIdx)) ? Number(itemIdx) : null, portalClienteId: portalClienteId || null, criadoPorId: u?.id || null,
    criadoPorNome: [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase() || null } });
  return { ok: true, id: l.id, token: l.token };
}

// visão de quem gerou: respostas e previsão de peças
export async function verLink(id) {
  const l = await prisma.dadoUnitarioLink.findUnique({ where: { id: Number(id) }, include: { respostas: { orderBy: { id: "asc" } } } });
  if (!l) return null;
  const cont = {};
  for (const r of l.respostas) cont[r.tam] = (cont[r.tam] || 0) + 1;
  const ordem = Array.isArray(l.tamanhos) ? l.tamanhos : [];
  const porTam = [...ordem.filter((t) => cont[t]), ...Object.keys(cont).filter((t) => !ordem.includes(t))].map((t) => ({ tam: t, qtd: cont[t] }));
  return {
    id: l.id, token: l.token, titulo: l.titulo, clienteNome: l.clienteNome, campos: l.campos, tamanhos: l.tamanhos, aberto: linkAberto(l), fechado: !l.aberto, limite: l.limite,
    fechadoEm: l.fechadoEm, fechadoPorNome: l.fechadoPorNome, portalClienteId: l.portalClienteId,
    pessoas: new Set(l.respostas.map((r) => r.envio)).size, total: l.respostas.length, porTam,
    linhas: l.respostas.map((r) => ({ tam: r.tam, valores: r.valores || {}, responsavel: r.responsavel, em: r.createdAt })),
  };
}

// visão pública (sem as respostas dos outros)
export async function linkPublico(token) {
  const l = await prisma.dadoUnitarioLink.findUnique({ where: { token: String(token) }, select: { id: true, titulo: true, clienteNome: true, campos: true, tamanhos: true, aberto: true, limite: true } });
  if (!l) return null;
  const total = await prisma.dadoUnitarioResposta.count({ where: { linkId: l.id } });
  return { titulo: l.titulo, clienteNome: l.clienteNome, campos: l.campos, tamanhos: l.tamanhos, aberto: linkAberto(l), limite: l.limite, total };
}

export async function responder(token, { responsavel, pecas }) {
  const l = await prisma.dadoUnitarioLink.findUnique({ where: { token: String(token) } });
  if (!l) return { error: "Link não encontrado." };
  if (!linkAberto(l)) return { error: "O preenchimento deste link já foi encerrado. Fale com quem enviou o link." };
  const tams = new Set((l.tamanhos || []).map(normTam));
  const ids = new Set((l.campos || []).map((c) => c.id));
  const lista = (Array.isArray(pecas) ? pecas : []).slice(0, LIM_ENVIO);
  if (!lista.length) return { error: "Preencha ao menos uma peça." };
  for (const [i, p] of lista.entries()) if (!tams.has(normTam(p.tam))) return { error: `Peça ${i + 1}: escolha o tamanho.` };
  if ((await prisma.dadoUnitarioResposta.count({ where: { linkId: l.id } })) + lista.length > LIM_TOTAL) return { error: "Limite de peças deste link atingido." };
  const envio = novoToken();
  await prisma.dadoUnitarioResposta.createMany({ data: lista.map((p) => ({
    linkId: l.id, envio, responsavel: responsavel ? String(responsavel).slice(0, 80) : null, tam: normTam(p.tam),
    valores: Object.fromEntries(Object.entries(p.valores || {}).filter(([k]) => ids.has(k)).map(([k, v]) => [k, String(v ?? "").trim().slice(0, 120)])),
  })) });
  return { ok: true, n: lista.length };
}

// v702 — muda o dia/horário limite (vale também para reabrir um link que venceu)
export async function mudarLimite(id, limite) {
  const lim = dataLimite(limite);
  if (!lim) return { error: "Informe o dia e o horário limite." };
  if (lim.getTime() < Date.now()) return { error: "O limite já passou: escolha um dia e horário futuros." };
  await prisma.dadoUnitarioLink.update({ where: { id: Number(id) }, data: { limite: lim, aberto: true, fechadoEm: null, fechadoPorNome: null } });
  return { ok: true };
}

// v707 — pedidos com link de detalhes aberto ("recebendo detalhes": ainda não vão para a produção)
export async function ppsRecebendoDetalhes(ids) {
  const where = { ppId: ids ? { in: ids.map(Number) } : { not: null }, aberto: true, OR: [{ limite: null }, { limite: { gt: new Date() } }] };
  const l = await prisma.dadoUnitarioLink.findMany({ where, select: { id: true, ppId: true, limite: true } }).catch(() => []);
  // v1419 — só conta link ligado a um item atual do pedido: link órfão (gerado de novo, item apagado/clonado) não aparece na tela e não dá para fechar
  const ppIds = [...new Set(l.map((x) => x.ppId))];
  const its = ppIds.length ? await prisma.ppItem.findMany({ where: { ppId: { in: ppIds } }, select: { dadosUnitarios: true } }).catch(() => null) : [];
  const usados = its ? new Set(its.map((i) => Number(i.dadosUnitarios?.linkId)).filter(Boolean)) : null;
  const m = {};
  for (const x of l) {
    if (usados && !usados.has(x.id)) continue;
    if (!m[x.ppId] || (x.limite && new Date(x.limite) > new Date(m[x.ppId]))) m[x.ppId] = x.limite || true;
  }
  return m;   // { ppId: limite mais distante }
}
