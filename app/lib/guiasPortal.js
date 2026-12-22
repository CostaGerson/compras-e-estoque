// v1736 — rotina diária: guias do portal da contabilidade × previsão de tributos do contas a pagar.
//   · uma vez por dia (a partir das 7h) entra no portal, lê o que é novo em Fiscal › APURACOES (apuração 09/2026 em diante)
//   · corrige valor e vencimento da conta do mês para o apurado pela contabilidade, anexa as guias e registra crítica por guia
//     quando difere do que o ERP calculou
//   · IRPJ/CSLL trimestral, retidos e ISSQN: conta própria (usa a que já existir com o mesmo valor ou a mesma guia)
//   · PARCELAMENTOS (negociação) e guias da folha não são tocados
import { prisma } from "@/lib/prisma";
import { hashB64, jaImportados } from "@/lib/finHash";
import { APURACAO_INICIAL, pastaGuia, lerGuia, destinoGuia, guiasVigentes, textoCritica, trocarCritica, mesBR, brl, r2 } from "@/lib/guiasFiscais";
import { pontoAtivo } from "@/lib/onvioCodigo";
import { entrar, listarDocumentos, lerCfg, gravarCfg, infoOnvio, ErroPortal } from "@/lib/onvio";

const K = "PORTAL|ONVIO|DOCS";
const dataUTC = (s) => new Date(`${s}T00:00:00Z`);
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const dBR = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");

async function lerReg() { const r = await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null); try { return JSON.parse(r?.valor || "{}"); } catch { return {}; } }
async function gravarReg(v) { const valor = JSON.stringify(v); await prisma.finConfig.upsert({ where: { chave: K }, create: { chave: K, valor }, update: { valor } }); }

// texto do PDF; guia impressa como imagem → OCR
export async function linhasGuia(buf) {
  const { textoDoc } = await import("@/lib/finDocumentos");
  let L = []; try { L = await textoDoc(buf); } catch { L = []; }
  if (L.join("").length >= 80) return L;
  const { execFile } = await import("child_process"), { promisify } = await import("util");
  const { mkdtemp, writeFile, rm } = await import("fs/promises"), { tmpdir } = await import("os"), { join } = await import("path");
  const run = promisify(execFile), dir = await mkdtemp(join(tmpdir(), "guia-"));
  try {
    await writeFile(join(dir, "g.pdf"), buf);
    await run("pdftoppm", ["-r", "200", "-png", "-f", "1", "-l", "1", "-singlefile", join(dir, "g.pdf"), join(dir, "p")], { timeout: 60000 });
    const { stdout } = await run("tesseract", [join(dir, "p.png"), "-", "-l", "por", "--psm", "4"], { maxBuffer: 8 * 1048576, timeout: 90000 });
    return stdout.split("\n").map((l) => l.trim()).filter(Boolean);
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => null); }
}

async function contaDaGuia(dest, vig, hashes) {
  if (dest.tipo === "PREVISAO") {
    const rec = await prisma.finRecorrencia.findFirst({ where: { chaveOrigem: dest.chave }, select: { id: true } });
    const t = rec && await prisma.finTitulo.findFirst({ where: { recorrenciaId: rec.id, competencia: dest.comp } });
    return t && t.status !== "CANCELADO" ? t : null;
  }
  const chave = `GUIA|${dest.grupo}`;
  let t = await prisma.finTitulo.findFirst({ where: { chaveImport: chave, status: { not: "CANCELADO" } } });
  if (t) return t;
  const ja = Object.values(await jaImportados(hashes))[0];   // a mesma guia já anexada à mão
  if (ja) return prisma.finTitulo.findUnique({ where: { id: ja.tituloId } });
  const total = r2(vig.reduce((a, x) => a + x.guia.valor, 0)), v = dataUTC(vig[0].guia.vencimento), D = 86400000;
  const iguais = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", valor: total, status: { not: "CANCELADO" }, recorrenciaId: null, chaveImport: null, vencimento: { gte: new Date(+v - 12 * D), lte: new Date(+v + 12 * D) } } });
  t = iguais.filter((x) => /RECEITA|FAZENDA|PREFEITURA|TRIBUT|DARF|ISS|IRPJ/.test(`${x.parceiro} ${x.titulo}`.toUpperCase()));
  return t.length === 1 ? t[0] : null;
}

