// v1283 — confere e-mails na hora do cadastro (formato + domínio que recebe e-mail)
import { NextResponse } from "next/server";
import { validarEmails } from "@/lib/nfEnvioCliente";
export const dynamic = "force-dynamic";
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const erros = await validarEmails(Array.isArray(b.emails) ? b.emails : [String(b.emails || "")]);
  return NextResponse.json({ ok: !erros.length, erros });
}
