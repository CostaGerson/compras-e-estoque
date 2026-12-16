// v135 — Contas a receber atrasadas: EM COBRANÇA (padrão) → EM EXECUÇÃO (cobrança judicial) ou PERDA RECONHECIDA.
// - Execução: a conta sai do contas a receber e entra numa execução judicial (várias contas por execução),
//   com anexos do processo e evolução mensal em texto. O que for recuperado entra na DRE como
//   1119000 RECEBIMENTO DE EXECUÇÃO JUDICIAL (receita).
// - Perda: exige justificativa; a conta sai do contas a receber e gera um lançamento na DRE do mês
//   (2143000 PERDA RECONHECIDA DE CLIENTES, abate a receita).
import { prisma } from "@/lib/prisma";
import { garantirContas } from "@/lib/fin";
import { createHash } from "crypto";
import { tituloOut } from "@/lib/finTitulos";
import { SEM_NORT } from "@/lib/finNort";   // v808 — contas da NORT ficam só na guia NORT

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const up = (s) => String(s || "").toUpperCase().trim();
const hojeISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const dUTC = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);
const mes = (s) => String(s).slice(0, 7);
const dBR = (d) => (d ? new Date(d).toISOString().slice(0, 10).split("-").reverse().join("/") : "");
export const CONTA_EXECUCAO = "1119000";
export const CONTA_PERDA = "2143000";

async function contaId(codigo) {
  await garantirContas();
  const c = await prisma.finConta.findUnique({ where: { codigo }, select: { id: true } });
  if (!c) throw new Error(`Conta-caixa ${codigo} não encontrada.`);
  return c.id;
}
const diasAtraso = (venc) => Math.max(0, Math.floor((dUTC(hojeISO()) - new Date(venc)) / 86400000));
const tOut = (t) => ({
  ...tituloOut(t), diasAtraso: diasAtraso(t.vencimento),
  perdaData: t.perdaData ? t.perdaData.toISOString().slice(0, 10) : null,
});
const anota = (obs, txt) => [obs, txt].filter(Boolean).join(" · ").slice(0, 1000);

// ---------------- leitura ----------------
export async function visaoAtraso() {
  const hoje = dUTC(hojeISO());
  { const { preencherEmissao } = await import("@/lib/finEmissao"); await preencherEmissao().catch(() => null); }   // v205: emissão da NF no card de cobrança
  const [abertas, antVenc, perdas, execs] = await Promise.all([
    prisma.finTitulo.findMany({ where: { ...SEM_NORT, tipo: "RECEBER", status: "ABERTO", vencimento: { lt: hoje } }, orderBy: { vencimento: "asc" } }),
    // v1135 — título antecipado (descontado) vencido que o cliente não pagou: no sistema está "pago" pelo banco,
    // mas o cliente deve — entra em atrasados para a cobrança (o banco vai cobrar a recompra da Meridian)
    prisma.finTitulo.findMany({ where: { ...SEM_NORT, tipo: "RECEBER", status: "PAGO", liquidadoEm: null, vencimento: { lt: hoje }, OR: [{ antecipadoForma: { not: null } }, { cobranca: "DESCONTADO" }] }, orderBy: { vencimento: "asc" } }),
    prisma.finTitulo.findMany({ where: { ...SEM_NORT, tipo: "RECEBER", status: "PERDA" }, orderBy: [{ perdaData: "desc" }, { id: "desc" }] }),
    listarExecucoes(),
  ]);
  const recs = antVenc.some((t) => t.recompraId) ? await prisma.finTitulo.findMany({ where: { id: { in: antVenc.map((t) => t.recompraId).filter(Boolean) } }, select: { id: true, status: true, valor: true, vencimento: true } }) : [];
  const recDe = new Map(recs.map((c) => [c.id, c]));
  const atrasadas = [...abertas.map((t) => ({ t })), ...antVenc.map((t) => { const c = recDe.get(t.recompraId); return { t, antecipado: { forma: t.antecipadoForma || "BRADESCO",
    recompra: c && c.status !== "CANCELADO" ? { id: c.id, status: c.status, valor: r2(c.valor), vencimento: c.vencimento.toISOString().slice(0, 10) } : null } }; })]
    .sort((a, b) => a.t.vencimento - b.t.vencimento);
  // v205 — contato do cliente (cadastro) para a cobrança: e-mail, preposto, telefones
  const docs = [...new Set(atrasadas.map(({ t }) => String(t.documento || "").replace(/\D/g, "")).filter(Boolean))];
  const cli = atrasadas.length ? await prisma.cliente.findMany({ select: { cnpj: true, razaoSocial: true, nomeFantasia: true, emailNf: true, preposto: true, telefones: true } }).catch(() => []) : [];
  const porDoc = {};
  const nzN = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const porNome = {};   // v1675 — cliente sem CNPJ (ex.: LOABI): casa pelo nome
  for (const c of cli) { const k = String(c.cnpj || "").replace(/\D/g, ""); if (k) porDoc[k] = c; for (const n of [c.razaoSocial, c.nomeFantasia]) if (nzN(n) && !porNome[nzN(n)]) porNome[nzN(n)] = c; }
  const comCli = (t) => { const c = porDoc[String(t.documento || "").replace(/\D/g, "")] || porNome[nzN(t.parceiro)]; return { ...tOut(t), contato: c ? { razao: c.razaoSocial, fantasia: c.nomeFantasia, email: c.emailNf, preposto: c.preposto, telefones: c.telefones } : null }; };
  return { atrasadas: atrasadas.map(({ t, antecipado }) => ({ ...comCli(t), ...(antecipado ? { antecipado } : {}) })), perdas: perdas.map(tOut), execucoes: execs, mesAtual: mes(hojeISO()) };
}

