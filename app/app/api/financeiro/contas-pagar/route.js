export const dynamic = "force-dynamic";
// v1739 — API do contas a pagar (token pag_ no cabeçalho x-api-key; lib/pagarApi.js)
import { responder, corpoJson, listar, criar } from "@/lib/pagarApi";
export const GET = (req) => responder(req, (c) => listar(c, new URL(req.url).searchParams));
export const POST = (req) => responder(req, async (c) => criar(c, await corpoJson(req)));
