// v127 — Retorno de cobrança CNAB 400 do Bradesco (.RET)
// 1) lerRetorno: texto → cabeçalho + registros
// 2) analisarRetornos: cada registro ganha a ação e a conta a receber casada (seu número = numeroDoc, ou nosso número)
// 3) aplicarRetornos: registra / baixa (LIQUIDADO ou DESCONTADO), lança a tarifa e anexa o .RET
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { dataUTC, mesDe, r2 } from "@/lib/finTitulos";

const sub = (l, a, b) => l.slice(a - 1, b);                       // posições do layout (1-based, inclusivas)
const num = (l, a, b) => r2(Number(sub(l, a, b).replace(/\D/g, "") || 0) / 100);
const data6 = (l, a, b) => {                                      // DDMMAA → AAAA-MM-DD
  const t = sub(l, a, b);
  if (!/^\d{6}$/.test(t) || t === "000000") return null;
  return `20${t.slice(4, 6)}-${t.slice(2, 4)}-${t.slice(0, 2)}`;
};
const dBR = (s) => (s ? s.split("-").reverse().join("/") : "");
export const hashTexto = (b64) => createHash("sha256").update(Buffer.from(String(b64 || ""), "base64")).digest("hex");

export const OCORRENCIAS = {
  "02": "ENTRADA CONFIRMADA", "03": "ENTRADA REJEITADA", "06": "LIQUIDAÇÃO NORMAL", "09": "BAIXADO AUTOMATICAMENTE VIA ARQUIVO",
  "10": "BAIXADO CONFORME INSTRUÇÕES DA AGÊNCIA", "11": "EM SER", "12": "ABATIMENTO CONCEDIDO", "13": "ABATIMENTO CANCELADO",
  "14": "VENCIMENTO ALTERADO", "15": "LIQUIDAÇÃO EM CARTÓRIO", "16": "PAGO EM CHEQUE VINCULADO", "17": "LIQUIDAÇÃO APÓS BAIXA",
  "18": "ACERTO DE DEPOSITÁRIA", "19": "INSTRUÇÃO DE PROTESTO CONFIRMADA", "20": "SUSTAÇÃO DE PROTESTO", "22": "PAGAMENTO CANCELADO",
  "23": "ENTRADA EM CARTÓRIO", "24": "ENTRADA REJEITADA (CEP)", "27": "BAIXA REJEITADA", "28": "DÉBITO DE TARIFAS/CUSTAS",
  "30": "ALTERAÇÃO REJEITADA", "32": "INSTRUÇÃO REJEITADA", "33": "ALTERAÇÃO DE DADOS CONFIRMADA", "40": "ESTORNO DE PAGAMENTO",
};
const LIQ = ["06", "15", "16", "17"];

// ---------------- 1) ler ----------------
export function lerRetorno(nome, b64) {
  const txt = Buffer.from(String(b64 || ""), "base64").toString("latin1");
  const L = txt.split(/\r?\n/).map((l) => l.replace(/\r$/, "")).filter((l) => l.trim());
  const h = L.find((l) => l[0] === "0");
  if (!h || !/RETORNO/.test(sub(h, 3, 9)) || sub(h, 77, 79) !== "237") throw new Error(`${nome}: não é um retorno CNAB 400 do Bradesco.`);
  const cab = {
    arquivo: nome, banco: "237", empresa: sub(h, 47, 76).trim(), dataArquivo: data6(h, 95, 100),
    sequencia: String(Number(sub(h, 109, 113).replace(/\D/g, "") || 0)) || null, dataCredito: data6(h, 380, 385),
  };
  const registros = L.filter((l) => l[0] === "1").map((l) => {
    const motivos = (sub(l, 319, 328).match(/.{2}/g) || []).filter((m) => /^\d\d$/.test(m) && m !== "00");
    return {
      seq: sub(l, 395, 400).trim(),
      ocorrencia: sub(l, 109, 110),
      dataOcorrencia: data6(l, 111, 116),
      numeroDoc: sub(l, 117, 126).trim(),
      controle: sub(l, 38, 62).trim(),
      nosso: sub(l, 71, 82).trim(),
      carteira: sub(l, 108, 108),
      vencimento: data6(l, 147, 152),
      valor: num(l, 153, 165),
      tarifa: num(l, 176, 188),
      outrasDespesas: num(l, 189, 201),
      abatimento: num(l, 228, 240),
      desconto: num(l, 241, 253),
      valorPago: num(l, 254, 266),
      juros: num(l, 267, 279),
      dataCredito: data6(l, 296, 301),
      motivos,
    };
  });
  const tarifa = r2(registros.reduce((s, x) => s + x.tarifa + x.outrasDespesas, 0));
  return { ...cab, registros, tarifa };
}

