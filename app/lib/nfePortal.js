// v1629 — NF-e da Meridian para o cliente do portal (ex.: Loja Way) com VÁRIOS pedidos numa nota só.
//   Uso: encerramento da parceria — uma NF com os pedidos produzidos, pelo CMV do portal (FPP × peças + custos adicionais).
//   Itens somados por produto e preço (a NF é para o cliente do portal, não para os clientes finais); os adicionais de cada pedido entram como outras despesas (vOutro).
//   Destinatário = cadastro do cliente do portal (Cliente.id = portalClienteId). Pagamento padrão PIX (tPag 17).
//   Contas a receber: se os pedidos já têm contas a receber na Meridian (PED|nº|…), a NF não cria outras.
import { prisma } from "@/lib/prisma";
import { dadosTributarios, naturezaPara } from "@/lib/tributario";
import { aliquotaIcms } from "@/lib/icmsInterestadual";
import { emitir } from "@/lib/nfeEmissao";
import { difalItem, parametrosDifal } from "@/lib/difal";
import { ibgeMunicipio, ncmPeloNome } from "@/lib/nfePedido";

const dig = (s) => String(s || "").replace(/\D/g, "");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => { if (v === "" || v == null) return 0; const s = String(v).trim(); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : 0; };
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const brl = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;

// linhas da NF de um pedido do portal: CMV de cada item + adicionais rateados; unitário com 4 casas que fecha o centavo da linha
export function linhasDoPedido(p, ncmPadrao = "61091000") {
  const its = (p.itens || []).map((it, k) => ({ it, q: Number(it.quantidade ?? it.pecas) || 0, cmv: Number(p.linhas?.[k]?.cmv ?? it.cmv) || 0 })).filter((x) => x.q > 0);
  const base = its.reduce((a, x) => a + x.cmv, 0);
  const alvo = r2(base);   // v1635 — NF pelo valor da FPP × peças
  // v1636 — custos adicionais do pedido: "outras despesas acessórias" (vOutro) nas linhas dele, rateados pelo valor
  const extras = r2(p.custosExtrasTotal || 0);
  let ac = 0, acO = 0;
  const out = [];
  its.forEach((x, k) => {
    const v = k === its.length - 1 ? r2(alvo - ac) : r2(base > 0 ? (x.cmv / base) * alvo : alvo / its.length);
    ac = r2(ac + v);
    const outros = extras ? (k === its.length - 1 ? r2(extras - acO) : r2(base > 0 ? (x.cmv / base) * extras : extras / its.length)) : 0;
    acO = r2(acO + outros);
    const n = ncmPeloNome(x.it.descricao) || { ncm: ncmPadrao, fonte: "padrão camiseta (produto não identificado)" };
    const desc = `${String(x.it.descricao || "PECA").toUpperCase()} - PEDIDO ${p.rotulo} ${p.numero}`.slice(0, 120);
    // até 99 peças a linha fecha no centavo com o unitário de 4 casas; acima disso, 1 peça vai numa linha de ajuste
    const u4 = Math.round((v / x.q) * 10000) / 10000;
    if (r2(x.q * u4) === v || x.q === 1) out.push({ descricao: desc, qtd: x.q, valorUnit: u4, outros, ncm: n.ncm, ncmFonte: n.fonte, ppId: p.id });
    else {
      const u = Math.round((v / x.q) * 100) / 100, resto = r2(v - r2((x.q - 1) * u));
      out.push({ descricao: desc, qtd: x.q - 1, valorUnit: u, outros, ncm: n.ncm, ncmFonte: n.fonte, ppId: p.id });
      out.push({ descricao: desc, qtd: 1, valorUnit: resto, ncm: n.ncm, ncmFonte: n.fonte, ppId: p.id });
    }
  });
  return out;
}

async function pedidosSelecionados(clienteId, ppIds) {
  const { pedidosDoCliente } = await import("@/lib/portalCliente");
  const todos = await pedidosDoCliente(Number(clienteId), null);
  const ids = new Set((ppIds || []).map(Number));
  return todos.filter((p) => ids.has(Number(p.id)));
}