export async function listarExecucoes() {
  const l = await prisma.finExecucao.findMany({
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    include: {
      titulos: { orderBy: { vencimento: "asc" } },
      evolucoes: { orderBy: { competencia: "desc" }, take: 1 },
      _count: { select: { anexos: true, evolucoes: true } },
    },
  });
  const mAt = mes(hojeISO());
  return l.map((e) => {
    const emAberto = e.titulos.filter((t) => t.status === "EXECUCAO");
    const recebidos = e.titulos.filter((t) => t.status === "PAGO");
    return {
      id: e.id, titulo: e.titulo, processo: e.processo, cliente: e.cliente, vara: e.vara, advogado: e.advogado, status: e.status,
      dataAbertura: e.dataAbertura ? e.dataAbertura.toISOString().slice(0, 10) : null, observacao: e.observacao,
      valorEmExecucao: r2(emAberto.reduce((s, t) => s + Number(t.valor), 0)),
      valorRecuperado: r2(recebidos.reduce((s, t) => s + Number(t.valorPago ?? t.valor), 0)),
      qtdTitulos: e.titulos.length, qtdAnexos: e._count.anexos, qtdEvolucoes: e._count.evolucoes,
      ultimaEvolucao: e.evolucoes[0] ? { competencia: e.evolucoes[0].competencia, texto: e.evolucoes[0].texto } : null,
      evolucaoPendente: e.status === "ATIVA" && e.evolucoes[0]?.competencia !== mAt,
      titulos: e.titulos.map(tOut),
    };
  });
}

export async function detalheExecucao(id) {
  const e = await prisma.finExecucao.findUnique({
    where: { id: Number(id) },
    include: {
      titulos: { orderBy: { vencimento: "asc" } },
      evolucoes: { orderBy: { competencia: "desc" } },
      anexos: { orderBy: { createdAt: "desc" }, select: { id: true, nome: true, mime: true, tamanho: true, criadoPorNome: true, createdAt: true } },
    },
  });
  if (!e) return null;
  const resumo = (await listarExecucoes()).find((x) => x.id === e.id);
  return {
    ...resumo,
    evolucoes: e.evolucoes.map((v) => ({ id: v.id, competencia: v.competencia, texto: v.texto, criadoPorNome: v.criadoPorNome, updatedAt: v.updatedAt })),
    anexos: e.anexos,
  };
}