// aplica um grupo (ex.: ESTADUAL|2026-11): soma das guias vigentes → conta do mês. bufs = { idDoc: Buffer } dos arquivos novos
export async function aplicarGrupo(docs, bufs, quem) {
  const dest = docs[0].dest;
  const vig = guiasVigentes(docs), ruins = vig.filter((x) => !x.guia.ok);
  const hashes = docs.map((d) => d.hash);
  const { calculoImposto } = await import("@/lib/finImpostosVendas");
  const calc = dest.tipo === "PREVISAO" ? await calculoImposto(dest.chave, dest.apuracao) : null;
  const total = r2(vig.reduce((a, x) => a + x.guia.valor, 0));
  const venc = vig.map((x) => x.guia.vencimento).filter(Boolean).sort()[0] || null;
  let t = await contaDaGuia(dest, vig.filter((x) => x.guia.vencimento), hashes);
  const obsG = vig.map((x) => `${x.guia.descricao} R$ ${brl(x.guia.valor)}${x.guia.linha ? ` (${x.guia.linha})` : ""}`).join(" · ");
  const r = { grupo: dest.grupo, apuracao: dest.apuracao, total, guias: vig.length, calculado: calc?.valor ?? null, critica: null };

  if (!t) {
    if (ruins.length) return { ...r, situacao: "CONFERIR", critica: ruins.map((x) => `${x.nome}: ${x.guia.motivo}`).join(" · ") };
    const conta = await prisma.finConta.findFirst({ where: { codigo: "2115110" }, select: { id: true } });
    const rec = dest.tipo === "PREVISAO" ? await prisma.finRecorrencia.findFirst({ where: { chaveOrigem: dest.chave } }) : null;
    r.critica = textoCritica({ apuracao: dest.apuracao, calc, guias: vig, chave: dest.chave });
    t = await prisma.finTitulo.create({ data: {
      tipo: "PAGAR", titulo: rec?.titulo || dest.titulo, parceiro: rec?.parceiro || dest.parceiro, valor: total, vencimento: dataUTC(venc), competencia: rec ? dest.comp : venc.slice(0, 7),
      status: "ABERTO", previsao: false, rateio: rec?.rateio || (conta ? [{ contaId: conta.id, pct: 100 }] : []), forma: "MANUAL", formaPagamento: "BOLETO", chaveImport: `GUIA|${dest.grupo}`,
      ...(rec && !(await prisma.finTitulo.findFirst({ where: { recorrenciaId: rec.id, competencia: dest.comp } })) ? { recorrenciaId: rec.id, valorConfirmado: true, pontual: true } : {}),
      observacao: `GUIA DA CONTABILIDADE (PORTAL ONVIO), APURAÇÃO ${mesBR(dest.apuracao)}: ${obsG}`.slice(0, 1000), critica: trocarCritica(null, r.critica), criadoPorNome: quem,
    } });
    r.situacao = "CRIADA";
  } else {
    const antes = r2(t.valor), igual = Math.abs(antes - total) < 0.01;
    if (ruins.length) {
      r.situacao = "CONFERIR"; r.critica = `apuração ${mesBR(dest.apuracao)} — valor não corrigido: ${ruins.map((x) => `${x.nome}: ${x.guia.motivo}`).join(" · ")}`;
      await prisma.finTitulo.update({ where: { id: t.id }, data: { critica: trocarCritica(t.critica, r.critica) } });
    } else if (t.status === "ABERTO") {
      // já estava com o valor da contabilidade (lançado à mão): só confirma
      r.critica = igual ? null : textoCritica({ apuracao: dest.apuracao, calc: calc || (dest.tipo === "AVULSA" ? { valor: antes, txt: "valor lançado" } : null), guias: vig, chave: dest.chave });
      r.situacao = igual ? "CONFERE" : "CORRIGIDA";
      const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      let alteracoes = Array.isArray(t.alteracoes) ? t.alteracoes : [];
      if (!igual) alteracoes = [...alteracoes, { campo: "valor", texto: `Valor alterado de R$ ${brl(antes)} para R$ ${brl(total)} pelas guias da contabilidade em ${hoje}`, em: new Date().toISOString(), por: quem, manual: false }];
      const vAnt = iso(t.vencimento);
      if (!igual && venc && venc !== vAnt) alteracoes = [...alteracoes, { campo: "vencimento", texto: `Vencimento alterado de ${dBR(vAnt)} para ${dBR(venc)} pelas guias da contabilidade em ${hoje}`, em: new Date().toISOString(), por: quem, manual: false }];
      await prisma.finTitulo.update({ where: { id: t.id }, data: {
        valor: total, previsao: false, valorConfirmado: true, pontual: true, atualizadoPorNome: quem, alteracoes, critica: trocarCritica(t.critica, r.critica),
        ...(!igual && venc ? { vencimento: dataUTC(venc), ...(venc !== vAnt && !t.vencimentoOriginal ? { vencimentoOriginal: t.vencimento } : {}) } : {}),
        observacao: `${String(t.observacao || "").replace(/ ?·? ?GUIAS DA CONTABILIDADE \(.*$/s, "").replace(/ATUALIZE COM A GUIA DA CONTABILIDADE\.?/g, "").trim()} · GUIAS DA CONTABILIDADE (PORTAL ONVIO), APURAÇÃO ${mesBR(dest.apuracao)}: ${obsG}`.slice(0, 1000),
      } });
    } else if (t.status === "PAGO") {
      const pago = r2(t.valorPago ?? t.valor);
      r.critica = textoCritica({ apuracao: dest.apuracao, calc: { valor: total, txt: "" }, guias: vig, chave: dest.chave, pago });
      r.situacao = r.critica ? "PAGA_DIFERENTE" : "PAGA_CONFERE";
      if (r.critica) await prisma.finTitulo.update({ where: { id: t.id }, data: { critica: trocarCritica(t.critica, r.critica) } });
    } else r.situacao = t.status;
    r.antes = antes;
  }
  r.tituloId = t.id; r.titulo = t.titulo;
  // anexa as guias novas (o mesmo arquivo não entra duas vezes)
  const ja = await jaImportados(hashes);
  for (const d of docs) if (bufs[d.id] && !ja[d.hash]) {
    await prisma.finTituloAnexo.create({ data: { tituloId: t.id, nome: d.nome, mime: "application/pdf", tamanho: bufs[d.id].length, conteudo: bufs[d.id].toString("base64"), hash: d.hash, criadoPorNome: quem } });
  }
  return r;
}

