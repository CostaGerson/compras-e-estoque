import { prisma } from "@/lib/prisma";
import { gerencial, temAlguma, podeImportar, SO_MASTER_MSG } from "@/lib/acesso";
import { compDoParcial, filtrarRepetidos } from "@/lib/finParciais";

// Documentos obrigatórios por mês (1 card cada). qtdEsperada = arquivos esperados.
export const TIPOS_PADRAO = [
  { codigo: "BRADESCO_EXTRATO",  banco: "BRADESCO", documento: "Extrato conta corrente", descricao: "Extrato mensal Net Empresa (PDF)" },
  { codigo: "BRADESCO_COBRANCA", banco: "BRADESCO", documento: "Títulos pagos (cobrança)", descricao: "Boletos recebidos — substitui a LIQUIDACAO DE COBRANCA do extrato" },
  { codigo: "BRADESCO_FOLHA",    banco: "BRADESCO", documento: "Comprovantes de folha", descricao: "Dia 5 (salário) e dia 20 (adiantamento) — substitui PAGAMENTO FUNCIONARIOS", qtdEsperada: 2, multiplo: true },
  { codigo: "BRADESCO_FATURA",   banco: "BRADESCO", documento: "Faturas de cartão", descricao: "3 ou 4 faturas (1 por portador)", qtdEsperada: 3, multiplo: true },
  { codigo: "BRADESCO_COMPROVANTES", banco: "BRADESCO", documento: "Comprovantes de boletos pagos", descricao: "Relatório de comprovantes do Net Empresa — baixa as contas a pagar, aponta pagamento sem conta e identifica o PAGTO ELETRON COBRANCA" },   // v1485
  { codigo: "ITAU_EXTRATO",      banco: "ITAÚ", documento: "Extrato conta corrente", descricao: "Extrato do período (PDF)" },
  { codigo: "ITAU_PAGAMENTOS",   banco: "ITAÚ", documento: "Relatório de pagamentos / Pix", descricao: "Detalha o SISPAG do extrato", multiplo: true },
  { codigo: "ITAU_FATURA",       banco: "ITAÚ", documento: "Fatura Mastercard", descricao: "Fatura com todos os portadores" },
  { codigo: "INTER_EXTRATO",     banco: "INTER", documento: "Extrato conta corrente", descricao: "Extrato do período (PDF)" },
  { codigo: "INTER_FATURA",      banco: "INTER", documento: "Fatura de cartão", descricao: "Fatura mensal" },
  { codigo: "C6_EXTRATO",        banco: "C6 BANK", documento: "Extrato conta corrente", descricao: "Extrato do período (PDF)" },
  { codigo: "C6_FATURA",         banco: "C6 BANK", documento: "Fatura de cartão", descricao: "PDF com senha — cadastre em Senhas de PDF" },
  { codigo: "BB_EXTRATO",        banco: "BANCO DO BRASIL", documento: "Extrato conta corrente", descricao: "Extrato do mês (PDF)" },
  { codigo: "BB_FATURA",         banco: "BANCO DO BRASIL", documento: "Faturas de cartão", descricao: "3 ou 4 faturas (1 por portador)", qtdEsperada: 3, multiplo: true },
  { codigo: "CAIXA_EXTRATO",     banco: "CAIXA", documento: "Extrato conta corrente", descricao: "Gerenciador Caixa (PDF)" },
  { codigo: "CAIXA_FATURA",      banco: "CAIXA", documento: "Fatura Elo", descricao: "Fatura com todos os cartões" },
  { codigo: "IFOOD_RECARGA",     banco: "IFOOD BENEFÍCIOS", documento: "Relatórios de recarga", descricao: "Todas as recargas do mês — substituem o PIX global ao iFood", multiplo: true },
];

// Garante que o catálogo existe (sem sobrescrever ajustes feitos depois).
export async function garantirTipos() {
  const n = await prisma.finDocTipo.count();
  // v763 — folha: 2 comprovantes (dia 5 e adiantamento do dia 20); faturas de cartão: 3 ou 4 (1 por portador)
  const K = "FIN|TIPOS_V763";
  if (n && !(await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null))) {
    for (const t of TIPOS_PADRAO.filter((x) => ["BRADESCO_FOLHA", "BRADESCO_FATURA", "BB_FATURA"].includes(x.codigo)))
      await prisma.finDocTipo.updateMany({ where: { codigo: t.codigo }, data: { descricao: t.descricao, qtdEsperada: t.qtdEsperada, multiplo: true } }).catch(() => null);
    await prisma.finConfig.upsert({ where: { chave: K }, create: { chave: K, valor: "1" }, update: { valor: "1" } }).catch(() => null);
  }
  // v1485 — card novo (comprovantes de boletos) entra mesmo quando já há outros tipos cadastrados
  if (n && !(await prisma.finDocTipo.findUnique({ where: { codigo: "BRADESCO_COMPROVANTES" } }).catch(() => null))) {
    const i = TIPOS_PADRAO.findIndex((t) => t.codigo === "BRADESCO_COMPROVANTES"), t = TIPOS_PADRAO[i];
    await prisma.finDocTipo.create({ data: { codigo: t.codigo, banco: t.banco, documento: t.documento, descricao: t.descricao, qtdEsperada: 1, multiplo: true, ordem: 5 } }).catch(() => null);
  }
  if (n >= TIPOS_PADRAO.length) return;
  await prisma.finDocTipo.createMany({
    data: TIPOS_PADRAO.map((t, i) => ({
      codigo: t.codigo, banco: t.banco, documento: t.documento, descricao: t.descricao || null,
      qtdEsperada: t.qtdEsperada || 1, multiplo: !!t.multiplo, ordem: i + 1,
    })),
    skipDuplicates: true,
  });
}