// ---------------- 2) analisar ----------------
const normDoc = (s) => String(s || "").toUpperCase().replace(/\s+/g, "");
const normNosso = (s) => String(s || "").replace(/\D/g, "").replace(/^0+/, "");
// v207 — nosso número do Bradesco = 11 dígitos + DV (0–9 ou "P"): compara só os 11 dígitos, sem o DV
// (antes o "P" sumia e "15471P" virava "15471", casando por engano com outro título)
export function baseNosso(s) {
  const t = String(s || "").toUpperCase().replace(/[^0-9P]/g, "");
  const b = t.length >= 12 ? t.slice(0, 11) : /P$/.test(t) ? t.slice(0, -1) : t;
  return b.replace(/\D/g, "").replace(/^0+/, "");
}
// "1990-1/1", "1788-1/1-P" → { nf: "1990", parc: 1, total: 1 }
export function nfDoSeuNumero(s) {
  const m = String(s || "").trim().match(/^0*(\d+)\s*-\s*(\d+)\s*\/\s*(\d+)/);
  return m ? { nf: m[1], parc: Number(m[2]), total: Number(m[3]) } : null;
}
// nº da NF e parcela de uma conta a receber: título "NF 1990", "NF 1990 (1/2)", "NF 1793-2/2"; documento "NF-e 1990 · PARC 2", "1990-1/1"
export function nfDaConta(t) {
  const txt = `${t.titulo || ""} | ${t.numeroDoc || ""}`.toUpperCase();
  const m = txt.match(/\bNF(?:S?-?E)?\s*0*(\d+)/) || String(t.numeroDoc || "").match(/^0*(\d+)\s*-\s*\d+\s*\//);
  if (!m) {
    // v1222 — conta ligada à NF pela chave (ex.: conta do pedido ligada na importação da NF): "NFE|<chave 44>|parcela"
    const k = String(t.chaveImport || "").match(/^NFE\|(\d{44})\|(\d+)/);
    if (k) return { nf: String(Number(k[1].slice(25, 34))), parc: Number(k[2]) || null, total: null };
    return null;
  }
  const p = txt.match(/\((\d+)\s*\/\s*(\d+)\)/) || txt.match(/\d\s*-\s*(\d+)\s*\/\s*(\d+)/) || txt.match(/PARC\.?\s*(\d+)(?:\s*\/\s*(\d+))?/);
  return { nf: m[1], parc: p ? Number(p[1]) : null, total: p && p[2] ? Number(p[2]) : null };
}
const valorPerto = (a, b) => Math.abs(Number(a) - Number(b)) <= Math.max(1, Number(b) * 0.02);
const nossoObs = (o) => (String(o || "").match(/NOSSO N[ºO°.]*\s*:?\s*([\d.\-\/ ]{4,})/i) || [])[1] || null;

// motivos das ocorrências (manual do arquivo-retorno CNAB 400 do Bradesco, posições 319–328)
const MOTIVOS_BAIXA = {   // ocorrências 09 e 10
  "00": "ocorrência aceita", "10": "baixa comandada pelo cliente (beneficiário)", "14": "título protestado", "15": "título excluído",
  "16": "título baixado pelo banco por decurso de prazo", "17": "título baixado e transferido de carteira", "20": "título baixado e transferido para desconto",
};
const MOTIVOS_LIQ = { "00": "crédito disponível", "15": "crédito indisponível", "18": "pagamento parcial", "42": "rateio não efetuado" };
const MOTIVOS_REJEICAO = {   // ocorrências 03, 24, 27, 30, 32 — entrada / instrução rejeitada
  "02": "código do registro detalhe inválido", "03": "código da ocorrência inválida", "04": "código de ocorrência não permitida para a carteira",
  "05": "código de ocorrência não numérico", "07": "agência/conta/dígito inválido", "08": "nosso número inválido", "09": "nosso número duplicado",
  "10": "carteira inválida", "13": "identificação da emissão do boleto inválida", "16": "data de vencimento inválida", "18": "vencimento fora do prazo de operação",
  "20": "valor do título inválido", "21": "espécie do título inválida", "22": "espécie não permitida para a carteira", "24": "data de emissão inválida",
  "28": "código do desconto inválido", "38": "prazo para protesto inválido", "44": "agência beneficiário não prevista", "45": "nome do pagador não informado",
  "46": "tipo/número de inscrição do pagador inválidos", "47": "endereço do pagador não informado", "48": "CEP inválido", "50": "CEP irregular — banco correspondente",
  "63": "entrada para título já cadastrado", "65": "limite excedido", "66": "número autorização inexistente", "68": "débito não agendado — erro nos dados da remessa",
  "69": "débito não agendado — pagador não consta do cadastro de autorizante", "70": "débito não agendado — beneficiário não autorizado pelo pagador",
  "71": "débito não agendado — beneficiário não participa do débito automático", "74": "débito não agendado — conforme seu pedido, título não registrado",
};
// v1640 — motivos das rejeições de baixa (27), alteração de dados (30) e instrução (32), pelo manual CNAB 400 do Bradesco
const M60 = "título não cadastrado na carteira de cobrança do banco — em geral porque foi antecipado (transferido para desconto)";
const MOTIVOS_27 = { "04": "código de ocorrência não permitido para a carteira", "07": "agência/conta/dígito inválidos", "08": "nosso número inválido", "10": "carteira inválida",
  "15": "carteira, agência, conta ou nosso número inválidos", "40": "título com ordem de protesto emitida", "42": "código de baixa/devolução inválido", "60": M60,
  "77": "transferência para desconto não permitida para a carteira", "85": "título com pagamento vinculado" };
const MOTIVOS_30 = { "01": "código do banco inválido", "04": "código de ocorrência não permitido para a carteira", "05": "código da ocorrência não numérico", "08": "nosso número inválido",
  "15": "característica da cobrança incompatível", "16": "data de vencimento inválida", "17": "vencimento anterior à data de emissão", "18": "vencimento fora do prazo de operação",
  "24": "data de emissão inválida", "26": "código de juros de mora inválido", "27": "valor ou taxa de juros de mora inválido", "28": "código de desconto inválido",
  "29": "valor do desconto igual ou maior que o do título", "30": "desconto a conceder não confere", "31": "já existe concessão de desconto", "32": "valor do IOF inválido",
  "33": "valor do abatimento inválido", "34": "abatimento igual ou maior que o valor do título", "38": "prazo para protesto inválido", "39": "protesto não permitido para o título",
  "40": "título com ordem de protesto emitida", "42": "código de baixa/devolução inválido", "46": "tipo/número de inscrição do pagador inválido", "48": "CEP inválido",
  "53": "tipo/número de inscrição do sacador/avalista inválido", "54": "sacador/avalista não informado", "57": "código da multa inválido", "58": "data da multa inválida",
  "60": M60, "79": "data de juros de mora inválida", "80": "data do desconto inválida", "85": "título com pagamento vinculado",
  "88": "e-mail do pagador não lido em 5 dias", "91": "e-mail do pagador não recebido" };
const MOTIVOS_32 = { "01": "código do banco inválido", "02": "código do registro detalhe inválido", "04": "código de ocorrência não permitido para a carteira",
  "05": "código de ocorrência não numérico", "07": "agência/conta/dígito inválidos", "08": "nosso número inválido", "10": "carteira inválida",
  "15": "características da cobrança incompatíveis", "16": "data de vencimento inválida", "17": "vencimento anterior à data de emissão", "18": "vencimento fora do prazo de operação",
  "20": "valor do título inválido", "21": "espécie do título inválida", "22": "espécie não permitida para a carteira", "24": "data de emissão inválida",
  "28": "código de desconto inválido", "29": "valor do desconto igual ou maior que o do título", "30": "desconto a conceder não confere", "31": "já existe desconto anterior",
  "33": "valor do abatimento inválido", "34": "abatimento igual ou maior que o valor do título", "36": "já existe abatimento anterior", "38": "prazo para protesto inválido",
  "39": "protesto não permitido para o título", "40": "título com ordem de protesto emitida", "41": "pedido de cancelamento/sustação para título sem instrução de protesto",
  "42": "código de baixa/devolução inválido", "45": "nome do pagador não informado", "46": "tipo/número de inscrição do pagador inválido", "47": "endereço do pagador não informado",
  "48": "CEP inválido", "50": "CEP de banco correspondente", "53": "tipo de inscrição do sacador/avalista inválido", "60": M60, "85": "título com pagamento vinculado",
  "86": "seu número inválido", "94": "título penhorado — instrução não liberada pela agência" };
function textoMotivos(r) {
  const tabela = ["09", "10"].includes(r.ocorrencia) ? MOTIVOS_BAIXA : LIQ.includes(r.ocorrencia) ? MOTIVOS_LIQ
    : r.ocorrencia === "27" ? MOTIVOS_27 : r.ocorrencia === "30" ? MOTIVOS_30 : r.ocorrencia === "32" ? MOTIVOS_32 : { ...MOTIVOS_32, ...MOTIVOS_REJEICAO };
  return r.motivos.map((m) => `motivo ${m}: ${tabela[m] || "código não descrito no manual do Bradesco"}`).join("; ");
}
// v1640 — o que NÃO aconteceu (ou o que o banco fez), em vez de "a conta não foi baixada" para tudo
const dBRc = (s) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
const brlR = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
export function efeitoInstrucao(tipo, dados = {}, rejeita) {
  if (!rejeita) return null;
  return {
    VENCIMENTO: `O vencimento NÃO foi alterado no banco${dados.de ? ` (continua ${dBRc(dados.de)}; o ERP volta a conta para essa data)` : ""}.`,
    VALOR: `O valor NÃO foi alterado no banco${dados.de != null ? ` (continua ${brlR(dados.de)}; o ERP volta a conta para esse valor)` : ""}.`,
    ABATIMENTO: `O abatimento${dados.abatimento ? ` de ${brlR(dados.abatimento)}` : ""} NÃO foi concedido no banco (o ERP volta o valor da conta).`,
    CANC_ABATIMENTO: "O abatimento NÃO foi cancelado no banco (o ERP volta o valor da conta).",
    BAIXA: "O boleto NÃO foi baixado no banco: continua registrado e pode ser pago.",
    PROTESTO: "O título NÃO foi enviado a protesto.",
    SUSTAR: "O protesto NÃO foi sustado.",
    REGISTRO: "O boleto NÃO foi registrado no banco.",
  }[tipo] || "A instrução NÃO foi cumprida pelo banco.";
}
function efeitoOcorrencia(r) {
  const v = r.vencimento ? dBRc(r.vencimento) : "";
  return {
    "03": "O boleto NÃO foi registrado no banco.", "24": "O boleto NÃO foi registrado no banco (CEP).", "27": "O boleto NÃO foi baixado no banco.",
    "30": "A alteração de dados NÃO foi feita no banco.", "32": "A instrução enviada NÃO foi cumprida pelo banco.",
    "33": "O banco confirmou a alteração de dados do boleto; não houve pagamento.", "14": `O banco confirmou o vencimento${v ? ` ${v}` : ""}; não houve pagamento.`,
    "12": "O banco confirmou o abatimento; não houve pagamento.", "13": "O banco cancelou o abatimento; não houve pagamento.",
    "09": "O boleto foi baixado no banco sem pagamento: a conta continua em aberto no ERP.", "10": "O boleto foi baixado pela agência sem pagamento: a conta continua em aberto no ERP.",
    "19": "O banco confirmou a instrução de protesto.", "20": "O banco confirmou a sustação do protesto.", "23": "O título entrou em cartório.",
    "22": "O banco cancelou o pagamento: a conta continua em aberto.", "40": "O banco estornou o pagamento: confira se a conta deve voltar a ficar em aberto.",
  }[r.ocorrencia] || "Não houve pagamento: a conta não foi baixada.";
}

// SÓ pagamento baixa a conta (06, 15, 16, 17). Entrada confirmada registra; tarifa vira conta a pagar.
// Toda outra ocorrência (baixa pelo banco ou pelo beneficiário, transferência para desconto, protesto, rejeição,
// pagamento cancelado, estorno…) NÃO baixa: vira CRÍTICA na conta, para conferir.
function acaoDe(r) {
  if (r.ocorrencia === "02") return { acao: "REGISTRAR" };
  // v538 — baixa com motivo 20 = título transferido para desconto: foi ANTECIPADO no banco (vira descontado/antecipado)
  if (["09", "10"].includes(r.ocorrencia) && r.motivos.includes("20")) return { acao: "DESCONTAR", aviso: "Título baixado e transferido para desconto: antecipado no Bradesco." };
  if (LIQ.includes(r.ocorrencia)) return { acao: "LIQUIDAR" };
  if (r.ocorrencia === "28") return { acao: "TARIFA" };
  const nome = OCORRENCIAS[r.ocorrencia] || `OCORRÊNCIA ${r.ocorrencia}`;
  const mot = textoMotivos(r);
  return { acao: "CRITICA", aviso: `${nome} (ocorrência ${r.ocorrencia})${mot ? ` — ${mot}` : ""}. ${efeitoOcorrencia(r)} Confira.` };
}

// v231 — casador de contas a receber (usado pelo retorno e pela remessa): seu número → NF + parcela → nosso número
// cancelados (v1810): inclui a conta cancelada com instrução esperando o banco, para o retorno confirmar a baixa do boleto
export async function montarCasador({ cancelados = false } = {}) {
  const esperando = cancelados ? [...new Set((await prisma.boletoInstrucao.findMany({ where: { status: "ENVIADA" }, select: { tituloId: true } })).map((i) => i.tituloId))] : [];
  const tits = await prisma.finTitulo.findMany({
    where: { tipo: "RECEBER", OR: [{ status: { not: "CANCELADO" } }, { id: { in: esperando } }] },
    select: { id: true, titulo: true, parceiro: true, valor: true, vencimento: true, status: true, numeroDoc: true, nossoNumero: true, chaveImport: true, observacao: true, cobranca: true, antecipadoForma: true, liquidadoEm: true, remessa: true, registradoEm: true, recompraId: true, antecipacaoId: true },
  });
  // v1134 — recompras em aberto dos antecipados (o retorno com o pagamento do cliente exclui a recompra)
  const recAbertas = new Set((await prisma.finTitulo.findMany({ where: { id: { in: tits.map((t) => t.recompraId).filter(Boolean) }, status: "ABERTO" }, select: { id: true } })).map((c) => c.id));
  for (const t of tits) t.recompraAberta = !!t.recompraId && recAbertas.has(t.recompraId);
  // v1225 — conta LIGADA a uma NF de saída na importação do movimento fiscal (conta já existia — ex.: do pedido — e o título não tem o nº da NF)
  const ligNf = new Map();
  for (const n of await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA" }, select: { numero: true, parcelas: true } }).catch(() => [])) {
    const ps = Array.isArray(n.parcelas) ? n.parcelas : [];
    ps.forEach((p, i) => { if (p?.tituloId) ligNf.set(Number(p.tituloId), { nf: String(n.numero).replace(/^0+/, ""), parc: Number(p.parcela) || i + 1, total: ps.length }); });
  }
  const porDoc = new Map(), porNosso = new Map(), porNf = new Map();
  const add = (m, k, t) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(t); };
  for (const t of tits) {
    add(porDoc, normDoc(t.numeroDoc), t);
    add(porNosso, baseNosso(t.nossoNumero || nossoObs(t.observacao)), t);
    const nf = nfDaConta(t) || ligNf.get(t.id); if (nf) add(porNf, nf.nf, { t, ...nf });
  }
  const ordem = (t) => (t.status === "ABERTO" ? 0 : t.status === "CANCELADO" ? 2 : 1);
  const prefere = (l) => (l || []).slice().sort((a, b) => ordem(a) - ordem(b))[0] || null;
  return function casar(r) {
    const porN = prefere(porDoc.get(normDoc(r.numeroDoc))) || prefere(porDoc.get(normDoc(r.controle)));
    if (porN) return { t: porN, por: "NUMERO" };
    // v1594 — seu número só com o nº da NF (ex.: "2066", boleto emitido por fora do ERP): casa pela NF + valor
    const nua = !nfDoSeuNumero(r.numeroDoc) && /^0*\d{3,7}$/.test(String(r.numeroDoc || "").trim()) ? { nf: String(r.numeroDoc).trim().replace(/^0+/, ""), parc: null, total: 1, nua: true } : null;
    const sn = nfDoSeuNumero(r.numeroDoc) || nua;
    if (sn) {
      let c = (porNf.get(sn.nf) || []).filter((x) => x.t.status !== "CANCELADO");
      const comParc = c.filter((x) => x.parc === sn.parc);
      if (comParc.length) c = comParc;
      else if (sn.total > 1) c = c.filter((x) => x.parc == null && valorPerto(x.t.valor, r.valor));
      else c = c.filter((x) => x.parc == null || x.parc === 1);
      if (c.length > 1 || sn.nua) c = c.filter((x) => valorPerto(x.t.valor, r.valor));
      const t = prefere(c.map((x) => x.t));
      if (t) return { t, por: "NF" };
    }
    const bn = baseNosso(r.nosso);
    const t = bn ? prefere(porNosso.get(bn)) : null;
    if (t) {
      const nfC = nfDaConta(t);
      const numOk = !sn || !nfC || nfC.nf === sn.nf;
      if (numOk && valorPerto(t.valor, r.valor)) return { t, por: "NOSSO" };
      return { t: null, recusado: `Nosso número igual ao de "${t.titulo}" (${Number(t.valor).toFixed(2).replace(".", ",")}), mas o nº do título ou o valor não batem — não casei.` };
    }
    return { t: null };
  };
}

