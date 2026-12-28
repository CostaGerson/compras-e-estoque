"use client";
import { EntregasTerceiros } from "./nfeEntregas";   // v1357
// v1192 — Emitir NF-e do pedido direto na SEFAZ-MG: rascunho montado do pedido (cliente, itens pela grade, NCM, CFOP,
//   duplicatas, frete e observações) para conferir/ajustar e emitir. Mostra as NF-e já emitidas para o pedido (DANFE e XML).
import React, { useEffect, useState } from "react";
import { LinkXml, LinkPdf, LinkHtml } from "./docLinks";   // v1259
import { Loader2, X, Plus, Trash2, FileText, AlertTriangle } from "lucide-react";
import { alerta, confirmar, perguntar } from "./dialogo";

const C = { panel: "#FFFFFF", panel2: "#F1F3F5", line: "#E4E7EC", text: "#1F2733", sub: "#667085", accent: "#FF6B1A", navy: "#001E41", green: "#12A150", red: "#D92D20", amber: "#B54708" };
const inp = "w-full px-2 py-1 rounded-md outline-none text-xs";
const iS = { background: C.panel2, border: `1px solid ${C.line}`, color: C.text };
const num = (v) => { if (v === "" || v == null) return 0; const s = String(v).trim(); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(n) ? n : 0; };
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const MODFRETE = [[0, "0 · Remetente (CIF)"], [1, "1 · Destinatário (FOB)"], [2, "2 · Terceiros"], [3, "3 · Próprio, por conta do remetente"], [4, "4 · Próprio, por conta do destinatário"], [9, "9 · Sem frete"]];
const TPAG = [["15", "Boleto"], ["17", "PIX"], ["03", "Cartão de crédito"], ["01", "Dinheiro"], ["05", "Crédito loja"], ["90", "Sem pagamento"], ["99", "Outros"]];

const ESPECIES = ["CAIXA", "FARDO", "ROLO", "SACO", "PACOTE", "VOLUME"];   // v1245

