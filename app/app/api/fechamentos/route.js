// v1319 — Operação › Fechamentos: fechamento mensal de clientes (painel, analítico, NF por grupo, fechar/reabrir)
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";

const usuario = async (id) => { const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 } }); return u?.ativo ? u : null; };

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const F = await import("@/lib/fechamentos");
  try {
    if (sp.get("cliente") && sp.get("rascunho")) { const r = await F.rascunhoNota(sp.get("cliente"), sp.get("comp"), sp.get("rascunho")); return Response.json(r, { status: r.error ? 400 : 200 }); }
    if (sp.get("cliente")) { const r = await F.montar(sp.get("cliente"), sp.get("comp") || undefined); return Response.json(r, { status: r.error ? 400 : 200 }); }
    return Response.json(await F.painel());
  } catch (e) { console.log("fechamentos GET:", e); return Response.json({ error: e.message }, { status: 500 }); }
}

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuario(b.usuarioId);
  if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
  const F = await import("@/lib/fechamentos");
  try {
    let r;
    if (b.acao === "emitir") r = await F.emitirNota(b.clienteId, b.comp, b.grupo, b.nota || {}, u);
    else if (b.acao === "fechar") r = await F.fechar(b.clienteId, b.comp, u, { enviarEmail: b.enviarEmail !== false });
    else if (b.acao === "reabrir") r = await F.reabrir(b.clienteId, b.comp, u);
    else r = { error: "Ação inválida." };
    return Response.json(r, { status: r?.error ? 400 : 200 });
  } catch (e) { console.log("fechamentos POST:", e); return Response.json({ error: e.message }, { status: 500 }); }
}
