export const dynamic = "force-dynamic";
import { responder, corpoJson, verDemanda, alterarDemanda, cancelarDemanda } from "@/lib/rotasApi";

export const GET = (req, { params }) => responder(req, (ctx) => verDemanda(ctx, params.id));
export const PATCH = (req, { params }) => responder(req, async (ctx) => alterarDemanda(ctx, params.id, await corpoJson(req)));
export const DELETE = (req, { params }) => responder(req, (ctx) => cancelarDemanda(ctx, params.id));
