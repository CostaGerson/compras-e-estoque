// v1816 — comprovantes de pagamento para o RH (calendário de obrigações e "demais comprovantes")
// O comprovante continua anexado na conta a pagar, com o nome que o financeiro usa. Aqui ele ganha um nome explicativo ao abrir ou baixar.
import { prisma } from "@/lib/prisma";
import { CONTA_DEPTO } from "@/lib/finMatrizRec";

const N = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const r2 = (v) => Math.round(Number(v || 0) * 100) / 100;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dNome = (d) => (d ? d.split("-").reverse().join("-") : "");
const mesNome = (c, n = 0) => { const [a, m] = c.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7).split("-").reverse().join("-"); };

// retorno do banco (.ret) é arquivo técnico: não vale como comprovante
export const ehRetorno = (a) => /^RETORNO\b/i.test(a.nome || "") || /\.ret$/i.test(a.nome || "");
export const ehComprovanteAnexo = (a) => !ehRetorno(a) && a.tipo !== "ABATIMENTO" && a.tipo !== "fatura"
  && (a.tipo === "comprovante" || /^MULTIPAG\b/i.test(a.nome || "") || (/\bCOMPROV(ANTE)?S?\b/.test(N(a.nome).replace(/_/g, " ")) && !/ENDERECO|RESIDENCIA/.test(N(a.nome))));

// "COMPROVANTE PIX 18-12-2026 FULANO DE TAL.jpg" → data e favorecido
const partes = (nome) => { const m = String(nome || "").match(/(\d{2})-(\d{2})-(\d{4})\s+(.+?)\.[a-z0-9]+$/i); return m ? { data: `${m[3]}-${m[2]}-${m[1]}`, quem: m[4].trim() } : { data: null, quem: null }; };
const palavras = (t) => N(t).split(/[^A-Z0-9]+/).filter((w) => w.length >= 3 && !["DOS", "DAS", "DES"].includes(w));
// mesma pessoa, mesmo com o nome reduzido ou cortado pelo banco
export function mesmaPessoa(a, b) {
  const pa = palavras(a), pb = palavras(b);
  if (!pa.length || !pb.length || pa[0] !== pb[0]) return false;
  const ig = (w, x) => w === x || (w.length >= 4 && x.startsWith(w)) || (x.length >= 4 && w.startsWith(x));
  return pa.every((w) => pb.some((x) => ig(w, x))) || pb.every((w) => pa.some((x) => ig(w, x)));
}

