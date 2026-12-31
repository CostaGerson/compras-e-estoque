// v1815 — RH › Carômetro: desligar, afastar e reativar funcionário
// · desligar: forma + motivo + TRCT e guia do FGTS. Sem os arquivos, a previsão de valores vai para o contas a pagar;
//   quando chegam, os valores oficiais substituem a previsão. O funcionário fica EM DESLIGAMENTO (ainda na Matriz)
//   até os documentos entrarem e as contas serem baixadas; aí sai da Matriz e vai para os desligados.
// · FGTS em aberto: os meses da guia mensal ainda não pagos exigem a guia só do funcionário. Ela vira conta própria e o
//   valor dele (sem multa e encargos, que não estavam lá) sai da conta mensal do mês certo, com a explicação e a guia anexada.
// · afastar: continua no carômetro e na Matriz como afastado, sem salário nem benefícios nas contas.
// · reativar: justificativa; o salário volta para a Matriz e para as previsões da folha.
// · vencimento das contas: sempre um dia antes do prazo real (vencimentoSeguro, lib/rhRescisao.js)
import { prisma } from "@/lib/prisma";
import { dataUTC, mesDe, r2, somaMes } from "@/lib/finTitulos";
import { hashB64, jaImportados } from "@/lib/finHash";
import { CONTA_DEPTO } from "@/lib/finMatrizRec";
import { lerDocumento } from "@/lib/finDocumentos";
import { lerTrct, chaveTrct, prazoLegal, vencimentoSeguro, hojeBR } from "@/lib/rhRescisao";
import { nomeUsuario, empresaDaPessoa, situacaoDe, notificarFinanceiro, notificarQuadro } from "@/lib/rh";

export const FORMAS = { PEDIDO: "A PEDIDO DO FUNCIONÁRIO", EMPRESA: "DECISÃO DA EMPRESA", JUSTA_CAUSA: "JUSTA CAUSA" };
const LIMITE = 15 * 1024 * 1024;
const dBR = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const N = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const so = (t) => String(t || "").replace(/\D/g, "");
const ehData = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
const maior = (t) => String(t || "").toUpperCase().replace(/\s+/g, " ").trim();
const valorPrev = (v) => (v === "" || v == null || !(Number(v) > 0) ? null : r2(v));

// ---------- Matriz ----------
async function pessoaDe(id) {
  const m = await prisma.finMatriz.findFirst({ where: { oficial: true } });
  const p = (m?.dados?.pessoal || []).find((x) => x.id === id);
  if (!p) return null;
  const f = await prisma.rhFuncionario.upsert({ where: { pessoaId: id }, create: { pessoaId: id }, update: {} });
  return { ...p, situacao: situacaoDe(p), empresa: empresaDaPessoa(p), ficha: f, nomeCompleto: f.nomeCompleto || null };
}
async function mudarMatriz(id, fn, resumo, quem) {
  const m = await prisma.finMatriz.findFirst({ where: { oficial: true } });
  const dados = JSON.parse(JSON.stringify(m.dados));
  const p = dados.pessoal.find((x) => x.id === id);
  if (!p) throw new Error("Funcionário não encontrado na Matriz.");
  fn(p);
  await prisma.finMatrizVersao.create({ data: { matrizId: m.id, dados: m.dados, usuarioNome: m.atualizadoPor, resumo: `antes de: RH · ${resumo}`.slice(0, 300) } });
  await prisma.finMatriz.update({ where: { id: m.id }, data: { dados, atualizadoPor: `${quem} (RH)` } });
  const { sincronizarPessoal } = await import("@/lib/finMatrizRecDb");
  await sincronizarPessoal(`${quem} (RH)`).catch((e) => console.log("rh/desligamento sync:", e.message));
}

