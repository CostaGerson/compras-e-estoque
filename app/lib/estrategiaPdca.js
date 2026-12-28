// v1803 — Monitoramento: PDCA mensal por segmento + OKR por trimestre (contas puras, usadas na tela e no servidor)
import { ANO_ESTRATEGIA, NUMERICAS, lerValor, lerRegistros } from "./estrategia";

export const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const DECISOES = [["MANTER", "Manter o plano"], ["CORRIGIR", "Corrigir a rota"], ["MUDAR", "Mudar a meta"]];
export const p2 = (n) => String(n).padStart(2, "0");
export const colPdca = (m) => `pdca${p2(m)}`;
export const triDe = (m) => Math.ceil(m / 3);
export const ehPdca = (col) => /^pdca(0[1-9]|1[0-2])$/.test(String(col));
const r2 = (n) => Math.round(n * 100) / 100, J = (t) => { try { const x = JSON.parse(t || "{}"); return x && typeof x === "object" ? x : {}; } catch { return {}; } };
export const lerNum = (t) => { const s = String(t ?? "").replace("%", "").trim(), neg = s.startsWith("-"), n = lerValor(neg ? s.slice(1) : s); return n === null ? null : neg ? -n : n; };

// ciclo do mês: { meta (R$ digitada), krs: { id: medição }, porques[5], decisao, nota, fechado }
export function lerCiclo(t) {
  const x = J(t), krs = {};
  for (const [k, v] of Object.entries(x.krs || {}).slice(0, 80)) if (String(v ?? "").trim()) krs[String(k).slice(0, 20)] = String(v).slice(0, 30);
  return { meta: String(x.meta ?? "").slice(0, 30), krs, porques: [0, 1, 2, 3, 4].map((i) => String(x.porques?.[i] ?? "").slice(0, 500)),
    decisao: DECISOES.some((d) => d[0] === x.decisao) ? x.decisao : "", nota: String(x.nota ?? "").slice(0, 2000), fechado: x.fechado && typeof x.fechado === "object" ? x.fechado : null };
}
export const cicloDe = (vals, seg, m) => lerCiclo(vals[`${seg}|${colPdca(m)}`]);

// meta do mês: mês fechado usa a do fechamento; a digitada vale; o que resta do trimestre se divide pelos outros meses
export function metaMes(vals, seg, m) {
  const fixa = (k) => { const c = cicloDe(vals, seg, k); return c.fechado ? c.fechado.meta : lerValor(c.meta); };
  const f = fixa(m); if (f !== null && f !== undefined) return f;
  const t = NUMERICAS.meta.ler(vals[`${seg}|t${triDe(m)}`]); if (t === null) return null;
  const ini = triDe(m) * 3 - 2, fs = [ini, ini + 1, ini + 2].map(fixa), livres = fs.filter((x) => x === null || x === undefined).length;
  return r2(Math.max(0, t * 1e6 - fs.reduce((a, b) => a + (b || 0), 0)) / livres);
}
export const tempoDoMes = (m, hoje) => { const k = `${ANO_ESTRATEGIA}-${p2(m)}`, h = String(hoje).slice(0, 7); return h > k ? "passado" : h === k ? "corrente" : "futuro"; };
const diasNoMes = (m) => new Date(Date.UTC(ANO_ESTRATEGIA, m, 0)).getUTCDate();
export const farolDe = (r) => (r === null ? null : r >= 0.95 ? "verde" : r >= 0.8 ? "amarelo" : "vermelho");
// vendas = { seg: [12 meses] }. No mês em andamento, compara com a parte da meta que já deveria ter saído
export function vendasMes(vals, vendas, seg, m, hoje) {
  const c = cicloDe(vals, seg, m), tempo = tempoDoMes(m, hoje), meta = metaMes(vals, seg, m), vendido = c.fechado ? c.fechado.vendido : vendas?.[seg]?.[m - 1] || 0;
  const parte = tempo === "corrente" ? Number(String(hoje).slice(8, 10)) / diasNoMes(m) : 1, alvo = meta === null ? null : meta * parte;
  const razao = tempo === "futuro" || !alvo ? null : vendido / alvo;
  return { meta, vendido, alvo, razao, desvio: meta === null || tempo === "futuro" ? null : r2(vendido - alvo), farol: farolDe(razao), tempo };
}
export function acumulado(vals, vendas, seg, m, hoje) {
  let alvo = 0, vendido = 0, algum = false;
  for (let k = 1; k <= m; k++) { const x = vendasMes(vals, vendas, seg, k, hoje); if (x.tempo === "futuro") break; vendido += x.vendido; if (x.alvo !== null) { alvo += x.alvo; algum = true; } }
  return { alvo: algum ? r2(alvo) : null, vendido: r2(vendido), razao: algum && alvo ? vendido / alvo : null, farol: farolDe(algum && alvo ? vendido / alvo : null) };
}