// NFs de saída sem conta a receber (Movimento fiscal só registrado, ou XML enviado na contabilidade)
export async function nfsDeSaida() {
  const [fiscais, saidas] = await Promise.all([
    prisma.fiscalNota.findMany({ where: { tipo: "SAIDA" }, select: { numero: true, parceiro: true, documento: true, emissao: true, valor: true, acao: true, empresa: true } }).catch(() => []),
    prisma.finNfSaida.findMany({ select: { numero: true, destNome: true, destCnpj: true, emissao: true, valor: true } }).catch(() => []),
  ]);
  const nfInfo = new Map();
  for (const n of saidas) nfInfo.set(String(n.numero).replace(/^0+/, ""), { numero: String(n.numero).replace(/^0+/, ""), parceiro: n.destNome, documento: String(n.destCnpj || "").replace(/\D/g, "") || null, emissao: n.emissao?.toISOString().slice(0, 10), valor: Number(n.valor), fonte: "NF DE SAÍDA (CONTABILIDADE)" });
  for (const n of fiscais) nfInfo.set(String(n.numero).replace(/^0+/, ""), { numero: String(n.numero).replace(/^0+/, ""), parceiro: n.parceiro, documento: n.documento, emissao: n.emissao?.toISOString().slice(0, 10), valor: Number(n.valor), empresa: n.empresa, fonte: n.acao === "REGISTRADA" ? "MOVIMENTO FISCAL (SÓ REGISTRO, SEM CONTA)" : "MOVIMENTO FISCAL" });
  return nfInfo;
}

