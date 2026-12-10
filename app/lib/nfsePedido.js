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
    municipio: up(c.municipio), uf: up(c.uf), cep: dig(c.cep), email: String(c.emailNf || "").split(/[;, ]/)[0] || "", im: dig(c.inscricaoMunicipal), clienteId: c.id };   // v1266 — IM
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
    out.push({ numero: p.numero, cliente: up(p.cliente), tipoPedido: p.tipoPedido, total: r2(p.total), condicao: p.condicao || null, forma: p.pagamento?.forma || null,   // v1275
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
  if (nota?.origem !== "FECHAMENTO") { const bl = await (await import("@/lib/fechamentos")).bloqueioFechamento(p).catch(() => null); if (bl) return { error: bl }; }   // v1544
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
        municipio: up(t.municipio) || null, uf: up(t.uf) || null, cep: dig(t.cep) || null, inscricaoMunicipal: dig(t.im) || null, ...(t.email ? { emailNf: String(t.email).toLowerCase() } : {}) };
      const c = await prisma.cliente.findFirst({ where: { cnpj: doc } });
      if (c) await prisma.cliente.update({ where: { id: c.id }, data: Object.fromEntries(Object.entries(dadosC).filter(([k, v]) => v && !c[k])) });
      else await prisma.cliente.create({ data: { ...dadosC, cnpj: doc, nomeFantasia: up(p.cliente) || up(t.nome) } });
      if (!dig(p.cnpj)) await prisma.pedidoVenda.update({ where: { id: p.id }, data: { cnpj: doc } });
      await prisma.pp.updateMany({ where: { numero: p.numero, clienteCnpj: null }, data: { clienteCnpj: doc } });
    } catch (e) { console.log("nfse/tomador:", e.message); }
  }
  // produção: a NFS-e autorizada entra no movimento fiscal, gera a conta a receber e casa com o pedido
  if (r.ok && r.nota?.ambiente === "PRODUCAO") {
    try { r.faturamento = await registrarNoFaturamento(r.nota.id, p, u);
      // v1275 — forma de pagamento boleto Bradesco (do pedido, confirmada no lote): registro + PDF anexado → guia Remessa
      const forma = nota.formaPagamento || p.pagamento?.forma || null;
      if (forma === "BOLETO_BRADESCO" && r.faturamento?.fiscalNotaId) r.boletos = await (await import("@/lib/boletos")).emitirBoletosDaNota(r.faturamento.fiscalNotaId, quem).catch((e) => ({ erros: [e.message] }));
    }
    catch (e) { r.faturamento = { erro: `NFS-e autorizada, mas não entrou no faturamento: ${e.message}. Suba o XML em "Incluir faturamento".` }; }
    try { await (await import("@/lib/nfPdfContas")).pdfNfseNasContas(r.nota.id, r.faturamento?.fiscalNotaId, quem); } catch (e) { console.log("nfse/pdf contas:", e.message); }   // v1307
    // v1283 · v1284 — DANFSe + XML + PDF dos boletos para o e-mail de NF do cliente
    r.email = await (await import("@/lib/nfEnvioCliente")).enviarNfseAoCliente(r.nota.id, { boletoIds: r.boletos?.contas || [] }).catch((e) => ({ ok: false, erro: e.message }));
  }
  return r;
}

// v1255 — parcelas da NFS-e pela condição do pedido (antes a conta vencia no dia da emissão)
function parcelasPelaCondicao(p, valor, emissao) {
  const r2 = (n) => Math.round(n * 100) / 100;
  let pg = null;
  try { pg = p.pagamento?.parcelas?.length ? p.pagamento : null; } catch {}
  return import("@/lib/lancamentoSkill").then(({ condicaoParaPagamento }) => {
    const base = pg || condicaoParaPagamento(p.condicao, Number(p.total) || valor, emissao);
    const ps = (base?.parcelas || []).filter((x) => Number(x.dias) >= 0);
    if (!ps.length) return null;
    const soma = (d, n, uteis) => { const x = new Date(`${d}T12:00:00Z`); let k = 0; while (k < n) { x.setUTCDate(x.getUTCDate() + 1); if (!uteis || ![0, 6].includes(x.getUTCDay())) k++; } return x.toISOString().slice(0, 10); };
    const tot = ps.reduce((a, x) => a + (Number(x.valor) || 0), 0);
    let acum = 0;
    return ps.map((x, i) => {
      const v = i === ps.length - 1 ? r2(valor - acum) : r2(tot > 0 && Number(x.valor) ? valor * Number(x.valor) / tot : valor / ps.length);
      acum = r2(acum + v);
      return { parcela: String(i + 1), vencimento: soma(emissao, Number(x.dias) || 0, x.tipo === "UTEIS"), valor: v };
    });
  });
}

