// Planilha de recebimentos do mês: créditos de terceiros do extrato + boletos recebidos,
// cruzados com as notas de saída (XMLs enviados na Contabilidade) e com o cadastro de clientes.
// Colunas do modelo: DATA · TÍTULO · VALOR (R$) · NF · NOME PAGADOR · CNPJ · OBS
import { prisma } from "@/lib/prisma";
import { formatarCnpj } from "@/lib/finNfSaida";

// Crédito da própria Meridian (conciliação entre contas): NÃO é recebimento — fica fora da planilha.
// v361 — Nort Sports também sai da planilha (transferência entre as empresas)
export const ORIGENS_IGNORAR = [["MERIDIAN"], ["NORT", "SPORTS"], ["NORTSPORTS"]];

// Origens que não são recebimento de cliente, mas o Igor confere (vão para o bloco "A confirmar").
export const ORIGENS_PROPRIAS = [
  ["PEDRO", "TAVARES"],
  ["IGOR", "SANTOS", "COSTA"],
];
// Antecipação / factoring: entra no bloco "A confirmar" (o recebimento do cliente é outro).
export const ORIGENS_ANTECIPACAO = [["FIDC"], ["CREDX"], ["AZUL", "CAPITAL"], ["ANTECIPA"]];

const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const casa = (txt, listas) => { const t = semAcento(txt); return listas.some((ts) => ts.every((x) => t.includes(x))); };
const cent = (v) => Math.round(Number(v) * 100);
// v361 — CNPJ escrito no histórico/identificação do extrato
const cnpjDoHistorico = (h) => { const m = String(h || "").match(/\b(\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2})\b/); return m && m[1].replace(/\D/g, "").length === 14 ? formatarCnpj(m[1]) : null; };

// PIX | TRANSFERÊNCIA ELETRÔNICA | DEPÓSITO
// v1213 — quem paga o desconto de duplicatas é o banco (Bradesco), não o cliente: cliente e NF vão só como referência na OBS
export const BRADESCO = { nome: "BANCO BRADESCO S.A.", cnpj: "60.746.948/0001-12" };
export { TIPOS_RECEB, tipoRecebimento } from "@/lib/recebTipo";
import { NATUREZAS, naturezaDe, blocoDaNatureza, incompleta, NAT_ANT, NAT_PIX, NAT_COB, NF_CANCELADA, ehNfCancelada } from "@/lib/recebTipo";
export function tituloDoHistorico(h) {
  const t = semAcento(h);
  if (/DESCONTO\s+DE\s+DUPLICATA/.test(t)) return "DESCONTO DE DUPLICATAS";
  if (t.includes("PIX")) return "PIX";
  if (t.includes("TED") || t.includes("TRANSFER") || t.includes("DOC")) return "TRANSFERÊNCIA ELETRÔNICA";
  if (t.includes("DEPOSITO")) return "DEPÓSITO";
  if (t.includes("COBRANCA") || t.includes("BOLETO")) return "LIQ COBRANÇA";
  return (h || "").toUpperCase().slice(0, 40) || "CRÉDITO";
}

// Tira do histórico as palavras de sistema e devolve o provável nome do pagador.
const RUIDO = /\b(PIX|QRS|QR|CODE|DINAMICO|ESTATICO|RECEBIDO|RECEBIDA|TRANSF|TRANSFERENCIA|ELETRONICA|ELETRON|TED|DOC|CP|CREDITO|EM|CONTA|DEPOSITO|REMETENTE|REM|DES)\b/g;
export function pagadorDoHistorico(h, identificacao) {
  const bruto = [h, identificacao].filter(Boolean).join(" ");
  let t = semAcento(bruto).replace(/[^A-Z0-9 .&\/-]/g, " ").replace(RUIDO, " ").replace(/\b\d{2,}\b/g, " ").replace(/\s+/g, " ").trim();
  if (t.length < 3) t = semAcento(bruto).replace(/\s+/g, " ").trim();
  return t.slice(0, 60) || null;
}

// semelhança por palavras (para achar o cliente/nota pelo nome truncado do extrato)
const palavras = (s) => semAcento(s).replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter((p) => p.length >= 3);
function parecido(a, b) {
  const pa = palavras(a), pb = palavras(b);
  if (!pa.length || !pb.length) return 0;
  const achou = pa.filter((p) => pb.some((q) => q.startsWith(p) || p.startsWith(q))).length;
  return achou / pa.length;
}

// ---------------- v361 — base inteira de NFs de saída (XMLs da contabilidade + movimento fiscal) ----------------
// v1218 — CNPJ salvo sem os zeros à esquerda (ex.: 973749002240 = 00.973.749/0002-40) volta a ter 14 dígitos
const soDig = (s) => { const d = String(s || "").replace(/\D/g, ""); return d.length === 12 || d.length === 13 ? d.padStart(14, "0") : d; };
export async function baseNfs() {
  const { motivoSemConta } = await import("@/lib/fiscal");
  const [xs, fs] = await Promise.all([
    prisma.finNfSaida.findMany({ select: { chave: true, numero: true, valor: true, destNome: true, destCnpj: true, emissao: true, natureza: true } }),
    prisma.fiscalNota.findMany({ where: { tipo: "SAIDA" }, select: { chave: true, chaveRegistro: true, numero: true, valor: true, parceiro: true, documento: true, emissao: true, natureza: true, acao: true, motivo: true, parcelas: true } }),
  ]);
  const m = new Map();
  for (const f of fs) {
    const k = f.chave || f.chaveRegistro;
    const parc = (Array.isArray(f.parcelas) ? f.parcelas : []).map((x) => Number(x.valor)).filter((v) => v > 0);
    m.set(k, { chave: k, numero: String(f.numero), valor: Number(f.valor), destNome: f.parceiro, destCnpj: f.documento ? formatarCnpj(f.documento) : null,
      cnpjDig: soDig(f.documento), emissao: f.emissao, parcelas: parc,
      semConta: f.acao === "REGISTRADA" || /CANCELAD/i.test(f.motivo || "") });
  }
  for (const x of xs) {
    const k = x.chave;
    if (m.has(k)) { const a = m.get(k); if (!a.cnpjDig && x.destCnpj) { a.cnpjDig = soDig(x.destCnpj); a.destCnpj = x.destCnpj; } continue; }
    m.set(k, { chave: k, numero: String(x.numero), valor: Number(x.valor), destNome: x.destNome, destCnpj: x.destCnpj, cnpjDig: soDig(x.destCnpj),
      emissao: x.emissao, parcelas: [], semConta: !!motivoSemConta(x.natureza, []) });
  }
  return [...m.values()].filter((n) => !n.semConta && n.valor > 0).sort((a, b) => new Date(a.emissao) - new Date(b.emissao));
}

// v362 — quanto de cada NF já foi recebido (todas as competências). TOTAL fecha a NF; ENTRADA/RESTANTE/parcelas abatem até o valor dela.
export const chaveNf = (nf) => String(nf || "").trim().split(/[-\/ ]/)[0].replace(/^0+(?=\d)/, "");
function novoUso() {
  const m = new Map();
  return {
    m,
    add(nf, valor, tipo) { const k = chaveNf(nf); if (!k) return; const u = m.get(k) || { soma: 0, fechada: false }; u.soma += Number(valor) || 0; if (tipo === "TOTAL") u.fechada = true; m.set(k, u); },
    get(nf) { return m.get(chaveNf(nf)) || { soma: 0, fechada: false }; },
  };
}

