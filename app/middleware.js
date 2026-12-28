// v1785 — nenhuma rota /api responde sem login. Quem entrou é decidido em /api/sessao (cookie assinado do login, serviço do PCP, KM ou o conector).
//   O id enviado pela tela (u, _u, usuarioId, x-usuario-id, deId) tem de ser o da sessão: ninguém age em nome de outro.
import { NextResponse } from "next/server";

export const config = { matcher: ["/api/:path*", "/servico/:path*"] };

// estas conferem o próprio token/chave dentro da rota
const PUBLICAS = /^(login|senha\/(esqueci|redefinir)|versao|sessao|dados-link\/[\w-]+|acompanhar\/[\w-]+|mcp\/(?!link$)[\w-]+|fin\/comprovantes\/enviar|ext\/(?!solicitacao\/script$)[\w/-]+)$/;
const COM_CHAVE = /^(financeiro\/(?!tokens$)[\w/-]+|agenda\/tarefas(\/[\w-]+)?|rotas|rotas\/montar|rotas\/demandas(\/[\w-]+)?)$/;   // x-api-key de agente externo
// a tela de serviço do PCP (Silk/Bordado) só usa isto
const DO_SERVICO = /^(pp(\/(lancamento|catalogo|\d+))?|clientes|vendedores|arquivos|cadastros\/destinatario|nort\/clientes|itens-padrao(\/(os|\d+))?|fpp\/\d+\/anexos|dados-link)$/;
const DO_KM = /^km\/(sync|produtos|clientes|consulta)$/;
// usuário do portal do cliente e usuário "estoque": o que cada um pode chamar
const DO_CLIENTE = /^(portal(\/|$)|dados-link|arquivos$|nort\/clientes$|push$|alertas$|usuarios\/(lista|\d+)$|mensagens(\/|$)|cadastros\/destinatario$|versao$)/;
const FORA_DO_ESTOQUE = /^(fin|financeiro|fpp|crm|rh|kpi|km|sistema|reuniao|estrategia|tributario|backup|uploads|acervo|comercial|mensagens|email|adm|portal)(\/|$)/;

const cache = new Map();   // cookie → { r, ate }: 20 s
const nao = (status, error, extra = {}) => NextResponse.json({ error, ...extra }, { status, headers: { "Cache-Control": "no-store", ...(status === 401 ? { "x-ce-sessao": "fim" } : {}) } });
const fim = () => nao(401, "Sua sessão terminou. Entre de novo.", { entrarDeNovo: true });

async function quem(req, svc) {
  const cookie = req.cookies.get("ce_sessao")?.value || "", interno = req.headers.get("x-ce-interno") || "", km = req.headers.get("x-km-token") || "";
  const so = cookie && !interno && !km && !svc;
  if (so) { const c = cache.get(cookie); if (c && c.ate > Date.now()) return c.r; }
  if (!cookie && !interno && !km && !svc) return null;
  const r = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/sessao`, { cache: "no-store", headers: { ...(cookie ? { cookie: `ce_sessao=${cookie}` } : {}), ...(interno ? { "x-ce-interno": interno } : {}), ...(km ? { "x-km-token": km } : {}), ...(svc ? { "x-ce-svc": svc } : {}) } });
  if (!r.ok) throw new Error(`sessao ${r.status}`);
  const j = await r.json(), q = j.tipo ? j : null;
  if (so && q) { if (cache.size > 2000) cache.clear(); cache.set(cookie, { r: q, ate: Date.now() + 20000 }); }
  return q;
}
const vazio = (v) => v == null || ["", "0", "undefined", "null", "NaN"].includes(String(v));

export async function middleware(req) {
  const { pathname, searchParams: sp } = req.nextUrl;
  if (pathname.startsWith("/servico/")) {   // o link do PCP libera as rotas da tela de serviço neste navegador (12 h)
    const t = pathname.split("/")[2], setor = String(sp.get("setor") || "").toLowerCase(), r = NextResponse.next();
    if (/^[a-f0-9]{16,64}$/.test(t || "") && /^[a-z]+$/.test(setor)) r.cookies.set("ce_servico", `svc:${t}:${setor}`, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 43200 });
    return r;
  }
  const p = pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  if (PUBLICAS.test(p)) return NextResponse.next();
  const ids = [sp.get("u"), sp.get("_u"), sp.get("usuarioId"), req.headers.get("x-usuario-id")].filter((v) => !vazio(v));
  if (req.headers.get("x-api-key") && COM_CHAVE.test(p) && !ids.length) return NextResponse.next();
  try {
    // o que a tela mandou como identidade "svc:…" (ou o cookie da tela de serviço, quando não há login)
    const svcId = ids.find((v) => v.startsWith("svc:"));
    const q = await quem(req, svcId || (req.cookies.get("ce_sessao") ? "" : req.cookies.get("ce_servico")?.value || ""));
    if (!q) return fim();
    if (q.tipo === "INTERNO") return NextResponse.next();
    if (q.tipo === "KM") return DO_KM.test(p) && !ids.length ? NextResponse.next() : fim();
    if (q.tipo === "SERVICO") {
      if (!DO_SERVICO.test(p)) return nao(403, "A tela de serviço não acessa esta área.");
      return ids.every((v) => v.startsWith("svc:")) ? NextResponse.next() : fim();
    }
    if (ids.some((v) => String(v) !== String(q.id))) return fim();
    if (q.perfil === "CLIENTE" && !DO_CLIENTE.test(p)) return nao(403, "Sem acesso a esta área.");
    if (q.perfil === "ESTOQUE" && FORA_DO_ESTOQUE.test(p)) return nao(403, "Sem acesso a esta área.");
    if (!["GET", "HEAD"].includes(req.method) && /json|text\/plain|^$/i.test(req.headers.get("content-type") || "") && !/^arquivos$/.test(p)) {
      const t = await req.clone().text();
      if (/"(usuarioId|atorId|deId)"/.test(t)) {
        let b = null; try { b = JSON.parse(t); } catch { /* a rota responde */ }
        if (b && typeof b === "object") for (const k of ["usuarioId", "atorId", ...(p.startsWith("mensagens") ? ["deId"] : [])]) if (!vazio(b[k]) && String(b[k]) !== String(q.id)) return fim();
      }
    }
    return NextResponse.next();
  } catch (e) {
    console.error("[sessao]", e.message);
    return nao(503, "Não consegui conferir o acesso. Tente de novo.");
  }
}
