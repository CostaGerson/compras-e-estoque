"use client";
// v732 — Integrações: token da API externa (PCP do Maycon) e os endereços que o usam, num lugar fácil de achar
import React, { useEffect, useState } from "react";
import { KeyRound, Copy, Eye, EyeOff, RefreshCw, Loader2, CheckCircle2 } from "lucide-react";
import { alerta, confirmar } from "./dialogo";
import IntegracaoEmail from "./integracaoEmail";   // v895
import IntegracaoAgenda from "./integracaoAgenda";   // API da agenda (agente externo)
// API das rotas (agente externo): mesma tela de tokens da agenda
const TXT_ROTAS = { base: "/api/rotas/tokens", titulo: "Meus tokens de rotas", campos: "Campos da demanda de rota (criar e editar)", alvo: "demanda",
  intro: <>Deixa um agente externo (ex.: Muse) ler, criar, editar, concluir e cancelar demandas de rota e montar rotas, com as <b>suas</b> permissões. Token próprio (rot_…), separado do da agenda e do PCP, no cabeçalho <code>x-api-key</code>.</> };
const TXT_PAGAR = { base: "/api/financeiro/tokens", titulo: "Meus tokens de contas a pagar", campos: "Campos da conta (criar e alterar)", alvo: "conta", nome: "Contas a pagar — Muse Igor",
  perms: [["podeAlterar", "Pode lançar e alterar (inclui anexar e rejeitar comprovante)"], ["podeBaixar", "Pode dar baixa (registrar pagamento)"]],
  intro: <>Deixa um agente externo (ex.: Muse) ler o contas a pagar e, se você marcar, lançar, alterar e dar baixa em seu nome. <b>Não exclui contas.</b> Token próprio (pag_…), no cabeçalho <code>x-api-key</code>.</> };
import { IntegracaoNort } from "./pecasProntas";   // v906
import { IntegracaoArtes } from "./artesLayouts";   // v1039 — Google Drive dos layouts
import { AtalhoModal, WhatsModal } from "./contas";   // v1032 — comprovantes: atalho do iPhone e WhatsApp da empresa
import { gerencial, temAlguma } from "@/lib/acesso";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", accent: "#FF6B1A", green: "#12A150", red: "#D92D20" };

// v895 — abas: PCP e E-mail (Resend, só master) · v1032 — Comprovantes (WhatsApp da empresa e atalho do iPhone), financeiro
export default function Integracoes({ user }) {
  const [aba, setAba] = useState("pcp");
  const fin = !!user && (gerencial(user) || temAlguma(user, "contasPagar", "contasReceber", "docsFinanceiros", "nfEntrada", "faturamento"));
  const abas = [["pcp", "PCP"], ["agenda", "Agenda"], ["rotas", "Rotas"], ...(fin ? [["pagar", "Contas a pagar"], ["comprovantes", "Comprovantes"]] : []), ...(user?.isMaster ? [["nort", "NORT"], ["email", "E-mail"], ["artes", "Artes e layouts"]] : [])];
  return (
    <div>
      <div className="text-lg font-bold mb-2" style={{ color: C.navy }}>Integrações</div>
      <div className="flex gap-1 mb-4">{abas.map(([k, t]) => <button key={k} onClick={() => setAba(k)} className="px-3 py-1.5 text-sm font-semibold rounded-md"
        style={{ background: aba === k ? "#EAF2FC" : "transparent", color: aba === k ? "#2E7CD6" : C.text }}>{t}</button>)}</div>
      {aba === "comprovantes" ? <><WhatsModal user={user} embutido /><AtalhoModal user={user} embutido /></>
        : aba === "pagar" ? <IntegracaoAgenda key="pagar" user={user} txt={TXT_PAGAR} /> : aba === "agenda" ? <IntegracaoAgenda user={user} /> : aba === "rotas" ? <IntegracaoAgenda key="rotas" user={user} txt={TXT_ROTAS} /> : aba === "email" ? <IntegracaoEmail user={user} /> : aba === "nort" ? <IntegracaoNort user={user} /> : aba === "artes" ? <IntegracaoArtes user={user} /> : <IntegracaoPcp user={user} />}
    </div>
  );
}

