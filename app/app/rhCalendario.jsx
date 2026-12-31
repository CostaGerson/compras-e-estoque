"use client";
// v1816 — calendário de obrigações do RH em lista (como a dos pedidos em andamento), mês a mês, com os comprovantes de pagamento
import React, { useState, useEffect, useRef } from "react";
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, Loader2, Upload, Download, FileText, Trash2, AlertTriangle, CheckCircle2, Receipt } from "lucide-react";
import { CoresContas as C } from "./contas";
import { confirmar, alerta } from "./dialogo";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (c) => `${MESES[Number(c.slice(5)) - 1]}/${c.slice(0, 4)}`;
const soma = (c, n) => { const [a, m] = c.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const laranja = "#C2570C", roxo = "#6D3FC4";
// verde só para comprovante disponível
export const SITUACAO = {
  COMPROVANTE: ["Comprovante disponível", C.green, C.greenSoft], PARCIAL: ["Comprovante parcial", roxo, "#EFE8FB"], PAGO: ["Pago, sem comprovante", laranja, "#FFEEDD"],
  ENVIADO: ["Enviado, aguardando pagamento", C.blue, C.blueSoft], PENDENTE: ["A enviar", C.sub, C.panel2], VENCENDO: ["Vence já", C.yellow, C.yellowSoft], ATRASADO: ["Atrasado", C.red, C.redSoft],
};
const ORDEM = ["ATRASADO", "VENCENDO", "PENDENTE", "ENVIADO", "PAGO", "PARCIAL", "COMPROVANTE"];
const Chip = ({ s, extra }) => <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap" style={{ color: SITUACAO[s][1], background: SITUACAO[s][2] }}>{SITUACAO[s][0]}{extra}</span>;
const td = "px-2 py-2 text-center whitespace-nowrap";

function Arquivo({ user, a, onExcluir }) {
  const url = `/api/fin/titulos/${a.tituloId}/anexos/${a.id}/${encodeURIComponent(a.nome)}?u=${user?.id}&nome=${encodeURIComponent(a.nome)}`;
  return (
    <div className="flex items-center gap-2 text-xs py-1.5" style={{ borderTop: `1px solid ${C.line}` }}>
      <FileText size={14} className="shrink-0" style={{ color: C.accent }} />
      <a href={url} target="_blank" rel="noreferrer" className="flex-1 min-w-0" style={{ color: C.blue, overflowWrap: "anywhere" }} title="Abrir">{a.nome}</a>
      {a.grupo === "ABATIMENTO" && <span className="text-[10px]" style={{ color: C.sub }}>guia de um funcionário, descontada desta conta</span>}
      {a.grupo === "RETORNO" && <span className="text-[10px]" style={{ color: C.sub }}>retorno do banco</span>}
      <a href={`${url}&baixar=1`} className="flex items-center gap-1 font-semibold whitespace-nowrap" style={{ color: C.accent }}><Download size={13} /> Baixar</a>
      {onExcluir && !a.grupo && <button onClick={() => onExcluir(a)} title="Excluir este arquivo" style={{ color: C.red }}><Trash2 size={13} /></button>}
    </div>
  );
}

export default function Calendario({ user, versao, onAnexar, onMudou }) {
  const [comp, setComp] = useState("");      // vazio = mês atual
  const [cal, setCal] = useState(null), [erro, setErro] = useState(""), [lendo, setLendo] = useState(false);
  const [aberto, setAberto] = useState(null), [sobre, setSobre] = useState(null), [filtro, setFiltro] = useState(null);
  const vez = useRef(0);
  const carregar = () => {
    const n = ++vez.current; setLendo(true);
    fetch(`/api/rh/calendario?u=${user.id}${comp ? `&comp=${comp}` : ""}`).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Não foi possível carregar o calendário."); return j; })
      .then((j) => { if (n === vez.current) { setCal(j); setErro(""); } }).catch((e) => { if (n === vez.current) setErro(e.message); }).finally(() => { if (n === vez.current) setLendo(false); });
  };
  useEffect(() => { carregar(); }, [comp, versao]);
  const ir = (c) => { setAberto(null); setFiltro(null); setComp(c === cal?.atual ? "" : c); };
  async function excluir(a) {
    if (!(await confirmar(`Excluir o arquivo "${a.nome}"?`))) return;
    const r = await fetch(`/api/fin/titulos/${a.tituloId}/anexos`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user?.id, anexoId: a.id }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) return alerta(x.error || "Não foi possível excluir.");
    carregar(); onMudou?.();
  }
  if (!cal) return erro ? <div className="p-3 rounded-lg text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div> : <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Carregando o calendário…</div>;
  const mes = cal.competencia, itens = cal.itens.filter((i) => !filtro || i.situacao === filtro);
  const enviar = (i, fs) => (i.onde ? alerta(i.onde) : onAnexar?.(fs || null));
  const seta = (dir, c, pode) => <button onClick={() => ir(c)} disabled={!pode} title={pode ? nomeMes(c) : dir < 0 ? `O calendário começa em ${nomeMes(cal.inicio)}` : "Mês atual"} className="p-1.5 rounded-lg" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.navy, opacity: pode ? 1 : 0.35 }}>{dir < 0 ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}</button>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <CalendarClock size={18} style={{ color: C.accent }} />
        <div className="font-bold text-sm" style={{ color: C.navy }}>Calendário de obrigações</div>
        {seta(-1, soma(mes, -1), mes > cal.inicio)}
        <div className="font-bold text-sm text-center" style={{ color: C.navy, minWidth: 120 }}>{nomeMes(mes)}</div>
        {seta(1, soma(mes, 1), mes < cal.atual)}
        {mes !== cal.atual && <button onClick={() => ir(cal.atual)} className="px-2.5 py-1 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${C.line}`, background: C.panel, color: C.navy }}>Voltar ao mês atual</button>}
        {lendo && <Loader2 size={14} className="animate-spin" style={{ color: C.sub }} />}
        <div className="flex flex-wrap gap-1.5 ml-auto">
          {ORDEM.map((s) => [s, cal.itens.filter((i) => i.situacao === s).length]).filter(([, n]) => n).map(([s, n]) => (
            <button key={s} onClick={() => setFiltro(filtro === s ? null : s)} title={filtro === s ? "Mostrar todas" : "Mostrar só estas"} className="px-2.5 py-1 rounded-full text-[11px] font-semibold" style={{ color: SITUACAO[s][1], background: SITUACAO[s][2], outline: filtro === s ? `2px solid ${SITUACAO[s][1]}` : "none" }}>{SITUACAO[s][0]}: {n}</button>
          ))}
        </div>
      </div>
      {erro && <div className="p-2 rounded-lg text-xs mb-2" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      <div className="rounded-xl overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="w-full text-sm">
          <thead><tr style={{ background: C.panel2, color: C.sub }}>{["", "Empresa", "Obrigação", "Prazo", "Status", "Documentos", "Comprovantes", "Obs.", "Ações"].map((h, k) => <th key={k} className={`px-2 py-2.5 text-xs font-semibold ${k === 2 || k === 7 ? "text-left" : "text-center"}`}>{h}</th>)}</tr></thead>
          <tbody>
            {!itens.length && <tr><td colSpan={9} className="px-3 py-6 text-center text-sm" style={{ color: C.sub }}>Nenhuma obrigação aqui.</td></tr>}
            {itens.map((i) => {
              const k = `${i.empresa}-${i.obrigacao}`, ab = aberto === k, S = SITUACAO[i.situacao], falta = ["ATRASADO", "VENCENDO", "PENDENTE"].includes(i.situacao), semQuem = i.contas.flatMap((c) => c.faltam);
              const obs = [i.critica && [C.red, i.critica], i.parcial && [C.yellow, `Falta ${i.faltam.join(" e ")}`]].filter(Boolean);
              return (
                <React.Fragment key={k}>
                  <tr onClick={() => setAberto(ab ? null : k)} className="cursor-pointer" style={{ height: 46, borderTop: `1px solid ${C.line}`, background: sobre === k ? C.accentSoft : ab ? C.panel2 : undefined, boxShadow: `inset 3px 0 0 ${S[1]}` }}
                    onDragOver={(e) => { e.preventDefault(); if (sobre !== k) setSobre(k); }} onDragLeave={() => setSobre((x) => (x === k ? null : x))}
                    onDrop={(e) => { e.preventDefault(); setSobre(null); if (e.dataTransfer?.files?.length) enviar(i, e.dataTransfer.files); }}>
                    <td className={td}>{ab ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</td>
                    <td className={`${td} text-xs font-bold`} style={{ color: C.navy }}>{i.empresa}</td>
                    <td className="px-2 py-2 text-left font-semibold" style={{ color: C.text, minWidth: 230 }}>{i.descricao}</td>
                    <td className={`${td} text-xs`} style={{ color: i.situacao === "ATRASADO" ? C.red : C.text }}>{dBR(i.prazo)}{falta && <div className="text-[10px]" style={{ color: i.dias < 0 ? C.red : C.sub }}>{i.dias < 0 ? `${-i.dias} dia(s) de atraso` : i.dias ? `faltam ${i.dias} dia(s)` : "vence hoje"}</div>}</td>
                    <td className={td}><Chip s={i.situacao} extra={i.situacao === "PARCIAL" ? ` · ${i.feitos} de ${i.total}` : ""} /></td>
                    <td className={`${td} text-xs`} style={{ color: i.anexos.length ? C.text : C.sub }}>{i.anexos.length || "—"}</td>
                    <td className={`${td} text-xs font-semibold`} style={{ color: i.comprovantes.length ? S[1] : C.sub }}>{i.comprovantes.length || "—"}</td>
                    <td className="px-2 py-1 text-left text-[11px] leading-tight" style={{ maxWidth: 300 }}>{obs.length ? obs.map(([c, t], n) => <div key={n} className="line-clamp-2" title={t} style={{ color: c }}>{t}</div>) : <span style={{ color: C.sub }}>—</span>}</td>
                    <td className={td} onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => enviar(i)} title={i.anexos.length ? "Enviar outro documento" : "Enviar documento"} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold" style={{ border: `1px solid ${falta ? S[1] : C.line}`, color: falta ? S[1] : C.navy, background: C.panel }}><Upload size={12} /> Enviar</button>
                    </td>
                  </tr>
                  {ab && (
                    <tr><td colSpan={9} className="px-4 pb-4 pt-2" style={{ background: C.panel2 }}>
                      {obs.map(([c, t], n) => <div key={n} className="flex items-start gap-1.5 text-xs mb-2" style={{ color: c }}><AlertTriangle size={13} className="shrink-0 mt-0.5" /> {t}</div>)}
                      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
                        <div>
                          <div className="text-xs font-bold mb-1" style={{ color: C.navy }}>Documentos enviados ({i.anexos.length})</div>
                          {i.anexos.map((a) => <Arquivo key={a.id} user={user} a={a} onExcluir={excluir} />)}
                          {!i.anexos.length && <div className="text-xs" style={{ color: C.sub }}>Nenhum documento. Arraste o arquivo para a linha ou clique em Enviar.</div>}
                        </div>
                        <div>
                          <div className="text-xs font-bold mb-1 flex items-center gap-1" style={{ color: i.comprovantes.length ? C.green : C.navy }}>{i.comprovantes.length > 0 && <CheckCircle2 size={13} />} Comprovantes de pagamento ({i.comprovantes.length})</div>
                          {i.comprovantes.map((a) => <Arquivo key={a.id} user={user} a={a} />)}
                          {!i.comprovantes.length && <div className="text-xs" style={{ color: C.sub }}>{i.situacao === "PAGO" ? "O financeiro deu baixa sem anexar o comprovante." : "O comprovante aparece aqui quando o financeiro der baixa com ele."}</div>}
                          {i.comprovantes.length > 0 && semQuem.length > 0 && <div className="text-[11px] mt-1.5" style={{ color: roxo }}>Sem comprovante: {semQuem.join(", ")}.</div>}
                          {i.contas.length > 0 && <div className="text-[11px] mt-2" style={{ color: C.sub }}>{i.contas.map((c) => <div key={c.id}>Conta #{c.id} · {c.titulo} · {c.pago ? `paga em ${dBR(c.dataPagamento)}` : "em aberto"}{c.total > 1 ? ` · comprovantes ${c.feitos} de ${c.total}` : !c.feitos ? " · sem comprovante" : ""}</div>)}</div>}
                        </div>
                      </div>
                    </td></tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="text-[11px] mt-2" style={{ color: C.sub }}>Folha até o 3º dia útil · adiantamento e impostos até o dia 17 · iFood e consultoria RH até o dia 25. Clique na linha para ver os arquivos.</div>

      <div className="flex items-center gap-2 mt-6 mb-2">
        <Receipt size={17} style={{ color: C.accent }} />
        <div className="font-bold text-sm" style={{ color: C.navy }}>Demais comprovantes · {nomeMes(mes)}</div>
        <div className="text-xs" style={{ color: C.sub }}>rescisões, guias de funcionário, recargas avulsas e outros pagamentos de pessoal feitos no mês</div>
      </div>
      <div className="rounded-xl overflow-x-auto" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <table className="w-full text-sm">
          <thead><tr style={{ background: C.panel2, color: C.sub }}>{["Empresa", "Do que se trata", "Valor", "Pago em", "Status", "Comprovante"].map((h, k) => <th key={k} className={`px-2 py-2.5 text-xs font-semibold ${k === 1 || k === 5 ? "text-left" : "text-center"}`}>{h}</th>)}</tr></thead>
          <tbody>
            {!cal.demais.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-sm" style={{ color: C.sub }}>Nenhum outro comprovante neste mês.</td></tr>}
            {cal.demais.map((c) => (
              <tr key={c.id} style={{ borderTop: `1px solid ${C.line}`, boxShadow: `inset 3px 0 0 ${c.feitos >= c.total ? C.green : roxo}` }}>
                <td className={`${td} text-xs font-bold`} style={{ color: C.navy }}>{c.empresa}</td>
                <td className="px-2 py-2 text-left font-semibold" style={{ color: C.text, minWidth: 220 }}>{c.titulo}<div className="text-[10px] font-normal" style={{ color: C.sub }}>{c.parceiro}</div></td>
                <td className={`${td} text-xs tabular-nums`}>{brl(c.valor)}</td>
                <td className={`${td} text-xs`}>{dBR(c.dataPagamento)}</td>
                <td className={td}><Chip s={c.feitos >= c.total ? "COMPROVANTE" : "PARCIAL"} extra={c.feitos >= c.total ? "" : ` · ${c.feitos} de ${c.total}`} /></td>
                <td className="px-2 py-1 text-left" style={{ minWidth: 340 }}>{c.comprovantes.map((a) => <Arquivo key={a.id} user={user} a={a} />)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
