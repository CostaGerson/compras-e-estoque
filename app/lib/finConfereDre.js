// v784 — conferência do documento com a DRE do mês (pedido do Igor, 11/11/2026):
//   todo lançamento que aparece no documento (extrato, fatura, cobrança, folha…) tem de aparecer nos lançamentos do mês
//   que formam a DRE, com o mesmo valor e o sinal certo (crédito +, débito −).
//   Extrato: cada linha do PDF tem de estar entre os lançamentos do arquivo. Se foi trocada pelo detalhamento
//   (substituída) ou desmembrada, conta pelo que a substituiu (as partes têm de somar o valor).
//   Detalhamento: cada item tem de estar entre os lançamentos de detalhe do mês (só entra depois de conciliado com o extrato).
import { prisma } from "@/lib/prisma";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d || "").slice(0, 10));
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

async function linhasDoDocumento(a) {
  const { lerArquivo, LEITORES, LEITORES_DETALHE } = await import("@/lib/finParse");
  if (LEITORES_DETALHE[a.tipo.codigo]) return { detalhe: true, linhas: (a.itens?.itens || []).map((i) => ({ data: i.data, historico: norm(i.historico), valor: r2(i.valor) })) };
  if (!LEITORES[a.tipo.codigo]) return null;
  if (Array.isArray(a.linhasDoc)) return { detalhe: false, linhas: a.linhasDoc };
  // arquivo lido antes da v784: lê o PDF uma vez e guarda
  const full = await prisma.finArquivo.findUnique({ where: { id: a.id }, select: { conteudo: true, senhaPdf: true } });
  const r = await lerArquivo(a.tipo.codigo, Buffer.from(full.conteudo, "base64"), full.senhaPdf);
  const linhas = r.lancamentos.map((l) => ({ data: l.data, historico: String(l.historico || "").toUpperCase(), valor: Number(l.valor) }));
  await prisma.finArquivo.update({ where: { id: a.id }, data: { linhasDoc: linhas } }).catch(() => null);
  return { detalhe: false, linhas };
}