// ---------- FGTS em aberto ----------
const MESES = ["JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
const lista = (x) => (Array.isArray(x) ? x : []);
export const mesTxt = (m) => (String(m).startsWith("13/") ? `13º/${m.slice(3)}` : String(m).split("-").reverse().join("/"));
const mesesTxt = (l) => [...l].sort().map(mesTxt).join(", ");
// a guia mensal do mês M é a conta recorrente FGTS da competência M+1 (o 13º entra na de dezembro)
const mesDaConta = (mes) => (mes.startsWith("13/") ? `${mes.slice(3)}-12` : mes);
async function contaFgtsDoMes(empresa, mes) {
  const rec = await prisma.finRecorrencia.findUnique({ where: { chaveOrigem: empresa === "NORT" ? "NORT|FGTS" : "MATRIZ|pessoal|FGTS" }, select: { id: true } });
  if (!rec) return null;
  const ref = mesDaConta(mes);
  const t = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", recorrenciaId: rec.id, competencia: somaMes(ref, 1), status: { not: "CANCELADO" } } });
  if (!t) return null;
  // o documento lançado na conta diz o mês ("FGTS de novembro/2026"): se for outro, não é a conta certa
  const refs = [...N(t.observacao).matchAll(/FGTS DE ([A-Z]+)\/(\d{4})/g)].map((m) => `${m[2]}-${String(MESES.indexOf(m[1]) + 1).padStart(2, "0")}`);
  return refs.length && refs[refs.length - 1] !== ref ? null : t;
}
// meses de casa, antes do mês do desligamento, com a guia mensal ainda em aberto
async function fgtsEmAberto(p, data) {
  const fim = somaMes(mesDe(data), -1), adm = p.admissao || p.ficha?.dados?.admissao;
  let m = ehData(adm) ? mesDe(adm) : somaMes(fim, -11);
  if (m < somaMes(fim, -11)) m = somaMes(fim, -11);
  const out = [];
  for (; m <= fim; m = somaMes(m, 1)) { const t = await contaFgtsDoMes(p.empresa, m); if (t?.status === "ABERTO") out.push(m); }
  return out;
}
export async function pendencias(proc, p) {
  const cobertos = new Set(lista(proc.guias).flatMap((g) => g.meses || []));
  const atraso = proc.atrasoDispensa ? [] : (await fgtsEmAberto(p, proc.data)).filter((m) => !cobertos.has(m));
  return [!proc.trctOk && "TRCT", !proc.fgtsOk && !proc.semFgts && "guia do FGTS", atraso.length && `FGTS em aberto (${mesesTxt(atraso)})`].filter(Boolean);
}
// quanto sai de cada conta mensal: FGTS do mês + FGTS rescisório (o depósito do mês da saída). Multa e encargos não estavam na conta.
async function planoAbatimento(empresa, linhas, jaAbatido) {
  const porMes = {}, out = [];
  for (const l of linhas) porMes[l.mes] = r2((porMes[l.mes] || 0) + l.mensal + l.rescisorio);
  const saldo = {};
  for (const mes of Object.keys(porMes).sort()) {
    const dif = r2(porMes[mes] - jaAbatido.filter((x) => x.mes === mes).reduce((a, x) => a + x.valor, 0));
    if (Math.abs(dif) < 0.005) continue;
    const t = await contaFgtsDoMes(empresa, mes);
    if (!t) { out.push({ mes, valor: dif, motivo: "não achei a conta do FGTS desse mês" }); continue; }
    if (t.status !== "ABERTO") { out.push({ mes, valor: dif, tituloId: t.id, motivo: `a conta #${t.id} já está paga` }); continue; }
    const de = saldo[t.id] ?? Number(t.valor);
    if (dif > de) { out.push({ mes, valor: dif, tituloId: t.id, motivo: `o valor é maior que a conta #${t.id}` }); continue; }
    saldo[t.id] = r2(de - dif);
    out.push({ mes, valor: dif, tituloId: t.id, de, para: saldo[t.id], previsao: t.previsao, vencimento: t.vencimento.toISOString().slice(0, 10) });
  }
  return out;
}
async function abater(proc, p, plano, guiaDoMes, u) {
  const quem = nomeUsuario(u), nome = maior(p.nomeCompleto || p.nome), feitos = [], em = new Date().toISOString(), hoje = dBR(hojeBR());
  for (const a of plano.filter((x) => x.para != null)) {
    const g = guiaDoMes[a.mes], t = await prisma.finTitulo.findUnique({ where: { id: a.tituloId } });
    const texto = `DESLIGAMENTO DE ${nome}: O FGTS DE ${mesTxt(a.mes)} DELE(A), R$ ${brl(a.valor)}, SAIU DESTA CONTA PORQUE É PAGO EM GUIA SEPARADA (CONTA #${g.tituloId}, GUIA DE R$ ${brl(g.valor)}, ANEXADA). VALOR DE R$ ${brl(a.de)} PARA R$ ${brl(a.para)} EM ${hoje} POR ${quem}. MULTA E ENCARGOS DA GUIA NÃO FORAM DESCONTADOS, PORQUE NÃO ESTAVAM NESTA CONTA.`;
    await prisma.finTitulo.update({ where: { id: t.id }, data: {
      valor: a.para, pontual: true, atualizadoPorNome: quem, observacao: [t.observacao, texto].filter(Boolean).join(" · ").slice(0, 4000),
      notas: [...lista(t.notas), { texto, por: quem, em }],
      alteracoes: [...lista(t.alteracoes), { campo: "valor", texto: `Valor alterado de R$ ${brl(a.de)} para R$ ${brl(a.para)}: FGTS de ${mesTxt(a.mes)} de ${nome} (R$ ${brl(a.valor)}) pago em guia separada, conta #${g.tituloId}.`, em, por: quem, manual: true }].slice(-20),
    } });
    await anexarConta(t.id, g.arquivo, g.hash, quem, "ABATIMENTO");
    feitos.push({ mes: a.mes, tituloId: t.id, valor: a.valor, depois: a.para, hash: g.hash });
  }
  return feitos;
}
async function desfazerAbatimentos(proc, quem) {
  const avisos = [], em = new Date().toISOString();
  for (const a of [...lista(proc.abatimentos)].reverse()) {
    const t = await prisma.finTitulo.findUnique({ where: { id: a.tituloId } });
    if (!t || t.status !== "ABERTO" || Math.abs(Number(t.valor) - a.depois) > 0.009) { avisos.push(`A conta #${a.tituloId} mudou depois do desconto de R$ ${brl(a.valor)} (${mesTxt(a.mes)}): confira o valor.`); continue; }
    const novo = r2(Number(t.valor) + a.valor), texto = `DESLIGAMENTO DE ${proc.nome} CANCELADO: O FGTS DE ${mesTxt(a.mes)}, R$ ${brl(a.valor)}, VOLTOU PARA ESTA CONTA. VALOR DE R$ ${brl(t.valor)} PARA R$ ${brl(novo)} POR ${quem}.`;
    await prisma.finTitulo.update({ where: { id: t.id }, data: { valor: novo, atualizadoPorNome: quem, observacao: [t.observacao, texto].filter(Boolean).join(" · ").slice(0, 4000), notas: [...lista(t.notas), { texto, por: quem, em }],
      alteracoes: [...lista(t.alteracoes), { campo: "valor", texto, em, por: quem, manual: true }].slice(-20) } });
    await prisma.finTituloAnexo.deleteMany({ where: { tituloId: t.id, hash: a.hash, tipo: "ABATIMENTO" } });
  }
  return avisos;
}

// ---------- leitura dos arquivos ----------
const ehPdf = (a) => /\.pdf$/i.test(a.nome || "") || a.mime === "application/pdf";
async function lerArquivo(a) {
  if (!ehPdf(a)) return { tipo: "OUTRO" };
  const buf = Buffer.from(String(a.conteudo || ""), "base64");
  try { return { tipo: "TRCT", trct: await lerTrct(buf) }; } catch (e) { if (!/^Não é um Termo/.test(e.message)) return { tipo: "OUTRO", aviso: `Não consegui ler o PDF (${e.message}). Ele entra só como documento.` }; }
  try {
    const d = await lerDocumento(a.nome, buf);
    if (d.tipo === "GFD") return { tipo: "FGTS", guia: d };
  } catch { /* não é guia */ }
  return { tipo: "OUTRO" };
}
function confere(t, p) {
  const cpf = so(p.ficha?.dados?.cpf);
  if (cpf && t.cpf && cpf !== t.cpf) return false;
  if (cpf && t.cpf) return true;
  return N(t.nome).split(" ")[0] === N(p.nomeCompleto || p.nome).split(" ")[0];
}

// lê tudo e confere antes de gravar
export async function analisarArquivos(pessoaId, arquivos, { pessoa, data } = {}) {
  const p = pessoa || await pessoaDe(pessoaId);
  if (!p) return { error: "Funcionário não encontrado na Matriz." };
  const proc = await prisma.rhProcesso.findFirst({ where: { pessoaId: p.id, tipo: "DESLIGAMENTO", status: "ABERTO" } });
  const itens = [], hoje = hojeBR(), lidas = [];
  let trct = null; const guias = [];
  for (const a of arquivos || []) {
    const it = { nome: a.nome, erros: [], avisos: [] };
    itens.push(it);
    if (!a.conteudo) { it.erros.push("Arquivo vazio."); continue; }
    if (a.conteudo.length * 3 / 4 > LIMITE) { it.erros.push("Arquivo maior que 15 MB."); continue; }
    const r = await lerArquivo(a);
    it.tipo = r.tipo;
    if (r.aviso) it.avisos.push(r.aviso);
    lidas.push({ a, r, it });
  }
  for (const { a, r, it } of lidas.filter((x) => x.r.tipo === "TRCT")) {
    const t = r.trct;
    if (!confere(t, p)) it.erros.push(`Este TRCT é de ${t.nome}, não de ${p.nomeCompleto || p.nome}.`);
    if (trct) it.erros.push("Há mais de um TRCT no envio. Deixe só o definitivo.");
    if (t.bruto != null && t.deducoes != null && Math.abs(r2(t.bruto - t.deducoes) - t.liquido) > 0.02) it.avisos.push(`Bruto menos deduções (${brl(t.bruto - t.deducoes)}) não bate com o líquido (${brl(t.liquido)}).`);
    const real = prazoLegal(t.afastamento);
    if (real < hoje) it.avisos.push(`O prazo legal terminou em ${dBR(real)}.`);
    Object.assign(it, { valor: t.liquido, real, vencimento: vencimentoSeguro(real), data: t.afastamento, causa: t.causa, forma: formaDoTrct(t) });
    trct ||= { arquivo: a, t, valor: t.liquido, real, vencimento: it.vencimento, hash: hashB64(a.conteudo) };
  }
  const saida = trct?.t.afastamento || proc?.data || (ehData(data) ? data : hoje), mesSaida = mesDe(saida), antigas = lista(proc?.guias);
  for (const { a, r, it } of lidas.filter((x) => x.r.tipo === "FGTS")) {
    const g = r.guia, hash = hashB64(a.conteudo), meses = g.linhas.map((l) => l.mes);
    // da rescisão: tem multa ou FGTS rescisório, ou é a do mês da saída (justa causa e pedido não têm multa). As outras são de meses em atraso.
    const slot = g.partes && g.partes.rescisorio + g.partes.indenizacao > 0 || meses.includes(mesSaida) ? "FGTS" : "ATRASO";
    it.tipo = slot;
    if (!(g.valor > 0)) it.erros.push("Não achei o valor da guia.");
    if (!g.vencimento) it.erros.push("Não achei o vencimento da guia.");
    if (!meses.length) it.erros.push("Não achei os meses da guia.");
    if (g.empresa && g.empresa !== p.empresa) it.erros.push(`A guia é da ${g.empresa} e o funcionário é da ${p.empresa}.`);
    if (g.trabalhadores > 1) it.erros.push(`A guia tem ${g.trabalhadores} trabalhadores. Envie a guia só deste funcionário.`);
    const ja = (await jaImportados([hash]))[hash];
    if (ja && !antigas.some((x) => x.hash === hash)) it.erros.push(`Esta guia já está na conta #${ja.tituloId} "${ja.titulo}".`);
    const mesma = (x) => x.slot === slot && (slot === "FGTS" || mesesTxt(x.meses) === mesesTxt(meses));   // guia atualizada no lugar da antiga
    const outra = antigas.find((x) => !mesma(x) && x.meses.some((m) => meses.includes(m)));
    if (outra) it.erros.push(`O FGTS de ${mesesTxt(meses.filter((m) => outra.meses.includes(m)))} já está na conta #${outra.tituloId}. Seria pago duas vezes.`);
    const rep = guias.find((x) => x.meses.some((m) => meses.includes(m)));
    if (rep) it.erros.push(`Repete meses da guia "${rep.arquivo.nome}".`);
    if (g.vencimento && g.vencimento < hoje) it.avisos.push(`A guia venceu em ${dBR(g.vencimento)}: gere outra com data nova antes de pagar.`);
    Object.assign(it, { valor: g.valor, meses: meses.map(mesTxt), real: g.vencimento, vencimento: g.vencimento ? vencimentoSeguro(g.vencimento) : null });
    guias.push({ arquivo: a, g, hash, meses, slot });
  }
  const res = guias.filter((x) => x.slot === "FGTS");
  if (res.length > 1) itens.find((x) => x.nome === res[1].arquivo.nome).erros.push("Há mais de uma guia da rescisão no envio. Deixe só a definitiva.");
  const g0 = res[0];
  const fgts = g0 ? { ...g0, valor: g0.g.valor, real: g0.g.vencimento, vencimento: g0.g.vencimento ? vencimentoSeguro(g0.g.vencimento) : null, pix: g0.g.pix } : null;
  const plano = await planoAbatimento(p.empresa, guias.flatMap((x) => x.g.linhas), lista(proc?.abatimentos));
  const cobertos = new Set([...antigas, ...guias].flatMap((x) => x.meses));
  const abertos = proc?.atrasoDispensa ? [] : (await fgtsEmAberto({ ...p, admissao: p.admissao || trct?.t.admissao }, saida)).filter((m) => !cobertos.has(m));
  return { itens, trct, fgts, atraso: guias.filter((x) => x.slot === "ATRASO"), plano, abertos, erros: itens.flatMap((x) => x.erros.map((e) => `${x.nome}: ${e}`)) };
}
export function formaDoTrct(t) {
  const c = N(`${t.causa} ${t.codigo}`);
  return /SEM JUSTA CAUSA|SJ2/.test(c) ? "EMPRESA" : /JUSTA CAUSA|\bJC/.test(c) ? "JUSTA_CAUSA" : /PEDIDO|\bSJ1/.test(c) ? "PEDIDO" : "EMPRESA";
}

// ---------- contas a pagar ----------
async function rateioDe(p, qual) {
  const cod = p.empresa === "NORT" ? (qual !== "TRCT" ? "2157000" : "2154000") : CONTA_DEPTO[p.depto];
  const c = cod && await prisma.finConta.findUnique({ where: { codigo: cod }, select: { id: true } });
  return c ? [{ contaId: c.id, pct: 100 }] : [];
}
async function anexarConta(tituloId, a, hash, quem, tipo = null) {
  if (await prisma.finTituloAnexo.findFirst({ where: { tituloId, hash }, select: { id: true } })) return;
  await prisma.finTituloAnexo.create({ data: { tituloId, nome: String(a.nome).slice(0, 200), mime: a.mime || "application/pdf", tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, hash, tipo, criadoPorNome: quem } });
}
// cria a conta ou troca a previsão pelo valor oficial. Conta já paga não muda de valor: a diferença vira crítica.
async function gravarConta({ proc, p, qual, tid, meses, valor, real, vencimento, oficial, chave, pix, detalhe }, u) {
  const quem = nomeUsuario(u), id0 = tid !== undefined ? tid : qual === "TRCT" ? proc.trctTituloId : proc.fgtsTituloId;
  let t = id0 ? await prisma.finTitulo.findUnique({ where: { id: id0 } }) : null;
  if (t?.status === "CANCELADO") t = null;
  if (chave) {
    const c = await prisma.finTitulo.findFirst({ where: { chaveImport: chave } });
    if (c && c.status === "CANCELADO") await prisma.finTitulo.update({ where: { id: c.id }, data: { chaveImport: `${chave}|CANCELADA|${c.id}`.slice(0, 190) } });
    else if (c && c.id !== t?.id) {   // TRCT já lançado por outro caminho: a conta existente passa a ser a do processo
      if (t && t.status === "ABERTO") await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem } });
      t = c;
    }
  }
  const nome = maior(p.nomeCompleto || p.nome), nort = p.empresa === "NORT" ? "NORT - " : "";
  if (t?.status === "PAGO") {
    const pago = Number(t.valorPago ?? t.valor);
    if (oficial && Math.abs(pago - valor) > 0.009) {
      const critica = `O documento oficial (${qual}) é de R$ ${brl(valor)} e foram pagos R$ ${brl(pago)}: ${valor > pago ? "falta pagar" : "pago a mais"} R$ ${brl(Math.abs(valor - pago))}.`;
      await prisma.finTitulo.update({ where: { id: t.id }, data: { critica, atualizadoPorNome: quem } });
    }
    return t.id;
  }
  if (!(valor > 0)) {
    if (t) await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", atualizadoPorNome: quem } });
    return null;
  }
  // v1818 — documento oficial corrigido: a troca de valor fica registrada na conta
  const corrigiu = t && oficial && !t.previsao && Math.abs(Number(t.valor) - valor) > 0.009 ? `${qual === "TRCT" ? "TRCT CORRIGIDO" : "GUIA CORRIGIDA"} EM ${dBR(hojeBR())}: VALOR DE R$ ${brl(t.valor)} PARA R$ ${brl(valor)}` : null;
  const observacao = [oficial ? (qual === "TRCT" ? "TRCT" : qual === "ATRASO" ? `FGTS ATRASADO DE ${nome}, REGULARIZADO ANTES DO DESLIGAMENTO: ${mesesTxt(meses)}` : "GUIA DO FGTS (RESCISÃO)") : `PREVISÃO DE ${qual} INFORMADA PELO RH, AGUARDANDO O DOCUMENTO`,
    corrigiu, detalhe, `DESLIGAMENTO EM ${dBR(proc.data)}`, `PRAZO REAL ${dBR(real)}, VENCIMENTO ANTECIPADO`, `LANÇADA PELO RH (${quem})`].filter(Boolean).join(" · ").slice(0, 1000);
  const data = {
    titulo: `${nort}${qual === "TRCT" ? "RESCISÃO" : qual === "ATRASO" ? "FGTS ATRASADO" : "FGTS RESCISÓRIO"} ${nome}${qual === "ATRASO" ? ` · ${mesesTxt(meses)}` : ""}`.slice(0, 190), parceiro: qual === "TRCT" ? nome : "CAIXA ECONÔMICA FEDERAL",
    documento: qual === "TRCT" ? so(p.ficha?.dados?.cpf) || null : null, numeroDoc: qual === "TRCT" ? "TRCT" : "GFD",
    valor, previsao: !oficial, valorConfirmado: oficial, observacao, chaveImport: chave || t?.chaveImport || null,
    ...(corrigiu ? { alteracoes: [...lista(t.alteracoes), { campo: "valor", texto: `${corrigiu}.`, em: new Date().toISOString(), por: quem, manual: true }].slice(-20) } : {}),
    ...(t?.vencimentoOriginal ? {} : { vencimento: dataUTC(vencimento), competencia: mesDe(vencimento) }),   // reprogramada pelo financeiro: a data dele fica
    ...(pix ? { chavePix: pix } : qual !== "TRCT" && oficial ? { chavePix: null } : {}),
  };
  if (t) { await prisma.finTitulo.update({ where: { id: t.id }, data: { ...data, atualizadoPorNome: quem } }); return t.id; }
  const n = await prisma.finTitulo.create({ data: { tipo: "PAGAR", ...data, rateio: await rateioDe(p, qual), formaPagamento: "PIX", forma: "RH", criadoPorId: u.id, criadoPorNome: quem } });
  return n.id;
}

