"use client";
// v1196 — Boletos Bradesco pelo ERP: emitir boleto, alterar vencimento/valor, abatimento, baixa, protesto e sustação
//   das contas marcadas; instruções esperando remessa; gerar o arquivo .REM (padrão do KM) e imprimir boletos.
import React, { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Loader2, X, Download, Printer, Trash2, FileCode2 } from "lucide-react";
import { alerta, confirmar } from "./dialogo";
import dynamic from "next/dynamic";
const Transmissao = dynamic(() => import("./transmissao"), { ssr: false });   // v1420 — mesmo transmissor de arquivos do Financeiro

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150", red: "#D92D20", amber: "#B54708" };
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dBR = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
const dHora = (s) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "") : "—");   // v1747
const ST = { PENDENTE: ["esperando remessa", C.amber], ENVIADA: ["enviada ao banco", C.navy], CONFIRMADA: ["confirmada", C.green], REJEITADA: ["REJEITADA", C.red] };
const ACOES = [["REGISTRO", "Emitir boleto"], ["VENCIMENTO", "Alterar vencimento"], ["VALOR", "Alterar valor"], ["ABATIMENTO", "Conceder abatimento"], ["CANC_ABATIMENTO", "Cancelar abatimento"],
  ["BAIXA", "Baixar / cancelar boleto"], ["PROTESTO", "Protestar"], ["SUSTAR", "Sustar protesto e baixar"]];

