export const dynamic = "force-dynamic";
// v1739 — API do contas a pagar (token pag_ no cabeçalho x-api-key; lib/pagarApi.js)
import { responder, corpoJson, baixar } from "@/lib/pagarApi";
export const POST = (req, { params }) => responder(req, async (c) => baixar(c, params.id, await corpoJson(req)));
