// v1764 — quadro de desdobramento estratégico por segmento (Gestão › Estratégia 2027)
//   GET ?u= → { valores: { "SEGMENTO|coluna": texto } }
//   POST { usuarioId, seg, mes, acao: "fechar" | "reabrir" } → fecha o ciclo PDCA do mês (reabrir: só master)
//   PUT { usuarioId, seg, col, valor } → grava um campo. Cada campo é um registro próprio: duas pessoas editando não se sobrescrevem.
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { gerencial } from "@/lib/acesso";
import { ehPdca, colPdca, lerCiclo, faltaFechar, retrato } from "@/lib/estrategiaPdca";   // v1803
import { ANO_ESTRATEGIA, SEGMENTOS, DONO_INICIAL, campoValido, chaveCampo, NUMERICAS, LISTAS, lerLista, listaOk, NIVEL_COLS, lerNivel, REGISTROS, lerRegistros, registrosOk } from "@/lib/estrategia";

async function pode(id) {
  const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 }, select: { id: true, ativo: true, isMaster: true, diretoria: true, setor: true, permissoes: true, nome: true, sobrenome: true } }).catch(() => null);
  return u && u.ativo && gerencial(u) ? u : null;
}
// v1801 · v1803 — vendido por segmento e mês: pedidos pela emissão (sem internos e cancelados) + vendas da loja Nort em Varejo físico
async function vendidoErp() {
  const A = ANO_ESTRATEGIA, por = Object.fromEntries(SEGMENTOS.map(([k]) => [k, 0])), meses = Object.fromEntries(SEGMENTOS.map(([k]) => [k, Array(12).fill(0)]));
  const out = { total: 0, n: 0, semSegmento: 0, por, meses };
  const soma = (seg, m, v) => { out.total += v; out.n++; if (!meses[seg]) { out.semSegmento++; return; } por[seg] += v; meses[seg][m] += v; };
  const [ps, loja] = await Promise.all([
    prisma.pedidoVenda.findMany({ where: { interno: false, status: { not: "CANCELADO" }, emissao: { gte: new Date(`${A}-01-01T00:00:00Z`), lt: new Date(`${A + 1}-01-01T00:00:00Z`) } }, select: { segmento: true, total: true, emissao: true } }),
    prisma.lojaVenda.findMany({ where: { status: { notIn: ["ORCAMENTO", "CANCELADA"] }, fechadaEm: { gte: new Date(`${A}-01-01T03:00:00Z`), lt: new Date(`${A + 1}-01-01T03:00:00Z`) } }, select: { total: true, fechadaEm: true } })]);
  for (const p of ps) soma(p.segmento, p.emissao.getUTCMonth(), Number(p.total || 0));
  for (const v of loja) soma("VAREJO_FISICO", new Date(v.fechadaEm.getTime() - 3 * 3600e3).getUTCMonth(), Number(v.total || 0) / 100);   // total em centavos; mês de Brasília
  return out;
}
// v1800 — ponto de partida vindo do ERP: receita por canal, peças por mês e custo administrativo
async function baseErp() {
  const { relatorio } = await import("@/lib/kpi");
  const ant = ANO_ESTRATEGIA - 1, [a, adm] = await Promise.all([relatorio(ant), import("@/lib/finDreAno").then((m) => m.dreAno(ant)).then((d) => ({ total: Math.abs(d.totais.adm), meses: d.totais.meses })).catch(() => null)]);
  const canais = (r) => { const m = {}; for (const l of r?.linhas || []) for (const [k, v] of Object.entries(l.receita?.segmentos || {})) m[k] = (m[k] || 0) + Number(v || 0); return m; };
  const meses = (r) => (r?.linhas || []).filter((l) => l.receita?.total).length, pcs = a.linhas.map((l) => Number(l.faturamento?.pecas || 0)).filter((x) => x > 0);
  const pedidos = await vendidoErp();
  return { pedidos, anterior: { ano: ant, meses: meses(a), canais: canais(a) }, pecas: { media: pcs.length ? pcs.reduce((x, y) => x + y, 0) / pcs.length : null, max: pcs.length ? Math.max(...pcs) : null }, admMes: adm?.meses ? adm.total / adm.meses : null };
}
const negado = () => Response.json({ error: "Só master e diretoria." }, { status: 403 });

async function lerValores() {
  const pre = `ESTRATEGIA|${ANO_ESTRATEGIA}|`;
  const linhas = await prisma.finConfig.findMany({ where: { chave: { startsWith: pre } } });
  const valores = Object.fromEntries(Object.entries(DONO_INICIAL).map(([s, v]) => [`${s}|dono`, v]));
  for (const l of linhas) valores[l.chave.slice(pre.length)] = l.valor;
  return valores;
}

export async function GET(req) {
  if (!(await pode(new URL(req.url).searchParams.get("u")))) return negado();
  const valores = await lerValores();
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
  if (ehPdca(b.col)) {   // v1803 — mês fechado não muda; o fechamento só entra pelo POST
    const at = await prisma.finConfig.findUnique({ where: { chave: chaveCampo(ANO_ESTRATEGIA, b.seg, b.col) } });
    if (lerCiclo(at?.valor).fechado) return Response.json({ error: "Este mês já foi fechado." }, { status: 409 });
    valor = JSON.stringify({ ...lerCiclo(valor), fechado: null });
  }
  const num = NUMERICAS[b.col];
  if (num && valor.trim() && num.ler(valor) === null) return Response.json({ error: num.erro }, { status: 400 });
  const chave = chaveCampo(ANO_ESTRATEGIA, b.seg, b.col);
  await prisma.finConfig.upsert({ where: { chave }, create: { chave, valor }, update: { valor } });
  return Response.json({ ok: true });
}

export async function POST(req) {
  const b = await req.json().catch(() => ({})), u = await pode(b.usuarioId);
  if (!u) return negado();
  const mes = Number(b.mes), col = colPdca(mes);
  if (!ehPdca(col) || !campoValido(b.seg, col)) return Response.json({ error: "Mês ou segmento inválido." }, { status: 400 });
  const chave = chaveCampo(ANO_ESTRATEGIA, b.seg, col), vals = await lerValores(), ciclo = lerCiclo(vals[`${b.seg}|${col}`]);
  if (b.acao === "reabrir") {
    if (!u.isMaster) return Response.json({ error: "Só o master reabre um mês fechado." }, { status: 403 });
    if (!ciclo.fechado) return Response.json({ error: "Este mês não está fechado." }, { status: 409 });
    ciclo.fechado = null;
  } else if (b.acao === "fechar") {
    if (ciclo.fechado) return Response.json({ error: "Este mês já foi fechado." }, { status: 409 });
    const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), vendas = (await vendidoErp()).meses;
    const falta = faltaFechar(vals, vendas, b.seg, mes, hoje);
    if (falta.length) return Response.json({ error: `Falta para fechar: ${falta.join("; ")}.` }, { status: 400 });
    ciclo.fechado = retrato(vals, vendas, b.seg, mes, hoje, [u.nome, u.sobrenome].filter(Boolean).join(" "), hoje);
  } else return Response.json({ error: "Ação inválida." }, { status: 400 });
  const valor = JSON.stringify(ciclo);
  await prisma.finConfig.upsert({ where: { chave }, create: { chave, valor }, update: { valor } });
  return Response.json({ ok: true, valor });
}
