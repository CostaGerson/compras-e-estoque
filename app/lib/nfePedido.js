// v1192 — NF-e a partir do pedido de venda: monta o rascunho (cliente, itens pela grade, NCM, CFOP, duplicatas,
//   frete e observações) para conferir na tela e emite pela SEFAZ-MG (lib/nfeEmissao).
import { prisma } from "@/lib/prisma";
import { dadosTributarios, naturezaPara, CLASSES_NCM } from "@/lib/tributario";
import { aliquotaIcms } from "@/lib/icmsInterestadual";
import { condicaoParaPagamento } from "@/lib/lancamentoSkill";
import { emitir } from "@/lib/nfeEmissao";
import { difalItem, parametrosDifal } from "@/lib/difal";   // v1267
// v1275 — forma de pagamento do pedido → meio de pagamento da NF-e (confirmado na emissão)
export const TPAG_DA_FORMA = { BOLETO_BRADESCO: "15", PIX: "17", TRANSFERENCIA: "18", CARTAO_CREDITO: "03", CARTAO_DEBITO: "04", DINHEIRO: "01", OUTRO: "99" };
import IBGE from "@/lib/municipiosIbge.json";

// código IBGE pelo nome do município + UF (tabela IBGE, 5.570 municípios)
export const ibgeMunicipio = (municipio, uf) => IBGE[String(uf || "").toUpperCase()]?.[String(municipio || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "")] || "";

const dig = (s) => String(s || "").replace(/\D/g, "");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => { if (v === "" || v == null) return 0; const s = String(v).trim(); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : 0; };
const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
function somaDias(iso, dias, uteis) {
  const d = new Date(`${iso}T12:00:00Z`);
  if (!uteis) { d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10); }
  let n = dias; while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (![0, 6].includes(d.getUTCDay())) n--; }
  return d.toISOString().slice(0, 10);
}
// NCM: item padrão (código do KM) → última NF de saída com o mesmo código → classe pelo nome da peça
async function mapaNcm(codigos) {
  const m = {};
  const ip = await prisma.itemPadrao.findMany({ where: { codigo: { in: codigos }, ncm: { not: null } }, select: { codigo: true, ncm: true } }).catch(() => []);
  for (const x of ip) if (dig(x.ncm).length === 8) m[x.codigo] = { ncm: dig(x.ncm), fonte: "item padrão" };
  if (codigos.some((c) => !m[c])) {
    const nfs = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", temXml: true }, orderBy: { id: "desc" }, take: 250, select: { xml: true } }).catch(() => []);
    for (const n of nfs) for (const [, cp, ncm] of String(n.xml || "").matchAll(/<cProd>([^<]+)<\/cProd>[\s\S]*?<NCM>(\d{8})<\/NCM>/g)) if (!m[cp]) m[cp] = { ncm, fonte: "NF anterior" };
  }
  return m;
}
const CLASSE_ALIAS = { CALCA: "CALÇA", "GUARDA PO": "GUARDA-PÓ", SUETER: "SUÉTER", BONE: "BONÉ", LENCO: "LENÇO", BLUSAO: "BLUSÃO DE FRIO", REGATA: "CAMISETA", MOLETOM: "AGASALHO", CORTA: "JAQUETA" };
export function ncmPeloNome(desc) {   // v1251 — exportada para o Bloco K
  const d = sem(desc);
  for (const [cl, ncm] of CLASSES_NCM) if (d.includes(sem(cl))) return { ncm, fonte: `classe ${cl}` };
  for (const [k, cl] of Object.entries(CLASSE_ALIAS)) if (d.includes(k)) { const c = CLASSES_NCM.find((x) => x[0] === cl); if (c) return { ncm: c[1], fonte: `classe ${cl}` }; }
  return null;
}

// quanto de cada item/tamanho já saiu em NF: produção = NFs casadas com o pedido (movimento fiscal);
// homologação = NF-e de teste autorizadas para o pedido (não mexem no faturamento)
export async function jaFaturado(p, ambiente, empresa = "MERIDIAN") {
  const { lerNfItens } = await import("@/lib/pedidos");
  if (empresa === "NORT") {   // v1381 — NF da NORT para o cliente: o que a NORT já faturou deste pedido (as NFs da Meridian para a NORT não contam)
    const l = await prisma.nfeEmissao.findMany({ where: { empresa: "NORT", pedidoNumero: p.numero, ambiente, status: "AUTORIZADA", NOT: { origem: { in: ["PEDIDO_ENTREGA", "PEDIDO_REMESSA"] } } }, select: { xml: true, numero: true } });
    const itens = [], nfs = [];
    for (const x of l) { nfs.push(String(x.numero)); itens.push(...lerNfItens(x.xml).itens); }
    return { itens, nfs, semXml: false };
  }
  const xmls = [];
  if (ambiente === "PRODUCAO") {
    const nfs = Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : [];
    const ids = nfs.map((x) => Number(x.fiscalNotaId)).filter(Boolean), chaves = nfs.map((x) => x.chave).filter((c) => /^\d{44}$/.test(String(c || "")));
    if (ids.length || chaves.length) xmls.push(...(await prisma.fiscalNota.findMany({ where: { OR: [{ id: { in: ids } }, { chave: { in: chaves } }] }, select: { xml: true, numero: true } })).map((x) => ({ xml: x.xml, numero: x.numero })));
  } else {
    xmls.push(...(await prisma.nfeEmissao.findMany({ where: { pedidoNumero: p.numero, ambiente: "HOMOLOGACAO", status: "AUTORIZADA", NOT: { origem: { in: ["PEDIDO_ENTREGA", "PEDIDO_REMESSA"] } } }, select: { xml: true, numero: true } })).map((x) => ({ xml: x.xml, numero: `${x.numero} (homologação)` })));
  }
  const itens = [], nfs = [];
  for (const x of xmls) {
    if (!x.xml) continue;
    nfs.push(String(x.numero));
    itens.push(...lerNfItens(x.xml).itens);
  }
  return { itens, nfs, semXml: (Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).length > xmls.length && ambiente === "PRODUCAO" };
}

