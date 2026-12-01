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
export const LinkPdf = ({ href, titulo }) => <a href={comBaixar(href)} download title={titulo || "Baixar PDF"} onClick={parar} className={`${base} mr-2`} style={{ color: COR.pdf }}><FileText size={13} /> PDF</a>;
export const LinkHtml = ({ href, titulo }) => <a href={href} target="_blank" rel="noreferrer" title={titulo || "DANFE para imprimir"} onClick={parar} className={`${base} mr-2`} style={{ color: COR.html }}><Printer size={13} /> HTML</a>;