// ---------------- mover ----------------
async function abertasVencidas(ids) {
  const l = await prisma.finTitulo.findMany({ where: { id: { in: ids.map(Number) } } });
  for (const t of l) {
    if (t.tipo !== "RECEBER") throw new Error(`${t.titulo}: não é conta a receber.`);
    if (t.status !== "ABERTO") throw new Error(`${t.titulo}: só contas em aberto (em cobrança) podem ser movidas.`);
  }
  if (!l.length) throw new Error("Escolha ao menos uma conta.");
  return l;
}

// destino: { execucaoId } ou { nova: { titulo, processo, cliente, vara, advogado, dataAbertura, observacao } }
export async function moverParaExecucao(ids, destino, quem) {
  const l = await abertasVencidas(ids);
  let exId = Number(destino?.execucaoId) || null;
  if (!exId) {
    const n = destino?.nova || {};
    const titulo = up(n.titulo) || up(`EXECUÇÃO ${l[0].parceiro}`);
    const e = await prisma.finExecucao.create({
      data: {
        titulo, processo: up(n.processo) || null, cliente: up(n.cliente) || up(l[0].parceiro), vara: up(n.vara) || null,
        advogado: up(n.advogado) || null, dataAbertura: n.dataAbertura ? dUTC(n.dataAbertura) : dUTC(hojeISO()),
        observacao: n.observacao ? String(n.observacao) : null, criadoPorNome: quem || null,
      },
    });
    exId = e.id;
  } else if (!(await prisma.finExecucao.findUnique({ where: { id: exId }, select: { id: true } }))) throw new Error("Execução não encontrada.");
  for (const t of l) {
    await prisma.finTitulo.update({
      where: { id: t.id },
      data: { status: "EXECUCAO", execucaoId: exId, atualizadoPorNome: quem || null, observacao: anota(t.observacao, `EM EXECUÇÃO JUDICIAL DESDE ${dBR(dUTC(hojeISO()))}`) },
    });
  }
  await prisma.finExecucao.update({ where: { id: exId }, data: { updatedAt: new Date() } });
  return { execucaoId: exId, movidas: l.length };
}

export async function reconhecerPerda(ids, { justificativa, data }, quem) {
  const just = String(justificativa || "").trim();
  if (just.length < 10) throw new Error("Escreva a justificativa da perda (mínimo de 10 caracteres).");
  const l = await abertasVencidas(ids);
  const cId = await contaId(CONTA_PERDA);
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(String(data || "")) ? data : hojeISO();
  for (const t of l) {
    const lanc = await prisma.finLancamento.create({
      data: {
        competencia: mes(dt), banco: "PERDAS RECONHECIDAS", data: dUTC(dt),
        historico: up(`PERDA RECONHECIDA · ${t.titulo} · ${t.parceiro}`).slice(0, 300), documento: t.numeroDoc || null,
        identificacao: up(just).slice(0, 300), valor: -r2(t.valor), contaId: cId, origem: "PERDA", identificadoPor: quem || null,
      },
    });
    await prisma.finTitulo.update({
      where: { id: t.id },
      data: { status: "PERDA", perdaJustificativa: just, perdaData: dUTC(dt), perdaPorNome: quem || null, perdaLancamentoId: lanc.id, atualizadoPorNome: quem || null },
    });
  }
  return { perdas: l.length, valor: r2(l.reduce((s, t) => s + Number(t.valor), 0)), competencia: mes(dt) };
}

// volta para EM COBRANÇA (desfaz execução ou perda)
export async function voltarParaCobranca(id, quem) {
  const t = await prisma.finTitulo.findUnique({ where: { id: Number(id) } });
  if (!t || !["EXECUCAO", "PERDA"].includes(t.status)) throw new Error("Só contas em execução ou em perda podem voltar para cobrança.");
  if (t.status === "PERDA" && t.perdaLancamentoId) await prisma.finLancamento.delete({ where: { id: t.perdaLancamentoId } }).catch(() => null);
  await prisma.finTitulo.update({
    where: { id: t.id },
    data: {
      status: "ABERTO", execucaoId: null, perdaJustificativa: null, perdaData: null, perdaPorNome: null, perdaLancamentoId: null,
      atualizadoPorNome: quem || null, observacao: anota(t.observacao, `VOLTOU PARA COBRANÇA EM ${dBR(dUTC(hojeISO()))}`),
    },
  });
  return { ok: true };
}

