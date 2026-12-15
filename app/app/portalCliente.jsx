"use client";
// v699 — Portal do cliente (ex.: Loja Way): lançamento reduzido — item padrão, grade, artes, personalização exclusiva.
// v711 — pedido com status (em aberto · recebendo detalhes · liberado para produção · em produção · finalizado),
//        valor vendido por item, CMV (valor da FPP × peças), MC e despacho pelo lead time; envio pergunta
//        "data limite para receber os dados" ou "direto para a produção"; lista "Pedidos" no estilo do painel de produção.
import React, { useEffect, useMemo, useState } from "react";
import { LogOut, ChevronsLeft, ChevronsRight, Plus, X, Paperclip, Send, Package, ClipboardList, Image as Img, FileText, RotateCcw, Save, Pencil, Search, CalendarClock, Factory, Trash2, Copy, Printer, Wallet } from "lucide-react";
import { alerta, confirmar, perguntar } from "./dialogo";
import PortalFinanceiro from "./portalFinanceiro";   // v1081 — financeiro da loja
import NfePedidoModal from "./nfePedido";   // v1629 — NF única dos pedidos do portal (acesso interno)
const perguntarVol = async () => { const v = await perguntar("Quantos volumes (caixas)? Sai uma etiqueta por volume.", "1"); if (v == null) return null; const n = Math.round(Number(String(v).replace(",", "."))); return n > 0 ? Math.min(n, 50) : 1; };
import { useMobile } from "./useMobile";
import { GradeEditor } from "./pedidoEditor";
import DadosUnitarios, { resumoDU, limiteTxt } from "./dadosUnitarios";
import ClienteFinalForm, { ClienteFinalResumo } from "./clienteFinal";
import { vazioClienteFinal, validarClienteFinal } from "@/lib/clienteFinal";
import { qtdGrade, num } from "@/lib/pedidoLanc";
import { subirArquivo, tokenDe, urlDoArquivo, LIMITE_MB } from "@/lib/arquivosCliente";
import { abrirEtiqueta, destinatarioDe, faltasDestinatario } from "@/lib/etiquetaEnvio";   // v1076   // v865 — arquivos grandes em partes
import { temDU, conferirComGrade } from "@/lib/dadosUnitarios";

