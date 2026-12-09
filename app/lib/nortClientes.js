// v1467 — Cadastro de clientes da NORT (clientes finais dos pedidos NORT, loja física, site e portal da NORT).
// · alimentado sozinho pelos pedidos: cada pedido NORT com "cliente final" vira/atualiza um cadastro
//   (chave = CPF/CNPJ válido; sem documento, o nome completo);
// · busca por nome ou CPF/CNPJ no formulário do cliente final preenche todos os dados;
// · tela própria (Dados › Clientes NORT) para ver, corrigir, incluir e inativar.
import { prisma } from "@/lib/prisma";
import { cpfValido, cnpjValido, fmtCpf, fmtCnpj } from "@/lib/clienteFinal";

const so = (s) => String(s || "").replace(/\D/g, "");
const semAc = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const tx = (s, n = 120) => String(s ?? "").trim().slice(0, n);
const CAMPOS = ["tipo", "nome", "cpf", "cpfNA", "razaoSocial", "cnpj", "ie", "contato", "cargo", "cep", "rua", "numero", "complemento", "bairro", "cidade", "uf", "whatsapp", "email"];
const GENERICOS = /^(CLIENTE BALCAO|CONSUMIDOR( FINAL)?|CLIENTE|NAO INFORMADO|TESTE)$/;

// normaliza o JSON do cliente final (pedido ou tela) para o cadastro
export function normalizar(cf) {
  const c = cf && typeof cf === "object" ? cf : {};
  const tipo = c.tipo === "PJ" ? "PJ" : "PF";
  const d = { tipo };
  for (const k of CAMPOS) if (k !== "tipo" && c[k] !== undefined && c[k] !== null && String(c[k]).trim() !== "") d[k] = typeof c[k] === "string" ? tx(c[k], k === "email" ? 120 : 120) : c[k];
  if (tipo === "PF") { delete d.razaoSocial; delete d.cnpj; delete d.ie; delete d.contato; delete d.cargo; }
  else { delete d.nome; delete d.cpf; delete d.cpfNA; }
  for (const k of ["nome", "razaoSocial", "contato", "cargo", "rua", "numero", "complemento", "bairro", "cidade", "uf"]) if (d[k]) d[k] = String(d[k]).toUpperCase();
  if (d.email) d.email = String(d.email).toLowerCase();
  if (d.cpf && cpfValido(d.cpf)) { d.cpf = fmtCpf(d.cpf); delete d.cpfNA; } else delete d.cpf;   // "NÃO SE APLICA"/inválido não apaga um CPF já conhecido
  if (d.cnpj && cnpjValido(d.cnpj)) d.cnpj = fmtCnpj(d.cnpj);
  return d;
}
export function nomeDe(d) { return tx(d?.tipo === "PJ" ? d.razaoSocial : d?.nome, 200).toUpperCase(); }
export function documentoDe(d) {
  if (d?.tipo === "PJ") return cnpjValido(d.cnpj) ? so(d.cnpj) : null;
  return cpfValido(d?.cpf) ? so(d.cpf) : null;
}
// chave do cadastro: documento válido; sem ele, o nome completo (2+ palavras, não genérico)
export function chaveDe(d) {
  const doc = documentoDe(d);
  if (doc) return `${doc.length === 14 ? "CNPJ" : "CPF"}|${doc}`;
  const n = semAc(nomeDe(d));
  if (n.split(" ").length < 2 || GENERICOS.test(n)) return null;
  return `NOME|${n}`;
}

