// v595 — lançamento de pedido sem o KM: salvar, efetivar (nº automático, pedido de venda, entrada e parcelas no contas a receber,
// FPP → Compras) e faturar (NF + previsão de entrega → restante das parcelas)
import { segmentoDe } from "@/lib/estrategia";   // v1801
import { prisma } from "@/lib/prisma";
import { getPcp } from "@/lib/cronograma";
import { chaveEntrada } from "@/lib/pedidos";
import { itensDoPedido, demandaDoItem } from "@/lib/compras";
import { parametrosDoDetalhe, rtfTexto } from "@/lib/kmSync";
import {
  num, hojeISO, somaDias, proximoNumero, qtdGrade, conferirEntregas, parcelasCalc, textoCondicao, textoObsNf, paramFora, resumoFpp, freteTotal, valorDesconto,
} from "@/lib/pedidoLanc";

import { limparDU, temDU, conferirComGrade } from "@/lib/dadosUnitarios";
import { partesTecido } from "@/lib/pedidoLanc";   // v809

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dUTC = (s) => new Date(String(s).slice(0, 10) + "T00:00:00Z");
const so = (s) => String(s || "").replace(/\D/g, "");
const up = (s) => (s == null ? null : String(s).trim().toUpperCase() || null);
const brData = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : null);
export const chaveParcela = (numero, i) => `PED|${numero}|PARC|${i}`;

// ---------- salvar (rascunho ou edição) ----------
export const LIMITE_NORT = 70;   // v1083 — pedido NORT até 70 peças; acima é venda Meridian
const CAMPOS_PP = ["clienteNome", "clienteCnpj", "clienteIe", "clienteEndereco", "clienteContato", "oc", "vendedor", "obs", "nfObs", "identificador"];   // v1276 identificador
// v806 — personalizações do item (silk, DTF, bordado…): medidas da estampa; os arquivos vão em anexosJson com { aplicacao: uid }
const numOuNull = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
export function limparAplicacoes(l) {
  const out = (Array.isArray(l) ? l : []).filter((a) => a && a.metodo).map((a) => ({
    uid: String(a.uid || Math.random().toString(36).slice(2, 10)).slice(0, 40), metodo: String(a.metodo).toUpperCase(), local: a.local ? String(a.local).toUpperCase().slice(0, 60) : null,
    ...(Number(a.cores) > 0 ? { cores: Number(a.cores) } : {}), largura: numOuNull(a.largura), altura: numOuNull(a.altura),
    ...(String(a.obs || "").trim() ? { obs: String(a.obs).trim().toUpperCase().slice(0, 300) } : {}), ...(a.fpp ? { fpp: Number(a.fpp) || true } : {}) }));
  return out.length ? out : null;
}

