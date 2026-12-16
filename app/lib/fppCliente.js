// v805 — cliente digitado na FPP sem ter sido escolhido/registrado: entra no cadastro de Clientes (só com o nome)
//   para aparecer no lançamento de pedido. Mesmo nome (razão social ou fantasia) reaproveita o cadastro.
import { prisma } from "@/lib/prisma";

export async function clienteDaFpp(nome, id) {
  if (id != null && Number(id)) return Number(id);
  const n = String(nome || "").trim().toUpperCase();
  if (!n) return null;
  const ex = await prisma.cliente.findFirst({ where: { OR: [{ razaoSocial: { equals: n, mode: "insensitive" } }, { nomeFantasia: { equals: n, mode: "insensitive" } }] },
    orderBy: [{ ativo: "desc" }, { id: "asc" }], select: { id: true, ativo: true } });
  if (ex) { if (!ex.ativo) await prisma.cliente.update({ where: { id: ex.id }, data: { ativo: true } }); return ex.id; }
  return (await prisma.cliente.create({ data: { razaoSocial: n, cnpj: null, ativo: true }, select: { id: true } })).id;
}

// FPPs antigas com cliente só digitado: cadastra e liga (roda ao listar os clientes)
let _feito = 0;
export async function cadastrarClientesDasFpps() {
  if (Date.now() - _feito < 60_000) return;
  _feito = Date.now();
  const l = await prisma.fpp.findMany({ where: { clienteId: null, clienteGrupoId: null, NOT: { clienteNome: null } }, select: { id: true, clienteNome: true } });
  const cache = new Map();
  for (const f of l) {
    const n = String(f.clienteNome || "").trim().toUpperCase();
    if (!n) continue;
    if (!cache.has(n)) cache.set(n, await clienteDaFpp(n));
    await prisma.fpp.update({ where: { id: f.id }, data: { clienteId: cache.get(n), clienteNome: n } });
  }
}

// v1672 — cliente digitado no lançamento do pedido (ex.: LOABI, pedido 26125025) e que não estava no cadastro:
//   entra no cadastro de Clientes (nome, e CNPJ/IE/contato quando o pedido tem). Mesmo nome ou mesmo CNPJ reaproveita.
let _feitoPed = 0;
export async function cadastrarClientesDosPedidos() {
  if (Date.now() - _feitoPed < 5 * 60_000) return { criados: 0 };
  _feitoPed = Date.now();
  const so = (v) => String(v || "").replace(/\D/g, "");
  const nz = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const cls = await prisma.cliente.findMany({ select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true, ativo: true } });
  const nomes = new Set(cls.flatMap((c) => [nz(c.razaoSocial), nz(c.nomeFantasia)]).filter(Boolean));
  const docs = new Set(cls.map((c) => so(c.cnpj)).filter(Boolean));
  const desde = new Date("2026-01-01T00:00:00Z");
  const pps = await prisma.pp.findMany({ where: { createdAt: { gte: desde }, NOT: { clienteNome: null } }, select: { clienteNome: true, clienteCnpj: true, clienteIe: true, clienteContato: true }, orderBy: { id: "desc" } }).catch(() => []);
  // só os lançados no ERP (os pedidos do KM já trazem o cliente pelo cadastro do KM)
  const cand = pps.map((p) => ({ nome: p.clienteNome, cnpj: so(p.clienteCnpj), ie: p.clienteIe, contato: p.clienteContato }));
  let criados = 0;
  for (const c of cand) {
    const n = nz(c.nome);
    if (!n || n.length < 2 || /^(CLIENTE|CONSUMIDOR|SEM CLIENTE|LOJA WAY - )/.test(n)) continue;
    if (nomes.has(n) || (c.cnpj && docs.has(c.cnpj))) continue;
    const cnpj = c.cnpj && (c.cnpj.length === 14 || c.cnpj.length === 11) ? c.cnpj : null;
    await prisma.cliente.create({ data: { razaoSocial: n, cnpj, inscricaoEstadual: c.ie ? String(c.ie).trim() || null : null, preposto: c.contato ? String(c.contato).trim().toUpperCase().slice(0, 120) || null : null, ativo: true } })
      .then(() => { criados++; nomes.add(n); if (cnpj) docs.add(cnpj); }).catch((e) => console.log("clientes/pedido:", n, e.message));
  }
  return { criados };
}