// grava/atualiza um cadastro. `sobrepor`: os dados novos ganham dos antigos (pedido mais novo ou edição na tela).
async function gravar(cf, { numero = null, em = null, origem = "PEDIDO", sobrepor = true, usuario = null } = {}) {
  const d = normalizar(cf);
  const chave = chaveDe(d);
  if (!chave) return null;
  let x = await prisma.nortCliente.findUnique({ where: { chave } });
  // cadastro antigo só pelo nome que agora ganhou CPF/CNPJ: promove em vez de duplicar
  if (!x && !chave.startsWith("NOME|")) {
    const porNome = await prisma.nortCliente.findUnique({ where: { chave: `NOME|${semAc(nomeDe(d))}` } });
    if (porNome) x = await prisma.nortCliente.update({ where: { id: porNome.id }, data: { chave } });
  }
  const antigos = x?.dados && typeof x.dados === "object" ? x.dados : {};
  const dados = sobrepor ? { ...antigos, ...d } : { ...d, ...antigos };
  if (dados.tipo === "PF") { for (const k of ["razaoSocial", "cnpj", "ie", "contato", "cargo"]) delete dados[k]; if (cpfValido(dados.cpf)) delete dados.cpfNA; }
  else for (const k of ["nome", "cpf", "cpfNA"]) delete dados[k];
  const base = { tipo: dados.tipo, nome: nomeDe(dados), nomeBusca: semAc(nomeDe(dados)), documento: documentoDe(dados), dados };
  const quando = em ? new Date(em) : new Date();
  if (!x) return prisma.nortCliente.create({ data: { chave, ...base, origem, pedidos: numero ? 1 : 0, pedidosLista: numero ? [numero] : [], ultimoPedido: numero, ultimoEm: numero ? quando : null, criadoPorNome: usuario } });
  const novoPedido = numero && numero !== x.ultimoPedido && !(x.pedidosLista || []).includes(numero);
  return prisma.nortCliente.update({ where: { id: x.id }, data: { ...base, ativo: true,
    ...(novoPedido ? { pedidos: { increment: 1 }, pedidosLista: [...(x.pedidosLista || []), numero].slice(-200), ...(!x.ultimoEm || quando >= x.ultimoEm ? { ultimoPedido: numero, ultimoEm: quando } : {}) } : {}),
    ...(usuario ? { atualizadoPorNome: usuario } : {}) } });
}

// pedidos da NORT: lançados no ERP como venda NORT/loja, vindos do site (extRef NORT|) ou do portal da NORT
async function filtroNort() {
  const { clienteNortRow } = await import("@/lib/portalFin");
  const cn = await clienteNortRow().catch(() => null);
  return { clienteFinal: { not: null }, OR: [{ canalVenda: { not: null } }, { extRef: { startsWith: "NORT|" } }, ...(cn ? [{ portalClienteId: cn.id }] : [])] };
}

// lê os pedidos alterados desde a última leitura (a primeira vez, todos), do mais antigo para o mais novo
let ultimaVez = 0;
export async function sincronizar({ forcar = false } = {}) {
  if (!forcar && Date.now() - ultimaVez < 30000) return { pulou: true };
  ultimaVez = Date.now();
  const marca = await prisma.finConfig.findUnique({ where: { chave: "NORT_CLIENTES_SYNC" } }).catch(() => null);
  const desde = !forcar && marca?.valor ? new Date(marca.valor) : null;
  const agora = new Date();
  const where = { ...(await filtroNort()), ...(desde ? { updatedAt: { gt: new Date(desde.getTime() - 60000) } } : {}) };
  const pps = await prisma.pp.findMany({ where, select: { numero: true, portalNumero: true, emissao: true, createdAt: true, clienteFinal: true }, orderBy: { createdAt: "asc" }, take: 20000 });
  let n = 0;
  for (const p of pps) {
    const num = p.numero ? String(p.numero) : p.portalNumero ? `PORTAL ${String(p.portalNumero).padStart(4, "0")}` : null;
    try { if (await gravar(p.clienteFinal, { numero: num, em: p.emissao || p.createdAt })) n++; } catch (e) { console.log("nortClientes/sync:", num, e.message); }
  }
  await prisma.finConfig.upsert({ where: { chave: "NORT_CLIENTES_SYNC" }, create: { chave: "NORT_CLIENTES_SYNC", valor: agora.toISOString() }, update: { valor: agora.toISOString() } });
  return { lidos: pps.length, gravados: n };
}

const saida = (x) => ({ id: x.id, tipo: x.tipo, nome: x.nome, documento: x.documento, dados: x.dados, pedidos: x.pedidos, ultimoPedido: x.ultimoPedido, ultimoEm: x.ultimoEm,
  origem: x.origem, ativo: x.ativo, atualizadoEm: x.updatedAt, atualizadoPorNome: x.atualizadoPorNome || null });

