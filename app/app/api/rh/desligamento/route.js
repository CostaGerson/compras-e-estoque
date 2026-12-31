export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { usuarioRHCompleto, negadoRH } from "@/lib/rh";
import { analisarArquivos, desligar, anexar, cancelarDesligamento, afastar, reativar, processosDe, mesTxt, verificarDesligamentos } from "@/lib/rhDesligamento";

// v1815 — desligamento, afastamento e reativação (ficha do carômetro)
// GET ?u=&pessoaId= → processos do funcionário, com a situação das contas
export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioRHCompleto(sp.get("u")))) return negadoRH();
  await verificarDesligamentos().catch(() => 0);
  return Response.json({ processos: await processosDe(String(sp.get("pessoaId") || "")) });
}

// POST { usuarioId, acao: "analisar", pessoaId, data, arquivos: [{ nome, mime, conteudo }] } → o que cada arquivo é, valor, vencimento, FGTS em aberto e o desconto nas contas mensais
// POST { usuarioId, acao: "desligar", pessoaId, data, forma: PEDIDO | EMPRESA | JUSTA_CAUSA, motivo, arquivos, previsao: { trct, fgts }, semFgts, atrasoDispensa? }
// POST { usuarioId, acao: "anexar", pessoaId, arquivos, semFgts } → documentos do desligamento em andamento
// POST { usuarioId, acao: "cancelar", pessoaId, justificativa } → desfaz o desligamento em andamento
// POST { usuarioId, acao: "afastar", pessoaId, data, motivo, arquivos }
// POST { usuarioId, acao: "reativar", pessoaId, justificativa, arquivos } → afastado que volta ou desligado readmitido
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioRHCompleto(b.usuarioId);
  if (!u) return negadoRH();
  try {
    if (b.acao === "analisar") {
      const r = await analisarArquivos(b.pessoaId, b.arquivos || [], { data: b.data });
      return Response.json(r.error ? r : { itens: r.itens, temTrct: !!r.trct, temFgts: !!r.fgts, abertos: r.abertos.map(mesTxt), abatimentos: r.plano.map((x) => ({ ...x, mes: mesTxt(x.mes) })) }, { status: r.error ? 400 : 200 });
    }
    const f = { desligar, anexar, cancelar: cancelarDesligamento, afastar, reativar }[b.acao];
    if (!f) return Response.json({ error: "Ação inválida." }, { status: 400 });
    const r = await f(b, u);
    return Response.json(r, { status: r.error ? 400 : 200 });
  } catch (e) { return Response.json({ error: e.message || "Erro na operação." }, { status: 400 }); }
}