// v1818 — documento corrigido no lugar do antigo: o antigo sai da conta (para não pagar pelo errado) e fica marcado na ficha do funcionário
async function substituir(p, tituloId, hash) {
  if (!tituloId || !hash) return;
  const velhos = await prisma.rhEnvio.findMany({ where: { tituloId, categoria: "RESCISAO", hash: { not: hash } }, select: { id: true, hash: true, arquivo: true } });
  const hs = [...new Set(velhos.map((x) => x.hash).filter(Boolean))];
  if (!hs.length) return;
  await prisma.finTituloAnexo.deleteMany({ where: { tituloId, hash: { in: hs }, tipo: null } });
  for (const v of velhos) if (v.hash && !/\(SUBSTITUÍDO\)$/.test(v.arquivo)) await prisma.rhEnvio.update({ where: { id: v.id }, data: { arquivo: `${v.arquivo.slice(0, 180)} (SUBSTITUÍDO)` } });
  const docs = await prisma.rhDocumento.findMany({ where: { funcionarioId: p.ficha.id, tipo: { in: ["TERMO DE RESCISÃO", "FGTS DA RESCISÃO", "FGTS EM ATRASO"] } }, select: { id: true, tipo: true, conteudo: true } });
  for (const d of docs) if (hs.includes(hashB64(d.conteudo))) await prisma.rhDocumento.update({ where: { id: d.id }, data: { tipo: `${d.tipo} (SUBSTITUÍDO)` } });
}
async function guardarDocs(p, arquivos, tipos, quem) {
  for (let i = 0; i < (arquivos || []).length; i++) {
    const a = arquivos[i];
    await prisma.rhDocumento.create({ data: { funcionarioId: p.ficha.id, tipo: tipos(i), nome: String(a.nome).slice(0, 200), mime: a.mime || null, tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, criadoPorNome: quem } });
  }
}