export async function salvarPp(id, b, quem) {
  const itens = Array.isArray(b.itens) ? b.itens : [];
  // v1083 — pedido NORT × Meridian lançado no ERP (card Pedido NORT / frente de caixa da loja): interno, cliente NORT,
  //   acerto pelo custo da FPP (contas a receber da Meridian) e venda ao cliente final no Portal NORT
  const canalNort = ["NORT", "LOJA"].includes(b?.nort?.canal) ? b.nort.canal : null;
  const servico = !!b.servico && (!canalNort || canalNort === "NORT");   // v1388 — pedido NORT também pode ser de serviço (impressão DTF / sublimação)   // v614 — pedido de serviço: cliente, prazo, itens com tipo de serviço, quantidade e valor
  const interno = !!canalNort || (!servico && !!b.interno);
  const emissao = /^\d{4}-\d{2}-\d{2}$/.test(String(b.emissao || "")) ? b.emissao : hojeISO();
  // v869 — sem data única: cada item tem a sua data; o prazo do pedido vira a última delas (dias corridos)
  const entregaPorItem = !!b.entregaPorItem;
  const datasIt = entregaPorItem ? itens.map((it) => (/^\d{4}-\d{2}-\d{2}$/.test(String(it.entregaData || "")) ? it.entregaData : null)) : [];
  const ultima = datasIt.filter(Boolean).sort().pop() || null;
  const prazoDias = entregaPorItem ? (ultima ? Math.max(0, Math.round((new Date(`${ultima}T00:00:00Z`) - new Date(`${emissao}T00:00:00Z`)) / 864e5)) : null)
    : b.prazoDias === "" || b.prazoDias == null ? null : Math.max(0, Math.round(num(b.prazoDias)));
  const prazoTipo = entregaPorItem ? "CORRIDOS" : b.prazoTipo === "UTEIS" ? "UTEIS" : "CORRIDOS";
  const despacho = prazoDias != null ? somaDias(emissao, prazoDias, prazoTipo) : null;
  const qtdIt = (it) => (servico ? num(it.quantidade ?? qtdGrade(it.grade)) : qtdGrade(it.grade));
  const entregaModo = !servico && ["UNICA", "FRACIONADA", "TERCEIROS"].includes(b.entregaModo) ? b.entregaModo : "UNICA";
  const limpaFrete = (x) => (x && x.contratado ? { contratado: true, valor: r2(Math.max(0, num(x.valor))) } : { contratado: false, valor: 0 });
  const entregasB = !servico && entregaModo !== "UNICA" && Array.isArray(b.entregas) ? b.entregas.map((e) => ({ ...e, frete: limpaFrete(e?.frete) })) : [];
  const freteU = !servico && entregaModo === "UNICA" ? limpaFrete(b.frete) : { contratado: false, valor: 0 };
  const frete = freteTotal({ entregaModo, entregas: entregasB, frete: freteU });   // v746 — soma no total, não nos itens
  const valorItens = r2(itens.reduce((s, it) => s + qtdIt(it) * num(it.valorUnitario), 0));
  const descPed = b.desconto && num(b.desconto.valor) > 0 ? { tipo: b.desconto.tipo === "VALOR" ? "VALOR" : "PCT", valor: r2(num(b.desconto.valor)) } : null;   // v750
  const desconto = valorDesconto(descPed, valorItens);
  const total = r2(valorItens - desconto + frete);
  const data = {
    ...Object.fromEntries(CAMPOS_PP.map((k) => [k, b[k] ? String(b[k]).trim() || null : null])),
    ...(b.segmento === undefined ? {} : { segmento: segmentoDe(b.segmento) }),   // v1801 — quem não manda não apaga
    interno, tipoPedido: servico ? "SERVIÇO" : interno ? "INTERNO" : "VENDA NORMAL", emissao, prazoDias, prazoTipo, entregaPorItem,
    prazoEntrega: prazoDias != null ? `${prazoDias} DIAS ${prazoTipo === "UTEIS" ? "ÚTEIS" : "CORRIDOS"}` : null,
    dtDespacho: brData(despacho),
    entregaModo, entregas: entregasB, frete: freteU,
    ...(b.desconto === undefined ? {} : { desconto: descPed || { tipo: "PCT", valor: 0 } }),   // v750 — quem não vê valores não manda: fica como está
    // v747 — venda comissionada (sem vendedor = sem comissão)
    ...(b.comissao === undefined ? {} : { comissao: !interno && b.comissao && Number(b.comissao.vendedorId) ? { vendedorId: Number(b.comissao.vendedorId), tipo: b.comissao.tipo === "VALOR" ? "VALOR" : "PCT", valor: r2(Math.max(0, num(b.comissao.valor))) } : { vendedorId: null } }),   // quem não vê valores não manda: fica como está
    ...(b.descontoObs === undefined ? {} : { descontoObs: String(b.descontoObs || "").trim().slice(0, 2000) || null }),   // v1122
    pagamento: interno ? null : (b.pagamento || null),
    condicaoPagamento: interno ? "INTERNO" : textoCondicao(b.pagamento, total) || null,
    valorTotal: total,
  };
  if (canalNort) {
    const pecas = itens.reduce((s, it) => s + qtdGrade(it.grade), 0);
    if (canalNort === "NORT" && !b.nortEstoque && pecas > LIMITE_NORT) throw new Error(`Pedido NORT vai até ${LIMITE_NORT} peças (este tem ${pecas}). Acima disso é venda Meridian: lance como pedido normal.`);
    const { clienteNortRow, limparVendaFinal } = await import("@/lib/portalFin");
    const cn = await clienteNortRow();
    Object.assign(data, {
      // v1110 — título do pedido NORT (e da loja): "NORT - NOME DO CLIENTE FINAL"; o CNPJ continua o da NORT
      clienteNome: (() => { const nf = String(b.nort.clienteFinal?.nome || "").trim().toUpperCase(); return nf ? `NORT - ${nf}`.slice(0, 120) : (cn?.razaoSocial || cn?.nomeFantasia || "NORT SPORTS LTDA"); })(), clienteCnpj: cn?.cnpj || null, clienteIe: cn?.inscricaoEstadual || null,
      canalVenda: canalNort, vendaFinal: limparVendaFinal(b.nort.vendaFinal) || undefined,
      nortEstoque: canalNort === "NORT" && !!b.nortEstoque,   // v1364
      ...(id ? {} : { nortAcertoNf: true }),   // v1364 — pedido NORT novo: o acerto nasce com a NF
      clienteFinal: b.nort.clienteFinal && typeof b.nort.clienteFinal === "object" ? b.nort.clienteFinal : undefined,
      vendedor: data.vendedor || (canalNort === "LOJA" ? "LOJA FÍSICA NORT" : "NORT"),
    });
  }
  const itensData = itens.map((it, i) => ({
    entregaData: entregaPorItem ? datasIt[i] : null,   // v869
    tipoPecaNome: it.tipoPecaNome || null, codigo: up(it.codigo), descricao: up(it.descricao),
    quantidade: qtdGrade(it.grade), valorUnitario: num(it.valorUnitario) || null, valorTotal: r2(qtdGrade(it.grade) * num(it.valorUnitario)) || null,
    gradeJson: JSON.stringify(it.grade || []),
    parametrosJson: JSON.stringify(Object.fromEntries(Object.entries(it.parametros || {}).filter(([k]) => !paramFora(k)))),
    fotoBase64: servico ? null : it.fotoBase64 || null,
    anexosJson: Array.isArray(it.anexos) && it.anexos.some((a) => a && a.base64) ? it.anexos.filter((a) => a && a.base64).map((a) => ({ nome: String(a.nome || "arquivo").slice(0, 200), mime: a.mime || null, base64: a.base64, ...(a.categoria ? { categoria: a.categoria } : {}), ...(a.aplicacao ? { aplicacao: String(a.aplicacao).slice(0, 40) } : {}) })) : undefined,   // v650 · v792 — serviço também guarda anexos
    fppId: !servico && it.fppId ? Number(it.fppId) : null, fppNumero: !servico && it.fppNumero != null ? Number(it.fppNumero) : null,
    ...(!servico && limparDU(it.dadosUnitarios) ? { dadosUnitarios: limparDU(it.dadosUnitarios) } : {}),   // v699
    ...(it.desconto && num(it.desconto.valor) > 0 && num(it.desconto.base) > 0 ? { desconto: { tipo: it.desconto.tipo === "VALOR" ? "VALOR" : "PCT", valor: r2(num(it.desconto.valor)), base: r2(num(it.desconto.base)) } } : {}),   // v750 — valorUnitario já vem com o desconto
    aplicacoes: (!servico && limparAplicacoes(it.aplicacoes)) || undefined,   // v806
    dispensaDesign: !servico && (!!it.dispensaDesign || it.tipoPecaNome === "REVENDA"),   // v796 · v1474 — revenda não tem layout
    itemPadraoId: Number(it.itemPadraoId) || null, valorVenda: num(it.valorVenda) > 0 ? r2(num(it.valorVenda)) : null,   // v711
    ...(servico ? { tipoPecaNome: "SERVIÇO", codigo: null, gradeJson: JSON.stringify([{ tam: "UN", qtd: num(it.quantidade ?? qtdGrade(it.grade)) }]), parametrosJson: JSON.stringify({ ...((it.tipoServico || it.parametros?.TIPO_SERVICO) ? { TIPO_SERVICO: String(it.tipoServico || it.parametros.TIPO_SERVICO) } : {}), ...pecaDe(it) }),   // v826 · v1276 peça
      quantidade: num(it.quantidade ?? qtdGrade(it.grade)), valorTotal: r2(num(it.quantidade ?? qtdGrade(it.grade)) * num(it.valorUnitario)) || null } : {}),
  }));
  let pp;
  if (id) {
    pp = await prisma.pp.findUnique({ where: { id: Number(id) }, select: { id: true, extRef: true, numero: true, efetivadoEm: true } });
    if (!pp) throw new Error("Pedido não encontrado.");
    await prisma.$transaction([
      prisma.ppItem.deleteMany({ where: { ppId: pp.id } }),
      prisma.pp.update({ where: { id: pp.id }, data: { ...data, origem: null, itens: { create: itensData } } }),
    ]);
  } else {
    pp = await prisma.pp.create({ data: { ...data, itens: { create: itensData } }, select: { id: true } });
  }
  // anexos: os que ficaram na lista (por id) + os novos (com base64)
  if (Array.isArray(b.anexos)) {
    const manter = b.anexos.filter((a) => a.id).map((a) => Number(a.id));
    await prisma.ppAnexo.deleteMany({ where: { ppId: pp.id, id: { notIn: manter.length ? manter : [0] } } });
    for (const a of b.anexos.filter((x) => x.id && x.categoria)) await prisma.ppAnexo.updateMany({ where: { id: Number(a.id), ppId: pp.id }, data: { categoria: a.categoria } });
    for (const a of b.anexos.filter((x) => !x.id && x.base64)) {
      const b64 = String(a.base64).replace(/^data:[^,]+,/, "");
      await prisma.ppAnexo.create({ data: { ppId: pp.id, nome: String(a.nome || "anexo").slice(0, 200), tipo: a.tipo || null, categoria: a.categoria || "OUTRO",
        tamanho: /^arq:/.test(b64) ? Number(a.tamanho) || null : Math.floor(b64.length * 3 / 4), base64: b64, criadoPorNome: quem || null } });   // v865 — arq: arquivo grande em disco
    }
  }
  // v796 — todos os itens sem layout com design dispensado: a criação de layout em aberto deste pedido é cancelada
  if (!servico && itens.length && itensData.every((x) => x.fotoBase64 || x.dispensaDesign || x.tipoPecaNome === "SERVIÇO")) {
    await prisma.tarefa.updateMany({ where: { status: { in: ["ABERTA", "EM_ANDAMENTO"] }, modelo: false, titulo: { startsWith: "CRIAÇÃO DE LAYOUT" }, layout: { path: ["ppId"], equals: pp.id } },
      data: { status: "CANCELADA" } }).catch((e) => console.log("dispensaDesign:", e.message));
  }
  if (canalNort) {   // v1083 — extRef NORT| faz o acerto pelo custo da FPP ao gerar o pedido; já gerado: atualiza as contas do Portal NORT
    if (!pp.extRef) await prisma.pp.update({ where: { id: pp.id }, data: { extRef: `NORT|ERP-${pp.id}` } });
    if (pp.efetivadoEm && pp.numero) {
      const full = await prisma.pp.findUnique({ where: { id: pp.id } });
      await (await import("@/lib/portalFin")).contasVendaFinal(full, pp.numero, quem).catch((e) => console.log("venda final NORT:", e.message));
    }
  }
  return pp.id;
}