export async function rascunhoNfePedido(numero, empresa = "MERIDIAN", { remessa = false, soSaldo = false } = {}) {   // v1735 — soSaldo: só a conferência do que falta faturar (chip FPD) · v1574 — remessa: NF de remessa (CFOP 5949/6949, sem duplicatas, não fatura o pedido)
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!p) return { error: `Pedido ${numero} não encontrado.` };
  const t = await dadosTributarios();
  const emit = t.empresas[empresa] || t.empresas.MERIDIAN;
  const avisos = [];
  // destinatário pelo CNPJ do pedido
  // v1249 — CNPJ sem os zeros à esquerda (12–13 dígitos, vindo do KM) volta a ter 14
  const pad14 = (x) => (x.length > 11 && x.length < 14 ? x.padStart(14, "0") : x);
  // v1381 — NF da NORT para o cliente final do pedido NORT: destinatário = cliente final (cadastro do pedido)
  const { pedidoNortInfo } = await import("@/lib/nortFaturamento");
  const nortF = await pedidoNortInfo(p);
  const paraCliente = empresa === "NORT" && !!nortF;
  const cfN = paraCliente ? ((await prisma.pp.findUnique({ where: { id: nortF.ppId }, select: { clienteFinal: true } }).catch(() => null))?.clienteFinal || {}) : null;
  if (paraCliente && nortF.estoque) avisos.push("Pedido de ESTOQUE da loja: a NORT não fatura para cliente por este pedido.");
  const doc0 = cfN ? dig(cfN.tipo === "PJ" ? cfN.cnpj : cfN.cpf || cfN.cnpj) : dig(p.cnpj), doc = pad14(doc0);
  let c = null;
  if (doc) {
    c = await prisma.cliente.findFirst({ where: { cnpj: { in: [...new Set([doc, doc0, p.cnpj])].filter(Boolean) } } }).catch(() => null);
    if (!c) { const h = (await prisma.cliente.findMany({ where: { cnpj: { not: null } }, select: { id: true, cnpj: true } })).find((x) => pad14(dig(x.cnpj)) === doc); if (h) c = await prisma.cliente.findUnique({ where: { id: h.id } }); }
  }
  if (!doc) avisos.push("O pedido está sem CNPJ/CPF do cliente.");
  else if (!c && !cfN) avisos.push("Cliente não encontrado no cadastro: preencha o endereço abaixo.");
  const dest = cfN ? (() => { const uf = String(cfN.uf || c?.uf || "MG").toUpperCase(), mun = String(cfN.cidade || c?.municipio || "").toUpperCase();
      return { cnpj: doc.length === 14 ? doc : "", cpf: doc.length === 11 ? doc : "", nome: String((cfN.tipo === "PJ" ? cfN.razaoSocial || cfN.nome : cfN.nome) || c?.razaoSocial || "").toUpperCase(), ie: cfN.ie || c?.inscricaoEstadual || "",
        logradouro: String(cfN.rua || c?.logradouro || "").toUpperCase(), numero: cfN.numero || c?.numero || "", complemento: String(cfN.complemento || c?.complemento || "").toUpperCase(), bairro: String(cfN.bairro || c?.bairro || "").toUpperCase(),
        municipio: mun, uf, cep: dig(cfN.cep || c?.cep), codigoMunicipio: ibgeMunicipio(mun, uf), email: cfN.email || c?.emailNf || "", telefone: dig(cfN.whatsapp || cfN.telefone || c?.telefones).slice(0, 11) }; })()
    : { cnpj: doc.length === 14 ? doc : "", cpf: doc.length === 11 ? doc : "", nome: c?.razaoSocial || p.cliente, ie: c?.inscricaoEstadual || "",
    logradouro: c?.logradouro || "", numero: c?.numero || "", complemento: c?.complemento || "", bairro: c?.bairro || "", municipio: c?.municipio || "",
    uf: (c?.uf || "MG").toUpperCase(), cep: c?.cep || "", codigoMunicipio: ibgeMunicipio(c?.municipio, c?.uf),
    email: c?.emailNf || "", telefone: dig(c?.telefones).slice(0, 11) };
  if (cfN && (!dest.nome || !doc || !dest.logradouro || !dest.municipio || dig(dest.cep).length !== 8)) avisos.push("Cliente final do pedido NORT com cadastro incompleto (CPF/CNPJ, endereço, cidade, CEP): preencha o destinatário abaixo antes de emitir.");
  if (!dest.codigoMunicipio && c) avisos.push(`Município "${c.municipio || ""}/${c.uf || ""}" do cliente não encontrado na tabela do IBGE: confira o nome.`);
  // v1267 — contribuinte do ICMS pela SEFAZ da UF do cliente (ou SINTEGRA); decide IE, CFOP e DIFAL
  let sit = null;
  if (doc && !soSaldo) { try { const { situacaoIcms } = await import("@/lib/contribuinte"); sit = await situacaoIcms({ cnpj: doc, uf: dest.uf, clienteId: c?.id }); } catch (e) { sit = { error: e.message }; } }
  const contrib = sit && !sit.error ? !!sit.contribuinte : !!(dest.ie && !/ISENT/i.test(dest.ie));
  if (sit?.error) avisos.push(`Não consegui confirmar se o cliente é contribuinte do ICMS (${sit.error}). Considerei ${contrib ? "contribuinte, pela IE do cadastro" : "NÃO contribuinte (sem IE no cadastro)"}: confira.`);
  if (contrib && sit?.ie) dest.ie = sit.ie;
  if (!contrib) dest.ie = "";
  // natureza e CFOP
  const nat = remessa ? ((await naturezaPara("REMESSA")) || { nome: "REMESSA", cfopEstado: "5949", cfopForaEstado: "6949" }) : paraCliente ? { nome: "VENDA DE MERCADORIA ADQUIRIDA", presenca: 9 } : await naturezaPara("VENDA");   // v1381 — NORT (comércio, Simples): revenda
  const fora = dest.uf !== "MG";
  const difalUf = fora && !contrib && !paraCliente ? dest.uf : null;   // v1576 — remessa para não contribuinte de outra UF também leva o grupo ICMSUFDest (rejeição 694)
  const cfop = remessa ? (fora ? nat.cfopForaEstado || "6949" : nat.cfopEstado || "5949") : paraCliente ? (fora ? (contrib ? "6102" : "6108") : "5102") : difalUf ? "6107" : (fora ? nat?.cfopForaEstado : nat?.cfopEstado) || (fora ? "6101" : "5101");
  // itens: uma linha por tamanho da grade (como o KM), código do item e " - TAM" na descrição
  // v1582 — pedido de faturamento (ex.: ANAC): pedido do mesmo cliente e mesma OC/empenho, com o valor a faturar, lançado com os itens do empenho
  //   (o de produção tem o mix real de peças). A NF (venda e remessa) sai com os itens, quantidades e preços dele.
  const pFat = nortF && !paraCliente ? null : await pedidoDeFaturamento(p);
  const semTam = (t) => (/^(ESP|UN|U|UNICO|ÚNICO|UNI)$/i.test(String(t || "").trim()) ? "" : t);
  const itensP = pFat ? (Array.isArray(pFat.itens) ? pFat.itens : []).map((it) => ({ ...it, grade: (it.grade || []).map((g) => ({ ...g, tam: semTam(g.tam) })) })) : Array.isArray(p.itens) ? p.itens : [];
  if (pFat) avisos.push(`Itens, quantidades e preços do pedido de faturamento ${pFat.numero} (${pFat.oc || "empenho"} · R$ ${Number(pFat.total).toFixed(2).replace(".", ",")}): a NF segue o empenho; a produção segue o pedido ${p.numero}.`);
  let pcp = null;
  const ncms = await mapaNcm([...new Set(itensP.map((i) => i.codigo).filter(Boolean))]);
  // v1364 — faturamento Meridian → NORT: NF com metade do custo de produção da FPP; o custo total vai no acerto NORT (sem duplicatas)
  const custoFpp = nortF && !paraCliente ? Object.fromEntries((await prisma.fpp.findMany({ where: { id: { in: itensP.map((i) => Number(i.fppId)).filter(Boolean) } }, select: { id: true, custoProducao: true } })).map((f) => [f.id, Number(f.custoProducao) || 0])) : {};
  const { mapaGtin, cargaInicialGtin } = await import("@/lib/gtin"); await cargaInicialGtin().catch(() => null);   // v1352
  const gtins = await mapaGtin(itensP.map((i) => i.codigo));
  const fat = await jaFaturado(p, emit.ambiente, paraCliente ? "NORT" : "MERIDIAN");
  // v1579 — "valor a faturar" diferente da soma dos itens (mix de produtos, ex.: ANAC): o preço de cada item é ajustado na mesma proporção
  const somaItensP = r2(itensP.reduce((a, it) => a + num(it.qtd) * (num(it.preco) || (num(it.total) && num(it.qtd) ? num(it.total) / num(it.qtd) : 0)), 0));
  const fatorMix = !(nortF && !paraCliente) && somaItensP > 0 && Number(p.total) > 0 && Math.abs(Number(p.total) - somaItensP) > 1 ? Number(p.total) / somaItensP : 1;
  if (fatorMix !== 1) avisos.push(`Valor a faturar do pedido (R$ ${Number(p.total).toFixed(2).replace(".", ",")}) diferente da soma dos itens (R$ ${somaItensP.toFixed(2).replace(".", ",")}): preços unitários ajustados na mesma proporção (×${fatorMix.toFixed(6).replace(".", ",")}).`);
  const itens = [];
  for (const it of itensP) {
    const preco0 = num(it.preco) || (num(it.total) && num(it.qtd) ? r2(num(it.total) / num(it.qtd)) : 0);
    const preco = nortF && !paraCliente ? r2((custoFpp[Number(it.fppId)] || 0) / 2) : fatorMix !== 1 ? Math.round(preco0 * fatorMix * 10000) / 10000 : preco0;   // v1579 — valor a faturar (mix de produtos)
    const n = (it.codigo && ncms[it.codigo]) || ncmPeloNome(it.descricao) || { ncm: "61091000", fonte: "padrão camiseta (produto não identificado)" };   // v1369
    const grade = (it.grade || []).filter((g) => num(g.qtd) > 0);
    const linhas = grade.length ? grade.map((g) => ({ tam: g.tam, qtd: num(g.qtd), cod: String(g.cod || "").trim() })) : [{ tam: null, qtd: num(it.qtd), cod: "" }];
    for (const l of linhas) {
      if (!l.qtd) continue;
      const tam = String(l.tam || "").toUpperCase();
      // v1263 — código especial do cliente (por tamanho) vai no cProd no lugar do nosso código
      const codNf = l.cod || it.codigo || "";
      itens.push({ idx: itensP.indexOf(it), codigo: codNf, codigoProduto: it.codigo || "", base: it.descricao, codEspecial: !!l.cod, tam: l.tam || "", descricao: l.tam ? `${it.descricao} - ${l.tam}` : it.descricao, gtin: gtins[`${it.codigo || ""}|${tam}`] || gtins[`${codNf}|${tam}`] || "", ncm: n?.ncm || "", ncmFonte: n?.fonte || "", cfop, unidade: "UN",
        pedida: l.qtd, faturada: 0, qtd: l.qtd, valorUnit: preco });
    }
  }
  // v1735 — desconta o já faturado casando pela descrição + tamanho e pelo código (item sem código também)
  const { casarFaturado, prontasPorItem, conferirPronto } = await import("@/lib/saldoNf");
  const semPar = casarFaturado(itens, fat.itens);
  for (const i of itens) i.qtd = Math.max(0, i.pedida - i.faturada);
  if (semPar.length) avisos.push(`Há itens nas NFs já emitidas que não achei neste pedido (o saldo não os desconta): ${semPar.slice(0, 6).map((x) => `${x.descricao} (${x.qtd})`).join(", ")}${semPar.length > 6 ? ` e mais ${semPar.length - 6}` : ""}. Confira.`);
  // v1579 — mix: fecha o valor a faturar no centavo (ajusta o unitário de uma linha cuja quantidade permite)
  if (fatorMix !== 1) {
    const qt = (i) => (remessa ? i.pedida : i.qtd);
    if (itens.every((i) => qt(i) === i.pedida)) {
      const dif = r2(Number(p.total) - itens.reduce((a, i) => a + r2(qt(i) * i.valorUnit), 0));
      if (dif && Math.abs(dif) < 5) {
        const l = itens.find((i) => qt(i) > 0 && Math.abs(Math.round((dif / qt(i)) * 10000) / 10000 * qt(i) - dif) < 0.00001);
        if (l) l.valorUnit = Math.round((l.valorUnit + dif / qt(l)) * 10000) / 10000;
      }
    }
  }
  // v1357 — terceiros envolvidos com nota de entrega: venda à ordem (CFOP 5118/6118 quando é por conta e ordem) e as notas de entrega depois
  let terceiros = null;
  try {
    const { pedidoTemEntregaFiscal, locaisFiscais, cfopVendaOrdem } = await import("@/lib/nfeTerceiros");
    if (pedidoTemEntregaFiscal(p)) {
      const ls = locaisFiscais(p);
      const ordem = ls.some((e) => e.documento === "CONTA_ORDEM");
      if (ordem) for (const i of itens) i.cfop = cfopVendaOrdem(i.cfop);
      terceiros = { locais: ls.map((e) => ({ k: e.k, nome: e.local || e.destinatario?.nome, documento: e.documento, doc: e.destinatario?.doc || null })), ordem,
        texto: `MERCADORIA ENTREGUE ${ordem ? "POR CONTA E ORDEM DO ADQUIRENTE " : ""}EM: ${ls.map((e) => `${String(e.destinatario?.nome || e.local || "").toUpperCase()}${e.destinatario?.doc ? ` (CNPJ/CPF ${e.destinatario.doc})` : ""}`).join("; ")}. AS NOTAS DE ENTREGA SERAO INFORMADAS POR CARTA DE CORRECAO.` };
      avisos.push(`Entrega com terceiros por nota fiscal: esta é a NF de VENDA para o cliente${ordem ? " (CFOP de venda à ordem)" : ""}. Depois de autorizada, o ERP emite as notas de entrega de cada local (${ls.length}) e registra a carta de correção com os números delas.`);
      if (ls.some((e) => !e.destinatario?.doc)) avisos.push("Há local de entrega sem CNPJ/CPF do destinatário: complete no pedido antes das notas de entrega.");
    }
  } catch (e) { console.log("nfe/terceiros:", e.message); }
  if (fat.nfs.length) avisos.push(`Já faturado neste pedido: NF ${fat.nfs.join(", ")}. As quantidades abaixo são o saldo; ajuste o que vai nesta nota.`);
  if (fat.semXml) avisos.push("Há NF casada com o pedido sem XML: o saldo por tamanho pode não descontá-la. Confira.");
  // peças concluídas na expedição (PCP) e ainda não faturadas: o casamento não deixa faturar além disso
  if (!paraCliente) try { const { pecasDoPedidoInfo } = await import("@/lib/faturamentoCasamento"); const info = await pecasDoPedidoInfo(p); if (info.emPcp) pcp = { concluidas: info.concluidas, faturadas: info.faturadas, livres: info.livres, total: info.total }; } catch {}
  // v1735 — pedido × faturado × pronto no PCP, item a item; "nesta NF" já vem só com o que está pronto
  let conferencia = null;
  if (pcp && !pFat && !remessa) {
    const c = conferirPronto(itens, prontasPorItem(p, itensP.map((it, idx) => ({ idx, descricao: it.descricao, qtd: num(it.qtd) || (it.grade || []).reduce((a, g) => a + num(g.qtd), 0) }))));
    conferencia = c.conf; avisos.push(...c.avisos);
    for (const i of itens) i.pronto = i.qtd;
  }
  if (soSaldo) return { numero: p.numero, conferencia, pcp, avisosSaldo: [semPar.length ? `Há ${semPar.reduce((a, x) => a + x.qtd, 0)} peça(s) nas NFs emitidas que não achei neste pedido.` : null, fat.semXml ? "Há NF casada com o pedido sem XML: o saldo pode não descontá-la." : null].filter(Boolean) };
  if (!itens.length) avisos.push("O pedido não tem itens com quantidade.");
  if (itens.length && !itens.some((i) => i.pedida > i.faturada)) avisos.push("Tudo o que foi pedido já foi faturado.");
  else if (conferencia && itens.length && !itens.some((i) => i.qtd > 0)) avisos.push("Nada pronto para faturar agora: o que falta ainda está em produção no PCP.");
  if (itens.some((i) => !i.ncm)) avisos.push("Há itens sem NCM: preencha antes de emitir.");
  if (itens.some((i) => /^padrão camiseta/.test(i.ncmFonte))) avisos.push(`Produto não identificado com NCM de camiseta (6109.10.00): ${[...new Set(itens.filter((i) => /^padrão camiseta/.test(i.ncmFonte)).map((i) => i.descricao.replace(/\s+-\s+[^-]+$/, "")))].join(", ")}. Confira.`);   // v1369
  if (itens.some((i) => !i.valorUnit)) avisos.push("Há itens sem preço.");
  const total = r2(itens.reduce((s, i) => s + i.qtd * i.valorUnit, 0));
  const totalPedido = r2(itens.reduce((s, i) => s + i.pedida * i.valorUnit, 0)) || Number(p.total) || total;
  // duplicatas: a estrutura da condição (prazos e fração de cada parcela) aplicada ao valor desta nota.
  // A entrada já recebida é abatida das primeiras notas até acabar (como o movimento fiscal faz com o KM).
  const pg = p.pagamento?.parcelas?.length ? p.pagamento : condicaoParaPagamento(p.condicao, totalPedido, p.emissao);
  const entrada = num(p.entradaValor ?? pg?.entrada?.valor);
  const abatida = r2((Array.isArray(p.entradaAbatidaNfs) ? p.entradaAbatidaNfs : []).reduce((s2, x) => s2 + num(x.valor), 0));
  const entradaRestante = r2(Math.max(0, entrada - abatida));
  const parc = pg?.parcelas || [];
  const baseParc = Math.max(0.01, totalPedido - entrada);
  const fixo = parc.reduce((s2, x) => s2 + num(x.valor), 0), semValor = parc.filter((x) => !num(x.valor)).length;
  let estrutura = parc.map((x) => ({ dias: Number(x.dias) || 0, uteis: x.tipo === "UTEIS", fr: num(x.valor) ? num(x.valor) / baseParc : semValor ? Math.max(0, baseParc - fixo) / baseParc / semValor : 0 }));
  const somaFr = estrutura.reduce((s2, x) => s2 + x.fr, 0);
  estrutura = somaFr > 0 ? estrutura.map((x) => ({ ...x, fr: x.fr / somaFr })).filter((x) => x.fr > 0) : [];
  if (!estrutura.length) { estrutura = [{ dias: 30, uteis: false, fr: 1 }]; avisos.push("Sem condição de pagamento no pedido: deixei uma duplicata de 30 dias. Confira."); }
  const hoje = hojeBR();
  estrutura = estrutura.map((x) => ({ ...x, venc: somaDias(hoje, x.dias, x.uteis) }));
  const dup = remessa || (nortF && !paraCliente) ? [] : duplicatas(total, entradaRestante, estrutura);
  if (remessa) { for (const i of itens) i.qtd = i.pedida; avisos.unshift(`NF de REMESSA (CFOP ${cfop}): sem duplicatas e sem contas a receber; não conta como faturamento do pedido. Quantidades = o pedido inteiro: ajuste o que vai nesta remessa.`); }
  if (paraCliente) avisos.push(`NF da NORT para o cliente final${fat.nfs.length ? "" : ""}: venda de mercadoria adquirida (CFOP ${cfop}), pelo preço do pedido. A conta a receber do cliente continua no financeiro da NORT.`);
  if (nortF && !paraCliente) {
    avisos.push(`Faturamento para a NORT${nortF.estoque ? " (pedido de ESTOQUE da loja: ao faturar, as peças entram no estoque da SEDE)" : " (produção para cliente da NORT: fica disponível para entrega no Portal NORT)"}: a NF sai com METADE do custo de produção da FPP e sem duplicatas; a conta a receber da NORT (acerto) sai com o custo total.`);
    if (itensP.some((i) => !custoFpp[Number(i.fppId)])) avisos.push("Há item sem FPP ou com FPP sem custo de produção: o preço ficou zerado. Confira antes de emitir.");
  }
  // frete
  const ft = sem(p.freteTipo);
  const modFrete = p.formaEntrega === "PROPRIA" ? 3 : p.formaEntrega === "RETIRADA" ? 4 : /FOB/.test(ft) ? 1 : /CIF/.test(ft) ? 0 : p.formaEntrega === "TRANSPORTADORA" ? 0 : 3;
  const crt3 = String(emit.crt) === "3";
  const obs = [`Pedido ${p.numero}${p.oc ? ` - OC ${p.oc}` : ""}`, p.nfObs, crt3 ? "Empresa detentora de Regime Especial de Tributacao do Estado de Minas Gerais conforme e-PTA-RE 45.000047072-14" : "Documento emitido por ME ou EPP optante pelo Simples Nacional."].filter(Boolean).join(" | ");
  const indIEDest = contrib ? 1 : 9;
  const contribuinte = sit && !sit.error ? { contribuinte: contrib, ie: sit.ie || null, situacao: sit.situacao, fonte: sit.fonte, em: sit.em } : { contribuinte: contrib, situacao: "NÃO CONFIRMADO" };
  let difal = null;
  if (difalUf) {
    const pd = parametrosDifal(difalUf);
    if (!pd) avisos.push(`Sem a tabela de DIFAL da UF ${difalUf}: fale com a contabilidade antes de emitir.`);
    else {
      const est = remessa ? { vICMSUFDest: 0, vFCPUFDest: 0 } : difalItem(total, difalUf);   // v1577 — remessa: zerado
      difal = { uf: difalUf, tipo: pd.tipo, inter: pd.inter, interna: pd.interna, fcp: pd.fcp, guia: pd.guia, link: pd.link, vICMSUFDest: est.vICMSUFDest, vFCPUFDest: est.vFCPUFDest };
      avisos.push(`Cliente NÃO contribuinte do ICMS${sit?.fonte ? ` (${sit.fonte})` : ""}: ${remessa ? `remessa para ${difalUf} leva o grupo do ICMS da UF de destino ZERADO (exigência da SEFAZ); o DIFAL fica na NF de venda` : `venda para ${difalUf} sai com CFOP 6107 e DIFAL`}. Estimativa sobre esta nota: DIFAL R$ ${est.vICMSUFDest.toFixed(2)}${est.vFCPUFDest ? ` + FCP R$ ${est.vFCPUFDest.toFixed(2)}` : ""} (${difalUf === "SP" ? "DARE" : difalUf === "ES" ? "DUA" : "GNRE"} cód. ${pd.guia}). A guia paga segue com a mercadoria.`);
    }
  }
  return {
    pedido: { numero: p.numero, cliente: p.cliente, total: Number(p.total), condicao: p.condicao, oc: p.oc, entrada, entradaRestante, status: p.status }, estrutura, pcp, conferencia,
    nota: { empresa, ambiente: emit.ambiente, remessa: remessa || undefined, natOp: nat?.nome || "VENDA DE PRODUCAO DO ESTABELECIMENTO", indPres: nat?.presenca ?? 9, indFinal: 1, dest, itens, difalUf, difal, contribuinte,
      pICMS: fora ? aliquotaIcms("MG", dest.uf) : 12, dup, tPag: remessa || (nortF && !paraCliente) ? "90" : TPAG_DA_FORMA[p.pagamento?.forma] || "15", nort: nortF && !paraCliente ? nortF : null, nortCliente: paraCliente || undefined, formaPedido: p.pagamento?.forma || null, modFrete, volumes: [{ qVol: 1, esp: "FARDO", pesoB: "", pesoL: "" }], transportadora: null, vFrete: 0, infCpl: terceiros ? [obs, terceiros.texto].filter(Boolean).join(" | ") : obs, terceiros },
    avisos,
  };
}

