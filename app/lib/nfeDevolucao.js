// v1631 — NF-e de devolução emitida pela Meridian a partir de uma nota do Movimento fiscal:
//   · NF de ENTRADA (fornecedor vendeu para a Meridian) → NF de SAÍDA de devolução de compra para o fornecedor
//     (CFOP 5201/6201 industrialização · 5202/6202 comercialização · 5556/6556 uso e consumo · 5553/6553 ativo).
//   · NF de SAÍDA (a Meridian vendeu ao cliente) → NF de ENTRADA de devolução de venda, quando o cliente devolve a mercadoria
//     sem emitir nota própria (CFOP 1201/2201 produção · 1202/2202 revenda).
//   Itens e impostos vêm do XML da nota de origem (quantidade editável = devolução parcial); finNFe 4, NFref com a chave de origem,
//   sem pagamento (tPag 90). Autorizada em produção, entra no Movimento fiscal só como registro (natureza de devolução não gera conta).
import { prisma } from "@/lib/prisma";
import { dadosTributarios } from "@/lib/tributario";
import { emitir } from "@/lib/nfeEmissao";
import { parametrosDifal } from "@/lib/difal";
import { ibgeMunicipio } from "@/lib/nfePedido";

const dig = (s) => String(s || "").replace(/\D/g, "");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => { if (v === "" || v == null) return 0; const s = String(v).trim(); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : 0; };
const tag = (src, k) => { const m = String(src || "").match(new RegExp(`<${k}>([^<]*)</${k}>`)); return m ? m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim() : ""; };
const bloco = (src, k) => (String(src || "").match(new RegExp(`<${k}(?:\\s[^>]*)?>([\\s\\S]*?)</${k}>`)) || [])[1] || "";

export const USOS_COMPRA = [
  { k: "INDUSTRIALIZACAO", nome: "Industrialização (matéria-prima)", dentro: "5201", fora: "6201", natOp: "DEVOLUCAO DE COMPRA PARA INDUSTRIALIZACAO" },
  { k: "COMERCIALIZACAO", nome: "Comercialização (revenda)", dentro: "5202", fora: "6202", natOp: "DEVOLUCAO DE COMPRA PARA COMERCIALIZACAO" },
  { k: "CONSUMO", nome: "Uso e consumo", dentro: "5556", fora: "6556", natOp: "DEVOLUCAO DE COMPRA DE MATERIAL DE USO OU CONSUMO" },
  { k: "ATIVO", nome: "Ativo imobilizado", dentro: "5553", fora: "6553", natOp: "DEVOLUCAO DE COMPRA DE BEM DO ATIVO IMOBILIZADO" },
];
// devolução de venda (entrada): pelo CFOP da venda de origem
export function cfopDevVenda(cfopOrig, fora) {
  const c = String(cfopOrig || "");
  const revenda = /^[56](102|108|106|115|117|119|405|403)$/.test(c);
  return revenda ? (fora ? "2202" : "1202") : (fora ? "2201" : "1201");
}

