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