// busca para o formulário: nome (todas as palavras) ou CPF/CNPJ (3+ dígitos)
export async function buscar(q, limite = 8) {
  await sincronizar().catch((e) => console.log("nortClientes/sync:", e.message));
  const t = String(q || "").trim();
  const dig = so(t);
  let where;
  if (dig.length >= 3 && dig.length === t.replace(/[\s.\-/]/g, "").length) where = { ativo: true, documento: { contains: dig } };
  else {
    const ps = semAc(t).split(" ").filter((p) => p.length >= 2);
    if (!ps.length) return [];
    where = { ativo: true, AND: ps.map((p) => ({ nomeBusca: { contains: p } })) };
  }
  const l = await prisma.nortCliente.findMany({ where, orderBy: [{ ultimoEm: { sort: "desc", nulls: "last" } }, { nome: "asc" }], take: limite });
  return l.map(saida);
}

export async function listar({ q = "", inativos = false } = {}) {
  await sincronizar().catch((e) => console.log("nortClientes/sync:", e.message));
  const ps = semAc(q).split(" ").filter(Boolean), dig = so(q);
  const where = { ...(inativos ? {} : { ativo: true }), ...(q ? { OR: [{ AND: ps.map((p) => ({ nomeBusca: { contains: p } })) }, ...(dig.length >= 3 ? [{ documento: { contains: dig } }] : [])] } : {}) };
  const l = await prisma.nortCliente.findMany({ where, orderBy: { nome: "asc" }, take: 5000 });
  return l.map(saida);
}

// tela: incluir/corrigir (dados completos do formulário do cliente final)
export async function salvar(id, cf, usuario) {
  const d = normalizar(cf);
  if (!nomeDe(d)) return { error: d.tipo === "PJ" ? "Informe a razão social." : "Informe o nome." };
  const chave = chaveDe(d);
  if (!chave) return { error: "Informe o nome completo (nome e sobrenome) ou um CPF/CNPJ válido." };
  if (id) {
    const x = await prisma.nortCliente.findUnique({ where: { id: Number(id) } });
    if (!x) return { error: "Cadastro não encontrado." };
    const outro = await prisma.nortCliente.findUnique({ where: { chave } });
    if (outro && outro.id !== x.id) return { error: `Já existe um cadastro com esse ${chave.split("|")[0] === "NOME" ? "nome" : chave.split("|")[0]}: ${outro.nome}.` };
    const r = await prisma.nortCliente.update({ where: { id: x.id }, data: { chave, tipo: d.tipo, nome: nomeDe(d), nomeBusca: semAc(nomeDe(d)), documento: documentoDe(d), dados: d, atualizadoPorNome: usuario, ativo: true } });
    return { ok: true, cliente: saida(r) };
  }
  if (await prisma.nortCliente.findUnique({ where: { chave } })) return { error: "Esse cliente já está cadastrado — use a busca." };
  const r = await gravar(d, { origem: "MANUAL", usuario });
  return { ok: true, cliente: saida(r) };
}
export async function ativar(id, ativo, usuario) {
  await prisma.nortCliente.update({ where: { id: Number(id) }, data: { ativo: !!ativo, atualizadoPorNome: usuario } });
  return { ok: true };
}

// quem pode usar: usuário interno ativo, ou usuário do portal da NORT (o portal de outro cliente não vê os clientes da NORT)
export async function usuarioPermitido(uid) {
  const u = await prisma.usuario.findUnique({ where: { id: Number(uid) || 0 }, select: { id: true, nome: true, sobrenome: true, ativo: true, setor: true, portalClienteId: true } });
  if (!u?.ativo) return null;
  if (u.setor === "CLIENTE") {
    const { clienteNortRow } = await import("@/lib/portalFin");
    const cn = await clienteNortRow().catch(() => null);
    if (!cn || u.portalClienteId !== cn.id) return null;
  }
  return { ...u, nomeCompleto: [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase() };
}