// ---------- conferência antes de efetivar ----------
export function criticas(pp) {
  const erros = [], avisos = [];
  const itens = (pp.itens || []).map((it) => ({ ...it, grade: safe(it.gradeJson, []) }));
  if (!String(pp.clienteNome || "").trim()) erros.push("Informe o cliente.");
  if (!String(pp.vendedor || "").trim()) erros.push("Informe o vendedor do pedido.");   // v861 · v880 — vale também para pedido interno e do portal (a aprovação de layout e a comissão dependem dele)
  // v1801 — obrigatório em pedido novo; o que já está em andamento só avisa
  //   (e o que segue sozinho: portal do cliente, aguardando entrada ou aprovação de desconto)
  if (!pp.interno && !pp.segmento) (pp.efetivadoEm || pp.portalClienteId || /^AGUARDANDO/.test(String(pp.status || "")) ? avisos : erros).push("Informe o segmento do pedido.");
  if (!pp.interno && so(pp.clienteCnpj).length < 11) avisos.push("Cliente sem CNPJ/CPF.");
  const serv = pp.tipoPedido === "SERVIÇO";
  if (!itens.length || itens.every((it) => qtdGrade(it.grade) <= 0)) erros.push(serv ? "Lance ao menos um serviço com quantidade." : "Lance ao menos um item com grade.");
  itens.forEach((it, i) => {
    if (pp.efetivadoEm && qtdGrade(it.grade) <= 0 && Number(it.quantidade) === 0) return avisos.push(`${serv ? "Serviço" : "Item"} ${i + 1}: sem peças (cancelado).`);   // v1812
    if (qtdGrade(it.grade) <= 0) erros.push(serv ? `Serviço ${i + 1}: sem quantidade.` : `Item ${i + 1}: grade vazia.`);
    if (!String(it.descricao || "").trim()) erros.push(serv ? `Serviço ${i + 1}: informe o tipo de serviço.` : `Item ${i + 1}: sem descrição.`);
    if (!pp.interno && !(num(it.valorUnitario) > 0)) erros.push(`${serv ? "Serviço" : "Item"} ${i + 1}: sem valor unitário.`);
    if (!serv && !it.fppId) (pp.canalVenda ? erros : avisos).push(pp.canalVenda ? `Item ${i + 1}: pedido NORT precisa de FPP indexada (o custo cobrado da NORT vem dela).` : `Item ${i + 1}: sem FPP indexada (artigo e rendimento não vão para Compras).`);   // v1083
    if (!serv && temDU(it.dadosUnitarios)) {   // v699 — a lista de dados unitários tem que bater com a grade
      const cf = conferirComGrade(it.dadosUnitarios, it.grade);
      if (!it.dadosUnitarios.linhas?.length) erros.push(`Item ${i + 1}: personalização exclusiva ligada sem a lista de peças.`);
      else if (!cf.ok) erros.push(`Item ${i + 1}: a lista de personalização exclusiva não bate com a grade (${Object.entries(cf.dif).map(([t, d]) => `${t} ${d > 0 ? "+" : ""}${d}`).join(", ")}).`);
    }
  });
  if (pp.entregaPorItem) itens.forEach((it, i) => { if (!it.entregaData) erros.push(`${serv ? "Serviço" : "Item"} ${i + 1}: informe a data de entrega.`); });   // v869
  else if (pp.prazoDias == null) erros.push("Informe o prazo de entrega (dias).");
  const ce = conferirEntregas(itens, pp.entregas, pp.entregaModo);
  if (ce.semLocais) erros.push("Entrega fracionada/terceiros: cadastre os locais de entrega.");
  for (const x of ce.itens) erros.push(`Item ${x.idx + 1}: a soma das entregas não bate com a grade (${Object.entries(x.dif).map(([t, d]) => `${t} ${d > 0 ? "falta " + d : "sobra " + -d}`).join(", ")}).`);
  if (pp.entregaModo && pp.entregaModo !== "UNICA") (pp.entregas || []).forEach((e, i) => {
    if (!String(e.endereco || "").trim() || !String(e.local || "").trim()) erros.push(`Entrega ${i + 1}: informe endereço e nome do local.`);
    if (!e.documento) erros.push(`Entrega ${i + 1}: escolha o documento de entrega.`);
    if (pp.entregaModo === "TERCEIROS" && !String(e.destinatario?.doc || "").replace(/\D/g, "")) erros.push(`Entrega ${i + 1}: informe o CNPJ/CPF do destinatário (terceiro) do documento fiscal.`);   // v1356
  });
  const kmSemPag = pp.kmAssumidoEm && !(pp.pagamento?.parcelas?.length || pp.pagamento?.entrada);   // v730
  if (!pp.interno && !kmSemPag) {
    const c = parcelasCalc(pp.pagamento, Number(pp.valorTotal) || 0, { emissao: pp.emissao });
    if (!c.entrada && !c.parcelas.length && !c.fechamento) erros.push("Monte o prazo de pagamento (entrada e/ou parcelas).");
    else if (!c.ok) erros.push(`Prazo de pagamento não fecha com o total do pedido (diferença R$ ${c.dif.toFixed(2).replace(".", ",")}).`);
    if (c.entrada && !c.entrada.data) erros.push("Informe a data da entrada.");
  }
  return { erros, avisos };
}
const safe = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

// ---------- contas a receber ----------
async function contaVenda() { return prisma.finConta.findUnique({ where: { codigo: "1111000" }, select: { id: true } }).catch(() => null); }
async function titulo({ chave, numero, cliente, cnpj, emissao, valor, venc, nome, numeroDoc, obs, quem }) {
  const venda = await contaVenda();
  const rServ = await (await import("@/lib/servicosReceita")).rateioDoPedido(numero).catch(() => null);   // v826 — pedido de serviço → receita do serviço
  const dados = { tipo: "RECEBER", titulo: nome, parceiro: cliente, documento: so(cnpj) || null, numeroDoc: numeroDoc || numero,
    emissao: emissao ? dUTC(emissao) : null, valor: r2(valor), vencimento: dUTC(venc), competencia: String(venc).slice(0, 7), previsao: false,
    rateio: rServ || (venda ? [{ contaId: venda.id, pct: 100 }] : []), forma: "PEDIDO", observacao: obs };
  const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: chave }, select: { id: true, status: true } });
  if (ja && ja.status !== "ABERTO" && ja.status !== "CANCELADO") return { id: ja.id, mantido: true };   // já recebido: não mexe
  if (ja) return prisma.finTitulo.update({ where: { id: ja.id }, data: { ...dados, status: "ABERTO", atualizadoPorNome: quem } });
  return prisma.finTitulo.create({ data: { ...dados, chaveImport: chave, criadoPorNome: quem } });
}
async function cancelarTitulo(chave, quem) {
  const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: chave, status: "ABERTO" }, select: { id: true } });
  if (ja) await prisma.finTitulo.update({ where: { id: ja.id }, data: { status: "CANCELADO", atualizadoPorNome: quem } });
}

const obsPrevista = (numero, x, despacho) => `PARCELA ${x.n}/${x.de} DO PEDIDO ${numero} · ${x.dias} ${x.tipo === "UTEIS" ? "DIAS ÚTEIS" : "DIAS"} DA ${x.base === "NF" ? "NF" : "ENTREGA"} · VENCIMENTO PREVISTO (BASE ${despacho ? "DESPACHO " + brData(despacho) : "EMISSÃO DO PEDIDO"}) — ACERTA NO FATURAMENTO`;

// v797 — uma vez: lança as parcelas previstas (NF/entrega) dos pedidos do sistema em andamento e cancela as contas abertas de pedidos na lixeira
export async function ajustarContasPedidosV797() {
  const K = "PEDIDOS|CONTAS_PREVISTAS_V797";
  if (globalThis.__v797) return; globalThis.__v797 = true;
  if (await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null)) return;
  const peds = await prisma.pedidoVenda.findMany({ where: { fonte: "SISTEMA", status: "ANDAMENTO", interno: false } });
  let n = 0;
  for (const ped of peds) {
    if (!ped.pagamento) continue;
    const em = ped.emissao ? ped.emissao.toISOString().slice(0, 10) : hojeISO();
    const desp = ped.despacho ? ped.despacho.toISOString().slice(0, 10) : null;
    const c = parcelasCalc(ped.pagamento, Number(ped.total), { emissao: em, nf: desp || em, entrega: desp || em });
    for (const x of c.parcelas) {
      if (x.base === "EMISSAO" || !(x.valor > 0)) continue;
      const ch = chaveParcela(ped.numero, x.n);
      if (await prisma.finTitulo.findFirst({ where: { chaveImport: ch, status: { not: "CANCELADO" } }, select: { id: true } })) continue;
      await titulo({ chave: ch, numero: ped.numero, cliente: ped.cliente, cnpj: ped.cnpj, emissao: em, valor: x.valor, venc: x.data, nome: `PEDIDO ${ped.numero} - PARC ${x.n}/${x.de}`,
        numeroDoc: `${ped.numero} · PARC ${x.n}/${x.de}`, obs: obsPrevista(ped.numero, x, desp), quem: "SISTEMA" });
      n++;
    }
    try { const { sincronizarComissoes } = await import("@/lib/comissoes"); await sincronizarComissoes(ped.numero, "SISTEMA"); } catch {}
  }
  const exc = await prisma.pedidoExcluido.findMany({ select: { numero: true } }).catch(() => []);
  let c2 = 0;
  for (const e of exc) c2 += (await prisma.finTitulo.updateMany({ where: { chaveImport: { startsWith: `PED|${e.numero}|` }, status: "ABERTO" }, data: { status: "CANCELADO", atualizadoPorNome: "SISTEMA · PEDIDO NA LIXEIRA" } })).count;
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ previstas: n, canceladas: c2, em: new Date().toISOString() }) } }).catch(() => null);
}

