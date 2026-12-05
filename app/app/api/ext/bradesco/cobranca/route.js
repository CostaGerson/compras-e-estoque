// v1438 — webhook da API de Cobrança Bradesco: o banco avisa liquidação/baixa; guarda o aviso (BancoEvento)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { receberWebhook } from "@/lib/bradescoApi";

export async function GET() { return Response.json({ ok: true }); }
export async function POST(req) {
  const t = new URL(req.url).searchParams.get("t") || "";
  const corpo = await req.json().catch(async () => ({ texto: await req.text().catch(() => "") }));
  const cab = Object.fromEntries([...req.headers.entries()].filter(([k]) => !/authorization|cookie/i.test(k)));
  const r = await receberWebhook(t, corpo, cab);
  return Response.json({ ok: r.ok }, { status: r.status });
}
