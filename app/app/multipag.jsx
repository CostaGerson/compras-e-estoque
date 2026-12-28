"use client";
// v1437 — Multipag Bradesco (salários em conta-salário): PDF do lote e retorno CNAB 240
import React, { useState, useEffect } from "react";
import { Loader2, Landmark, CheckCircle2, AlertTriangle } from "lucide-react";
import { ModalContas as Modal, CoresContas as C } from "./contas";

const readB64 = (f) => new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = rej; fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.readAsDataURL(f); });
async function api(url, method = "GET", body) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Erro");
  return j;
}
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const COR = { BAIXAR: "accent", "SÓ ANEXAR": "blue", "BAIXAR E CONFIRMAR": "accent", CONFIRMAR: "blue", BAIXADO: "green", ANEXADO: "green", "RETORNO OK": "green",
  "JÁ IMPORTADO": "sub", AGENDADO: "blue", "SEM CONTA": "red", "VALOR DIFERENTE": "red", REJEITADO: "red", ERRO: "red" };
const APLICAVEL = ["BAIXAR", "SÓ ANEXAR", "BAIXAR E CONFIRMAR", "CONFIRMAR"];

export default function MultipagModal({ user, iniciais, onClose, onSalvo }) {
  const [arqs, setArqs] = useState(null);
  const [res, setRes] = useState(null);
  const [st, setSt] = useState("Lendo os arquivos…");
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState(false);
  const rodar = async (aplicar, lista = arqs) => {
    setErro(""); setSt(aplicar ? "Baixando e anexando…" : "Conferindo as contas…");
    try {
      const j = await api("/api/fin/multipag", "POST", { usuarioId: user.id, aplicar, arquivos: lista });
      setRes(j.resultados); if (aplicar) setFeito(true);
    } catch (e) { setErro(e.message); }
    setSt("");
  };
  useEffect(() => { (async () => {
    try { const l = await Promise.all([...(iniciais || [])].map(async (f) => ({ nome: f.name, conteudo: await readB64(f) }))); setArqs(l); await rodar(false, l); }
    catch (e) { setErro(e.message); setSt(""); }
  })(); }, []);
  const linhas = (res || []).flatMap((r) => r.linhas || []);
  const nAplicar = linhas.filter((l) => APLICAVEL.includes(l.situacao)).length;
  const resumo = () => {
    const c = {};
    for (const l of linhas) c[l.situacao] = (c[l.situacao] || 0) + 1;
    return Object.entries(c).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(" · ");
  };
  return (
    <Modal titulo="Multipag Bradesco · salários em conta-salário" icone={Landmark} onClose={() => (feito ? onSalvo(resumo()) : onClose())} largura={1100}
      rodape={<>
        <span className="mr-auto text-xs" style={{ color: C.sub }}>{res ? resumo() : ""}</span>
        <button onClick={() => (feito ? onSalvo(resumo()) : onClose())} className="px-4 py-2 text-sm" style={{ color: C.sub }}>{feito ? "Concluir" : "Fechar"}</button>
        {!feito && <button onClick={() => rodar(true)} disabled={!!st || !nAplicar} className="ce-bt ce-bt-p flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white" style={{ background: nAplicar ? C.accent : C.sub }}>
          {st && <Loader2 size={14} className="animate-spin" />} Confirmar {nAplicar} pagamento(s)
        </button>}
      </>}>
      {st && <div className="flex items-center gap-2 text-sm mb-3" style={{ color: C.sub }}><Loader2 size={15} className="animate-spin" /> {st}</div>}
      {erro && <div className="p-2 mb-3 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      {(res || []).map((r, k) => (
        <div key={k} className="mb-4">
          <div className="text-sm font-bold mb-1" style={{ color: C.navy }}>
            {r.arquivo} {r.tipo === "PDF" ? "· comprovantes de inclusão (lote)" : r.tipo === "RETORNO" ? `· retorno nº ${r.nsa || "?"} de ${dBR(r.dataArquivo)}` : ""}
            {r.total ? <span className="font-normal" style={{ color: C.sub }}> · total R$ {brl(r.total)}</span> : null}
          </div>
          {r.erro && <div className="p-2 rounded text-xs" style={{ background: C.redSoft, color: C.red }}>{r.erro}</div>}
          {!!r.linhas?.length && (
            <div className="rounded-xl overflow-auto" style={{ border: `1px solid ${C.line}` }}>
              <table className="w-full text-xs" style={{ borderCollapse: "collapse", minWidth: 900 }}>
                <thead><tr style={{ background: C.panel2, color: C.sub }}>
                  {["Funcionário", "Conta-salário", r.tipo === "PDF" ? "Finalidade · débito" : "Retorno do banco", "Valor", "Conta a pagar", "Situação"].map((h) => <th key={h} className={`px-2 py-2 font-semibold ${h === "Valor" ? "text-right" : "text-left"}`}>{h}</th>)}
                </tr></thead>
                <tbody>{r.linhas.map((l, i) => {
                  const cor = C[COR[l.situacao] || "sub"] || C.sub;
                  return (
                    <tr key={i} style={{ borderTop: `1px solid ${C.line}`, verticalAlign: "top" }}>
                      <td className="px-2 py-1.5 font-semibold">{l.nome}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{l.agencia} | {l.conta}{l.cadastro ? <div className="text-[10px]" style={{ color: l.cadastro === "CONTA DO CADASTRO" ? C.green : C.sub }}>{l.cadastro.toLowerCase()}</div> : null}</td>
                      <td className="px-2 py-1.5">{r.tipo === "PDF" ? <>{l.finalidade || "—"} · {dBR(l.dataDebito)}</>
                        : <><span className="font-semibold" style={{ color: l.retorno === "PAGO" ? C.green : l.retorno === "AGENDADO" ? C.blue : C.red }}>{l.retorno}</span> · {dBR(l.data)}<div style={{ color: C.sub }}>{l.descricao}</div>{l.autenticacao && <div className="text-[10px]" style={{ color: C.sub }}>aut. {l.autenticacao}</div>}</>}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{brl(l.valor)}</td>
                      <td className="px-2 py-1.5">{l.alvo ? <>{l.alvo.conta}<div style={{ color: C.sub }}>{l.alvo.pessoa} · R$ {brl(l.alvo.valor)} · vence {dBR(l.alvo.vencimento)}{l.alvo.pago ? " · já pago" : ""}</div></> : <span style={{ color: C.sub }}>—</span>}</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-bold" style={{ color: cor }}>
                          {["BAIXADO", "ANEXADO", "RETORNO OK"].includes(l.situacao) ? <CheckCircle2 size={12} /> : COR[l.situacao] === "red" ? <AlertTriangle size={12} /> : null}{l.situacao}
                        </span>
                        {l.obs && <div className="text-[10px] whitespace-normal" style={{ color: C.sub, maxWidth: 220 }}>{l.obs}</div>}
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
        </div>
      ))}
      {res && !feito && <div className="text-[11px]" style={{ color: C.sub }}>
        PDF: cada comprovante vira um arquivo próprio, anexado na conta do funcionário, que é baixada na data do débito. Retorno: o .RET é anexado na conta de cada funcionário e a conta fica marcada com o retorno do banco (pago, agendado ou rejeitado). O funcionário é achado pela conta-salário do cadastro do RH ou pelo nome.
      </div>}
    </Modal>
  );
}
