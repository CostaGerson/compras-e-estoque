export const dynamic = "force-dynamic";
// v1446 — sugestão #118: NFs emitidas contra a Meridian (Distribuição DF-e)
//   GET ?u=            → lista as que ainda não foram importadas nem ignoradas (consulta a SEFAZ 1x por dia, sozinho)
//   POST { usuarioId, acao: buscar | importar | ignorar, id }
import { usuarioMaster, usuarioSoMaster, soMaster, negado } from "@/lib/fin";
import { buscarNovas, buscarCtes, listarDist, xmlParaImportar, ignorar, rejeitar, buscarPorChave } from "@/lib/nfeDistribuicao";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  const busca = await buscarNovas("MERIDIAN").catch((e) => ({ ok: false, erro: e.message }));
  await buscarCtes("MERIDIAN").catch((e) => console.log("dfe/cte:", e.message));   // v1559
  return Response.json({ ...(await listarDist("MERIDIAN")), busca });
}

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioSoMaster(b.usuarioId, "nfEntrada", "contasPagar", "contasReceber", "faturamento");
  if (!u) return soMaster();
  try {
    if (b.acao === "buscar") { const cte = await buscarCtes("MERIDIAN", { forcar: true }).catch((e) => ({ ok: false, erro: e.message })); return Response.json({ busca: await buscarNovas("MERIDIAN", { forcar: true }), cte, ...(await listarDist("MERIDIAN")) }); }
    if (b.acao === "chave") { const r = await buscarPorChave("MERIDIAN", b.chave); return Response.json({ ...r, ...(await listarDist("MERIDIAN")) }, { status: r.error ? 400 : 200 }); }   // v1611
    if (b.acao === "importar") return Response.json(await xmlParaImportar(b.id));
    if (b.acao === "ignorar") return Response.json(await ignorar(b.id));
    if (b.acao === "rejeitar") { const r = await rejeitar(b.id, { tipo: b.tipo, justificativa: b.justificativa, quem: u.nome }); return Response.json(r, { status: r.error ? 400 : 200 }); }   // v1524
  } catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  return Response.json({ error: "Ação inválida." }, { status: 400 });
}
