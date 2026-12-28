// v1783 — acesso geral do conector do Claude: consulta e altera o sistema pelas MESMAS rotas das telas (as regras são as delas).
//   Só para usuário master com a chave ligada em Meu perfil (a senha do ERP é pedida ao ligar). Toda escrita fica em McpLog.
//   Fora do alcance: senhas, permissões, usuários, tokens, certificados e backup. Exclusão e envio para fora: ferramenta própria, com confirmação.
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { chaveInterna } from "@/lib/sessao";

const BASE = () => `http://127.0.0.1:${process.env.PORT || 3000}`;
const MAX = 40000;   // caracteres por resposta
// rotas que o conector nunca usa ("usuarios/lista" é a única de usuários)
const VEDADAS = /^(usuarios(?!\/lista$)|login|senha|mcp|backup|acervo|sistema|sistemas|uploads|portal(\/|$)|ext\/|financeiro\/|dados-link|acompanhar|push|email|(.*\/)?tokens(\/|$)|fin\/(senhas|portais|portal-contabil)|compras\/integracao|km\/sync)/i;
const ACAO_VEDADA = /senha|token|certificado|novachave|apiconfig|confignfse|^chave$|conectar|script|codigo/i;
// não tem volta ou sai do sistema: exige a ferramenta com confirmação
const SENSIVEL = /exclu|apag|cancel|remov|descart|devolv|juntar|merge|mesclar|zerar|emitir|cce|remessa|instruc|protest|transmi|enviar|publicar|desfazer|encerrar|regravar|forcar|lote|tirar|perda|faturar/i;
const ROTA_SENSIVEL = /(^|\/)(whats|enviar|transmissao|remessa|cobranca|cobranca-semanal|mensagens|merge|lote|cancelar|baixas|multipag|boletos|protesto|import|importar|importacao)(\/|$)/i;
const SEGREDO = /senha|secret|token|hash$|apikey|api_key|certificado|^pfx$/i;

export function rotaLimpa(caminho) {
  let c = String(caminho || "").trim().replace(/^\/+/, "").replace(/^api\//, "").replace(/\/+$/, "");
  if (!c || c.length > 200 || !/^[\w\-./]+$/.test(c) || c.split("/").some((p) => !p || /^\.+$/.test(p))) return { erro: "Caminho inválido. Use, por exemplo, fin/titulos (os parâmetros vão em \"parametros\")." };
  if (VEDADAS.test(c)) return { erro: `A rota ${c} não é liberada pelo conector (senhas, usuários, permissões, tokens, integrações ou backup). Faça pela tela.` };
  return { c };
}
const acoesDe = (o) => ["acao", "action", "operacao"].map((k) => o?.[k]).filter((x) => x != null).map(String);
export function avaliar(metodo, c, corpo, parametros) {
  const acoes = [...acoesDe(corpo), ...acoesDe(parametros)];
  if (acoes.some((a) => ACAO_VEDADA.test(a))) return { vedada: true };
  return { sensivel: metodo === "DELETE" || ROTA_SENSIVEL.test(c) || acoes.some((a) => SENSIVEL.test(a)) || Object.entries(corpo || {}).some(([k, x]) => x && /^(exclu|apag|cancel|remov)/i.test(k)) };
}

// tira segredos e encurta textos enormes (fotos, PDFs em base64)
export function limpar(v, nivel = 0) {
  if (typeof v === "string") return v.length > 1500 ? `[texto de ${v.length} caracteres]` : v;
  if (!v || typeof v !== "object" || nivel > 12) return v;
  if (Array.isArray(v)) return v.map((x) => limpar(x, nivel + 1));
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => !SEGREDO.test(k) || typeof x === "boolean").map(([k, x]) => [k, limpar(x, nivel + 1)]));
}
const pega = (o, p) => String(p).split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);
const norm = (x) => (x == null ? "" : typeof x === "object" ? JSON.stringify(x) : String(x)).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const estrutura = (v) => Array.isArray(v) ? { itens: v.length, campos: v[0] && typeof v[0] === "object" ? Object.keys(v[0]) : typeof v[0] } : v && typeof v === "object" ? `objeto: ${Object.keys(v).slice(0, 40).join(", ")}` : v;