export default function BoletosModal({ user, marcados = [], onClose }) {
  const [d, setD] = useState(null), [st, setSt] = useState(""), [acao, setAcao] = useState(marcados.some((t) => !t.nossoNumero) ? "REGISTRO" : "VENCIMENTO");
  const [venc, setVenc] = useState(""), [valor, setValor] = useState(""), [cfg, setCfg] = useState(null);
  const carregar = () => fetch(`/api/fin/boletos?u=${user.id}`).then((r) => r.json()).then((x) => { setD(x); setCfg(x.config); }).catch(() => setD({ instrucoes: [], remessas: [] }));
  useEffect(() => { carregar(); }, []);
  const post = (corpo) => fetch("/api/fin/boletos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then((r) => r.json()).catch((e) => ({ error: e.message }));

  const aplicar = async () => {
    if (!marcados.length) return alerta("Marque as contas a receber na lista antes de abrir a cobrança.");
    const dados = acao === "VENCIMENTO" ? { vencimento: venc } : acao === "VALOR" ? { valor: Number(String(valor).replace(/\./g, "").replace(",", ".")) } : acao === "ABATIMENTO" ? { abatimento: Number(String(valor).replace(/\./g, "").replace(",", ".")) } : {};
    if (acao === "VENCIMENTO" && !venc) return alerta("Informe o novo vencimento.");
    if (["VALOR", "ABATIMENTO"].includes(acao) && !(dados.valor || dados.abatimento)) return alerta("Informe o valor.");
    const nome = ACOES.find((a) => a[0] === acao)[1];
    if (!(await confirmar(`${nome} em ${marcados.length} conta(s)? A instrução vai na próxima remessa ao Bradesco.`))) return;
    setSt("Registrando…");
    const r = await post({ acao: "instrucao", tipo: acao, ids: marcados.map((t) => t.id), dados });
    setSt("");
    if (r.erros?.length) await alerta(`${r.feitas || 0} feita(s).\n${r.erros.join("\n")}`);
    carregar();
  };
  const gerar = async () => {
    const n = (d?.instrucoes || []).filter((i) => i.status === "PENDENTE").length;
    if (!n) return alerta("Nenhuma instrução esperando remessa.");
    if (!(await confirmar(`Gerar a remessa nº ${cfg?.proxRemessa} com ${n} instrução(ões)? Depois suba o arquivo no Bradesco (Net Empresa › Cobrança › Transmissão de arquivos).`))) return;
    setSt("Gerando remessa…");
    const r = await post({ acao: "remessa" });
    setSt("");
    if (r.error) return alerta(r.error);
    window.location.href = `/api/fin/boletos?u=${user.id}&remessa=${r.remessa.id}`;
    if (r.erros?.length) alerta(`Ficaram de fora:\n${r.erros.join("\n")}`);
    carregar();
  };
  const salvarCfg = async () => { const r = await post({ acao: "config", dados: cfg }); if (r.error) return alerta(r.error); setCfg(r.config); alerta("Numeração salva."); };
  const comBoleto = marcados.filter((t) => t.nossoNumero);

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4" style={{ background: "rgba(0,0,0,.45)" }}>
      <div className="w-full max-w-5xl rounded-xl my-6 text-xs" style={{ background: C.panel, color: C.text }}>
        <div className="flex items-center px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <FileCode2 size={16} style={{ color: C.accent }} /><b className="text-sm ml-2" style={{ color: C.navy }}>Cobrança Bradesco · boletos e remessa</b>
          <button onClick={onClose} className="ml-auto"><X size={18} style={{ color: C.sub }} /></button>
        </div>
        <div className="p-4 space-y-3">
          <Sec t={`Contas marcadas (${marcados.length})`}>
            {!marcados.length ? <div style={{ color: C.sub }}>Marque as contas a receber na lista (caixa à esquerda) e abra de novo.</div> : (
              <>
                <div className="max-h-40 overflow-y-auto mb-2">{marcados.map((t) => (
                  <div key={t.id} className="flex gap-3 py-0.5"><span className="flex-1 truncate">{t.titulo} · {t.parceiro}</span><span>{dBR(t.vencimento)}</span><b>{brl(t.valor)}</b>
                    <span style={{ color: t.nossoNumero ? C.green : C.sub, width: 130 }}>{t.nossoNumero ? `boleto ${t.nossoNumero}` : "sem boleto"}</span></div>))}</div>
                <div className="flex flex-wrap items-end gap-2">
                  <label>Instrução<select value={acao} onChange={(e) => setAcao(e.target.value)} className="block mt-0.5 px-2 py-1.5 rounded-md" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>{ACOES.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></label>
                  {acao === "VENCIMENTO" && <label>Novo vencimento<input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} className="block mt-0.5 px-2 py-1 rounded-md" style={{ background: C.panel2, border: `1px solid ${C.line}` }} /></label>}
                  {["VALOR", "ABATIMENTO"].includes(acao) && <label>{acao === "VALOR" ? "Novo valor" : "Abatimento"} (R$)<input value={valor} onChange={(e) => setValor(e.target.value)} className="block mt-0.5 px-2 py-1 rounded-md" style={{ width: 120, background: C.panel2, border: `1px solid ${C.line}` }} /></label>}
                  <button onClick={aplicar} disabled={!!st} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg font-semibold text-white" style={{ background: C.accent }}>Aplicar às marcadas</button>
                  {comBoleto.length > 0 && <a href={`/api/fin/boletos?u=${user.id}&boletos=${comBoleto.map((t) => t.id).join(",")}`} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold" style={{ border: `1px solid ${C.navy}`, color: C.navy }}><Printer size={14} /> Imprimir boletos ({comBoleto.length})</a>}
                </div>
                <div className="mt-2" style={{ color: C.sub }}>A conta já muda no sistema (vencimento, valor). O banco recebe a instrução pela remessa, e o retorno confirma ou rejeita.</div>
              </>)}
          </Sec>

          <Sec t="Instruções">
            {!d ? <div style={{ color: C.sub }}><Loader2 size={13} className="inline animate-spin" /> carregando…</div> : !d.instrucoes.length ? <div style={{ color: C.sub }}>Nenhuma instrução em andamento.</div> : (
              <table className="w-full"><tbody>{d.instrucoes.map((i) => (
                <tr key={i.id} style={{ borderTop: `1px solid ${C.line}` }}>
                  <td className="py-1">{d.tipos?.[i.tipo] || i.tipo}{i.dados?.vencimento ? ` → ${dBR(i.dados.vencimento)}` : ""}{i.dados?.valor ? ` → ${brl(i.dados.valor)}` : ""}{i.dados?.abatimento ? ` (${brl(i.dados.abatimento)})` : ""}</td>
                  <td>{i.titulo ? `${i.titulo.titulo} · ${i.titulo.parceiro}` : `conta ${i.tituloId}`}</td>
                  <td><b style={{ color: ST[i.status]?.[1] }}>{ST[i.status]?.[0] || i.status}</b>{i.retornoTxt ? <div style={{ color: C.sub }}>{i.retornoTxt}</div> : null}</td>
                  <td className="text-right">{i.status === "PENDENTE" && <button onClick={async () => { const r = await post({ acao: "cancelar", id: i.id }); if (r.error) alerta(r.error); else { if (r.aviso) alerta(r.aviso); carregar(); } }} title="desfazer"><Trash2 size={13} style={{ color: C.sub }} /></button>}</td>
                </tr>))}</tbody></table>)}
            <div className="flex items-center gap-2 mt-2">
              <button onClick={gerar} disabled={!!st} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold text-white" style={{ background: C.navy }}><Download size={14} /> Gerar remessa</button>
              {st && <span style={{ color: C.sub }}><Loader2 size={13} className="inline animate-spin" /> {st}</span>}
              <span className="ml-auto" style={{ color: C.sub }}>O retorno do banco entra pela Transmissão de arquivos (como hoje) e confirma cada instrução.</span>
            </div>
          </Sec>

          <ApiBradesco user={user} />
          <div className="grid grid-cols-2 gap-3">
            <Sec t="Remessas geradas">
              {!d?.remessas?.length ? <div style={{ color: C.sub }}>Nenhuma ainda.</div> : d.remessas.map((r) => (
                <div key={r.id} className="flex gap-3 py-0.5"><span>nº {r.sequencial}</span><span>{r.arquivo}</span><span>{r.qtd} registro(s)</span><span style={{ color: C.sub }}>{new Date(r.createdAt).toLocaleString("pt-BR").slice(0, 17)}</span>
                  <a className="ml-auto underline" style={{ color: C.navy }} href={`/api/fin/boletos?u=${user.id}&remessa=${r.id}`}>baixar</a></div>))}
            </Sec>
            <Sec t="Numeração">
              {cfg && <div className="flex flex-wrap items-end gap-2">
                <label>Próximo nosso número<input value={cfg.proxNossoNumero} onChange={(e) => setCfg({ ...cfg, proxNossoNumero: e.target.value })} className="block mt-0.5 px-2 py-1 rounded-md" style={{ width: 130, background: C.panel2, border: `1px solid ${C.line}` }} /></label>
                <label>Próxima remessa<input value={cfg.proxRemessa} onChange={(e) => setCfg({ ...cfg, proxRemessa: e.target.value })} className="block mt-0.5 px-2 py-1 rounded-md" style={{ width: 90, background: C.panel2, border: `1px solid ${C.line}` }} /></label>
                <button onClick={salvarCfg} className="px-3 py-1.5 rounded-lg font-semibold" style={{ background: C.panel2 }}>Salvar</button>
              </div>}
              <div className="mt-2" style={{ color: C.amber }}>O KM usa a mesma sequência de remessa: se ele mandar outra remessa, ajuste aqui o próximo número (o do KM + 1). O nosso número do ERP fica numa faixa própria (a partir de 100.000).</div>
            </Sec>
          </div>
        </div>
      </div>
    </div>
  );
}
// v1438 — API de Cobrança Bradesco: credenciais, teste de conexão, webhook e log (o envio liga depois da homologação)
function ApiBradesco({ user }) {
  const [d, setD] = useState(null), [f, setF] = useState({}), [st, setSt] = useState(""), [aberto, setAberto] = useState(false);
  const carregar = () => fetch(`/api/fin/boletos?u=${user.id}&api=1`).then((r) => r.json()).then((x) => { setD(x); setF({ ambiente: x.ambiente, clientId: x.clientId || "", tokenPath: x.tokenPath }); }).catch(() => null);
  useEffect(() => { carregar(); }, []);
  const post = (corpo) => fetch("/api/fin/boletos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then((r) => r.json()).catch((e) => ({ error: e.message }));
  const salvar = async (extra = {}) => { setSt("Salvando…"); const r = await post({ acao: "apiConfig", dados: { ...f, ...extra } }); setSt(""); if (r.error) return alerta(r.error); setD(r.config); };
  const testar = async () => { setSt("Testando…"); await post({ acao: "apiConfig", dados: f }); const r = await post({ acao: "apiTestar" }); setSt(""); await alerta(r.msg || r.error || "?"); carregar(); };
  // v1805 — certificado autoassinado da homologação: gera no servidor e baixa só a parte pública
  const baixarCert = (amb) => { const a = document.createElement("a"); a.href = `/api/fin/boletos?u=${user.id}&apiCert=${amb}`; a.download = ""; document.body.appendChild(a); a.click(); a.remove(); };
  const gerarCert = async () => {
    if (d.certHml && !(await confirmar("Gerar outro certificado de homologação?\n\nO que já foi enviado ao banco deixa de valer: será preciso mandar o novo e esperar o cadastro de novo."))) return;
    setSt("Gerando o certificado…"); const r = await post({ acao: "apiCertGerar", substituir: !!d.certHml }); setSt("");
    if (r.error) return alerta(r.error);
    await carregar(); baixarCert("HOMOLOGACAO");
  };
  if (!d) return null;
  const inp = { background: C.panel2, border: `1px solid ${C.line}` };
  const t = d.ultimoTeste;
  return (
    <Sec t="API de Cobrança Bradesco · integração direta (sem remessa)">
      <div className="flex flex-wrap items-center gap-3">
        <span>Situação: <b style={{ color: d.ativo ? C.green : C.amber }}>{d.ativo ? "envio pela API ligado" : d.layoutPronto ? "desligado" : "preparação — aguardando credenciais e homologação"}</b></span>
        <span>Certificado de homologação: {d.certHml ? <b style={{ color: d.certHml.dias > 30 ? C.green : C.red }}>vence {dBR(d.certHml.ate)}</b> : <b style={{ color: C.amber }}>falta gerar</b>}</span>
        <span>Certificado A1 (produção): {d.certificado ? <b style={{ color: d.certificado.dias > 30 ? C.green : C.red }}>{d.certificado.cn?.split(":")[0]} · vence {dBR(d.certificado.ate)}</b> : <b style={{ color: C.red }}>não cadastrado (Dados › Tributário › Emitente)</b>}</span>
        <span>Conexão: {t ? <b style={{ color: t.ok ? C.green : C.red }}>{t.ok ? "OK" : "falhou"} em {new Date(t.em).toLocaleString("pt-BR").slice(0, 17)}</b> : <span style={{ color: C.sub }}>nunca testada</span>}</span>
        <button onClick={() => setAberto(!aberto)} className="ml-auto underline" style={{ color: C.navy }}>{aberto ? "fechar" : "configurar"}</button>
      </div>
      {t && !t.ok && <div className="mt-1" style={{ color: C.red }}>{t.msg}</div>}
      {aberto && <div className="mt-2 space-y-2">
        <div className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2" style={{ background: C.panel2 }}>
          <b style={{ color: C.navy }}>1. Certificado para o banco</b>
          {d.certHml && <button onClick={() => baixarCert("HOMOLOGACAO")} className="ce-bt-p px-3 py-1.5 rounded-lg font-semibold text-white" style={{ background: C.navy }}>Baixar certificado público</button>}
          <button onClick={gerarCert} disabled={!!st} className={d.certHml ? "underline" : "ce-bt-p px-3 py-1.5 rounded-lg font-semibold text-white"} style={d.certHml ? { color: C.sub } : { background: C.navy }}>{d.certHml ? "gerar outro" : "Gerar certificado de homologação"}</button>
          <span style={{ color: C.sub }}>{d.certHml ? `${d.certHml.cn}. Mande este arquivo ao banco; a chave privada fica guardada só no servidor.` : "O arquivo baixado vai para o banco; a chave privada fica guardada só no servidor."}</span>
        </div>
        <b className="block" style={{ color: C.navy }}>2. Client ID que o banco devolver</b>
        <div className="flex flex-wrap items-end gap-2">
          <label>Ambiente<select value={f.ambiente} onChange={(e) => setF({ ...f, ambiente: e.target.value, clientId: d.clientIds?.[e.target.value] || "" })} className="block mt-0.5 px-2 py-1.5 rounded-md" style={inp}><option value="HOMOLOGACAO">Homologação (testes)</option><option value="PRODUCAO">Produção</option></select></label>
          <label>Client ID<input value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })} className="block mt-0.5 px-2 py-1 rounded-md" style={{ ...inp, width: 260 }} /></label>
          <label>Endereço do token<input value={f.tokenPath} onChange={(e) => setF({ ...f, tokenPath: e.target.value })} className="block mt-0.5 px-2 py-1 rounded-md" style={{ ...inp, width: 220 }} /></label>
          <button onClick={() => salvar()} disabled={!!st} className="px-3 py-1.5 rounded-lg font-semibold" style={{ background: C.panel2 }}>Salvar</button>
          <button onClick={testar} disabled={!!st} className="ce-bt ce-bt-p px-3 py-1.5 rounded-lg font-semibold text-white" style={{ background: C.navy }}>Testar conexão</button>
          {st && <span style={{ color: C.sub }}><Loader2 size={13} className="inline animate-spin" /> {st}</span>}
        </div>
        <div style={{ color: C.sub }}>Servidor: {d.baseAtual}. Endereço para o banco avisar os pagamentos (webhook): <code>https://erp.meridianpro.com.br{d.webhookPath}</code></div>
        <div className="flex items-center gap-2">
          <button onClick={() => salvar({ ativo: !d.ativo })} disabled={!!st || (!d.layoutPronto && !d.ativo)} className="px-3 py-1.5 rounded-lg font-semibold" style={{ border: `1px solid ${C.line}`, color: d.layoutPronto ? C.navy : C.sub }}>{d.ativo ? "Desligar envio pela API" : "Ligar envio pela API"}</button>
          <span style={{ color: C.sub }}>{d.layoutPronto ? "Ligado: cada instrução (emitir, alterar, baixar) sai na hora pela API; o que falhar segue pela remessa." : "Liga depois da homologação com o banco. Até lá tudo segue pela remessa, como hoje."}</span>
        </div>
        {!!d.log?.length && <table className="w-full"><tbody>{d.log.map((l) => (
          <tr key={l.id} style={{ borderTop: `1px solid ${C.line}` }}><td className="py-0.5">{new Date(l.createdAt).toLocaleString("pt-BR").slice(0, 17)}</td><td>{l.operacao}</td><td>{l.tituloId ? `conta ${l.tituloId}` : ""}</td>
            <td><b style={{ color: l.ok ? C.green : C.red }}>{l.ok ? "ok" : "erro"}</b> {l.status || ""} {l.erro || ""}</td><td className="text-right" style={{ color: C.sub }}>{l.ms != null ? `${l.ms} ms` : ""}</td></tr>))}</tbody></table>}
      </div>}
    </Sec>
  );
}
function Sec({ t, children }) {
  return <div className="rounded-lg p-3" style={{ border: `1px solid ${C.line}` }}><div className="text-[11px] font-bold uppercase tracking-wide mb-2" style={{ color: C.navy }}>{t}</div>{children}</div>;
}

