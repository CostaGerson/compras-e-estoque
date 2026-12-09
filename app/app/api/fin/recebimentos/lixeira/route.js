// v1523 — lixeira dos recebimentos: GET ?u=&competencia= → itens dos últimos 30 dias · POST { usuarioId, id } → restaura
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { usuarioMaster, negado, competenciaValida } from "@/lib/fin";
import { listarLixeira, restaurarLixeira } from "@/lib/finRecebimentos";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  const c = sp.get("competencia");
  if (!competenciaValida(c)) return Response.json({ error: "Competência inválida." }, { status: 400 });
  return Response.json({ itens: await listarLixeira(c) });
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  if (!(await usuarioMaster(b?.usuarioId))) return negado();
  const r = await restaurarLixeira(b.id);
  return Response.json(r, { status: r.error ? 400 : 200 });
}