// conta em execução recebida (acordo / bloqueio judicial): baixa com a conta-caixa da execução
export async function receberNaExecucao(id, { data, valor }, quem) {
  const t = await prisma.finTitulo.findUnique({ where: { id: Number(id) } });
  if (!t || t.status !== "EXECUCAO") throw new Error("A conta não está em execução.");
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(String(data || "")) ? data : hojeISO();
  const v = r2(valor) > 0 ? r2(valor) : r2(t.valor);
  const cId = await contaId(CONTA_EXECUCAO);
  await prisma.finTitulo.update({
    where: { id: t.id },
    data: {
      status: "PAGO", dataPagamento: dUTC(dt), valorPago: v, rateio: [{ contaId: cId, pct: 100 }], atualizadoPorNome: quem || null,
      observacao: anota(t.observacao, `RECEBIDO NA EXECUÇÃO EM ${dBR(dUTC(dt))}`),
    },
  });
  if (t.execucaoId) await prisma.finExecucao.update({ where: { id: t.execucaoId }, data: { updatedAt: new Date() } });
  return { ok: true };
}

// v196 — encerra a execução: baixa como recebidas todas as contas ainda em execução (na data informada, conta-caixa da execução)
export async function encerrarExecucao(id, { data, obs }, quem) {
  const e = await prisma.finExecucao.findUnique({ where: { id: Number(id) }, include: { titulos: { where: { status: "EXECUCAO" } } } });
  if (!e) throw new Error("Execução não encontrada.");
  if (e.status === "ENCERRADA") throw new Error("Esta execução já está encerrada.");
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(String(data || "")) ? data : hojeISO();
  let n = 0, total = 0;
  for (const t of e.titulos) { await receberNaExecucao(t.id, { data: dt }, quem); n++; total = r2(total + Number(t.valor)); }
  const nota = `ENCERRADA EM ${dBR(dUTC(dt))} POR ${quem || "—"}${obs ? `: ${String(obs).trim()}` : ""}${n ? ` · ${n} CONTA(S) BAIXADA(S), R$ ${total.toFixed(2).replace(".", ",")}` : ""}`;
  await prisma.finExecucao.update({ where: { id: e.id }, data: { status: "ENCERRADA", observacao: [e.observacao, nota].filter(Boolean).join("\n").slice(0, 4000) } });
  return { ok: true, baixadas: n, total };
}

// ---------------- execução: dados, evolução e anexos ----------------
export async function salvarExecucao(id, d) {
  const data = {};
  for (const k of ["titulo", "processo", "cliente", "vara", "advogado"]) if (d[k] !== undefined) data[k] = up(d[k]) || (k === "titulo" ? undefined : null);
  if (d.observacao !== undefined) data.observacao = d.observacao ? String(d.observacao) : null;
  if (d.dataAbertura !== undefined) data.dataAbertura = d.dataAbertura ? dUTC(d.dataAbertura) : null;
  if (d.status !== undefined) data.status = d.status === "ENCERRADA" ? "ENCERRADA" : "ATIVA";
  if (data.titulo === undefined) delete data.titulo;
  await prisma.finExecucao.update({ where: { id: Number(id) }, data });
  return detalheExecucao(id);
}

export async function salvarEvolucao(execucaoId, competencia, texto, quem) {
  if (!/^\d{4}-\d{2}$/.test(String(competencia || ""))) throw new Error("Mês inválido.");
  const tx = String(texto || "").trim();
  if (!tx) throw new Error("Escreva a evolução do mês.");
  await prisma.finExecucaoEvolucao.upsert({
    where: { execucaoId_competencia: { execucaoId: Number(execucaoId), competencia } },
    create: { execucaoId: Number(execucaoId), competencia, texto: tx, criadoPorNome: quem || null },
    update: { texto: tx, criadoPorNome: quem || null },
  });
  await prisma.finExecucao.update({ where: { id: Number(execucaoId) }, data: { updatedAt: new Date() } });
  return detalheExecucao(execucaoId);
}

