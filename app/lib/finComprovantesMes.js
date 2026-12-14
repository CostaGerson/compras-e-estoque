// v1485 — Comprovantes de boletos pagos do Bradesco (relatório do Net Empresa, um comprovante por página):
//   card obrigatório da importação mensal. Ao subir:
//   1. cada comprovante vai para a sua conta a pagar — em aberto com confiança ALTA: baixa (com a página anexada);
//      já baixada sem comprovante: só anexa a página; já tem o comprovante: nada a fazer;
//   2. pagamento sem conta a pagar → crítica nas Contas a pagar (criar a conta retroativa já preenchida: valor, datas,
//      beneficiário pelo cadastro de fornecedores e conta-caixa pelo histórico do fornecedor);
//   3. lançamentos do extrato "PAGTO ELETRON COBRANCA" a identificar, de mesmo valor e data, recebem a conta-caixa da conta.
//   O estado de cada comprovante fica em FinArquivo.itens (sem reler o PDF).
import { prisma } from "@/lib/prisma";
import { lerComprovantes, analisarComprovantes, baixarComprovantes, chaveHash, casar, paginaPdf } from "@/lib/finComprovantes";
import { r2 } from "@/lib/finTitulos";

export const CODIGO = "BRADESCO_COMPROVANTES";
const DIA = 86400000;
const so = (s) => String(s || "").replace(/\D/g, "");
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
const brl = (v) => "R$ " + (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const contaDoRateio = (rateio) => {
  const l = (Array.isArray(rateio) ? rateio : []).filter((x) => x && x.contaId);
  return l.length ? Number([...l].sort((a, b) => (Number(b.pct) || 0) - (Number(a.pct) || 0))[0].contaId) : null;
};
export const PENDENTES = ["SEM_CONTA", "SUGERIDO"];

// ---------- leitura (1ª vez) ----------
export async function processarComprovantesArquivo(arquivoId, { quem = "COMPROVANTE BRADESCO" } = {}) {
  const a = await prisma.finArquivo.findUnique({ where: { id: arquivoId }, select: { id: true, nome: true, conteudo: true, senhaPdf: true, competencia: true, itens: true } });
  if (!a) return { ok: false, erro: "arquivo não encontrado" };
  const comps = await lerComprovantes(a.nome, Buffer.from(a.conteudo, "base64"), a.senhaPdf);
  const antes = Object.fromEntries((a.itens?.comprovantes || []).map((c) => [c.pagina, c]));
  // releitura: o que já foi resolvido (baixado, anexado, dispensado) continua como estava
  const FICA = ["DISPENSADO", "BAIXADO", "ANEXADO"];
  const lista = comps.map((c) => { const x = antes[c.pagina]; return x && FICA.includes(x.status) && x.hash === chaveHash(c.chave) ? { ...c, ...x } : { ...c, hash: chaveHash(c.chave), status: "NOVO" }; });
  await prisma.finArquivo.update({ where: { id: a.id }, data: { itens: { comprovantes: lista } } });
  const r = await aplicarComprovantes(a.id, { quem });
  // vai também para a guia Contabilidade (pacote do mês)
  try { const { gravarDoc } = await import("@/lib/finContab"); await gravarDoc({ competencia: a.competencia, categoria: "COMPROVANTES", formato: "PDF", buf: Buffer.from(a.conteudo, "base64"), nomeOriginal: a.nome, arquivoId: a.id }); } catch (e) { console.error("[v1485] contabilidade:", e.message); }
  return r;
}

// ---------- casa / baixa / identifica (roda de novo quando entram contas ou o extrato) ----------
export async function aplicarComprovantes(arquivoId, { quem = "COMPROVANTE BRADESCO" } = {}) {
  const a = await prisma.finArquivo.findUnique({ where: { id: arquivoId }, select: { id: true, nome: true, competencia: true, itens: true } });
  const lista = a?.itens?.comprovantes || [];
  if (!lista.length) return { ok: true, n: 0 };
  let conteudo = null;
  const pdf = async () => (conteudo ??= (await prisma.finArquivo.findUnique({ where: { id: a.id }, select: { conteudo: true } })).conteudo);
  const abertos = lista.filter((c) => !["BAIXADO", "ANEXADO", "JA", "DISPENSADO", "PROPRIA"].includes(c.status));

  // 1) já usado numa baixa (mesmo comprovante)
  const ja = abertos.length ? await prisma.finTituloAnexo.findMany({ where: { hash: { in: abertos.map((c) => c.hash) }, titulo: { status: { not: "CANCELADO" } } }, select: { hash: true, tituloId: true } }) : [];
  const jaPor = Object.fromEntries(ja.map((x) => [x.hash, x.tituloId]));
  for (const c of abertos) {
    if (c.propria) { c.status = "PROPRIA"; continue; }
    if (jaPor[c.hash]) { c.status = "JA"; c.tituloId = jaPor[c.hash]; }
  }

  // 1b) v1599 — o mesmo pagamento já baixado com comprovante de outra chave (chave antiga, outro arquivo, celular):
  //   conta PAGA com mesma data, mesmo valor pago e mesmo CNPJ/fornecedor e comprovante anexado. Conta por conta
  //   (dois boletos iguais no mesmo dia continuam baixando duas contas).
  await jaPagos(lista, abertos.filter((c) => !["PROPRIA", "JA"].includes(c.status)));

  // 2) contas em aberto: ALTA baixa sozinha; MÉDIA/BAIXA fica como sugestão para confirmar
  const p1 = abertos.filter((c) => !["PROPRIA", "JA"].includes(c.status));
  if (p1.length) {
    const an = await analisarComprovantes(p1);
    for (const [i, c] of p1.entries()) {
      const x = an[i];
      // v1486 — boleto do cartório: casa com a conta protestada de mesmo valor total (o CNPJ é do cartório, não do fornecedor)
      if (x?.alvo && x.alvo.confianca !== "ALTA" && /TABELIONATO|CARTORIO|PROTESTO|TABELIAO/i.test(`${c.favorecido} ${c.final} ${c.descricao || ""}`)) {
        const tp = await prisma.finTitulo.findUnique({ where: { id: x.alvo.id }, select: { protesto: true, valor: true } });
        if (tp?.protesto && Math.abs(Number(tp.protesto.total || tp.valor) - Number(c.valor)) <= 0.01) x.alvo.confianca = "ALTA";
      }
      if (x?.alvo && x.alvo.confianca === "ALTA") {
        const r = await baixarComprovantes([{ ...c, k: x.k, tituloId: x.alvo.id, arquivo: a.nome }], [{ nome: a.nome, conteudo: await pdf(), mime: "application/pdf" }], { quem });
        if (r.baixadas) { c.status = "BAIXADO"; c.tituloId = r.ids?.[r.ids.length - 1] || x.alvo.id; c.em = new Date().toISOString(); continue; }
      }
      c.sugestao = x?.alvo ? { id: x.alvo.id, titulo: x.alvo.titulo, parceiro: x.alvo.parceiro, valor: x.alvo.valor, vencimento: x.alvo.vencimento, confianca: x.alvo.confianca, motivo: x.alvo.motivo } : null;
      c.status = "PEND";
    }
  }

  // 3) já baixadas (sem este comprovante): anexa a página
  const p2 = lista.filter((c) => c.status === "PEND");
  if (p2.length) {
    const datas = p2.map((c) => new Date(`${c.data}T00:00:00Z`).getTime());
    const pagos = await prisma.finTitulo.findMany({
      where: { tipo: "PAGAR", status: "PAGO", dataPagamento: { gte: new Date(Math.min(...datas) - 6 * DIA), lte: new Date(Math.max(...datas) + 6 * DIA) } },
      select: { id: true, titulo: true, parceiro: true, documento: true, valor: true, valorPago: true, vencimento: true, dataPagamento: true, chaveImport: true, protesto: true, rateio: true,
        anexos: { select: { nome: true } } },
    });
    const cand = pagos.filter((t) => !String(t.chaveImport || "").startsWith("SEMANA|"))
      .map((t) => ({ ...t, valor: Number(t.valorPago ?? t.valor), vencimento: t.dataPagamento, _comComp: t.anexos.some((x) => /COMPROVANTE/i.test(x.nome)) }));
    const { escolhido } = casar(p2, cand);
    // v1489 — boleto do cartório (CNPJ do cartório, não do fornecedor): conta já paga com o mesmo valor pago e data, com protesto ou taxas de protesto
    const txp = await prisma.finConta.findFirst({ where: { codigo: "2134100" }, select: { id: true } });
    for (const [i, c] of p2.entries()) {
      if (escolhido[i]?.confianca === "ALTA" || !/TABELIONATO|CARTORIO|PROTESTO|TABELIAO/i.test(`${c.favorecido} ${c.final}`)) continue;
      const dc = new Date(`${c.data}T00:00:00Z`).getTime();
      const ok = pagos.filter((t) => Math.abs(Number(t.valorPago ?? t.valor) - Number(c.valor)) <= 0.01 && Math.abs(new Date(t.dataPagamento).getTime() - dc) <= 3 * DIA
        && (t.protesto || (Array.isArray(t.rateio) && t.rateio.some((x) => Number(x.contaId) === txp?.id))));
      if (ok.length === 1) { const t = cand.find((x) => x.id === ok[0].id); if (t) escolhido[i] = { t, confianca: "ALTA", dias: 0 }; }
    }
    for (const [i, c] of p2.entries()) {
      const e = escolhido[i];
      if (!e || e.confianca !== "ALTA" || Math.abs(e.dias) > 5) continue;
      if (!e.t._comComp) {
        try {
          const pag = await paginaPdf(await pdf(), c.pagina);
          const nome = `COMPROVANTE ${c.tipo} ${dBR(c.data).replace(/\//g, "-")} ${String(c.favorecido || "").slice(0, 40)}.pdf`.replace(/[\\/:*?"<>|]/g, "");
          await prisma.finTituloAnexo.create({ data: { tituloId: e.t.id, nome, mime: "application/pdf", tamanho: Math.floor(pag.length * 3 / 4), conteudo: pag, hash: c.hash, criadoPorNome: quem } });
          c.status = "ANEXADO";
        } catch (err) { console.error("[v1485] anexar:", err.message); continue; }
      } else c.status = "JA";
      c.tituloId = e.t.id; c.sugestao = null;
    }
  }

  // 4) sem conta → pré-preenchimento da conta retroativa
  for (const c of lista.filter((x) => x.status === "PEND")) {
    c.status = c.sugestao ? "SUGERIDO" : "SEM_CONTA";
    c.prefill = await prefill(c).catch(() => null);
  }

  // 5) extrato: PAGTO ELETRON COBRANCA a identificar com o mesmo valor e data
  const ident = await identificarExtrato(lista, a.competencia, quem);

  await prisma.finArquivo.update({ where: { id: a.id }, data: { itens: { comprovantes: lista }, prova: provaDe(lista, ident) } });
  return { ok: true, n: lista.length, ...contar(lista), identificados: ident };
}

const mesmoFornecedor = (c, t) => {
  const d = so(t.documento);
  if (d.length >= 11 && [c.documento, c.docFinal].some((x) => x && (x === d || (x.length === 14 && d.length === 14 && x.slice(0, 8) === d.slice(0, 8))))) return true;
  const pal = String(t.parceiro || "").toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length >= 4);
  const txt = `${c.favorecido} ${c.fantasia || ""} ${c.final}`.toUpperCase();
  return pal.length > 0 && pal.filter((w) => txt.includes(w)).length / pal.length >= 0.5;
};
async function jaPagos(lista, cands) {
  const comps = cands.filter((c) => c.data && Number(c.valor) > 0);
  if (!comps.length) return;
  const hashesLista = new Set(lista.map((c) => c.hash).filter(Boolean));
  const ligados = new Set(lista.filter((c) => c.tituloId && ["BAIXADO", "ANEXADO", "JA"].includes(c.status)).map((c) => Number(c.tituloId)));
  const pagos = await prisma.finTitulo.findMany({
    where: { tipo: "PAGAR", status: "PAGO", dataPagamento: { in: [...new Set(comps.map((c) => c.data))].map((d) => new Date(`${d}T00:00:00Z`)) } },
    select: { id: true, parceiro: true, documento: true, valor: true, valorPago: true, dataPagamento: true, anexos: { select: { nome: true, hash: true } } },
  });
  const livres = pagos.filter((t) => !ligados.has(t.id) && t.anexos.some((a) => /COMPROVANTE/i.test(a.nome) && !hashesLista.has(a.hash)));
  const usados = new Set();
  for (const c of comps) {
    const t = livres.find((x) => !usados.has(x.id) && iso(x.dataPagamento) === c.data
      && Math.abs(Number(x.valorPago ?? x.valor) - Number(c.valor)) < 0.005 && mesmoFornecedor(c, x));
    if (!t) continue;
    usados.add(t.id); c.status = "JA"; c.tituloId = t.id; c.sugestao = null;
  }
}

function contar(lista) {
  const n = (s) => lista.filter((c) => c.status === s).length;
  return { baixados: n("BAIXADO"), anexados: n("ANEXADO"), jaTinham: n("JA"), semConta: n("SEM_CONTA"), sugeridos: n("SUGERIDO"), proprios: n("PROPRIA"), dispensados: n("DISPENSADO") };
}
function provaDe(lista, ident) {
  const k = contar(lista), tot = r2(lista.reduce((s, c) => s + (Number(c.valor) || 0), 0));
  const pend = k.semConta + k.sugeridos;
  const msg = `${lista.length} comprovante(s) · ${brl(tot)}: ${k.baixados} baixado(s) agora, ${k.anexados} anexado(s) a conta já paga, ${k.jaTinham} já tinham comprovante`
    + `${k.proprios ? `, ${k.proprios} entre contas próprias` : ""}${k.dispensados ? `, ${k.dispensados} dispensado(s)` : ""}`
    + `${pend ? ` · ${pend} SEM CONTA A PAGAR — veja a crítica em Contas a pagar` : ""}${ident ? ` · ${ident} lançamento(s) do extrato identificado(s)` : ""}.`;
  // v1488 — a leitura deu certo: pagamento sem conta é crítica das Contas a pagar, não erro de leitura do card
  return { ok: true, checks: [{ rotulo: "comprovantes lidos", pdf: lista.length, lido: lista.length, ok: true }], msg, pendentes: pend };
}

// beneficiário pelo cadastro de fornecedores (CNPJ) e conta-caixa pelo histórico do fornecedor
async function prefill(c) {
  const docs = [...new Set([c.documento, c.docFinal].map(so).filter((d) => d.length >= 11))];
  let forn = null;
  for (const d of docs) {
    const fc = await prisma.fornecedorCnpj.findFirst({ where: { OR: [{ cnpj: d }, { cnpj: d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") }] }, include: { fornecedor: true } });
    if (fc?.fornecedor) { forn = { ...fc.fornecedor, cnpj: d, razaoCnpj: fc.razaoSocial }; break; }
  }
  // conta-caixa: última conta a pagar do mesmo CNPJ (beneficiário ou final) → mesmo nome → lançamento do extrato já identificado
  let contaId = null, contaFonte = null;
  // v1519 — primeiro: o próprio pagamento no extrato, se já foi identificado (é a conta-caixa daquele pagamento)
  {
    const l = await prisma.finLancamento.findFirst({ where: { data: new Date(`${c.data}T00:00:00Z`), valor: -Number(c.valor), contaId: { not: null }, substituido: false, desmembrado: false }, select: { contaId: true } });
    if (l) { contaId = l.contaId; contaFonte = "pagamento já identificado no extrato"; }
  }
  for (const d of (contaId ? [] : docs)) {
    const t = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", documento: d, status: { not: "CANCELADO" } }, orderBy: { vencimento: "desc" }, select: { rateio: true, titulo: true } });
    const k = t && contaDoRateio(t.rateio);
    if (k) { contaId = k; contaFonte = `última conta do CNPJ (${t.titulo})`; break; }
  }
  const nomeBusca = String(forn?.nome || c.final || c.favorecido || "").split(/\s+/).filter((p) => p.length >= 4 && !/^(LTDA|COMERCIO|INDUSTRIA|INDUSTRIAL)$/.test(p)).slice(0, 2).join(" ");
  if (!contaId && nomeBusca) {
    const t = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", status: { not: "CANCELADO" }, OR: [{ parceiro: { contains: nomeBusca, mode: "insensitive" } }, { titulo: { contains: nomeBusca, mode: "insensitive" } }] }, orderBy: { vencimento: "desc" }, select: { rateio: true, titulo: true } });
    const k = t && contaDoRateio(t.rateio);
    if (k) { contaId = k; contaFonte = `conta parecida (${t.titulo})`; }
  }

  const nome = String(forn?.nome || forn?.nomeFantasia || forn?.razaoSocial || (c.final && c.final !== c.favorecido ? c.final : c.favorecido) || "").toUpperCase().trim();
  const principal = Number(c.principal) || Number(c.valor);
  return {
    titulo: nome, parceiro: nome, documento: so(forn?.cnpj || (c.docFinal && c.final ? c.docFinal : c.documento)), valor: r2(principal),
    vencimento: c.vencBoleto || c.data, dataPagamento: c.data, formaPagamento: "BOLETO", chavePix: forn?.chavePix || "",
    rateio: [{ contaId, pct: 100 }], contaFonte, fornecedorId: forn?.id || null,
    observacao: `CRIADA PELO COMPROVANTE BRADESCO DE ${dBR(c.data)} (BOLETO ${c.favorecido}${c.final && c.final !== c.favorecido ? ` / ${c.final}` : ""})`
      + `${c.encargos ? ` · PAGO ${brl(c.valor)} COM ENCARGOS ${brl(c.encargos)}` : ""}${c.desconto ? ` · DESCONTO ${brl(c.desconto)}` : ""}`,
  };
}

// lançamentos "PAGTO ELETRON COBRANCA" do Bradesco a identificar, mesmo valor e data → conta-caixa da conta a pagar
async function identificarExtrato(lista, competencia, quem) {
  const comConta = lista.filter((c) => c.tituloId && !c.lancamentoId && ["BAIXADO", "ANEXADO", "JA"].includes(c.status));
  if (!comConta.length) return 0;
  const tits = await prisma.finTitulo.findMany({ where: { id: { in: comConta.map((c) => c.tituloId) } }, select: { id: true, rateio: true, protesto: true } });
  // v1486 — conta protestada (principal + taxas): quem identifica é lib/finProtestos (desmembra no rateio)
  const contaDe = Object.fromEntries(tits.map((t) => [t.id, t.protesto ? null : contaDoRateio(t.rateio)]));
  const datas = [...new Set(comConta.map((c) => c.data))];
  const ls = await prisma.finLancamento.findMany({
    where: { banco: "BRADESCO PJ", contaId: null, substituido: false, desmembrado: false, data: { in: datas.map((d) => new Date(`${d}T00:00:00Z`)) }, valor: { lt: 0 } },
    select: { id: true, data: true, valor: true, historico: true, identificacao: true }, orderBy: { ordem: "asc" },
  });
  const usados = new Set();
  let n = 0;
  // mesma data + valor: se houver mais de um comprovante com contas-caixa diferentes e mais de um lançamento, não chuta
  const grupos = {};
  for (const c of comConta) (grupos[`${c.data}|${r2(c.valor)}`] ||= []).push(c);
  for (const [k, cs] of Object.entries(grupos)) {
    const [d, v] = k.split("|");
    const cands = ls.filter((l) => !usados.has(l.id) && iso(l.data) === d && Math.abs(-Number(l.valor) - Number(v)) < 0.005 && /COBRANCA|BOLETO|TITULO/i.test(l.historico));
    if (!cands.length) continue;
    const contas = new Set(cs.map((c) => contaDe[c.tituloId]).filter(Boolean));
    if (cands.length > 1 && contas.size > 1 && cands.length !== cs.length) continue;
    for (const [i, c] of cs.entries()) {
      const l = cands[i], contaId = contaDe[c.tituloId];
      if (!l || !contaId) continue;
      await prisma.finLancamento.update({ where: { id: l.id }, data: { contaId, regraId: null, identificadoPor: `${quem}`.slice(0, 80), ...(l.identificacao ? {} : { identificacao: String(c.final || c.favorecido || "").toUpperCase().slice(0, 120) }) } });
      usados.add(l.id); c.lancamentoId = l.id; n++;
    }
  }
  return n;
}

// todos os arquivos de comprovantes de um mês (ou dos 3 últimos) — reaplica (novas contas, extrato que chegou depois)
export async function reaplicarCompetencia(competencia, opts) {
  const arqs = await prisma.finArquivo.findMany({ where: { competencia, processado: true, tipo: { codigo: CODIGO } }, select: { id: true } });
  let r = { identificados: 0 };
  for (const x of arqs) { try { const y = await aplicarComprovantes(x.id, opts); r.identificados += y.identificados || 0; } catch (e) { console.error("[v1485] reaplicar:", e.message); } }
  return r;
}

// crítica das Contas a pagar: comprovantes sem conta (todos os meses enviados)
export async function pendentes() {
  const arqs = await prisma.finArquivo.findMany({ where: { processado: true, tipo: { codigo: CODIGO } }, select: { id: true, nome: true, competencia: true, itens: true }, orderBy: { competencia: "desc" }, take: 24 });
  const out = [];
  for (const a of arqs) for (const c of a.itens?.comprovantes || []) {
    if (!PENDENTES.includes(c.status)) continue;
    out.push({ arquivoId: a.id, competencia: a.competencia, pagina: c.pagina, data: c.data, valor: c.valor, principal: c.principal, juros: c.juros, multa: c.multa, desconto: c.desconto,
      favorecido: c.favorecido, final: c.final, documento: c.documento, docFinal: c.docFinal, vencBoleto: c.vencBoleto, status: c.status, sugestao: c.sugestao || null, prefill: c.prefill || null });
  }
  return out.sort((x, y) => String(x.data).localeCompare(String(y.data)) || x.valor - y.valor);
}

// baixar UMA conta com o comprovante (sugestão aceita ou conta recém-criada)
export async function baixarUm(arquivoId, pagina, tituloId, { quem } = {}) {
  const a = await prisma.finArquivo.findUnique({ where: { id: Number(arquivoId) }, select: { id: true, nome: true, conteudo: true, competencia: true, itens: true } });
  const lista = a?.itens?.comprovantes || [];
  const c = lista.find((x) => x.pagina === Number(pagina));
  if (!c) throw new Error("Comprovante não encontrado.");
  // v1489 — conta já baixada (ex.: protesto pago e baixado à mão): só anexa o comprovante
  const tj = await prisma.finTitulo.findUnique({ where: { id: Number(tituloId) }, select: { id: true, titulo: true, status: true } });
  if (tj?.status === "PAGO") {
    const pag = await paginaPdf(a.conteudo, c.pagina);
    const nome = `COMPROVANTE ${c.tipo} ${dBR(c.data).replace(/\//g, "-")} ${String(c.favorecido || "").slice(0, 40)}.pdf`.replace(/[\\/:*?"<>|]/g, "");
    await prisma.finTituloAnexo.create({ data: { tituloId: tj.id, nome, mime: "application/pdf", tamanho: Math.floor(pag.length * 3 / 4), conteudo: pag, hash: c.hash, criadoPorNome: quem || null } });
    c.status = "ANEXADO"; c.tituloId = tj.id; c.sugestao = null;
    await prisma.finArquivo.update({ where: { id: a.id }, data: { itens: { comprovantes: lista }, prova: provaDe(lista, 0) } });
    return { ok: true, linha: `${tj.titulo}: já estava baixada — comprovante anexado`, identificados: 0 };
  }
  const r = await baixarComprovantes([{ ...c, tituloId: Number(tituloId), arquivo: a.nome }], [{ nome: a.nome, conteudo: a.conteudo, mime: "application/pdf" }], { quem });
  if (!r.baixadas) throw new Error(r.erros[0] || r.linhas[0] || "Não baixou.");
  c.status = "BAIXADO"; c.tituloId = r.ids?.[r.ids.length - 1] || Number(tituloId); c.sugestao = null; c.em = new Date().toISOString();
  const ident = await identificarExtrato(lista, a.competencia, quem || "COMPROVANTE BRADESCO");
  await prisma.finArquivo.update({ where: { id: a.id }, data: { itens: { comprovantes: lista }, prova: provaDe(lista, ident) } });
  return { ok: true, linha: r.linhas[0], identificados: ident };
}

export async function dispensar(arquivoId, pagina, motivo, { quem } = {}) {
  const a = await prisma.finArquivo.findUnique({ where: { id: Number(arquivoId) }, select: { id: true, itens: true } });
  const lista = a?.itens?.comprovantes || [];
  const c = lista.find((x) => x.pagina === Number(pagina));
  if (!c) throw new Error("Comprovante não encontrado.");
  c.status = "DISPENSADO"; c.motivo = String(motivo || "").toUpperCase().slice(0, 200) || null; c.dispensadoPor = quem || null;
  await prisma.finArquivo.update({ where: { id: a.id }, data: { itens: { comprovantes: lista }, prova: provaDe(lista, 0) } });
  return { ok: true };
}

// página do comprovante (para conferir antes de criar a conta)
export async function paginaDoComprovante(arquivoId, pagina) {
  const a = await prisma.finArquivo.findUnique({ where: { id: Number(arquivoId) }, select: { conteudo: true, tipo: { select: { codigo: true } } } });
  if (!a || a.tipo.codigo !== CODIGO) return null;
  return Buffer.from(await paginaPdf(a.conteudo, Number(pagina)), "base64");
}
