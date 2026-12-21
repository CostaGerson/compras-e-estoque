export const dynamic = "force-dynamic";
export const maxDuration = 120;
import { responder, corpoJson, montarRota } from "@/lib/rotasApi";

export const POST = (req) => responder(req, async (ctx) => montarRota(ctx, await corpoJson(req)));