const mesSeg = (c) => { const [y, m] = c.split("-").map(Number); return `${String(m === 12 ? 1 : m + 1).padStart(2, "0")}/${m === 12 ? y + 1 : y}`; };
export async function conferirComDre(arquivoId) {
  const a = await prisma.finArquivo.findUnique({ where: { id: Number(arquivoId) }, select: { id: true, competencia: true, processado: true, parcial: true, itens: true, linhasDoc: true, conciliacao: true, tipo: { select: { codigo: true } } } });
  if (!a || !a.processado) return null;
  if (a.tipo.codigo === "IFOOD_RECARGA") {   // v1460 — recarga de outra empresa: não é da DRE da Meridian
    const { cnpjRecarga, CNPJ_MERIDIAN } = await import("@/lib/fin");
    const c = await cnpjRecarga(a);
    if (c && c !== CNPJ_MERIDIAN) return { ok: null, msg: `Recarga de outra empresa (CNPJ pagador ${c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}${c === "55116246000115" ? " · NORT" : ""}) — não entra na DRE da Meridian.`, total: 0, faltando: [], sinal: [] };
  }
  let doc;
  try { doc = await linhasDoDocumento(a); } catch (e) { return { ok: false, msg: `Não consegui reler o documento: ${e.message}`, faltando: [], sinal: [] }; }
  if (!doc) return null;
  if (!doc.linhas.length) return { ok: null, msg: "Documento sem lançamentos.", total: 0, faltando: [], sinal: [] };

  let pool;
  if (!doc.detalhe) {
    const ls = await prisma.finLancamento.findMany({ where: { arquivoId: a.id, origem: "EXTRATO" }, select: { id: true, data: true, valor: true, substituido: true, desmembrado: true } });
    const desm = ls.filter((l) => l.desmembrado).map((l) => l.id);
    const partes = desm.length ? await prisma.finLancamento.findMany({ where: { paiId: { in: desm } }, select: { paiId: true, valor: true } }) : [];
    const somaPartes = {}; for (const p of partes) somaPartes[p.paiId] = r2((somaPartes[p.paiId] || 0) + Number(p.valor));
    pool = ls.map((l) => ({ data: iso(l.data), valor: r2(l.valor), ok: !l.desmembrado || Math.abs((somaPartes[l.id] ?? 0) - r2(l.valor)) < 0.01, usado: false }));
  } else {
    // v1458 — o que só caiu no extrato do mês seguinte (boletos do último dia, recarga do dia 1º) é detalhado lá: conta também
    const [y, m] = a.competencia.split("-").map(Number); const prox = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}`;
    const ls = await prisma.finLancamento.findMany({ where: { competencia: { in: [a.competencia, prox] }, origem: "DETALHE" }, select: { data: true, valor: true, historico: true, desmembrado: true } });
    pool = ls.map((l) => ({ data: iso(l.data), valor: r2(l.valor), historico: norm(l.historico), ok: true, usado: false }));
    // pagamentos do Itaú que já aparecem um a um no extrato (não há consolidado para trocar)
    if (a.tipo.codigo === "ITAU_PAGAMENTOS") {
      const ex = await prisma.finLancamento.findMany({ where: { competencia: a.competencia, origem: "EXTRATO", substituido: false, desmembrado: false }, select: { data: true, valor: true, historico: true } });
      pool.push(...ex.map((l) => ({ data: iso(l.data), valor: r2(l.valor), historico: norm(l.historico), ok: true, usado: false })));
    }
  }
  const faltando = [], sinal = [], partesErradas = [];
  for (const l of doc.linhas) {
    const v = r2(l.valor), d = iso(l.data);
    const achar = (f) => pool.find((p) => !p.usado && f(p));
    let p = doc.detalhe
      ? achar((p) => p.valor === v && p.historico === l.historico) || achar((p) => p.valor === v)
      : achar((p) => p.data === d && p.valor === v) || achar((p) => p.valor === v);
    if (p) { p.usado = true; if (!p.ok) partesErradas.push({ data: d, historico: l.historico, valor: v }); continue; }
    p = doc.detalhe ? achar((p) => p.valor === -v) : achar((p) => p.data === d && p.valor === -v) || achar((p) => p.valor === -v);
    if (p) { p.usado = true; sinal.push({ data: d, historico: l.historico, valor: v }); continue; }
    faltando.push({ data: d, historico: l.historico, valor: v });
  }
  // v1461 — o que o banco só creditou/debitou no mês seguinte (boleto pago no último dia, recarga do dia 1º) não é divergência:
  //   entra na identificação e na DRE do mês em que o dinheiro entrou/saiu, quando o extrato desse mês for importado
  const datasProx = new Set((Array.isArray(a.conciliacao) ? a.conciliacao : []).filter((c) => !c.ok && c.aviso && c.dataRef).map((c) => c.dataRef));
  const aguardando = doc.detalhe ? faltando.filter((f) => datasProx.has(iso(f.data))) : [];
  if (aguardando.length) { const fora = new Set(aguardando); faltando.splice(0, faltando.length, ...faltando.filter((f) => !fora.has(f))); }
  const ok = !faltando.length && !sinal.length && !partesErradas.length;
  const brl = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const ex = (l) => `${iso(l.data).split("-").reverse().join("/")} ${l.historico} ${brl(l.valor)}`;
  const msg = ok ? `Os ${doc.linhas.length} lançamentos do documento estão na DRE do mês com o sinal certo.`
    : [faltando.length && `${faltando.length} fora da DRE${doc.detalhe ? " (detalhamento ainda não conciliado com o extrato?)" : ""}: ${faltando.slice(0, 5).map(ex).join("; ")}${faltando.length > 5 ? "…" : ""}`,
      sinal.length && `${sinal.length} com o sinal trocado: ${sinal.slice(0, 5).map(ex).join("; ")}${sinal.length > 5 ? "…" : ""}`,
      partesErradas.length && `${partesErradas.length} desmembrado(s) cujas partes não somam o valor: ${partesErradas.slice(0, 3).map(ex).join("; ")}`].filter(Boolean).join(" · ");
  const prox = mesSeg(a.competencia);
  const msgAg = aguardando.length ? `${aguardando.length} entra(m) na identificação e na DRE de ${prox} — o banco creditou/debitou só no mês seguinte (${aguardando.slice(0, 3).map(ex).join("; ")}).` : "";
  return { ok, total: doc.linhas.length, faltando, sinal, partesErradas, aguardando, msg: ok && msgAg ? `${msg} ${msgAg}`.replace(`Os ${doc.linhas.length} lançamentos`, `Os ${doc.linhas.length - aguardando.length} lançamentos`) : [msg, msgAg].filter(Boolean).join(" · ") };
}
