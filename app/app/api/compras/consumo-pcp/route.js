// v1354 — consumo do banco do PCP guardado por produto, para a FPP: GET ?fppId=&clienteId=&item=&artigo= · POST { id, quem } (visto do vendedor)
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { consumosParaFpp } from "@/lib/consumoPcp";

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  // v1615 — sugestão de consumo para a FPP (botão ao lado do consumo, com "alterar parâmetros")
  if (q.get("sugerir")) {
    const { sugerirConsumo } = await import("@/lib/consumoPcp");
    const grade = String(q.get("grade") || "").split(",").map((x) => { const [tam, qtd] = x.split(":"); return { tam: String(tam || "").trim().toUpperCase(), qtd: Number(qtd) || 0 }; }).filter((x) => x.tam && x.qtd > 0);
    const r = await sugerirConsumo({ item: q.get("item"), tipo: q.get("tipo") === "PLANO" ? "PLANO" : "MALHA", largura: Number(String(q.get("largura") || "").replace(",", ".")) || null,
      rendimento: Number(String(q.get("rendimento") || "").replace(",", ".")) || null, gramatura: Number(String(q.get("gramatura") || "").replace(",", ".")) || null, tipoMalha: q.get("tipoMalha"), grade }).catch((e) => ({ error: e.message }));
    return Response.json(r);
  }
  // v1614 — explorar o banco de consumo do PCP: modelagens usadas nos itens de pedido cujo nome casa com ?explorar= (regex), com as referências de cada uma
  if (q.get("explorar")) {
    const { usuarioAtivoFin } = await import("@/lib/fin");
    if (!(await usuarioAtivoFin(q.get("u")))) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { referencias, normModelagem } = await import("@/lib/consumoPcp");
    let re; try { re = new RegExp(q.get("explorar"), "i"); } catch { return Response.json({ error: "Expressão inválida." }, { status: 400 }); }
    const peds = await prisma.pedidoVenda.findMany({ select: { numero: true, cliente: true, emissao: true, itens: true }, orderBy: { emissao: "desc" }, take: 4000 });
    const mod = {};
    for (const p of peds) for (const it of Array.isArray(p.itens) ? p.itens : []) {
      if (!re.test(String(it?.descricao || ""))) continue;
      const m = normModelagem((it.parametros || []).find((x) => /^MODELAGEM$/i.test(String(x?.t || "").trim()))?.v);
      if (!m) continue;
      const tec = (it.parametros || []).filter((x) => /TECIDO|MALHA|ARTIGO/i.test(String(x?.t || ""))).map((x) => `${x.t}: ${x.v}`).join(" · ");
      const o = (mod[m] ||= { modelagem: m, itens: 0, exemplos: [] });
      o.itens++; if (o.exemplos.length < 4) o.exemplos.push({ pedido: p.numero, cliente: p.cliente, descricao: it.descricao, fppId: it.fppId || null, tecido: tec || null });
    }
    const lista = Object.values(mod).sort((x, y) => y.itens - x.itens).slice(0, Number(q.get("limite")) || 30);
    for (const o of lista) o.referencias = await referencias(o.modelagem).catch((e) => ({ erro: e.message }));
    return Response.json({ pedidosLidos: peds.length, modelagens: lista });
  }
  const l = await consumosParaFpp({ fppId: q.get("fppId"), clienteId: q.get("clienteId"), item: q.get("item"), artigo: q.get("artigo") }).catch(() => []);
  return Response.json(l.map((x) => ({ ...x, largura: Number(x.largura), mPorPeca: Number(x.mPorPeca), rendimento: x.rendimento != null ? Number(x.rendimento) : null,
    consumoPorPeca: Number(x.consumoPorPeca), consumoFpp: x.consumoFpp != null ? Number(x.consumoFpp) : null })));
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  await prisma.produtoConsumo.update({ where: { id: Number(b.id) }, data: { vistoPor: String(b.quem || "").toUpperCase() || null, vistoEm: new Date() } }).catch(() => null);
  return Response.json({ ok: true });
}