// v1630 — tela fiscal da Meridian: clientes com portal e os pedidos deles (para escolher o que vai na NF)
export async function clientesEPedidosPortal(clienteId) {
  const { clientesComPortal } = await import("@/lib/portalCliente");
  const clientes = await clientesComPortal();
  const cid = Number(clienteId) || (clientes.find((c) => /WAY/i.test(c.nome)) || clientes[0])?.id || null;
  if (!cid) return { clientes, clienteId: null, pedidos: [] };
  const { pedidosDoCliente } = await import("@/lib/portalCliente");
  const ps = (await pedidosDoCliente(cid, null)).filter((p) => !["CANCELADO", "EM_ABERTO"].includes(p.status));
  const emit = await emitidasDoPortal(cid);
  const naNf = {};
  for (const e of emit) if (e.status === "AUTORIZADA") for (const n of e.pedidos) (naNf[n] ||= []).push(`${e.numero}${e.ambiente === "PRODUCAO" ? "" : " (homolog.)"}`);
  return { clientes, clienteId: cid, emitidas: emit,
    pedidos: ps.map((p) => ({ id: p.id, numero: p.numero, numeroMeridian: p.numeroMeridian, lancadoEm: p.lancadoEm, cliente: p.cliente, itens: p.itens.map((i) => i.descricao).join(" · "), status: p.situacao || p.status, pecas: p.pecas, cmv: p.cmv, adicionais: p.custosExtrasTotal || 0, nfs: naNf[p.numero] || [] })) };
}

export async function emitidasDoPortal(clienteId) {
  const l = await prisma.nfeEmissao.findMany({ where: { origem: "PORTAL" }, orderBy: { id: "desc" }, take: 200 });
  return l.filter((x) => Number(x.dados?.portal?.clienteId) === Number(clienteId))
    .map((x) => ({ id: x.id, empresa: x.empresa, ambiente: x.ambiente, serie: x.serie, numero: x.numero, status: x.status, cStat: x.cStat, xMotivo: x.xMotivo, protocolo: x.protocolo, valor: Number(x.valor), createdAt: x.createdAt, pedidos: (x.dados?.portal?.pedidos || []).map((p) => p.numero) }));
}