export async function analisarRetornos(arquivos) {
  const lidos = arquivos.map((a) => ({ ...lerRetorno(a.nome, a.conteudo), hash: hashTexto(a.conteudo) }));
  const ja = await prisma.finRetorno.findMany({ where: { hash: { in: lidos.map((x) => x.hash) } }, select: { hash: true, createdAt: true } });
  const jaPor = Object.fromEntries(ja.map((x) => [x.hash, x.createdAt]));
  const casar = await montarCasador({ cancelados: true });
  const nfInfo = await nfsDeSaida();
  // v1196 — instruções enviadas pelo ERP (vencimento, baixa, abatimento…): o retorno confirma ou rejeita
  const { TIPOS, REJEICAO } = await import("@/lib/boletos");
  const env = await prisma.boletoInstrucao.findMany({ where: { status: "ENVIADA" }, orderBy: { id: "asc" } }).catch(() => []);
  const envPor = {}; for (const i of env) (envPor[i.tituloId] ||= []).push(i);
  const instrDe = (t, oc) => { const l = t ? envPor[t.id] || [] : []; if (!l.length) return null; if (REJEICAO.includes(oc)) return { id: l[0].id, tipo: l[0].tipo, nome: TIPOS[l[0].tipo]?.nome, rejeita: true, dados: l[0].dados || {} };
    const i = l.find((x) => TIPOS[x.tipo]?.confirma.includes(oc)); return i ? { id: i.id, tipo: i.tipo, nome: TIPOS[i.tipo]?.nome, rejeita: false } : null; };
  const out = lidos.map((f) => ({
    arquivo: f.arquivo, sequencia: f.sequencia, dataArquivo: f.dataArquivo, empresa: f.empresa, tarifa: f.tarifa, hash: f.hash,
    jaProcessado: jaPor[f.hash] || null,
    itens: f.registros.map((r) => {
      let { acao, aviso } = acaoDe(r);
      const cs = casar(r);
      let t = cs.t;
      const instrucao = instrDe(t, r.ocorrencia);
      if (t?.status === "CANCELADO" && !instrucao) {   // v1810 — conta excluída: só a resposta à instrução interessa; pagamento vira alerta
        cs.recusado = `"${t.titulo}" (${t.parceiro}) foi excluída no ERP${acao === "LIQUIDAR" ? ", mas o cliente PAGOU este boleto: reative a conta na Lixeira e aplique o retorno de novo" : ""}.`; t = null;
      }
      if (instrucao && acao === "CRITICA") { acao = "INSTRUCAO"; const mot = textoMotivos(r);
        aviso = instrucao.rejeita ? `Banco REJEITOU "${instrucao.nome}" — ${OCORRENCIAS[r.ocorrencia] || `ocorrência ${r.ocorrencia}`} (ocorrência ${r.ocorrencia})${mot ? ` — ${mot}` : ""}. ${efeitoInstrucao(instrucao.tipo, instrucao.dados, true)} Confira no banco.` : `Confirma a instrução enviada: ${instrucao.nome}.`; }
      let criar = null;
      let situacao = "OK", msg = aviso || null;
      if (["REGISTRAR", "LIQUIDAR", "CRITICA", "DESCONTAR"].includes(acao)) {
        if (!t) {
          situacao = "SEM_CONTA"; msg = cs.recusado || "Nenhuma conta a receber com esse nº de título / nosso número.";
          // v207 — a NF existe no sistema mas não virou conta a receber: oferece criar a conta com os dados do boleto
          const sn = nfDoSeuNumero(r.numeroDoc), nf = sn && nfInfo.get(sn.nf);
          if (nf && acao !== "CRITICA") {
            situacao = "CRIAR";
            criar = { nf: nf.numero, parceiro: nf.parceiro, documento: nf.documento, emissao: nf.emissao, valorNf: nf.valor, empresa: nf.empresa || "MERIDIAN", parc: sn.parc, total: sn.total, fonte: nf.fonte };
            msg = `NF ${nf.numero} está no sistema (${nf.fonte}) mas sem conta a receber — criar a conta ${sn.parc}/${sn.total} com os dados do boleto.`;
          }
        }
        else if (acao === "LIQUIDAR" && t.status === "PAGO" && (t.antecipadoForma || t.cobranca === "DESCONTADO") && !t.liquidadoEm) { msg = `Título antecipado: o cliente pagou o banco — confirma a liquidação da antecipação.${t.recompraAberta ? " A recompra em aberto será EXCLUÍDA (o cliente pagou atrasado)." : ""}`; }
        else if (acao === "LIQUIDAR" && t.status === "PAGO" && (t.antecipadoForma || t.cobranca === "DESCONTADO") && t.recompraAberta) { msg = "Título antecipado já liquidado no sistema — o retorno confirma o pagamento: a recompra em aberto será EXCLUÍDA (o cliente pagou atrasado)."; }
        else if (acao === "LIQUIDAR" && t.status !== "ABERTO") { situacao = "JA_BAIXADA"; msg = "Conta já baixada — nada a fazer."; }
        else if (acao === "DESCONTAR" && (t.antecipadoForma || t.cobranca === "DESCONTADO")) { situacao = "JA_BAIXADA"; msg = "Título já está como antecipado — nada a fazer."; }
        else if (acao === "DESCONTAR" && t.status !== "ABERTO") { situacao = "JA_BAIXADA"; msg = `Transferido para desconto, mas a conta já está ${t.status === "PAGO" ? "recebida" : t.status.toLowerCase()} — confira.`; }
        else if (acao === "CRITICA" && !["ABERTO", "EXECUCAO"].includes(t.status)) { situacao = "JA_BAIXADA"; msg = `${aviso} (conta já ${t.status === "PAGO" ? "recebida" : t.status.toLowerCase()} no sistema — sem crítica)`; }
        else if (acao === "REGISTRAR" && t.registradoEm) { situacao = "JA_REGISTRADA"; }   // v231: falta o nº/data do retorno → registra
      }
      return {
        k: `${f.arquivo}#${r.seq}`, arquivo: f.arquivo, ...r, acao, nomeOcorrencia: OCORRENCIAS[r.ocorrencia] || `OCORRÊNCIA ${r.ocorrencia}`,
        situacao, aviso: msg, instrucao,
        alvo: t ? { id: t.id, titulo: t.titulo, parceiro: t.parceiro, valor: Number(t.valor), vencimento: t.vencimento.toISOString().slice(0, 10), status: t.status } : null,
        criar,
        aplicar: (!!t && situacao === "OK" && ["REGISTRAR", "LIQUIDAR", "CRITICA", "DESCONTAR"].includes(acao)) || situacao === "CRIAR" || (!!t && acao === "INSTRUCAO") || (!!t && acao === "REGISTRAR" && !!instrucao),
      };
    }),
  }));
  return { arquivos: out };
}

