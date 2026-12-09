// v1469 — Artes e layouts: só a versão final de cada material gráfico do pedido, com o nome da arte.
//   · Layout final = a imagem que está hoje no item do pedido (é onde o layout aprovado é gravado). Versões antigas → histórico.
//   · Arte final = arquivo da tarefa de APROVAÇÃO com decisão APROVADO (cópia única quando há mais de um aprovador).
//     Arquivos da tarefa de desenvolvimento, rodadas reprovadas e as tarefas de criação/aprovação de layout → histórico.
//   · Rótulo ("Item / tarefa"): método + local das personalizações do item (ex.: SILK PEITO ESQ. · CAMISA POLO),
//     casando pelo nome do arquivo quando dá (costas, peito, manga…); quem quiser corrige à mão na lista.
import { prisma } from "@/lib/prisma";
import { nomeLocalApl, NOME_METODO } from "@/lib/pedidoLanc";
import { clienteRotulo } from "@/lib/layoutFluxo";

const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
export const nums = (s) => [...new Set(String(s || "").match(/\b2\d{7}\b/g) || [])];
export const curto = (a) => `${(NOME_METODO[a.metodo] || a.metodo || "").toUpperCase()} ${a.local ? nomeLocalApl(a.local).toUpperCase() : ""}`.replace(/\s+/g, " ").trim();
export const tituloOrigem = (t) => String(t || "").replace(/^APROVA[ÇC][ÃA]O(\s*\([^)]*\))?\s*·\s*/i, "");

export function metodosDoTitulo(t) {
  const s = sem(t), m = new Set();
  if (/SERIGRAF|\bSILK\b/.test(s)) m.add("SILK");
  if (/BORDAD/.test(s)) m.add("BORDADO");
  if (/\bDTF\b/.test(s)) m.add("DTF");
  if (/SUBLIMA/.test(s)) m.add("SUBLIMACAO");
  return m;
}

// pistas do nome do arquivo → grupo de locais, lado e método
const GRUPOS = [[/COSTA|NUCA|VERSO|\bBACK\b/, /^COSTAS/], [/PEITO|FRENTE|FRONT|\bPEIT/, /^PEITO/], [/MANGA/, /^MANGA/], [/BOLSO/, /^BOLSO/], [/PERNA|LATERAL/, /^PERNA/], [/TOTAL|\bFULL\b|INTEIR/, /^TOTAL$/]];
export function pontuar(nomeArq, a) {
  const n = sem(nomeArq).replace(/[_\-.]+/g, " ");
  const loc = String(a.local || "");
  let p = 0;
  for (const [re, alvo] of GRUPOS) if (re.test(n)) p += alvo.test(loc) ? 3 : -2;
  if (/\bESQ|\bESQUERD|\bLEFT\b/.test(n)) p += /_E$/.test(loc) ? 1 : /_D$/.test(loc) ? -1 : 0;
  if (/\bDIR\b|\bDIREIT|\bRIGHT\b/.test(n)) p += /_D$/.test(loc) ? 1 : /_E$/.test(loc) ? -1 : 0;
  if (/CENTR/.test(n)) p += /_C$/.test(loc) ? 1 : 0;
  if (/\bSUP|SUPERIOR/.test(n)) p += /_SUP$/.test(loc) ? 1 : 0;
  if (/\bINF|INFERIOR/.test(n)) p += /_INF$/.test(loc) ? 1 : 0;
  const met = /SILK|SERIGRAF/.test(n) ? "SILK" : /BORDA/.test(n) ? "BORDADO" : /\bDTF\b/.test(n) ? "DTF" : /SUBLIM/.test(n) ? "SUBLIMACAO" : null;
  if (met) p += a.metodo === met ? 2 : -2;
  return p;
}

// [{ item, aps }] → "SILK PEITO ESQ. + BORDADO COSTAS SUP. · CAMISA POLO" (um item) ou por item separado com " | "
export function rotuloDe(grupos) {
  const g = grupos.filter((x) => x.aps.length);
  if (!g.length) return null;
  const desc = (it) => [it.codigo, it.descricao].filter(Boolean).join(" ").trim();
  return g.map(({ item, aps }) => `${[...new Set(aps.map(curto))].join(" + ")}${desc(item) ? ` · ${desc(item)}` : ""}`).join(" | ").slice(0, 400);
}