/* ---------- OKR ---------- */
// resultados-chave do trimestre com a última medição até o mês; progresso = quanto andou da partida até o alvo
export function okrDe(vals, seg, m) {
  const t = triDe(m), ini = t * 3 - 2;
  const krs = lerRegistros("krs", vals[`${seg}|krs`]).filter((x) => x.tri === `${t}º` && x.nome.trim()).map((x) => {
    const de = lerNum(x.hoje), para = lerNum(x.meta); let atual = null, doMes = null;
    for (let k = ini; k <= m; k++) { const v = lerNum(cicloDe(vals, seg, k).krs[x.id]); if (v !== null) atual = v; if (k === m) doMes = v; }
    const prog = de === null || para === null || de === para ? null : Math.min(1, Math.max(0, ((atual ?? de) - de) / (para - de)));
    return { ...x, de, para, atual, doMes, prog };
  });
  const l = krs.filter((x) => x.prog !== null), nota = l.length ? l.reduce((a, x) => a + x.prog, 0) / l.length : null;
  // ritmo: no 1º mês do trimestre espera-se 1/3, no 2º 2/3, no 3º tudo. OKR é meta ousada: 70% do ritmo já é bom
  const ritmo = nota === null ? null : nota / ((m - ini + 1) / 3);
  return { tri: t, objetivo: String(vals[`${seg}|o${t}`] ?? "").trim(), krs, nota, farol: ritmo === null ? null : ritmo >= 0.7 ? "verde" : ritmo >= 0.4 ? "amarelo" : "vermelho" };
}

/* ---------- BSC ---------- */
// indicadores com a medição do mês (texto livre; a chave "bsc_" separa dos resultados-chave) e a última anterior
export const chaveBsc = (id) => `bsc_${id}`;
export function bscDe(vals, seg, m) {
  return lerRegistros("indicadores", vals[`${seg}|indicadores`]).map((x, i) => ({ ...x, i })).filter((x) => x.nome.trim()).map((x) => {
    let antes = x.hoje; for (let k = 1; k < m; k++) antes = cicloDe(vals, seg, k).krs[chaveBsc(x.id)] || antes;
    return { ...x, antes, doMes: cicloDe(vals, seg, m).krs[chaveBsc(x.id)] || "" };
  });
}

/* ---------- ações ---------- */
export function acoesDoMes(vals, seg, m, hoje) {
  const k = `${ANO_ESTRATEGIA}-${p2(m)}`, ref = tempoDoMes(m, hoje) === "passado" ? `${k}-99` : hoje;
  return lerRegistros("acoes", vals[`${seg}|acoes`]).map((x, i) => ({ ...x, i, feita: x.sit === "Concluído", atrasada: x.sit !== "Concluído" && !!x.prazo && x.prazo < ref, corretiva: !!x.pdca }))
    .filter((x) => (x.oque.trim() || x.pdca) && (x.pdca ? x.pdca < p2(m) || (x.pdca === p2(m) && x.prazo.slice(0, 7) === k) : true) && (x.prazo.slice(0, 7) === k || x.feito.slice(0, 7) === k || (!x.feita && (!x.prazo || x.prazo < `${k}-99`))));
}
export const corretivasDe = (vals, seg, m) => lerRegistros("acoes", vals[`${seg}|acoes`]).map((x, i) => ({ ...x, i })).filter((x) => x.pdca === p2(m));

/* ---------- ciclo ---------- */
// o que falta para fechar o mês (lista vazia = pode fechar)
export function faltaFechar(vals, vendas, seg, m, hoje) {
  const c = cicloDe(vals, seg, m), v = vendasMes(vals, vendas, seg, m, hoje), f = [];
  if (v.tempo !== "passado") return ["O mês ainda não terminou"];
  if (v.meta === null) f.push("Meta do mês");
  const semMedir = okrDe(vals, seg, m).krs.filter((x) => x.doMes === null).length;
  if (semMedir) f.push(`Medição de ${semMedir} resultado${semMedir > 1 ? "s" : ""}-chave`);
  if (!c.decisao) f.push("Decisão");
  if (v.farol === "vermelho") {
    if (!c.porques[0].trim()) f.push("Causa do desvio (1º porquê)");
    if (!corretivasDe(vals, seg, m).some((x) => x.oque.trim() && x.dono.trim() && x.prazo)) f.push("Uma ação corretiva com quem e quando");
  }
  return f;
}
export function faseDe(vals, vendas, seg, m, hoje) {
  const c = cicloDe(vals, seg, m), v = vendasMes(vals, vendas, seg, m, hoje);
  if (c.fechado) return ["✓", "Fechado"];
  if (v.meta === null || v.tempo === "futuro") return ["P", "Planejar"];
  if (v.tempo === "corrente") return ["D", "Executar"];
  return okrDe(vals, seg, m).krs.some((x) => x.doMes === null) ? ["C", "Checar"] : ["A", "Agir"];
}
// retrato gravado no fechamento
export function retrato(vals, vendas, seg, m, hoje, por, em) {
  const v = vendasMes(vals, vendas, seg, m, hoje), o = okrDe(vals, seg, m), b = bscDe(vals, seg, m), a = acoesDoMes(vals, seg, m, hoje);
  return { em, por, meta: v.meta, vendido: v.vendido, farol: v.farol, objetivo: o.objetivo, nota: o.nota, farolOkr: o.farol,
    krs: o.krs.map((x) => ({ id: x.id, nome: x.nome, hoje: x.hoje, meta: x.meta, atual: x.atual, prog: x.prog })),
    bsc: b.map((x) => ({ id: x.id, persp: x.persp, nome: x.nome, meta: x.meta, antes: x.antes, doMes: x.doMes, sit: x.sit })),
    acoes: a.map((x) => ({ oque: x.oque, dono: x.dono, prazo: x.prazo, sit: x.sit, atrasada: x.atrasada, feita: x.feita, corretiva: x.corretiva })) };
}