// aplica o que veio (documentos e/ou previsões) no processo
async function aplicarNoProcesso(proc, p, lido, arquivos, { previsao = {}, semFgts, atrasoDispensa, ajuste } = {}, u) {
  const quem = nomeUsuario(u), up = {};
  if (lido.trct) {
    const { t, arquivo, hash, real } = lido.trct;
    proc.data = up.data = t.afastamento;
    const f = p.ficha, dados = { ...(f.dados || {}) };
    if (t.cpf && !dados.cpf) dados.cpf = t.cpf;
    if (t.admissao && !dados.admissao) dados.admissao = t.admissao;
    dados.rescisao = { afastamento: t.afastamento, causa: t.causa, codigo: t.codigo, liquido: t.liquido };
    p.ficha = await prisma.rhFuncionario.update({ where: { id: f.id }, data: { dados, ...(f.nomeCompleto ? {} : { nomeCompleto: t.nome }), atualizadoPorNome: quem } });
    p.nomeCompleto = p.ficha.nomeCompleto;
    up.trctTituloId = await gravarConta({ proc, p, qual: "TRCT", valor: ajuste?.valor ?? lido.trct.valor, real, vencimento: ajuste?.vencimento || lido.trct.vencimento, oficial: true, chave: chaveTrct(t),
      pix: String(dados.pix || "").trim() || null, detalhe: [t.causa && `${t.causa}${t.codigo ? ` (${t.codigo})` : ""}`, t.bruto != null && `BRUTO ${brl(t.bruto)}`, t.deducoes != null && `DEDUÇÕES ${brl(t.deducoes)}`].filter(Boolean).join(" · ") }, u);
    if (up.trctTituloId) { await substituir(p, up.trctTituloId, hash); await anexarConta(up.trctTituloId, arquivo, hash, quem); }
    up.trctOk = true;
    if (up.trctTituloId) await prisma.rhEnvio.create({ data: { competencia: mesDe(lido.trct.vencimento), empresa: p.empresa, categoria: "RESCISAO", arquivo: String(arquivo.nome).slice(0, 200), tituloId: up.trctTituloId, valor: lido.trct.valor, hash, criadoPorNome: quem } }).catch(() => null);
  } else if (!proc.trctOk && previsao.trct != null) {
    const real = prazoLegal(proc.data);
    up.trctTituloId = await gravarConta({ proc, p, qual: "TRCT", valor: previsao.trct, real, vencimento: vencimentoSeguro(real), pix: String(p.ficha?.dados?.pix || "").trim() || null }, u);
  }
  const partesTxt = (g) => [["mensal", "MENSAL"], ["rescisorio", "RESCISÓRIO"], ["indenizacao", "MULTA"], ["encargos", "ENCARGOS"]].filter(([k]) => g.partes?.[k] > 0).map(([k, t]) => `${t} ${brl(g.partes[k])}`).join(" · ");
  let guias = [...lista(proc.guias)];
  const guiaDoMes = {};
  const entrou = async (x, tituloId, slot) => {
    if (tituloId) { await substituir(p, tituloId, x.hash); await anexarConta(tituloId, x.arquivo, x.hash, quem); }
    await prisma.rhEnvio.create({ data: { competencia: mesDe(vencimentoSeguro(x.g.vencimento)), empresa: p.empresa, categoria: "RESCISAO", arquivo: String(x.arquivo.nome).slice(0, 200), tituloId, valor: x.g.valor, hash: x.hash, criadoPorNome: quem } }).catch(() => null);
    guias = [...guias.filter((g) => !(g.slot === slot && (slot === "FGTS" || mesesTxt(g.meses) === mesesTxt(x.meses)))), { slot, meses: x.meses, valor: x.g.valor, hash: x.hash, tituloId }];
    for (const m of x.meses) guiaDoMes[m] = { tituloId, valor: x.g.valor, hash: x.hash, arquivo: x.arquivo };
  };
  for (const x of lido.atraso) {
    const ant = guias.find((g) => g.slot === "ATRASO" && mesesTxt(g.meses) === mesesTxt(x.meses));
    await entrou(x, await gravarConta({ proc, p, qual: "ATRASO", tid: ant?.tituloId || null, meses: x.meses, valor: x.g.valor, real: x.g.vencimento, vencimento: vencimentoSeguro(x.g.vencimento), oficial: true, pix: x.g.pix, detalhe: partesTxt(x.g) }, u), "ATRASO");
  }
  if (lido.fgts) {
    const g = lido.fgts;
    up.fgtsTituloId = await gravarConta({ proc, p, qual: "FGTS", valor: g.valor, real: g.real, vencimento: g.vencimento, oficial: true, pix: g.pix, detalhe: `${partesTxt(g.g)} · MESES ${mesesTxt(g.meses)}` }, u);
    await entrou(g, up.fgtsTituloId, "FGTS");
    up.fgtsOk = true; up.semFgts = false;
  } else if (semFgts && !proc.fgtsOk) {
    up.fgtsTituloId = await gravarConta({ proc, p, qual: "FGTS", valor: 0 }, u);   // cancela a previsão, se havia
    up.semFgts = true;
  } else if (!proc.fgtsOk && !proc.semFgts && previsao.fgts != null) {
    const real = prazoLegal(proc.data);
    up.fgtsTituloId = await gravarConta({ proc, p, qual: "FGTS", valor: previsao.fgts, real, vencimento: vencimentoSeguro(real) }, u);
  }
  if (lido.plano.some((x) => x.para != null)) up.abatimentos = [...lista(proc.abatimentos), ...await abater(proc, p, lido.plano, guiaDoMes, u)];
  up.guias = guias;
  if (atrasoDispensa && lido.abertos.length) up.atrasoDispensa = atrasoDispensa;
  await guardarDocs(p, arquivos, (i) => ({ TRCT: "TERMO DE RESCISÃO", FGTS: "FGTS DA RESCISÃO", ATRASO: "FGTS EM ATRASO" }[lido.itens[i]?.tipo] || "DESLIGAMENTO"), quem);
  return prisma.rhProcesso.update({ where: { id: proc.id }, data: up });
}

