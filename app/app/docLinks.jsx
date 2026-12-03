"use client";
// v1259/v1260 — links de documento fiscal no padrão do Movimento fiscal, iguais em todo o sistema:
//   XML = azul com o ícone de código · PDF = vermelho com o ícone de documento · HTML (DANFE para imprimir) = azul-escuro com a impressora.
//   XML e PDF BAIXAM direto (vão para os downloads do navegador, sem abrir guia); o HTML abre para imprimir.
import { FileCode2, FileText, Printer } from "lucide-react";

const COR = { xml: "#2E7CD6", pdf: "#D92D20", html: "#001E41" };
const base = "inline-flex items-center gap-0.5 font-semibold text-xs whitespace-nowrap";
const parar = (e) => e.stopPropagation();
export const comBaixar = (href) => (/[?&]baixar=1/.test(href) ? href : `${href}${href.includes("?") ? "&" : "?"}baixar=1`);

export const LinkXml = ({ href, titulo }) => <a href={comBaixar(href)} download title={titulo || "Baixar XML"} onClick={parar} className={`${base} mr-2`} style={{ color: COR.xml }}><FileCode2 size={13} /> XML</a>;
// v1391 — celular (iPhone/Android): PDF abre a folha de compartilhar do sistema (WhatsApp, e-mail…) em vez de baixar
const ehCelular = () => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)")?.matches || /iPhone|iPad|Android/i.test(navigator.userAgent || ""));
function botaoCompartilhar(file, url) {
  const fundo = document.createElement("div");
  fundo.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,30,65,.45);display:flex;align-items:center;justify-content:center;padding:24px";
  const caixa = document.createElement("div");
  caixa.style.cssText = "background:#fff;border-radius:14px;padding:18px;max-width:320px;width:100%;font-family:inherit;text-align:center";
  caixa.innerHTML = `<div style="font-weight:700;color:#001E41;margin-bottom:4px">${file.name.replace(/</g, "&lt;")}</div><div style="font-size:12px;color:#667085;margin-bottom:14px">PDF pronto</div>`;
  const b1 = document.createElement("button"); b1.textContent = "Compartilhar"; b1.style.cssText = "display:block;width:100%;padding:12px;border-radius:10px;background:#FF6B1A;color:#fff;font-weight:700;border:0;margin-bottom:8px";
  const b2 = document.createElement("button"); b2.textContent = "Abrir o PDF"; b2.style.cssText = "display:block;width:100%;padding:10px;border-radius:10px;background:#fff;color:#001E41;font-weight:600;border:1px solid #E4E7EC;margin-bottom:8px";
  const b3 = document.createElement("button"); b3.textContent = "Fechar"; b3.style.cssText = "display:block;width:100%;padding:8px;background:none;border:0;color:#667085";
  const fechar = () => fundo.remove();
  b1.onclick = () => { navigator.share({ files: [file], title: file.name }).catch(() => {}).finally(fechar); };
  b2.onclick = () => { window.open(url, "_blank"); fechar(); };
  b3.onclick = fechar; fundo.onclick = (e) => { if (e.target === fundo) fechar(); };
  caixa.append(b1, b2, b3); fundo.append(caixa); document.body.append(fundo);
}
export async function abrirPdf(e, href) {
  e?.stopPropagation?.();
  if (!ehCelular() || !navigator.share) return;   // computador: segue o link (baixa)
  e.preventDefault();
  const url = href.replace(/[?&]baixar=1/, "");
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error();
    const blob = await r.blob();
    const cd = r.headers.get("content-disposition") || "";
    const nome = decodeURIComponent((cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i) || [])[1] || "documento.pdf");
    const file = new File([blob], /\.pdf$/i.test(nome) ? nome : `${nome}.pdf`, { type: "application/pdf" });
    if (!navigator.canShare?.({ files: [file] })) { window.open(URL.createObjectURL(blob), "_blank"); return; }
    try { await navigator.share({ files: [file], title: file.name }); }
    catch (err) { if (err?.name === "NotAllowedError") botaoCompartilhar(file, URL.createObjectURL(blob)); }   // o iPhone pede um toque novo depois do download
  } catch { window.open(url, "_blank"); }
}
export const LinkPdf = ({ href, titulo }) => <a href={comBaixar(href)} download title={titulo || "Baixar PDF"} onClick={(e) => abrirPdf(e, comBaixar(href))} className={`${base} mr-2`} style={{ color: COR.pdf }}><FileText size={13} /> PDF</a>;
export const LinkHtml = ({ href, titulo }) => <a href={href} target="_blank" rel="noreferrer" title={titulo || "DANFE para imprimir"} onClick={parar} className={`${base} mr-2`} style={{ color: COR.html }}><Printer size={13} /> HTML</a>;
