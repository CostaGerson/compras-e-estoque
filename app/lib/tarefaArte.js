// v1470 — tarefa de arte de personalização ↔ personalizações do item do pedido.
//   Ao gerar (ou, para as antigas, na varredura a cada 5 min) a tarefa DESENVOLVIMENTO DE ARTE / ARTES DE DTF·SUBLIMAÇÃO
//   e as APROVAÇÕES dela, o sistema lê as aplicações dos itens do pedido (método + local: SILK PEITO ESQ., BORDADO COSTAS…),
//   grava a lista na tarefa (campo arte), escreve no fim da descrição e marca cada arquivo com a arte a que ele se refere
//   (pelo nome do arquivo quando dá; quem anexou corrige na própria tarefa). Artes e layouts usa essa marcação no nome da arte.
import { prisma } from "@/lib/prisma";
import { nums, curto, tituloOrigem, metodosDoTitulo, pontuar, itensDosPedidos } from "@/lib/artesClassificar";

const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
export const ehTarefaArte = (t) => !!t && !t.layout && !/^(CRIA[ÇC][ÃA]O|APROVA[ÇC][ÃA]O) DE LAYOUT/i.test(t.titulo || "")
  && /DESENVOLVIMENTO DE ARTE|\bARTES? DE (DTF|SUBLIMA|SILK|SERIGRAF|BORDAD|PERSONALIZA)/.test(sem(tituloOrigem(t.titulo))) && nums(t.titulo).length > 0;
const MARCA = "🎨 ARTES DESTA DEMANDA";

// aplicações da demanda: itens dos pedidos do título, filtradas pelo método da demanda e pelo "ITEM n"
export function listaAplicacoes(titulo, itens) {
  const orig = tituloOrigem(titulo);
  const mets = metodosDoTitulo(orig);
  const mItem = sem(orig).match(/·\s*ITEM\s+(\d+)\b/);
  const seqDe = {}, base = [];
  for (const it of itens) { const k = (seqDe[it.numero] = (seqDe[it.numero] ?? 0) + 1); if (!mItem || k === Number(mItem[1])) base.push({ it, seq: k }); }
  const todas = base.flatMap(({ it, seq }) => (Array.isArray(it.aplicacoes) ? it.aplicacoes : []).filter((a) => a && a.metodo).map((a, k) => ({ it, seq, a, k })));
  // v1472 — método da demanda que o pedido não registra: lista vazia (não troca pelo método do pedido); a descrição avisa
  const filtradas = mets.size ? todas.filter((x) => mets.has(x.a.metodo)) : todas;
  const desc = (it) => [it.codigo, it.descricao].filter(Boolean).join(" ").trim();
  return filtradas.map(({ it, seq, a, k }) => ({ id: `${it.id}|${a.uid || k}`, ppItemId: it.id, numero: it.numero, seq, metodo: a.metodo, local: a.local || null,
    curto: curto(a), rotulo: `${curto(a)}${desc(it) ? ` · ${desc(it)}` : ""}`, ...(a.largura && a.altura ? { medida: `${a.largura} × ${a.altura} cm` } : {}), ...(a.cores ? { cores: a.cores } : {}) }));
}

// melhor arte para um arquivo: a única da lista, ou a de maior pontuação (sem empate) pelo nome
export function palpite(nomeArq, aps) {
  if (!aps?.length) return null;
  if (aps.length === 1) return aps[0].id;
  const ps = aps.map((x) => ({ id: x.id, p: pontuar(nomeArq, x) })).sort((a, b) => b.p - a.p);
  return ps[0].p > 0 && ps[0].p > (ps[1]?.p ?? -99) ? ps[0].id : null;
}

function descricaoCom(descricao, aps, pedidos) {
  const base = String(descricao || "").replace(new RegExp(`\\n*${MARCA}[\\s\\S]*$`), "").trimEnd();
  if (!aps.length) return base || null;   // (o aviso de método divergente vai em vincularArte)
  const multi = pedidos.length > 1;
  const linhas = aps.map((x) => `• ${x.rotulo}${x.medida ? ` · ${x.medida}` : ""}${x.metodo === "SILK" && x.cores ? ` · ${x.cores} cor${x.cores > 1 ? "es" : ""}` : ""} (${multi ? `pedido ${x.numero} · ` : ""}item ${x.seq})`);
  return `${base ? `${base}\n\n` : ""}${MARCA} (do pedido):\n${linhas.join("\n")}\nAo anexar, confira em cada arquivo a arte a que ele se refere.`.slice(0, 8000);
}