// itens do pedido de venda no formato do KM (codigo, descricao, qtd, preco, total, grade, parametros)
function itensPv(pp) {
  return (pp.itens || []).map((it) => {
    const grade = safe(it.gradeJson, []).filter((g) => num(g.qtd) > 0).map((g) => ({ tam: g.tam, qtd: num(g.qtd), ...(String(g.cod || "").trim() ? { cod: String(g.cod).trim() } : {}) }));   // v1263 — código especial do cliente
    const params = Object.entries(safe(it.parametrosJson, {})).filter(([k, v]) => !paramFora(k) && v)
      .map(([t, v]) => ({ t, v: typeof v === "object" ? partesTecido(v).join(" · ").toUpperCase() : String(v) }));
    // v890 — tamanho especial: as dimensões vão como parâmetro
    const esps = safe(it.gradeJson, []).filter((g) => num(g.qtd) > 0 && String(g.esp || "").trim()).map((g) => `${g.tam} ${num(g.qtd)}: ${String(g.esp).trim()}`.toUpperCase());
    if (esps.length) params.push({ t: "TAMANHO ESPECIAL", v: esps.join(" · ") });
    const qtd = grade.reduce((s, g) => s + g.qtd, 0);
    return { codigo: it.codigo || null, descricao: it.descricao || "", qtd, preco: num(it.valorUnitario), total: r2(qtd * num(it.valorUnitario)), grade, parametros: params,
      fppId: it.fppId || null, fppNumero: it.fppNumero ?? null, tipoPeca: it.tipoPecaNome || null, entrega: it.entregaData || null,   // v869
      ...(it.tipoPecaNome === "REVENDA" ? { revenda: true } : {}),   // v1474 — produto de revenda (PCP: fora das métricas de produção)
      corFpp: (() => { const t = safe(it.parametrosJson, {}).TECIDO; return t && typeof t === "object" && t.cor ? String(t.cor).toUpperCase() : null; })(),   // v664
      peca: (() => { const pj = safe(it.parametrosJson, {}); return Number(pj.PECA_GRUPO) > 0 ? { grupo: Number(pj.PECA_GRUPO), ordem: Number(pj.PECA_ORDEM) || 1 } : null; })() };   // v1276 — null limpa o vínculo antigo no merge
  });
}
// v1276 — serviços vinculados à mesma peça: { PECA_GRUPO, PECA_ORDEM } (a ordem é a sequência de execução no PCP)
function pecaDe(it) {
  const g = Number(it?.peca?.grupo ?? it?.pecaGrupo) || 0;
  return g > 0 ? { PECA_GRUPO: g, PECA_ORDEM: Number(it?.peca?.ordem ?? it?.pecaOrdem) || 1 } : {};
}

// ---------- v777 — #62: rascunho ----------
// pedido em elaboração: fica salvo com o número já reservado (nenhum outro pedido pega), mas fora do fluxo de produção,
// das compras e de qualquer indicador (não existe pedido de venda até "Gerar pedido")
export async function salvarRascunho(id) {
  const pp = await prisma.pp.findUnique({ where: { id: Number(id) }, select: { id: true, numero: true, efetivadoEm: true } });
  if (!pp) throw new Error("Pedido não encontrado.");
  if (pp.efetivadoEm) return { ok: true, numero: pp.numero, jaEfetivado: true };
  let numero = pp.numero;
  for (let t = 0; t < 5 && !numero; t++) {
    const [a, b] = await Promise.all([prisma.pp.findMany({ where: { numero: { not: null } }, select: { numero: true } }), prisma.pedidoVenda.findMany({ select: { numero: true } })]);
    const n = proximoNumero([...a, ...b].map((x) => x.numero));
    try { await prisma.pp.update({ where: { id: pp.id }, data: { numero: n } }); numero = n; } catch { /* nº tomado ao mesmo tempo */ }
  }
  if (!numero) throw new Error("Não consegui reservar o número do pedido — tente de novo.");
  await prisma.pp.update({ where: { id: pp.id }, data: { status: "RASCUNHO" } });
  return { ok: true, numero };
}

