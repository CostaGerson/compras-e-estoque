// v1770 — o que há de anormal num título (recompra, baixa desfeita, antecipação desfeita, protesto, valor/vencimento alterado…).
// Lista vazia = título normal: o "i" ao lado das ações não aparece. Só lê o que já está gravado no título.
const dBR = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// trechos da observação que registram algo fora do normal
const RE_OBS = [
  /PAGAMENTO EXCLU[ÍI]DO EM [\d/]+ POR .*?\(ERA .*?R\$ [\d.,]+\)/gi,
  /ANTECIPA[ÇC][ÃA]O DESFEITA POR [^·\n]+/gi,
  /V\d+: BAIXA DESFEITA — [^·\n]+/gi,
  /RECOMPRADO EM [\d/]+ \(CONTA A PAGAR #\d+\) — VOLTOU A RECEBER DO CLIENTE/gi,
  /RECOMPRA #\d+ EXCLU[ÍI]DA: [^·\n]+/gi,
  /CLIENTE PAGOU O BOLETO NO BANCO \([^)]*\) AP[ÓO]S A RECOMPRA/gi,
  /CLIENTE PAGOU AP[ÓO]S A RECOMPRA \([^)]*\)/gi,
  /CLIENTE PAGOU (?:À MERIDIAN )?EM [\d/]+ (?:\(SEM RETORNO\) )?— [^·\n]+/gi,
  /CLIENTE PAGOU DIRETO À MERIDIAN [^·\n]+/gi,
  /SALDO AP[ÓO]S PAGAMENTO PARCIAL [^·\n]+/gi,
  /NF \S+ CANCELADA/gi,
  /CANCELADA: SALDO DO PEDIDO [^·\n]+/gi,
  /SUBSTITU[ÍI]DA PELOS RECIBOS DE F[ÉE]RIAS[^·\n]*/gi,
  /BAIXADO COM CR[ÉE]DITO DE DEVOLU[ÇC][ÃA]O[^·\n]*/gi,
  /ENVIADA AO ACERTO MERIDIAN × NORT [^·\n]+/gi,
];

export function ocorrencias(t) {
  if (!t) return [];
  const out = [], add = (tipo, texto) => { const x = String(texto || "").trim(); if (x && !out.some((o) => o.texto === x)) out.push({ tipo, texto: x }); };
  const obs = String(t.observacao || "");
  // recompra
  if (t.tipo === "RECEBER" && t.cobranca === "RECOMPRADO" && t.status === "ABERTO")
    add("Recompra", `O banco cobrou a recompra${t.liquidadoEm ? ` em ${dBR(t.liquidadoEm)}` : ""}${t.recompraId ? ` (conta a pagar #${t.recompraId})` : ""}. O título voltou para em aberto: o cliente ainda deve à Meridian.`);
  else if (t.tipo === "RECEBER" && t.recompraId)
    add("Recompra", `${t.liquidadoEm ? "Título com recompra" : "O banco cobrou a recompra, ainda não baixada"} no contas a pagar (#${t.recompraId})${t.liquidacao === "CLIENTE" && t.liquidadoEm ? `; o cliente pagou em ${dBR(t.liquidadoEm)}` : ""}.`);
  if (t.critica) add("Crítica", t.critica);
  // histórico da observação, na ordem em que foi escrito
  RE_OBS.flatMap((re) => [...obs.matchAll(re)].map((m) => ({ i: m.index, x: m[0] }))).sort((a, b) => a.i - b.i)
    .filter((m) => !(t.cobranca === "RECOMPRADO" && t.status === "ABERTO" && /^RECOMPRADO EM/i.test(m.x)))   // já dito acima
    .forEach((m) => add("Histórico", m.x));
  // alterações registradas (valor, vencimento, baixa desfeita…)
  const ROT = { valor: "Valor", vencimento: "Vencimento", situacao: "Situação" };
  const alt = (Array.isArray(t.alteracoes) ? t.alteracoes : []).map((a) => ({ ...a, texto: a.texto || a.txt })).filter((a) => a.texto);
  alt.forEach((a) => add(ROT[a.campo] || "Alteração", a.texto));
  (Array.isArray(t.reprogramacoes) ? t.reprogramacoes : []).forEach((r) => {
    if (!r?.de || !r?.para || r.de === r.para) return;
    if (alt.some((a) => a.campo === "vencimento" && a.texto.includes(dBR(r.de)) && a.texto.includes(dBR(r.para)))) return;   // já está nas alterações
    add("Vencimento", `${r.desfeito ? "Reprogramação desfeita" : "Reprogramado"}: ${dBR(r.de)} → ${dBR(r.para)}${r.por ? ` por ${r.por}` : ""}${r.motivo ? ` (${r.motivo})` : ""}.`);
  });
  if (t.vencimentoOriginal && t.vencimentoOriginal !== t.vencimento && !out.some((o) => o.tipo === "Vencimento")) add("Vencimento", `Vencimento original: ${dBR(t.vencimentoOriginal)}.`);
  if (t.status === "PAGO" && t.valorPago != null && Math.abs(Number(t.valorPago) - Number(t.valor)) > 0.009)
    add("Valor", `${t.tipo === "PAGAR" ? "Pago" : "Recebido"} R$ ${brl(t.valorPago)}, diferente do valor da conta (R$ ${brl(t.valor)}).`);
  if (t.protesto) add("Protesto", `Título protestado${t.protesto.prazo ? ` · pagar até ${dBR(t.protesto.prazo)}` : ""}${t.protesto.taxas ? ` · taxas R$ ${brl(t.protesto.taxas)}` : ""}.`);
  if (/SOLICITAD/i.test(t.cobranca || "")) add("Boleto", `Instrução ao banco: ${String(t.cobranca).toLowerCase()}.`);
  if (t.perdaData || t.status === "PERDA") add("Perda", `Perda reconhecida${t.perdaData ? ` em ${dBR(typeof t.perdaData === "string" ? t.perdaData : new Date(t.perdaData).toISOString())}` : ""}${t.perdaJustificativa ? `: ${t.perdaJustificativa}` : ""}.`);
  if (t.execucaoId) add("Execução", "Título em cobrança judicial.");
  return out;
}
