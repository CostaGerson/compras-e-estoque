export const dynamic = "force-dynamic";
// v1785 — usada pelo middleware.js: diz quem está chamando. Não devolve dado nenhum além do próprio id.
import crypto from "crypto";
import { usuarioSessao, chaveInterna } from "@/lib/sessao";
import { usuarioServicoPcp } from "@/lib/servicoPcp";
import { soEstoque } from "@/lib/acesso";

const igual = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length > 15 && x.length === y.length && crypto.timingSafeEqual(x, y); };
export async function GET(req) {
  const h = (k) => req.headers.get(k), r = (j) => Response.json(j, { headers: { "Cache-Control": "no-store" } });
  if (h("x-ce-interno")) return r(igual(h("x-ce-interno"), chaveInterna()) ? { tipo: "INTERNO" } : {});
  if (h("x-km-token")) return r(igual(h("x-km-token"), process.env.KM_SYNC_TOKEN) ? { tipo: "KM" } : {});
  if (h("x-ce-svc")) return r(usuarioServicoPcp(h("x-ce-svc")) ? { tipo: "SERVICO" } : {});
  const u = await usuarioSessao(req);
  return r(u ? { tipo: "USUARIO", id: u.id, perfil: u.setor === "CLIENTE" ? "CLIENTE" : soEstoque(u) ? "ESTOQUE" : null } : {});
}