// do que se trata, em palavras
function assunto(t, cat) {
  const c = t.competencia, tit = String(t.titulo || "").replace(/^NORT - /i, "").toUpperCase();
  const rec = !!t.recorrenciaId;
  if (cat === "FOLHA") return `SALÁRIO DE ${mesNome(c, -1)}`;
  if (cat === "ADIANTAMENTO") return `ADIANTAMENTO SALARIAL DE ${mesNome(c)}`;
  if (cat === "DECIMO13") return tit.replace(/\s*—\s*/g, " ") + ` ${c.slice(0, 4)}`;
  if ((cat === "INSS" || cat === "FGTS") && rec) return `${cat} DE ${mesNome(c, -1)}`;
  if (cat === "IFOOD" && rec) return `RECARGA IFOOD DE ${mesNome(c)}`;
  if (cat === "COLAB") return `COLAB+ IFOOD DE ${mesNome(c)}`;
  if (cat === "CONSRH") return `CONSULTORIA RH DE ${mesNome(c, -1)}`;
  if (cat === "ESTAGIO") return `${tit} DE ${mesNome(c, -1)}`;
  return tit;
}
const limpo = (s) => String(s).replace(/(\d{2})\/(\d{2,4})/g, "$1-$2").replace(/(\d{2})\/(\d{2})/g, "$1-$2").replace(/[\\/:*?"<>|#]/g, " ").replace(/\s*·\s*/g, " ").replace(/\s+/g, " ").trim();
export function nomeExplicativo({ t, cat, anexo, item, ordem, de }) {
  const p = partes(anexo.nome), empresa = /^NORT\b/i.test(t.titulo) ? "NORT" : "MERIDIAN", ass = assunto(t, cat);
  const ext = (String(anexo.nome).match(/\.([a-z0-9]+)$/i) || [])[1] || "pdf";
  const pessoa = item?.nome || (!cat && t.parceiro && !palavras(t.parceiro).every((w) => palavras(ass).includes(w)) ? t.parceiro : null);
  const data = p.data || iso(item?.dataPagamento || t.dataPagamento);
  const valor = item ? Number(item.valor) : de > 1 ? null : Number(t.valorPago ?? t.valor);
  return limpo(["COMPROVANTE", ass, pessoa, empresa, valor ? `R$ ${brl(valor)}` : null, data ? `PAGO ${dNome(data)}` : null, de > 1 ? `${ordem} de ${de}` : null].filter(Boolean).join(" - ")).slice(0, 180) + `.${ext.toLowerCase()}`;
}

const SEL_T = { id: true, titulo: true, parceiro: true, valor: true, valorPago: true, status: true, dataPagamento: true, competencia: true, recorrenciaId: true };
const SEL_A = { id: true, tituloId: true, nome: true, tipo: true, tamanho: true, semanaItemId: true, criadoPorNome: true, createdAt: true };

// cada conta: anexos separados, quem já tem comprovante e quem falta
export async function lerContas(ids, catDe = () => null) {
  const l = [...new Set(ids)].filter(Boolean);
  if (!l.length) return {};
  const [ts, anx, itens] = await Promise.all([
    prisma.finTitulo.findMany({ where: { id: { in: l }, status: { not: "CANCELADO" } }, select: SEL_T }),
    prisma.finTituloAnexo.findMany({ where: { tituloId: { in: l } }, orderBy: { createdAt: "asc" }, select: SEL_A }),
    prisma.finSemanaItem.findMany({ where: { tituloId: { in: l } }, select: { id: true, tituloId: true, nome: true, valor: true, pago: true, dataPagamento: true } }),
  ]);
  const out = {};
  for (const t of ts) {
    const cat = catDe(t), its = itens.filter((i) => i.tituloId === t.id && Number(i.valor) > 0);
    const meus = anx.filter((a) => a.tituloId === t.id), comps = meus.filter(ehComprovanteAnexo), com = new Set();
    // a mesma pessoa pode ter mais de um lançamento (baixa parcial): cada comprovante fica com um que ainda não tem
    const donos = comps.map((a) => {
      const q = partes(a.nome).quem;
      const cand = its.filter((i) => a.semanaItemId === i.id || (!a.semanaItemId && q && mesmaPessoa(q, i.nome)));
      const i = cand.find((x) => !com.has(x.id)) || cand[0] || null;
      if (i) com.add(i.id);
      return i;
    });
    const soltos = comps.filter((_, k) => !donos[k]).length;
    // sem pessoas, ou um comprovante só para a folha inteira: vale para a conta toda
    const porPessoa = its.length > 0 && !(soltos > 0 && !com.size);
    const total = porPessoa ? its.length : 1, feitos = porPessoa ? com.size : comps.length ? 1 : 0;
    let k = 0;
    out[t.id] = {
      id: t.id, titulo: t.titulo, valor: r2(t.valor), pago: t.status === "PAGO", dataPagamento: iso(t.dataPagamento), total, feitos: t.status === "PAGO" || porPessoa ? feitos : 0,
      faltam: porPessoa ? its.filter((i) => !com.has(i.id)).map((i) => i.nome) : [],
      comprovantes: comps.map((a, n) => ({ id: a.id, tituloId: t.id, nome: nomeExplicativo({ t, cat, anexo: a, item: donos[n], ordem: donos[n] ? 1 : ++k, de: donos[n] ? 1 : soltos }), original: a.nome, tamanho: a.tamanho, createdAt: a.createdAt })),
      retornos: meus.filter(ehRetorno).map((a) => a.id), abatimentos: meus.filter((a) => a.tipo === "ABATIMENTO").map((a) => a.id),
    };
  }
  return out;
}

// situação da linha: o verde é só de quem tem o comprovante de tudo
export function situacaoObrigacao(i, contas) {
  const cs = contas.filter((c) => c.valor > 0 || c.comprovantes.length);
  const total = cs.reduce((s, c) => s + c.total, 0), feitos = cs.reduce((s, c) => s + c.feitos, 0);
  if (total > 0 && feitos >= total) return { situacao: "COMPROVANTE", total, feitos };
  if (feitos > 0) return { situacao: "PARCIAL", total, feitos };
  if (cs.length && cs.every((c) => c.pago)) return { situacao: "PAGO", total, feitos };
  return { situacao: i.feito ? "ENVIADO" : i.status, total, feitos };
}

// contas-caixa de pessoal (sem pró-labore): o que é pago aqui interessa ao RH
const CODIGOS_RH = [...Object.values(CONTA_DEPTO).filter((c) => c !== "2126000"), "2155000", "2113400", "2113700", "2128100", "2128300", "2156000", "2157000", "2115120"];
const SOCIOS = /PRO.?LABORE|\bSOCIOS?\b|DISTRIBUI|FREELANC|TERCEIRIZ/;
// pagos no mês, ligados ao RH, que não são de nenhuma obrigação do calendário
export async function demaisComprovantes(comp, ehObrigacao) {
  const ini = new Date(`${comp}-01T00:00:00Z`), fim = new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth() + 1, 0));
  const [ts, contas, envs, procs] = await Promise.all([
    prisma.finTitulo.findMany({ where: { tipo: "PAGAR", status: "PAGO", dataPagamento: { gte: ini, lte: fim } }, select: { ...SEL_T, forma: true, rateio: true, chaveImport: true }, orderBy: [{ dataPagamento: "desc" }, { id: "desc" }] }),
    prisma.finConta.findMany({ where: { codigo: { in: CODIGOS_RH } }, select: { id: true } }),
    prisma.rhEnvio.findMany({ where: { tituloId: { not: null } }, select: { tituloId: true } }),
    prisma.rhProcesso.findMany({ where: { tipo: "DESLIGAMENTO" }, select: { trctTituloId: true, fgtsTituloId: true, guias: true } }).catch(() => []),
  ]);
  const cx = new Set(contas.map((c) => c.id));
  const doRh = new Set([...envs.map((e) => e.tituloId), ...procs.flatMap((p) => [p.trctTituloId, p.fgtsTituloId, ...(Array.isArray(p.guias) ? p.guias.map((g) => g.tituloId) : [])])].filter(Boolean));
  const l = ts.filter((t) => !SOCIOS.test(N(`${t.titulo} ${t.parceiro}`)) && !String(t.chaveImport || "").startsWith("SEMANA|")
    && (t.forma === "RH" || doRh.has(t.id) || (Array.isArray(t.rateio) ? t.rateio : []).filter((x) => cx.has(Number(x.contaId))).reduce((s, x) => s + Number(x.pct || 0), 0) >= 50) && !ehObrigacao(t));
  const lidas = await lerContas(l.map((t) => t.id));
  return l.map((t) => ({ ...lidas[t.id], parceiro: t.parceiro, empresa: /^NORT\b/i.test(t.titulo) ? "NORT" : "MERIDIAN" })).filter((c) => c.comprovantes?.length)
    .map(({ retornos, abatimentos, ...c }) => c);
}
