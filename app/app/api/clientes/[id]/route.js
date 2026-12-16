import { NextResponse } from "next/server";
import { prisma } from "../../../../lib/prisma";

export const dynamic = "force-dynamic";

const soDig = (v) => String(v || "").replace(/\D/g, "");
const up = (v) => (v == null || String(v).trim() === "" ? null : String(v).trim().toUpperCase());

// v1606 — portal próprio de antecipação: juros % a.m. (null = não tem portal)
const taxaPortal = (b) => { if (b.portalAntecipacaoTaxa === undefined) return undefined; if (b.portalAntecipacaoTaxa === null || b.portalAntecipacaoTaxa === false) return null;
  const x = parseFloat(String(b.portalAntecipacaoTaxa).replace(",", ".")); return isFinite(x) && x > 0 && x < 50 ? Math.round(x * 10000) / 10000 : null; };
const CAMPOS = ["nomeFantasia", "inscricaoEstadual", "inscricaoMunicipal", "logradouro", "numero", "complemento", "bairro", "municipio", "uf", "cep", "preposto", "telefones", "emailNf", "obs"];

export async function PATCH(req, { params }) {
  const id = Number(params.id);
  const b = await req.json();
  const data = {};
  if (b.razaoSocial !== undefined) data.razaoSocial = up(b.razaoSocial) || "";
  if (b.cnpj !== undefined) {
    const cnpj = soDig(b.cnpj) || null;   // v1674 — CNPJ não é obrigatório (cliente sem CNPJ, ex.: pessoa física / loja)
    if (cnpj) { const outro = await prisma.cliente.findUnique({ where: { cnpj } });
      if (outro && outro.id !== id) return NextResponse.json({ error: "Outro cliente já usa este CNPJ." }, { status: 400 }); }
    data.cnpj = cnpj;
  }
  for (const c of CAMPOS) {
    if (b[c] === undefined) continue;
    if (c === "cep") data[c] = soDig(b[c]) || null;
    else if (c === "emailNf") data[c] = (await import("@/lib/nfEnvioCliente")).juntarEmails([String(b[c] || "")]);   // v1283 — vários e-mails ("; ")
    else if (c === "telefones" || c === "preposto" || c === "obs") data[c] = b[c] ? String(b[c]).trim() : null;
    else data[c] = up(b[c]);
  }
  if (b.aceitaAntecipacao !== undefined) data.aceitaAntecipacao = b.aceitaAntecipacao === null || b.aceitaAntecipacao === "" ? null : !!b.aceitaAntecipacao;   // v1147 · v1149
  if (b.vendedor !== undefined) data.vendedor = String(b.vendedor || "").trim().toUpperCase() || null;   // v1148
  if (b.portalAntecipacaoTaxa !== undefined) data.portalAntecipacaoTaxa = taxaPortal(b);   // v1606
  if (b.fechamento !== undefined) data.fechamento = limparFechamento(b.fechamento);   // v1319
  if (data.emailNf) { const er = await (await import("@/lib/nfEnvioCliente")).validarEmails(data.emailNf); if (er.length) return NextResponse.json({ error: `E-mail inválido: ${er.join(" · ")}` }, { status: 400 }); }   // v1283
  const cli = await prisma.cliente.update({ where: { id }, data });
  if (b.vendedor !== undefined) await (await import("@/lib/clientePendencias")).avisarPendenciasCliente(cli, b.usuarioId);   // v1148
  return NextResponse.json(cli);
}

export async function DELETE(_req, { params }) {
  const id = Number(params.id);
  await prisma.cliente.delete({ where: { id } }); // ClienteNota tem cascade
  return NextResponse.json({ ok: true });
}

// v1319 — fechamento mensal: limpa o que veio da tela
function limparFechamento(x) {
  if (!x || typeof x !== "object" || !x.ativo) return x && typeof x === "object" ? { ...x, ativo: false } : null;
  const d = (v) => Math.max(1, Math.min(31, Math.round(Number(v) || 0))) || null;
  const pg = x.pagamento || {};
  return { ativo: true, diaIni: d(x.diaIni), diaFim: d(x.diaFim), diaEnvio: d(x.diaEnvio), portalNort: String(x.portalNort || "").trim().toLowerCase().slice(0, 30) || null,
    pagamento: { dias: String(pg.dias || "").replace(/[^0-9/]/g, "").replace(/\/+/g, "/").replace(/^\/|\/$/g, "") || "30", tipo: pg.tipo === "UTEIS" ? "UTEIS" : "CORRIDOS", forma: pg.forma || null } };
}
