// v1556 — AAF (aguardando autorização de faturamento): pedido a faturar ou com faturamento parcial disponível → o vendedor delibera.
//   Uma deliberação por situação (TOTAL ou PARCIAL, renovada a cada NF que entra no pedido). Tarefa "DELIBERAR FATURAMENTO PEDIDO X"
//   para o vendedor no mesmo dia: autoriza (vai para "a faturar" e a Brenda recebe a FATURAR) ou nega com obs (fica em AAF; o vendedor
//   ou o master autorizam depois pelo chip AAF da Operação).
import { prisma } from "@/lib/prisma";

const K_INI = "AUTFAT|INICIO";
const hojeISO = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const dUTC = (s) => new Date(`${s}T00:00:00Z`);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const brl = (v) => `R$ ${r2(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();

// situação do pedido na lista da Operação → TOTAL | PARCIAL | null
export function situacaoFat(p) {
  if (!p || p.semFaturar || p.interno || p.faturado || ["FATURADO", "SEM_NOTA", "FECHAMENTO", "NF_SEM_CONTAS"].includes(p.faturar)) return null;
  if (p.faturar === "A_FATURAR") return "TOTAL";
  if (p.prontos || (p.faturar === "PARCIAL" && Number(p.pecasSemNf) > 0)) return "PARCIAL";
  return null;
}
const nNfs = (raw) => (Array.isArray(raw?.nfsFaturadas) ? raw.nfsFaturadas.length : 0) + (Array.isArray(raw?.kmNfs) ? raw.kmNfs.filter((n) => !n?.cancelada).length : 0);

async function vendedorUsuario(nome) {
  const { usuariosDoVendedor } = await import("@/lib/faturamentoFluxo");
  const { ids, achou } = await usuariosDoVendedor(nome);
  const id = achou ? ids[0] : null;
  if (id) return prisma.usuario.findUnique({ where: { id }, select: { id: true, nome: true, sobrenome: true } });
  return prisma.usuario.findFirst({ where: { ativo: true, isMaster: true }, orderBy: { id: "asc" }, select: { id: true, nome: true, sobrenome: true } });
}

async function criarTarefa(a, p, vend) {
  const sist = await prisma.usuario.findFirst({ where: { ativo: true, isMaster: true }, orderBy: { id: "asc" }, select: { id: true, nome: true, sobrenome: true } });
  const t = await prisma.tarefa.create({ data: {
    titulo: `DELIBERAR FATURAMENTO PEDIDO ${p.numero} · ${p.cliente || ""}`.slice(0, 200),
    descricao: [`Pedido ${p.numero} · ${p.cliente || "—"} · ${a.tipo === "TOTAL" ? "todo pronto para faturar" : "faturamento PARCIAL disponível"}`,
      `${a.pecas != null ? `${a.pecas} peça(s) · ` : ""}${brl(a.valor)}`,
      "Autorize o faturamento (a Brenda recebe a tarefa de faturar) ou negue explicando o motivo (o pedido fica em AAF até ser autorizado)."].join("\n"),
    setor: "COMERCIAL", responsavelId: vend.id, responsavelNome: nomeU(vend), criadoPorId: sist?.id || vend.id, criadoPorNome: "SISTEMA",
    prazo: dUTC(hojeISO()), tipo: "URGENTE", publica: false, natureza: "FUNCIONAL", lembreteMin: null, autFat: { id: a.id, numero: p.numero } } });
  await prisma.pedidoAutFat.update({ where: { id: a.id }, data: { tarefaId: t.id } });
  try { await prisma.mensagem.create({ data: { deId: sist?.id || vend.id, paraId: vend.id, texto: `DELIBERAR FATURAMENTO DO PEDIDO ${p.numero} (${p.cliente || ""}): autorize ou negue na tarefa #${t.id}.`, tarefaId: t.id } }); } catch {}   // v1628 — vínculo: abre a tarefa na caixa de entrada
  return t;
}