export function moldar(d, a = {}) {
  let v = limpar(d);
  if (a.lista) { v = pega(v, a.lista); if (v === undefined) return { error: `Não há "${a.lista}" na resposta.`, estrutura: Object.fromEntries(Object.entries(d || {}).map(([k, x]) => [k, estrutura(x)])) }; }
  if (Array.isArray(v)) {
    const total = v.length;
    for (const [k, alvo] of Object.entries(a.filtros || {})) {
      const l = Array.isArray(alvo) ? alvo : [alvo];
      v = v.filter((x) => l.some((y) => (y === null ? pega(x, k) == null : typeof y === "string" ? norm(pega(x, k)).includes(norm(y)) : pega(x, k) === y)));
    }
    const achados = v.length, soma = (l, k) => Math.round(l.reduce((s, x) => s + (Number(pega(x, k)) || 0), 0) * 100) / 100;
    const somas = a.somar?.length ? Object.fromEntries(a.somar.map((k) => [k, soma(v, k)])) : undefined;
    let grupos;
    if (a.agrupar) { const g = new Map(); for (const x of v) { const k = String(pega(x, a.agrupar) ?? "(vazio)"); g.has(k) ? g.get(k).push(x) : g.set(k, [x]); } grupos = [...g].map(([k, l]) => ({ grupo: k, itens: l.length, ...Object.fromEntries((a.somar || []).map((c) => [c, soma(l, c)])) })); }
    const lim = Math.max(0, Math.min(500, Number.isInteger(a.limite) ? a.limite : a.agrupar ? 0 : 50)), pula = Math.max(0, Number(a.pular) || 0);
    const itens = v.slice(pula, pula + lim).map((x) => (a.campos?.length && x && typeof x === "object" ? Object.fromEntries(a.campos.map((k) => [k, pega(x, k) ?? null])) : x));
    v = { total, achados, ...(somas ? { somas } : {}), ...(grupos ? { grupos } : {}), ...(lim ? { mostrando: itens.length, itens } : {}) };
  } else if (a.campos?.length && v && typeof v === "object") v = Object.fromEntries(a.campos.map((k) => [k, pega(v, k) ?? null]));
  if (JSON.stringify(v ?? null).length > MAX) {
    const base = v?.itens ? v.itens : v;
    return { aviso: "Resposta grande demais. Peça de novo com lista, campos, filtros ou limite.", ...(v?.achados != null ? { total: v.total, achados: v.achados, somas: v.somas } : {}),
      estrutura: Array.isArray(base) ? estrutura(base) : Object.fromEntries(Object.entries(base || {}).slice(0, 80).map(([k, x]) => [k, estrutura(x)])) };
  }
  return v;
}

async function chamar(metodo, c, parametros, corpo, u) {
  const url = new URL(`${BASE()}/api/${c}`);
  for (const [k, v] of Object.entries(parametros || {})) if (v != null) url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  for (const k of ["u", "_u", "usuarioId"]) url.searchParams.set(k, String(u.id));   // sempre a própria pessoa
  const env = metodo === "GET" ? undefined : JSON.stringify({ ...(corpo || {}), u: u.id, usuarioId: u.id, atorId: u.id });
  const r = await fetch(url, { method: metodo, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(55000), headers: { "x-ce-interno": chaveInterna(), "x-usuario-id": String(u.id), ...(env ? { "content-type": "application/json" } : {}) }, body: env });
  const tipo = r.headers.get("content-type") || "";
  if (!/json/.test(tipo)) { const n = (await r.arrayBuffer()).byteLength; return { status: r.status, ok: r.ok, dados: { arquivo: tipo || "sem tipo", tamanho: n, aviso: "A rota devolveu um arquivo ou página, não dados." } }; }
  return { status: r.status, ok: r.ok, dados: await r.json().catch(() => null) };
}