export async function anexarExecucao(execucaoId, arquivos, quem) {
  let n = 0;
  for (const a of arquivos || []) {
    if (!a?.conteudo) continue;
    const hash = createHash("sha256").update(Buffer.from(a.conteudo, "base64")).digest("hex");
    const ja = await prisma.finExecucaoAnexo.findFirst({ where: { execucaoId: Number(execucaoId), hash }, select: { id: true } });
    if (ja) continue;
    await prisma.finExecucaoAnexo.create({
      data: { execucaoId: Number(execucaoId), nome: String(a.nome || "arquivo"), mime: a.mime || null, tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, hash, criadoPorNome: quem || null },
    });
    n++;
  }
  return n;
}

// ---------------- painel de previsão ----------------
export async function numerosPainel(competencia) {
  const [exec, perdas] = await Promise.all([
    prisma.finTitulo.aggregate({ where: { ...SEM_NORT, tipo: "RECEBER", status: "EXECUCAO" }, _sum: { valor: true }, _count: true }),
    prisma.finTitulo.findMany({ where: { ...SEM_NORT, tipo: "RECEBER", status: "PERDA" }, select: { valor: true, perdaData: true } }),
  ]);
  const doMes = perdas.filter((p) => p.perdaData && p.perdaData.toISOString().slice(0, 7) === competencia);
  return {
    receberEmExecucao: r2(exec._sum.valor || 0), receberEmExecucaoQtd: exec._count || 0,
    perdasMes: r2(doMes.reduce((s, p) => s + Number(p.valor), 0)),
    perdasTotal: r2(perdas.reduce((s, p) => s + Number(p.valor), 0)),
  };
}