// paleta padrão do sistema Meridian (identidade visual)
const C = { bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", navyLine: "#0C2C52", navySub: "#9FB0C7",
  accent: "#FF6B1A", accentSoft: "#FFF0E6", green: "#12A150", greenSoft: "#E7F6EE", red: "#D92D20", redSoft: "#FDECEA", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", steel: "#3D6799", steelSoft: "#EEF3FB", teal: "#0E8A7E", tealSoft: "#E3F5F2", purple: "#6E4BD8", purpleSoft: "#F0ECFD" };
const inp = { background: C.panel2, color: C.text, border: `1px solid ${C.line}` };
const readB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result)); fr.readAsDataURL(file); });
// v724: foto ou PDF anexado abre em nova guia (data: URL não abre direto, vira blob)
const MIME_EXT = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp" };
const mimeArte = (a) => { const m = String(a.base64 || "").match(/^data:([^;,]+)/); const t = (a.mime || (m && m[1]) || "").toLowerCase(); return t && t !== "application/octet-stream" ? t : MIME_EXT[String(a.nome || "").split(".").pop().toLowerCase()] || ""; };
const abreEmGuia = (a) => !!tokenDe(a.base64) || /^image\/|\/pdf$/.test(mimeArte(a));
const abrirArte = (a) => {
  if (tokenDe(a.base64)) { window.open(urlDoArquivo(a.base64), "_blank", "noopener"); return; }   // v865
  try {
    const b64 = String(a.base64 || "").replace(/^data:[^,]*,/, "");
    const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([u8], { type: mimeArte(a) }));
    window.open(url, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {}
};
const dBR = (s) => (s ? new Date(s).toLocaleDateString("pt-BR") : "");
const money = (n) => (n == null ? "—" : "R$ " + Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pctTxt = (p) => (p == null ? "" : `${String(p).replace(".", ",")}%`);
const entregaEm = (dias) => (dias > 0 ? new Date(Date.now() + dias * 86400000).toLocaleDateString("pt-BR") : "");   // lead time em dias corridos
// v1612 — cores por etapa: amarelo/laranja = depende do cliente, azul = fábrica (liberado → em produção), verde-água = pronto,
//   roxo = a caminho, verde = entregue, vermelho = cancelado
export const STATUS = {
  EM_ABERTO: ["Em aberto", C.yellow, C.yellowSoft], RECEBENDO_DETALHES: ["Recebendo detalhes", C.accent, C.accentSoft], LIBERADO: ["Liberado para produção", C.steel, C.steelSoft],
  EM_PRODUCAO: ["Em produção", C.blue, C.blueSoft], FINALIZADO: ["Finalizado", C.teal, C.tealSoft], DISPONIVEL: ["Disponível para entrega", C.teal, C.tealSoft],   // v1364 — faturado pela Meridian para a NORT
  DESPACHADO: ["Despachado", C.purple, C.purpleSoft], ENTREGUE: ["Entregue", C.green, C.greenSoft], CANCELADO: ["Cancelado", C.red, C.redSoft],   // v1074
};
const Chip = ({ s }) => { const [t, c, f] = STATUS[s] || [s, C.sub, C.panel2]; return <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap" style={{ background: f, color: c }}>{t}</span>; };
const paraLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

// valores do pedido em montagem
function calcValores(itens) {
  let cmv = 0, venda = 0, pecas = 0;
  for (const it of itens) { const q = qtdGrade(it.grade); pecas += q; cmv += q * (Number(it.padrao.cmvUnit) || 0); venda += q * num(it.valorVenda); }
  const mc = venda - cmv;
  return { pecas, cmv, venda, mc, mcPct: venda > 0 ? Math.round((mc / venda) * 1000) / 10 : null, lead: Math.max(0, ...itens.map((it) => it.padrao.leadTime || 0)) };
}

// v1076 — interno: id do cliente do portal acessado pelo ERP (Gestão › S › Portal Way); muda despacho e gera etiqueta
export default function PortalCliente({ user, onSair, tamanhos, interno = null, soFinanceiro = false }) {   // v1083 — soFinanceiro: Portal NORT
  const [d, setD] = useState(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState(soFinanceiro ? "FINANCEIRO" : "NOVO");
  const [ppId, setPpId] = useState(null);          // pedido em edição (null = novo)
  const [ppNum, setPpNum] = useState("");          // v713 — nº do pedido no portal (0001…)
  const [itens, setItens] = useState([]);           // [{ key, padrao, grade, artes, dadosUnitarios, valorVenda }]
  const [oc, setOc] = useState("");
  const [nfs, setNfs] = useState([]);   // v1078 — PDF(s) da NF emitida para o cliente final, ainda não enviados
  const [obs, setObs] = useState("");
  const [cf, setCf] = useState(vazioClienteFinal());
  const [st, setSt] = useState("");
  const [envArq, setEnvArq] = useState("");   // v865 — progresso do envio de arquivo grande
  const [busca, setBusca] = useState("");
  const [envio, setEnvio] = useState(null);         // janela de envio
  const [detalhe, setDetalhe] = useState(null);     // id do pedido aberto na lista
  const mobile = useMobile();
  // v719 — menu lateral recolhível (setinha); lembra a escolha neste navegador
  const [recolhido, setRecolhido] = useState(false);
  useEffect(() => { try { setRecolhido(localStorage.getItem("portalMenuRecolhido") === "1"); } catch {} }, []);
  const alternarMenu = () => setRecolhido((x) => { try { localStorage.setItem("portalMenuRecolhido", x ? "0" : "1"); } catch {} return !x; });
  const api = (url, o = {}) => fetch(url, { cache: "no-store", ...o, headers: { "Content-Type": "application/json", "x-usuario-id": String(user.id), ...(interno ? { "x-portal-cliente": String(interno) } : {}) } })
    .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Erro."); return j; });
  const carregar = () => api("/api/portal").then((j) => { setD(j); setErro(""); }).catch((e) => setErro(e.message));
  // v1078 — NF do cliente (PDF): lê os arquivos (grandes sobem em partes)
  const lerNfs = async (files) => {
    const out = [];
    for (const f of Array.from(files || []).filter((x) => x && x.size > 0)) {
      if (!/pdf/i.test(`${f.type} ${f.name}`)) { alerta(`${f.name}: envie a NF em PDF.`); continue; }
      try { setEnvArq(`Enviando ${f.name}…`); out.push({ nome: f.name, mime: "application/pdf", base64: await subirArquivo(f, user.id, (x) => setEnvArq(`Enviando ${f.name} · ${Math.round(x * 100)}%`)) }); }
      catch (e) { alerta(e.message || `Não consegui enviar ${f.name}.`); }
    }
    setEnvArq("");
    return out;
  };
  const urlNf = (id) => `/api/portal?nf=${id}&_u=${user.id}${interno ? `&_pc=${interno}` : ""}`;
  const urlArq = (q) => `/api/portal?${q}&_u=${user.id}${interno ? `&_pc=${interno}` : ""}`;   // v1483
  const nfPedido = async (p, files) => {
    const arquivos = await lerNfs(files);
    if (!arquivos.length) return;
    try { const j = await api("/api/portal", { method: "POST", body: JSON.stringify({ acao: "nf", ppId: p.id, arquivos }) }); setD((x) => ({ ...x, pedidos: j.pedidos })); alerta("NF anexada ao pedido."); } catch (e) { alerta(e.message); }
  };
  const tirarNf = async (a) => {
    if (!(await confirmar(`Remover a NF "${a.nome}" do pedido?`))) return;
    try { const j = await api("/api/portal", { method: "POST", body: JSON.stringify({ acao: "nfRemover", anexoId: a.id }) }); setD((x) => ({ ...x, pedidos: j.pedidos })); } catch (e) { alerta(e.message); }
  };
  // v1076 — interno: data de despacho e etiqueta de envio
  const mudarDespacho = async (p, data) => {
    try { const j = await api("/api/portal", { method: "POST", body: JSON.stringify({ acao: "despacho", ppId: p.id, data }) }); setD((x) => ({ ...x, pedidos: j.pedidos })); }
    catch (e) { alerta(e.message); }
  };
  const etiqueta = async (p) => {
    const dest = destinatarioDe(p.clienteFinal);
    const f = faltasDestinatario(dest);
    if (f.length && !(await confirmar(`Endereço do cliente final incompleto (falta: ${f.join(", ")}). Gerar a etiqueta mesmo assim?`))) return;
    const vol = await perguntarVol();
    if (vol == null) return;
    if (!abrirEtiqueta({ dest, pedido: p.numeroMeridian || p.numero, pedidoPortal: p.numero, cliente: d?.cliente?.nome, rastreio: p.rastreio, volumes: vol, pecas: p.pecas })) alerta("O navegador bloqueou a janela da etiqueta: libere pop-ups para este site.");
  };
  useEffect(() => { carregar(); }, []);

  const gradeVazia = () => tamanhos.map((t) => ({ tam: t, qtd: "" }));
  const completarGrade = (g) => { const tem = new Set((g || []).map((x) => x.tam)); return [...(g || []), ...tamanhos.filter((t) => !tem.has(t)).map((t) => ({ tam: t, qtd: "" }))]; };
  const adicionar = (p) => { setItens((l) => [...l, { key: Date.now() + Math.random(), padrao: p, grade: gradeVazia(), artes: [], dadosUnitarios: null, valorVenda: "" }]); setTimeout(() => document.getElementById("portal-itens-fim")?.scrollIntoView({ behavior: "smooth" }), 50); };
  const up = (k, patch) => setItens((l) => l.map((it) => (it.key === k ? { ...it, ...patch } : it)));
  const tirar = async (it) => { if ((qtdGrade(it.grade) || it.artes.length) && !(await confirmar(`Tirar "${it.padrao.nome}" do pedido?`))) return; setItens((l) => l.filter((x) => x.key !== it.key)); };
  const anexar = async (it, files) => {
    const fs = Array.from(files || []).filter((f) => f && f.size > 0); // v723: qualquer formato (zip, rar, psd, ai, cdr…)
    // v865 — sem o limite de 15 MB: acima de 8 MB o arquivo sobe em partes e fica guardado no servidor
    const grandes = fs.filter((f) => f.size > LIMITE_MB * 1024 * 1024);
    if (grandes.length) alerta(`Maior que 2 GB (não entrou): ${grandes.map((f) => f.name).join(", ")}`);
    const add = [];
    for (const f of fs.filter((f) => f.size <= LIMITE_MB * 1024 * 1024)) {
      try {
        setEnvArq(`Enviando ${f.name}…`);
        add.push({ nome: f.name, mime: f.type || null, base64: await subirArquivo(f, user.id, (p) => setEnvArq(`Enviando ${f.name} · ${Math.round(p * 100)}%`)) });
      } catch (e) { alerta(e.message || `Não consegui enviar ${f.name}.`); }
    }
    setEnvArq("");
    if (add.length) setItens((l) => l.map((x) => (x.key === it.key ? { ...x, artes: [...x.artes, ...add] } : x)));
  };
  const replicarLocais = (de) => setItens((l) => l.map((it) => (it.key === de.key ? it : { ...it, dadosUnitarios: { ...(it.dadosUnitarios || { linhas: [] }), campos: de.dadosUnitarios.campos.map((c) => ({ ...c })), linhas: it.dadosUnitarios?.linhas || [] } })));
  const limpar = () => { setPpId(null); setPpNum(""); setItens([]); setOc(""); setObs(""); setNfs([]); setCf(vazioClienteFinal()); };
  const corpo = (extra = {}) => ({ ppId, oc, obs, nfs, clienteFinal: cf, itens: itens.map((it) => ({ itemPadraoId: it.padrao.id, grade: it.grade, artes: it.artes, dadosUnitarios: it.dadosUnitarios, valorVenda: it.valorVenda })), ...extra });

  const salvarRascunho = async () => {
    setSt("Salvando…");
    try { const j = await api("/api/portal", { method: "POST", body: JSON.stringify(corpo({ acao: "rascunho" })) }); setNfs([]); setPpId(j.id); setPpNum(j.numero || ""); setD((x) => ({ ...x, pedidos: j.pedidos })); alerta(`Pedido ${j.numero || ""} salvo como "Em aberto". Você continua de onde parou em Pedidos.`); }
    catch (e) { alerta(e.message); }
    setSt("");
  };
  const abrirEnvio = () => {
    if (!itens.length) return alerta("Escolha ao menos um item.");
    const vcf = validarClienteFinal(cf);
    if (vcf.erros) { document.getElementById("portal-cliente-final")?.scrollIntoView({ behavior: "smooth" }); return alerta(`Dados do cliente e envio — preencha:\n\n• ${vcf.erros.join("\n• ")}`); }
    for (const [i, it] of itens.entries()) {
      if (!(qtdGrade(it.grade) > 0)) return alerta(`Item ${i + 1} (${it.padrao.nome}): informe a grade.`);
      if (!(num(it.valorVenda) > 0)) return alerta(`Item ${i + 1} (${it.padrao.nome}): informe o valor vendido por peça.`);
      if (temDU(it.dadosUnitarios) && it.dadosUnitarios.campos.some((c) => !c.local)) return alerta(`Item ${i + 1} (${it.padrao.nome}): escolha o local da personalização.`);
      if (temDU(it.dadosUnitarios) && it.dadosUnitarios.linhas?.length) {
        const c = conferirComGrade(it.dadosUnitarios, it.grade);
        if (!c.ok) return alerta(`Item ${i + 1}: a lista de personalização exclusiva não bate com a grade (${Object.entries(c.dif).map(([t, x]) => `${t} ${x > 0 ? "+" : ""}${x}`).join(", ")}). Use "ajustar a grade pela lista".`);
      }
    }
    const temPE = itens.some((it) => temDU(it.dadosUnitarios));
    const semLista = itens.some((it) => temDU(it.dadosUnitarios) && !it.dadosUnitarios.linhas?.length);
    const dt = new Date(); dt.setDate(dt.getDate() + 3); dt.setHours(18, 0, 0, 0);
    setEnvio({ modo: semLista ? "LIMITE" : "PRODUCAO", limite: paraLocal(dt), temPE, semLista });
  };
  const enviar = async () => {
    if (envio.modo === "LIMITE" && !envio.limite) return alerta("Escolha o dia e o horário limite.");
    setSt("Enviando…");
    try {
      const j = await api("/api/portal", { method: "POST", body: JSON.stringify(corpo({ acao: "enviar", modo: envio.modo, limite: envio.modo === "LIMITE" ? new Date(envio.limite).toISOString() : null })) });
      setD((x) => ({ ...x, pedidos: j.pedidos })); setEnvio(null); limpar(); setAba("PEDIDOS"); setDetalhe(j.id);
      alerta(j.modo === "LIMITE" ? `Pedido ${j.numero} em "Recebendo detalhes". Os links de preenchimento estão no pedido (copie e mande para as pessoas). No horário limite, o que foi preenchido entra na lista e o pedido é liberado para produção.` : `Pedido ${j.numero} liberado para produção: ${j.pecas} peça(s). Nossa equipe confere e inicia a produção.`);
    } catch (e) { alerta(e.message); }
    setSt("");
  };
  const editar = async (id) => {
    if (itens.length && !(await confirmar("Abrir este pedido para editar? O que está no Novo pedido agora sai da tela (salve antes se precisar)."))) return;
    try {
      const j = await api(`/api/portal?editar=${id}`);
      setPpId(j.ppId); setPpNum(j.numero || ""); setCf(j.clienteFinal || vazioClienteFinal()); setOc(j.oc || ""); setObs(j.obs || "");
      setItens(j.itens.map((it) => ({ key: Date.now() + Math.random(), padrao: it.padrao, grade: completarGrade(it.grade), artes: it.artes || [], dadosUnitarios: it.dadosUnitarios, valorVenda: it.valorVenda || "" })));
      setDetalhe(null); setAba("NOVO");
    } catch (e) { alerta(e.message); }
  };

  // v712 — excluir pedido (enquanto não está na produção)
  const excluirPedido = async (p) => { if (!(await confirmar(`Excluir o pedido de ${p.cliente || "—"} (${p.pecas} peças)?${p.status === "RECEBENDO_DETALHES" ? "\n\nOs links de preenchimento param de funcionar e as respostas recebidas são apagadas." : ""}${p.status === "LIBERADO" ? "\n\nA nossa equipe será avisada." : ""}\n\nNão dá para desfazer.`))) return; try { const j = await api("/api/portal", { method: "DELETE", body: JSON.stringify({ ppId: p.id }) }); setD((x) => ({ ...x, pedidos: j.pedidos })); setDetalhe(null); if (ppId === p.id) limpar(); } catch (e) { alerta(e.message); } };
  const n = busca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const catalogo = (d?.itens || []).filter((p) => !n || [p.nome, p.nomeNf, p.codigo].join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(n));
  const val = calcValores(itens);

  const ABAS = soFinanceiro ? [["FINANCEIRO", "Financeiro", Wallet]] : [["NOVO", ppId ? "Editar pedido" : "Novo pedido", Package], ["PEDIDOS", `Pedidos${d ? ` (${d.pedidos.length})` : ""}`, ClipboardList], ["FINANCEIRO", "Financeiro", Wallet]];
  const nomeUser = [user.nome, user.sobrenome].filter(Boolean).join(" ");
  const tituloAba = aba === "NOVO" ? (ppId ? `Editar pedido ${ppNum}` : "Novo pedido") : aba === "FINANCEIRO" ? "Financeiro" : "Pedidos";
  return (
    <div className="flex text-sm" style={{ background: C.bg, color: C.text, height: "100vh", overflow: "hidden", fontFamily: "Montserrat, system-ui, sans-serif" }}>
      {!mobile && (
        <aside className="h-full flex flex-col shrink-0" style={{ background: C.navy, width: recolhido ? 60 : 240, transition: "width .2s cubic-bezier(.2,.8,.2,1)" }}>
          <div className={`py-4 shrink-0 flex items-center ${recolhido ? "justify-center px-2" : "px-4"}`} style={{ borderBottom: `1px solid ${C.navyLine}` }}>
            {recolhido ? <img src="/meridian-emblema.svg" alt="MERIDIAN" style={{ height: 26, width: "auto" }} /> : <img src="/meridian-logo.svg" alt="MERIDIAN" style={{ height: 24, width: "auto" }} />}
          </div>
          {!recolhido && <div className="px-4 py-3 shrink-0" style={{ borderBottom: `1px solid ${C.navyLine}` }}>
            <div className="text-[11px] uppercase tracking-wide" style={{ color: interno ? C.accent : C.navySub }}>{interno ? "Acesso interno · ERP" : "Portal do cliente"}</div>
            <div className="font-bold text-sm mt-0.5" style={{ color: "#fff" }}>{d?.cliente?.nome || "…"}</div>
          </div>}
          <nav className="flex-1 py-2 overflow-y-auto scroll-escuro">
            {ABAS.map(([k, t, I]) => {
              const on = aba === k;
              return (
                <button key={k} onClick={() => setAba(k)} title={recolhido ? t : undefined} className={`w-full flex items-center gap-2.5 py-2.5 text-left ${recolhido ? "justify-center" : "pr-3"}`}
                  style={{ paddingLeft: recolhido ? 0 : 13, background: on ? C.navyLine : "transparent", borderLeft: on ? `3px solid ${C.accent}` : "3px solid transparent", color: on ? C.accent : C.navySub, fontWeight: on ? 600 : 400, fontSize: 14 }}>
                  <I size={17} /> {!recolhido && t}
                </button>
              );
            })}
          </nav>
          <button onClick={alternarMenu} title={recolhido ? "Mostrar o menu" : "Esconder o menu"} className={`shrink-0 flex items-center gap-2 py-2 text-xs ${recolhido ? "justify-center" : "px-4"}`}
            style={{ color: C.navySub, borderTop: `1px solid ${C.navyLine}` }}>{recolhido ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} /> esconder menu</>}</button>
          <div className={`py-2.5 shrink-0 flex items-center gap-2 ${recolhido ? "justify-center px-1" : "px-3"}`} style={{ borderTop: `1px solid ${C.navyLine}` }}>
            {!recolhido && <span className="text-xs flex-1 truncate" style={{ color: C.navySub }}>{nomeUser}</span>}
            <button onClick={onSair} title="Sair" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0"
              style={{ color: "#fff", border: `1px solid ${C.navyLine}`, background: "rgba(255,255,255,.06)" }}><LogOut size={14} />{!recolhido && (interno ? " Voltar ao ERP" : " Sair")}</button>
          </div>
        </aside>
      )}
      <main className="flex-1 flex flex-col min-w-0">
        {mobile ? (
          <header className="shrink-0" style={{ background: C.navy }}>
            <div className="flex items-center gap-3 px-3 py-3">
              <img src="/meridian-logo.svg" alt="MERIDIAN" style={{ height: 20, width: "auto" }} />
              <div className="flex-1 min-w-0 text-right">
                <div className="text-[10px] uppercase tracking-wide" style={{ color: C.navySub }}>Portal do cliente</div>
                <div className="text-xs font-bold truncate" style={{ color: "#fff" }}>{d?.cliente?.nome || "…"}</div>
              </div>
              <button onClick={onSair} title="Sair" className="flex items-center justify-center rounded-lg shrink-0" style={{ width: 38, height: 38, color: "#fff", border: `1px solid ${C.navyLine}` }}><LogOut size={18} /></button>
            </div>
            <div className="flex" style={{ background: C.panel, borderBottom: `1px solid ${C.line}` }}>
              {ABAS.map(([k, t, I]) => (
                <button key={k} onClick={() => setAba(k)} className="flex-1 flex items-center justify-center gap-1 py-3 font-semibold text-[13px] whitespace-nowrap"
                  style={{ color: aba === k ? C.accent : C.sub, borderBottom: aba === k ? `3px solid ${C.accent}` : "3px solid transparent" }}><I size={16} /> {t}</button>
              ))}
            </div>
          </header>
        ) : (
          <header className="shrink-0 flex items-center px-6 py-3" style={{ background: C.panel, borderBottom: `1px solid ${C.line}` }}>
            <div className="font-semibold" style={{ color: C.text }}><span style={{ color: C.sub, fontWeight: 400 }}>{d?.cliente?.nome || "Portal"} › </span>{tituloAba}</div>
            {aba === "NOVO" && itens.length > 0 && <div className="ml-auto text-xs" style={{ color: C.sub }}>{itens.length} item(ns) · <b style={{ color: C.text }}>{val.pecas} peça(s)</b></div>}
          </header>
        )}
        <div className="flex-1 overflow-auto">
        <div key={aba} className={`anim-entrar ${mobile ? "p-3" : "px-6 py-5"}`}>
        {erro && <div className="p-3 rounded mb-3" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
        {!d && !erro && <div style={{ color: C.sub }}>Carregando…</div>}

        {d && aba === "NOVO" && (
          <>
            {ppId && <div className="mb-3 p-3 rounded-lg text-xs flex items-center gap-2" style={{ background: C.steelSoft, color: C.text }}>
              <Pencil size={14} style={{ color: C.steel }} /> Editando o pedido <b>{ppNum}</b>. Salve como "em aberto" ou envie de novo.
              <button onClick={async () => { if (await confirmar("Sair da edição sem salvar?")) limpar(); }} className="ml-auto underline" style={{ color: C.steel }}>sair da edição</button>
            </div>}
            <div id="portal-cliente-final" className="rounded-xl p-4 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="font-bold mb-3" style={{ color: C.navy }}>1. Dados do cliente e envio</div>
              <ClienteFinalForm valor={cf} onChange={setCf} mobile={mobile} cadastroUid={/\bNORT\b/i.test(d?.cliente?.nome || "") ? user.id : null} />
            </div>
            <div className="rounded-xl p-4 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <div className="font-bold" style={{ color: C.navy }}>2. Escolha os itens</div>
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="buscar item" className="ml-auto rounded-lg px-3 py-1.5 text-sm outline-none" style={{ ...inp, width: 220 }} />
              </div>
              {!d.itens.length ? <div className="text-sm py-4 text-center" style={{ color: C.sub }}>Nenhum item padrão cadastrado para o seu cadastro ainda. Fale com seu vendedor.</div> : (
                <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${mobile ? 150 : 200}px, 1fr))` }}>
                  {catalogo.map((p) => (
                    <button key={p.id} onClick={() => adicionar(p)} className="card-asana rounded-xl p-2.5 text-left" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                      <div className="rounded-lg mb-2 flex items-center justify-center overflow-hidden" style={{ height: mobile ? 120 : 150, background: C.panel2 }}>
                        {p.foto ? <img src={p.foto} alt="" style={{ maxHeight: mobile ? 120 : 150, maxWidth: "100%", objectFit: "contain" }} /> : <Img size={28} style={{ color: C.line }} />}
                      </div>
                      <div className="text-xs font-semibold leading-tight" style={{ color: C.text }}>{p.nome}</div>
                      {p.codigo && <div className="text-[10px]" style={{ color: C.sub }}>{p.codigo}</div>}
                      <div className="text-[10px]" style={{ color: C.sub }}>{p.cmvUnit != null ? `${money(p.cmvUnit)}/pç` : ""}{p.leadTime > 0 ? ` · lead time ${p.leadTime} dias` : ""}</div>
                      <div className="mt-1 text-[11px] font-semibold flex items-center gap-1" style={{ color: C.accent }}><Plus size={12} /> adicionar</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {itens.map((it, i) => {
              const q = qtdGrade(it.grade), cmv = q * (Number(it.padrao.cmvUnit) || 0), vend = q * num(it.valorVenda), mc = vend - cmv;
              return (
              <div key={it.key} className="rounded-xl p-4 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}`, borderLeft: `4px solid ${C.accent}` }}>
                <div className="flex items-start gap-3 mb-3">
                  {it.padrao.foto && <img src={it.padrao.foto} alt="" style={{ width: 56, height: 56, objectFit: "contain", borderRadius: 8, background: C.panel2 }} />}
                  <div className="flex-1">
                    <div className="text-xs" style={{ color: C.sub }}>Item {i + 1}</div>
                    <div className="font-bold" style={{ color: C.navy }}>{it.padrao.nome}</div>
                    <div className="text-xs mt-0.5" style={{ color: C.sub }}>{it.padrao.leadTime ? <>Lead time <b style={{ color: C.text }}>{it.padrao.leadTime} dias</b> — o despacho conta a partir do envio para a produção</> : "Lead time a confirmar pela nossa equipe"}</div>
                  </div>
                  <div className="text-right"><div className="text-xl font-bold" style={{ color: C.navy }}>{q}</div><div className="text-[10px]" style={{ color: C.sub }}>peças</div></div>
                  <button onClick={() => tirar(it)} style={{ color: C.sub }} title="Tirar do pedido"><X size={18} /></button>
                </div>
                <div className={mobile ? "" : "grid gap-5"} style={mobile ? undefined : { gridTemplateColumns: "minmax(0, 3fr) minmax(0, 2fr)" }}>
                  <div>
                    <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Grade</div>
                    <GradeEditor grade={it.grade} tamanhos={tamanhos} onChange={(g) => up(it.key, { grade: g })} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Valores</div>
                    {/* v721 — valores alinhados: rótulo em uma linha, caixas da mesma altura */}
                    <div className="grid grid-cols-2 gap-3 mb-3">
                      <div>
                        <div className="text-xs mb-1 whitespace-nowrap" style={{ color: C.sub }}>Valor vendido por peça <span style={{ color: C.red }}>*</span></div>
                        <div className="relative" style={{ height: 64 }}>
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base font-semibold" style={{ color: C.sub }}>R$</span>
                          <input value={it.valorVenda} onChange={(e) => up(it.key, { valorVenda: e.target.value.replace(/[^\d,.]/g, "") })} inputMode="decimal" placeholder="0,00"
                            className="w-full h-full rounded-lg pl-11 pr-3 text-lg font-bold outline-none" style={{ background: "#fff", color: C.text, border: `1px solid ${num(it.valorVenda) > 0 ? C.line : C.accent}` }} />
                        </div>
                      </div>
                      <div>
                        <div className="text-xs mb-1 whitespace-nowrap" style={{ color: C.sub }}>CMV {it.padrao.cmvUnit != null ? `(${money(it.padrao.cmvUnit)}/pç)` : ""}</div>
                        <div className="rounded-lg px-3 flex flex-col justify-center" style={{ height: 64, background: C.panel2, border: `1px solid ${C.line}` }}>
                          <div className="text-lg font-bold leading-tight" style={{ color: C.text }}>{money(cmv)}</div>
                          <div className="text-xs" style={{ color: C.sub }}>Vendido {money(vend)} · MC <b style={{ color: mc >= 0 ? C.green : C.red }}>{money(mc)}</b></div>
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Artes</div>
                    <label className="flex items-center justify-center gap-2 rounded-lg p-3 cursor-pointer text-xs" style={{ border: `1px dashed ${C.accent}`, color: C.accent, background: C.accentSoft }}
                      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); anexar(it, e.dataTransfer.files); }}>
                      <Paperclip size={14} /> {envArq || "Anexar artes (arraste aqui ou clique) — imagem, PDF, ZIP, RAR, AI, CDR etc., até 2 GB"}
                      <input type="file" multiple className="hidden" onChange={(e) => { anexar(it, e.target.files); e.target.value = ""; }} />
                    </label>
                    {it.artes.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {it.artes.map((a, k) => (
                          <div key={k} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
                            <span className={`flex items-center gap-1.5 ${abreEmGuia(a) ? "cursor-pointer hover:underline" : ""}`} title={abreEmGuia(a) ? "Abrir em nova guia" : a.nome} onClick={() => abreEmGuia(a) && abrirArte(a)}>
                              {/^image\//.test(mimeArte(a)) && !tokenDe(a.base64) ? <img src={a.base64} alt="" style={{ width: 28, height: 28, objectFit: "cover", borderRadius: 4 }} /> : <FileText size={14} style={{ color: C.sub }} />}
                              <span className="truncate" style={{ maxWidth: 160 }}>{a.nome}</span>
                            </span>
                            <button onClick={() => up(it.key, { artes: it.artes.filter((_, j) => j !== k) })} style={{ color: C.sub }}><X size={12} /></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <DadosUnitarios du={it.dadosUnitarios} onChange={(v) => up(it.key, { dadosUnitarios: v })} grade={it.grade} onGrade={(g) => up(it.key, { grade: g })}
                  tamanhos={tamanhos} uid={user.id} titulo={`${d.cliente.nome} · ${it.padrao.nome}`} clienteNome={d.cliente.nome}
                  onReplicarItens={itens.length > 1 ? () => replicarLocais(it) : null}
                  semLinkTxt={'Quer que cada pessoa preencha o próprio tamanho e dado? Ao enviar, escolha "inserir data limite": o sistema cria o link e o pedido fica em "recebendo detalhes".'} />
              </div>
              );
            })}
            <div id="portal-itens-fim" />

            {itens.length > 0 && (
              <div className="rounded-xl p-4 mb-6" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                {/* v1078 — NF que a loja emite para o cliente final: vai para os anexos do pedido na Meridian */}
                <div className="mb-3">
                  <div className="text-xs" style={{ color: C.sub }}>NF emitida para o cliente (PDF, opcional) — fica nos anexos do pedido na Meridian</div>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    {(d?.pedidos?.find((x) => x.id === ppId)?.nfsCliente || []).map((a) => <a key={a.id} href={urlNf(a.id)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-semibold" style={{ background: C.greenSoft, color: C.green }}><FileText size={12} /> {a.nome}</a>)}
                    {nfs.map((a, k) => <span key={k} className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-semibold" style={{ background: C.accentSoft, color: C.accent }}><FileText size={12} /> {a.nome}
                      <button onClick={() => setNfs((l) => l.filter((_, j) => j !== k))} title="Tirar"><X size={12} /></button></span>)}
                    <label className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-md font-semibold cursor-pointer" style={{ border: `1px solid ${C.steel}`, color: C.steel }}><Paperclip size={13} /> Anexar NF (PDF)
                      <input type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={async (e) => { const fs = e.target.files; e.target.value = ""; const l = await lerNfs(fs); if (l.length) setNfs((x) => [...x, ...l]); }} /></label>
                    {envArq && <span className="text-xs" style={{ color: C.sub }}>{envArq}</span>}
                  </div>
                </div>
                <label className="block text-xs" style={{ color: C.sub }}>Observações (opcional)
                  <input value={obs} onChange={(e) => setObs(e.target.value)} className="w-full rounded-lg px-3 py-2.5 mt-1 text-sm outline-none" style={{ ...inp, background: "#fff" }} /></label>
                <ResumoValores v={val} mobile={mobile} />
                <div className="flex flex-wrap items-center gap-2 mt-4">
                  <button onClick={async () => { if (await confirmar("Resetar o pedido? Dados do cliente, itens, grades, valores, artes e personalização exclusiva saem da tela.")) limpar(); }}
                    className="flex items-center gap-1 px-3 py-2.5 rounded-lg text-sm" style={{ color: C.red, border: `1px solid ${C.line}` }}><RotateCcw size={15} /> Resetar pedido</button>
                  <button onClick={salvarRascunho} disabled={!!st} className="ml-auto flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold" style={{ color: C.accent, border: `1px solid ${C.accent}`, background: C.panel }}><Save size={15} /> Salvar (em aberto)</button>
                  <button onClick={abrirEnvio} disabled={!!st} className="flex items-center gap-2 px-5 py-2.5 rounded-lg font-bold" style={{ background: C.accent, color: "#fff" }}><Send size={16} /> {st || "Enviar pedido"}</button>
                </div>
              </div>
            )}
          </>
        )}

        {d && aba === "FINANCEIRO" && <PortalFinanceiro api={api} mobile={mobile} interno={!!interno} />}   {/* v1081 */}
        {d && aba === "PEDIDOS" && <ListaPedidos pedidos={d.pedidos} mobile={mobile} onAbrir={setDetalhe} onExcluir={excluirPedido} interno={!!interno} onDespacho={mudarDespacho} user={user} clienteId={interno} />}
        </div>
        </div>
      </main>

      {envio && <EnvioModal envio={envio} setEnvio={setEnvio} val={val} st={st} onEnviar={enviar} onFechar={() => setEnvio(null)} />}
      {detalhe && d && (() => {
        const p = d.pedidos.find((x) => x.id === detalhe);
        return p ? <DetalhePedido p={p} user={user} tamanhos={tamanhos} nomeCliente={d.cliente.nome} mobile={mobile} onFechar={() => setDetalhe(null)} onEditar={() => editar(p.id)}
          onExcluir={() => excluirPedido(p)}
          salvarItem={async (k, body) => { const j = await api("/api/portal", { method: "PUT", body: JSON.stringify({ ppId: p.id, idx: k, ...body }) }); setD((x) => ({ ...x, pedidos: j.pedidos })); }}
          interno={!!interno} onDespacho={(v) => mudarDespacho(p, v)} onEtiqueta={() => etiqueta(p)}
          urlNf={urlNf} urlArq={urlArq} onNf={(files) => nfPedido(p, files)} onTirarNf={tirarNf}
          onCustos={async (b) => { try { const j = await api("/api/portal", { method: "POST", body: JSON.stringify({ acao: "custos", ppId: p.id, ...b }) }); setD((x) => ({ ...x, pedidos: j.pedidos })); return true; } catch (e) { alerta(e.message); return false; } }}
          onEntregue={async (valor) => {   // v1074 — o cliente marca o pedido despachado como entregue
            if (!(await confirmar(valor ? "Marcar este pedido como ENTREGUE ao cliente final?" : "Desfazer o \"entregue\" deste pedido?"))) return;
            try { const j = await api("/api/portal", { method: "POST", body: JSON.stringify({ acao: "entregue", ppId: p.id, valor }) }); setD((x) => ({ ...x, pedidos: j.pedidos })); } catch (e) { alerta(e.message); }
          }} /> : null;
      })()}
    </div>
  );
}

// v1629 — escolher os pedidos que vão na NF única da Meridian (padrão: os da lista, sem cancelado / em aberto)
function NfPedidosEscolha({ pedidos, sel, setSel, onFechar, onMontar }) {
  const tem = (id) => sel.includes(id);
  const esc = pedidos.filter((p) => tem(p.id));
  const tot = esc.reduce((a, p) => ({ pecas: a.pecas + p.pecas, cmv: a.cmv + p.cmv }), { pecas: 0, cmv: 0 });
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto p-4" style={{ background: "rgba(0,0,0,.45)" }}>
      <div className="w-full max-w-2xl rounded-xl my-6 p-4 text-xs" style={{ background: C.panel }}>
        <div className="flex items-center mb-2"><b className="text-sm" style={{ color: C.navy }}>NF da Meridian · pedidos que entram na nota</b><button onClick={onFechar} className="ml-auto"><X size={18} style={{ color: C.sub }} /></button></div>
        <div className="mb-2" style={{ color: C.sub }}>Uma NF-e só, com uma linha por item de cada pedido, pelo CMV do pedido (FPP × peças + custos adicionais).</div>
        <div className="rounded-lg overflow-auto" style={{ border: `1px solid ${C.line}`, maxHeight: 420 }}>
          {pedidos.map((p) => (
            <label key={p.id} className="flex items-center gap-3 px-3 py-2 cursor-pointer" style={{ borderTop: `1px solid ${C.line}` }}>
              <input type="checkbox" checked={tem(p.id)} onChange={() => setSel(tem(p.id) ? sel.filter((x) => x !== p.id) : [...sel, p.id])} />
              <b style={{ color: C.navy, width: 40 }}>{p.numero}</b><span className="flex-1 truncate">{p.cliente || "—"}</span>
              <span className="tabular-nums" style={{ width: 50, textAlign: "right" }}>{p.pecas} pç</span><span className="tabular-nums font-semibold" style={{ width: 90, textAlign: "right" }}>{money(p.cmv)}</span>
            </label>))}
        </div>
        <div className="flex items-center gap-2 mt-3">
          <span><b>{esc.length}</b> pedido(s) · <b>{tot.pecas}</b> peças · <b>{money(tot.cmv)}</b></span>
          <button onClick={onFechar} className="ml-auto px-3 py-1.5 rounded-lg" style={{ background: C.panel2 }}>Cancelar</button>
          <button onClick={onMontar} disabled={!esc.length} className="px-3 py-1.5 rounded-lg font-semibold text-white" style={{ background: C.accent, opacity: esc.length ? 1 : 0.5 }}>Montar a NF-e</button>
        </div>
      </div>
    </div>
  );
}

// v1077 — custos adicionais do pedido: a Meridian lança pelo acesso interno; somam no CMV e aparecem para o cliente
function CustosExtras({ p, interno, onCustos }) {
  const [desc, setDesc] = useState("");
  const [val, setVal] = useState("");
  const [salv, setSalv] = useState(false);
  const l = p.custosExtras || [];
  if (!l.length && !interno) return null;
  const add = async () => {
    if (!desc.trim() || !num(val)) return alerta("Informe a descrição e o valor do custo.");
    setSalv(true); const ok = await onCustos({ adicionar: { descricao: desc, valor: val } }); setSalv(false);
    if (ok) { setDesc(""); setVal(""); }
  };
  return (
    <div className="rounded-lg mt-3 p-3" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide" style={{ color: C.sub }}>Custos adicionais
        {l.length > 0 && <span className="ml-auto normal-case font-semibold" style={{ color: C.red }}>+ {money(p.custosExtrasTotal)} no CMV</span>}</div>
      {l.map((x) => (
        <div key={x.id} className="flex items-center gap-2 text-xs py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>
          <span className="flex-1 font-semibold" style={{ color: C.text }}>{x.descricao}</span>
          <span style={{ color: C.sub }}>{x.em ? dBR(x.em) : ""}{x.por ? ` · ${x.por}` : ""}</span>
          <b className="tabular-nums" style={{ color: C.text }}>{money(x.valor)}</b>
          {interno && <button onClick={async () => { if (await confirmar(`Remover o custo "${x.descricao}" (${money(x.valor)})?`)) onCustos({ remover: x.id }); }} title="Remover custo" style={{ color: C.sub }}><Trash2 size={13} /></button>}
        </div>))}
      {!l.length && <div className="text-xs py-1" style={{ color: C.sub }}>Nenhum custo adicional.</div>}
      {interno && (
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Descrição (ex.: frete, embalagem, arte extra…)" className="flex-1 rounded px-2 py-1.5 text-xs" style={{ ...inp, minWidth: 200 }} />
          <input value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="Valor R$" inputMode="decimal" className="w-28 rounded px-2 py-1.5 text-xs text-right" style={inp} />
          <button onClick={add} disabled={salv} className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: C.accent, color: "#fff", opacity: salv ? 0.6 : 1 }}><Plus size={13} /> Adicionar custo</button>
        </div>)}
    </div>
  );
}

