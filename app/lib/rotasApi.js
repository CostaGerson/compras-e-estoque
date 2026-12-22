// API REST das rotas (Administrativo/Logística › Rota) para agentes externos (ex.: Muse).
//   Só traduz os campos: criar, editar, concluir, reabrir, cancelar e montar são as funções de lib/rotas.js (as mesmas da tela).
//   Token individual no cabeçalho x-api-key (prefixo rot_), separado do token da agenda e do token do PCP.
//   O token age em nome de quem o gerou: montar rota, concluir e reabrir exigem a mesma permissão da tela.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { usuarioAtivoFin } from "@/lib/fin";
import * as R from "@/lib/rotas";

const MAX_DIAS = 366;
const semAc = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somaDia = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dataOk = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`)) && somaDia(s, 0) === s;
const horaOk = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const dUTC = (s) => new Date(`${s}T00:00:00Z`);
const vazio = (v) => v === null || v === undefined || v === "";
const tem = (b, k) => b[k] !== undefined;
const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
// mesma regra da tela (app/api/rotas/route.js)
export const podeMontar = (u) => !!u && (u.isMaster || !!u.diretoria || ["ADMINISTRATIVO", "LOGISTICA", "FINANCEIRO"].includes(u.setor));

export class ErroApi extends Error { constructor(status, msg, extra = {}) { super(msg); this.status = status; this.extra = extra; } }
const falha = (status, msg, extra) => { throw new ErroApi(status, msg, extra); };
const exigeMontar = (u, o) => { if (!podeMontar(u)) falha(403, `Só master, diretoria, administrativo, logística ou financeiro podem ${o}. O token age em nome de quem o gerou.`); };
const deLib = (r, status = 409) => { if (r?.error) falha(status, r.error); return r; };

// ---------- tokens ----------
const hashDe = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
export async function gerarToken(usuarioId, nome) {
  const token = `rot_${crypto.randomBytes(32).toString("base64url")}`;
  const t = await prisma.rotaApiToken.create({ data: { usuarioId, nome: String(nome || "").trim().slice(0, 60) || "Agente externo", hash: hashDe(token), final: token.slice(-4) } });
  return { token, id: t.id };
}
export async function listarTokens(usuarioId) {
  const l = await prisma.rotaApiToken.findMany({ where: { usuarioId, revogadoEm: null }, orderBy: { id: "desc" } });
  return l.map((t) => ({ id: t.id, nome: t.nome, mascara: `rot_${"•".repeat(16)}${t.final}`, criadoEm: t.criadoEm, usadoEm: t.usadoEm }));
}
export async function revogarToken(id, usuarioId) {
  const r = await prisma.rotaApiToken.updateMany({ where: { id: Number(id) || 0, usuarioId, revogadoEm: null }, data: { revogadoEm: new Date() } });
  return r.count > 0;
}
export async function ultimasAcoes(usuarioId) {
  const l = await prisma.rotaApiLog.findMany({ where: { usuarioId }, orderBy: { id: "desc" }, take: 20 });
  return l.map((a) => ({ id: a.id, acao: a.acao, tokenNome: a.tokenNome, em: a.em, alvo: a.blocoId ? ` a rota #${a.blocoId}` : a.demandaId ? ` a demanda #${a.demandaId}` : "" }));
}
async function autenticar(req) {
  const k = String(req.headers.get("x-api-key") || "").trim();
  const t = k.length >= 20 ? await prisma.rotaApiToken.findUnique({ where: { hash: hashDe(k) } }) : null;
  const u = t && !t.revogadoEm ? await usuarioAtivoFin(t.usuarioId) : null;
  if (!u) falha(401, "Token inválido, revogado ou ausente. Envie o token de rotas (rot_…) no cabeçalho x-api-key.");
  if (!t.usadoEm || Date.now() - t.usadoEm.getTime() > 60e3) await prisma.rotaApiToken.update({ where: { id: t.id }, data: { usadoEm: new Date() } }).catch(() => null);
  return { u, t };
}
const auditar = ({ u, t }, acao, { demandaId, blocoId, detalhe } = {}) => prisma.rotaApiLog.create({ data: { usuarioId: u.id, tokenId: t.id, tokenNome: t.nome, acao, demandaId: demandaId || null, blocoId: blocoId || null, ...(detalhe ? { detalhe } : {}) } })
  .catch((e) => console.error("[rotas/api] auditoria:", acao, e.message));

export async function responder(req, fn) {
  try {
    const ctx = await autenticar(req);
    const { status = 200, ...corpo } = await fn(ctx);
    return Response.json(corpo, { status });
  } catch (e) {
    if (e instanceof ErroApi) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
    console.error("[rotas/api]", e);
    return Response.json({ error: "Erro interno ao processar a rota. Confira a demanda antes de tentar de novo." }, { status: 500 });
  }
}
export async function corpoJson(req) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) falha(400, "Envie um objeto JSON no corpo da requisição.");
  return b;
}

