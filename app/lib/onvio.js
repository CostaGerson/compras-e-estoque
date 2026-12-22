// v1736 — acesso ao Portal do Cliente da contabilidade (Onvio / Thomson Reuters), só leitura.
//   · usuário, senha e a sessão ficam cifrados no banco (AES-256-GCM); a senha nunca volta para a tela
//   · entra pela mesma página de login do portal (auth.thomsonreuters.com). Pediu código de verificação → para e espera o master
//     digitar o código na tela; pediu CAPTCHA → para e avisa (não tenta contornar)
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

const K = "PORTAL|ONVIO", SITE = "https://onvio.com.br", AUTH = "https://auth.thomsonreuters.com";
const VOLTA = `${SITE}/clientcenter/pt/auth?r=%2Fhome`;
const permitido = (u) => { const h = new URL(u).hostname; return new URL(u).protocol === "https:" && (h === "onvio.com.br" || h === "auth.thomsonreuters.com"); };

function chave() { return crypto.createHash("sha256").update(`portal-onvio|${process.env.NFE_CERT_KEY || process.env.DATABASE_URL || "ce"}`).digest(); }
export function cifrar(txt) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", chave(), iv);
  const enc = Buffer.concat([c.update(String(txt), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
export function decifrar(s) {
  const [iv, tag, enc] = String(s).split(".").map((x) => Buffer.from(x, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", chave(), iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export async function lerCfg() {
  const r = await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null);
  try { return JSON.parse(r?.valor || "{}"); } catch { return {}; }
}
export async function gravarCfg(muda) {
  const v = { ...(await lerCfg()), ...muda };
  const valor = JSON.stringify(v);
  await prisma.finConfig.upsert({ where: { chave: K }, create: { chave: K, valor }, update: { valor } });
  return v;
}
// para a tela: sem senha, sem sessão
export async function infoOnvio() {
  const c = await lerCfg();
  const masc = String(c.usuario || "").replace(/^(.{2})[^@]*/, "$1•••");   // v1739 — a tela recebe só mascarado
  return { usuario: masc, temSenha: !!c.senha, situacao: c.situacao || (c.senha ? "PRONTO" : "SEM_ACESSO"), mensagem: c.mensagem || null, ultimo: c.ultimo || null, ultimaOk: c.ultimaOk || null, salvoPor: c.salvoPor || null, salvoEm: c.salvoEm || null, emailVistoEm: c.emailVistoEm || null, emailAtivo: !!c.emailVistoEm && Date.now() - Date.parse(c.emailVistoEm) < 10 * 60e3 };
}
export async function salvarAcesso({ usuario, senha, quem }) {
  const c = await lerCfg();
  const u = String(usuario || "").trim() || c.usuario || "";
  if (!u || (!senha && !c.senha)) throw new Error("Informe o usuário e a senha do portal.");
  await gravarCfg({ usuario: u, ...(senha ? { senha: cifrar(senha) } : {}), sessao: null, pendente: null, situacao: "PRONTO", mensagem: null, tentativas: null, salvoPor: quem || null, salvoEm: new Date().toISOString() });
}
export async function apagarAcesso() { await prisma.finConfig.deleteMany({ where: { chave: K } }); }

export class ErroPortal extends Error { constructor(situacao, msg) { super(msg); this.situacao = situacao; } }

// ---------- navegação com cookies ----------
class Navegador {
  constructor(jar) { this.jar = jar || {}; }
  guardar(url, res) {
    const h = new URL(url).hostname;
    for (const c of res.headers.getSetCookie?.() || []) {
      const [par, ...at] = c.split(";"), i = par.indexOf("=");
      const nome = par.slice(0, i).trim(), val = par.slice(i + 1).trim();
      const j = (this.jar[h] ||= {});
      if (!val || at.some((a) => /max-age=0\b/i.test(a)) || at.some((a) => /expires=.*(1970|2000)/i.test(a))) delete j[nome]; else j[nome] = val;
    }
  }
  async ir(url, op = {}) {
    if (!permitido(url)) throw new ErroPortal("ERRO", `o portal levou para um endereço fora do Onvio (${new URL(url).hostname})`);
    const ck = Object.entries(this.jar[new URL(url).hostname] || {}).map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(45000), ...op, headers: { "User-Agent": "Mozilla/5.0 (compatible; ERP-Meridian/1.0; acesso do proprio cliente)", "Accept-Language": "pt-BR,pt;q=0.9", ...(ck ? { Cookie: ck } : {}), ...(op.headers || {}) } });
    this.guardar(url, res);
    return res;
  }
  // segue os redirecionamentos até uma página; para quando chega a volta do portal com o código da sessão
  async pagina(url, op) {
    for (let n = 0; n < 15; n++) {
      const cod = this.volta(url); if (cod) return { cod };
      const res = await this.ir(url, op); op = undefined;
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) { url = new URL(loc, url).href; continue; }
      return { url, status: res.status, html: await res.text() };
    }
    throw new ErroPortal("ERRO", "o login do portal entrou em laço de redirecionamento");
  }
  volta(url) {
    const u = new URL(url);
    if (u.hostname !== "onvio.com.br" || !/\/auth\b/.test(u.pathname) || !u.searchParams.get("code")) return null;
    return { code: u.searchParams.get("code"), state: u.searchParams.get("state") || "" };
  }
}

const ent = (s) => String(s || "").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (tag, n) => { const m = tag.match(new RegExp(`\\s${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")); return m ? ent(m[1] ?? m[2] ?? m[3]) : null; };
export function formularios(html) {
  return [...String(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)].map((m) => ({
    action: attr(` ${m[1]}`, "action"), metodo: (attr(` ${m[1]}`, "method") || "get").toUpperCase(),
    campos: [...m[2].matchAll(/<input\b[^>]*>/gi)].map((i) => ({ nome: attr(i[0], "name"), tipo: (attr(i[0], "type") || "text").toLowerCase(), valor: attr(i[0], "value") || "" })).filter((c) => c.nome),
    botoes: [...m[2].matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)].map((b) => ({ nome: attr(` ${b[1]}`, "name"), valor: attr(` ${b[1]}`, "value") || "", texto: textoPag(b[2]).slice(0, 60) })),
  }));
}
const enviar = (campos, extra) => {
  const p = new URLSearchParams();
  for (const c of campos) if (c.tipo === "hidden" && !(c.nome in extra)) p.append(c.nome, c.valor);
  for (const [k, v] of Object.entries(extra)) p.append(k, v);
  return { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: AUTH }, body: p.toString() };
};
const textoPag = (html) => ent(String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

// v1740 — só vale como verificação humana quando ela está NA TELA (campo ou caixa do desafio); a palavra "captcha" em scripts,
// estilos e textos de configuração da página não conta. Achou → para: o sistema não resolve nem contorna.
export function pedeCaptcha(html) {
  const tela = String(html || "").replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<template[\s\S]*?<\/template>/gi, " ");
  for (const [tag] of tela.matchAll(/<(?:input|div|iframe|img|section)\b[^>]*>/gi)) {
    if (/\sname\s*=\s*["']?(captcha|g-recaptcha-response|h-captcha-response|cf-turnstile-response|arkose)/i.test(tag)) return "campo de captcha";
    const prov = tag.match(/data-captcha-provider\s*=\s*["']?([\w-]+)/i); if (prov) return prov[1];
    if (/data-captcha-sitekey|class\s*=\s*["'][^"']*(g-recaptcha|h-captcha|cf-turnstile)|src\s*=\s*["'][^"']*(recaptcha|hcaptcha|challenges\.cloudflare|arkoselabs)/i.test(tag)) return "desafio na página";
  }
  return null;
}

// anda pelas telas do login a partir da página atual; devolve { code, state }
async function percorrer(nav, p, cred, codigo) {
  const vistos = {};
  for (let n = 0; n < 12; n++) {
    if (p.cod) return p.cod;
    const caminho = new URL(p.url).pathname, forms = formularios(p.html), txt = textoPag(p.html);
    vistos[caminho] = (vistos[caminho] || 0) + 1;
    // formulário de volta para o Onvio (code + state)
    const volta = forms.find((f) => f.action && /onvio\.com\.br/.test(f.action) && f.campos.some((c) => c.nome === "code"));
    if (volta) { p = await nav.pagina(new URL(volta.action, p.url).href, { ...enviar(volta.campos.map((c) => ({ ...c, tipo: "hidden" })), {}) }); continue; }
    const cap = pedeCaptcha(p.html);
    if (cap) throw new ErroPortal("CAPTCHA", `o portal pediu a verificação de “não sou um robô” (${cap}, em ${caminho}); o sistema não passa por ela`);
    const f = forms.find((x) => x.campos.some((c) => ["username", "password", "code"].includes(c.nome))) || forms.find((x) => x.metodo === "POST");
    const url = () => new URL(f?.action || p.url, p.url).href;
    if (/\/login\/identifier/.test(caminho)) {
      if (vistos[caminho] > 1) throw new ErroPortal("SENHA", "o portal não aceitou o usuário");
      p = await nav.pagina(url(), enviar(f.campos, { username: cred.usuario, action: "default" })); continue;
    }
    if (/\/u\/login(\/password)?\/?$/.test(caminho)) {
      if (vistos[caminho] > 1 || p.status === 400) throw new ErroPortal("SENHA", /bloque|locked|too many|muitas tentativas/i.test(txt) ? "conta bloqueada por excesso de tentativas no portal" : "usuário ou senha não aceitos pelo portal");
      p = await nav.pagina(url(), enviar(f.campos, { username: cred.usuario, password: cred.senha, action: "default" })); continue;
    }
    if (/\/u\/mfa/.test(caminho)) {
      if (f && f.campos.some((c) => c.nome === "code")) {
        if (codigo && !vistos.cod) { vistos.cod = 1; p = await nav.pagina(url(), enviar(f.campos, { code: codigo, rememberBrowser: "true", action: "default" })); continue; }
        const e = new ErroPortal("CODIGO", codigo ? "código não aceito — digite o novo código" : `o portal pediu o código de verificação${/e-?mail/i.test(txt) ? " enviado por e-mail" : /sms|telefone|phone/i.test(txt) ? " enviado por SMS" : " do aplicativo autenticador"}`);
        e.pendente = { url: p.url, html: p.html }; throw e;
      }
      // v1741 — lista de métodos: escolhe um que seja por código (app, e-mail, SMS); tela de aprovação/chave: abre a lista de métodos
      const bs = forms.flatMap((x) => x.botoes.filter((b) => b.nome).map((b) => ({ ...b, form: x })));
      const porCodigo = [/^otp/i, /^email/i, /^sms/i, /^phone/i].map((rx) => bs.find((b) => b.nome === "action" && rx.test(b.valor))).find(Boolean);
      const outro = bs.find((b) => b.nome === "action" && /pick-authenticator|try-another/i.test(b.valor));
      const vai = porCodigo && !vistos.met ? porCodigo : outro && !vistos.outro ? outro : null;
      if (vai) {
        vistos[vai === porCodigo ? "met" : "outro"] = 1;
        p = await nav.pagina(new URL(vai.form.action || p.url, p.url).href, enviar(vai.form.campos, { action: vai.valor })); continue;
      }
      throw new ErroPortal("MFA", `o portal só ofereceu verificação sem código (tela ${caminho.split("/").pop()}; opções: ${bs.map((b) => b.valor || b.texto).filter(Boolean).slice(0, 8).join(", ") || "nenhuma"})`);
    }
    if (/passkey|webauthn/.test(caminho) && f && !vistos.pk) { vistos.pk = 1; p = await nav.pagina(url(), enviar(f.campos, { action: "abort-passkey-enrollment" })); continue; }
    throw new ErroPortal("ERRO", `tela de login não reconhecida (${new URL(p.url).hostname}${caminho}, ${p.status}): ${txt.slice(0, 160)}`);
  }
  throw new ErroPortal("ERRO", "o login do portal não terminou");
}

async function abrirSessao(nav, cod) {
  const r = await nav.ir(`${SITE}/api/security/v1/oidc/auth-code/session?code=${encodeURIComponent(cod.code)}&state=${encodeURIComponent(cod.state)}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.tokenValue) throw new ErroPortal(/MFA/.test(JSON.stringify(j.errors || "")) ? "MFA" : "ERRO", `o portal não abriu a sessão (${r.status}${j.errors?.[0]?.reason ? ` ${j.errors[0].reason}` : ""})`);
  const r2 = await nav.ir(`${SITE}/api/security/v3/sessions/jwt`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${j.tokenValue}` } });
  const j2 = await r2.json().catch(() => ({}));
  if (!r2.ok || !j2.LongToken) throw new ErroPortal("ERRO", `o portal não liberou o acesso (${r2.status})`);
  return j2.LongToken;
}

const API = (nav, token) => ({
  async json(path) {
    const r = await nav.ir(SITE + path, { headers: { Accept: "application/json", Authorization: `UDSLongToken ${token}` } });
    if (r.status === 401 || r.status === 403) throw new ErroPortal("SESSAO", "sessão vencida");
    if (!r.ok) throw new ErroPortal("ERRO", `o portal respondeu ${r.status} ao listar os documentos`);
    return r.json();
  },
  async arquivo(pasta, id) {
    const r = await nav.ir(`${SITE}/api/storage/v1/folders/${encodeURIComponent(pasta)}/documents/${encodeURIComponent(id)}`, { headers: { Authorization: `UDSLongToken ${token}` } });
    if (!r.ok) throw new ErroPortal("ERRO", `o portal respondeu ${r.status} ao baixar o arquivo`);
    return Buffer.from(await r.arrayBuffer());
  },
});

// entra no portal (aproveita a sessão guardada). codigo = código de verificação digitado pelo master
export async function entrar({ codigo } = {}) {
  const c = await lerCfg();
  if (!c.usuario || !c.senha) throw new ErroPortal("SEM_ACESSO", "cadastre o usuário e a senha do portal");
  let s = {}; try { s = c.sessao ? JSON.parse(decifrar(c.sessao)) : {}; } catch { s = {}; }
  const nav = new Navegador(s.jar);
  const guardar = (muda) => gravarCfg({ sessao: cifrar(JSON.stringify({ jar: nav.jar, token: muda.token ?? null })), pendente: muda.pendente ? cifrar(JSON.stringify(muda.pendente)) : null, pendenteEm: muda.pendente ? new Date().toISOString() : null });
  if (s.token && !codigo) {
    try { const api = API(nav, s.token); await api.json("/api/storage/v1/containers/documents?from=1&pageSize=1"); return api; }
    catch (e) { if (e.situacao !== "SESSAO") throw e; }
  }
  const cred = { usuario: c.usuario, senha: decifrar(c.senha) };
  try {
    let p;
    if (codigo && c.pendente) p = { ...JSON.parse(decifrar(c.pendente)), status: 200 };
    else {
      const r = await nav.ir(`${SITE}/api/security/v1/oidc/login`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ type: "clientcenter", sp: "clientcenter", lang: "pt-BR", redirectUri: VOLTA }) });
      const corpo = await r.text();
      const url = r.headers.get("location") || corpo.match(/https:\/\/auth\.thomsonreuters\.com\/[^"'\s\\]+/)?.[0]?.replace(/\\u0026/g, "&");
      if (!url) throw new ErroPortal("ERRO", `o portal não informou o endereço do login (${r.status})`);
      p = await nav.pagina(new URL(ent(url), SITE).href);
    }
    const cod = await percorrer(nav, p, cred, codigo);
    const token = await abrirSessao(nav, cod);
    await guardar({ token });
    return API(nav, token);
  } catch (e) {
    if (e.situacao === "CODIGO") await guardar({ pendente: e.pendente });
    throw e;
  }
}

// documentos do portal, do mais novo para o mais antigo → [{ id, pasta, nome, path, criado }]
export async function listarDocumentos(api, desde) {
  const out = [];
  for (let p = 1; p <= 20; p++) {
    const j = await api.json(`/api/storage/v1/containers/documents?from=${p}&pageSize=100&loadParent=true&sort=createdDate:desc`);
    const itens = j.data?.items || [];
    for (const d of itens) {
      const a = []; for (let q = d.parentItem; q; q = q.parentItem) a.unshift(q.name);
      out.push({ id: d.id, pasta: d.parentId, nome: d.name, path: a.join("/"), criado: d.createdDate, vencimento: String(d.customFields?.dueDate || "").slice(0, 10) || null });
    }
    if (!j.data?.hasMore || !itens.length || (desde && itens.at(-1).createdDate < desde)) break;
  }
  return out;
}