async function rotas(busca) {
  const raiz = path.join(process.cwd(), "app", "api"), l = [];
  const anda = async (d) => { for (const e of await fs.promises.readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) await anda(p); else if (e.name === "route.js") l.push(p); } };
  await anda(raiz);
  const b = norm(busca).split(/\s+/).filter(Boolean), out = [];
  for (const p of l.sort()) {
    const c = path.relative(raiz, path.dirname(p)).split(path.sep).join("/");
    if (VEDADAS.test(c)) continue;
    const s = await fs.promises.readFile(p, "utf8");
    const notas = s.split("\n").filter((x) => /^\s*\/\/ ?/.test(x)).map((x) => x.trim().replace(/^\/\/ ?/, "").slice(0, 260));
    if (b.length && !b.every((x) => norm(`${c} ${notas.join(" ")}`).includes(x))) continue;
    out.push({ rota: c, metodos: [...s.matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]).join(","), acoes: [...new Set([...s.matchAll(/acao\s*===?\s*"(\w+)"|case "(\w+)"/g)].map((m) => m[1] || m[2]))].slice(0, 40), notas: notas.slice(0, 14) });
  }
  if (out.length > 12) return { total: out.length, aviso: "Muitas rotas: refine a busca para ver os detalhes.", rotas: out.map((x) => `${x.rota} (${x.metodos})`) };
  return { total: out.length, rotas: out };
}

const OBJ = { type: "object", additionalProperties: true };
const CAMINHO = { type: "string", description: "rota sem /api, ex.: fin/titulos ou fin/titulos/4603" };
const ESCRITA = { caminho: CAMINHO, metodo: { type: "string", enum: ["POST", "PUT", "PATCH"] }, parametros: { ...OBJ, description: "query string" }, corpo: { ...OBJ, description: "JSON enviado; a identificação do usuário entra sozinha" }, campos: { type: "array", items: { type: "string" }, description: "campos da resposta a devolver" } };
export const FERRAMENTAS_GERAL = [
  { name: "listar_rotas", title: "Listar rotas do sistema", description: "Procura as rotas internas do ERP por palavra (ex.: 'titulos', 'pedido', 'estoque'): métodos, ações e notas de uso. Use antes de consultar uma rota desconhecida.",
    inputSchema: { type: "object", properties: { busca: { type: "string" } } }, annotations: { readOnlyHint: true } },
  { name: "consultar_sistema", title: "Consultar o sistema", description: "Lê (GET) qualquer área do ERP: financeiro, pedidos, produção, estoque, compras, RH, fiscal, KPIs. Peça só o necessário: 'lista' escolhe a lista dentro da resposta (ex.: periodo), 'campos' as colunas, 'filtros' o que procurar, 'somar' e 'agrupar' os totais. Sem isso, uma resposta grande volta só com a estrutura.",
    inputSchema: { type: "object", properties: { caminho: CAMINHO, parametros: { ...OBJ, description: "query string, ex.: {\"tipo\":\"PAGAR\",\"de\":\"2026-12\",\"ate\":\"2026-12\"}" }, lista: { type: "string" }, campos: { type: "array", items: { type: "string" } }, filtros: { ...OBJ, description: "{campo: valor}; texto = contém, sem acento; lista = qualquer um; aceita campo.sub" }, somar: { type: "array", items: { type: "string" } }, agrupar: { type: "string" }, limite: { type: "integer", minimum: 0, maximum: 500 }, pular: { type: "integer", minimum: 0 } }, required: ["caminho"] },
    annotations: { readOnlyHint: true } },
  { name: "alterar_sistema", title: "Alterar no sistema", description: "Cria ou altera registros pelas mesmas rotas e regras das telas, em nome do usuário. Só com pedido claro do usuário. Não exclui, não cancela e não envia nada para fora: para isso use acao_sensivel.",
    inputSchema: { type: "object", properties: ESCRITA, required: ["caminho", "metodo"] }, annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "acao_sensivel", title: "Excluir, cancelar ou enviar", description: "Exclusões, cancelamentos, alterações em lote, emissão de nota, remessa e envios (banco, WhatsApp, e-mail). ANTES mostre ao usuário exatamente o que será feito e espere o sim dele. Preencha 'confirmado' com o que ele confirmou.",
    inputSchema: { type: "object", properties: { ...ESCRITA, metodo: { type: "string", enum: ["POST", "PUT", "PATCH", "DELETE"] }, confirmado: { type: "string", minLength: 10, description: "o que o usuário confirmou, em uma frase" } }, required: ["caminho", "metodo", "confirmado"] }, annotations: { readOnlyHint: false, destructiveHint: true } },
];
export const ehGeral = (nome) => FERRAMENTAS_GERAL.some((f) => f.name === nome);
export async function geralLigado(u) {
  const x = await prisma.usuario.findUnique({ where: { id: u.id }, select: { isMaster: true, ativo: true, mcpGeral: true } }).catch(() => null);
  return !!(x?.isMaster && x.ativo && x.mcpGeral);
}