// v361/v362 — casa um crédito com NFs: valor (total, parcela ou saldo que falta) × CNPJ/nome × data (NF até 1 ano antes / 5 dias depois)
function candidatos(notas, { valor, data, cnpjDig, nome }, uso) {
  const v = cent(valor), dt = new Date(data).getTime();
  const out = [];
  for (const n of notas) {
    const em = n.emissao ? new Date(n.emissao).getTime() : null;
    if (em != null && (em > dt + 5 * 864e5 || em < dt - 366 * 864e5)) continue;
    const u = uso.get(n.numero);
    const resta = cent(n.valor) - cent(u.soma);
    if (u.fechada || resta <= 0 || v > resta + 1) continue;   // NF já recebida (TOTAL) ou sem saldo para este valor
    const doCliente = (cnpjDig && n.cnpjDig && (n.cnpjDig === cnpjDig || (cnpjDig.length === 14 && n.cnpjDig.slice(0, 8) === cnpjDig.slice(0, 8)))) || (nome && parecido(nome, n.destNome) >= 0.6);
    const total = u.soma === 0 && cent(n.valor) === v;
    const rest = u.soma > 0 && Math.abs(resta - v) <= 1;
    const parc = n.parcelas.some((p) => cent(p) === v);
    if (!total && !rest && !parc && !doCliente) continue;
    const tipo = total ? "TOTAL" : rest ? "RESTANTE" : "ENTRADA";
    const score = (total || rest || parc ? 2 : 0) + (doCliente ? 2 : 0) + (total || rest ? 0.5 : 0) + (em != null ? Math.max(0, 1 - (dt - em) / (120 * 864e5)) * 0.5 : 0);
    out.push({ n, total, parc: parc || rest, doCliente, score, tipo, valorBate: total || rest || parc });
  }
  return out.sort((a, b) => b.score - a.score);
}
const descr = (c) => `NF ${c.n.numero} (${[c.total ? "valor" : c.parc ? "parcela" : null, c.doCliente ? "cliente" : null].filter(Boolean).join(" + ")})`;

// ---------------- montagem ----------------
export async function montar(competencia) {
  const [lanc, notas, clientes] = await Promise.all([
    prisma.finLancamento.findMany({
      where: { competencia, desmembrado: false, substituido: false, valor: { gt: 0 } },
      orderBy: [{ data: "asc" }, { ordem: "asc" }],
      select: { id: true, data: true, historico: true, identificacao: true, valor: true, banco: true, grupo: true, origem: true },
    }),
    baseNfs(),
    prisma.cliente.findMany({ where: { cnpj: { not: null } }, select: { razaoSocial: true, nomeFantasia: true, cnpj: true } }),
  ]);

  // v362 — o que já foi recebido de cada NF (outros meses + linhas deste mês que ficam: editadas e manuais)
  const uso = novoUso();
  const hist = await prisma.finRecebimento.findMany({
    where: { nf: { not: null }, OR: [{ competencia: { not: competencia } }, { editado: true }, { origem: "MANUAL" }] },
    select: { nf: true, valor: true, tipoReceb: true, bloco: true, obs: true },
  });
  const valorNf = new Map(notas.map((n) => [chaveNf(n.numero), n.valor]));
  for (const r of hist) {
    if (r.bloco === "CONFIRMAR") continue;
    if (/^REF\. NF/.test(r.obs || "")) continue;   // v1218 — NF descontada no banco não fecha a NF: o cliente pode pagar direto à Meridian
    // linha antiga sem tipo: valor cheio da NF conta como TOTAL
    const t = r.tipoReceb || (valorNf.has(chaveNf(r.nf)) && Math.abs(cent(valorNf.get(chaveNf(r.nf))) - cent(r.valor)) <= 1 ? "TOTAL" : null);
    uso.add(r.nf, r.valor, t);
  }

  const buscarCnpj = (nome) => {
    if (!nome) return null;
    let melhor = null, score = 0;
    for (const n of notas) { const s = parecido(nome, n.destNome); if (s > score) { score = s; melhor = n.destCnpj; } }
    for (const c of clientes) {
      const s = Math.max(parecido(nome, c.razaoSocial), parecido(nome, c.nomeFantasia || ""));
      if (s > score) { score = s; melhor = formatarCnpj(c.cnpj); }
    }
    return score >= 0.6 ? melhor : null;
  };

  // v1212 — parceiros (factorings, FIDCs…): crédito deles vai para "A confirmar" já com nome e CNPJ do parceiro
  const parceiros = await import("@/lib/parceiros").then((m) => m.listarParceiros()).catch(() => []);
  const parceiroDe = (h, pagador) => parceiros.filter((p) => p.area !== "BANCO").find((p) => (p.cnpj && soDig(h).includes(soDig(p.cnpj))) || (pagador && (parecido(pagador, p.nome) >= 0.6 || parecido(p.nome, pagador) >= 0.75)));
  const linhas = [];
  const ignoradas = [];
  const pendentes = [];
  let ordem = 0;

  for (const l of lanc) {
    const h = `${l.historico || ""} ${l.identificacao || ""}`;

    // crédito da própria Meridian (conciliação entre contas): não entra na planilha
    if (casa(h, ORIGENS_IGNORAR)) { ignoradas.push({ data: l.data, historico: l.historico, valor: Number(l.valor) }); continue; }

    // boleto detalhado pela conciliação (substitui a LIQUIDACAO DE COBRANCA do extrato)
    const ehBoleto = String(l.grupo || "").startsWith("COB|") || /^BOLETO RECEBIDO/i.test(l.historico || "");
    if (ehBoleto) {
      const nome = String(l.historico || "").replace(/^BOLETO RECEBIDO\s*/i, "").trim().toUpperCase();
      const seuNumero = (String(l.identificacao || "").match(/T[ÍI]TULO\s+([^\s·]+)/i) || [])[1] || null;
      const numeroNf = seuNumero ? String(Number(seuNumero.split(/[-\/]/)[0]) || seuNumero.split(/[-\/]/)[0]) : null;
      const nota = numeroNf ? notas.find((n) => n.numero === numeroNf) : null;
      const pm = String(seuNumero || "").match(/(\d+)\s*\/\s*(\d+)\s*$/);
      const tipoReceb = pm ? (Number(pm[2]) <= 1 ? "TOTAL" : `${Number(pm[1])}/${Number(pm[2])}`) : null;   // v362
      if (numeroNf) uso.add(numeroNf, l.valor, tipoReceb === "TOTAL" ? "TOTAL" : "PARCELA");
      linhas.push({
        bloco: "BOLETO", ordem: ordem++, data: l.data, titulo: "LIQ COBRANÇA", valor: l.valor, tipoReceb,
        nf: seuNumero, nomePagador: nota ? nota.destNome : nome || null,
        cnpj: nota ? nota.destCnpj : buscarCnpj(nome), obs: null,
        origem: "AUTO", lancamentoId: l.id,
      });
      continue;
    }

    // consolidado de cobrança que ainda não foi detalhado: avisa em vez de sumir
    if (casa(h, [["LIQUIDACAO", "COBRANCA"]])) {
      linhas.push({
        bloco: "CONFIRMAR", ordem: ordem++, data: l.data, titulo: "LIQ COBRANÇA", valor: l.valor,
        nf: null, nomePagador: null, cnpj: null,
        obs: "COBRANÇA SEM DETALHAMENTO — ENVIE O PDF DE TÍTULOS PAGOS NA IMPORTAÇÃO",
        origem: "AUTO", lancamentoId: l.id,
      });
      continue;
    }

    if (ehDescontoDuplicata(h)) {   // v1213 — o pagador é o banco; as NFs entram como referência quando o contrato abre
      linhas.push({ bloco: "CREDITO", ordem: ordem++, data: l.data, titulo: "DESCONTO DE DUPLICATAS", valor: l.valor, nf: null,
        nomePagador: BRADESCO.nome, cnpj: BRADESCO.cnpj, obs: "DESCONTO DE DUPLICATAS", origem: "AUTO", lancamentoId: l.id });
      continue;
    }
    const proprio = casa(h, ORIGENS_PROPRIAS);
    const pagador = pagadorDoHistorico(l.historico, l.identificacao);
    const parc = proprio ? null : parceiroDe(h, pagador);
    const antecip = casa(h, ORIGENS_ANTECIPACAO) || !!parc;
    pendentes.push({ i: linhas.length, l, pagador, proprio, antecip });
    linhas.push({
      bloco: proprio || antecip ? "CONFIRMAR" : "CREDITO",
      ordem: ordem++,
      data: l.data,
      titulo: antecip ? NAT_ANT : tituloDoHistorico(l.historico),
      valor: l.valor,
      nf: null,
      nomePagador: parc ? parc.nome : pagador,
      cnpj: parc?.cnpj || cnpjDoHistorico(h) || buscarCnpj(pagador),
      obs: proprio ? "ORIGEM PRÓPRIA — CONFERIR" : parc ? `ANTECIPAÇÃO · ${parc.area} ${parc.nome} — CONFERIR`.slice(0, 190) : antecip ? "ANTECIPAÇÃO / FACTORING — CONFERIR" : null,
      origem: "AUTO",
      lancamentoId: l.id,
    });
  }

  // v362 — sugestão de NF (amarela, sem OBS): melhores casamentos primeiro, respeitando o saldo de cada NF
  const ops = pendentes.filter((x) => !x.proprio && !x.antecip).map((x) => {
    const lin = linhas[x.i];
    return { x, lin, c: candidatos(notas, { valor: lin.valor, data: lin.data, cnpjDig: soDig(lin.cnpj), nome: x.pagador }, uso) };
  });
  ops.sort((a, b) => (b.c[0]?.score || 0) - (a.c[0]?.score || 0));
  for (const { x, lin } of ops) {
    const c = candidatos(notas, { valor: lin.valor, data: lin.data, cnpjDig: soDig(lin.cnpj), nome: x.pagador }, uso);   // de novo: o saldo muda a cada escolha
    const forte = c.find((k) => k.valorBate && k.doCliente);
    const soValor = c.filter((k) => k.valorBate);
    const escolhido = forte || (soValor.length === 1 ? soValor[0] : null);
    if (escolhido) {
      uso.add(escolhido.n.numero, lin.valor, escolhido.tipo);
      Object.assign(lin, { nf: escolhido.n.numero, nfSugerida: true, tipoReceb: escolhido.tipo, obs: null,
        nomePagador: escolhido.n.destNome || lin.nomePagador, cnpj: escolhido.n.destCnpj || lin.cnpj });
    } else if (c.length) {
      lin.obs = `POSSÍVEIS: ${c.slice(0, 3).map(descr).join(" · ")}`;
      const cli = c.find((k) => k.doCliente);
      if (cli && !lin.cnpj) lin.cnpj = cli.n.destCnpj;
    }
  }
  return { linhas, ignoradas };
}

