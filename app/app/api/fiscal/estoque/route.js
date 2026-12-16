// v619 — entrada no estoque das NFs de compra (parametrização: nome da NF → artigo interno)
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { itensParaParametrizar, darEntrada, pendentesEstoque, volumesDaNf, salvarVolumes, sugestoesCatalogo } from "@/lib/nfEstoque";

const usuario = async (id) => { const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 }, select: { id: true, nome: true, sobrenome: true, ativo: true } }); return u?.ativo ? u : null; };
const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();

// GET ?u=&id= → itens da NF com a sugestão · GET ?u= → NFs pendentes
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuario(sp.get("u")))) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  try {
    if (sp.get("catalogo")) return Response.json({ itens: await sugestoesCatalogo({ fornecedorId: sp.get("fornecedorId"), texto: sp.get("q") || "", cor: sp.get("cor") || "", limite: 25, todosFornecedores: sp.get("todos") === "1" }) });   // v1157
    if (sp.get("volumes")) return Response.json(await volumesDaNf(sp.get("volumes")));   // v620
    if (sp.get("id")) return Response.json(await itensParaParametrizar(sp.get("id")));
    return Response.json({ pendentes: await pendentesEstoque() });
  } catch (e) { return Response.json({ error: e.message }, { status: 400 }); }
}
// POST { usuarioId, id, itens: [{ idx, dados }], dispensar } → dá entrada no estoque
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuario(b.usuarioId);
  if (!u) return Response.json({ error: "Usuário inválido." }, { status: 403 });
  try {
    if (b.acao === "ignorar") {   // v1695 — NF que não precisa entrar no estoque (ex.: coberta pelo inventário, serviço, uso e consumo)
      const { prisma } = await import("@/lib/prisma");
      const n = await prisma.fiscalNota.findUnique({ where: { id: Number(b.id) || 0 }, select: { id: true, numero: true, obsNf: true } });
      if (!n) return Response.json({ error: "NF não encontrada." }, { status: 400 });
      const txt = `ESTOQUE IGNORADO POR ${nomeU(u)} EM ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}${b.motivo ? ` · ${String(b.motivo).toUpperCase().slice(0, 150)}` : ""}`;
      await prisma.fiscalNota.update({ where: { id: n.id }, data: { estoqueStatus: "IGNORADO", estoqueEm: new Date(), estoquePorNome: nomeU(u), obsNf: [n.obsNf, txt].filter(Boolean).join(" · ").slice(0, 1000) } });
      return Response.json({ ok: true });
    }
    if (b.acao === "volumes") return Response.json(await salvarVolumes(b.id, Array.isArray(b.etiquetas) ? b.etiquetas : [], nomeU(u)));   // v620
    const r = await darEntrada(b.id, { itens: b.itens, dispensar: !!b.dispensar, quem: nomeU(u), quemId: u.id });
    return Response.json(r, { status: r.error ? 400 : 200 });
  } catch (e) { console.log("fiscal/estoque:", e); return Response.json({ error: e.message }, { status: 500 }); }
}
