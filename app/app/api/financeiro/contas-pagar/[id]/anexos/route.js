export const dynamic = "force-dynamic";
// v1739 — API do contas a pagar (token pag_ no cabeçalho x-api-key; lib/pagarApi.js)
import { responder, anexos, anexar } from "@/lib/pagarApi";
export const GET = (req, { params }) => responder(req, (c) => anexos(c, params.id));
export const POST = (req, { params }) => responder(req, (c) => anexar(c, params.id, req));
