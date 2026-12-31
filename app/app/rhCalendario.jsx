"use client";
// v1816 — calendário de obrigações do RH em lista (como a dos pedidos em andamento), mês a mês, com os comprovantes de pagamento
// v1817 — mesma cara da lista de pedidos da Operação: fontes, negritos, alinhamento, chips, filtros no título e botões de ação
import React, { useState, useEffect, useRef } from "react";
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Loader2, Upload, Download, FileText, Filter, Trash2, AlertTriangle } from "lucide-react";
import { CoresContas as C } from "./contas";
import { confirmar, alerta } from "./dialogo";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (c) => `${MESES[Number(c.slice(5)) - 1]}/${c.slice(0, 4)}`;
const soma = (c, n) => { const [a, m] = c.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const laranja = "#C2570C", roxo = "#6D3FC4";
// verde só para comprovante disponível · v1817 — chips como os da Operação: fundo cinza, só a letra tem cor
export const SITUACAO = {
  COMPROVANTE: ["Comprovante disponível", C.green], PARCIAL: ["Comprovante parcial", roxo], PAGO: ["Pago, sem comprovante", laranja],
  ENVIADO: ["Enviado, aguardando pagamento", C.blue], PENDENTE: ["A enviar", C.sub], VENCENDO: ["Vence já", C.yellow], ATRASADO: ["Atrasado", C.red],
};
const ORDEM = ["ATRASADO", "VENCENDO", "PENDENTE", "ENVIADO", "PAGO", "PARCIAL", "COMPROVANTE"];
const CHIP = "inline-block text-[11px] leading-4 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap";
const Chip = ({ cor, children, titulo }) => <span title={titulo} className={CHIP} style={{ color: cor, background: C.panel2 }}>{children}</span>;
const ChipSit = ({ s, extra }) => <Chip cor={SITUACAO[s][1]}>{SITUACAO[s][0]}{extra}</Chip>;
const th = "px-3 py-2 font-semibold whitespace-nowrap", td = "px-3 py-2 whitespace-nowrap text-center";
const link = (user, a) => `/api/fin/titulos/${a.tituloId}/anexos/${a.id}/${encodeURIComponent(a.nome)}?u=${user?.id}&nome=${encodeURIComponent(a.nome)}`;

// um arquivo → chip que abre o arquivo; vários → chip com a bolinha do total, que abre a linha (igual à coluna Documentos da Operação)
function ChipArquivos({ user, lista, cor, um, varios, abrir }) {
  if (!lista.length) return <span style={{ color: C.sub }}>—</span>;
  if (lista.length === 1) return <a href={link(user, lista[0])} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title={lista[0].nome} className={CHIP} style={{ color: cor, background: C.panel2 }}>{um}</a>;
  return <button onClick={(e) => { e.stopPropagation(); abrir(); }} title={`${lista.length} arquivos: ver todos`} className="inline-flex items-center gap-1 text-[11px] leading-4 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap" style={{ color: cor, background: C.panel2 }}>
    {varios} <span className="inline-flex items-center justify-center rounded-full text-[10px] font-bold" style={{ background: "#475467", color: "#fff", minWidth: 16, height: 16, lineHeight: "16px", padding: "0 4px" }}>{lista.length}</span></button>;
}
const Acao = ({ Ico, titulo, onClick, href, cor }) => {
  const p = { title: titulo, "aria-label": titulo, className: "inline-flex p-1.5 rounded align-middle", style: { color: cor || C.sub } };
  return href ? <a href={href} {...p} onClick={(e) => e.stopPropagation()}><Ico size={15} /></a> : <button {...p} onClick={(e) => { e.stopPropagation(); onClick(); }}><Ico size={15} /></button>;
};
function Arquivo({ user, a, onExcluir }) {
  const url = link(user, a);
  return (
    <div className="flex items-center gap-2 text-xs py-1" style={{ borderTop: `1px solid ${C.line}` }}>
      <FileText size={14} className="shrink-0" style={{ color: C.sub }} />
      <a href={url} target="_blank" rel="noreferrer" className="flex-1 min-w-0" style={{ color: C.text, overflowWrap: "anywhere" }} title="Abrir">{a.nome}</a>
      {a.grupo === "ABATIMENTO" && <span className="text-[11px]" style={{ color: C.sub }}>guia de um funcionário, descontada desta conta</span>}
      {a.grupo === "RETORNO" && <span className="text-[11px]" style={{ color: C.sub }}>retorno do banco</span>}
      <span className="inline-flex items-center whitespace-nowrap"><Acao Ico={Download} titulo="Baixar" href={`${url}&baixar=1`} />{onExcluir && !a.grupo && <Acao Ico={Trash2} titulo="Excluir este arquivo" onClick={() => onExcluir(a)} />}</span>
    </div>
  );
}

export default function Calendario({ user, versao, onAnexar, onMudou }) {
  const [comp, setComp] = useState("");      // vazio = mês atual
  const [cal, setCal] = useState(null), [erro, setErro] = useState(""), [lendo, setLendo] = useState(false);
  const [aberto, setAberto] = useState(null), [sobre, setSobre] = useState(null), [filtro, setFiltro] = useState([]), [fEmp, setFEmp] = useState([]);
  const [menu, setMenu] = useState(null), [ord, setOrd] = useState({ k: null, dir: 1 });
  const vez = useRef(0);
  const carregar = () => {
    const n = ++vez.current; setLendo(true);
    fetch(`/api/rh/calendario?u=${user.id}${comp ? `&comp=${comp}` : ""}`).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Não foi possível carregar o calendário."); return j; })
      .then((j) => { if (n === vez.current) { setCal(j); setErro(""); } }).catch((e) => { if (n === vez.current) setErro(e.message); }).finally(() => { if (n === vez.current) setLendo(false); });
  };
  useEffect(() => { carregar(); }, [comp, versao]);
  useEffect(() => {   // clicar fora fecha o filtro da coluna
    if (!menu) return; const f = () => setMenu(null);
    window.addEventListener("click", f); return () => window.removeEventListener("click", f);
  }, [menu]);
  const ir = (c) => { setAberto(null); setFiltro([]); setFEmp([]); setComp(c === cal?.atual ? "" : c); };
  async function excluir(a) {
    if (!(await confirmar(`Excluir o arquivo "${a.nome}"?`))) return;
    const r = await fetch(`/api/fin/titulos/${a.tituloId}/anexos`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user?.id, anexoId: a.id }) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) return alerta(x.error || "Não foi possível excluir.");
    carregar(); onMudou?.();
  }
  if (!cal) return erro ? <div className="p-3 rounded-lg text-sm" style={{ background: C.redSoft, color: C.red }}>{erro}</div> : <div className="flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Carregando o calendário…</div>;
  const mes = cal.competencia;
  const VAL = { empresa: (i) => i.empresa, obrigacao: (i) => i.descricao, prazo: (i) => i.prazo || "9", status: (i) => ORDEM.indexOf(i.situacao) };
  const itens = cal.itens.filter((i) => (!filtro.length || filtro.includes(i.situacao)) && (!fEmp.length || fEmp.includes(i.empresa)));
  if (ord.k) itens.sort((a, b) => { const x = VAL[ord.k](a), y = VAL[ord.k](b); return (typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * ord.dir; });
  const enviar = (i, fs) => (i.onde ? alerta(i.onde) : onAnexar?.(fs || null));
  const alternar = (k) => setAberto((x) => (x === k ? null : k));
  const seta = (dir, c, pode) => <button onClick={() => ir(c)} disabled={!pode} title={pode ? nomeMes(c) : dir < 0 ? `O calendário começa em ${nomeMes(cal.inicio)}` : "Mês atual"} className="ce-bt p-1 rounded-md">{dir < 0 ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}</button>;
  const sinal = (k) => ord.k === k && (ord.dir > 0 ? <ChevronUp size={12} /> : <ChevronDown size={12} />);
  const Th = (k, t, w, centro) => <th key={k} onClick={() => setOrd((o) => ({ k, dir: o.k === k ? -o.dir : 1 }))} className={`${centro ? "text-center" : "text-left"} ${th} cursor-pointer select-none`} style={{ width: w }}><span className="inline-flex items-center gap-1">{t}{sinal(k)}</span></th>;
  // título com filtro (seleção múltipla) e ordenação, como Status PCP na Operação
  const ThFiltro = (k, t, w, opcoes, sel, setSel, centro) => (
    <th key={k} className={`${centro ? "text-center" : "text-left"} ${th} select-none relative`} style={{ width: w }}>
      <button onClick={(e) => { e.stopPropagation(); setMenu(menu === k ? null : k); }} className="inline-flex items-center gap-1 font-semibold" style={{ color: sel.length ? C.accent : C.sub }}>
        {t}{sel.length > 0 && <span className="px-1 rounded text-[10px] font-bold" style={{ background: C.accent, color: "#fff" }}>{sel.length}</span>}<Filter size={11} />{sinal(k)}
      </button>
      {menu === k && (
        <div onClick={(e) => e.stopPropagation()} className="absolute z-30 mt-1 rounded-lg shadow-xl py-1 font-normal text-left" style={{ background: C.panel, border: `1px solid ${C.line}`, minWidth: 210, left: 0, color: C.text }}>
          {opcoes.map(([v, el, n]) => (
            <label key={v} className="flex items-center gap-2 px-3 py-1.5 cursor-pointer hover:bg-gray-50">
              <input type="checkbox" checked={sel.includes(v)} onChange={() => setSel((a) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]))} style={{ accentColor: C.accent }} />
              <span className="flex-1">{el}</span><span className="text-[11px]" style={{ color: C.sub }}>{n}</span>
            </label>
          ))}
          <div className="flex items-center gap-2 px-3 pt-1.5 mt-1 text-xs" style={{ borderTop: `1px solid ${C.line}` }}>
            <button onClick={() => setOrd({ k, dir: 1 })} className="flex items-center gap-0.5" style={{ color: C.sub }}><ChevronUp size={12} /> Ordenar</button>
            <button onClick={() => setOrd({ k, dir: -1 })} className="flex items-center gap-0.5" style={{ color: C.sub }}><ChevronDown size={12} /> Inverter</button>
            <span className="flex-1" />
            {sel.length > 0 && <button onClick={() => setSel([])} className="font-semibold" style={{ color: C.navy }}>Limpar</button>}
          </div>
        </div>
      )}
    </th>
  );
  const conta = (f) => cal.itens.filter(f).length;
  const opSit = ORDEM.map((s) => [s, <ChipSit s={s} />, conta((i) => i.situacao === s)]).filter(([, , n]) => n);
  const opEmp = [...new Set(cal.itens.map((i) => i.empresa))].map((e) => [e, e, conta((i) => i.empresa === e)]);
  const falta = (i) => ["ATRASADO", "VENCENDO", "PENDENTE"].includes(i.situacao);
  const cartao = { background: C.panel, border: `1px solid ${C.line}`, overflowX: "auto" };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <div className="text-sm font-semibold" style={{ color: C.navy }}>Calendário de obrigações · {itens.length} {itens.length === 1 ? "obrigação" : "obrigações"}{filtro.length ? ` · ${filtro.map((s) => SITUACAO[s][0].toLowerCase()).join(", ")}` : ""}</div>
        {lendo && <Loader2 size={14} className="animate-spin" style={{ color: C.sub }} />}
        <div className="flex items-center gap-1.5 ml-auto">
          {mes !== cal.atual && <button onClick={() => ir(cal.atual)} className="ce-bt ce-bt-p px-2.5 py-1.5 rounded text-sm">Voltar ao mês atual</button>}
          {seta(-1, soma(mes, -1), mes > cal.inicio)}
          <div className="font-semibold text-sm text-center" style={{ color: C.navy, minWidth: 116 }}>{nomeMes(mes)}</div>
          {seta(1, soma(mes, 1), mes < cal.atual)}
        </div>
      </div>
      {erro && <div className="p-2 rounded-lg text-xs mb-2" style={{ background: C.redSoft, color: C.red }}>{erro}</div>}
      <div className="rounded-lg" style={{ ...cartao, paddingBottom: menu ? 200 : 0 }}>
        <table className="w-full text-sm" style={{ tableLayout: "fixed", minWidth: 1120 }}>
          <thead style={{ background: C.panel2, color: C.sub }} className="text-xs"><tr>
            {ThFiltro("empresa", "Empresa", 116, opEmp, fEmp, setFEmp)}{Th("obrigacao", "Obrigação")}{Th("prazo", "Prazo", 116, true)}{ThFiltro("status", "Status", 236, opSit, filtro, setFiltro, true)}
            <th className={`text-center ${th}`} style={{ width: 120 }}>Documentos</th><th className={`text-center ${th}`} style={{ width: 136 }}>Comprovantes</th><th className={`text-center ${th}`} style={{ width: 72 }}>Obs.</th><th className={`text-center ${th}`} style={{ width: 90 }}>Ações</th>
          </tr></thead>
          <tbody>
            {!itens.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-sm" style={{ color: C.sub }}>Nenhuma obrigação.</td></tr>}
            {itens.map((i) => {
              const k = `${i.empresa}-${i.obrigacao}`, ab = aberto === k, semQuem = i.contas.flatMap((c) => c.faltam), late = i.situacao === "ATRASADO";
              const obs = [i.critica && [C.red, i.critica], i.parcial && [C.yellow, `Falta ${i.faltam.join(" e ")}`]].filter(Boolean);
              return (
                <React.Fragment key={k}>
                  <tr onClick={() => alternar(k)} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}`, background: sobre === k ? C.accentSoft : undefined }}
                    onDragOver={(e) => { e.preventDefault(); if (sobre !== k) setSobre(k); }} onDragLeave={() => setSobre((x) => (x === k ? null : x))}
                    onDrop={(e) => { e.preventDefault(); setSobre(null); if (e.dataTransfer?.files?.length) enviar(i, e.dataTransfer.files); }}>
                    <td className="px-3 py-2 font-semibold whitespace-nowrap" style={{ color: C.navy }}>{i.empresa}</td>
                    <td className="px-3 py-2 pr-6" style={{ color: C.text }}>{i.descricao}<div className="text-[11px] truncate" style={{ color: C.sub }} title={i.contas.map((c) => `#${c.id} ${c.titulo}`).join(" · ")}>{i.contas.length ? `conta ${i.contas.map((c) => `#${c.id}`).join(", ")}` : "sem conta lançada"}</div></td>
                    <td className={td} style={{ color: late ? C.red : C.text, fontWeight: late ? 700 : 400 }}>{dBR(i.prazo)}{falta(i) && <div className="text-[11px] font-normal" style={{ color: C.sub }}>{i.dias < 0 ? `${-i.dias} dia(s) de atraso` : i.dias ? `faltam ${i.dias} dia(s)` : "vence hoje"}</div>}</td>
                    <td className={td}><ChipSit s={i.situacao} extra={i.situacao === "PARCIAL" ? ` · ${i.feitos} de ${i.total}` : ""} /></td>
                    <td className={td}><ChipArquivos user={user} lista={i.anexos} cor={C.navy} um="Abrir" varios="Arquivos" abrir={() => alternar(k)} /></td>
                    <td className={td}><ChipArquivos user={user} lista={i.comprovantes} cor={i.situacao === "COMPROVANTE" ? C.green : roxo} um="Abrir" varios="Arquivos" abrir={() => alternar(k)} /></td>
                    <td className={td}>{obs.length ? <span className="inline-flex items-center gap-1 align-middle">{obs.map(([c, t], n) => <span key={n} title={t}><AlertTriangle size={14} style={{ color: c }} /></span>)}</span> : <span style={{ color: C.sub }}>—</span>}</td>
                    <td className="px-2 py-2 text-center whitespace-nowrap"><Acao Ico={Upload} titulo={i.anexos.length ? "Enviar outro documento" : "Enviar documento"} cor={falta(i) ? C.accent : null} onClick={() => enviar(i)} /><Acao Ico={ab ? ChevronUp : ChevronDown} titulo={ab ? "Fechar os arquivos" : "Ver os arquivos"} onClick={() => alternar(k)} /></td>
                  </tr>
                  {ab && (
                    <tr><td colSpan={8} className="px-3 pb-3 pt-2" style={{ background: "#F9FAFB", borderTop: `1px solid ${C.line}` }}>
                      {obs.map(([c, t], n) => <div key={n} className="flex items-start gap-1.5 text-xs mb-2" style={{ color: c }}><AlertTriangle size={14} className="shrink-0" /> {t}</div>)}
                      <div className="grid gap-6" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
                        <div>
                          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Documentos enviados ({i.anexos.length})</div>
                          {i.anexos.map((a) => <Arquivo key={a.id} user={user} a={a} onExcluir={excluir} />)}
                          {!i.anexos.length && <div className="text-xs" style={{ color: C.sub }}>Nenhum documento. Arraste o arquivo para a linha ou clique em enviar.</div>}
                        </div>
                        <div>
                          <div className="text-xs font-semibold mb-1" style={{ color: C.sub }}>Comprovantes de pagamento ({i.comprovantes.length})</div>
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

      <div className="flex flex-wrap items-baseline gap-2 mt-6 mb-2">
        <div className="text-sm font-semibold" style={{ color: C.navy }}>Demais comprovantes · {cal.demais.length} {cal.demais.length === 1 ? "pagamento" : "pagamentos"}</div>
        <div className="text-[11px]" style={{ color: C.sub }}>rescisões, guias de funcionário, recargas avulsas e outros pagamentos de pessoal feitos em {nomeMes(mes)}</div>
      </div>
      <div className="rounded-lg" style={cartao}>
        <table className="w-full text-sm" style={{ tableLayout: "fixed", minWidth: 1000 }}>
          <thead style={{ background: C.panel2, color: C.sub }} className="text-xs"><tr>{[["Empresa", 116], ["Do que se trata"], ["Valor", 130, 1], ["Pago em", 116, 1], ["Status", 262, 1], ["Comprovantes", 136, 1], ["Ações", 90, 1]].map(([t, w, c]) => <th key={t} className={`${c ? "text-center" : "text-left"} ${th}`} style={{ width: w }}>{t}</th>)}</tr></thead>
          <tbody>
            {!cal.demais.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-sm" style={{ color: C.sub }}>Nenhum outro comprovante neste mês.</td></tr>}
            {cal.demais.map((c) => {
              const k = `d${c.id}`, ab = aberto === k, tudo = c.feitos >= c.total;
              return (
                <React.Fragment key={k}>
                  <tr onClick={() => alternar(k)} className="cursor-pointer hover:bg-gray-50" style={{ borderTop: `1px solid ${C.line}` }}>
                    <td className="px-3 py-2 font-semibold whitespace-nowrap" style={{ color: C.navy }}>{c.empresa}</td>
                    <td className="px-3 py-2 pr-6" style={{ color: C.text }}>{c.titulo}<div className="text-[11px] truncate" style={{ color: C.sub }}>{c.parceiro}</div></td>
                    <td className={`${td} tabular-nums`}>R$ {brl(c.valor)}</td>
                    <td className={td}>{dBR(c.dataPagamento)}</td>
                    <td className={td}><ChipSit s={tudo ? "COMPROVANTE" : "PARCIAL"} extra={tudo ? "" : ` · ${c.feitos} de ${c.total}`} /></td>
                    <td className={td}><ChipArquivos user={user} lista={c.comprovantes} cor={tudo ? C.green : roxo} um="Abrir" varios="Arquivos" abrir={() => alternar(k)} /></td>
                    <td className="px-2 py-2 text-center whitespace-nowrap">{c.comprovantes.length === 1 && <Acao Ico={Download} titulo="Baixar o comprovante" href={`${link(user, c.comprovantes[0])}&baixar=1`} />}<Acao Ico={ab ? ChevronUp : ChevronDown} titulo={ab ? "Fechar os arquivos" : "Ver os arquivos"} onClick={() => alternar(k)} /></td>
                  </tr>
                  {ab && <tr><td colSpan={7} className="px-3 pb-3 pt-2" style={{ background: "#F9FAFB", borderTop: `1px solid ${C.line}` }}>{c.comprovantes.map((a) => <Arquivo key={a.id} user={user} a={a} />)}</td></tr>}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