// Gera/atualiza a planilha preservando as linhas editadas à mão e as manuais.
export async function gerar(competencia) {
  const { linhas: novas, ignoradas } = await montar(competencia);
  const antigas = await prisma.finRecebimento.findMany({ where: { competencia } });
  const travadas = antigas.filter((r) => r.editado || r.origem === "MANUAL");

  // remove só o que foi gerado automaticamente e não foi mexido
  await prisma.finRecebimento.deleteMany({ where: { competencia, editado: false, origem: { not: "MANUAL" } } });

  const jaTem = (n) => travadas.some((t) =>
    (n.lancamentoId && t.lancamentoId === n.lancamentoId) ||
    (!n.lancamentoId && cent(t.valor) === cent(n.valor) && String(t.nf || "") === String(n.nf || "") && t.bloco === n.bloco));

  const exc = await excluidasDoMes(competencia);   // v1523 — o que foi para a lixeira não volta na próxima geração
  const criar = novas.filter((n) => !jaTem(n) && !(n.lancamentoId && exc.lanc.has(n.lancamentoId)) && !exc.chaves.has(chaveLinha(n)));
  if (criar.length) {
    await prisma.finRecebimento.createMany({
      data: criar.map((n) => ({ ...n, competencia, valor: n.valor })),
    });
  }
  // v1210 — desconto de duplicatas: cada crédito abre nas parcelas do contrato (NF e parcela de cada boleto)
  let descontos = 0;
  for (const l of await prisma.finRecebimento.findMany({ where: { competencia, nf: null, editado: false } }))
    if (ehDescontoDuplicata(`${l.titulo} ${l.nomePagador} ${l.obs || ""}`)) { const r = await expandirDesconto(l.id).catch(() => null); if (r?.ok && !r.ja) descontos++; }
  await normalizarDescontos(competencia);
  await normalizarNaturezas(competencia);
  const canceladas = await separarCanceladas(competencia);
  const total = await prisma.finRecebimento.count({ where: { competencia } });
  return {
    descontos, canceladas,
    criadas: criar.length, preservadas: travadas.length, total,
    ignoradas: ignoradas.length,
    ignoradasValor: ignoradas.reduce((s, i) => s + i.valor, 0),
  };
}

export const BLOCOS = { CREDITO: "Créditos recebidos", BOLETO: "Boletos (cobrança)", CONFIRMAR: "A confirmar" };
export const ORDEM_BLOCOS = ["CREDITO", "BOLETO", "CONFIRMAR"];

// ---------------- v1208 — sugestão de NF em tempo real (qualquer mês) ----------------
//   Para uma entrada pendente: identifica o cliente (CNPJ, raiz do CNPJ ou nome) e lista as NFs dele ainda com saldo,
//   emitidas em qualquer mês. Casa por valor: NF cheia, saldo que falta, parcela da NF, soma de 2 a 4 NFs e contas a receber abertas.
async function usoAtual(excetoId) {
  const uso = novoUso();
  const notas = await baseNfs();
  const valorNf = new Map(notas.map((n) => [chaveNf(n.numero), n.valor]));
  const hist = await prisma.finRecebimento.findMany({ where: { nf: { not: null }, ...(excetoId ? { id: { not: excetoId } } : {}) }, select: { nf: true, valor: true, tipoReceb: true, bloco: true, obs: true } });
  for (const r of hist) {
    if (r.bloco === "CONFIRMAR") continue;
    if (/^REF\. NF/.test(r.obs || "")) continue;   // v1218 — NF descontada no banco não fecha a NF: o cliente pode pagar direto à Meridian
    const t = r.tipoReceb || (valorNf.has(chaveNf(r.nf)) && Math.abs(cent(valorNf.get(chaveNf(r.nf))) - cent(r.valor)) <= 1 ? "TOTAL" : null);
    uso.add(r.nf, r.valor, t);
  }
  return { uso, notas };
}
// v1213 — NF de parcela descontada (referência na OBS) já foi antecipada pelo banco: conta como recebida
async function usoDescontos(uso) {
  for (const r of await prisma.finRecebimento.findMany({ where: { titulo: { in: ["DESCONTO DE DUPLICATAS", NAT_ANT] }, nf: null, obs: { startsWith: "REF. NF" } }, select: { obs: true, valor: true, tipoReceb: true } })) {
    const n = (r.obs.match(/^REF\. NF\s+(\d+)/) || [])[1];
    if (n) uso.add(n, r.valor, r.tipoReceb === "TOTAL" ? "TOTAL" : "PARCELA");
  }
}
const raiz = (d) => (d && d.length === 14 ? d.slice(0, 8) : d);