// v1275 — guia Remessa (Contas a receber): todo boleto emitido e toda alteração de conta com boleto (vencimento, valor,
//   baixa) espera aqui; o financeiro seleciona e gera o arquivo CNAB 400 (.REM) para subir no Bradesco. O retorno do banco confirma.
export function RemessaBradesco({ user }) {
  // v1754 — clicar na remessa abre abaixo dela as operações do arquivo
  const [aberta, setAberta] = useState(null), [ops, setOps] = useState({});
  const abrirRemessa = async (id) => {
    if (aberta === id) return setAberta(null);
    setAberta(id); setOps((o) => ({ ...o, [id]: null }));
    const x = await fetch(`/api/fin/boletos?u=${user.id}&operacoes=${id}`).then((y) => y.json()).catch((e) => ({ error: e.message }));
    setOps((o) => ({ ...o, [id]: x }));
  };
  const [d, setD] = useState(null), [sel, setSel] = useState([]), [st, setSt] = useState("");
  const carregar = () => fetch(`/api/fin/boletos?u=${user.id}&lista=remessa`).then((r) => r.json()).then((x) => { setD(x); setSel((s) => s.filter((id) => (x.pendentes || []).some((i) => i.id === id))); }).catch(() => setD({ pendentes: [], enviadas: [], remessas: [] }));
  useEffect(() => { carregar(); }, []);
  const post = (corpo) => fetch("/api/fin/boletos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, ...corpo }) }).then((r) => r.json()).catch((e) => ({ error: e.message }));
  const pend = d?.pendentes || [];
  const escolhidas = pend.filter((i) => sel.includes(i.id));
  const total = escolhidas.reduce((a, i) => a + (i.tipo === "REGISTRO" ? Number(i.conta?.valor || 0) : 0), 0);
  // v1320 — a remessa sai SEMPRE com o nome original (CBDDMMNN.REM): o navegador poria " (1)" ao baixar de novo e o Bradesco recusa.
  //   Com o "Salvar como" do Chrome/Edge, o arquivo é gravado com o nome exato (substituindo o anterior, se existir).
  const baixar = async (id) => {
    const url = `/api/fin/boletos?u=${user.id}&remessa=${id}`;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Remessa não encontrada.");
      const nome = (/filename="([^"]+)"/.exec(r.headers.get("content-disposition") || "") || [])[1] || "remessa.REM";
      const blob = await r.blob();
      if (window.showSaveFilePicker) {
        try {
          const h = await window.showSaveFilePicker({ suggestedName: nome, types: [{ description: "Remessa Bradesco", accept: { "text/plain": [".REM"] } }] });
          if (h.name !== nome) await alerta(`Atenção: o arquivo foi salvo como "${h.name}". O Bradesco só aceita o nome ${nome}.`);
          const w = await h.createWritable(); await w.write(blob); await w.close();
          return;
        } catch (e) { if (e?.name === "AbortError") return; }   // cancelou: não baixa
      }
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      await alerta(`Remessa ${nome} baixada. Se o navegador salvou como "${nome.replace(/\.REM$/, "")} (1).REM", apague o arquivo antigo da pasta Downloads e renomeie para ${nome} antes de enviar ao Bradesco.`);
    } catch (e) { alerta(e.message); }
  };
  const gerar = async () => {
    if (!escolhidas.length) return alerta("Selecione as cobranças que vão nesta remessa.");
    if (!(await confirmar(`Gerar a remessa nº ${d?.config?.proxRemessa} com ${escolhidas.length} instrução(ões)${total ? ` · ${brl(total)} em boletos novos` : ""}?\n\nO KM usa a mesma numeração: a última remessa do KM importada no ERP é a nº ${d?.config?.ultimaKm?.n || "—"}${d?.config?.ultimaKm?.nome ? ` (${d.config.ultimaKm.nome})` : ""}. Se o KM gerou remessa depois dela, importe-a antes (Contas a receber › Remessas) ou o banco recusa como "já processada".\n\nO arquivo vai para os downloads: suba no Bradesco (Net Empresa › Cobrança › Transmissão de arquivos).`))) return;
    setSt("Gerando a remessa…");
    const r = await post({ acao: "remessa", ids: escolhidas.map((i) => i.id) });
    setSt("");
    if (r.error) return alerta(r.error);
    baixar(r.remessa.id);
    if (r.erros?.length) await alerta(`Remessa ${r.remessa.sequencial} gerada com ${r.remessa.qtd} instrução(ões).\n\nFicaram de fora:\n${r.erros.join("\n")}`);
    setSel([]); carregar();
  };
  const desfazer = async (i) => {
    if (!(await confirmar(`Tirar "${i.nome}" de ${i.conta?.parceiro || ""} da remessa?\n\nFica 30 dias na lixeira da remessa (dá para restaurar).`))) return;
    const r = await post({ acao: "cancelar", id: i.id }); if (r.error) return alerta(r.error); if (r.aviso) alerta(r.aviso); carregar();
  };
  const detalhe = (i) => i.tipo === "VENCIMENTO" ? `vencimento ${dBR(i.dados?.de)} → ${dBR(i.dados?.vencimento)}` : i.tipo === "VALOR" ? `valor ${brl(i.dados?.de)} → ${brl(i.dados?.valor)}`
    : i.tipo === "ABATIMENTO" ? `abatimento ${brl(i.dados?.abatimento)}` : i.tipo === "BAIXA" ? (i.dados?.motivo || "baixar no banco") : i.tipo === "REGISTRO" ? `nosso nº ${i.conta?.nossoNumero || i.dados?.nossoNumero || "—"}` : "";
  if (!d) return <div className="p-6 text-center"><Loader2 size={18} className="animate-spin inline" /></div>;
  const vistar = async (corpo, txt) => { if (!(await confirmar(txt, { titulo: "Vistar crítica", okTexto: "Vistar" }))) return; const r = await post({ acao: "vistar", ...corpo }); if (r.error) return alerta(r.error); carregar(); };   // v1420
  return (
    <div className="space-y-4">
      {/* v1420 — remessas e retornos: os arquivos (retorno do Bradesco, remessa do KM…) entram aqui, como na Transmissão de arquivos do Financeiro */}
      <Transmissao user={user} onMudou={carregar} />
      <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center gap-3 mb-3 flex-wrap">
          <div className="font-semibold" style={{ color: C.navy }}>Esperando remessa · {pend.length}</div>
          <div className="text-xs" style={{ color: C.sub }}>próxima remessa nº {d.config?.proxRemessa}{d.config?.ultimaKm ? ` (última do KM importada: nº ${d.config.ultimaKm.n})` : ""} · boletos emitidos nas NFs e alterações de contas com boleto entram aqui</div>
          <div className="ml-auto flex items-center gap-2">
            {sel.length > 0 && <span className="text-sm"><b>{sel.length}</b> selecionada(s){total ? ` · ${brl(total)}` : ""}</span>}
            <button onClick={gerar} disabled={!sel.length || !!st} className="ce-bt ce-bt-p flex items-center gap-1 px-3 py-1.5 rounded text-sm font-semibold text-white" style={{ background: sel.length ? C.accent : "#F7B58F" }}>{st ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {st || "Gerar remessa"}</button>
          </div>
        </div>
        {!pend.length ? <div className="text-sm py-6 text-center" style={{ color: C.sub }}>Nenhuma cobrança esperando remessa.</div> :
        <table className="w-full text-xs">
          <thead><tr style={{ color: C.sub }}>
            <th className="text-left py-1 w-6"><input type="checkbox" checked={pend.length > 0 && pend.every((i) => sel.includes(i.id))} onChange={(e) => setSel(e.target.checked ? pend.map((i) => i.id) : [])} /></th>
            <th className="text-left">Instrução</th><th className="text-left">Cliente</th><th className="text-left">Conta</th><th className="text-left">Vencimento</th><th className="text-right">Valor</th><th className="text-left pl-3">Detalhe</th><th className="text-left">Por</th><th /></tr></thead>
          <tbody>{pend.map((i) => (
            <tr key={i.id} style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="py-1.5"><input type="checkbox" checked={sel.includes(i.id)} onChange={(e) => setSel(e.target.checked ? [...sel, i.id] : sel.filter((x) => x !== i.id))} /></td>
              <td className="font-semibold" style={{ color: i.tipo === "REGISTRO" ? C.navy : i.tipo === "BAIXA" ? C.red : C.amber }}>{i.nome}</td>
              <td>{i.conta?.parceiro || "—"}</td><td>{i.conta?.titulo || "—"}</td><td>{dBR(i.conta?.vencimento)}</td>
              <td className="text-right font-semibold">{brl(i.conta?.valor)}</td><td className="pl-3" style={{ color: C.sub }}>{detalhe(i)}</td><td style={{ color: C.sub }}>{i.criadoPorNome || "—"}</td>
              <td className="text-right whitespace-nowrap">
                {i.conta?.nossoNumero && <a href={`/api/fin/boletos?u=${user.id}&boletosPdf=${i.conta.id}&baixar=1&nome=${encodeURIComponent(`Boleto ${i.conta.numeroDoc || i.conta.id}`)}`} download className="inline-flex items-center gap-0.5 mr-2 font-semibold" style={{ color: C.red }}><FileCode2 size={12} /> PDF</a>}
                <button onClick={() => desfazer(i)} title="Tirar da remessa" style={{ color: C.sub }}><Trash2 size={13} /></button></td>
            </tr>))}</tbody>
        </table>}
      </div>
      {/* v1747 — enviadas e remessas geradas em tabela, com as mesmas colunas e cores da fila acima */}
      {(d.enviadas || []).length > 0 && <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-baseline gap-3 mb-3 flex-wrap">
          <div className="font-semibold" style={{ color: C.navy }}>Enviadas ao banco, esperando o retorno · {d.enviadas.length}</div>
          <div className="text-xs" style={{ color: C.sub }}>saem daqui quando o arquivo de retorno do Bradesco é importado</div>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-xs whitespace-nowrap">
          <thead><tr style={{ color: C.sub }}><th className="text-left py-1 pr-6">Instrução</th><th className="text-left pr-6">Cliente</th><th className="text-left pr-6">Conta</th><th className="text-right pr-6">Valor</th>
            <th className="text-left pr-6 w-full">Detalhe</th><th className="text-left pr-6">Remessa</th><th className="text-left">Gerada em</th></tr></thead>
          <tbody>{d.enviadas.slice(0, 60).map((i) => { const rem = (d.remessas || []).find((r) => r.id === i.remessaId), rej = i.status === "REJEITADA"; return (
            <tr key={i.id} style={{ borderTop: `1px solid ${C.line}`, background: rej ? "#FEF3F2" : undefined }}>
              <td className="py-1.5 pr-6 font-semibold" style={{ color: i.tipo === "REGISTRO" ? C.navy : i.tipo === "BAIXA" ? C.red : C.amber }}>{i.nome}</td>
              <td className="pr-6">{i.conta?.parceiro || "—"}</td><td className="pr-6">{i.conta?.titulo || "—"}</td>
              <td className="pr-6 text-right font-semibold tabular-nums">{brl(i.conta?.valor)}</td>
              <td className="pr-6 whitespace-normal" style={{ color: rej ? C.red : C.sub, minWidth: 180 }}>{rej ? <><b>Rejeitada:</b> {i.retornoTxt || "sem motivo informado"}{" "}
                <button onClick={() => vistar({ instrucaoId: i.id }, `Vistar a rejeição de "${i.nome}" · ${i.conta?.parceiro || ""} · ${i.conta?.titulo || ""}?\n\n${i.retornoTxt || ""}\n\nEla deixa de aparecer aqui.`)} className="font-semibold underline ml-1" style={{ color: C.navy }}>vistar</button></> : detalhe(i)}</td>
              <td className="pr-6 font-semibold">{rem ? `nº ${rem.sequencial}` : "—"}</td><td style={{ color: C.sub }}>{dHora(rem?.createdAt)}</td>
            </tr>); })}</tbody>
        </table></div>
      </div>}
      <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="font-semibold mb-3" style={{ color: C.navy }}>Remessas geradas{(d.remessas || []).length ? ` · ${d.remessas.length}` : ""}</div>
        {!(d.remessas || []).length ? <div className="text-xs" style={{ color: C.sub }}>Nenhuma remessa gerada pelo ERP ainda.</div> :
        <div className="overflow-x-auto"><table className="w-full text-xs whitespace-nowrap">
          <thead><tr style={{ color: C.sub }}><th className="text-left py-1 pr-6">Remessa</th><th className="text-left pr-6">Arquivo</th><th className="text-right pr-6">Instruções</th><th className="text-left pr-6">Gerada em</th><th className="text-left pr-6">Por</th>
            <th className="text-left pr-6 w-full">Situação</th><th /></tr></thead>
          <tbody>{d.remessas.map((r) => { const rec = /^RECUSADA /.test(r.arquivo), x = r.situacao, falta = (d.enviadas || []).filter((i) => i.remessaId === r.id && i.status === "ENVIADA").length;
            const ok = x && x.confirmadas + x.aguardando === x.total && !x.problemas.length; return (
            <Fragment key={r.id}><tr style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="py-1.5 pr-6 font-semibold"><button onClick={() => abrirRemessa(r.id)} aria-expanded={aberta === r.id} title="Ver as operações desta remessa" className="inline-flex items-center gap-1 font-semibold hover:underline" style={{ color: C.navy }}>{aberta === r.id ? <ChevronDown size={12} /> : <ChevronRight size={12} />} nº {r.sequencial}</button></td>
              <td className="pr-6"><button onClick={() => abrirRemessa(r.id)} title="Ver as operações desta remessa" className="hover:underline">{r.arquivo.replace(/^RECUSADA /, "")}</button></td>
              <td className="pr-6 text-right tabular-nums">{r.qtd}</td><td className="pr-6">{dHora(r.createdAt)}</td><td className="pr-6" style={{ color: C.sub }}>{r.criadoPorNome || "—"}</td>
              <td className="pr-6 whitespace-normal" style={{ minWidth: 200 }}>{rec ? <span className="font-semibold" style={{ color: ok ? C.green : C.red }} title={x?.problemas?.join("\n")}>{!x ? "Recusada · instruções voltaram para a fila"
                  : `Recusada · ${[`${x.confirmadas} de ${x.total} confirmada(s) pelo banco`, x.aguardando && `${x.aguardando} aguardando retorno`, x.naFila && `${x.naFila} na fila`, x.rejeitadas && `${x.rejeitadas} rejeitada(s)`, x.outras && `${x.outras} a conferir`, x.remessas.length && `reenviada na(s) remessa(s) ${x.remessas.join(", ")}`].filter(Boolean).join(" · ")}`}</span>
                : falta ? <span style={{ color: C.amber }}>{falta === r.qtd ? "Aguardando retorno" : `${falta} de ${r.qtd} aguardando retorno`}</span> : <span style={{ color: C.sub }}>Sem retorno pendente</span>}</td>
              <td className="text-right">{rec
                ? <button onClick={() => vistar({ remessaId: r.id }, `Vistar a remessa recusada nº ${r.sequencial}?${x?.problemas?.length ? `\n\nAtenção:\n${x.problemas.join("\n")}` : ""}\n\nEla deixa de aparecer aqui.`)} className="font-semibold underline" style={{ color: C.navy }}>vistar</button>
                : <button onClick={() => baixar(r.id)} className="inline-flex items-center gap-1 font-semibold" style={{ color: "#001E41" }}><Download size={12} /> Baixar de novo</button>}</td>
            </tr>{aberta === r.id && <tr><td colSpan={7} className="pb-3"><OperacoesRemessa x={ops[r.id]} detalhe={detalhe} /></td></tr>}</Fragment>); })}</tbody>
        </table></div>}
      </div>
      <LixeiraRemessa user={user} post={post} onMudou={carregar} />   {/* v1448 */}
    </div>
  );
}