const idsDo = (proc) => [...new Set([proc.trctTituloId, proc.fgtsTituloId, ...lista(proc.guias).map((g) => g.tituloId)].filter(Boolean))];
const resumoContas = async (proc) => {
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: idsDo(proc) } }, select: { titulo: true, valor: true, vencimento: true, previsao: true } });
  return ts.map((t) => `${t.titulo}: R$ ${brl(t.valor)}, vence ${dBR(t.vencimento.toISOString())}${t.previsao ? " (previsão)" : ""}`);
};

const abatTxt = (plano) => plano.filter((x) => x.para != null).map((x) => `${mesTxt(x.mes)} R$ ${brl(x.valor)} (conta #${x.tituloId})`).join(", ");

// ---------- desligar ----------
export async function desligar(b, u, { semPrevisao = false, permitirInativo = false, ajuste } = {}) {
  const p = await pessoaDe(b.pessoaId);
  if (!p) return { error: "Funcionário não encontrado na Matriz." };
  const motivo = maior(b.motivo);
  if (!FORMAS[b.forma]) return { error: "Escolha a forma do desligamento." };
  if (motivo.length < 3) return { error: "Preencha o motivo do desligamento." };
  if (!ehData(b.data)) return { error: "Informe a data do desligamento." };
  if (p.situacao === "EM_DESLIGAMENTO") return { error: `${p.nome} já está em processo de desligamento.` };
  if (p.situacao === "DESLIGADO" && !permitirInativo) return { error: `${p.nome} já está desligado(a). Para refazer o desligamento, readmita antes.` };
  const lido = await analisarArquivos(p.id, b.arquivos || [], { pessoa: p, data: b.data });
  if (lido.erros.length) return { error: lido.erros.join(" ") };
  const previsao = { trct: valorPrev(b.previsao?.trct), fgts: valorPrev(b.previsao?.fgts) };
  if (!semPrevisao) {
    if (!lido.trct && previsao.trct == null) return { error: "Sem o TRCT, informe a previsão do valor da rescisão." };
    if (!lido.fgts && !b.semFgts && previsao.fgts == null) return { error: "Sem a guia do FGTS, informe a previsão do valor (ou marque que este desligamento não tem guia)." };
  }
  const quem = nomeUsuario(u);
  let proc = await prisma.rhProcesso.create({ data: { pessoaId: p.id, nome: p.nome || p.cargo || "—", empresa: p.empresa, tipo: "DESLIGAMENTO", forma: b.forma, motivo, data: lido.trct?.t.afastamento || b.data, criadoPorNome: quem } });
  await prisma.rhProcesso.updateMany({ where: { pessoaId: p.id, tipo: "AFASTAMENTO", status: "ABERTO" }, data: { status: "CONCLUIDO", concluidoEm: new Date(), fimMotivo: "DESLIGAMENTO" } });
  proc = await aplicarNoProcesso(proc, p, lido, b.arquivos || [], { previsao, semFgts: !!b.semFgts && !lido.fgts, atrasoDispensa: maior(b.atrasoDispensa) || null, ajuste }, u);
  const resumo = `DESLIGAMENTO INICIADO de ${p.nome} (${p.cargo || "—"}, ${p.empresa}) em ${dBR(proc.data)}`;
  await mudarMatriz(p.id, (x) => { x.situacao = "EM_DESLIGAMENTO"; x.desligamento = { data: proc.data, forma: proc.forma, processoId: proc.id }; delete x.afastamento; }, resumo, quem);
  const contas = await resumoContas(proc), abat = abatTxt(lido.plano), critica = !proc.atrasoDispensa && lido.abertos.length ? `FGTS em aberto: ${mesesTxt(lido.abertos)}. Suba as guias atualizadas do funcionário.` : null;
  await notificarQuadro(`RH · ${resumo}. Fica na Matriz até os documentos entrarem e as contas serem pagas. Por ${quem}.`, u.id);
  await notificarFinanceiro(`RH · Contas do desligamento de ${p.nome}: ${contas.join(" · ") || "nenhuma"}.${abat ? ` Descontado das contas mensais do FGTS: ${abat}.` : ""}${critica ? ` ${critica}` : ""}`, u.id);
  const fim = await concluirSePronto(proc.id, quem);
  return { ok: true, processoId: proc.id, concluido: fim, contas, abatimentos: abat, critica, resumo };
}