// ---------- tradução ----------
const TIPO_IN = { ENTREGA: "ENTREGA", COLETA: "COLETA", COLETA_ENTREGA: "COLETA_ENTREGA", "COLETA E ENTREGA": "COLETA_ENTREGA", COMPRA: "COMPRA" };
const TIPO_OUT = { ENTREGA: "entrega", COLETA: "coleta", COLETA_ENTREGA: "coleta_entrega", COMPRA: "compra", RETORNO: "retorno" };
const HOR_IN = { QUALQUER: "LIVRE", LIVRE: "LIVRE", MANHA: "MANHA", TARDE: "TARDE", FIXO: "FIXO", ATE: "ATE", APOS: "APOS", JANELA: "ENTRE", ENTRE: "ENTRE" };
const HOR_OUT = { LIVRE: "qualquer", MANHA: "manha", TARDE: "tarde", FIXO: "fixo", ATE: "ate", APOS: "apos", ENTRE: "janela" };
const ST_OUT = { ABERTA: "aberta", NO_BLOCO: "em_rota", EM_EXECUCAO: "em_execucao", CONCLUIDA: "concluida", CANCELADA: "cancelada" };
const ST_IN = Object.fromEntries(Object.entries(ST_OUT).map(([k, v]) => [v, k]));
const BL_OUT = { MONTAGEM: "montagem", EM_EXECUCAO: "em_execucao", CONCLUIDO: "concluida", CANCELADO: "cancelada" };
// manhã/tarde como no calendário da tela: começa antes do meio-dia = manhã
const periodoDe = (d) => (R.janela(d)[0] >= 12 * 60 ? "tarde" : "manha");

function demandaSaida(d, num = {}) {
  const o = R.demandaOut(d);
  const h = { tipo: HOR_OUT[d.horarioTipo] || "qualquer", texto: o.horario };
  if (d.horarioTipo === "FIXO") h.hora = d.hora1; else if (d.horarioTipo === "ATE") h.ate = d.hora1; else if (d.horarioTipo === "APOS") h.de = d.hora1;
  else if (d.horarioTipo === "ENTRE") { h.de = d.hora1; h.ate = d.hora2; }
  return {
    id: d.id, tipo: TIPO_OUT[d.objetivo] || d.objetivo.toLowerCase(), destinatario: d.destinoNome, titulo: d.tarefa || "",
    dia: o.data, periodo: periodoDe(d), horario: h, janela: { de: o.janela[0], ate: o.janela[1] },
    duracao_min: d.tempoLocal ?? 15, motorista: d.motoristaId ? { id: d.motoristaId, nome: d.motoristaNome || null } : null,
    veiculo: d.veiculo ? d.veiculo.toLowerCase() : null,
    endereco: d.endereco, latitude: d.lat, longitude: d.lng, municipio: d.municipio, uf: d.uf, no_mapa: d.lat != null,
    contato: d.contato, telefone: d.telefone, observacao: d.obs, urgente: !!d.urgente, estimada: !!d.pendente, pendencia: d.pendencia,
    frete: d.frete ? { tipo: (d.freteTipo || "").toLowerCase(), valor_max: o.freteValorMax, volumes: d.freteVolumes, cotacao_adm: d.admDemandaId || null } : null,
    status: ST_OUT[d.status] || d.status.toLowerCase(),
    rota: d.blocoId ? { id: d.blocoId, numero: num[d.blocoId] != null ? `R${num[d.blocoId]}` : null, ordem: d.ordem } : null,
    origem: d.origem || (d.ocId ? "OC" : "MANUAL"), origem_ref: d.origemRef || (d.ocId ? String(d.ocId) : null),
    concluida_em: d.concluidaEm, concluida_por: d.concluidaPorNome, criada_por: d.criadoPorNome, criada_em: d.createdAt, atualizada_em: d.updatedAt,
  };
}
async function numerosDe(ds) {
  const ids = [...new Set(ds.map((d) => d.blocoId).filter(Boolean))];
  return ids.length ? Object.fromEntries((await prisma.rotaBloco.findMany({ where: { id: { in: ids } }, select: { id: true, numDia: true } })).map((b) => [b.id, b.numDia])) : {};
}
const completa = async (id) => { const d = await prisma.rotaDemanda.findUnique({ where: { id } }); return demandaSaida(d, await numerosDe([d])); };

const CAMPOS = ["tipo", "destinatario", "titulo", "dia", "periodo", "horario", "duracao_min", "motorista", "veiculo", "endereco", "latitude", "longitude", "contato", "telefone", "observacao", "urgente", "estimada", "pendencia", "frete", "frete_tipo"];
// frete contratado à parte (checkbox "Frete" da tela): tipo → coluna freteTipo
const FRETE_IN = { TRANSPORTADORA: "TRANSPORTADORA", FRETEBRAS: "FRETEBRAS", UBER: "UBER_CARRO", UBER_CARRO: "UBER_CARRO", UBER_MOTO: "UBER_MOTO" };
const SEM_SUPORTE = { checklist: "a demanda de rota do ERP não tem checklist (use observacao)" };
function avisosDe(b, extras) {
  const out = [];
  for (const k of Object.keys(b)) {
    if (CAMPOS.includes(k) || extras.includes(k)) continue;
    const v = b[k];
    if (SEM_SUPORTE[k] && (v === null || (Array.isArray(v) && !v.length))) continue;
    out.push(`Campo "${k}" ignorado: ${SEM_SUPORTE[k] || "não existe nesta API"}.`);
  }
  return out;
}
const texto = (b, k, max, obrig) => {
  if (!tem(b, k)) return undefined;
  if (b[k] !== null && typeof b[k] !== "string") falha(400, `${k} deve ser texto.`);
  const v = String(b[k] ?? "").trim();
  if (obrig && !v) falha(400, `${k} não pode ficar vazio.`);
  if (v.length > max) falha(400, `${k}: no máximo ${max} caracteres.`);
  return v;
};
async function motoristaDe(v) {
  const l = await R.motoristas();
  const ops = { opcoes: l.map((m) => ({ id: m.id, nome: m.nome })) };
  const s = semAc(v), porId = l.find((m) => m.id === String(v));
  if (porId) return porId;
  const exato = l.filter((m) => semAc(m.nome) === s || semAc(m.apelido) === s);
  const parc = exato.length ? exato : s ? l.filter((m) => s.split(" ").every((p) => semAc(m.nome).split(" ").includes(p) || semAc(m.apelido).split(" ").includes(p))) : [];
  if (parc.length === 1) return parc[0];
  falha(400, parc.length ? "Mais de um motorista com esse nome: envie o id." : "Motorista não encontrado.", ops);
}

