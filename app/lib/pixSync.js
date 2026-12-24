// v1762 — troca de PIX vale na hora: do cadastro para tudo o que está em aberto no contas a pagar.
// Fontes: prestador (freelancer/terceirizado), fornecedor, vendedor e ficha do RH. Pago ou já mandado ao banco não muda.
import { prisma } from "@/lib/prisma";
import { normPix, mesmoPix, pixValido, copiaCola } from "@/lib/pixChave";

const semAc = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const so = (s) => String(s || "").replace(/\D/g, "");
const PREVISAO = "PREVISÃO";   // prestador interno das previsões do PCP: cada linha traz o PIX da facção dela
const semAviso = (o) => String(o || "").split(" · ").filter((x) => !/^SEM (CHAVE )?PIX\b/i.test(x)).join(" · ") || null;

async function trocarItens(its, pix) {
  let n = 0;
  for (const x of its) {
    if (x.pgtoBanco || x.pago || String(x.chavePix || "") === pix) continue;
    await prisma.finSemanaItem.update({ where: { id: x.id }, data: { chavePix: pix, observacao: semAviso(x.observacao) } }); n++;
  }
  return n;
}
const SEL = { id: true, nome: true, chavePix: true, pago: true, pgtoBanco: true, observacao: true };

// prestador → lançamentos da semana em aberto (id vazio = todos)
export async function pixDoPrestador(id) {
  const ps = await prisma.prestador.findMany({ where: { ...(id ? { id: Number(id) } : {}), NOT: { nome: PREVISAO } }, select: { id: true, nome: true, documento: true, chavePix: true } });
  let n = 0;
  for (const p of ps) {
    if (!pixValido(p.chavePix)) continue;
    const pix = normPix(p.chavePix);
    n += await trocarItens(await prisma.finSemanaItem.findMany({ where: { prestadorId: p.id, pago: false }, select: SEL }), pix);
    if (id) { await memoriaPix([p.nome], pix); }
    if (id) n += await pixNasContas({ nomes: [p.nome], documento: p.documento, pix });
  }
  return n;
}

// contas a pagar comuns em aberto do favorecido (pelo nome ou CPF/CNPJ). Copia e cola é de uma cobrança só: não troca. Boleto continua boleto.
export async function pixNasContas({ nomes, documento, pix }) {
  if (!pixValido(pix) || copiaCola(pix)) return 0;
  const chave = normPix(pix), ns = [...new Set((nomes || []).map((x) => String(x || "").trim()).filter(Boolean))], doc = so(documento);
  if (!ns.length && doc.length < 11) return 0;
  const ts = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", status: "ABERTO", OR: [...ns.map((n) => ({ parceiro: { equals: n, mode: "insensitive" } })), ...(doc.length >= 11 ? [{ documento: doc }] : [])] },
    select: { id: true, chavePix: true, formaPagamento: true, pgtoBanco: true } });
  const ids = ts.filter((t) => !t.pgtoBanco && !copiaCola(t.chavePix) && (t.chavePix || t.formaPagamento === "PIX") && String(t.chavePix || "") !== chave).map((t) => t.id);
  return ids.length ? (await prisma.finTitulo.updateMany({ where: { id: { in: ids } }, data: { chavePix: chave } })).count : 0;
}

// a chave nova também entra na memória do financeiro (é ela que preenche a próxima conta)
export async function memoriaPix(nomes, pix) {
  if (!pixValido(pix) || copiaCola(pix)) return;
  for (const n of new Set((nomes || []).map((x) => String(x || "").trim().toUpperCase()).filter(Boolean))) {
    const k = `PIX|${n}`; await prisma.finConfig.upsert({ where: { chave: k }, create: { chave: k, valor: normPix(pix) }, update: { valor: normPix(pix) } }).catch(() => null);
  }
}
export async function pixDoFornecedor(id) {
  const f = await prisma.fornecedor.findUnique({ where: { id: Number(id) }, select: { nome: true, nomeFantasia: true, razaoSocial: true, chavePix: true, cnpjs: { select: { cnpj: true } } } });
  if (!f || !pixValido(f.chavePix)) return 0;
  const nomes = [f.nome, f.nomeFantasia, f.razaoSocial];
  await memoriaPix(nomes, f.chavePix);
  let n = await pixNasContas({ nomes, pix: f.chavePix });
  for (const c of f.cnpjs) n += await pixNasContas({ nomes: [], documento: c.cnpj, pix: f.chavePix });
  return n;
}
export async function pixDoVendedor(id) {
  const v = await prisma.vendedor.findUnique({ where: { id: Number(id) }, select: { nome: true, documento: true, pixChave: true } });
  if (!v || !pixValido(v.pixChave)) return 0;
  await memoriaPix([v.nome], v.pixChave);
  return pixNasContas({ nomes: [v.nome], documento: v.documento, pix: v.pixChave });
}

// ficha do RH → folha, adiantamento, férias e contas de pessoal em aberto. pessoaId vazio = todos, mas aí só preenche o que falta ou está inválido
export async function pixDoRh(pessoaId) {
  const [fichas, m] = await Promise.all([prisma.rhFuncionario.findMany({ select: { pessoaId: true, nomeCompleto: true, dados: true } }), prisma.finMatriz.findFirst({ where: { oficial: true }, select: { dados: true } })]);
  const matriz = Object.fromEntries((m?.dados?.pessoal || []).map((p) => [p.id, p.nome]));
  const ps = fichas.map((f) => ({ id: f.pessoaId, pix: f.dados && typeof f.dados === "object" ? f.dados.pix : "", nomes: [f.nomeCompleto, matriz[f.pessoaId]].map(semAc).filter(Boolean) }));
  const its = await prisma.finSemanaItem.findMany({ where: { pago: false, prestadorId: null, grupo: { in: ["FOLHA", "ADIANTAMENTO", "FERIAS", "PESSOAL"] } }, select: SEL });
  let n = 0;
  for (const it of its) {
    const nome = semAc(it.nome), pal = nome.split(" ");
    let c = ps.filter((p) => p.nomes.includes(nome));
    if (!c.length) c = ps.filter((p) => p.nomes.some((x) => { const w = x.split(" "); return w.length > 1 && w.every((y) => pal.includes(y)); }));
    if (c.length !== 1 || (pessoaId && c[0].id !== pessoaId) || !pixValido(c[0].pix)) continue;   // nome repetido: não arrisco
    if (!pessoaId && pixValido(it.chavePix)) continue;
    n += await trocarItens([it], normPix(c[0].pix));
  }
  return n;
}

// conferência geral: ao subir e de hora em hora (o que escapou de alguma tela é acertado aqui)
export async function conferirPix() {
  const a = await pixDoPrestador(null), b = await pixDoRh(null);
  if (a + b) console.log(`[v1762] PIX: ${a} de prestador(es) e ${b} do RH acertados no contas a pagar`);
  return { prestadores: a, rh: b };
}
export function agendarConferenciaPix() {
  if (globalThis.__conferePix) return;
  globalThis.__conferePix = true;
  const f = () => conferirPix().catch((e) => console.error("[v1762] PIX:", e.message));
  setTimeout(f, 60 * 1000); setInterval(f, 60 * 60 * 1000);
}
export { mesmoPix };
