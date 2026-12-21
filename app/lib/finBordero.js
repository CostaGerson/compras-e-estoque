// v1724 — Borderô de cheques da factoring (Azul Capital e layout antigo "Nº Operação:") pelo botão de antecipação.
//   Cheque PRÓPRIO (emitente = Meridian/Nort): é empréstimo. Conta a PAGAR do cheque (valor e vencimento do cheque), com rateio
//     principal 2131300 PGTO ANTECIPAÇÃO FACTORING + deságio 2135000 JUROS + consulta/tarifa 2134000 TAXAS; e conta a RECEBER do
//     líquido creditado (1133000 ANTECIPAÇÃO FACTORING), vencendo na data da operação, para casar com o crédito do extrato.
//   Cheque de TERCEIRO (cliente): desconto do recebível. A conta a receber do cliente é baixada como DESCONTADA pelo valor cheio
//     (ou criada com crítica) e o deságio/consulta/tarifa viram conta a pagar já paga na data da operação.
//   Tudo idempotente pela chaveImport "BORDERO|<CNPJ credor>|<operação>|…": reprocessar só completa o que faltou.
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { garantirContas } from "@/lib/fin";
import { lerDocumento } from "@/lib/finDocumentos";

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const r4 = (v) => Math.round((Number(v) || 0) * 1e6) / 1e6;   // pct com 6 casas: as partes fecham no centavo
const dUTC = (s) => new Date(`${s}T00:00:00Z`);
const dBR = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
const so = (s) => String(s || "").replace(/\D/g, "");
const PROPRIOS = ["48011287", "55116246"];   // Meridian e Nort
const CONTAS = { principal: "2131300", juros: "2135000", taxas: "2134000", credito: "1133000", venda: "1111000" };

export async function lerBordero(nome, buf) {
  const d = await lerDocumento(nome, buf);
  if (d.tipo !== "BORDERO") return null;
  return d;
}

// partes de cada cheque: deságio, consulta e a parte da tarifa da operação (proporcional ao valor)
function montar(d) {
  const total = r2(d.cheques.reduce((a, c) => a + c.valor, 0));
  const tarifas = r2(d.tarifas || 0);
  let tarUsada = 0;
  const cheques = d.cheques.map((c, i) => {
    const tar = i === d.cheques.length - 1 ? r2(tarifas - tarUsada) : r2(total ? tarifas * c.valor / total : 0);
    tarUsada = r2(tarUsada + tar);
    const desagio = r2(c.desagio ?? c.factoring ?? 0), consulta = r2(c.consulta ?? 0);
    const encargos = r2(desagio + consulta + tar);
    return { ...c, desagio, consulta, tarifa: tar, encargos, principal: r2(c.valor - encargos), proprio: PROPRIOS.includes(so(c.emitente).slice(0, 8)) };
  });
  const liquido = d.liquido ?? r2(total - cheques.reduce((a, c) => a + c.encargos, 0));
  const credor = /AZUL CAPITAL/.test(d.credor || "") ? "AZUL CAPITAL" : String(d.credor || "FACTORING").trim();
  const prova = {
    valor: { pdf: d.valorOperacao, lido: total, ok: d.valorOperacao == null || Math.abs(total - d.valorOperacao) < 0.02 },
    liquido: { pdf: d.liquido, lido: r2(total - cheques.reduce((a, c) => a + c.encargos, 0)), ok: d.liquido == null || Math.abs(total - cheques.reduce((a, c) => a + c.encargos, 0) - d.liquido) < 0.02 },
  };
  return { operacao: d.operacao, credor, credorNome: d.credor, credorCnpj: so(d.cnpj), data: d.dataOperacao, fator: d.fator, total, tarifas, liquido: r2(liquido), cheques, prova };
}
const chave = (b, resto) => `BORDERO|${b.credorCnpj || b.credor}|${b.operacao}|${resto}`;

