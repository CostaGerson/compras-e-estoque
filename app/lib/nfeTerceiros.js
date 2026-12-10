// v1357 — pedido com TERCEIROS ENVOLVIDOS e documento de entrega fiscal (remessa por conta e ordem / remessa):
//   o faturamento sai em duas partes — a NF de VENDA para o cliente (adquirente) e uma NF de ENTREGA (remessa) para cada local
//   (destinatário terceiro), com a grade daquele local. Cada nota de entrega leva no infCpl "referente à entrega da NF nº X" e a
//   chave da venda referenciada (NFref). Quando todas as entregas da venda saem, o ERP registra a CC-e na NF de venda com os
//   números de todas as notas de entrega.
import { prisma } from "@/lib/prisma";

const num = (v) => Number(String(v ?? "").replace(",", ".")) || 0;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dig = (s) => String(s || "").replace(/\D/g, "");
export const DOCS_NF_ENTREGA = ["CONTA_ORDEM", "REMESSA"];
export const ORIGEM_ENTREGA = "PEDIDO_ENTREGA";
// CFOP da venda quando a entrega é por conta e ordem do adquirente (venda à ordem) e da nota de entrega
const CFOP_VENDA_ORDEM = { "5101": "5118", "6101": "6118", "5102": "5119", "6102": "6119" };
export const cfopVendaOrdem = (c) => CFOP_VENDA_ORDEM[String(c)] || String(c);
const cfopEntrega = (doc, fora) => (doc === "CONTA_ORDEM" ? (fora ? "6923" : "5923") : (fora ? "6949" : "5949"));
const natEntrega = (doc) => (doc === "CONTA_ORDEM" ? "REMESSA POR CONTA E ORDEM DE TERCEIROS" : "OUTRA SAIDA - REMESSA");

export function pedidoTemEntregaFiscal(p) {
  return p?.entregaModo === "TERCEIROS" && (Array.isArray(p.entregas) ? p.entregas : []).some((e) => DOCS_NF_ENTREGA.includes(e?.documento));
}
export function locaisFiscais(p) {
  return (Array.isArray(p.entregas) ? p.entregas : []).map((e, k) => ({ ...e, k })).filter((e) => DOCS_NF_ENTREGA.includes(e.documento));
}
const tamK = (t) => String(t || "").toUpperCase();

// itens da NF de venda (XML) com o índice do item do pedido: [{ idx, tam, codigo, descricao, ncm, qtd, valorUnit, gtin }]
function itensDaVenda(emissao) {
  const l = emissao?.dados?.itensPedido;
  return Array.isArray(l) ? l : [];
}

// o que cada local já recebeu (notas de entrega autorizadas do pedido): { k: { "idx|TAM": qtd } }
async function jaEntregue(numero, ambiente) {
  const l = await prisma.nfeEmissao.findMany({ where: { pedidoNumero: String(numero), origem: ORIGEM_ENTREGA, status: "AUTORIZADA", ambiente } });
  const m = {};
  for (const x of l) { const d = x.dados || {}; const k = d.local; if (k == null) continue; for (const i of d.itensPedido || []) { const c = `${i.idx}|${tamK(i.tam)}`; (m[k] ||= {})[c] = (m[k][c] || 0) + num(i.qtd); } }
  return { porLocal: m, notas: l };
}

