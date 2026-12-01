// v1247 — gera (ou refaz) o pacote das NF-e do ERP do mês na Contabilidade · GET ?u=&competencia=AAAA-MM[&forcar=1]
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { usuarioMaster, negado, competenciaValida } from "@/lib/fin";
import { gerarPacoteSaidas } from "@/lib/nfeContabPacote";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const u = await usuarioMaster(sp.get("u"));
  if (!u) return negado();
  const competencia = sp.get("competencia");
  if (!competenciaValida(competencia)) return Response.json({ error: "Competência inválida." }, { status: 400 });
  try {
    const r = await gerarPacoteSaidas(competencia, { quem: u.nome || null, forcar: !!sp.get("forcar") });
    return Response.json(r, { status: r.error ? 409 : 200 });
  } catch (e) { return Response.json({ error: String(e?.message || e) }, { status: 500 }); }
}
