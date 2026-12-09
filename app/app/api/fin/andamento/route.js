export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// v1475 — Financeiro › Pedidos em andamento (mesmos pedidos e ordem da Operação, só Meridian) · GET ?u=&competencia=AAAA-MM
import { usuarioGerencial, negadoGerencial } from "@/lib/fin";
import { financeiroAndamento } from "@/lib/finAndamento";

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  if (!(await usuarioGerencial(q.get("u")))) return negadoGerencial();
  try { return Response.json(await financeiroAndamento({ competencia: q.get("competencia") || undefined })); }
  catch (e) { console.log("fin/andamento:", e); return Response.json({ error: e.message || String(e) }, { status: 500 }); }
}
