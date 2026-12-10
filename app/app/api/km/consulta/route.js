// v1573 — consultas sob demanda no banco do KM (feitas pelo agente do PC, que atende em até 1 min)
// Agente (x-km-token):  GET ?pendente=1 → "id\tTIPO\targ" ou "0" · POST ?id= (corpo = JSON do resultado)
// Sistema (master):     POST { usuarioId, tipo: "NFS_CLIENTE", arg: "CNPJ|NOME" } → { id } · GET ?u=&id= → { status, resultado }
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";

const K_FILA = "KM|CONSULTA|FILA";
const kRes = (id) => `KM|CONSULTA|RES|${id}`;
function autorizado(req) {
  const t = process.env.KM_SYNC_TOKEN;
  return !!t && t.length >= 16 && req.headers.get("x-km-token") === t;
}
const ler = async (chave) => { const r = await prisma.finConfig.findUnique({ where: { chave } }); try { return r ? JSON.parse(r.valor) : null; } catch { return null; } };
const gravar = (chave, v) => prisma.finConfig.upsert({ where: { chave }, create: { chave, valor: JSON.stringify(v) }, update: { valor: JSON.stringify(v) } });
async function master(id) {
  const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 } }).catch(() => null);
  return u && u.ativo && (u.isMaster || u.diretoria) ? u : null;
}

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (sp.get("pendente") === "1") {
    if (!autorizado(req)) return new Response("0", { status: 401 });
    const fila = (await ler(K_FILA)) || [];
    const q = fila[0];
    return new Response(q ? `${q.id}\t${q.tipo}\t${q.arg}` : "0", { headers: { "content-type": "text/plain" } });
  }
  if (!(await master(sp.get("u")))) return Response.json({ error: "Sem acesso." }, { status: 403 });
  const id = sp.get("id");
  if (!id) return Response.json({ fila: (await ler(K_FILA)) || [] });
  const r = await ler(kRes(id));
  const naFila = ((await ler(K_FILA)) || []).some((x) => x.id === id);
  return Response.json(r ? { status: "PRONTA", ...r } : { status: naFila ? "AGUARDANDO O AGENTE" : "NÃO ENCONTRADA" });
}

export async function POST(req) {
  const sp = new URL(req.url).searchParams;
  if (sp.get("id") && req.headers.get("x-km-token")) {
    if (!autorizado(req)) return Response.json({ error: "Token inválido." }, { status: 401 });
    const id = sp.get("id");
    const txt = await req.text();
    let resultado; try { resultado = JSON.parse(txt); } catch { resultado = { bruto: txt.slice(0, 200000) }; }
    await gravar(kRes(id), { em: new Date().toISOString(), resultado });
    await gravar(K_FILA, ((await ler(K_FILA)) || []).filter((x) => x.id !== id));
    return Response.json({ ok: true });
  }
  const b = await req.json().catch(() => ({}));
  const u = await master(b.usuarioId);
  if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
  if (!["NFS_CLIENTE"].includes(b.tipo)) return Response.json({ error: "Tipo de consulta inválido." }, { status: 400 });
  const arg = String(b.arg || "").replace(/[^0-9A-Za-z .|&-]/g, "").slice(0, 120);
  const id = `${Date.now()}`;
  await gravar(K_FILA, [...((await ler(K_FILA)) || []), { id, tipo: b.tipo, arg, pedidoEm: new Date().toISOString(), por: u.nome }]);
  return Response.json({ id });
}
