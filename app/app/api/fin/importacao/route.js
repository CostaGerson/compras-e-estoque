export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { garantirTipos, usuarioMaster, negado, competenciaValida, provarArquivo } from "@/lib/fin";

// GET ?u=<usuarioId>&competencia=AAAA-MM → cards do mês
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  const competencia = sp.get("competencia");
  if (!competenciaValida(competencia)) return Response.json({ error: "Competência inválida." }, { status: 400 });

  await garantirTipos();
  try { await (await import("@/lib/rhLancamentos")).sincronizarIfoodImplantacao(competencia); } catch (e) { console.log("ifood/implantação:", e.message); }   // v1454 — recargas do iFood enviadas pelo RH
  const [tipos, arquivos, justificativas] = await Promise.all([
    prisma.finDocTipo.findMany({ where: { ativo: true }, orderBy: { ordem: "asc" } }),
    prisma.finArquivo.findMany({
      where: { competencia, parcial: false },   // v172 — parciais não contam como o documento do mês
      orderBy: { createdAt: "asc" },
      select: { id: true, tipoId: true, nome: true, tamanho: true, senhaPdf: true, enviadoPorNome: true, createdAt: true, processado: true, prova: true },
    }),
    prisma.finJustificativa.findMany({ where: { competencia } }),
  ]);
  // OFX já enviado para a contabilidade (slot ao lado do PDF nos cards de extrato)
  const ofx = await prisma.finContabDoc.findMany({
    where: { competencia, categoria: "EXTRATO", formato: "OFX" },
    select: { id: true, tipoId: true, nome: true, tamanho: true, createdAt: true },
  }).catch(() => []);
  // arquivos lidos antes da prova real existir: confere agora (uma vez só)
  for (const a of arquivos) if (a.prova == null) a.prova = await provarArquivo(a.id);
  // v784 — segunda conferência: cada lançamento do documento está na DRE do mês com o sinal certo
  const { conferirComDre } = await import("@/lib/finConfereDre");
  for (const a of arquivos) { try { a.dre = await conferirComDre(a.id); } catch (e) { a.dre = { ok: false, msg: `Erro na conferência com a DRE: ${e.message}` }; } }
  const { parciaisDoMes } = await import("@/lib/finParciais");
  const parciais = await parciaisDoMes(competencia).catch(() => []);
  return Response.json({
    parciais,
    tipos,
    arquivos: arquivos.map(({ senhaPdf, ...a }) => ({ ...a, protegido: !!senhaPdf })),
    justificativas,
    ofx,
  });
}
