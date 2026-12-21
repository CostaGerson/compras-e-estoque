export const dynamic = "force-dynamic";
// API de rotas para agentes externos — token rot_ no cabeçalho x-api-key (lib/rotasApi.js)
import { responder, corpoJson, listarDemandas, criarDemanda } from "@/lib/rotasApi";

export const GET = (req) => responder(req, (ctx) => listarDemandas(ctx, new URL(req.url).searchParams));
export const POST = (req) => responder(req, async (ctx) => criarDemanda(ctx, await corpoJson(req)));