function analisarLinha(lin, notas, uso, clientes, titulos) {
  const v = cent(lin.valor), dt = lin.data ? new Date(lin.data).getTime() : Date.now();
  let cnpjDig = soDig(lin.cnpj);
  const nome = lin.nomePagador || "";
  // cliente: CNPJ da linha; senão o nome parecido com destinatário de NF ou cadastro de clientes
  if (!cnpjDig && nome) {
    let melhor = null, sc = 0;
    for (const n of notas) { const s = parecido(nome, n.destNome); if (s > sc) { sc = s; melhor = n.cnpjDig; } }
    for (const c of clientes) { const s = Math.max(parecido(nome, c.razaoSocial), parecido(nome, c.nomeFantasia || "")); if (s > sc) { sc = s; melhor = soDig(c.cnpj); } }
    if (sc >= 0.6) cnpjDig = melhor;
  }
  const doCli0 = (n) => (cnpjDig && n.cnpjDig && raiz(n.cnpjDig) === raiz(cnpjDig)) || (nome && parecido(nome, n.destNome) >= 0.6);
  // v1208 — grupo do cliente (ex.: TOP SERVICE paga notas da GRABER, as duas do grupo GPS): NFs e contas de todas as empresas do grupo
  const cliPag = cnpjDig ? clientes.find((c) => raiz(soDig(c.cnpj)) === raiz(cnpjDig)) : null;
  const grupoId = cliPag?.grupoId || null, grupoNome = cliPag?.grupo?.nome || null;
  const raizesGrupo = new Set(grupoId ? clientes.filter((c) => c.grupoId === grupoId).map((c) => raiz(soDig(c.cnpj))) : []);
  const doGrupo = (doc) => !!grupoId && !!doc && raizesGrupo.has(raiz(soDig(doc)));
  const doCli = (n) => doCli0(n) || doGrupo(n.cnpjDig);
  const abertas = [];
  for (const n of notas) {
    const em = n.emissao ? new Date(n.emissao).getTime() : null;
    if (em != null && em > dt + 10 * 864e5) continue;             // NF emitida depois do crédito (folga de 10 dias)
    const u = uso.get(n.numero);
    const resta = cent(n.valor) - cent(u.soma);
    if (u.fechada || resta <= 0) continue;
    abertas.push({ n, resta, recebido: u.soma, cliente: doCli(n), grupo: !doCli0(n) && doGrupo(n.cnpjDig) });
  }
  const doCliente = abertas.filter((a) => a.cliente).sort((a, b) => new Date(b.n.emissao) - new Date(a.n.emissao));
  const sug = [];
  const push = (s) => { const k = s.nfs.map((x) => x.numero || `c${x.conta?.id}`).sort().join("+"); if (!sug.some((y) => y.k === k)) sug.push({ ...s, k }); };
  const desc = (a) => ({ numero: a.n.numero, valor: a.resta / 100, valorNf: a.n.valor, emissao: a.n.emissao, destNome: a.n.destNome, destCnpj: a.n.destCnpj });
  for (const a of abertas) {
    const cheia = a.recebido === 0 && cent(a.n.valor) === v, falta = a.recebido > 0 && Math.abs(a.resta - v) <= 1, parc = a.n.parcelas.some((p) => cent(p) === v);
    if (!cheia && !falta && !parc) continue;
    if (!a.cliente && !cheia && !falta) continue;
    push({ nfs: [{ ...desc(a), valor: v / 100, tipo: cheia ? "TOTAL" : falta ? "RESTANTE" : "ENTRADA" }], motivo: (cheia ? "valor da NF" : falta ? "saldo que faltava" : "parcela da NF") + (a.grupo ? ` · NF de ${a.n.destNome} (grupo ${grupoNome})` : ""),
      cliente: a.cliente, score: (a.cliente ? (a.grupo ? 4.5 : 5) : 0) + (cheia || falta ? 3 : 2) + (a.n.emissao ? Math.max(0, 1 - (dt - new Date(a.n.emissao)) / (180 * 864e5)) : 0) });
  }
  // soma de 2 a 4 NFs do mesmo cliente (pagamento de várias notas de uma vez)
  const pool = doCliente.slice(0, 24);
  const combos = [];
  const rec = (ini, esc, soma) => {
    if (combos.length > 20) return;
    if (esc.length >= 2 && Math.abs(soma - v) <= esc.length) { combos.push([...esc]); return; }
    if (esc.length === 4 || soma > v + 4) return;
    for (let i = ini; i < pool.length; i++) { esc.push(pool[i]); rec(i + 1, esc, soma + pool[i].resta); esc.pop(); }
  };
  if (v > 0) rec(0, [], 0);
  for (const c of combos) push({ nfs: c.map((a) => ({ ...desc(a), tipo: a.recebido === 0 ? "TOTAL" : "RESTANTE" })), motivo: `soma de ${c.length} NFs${c.some((a) => a.grupo) ? ` (grupo ${grupoNome})` : ""}`, cliente: true, score: 6 - c.length * 0.3 - (c.some((a) => a.grupo) ? 0.2 : 0) });
  // contas a receber em aberto (qualquer mês) do cliente: a mesma conta, ou a soma de 2–4 contas — com NF ou não (entrada de pedido, serviço…)
  const contaDoCli = (t) => (cnpjDig && t.documento && raiz(soDig(t.documento)) === raiz(cnpjDig)) || (nome && parecido(nome, t.parceiro || "") >= 0.6) || doGrupo(t.documento);
  const nfDaConta = (t) => { const m = String(t.numeroDoc || "").match(/^(\d{3,})/) || String(t.titulo || "").match(/\bNF\s*(\d{3,})/i); return m ? m[1] : null; };
  const contas = titulos.filter((t) => contaDoCli(t)).sort((a, b) => Math.abs(new Date(a.vencimento) - dt) - Math.abs(new Date(b.vencimento) - dt));
  const daConta = (t) => {
    const nfN = nfDaConta(t), a = nfN ? abertas.find((x) => chaveNf(x.n.numero) === chaveNf(nfN)) : null;
    return { numero: nfN, valor: Number(t.valor), valorNf: a?.n.valor ?? null, emissao: a?.n.emissao ?? null, destNome: a?.n.destNome || t.parceiro, destCnpj: a?.n.destCnpj || (t.documento ? formatarCnpj(t.documento) : null),
      tipo: a && a.recebido === 0 && cent(a.n.valor) === cent(t.valor) ? "TOTAL" : /ENTRADA/i.test(t.titulo || "") ? "ENTRADA" : nfN ? "ENTRADA" : null,
      conta: { id: t.id, titulo: t.titulo, vencimento: t.vencimento, valor: Number(t.valor) } };
  };
  const venc = (t) => new Date(t.vencimento).toLocaleDateString("pt-BR");
  for (const t of contas) if (cent(t.valor) === v) push({ nfs: [daConta(t)], motivo: `conta a receber em aberto: ${t.titulo} (venc. ${venc(t)})${doGrupo(t.documento) && !(cnpjDig && raiz(soDig(t.documento)) === raiz(cnpjDig)) ? ` · ${t.parceiro} (grupo ${grupoNome})` : ""}`, cliente: true, score: 7 + (Math.abs(new Date(t.vencimento) - dt) < 15 * 864e5 ? 1 : 0) });
  const poolC = contas.slice(0, 18), combC = [];
  const recC = (ini, esc, soma) => {
    if (combC.length > 12) return;
    if (esc.length >= 2 && Math.abs(soma - v) <= esc.length) { combC.push([...esc]); return; }
    if (esc.length === 4 || soma > v + 4) return;
    for (let i = ini; i < poolC.length; i++) { esc.push(poolC[i]); recC(i + 1, esc, soma + cent(poolC[i].valor)); esc.pop(); }
  };
  if (v > 0) recC(0, [], 0);
  for (const c of combC) push({ nfs: c.map(daConta), motivo: `soma de ${c.length} contas a receber em aberto`, cliente: true, score: 6.5 - c.length * 0.3 });
  sug.sort((a, b) => b.score - a.score);
  return { cnpj: cnpjDig ? formatarCnpj(cnpjDig) : null, grupo: grupoNome, sugestoes: sug.slice(0, 8).map(({ k, ...s }) => s),
    abertas: doCliente.slice(0, 60).map((a) => ({ numero: a.n.numero, valorNf: a.n.valor, saldo: a.resta / 100, emissao: a.n.emissao, destNome: a.n.destNome, destCnpj: a.n.destCnpj, grupo: a.grupo })) };
}
async function contexto(excetoId) {
  const [{ uso, notas }, clientes, titulos] = await Promise.all([
    usoAtual(excetoId),
    prisma.cliente.findMany({ where: { cnpj: { not: null } }, select: { razaoSocial: true, nomeFantasia: true, cnpj: true, grupoId: true, grupo: { select: { nome: true } } } }),
    prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: { in: ["ABERTO", "EXECUCAO"] } }, select: { id: true, titulo: true, numeroDoc: true, valor: true, documento: true, parceiro: true, vencimento: true } }),
  ]);
  return { uso, notas, clientes, titulos };
}

