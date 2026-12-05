export const runtime = "nodejs";
export const dynamic = "force-dynamic";
import { negado } from "@/lib/fin";
import { usuarioDocs } from "@/lib/rh";
import { processarPdf, processarRetorno } from "@/lib/finMultipag";

const quemE = (u) => [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase();

// v1437 — Multipag Bradesco (salários em conta-salário)
// POST { usuarioId, aplicar?: bool, arquivos: [{ nome, conteudo (base64) }] }
//   PDF do lote  → separa o comprovante de cada funcionário, baixa a conta dele e anexa
//   .RET (CNAB 240) → anexa o retorno na conta de cada funcionário e marca o retorno do banco
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioDocs(b.usuarioId);
  if (!u) return negado();
  const arquivos = Array.isArray(b.arquivos) ? b.arquivos.filter((a) => a?.nome && a?.conteudo) : [];
  if (!arquivos.length) return Response.json({ error: "Envie o PDF do Multipag ou o retorno (.RET)." }, { status: 400 });
  const res = [];
  for (const a of arquivos) {
    try {
      const r = /\.pdf$/i.test(a.nome) ? await processarPdf(a, { aplicar: !!b.aplicar, quem: quemE(u) }) : await processarRetorno(a, { aplicar: !!b.aplicar, quem: quemE(u) });
      res.push(r.ok ? r : { arquivo: a.nome, erro: r.erro });
    } catch (e) { res.push({ arquivo: a.nome, erro: e.message || "Não consegui ler o arquivo." }); }
  }
  return Response.json({ resultados: res });
}