export async function rascunhoNfePortal(clienteId, ppIds) {
  const c = await prisma.cliente.findUnique({ where: { id: Number(clienteId) } }).catch(() => null);
  if (!c) return { error: "Cliente do portal não encontrado no cadastro." };
  const pps = await pedidosSelecionados(clienteId, ppIds);
  if (!pps.length) return { error: "Escolha ao menos um pedido." };
  const rotulo = /WAY/i.test(c.razaoSocial || c.nomeFantasia || "") ? "WAY" : "PORTAL";
  const t = await dadosTributarios();
  const emit = t.empresas.MERIDIAN;
  const avisos = [];
  const pad14 = (x) => (x.length > 11 && x.length < 14 ? x.padStart(14, "0") : x);
  const doc = pad14(dig(c.cnpj));
  if (!doc) avisos.push("O cadastro do cliente está sem CNPJ/CPF: preencha abaixo ou complete o cadastro.");
  const dest = { cnpj: doc.length === 14 ? doc : "", cpf: doc.length === 11 ? doc : "", nome: c.razaoSocial || c.nomeFantasia || "", ie: c.inscricaoEstadual || "",
    logradouro: c.logradouro || "", numero: c.numero || "", complemento: c.complemento || "", bairro: c.bairro || "", municipio: c.municipio || "",
    uf: (c.uf || "MG").toUpperCase(), cep: c.cep || "", codigoMunicipio: ibgeMunicipio(c.municipio, c.uf), email: c.emailNf || "", telefone: dig(c.telefones).slice(0, 11) };
  if (!dest.logradouro || !dest.municipio || dig(dest.cep).length !== 8) avisos.push("Endereço do cliente incompleto: use \"Completar cadastro\" ou preencha o destinatário.");
  let sit = null;
  if (doc) { try { const { situacaoIcms } = await import("@/lib/contribuinte"); sit = await situacaoIcms({ cnpj: doc, uf: dest.uf, clienteId: c.id }); } catch (e) { sit = { error: e.message }; } }
  const contrib = sit && !sit.error ? !!sit.contribuinte : !!(dest.ie && !/ISENT/i.test(dest.ie));
  if (sit?.error) avisos.push(`Não consegui confirmar se o cliente é contribuinte do ICMS (${sit.error}). Considerei ${contrib ? "contribuinte, pela IE do cadastro" : "NÃO contribuinte"}: confira.`);
  if (contrib && sit?.ie) dest.ie = sit.ie;
  if (!contrib) dest.ie = "";
  const nat = await naturezaPara("VENDA");
  const fora = dest.uf !== "MG";
  const difalUf = fora && !contrib ? dest.uf : null;
  const cfop = difalUf ? "6107" : (fora ? nat?.cfopForaEstado : nat?.cfopEstado) || (fora ? "6101" : "5101");
  // itens
  const ordem = [...pps].sort((a, b) => String(a.numero).localeCompare(String(b.numero)));
  const itens = [];
  // v1641 — a NF é da Meridian para o cliente do portal, não para os clientes finais: uma linha por produto e preço,
  //   somando os pedidos (os números dos pedidos vão nas informações complementares)
  const porProd = new Map();
  for (const p of ordem) for (const l of linhasDoPedido({ ...p, rotulo })) {
    const desc = l.descricao.replace(/\s+-\s+PEDIDO\s+.*$/i, "").trim();
    const k = `${desc}|${l.ncm}|${l.valorUnit}`;
    const g = porProd.get(k) || { ...l, descricao: desc, qtd: 0, outros: 0, pedidos: [] };
    g.qtd += l.qtd; g.outros = r2(g.outros + (l.outros || 0)); if (!g.pedidos.includes(p.numero)) g.pedidos.push(p.numero);
    porProd.set(k, g);
  }
  let nProd = 0;
  for (const g of porProd.values()) itens.push({ ...g, codigo: `${rotulo}-${String(++nProd).padStart(2, "0")}`, codigoProduto: "", tam: "", gtin: "", cfop, unidade: "UN", pedida: g.qtd, faturada: 0 });
  const total = r2(itens.reduce((s, i) => s + r2(i.qtd * i.valorUnit) + (i.outros || 0), 0));
  const totalCmv = r2(pps.reduce((s, p) => s + Number(p.cmv || 0), 0));   // v1636 — itens + adicionais (vOutro)
  if (Math.abs(total - totalCmv) > 0.005) avisos.push(`Soma das linhas (${brl(total)}) diferente do CMV dos pedidos (${brl(totalCmv)}): confira.`);
  if (itens.some((i) => /^padrão camiseta/.test(i.ncmFonte))) avisos.push("Há produto não identificado com NCM de camiseta (6109.10.00): confira.");
  const semCmv = pps.filter((p) => !(Number(p.cmv) > 0)); if (semCmv.length) avisos.push(`Pedido sem CMV: ${semCmv.map((p) => p.numero).join(", ")}.`);
  const canc = pps.filter((p) => p.status === "CANCELADO"); if (canc.length) avisos.push(`Pedido CANCELADO na seleção: ${canc.map((p) => p.numero).join(", ")}.`);
  // NF já emitida com algum destes pedidos
  const emitidas = await emitidasDoPortal(clienteId);
  const ja = emitidas.filter((e) => e.status === "AUTORIZADA" && e.ambiente === (emit.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO") && e.pedidos.some((n) => ordem.some((p) => p.numero === n)));
  if (ja.length) avisos.unshift(`ATENÇÃO: já existe NF autorizada com algum destes pedidos: ${ja.map((e) => `NF ${e.numero} (pedidos ${e.pedidos.join(", ")})`).join("; ")}.`);
  // contas a receber já existentes dos pedidos (pedido de venda da Meridian)
  const nums = ordem.map((p) => p.numeroMeridian).filter(Boolean);
  const contas = nums.length ? await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: { not: "CANCELADO" }, OR: nums.map((n) => ({ chaveImport: { startsWith: `PED|${n}|` } })) }, select: { valor: true } }).catch(() => []) : [];
  const jaReceber = r2(contas.reduce((s, x) => s + Number(x.valor || 0), 0));
  const dup = jaReceber > 0 ? [] : [{ venc: hojeBR(), valor: total }];
  avisos.push(jaReceber > 0
    ? `Os pedidos já têm ${contas.length} conta(s) a receber na Meridian (${brl(jaReceber)}): a NF entra no movimento fiscal SEM criar contas novas.`
    : `Sem contas a receber dos pedidos: a NF cria uma conta a receber à vista (PIX) de ${brl(total)}.`);
  const crt3 = String(emit.crt) === "3";
  const extrasTxt = ordem.filter((p) => p.custosExtrasTotal).map((p) => `${p.numero}: ${(p.custosExtras || []).map((x) => `${String(x.descricao || "custo adicional").toUpperCase()} ${brl(x.valor)}`).join(", ")}`).join("; ");
  const infCpl = [`Pedidos ${rotulo === "WAY" ? "Loja Way" : "do portal"}: ${ordem.map((p) => `${p.numero}${p.numeroMeridian ? ` (PV ${p.numeroMeridian})` : ""}`).join(", ")}`,
    ...(extrasTxt ? [`Custos adicionais (outras despesas acessorias): ${extrasTxt}`] : []),
    crt3 ? "Empresa detentora de Regime Especial de Tributacao do Estado de Minas Gerais conforme e-PTA-RE 45.000047072-14" : "Documento emitido por ME ou EPP optante pelo Simples Nacional."].join(" | ");
  let difal = null;
  if (difalUf) {
    const pd = parametrosDifal(difalUf);
    if (!pd) avisos.push(`Sem a tabela de DIFAL da UF ${difalUf}: fale com a contabilidade antes de emitir.`);
    else { const est = difalItem(total, difalUf); difal = { uf: difalUf, tipo: pd.tipo, inter: pd.inter, interna: pd.interna, fcp: pd.fcp, guia: pd.guia, link: pd.link, vICMSUFDest: est.vICMSUFDest, vFCPUFDest: est.vFCPUFDest }; }
  }
  const extras = r2(pps.reduce((s, p) => s + Number(p.custosExtrasTotal || 0), 0));
  avisos.push(`NF única de ${ordem.length} pedido(s), ${itens.reduce((s, i) => s + i.qtd, 0)} peças, pelo valor da FPP × peças${extras ? ` + custos adicionais de ${brl(extras)} como outras despesas acessórias (vOutro) nas linhas dos pedidos ${pps.filter((p) => p.custosExtrasTotal).map((p) => p.numero).join(", ")}` : ""}. Não muda o status dos pedidos.`);
  const contribuinte = sit && !sit.error ? { contribuinte: contrib, ie: sit.ie || null, situacao: sit.situacao, fonte: sit.fonte, em: sit.em } : { contribuinte: contrib, situacao: "NÃO CONFIRMADO" };
  return {
    pedido: { numero: `${rotulo} ${ordem.map((p) => p.numero).join(", ")}`, cliente: dest.nome, total, entrada: 0, entradaRestante: 0, status: null },
    estrutura: jaReceber > 0 ? [] : [{ dias: 0, uteis: false, fr: 1, venc: hojeBR() }], pcp: null,
    portal: { clienteId: c.id, ppIds: ordem.map((p) => p.id), pedidos: ordem.map((p) => ({ id: p.id, numero: p.numero, numeroMeridian: p.numeroMeridian, cmv: p.cmv, pecas: p.pecas })), jaReceber },
    nota: { empresa: "MERIDIAN", ambiente: emit.ambiente, natOp: nat?.nome || "VENDA DE PRODUCAO DO ESTABELECIMENTO", indPres: nat?.presenca ?? 9, indFinal: 1, dest, itens, difalUf, difal, contribuinte,
      pICMS: fora ? aliquotaIcms("MG", dest.uf) : 12, dup, tPag: "17", formaPedido: "PIX", modFrete: 9, volumes: [], transportadora: null, vFrete: 0, infCpl },
    avisos, emitidas,
  };
}

