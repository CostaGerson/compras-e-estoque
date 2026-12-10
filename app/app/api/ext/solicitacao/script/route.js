// v1533 — script do Gmail (Pedidos / Faturas / NFs a lançar) pronto para colar: já vem com o token desta instalação. Só o master.
export const dynamic = "force-dynamic";
import { usuarioMaster } from "@/lib/fin";
import { tokenExterno } from "@/lib/compras";
import { SCRIPT_GMAIL } from "@/lib/scriptGmail";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return new Response("Só o master.", { status: 403 });
  const txt = SCRIPT_GMAIL.replace('"COLE_AQUI_O_TOKEN"', JSON.stringify(await tokenExterno()));
  return new Response(txt, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