// v170 — acesso ao financeiro: master/diretoria (tudo) ou quem tem permissão operacional de contas, documentos financeiros ou NF
export const SEL_U = { id: true, nome: true, sobrenome: true, isMaster: true, setor: true, ativo: true, diretoria: true, permissoes: true, portalClienteId: true };   // v699: portal do cliente
export const PERMS_FIN = ["contasPagar", "contasReceber", "docsFinanceiros", "nfEntrada", "faturamento"];
export async function usuarioAtivoFin(id) {
  const uid = Number(id);
  if (!uid) return null;
  const u = await prisma.usuario.findUnique({ where: { id: uid }, select: SEL_U });
  return u && u.ativo ? u : null;
}
export async function usuarioMaster(id) {
  const u = await usuarioAtivoFin(id);
  if (!u) return null;
  return gerencial(u) || temAlguma(u, ...PERMS_FIN) ? u : null;
}
// painéis gerenciais (DRE, painel de previsão, matriz, DFC, alavancagem…): só master e diretoria
export async function usuarioGerencial(id) {
  const u = await usuarioAtivoFin(id);
  return u && gerencial(u) ? u : null;
}
export const negadoGerencial = () => Response.json({ error: "Dados gerenciais: só master e diretoria." }, { status: 403 });
// importação e exclusão de documentos importados: quem tem uma das permissões (master/diretoria sempre)
export async function usuarioSoMaster(id, ...perms) {
  const u = await usuarioAtivoFin(id);
  if (!u) return null;
  return podeImportar(u, ...perms) ? u : null;
}
export const soMaster = () => Response.json({ error: SO_MASTER_MSG }, { status: 403 });
export const negado = () => Response.json({ error: "Acesso restrito ao financeiro." }, { status: 403 });

export const competenciaValida = (c) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(c || ""));

// Tenta abrir o PDF. Retorna { ok, senha } ou { ok:false, precisaSenha, senhaErrada } ou { ok:false, erro }.
export async function abrirPdf(buf, senhasTentar) {
  const mod = await import("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js");
  const PDFJS = mod.default || mod;
  PDFJS.disableWorker = true;
  const tenta = async (password) => {
    try {
      const doc = await PDFJS.getDocument({ data: new Uint8Array(buf), password });
      const paginas = doc.numPages;
      let texto = "";
      for (let i = 1; i <= Math.min(3, paginas); i++) {
        const pg = await doc.getPage(i);
        const c = await pg.getTextContent();
        texto += c.items.map((x) => x.str).join(" ") + "\n";
      }
      doc.destroy();
      return { ok: true, paginas, texto };
    } catch (e) {
      if (e && e.name === "PasswordException") return { ok: false, senha: true };
      return { ok: false, erro: e?.message || "PDF inválido" };
    }
  };
  const r0 = await tenta(undefined);
  if (r0.ok) return { ok: true, senha: null, paginas: r0.paginas, texto: r0.texto };
  if (!r0.senha) return { ok: false, erro: r0.erro };
  for (const s of senhasTentar) {
    if (!s) continue;
    const r = await tenta(s);
    if (r.ok) return { ok: true, senha: s, paginas: r.paginas, texto: r.texto };
  }
  return { ok: false, precisaSenha: true };
}

// ---------- Classificação automática (pelo texto do PDF) ----------
// Texto normalizado: maiúsculo, sem acento e SEM espaços (alguns bancos espaçam letra a letra).
export const normalizarTexto = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, "");

const tem = (n, ...xs) => xs.every((x) => n.includes(x));
const algum = (n, ...xs) => xs.some((x) => n.includes(x));

// Ordem importa: regras mais específicas primeiro.
export const REGRAS_CLASSIFICACAO = [
  ["IFOOD_RECARGA",     (n) => tem(n, "RELATORIODERECARGA", "IFOODBENEFICIOS")],
  ["BRADESCO_COBRANCA", (n) => tem(n, "TITULOSPAGOSPORCONTACREDITO")],
  ["BRADESCO_FOLHA",    (n) => tem(n, "CREDITOEMCONTASALARIO")],
  ["BRADESCO_FATURA",   (n) => tem(n, "NOVACONSULTADEEXTRATO", "NUMERODOCARTAO")],
  ["BRADESCO_COMPROVANTES", (n) => tem(n, "COMPROVANTEDETRANSACAOBANCARIA", "BOLETODECOBRANCA")],   // v1485
  ["BRADESCO_EXTRATO",  (n) => tem(n, "EXTRATODE:AG:") || tem(n, "EXTRATOMENSAL/PORPERIODO")],
  ["ITAU_PAGAMENTOS",   (n) => tem(n, "CONSULTADEPAGAMENTOS,TRANSFERENCIASEPIX")],
  ["ITAU_FATURA",       (n) => tem(n, "ITAUEMPRESASMASTERCARD")],
  ["ITAU_EXTRATO",      (n) => tem(n, "LANCAMENTOSDOPERIODO", "RAZAOSOCIAL", "SALDOTOTALDISPONIVELDIA")],
  ["INTER_FATURA",      (n) => algum(n, "BANCOINTERS/A", "SUAFATURACHEGOU") && algum(n, "RESUMODAFATURA", "DESPESASDAFATURA")],
  ["INTER_EXTRATO",     (n) => tem(n, "INSTITUICAO:BANCOINTER")],
  ["C6_EXTRATO",        (n) => tem(n, "EXTRATOEXPORTADONODIA")],
  ["C6_FATURA",         (n) => algum(n, "C6BANK", "C6BUSINESS", "BANCOC6") && algum(n, "VALORDAFATURA", "PAGAMENTODEFATURA", "RESUMODAFATURA")],
  ["BB_FATURA",         (n) => algum(n, "OUROCARD", "BANCODOBRASILS/A") && tem(n, "RESUMODAFATURA")],
  ["BB_EXTRATO",        (n) => tem(n, "EXTRATODECONTACORRENTE", "MOVIMENTACAOEM")],
  ["CAIXA_FATURA",      (n) => tem(n, "CARTOESCAIXA")],
  ["CAIXA_EXTRATO",     (n) => tem(n, "PRODUTO:", "DATADEMOVIMENTO", "HISTORICO")],
];

export function classificarTexto(texto) {
  const n = normalizarTexto(texto);
  if (n.length < 30) return { codigo: null, semTexto: true };
  for (const [codigo, f] of REGRAS_CLASSIFICACAO) if (f(n)) return { codigo };
  return { codigo: null };
}

// ---------- Plano de contas + palavras-chave da base (sistema anterior) ----------
// Cria as contas que faltarem (não altera as que já existem).
export async function garantirContas() {
  const { CONTAS_BASE } = await import("@/lib/finBasePadrao");
  const existentes = new Set((await prisma.finConta.findMany({ select: { codigo: true } })).map((c) => c.codigo));
  const faltam = CONTAS_BASE.filter(([c]) => !existentes.has(c));
  if (faltam.length) {
    await prisma.finConta.createMany({ data: faltam.map(([codigo, nome, ativo]) => ({ codigo, nome, ativo: ativo !== false })), skipDuplicates: true });
  }
  const { dividirImposto } = await import("@/lib/finAjustes");
  await dividirImposto().catch(() => null);
  const { criarNort } = await import("@/lib/finAjustes");
  await criarNort().catch(() => null);
  // v826 — contas a receber de pedido de serviço em aberto → receita do serviço
  try { await (await import("@/lib/servicosReceita")).realocarReceitasServico(); } catch (e) { console.log("receita servico:", e.message); }
}