// duplicatas de uma nota de valor V: abate a entrada ainda não abatida e reparte o resto pela estrutura (a última fecha a conta)
export function duplicatas(V, entradaRestante, estrutura) {
  const liquido = r2(Math.max(0, V - Math.min(entradaRestante || 0, V)));
  let acum = 0;
  return estrutura.map((x, i) => { const v = i === estrutura.length - 1 ? r2(liquido - acum) : r2(liquido * x.fr); acum = r2(acum + v); return { venc: x.venc, valor: v }; }).filter((x) => x.valor > 0);
}

export async function emitirNfePedido(numero, nota, u) {
  const quem = u?.nome || null;
  const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!p) return { error: `Pedido ${numero} não encontrado.` };
  if (nota?.origem !== "FECHAMENTO" && !nota?.remessa) { const bl = await (await import("@/lib/fechamentos")).bloqueioFechamento(p).catch(() => null); if (bl) return { error: bl }; }   // v1544
  // não passa do saldo de cada item/tamanho (pedido − já faturado)
  const remessa = !!nota.remessa;   // v1574
  const rasc = await rascunhoNfePedido(numero, nota.empresa === "NORT" ? "NORT" : "MERIDIAN", { remessa });
  if (!rasc.error && !remessa) {
    for (const i of nota.itens || []) {
      // v1720 — casa pela linha do pedido (idx); item sem código não pode cair na linha de outro produto sem código
      const mesmoTam = (x) => String(x.tam || "") === String(i.tam || "");
      const r = (i.idx != null ? rasc.nota.itens.find((x) => x.idx === i.idx && mesmoTam(x)) : null)
        || rasc.nota.itens.find((x) => x.codigo === i.codigo && mesmoTam(x) && x.descricao === i.descricao)
        || (i.codigo ? rasc.nota.itens.find((x) => x.codigo === i.codigo && mesmoTam(x)) : null);
      const saldoR = r ? Math.max(0, r.pedida - r.faturada) : 0;   // v1735 — r.qtd agora é só o que está pronto
      if (r && num(i.qtd) > saldoR + 0.0001) return { error: `${i.descricao}: ${num(i.qtd)} na nota, mas o saldo a faturar é ${saldoR} (pedido ${r.pedida}, já faturado ${r.faturada}).` };
    }
  }
  const cupom = Number(nota.modelo) === 65;   // v1382 — NFC-e (cupom): sem dados do cliente (CPF opcional), só dentro de MG
  const d = cupom ? (() => { const doc = dig(nota.dest?.cpf || nota.dest?.cnpj); return doc.length === 11 || doc.length === 14 ? { [doc.length === 11 ? "cpf" : "cnpj"]: doc, nome: nota.dest?.nome || "", uf: "MG", indIEDest: 9 } : { uf: "MG" }; })() : { ...(nota.dest || {}) };
  d.uf = String(d.uf || "MG").toUpperCase();
  d.codigoMunicipio = ibgeMunicipio(d.municipio, d.uf) || d.codigoMunicipio;
  // v1267 — fora de MG sem IE (não contribuinte): DIFAL na própria nota (grupo ICMSUFDest) e texto em infCpl
  const foraUf = d.uf && d.uf !== "MG", comIe = !!(d.ie && !/ISENT/i.test(d.ie));
  const difalUf = foraUf && !comIe ? d.uf : null;
  if (difalUf && !parametrosDifal(difalUf)) return { error: `Sem a tabela de DIFAL da UF ${difalUf}: fale com a contabilidade.` };
  if (difalUf) { d.indIEDest = 9; d.ie = ""; }
  if (!cupom) for (const [k, rot] of [["logradouro", "endereço"], ["bairro", "bairro"], ["municipio", "município"], ["codigoMunicipio", "código IBGE do município"], ["cep", "CEP"]]) if (!String(d[k] || "").trim()) return { error: `Destinatário sem ${rot}.` };
  const itens = (nota.itens || []).filter((i) => num(i.qtd) > 0).map((i) => ({ tam: i.tam, codigo: i.codigo, gtin: (() => { const g = String(i.gtin || "").replace(/\D/g, ""); return g.length === 11 ? `0${g}` : g; })(), descricao: i.descricao, ncm: dig(i.ncm), cfop: difalUf ? ({ "6101": "6107", "6102": "6108" }[String(i.cfop)] || i.cfop) : i.cfop, unidade: i.unidade || "UN",
    qtd: num(i.qtd), valorUnit: num(i.valorUnit), desconto: num(i.desconto), pICMS: foraUf ? aliquotaIcms("MG", d.uf) : num(nota.pICMS) || 12, xPed: p.oc ? String(p.oc).slice(0, 15) : undefined }));
  const total = r2(itens.reduce((s, i) => s + r2(i.qtd * i.valorUnit) - i.desconto, 0) + num(nota.vFrete));
  const dup = (nota.dup || []).map((x) => ({ venc: x.venc, valor: num(x.valor) })).filter((x) => x.valor > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.venc));
  const somaDup = r2(dup.reduce((s, x) => s + x.valor, 0));
  if (somaDup > total + 0.01) return { error: `As duplicatas (R$ ${somaDup.toFixed(2)}) passam do total da nota (R$ ${total.toFixed(2)}).` };
  const aprazo = dup.some((x) => x.venc > hojeBR());
  if (cupom) { for (const i of itens) i.cfop = String(i.cfop || "5102").replace(/^6/, "5"); }
  const n = {
    natOp: nota.natOp, indPres: cupom ? 1 : Number(nota.indPres ?? 9), indFinal: difalUf ? 1 : Number(nota.indFinal ?? 1), dest: d, itens, difalUf,
    modFrete: Number(nota.modFrete ?? 9), volumes: (Array.isArray(nota.volumes) ? nota.volumes : nota.volumes ? [nota.volumes] : []).filter((v) => num(v.qVol) > 0),
    transportadora: nota.transportadora?.nome ? nota.transportadora : null, vFrete: num(nota.vFrete), infCpl: nota.infCpl,
    dup: cupom ? [] : dup, pag: [{ indPag: cupom ? 0 : aprazo ? 1 : 0, tPag: cupom && ["90", ""].includes(String(nota.tPag || "")) ? "99" : nota.tPag || "15" }],   // v1245 — vPag = total da nota (com frete)
  };
  if (!itens.length) return { error: "Nenhum item com quantidade nesta nota." };
  if (cupom) { n.modFrete = 9; n.volumes = []; n.transportadora = null; n.vFrete = 0; }
  if (remessa) { n.dup = []; n.pag = [{ indPag: 0, tPag: "90" }]; n.difalZero = true; }   // v1577 — DIFAL só na NF de venda
  const r = await emitir(n, { empresa: nota.empresa === "NORT" ? "NORT" : "MERIDIAN", ambiente: nota.ambiente, quem, origem: remessa ? "PEDIDO_REMESSA" : "PEDIDO", pedidoNumero: p.numero, modelo: cupom ? 65 : 55 });
  // v1574 — remessa: só entra no movimento fiscal (sem contas, sem casar com o pedido) e vai para o e-mail de NF do cliente
  if (remessa) {
    if (r.ok && r.nota?.ambiente === "PRODUCAO") {
      try { r.faturamento = await registrarNoFaturamento(r.nota.id, p, 0, u, { semContas: true, semCasar: true, motivo: "NF DE REMESSA" }); } catch (e) { r.faturamento = { erro: `NF autorizada, mas não entrou no movimento fiscal: ${e.message}` }; }
      r.email = await (await import("@/lib/nfEnvioCliente")).enviarNfeAoCliente(r.nota.id, {}).catch((e) => ({ ok: false, erro: e.message }));
      try { await (await import("@/lib/pedidoEntrega")).registrarRemessa(p.numero, { numero: r.nota.numero, id: r.nota.id }); } catch (e) { console.log("remessa/entrega:", e.message); }   // v1578
    }
    r.remessa = true;
    return r;
  }
  // v1357 — itens com o índice do item do pedido e o tamanho: base das notas de entrega (terceiros)
  if (r.nota?.id) { try { const e0 = await prisma.nfeEmissao.findUnique({ where: { id: r.nota.id }, select: { dados: true } });
    await prisma.nfeEmissao.update({ where: { id: r.nota.id }, data: { dados: { ...(e0?.dados || {}), itensPedido: (nota.itens || []).filter((i) => num(i.qtd) > 0).map((i) => ({ idx: i.idx ?? null, tam: i.tam || "", codigo: i.codigo, descricao: i.descricao, ncm: dig(i.ncm), gtin: i.gtin || "", qtd: num(i.qtd), valorUnit: num(i.valorUnit) })) } } }); } catch (e) { console.log("nfe/itensPedido:", e.message); } }
  if (r.ok) { try { const { pedidoTemEntregaFiscal } = await import("@/lib/nfeTerceiros"); if (pedidoTemEntregaFiscal(p)) r.terceiros = true; } catch {} }
  // v1267 — DIFAL da nota autorizada: valores e o caminho da guia (a guia paga acompanha a mercadoria)
  if (r.ok && difalUf) {
    try { const e = await prisma.nfeEmissao.findUnique({ where: { id: r.nota.id }, select: { dados: true } }); const t = e?.dados?.totais?.difal; const pd = parametrosDifal(difalUf);
      if (t) r.difal = { ...t, guia: pd.guia, link: pd.link, tipoGuia: difalUf === "SP" ? "DARE" : difalUf === "ES" ? "DUA" : "GNRE" }; } catch {}
  }
  // v1364 — NORT: acerto do custo total, pedido faturado sem contas da NF, estoque da SEDE (pedido de estoque) e portal
  if (r.ok && r.nota?.ambiente === "PRODUCAO") {
    const { pedidoNortInfo, faturarNort } = await import("@/lib/nortFaturamento");
    const nf0 = await pedidoNortInfo(p);
    if (nf0 && nota.empresa === "NORT") {   // v1381 — NF da NORT para o cliente final: movimento fiscal da NORT (sem contas, sem casar com o pedido) e e-mail ao cliente
      try { r.faturamento = await registrarNoFaturamento(r.nota.id, p, 0, u, { semContas: true, semCasar: true }); } catch (e) { r.faturamento = { erro: `NF autorizada, mas não entrou no movimento fiscal: ${e.message}` }; }
      if (!cupom) r.email = await (await import("@/lib/nfEnvioCliente")).enviarNfeAoCliente(r.nota.id, {}).catch((e) => ({ ok: false, erro: e.message }));
      r.nortCliente = true; r.cupom = cupom || undefined;
      // v1539 — faturado ao cliente: o restante da venda (base NF/entrega) entra agora no contas a receber da NORT/loja
      try { r.restante = await (await import("@/lib/entradaPedido")).liberarRestante(p.numero, quem); } catch (e) { console.log("nfe nort/restante:", e.message); }
      return r;
    }
    if (nf0) {
      try { r.faturamento = await registrarNoFaturamento(r.nota.id, p, 0, u, { semContas: true }); } catch (e) { r.faturamento = { erro: `NF autorizada, mas não entrou no movimento fiscal: ${e.message}` }; }
      try { r.nort = await faturarNort(p.numero, r.nota.id, nota.itens, u); } catch (e) { r.nort = { erro: e.message }; }
      try { r.restante = await (await import("@/lib/entradaPedido")).liberarRestante(p.numero, quem); } catch (e) { console.log("nfe meridian-nort/restante:", e.message); }   // v1539
      try { await (await import("@/lib/nfPdfContas")).pdfNfeNasContas(r.nota.id, quem); } catch {}
      return r;
    }
  }
  // produção: a NF autorizada entra no movimento fiscal, gera as contas a receber e casa com o pedido (parcial ou completo)
  if (r.ok && r.nota?.ambiente === "PRODUCAO") {
    try { r.faturamento = await registrarNoFaturamento(r.nota.id, p, r2(Math.min(rasc.pedido?.entradaRestante || 0, Math.max(0, total - somaDup))), u);
      // v1275 — pagamento em boleto (tPag 15): registro no Bradesco de cada conta criada + PDF anexado (vai para a guia Remessa)
      if (String(nota.tPag || "15") === "15" && dup.length) {
        const em = await prisma.nfeEmissao.findUnique({ where: { id: r.nota.id }, select: { chave: true } });
        const fn = em?.chave ? await prisma.fiscalNota.findFirst({ where: { OR: [{ chave: em.chave }, { chaveRegistro: em.chave }] }, select: { id: true } }) : null;
        if (fn) r.boletos = await (await import("@/lib/boletos")).emitirBoletosDaNota(fn.id, quem).catch((e) => ({ erros: [e.message] }));
      }
    }
    catch (e) { r.faturamento = { erro: `NF autorizada, mas não entrou no faturamento: ${e.message}. Suba o XML em "Incluir faturamento".` }; }
    try { await (await import("@/lib/nfPdfContas")).pdfNfeNasContas(r.nota.id, quem); } catch (e) { console.log("nfe/pdf contas:", e.message); }   // v1307 — DANFE nos anexos das contas
    // v1283 · v1284 — DANFE + XML + PDF dos boletos para o e-mail de NF do cliente (depois do faturamento, para os boletos irem junto)
    r.email = await (await import("@/lib/nfEnvioCliente")).enviarNfeAoCliente(r.nota.id, { boletoIds: r.boletos?.contas || [] }).catch((e) => ({ ok: false, erro: e.message }));
  }
  return r;
}