// ---------------- 3) aplicar ----------------
async function anexar(tituloId, f, hash, quem) {
  if (!f?.conteudo) return;
  const ja = await prisma.finTituloAnexo.findFirst({ where: { tituloId, hash }, select: { id: true } });
  if (ja) return;
  await prisma.finTituloAnexo.create({ data: { tituloId, nome: f.nome, mime: "text/plain", tamanho: Math.floor(f.conteudo.length * 3 / 4), conteudo: f.conteudo, hash, criadoPorNome: quem || null } });
}

// itens: os registros marcados para aplicar (com alvo.id); arquivos: [{ nome, conteudo }]
export async function aplicarRetornos(itens, arquivos, { quem } = {}) {
  const r = { registradas: 0, liquidadas: 0, descontadas: 0, valorLiquidado: 0, valorDescontado: 0, tarifas: 0, valorTarifas: 0, linhas: [], erros: [] };
  const lidos = [];
  for (const a of arquivos || []) {
    try { lidos.push({ ...lerRetorno(a.nome, a.conteudo), hash: hashTexto(a.conteudo), a }); }
    catch (e) { r.erros.push(e.message); }
  }
  const porNome = Object.fromEntries(lidos.map((f) => [f.arquivo, f]));
  const usados = new Set();
  for (const it of itens || []) {
    const f = porNome[it.arquivo];
    try {
      if (!f) continue;
      const reg = f.registros.find((x) => x.seq === it.seq);
      if (!reg) throw new Error("registro não encontrado no arquivo");
      let id = Number(it.alvo?.id);
      // v207 — NF sem conta a receber: cria a conta com os dados do boleto (valor e vencimento) e segue o retorno nela
      if (!id && it.criar?.nf) {
        const cr = await criarContaDaNf(it.criar, reg, `RETORNO ${f.sequencia || f.arquivo}`, quem, f.dataArquivo);
        id = cr.id;
        if (cr.criada) { r.criadas = (r.criadas || 0) + 1; r.linhas.push(`${cr.titulo}: conta a receber criada (${it.criar.parceiro})`); }
      }
      if (!id) continue;
      const { acao } = acaoDe(reg);
      const t = await prisma.finTitulo.findUnique({ where: { id } });
      if (!t || t.tipo !== "RECEBER" || (t.status === "CANCELADO" && !it.instrucao?.id)) throw new Error("conta não encontrada");
      // v1196 — instrução do ERP confirmada/rejeitada pelo banco
      if (it.instrucao?.id) {
        const { aplicarInstrucaoRetorno } = await import("@/lib/boletos");
        const ins = await prisma.boletoInstrucao.findUnique({ where: { id: Number(it.instrucao.id) } });
        if (ins && ins.status === "ENVIADA") {
          const txt = `Retorno ${f.sequencia || f.arquivo}: ${OCORRENCIAS[reg.ocorrencia] || reg.ocorrencia}${reg.motivos.length ? ` — ${textoMotivos(reg)}` : ""}`;
          const volta = await aplicarInstrucaoRetorno(ins, !!it.instrucao.rejeita, txt);
          r.instrucoes = (r.instrucoes || 0) + 1;
          r.linhas.push(`${t.titulo}: ${it.instrucao.nome} ${it.instrucao.rejeita ? `REJEITADA pelo banco${volta ? ` · ${volta}` : ""}` : "confirmada"}`);
        }
        if (acao !== "REGISTRAR") continue;
      }
      const nosso = t.nossoNumero || reg.nosso || null;
      if (acao === "REGISTRAR") {
        // v231 — título registrado: guarda o nº do retorno e a data da confirmação
        if (!t.registradoEm) {
          await prisma.finTitulo.update({ where: { id }, data: { cobranca: t.cobranca || "REGISTRADO", nossoNumero: nosso, formaPagamento: t.formaPagamento || "BOLETO",
            registradoRetorno: f.sequencia || f.arquivo, registradoEm: dataUTC(reg.dataOcorrencia || f.dataArquivo), atualizadoPorNome: quem || null } });
          r.registradas++;
        }
        continue;
      }
      if (acao === "CRITICA") {
        if (!["ABERTO", "EXECUCAO"].includes(t.status)) continue;
        const dtc = reg.dataOcorrencia ? dBR(reg.dataOcorrencia) : dBR(f.dataArquivo);
        const txt = `Retorno ${f.sequencia || f.arquivo} (${dtc}): ${acaoDe(reg).aviso}`.slice(0, 500);
        await prisma.finTitulo.update({ where: { id }, data: { critica: txt, nossoNumero: nosso, atualizadoPorNome: quem || null,
          observacao: [t.observacao, `RETORNO ${f.sequencia || f.arquivo}: ${OCORRENCIAS[reg.ocorrencia] || reg.ocorrencia}${reg.motivos.length ? ` (MOTIVO ${reg.motivos.join(",")})` : ""}`].filter(Boolean).join(" · ").slice(0, 1000) } });
        await anexar(id, f.a, f.hash, quem);
        r.criticas = (r.criticas || 0) + 1;
        r.linhas.push(`${t.titulo}: crítica registrada (não baixada)`);
        continue;
      }
      if (acao === "DESCONTAR") {   // v538 — antecipado no banco pelo retorno
        if (usados.has(id)) continue;
        const ok = await descontarPeloRetorno(t, { data: reg.dataOcorrencia || f.dataArquivo, valor: reg.valor, nosso, retorno: f.sequencia || f.arquivo, quem });
        usados.add(id);
        await anexar(id, f.a, f.hash, quem);
        if (ok) { r.descontadas++; r.valorDescontado = r2(r.valorDescontado + Number(t.valor)); r.linhas.push(`${t.titulo}: antecipada (transferida para desconto) em ${dBR(reg.dataOcorrencia || f.dataArquivo)}`); }
        if (!t.antecipacaoId) (r._semContrato ||= []).push({ id, titulo: t.titulo, parceiro: t.parceiro, valor: Number(t.valor), data: reg.dataOcorrencia || f.dataArquivo });   // v1685
        continue;
      }
      if (acao !== "LIQUIDAR") continue;
      if (usados.has(id)) continue;
      // v1134 — o retorno (e só ele) confirma que o cliente pagou: a recompra criada e ainda em aberto é excluída (pagou atrasado)
      const excluirRecompra = async () => {
        if (!t.recompraId) return null;
        const c = await prisma.finTitulo.findUnique({ where: { id: t.recompraId } });
        if (!c || c.status !== "ABERTO") return null;
        const { excluirTitulo } = await import("@/lib/finLote");
        await excluirTitulo(c, quem || "RETORNO");
        await prisma.finTitulo.update({ where: { id: t.id }, data: { recompraId: null,
          critica: String(t.critica || "").split(" · ").filter((x) => !/recompra|T[íi]tulos Vencidos/i.test(x)).join(" · ") || null,
          observacao: [(await prisma.finTitulo.findUnique({ where: { id: t.id }, select: { observacao: true } }))?.observacao, `RECOMPRA #${c.id} EXCLUÍDA: O RETORNO ${f.sequencia || f.arquivo} INFORMOU O PAGAMENTO DO CLIENTE (PAGOU ATRASADO)`].filter(Boolean).join(" · ").slice(0, 1000) } });
        r.recomprasExcluidas = (r.recomprasExcluidas || 0) + 1;
        r.linhas.push(`${t.titulo}: recompra #${c.id} (${Number(c.valor).toFixed(2).replace(".", ",")}) excluída — o cliente pagou atrasado`);
        return c.id;
      };
      if (t.status === "PAGO" && (t.antecipadoForma || t.cobranca === "DESCONTADO") && t.liquidadoEm && t.liquidacao === "CLIENTE") {
        if (await excluirRecompra()) { usados.add(id); await anexar(id, f.a, f.hash, quem); continue; }
      }
      // v186 — título antecipado: o pagamento do cliente confirma a antecipação (liquidado), sem mexer no recebimento
      if (t.status === "PAGO" && (t.antecipadoForma || t.cobranca === "DESCONTADO") && !t.liquidadoEm) {
        const dl = reg.dataOcorrencia || reg.dataCredito;
        if (!dl) throw new Error("registro sem data");
        await prisma.finTitulo.update({ where: { id }, data: { liquidadoEm: dataUTC(dl), liquidacao: "CLIENTE", liquidadoPorNome: quem || "RETORNO", antecipadoForma: t.antecipadoForma || "BRADESCO",
          observacao: [t.observacao, `CLIENTE PAGOU O TÍTULO ANTECIPADO (RETORNO ${f.sequencia || f.arquivo}, ${dBR(dl)})`].filter(Boolean).join(" · ").slice(0, 1000), atualizadoPorNome: quem || null } });
        usados.add(id);
        await anexar(id, f.a, f.hash, quem);
        r.antecipadasLiquidadas = (r.antecipadasLiquidadas || 0) + 1;
        if (!t.antecipacaoId) (r._semContrato ||= []).push({ id, titulo: t.titulo, parceiro: t.parceiro, valor: Number(t.valor), data: dl });   // v1685
        r.linhas.push(`${t.titulo}: antecipado — cliente pagou em ${dBR(dl)}`);
        await excluirRecompra();
        continue;
      }
      if (t.status !== "ABERTO") { r.linhas.push(`${t.titulo}: já baixada — ignorada`); continue; }
      const liq = acao === "LIQUIDAR";
      const dt = liq ? (reg.dataCredito || reg.dataOcorrencia) : reg.dataOcorrencia;
      if (!dt) throw new Error("registro sem data");
      const valor = liq ? r2(reg.valorPago || reg.valor) : r2(Number(t.valor));
      await prisma.finTitulo.update({
        where: { id },
        data: {
          status: "PAGO", dataPagamento: dataUTC(dt), valorPago: valor, previsao: false, valorConfirmado: true,
          cobranca: liq ? "LIQUIDADO" : "DESCONTADO", nossoNumero: nosso,
          formaPagamento: liq ? (t.formaPagamento || "BOLETO") : "DESCONTO",
          observacao: [t.observacao, liq
            ? `LIQUIDADO PELO RETORNO ${f.sequencia || f.arquivo} · CRÉDITO ${dBR(dt)}${reg.juros ? ` · JUROS ${reg.juros.toFixed(2)}` : ""}`
            : `TRANSFERIDO PARA DESCONTO (RETORNO ${f.sequencia || f.arquivo}, ${dBR(dt)})`].filter(Boolean).join(" · ").slice(0, 500),
          atualizadoPorNome: quem || null,
        },
      });
      usados.add(id);
      await anexar(id, f.a, f.hash, quem);
      if (liq) { r.liquidadas++; r.valorLiquidado = r2(r.valorLiquidado + valor); }
      else { r.descontadas++; r.valorDescontado = r2(r.valorDescontado + valor); }
      r.linhas.push(`${t.titulo}: ${liq ? "liquidada" : "descontada"} em ${dBR(dt)} · R$ ${valor.toFixed(2).replace(".", ",")}`);
    } catch (e) { r.erros.push(`${it.numeroDoc || it.k}: ${e.message}`); }
  }
  // tarifas de cada retorno → conta a pagar já paga em 2134000 TAXAS
  const taxas = await prisma.finConta.findUnique({ where: { codigo: "2134000" }, select: { id: true } }).catch(() => null);
  for (const f of lidos) {
    try {
      if (f.tarifa > 0) {
        const chave = `RETORNO|237|${f.sequencia || f.hash.slice(0, 12)}|TARIFA`;
        const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: chave }, select: { id: true } });
        if (!ja) {
          const dt = f.dataArquivo || f.dataCredito || new Date().toISOString().slice(0, 10);
          const t = await prisma.finTitulo.create({
            data: {
              tipo: "PAGAR", titulo: `TARIFA DE COBRANÇA BRADESCO — RETORNO ${f.sequencia || ""}`.trim(), parceiro: "BANCO BRADESCO S.A.",
              documento: "60746948000112", numeroDoc: f.sequencia || null, valor: f.tarifa, vencimento: dataUTC(dt), competencia: mesDe(dt),
              previsao: false, status: "PAGO", dataPagamento: dataUTC(dt), valorPago: f.tarifa, valorConfirmado: true,
              rateio: taxas ? [{ contaId: taxas.id, pct: 100 }] : [], forma: "IMPORTACAO", formaPagamento: "DEBITO_AUTOMATICO",
              chaveImport: chave, observacao: `TARIFAS DO RETORNO DE COBRANÇA ${f.arquivo}`, criadoPorNome: quem || null,
            },
          });
          await anexar(t.id, f.a, f.hash, quem);
          r.tarifas++; r.valorTarifas = r2(r.valorTarifas + f.tarifa);
        }
      }
      await prisma.finRetorno.upsert({
        where: { hash: f.hash },
        create: { banco: "237", sequencia: f.sequencia, nome: f.arquivo, dataArquivo: f.dataArquivo ? dataUTC(f.dataArquivo) : null, hash: f.hash, conteudo: f.a.conteudo, resumo: { registros: f.registros.length, tarifa: f.tarifa }, criadoPorNome: quem || null },
        update: {},
      });
    } catch (e) { r.erros.push(`${f.arquivo}: ${e.message}`); }
  }
  // v1685 — título antecipado no retorno sem contrato na guia Antecipações: avisa o financeiro (Igor)
  if (r._semContrato?.length) {
    const ls = r._semContrato, tot = r2(ls.reduce((a, x) => a + x.valor, 0));
    const atual = await prisma.finTitulo.findMany({ where: { id: { in: ls.map((x) => x.id) } }, select: { id: true, antecipacaoId: true } }).catch(() => []);
    const sem = ls.filter((x) => !atual.find((y) => y.id === x.id)?.antecipacaoId);
    if (sem.length) {
      const txt = `⚠ Retorno do banco trouxe ${sem.length} título(s) antecipado(s) e baixado(s) SEM CONTRATO cadastrado em Financeiro › Contas a receber › Antecipações (total R$ ${tot.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}):\n`
        + sem.slice(0, 30).map((x) => `• ${x.titulo}${x.parceiro ? ` · ${x.parceiro}` : ""} · R$ ${x.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} · ${dBR(x.data)}`).join("\n")
        + (sem.length > 30 ? `\n… e mais ${sem.length - 30}` : "") + "\nCadastre o contrato da antecipação (juros, IOF e tarifas) para fechar o custo.";
      try { const { notificarFinanceiro } = await import("@/lib/rh"); await notificarFinanceiro(txt, null); } catch (e) { console.log("retorno/aviso antecipação:", e.message); }
      r.linhas.push(`${sem.length} título(s) antecipado(s) sem contrato: o financeiro foi avisado.`);
    }
  }
  delete r._semContrato;
  return r;
}

