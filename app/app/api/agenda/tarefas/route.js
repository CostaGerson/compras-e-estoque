export const dynamic = "force-dynamic";
// API da agenda para agentes externos — token do usuário no cabeçalho x-api-key (lib/agendaApi.js)
import { responder, corpoJson, listarTarefas, criarTarefa } from "@/lib/agendaApi";

export const GET = (req) => responder(req, (ctx) => listarTarefas(ctx, new URL(req.url).searchParams));
export const POST = (req) => responder(req, async (ctx) => criarTarefa(ctx, await corpoJson(req)));