// corpo da API → corpo de R.salvarDemanda (o mesmo que a tela envia). `x` = demanda atual (null na criação)
async function entrada(b, x, avisos = []) {
  const f = x ? {
    id: x.id, objetivo: x.objetivo, data: iso(x.data), destinoTipo: x.destinoTipo, destinoId: x.destinoId, destinoNome: x.destinoNome, tarefa: x.tarefa, endereco: x.endereco,
    contato: x.contato, telefone: x.telefone, horarioTipo: x.horarioTipo, hora1: x.hora1, hora2: x.hora2, motoristaId: x.motoristaId, motoristaNome: x.motoristaNome, veiculo: x.veiculo,
    urgente: x.urgente, pendente: x.pendente, pendencia: x.pendencia, frete: x.frete, freteTipo: x.freteTipo, freteValorMax: x.freteValorMax != null ? String(x.freteValorMax).replace(".", ",") : null,
    freteVolumes: x.freteVolumes, obs: x.obs, tempoLocal: x.tempoLocal, ocId: x.ocId,
  } : { destinoTipo: "OUTRO", horarioTipo: "LIVRE" };
  if (!x || tem(b, "tipo")) {
    const t = TIPO_IN[semAc(b.tipo).replace(/[-\s]+(?=ENTREGA)/, "_")] || TIPO_IN[semAc(b.tipo)];
    if (!t) falha(400, `tipo inválido${["VISITA", "OUTRO"].includes(semAc(b.tipo)) ? ` ("${b.tipo}" não existe na Rota do ERP)` : ""}. Use: entrega, coleta, coleta_entrega ou compra.`);
    f.objetivo = t;
  }
  if (!x || tem(b, "dia")) { if (!dataOk(b.dia)) falha(400, "Informe o dia no formato AAAA-MM-DD (dia)."); f.data = b.dia; }
  const dest = texto(b, "destinatario", 120, true);
  if (!x && dest === undefined) falha(400, "Informe o destinatário (destinatario): quem recebe ou onde é a parada.");
  if (dest !== undefined && semAc(dest) !== semAc(f.destinoNome)) { f.destinoNome = dest; f.destinoTipo = "OUTRO"; f.destinoId = null; }
  const tit = texto(b, "titulo", 200, true);
  if (!x && tit === undefined) falha(400, "Informe o título (titulo): o que fazer lá. Ex.: levar NF 1234.");
  if (tit !== undefined) f.tarefa = tit;
  const end = texto(b, "endereco", 300, true);
  if (!x && end === undefined) falha(400, "Informe o endereço (endereco).");
  if (end !== undefined) f.endereco = end;
  for (const [k, c, n] of [["contato", "contato", 120], ["telefone", "telefone", 40], ["observacao", "obs", 1000]]) { const v = texto(b, k, n); if (v !== undefined) f[c] = v; }
  // pino do mapa: latitude e longitude juntas; sem elas, o ERP localiza o endereço como na tela
  if (tem(b, "latitude") || tem(b, "longitude")) {
    const la = b.latitude, lo = b.longitude;
    if (!(typeof la === "number" && typeof lo === "number" && la >= -90 && la <= 90 && lo >= -180 && lo <= 180)) falha(400, "Envie latitude e longitude juntas, em números (ex.: -19.92, -43.94).");
    f.geo = { endereco: f.endereco, lat: la, lng: lo };
    if (x && f.endereco === x.endereco) f.endereco = x.endereco;
  } else if (x && end !== undefined && end !== x.endereco) f.geo = null;
  // período e horário
  if (tem(b, "periodo") && tem(b, "horario") && !vazio(b.periodo) && !vazio(b.horario)) falha(400, "Envie periodo ou horario, não os dois.");
  if (tem(b, "periodo") && !vazio(b.periodo)) {
    const p = semAc(b.periodo); if (!["MANHA", "TARDE"].includes(p)) falha(400, "periodo inválido. Use manha ou tarde.");
    Object.assign(f, { horarioTipo: p, hora1: null, hora2: null });
  }
  if (tem(b, "horario") && !vazio(b.horario)) {
    const h = typeof b.horario === "string" ? { tipo: b.horario } : b.horario;
    if (!h || typeof h !== "object" || Array.isArray(h)) falha(400, 'horario: ex.: {"tipo": "janela", "de": "09:00", "ate": "11:00"}.');
    const ruins = Object.keys(h).filter((k) => !["tipo", "hora", "de", "ate"].includes(k)); if (ruins.length) falha(400, `horario: campo não reconhecido (${ruins.join(", ")}). Use tipo, hora, de e ate.`);
    const ht = HOR_IN[semAc(h.tipo)]; if (!ht) falha(400, "horario.tipo inválido. Use qualquer, manha, tarde, fixo, ate, apos ou janela.");
    for (const k of ["hora", "de", "ate"]) if (!vazio(h[k]) && !horaOk(h[k])) falha(400, `horario.${k} inválido. Use HH:MM.`);
    const precisa = (v, k) => v || falha(400, `horario ${HOR_OUT[ht]}: informe horario.${k} (HH:MM).`);
    const [h1, h2] = ht === "FIXO" ? [precisa(h.hora || h.de, "hora"), null] : ht === "ATE" ? [precisa(h.ate || h.hora, "ate"), null] : ht === "APOS" ? [precisa(h.de || h.hora, "de"), null]
      : ht === "ENTRE" ? [precisa(h.de, "de"), precisa(h.ate, "ate")] : [null, null];
    if (ht === "ENTRE" && h2 <= h1) falha(400, "horario.ate deve ser depois de horario.de.");
    Object.assign(f, { horarioTipo: ht, hora1: h1, hora2: h2 });
  }
  if (tem(b, "duracao_min")) {
    if (b.duracao_min !== null && !(Number.isInteger(b.duracao_min) && b.duracao_min >= 0 && b.duracao_min <= 600)) falha(400, "duracao_min: número inteiro de 0 a 600 (minutos no local), ou null para o padrão de 15.");
    f.tempoLocal = b.duracao_min;
  }
  if (tem(b, "motorista")) {
    if (vazio(b.motorista)) Object.assign(f, { motoristaId: "", motoristaNome: "" });
    else { const m = await motoristaDe(b.motorista); Object.assign(f, { motoristaId: m.id, motoristaNome: m.nome }); }
  }
  if (tem(b, "veiculo")) {
    const v = vazio(b.veiculo) ? null : semAc(b.veiculo);
    if (v && !R.VEICULOS.includes(v)) falha(400, `veiculo inválido${/CAMINH/.test(v) ? " (a Rota do ERP não tem caminhão)" : ""}. Use carro ou moto.`);
    f.veiculo = v;
  }
  // frete contratado à parte: {"tipo": transportadora | fretebras | uber_carro | uber_moto, "valor_max", "volumes"}; null limpa (volta a ser rota própria)
  if (tem(b, "frete") && tem(b, "frete_tipo")) falha(400, "Envie frete ou frete_tipo, não os dois.");
  if (tem(b, "frete") || tem(b, "frete_tipo")) {
    const fr = tem(b, "frete_tipo") ? (vazio(b.frete_tipo) ? null : { tipo: b.frete_tipo }) : b.frete === false ? null : b.frete;
    if (fr === null || fr === undefined) Object.assign(f, { frete: false, freteTipo: null, freteValorMax: null, freteVolumes: null });
    else {
      if (typeof fr !== "object" || Array.isArray(fr)) falha(400, 'frete: objeto, ex.: {"tipo": "uber_carro"}, ou null para tirar o frete.');
      const ruins = Object.keys(fr).filter((k) => !["tipo", "valor_max", "volumes", "cotacao_adm"].includes(k)); if (ruins.length) falha(400, `frete: campo não reconhecido (${ruins.join(", ")}). Use tipo, valor_max e volumes.`);
      const t = FRETE_IN[semAc(fr.tipo).replace(/[\s-]+/g, "_")];
      if (!t) falha(400, "frete.tipo inválido. Use transportadora, fretebras, uber_carro ou uber_moto.");
      const mesmo = x?.frete && x.freteTipo === t;
      let vMax = tem(fr, "valor_max") ? fr.valor_max : mesmo ? x.freteValorMax : null, vol = tem(fr, "volumes") ? fr.volumes : x?.frete ? x.freteVolumes : null;
      if (vMax != null) { vMax = Number(vMax); if (!(isFinite(vMax) && vMax > 0 && vMax <= 1e6)) falha(400, "frete.valor_max: número maior que zero (reais, ex.: 350.5)."); }
      if (vol != null && !(Number.isInteger(vol) && vol >= 1 && vol <= 100000)) falha(400, "frete.volumes: número inteiro a partir de 1.");
      if (t === "FRETEBRAS" && (!vMax || !vol)) falha(400, "Fretebras: informe frete.valor_max e frete.volumes.");
      Object.assign(f, { frete: true, freteTipo: t, freteValorMax: t === "FRETEBRAS" ? String(vMax).replace(".", ",") : null, freteVolumes: vol ?? null });
    }
  }
  if (tem(b, "urgente")) { if (typeof b.urgente !== "boolean") falha(400, "urgente deve ser true ou false."); f.urgente = b.urgente; }
  if (tem(b, "estimada")) { if (typeof b.estimada !== "boolean") falha(400, "estimada deve ser true ou false."); f.pendente = b.estimada; }
  // pendência = "O que falta confirmar" da tela, que só existe em demanda estimada (lib/rotas.js grava null se não for).
  //   Texto na pendência marca a demanda como estimada, como na tela; null ou "" limpa só o texto.
  if (tem(b, "pendencia")) {
    const v = texto(b, "pendencia", 120) || null;
    if (v && b.estimada === false) falha(400, "pendencia só existe em demanda estimada: não envie estimada: false junto com o texto.");
    if (v && !f.pendente) { f.pendente = true; avisos.push("Com pendência, a demanda ficou estimada (como na tela): só entra numa rota depois de confirmada."); }
    f.pendencia = v;
  }
  return f;
}

