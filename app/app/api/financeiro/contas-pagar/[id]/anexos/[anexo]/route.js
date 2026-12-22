export const dynamic = "force-dynamic";
// v1739 — API do contas a pagar (token pag_ no cabeçalho x-api-key; lib/pagarApi.js)
import { responder, baixarAnexo } from "@/lib/pagarApi";
export const GET = (req, { params }) => responder(req, (c) => baixarAnexo(c, params.id, params.anexo));