// v225 — baixa pela guia Atrasados: exige justificativa escrita ou arquivo (comprovante).
// Várias contas: o mesmo arquivo vai anexado em todas e a mesma justificativa sai em todas.
export async function baixarAtrasadas(ids, { data, justificativa, arquivo, direto = null }, quem) {
  const just = String(justificativa || "").trim();
  const temArq = !!(arquivo && arquivo.conteudo && arquivo.nome);
  if (!just && !temArq) throw new Error("Para baixar, escreva a justificativa ou anexe um arquivo.");
  if (temArq && Math.floor(arquivo.conteudo.length * 3 / 4) > 15 * 1024 * 1024) throw new Error("Arquivo maior que 15 MB.");
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(data || "") ? data : hojeISO();
  // v1587 — antecipada (descontada) que o cliente pagou DIRETO à Meridian (PIX/DOC): liquida o título, entra o recebimento no caixa
  //   e a recompra fica prevista (o banco ainda vai cobrar). Sem "direto", antecipada continua bloqueada.
  const antec = await prisma.finTitulo.findMany({ where: { id: { in: (ids || []).map(Number) }, tipo: "RECEBER", status: "PAGO", liquidadoEm: null, OR: [{ antecipadoForma: { not: null } }, { cobranca: "DESCONTADO" }] } });
  if (antec.length && !["PIX", "DOC"].includes(direto)) throw new Error("Conta antecipada: informe se o cliente pagou direto à Meridian (PIX ou DOC).");
  const tits = await prisma.finTitulo.findMany({ where: { id: { in: (ids || []).map(Number) }, tipo: "RECEBER", status: "ABERTO" } });
  if (!tits.length && !antec.length) throw new Error("Nenhuma conta em aberto entre as escolhidas.");
  const hash = temArq ? createHash("sha256").update(Buffer.from(String(arquivo.conteudo), "base64")).digest("hex") : null;
  const obsTxt = `BAIXA PELA GUIA ATRASADOS EM ${dBR(dUTC(dia))} POR ${quem || "—"}${just ? `: ${up(just)}` : ""}${temArq ? ` · ARQUIVO ${up(arquivo.nome)}` : ""}`;
  let valor = 0;
  for (const t of tits) {
    const notas = Array.isArray(t.notas) ? [...t.notas] : [];
    if (just) notas.push({ texto: `BAIXA: ${just}`.slice(0, 1000), por: quem || null, em: new Date().toISOString() });
    await prisma.finTitulo.update({ where: { id: t.id }, data: {
      status: "PAGO", dataPagamento: dUTC(dia), valorPago: Number(t.valor), previsao: false, valorConfirmado: true, notas,
      observacao: [t.observacao, obsTxt].filter(Boolean).join(" · ").slice(0, 4000), atualizadoPorNome: quem || null,
    } });
    if (temArq && !(await prisma.finTituloAnexo.findFirst({ where: { tituloId: t.id, hash }, select: { id: true } }))) {
      await prisma.finTituloAnexo.create({ data: { tituloId: t.id, nome: `BAIXA ${String(arquivo.nome)}`.slice(0, 200), mime: arquivo.mime || null,
        tamanho: Math.floor(arquivo.conteudo.length * 3 / 4), conteudo: String(arquivo.conteudo), hash, criadoPorNome: quem || null } });
    }
    valor += Number(t.valor);
  }
  if (antec.length) {
    const { recompraPorVencido } = await import("@/lib/finAntecipados");
    await garantirContas();
    const contaAnt = await prisma.finConta.findUnique({ where: { codigo: "2131300" }, select: { id: true } });
    for (const t of antec) {
      // recompra prevista: o banco ainda vai debitar
      let rec = null;
      try { rec = await recompraPorVencido(t.id, { quem }); } catch (e) { rec = { erro: e.message }; }
      const txt = `CLIENTE PAGOU DIRETO À MERIDIAN POR ${direto} EM ${dBR(dUTC(dia))} (TÍTULO ANTECIPADO — A RECOMPRA CONTINUA PREVISTA)`;
      // entrada do dinheiro no caixa: compensa a recompra (mesma conta de antecipação), sem mexer na receita
      const rcb = await prisma.finTitulo.create({ data: { tipo: "RECEBER", titulo: `RECEBIDO DIRETO DO CLIENTE · ${t.titulo}`.slice(0, 190), parceiro: t.parceiro, documento: t.documento,
        numeroDoc: t.numeroDoc, valor: t.valor, vencimento: dUTC(dia), competencia: dia.slice(0, 7), status: "PAGO", dataPagamento: dUTC(dia), valorPago: Number(t.valor),
        rateio: contaAnt ? [{ contaId: contaAnt.id, pct: 100 }] : [], forma: "MANUAL", formaPagamento: direto, valorConfirmado: true, previsao: false,
        chaveImport: `DIRETO|${t.id}`, criadoPorNome: quem || null,
        observacao: [`TÍTULO ANTECIPADO #${t.id} · ${t.titulo}`, txt, just ? `JUSTIFICATIVA: ${up(just)}` : null, temArq ? `ARQUIVO ${up(arquivo.nome)}` : null].filter(Boolean).join(" · ").slice(0, 1000) } });
      const notas = Array.isArray(t.notas) ? [...t.notas] : [];
      if (just) notas.push({ texto: `BAIXA (${direto} DIRETO): ${just}`.slice(0, 1000), por: quem || null, em: new Date().toISOString() });
      await prisma.finTitulo.update({ where: { id: t.id }, data: { liquidadoEm: dUTC(dia), liquidacao: "CLIENTE_DIRETO", liquidadoPorNome: quem || null, notas, atualizadoPorNome: quem || null,
        observacao: [t.observacao, `${txt} · ENTRADA #${rcb.id}${rec?.id ? ` · RECOMPRA #${rec.id}` : ""}`].filter(Boolean).join(" · ").slice(0, 4000) } });
      if (temArq) for (const tid of [t.id, rcb.id]) if (!(await prisma.finTituloAnexo.findFirst({ where: { tituloId: tid, hash }, select: { id: true } })))
        await prisma.finTituloAnexo.create({ data: { tituloId: tid, nome: `BAIXA ${String(arquivo.nome)}`.slice(0, 200), mime: arquivo.mime || null, tamanho: Math.floor(arquivo.conteudo.length * 3 / 4), conteudo: String(arquivo.conteudo), hash, criadoPorNome: quem || null } });
      valor += Number(t.valor);
    }
  }
  return { baixadas: tits.length + antec.length, valor: r2(valor), data: dia };
}
