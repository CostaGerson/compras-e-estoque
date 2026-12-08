export const dynamic = "force-dynamic";
// v1442 — sugestão #92: ler a OS/OC do cliente (PDF ou texto colado) → itens do cadastro pelos códigos do cliente
//   POST { pdfBase64? , texto? } → { achados: [{ ref, descricao, itemId, item }] }
import { lerOsCliente } from "@/lib/itensPadrao";
import { abrirPdf } from "@/lib/fin";

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  let texto = String(b.texto || "");
  if (b.pdfBase64) {
    const buf = Buffer.from(String(b.pdfBase64).replace(/^data:[^,]*,/, ""), "base64");
    const r = await abrirPdf(buf, []).catch((e) => ({ ok: false, erro: e.message }));
    if (!r.ok) return Response.json({ error: r.erro || "Não consegui ler o PDF." }, { status: 400 });
    texto += "\n" + (r.texto || "");
  }
  if (!texto.trim()) return Response.json({ error: "Envie o PDF da OS ou cole o texto." }, { status: 400 });
  return Response.json(await lerOsCliente(texto));
}
