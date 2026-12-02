// v1314 — /api/fin/titulos/:id/anexos/:anexoId/:nome — mesmo arquivo do ?anexo=, com o nome no fim da URL
//   (o leitor de PDF do navegador usa o fim da URL como nome ao salvar/imprimir; antes saía "anexos.pdf")
export const dynamic = "force-dynamic";
import { GET as base } from "../route";
export async function GET(req, { params }) {
  const u = new URL(req.url);
  u.searchParams.set("anexo", String(params.arq?.[0] || ""));
  return base(new Request(u.toString(), { headers: req.headers }), { params: { id: params.id } });
}