// v1448 — lixeira da remessa: o que foi tirado da fila, as remessas vistadas e os arquivos de remessa excluídos ficam 30 dias
// v1754 — operações de uma remessa (abaixo da linha dela)
function OperacoesRemessa({ x, detalhe }) {
  if (!x) return <div className="p-3"><Loader2 size={14} className="animate-spin" style={{ color: C.sub }} /></div>;
  if (x.error || !x.operacoes?.length) return <div className="p-3" style={{ color: x.error ? C.red : C.sub }}>{x.error || "O arquivo não tem operações."}</div>;
  const sit = (o) => (o.status === "PENDENTE" ? ["voltou para a fila", C.amber] : o.status === "ENVIADA" ? [o.outraRemessa ? "reenviada em outra remessa" : "aguardando retorno", C.amber] : o.status === "CANCELADA" ? ["cancelada", C.sub] : ST[o.status] || ["—", C.sub]);
  return (
    <div className="rounded-lg px-3 py-2 ml-4" style={{ background: C.panel2 }}>
      <table className="w-full text-xs">
        <thead><tr style={{ color: C.sub }}><th className="text-left py-1 pr-6">Operação</th><th className="text-left pr-6">Cliente</th><th className="text-left pr-6">Conta</th><th className="text-left pr-6">Vencimento</th><th className="text-right pr-6">Valor</th><th className="text-left pr-6 w-full">Detalhe</th><th className="text-left">Situação</th></tr></thead>
        <tbody>{x.operacoes.map((o) => { const [t, cor] = sit(o); return (
          <tr key={o.id} style={{ borderTop: `1px solid ${C.line}` }}>
            <td className="py-1.5 pr-6 font-semibold" style={{ color: o.tipo === "REGISTRO" ? C.navy : o.tipo === "BAIXA" ? C.red : C.amber }}>{o.nome}</td>
            <td className="pr-6">{o.conta.parceiro}</td><td className="pr-6">{o.conta.titulo}</td><td className="pr-6">{dBR(o.conta.vencimento) || "—"}</td>
            <td className="pr-6 text-right font-semibold tabular-nums">{brl(o.conta.valor)}</td>
            <td className="pr-6 whitespace-normal" style={{ color: C.sub, minWidth: 180 }}>{detalhe(o)}</td>
            <td className="font-semibold" style={{ color: cor }}>{t}{o.status === "REJEITADA" && o.retornoTxt && <div className="font-normal whitespace-normal">{o.retornoTxt}</div>}</td>
          </tr>); })}</tbody>
      </table>
    </div>);
}

