"use client";
// v1376 — o sistema se atualiza sozinho: toda gravação bem-sucedida (POST/PUT/PATCH/DELETE em /api) avisa as telas abertas
//   (nesta aba e nas outras), que releem os dados. Sem F5 depois de emitir NF, lançar conta, cancelar etc.
import { useEffect, useRef } from "react";

const IGNORAR = /\/api\/(login|senha|mensagens|alertas|usuarios\/\d+$|tarefas\/(play|stop|sessao)|presenca|log|ext\/)/;
const SO_LEITURA = /"acao"\s*:\s*"(analisar|consultar|preview|simular|conferir|ler|listar|parse)/i;

export function avisarMudanca(origem = "") {
  try { window.dispatchEvent(new CustomEvent("ce:dados", { detail: origem })); } catch {}
  try { const bc = new BroadcastChannel("ce-dados"); bc.postMessage(origem || Date.now()); bc.close(); } catch {}
}

export function instalarAtualizacaoAuto() {
  if (typeof window === "undefined" || window.__ceAtualiza) return;
  window.__ceAtualiza = true;
  const orig = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const resp = await orig(input, init);
    // v1785 — sessão terminou: volta para a tela de login
    if (resp.status === 401 && resp.headers.get("x-ce-sessao") === "fim" && location.pathname === "/") { try { if (localStorage.getItem("ce_user")) { localStorage.removeItem("ce_user"); location.reload(); } } catch {} }
    try {
      const url = typeof input === "string" ? input : input?.url || "";
      const metodo = String(init?.method || (typeof input === "object" && input?.method) || "GET").toUpperCase();
      const mesmo = url.startsWith("/api/") || url.startsWith(`${location.origin}/api/`);
      if (mesmo && metodo !== "GET" && resp.ok && !IGNORAR.test(url) && !(typeof init?.body === "string" && SO_LEITURA.test(init.body.slice(0, 300))))
        setTimeout(() => avisarMudanca(url), 250);
    } catch {}
    return resp;
  };
}

// relê quando algo foi gravado (aqui ou em outra aba), ao voltar para a aba e, opcionalmente, a cada `intervalo` ms
export function useAtualizaSozinho(fn, intervalo = 0) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    let t = null;
    const vai = () => { clearTimeout(t); t = setTimeout(() => { try { ref.current?.(); } catch {} }, 600); };
    window.addEventListener("ce:dados", vai);
    let bc = null; try { bc = new BroadcastChannel("ce-dados"); bc.onmessage = vai; } catch {}
    const vis = () => { if (document.visibilityState === "visible") vai(); };
    document.addEventListener("visibilitychange", vis);
    const iv = intervalo ? setInterval(() => { if (document.visibilityState === "visible") ref.current?.(); }, intervalo) : null;
    return () => { clearTimeout(t); if (iv) clearInterval(iv); window.removeEventListener("ce:dados", vai); document.removeEventListener("visibilitychange", vis); try { bc?.close(); } catch {} };
  }, [intervalo]);
}

// v1412 — versão nova no ar: a aba aberta antes do deploy continua com as telas antigas (ex.: sem o "Já entregue").
//   A cada 2 min (e ao voltar para a aba) compara os scripts da página com os do servidor; mudou → faixa "Atualizar".
export function instalarAvisoVersao() {
  if (typeof window === "undefined" || window.__ceVersao) return;
  window.__ceVersao = true;
  const doc = (html) => new Set([...html.matchAll(/\/_next\/static\/chunks\/[^"'\s]+\.js/g)].map((m) => m[0]));
  const atuais = new Set([...document.scripts].map((s) => { try { return new URL(s.src).pathname; } catch { return ""; } }).filter((p) => p.startsWith("/_next/static/chunks/")));
  if (!atuais.size) return;
  let avisado = false;
  const faixa = () => {
    if (avisado || document.getElementById("ce-versao")) return; avisado = true;
    const d = document.createElement("div"); d.id = "ce-versao";
    d.style.cssText = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;background:#0B1F3A;color:#fff;padding:10px 14px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);font:600 13px system-ui,sans-serif;display:flex;gap:12px;align-items:center";
    d.innerHTML = '<span>Há uma versão nova do sistema.</span><button style="background:#F26B1D;color:#fff;border:0;border-radius:6px;padding:6px 12px;font-weight:700;cursor:pointer">Atualizar agora</button>';
    d.querySelector("button").onclick = () => location.reload();
    document.body.appendChild(d);
  };
  const checar = async () => {
    if (avisado || document.visibilityState !== "visible") return;
    try {
      const html = await fetch(location.pathname + location.search, { cache: "no-store", headers: { "x-ce-versao": "1" } }).then((r) => (r.ok ? r.text() : ""));
      const novos = doc(html);
      if (novos.size && [...novos].some((p) => !atuais.has(p)) && [...atuais].some((p) => !novos.has(p))) faixa();
    } catch {}
  };
  setInterval(checar, 120000);
  document.addEventListener("visibilitychange", checar);
  setTimeout(checar, 15000);
}