// novos = [{ id, nome, path, criado, buf }] → lê, agrupa e aplica
export async function processarGuias(novos, quem) {
  const reg = await lerReg(), bufs = {}, grupos = new Set(), res = [], fora = [];
  const hashesReg = new Set(Object.values(reg).map((d) => d.hash).filter(Boolean));
  for (const n of novos) {
    const hash = hashB64(n.buf.toString("base64"));
    if (hashesReg.has(hash)) { if (!reg[n.id]) reg[n.id] = { nome: n.nome, path: n.path, criado: n.criado, hash: null, tipo: "REPETIDA" }; continue; }
    hashesReg.add(hash);
    let guia = null, erro = null;
    try { guia = lerGuia(await linhasGuia(n.buf)); } catch (e) { erro = e.message; }
    const pasta = pastaGuia(n.path || "");
    const dest = destinoGuia(guia, pasta);
    const base = { id: n.id, nome: n.nome, path: n.path || "", criado: n.criado, hash };
    if (!guia) {
      // com cara de guia no nome e sem leitura → avisa; demonstrativo, livro e relatório só ficam registrados
      const pareceGuia = /\b(DARF|DAE|GUIA|DAS|DRAM|ISSQN PR)/i.test(n.nome.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
      reg[n.id] = { ...base, tipo: pareceGuia ? "NAO_LIDA" : "OUTRO", erro };
      if (pareceGuia) fora.push({ nome: n.nome, situacao: "NAO_LIDA", motivo: erro || "não reconheci o modelo da guia" });
    } else if (!dest || !dest.grupo) { reg[n.id] = { ...base, tipo: dest?.tipo || "SEM_DESTINO", guia }; if (!dest) fora.push({ nome: n.nome, situacao: "NAO_LIDA", motivo: "mês de apuração não lido" }); }
    else if (dest.apuracao < APURACAO_INICIAL) reg[n.id] = { ...base, tipo: "NEGOCIADA", guia };
    else { reg[n.id] = { ...base, tipo: "GUIA", guia, dest }; bufs[n.id] = n.buf; grupos.add(dest.grupo); }
  }
  for (const g of [...grupos].sort()) {
    const docs = Object.values(reg).filter((d) => d.dest?.grupo === g);
    try { const r = await aplicarGrupo(docs, bufs, quem); res.push(r); for (const d of docs) { reg[d.id].tituloId = r.tituloId || null; reg[d.id].resultado = r.situacao; } }
    catch (e) { for (const d of docs) if (bufs[d.id]) delete reg[d.id]; fora.push({ nome: g, situacao: "ERRO", motivo: e.message }); }   // tenta de novo na próxima
  }
  await gravarReg(reg);
  return { grupos: res, fora };
}

// v1738 — boletos de honorários (Financeiro › Boleto) → conta CONTABILIDADE do mês
export async function processarBoletos(novos, quem) {
  const { lerBoletoHonorarios, aplicarBoletoHonorarios, INICIO_BOLETOS } = await import("@/lib/honorarios");
  const reg = await lerReg(), res = [];
  for (const n of novos) {
    const hash = hashB64(n.buf.toString("base64"));
    const base = { id: n.id, nome: n.nome, path: n.path || "", criado: n.criado, hash };
    try {
      const b = lerBoletoHonorarios(await linhasGuia(n.buf));
      if (!b) { reg[n.id] = { ...base, tipo: "NAO_LIDA" }; res.push({ grupo: n.nome, situacao: "NAO_LIDA", titulo: n.nome, total: 0 }); continue; }
      const guia = { esfera: "HONORÁRIOS", descricao: b.itens.map((i) => i.descricao).join(" + ") || "HONORÁRIOS", valor: b.valor, vencimento: b.vencimento, apuracao: null };
      if (b.vencimento < INICIO_BOLETOS) { reg[n.id] = { ...base, tipo: "ANTIGO" }; continue; }
      const r = await aplicarBoletoHonorarios({ nome: n.nome, buf: n.buf, boleto: b }, quem);
      reg[n.id] = { ...base, tipo: "BOLETO", guia, tituloId: r.tituloId || null, resultado: r.situacao };
      res.push({ grupo: "HONORARIOS", ...r });
    } catch (e) { res.push({ grupo: n.nome, titulo: n.nome, total: 0, situacao: `erro: ${e.message}` }); }
  }
  await gravarReg(reg);
  return res;
}

let rodando = false;
export async function sincronizarPortal({ quem = "PORTAL DA CONTABILIDADE", codigo, automatico = false } = {}) {
  if (rodando) throw new Error("A leitura do portal já está em andamento.");
  rodando = true;
  const em = new Date().toISOString();
  try {
    const api = await entrar({ codigo });
    const docs = await listarDocumentos(api, `${APURACAO_INICIAL}-01`);
    const reg = await lerReg();
    const novos = docs.filter((d) => {
      const p = pastaGuia(d.path);
      return p && p.apuracao >= APURACAO_INICIAL && !/PARCELAMENTO/.test(p.esfera) && ["ESTADUAL", "FEDERAL", "MUNICIPAL"].includes(p.esfera) && (!reg[d.id] || reg[d.id].tipo === "NAO_LIDA") && /\.pdf$/i.test(d.nome);
    }).slice(0, 60);
    const { ehBoletoHonorarios, INICIO_BOLETOS } = await import("@/lib/honorarios");
    const bols = [];
    for (const d of docs.filter((x) => ehBoletoHonorarios(x) && !reg[x.id] && (!x.vencimento || x.vencimento >= INICIO_BOLETOS))) bols.push({ ...d, buf: await api.arquivo(d.pasta, d.id) });
    const lidos = [];
    for (const d of novos) lidos.push({ ...d, buf: await api.arquivo(d.pasta, d.id) });
    const antesNaoLida = new Set(Object.values(reg).filter((x) => x.tipo === "NAO_LIDA").map((x) => x.nome));
    if (antesNaoLida.size) { const g = { ...reg }; for (const d of novos) if (g[d.id]?.tipo === "NAO_LIDA") delete g[d.id]; await gravarReg(g); }
    const r = await processarGuias(lidos, quem);
    r.grupos.push(...(await processarBoletos(bols, quem)));
    const ultimo = { em, ok: true, documentos: docs.length, novos: lidos.length + bols.length, grupos: r.grupos, fora: r.fora };
    const c = await gravarCfg({ situacao: "OK", mensagem: null, tentativas: null, ultimaOk: em, ultimo, diaOk: new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) });
    await avisar(r, antesNaoLida);
    return c.ultimo;
  } catch (e) {
    const antes = await lerCfg();
    const situacao = e.situacao || "ERRO", msg = e.message;
    await gravarCfg({ situacao, mensagem: msg, ultimo: { em, ok: false, erro: msg } });
    // v1742 — com o e-mail ligado, o código chega sozinho: só avisa se em 10 minutos o login não andou
    const espera = situacao === "CODIGO" && !codigo && pontoAtivo(antes);
    if (espera) setTimeout(async () => { const c = await lerCfg(); if (c.situacao === "CODIGO" && c.ultimo?.em === em) await avisarTexto("Portal da contabilidade (Onvio): o código do e-mail não chegou em 10 minutos. Abra Financeiro › Portais e senhas › Onvio e clique em Ler agora."); }, 10 * 60e3);
    else if ((automatico || antes.situacao !== situacao) && situacao !== "SEM_ACESSO" && (!codigo || automatico)) await avisarTexto(`Portal da contabilidade (Onvio): não consegui entrar — ${msg}. Abra Financeiro › Portais e senhas › Onvio.`);
    throw e;
  } finally { rodando = false; }
}

