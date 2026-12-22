// v1735 — saldo a faturar do pedido por item e tamanho: casa cada item das NFs já emitidas com a linha do pedido
//   (antes só pelo código: item SEM código sai na NF com o nº da linha no cProd — "1", "2"… — e nunca era descontado),
//   e cruza com o PCP: o que está pronto e ainda não foi faturado.
import { faseDe } from "@/lib/producaoGestao";

const num = (v) => Number(v) || 0;
export const nz = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const cod = (c) => String(c || "").trim().toUpperCase();
// tamanho no fim da descrição do item da NF ("… - M")
const partes = (desc) => { const ps = String(desc || "").split(/\s+-\s+/); return ps.length > 1 ? { base: ps.slice(0, -1).join(" - "), tam: ps[ps.length - 1].trim().toUpperCase() } : { base: String(desc || ""), tam: "" }; };
// mesma descrição (a NF corta em 120 caracteres)
const mesmaDesc = (a, b) => !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 100 && (a.startsWith(b) || b.startsWith(a))));
const VAZIAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "COM", "EM", "PARA", "E"]);
const palavras = (s) => new Set(nz(s).split(" ").filter((w) => w.length >= 2 && !VAZIAS.has(w)));
const parecida = (a, b) => { const A = palavras(a), B = palavras(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(A.size, B.size); };

// linhas: [{ codigo (na NF), codigoProduto, tam, descricao (com o tamanho), base (sem o tamanho), pedida }] · nfItens: [{ codigo, descricao, qtd }]
// → grava l.faturada em cada linha; devolve o que sobrou das NFs sem linha no pedido
export function casarFaturado(linhas, nfItens) {
  for (const l of linhas) l.faturada = 0;
  const nf = (nfItens || []).filter((i) => num(i.qtd) > 0).map((i) => ({ ...i, resta: num(i.qtd), nd: nz(i.descricao), ...partes(i.descricao), c: cod(i.codigo) }));
  const codsPed = new Set(linhas.flatMap((l) => [cod(l.codigo), cod(l.codigoProduto)]).filter(Boolean));
  const tamsDe = {}; for (const l of linhas) for (const c of [cod(l.codigo), cod(l.codigoProduto)]) if (c) (tamsDe[c] ||= new Set()).add(cod(l.tam));
  const mesmoCod = (l, i) => !!i.c && (i.c === cod(l.codigo) || i.c === cod(l.codigoProduto));
  const passar = (vale) => {
    for (const i of nf) for (const l of linhas) {
      if (i.resta <= 0) break;
      const u = Math.min(i.resta, l.pedida - l.faturada);
      if (u > 0 && vale(l, i)) { l.faturada += u; i.resta -= u; }
    }
  };
  passar((l, i) => mesmaDesc(nz(l.descricao), i.nd) && (mesmoCod(l, i) || !codsPed.has(i.c)));   // 1) a mesma descrição com o tamanho (serve ao item sem código)
  passar((l, i) => mesmoCod(l, i) && cod(l.tam) === i.tam);                                          // 2) código + tamanho
  passar((l, i) => mesmoCod(l, i) && (!i.tam || !tamsDe[i.c]?.has(i.tam)));                          // 3) código, NF sem tamanho reconhecido
  // 4) item da NF sem código do pedido e descrição mexida na nota: produto mais parecido, no mesmo tamanho
  for (const i of nf.filter((x) => x.resta > 0 && !codsPed.has(x.c))) {
    const c = linhas.filter((l) => cod(l.tam) === i.tam || (!l.tam && !i.tam)).map((l) => ({ l, s: parecida(l.base, i.base) })).filter((x) => x.s > 0.8).sort((a, b) => b.s - a.s);
    if (!c.length || (c[1] && c[1].s === c[0].s)) continue;
    const u = Math.min(i.resta, c[0].l.pedida - c[0].l.faturada);
    if (u > 0) { c[0].l.faturada += u; i.resta -= u; }
  }
  return nf.filter((i) => i.resta > 0.0001).map((i) => ({ descricao: i.descricao, codigo: i.codigo, qtd: i.resta }));
}

// peças prontas (concluídas na expedição) de cada item do pedido, pelo cronograma do PCP
//   itens: [{ idx, descricao, qtd }] → { [idx]: { prontas, fases: { FASE: peças } } } (item sem par no PCP fica de fora)
export function prontasPorItem(p, itens) {
  const ci = (Array.isArray(p.cronoItens) ? p.cronoItens : []).filter((i) => !i.complemento && num(i.pecas ?? i.qtd) > 0);
  const out = {};
  if (!ci.length) return out;
  const tudo = !!p.cronoConcluido || ci.every((c) => faseDe(c.situacao, c.etapa) === "CONCLUIDO");   // pedido todo concluído: item sem par no cronograma também está pronto
  const usado = {};
  const livres = ci.map((c) => ({ q: num(c.pecas ?? c.qtd), n: nz(c.produto), nome: c.produto, f: p.cronoConcluido ? "CONCLUIDO" : faseDe(c.situacao, c.etapa), item: null }));
  const cabe = (it, c) => (usado[it.idx] || 0) < num(it.qtd);
  const dar = (it, c) => { c.item = it.idx; usado[it.idx] = (usado[it.idx] || 0) + c.q; };
  for (const c of livres) { const it = itens.find((x) => nz(x.descricao) === c.n && cabe(x, c)) || itens.find((x) => nz(x.descricao) === c.n); if (it) dar(it, c); }
  for (const c of livres.filter((x) => x.item == null && x.n)) { const it = itens.find((x) => { const d = nz(x.descricao); return d && (d.startsWith(c.n) || c.n.startsWith(d)) && cabe(x, c); }); if (it) dar(it, c); }
  for (const c of livres.filter((x) => x.item == null && x.n)) {
    const l = itens.filter((x) => cabe(x, c)).map((x) => ({ x, s: parecida(x.descricao, c.nome) })).filter((y) => y.s > 0.8).sort((a, b) => b.s - a.s);
    if (l.length && !(l[1] && l[1].s === l[0].s)) dar(l[0].x, c);
  }
  for (const c of livres) if (c.item != null) { const o = (out[c.item] ||= { prontas: 0, fases: {} }); o.fases[c.f] = (o.fases[c.f] || 0) + c.q; if (c.f === "CONCLUIDO") o.prontas += c.q; }
  if (tudo) for (const it of itens) out[it.idx] = { prontas: num(it.qtd), fases: { CONCLUIDO: num(it.qtd) } };
  for (const it of itens) if (out[it.idx]) out[it.idx].prontas = Math.min(out[it.idx].prontas, num(it.qtd));
  return out;
}

// conferência pedido × faturado × pronto, por item; e "nesta NF" só com o que está pronto
//   pronto cobre o saldo do item → vai o saldo inteiro · pronto parcial → fica 0 (o PCP não diz os tamanhos) com aviso · nada pronto → 0
export function conferirPronto(linhas, prontas) {
  if (!Object.keys(prontas || {}).length) return { conf: null, avisos: [] };   // nenhum item casou com o PCP: fica o saldo, como antes
  const conf = [], avisos = [];
  for (const idx of [...new Set(linhas.map((l) => l.idx))]) {
    const ls = linhas.filter((l) => l.idx === idx), pr = prontas[idx] || null;
    const pedida = ls.reduce((a, l) => a + l.pedida, 0), faturada = ls.reduce((a, l) => a + l.faturada, 0), saldo = pedida - faturada;
    const livre = pr ? Math.max(0, Math.min(saldo, pr.prontas - faturada)) : null;
    if (!pr && saldo > 0) { for (const l of ls) l.qtd = 0; avisos.push(`${ls[0].base}: não achei este item no PCP; se estiver pronto, digite a quantidade em "Nesta NF".`); }
    if (pr && livre < saldo) {
      for (const l of ls) l.qtd = 0;
      if (livre > 0) avisos.push(`${ls[0].base}: ${livre} peça(s) pronta(s) de ${saldo} a faturar. O PCP não informa os tamanhos: digite em "Nesta NF".`);
    }
    const vals = ls.reduce((a, l) => a + l.pedida * num(l.valorUnit), 0), unit = pedida ? vals / pedida : 0;
    const cheio = !!livre && livre === saldo;
    conf.push({ idx, codigo: ls[0].codigoProduto || ls[0].codigo || "", unit: Math.round(unit * 100) / 100,
      total: cheio ? Math.round(ls.reduce((a, l) => a + Math.round((l.pedida - l.faturada) * num(l.valorUnit) * 100) / 100, 0) * 100) / 100 : Math.round(num(livre) * unit * 100) / 100,
      tamanhos: cheio ? ls.filter((l) => l.tam && l.pedida > l.faturada).map((l) => ({ tam: l.tam, qtd: l.pedida - l.faturada })) : [], descricao: ls[0].base, pedida, faturada, saldo, livre, emProducao: pr ? Object.entries(pr.fases).filter(([f]) => f !== "CONCLUIDO").map(([fase, pecas]) => ({ fase, pecas })) : [] });
  }
  return { conf, avisos };
}