export async function registrarNoFaturamento(emissaoId, p, entradaAbate, u, op = {}) {
  const x = await prisma.nfeEmissao.findUnique({ where: { id: emissaoId } });
  if (!x?.xmlProc) return { erro: "NF sem protocolo." };
  const { analisar, gravar } = await import("@/lib/fiscal");
  const a = await analisar([{ nome: `${x.chave}-procNFe.xml`, xml: x.xmlProc }]);
  const n = a.notas?.[0];
  if (!n) return { erro: a.erros?.join(" · ") || "XML não lido pelo movimento fiscal." };
  // as duplicatas da nota já vêm sem a entrada: desfaz o abatimento automático e registra o abatimento desta nota
  for (const pc of n.parcelas || []) if (pc.valorNf != null) { pc.valor = pc.valorNf; pc.marcado = true; }
  n.entradaPedido = entradaAbate > 0 ? { pedido: p.numero, pedidoId: p.id, abate: entradaAbate, aviso: `ENTRADA DO PEDIDO ${p.numero} ABATIDA: R$ ${entradaAbate.toFixed(2).replace(".", ",")}`, critica: null } : null;
  if (op.semContas) { n.parcelas = []; n.decisao = "REGISTRAR"; n.motivoSemConta = op.motivo || (op.semCasar ? "NF DA NORT AO CLIENTE FINAL" : "NF PARA A NORT · CONTA NO ACERTO NORT"); }   // v1381 — NF para a NORT (o acerto é a conta) e NF da NORT ao cliente: sem contas a receber pela nota
  const g = await gravar([{ ...n, pedidoCasar: !op.semCasar && p.status === "ANDAMENTO" ? p.numero : undefined }], u);
  const res = Array.isArray(g) ? g[0] : g?.resultados?.[0] || g;
  return { ok: true, resultado: res };
}