function Caixa({ t, v, cor, sub }) {
  return (
    <div className="rounded-lg px-3 py-2" style={{ background: C.panel2 }}>
      <div className="text-[11px]" style={{ color: C.sub }}>{t}</div>
      <div className="font-bold text-base" style={{ color: cor || C.text }}>{v}</div>
      {sub && <div className="text-[11px]" style={{ color: C.sub }}>{sub}</div>}
    </div>
  );
}
function ResumoValores({ v, mobile, despacho }) {
  // v714 — despacho: só com o pedido indo para a produção (lead time contado a partir daí)
  return (
    <div className="grid gap-2 mt-4" style={{ gridTemplateColumns: `repeat(${mobile ? 2 : 5}, minmax(0, 1fr))` }}>
      <Caixa t="Peças" v={v.pecas} />
      <Caixa t="CMV (valor da FPP × peças)" v={money(v.cmv)} sub={v.extras ? `itens ${money(v.cmvItens)} + adicionais ${money(v.extras)}` : ""} />
      <Caixa t="Valor vendido" v={money(v.venda)} />
      <Caixa t="MC do pedido" v={money(v.mc)} cor={v.mc >= 0 ? C.green : C.red} sub={v.mcPct != null ? pctTxt(v.mcPct) + " do vendido" : ""} />
      <Caixa t="Despacho" v={despacho || (v.lead > 0 ? "após liberar" : "a confirmar")} sub={v.lead > 0 ? `lead time ${v.lead} dias${despacho ? "" : " a partir da liberação"}` : ""} />
    </div>
  );
}

