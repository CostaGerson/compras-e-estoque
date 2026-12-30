// v1812 — cancelamento de pedido em andamento (Operação): total, parcial ou do saldo
// GET ?u=&numero= → prévia · GET ?u=&lista=1 → cancelamentos ativos
// POST { usuarioId, numero, acao: "cancelar", tipo: "TOTAL" | "PARCIAL", itens, valor, contas: [{ k, valor }], destino, devolucao: { data, valor, pix }, motivo } | { acao: "desfazer" } | { acao: "devolucao", evento, devolucao }
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { lancaPP } from "@/lib/acesso";
import { lancarDevolucao, previaCancelar, cancelarPedido, desfazerCancelamento, listarCancelados } from "@/lib/pedidoCancelar";

async function pode(id) {
  const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 }, select: { id: true, nome: true, sobrenome: true, ativo: true, isMaster: true, diretoria: true, setor: true, permissoes: true } });
  return u?.ativo && lancaPP(u) ? u : null;
}
const nao = () => Response.json({ error: "Cancelar pedido: só master, diretoria e o responsável pelo PCP." }, { status: 403 });
const sair = (r) => Response.json(r, { status: r?.error ? 400 : 200 });

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await pode(sp.get("u")))) return nao();
  try { return sp.get("lista") ? Response.json({ itens: await listarCancelados() }) : sair(await previaCancelar(sp.get("numero"))); }
  catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
}
export async function POST(req) {
  const b = await req.json().catch(() => ({})), u = await pode(b.usuarioId);
  if (!u) return nao();
  const quem = [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase();
  try {
    if (b.acao === "cancelar") return sair(await cancelarPedido(b.numero, b, quem));
    if (b.acao === "devolucao") return sair(await lancarDevolucao(b.numero, b.evento, b.devolucao, quem));   // v1813
    if (b.acao === "desfazer") return sair(await desfazerCancelamento(b.numero, quem));
    return Response.json({ error: "Ação inválida." }, { status: 400 });
  } catch (e) { console.error("cancelamento:", e); return Response.json({ error: e.message }, { status: 500 }); }
}