// rótulo de um arquivo de arte: aplicações dos itens dos pedidos da demanda, filtradas pelo método e casadas pelo nome
export function rotuloArte(nomeArq, titulo, itens) {
  const orig = tituloOrigem(titulo);
  const mets = metodosDoTitulo(orig);
  const mItem = sem(orig).match(/·\s*ITEM\s+(\d+)\b/);
  let base = itens;
  if (mItem) { const k = Number(mItem[1]) - 1; const porPed = {}; base = itens.filter((it) => { const i = (porPed[it.numero] = (porPed[it.numero] ?? -1) + 1); return i === k; }); }
  let grupos = base.map((item) => ({ item, aps: (Array.isArray(item.aplicacoes) ? item.aplicacoes : []).filter((a) => a && a.metodo) }));
  if (mets.size) {
    const f = grupos.map((g) => ({ ...g, aps: g.aps.filter((a) => mets.has(a.metodo)) }));
    if (f.some((g) => g.aps.length)) grupos = f;
    else {   // v1472 — a demanda é de um método que o pedido não registra: não troca pelo método do pedido (ex.: SILK × DTF)
      const desc = (it) => [it.codigo, it.descricao].filter(Boolean).join(" ").trim();
      const reg = [...new Set(grupos.flatMap((g) => g.aps.map(curto)))];
      return `${[...mets].map((m) => (NOME_METODO[m] || m).toUpperCase()).join(" + ")}${reg.length ? ` (o pedido registra ${reg.join(" + ")})` : ""}${base[0] && desc(base[0]) ? ` · ${desc(base[0])}` : ""}`.slice(0, 400);
    }
  }
  // casar pelo nome do arquivo
  const todas = grupos.flatMap((g) => g.aps.map((a) => ({ g, a, p: pontuar(nomeArq, a) })));
  const max = Math.max(0, ...todas.map((x) => x.p));
  if (max > 0) grupos = grupos.map((g) => ({ ...g, aps: g.aps.filter((a) => todas.find((x) => x.a === a)?.p === max) })).filter((g) => g.aps.length);
  return rotuloDe(grupos);
}

// v1470 — lista de aplicações da tarefa → "SILK PEITO ESQ. + BORDADO COSTAS SUP. · CAMISA POLO" (agrupado por item)
export function rotuloLista(aps) {
  const g = new Map();
  for (const x of aps) { const k = x.ppItemId || x.rotulo; const desc = x.rotulo && x.curto && x.rotulo.startsWith(x.curto) ? x.rotulo.slice(x.curto.length).replace(/^\s*·\s*/, "") : ""; const o = g.get(k) || { desc, cs: [] }; if (!o.cs.includes(x.curto)) o.cs.push(x.curto); g.set(k, o); }
  return [...g.values()].map((o) => `${o.cs.join(" + ")}${o.desc ? ` · ${o.desc}` : ""}`).join(" | ").slice(0, 400) || null;
}
export async function itensDosPedidos(lista) {
  const ns = [...new Set(lista.filter(Boolean))];
  if (!ns.length) return { itens: [], pps: {} };
  const l = await prisma.ppItem.findMany({ where: { pp: { numero: { in: ns } } }, orderBy: { id: "asc" },
    select: { id: true, descricao: true, codigo: true, aplicacoes: true, tipoPecaNome: true, pp: { select: { numero: true, clienteNome: true, clienteFinal: true } } } }).catch(() => []);
  const pps = {};
  for (const i of l) pps[i.pp.numero] = i.pp;
  return { itens: l.map((i) => ({ ...i, numero: i.pp.numero })), pps };
}

