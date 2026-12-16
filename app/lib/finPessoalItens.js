// v1683 — conta de PAGAMENTO DE PESSOAL lançada no total (ex.: férias coletivas estimadas, 13º, rescisões, salário da Matriz):
//   ganha um lançamento interno por colaborador, que somam o total da conta.
//   Cada conta-caixa do rateio (setor) é dividida entre os colaboradores ativos do setor, na proporção do salário da Matriz.
//   Os valores são estimados: dá para ajustar cada um na conta (Conta da semana/folha). A FOPAG substitui os não pagos.
import { prisma } from "@/lib/prisma";
import { CONTA_DEPTO } from "@/lib/finMatrizRec";
import { calcularMatriz } from "@/lib/matriz";

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
export const CONTAS_PESSOAL = new Set([...Object.values(CONTA_DEPTO).filter((c) => c !== "2126000"), "2155000"]);   // setores + NORT (folha e adiantamento); pró-labore é por sócio

export async function detalharPessoal(tituloId, quem = "SISTEMA", { forcar = false, valor = null, rateio = null } = {}) {
  // v1691 — refazer do zero com o valor e o rateio originais (forcar + valor/rateio)
  if (forcar && Number(valor) > 0 && Array.isArray(rateio) && rateio.length) {
    await prisma.finSemanaItem.deleteMany({ where: { tituloId: Number(tituloId), pago: false, grupo: "PESSOAL" } });
    await prisma.finTitulo.update({ where: { id: Number(tituloId) }, data: { valor: r2(valor), rateio: rateio.map((x) => ({ contaId: Number(x.contaId), pct: Number(x.pct) })) } });
  }
  const t = await prisma.finTitulo.findUnique({ where: { id: Number(tituloId) } });
  if (!t || t.tipo !== "PAGAR") return { error: "Conta não encontrada." };
  if (t.status !== "ABERTO") return { error: "Só conta em aberto." };
  const ja = await prisma.finSemanaItem.count({ where: { tituloId: t.id } });
  if (ja && !forcar) return { error: "A conta já tem lançamentos internos." };
  const rat = Array.isArray(t.rateio) ? t.rateio : [];
  const contas = await prisma.finConta.findMany({ where: { id: { in: rat.map((r) => Number(r.contaId)).filter(Boolean) } }, select: { id: true, codigo: true } });
  const cod = Object.fromEntries(contas.map((c) => [c.id, c.codigo]));
  if (!rat.length || rat.some((r) => !CONTAS_PESSOAL.has(cod[r.contaId]))) return { error: "O rateio não é só de contas de pessoal." };
  const m = await prisma.finMatriz.findFirst({ where: { oficial: true } });
  if (!m?.dados) return { error: "Matriz oficial não encontrada." };
  const calc = calcularMatriz(m.dados);
  const contaDe = (p) => (p.depto === "NORT" ? (/ADIANT/i.test(t.titulo) ? "2155000" : "2154000") : CONTA_DEPTO[p.depto] || "2128200");
  const pessoas = calc.pessoas.filter((p) => p.ativo !== false && !p.demissao && Number(p.c?.F) > 0 && p.regime !== "DIRETOR" && p.regime !== "ESTAGIO" && p.depto !== "DIR");   // CLT
  const fichas = await prisma.rhFuncionario.findMany({ where: { pessoaId: { in: pessoas.map((p) => p.id) } }, select: { pessoaId: true, nomeCompleto: true, dados: true } }).catch(() => []);
  const fi = Object.fromEntries(fichas.map((f) => [f.pessoaId, f]));
  // valor de cada conta do rateio (o último fecha o total)
  const total = r2(t.valor);
  let acc = 0;
  const partes = rat.map((r, k) => { const v = k === rat.length - 1 ? r2(total - acc) : r2(total * Number(r.pct) / 100); acc = r2(acc + v); return { contaId: Number(r.contaId), codigo: cod[r.contaId], valor: v }; });
  const novos = [];
  for (const pt of partes) {
    if (pt.valor <= 0) continue;
    const ps = pessoas.filter((p) => contaDe(p) === pt.codigo);
    if (!ps.length) return { error: `Sem colaborador ativo na Matriz para a conta ${pt.codigo}.` };
    const base = ps.reduce((s, p) => s + Number(p.c.F), 0);
    let a2 = 0;
    ps.forEach((p, k) => {
      const v = k === ps.length - 1 ? r2(pt.valor - a2) : r2(pt.valor * Number(p.c.F) / base); a2 = r2(a2 + v);
      const d = fi[p.id]?.dados && typeof fi[p.id].dados === "object" ? fi[p.id].dados : {};
      novos.push({ tituloId: t.id, grupo: "PESSOAL", prestadorId: null, nome: semAcento(fi[p.id]?.nomeCompleto || p.nome), /* v1687 — nome completo (casa com o recibo) */ chavePix: String(d.pix || "").trim(), setor: p.depto || "ADM", contaId: pt.contaId,
        valor: v, linhas: [], descricao: `${String(t.titulo).toUpperCase().slice(0, 120)} · ESTIMADO PELO SALÁRIO (CONFIRA O VALOR)`, observacao: d.pix ? null : "SEM CHAVE PIX NO CADASTRO DO RH", criadoPorNome: quem });
    });
  }
  if (forcar) await prisma.finSemanaItem.deleteMany({ where: { tituloId: t.id, pago: false, grupo: "PESSOAL" } });
  for (const d of novos) await prisma.finSemanaItem.create({ data: d });
  const { recalcular } = await import("@/lib/finSemana");
  const rc = await recalcular(t.id);
  if (t.previsao) await prisma.finTitulo.update({ where: { id: t.id }, data: { previsao: true } });   // conta estimada continua previsão
  const rec = await descontarRecibosFerias(t.id).catch((e) => ({ erro: e.message }));
  return { ok: true, colaboradores: novos.length, total: rc.total, comRecibo: rec?.tirados || 0, cancelada: !!rec?.cancelada };
}