export async function sugerirNfsLinha(id) {
  const lin = await prisma.finRecebimento.findUnique({ where: { id: Number(id) || 0 } });
  if (!lin) return { error: "Linha não encontrada." };
  if (ehDescontoDuplicata(`${lin.titulo} ${lin.nomePagador} ${lin.obs || ""}`)) {   // v1210
    const d = await parcelasDoDesconto({ lancamentoId: lin.lancamentoId, data: lin.data, valor: lin.valor });
    return { linha: { id: lin.id, valor: Number(lin.valor) }, desconto: d ? { contrato: d.contrato, face: d.face, liquido: d.liquido } : null, cnpj: null, abertas: [],
      sugestoes: d ? [{ desconto: true, nfs: d.nfs.map((x) => ({ ...x, numero: x.numero || x.seu })), motivo: `contrato de desconto ${d.contrato}: ${d.nfs.length} duplicata(s), face R$ ${d.face.toFixed(2)} → líquido R$ ${d.liquido.toFixed(2)}`, cliente: true, score: 10 }] : [],
      aviso: d ? null : "Contrato de desconto não encontrado: suba o PDF do contrato na Importação (Antecipação) e tente de novo." };
  }
  const cx = await contexto(lin.id);
  const r = analisarLinha(lin, cx.notas, cx.uso, cx.clientes, cx.titulos);
  // v1218 — NF que foi descontada no banco: avisa (o cliente pagou direto à Meridian → quitar o título com o banco)
  const desc = new Map();
  for (const x of await prisma.finRecebimento.findMany({ where: { obs: { startsWith: "REF. NF" } }, select: { nf: true, obs: true, data: true } })) {
    const n = x.nf || (x.obs.match(/^REF\. NF\s+(\d+)/) || [])[1]; const c = (x.obs.match(/CONTRATO\s+(\S+)/) || [])[1];
    if (n) desc.set(chaveNf(n), `descontada no banco${c ? ` (contrato ${c}` : " ("}${x.data ? ` em ${new Date(x.data).toLocaleDateString("pt-BR", { timeZone: "UTC" })}` : ""})`);
  }
  for (const sg of r.sugestoes || []) { const ds = sg.nfs.map((n) => n.numero && desc.get(chaveNf(n.numero))).filter(Boolean); if (ds.length) sg.motivo += ` · NF ${ds[0]} — se o cliente pagou à Meridian, quitar o título no banco`; }
  return { linha: { id: lin.id, valor: Number(lin.valor), nomePagador: lin.nomePagador, cnpj: lin.cnpj }, ...r };
}

// aplica a sugestão: uma NF → preenche a linha; várias NFs → a linha vira uma por NF (mesmo crédito, valores de cada nota)
export async function aplicarNfs(id, nfs) {
  const lin = await prisma.finRecebimento.findUnique({ where: { id: Number(id) || 0 } });
  if (!lin || !Array.isArray(nfs) || !nfs.length) return { error: "Nada para aplicar." };
  const soma = nfs.reduce((s, x) => s + cent(x.valor), 0);
  if (nfs.length > 1 && Math.abs(soma - cent(lin.valor)) > nfs.length) return { error: "A soma das NFs não bate com o valor do crédito." };
  const base = { nfSugerida: false, editado: true };
  const dados = (x) => ({ nf: x.numero ? String(x.numero) : null, tipoReceb: x.tipo || null, nomePagador: x.destNome ? String(x.destNome).toUpperCase() : lin.nomePagador, cnpj: x.destCnpj || lin.cnpj,
    ...(x.conta ? { obs: `ORIGEM: ${String(x.conta.titulo || "").toUpperCase()} (VENC. ${new Date(x.conta.vencimento).toLocaleDateString("pt-BR")})`.slice(0, 190) } : {}) });
  if (nfs.length === 1) { await prisma.finRecebimento.update({ where: { id: lin.id }, data: { ...base, ...dados(nfs[0]) } }); return { ok: true, linhas: 1 }; }
  let resto = cent(lin.valor);
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < nfs.length; i++) {
      const val = i === nfs.length - 1 ? resto : cent(nfs[i].valor); resto -= val;
      const d = { ...base, ...dados(nfs[i]), valor: val / 100, obs: `${nfs[i].conta ? `ORIGEM: ${String(nfs[i].conta.titulo || "").toUpperCase()} · ` : ""}CRÉDITO DE R$ ${(cent(lin.valor) / 100).toFixed(2).replace(".", ",")} DIVIDIDO EM ${nfs.length} NFs` };
      if (i === 0) await tx.finRecebimento.update({ where: { id: lin.id }, data: d });
      else await tx.finRecebimento.create({ data: { competencia: lin.competencia, bloco: lin.bloco, ordem: lin.ordem, data: lin.data, titulo: lin.titulo, origem: lin.origem, lancamentoId: lin.lancamentoId, ...d } });
    }
  });
  return { ok: true, linhas: nfs.length };
}

// passa por todas as entradas sem NF do mês e põe a sugestão única e forte em amarelo (somas de NFs vão na OBS para conferir)
export async function sugerirPendentes(competencia) {
  // v1210 — desconto de duplicatas: abre nas parcelas do contrato (NF e parcela de cada boleto)
  let descontos = 0;
  for (const l of await prisma.finRecebimento.findMany({ where: { competencia, nf: null } }))
    if (ehDescontoDuplicata(`${l.titulo} ${l.nomePagador} ${l.obs || ""}`)) { const r = await expandirDesconto(l.id); if (r.ok && !r.ja) descontos++; }
  const ls = (await prisma.finRecebimento.findMany({ where: { competencia, nf: null, bloco: "CREDITO" }, orderBy: { ordem: "asc" } })).filter((l) => !ehDescontoDuplicata(`${l.titulo} ${l.nomePagador} ${l.obs || ""}`));
  const cx = await contexto(null);
  let nfs = 0, somas = 0;
  for (const lin of ls) {
    const r = analisarLinha(lin, cx.notas, cx.uso, cx.clientes, cx.titulos);
    const fortes = r.sugestoes.filter((s) => s.cliente && s.nfs.length === 1);
    const um = fortes.length === 1 || (fortes.length > 1 && fortes[0].score - fortes[1].score >= 2) ? fortes[0] : null;
    if (um) {
      const x = um.nfs[0];
      await prisma.finRecebimento.update({ where: { id: lin.id }, data: { nf: x.numero ? String(x.numero) : null, nfSugerida: !!x.numero, tipoReceb: x.tipo, ...(x.conta ? { obs: `ORIGEM: ${String(x.conta.titulo || "").toUpperCase()}`.slice(0, 190) } : {}), nomePagador: x.destNome ? String(x.destNome).toUpperCase() : lin.nomePagador, cnpj: x.destCnpj || lin.cnpj || r.cnpj, ...(x.conta ? {} : { obs: null }) } });
      if (x.numero) cx.uso.add(x.numero, lin.valor, x.tipo); nfs++;
    } else if (r.sugestoes.length) {
      const s = r.sugestoes[0];
      await prisma.finRecebimento.update({ where: { id: lin.id }, data: { obs: `SUGESTÃO: ${s.nfs.map((x) => (x.numero ? `NF ${x.numero}` : x.conta?.titulo || "conta")).join(" + ")} (${s.motivo})`.slice(0, 190), cnpj: lin.cnpj || r.cnpj } });
      if (s.nfs.length > 1) somas++;
    } else if (!lin.cnpj && r.cnpj) await prisma.finRecebimento.update({ where: { id: lin.id }, data: { cnpj: r.cnpj } });
  }
  return { ok: true, analisadas: ls.length, nfs, somas, descontos };
}