// v1255 — a NFS-e foi emitida A PARTIR do pedido: fatura direto (sem o casamento por adivinhação, que confundia o nº da NFS-e com o de NF-e)
export async function faturarPedidoComNfse(p, fn, quem) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const lista0 = Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : [];
  if (lista0.some((x) => x.fiscalNotaId === fn.id)) return { ok: true, jaFaturado: true };
  const numero = `NFS-e ${fn.numero}`;
  const pecas = (Array.isArray(p.itens) ? p.itens : []).reduce((a, i) => a + (Number(i.qtd ?? i.quantidade) || 0), 0) || Number(p.qtd) || 0;
  const lista = [...lista0, { chave: fn.chaveRegistro, numero, emissao: fn.emissao ? new Date(fn.emissao).toISOString().slice(0, 10) : null, valor: r2(fn.valor), pecas: 0,
    modo: "NFSE", itens: {}, casadoPor: quem || "ERP", casadoEm: new Date().toISOString(), fiscalNotaId: fn.id }];
  const valorFat = r2(lista.reduce((a, x) => a + (Number(x.valor) || 0), 0));
  const completo = valorFat >= Number(p.total) * 0.98;
  const nums = lista.map((x) => x.numero).join(", ");
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: completo
    ? { status: "FATURADO", nfNumero: nums.slice(0, 190), faturadoEm: fn.emissao || new Date(), nfsFaturadas: lista, vlEntregar: 0, qtEntregar: 0, faturamentoPendente: null,
        obs: [p.obs, `FATURADO PELA ${nums} (EMITIDA PELO ERP)`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || "SISTEMA" }
    : { nfsFaturadas: lista, vlEntregar: r2(Math.max(0, Number(p.total) - valorFat)),
        obs: [String(p.obs || "").replace(/ · PARCIALMENTE FATURADO[^·]*/g, ""), `PARCIALMENTE FATURADO: ${nums} — R$ ${valorFat.toFixed(2)} de R$ ${Number(p.total).toFixed(2)}`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || "SISTEMA" } });
  await prisma.fiscalNota.update({ where: { id: fn.id }, data: { pedidoNumero: p.numero } }).catch(() => null);
  return { ok: true, pedido: p.numero, completo, pecas };
}

async function registrarNoFaturamento(emissaoId, p, u) {
  const x = await prisma.nfseEmissao.findUnique({ where: { id: emissaoId } });
  if (!x?.xmlNfse) return { erro: "A Sefin não devolveu o XML da NFS-e: suba o XML em \"Incluir faturamento\"." };
  const { analisar, gravar } = await import("@/lib/fiscal");
  const a = await analisar([{ nome: `NFSe-${x.chaveAcesso}.xml`, xml: x.xmlNfse }]);
  const n = a.notas?.[0];
  if (!n) return { erro: a.erros?.join(" · ") || "XML não lido pelo movimento fiscal." };
  // contas pela condição de pagamento do pedido
  try {
    const parc = await parcelasPelaCondicao(p, Number(n.valor), n.emissao || new Date().toISOString().slice(0, 10));
    if (parc?.length) { const modelo = n.parcelas?.[0] || {}; n.parcelas = parc.map((q) => ({ ...modelo, ...q, semVencimento: false, marcado: true, situacao: "NOVA", tituloId: null })); }
  } catch (e) { console.log("nfse/parcelas:", e.message); }
  const g = await gravar([{ ...n, naoCasar: true }], u);
  const res = Array.isArray(g) ? g[0] : g?.resultados?.[0] || g;
  const fn = await prisma.fiscalNota.findFirst({ where: { chaveRegistro: n.chaveRegistro } });
  let fat = null;
  if (fn && p.status === "ANDAMENTO") { try { fat = await faturarPedidoComNfse(p, fn, [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase() || null); } catch (e) { fat = { erro: e.message }; } }
  return { ok: true, resultado: res, pedido: fat, fiscalNotaId: fn?.id || null };
}

// v1255 — NFS-e de produção já autorizadas cujo pedido ficou "a faturar" (casamento falhou): fatura e acerta o vencimento das contas pela condição
export async function acertarNfsePendentes() {
  const es = await prisma.nfseEmissao.findMany({ where: { ambiente: "PRODUCAO", status: "AUTORIZADA", pedidoNumero: { not: null } } });
  const feitos = [];
  for (const e of es) {
    const p = await prisma.pedidoVenda.findFirst({ where: { numero: e.pedidoNumero } });
    if (!p || p.status !== "ANDAMENTO") continue;
    const cnpjE = String(e.chaveAcesso || "").slice(9, 23);
    const fn = await prisma.fiscalNota.findFirst({ where: { tipo: "SAIDA", modelo: "NFS-e", numero: String(e.numero || "").replace(/^0+(?=\d)/, ""), ...(cnpjE ? { chaveRegistro: { contains: cnpjE } } : {}) } });
    if (!fn) continue;
    if ((Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).some((x) => x.fiscalNotaId === fn.id)) continue;
    // vencimentos das contas ainda abertas desta NFS-e pela condição do pedido
    try {
      const parc = await parcelasPelaCondicao(p, Number(fn.valor), new Date(fn.emissao).toISOString().slice(0, 10));
      const ids = (Array.isArray(fn.parcelas) ? fn.parcelas : []).map((q) => q.tituloId).filter(Boolean);
      if (parc?.length === 1 && ids.length === 1) {
        const t = await prisma.finTitulo.findUnique({ where: { id: ids[0] }, select: { status: true } });
        if (t?.status === "ABERTO") {
          await prisma.finTitulo.update({ where: { id: ids[0] }, data: { vencimento: new Date(`${parc[0].vencimento}T12:00:00Z`), competencia: parc[0].vencimento.slice(0, 7) } });
          await prisma.fiscalNota.update({ where: { id: fn.id }, data: { parcelas: fn.parcelas.map((q) => ({ ...q, vencimento: parc[0].vencimento })) } });
        }
      }
    } catch (er) { console.log("nfse/acerto venc:", er.message); }
    const r = await faturarPedidoComNfse(p, fn, "ERP").catch((er) => ({ erro: er.message }));
    feitos.push({ pedido: p.numero, nfse: e.numero, ...r });
  }
  if (feitos.length) console.log("[v1255] NFS-e pendentes faturadas:", JSON.stringify(feitos));
  return feitos;
}