// v538 — título transferido para desconto (retorno: ocorrência 09/10 com motivo 20) = antecipado no Bradesco.
// Fica PAGO pelo valor de face (DESCONTADO, forma Bradesco): sai do "em aberto real" e entra no virtual até o cliente pagar
// (a liquidação vem pelo retorno de pagamento ou pelos relatórios de títulos baixados/pagos/vencidos).
export async function descontarPeloRetorno(t, { data, valor, nosso, retorno, quem }) {
  if (t.status !== "ABERTO" && !(t.status === "PAGO" && t.cobranca === "DESCONTADO")) return false;
  if (t.antecipadoForma) return false;
  const dt = dataUTC(data);
  const critRet = /transferido para desconto|ocorr[eê]ncia 0?9\b|ocorr[eê]ncia 10\b/i.test(String(t.critica || ""));
  await prisma.finTitulo.update({ where: { id: t.id }, data: {
    ...(t.status === "ABERTO" ? { status: "PAGO", dataPagamento: dt, valorPago: r2(Number(t.valor)), previsao: false, valorConfirmado: true } : {}),
    cobranca: "DESCONTADO", formaPagamento: "DESCONTO", antecipadoForma: "BRADESCO", antecipadoEm: t.antecipadoEm || dt, nossoNumero: t.nossoNumero || nosso || null,
    ...(critRet ? { critica: null } : {}),
    observacao: [t.observacao, `TRANSFERIDO PARA DESCONTO — ANTECIPADO NO BRADESCO (RETORNO ${retorno}, ${dBR(data)})`].filter(Boolean).join(" · ").slice(0, 1000),
    atualizadoPorNome: quem || null,
  } });
  return true;
}