export async function executarGeral(nome, a, u) {
  if (!(await geralLigado(u))) return { error: "Acesso geral desligado. O master liga em Meu perfil › Conector do Claude." };
  if (nome === "listar_rotas") return rotas(a.busca);
  const { c, erro } = rotaLimpa(a.caminho);
  if (erro) return { error: erro };
  if (nome === "consultar_sistema") {
    const v = avaliar("GET", c, null, a.parametros);
    if (v.vedada || acoesDe(a.parametros).some((x) => SENSIVEL.test(x))) return { error: "Esta consulta executa uma ação: use a ferramenta de alteração ou a tela." };
    const r = await chamar("GET", c, a.parametros, null, u);
    return r.ok ? moldar(r.dados, a) : { error: r.dados?.error || `A rota respondeu ${r.status}.`, status: r.status };
  }
  const metodo = String(a.metodo || "").toUpperCase(), sens = nome === "acao_sensivel";
  if (!["POST", "PUT", "PATCH", ...(sens ? ["DELETE"] : [])].includes(metodo)) return { error: "Método inválido para esta ferramenta." };
  const v = avaliar(metodo, c, a.corpo, a.parametros);
  if (v.vedada) return { error: "Esta ação mexe em senhas, chaves ou certificados: só pela tela." };
  if (v.sensivel && !sens) return { error: "Ação sensível (exclui, cancela, mexe em lote ou envia para fora). Mostre ao usuário o que será feito, espere o sim dele e use acao_sensivel." };
  if (sens && String(a.confirmado || "").trim().length < 10) return { error: "Diga em 'confirmado' o que o usuário confirmou." };
  // o registro entra antes: sem registro, não altera
  const log = await prisma.mcpLog.create({ data: { usuarioId: u.id, metodo, caminho: c, sensivel: !!v.sensivel, confirmado: sens ? String(a.confirmado).slice(0, 500) : null, corpo: JSON.stringify(limpar({ ...(a.parametros ? { parametros: a.parametros } : {}), corpo: a.corpo || null })).slice(0, 8000) } });
  let r;
  try { r = await chamar(metodo, c, a.parametros, a.corpo, u); }
  catch (e) {
    await prisma.mcpLog.update({ where: { id: log.id }, data: { erro: String(e.message || e).slice(0, 300) } }).catch(() => null);
    return { error: `Sem resposta da rota (${e.message}). A alteração pode ter sido feita: consulte antes de repetir.`, registro: log.id };
  }
  await prisma.mcpLog.update({ where: { id: log.id }, data: { status: r.status, erro: r.ok ? null : String(r.dados?.error || "").slice(0, 300) || null } }).catch(() => null);
  return r.ok ? { ok: true, registro: log.id, resposta: moldar(r.dados, { campos: a.campos }) } : { error: r.dados?.error || `A rota respondeu ${r.status}.`, status: r.status, registro: log.id };
}