// ---------- demandas ----------
const status = (s) => {
  if (!s || s === "abertas") return ["ABERTA", "NO_BLOCO", "EM_EXECUCAO", "CONCLUIDA"];
  if (s === "todas") return Object.keys(ST_OUT);
  return s.split(",").map((x) => ST_IN[x.trim()] || falha(400, `status inválido: ${x}. Use ${Object.values(ST_OUT).join(", ")} ou todas (separe vários por vírgula).`));
};
function periodoDatas(sp, { padrao = 30 } = {}) {
  const ok = ["data_inicio", "data_fim", "data"].find((k) => sp.get(k) && !dataOk(sp.get(k)));
  if (ok) falha(400, `${ok}: use o formato AAAA-MM-DD.`);
  const de = sp.get("data") || sp.get("data_inicio") || hojeSP(), ate = sp.get("data") || sp.get("data_fim") || (sp.get("data_inicio") ? somaDia(de, padrao) : somaDia(hojeSP(), padrao));
  if (de > ate) falha(400, "data_inicio não pode ser depois de data_fim.");
  if ((Date.parse(ate) - Date.parse(de)) / 864e5 > MAX_DIAS) falha(400, `Período de no máximo ${MAX_DIAS} dias.`);
  return { de, ate };
}
export async function listarDemandas(_ctx, sp) {
  const ruins = [...sp.keys()].filter((k) => !["data_inicio", "data_fim", "data", "periodo", "status"].includes(k));
  if (ruins.length) falha(400, `Filtro não reconhecido: ${ruins.join(", ")}. Use data_inicio, data_fim, periodo e status.`);
  const { de, ate } = periodoDatas(sp);
  const per = sp.get("periodo") ? semAc(sp.get("periodo")).toLowerCase() : "";
  if (per && !["manha", "tarde"].includes(per)) falha(400, "periodo inválido. Use manha ou tarde.");
  const ds = await prisma.rotaDemanda.findMany({ where: { data: { gte: dUTC(de), lte: dUTC(ate) }, status: { in: status(sp.get("status")) }, objetivo: { not: "RETORNO" } },
    orderBy: [{ data: "asc" }, { urgente: "desc" }, { ordem: "asc" }, { id: "asc" }] });
  const l = ds.filter((d) => !per || periodoDe(d) === per), num = await numerosDe(l);
  return { data_inicio: de, data_fim: ate, total: l.length, demandas: l.map((d) => demandaSaida(d, num)) };
}
async function achaDemanda(id) {
  const n = /^\d{1,9}$/.test(String(id)) ? Number(id) : 0;
  const d = n ? await prisma.rotaDemanda.findUnique({ where: { id: n } }) : null;
  if (!d || d.objetivo === "RETORNO") falha(404, "Demanda de rota não encontrada.");
  return d;
}
export async function verDemanda(_ctx, id) { const d = await achaDemanda(id); return { demanda: demandaSaida(d, await numerosDe([d])) }; }

