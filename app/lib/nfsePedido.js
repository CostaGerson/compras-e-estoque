// v1242 — NFS-e dos pedidos de SERVIÇO (silk, bordado, DTF…) pelo Emissor Nacional: uma nota por pedido.
//   Rascunho: tomador (cadastro de clientes pelo CNPJ/nome; sem CNPJ, a tela pede e consulta a Receita), descrição do serviço
//   com os itens do pedido, valor = total do pedido. Emitida em produção → entra no movimento fiscal e casa com o pedido (faturamento e contas).
import { prisma } from "@/lib/prisma";
import { emitirNfse, configNfse, listarNfse } from "@/lib/nfseNacional";

const dig = (s) => String(s || "").replace(/\D/g, "");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const up = (s) => String(s || "").trim().toUpperCase();
const sem = (s) => up(s).normalize("NFD").replace(/[̀-ͯ]/g, "");
const brl = (v) => r2(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtdBR = (v) => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function tomadorDoCliente(c) {
  if (!c) return null;
  return { doc: dig(c.cnpj), nome: up(c.razaoSocial || c.nomeFantasia), logradouro: up(c.logradouro), numero: up(c.numero), complemento: up(c.complemento), bairro: up(c.bairro),
    municipio: up(c.municipio), uf: up(c.uf), cep: dig(c.cep), email: String(c.emailNf || "").split(/[;, ]/)[0] || "", clienteId: c.id };
}
async function acharCliente(cnpj, nome) {
  if (dig(cnpj).length >= 11) { const c = await prisma.cliente.findFirst({ where: { cnpj: dig(cnpj) } }); if (c) return c; }
  const n = sem(nome);
  if (!n) return null;
  const l = await prisma.cliente.findMany({ where: { OR: [{ razaoSocial: { contains: n.split(" ")[0], mode: "insensitive" } }, { nomeFantasia: { contains: n.split(" ")[0], mode: "insensitive" } }] }, take: 50 });
  return l.find((c) => sem(c.nomeFantasia) === n || sem(c.razaoSocial) === n) || l.find((c) => sem(c.razaoSocial).startsWith(n) || sem(c.nomeFantasia).startsWith(n)) || null;
}
// tomador pela Receita (BrasilAPI): nome, endereço e município IBGE
export async function consultarCnpj(cnpj) {
  // v1252 — primeiro o cadastro de clientes do ERP (CNPJ com ou sem os zeros à esquerda); depois a Receita, com consultas de reserva
  let d = dig(cnpj); if (d.length > 11 && d.length < 14) d = d.padStart(14, "0");
  if (d.length !== 14) return { error: "CNPJ com 14 dígitos." };
  const curto = d.replace(/^0+/, "");
  const c = await prisma.cliente.findFirst({ where: { cnpj: { in: [...new Set([d, curto])] } } }).catch(() => null);
  if (c && c.logradouro && c.municipio) {
    const t = tomadorDoCliente(c); t.doc = d;
    const { ibgeMunicipio } = await import("@/lib/nfePedido"); t.cMun = ibgeMunicipio(t.municipio, t.uf) || "";
    return { tomador: t, fonte: "cadastro de clientes" };
  }
  const { consultarReceita } = await import("@/lib/cnpjConsulta");
  const r = await consultarReceita(d);
  if (r.error) return r;
  const x = r.dados;
  return { tomador: { doc: d, nome: x.nome, logradouro: x.logradouro, numero: x.numero, complemento: x.complemento, bairro: x.bairro, municipio: x.municipio, uf: x.uf, cep: x.cep, cMun: x.cMun, email: x.email, ...(c ? { clienteId: c.id } : {}) }, fonte: x.fonte };
}

export function descricaoPadrao(p) {
  const itens = (Array.isArray(p.itens) ? p.itens : []).filter((i) => Number(i.qtd) > 0 || Number(i.total) > 0);
  const linhas = itens.map((i) => `${up(i.descricao)} · ${qtdBR(i.qtd)} PÇ × R$ ${brl(i.preco)} = R$ ${brl(i.total || Number(i.qtd) * Number(i.preco))}`);
  return [`SERVIÇO DE ESTAMPARIA (SERIGRAFIA/SILK) EM PEÇAS FORNECIDAS PELO CLIENTE.`, `PEDIDO ${p.numero}${p.oc ? ` · OC ${up(p.oc)}` : ""}:`, ...linhas,
    p.condicao ? `PAGAMENTO: ${up(p.condicao)}.` : ""].filter(Boolean).join("\n").slice(0, 2000);
}

// rascunhos de vários pedidos de uma vez
export async function rascunhosNfse(numeros) {
  const cfg = await configNfse();
  const ps = await prisma.pedidoVenda.findMany({ where: { numero: { in: numeros.map(String) } } });
  const out = [];
  for (const n of numeros) {
    const p = ps.find((x) => x.numero === String(n));
    if (!p) { out.push({ numero: n, erro: "Pedido não encontrado." }); continue; }
    const c = await acharCliente(p.cnpj, p.cliente);
    const tom = tomadorDoCliente(c) || { doc: dig(p.cnpj), nome: up(p.cliente) };
    const emitidas = await listarNfse({ pedido: p.numero });
    out.push({ numero: p.numero, cliente: up(p.cliente), tipoPedido: p.tipoPedido, total: r2(p.total), condicao: p.condicao || null,
      tomador: tom, descricao: descricaoPadrao(p), cTribNac: cfg.cTribNac, valor: r2(p.total), emitidas,
      jaAutorizada: emitidas.some((x) => x.status === "AUTORIZADA" && x.ambiente === "PRODUCAO") });
  }
  return { config: cfg, pedidos: out };
}

// emite a NFS-e de um pedido: { tomador, descricao, valor, cTribNac, ambiente, forcar }
export async function emitirNfsePedido(numero, nota, u) {
  const quem = [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase() || null;
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!p) return { error: `Pedido ${numero} não encontrado.` };
  const cfg = await configNfse();
  const ambiente = nota.ambiente === "HOMOLOGACAO" ? "HOMOLOGACAO" : nota.ambiente === "PRODUCAO" ? "PRODUCAO" : cfg.ambiente;
  if (ambiente === "PRODUCAO" && !nota.forcar && await prisma.nfseEmissao.findFirst({ where: { pedidoNumero: p.numero, ambiente: "PRODUCAO", status: "AUTORIZADA" }, select: { id: true } }))
    return { error: `O pedido ${p.numero} já tem NFS-e autorizada.` };
  const t = nota.tomador || {};
  // município do tomador: código IBGE pelo nome + UF
  if (!t.cMun && t.municipio && t.uf) { const { ibgeMunicipio } = await import("@/lib/nfePedido"); t.cMun = ibgeMunicipio(t.municipio, t.uf) || ""; }
  const r = await emitirNfse({ empresa: "MERIDIAN", ambiente, toma: t, serv: { cTribNac: nota.cTribNac || cfg.cTribNac, descricao: nota.descricao }, valor: Number(String(nota.valor).replace(",", ".")) || p.total,
    pedidoNumero: p.numero, quem, dados: { tomador: t } });
  if (r.error) return r;
  // guarda o tomador no cadastro de clientes e no pedido (próximas notas já saem preenchidas)
  if (r.ok) {
    try {
      const doc = dig(t.doc);
      const dadosC = { razaoSocial: up(t.nome), logradouro: up(t.logradouro) || null, numero: up(t.numero) || null, complemento: up(t.complemento) || null, bairro: up(t.bairro) || null,
        municipio: up(t.municipio) || null, uf: up(t.uf) || null, cep: dig(t.cep) || null, ...(t.email ? { emailNf: String(t.email).toLowerCase() } : {}) };
      const c = await prisma.cliente.findFirst({ where: { cnpj: doc } });
      if (c) await prisma.cliente.update({ where: { id: c.id }, data: Object.fromEntries(Object.entries(dadosC).filter(([k, v]) => v && !c[k])) });
      else await prisma.cliente.create({ data: { ...dadosC, cnpj: doc, nomeFantasia: up(p.cliente) || up(t.nome) } });
      if (!dig(p.cnpj)) await prisma.pedidoVenda.update({ where: { id: p.id }, data: { cnpj: doc } });
      await prisma.pp.updateMany({ where: { numero: p.numero, clienteCnpj: null }, data: { clienteCnpj: doc } });
    } catch (e) { console.log("nfse/tomador:", e.message); }
  }
  // produção: a NFS-e autorizada entra no movimento fiscal, gera a conta a receber e casa com o pedido
  if (r.ok && r.nota?.ambiente === "PRODUCAO") {
    try { r.faturamento = await registrarNoFaturamento(r.nota.id, p, u); }
    catch (e) { r.faturamento = { erro: `NFS-e autorizada, mas não entrou no faturamento: ${e.message}. Suba o XML em "Incluir faturamento".` }; }
  }
  return r;
}

async function registrarNoFaturamento(emissaoId, p, u) {
  const x = await prisma.nfseEmissao.findUnique({ where: { id: emissaoId } });
  if (!x?.xmlNfse) return { erro: "A Sefin não devolveu o XML da NFS-e: suba o XML em \"Incluir faturamento\"." };
  const { analisar, gravar } = await import("@/lib/fiscal");
  const a = await analisar([{ nome: `NFSe-${x.chaveAcesso}.xml`, xml: x.xmlNfse }]);
  const n = a.notas?.[0];
  if (!n) return { erro: a.erros?.join(" · ") || "XML não lido pelo movimento fiscal." };
  const g = await gravar([{ ...n, pedidoCasar: p.status === "ANDAMENTO" ? p.numero : undefined }], u);
  const res = Array.isArray(g) ? g[0] : g?.resultados?.[0] || g;
  return { ok: true, resultado: res };
}
