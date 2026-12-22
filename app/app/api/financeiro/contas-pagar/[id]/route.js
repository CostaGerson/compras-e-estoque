export const dynamic = "force-dynamic";
// v1739 — API do contas a pagar (token pag_ no cabeçalho x-api-key; lib/pagarApi.js)
import { responder, corpoJson, ver, alterar } from "@/lib/pagarApi";
export const GET = (req, { params }) => responder(req, (c) => ver(c, params.id));
export const PATCH = (req, { params }) => responder(req, async (c) => alterar(c, params.id, await corpoJson(req)));
