"use client";
import { useEffect } from "react";

// v1746 — menus suspensos sempre inteiros na tela: o menu que abriria abaixo do fim da janela abre para cima do botão;
//   sem espaço em cima, sobe só o necessário. Vale para todo menu flutuante (fixed/absolute com sombra), sem mexer em cada um.
const M = 8;   // folga até a borda
const ehMenu = (el) => {
  if (el.nodeType !== 1 || typeof el.className !== "string") return false;
  const c = ` ${el.className} `;
  return /\s(fixed|absolute)\s/.test(c) && /\sshadow/.test(c) && !/\sinset-0\s/.test(c) && !/\srounded-full\s/.test(c) && !/\spointer-events-none\s/.test(c);
};
function ajustar(el) {
  if (!el.isConnected) return;
  el.style.translate = "";
  const r = el.getBoundingClientRect(), H = window.innerHeight, W = window.innerWidth;
  if (!r.height || !r.width) return;
  let dy = 0, dx = 0;
  if (r.bottom > H - M) {
    const irmao = el.previousElementSibling;
    const a = (irmao && irmao.getBoundingClientRect().height ? irmao : el.parentElement)?.getBoundingClientRect();
    const junto = a && a.top < r.top && Math.abs(r.top - a.bottom) < 40;   // é mesmo o botão/campo que abriu o menu
    dy = junto && a.top - 4 - r.height >= M ? a.top - 4 - r.bottom : Math.max(M - r.top, H - M - r.bottom);
  }
  if (r.right > W - M) dx = Math.max(M - r.left, W - M - r.right);
  if (dy < 0 || dx < 0) el.style.translate = `${Math.min(0, Math.round(dx))}px ${Math.min(0, Math.round(dy))}px`;
}

export default function MenuNaTela() {
  useEffect(() => {
    const tam = new ResizeObserver((l) => l.forEach((x) => ajustar(x.target)));   // conteúdo que chega depois ou lista que cresce
    const ver = (el) => { ajustar(el); tam.observe(el); };
    const mo = new MutationObserver((l) => {
      for (const m of l) {
        for (const n of m.addedNodes) {
          if (ehMenu(n)) ver(n);
          else if (n.nodeType === 1 && n.childElementCount && n.childElementCount < 30) for (const f of n.children) if (ehMenu(f)) ver(f);
        }
        for (const n of m.removedNodes) if (ehMenu(n)) tam.unobserve(n);
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); tam.disconnect(); };
  }, []);
  return null;
}
