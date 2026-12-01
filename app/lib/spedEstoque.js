// v1251 — estoque de produção para o Bloco K (K200), tratando facção e silk como PRODUÇÃO INTERNA (decisão do Igor, 01/12/2026:
//   as remessas para facção vão sem nota, então tudo fica como estoque próprio em poder da Meridian, IND_EST 0).
//   · 03 Produto em processo: itens das OPs dos pedidos em andamento que já saíram para corte (corte, personalização, costura/facção, expedição).
//   · 04 Produto acabado: peças concluídas no PCP e ainda não faturadas + peças prontas em estoque (Peças prontas: Reserva Fábrica, Loja, Mercado Livre).
//   Quantidade em peças (PC). Os custos (Bloco H) entram quando o Igor informar.
import { prisma } from "@/lib/prisma";
import { faseDe } from "@/lib/producaoGestao";
import { ncmPeloNome } from "@/lib/nfePedido";

const PROCESSO = ["CORTE", "PERSONALIZACAO", "COSTURA", "EXPEDICAO"];
const sem = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const cod = (pref, s) => `${pref}${sem(s).replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "")}`.slice(0, 60);
const num = (v) => Number(v) || 0;

export async function estoqueProducao({ depositos = ["SEDE", "LOJA", "ML"] } = {}) {
  const avisos = [];
  const proc = new Map(), acab = new Map();
  const soma = (m, c, descr, qtd, origem) => {
    if (!(qtd > 0)) return;
    const x = m.get(c) || { cod: c, descr, qtd: 0, origens: new Set(), ncm: ncmPeloNome(descr)?.ncm || "" };
    x.qtd += qtd; x.origens.add(origem); m.set(c, x);
  };
  const ps = await prisma.pedidoVenda.findMany({ where: { status: "ANDAMENTO" }, select: { numero: true, cliente: true, cronoItens: true, nfsFaturadas: true, semNota: true, tipoPedido: true } });
  let semNota = 0;
  for (const p of ps) {
    if (p.tipoPedido === "SERVIÇO") continue;   // serviço (silk em peça do cliente) não é estoque da Meridian
    const ci = (Array.isArray(p.cronoItens) ? p.cronoItens : []).filter((i) => !i.complemento && num(i.pecas ?? i.qtd) > 0);
    if (!ci.length) continue;
    if (p.semNota) { semNota++; continue; }
    const fat = (Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).reduce((a, n) => a + num(n.pecas), 0);
    const concl = ci.filter((i) => faseDe(i.situacao, i.etapa) === "CONCLUIDO");
    const totConcl = concl.reduce((a, i) => a + num(i.pecas ?? i.qtd), 0);
    const livres = Math.max(0, totConcl - fat), fr = totConcl ? livres / totConcl : 0;
    for (const i of ci) {
      const f = faseDe(i.situacao, i.etapa), q = num(i.pecas ?? i.qtd), nome = i.produto || i.itemCode || "PECA";
      if (PROCESSO.includes(f)) soma(proc, cod("PP-", nome), `${nome} (EM PROCESSO)`, q, p.numero);
      else if (f === "CONCLUIDO" && fr > 0) soma(acab, cod("PA-", nome), nome, Math.round(q * fr), p.numero);
    }
  }
  if (semNota) avisos.push(`${semNota} pedido(s) marcado(s) "sem nota" ficaram fora do estoque escriturado.`);
  // peças prontas em estoque (sistema da NORT: Reserva Fábrica = SEDE, Loja, Mercado Livre)
  const its = await prisma.nortItem.findMany({ where: { ativo: true }, select: { id: true, nome: true, saldoSede: true, saldoLoja: true, saldoMl: true } }).catch(() => []);
  let pp = 0;
  for (const it of its) {
    const q = (depositos.includes("SEDE") ? num(it.saldoSede) : 0) + (depositos.includes("LOJA") ? num(it.saldoLoja) : 0) + (depositos.includes("ML") ? num(it.saldoMl) : 0);
    if (q > 0) { soma(acab, cod("PA-", it.nome), it.nome, q, "PEÇAS PRONTAS"); pp++; }
  }
  const lista = (m) => [...m.values()].map((x) => ({ ...x, qtd: Math.round(x.qtd), origens: [...x.origens] })).filter((x) => x.qtd > 0).sort((a, b) => a.cod.localeCompare(b.cod));
  const processo = lista(proc), acabado = lista(acab);
  const semNcm = [...processo, ...acabado].filter((x) => !x.ncm).length;
  if (semNcm) avisos.push(`${semNcm} item(ns) de produto sem classe de NCM reconhecida pelo nome: NCM provisório 61091000 (camiseta). Ajuste o nome ou a classe em Dados › Tributário.`);
  return { processo, acabado, pecasProntas: pp, avisos };
}