// ---------------- v1210 — desconto de duplicatas: o crédito é a soma das parcelas do contrato ----------------
//   Acha o contrato (FinAntecipacao) pelo lançamento do extrato ou pela data + valor líquido e devolve cada parcela
//   (NF, parcela k/n, sacado, CNPJ), com o líquido rateado pelo valor de face (a soma fecha com o crédito).
export const ehDescontoDuplicata = (txt) => /DESCONTO\s+DE\s+DUPLICATA/i.test(String(txt || ""));
export async function parcelasDoDesconto({ lancamentoId, data, valor }) {
  // o crédito do extrato é desmembrado na importação do contrato (receita cheia − encargos): a linha da planilha é a PARTE
  // "DESCONTO DE DUPLICATAS · CONTRATO X · VALOR DOS TÍTULOS" (valor de face) e o contrato guarda o lançamento PAI
  const lanc = lancamentoId ? await prisma.finLancamento.findUnique({ where: { id: lancamentoId }, select: { id: true, paiId: true, historico: true, identificacao: true } }) : null;
  const ctr = (String(`${lanc?.historico || ""} ${lanc?.identificacao || ""}`).match(/CONTRATO\s+(?:DE\s+DESCONTO\s+)?([A-Z0-9.\/-]{3,})/i) || [])[1];
  let a = null;
  if (ctr) a = await prisma.finAntecipacao.findFirst({ where: { contrato: ctr } });
  if (!a && lanc) a = await prisma.finAntecipacao.findFirst({ where: { lancamentoId: { in: [lanc.id, lanc.paiId].filter(Boolean) } } });
  if (!a && data) {
    // data (±5 dias) e valor: líquido (crédito cheio) ou valor da operação (parte já desmembrada)
    const d = new Date(data), ini = new Date(d.getTime() - 5 * 864e5), fim = new Date(d.getTime() + 5 * 864e5);
    const cs = await prisma.finAntecipacao.findMany({ where: { data: { gte: ini, lte: fim } } });
    const v = cent(valor);
    a = cs.find((c) => Math.abs(cent(c.valorLiquido) - v) <= 5 || Math.abs(cent(c.valorOperacao) - v) <= 5)
      || cs.find((c) => Array.isArray(c.itens) && Math.abs(c.itens.reduce((s2, i) => s2 + cent(i.valor), 0) - v) <= 5) || null;
  }
  if (!a && data) {
    // sem contrato importado: contas a receber descontadas no Bradesco perto da data, cuja soma (face) fecha com o crédito
    const d = new Date(data), ini = new Date(d.getTime() - 5 * 864e5), fim = new Date(d.getTime() + 5 * 864e5);
    const ts = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", antecipadoEm: { gte: ini, lte: fim } }, select: { id: true, titulo: true, numeroDoc: true, documento: true, parceiro: true, valor: true, valorBruto: true, vencimento: true, antecipadoEm: true, antecipacaoId: true } });
    const grupos = {};
    for (const t of ts) (grupos[t.antecipacaoId ? `c${t.antecipacaoId}` : `d${t.antecipadoEm.toISOString().slice(0, 10)}`] ||= []).push(t);
    const v = cent(valor);
    for (const g of Object.values(grupos)) {
      const face = g.reduce((s2, t) => s2 + cent(t.valorBruto || t.valor), 0), liqT = g.reduce((s2, t) => s2 + cent(t.valor), 0);
      if (Math.abs(face - v) <= 5 || Math.abs(liqT - v) <= 5 || (v < face && v > face * 0.9)) {
        a = { contrato: "(sem contrato importado)", data, valorLiquido: valor, itens: g.map((t, k) => ({ contaId: t.id, seu: t.numeroDoc, sacado: t.parceiro, valor: Number(t.valorBruto || t.valor), vencimento: t.vencimento.toISOString().slice(0, 10), parcela: k + 1 })) };
        break;
      }
    }
  }
  if (!a || !Array.isArray(a.itens) || !a.itens.length) return null;
  const forma = a.forma || "BRADESCO";
  const ids = a.itens.map((i) => i.contaId).filter(Boolean);
  const contas = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } }, select: { id: true, titulo: true, numeroDoc: true, documento: true, parceiro: true } }) : [];
  const porId = Object.fromEntries(contas.map((c) => [c.id, c]));
  const face = a.itens.reduce((s, i) => s + cent(i.valor), 0), liq = cent(valor || a.valorLiquido);
  let acum = 0;
  const nfs = a.itens.map((i, k) => {
    const c = porId[i.contaId] || null;
    const seu = String(i.seu || c?.numeroDoc || "").trim();
    const nfN = (seu.match(/^0*(\d{2,})/) || String(c?.titulo || "").match(/\bNF\s*(\d{2,})/i) || [])[1] || null;
    const pm = seu.match(/(\d+)\s*\/\s*(\d+)(?:-[A-Z]\d*)?\s*$/i);
    const v = k === a.itens.length - 1 ? liq - acum : Math.round((cent(i.valor) * liq) / face); acum += v;
    return { numero: nfN, valor: v / 100, valorFace: Number(i.valor), tipo: pm ? (Number(pm[2]) <= 1 ? "TOTAL" : `${Number(pm[1])}/${Number(pm[2])}`) : null,
      destNome: (i.sacado || c?.parceiro || "").toUpperCase() || null, destCnpj: c?.documento ? formatarCnpj(c.documento) : null, vencimento: i.vencimento, seu };
  });
  return { contrato: a.contrato, forma, data: a.data, liquido: liq / 100, face: face / 100, nfs };
}
export async function expandirDesconto(id) {
  const lin = await prisma.finRecebimento.findUnique({ where: { id: Number(id) || 0 } });
  if (!lin) return { error: "Linha não encontrada." };
  // já aberto (parcelas com REF. NF / CONTRATO na OBS): não divide de novo
  if (lin.editado && /^REF\. NF|CONTRATO /.test(lin.obs || "")) return { ok: true, ja: true };
  const d = await parcelasDoDesconto({ lancamentoId: lin.lancamentoId, data: lin.data, valor: lin.valor });
  if (!d) return { error: "Contrato de desconto não encontrado para este crédito: suba o PDF do contrato (Importação › Antecipação)." };
  const r = await aplicarNfs(lin.id, d.nfs.map((x) => ({ ...x, numero: x.numero || x.seu || null })));
  if (r.error) return r;
  // OBS de cada parcela: contrato, face e vencimento
  const ls = await prisma.finRecebimento.findMany({ where: { competencia: lin.competencia, lancamentoId: lin.lancamentoId || -1 }, orderBy: { id: "asc" } });
  const pg = await pagadorDoDesconto(d.forma);
  for (let k = 0; k < ls.length && k < d.nfs.length; k++)
    await prisma.finRecebimento.update({ where: { id: ls[k].id }, data: { titulo: NAT_ANT, nf: d.nfs[k].numero ? String(d.nfs[k].numero) : null, nfSugerida: false, nomePagador: pg.nome, cnpj: pg.cnpj, obs: obsDesconto({ ...d.nfs[k], numero: d.nfs[k].numero || d.nfs[k].seu }, d.contrato) } });
  return { ok: true, parcelas: d.nfs.length, contrato: d.contrato };
}

// v1213 — OBS da parcela descontada: NF e cliente como referência, contrato, face e vencimento
const obsDesconto = (x, contrato) => [`REF. NF ${x.numero || "?"}${x.tipo && x.tipo !== "TOTAL" ? ` (${x.tipo})` : ""}`, x.destNome, x.destCnpj, `CONTRATO ${contrato}`,
  x.valorFace != null ? `FACE R$ ${Number(x.valorFace).toFixed(2).replace(".", ",")}` : null, x.vencimento ? `VENC. ${String(x.vencimento).slice(0, 10).split("-").reverse().join("/")}` : null].filter(Boolean).join(" · ").slice(0, 190);

async function pagadorDoDesconto(forma) {
  if (!forma || forma === "BRADESCO") return BRADESCO;
  const ps = await import("@/lib/parceiros").then((m) => m.listarParceiros()).catch(() => []);
  const chave = semAcento(forma).replace(/_/g, " ");
  const p = ps.find((x) => semAcento(x.nome).includes(chave));
  return p ? { nome: p.nome, cnpj: p.cnpj || null } : { nome: chave, cnpj: null };
}