// lê o XML (NF-e ou procNFe) da nota de origem
export function lerNfeOrigem(xml) {
  const x = String(xml || "");
  const inf = bloco(x, "infNFe"), ide = bloco(inf, "ide"), emit = bloco(inf, "emit"), dest = bloco(inf, "dest");
  const chave = (x.match(/<chNFe>(\d{44})<\/chNFe>/) || [])[1] || (x.match(/Id="NFe(\d{44})"/) || [])[1] || "";
  const pessoa = (b, endTag) => { const e = bloco(b, endTag); return { cnpj: tag(b, "CNPJ"), cpf: tag(b, "CPF"), nome: tag(b, "xNome"), ie: tag(b, "IE"), indIEDest: tag(b, "indIEDest"), email: tag(b, "email"),
    logradouro: tag(e, "xLgr"), numero: tag(e, "nro"), complemento: tag(e, "xCpl"), bairro: tag(e, "xBairro"), codigoMunicipio: tag(e, "cMun"), municipio: tag(e, "xMun"), uf: tag(e, "UF"), cep: tag(e, "CEP"), telefone: tag(e, "fone") }; };
  const itens = [...inf.matchAll(/<det nItem="(\d+)">([\s\S]*?)<\/det>/g)].map((m) => {
    const prod = bloco(m[2], "prod"), imp = bloco(m[2], "imposto"), icms = bloco(imp, "ICMS"), ipi = bloco(imp, "IPI");
    const vProd = num(tag(prod, "vProd")), vDesc = num(tag(prod, "vDesc")), vFrete = num(tag(prod, "vFrete")), vOutro = num(tag(prod, "vOutro")), vSeg = num(tag(prod, "vSeg"));
    const vBC = num(tag(icms, "vBC")), pICMS = num(tag(icms, "pICMS")), vICMS = num(tag(icms, "vICMS")), pCredSN = num(tag(icms, "pCredSN")), vCredSN = num(tag(icms, "vCredICMSSN"));
    const baseOp = r2(vProd - vDesc + vFrete + vOutro + vSeg);
    return { nItem: Number(m[1]), codigo: tag(prod, "cProd"), gtin: /^\d{8}$|^\d{12,14}$/.test(tag(prod, "cEAN")) ? tag(prod, "cEAN") : "", descricao: tag(prod, "xProd"), ncm: tag(prod, "NCM"),
      cfop: tag(prod, "CFOP"), unidade: tag(prod, "uCom") || "UN", qtd: num(tag(prod, "qCom")), valorUnit: num(tag(prod, "vUnCom")), vProd, vDesc, vFrete,
      orig: Number(tag(icms, "orig")) || 0, cst: tag(icms, "CST") || tag(icms, "CSOSN"),
      // ICMS da origem: alíquota destacada; Simples com crédito → a alíquota do crédito
      pICMS: vICMS > 0 && pICMS > 0 ? pICMS : vCredSN > 0 && pCredSN > 0 ? pCredSN : 0,
      fatorBase: vICMS > 0 && baseOp > 0 ? Math.min(1, vBC / baseOp) : 1,
      vIPI: num(tag(ipi, "vIPI")) };
  });
  return { chave, numero: tag(ide, "nNF"), serie: tag(ide, "serie"), emissao: tag(ide, "dhEmi").slice(0, 10), tpNF: tag(ide, "tpNF"), finNFe: tag(ide, "finNFe"), natOp: tag(ide, "natOp"),
    indFinal: tag(ide, "indFinal"), emit: pessoa(emit, "enderEmit"), dest: pessoa(dest, "enderDest"), itens, vNF: num(tag(bloco(inf, "ICMSTot"), "vNF")) };
}

async function notaOrigem(id) {
  const fn = await prisma.fiscalNota.findUnique({ where: { id: Number(id) || 0 } });
  if (!fn) return { error: "Nota não encontrada no Movimento fiscal." };
  if (fn.empresa !== "MERIDIAN") return { error: "A devolução pelo ERP vale só para notas da Meridian." };
  if (fn.modelo !== "NF-e") return { error: "Só NF-e (modelo 55) pode ter devolução por aqui." };
  let xml = fn.xml;
  if (!xml && fn.chave) xml = (await prisma.nfeEmissao.findFirst({ where: { chave: fn.chave }, select: { xmlProc: true } }).catch(() => null))?.xmlProc || null;
  if (!xml) return { error: "A nota não tem o XML no Movimento fiscal: suba o XML para emitir a devolução." };
  const o = lerNfeOrigem(xml);
  if (!/^\d{44}$/.test(o.chave)) return { error: "Não achei a chave de acesso no XML da nota." };
  if (!o.itens.length) return { error: "O XML da nota não tem itens." };
  return { fn, o };
}

export async function devolucoesDaNota(chave) {
  if (!chave) return [];
  const l = await prisma.nfeEmissao.findMany({ where: { origem: { in: ["DEVOLUCAO_COMPRA", "DEVOLUCAO_VENDA"] } }, orderBy: { id: "desc" }, take: 300 });
  return l.filter((x) => x.dados?.devolucao?.chaveOrigem === chave).map((x) => ({ id: x.id, numero: x.numero, serie: x.serie, ambiente: x.ambiente, status: x.status, cStat: x.cStat, xMotivo: x.xMotivo,
    valor: Number(x.valor), createdAt: x.createdAt, itens: x.dados?.devolucao?.itens || [] }));
}

