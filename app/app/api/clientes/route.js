import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try { await (await import("@/lib/fppCliente")).cadastrarClientesDasFpps(); } catch (e) { console.log("clientes/fpp:", e.message); }   // v805
  try { await (await import("@/lib/fppCliente")).cadastrarClientesDosPedidos(); } catch (e) { console.log("clientes/pedidos:", e.message); }   // v1672
  const clientes = await prisma.cliente.findMany({
    where: { ativo: true },
    orderBy: { razaoSocial: "asc" },
    include: { _count: { select: { notas: true } } },
  });
  return NextResponse.json(clientes.map(({ kmDados, kmHash, ...c }) => c));   // v521 — linha crua do KM fica fora da lista
}

const soDig = (v) => String(v || "").replace(/\D/g, "");
const up = (v) => (v == null || String(v).trim() === "" ? null : String(v).trim().toUpperCase());

// v1606 — portal próprio de antecipação: juros % a.m. (null = não tem portal)
const taxaPortal = (b) => { if (b.portalAntecipacaoTaxa === undefined) return undefined; if (b.portalAntecipacaoTaxa === null || b.portalAntecipacaoTaxa === false) return null;
  const x = parseFloat(String(b.portalAntecipacaoTaxa).replace(",", ".")); return isFinite(x) && x > 0 && x < 50 ? Math.round(x * 10000) / 10000 : null; };
const CAMPOS = ["nomeFantasia", "inscricaoEstadual", "inscricaoMunicipal", "logradouro", "numero", "complemento", "bairro", "municipio", "uf", "cep", "preposto", "telefones", "emailNf", "obs"];

export async function POST(req) {
  const b = await req.json();
  const cnpj = soDig(b.cnpj) || null;   // v1674 — CNPJ não é obrigatório
  if (!cnpj && !up(b.razaoSocial)) return NextResponse.json({ error: "Informe a razão social ou o CNPJ." }, { status: 400 });
  const existe = cnpj ? await prisma.cliente.findUnique({ where: { cnpj } }) : null;
  if (existe) return NextResponse.json({ error: "Já existe um cliente com este CNPJ." }, { status: 400 });
  const data = { cnpj, razaoSocial: up(b.razaoSocial) || "" };
  for (const c of CAMPOS) {
    if (c === "cep") { const v = soDig(b[c]); data[c] = v || null; }
    else if (c === "emailNf") { data[c] = (await import("@/lib/nfEnvioCliente")).juntarEmails([String(b[c] || "")]); }   // v1283 — vários e-mails ("; ")
    else if (c === "telefones" || c === "preposto" || c === "obs") { data[c] = b[c] ? String(b[c]).trim() : null; }
    else data[c] = up(b[c]);
  }
  data.aceitaAntecipacao = b.aceitaAntecipacao === true || b.aceitaAntecipacao === false ? b.aceitaAntecipacao : null;   // v1147 · v1149
  data.vendedor = String(b.vendedor || "").trim().toUpperCase() || null;   // v1148
  if (b.portalAntecipacaoTaxa !== undefined) data.portalAntecipacaoTaxa = taxaPortal(b) ?? null;   // v1606
  if (b.fechamento !== undefined) data.fechamento = limparFechamento(b.fechamento);   // v1319
  if (data.emailNf) { const er = await (await import("@/lib/nfEnvioCliente")).validarEmails(data.emailNf); if (er.length) return NextResponse.json({ error: `E-mail inválido: ${er.join(" · ")}` }, { status: 400 }); }   // v1283
  const cli = await prisma.cliente.create({ data });
  await (await import("@/lib/clientePendencias")).avisarPendenciasCliente(cli, b.usuarioId);   // v1148
  return NextResponse.json(cli);
}

// v1319 — fechamento mensal: limpa o que veio da tela
function limparFechamento(x) {
  if (!x || typeof x !== "object" || !x.ativo) return x && typeof x === "object" ? { ...x, ativo: false } : null;
  const d = (v) => Math.max(1, Math.min(31, Math.round(Number(v) || 0))) || null;
  const pg = x.pagamento || {};
  return { ativo: true, diaIni: d(x.diaIni), diaFim: d(x.diaFim), diaEnvio: d(x.diaEnvio), portalNort: String(x.portalNort || "").trim().toLowerCase().slice(0, 30) || null,
    pagamento: { dias: String(pg.dias || "").replace(/[^0-9/]/g, "").replace(/\/+/g, "/").replace(/^\/|\/$/g, "") || "30", tipo: pg.tipo === "UTEIS" ? "UTEIS" : "CORRIDOS", forma: pg.forma || null } };
}