export async function classificarArtes() {
  let mud = 0;
  // v1472 — pedidos na lixeira: os materiais deles saem dos finais
  const excl = new Set([...(await prisma.pedidoExcluido.findMany({ select: { numero: true } }).catch(() => [])).map((x) => x.numero),
    ...(await prisma.pp.findMany({ where: { status: "EXCLUIDO", numero: { not: null } }, select: { numero: true } }).catch(() => [])).map((x) => x.numero)]);
  // v1472 — o registro aponta para um item que foi recriado (pedido salvo de novo): religa ao item atual do mesmo pedido com a mesma imagem
  mud += await prisma.$executeRawUnsafe(`UPDATE "ArteArquivo" a SET "ppItemId" = x."iid", "chave" = 'PP_ITEM|' || x."iid" || '|' || a."hash" FROM (
      SELECT DISTINCT ON (r."id") r."id", i."id" AS iid FROM "ArteArquivo" r JOIN "Pp" p ON p."numero" = r."pedidoNumero" JOIN "PpItem" i ON i."ppId" = p."id" AND md5(i."fotoBase64") = r."hash"
      WHERE r."origem" = 'PP_ITEM' AND r."excluidoEm" IS NULL AND r."hash" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "PpItem" j WHERE j."id" = r."ppItemId" AND md5(j."fotoBase64") = r."hash")
        AND NOT EXISTS (SELECT 1 FROM "ArteArquivo" z WHERE z."chave" = 'PP_ITEM|' || i."id" || '|' || r."hash")
      ORDER BY r."id", i."id" DESC) x
    WHERE a."id" = x."id"`).catch((e) => { console.log("artes/religar itens:", e.message); return 0; });
  // 1) layouts dos itens: final = imagem atual do item
  mud += await prisma.$executeRawUnsafe(`UPDATE "ArteArquivo" a SET "versao" = x.v FROM (
      SELECT r."id", CASE WHEN EXISTS (SELECT 1 FROM "PpItem" i WHERE i."id" = r."ppItemId" AND md5(i."fotoBase64") = r."hash") THEN 'FINAL' ELSE 'HISTORICO' END AS v
      FROM "ArteArquivo" r WHERE r."origem" = 'PP_ITEM' AND r."excluidoEm" IS NULL) x
    WHERE a."id" = x."id" AND a."versao" IS DISTINCT FROM x.v`).catch((e) => { console.log("artes/classificar itens:", e.message); return 0; });
  if (excl.size) mud += (await prisma.arteArquivo.updateMany({ where: { origem: "PP_ITEM", excluidoEm: null, versao: "FINAL", pedidoNumero: { in: [...excl] } }, data: { versao: "HISTORICO" } })).count;
  const fin = await prisma.arteArquivo.findMany({ where: { origem: "PP_ITEM", excluidoEm: null, versao: "FINAL", rotuloManual: false }, select: { id: true, ppItemId: true, rotulo: true } });
  if (fin.length) {
    const its = await prisma.ppItem.findMany({ where: { id: { in: fin.map((r) => r.ppItemId).filter(Boolean) } }, select: { id: true, descricao: true, codigo: true, aplicacoes: true } }).catch(() => []);
    const I = Object.fromEntries(its.map((i) => [i.id, i]));
    for (const r of fin) {
      const it = I[r.ppItemId]; if (!it) continue;
      const aps = (Array.isArray(it.aplicacoes) ? it.aplicacoes : []).filter((a) => a && a.metodo);
      const rot = [[it.codigo, it.descricao].filter(Boolean).join(" · "), aps.length ? [...new Set(aps.map(curto))].join(" + ") : null].filter(Boolean).join(" · ").slice(0, 400) || null;
      if (rot !== r.rotulo) { await prisma.arteArquivo.update({ where: { id: r.id }, data: { rotulo: rot } }); mud++; }
    }
  }
  // 2) arquivos das tarefas
  const rs = await prisma.arteArquivo.findMany({ where: { origem: "TAREFA", excluidoEm: null }, orderBy: { id: "asc" },
    select: { id: true, tarefaId: true, arquivoId: true, nome: true, tamanho: true, versao: true, pedidoManual: true, rotulo: true, rotuloManual: true, aprovadoEm: true, aprovadoPor: true, pedidoNumero: true, cliente: true } });
  const ts = await prisma.tarefa.findMany({ where: { id: { in: [...new Set(rs.map((r) => r.tarefaId).filter(Boolean))] } },
    select: { id: true, titulo: true, layout: true, aprovacao: true, concluidaEm: true, concluidaPorNome: true, arte: true } });
  const T = Object.fromEntries(ts.map((t) => [t.id, t]));
  const ehLayout = (t) => !!t.layout || /^(CRIA[ÇC][ÃA]O|APROVA[ÇC][ÃA]O) DE LAYOUT/i.test(t.titulo || "");
  const vistos = new Set();
  const finais = [];
  for (const r of rs) {
    const t = T[r.tarefaId];
    let v = "HISTORICO";
    if (t && !ehLayout(t) && t.aprovacao?.etapa === "APROVACAO" && t.aprovacao?.decisao === "APROVADO") {
      const k = `${t.aprovacao.origemId || t.id}|${t.aprovacao.rodada || 1}|${r.nome}|${r.tamanho}`;
      const ped = r.pedidoManual ? r.pedidoNumero : nums(t.titulo)[0];
      if (!vistos.has(k) && !(ped && excl.has(ped) && !r.pedidoManual)) { vistos.add(k); v = "FINAL"; finais.push({ r, t }); }   // v1472 — pedido excluído: histórico (a não ser que alguém reatribua)
    }
    if (v !== r.versao) { await prisma.arteArquivo.update({ where: { id: r.id }, data: { versao: v } }); mud++; }
  }
  // rótulo, cliente e aprovação das artes finais
  const { itens, pps } = await itensDosPedidos(finais.flatMap(({ r, t }) => (r.pedidoManual ? [r.pedidoNumero] : nums(t.titulo))));
  const marc = finais.length ? Object.fromEntries((await prisma.tarefaArquivo.findMany({ where: { id: { in: finais.map(({ r }) => r.arquivoId).filter(Boolean) } }, select: { id: true, aplicacao: true } }).catch(() => [])).map((a) => [a.id, a.aplicacao])) : {};
  for (const { r, t } of finais) {
    const ns = r.pedidoManual && r.pedidoNumero ? [r.pedidoNumero] : nums(t.titulo);   // v1472 — pedido corrigido à mão manda
    const data = {};
    if (!r.rotuloManual) {
      // v1470 — a arte marcada no arquivo (tarefa ligada às aplicações do pedido) manda; sem marcação, o palpite pelo nome
      const aps = !r.pedidoManual && Array.isArray(t.arte?.aplicacoes) ? t.arte.aplicacoes : [];
      const m = marc[r.arquivoId];
      let rot = null;
      if (aps.length) {
        const escolha = m === "TODAS" ? aps : aps.filter((x) => x.id === m);
        if (escolha.length) rot = rotuloLista(escolha);
        else { const ps = aps.map((x) => ({ x, p: pontuar(r.nome, x) })); const mx = Math.max(0, ...ps.map((y) => y.p)); rot = rotuloLista(mx > 0 ? ps.filter((y) => y.p === mx).map((y) => y.x) : aps); }
      } else rot = rotuloArte(r.nome, t.titulo, itens.filter((i) => ns.includes(i.numero)));
      if (rot && rot !== r.rotulo) data.rotulo = rot;
    }
    if (!r.pedidoNumero && ns[0]) data.pedidoNumero = ns[0];
    const pp = pps[r.pedidoNumero || ns[0]];
    if (pp && (!r.cliente || r.pedidoManual)) { const c = clienteRotulo(pp) || null; if (c !== r.cliente) data.cliente = c; }
    const quando = t.concluidaEm || null;
    if (quando && (!r.aprovadoEm || +r.aprovadoEm !== +quando)) { data.aprovadoEm = quando; data.aprovadoPor = t.concluidaPorNome || null; }
    if (Object.keys(data).length) { await prisma.arteArquivo.update({ where: { id: r.id }, data }); mud++; }
  }
  return mud;
}
