export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { usuarioMaster, negado } from "@/lib/fin";
import { formatarCnpj } from "@/lib/finNfSaida";
import { NATUREZAS, naturezaDe, blocoDaNatureza, incompleta, ehNfCancelada } from "@/lib/recebTipo";   // v1216

const up = (s) => (s === null || s === undefined || s === "" ? null : String(s).toUpperCase().trim());

// PATCH { usuarioId, campo, valor } → edita uma célula
export async function PATCH(req, { params }) {
  let b;
  try { b = await req.json(); } catch { return Response.json({ error: "Requisição inválida." }, { status: 400 }); }
  if (!(await usuarioMaster(b?.usuarioId))) return negado();

  const campos = ["data", "titulo", "valor", "nf", "nomePagador", "cnpj", "obs", "bloco", "tipoReceb"];
  if (!campos.includes(b.campo)) return Response.json({ error: "Campo inválido." }, { status: 400 });

  const data = { editado: true };
  if (b.campo === "valor") {
    const n = Number(String(b.valor).replace(/\./g, "").replace(",", "."));
    if (isNaN(n)) return Response.json({ error: "Valor inválido." }, { status: 400 });
    data.valor = n;
  } else if (b.campo === "data") {
    const t = String(b.valor || "").slice(0, 10);
    data.data = /^\d{4}-\d{2}-\d{2}$/.test(t) ? new Date(`${t}T00:00:00.000Z`) : null;
  } else if (b.campo === "cnpj") {
    data.cnpj = b.valor ? formatarCnpj(b.valor) : null;
  } else if (b.campo === "bloco") {
    data.bloco = ["CREDITO", "BOLETO", "CONFIRMAR"].includes(b.valor) ? b.valor : "CREDITO";
  } else if (b.campo === "tipoReceb") {   // v362
    const t = up(b.valor);
    data.tipoReceb = !t ? null : ["ENTRADA", "RESTANTE", "TOTAL"].includes(t) || /^\d+\/\d+$/.test(t) ? t : null;
  } else if (b.campo === "titulo") {   // v1216 — natureza: só as 4 opções
    const t = up(b.valor);
    data.titulo = NATUREZAS.includes(t) ? t : naturezaDe({ titulo: t });
  } else data[b.campo] = up(b.valor);
  if (b.campo === "nf") data.nfSugerida = false;   // v362 — mexeu na NF: deixa de ser sugestão

  const l = await prisma.finRecebimento.update({
    where: { id: Number(params.id) }, data,
    select: { id: true, bloco: true, data: true, titulo: true, valor: true, nf: true, nomePagador: true, cnpj: true, obs: true, tipoReceb: true, nfSugerida: true, origem: true, editado: true },
  }).catch(() => null);
  if (!l) return Response.json({ error: "Linha não encontrada." }, { status: 404 });
  // v1216 — conferida e completa: sai do "A confirmar" e vai para o lugar da natureza; mudou a natureza: muda o bloco
  const nat = naturezaDe(l);
  const bloco = l.bloco === "CONFIRMAR" ? (incompleta(l) || ehNfCancelada(l) ? "CONFIRMAR" : blocoDaNatureza(nat)) : b.campo === "titulo" ? blocoDaNatureza(nat) : l.bloco;
  if (bloco !== l.bloco || l.titulo !== nat) Object.assign(l, await prisma.finRecebimento.update({ where: { id: l.id }, data: { bloco, titulo: nat }, select: { bloco: true, titulo: true } }));
  return Response.json({ ok: true, linha: l });
}

// DELETE ?u=
export async function DELETE(req, { params }) {
  const sp = new URL(req.url).searchParams;
  const u = await usuarioMaster(sp.get("u"));
  if (!u) return negado();
  const { excluirRecebimentos } = await import("@/lib/finRecebimentos");   // v1523 — vai para a lixeira (30 dias)
  await excluirRecebimentos([params.id], u?.nome || null).catch(() => null);
  return Response.json({ ok: true });
}

// v1208 — GET ?u= → NFs sugeridas em tempo real para esta entrada · POST { usuarioId, nfs } → aplica
export async function GET(req, { params }) {
  const sp = new URL(req.url).searchParams;
  if (!(await usuarioMaster(sp.get("u")))) return negado();
  const { sugerirNfsLinha } = await import("@/lib/finRecebimentos");
  const r = await sugerirNfsLinha(params.id);
  return Response.json(r, { status: r.error ? 404 : 200 });
}
export async function POST(req, { params }) {
  const b = await req.json().catch(() => ({}));
  if (!(await usuarioMaster(b?.usuarioId))) return negado();
  const { aplicarNfs, expandirDesconto } = await import("@/lib/finRecebimentos");
  const r = b.desconto ? await expandirDesconto(params.id) : await aplicarNfs(params.id, b.nfs);
  return Response.json(r, { status: r.error ? 400 : 200 });
}