export async function criarDemanda(ctx, b) {
  const { u } = ctx;
  const avisos = avisosDe(b, ["client_request_id"]);
  const crid = !vazio(b.client_request_id) ? b.client_request_id : null;
  if (crid !== null && (typeof crid !== "string" || crid.length > 200)) falha(400, "client_request_id deve ser um texto de até 200 caracteres.");
  const ja = async () => {
    const p = await prisma.rotaApiPedido.findUnique({ where: { usuarioId_clientRequestId: { usuarioId: u.id, clientRequestId: crid } } });
    if (!p) return null;
    if (!p.demandaId) falha(409, "Uma criação com este client_request_id ainda está em andamento. Confira a lista antes de tentar de novo.");
    return { status: 200, duplicada: true, demanda: await completa(p.demandaId) };
  };
  if (crid) { const r = await ja(); if (r) return r; }
  const f = await entrada(b, null, avisos);
  let pedido = null;
  if (crid) {
    try { pedido = await prisma.rotaApiPedido.create({ data: { usuarioId: u.id, clientRequestId: crid } }); }
    catch (e) { if (e?.code !== "P2002") throw e; const r = await ja(); if (r) return r; throw e; }
  }
  // só libera o client_request_id quando se sabe que nada foi criado
  if (f.frete && (tem(b, "motorista") || tem(b, "veiculo"))) avisos.push("Demanda com frete não tem motorista nem veículo da casa: motorista e veiculo foram ignorados.");
  const r = await R.salvarDemanda(f, u);
  if (r.error) { if (pedido) await prisma.rotaApiPedido.delete({ where: { id: pedido.id } }); falha(400, r.error); }
  if (pedido) await prisma.rotaApiPedido.update({ where: { id: pedido.id }, data: { demandaId: r.demanda.id } });
  await auditar(ctx, "CRIOU", { demandaId: r.demanda.id, detalhe: { campos: Object.keys(b).filter((k) => CAMPOS.includes(k)), ...(crid ? { client_request_id: crid } : {}) } });
  if (r.semMapa) avisos.push("Endereço não localizado no mapa: confira o endereço ou envie latitude e longitude.");
  if (r.consolidar?.length) avisos.push(`Há outra(s) demanda(s) para o mesmo destinatário, dia e horário (#${r.consolidar.map((x) => x.id).join(", #")}): dá para juntar na tela.`);
  return { status: 201, demanda: await completa(r.demanda.id), ...(avisos.length ? { avisos } : {}) };
}

