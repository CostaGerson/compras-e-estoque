export const dynamic = "force-dynamic";
import { responder, corpoJson, alterarTarefa, apagarTarefa } from "@/lib/agendaApi";

export const PATCH = (req, { params }) => responder(req, async (ctx) => alterarTarefa(ctx, params.id, await corpoJson(req)));
export const DELETE = (req, { params }) => responder(req, (ctx) => apagarTarefa(ctx, params.id, new URL(req.url).searchParams));