// v1645 — tudo que já foi devolvido de uma NF, de todas as fontes (o ERP e a SEFAZ), item a item e em valor:
//   1) NF de devolução emitidas pelo ERP (autorizadas, no mesmo ambiente)
//   2) Movimento fiscal: NF com finNFe 4 que referencia a chave (devolução do KM/Bling, ou a NF de devolução que o cliente/fornecedor emitiu)
//   3) SEFAZ (Distribuição DF-e): NF emitidas contra a Meridian que referenciam a chave (ex.: devolução emitida pelo cliente), fora as canceladas
//   e a própria situação da NF de origem na SEFAZ (cancelada = não cabe devolução)
const semAc = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
function casarItem(oItens, di) {
  return oItens.find((o) => o.codigo && di.codigo && o.codigo === di.codigo && semAc(o.descricao) === semAc(di.descricao))
    || oItens.find((o) => o.codigo && di.codigo && o.codigo === di.codigo)
    || oItens.find((o) => semAc(o.descricao) === semAc(di.descricao)) || null;
}
export async function jaDevolvido(o, ambiente) {
  const amb = ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
  const porItem = {}; let valor = 0; const fontes = []; const semCasar = [];
  const somar = (docXml, rotulo, origem) => {
    const d = lerNfeOrigem(docXml);
    if (d.finNFe !== "4") return;
    if (!d.chave || fontes.some((f) => f.chave === d.chave)) return;
    for (const di of d.itens) {
      const oi = casarItem(o.itens, di);
      if (oi) porItem[oi.nItem] = Math.round(((porItem[oi.nItem] || 0) + di.qtd) * 10000) / 10000; else semCasar.push(`${di.descricao} (${di.qtd})`);
    }
    valor = r2(valor + (d.vNF || d.itens.reduce((a, x) => a + x.vProd, 0)));
    fontes.push({ chave: d.chave, numero: d.numero, emissao: d.emissao, valor: d.vNF, rotulo, origem });
  };
  // 1) ERP
  const erp = await prisma.nfeEmissao.findMany({ where: { origem: { in: ["DEVOLUCAO_COMPRA", "DEVOLUCAO_VENDA"] }, status: { in: ["AUTORIZADA", "PENDENTE"] }, ambiente: amb }, select: { chave: true, numero: true, xml: true, xmlProc: true, status: true, dados: true } }).catch(() => []);
  for (const e of erp) if (e.dados?.devolucao?.chaveOrigem === o.chave) somar(e.xmlProc || e.xml, `NF ${e.numero} emitida pelo ERP${e.status === "PENDENTE" ? " (pendente na SEFAZ)" : ""}`, "ERP");
  if (amb === "PRODUCAO") {
    // 2) Movimento fiscal
    const fns = await prisma.fiscalNota.findMany({ where: { xml: { contains: o.chave }, NOT: { motivo: { contains: "CANCELADA" } } }, select: { xml: true, numero: true, tipo: true, parceiro: true } }).catch(() => []);
    for (const f of fns) if (new RegExp(`<refNFe>${o.chave}</refNFe>`).test(f.xml || "")) somar(f.xml, `NF ${f.numero} no Movimento fiscal (${f.tipo === "SAIDA" ? "saída" : "entrada"} · ${f.parceiro})`, "MOVIMENTO");
    // 3) SEFAZ — Distribuição DF-e (atualiza antes, respeitando o intervalo que a SEFAZ exige entre consultas)
    try { await (await import("@/lib/nfeDistribuicao")).buscarNovas("MERIDIAN"); } catch (e) { console.log("devolução/DF-e:", e.message); }
    const dfe = await prisma.nfeDistDoc.findMany({ where: { xml: { contains: o.chave }, NOT: { situacaoSefaz: "3" } }, select: { xml: true, numero: true, emitente: true } }).catch(() => []);
    for (const x of dfe) if (new RegExp(`<refNFe>${o.chave}</refNFe>`).test(x.xml || "")) somar(x.xml, `NF ${x.numero} na SEFAZ (emitida por ${x.emitente || "terceiro"})`, "SEFAZ");
  }
  return { porItem, valor, fontes, semCasar };
}
export async function situacaoSefazOrigem(chave, ambiente) {
  if (ambiente !== "PRODUCAO") return { ok: true, pulada: true };
  try { const { consultarChave } = await import("@/lib/nfeSefaz"); return await consultarChave(chave, "MERIDIAN", "PRODUCAO"); }
  catch (e) { return { ok: false, erro: e.message }; }
}