// roda com a lista da Operação: cria as deliberações e marca o pedido em AAF enquanto não for autorizado
export async function aplicarAutFat(lista, brutos) {
  const B = Object.fromEntries((brutos || []).map((x) => [String(x.numero), x]));
  const alvo = lista.map((p) => ({ p, tipo: situacaoFat(p) })).filter((x) => x.tipo);
  if (!alvo.length) return;
  let ini = (await prisma.finConfig.findUnique({ where: { chave: K_INI } }).catch(() => null))?.valor || null;
  const primeira = !ini;
  if (primeira) { ini = new Date().toISOString(); await prisma.finConfig.create({ data: { chave: K_INI, valor: ini } }).catch(() => null); }
  const ja = await prisma.pedidoAutFat.findMany({ where: { pedidoNumero: { in: alvo.map((x) => String(x.p.numero)) } } });
  const por = Object.fromEntries(ja.map((a) => [`${a.pedidoNumero}|${a.chave}`, a]));
  for (const { p, tipo } of alvo) {
    const raw = B[String(p.numero)] || {};
    const chave = `${tipo}|${nNfs(raw)}`;
    let a = por[`${p.numero}|${chave}`];
    if (!a) {
      const valor = r2(raw.vlEntregar != null ? raw.vlEntregar : p.aFaturar ?? p.total);
      const pecas = tipo === "TOTAL" ? (raw.qtEntregar != null ? Number(raw.qtEntregar) : Number(p.pecasAberto ?? p.pecas) || null) : Number(p.pecasSemNf) || null;
      // v1601 — já autorizado nesta mesma rodada de NFs (ex.: PARCIAL autorizado e o resto ficou pronto antes da NF): não pede de novo
      const herda = ja.find((x) => x.pedidoNumero === String(p.numero) && x.status === "AUTORIZADO" && String(x.chave).endsWith(`|${nNfs(raw)}`));
      // pedidos que já estavam a faturar quando o fluxo começou seguem como antes (autorizados)
      a = await prisma.pedidoAutFat.create({ data: { pedidoNumero: String(p.numero), chave, tipo, pecas, valor, vendedor: p.vendedor || raw.vendedor || null,
        ...(primeira ? { status: "AUTORIZADO", decididoPor: "SISTEMA (anterior ao fluxo AAF)", decididoEm: new Date() } : {}),
        ...(!primeira && herda ? { status: "AUTORIZADO", decididoPor: `${herda.decididoPor || "—"} (autorizou o ${herda.tipo})`.slice(0, 120), decididoEm: new Date() } : {}) } }).catch(() => null);
      if (!a) continue;
      if (!primeira && !herda) { try { const v = await vendedorUsuario(a.vendedor); if (v) await criarTarefa(a, p, v); } catch (e) { console.log("autFat/tarefa:", e.message); } }
    }
    if (a.status !== "AUTORIZADO") { p.faturarAntes = p.faturar; p.faturar = "AAF"; p.aaf = { id: a.id, status: a.status, obs: a.obs || null, tipo: a.tipo, por: a.decididoPor || null, vendedor: a.vendedor || null }; }
  }
}

// última deliberação do pedido (para o fluxo da Brenda)
export async function ultimaAutFat(numero) {
  return prisma.pedidoAutFat.findFirst({ where: { pedidoNumero: String(numero) }, orderBy: { id: "desc" } });
}

const ehMaster = (u) => !!(u?.isMaster || u?.diretoria);
export async function podeDecidir(a, u) {
  if (ehMaster(u)) return true;
  if (a.tarefaId) { const t = await prisma.tarefa.findUnique({ where: { id: a.tarefaId }, select: { responsavelId: true } }).catch(() => null); if (t?.responsavelId === u.id) return true; }
  const v = await vendedorUsuario(a.vendedor).catch(() => null);
  return !!v && v.id === u.id;
}

export async function decidir(id, acao, obs, u) {
  const a = await prisma.pedidoAutFat.findUnique({ where: { id: Number(id) || 0 } });
  if (!a) return { error: "Deliberação não encontrada." };
  if (!(await podeDecidir(a, u))) return { error: "Só o vendedor do pedido ou o master decidem o faturamento." };
  if (a.status === "AUTORIZADO") return { error: "O faturamento já está autorizado." };
  const quem = nomeU(u);
  if (acao === "negar") {
    if (String(obs || "").trim().length < 3) return { error: "Escreva o motivo para negar o faturamento." };
    await prisma.pedidoAutFat.update({ where: { id: a.id }, data: { status: "NEGADO", obs: String(obs).trim().slice(0, 1000), decididoPor: quem, decididoEm: new Date() } });
    if (a.tarefaId) await prisma.tarefa.updateMany({ where: { id: a.tarefaId, status: { in: ["ABERTA", "EM_ANDAMENTO"] } }, data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: quem, retorno: `FATURAMENTO NEGADO: ${String(obs).trim()}`.slice(0, 2000) } });
    return { ok: true, status: "NEGADO" };
  }
  if (acao !== "autorizar") return { error: "Ação inválida." };
  await prisma.pedidoAutFat.update({ where: { id: a.id }, data: { status: "AUTORIZADO", decididoPor: quem, decididoEm: new Date(), ...(obs ? { obs: String(obs).trim().slice(0, 1000) } : {}) } });
  if (a.tarefaId) await prisma.tarefa.updateMany({ where: { id: a.tarefaId, status: { in: ["ABERTA", "EM_ANDAMENTO"] } }, data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: quem, retorno: `FATURAMENTO ${a.tipo === "PARCIAL" ? "PARCIAL " : ""}AUTORIZADO${obs ? `: ${obs}` : ""}`.slice(0, 2000) } });
  try { await (await import("@/lib/faturamentoFluxo")).fluxoFaturamento(); } catch (e) { console.log("autFat/fluxo:", e.message); }
  return { ok: true, status: "AUTORIZADO" };
}

export async function lerAutFat(id) {
  const a = await prisma.pedidoAutFat.findUnique({ where: { id: Number(id) || 0 } });
  if (!a) return null;
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: a.pedidoNumero }, select: { numero: true, cliente: true, vendedor: true, total: true, vlEntregar: true, qtEntregar: true, qtd: true, identificador: true } });
  return { ...a, valor: a.valor != null ? Number(a.valor) : null, pedido: p ? { ...p, total: Number(p.total || 0), vlEntregar: p.vlEntregar != null ? Number(p.vlEntregar) : null } : null };
}
