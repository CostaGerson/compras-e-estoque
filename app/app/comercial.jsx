"use client";
import React, { useState, useEffect, useMemo, useRef } from "react";
import ProducaoGestao from "./producaoGestao";   // v1565 — Acompanhamento = a lista da Operação filtrada pelo vendedor
import { veValoresPP, tem } from "@/lib/acesso";
import { fornecedoresParecidos } from "@/lib/artigoPadrao";   // v1143
import { elasticoCalc, faixaCalc, botaoUnit, faixaPedeCor, FAIXA_CORES, semAv, fmtNum, obsBotao, PECAS_ESPECIAIS, ehPecaAberta, ehRevenda, golaPunhoInfo, opcoesGolaPunho, ehSobreposto } from "@/lib/fppAv";   // v410 · v512
import {
  Briefcase, Calculator, Database, ExternalLink, Save, History, Lock, Unlock,
  Pencil, RotateCcw, ChevronDown, ChevronRight, X, FileText, Send, Search, Printer, SlidersHorizontal, Copy, ArrowLeft, Layers, Users, Shirt, Handshake, Plus, Trash2, Paperclip, Upload, Star, Store, ShoppingCart,
  BookOpen,   // v1167
} from "lucide-react";
import FrenteCaixa from "./frenteCaixa";   // v1084
import PropostaRapida from "./propostaRapida";   // v1808
import { alerta, confirmar, perguntar, escolher as escolherOpcao } from "./dialogo";   // v424 — popups do sistema
import { ItemPadraoModal } from "./itensPadrao";
import SolicitarLancamento from "./solicitarLancamento";   // v812   // v701 — tornar a FPP um item padrão do cliente
import { abrirJanelaFpp, imprimirFpps } from "./impressaoFpp";
import { gerarPropostaPdf } from "./propostaPdf";   // v848 — proposta no padrão do CRM, gerada pelo sistema   // v692 — FPP em PDF no padrão do PV

/* Paleta Meridian (igual ao restante do sistema) */
const C = {
  bg: "#F5F6F8", panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC",
  text: "#1F2733", sub: "#667085", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", blue: "#2E7CD6", blueSoft: "#EAF2FC",
  yellow: "#C08401", yellowSoft: "#FFF6DD", red: "#D92D20", redSoft: "#FDECEA", navy: "#001E41",
};
const fmtFpp = (n) => (n ? String(n).padStart(5, "0") : "—");
// v513 — onde o usuário estava nas FPPs salvas (guia, negociação aberta, busca, ordem) sobrevive à edição e ao Voltar
const ssLer = (k, d) => { try { const v = sessionStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const ssGravar = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} };

const CRM_URL = process.env.NEXT_PUBLIC_CRM_URL || "https://crm.meridianpro.com.br";   // v455 — domínio com https

const brl = (n) => "R$ " + (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const num = (v) => { const n = parseFloat(String(v).replace(",", ".")); return isNaN(n) ? 0 : n; };
const pcmTxt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");   // v1041 — peças por metro (papel de sublimação)

/* ---------- volta para a operação: por peça ----------
   Sempre: reembolso de consumo, corte, expedição/acabamento e LOGÍSTICA BASE (frete e embalagem são externos, nunca voltam).
   Com "processo interno": facção (costura) e cada técnica de personalização. */
function calcVolta(params, tipo, e = {}, over = {}) {
  if (!params || !e?.item) return null;
  const o = over || {};
  const pg = (grupo, chave, campo = "valor") => {
    const t = params[tipo]?.[grupo] || params.COMUM?.[grupo] || [];
    const row = t.find((x) => x.chave === chave);
    if (!row) return 0;
    const path = `${grupo}:${chave}:${campo}`;
    if (o[path] != null && o[path] !== "") return num(o[path]);
    return campo === "valor" ? row.valor : (row.extra ? row.extra[campo] : 0);
  };
  const cg = (chave) => {
    const path = `CONST:${chave}:valor`;
    if (o[path] != null && o[path] !== "") return num(o[path]);
    const row = (params?.[tipo]?.CONST || []).find((x) => x.chave === chave) || (params?.COMUM?.CONST || []).find((x) => x.chave === chave);
    return row ? Number(row.valor) || 0 : 0;
  };
  const qt = Math.max(1, num(e.qtde));
  const perTec = (p) => (p ? (num(p.arte) / qt) + POS.reduce((s, [k]) => s + num(p[k]), 0) : 0);
  const aberta = ehPecaAberta(e.item), revenda = ehRevenda(e.item, tipo);   // v512
  const v = {
    corte: revenda || corteLaserDe(e) != null || e.corteTerc ? 0 : aberta ? num(e.abCorte) : Number(pg("PECA", e.item, "corte")) || 0,   // v659 — corte a laser é terceirizado
    silk: (e.silk?.interno ? perTec(e.silk) : 0) + persPorTecnica(e, params, true).silk,
    bordado: (e.bordado?.interno ? perTec(e.bordado) : 0) + persPorTecnica(e, params, true).bordado,
    sublimacao: (e.sublimacao?.interno ? perTec(e.sublimacao) : 0) + persPorTecnica(e, params, true).sublimacao,
    costura: !revenda && e.faccaoInterna ? num(e.faccao) : 0,
    acabamento: revenda || e.acabTerc ? 0 : aberta ? num(e.abAcab) : Number(tipo === "MALHA" ? pg("PECA", e.item, "exped") : pg("PECA", e.item, "acab")) || 0,
    logistica: cg("LOGISTICA_BASE"),
    consumo: revenda ? 0 : cg("REEMBOLSO_CONSUMO"),
  };
  v.personalizacao = v.silk + v.bordado + v.sublimacao;
  v.total = v.corte + v.personalizacao + v.costura + v.acabamento + v.logistica + v.consumo;
  return v;
}

/* clonar FPP: cria uma cópia salva com o nome "CÓPIA DE ..." e devolve a ficha nova */
const nomeCopia = (f) => `CÓPIA DE ${f.nomeComercial || f.item || "FPP"}`.toUpperCase();
async function clonarFpp(fpp, user, origemId) {
  const criador = { criadoPorId: user?.id ?? null, criadoPorNome: `${user?.nome || ""} ${user?.sobrenome || ""}`.trim() || null };
  const confere = (d) => {
    if (!d?.id) throw new Error("A cópia não foi criada. Nada foi alterado.");
    if (origemId && d.id === origemId) throw new Error("A cópia voltou com o mesmo nº da original. Nada foi alterado.");
    return d;
  };
  if (fpp.id && !origemId) {   // FPP salva: o servidor copia direto do banco
    const r = await fetch(`/api/fpp/${fpp.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "clonar", ...criador }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Erro ao clonar. Nada foi alterado.");
    if (d.id === fpp.id) throw new Error("A cópia voltou com o mesmo nº da original. Nada foi alterado.");
    return confere(d);
  }
  const nome = nomeCopia(fpp);
  const body = {
    tipo: fpp.tipo, item: fpp.item, nomeComercial: nome, clienteId: fpp.clienteId ?? null, clienteNome: fpp.clienteNome ?? null, clienteGrupoId: fpp.clienteGrupoId ?? null,
    negociacao: fpp.negociacao ?? null, qtde: fpp.qtde ?? null, condicaoPagamento: fpp.condicaoPagamento ?? null, leadTime: fpp.leadTime ?? null,
    entradas: { ...(fpp.entradas || {}), nomeComercial: nome, grupoCores: undefined, corPrincipal: undefined }, overrides: fpp.overrides || null, resultados: fpp.resultados || {},
    custoProducao: fpp.custoProducao ?? null, custoFinal: fpp.custoFinal ?? null, valorProposto: fpp.valorProposto ?? null,
    margem: fpp.margem ?? null, totalItem: fpp.totalItem ?? null,
    criadoPorId: user?.id ?? null, criadoPorNome: `${user?.nome || ""} ${user?.sobrenome || ""}`.trim() || null,
    ...(origemId ? { copiarEstampasDe: origemId } : {}),   // v806
  };
  const r = await fetch("/api/fpp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Erro ao clonar. Nada foi alterado.");
  return confere(d);
}

/* ============================================================ */
export default function Comercial({ user, master, fppInicial, componentes = {} }) {
  const [solLanc, setSolLanc] = useState(false);   // v812 · v842 — botão na tela principal do Comercial
  const [view, setView] = useState(fppInicial?.id ? "fpp" : null); // null = landing (2 cards) | "fpp" | "acomp"
  const voltarFpp = useRef(null);   // v513 — o Voltar devolve para onde estava (negociação, lista, pedido…) antes de sair da FPP

  if (view === "acomp") {   // v381
    return (
      <div>
        <div className="flex items-center gap-1 text-sm mb-4 flex-wrap">
          <button onClick={() => setView(null)} className="flex items-center gap-1 mr-2 px-2 py-1 rounded" style={{ color: "#001E41" }}><ArrowLeft size={15} /> Voltar</button>
          <button onClick={() => setView(null)} style={{ color: C.sub }}>Comercial</button>
          <ChevronRight size={13} style={{ color: C.sub }} />
          <span className="font-semibold" style={{ color: C.text }}>Acompanhamento</span>
        </div>
        <ProducaoGestao user={user} componentes={componentes} veVal={veValoresPP(user)} comercial />
      </div>
    );
  }

  if (view === "caixa") {   // v1084 — frente de caixa da loja física
    return (
      <div>
        <div className="flex items-center gap-1 text-sm mb-4 flex-wrap">
          <button onClick={() => setView(null)} className="flex items-center gap-1 mr-2 px-2 py-1 rounded" style={{ color: "#001E41" }}><ArrowLeft size={15} /> Voltar</button>
          <button onClick={() => setView(null)} style={{ color: C.sub }}>Comercial</button>
          <ChevronRight size={13} style={{ color: C.sub }} />
          <span className="font-semibold" style={{ color: C.text }}>Frente de caixa · loja física</span>
        </div>
        <FrenteCaixa user={user} />
      </div>
    );
  }

  if (view === "prop") {   // v1808 — proposta sem FPP, com os dados mínimos
    return (
      <div>
        <div className="flex items-center gap-1 text-sm mb-4 flex-wrap">
          <button onClick={() => setView(null)} className="flex items-center gap-1 mr-2 px-2 py-1 rounded" style={{ color: "#001E41" }}><ArrowLeft size={15} /> Voltar</button>
          <button onClick={() => setView(null)} style={{ color: C.sub }}>Comercial</button>
          <ChevronRight size={13} style={{ color: C.sub }} />
          <span className="font-semibold" style={{ color: C.text }}>Proposta rápida</span>
        </div>
        <PropostaRapida user={user} />
      </div>
    );
  }

  if (view === "fpp") {
    return (
      <div>
        <div className="flex items-center gap-1 text-sm mb-4 flex-wrap">
          <button onClick={() => { if (!voltarFpp.current?.()) setView(null); }} className="flex items-center gap-1 mr-2 px-2 py-1 rounded" style={{ color: "#001E41" }}><ArrowLeft size={15} /> Voltar</button>
          <button onClick={() => setView(null)} style={{ color: C.sub }}>Comercial</button>
          <ChevronRight size={13} style={{ color: C.sub }} />
          <span className="font-semibold" style={{ color: C.text }}>Orçamentação (FPP)</span>
        </div>
        <Fpp user={user} master={master} abrirId={fppInicial?.id} abrirVoltar={fppInicial?.voltar} voltarRef={voltarFpp} componentes={componentes} />
      </div>
    );
  }

  return (
    <div>
      {/* v842 — solicitar lançamento: mensagem do sistema para o PCP (saiu de dentro da Orçamentação) */}
      {solLanc && <SolicitarLancamento user={user} nort={solLanc === "NORT"} onClose={() => setSolLanc(false)} />}
      <div className="grid gap-3 mb-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(188px, 1fr))" }}>   {/* v1090 · v1808 (8 cards: letra e margem menores) — todos os cards numa linha (quebra só no celular) */}
        {[
          ["solic", Send, "Solicitação lançamento MERIDIAN", "Manda o pedido para o PCP lançar", () => setSolLanc(true)],   // v844 — card laranja
          // v1083 — pedido NORT × Meridian (até 70 peças, custo da FPP) com a venda ao cliente final no Portal NORT
          // v1240 — o pedido NORT também vira solicitação para o PCP lançar (mesmos campos da Meridian); o PCP lança em Produção › Lançar pedido NORT
          ["nort", Store, "Solicitação lançamento NORT", "Venda da NORT (até 70 peças): manda o pedido para o PCP lançar", () => setSolLanc("NORT")],
          ["caixa", ShoppingCart, "Frente de caixa", "Loja física: orçamento e venda ao vivo, preço tabelado e estoque da loja", () => setView("caixa")],   // v1084
          ["fpp", Calculator, "Orçamentação (FPP)", "Fichas de precificação, negociações e propostas", () => setView("fpp")],
          ...(tem(user, "proposta") ? [["prop", FileText, "Proposta rápida", "Preencha o mínimo e gere o PDF no padrão da proposta, sem FPP", () => setView("prop")]] : []),   // v1808
          ["acomp", Layers, "Acompanhamento", "Seus pedidos e a situação de cada peça no PCP", () => setView("acomp")],
          ["crm", Briefcase, "CRM", "Abre o CRM Meridian em uma nova aba", () => window.open(CRM_URL, "_blank", "noopener")],
          ["catalogo", BookOpen, "Catálogo Meridian", "Artigos de todos os fornecedores (Drive), em nova aba", () => window.open("/api/catalogo-meridian", "_blank", "noopener")],   // v1167
        ].map(([k, Ico, t, sub, go]) => (
          <button key={k} onClick={go} title={sub} className="text-left rounded-2xl px-3 py-4 transition-shadow hover:shadow-lg min-w-0 flex items-center" style={{ background: C.panel, border: `1px solid ${C.line}`, color: C.navy }}>
            <div className="flex items-center gap-2 w-full"><Ico size={18} className="shrink-0" style={{ color: C.sub }} /><span className="text-sm font-bold leading-tight flex-1">{t}</span>{(k === "crm" || k === "catalogo") && <ExternalLink size={14} className="shrink-0" style={{ color: C.sub }} />}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- CRM embutido ---------------- */

/* ============================================================
   FPP — Ficha de Precificação de Produtos
   ============================================================ */
const POS = [["peitoD", "Peito D"], ["peitoE", "Peito E"], ["mangaD", "Manga D"], ["mangaE", "Manga E"], ["costas", "Costas"]];
// v272 — personalização por aplicação: local + método (silk cobra R$/cor das Análises; os demais, valor digitado)
const LOCAIS_PERS = [["PEITO_E", "Peito esq."], ["PEITO_D", "Peito dir."], ["PEITO_C", "Peito central"], ["COSTAS_SUP", "Costas sup."], ["COSTAS_MEIO", "Costas meio"], ["COSTAS_INF", "Costas inf."], ["MANGA_D", "Manga dir."], ["MANGA_E", "Manga esq."]];
// v693 — calça/bermuda/short: laterais das pernas e bolsos dianteiros e traseiros
const LOCAIS_CALCA = [["PERNA_LAT_D", "Lateral perna dir."], ["PERNA_LAT_E", "Lateral perna esq."], ["BOLSO_DIANT_D", "Bolso diant. dir."], ["BOLSO_DIANT_E", "Bolso diant. esq."], ["BOLSO_TRAS_D", "Bolso tras. dir."], ["BOLSO_TRAS_E", "Bolso tras. esq."], ["BOLSO_LAT_D", "Bolso lateral dir."], ["BOLSO_LAT_E", "Bolso lateral esq."]];
const ehCalca = (item) => /CALCA|CALÇA|BERMUDA|SHORT/i.test(String(item || "").normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
const locaisDaPeca = (item) => (ehCalca(item) ? LOCAIS_CALCA : LOCAIS_PERS);
const METODOS_PERS = [["SILK", "Silk", true], ["BORDADO", "Bordado", true], ["DTF", "DTF", false], ["SUBLIMACAO", "Sublimação", false]];
const TEC_DO_METODO = { SILK: "silk", DTF: "silk", BORDADO: "bordado", SUBLIMACAO: "sublimacao" };
// v414 → v973 — exibição da FPP em maiúsculas
const SIGLAS_SC = new Set(["DTF", "DTG", "MC", "ML", "PA", "PU", "PVC", "EVA", "NF", "OP", "FPP", "CNPJ", "LTDA", "ME", "EPP", "SA", "UV"]);
function sc(t) {   // v973 — FPP toda em MAIÚSCULAS (antes: "primeira maiúscula")
  const s0 = String(t ?? "");
  return s0.toLocaleUpperCase("pt-BR");
}
const LOCAL_ETIQUETA = ["ETIQUETA_INT", "Etiqueta interna"];   // v988 — silk: etiqueta interna
const nomeLocal = (k) => (k === "TOTAL" ? "Total" : ([...LOCAIS_PERS, ...LOCAIS_CALCA, LOCAL_ETIQUETA].find((x) => x[0] === k) || [k, k])[1]);   // v659
const nomeMetodo = (k) => (METODOS_PERS.find((x) => x[0] === k) || [k, k])[1];
const silkPorCorDe = (params) => Number(params?.OPERACIONAL?.silkPorCor) || 0.8;
// valor por peça de uma aplicação
// v659 — sublimação: local "Total" e corte interno ou a laser. Laser: o valor informado substitui o corte da ficha
//   e o corte passa a ser terceirizado (não volta para a fábrica).
const LOCAL_TOTAL = ["TOTAL", "Total"];
function corteLaserDe(e) {
  const a = (Array.isArray(e?.personalizacoes) ? e.personalizacoes : []).find((x) => x.metodo === "SUBLIMACAO" && x.corteSub === "LASER" && num(x.corteLaser) > 0);
  return a ? num(a.corteLaser) : null;
}
// v987 — sublimação: calandragem (terceirizada) entra no valor da aplicação
// v988 — fixação da sublimação: calandragem (terceirizada, valor digitado) ou prensagem interna (custo fixo do banco: COMUM · CONST · SUB_PRENSAGEM)
const fixacaoDe = (a) => (a?.fixacao || (a?.calandra ? "CALANDRA" : ""));
function calandraDe(a) { return a && a.metodo === "SUBLIMACAO" && fixacaoDe(a) === "CALANDRA" && num(a.calandraValor) > 0 ? num(a.calandraValor) : 0; }
function prensagemPreco(params) { const r = (params?.COMUM?.CONST || []).find((x) => x.chave === "SUB_PRENSAGEM"); return r ? Number(r.valor) || 0 : 1.2; }
function prensagemDe(a, params) { return a && a.metodo === "SUBLIMACAO" && fixacaoDe(a) === "PRENSA" ? prensagemPreco(params) : 0; }
function valorAplicacao(a, params, semTerc) {
  if (!a) return 0;
  // v1584 — personalização de sublimação = impressão (papel m/peça × custo do metro impresso) + corte a laser + fixação.
  //   Terceirizada com R$/peça informado: o terceiro cobra a impressão; sem R$/peça, a impressão é a nossa (papel × metro).
  if (a.metodo === "SUBLIMACAO") return impressaoSub(a, params) + (semTerc ? 0 : calandraDe(a) + laserSubDe(a)) + prensagemDe(a, params);   // v922 — papel (interna) · v987 calandragem · v988 prensagem
  return a.metodo === "SILK" ? (Number(a.cores) || 0) * silkPorCorDe(params) : num(a.valor);
}
// v922 — sublimação: consumo de papel (m/peça) por local. "Total": o papel é o comprimento do corte — digitado na aplicação;
//   demais locais: o digitado ou o padrão do local no banco de dados (COMUM · SUB_PAPEL). R$/m do papel: COMUM · CONST · SUB_PAPEL_METRO.
function papelSubPadrao(local, params) { const r = (params?.COMUM?.SUB_PAPEL || []).find((x) => x.chave === local); return r ? Number(r.valor) || 0 : 0; }
function papelSubDe(a, params) { if (!a || a.metodo !== "SUBLIMACAO") return 0; return num(a.papel) > 0 ? num(a.papel) : a.local === "TOTAL" ? 0 : papelSubPadrao(a.local, params); }
function laserSubDe(a) { return a && a.metodo === "SUBLIMACAO" && a.corteSub === "LASER" ? num(a.corteLaser) : 0; }
function papelUsado(a) { return !!a && a.metodo === "SUBLIMACAO"; }   // v1596 — sem R$/peça na sublimação: impressão = papel × custo do metro   // v1584 — a impressão é nossa (papel × custo do metro)
function impressaoSub(a, params) { return (papelUsado(a) ? papelSubDe(a, params) * papelPrecoDe(params) : 0); }
function papelPrecoDe(params) { const r = (params?.COMUM?.CONST || []).find((x) => x.chave === "SUB_PAPEL_METRO"); return r ? Number(r.valor) || 0 : 0; }
// sublimação total na malha: consumo de malha = papel (m/peça) ÷ rendimento da malha (m/kg) → rendimento da peça = m/kg ÷ papel
function subTotalMalha(f) {
  const a = (Array.isArray(f?.personalizacoes) ? f.personalizacoes : []).find((x) => x.metodo === "SUBLIMACAO" && x.local === "TOTAL");
  if (!a) return null;
  const papel = num(a.papel), rendM = num(f?.artigoDet?.rendimento);
  return { papel, rendM, rendCons: papel > 0 && rendM > 0 ? rendM / papel : 0, falta: !(papel > 0) ? "PAPEL" : !(rendM > 0) ? "RENDIMENTO" : null };
}
// soma por técnica (silk/bordado/sublimação), só internas ou todas
function persPorTecnica(e, params, soInternas) {
  const out = { silk: 0, bordado: 0, sublimacao: 0 };
  for (const a of Array.isArray(e?.personalizacoes) ? e.personalizacoes : []) {
    if (soInternas && !a.interno) { if (prensagemDe(a, params)) out.sublimacao += prensagemDe(a, params); if (papelUsado(a)) out.sublimacao += papelSubDe(a, params) * papelPrecoDe(params); continue; }   // v1584 — impressão nossa volta para a operação   // v988 — prensagem é interna mesmo com a sublimação terceirizada
    const t = TEC_DO_METODO[a.metodo] || "silk";
    out[t] += valorAplicacao(a, params, soInternas);   // v987 — na volta para a operação, a calandragem (terceirizada) não entra
  }
  return out;
}

// Condições de pagamento -> parcelas {frac, dias, tipo}. tipo boleto = incide juros de título.
const COND_PAGTO = {
  "ANTECIPADO TOTAL": [{ frac: 1, dias: 0, tipo: "ant" }],
  "50 PEDIDO / 50 ENTREGA": [{ frac: .5, dias: 0, tipo: "ant" }, { frac: .5, dias: 0, tipo: "entrega" }],
  "50 PEDIDO / 25 ENTREGA / 25 BOLETO 30D": [{ frac: .5, dias: 0, tipo: "ant" }, { frac: .25, dias: 0, tipo: "entrega" }, { frac: .25, dias: 30, tipo: "boleto" }],
  "BOLETO 30D": [{ frac: 1, dias: 30, tipo: "boleto" }],
  "BOLETO 60D": [{ frac: 1, dias: 60, tipo: "boleto" }],
  "BOLETO 90D": [{ frac: 1, dias: 90, tipo: "boleto" }],
  "BOLETO 120D": [{ frac: 1, dias: 120, tipo: "boleto" }],
  "BOLETO 30/60": [{ frac: .5, dias: 30, tipo: "boleto" }, { frac: .5, dias: 60, tipo: "boleto" }],
  "BOLETO 30/45/60": [{ frac: 1 / 3, dias: 30, tipo: "boleto" }, { frac: 1 / 3, dias: 45, tipo: "boleto" }, { frac: 1 / 3, dias: 60, tipo: "boleto" }],
  "BOLETO 30/60/90": [{ frac: 1 / 3, dias: 30, tipo: "boleto" }, { frac: 1 / 3, dias: 60, tipo: "boleto" }, { frac: 1 / 3, dias: 90, tipo: "boleto" }],
  "BOLETO 30/60/90/120": [{ frac: .25, dias: 30, tipo: "boleto" }, { frac: .25, dias: 60, tipo: "boleto" }, { frac: .25, dias: 90, tipo: "boleto" }, { frac: .25, dias: 120, tipo: "boleto" }],
};
const COND_LISTA = Object.keys(COND_PAGTO);

// v686 — FPP: prazo de pagamento igual ao do pedido (entrada + parcelas em dias corridos/úteis a contar da emissão do pedido, NF ou entrega).
//   Valor em R$ ou em % do total ("50%"); parcela sem valor divide igualmente o que sobra. FPP antiga (condição da lista) é convertida.
function pagDeCond(cond) {
  const l = COND_PAGTO[cond] || COND_PAGTO["ANTECIPADO TOTAL"];
  const pct = (x) => `${Math.round(x * 10000) / 100}%`.replace(".", ",");
  const ant = l.filter((p) => p.tipo === "ant").reduce((s, p) => s + p.frac, 0);
  return {
    entrada: ant > 0 ? { valor: pct(ant) } : null,
    parcelas: l.filter((p) => p.tipo !== "ant").map((p) => ({ dias: String(p.dias), tipo: "CORRIDOS", base: p.tipo === "entrega" ? "ENTREGA" : "NF", valor: pct(p.frac) })),
  };
}
const pagamentoFpp = (f) => (f.pagamento && typeof f.pagamento === "object" ? f.pagamento : pagDeCond(f.condPagamento));
const ehPct = (v) => /%\s*$/.test(String(v ?? ""));
const valPag = (v, total) => (ehPct(v) ? total * num(String(v).replace("%", "")) / 100 : num(v));
// frações do total por parcela: { entrada, parcelas: [{ frac, dias, tipo, base, valor }], soma }
export function fracoesPag(pag, total) {
  const T = total > 0 ? total : 100;   // sem valor proposto: só % e divisão igual
  const v = (x) => (total > 0 || ehPct(x) ? valPag(x, T) : 0);
  const ent = pag?.entrada ? Math.max(0, v(pag.entrada.valor)) : 0;
  const lst = Array.isArray(pag?.parcelas) ? pag.parcelas : [];
  const fixas = lst.reduce((s, x) => s + Math.max(0, v(x.valor)), 0);
  const livres = lst.filter((x) => !(v(x.valor) > 0)).length;
  const cada = livres ? Math.max(0, T - ent - fixas) / livres : 0;
  const parcelas = lst.map((x) => {
    const valor = v(x.valor) > 0 ? v(x.valor) : cada;
    return { frac: valor / T, valor: total > 0 ? valor : null, dias: Math.max(0, Math.round(num(x.dias))), tipo: x.tipo === "UTEIS" ? "UTEIS" : "CORRIDOS", base: ["EMISSAO", "NF", "ENTREGA"].includes(x.base) ? x.base : "NF" };
  });
  const soma = (ent + parcelas.reduce((s, x) => s + x.frac * T, 0)) / T;
  return { entrada: ent / T, entradaValor: total > 0 ? ent : null, parcelas, soma, ok: Math.abs(soma - 1) < 0.0005 };
}
// v1808 — linhas do quadro de pagamento do PDF (proposta da FPP e proposta rápida)
const QUANDO_PAG = { EMISSAO: "O PEDIDO", NF: "A EMISSÃO DA NF", ENTREGA: "A ENTREGA" };
const NO_PAG = { EMISSAO: "NA CONFIRMAÇÃO DO PEDIDO", NF: "NO FATURAMENTO (EMISSÃO DA NF)", ENTREGA: "NA ENTREGA" };
export const linhasPagProposta = (fr, total) => [
  ...(fr.entrada > 0 ? [{ rotulo: "ENTRADA", frac: fr.entrada, valor: total * fr.entrada, quando: "NA CONFIRMAÇÃO DO PEDIDO" }] : []),
  ...fr.parcelas.map((x, k) => ({ rotulo: fr.parcelas.length > 1 || fr.entrada > 0 ? `PARCELA ${k + 1}` : "PAGAMENTO ÚNICO", frac: x.frac, valor: total * x.frac,
    quando: x.dias > 0 ? `${x.dias} DIAS ${x.tipo === "UTEIS" ? "ÚTEIS" : "CORRIDOS"} APÓS ${QUANDO_PAG[x.base]}` : NO_PAG[x.base] })),
];
const SIG_BASE = { EMISSAO: "PEDIDO", NF: "NF", ENTREGA: "ENTREGA" };
export function textoPagFpp(pag, total) {
  const fr = fracoesPag(pag, total);
  const pc = (x) => `${Math.round(x * 1000) / 10}%`.replace(".", ",");
  const partes = [];
  if (fr.entrada > 0) partes.push(`ENTRADA ${pc(fr.entrada)}`);
  if (fr.parcelas.length) partes.push(fr.parcelas.map((x) => `${x.dias} ${x.tipo === "UTEIS" ? "DU" : "DD"} ${SIG_BASE[x.base]}${fr.parcelas.length > 1 || fr.entrada > 0 ? ` (${pc(x.frac)})` : ""}`).join(" / "));
  return partes.join(" + ") || "À VISTA";
}
// v686 — op. título: banco ou factoring (FPP antiga com "SIM" = banco)
const modoTitulo = (v) => (v === "FACTORING" ? "FACTORING" : v === "BANCO" || v === "SIM" ? "BANCO" : "NAO");
const MARGEM_SUGERIDA = 0.2;   // v294 — sugestão do valor proposto: 20% de margem de contribuição

// v294 — costura: só os tipos condizentes com o nome da peça (camiseta não oferece calça etc.)
const semAc = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
function costuraDaPeca(item, lista) {
  const d = semAc(item);
  if (!d) return lista;
  const pre = (...ps) => lista.filter((c) => ps.some((p) => c.k === p || c.k.startsWith(p + "_")));
  let l = null;
  if (/AVENTAL/.test(d)) l = pre("AVENTAL");
  else if (/TOUCA|MASCARA/.test(d)) l = pre("TOUCA");
  else if (/CALCA|BERMUDA|SHORT/.test(d)) l = pre(/JEANS/.test(d) ? "CALCA_JEANS" : /SOCIAL/.test(d) ? "CALCA_SOCIAL" : "CALCA_OPERACIONAL");
  else if (/JAQUETA|PARKA|CORTA.?VENTO/.test(d) || (/BLUSAO|AGASALHO/.test(d) && /BRIM|TACTEL|NYLON/.test(d))) l = pre("JAQUETA");
  else if (/JALECO|GUARDA.?PO/.test(d)) l = pre("JALECO_OPERACIONAL");
  else if (/POLO/.test(d)) l = pre("POLO");
  else if (/MOLETOM|AGASALHO|BLUSAO|CASACO/.test(d)) l = pre("MOLETOM");
  else if (/CAMISETA|BABY ?LOOK|REGATA|T-?SHIRT/.test(d)) l = pre(/\bML\b|MANGA LONGA/.test(d) ? "CAMISETA_ML" : /\bMC\b|MANGA CURTA/.test(d) ? "CAMISETA_MC" : "CAMISETA");
  else if (/CAMISA/.test(d)) l = pre("CAMISA_SOCIAL");
  return l && l.length ? l : lista;
}

// ----- Dias úteis (feriados nacionais/bancários do Brasil) -----
function pascoa(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
    f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mes - 1, dia);
}
function feriadosBR(y) {
  const p = pascoa(y), mov = (n) => { const x = new Date(p); x.setDate(x.getDate() + n); return x; };
  const set = new Set();
  // fixos nacionais (bancários): [mês0, dia]
  [[0, 1], [3, 21], [4, 1], [8, 7], [9, 12], [10, 2], [10, 15], [10, 20], [11, 25]].forEach(([m, dd]) => set.add(`${y}-${m}-${dd}`));
  // móveis: carnaval (seg/ter), sexta santa, corpus christi
  [mov(-48), mov(-47), mov(-2), mov(60)].forEach((x) => set.add(`${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`));
  return set;
}
function ehUtil(dt, fer) { const w = dt.getDay(); if (w === 0 || w === 6) return false; return !fer.has(`${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`); }
function addDiasUteis(base, n) {
  const fer = new Set(); [base.getFullYear(), base.getFullYear() + 1].forEach((a) => feriadosBR(a).forEach((v) => fer.add(v)));
  const dt = new Date(base); let add = 0;
  while (add < n) { dt.setDate(dt.getDate() + 1); if (ehUtil(dt, fer)) add++; }
  return dt;
}
// prazo em dias corridos = dias até o vencimento + 2 dias úteis de compensação
function prazoComComp(dias) {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const venc = new Date(hoje); venc.setDate(venc.getDate() + dias);
  const comp = addDiasUteis(venc, 2);
  return Math.round((comp - hoje) / 86400000);
}
// v686 — prazo da parcela em dias corridos (dias úteis convertidos) + 2 dias úteis de compensação; parcela sem prazo = 0
function prazoParcela(p) {
  if (!(p.dias > 0)) return 0;
  if (p.tipo !== "UTEIS") return prazoComComp(p.dias);
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return prazoComComp(Math.round((addDiasUteis(hoje, p.dias) - hoje) / 86400000));
}

function personalizacaoVazia() { return { arte: "", peitoD: "", peitoE: "", mangaD: "", mangaE: "", costas: "", interno: false }; }
function fichaVazia(tipo) {
  return {
    tipo, item: "", nomeComercial: "", clienteNome: "", clienteId: null, clienteGrupoId: null, qtde: "",
    negociacao: "",
    nomeArtigo: "", nomeArtigoForro: "",
    artigoDet: null, artigoForroDet: null, aviamentosDet: {},   // v404 — fornecedor, cor, código, largura (+ rendimento e ramada/tubular na malha)
    mpValor: "", forroValor: "", consumoForro: "",   // v208: consumo do forro (m/peça) — vazio = estimado pelo fator
    gola: "", punho: "", elastico: "", faixa: "", botaoQtd: "",
    faixaTipo: "", faixaCor: "", botaoTipo: "",
    forrada: false, materiasExtras: [],   // v411 — forro só com peça forrada; matérias-primas adicionais [{ nome, det, custo, modo: CONSUMO|RENDIMENTO, qtd }]   // v410 — tipo da faixa (R$/m), cor do tactel/gorgurão, tipo do botão
    faccao: "", faccaoInterna: false,   // processo interno: o valor volta para a operação
    corteTerc: false, acabTerc: false,   // v693 — corte e acabamento/expedição: internos por padrão (voltam para a operação)
    extrasAviamentos: [], extrasProducao: [],   // custos extras, já em R$ por peça: [{ desc, valor }]
    silk: personalizacaoVazia(), bordado: personalizacaoVazia(), sublimacao: personalizacaoVazia(),
    personalizacoes: [], arteTotal: "", faccaoTipo: "",   // v272
    freteVolume: "", embExt: "", embInt: "SIMPLES", formaEntrega: "",   // v450 — PROPRIA | TRANSPORTADORA | FRETEBRAS | RETIRADA
    opInvest: "NAO", opTitulo: "NAO", condPagamento: "ANTECIPADO TOTAL", pagamento: null,   // v686 — pagamento { entrada, parcelas } igual ao pedido; null = converte condPagamento
    leadTime: "", repassarTaxas: false, paramsAlterados: false,
    valorProposto: "", comissaoPct: "",   // v208: % de comissão do vendedor sobre o valor do pedido
    abRend: "", abCorte: "", abAcab: "",   // v512 — acessório malha/plano: rendimento ou consumo, corte e expedição/acabamento digitados
    custoRevenda: "", revendaFornecedor: "", revendaDescricao: "", revendaMarca: "",   // v512 — produto revenda: preço de custo por peça · v523 marca
  };
}

function Fpp({ user, master, abrirId, abrirVoltar, voltarRef, componentes = {} }) {
  // v701 — tornar a FPP um item padrão do cliente (abre o cadastro de item padrão já preenchido pela FPP)
  const [itemPadrao, setItemPadrao] = useState(null);   // { fppId } | { id }
  const tornarPadrao = async (fppId, numero) => {
    if (!fppId) return alerta("Salve a FPP antes de torná-la item padrão.");
    const l = await fetch(`/api/itens-padrao`, { cache: "no-store" }).then((r) => r.json()).catch(() => []);
    const ja = (Array.isArray(l) ? l : []).filter((i) => Number(i.fppId) === Number(fppId));
    if (ja.length) {
      // v1621 — botões com o que fazem (antes: Confirmar/Cancelar, e fechar no X criava outro item)
      const op = await escolherOpcao(`A FPP ${fmtFpp(numero)} já é item padrão: ${ja.map((i) => `${i.codigoPadrao ? i.codigoPadrao + " · " : ""}${i.nomeInterno}`).join(", ")}.`,
        [{ valor: "ABRIR", texto: "Abrir o item existente" }, { valor: "NOVO", texto: "Criar outro item padrão desta FPP" }]);
      if (!op) return;
      if (op === "ABRIR") return setItemPadrao({ id: ja[0].id });
    }
    setItemPadrao({ fppId });
  };
  const [params, setParams] = useState(null);       // banco de dados (padrão)
  const [tipo, setTipo] = useState("MALHA");        // derivado da peça escolhida
  const [f, setF] = useState(() => fichaVazia("MALHA"));
  const [over, setOver] = useState({});             // overrides só desta precificação {caminho: valor}
  const [modoOverride, setModoOverride] = useState(false);
  const [sugCons, setSugCons] = useState(false);   // v1615 — card de sugestão de consumo
  const [paramsLocaisOpen, setParamsLocaisOpen] = useState(false);
  const [aba, setAba] = useState(abrirId ? "ficha" : "salvas");   // v514 — Orçamentação abre nas FPPs salvas (negociações e guias); ficha | banco | salvas
  const [origem, setOrigem] = useState(null);       // v513 — de onde a ficha em edição foi aberta: { aba: "salvas" } | { externo: { v: "pedido", numero } }
  const voltarSalvas = useRef(null);                // v513 — Voltar dentro das salvas (negociação aberta → cards da guia)
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState("");
  const [editId, setEditId] = useState(null);
  const [editNum, setEditNum] = useState(null);
  const [clientes, setClientes] = useState([]);
  const [negs, setNegs] = useState([]);
  const carregarNegs = () => fetch("/api/fpp/negociacoes").then((r) => r.json()).then((d) => setNegs(Array.isArray(d) ? d : [])).catch(() => {});
  useEffect(() => { carregarNegs(); }, []);

  useEffect(() => { fetch("/api/fpp/params").then((r) => r.json()).then(setParams).catch(() => {}); }, []);
  useEffect(() => { fetch("/api/clientes").then((r) => r.json()).then((d) => setClientes(Array.isArray(d) ? d : [])).catch(() => {}); }, []);
  const [gruposCli, setGruposCli] = useState([]);   // v1052 — grupos de clientes no campo Cliente da FPP
  useEffect(() => { fetch("/api/clientes/grupos").then((r) => r.json()).then((d) => setGruposCli(Array.isArray(d) ? d : [])).catch(() => {}); }, []);
  // v1606 — juros do portal próprio de antecipação do cliente (ou do grupo dele / grupo escolhido): % a.m. ou null
  const portalCli = useMemo(() => {
    const ok = (v) => (v == null || !(Number(v) > 0) ? null : Number(v));
    if (f.clienteGrupoId) return ok(gruposCli.find((g) => g.id === f.clienteGrupoId)?.portalAntecipacaoTaxa);
    const c = f.clienteId ? clientes.find((x) => x.id === f.clienteId) : null;
    if (!c) return null;
    return ok(c.portalAntecipacaoTaxa) ?? ok(gruposCli.find((g) => g.id === c.grupoId)?.portalAntecipacaoTaxa);
  }, [f.clienteId, f.clienteGrupoId, clientes, gruposCli]);

  // lista única de peças (malha + plano) e o tipo de cada uma
  const pecasAll = useMemo(() => {
    if (!params) return [];
    return [
      ...PECAS_ESPECIAIS,   // v512 — acessório malha, acessório plano e produto revenda
      ...((params.MALHA?.PECA) || []).map((p) => ({ chave: p.chave, tipo: "MALHA" })),
      ...((params.PLANO?.PECA) || []).map((p) => ({ chave: p.chave, tipo: "PLANO" })),
    ].filter((p, i, l) => l.findIndex((x) => x.chave === p.chave) === i);
  }, [params]);
  const tipoDaPeca = (chave) => pecasAll.find((p) => p.chave === chave)?.tipo;

  // ao escolher/digitar a peça, o sistema define malha/plano sozinho
  function escolherPeca(chave) {
    const t = tipoDaPeca(chave);
    setF((s) => {
      const base = { ...s, item: chave };
      if (t && t !== tipo) { base.gola = ""; base.punho = ""; base.elastico = ""; base.faixa = ""; base.embExt = ""; }
      return base;
    });
    if (t) setTipo(t);
  }

  // helper: valor de um parâmetro considerando override desta ficha
  function pget(grupo, chave, campo = "valor") {
    if (!params) return 0;
    const t = params[tipo]?.[grupo] || params.COMUM?.[grupo] || [];
    // v512 — acessório/revenda: aviamento ou embalagem de qualquer tipo
    const row = t.find((x) => x.chave === chave) || [params.COMUM, params.MALHA, params.PLANO].map((g) => (g?.[grupo] || []).find((x) => x.chave === chave)).find(Boolean);
    if (!row) return 0;
    const path = `${grupo}:${chave}:${campo}`;
    if (over[path] != null && over[path] !== "") return num(over[path]);
    return campo === "valor" ? row.valor : (row.extra ? row.extra[campo] : 0);
  }
  function cget(chave) { // constante (tipo atual, senão COMUM)
    const path = `CONST:${chave}:valor`;
    if (over[path] != null && over[path] !== "") return num(over[path]);
    const row = (params?.[tipo]?.CONST || []).find((x) => x.chave === chave)
      || (params?.COMUM?.CONST || []).find((x) => x.chave === chave);
    return row ? row.valor : 0;
  }

  // v294 — costura: só tipos condizentes com a peça; com um único tipo possível, já escolhe
  const costuraOpcoes = useMemo(() => costuraDaPeca(f.item, params?.OPERACIONAL?.costura || []), [f.item, params]);
  useEffect(() => {
    if (!f.item || !costuraOpcoes.length) return;
    const atual = costuraOpcoes.find((c) => c.k === f.faccaoTipo);
    if (!atual && costuraOpcoes.length === 1) setF((s0) => ({ ...s0, faccaoTipo: costuraOpcoes[0].k, faccao: costuraOpcoes[0].semValor ? s0.faccao : String(costuraOpcoes[0].valor).replace(".", ",") }));
  }, [costuraOpcoes]);
  const golas = params?.MALHA?.GOLA || [];
  const punhos = params?.MALHA?.PUNHO || [];
  const elasticos = params?.PLANO?.ELASTICO || [];
  const aberta = ehPecaAberta(f.item), revenda = ehRevenda(f.item, tipo);   // v512
  const faixas = params?.[tipo]?.FAIXA || params?.COMUM?.FAIXA || [];
  const embExts = revenda ? [...new Map([...(params?.MALHA?.EMB_EXT || []), ...(params?.PLANO?.EMB_EXT || [])].map((g) => [g.chave, g])).values()] : (params?.[tipo]?.EMB_EXT || []);
  const embInts = params?.COMUM?.EMB_INT || [];
  const faixaTipos = params?.COMUM?.FAIXA_TIPO || [];   // v410
  const botaoTipos = params?.COMUM?.BOTAO || [];
  const getP = (g, k, c) => (g === "CONST" ? cget(k) : pget(g, k, c));

  // ---------------- CÁLCULO (fiel à planilha) ----------------
  const r = useMemo(() => {
    if (!params) return null;
    const isMalha = tipo === "MALHA";
    const qt = Math.max(1, num(f.qtde));
    // v512 — acessório: valores digitados na ficha; revenda: sem matéria-prima, aviamentos e produção
    // v922 — sublimação total na malha: o rendimento da peça sai do papel (m/peça) e do rendimento da malha (m/kg)
    const subT = isMalha && !revenda ? subTotalMalha(f) : null;
    const rendCons = revenda ? 0 : subT?.rendCons > 0 ? subT.rendCons : aberta ? num(f.abRend) : pget("PECA", f.item, "valor");           // rendimento(peças/kg) ou consumo(m/peça)
    const laser = corteLaserDe(f);   // v659
    const corte = revenda ? 0 : laser != null ? 0 : aberta ? num(f.abCorte) : pget("PECA", f.item, "corte");
    const prodPeca = revenda ? 0 : aberta ? num(f.abAcab) : isMalha ? pget("PECA", f.item, "exped") : pget("PECA", f.item, "acab");
    const volProp = (aberta || revenda ? 1 : pget("PECA", f.item, "volProp")) || 1;
    const reembolso = revenda ? 0 : cget("REEMBOLSO_CONSUMO");
    const linha = revenda ? 0 : cget("LINHA_CUSTO");

    // Matéria-prima (inclui o custo de linha fixo)
    let mp = 0;
    if (revenda) mp = 0;
    else if (isMalha) mp = (rendCons ? num(f.mpValor) / rendCons : 0) + reembolso;
    else mp = num(f.mpValor) * rendCons + reembolso;
    // Forro (plano)
    let forro = 0;
    const consumoForroEst = isMalha ? 0 : cget("FORRO_FATOR") * rendCons;
    const consumoForro = num(f.consumoForro) > 0 ? num(f.consumoForro) : consumoForroEst;   // v208: informado na ficha ou estimado
    if (!revenda && (!isMalha || aberta) && f.forrada) forro = num(f.forroValor) * consumoForro;   // v411 — só peça forrada
    const mpExtras = revenda ? 0 : custoMpExtras(f.materiasExtras);
    const custoRevenda = revenda ? num(f.custoRevenda) : 0;   // v512 — preço de custo do produto revendido
    const materiaPrima = mp + forro + mpExtras + linha;

    // Aviamentos (sem a linha, que já entrou na matéria-prima)
    // v410 — elástico e faixa por metro (consumo × R$/m); botão pelo tipo
    const elast = elasticoCalc(getP, f.elastico);
    // v839 — gola/punho em ribana: custo sai da malha da ficha (ribana = 140% do R$/kg da malha; gola 96 pç/kg, punho 125 pç/kg)
    const rib = ribanaCalc(f, isMalha, cget, over);
    const sobR = sobreposto(f, isMalha, cget, num(f.mpValor));   // v1125 · v1128
    const golaOv = over?.[`GOLA:${f.gola}:valor`] != null && over[`GOLA:${f.gola}:valor`] !== "";
    const golaV = rib.gola ? rib.gola.valor : sobR.golaBase && !golaOv ? sobR.golaBase.valor : pget("GOLA", f.gola);   // v1128 — própria malha: peças/m da malha
    const golaOuElast = aberta ? golaV + elast.valor : isMalha ? golaV : elast.valor;   // v512 — acessório: gola e elástico
    const punho = isMalha || aberta ? (rib.punho ? rib.punho.valor : golaPunhoInfo("PUNHO", f.punho).base === "NADA" ? 0 : pget("PUNHO", f.punho)) : 0;   // v1128 — bainha: sem custo
    const fx = faixaCalc(getP, f.faixa, f.faixaTipo);
    const faixa = fx.valor;
    const botaoUn = botaoUnit(getP, f.botaoTipo);
    const botao = botaoUn * num(f.botaoQtd);
    const extrasAv = somaAvExtras(f.extrasAviamentos);   // v411
    const sobV = isMalha ? sobR.total : 0;   // v1125 — gola/punho sobrepostos
    const aviamentos = revenda ? 0 : golaOuElast + punho + faixa + botao + extrasAv + sobV;

    // Produção
    const extrasProd = somaExtras(f.extrasProducao);
    const producao = revenda ? 0 : corte + prodPeca + num(f.faccao) + extrasProd;

    // Personalização (arte rateada ÷ qtde + posições por peça)
    const perTec = (p) => (num(p.arte) / qt) + POS.reduce((s, [k]) => s + num(p[k]), 0);
    const pn = persPorTecnica(f, params, false);
    // v294 — arte/tela (silk) e programa (bordado) por aplicação: valor total do pedido, sempre terceirizado, rateado ÷ qtde
    const artesApl = (Array.isArray(f.personalizacoes) ? f.personalizacoes : []).reduce((s0, a) => s0 + num(a.arte), 0);
    const personalizacao = perTec(f.silk) + perTec(f.bordado) + perTec(f.sublimacao) + pn.silk + pn.bordado + pn.sublimacao + (num(f.arteTotal) + artesApl) / qt;

    // Logística
    const pcsPorVolume = pget("EMB_EXT", f.embExt, "und") * volProp || 1;
    const logistica = cget("LOGISTICA_BASE") + (num(f.freteVolume) / pcsPorVolume);

    // Embalagem
    const valEmb = pget("EMB_EXT", f.embExt, "valor");
    const undEmb = pget("EMB_EXT", f.embExt, "und") || 1;
    const fita = pget("EMB_EXT", f.embExt, "fita");
    const embExt = (valEmb / (undEmb * volProp)) + fita;
    const embInt = pget("EMB_INT", f.embInt);
    const embalagem = embExt + embInt;

    const custoProducao = custoRevenda + materiaPrima + aviamentos + producao + personalizacao + logistica + embalagem;

    // o que VOLTA para a operação (por peça)
    const volta = calcVolta(params, tipo, f, over);

    // Financeiro
    const vp = num(f.valorProposto);
    const imposto = cget("IMPOSTO");
    const leadTime = num(f.leadTime);
    // v686 — operações só pelo período em que o recurso fica em uso, conforme o prazo de pagamento (entrada + parcelas):
    //   Investimento: sobre o custo, por parcela = lead time + prazo da parcela (a entrada não usa recurso; parcela da emissão do pedido = só o prazo).
    //     Com op. título ligada, o prazo da parcela já é coberto pelo título → o investimento fica só no lead time.
    //   Título (banco ou factoring): sobre o valor, só nas parcelas com prazo, pelo prazo + 2 dias úteis de compensação.
    const pag = pagamentoFpp(f);
    const fr = fracoesPag(pag, vp * Math.max(1, num(f.qtde)));
    const tit = modoTitulo(f.opTitulo);
    // v1606 — cliente/grupo com portal próprio de antecipação: a taxa do portal vale no lugar de banco/factoring
    const titPortal = tit === "NAO" ? null : portalCli;
    const taxaTit = tit === "NAO" ? 0 : titPortal != null ? titPortal / 100 : (cget(tit === "FACTORING" ? "OP_TITULO_FACTORING_TAXA" : "OP_TITULO_BANCO_TAXA") || cget("OP_TITULO_TAXA"));
    let diasInv = 0, kTit = 0;   // diasInv = Σ fração × dias de uso; kTit = Σ fração × taxa × prazo/30
    for (const p of fr.parcelas) {
      const prazo = prazoParcela(p);
      const titulo = tit !== "NAO" && prazo > 0;
      if (titulo) kTit += p.frac * taxaTit * (prazo / 30);
      diasInv += p.frac * (p.base === "EMISSAO" ? (titulo ? 0 : prazo) : leadTime + (titulo ? 0 : prazo));
    }
    const opInv = f.opInvest === "SIM" ? cget("OP_INVEST_TAXA") * (diasInv / 30) * custoProducao : 0;
    const opTit = vp * kTit;
    const opFin = opInv + opTit;
    const comissaoPct = num(f.comissaoPct) / 100;   // v208: comissão do vendedor (% do valor do pedido)
    const comissao = vp * comissaoPct;
    const custoFinal = custoProducao + opFin + imposto * vp + comissao;
    const roic = custoFinal ? (vp - custoFinal) / custoFinal : 0;
    const margem = vp ? (vp - custoFinal) / vp : 0;
    const totalItem = vp * num(f.qtde);
    // v294 — sugestão do valor proposto (20% de margem). Sem repassar: a empresa absorve título, investimento e comissão.
    //   Repassando: o preço cobre essas taxas e a margem de 20% fica preservada.
    // v1145 — op. título ligada: a sugestão já cobre o custo do título (a margem fica em 20% depois dele), repassando ou não
    const denBase = 1 - imposto - kTit - MARGEM_SUGERIDA;
    const denRep = 1 - imposto - comissaoPct - kTit - MARGEM_SUGERIDA;
    const sugestaoBase = denBase > 0 ? custoProducao / denBase : null;
    const sugestaoRepasse = denRep > 0 ? (custoProducao + opInv) / denRep : null;
    const sugestao = f.repassarTaxas ? sugestaoRepasse : sugestaoBase;
    // v915 — breakeven: preço em que o lucro é zero (cobre custo de produção, investimento, imposto, comissão e título)
    const denBe = 1 - imposto - comissaoPct - kTit;
    const breakeven = denBe > 0 ? (custoProducao + opInv) / denBe : null;

    return { subT, breakeven, rib, mpBase: revenda ? 0 : isMalha ? (rendCons ? num(f.mpValor) / rendCons : 0) : num(f.mpValor) * rendCons, revenda, aberta, custoRevenda, mpExtras, elast, fx, botaoUn, rendCons, sugestao, sugestaoBase, sugestaoRepasse, consumoForro, consumoForroEst, comissao, comissaoPct, comissaoTotal: comissao * num(f.qtde), mp, forro, linha, materiaPrima, aviamentos, producao, personalizacao, logistica, embalagem, custoProducao, opFin, opInv, opTit, taxaTit, titPortal, diasInv, pagFr: fr, custoFinal, roic, margem, totalItem, volta, acabRotulo: isMalha ? "Expedição" : "Acabamento" };
  }, [params, tipo, f, over, aberta, revenda, portalCli]);

  function montarBody(fx) {
    const f0 = fx || f;
    // v968 — o nome comercial termina sempre com a cor da matéria-prima principal
    const corMp = ehRevenda(f0.item, tipo) ? f0.revendaCor : f0.artigoDet?.cor;   // v982 — revenda: cor do produto
    // v1605 — o nome comercial não leva mais a cor (tira a que já estiver no fim); só as FPPs de um grupo de cores (variar cores) mantêm a cor, para se diferenciarem
    const nc = f0.grupoCores && corMp ? comCor(f0.nomeComercial || f0.item, null, corMp)
      : semCor(f0.nomeComercial, corMp, f0.artigoDet?.cor, f0.revendaCor);
    return {
      tipo, item: f0.item, nomeComercial: nc, clienteId: f0.clienteId, clienteNome: f0.clienteNome, clienteGrupoId: f0.clienteGrupoId || null, qtde: num(f0.qtde),
      negociacao: f0.negociacao || null,
      condicaoPagamento: textoPagFpp(pagamentoFpp(f0), num(f0.valorProposto) * Math.max(1, num(f0.qtde))), leadTime: num(f0.leadTime),
      entradas: { ...f0, nomeComercial: nc, paramsAlterados: !!(modoOverride || Object.keys(over).length) }, overrides: Object.keys(over).length ? over : null,
      resultados: r,
      custoProducao: r?.custoProducao, custoFinal: r?.custoFinal, valorProposto: num(f.valorProposto),
      margem: r?.margem, totalItem: r?.totalItem,
      criadoPorId: user?.id, criadoPorNome: `${user?.nome || ""} ${user?.sobrenome || ""}`.trim(),
    };
  }
  async function salvar() {
    if (!f.item) return setMsg("Selecione o ITEM.");
    // v845 — artigo digitado sem escolher do estoque nem marcar "Artigo novo"
    const pend = [[f.nomeArtigo, f.artigoDet], [f.nomeArtigoForro, f.artigoForroDet], ...(Array.isArray(f.materiasExtras) ? f.materiasExtras : []).map((x) => [x?.nome, x?.det])].filter(([n, d]) => d?.pendente && String(n || "").trim());
    // v847 — condição de pagamento tem de fechar 100% do valor
    const frP = fracoesPag(pagamentoFpp(f), num(f.valorProposto) * Math.max(1, num(f.qtde)));
    if (!frP.ok) return setMsg(`A condição de pagamento soma ${(Math.round(frP.soma * 1000) / 10).toString().replace(".", ",")}% do valor. Ajuste a entrada e as parcelas até fechar 100% para salvar a FPP.`);
    if (pend.length) return setMsg(`Escolha do estoque ou marque como "Artigo novo": ${pend.map(([n]) => n).join(", ")}.`);
    // v1143 — artigo novo precisa de nome, fornecedor (da lista) e cor, para entrar no estoque no padrão do catálogo
    const novosInc = [[f.nomeArtigo, f.artigoDet], [f.nomeArtigoForro, f.artigoForroDet], ...(Array.isArray(f.materiasExtras) ? f.materiasExtras : []).map((x) => [x?.nome, x?.det])]
      .filter(([n, d]) => d?.novo && !d?.artigoId && String(n || "").trim() && (!d.fornecedorId || !String(d.cor || "").trim()));
    if (novosInc.length) return setMsg(`Artigo novo sem fornecedor ou cor (preencha no +): ${novosInc.map(([n]) => n).join(", ")}.`);
    // v1124 — #108: todo aviamento comprado precisa da cor (é com ela que vai para o levantamento/compras)
    const semCor = avSemCor(f);
    if (semCor.length) return setMsg(`Informe a cor no + de: ${semCor.join(", ")}. Aviamento sem cor não gera a compra certa.`);
    // v922 — sublimação total: papel (m/peça) e rendimento da malha (m/kg) são obrigatórios (deles sai o consumo de malha)
    const st = tipo === "MALHA" ? subTotalMalha(f) : null;
    if (st?.falta === "PAPEL") return setMsg("Sublimação total: informe o papel (peças por metro) na aplicação.");
    if (st?.falta === "RENDIMENTO") return setMsg("Sublimação total: preencha o rendimento da malha (m/kg) no + do artigo principal — é dele que sai o consumo de malha pelo papel.");
    setSalvando(true); setMsg("");
    // v968 — variar cores: a FPP desta tela é a principal (preta); cada outra cor vira uma FPP do mesmo grupo
    const revV = ehRevenda(f.item, tipo) ? (Array.isArray(f.revendaCoresVariar) ? f.revendaCoresVariar : []) : [];   // v982
    const vc = revV.length ? revV.map((c) => ({ cor: c, revenda: true })) : Array.isArray(f.artigoDet?.variarCores) ? f.artigoDet.variarCores : [];
    const grupo = vc.length ? (f.grupoCores || `G${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`) : f.grupoCores;
    const fPrin = !vc.length ? f : revV.length ? { ...f, grupoCores: grupo, corPrincipal: true, revendaCoresVariar: [] }
      : { ...f, grupoCores: grupo, corPrincipal: true, artigoDet: (() => { const d = { ...f.artigoDet }; delete d.variarCores; return d; })() };
    const body = montarBody(fPrin);
    const url = editId ? `/api/fpp/${editId}` : "/api/fpp";
    const res = await fetch(url, { method: editId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const salvo = await res.json().catch(() => ({}));
    let criadas = [];
    if (res.ok && vc.length) {
      for (const x of vc) {
        const fx = x.revenda   // v982 — revenda: só troca a cor
          ? { ...fPrin, corPrincipal: false, revendaCor: x.cor, nomeComercial: comCor(body.nomeComercial, fPrin.revendaCor, x.cor) }
          : { ...fPrin, corPrincipal: false, artigoDet: { ...x.det },   // mesmo custo e cálculo da principal
            nomeComercial: comCor(body.nomeComercial, fPrin.artigoDet?.cor, x.det?.cor || x.cor) };   // v979 — troca a cor da principal (PRETO) pela desta variação
        const bx = montarBody(fx); delete bx.copiarEstampasDe;
        const rx = await fetch("/api/fpp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bx) });
        const sx = await rx.json().catch(() => ({}));
        if (rx.ok && sx.numero) criadas.push(fmtFpp(sx.numero));
      }
      setF((o) => ({ ...fPrin, nomeComercial: body.nomeComercial }));
    } else if (res.ok && body.nomeComercial !== f.nomeComercial) setF((o) => ({ ...o, nomeComercial: body.nomeComercial }));
    setSalvando(false);
    if (res.ok) carregarNegs();
    if (res.ok && !editId && salvo.id) { setEditId(salvo.id); setEditNum(salvo.numero); }   // salvar de novo atualiza esta, não cria outra
    const extra = criadas.length ? ` · ${criadas.length} FPP(s) das outras cores criadas (${criadas.join(", ")})` : vc.length ? " · atenção: as FPPs das outras cores não foram criadas" : "";
    setMsg(res.ok ? (editId ? `FPP ${fmtFpp(salvo.numero || editNum)} atualizada ✓` : `FPP ${fmtFpp(salvo.numero)} salva ✓`) + extra : "Erro ao salvar.");
  }

  function carregarFicha(fpp, deOnde) {
    if (deOnde !== undefined) setOrigem(deOnde);   // v513
    if (fpp?.id) ssGravar("ce_fpp_ultima", fpp.id);
    const e = fpp.entradas || {};
    setF({ ...fichaVazia(fpp.tipo || "MALHA"), ...e, forrada: e.forrada ?? !!(e.nomeArtigoForro || num(e.forroValor) || num(e.consumoForro)), clienteNome: fpp.clienteNome ?? e.clienteNome, clienteId: fpp.clienteId ?? e.clienteId, clienteGrupoId: fpp.clienteGrupoId ?? null,
      negociacao: fpp.negociacao ?? e.negociacao ?? e.pregao ?? "" });
    setTipo(fpp.tipo || tipoDaPeca(e.item || fpp.item) || "MALHA");
    setOver(fpp.overrides || {});
    setModoOverride(!!(e.paramsAlterados || (fpp.overrides && Object.keys(fpp.overrides).length)));   // v294
    setEditId(fpp.id); setEditNum(fpp.numero);
    setAba("ficha");
    setMsg(`Editando a FPP ${fmtFpp(fpp.numero)} ✓`);
  }
  // v420 — aberta a partir da Gestão da produção: carrega a FPP para edição
  useEffect(() => { if (abrirId) fetch(`/api/fpp/${abrirId}`).then((r) => r.json()).then((x) => { if (x && x.id) carregarFicha(x, abrirVoltar ? { externo: abrirVoltar } : null); }).catch(() => {}); }, [abrirId]);
  // clona o que está na tela (inclusive alterações ainda não salvas) e passa a editar a cópia
  async function clonarAtual() {
    if (!f.item) return setMsg("Selecione o ITEM.");
    setSalvando(true); setMsg("");
    try {
      const nova = await clonarFpp(montarBody(), user, editId);
      // v978 — a cópia não herda o grupo de cores da original (antes, ao salvar a cópia ela entrava no grupo como principal e a original sumia da lista)
      setF((s) => { const n = { ...s, nomeComercial: nova.nomeComercial }; delete n.grupoCores; delete n.corPrincipal; n.revendaCoresVariar = []; if (n.artigoDet?.variarCores) { n.artigoDet = { ...n.artigoDet }; delete n.artigoDet.variarCores; } return n; });
      setEditId(nova.id); setEditNum(nova.numero);
      setMsg(`Cópia criada: FPP ${fmtFpp(nova.numero)} ✓ — você está editando a cópia.`);
      carregarNegs();
    } catch (e) { setMsg(e.message); alerta(`Não foi possível clonar: ${e.message}`); }
    setSalvando(false);
  }
  async function clonarSalva(fpp) {
    try { const nova = await clonarFpp(fpp, user); carregarFicha(nova, { aba: "salvas" }); carregarNegs(); setMsg(`Cópia criada: FPP ${fmtFpp(nova.numero)} ✓ — você está editando a cópia.`); }
    catch (e) { alerta(`Não foi possível clonar: ${e.message}`); }
  }
  function novaFicha() { setF(fichaVazia(tipo)); setOver({}); setModoOverride(false); setEditId(null); setEditNum(null); setMsg(""); }
  function criarFpp() { novaFicha(); setOrigem({ aba: "salvas" }); setAba("ficha"); }   // v514

  // v513 — Voltar: ficha aberta de algum lugar → volta para lá; dentro de uma negociação/cliente/peça → volta aos cards
  if (voltarRef) voltarRef.current = () => {
    if (aba === "ficha" && origem?.externo) { window.dispatchEvent(new CustomEvent("ce:ir", { detail: origem.externo })); return true; }
    if (aba === "ficha" && origem?.aba) { setAba(origem.aba); setOrigem(null); return true; }
    if (aba === "salvas" && voltarSalvas.current?.()) return true;
    if (aba === "ficha" || aba === "banco") { setAba("salvas"); return true; }   // v514 — ficha nova / banco → FPPs salvas
    return false;
  };

  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const setP = (tec, k, v) => setF((s) => ({ ...s, [tec]: { ...s[tec], [k]: v } }));
  const setAvDet = (k, d) => setF((s) => ({ ...s, aviamentosDet: { ...(s.aviamentosDet || {}), [k]: d } }));   // v405

  if (!params) return <div className="text-sm" style={{ color: C.sub }}>Carregando parâmetros…</div>;

  return (
    <div className="fpp-maiusc">
      {/* v974 — maiúscula ocupa mais: tabela e campos 1 ponto menores · v973 — tudo da FPP em maiúsculas: campos, listas, cards, modais (placeholders seguem normais) */}
      <style>{`.fpp-maiusc, .fpp-maiusc input:not([type=number]):not([type=date]):not([type=email]):not([type=password]), .fpp-maiusc textarea, .fpp-maiusc select, .fpp-maiusc option, .fpp-maiusc button{text-transform:uppercase}
        .fpp-maiusc input::placeholder, .fpp-maiusc textarea::placeholder{text-transform:none}
        .fpp-maiusc td{font-size:.9em}
        .fpp-maiusc input:not([type=number]):not([type=date]):not([type=checkbox]):not([type=radio]), .fpp-maiusc textarea, .fpp-maiusc select{font-size:13px}
        .fpp-barra{display:none}
        @media (max-width:767px){
          .fpp-maiusc .fpp-g1{grid-template-columns:minmax(0,1fr)!important}
          .fpp-maiusc .fpp-g2{grid-template-columns:repeat(2,minmax(0,1fr))!important;column-gap:10px!important;row-gap:10px!important}
          .fpp-maiusc .fpp-f1>:first-child{grid-column:1/-1}
          .fpp-maiusc .fpp-id>:nth-child(2),.fpp-maiusc .fpp-id>:nth-child(3){grid-column:1/-1}
          .fpp-maiusc .fpp-fin1>:nth-child(2){grid-column:1/-1;order:3}
          .fpp-maiusc .fpp-cab{display:none!important}
          .fpp-maiusc .fpp-exc{grid-template-columns:minmax(0,1fr) 92px auto auto!important}
          .fpp-maiusc .fpp-pag>div:empty{display:none}
          .fpp-maiusc .fpp-pag>:first-child{padding-top:0}
          .fpp-maiusc .fpp-g2.px-4{padding:10px!important}
          .fpp-maiusc .fpp-res{position:static!important;max-height:none!important;overflow:visible!important}
          .fpp-maiusc .rounded-xl.p-4{padding:12px}
          .fpp-maiusc .av-row{padding:10px!important;gap:12px!important}
          .fpp-maiusc .av-row>div{flex-basis:100%!important}
          .fpp-maiusc .fpp-ficha{padding-bottom:76px}
          .fpp-maiusc .w-72{max-width:calc(100vw - 32px)}
          .fpp-barra{display:flex}
        }`}</style>
      {/* topo: abas ficha/banco (o tipo é definido pela peça) */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex gap-1 flex-1" style={{ borderBottom: `1px solid ${C.line}` }}>
          {[["salvas", "Negociações e FPPs", Layers], ...(aba === "ficha" ? [["ficha", editId ? `FPP ${fmtFpp(editNum)}` : "Nova FPP", Calculator]] : []), ["banco", "Banco de dados", Database]].map(([k, t, Ico]) => (
            <button key={k} onClick={() => setAba(k)} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium"
              style={{ color: aba === k ? C.accent : C.sub, borderBottom: aba === k ? `2px solid ${C.accent}` : "2px solid transparent", marginBottom: -1 }}>
              <Ico size={15} /> {t}
            </button>
          ))}
        </div>
        {aba !== "ficha" && (
          <button onClick={criarFpp} className="ce-bt ce-bt-p flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>
            <Plus size={15} /> Criar FPP
          </button>
        )}
        {aba === "ficha" && f.item && tipoDaPeca(f.item) && (
          <div className="flex items-center gap-2">
            {editId && <span className="text-xs px-2 py-1 rounded-full font-semibold" style={{ background: C.yellowSoft, color: C.yellow, border: `1px solid ${C.yellow}55` }}>Editando FPP {fmtFpp(editNum)}</span>}
            {editId && <button onClick={novaFicha} className="text-xs px-2 py-1 rounded-md" style={{ background: C.panel, color: C.sub, border: `1px solid ${C.line}` }}>Nova ficha</button>}
            <span className="text-xs px-2.5 py-1 rounded-full font-medium" style={{ background: C.accentSoft, color: C.accent, border: `1px solid ${C.accent}` }}>
              {revenda ? "Revenda · preço de custo" : aberta ? (tipo === "MALHA" ? "Acessório malha · campos livres" : "Acessório plano · campos livres") : tipo === "MALHA" ? "Malha · peças/kg" : "Plano · metros/peça"}
            </span>
          </div>
        )}
      </div>

      {aba === "banco" && <BancoParams params={params} master={master} user={user} onReload={() => fetch("/api/fpp/params").then((x) => x.json()).then(setParams)} />}

      {aba === "salvas" && <FichasSalvas master={master} onEditar={(x) => carregarFicha(x, { aba: "salvas" })} onClonar={clonarSalva} voltarRef={voltarSalvas} onItemPadrao={(x) => tornarPadrao(x.id, x.numero)} />}
      {itemPadrao && <ItemPadraoModal id={itemPadrao.id || null} fppInicialId={itemPadrao.fppId || null} user={user} componentes={componentes}
        onClose={() => setItemPadrao(null)} onSaved={() => { setItemPadrao(null); alerta("Item padrão salvo. Ele já aparece no lançamento do pedido para o cliente (e no portal, se o cliente tiver)."); }} />}

      {/* v1130 — celular: barra fixa no rodapé com a margem, o total e o salvar (os resultados ficam no fim da ficha) */}
      {aba === "ficha" && <BarraFppCel r={r} f={f} salvar={salvar} salvando={salvando} editId={editId} />}
      {aba === "ficha" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 fpp-ficha">
          {/* coluna de entradas */}
          <div className="lg:col-span-2 space-y-4">
            <Card title="Identificação">
              {/* v690 — linha 1: item · nome comercial · cliente · qtde; linha 2: negociação + alterar parâmetros */}
              <div className="grid gap-3 items-end fpp-g2 fpp-f1 fpp-id" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.2fr) minmax(0,1.2fr) 90px" }}>
                <Combo label="Item (peça)" value={f.item} options={pecasAll.map((p) => p.chave)}
                  onChange={escolherPeca} onPick={escolherPeca} placeholder="Digite a peça…" />
                <Inp label="Nome comercial do item" value={f.nomeComercial} onChange={(v) => set("nomeComercial", v)} text full />
                <ClienteCombo clientes={clientes} grupos={gruposCli} value={f.clienteNome} grupoSel={!!f.clienteGrupoId}
                  onType={(v) => setF((s) => ({ ...s, clienteNome: v, clienteId: null, clienteGrupoId: null }))}
                  onPick={(c) => setF((s) => ({ ...s, clienteNome: c.razaoSocial || c.nomeFantasia || "", clienteId: c.id, clienteGrupoId: null }))}
                  onPickGrupo={(g) => setF((s) => ({ ...s, clienteNome: g.nome, clienteId: null, clienteGrupoId: g.id }))}
                  onCreated={(c) => { setClientes((l) => [c, ...l]); setF((s) => ({ ...s, clienteNome: c.razaoSocial, clienteId: c.id, clienteGrupoId: null })); }} />
                <Inp full label="Qtde" value={f.qtde} onChange={(v) => set("qtde", v)} />
              </div>
              <div className="grid gap-3 items-end mt-3 fpp-g1" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,2.4fr)" }}>
                <Combo label="Negociação" value={f.negociacao} options={negs} livre
                  onChange={(v) => set("negociacao", String(v || "").toUpperCase())} onPick={(v) => set("negociacao", String(v || "").toUpperCase())}
                  placeholder="Escolha ou digite uma nova…" />
                {/* v294 — "alterar parâmetros" na altura do campo de negociação; a ficha fica marcada com ! na lista */}
                <div className="flex items-center gap-2 flex-wrap" style={{ minHeight: 34 }}>
                  <Toggle on={modoOverride} onChange={(v) => { setModoOverride(v); if (!v) { setOver({}); setParamsLocaisOpen(false); } }} />
                  <span className="text-xs font-semibold" style={{ color: modoOverride ? C.accent : C.sub }}>Alterar parâmetros</span>
                  {modoOverride && <span title="Ficha com parâmetros alterados" className="inline-flex items-center justify-center rounded-full text-[11px] font-bold" style={{ width: 18, height: 18, background: C.red, color: "#fff" }}>!</span>}
                  {modoOverride && (
                    <button onClick={() => setParamsLocaisOpen(true)} className="ce-bt ml-1 flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold"
                      style={{ background: C.accentSoft, color: C.accent, border: `1px solid ${C.accent}` }}>
                      <SlidersHorizontal size={13} /> Ajustar todos os parâmetros
                      {Object.keys(over).length > 0 && <span className="ml-1 px-1.5 rounded-full" style={{ background: C.accent, color: "#fff" }}>{Object.keys(over).length}</span>}
                    </button>
                  )}
                </div>
              </div>
            </Card>

            {/* v665 — anexos da FPP */}
            <AnexosFpp fppId={editId} user={user} />

            {revenda && (
              <Card title="Produto revenda">
                {/* v512 — revenda: só o preço de custo do produto pronto; o resto (personalização, lead time, logística, financeiro) segue igual */}
                <div className="grid gap-3 items-start fpp-g2 fpp-f1" style={{ gridTemplateColumns: "minmax(0,1.4fr) minmax(0,0.8fr) minmax(0,1fr) 160px" }}>
                  <Inp full text label="Descrição do produto" value={f.revendaDescricao} onChange={(v) => set("revendaDescricao", v.toUpperCase())} placeholder="ex.: BONÉ TRUCKER, GARRAFA TÉRMICA…" />
                  <Inp full text label="Marca" value={f.revendaMarca || ""} onChange={(v) => set("revendaMarca", v.toUpperCase())} />
                  <Inp full text label="Fornecedor" value={f.revendaFornecedor} onChange={(v) => set("revendaFornecedor", v.toUpperCase())} />
                  <Inp full label="Preço de custo (R$/peça)" value={f.custoRevenda} onChange={(v) => set("custoRevenda", v)} destaque />
                </div>
                {/* v982 — revenda: cor do produto + variar cores (uma FPP por cor, agrupadas na lista como as de malha) */}
                <CoresRevenda cor={f.revendaCor || ""} variar={Array.isArray(f.revendaCoresVariar) ? f.revendaCoresVariar : []}
                  onCor={(v) => set("revendaCor", v)} onVariar={(l) => set("revendaCoresVariar", l)} />
                <div className="text-[11px] mt-2" style={{ color: C.sub }}>Sem matéria-prima, aviamentos e produção: o custo do produto entra direto no custo da peça. Nas compras, a demanda é o próprio produto (1 por peça) a este preço de custo.</div>
              </Card>
            )}

            {!revenda && <Card title="Matéria-prima">
              {/* v411 — linhas na mesma grade: artigo · custo · consumo/rendimento · (forrada) */}
              <div className="space-y-3">
                <div className="grid gap-3 items-start fpp-g2 fpp-f1" style={{ gridTemplateColumns: mpGrid(tipo === "PLANO" || aberta) }}>
                  <ArtigoNomeDet label={tipo === "MALHA" ? "Artigo (malha)" : "Artigo (tecido externo)"} nome={f.nomeArtigo} det={f.artigoDet} categoria={tipo === "MALHA" ? "MALHA" : "TECIDO"}
                    onNome={(v) => set("nomeArtigo", v.toUpperCase())} onDet={(d) => setF((o) => ({ ...o, artigoDet: d, nomeComercial: semCor(o.nomeComercial, o.artigoDet?.cor, d?.cor) }))} podeVariar
                    onPick={({ nome, det, custo }) => setF((o) => ({ ...o, nomeArtigo: String(nome || "").toUpperCase(), artigoDet: det, nomeComercial: semCor(o.nomeComercial, o.artigoDet?.cor, det?.cor), ...(custo != null ? { mpValor: custo } : {}) }))} />
                  <Inp full label={tipo === "MALHA" ? "Custo (R$/kg)" : "Custo (R$/m)"} value={f.mpValor} onChange={(v) => set("mpValor", v)} />
                  {r?.subT?.rendCons > 0   // v987 — sublimação total: o papel (m/peça) é o consumo de malha → rendimento pç/kg calculado
                    ? <div><div className="text-xs mb-1 whitespace-nowrap overflow-hidden text-ellipsis" style={{ color: C.sub }} title="Sublimação total: rendimento da malha (m/kg) ÷ papel (m/peça)">Rendimento (pç/kg) · sublimação</div>
                        <div className="px-2 py-1.5 rounded text-sm font-semibold" style={{ background: C.accentSoft, color: C.accent, border: `1px solid ${C.line}` }} title={`${String(r.subT.rendM).replace(".", ",")} m/kg ÷ ${String(r.subT.papel).replace(".", ",")} m/peça`}>
                          {r.subT.rendCons.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}</div></div>
                    : aberta
                    ? <Inp full label={tipo === "MALHA" ? "Rendimento (pç/kg)" : "Consumo (m/peça)"} value={f.abRend} onChange={(v) => set("abRend", v)} />
                    : <Ref full label={tipo === "MALHA" ? "Rendimento (pç/kg)" : "Consumo (m/peça)"} grupo="PECA" chave={f.item} campo="valor" pget={pget} over={over} setOver={setOver} modo={modoOverride}
                        acao={<button type="button" onClick={() => setSugCons(true)} title="Sugerir consumo pelo banco de modelagens do PCP" className="ce-bt shrink-0 flex items-center justify-center rounded"
                          style={{ width: 30, height: 32, border: `1px solid ${C.accent}`, color: C.accent, background: C.accentSoft }}><Search size={14} /></button>} />}
                  {sugCons && <SugestaoConsumo item={f.item} tipo={tipo} det={f.artigoDet || {}} onFechar={(v) => { const k = `PECA:${f.item}:valor`; setOver((s) => ({ ...s, [k]: v != null ? String(v).replace(".", ",") : "" })); setSugCons(false); }} onSair={() => setSugCons(false)} />}
                  {(tipo === "PLANO" || aberta) && (
                    <div>
                      <div className="text-xs mb-1" style={{ color: C.sub }}>Peça forrada</div>
                      <div className="flex items-center" style={{ minHeight: 34 }}><Toggle on={!!f.forrada} onChange={(v) => set("forrada", v)} /></div>
                    </div>
                  )}
                  <CustoPeca valor={r?.mpBase} />
                </div>
                {/* v1354 — consumo real do banco do PCP (escolhido no levantamento de compras): crítica nesta FPP e sugestão em FPP nova */}
                {!revenda && !aberta && <ConsumoPcpAviso fppId={editId} clienteId={f.clienteId} item={f.item} artigo={f.nomeArtigo} artigoForro={f.nomeArtigoForro} tipo={tipo} user={user}
                  rendAtual={r?.rendCons} forroAtual={r?.consumoForro || 0}
                  onUsar={(papel, v) => { if (papel === "FORRO") return set("consumoForro", String(v).replace(".", ",")); setModoOverride(true); setOver((o) => ({ ...o, [`PECA:${f.item}:valor`]: String(v) })); }} />}
                {(tipo === "PLANO" || aberta) && f.forrada && (
                  <div className="grid gap-3 items-start fpp-g2 fpp-f1" style={{ gridTemplateColumns: mpGrid(true) }}>
                    <ArtigoNomeDet label="Artigo (forro)" nome={f.nomeArtigoForro} det={f.artigoForroDet} categoria="TECIDO"
                      onNome={(v) => set("nomeArtigoForro", v.toUpperCase())} onDet={(d) => set("artigoForroDet", d)}
                      onPick={({ nome, det, custo }) => setF((o) => ({ ...o, nomeArtigoForro: String(nome || "").toUpperCase(), artigoForroDet: det, ...(custo != null ? { forroValor: custo } : {}) }))} />
                    <Inp full label="Custo do forro (R$/m)" value={f.forroValor} onChange={(v) => set("forroValor", v)} />
                    <Inp full label="Consumo (m/peça)" value={f.consumoForro} onChange={(v) => set("consumoForro", v)}
                      placeholder={r && r.consumoForroEst ? `estimado ${(r.consumoForroEst || 0).toFixed(2).replace(".", ",")}` : ""} />
                    <div />
                    <CustoPeca valor={r ? num(f.forroValor) * (r.consumoForro || 0) : 0} />
                  </div>
                )}
                <MpExtras lista={f.materiasExtras} onChange={(l) => set("materiasExtras", l)} cols={tipo === "PLANO" || aberta} />
              </div>
            </Card>}

            {!revenda && <Card title="Aviamentos">
              {/* v687 — mesma linha da personalização: bloco cinza, rótulos 11px na mesma altura, controles com 34px */}
              <style>{`.av-row .text-xs.mb-1{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.av-row input,.av-row select{height:34px}.av-row .self-stretch{align-self:flex-end;height:34px}`}</style>
              <div className="av-row flex flex-wrap gap-4 items-start px-4 py-3 rounded-lg mb-2" style={{ background: C.panel2 }}>
                {(tipo === "MALHA" || aberta) && (
                  <>
                    <div style={{ flex: "1 1 160px", minWidth: 0 }}><AvComDet valor={f.gola} det={f.aviamentosDet?.GOLA} onDet={(d) => setAvDet("GOLA", d)}><Combo label="Gola" value={f.gola} onChange={(v) => setF((s) => ({ ...s, gola: v, golaSob: false }))} options={tipo === "MALHA" ? opcoesGolaPunho("GOLA", golas.map((g) => g.chave), podeGolaSob(f.item)) : golas.map((g) => g.chave)} placeholder="Digite…" /></AvComDet>{r?.rib?.gola && <RibanaHint x={r.rib.gola} />}{tipo === "MALHA" && temCorAv(f.gola) && <CorRibana rotulo="Cor da gola" artigoDet={f.artigoDet} det={f.aviamentosDet?.GOLA} onDet={(d) => setAvDet("GOLA", d)} />}{tipo === "MALHA" && <GolaPunhoDet grupo="GOLA" f={f} set={set} setAvDet={setAvDet} sob={sobreposto(f, true, cget, num(f.mpValor))} />}</div>
                    <div style={{ flex: "1 1 160px", minWidth: 0 }}><AvComDet valor={f.punho} det={f.aviamentosDet?.PUNHO} onDet={(d) => setAvDet("PUNHO", d)}><Combo label="Punho" value={f.punho} onChange={(v) => setF((s) => ({ ...s, punho: v, punhoSob: false }))} options={tipo === "MALHA" ? opcoesGolaPunho("PUNHO", punhos.map((g) => g.chave), podePunhoSob(f.item)) : punhos.map((g) => g.chave)} placeholder="Digite…" /></AvComDet>{r?.rib?.punho && <RibanaHint x={r.rib.punho} />}{tipo === "MALHA" && temCorAv(f.punho) && <CorRibana rotulo="Cor do punho" artigoDet={f.artigoDet} det={f.aviamentosDet?.PUNHO} onDet={(d) => setAvDet("PUNHO", d)} />}{tipo === "MALHA" && <GolaPunhoDet grupo="PUNHO" f={f} set={set} setAvDet={setAvDet} sob={sobreposto(f, true, cget, num(f.mpValor))} />}</div>
                  </>
                )}
                {(tipo === "PLANO" || aberta) && (
                  <div style={{ flex: "1 1 160px", minWidth: 0 }}>
                    <AvComDet valor={f.elastico} det={f.aviamentosDet?.ELASTICO} onDet={(d) => setAvDet("ELASTICO", d)}><Combo label="Elástico" value={f.elastico} onChange={(v) => set("elastico", v)} options={elasticos.map((g) => g.chave)} placeholder="Digite…" /></AvComDet>
                    <AvMetro c={r?.elast} />
                  </div>
                )}
                <div style={{ flex: "1 1 160px", minWidth: 0 }}>
                  <AvComDet semCor valor={f.faixa} det={f.aviamentosDet?.FAIXA} onDet={(d) => setAvDet("FAIXA", d)}><Combo label="Faixa refletiva (aplicação)" value={f.faixa} onChange={(v) => set("faixa", v)} options={faixas.map((g) => g.chave)} placeholder="Digite…" /></AvComDet>
                  {!semAv(f.faixa) && (
                    <div className="flex gap-2 mt-2">
                      <SelAv label="Tipo de faixa" value={f.faixaTipo} onChange={(v) => setF((s0) => ({ ...s0, faixaTipo: v, faixaCor: faixaPedeCor(v) ? (s0.faixaCor || "") : "" }))} options={faixaTipos.map((g) => g.chave)} />
                      {faixaPedeCor(f.faixaTipo) && <SelAv label={/PRONTA/i.test(f.faixaTipo) ? "Cor do gorgurão" : "Cor do tactel"} value={f.faixaCor} onChange={(v) => set("faixaCor", v)} options={FAIXA_CORES} />}
                    </div>
                  )}
                  <AvMetro c={r?.fx} semTipo={!semAv(f.faixa) && !f.faixaTipo} />
                </div>
                <div style={{ flex: num(f.botaoQtd) > 0 ? "1.6 1 280px" : "1 1 160px", minWidth: 0 }}>
                  {/* v686 — qtde e tipo de botão na mesma linha dos demais aviamentos */}
                  <AvComDet valor={f.botaoQtd} botao det={f.aviamentosDet?.BOTAO} onDet={(d) => setAvDet("BOTAO", d)}>
                    <div className="flex gap-2 items-end">
                      <div style={{ width: num(f.botaoQtd) > 0 ? 110 : "100%", flexShrink: 0 }}><Inp full label="Qtde de botões" value={f.botaoQtd} onChange={(v) => set("botaoQtd", v)} /></div>
                      {num(f.botaoQtd) > 0 && <SelAv label="Tipo de botão" value={f.botaoTipo} onChange={(v) => set("botaoTipo", v)} options={botaoTipos.map((g) => g.chave)} />}
                    </div>
                  </AvComDet>
                  {num(f.botaoQtd) > 0 && obsBotao(f.botaoTipo) && <div className="text-[11px] mt-1 font-semibold" style={{ color: /^NÃO/.test(obsBotao(f.botaoTipo)) ? C.green : C.red }}>Obs.: {obsBotao(f.botaoTipo).toLowerCase()}</div>}
                  {num(f.botaoQtd) > 0 && r && <div className="text-[11px] mt-1" style={{ color: C.sub }}>{f.botaoQtd} un × R$ {fmtNum(r.botaoUn, 2)} = <b style={{ color: C.text }}>R$ {fmtNum(r.botaoUn * num(f.botaoQtd), 2)}/pç</b></div>}
                </div>
              </div>
              <AvExtras lista={f.extrasAviamentos} onChange={(l) => set("extrasAviamentos", l)} />
            </Card>}

            <Card title="Personalização">
              {/* v272 — aplicações: + → local → método (silk: nº de cores × R$/cor das Análises; bordado/DTF/sublimação: valor digitado) */}
              <PersAplicacoes lista={f.personalizacoes || []} onChange={(l) => set("personalizacoes", l)} params={params} qtde={num(f.qtde)} item={f.item} fppId={editId} user={user} subT={r?.subT} />
              {num(f.arteTotal) > 0 && <div className="mt-2"><ArteInp label="Arte / tela (R$ total, formato anterior)" value={f.arteTotal || ""} onChange={(v) => set("arteTotal", v)} qtde={num(f.qtde)} /></div>}
              {["silk", "bordado", "sublimacao"].some((tec) => f[tec] && (num(f[tec].arte) || POS.some(([k]) => num(f[tec][k])))) && <div className="text-[11px] mt-3 mb-1 font-semibold" style={{ color: C.sub }}>Valores antigos desta ficha (formato anterior):</div>}
              {[["silk", "Silk / DTF / DTG"], ["bordado", "Bordado / Patch"], ["sublimacao", "Sublimação"]].filter(([tec]) => f[tec] && (num(f[tec].arte) || POS.some(([k]) => num(f[tec][k])))).map(([tec, lbl]) => (
                <div key={tec} className="mb-3">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="text-xs font-semibold" style={{ color: C.text }}>{lbl}</div>
                    <div className="flex items-center gap-1.5 text-[11px]" style={{ color: f[tec].interno ? C.accent : C.sub }}>
                      <Toggle on={!!f[tec].interno} onChange={(v) => setP(tec, "interno", v)} /> Processo interno
                    </div>
                  </div>
                  <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                    <ArteInp label="Arte (total)" value={f[tec].arte} onChange={(v) => setP(tec, "arte", v)} qtde={num(f.qtde)} />
                    {POS.map(([k, l]) => <Inp key={k} label={l} value={f[tec][k]} onChange={(v) => setP(tec, k, v)} />)}
                  </div>
                </div>
              ))}
            </Card>

            {!revenda && <Card title="Produção">
              {/* v693 — uma linha: tipo de peça (menor) · facção · corte · acabamento, cada um com a chave T/I (terceirizado/interno) */}
              <div className="flex flex-wrap items-end gap-3 mb-1">
                {(params?.OPERACIONAL?.costura || []).length > 0 && (
                  <div style={{ width: 200 }}>
                    <div className="text-xs mb-1" style={{ color: C.sub }}>Costura · tipo de peça</div>
                    <select value={f.faccaoTipo || ""} onChange={(e) => {
                      const c = (params.OPERACIONAL.costura || []).find((x) => x.k === e.target.value);
                      setF((s0) => ({ ...s0, faccaoTipo: e.target.value, faccao: c && !c.semValor ? String(c.valor).replace(".", ",") : "" }));
                    }} className="w-full px-2 rounded text-sm" style={{ height: 34, background: "#fff", border: `1px solid ${C.line}`, color: C.text }}>
                      <option value="">Escolha…</option>
                      {costuraOpcoes.map((c) => <option key={c.k} value={c.k}>{c.n}{c.semValor ? " (sem valor na análise)" : ""}</option>)}
                    </select>
                  </div>
                )}
                <CampoProd label="Facção (R$/peça)" lapis={modoOverride} interno={!!f.faccaoInterna} onOrigem={(v) => set("faccaoInterna", v)}>
                  {modoOverride || !(params?.OPERACIONAL?.costura || []).length || costuraOpcoes.find((c) => c.k === f.faccaoTipo)?.semValor || !f.faccaoTipo ? (
                    <input value={f.faccao} onChange={(e) => set("faccao", e.target.value)} inputMode="decimal"
                      className="px-2 rounded text-sm" style={{ width: 90, height: 34, background: "#fff", border: `1px ${modoOverride ? "dashed" : "solid"} ${modoOverride ? C.accent : C.line}`, color: C.text }} />
                  ) : (
                    <div className="px-2 rounded text-sm tabular-nums flex items-center" style={{ width: 90, height: 34, background: C.panel2, border: `1px solid ${C.line}`, color: C.text }} title="Valor da análise da costura · use Alterar parâmetros para mudar">{num(f.faccao) ? brl(num(f.faccao)) : "—"}</div>
                  )}
                </CampoProd>
                {corteLaserDe(f) != null ? (
                  <div className="text-xs rounded px-2 flex items-center" style={{ height: 34, background: C.accentSoft, color: C.accent }}>Corte a laser {brl(corteLaserDe(f))}/peça: entra na personalização</div>
                ) : (
                  <CampoProd label="Corte (R$/peça)" lapis={modoOverride || aberta} interno={!f.corteTerc} onOrigem={(v) => set("corteTerc", !v)}>
                    {aberta ? <input value={f.abCorte} onChange={(e) => set("abCorte", e.target.value)} inputMode="decimal" className="px-2 rounded text-sm" style={{ width: 90, height: 34, background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
                      : <RefCampo grupo="PECA" chave={f.item} campo="corte" pget={pget} over={over} setOver={setOver} modo={modoOverride} />}
                  </CampoProd>
                )}
                <CampoProd label={`${tipo === "MALHA" ? "Expedição" : "Acabamento"} (R$/peça)`} lapis={modoOverride || aberta} interno={!f.acabTerc} onOrigem={(v) => set("acabTerc", !v)}>
                  {aberta ? <input value={f.abAcab} onChange={(e) => set("abAcab", e.target.value)} inputMode="decimal" className="px-2 rounded text-sm" style={{ width: 90, height: 34, background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
                    : <RefCampo grupo="PECA" chave={f.item} campo={tipo === "MALHA" ? "exped" : "acab"} pget={pget} over={over} setOver={setOver} modo={modoOverride} />}
                </CampoProd>
              </div>
              {params?.OPERACIONAL?.meses?.length > 0 && (
                <div className="text-[11px] mt-2" style={{ color: C.sub }}>
                  Corte, {tipo === "MALHA" ? "expedição" : "acabamento"} e costura: Análises operacionais de {params.OPERACIONAL.meses.map((m) => m.slice(5, 7) + "/" + m.slice(2, 4)).join(", ")}. Atualiza sozinho a cada mês completo novo.
                </div>
              )}
              <ExtrasCustos lista={f.extrasProducao} onChange={(l) => set("extrasProducao", l)} />
              {/* v1144 — obs de produção: acompanha a FPP e, no lançamento do pedido, entra em OBSERVAÇÕES do item */}
              <ObsProducao valor={f.obsProducao || ""} onChange={(v) => set("obsProducao", v)} />
            </Card>}

            {/* v294 — lead time previsto logo depois da personalização */}
            <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-xl px-4 py-3 flex items-center gap-4 flex-wrap">
              <div className="text-sm font-bold" style={{ color: C.navy }}>Lead time previsto</div>
              <div className="flex items-center gap-2">
                <input value={f.leadTime} onChange={(e) => set("leadTime", e.target.value)} inputMode="numeric" className="px-2 py-1.5 rounded text-sm" style={{ width: 80, background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
                <span className="text-xs" style={{ color: C.sub }}>dias</span>
              </div>
              {num(f.leadTime) > 0 && <span className="text-xs" style={{ color: C.sub }}>entrega prevista em {new Date(Date.now() + num(f.leadTime) * 86400000).toLocaleDateString("pt-BR")}</span>}
            </div>

            <Card title="Logística e embalagem">
              <div className="grid gap-3 items-end fpp-g1" style={{ gridTemplateColumns: "180px minmax(0,1.4fr) minmax(0,1fr)" }}>   {/* v975 — em maiúsculas o rótulo quebrava: coluna maior e campos alinhados pela base */}
                <Inp full label="Frete por volume (R$)" value={f.freteVolume} onChange={(v) => set("freteVolume", v)} />
                <Combo label="Embalagem externa" value={f.embExt} onChange={(v) => set("embExt", v)} options={embExts.map((g) => g.chave)} placeholder="Digite…" />
                <Combo label="Embalagem interna" value={f.embInt} onChange={(v) => set("embInt", v)} options={embInts.map((g) => g.chave)} placeholder="Digite…" />
              </div>
              {/* v450 — forma de entrega: define a tarefa depois do faturamento (rota própria, transportadora, Fretebras ou retirada) */}
              <div className="mt-3">
                <div className="text-xs mb-1" style={{ color: C.sub }}>Forma de entrega</div>
                <div className="flex rounded-md overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
                  {[["PROPRIA", "Própria"], ["TRANSPORTADORA", "Transportadora"], ["FRETEBRAS", "Fretebras"], ["RETIRADA", "Retirada"]].map(([k, t]) => (
                    <button key={k} type="button" onClick={() => set("formaEntrega", f.formaEntrega === k ? "" : k)} className="flex-1 px-2 py-1.5 text-xs font-semibold"
                      style={{ background: f.formaEntrega === k ? "#E9EDF3" : "#fff", color: f.formaEntrega === k ? "#001E41" : C.sub }}>{t}</button>
                  ))}
                </div>
              </div>
              <div className="text-[11px] mt-2" style={{ color: C.sub }}>Frete e embalagem são sempre externos — não voltam para a operação. Só a logística base volta.</div>
            </Card>

            <Card title="Operação financeira">
              {/* v689 — card no padrão da personalização: prazo de pagamento › operações e comissão › valor proposto */}
              <PagamentoFpp pag={pagamentoFpp(f)} onChange={(p) => set("pagamento", p)} total={num(f.valorProposto) * Math.max(1, num(f.qtde))} fr={r?.pagFr} />
              <div className="grid gap-4 items-start px-4 py-3 rounded-lg mt-3 fpp-g2 fpp-fin1" style={{ background: C.panel2, gridTemplateColumns: "minmax(150px,1fr) minmax(240px,1.4fr) minmax(130px,0.8fr)" }}>
                <CampoFin t="Op. investimento">
                  <Toggle on={f.opInvest === "SIM"} onChange={(v) => set("opInvest", v ? "SIM" : "NAO")} />
                </CampoFin>
                <CampoFin t="Op. título">
                  <Toggle on={modoTitulo(f.opTitulo) !== "NAO"} onChange={(v) => set("opTitulo", v ? "BANCO" : "NAO")} />
                  {modoTitulo(f.opTitulo) !== "NAO" && portalCli != null && (
                    <span className="ml-2 px-2 py-1 rounded-md text-xs font-semibold self-center whitespace-nowrap" style={{ background: C.accent, color: "#fff" }}
                      title="Cliente com portal próprio de antecipação (cadastro do cliente/grupo): a taxa do portal substitui banco/factoring">Portal do cliente · {String(portalCli).replace(".", ",")}% a.m.</span>
                  )}
                  {modoTitulo(f.opTitulo) !== "NAO" && portalCli == null && (
                    <div className="flex rounded-md overflow-hidden ml-2 h-full select-none" style={{ border: `1px solid ${C.line}`, userSelect: "none" }} onMouseDown={(e) => e.preventDefault()}>
                      {[["BANCO", "Banco"], ["FACTORING", "Factoring"]].map(([k, t]) => (
                        <button key={k} type="button" onClick={() => set("opTitulo", k)} className="px-3 text-xs font-semibold"
                          style={{ background: modoTitulo(f.opTitulo) === k ? "#E9EDF3" : "#fff", color: modoTitulo(f.opTitulo) === k ? "#001E41" : C.sub }}>{t}</button>
                      ))}
                    </div>
                  )}
                </CampoFin>
                <CampoFin t="Comissão (%)">
                  <input value={f.comissaoPct} onChange={(e) => set("comissaoPct", e.target.value)} inputMode="decimal" placeholder="ex.: 3" className="w-full h-full px-2 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
                </CampoFin>
              </div>
              <div className="grid gap-4 items-start px-4 py-3 rounded-lg mt-2 fpp-g2 fpp-f1" style={{ background: C.panel2, gridTemplateColumns: "minmax(150px,1fr) minmax(240px,1.4fr) minmax(130px,0.8fr)" }}>
                <CampoFin t="Valor proposto (R$)">
                  <input value={f.valorProposto} onChange={(e) => set("valorProposto", e.target.value)} inputMode="decimal" placeholder={r?.sugestao ? brl(r.sugestao).replace("R$ ", "") : ""} className="w-full h-full px-2 rounded text-sm font-semibold" style={{ background: "#fff", border: `1px solid ${C.accent}`, color: C.text }} />
                </CampoFin>
                <CampoFin t={`Sugestão (${Math.round(MARGEM_SUGERIDA * 100)}% de margem)`}>
                  {r?.sugestao != null ? <>
                    <b className="text-sm" style={{ color: C.navy }}>{brl(r.sugestao)}</b>
                    <button type="button" onClick={() => set("valorProposto", r.sugestao.toFixed(2).replace(".", ","))} className="ml-2 text-xs font-semibold underline" style={{ color: "#001E41" }}>usar</button>
                  </> : <span className="text-sm" style={{ color: C.sub }}>—</span>}
                </CampoFin>
                <CampoFin t="Repassar taxas">
                  {/* v1150 — ligar/desligar o repasse troca a sugestão e já aplica no valor proposto */}
                  <Toggle on={!!f.repassarTaxas} onChange={(v) => { const sug = v ? r?.sugestaoRepasse : r?.sugestaoBase; setF((s0) => ({ ...s0, repassarTaxas: v, ...(sug != null && sug > 0 ? { valorProposto: sug.toFixed(2).replace(".", ",") } : {}) })); }} />
                </CampoFin>
              </div>
            </Card>
          </div>

          {/* coluna de resultados */}
          <div className="space-y-4">
            <div id="fpp-resultados" style={{ position: "sticky", top: 0, maxHeight: "calc(100vh - 16px)", overflowY: "auto" }} className="space-y-4 fpp-res">
            <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-lg p-4">
              <div className="text-sm font-semibold mb-3" style={{ color: C.text }}>Resultados</div>
              {r && (
                <div className="space-y-1.5 text-sm">
                  {r.revenda ? <Lin l="Custo do produto (revenda)" v={brl(r.custoRevenda)} /> : (
                    <>
                      <Lin l="Matéria-prima" v={brl(r.materiaPrima)} />
                      <Lin l="Aviamentos" v={brl(r.aviamentos)} />
                      <Lin l="Produção" v={brl(r.producao)} />
                    </>
                  )}
                  <Lin l="Personalização" v={brl(r.personalizacao)} />
                  <Lin l="Logística" v={brl(r.logistica)} />
                  <Lin l="Embalagem" v={brl(r.embalagem)} />
                  <div style={{ borderTop: `1px solid ${C.line}` }} className="my-2" />
                  <Lin l="Custo de produção" v={brl(r.custoProducao)} forte />
                  <Lin l="Operação financeira" v={brl(r.opFin)} />
                  {r.comissao > 0 && <Lin l={`Comissão vendedor (${(r.comissaoPct * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%)`} v={brl(r.comissao)} />}
                  <Lin l="Custo final" v={brl(r.custoFinal)} forte />
                  {/* v915 — breakeven: vendendo por este valor, depois de imposto, comissão e operações, o lucro é zero */}
                  {r.breakeven != null && <div title="Preço por peça em que o lucro é zero: cobre o custo de produção, o imposto, a comissão e as operações financeiras">
                    <Lin l="Breakeven (lucro zero)" v={brl(r.breakeven)} forte cor={C.navy} />
                    {num(f.valorProposto) > 0 && <div className="text-[11px] text-right -mt-0.5" style={{ color: num(f.valorProposto) >= r.breakeven ? C.green : "#E5484D" }}>{num(f.valorProposto) >= r.breakeven ? `proposto ${pct(num(f.valorProposto) / r.breakeven - 1)} acima` : `proposto ${pct(1 - num(f.valorProposto) / r.breakeven)} abaixo · prejuízo`}</div>}
                  </div>}
                  <div style={{ borderTop: `1px solid ${C.line}` }} className="my-2" />
                  <Lin l="ROIC" v={pct(r.roic)} cor={r.roic >= 0.3 ? C.green : r.roic >= 0.16 ? C.yellow : "#E5484D"} />
                  {(() => {
                    const m = r.margem;
                    const cor = m >= 0.4 ? C.green : m >= 0.3 ? C.green : m >= 0.16 ? C.yellow : "#E5484D";
                    const soft = m >= 0.3 ? C.greenSoft : m >= 0.16 ? "#FEF6E7" : "#FDECEC";
                    return (
                      <div className="rounded-md px-3 py-2 my-1 flex items-center justify-between" style={{ background: soft, border: `1px solid ${cor}` }}>
                        <span className="text-xs font-bold tracking-wide" style={{ color: cor }}>Margem de contribuição</span>
                        <span style={{ color: cor, fontWeight: 800, fontSize: 20, lineHeight: 1 }}>{pct(m)}</span>
                      </div>
                    );
                  })()}
                  <Lin l="Valor proposto" v={brl(num(f.valorProposto))} forte />
                  <Lin l="Total do item" v={brl(r.totalItem)} forte cor={C.accent} />
                </div>
              )}
              <div className="text-[11px] mt-3" style={{ color: C.sub }}>Mínimo venda 16% · boa venda 30% · excelente 40%</div>
              {r?.pagFr && !r.pagFr.ok && <div className="text-xs mt-3 font-semibold" style={{ color: C.red }}>Condição de pagamento soma {(Math.round(r.pagFr.soma * 1000) / 10).toString().replace(".", ",")}%: feche 100% para salvar.</div>}
              <button onClick={salvar} disabled={salvando} className="ce-bt ce-bt-p w-full mt-3 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold"
                style={{ background: C.accent, color: "#fff", opacity: salvando || (r?.pagFr && !r.pagFr.ok) ? 0.6 : 1 }}>
                <Save size={15} /> {salvando ? "Salvando…" : editId ? "Atualizar ficha" : "Salvar ficha"}
              </button>
              {/* v692 — PDF da ficha na tela (padrão do PV) */}
              <button onClick={() => imprimirFicha({ ...montarBody(), id: editId, numero: editNum, createdAt: new Date().toISOString() }, master)}
                className="w-full mt-2 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold"
                style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}` }}>
                <Printer size={15} /> Salvar PDF
              </button>
              {editId && (
                <button onClick={() => tornarPadrao(editId, editNum)} title="Cadastra esta FPP como item padrão do cliente (nome, preço, tecido, cliente e anexos vêm da FPP)"
                  className="ce-bt ce-bt-p w-full mt-2 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold"
                  style={{ background: C.panel, color: C.accent, border: `1px solid ${C.accent}` }}>
                  <Star size={15} /> Tornar item padrão do cliente
                </button>
              )}
              {editId && (
                <button onClick={clonarAtual} disabled={salvando} title="Cria uma cópia desta FPP (com o que está na tela) e passa a editar a cópia"
                  className="w-full mt-2 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold"
                  style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}`, opacity: salvando ? 0.6 : 1 }}>
                  <Copy size={15} /> Clonar FPP
                </button>
              )}
              {msg && <div className="text-xs mt-2 text-center" style={{ color: msg.includes("✓") ? C.green : "#E5484D" }}>{msg}</div>}
            </div>
            {r && <VoltaOperacao volta={r.volta} qtde={num(f.qtde)} acabRotulo={r.acabRotulo} />}
            </div>
          </div>
        </div>
      )}

      {paramsLocaisOpen && (
        <ParamsLocaisModal params={params} tipo={tipo} f={f} pget={pget} cget={cget} over={over} setOver={setOver} onClose={() => setParamsLocaisOpen(false)} />
      )}
    </div>
  );
}

/* ---------- quanto volta para a operação (por peça e no total da FPP) ---------- */
const AREAS_VOLTA = [
  ["corte", "Corte"], ["silk", "Personalização · Silk/DTF"], ["bordado", "Personalização · Bordado"], ["sublimacao", "Personalização · Sublimação"],
  ["costura", "Costura (facção interna)"], ["acabamento", "Expedição / acabamento"], ["logistica", "Logística base"], ["consumo", "Custos de produção (reembolso de consumo)"],
];
function VoltaOperacao({ volta, qtde, acabRotulo }) {
  if (!volta) return null;
  const q = Math.max(0, Number(qtde) || 0);
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-xl p-4">
      <div className="text-sm font-bold mb-1" style={{ color: C.navy }}>Volta para a operação</div>
      <div className="text-[11px] mb-2" style={{ color: C.sub }}>Valores previstos nesta FPP que custeiam a operação interna{q ? ` · ${q.toLocaleString("pt-BR")} peça(s)` : ""}</div>
      <table className="w-full text-xs">
        <thead><tr style={{ color: C.sub }}><th className="text-left font-semibold py-1">Área</th><th className="text-right font-semibold">Por peça</th><th className="text-right font-semibold">Total</th></tr></thead>
        <tbody>
          {AREAS_VOLTA.filter(([k]) => volta[k] > 0).map(([k, l]) => (
            <tr key={k} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="py-1">{k === "acabamento" ? acabRotulo || l : l}</td>
              <td className="text-right">{brl(volta[k])}</td>
              <td className="text-right font-semibold">{brl(volta[k] * q)}</td>
            </tr>
          ))}
          <tr style={{ borderTop: `2px solid ${C.line}` }}>
            <td className="py-1.5 font-bold" style={{ color: C.navy }}>Total</td>
            <td className="text-right font-bold" style={{ color: C.navy }}>{brl(volta.total)}</td>
            <td className="text-right font-bold" style={{ color: C.accent }}>{brl(volta.total * q)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* v667 — campo e seção do "Parâmetros só desta ficha" fora do modal: antes eram recriados a cada tecla,
   o input era remontado e a rolagem voltava para o topo */
const OvCtx = React.createContext({ over: {}, setOver: () => {} });
function Campo({ label, path, base }) {
  const { over, setOver } = React.useContext(OvCtx);
  const v = over[path] != null && over[path] !== "" ? over[path] : "";
  return (
    <div className="flex items-center gap-2 py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>
      <div className="text-sm flex-1" style={{ color: C.text }}>{label}</div>
      <input value={v} placeholder={String(base)} inputMode="decimal"
        onChange={(e) => setOver((s) => ({ ...s, [path]: e.target.value }))}
        className="w-24 px-2 py-1 rounded text-sm" style={{ background: "#fff", border: `1px dashed ${C.accent}`, color: C.text }} />
      {v !== "" && <button onClick={() => setOver((s) => { const n = { ...s }; delete n[path]; return n; })} title="Limpar override"
        className="p-1 rounded" style={{ color: C.sub }}><X size={13} /></button>}
    </div>
  );
}
function Secao({ titulo, children }) {
  return (
    <div className="mb-3">
      <div className="text-xs font-bold mb-1" style={{ color: C.sub }}>{sc(titulo)}</div>
      <div className="rounded-lg px-3" style={{ border: `1px solid ${C.line}`, background: C.panel }}>{children}</div>
    </div>
  );
}
/* ---------- Parâmetros só desta ficha (override local de TODOS os parâmetros) ---------- */
function ParamsLocaisModal({ params, tipo, f, over, setOver, onClose }) {
  const rawPeca = (campo) => {
    const row = (params[tipo]?.PECA || []).find((x) => x.chave === f.item);
    if (!row) return 0;
    return campo === "valor" ? row.valor : (row.extra ? row.extra[campo] : 0);
  };
  const rawGrp = (grupo, chave, campo = "valor") => {
    const arr = params[tipo]?.[grupo] || params.COMUM?.[grupo] || [];
    const row = arr.find((x) => x.chave === chave);
    if (!row) return 0;
    return campo === "valor" ? row.valor : (row.extra ? row.extra[campo] : 0);
  };

  const isMalha = tipo === "MALHA";
  const constTipo = params[tipo]?.CONST || [];
  const constComum = params.COMUM?.CONST || [];

  return (
    <OvCtx.Provider value={{ over, setOver }}>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-lg w-full max-w-lg max-h-[85vh] overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between px-4 py-3 sticky top-0" style={{ borderBottom: `1px solid ${C.line}`, background: C.panel }}>
          <div>
            <div className="text-sm font-semibold" style={{ color: C.text }}>Parâmetros só desta ficha</div>
            <div className="text-[11px]" style={{ color: C.sub }}>Altera qualquer valor apenas nesta precificação. Não mexe no banco de dados.</div>
          </div>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-4">
          {!f.item && <div className="text-sm mb-3" style={{ color: "#E5484D" }}>Selecione a peça (item) para ver os parâmetros.</div>}

          {f.item && (
            <Secao titulo={`Peça · ${f.item}`}>
              <Campo label={isMalha ? "Rendimento (peças/kg)" : "Consumo (m/peça)"} path={`PECA:${f.item}:valor`} base={rawPeca("valor")} />
              <Campo label="Corte" path={`PECA:${f.item}:corte`} base={rawPeca("corte")} />
              <Campo label={isMalha ? "Expedição" : "Acabamento"} path={`PECA:${f.item}:${isMalha ? "exped" : "acab"}`} base={rawPeca(isMalha ? "exped" : "acab")} />
              <Campo label="Proporção de volume" path={`PECA:${f.item}:volProp`} base={rawPeca("volProp") || 1} />
            </Secao>
          )}

          <Secao titulo="Aviamentos">
            {isMalha && f.gola && <Campo label={`Gola · ${f.gola}`} path={`GOLA:${f.gola}:valor`} base={rawGrp("GOLA", f.gola)} />}
            {isMalha && f.punho && <Campo label={`Punho · ${f.punho}`} path={`PUNHO:${f.punho}:valor`} base={rawGrp("PUNHO", f.punho)} />}
            {!isMalha && f.elastico && !semAv(f.elastico) && <>
              <Campo label={`Elástico · ${f.elastico} · consumo (m/peça)`} path={`ELASTICO:${f.elastico}:consumo`} base={rawGrp("ELASTICO", f.elastico, "consumo")} />
              <Campo label={`Elástico · ${f.elastico} · R$/m`} path={`ELASTICO:${f.elastico}:valorMetro`} base={rawGrp("ELASTICO", f.elastico, "valorMetro")} />
            </>}
            {f.faixa && !semAv(f.faixa) && <Campo label={`Faixa · ${f.faixa} · consumo (m/peça)`} path={`FAIXA:${f.faixa}:consumo`} base={rawGrp("FAIXA", f.faixa, "consumo")} />}
            {f.faixa && !semAv(f.faixa) && f.faixaTipo && <Campo label={`${f.faixaTipo} · ${/MONTADA/i.test(f.faixaTipo) ? "faixa " : ""}R$/m`} path={`FAIXA_TIPO:${f.faixaTipo}:valor`} base={rawGrp("FAIXA_TIPO", f.faixaTipo)} />}
            {f.faixa && !semAv(f.faixa) && /MONTADA/i.test(f.faixaTipo || "") && <Campo label={`${f.faixaTipo} · tactel R$/m`} path={`FAIXA_TIPO:${f.faixaTipo}:tactel`} base={rawGrp("FAIXA_TIPO", f.faixaTipo, "tactel") || 0} />}   {/* v506 */}
            {num(f.botaoQtd) > 0 && f.botaoTipo && <Campo label={`Botão ${f.botaoTipo} · R$/un`} path={`BOTAO:${f.botaoTipo}:valor`} base={rawGrp("BOTAO", f.botaoTipo)} />}
            {!f.gola && !f.punho && !f.elastico && (!f.faixa || f.faixa === "SEM FAIXA") &&
              <div className="text-xs py-2" style={{ color: C.sub }}>Nenhum aviamento selecionado nesta ficha.</div>}
          </Secao>

          {f.embExt && (
            <Secao titulo={`Embalagem externa · ${f.embExt}`}>
              <Campo label="Valor da embalagem" path={`EMB_EXT:${f.embExt}:valor`} base={rawGrp("EMB_EXT", f.embExt, "valor")} />
              <Campo label="Unidades por embalagem" path={`EMB_EXT:${f.embExt}:und`} base={rawGrp("EMB_EXT", f.embExt, "und")} />
              <Campo label="Fita" path={`EMB_EXT:${f.embExt}:fita`} base={rawGrp("EMB_EXT", f.embExt, "fita")} />
            </Secao>
          )}
          {f.embInt && (
            <Secao titulo={`Embalagem interna · ${f.embInt}`}>
              <Campo label="Valor" path={`EMB_INT:${f.embInt}:valor`} base={rawGrp("EMB_INT", f.embInt, "valor")} />
            </Secao>
          )}

          {constTipo.length > 0 && (
            <Secao titulo={`Constantes · ${tipo}`}>
              {constTipo.map((row) => <Campo key={row.id} label={row.rotulo || row.chave} path={`CONST:${row.chave}:valor`} base={row.valor} />)}
            </Secao>
          )}
          {constComum.length > 0 && (
            <Secao titulo="Constantes gerais">
              {constComum.map((row) => <Campo key={row.id} label={row.rotulo || row.chave} path={`CONST:${row.chave}:valor`} base={row.valor} />)}
            </Secao>
          )}

          <div className="flex justify-between items-center mt-2">
            <button onClick={() => setOver({})} className="text-xs px-3 py-1.5 rounded-md" style={{ color: C.sub, border: `1px solid ${C.line}` }}>Limpar todos os ajustes</button>
            <button onClick={onClose} className="ce-bt ce-bt-p text-sm px-4 py-1.5 rounded-md font-semibold" style={{ background: C.accent, color: "#fff" }}>Aplicar</button>
          </div>
        </div>
      </div>
    </div>
    </OvCtx.Provider>
  );
}

/* ---------- Banco de dados / OPEN SOURCE ---------- */
function BancoParams({ params, master, user, onReload }) {
  const [os, setOs] = useState(false);
  const [tipo, setTipo] = useState("MALHA");
  const grupos = params[tipo] || {};
  const rotulos = {
    PECA: tipo === "MALHA" ? "Peças — rendimento (peças/kg), corte, expedição, proporção volume" : "Peças — consumo (m/peça), corte, acabamento, proporção volume",
    GOLA: "Golas", PUNHO: "Punhos", ELASTICO: "Elásticos — consumo (m/peça) × R$/m = R$/peça", FAIXA: "Faixas refletivas — aplicação: consumo (m/peça); o R$/m vem do tipo de faixa",
    EMB_EXT: "Embalagens externas (valor, und/emb, fita)", CONST: "Constantes do cálculo",
  };
  const ordem = ["PECA", "GOLA", "PUNHO", "ELASTICO", "FAIXA", "EMB_EXT", "CONST"];
  return (
    <div>
      <div className="flex items-center gap-3 mb-3 p-3 rounded-xl" style={{ background: os ? C.accentSoft : C.panel2, border: `1px solid ${os ? C.accent : C.line}` }}>
        {os ? <Unlock size={16} style={{ color: C.accent }} /> : <Lock size={16} style={{ color: C.sub }} />}
        <div className="flex-1">
          <div className="text-sm font-bold" style={{ color: C.navy }}>Atualização de parâmetros gerais</div>
          <div className="text-xs" style={{ color: C.sub }}>Desligado, o banco de dados fica imutável. Ligado, você redefine o padrão para todas as FPPs daqui em diante — cada alteração fica no histórico com data.</div>
        </div>
        {master ? <Toggle on={os} onChange={setOs} /> : <span className="text-xs" style={{ color: C.sub }}>Só o financeiro edita</span>}
      </div>

      <div className="flex gap-2 mb-3">
        {["MALHA", "PLANO"].map((t) => (
          <button key={t} onClick={() => setTipo(t)} className="px-3 py-1.5 rounded-lg text-sm font-semibold"
            style={{ background: tipo === t ? "#E9EDF3" : C.panel, color: tipo === t ? "#001E41" : C.sub, border: `1px solid ${tipo === t ? "#C5CDD8" : C.line}` }}>{sc(t)}</button>
        ))}
      </div>

      {ordem.filter((g) => grupos[g]).map((g) => (
        <React.Fragment key={g}>
          <GrupoParam grupo={g} rotulo={rotulos[g] || g} linhas={grupos[g]} os={os} user={user} onReload={onReload} />
          {/* v412 — tipos de faixa (R$/m) logo abaixo das faixas */}
          {g === "FAIXA" && params.COMUM?.FAIXA && params.COMUM?.FAIXA_TIPO && <TabelaFaixa aplic={params.COMUM.FAIXA} tipos={params.COMUM.FAIXA_TIPO} />}
          {g === "FAIXA" && params.COMUM?.FAIXA_TIPO && <GrupoParam grupo="FAIXA_TIPO" rotulo="Tipos de faixa refletiva — R$/m (vale para malha e plano)" linhas={params.COMUM.FAIXA_TIPO} os={os} user={user} onReload={onReload} />}
        </React.Fragment>
      ))}
      {params.COMUM?.BOTAO && <GrupoParam grupo="BOTAO" rotulo="Botões — R$/unidade" linhas={params.COMUM.BOTAO} os={os} user={user} onReload={onReload} />}
      {params.COMUM?.SUB_PAPEL && <GrupoParam grupo="SUB_PAPEL" rotulo="Sublimação — papel por local (m/peça)" linhas={params.COMUM.SUB_PAPEL} os={os} user={user} onReload={onReload} />}   {/* v922 */}
      {params.COMUM?.EMB_INT && <GrupoParam grupo="EMB_INT" rotulo="Embalagens internas" linhas={params.COMUM.EMB_INT} os={os} user={user} onReload={onReload} />}
      {params.COMUM?.CONST && <GrupoParam grupo="CONST" rotulo="Constantes gerais (imposto, operação financeira)" linhas={params.COMUM.CONST} os={os} user={user} onReload={onReload} />}
    </div>
  );
}

function GrupoParam({ grupo, rotulo, linhas, os, user, onReload }) {
  const [aberto, setAberto] = useState(grupo === "CONST");
  const [histId, setHistId] = useState(null);
  const campos = grupo === "PECA"
    ? [["valor", "Valor"], ["corte", "Corte"], ["exped", "Exped."], ["acab", "Acab."], ["volProp", "Prop. vol."]]
    : grupo === "EMB_EXT" ? [["valor", "Valor emb."], ["und", "Und/emb"], ["fita", "Fita"]]
    : grupo === "ELASTICO" ? [["consumo", "Consumo (m/pç)"], ["valorMetro", "R$/m"], ["valor", "R$/peça"]]   // v410
    : grupo === "FAIXA" ? [["consumo", "Consumo (m/pç)"]]   // v505 — R$/peça = consumo × R$/m do tipo (sem valor fixo)
    : grupo === "FAIXA_TIPO" ? [["valor", "Faixa R$/m"], ["tactel", "Tactel R$/m"]]   // v506 — tactel só nas montadas
    : grupo === "BOTAO" ? [["valor", "R$/un"]]
    : [["valor", "Valor"]];

  return (
    <div className="mb-2 rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
      <button onClick={() => setAberto((v) => !v)} className="w-full flex items-center gap-2 px-4 py-2 text-left" style={{ background: C.panel2 }}>
        {aberto ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        <span className="text-sm font-semibold" style={{ color: C.text }}>{rotulo}</span>
        <span className="text-xs ml-auto" style={{ color: C.sub }}>{linhas.length} itens</span>
      </button>
      {aberto && (
        <div style={{ background: C.panel }}>
          {linhas.map((row) => <LinhaParam key={row.id} row={row} campos={campos} os={os} user={user} onReload={onReload} onHist={() => setHistId(row.id)} />)}
        </div>
      )}
      {histId && <HistModal paramId={histId} onClose={() => setHistId(null)} />}
    </div>
  );
}

function LinhaParam({ row, campos, os, user, onReload, onHist }) {
  const validos = campos.filter(([k]) => k === "valor" ? true : (row.extra && row.extra[k] != null) || (k === "tactel" && /MONTADA/i.test(String(row.chave || ""))));   // v506
  const [ed, setEd] = useState(() => { const o = {}; validos.forEach(([k]) => { o[k] = k === "valor" ? row.valor : row.extra?.[k] ?? 0; }); return o; });
  const [saving, setSaving] = useState(false);
  const mudou = validos.some(([k]) => num(ed[k]) !== Number(k === "valor" ? row.valor : row.extra?.[k] ?? 0));

  async function salvarPadrao() {
    if (!os || !mudou) return;
    if (!(await confirmar(`Redefinir o padrão de "${row.rotulo || row.chave}"? Fica no histórico.`))) return;
    setSaving(true);
    const body = { usuarioId: user?.id, usuarioNome: `${user?.nome || ""} ${user?.sobrenome || ""}`.trim() };
    if (num(ed.valor) !== Number(row.valor)) body.valor = num(ed.valor);
    const extra = {};
    validos.forEach(([k]) => { if (k !== "valor") extra[k] = num(ed[k]); });
    if (Object.keys(extra).length) body.extra = extra;
    await fetch(`/api/fpp/params/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setSaving(false); onReload && onReload();
  }

  return (
    <div className="flex items-center gap-2 px-4 py-2 flex-wrap" style={{ borderTop: `1px solid ${C.line}` }}>
      <div className="text-sm flex-1 min-w-[180px]" style={{ color: C.text }}>{row.rotulo || sc(row.chave)}</div>
      {validos.map(([k, lbl]) => (
        <div key={k} className="flex flex-col">
          <span className="text-[10px]" style={{ color: C.sub }}>{lbl}</span>
          <input value={ed[k] ?? ""} disabled={!os} onChange={(e) => setEd((s) => ({ ...s, [k]: e.target.value }))}
            className="w-20 px-2 py-1 rounded text-sm" style={{ background: os ? "#fff" : C.panel2, border: `1px solid ${C.line}`, color: C.text }} />
        </div>
      ))}
      {os && <button onClick={salvarPadrao} disabled={!mudou || saving} title="Redefinir padrão"
        className="ce-bt p-1.5 rounded" style={{ background: mudou ? C.accent : C.panel2, color: mudou ? "#fff" : C.sub }}><RotateCcw size={14} /></button>}
      <button onClick={onHist} title="Histórico" className="p-1.5 rounded" style={{ background: C.panel2, color: C.sub }}><History size={14} /></button>
    </div>
  );
}

function HistModal({ paramId, onClose }) {
  const [hist, setHist] = useState(null);
  useEffect(() => { fetch(`/api/fpp/params/${paramId}`).then((r) => r.json()).then(setHist); }, [paramId]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-xl w-full max-w-2xl max-h-[92vh] overflow-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="text-sm font-semibold" style={{ color: C.text }}>Histórico de alterações</div>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-4 max-h-[60vh] overflow-auto">
          {!hist ? <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>
            : hist.length === 0 ? <div className="text-sm" style={{ color: C.sub }}>Nenhuma alteração registrada.</div>
            : hist.map((h) => (
              <div key={h.id} className="py-2 text-sm" style={{ borderBottom: `1px solid ${C.line}` }}>
                <div style={{ color: C.text }}>
                  <b>{h.campo}</b>: {h.deNum ?? "—"} → <b style={{ color: C.accent }}>{h.paraNum ?? "—"}</b>
                </div>
                <div className="text-xs" style={{ color: C.sub }}>
                  {new Date(h.createdAt).toLocaleString("pt-BR")} · {h.usuarioNome || "—"}
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

/* v692 — FPP em PDF no padrão do PV (janela de impressão → "Salvar como PDF"). Várias FPPs = um documento, uma por página. */
function docFpp(f, master, anexos) {
  const e = f.entradas || {};
  const r = f.resultados || {};
  const isMalha = (f.tipo || e.tipo) === "MALHA";
  const revendaP = ehRevenda(f.item, f.tipo), abertaP = ehPecaAberta(f.item);
  const q = Number(f.qtde ?? e.qtde) || 0;
  const vz = (v) => (v == null || String(v).trim() === "" ? "—" : String(v));
  const temForro = !isMalha && (e.forrada ?? !!(e.nomeArtigoForro || num(e.forroValor)));
  const secoes = [];
  if (revendaP) {
    secoes.push({ titulo: "Produto revenda", linhas: [["Descrição", e.revendaDescricao], ["Marca", e.revendaMarca], ["Fornecedor", e.revendaFornecedor], ...(e.revendaCor ? [["Cor", e.revendaCor]] : []), ["Preço de custo (R$/peça)", e.custoRevenda]] });
  } else {
    const mp = [];
    if (abertaP) mp.push([isMalha ? "Rendimento (pç/kg)" : "Consumo (m/peça)", e.abRend]);
    mp.push([isMalha ? "Artigo (malha)" : "Artigo (tecido externo)", e.nomeArtigo], [isMalha ? "Custo do tecido (R$/kg)" : "Custo do tecido (R$/m)", e.mpValor]);
    if (temForro) mp.push(["Artigo (forro)", e.nomeArtigoForro], ["Custo do forro (R$/m)", e.forroValor], ["Consumo do forro (m/peça)", e.consumoForro || (r.consumoForroEst != null ? `${Number(r.consumoForroEst).toFixed(2).replace(".", ",")} (estimado)` : "")]);
    for (const x of (Array.isArray(e.materiasExtras) ? e.materiasExtras : []).filter((x) => x.nome)) mp.push([`MP adicional · ${x.nome}`, `R$ ${vz(x.custo)} · ${vz(x.qtd)} ${x.modo === "RENDIMENTO" ? "pç/kg" : "m/peça"}`]);
    secoes.push({ titulo: "Matéria-prima", linhas: mp });
    const av = [];
    if (isMalha || abertaP) av.push(["Gola", e.gola], ["Punho", e.punho]);
    if (!isMalha || abertaP) av.push(["Elástico", e.elastico]);
    av.push(["Faixa refletiva", [e.faixa, !semAv(e.faixa) ? e.faixaTipo : "", !semAv(e.faixa) ? e.faixaCor : ""].filter(Boolean).join(" · ")]);
    if (num(e.botaoQtd) > 0) av.push(["Botões", `${e.botaoQtd} un${e.botaoTipo ? ` · ${sc(e.botaoTipo)}` : ""}`]);
    for (const x of (Array.isArray(e.extrasAviamentos) ? e.extrasAviamentos : []).filter((x) => x.desc || num(x.valor)))
      av.push([`Aviamento · ${x.desc || "sem descrição"}`, x.unidade ? `${vz(x.consumo)} ${x.unidade === "M" ? "m" : "un"}/peça × R$ ${vz(x.preco)}` : `R$ ${vz(x.valor)}/peça`]);
    secoes.push({ titulo: "Aviamentos", linhas: av });
  }
  const pers = [];
  for (const a of Array.isArray(e.personalizacoes) ? e.personalizacoes : [])
    pers.push([`${nomeMetodo(a.metodo)} · ${nomeLocal(a.local)}`, [a.metodo === "SILK" ? `${a.cores || 1} cor(es)` : num(a.valor) ? `R$ ${a.valor}` : "", num(a.arte) ? `${a.metodo === "BORDADO" ? "programa" : "arte/tela"} R$ ${a.arte}` : "", a.metodo === "SUBLIMACAO" && a.corteSub === "LASER" && num(a.corteLaser) ? `corte a laser R$ ${a.corteLaser}` : "", calandraDe(a) ? `calandragem R$ ${a.calandraValor}` : "", fixacaoDe(a) === "PRENSA" ? "prensagem interna" : "", a.interno ? "interno" : "terceirizado"].filter(Boolean).join(" · ")]);
  if (num(e.arteTotal)) pers.push(["Arte (R$ total)", e.arteTotal]);
  secoes.push({ titulo: "Personalização", linhas: pers.length ? pers : [["Personalização", "Sem personalização"]] });
  if (!revendaP) {
    const pr = [];
    if (abertaP) pr.push(["Corte (R$/peça)", e.abCorte], [isMalha ? "Expedição (R$/peça)" : "Acabamento (R$/peça)", e.abAcab]);
    pr.push(["Corte", e.corteTerc ? "Terceirizado" : "Interno"], [isMalha ? "Expedição" : "Acabamento", e.acabTerc ? "Terceirizado" : "Interno"]);   // v693
    pr.push(["Costura", [e.faccaoTipo ? sc(String(e.faccaoTipo).replace(/_/g, " ")) : "", num(e.faccao) ? `R$ ${e.faccao}/peça` : "", e.faccaoInterna ? "interna" : "terceirizada"].filter(Boolean).join(" · ")]);
    for (const x of (Array.isArray(e.extrasProducao) ? e.extrasProducao : []).filter((x) => num(x.valor))) pr.push([`Extra · ${x.desc || "sem descrição"}`, `R$ ${x.valor}/peça`]);
    secoes.push({ titulo: "Produção", linhas: pr });
  }
  const FE = { PROPRIA: "Própria", TRANSPORTADORA: "Transportadora", FRETEBRAS: "Fretebras", RETIRADA: "Retirada" };
  secoes.push({ titulo: "Logística e embalagem", linhas: [["Frete por volume (R$)", e.freteVolume], ["Embalagem externa", e.embExt], ["Embalagem interna", e.embInt], ["Forma de entrega", FE[e.formaEntrega] || e.formaEntrega]] });
  const tit = modoTitulo(e.opTitulo);
  const fin = [["Op. investimento", e.opInvest === "SIM" ? "Sim" : "Não"], ["Op. título", tit === "NAO" ? "Não" : r.titPortal != null ? `Portal do cliente (${String(r.titPortal).replace(".", ",")}% a.m.)` : tit === "FACTORING" ? "Factoring" : "Banco"]];
  if (num(e.comissaoPct)) fin.push(["Comissão do vendedor", `${e.comissaoPct}%`]);
  fin.push(["Repassar taxas financeiras", e.repassarTaxas ? "Sim" : "Não"]);
  secoes.push({ titulo: "Operação financeira", linhas: fin });

  const vp = Number(f.valorProposto ?? num(e.valorProposto)) || 0;
  const fr = fracoesPag(pagamentoFpp(e), vp * Math.max(1, q));
  const BASE = { EMISSAO: "do pedido", NF: "da NF", ENTREGA: "da entrega" };
  const pcx = (x) => `${((x || 0) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  const pagamento = [];
  if (fr.entrada > 0) pagamento.push(["Entrada", "no pedido", pcx(fr.entrada), master && fr.entradaValor != null ? brl(fr.entradaValor) : ""]);
  fr.parcelas.forEach((x, i) => pagamento.push([`Parcela ${i + 1}/${fr.parcelas.length}`, `${x.dias} dias ${x.tipo === "UTEIS" ? "úteis" : "corridos"} ${BASE[x.base]}`, pcx(x.frac), master && x.valor != null ? brl(x.valor) : ""]));

  const par = (v) => [brl(v), brl((Number(v) || 0) * q)];
  const custos = master ? [
    ...(revendaP ? [["Custo do produto (revenda)", par(r.custoRevenda)]] : [["Matéria-prima", par(r.materiaPrima)], ["Aviamentos", par(r.aviamentos)], ["Produção", par(r.producao)]]),
    ["Personalização", par(r.personalizacao)], ["Logística", par(r.logistica)], ["Embalagem", par(r.embalagem)],
    ["Custo de produção", par(r.custoProducao), true],
    ...(Number(r.opInv) > 0 ? [["Op. investimento", par(r.opInv)]] : []),
    ...(Number(r.opTit) > 0 ? [[`Op. título ${r.titPortal != null ? "portal do cliente" : tit === "FACTORING" ? "factoring" : "banco"}`, par(r.opTit)]] : []),
    ...(!(Number(r.opInv) > 0 || Number(r.opTit) > 0) && Number(r.opFin) > 0 ? [["Operação financeira", par(r.opFin)]] : []),
    ...(Number(r.comissao) > 0 ? [["Comissão do vendedor", par(r.comissao)]] : []),
    ["Custo final (com imposto)", par(f.custoFinal ?? r.custoFinal), true],
  ] : null;
  const pctp = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const totais = master ? [["Valor proposto (R$/peça)", brl(vp)], ["Margem de contribuição", pctp(f.margem ?? r.margem)], ["ROIC", pctp(r.roic)], ["Total do item", brl(f.totalItem ?? vp * q), true]] : null;
  return {
    numero: fmtFpp(f.numero), emissao: f.createdAt ? new Date(f.createdAt).toLocaleDateString("pt-BR") : new Date().toLocaleDateString("pt-BR"),
    cliente: f.clienteNome ?? e.clienteNome, negociacao: f.negociacao ?? e.negociacao, item: f.item ?? e.item, nomeComercial: f.nomeComercial ?? e.nomeComercial,
    tipo: f.tipo || (isMalha ? "MALHA" : "PLANO"), qtde: q, leadTime: f.leadTime ?? e.leadTime, criadoPor: f.criadoPorNome,
    condicao: textoPagFpp(pagamentoFpp(e), vp * Math.max(1, q)), secoes, custos, totais, pagamento, anexos,
  };
}
async function imprimirFichas(lista, master) {
  const w = abrirJanelaFpp(alerta);
  if (!w) return;
  const docs = [];
  for (const f of lista) {
    let anexos = [];
    if (f.id) {
      const l = await fetch(`/api/fpp/${f.id}/anexos`, { cache: "no-store" }).then((x) => x.json()).catch(() => []);
      anexos = (Array.isArray(l) ? l : []).filter((a) => /^image\//.test(a.mime || "") || /\.(png|jpe?g|gif|webp)$/i.test(a.nome || ""))
        .map((a) => ({ nome: a.nome, src: `${window.location.origin}/api/fpp/${f.id}/anexos?arquivo=${a.id}` }));
    }
    docs.push(docFpp(f, master, anexos));
  }
  imprimirFpps(w, docs);
}
const imprimirFicha = (f, master) => imprimirFichas([f], master);

/* ---------- Fichas salvas ---------- */
const COLS = [
  { k: "numero", label: "Nº", tipo: "num" },
  { k: "item", label: "Item", tipo: "txt" },
  { k: "nomeComercial", label: "Nome comercial", tipo: "txt" },
  { k: "clienteNome", label: "Cliente", tipo: "txt", cliente: true },
  { k: "negociacao", label: "Negociação", tipo: "txt" },
  { k: "qtde", label: "Qtde", tipo: "num", right: true },
  { k: "valorProposto", label: "Valor prop.", tipo: "num", right: true, master: true },
  { k: "margem", label: "Margem", tipo: "num", right: true, master: true },
  { k: "totalItem", label: "Valor total", tipo: "num", right: true, master: true },
  { k: "createdAt", label: "Data", tipo: "data" },
];

// guias da aba Salvas: cada uma agrupa as FPPs em cards
const GUIAS_FPP = [
  { k: "todas", label: "Todas", Ico: Layers },
  { k: "negociacao", label: "Negociação", Ico: Handshake, chave: (f) => f.negociacao || "SEM NEGOCIAÇÃO" },
  { k: "cliente", label: "Cliente", Ico: Users, chave: (f) => (f.grupoNome ? `GRUPO ${f.grupoNome}` : f.clienteNome || "SEM CLIENTE") },   // v1052 — empresas do mesmo grupo num card só
  { k: "peca", label: "Peça", Ico: Shirt, chave: (f) => f.item || "SEM PEÇA" },
];
// números gerenciais: valor total = preço × qtde; margem de contribuição = (preço − custo final) × qtde
const valorFpp = (f) => Number(f.totalItem) || (Number(f.valorProposto) || 0) * (Number(f.qtde) || 0);
const mcFpp = (f) => (f.valorProposto != null && f.custoFinal != null ? (Number(f.valorProposto) - Number(f.custoFinal)) * (Number(f.qtde) || 0) : 0);
// CMV = todos os custos exceto o imposto: custo de produção + custo financeiro
const cmvFpp = (f) => {
  const q = Number(f.qtde) || 0;
  if (f.custoProducao != null) return (Number(f.custoProducao) + (Number(f.resultados?.opFin) || 0)) * q;
  return (Number(f.custoFinal) || 0) * q;
};
// volta para a operação da FPP inteira: calculado das entradas da ficha com os parâmetros atuais × quantidade
let PARAMS_VOLTA = null;
function voltaFpp(f) {
  const tipo = f.tipo || "MALHA";
  const v = calcVolta(PARAMS_VOLTA, tipo, { ...(f.entradas || {}), item: f.entradas?.item || f.item, qtde: f.entradas?.qtde ?? f.qtde }, f.overrides || {});
  const q = Number(f.qtde) || 0;
  if (!v) return null;
  const o = {}; for (const [k] of AREAS_VOLTA) o[k] = (Number(v[k]) || 0) * q;
  o.total = (Number(v.total) || 0) * q;
  return o;
}
function somaFpps(l) {
  const t = { n: l.length, valor: 0, pecas: 0, mc: 0, cmv: 0, volta: { total: 0 }, semVolta: 0 };
  for (const [k] of AREAS_VOLTA) t.volta[k] = 0;
  for (const f of l) {
    t.valor += valorFpp(f); t.pecas += Number(f.qtde) || 0; t.mc += mcFpp(f); t.cmv += cmvFpp(f);
    const v = voltaFpp(f);
    if (v) for (const k of Object.keys(t.volta)) t.volta[k] += v[k] || 0;
  }
  t.mcPct = t.valor ? t.mc / t.valor : 0;
  t.cmvPct = t.valor ? t.cmv / t.valor : 0;
  t.mcPeca = t.pecas ? t.mc / t.pecas : 0;
  t.precoMedio = t.pecas ? t.valor / t.pecas : 0;
  t.mcPecaPct = t.precoMedio ? t.mcPeca / t.precoMedio : 0;
  return t;
}
const corMc = (p) => (p >= 0.3 ? C.green : p >= 0.16 ? C.yellow : C.red);
const nPt = (n) => (Number(n) || 0).toLocaleString("pt-BR");
function KpiFpp({ rotulo, valor, sub, cor }) {
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <div className="text-xs font-semibold" style={{ color: C.sub }}>{rotulo}</div>
      <div className="text-xl font-bold mt-1" style={{ color: cor || C.navy }}>{valor}</div>
      {sub && <div className="text-xs mt-0.5" style={{ color: C.sub }}>{sub}</div>}
    </div>
  );
}
const guiaFpp = (k) => GUIAS_FPP.find((g) => g.k === k);

// v294 — ficha com parâmetros alterados (para análises futuras)
const paramsAlterados = (f) => !!(f?.entradas?.paramsAlterados || (f?.overrides && Object.keys(f.overrides).length));
function AlertaParams() {
  return <span title="Parâmetros alterados nesta ficha" className="inline-flex items-center justify-center rounded-full text-[10px] font-bold ml-1.5 align-middle" style={{ width: 16, height: 16, background: C.red, color: "#fff" }}>!</span>;
}
function FichasSalvas({ master, onEditar, onClonar, voltarRef, onItemPadrao }) {
  const [lista, setLista] = useState(null);
  const [, setPv] = useState(0);
  useEffect(() => { fetch("/api/fpp/params").then((r) => r.json()).then((p) => { PARAMS_VOLTA = p; setPv((x) => x + 1); }).catch(() => {}); }, []);
  // v513 — guia, card aberto, busca e ordem ficam salvos na sessão: editar uma FPP e voltar devolve ao mesmo lugar
  const nav0 = useMemo(() => ssLer("ce_fpp_nav", {}), []);
  const [sort, setSort] = useState(nav0.sort || { campo: "createdAt", dir: "desc" });
  const [guia, setGuia] = useState(nav0.guia || "todas");
  const [filtro, setFiltro] = useState(nav0.filtro || null);          // { guia, valor } — card aberto
  const [clonando, setClonando] = useState(null);
  const [busca, setBusca] = useState(nav0.busca || "");
  // v1618 — dentro do card de um cliente: negociação aberta (cards do cliente → negociação → lista) · cards ou lista (chave seletora)
  const [sub, setSub] = useState(nav0.sub || null);
  const [modo, setModo] = useState(nav0.modo || "cards");
  useEffect(() => { ssGravar("ce_fpp_nav", { sort, guia, filtro, busca, sub, modo }); }, [sort, guia, filtro, busca, sub, modo]);
  const voltar = () => { if (sub) setSub(null); else { setFiltro(null); setBusca(""); } };
  if (voltarRef) voltarRef.current = () => { if (filtro || sub) { voltar(); return true; } return false; };
  const [destaque, setDestaque] = useState(null);   // v513 — FPP que acabou de ser editada: rola até ela e pisca
  const rolou = useRef(false);
  const editar = (f) => { ssGravar("ce_fpp_ultima", f.id); onEditar && onEditar(f); };
  const [sel, setSel] = useState(() => new Set());
  const [aberta, setAberta] = useState(null);
  const [proposta, setProposta] = useState(null);
  const [imprimindo, setImprimindo] = useState(false);
  const [gruposAbertos, setGruposAbertos] = useState(() => new Set());   // v968 — grupos de cores abertos na lista

  function carregar() { fetch("/api/fpp").then((r) => r.json()).then((d) => setLista(Array.isArray(d) ? d : [])).catch(() => setLista([]));
    // v1617 — FPPs que são item padrão do cliente: selo na lista
    fetch("/api/itens-padrao", { cache: "no-store" }).then((r) => r.json()).then((l) => { const m = {}; for (const i of Array.isArray(l) ? l : []) if (i.fppId) (m[i.fppId] ||= []).push(i.codigoPadrao || i.nomeInterno); setPadroes(m); }).catch(() => {}); }
  const [padroes, setPadroes] = useState({});
  useEffect(carregar, []);
  // v520 — negociações com proposta já enviada ao CRM
  const [crmNeg, setCrmNeg] = useState({});
  const [propNeg, setPropNeg] = useState(null);   // negociação da proposta aberta (só a da negociação inteira)
  const carregarCrm = () => fetch("/api/fpp/negociacoes?crm=1").then((r) => r.json()).then((d) => setCrmNeg(d && typeof d === "object" && !Array.isArray(d) ? d : {})).catch(() => {});
  useEffect(() => { carregarCrm(); }, []);
  useEffect(() => {
    if (!lista || rolou.current) return;
    rolou.current = true;
    const id = ssLer("ce_fpp_ultima", null);
    if (!id) return;
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-fpp="${id}"]`);
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      setDestaque(id); setTimeout(() => setDestaque(null), 2500);
    });
  }, [lista]);

  async function excluir(id) {
    if (!(await confirmar("Excluir esta ficha?"))) return;
    await fetch(`/api/fpp/${id}`, { method: "DELETE" });
    setAberta(null); setSel((s) => { const n = new Set(s); n.delete(id); return n; }); carregar();
  }

  function ordenar(campo, tipo) {
    setSort((s) => {
      if (s.campo === campo) return { campo, dir: s.dir === "asc" ? "desc" : "asc" };
      return { campo, dir: tipo === "data" ? "desc" : "asc" }; // data começa recente->antigo
    });
  }

  if (!lista) return <div className="text-sm" style={{ color: C.sub }}>Carregando…</div>;

  const q = busca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  async function clonar(f) {
    if (!onClonar) return;
    setClonando(f.id);
    await onClonar(f);
    setClonando(null);
  }
  // v1230 — busca abrangente: sem acento, cada palavra pode estar em qualquer campo (inclusive os detalhes da ficha: artigo, cor, aplicações, obs.)
  // v1618 — a busca filtra as FPPs e os cards continuam (só os cards com FPPs que casam); a lista aparece ao abrir o card
  let base = lista;
  if (q) {
    const norm = (x) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const palavras = q.split(/\s+/).filter(Boolean);
    const textoDe = (o, prof = 0) => (o == null || prof > 4 ? "" : typeof o === "object" ? Object.values(o).map((v) => textoDe(v, prof + 1)).join(" ") : String(o).length > 300 ? "" : String(o));   // ignora imagens/base64
    base = lista.filter((f) => {
      const alvo = norm([textoDe(f.entradas), f.observacao, f.obs, f.status, f.tipo, f.grupoNome,
        fmtFpp(f.numero), f.item, f.nomeComercial, f.clienteNome, f.grupoNome ? `grupo ${f.grupoNome}` : "", f.negociacao, f.qtde,   // v1052 — buscar o grupo traz as FPPs de todas as empresas dele
        f.condicaoPagamento, f.leadTime, f.criadoPorNome,
        f.valorProposto != null ? brl(f.valorProposto) : "",
        f.margem != null ? pct(f.margem) : "",
        f.createdAt ? new Date(f.createdAt).toLocaleDateString("pt-BR") : "",
      ].map((x) => String(x ?? "")).join(" "));
      return palavras.every((w) => alvo.includes(w));
    });
  }
  const g = guiaFpp(guia);
  const chaveNeg = guiaFpp("negociacao").chave;
  // nível: sem card aberto → cards da guia · card de cliente aberto → cards das negociações dele · senão → lista
  let dados = filtro ? base.filter((f) => guiaFpp(filtro.guia).chave(f) === filtro.valor) : base;
  if (filtro?.guia === "cliente" && sub) dados = dados.filter((f) => chaveNeg(f) === sub);
  const cardGuia = !filtro ? (g.chave ? guia : null) : filtro.guia === "cliente" && !sub ? "negociacao" : null;
  const podeCards = !!cardGuia;
  const cards = podeCards && modo === "cards" ? Object.values(dados.reduce((acc, f) => {
    const k = guiaFpp(cardGuia).chave(f);
    const c = (acc[k] ||= { valor: k, n: 0, total: 0, qtd: 0, mc: 0, cmv: 0, volta: 0, ultima: null, clientes: new Set(), pecas: new Set(), negs: new Set() });
    c.n++; c.total += valorFpp(f); c.qtd += Number(f.qtde) || 0; c.mc += mcFpp(f); c.cmv += cmvFpp(f); c.volta += voltaFpp(f)?.total || 0;
    if (!c.ultima || f.createdAt > c.ultima) c.ultima = f.createdAt;
    if (f.clienteNome) c.clientes.add(f.clienteNome); if (f.item) c.pecas.add(f.item); if (f.negociacao) c.negs.add(f.negociacao);
    return acc;
  }, {})).sort((a, b) => (a.ultima < b.ultima ? 1 : -1)) : null;
  const abrirCard = (valor) => { if (!filtro) { setFiltro({ guia, valor }); setSub(null); } else setSub(valor); setBusca(""); };
  const negAtual = filtro?.guia === "negociacao" ? filtro.valor : filtro?.guia === "cliente" ? sub : null;   // negociação aberta (direto ou dentro do cliente)
  const col = COLS.find((c) => c.k === sort.campo) || COLS[COLS.length - 1];
  dados = [...dados].sort((a, b) => {
    let x = a[sort.campo], y = b[sort.campo];
    if (col.tipo === "num") { x = x == null ? -Infinity : Number(x); y = y == null ? -Infinity : Number(y); }
    else if (col.tipo === "data") { x = new Date(x).getTime(); y = new Date(y).getTime(); }
    else { x = String(x || "").toLowerCase(); y = String(y || "").toLowerCase(); }
    if (x < y) return sort.dir === "asc" ? -1 : 1;
    if (x > y) return sort.dir === "asc" ? 1 : -1;
    return 0;
  });

  const selecionadas = lista.filter((f) => sel.has(f.id));
  const cols = COLS.filter((c) => !c.master || master);
  // v968 — FPPs da mesma variação de cores: aparece a principal (preta); a seta abre as demais
  const gruposCor = new Map();
  for (const f of dados) { const g = f.entradas?.grupoCores; if (g) { if (!gruposCor.has(g)) gruposCor.set(g, []); gruposCor.get(g).push(f); } }
  const principalDe = (arr) => arr.find((x) => x.entradas?.corPrincipal) || arr.find((x) => ehPreto(x.entradas?.artigoDet?.cor)) || arr[0];
  const linhas = []; const gVistos = new Set();
  for (const f of dados) {
    const g = f.entradas?.grupoCores; const arr = g && gruposCor.get(g);
    if (!arr || arr.length < 2) { linhas.push({ f }); continue; }
    if (gVistos.has(g)) continue;
    gVistos.add(g);
    const p0 = principalDe(arr);
    linhas.push({ f: p0, grupo: g, n: arr.length - 1 });
    if (gruposAbertos.has(g)) for (const x of arr) if (x !== p0) linhas.push({ f: x, filho: true });
  }
  const abrirGrupo = (g) => setGruposAbertos((s) => { const n = new Set(s); n.has(g) ? n.delete(g) : n.add(g); return n; });

  function toggle(id) { setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; }); }

  function gerarPropostaSelecionadas() {
    if (selecionadas.length === 0) return;
    const nomes = [...new Set(selecionadas.map((f) => f.clienteNome || "—"))];
    if (nomes.length > 1) { alerta("Selecione FPPs de um mesmo cliente para gerar a proposta."); return; }
    setProposta(selecionadas);
  }

  async function imprimirSelecionadas() {
    if (!selecionadas.length) return;
    setImprimindo(true);
    await imprimirFichas(selecionadas, master);   // v692 — um documento, uma FPP por página
    setImprimindo(false);
  }

  return (
    <div>
      <div className="flex items-center mb-5 flex-wrap gap-3">   {/* v920 — busca no canto esquerdo · v516 — mais espaço entre voltar, proposta e as guias */}
        <div className="text-sm flex items-center gap-4 flex-wrap" style={{ color: C.sub }}>
          {filtro ? (
            <button onClick={voltar} className="flex items-center gap-1" style={{ color: "#001E41" }}>
              <ChevronRight size={14} style={{ transform: "rotate(180deg)" }} /> Voltar · {guiaFpp(filtro.guia).label}: <b>{filtro.valor}</b>{sub ? <> › Negociação: <b>{sub}</b></> : null} · {cards ? `${cards.length} negociação(ões) · ` : ""}{dados.length} ficha(s){q ? " (busca)" : ""}
            </button>
          ) : null}
          {cards && filtro ? null : filtro && dados.length > 0 && negAtual && crmNeg[negAtual]?.url ? (
            <span className="inline-flex items-center gap-2 flex-wrap">   {/* v520 — negociação com proposta enviada */}
              <a href={crmNeg[negAtual].url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{ background: C.greenSoft, color: C.green, border: `1px solid ${C.green}55` }} title={crmNeg[negAtual].em ? `Enviada em ${new Date(crmNeg[negAtual].em).toLocaleString("pt-BR")}` : ""}>
                <ExternalLink size={13} /> Proposta gerada · acompanhar no CRM
              </a>
              <button onClick={() => { setProposta(dados); setPropNeg(negAtual || null); }} className="text-[11px] underline" style={{ color: C.sub }} title="Gera e envia outra proposta desta negociação">gerar outra</button>
            </span>
          ) : filtro && dados.length > 0 ? (
            <button onClick={() => { setProposta(dados); setPropNeg(negAtual || null); }} className="ce-bt ce-bt-p inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: C.accent }}>
              <Send size={13} /> Proposta {negAtual ? "da negociação inteira" : `de todas (${dados.length})`}
            </button>
          ) : cards ? `${cards.length} ${g.label.toLowerCase()}(s) · ${q ? `${dados.length} de ` : ""}${lista.length} ficha(s)` : `${q ? dados.length + " de " : ""}${lista.length} ficha(s)`}
        </div>
        {negAtual && !cards && <ObsNegociacao key={negAtual} nome={negAtual} />}
        <div className="flex items-center gap-2" style={{ order: -1 }}>
          <div className="relative">
            <Search size={14} style={{ color: C.sub, position: "absolute", left: 8, top: 9 }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar em todas as FPPs…"
              className="pl-7 pr-2 py-1.5 rounded-md text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text, width: 240 }} />
          </div>
          {selecionadas.length > 0 && (
            <>
              <button onClick={imprimirSelecionadas} disabled={imprimindo} title="Gera um PDF com as FPPs selecionadas (uma por página)"
                className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}`, opacity: imprimindo ? 0.6 : 1 }}>
                <Printer size={13} /> {imprimindo ? "Gerando…" : `Imprimir FPPs (${selecionadas.length})`}
              </button>
              <button onClick={gerarPropostaSelecionadas} className="ce-bt ce-bt-p px-3 py-1.5 rounded-md text-xs font-semibold" style={{ background: C.accent, color: "#fff" }}>
                Gerar proposta ({selecionadas.length})
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex gap-1 mb-3" style={{ borderBottom: `1px solid ${C.line}` }}>
        {GUIAS_FPP.map((x) => (
          <button key={x.k} onClick={() => { setGuia(x.k); setFiltro(null); setSub(null); }} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium"
            style={{ color: guia === x.k ? C.accent : C.sub, borderBottom: `2px solid ${guia === x.k ? C.accent : "transparent"}`, marginBottom: -1 }}><x.Ico size={15} /> {x.label}</button>
        ))}
        {podeCards && (   /* v1618 — chave seletora da visualização */
          <div className="ml-auto mb-1 self-center inline-flex rounded-lg p-0.5 text-xs font-semibold" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
            {[["cards", "Cards", Layers], ["lista", "Lista", FileText]].map(([k, t, Ico]) => (
              <button key={k} onClick={() => setModo(k)} className="flex items-center gap-1 px-3 py-1 rounded-md"
                style={{ background: modo === k ? "#fff" : "transparent", color: modo === k ? C.accent : C.sub, boxShadow: modo === k ? "0 1px 2px rgba(0,0,0,.08)" : "none" }}><Ico size={13} /> {t}</button>
            ))}
          </div>
        )}
      </div>
      {(() => {
        const t = somaFpps(dados);
        // dados gerenciais completos só dentro de uma negociação; nas demais visões, só nº de FPPs e MC média por peça
        const completo = !!negAtual && !cards;
        const mcPeca = <KpiFpp rotulo="MC média por peça" valor={<>{brl(t.mcPeca)} <span className="text-sm">· {pct(t.mcPecaPct)}</span></>} cor={corMc(t.mcPecaPct)} />;
        if (!completo) return (
          <div className="grid gap-3 mb-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 220px))" }}>
            <KpiFpp rotulo="FPPs" valor={nPt(t.n)} sub={filtro ? filtro.valor : q ? "encontradas na busca" : "todas as salvas"} />
            {master && mcPeca}
          </div>
        );
        const etapas = AREAS_VOLTA.filter(([k]) => t.volta[k] > 0);
        return (
          <div className="mb-4">
            <div className="grid gap-3 mb-3" style={{ gridTemplateColumns: `repeat(${master ? 6 : 2}, minmax(0, 1fr))` }}>
              <KpiFpp rotulo="FPPs" valor={nPt(t.n)} sub={negAtual} />
              <KpiFpp rotulo="Peças" valor={nPt(t.pecas)} />
              {master && <KpiFpp rotulo="Valor total" valor={brl(t.valor)} sub={`preço médio ${brl(t.precoMedio)}/peça`} />}
              {master && <KpiFpp rotulo="CMV total" valor={brl(t.cmv)} sub={`${pct(t.cmvPct)} do valor · sem imposto`} />}
              {master && <KpiFpp rotulo="Margem de contribuição" valor={brl(t.mc)} sub={`${pct(t.mcPct)} do valor`} cor={corMc(t.mcPct)} />}
              {master && <KpiFpp rotulo="MC média por peça" valor={brl(t.mcPeca)} sub={`${pct(t.mcPecaPct)} do preço`} cor={corMc(t.mcPecaPct)} />}
            </div>
            {master && (
              <div className="rounded-xl p-4 flex flex-wrap items-stretch gap-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
                <div className="pr-4" style={{ borderRight: `1px solid ${C.line}`, minWidth: 190 }}>
                  <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: C.sub }}>Volta para a operação</div>
                  <div className="text-2xl font-bold mt-1" style={{ color: C.accent }}>{brl(t.volta.total)}</div>
                  <div className="text-xs" style={{ color: C.sub }}>{t.pecas ? `${brl(t.volta.total / t.pecas)} por peça` : ""}</div>
                </div>
                <div className="flex-1 grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
                  {etapas.map(([k, l]) => (
                    <div key={k} className="rounded-lg px-3 py-2" style={{ background: C.panel2 }}>
                      <div className="text-[11px] leading-tight" style={{ color: C.sub }}>{l.replace("Personalização · ", "Personalização ").replace(" (reembolso de consumo)", "").replace(" (facção interna)", "")}</div>
                      <div className="text-sm font-bold mt-0.5" style={{ color: C.navy }}>{brl(t.volta[k])}</div>
                      <div className="text-[10px]" style={{ color: C.sub }}>{t.pecas ? `${brl(t.volta[k] / t.pecas)}/peça` : ""}</div>
                    </div>
                  ))}
                  {!etapas.length && <div className="text-xs self-center" style={{ color: C.sub }}>Nada volta para a operação nestas FPPs.</div>}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {cards && (
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
          {cards.map((c) => (
            <button key={c.valor} onClick={() => abrirCard(c.valor)} className="text-left rounded-xl p-4 transition-shadow hover:shadow-lg"
              style={{ background: C.panel, border: `1px solid ${C.line}` }}>
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="text-sm font-bold" style={{ color: C.navy }}>{c.valor}</div>
                <span className="flex flex-col items-end gap-1">
                  <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ background: C.accentSoft, color: C.accent }}>{c.n} FPP(s)</span>
                  {cardGuia === "negociacao" && crmNeg[c.valor]?.url && <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ background: C.greenSoft, color: C.green }}>Proposta no CRM</span>}
                </span>
              </div>
              {master && cardGuia !== "negociacao" && (
                <div className="text-xs mb-2"><div style={{ color: C.sub }}>MC média por peça</div>
                  <div className="font-bold text-sm" style={{ color: corMc(c.total ? c.mc / c.total : 0) }}>{brl(c.qtd ? c.mc / c.qtd : 0)} · {pct(c.total ? c.mc / c.total : 0)}</div></div>
              )}
              {master && cardGuia === "negociacao" && (
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs mb-2">
                  <div><div style={{ color: C.sub }}>Valor total</div><div className="font-bold text-sm" style={{ color: C.navy }}>{brl(c.total)}</div></div>
                  <div><div style={{ color: C.sub }}>Peças</div><div className="font-bold text-sm" style={{ color: C.navy }}>{nPt(c.qtd)}</div></div>
                  <div><div style={{ color: C.sub }}>Margem de contrib.</div><div className="font-bold text-sm" style={{ color: corMc(c.total ? c.mc / c.total : 0) }}>{brl(c.mc)}</div></div>
                  <div><div style={{ color: C.sub }}>MC %</div><div className="font-bold text-sm" style={{ color: corMc(c.total ? c.mc / c.total : 0) }}>{pct(c.total ? c.mc / c.total : 0)}</div></div>
                  <div><div style={{ color: C.sub }}>CMV total</div><div className="font-bold text-sm" style={{ color: C.navy }}>{brl(c.cmv)}</div></div>
                  <div><div style={{ color: C.sub }}>MC média/peça</div><div className="font-bold text-sm" style={{ color: corMc(c.total ? c.mc / c.total : 0) }}>{brl(c.qtd ? c.mc / c.qtd : 0)} · {pct(c.total ? c.mc / c.total : 0)}</div></div>
                  <div className="col-span-2"><div style={{ color: C.sub }}>Volta para a operação</div><div className="font-bold text-sm" style={{ color: C.accent }}>{brl(c.volta)}</div></div>
                </div>
              )}
              {!master && <div className="text-xs mb-2" style={{ color: C.sub }}>{nPt(c.qtd)} peça(s)</div>}
              <div className="text-[11px] pt-2 flex flex-wrap gap-x-3" style={{ color: C.sub, borderTop: `1px solid ${C.line}` }}>
                {cardGuia !== "cliente" && c.clientes.size > 0 && <span>{c.clientes.size} cliente(s)</span>}
                {cardGuia !== "peca" && c.pecas.size > 0 && <span>{c.pecas.size} peça(s) diferentes</span>}
                {cardGuia !== "negociacao" && c.negs.size > 0 && <span>{c.negs.size} negociação(ões)</span>}
                <span>Última: {c.ultima ? new Date(c.ultima).toLocaleDateString("pt-BR") : "—"}</span>
              </div>
            </button>
          ))}
          {cards.length === 0 && <div className="text-sm" style={{ color: C.sub }}>Nada encontrado.</div>}
        </div>
      )}

      {!cards && <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-xl overflow-auto">
        <table className="w-full text-sm">
          <thead>
            <tr style={{ background: C.panel2, color: C.sub }} className="text-center text-xs uppercase tracking-wide"   /* v666 — títulos e conteúdo centralizados */>
              <th className="px-2 py-2 w-8"></th>
              {cols.map((c) => (
                <th key={c.k} onClick={() => ordenar(c.k, c.tipo)} className="px-3 py-2 font-medium cursor-pointer select-none text-center">
                  {c.label}{sort.campo === c.k ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}
                </th>
              ))}
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ f, grupo, n, filho }) => (
              <tr key={f.id} data-fpp={f.id} style={{ borderTop: `1px solid ${C.line}`, background: destaque === f.id ? C.accentSoft : filho ? C.panel2 : undefined, transition: "background .6s" }}>
                <td className="px-2 py-2 whitespace-nowrap">
                  {/* v977 — caixa de seleção sempre na mesma posição; a seta das variações de cor vem depois */}
                  <span className="inline-flex items-center gap-1">
                    <input type="checkbox" checked={sel.has(f.id)} onChange={() => toggle(f.id)} />
                    <span style={{ width: 34, display: "inline-flex", alignItems: "center" }}>
                      {grupo ? (
                        <button onClick={() => abrirGrupo(grupo)} title={`${n} outra(s) cor(es) desta FPP`} className="inline-flex items-center text-[10px] font-semibold rounded px-0.5" style={{ color: "#001E41" }}>
                          {gruposAbertos.has(grupo) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}+{n}
                        </button>
                      ) : filho ? <span style={{ color: C.sub, paddingLeft: 4 }}>↳</span> : null}
                    </span>
                  </span>
                </td>
                {cols.map((c) => {
                  let v = f[c.k];
                  if (c.k === "createdAt") v = new Date(v).toLocaleDateString("pt-BR");
                  else if (c.k === "numero") return <td key={c.k} className="px-3 py-2 font-bold tabular-nums whitespace-nowrap text-center" style={{ color: C.navy, cursor: "pointer" }} onClick={() => editar(f)}>{fmtFpp(v)}{padroes[f.id] && <span title={`Item padrão do cliente: ${padroes[f.id].join(", ")}`} className="ml-1.5 inline-flex align-middle"><Star size={14} fill={C.accent} style={{ color: C.accent }} /></span>}</td>;
                  else if (c.k === "totalItem") return <td key={c.k} className="px-3 py-2 text-center font-semibold whitespace-nowrap" style={{ color: C.navy, cursor: "pointer" }} onClick={() => editar(f)}>{brl(valorFpp(f))}</td>;
                  else if (c.k === "valorProposto") v = v != null ? brl(v) : "—";
                  else if (c.k === "margem") v = v != null ? pct(v) : "—";
                  else v = v ?? "—";
                  if (c.cliente) return <td key={c.k} className="px-3 py-2 text-center whitespace-nowrap"><button onClick={() => { setGuia("cliente"); setFiltro({ guia: "cliente", valor: guiaFpp("cliente").chave(f) }); }} className="font-medium" style={{ color: "#001E41" }}>{typeof v === "string" ? sc(v) : v}</button></td>;
                  if (typeof v === "string" && /[A-ZÀ-Ý]{3}/.test(v) && !/^R\$/.test(v)) v = sc(v);   // v414
                  return <td key={c.k} className="px-3 py-2 text-center whitespace-nowrap" style={{ color: c.k === "item" ? C.text : C.sub, cursor: "pointer" }} onClick={() => editar(f)}>{v}</td>;   // v976 — uma linha só
                })}
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  <button onClick={() => imprimirFicha(f, master)} title="Imprimir FPP (PDF)" className="p-1 rounded mr-1" style={{ color: C.text }}><Printer size={15} /></button>
                  <button onClick={() => setProposta([f])} title="Gerar proposta" className="p-1 rounded mr-1" style={{ color: "#001E41" }}><FileText size={15} /></button>
                  <button onClick={() => clonar(f)} disabled={clonando === f.id} title="Clonar FPP (abre a cópia para edição)" className="p-1 rounded mr-1" style={{ color: C.blue, opacity: clonando === f.id ? 0.5 : 1 }}><Copy size={15} /></button>
                  {onItemPadrao && <button onClick={() => onItemPadrao(f)} title={padroes[f.id] ? `Item padrão do cliente: ${padroes[f.id].join(", ")} (abrir)` : "Tornar item padrão do cliente"} className="p-1 rounded mr-1" style={{ color: "#001E41" }}><Star size={15} fill={padroes[f.id] ? C.accent : "none"} /></button>}
                  <button onClick={() => excluir(f.id)} title="Excluir" className="p-1 rounded" style={{ color: "#E5484D" }}><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
            {dados.length === 0 && <tr><td colSpan={cols.length + 2} className="px-3 py-4 text-center" style={{ color: C.sub }}>Nenhuma ficha.</td></tr>}
          </tbody>
        </table>
      </div>}

      {aberta && <FichaDetalhe f={aberta} master={master} onClose={() => setAberta(null)} onProposta={() => { setProposta([aberta]); setAberta(null); }} />}
      {proposta && <ProposalModal fichas={proposta} onClose={() => { setProposta(null); setPropNeg(null); }}
        negociacao={propNeg} onEnviado={carregarCrm} />}
    </div>
  );
}

function FichaDetalhe({ f, master, onClose, onProposta }) {
  const r = f.resultados || {};
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-lg w-full max-w-md" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="text-sm font-bold" style={{ color: C.navy }}>{f.numero ? `FPP ${fmtFpp(f.numero)} · ` : ""}{f.nomeComercial || f.item}{f.negociacao ? ` · ${f.negociacao}` : ""}{paramsAlterados(f) && <AlertaParams />}</div>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-4 text-sm space-y-1.5">
          <Lin l="Item (peça)" v={f.item} />
          <Lin l="Cliente" v={f.clienteNome || "—"} />
          <Lin l="Quantidade" v={f.qtde ?? "—"} />
          <Lin l="Cond. pagamento" v={f.condicaoPagamento || "—"} />
          <Lin l="Lead time" v={f.leadTime != null ? f.leadTime + " dias" : "—"} />
          <div style={{ borderTop: `1px solid ${C.line}` }} className="my-2" />
          {master ? (
            <>
              <Lin l="Custo de produção" v={r.custoProducao != null ? brl(r.custoProducao) : "—"} />
              <Lin l="Operação financeira" v={r.opFin != null ? brl(r.opFin) : "—"} />
              <Lin l="Custo final" v={f.custoFinal != null ? brl(f.custoFinal) : "—"} forte />
              <Lin l="ROIC" v={r.roic != null ? pct(r.roic) : "—"} />
              <Lin l="Margem" v={f.margem != null ? pct(f.margem) : "—"} />
              <Lin l="Valor proposto" v={f.valorProposto != null ? brl(f.valorProposto) : "—"} forte />
              <Lin l="Total do item" v={f.totalItem != null ? brl(f.totalItem) : "—"} forte cor={C.accent} />
            </>
          ) : <div className="text-xs" style={{ color: C.sub }}>Valores visíveis só para o financeiro.</div>}
          <div style={{ borderTop: `1px solid ${C.line}` }} className="my-2" />
          <div className="text-xs" style={{ color: C.sub }}>Criada por {f.criadoPorNome || "—"} em {new Date(f.createdAt).toLocaleString("pt-BR")}</div>
          <div className="flex gap-2 mt-2">
            <button onClick={() => imprimirFicha(f, master)} className="flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold" style={{ background: C.panel2, color: C.text, border: `1px solid ${C.line}` }}>
              <Printer size={15} /> Imprimir FPP
            </button>
            <button onClick={onProposta} className="ce-bt ce-bt-p flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>
              <FileText size={15} /> Gerar proposta
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* Proposta no padrão Meridian/CRM a partir de uma ou várias FPPs (mesmo cliente) */
/* monta a linha de detalhes do item (faixa, personalização) a partir da FPP */
function detalhesItem(f) {
  const e = f.entradas || {};
  const parts = [];
  if (e.faixa && e.faixa !== "SEM FAIXA") parts.push([e.faixa, e.faixaTipo, faixaPedeCor(e.faixaTipo) ? e.faixaCor : ""].filter(Boolean).join(" · "));
  for (const [tec, lbl] of [["silk", "SILK"], ["bordado", "BORDADO"], ["sublimacao", "SUBLIMAÇÃO"]]) {
    const p = e[tec] || {};
    const pos = POS.filter(([k]) => Number(p[k]) > 0).map(([, l]) => l);
    if (pos.length) parts.push(`${lbl} ${pos.join(" / ")}`);
  }
  // v272 — aplicações novas agrupadas por método
  const porMet = {};
  for (const a of Array.isArray(e.personalizacoes) ? e.personalizacoes : []) (porMet[a.metodo] ||= []).push(`${nomeLocal(a.local).toUpperCase()}${a.metodo === "SILK" ? ` ${a.cores || 1}C` : ""}`);
  for (const [m, l] of Object.entries(porMet)) parts.push(`${nomeMetodo(m).toUpperCase()} ${l.join(" / ")}`);
  return parts.join(" · ");
}

// texto de um campo que pode variar por item: igual em todos → só o valor; diferente → "ITEM: valor · ITEM: valor"
function porItem(fichas, valor) {
  const vs = fichas.map(valor);
  const unicos = [...new Set(vs.filter(Boolean))];
  if (unicos.length <= 1) return unicos[0] || "";
  return fichas.map((f, i) => (vs[i] ? `${f.nomeComercial || f.item}: ${vs[i]}` : null)).filter(Boolean).join(" · ");
}
const leadTxt = (f) => (Number(f.leadTime) > 0 ? `${Number(f.leadTime)} DIAS` : "");

// v1207 — observações da negociação: notas livres, salvas sozinhas enquanto digita
function ObsNegociacao({ nome }) {
  const uid = () => { try { return JSON.parse(localStorage.getItem("ce_user") || "null")?.id || null; } catch { return null; } };
  const [texto, setTexto] = useState(null), [st, setSt] = useState(""), [info, setInfo] = useState(null);
  const tm = useRef(null), ult = useRef("");
  useEffect(() => {
    fetch(`/api/negociacao/obs?nome=${encodeURIComponent(nome)}`).then((r) => r.json()).then((x) => { setTexto(x.texto || ""); ult.current = x.texto || ""; setInfo(x.em ? x : null); }).catch(() => setTexto(""));
  }, [nome]);
  const salvar = async (t) => {
    if (t === ult.current) return;
    setSt("salvando…");
    const r = await fetch("/api/negociacao/obs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: uid(), nome, texto: t }) }).then((x) => x.json()).catch(() => ({ error: true }));
    if (r.error) return setSt("não salvou — tente de novo");
    ult.current = t; setSt("salvo"); setInfo({ por: r.por, em: r.em });
  };
  const mudar = (t) => { setTexto(t); setSt("…"); clearTimeout(tm.current); tm.current = setTimeout(() => salvar(t), 900); };
  useEffect(() => () => clearTimeout(tm.current), []);
  if (texto === null) return null;
  return (
    <div style={{ order: 3, width: "100%" }} className="mt-1">
      <div className="flex items-center gap-2 text-xs mb-1" style={{ color: C.sub }}>
        <b style={{ color: C.text }}>Observações da negociação</b>
        <span>{st === "salvo" || (!st && info) ? `salvo${info?.em ? ` · ${new Date(info.em).toLocaleString("pt-BR").slice(0, 17)}` : ""}${info?.por ? ` · ${info.por}` : ""}` : st}</span>
      </div>
      <textarea value={texto} onChange={(e) => mudar(e.target.value)} onBlur={() => { clearTimeout(tm.current); salvar(texto); }} rows={Math.min(8, Math.max(2, texto.split("\n").length + 1))}
        placeholder="Notas da negociação: combinados com o cliente, prazos, pendências… (salva sozinho)"
        className="w-full px-3 py-2 rounded-lg text-sm outline-none" style={{ background: "#FFFDF5", border: `1px solid ${C.line}`, color: C.text, resize: "vertical" }} />
    </div>
  );
}

function ProposalModal({ fichas, onClose, negociacao, onEnviado }) {   // v520 — negociacao: proposta da negociação inteira
  const clientes = [...new Set(fichas.map((f) => f.clienteNome).filter(Boolean))];
  const [cliente, setCliente] = useState(clientes[0] || "—");
  const hoje = new Date().toLocaleDateString("pt-BR");
  const negs = [...new Set(fichas.map((f) => f.negociacao).filter(Boolean))];
  const [condicoes, setCondicoes] = useState(() => porItem(fichas, (f) => f.condicaoPagamento));
  const [prazo, setPrazo] = useState(() => {
    const t = porItem(fichas, leadTxt);
    if (!t) return "";
    return t.includes(":") ? `APÓS APROVAÇÃO — ${t}` : `${t} APÓS APROVAÇÃO`;
  });
  const leadMax = Math.max(0, ...fichas.map((f) => Number(f.leadTime) || 0));

  const [meta, setMeta] = useState(null);
  const [ownerId, setOwnerId] = useState("");
  const [stage, setStage] = useState("proposta");
  const [titulo, setTitulo] = useState(`Proposta ${clientes[0] || ""}${negs.length === 1 ? ` · ${negs[0]}` : ""} · ${hoje}`);
  const [enviando, setEnviando] = useState(false);
  const [res, setRes] = useState(null);

  useEffect(() => {
    fetch("/api/crm/meta").then((r) => r.json()).then((d) => {
      setMeta(d);
      if (d.users) {
        const igor = d.users.find((u) => /igor/i.test(u.full_name || "") || /igor/i.test(u.login || ""));
        setOwnerId(igor ? igor.id : d.users[0]?.id || "");
      }
      if (d.stages && d.stages.includes("proposta")) setStage("proposta");
    }).catch(() => setMeta({ error: true }));
  }, []);

  const [items, setItems] = useState(() => fichas.map((f) => ({
    description: f.nomeComercial || f.item,
    details: detalhesItem(f),
    qty: f.qtde || 0,
    unit_price_cents: Math.round((f.valorProposto || 0) * 100),
  })));
  const setItem = (i, k, v) => setItems((arr) => arr.map((it, j) => j === i ? { ...it, [k]: v } : it));
  const totalGeral = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.unit_price_cents) || 0), 0) / 100;

  async function enviarCrm() {
    if (!ownerId) { setRes({ erro: "Selecione o dono da proposta." }); return; }
    setEnviando(true); setRes(null);
    const r = await fetch("/api/crm/proposta", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clienteNome: cliente, ownerId, stage, title: titulo, paymentTerms: condicoes || null, deliveryTerms: prazo || null, leadTimeDias: leadMax || null,
        notes: [negs.length ? `NEGOCIAÇÃO ${negs.join(", ")}` : "", `FPP ${fichas.map((f) => fmtFpp(f.numero)).join(", ")}`].filter(Boolean).join(" · "),
        items, negociacao: negociacao || null,
      }),
    });
    const d = await r.json().catch(() => ({})); setEnviando(false);
    setRes(r.ok ? { ok: true, url: d.url, dealUrl: d.dealUrl } : { erro: d.error || "Falha ao enviar." });
    if (r.ok && d.url) window.open(d.url, "_blank", "noopener");   // v519 — abre a proposta criada (com os itens)
    if (r.ok) onEnviado?.(d);
  }

  // v848 — PDF da proposta no padrão do CRM: condições pelo pagamento lançado em cada FPP; anexos da FPP na página do item.
  //   Depois de gerar, pergunta se envia também ao CRM.
  const [validade, setValidade] = useState("15 DIAS");
  const [frete, setFrete] = useState("A combinar");
  const [gerando, setGerando] = useState("");
  function pagamentoDaProposta() {
    const grupos = new Map();
    fichas.forEach((f, i) => {
      const it = items[i] || {};
      const tot = ((Number(it.unit_price_cents) || 0) * (Number(it.qty) || 0)) / 100;
      const pag = pagamentoFpp(f.entradas || { condPagamento: f.condicaoPagamento });
      const fr = fracoesPag(pag, tot || 1);
      const texto = textoPagFpp(pag, tot || 1);
      const g = grupos.get(texto) || { texto, nomes: [], total: 0, fr };
      g.nomes.push(it.description || f.nomeComercial || f.item); g.total += tot; grupos.set(texto, g);
    });
    return [...grupos.values()].map((g) => ({
      texto: g.texto, itens: g.nomes.join(", "),
      linhas: linhasPagProposta(g.fr, g.total),
    }));
  }
  async function imprimir() {
    setGerando("Gerando…");
    try {
      await gerarPropostaPdf({
        cliente,
        itens: items.map((it, i) => ({ n: i + 1, fppId: fichas[i]?.id, nome: it.description, det: it.details, qtd: Number(it.qty) || 0,
          unit: (Number(it.unit_price_cents) || 0) / 100, total: ((Number(it.unit_price_cents) || 0) * (Number(it.qty) || 0)) / 100, lead: leadTxt(fichas[i] || {}) })),
        pagamento: pagamentoDaProposta(), prazo, validade, frete,
        rodape: `FPP ${fichas.map((f) => fmtFpp(f.numero)).join(", ")}`,   // v852 — sem o nome da negociação
      }, setGerando);
    } catch (e) { setGerando(""); return alerta(e.message || "Não foi possível gerar a proposta."); }
    setGerando("");
    if (!meta?.error && ownerId && !res?.ok && (await confirmar("Proposta gerada. Deseja enviar esta proposta também ao CRM?"))) enviarCrm();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-lg w-full max-w-2xl" style={{ background: C.panel, border: `1px solid ${C.line}` }}>   {/* v518 — mais larga: valores não vazam a borda */}
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="text-sm font-bold" style={{ color: C.navy }}>Proposta · {cliente} · {fichas.length} item(ns)</div>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-4">
          <div className="space-y-2 mb-3">
            {items.map((it, i) => (
              <div key={i} className="rounded-md p-2" style={{ border: `1px solid ${C.line}` }}>
                <div className="flex gap-2 items-center flex-wrap">
                  <input value={it.description} onChange={(e) => setItem(i, "description", e.target.value)} className="flex-1 min-w-0 px-2 py-1 rounded text-sm font-medium" title={it.description} style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
                  <span className="text-xs whitespace-nowrap" style={{ color: C.sub }}>{fmtFpp(fichas[i]?.numero)} · {nPt(it.qty)} ×</span>
                  <span className="text-sm font-medium whitespace-nowrap" style={{ color: C.text }}>{brl((it.unit_price_cents || 0) / 100)}</span>
                  <span className="text-sm font-bold whitespace-nowrap ml-auto" style={{ color: C.navy }}>= {brl(((it.unit_price_cents || 0) * (Number(it.qty) || 0)) / 100)}</span>
                </div>
                <input value={it.details || ""} placeholder="Detalhes (tecido · cor · faixa · personalização…)" onChange={(e) => setItem(i, "details", e.target.value)} className="w-full mt-1 px-2 py-1 rounded text-xs" style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.sub }} />
              </div>
            ))}
          </div>
          <div className="text-sm font-bold mb-3" style={{ color: C.text }}>Total geral: {brl(totalGeral)}</div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mb-3">
            <div className="md:col-span-3">
              <div className="text-xs mb-1" style={{ color: C.sub }}>Título da proposta</div>
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
            </div>
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>Dono (CRM)</div>
              <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }}>
                {(meta?.users || []).map((u) => <option key={u.id} value={u.id}>{u.full_name || u.login}</option>)}
              </select>
            </div>
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>Etapa do funil</div>
              <select value={stage} onChange={(e) => setStage(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }}>
                {(meta?.stages || ["proposta"]).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>Cliente</div>
              {clientes.length > 1 ? (
                <select value={cliente} onChange={(e) => setCliente(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.yellow}`, color: C.text }}>
                  {clientes.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              ) : <div className="px-2 py-1.5 rounded text-sm truncate" style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text }}>{cliente}</div>}
            </div>
            <div className="md:col-span-3">
              <div className="text-xs mb-1" style={{ color: C.sub }}>Condição de pagamento</div>
              <input value={condicoes} onChange={(e) => setCondicoes(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
            </div>
            <div className="md:col-span-3">
              <div className="text-xs mb-1" style={{ color: C.sub }}>Prazo de entrega (lead time)</div>
              <input value={prazo} onChange={(e) => setPrazo(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
            </div>
            <div className="md:col-span-2">
              <div className="text-xs mb-1" style={{ color: C.sub }}>Orçamento válido por</div>
              <input value={validade} onChange={(e) => setValidade(e.target.value.toUpperCase())} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
            </div>
            <div>
              <div className="text-xs mb-1" style={{ color: C.sub }}>Frete</div>
              <input value={frete} onChange={(e) => setFrete(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
            </div>
            {clientes.length > 1 && <div className="md:col-span-3 text-xs" style={{ color: C.yellow }}>As FPPs têm {clientes.length} clientes diferentes — a proposta sai para o cliente escolhido.</div>}
          </div>

          <div className="flex justify-end gap-2">
            <button onClick={imprimir} disabled={!!gerando} className="flex items-center gap-2 px-3 py-2 rounded-md text-sm font-semibold" style={{ background: C.panel, color: C.text, border: `1px solid ${C.line}`, opacity: gerando ? 0.6 : 1 }}>
              <FileText size={15} /> {gerando || "PDF / impressão"}
            </button>
            <button onClick={enviarCrm} disabled={enviando || !ownerId} className="ce-bt ce-bt-p flex items-center gap-2 px-3 py-2 rounded-md text-sm font-semibold" style={{ background: C.accent, color: "#fff", opacity: enviando ? 0.6 : 1 }}>
              <Send size={15} /> {enviando ? "Enviando…" : "Enviar ao CRM"}
            </button>
          </div>
          {res?.ok && <div className="text-xs mt-2 text-right" style={{ color: C.green }}>
            Proposta criada no CRM ✓ {res.url && <a href={res.url} target="_blank" rel="noreferrer" style={{ color: C.accent, textDecoration: "underline" }}>abrir a proposta</a>}{res.dealUrl && <> · <a href={res.dealUrl} target="_blank" rel="noreferrer" style={{ color: C.accent, textDecoration: "underline" }}>abrir o negócio</a></>}
            <div className="text-[11px] mt-0.5" style={{ color: C.sub }}>No CRM, abra a proposta pela lista do negócio — o botão PROPOSTA de lá cria uma nova em branco.</div>
          </div>}
          {res?.erro && <div className="text-xs mt-2 text-right" style={{ color: "#E5484D" }}>{res.erro}</div>}
          {meta?.error && <div className="text-xs mt-1 text-right" style={{ color: C.sub }}>CRM indisponível — só PDF disponível.</div>}
        </div>
      </div>
    </div>
  );
}

/* ---------- pequenos componentes ---------- */
// v272 — lista de aplicações de personalização da FPP
// v517 — campo de arte/tela/programa: ao sair do campo com valor novo, pede confirmação de que é o valor TOTAL de arte (rateado pela qtde)
function ArteInput({ value, onChange, qtde, rotulo = "arte", className, style, title }) {
  const ini = useRef(value);
  async function sair() {
    const antes = ini.current;
    if (String(value ?? "") === String(antes ?? "") || !(num(value) > 0)) return;
    const q = Math.max(1, Number(qtde) || 1);
    const ok = await confirmar(`Confirma que ${brl(num(value))} é de fato o valor de ${rotulo}?\n\nEle é o valor TOTAL do pedido e será dividido pela quantidade total (${q} peça${q > 1 ? "s" : ""}) = ${brl(num(value) / q)} por peça.${!(Number(qtde) > 0) ? "\n\nAtenção: a qtde da ficha ainda não foi preenchida." : ""}`, { titulo: "Confirmar valor de arte" });
    if (!ok) { onChange(antes ?? ""); return; }
    ini.current = value;
  }
  return <input value={value || ""} onFocus={() => { ini.current = value; }} onChange={(e) => onChange(e.target.value)} onBlur={sair} inputMode="decimal" className={className} style={style} title={title} />;
}

let _artesDtf = null;   // v1062 — artes de DTF com o custo (Análises operacionais › DTF)
function PersAplicacoes({ lista, onChange, params, qtde, item, fppId, user, subT }) {
  const pc = silkPorCorDe(params);
  const [artesDtf, setArtesDtf] = useState(_artesDtf || []);
  useEffect(() => { if (!_artesDtf && user?.id && lista.some((a) => a.metodo === "DTF")) fetch(`/api/producao/custoImpressao?u=${user.id}&artes=DTF`).then((r) => r.json()).then((x) => { _artesDtf = x.artes || []; setArtesDtf(_artesDtf); }).catch(() => {}); }, [lista.some((a) => a.metodo === "DTF")]);
  const locais = locaisDaPeca(item);   // v693 — calça: laterais e bolsos
  const novoUid = () => Math.random().toString(36).slice(2, 10);
  const add = () => onChange([...lista, { uid: novoUid(), metodo: "SILK", local: locais[0][0], cores: 1, valor: "", interno: true }]);
  // v806 — toda aplicação tem uid (os arquivos da estampa se ligam a ele)
  useEffect(() => { if (lista.some((a) => !a.uid)) onChange(lista.map((a) => (a.uid ? a : { ...a, uid: novoUid() }))); }, [lista]);
  const mud = (i, k, v) => onChange(lista.map((a, j) => {
    if (j !== i) return a;
    const n = { ...a, [k]: v };
    if (k === "pcm") n.papel = num(v) > 0 ? String(Math.round((1 / num(v)) * 1e6) / 1e6) : "";   // v1041 — digitado em peças/metro; as contas seguem em m/peça (papel = 1 ÷ pç/m)
    if (k === "metodo") {
      n.interno = (METODOS_PERS.find((x) => x[0] === v) || [])[2] ?? false;
      if (v !== "SUBLIMACAO") { delete n.corteSub; delete n.corteLaser; delete n.calandra; delete n.calandraValor; delete n.fixacao; if (n.local === "TOTAL") n.local = locais[0][0]; }
      else n.corteSub = n.corteSub || "";   // v659 — pergunta: corte interno ou laser
    }
    return n;
  }));
  const sel = { background: "#fff", border: `1px solid ${C.line}`, color: C.text };
  return (
    <div>
      {/* v414 — grade fixa (colunas alinhadas entre as aplicações); lixeira fora do bloco cinza */}
      {lista.map((a, i) => {
        const temArte = a.metodo === "SILK" || a.metodo === "DTF" || a.metodo === "BORDADO";
        // v588 — linha centralizada: rótulos na mesma altura, controles com 34px, rateio do programa dentro do campo (não empurra a linha)
        const lbl = (t, el) => <label className="block min-w-0"><div className="text-[11px] mb-1 truncate" style={{ color: C.sub }}>{t}</div><div className="flex items-center" style={{ height: 34 }}>{el}</div></label>;
        const rateio = num(a.arte) > 0 ? num(a.arte) / Math.max(1, qtde || 1) : 0;
        return (
          <div key={a.uid || i} className="mb-2">
          <div className="flex items-center gap-2">
            <div className="flex-1 grid gap-4 items-center px-4 py-3 rounded-lg fpp-g2" style={{ background: C.panel2, gridTemplateColumns: "minmax(120px,1.3fr) minmax(120px,1.3fr) minmax(100px,1fr) minmax(130px,1.1fr) minmax(110px,1fr) auto" }}>
              {/* v659 — método primeiro; sublimação tem o local "Total" */}
              {lbl("Método", <select value={a.metodo} onChange={(e) => mud(i, "metodo", e.target.value)} className="w-full h-full px-2 rounded text-sm" style={sel}>
                {METODOS_PERS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>)}
              {lbl("Local", <select value={a.local} onChange={(e) => mud(i, "local", e.target.value)} className="w-full h-full px-2 rounded text-sm" style={sel}>
                {(() => { const ls = a.metodo === "SUBLIMACAO" ? [LOCAL_TOTAL, ...locais] : a.metodo === "SILK" ? [...locais, LOCAL_ETIQUETA] : locais; return (ls.some((x) => x[0] === a.local) ? ls : [...ls, [a.local, nomeLocal(a.local)]]).map(([k, n]) => <option key={k} value={k}>{n}</option>); })()}
              </select>)}
              {a.metodo === "SILK"
                ? lbl("Cores", <select value={a.cores || 1} onChange={(e) => mud(i, "cores", Number(e.target.value))} className="w-full h-full px-2 rounded text-sm" style={sel}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n} cor{n > 1 ? "es" : ""}</option>)}
                  </select>)
                : a.metodo === "SUBLIMACAO"   // v922 — papel + R$/peça · v1041 — papel digitado em peças por metro
                  ? lbl("Papel (pç/m)", <div className="flex gap-1 w-full h-full">
                      <input value={a.pcm ?? (num(a.papel) > 0 ? pcmTxt(1 / num(a.papel)) : "")} onChange={(e) => mud(i, "pcm", e.target.value)} inputMode="decimal" placeholder={a.local === "TOTAL" ? "pç/m" : papelSubPadrao(a.local, params) > 0 ? pcmTxt(1 / papelSubPadrao(a.local, params)) : "pç/m"}
                        title={a.local === "TOTAL" ? "Total: quantas peças saem em 1 metro de papel (o mesmo metro de malha)" : "Peças por metro de papel neste local (vazio = padrão do banco de dados)"}
                        className="w-full min-w-0 h-full px-2 rounded text-sm" style={{ ...sel, borderColor: a.local === "TOTAL" && !(num(a.papel) > 0) ? C.accent : C.line }} />
                    </div>)
                : a.metodo === "DTF"   // v1062 — arte de DTF da lista (custo das Análises operacionais) ou "Outros" com o valor digitado
                  ? lbl("Arte DTF · R$/peça", <div className="flex gap-1 w-full h-full">
                      <select value={a.dtfArte || (a.valor ? "__outros" : "")} onChange={(e) => { const v = e.target.value; const x = artesDtf.find((y) => y.nome === v);
                          onChange(lista.map((b, j) => (j !== i ? b : v === "__outros" ? { ...b, dtfArte: null } : x ? { ...b, dtfArte: x.nome, valor: String(x.custo).replace(".", ","), ...(x.larguraCm ? { largura: String(x.larguraCm).replace(".", ",") } : {}), ...(x.alturaCm ? { altura: String(x.alturaCm).replace(".", ",") } : {}) }   /* v1613 — a estampa já vem com as medidas da arte (editável) */ : { ...b, dtfArte: null, valor: "" }))); }}
                        className={`${a.dtfArte ? "w-full" : "w-3/5"} min-w-0 h-full px-1 rounded text-xs`} style={sel} title="Artes de DTF com o custo por peça (Análises operacionais › DTF)">
                        <option value="">— arte —</option>
                        {artesDtf.map((x) => <option key={x.nome} value={x.nome}>{x.nome} · {brl(x.custo)}</option>)}
                        {a.dtfArte && !artesDtf.some((x) => x.nome === a.dtfArte) && <option value={a.dtfArte}>{a.dtfArte}</option>}
                        <option value="__outros">Outros (digitar valor)</option>
                      </select>
                      {!a.dtfArte && <input value={a.valor || ""} onChange={(e) => mud(i, "valor", e.target.value)} inputMode="decimal" placeholder="R$/pç" className="w-2/5 min-w-0 h-full px-2 rounded text-sm" style={sel} />}
                    </div>)
                : lbl(a.metodo === "BORDADO" ? "R$/aplicação" : "R$/peça", <input value={a.valor || ""} onChange={(e) => mud(i, "valor", e.target.value)} inputMode="decimal" className="w-full h-full px-2 rounded text-sm" style={sel} />)}
              {temArte
                ? lbl(`${a.metodo === "BORDADO" ? "Programa" : "Arte / tela"} (R$ total)`, <div className="relative w-full h-full">
                    <ArteInput value={a.arte || ""} onChange={(v) => mud(i, "arte", v)} qtde={qtde} rotulo={a.metodo === "BORDADO" ? "programa de bordado" : "arte / tela"} className="w-full h-full px-2 rounded text-sm" style={{ ...sel, paddingRight: rateio > 0 ? 92 : undefined }}
                      title={`Sempre terceirizado · rateado ÷ ${qtde || 1} peça(s)`} />
                    {rateio > 0 && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] pointer-events-none whitespace-nowrap" style={{ color: C.sub }}>+{brl(rateio)}/pç</span>}
                  </div>)
                : a.metodo === "SUBLIMACAO"   // v987 — corte (interno/laser) e calandragem num card flutuante; aqui só o total terceirizado
                  ? lbl("Corte · fixação", <TercSub a={a} mud={(k, v) => mud(i, k, v)} sel={sel} params={params} />)
                  : <div />}
              {lbl("Valor/peça", <div className="text-sm font-semibold whitespace-nowrap" style={{ color: C.text }} title={a.metodo === "SILK" ? `${a.cores || 1} × ${brl(pc)}` : undefined}>{brl(valorAplicacao(a, params))}{a.metodo === "SILK" && <span className="text-[11px] font-normal" style={{ color: C.sub }}> ({a.cores || 1}×)</span>}</div>)}
              {lbl("Origem", <SeletorOrigem interno={!!a.interno} onChange={(v) => mud(i, "interno", v)} />)}
            </div>
            <button type="button" onClick={() => onChange(lista.filter((_, j) => j !== i))} className="p-1.5 rounded shrink-0" style={{ color: C.sub }} title="Remover"><Trash2 size={15} /></button>
          </div>
          {/* v922 — sublimação: papel e consumo de malha */}
          {a.metodo === "SUBLIMACAO" && <div className="text-[11px] mt-1 ml-1" style={{ color: C.sub }}>
            {papelSubDe(a, params) > 0 ? <>Papel {pcmTxt(1 / papelSubDe(a, params))} pç/m = {String(Math.round(papelSubDe(a, params) * 1000) / 1000).replace(".", ",")} m/peça{papelUsado(a) ? (papelPrecoDe(params) > 0 ? ` × ${brl(papelPrecoDe(params))}/m = ${brl(papelSubDe(a, params) * papelPrecoDe(params))}/pç` : " · sem R$/m do papel no banco de dados") : ""}</> : <span style={{ color: C.accent }}>Informe o papel (peças por metro){a.local === "TOTAL" ? "" : " ou cadastre o padrão do local no banco de dados"}.</span>}
            {a.local === "TOTAL" && subT && (subT.falta === "RENDIMENTO"
              ? <span style={{ color: "#E5484D" }}> · preencha o rendimento da malha (m/kg) no + do artigo: é dele que sai o consumo de malha</span>
              : subT.rendCons > 0 ? <> · malha = {String(subT.papel).replace(".", ",")} m ÷ {String(subT.rendM).replace(".", ",")} m/kg = <b style={{ color: C.text }}>{(subT.papel / subT.rendM).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg/peça</b> ({subT.rendCons.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} peças/kg)</> : null)}
          </div>}
          {/* v806 — silk, DTF e bordado: medidas da estampa e arquivos de detalhe (vão para o pedido ao indexar a FPP) */}
          {temArte && a.uid && <EstampaFpp a={a} mud={(k, v) => mud(i, k, v)} fppId={fppId} user={user} />}
          </div>
        );
      })}
      <button type="button" onClick={add} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.accent}`, color: C.accent, background: "#fff" }}>
        <Plus size={13} /> Aplicação
      </button>
    </div>
  );
}

// v987 — sublimação: corte (interno ou a laser) e calandragem. A linha mostra o total terceirizado; o clique abre o card para editar.
function TercSub({ a, mud, sel, params }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    document.addEventListener("mousedown", fora); return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);
  const fx = fixacaoDe(a), laser = a.corteSub === "LASER" ? num(a.corteLaser) : 0, cal = calandraDe(a), tot = laser + cal, pr = prensagemDe(a, params);
  const pend = !a.corteSub || (a.corteSub === "LASER" && !(num(a.corteLaser) > 0)) || (fx === "CALANDRA" && !(num(a.calandraValor) > 0));
  const resumo = [a.corteSub === "LASER" ? "laser" : a.corteSub === "INTERNO" ? "corte interno" : null, fx === "CALANDRA" ? "calandra" : fx === "PRENSA" ? `prensa ${brl(pr)}` : null].filter(Boolean).join(" + ");
  return (
    <div className="relative w-full h-full" ref={ref}>
      <button type="button" onClick={() => setAberto((x) => !x)} className="w-full h-full px-2 rounded text-sm text-left flex items-center justify-between gap-1" style={{ ...sel, borderColor: pend ? C.accent : C.line }}
        title="Corte (interno ou a laser) e calandragem — clique para editar">
        <span className="truncate">{!a.corteSub ? "Interno ou laser?" : tot > 0 ? <><b>{brl(tot)}</b><span className="text-[11px]" style={{ color: C.sub }}> terc.</span></> : "Interno"}</span>
        <Pencil size={12} style={{ color: C.sub, flexShrink: 0 }} />
      </button>
      {resumo && <div className="absolute left-0 -bottom-4 text-[10px] whitespace-nowrap" style={{ color: C.sub }}>{resumo}</div>}
      {aberto && (
        <div className="absolute z-30 right-0 top-full mt-1 w-72 rounded-lg p-3 space-y-3 shadow-lg" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
          <div>
            <div className="text-[11px] mb-1" style={{ color: C.sub }}>Corte</div>
            <div className="flex gap-1" style={{ height: 32 }}>
              <select value={a.corteSub || ""} onChange={(e) => mud("corteSub", e.target.value)} className="h-full px-1 rounded text-sm" style={{ ...sel, width: a.corteSub === "LASER" ? 90 : "100%", borderColor: a.corteSub ? C.line : C.accent }}>
                <option value="" disabled>Interno ou laser?</option><option value="INTERNO">Interno</option><option value="LASER">Laser</option>
              </select>
              {a.corteSub === "LASER" && <input value={a.corteLaser || ""} onChange={(e) => mud("corteLaser", e.target.value)} inputMode="decimal" placeholder="R$/peça" autoFocus
                title="Substitui o corte da ficha; corte a laser é terceirizado (não volta para a fábrica)" className="flex-1 min-w-0 h-full px-2 rounded text-sm" style={{ ...sel, borderColor: num(a.corteLaser) > 0 ? C.line : C.accent }} />}
            </div>
          </div>
          <div>
            <div className="text-[11px] mb-1" style={{ color: C.sub }}>Fixação</div>
            <div className="flex gap-1" style={{ height: 32 }}>
              <select value={fx} onChange={(e) => mud("fixacao", e.target.value)} className="h-full px-1 rounded text-sm" style={{ ...sel, width: fx === "CALANDRA" ? 150 : "100%" }}>
                <option value="">Sem fixação</option><option value="CALANDRA">Calandragem (terc.)</option><option value="PRENSA">Prensagem interna</option>
              </select>
              {fx === "CALANDRA" && <input value={a.calandraValor || ""} onChange={(e) => mud("calandraValor", e.target.value)} inputMode="decimal" placeholder="R$/peça"
                className="flex-1 min-w-0 h-full px-2 rounded text-sm" style={{ ...sel, borderColor: num(a.calandraValor) > 0 ? C.line : C.accent }} />}
            </div>
            {fx === "PRENSA" && <div className="text-[11px] mt-1" style={{ color: C.sub }}>Prensagem interna: {brl(pr)}/peça (banco de dados · volta para a operação)</div>}
          </div>
          <div className="text-[11px] pt-2 flex justify-between" style={{ borderTop: `1px solid ${C.line}`, color: C.sub }}>
            <span>Terceirização (corte + calandragem)</span><b style={{ color: C.text }}>{brl(tot)}/pç</b>
          </div>
          <div className="text-[10px] leading-tight" style={{ color: C.sub }}>Corte interno usa o corte normal da peça (ficha); a laser substitui o corte da ficha. Calandragem e prensagem somam no valor da personalização.</div>
        </div>
      )}
    </div>
  );
}

// v806 — estampa da FPP: largura × altura (cm), detalhes e arquivos. Antes de salvar a FPP os arquivos ficam guardados e sobem ao salvar.
const _pendEstampa = {};   // uid → arquivos ainda sem FPP salva (sobrevive a re-render)
function EstampaFpp({ a, mud, fppId, user }) {
  const [l, setL] = useState([]);
  const [pend, setPend] = useState(_pendEstampa[a.uid] || []);
  const [sobre, setSobre] = useState(false);
  const quem = `${user?.nome || ""} ${user?.sobrenome || ""}`.trim().toUpperCase();
  const ler = () => (fppId ? fetch(`/api/fpp/${fppId}/anexos?aplicacao=${a.uid}`, { cache: "no-store" }).then((r) => r.json()).then((d) => setL(Array.isArray(d) ? d : [])).catch(() => {}) : setL([]));
  const b64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result)); fr.readAsDataURL(file); });
  const subir = async (arqs) => {
    for (const x of arqs) { const r = await fetch(`/api/fpp/${fppId}/anexos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...x, quem, aplicacao: a.uid }) }); if (!r.ok) { const j = await r.json().catch(() => ({})); alerta(`${x.nome}: ${j.error || "erro ao enviar"}`); } }
    ler();
  };
  useEffect(() => { ler(); }, [fppId, a.uid]);
  useEffect(() => { if (fppId && pend.length) { const p = pend; setPend([]); delete _pendEstampa[a.uid]; subir(p); } }, [fppId]);
  const adicionar = async (files) => {
    const arqs = [];
    for (const x of [...(files || [])]) { if (x.size > 20 * 1048576) { alerta(`${x.name}: maior que 20 MB.`); continue; } arqs.push({ nome: x.name, mime: x.type || null, base64: await b64(x) }); }
    if (!arqs.length) return;
    if (fppId) subir(arqs); else setPend((p) => { const n = [...p, ...arqs]; _pendEstampa[a.uid] = n; return n; });
  };
  const tirar = async (x) => { if (!(await confirmar(`Excluir o arquivo ${x.nome}?`))) return; await fetch(`/api/fpp/${fppId}/anexos?anexo=${x.id}`, { method: "DELETE" }); ler(); };
  const tirarPend = (k) => setPend((p) => { const n = p.filter((_, j) => j !== k); _pendEstampa[a.uid] = n; return n; });
  const sel = { background: "#fff", border: `1px solid ${C.line}`, color: C.text };
  const med = (k) => <input value={a[k] || ""} onChange={(e) => mud(k, e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder="cm" className="w-16 px-2 py-1 rounded text-sm text-center" style={{ ...sel, borderColor: a[k] ? C.line : C.accent }} />;
  const chip = (nome, onX, href) => <span className="inline-flex items-center gap-1 max-w-[220px] pl-2 pr-1 py-0.5 rounded-full text-[11px]" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }}>
    <Paperclip size={10} className="shrink-0" style={{ color: C.sub }} />{href ? <a href={href} target="_blank" rel="noreferrer" className="truncate" title={nome}>{nome}</a> : <span className="truncate" title={nome}>{nome}</span>}
    <button type="button" onClick={onX} className="shrink-0" style={{ color: C.red }}><X size={11} /></button></span>;
  return (
    <div className="ml-4 mr-9 mt-1 px-4 py-2.5 rounded-b-lg flex flex-wrap items-center gap-3" style={{ background: "#EEF3FB", borderLeft: "3px solid #001E41" }}>
      <span className="text-xs font-semibold" style={{ color: "#001E41" }}>Estampa</span>
      <span className="flex items-center gap-1 text-xs" style={{ color: C.sub }}>Largura {med("largura")} × Altura {med("altura")} cm</span>
      <input value={a.obsArte || ""} onChange={(e) => mud("obsArte", e.target.value.toUpperCase())} placeholder="detalhes (Pantone, posição…)" className="flex-1 min-w-[180px] px-2 py-1 rounded text-sm" style={sel} />
      <label className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer" style={{ border: `1.5px dashed ${sobre ? "#001E41" : C.accent}`, color: "#001E41", background: sobre ? "#fff" : C.accentSoft }}
        onDragOver={(e) => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); setSobre(true); } }} onDragLeave={() => setSobre(false)}
        onDrop={(e) => { e.preventDefault(); setSobre(false); adicionar(e.dataTransfer?.files); }}>
        <Paperclip size={12} /> Arquivos da estampa{l.length + pend.length ? ` (${l.length + pend.length})` : ""}
        <input type="file" multiple className="hidden" onChange={(e) => { const fs = e.target.files; adicionar(fs).then(() => { e.target.value = ""; }); }} />
      </label>
      {(l.length > 0 || pend.length > 0) && <div className="w-full flex flex-wrap gap-1.5">
        {l.map((x) => <React.Fragment key={x.id}>{chip(x.nome, () => tirar(x), `/api/fpp/${fppId}/anexos?arquivo=${x.id}`)}</React.Fragment>)}
        {pend.map((x, k) => <React.Fragment key={`p${k}`}>{chip(`${x.nome} · sobe ao salvar`, () => tirarPend(k))}</React.Fragment>)}
      </div>}
    </div>
  );
}

/* v294 — seletor terceirizado (esquerda, laranja) ⇄ interno (direita, azul) */
// v693 — campo da produção com a chave compacta T/I (terceirizado ⇄ interno) ao lado do valor
function CampoProd({ label, lapis, interno, onOrigem, children }) {
  return (
    <div>
      <div className="text-xs mb-1 flex items-center gap-1" style={{ color: C.sub }}>{label}{lapis && <Pencil size={11} />}</div>
      <div className="flex items-center gap-1.5">{children}<ChaveTI interno={interno} onChange={onOrigem} /></div>
    </div>
  );
}
function ChaveTI({ interno, onChange }) {
  return (
    <div className="flex rounded-md overflow-hidden text-[11px] font-bold select-none" style={{ border: `1px solid ${C.line}`, height: 34 }}>
      {[[false, "T", "Terceirizado"], [true, "I", "Interno: o valor volta para a operação"]].map(([v, t, tt]) => (
        <button key={t} type="button" onClick={() => onChange(v)} title={tt} className="px-2"
          style={{ background: interno === v ? (v ? C.blue : C.accent) : "#fff", color: interno === v ? "#fff" : C.sub }}>{t}</button>
      ))}
    </div>
  );
}
function RefCampo({ grupo, chave, campo, pget, over, setOver, modo }) {
  const path = `${grupo}:${chave}:${campo}`;
  const base = pget(grupo, chave, campo);
  const val = over[path] != null && over[path] !== "" ? over[path] : "";
  return modo
    ? <input value={val} placeholder={String(base)} onChange={(e) => setOver((s) => ({ ...s, [path]: e.target.value }))} inputMode="decimal"
        className="px-2 rounded text-sm" style={{ width: 90, height: 34, background: "#fff", border: `1px dashed ${C.accent}`, color: C.text }} />
    : <div className="px-2 rounded text-sm flex items-center tabular-nums" style={{ width: 90, height: 34, background: C.panel2, border: `1px solid ${C.line}`, color: C.text }}>{base ? brl(base) : "—"}</div>;
}
function SeletorOrigem({ interno, onChange }) {
  const cor = interno ? C.blue : C.accent;
  return (
    <div className="flex items-center gap-2 text-xs select-none" style={{ minHeight: 34 }}>
      <button type="button" onClick={() => onChange(false)} className="font-semibold" style={{ color: !interno ? C.accent : C.sub }}>Terceirizado</button>
      <button type="button" onClick={() => onChange(!interno)} title={interno ? "Interno: o valor volta para a operação" : "Terceirizado"}
        style={{ width: 44, height: 24, borderRadius: 12, background: cor, position: "relative", transition: "background .15s", flexShrink: 0 }}>
        <span style={{ position: "absolute", top: 3, left: interno ? 23 : 3, width: 18, height: 18, borderRadius: 9, background: "#fff", transition: "left .15s", boxShadow: "0 1px 2px rgba(0,0,0,.3)" }} />
      </button>
      <button type="button" onClick={() => onChange(true)} className="font-semibold" style={{ color: interno ? C.blue : C.sub }}>Interno</button>
    </div>
  );
}

/* v404 — nome do artigo + botão "+" com o detalhe (fornecedor, cor, código, largura; malha: rendimento e ramada/tubular).
   v405 — aviamentos também: fornecedor, cor, código, qtd por peça e observação (sempre em unidades; botão compra em grosa de 144).
   Preenchido, o artigo entra no cadastro de Artigos com origem FPP ao salvar a ficha. Campo vazio não distingue um artigo do outro. */
let _fornCache = null;
function resumoDet(d, categoria, botao) {
  return [d.fornecedorNome && sc(d.fornecedorNome), d.cor && sc(d.cor) + ((d.variantes || []).filter((v) => v?.cor).length ? ` +${(d.variantes || []).filter((v) => v?.cor).length} cor(es)` : ""), d.codigo, d.largura ? `${d.largura} m larg.` : null, d.gramatura ? `${d.gramatura} g/m²` : null,
    categoria === "MALHA" && d.rendimento ? `${d.rendimento} m/kg` : null, categoria === "MALHA" && d.tipoMalha ? d.tipoMalha : null,
    categoria === "AVIAMENTO" && !botao && d.qtdPeca && String(d.qtdPeca) !== "1" ? `${d.qtdPeca} un/peça` : null, d.obs ? `obs: ${String(d.obs).toLocaleLowerCase("pt-BR")}` : null].filter(Boolean);
}
function DetBotao({ det, categoria, nome, onDet, botao, titulo, semQtd }) {
  const [aberto, setAberto] = useState(false);
  const d = det || {};
  const resumo = resumoDet(d, categoria, botao);
  const cheio = categoria === "AVIAMENTO" ? !!(d.fornecedorId && d.cor) : !!(d.fornecedorId && d.cor && d.codigo && d.largura && (categoria !== "MALHA" || (d.rendimento && d.tipoMalha)));
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} title={titulo || "Fornecedor, cor, código e detalhes para compras"}
        className="px-2 rounded text-sm font-bold self-stretch" style={{ minWidth: 30, background: resumo.length ? (cheio ? C.greenSoft : C.accentSoft) : C.panel2, color: resumo.length ? (cheio ? C.green : C.accent) : C.sub, border: `1px solid ${resumo.length ? (cheio ? C.green : C.accent) : C.line}` }}>+</button>
      {aberto && <ArtigoDetModal nome={nome} det={d} categoria={categoria} botao={botao} semQtd={semQtd} onClose={() => setAberto(false)} onSalvar={(x) => { onDet(x); setAberto(false); }} />}
    </>
  );
}
function ResumoDet({ det, categoria, botao }) {
  const r = resumoDet(det || {}, categoria, botao);
  return r.length ? <div className="text-[11px] mt-0.5 truncate" style={{ color: C.sub }} title={r.join(" · ")}>{r.join(" · ")}</div> : null;
}
// v845 — artigo: ao digitar, busca os artigos já cadastrados no estoque e preenche nome, custo e detalhes (fornecedor, cor, código…);
//   sem correspondência → "Artigo novo". Enquanto não escolher um dos dois, o artigo fica pendente e a FPP não salva.
let _artCache = null, _artCacheEm = 0;
const semAcA = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const n4 = (v) => (v == null || v === "" ? "" : String(Number(v)).replace(".", ","));
function detDoArtigo(a) {
  const forn = a.fornecedor ? (a.fornecedor.nome || a.fornecedor.nomeFantasia || a.fornecedor.razaoSocial || "") : "";
  const d = { artigoId: a.id, fornecedorId: a.fornecedorId || "", fornecedorNome: forn, cor: a.cor || "", codigo: a.codigo || a.codigoFornecedor || "",
    largura: n4(a.largura), gramatura: n4(a.gramatura), rendimento: n4(a.rendimento), tipoMalha: a.tipoMalha || "", composicao: a.composicao || "" };   // v891 — #85
  for (const k of Object.keys(d)) if (d[k] === "" || d[k] == null) delete d[k];
  return d;
}
// v985 — specs que faltam no artigo escolhido (ex.: cadastrado pela NF, sem gramatura/rendimento) vêm do mesmo artigo
//   do mesmo fornecedor em outra cor ou da cartela (mesmo nome), preferindo o da cartela e a mesma cor
const SPECS_DET = ["largura", "gramatura", "rendimento", "tipoMalha", "composicao"];
function completarDet(d, arts) {
  if (!d || !Array.isArray(arts) || !arts.length) return d;
  const falta = SPECS_DET.filter((k) => d[k] == null || d[k] === "");
  if (!falta.length) return d;
  const a0 = d.artigoId ? arts.find((x) => x.id === d.artigoId) : null;
  const n0 = normBusca(a0?.nome || ""), f0 = a0?.fornecedorId ?? d.fornecedorId;
  const cands = arts.filter((x) => x.id !== d.artigoId && (a0 ? normBusca(x.nome) === n0 : false) && (f0 ? x.fornecedorId === f0 : true));
  if (a0) cands.unshift(a0);
  const ord = cands.sort((x, y) => (x === a0 ? -1 : y === a0 ? 1 : 0) || ((y.origem === "CARTELA") - (x.origem === "CARTELA")) || ((normBusca(y.cor) === normBusca(d.cor)) - (normBusca(x.cor) === normBusca(d.cor))));
  const n = { ...d };
  for (const k of falta) {
    const src = ord.find((x) => x[k] != null && x[k] !== "");
    if (src) n[k] = k === "tipoMalha" || k === "composicao" ? src[k] : n4(src[k]);
  }
  return n;
}
// v968 — busca inteligente de artigos: o texto digitado casa com nome, artigo interno, composição, código e FORNECEDOR
//   (ex.: "PV STAMP LITE"), por prefixo e com 1 letra de diferença nas palavras longas; os artigos do mesmo fornecedor/nome/composição
//   formam uma família (uma linha) com as cores em chips. Palavras que só casam com cores filtram os chips.
const normBusca = (s) => semAcA(s).replace(/(\b[A-Z])\.(?=[A-Z]\b)/g, "$1").replace(/[^A-Z0-9%]+/g, " ").trim();
const nomeFornA = (a) => (a.fornecedor ? (a.fornecedor.nome || a.fornecedor.nomeFantasia || a.fornecedor.razaoSocial || "") : "");
const famKey = (a) => `${a.fornecedorId || 0}|${normBusca(a.nome)}|${normBusca(a.composicao)}`;
function lev1(a, b) {   // distância de edição ≤ 1?
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
function casaTok(t, toks) {
  for (const h of toks) {
    if (h === t) return 3;
    if (h.startsWith(t)) return 2;
    if (t.length >= 4 && h.includes(t)) return 1.5;
    if (t.length >= 5 && h.length >= 5 && lev1(t, h)) return 1;
  }
  return 0;
}
const ehPreto = (cor) => /\b(PRETO|PRETA|BLACK|PT)\b/.test(semAcA(cor));
// "OFF WHITE (53717)" → "OFF WHITE" · "AZ 0145 AZUL" → "AZUL" · "5001 BRANCO" → "BRANCO" · só código → código
function corNome(cor) {
  const c0 = String(cor || "").toUpperCase().trim();
  if (!c0) return "";
  const c = c0.replace(/\(\s*[\dA-Z-]+\s*\)/g, " ").replace(/^([A-Z]{1,3}\s)?[\dA-Z]?\d{2,5}[A-Z]?\b\s*/, "").replace(/\s+/g, " ").trim();
  return c || c0;
}
// nome comercial termina sempre com a cor da matéria-prima principal: tira a cor anterior e põe a nova
function comCor(nome, corAnt, corNova) {
  let n = String(nome || "").toUpperCase().trim();
  for (const c of [corAnt, corNova].filter(Boolean).map(corNome)) {
    const re = new RegExp(`(\\s*[-·|]\\s*|\\s+)${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
    if (re.test(n)) n = n.replace(re, "").trim();
  }
  const cn = corNome(corNova);
  return cn ? (n ? `${n} ${cn}` : cn) : n;
}
// v1605 — tira do fim do nome as cores informadas (sem pôr nenhuma)
function semCor(nome, ...cores) {
  let n = String(nome || "").toUpperCase().trim();
  for (const c of [...cores, "SEM COR"].filter(Boolean).map(corNome).filter(Boolean)) {
    const re = new RegExp(`(\\s*[-·|]\\s*|\\s+)${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
    if (re.test(n)) n = n.replace(re, "").trim();
  }
  return n;
}
function buscarArtigos(arts, categoria, texto) {
  const q = normBusca(texto).split(" ").filter(Boolean);
  if (!q.length) return [];
  const fams = new Map();
  for (const a of arts) {
    if (a.categoria !== categoria) continue;
    const k = famKey(a);
    if (!fams.has(k)) fams.set(k, { k, base: a, membros: [] });
    fams.get(k).membros.push(a);
  }
  const res = [];
  for (const fm of fams.values()) {
    const a = fm.base;
    const toks = normBusca([a.nome, a.artigoInterno, a.codigoFornecedor, a.composicao, nomeFornA(a), a.fornecedor?.nomeFantasia, a.tipoMalha].join(" ")).split(" ").filter(Boolean);
    for (let i = 0, n = toks.length; i < n - 1; i++) toks.push(toks[i] + toks[i + 1]);   // "STAMPLITE", "ANTIPILLING"
    let score = 0, ok = 0; const tCor = [];
    for (const t of q) {
      const s = casaTok(t, toks);
      if (s) { score += s; ok++; continue; }
      if (fm.membros.some((m) => casaTok(t, normBusca([m.cor, m.codigo]).split(" ")))) { tCor.push(t); score += 1; ok++; }
    }
    if (ok < Math.max(1, Math.ceil(q.length * 0.6))) continue;
    let membros = fm.membros;
    if (tCor.length) { const f = membros.filter((m) => tCor.every((t) => casaTok(t, normBusca([m.cor, m.codigo]).split(" ")))); if (f.length) membros = f; }
    membros = [...membros].sort((x, y) => ordCor(x, y));
    res.push({ ...fm, membros, todos: fm.membros, score, todas: ok === q.length });
  }
  return res.sort((x, y) => (y.todas - x.todas) || (y.score - x.score) || String(x.base.nome).localeCompare(String(y.base.nome))).slice(0, 10);
}
const famDoDet = (arts, det) => { const a = det?.artigoId && arts.find((x) => x.id === det.artigoId); if (!a) return null; const k = famKey(a); return arts.filter((x) => famKey(x) === k); };

// v1105 — cor da ribana (gola/punho): as cores do artigo principal ou outra cor (cadastro novo, com fornecedor, código…)
function CorRibana({ artigoDet, det, onDet, rotulo = "Cor da ribana" }) {
  const [arts, setArts] = useState(_artCache || []);
  const [novo, setNovo] = useState(null);   // det inicial do cadastro de outra cor
  useEffect(() => { if (!_artCache || Date.now() - (_artCacheEm || 0) > 5 * 60e3) fetch("/api/artigos?estoque=1").then((r) => r.json()).then((l) => { _artCache = Array.isArray(l) ? l : []; _artCacheEm = Date.now(); setArts(_artCache); }).catch(() => {}); }, []);
  const fam = useMemo(() => [...(famDoDet(arts, artigoDet) || [])].filter((m) => m.cor).sort(ordCor), [arts, artigoDet]);
  const d = det || {};
  const atual = !d.cor ? "" : fam.find((m) => String(m.cor).toUpperCase() === String(d.cor).toUpperCase() && !d.corNova) ? `A:${fam.find((m) => String(m.cor).toUpperCase() === String(d.cor).toUpperCase()).id}` : "NOVA";
  const escolher = async (v) => {
    if (v === "") return onDet({});   // mesma cor da malha (sai da malha principal na compra)
    if (v === "OUTRA") {
      const cor = (await perguntar(`${rotulo} (cor que não existe no artigo principal):`, ""))?.trim().toUpperCase();
      if (cor) setNovo({ cor, corNova: true });
      return;
    }
    const m = fam.find((x) => `A:${x.id}` === v); if (!m) return;
    const { artigoId, ...dd } = detDoArtigo(m);   // a ribana é outro artigo: leva cor, fornecedor e código da cor escolhida
    onDet({ ...dd, ...(d.obs ? { obs: d.obs } : {}) });
  };
  return (
    <div className="mt-1">
      <div className="text-[11px] mb-0.5" style={{ color: C.sub }}>{rotulo}</div>
      <select value={atual} onChange={(e) => escolher(e.target.value)} className="w-full px-2 rounded text-xs" style={{ height: 28, background: "#fff", border: `1px solid ${C.line}`, color: C.text }}>
        <option value="">Mesma cor da malha</option>
        {fam.map((m) => <option key={m.id} value={`A:${m.id}`}>{m.cor}</option>)}
        {atual === "NOVA" && <option value="NOVA">{d.cor} (outra cor)</option>}
        <option value="OUTRA">+ Outra cor…</option>
      </select>
      {atual === "NOVA" && <button type="button" onClick={() => setNovo({ ...d })} className="text-[11px] underline decoration-dotted" style={{ color: "#001E41" }}>cadastro da cor {d.cor}{d.fornecedorId ? "" : " · falta fornecedor"}</button>}
      {novo && <ArtigoDetModal nome={`${rotulo.replace(/^Cor d[ao] /i, "").toUpperCase()} ${novo.cor || ""}`.trim()} det={novo} categoria="AVIAMENTO" onClose={() => setNovo(null)} onSalvar={(x) => { onDet({ ...x, corNova: true }); setNovo(null); }} />}
    </div>
  );
}

function ArtigoNomeDet({ label, nome, det, categoria, onNome, onDet, onPick, podeVariar }) {
  const [arts, setArts] = useState(_artCache || []);
  const [open, setOpen] = useState(false);
  const [variar, setVariar] = useState(null);   // v968 — membros da família para escolher as cores
  const [abertos, setAbertos] = useState({});
  // v985 — a lista do estoque é relida se tiver mais de 5 min (artigos novos da cartela aparecem sem recarregar a página)
  useEffect(() => { if (!_artCache || Date.now() - (_artCacheEm || 0) > 5 * 60e3) fetch("/api/artigos?estoque=1").then((r) => r.json()).then((l) => { _artCache = Array.isArray(l) ? l : []; _artCacheEm = Date.now(); setArts(_artCache); }).catch(() => {}); }, []);
  const lista = useMemo(() => buscarArtigos(arts, categoria, nome || ""), [arts, categoria, nome]);
  // v985 — artigo já escolhido sem gramatura/rendimento/largura: completa com o cadastro atual (cartela)
  useEffect(() => {
    if (!det?.artigoId || !arts.length) return;
    const n = completarDet(det, arts);
    if (SPECS_DET.some((k) => n[k] !== det[k])) onDet && onDet(n);
  }, [arts, det?.artigoId]);
  const pendente = !!det?.pendente;
  const custoDe = (a) => {
    const unOk = (categoria === "MALHA" && a.unidade === "KG") || (categoria !== "MALHA" && a.unidade === "M");
    return unOk && a.valorUnitario != null ? String(Number(a.valorUnitario).toFixed(2)).replace(".", ",") : null;
  };
  const escolher = (a, extra) => {
    const d = { ...completarDet(detDoArtigo(a), arts), ...(extra || {}) };
    if (onPick) onPick({ nome: a.nome, det: d, custo: custoDe(a) }); else { onNome(a.nome); onDet(d); }
    setOpen(false);
  };
  // v968 — variar cores: a principal é a preta (ou a primeira marcada); as demais viram FPPs ao salvar
  const confirmarVariar = (sel) => {
    const ord = [...sel].sort((x, y) => (ehPreto(y.cor) - ehPreto(x.cor)));
    if (!ord.length) return setVariar(null);
    const principal = ord[0];
    const outras = ord.slice(1).map((a) => ({ artigoId: a.id, cor: a.cor || "", det: completarDet(detDoArtigo(a), arts), custo: custoDe(a) }));
    escolher(principal, outras.length ? { variarCores: outras } : {});
    setVariar(null);
  };
  const novo = () => { const d = { ...(det || {}) }; delete d.pendente; delete d.artigoId; delete d.variarCores; d.novo = true; onDet(d); setOpen(false); };
  const digitar = (v) => {
    const d = { ...(det || {}) }; delete d.artigoId; delete d.novo; delete d.variarCores;
    if (v.trim()) d.pendente = true; else delete d.pendente;
    if (onPick) onPick({ nome: v, det: Object.keys(d).length ? d : null }); else { onNome(v); onDet(Object.keys(d).length ? d : null); }
    setOpen(true);
  };
  const vc = Array.isArray(det?.variarCores) ? det.variarCores : [];
  const chip = (m, fm) => (
    <button key={m.id} type="button" onMouseDown={(e) => { e.preventDefault(); escolher(m); }} title={[m.cor, m.codigo || m.codigoFornecedor].filter(Boolean).join(" · ")}
      className="text-[11px] px-2 py-0.5 rounded-full" style={{ background: ehPreto(m.cor) ? C.navy : C.panel2, color: ehPreto(m.cor) ? "#fff" : C.text, border: `1px solid ${C.line}` }}>
      {m.cor || "sem cor"}
    </button>
  );
  return (
    <div style={{ position: "relative" }}>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}
        {det?.artigoId ? <span style={{ color: C.green }}> · do estoque</span> : det?.novo ? <span style={{ color: C.accent }}> · artigo novo</span> : null}</div>
      <div className="flex gap-1">
        <input value={sc(nome || "")} onChange={(e) => digitar(e.target.value.toLocaleUpperCase("pt-BR"))} onFocus={() => pendente && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Artigo, fornecedor, composição ou cor"
          className="px-2 py-1.5 rounded text-sm w-full" style={{ background: "#fff", border: `1px solid ${pendente ? C.accent : C.line}`, color: C.text }} />
        <DetBotao det={det} categoria={categoria} nome={nome} onDet={onDet} />
      </div>
      {open && pendente && (
        <div style={{ position: "absolute", zIndex: 40, top: "100%", left: 0, right: 0, minWidth: 420, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 6, boxShadow: "0 8px 24px rgba(0,0,0,0.15)", maxHeight: 380, overflowY: "auto" }}>
          {lista.map((fm) => {
            const a = fm.base; const todos = abertos[fm.k]; const mostra = todos ? fm.membros : fm.membros.slice(0, 10);
            return (
              <div key={fm.k} className="px-3 py-2" style={{ borderBottom: `1px solid ${C.line}` }}>
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onMouseDown={(e) => { e.preventDefault(); escolher(fm.membros.find((m) => ehPreto(m.cor)) || fm.membros[0]); }} className="text-left text-sm min-w-0">
                    <b style={{ color: C.text }}>{a.nome}</b>
                    <span className="text-xs" style={{ color: C.sub }}>{[nomeFornA(a), a.composicao, a.gramatura ? `${n4(a.gramatura)} g/m²` : null, a.largura ? `${n4(a.largura)} m` : null].filter(Boolean).map((x) => ` · ${x}`).join("")}</span>
                    {!fm.todas && <span className="text-[10px] ml-1 px-1.5 rounded" style={{ background: C.panel2, color: C.sub }}>semelhante</span>}
                  </button>
                  {podeVariar && fm.todos.length > 1 && (
                    <button type="button" onMouseDown={(e) => { e.preventDefault(); setVariar(fm.todos); setOpen(false); }} className="ce-bt text-[11px] font-semibold whitespace-nowrap px-2 py-0.5 rounded"
                      style={{ color: C.accent, border: `1px solid ${C.accent}` }} title="Cria uma FPP para cada cor escolhida ao salvar">Variar cores ({fm.todos.length})</button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 mt-1">
                  {mostra.map((m) => chip(m, fm))}
                  {!todos && fm.membros.length > 10 && <button type="button" onMouseDown={(e) => { e.preventDefault(); setAbertos((o) => ({ ...o, [fm.k]: true })); }} className="text-[11px] px-2" style={{ color: "#001E41" }}>+{fm.membros.length - 10} cores</button>}
                </div>
              </div>
            );
          })}
          {!lista.length && <div className="px-3 py-2 text-xs" style={{ color: C.sub }}>Nenhum artigo do estoque parecido.</div>}
          <button type="button" onMouseDown={(e) => { e.preventDefault(); novo(); }} className="w-full text-left px-3 py-2 text-sm font-semibold flex items-center gap-1" style={{ color: "#001E41" }}>
            <Plus size={14} /> Artigo novo: {nome}
          </button>
        </div>
      )}
      {pendente && !open && <div className="text-[11px] mt-0.5" style={{ color: C.accent }}>Escolha um artigo do estoque ou clique em "Artigo novo".</div>}
      {det?.novo && !det?.artigoId && (!det?.fornecedorId || !String(det?.cor || "").trim()) && <div className="text-[11px] mt-0.5 font-semibold" style={{ color: C.red }}>Artigo novo: preencha no + {[!det?.fornecedorId && "o fornecedor", !String(det?.cor || "").trim() && "a cor"].filter(Boolean).join(" e ")} (obrigatório).</div>}
      <ResumoDet det={det} categoria={categoria} />
      {podeVariar && det?.artigoId && !vc.length && (famDoDet(arts, det)?.length || 0) > 1 && (
        <button type="button" onClick={() => setVariar(famDoDet(arts, det))} className="text-[11px] font-semibold mt-0.5" style={{ color: "#001E41" }}>+ Variar cores ({famDoDet(arts, det).length})</button>
      )}
      {vc.length > 0 && (
        <div className="text-[11px] mt-0.5" style={{ color: C.blue }}>
          Variando {vc.length + 1} cores: {[det.cor, ...vc.map((x) => x.cor)].filter(Boolean).join(", ")} · ao salvar, cada cor vira uma FPP
          {" "}<button type="button" onClick={() => setVariar(famDoDet(arts, det))} className="underline">editar</button>
          {" "}<button type="button" onClick={() => { const d = { ...det }; delete d.variarCores; onDet(d); }} className="underline" style={{ color: C.sub }}>cancelar</button>
        </div>
      )}
      {variar && <VariarCoresModal membros={variar} marcados={det?.artigoId ? [det.artigoId, ...vc.map((x) => x.artigoId)] : null} onClose={() => setVariar(null)} onOk={confirmarVariar} />}
    </div>
  );
}
// v1104 — cores do artigo em ordem alfabética do nome, sem o número/código ("BORDÔ (7906)" → BORDÔ)
const nomeCorOrd = (c) => String(c || "").replace(/\([^)]*\)/g, " ").split(/\s+/).filter((w) => w && !/\d/.test(w) && !/^[-·#/.]+$/.test(w)).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
const ordCor = (x, y) => nomeCorOrd(x.cor).localeCompare(nomeCorOrd(y.cor), "pt-BR") || String(x.cor || "").localeCompare(String(y.cor || ""), "pt-BR", { numeric: true });
function VariarCoresModal({ membros, marcados, onClose, onOk }) {
  const ord = useMemo(() => [...membros].sort((x, y) => ordCor(x, y)), [membros]);
  const [sel, setSel] = useState(() => new Set(marcados && marcados.length > 1 ? marcados : ord.map((m) => m.id)));
  const [q, setQ] = useState("");
  const vis = ord.filter((m) => !q || normBusca([m.cor, m.codigo, m.especificacao].join(" ")).includes(normBusca(q)));
  const tg = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const a = ord[0] || {};
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div className="rounded-xl p-5 w-full max-w-2xl" style={{ background: C.panel, maxHeight: "85vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
        <div className="text-base font-bold" style={{ color: C.navy }}>Variar cores · {a.nome}</div>
        <div className="text-xs mb-3" style={{ color: C.sub }}>{[nomeFornA(a), a.composicao].filter(Boolean).join(" · ")} — ao salvar, cada cor marcada vira uma FPP da mesma negociação. Na lista aparece a preta; as outras abrem na seta.</div>
        <div className="flex items-center gap-2 mb-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar cor…" className="px-2 py-1.5 rounded text-sm flex-1" style={{ border: `1px solid ${C.line}` }} />
          <button onClick={() => setSel(new Set(ord.map((m) => m.id)))} className="text-xs px-2 py-1 rounded" style={{ border: `1px solid ${C.line}` }}>Todas</button>
          <button onClick={() => setSel(new Set())} className="text-xs px-2 py-1 rounded" style={{ border: `1px solid ${C.line}` }}>Nenhuma</button>
        </div>
        <div className="grid gap-1 overflow-auto" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))" }}>
          {vis.map((m) => (
            <label key={m.id} className="flex items-center gap-2 text-sm px-2 py-1 rounded cursor-pointer" style={{ background: sel.has(m.id) ? C.accentSoft : C.panel2 }}>
              <input type="checkbox" checked={sel.has(m.id)} onChange={() => tg(m.id)} />
              <span className="truncate" title={[m.cor, m.especificacao].filter(Boolean).join(" · ")}>{m.cor || "sem cor"}</span>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 rounded-md text-sm" style={{ border: `1px solid ${C.line}` }}>Cancelar</button>
          <button onClick={() => onOk(ord.filter((m) => sel.has(m.id)))} disabled={!sel.size} className="ce-bt ce-bt-p px-3 py-1.5 rounded-md text-sm font-semibold text-white" style={{ background: C.accent, opacity: sel.size ? 1 : 0.5 }}>
            Variar {sel.size} cor(es)
          </button>
        </div>
      </div>
    </div>
  );
}
// aviamento escolhido no combo + "+" (só aparece com um aviamento escolhido)
function AvComDet({ children, valor, det, onDet, botao, semCor }) {
  // v522 — gola viés sai do tecido da peça: não é aviamento, sem detalhe de compra
  const tem = valor && !/^SEM\b/i.test(String(valor).trim()) && !/\bVI[EÉ]S\b/i.test(String(valor)) && !/PR[OÓ]PRIA MALHA|\bBAINHA\b/i.test(String(valor)) && (!botao || Number(String(valor).replace(",", ".")) > 0);
  return (
    <div>
      <div className="flex gap-1 items-end"><div className="flex-1 min-w-0">{children}</div>{tem && <DetBotao det={det} categoria="AVIAMENTO" nome={botao ? "BOTÃO" : valor} onDet={onDet} botao={botao} />}</div>
      {tem && <ResumoDet det={det} categoria="AVIAMENTO" botao={botao} />}
      {tem && !semCor && !det?.cor && !temCorAv(valor) && <div className="text-[11px] font-semibold mt-0.5" style={{ color: C.red }}>Falta a cor (no +): obrigatória para a compra</div>}
    </div>
  );
}
// v407 — fornecedor: busca pelo nome (comercial, fantasia ou razão social); não cadastrado → cria o cadastro só com o nome
const nomeForn = (f) => f.nome || f.nomeFantasia || f.razaoSocial || (f.cnpjs?.[0]?.razaoSocial) || `Fornecedor ${f.id}`;
function FornecedorCombo({ forns, id, nome, onPick, onCriado }) {
  const [q, setQ] = useState(nome || "");
  const [open, setOpen] = useState(false);
  const [criando, setCriando] = useState(false);
  const nq = q.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  const hay = (f) => [f.nome, f.nomeFantasia, f.razaoSocial, ...(f.cnpjs || []).map((c) => `${c.razaoSocial || ""} ${c.cnpj}`)].join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const lista = forns.filter((f) => !nq || hay(f).includes(nq)).sort((a, b) => nomeForn(a).localeCompare(nomeForn(b))).slice(0, 40);
  const exato = forns.some((f) => nomeForn(f).toUpperCase().trim() === nq);
  // v1143 — não cadastra fornecedor parecido com um que já existe: tem de escolher da lista
  const parecidos = nq ? fornecedoresParecidos(q, forns, nomeForn) : [];
  async function criar() {
    setCriando(true);
    const r = await fetch("/api/fornecedores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: q.trim().toUpperCase() }) });
    const f = await r.json().catch(() => ({}));
    setCriando(false);
    if (!r.ok) return alerta(f.error || "Não foi possível cadastrar.");
    setQ(nomeForn(f)); setOpen(false); onCriado(f);
  }
  return (
    <div className="col-span-2" style={{ position: "relative" }}>
      <div className="text-xs mb-1" style={{ color: C.sub }}>Fornecedor {id ? "" : <span style={{ color: C.sub }}>· digite para buscar</span>}</div>
      <input value={q} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); if (id) onPick(null); }} placeholder="Nome do fornecedor"
        className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${id ? C.green : open ? C.accent : C.line}`, color: C.text }} />
      {!id && nq && !open && <div className="text-[11px] mt-0.5 font-semibold" style={{ color: C.red }}>{parecidos.length ? "Escolha o fornecedor na lista (já cadastrado)." : "Fornecedor não escolhido: clique nele na lista ou cadastre."}</div>}
      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-md shadow-lg max-h-56 overflow-auto" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
          {lista.map((f) => (
            <button key={f.id} type="button" onMouseDown={(e) => { e.preventDefault(); setQ(nomeForn(f)); setOpen(false); onPick(f); }}
              className="block w-full text-left px-3 py-1.5 text-sm" style={{ color: C.text, background: f.id === id ? C.accentSoft : "#fff" }}>
              {nomeForn(f)}{f.razaoSocial && f.razaoSocial !== nomeForn(f) ? <span className="text-xs" style={{ color: C.sub }}> · {f.razaoSocial}</span> : null}
            </button>
          ))}
          {!lista.length && !nq && <div className="px-3 py-2 text-xs" style={{ color: C.sub }}>Nenhum fornecedor cadastrado.</div>}
          {nq && !exato && parecidos.length > 0 && !id && (
            <div className="px-3 py-2 text-[11px] font-semibold" style={{ color: C.red, borderTop: `1px solid ${C.line}` }}>
              Já existe fornecedor parecido ({parecidos.slice(0, 3).map(nomeForn).join(", ")}{parecidos.length > 3 ? "…" : ""}): escolha da lista. Não dá para cadastrar outro com nome diferente.
            </div>
          )}
          {nq && !exato && !parecidos.length && (
            <button type="button" disabled={criando} onMouseDown={(e) => { e.preventDefault(); criar(); }} className="flex items-center gap-1 w-full text-left px-3 py-2 text-sm font-semibold" style={{ color: "#001E41", borderTop: `1px solid ${C.line}` }}>
              <Plus size={14} /> {criando ? "Cadastrando…" : `Cadastrar “${q.trim().toUpperCase()}” (só o nome)`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
function ArtigoDetModal({ nome, det, categoria, botao, semQtd, onClose, onSalvar }) {
  const [x, setX] = useState({ fornecedorId: det.fornecedorId || "", fornecedorNome: det.fornecedorNome || "", cor: det.cor || "", codigo: det.codigo || "", largura: det.largura || "", gramatura: det.gramatura || "", rendimento: det.rendimento || "", tipoMalha: det.tipoMalha || "", qtdPeca: det.qtdPeca || "", obs: det.obs || "" });
  const [vars, setVars] = useState(Array.isArray(det.variantes) ? det.variantes.map((v) => ({ ...v })) : []);   // v664 — outras cores do mesmo tecido
  const [forns, setForns] = useState(_fornCache || []);
  useEffect(() => { if (!_fornCache) fetch("/api/fornecedores").then((r) => r.json()).then((l) => { _fornCache = Array.isArray(l) ? l : []; setForns(_fornCache); }).catch(() => {}); }, []);
  const s = (k, v) => setX((o) => ({ ...o, [k]: v }));
  const av = categoria === "AVIAMENTO";
  const campo = (lbl, k, ph, span) => (
    <label className={`block ${span ? "col-span-2" : ""}`}><div className="text-xs mb-1" style={{ color: C.sub }}>{lbl}</div>
      <input value={x[k]} onChange={(e) => s(k, ["cor", "codigo", "obs"].includes(k) ? e.target.value.toUpperCase() : e.target.value)} placeholder={ph || ""}
        className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} /></label>
  );
  const salvar = async () => {
    if (categoria === "AVIAMENTO" && !String(x.cor || "").trim()) return alerta("Informe a cor do aviamento: é com ela que ele vai para as compras.");   // v1124 — #108
    // v1143 — artigo novo (fora do cadastro): fornecedor da lista e cor são obrigatórios
    if (det.novo && !det.artigoId) {
      if (!x.fornecedorId) return alerta("Artigo novo: escolha o fornecedor na lista (ou cadastre, se não existir nenhum parecido).");
      if (!String(x.cor || "").trim()) return alerta("Artigo novo: informe a cor.");
    }
    const out = { ...(det.artigoId ? { artigoId: det.artigoId } : {}) };
    for (const [k, v] of Object.entries(x)) if (String(v).trim() !== "") out[k] = typeof v === "string" ? v.trim() : v;
    if (categoria !== "MALHA") { delete out.rendimento; delete out.tipoMalha; }
    if (av) { delete out.largura; delete out.gramatura; } else delete out.qtdPeca;
    if (botao || semQtd) delete out.qtdPeca;
    const vs = vars.map((v) => ({ ...(v.artigoId ? { artigoId: v.artigoId } : {}), cor: String(v.cor || "").trim().toUpperCase(), codigo: String(v.codigo || "").trim().toUpperCase() || null })).filter((v) => v.cor);
    if (!av && vs.length) out.variantes = vs; else delete out.variantes;
    // v1626 — artigo fora do estoque com os dados completos (nome, fornecedor, cor, largura; malha: rendimento e tipo): pergunta se cria no estoque
    const tem = (v) => v != null && String(v).trim() !== "";
    const nm = String(nome || "").trim();
    if (!out.artigoId && ["MALHA", "TECIDO"].includes(categoria) && nm && tem(out.fornecedorId) && tem(out.cor) && tem(out.largura)
      && (categoria !== "MALHA" || (tem(out.rendimento) && ["RAMADA", "TUBULAR"].includes(out.tipoMalha)))) {
      if (await confirmar(`Deseja criar o artigo ${nm.toUpperCase()} · ${String(out.cor).toUpperCase()} no estoque?\n\nEle entra no cadastro com saldo zero e já fica disponível para outras FPPs e para as compras.`)) {
        const r = await fetch("/api/artigos/da-fpp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categoria, nome: nm, det: out }) }).then((r) => r.json()).catch((e) => ({ error: e.message }));
        if (r.error) await alerta(`O artigo não foi criado: ${r.error}`);
        else { out.artigoId = r.id; _artCacheEm = 0; await alerta(`Artigo ${r.nome} criado no estoque (saldo zero).`); }
      }
    }
    onSalvar(Object.keys(out).length ? out : null);
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.45)" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="rounded-lg w-full max-w-md" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <div className="text-sm font-bold" style={{ color: C.navy }}>{categoria === "MALHA" ? "Malha" : av ? "Aviamento" : "Tecido"} · {nome || "sem nome"}</div>
          <button onClick={onClose}><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-4 grid grid-cols-2 gap-3">
          <FornecedorCombo forns={forns} id={x.fornecedorId} nome={x.fornecedorNome}
            onPick={(f) => setX((o) => ({ ...o, fornecedorId: f ? f.id : "", fornecedorNome: f ? nomeForn(f) : "" }))}
            onCriado={(f) => { _fornCache = [...(_fornCache || []), f]; setForns(_fornCache); setX((o) => ({ ...o, fornecedorId: f.id, fornecedorNome: nomeForn(f) })); }} />
          {campo("Cor", "cor", "ex.: CINZA")}
          {campo("Código", "codigo", "ex.: 8047")}
          {/* v664 — mais cores e códigos do mesmo tecido: uma FPP só para todas; no pedido escolhe-se a cor */}
          {!av && <div className="col-span-2">
            {vars.map((v, k) => <div key={k} className="grid grid-cols-2 gap-3 mb-2 items-end">
              <label className="block"><div className="text-xs mb-1" style={{ color: C.sub }}>Cor {k + 2}</div><input value={v.cor || ""} onChange={(e) => setVars((l) => l.map((y, j) => (j === k ? { ...y, cor: e.target.value.toUpperCase() } : y)))} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} /></label>
              <div className="flex gap-1 items-end"><label className="block flex-1"><div className="text-xs mb-1" style={{ color: C.sub }}>Código {k + 2}</div><input value={v.codigo || ""} onChange={(e) => setVars((l) => l.map((y, j) => (j === k ? { ...y, codigo: e.target.value.toUpperCase() } : y)))} className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} /></label>
                <button type="button" onClick={() => setVars((l) => l.filter((_, j) => j !== k))} className="p-1.5" style={{ color: C.sub }}><X size={14} /></button></div>
            </div>)}
            <button type="button" onClick={() => setVars((l) => [...l, { cor: "", codigo: "" }])} className="text-xs font-semibold" style={{ color: "#001E41" }}>+ outra cor / código do mesmo tecido</button>
            {vars.length > 0 && <div className="text-[11px] mt-1" style={{ color: C.sub }}>Mesma FPP para todas as cores; no lançamento do pedido escolhe-se a cor de cada item (vai para compras).</div>}
          </div>}
          {!av && campo("Largura (m)", "largura", "ex.: 1,60")}
          {!av && campo("Gramatura (g/m²)", "gramatura", "ex.: 180")}
          {categoria === "MALHA" && campo("Rendimento da malha (m/kg)", "rendimento", "ex.: 2,8")}
          {av && !botao && !semQtd && campo("Qtd por peça (un)", "qtdPeca", "1")}
          {botao && <div className="text-xs self-end pb-2" style={{ color: C.sub }}>Qtd por peça = Qtde de botões. Compra em grosa (144), arredondada para cima.</div>}
          {categoria === "MALHA" && (
            <div className="col-span-2"><div className="text-xs mb-1" style={{ color: C.sub }}>Tipo da malha</div>
              <div className="flex gap-2">{["RAMADA", "TUBULAR"].map((t) => (
                <button key={t} type="button" onClick={() => s("tipoMalha", x.tipoMalha === t ? "" : t)} className="flex-1 py-1.5 rounded text-sm font-semibold"
                  style={{ background: x.tipoMalha === t ? "#E9EDF3" : C.panel2, color: x.tipoMalha === t ? "#001E41" : C.sub, border: `1px solid ${x.tipoMalha === t ? "#C5CDD8" : C.line}` }}>{t === "RAMADA" ? "Ramada" : "Tubular"}</button>
              ))}</div></div>
          )}
          {campo("Observação", "obs", "info para compras", true)}
          <div className="col-span-2 text-[11px]" style={{ color: C.sub }}>Com nome, fornecedor, cor, largura (e, na malha, rendimento e tipo), o Aplicar oferece criar o artigo no estoque com saldo zero. Campo em branco não separa este artigo de outro com o mesmo nome — compras pode juntar os volumes.</div>
          <button onClick={salvar} className="ce-bt ce-bt-p col-span-2 py-2 rounded-md text-sm font-semibold" style={{ background: C.accent, color: "#fff" }}>Aplicar</button>
        </div>
      </div>
    </div>
  );
}

// v665 — anexos da FPP: arraste ou selecione; antes de salvar a ficha ficam guardados e sobem ao salvar
function AnexosFpp({ fppId, user }) {
  const [l, setL] = useState([]);
  const [pend, setPend] = useState([]);
  const [sobre, setSobre] = useState(false);
  const [ocup, setOcup] = useState(false);
  const quem = `${user?.nome || ""} ${user?.sobrenome || ""}`.trim().toUpperCase();
  const ler = () => (fppId ? fetch(`/api/fpp/${fppId}/anexos`, { cache: "no-store" }).then((r) => r.json()).then((d) => setL(Array.isArray(d) ? d : [])).catch(() => {}) : setL([]));
  const b64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result)); fr.readAsDataURL(file); });
  const subir = async (arqs) => {
    setOcup(true);
    for (const a of arqs) { const r = await fetch(`/api/fpp/${fppId}/anexos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...a, quem }) }); if (!r.ok) { const j = await r.json().catch(() => ({})); alerta(`${a.nome}: ${j.error || "erro ao anexar"}`); } }
    setOcup(false); ler();
  };
  useEffect(() => { ler(); }, [fppId]);
  useEffect(() => { if (fppId && pend.length) { const p = pend; setPend([]); subir(p); } }, [fppId]);
  const adicionar = async (files) => {
    const arqs = [];
    for (const x of [...(files || [])]) { if (x.size > 20 * 1048576) { alerta(`${x.name}: maior que 20 MB.`); continue; } arqs.push({ nome: x.name, mime: x.type || null, base64: await b64(x) }); }
    if (!arqs.length) return;
    if (fppId) subir(arqs); else setPend((p) => [...p, ...arqs]);
  };
  const tirar = async (a) => { if (!(await confirmar(`Excluir o anexo ${a.nome}?`))) return; await fetch(`/api/fpp/${fppId}/anexos?anexo=${a.id}`, { method: "DELETE" }); ler(); };
  const img = (m, n) => /^image\//.test(m || "") || /\.(png|jpe?g|gif|webp)$/i.test(n || "");
  return (
    <Card title={`Anexos${l.length + pend.length ? ` (${l.length + pend.length})` : ""}`}>
      {/* v689 — anexos primeiro, barra de anexar depois */}
      {(l.length > 0 || pend.length > 0) && <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
        {l.map((a) => { const url = `/api/fpp/${fppId}/anexos?arquivo=${a.id}`;
          return <div key={a.id} className="rounded-lg overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
            <a href={url} target="_blank" rel="noreferrer" className="block" style={{ height: 80, background: C.panel2 }} title={a.nome}>
              {img(a.mime, a.nome) ? <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} /> : <div className="flex flex-col items-center justify-center h-full" style={{ color: C.accent }}><FileText size={24} /><span className="text-[10px] font-semibold mt-0.5">{(a.nome.split(".").pop() || "").toUpperCase()}</span></div>}
            </a>
            <div className="flex items-center gap-1 px-2 py-1"><span className="flex-1 text-[11px] truncate" title={`${a.nome}${a.criadoPorNome ? ` · ${a.criadoPorNome}` : ""}`}>{a.nome}</span>
              <button type="button" onClick={() => tirar(a)} style={{ color: C.sub }} title="Excluir"><Trash2 size={12} /></button></div>
          </div>; })}
        {pend.map((a, k) => <div key={`p${k}`} className="rounded-lg px-2 py-2 text-[11px] flex items-center gap-1" style={{ border: `1px dashed ${C.accent}` }}>
          <span className="flex-1 truncate">{a.nome}</span><span style={{ color: C.accent }}>sobe ao salvar</span>
          <button type="button" onClick={() => setPend((p) => p.filter((_, j) => j !== k))} style={{ color: C.sub }}><X size={11} /></button></div>)}
      </div>}
      <div onDragOver={(e) => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); setSobre(true); } }} onDragLeave={() => setSobre(false)}
        onDrop={(e) => { e.preventDefault(); setSobre(false); adicionar(e.dataTransfer.files); }}
        className="rounded-lg px-4 py-3 text-xs text-center mt-2" style={{ border: `2px dashed ${sobre ? C.accent : C.line}`, background: sobre ? C.accentSoft : C.panel2, color: C.sub }}>
        <Paperclip size={13} className="inline mr-1" />Arraste aqui layout, referência, ficha técnica do cliente… ou{" "}
        <label className="cursor-pointer font-semibold" style={{ color: "#001E41" }}>selecione<input type="file" multiple className="hidden" onChange={(e) => { adicionar(e.target.files); e.target.value = ""; }} /></label>
        {ocup && <span className="ml-2" style={{ color: C.accent }}>enviando…</span>}
      </div>

    </Card>
  );
}

// v1130 — barra do celular: margem de contribuição, total do item, atalho para os resultados e o botão de salvar
function BarraFppCel({ r, f, salvar, salvando, editId }) {
  const m = r?.margem;
  const cor = m == null ? "#9FB0C7" : m >= 0.3 ? "#3DD68C" : m >= 0.16 ? "#F5B83D" : "#FF6B6B";
  const bloqueado = salvando || (r?.pagFr && !r.pagFr.ok);
  return (
    <div className="fpp-barra fixed left-0 right-0 bottom-0 z-20 items-center gap-2 px-3 pt-2"
      style={{ background: "#001E41", paddingBottom: "calc(8px + env(safe-area-inset-bottom))", boxShadow: "0 -4px 16px rgba(0,0,0,.18)" }}>
      <button type="button" onClick={() => document.getElementById("fpp-resultados")?.scrollIntoView({ behavior: "smooth", block: "start" })}
        className="flex-1 min-w-0 flex items-center gap-3 text-left" style={{ color: "#fff" }}>
        <div className="min-w-0">
          <div className="text-[10px] font-semibold" style={{ color: "#9FB0C7" }}>MARGEM</div>
          <div className="text-lg font-extrabold leading-tight tabular-nums" style={{ color: cor }}>{m == null ? "—" : pct(m)}</div>
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-semibold" style={{ color: "#9FB0C7" }}>{num(f.valorProposto) > 0 ? "TOTAL DO ITEM" : "CUSTO FINAL/PÇ"}</div>
          <div className="text-sm font-bold leading-tight tabular-nums truncate">{r ? brl(num(f.valorProposto) > 0 ? r.totalItem : r.custoFinal) : "—"}</div>
        </div>
        <ChevronDown size={16} style={{ color: "#9FB0C7", flexShrink: 0 }} />
      </button>
      <button type="button" onClick={salvar} disabled={salvando} className="ce-bt flex items-center gap-1.5 px-4 rounded-lg text-sm font-bold shrink-0"
        style={{ height: 42, background: C.accent, color: "#fff", opacity: bloqueado ? 0.6 : 1 }}>
        <Save size={16} /> {salvando ? "Salvando…" : editId ? "Atualizar" : "Salvar"}
      </button>
    </div>
  );
}
function ObsProducao({ valor, onChange }) {
  const [ab, setAb] = useState(!!String(valor || "").trim());
  if (!ab) return (
    <button type="button" onClick={() => setAb(true)} className="flex items-center gap-1 text-xs font-semibold mt-3" style={{ color: "#001E41" }}>
      <Plus size={14} /> Observação de produção
    </button>
  );
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2 text-xs mb-1" style={{ color: C.sub }}>
        <span className="font-semibold">Observação de produção</span>
        <span>· vai para as OBSERVAÇÕES do item ao lançar o pedido com esta FPP</span>
        {!String(valor || "").trim() && <button type="button" onClick={() => setAb(false)} className="ml-auto" style={{ color: C.sub }}><X size={14} /></button>}
      </div>
      <textarea value={valor} onChange={(e) => onChange(e.target.value.toUpperCase())} rows={2} placeholder="ex.: costura reforçada no ombro, etiqueta interna na lateral…"
        className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text, resize: "vertical" }} />
    </div>
  );
}
function Card({ title, children }) {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.line}` }} className="rounded-xl p-4">
      <div className="text-sm font-bold mb-3" style={{ color: C.navy }}>{title}</div>
      {children}
    </div>
  );
}
// v839 — ribana da gola/punho calculada pela malha: R$/kg ribana = R$/kg malha × fator (1,4); R$/pç = R$/kg ribana ÷ rendimento
//   constantes ajustáveis em Parâmetros (CONST): RIBANA_FATOR_CUSTO, RIBANA_REND_GOLA, RIBANA_REND_PUNHO.
//   Se o valor da gola/punho foi ajustado na própria ficha (override), vale o ajuste.
// v1124 — #108: aviamentos (gola/punho de compra, elástico, faixa, botão, adicionais) sem cor
const temAv = (v, botao) => v && !/^SEM\b/i.test(String(v).trim()) && !/\bVI[EÉ]S\b/i.test(String(v)) && !/PR[OÓ]PRIA MALHA|\bBAINHA\b/i.test(String(v)) && (!botao || Number(String(v).replace(",", ".")) > 0);
function avSemCor(f) {
  const D = f.aviamentosDet || {}, out = [];
  // v1142 — faixa: a cor vem do tipo de faixa (gorgurão/tactel) nos campos de baixo, não do +
  for (const [k, v, rot, botao] of [["GOLA", f.gola, "Gola"], ["PUNHO", f.punho, "Punho"], ["ELASTICO", f.elastico, "Elástico"], ["BOTAO", f.botaoQtd, "Botão", true]])
    if (temAv(v, botao) && !D[k]?.cor && !((k === "GOLA" || k === "PUNHO") && temCorAv(v))) out.push(rot);   // gola/punho de ribana/polo sem cor = cor da malha
  for (const x of Array.isArray(f.extrasAviamentos) ? f.extrasAviamentos : []) if (String(x?.desc || "").trim() && !x?.det?.cor) out.push(String(x.desc).trim());
  return out;
}
// v1124 — #107: gola/punho com cor própria: ribana e também gola polo P.A / poliéster (viés e "sem" usam a própria malha)
const temCorAv = (v) => { const s = String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase(); return !!s && (/RIBANA|P\.?\s?A\b|POLIESTER|POLO/.test(s)) && !/VIES|^SEM\b/.test(s); };
const ehRibana = (v) => /RIBANA/.test(String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase());
function ribanaCalc(f, isMalha, cget, over) {
  const malhaKg = num(f.mpValor);
  if (!isMalha || !malhaKg) return {};
  const fator = cget("RIBANA_FATOR_CUSTO") || 1.4;
  const kg = malhaKg * fator;
  const um = (grupo, chave, rendPadrao, constRend) => {
    if (!ehRibana(chave)) return null;
    const o = over?.[`${grupo}:${chave}:valor`];
    if (o != null && o !== "") return null;
    const rend = cget(constRend) || rendPadrao;
    return { kg, fator, rend, valor: kg / rend };
  };
  return { gola: um("GOLA", f.gola, 96, "RIBANA_REND_GOLA"), punho: um("PUNHO", f.punho, 125, "RIBANA_REND_PUNHO") };
}
function RibanaHint({ x }) {
  const n2 = (v) => v.toFixed(2).replace(".", ",");
  return <div className="text-[11px] mt-1 leading-tight" style={{ color: C.sub }} title="Ribana = 140% do R$/kg da malha ÷ rendimento (pç/kg)">Ribana R$ {n2(x.kg)}/kg ÷ {String(x.rend).replace(".", ",")} pç/kg = <b style={{ color: C.text }}>{brl(x.valor)}/pç</b></div>;
}
/* custos extras (aviamentos / produção): sem limite de linhas, sempre em R$ por peça */
const somaExtras = (l) => (Array.isArray(l) ? l : []).reduce((s, x) => s + num(x?.valor), 0);
// v411 — matérias-primas adicionais: artigo (+ detalhe) · custo · consumo (m/peça) ou rendimento (peças/kg)
function custoMpExtras(l) {
  return (Array.isArray(l) ? l : []).reduce((s0, x) => {
    const q = num(x?.qtd), c = num(x?.custo);
    return s0 + (x?.modo === "RENDIMENTO" ? (q ? c / q : 0) : c * q);
  }, 0);
}
// v839 — grade única da matéria-prima: artigo · custo · rendimento/consumo · (forrada) · R$/peça
const mpGrid = (forrada) => "minmax(0,1fr) 130px 165px" + (forrada ? " 110px" : "") + " 104px";
function CustoPeca({ valor, onRemover }) {
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>Custo/peça</div>
      <div className="flex items-center justify-between gap-1 rounded px-2" style={{ height: 34, background: C.bg || "#F4F6F8", border: `1px solid ${C.line}` }}>
        <span className="text-sm font-semibold whitespace-nowrap" style={{ color: C.text }}>{brl(valor || 0)}</span>
        {onRemover && <button onClick={onRemover} title="Remover" className="flex-shrink-0" style={{ color: C.red }}><X size={14} /></button>}
      </div>
    </div>
  );
}
function UnidadeSeg({ rend, onChange }) {
  const b = (on) => ({ background: on ? "#E9EDF3" : "#fff", color: on ? "#001E41" : C.sub, border: `1px solid ${on ? "#C5CDD8" : C.line}` });
  return (
    <div className="flex items-center justify-between gap-1 mb-1" style={{ height: 16 }}>   {/* v1146 — rótulo encurta em vez de encavalar no seletor */}
      <span className="text-xs truncate min-w-0" style={{ color: C.sub }} title={rend ? "Rendimento (peças por kg)" : "Consumo (metros por peça)"}>{rend ? "Rend." : "Consumo"}</span>
      <span className="flex text-[10px] font-semibold leading-none shrink-0">
        <button type="button" onClick={() => onChange("RENDIMENTO")} className="px-1.5 py-0.5 rounded-l" style={b(rend)} title="Rendimento: peças por kg">pç/kg</button>
        <button type="button" onClick={() => onChange("CONSUMO")} className="px-1.5 py-0.5 rounded-r" style={{ ...b(!rend), marginLeft: -1 }} title="Consumo: metros por peça">m/pç</button>
      </span>
    </div>
  );
}
function MpExtras({ lista, onChange, cols }) {
  const l = Array.isArray(lista) ? lista : [];
  const alt = (i, k, v) => onChange(l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const inp = { background: "#fff", border: `1px solid ${C.line}`, color: C.text };
  return (
    <div className="space-y-3">
      {l.map((x, i) => {
        const rend = x.modo === "RENDIMENTO";
        return (
          <div key={i} className="grid gap-3 items-start fpp-g2 fpp-f1" style={{ gridTemplateColumns: mpGrid(cols) }}>
            <ArtigoNomeDet label={`Matéria-prima adicional ${i + 1}`} nome={x.nome} det={x.det} categoria={rend ? "MALHA" : "TECIDO"}
              onNome={(v) => alt(i, "nome", v.toUpperCase())} onDet={(d) => alt(i, "det", d)}
              onPick={({ nome, det, custo }) => onChange(l.map((y, j) => (j === i ? { ...y, nome: String(nome || "").toUpperCase(), det, ...(custo != null ? { custo } : {}) } : y)))} />
            <Inp full label={rend ? "Custo (R$/kg)" : "Custo (R$/m)"} value={x.custo ?? ""} onChange={(v) => alt(i, "custo", v)} />
            <div>
              <UnidadeSeg rend={rend} onChange={(m) => alt(i, "modo", m)} />
              <input value={x.qtd ?? ""} onChange={(e) => alt(i, "qtd", e.target.value)} inputMode="decimal" placeholder={rend ? "peças por kg" : "metros por peça"}
                className="w-full px-2 py-1.5 rounded text-sm" style={inp} />
            </div>
            {cols && <div />}
            <CustoPeca valor={custoMpExtras([x])} onRemover={() => onChange(l.filter((_, j) => j !== i))} />
          </div>
        );
      })}
      <button onClick={() => onChange([...l, { nome: "", custo: "", modo: "RENDIMENTO", qtd: "" }])} className="flex items-center gap-1 text-xs font-semibold" style={{ color: "#001E41" }}>
        <Plus size={14} /> Adicionar matéria-prima
      </button>
    </div>
  );
}
// v411 — aviamentos adicionais: nome (+ fornecedor, cor, código) · unidade por peça (m/un) · consumo · R$ por unidade
//   linha antiga (só R$/peça) continua valendo até ser editada
const avExtraNorm = (x) => (x?.unidade ? x : { ...x, unidade: "UN", consumo: x?.det?.qtdPeca || (num(x?.valor) ? 1 : ""), preco: num(x?.valor) ? String(Math.round((num(x.valor) / (num(x?.det?.qtdPeca) || 1)) * 10000) / 10000).replace(".", ",") : "" });
const custoAvExtra = (x) => (x?.unidade ? num(x.consumo) * num(x.preco) : num(x?.valor));
const somaAvExtras = (l) => (Array.isArray(l) ? l : []).reduce((s0, x) => s0 + custoAvExtra(x), 0);
function AvExtras({ lista, onChange }) {
  const l = Array.isArray(lista) ? lista : [];
  const alt = (i, k, v) => onChange(l.map((x, j) => {
    if (j !== i) return x;
    const n = { ...avExtraNorm(x), [k]: v };
    delete n.valor;
    if (n.det) { const { qtdPeca, ...d } = n.det; n.det = Object.keys(d).length ? d : null; }
    return n;
  }));
  const grid = { gridTemplateColumns: "minmax(0,1fr) 110px 110px 120px 80px 24px" };
  const sel = { background: "#fff", border: `1px solid ${C.line}`, color: C.text };
  return (
    <div className="mt-4">
      {l.length > 0 && (
        <div className="space-y-2 mb-2">
          <div className="text-xs font-semibold" style={{ color: C.sub }}>Aviamentos adicionais</div>
          <div className="grid gap-2 text-xs fpp-cab" style={{ ...grid, color: C.sub }}>
            <span>Aviamento</span><span>Unidade</span><span>Consumo/peça</span><span>R$ por un/m</span><span>R$/pç</span><span />
          </div>
          {l.map((x0, i) => {
            const x = avExtraNorm(x0);
            return (
              <div key={i}>
                <div className="grid gap-2 items-center fpp-g2 fpp-f1 fpp-avx" style={grid}>
                  <div className="flex gap-1">
                    <input value={sc(x.desc || "")} onChange={(e) => alt(i, "desc", e.target.value.toUpperCase())} placeholder="Ex.: zíper, etiqueta, velcro…"
                      className="w-full px-2 py-1.5 rounded text-sm" style={sel} />
                    {x.desc ? <DetBotao det={x.det} categoria="AVIAMENTO" nome={x.desc} semQtd onDet={(d) => alt(i, "det", d)} /> : null}
                  </div>
                  <select value={x.unidade} onChange={(e) => alt(i, "unidade", e.target.value)} className="px-2 py-1.5 rounded text-sm" style={sel}>
                    <option value="UN">Unidades</option><option value="M">Metros</option>
                  </select>
                  <input value={x.consumo ?? ""} onChange={(e) => alt(i, "consumo", e.target.value)} inputMode="decimal" placeholder={x.unidade === "M" ? "m/peça" : "un/peça"}
                    className="w-full px-2 py-1.5 rounded text-sm" style={sel} />
                  <input value={x.preco ?? ""} onChange={(e) => alt(i, "preco", e.target.value)} inputMode="decimal" placeholder={x.unidade === "M" ? "R$/m" : "R$/un"}
                    className="w-full px-2 py-1.5 rounded text-sm" style={sel} />
                  <span className="text-sm tabular-nums" style={{ color: C.text }}>{brl(custoAvExtra(x))}</span>
                  <button onClick={() => onChange(l.filter((_, j) => j !== i))} title="Remover" className="p-1 rounded" style={{ color: C.red }}><X size={15} /></button>
                </div>
                {x.desc && <ResumoDet det={x.det} categoria="AVIAMENTO" botao />}
                {x.desc && !x.det?.cor && <div className="text-[11px] font-semibold mt-0.5" style={{ color: C.red }}>Falta a cor (no +): obrigatória para a compra</div>}
              </div>
            );
          })}
          <div className="text-xs" style={{ color: C.sub }}>Adicionais: <b style={{ color: C.navy }}>{brl(somaAvExtras(l))}</b> por peça</div>
        </div>
      )}
      <button onClick={() => onChange([...l, { desc: "", unidade: "UN", consumo: "", preco: "" }])} className="flex items-center gap-1 text-xs font-semibold mt-2" style={{ color: "#001E41" }}>
        <Plus size={14} /> Adicionar aviamento
      </button>
    </div>
  );
}
function ExtrasCustos({ lista, onChange, comDet }) {
  const l = Array.isArray(lista) ? lista : [];
  const cols = comDet ? "1fr 160px 30px 28px" : "1fr 160px 28px";
  const alt = (i, k, v) => onChange(l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div className="mt-3">
      {l.length > 0 && (
        <div className="space-y-2 mb-2">
          <div className="grid gap-2 text-xs fpp-cab" style={{ gridTemplateColumns: cols, color: C.sub }}>
            <span>Custo extra (descrição)</span><span>Valor (R$ por peça)</span><span />{comDet && <span />}
          </div>
          {l.map((x, i) => (
            <React.Fragment key={i}>
            <div className="grid gap-2 items-center fpp-exc" style={{ gridTemplateColumns: cols }}>
              <input value={sc(x.desc || "")} onChange={(e) => alt(i, "desc", e.target.value.toUpperCase())} placeholder="Ex.: zíper, etiqueta, lavagem…"
                className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
              <input value={x.valor ?? ""} onChange={(e) => alt(i, "valor", e.target.value)} inputMode="decimal" placeholder="0,00 por peça"
                className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
              {comDet && (x.desc ? <DetBotao det={x.det} categoria="AVIAMENTO" nome={x.desc} onDet={(d) => alt(i, "det", d)} /> : <span />)}
              <button onClick={() => onChange(l.filter((_, j) => j !== i))} title="Remover" className="p-1 rounded" style={{ color: C.red }}><X size={15} /></button>
            </div>
            {comDet && x.desc && <ResumoDet det={x.det} categoria="AVIAMENTO" />}
            </React.Fragment>
          ))}
          <div className="text-xs" style={{ color: C.sub }}>Extras: <b style={{ color: C.navy }}>{brl(somaExtras(l))}</b> por peça</div>
        </div>
      )}
      <button onClick={() => onChange([...l, { desc: "", valor: "" }])} className="flex items-center gap-1 text-xs font-semibold" style={{ color: "#001E41" }}>
        <Plus size={14} /> Adicionar custo extra (R$ por peça)
      </button>
    </div>
  );
}
// v410 — select simples (tipo de faixa, cor, tipo de botão)
// v686 — prazo de pagamento da FPP, igual ao do pedido: entrada + parcelas (dias corridos/úteis a contar da emissão do pedido, NF ou entrega)
// v689 — linhas no padrão da personalização (bloco cinza, colunas fixas, controles 34px)
function CampoFin({ t, info, children }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] mb-1 truncate" style={{ color: C.sub }}>{t}</div>
      <div className="flex items-center w-full" style={{ height: 34 }}>{children}</div>
      {info && <div className="text-[11px] mt-1 truncate" style={{ color: C.sub }}>{info}</div>}
    </div>
  );
}
// v846 — valor da entrada/parcela: seletor R$ | % + só o número (até 2 casas). Gravado como antes: "50%" ou "1500,00".
function ValorPag({ valor, onChange, placeholder }) {
  const pct = ehPct(valor) || valor == null || valor === "";
  const numTxt = String(valor ?? "").replace("%", "");
  const limpar = (t) => {
    let x = String(t).replace(/\./g, ",").replace(/[^\d,]/g, "");
    const i = x.indexOf(",");
    if (i >= 0) x = x.slice(0, i + 1) + x.slice(i + 1).replace(/,/g, "").slice(0, 2);
    return x;
  };
  const gravar = (n, p) => onChange(p ? `${n}%` : n);
  const b = (on) => ({ background: on ? "#E9EDF3" : "#fff", color: on ? "#001E41" : C.sub });
  return (
    <div className="flex w-full h-full rounded overflow-hidden" style={{ border: `1px solid ${C.line}` }}>
      <div className="flex text-xs font-semibold select-none" onMouseDown={(e) => e.preventDefault()}>
        <button type="button" onClick={() => gravar(numTxt, false)} className="px-2" style={b(!pct)}>R$</button>
        <button type="button" onClick={() => gravar(numTxt, true)} className="px-2" style={{ ...b(pct), borderLeft: `1px solid ${C.line}` }}>%</button>
      </div>
      <input value={numTxt} onChange={(e) => gravar(limpar(e.target.value), pct)} inputMode="decimal" placeholder={placeholder || "0,00"}
        className="flex-1 min-w-0 px-2 text-sm outline-none" style={{ background: "#fff", color: C.text, borderLeft: `1px solid ${C.line}` }} />
    </div>
  );
}
// v1147 — condições padrão (montam entrada e parcelas) e método de cobrança por parcela
const FORMAS_COB = [["BOLETO", "Boleto"], ["PIX", "PIX"], ["CARTAO", "Cartão de crédito"], ["DINHEIRO", "Dinheiro"]];
export const CONDS_PADRAO = [
  ["E50_ENT50", "Entrada 50% e 50% na entrega", { entrada: { valor: "50%" }, parcelas: [{ dias: "0", tipo: "CORRIDOS", base: "ENTREGA", valor: "%" }] }],
  ["30DC", "30 dias corridos", { entrada: null, parcelas: [{ dias: "30", tipo: "CORRIDOS", base: "NF", valor: "%" }] }],
  ["30_60_NF", "30/60 após a NF", { entrada: null, parcelas: [30, 60].map((d) => ({ dias: String(d), tipo: "CORRIDOS", base: "NF", valor: "%" })) }],
  ["30_60_90_NF", "30/60/90 após a NF", { entrada: null, parcelas: [30, 60, 90].map((d) => ({ dias: String(d), tipo: "CORRIDOS", base: "NF", valor: "%" })) }],
];
export function PagamentoFpp({ pag, onChange, total, fr }) {
  const p = pag || { entrada: null, parcelas: [] };
  const setP = (fn) => onChange(fn({ entrada: p.entrada || null, parcelas: p.parcelas || [] }));
  // forma de cobrança: a 1ª linha (entrada, ou a 1ª parcela) escolhida pela primeira vez vale para todas; depois, cada uma muda sozinha
  const primeira = p.entrada ? p.entrada.forma : p.parcelas?.[0]?.forma;
  const mudarForma = (alvo, v) => setP((q) => {
    const ehPrimeira = alvo === "ent" || (!q.entrada && alvo === 0);
    const atual = alvo === "ent" ? q.entrada?.forma : q.parcelas[alvo]?.forma;
    if (ehPrimeira && !atual) return { ...q, entrada: q.entrada ? { ...q.entrada, forma: v } : null, parcelas: q.parcelas.map((y) => ({ ...y, forma: v })) };
    if (alvo === "ent") return { ...q, entrada: { ...q.entrada, forma: v } };
    return { ...q, parcelas: q.parcelas.map((y, j) => (j === alvo ? { ...y, forma: v } : y)) };
  });
  const aplicarPadrao = (k) => {
    const c = CONDS_PADRAO.find((x) => x[0] === k); if (!c) return;
    const fm = primeira || "";
    onChange({ padrao: k, entrada: c[2].entrada ? { ...c[2].entrada, ...(fm ? { forma: fm } : {}) } : null, parcelas: c[2].parcelas.map((x) => ({ ...x, ...(fm ? { forma: fm } : {}) })) });
  };
  const selForma = (valor, onCh) => (
    <select value={valor || ""} onChange={(e) => onCh(e.target.value)} className="w-full h-full px-2 rounded text-sm" style={{ ...sel, borderColor: valor ? C.line : C.accent }}>
      <option value="">Escolha…</option>
      {FORMAS_COB.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
    </select>
  );
  const sel = { background: "#fff", border: `1px solid ${C.line}`, color: C.text };
  const pc = (x) => `${((x || 0) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  const BAS = { EMISSAO: "Emissão do pedido", NF: "Emissão da NF", ENTREGA: "Entrega" };
  const cols = "96px minmax(70px,0.7fr) minmax(110px,1fr) minmax(130px,1.1fr) minmax(150px,1fr) minmax(120px,0.9fr) minmax(90px,0.8fr)";
  const res = (frac, valor) => <span className="text-sm font-semibold" style={{ color: C.text }}>{pc(frac)}{valor != null && <span className="font-normal text-xs ml-1" style={{ color: C.sub }}>{brl(valor)}</span>}</span>;
  // função (não componente) para os inputs não perderem o foco ao digitar
  const linha = (key, nome, onDel, children) => (
    <div key={key} className="flex items-end gap-2 mb-2">
      {/* v1583 — tudo alinhado na linha dos campos: rótulos em cima, campos e nome da linha na mesma altura (34) */}
      <div className="flex-1 grid gap-x-4 gap-y-2 items-end px-4 py-3 rounded-lg fpp-g2 fpp-f1 fpp-pag" style={{ background: C.panel2, gridTemplateColumns: cols }}>
        <div className="text-sm font-semibold whitespace-nowrap flex items-center" style={{ color: C.text, height: 34 }}>{nome}</div>
        {children}
      </div>
      <button type="button" onClick={onDel} title="Excluir" className="flex items-center justify-center" style={{ color: "#C77", height: 34, marginBottom: 12 }}><Trash2 size={15} /></button>
    </div>
  );
  return (
    <div>
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <span className="text-[11px] font-semibold" style={{ color: C.sub }}>Condição padrão</span>
        <select value={CONDS_PADRAO.some((x) => x[0] === p.padrao) ? p.padrao : ""} onChange={(e) => aplicarPadrao(e.target.value)} className="px-2 rounded text-sm" style={{ ...sel, height: 32, minWidth: 240 }}>
          <option value="">Escolha para montar as parcelas…</option>
          {CONDS_PADRAO.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <span className="text-[11px]" style={{ color: C.sub }}>monta a entrada e as parcelas; dá para ajustar depois</span>
      </div>
      {p.entrada && (
        linha("ent", "Entrada", () => setP((q) => ({ ...q, entrada: null })), <>
          <div /><div /><div />
          <CampoFin t="Valor"><ValorPag valor={p.entrada.valor} onChange={(v) => setP((q) => ({ ...q, entrada: { ...q.entrada, valor: v } }))} /></CampoFin>
          <CampoFin t="Cobrança">{selForma(p.entrada.forma, (v) => mudarForma("ent", v))}</CampoFin>
          <CampoFin t="Do total">{fr ? res(fr.entrada, fr.entradaValor) : null}</CampoFin>
        </>)
      )}
      {(p.parcelas || []).map((x, k) => {
        const c = fr?.parcelas?.[k];
        const up = (campo, v) => setP((q) => ({ ...q, parcelas: q.parcelas.map((y, j) => (j === k ? { ...y, [campo]: v } : y)) }));
        return (
          linha(k, `Parcela ${k + 1}`, () => setP((q) => ({ ...q, parcelas: q.parcelas.filter((_, j) => j !== k) })), <>
            <CampoFin t="Dias"><input type="number" min="0" value={x.dias} onChange={(e) => up("dias", e.target.value)} className="w-full h-full px-2 rounded text-sm" style={sel} /></CampoFin>
            <CampoFin t="Tipo"><select value={x.tipo || "CORRIDOS"} onChange={(e) => up("tipo", e.target.value)} className="w-full h-full px-2 rounded text-sm" style={sel}>
              <option value="CORRIDOS">Corridos</option><option value="UTEIS">Úteis</option>
            </select></CampoFin>
            <CampoFin t="A contar da"><select value={x.base || "NF"} onChange={(e) => up("base", e.target.value)} className="w-full h-full px-2 rounded text-sm" style={sel}>
              {Object.entries(BAS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select></CampoFin>
            <CampoFin t="Valor"><ValorPag valor={x.valor} onChange={(v) => up("valor", v)} placeholder="auto" /></CampoFin>
            <CampoFin t="Cobrança">{selForma(x.forma, (v) => mudarForma(k, v))}</CampoFin>
            <CampoFin t="Do total">{c ? res(c.frac, c.valor) : null}</CampoFin>
          </>)
        );
      })}
      <div className="flex items-center gap-2 flex-wrap">
        {!p.entrada && <button type="button" onClick={() => setP((q) => ({ ...q, entrada: { valor: "%", ...(primeira ? { forma: primeira } : {}) } }))} className="ce-bt ce-bt-p px-3 py-1.5 rounded text-sm flex items-center gap-1" style={{ color: C.accent, border: `1px solid ${C.accent}` }}><Plus size={14} /> Entrada</button>}
        <button type="button" onClick={() => setP((q) => ({ ...q, parcelas: [...q.parcelas, { dias: "30", tipo: "CORRIDOS", base: "NF", valor: "%", ...(primeira ? { forma: primeira } : {}) }] }))} className="ce-bt ce-bt-p px-3 py-1.5 rounded text-sm flex items-center gap-1" style={{ color: C.accent, border: `1px solid ${C.accent}` }}><Plus size={14} /> Parcela</button>
        <span className="ml-auto text-sm"><span style={{ color: C.sub }}>Condição: </span><b style={{ color: C.text }}>{textoPagFpp(p, total)}</b>
          {fr && !fr.ok && <span className="ml-2 text-xs font-semibold" style={{ color: C.red }}>soma {pc(fr.soma)}</span>}</span>
      </div>
    </div>
  );
}
function SelAv({ label, value, onChange, options }) {
  return (
    <div className="flex-1 min-w-0">
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}</div>
      <select value={value || ""} onChange={(e) => onChange(e.target.value)} className="w-full px-2 py-1.5 rounded text-sm"
        style={{ background: "#fff", border: `1px solid ${value ? C.line : C.accent}`, color: C.text }}>
        <option value="">Escolha…</option>
        {options.map((o) => <option key={o} value={o}>{sc(o)}</option>)}
      </select>
    </div>
  );
}
// v410 — conta do aviamento por metro, embaixo do campo
function AvMetro({ c, semTipo }) {
  if (!c || (!c.valor && !c.consumo)) return null;
  return (
    <div className="text-[11px] mt-1" style={{ color: C.sub }}>
      {c.porMetro
        ? c.montada
          ? <>{fmtNum(c.consumo, 2)} m × (faixa R$ {fmtNum(c.metroFaixa, 2)} + tactel R$ {fmtNum(c.metroTactel, 2)})/m = <b style={{ color: C.text }}>R$ {fmtNum(c.valor, 2)}/pç</b></>
          : <>{fmtNum(c.consumo, 2)} m × R$ {fmtNum(c.metro, 2)}/m = <b style={{ color: C.text }}>R$ {fmtNum(c.valor, 2)}/pç</b></>
        : c.falta !== undefined
          ? <>R$ {fmtNum(c.valor, 2)}/pç <span style={{ color: C.accent }}>· {c.falta === "TIPO" || semTipo ? "escolha o tipo de faixa" : c.falta === "CONSUMO" ? "aplicação sem consumo (m/peça) no banco de dados" : c.falta === "TACTEL" ? "faixa montada sem o R$/m do tactel no banco de dados" : "tipo de faixa sem R$/m no banco de dados"}</span></>
          : <>R$ {fmtNum(c.valor, 2)}/pç <span style={{ color: C.accent }}>· {semTipo ? "escolha o tipo de faixa" : "sem consumo ou R$/m no banco de dados"}</span></>}
    </div>
  );
}
// v517 — Inp de arte (mesmo visual), com a confirmação do ArteInput
function ArteInp({ label, value, onChange, qtde, full }) {
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}</div>
      <ArteInput value={value} onChange={onChange} qtde={qtde} className={`px-2 py-1.5 rounded text-sm ${full ? "w-full" : "w-36"}`} style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }} />
    </div>
  );
}
// v982 — cores do produto revenda: a cor desta FPP + as outras cores pretendidas (cada uma vira uma FPP do mesmo grupo ao salvar)
function CoresRevenda({ cor, variar, onCor, onVariar }) {
  const [nova, setNova] = useState("");
  const add = () => {
    const l = nova.split(/[,;\n]/).map((x) => x.trim().toLocaleUpperCase("pt-BR")).filter(Boolean);
    if (!l.length) return;
    onVariar([...new Set([...variar, ...l])].filter((x) => x !== String(cor || "").toLocaleUpperCase("pt-BR")));
    setNova("");
  };
  return (
    <div className="grid gap-3 items-start mt-3 fpp-g1" style={{ gridTemplateColumns: "200px minmax(0,1fr)" }}>
      <Inp full text label="Cor desta FPP" value={cor} onChange={(v) => onCor(v.toUpperCase())} placeholder="ex.: PRETO" />
      <div>
        <div className="text-xs mb-1 whitespace-nowrap" style={{ color: C.sub }}>Variar cores (uma FPP por cor ao salvar)</div>
        <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 rounded min-h-[34px]" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
          {variar.map((c) => (
            <span key={c} className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded" style={{ background: C.accentSoft, color: C.accent }}>
              {c}<button type="button" onClick={() => onVariar(variar.filter((x) => x !== c))} title="Tirar esta cor"><X size={12} /></button>
            </span>
          ))}
          <input value={nova} onChange={(e) => setNova(e.target.value.toLocaleUpperCase("pt-BR"))} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }} onBlur={add}
            placeholder={variar.length ? "+ cor" : "Digite a cor e Enter (ex.: BRANCO, MARINHO)"} className="flex-1 min-w-[120px] text-sm py-1 outline-none" style={{ color: C.text }} />
        </div>
        {!!variar.length && <div className="text-[11px] mt-1" style={{ color: C.sub }}>Ao salvar: esta FPP{cor ? ` (${cor})` : ""} + {variar.length} FPP(s) nova(s), mesmo custo e cálculo, cada uma com a sua cor no nome comercial.</div>}
      </div>
    </div>
  );
}
function Inp({ label, value, onChange, destaque, text, placeholder, full }) {
  return (
    <div>
      <div className="text-xs mb-1 whitespace-nowrap overflow-hidden text-ellipsis" title={typeof label === "string" ? label : undefined} style={{ color: C.sub }}>{label}</div>   {/* v981 — rótulo numa linha só: os campos ficam alinhados */}
      <input value={value} onChange={(e) => onChange(text ? e.target.value.toLocaleUpperCase("pt-BR") : e.target.value)} inputMode={text ? "text" : "decimal"} placeholder={placeholder || ""}
        className={`px-2 py-1.5 rounded text-sm ${text || full ? "w-full" : "w-36"}`} style={{ background: "#fff", border: `1px solid ${destaque ? C.accent : C.line}`, color: C.text }} />
    </div>
  );
}
/* Toggle estilo iPhone */
function Toggle({ on, onChange, disabled }) {
  return (
    <button type="button" disabled={disabled} onClick={() => !disabled && onChange(!on)}
      style={{ width: 44, height: 26, borderRadius: 13, background: on ? C.accent : "#CBD2DA", position: "relative", transition: "background .15s", opacity: disabled ? 0.5 : 1, flexShrink: 0 }}>
      <span style={{ position: "absolute", top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: 10, background: "#fff", transition: "left .15s", boxShadow: "0 1px 2px rgba(0,0,0,.3)" }} />
    </button>
  );
}

/* Autocomplete com teclado:
   - Tab / ↓ correm a lista pra baixo (Shift+Tab / ↑ pra cima), preenchendo o campo ao vivo;
   - Enter ou clicar fora confirmam a opção atual e fecham;
   - com a lista fechada, o Tab é nativo → pula pro próximo campo. */
function Combo({ label, value, onChange, onPick, options, placeholder, livre }) {
  const [open, setOpen] = useState(false);
  const [navegou, setNavegou] = useState(false);
  const [q, setQ] = useState(value || "");
  const [seed, setSeed] = useState("");     // texto digitado que filtra (não muda ao navegar → a lista não "afunila")
  const [hi, setHi] = useState(0);          // índice destacado
  useEffect(() => { setQ(value || ""); }, [value]);
  const lista = (options || []).filter((o) => o.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes((seed || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")));

  function abrir() {
    setSeed("");
    const i = (options || []).findIndex((o) => o === q);
    setHi(i >= 0 ? i : 0);
    setOpen(true);
  }
  function digitar(v0) {   // v801 — o que é digitado vai em maiúsculas; se bate com uma opção (sem diferenciar maiúsculas), usa a opção
    const v = (options || []).find((o) => String(o).toLocaleUpperCase("pt-BR") === v0.toLocaleUpperCase("pt-BR")) ?? v0.toLocaleUpperCase("pt-BR");
    setQ(v); setSeed(v0); setHi(0); setOpen(true); setNavegou(false); onChange?.(v);
  }
  function mover(dir) {
    if (!lista.length) return;
    const n = (hi + dir + lista.length) % lista.length;
    setHi(n); setQ(lista[n]); setNavegou(true); onChange?.(lista[n]);   // preenche ao vivo
  }
  function confirmar(o) {
    const alvo = o != null ? o : (livre && !navegou ? q : (lista[hi] || q));
    setQ(alvo); setSeed(alvo); setOpen(false); (onPick || onChange)?.(alvo);
  }
  function onKey(e) {
    if (!open) return;                       // fechado → deixa o Tab pular de campo (nativo)
    if (e.key === "Tab") { e.preventDefault(); mover(e.shiftKey ? -1 : 1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); mover(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); mover(-1); }
    else if (e.key === "Enter") { e.preventDefault(); confirmar(); }
    else if (e.key === "Escape") { setOpen(false); }
  }
  return (
    <div style={{ position: "relative" }}>
      <div className="text-xs mb-1 whitespace-nowrap overflow-hidden text-ellipsis" title={typeof label === "string" ? label : undefined} style={{ color: C.sub }}>{label}</div>
      <input value={sc(q)} placeholder={placeholder} onChange={(e) => digitar(e.target.value)} onKeyDown={onKey}
        onFocus={abrir} onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${open ? C.accent : C.line}`, color: C.text }} />
      {open && lista.length > 0 && (
        <div className="absolute z-30 mt-1 w-full rounded-md shadow-lg max-h-56 overflow-auto" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
          {lista.map((o, idx) => (
            <button key={o} tabIndex={-1} onMouseEnter={() => setHi(idx)} onMouseDown={(e) => { e.preventDefault(); confirmar(o); }}
              className="block w-full text-left px-3 py-1.5 text-sm" style={{ color: C.text, background: idx === hi ? C.accentSoft : "#fff" }}>{sc(o)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/* Cliente: busca no banco e permite cadastrar na hora só com o nome */
export function ClienteCombo({ clientes, grupos = [], grupoSel, value, onType, onPick, onPickGrupo, onCreated }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(value || "");
  const [seed, setSeed] = useState("");
  const [hi, setHi] = useState(0);
  const [criando, setCriando] = useState(false);
  useEffect(() => { setQ(value || ""); }, [value]);
  const nome = (c) => c.razaoSocial || c.nomeFantasia || "";
  // v1052 — grupos de clientes entram primeiro na lista (marcados GRUPO): a FPP vale para todas as empresas do grupo
  const nrm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const lista = [...(onPickGrupo ? grupos.filter((g) => nrm(g.nome).includes(nrm(seed))).slice(0, 8).map((g) => ({ ...g, _grupo: true, razaoSocial: g.nome })) : []),
    ...clientes.filter((c) => nrm(nome(c)).includes(nrm(seed))).slice(0, 30)];
  const exato = clientes.some((c) => nome(c).toLowerCase() === (q || "").trim().toLowerCase());
  async function criar() {
    setCriando(true);
    const res = await fetch("/api/clientes/rapido", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ razaoSocial: q }) });
    const c = await res.json(); setCriando(false); setOpen(false);
    if (res.ok) { setQ(c.razaoSocial); onCreated?.(c); }
  }
  function digitar(v0) { const v = v0.toLocaleUpperCase("pt-BR"); setQ(v); setSeed(v0); setHi(0); setOpen(true); onType?.(v); }   // v801 — maiúsculas
  function mover(dir) {
    if (!lista.length) return;
    const n = (hi + dir + lista.length) % lista.length;
    setHi(n); setQ(nome(lista[n])); onType?.(nome(lista[n]));
  }
  function confirmar(c) { const alvo = c || lista[hi]; if (!alvo) return; setQ(nome(alvo)); setSeed(nome(alvo)); setOpen(false); if (alvo._grupo) onPickGrupo?.(alvo); else onPick?.(alvo); }
  function onKey(e) {
    if (!open || !lista.length) return;
    if (e.key === "Tab") { e.preventDefault(); mover(e.shiftKey ? -1 : 1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); mover(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); mover(-1); }
    else if (e.key === "Enter") { e.preventDefault(); confirmar(); }
    else if (e.key === "Escape") { setOpen(false); }
  }
  return (
    <div style={{ position: "relative" }}>
      <div className="text-xs mb-1" style={{ color: C.sub }}>Cliente{grupoSel && <span className="ml-1 px-1.5 rounded text-[10px] font-bold" style={{ background: C.accentSoft, color: C.accent }}>GRUPO · todas as empresas</span>}</div>
      <input value={sc(q)} placeholder="Buscar cliente ou grupo…" onChange={(e) => digitar(e.target.value)} onKeyDown={onKey}
        onFocus={() => { setSeed(q || ""); setHi(0); setOpen(true); }} onBlur={() => setTimeout(() => setOpen(false), 180)}
        className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${open ? C.accent : C.line}`, color: C.text }} />
      {open && (q || "").trim() !== "" && (
        <div className="absolute z-30 mt-1 w-full rounded-md shadow-lg max-h-56 overflow-auto" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
          {lista.map((c, idx) => (
            <button key={`${c._grupo ? "g" : "c"}${c.id}`} tabIndex={-1} onMouseEnter={() => setHi(idx)} onMouseDown={(e) => { e.preventDefault(); confirmar(c); }}
              className="block w-full text-left px-3 py-1.5 text-sm" style={{ color: C.text, background: idx === hi ? C.accentSoft : "#fff" }}>
              {c._grupo && <span className="mr-1.5 px-1.5 rounded text-[10px] font-bold" style={{ background: C.navy, color: "#fff" }}>GRUPO</span>}{sc(nome(c))}{c._grupo && <span className="text-[11px] ml-1" style={{ color: C.sub }}>· {(c.clientes || []).length} empresa(s)</span>}</button>
          ))}
          {!exato && (
            <button tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); criar(); }} disabled={criando} className="block w-full text-left px-3 py-1.5 text-sm" style={{ color: "#001E41", borderTop: lista.length ? `1px solid ${C.line}` : 0 }}>
              {criando ? "Registrando…" : `+ Registrar "${q.trim().toUpperCase()}"`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Sel({ label, value, onChange, children }) {
  return (
    <div>
      <div className="text-xs mb-1" style={{ color: C.sub }}>{label}</div>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="w-full px-2 py-1.5 rounded text-sm" style={{ background: "#fff", border: `1px solid ${C.line}`, color: C.text }}>
        {children}
      </select>
    </div>
  );
}
// campo que mostra valor puxado do banco; permite override só nesta ficha
function Ref({ label, grupo, chave, campo, pget, over, setOver, modo, full, acao }) {
  const path = `${grupo}:${chave}:${campo}`;
  const base = pget(grupo, chave, campo);
  const val = over[path] != null && over[path] !== "" ? over[path] : "";
  return (
    <div>
      <div className="text-xs mb-1 flex items-center gap-1 whitespace-nowrap" title={typeof label === "string" ? label : undefined} style={{ color: C.sub }}><span className="overflow-hidden text-ellipsis">{label}</span>{modo && <Pencil size={11} className="shrink-0" />}</div>   {/* v1040 — rótulo numa linha só, alinhado aos demais */}
      {modo ? (
        <div className="flex items-center gap-1">{/* v1615 — ação ao lado do campo (ex.: sugerir consumo) */}
        <input value={val} placeholder={String(base)} onChange={(e) => setOver((s) => ({ ...s, [path]: e.target.value }))} inputMode="decimal"
          className={`${full ? "w-full" : "w-36"} min-w-0 px-2 py-1.5 rounded text-sm`} style={{ background: "#fff", border: `1px dashed ${C.accent}`, color: C.text }} />
        {acao}</div>
      ) : (
        <div className={`${full ? "w-full" : "w-36"} px-2 py-1.5 rounded text-sm`} style={{ background: C.panel2, border: `1px solid ${C.line}`, color: C.text }}>{base || "—"}</div>
      )}
    </div>
  );
}
function Lin({ l, v, forte, cor }) {
  return (
    <div className="flex justify-between">
      <span style={{ color: C.sub }}>{l}</span>
      <span style={{ color: cor || C.text, fontWeight: forte ? 700 : 500 }}>{v}</span>
    </div>
  );
}

// v505 — R$/peça de cada aplicação de faixa em cada tipo (consumo × R$/m), só para conferência
function TabelaFaixa({ aplic, tipos }) {
  const ap = aplic.filter((a) => !/^SEM\b/i.test(String(a.chave || "")));
  const cons = (a) => num(a.extra?.consumo);
  const mt = (t) => num(t.valor) + (/MONTADA/i.test(String(t.chave || "")) ? num(t.extra?.tactel) : 0);   // v506
  return (
    <div className="mb-2 rounded-lg overflow-x-auto" style={{ border: `1px solid ${C.line}`, background: C.panel }}>
      <div className="px-4 py-2 text-sm font-semibold" style={{ background: C.panel2, color: C.text }}>Faixa refletiva — R$/peça = consumo da aplicação × R$/m do tipo</div>
      <table className="w-full text-xs" data-sem-ordenar>
        <thead><tr style={{ color: C.sub }}><th className="px-3 py-1.5 text-left">Aplicação (consumo)</th>{tipos.map((t) => <th key={t.id} className="px-2 py-1.5 text-center">{t.rotulo || sc(t.chave)}<div className="font-normal">R$ {fmtNum(mt(t), 2)}/m{/MONTADA/i.test(String(t.chave || "")) ? ` (faixa ${fmtNum(t.valor, 2)} + tactel ${fmtNum(t.extra?.tactel, 2)})` : ""}</div></th>)}</tr></thead>
        <tbody>{ap.map((a) => (
          <tr key={a.id} style={{ borderTop: `1px solid ${C.line}` }}>
            <td className="px-3 py-1.5">{a.rotulo || sc(a.chave)} <span style={{ color: C.sub }}>({fmtNum(cons(a), 2)} m)</span></td>
            {tipos.map((t) => { const v = cons(a) * mt(t); return <td key={t.id} className="px-2 py-1.5 text-center font-semibold" style={{ color: v ? C.text : C.sub }}>{v ? `R$ ${fmtNum(v, 2)}` : "—"}</td>; })}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

// ---------- v1125 — gola sobreposta (camiseta) e punho sobreposto (camiseta e polo) ----------
//   cada um em RIBANA (consumo e custo da ribana: R$/kg da malha × fator ÷ rendimento) ou na MESMA MALHA (consumo kg/peça informado × R$/kg da malha)
const pecaDe = (item) => String(item || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const podeGolaSob = (item) => /CAMISETA/.test(pecaDe(item));
const podePunhoSob = (item) => /CAMISETA|POLO/.test(pecaDe(item));
// v1126 — na mesma malha o rendimento vem em PEÇAS POR METRO (gola 35 · punho/manga 45, média Artebrilho/PV) e vira kg pela malha:
//   kg/peça = 1 ÷ (peças/m × m/kg) · m/kg = rendimento da malha no + do artigo, ou 1000 ÷ (largura m × gramatura g/m²)
const SOB_PCS_M = { GOLA: 35, PUNHO: 45 };
function mPorKgMalha(det) {
  const d = det || {}, r = num(d.rendimento);
  if (r > 0) return r;
  let l = num(d.largura); const g = num(d.gramatura);
  if (l > 10) l = l / 100;   // largura em cm
  return l > 0 && g > 0 ? 1000 / (l * g) : 0;
}
// v1128 — a sobreposição vem no nome da gola/punho (golaPunhoInfo); fichas da v1125–v1127 com o checkbox continuam valendo
function gpUm(f, cget, malhaKg, modo, pcsM, grupo) {
  if (modo === "MALHA") {
    const pm = num(pcsM) || cget(grupo === "PUNHO" ? "SOB_PUNHO_PCS_M" : "SOB_GOLA_PCS_M") || SOB_PCS_M[grupo], mkg = mPorKgMalha(f.artigoDet);
    const c = pm > 0 && mkg > 0 ? 1 / (pm * mkg) : 0;
    return { modo, pcsM: pm, mPorKg: mkg, consumo: c, valor: c * (malhaKg || 0) };
  }
  const fator = cget("RIBANA_FATOR_CUSTO") || 1.4, rend = cget(grupo === "PUNHO" ? "RIBANA_REND_PUNHO" : "RIBANA_REND_GOLA") || (grupo === "PUNHO" ? 125 : 96);
  return { modo: "RIBANA", rend, consumo: rend ? 1 / rend : 0, kg: (malhaKg || 0) * fator, valor: rend ? ((malhaKg || 0) * fator) / rend : 0 };
}
function sobModo(f, grupo) {
  const G = grupo === "GOLA", inf = golaPunhoInfo(grupo, G ? f.gola : f.punho);
  if (inf.sob) return inf.sob;
  if (ehSobreposto(G ? f.gola : f.punho)) return null;
  const on = G ? f.golaSob && podeGolaSob(f.item) : f.punhoSob && podePunhoSob(f.item);   // legado (checkbox)
  return on ? (G ? f.gola2 : f.punho2) || "RIBANA" : null;
}
function sobreposto(f, isMalha, cget, malhaKg) {
  if (!isMalha) return { gola: null, punho: null, golaBase: null, total: 0 };
  const mg = sobModo(f, "GOLA"), mp = sobModo(f, "PUNHO");
  const gola = mg ? gpUm(f, cget, malhaKg, mg, f.gola2PcsM, "GOLA") : null;
  const punho = mp ? gpUm(f, cget, malhaKg, mp, f.punho2PcsM, "PUNHO") : null;
  // gola na própria malha (sem sobreposição também): mesmo consumo da própria malha sobreposta
  const golaBase = golaPunhoInfo("GOLA", f.gola).base === "MALHA" ? gpUm(f, cget, malhaKg, "MALHA", f.gola2PcsM, "GOLA") : null;
  return { gola, punho, golaBase, total: (gola?.valor || 0) + (punho?.valor || 0) };
}
// detalhe abaixo do combo de gola/punho: peças/m da própria malha e a cor da ribana sobreposta
function GolaPunhoDet({ f, set, setAvDet, sob, grupo }) {
  const G = grupo === "GOLA", n2 = (v) => (Number(v) || 0).toFixed(2).replace(".", ",");
  const x = G ? sob.gola : sob.punho, base = G ? sob.golaBase : null;
  const kCons = G ? "gola2PcsM" : "punho2PcsM", kDet = G ? "GOLA2" : "PUNHO2";
  const malha = base || (x?.modo === "MALHA" ? x : null);
  if (!x && !base) return null;
  const linhaMalha = (y, rot) => y.consumo
    ? <div className="text-[11px] mt-0.5" style={{ color: C.sub }}>{rot}: {String(y.pcsM).replace(".", ",")} pç/m × {y.mPorKg.toFixed(2).replace(".", ",")} m/kg → {(y.consumo * 1000).toFixed(1).replace(".", ",")} g/pç × R$ {n2(f.mpValor)}/kg = <b style={{ color: C.navy }}>R$ {n2(y.valor)}/pç</b></div>
    : <div className="text-[11px] mt-0.5" style={{ color: C.red }}>Preencha largura e gramatura (ou o rendimento m/kg) no + do artigo principal para converter metros em kg.</div>;
  return (
    <div className="mt-1 p-2 rounded-lg" style={{ background: "#fff", border: `1px solid ${C.line}` }}>
      {malha && <>
        <div className="text-[11px]" style={{ color: C.sub }}>Rendimento na malha principal (peças por metro)</div>
        <input value={f[kCons] ?? ""} onChange={(e) => set(kCons, e.target.value)} inputMode="decimal" placeholder={`média ${malha.pcsM || ""} pç/m`} className="w-full px-2 rounded text-sm" style={{ height: 30, border: `1px solid ${C.line}` }} />
        {base && linhaMalha(base, "Gola")}
        {x?.modo === "MALHA" && linhaMalha(x, G ? "Sobreposta" : "Punho sobreposto")}
      </>}
      {x?.modo === "RIBANA" && <>
        <div className="text-[11px]" style={{ color: C.sub }}>{G ? "Sobreposta" : "Sobreposto"}: ribana R$ {n2(x.kg)}/kg ÷ {String(x.rend).replace(".", ",")} pç/kg = <b style={{ color: C.navy }}>R$ {n2(x.valor)}/pç</b></div>
        <CorRibana rotulo={G ? "Cor da gola sobreposta" : "Cor do punho sobreposto"} artigoDet={f.artigoDet} det={f.aviamentosDet?.[kDet]} onDet={(d) => setAvDet(kDet, d)} />
      </>}
    </div>
  );
}


// v1354 — FPP × consumo do banco do PCP escolhido no levantamento de compras para este produto
// v1615 — sugestão de consumo pelo banco de modelagens do PCP: explica a conta; Adotar preenche o campo, Cancelar deixa em branco
function SugestaoConsumo({ item, tipo, det, onFechar, onSair }) {
  const [grade, setGrade] = useState({ M: 1, G: 2, GG: 1 });
  const [d, setD] = useState(null);
  const nf = (v, c = 3) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: c }));
  useEffect(() => {
    setD(null);
    const gr = Object.entries(grade).filter(([, q]) => Number(q) > 0).map(([t, q]) => `${t}:${q}`).join(",");
    const qs = new URLSearchParams({ sugerir: "1", item: item || "", tipo, largura: det.largura || "", rendimento: det.rendimento || "", gramatura: det.gramatura || "", tipoMalha: det.tipoMalha || "", grade: gr });
    fetch(`/api/compras/consumo-pcp?${qs}`, { cache: "no-store" }).then((r) => r.json()).then(setD).catch((e) => setD({ error: e.message }));
  }, [item, tipo, det.largura, det.rendimento, det.gramatura, det.tipoMalha, grade.M, grade.G, grade.GG]);
  const malha = tipo === "MALHA";
  const th = { padding: "4px 8px", textAlign: "left", color: C.sub, fontWeight: 600, whiteSpace: "nowrap" }, td = { padding: "4px 8px", borderTop: `1px solid ${C.line}`, whiteSpace: "nowrap" };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,30,65,.35)" }} onClick={onSair}>
      <div className="rounded-xl w-full max-w-3xl max-h-[90vh] overflow-auto" style={{ background: "#fff" }} onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-3 flex items-center" style={{ background: C.navy, color: "#fff" }}>
          <b className="text-sm">Sugestão de consumo · {item || "—"}</b>
          <button onClick={onSair} className="ml-auto"><X size={16} /></button>
        </div>
        <div className="p-5 text-sm" style={{ color: C.text }}>
          <div className="flex flex-wrap items-center gap-2 mb-3 text-xs" style={{ color: C.sub }}>
            Grade (proporção):
            {["M", "G", "GG"].map((t) => <label key={t} className="flex items-center gap-1">{t}
              <input value={grade[t]} onChange={(e) => setGrade((g) => ({ ...g, [t]: e.target.value.replace(/\D/g, "") }))} className="w-10 px-1 py-0.5 rounded text-center" style={{ border: `1px solid ${C.line}` }} /></label>)}
          </div>
          {!d ? <div className="py-6 text-center" style={{ color: C.sub }}><Search size={14} className="inline mr-1" />Consultando o banco de modelagens…</div>
          : d.error ? <div className="p-3 rounded" style={{ background: C.redSoft || "#FDECEA", color: C.red }}>{d.error}</div>
          : <>
            <div className="rounded-lg p-4 mb-4 flex flex-wrap items-center gap-6" style={{ background: C.accentSoft, border: `1px solid ${C.accent}` }}>
              <div><div className="text-xs" style={{ color: C.sub }}>Consumo sugerido</div>
                <div className="text-2xl font-bold" style={{ color: C.accent }}>{malha ? `${nf(d.gg?.pcKg, 2)} pç/kg` : `${nf(d.gg?.metros)} m/peça`}</div></div>
              <div className="text-xs" style={{ color: C.sub }}>encaixe só de <b>GG</b> (margem de erro) · {nf(d.gg?.metros)} m/peça{malha && d.gg?.kg != null ? ` · ${nf(d.gg.kg)} kg/peça` : ""}, com {Math.round(d.margem * 100)}% de margem
                <br />referência: média da grade {Object.entries(grade).filter(([, q]) => Number(q) > 0).map(([t, q]) => `${q}${t}`).join(" : ")} = {malha ? `${nf(d.pcKg, 2)} pç/kg` : `${nf(d.metros)} m/peça`}</div>
            </div>
            {d.aviso && <div className="p-2 rounded mb-3 text-xs" style={{ background: "#FFF6DD", color: "#8A5A00" }}>{d.aviso}</div>}
            <div className="font-semibold mb-1" style={{ color: C.navy }}>De onde vem a conta</div>
            <ol className="list-decimal pl-5 space-y-1 text-xs mb-3" style={{ color: C.text }}>
              <li>Pedidos com <b>{d.palavras.join(" ")}</b>{d.palavrasItem && d.palavrasItem.length > d.palavras.length ? <> (sem "{d.palavrasItem.slice(d.palavras.length).join(" ")}", que não tinha mapa)</> : null} em {malha ? "malha" : "tecido plano"} → {d.modelagens} modelagem(ns) com mapa de tecido principal no banco do PCP ({d.base.length} referência(s), abaixo).</li>
              <li>Cada consumo vira área de {malha ? "malha" : "tecido"} por peça: largura × m/peça (tubular conta a largura em dobro). Mediana: <b>{nf(d.area)} m²/peça</b>.</li>
              <li>Na largura do artigo desta FPP ({d.largura ? `${nf(d.largura, 2)} m${d.tubular ? " tubular = " + nf(d.larguraEfetiva, 2) + " m aberta" : ""}` : "sem largura"}): {nf(d.area)} ÷ {nf(d.larguraEfetiva, 2)} = <b>{nf(d.largura ? d.area / d.larguraEfetiva : null)} m/peça</b> (consumo médio do banco ≈ tamanho G).</li>
              <li>Entre tamanhos: {nf(d.passo * 100, 1)}% por tamanho ({d.passoDoBanco ? "dos mapas com grade" : "padrão, nenhum mapa com grade"}). Por margem de erro, o sugerido é o de um <b>encaixe só de GG</b> (G + {nf(d.passo * 100, 1)}%) + {Math.round(d.margem * 100)}% de margem; a média da grade fica como referência.</li>
              {malha && <li>Metros → kg pelo rendimento do artigo: <b>{nf(d.rendimentoM, 2)} m/kg</b>{d.rendimentoCalculado ? " (calculado: 1000 ÷ largura ÷ gramatura)" : ""}; pç/kg = m/kg ÷ m/peça.</li>}
            </ol>
            <table className="w-full text-xs mb-3"><thead><tr><th style={th}>Tamanho</th><th style={th}>Peso na grade</th><th style={th}>m/peça</th>{malha && <th style={th}>kg/peça</th>}{malha && <th style={th}>pç/kg</th>}</tr></thead>
              <tbody>{d.tamanhos.map((x) => <tr key={x.tam}><td style={td}>{x.tam}</td><td style={td}>{x.qtd}</td><td style={td}>{nf(x.metros)}</td>{malha && <td style={td}>{nf(x.kg)}</td>}{malha && <td style={td}>{nf(x.pcKg, 2)}</td>}</tr>)}
                <tr><td style={{ ...td, fontWeight: 700 }}>Média da grade</td><td style={td}></td><td style={{ ...td, fontWeight: 700 }}>{nf(d.metros)}</td>{malha && <td style={{ ...td, fontWeight: 700 }}>{nf(d.kg)}</td>}{malha && <td style={{ ...td, fontWeight: 700 }}>{nf(d.pcKg, 2)}</td>}</tr></tbody></table>
            <div className="font-semibold mb-1" style={{ color: C.navy }}>Referências usadas</div>
            <table className="w-full text-xs mb-2"><thead><tr><th style={th}>Modelagem</th><th style={th}>Exemplo</th><th style={th}>Tipo · largura</th><th style={th}>m/peça</th><th style={th}>m²/peça</th><th style={th}>Mapas</th></tr></thead>
              <tbody>{d.base.map((b, i) => <tr key={i}><td style={td}>{b.modelagem}</td><td style={{ ...td, whiteSpace: "normal" }}>{b.exemplo}</td><td style={td}>{b.tipo} {nf(b.largura, 2)} m</td><td style={td}>{nf(b.consumoMedio)}</td><td style={td}>{nf(b.area)}</td><td style={td}>{b.mapas}</td></tr>)}</tbody></table>
            <div className="text-[11px]" style={{ color: C.sub }}>Estimativa a partir de peças parecidas — confirme com um encaixe real quando o pedido fechar.</div>
          </>}
        </div>
        <div className="px-5 py-3 flex justify-end gap-2" style={{ borderTop: `1px solid ${C.line}` }}>
          <button onClick={() => onFechar(null)} className="px-3 py-1.5 rounded text-sm font-semibold" style={{ border: `1px solid ${C.line}`, color: C.sub }}>Cancelar</button>
          <button onClick={() => onFechar(malha ? d.gg?.pcKg : d.gg?.metros)} disabled={!d || d.error || (malha ? d.gg?.pcKg == null : d.gg?.metros == null)} className="ce-bt ce-bt-p px-3 py-1.5 rounded text-sm font-semibold text-white"
            style={{ background: C.accent, opacity: !d || d.error || (malha ? d.gg?.pcKg == null : d.gg?.metros == null) ? 0.5 : 1 }}>Adotar esse consumo</button>
        </div>
      </div>
    </div>
  );
}

function ConsumoPcpAviso({ fppId, clienteId, item, artigo, artigoForro, tipo, rendAtual, forroAtual, onUsar, user }) {
  const [l, setL] = React.useState([]);
  const [visto, setVisto] = React.useState({});
  React.useEffect(() => {
    if (!fppId && !(item && artigo)) { setL([]); return; }
    const q = new URLSearchParams({ ...(fppId ? { fppId } : {}), ...(clienteId ? { clienteId } : {}), item: item || "", artigo: artigo || "" });
    fetch(`/api/compras/consumo-pcp?${q}`).then((r) => r.json()).then((x) => setL(Array.isArray(x) ? x : [])).catch(() => setL([]));
  }, [fppId, clienteId, item, artigo]);
  const malha = tipo === "MALHA";
  const nf = (v, d = 3) => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: d });
  const linhas = [];
  const vistos = new Set();
  for (const x of l) {
    if (vistos.has(x.papel)) continue; vistos.add(x.papel);
    if (x.papel === "FORRO" && artigoForro && x.artigoNome && x.artigoNome !== String(artigoForro).toUpperCase() && Number(x.fppId) !== Number(fppId)) continue;
    // o que a FPP usa, no mesmo formato do campo: malha em pç/kg, plano em m/peça
    const valBanco = x.papel === "FORRO" ? x.consumoPorPeca : malha && x.unidade === "KG" ? (x.consumoPorPeca > 0 ? 1 / x.consumoPorPeca : 0) : x.consumoPorPeca;
    const valFpp = x.papel === "FORRO" ? Number(forroAtual) || 0 : Number(rendAtual) || 0;
    if (!(valBanco > 0)) continue;
    const dif = valFpp > 0 ? Math.round(((valBanco - valFpp) / valFpp) * 100) : null;
    if (dif != null && Math.abs(dif) < 3) continue;   // bate com a FPP
    linhas.push({ x, valBanco, valFpp, dif, propria: Number(x.fppId) === Number(fppId) });
  }
  if (!linhas.length) return null;
  const un = (papel) => (papel === "FORRO" || !malha ? "m/peça" : "pç/kg");
  return (
    <div className="rounded-lg px-3 py-2 text-xs" style={{ background: C.accentSoft, border: `1px solid ${C.accent}55`, color: C.text }}>
      {linhas.map(({ x, valBanco, valFpp, dif, propria }) => visto[x.id] ? null : (
        <div key={x.id} className="flex items-center gap-2 flex-wrap py-0.5">
          <span><b style={{ color: C.accent }}>{propria ? "Consumo diferente do real" : "Sugestão de consumo real"}</b> · {x.papel === "FORRO" ? "forro" : "tecido principal"}: banco do PCP <b>{nf(valBanco, x.papel === "FORRO" || !malha ? 3 : 2)} {un(x.papel)}</b>
            {" "}({x.modelagem} · {x.tipo} {nf(x.largura, 2)} · {nf(x.mPorPeca)} m/pç com 5%{x.rendimento ? ` · ${nf(x.rendimento, 2)} m/kg` : ""}) — escolhido no levantamento do pedido {x.pedidoNumero}{x.escolhidoPor ? ` por ${x.escolhidoPor}` : ""} para o código {x.codigo}
            {valFpp > 0 ? <> · esta FPP: {nf(valFpp, x.papel === "FORRO" || !malha ? 3 : 2)} {un(x.papel)}{dif != null ? ` (${dif > 0 ? "+" : ""}${dif}%)` : ""}</> : null}</span>
          <button onClick={() => onUsar(x.papel, Math.round(valBanco * (x.papel === "FORRO" || !malha ? 1000 : 100)) / (x.papel === "FORRO" || !malha ? 1000 : 100))} className="ce-bt px-2 py-0.5 rounded font-semibold" style={{ background: C.accent, color: "#fff" }}>Usar o do banco</button>
          {propria && <button onClick={() => { setVisto((v) => ({ ...v, [x.id]: true })); fetch("/api/compras/consumo-pcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: x.id, quem: [user?.nome, user?.sobrenome].filter(Boolean).join(" ") }) }).catch(() => null); }} className="px-2 py-0.5 rounded" style={{ border: `1px solid ${C.line}`, color: C.sub, background: "#fff" }}>Manter a FPP</button>}
        </div>))}
    </div>
  );
}