// ---------- efetivar ----------
export async function efetivarPedido(id, quem) {
  const pp = await prisma.pp.findUnique({ where: { id: Number(id) }, include: { itens: { orderBy: { id: "asc" } } } });
  if (!pp) throw new Error("Pedido não encontrado.");
  const { erros, avisos } = criticas(pp);
  if (!pp.efetivadoEm && pp.portalClienteId) { const { encerramentoDe } = await import("@/lib/portalEncerrado"); const e = encerramentoDe(pp.portalClienteId); if (e) erros.push(`Pedido do portal ${e.nome}: ${e.texto} Pedido novo não é efetivado.`); }   // v1644
  if (!pp.efetivadoEm && pp.portalStatus === "EM_ABERTO") erros.push("Pedido do portal ainda em aberto: o cliente não terminou de montar nem enviou o pedido.");   // v711
  if (!pp.efetivadoEm) {   // v707 — fase "recebendo detalhes": o link aberto segura o pedido fora da produção
    const { ppsRecebendoDetalhes } = await import("@/lib/dadosLink");
    if ((await ppsRecebendoDetalhes([pp.id]))[pp.id]) erros.push("Pedido recebendo detalhes: há link de preenchimento aberto. Feche o preenchimento e traga as respostas para a lista antes de enviar para a produção.");
  }
  // v1364 — pedido de ESTOQUE da loja: só itens de Peças prontas (item padrão ligado a um item do estoque da NORT)
  if (pp.nortEstoque) {
    const ips = new Set((await prisma.nortItem.findMany({ where: { itemPadraoId: { not: null }, ativo: true }, select: { itemPadraoId: true } })).map((x) => x.itemPadraoId));
    pp.itens.forEach((it, i) => { if (!it.itemPadraoId || !ips.has(it.itemPadraoId)) erros.push(`Item ${i + 1} (${it.descricao || "sem descrição"}): pedido de estoque da loja só aceita itens de Peças prontas (item padrão ligado ao estoque da NORT).`); });
  }
  if (erros.length) return { ok: false, erros, avisos };
  // v1241 — pedido NORT / loja com entrada: a conta da entrada nasce aberta e o pedido espera a baixa do financeiro
  if (!pp.efetivadoEm && pp.canalVenda) {
    const g = await (await import("@/lib/entradaPedido")).portaoEntrada(pp, quem);
    if (g) return { ...g, avisos: [...avisos, ...(g.avisos || [])] };
    pp.numero = (await prisma.pp.findUnique({ where: { id: pp.id }, select: { numero: true } }))?.numero || pp.numero;   // o portão pode ter reservado o número
  }
  let numero = pp.numero;
  if (!numero) {
    for (let t = 0; t < 5 && !numero; t++) {
      const [a, b] = await Promise.all([prisma.pp.findMany({ where: { numero: { not: null } }, select: { numero: true } }), prisma.pedidoVenda.findMany({ select: { numero: true } })]);
      const n = proximoNumero([...a, ...b].map((x) => x.numero));
      try { await prisma.pp.update({ where: { id: pp.id }, data: { numero: n } }); numero = n; } catch { /* nº tomado ao mesmo tempo: tenta o próximo */ }
    }
    if (!numero) throw new Error("Não consegui gerar o número do pedido — tente de novo.");
  }
  // v917 — #89: item no padrão "CLIENTE - PRODUTO" (portal e NORT têm o nome próprio; serviço não tem produto)
  if (pp.tipoPedido !== "SERVIÇO" && !pp.portalClienteId && !String(pp.extRef || "").startsWith("NORT|")) {
    try {
      const { prefixoCliente, comPrefixo } = await import("@/lib/nomeItemCliente");
      const pref = await prefixoCliente(pp.clienteCnpj, pp.clienteNome);
      for (const it of pp.itens || []) {
        const nova = comPrefixo(it.descricao, pref);
        if (nova && nova !== it.descricao) { await prisma.ppItem.update({ where: { id: it.id }, data: { descricao: nova } }); it.descricao = nova; }
      }
    } catch (e) { console.log("pedido/prefixo cliente:", e.message); }
  }
  const itens = itensPv(pp);
  const frete = freteTotal(pp);   // v746
  const valorItensE = r2(itens.reduce((s, i) => s + i.total, 0));
  const desconto = valorDesconto(pp.desconto, valorItensE);   // v750 — desconto no total do pedido
  const total = r2(valorItensE - desconto + frete);
  const qtd = itens.reduce((s, i) => s + i.qtd, 0);
  const despacho = pp.prazoDias != null ? somaDias(pp.emissao || hojeISO(), pp.prazoDias, pp.prazoTipo) : null;
  const kmSemPag = pp.kmAssumidoEm && !(pp.pagamento?.parcelas?.length || pp.pagamento?.entrada);   // v730 — assumido do KM: contas do KM ficam
  const pag = pp.interno || kmSemPag ? null : pp.pagamento;
  const calc = pag ? parcelasCalc(pag, total, { emissao: pp.emissao }) : null;
  const nfObs = textoObsNf({ numero, oc: pp.oc, nfObs: pp.nfObs });
  const atual = await prisma.pedidoVenda.findUnique({ where: { numero }, select: { id: true, status: true, fonte: true, itens: true, condicao: true, entradaValor: true, total: true, pagamento: true, emissao: true, despacho: true, interno: true } });
  if (atual?.status === "CANCELADO") return { ok: false, erros: [`O pedido ${numero} está cancelado. Para voltar, use Operação › Cancelados › Desfazer.`], avisos };   // v1812
  if (atual && atual.fonte !== "SISTEMA" && !pp.kmAssumidoEm) return { ok: false, erros: [`O pedido ${numero} veio do KM: as contas e o faturamento seguem pelo KM. Lance pedidos novos pelo botão "Novo pedido".`], avisos };
  const dados = {
    cliente: up(pp.clienteNome) || "SEM CLIENTE", identificador: up(pp.identificador) || null, cnpj: so(pp.clienteCnpj) || null,   // v1276 identificador
    emissao: pp.emissao ? dUTC(pp.emissao) : dUTC(hojeISO()),   // v1286 — linha tinha ficado dentro do comentário
    despacho: despacho ? dUTC(despacho) : null, condicao: pp.condicaoPagamento || null, entradaValor: calc ? (calc.entrada?.valor || 0) : null,
    vendedor: up(pp.vendedor), segmento: pp.segmento || null, tipoPedido: pp.tipoPedido === "SERVIÇO" ? "SERVIÇO" : pp.interno ? "INTERNO" : "VENDA NORMAL", oc: up(pp.oc), total, qtd, itens, interno: !!pp.interno,
    frete: frete > 0 ? frete : null, freteTipo: frete > 0 ? "CONTRATADO" : null,   // v746
    obs: pp.obs || null, pagamento: pag || null, entregaModo: pp.entregaModo || "UNICA", entregas: pp.entregas || [], nfObs, fonte: "SISTEMA", atualizadoPorNome: quem,
  };
  if (kmSemPag && atual) { dados.condicao = pp.condicaoPagamento || atual.condicao || null; dados.entradaValor = atual.entradaValor ?? null; }
  // v1359 — pedido já em andamento editado sem mudar valor, condição, emissão nem despacho (ex.: só a entrega/terceiros):
  //   as contas a receber e a comissão ficam como estão (antes eram relançadas)
  const isoD = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  const mesmoFin = !!atual && Math.abs(Number(atual.total || 0) - Number(total || 0)) < 0.005 && JSON.stringify(atual.pagamento || null) === JSON.stringify(dados.pagamento || null)
    && (atual.condicao || null) === (dados.condicao || null) && isoD(atual.emissao) === isoD(dados.emissao) && isoD(atual.despacho) === isoD(dados.despacho) && !!atual.interno === !!dados.interno;
  if (pp.kmAssumidoEm && atual && Array.isArray(atual.itens)) {   // v730 — itens do KM: mantém OP/setores/entregue
    const velhos = atual.itens.slice();
    dados.itens = dados.itens.map((it, i) => { const k = velhos.findIndex((v) => v && (v.codigo || null) === (it.codigo || null)); const v = k >= 0 ? velhos.splice(k, 1)[0] : velhos[i] || {}; return { ...v, ...it }; });
  }
  // v1531 — pedido já em andamento editado sem mexer nos itens (ex.: só valor/condição): a produção fica como está —
  //   sem nova tarefa de layout e sem voltar para Compras (antes o pedido concluído "entrava de novo" na Operação)
  const assin = (l) => JSON.stringify((Array.isArray(l) ? l : []).map((i) => [String(i?.descricao || "").trim().toUpperCase(), i?.codigo || null, Number(i?.qtd) || 0, i?.fppId ? Number(i.fppId) : null, i?.corFpp || null]));
  const producaoIgual = !!atual && !!pp.efetivadoEm && assin(atual.itens) === assin(dados.itens);
  const ped = atual
    ? await prisma.pedidoVenda.update({ where: { id: atual.id }, data: dados, select: { id: true } })
    : await prisma.pedidoVenda.create({ data: { numero, ...dados, status: "ANDAMENTO", criadoPorNome: quem }, select: { id: true } });
  try { await (await import("@/lib/pedidoIdentico")).avisarPedidosIdenticos(); } catch (e) { console.log("pedido idêntico:", e.message); }   // v866
  await prisma.pp.update({ where: { id: pp.id }, data: { status: pp.status === "FATURADO" ? "FATURADO" : "LANCADO", efetivadoEm: new Date(), efetivadoPorNome: quem, valorTotal: total } });
  // v792d — avisa o PCP na hora: ele relê este pedido (grade, detalhes, anexos) sem esperar a leitura periódica
  setTimeout(() => { getPcp(`/api/ext/erp-aviso?pedido=${encodeURIComponent(numero)}`).catch(() => {}); }, 2000);
  // v1085 — DTF/sublimação → demanda para o sistema de produção da NORT (Gerson)
  setTimeout(() => { import("@/lib/personalizacaoExt").then((m) => m.sincronizarPedido(pp.id)).catch((e) => console.log("perso/efetivar:", e.message)); }, 1500);
  // v906 — pedido da loja NORT (interno): o custo da FPP vai para o acerto NORT (guia NORT), sem contas a receber da Meridian
  if (String(pp.extRef || "").startsWith("NORT|")) {
    if (!pp.nortAcertoNf) try { await (await import("@/lib/nortInteg")).acertoDoPedidoNort(pp, numero, despacho, quem); } catch (e) { console.log("acerto NORT:", e.message); avisos.push(`Acerto NORT não lançado: ${e.message}`); }
    if (pp.canalVenda) {   // v1083 — venda ao cliente final → contas a receber no Portal NORT
      try { const r = await (await import("@/lib/portalFin")).contasVendaFinal(pp, numero, quem); if (r.aviso) avisos.push(r.aviso); } catch (e) { console.log("venda final NORT:", e.message); avisos.push(`Contas do Portal NORT não lançadas: ${e.message}`); }
    }
  }

  // contas a receber: entrada (na data informada) e parcelas contadas da emissão do pedido. NF/entrega: no faturamento
  const lancadas = [];
  const base = { numero, cliente: dados.cliente, cnpj: dados.cnpj, emissao: pp.emissao, quem };
  // v1730 — pedido para a NORT (CNPJ da NORT): sem contas de venda; a conta é o acerto NORT lançado na NF (metade do custo na NF, custo total no acerto)
  const { ehCnpjNort, cancelarContasVendaNort } = await import("@/lib/nortFaturamento");
  const paraNort = !pp.interno && !pp.canalVenda && !String(pp.extRef || "").startsWith("NORT|") && ehCnpjNort(dados.cnpj || pp.clienteCnpj);
  if (paraNort) await cancelarContasVendaNort(numero, quem).catch(() => 0);
  if (kmSemPag || mesmoFin || paraNort) { /* v730 — assumido do KM sem condição montada · v1359 — edição sem mudança financeira: as contas ficam como estão */ }
  else if (calc?.entrada) {
    await titulo({ ...base, chave: chaveEntrada(numero), valor: calc.entrada.valor, venc: calc.entrada.data, nome: `PEDIDO ${numero} - ENTRADA`,
      obs: `ENTRADA DO PEDIDO ${numero} · CONDIÇÃO ${dados.condicao || "—"}` });
    lancadas.push({ tipo: "ENTRADA", valor: calc.entrada.valor, data: calc.entrada.data });
  } else await cancelarTitulo(chaveEntrada(numero), quem);
  // v797 — todo pedido gera as contas a receber na hora: as parcelas da NF / da entrega entram com vencimento previsto
  //   (contado do despacho) e o Faturar só acerta a data. Pedido já faturado: as parcelas da NF/entrega ficam como estão.
  const calcPrev = pag ? parcelasCalc(pag, total, { emissao: pp.emissao, nf: despacho || pp.emissao || hojeISO(), entrega: despacho || pp.emissao || hojeISO() }) : null;
  for (let i = 1; i <= (kmSemPag || mesmoFin || paraNort ? 0 : 24); i++) {
    const x = calc?.parcelas?.[i - 1];
    if (x && x.base === "EMISSAO") {
      await titulo({ ...base, chave: chaveParcela(numero, i), valor: x.valor, venc: x.data, nome: `PEDIDO ${numero} - PARC ${i}/${x.de}`,
        numeroDoc: `${numero} · PARC ${i}/${x.de}`, obs: `PARCELA ${i}/${x.de} DO PEDIDO ${numero} · ${x.dias} ${x.tipo === "UTEIS" ? "DIAS ÚTEIS" : "DIAS"} DA EMISSÃO` });
      lancadas.push({ tipo: `PARC ${i}/${x.de}`, valor: x.valor, data: x.data });
    } else if (x && atual?.status === "FATURADO") { /* já faturado: vale o que o faturamento lançou */ }
    else if (x) {
      // v1360 — parcela contada da NF/entrega não existe até a NF: nada no contas a receber (a prevista antiga, se aberta, sai)
      const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: chaveParcela(numero, i), status: "ABERTO", observacao: { contains: "VENCIMENTO PREVISTO" } }, select: { id: true } });
      if (ja) await prisma.finTitulo.update({ where: { id: ja.id }, data: { status: "CANCELADO", atualizadoPorNome: quem } });
      void calcPrev;
    } else await cancelarTitulo(chaveParcela(numero, i), quem);   // parcela que saiu
  }

  // v617 — item com FPP indexada no lançamento vai direto para o levantamento; sem FPP passa pela Sincronização de pedidos
  //        (pedido de serviço não passa por Compras)
  const compras = [];
  const chaves = itensDoPedido({ itens });
  for (let i = 0; i < (dados.tipoPedido === "SERVIÇO" || producaoIgual ? 0 : itens.length); i++) {
    const it = itens[i];
    if (!it.fppId) continue;
    try {
      const fpp = await prisma.fpp.findUnique({ where: { id: Number(it.fppId) } });
      if (!fpp) continue;
      const ch = chaves[i].chave;
      const at = await prisma.compraItem.findUnique({ where: { pedidoNumero_chave: { pedidoNumero: numero, chave: ch } } });
      if (at && at.status !== "LEVANTAMENTO") continue;
      if (at && at.fppId === fpp.id && Number(at.quantidade) === it.qtd && (at.corFpp || null) === (it.corFpp || null)) continue;
      const demanda = await demandaDoItem(fpp, it.qtd, undefined, null, it.corFpp || null, it.grade || { pedidoNumero: numero, chave: ch });
      const d = { descricao: it.descricao, quantidade: it.qtd, valorUnitario: it.preco || null, cliente: dados.cliente, entrega: it.entrega ? dUTC(it.entrega) : dados.despacho,   // v869
        fppId: fpp.id, fppNumero: fpp.numero, corFpp: it.corFpp || null, status: "LEVANTAMENTO", demanda, vinculadoPorNome: quem };
      if (at) await prisma.compraItem.update({ where: { id: at.id }, data: d });
      else await prisma.compraItem.create({ data: { pedidoNumero: numero, chave: ch, ...d } });
      compras.push(ch);
    } catch (e) { avisos.push(`Item ${i + 1}: não foi para Compras (${e.message}).`); }
  }
  // v1309 — item que mudou de chave (ex.: ganhou código, ITEM1 → CT.001.0028) deixava a demanda antiga no levantamento e a malha saía em dobro:
  //   tira do levantamento os itens deste pedido cuja chave não existe mais (só LEVANTAMENTO; PIC/OC ficam como estão)
  if (dados.tipoPedido !== "SERVIÇO" && !producaoIgual) {
    try {
      const vivas = new Set(chaves.map((c) => c.chave));
      const velhos = await prisma.compraItem.findMany({ where: { pedidoNumero: numero, status: "LEVANTAMENTO" }, select: { id: true, chave: true } });
      const sobra = velhos.filter((v) => !vivas.has(v.chave)).map((v) => v.id);
      if (sobra.length) await prisma.compraItem.deleteMany({ where: { id: { in: sobra } } });
    } catch (e) { console.log("compras/chaves antigas:", e.message); }
  }
  // v754 — os produtos do pedido entram no cadastro de itens (ou atualizam o item que já existe)
  try { const { registrarItensDoPedido } = await import("@/lib/itensPadrao"); const ri = await registrarItensDoPedido(pp.id, quem); if (ri.novos) avisos.push(`${ri.novos} produto(s) novo(s) entraram no cadastro de itens.`); } catch (e) { console.log("itens/cadastro:", e.message); }
  // v747 — comissão do vendedor no contas a pagar (proporcional a cada conta a receber lançada)
  if (!mesmoFin) { try { const { sincronizarComissoes } = await import("@/lib/comissoes"); await sincronizarComissoes(numero, quem); } catch (e) { avisos.push(`Comissão não lançada (${e.message}).`); } }
  // v1359 — itens sem FPP no lançamento mas que já estão em Compras (FPP vinculada na Sincronização): não é pendência
  let avisosF = avisos, pendentesSinc = null;
  if (atual) {
    try {
      const ci = await prisma.compraItem.findMany({ where: { pedidoNumero: numero, fppId: { not: null } }, select: { chave: true } });
      if (ci.length) { const tem = new Set(ci.map((x) => x.chave)); const semFpp = chaves.map((c, i) => (!itens[i]?.fppId && !tem.has(c.chave) ? i + 1 : null)).filter(Boolean);
        avisosF = avisos.filter((a) => !/sem FPP indexada/.test(a) || semFpp.some((n) => a.startsWith(`Item ${n}:`))); pendentesSinc = semFpp.length; }
    } catch {}
  }
  return { ok: true, numero, pedidoId: ped.id, lancadas, compras, avisos: avisosF, nfObs, contasMantidas: mesmoFin, pendentesSinc, producaoIgual };
}

