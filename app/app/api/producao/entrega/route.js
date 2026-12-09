// v1272 — gestão da entrega do pedido faturado: GET ?numero= (dados do card) · GET ?numero=&comprovante=1 (arquivo)
//   POST { acao: "definir", numero, modo, data?, endereco?, contato?, telefone?, obs? } · { acao: "confirmar", numero, data, comprovante? }
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";

const usuario = async (id) => { const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 } }); return u?.ativo ? u : null; };

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const u = await usuario(sp.get("u"));
  if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
  const E = await import("@/lib/pedidoEntrega");
  if (sp.get("comprovante")) {
    const a = await E.comprovante(sp.get("numero"), sp.get("arquivo"));   // v1430 — CR por arquivo
    if (!a) return new Response("Sem comprovante.", { status: 404 });
    // v1528 — PDF grande da tarefa fica em disco ("arq:<token>"): responde pelo leitor comum de anexos
    const { respostaAnexo } = await import("@/lib/arquivos");
    const r0 = await respostaAnexo(a.conteudo, { nome: a.nome, mime: a.mime || "application/pdf" });
    if (!sp.get("baixar") || !r0.ok) return r0;
    const h = new Headers(r0.headers); h.set("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(a.nome)}`);   // v1529 — clique no chip CR baixa direto
    return new Response(r0.body, { status: r0.status, headers: h });
  }
  const r = await E.dadosEntrega(sp.get("numero"));
  return Response.json(r, { status: r.error ? 400 : 200 });
}

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuario(b.usuarioId);
  if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
  const E = await import("@/lib/pedidoEntrega");
  try {
    const r = b.acao === "confirmar" ? await E.confirmarEntrega(b.numero, b, u) : await E.definirEntrega(b.numero, b, u);
    return Response.json(r, { status: r.error ? 400 : 200 });
  } catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
}