export async function alterarDemanda(ctx, id, b) {
  const { u } = ctx;
  const x = await achaDemanda(id);
  const avisos = avisosDe(b, ["status"]);
  const campos = CAMPOS.filter((k) => tem(b, k));
  const st = tem(b, "status") ? ({ CONCLUIDA: "CONCLUIDA", ABERTA: "ABERTA", REABRIR: "ABERTA" }[semAc(b.status)] || falha(400, "status inválido. Use concluida ou aberta (reabrir). Para cancelar, use DELETE.")) : null;
  if (!campos.length && !st) falha(400, "Nada para alterar.", avisos.length ? { avisos } : {});
  if (campos.length) {
    if (x.status === "CANCELADA") falha(409, "Demanda cancelada não pode ser alterada.");
    const f = await entrada(b, x, avisos);
    if (f.frete && !x.frete && x.blocoId) falha(409, "A demanda está numa rota montada: tire-a da rota (remonte sem ela) antes de pôr frete.");
    if (f.frete && (tem(b, "motorista") || tem(b, "veiculo"))) avisos.push("Demanda com frete não tem motorista nem veículo da casa: motorista e veiculo foram ignorados.");
    if (!f.frete && x.frete) avisos.push("Frete retirado: a demanda volta a ser rota própria.");
    const r = await R.salvarDemanda(f, u);
    if (r.error) falha(/rota ou concluída|já está numa rota/.test(r.error) ? 409 : 400, r.error);
    await auditar(ctx, "EDITOU", { demandaId: x.id, detalhe: { campos } });
    if (r.semMapa && (tem(b, "endereco"))) avisos.push("Endereço não localizado no mapa: confira o endereço ou envie latitude e longitude.");
  }
  if (st === "CONCLUIDA" && x.status !== "CONCLUIDA") {
    exigeMontar(u, "concluir demanda");
    deLib(await R.concluirDemandaAvulsa(x.id, u)); await auditar(ctx, "CONCLUIU", { demandaId: x.id });
  } else if (st === "ABERTA" && x.status === "CONCLUIDA") {
    exigeMontar(u, "reabrir demanda");
    deLib(await R.reativarDemanda(x.id, u)); await auditar(ctx, "REABRIU", { demandaId: x.id });
  } else if (st === "ABERTA" && x.status === "CANCELADA") falha(409, "Demanda cancelada não volta: crie outra.");
  return { demanda: await completa(x.id), ...(avisos.length ? { avisos } : {}) };
}

export async function cancelarDemanda(ctx, id) {
  const x = await achaDemanda(id);
  if (x.status === "CANCELADA") return { ok: true, demanda: await completa(x.id), mensagem: "A demanda já estava cancelada." };
  const r = deLib(await R.cancelarDemanda(x.id, ctx.u));
  await auditar(ctx, "CANCELOU", { demandaId: x.id, detalhe: { status_antes: x.status } });
  return { ok: true, demanda: await completa(x.id),
    mensagem: x.status === "EM_EXECUCAO" ? "Demanda cancelada e tirada da rota em andamento; o motorista foi avisado." : "Demanda cancelada: sai do calendário e das rotas, mas o registro fica no ERP.",
    ...(r.rotaEncerrada ? { rota_encerrada: r.rotaEncerrada } : {}) };
}

// ---------- rotas montadas ----------
async function rotaSaida(bl, ds, fab) {
  const ps = ds.filter((d) => d.blocoId === bl.id && d.status !== "CANCELADA").sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999));
  const est = ps.length && ["MONTAGEM", "EM_EXECUCAO"].includes(bl.status) ? await R.medidorRuas([fab, ...ps], bl.veiculo, R.quandoSai(bl.data, bl.saida)).then(({ medir }) => R.avaliarOrdem(ps, fab, { saida: bl.saida, veiculo: bl.veiculo, medir })).catch(() => null) : null;
  const eta = Object.fromEntries((est?.etas || []).map((e) => [e.id, e]));
  const num = { [bl.id]: bl.numDia };
  return {
    id: bl.id, numero: `R${R.numRota(bl)}`, dia: iso(bl.data), status: BL_OUT[bl.status] || bl.status.toLowerCase(),
    motorista: { id: bl.motoristaId, nome: bl.motoristaNome, telefone: bl.telefone }, veiculo: bl.veiculo.toLowerCase(),
    saida: bl.saida, retorno_previsto: est?.retorno || null, retorno_em: bl.retornoEm, km_estimado: bl.distanciaKm ?? est?.km ?? null, km_rodados: R.kmDaRota(bl, ps),
    atraso_previsto_min: est ? Math.round(est.atraso) : null, links_maps: bl.links || [], despachada_em: bl.despachadoEm, criada_por: bl.criadoPorNome,
    paradas: ps.map((d, i) => ({ ordem: d.ordem ?? i + 1, chegada_prevista: eta[d.id]?.chegada || null, saida_prevista: eta[d.id]?.saida || null, atraso_min: eta[d.id]?.atrasoMin ?? null, ...demandaSaida(d, num) })),
  };
}
export async function listarRotas(_ctx, sp) {
  const ruins = [...sp.keys()].filter((k) => !["data_inicio", "data_fim", "data", "status"].includes(k));
  if (ruins.length) falha(400, `Filtro não reconhecido: ${ruins.join(", ")}. Use data (ou data_inicio e data_fim) e status.`);
  const { de, ate } = sp.get("data_inicio") || sp.get("data_fim") || sp.get("data") ? periodoDatas(sp, { padrao: 0 }) : { de: hojeSP(), ate: hojeSP() };
  const BL_IN = Object.fromEntries(Object.entries(BL_OUT).map(([k, v]) => [v, k]));
  const sts = !sp.get("status") ? ["MONTAGEM", "EM_EXECUCAO", "CONCLUIDO"] : sp.get("status") === "todas" ? Object.keys(BL_OUT)
    : sp.get("status").split(",").map((x) => BL_IN[x.trim()] || falha(400, `status inválido: ${x}. Use ${Object.values(BL_OUT).join(", ")} ou todas.`));
  await R.numerarRotas().catch(() => null);
  const bs = await prisma.rotaBloco.findMany({ where: { data: { gte: dUTC(de), lte: dUTC(ate) }, status: { in: sts } }, orderBy: [{ data: "asc" }, { numDia: "asc" }, { id: "asc" }] });
  const ds = bs.length ? await prisma.rotaDemanda.findMany({ where: { blocoId: { in: bs.map((b) => b.id) } } }) : [];
  const fab = await R.fabrica();
  return { data_inicio: de, data_fim: ate, total: bs.length, rotas: await Promise.all(bs.map((b) => rotaSaida(b, ds, fab))) };
}

