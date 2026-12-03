// v1383 — Contabilidade da NORT (Financeiro › Contas › NORT › Contabilidade)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioMaster, negado, competenciaValida } from "@/lib/fin";
import * as N from "@/lib/nortContab";

const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  const c = sp.get("competencia");
  if (!competenciaValida(c)) return Response.json({ error: "Competência inválida." }, { status: 400 });
  if (sp.get("zip")) { const z = await N.pacoteZip(c); return new Response(z.buf, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${z.nome}"` } }); }
  if (sp.get("xlsx")) { const b = await N.relatorioXlsx(c); return new Response(b, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="RELATORIO NFS NORT ${N.mesAno(c)}.xlsx"` } }); }
  if (sp.get("doc")) {
    const d = await prisma.nortContabDoc.findUnique({ where: { id: Number(sp.get("doc")) || 0 } });
    if (!d) return Response.json({ error: "Arquivo não encontrado." }, { status: 404 });
    return new Response(Buffer.from(d.conteudo, "base64"), { headers: { "Content-Type": d.formato === "PDF" ? "application/pdf" : "application/octet-stream", "Content-Disposition": `${d.formato === "PDF" ? "inline" : "attachment"}; filename="${encodeURIComponent(d.nome)}"` } });
  }
  return Response.json(await N.painel(c));
}

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioMaster(b.usuarioId);
  if (!u) return negado();
  if (b.acao === "contato") return Response.json({ ok: true, contato: await N.salvarContato(b.contato || {}) });
  if (!competenciaValida(b.competencia)) return Response.json({ error: "Competência inválida." }, { status: 400 });
  if (b.acao === "enviar") { try { const r = await N.enviarPacote(b.competencia, b, nomeU(u)); return Response.json(r, { status: r.error ? 400 : 200 }); } catch (e) { return Response.json({ error: e.message }, { status: 500 }); } }
  if (!b.conteudo) return Response.json({ error: "Arquivo vazio." }, { status: 400 });
  const r = await N.gravarDoc(b, nomeU(u));
  return Response.json(r, { status: r.error ? 400 : 200 });
}

export async function DELETE(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  await prisma.nortContabDoc.delete({ where: { id: Number(sp.get("id")) || 0 } }).catch(() => null);
  return Response.json({ ok: true });
}