function Janela({ titulo, onFechar, children, largura = 720, rodape }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 anim-fundo" style={{ background: "rgba(0,30,65,.45)" }} onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full flex flex-col shadow-2xl anim-modal" style={{ background: C.panel, maxWidth: largura, maxHeight: "92vh" }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="font-bold" style={{ color: C.navy }}>{titulo}</div>
          <button onClick={onFechar} style={{ color: C.sub }}><X size={18} /></button>
        </div>
        <div className="p-4 overflow-auto flex-1">{children}</div>
        {rodape && <div className="px-4 py-3 flex flex-wrap justify-end gap-2" style={{ borderTop: `1px solid ${C.line}` }}>{rodape}</div>}
      </div>
    </div>
  );
}

// v711 — envio: data limite para receber os dados (link) ou direto para a produção, com os valores do pedido
function EnvioModal({ envio, setEnvio, val, st, onEnviar, onFechar }) {
  const opc = (k, Ic, t, dsc, off) => (
    <button type="button" disabled={off} onClick={() => setEnvio((x) => ({ ...x, modo: k }))} className="flex-1 text-left rounded-xl p-3"
      style={{ border: `2px solid ${envio.modo === k ? C.accent : C.line}`, background: envio.modo === k ? C.accentSoft : C.panel, opacity: off ? 0.45 : 1, minWidth: 220 }}>
      <div className="flex items-center gap-2 font-bold" style={{ color: envio.modo === k ? C.accent : C.navy }}><Ic size={17} /> {t}</div>
      <div className="text-xs mt-1" style={{ color: C.sub }}>{dsc}</div>
    </button>
  );
  return (
    <Janela titulo="Enviar pedido" onFechar={onFechar} largura={760}
      rodape={<><button onClick={onFechar} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Voltar</button>
        <button onClick={onEnviar} disabled={!!st} className="flex items-center gap-2 px-5 py-2 rounded-lg font-bold" style={{ background: C.accent, color: "#fff" }}><Send size={15} /> {st || (envio.modo === "LIMITE" ? "Enviar e abrir o recebimento" : "Enviar para a produção")}</button></>}>
      <div className="text-sm font-semibold mb-2" style={{ color: C.text }}>Como seguir com este pedido?</div>
      <div className="flex flex-wrap gap-2 mb-3">
        {opc("LIMITE", CalendarClock, "Inserir data limite para recebimento de dados", envio.temPE ? "Cria o link para cada pessoa preencher tamanho e personalização. O pedido fica em \"recebendo detalhes\" até o horário limite." : "Nenhum item tem personalização exclusiva.", !envio.temPE)}
        {opc("PRODUCAO", Factory, "Enviar direto para a produção", envio.semLista ? "Há item com personalização exclusiva sem lista: preencha a lista antes ou use a data limite." : "O pedido fica \"liberado para produção\".", envio.semLista)}
      </div>
      {envio.modo === "LIMITE" && (
        <label className="block text-xs mb-3" style={{ color: C.sub }}>Receber dados até (dia e horário)
          <input type="datetime-local" value={envio.limite} onChange={(e) => setEnvio((x) => ({ ...x, limite: e.target.value }))} className="block mt-1 rounded-lg px-3 py-2 text-sm outline-none" style={inp} />
          <span className="block mt-1">No horário limite o link para de aceitar respostas; o que foi preenchido entra na lista e o pedido passa a "liberado para produção".</span>
        </label>
      )}
      <ResumoValores v={val} despacho={envio.modo === "PRODUCAO" && val.lead > 0 ? entregaEm(val.lead) : null} />
      {envio.modo === "LIMITE" && <div className="text-[11px] mt-2" style={{ color: C.sub }}>As peças, o CMV e o vendido são da grade atual: mudam conforme as respostas do link. O despacho é calculado quando o pedido for liberado para a produção.</div>}
    </Janela>
  );
}