// linhas de desconto abertas antes da v1213 (cliente no pagador e NF na coluna): passa para o banco com NF/cliente na OBS
export async function normalizarDescontos(competencia) {
  const ls = (await prisma.finRecebimento.findMany({ where: { competencia, titulo: { in: ["DESCONTO DE DUPLICATAS", NAT_ANT] } } }))
    .filter((l) => l.titulo === "DESCONTO DE DUPLICATAS" || /CONTRATO /.test(l.obs || ""));
  const formas = {};
  for (const l of ls) {
    if (/^REF\. NF/.test(l.obs || "")) {   // v1215 — a NF de referência também fica na coluna NF
      const n = (l.obs.match(/^REF\. NF\s+(\d+)/) || [])[1];
      if (n && !l.nf) await prisma.finRecebimento.update({ where: { id: l.id }, data: { nf: n, nfSugerida: false } });
      continue;
    }
    const ctr = (String(l.obs || "").match(/CONTRATO\s+(\S+)/) || [])[1];
    if (ctr && !(ctr in formas)) formas[ctr] = (await prisma.finAntecipacao.findFirst({ where: { contrato: ctr }, select: { forma: true } }))?.forma || "BRADESCO";
    const pg = await pagadorDoDesconto(ctr ? formas[ctr] : "BRADESCO");
    if (!ctr) { if (l.nomePagador !== pg.nome) await prisma.finRecebimento.update({ where: { id: l.id }, data: { nomePagador: pg.nome, cnpj: pg.cnpj } }); continue; }
    const ref = [`REF. NF ${l.nf || "?"}${l.tipoReceb && l.tipoReceb !== "TOTAL" ? ` (${l.tipoReceb})` : ""}`, l.nomePagador !== pg.nome ? l.nomePagador : null, l.cnpj !== pg.cnpj ? l.cnpj : null, l.obs];
    await prisma.finRecebimento.update({ where: { id: l.id }, data: { nomePagador: pg.nome, cnpj: pg.cnpj, nfSugerida: false, obs: ref.filter(Boolean).join(" · ").slice(0, 190) } });
  }
}

// v1743 — antecipação de NF cancelada não é receita (o banco cobra de volta): sai do total e fica em "A confirmar", marcada na OBS
export async function separarCanceladas(competencia) {
  const ls = (await prisma.finRecebimento.findMany({ where: { competencia, bloco: "CREDITO", obs: { startsWith: "REF. NF" } } })).filter((l) => !ehNfCancelada(l));
  const num = (l) => chaveNf((l.obs.match(/^REF\. NF\s+(\d+)/) || [])[1] || l.nf);
  const nums = [...new Set(ls.map(num).filter(Boolean))];
  if (!nums.length) return 0;
  const fs = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", empresa: "MERIDIAN", numero: { in: nums } }, select: { numero: true, motivo: true } });
  const canc = new Set(fs.filter((f) => /CANCELADA/i.test(f.motivo || "")).map((f) => chaveNf(f.numero)));
  for (const f of fs) if (!/CANCELADA/i.test(f.motivo || "")) canc.delete(chaveNf(f.numero));   // mesmo número vigente em outra série: não mexe
  let n = 0;
  for (const l of ls) if (canc.has(num(l))) {
    await prisma.finRecebimento.update({ where: { id: l.id }, data: { bloco: "CONFIRMAR", editado: true, obs: l.obs.replace(/^(REF\. NF\s+\d+(?: \([^)]*\))?)/, `$1 · ${NF_CANCELADA}`).slice(0, 190) } });
    n++;
  }
  return n;
}

// v1216 — TÍTULO vira a NATUREZA (PIX/TED recebido, liquidação de cobrança, antecipação de recebíveis, outros);
// linha "A confirmar" que já foi conferida e está completa vai para o seu lugar
export async function normalizarNaturezas(competencia) {
  const ls = await prisma.finRecebimento.findMany({ where: { competencia } });
  for (const l of ls) {
    const titulo = naturezaDe(l);
    const data = {};
    if (l.titulo !== titulo && !(l.titulo === "DESCONTO DE DUPLICATAS" && !l.editado)) data.titulo = titulo;
    if (l.bloco === "CONFIRMAR" && l.editado && !ehNfCancelada(l) && !incompleta({ ...l, titulo })) data.bloco = blocoDaNatureza(titulo);
    const dg = String(l.cnpj || "").replace(/\D/g, "");   // v1218 — CNPJ sem zeros à esquerda
    if (dg.length === 12 || dg.length === 13) data.cnpj = formatarCnpj(dg.padStart(14, "0"));
    if (Object.keys(data).length) await prisma.finRecebimento.update({ where: { id: l.id }, data });
  }
}


// ---------------- v1523 — lixeira dos recebimentos (30 dias) ----------------
export const LIXEIRA_DIAS = 30;
const chaveLinha = (l) => `${l.bloco}|${cent(l.valor)}|${l.data ? new Date(l.data).toISOString().slice(0, 10) : ""}|${String(l.nomePagador || "").trim()}`;
export async function excluirRecebimentos(ids, quem) {
  const ls = await prisma.finRecebimento.findMany({ where: { id: { in: ids.map(Number).filter((x) => x > 0) } } });
  if (!ls.length) return { ok: true, excluidas: 0 };
  await prisma.$transaction([
    prisma.finRecebimentoLixeira.createMany({ data: ls.map((l) => ({ competencia: l.competencia, recebimentoId: l.id, lancamentoId: l.lancamentoId, chave: chaveLinha(l),
      dados: { ...l, valor: Number(l.valor), data: l.data ? l.data.toISOString() : null, createdAt: undefined, updatedAt: undefined }, excluidoPor: quem || null })) }),
    prisma.finRecebimento.deleteMany({ where: { id: { in: ls.map((l) => l.id) } } }),
  ]);
  return { ok: true, excluidas: ls.length };
}
export async function listarLixeira(competencia) {
  const lim = new Date(Date.now() - LIXEIRA_DIAS * 864e5);
  const ls = await prisma.finRecebimentoLixeira.findMany({ where: { competencia, restauradoEm: null, excluidoEm: { gte: lim } }, orderBy: { excluidoEm: "desc" } });
  return ls.map((x) => ({ id: x.id, excluidoEm: x.excluidoEm, excluidoPor: x.excluidoPor, diasRestantes: Math.max(0, Math.ceil((+x.excluidoEm + LIXEIRA_DIAS * 864e5 - Date.now()) / 864e5)),
    data: x.dados?.data || null, valor: x.dados?.valor, titulo: x.dados?.titulo, nomePagador: x.dados?.nomePagador, nf: x.dados?.nf, obs: x.dados?.obs, bloco: x.dados?.bloco }));
}
export async function restaurarLixeira(id) {
  const x = await prisma.finRecebimentoLixeira.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || x.restauradoEm) return { error: "Item não está mais na lixeira." };
  if (+x.excluidoEm < Date.now() - LIXEIRA_DIAS * 864e5) return { error: `Passou dos ${LIXEIRA_DIAS} dias: não dá mais para restaurar.` };
  const d = x.dados || {};
  const campos = ["competencia", "bloco", "ordem", "titulo", "nf", "nomePagador", "cnpj", "obs", "tipoReceb", "nfSugerida", "origem", "lancamentoId"];
  const data = Object.fromEntries(campos.filter((k) => d[k] !== undefined).map((k) => [k, d[k]]));
  const nova = await prisma.finRecebimento.create({ data: { ...data, competencia: x.competencia, valor: d.valor, data: d.data ? new Date(d.data) : null, editado: true } });
  await prisma.finRecebimentoLixeira.update({ where: { id: x.id }, data: { restauradoEm: new Date() } });
  return { ok: true, id: nova.id };
}
async function excluidasDoMes(competencia) {
  const ls = await prisma.finRecebimentoLixeira.findMany({ where: { competencia, restauradoEm: null }, select: { lancamentoId: true, chave: true } });
  return { lanc: new Set(ls.map((x) => x.lancamentoId).filter(Boolean)), chaves: new Set(ls.map((x) => x.chave)) };
}

