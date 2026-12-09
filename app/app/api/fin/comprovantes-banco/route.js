// v1485 — comprovantes de boletos pagos (Bradesco) sem conta a pagar: crítica das Contas a pagar
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { usuarioMaster, negado } from "@/lib/fin";
import { pendentes, baixarUm, dispensar, reaplicarCompetencia, paginaDoComprovante } from "@/lib/finComprovantesMes";

const nomeU = (u) => [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase();

// GET ?u= → { itens } · ?u=&arquivo=&pagina= → PDF da página
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  if (sp.get("arquivo")) {
    const b = await paginaDoComprovante(sp.get("arquivo"), sp.get("pagina"));
    if (!b) return Response.json({ error: "Comprovante não encontrado." }, { status: 404 });
    return new Response(b, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="comprovante-${sp.get("pagina")}.pdf"`, "Cache-Control": "private, max-age=3600" } });
  }
  return Response.json({ itens: await pendentes() });
}

// POST { usuarioId, acao: "baixar", arquivoId, pagina, tituloId } | { acao: "dispensar", arquivoId, pagina, motivo } | { acao: "reaplicar", competencias: [] }
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioMaster(b.usuarioId);
  if (!u) return negado();
  try {
    if (b.acao === "baixar") return Response.json(await baixarUm(b.arquivoId, b.pagina, b.tituloId, { quem: nomeU(u) }));
    if (b.acao === "dispensar") return Response.json(await dispensar(b.arquivoId, b.pagina, b.motivo, { quem: nomeU(u) }));
    if (b.acao === "reaplicar") {
      let n = 0;
      for (const c of [...new Set(b.competencias || [])].filter((x) => /^\d{4}-\d{2}$/.test(x))) n += (await reaplicarCompetencia(c, { quem: nomeU(u) })).identificados;
      return Response.json({ ok: true, identificados: n, itens: await pendentes() });
    }
    return Response.json({ error: "Ação inválida." }, { status: 400 });
  } catch (e) { return Response.json({ error: e.message }, { status: 400 }); }
}