export async function emitirNfePortal(clienteId, ppIds, nota, u) {
  const quem = u?.nome || null;
  const rasc = await rascunhoNfePortal(clienteId, ppIds);
  if (rasc.error) return rasc;
  const d = { ...(nota.dest || {}) };
  d.uf = String(d.uf || "MG").toUpperCase();
  d.codigoMunicipio = ibgeMunicipio(d.municipio, d.uf) || d.codigoMunicipio;
  const foraUf = d.uf !== "MG", comIe = !!(d.ie && !/ISENT/i.test(d.ie));
  const difalUf = foraUf && !comIe ? d.uf : null;
  if (difalUf && !parametrosDifal(difalUf)) return { error: `Sem a tabela de DIFAL da UF ${difalUf}: fale com a contabilidade.` };
  if (difalUf) { d.indIEDest = 9; d.ie = ""; }
  for (const [k, rot] of [["logradouro", "endereço"], ["bairro", "bairro"], ["municipio", "município"], ["codigoMunicipio", "código IBGE do município"], ["cep", "CEP"]]) if (!String(d[k] || "").trim()) return { error: `Destinatário sem ${rot}.` };
  const itens = (nota.itens || []).filter((i) => num(i.qtd) > 0).map((i) => ({ tam: "", codigo: i.codigo, gtin: "", descricao: i.descricao, ncm: dig(i.ncm),
    cfop: difalUf ? ({ "6101": "6107", "6102": "6108" }[String(i.cfop)] || i.cfop) : i.cfop, unidade: i.unidade || "UN", qtd: num(i.qtd), valorUnit: num(i.valorUnit), desconto: num(i.desconto), outros: num(i.outros), pICMS: foraUf ? aliquotaIcms("MG", d.uf) : num(nota.pICMS) || 12 }));
  if (!itens.length) return { error: "Nenhum item com quantidade nesta nota." };
  if (itens.some((i) => i.ncm.length !== 8)) return { error: "Há item sem NCM (8 dígitos)." };
  const total = r2(itens.reduce((s, i) => s + r2(i.qtd * i.valorUnit) - i.desconto + (i.outros || 0), 0) + num(nota.vFrete));
  const dup = (nota.dup || []).map((x) => ({ venc: x.venc, valor: num(x.valor) })).filter((x) => x.valor > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.venc));
  if (r2(dup.reduce((s, x) => s + x.valor, 0)) > total + 0.01) return { error: "As duplicatas passam do total da nota." };
  const aprazo = dup.some((x) => x.venc > hojeBR());
  const n = { natOp: nota.natOp, indPres: Number(nota.indPres ?? 9), indFinal: difalUf ? 1 : Number(nota.indFinal ?? 1), dest: d, itens, difalUf,
    modFrete: Number(nota.modFrete ?? 9), volumes: (Array.isArray(nota.volumes) ? nota.volumes : nota.volumes ? [nota.volumes] : []).filter((v) => num(v.qVol) > 0),
    transportadora: nota.transportadora?.nome ? nota.transportadora : null, vFrete: num(nota.vFrete), infCpl: nota.infCpl, dup, pag: [{ indPag: aprazo ? 1 : 0, tPag: nota.tPag || "17" }] };
  const r = await emitir(n, { empresa: "MERIDIAN", ambiente: nota.ambiente, quem, origem: "PORTAL", pedidoNumero: null });
  if (r.nota?.id) { try { const e0 = await prisma.nfeEmissao.findUnique({ where: { id: r.nota.id }, select: { dados: true } });
    await prisma.nfeEmissao.update({ where: { id: r.nota.id }, data: { dados: { ...(e0?.dados || {}), portal: { clienteId: Number(clienteId), pedidos: rasc.portal.pedidos } } } }); } catch (e) { console.log("nfe portal/dados:", e.message); } }
  if (r.ok && r.nota?.ambiente === "PRODUCAO") {
    const { registrarNoFaturamento } = await import("@/lib/nfePedido");
    const semContas = rasc.portal.jaReceber > 0 || !dup.length;
    try { r.faturamento = await registrarNoFaturamento(r.nota.id, { numero: null, status: null }, 0, u, semContas ? { semContas: true, semCasar: true, motivo: "NF DOS PEDIDOS DO PORTAL · CONTAS JÁ NOS PEDIDOS" } : { semCasar: true }); }
    catch (e) { r.faturamento = { erro: `NF autorizada, mas não entrou no movimento fiscal: ${e.message}` }; }
    try { await (await import("@/lib/nfPdfContas")).pdfNfeNasContas(r.nota.id, quem); } catch {}
    r.email = await (await import("@/lib/nfEnvioCliente")).enviarNfeAoCliente(r.nota.id, {}).catch((e) => ({ ok: false, erro: e.message }));
  }
  return r;
}