export async function nfesDoPedido(numero) {
  const l = await prisma.nfeEmissao.findMany({ where: { pedidoNumero: String(numero) }, orderBy: { id: "desc" } });
  return l.map((x) => ({ id: x.id, empresa: x.empresa, ambiente: x.ambiente, serie: x.serie, numero: x.numero, status: x.status, cStat: x.cStat, xMotivo: x.xMotivo, protocolo: x.protocolo, valor: Number(x.valor), createdAt: x.createdAt }));
}

// v1582 — pedido de faturamento do pedido de produção: outro pedido do mesmo cliente (CNPJ) e mesma OC/empenho, com o mesmo valor a faturar,
// ou indicado em kmNumeros. Só vale quando os itens dele somam o valor a faturar e o de produção não.
export async function pedidoDeFaturamento(p) {
  if (!p?.numero) return null;
  const soma = (l) => (Array.isArray(l) ? l : []).reduce((a, it) => a + num(it.qtd) * (num(it.preco) || (num(it.total) && num(it.qtd) ? num(it.total) / num(it.qtd) : 0)), 0);
  const total = Number(p.total) || 0;
  if (!(total > 0) || Math.abs(soma(p.itens) - total) <= 1) return null;
  const kms = String(p.kmNumeros || "").split(/[,\s]+/).filter((n) => n && n !== p.numero);
  const doc = String(p.cnpj || "").replace(/\D/g, "");
  const oc = String(p.oc || "").trim();
  const OR = [...(kms.length ? [{ numero: { in: kms } }] : []), ...(oc ? [{ oc }] : [])];
  if (!OR.length) return null;
  const cands = await prisma.pedidoVenda.findMany({ where: { numero: { not: p.numero }, status: { not: "CANCELADO" }, OR }, select: { numero: true, oc: true, total: true, itens: true, cnpj: true } }).catch(() => []);
  const mesmoCli = (c) => kms.includes(c.numero) || (!!doc && String(c.cnpj || "").replace(/\D/g, "") === doc);
  return cands.find((c) => mesmoCli(c) && Math.abs(soma(c.itens) - total) <= 0.05 && Math.abs(Number(c.total) - total) <= 0.05) || null;
}