const FASE_ROT = { COMPRAS: "compras", PROGRAMAR: "a programar", CORTE: "corte", PERSONALIZACAO: "personalização", COSTURA: "costura", EXPEDICAO: "expedição", REVENDA: "revenda" };   // v1735
// v1300 — soItens (itens concluídos na expedição): o monta notas já vem só com eles; o resto fica com 0
function soProntos(x, soItens) {
  if (!soItens?.length || !x?.nota?.itens || x.conferencia) return x.nota;   // v1735 — com a conferência do PCP, a nota já vem só com o pronto
  const N = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  const cods = new Set(soItens.map((i) => N(i.itemCode)).filter(Boolean)), nomes = soItens.map((i) => N(i.produto)).filter(Boolean);
  const pronto = (it) => cods.has(N(it.codigoProduto)) || cods.has(N(it.codigo)) || nomes.some((nm) => nm && N(it.descricao).startsWith(nm));
  const itens = x.nota.itens.map((it) => (pronto(it) ? it : { ...it, qtd: 0 }));
  const nn = (v) => Number(String(v ?? "").replace(",", ".")) || 0;
  let dup = x.nota.dup;
  if (x.estrutura?.length) {
    const V = itens.reduce((s, i) => s + Math.round(nn(i.qtd) * nn(i.valorUnit) * 100) / 100, 0);
    const liq = Math.max(0, V - Math.min(x.pedido?.entradaRestante || 0, V)); let ac = 0;
    dup = x.estrutura.map((e, k) => { const v = k === x.estrutura.length - 1 ? Math.round((liq - ac) * 100) / 100 : Math.round(liq * e.fr * 100) / 100; ac = Math.round((ac + v) * 100) / 100; return { venc: e.venc, valor: v }; }).filter((e) => e.valor > 0);
  }
  return { ...x.nota, itens, dup };
}
export default function NfePedidoModal({ numero, user, onClose, soItens = null, empresa = "MERIDIAN", remessa = false, portal = null }) {   // v1629 — portal: { clienteId, ppIds } → NF única dos pedidos do portal (Loja Way) pelo CMV   // v1574 — remessa: NF de remessa (natureza REMESSA, sem duplicatas)   // v1381 — empresa: NORT abre já na NF da NORT ao cliente
  const [transps, setTransps] = useState([]);   // v1245 — transportadoras cadastradas (Dados › Tributário)
  useEffect(() => { fetch(`/api/tributario?u=${user.id}&acao=transportadoras`).then((r) => r.json()).then((x) => setTransps(x.transportadoras || [])).catch(() => {}); }, []);
  const [dupMan, setDupMan] = useState(false);   // v1193 — duplicatas editadas à mão: não recalcula mais
  const [completando, setCompletando] = useState(false);   // v1273
  const [atualizando, setAtualizando] = useState(false);   // v1302
  const atualizarCad = async () => {
    setAtualizando(true);
    const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "atualizarCadastro", dest: n.dest }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setAtualizando(false);
    if (r.error) return alerta(r.error);
    alerta(`Cadastro do cliente atualizado${r.lancamentos || r.pedidos ? ` · ${r.pedidos} pedido(s) em andamento e ${r.lancamentos} lançamento(s) atualizados` : ""}.`);
  };
  const [entregas, setEntregas] = useState(false);   // v1357
  const urlRasc = (e) => (portal ? `/api/tributario?u=${user.id}&acao=nfePortal&cliente=${portal.clienteId}&pps=${(portal.ppIds || []).join(",")}`
    : `/api/tributario?u=${user.id}&acao=nfePedido&numero=${encodeURIComponent(numero)}&empresa=${e}${remessa ? "&remessa=1" : ""}`);
  const [d, setD] = useState(null), [n, setN] = useState(null), [emp, setEmp] = useState(empresa === "NORT" ? "NORT" : "MERIDIAN"), [st, setSt] = useState(""), [res, setRes] = useState(null);
  const carregar = async (e = emp) => {
    setD(null);
    const x = await fetch(urlRasc(e)).then((r) => r.json()).catch((er) => ({ error: er.message }));
    if (x.error) { await alerta(x.error); return onClose(); }
    setD(x); setN(soProntos(x, soItens)); setDupMan(false);
  };
  useEffect(() => { carregar(); }, [numero]);
  if (!d || !n) return <Moldura onClose={onClose}><div className="p-8 flex items-center gap-2 text-sm" style={{ color: C.sub }}><Loader2 size={16} className="animate-spin" /> Montando a NF-e {portal ? "dos pedidos" : `do pedido ${numero}`}…</div></Moldura>;

  const set = (k, v) => setN((o) => ({ ...o, [k]: v }));
  // v1273 — completa o cadastro do cliente (Receita + SEFAZ) e o destinatário desta nota; contribuinte decide IE/CFOP/DIFAL
  const completar = async () => {
    const doc = String(n.dest.cnpj || n.dest.cpf || "").replace(/\D/g, "");
    if (doc.length < 12) return alerta("Informe o CNPJ do cliente.");
    setCompletando(true);
    const r = await fetch(`/api/tributario?u=${user.id}&acao=completarCadastro&cnpj=${doc}&nome=${encodeURIComponent(n.dest.nome || "")}`).then((x) => x.json()).catch((e) => ({ error: e.message }));
    setCompletando(false);
    if (r.error) return alerta(r.error);
    setN((o) => ({ ...o, dest: { ...o.dest, ...Object.fromEntries(Object.entries(r.dest).filter(([, v]) => v !== "" && v != null)), ie: r.dest.ie }, contribuinte: r.situacao && !r.situacao.error ? r.situacao : o.contribuinte }));
    const x = await fetch(urlRasc(emp)).then((y) => y.json()).catch(() => null);
    if (x?.nota) { setD(x); setN((o) => ({ ...x.nota, itens: o.itens, dup: o.dup, volumes: o.volumes, transportadora: o.transportadora, modFrete: o.modFrete, vFrete: o.vFrete, ambiente: o.ambiente })); }
    alerta(`Cadastro do cliente atualizado (${r.fonte}).${r.situacao && !r.situacao.error ? `\nICMS: ${r.situacao.contribuinte ? "contribuinte" : "NÃO contribuinte"} (${r.situacao.fonte}).` : ""}`);
  };
  const setDest = (k, v) => setN((o) => ({ ...o, dest: { ...o.dest, [k]: v } }));
  // v1193 — mudou quantidade/preço: refaz as duplicatas pela condição do pedido (até alguém editá-las à mão)
  const refaz = (o, forca = false) => {
    if ((dupMan && !forca) || !d?.estrutura?.length) return o;
    const V = o.itens.reduce((s2, i) => s2 + Math.round(num(i.qtd) * num(i.valorUnit) * 100) / 100 + num(i.outros), 0);   // v1636 — + outras despesas (custos adicionais)
    const liq = Math.max(0, V - Math.min(d.pedido.entradaRestante || 0, V)); let ac = 0;
    const dup = d.estrutura.map((x, k) => { const v = k === d.estrutura.length - 1 ? Math.round((liq - ac) * 100) / 100 : Math.round(liq * x.fr * 100) / 100; ac = Math.round((ac + v) * 100) / 100; return { venc: x.venc, valor: v }; }).filter((x) => x.valor > 0);
    return { ...o, dup };
  };
  const setIt = (i, k, v) => setN((o) => refaz({ ...o, itens: o.itens.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }));
  const setDup = (i, k, v) => { setDupMan(true); setN((o) => ({ ...o, dup: o.dup.map((x, j) => (j === i ? { ...x, [k]: v } : x)) })); };
  const todos = (modo) => setN((o) => refaz({ ...o, itens: o.itens.map((x) => ({ ...x, qtd: modo === "pronto" ? x.pronto || 0 : modo === "saldo" ? Math.max(0, (x.pedida || 0) - (x.faturada || 0)) : 0 })) }));
  const pecasNota = n.itens.reduce((s2, i) => s2 + num(i.qtd), 0);
  const total = n.itens.reduce((s, i) => s + Math.round(num(i.qtd) * num(i.valorUnit) * 100) / 100 + num(i.outros), 0) + num(n.vFrete);   // v1636 — + outras despesas   // v1245 — com o frete cobrado
  const somaDup = n.dup.reduce((s, x) => s + num(x.valor), 0);
  const hom = n.ambiente !== "PRODUCAO";
  const trocaEmp = (e) => { setEmp(e); carregar(e); };

  const emitir = async (cupom = false) => {   // v1382 — cupom: NFC-e (modelo 65) sem dados do cliente
    if (cupom === true && n.dest?.uf && n.dest.uf !== "MG" && (n.dest.logradouro || n.dest.municipio)) { if (!(await confirmar("O cliente está fora de MG: a NFC-e só vale para venda dentro de MG. Emitir o cupom mesmo assim (sem destinatário)?"))) return; }
    if (n.itens.some((i) => num(i.qtd) > 0 && String(i.ncm || "").replace(/\D/g, "").length !== 8)) return alerta("Há item sem NCM (8 dígitos).");
    if (somaDup - total > 0.01) return alerta("A soma das duplicatas passa do total da nota.");
    if (!pecasNota) return alerta("Nenhuma peça nesta nota: informe as quantidades.");
    const passa = n.itens.find((i) => num(i.qtd) > Math.max(0, (i.pedida || 0) - (i.faturada || 0)));
    if (passa) return alerta(`${passa.descricao}: a quantidade passa do saldo a faturar.`);
    if (cupom === true) {
      const cpf = await perguntar(`Emitir CUPOM FISCAL (NFC-e) do pedido ${numero} pela ${emp} em ${hom ? "HOMOLOGAÇÃO (sem valor fiscal)" : "PRODUÇÃO"}? ${pecasNota} peça(s), ${brl(total)}.\n\nCPF/CNPJ do consumidor (opcional — deixe em branco para não identificar):`, String(n.dest?.cpf || n.dest?.cnpj || ""));
      if (cpf == null || cpf === false) return;
      const doc = String(cpf).replace(/\D/g, "");
      if (doc && doc.length !== 11 && doc.length !== 14) return alerta("CPF/CNPJ inválido.");
      setSt("Montando, assinando e enviando a NFC-e à SEFAZ-MG…");
      const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: user.id, acao: "emitirPedido", numero, nota: { ...n, empresa: emp, modelo: 65, dest: doc ? { [doc.length === 11 ? "cpf" : "cnpj"]: doc, nome: n.dest?.nome || "" } : {} } }) })
        .then((x) => x.json()).catch((e) => ({ error: e.message }));
      setSt("");
      if (r.error) return alerta(r.error);
      setRes({ ...r.nota, faturamento: r.faturamento });
      if (r.nota?.status === "AUTORIZADA") { await carregar(emp); window.open(`/api/tributario?u=${user.id}&acao=danfe&id=${r.nota.id}`, "_blank"); }
      return;
    }
    if (!(await confirmar(`Emitir a NF-e${remessa ? " de REMESSA (sem contas, não fatura o pedido)" : ""} ${portal ? `dos pedidos ${d.pedido.numero}` : `do pedido ${numero}`} pela ${emp} em ${hom ? "HOMOLOGAÇÃO (sem valor fiscal)" : "PRODUÇÃO"}? ${pecasNota} peça(s), ${brl(total)}.${n.itens.some((i) => num(i.qtd) < Math.max(0, (i.pedida || 0) - (i.faturada || 0))) ? " Faturamento PARCIAL: o restante continua no pedido." : ""}`))) return;
    // v1404 — antes de fechar a emissão: os volumes estão corretos?
    { const vs = Array.isArray(n.volumes) ? n.volumes : n.volumes ? [n.volumes] : [];
      const txtV = vs.length ? vs.map((v) => `• ${num(v.qVol) || 0} ${String(v.esp || "CAIXA").toLowerCase()}(s)${num(v.pesoB) > 0 ? ` · ${String(v.pesoB).replace(".", ",")} kg` : " · sem peso"}`).join("\n") : "• nenhum volume informado";
      const tv = vs.reduce((a, v) => a + (num(v.qVol) || 0), 0);
      if (!(await confirmar(`Os volumes estão corretos?\n\n${txtV}${vs.length > 1 ? `\nTotal: ${tv} volume(s)` : ""}`, { titulo: "Conferir volumes", cancelar: "Alterar volumes na nota", okTexto: "Volumes corretos · emitir" }))) { setTimeout(() => document.getElementById("nf-volumes")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); return; }
    }
    setSt("Montando, assinando e enviando à SEFAZ-MG…");
    const r = await fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(portal ? { usuarioId: user.id, acao: "emitirPortal", clienteId: portal.clienteId, ppIds: portal.ppIds, nota: { ...n, empresa: "MERIDIAN" } } : { usuarioId: user.id, acao: "emitirPedido", numero, nota: { ...n, empresa: emp } }) })
      .then((x) => x.json()).catch((e) => ({ error: e.message }));
    setSt("");
    if (r.error) return alerta(r.error);
    setRes({ ...r.nota, faturamento: r.faturamento, terceiros: !!r.terceiros });
    if (r.nota?.status === "AUTORIZADA") { await carregar(emp); }
    const x = await fetch(urlRasc(emp)).then((y) => y.json()).catch(() => null);
    if (x?.emitidas) setD((o) => ({ ...o, emitidas: x.emitidas }));
    if (r.nota?.status === "AUTORIZADA") window.open(`/api/tributario?u=${user.id}&acao=danfe&id=${r.nota.id}`, "_blank");
    // v1381 — NF da Meridian para a NORT (produção para cliente da NORT): em seguida, a NF da NORT para o cliente final
    if (r.nota?.status === "AUTORIZADA" && emp === "MERIDIAN" && n?.nort && !n.nort.estoque && !remessa) {
      if (await confirmar(`NF ${r.nota.numero} (Meridian → NORT) autorizada.\n\nDeseja emitir agora a NF da NORT para o cliente final do pedido ${numero}?\n\nSe não, ela fica no Faturamento disponível do Movimento fiscal da NORT.`)) { setRes(null); trocaEmp("NORT"); }
      return;
    }
    if (r.nota?.status === "AUTORIZADA" && r.nortCliente) {
      if (r.email && !r.email.ok) await alerta(`NF ${r.nota.numero} da NORT autorizada. E-mail ao cliente não enviado: ${r.email.erro}`);
      return;
    }
    // v1363 — terceiros envolvidos: emitir a documentação de envio (remessa), imprimir, CC-e na venda, boletos e conferência das contas
    if (r.nota?.status === "AUTORIZADA" && r.terceiros) { await fluxoTerceiros(r); return; }
    // v1306 — boletos da nota, um em cada guia; depois pergunta pela documentação de envio (2 vias da NF + 1 de cada boleto)
    if (r.nota?.status === "AUTORIZADA" && r.nota.ambiente === "PRODUCAO") {
      const bol = (r.boletos?.contas || []).map(Number).filter(Boolean);
      if (bol.length) window.open(`/api/tributario?u=${user.id}&acao=boletoPdf&ids=${bol.join(",")}`, "_blank");   // v1721 — um PDF só, por vencimento, um boleto por folha
      const mail = r.email?.ok ? `\n\nA NF${bol.length ? " e os boletos" : ""} já foram enviados por e-mail para ${(r.email.para || []).join(", ")}.` : r.email?.erro ? `\n\nAtenção: o e-mail ao cliente não foi enviado (${r.email.erro}).` : "";
      // v1373 — documentação de envio só para pedido com documentos de envio cadastrados (terceiros, fluxo acima); aqui só o aviso do e-mail
      if (mail) await alerta(mail.trim());
    }
    // v1267 — venda a não contribuinte de outra UF: pagar o DIFAL antes de despachar
    if (r.nota?.status === "AUTORIZADA" && r.difal) {
      await alerta(`NF-e com DIFAL (${r.difal.uf}): ICMS DIFAL ${brl(r.difal.vICMSUFDest)}${r.difal.vFCPUFDest ? ` + FCP ${brl(r.difal.vFCPUFDest)}` : ""}.\n\nEmita e pague a ${r.difal.tipoGuia} (código ${r.difal.guia}) com a chave da nota. A guia paga segue junto com a mercadoria e a NF.\n\nO portal da guia vai abrir em outra aba.`);
      window.open(r.difal.link, "_blank");
    }
  };
  async function fluxoTerceiros(r) {
    const u = user.id, venda = r.nota;
    const post = (b) => fetch("/api/tributario", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuarioId: u, ...b }) }).then((x) => x.json()).catch((e) => ({ error: e.message }));
    const plano = await fetch(`/api/tributario?u=${u}&acao=entregasPedido&numero=${encodeURIComponent(numero)}`).then((x) => x.json()).catch(() => null);
    const pv = (plano?.vendas || []).find((x) => x.venda.id === venda.id);
    const pend = pv?.pendentes || [];
    const notasEnvio = [];
    if (pend.length && await confirmar(`Deseja EMITIR a documentação de envio?\n\n${pend.map((p) => `• Nota de ${p.documento === "CONTA_ORDEM" ? "remessa por conta e ordem" : "remessa"} para ${p.destinatario?.nome || p.nome} · ${p.pecas} peça(s) · ${brl(p.valor)}`).join("\n")}\n\nCom os volumes e o transporte desta NF de venda, referente à NF ${venda.numero}.`)) {
      for (const p of pend) {
        setSt(`Emitindo a nota de envio para ${p.destinatario?.nome || p.nome}…`);
        const e = await post({ acao: "entregaTerceiro", vendaId: venda.id, local: p.local, transporte: { modFrete: n.modFrete, volumes: n.volumes, transportadora: n.transportadora } });
        setSt("");
        if (e.error) { await alerta(`Nota de envio para ${p.destinatario?.nome || p.nome} não emitida: ${e.error}`); continue; }
        if (e.nota?.status !== "AUTORIZADA") { await alerta(`Nota de envio não autorizada: ${e.nota?.cStat || ""} · ${e.nota?.xMotivo || ""}`); continue; }
        notasEnvio.push(e.nota);
      }
      const x = await fetch(urlRasc(emp)).then((y) => y.json()).catch(() => null);
      if (x?.emitidas) setD((o) => ({ ...o, emitidas: x.emitidas }));
    }
    if (notasEnvio.length && await confirmar(`Nota(s) de envio autorizada(s): ${notasEnvio.map((x) => x.numero).join(", ")}.\n\nDeseja imprimir o documento de envio (2 vias)?`))
      for (const x of notasEnvio) window.open(`/api/tributario?u=${u}&acao=docEnvioImprimir&id=${x.id}&boletos=`, "_blank");
    // carta de correção na venda com os números das notas de envio
    const ct = await fetch(`/api/tributario?u=${u}&acao=cceTexto&vendaId=${venda.id}`).then((x) => x.json()).catch(() => ({}));
    if (ct?.texto && await confirmar(`Deseja emitir a carta de correção na NF de venda ${venda.numero} com as notas de envio${ct.emitidas?.length ? ` (${ct.emitidas.map((x) => x.numero).join(", ")})` : ""}?`)) {
      const texto = await perguntar("Texto da carta de correção (confira ou altere e clique em OK para emitir):", ct.texto, { multilinha: true, titulo: "Carta de correção" });
      if (texto && texto.trim().length >= 15) {
        setSt("Registrando a carta de correção na SEFAZ…");
        const c = await post({ acao: "cceEntregas", vendaId: venda.id, forcar: true, texto: texto.trim() });
        setSt("");
        if (c.ok && c.evento?.id) { if (await confirmar(`Carta de correção registrada na NF ${venda.numero}${c.evento?.protocolo ? ` · protocolo ${c.evento.protocolo}` : ""}.\n\nDeseja imprimir a carta de correção?`)) window.open(`/api/tributario?u=${u}&acao=cceImprimir&id=${c.evento.id}`, "_blank"); }   // v1367
        else await alerta(c.error ? `Carta de correção não registrada: ${c.error}` : `Carta de correção não registrada: ${c.evento?.cStat || ""} · ${c.evento?.xMotivo || ""}`);
      }
    }
    // boletos
    const bol = (r.boletos?.contas || []).map(Number).filter(Boolean);
    if (bol.length && await confirmar(`Deseja imprimir os boletos da NF ${venda.numero} (${bol.length})?`))
      window.open(`/api/tributario?u=${u}&acao=boletoPdf&ids=${bol.join(",")}`, "_blank");   // v1721 — um PDF só, por vencimento
    // conferência das contas a receber
    if (venda.ambiente === "PRODUCAO") {
      const cf = await fetch(`/api/tributario?u=${u}&acao=conferirContasNf&id=${venda.id}`).then((x) => x.json()).catch((e) => ({ error: e.message }));
      const mail = r.email?.ok ? `\n\nA NF${bol.length ? " e os boletos" : ""} foram enviados por e-mail para ${(r.email.para || []).join(", ")}.` : r.email?.erro ? `\n\nAtenção: o e-mail ao cliente não foi enviado (${r.email.erro}).` : "";
      await alerta(cf.error ? `Conferência das contas: ${cf.error}` : cf.ok
        ? `Contas a receber conferidas ✓\n\n${cf.entrada ? `Entrada: ${brl(cf.entrada)}\n` : ""}${cf.contas.map((c) => `${c.titulo}: ${brl(c.valor)} · vence ${c.venc.split("-").reverse().join("/")}`).join("\n")}${cf.pedido?.status === "FATURADO" ? `\n\nPedido ${cf.pedido.numero} faturado.` : ""}${mail}\n\nProcesso encerrado.`
        : `Atenção — confira as contas a receber da NF ${venda.numero}:\n\n${cf.problemas.map((x) => `• ${x}`).join("\n")}${mail}`);
    }
    if (r.difal) { await alerta(`NF-e com DIFAL (${r.difal.uf}): ICMS DIFAL ${brl(r.difal.vICMSUFDest)}${r.difal.vFCPUFDest ? ` + FCP ${brl(r.difal.vFCPUFDest)}` : ""}.\n\nEmita e pague a ${r.difal.tipoGuia} (código ${r.difal.guia}) com a chave da nota.`); window.open(r.difal.link, "_blank"); }
  }
  const I = (v, on, est = {}) => <input value={v ?? ""} onChange={(e) => on(e.target.value)} className={inp} style={{ ...iS, ...est }} />;

  return (
    <Moldura onClose={onClose} titulo={portal ? `NF-e dos pedidos ${d.pedido.numero} · ${d.pedido.cliente}` : `${remessa ? "NF-e de REMESSA" : "NF-e"} do pedido ${numero} · ${d.pedido.cliente}`}>
      <div className="p-4 space-y-3 text-xs" style={{ color: C.text }}>
        <div className="flex flex-wrap items-center gap-2">
          {(portal ? ["MERIDIAN"] : ["MERIDIAN", "NORT"]).map((e) => <button key={e} onClick={() => trocaEmp(e)} className="px-3 py-1 rounded-lg font-semibold" style={{ background: emp === e ? "#E9EDF3" : C.panel2, color: emp === e ? "#001E41" : C.text }}>{e}</button>)}
          <button type="button" title="Clique para trocar o ambiente desta nota" onClick={async () => { if (hom && !(await confirmar("Emitir esta nota em PRODUÇÃO (vale como nota fiscal)?"))) return; set("ambiente", hom ? "PRODUCAO" : "HOMOLOGACAO"); }} className="px-2 py-1 rounded-md font-bold" style={{ background: hom ? "#FEF0C7" : "#E7F6EE", color: hom ? C.amber : C.green }}>{hom ? "HOMOLOGAÇÃO · sem valor fiscal" : "PRODUÇÃO"} ⇄</button>
          <span className="ml-auto" style={{ color: C.sub }}>Pedido {brl(d.pedido.total)}{d.pedido.condicao ? ` · ${d.pedido.condicao}` : ""}{d.pedido.entrada ? ` · entrada ${brl(d.pedido.entrada)}${d.pedido.entradaRestante < d.pedido.entrada ? ` (falta abater ${brl(d.pedido.entradaRestante)})` : " (abatida das duplicatas)"}` : ""}</span>
        </div>
        {d.avisos?.length > 0 && <div className="rounded-lg px-3 py-2 space-y-0.5" style={{ background: "#FEF0C7", color: C.amber }}>{d.avisos.map((a, i) => <div key={i} className="flex gap-1"><AlertTriangle size={13} /> {a}</div>)}</div>}

        <Sec t="Destinatário" acao={<span className="flex items-center gap-2">   {/* v1305 — os dois botões lado a lado, fundo claro */}
          <button type="button" onClick={completar} disabled={completando} title="Busca na Receita e na SEFAZ e completa o que falta no cadastro do cliente"
            className="ce-bt flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg" style={{ color: C.accent, background: "#fff", border: `1px solid ${C.accent}`, opacity: completando ? 0.6 : 1 }}>{completando && <Loader2 size={12} className="animate-spin" />} Completar cadastro</button>
          <button type="button" onClick={atualizarCad} disabled={atualizando} title="Grava estes dados no cadastro do cliente e nos pedidos dele em andamento"
            className="ce-bt flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg" style={{ color: C.navy, background: "#fff", border: `1px solid ${C.navy}`, opacity: atualizando ? 0.6 : 1 }}>{atualizando && <Loader2 size={12} className="animate-spin" />} Atualizar cadastro</button>
        </span>}>
          <div className="grid grid-cols-6 gap-2">
            <div className="col-span-3"><Campo rot="Razão social">{I(n.dest.nome, (v) => setDest("nome", v))}</Campo></div>
            <Campo rot="CNPJ / CPF">{I(n.dest.cnpj || n.dest.cpf, (v) => { const dg = v.replace(/\D/g, ""); setN((o) => ({ ...o, dest: { ...o.dest, cnpj: dg.length > 11 ? dg : "", cpf: dg.length <= 11 ? dg : "" } })); })}</Campo>
            <Campo rot={`IE${n.contribuinte ? ` · ${n.contribuinte.contribuinte ? "contribuinte" : "NÃO contribuinte"}${n.contribuinte.fonte ? ` (${n.contribuinte.fonte})` : ""}` : " (inscrição estadual)"}`}>{I(n.dest.ie, (v) => setDest("ie", v))}</Campo>
            <Campo rot="E-mail NF">{I(n.dest.email, (v) => setDest("email", v))}</Campo>
            <div className="col-span-2"><Campo rot="Endereço">{I(n.dest.logradouro, (v) => setDest("logradouro", v))}</Campo></div>
            <Campo rot="Número">{I(n.dest.numero, (v) => setDest("numero", v))}</Campo>
            <Campo rot="Complemento">{I(n.dest.complemento, (v) => setDest("complemento", v))}</Campo>
            <Campo rot="Bairro">{I(n.dest.bairro, (v) => setDest("bairro", v))}</Campo>
            <Campo rot="CEP">{I(n.dest.cep, (v) => setDest("cep", v))}</Campo>
            <div className="col-span-2"><Campo rot="Município">{I(n.dest.municipio, (v) => setDest("municipio", v))}</Campo></div>
            <Campo rot="UF">{I(n.dest.uf, (v) => setDest("uf", v.toUpperCase().slice(0, 2)))}</Campo>
          </div>
        </Sec>

        <Sec t={`Itens desta nota · ${pecasNota} peça(s) · ${brl(total)}`}>
          <div className="flex flex-wrap items-center gap-3 mb-2" style={{ color: C.sub }}>
            <span>Faturamento parcial: escolha quanto de cada tamanho vai nesta nota. O que ficar de fora continua no pedido, na produção.</span>
            <span className="ml-auto flex gap-3">{d.conferencia && <button onClick={() => todos("pronto")} className="underline" style={{ color: C.navy }}>só o pronto</button>}<button onClick={() => todos("saldo")} className="underline" style={{ color: C.navy }}>todo o saldo</button><button onClick={() => todos("zero")} className="underline" style={{ color: C.navy }}>zerar</button></span>
          </div>
          {d.pcp && <div className="mb-2" style={{ color: pecasNota > d.pcp.livres ? C.red : C.sub }}>PCP: {d.pcp.concluidas} de {d.pcp.total} peça(s) concluídas na expedição, {d.pcp.faturadas} já faturadas · <b>{d.pcp.livres} livres para faturar</b>{pecasNota > d.pcp.livres ? " — esta nota passa disso: peça em produção não pode ser faturada." : ""}</div>}
          {/* v1735 — pedido × faturado × pronto, por item */}
          {d.conferencia?.length > 0 && <div className="mb-3 rounded-lg p-2" style={{ background: "#F1F3F5" }}>
            <table className="w-full text-xs">
              <thead><tr style={{ color: C.sub }}><th className="text-left font-semibold px-1">Item do pedido</th>{["Pedido", "Faturado", "Pendente", "Pronto p/ faturar"].map((h) => <th key={h} className="text-right font-semibold px-1">{h}</th>)}<th className="text-left font-semibold px-1 pl-3">Em produção</th></tr></thead>
              <tbody>{d.conferencia.map((c) => (
                <tr key={c.idx} style={{ opacity: c.saldo ? 1 : 0.5 }}>
                  <td className="px-1 py-0.5">{c.descricao}</td><td className="text-right px-1">{c.pedida}</td><td className="text-right px-1">{c.faturada}</td>
                  <td className="text-right px-1 font-bold" style={{ color: C.navy }}>{c.saldo || "—"}</td>
                  <td className="text-right px-1 font-bold" style={{ color: c.livre ? "#1E7F4F" : C.sub }}>{c.livre == null ? "sem par no PCP" : c.livre || "—"}</td>
                  <td className="px-1 pl-3" style={{ color: C.sub }}>{c.saldo ? c.emProducao.map((f) => `${f.pecas} em ${FASE_ROT[f.fase] || f.fase.toLowerCase()}`).join(" · ") : ""}</td>
                </tr>))}</tbody>
            </table>
          </div>}
          <table className="w-full">
            <thead><tr style={{ color: C.sub }} className="text-[11px] uppercase"><th className="text-left">Código</th><th className="text-left">Descrição</th><th>GTIN</th><th>NCM</th><th>CFOP</th><th title="pedido / já faturado">Ped. / fat.</th><th>Nesta NF</th><th>Unit.</th><th className="text-right">Total</th><th></th></tr></thead>
            <tbody>{n.itens.map((it, i) => {
              const saldo = Math.max(0, (it.pedida || 0) - (it.faturada || 0)), passa = num(it.qtd) > saldo;
              return (
              <tr key={i} style={{ opacity: saldo === 0 && !num(it.qtd) ? 0.45 : 1 }}>
                <td style={{ width: 130 }}>{I(it.codigo, (v) => setIt(i, "codigo", v), { fontSize: 13 })}</td>
                <td>{/* v1351 — descrição inteira (quebra linha), para ver o tamanho do item no parcial */}
                  <textarea value={it.descricao ?? ""} onChange={(e) => setIt(i, "descricao", e.target.value)} rows={Math.max(1, Math.ceil(String(it.descricao || "").length / 95))}
                    className={inp} style={{ ...iS, resize: "none", whiteSpace: "pre-wrap", lineHeight: "1.3", display: "block", width: "100%", minWidth: 520, fontSize: 13 }} title={it.descricao || ""} /></td>
                <td style={{ width: 112 }} title="GTIN/EAN do item (cadastro por produto e tamanho); vazio = SEM GTIN">{I(it.gtin, (v) => setIt(i, "gtin", v.replace(/\D/g, "").slice(0, 14)))}</td>
                <td style={{ width: 86 }} title={it.ncmFonte ? `NCM: ${it.ncmFonte}` : ""}>{I(it.ncm, (v) => setIt(i, "ncm", v), String(it.ncm || "").replace(/\D/g, "").length !== 8 && num(it.qtd) > 0 ? { borderColor: C.red } : {})}</td>
                <td style={{ width: 56 }}>{I(it.cfop, (v) => setIt(i, "cfop", v))}</td>
                <td className="text-center whitespace-nowrap" style={{ width: 80, color: C.text, fontSize: 14 }}><b>{it.pedida ?? "—"}</b> / {it.faturada || 0}</td>
                <td style={{ width: 70 }}>{I(it.qtd, (v) => setIt(i, "qtd", v), { fontSize: 15, textAlign: "center", ...(passa ? { borderColor: C.red, color: C.red, fontWeight: 700 } : { fontWeight: 700 }) })}</td>
                <td style={{ width: 84 }}>{I(String(it.valorUnit).replace(".", ","), (v) => setIt(i, "valorUnit", v), { fontSize: 14, textAlign: "right" })}</td>
                <td className="text-right whitespace-nowrap px-1" style={{ width: 110, fontSize: 14, fontWeight: 600 }}>{brl(num(it.qtd) * num(it.valorUnit))}{num(it.outros) > 0 && <div className="text-[10px]" style={{ color: C.amber }} title="Custos adicionais do pedido: outras despesas acessórias (vOutro)">+ {brl(it.outros)} adic.</div>}</td>
                <td style={{ width: 20 }}><button onClick={() => setN((o) => refaz({ ...o, itens: o.itens.filter((_, j) => j !== i) }))}><Trash2 size={13} style={{ color: C.sub }} /></button></td>
              </tr>); })}</tbody>
          </table>
        </Sec>

        <div className="grid grid-cols-2 gap-3">
          <Sec t={`Fatura / duplicatas · ${brl(somaDup)}`}>
            {n.dup.map((x, i) => (
              <div key={i} className="flex items-center gap-2 mb-1">
                <span style={{ width: 28, color: C.sub }}>{String(i + 1).padStart(3, "0")}</span>
                <input type="date" value={x.venc} onChange={(e) => setDup(i, "venc", e.target.value)} className={inp} style={{ ...iS, width: 140 }} />
                {I(String(x.valor).replace(".", ","), (v) => setDup(i, "valor", v), { width: 110 })}
                <button onClick={() => { setDupMan(true); set("dup", n.dup.filter((_, j) => j !== i)); }}><Trash2 size={13} style={{ color: C.sub }} /></button>
              </div>))}
            <button onClick={() => { setDupMan(true); set("dup", [...n.dup, { venc: new Date().toISOString().slice(0, 10), valor: Math.max(0, Math.round((total - somaDup) * 100) / 100) }]); }} className="flex items-center gap-1 mt-1 font-semibold" style={{ color: "#001E41" }}><Plus size={13} /> duplicata</button>
            {Math.abs(Math.max(0, total - Math.min(d.pedido.entradaRestante || 0, total)) - somaDup) > 0.01 && <div className="mt-1" style={{ color: C.amber }}>Duplicatas somam {brl(somaDup)}; esperado {brl(Math.max(0, total - Math.min(d.pedido.entradaRestante || 0, total)))} (nota {brl(total)}{d.pedido.entradaRestante ? ` − entrada ${brl(Math.min(d.pedido.entradaRestante, total))}` : ""}).</div>}
            {dupMan && <button onClick={() => { setDupMan(false); setN((o) => refaz(o, true)); }} className="underline mt-1" style={{ color: C.navy }}>recalcular pela condição</button>}
            <div className="mt-2"><Campo rot="Forma de pagamento"><select value={n.tPag} onChange={(e) => set("tPag", e.target.value)} className={inp} style={iS}>{TPAG.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></Campo></div>
          </Sec>
          <Sec t="Transporte e observações">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3"><Campo rot="Frete"><select value={n.modFrete} onChange={(e) => set("modFrete", Number(e.target.value))} className={inp} style={iS}>{MODFRETE.map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></Campo></div>
              {Number(n.modFrete) !== 9 && <div className="col-span-2"><Campo rot="Transportadora"><select value={n.transportadora?.id || ""} onChange={(e) => set("transportadora", transps.find((t) => t.id === e.target.value) || null)} className={inp} style={iS}>
                <option value="">— própria / sem transportadora —</option>{transps.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select></Campo></div>}
              {Number(n.modFrete) !== 9 && <Campo rot="Valor do frete na nota">{I(n.vFrete, (v) => set("vFrete", v))}</Campo>}
              <div className="col-span-3">
                <div id="nf-volumes" className="text-[10px] uppercase" style={{ color: C.sub }}>Volumes</div>
                {(Array.isArray(n.volumes) ? n.volumes : n.volumes ? [n.volumes] : []).map((v, i, arr) => {
                  const up = (k, x) => set("volumes", arr.map((y, j) => (j === i ? { ...y, [k]: x } : y)));
                  return <div key={i} className="flex gap-1 mt-1 items-center">
                    <div style={{ width: 60 }}>{I(v.qVol, (x) => up("qVol", x))}</div>
                    <select value={v.esp || "CAIXA"} onChange={(e) => up("esp", e.target.value)} className={inp} style={{ ...iS, width: 110 }}>{ESPECIES.map((e) => <option key={e}>{e}</option>)}</select>
                    <div style={{ width: 90 }}>{I(v.pesoB, (x) => up("pesoB", x), {})}</div><span className="text-[10px]" style={{ color: C.sub }}>kg</span>
                    <button onClick={() => set("volumes", arr.filter((_, j) => j !== i))}><Trash2 size={13} style={{ color: C.sub }} /></button>
                  </div>;
                })}
                <button onClick={() => set("volumes", [...(Array.isArray(n.volumes) ? n.volumes : n.volumes ? [n.volumes] : []), { qVol: 1, esp: "CAIXA", pesoB: "" }])} className="flex items-center gap-1 mt-1 text-xs font-semibold" style={{ color: "#001E41" }}><Plus size={13} /> volume</button>
              </div>
              <div className="col-span-3"><Campo rot="Natureza da operação">{I(n.natOp, (v) => set("natOp", v))}</Campo></div>
              <div className="col-span-3"><Campo rot="Informações complementares"><textarea value={n.infCpl || ""} onChange={(e) => set("infCpl", e.target.value)} rows={3} className={inp} style={iS} /></Campo></div>
            </div>
          </Sec>
        </div>

        {res && (
          <div className="rounded-lg px-3 py-2 text-sm" style={{ background: res.status === "AUTORIZADA" ? "#E7F6EE" : "#FDECEA", color: res.status === "AUTORIZADA" ? C.green : C.red }}>
            {res.status === "AUTORIZADA" ? <>✓ NF-e <b>{res.numero}</b> série {res.serie} autorizada · protocolo {res.protocolo}
              {res.ambiente === "PRODUCAO" ? (res.faturamento?.erro ? <div style={{ color: C.red }}>{res.faturamento.erro}</div> : <div>{portal ? "Entrou no movimento fiscal da Meridian." : "Entrou no faturamento do pedido (contas a receber e saldo do pedido atualizados)."}</div>)
                : <div style={{ color: C.sub }}>Homologação: não mexe no faturamento do pedido nem nas contas.</div>}
              {res.terceiros && <div className="mt-1"><button onClick={() => setEntregas(true)} className="ce-bt px-3 py-1 rounded font-semibold text-xs" style={{ background: C.accent, color: "#fff" }}>Emitir as notas de entrega (terceiros)</button></div>}</> : <>NF-e não autorizada: <b>{res.cStat} · {res.xMotivo}</b></>}
          </div>
        )}
        {d.emitidas?.length > 0 && (
          <Sec t={portal ? "NF-e já emitidas para os pedidos deste cliente" : "NF-e já emitidas para este pedido"}>
            {d.emitidas.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-3 py-0.5">
                <b>{x.empresa} · nº {x.numero}/{x.serie}</b>{x.pedidos?.length > 0 && <span style={{ color: C.sub }}>pedidos {x.pedidos.join(", ")}</span>}<span>{x.ambiente === "PRODUCAO" ? "produção" : "homologação"}</span><span>{brl(x.valor)}</span>
                <b style={{ color: x.status === "AUTORIZADA" ? C.green : C.red }}>{x.status}</b>{x.status !== "AUTORIZADA" && <span style={{ color: C.sub }}>{x.cStat} · {x.xMotivo}</span>}
                <span className="ml-auto flex items-center"><LinkHtml href={`/api/tributario?u=${user.id}&acao=danfe&id=${x.id}`} /><LinkXml href={`/api/tributario?u=${user.id}&acao=nfeXml&id=${x.id}`} /><LinkPdf href={`/api/tributario?u=${user.id}&acao=danfePdf&id=${x.id}`} /></span>
              </div>))}
          </Sec>
        )}
        <div className="flex items-center gap-2 pt-1">
          {st && <span className="flex items-center gap-1" style={{ color: C.sub }}><Loader2 size={14} className="animate-spin" /> {st}</span>}
          {n?.terceiros && <button onClick={() => setEntregas(true)} className="px-3 py-2 rounded-lg text-sm" style={{ border: `1px solid ${C.line}`, color: C.navy }}>Notas de entrega</button>}
          <button onClick={onClose} className="ml-auto px-4 py-2 rounded-lg text-sm" style={{ background: C.panel2 }}>Fechar</button>
          {entregas && <EntregasTerceiros numero={numero} user={user} onClose={() => setEntregas(false)} />}
          {emp === "NORT" && n.nortCliente && <button onClick={() => emitir(true)} disabled={!!st || !n.itens.length} title="NFC-e (modelo 65): não precisa dos dados do cliente · só venda dentro de MG" className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1" style={{ background: "#fff", color: C.accent, border: `1px solid ${C.accent}` }}><FileText size={15} /> Emitir cupom (NFC-e)</button>}
          <button onClick={() => emitir()} disabled={!!st || !n.itens.length} className="ce-bt ce-bt-p px-4 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-1" style={{ background: C.accent }}><FileText size={15} /> {remessa ? "Emitir NF de remessa" : "Emitir NF-e"}</button>
        </div>
      </div>
    </Moldura>
  );
}