export async function rascunhoDevolucao(id, { sefaz = true } = {}) {
  const r0 = await notaOrigem(id);
  if (r0.error) return r0;
  const { fn, o } = r0;
  const t = await dadosTributarios();
  const emit = t.empresas.MERIDIAN;
  const meu = dig(emit.cnpj);
  const compra = fn.tipo === "ENTRADA";
  const avisos = [];
  if (compra && dig(o.dest.cnpj) !== meu) return { error: "Esta nota de entrada não foi emitida para a Meridian (o destinatário do XML é outro CNPJ)." };
  if (!compra && dig(o.emit.cnpj) !== meu) return { error: "Esta nota de saída não foi emitida pela Meridian." };
  if (o.finNFe === "4") return { error: "A nota de origem já é uma NF de devolução." };
  if (compra && o.tpNF === "0") avisos.push("A nota de origem é de ENTRADA emitida pelo próprio fornecedor: confira se cabe devolução.");
  // parceiro: fornecedor (emitente da origem) ou cliente (destinatário da origem)
  const p = compra ? o.emit : o.dest;
  const dest = { cnpj: dig(p.cnpj), cpf: dig(p.cpf), nome: p.nome, ie: p.ie && !/ISENT/i.test(p.ie) ? p.ie : "", email: p.email || "",
    logradouro: p.logradouro, numero: p.numero, complemento: p.complemento, bairro: p.bairro, municipio: p.municipio, uf: (p.uf || "MG").toUpperCase(), cep: dig(p.cep),
    codigoMunicipio: p.codigoMunicipio || ibgeMunicipio(p.municipio, p.uf), telefone: dig(p.telefone).slice(0, 11) };
  const fora = dest.uf !== "MG";
  // v1645 — o que já foi devolvido desta nota: ERP, Movimento fiscal e SEFAZ; e a situação da origem na SEFAZ
  const ja = await devolucoesDaNota(o.chave);
  const amb = emit.ambiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
  const dev = await jaDevolvido(o, amb);
  const jaQ = dev.porItem;
  const saldoValor = r2(Math.max(0, (o.vNF || 0) - dev.valor));
  if (dev.fontes.length) avisos.push(`Já devolvido desta nota: ${dev.fontes.map((f) => `${f.rotulo} — R$ ${Number(f.valor || 0).toFixed(2).replace(".", ",")}`).join("; ")}. As quantidades abaixo são o saldo (valor ainda devolvível: R$ ${saldoValor.toFixed(2).replace(".", ",")}).`);
  if (dev.semCasar.length) avisos.push(`Itens de devoluções anteriores que não casei com os itens da nota (só contam no valor): ${dev.semCasar.join(", ")}.`);
  let sefazInfo = null;
  if (sefaz) {
    sefazInfo = await situacaoSefazOrigem(o.chave, amb);
    if (sefazInfo.ok && sefazInfo.cancelada) return { error: `A NF de origem ${o.numero} está CANCELADA na SEFAZ: não cabe devolução.` };
    if (sefazInfo.ok && !sefazInfo.pulada) avisos.push(`SEFAZ: NF de origem ${sefazInfo.cStat === "100" ? "autorizada" : `${sefazInfo.cStat} · ${sefazInfo.xMotivo}`} (consultada agora).`);
    if (!sefazInfo.ok) avisos.push(`Não consegui consultar a SEFAZ agora (${sefazInfo.erro}): a emissão vai tentar de novo e só sai com a consulta feita.`);
  }
  if (amb === "PRODUCAO" && saldoValor <= 0.009) return { error: `A NF ${o.numero} já foi devolvida por inteiro (R$ ${dev.valor.toFixed(2).replace(".", ",")} em devoluções): ${dev.fontes.map((f) => f.rotulo).join("; ")}.` };
  const uso = compra ? USOS_COMPRA[0] : null;
  const itens = o.itens.map((i) => {
    const saldo = Math.max(0, Math.round((i.qtd - (jaQ[i.nItem] || 0)) * 10000) / 10000);
    return { nItem: i.nItem, codigo: i.codigo, gtin: i.gtin, descricao: i.descricao, ncm: i.ncm, unidade: i.unidade, cfopOrigem: i.cfop,
      cfop: compra ? (fora ? uso.fora : uso.dentro) : cfopDevVenda(i.cfop, fora), qtdOrigem: i.qtd, saldo, qtd: saldo, valorUnit: i.valorUnit,
      pICMS: i.pICMS, fatorBase: i.fatorBase, orig: i.orig, descOrigem: i.vDesc, freteOrigem: i.vFrete, ipiOrigem: i.vIPI };
  });
  if (o.itens.some((i) => i.vIPI > 0)) avisos.push("A nota de origem tem IPI: o IPI proporcional vai como IPI devolvido (soma no total).");
  if (o.itens.some((i) => i.pICMS === 0)) avisos.push("Há item sem ICMS destacado na origem: sai sem destaque de ICMS (CST 90).");
  if (!compra && fora && !dest.ie) avisos.push(`Cliente de outra UF sem IE: a nota leva o grupo do ICMS da UF de destino (${dest.uf}) zerado.`);
  const ref = `NF-e de origem ${o.numero}${o.serie ? `/${o.serie}` : ""} de ${o.emissao.split("-").reverse().join("/")}, chave ${o.chave}`;
  return {
    origem: { id: fn.id, tipo: fn.tipo, numero: o.numero, serie: o.serie, emissao: o.emissao, chave: o.chave, valor: o.vNF, parceiro: p.nome, natOp: o.natOp },
    tipo: compra ? "DEVOLUCAO_COMPRA" : "DEVOLUCAO_VENDA", usos: compra ? USOS_COMPRA : null, uso: uso?.k || null, emitidas: ja,
    controle: { valorOrigem: o.vNF, jaDevolvidoValor: dev.valor, saldoValor, fontes: dev.fontes, sefaz: sefazInfo ? { ok: !!sefazInfo.ok, pulada: !!sefazInfo.pulada, cStat: sefazInfo.cStat || null, erro: sefazInfo.erro || null } : null },
    nota: { empresa: "MERIDIAN", ambiente: emit.ambiente, natOp: compra ? uso.natOp : "DEVOLUCAO DE VENDA", dest, itens, modFrete: 9, volumes: [], transportadora: null,
      infCpl: `${compra ? "Devolucao de compra" : "Devolucao de venda"} referente a ${ref}. Motivo: ` },
    avisos,
  };
}