// Importa as palavras-chave do sistema anterior UMA vez (marca origem = BASE).
export async function garantirRegrasBase() {
  if (await prisma.finRegra.count({ where: { origem: "BASE" } })) return;
  await garantirContas();
  const { REGRAS_BASE, REGRAS_DESATIVADAS } = await import("@/lib/finBasePadrao");
  const contas = await prisma.finConta.findMany();
  const porCod = Object.fromEntries(contas.map((c) => [c.codigo, c]));
  const vistos = new Set();
  const data = [];
  REGRAS_BASE.split("\n").map((l) => l.trim()).filter(Boolean).forEach((l, i) => {
    const [descricao, cmp, termo, campo, banco, cod, dc] = l.split("|");
    const conta = porCod[cod];
    if (!conta || !termo) return;
    const chave = [normRegra(termo), cod, dc, banco, campo].join("|");
    if (vistos.has(chave)) return;
    vistos.add(chave);
    data.push({
      ordem: (i + 1) * 10, descricao: descricao || null,
      comparar: cmp === "T" ? "TERMINA" : "CONTEM",
      termo: termo.toUpperCase(),
      campo: campo === "H" ? "HISTORICO" : campo === "I" ? "IDENTIFICACAO" : "TODOS",
      banco: banco || null, dc: dc || null, contaId: conta.id,
      // regras genéricas demais ou apontando para conta fora do plano atual → desativadas p/ revisão
      ativo: conta.ativo && !REGRAS_DESATIVADAS.includes(termo.toUpperCase()),
      origem: "BASE", criadoPorNome: "SISTEMA ANTERIOR",
    });
  });
  await prisma.finRegra.createMany({ data });
}

// ---------- Regras (palavra-chave → conta) ----------
// normalização para comparar: maiúsculo, sem acento, só letras/números com 1 espaço
export const normRegra = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
  .replace(/[^A-Z0-9]+/g, " ").trim();

// Sugere o termo de uma regra a partir do histórico (tira datas, horas e números soltos)
export function sugerirTermo(historico) {
  return normRegra(historico)
    .replace(/\b\d{2} \d{2}( \d{2,4})?\b/g, " ")
    .replace(/\b\d+\b/g, " ")
    .replace(/\s+/g, " ").trim();
}

// Uma palavra casa se:
//  · CONTEM: aparece no início de uma palavra do texto (POSTO não pega IMPOSTO), ou — se tiver 10+ letras —
//    aparece em qualquer lugar ignorando espaços (TEDTRANSF casa com TED-TRANSF, 00360305LUCIENE com CP 00360305-LUCIENE)
//  · palavras de até 3 letras (99, VR, IOF) só casam com a palavra inteira
//  · INICIA / TERMINA / IGUAL: comparação sem espaços
function casaPalavra(alvo, alvoJunto, palavra, comparar) {
  const p = normRegra(palavra);
  if (!p) return false;
  const pj = p.replace(/ /g, "");
  if (comparar === "TERMINA") return alvoJunto.endsWith(pj);
  if (comparar === "INICIA") return alvoJunto.startsWith(pj);
  if (comparar === "IGUAL") return alvoJunto === pj;
  if (pj.length <= 3) return (" " + alvo + " ").includes(" " + p + " "); // curtas (99, VR, IOF): palavra inteira
  return (" " + alvo).includes(" " + p) || (pj.length >= 10 && alvoJunto.includes(pj));
}

export function regraCasa(r, l) {
  if (!r.ativo) return false;
  if (r.banco && r.banco !== l.banco) return false;
  const v = Number(l.valor);
  if (r.dc === "D" && !(v < 0)) return false;
  if (r.dc === "C" && !(v > 0)) return false;
  const texto = r.campo === "HISTORICO" ? l.historico : r.campo === "IDENTIFICACAO" ? (l.identificacao || "") : `${l.historico} ${l.identificacao || ""}`;
  const alvo = normRegra(texto);
  if (!alvo) return false;
  const alvoJunto = alvo.replace(/ /g, "");
  return String(r.termo || "").split(";").some((p) => casaPalavra(alvo, alvoJunto, p, r.comparar));
}

// regras já ordenadas por prioridade → a primeira que casar vence
export function acharRegra(regras, l) {
  for (const r of regras) if (regraCasa(r, l)) return r;
  return null;
}
export const regrasOrdenadas = () => prisma.finRegra.findMany({ where: { ativo: true }, orderBy: [{ ordem: "asc" }, { id: "asc" }] });

// aplica regras nos lançamentos SEM conta da competência (ou nos ids informados)
export async function aplicarRegras(competencia, ids) {
  await garantirRegrasBase();
  const regras = await regrasOrdenadas();
  if (!regras.length) return 0;
  const where = { competencia, contaId: null, desmembrado: false };
  if (ids) where.id = { in: ids };
  const ls = await prisma.finLancamento.findMany({ where });
  let n = 0;
  const usos = {};
  for (const l of ls) {
    if (/^(PAGAMENTO NÃO LOCALIZADO NO EXTRATO|DIFERENÇA ENTRE O PAGAMENTO E O DOCUMENTO) ·/.test(l.historico)) continue;   // v1457 — linhas de compensação ficam em "a identificar"
    const r = acharRegra(regras, l);
    if (!r) continue;
    await prisma.finLancamento.update({ where: { id: l.id }, data: { contaId: r.contaId, regraId: r.id, identificadoPor: "REGRA" } });
    usos[r.id] = (usos[r.id] || 0) + 1;
    n++;
  }
  for (const [id, q] of Object.entries(usos)) await prisma.finRegra.update({ where: { id: Number(id) }, data: { usos: { increment: q } } });
  return n;
}

