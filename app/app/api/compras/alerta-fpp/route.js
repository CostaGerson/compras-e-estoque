// v1304 — visto na crítica "FPP referência atualizada" (PIC / cotação / OC)
import { vistoAlertaFpp } from "@/lib/compras";
export const dynamic = "force-dynamic";
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  return Response.json(await vistoAlertaFpp(b.picItemIds, b.quem || null));
}