// ---------------- v1717 — receita por CLIENTE (ranking da Gestão) ----------------
//   Antecipação: quem credita é o banco, mas a receita é dos clientes que tiveram os títulos antecipados. Cada crédito
//   abre nos títulos do contrato (valor do crédito rateado pelo valor de face: a soma não muda). A planilha de
//   recebimentos continua com o banco como pagador (contabilidade, v1213).
const SEM_CLIENTE = "ANTECIPAÇÃO · CLIENTE NÃO IDENTIFICADO";
// v1718 — regras do Igor (20/12/2026):
//   Azul Capital opera como banco: o que entra é empréstimo (DRE 1133000), o que sai é pagamento; o cliente paga a Meridian normalmente.
//   La Rossi: mesma classificação na base da DRE. Nenhuma das duas é receita de cliente → fora do ranking.
const FACTORING_EMPRESTIMO = [["AZUL", "CAPITAL"], ["LA ROSSI"]];
//   CREDX (FIDC): 100% dos títulos são do Mart Minas
const PAGADOR_DO_CLIENTE = [{ quem: [["CREDX"]], cliente: "MART MINAS DISTRIBUICAO LTDA" }];
// nome vindo do extrato: tira o resto do histórico ("ELET DISPON REMET.") e a pontuação das pontas
export const limparPagador = (s) => String(s || "").replace(/^.*\bREMET\b\.?\s*/i, "").replace(/^[\s\-\/.:·]+|[\s\-\/:·]+$/g, "").replace(/\s+/g, " ").trim();
const semNome = (s) => !String(s || "").trim() || /^(N[ÃA]O IDENTIFICADO|\?)$/i.test(String(s).trim());
export async function recebidosPorCliente(competencia) {
  const rec = await prisma.finRecebimento.findMany({ where: { competencia, bloco: { in: ["CREDITO", "BOLETO"] } },
    select: { nomePagador: true, cnpj: true, valor: true, titulo: true, obs: true, nf: true, data: true, lancamentoId: true } });
  let notas = null;
  const contratos = {};
  // títulos do contrato como estão hoje no contas a receber (cliente corrigido depois da importação vale)
  const titulosDe = async (ctr) => {
    if (!ctr || ctr.startsWith("(")) return [];
    if (!(ctr in contratos)) {
      const a = await prisma.finAntecipacao.findFirst({ where: { contrato: ctr }, select: { id: true, itens: true } });
      const ids = (Array.isArray(a?.itens) ? a.itens : []).map((i) => i.contaId).filter(Boolean);
      contratos[ctr] = a ? await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", OR: [{ antecipacaoId: a.id }, { id: { in: ids } }] },
        select: { titulo: true, numeroDoc: true, parceiro: true, documento: true, valor: true, valorBruto: true, vencimento: true } }) : [];
    }
    return contratos[ctr];
  };
  const clienteDe = async ({ numero, face, venc, nome, cnpj, ctr }) => {
    const nfT = (t) => chaveNf((String(t.numeroDoc || "").match(/^0*(\d{2,})/) || String(t.titulo || "").match(/\bNF\s*(\d{2,})/i) || [])[1]);
    const ts = (await titulosDe(ctr)).filter((t) => !semNome(t.parceiro));
    const mesmoValor = (t) => face != null && [t.valorBruto, t.valor].some((v) => v != null && Math.abs(cent(v) - cent(face)) <= 1);
    const mesmoVenc = (t) => !!venc && t.vencimento?.toISOString().slice(0, 10) === venc;
    const daNf = numero ? ts.filter((t) => nfT(t) === chaveNf(numero)) : [];
    const porValor = ts.filter((t) => mesmoValor(t) && mesmoVenc(t));
    const t = daNf.find(mesmoValor) || daNf[0] || (porValor.length && new Set(porValor.map((x) => x.parceiro)).size === 1 ? porValor[0] : null);
    if (t) return { cliente: t.parceiro, cnpj: t.documento || cnpj || null };
    if (!semNome(nome)) return { cliente: nome, cnpj: cnpj || null };
    if (numero) {
      notas = notas || await baseNfs();
      const n = notas.filter((x) => chaveNf(x.numero) === chaveNf(numero)).pop();
      if (n?.destNome) return { cliente: n.destNome, cnpj: n.destCnpj || null };
    }
    return { cliente: SEM_CLIENTE, cnpj: null };
  };
  // pagador sem CNPJ: usa o cadastro quando um único cliente começa com o mesmo nome (PEDIREITO → PEDIREITO LTDA)
  const semDoc = rec.some((l) => !l.cnpj);
  const clientes = semDoc ? await prisma.cliente.findMany({ select: { razaoSocial: true, nomeFantasia: true, cnpj: true } }) : [];
  const nzN = (s) => semAcento(s).replace(/[^A-Z0-9]+/g, " ").trim();
  const comum = (l) => {
    const nome = limparPagador(l.nomePagador) || l.nomePagador;
    if (l.cnpj || nzN(nome).length < 6) return { cliente: nome, cnpj: l.cnpj };
    const k = nzN(nome);
    const c = clientes.filter((x) => [x.razaoSocial, x.nomeFantasia].some((n) => nzN(n) === k || nzN(n).startsWith(`${k} `)));
    return c.length === 1 ? { cliente: c[0].razaoSocial || nome, cnpj: c[0].cnpj } : { cliente: nome, cnpj: null };
  };
  const out = [];
  for (const l of rec) {
    if (casa(l.nomePagador, FACTORING_EMPRESTIMO)) continue;   // v1718 — empréstimo, não receita
    const dono = PAGADOR_DO_CLIENTE.find((p) => casa(l.nomePagador, p.quem));
    if (dono) { out.push({ cliente: dono.cliente, cnpj: null, v: Number(l.valor) }); continue; }
    const v = Number(l.valor), o = String(l.obs || "");
    const banco = /BRADESCO/i.test(l.nomePagador || ""), ant = naturezaDe(l) === NAT_ANT;
    if (!banco && !ant) { out.push({ ...comum(l), v }); continue; }
    if (/^REF\. NF/.test(o)) {   // parcela já aberta: "REF. NF 123 (1/3) · CLIENTE · CNPJ · CONTRATO X · FACE R$ … · VENC. dd/mm/aaaa"
      const p = o.split(" · ").slice(1);
      const ic = p.findIndex((x) => /^CONTRATO /.test(x)), antes = ic < 0 ? p : p.slice(0, ic);
      const ehDoc = (x) => /^[\d.\/-]{11,18}$/.test(x);
      const face = (o.match(/FACE R\$ ([\d.]+(?:,\d{2})?)/) || [])[1], vc = o.match(/VENC\. (\d{2})\/(\d{2})\/(\d{4})/);
      out.push({ ...(await clienteDe({ numero: (o.match(/^REF\. NF\s+(\d+)/) || [])[1] || (/^\d+/.test(l.nf || "") ? l.nf : null), nome: antes.filter((x) => !ehDoc(x) && !/^(FACE|VENC\.|BANCO BRADESCO)/.test(x)).join(" · "),
        cnpj: antes.find(ehDoc) || null, ctr: ic < 0 ? null : p[ic].replace(/^CONTRATO /, "").trim(), face: face ? Number(face.replace(/\./g, "").replace(",", ".")) : null, venc: vc ? `${vc[3]}-${vc[2]}-${vc[1]}` : null })), v });
      continue;
    }
    const d = await parcelasDoDesconto({ lancamentoId: l.lancamentoId, data: l.data, valor: l.valor }).catch(() => null);
    if (d?.nfs?.length && d.face > 0) {
      for (const x of d.nfs) out.push({ ...(await clienteDe({ numero: x.numero, nome: x.destNome, cnpj: x.destCnpj, ctr: d.contrato, face: x.valorFace, venc: String(x.vencimento || "").slice(0, 10) || null })), v: x.valor });
      continue;
    }
    // sem contrato: antecipação de banco fica como não identificada; outro crédito (ou pagador que já é o cliente) segue com o nome da linha
    out.push(banco && ant ? { cliente: SEM_CLIENTE, cnpj: null, v } : { ...comum(l), v });
  }
  return out;
}
