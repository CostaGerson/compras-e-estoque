// v1764 — quadro de desdobramento estratégico por segmento (Gestão › Estratégia 2027)
//   GET ?u= → { valores: { "SEGMENTO|coluna": texto } }
//   PUT { usuarioId, seg, col, valor } → grava um campo. Cada campo é um registro próprio: duas pessoas editando não se sobrescrevem.
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { gerencial } from "@/lib/acesso";
import { ANO_ESTRATEGIA, DONO_INICIAL, campoValido, chaveCampo, NUMERICAS, LISTAS, lerLista, listaOk } from "@/lib/estrategia";

async function pode(id) {
  const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 }, select: { id: true, ativo: true, isMaster: true, diretoria: true, setor: true, permissoes: true } }).catch(() => null);
  return !!(u && u.ativo && gerencial(u));
}
const negado = () => Response.json({ error: "Só master e diretoria." }, { status: 403 });

export async function GET(req) {
  if (!(await pode(new URL(req.url).searchParams.get("u")))) return negado();
  const pre = `ESTRATEGIA|${ANO_ESTRATEGIA}|`;
  const linhas = await prisma.finConfig.findMany({ where: { chave: { startsWith: pre } } });
  const valores = Object.fromEntries(Object.entries(DONO_INICIAL).map(([s, v]) => [`${s}|dono`, v]));
  for (const l of linhas) valores[l.chave.slice(pre.length)] = l.valor;
  return Response.json({ valores });
}

export async function PUT(req) {
  const b = await req.json().catch(() => ({}));
  if (!(await pode(b.usuarioId))) return negado();
  if (!campoValido(b.seg, b.col)) return Response.json({ error: "Campo inválido." }, { status: 400 });
  let valor = String(b.valor ?? "").slice(0, 20000);
  if (LISTAS.includes(b.col)) {   // v1799 — itens com nome e valor
    if (!listaOk(valor)) return Response.json({ error: "Há item com valor inválido: digite só o valor em R$." }, { status: 400 });
    valor = JSON.stringify(lerLista(valor));
  }
  const num = NUMERICAS[b.col];
  if (num && valor.trim() && num.ler(valor) === null) return Response.json({ error: num.erro }, { status: 400 });
  const chave = chaveCampo(ANO_ESTRATEGIA, b.seg, b.col);
  await prisma.finConfig.upsert({ where: { chave }, create: { chave, valor }, update: { valor } });
  return Response.json({ ok: true });
}
