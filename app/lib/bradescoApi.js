// v1438 — API de Cobrança Bradesco (Bradesco Developers): base da integração direta, sem remessa/retorno.
//   · credenciais (client ID / secret) cifradas no banco; o certificado A1 é o MESMO da NF-e (Dados › Tributário › Emitente),
//     usado no TLS mútuo (mTLS) com o banco
//   · token OAuth2 (client_credentials sobre mTLS), guardado em memória até vencer
//   · fila: as instruções do boleto (BoletoInstrucao PENDENTE) são as mesmas da remessa — com a API ligada, saem na hora pela API;
//     o que falhar continua PENDENTE e pode ir pela remessa CNAB (plano B)
//   · webhook: /api/ext/bradesco/cobranca?t=TOKEN guarda cada aviso do banco (BancoEvento)
//   · log de cada chamada (BancoApiLog)
//   O corpo de cada operação (registro, alteração, baixa…) segue o manual da API entregue na homologação: até lá
//   LAYOUT_PRONTO = false e nada é enviado — a cobrança continua 100% pela remessa.
import crypto from "crypto";
import https from "https";
import { prisma } from "@/lib/prisma";

const K = "COBRANCA|BRADESCO|API";
export const LAYOUT_PRONTO = false;
export const AMBIENTES = {
  HOMOLOGACAO: "https://openapisandbox.prebanco.com.br",
  PRODUCAO: "https://openapi.bradesco.com.br",
};
export const OPERACOES = {
  REGISTRO: "Registrar boleto", VENCIMENTO: "Alterar vencimento", VALOR: "Alterar valor", ABATIMENTO: "Conceder abatimento",
  CANC_ABATIMENTO: "Cancelar abatimento", BAIXA: "Baixar / cancelar", PROTESTO: "Protestar", SUSTAR: "Sustar protesto", CONSULTA: "Consultar título",
};
const PADRAO = {
  ativo: false, ambiente: "HOMOLOGACAO", clientId: "", tokenPath: "/auth/server-mtls/v2/token", baseUrl: {}, paths: {},
  webhookToken: null, ultimoTeste: null,
};