// contas de pessoal em aberto sem lançamento interno: detalha sozinho (ao abrir as contas a pagar, no máximo a cada 10 min)
let _ult = 0;
export async function detalharPessoalPendentes() {
  if (Date.now() - _ult < 10 * 60e3) return { feitos: 0 };
  _ult = Date.now();
  const contas = await prisma.finConta.findMany({ where: { codigo: { in: [...CONTAS_PESSOAL] } }, select: { id: true } });
  const ids = new Set(contas.map((c) => c.id));
  const desde = new Date(Date.now() - 45 * 86400e3);
  const ts = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", status: "ABERTO", vencimento: { gte: desde }, valor: { gt: 0 }, semanaItens: { none: {} }, NOT: { chaveImport: { startsWith: "SEMANA|" } } }, select: { id: true, rateio: true, parceiro: true } });
  let feitos = 0;
  for (const t of ts) {
    const r = Array.isArray(t.rateio) ? t.rateio : [];
    if (!r.length || !r.every((x) => ids.has(Number(x.contaId)))) continue;
    if (!/FUNCION|COLABORAD|FOLHA|PESSOAL|EQUIPE/i.test(String(t.parceiro || ""))) continue;   // conta de uma pessoa só (estágio, rescisão) não divide
    const x = await detalharPessoal(t.id, "SISTEMA").catch((e) => ({ error: e.message }));
    if (x.ok) feitos++;
  }
  await descontarRecibosFerias().catch((e) => console.log("férias estimadas × recibos:", e.message));   // v1687
  return { feitos };
}

