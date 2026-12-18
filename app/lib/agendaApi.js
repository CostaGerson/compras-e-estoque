// API REST da agenda (/api/agenda/tarefas) para agentes externos (ex.: Muse).
//   Só traduz os campos: criar, editar, concluir, reabrir e apagar são as funções de lib/tarefas.js (as mesmas da tela e do conector do Claude).
//   Token individual no cabeçalho x-api-key; alcança as tarefas do dono: em que é responsável, que ele criou, e os convites dele (só leitura).
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import * as L from "@/lib/tarefas";
import { normalizarRegra, datasDaSerie, descreverRecorrencia } from "@/lib/recorrencia";

const MAX_DIAS = 366;
const semAc = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somaDia = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dataOk = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`)) && somaDia(s, 0) === s;
const horaOk = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const vazio = (v) => v === null || v === "";
const tem = (b, k) => b[k] !== undefined;

// erro com código HTTP: vira { error, ...extra }
export class ErroApi extends Error { constructor(status, msg, extra = {}) { super(msg); this.status = status; this.extra = extra; } }
const falha = (status, msg, extra) => { throw new ErroApi(status, msg, extra); };

// ---------- tokens ----------
const hashDe = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
export async function gerarToken(usuarioId, nome) {
  const token = `agd_${crypto.randomBytes(32).toString("base64url")}`;
  const t = await prisma.agendaToken.create({ data: { usuarioId, nome: String(nome || "").trim().slice(0, 60) || "Agente externo", hash: hashDe(token), final: token.slice(-4) } });
  return { token, id: t.id };
}
export async function listarTokens(usuarioId) {
  const l = await prisma.agendaToken.findMany({ where: { usuarioId, revogadoEm: null }, orderBy: { id: "desc" } });
  return l.map((t) => ({ id: t.id, nome: t.nome, mascara: `agd_${"•".repeat(16)}${t.final}`, criadoEm: t.criadoEm, usadoEm: t.usadoEm }));
}
export async function revogarToken(id, usuarioId) {
  const r = await prisma.agendaToken.updateMany({ where: { id: Number(id) || 0, usuarioId, revogadoEm: null }, data: { revogadoEm: new Date() } });
  return r.count > 0;
}
export async function ultimasAcoes(usuarioId) {
  return prisma.agendaApiLog.findMany({ where: { usuarioId }, orderBy: { id: "desc" }, take: 20, select: { id: true, acao: true, tarefaId: true, tokenNome: true, em: true } });
}
async function autenticar(req) {
  const k = String(req.headers.get("x-api-key") || "").trim();
  const t = k.length >= 20 ? await prisma.agendaToken.findUnique({ where: { hash: hashDe(k) } }) : null;
  const u = t && !t.revogadoEm ? await L.usuarioAtivo(t.usuarioId) : null;
  if (!u) falha(401, "Token inválido, revogado ou ausente. Envie o token da agenda no cabeçalho x-api-key.");
  if (!t.usadoEm || Date.now() - t.usadoEm.getTime() > 60e3) await prisma.agendaToken.update({ where: { id: t.id }, data: { usadoEm: new Date() } }).catch(() => null);
  return { u, t };
}
const auditar = ({ u, t }, acao, tarefaId, detalhe) => prisma.agendaApiLog.create({ data: { usuarioId: u.id, tokenId: t.id, tokenNome: t.nome, acao, tarefaId: tarefaId || null, ...(detalhe ? { detalhe } : {}) } })
  .catch((e) => console.error("[agenda/api] auditoria:", acao, tarefaId, e.message));

// autentica, roda e devolve JSON com o código certo
export async function responder(req, fn) {
  try {
    const ctx = await autenticar(req);
    const { status = 200, ...corpo } = await fn(ctx);
    return Response.json(corpo, { status });
  } catch (e) {
    if (e instanceof ErroApi) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
    if (e?.code === "P2002") return Response.json({ error: "Já existe uma ocorrência desta tarefa recorrente nesta data." }, { status: 409 });
    console.error("[agenda/api]", e);
    return Response.json({ error: "Erro interno ao processar a tarefa." }, { status: 500 });
  }
}
export async function corpoJson(req) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) falha(400, "Envie um objeto JSON no corpo da requisição.");
  return b;
}

// ---------- recorrência ----------
const REC_IN = { nao_repete: "NENHUMA", dias_uteis: "DIARIA", semanal: "SEMANAL", quinzenal: "QUINZENAL", mensal: "MENSAL_DIA", anual: "ANUAL" };
const REC_OUT = { DIARIA: "dias_uteis", SEMANAL: "semanal", QUINZENAL: "quinzenal", MENSAL_DIA: "mensal", MENSAL_NTH: "mensal_dia_semana", ANUAL: "anual" };

// ---------- saída ----------
function saida(t, P = {}) {
  const r = t.recorrencia;
  return {
    id: t.id, titulo: t.titulo, descricao: t.descricao || null,
    status: t.status === "CONCLUIDA" ? "concluida" : "pendente", em_andamento: t.status === "EM_ANDAMENTO",
    tipo: t.natureza === "PESSOAL" ? "pessoal" : "funcional", urgente: t.tipo === "URGENTE", setor: t.setor,
    data: t.prazo, data_inicio: t.inicio || null, hora: t.hora, hora_fim: t.horaFim, periodo: t.periodo ? t.periodo.toLowerCase() : null,
    recorrencia: r ? { tipo: REC_OUT[r.tipo] || r.tipo, repetir_ate: r.ate || null, so_dias_uteis: !!r.uteis, texto: t.recorrenciaTexto || descreverRecorrencia(r), serie_id: t.serieId } : null,
    responsavel: { id: t.responsavelId, nome: t.responsavelNome }, criado_por: { id: t.criadoPorId, nome: t.criadoPorNome },
    projeto: t.projetoId ? { id: t.projetoId, nome: P[t.projetoId] || null } : null,
    lembrete_min: t.lembreteMin, retorno: t.retorno || null, concluida_em: t.concluidaEm, concluida_por: t.concluidaPorNome || null, criada_em: t.createdAt,
  };
}
async function nomesProjetos(l) {
  const ids = [...new Set(l.map((t) => t.projetoId).filter(Boolean))];
  return ids.length ? Object.fromEntries((await prisma.tarefaProjeto.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } })).map((p) => [p.id, p.nome])) : {};
}
async function completa(id, u) {
  const t = await L.detalhe(id, u);
  return t ? saida(t, await nomesProjetos([t])) : { id };
}

// ---------- entrada ----------
const CAMPOS = ["titulo", "descricao", "tipo", "urgente", "setor", "data", "hora", "hora_fim", "periodo", "recorrencia", "repetir_ate", "so_dias_uteis", "responsavel", "projeto", "lembrete_min"];
const SEM_SUPORTE = { etiquetas: "a agenda do ERP não tem etiquetas", notificar_email: "a agenda do ERP não tem aviso de tarefa por e-mail (o lembrete vai para o celular)" };
function avisosDe(b, extras) {
  const out = [];
  for (const k of Object.keys(b)) {
    if (CAMPOS.includes(k) || extras.includes(k)) continue;
    const v = b[k];
    if (SEM_SUPORTE[k] && (v === null || v === false || (Array.isArray(v) && !v.length))) continue;
    out.push(`Campo "${k}" ignorado: ${SEM_SUPORTE[k] || "não existe nesta API"}.`);
  }
  return out;
}
// responsável e projeto: pelo id ou pelo nome
function achar(lista, v, rotulo) {
  const ops = (l) => ({ opcoes: l.slice(0, 50).map((x) => ({ id: x.id, nome: x.nome })) });
  if (typeof v === "number" || /^\d+$/.test(String(v))) return lista.find((x) => x.id === Number(v)) || falha(400, `${rotulo} não encontrado.`, ops(lista));
  const n = semAc(v);
  const exato = lista.filter((x) => semAc(x.nome) === n);
  const l = exato.length ? exato : n ? lista.filter((x) => n.split(" ").every((p) => semAc(x.nome).split(" ").includes(p))) : [];
  if (l.length === 1) return l[0];
  return l.length ? falha(400, `Mais de um ${rotulo.toLowerCase()} com esse nome: envie o id.`, ops(l)) : falha(400, `${rotulo} não encontrado.`, ops(lista));
}

// corpo da API → campos de lib/tarefas. `x` = tarefa atual (null na criação)
async function entrada(b, u, x) {
  const t = {};
  if (!x || tem(b, "titulo")) { if (typeof b.titulo !== "string" || !b.titulo.trim()) falha(400, "Informe o título da tarefa (titulo)."); t.titulo = b.titulo; }
  if (tem(b, "descricao")) { if (b.descricao !== null && typeof b.descricao !== "string") falha(400, "descricao deve ser texto."); t.descricao = b.descricao || ""; }
  if (!x || tem(b, "data")) { if (!dataOk(b.data)) falha(400, "Informe a data no formato AAAA-MM-DD (data)."); t.prazo = b.data; }
  if (tem(b, "setor")) { const s = semAc(b.setor); if (!L.SETORES_TAREFA.some(([k]) => k === s)) falha(400, `setor inválido. Use: ${L.SETORES_TAREFA.map(([k]) => k).join(", ")}.`); t.setor = s; }
  if (tem(b, "urgente")) { if (typeof b.urgente !== "boolean") falha(400, "urgente deve ser true ou false."); t.tipo = b.urgente ? "URGENTE" : "PADRAO"; }
  if (tem(b, "periodo")) {
    const p = vazio(b.periodo) ? null : semAc(b.periodo);
    if (p && !["MANHA", "TARDE"].includes(p)) falha(400, "periodo inválido. Use manha ou tarde.");
    if (p && !vazio(b.hora) && tem(b, "hora")) falha(400, "Envie hora ou periodo, não os dois.");
    t.periodo = p; if (p) t.hora = null;   // período é para tarefa sem horário
  }
  for (const [k, c] of [["hora", "hora"], ["hora_fim", "horaFim"]]) if (tem(b, k) && !(k === "hora" && t.periodo)) {
    if (!vazio(b[k]) && !horaOk(b[k])) falha(400, `${k} inválida. Use HH:MM.`);
    t[c] = b[k] || null;
  }
  { const h = t.hora !== undefined ? t.hora : x?.hora, f = t.horaFim;
    if (f && !h) falha(400, "hora_fim precisa de hora."); if (f && f <= h) falha(400, "hora_fim deve ser depois de hora."); }
  if (tem(b, "lembrete_min")) {
    if (b.lembrete_min !== null && !(Number.isInteger(b.lembrete_min) && b.lembrete_min >= 0 && b.lembrete_min <= 10080)) falha(400, "lembrete_min deve ser um número inteiro de 0 a 10080, ou null para não avisar.");
    t.lembreteMin = b.lembrete_min;
  }

  // responsável, tipo e projeto
  let resp = null;
  if (tem(b, "responsavel") && !vazio(b.responsavel)) resp = achar(await L.usuariosParaTarefa(), b.responsavel, "Responsável");
  else if (tem(b, "responsavel") && x) falha(400, "A tarefa precisa de um responsável.");
  else if (!x) resp = (await L.usuariosParaTarefa()).find((p) => p.id === u.id);
  if (resp) { t.responsavelId = resp.id; if (!x && !t.setor) t.setor = resp.setorTarefa; }
  const respId = resp?.id ?? x?.responsavelId, criador = x?.criadoPorId ?? u.id;
  let nat = null;
  if (tem(b, "tipo")) { nat = semAc(b.tipo); if (!["PESSOAL", "FUNCIONAL"].includes(nat)) falha(400, "tipo inválido. Use pessoal ou funcional."); }
  if (nat === "PESSOAL" && respId !== criador) falha(400, "Tarefa para outra pessoa é sempre funcional.");
  let proj = null;
  if (tem(b, "projeto")) {
    if (vazio(b.projeto)) t.projetoId = null;
    else { proj = achar(await L.listarProjetos(u), b.projeto, "Projeto"); t.projetoId = proj.id; }
  }
  if (proj) {
    const atual = nat || (x ? x.natureza : proj.natureza);
    if (proj.natureza !== atual) falha(400, `O projeto ${proj.nome} é ${proj.natureza.toLowerCase()}: a tarefa precisa ser do mesmo tipo.`);
    if (proj.natureza === "PESSOAL" && respId !== criador) falha(400, "Tarefa para outra pessoa não entra em projeto pessoal.");
    if (!x) nat = atual;
  }
  if (nat || !x) { t.natureza = nat || "FUNCIONAL"; t.publica = t.natureza !== "PESSOAL"; }
  if (x && nat && nat !== x.natureza && !tem(b, "projeto") && x.projetoId) t.projetoId = null;   // como na tela: trocar o tipo tira do projeto

  // recorrência
  if (tem(b, "recorrencia") || tem(b, "repetir_ate") || tem(b, "so_dias_uteis")) {
    const o = b.recorrencia && typeof b.recorrencia === "object" ? b.recorrencia : { ...(tem(b, "recorrencia") ? { tipo: b.recorrencia ?? "nao_repete" } : {}) };
    const ate = b.repetir_ate !== undefined ? b.repetir_ate : o.repetir_ate, uteis = b.so_dias_uteis !== undefined ? b.so_dias_uteis : o.so_dias_uteis;
    const atual = x?.serieId ? (await prisma.tarefa.findUnique({ where: { id: x.serieId }, select: { recorrencia: true, status: true } })) : null;
    const regraAtual = atual && atual.status !== "CANCELADA" ? atual.recorrencia : null;
    let tipo = regraAtual?.tipo || "NENHUMA";
    if (o.tipo !== undefined) {
      const k = semAc(o.tipo).toLowerCase().replace(/[\s-]+/g, "_");
      tipo = REC_IN[k] || (REC_OUT[regraAtual?.tipo] === k ? regraAtual.tipo : null) || falha(400, `recorrencia inválida. Use: ${Object.keys(REC_IN).join(", ")}.`);
    }
    if (ate !== undefined && !vazio(ate) && !dataOk(ate)) falha(400, "repetir_ate deve ser AAAA-MM-DD.");
    if (uteis !== undefined && typeof uteis !== "boolean") falha(400, "so_dias_uteis deve ser true ou false.");
    const prazo = t.prazo || x?.prazo?.toISOString().slice(0, 10);
    if (tipo === "NENHUMA") { if (ate) falha(400, "repetir_ate só vale com recorrencia."); t.recorrencia = null; }
    else {
      const base = regraAtual?.tipo === tipo ? regraAtual : { tipo, ...(regraAtual?.ate ? { ate: regraAtual.ate } : {}) };
      const r = { ...base, ...(ate !== undefined ? { ate: ate || undefined } : {}), ...(uteis !== undefined ? { uteis } : {}) };
      if (r.ate && r.ate < prazo) falha(400, "repetir_ate não pode ser antes da data da tarefa.");
      if (!x && prazo > somaDia(hojeSP(), MAX_DIAS)) falha(400, `Tarefa recorrente: a primeira data pode ser no máximo ${MAX_DIAS} dias à frente.`);
      t.recorrencia = normalizarRegra(r, prazo);
      if (!x && !datasDaSerie(t.recorrencia, prazo, prazo, somaDia(prazo, 400)).length) falha(400, "Com essa data e repetir_ate, a recorrência não gera nenhuma tarefa.");
    }
  }
  return t;
}

// ---------- operações ----------
export async function listarTarefas({ u }, sp) {
  const de = sp.get("de") || null, ate = sp.get("ate") || null, status = sp.get("status") || "pendentes";
  if ((de && !dataOk(de)) || (ate && !dataOk(ate))) falha(400, "Use datas no formato AAAA-MM-DD em de e ate.");
  if (de && ate && de > ate) falha(400, "de não pode ser depois de ate.");
  if (ate && ate > somaDia(hojeSP(), MAX_DIAS)) falha(400, `ate pode ser no máximo ${MAX_DIAS} dias à frente.`);
  if (!["pendentes", "concluidas", "todas"].includes(status)) falha(400, "status inválido. Use pendentes, concluidas ou todas.");
  const f = { de, ate, incluirConcluidas: status !== "pendentes" };
  const l = [...await L.listar(u, { ...f, escopo: "minhas" }), ...await L.listar(u, { ...f, escopo: "criadas" })];
  const vistos = new Set();
  const r = l.filter((t) => !vistos.has(t.id) && vistos.add(t.id) && !(t.colaboracao?.origemId && t.responsavelId !== u.id) && (status !== "concluidas" || t.status === "CONCLUIDA"))
    .sort((a, b) => a.prazo.localeCompare(b.prazo) || String(a.hora || "99").localeCompare(String(b.hora || "99")) || a.id - b.id);
  const P = await nomesProjetos(r);
  return { total: r.length, tarefas: r.map((t) => saida(t, P)) };
}

export async function criarTarefa(ctx, b) {
  const { u } = ctx;
  const avisos = avisosDe(b, ["client_request_id"]);
  const crid = tem(b, "client_request_id") && !vazio(b.client_request_id) ? b.client_request_id : null;
  if (crid !== null && (typeof crid !== "string" || crid.length > 200)) falha(400, "client_request_id deve ser um texto de até 200 caracteres.");
  const ja = async () => {
    const p = await prisma.agendaApiPedido.findUnique({ where: { usuarioId_clientRequestId: { usuarioId: u.id, clientRequestId: crid } } });
    if (!p) return null;
    if (!p.tarefaId) falha(409, "Uma criação com este client_request_id ainda está em andamento. Confira a lista de tarefas antes de tentar com outro.");
    return { status: 200, duplicada: true, tarefa: await completa(p.tarefaId, u) };
  };
  if (crid) { const r = await ja(); if (r) return r; }
  const t = await entrada(b, u, null);
  let pedido = null;
  if (crid) {
    try { pedido = await prisma.agendaApiPedido.create({ data: { usuarioId: u.id, clientRequestId: crid } }); }
    catch (e) { if (e?.code !== "P2002") throw e; const r = await ja(); if (r) return r; throw e; }
  }
  // só libera o client_request_id quando se sabe que nada foi criado; erro no meio deixa reservado para não duplicar
  const r = await L.criar(t, u);
  if (r.error) { if (pedido) await prisma.agendaApiPedido.delete({ where: { id: pedido.id } }); falha(400, r.error); }
  let nova = r.tarefa;
  if (!nova && t.recorrencia) {   // 1ª data além do horizonte das rotinas (60 dias): gera até ela
    const serie = await prisma.tarefa.findFirst({ where: { modelo: true, criadoPorId: u.id, titulo: t.titulo.trim().toUpperCase().slice(0, 200), prazo: new Date(`${t.prazo}T00:00:00Z`) }, orderBy: { id: "desc" } });
    if (serie) {
      await L.gerarOcorrencias(datasDaSerie(t.recorrencia, t.prazo, t.prazo, somaDia(t.prazo, 400))[0]);
      nova = await prisma.tarefa.findFirst({ where: { serieId: serie.id }, orderBy: { prazo: "asc" } });
    }
  }
  if (!nova) throw new Error("tarefa criada sem ocorrência");
  if (pedido) await prisma.agendaApiPedido.update({ where: { id: pedido.id }, data: { tarefaId: nova.id } });
  await auditar(ctx, "CRIOU", nova.id, { campos: Object.keys(b).filter((k) => CAMPOS.includes(k)), ...(crid ? { client_request_id: crid } : {}) });
  return { status: 201, tarefa: await completa(nova.id, u), ...(avisos.length ? { avisos } : {}) };
}

async function minha(id, u) {
  const n = /^\d{1,9}$/.test(String(id)) ? Number(id) : 0;
  const x = n ? await prisma.tarefa.findUnique({ where: { id: n } }) : null;
  if (!x || x.modelo || x.status === "CANCELADA" || x.excluidaEm || !(x.responsavelId === u.id || x.criadoPorId === u.id)) falha(404, "Tarefa não encontrada.");
  return x;
}

export async function alterarTarefa(ctx, id, b) {
  const { u } = ctx;
  const x = await minha(id, u);
  const avisos = avisosDe(b, ["status", "retorno"]);
  const campos = CAMPOS.filter((k) => tem(b, k));
  const st = tem(b, "status") ? { CONCLUIDA: "CONCLUIDA", PENDENTE: "PENDENTE" }[semAc(b.status)] || falha(400, "status inválido. Use concluida ou pendente.") : null;
  if (tem(b, "retorno") && (st !== "CONCLUIDA" || (b.retorno !== null && typeof b.retorno !== "string"))) falha(400, "retorno é um texto e só vale junto com status concluida.");
  if (!campos.length && !st) falha(400, "Nada para alterar.", avisos.length ? { avisos } : {});
  if (campos.length) {
    const t = await entrada(b, u, x);
    const r = await L.editar(x.id, t, u);
    if (r.error) falha(/^Só quem|permissão/i.test(r.error) ? 403 : 400, r.error);
    await auditar(ctx, "EDITOU", x.id, { campos });
    if (t.projetoId && r.tarefa?.projetoId !== t.projetoId) avisos.push("A tarefa ficou sem projeto: quem criou não tem acesso a ele.");
  }
  const mudaStatus = st && (st === "CONCLUIDA") !== (x.status === "CONCLUIDA");
  if (mudaStatus) {
    const r = st === "CONCLUIDA" ? await L.concluir(x.id, b.retorno, u) : await L.reabrir(x.id, u);
    if (r.error) falha(/permissão|não encontrada/i.test(r.error) ? 403 : 409, r.error, campos.length ? { aviso: "Os outros campos foram salvos; só o status não mudou.", tarefa: await completa(x.id, u) } : {});
    await auditar(ctx, st === "CONCLUIDA" ? "CONCLUIU" : "REABRIU", x.id);
  }
  const tarefa = await completa(x.id, u);
  if (!tarefa.titulo) avisos.push("A tarefa passou para outra pessoa e saiu da sua agenda.");
  return { tarefa, ...(avisos.length ? { avisos } : {}) };
}

export async function apagarTarefa(ctx, id, sp) {
  const x = await minha(id, ctx.u);
  const seguintes = ["1", "true"].includes(sp.get("seguintes") || "");
  if (seguintes && !x.serieId) falha(400, "seguintes só vale para tarefa recorrente.");
  const r = await L.excluir(x.id, ctx.u, { seguintes });
  if (r.error) falha(403, r.error);
  await auditar(ctx, "APAGOU", x.id, { seguintes });
  return { ok: true, id: x.id, apagadas_as_seguintes: seguintes, mensagem: `Tarefa na lixeira do ERP: dá para restaurar por ${L.DIAS_LIXEIRA} dias.` };
}

// documentação mostrada em Dados → Integrações → Agenda
export const ENDPOINTS = [
  { metodo: "GET", caminho: "/api/agenda/tarefas", query: "?de=2026-12-01&ate=2026-12-31&status=pendentes", desc: "Lista as tarefas do dono do token. status: pendentes (padrão), concluidas ou todas" },
  { metodo: "POST", caminho: "/api/agenda/tarefas", desc: "Cria uma tarefa. Com client_request_id, repetir o envio não duplica", corpo: { titulo: "Ligar para o fornecedor", data: "2026-12-21", hora: "09:30", tipo: "funcional", lembrete_min: 30, client_request_id: "pedido-001" } },
  { metodo: "PATCH", caminho: "/api/agenda/tarefas/{id}", desc: "Edita só os campos enviados e/ou muda o status (concluida ou pendente)", corpo: { status: "concluida", retorno: "Feito por telefone" } },
  { metodo: "DELETE", caminho: "/api/agenda/tarefas/{id}", desc: "Manda a tarefa para a lixeira (30 dias). Só quem criou apaga. ?seguintes=1 apaga também as próximas da recorrência" },
];
export const CAMPOS_DOC = [
  ["titulo", "obrigatório ao criar. Numa recorrente, mudar o título leva os dados para toda a série em aberto"], ["data", "AAAA-MM-DD, obrigatória ao criar"], ["descricao", "texto"], ["tipo", "funcional (padrão) ou pessoal"],
  ["hora / hora_fim", "HH:MM, opcional"], ["periodo", "manha ou tarde, para tarefa sem hora"], ["recorrencia", "nao_repete, dias_uteis, semanal, quinzenal, mensal ou anual"],
  ["repetir_ate", "AAAA-MM-DD"], ["so_dias_uteis", "true: pula fim de semana e feriado"], ["responsavel", "id ou nome; sem informar, o dono do token"], ["projeto", "id ou nome"],
  ["lembrete_min", "minutos antes (padrão 30; null = sem aviso); vale para tarefa com hora"], ["urgente", "true ou false"], ["setor", "opcional: GESTAO, COMERCIAL, FINANCEIRO, PRODUCAO, RH ou LOGISTICA"],
];
