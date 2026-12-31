export const dynamic = "force-dynamic";
import { usuarioRH, negadoRH, calendario } from "@/lib/rh";
import { mesAtual } from "@/lib/finTitulos";

// v1816 — GET ?u=&comp=AAAA-MM → obrigações do mês com documentos, comprovantes e situação + demais comprovantes pagos no mês
const INICIO = "2026-10";   // primeiro mês com o RH no sistema
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioRH(sp.get("u")))) return negadoRH();
  const atual = mesAtual(), q = sp.get("comp") || "";
  const comp = /^\d{4}-(0[1-9]|1[0-2])$/.test(q) ? (q < INICIO ? INICIO : q > atual ? atual : q) : atual;
  return Response.json({ ...(await calendario(comp)), atual, inicio: INICIO });
}