// ---------- Processa um arquivo (PDF → lançamentos ou itens de detalhamento) ----------
export async function processarArquivo(arquivoId, { conciliarDepois = true } = {}) {
  const { lerArquivo, LEITORES, lerDetalhe, LEITORES_DETALHE } = await import("@/lib/finParse");
  const a = await prisma.finArquivo.findUnique({ where: { id: arquivoId }, include: { tipo: true } });
  if (!a || a.processado) return { ok: true, n: 0 };
  const buf = Buffer.from(a.conteudo, "base64");

  if (a.tipo.codigo === "BRADESCO_COMPROVANTES") {   // v1485 — baixa contas a pagar, crítica sem conta, identifica o extrato
    await prisma.finArquivo.update({ where: { id: a.id }, data: { processado: true } });
    const { processarComprovantesArquivo } = await import("@/lib/finComprovantesMes");
    const r = await processarComprovantesArquivo(a.id);
    return { ok: true, n: r.n || 0, comprovantes: r };
  }
  if (LEITORES_DETALHE[a.tipo.codigo]) {
    const r = await lerDetalhe(a.tipo.codigo, buf, a.senhaPdf);
    await prisma.finArquivo.update({ where: { id: a.id }, data: { processado: true, itens: r, prova: r.prova } });
    const conf = conciliarDepois ? await conciliarCompetencia(a.competencia) : null;
    const minha = conf?.find((c) => c.arquivoIds.includes(a.id));
    return { ok: true, n: r.itens.length, detalhe: true, total: r.total, conciliado: minha ? minha.ok : null, prova: r.prova };
  }
  if (!LEITORES[a.tipo.codigo]) return { ok: true, n: 0, semLeitor: true };

  const r = await lerArquivo(a.tipo.codigo, buf, a.senhaPdf);
  let linhas = r.lancamentos.map((l, i) => ({
    competencia: a.parcial ? compDoParcial(a.tipo.codigo, l.data, a.competencia) : a.competencia, arquivoId: a.id, banco: r.banco,
    data: new Date(l.data + "T00:00:00Z"), historico: String(l.historico || "").toUpperCase(),
    documento: l.documento || null, identificacao: l.identificacao ? String(l.identificacao).toUpperCase() : null,
    valor: l.valor, ordem: i,
  }));
  // v172 — parcial: o que já veio em outro extrato/fatura do mesmo documento (parcial ou mensal) não entra de novo
  let repetidas = 0, noMensal = 0;
  if (a.parcial) {
    ({ novas: linhas, repetidas, noMensal } = await filtrarRepetidos(a, linhas));
  }
  const comps = [...new Set([a.competencia, ...linhas.map((l) => l.competencia)])];
  await prisma.$transaction([
    prisma.finLancamento.deleteMany({ where: { arquivoId: a.id } }),
    prisma.finLancamento.createMany({ data: linhas }),
    prisma.finArquivo.update({ where: { id: a.id }, data: { processado: true, saldoAnterior: a.parcial ? null : r.saldoAnterior, prova: r.prova,
      linhasDoc: r.lancamentos.map((l) => ({ data: l.data, historico: String(l.historico || "").toUpperCase(), valor: Number(l.valor) })),   // v784
      ...(a.parcial && !linhas.length && noMensal ? { consolidadoEm: new Date() } : {}) } }),
  ]);
  let auto = 0;
  for (const c of comps) {
    if (conciliarDepois) await conciliarCompetencia(c);
    auto += (await aplicarRegras(c)) || 0;
  }
  return { ok: true, n: linhas.length, auto, prova: r.prova, ...(a.parcial ? { parcial: true, repetidas, noMensal } : {}) };
}

// Só refaz a prova real de um arquivo (não mexe nos lançamentos — usado para arquivos lidos antes da v50)
export async function provarArquivo(arquivoId) {
  const { lerArquivo, LEITORES, lerDetalhe, LEITORES_DETALHE } = await import("@/lib/finParse");
  const a = await prisma.finArquivo.findUnique({ where: { id: arquivoId }, include: { tipo: true } });
  if (!a) return null;
  const buf = Buffer.from(a.conteudo, "base64");
  let prova = null;
  try {
    if (LEITORES_DETALHE[a.tipo.codigo]) prova = (await lerDetalhe(a.tipo.codigo, buf, a.senhaPdf)).prova;
    else if (LEITORES[a.tipo.codigo]) prova = (await lerArquivo(a.tipo.codigo, buf, a.senhaPdf)).prova;
  } catch (e) { prova = { ok: false, checks: [], msg: "Erro ao ler: " + e.message }; }
  if (prova) await prisma.finArquivo.update({ where: { id: a.id }, data: { prova } });
  return prova;
}