// ---------- faturar ----------
// NF emitida: lança as parcelas contadas da NF e da entrega (pede a previsão de entrega quando alguma usa a entrega)
export async function faturarPedido(id, { nf, emissaoNf, entrega } = {}, quem) {
  const pp = await prisma.pp.findUnique({ where: { id: Number(id) }, select: { id: true, numero: true, efetivadoEm: true, interno: true } });
  if (!pp?.numero || !pp.efetivadoEm) throw new Error("Efetive o pedido antes de faturar.");
  const ped = await prisma.pedidoVenda.findUnique({ where: { numero: pp.numero } });
  if (!ped) throw new Error("Pedido de venda não encontrado.");
  const nfN = String(nf || "").replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!nfN) throw new Error("Informe o número da NF.");
  const dNf = /^\d{4}-\d{2}-\d{2}$/.test(String(emissaoNf || "")) ? emissaoNf : hojeISO();
  const calc = ped.interno || !ped.pagamento ? null : parcelasCalc(ped.pagamento, Number(ped.total), { emissao: ped.emissao?.toISOString().slice(0, 10), nf: dNf, entrega });
  const precisaEntrega = !!calc?.parcelas.some((x) => x.base === "ENTREGA");
  if (precisaEntrega && !/^\d{4}-\d{2}-\d{2}$/.test(String(entrega || ""))) return { ok: false, pedirEntrega: true };
  const lancadas = [];
  for (const x of calc?.parcelas || []) {
    if (x.base === "EMISSAO") continue;
    await titulo({ chave: chaveParcela(ped.numero, x.n), numero: ped.numero, cliente: ped.cliente, cnpj: ped.cnpj, emissao: dNf, valor: x.valor, venc: x.data,
      nome: `NF ${nfN} - PEDIDO ${ped.numero} - PARC ${x.n}/${x.de}`, numeroDoc: `${nfN} · PARC ${x.n}/${x.de}`, quem,
      obs: `PARCELA ${x.n}/${x.de} DO PEDIDO ${ped.numero} · ${x.dias} ${x.tipo === "UTEIS" ? "DIAS ÚTEIS" : "DIAS"} DA ${x.base === "NF" ? "EMISSÃO DA NF" : "ENTREGA (PREVISÃO " + brData(entrega) + ")"}` });
    lancadas.push({ tipo: `PARC ${x.n}/${x.de}`, valor: x.valor, data: x.data, base: x.base });
  }
  const nfs = [...new Set([...String(ped.nfNumero || "").split(/[,\s]+/).filter(Boolean), nfN])].join(", ");
  await prisma.pedidoVenda.update({ where: { id: ped.id }, data: { status: "FATURADO", nfNumero: nfs, faturadoEm: dUTC(dNf),
    ...(entrega ? { entregaPrevista: dUTC(entrega) } : {}), atualizadoPorNome: quem } });
  await prisma.pp.update({ where: { id: pp.id }, data: { status: "FATURADO" } });
  try { const { sincronizarComissoes } = await import("@/lib/comissoes"); await sincronizarComissoes(ped.numero, quem); } catch (e) { console.log("comissao/faturar:", e.message); }   // v747 — parcelas da NF levam a parte delas
  return { ok: true, lancadas };
}