// distribui os itens de uma venda pelos locais (o que falta entregar em cada um, na ordem dos locais)
export async function planoEntregas(vendaId) {
  const v = await prisma.nfeEmissao.findUnique({ where: { id: Number(vendaId) } });
  if (!v || v.origem === ORIGEM_ENTREGA) return { error: "NF de venda não encontrada." };
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(v.pedidoNumero || "") } });
  if (!p || !pedidoTemEntregaFiscal(p)) return { error: "O pedido não tem entrega com terceiros por nota fiscal." };
  const locais = locaisFiscais(p);
  const { porLocal, notas } = await jaEntregue(p.numero, v.ambiente);
  const daVenda = notas.filter((x) => Number(x.dados?.vendaId) === v.id);
  // o que desta venda ainda não saiu em nota de entrega
  const resto = {};
  for (const i of itensDaVenda(v)) { const c = `${i.idx}|${tamK(i.tam)}`; resto[c] = (resto[c] || 0) + num(i.qtd); }
  for (const x of daVenda) for (const i of x.dados?.itensPedido || []) { const c = `${i.idx}|${tamK(i.tam)}`; resto[c] = (resto[c] || 0) - num(i.qtd); }
  const base = Object.fromEntries(itensDaVenda(v).map((i) => [`${i.idx}|${tamK(i.tam)}`, i]));
  const pend = [];
  for (const e of locais) {
    const itens = [];
    for (const [c, q0] of Object.entries(resto)) {
      if (!(q0 > 0)) continue;
      const [idx, tam] = c.split("|");
      const g = num(e.grade?.[idx]?.[tam] ?? e.grade?.[idx]?.[tam.toLowerCase()]);
      const falta = Math.max(0, g - num(porLocal[e.k]?.[c]));
      const q = Math.min(q0, falta);
      if (q > 0) { itens.push({ ...base[c], qtd: q }); resto[c] -= q; porLocal[e.k] = { ...(porLocal[e.k] || {}), [c]: num(porLocal[e.k]?.[c]) + q }; }
    }
    if (itens.length) pend.push({ local: e.k, nome: e.local || e.destinatario?.nome || `Local ${e.k + 1}`, documento: e.documento, destinatario: e.destinatario || null, itens,
      pecas: itens.reduce((s, i) => s + num(i.qtd), 0), valor: r2(itens.reduce((s, i) => s + num(i.qtd) * num(i.valorUnit), 0)) });
  }
  const semLocal = Object.entries(resto).filter(([, q]) => q > 0.0001).map(([c, q]) => ({ ...(base[c] || {}), qtd: q }));
  const cce = await prisma.nfeEvento.findFirst({ where: { emissaoId: v.id, tipo: "CCE", status: "REGISTRADO" }, orderBy: { nSeq: "desc" } });
  return { venda: { id: v.id, numero: v.numero, serie: v.serie, chave: v.chave, ambiente: v.ambiente, empresa: v.empresa, status: v.status, valor: Number(v.valor) },
    pedido: { numero: p.numero, cliente: p.cliente, cnpj: p.cnpj },
    emitidas: daVenda.map((x) => ({ id: x.id, numero: x.numero, serie: x.serie, chave: x.chave, local: x.dados?.local, destNome: x.destNome, valor: Number(x.valor), ambiente: x.ambiente })),
    pendentes: pend, semLocal, cce: cce ? { id: cce.id, nSeq: cce.nSeq, texto: cce.texto, protocolo: cce.protocolo, em: cce.createdAt } : null };
}