function LixeiraRemessa({ user, post, onMudou }) {
  const [l, setL] = useState(null), [ab, setAb] = useState(false);
  const ler = () => fetch(`/api/fin/boletos?u=${user.id}&lista=lixeira`).then((r) => r.json()).then((x) => setL(x.itens || [])).catch(() => setL([]));
  useEffect(() => { if (ab) ler(); }, [ab]);
  const restaurar = async (x) => { const r = await post({ acao: "restaurarLixeira", tipo: x.tipo, id: x.id }); if (r.error) return alerta(r.error); ler(); onMudou?.(); };
  return (
    <div className="rounded-xl p-4" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
      <button onClick={() => setAb((v) => !v)} className="font-semibold flex items-center gap-1.5" style={{ color: C.navy }}><Trash2 size={14} /> Lixeira da remessa (30 dias){l ? ` · ${l.length}` : ""}</button>
      {ab && (l == null ? <div className="mt-2"><Loader2 size={14} className="animate-spin" /></div> : !l.length ? <div className="text-xs mt-2" style={{ color: C.sub }}>Lixeira vazia.</div> :
        <table className="w-full text-xs mt-2"><tbody>{l.map((x) => (
          <tr key={`${x.tipo}-${x.id}`} style={{ borderTop: `1px solid ${C.line}` }}>
            <td className="py-1.5 pr-2">{x.nome}{x.valor != null ? ` · ${brl(x.valor)}` : ""}</td>
            <td className="py-1.5 pr-2 whitespace-nowrap" style={{ color: C.sub }}>excluído {new Date(x.em).toLocaleDateString("pt-BR")}{x.por ? ` por ${x.por}` : ""} · some em {new Date(x.expira).toLocaleDateString("pt-BR")}</td>
            <td className="py-1.5 text-right"><button onClick={() => restaurar(x)} className="px-2 py-0.5 rounded font-semibold" style={{ border: `1px solid ${C.line}`, color: C.navy }}>Restaurar</button></td>
          </tr>))}</tbody></table>)}
    </div>
  );
}
