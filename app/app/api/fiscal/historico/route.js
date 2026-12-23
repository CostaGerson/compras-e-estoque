// v1751 — POST { usuarioId, notas: [{ xml, canceladaEm?, motivo?, eventos? }] } → guarda o histórico do KM (só consulta, repetidas são puladas)
export const dynamic = "force-dynamic";
import { usuarioSoMaster, soMaster } from "@/lib/fin";
import { nomeU } from "@/lib/finTitulos";
import { importarHistorico } from "@/lib/nfHistorico";

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioSoMaster(b.usuarioId);
  if (!u) return soMaster();
  try { return Response.json({ ok: true, ...(await importarHistorico(b.notas, nomeU(u))) }); }
  catch (e) { console.log("fiscal/historico:", e.message); return Response.json({ error: e.message.slice(0, 300) }, { status: 500 }); }
}