export async function vincularArte(tarefaOuId) {
  const t = typeof tarefaOuId === "object" && tarefaOuId?.titulo !== undefined ? tarefaOuId
    : await prisma.tarefa.findUnique({ where: { id: Number(tarefaOuId) || 0 }, select: { id: true, titulo: true, descricao: true, layout: true, arte: true } });
  if (!ehTarefaArte(t)) return null;
  const ns = nums(t.titulo);
  const { itens } = await itensDosPedidos(ns);
  const aps = listaAplicacoes(t.titulo, itens.filter((i) => ns.includes(i.numero)));
  const arte = { v: 2, titulo: t.titulo, pedidos: ns, aplicacoes: aps, em: new Date().toISOString() };
  let descricao = descricaoCom(t.descricao, aps, ns);
  if (!aps.length) {   // v1472 — a demanda pede um método que o pedido não registra (ex.: SILK no título, DTF no pedido)
    const todas = listaAplicacoes(t.titulo.replace(/SERIGRAF\w*|\bSILK\b|BORDAD\w*|\bDTF\b|SUBLIMA\w*/gi, ""), itens.filter((i) => ns.includes(i.numero)));
    if (todas.length) descricao = `${descricao ? `${descricao}\n\n` : ""}${MARCA} (do pedido):\n⚠ O título pede ${[...metodosDoTitulo(tituloOrigem(t.titulo))].join(" + ")}, mas o pedido registra: ${[...new Set(todas.map((x) => x.curto))].join(" + ")}. Confira o pedido ou o título da demanda.`;
  }
  await prisma.tarefa.update({ where: { id: t.id }, data: { arte, descricao } });
  // arquivos ainda sem marcação
  const arqs = await prisma.tarefaArquivo.findMany({ where: { tarefaId: t.id, aplicacao: null, NOT: { criadoPorNome: "ERP" } }, select: { id: true, nome: true } });
  for (const a of arqs) { const p = palpite(a.nome, aps); if (p) await prisma.tarefaArquivo.update({ where: { id: a.id }, data: { aplicacao: p } }); }
  return arte;
}

// arquivo recém-anexado numa tarefa de arte: marca pelo nome
export async function marcarArquivoNovo(tarefa, arquivoId, nome) {
  const aps = tarefa?.arte?.aplicacoes;
  if (!Array.isArray(aps) || !aps.length) return;
  const p = palpite(nome, aps);
  if (p) await prisma.tarefaArquivo.update({ where: { id: arquivoId }, data: { aplicacao: p } }).catch(() => null);
}

// varredura: tarefas de arte sem vínculo, com título mudado ou com vínculo antigo (pedidos antigos inclusive)
export async function varrerTarefasArte(max = 300) {
  const ts = await prisma.tarefa.findMany({ where: { modelo: false, titulo: { contains: "ARTE", mode: "insensitive" } },
    select: { id: true, titulo: true, descricao: true, layout: true, arte: true }, orderBy: { id: "desc" }, take: 5000 });
  let n = 0;
  for (const t of ts) {
    if (n >= max) break;
    if (!ehTarefaArte(t)) continue;
    if (t.arte && t.arte.v === 2 && t.arte.titulo === t.titulo && Array.isArray(t.arte.aplicacoes)) continue;   // v1472 — v2: regra do método divergente
    try { await vincularArte(t); n++; } catch (e) { console.log("tarefaArte/varrer:", t.id, e.message); }
  }
  return n;
}

// troca manual da arte de um arquivo (na tarefa)
export async function definirArteDoArquivo(tarefaId, arquivoId, aplicacao) {
  const t = await prisma.tarefa.findUnique({ where: { id: Number(tarefaId) || 0 }, select: { id: true, arte: true } });
  const aps = Array.isArray(t?.arte?.aplicacoes) ? t.arte.aplicacoes : [];
  const v = aplicacao === "TODAS" ? "TODAS" : aps.some((x) => x.id === aplicacao) ? aplicacao : null;
  const r = await prisma.tarefaArquivo.updateMany({ where: { id: Number(arquivoId) || 0, tarefaId: t?.id || 0 }, data: { aplicacao: v } });
  if (!r.count) return { error: "Arquivo não encontrado." };
  // a cópia na aprovação (mesmo nome e tamanho) acompanha
  const a = await prisma.tarefaArquivo.findUnique({ where: { id: Number(arquivoId) }, select: { nome: true, tamanho: true } });
  const aprov = await prisma.tarefa.findMany({ where: { aprovacao: { path: ["origemId"], equals: t.id } }, select: { id: true } }).catch(() => []);
  if (a && aprov.length) await prisma.tarefaArquivo.updateMany({ where: { tarefaId: { in: aprov.map((x) => x.id) }, nome: a.nome, tamanho: a.tamanho }, data: { aplicacao: v } });
  return { ok: true };
}
