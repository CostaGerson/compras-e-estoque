export const dynamic = "force-dynamic";
// v1467 — cadastro de clientes da NORT
// GET ?u=&q=&sugestao=1 → até 8 sugestões (formulário do cliente final) · GET ?u=&q=&inativos=1 → lista da tela
// POST { usuarioId, id?, dados } → inclui/corrige · PATCH { usuarioId, id, ativo } → inativa/reativa
import { usuarioPermitido, buscar, listar, salvar, ativar } from "@/lib/nortClientes";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const u = await usuarioPermitido(sp.get("u"));
  if (!u) return Response.json({ error: "Sem acesso aos clientes da NORT." }, { status: 403 });
  try {
    if (sp.get("sugestao")) return Response.json({ clientes: await buscar(sp.get("q")) });
    return Response.json({ clientes: await listar({ q: sp.get("q") || "", inativos: !!sp.get("inativos") }) });
  } catch (e) { console.log("nort/clientes:", e); return Response.json({ error: String(e.message || e) }, { status: 500 }); }
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioPermitido(b.usuarioId);
  if (!u || u.setor === "CLIENTE") return Response.json({ error: "Sem acesso." }, { status: 403 });
  const r = await salvar(b.id || null, b.dados || {}, u.nomeCompleto);
  return Response.json(r, { status: r.error ? 400 : 200 });
}
export async function PATCH(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioPermitido(b.usuarioId);
  if (!u || u.setor === "CLIENTE") return Response.json({ error: "Sem acesso." }, { status: 403 });
  return Response.json(await ativar(b.id, b.ativo, u.nomeCompleto));
}