// documentos que chegaram depois
export async function anexar(b, u, { ajuste } = {}) {
  const proc = await prisma.rhProcesso.findFirst({ where: { pessoaId: b.pessoaId, tipo: "DESLIGAMENTO", status: "ABERTO" } });
  if (!proc) return { error: "Não há desligamento em andamento para este funcionário." };
  const p = await pessoaDe(b.pessoaId);
  if (!p) return { error: "Funcionário não encontrado na Matriz." };
  if (!b.arquivos?.length && !b.semFgts && !maior(b.atrasoDispensa)) return { error: "Anexe ao menos um arquivo." };
  const lido = await analisarArquivos(p.id, b.arquivos || [], { pessoa: p });
  if (lido.erros.length) return { error: lido.erros.join(" ") };
  const quem = nomeUsuario(u), dataAntes = proc.data;
  const novo = await aplicarNoProcesso(proc, p, lido, b.arquivos || [], { semFgts: !!b.semFgts && !lido.fgts, atrasoDispensa: maior(b.atrasoDispensa) || null, ajuste }, u);
  if (novo.data !== dataAntes) await mudarMatriz(p.id, (x) => { x.desligamento = { ...(x.desligamento || {}), data: novo.data }; }, `data do desligamento de ${p.nome}: ${dBR(novo.data)}`, quem);
  const contas = await resumoContas(novo), abat = abatTxt(lido.plano);
  if (lido.trct || lido.fgts || lido.atraso.length) await notificarFinanceiro(`RH · Documentos do desligamento de ${p.nome} recebidos (${[lido.trct && "TRCT", lido.fgts && "guia do FGTS", lido.atraso.length && "FGTS em atraso"].filter(Boolean).join(" e ")}). Valores oficiais: ${contas.join(" · ")}.${abat ? ` Descontado das contas mensais do FGTS: ${abat}.` : ""}`, u.id);
  const fim = await concluirSePronto(proc.id, quem);
  return { ok: true, processoId: proc.id, concluido: fim, contas, abatimentos: abat, resumo: `Documentos de ${p.nome} recebidos` };
}