// igual ao botão "Montar rota": calcula a melhor ordem e salva a rota em montagem (não despacha ao motorista)
export async function montarRota(ctx, b) {
  const { u } = ctx;
  exigeMontar(u, "montar rota");
  const ruins = Object.keys(b).filter((k) => !["dia", "ids", "motorista", "veiculo", "saida", "ordem", "duracoes", "salvar", "rota_id"].includes(k));
  if (ruins.length) falha(400, `Campo não reconhecido: ${ruins.join(", ")}.`);
  if (!dataOk(b.dia)) falha(400, "Informe o dia no formato AAAA-MM-DD (dia).");
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 40 || b.ids.some((i) => !Number.isInteger(i))) falha(400, "ids: lista com 1 a 40 ids de demanda.");
  if (new Set(b.ids).size !== b.ids.length) falha(400, "ids: id repetido.");
  if (!vazio(b.saida) && !horaOk(b.saida)) falha(400, "saida inválida. Use HH:MM.");
  const modo = vazio(b.ordem) ? "otimizar" : semAc(b.ordem).toLowerCase();
  if (!["otimizar", "manter"].includes(modo)) falha(400, 'ordem: "otimizar" (padrão, igual à tela) ou "manter" (a ordem de ids).');
  const salvar = b.salvar === undefined ? true : typeof b.salvar === "boolean" ? b.salvar : falha(400, "salvar deve ser true ou false.");
  const rotaId = b.rota_id == null ? null : Number.isInteger(b.rota_id) ? b.rota_id : falha(400, "rota_id deve ser um número.");
  const ds = await prisma.rotaDemanda.findMany({ where: { id: { in: b.ids } } });
  const falt = b.ids.filter((i) => !ds.some((d) => d.id === i)); if (falt.length) falha(404, `Demanda não encontrada: #${falt.join(", #")}.`);
  const por = Object.fromEntries(ds.map((d) => [d.id, d]));
  const outroDia = ds.filter((d) => iso(d.data) !== b.dia); if (outroDia.length) falha(400, `Demanda de outro dia: #${outroDia.map((d) => d.id).join(", #")}. Mude o dia dela antes (PATCH dia).`);
  const prob = (f, m) => { const l = ds.filter(f); if (l.length) falha(409, `${m}: #${l.map((d) => d.id).join(", #")}.`); };
  prob((d) => d.objetivo === "RETORNO", "Retorno à fábrica não entra pela API");
  prob((d) => d.frete, "Demanda de frete é contratada à parte e não entra na rota");
  prob((d) => ["EM_EXECUCAO", "CONCLUIDA", "CANCELADA"].includes(d.status) || (d.blocoId && d.blocoId !== rotaId), "Já está em outra rota, concluída ou cancelada");
  prob((d) => d.pendente && !(rotaId && d.blocoId === rotaId), "Demanda estimada precisa ser confirmada na tela antes de entrar na rota");
  let bl = null;
  if (rotaId) { bl = await prisma.rotaBloco.findUnique({ where: { id: rotaId } }); if (!bl) falha(404, "Rota não encontrada."); if (bl.status !== "MONTAGEM") falha(409, "Rota já despachada: não dá para remontar."); if (iso(bl.data) !== b.dia) falha(400, "A rota é de outro dia."); }
  // padrões da tela: motorista das demandas ou o padrão; veículo das demandas ou carro; saída 08:00 (hoje: a próxima meia hora)
  const mots = await R.motoristas();
  const mot = !vazio(b.motorista) ? await motoristaDe(b.motorista) : mots.find((m) => m.id === (bl?.motoristaId || ds.find((d) => d.motoristaId)?.motoristaId)) || mots.find((m) => m.padrao);
  if (salvar && !mot) falha(400, "Informe o motorista (motorista: id ou nome).", { opcoes: mots.map((m) => ({ id: m.id, nome: m.nome })) });
  const veic = vazio(b.veiculo) ? bl?.veiculo || ds.find((d) => d.veiculo)?.veiculo || "CARRO" : semAc(b.veiculo);
  if (!R.VEICULOS.includes(veic)) falha(400, `veiculo inválido${/CAMINH/.test(veic) ? " (a Rota do ERP não tem caminhão)" : ""}. Use carro ou moto.`);
  const agora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const saida = b.saida || bl?.saida || (b.dia === hojeSP() ? `${String(Math.max(8, agora.getHours() + (agora.getMinutes() > 30 ? 1 : 0))).padStart(2, "0")}:${agora.getMinutes() > 30 ? "00" : "30"}` : "08:00");
  const tempos = {};
  if (b.duracoes !== undefined) {
    if (!b.duracoes || typeof b.duracoes !== "object" || Array.isArray(b.duracoes)) falha(400, 'duracoes: objeto {"id": minutos}.');
    for (const [k, v] of Object.entries(b.duracoes)) { if (!por[Number(k)]) falha(400, `duracoes: #${k} não está em ids.`); if (!(Number.isInteger(v) && v >= 0 && v <= 600)) falha(400, `duracoes.${k}: inteiro de 0 a 600.`); tempos[k] = v; }
  }
  const seq = b.ids.map((i) => (tempos[i] != null ? { ...por[i], tempoLocal: tempos[i] } : por[i]));
  const fab = await R.fabrica();
  const { medir, porRuas, erro } = await R.medidorRuas([fab, ...seq], veic, R.quandoSai(b.dia, saida));
  const av = modo === "otimizar" ? R.otimizar(seq, fab, { saida, veiculo: veic, medir }) : R.avaliarOrdem(seq, fab, { saida, veiculo: veic, medir });
  const calculo = { ordem: av.ordem, km_estimado: av.km, saida, retorno_previsto: av.retorno, atraso_previsto_min: Math.round(av.atraso), por_ruas: !!porRuas, ...(erro ? { aviso_ruas: erro } : {}),
    paradas: av.etas.map((e, i) => ({ ordem: i + 1, id: e.id, chegada: e.chegada, saida: e.saida, atraso_min: e.atrasoMin, janela: e.janela })) };
  if (!salvar) return { salva: false, calculo };
  const r = deLib(await R.salvarBloco({ id: rotaId, ordem: av.ordem, motoristaId: mot.id, veiculo: veic, saida, tempos: Object.fromEntries(seq.map((d) => [d.id, d.tempoLocal ?? 15])) }, u), 400);
  await R.numerarRotas().catch(() => null);
  await auditar(ctx, "MONTOU", { blocoId: r.bloco.id, detalhe: { ids: av.ordem, motorista: mot.id, veiculo: veic, saida, ordem: modo } });
  const n = await prisma.rotaBloco.findUnique({ where: { id: r.bloco.id } });
  const avisos = mots.find((m) => m.id === mot.id)?.emRota && mots.find((m) => m.id === mot.id).emRota !== n.id ? [`${mot.nome} está numa rota em andamento: só dá para despachar esta quando ele voltar.`] : [];
  return { status: rotaId ? 200 : 201, salva: true, rota: await rotaSaida(n, await prisma.rotaDemanda.findMany({ where: { blocoId: n.id } }), fab), calculo,
    mensagem: "Rota salva em montagem, como no botão Salvar da tela. Para mandar ao motorista, use Despachar na tela de Rotas.", ...(avisos.length ? { avisos } : {}) };
}