// v820 — pedido marcado SEM NOTA: as parcelas que esperariam a NF (ou a entrega) vão para o contas a receber com a data da marcação
//   como base. Mesma chave das parcelas do faturamento: se depois sair NF, o título é atualizado (não duplica).
//   Pedido sem prazo de pagamento (ex.: vindo do KM) → um título com o saldo a faturar, vencendo na data da marcação.
export async function lancarSemNota(numero, quem, data) {
  const ped = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!ped || ped.interno) return { lancadas: [] };
  const dBase = /^\d{4}-\d{2}-\d{2}$/.test(String(data || "")) ? data : hojeISO();
  const entrega = ped.entregaPrevista ? ped.entregaPrevista.toISOString().slice(0, 10) : dBase;
  const lancadas = [];
  const calc = ped.pagamento ? parcelasCalc(ped.pagamento, Number(ped.total), { emissao: ped.emissao?.toISOString().slice(0, 10), nf: dBase, entrega }) : null;
  if (calc && (calc.parcelas.length || calc.entrada)) {
    for (const x of calc.parcelas) {
      if (x.base === "EMISSAO") continue;   // já lançada ao efetivar
      await titulo({ chave: chaveParcela(ped.numero, x.n), numero: ped.numero, cliente: ped.cliente, cnpj: ped.cnpj, emissao: dBase, valor: x.valor, venc: x.data,
        nome: `SEM NOTA - PEDIDO ${ped.numero} - PARC ${x.n}/${x.de}`, numeroDoc: `SEM NOTA · PARC ${x.n}/${x.de}`, quem,
        obs: `PARCELA ${x.n}/${x.de} DO PEDIDO ${ped.numero} · PEDIDO SEM NOTA · ${x.dias} ${x.tipo === "UTEIS" ? "DIAS ÚTEIS" : "DIAS"} A PARTIR DE ${brData(x.base === "ENTREGA" ? entrega : dBase)}` });
      lancadas.push({ tipo: `PARC ${x.n}/${x.de}`, valor: x.valor, data: x.data });
    }
  } else {
    const v = ped.vlEntregar != null ? Number(ped.vlEntregar) : Number(ped.total);
    if (v > 0) {
      await titulo({ chave: `PV:${ped.numero}:SEMNOTA`, numero: ped.numero, cliente: ped.cliente, cnpj: ped.cnpj, emissao: dBase, valor: v, venc: dBase,
        nome: `SEM NOTA - PEDIDO ${ped.numero}`, numeroDoc: "SEM NOTA", quem, obs: `PEDIDO ${ped.numero} SEM NOTA · SEM PRAZO DE PAGAMENTO NO PEDIDO — CONFIRA O VENCIMENTO` });
      lancadas.push({ tipo: "ÚNICA", valor: v, data: dBase });
    }
  }
  return { lancadas };
}

// v1073 — pedido SEM NF com contas a receber lançadas à mão: prévia (sugestão pelo prazo do pedido) e gravação
//   As linhas sugeridas usam a mesma chave das parcelas do pedido (atualiza o título previsto, não duplica);
//   linhas a mais ganham chave própria; parcelas sugeridas que saíram da lista são canceladas (se ainda em aberto).
function sugestaoSemNota(ped, dBase) {
  const entrega = ped.entregaPrevista ? ped.entregaPrevista.toISOString().slice(0, 10) : dBase;
  const calc = ped.pagamento ? parcelasCalc(ped.pagamento, Number(ped.total), { emissao: ped.emissao?.toISOString().slice(0, 10), nf: dBase, entrega }) : null;
  if (calc && (calc.parcelas.length || calc.entrada)) {
    // v1541 — a entrada (lançada no pedido) também aparece como já no contas a receber e conta na soma da tela
    const jaLanc = [...(calc.entrada?.valor > 0 ? [{ rotulo: "ENTRADA", valor: r2(calc.entrada.valor), venc: calc.entrada.data }] : []),
      ...calc.parcelas.filter((x) => x.base === "EMISSAO").map((x) => ({ n: x.n, de: x.de, rotulo: `PARC ${x.n}/${x.de}`, valor: r2(x.valor), venc: x.data }))];
    const pend = calc.parcelas.filter((x) => x.base !== "EMISSAO").map((x) => ({ chave: chaveParcela(ped.numero, x.n), rotulo: `PARC ${x.n}/${x.de}`, valor: r2(x.valor), venc: x.data }));
    return { jaLanc, pend };
  }
  const v = ped.vlEntregar != null ? Number(ped.vlEntregar) : Number(ped.total);
  return { jaLanc: [], pend: v > 0 ? [{ chave: `PV:${ped.numero}:SEMNOTA`, rotulo: "ÚNICA", valor: r2(v), venc: dBase }] : [] };
}
export async function previaSemNota(numero) {
  const ped = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!ped) return { error: "Pedido não encontrado." };
  // v1297 — pedido interno também fatura sem NF (a tela já vem com "não lançar contas" marcado)
  const { jaLanc, pend } = sugestaoSemNota(ped, hojeISO());
  return { ok: true, interno: !!ped.interno, numero: ped.numero, cliente: ped.cliente, total: r2(ped.total), aFaturar: ped.vlEntregar != null ? r2(ped.vlEntregar) : r2(ped.total), jaLanc,
    parcelas: pend.map((x) => ({ valor: x.valor, venc: x.venc, rotulo: x.rotulo })) };
}
export async function lancarSemNotaManual(numero, quem, linhas) {
  const ped = await prisma.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!ped) return { error: "Pedido não encontrado." };
  const ls = (Array.isArray(linhas) ? linhas : []).map((l) => ({ valor: r2(num(l.valor)), venc: String(l.venc || "").slice(0, 10), obs: String(l.obs || "").trim().slice(0, 300) }));
  if (!ls.length) {   // v1727 — as contas lançadas no pedido (entrada / parcelas na emissão) já cobrem o a faturar: nada a lançar
    const { jaLanc } = sugestaoSemNota(ped, hojeISO());
    const aFat = ped.vlEntregar != null ? Number(ped.vlEntregar) : Number(ped.total);
    if (jaLanc.length && r2(jaLanc.reduce((a, x) => a + x.valor, 0)) >= r2(aFat) - 0.01) return { ok: true, lancadas: [] };
    return { error: "Informe ao menos uma parcela." };
  }
  for (const [i, l] of ls.entries()) {
    if (!(l.valor > 0)) return { error: `Parcela ${i + 1}: valor inválido.` };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(l.venc)) return { error: `Parcela ${i + 1}: informe o vencimento.` };
  }
  const dBase = hojeISO();
  const { pend } = sugestaoSemNota(ped, dBase);
  const de = ls.length, lancadas = [];
  for (const [i, l] of ls.entries()) {
    const chave = i < pend.length ? pend[i].chave : `PED|${ped.numero}|SEMNOTA|${i + 1}`;
    await titulo({ chave, numero: ped.numero, cliente: ped.cliente, cnpj: ped.cnpj, emissao: dBase, valor: l.valor, venc: l.venc,
      nome: `SEM NOTA - PEDIDO ${ped.numero} - PARC ${i + 1}/${de}`, numeroDoc: `SEM NOTA · PARC ${i + 1}/${de}`, quem,
      obs: [`PARCELA ${i + 1}/${de} DO PEDIDO ${ped.numero} · PEDIDO SEM NF · LANÇADA À MÃO POR ${String(quem || "—").toUpperCase()}`, l.obs].filter(Boolean).join(" · ") });
    lancadas.push({ tipo: `PARC ${i + 1}/${de}`, valor: l.valor, data: l.venc });
  }
  // sugeridas que ficaram de fora e linhas extras de um lançamento anterior maior → canceladas (só se em aberto)
  for (const x of pend.slice(ls.length)) await cancelarTitulo(x.chave, quem);
  for (let i = Math.max(ls.length, pend.length) + 1; i <= 60; i++) {
    const ch = `PED|${ped.numero}|SEMNOTA|${i}`;
    if (!(await prisma.finTitulo.findFirst({ where: { chaveImport: ch }, select: { id: true } }))) break;
    await cancelarTitulo(ch, quem);
  }
  try { const { sincronizarComissoes } = await import("@/lib/comissoes"); await sincronizarComissoes(ped.numero, quem); } catch (e) { console.log("comissao/semNota:", e.message); }
  return { ok: true, lancadas };
}

