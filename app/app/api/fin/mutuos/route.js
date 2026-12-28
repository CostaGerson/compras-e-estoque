// v1755 — Mútuos: painel, documentos, aditivos e encerramento (só master e diretoria)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioGerencial, negadoGerencial } from "@/lib/fin";
import { nomeU } from "@/lib/finTitulos";
import { painelMutuos, importarDrive, guardarDoc, anexarAssinado, aplicarAditivo, programarQuitacao, gerarMinuta, gerarConsolidacao, revisarJuros, desfazerConsolidacao, guardarComprovantes, temComprovantePrincipal, TIPOS_DOC, dUTC } from "@/lib/mutuos";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioGerencial(sp.get("u")))) return negadoGerencial();
  if (sp.get("texto")) return Response.json(await prisma.finContratoDoc.findUnique({ where: { id: Number(sp.get("texto")) || 0 }, select: { id: true, nome: true, texto: true } }) || {});
  if (sp.get("celular")) {   // v1792 — documento recebido do celular, esperando confirmação
    const d = await prisma.finComprovanteEnvio.findFirst({ where: { id: Number(sp.get("celular")) || 0, status: "MUTUO" }, select: { mime: true, conteudo: true } });
    if (!d) return Response.json({ error: "Documento não encontrado." }, { status: 404 });
    return new Response(Buffer.from(d.conteudo, "base64"), { headers: { "Content-Type": d.mime, "X-Content-Type-Options": "nosniff", "Content-Disposition": `inline; filename="documento.${d.mime === "application/pdf" ? "pdf" : "jpg"}"` } });
  }
  if (sp.get("revisar") === "juros") return Response.json(await revisarJuros());   // v1787
  // v1760 — ?zip=aditivos: todos os aditivos que faltam assinar, em PDF e Word
  if (sp.get("zip")) {
    const l = await prisma.finContratoDoc.findMany({ where: { tipo: { in: ["ADITIVO", "CONSOLIDACAO"] }, situacao: "MINUTA" }, select: { nome: true, conteudo: true, pdf: true }, orderBy: { nome: "asc" } });
    if (!l.length) return Response.json({ error: "Nenhum aditivo para assinar." }, { status: 404 });
    const { zipSync } = await import("fflate"), z = {};
    for (const d of l) { if (d.pdf) z[`PDF/${d.nome.replace(/\.docx$/i, "")}.pdf`] = new Uint8Array(Buffer.from(d.pdf, "base64")); z[`Word/${d.nome}`] = new Uint8Array(Buffer.from(d.conteudo, "base64")); }
    return new Response(Buffer.from(zipSync(z)), { headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="Aditivos para assinar.zip"' } });
  }
  if (sp.get("doc") && sp.get("pdf")) {
    const d = await prisma.finContratoDoc.findUnique({ where: { id: Number(sp.get("doc")) || 0 }, select: { nome: true, pdf: true } });
    if (!d?.pdf) return Response.json({ error: "PDF não encontrado." }, { status: 404 });
    const n = `${d.nome.replace(/\.docx$/i, "")}.pdf`;
    return new Response(Buffer.from(d.pdf, "base64"), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${sp.get("baixar") ? "attachment" : "inline"}; filename="${n.normalize("NFD").replace(/[^\x20-\x7E]|"/g, "")}"; filename*=UTF-8''${encodeURIComponent(n)}` } });
  }
  if (sp.get("doc")) {
    const d = await prisma.finContratoDoc.findUnique({ where: { id: Number(sp.get("doc")) || 0 }, select: { nome: true, mime: true, conteudo: true } });
    if (!d) return Response.json({ error: "Documento não encontrado." }, { status: 404 });
    const ver = /^(application\/pdf|image\/(png|jpeg))$/.test(d.mime || "") && !sp.get("baixar");
    return new Response(Buffer.from(d.conteudo, "base64"), { headers: { "Content-Type": d.mime || "application/octet-stream", "X-Content-Type-Options": "nosniff", "Content-Disposition": `${ver ? "inline" : "attachment"}; filename="${d.nome.normalize("NFD").replace(/[^\x20-\x7E]|"/g, "")}"; filename*=UTF-8''${encodeURIComponent(d.nome)}` } });
  }
  return Response.json(await painelMutuos());
}

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioGerencial(b.usuarioId);
  if (!u) return negadoGerencial();
  const quem = nomeU(u), resp = (r) => Response.json(r, { status: r?.error ? 400 : 200 });
  const bufDe = () => Buffer.from(String(b.conteudo || ""), "base64");
  try {
    if (b.acao === "confirmarCel") return resp(await (await import("@/lib/mutuosCel")).confirmarDocCel(b, quem));   // v1792
    if (b.acao === "rejeitarCel") return resp(await (await import("@/lib/mutuosCel")).rejeitarDocCel(b.id));
    if (b.acao === "drive") return resp(await importarDrive(b.link, quem));
    if (b.acao === "assinado") return resp(await anexarAssinado({ minutaId: b.minutaId, nome: b.nome, buf: bufDe(), dataDoc: b.dataDoc, comprovantes: b.comprovantes }, quem));
    // v1786 — vários mútuos do mesmo credor em um só
    if (b.acao === "consolidar") return resp(await gerarConsolidacao({ contratoIds: b.contratoIds, novoVencimento: b.novoVencimento, data: b.data }, quem));
    if (b.acao === "desfazerConsolidacao") return resp(await desfazerConsolidacao(b.docId));
    // v1788 — comprovante de pagamento de juros ou do principal, anexado ao mútuo
    if (b.acao === "comprovante") return resp(await guardarComprovantes({ contratoId: Number(b.contratoId) || null, comprovantes: b.comprovantes, dataDoc: b.dataDoc, finalidade: b.finalidade || null, tituloId: Number(b.tituloId) || null, avulso: true }, quem));
    if (b.acao === "anexar") {
      if (b.tipo === "COMPROVANTE") return resp({ error: "Use \"Anexar comprovante\" e informe se é de juros ou do principal." });
      if (!TIPOS_DOC[b.tipo]) return resp({ error: "Escolha o tipo do documento." });
      if (b.tipo === "CONSOLIDACAO") return resp({ error: "Gere o termo de consolidação e use \"Anexar assinado\"." });
      if (b.novoVencimento && !dUTC(b.novoVencimento)) return resp({ error: "Data inválida." });
      if (b.tipo === "QUITACAO") { if (!b.conteudo) return resp({ error: "Arquivo vazio." }); const k = await guardarComprovantes({ contratoId: Number(b.contratoId) || null, comprovantes: b.comprovantes, dataDoc: b.dataDoc }, quem); if (k.error) return resp(k); }
      const r = await guardarDoc({ contratoId: Number(b.contratoId) || null, tipo: b.tipo, nome: b.nome, buf: bufDe(), dataDoc: b.dataDoc, novoVencimento: b.tipo === "ADITIVO" ? b.novoVencimento : null, observacao: b.observacao || null }, quem);
      if (r.id && b.tipo === "ADITIVO") r.aplicado = await aplicarAditivo(r.id);
      return resp(r);
    }
    if (b.acao === "editarDoc") {
      const d = {};
      const at = await prisma.finContratoDoc.findUnique({ where: { id: Number(b.id) || 0 }, select: { tipo: true, situacao: true, contratoId: true } });
      const tipoN = TIPOS_DOC[b.tipo] ? b.tipo : at?.tipo, sitN = b.situacao || at?.situacao;
      if (sitN === "ASSINADO" && (tipoN !== at?.tipo || sitN !== at?.situacao)) {
        if (tipoN === "CONSOLIDACAO") return resp({ error: "Use \"Anexar assinado\" no termo de consolidação." });
        if (tipoN === "QUITACAO" && !(await temComprovantePrincipal(at?.contratoId))) return resp({ error: "Anexe antes o comprovante de pagamento." });
      }
      if ("contratoId" in b) d.contratoId = Number(b.contratoId) || null;
      if (["ASSINADO", "MINUTA", "SUBSTITUIDA"].includes(b.situacao)) d.situacao = b.situacao;
      if (TIPOS_DOC[b.tipo]) d.tipo = b.tipo;
      if ("dataDoc" in b) d.dataDoc = dUTC(b.dataDoc);
      if ("novoVencimento" in b) d.novoVencimento = dUTC(b.novoVencimento);
      if ("observacao" in b) d.observacao = b.observacao ? String(b.observacao).slice(0, 1000) : null;
      await prisma.finContratoDoc.update({ where: { id: Number(b.id) || 0 }, data: d });
      return resp({ ok: true });
    }
    if (b.acao === "excluirDoc") { await prisma.finContratoDoc.delete({ where: { id: Number(b.id) || 0 } }); return resp({ ok: true }); }
    // v1789 — observação resolvida: sai da tela e fica no histórico (partes.obsResolvidas)
    if (b.acao === "resolverObs") {
      const c = await prisma.finContrato.findUnique({ where: { id: Number(b.contratoId) || 0 }, select: { id: true, tipo: true, observacao: true, partes: true } });
      if (c?.tipo !== "MUTUO" || !c.observacao) return resp({ error: "Observação não encontrada." });
      await prisma.finContrato.update({ where: { id: c.id }, data: { observacao: null, partes: { ...(c.partes || {}), obsResolvidas: [...(c.partes?.obsResolvidas || []), { texto: c.observacao, por: quem, em: new Date().toISOString() }] } } });
      return resp({ ok: true });
    }
    if (b.acao === "partes") { await prisma.finContrato.update({ where: { id: Number(b.contratoId) || 0 }, data: { partes: b.partes || {} } }); return resp({ ok: true }); }
    if (b.acao === "minuta") return resp(await gerarMinuta({ contratoId: b.contratoId, tipo: b.tipo === "QUITACAO" ? "QUITACAO" : "ADITIVO", novoVencimento: b.novoVencimento, data: b.data, ressalva: b.ressalva }, quem));
    if (b.acao === "quitacao") return resp(await programarQuitacao({ contratoIds: b.contratoIds, tituloId: b.tituloId }, quem));
    return resp({ error: "Ação inválida." });
  } catch (e) { console.log("fin/mutuos:", e.message); return Response.json({ error: e.message.slice(0, 300) }, { status: 500 }); }
}
