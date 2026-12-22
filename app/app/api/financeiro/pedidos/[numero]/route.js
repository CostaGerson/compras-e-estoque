export const dynamic = "force-dynamic";
// v1739 — API do contas a pagar (token pag_ no cabeçalho x-api-key; lib/pagarApi.js)
import { responder, verPedido } from "@/lib/pagarApi";
export const GET = (req, { params }) => responder(req, (c) => verPedido(c, params.numero));