function IntegracaoPcp({ user }) {
  const [d, setD] = useState(null);
  const [ver, setVer] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [oc, setOc] = useState(false);
  const api = (o = {}) => fetch("/api/compras/integracao", { cache: "no-store", ...o, headers: { "x-usuario-id": String(user?.id || "") } })
    .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Erro."); return j; });
  useEffect(() => { api().then(setD).catch((e) => setD({ erro: e.message })); }, []);
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const copiar = (txt, k) => { navigator.clipboard?.writeText(txt); setCopiado(k); setTimeout(() => setCopiado(""), 1500); };
  const renovar = async () => {
    if (!(await confirmar("Gerar um token novo? O atual para de funcionar na hora: o PCP só volta a ler o ERP depois que o novo for colado lá."))) return;
    setOc(true);
    try { setD(await api({ method: "POST" })); setVer(true); } catch (e) { alerta(e.message); }
    setOc(false);
  };
  if (!d) return <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Carregando…</div>;
  if (d.erro) return <div className="text-sm" style={{ color: C.red }}>{d.erro}</div>;
  return (
    <div className="max-w-4xl">
      <div className="text-sm mb-4" style={{ color: C.sub }}>Token que o PCP (Maycon) usa para ler e gravar no ERP. É <b>um token só</b> para todos os endereços abaixo, enviado no cabeçalho <code>X-Api-Key</code>.</div>
      <div className="rounded-xl p-4 mb-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center gap-2 mb-2"><KeyRound size={16} style={{ color: C.accent }} /><span className="font-semibold" style={{ color: C.navy }}>Token da API (PCP)</span></div>
        <div className="flex items-center gap-2 flex-wrap">
          <code className="flex-1 min-w-[260px] px-3 py-2 rounded text-sm break-all" style={{ background: C.panel2, color: C.text }}>{ver ? d.token : "•".repeat(24) + String(d.token).slice(-4)}</code>
          <button onClick={() => setVer((x) => !x)} className="px-3 py-2 rounded text-sm flex items-center gap-1" style={{ border: `1px solid ${C.line}`, color: C.sub }}>{ver ? <EyeOff size={14} /> : <Eye size={14} />} {ver ? "Ocultar" : "Mostrar"}</button>
          <button onClick={() => copiar(d.token, "tk")} className="ce-bt ce-bt-p px-3 py-2 rounded text-sm font-semibold flex items-center gap-1" style={{ background: C.accent, color: "#fff" }}>{copiado === "tk" ? <CheckCircle2 size={14} /> : <Copy size={14} />} {copiado === "tk" ? "Copiado" : "Copiar token"}</button>
          {!d.fixoNoServidor && <button disabled={oc} onClick={renovar} className="ce-bt ce-bt-p ce-bt-r px-3 py-2 rounded text-sm flex items-center gap-1" style={{ border: `1px solid ${C.red}`, color: C.red }}>{oc ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Gerar novo</button>}
        </div>
        {d.fixoNoServidor && <div className="text-xs mt-2" style={{ color: C.sub }}>Token fixo no servidor (COMPRAS_EXT_TOKEN no .env): para trocar, mude no .env da VPS.</div>}
        <div className="text-xs mt-2" style={{ color: C.sub }}>No PCP: Config → Integração com o ERP. Endereço base: <b>{origem}</b></div>
      </div>
      <div className="rounded-xl overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="px-4 py-2 text-xs font-semibold" style={{ background: C.panel2, color: C.sub }}>Endereços que usam este token</div>
        {(d.endpoints || []).map((e) => (
          <div key={e.metodo + e.caminho} className="flex items-start gap-3 px-4 py-2.5 text-sm" style={{ borderTop: `1px solid ${C.line}` }}>
            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded mt-0.5" style={{ background: e.metodo === "GET" ? "#EAF2FC" : "#FFF0E6", color: e.metodo === "GET" ? "#2E7CD6" : C.accent }}>{e.metodo}</span>
            <div className="flex-1 min-w-0"><code style={{ color: C.navy }}>{e.caminho}</code><div className="text-xs" style={{ color: C.sub }}>{e.desc}</div></div>
            <button onClick={() => copiar(origem + e.caminho, e.caminho)} title="Copiar endereço completo" className="p-1" style={{ color: copiado === e.caminho ? C.green : C.sub }}>{copiado === e.caminho ? <CheckCircle2 size={14} /> : <Copy size={14} />}</button>
          </div>
        ))}
      </div>
    </div>
  );
}