// ---------- Conferência: detalhamento x consolidado do extrato ----------
const dIso = (d) => d.toISOString().slice(0, 10);
async function docsDetalhe(competencia) {
  const { LEITORES_DETALHE } = await import("@/lib/finParse");
  const arqs = await prisma.finArquivo.findMany({
    where: { competencia, processado: true, tipo: { codigo: { in: Object.keys(LEITORES_DETALHE) } } },
    select: { id: true, nome: true, itens: true, conciliacao: true, tipo: { select: { codigo: true } } },
  });
  // v1460 — relatório iFood de outra empresa (ex.: recarga da NORT subida na Meridian) não entra na DRE da Meridian
  for (const a of arqs) if (a.tipo.codigo === "IFOOD_RECARGA") await cnpjRecarga(a);
  return arqs.filter((a) => !(a.tipo.codigo === "IFOOD_RECARGA" && a.itens?.cnpjPagador && a.itens.cnpjPagador !== CNPJ_MERIDIAN))
    .map((a) => ({ arquivoId: a.id, codigo: a.tipo.codigo, nome: a.nome, r: a.itens, conciliacao: a.conciliacao }));
}
export const CNPJ_MERIDIAN = "48011287000181";
// lê o CNPJ pagador do relatório de recarga (arquivos lidos antes da v1460 não tinham) e guarda nos itens
export async function cnpjRecarga(a) {
  if (!a?.itens || a.itens.cnpjPagador !== undefined) return a?.itens?.cnpjPagador || null;
  const f = await prisma.finArquivo.findUnique({ where: { id: a.id }, select: { conteudo: true, senhaPdf: true } });
  const r = await abrirPdf(Buffer.from(f.conteudo, "base64"), f.senhaPdf ? [f.senhaPdf] : []).catch(() => null);
  const c = r?.ok ? ((String(r.texto).match(/CNPJ pagador:[\s\S]*?(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/) || [])[1] || "").replace(/\D/g, "") || null : null;
  a.itens = { ...a.itens, cnpjPagador: c };
  await prisma.finArquivo.update({ where: { id: a.id }, data: { itens: a.itens } }).catch(() => null);
  return c;
}

const mesMais = (c, n) => new Date(Date.UTC(+c.slice(0, 4), +c.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
export async function conciliarCompetencia(competencia, { puxarSeguinte = true } = {}) {
  const { montarGrupos, conciliar } = await import("@/lib/finConcilia");
  const docs = await docsDetalhe(competencia);
  // v954 — recarga iFood / fatura do mês anterior que ficou sem pagamento lá (pago no começo deste mês): tenta aqui
  const anteriores = (await docsDetalhe(mesMais(competencia, -1))).filter((d) => (d.conciliacao || []).some((c) => c.proximoMes));
  const gruposAnt = montarGrupos(anteriores).filter((g) => g.modo === "IFOOD" || g.modo === "FATURA");
  const grupos = montarGrupos(docs);
  const chaves = new Set(grupos.map((g) => g.chave));

  // 1) limpa grupos que deixaram de existir (arquivo apagado, fatura nova no grupo…)
  const det = await prisma.finLancamento.findMany({ where: { competencia, origem: "DETALHE" }, select: { id: true, grupo: true } });
  const subst = await prisma.finLancamento.findMany({ where: { competencia, substituido: true }, select: { id: true, substGrupo: true, valor: true } });
  const lancPorGrupo = {}, substPorGrupo = {};
  det.forEach((l) => (lancPorGrupo[l.grupo] = (lancPorGrupo[l.grupo] || 0) + 1));
  subst.forEach((l) => (substPorGrupo[l.substGrupo] = (substPorGrupo[l.substGrupo] || 0) + 1));
  const todos = new Set([...Object.keys(lancPorGrupo), ...Object.keys(substPorGrupo)]);
  const jaFeitos = new Set();
  for (const k of todos) {
    if (String(k).startsWith("PAGFAT|")) continue; // pagamento de fatura descartado (ver descartarPagamentosFatura)
    let valido = chaves.has(k) && lancPorGrupo[k] > 0 && substPorGrupo[k] > 0;
    // v1479 — recarga iFood só vale com débito de valor igual ao da recarga: o que entrou por aproximação é refeito
    const gk = grupos.find((g) => g.chave === k);
    if (valido && gk?.modo === "IFOOD") { const sv = subst.filter((l) => l.substGrupo === k); if (sv.length !== 1 || Math.abs(Number(sv[0].valor) - gk.total) >= 0.005) valido = false; }
    if (valido) { jaFeitos.add(k); continue; }
    await prisma.$transaction([
      prisma.finLancamento.deleteMany({ where: { competencia, origem: "DETALHE", grupo: k } }),
      prisma.finLancamento.updateMany({ where: { competencia, substGrupo: k }, data: { substituido: false, substGrupo: null } }),
    ]);
  }

  // 2) concilia o que falta
  const disp = await prisma.finLancamento.findMany({
    where: { competencia, origem: "EXTRATO", substituido: false, desmembrado: false },
    select: { id: true, banco: true, data: true, historico: true, documento: true, valor: true },
  });
  const extrato = disp.map((l) => ({ ...l, data: dIso(l.data), valor: Number(l.valor) }));
  const res0 = conciliar([...grupos, ...gruposAnt], extrato, jaFeitos);
  // o do mês anterior que bateu aqui passa a ser deste mês (regime de caixa: vale a data do pagamento)
  const vieram = gruposAnt.filter((g) => res0.some((r) => r.chave === g.chave && r.ok && r.vinculos.length));
  for (const g of vieram) {
    await prisma.finArquivo.updateMany({ where: { id: { in: g.arquivoIds } }, data: { competencia } });
    grupos.push(g);
    docs.push(...anteriores.filter((d) => g.arquivoIds.includes(d.arquivoId)));
  }
  const res = res0.filter((r) => grupos.some((g) => g.chave === r.chave));
  // recarga com data do mês seguinte lançada neste mês: também fica para o mês do pagamento
  for (const r of res) {
    const g = grupos.find((x) => x.chave === r.chave);
    if (r.ok || r.proximoMes || g?.modo !== "IFOOD" || !g.dataRef || g.dataRef.slice(0, 7) <= competencia) continue;
    const m = g.dataRef.slice(0, 7).split("-").reverse().join("/");
    Object.assign(r, { aviso: true, proximoMes: true, msg: `Recarga de ${g.dataRef.split("-").reverse().join("/")} (R$ ${Math.abs(g.total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}) é de ${m}: o detalhamento vai para ${m} quando o extrato desse mês entrar.` });
  }

  for (const r of res) {
    if (!r.ok || !r.vinculos.length) continue;
    const g = grupos.find((x) => x.chave === r.chave);
    await prisma.$transaction([
      prisma.finLancamento.createMany({
        data: r.itens.map((it, i) => ({
          competencia, arquivoId: g.arquivoIds[0], banco: it.banco, data: new Date(it.data + "T00:00:00Z"),
          historico: String(it.historico).toUpperCase(), identificacao: it.identificacao ? String(it.identificacao).toUpperCase() : null,
          valor: it.valor, origem: "DETALHE", grupo: r.chave, ordem: i,
        })),
      }),
      prisma.finLancamento.updateMany({ where: { id: { in: r.vinculos } }, data: { substituido: true, substGrupo: r.chave } }),
    ]);
  }

  // 2b) v1457 — documento enviado = despesa que aconteceu: o que não bateu com o extrato entra na DRE assim mesmo (decisão do Igor, 08/12/2026)
  //   - há pagamento desse documento no extrato com valor diferente (ex.: falta uma das faturas): troca o pagamento pelos itens
  //     e lança a diferença numa linha própria (o caixa do mês continua igual ao extrato);
  //   - não há pagamento no extrato (pago por conta cujo extrato não veio): os itens entram e uma linha "pagamento não localizado"
  //     compensa o caixa, sem conta-caixa (fica em "a identificar" até o extrato do pagador chegar e a conciliação refazer).
  {
    const { PADROES } = await import("@/lib/finConcilia");
    const usadosExt = new Set(res.flatMap((r) => r.vinculos || []));
    const r2x = (n) => Math.round(n * 100) / 100;
    // v1463 — várias faturas do mesmo cartão pagas em vários pedaços (BB: 3 faturas = 6 pagamentos no mês): se a soma de todos
    //   os pagamentos do cartão bate com a soma das faturas, todos os pagamentos dão lugar aos itens das faturas
    {
      const dd2 = (a, b) => Math.round((new Date(a + "T00:00:00Z") - new Date(b + "T00:00:00Z")) / 86400000);
      const pend = res.filter((r) => !r.ok && !r.aviso && !r.proximoMes).map((r) => grupos.find((g) => g.chave === r.chave)).filter((g) => g && g.modo === "FATURA" && g.dataRef);
      for (const cod of [...new Set(pend.map((g) => g.codigo))]) {
        const gs = pend.filter((g) => g.codigo === cod), P = PADROES[cod];
        if (!P || gs.length < 2) continue;
        const soma = r2x(gs.reduce((t, g) => t + g.total, 0));
        const refs = gs.map((g) => g.dataRef).sort();
        const pags = extrato.filter((x) => !usadosExt.has(x.id) && P.re.test(x.historico) && x.valor < 0 && dd2(x.data, refs[0]) >= P.ini - 5 && dd2(x.data, refs[refs.length - 1]) <= P.fim + 25);
        if (!pags.length || Math.abs(r2x(pags.reduce((t, x) => t + x.valor, 0)) - soma) >= 0.01) continue;
        const chaveM = `MULTI|${cod}|${competencia}`;
        const ult = pags.map((x) => x.data).sort().pop();
        const itens = gs.flatMap((g) => g.itens.map((it, i) => ({ competencia, arquivoId: g.arquivoIds[0], banco: g.bancoItens || pags[0].banco, data: new Date(ult + "T00:00:00Z"),
          historico: String(it.historico).toUpperCase(), identificacao: it.identificacao ? String(it.identificacao).toUpperCase() : null, valor: it.valor, origem: "DETALHE", grupo: chaveM, ordem: i })));
        await prisma.$transaction([
          prisma.finLancamento.createMany({ data: itens }),
          prisma.finLancamento.updateMany({ where: { id: { in: pags.map((x) => x.id) } }, data: { substituido: true, substGrupo: chaveM } }),
        ]);
        pags.forEach((x) => usadosExt.add(x.id));
        for (const g of gs) Object.assign(res.find((r) => r.chave === g.chave), { ok: true, msg: `Bateu com ${pags.length} pagamentos de ${pags[0].banco} no mês (R$ ${Math.abs(soma).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} = ${gs.length} faturas juntas).` });
      }
    }
    // v1459 — também o do mês anterior que ficou para este mês e não achou pagamento aqui (ex.: recarga de 01/11 subida em outubro)
    const antSem = res0.filter((r) => !r.ok && gruposAnt.some((g) => g.chave === r.chave) && !vieram.some((g) => g.chave === r.chave));
    for (const r of [...res, ...antSem]) {
      if (r.ok || r.aviso || r.proximoMes) continue;
      const g = grupos.find((x) => x.chave === r.chave) || gruposAnt.find((x) => x.chave === r.chave);
      if (!g || !g.itens?.length) continue;
      // v1479 — recarga iFood: o relatório sozinho não comprova o débito. Só entra na DRE quando aparecer no extrato um débito
      //   com o mesmo valor da recarga (passo 2, acima); até lá fica como crítica, sem lançamento.
      if (g.modo === "IFOOD") {
        // débito que só sai no mês seguinte (recarga de nov paga em dez): fica marcada para o próximo mês e entra lá, na data do débito
        Object.assign(r, { ok: false, aviso: true, proximoMes: true, msg: `Recarga de R$ ${Math.abs(g.total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}: aguardando no extrato um débito do iFood com o mesmo valor (neste mês ou no seguinte — se o débito for no mês seguinte, o lançamento entra lá). O relatório sozinho não gera lançamento.` });
        continue;
      }
      const P = PADROES[g.codigo];
      // v1458 — o mesmo valor já foi detalhado por outro documento (arquivo repetido, ex.: a recarga subida em out e em nov): não lança de novo
      const prox = mesMais(competencia, 1);
      const ja = await prisma.finLancamento.findFirst({ where: { competencia: { in: [competencia, prox] }, origem: "EXTRATO", substituido: true, substGrupo: { not: g.chave },
        valor: { gte: r2x(g.total) - 0.005, lte: r2x(g.total) + 0.005 } }, select: { id: true, substGrupo: true, competencia: true } });
      if (ja && !String(ja.substGrupo || "").startsWith("PAGFAT|")) {
        Object.assign(r, { ok: false, aviso: true, msg: `O mesmo valor (R$ ${Math.abs(g.total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}) já está na DRE por outro documento (${ja.competencia.split("-").reverse().join("/")}) — arquivo repetido? Não foi lançado de novo.` });
        continue;
      }
      const sinal = g.total >= 0 ? 1 : -1;
      const dd = (a, b) => Math.round((new Date(a + "T00:00:00Z") - new Date(b + "T00:00:00Z")) / 86400000);
      const cand = P && g.dataRef && g.modo !== "PAGAMENTOS" ? extrato.filter((x) => !usadosExt.has(x.id) && P.re.test(x.historico) && Math.sign(x.valor) === sinal
        && dd(x.data, g.dataRef) >= P.ini - 5 && dd(x.data, g.dataRef) <= P.fim + 25).sort((a, b) => Math.abs(a.valor - g.total) - Math.abs(b.valor - g.total)) : [];
      // só troca um pagamento que cobre o documento inteiro (o que falta é outro documento); pagamento menor não é deste documento
      const pag = cand.find((x) => Math.abs(x.valor) >= Math.abs(g.total) - 0.005) || null;
      const rot = String(g.rotulo || "").toUpperCase();
      const dataPag = pag ? pag.data : null;
      const itens = g.itens.map((it, i) => ({
        competencia, arquivoId: g.arquivoIds[0], banco: g.bancoItens || pag?.banco || it.banco || "DETALHAMENTO",
        data: new Date(((pag && (g.modo === "FATURA" || g.modo === "IFOOD" || g.modo === "COBRANCA")) ? dataPag : it.data) + "T00:00:00Z"),
        historico: String(it.historico).toUpperCase(), identificacao: it.identificacao ? String(it.identificacao).toUpperCase() : null,
        valor: it.valor, origem: "DETALHE", grupo: g.chave, ordem: i,
      }));
      if (pag) {
        usadosExt.add(pag.id);
        const dif = r2x(pag.valor - g.total);
        if (Math.abs(dif) >= 0.005) itens.push({ competencia, arquivoId: g.arquivoIds[0], banco: pag.banco, data: new Date(dataPag + "T00:00:00Z"),
          historico: `DIFERENÇA ENTRE O PAGAMENTO E O DOCUMENTO · ${rot}`.slice(0, 190), identificacao: "FALTA DOCUMENTO DESTA PARTE?", valor: dif, origem: "DETALHE", grupo: g.chave, ordem: itens.length });
        await prisma.$transaction([
          prisma.finLancamento.createMany({ data: itens }),
          prisma.finLancamento.update({ where: { id: pag.id }, data: { substituido: true, substGrupo: g.chave } }),
        ]);
        Object.assign(r, { ok: true, aviso: true, msg: `Lançado na DRE pelo documento. Pagamento de ${pag.banco} em ${dataPag.split("-").reverse().join("/")} (R$ ${Math.abs(pag.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })})${Math.abs(dif) >= 0.005 ? ` · diferença de R$ ${Math.abs(dif).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} lançada à parte (falta enviar parte do documento?)` : ""}.` });
      } else {
        const ult = g.itens.map((it) => it.data).filter(Boolean).sort().pop() || `${competencia}-01`;
        itens.push({ competencia, arquivoId: g.arquivoIds[0], banco: g.bancoItens || "DETALHAMENTO", data: new Date(ult + "T00:00:00Z"),
          historico: `PAGAMENTO NÃO LOCALIZADO NO EXTRATO · ${rot}`.slice(0, 190), identificacao: "ENVIE O EXTRATO DA CONTA PAGADORA", valor: r2x(-g.total), origem: "DETALHE", grupo: `SOLTO|${g.chave}`, ordem: itens.length });
        for (const it of itens) it.grupo = `SOLTO|${g.chave}`;
        await prisma.finLancamento.createMany({ data: itens });
        Object.assign(r, { ok: true, aviso: true, msg: `Lançado na DRE pelo documento (R$ ${Math.abs(g.total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}). O pagamento não está nos extratos do mês: a linha "pagamento não localizado" fica em a identificar até o extrato da conta pagadora chegar.` });
      }
    }
  }

  // 3) grava o resultado em cada arquivo de detalhamento
  const resultado = grupos.map((g) => {
    const r = res.find((x) => x.chave === g.chave);
    const anterior = docs.flatMap((d) => d.conciliacao || []).find((c) => c.chave === g.chave);
    return {
      chave: g.chave, rotulo: g.rotulo, codigo: g.codigo, arquivoIds: g.arquivoIds, total: g.total, dataRef: g.dataRef,
      ok: r ? r.ok : true, aviso: r?.aviso || false, proximoMes: r?.proximoMes || false,
      msg: r ? r.msg : (anterior?.ok ? anterior.msg : "Conciliado."), candidatos: r?.candidatos || [],
    };
  });
  for (const d of docs) {
    await prisma.finArquivo.update({ where: { id: d.arquivoId }, data: { conciliacao: resultado.filter((x) => x.arquivoIds.includes(d.arquivoId)) } });
  }
  await descartarPagamentosFatura(competencia);
  await aplicarRegras(competencia);
  // ficou para o mês seguinte e o extrato dele já está no sistema: confere lá agora
  if (puxarSeguinte && resultado.some((x) => x.proximoMes)) {
    const seg = mesMais(competencia, 1);
    if (await prisma.finLancamento.count({ where: { competencia: seg, origem: "EXTRATO" } })) {
      await conciliarCompetencia(seg, { puxarSeguinte: false }).catch(() => null);
      return (await docsDetalhe(competencia)).flatMap((d) => d.conciliacao || []).filter((c, i, l) => l.findIndex((x) => x.chave === c.chave) === i);
    }
  }
  return resultado;
}

// ---------- Pagamento de fatura de cartão ----------
// Se o pagamento da fatura no extrato BATE com a soma dos lançamentos do cartão no mês, ele é desconsiderado
// (as compras do cartão já estão lançadas uma a uma; manter o pagamento contaria a despesa duas vezes).
const RE_PAG_FATURA = /FATURA|CART[AÃ]O|CARTAO|CARTOES|CARD|OUROCARD|BANCO BRADESCO S\.?A|ITAU UNIBANCO|C6/i;
const ehCartao = (banco) => /^CART(Ã|A)O/i.test(banco || "");
export async function descartarPagamentosFatura(competencia) {
  const ls = await prisma.finLancamento.findMany({
    where: { competencia, desmembrado: false, OR: [{ substituido: false }, { substGrupo: { startsWith: "PAGFAT|" } }] },
    select: { id: true, banco: true, historico: true, valor: true, substituido: true, substGrupo: true },
  });
  // total de cada cartão no mês
  const tot = {};
  ls.filter((l) => ehCartao(l.banco) && !l.substituido).forEach((l) => (tot[l.banco] = (tot[l.banco] || 0) + Number(l.valor)));
  const totais = Object.entries(tot).map(([banco, v]) => [banco, Math.round(v * 100) / 100]).filter(([, v]) => v < 0);
  const usados = new Set();
  const marcar = [];
  const pagamentos = ls.filter((l) => !ehCartao(l.banco) && Number(l.valor) < 0 && RE_PAG_FATURA.test(l.historico));
  for (const p of pagamentos) {
    const v = Math.round(Number(p.valor) * 100) / 100;
    const hit = totais.find(([banco, t]) => !usados.has(banco) && Math.abs(t - v) < 0.005);
    if (hit) { usados.add(hit[0]); marcar.push([p.id, hit[0]]); }
  }
  // desfaz descartes que deixaram de bater (fatura mudou)
  const validos = new Set(marcar.map(([id]) => id));
  const desfazer = ls.filter((l) => l.substituido && String(l.substGrupo).startsWith("PAGFAT|") && !validos.has(l.id)).map((l) => l.id);
  if (desfazer.length) await prisma.finLancamento.updateMany({ where: { id: { in: desfazer } }, data: { substituido: false, substGrupo: null } });
  for (const [id, banco] of marcar) {
    const l = ls.find((x) => x.id === id);
    if (l.substituido) continue;
    await prisma.finLancamento.update({ where: { id }, data: { substituido: true, substGrupo: `PAGFAT|${banco}` } });
  }
  return marcar.length;
}

// Vínculo manual (quando não bate): troca os lançamentos escolhidos pelo detalhamento + linha de diferença
export async function forcarVinculo(competencia, chave, ids, quem) {
  const { montarGrupos } = await import("@/lib/finConcilia");
  const grupos = montarGrupos(await docsDetalhe(competencia));
  const g = grupos.find((x) => x.chave === chave);
  if (!g) throw new Error("Grupo não encontrado — recarregue a tela.");
  const linhas = await prisma.finLancamento.findMany({ where: { id: { in: ids }, competencia, substituido: false, desmembrado: false } });
  if (!linhas.length) throw new Error("Escolha ao menos um lançamento do extrato.");
  const somaLinhas = Math.round(linhas.reduce((a, l) => a + Number(l.valor), 0) * 100) / 100;
  const dif = Math.round((somaLinhas - g.total) * 100) / 100;
  const data = new Date(linhas.map((l) => dIso(l.data)).sort().pop() + "T00:00:00Z");
  const banco = g.bancoItens || linhas[0].banco;
  const itens = g.itens.map((it, i) => ({
    competencia, arquivoId: g.arquivoIds[0], banco, data: g.modo === "FOLHA" ? new Date(it.data + "T00:00:00Z") : data,
    historico: String(it.historico).toUpperCase(), identificacao: it.identificacao ? String(it.identificacao).toUpperCase() : null,
    valor: it.valor, origem: "DETALHE", grupo: chave, ordem: i,
  }));
  if (Math.abs(dif) >= 0.005) itens.push({
    competencia, arquivoId: g.arquivoIds[0], banco, data, historico: `DIFERENÇA ENTRE EXTRATO E DETALHAMENTO · ${String(g.rotulo || "").toUpperCase()}`,
    identificacao: `VÍNCULO MANUAL · ${quem}`, valor: dif, origem: "DETALHE", grupo: chave, ordem: itens.length,
  });
  await prisma.$transaction([
    prisma.finLancamento.createMany({ data: itens }),
    prisma.finLancamento.updateMany({ where: { id: { in: linhas.map((l) => l.id) } }, data: { substituido: true, substGrupo: chave } }),
  ]);
  const docs = await docsDetalhe(competencia);
  for (const d of docs) {
    if (!g.arquivoIds.includes(d.arquivoId)) continue;
    const conc = (d.conciliacao || []).map((c) => c.chave === chave ? { ...c, ok: true, aviso: false, candidatos: [],
      msg: `Vinculado manualmente por ${quem}${Math.abs(dif) >= 0.005 ? ` · diferença de R$ ${Math.abs(dif).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} lançada à parte` : ""}.` } : c);
    await prisma.finArquivo.update({ where: { id: d.arquivoId }, data: { conciliacao: conc } });
  }
  await aplicarRegras(competencia);
  return { ok: true, diferenca: dif };
}

export async function desfazerVinculo(competencia, chave) {
  await prisma.$transaction([
    prisma.finLancamento.deleteMany({ where: { competencia, origem: "DETALHE", grupo: chave } }),
    prisma.finLancamento.updateMany({ where: { competencia, substGrupo: chave }, data: { substituido: false, substGrupo: null } }),
  ]);
  return conciliarCompetencia(competencia);
}

// ---------- serialização ----------
const num = (d) => (d == null ? null : Number(d));
export const lancOut = (l) => ({
  id: l.id, banco: l.banco, data: l.data.toISOString().slice(0, 10), historico: l.historico, documento: l.documento,
  identificacao: l.identificacao, valor: num(l.valor), contaId: l.contaId, regraId: l.regraId, origem: l.origem,
  paiId: l.paiId, desmembrado: l.desmembrado, identificadoPor: l.identificadoPor, arquivoId: l.arquivoId, ordem: l.ordem,
  grupo: l.grupo, substituido: l.substituido, substGrupo: l.substGrupo, revisado: l.revisado,
});


// campos editáveis de uma palavra-chave
export const dadosRegra = (b) => {
  const d = {};
  if (b.descricao !== undefined) d.descricao = b.descricao ? String(b.descricao).trim().toUpperCase() : null;
  if (b.comparar !== undefined) d.comparar = ["CONTEM", "INICIA", "TERMINA", "IGUAL"].includes(b.comparar) ? b.comparar : "CONTEM";
  if (b.termo !== undefined) d.termo = String(b.termo).split(";").map((t) => t.trim().toUpperCase()).filter(Boolean).join(";");
  if (b.campo !== undefined) d.campo = ["TODOS", "HISTORICO", "IDENTIFICACAO"].includes(b.campo) ? b.campo : "TODOS";
  if (b.banco !== undefined) d.banco = b.banco ? String(b.banco).toUpperCase() : null;
  if (b.dc !== undefined) d.dc = b.dc === "D" || b.dc === "C" ? b.dc : null;
  if (b.contaId !== undefined) d.contaId = Number(b.contaId);
  if (b.ativo !== undefined) d.ativo = !!b.ativo;
  return d;
};


// v751 — excluir um documento financeiro (extrato, fatura, detalhamento…) tira junto TODOS os lançamentos dele
//   (e as partes desmembradas), as cópias na Contabilidade e as NFs lidas delas; a conta a pagar/receber que tinha baixa
//   por esses lançamentos continua com o status, só perde o vínculo. Refaz a conciliação dos meses afetados (DRE).
export async function excluirArquivoFin(id) {
  const n = Number(id) || 0;
  const a = await prisma.finArquivo.findUnique({ where: { id: n }, select: { id: true, competencia: true } });
  const lanc = await prisma.finLancamento.findMany({ where: { arquivoId: n }, select: { id: true, competencia: true } });
  const partes = lanc.length ? await prisma.finLancamento.findMany({ where: { paiId: { in: lanc.map((l) => l.id) } }, select: { id: true, competencia: true } }) : [];
  const ids = [...lanc, ...partes].map((l) => l.id);
  const comps = new Set([...lanc, ...partes].map((l) => l.competencia).concat(a ? [a.competencia] : []));
  if (ids.length) {
    await prisma.finTitulo.updateMany({ where: { lancamentoId: { in: ids } }, data: { lancamentoId: null } }).catch(() => null);
    await prisma.finLancamento.deleteMany({ where: { id: { in: ids } } });
  }
  const copias = await prisma.finContabDoc.findMany({ where: { arquivoId: n }, select: { id: true } }).catch(() => []);
  if (copias.length) {
    await prisma.finNfSaida.deleteMany({ where: { docId: { in: copias.map((c) => c.id) } } }).catch(() => null);
    await prisma.finContabDoc.deleteMany({ where: { arquivoId: n } }).catch(() => null);
  }
  if (a) await prisma.finArquivo.delete({ where: { id: n } }).catch(() => null);
  await limparLancamentosOrfaos().catch(() => null);
  for (const c of comps) await conciliarCompetencia(c).catch(() => null);
  return { ok: true, lancamentos: ids.length };
}
// lançamentos de documento que não existe mais (arquivo apagado sem levar os lançamentos) saem
export async function limparLancamentosOrfaos() {
  const r = await prisma.$executeRawUnsafe(`DELETE FROM "FinLancamento" l WHERE l."arquivoId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "FinArquivo" a WHERE a."id" = l."arquivoId")`);
  await prisma.$executeRawUnsafe(`DELETE FROM "FinLancamento" l WHERE l."paiId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "FinLancamento" p WHERE p."id" = l."paiId")`);
  return r;
}