// ---------- cifra das credenciais (mesma ideia do certificado da NF-e) ----------
function chave() { return crypto.createHash("sha256").update(`bradesco-api|${process.env.NFE_CERT_KEY || process.env.DATABASE_URL || "ce"}`).digest(); }
function cifrar(txt) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", chave(), iv);
  const enc = Buffer.concat([c.update(String(txt), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
function decifrar(s) {
  const [iv, tag, enc] = String(s).split(".").map((x) => Buffer.from(x, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", chave(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

async function lerCfg() {
  const r = await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null);
  let v = {}; try { v = JSON.parse(r?.valor || "{}"); } catch {}
  return { ...PADRAO, ...v };
}
async function gravarCfg(v) {
  const valor = JSON.stringify(v);
  await prisma.finConfig.upsert({ where: { chave: K }, create: { chave: K, valor }, update: { valor } });
}
const baseUrl = (c) => (c.baseUrl?.[c.ambiente] || AMBIENTES[c.ambiente] || AMBIENTES.HOMOLOGACAO).replace(/\/+$/, "");

// configuração para a tela (sem segredo)
export async function configApi() {
  const c = await lerCfg();
  if (!c.webhookToken) { c.webhookToken = crypto.randomBytes(18).toString("hex"); await gravarCfg(c); }
  let cert = null;
  try { const { infoCertificados } = await import("@/lib/nfeCert"); cert = (await infoCertificados()).MERIDIAN || null; } catch { cert = null; }
  const { segredo, ...pub } = c;
  const [pend, falhas] = await Promise.all([
    prisma.boletoInstrucao.count({ where: { status: "PENDENTE" } }).catch(() => 0),
    prisma.bancoApiLog.count({ where: { ok: false, createdAt: { gte: new Date(Date.now() - 7 * 864e5) } } }).catch(() => 0),
  ]);
  const log = await prisma.bancoApiLog.findMany({ orderBy: { id: "desc" }, take: 15, select: { id: true, operacao: true, tituloId: true, ok: true, status: true, ms: true, erro: true, createdAt: true } }).catch(() => []);
  return {
    ...pub, temSecret: !!segredo, baseAtual: baseUrl(c), ambientes: AMBIENTES, operacoes: OPERACOES, layoutPronto: LAYOUT_PRONTO,
    certificado: cert, pendentes: pend, falhas7d: falhas, log,
    webhookPath: `/api/ext/bradesco/cobranca?t=${c.webhookToken}`,
  };
}

export async function salvarConfigApi(p, quem) {
  const c = await lerCfg();
  if (p.ambiente !== undefined) { if (!AMBIENTES[p.ambiente]) return { error: "Ambiente inválido." }; c.ambiente = p.ambiente; tokenCache = null; }
  if (p.clientId !== undefined) { c.clientId = String(p.clientId || "").trim(); tokenCache = null; }
  if (p.clientSecret) { c.segredo = cifrar(String(p.clientSecret).trim()); tokenCache = null; }
  if (p.tokenPath !== undefined) c.tokenPath = String(p.tokenPath || PADRAO.tokenPath).trim();
  if (p.baseUrl && typeof p.baseUrl === "object") {
    for (const [amb, url] of Object.entries(p.baseUrl)) {
      if (!AMBIENTES[amb]) continue;
      const u = String(url || "").trim();
      if (u && !/^https:\/\/[^\s]+$/i.test(u)) return { error: `Endereço do ambiente ${amb} inválido (precisa começar com https://).` };
      c.baseUrl = { ...(c.baseUrl || {}), [amb]: u || undefined };
    }
  }
  if (p.paths && typeof p.paths === "object") {
    c.paths = { ...(c.paths || {}) };
    for (const [op, path] of Object.entries(p.paths)) if (OPERACOES[op]) c.paths[op] = String(path || "").trim() || undefined;
  }
  if (p.ativo !== undefined) {
    if (p.ativo && !LAYOUT_PRONTO) return { error: "O envio pela API só liga depois da homologação com o banco (layout das operações). Até lá a cobrança segue pela remessa." };
    if (p.ativo && c.ultimoTeste?.ok !== true) return { error: "Teste a conexão com sucesso antes de ligar o envio pela API." };
    c.ativo = !!p.ativo;
  }
  if (p.novoWebhook) c.webhookToken = crypto.randomBytes(18).toString("hex");
  c.atualizadoPor = quem || null; c.atualizadoEm = new Date().toISOString();
  await gravarCfg(c);
  return { ok: true, config: await configApi() };
}

// ---------- HTTP com TLS mútuo ----------
async function agente() {
  const { certificado } = await import("@/lib/nfeCert");
  const c = await certificado("MERIDIAN");
  return new https.Agent({ key: c.keyPem, cert: [c.certPem, ...(c.cadeia || [])].join("\n"), keepAlive: true });
}
function requisicao(url, { method = "GET", headers = {}, body = null, agent }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({ hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method, headers, agent, timeout: 30000 }, (res) => {
      const ch = [];
      res.on("data", (d) => ch.push(d));
      res.on("end", () => {
        const txt = Buffer.concat(ch).toString("utf8");
        let json = null; try { json = JSON.parse(txt); } catch {}
        resolve({ status: res.statusCode, txt, json });
      });
    });
    req.on("timeout", () => req.destroy(new Error("o banco não respondeu em 30 s")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}
const corta = (s, n = 4000) => (s == null ? null : String(s).slice(0, n));
async function registrarLog(d) {
  await prisma.bancoApiLog.create({ data: { banco: "237", ...d, req: corta(d.req), resp: corta(d.resp), erro: corta(d.erro, 500) } }).catch(() => null);
}

// ---------- token ----------
let tokenCache = null;   // { amb, token, ate }
export async function obterToken({ forcar = false } = {}) {
  const c = await lerCfg();
  if (!c.clientId || !c.segredo) throw new Error("Informe o client ID e o client secret do Bradesco Developers.");
  if (!forcar && tokenCache && tokenCache.amb === c.ambiente && tokenCache.ate > Date.now() + 60000) return tokenCache.token;
  const agent = await agente();
  const body = new URLSearchParams({ grant_type: "client_credentials", client_id: c.clientId, client_secret: decifrar(c.segredo) }).toString();
  const t0 = Date.now();
  let r;
  try {
    r = await requisicao(baseUrl(c) + c.tokenPath, { method: "POST", agent, body, headers: { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(body) } });
  } catch (e) {
    await registrarLog({ operacao: "TOKEN", ok: false, ms: Date.now() - t0, erro: e.message });
    throw new Error(`Sem conexão com o Bradesco: ${e.message}`);
  }
  const tok = r.json?.access_token;
  await registrarLog({ operacao: "TOKEN", ok: !!tok, status: r.status, ms: Date.now() - t0, resp: tok ? JSON.stringify({ ...r.json, access_token: "***" }) : r.txt, erro: tok ? null : `HTTP ${r.status}` });
  if (!tok) throw new Error(`O Bradesco recusou o acesso (HTTP ${r.status}): ${r.json?.error_description || r.json?.message || r.json?.error || r.txt.slice(0, 200) || "sem detalhe"}`);
  tokenCache = { amb: c.ambiente, token: tok, ate: Date.now() + (Number(r.json.expires_in) || 3600) * 1000 };
  return tok;
}

export async function testarConexao(quem) {
  const c = await lerCfg();
  let res;
  try {
    await obterToken({ forcar: true });
    res = { ok: true, em: new Date().toISOString(), por: quem || null, ambiente: c.ambiente, msg: `Conectado ao ${c.ambiente === "PRODUCAO" ? "ambiente de produção" : "ambiente de homologação"}: token válido até ${new Date(tokenCache.ate).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })}.` };
  } catch (e) { res = { ok: false, em: new Date().toISOString(), por: quem || null, ambiente: c.ambiente, msg: e.message }; }
  await gravarCfg({ ...(await lerCfg()), ultimoTeste: res });
  return res;
}

// chamada autenticada à API (usada pelas operações depois da homologação)
export async function chamar(operacao, metodo, path, corpo, { tituloId = null, instrucaoId = null } = {}) {
  const c = await lerCfg();
  const token = await obterToken();
  const agent = await agente();
  const body = corpo == null ? null : JSON.stringify(corpo);
  const t0 = Date.now();
  let r;
  try {
    r = await requisicao(baseUrl(c) + path, { method: metodo, agent, body, headers: {
      Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}) } });
  } catch (e) {
    await registrarLog({ operacao, tituloId, instrucaoId, ok: false, ms: Date.now() - t0, req: body, erro: e.message });
    throw e;
  }
  const ok = r.status >= 200 && r.status < 300;
  await registrarLog({ operacao, tituloId, instrucaoId, ok, status: r.status, ms: Date.now() - t0, req: body, resp: r.txt, erro: ok ? null : `HTTP ${r.status}` });
  if (r.status === 401) tokenCache = null;
  return { ok, status: r.status, json: r.json, txt: r.txt };
}

// ---------- fila: instruções pendentes saem pela API ----------
// montar(instrucao, titulo) → { metodo, path, corpo } e ler(resposta) → { confirmado, nossoNumero?, linhaDigitavel?, codigoBarras?, msg }
//   preenchidos na homologação, com o manual da API de Cobrança.
const LAYOUT = {};

export async function enviarPendentes({ quem = null, ids = null } = {}) {
  const c = await lerCfg();
  if (!c.ativo || !LAYOUT_PRONTO) return { ok: false, enviadas: 0, motivo: "Envio pela API desligado — as instruções seguem pela remessa." };
  const pend = await prisma.boletoInstrucao.findMany({ where: { status: "PENDENTE", ...(ids ? { id: { in: ids.map(Number) } } : {}) }, orderBy: { id: "asc" }, take: 50 });
  let enviadas = 0; const erros = [];
  for (const i of pend) {
    const L = LAYOUT[i.tipo];
    if (!L) continue;   // operação sem layout: fica para a remessa
    const t = await prisma.finTitulo.findUnique({ where: { id: i.tituloId } });
    if (!t) continue;
    try {
      const { metodo, path, corpo } = await L.montar(i, t, c);
      const r = await chamar(i.tipo, metodo, c.paths?.[i.tipo] || path, corpo, { tituloId: t.id, instrucaoId: i.id });
      const lido = L.ler(r);
      if (!r.ok || !lido.confirmado) throw new Error(lido.msg || `HTTP ${r.status}`);
      await prisma.boletoInstrucao.update({ where: { id: i.id }, data: { status: "CONFIRMADA", retornoTxt: `API BRADESCO · ${lido.msg || "confirmada"} · ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`.slice(0, 500) } });
      if (i.tipo === "REGISTRO") await prisma.finTitulo.update({ where: { id: t.id }, data: { cobranca: "REGISTRADO", registradoEm: new Date(), registradoRetorno: "API", atualizadoPorNome: quem || "API BRADESCO" } });
      enviadas++;
    } catch (e) {
      erros.push(`${t.titulo}: ${e.message}`);
      await prisma.boletoInstrucao.update({ where: { id: i.id }, data: { retornoTxt: `API: ${e.message} — segue para a remessa`.slice(0, 500) } }).catch(() => null);
    }
  }
  return { ok: true, enviadas, erros };
}

// v1438 — com a API ligada, a fila é varrida a cada 5 minutos (e logo depois de cada instrução nova)
let agendado = false;
export function agendarApiBradesco() {
  if (agendado) return; agendado = true;
  setInterval(() => { enviarPendentes({ quem: "API BRADESCO" }).catch((e) => console.error("[v1438] api bradesco:", e.message)); }, 5 * 60 * 1000);
}

// ---------- webhook ----------
export async function receberWebhook(token, corpo, cabecalhos) {
  const c = await lerCfg();
  if (!c.webhookToken || token !== c.webhookToken) return { ok: false, status: 403 };
  await prisma.bancoEvento.create({ data: { banco: "237", origem: "COBRANCA", dados: corpo ?? {}, cabecalhos: cabecalhos || {} } });
  return { ok: true, status: 200 };
}