// v538 — contas que ficaram com a crítica "baixado… transferido para desconto" (antes da v538): viram antecipadas
export async function corrigirCriticasDesconto(quem) {
  const l = await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", status: "ABERTO", critica: { contains: "transferido para desconto", mode: "insensitive" } } });
  let n = 0;
  for (const t of l) {
    const m = String(t.critica).match(/Retorno\s+(\S+)\s+\((\d{2})\/(\d{2})\/(\d{4})\)/i);
    const data = m ? `${m[4]}-${m[3]}-${m[2]}` : new Date().toISOString().slice(0, 10);
    if (await descontarPeloRetorno(t, { data, retorno: m ? m[1] : "ANTERIOR", quem: quem || "RETORNO" })) n++;
  }
  return n;
}

// v207/v1223 — NF no sistema sem conta a receber: cria a conta com os dados do boleto (valor, vencimento, nº do título, nosso número).
// Usado pelo retorno e pela remessa; a chave evita criar duas vezes.
export async function criarContaDaNf(c, reg, origem, quem, dataArquivo) {
  const chave = `RETNF|${c.nf}|${c.parc}/${c.total}`;
  const ja = await prisma.finTitulo.findFirst({ where: { chaveImport: chave }, select: { id: true, titulo: true } });
  if (ja) return { id: ja.id, criada: false, titulo: ja.titulo };
  const venda = await prisma.finConta.findUnique({ where: { codigo: "1111000" }, select: { id: true } }).catch(() => null);
  const venc = reg.vencimento || reg.dataOcorrencia || dataArquivo;
  const nova = await prisma.finTitulo.create({ data: {
    tipo: "RECEBER", titulo: `${c.empresa === "NORT" ? "NORT - " : ""}NF ${c.nf}${c.total > 1 ? ` (${c.parc}/${c.total})` : ""}`, parceiro: String(c.parceiro || "SEM NOME").toUpperCase(),
    documento: c.documento || null, numeroDoc: reg.numeroDoc || null, nossoNumero: reg.nosso || null, valor: r2(reg.valor), vencimento: dataUTC(venc), competencia: mesDe(venc),
    emissao: c.emissao ? dataUTC(c.emissao) : null, previsao: false, rateio: venda ? [{ contaId: venda.id, pct: 100 }] : [], forma: "IMPORTACAO", formaPagamento: "BOLETO",
    chaveImport: chave, criadoPorNome: quem || null,
    observacao: `CRIADA PELA ${origem} · NF ${c.nf} (${c.fonte})${c.valorNf ? ` · VALOR DA NF ${Number(c.valorNf).toFixed(2).replace(".", ",")}` : ""}`.slice(0, 500),
  } });
  return { id: nova.id, criada: true, titulo: nova.titulo };
}