// v711 — lista no estilo do painel de produção
function ListaPedidos({ pedidos, mobile, onAbrir, onExcluir, interno, onDespacho, user, clienteId }) {
  const [filtro, setFiltro] = useState("TODOS");
  const [nfSel, setNfSel] = useState(null), [nfAbrir, setNfAbrir] = useState(null);   // v1629 — NF única da Meridian com os pedidos escolhidos
  const [busca, setBusca] = useState("");
  const cont = useMemo(() => pedidos.reduce((m, p) => ({ ...m, [p.status]: (m[p.status] || 0) + 1 }), {}), [pedidos]);
  const n = busca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const lista = pedidos.filter((p) => (filtro === "TODOS" || p.status === filtro) && (!n || [p.numero, p.cliente, p.oc, ...p.itens.map((i) => i.descricao)].join(" ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(n)));
  const tot = lista.reduce((s, p) => ({ pecas: s.pecas + p.pecas, cmv: s.cmv + p.cmv, venda: s.venda + p.venda, mc: s.mc + p.mc }), { pecas: 0, cmv: 0, venda: 0, mc: 0 });
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {[["TODOS", "Todos"], ...Object.entries(STATUS).filter(([k]) => k !== "CANCELADO" || cont[k]).map(([k, [t]]) => [k, t])].map(([k, t]) => (
          <button key={k} onClick={() => setFiltro(k)} className="px-3 py-1.5 rounded-lg text-xs font-semibold"
            style={filtro === k ? { background: C.navy, color: "#fff" } : { background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>
            {t} <span style={{ opacity: 0.7 }}>{k === "TODOS" ? pedidos.length : cont[k] || 0}</span></button>
        ))}
        {interno && clienteId && <button onClick={() => setNfSel(lista.filter((p) => !["CANCELADO", "EM_ABERTO"].includes(p.status) && p.cmv > 0).map((p) => p.id))}
          title="Uma NF-e da Meridian para este cliente com os pedidos escolhidos, pelo CMV (FPP × peças + adicionais)" className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1" style={{ background: C.navy, color: "#fff" }}><FileText size={13} /> Emitir NF dos pedidos</button>}
        {nfSel && <NfPedidosEscolha pedidos={lista.filter((p) => !["CANCELADO", "EM_ABERTO"].includes(p.status))} sel={nfSel} setSel={setNfSel} onFechar={() => setNfSel(null)} onMontar={() => { setNfAbrir(nfSel); setNfSel(null); }} />}
        {nfAbrir && <NfePedidoModal numero={`portal-${nfAbrir.join("-")}`} user={user} portal={{ clienteId, ppIds: nfAbrir }} onClose={() => setNfAbrir(null)} />}
        <div className="relative" style={{ order: -1 }}>
          <Search size={14} className="absolute left-2.5 top-2" style={{ color: C.sub }} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pedido, cliente, item…" className="rounded-lg pl-8 pr-3 py-1.5 text-xs outline-none" style={{ ...inp, width: mobile ? 180 : 240 }} />
        </div>
      </div>
      {!lista.length ? <div className="text-center py-10" style={{ color: C.sub }}>Nenhum pedido{filtro !== "TODOS" ? " neste status" : ""}.</div> : mobile ? (
        lista.map((p) => (
          <button key={p.id} onClick={() => onAbrir(p.id)} className="card-asana w-full text-left rounded-xl p-3 mb-2" style={{ background: C.panel, border: `1px solid ${C.line}`, borderLeft: `4px solid ${(STATUS[p.status] || [])[1] || C.sub}` }}>
            <div className="flex items-center gap-2"><b style={{ color: C.navy }}>{p.numero || "sem nº"}</b><Chip s={p.status} /><span className="ml-auto text-[11px]" style={{ color: C.sub }}>{dBR(p.lancadoEm)}</span></div>
            <div className="text-xs mt-1 font-semibold">{p.cliente || "—"}</div>
            <div className="text-[11px] mt-1" style={{ color: C.sub }}>{p.pecas} pç · CMV {money(p.cmv)} · vendido {money(p.venda)} · MC <b style={{ color: p.mc >= 0 ? C.green : C.red }}>{money(p.mc)}</b>{p.despacho ? ` · despacho ${p.despacho}` : ""}</div>
            {p.rastreio && <div className="text-[11px] mt-1" style={{ color: C.text }}>Rastreio <b className="font-mono">{p.rastreio}</b></div>}
          </button>
        ))
      ) : (
        <div className="rounded-xl overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 1040 }}>
            <thead><tr style={{ background: C.panel2, color: C.sub }}>
              {["Lançado em", "Pedido", "Cliente", "Peças", "CMV", "Vendido", "MC", "MC %", "Despacho", "Status"].map((h, i) => <th key={h} className={`px-3 py-2 font-semibold ${i >= 3 && i <= 7 ? "text-right" : "text-left"}`}>{h}</th>)}<th />
            </tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id} onClick={() => onAbrir(p.id)} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}` }}>
                  <td className="px-3 py-2.5 whitespace-nowrap">{dBR(p.lancadoEm)}</td>
                  <td className="px-3 py-2.5 font-bold" style={{ color: C.navy }}>{p.numero || <span style={{ color: C.sub, fontWeight: 400 }}>sem nº</span>}</td>
                  <td className="px-3 py-2.5"><div className="font-semibold">{p.cliente || "—"}</div><div className="text-[11px] truncate" style={{ color: C.sub, maxWidth: 280 }}>{p.itens.map((i) => i.descricao).join(" · ")}</div></td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{p.pecas}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{money(p.cmv)}{p.custosExtrasTotal ? <div className="text-[10px]" style={{ color: C.red }} title={(p.custosExtras || []).map((x) => `${x.descricao}: ${money(x.valor)}`).join("\n")}>+ {money(p.custosExtrasTotal)} adicionais</div> : null}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{money(p.venda)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-semibold" style={{ color: p.mc >= 0 ? C.green : C.red }}>{money(p.mc)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums font-semibold" style={{ color: p.mc >= 0 ? C.green : C.red }}>{pctTxt(p.mcPct) || "—"}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{interno && !["CANCELADO", "EM_ABERTO"].includes(p.status)   /* v1076 — interno muda o despacho na lista */
                    ? <input type="date" defaultValue={p.despachoISO || ""} key={p.despachoISO || "x"} onClick={(e) => e.stopPropagation()} onBlur={(e) => { if (e.target.value && e.target.value !== p.despachoISO) onDespacho(p, e.target.value); }}
                        title="Data de despacho (só a Meridian altera)" className="rounded px-1.5 py-1 text-xs" style={{ border: `1px solid ${C.accent}`, background: "#fff" }} />
                    : p.despacho || <span style={{ color: C.sub }}>{p.leadTime ? "após liberar" : "—"}</span>}</td>
                  <td className="px-3 py-2.5"><Chip s={p.status} />{p.status === "RECEBENDO_DETALHES" && p.limite && <div className="text-[10px] mt-0.5" style={{ color: C.sub }}>até {limiteTxt(p.limite)}</div>}
                    {p.rastreio && <div className="text-[11px] mt-0.5 font-mono font-semibold whitespace-nowrap" style={{ color: C.text }} title="Código de rastreio">{p.rastreio}</div>}</td>
                  <td className="px-2">{p.editavel && <button onClick={(e) => { e.stopPropagation(); onExcluir(p); }} title="Excluir pedido" style={{ color: C.sub }}><Trash2 size={14} /></button>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr style={{ borderTop: `2px solid ${C.line}`, background: C.panel2 }}>
              <td colSpan={3} className="px-3 py-2 font-semibold">{lista.length} pedido(s)</td>
              <td className="px-3 py-2 text-right font-bold">{tot.pecas}</td><td className="px-3 py-2 text-right font-bold">{money(tot.cmv)}</td>
              <td className="px-3 py-2 text-right font-bold">{money(tot.venda)}</td><td className="px-3 py-2 text-right font-bold" style={{ color: tot.mc >= 0 ? C.green : C.red }}>{money(tot.mc)}</td>
              <td className="px-3 py-2 text-right font-bold" style={{ color: tot.mc >= 0 ? C.green : C.red }}>{tot.venda > 0 ? pctTxt(Math.round((tot.mc / tot.venda) * 1000) / 10) : "—"}</td><td colSpan={3} />
            </tr></tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

// v711 — dados gerais do pedido + edição
function DetalhePedido({ p, user, tamanhos, nomeCliente, mobile, onFechar, onEditar, onExcluir, salvarItem, onEntregue, interno, onDespacho, onEtiqueta, onCustos, urlNf, urlArq, onNf, onTirarNf }) {
  const url = (t) => `${typeof window !== "undefined" ? window.location.origin : ""}/dados/${t}`;
  const copiar = async (t) => { try { await navigator.clipboard.writeText(url(t)); alerta("Link copiado."); } catch { window.prompt("Copie o link:", url(t)); } };
  return (
    <Janela titulo={`${p.numero ? `Pedido ${p.numero}` : "Pedido"} · ${p.cliente || nomeCliente}`} onFechar={onFechar} largura={980}
      rodape={<>
        {p.editavel && <button onClick={onExcluir} className="mr-auto flex items-center gap-1 px-3 py-2 rounded-lg text-sm" style={{ color: C.red, border: `1px solid ${C.line}` }}><Trash2 size={14} /> Excluir</button>}
        <button onClick={onFechar} className="px-4 py-2 text-sm" style={{ color: C.sub }}>Fechar</button>
        {interno && ["FINALIZADO", "DISPONIVEL", "DESPACHADO", "ENTREGUE", "EM_PRODUCAO"].includes(p.status) && <button onClick={onEtiqueta} title="Etiqueta de envio 10 × 15 cm (padrão Correios)" className="flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-sm" style={{ color: C.navy, border: `1px solid ${C.navy}` }}><Printer size={14} /> Gerar etiqueta</button>}
        {(p.status === "DESPACHADO" || p.status === "FINALIZADO" || p.status === "DISPONIVEL") && <button onClick={() => onEntregue(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-sm" style={{ background: C.green, color: "#fff" }}><Package size={14} /> Marcar como entregue</button>}
        {p.status === "ENTREGUE" && <button onClick={() => onEntregue(false)} className="px-3 py-2 rounded-lg text-sm" style={{ color: C.sub, border: `1px solid ${C.line}` }}>Desfazer entregue</button>}
        {p.editavel && <button onClick={onEditar} className="flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-sm" style={{ background: C.accent, color: "#fff" }}><Pencil size={14} /> Editar pedido</button>}
      </>}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Chip s={p.status} />
        <span className="text-xs" style={{ color: C.sub }}>{p.numeroMeridian ? `nº Meridian ${p.numeroMeridian} · ` : ""}lançado em {dBR(p.lancadoEm)}{p.enviadoPor ? ` por ${p.enviadoPor}` : ""}{p.oc ? ` · OC ${p.oc}` : ""}</span>
        {p.status === "RECEBENDO_DETALHES" && p.limite && <span className="text-xs font-semibold" style={{ color: C.accent }}>recebendo dados até {limiteTxt(p.limite)}</span>}
      </div>
      <ResumoValores v={{ pecas: p.pecas, cmv: p.cmv, venda: p.venda, mc: p.mc, mcPct: p.mcPct, lead: p.leadTime, cmvItens: p.cmvItens, extras: p.custosExtrasTotal }} mobile={mobile} despacho={p.despacho} />
      <CustosExtras p={p} interno={interno} onCustos={onCustos} />
      {p.status !== "CANCELADO" && (   // v1078 — NF emitida para o cliente final (PDF) → anexos do pedido na Meridian
        <div className="rounded-lg mt-3 p-3" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide" style={{ color: C.sub }}>NF emitida para o cliente
            <label className="ml-auto flex items-center gap-1 normal-case text-xs px-2.5 py-1 rounded-md font-semibold cursor-pointer" style={{ border: `1px solid ${C.steel}`, color: C.steel }}><Paperclip size={12} /> Anexar NF (PDF)
              <input type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => { const fs = e.target.files; onNf(fs); e.target.value = ""; }} /></label></div>
          {(p.nfsCliente || []).length ? p.nfsCliente.map((a) => (
            <div key={a.id} className="flex items-center gap-2 text-xs py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>
              <FileText size={13} style={{ color: C.red }} />
              <a href={urlNf(a.id)} target="_blank" rel="noreferrer" className="flex-1 font-semibold underline decoration-dotted" style={{ color: C.text }}>{a.nome}</a>
              <span style={{ color: C.sub }}>{dBR(a.em)}</span>
              <button onClick={() => onTirarNf(a)} title="Remover NF" style={{ color: C.sub }}><Trash2 size={13} /></button>
            </div>)) : <div className="text-xs py-1" style={{ color: C.sub }}>Nenhuma NF anexada.</div>}
        </div>)}
      {interno && !["CANCELADO", "EM_ABERTO"].includes(p.status) && (   // v1076 — só pelo ERP
        <label className="flex items-center gap-2 mt-2 text-xs font-semibold" style={{ color: C.accent }}>Data de despacho
          <input type="date" defaultValue={p.despachoISO || ""} key={p.despachoISO || "x"} onBlur={(e) => { if (e.target.value && e.target.value !== p.despachoISO) onDespacho(e.target.value); }} className="rounded px-2 py-1" style={{ border: `1px solid ${C.accent}`, background: "#fff", color: C.text }} />
          <span className="font-normal" style={{ color: C.sub }}>altera o portal e o pedido de venda</span></label>)}
      {p.liberadoEm && <div className="text-xs mt-2" style={{ color: C.sub }}>Liberado para a produção em <b style={{ color: C.text }}>{dBR(p.liberadoEm)}</b></div>}
      {p.rastreio && (   // v1074 — despachado com código de rastreio
        <div className="flex flex-wrap items-center gap-2 mt-2 text-xs rounded-lg px-3 py-2" style={{ background: p.entregueEm ? C.greenSoft : C.accentSoft }}>
          <span style={{ color: C.sub }}>Despachado{p.despachadoEm ? ` em ${dBR(p.despachadoEm)}` : ""} · rastreio</span>
          <b className="font-mono" style={{ color: C.text }}>{p.rastreio}</b>
          <button onClick={async () => { try { await navigator.clipboard.writeText(p.rastreio); alerta("Código copiado."); } catch { window.prompt("Copie o código:", p.rastreio); } }} className="flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold" style={{ color: C.accent, border: `1px solid ${C.accent}` }}><Copy size={12} /> copiar</button>
          {p.entregueEm && <span className="font-semibold" style={{ color: C.green }}>Entregue em {dBR(p.entregueEm)}{p.entreguePor ? ` por ${p.entreguePor}` : ""}</span>}
        </div>
      )}
      {!p.rastreio && p.entregueEm && <div className="text-xs mt-2 font-semibold" style={{ color: C.green }}>Entregue em {dBR(p.entregueEm)}{p.entreguePor ? ` por ${p.entreguePor}` : ""}</div>}
      {p.clienteFinal && <div className="mt-3"><ClienteFinalResumo c={p.clienteFinal} /></div>}
      {p.obs && <div className="text-xs mt-2"><span style={{ color: C.sub }}>Observações:</span> {p.obs}</div>}
      <div className="mt-4 text-xs font-bold uppercase tracking-wide" style={{ color: C.sub }}>Itens</div>
      {p.itens.map((it, k) => (
        <div key={k} className="rounded-lg p-3 mt-2" style={{ border: `1px solid ${C.line}` }}>
          <div className="flex flex-wrap items-center gap-2">
            <b style={{ color: C.navy }}>{it.descricao}</b>
            <span className="text-xs" style={{ color: C.sub }}>{it.pecas} pç ({it.grade.map((g) => `${g.tam} ${g.qtd}`).join(" · ")})</span>
            <span className="ml-auto text-xs" style={{ color: C.sub }}>CMV {money(it.cmv)} · vendido {money(it.venda)}{it.valorVenda ? ` (${money(it.valorVenda)}/pç)` : ""}</span>
          </div>
          {it.dadosUnitarios && <div className="text-xs mt-1" style={{ color: C.steel }}>{resumoDU(it.dadosUnitarios, tamanhos) || "Personalização exclusiva: aguardando a lista"}</div>}
          {(it.artes?.length > 0 || (k === 0 && p.planilhas?.length > 0)) && (   // v1483 — arquivos anexados no pedido
            <div className="flex flex-wrap gap-1.5 mt-2">
              {(it.artes || []).map((a) => (
                <a key={`${a.itemId}-${a.idx}`} href={urlArq(`arte=${a.itemId}:${a.idx}`)} target="_blank" rel="noreferrer" title={`Abrir ${a.nome}`}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-semibold" style={{ border: `1px solid ${C.steel}`, color: C.steel }}>
                  <Paperclip size={12} /> {a.nome}{a.tamanho ? <span className="font-normal" style={{ color: C.sub }}> · {a.tamanho >= 1048576 ? `${(a.tamanho / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(a.tamanho / 1024))} KB`}</span> : null}</a>))}
              {k === 0 && (p.planilhas || []).map((a) => (
                <a key={`pl${a.id}`} href={urlArq(`anexo=${a.id}`)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-semibold" style={{ background: C.greenSoft, color: C.green }}><FileText size={12} /> {a.nome}</a>))}
            </div>)}
          {it.link && p.status === "RECEBENDO_DETALHES" && (
            <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
              <span className="font-mono px-2 py-1 rounded truncate" style={{ background: C.panel2, maxWidth: 380 }}>{url(it.link.token)}</span>
              <button onClick={() => copiar(it.link.token)} className="flex items-center gap-1 px-2 py-1 rounded-md font-semibold" style={{ color: C.accent, border: `1px solid ${C.accent}` }}><Copy size={12} /> copiar link</button>
            </div>
          )}
          {p.editavel && it.dadosUnitarios && <ItemPE p={p} it={it} idx={k} user={user} tamanhos={tamanhos} nomeCliente={nomeCliente} salvar={(body) => salvarItem(k, body)} />}
        </div>
      ))}
    </Janela>
  );
}

// personalização exclusiva de um item já criado: lista, respostas do link e fechar preenchimento
function ItemPE({ p, it, idx, user, tamanhos, nomeCliente, salvar }) {
  const [aberto, setAberto] = useState(false);
  const gradeIni = () => { const g = it.gradeToda || it.grade || []; const tem = new Set(g.map((x) => x.tam)); return [...g, ...tamanhos.filter((t) => !tem.has(t)).map((t) => ({ tam: t, qtd: "" }))]; };
  const [du, setDu] = useState(it.dadosUnitarios || null);
  const [grade, setGrade] = useState(gradeIni);
  const [st, setSt] = useState("");
  const gravar = async (duNovo = du, gradeNova = grade) => {
    setSt("Salvando…");
    try { await salvar({ dadosUnitarios: duNovo, grade: gradeNova }); setSt("Salvo ✓"); setTimeout(() => setSt(""), 2500); } catch (e) { alerta(e.message); setSt(""); }
  };
  return (
    <div className="mt-2">
      <button onClick={() => setAberto((x) => !x)} className="text-xs px-2 py-1 rounded-md font-semibold" style={{ border: `1px solid ${C.steel}`, color: C.steel }}>{aberto ? "fechar" : "personalização exclusiva: lista e respostas"}</button>
      {aberto && (
        <div className="mt-2">
          <GradeEditor grade={grade} tamanhos={tamanhos} onChange={setGrade} />
          <DadosUnitarios du={du} onChange={setDu} grade={grade} onGrade={setGrade} tamanhos={tamanhos} uid={user.id}
            titulo={`${nomeCliente} · ${it.descricao}`} clienteNome={nomeCliente} ppId={p.id} itemIdx={idx} onLinkCriado={(novo) => gravar(novo, grade)} />
          <div className="flex items-center gap-2 mt-2">
            <span className="text-xs" style={{ color: C.sub }}>{st}</span>
            <button onClick={() => gravar()} disabled={st === "Salvando…"} className="ml-auto px-4 py-2 rounded-lg font-semibold text-sm" style={{ background: C.accent, color: "#fff" }}>Salvar item</button>
          </div>
        </div>
      )}
    </div>
  );
}
