export const dynamic = "force-dynamic";
// v1739 — API do contas a pagar (token pag_ no cabeçalho x-api-key; lib/pagarApi.js)
import { responder, pendentes } from "@/lib/pagarApi";
export const maxDuration = 60;
export const GET = (req) => responder(req, () => pendentes());