// TRCT que chega pela Transmissão de arquivos
export async function trctNoProcesso({ pessoaId, arquivo, trct, valor, vencimento }, u) {
  const arquivos = [{ nome: arquivo.nome || `TRCT ${trct.nome}.pdf`, mime: "application/pdf", conteudo: arquivo.conteudo }], ajuste = { valor, vencimento };
  const aberto = await prisma.rhProcesso.findFirst({ where: { pessoaId, tipo: "DESLIGAMENTO", status: "ABERTO" }, select: { id: true } });
  const r = aberto ? await anexar({ pessoaId, arquivos }, u, { ajuste })
    : await desligar({ pessoaId, forma: formaDoTrct(trct), motivo: trct.causa || "RESCISÃO PELO TRCT", data: trct.afastamento, arquivos }, u, { semPrevisao: true, permitirInativo: true, ajuste });
  if (r.error) return r;
  const proc = await prisma.rhProcesso.findUnique({ where: { id: r.processoId } });
  return { ok: true, tituloId: proc.trctTituloId, valor, vencimento, desligado: proc.nome, documento: true, faltaFgts: !proc.fgtsOk && !proc.semFgts };
}

// ---------- conclusão: documentos recebidos + contas pagas ----------
export async function concluirSePronto(id, quem = "SISTEMA") {
  const proc = await prisma.rhProcesso.findUnique({ where: { id } });
  if (!proc || proc.status !== "ABERTO" || proc.tipo !== "DESLIGAMENTO" || !proc.trctOk || !(proc.fgtsOk || proc.semFgts)) return false;
  const p = await pessoaDe(proc.pessoaId);
  if (!p || (await pendencias(proc, p)).length) return false;
  const ids = idsDo(proc);
  const pagos = ids.length ? await prisma.finTitulo.count({ where: { id: { in: ids }, status: "PAGO" } }) : 0;
  if (pagos !== ids.length) return false;
  const r = await prisma.rhProcesso.updateMany({ where: { id, status: "ABERTO" }, data: { status: "CONCLUIDO", concluidoEm: new Date() } });
  if (!r.count) return false;   // outra chamada concluiu antes
  const resumo = `DESLIGAMENTO CONCLUÍDO de ${proc.nome} (${proc.empresa}), data ${dBR(proc.data)}`;
  try {
    await mudarMatriz(proc.pessoaId, (x) => { x.ativo = false; x.demissao = proc.data; x.situacao = "DESLIGADO"; delete x.desligamento; delete x.afastamento; delete x.desconsiderado; }, resumo, quem);
  } catch (e) {
    await prisma.rhProcesso.update({ where: { id }, data: { status: "ABERTO", concluidoEm: null } });
    throw e;
  }
  await notificarQuadro(`RH · ${resumo}. Contas pagas: saiu da Matriz e está nos desligados do carômetro.`).catch(() => null);
  return true;
}
export async function verificarDesligamentos(tituloIds) {
  const todos = await prisma.rhProcesso.findMany({ where: { tipo: "DESLIGAMENTO", status: "ABERTO", trctOk: true } });
  const l = tituloIds ? todos.filter((x) => idsDo(x).some((i) => tituloIds.includes(i))) : todos;
  let n = 0;
  for (const x of l) if (await concluirSePronto(x.id).catch((e) => { console.log("rh/desligamento:", e.message); return false; })) n++;
  return n;
}
export function agendarDesligamentos() {
  const roda = () => verificarDesligamentos().catch((e) => console.error("[v1815] desligamentos:", e.message));
  setTimeout(roda, 75 * 1000); setInterval(roda, 5 * 60 * 1000);
}