// v1276 — rótulo numa linha só (altura fixa): campos da mesma linha ficam alinhados mesmo com rótulo longo (ex.: IE · SEFAZ)
function Campo({ rot, children, w }) { return <label className="text-[10px] uppercase block min-w-0" style={{ color: C.sub, width: w }}><div className="h-5 flex items-end whitespace-nowrap overflow-hidden text-ellipsis" title={typeof rot === "string" ? rot : undefined}>{rot}</div><div className="mt-0.5 normal-case">{children}</div></label>; }
function Sec({ t, children, acao }) {
  return <div className="rounded-lg p-3" style={{ border: `1px solid ${C.line}` }}><div className="flex items-center mb-2"><div className="text-[11px] font-bold uppercase tracking-wide flex-1" style={{ color: C.navy }}>{t}</div>{acao}</div>{children}</div>;
}
function Moldura({ titulo, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto p-4" style={{ background: "rgba(0,0,0,.45)" }}>
      <div className="w-full rounded-xl my-6" style={{ background: C.panel, maxWidth: 1500 }}>
        <div className="flex items-center px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
          <b className="text-sm" style={{ color: C.navy }}>{titulo || "NF-e do pedido"}</b>
          <button onClick={onClose} className="ml-auto"><X size={18} style={{ color: C.sub }} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