// emite a nota de entrega de um local para a venda
export async function emitirEntrega(vendaId, local, u, transporte = null) {
  const quem = u?.nome ? [u.nome, u.sobrenome].filter(Boolean).join(" ") : null;
  const pl = await planoEntregas(vendaId);
  if (pl.error) return pl;
  if (pl.venda.status !== "AUTORIZADA") return { error: "A NF de venda ainda não está autorizada." };
  const pe = pl.pendentes.find((x) => x.local === Number(local));
  if (!pe) return { error: "Nada a entregar neste local para esta venda." };
  const d0 = pe.destinatario || {};
  const doc = dig(d0.doc);
  if (!doc) return { error: `Local ${pe.local + 1}: informe o CNPJ/CPF do destinatário no pedido (Entrega › Terceiros envolvidos).` };
  const { ibgeMunicipio } = await import("@/lib/nfePedido");
  const dest = { cnpj: doc.length === 14 ? doc : "", cpf: doc.length === 11 ? doc : "", nome: d0.nome, ie: d0.ie || "", logradouro: d0.logradouro, numero: d0.numero, complemento: d0.complemento,
    bairro: d0.bairro, municipio: d0.municipio, uf: String(d0.uf || "MG").toUpperCase(), cep: d0.cep, email: d0.email || "", telefone: dig(d0.telefone).slice(0, 11) };
  dest.codigoMunicipio = d0.cMun || ibgeMunicipio(dest.municipio, dest.uf);
  for (const [k, rot] of [["logradouro", "endereço"], ["bairro", "bairro"], ["municipio", "município"], ["codigoMunicipio", "código IBGE do município"], ["cep", "CEP"]]) if (!String(dest[k] || "").trim()) return { error: `Destinatário do local ${pe.local + 1} sem ${rot}: complete no pedido (busque pelo CNPJ).` };
  let contrib = !!(dest.ie && !/ISENT/i.test(dest.ie));
  try { const { situacaoIcms } = await import("@/lib/contribuinte"); const s = await situacaoIcms({ cnpj: doc, uf: dest.uf }); if (s && !s.error) { contrib = !!s.contribuinte; if (s.ie) dest.ie = s.ie; } } catch {}
  if (!contrib) dest.ie = "";
  const fora = dest.uf !== "MG";
  const cfop = cfopEntrega(pe.documento, fora);
  const cnpjCli = dig(pl.pedido.cnpj);
  const texto = [`REFERENTE A ENTREGA DA NF-E ${pl.venda.numero} SERIE ${pl.venda.serie} (CHAVE ${pl.venda.chave}) EMITIDA PARA ${String(pl.pedido.cliente || "").toUpperCase()}${cnpjCli ? ` CNPJ ${cnpjCli}` : ""}`,
    pe.documento === "CONTA_ORDEM" ? "REMESSA POR CONTA E ORDEM DO ADQUIRENTE ORIGINARIO (VENDA A ORDEM)" : "REMESSA SEM VALOR COMERCIAL A COBRAR",
    `PEDIDO ${pl.pedido.numero}`].join(" - ");
  // v1363 — transporte e volumes copiados da NF de venda (a mercadoria que viaja é a da remessa)
  const tp = transporte || await transporteDaVenda(pl.venda.id);
  const vols = (Array.isArray(tp.volumes) ? tp.volumes : tp.volumes ? [tp.volumes] : []).filter((x) => num(x.qVol) > 0);
  const nota = { natOp: natEntrega(pe.documento), indPres: 9, indFinal: contrib ? 0 : 1, dest, refNFe: [pl.venda.chave], modFrete: tp.modFrete != null ? Number(tp.modFrete) : 9, volumes: vols,
    transportadora: tp.transportadora?.nome ? tp.transportadora : null,
    itens: pe.itens.map((i) => ({ codigo: i.codigo, gtin: i.gtin || "", descricao: i.descricao, ncm: dig(i.ncm), cfop, unidade: "UN", qtd: num(i.qtd), valorUnit: num(i.valorUnit), tributacao: "SEM_DESTAQUE" })),
    pag: [{ tPag: "90", vPag: 0 }], infCpl: texto };
  const { emitir } = await import("@/lib/nfeEmissao");
  const r = await emitir(nota, { empresa: pl.venda.empresa, ambiente: pl.venda.ambiente, quem, origem: ORIGEM_ENTREGA, pedidoNumero: pl.pedido.numero });
  if (r.nota?.id) await prisma.nfeEmissao.update({ where: { id: r.nota.id }, data: { dados: { ...((await prisma.nfeEmissao.findUnique({ where: { id: r.nota.id }, select: { dados: true } }))?.dados || {}),
    vendaId: pl.venda.id, vendaNumero: pl.venda.numero, local: pe.local, documento: pe.documento, itensPedido: pe.itens.map((i) => ({ idx: i.idx, tam: i.tam, qtd: num(i.qtd), codigo: i.codigo })) } } }).catch(() => null);
  // v1363 — a CC-e da venda não sai sozinha: o usuário confirma (e pode editar) o texto depois de imprimir o documento de envio
  if (r.ok) { const p2 = await planoEntregas(pl.venda.id).catch(() => null); r.entregasCompletas = !!p2 && !p2.pendentes.length; }
  if (r.ok && r.nota?.ambiente === "PRODUCAO") r.fiscal = await registrarEntregaNoFiscal(r.nota.id, u).catch((e) => ({ erro: e.message }));   // v1368
  // v1366 — produção: DANFE + XML da nota de envio para o destinatário e para o cliente que comprou
  if (r.ok && r.nota?.ambiente === "PRODUCAO") r.email = await (await import("@/lib/nfEnvioCliente")).enviarNfeAoCliente(r.nota.id).catch((e) => ({ ok: false, erro: e.message }));
  return r;
}

// todas as entregas da venda saíram: CC-e na venda com os números das notas de entrega
export async function textoCce(vendaId) {
  const pl = await planoEntregas(vendaId);
  if (pl.error) return pl;
  const nums = pl.emitidas.map((x) => `${x.numero}${x.destNome ? ` (${x.destNome})` : ""}`);
  return { texto: nums.length ? `INCLUIR NAS INFORMACOES COMPLEMENTARES: AS MERCADORIAS DESTA NF-E FORAM ENTREGUES CONFORME AS NF-E DE ENTREGA ${nums.join(", ")}, EMITIDAS POR CONTA E ORDEM DO ADQUIRENTE ${String(pl.pedido.cliente || "").toUpperCase()}.` : "", emitidas: pl.emitidas, venda: pl.venda, cce: pl.cce };
}
export async function cceSeCompleta(vendaId, quem, forcar = false, textoLivre = null) {
  const pl = await planoEntregas(vendaId);
  if (pl.error) return pl;
  if (!forcar && (pl.pendentes.length || pl.semLocal.length)) return { pendente: true };
  if (!pl.emitidas.length) return { pendente: true };
  const nums = pl.emitidas.map((x) => `${x.numero}${x.destNome ? ` (${x.destNome})` : ""}`);
  const texto = `INCLUIR NAS INFORMACOES COMPLEMENTARES: AS MERCADORIAS DESTA NF-E FORAM ENTREGUES CONFORME AS NF-E DE ENTREGA ${nums.join(", ")}, EMITIDAS POR CONTA E ORDEM DO ADQUIRENTE ${String(pl.pedido.cliente || "").toUpperCase()}.`;
  if (!textoLivre && pl.cce && pl.cce.texto && pl.emitidas.every((x) => pl.cce.texto.includes(String(x.numero)))) return { ok: true, jaRegistrada: true, cce: pl.cce };
  const { cartaCorrecao } = await import("@/lib/nfeEventos");
  return cartaCorrecao(pl.venda.id, String(textoLivre || texto).slice(0, 1000), quem);
}

