// v1239 — PCP (sistema do Maycon): andamento do DTF e da sublimação feitos no sistema de produção da NORT (Gerson).
//   GET ?desde=ISO&pedido=NUM&status=RECEBIDA,EM_PRODUCAO   cabeçalho X-Api-Key = o mesmo token de /api/ext/compras.
//   Sem "desde" nem "pedido": todas as abertas (sem ENTREGUE/CANCELADA). Ver claude/pcp-personalizacao-nort.md.
export const dynamic = "force-dynamic";
import { tokenExterno } from "@/lib/compras";
import { sincronizarRecentes, personalizacaoParaPcp } from "@/lib/personalizacaoExt";

export async function GET(req) {
  const tk = req.headers.get("x-api-key") || "";
  if (!tk || tk !== (await tokenExterno())) return Response.json({ ok: false, error: "Token inválido." }, { status: 401 });
  const q = new URL(req.url).searchParams;
  try {
    await sincronizarRecentes().catch((e) => console.log("pcp/perso sync:", e.message));
    const itens = await personalizacaoParaPcp({ desde: q.get("desde"), pedido: q.get("pedido"), status: q.get("status") });
    return Response.json({ ok: true, versao: 1, geradoEm: new Date().toISOString(), total: itens.length, itens });
  } catch (e) { console.log("ext/pcp/personalizacao:", e.message); return Response.json({ ok: false, error: e.message }, { status: 500 }); }
}