export async function emitirDevolucao(id, nota, u) {
  const quem = u?.nome || null;
  const rasc = await rascunhoDevolucao(id);
  if (rasc.error) return rasc;
  // v1645 — em produção só emite com a SEFAZ consultada (origem autorizada) e dentro do saldo de valor
  if ((nota.ambiente || rasc.nota.ambiente) === "PRODUCAO" && rasc.controle?.sefaz && !rasc.controle.sefaz.ok) return { error: `Não consegui consultar a NF de origem na SEFAZ (${rasc.controle.sefaz.erro}). Tente de novo em instantes: a devolução só sai com a consulta feita.` };
  const compra = rasc.tipo === "DEVOLUCAO_COMPRA";
  const d = { ...(nota.dest || {}) };
  d.uf = String(d.uf || "MG").toUpperCase();
  d.codigoMunicipio = ibgeMunicipio(d.municipio, d.uf) || d.codigoMunicipio;
  for (const [k, rot] of [["logradouro", "endereço"], ["bairro", "bairro"], ["municipio", "município"], ["codigoMunicipio", "código IBGE do município"], ["cep", "CEP"]]) if (!String(d[k] || "").trim()) return { error: `Destinatário sem ${rot}.` };
  if (!/Motivo:\s*\S{3,}/i.test(String(nota.infCpl || ""))) return { error: "Escreva o motivo da devolução nas informações complementares (depois de \"Motivo:\")." };
  const fora = d.uf !== "MG", comIe = !!(d.ie && !/ISENT/i.test(d.ie));
  const difalUf = !compra && fora && !comIe ? d.uf : null;   // entrada de devolução de não contribuinte de outra UF: grupo do DIFAL zerado (como a remessa)
  if (difalUf && !parametrosDifal(difalUf)) return { error: `Sem a tabela de DIFAL da UF ${difalUf}: fale com a contabilidade.` };
  if (!comIe) { d.ie = ""; d.indIEDest = 9; }
  const base = Object.fromEntries(rasc.nota.itens.map((i) => [i.nItem, i]));
  const itens = [];
  for (const i of nota.itens || []) {
    const q = num(i.qtd); if (!(q > 0)) continue;
    const b = base[i.nItem];
    if (!b) return { error: `Item ${i.nItem} não existe na nota de origem.` };
    if (q > b.saldo + 0.0001) return { error: `${b.descricao}: ${q} a devolver, mas o saldo é ${b.saldo} (nota ${b.qtdOrigem}).` };
    const fr = b.qtdOrigem > 0 ? q / b.qtdOrigem : 1;
    if (!/^[1256]\d{3}$/.test(String(i.cfop || "")) || (compra ? !/^[56]/.test(i.cfop) : !/^[12]/.test(i.cfop))) return { error: `${b.descricao}: CFOP ${i.cfop} inválido para ${compra ? "devolução de compra (5xxx/6xxx)" : "entrada de devolução (1xxx/2xxx)"}.` };
    itens.push({ codigo: b.codigo, gtin: b.gtin, descricao: b.descricao, ncm: dig(i.ncm || b.ncm), cfop: String(i.cfop), unidade: b.unidade, qtd: q, valorUnit: b.valorUnit,
      desconto: r2(b.descOrigem * fr), frete: r2(b.freteOrigem * fr), origem: b.orig,
      devol: { entrada: !compra, pICMS: b.pICMS, fatorBase: b.fatorBase, vIPIDevol: r2(b.ipiOrigem * fr), pDevol: r2(fr * 100) }, _nItem: b.nItem });
  }
  if (!itens.length) return { error: "Nenhum item com quantidade a devolver." };
  { const vDev = r2(itens.reduce((a, i) => a + r2(i.qtd * i.valorUnit) - i.desconto + i.frete + (i.devol?.vIPIDevol || 0), 0));
    if (rasc.controle && vDev > rasc.controle.saldoValor + 0.01) return { error: `Esta devolução soma R$ ${vDev.toFixed(2).replace(".", ",")}, mas o saldo devolvível da NF ${rasc.origem.numero} é R$ ${rasc.controle.saldoValor.toFixed(2).replace(".", ",")} (nota R$ ${Number(rasc.controle.valorOrigem).toFixed(2).replace(".", ",")} − já devolvido R$ ${Number(rasc.controle.jaDevolvidoValor).toFixed(2).replace(".", ",")}).` }; }
  const n = { natOp: nota.natOp || rasc.nota.natOp, tpNF: compra ? 1 : 0, finNFe: 4, refNFe: [rasc.origem.chave], indPres: 0, indFinal: compra ? 0 : (comIe ? 0 : 1),
    dest: d, itens: itens.map(({ _nItem, ...x }) => x), difalUf, difalZero: !!difalUf, modFrete: Number(nota.modFrete ?? 9),
    volumes: (Array.isArray(nota.volumes) ? nota.volumes : []).filter((v) => num(v.qVol) > 0), transportadora: nota.transportadora?.nome ? nota.transportadora : null, vFrete: 0,
    infCpl: nota.infCpl, dup: [], pag: [{ indPag: 0, tPag: "90" }] };
  const r = await emitir(n, { empresa: "MERIDIAN", ambiente: nota.ambiente, quem, origem: rasc.tipo, pedidoNumero: null });
  if (r.nota?.id) { try { const e0 = await prisma.nfeEmissao.findUnique({ where: { id: r.nota.id }, select: { dados: true } });
    await prisma.nfeEmissao.update({ where: { id: r.nota.id }, data: { dados: { ...(e0?.dados || {}), devolucao: { fiscalNotaId: rasc.origem.id, chaveOrigem: rasc.origem.chave, numeroOrigem: rasc.origem.numero,
      itens: itens.map((i) => ({ nItem: i._nItem, qtd: i.qtd, valor: r2(i.qtd * i.valorUnit) })) } } } }); } catch (e) { console.log("devolução/dados:", e.message); } }
  if (r.ok && r.nota?.ambiente === "PRODUCAO") {
    const { registrarNoFaturamento } = await import("@/lib/nfePedido");
    try { r.registro = await registrarNoFaturamento(r.nota.id, { numero: null, status: null }, 0, u, { semContas: true, semCasar: true, motivo: compra ? "NF DE DEVOLUÇÃO DE COMPRA" : "NF DE ENTRADA · DEVOLUÇÃO DE VENDA" }); }
    catch (e) { r.registro = { erro: `NF autorizada, mas não entrou no Movimento fiscal: ${e.message}` }; }
  }
  return r;
}
