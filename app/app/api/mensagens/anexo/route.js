export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { abreNoNavegador } from "@/lib/avisoAnexos";

// v1713 — GET ?u=&id= → arquivo do aviso; só para quem enviou ou recebeu
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const u = Number(sp.get("u")) || 0, id = Number(sp.get("id")) || 0;
  const a = u && id ? await prisma.mensagemAnexo.findUnique({ where: { id } }) : null;
  const pode = a && await prisma.mensagem.findFirst({ where: { anexoLote: a.lote, OR: [{ paraId: u, para: { ativo: true } }, { deId: u, de: { ativo: true } }] }, select: { id: true } });
  if (!pode) return Response.json({ error: "Anexo não encontrado." }, { status: 404 });
  const abre = abreNoNavegador(a.mime);
  return new Response(Buffer.from(a.conteudo, "base64"), { headers: {
    "Content-Type": abre ? a.mime : "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400",
    "Content-Disposition": `${abre ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.nome)}` } });
}