// documentação mostrada em Dados → Integrações → Rotas
export const ENDPOINTS = [
  { metodo: "GET", caminho: "/api/rotas/demandas", query: "?data_inicio=2026-12-21&data_fim=2026-12-31&periodo=manha&status=aberta", desc: "Lista as demandas de rota. status: aberta, em_rota, em_execucao, concluida, cancelada, todas (padrão: todas menos canceladas). Sem datas: hoje até +30 dias" },
  { metodo: "GET", caminho: "/api/rotas/demandas/{id}", desc: "Detalhe de uma demanda" },
  { metodo: "POST", caminho: "/api/rotas/demandas", desc: "Cria uma demanda, como o formulário da tela. Com client_request_id, repetir o envio não duplica",
    corpo: { tipo: "entrega", destinatario: "Confecção Silva", titulo: "Levar NF 1234", dia: "2026-12-22", horario: { tipo: "janela", de: "09:00", ate: "11:00" }, duracao_min: 20, motorista: "Antonio", veiculo: "carro", endereco: "Rua X, 100, Contagem MG", contato: "Ana", telefone: "31999990000", observacao: "Portão azul", client_request_id: "muse-0001" } },
  { metodo: "PATCH", caminho: "/api/rotas/demandas/{id}", desc: "Edita só os campos enviados. status: concluida (concluir) ou aberta (reabrir uma concluída)", corpo: { periodo: "tarde", observacao: "Ligar antes" } },
  { metodo: "DELETE", caminho: "/api/rotas/demandas/{id}", desc: "Cancela a demanda (como o botão Cancelar): sai do calendário e da rota, o registro fica. Em rota em andamento, o motorista é avisado" },
  { metodo: "GET", caminho: "/api/rotas", query: "?data=2026-12-22", desc: "Rotas montadas do dia (ou data_inicio e data_fim), com paradas na ordem, km estimado, saída, retorno previsto e status" },
  { metodo: "POST", caminho: "/api/rotas/montar", desc: "Igual ao botão Montar rota: calcula a melhor ordem e salva a rota em montagem. Não despacha. salvar: false só calcula", corpo: { dia: "2026-12-22", ids: [101, 102, 103], motorista: "Antonio", veiculo: "carro", saida: "08:30" } },
];
export const CAMPOS_DOC = [
  ["tipo", "entrega, coleta, coleta_entrega ou compra (obrigatório ao criar)"], ["destinatario", "quem recebe / onde é (obrigatório)"], ["titulo", "o que fazer lá (obrigatório)"],
  ["dia", "AAAA-MM-DD (obrigatório)"], ["periodo", "manha ou tarde (atalho de horario)"], ["horario", '{"tipo": qualquer | manha | tarde | fixo (hora) | ate (ate) | apos (de) | janela (de, ate)}. Sem informar: qualquer'],
  ["duracao_min", "minutos no local (padrão 15)"], ["motorista", "id ou nome; sem informar, o motorista padrão"], ["veiculo", "carro ou moto"],
  ["endereco", "obrigatório; o ERP localiza no mapa"], ["latitude / longitude", "pino exato do mapa (as duas juntas)"], ["contato / telefone", "texto"], ["observacao", "texto"],
  ["urgente", "true ou false"], ["frete", '{"tipo": transportadora | fretebras | uber_carro | uber_moto, "valor_max": 350.5, "volumes": 3} — contratado à parte, não entra em rota própria. Fretebras exige valor_max e volumes; transportadora abre a cotação no ADM. null tira o frete'], ["estimada", "true: só entra numa rota depois de confirmada na tela"], ["pendencia", "o que falta confirmar (texto, até 120); com texto, a demanda fica estimada; null ou \"\" limpa"],
];