async function avisarTexto(t) { try { const { notificarFinanceiro } = await import("@/lib/rh"); await notificarFinanceiro(t); } catch (e) { console.error("[v1736] aviso:", e.message); } }
async function avisar(r, jaAvisadas = new Set()) {
  const L = [];
  for (const g of r.grupos) {
    if (["CONFERE", "PAGA_CONFERE"].includes(g.situacao)) continue;
    const nome = { CORRIGIDA: "corrigida", CRIADA: "conta criada", CONFERIR: "conferir", PAGA_DIFERENTE: "paga com valor diferente" }[g.situacao] || g.situacao;
    L.push(`• ${g.titulo || g.grupo}${!g.apuracao || String(g.titulo).includes(mesBR(g.apuracao)) ? "" : `, apuração ${mesBR(g.apuracao)}`}: R$ ${brl(g.total)}${g.antes != null && Math.abs(g.antes - g.total) > 0.01 ? `, estava R$ ${brl(g.antes)}` : ""} — ${nome}`);
  }
  for (const f of r.fora) if (!jaAvisadas.has(f.nome)) L.push(`• ${f.nome}: ${f.motivo}`);
  if (L.length) await avisarTexto(`Novidades no portal da contabilidade:\n${L.join("\n")}`);
}

export async function painelPortal() {
  const reg = await lerReg();
  const docs = Object.values(reg).filter((d) => d.guia || d.tipo === "NAO_LIDA").sort((a, b) => String(b.criado).localeCompare(String(a.criado)))
    .map((d) => ({ id: d.id, nome: d.nome, criado: d.criado, tipo: d.tipo, apuracao: d.dest?.apuracao || d.guia?.apuracao || null, esfera: d.guia?.esfera || null, descricao: d.guia?.descricao || null, valor: d.guia?.valor ?? null, vencimento: d.guia?.vencimento || null, tituloId: d.tituloId || null, resultado: d.resultado || null }));
  const ids = [...new Set(docs.map((d) => d.tituloId).filter(Boolean))];
  const ts = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } }, select: { id: true, titulo: true, valor: true, vencimento: true, status: true, critica: true } }) : [];
  return { ...(await infoOnvio()), docs, contas: Object.fromEntries(ts.map((t) => [t.id, { ...t, valor: Number(t.valor), vencimento: iso(t.vencimento) }])) };
}

// de hora em hora confere se a leitura do dia já foi feita (a partir das 7h); erro passageiro: até 3 tentativas no dia.
// senha recusada, código ou CAPTCHA: não insiste (para não bloquear a conta) até alguém agir na tela
export function agendarPortal() {
  const rodar = async () => {
    try {
      const c = await lerCfg();
      if (!c.senha || ["SENHA", "CAPTCHA", "MFA"].includes(c.situacao) || (c.situacao === "CODIGO" && !pontoAtivo(c))) return;   // v1742 — com o e-mail ligado, o código não trava a rotina
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
      const dia = `${p.year}-${p.month}-${p.day}`;
      if (Number(p.hour) < 7 || c.diaOk === dia) return;
      const tent = c.tentativas?.dia === dia ? c.tentativas.n : 0;
      if (tent >= 3) return;
      await gravarCfg({ tentativas: { dia, n: tent + 1 } });
      const r = await sincronizarPortal();
      console.log(`[v1736] portal da contabilidade: ${r.novos} documento(s) novo(s)`);
    } catch (e) { console.error("[v1736] portal:", e.message); }
  };
  setTimeout(rodar, 4 * 60 * 1000); setInterval(rodar, 60 * 60 * 1000);
}
export { ErroPortal };
