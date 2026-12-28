// v1764 — quadro de desdobramento estratégico por segmento (Gestão › Estratégia 2027)
//   GET ?u= → { valores: { "SEGMENTO|coluna": texto } }
//   PUT { usuarioId, seg, col, valor } → grava um campo. Cada campo é um registro próprio: duas pessoas editando não se sobrescrevem.
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { gerencial } from "@/lib/acesso";
import { ANO_ESTRATEGIA, DONO_INICIAL, campoValido, chaveCampo, NUMERICAS, LISTAS, lerLista, listaOk, NIVEL_COLS, lerNivel, REGISTROS, lerRegistros, registrosOk } from "@/lib/estrategia";

async function pode(id) {
  const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 }, select: { id: true, ativo: true, isMaster: true, diretoria: true, setor: true, permissoes: true } }).catch(() => null);
  return !!(u && u.ativo && gerencial(u));
}
// v1800 — ponto de partida vindo do ERP: receita por canal, peças por mês e custo administrativo
async function baseErp() {
  const { relatorio } = await import("@/lib/kpi");
  const ant = ANO_ESTRATEGIA - 1, [a, adm] = await Promise.all([relatorio(ant), import("@/lib/finDreAno").then((m) => m.dreAno(ant)).then((d) => ({ total: Math.abs(d.totais.adm), meses: d.totais.meses })).catch(() => null)]);
  const canais = (r) => { const m = {}; for (const l of r?.linhas || []) for (const [k, v] of Object.entries(l.receita?.segmentos || {})) m[k] = (m[k] || 0) + Number(v || 0); return m; };
  const meses = (r) => (r?.linhas || []).filter((l) => l.receita?.total).length, pcs = a.linhas.map((l) => Number(l.faturamento?.pecas || 0)).filter((x) => x > 0);
  // v1801 — vendido no ano por segmento do pedido (emissão, sem internos e cancelados)
  const { prisma } = await import("@/lib/prisma");
  const g = await prisma.pedidoVenda.groupBy({ by: ["segmento"], where: { interno: false, status: { not: "CANCELADO" }, emissao: { gte: new Date(`${ANO_ESTRATEGIA}-01-01T00:00:00Z`), lt: new Date(`${ANO_ESTRATEGIA + 1}-01-01T00:00:00Z`) } }, _sum: { total: true }, _count: { _all: true } });
  const pedidos = { total: 0, n: 0, semSegmento: 0, por: {} };
  for (const x of g) { const v = Number(x._sum.total || 0); pedidos.total += v; pedidos.n += x._count._all; if (x.segmento) pedidos.por[x.segmento] = v; else pedidos.semSegmento += x._count._all; }
  return { pedidos, anterior: { ano: ant, meses: meses(a), canais: canais(a) }, pecas: { media: pcs.length ? pcs.reduce((x, y) => x + y, 0) / pcs.length : null, max: pcs.length ? Math.max(...pcs) : null }, admMes: adm?.meses ? adm.total / adm.meses : null };
}
const negado = () => Response.json({ error: "Só master e diretoria." }, { status: 403 });

export async function GET(req) {
  if (!(await pode(new URL(req.url).searchParams.get("u")))) return negado();
  const pre = `ESTRATEGIA|${ANO_ESTRATEGIA}|`;
  const linhas = await prisma.finConfig.findMany({ where: { chave: { startsWith: pre } } });
  const valores = Object.fromEntries(Object.entries(DONO_INICIAL).map(([s, v]) => [`${s}|dono`, v]));
  for (const l of linhas) valores[l.chave.slice(pre.length)] = l.valor;
  return Response.json({ valores, base: await baseErp().catch((e) => { console.log("estrategia/base:", e.message); return null; }) });
}

export async function PUT(req) {
  const b = await req.json().catch(() => ({}));
  if (!(await pode(b.usuarioId))) return negado();
  if (!campoValido(b.seg, b.col)) return Response.json({ error: "Campo inválido." }, { status: 400 });
  let valor = String(b.valor ?? "").slice(0, 60000);
  if (LISTAS.includes(b.col)) {   // v1799 — itens com nome e valor
    if (!listaOk(valor)) return Response.json({ error: "Há item com valor inválido: digite só o valor em R$." }, { status: 400 });
    valor = JSON.stringify(lerLista(valor));
  }
  if (NIVEL_COLS.includes(b.col)) valor = JSON.stringify(lerNivel(valor));
  if (b.col in REGISTROS) {
    if (!registrosOk(b.col, valor)) return Response.json({ error: "Há linha com valor inválido: digite só o valor em R$." }, { status: 400 });
    valor = JSON.stringify(lerRegistros(b.col, valor));
  }
  const num = NUMERICAS[b.col];
  if (num && valor.trim() && num.ler(valor) === null) return Response.json({ error: num.erro }, { status: 400 });
  const chave = chaveCampo(ANO_ESTRATEGIA, b.seg, b.col);
  await prisma.finConfig.upsert({ where: { chave }, create: { chave, valor }, update: { valor } });
  return Response.json({ ok: true });
}