// v1687 — FÉRIAS: quem já tem o recibo lançado (conta "PAGAMENTO DE FÉRIAS" do RH, um lançamento por pessoa)
//   sai da conta estimada; a estimada fica só com quem ainda não tem recibo. Sem ninguém, a estimada é cancelada.
const toks = (n) => semAcento(n).split(" ").filter((w) => w.length > 1);
function casaNome(est, reais) {
  const e = semAcento(est);
  const ex = reais.filter((r) => semAcento(r) === e);
  if (ex.length) return ex[0];
  // v1690 — erro de digitação (REZENDE × RESENDE): até 2 letras de diferença no nome inteiro
  const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
  const qs = reais.filter((r) => e.length >= 10 && lev(semAcento(r), e) <= 2);
  if (qs.length === 1) return qs[0];
  // só o primeiro nome (cadastro sem nome completo) não casa: pode ser outra pessoa com o mesmo nome
  const te = toks(est);
  if (te.length < 2) return null;
  const c = reais.filter((r) => { const tr = toks(r); return tr[0] === te[0] && te.every((w) => tr.includes(w)); });
  return c.length === 1 ? c[0] : null;
}
export async function descontarRecibosFerias(soTituloId = null) {
  const ests = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", status: "ABERTO", ...(soTituloId ? { id: Number(soTituloId) } : {}), titulo: { contains: "FÉRIAS", mode: "insensitive" }, semanaItens: { some: { grupo: "PESSOAL" } } },
    select: { id: true, vencimento: true, observacao: true, semanaItens: { where: { grupo: "PESSOAL" }, select: { id: true, nome: true, pago: true } } } });
  let tirados = 0, cancelada = false;
  for (const t of ests) {
    const ini = new Date(t.vencimento.getTime() - 30 * 86400e3), fim = new Date(t.vencimento.getTime() + 30 * 86400e3);
    const reais = await prisma.finSemanaItem.findMany({ where: { grupo: "FERIAS", tituloId: { not: t.id }, titulo: { status: { not: "CANCELADO" }, vencimento: { gte: ini, lte: fim } } }, select: { nome: true, tituloId: true } });
    if (!reais.length) continue;
    // v1711 — os recibos da contabilidade definem QUEM recebe férias e QUANTO: com recibos no período,
    //   a conta estimada sai inteira (quem não tem recibo não tirou/confirmou férias)
    if (!t.semanaItens.some((i) => i.pago)) {
      const ids0 = [...new Set(reais.map((r) => r.tituloId))].map((x) => `#${x}`).join(", ");
      await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", observacao: [t.observacao, `SUBSTITUÍDA PELOS RECIBOS DE FÉRIAS (${ids0}): SÓ RECEBE QUEM TEM RECIBO`].filter(Boolean).join(" · ").slice(0, 1000) } });
      tirados += t.semanaItens.length; cancelada = true;
      continue;
    }
    const nomes = reais.map((r) => r.nome);
    const tira = t.semanaItens.filter((i) => !i.pago && casaNome(i.nome, nomes));
    if (!tira.length) continue;
    await prisma.finSemanaItem.deleteMany({ where: { id: { in: tira.map((i) => i.id) } } });
    tirados += tira.length;
    const resta = await prisma.finSemanaItem.count({ where: { tituloId: t.id } });
    const ids = [...new Set(reais.map((r) => r.tituloId))].map((x) => `#${x}`).join(", ");
    if (!resta) {
      await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "CANCELADO", observacao: [t.observacao, `SUBSTITUÍDA PELOS RECIBOS DE FÉRIAS (${ids})`].filter(Boolean).join(" · ").slice(0, 1000) } });
      cancelada = true;
    } else {
      const { recalcular } = await import("@/lib/finSemana");
      await recalcular(t.id);
      await prisma.finTitulo.update({ where: { id: t.id }, data: { observacao: [t.observacao, `${tira.length} COLABORADOR(ES) SAÍRAM: JÁ TÊM O RECIBO DE FÉRIAS (${ids})`].filter(Boolean).join(" · ").slice(0, 1000) } });
    }
  }
  return { tirados, cancelada };
}