// vendas do pedido (NF-e emitidas pelo ERP) com o plano de entregas
export async function entregasDoPedido(numero) {
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) }, select: { numero: true, entregaModo: true, entregas: true } });
  if (!p || !pedidoTemEntregaFiscal(p)) return { aplica: false, vendas: [] };
  const vs = await prisma.nfeEmissao.findMany({ where: { pedidoNumero: p.numero, status: "AUTORIZADA", NOT: { origem: { in: [ORIGEM_ENTREGA, "PEDIDO_REMESSA"] } } }, orderBy: { id: "asc" }, select: { id: true } });
  const vendas = [];
  for (const v of vs) { const pl = await planoEntregas(v.id); if (!pl.error) vendas.push(pl); }
  return { aplica: true, locais: locaisFiscais(p).map((e) => ({ k: e.k, nome: e.local, documento: e.documento, destinatario: e.destinatario || null })), vendas };
}

// transporte da NF de venda (XML): modalidade, transportadora e volumes — padrão da nota de envio
async function transporteDaVenda(id) {
  const e = await prisma.nfeEmissao.findUnique({ where: { id: Number(id) }, select: { xml: true } });
  const x = String(e?.xml || "");
  const g = (s, t) => (String(s).match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1] || "";
  const tr = (x.match(/<transporta>[\s\S]*?<\/transporta>/) || [])[0] || "";
  const vols = (x.match(/<vol>[\s\S]*?<\/vol>/g) || []).map((v) => ({ qVol: g(v, "qVol"), esp: g(v, "esp"), marca: g(v, "marca"), pesoL: g(v, "pesoL"), pesoB: g(v, "pesoB") }));
  return { modFrete: g(x, "modFrete") || 9, volumes: vols, transportadora: tr ? { nome: g(tr, "xNome"), cnpj: g(tr, "CNPJ"), cpf: g(tr, "CPF"), ie: g(tr, "IE"), endereco: g(tr, "xEnder"), municipio: g(tr, "xMun"), uf: g(tr, "UF") } : null };
}

// v1368 — nota de envio autorizada (produção) entra no movimento fiscal (sem contas: não tem duplicatas, nem casa com o pedido)
export async function registrarEntregaNoFiscal(emissaoId, u = null) {
  const x = await prisma.nfeEmissao.findUnique({ where: { id: Number(emissaoId) } });
  if (!x?.xmlProc || x.ambiente !== "PRODUCAO" || x.status !== "AUTORIZADA") return { erro: "Nota sem protocolo de produção." };
  if (await prisma.fiscalNota.findFirst({ where: { OR: [{ chave: x.chave }, { chaveRegistro: x.chave }, { chaveRegistro: `NFE|${x.chave}` }] }, select: { id: true } })) return { ok: true, ja: true };
  const { analisar, gravar } = await import("@/lib/fiscal");
  const a = await analisar([{ nome: `${x.chave}-procNFe.xml`, xml: x.xmlProc }]);
  const n = a.notas?.[0];
  if (!n) return { erro: a.erros?.join(" · ") || "XML não lido pelo movimento fiscal." };
  await gravar([{ ...n, parcelas: [], pedidoCasar: undefined }], u || { nome: "SISTEMA" });
  return { ok: true };
}
let _garEm = 0;
export async function garantirEntregasNoFiscal() {
  if (Date.now() - _garEm < 10 * 60 * 1000) return 0;
  _garEm = Date.now();
  const l = await prisma.nfeEmissao.findMany({ where: { origem: ORIGEM_ENTREGA, ambiente: "PRODUCAO", status: "AUTORIZADA" }, select: { id: true, chave: true }, take: 200, orderBy: { id: "desc" } });
  let n = 0;
  for (const x of l) { const r = await registrarEntregaNoFiscal(x.id).catch((e) => ({ erro: e.message })); if (r.ok && !r.ja) n++; }
  return n;
}
