"use client";
// v501 — ADM › Facções a pagar (PCP): OS FECHADAS do Cronograma → conferência → lançamento nos terceirizados da semana
import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw, CheckCircle2, AlertTriangle, Download, Undo2, Ban, RotateCcw } from "lucide-react";
import { alerta, confirmar, perguntar } from "./dialogo";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", navy: "#001E41", accent: "#FF6B1A", accentSoft: "#FFF0E6",
  green: "#12A150", greenSoft: "#E7F6EE", red: "#D92D20", redSoft: "#FDECEA", yellow: "#C08401", yellowSoft: "#FFF6DD", blue: "#2E7CD6", blueSoft: "#EAF2FC" };
const brl = (v) => `R$ ${(Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const TIPOS = [["CAMISETA", "Camiseta"], ["POLO", "Polo"], ["MOLETOM", "Moletom"], ["JAQUETA", "Jaqueta"], ["CAMISA_SOCIAL", "Camisa social"], ["JALECO_OPERACIONAL", "Jaleco operacional"], ["CALCA_OPERACIONAL", "Calça operacional"], ["CALCA_JEANS", "Calça jeans"], ["CALCA_SOCIAL", "Calça social"]];

export default function FaccoesPcp({ user }) {
  const [d, setD] = useState(null);
  const [marc, setMarc] = useState(new Set());
  const [ajuste, setAjuste] = useState({});   // { os: { prestadorId, setor } }
  const [prest, setPrest] = useState([]);
  const [ver, setVer] = useState("abertas");
  const [oc, setOc] = useState(false);
  const carregar = () => { setD(null); fetch(`/api/fin/faccoes?u=${user.id}`).then((r) => r.json()).then((x) => { setD(x); setMarc(new Set((x.contas || []).filter((c) => !c.lancada && !c.descartada && c.prestador && c.bate !== false && !c.semTipo).map((c) => c.lancamento))); }).catch((e) => setD({ erro: e.message, contas: [] })); };
  useEffect(() => { carregar(); fetch(`/api/fin/faccoes?u=${user.id}&lista=1`).then((r) => r.json()).then((x) => setPrest(Array.isArray(x) ? x : [])).catch(() => {}); }, []);
  // v669 — chave = lancamento ("12", "12-1"); A lançar sem as descartadas; Todas mostra descartadas com o motivo
  const contas = (d?.contas || []).filter((c) => (ver === "abertas" ? !c.lancada && !c.descartada : ver === "lancadas" ? c.lancada : true));
  const pend = (d?.contas || []).filter((c) => !c.lancada && !c.descartada);
  const lanc = (d?.contas || []).filter((c) => c.lancada);
  const [marcL, setMarcL] = useState(new Set());   // marcadas em Lançadas (estorno em lote)
  const tog = (k) => setMarc((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const togL = (k) => setMarcL((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const tot = pend.filter((c) => marc.has(c.lancamento)).reduce((s, c) => s + c.valorLiquido, 0);
  const acao = async (acaoNome, chaves, motivo) => {
    setOc(true);
    const r = await fetch("/api/fin/faccoes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: acaoNome, chaves, motivo }) });
    const x = await r.json().catch(() => ({}));
    setOc(false);
    if (!r.ok) return alerta(x.error || "Erro.");
    const err = (x.resultados || []).filter((y) => !y.ok);
    if (err.length) await alerta(`Não feito:\n${err.map((y) => `OS ${y.lancamento}: ${y.erro}`).join("\n")}`);
    setMarcL(new Set()); carregar();
  };
  const estornar = async (lista) => {
    if (!lista.length) return;
    const pagas = lista.filter((c) => c.paga);
    if (pagas.length) return alerta(`Não dá para estornar conta já paga (com baixa). Cancele a baixa antes:\n${pagas.map((c) => `OS ${c.lancamento} · ${c.prestador?.nome || c.faccao} · ${brl(c.valorLiquido)}`).join("\n")}`);
    const motivo = await perguntar(`Estornar ${lista.length} lançamento(s)?\n\n${lista.map((c) => `OS ${c.lancamento} · ${c.prestador?.nome || c.faccao} · ${brl(c.valorLiquido)}`).join("\n")}\n\nTotal ${brl(lista.reduce((s0, c) => s0 + c.valorLiquido, 0))}. O item sai do contas a pagar e a OS volta para "A lançar".\n\nMotivo (opcional):`, "");
    if (motivo === null || motivo === undefined) return;
    acao("estornar", lista.map((c) => c.lancamento), motivo);
  };
  const descartar = async (lista) => {
    if (!lista.length) return;
    const motivo = await perguntar(`Descartar ${lista.length} OS da fila (não lança no contas a pagar)?\n\n${lista.map((c) => `OS ${c.lancamento} · ${c.faccao} · ${brl(c.valorLiquido)}`).join("\n")}\n\nElas continuam em "Todas" e podem ser reativadas.\n\nMotivo (obrigatório):`, "");
    if (motivo === null || motivo === undefined) return;
    if (String(motivo).trim().length < 3) return alerta("Escreva o motivo do descarte.");
    acao("descartar", lista.map((c) => c.lancamento), motivo);
  };
  async function lancar() {
    const esc = pend.filter((c) => marc.has(c.lancamento)).map((c) => ({ lancamento: c.lancamento, os: c.os, ...(ajuste[c.lancamento] || {}) }));
    if (!esc.length) return;
    if (esc.some((e) => !e.prestadorId && !pend.find((c) => c.lancamento === e.lancamento).prestador)) return alerta("Escolha a facção do cadastro nas OS marcadas sem facção encontrada.");
    const semT = esc.filter((e) => !e.setor && pend.find((c) => c.lancamento === e.lancamento).semTipo);
    if (semT.length) return alerta(`Escolha o tipo de peça nas OS ${semT.map((e) => e.lancamento).join(", ")} (o nome do produto não identificou).`);
    const naoBate = esc.filter((e) => pend.find((c) => c.lancamento === e.lancamento).bate === false);
    if (naoBate.length) return alerta(`Os valores não batem nas OS ${naoBate.map((e) => e.lancamento).join(", ")}. Confira no PCP (o aviso está na linha).`);
    if (!(await confirmar(`Lançar ${esc.length} OS no contas a pagar (terceirizados da semana) · total ${brl(tot)}?`))) return;
    setOc(true);
    const r = await fetch("/api/fin/faccoes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, escolhas: esc }) });
    const x = await r.json().catch(() => ({}));
    setOc(false);
    if (!r.ok) return alerta(x.error || "Erro.");
    const ok = (x.resultados || []).filter((y) => y.ok), err = (x.resultados || []).filter((y) => !y.ok);
    await alerta(`${ok.length} OS lançada(s).${err.length ? `\n\nNão lançadas:\n${err.map((y) => `OS ${y.lancamento || y.os}: ${y.erro}`).join("\n")}` : ""}`);
    carregar();
  }
  const antigas = lanc.filter((c) => c.formatoAntigo);   // v726 — lançadas como 1 × total: regravar linhas e datas
  const regravar = async () => {
    if (!(await confirmar(`Corrigir ${antigas.length} conta(s) lançada(s) no formato antigo (1 × total)?\n\n${antigas.map((c) => `OS ${c.lancamento} · ${c.prestador?.nome || c.faccao} · ${c.nItens} item(ns) · ${brl(c.valorLiquido)}${c.paga ? " · paga (só as linhas)" : ""}`).join("\n")}\n\nAs linhas passam a ser uma por item (qtd × unitário) e, nas não pagas, a data de recebimento, o prazo e a sexta do pagamento seguem o PCP.`))) return;
    acao("regravar", antigas.map((c) => c.lancamento));
  };
  const baixarLista = () => {
    const linhas = [["id", "nome", "documento", "nome_no_km", "ativo", "servicos"], ...prest.map((p) => [p.id, p.nome, p.documento, p.nomeKm || "", p.ativo ? "SIM" : "NAO", p.servicos.join(" ")])];
    const csv = linhas.map((l) => l.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" })); a.download = "faccoes-meridian.csv"; a.click();
  };
  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="flex-1 min-w-[260px]">
          <div className="text-lg font-bold" style={{ color: C.navy }}>Facções a pagar · Cronograma PCP</div>
          <div className="text-xs" style={{ color: C.sub }}>OS <b>fechadas</b> no PCP (valor travado). Confira e lance: cada OS vira um item dos <b>terceirizados da semana</b> (sexta do vencimento), com <b>uma linha por item</b> (qtd aprovada × unitário) na conta do tipo de peça. Valor = líquido (desconto do PCP vira linha negativa). Uma OS nunca é lançada duas vezes.</div>
        </div>
        <button onClick={baixarLista} className="text-xs px-3 py-1.5 rounded-md flex items-center gap-1" style={{ border: `1px solid ${C.line}`, background: C.panel }} title="Exportação única para o Cronograma: nome, documento e id interno"><Download size={13} /> Lista de facções para o PCP</button>
        <button onClick={async () => {   // previsão das facções (PREVISÃO · FACÇÃO nos terceirizados): refaz agora, sem esperar a hora cheia
          const r = await fetch("/api/fin/faccoes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "previsao" }) });
          const x = await r.json().catch(() => ({}));
          alerta(x.ok ? `Previsão atualizada: ${x.criadas} criada(s) · ${x.atualizadas} atualizada(s) · ${x.apagadas} apagada(s).` : (x.erro || x.error || "Não consegui atualizar a previsão."));
        }} className="text-xs px-3 py-1.5 rounded-md flex items-center gap-1" style={{ border: `1px solid ${C.line}`, background: C.panel }} title="Refaz as contas PREVISÃO das facções agora (sozinha, roda de hora em hora)"><RefreshCw size={13} /> Atualizar previsão</button>
        <button onClick={carregar} className="p-2 rounded-md" style={{ border: `1px solid ${C.line}`, background: C.panel }}><RefreshCw size={14} style={{ color: C.sub }} /></button>
      </div>
      <div className="flex gap-2 mb-3">
        {[["abertas", `A lançar (${pend.length})`], ["lancadas", `Lançadas (${lanc.length})`], ["todas", "Todas"]].map(([k, t]) => <button key={k} onClick={() => setVer(k)} className="px-3 py-1.5 rounded-md text-sm font-medium" style={{ background: ver === k ? "#E9EDF3" : C.panel, color: ver === k ? "#001E41" : C.sub, border: `1px solid ${ver === k ? "#C5CDD8" : C.line}` }}>{t}</button>)}
      </div>
      {antigas.length > 0 && <div className="mb-3 p-3 rounded-lg text-sm flex flex-wrap items-center gap-2" style={{ background: C.yellowSoft, color: C.yellow }}><AlertTriangle size={15} />
        <span className="flex-1">{antigas.length} conta(s) lançada(s) como <b>1 × total</b> (OS {antigas.map((c) => c.lancamento).join(", ")}). Dá para regravar com uma linha por item e as datas do PCP.</span>
        <button disabled={oc} onClick={regravar} className="ce-bt ce-bt-p px-3 py-1.5 rounded-md text-xs font-semibold" style={{ background: C.yellow, color: "#fff" }}>Corrigir lançadas</button></div>}
      {!d && <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> Lendo o Cronograma…</div>}
      {d?.erro && <div className="p-3 rounded-lg text-sm flex items-center gap-2" style={{ background: C.yellowSoft, color: C.yellow }}><AlertTriangle size={15} /> {d.erro}</div>}
      {d && !d.erro && !contas.length && <div className="text-sm py-8 text-center rounded-lg" style={{ color: C.sub, background: C.panel, border: `1px solid ${C.line}` }}>Nenhuma OS {ver === "abertas" ? "fechada a lançar" : "aqui"}.</div>}
      {contas.length > 0 && (
        <div className="rounded-lg overflow-hidden" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
          <table className="w-full text-xs" data-sem-ordenar>
            <thead><tr style={{ color: C.sub, background: C.panel2 }}>
              {["", "OS", "Facção (PCP → cadastro)", "Pedido / item", "Serviço · tipo de peça", "Qtd env./aprov.", "Bruto", "Descontos", "Líquido", "Vencimento", ""].map((h, k) => <th key={k} className="px-2 py-2 text-left font-semibold">{h}</th>)}
            </tr></thead>
            <tbody>
              {contas.map((c) => {
                const aj = ajuste[c.lancamento] || {};
                const setA = (k, v) => setAjuste((m) => ({ ...m, [c.lancamento]: { ...m[c.lancamento], [k]: v } }));
                const semF = !c.prestador && !aj.prestadorId;
                return (
                  <tr key={c.lancamento} style={{ borderTop: `1px solid ${C.line}`, background: c.lancada ? C.greenSoft : c.descartada ? C.panel2 : semF ? C.redSoft : undefined, opacity: c.descartada ? 0.75 : 1 }}>
                    <td className="px-2 py-2">{!c.lancada && !c.descartada ? <input type="checkbox" checked={marc.has(c.lancamento)} onChange={() => tog(c.lancamento)} />
                      : c.lancada && ver === "lancadas" ? <input type="checkbox" checked={marcL.has(c.lancamento)} onChange={() => togL(c.lancamento)} disabled={c.paga} title={c.paga ? "Paga — cancele a baixa para estornar" : ""} /> : null}</td>
                    <td className="px-2 py-2 font-bold" style={{ color: C.navy }}>{c.lancamento}{c.status === "PARCIAL" && <div className="font-semibold text-[10px]" style={{ color: C.yellow }}>PARCIAL {c.parcela ? `#${c.parcela}` : ""}</div>}
                      {c.jaLancadoEmPartes ? <div className="font-normal text-[10px]" style={{ color: C.sub }}>já em partes {brl(c.jaLancadoEmPartes)}</div> : null}{c.romaneio ? <div className="font-normal" style={{ color: C.sub }}>rom. {c.romaneio}</div> : null}</td>
                    <td className="px-2 py-2">
                      <div className="font-semibold">{c.faccao}</div>
                      {c.lancada ? <div style={{ color: C.green }}>{c.prestador?.nome}</div>
                        : <select value={aj.prestadorId || c.prestador?.id || ""} onChange={(e) => setA("prestadorId", e.target.value ? Number(e.target.value) : null)} className="mt-0.5 px-1 py-0.5 rounded text-xs max-w-[200px]" style={{ border: `1px solid ${semF ? C.red : C.line}` }}>
                            <option value="">— escolher no cadastro —</option>{prest.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>}
                      {c.prestador && !c.prestador.pix && <div style={{ color: C.yellow }}>sem PIX no cadastro</div>}
                      {!c.lancada && (c.avisos || []).map((x, k) => <div key={k} className="mt-0.5 flex gap-1 max-w-[260px]" style={{ color: c.bate === false ? C.red : C.yellow }}><AlertTriangle size={11} className="shrink-0 mt-0.5" /> {x}</div>)}
                    </td>
                    <td className="px-2 py-2" title={(c.linhas || []).map((l) => `${l.pedido} · ${l.item || ""}${l.tipo ? ` (${l.tipo})` : ""} · ${l.qtd} × ${brl(l.unitario)} = ${brl(l.total)}`).join("\n")}>
                      {(c.nItens || 0) > 1 ? <><div className="font-semibold">{c.nItens} itens · {(c.pedidos || []).join(", ")}</div>
                        {(c.linhas || []).filter((l) => !l.desconto).slice(0, 4).map((l, k) => <div key={k} className="truncate max-w-[240px]" style={{ color: C.sub }}>{l.qtd} × {brl(l.unitario)} · {l.item}</div>)}
                        {(c.linhas || []).filter((l) => !l.desconto).length > 4 && <div style={{ color: C.sub }}>+{c.linhas.filter((l) => !l.desconto).length - 4}…</div>}</>
                        : <><div className="font-semibold">{c.pedido || c.linhas?.[0]?.pedido || "—"}{c.itemCode ? ` · ${c.itemCode}` : ""}</div><div className="truncate max-w-[220px]" style={{ color: C.sub }} title={c.produto}>{c.produto}{c.refProduto ? ` · ${c.refProduto}` : ""}</div></>}</td>
                    <td className="px-2 py-2">{c.servico || "—"}<div>{c.grupo === "FACCAO" && !c.lancada
                      ? <select value={aj.setor || (c.semTipo ? "" : c.setor) || ""} onChange={(e) => setA("setor", e.target.value)} className="mt-0.5 px-1 py-0.5 rounded text-xs" style={{ border: `1px solid ${c.semTipo && !aj.setor ? C.red : C.line}` }} title={c.semTipo ? "Tipo de peça das linhas que o nome do produto não identificou" : "Tipo de peça principal (cada linha leva o tipo pelo nome do produto)"}>
                          {c.semTipo && <option value="">— escolher —</option>}{TIPOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
                      : <span style={{ color: C.sub }}>{c.setor}</span>}</div></td>
                    <td className="px-2 py-2">{c.qtdEnviadaTotal ?? c.quantidadeEnviada ?? "—"} / {c.qtdAprovadaTotal ?? c.quantidadeAprovada ?? "—"}{c.quantidadePerdida ? <div style={{ color: C.red }}>perda {c.quantidadePerdida}</div> : null}{c.quantidadeSegunda ? <div style={{ color: C.yellow }}>2ª {c.quantidadeSegunda}</div> : null}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{brl(c.valorBruto)}{(c.nItens || 0) <= 1 && <div style={{ color: C.sub }}>{brl(c.linhas?.[0]?.unitario ?? c.valorUnitario)}/pç</div>}</td>
                    <td className="px-2 py-2" style={{ color: C.red }}>{(c.descontos || []).map((x, k) => <div key={k} className="whitespace-nowrap">{x.motivo} {brl(x.valor)}</div>)}</td>
                    <td className="px-2 py-2 font-bold whitespace-nowrap" style={{ color: C.navy }}>{brl(c.valorLiquido)}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{dBR(c.vencimento)}{c.recebimento ? <div style={{ color: C.sub }}>receb. {dBR(c.recebimento).slice(0, 5)} · prazo {c.prazoDias}</div> : null}{c.pagaEm ? <div style={{ color: C.sub }}>paga dia {dBR(c.pagaEm).slice(0, 5)} (mensal)</div> : c.sexta ? <div style={{ color: C.sub }}>paga sexta {dBR(c.sexta).slice(0, 5)}</div> : null}</td>
                    <td className="px-2 py-2">
                      {c.lancada ? <div>
                          <span className="flex items-center gap-1 font-semibold" style={{ color: C.green }}><CheckCircle2 size={13} /> lançada{c.paga ? " · paga" : ""}</span>
                          {c.lancadaPor && <div style={{ color: C.sub }}>{c.lancadaPor}</div>}
                          {!c.paga && <button onClick={() => estornar([c])} disabled={oc} className="mt-1 flex items-center gap-1 font-semibold" style={{ color: C.red }} title="Apaga o item do contas a pagar e devolve para A lançar"><Undo2 size={12} /> estornar</button>}
                        </div>
                        : c.descartada ? <div>
                          <span className="flex items-center gap-1 font-semibold" style={{ color: C.sub }}><Ban size={12} /> descartada</span>
                          <div style={{ color: C.sub }} title={c.motivoDescarte || ""}>{c.motivoDescarte}{c.descartadaPor ? ` · ${c.descartadaPor}` : ""}</div>
                          <button onClick={() => acao("reativar", [c.lancamento])} disabled={oc} className="mt-1 flex items-center gap-1 font-semibold" style={{ color: C.blue }}><RotateCcw size={12} /> reativar</button>
                        </div>
                        : <button onClick={() => descartar([c])} disabled={oc} className="flex items-center gap-1 font-semibold" style={{ color: C.sub }} title="Tira da fila sem lançar (fica em Todas)"><Ban size={12} /> descartar</button>}
                      {(c.estornos || []).length > 0 && <div className="text-[10px] mt-0.5" style={{ color: C.yellow }} title={c.estornos.map((x) => `${x.por || "?"} ${x.em ? new Date(x.em).toLocaleString("pt-BR") : ""}${x.motivo ? ` · ${x.motivo}` : ""}`).join("\n")}>{c.estornos.length} estorno(s)</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {ver === "lancadas" && marcL.size > 0 && (
        <div className="flex items-center gap-3 sticky bottom-0 py-3" style={{ background: "#F7F8FA" }}>
          <span className="text-sm" style={{ color: C.sub }}>{marcL.size} lançamento(s) marcado(s)</span>
          <button disabled={oc} onClick={() => estornar(lanc.filter((c) => marcL.has(c.lancamento)))} className="ce-bt ce-bt-p ce-bt-r px-4 py-2 rounded-md text-sm font-semibold flex items-center gap-2" style={{ background: C.red, color: "#fff" }}><Undo2 size={14} /> Estornar marcados</button>
        </div>
      )}
      {pend.length > 0 && ver !== "lancadas" && (
        <div className="flex items-center gap-3 sticky bottom-0 py-3" style={{ background: "#F7F8FA" }}>
          {marc.size > 0 && <button disabled={oc} onClick={() => descartar(pend.filter((c) => marc.has(c.lancamento)))} className="px-3 py-2 rounded-md text-sm font-semibold flex items-center gap-1" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.sub }}><Ban size={13} /> Descartar marcadas</button>}
          <span className="text-sm" style={{ color: C.sub }}>{marc.size} OS marcada(s) · <b style={{ color: C.navy }}>{brl(tot)}</b></span>
          <button disabled={oc || !marc.size} onClick={lancar} className="ce-bt ce-bt-p px-4 py-2 rounded-md text-sm font-semibold flex items-center gap-2" style={{ background: C.accent, color: "#fff", opacity: marc.size ? 1 : 0.5 }}>{oc ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Lançar no contas a pagar</button>
        </div>
      )}
    </div>
  );
}
