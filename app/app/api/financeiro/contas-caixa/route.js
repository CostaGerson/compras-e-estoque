export const dynamic = "force-dynamic";
// v1739 — API do contas a pagar (token pag_ no cabeçalho x-api-key; lib/pagarApi.js)
import { responder, contasCaixa } from "@/lib/pagarApi";
export const GET = (req) => responder(req, (c) => contasCaixa(c, new URL(req.url).searchParams));
