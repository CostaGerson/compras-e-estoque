export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioAtivo, anexar, detalhe } from "@/lib/tarefas";
import { ehMaster } from "@/lib/acesso";
import { zipSync } from "fflate";
import { respostaAnexo, tokenDe, driveDe, lerBase64, DIR, garantirDiscoTarefa } from "@/lib/arquivos";   // v872 — arquivo grande (e-mail) fica em disco
import { readFile } from "fs/promises";
import path from "path";
const bytes = async (c) => (tokenDe(c) ? new Uint8Array(await readFile(path.join(DIR, `${tokenDe(c)}.bin`))) : driveDe(c) ? new Uint8Array(Buffer.from((await lerBase64(c)) || "", "base64")) : new Uint8Array(Buffer.from(c, "base64")));   // v1003 — Google Drive

// GET ?u=&arquivo=id → baixa o arquivo (quem vê a demanda)
export async function GET(req, { params }) {
  const sp = new URL(req.url).searchParams;
  const u = await usuarioAtivo(sp.get("u"));
  if (!u || !(await detalhe(params.id, u))) return new Response("Sem acesso.", { status: 403 });
  // v788 — sugestão #69: ?zip=1[&ids=1,2,3] baixa todos (ou os escolhidos) num .zip
  if (sp.get("zip")) {
    const ids = String(sp.get("ids") || "").split(",").map(Number).filter(Boolean);
    await garantirDiscoTarefa(ids.length ? { ids } : { tarefaId: Number(params.id) });   // v1038 — nunca traz base64 grande do banco
    const l = await prisma.tarefaArquivo.findMany({ where: { tarefaId: Number(params.id), ...(ids.length ? { id: { in: ids } } : {}) }, orderBy: { id: "asc" } });
    if (!l.length) return new Response("Nenhum arquivo.", { status: 404 });
    const usados = {}, arqs = {};
    for (const x of l) {
      let n = String(x.nome || `arquivo-${x.id}`).replace(/[\\/:*?"<>|]/g, "_");
      if (usados[n.toLowerCase()]) { const i = n.lastIndexOf("."); n = i > 0 ? `${n.slice(0, i)} (${x.id})${n.slice(i)}` : `${n} (${x.id})`; }
      usados[n.toLowerCase()] = 1;
      arqs[n] = [await bytes(x.conteudo), { level: 0 }];
    }
    const nomeZip = `demanda-${Number(params.id)}-arquivos.zip`;
    return new Response(Buffer.from(zipSync(arqs)), { headers: { "Cache-Control": "no-store", "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${nomeZip}"` } });
  }
  await garantirDiscoTarefa({ ids: [Number(sp.get("arquivo")) || 0] });   // v1038
  const a = await prisma.tarefaArquivo.findFirst({ where: { id: Number(sp.get("arquivo")) || 0, tarefaId: Number(params.id) } });
  if (!a) return new Response("Não encontrado.", { status: 404 });
  // v919 — ?prev=1: imagem grande vem em prévia leve (o navegador não abre PNG de 24.000 px); o original segue sem o prev
  if (sp.get("prev")) {
    const { precisaPrevia, previa } = await import("@/lib/imgPrevia");
    if (precisaPrevia(a.mime, a.nome, a.tamanho)) {
      try {
        const out = await previa(`tarefaArquivo|${a.id}|${a.tamanho}`, () => bytes(a.conteudo));
        return new Response(out, { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=86400", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(String(a.nome || "imagem").replace(/\.[^.]+$/, "") + ".webp")}` } });
      } catch (e) { console.log("prévia:", e.message); }
    }
  }
  return respostaAnexo(a.conteudo, { nome: a.nome, mime: a.mime });
}

// POST { usuarioId, nome, mime, conteudo }
export async function POST(req, { params }) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioAtivo(b.usuarioId);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  { const { bloqueioColab } = await import("@/lib/tarefaColaboracao"); const bl = await bloqueioColab(params.id); if (bl) return Response.json({ error: bl }, { status: 400 }); }   // v1204
  const r = await anexar(params.id, b, u);
  return Response.json(r, { status: r.error ? 400 : 200 });
}

// DELETE { usuarioId, arquivoId } → quem anexou, quem criou a demanda ou o master
export async function DELETE(req, { params }) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioAtivo(b.usuarioId);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  const a = await prisma.tarefaArquivo.findFirst({ where: { id: Number(b.arquivoId) || 0, tarefaId: Number(params.id) }, select: { id: true, criadoPorNome: true, tarefa: { select: { criadoPorId: true } } } });   // v1038 — sem o conteúdo
  if (!a) return Response.json({ ok: true });
  { const { bloqueioColab } = await import("@/lib/tarefaColaboracao"); const bl = await bloqueioColab(params.id); if (bl && !ehMaster(u)) return Response.json({ error: bl }, { status: 400 }); }   // v1204
  const quem = [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase();
  if (!(ehMaster(u) || a.tarefa.criadoPorId === u.id || a.criadoPorNome === quem)) return Response.json({ error: "Só quem anexou, quem criou a demanda ou o master excluem." }, { status: 403 });
  await prisma.tarefaArquivo.delete({ where: { id: a.id } });
  return Response.json({ ok: true });
}

// v1470 — PATCH { usuarioId, arquivoId, aplicacao } → arte de personalização a que o arquivo se refere
export async function PATCH(req, { params }) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioAtivo(b.usuarioId);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  if (!(await detalhe(params.id, u))) return Response.json({ error: "Sem acesso a esta demanda." }, { status: 403 });
  const { definirArteDoArquivo } = await import("@/lib/tarefaArte");
  const r = await definirArteDoArquivo(params.id, b.arquivoId, b.aplicacao || null);
  return Response.json(r, { status: r.error ? 400 : 200 });
}