// conta a pagar do cheque próprio já lançada (por esta rotina ou pelo importador de documentos: "ANTECIPAÇÃO BD1346 · CHEQUE 850006")
async function pagarDoCheque(b, c) {
  return (await prisma.finTitulo.findFirst({ where: { chaveImport: chave(b, `CHEQUE|${c.cheque}`) } }))
    || (await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", status: { not: "CANCELADO" }, titulo: { contains: `BD${b.operacao}` }, AND: [{ titulo: { contains: c.cheque } }] } }));
}
async function receberDoCliente(c, usadas) {
  const ts = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: "ABERTO", valor: { gte: c.valor - 0.01, lte: c.valor + 0.01 } },
    select: { id: true, titulo: true, parceiro: true, documento: true, valor: true, vencimento: true, status: true } });
  const raiz = so(c.emitente).slice(0, 8);
  const l = ts.filter((t) => !usadas.has(t.id) && (so(t.documento) === so(c.emitente) || (raiz.length === 8 && so(t.documento).slice(0, 8) === raiz)))
    .sort((a, x) => Math.abs(+a.vencimento - +dUTC(c.vencimento)) - Math.abs(+x.vencimento - +dUTC(c.vencimento)));
  if (l[0]) usadas.add(l[0].id);
  return l[0] || null;
}
const saidaT = (t) => t && { id: t.id, titulo: t.titulo, parceiro: t.parceiro, valor: Number(t.valor), vencimento: t.vencimento?.toISOString().slice(0, 10), status: t.status };

export async function analisarBordero(nome, b64) {
  const buf = Buffer.from(String(b64 || ""), "base64");
  const d = await lerBordero(nome, buf);
  if (!d) return null;
  if (!d.cheques?.length) throw new Error("Borderô reconhecido, mas não consegui ler os cheques.");
  const b = montar(d);
  const usadas = new Set();
  const itens = [];
  for (const c of b.cheques) {
    if (c.proprio) {
      const t = await pagarDoCheque(b, c);
      itens.push({ ...c, acao: t ? "JA_LANCADO" : "PAGAR", conta: saidaT(t) });
    } else {
      const t = await receberDoCliente(c, usadas);
      itens.push({ ...c, acao: t ? "BAIXAR" : "CRIAR", conta: saidaT(t) });
    }
  }
  const proprio = r2(itens.filter((c) => c.proprio).reduce((a, c) => a + c.principal, 0));
  const cred = proprio > 0 ? await prisma.finTitulo.findFirst({ where: { chaveImport: chave(b, "CREDITO") }, select: { id: true } }) : null;
  const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: { startsWith: chave(b, "") } }, select: { createdAt: true } });
  return { bordero: true, nome, ...b, itens, creditoEmprestimo: proprio, creditoJa: !!cred, jaImportado: ja ? { em: ja.createdAt } : null };
}