// ---------- catálogo de itens do KM ----------
// KmProduto (enviado pelo agente) + itens dos pedidos que já vieram do KM (código, descrição e parâmetros de produção)
export async function catalogoItens(q, max = 15) {
  const t = String(q || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
  if (t.length < 2) return [];
  const palavras = t.split(/\s+/).filter(Boolean);
  const casa = (s) => { const x = String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase(); return palavras.every((w) => x.includes(w)); };
  const out = new Map();
  // v840 — sem acento/cedilha dos dois lados (o contains do Postgres diferencia "CALCA" de "CALÇA")
  const SEM = (col) => `translate(upper(${col}), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ', 'AAAAAEEEEIIIIOOOOOUUUUCNAAAAAEEEEIIIIOOOOOUUUUCN')`;
  const cond = palavras.map((_, i) => `(${SEM('"codigo"')} LIKE $${i + 1} OR ${SEM('"nome"')} LIKE $${i + 1})`).join(" AND ");
  const cods = await prisma.$queryRawUnsafe(`SELECT "codigo" FROM "KmProduto" WHERE ${cond} ORDER BY "usos" DESC, "nome" ASC LIMIT ${Number(max) || 15}`, ...palavras.map((w) => `%${w}%`)).catch(() => []);
  const ordem = cods.map((r) => r.codigo);
  const doKm = ordem.length ? (await prisma.kmProduto.findMany({ where: { codigo: { in: ordem } } }).catch(() => [])).sort((x, y) => ordem.indexOf(x.codigo) - ordem.indexOf(y.codigo)) : [];
  for (const p of doKm) out.set(p.codigo, { codigo: p.codigo, descricao: p.nome, ncm: p.ncm || null, gtin: p.gtin || null, parametros: (Array.isArray(p.parametros) ? p.parametros : []).filter((x) => !paramFora(x.t)), preco: p.preco != null ? Number(p.preco) : null, origem: "KM" });
  if (out.size < max) {
    const peds = await prisma.pedidoVenda.findMany({ where: { OR: [{ fonte: null }, { fonte: { not: "SISTEMA" } }] }, select: { itens: true, emissao: true }, orderBy: { emissao: "desc" }, take: 1500 });
    for (const p of peds) for (const it of Array.isArray(p.itens) ? p.itens : []) {
      const cod = String(it.codigo || "").trim();
      if (!cod || out.has(cod) || !(casa(cod) || casa(it.descricao) || casa(it.descricaoPP))) continue;
      out.set(cod, { codigo: cod, descricao: String(it.descricaoPP || it.descricao || "").toUpperCase(), parametros: (it.parametros || []).filter((x) => x?.t && !paramFora(x.t)),
        preco: it.preco ?? null, origem: "PEDIDO KM" });
      if (out.size >= max) break;
    }
  }
  return [...out.values()].slice(0, max);
}

// agente do PC → KmProduto
export async function sincronizarProdutosKm(lista) {
  const l = (Array.isArray(lista) ? lista : []).filter((x) => x && String(x.codigo || "").trim());
  const res = { recebidos: l.length, gravados: 0, erros: [] };
  const agora = new Date();
  for (let i = 0; i < l.length; i += 200) {
    const ops = l.slice(i, i + 200).map((p) => {
      const codigo = String(p.codigo).trim();
      const nome = String(p.nome || p.descricao || codigo).replace(/\s+/g, " ").trim().toUpperCase();
      const detalhe = p.detalhe ? rtfTexto(p.detalhe).slice(0, 8000) : null;
      const data = { kmId: Number.isFinite(Number(p.id)) ? Number(p.id) : null, nome, detalhe, parametros: p.detalhe ? parametrosDoDetalhe(p.detalhe) : [],
        preco: Number.isFinite(Number(p.preco)) && p.preco != null ? Number(p.preco) : null, usos: Number(p.usos) || 0, kmSyncEm: agora,
        ncm: String(p.ncm || "").replace(/\D/g, "").slice(0, 8) || null, gtin: String(p.gtin || "").replace(/\D/g, "").slice(0, 14) || null, unidade: p.unidade ? String(p.unidade).trim().toUpperCase().slice(0, 10) : null };   // v670
      return prisma.kmProduto.upsert({ where: { codigo }, create: { codigo, ...data }, update: data });
    });
    try { await prisma.$transaction(ops); res.gravados += ops.length; } catch (e) { if (res.erros.length < 10) res.erros.push(String(e.message).slice(0, 200)); }
  }
  await prisma.finConfig.upsert({ where: { chave: "KM_PRODUTOS_SYNC" }, update: { valor: JSON.stringify({ em: agora.toISOString(), ...res }) },
    create: { chave: "KM_PRODUTOS_SYNC", valor: JSON.stringify({ em: agora.toISOString(), ...res }) } });
  return res;
}

// FPPs para indexar no item (busca por nº, item, nome comercial ou cliente; as do cliente primeiro)
export async function buscarFpps(q, cliente, max = 12) {
  const t = String(q || "").trim();
  const n = Number(t.replace(/\D/g, ""));
  const lista = await prisma.fpp.findMany({ orderBy: { createdAt: "desc" }, take: 3000,
    select: { id: true, numero: true, tipo: true, item: true, nomeComercial: true, clienteId: true, clienteGrupoId: true, clienteNome: true, valorProposto: true, entradas: true, resultados: true, createdAt: true } });
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  const pal = norm(t).split(/\s+/).filter(Boolean);
  const cli = norm(cliente).split(/\s+/).filter((w) => w.length > 2).slice(0, 2);
  // v1052 — FPPs do grupo do cliente (escolhidas para o grupo ou de outra empresa do grupo) também são "do cliente"
  let gid = null, doGrupo = new Set();
  if (String(cliente || "").trim()) {
    const c = await prisma.cliente.findFirst({ where: { OR: [{ razaoSocial: { equals: String(cliente).trim(), mode: "insensitive" } }, { nomeFantasia: { equals: String(cliente).trim(), mode: "insensitive" } }], grupoId: { not: null } }, select: { grupoId: true } }).catch(() => null);
    if (c?.grupoId) { gid = c.grupoId; doGrupo = new Set((await prisma.cliente.findMany({ where: { grupoId: gid }, select: { id: true } })).map((x) => x.id)); }
  }
  const doCli = (f) => (cli.length && cli.every((w) => norm(f.clienteNome).includes(w))) || (gid && (f.clienteGrupoId === gid || doGrupo.has(f.clienteId)));
  const ok = (f) => !pal.length || (/^\d+$/.test(t) && f.numero === n) || pal.every((w) => norm([f.numero, f.item, f.nomeComercial, f.clienteNome].join(" ")).includes(w));
  return lista.filter((f) => ok(f) && (pal.length || doCli(f))).sort((a, b) => (doCli(b) ? 1 : 0) - (doCli(a) ? 1 : 0)).slice(0, max).map(resumoFpp);
}
