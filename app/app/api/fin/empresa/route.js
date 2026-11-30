// v1241 — Financeiro da NORT e da loja física dentro do Contas a pagar e receber da Meridian (seletor MERIDIAN / NORT / LOJA).
//   Mesmas contas do Portal NORT (PortalFinTitulo), separadas por empresa. Formas: PIX, cartão e dinheiro.
//   GET ?u=&empresa=NORT|LOJA&tipo=PAGAR|RECEBER&de=&ate= · ?contas=1 · ?aguardando=1 (pedidos esperando a entrada)
//   POST { u, empresa, acao: "salvar", titulo } | { u, empresa, acao: "baixar"|"estornar"|"excluir", id, data?, valor? }
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioMaster, negado } from "@/lib/fin";
import { listarTitulos, salvarTitulo, acaoTitulo, listarContas, clienteNortRow, EMPRESAS, FORMAS_SIMPLES } from "@/lib/portalFin";

const resp = (x) => Response.json(x, { status: x?.error ? 400 : 200 });
async function ctx(uid, empresa) {
  const u = await usuarioMaster(uid);
  if (!u) return { neg: true };
  const cliente = await clienteNortRow();
  if (!cliente) return { error: "Cliente NORT SPORTS não cadastrado: cadastre-o em Clientes para usar o financeiro NORT/LOJA." };
  return { u, cliente, empresa: EMPRESAS.includes(empresa) ? empresa : "NORT" };
}

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  const c = await ctx(q.get("u"), q.get("empresa"));
  if (c.neg) return negado();
  if (c.error) return resp(c);
  try {
    if (q.get("contas")) return resp({ contas: await listarContas(c.cliente.id), formas: FORMAS_SIMPLES });
    if (q.get("aguardando")) {
      const pps = await prisma.pp.findMany({ where: { status: "AGUARDANDO_ENTRADA", efetivadoEm: null, canalVenda: c.empresa === "LOJA" ? "LOJA" : { not: "LOJA" } },
        select: { id: true, numero: true, clienteNome: true, updatedAt: true }, orderBy: { updatedAt: "desc" } });
      return resp({ pedidos: pps });
    }
    return resp(await listarTitulos(c.cliente, { tipo: q.get("tipo"), de: q.get("de"), ate: q.get("ate"), empresa: c.empresa }));
  } catch (e) { console.log("fin/empresa:", e.message); return Response.json({ error: e.message }, { status: 500 }); }
}

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const c = await ctx(b.u, b.empresa);
  if (c.neg) return negado();
  if (c.error) return resp(c);
  try {
    if (b.acao === "salvar") {
      const t = b.titulo || {};
      if (t.formaPagamento && !FORMAS_SIMPLES.includes(t.formaPagamento)) return resp({ error: "Forma de pagamento: PIX, cartão ou dinheiro." });
      return resp(await salvarTitulo(c.cliente, t, c.u, { empresa: c.empresa }));
    }
    if (["baixar", "estornar", "excluir"].includes(b.acao)) return resp(await acaoTitulo(c.cliente, { id: b.id, acao: b.acao.toUpperCase(), data: b.data, valor: b.valor, empresa: c.empresa }, c.u));
    return Response.json({ error: "Ação inválida." }, { status: 400 });
  } catch (e) { console.log("fin/empresa:", e.message); return Response.json({ error: e.message }, { status: 500 }); }
}