export async function aplicarBordero(nome, b64, { quem } = {}) {
  const a = await analisarBordero(nome, b64);
  if (!a) throw new Error("Não é um borderô de cheques.");
  if (!a.data) throw new Error("Não achei a data da operação no borderô.");
  await garantirContas();
  const contas = await prisma.finConta.findMany({ where: { codigo: { in: Object.values(CONTAS) } }, select: { id: true, codigo: true } });
  const idDe = (k) => contas.find((x) => x.codigo === CONTAS[k])?.id || null;
  const buf = Buffer.from(String(b64), "base64");
  const anexo = { nome: `BORDERO ${a.operacao} ${a.credor}.pdf`.replace(/[\\/:*?"<>|]/g, ""), mime: "application/pdf", tamanho: buf.length, conteudo: String(b64),
    hash: createHash("sha256").update(buf).digest("hex"), criadoPorNome: quem || null };
  const anexar = async (id) => { if (!(await prisma.finTituloAnexo.findFirst({ where: { tituloId: id, hash: anexo.hash }, select: { id: true } }))) await prisma.finTituloAnexo.create({ data: { ...anexo, tituloId: id } }); };
  const out = { operacao: a.operacao, pagar: 0, valorPagar: 0, credito: false, valorCredito: 0, baixadas: 0, criadas: 0, encargos: 0, valorEncargos: 0, jaFeitos: 0 };
  const obsOp = `BORDERÔ ${a.operacao} · ${a.credor} · OPERAÇÃO DE ${dBR(a.data)}${a.fator ? ` · FATOR ${a.fator}%` : ""}`;
  for (const c of a.itens) {
    if (c.proprio) {
      if (c.conta) {   // já lançada (aqui ou no importador de documentos): acerta o rateio se ainda está em aberto
        const t = await prisma.finTitulo.findUnique({ where: { id: c.conta.id } });
        if (t?.status === "ABERTO") await prisma.finTitulo.update({ where: { id: t.id }, data: { rateio: rateioCheque(c, idDe), chaveImport: t.chaveImport || chave(a, `CHEQUE|${c.cheque}`) } });
        if (t) await anexar(t.id);
        out.jaFeitos++; continue;
      }
      const t = await prisma.finTitulo.create({ data: {
        tipo: "PAGAR", titulo: `ANTECIPAÇÃO BD${a.operacao} · CHEQUE ${c.cheque}`, parceiro: a.credorNome || a.credor, documento: a.credorCnpj || null, numeroDoc: c.cheque,
        valor: c.valor, vencimento: dUTC(c.vencimento), competencia: c.vencimento.slice(0, 7), previsao: false, valorConfirmado: true, formaPagamento: "CHEQUE",
        rateio: rateioCheque(c, idDe), forma: "IMPORTACAO", chaveImport: chave(a, `CHEQUE|${c.cheque}`), criadoPorNome: quem || null,
        observacao: `${obsOp} · CHEQUE ${c.cheque} (BANCO ${c.banco}) · PRINCIPAL R$ ${c.principal.toFixed(2)} + DESÁGIO R$ ${c.desagio.toFixed(2)} + CONSULTA R$ ${c.consulta.toFixed(2)} + TARIFA R$ ${c.tarifa.toFixed(2)}`,
      } });
      await anexar(t.id);
      out.pagar++; out.valorPagar = r2(out.valorPagar + c.valor);
      continue;
    }
    // cheque de terceiro: recebível do cliente descontado na factoring
    const k = chave(a, `TERCEIRO|${c.cheque}`);
    if (await prisma.finTitulo.findFirst({ where: { chaveImport: k }, select: { id: true } })) { out.jaFeitos++; continue; }
    const obs = `${obsOp} · CHEQUE ${c.cheque} DESCONTADO`;
    if (c.conta) {
      const t = await prisma.finTitulo.findUnique({ where: { id: c.conta.id } });
      if (t?.status === "ABERTO") {
        await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "PAGO", dataPagamento: dUTC(a.data), valorPago: c.valor, cobranca: "DESCONTADO", formaPagamento: "DESCONTO", previsao: false, valorConfirmado: true,
          antecipadoForma: "AZUL_CAPITAL", antecipadoEm: dUTC(a.data), observacao: [t.observacao, obs].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || null } });
        await anexar(t.id); out.baixadas++;
      }
    } else {
      const t = await prisma.finTitulo.create({ data: {
        tipo: "RECEBER", titulo: `CHEQUE ${c.cheque} · ${c.emitenteNome || c.emitente}`.slice(0, 120), parceiro: String(c.emitenteNome || c.emitente).toUpperCase(), documento: so(c.emitente) || null,
        numeroDoc: c.cheque, valor: c.valor, vencimento: dUTC(c.vencimento), competencia: c.vencimento.slice(0, 7), status: "PAGO", dataPagamento: dUTC(a.data), valorPago: c.valor,
        cobranca: "DESCONTADO", formaPagamento: "DESCONTO", previsao: false, valorConfirmado: true, antecipadoForma: "AZUL_CAPITAL", antecipadoEm: dUTC(a.data),
        rateio: idDe("venda") ? [{ contaId: idDe("venda"), pct: 100 }] : [], forma: "IMPORTACAO", chaveImport: k, criadoPorNome: quem || null, observacao: obs,
        critica: `Cheque ${c.cheque} de ${c.emitenteNome || c.emitente} descontado no borderô ${a.operacao} sem conta a receber com esse valor — criado pelo borderô. Confira o cliente e a NF.`,
      } });
      await anexar(t.id); out.criadas++;
    }
    for (const [kk, rot, v] of [["juros", "DESÁGIO", c.desagio], ["taxas", "CONSULTA E TARIFA", r2(c.consulta + c.tarifa)]]) {
      if (!(v > 0)) continue;
      const ck = chave(a, `${kk.toUpperCase()}|${c.cheque}`);
      if (await prisma.finTitulo.findFirst({ where: { chaveImport: ck }, select: { id: true } })) continue;
      const t = await prisma.finTitulo.create({ data: {
        tipo: "PAGAR", titulo: `${rot} · BORDERÔ ${a.operacao} · CHEQUE ${c.cheque}`, parceiro: a.credorNome || a.credor, documento: a.credorCnpj || null, numeroDoc: String(a.operacao),
        valor: v, vencimento: dUTC(a.data), competencia: a.data.slice(0, 7), status: "PAGO", dataPagamento: dUTC(a.data), valorPago: v, previsao: false, valorConfirmado: true,
        rateio: idDe(kk) ? [{ contaId: idDe(kk), pct: 100 }] : [], forma: "IMPORTACAO", formaPagamento: "DEBITO_AUTOMATICO", chaveImport: ck, criadoPorNome: quem || null,
        observacao: `ENCARGO DESCONTADO DO CRÉDITO · ${obs}` } });
      await anexar(t.id); out.encargos++; out.valorEncargos = r2(out.valorEncargos + v);
    }
  }
  // crédito do empréstimo (cheques próprios): conta a receber do líquido, casa com o crédito do extrato
  if (a.creditoEmprestimo > 0) {
    const k = chave(a, "CREDITO");
    if (!(await prisma.finTitulo.findFirst({ where: { chaveImport: k }, select: { id: true } }))) {
      const terceiros = a.itens.some((c) => !c.proprio);
      const valor = terceiros ? a.creditoEmprestimo : a.liquido;
      const t = await prisma.finTitulo.create({ data: {
        tipo: "RECEBER", titulo: `CRÉDITO BORDERÔ ${a.operacao} · ${a.credor}`, parceiro: a.credorNome || a.credor, documento: a.credorCnpj || null, numeroDoc: String(a.operacao),
        valor, vencimento: dUTC(a.data), competencia: a.data.slice(0, 7), previsao: false, valorConfirmado: true, formaPagamento: "TED",
        rateio: idDe("credito") ? [{ contaId: idDe("credito"), pct: 100 }] : [], forma: "IMPORTACAO", chaveImport: k, criadoPorNome: quem || null,
        observacao: `${obsOp} · LÍQUIDO CREDITADO (EMPRÉSTIMO COM CHEQUE PRÓPRIO) · OPERAÇÃO R$ ${a.total.toFixed(2)}` } });
      await anexar(t.id); out.credito = true; out.valorCredito = valor;
    } else out.jaFeitos++;
  }
  return out;
}

// rateio do cheque próprio pelo valor de cada parte (6 casas; o principal fecha os 100%)
function rateioCheque(c, idDe) {
  const pct = (v) => r4((v / c.valor) * 100);
  const j = pct(c.desagio), tx = pct(c.consulta + c.tarifa);
  return [
    { contaId: idDe("principal"), pct: r4(100 - j - tx) },
    ...(j > 0 ? [{ contaId: idDe("juros"), pct: j }] : []),
    ...(tx > 0 ? [{ contaId: idDe("taxas"), pct: tx }] : []),
  ].filter((x) => x.contaId);
}