// ---------- cancelar o desligamento ----------
export async function cancelarDesligamento(b, u) {
  const proc = await prisma.rhProcesso.findFirst({ where: { pessoaId: b.pessoaId, tipo: "DESLIGAMENTO", status: "ABERTO" } });
  if (!proc) return { error: "Não há desligamento em andamento para este funcionário." };
  const just = maior(b.justificativa);
  if (just.length < 3) return { error: "Preencha a justificativa." };
  const ids = idsDo(proc), quem = nomeUsuario(u);
  if (ids.length && await prisma.finTitulo.count({ where: { id: { in: ids }, status: "PAGO" } })) return { error: "Já há conta paga deste desligamento. Exclua o pagamento no contas a pagar antes de cancelar." };
  if (ids.length) await prisma.finTitulo.updateMany({ where: { id: { in: ids }, status: "ABERTO" }, data: { status: "CANCELADO", atualizadoPorNome: quem } });
  const avisos = await desfazerAbatimentos(proc, quem);
  await prisma.rhProcesso.update({ where: { id: proc.id }, data: { status: "CANCELADO", concluidoEm: new Date(), fimMotivo: just } });
  const resumo = `DESLIGAMENTO CANCELADO de ${proc.nome} (${proc.empresa})`;
  await mudarMatriz(proc.pessoaId, (x) => { x.ativo = true; x.demissao = null; delete x.situacao; delete x.desligamento; }, resumo, quem);
  await notificarQuadro(`RH · ${resumo}. As contas em aberto da rescisão foram canceladas${lista(proc.abatimentos).length ? " e o FGTS dele(a) voltou para as contas mensais" : ""}. Por ${quem}.`, u.id);
  return { ok: true, resumo, avisos };
}

// ---------- afastar e reativar ----------
const conferirTamanho = (l) => (l || []).find((a) => !a.conteudo || a.conteudo.length * 3 / 4 > LIMITE);
export async function afastar(b, u) {
  const p = await pessoaDe(b.pessoaId);
  if (!p) return { error: "Funcionário não encontrado na Matriz." };
  if (p.situacao !== "ATIVO") return { error: `${p.nome} não está ativo(a).` };
  const motivo = maior(b.motivo), quem = nomeUsuario(u);
  if (motivo.length < 3) return { error: "Preencha o motivo do afastamento." };
  if (!ehData(b.data)) return { error: "Informe a data do afastamento." };
  const ruim = conferirTamanho(b.arquivos);
  if (ruim) return { error: `${ruim.nome}: arquivo vazio ou maior que 15 MB.` };
  const proc = await prisma.rhProcesso.create({ data: { pessoaId: p.id, nome: p.nome || p.cargo || "—", empresa: p.empresa, tipo: "AFASTAMENTO", motivo, data: b.data, criadoPorNome: quem } });
  await guardarDocs(p, b.arquivos, () => "AFASTAMENTO", quem);
  const resumo = `AFASTAMENTO de ${p.nome} (${p.cargo || "—"}, ${p.empresa}) a partir de ${dBR(b.data)}`;
  await mudarMatriz(p.id, (x) => { x.ativo = false; x.situacao = "AFASTADO"; x.afastamento = { data: b.data, processoId: proc.id }; }, resumo, quem);
  await notificarQuadro(`RH · ${resumo}. Salário e benefícios saíram das previsões. Por ${quem}.`, u.id);
  return { ok: true, resumo };
}
export async function reativar(b, u) {
  const p = await pessoaDe(b.pessoaId);
  if (!p) return { error: "Funcionário não encontrado na Matriz." };
  if (!["AFASTADO", "DESLIGADO"].includes(p.situacao)) return { error: `${p.nome} não está afastado(a) nem desligado(a).` };
  const just = maior(b.justificativa), quem = nomeUsuario(u);
  if (just.length < 3) return { error: "Preencha a justificativa." };
  const ruim = conferirTamanho(b.arquivos);
  if (ruim) return { error: `${ruim.nome}: arquivo vazio ou maior que 15 MB.` };
  await prisma.rhProcesso.updateMany({ where: { pessoaId: p.id, tipo: "AFASTAMENTO", status: "ABERTO" }, data: { status: "CONCLUIDO", concluidoEm: new Date(), fimMotivo: just } });
  await prisma.rhProcesso.create({ data: { pessoaId: p.id, nome: p.nome || p.cargo || "—", empresa: p.empresa, tipo: "REATIVACAO", status: "CONCLUIDO", motivo: just, data: hojeBR(), concluidoEm: new Date(), criadoPorNome: quem } });
  await guardarDocs(p, b.arquivos, () => "REATIVAÇÃO", quem);
  const resumo = `${p.situacao === "AFASTADO" ? "RETORNO" : "READMISSÃO"} de ${p.nome} (${p.cargo || "—"}, ${p.empresa})`;
  await mudarMatriz(p.id, (x) => { x.ativo = true; x.demissao = null; delete x.situacao; delete x.afastamento; delete x.desligamento; delete x.desconsiderado; }, resumo, quem);
  await notificarQuadro(`RH · ${resumo}. O salário voltou para a Matriz e para as previsões da folha. Por ${quem}.`, u.id);
  return { ok: true, resumo };
}

// ---------- ficha ----------
export async function processosDe(pessoaId) {
  const l = await prisma.rhProcesso.findMany({ where: { pessoaId }, orderBy: { id: "desc" }, take: 20 });
  const ids = l.flatMap(idsDo);
  const ts = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } }, select: { id: true, titulo: true, valor: true, vencimento: true, status: true, previsao: true, dataPagamento: true, critica: true } }) : [];
  const c = Object.fromEntries(ts.map((t) => [t.id, { ...t, valor: Number(t.valor), vencimento: t.vencimento.toISOString().slice(0, 10), dataPagamento: t.dataPagamento?.toISOString().slice(0, 10) || null }]));
  const p = l.some((x) => x.status === "ABERTO") ? await pessoaDe(pessoaId) : null;
  return Promise.all(l.map(async (x) => ({ ...x, formaTexto: FORMAS[x.forma] || null, trct: c[x.trctTituloId] || null, fgts: c[x.fgtsTituloId] || null,
    atraso: lista(x.guias).filter((g) => g.slot === "ATRASO").map((g) => c[g.tituloId]).filter(Boolean),
    abatimentos: lista(x.abatimentos).map((a) => ({ ...a, mes: mesTxt(a.mes) })), faltam: p && x.status === "ABERTO" && x.tipo === "DESLIGAMENTO" ? await pendencias(x, p) : [] })));
}
