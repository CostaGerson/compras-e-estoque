// v169 — Tarefas: demandas entre setores, recorrência, subtarefas, arquivos, dependências, play/stop e status das pessoas
import { limparLocal } from "@/lib/tarefaLocal";   // v1043
import { prisma } from "@/lib/prisma";
import { ehMaster, setorTarefaDe, SETORES_TAREFA, NOME_SETOR_TAREFA } from "@/lib/acesso";
import { enviarEmail, emailDisponivel } from "@/lib/email";
import { normalizarRegra, datasDaSerie, descreverRecorrencia, proximoDiaUtil } from "@/lib/recorrencia";
// v283 — recorrência editável (marcar/alterar/tirar na edição), opção "só dias úteis" e série com erro não trava as demais

const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d || "").slice(0, 10));
const dUTC = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);
const somaDia = (s, n) => iso(new Date(dUTC(s).getTime() + n * 86400000));
const nome = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
export const HORIZONTE_DIAS = 60;                       // séries geram ocorrências até 60 dias à frente
export const EXPEDIENTE = { dias: [1, 2, 3, 4, 5], ini: "07:00", fim: "18:00" };   // fora disso a pessoa fica "inativo"
const SEL_U = { id: true, nome: true, sobrenome: true, email: true, setor: true, isMaster: true, ativo: true, diretoria: true, fotoBase64: true, statusManual: true, statusDesde: true, pessoaId: true };
// v782 — gestor vê todas as tarefas dos liderados (Usuario.gestorId), inclusive criação de layout e as que outros designaram
export async function lideradosDe(uid) {
  await garantirGestorInicial();
  return (await prisma.usuario.findMany({ where: { gestorId: Number(uid) || 0, ativo: true }, select: { id: true } }).catch(() => [])).map((x) => x.id);
}
// decisão do Igor (11/11/2026): o Gerson é o gestor do Ayrllon — aplicado uma vez, depois muda em Usuários
async function garantirGestorInicial() {
  if (globalThis.__gestorInicial) return; globalThis.__gestorInicial = true;
  const K = "TAREFAS|GESTOR_INICIAL";
  if (await prisma.finConfig.findUnique({ where: { chave: K } }).catch(() => null)) return;
  const us = await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, gestorId: true } }).catch(() => []);
  const g = us.find((x) => /^GERSON\b/i.test(x.nome || "")), a = us.filter((x) => /^AYRL?L?ON\b/i.test(x.nome || ""));
  if (g) for (const x of a) if (!x.gestorId) await prisma.usuario.update({ where: { id: x.id }, data: { gestorId: g.id } }).catch(() => null);
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ gestor: g?.id || null, liderados: a.map((x) => x.id) }) } }).catch(() => null);
}

export async function usuarioAtivo(id) {
  const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 }, select: SEL_U });
  return u && u.ativo ? u : null;
}
// v599 — projeto restrito (não é "todos"): só o dono, as pessoas selecionadas e o responsável da tarefa veem as tarefas dele
async function projRestritos() {
  const l = await prisma.tarefaProjeto.findMany({ where: { ativo: true, publico: false }, select: { id: true, donoId: true, membros: true } });
  return Object.fromEntries(l.map((p) => [p.id, p]));
}
const acessoProj = (p, u) => p.donoId === u.id || (p.membros || []).includes(u.id);
// v733 — regra única: cada um vê só as tarefas em que é o colaborador (responsável) ou que ele mesmo criou
//   (convidados de evento/decisão entram por convite). Pública, projeto e cargo não abrem mais tarefa de outra pessoa.
const podeVer = (t, u, R) => (t.layout?.etapa === "CRIACAO" ? t.responsavelId === u.id || Number(t.layout?.acompanhaId) === u.id || Number(t.layout?.vendedorId) === u.id   // v888 — vendedor do pedido acompanha   // criação de layout: só o arte finalista (e quem reprovou, v756)
  : t.responsavelId === u.id || t.criadoPorId === u.id);
const podeVerA = async (t, u) => podeVer(t, u, t.projetoId ? await projRestritos() : null) || (await lideradosDe(u.id)).includes(t.responsavelId)
  || ((await supervisorLayoutId()) === u.id && ehPers(t)) || doPedido(t, u)   // v791 — gestor vê tudo do liderado, inclusive as que ele cria para si
  || (!!Number(t.colaboracao?.origemId) && (Number(t.colaboracao.solicitanteId) === u.id || await (async () => { const o = await prisma.tarefa.findUnique({ where: { id: Number(t.colaboracao.origemId) } }); return !!o && !o.colaboracao?.origemId && (await podeVerA(o, u)); })()))   // v992 — quem vê a origem vê a colaboração
  || ((t.evento || t.decisao) && !!(await prisma.tarefaConvite.findUnique({ where: { tarefaId_usuarioId: { tarefaId: t.id, usuarioId: u.id } } })));   // v655 — envolvido vê a decisão   // v600 — convidado vê o evento
// v891 — #87: quem pediu o design (quem lançou o pedido, o vendedor, quem reprovou, o solicitante da aprovação) e o supervisor
//   da personalização também editam, acrescentam informação e anexam — antes só o arte finalista (criador e responsável) podia
const ehLayoutT = (t) => t.layout?.etapa === "CRIACAO" || /^CRIAÇÃO DE LAYOUT/.test(t.titulo || "");
const doPedido = (t, u) => (!!t.layout && [t.layout.criadorId, t.layout.vendedorId, t.layout.acompanhaId].some((x) => Number(x) === u.id))
  || Number(t.aprovacao?.solicitanteId) === u.id || (ehPers(t) && globalThis.__supLayout === u.id);
// v892 — personalização = criação de layout + toda demanda funcional do arte finalista (Ayrllon)
const ehPers = (t) => ehLayoutT(t) || (!!globalThis.__arteId && t.responsavelId === globalThis.__arteId && t.natureza !== "PESSOAL");
const podeEditar = (t, u) => t.criadoPorId === u.id || t.responsavelId === u.id || ehMaster(u) || doPedido(t, u);
// v891 — supervisor da personalização (Maycon): toda CRIAÇÃO DE LAYOUT do arte finalista aparece nas Designadas dele
const semAc = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
export async function supervisorLayoutId() {
  const c = globalThis.__supLayoutEm;
  if (c && Date.now() - c < 600e3) return globalThis.__supLayout || null;
  const us = await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, diretoria: true } }).catch(() => []);
  const ms = us.filter((x) => semAc(x.nome).split(" ")[0] === "MAYCON");
  globalThis.__supLayout = (ms.find((x) => x.diretoria) || ms[0])?.id || null; globalThis.__supLayoutEm = Date.now();
  try { globalThis.__arteId = (await (await import("@/lib/layoutFluxo")).arteFinalista())?.id || null; } catch { globalThis.__arteId = null; }   // v892
  return globalThis.__supLayout;
}

async function avisar(deId, paraId, texto, extra = {}) {
  if (!paraId || paraId === deId) return;
  await prisma.mensagem.create({ data: { deId, paraId, texto: String(texto).slice(0, 2000), ...extra } }).catch(() => {});
}

// ---------- séries recorrentes ----------
export async function gerarOcorrencias(ate) {
  try { await (await import("@/lib/decisoes")).garantirReuniaoDoMes(); } catch (e) { console.error("[tarefas] reunião de gestão:", e?.message); }   // v655
  const limite = ate && ate > somaDia(hojeSP(), HORIZONTE_DIAS) ? ate : somaDia(hojeSP(), HORIZONTE_DIAS);
  const series = await prisma.tarefa.findMany({ where: { modelo: true, status: { not: "CANCELADA" } } });
  for (const s of series) {
    try { await gerarDaSerie(s, limite); } catch (e) { console.error(`[tarefas] série #${s.id}:`, e?.message); }
  }
}
async function gerarDaSerie(s, limite) {
  {
    const r = s.recorrencia;
    if (!r) return;
    const ultima = await prisma.tarefa.findFirst({ where: { serieId: s.id }, orderBy: { prazo: "desc" }, select: { prazo: true } });
    const de = ultima ? somaDia(iso(ultima.prazo), 1) : iso(s.prazo);
    const datas = datasDaSerie(r, iso(s.prazo), de, limite).filter((d) => d >= de);
    if (!datas.length) return;
    await prisma.tarefa.createMany({ skipDuplicates: true, data: datas.map((d) => ({
      titulo: s.titulo, descricao: s.descricao, setor: s.setor, responsavelId: s.responsavelId, responsavelNome: s.responsavelNome,
      criadoPorId: s.criadoPorId, criadoPorNome: s.criadoPorNome, prazo: dUTC(d), tipo: "ROTINA", publica: s.publica, serieId: s.id,
      hora: s.hora, horaFim: s.horaFim, periodo: s.periodo, lembreteMin: s.lembreteMin, natureza: s.natureza, projetoId: s.projetoId, ...(s.local ? { local: s.local } : {}),
      subtarefas: (s.subtarefas || []).map((x) => ({ texto: x.texto, feita: false })), dependencias: [],
    })) });
  }
}

// ---------- leitura ----------
const resumo = (t, abertas = {}) => ({
  id: t.id, titulo: t.titulo, descricao: t.descricao, setor: t.setor, responsavelId: t.responsavelId, responsavelNome: t.responsavelNome,
  criadoPorId: t.criadoPorId, criadoPorNome: t.criadoPorNome, prazo: iso(t.prazo), inicio: t.inicio ? iso(t.inicio) : null, tipo: t.tipo, publica: t.publica, status: t.status,
  serieId: t.serieId, recorrencia: t.recorrencia || null, subtarefas: t.subtarefas || [], dependencias: t.dependencias || [],
  tempoTotal: t.tempoTotal, emAndamentoDesde: t.emAndamentoDesde, retorno: t.retorno, concluidaEm: t.concluidaEm, concluidaPorNome: t.concluidaPorNome,
  createdAt: t.createdAt, nArquivos: t._count?.arquivos ?? 0, sessaoAberta: abertas[t.id] || null,
  hora: t.hora || null, horaFim: t.horaFim || null, lembreteMin: t.lembreteMin ?? null, natureza: t.natureza || "FUNCIONAL", projetoId: t.projetoId || null, ordem: t.ordem ?? null,
  local: t.local || null,   // v1043 — #101
  autFat: t.autFat || null,   // v1556 — deliberar faturamento
  arte: t.arte || null,   // v1470 — artes (aplicações do pedido) da tarefa de personalização
  colaboracao: t.colaboracao || null,   // v992 — colaboradores (origem) / pedido de colaboração (filha)
  periodo: t.periodo || null, evento: !!t.evento, efetivo: t.efetivo ?? null, layout: t.layout || null, aprovacao: t.aprovacao || null,   // v757 decisao: t.decisao || null, reuniao: t.reuniao || null,   // v654 · v655
});

// v737 — uma vez por processo: criações de layout antigas (criadas no nome do vendedor) passam para o nome do arte finalista
let layoutAjustado = false;
async function ajustarCriacoesLayout() {
  if (layoutAjustado) return; layoutAjustado = true;
  await prisma.$executeRawUnsafe(`UPDATE "Tarefa" SET "layout" = CASE WHEN "layout" IS NOT NULL AND NOT ("layout"::jsonb ? 'criadorId') THEN jsonb_set("layout"::jsonb, '{criadorId}', to_jsonb("criadoPorId")) ELSE "layout" END,
      "criadoPorId" = "responsavelId", "criadoPorNome" = "responsavelNome", "publica" = false
    WHERE "titulo" LIKE 'CRIAÇÃO DE LAYOUT%' AND "responsavelId" IS NOT NULL AND "criadoPorId" IS DISTINCT FROM "responsavelId"`).catch((e) => console.log("ajuste layout:", e.message));
}
// v756 — reprovações feitas antes desta versão: a criação reaberta passa a ser acompanhada por quem reprovou
let acompAjustado = false;
async function ajustarAcompanhamentoLayout() {
  if (acompAjustado) return; acompAjustado = true;
  await prisma.$executeRawUnsafe(`UPDATE "Tarefa" c SET "layout" = jsonb_set(c."layout"::jsonb, '{acompanhaId}', to_jsonb(a."responsavelId"))
    FROM "Tarefa" a WHERE a."titulo" LIKE 'APROVAÇÃO DE LAYOUT%' AND a."retorno" LIKE 'REPROVADO:%' AND a."responsavelId" IS NOT NULL
      AND c."id" = (a."layout"->>'origemId')::int AND NOT (c."layout"::jsonb ? 'acompanhaId')`).catch((e) => console.log("ajuste acompanha:", e.message));
}
export async function listar(u, { de, ate, escopo, incluirConcluidas = true, projetoId }) {
  await ajustarCriacoesLayout();
  await ajustarAcompanhamentoLayout();
  try { const { ajustarClienteFinalLayout } = await import("@/lib/layoutFluxo"); await ajustarClienteFinalLayout(); } catch (e) { console.log("ajuste cliente final layout:", e.message); }   // v891
  try { const { ajustarVendedorLayout } = await import("@/lib/layoutFluxo"); await ajustarVendedorLayout(); } catch (e) { console.log("ajuste vendedor layout:", e.message); }   // v888
  try { const { ajustarAprovacoesAntigas } = await import("@/lib/tarefaAprovacao"); await ajustarAprovacoesAntigas(); } catch {}   // v757
  await gerarOcorrencias(ate);
  await limparLixeira().catch(() => null);   // v566
  const where = { modelo: false, status: { not: "CANCELADA" } };
  if (projetoId) where.projetoId = Number(projetoId);
  // v902 — tarefa de vários dias entra se o período dela cruza a faixa (início ≤ fim da faixa e prazo ≥ começo)
  if (de || ate) where.AND = [{ OR: [{ prazo: { ...(de ? { gte: dUTC(de) } : {}), ...(ate ? { lte: dUTC(ate) } : {}) } },
    { AND: [{ inicio: { not: null, ...(ate ? { lte: dUTC(ate) } : {}) } }, ...(de ? [{ prazo: { gte: dUTC(de) } }] : [])] }] }];
  if (!incluirConcluidas) where.status = { notIn: ["CANCELADA", "CONCLUIDA"] };
  // v600 — convites (pendentes e confirmados) entram na agenda do convidado
  const conv = await prisma.tarefaConvite.findMany({ where: { usuarioId: u.id, status: { not: "RECUSADO" } }, select: { tarefaId: true } });
  const convIds = new Set(conv.map((c) => c.tarefaId));
  if (escopo === "minhas") where.OR = [{ responsavelId: u.id }, ...(convIds.size ? [{ id: { in: [...convIds] } }] : [])];
  // v600 — "Minha agenda": as minhas + as que eu criei para outras pessoas (antes sumiam e pareciam não salvas) + convites
  else if (escopo === "agenda") where.OR = [{ responsavelId: u.id }, { criadoPorId: u.id }, { layout: { path: ["acompanhaId"], equals: u.id } }, { layout: { path: ["vendedorId"], equals: u.id } }, ...(convIds.size ? [{ id: { in: [...convIds] } }] : [])];   // v756 — layout reprovado por mim
  else if (escopo === "criadas") where.criadoPorId = u.id;
  const R = await projRestritos();
  const meusProj = Object.values(R).filter((p) => acessoProj(p, u)).map((p) => p.id);
  if (!["minhas", "criadas", "agenda"].includes(escopo)) where.OR = [{ responsavelId: u.id }, { criadoPorId: u.id }, { layout: { path: ["vendedorId"], equals: u.id } }, ...(convIds.size ? [{ id: { in: [...convIds] } }] : [])];   // v733
  const lid = await lideradosDe(u.id);   // v782 — gestor: tarefas dos liderados (Designadas)
  if (lid.length && escopo !== "minhas" && escopo !== "criadas") where.OR = [...(where.OR || []), { responsavelId: { in: lid } }];
  const sup = (await supervisorLayoutId()) === u.id;   // v891
  if (sup && escopo !== "minhas" && escopo !== "criadas") where.OR = [...(where.OR || []), { titulo: { startsWith: "CRIAÇÃO DE LAYOUT" } }, ...(globalThis.__arteId ? [{ responsavelId: globalThis.__arteId }] : [])];   // v892
  const l = (await prisma.tarefa.findMany({ where, orderBy: [{ prazo: "asc" }, { hora: "asc" }, { id: "asc" }], take: 20000, include: { _count: { select: { arquivos: true } } } }))
    .filter((t) => convIds.has(t.id) || podeVer(t, u, R) || lid.includes(t.responsavelId) || (sup && ehPers(t)))   // v791 — inclusive as que o liderado cria para si
    .filter((t) => !t.colaboracao?.origemId || t.responsavelId === u.id || escopo === "criadas");   // v992 — a tarefa de colaboração fica só na agenda do colaborador
  return enriquecer(l, u);
}

async function enriquecer(l, u) {
  const abertas = Object.fromEntries((await prisma.tarefaSessao.findMany({ where: { fim: null, tarefaId: { in: l.map((t) => t.id) } } })).map((s) => [s.tarefaId, { usuarioId: s.usuarioId, inicio: s.inicio }]));
  const depIds = [...new Set(l.flatMap((t) => t.dependencias || []))];
  const deps = depIds.length ? await prisma.tarefa.findMany({ where: { id: { in: depIds } }, select: { id: true, titulo: true, status: true, responsavelNome: true, prazo: true, publica: true } }) : [];
  const D = Object.fromEntries(deps.map((x) => [x.id, { ...x, prazo: iso(x.prazo) }]));
  const serieIds = [...new Set(l.map((t) => t.serieId).filter(Boolean))];
  const series = serieIds.length ? await prisma.tarefa.findMany({ where: { id: { in: serieIds } }, select: { id: true, recorrencia: true } }) : [];
  const S = Object.fromEntries(series.map((x) => [x.id, x.recorrencia]));
  const evIds = l.filter((t) => t.evento).map((t) => t.id);
  const convs = evIds.length ? await prisma.tarefaConvite.findMany({ where: { tarefaId: { in: evIds } }, orderBy: { usuarioNome: "asc" } }) : [];
  return l.map((t) => {
    const r = resumo(t, abertas);
    r.recorrencia = t.serieId ? S[t.serieId] || null : null;
    r.recorrenciaTexto = descreverRecorrencia(r.recorrencia);
    r.deps = (t.dependencias || []).map((id) => D[id] || { id, titulo: "(demanda removida)", status: "CONCLUIDA" });
    r.bloqueada = r.deps.some((x) => x.status !== "CONCLUIDA" && x.status !== "CANCELADA");
    r.podeEditar = podeEditar(t, u);
    r.podeAnexar = true;   // v740 — quem vê a tarefa (responsável, quem criou, convidado/envolvido, master) anexa
    if (t.evento) {
      r.convites = convs.filter((c) => c.tarefaId === t.id).map((c) => ({ usuarioId: c.usuarioId, nome: c.usuarioNome, status: c.status }));
      r.confirmados = r.convites.filter((c) => c.status === "CONFIRMADO").length;
      r.efetivoOk = !t.efetivo || r.confirmados >= t.efetivo;
      r.meuConvite = r.convites.find((c) => c.usuarioId === u.id)?.status || null;
    }
    return r;
  });
}

export async function detalhe(id, u) {
  const t = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 }, include: { arquivos: { select: { id: true, nome: true, mime: true, tamanho: true, criadoPorNome: true, createdAt: true, aplicacao: true } }, sessoes: { orderBy: { inicio: "desc" }, take: 50 } } });
  if (!t || !(await podeVerA(t, u))) return null;
  const R = await projRestritos();
  const [r] = await enriquecer([{ ...t, _count: { arquivos: t.arquivos.length } }], u);
  const users = await prisma.usuario.findMany({ where: { id: { in: [...new Set(t.sessoes.map((s) => s.usuarioId))] } }, select: { id: true, nome: true } });
  const U = Object.fromEntries(users.map((x) => [x.id, x.nome]));
  const colab = await (await import("@/lib/tarefaColaboracao")).dadosColaboracao(t).catch((e) => { console.log("colaboração/detalhe:", e.message); return {}; });   // v992
  return { ...r, ...colab, arquivos: t.arquivos, sessoes: t.sessoes.map((s) => ({ ...s, usuarioNome: U[s.usuarioId] || "?" })),
    dependentes: (await prisma.tarefa.findMany({ where: { status: { not: "CANCELADA" }, modelo: false }, select: { id: true, titulo: true, dependencias: true, responsavelNome: true, publica: true, responsavelId: true, criadoPorId: true, projetoId: true } }))
      .filter((x) => (x.dependencias || []).includes(t.id) && podeVer(x, u, R)).map((x) => ({ id: x.id, titulo: x.titulo, responsavelNome: x.responsavelNome })) };
}

// ---------- criar / editar ----------
function limpar(b) {
  const t = {
    titulo: String(b.titulo || "").trim().toUpperCase().slice(0, 200),
    descricao: String(b.descricao || "").trim().slice(0, 8000) || null,
    setor: SETORES_TAREFA.some(([k]) => k === b.setor) ? b.setor : null,
    responsavelId: Number(b.responsavelId) || null,
    prazo: /^\d{4}-\d{2}-\d{2}$/.test(b.prazo || "") ? b.prazo : null,
    inicio: /^\d{4}-\d{2}-\d{2}$/.test(b.inicio || "") ? b.inicio : null,   // v902 — início (vários dias)
    tipo: b.tipo === "URGENTE" ? "URGENTE" : b.tipo === "ROTINA" ? "ROTINA" : b.tipo === "GERENCIAL" ? "GERENCIAL" : "PADRAO",   // v1026 — gerencial: da reunião de gestão
    publica: b.publica !== false,
    subtarefas: (Array.isArray(b.subtarefas) ? b.subtarefas : []).map((x) => ({ texto: String(x.texto || "").trim().slice(0, 300), feita: !!x.feita })).filter((x) => x.texto),
    dependencias: [...new Set((Array.isArray(b.dependencias) ? b.dependencias : []).map(Number).filter(Boolean))],
    hora: /^\d{2}:\d{2}$/.test(b.hora || "") ? b.hora : null,
    horaFim: /^\d{2}:\d{2}$/.test(b.horaFim || "") ? b.horaFim : null,
    // v589 — aviso prévio em minutos (padrão 30; null = sem aviso; até 7 dias)
    lembreteMin: b.lembreteMin === null ? null : b.lembreteMin === undefined || b.lembreteMin === "" ? 30 : Math.min(10080, Math.max(0, Math.round(Number(b.lembreteMin) || 0))),
    natureza: b.natureza === "PESSOAL" ? "PESSOAL" : "FUNCIONAL",
    projetoId: Number(b.projetoId) || null,
    periodo: b.periodo === "TARDE" || b.periodo === "MANHA" ? b.periodo : null,
    evento: !!b.evento,
    efetivo: b.evento && Number(b.efetivo) > 0 ? Math.min(9999, Math.round(Number(b.efetivo))) : null,
  };
  if (t.hora) t.periodo = null;
  // v1043 — #101: endereço (Google) e saída sugerida; saída aceita → aviso no celular na hora de sair
  if (b.local !== undefined) { const r = limparLocal(b.local, t.hora); t.local = r.local; if (r.lembreteMin != null) t.lembreteMin = r.lembreteMin; }
  if (t.inicio && (!t.prazo || t.inicio >= t.prazo)) t.inicio = null;   // v902 — só vale se começar antes do fim
  if (t.hora && t.horaFim && t.horaFim <= t.hora) t.horaFim = null;
  if (!t.hora) t.horaFim = null;
  return t;
}

// v598 — tarefa pessoal (privada) também tem dependência: de demandas públicas ou das próprias tarefas pessoais
async function validarDeps(ids, proprioId, t) {
  if (!ids.length) return null;
  if (proprioId && ids.includes(proprioId)) return "Uma demanda não pode depender dela mesma.";
  const l = await prisma.tarefa.findMany({ where: { id: { in: ids } }, select: { id: true, publica: true, dependencias: true, responsavelId: true } });
  if (l.length !== ids.length) return "Alguma dependência não existe mais.";
  if (l.some((x) => !x.publica && (t?.publica || x.responsavelId !== t?.responsavelId))) return t?.publica ? "Demanda pública só pode depender de demandas públicas." : "Só dá para depender de demandas públicas ou das suas tarefas pessoais.";
  if (proprioId && l.some((x) => (x.dependencias || []).includes(proprioId))) return "Dependência circular: a outra demanda já depende desta.";
  return null;
}

// v592 — projeto da tarefa · v599: basta o projeto estar ativo e quem cria ter acesso a ele
// (a natureza não expulsa mais a tarefa: projeto transportado entre pessoal e funcional leva as tarefas junto)
async function ajustarProjeto(t, criadorId, manter) {
  if (!t.projetoId || t.projetoId === manter) return t;
  const p = await prisma.tarefaProjeto.findUnique({ where: { id: t.projetoId }, select: { ativo: true, natureza: true, donoId: true, publico: true, membros: true } });
  const ok = p?.ativo && (p.donoId === criadorId || (p.membros || []).includes(criadorId) || (p.publico && p.natureza !== "PESSOAL"));
  if (!ok) t.projetoId = null;
  return t;
}
// v226 — demanda atribuída por outra pessoa é funcional e pública; pessoal é sempre privada
function regraNatureza(t, criadorId) {
  if (t.responsavelId && criadorId && t.responsavelId !== criadorId) { t.natureza = "FUNCIONAL"; t.publica = true; }
  if (t.natureza === "PESSOAL") t.publica = false;
  return t;
}

export async function criar(b, u) {
  const t = await ajustarProjeto(regraNatureza(limpar(b), u.id), u.id);
  if (!t.titulo) return { error: "Escreva a demanda." };
  if (!t.setor) return { error: "Escolha o setor." };
  if (!t.responsavelId) return { error: "Escolha o responsável." };
  if (!t.prazo) return { error: "Informe a data limite." };
  const resp = await prisma.usuario.findUnique({ where: { id: t.responsavelId }, select: { id: true, nome: true, sobrenome: true, ativo: true, setor: true } });
  if (!resp?.ativo) return { error: "Responsável inválido." };
  // v757 — demanda criada por outra pessoa para o arte finalista: passa pela aprovação de quem criou
  const comAprov = resp.setor === "ARTE" && resp.id !== u.id && !b.layout && !b.evento;
  const e = await validarDeps(t.dependencias, null, t); if (e) return { error: e };
  const regra = normalizarRegra(b.recorrencia, t.prazo);
  const base = { ...t, prazo: dUTC(t.prazo), inicio: t.inicio && !regra ? dUTC(t.inicio) : null, responsavelNome: nome(resp), criadoPorId: u.id, criadoPorNome: nome(u) };
  let criada;
  if (regra) {
    // a série guarda a regra; as ocorrências (rotina) aparecem na lista/agenda
    const serie = await prisma.tarefa.create({ data: { ...base, tipo: "ROTINA", modelo: true, recorrencia: regra, dependencias: [] } });
    await gerarOcorrencias();
    criada = await prisma.tarefa.findFirst({ where: { serieId: serie.id }, orderBy: { prazo: "asc" } });
    if (criada && t.dependencias.length) await prisma.tarefa.update({ where: { id: criada.id }, data: { dependencias: t.dependencias } });
  } else criada = await prisma.tarefa.create({ data: { ...base, ...(comAprov ? { aprovacao: { etapa: "EXECUCAO", solicitanteId: u.id, solicitanteNome: nome(u), rodada: 1, desdeArquivoId: 0 } } : {}) } });
  if (criada && t.evento) await sincronizarConvites(criada, b.convidados, u);
  if (criada && !regra && b.colaboracao?.colaboradores?.length) { const rc = await (await import("@/lib/tarefaColaboracao")).sincronizarColaboradores(criada, b.colaboracao, u); if (rc.error) return { ok: true, tarefa: criada, aviso: rc.error }; }   // v992
  if (criada && b.decisao) await (await import("@/lib/decisoes")).salvarDecisao(criada, b.decisao, u);   // v655
  if (criada) { try { const TA = await import("@/lib/tarefaArte"); if (TA.ehTarefaArte(criada)) await TA.vincularArte(criada.id); } catch (e) { console.log("criar/arte:", e.message); } }   // v1470
  await avisar(u.id, t.responsavelId, `📌 NOVA DEMANDA${t.tipo === "URGENTE" ? " URGENTE" : t.tipo === "GERENCIAL" ? " GERENCIAL (reunião de gestão)" : ""} de ${nome(u)} para ${t.prazo.split("-").reverse().join("/")}: ${t.titulo}${regra ? ` (${descreverRecorrencia(regra)})` : ""} — veja em Tarefas.`, { tarefaId: t.id });
  return { ok: true, tarefa: criada };
}

export async function editar(id, b, u) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || !(await podeVerA(x, u))) return { error: "Demanda não encontrada." };
  if (!podeEditar(x, u)) return { error: "Só quem criou, o responsável ou o master editam." };
  // v902 — mover só a data (arrastar na agenda) leva o início junto, mantendo a duração
  if (x.inicio && b.prazo && b.inicio === undefined) { const dd = Math.round((dUTC(b.prazo) - x.prazo) / 86400000); b = { ...b, inicio: iso(new Date(x.inicio.getTime() + dd * 86400000)) }; }
  const t = await ajustarProjeto(regraNatureza(limpar({ ...x, prazo: iso(x.prazo), inicio: x.inicio ? iso(x.inicio) : null, ...b }), x.criadoPorId), x.criadoPorId, x.projetoId);
  if (!t.titulo || !t.setor || !t.responsavelId || !t.prazo) return { error: "Preencha setor, responsável, demanda e data limite." };
  const e = await validarDeps(t.dependencias, x.id, t); if (e) return { error: e };
  const resp = t.responsavelId !== x.responsavelId ? await prisma.usuario.findUnique({ where: { id: t.responsavelId }, select: { nome: true, sobrenome: true, ativo: true } }) : null;
  if (resp && !resp.ativo) return { error: "Responsável inválido." };
  const data = { ...t, prazo: dUTC(t.prazo), inicio: t.inicio && !x.serieId ? dUTC(t.inicio) : null, tipo: x.serieId ? (t.tipo === "URGENTE" ? "URGENTE" : "ROTINA") : t.tipo, ...(resp ? { responsavelNome: nome(resp) } : {}) };
  let up = await prisma.tarefa.update({ where: { id: x.id }, data });
  if (b.convidados !== undefined || (!t.evento && !x.decisao)) await sincronizarConvites(up, t.evento ? b.convidados : [], u);
  if (b.decisao !== undefined || x.decisao) await (await import("@/lib/decisoes")).salvarDecisao(up, b.decisao !== undefined ? b.decisao : x.decisao, u);   // v655
  if (b.colaboracao !== undefined && !x.colaboracao?.origemId) { const rc = await (await import("@/lib/tarefaColaboracao")).sincronizarColaboradores(up, b.colaboracao, u); if (rc.error) return rc; }   // v992
  if (b.recorrencia !== undefined) up = (await mudarRecorrencia(up, b.recorrencia)) || up;
  // v653 — recorrente: mudar o projeto ou os dados de uma muda a série e todas as demais em aberto
  //   (arrastar na agenda só muda dia/hora desta; o projeto vale também para as concluídas, que seguem no projeto)
  const doForm = b.titulo !== undefined;
  if (x.serieId && (doForm || b.projetoId !== undefined)) {
    const comuns = doForm ? { titulo: data.titulo, descricao: data.descricao, setor: data.setor, responsavelId: data.responsavelId, publica: data.publica,
      hora: data.hora, horaFim: data.horaFim, periodo: data.periodo, lembreteMin: data.lembreteMin, natureza: data.natureza, projetoId: data.projetoId, ...(data.local !== undefined ? { local: data.local } : {}), ...(resp ? { responsavelNome: nome(resp) } : {}) }
      : { projetoId: data.projetoId, natureza: data.natureza };
    await prisma.tarefa.update({ where: { id: x.serieId }, data: { ...comuns, ...(doForm ? { subtarefas: data.subtarefas.map((s) => ({ texto: s.texto, feita: false })) } : {}) } });
    await prisma.tarefa.updateMany({ where: { serieId: x.serieId, id: { not: x.id }, status: "ABERTA" }, data: comuns });
    if (data.projetoId !== x.projetoId) await prisma.tarefa.updateMany({ where: { serieId: x.serieId, id: { not: x.id }, status: "CONCLUIDA" }, data: { projetoId: data.projetoId } });
  }
  // v1432 — demanda passada para o arte finalista (ex.: Maycon designa ao Ayrllon a DESENVOLVIMENTO DE ARTE): entra no fluxo de aprovação
  if (resp && !x.aprovacao && !x.layout && !x.evento) { const r2 = await prisma.usuario.findUnique({ where: { id: t.responsavelId }, select: { setor: true } });
    if (r2?.setor === "ARTE" && t.responsavelId !== u.id) up = await prisma.tarefa.update({ where: { id: x.id }, data: { aprovacao: { etapa: "EXECUCAO", solicitanteId: u.id, solicitanteNome: nome(u), rodada: 1, desdeArquivoId: 0 } } }); }
  if (resp) await avisar(u.id, t.responsavelId, `📌 DEMANDA PASSADA PARA VOCÊ por ${nome(u)}: ${t.titulo} — prazo ${t.prazo.split("-").reverse().join("/")}.`, { tarefaId: t.id });
  return { ok: true, tarefa: up };
}

// v283 — marcar como recorrente uma demanda avulsa, trocar a regra de uma rotina (vale desta ocorrência em diante) ou deixar de repetir
const chave = (r) => (r ? JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]])) : "");
async function mudarRecorrencia(x, rec) {
  const regra = normalizarRegra(rec, iso(x.prazo));
  if (regra?.uteis && proximoDiaUtil(iso(x.prazo)) !== iso(x.prazo) && x.status !== "CONCLUIDA")
    x = await prisma.tarefa.update({ where: { id: x.id }, data: { prazo: dUTC(proximoDiaUtil(iso(x.prazo))) } }).catch(() => x);
  if (!x.serieId) {
    if (!regra) return null;
    const { id, createdAt, updatedAt, serieId, tempoTotal, emAndamentoDesde, retorno, concluidaEm, concluidaPorNome, status, ...campos } = x;
    const serie = await prisma.tarefa.create({ data: { ...campos, tipo: "ROTINA", modelo: true, recorrencia: regra, dependencias: [],
      subtarefas: (x.subtarefas || []).map((s) => ({ texto: s.texto, feita: false })) } });
    const up = await prisma.tarefa.update({ where: { id: x.id }, data: { serieId: serie.id, tipo: x.tipo === "URGENTE" ? "URGENTE" : "ROTINA" } });
    await gerarOcorrencias();
    return up;
  }
  const serie = await prisma.tarefa.findUnique({ where: { id: x.serieId } });
  if (!serie) return x;
  if (!regra) {   // deixou de repetir: encerra a série a partir desta
    await prisma.tarefa.update({ where: { id: serie.id }, data: { status: "CANCELADA" } });
    await prisma.tarefa.updateMany({ where: { serieId: serie.id, prazo: { gt: x.prazo }, status: "ABERTA" }, data: { status: "CANCELADA" } });
    return x;
  }
  if (chave(regra) === chave(serie.recorrencia) && serie.status !== "CANCELADA") return x;
  // regra nova a partir desta ocorrência: tira as próximas em aberto (sem trabalho registrado) e gera de novo
  await prisma.tarefa.update({ where: { id: serie.id }, data: { recorrencia: regra, prazo: x.prazo, status: "ABERTA" } });
  const futuras = await prisma.tarefa.findMany({ where: { serieId: serie.id, prazo: { gt: x.prazo }, status: { in: ["ABERTA", "CANCELADA"] } }, select: { id: true, tempoTotal: true, status: true } });
  const apagar = futuras.filter((f) => f.status === "CANCELADA" || !f.tempoTotal).map((f) => f.id);
  if (apagar.length) await prisma.tarefa.deleteMany({ where: { id: { in: apagar } } });
  await gerarOcorrencias();
  return x;
}

export async function encerrarSerie(id, u) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  if (!x?.serieId) return { error: "Esta demanda não é recorrente." };
  if (!podeEditar(x, u)) return { error: "Sem permissão." };
  await prisma.tarefa.update({ where: { id: x.serieId }, data: { status: "CANCELADA" } });
  const r = await prisma.tarefa.updateMany({ where: { serieId: x.serieId, prazo: { gt: x.prazo }, status: "ABERTA" }, data: { status: "CANCELADA" } });
  return { ok: true, n: r.count };
}

export async function excluir(id, u, { seguintes = false } = {}) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  if (!x) return { ok: true };
  if (!(x.criadoPorId === u.id || ehMaster(u))) return { error: "Só quem criou ou o master excluem." };
  // v1530 — recorrente: "esta e as seguintes" encerra a série e manda as próximas (abertas) para a lixeira junto
  if (seguintes && x.serieId) {
    await prisma.tarefa.update({ where: { id: x.serieId }, data: { status: "CANCELADA" } });
    const fut = await prisma.tarefa.findMany({ where: { serieId: x.serieId, prazo: { gt: x.prazo }, status: { in: ["ABERTA", "EM_ANDAMENTO"] }, excluidaEm: null }, select: { id: true, status: true } });
    for (const f of fut) {
      await fecharSessoes({ tarefaId: f.id }).catch(() => null);
      await prisma.tarefa.update({ where: { id: f.id }, data: { status: "CANCELADA", excluidaEm: new Date(), excluidaPorNome: nome(u), statusAntes: f.status } });
    }
  }
  await fecharSessoes({ tarefaId: x.id });
  await (await import("@/lib/tarefaColaboracao")).cancelarColaboracoes(x.id);   // v992
  // v566 — vai para a lixeira por 30 dias (com dados e arquivos); depois some. Concluídas e passadas nunca são apagadas.
  await prisma.tarefa.update({ where: { id: x.id }, data: { status: "CANCELADA", excluidaEm: new Date(), excluidaPorNome: nome(u), statusAntes: x.status === "CANCELADA" ? null : x.status } });
  return { ok: true };
}

/* ---------------- v566 — lixeira (30 dias) ---------------- */
export const DIAS_LIXEIRA = 30;
export async function limparLixeira() {
  const lim = new Date(Date.now() - DIAS_LIXEIRA * 86400000);
  const velhas = await prisma.tarefa.findMany({ where: { excluidaEm: { lt: lim } }, select: { id: true, serieId: true } });
  if (!velhas.length) return 0;
  const ids = velhas.map((t) => t.id);
  await prisma.tarefaArquivo.deleteMany({ where: { tarefaId: { in: ids } } });
  await prisma.tarefaSessao.deleteMany({ where: { tarefaId: { in: ids } } }).catch(() => null);
  // ocorrência de rotina fica como cancelada (sem dados) para a série não recriar; avulsa é apagada
  const occ = velhas.filter((t) => t.serieId).map((t) => t.id);
  if (occ.length) await prisma.tarefa.updateMany({ where: { id: { in: occ } }, data: { excluidaEm: null, descricao: null, subtarefas: [], retorno: null } });
  await prisma.tarefa.deleteMany({ where: { id: { in: velhas.filter((t) => !t.serieId).map((t) => t.id) } } });
  return velhas.length;
}
export async function lixeira(u) {
  await limparLixeira().catch((e) => console.log("tarefas/lixeira:", e.message));
  const lim = new Date(Date.now() - DIAS_LIXEIRA * 86400000);
  const l = await prisma.tarefa.findMany({ where: { excluidaEm: { gte: lim }, ...(ehMaster(u) ? {} : { OR: [{ criadoPorId: u.id }, { responsavelId: u.id }] }) },
    orderBy: { excluidaEm: "desc" }, include: { _count: { select: { arquivos: true } } } });
  return l.map((t) => ({ ...resumo(t), excluidaEm: t.excluidaEm, excluidaPorNome: t.excluidaPorNome,
    someEm: new Date(+t.excluidaEm + DIAS_LIXEIRA * 86400000).toISOString().slice(0, 10), podeRestaurar: t.criadoPorId === u.id || ehMaster(u) }));
}
export async function restaurar(id, u) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  if (!x?.excluidaEm) return { error: "A demanda não está na lixeira." };
  if (!(x.criadoPorId === u.id || ehMaster(u))) return { error: "Só quem criou ou o master restauram." };
  await prisma.tarefa.update({ where: { id: x.id }, data: { status: x.statusAntes || "ABERTA", excluidaEm: null, excluidaPorNome: null, statusAntes: null } });
  return { ok: true };
}

// ---------- play / stop / concluir ----------
export async function fecharSessoes(where) {
  const abertas = await prisma.tarefaSessao.findMany({ where: { ...where, fim: null } });
  const agora = new Date();
  for (const s of abertas) {
    const seg = Math.max(0, Math.round((agora - s.inicio) / 1000));
    await prisma.tarefaSessao.update({ where: { id: s.id }, data: { fim: agora, segundos: seg } });
    const t = await prisma.tarefa.update({ where: { id: s.tarefaId }, data: { tempoTotal: { increment: seg }, emAndamentoDesde: null } });
    if (t.status === "EM_ANDAMENTO") await prisma.tarefa.update({ where: { id: t.id }, data: { status: "ABERTA" } });
  }
  return abertas.length;
}

export async function play(id, u) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || !(await podeVerA(x, u))) return { error: "Demanda não encontrada." };
  if (x.responsavelId !== u.id) return { error: "Só o responsável inicia o trabalho na demanda." };
  if (x.status === "CONCLUIDA") return { error: "Demanda já concluída." };
  const deps = (x.dependencias || []).length ? await prisma.tarefa.findMany({ where: { id: { in: x.dependencias }, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, select: { id: true, titulo: true } }) : [];
  if (deps.length) return { error: `Aguardando a conclusão de: ${deps.map((d) => `#${d.id} ${d.titulo}`).join(", ")}.` };
  await fecharSessoes({ usuarioId: u.id });   // uma coisa de cada vez
  await prisma.tarefaSessao.create({ data: { tarefaId: x.id, usuarioId: u.id } });
  await prisma.tarefa.update({ where: { id: x.id }, data: { status: "EM_ANDAMENTO", emAndamentoDesde: new Date() } });
  await prisma.usuario.update({ where: { id: u.id }, data: { statusManual: null, statusDesde: new Date() } });
  return { ok: true };
}

export async function stop(id, u) {
  await fecharSessoes({ tarefaId: Number(id) || 0, usuarioId: u.id });
  await prisma.usuario.update({ where: { id: u.id }, data: { statusDesde: new Date() } });
  return { ok: true };
}

export async function concluir(id, retorno, u) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || !(await podeVerA(x, u))) return { error: "Demanda não encontrada." };
  if (!(x.responsavelId === u.id || podeEditar(x, u))) return { error: "Sem permissão." };
  if (x.aprovacao?.etapa === "EXECUCAO" && x.responsavelId === u.id && x.criadoPorId !== u.id) return { error: "Esta demanda passa por aprovação: anexe os arquivos de resposta e clique em Enviar para aprovação." };   // v757
  if (x.aprovacao?.etapa === "APROVACAO") return { error: "Decida pelos botões Aprovar ou Reprovar." };
  // v1601 — DELIBERAR FATURAMENTO: concluir sem decidir deixava o pedido em AAF sem tarefa nenhuma
  if (x.autFat?.id) { const a = await prisma.pedidoAutFat.findUnique({ where: { id: Number(x.autFat.id) || 0 }, select: { status: true } }).catch(() => null);
    if (a && a.status !== "AUTORIZADO" && a.status !== "NEGADO") return { error: "Decida pelos botões Autorizar faturamento ou Negar faturamento (concluir a tarefa não libera o pedido)." }; }
  { const b = await (await import("@/lib/pedidoEntrega")).tarefaEntregaBloqueada(x).catch(() => null); if (b) return { error: b }; }   // v1280
  { const b = await (await import("@/lib/pedidoEntrega")).bloqueioTarefaEntregar(x).catch(() => null); if (b) return { error: b }; }   // v1430 — CR obrigatório
  await fecharSessoes({ tarefaId: x.id });
  await prisma.tarefa.update({ where: { id: x.id }, data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: nome(u), retorno: String(retorno || "").trim().slice(0, 4000) || null, emAndamentoDesde: null } });
  if (String(x.pcpChave || "").startsWith("ENTREGAR|")) { const r = await (await import("@/lib/pedidoEntrega")).aoConcluirTarefaEntregar(x, u).catch((e) => ({ error: e.message }));   // v1430 — PDF vira o CR do pedido
    if (r?.error) console.log("entrega/CR:", x.id, r.error); }
  await avisar(u.id, x.criadoPorId, `✅ DEMANDA CONCLUÍDA por ${nome(u)}: ${x.titulo}${retorno ? ` — ${String(retorno).slice(0, 300)}` : ""}`, { tarefaId: x.id });
  // libera quem dependia desta
  if (x.publica) {
    const dep = await prisma.tarefa.findMany({ where: { modelo: false, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, select: { id: true, titulo: true, responsavelId: true, dependencias: true } });
    for (const d of dep.filter((d) => (d.dependencias || []).includes(x.id))) await avisar(u.id, d.responsavelId, `🔓 A demanda "${x.titulo}" foi concluída — "${d.titulo}" (#${d.id}) pode seguir.`, { tarefaId: d.id });
  }
  return { ok: true };
}

export async function reabrir(id, u) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || !podeEditar(x, u)) return { error: "Sem permissão." };
  await prisma.tarefa.update({ where: { id: x.id }, data: { status: "ABERTA", concluidaEm: null, concluidaPorNome: null } });
  return { ok: true };
}

export async function marcarSubtarefa(id, i, feita, u) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || !(await podeVerA(x, u)) || !(x.responsavelId === u.id || podeEditar(x, u))) return { error: "Sem permissão." };
  const l = [...(x.subtarefas || [])];
  if (!l[i]) return { error: "Subtarefa não encontrada." };
  l[i] = { ...l[i], feita: !!feita };
  await prisma.tarefa.update({ where: { id: x.id }, data: { subtarefas: l } });
  return { ok: true };
}

// ---------- arquivos ----------
export async function anexar(id, a, u) {
  const x = await prisma.tarefa.findUnique({ where: { id: Number(id) || 0 } });
  // v736 — quem criou (designou), o responsável e o master anexam, mesmo sem outra regra de visibilidade
  // v740 — também quem vê a tarefa por convite (evento/decisão)
  if (!x || !(x.responsavelId === u.id || podeEditar(x, u) || (await podeVerA(x, u)))) return { error: "Sem permissão para anexar nesta tarefa." };
  const tam = Buffer.byteLength(String(a.conteudo || ""), "base64");
  if (!tam) return { error: "Arquivo vazio." };
  if (tam > 40 * 1048576) return { error: "Arquivo acima de 40 MB." };
  const { paraDisco, LIM_TAREFA } = await import("@/lib/arquivos");   // v1038 — acima de 512 KB vai para o disco
  const conteudo = await paraDisco(String(a.conteudo), { nome: a.nome, mime: a.mime, quem: nome(u), limite: LIM_TAREFA });
  const f = await prisma.tarefaArquivo.create({ data: { tarefaId: x.id, nome: String(a.nome || "arquivo").slice(0, 200), mime: a.mime || null, tamanho: tam, conteudo, criadoPorNome: nome(u) } });
  try { const TA = await import("@/lib/tarefaArte"); if (TA.ehTarefaArte(x)) { if (x.arte?.aplicacoes) await TA.marcarArquivoNovo(x, f.id, f.nome); else await TA.vincularArte(x.id); } } catch (e) { console.log("anexar/arte:", e.message); }   // v1470
  return { ok: true, arquivo: { id: f.id, nome: f.nome, tamanho: f.tamanho } };
}

// ---------- status das pessoas ----------
function agoraSP() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { dow, hm: `${p.hour === "24" ? "00" : p.hour}:${p.minute}`, data: `${p.year}-${p.month}-${p.day}` };
}
export const noExpediente = (a = agoraSP()) => EXPEDIENTE.dias.includes(a.dow) && a.hm >= EXPEDIENTE.ini && a.hm < EXPEDIENTE.fim;

// liga usuário ↔ funcionário da Matriz (para as férias): campo pessoaId ou nome
function casarPessoa(u, pessoas) {
  if (u.pessoaId) return pessoas.find((p) => p.id === u.pessoaId) || null;
  const nu = semAcento(nome(u)).split(" ");
  const c = pessoas.filter((p) => {
    const t = semAcento(p.nomeCompleto || p.nome).split(" ").filter((w) => w.length > 2);
    const tn = semAcento(p.nome).split(" ").filter((w) => w.length > 2);
    return (tn.length && tn.every((w) => nu.includes(w))) || (t.length >= 2 && nu.filter((w) => w.length > 2).every((w) => t.includes(w)));
  });
  return c.length === 1 ? c[0] : null;
}

export async function statusEquipe(u) {
  const a = agoraSP();
  const [users, sessoes, m, ferias] = await Promise.all([
    prisma.usuario.findMany({ where: { ativo: true }, select: SEL_U, orderBy: { nome: "asc" } }),
    prisma.tarefaSessao.findMany({ where: { fim: null }, include: { tarefa: { select: { id: true, titulo: true, publica: true, responsavelId: true, criadoPorId: true, setor: true } } } }),
    prisma.finMatriz.findFirst({ where: { oficial: true }, select: { dados: true } }),
    prisma.rhFerias.findMany({ where: { status: { not: "CANCELADA" }, inicio: { lte: dUTC(a.data) }, fim: { gte: dUTC(a.data) } } }).catch(() => []),
  ]);
  const fichas = await prisma.rhFuncionario.findMany({ select: { pessoaId: true, nomeCompleto: true } }).catch(() => []);
  const F = Object.fromEntries(fichas.map((f) => [f.pessoaId, f.nomeCompleto]));
  const pessoas = (m?.dados?.pessoal || []).map((p) => ({ ...p, nomeCompleto: F[p.id] || null }));
  const deFerias = new Set(ferias.map((f) => f.pessoaId));
  const exp = noExpediente(a);
  const lid = await lideradosDe(u.id);   // v791 — gestor vê no que o liderado está trabalhando
  return users.map((x) => {
    const s = sessoes.find((s) => s.usuarioId === x.id);
    const p = casarPessoa(x, pessoas);
    let status = "DISPONIVEL", detalhe = null;
    if (p && deFerias.has(p.id)) { status = "INATIVO"; detalhe = "de férias"; }
    else if (s) {
      status = "OCUPADO";
      const vis = podeVer(s.tarefa, u) || lid.includes(s.tarefa.responsavelId);   // v733 · v791
      detalhe = { tarefaId: vis ? s.tarefa.id : null, titulo: vis ? s.tarefa.titulo : "demanda privada", setor: s.tarefa.setor, desde: s.inicio };
    } else if (x.statusManual === "REUNIAO") { status = "REUNIAO"; detalhe = { desde: x.statusDesde }; }
    else if (!exp) { status = "INATIVO"; detalhe = "fora do expediente"; }
    return { id: x.id, nome: nome(x), setor: x.setor, setorTarefa: setorTarefaDe(x), foto: x.fotoBase64 || null, status, detalhe, pessoaId: p?.id || null };
  });
}

export async function mudarStatus(u, status) {
  if (status === "REUNIAO") {
    await fecharSessoes({ usuarioId: u.id });   // pausa a demanda em andamento
    await prisma.usuario.update({ where: { id: u.id }, data: { statusManual: "REUNIAO", statusDesde: new Date() } });
  } else await prisma.usuario.update({ where: { id: u.id }, data: { statusManual: null, statusDesde: new Date() } });
  return { ok: true };
}

export async function usuariosParaTarefa() {
  const l = await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true, setor: true, isMaster: true, diretoria: true }, orderBy: { nome: "asc" } });
  return l.map((x) => ({ id: x.id, nome: nome(x), setor: x.setor, setorTarefa: setorTarefaDe(x) }));
}

export { SETORES_TAREFA, NOME_SETOR_TAREFA };


// ---------- v226: projetos ----------
const CORES_PROJETO = ["#4573D2", "#5DA283", "#E8384F", "#FD612C", "#F1BD6C", "#9E47FF", "#4ECBC4", "#E362E3", "#8D84E8", "#FC979A", "#AECF55", "#6D6E6F"];
export { CORES_PROJETO };
export async function listarProjetos(u) {
  const l = await prisma.tarefaProjeto.findMany({ where: { ativo: true, OR: [{ publico: true }, { donoId: u.id }, { membros: { has: u.id } }] }, orderBy: { nome: "asc" } });
  const n = await prisma.tarefa.groupBy({ by: ["projetoId"], where: { projetoId: { in: l.map((p) => p.id) }, modelo: false, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, _count: { _all: true } }).catch(() => []);
  return l.map((p) => ({ id: p.id, nome: p.nome, cor: p.cor, publico: p.publico, donoId: p.donoId, donoNome: p.donoNome, membros: p.membros || [], acesso: p.publico ? "TODOS" : (p.membros || []).length ? "SELECIONADOS" : "SO_EU", natureza: p.natureza === "PESSOAL" ? "PESSOAL" : "FUNCIONAL", abertas: n.find((x) => x.projetoId === p.id)?._count?._all || 0, podeEditar: p.donoId === u.id || ehMaster(u) }));
}
export async function salvarProjeto(b, u) {
  const nomeP = String(b.nome || "").trim().slice(0, 80);
  if (!nomeP) return { error: "Dê um nome ao projeto." };
  // v592 — todo projeto tem cor definida · projeto pessoal é sempre privado
  if (!/^#[0-9A-Fa-f]{6}$/.test(b.cor || "")) return { error: "Escolha a cor do projeto." };
  const cor = b.cor.toUpperCase();
  const natureza = b.natureza === "PESSOAL" ? "PESSOAL" : "FUNCIONAL";
  // v599 — acesso: TODOS (só funcional) | SELECIONADOS (dono + membros) | SO_EU
  let acesso = ["TODOS", "SELECIONADOS", "SO_EU"].includes(b.acesso) ? b.acesso : b.publico === false ? "SO_EU" : "TODOS";
  if (natureza === "PESSOAL" && acesso === "TODOS") acesso = "SO_EU";
  const publico = acesso === "TODOS";
  let membros = [];
  if (acesso === "SELECIONADOS") {
    const ids = [...new Set((Array.isArray(b.membros) ? b.membros : []).map(Number).filter(Boolean))];
    membros = ids.length ? (await prisma.usuario.findMany({ where: { id: { in: ids }, ativo: true }, select: { id: true } })).map((x) => x.id) : [];
  }
  if (b.id) {
    const p = await prisma.tarefaProjeto.findUnique({ where: { id: Number(b.id) } });
    if (!p) return { error: "Projeto não encontrado." };
    if (!(p.donoId === u.id || ehMaster(u))) return { error: "Só o dono do projeto altera." };
    membros = membros.filter((id) => id !== p.donoId);
    const up = await prisma.tarefaProjeto.update({ where: { id: p.id }, data: { nome: nomeP, cor, publico, natureza, membros } });
    // v599 — transporte entre pessoal e funcional: as tarefas vão junto
    if ((p.natureza === "PESSOAL") !== (natureza === "PESSOAL")) {
      if (natureza === "FUNCIONAL") await prisma.tarefa.updateMany({ where: { projetoId: p.id }, data: { natureza: "FUNCIONAL" } });
      // pessoal: só a tarefa que é da própria pessoa vira pessoal; atribuída por outro continua funcional, dentro do projeto
      else for (const t of await prisma.tarefa.findMany({ where: { projetoId: p.id }, select: { id: true, criadoPorId: true, responsavelId: true } }))
        if (!t.criadoPorId || t.criadoPorId === t.responsavelId) await prisma.tarefa.update({ where: { id: t.id }, data: { natureza: "PESSOAL", publica: false } });
    }
    return { ok: true, projeto: up };
  }
  return { ok: true, projeto: await prisma.tarefaProjeto.create({ data: { nome: nomeP, cor, publico, natureza, membros: membros.filter((id) => id !== u.id), donoId: u.id, donoNome: nome(u) } }) };
}
export async function excluirProjeto(id, u) {
  const p = await prisma.tarefaProjeto.findUnique({ where: { id: Number(id) || 0 } });
  if (!p) return { ok: true };
  if (!(p.donoId === u.id || ehMaster(u))) return { error: "Só o dono do projeto exclui." };
  await prisma.tarefa.updateMany({ where: { projetoId: p.id }, data: { projetoId: null } });
  await prisma.tarefaProjeto.update({ where: { id: p.id }, data: { ativo: false } });
  return { ok: true };
}

// ---------- v600: eventos com convidados ----------
const dataBR = (d) => iso(d).split("-").reverse().join("/");
export async function sincronizarConvites(t, ids, u) {
  const quer = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((id) => id && id !== t.responsavelId))];
  const ja = await prisma.tarefaConvite.findMany({ where: { tarefaId: t.id } });
  const sair = ja.filter((c) => !quer.includes(c.usuarioId)).map((c) => c.id);
  if (sair.length) await prisma.tarefaConvite.deleteMany({ where: { id: { in: sair } } });
  const novos = quer.filter((id) => !ja.some((c) => c.usuarioId === id));
  if (!novos.length) return;
  const us = await prisma.usuario.findMany({ where: { id: { in: novos }, ativo: true }, select: { id: true, nome: true, sobrenome: true, email: true } });
  const quando = `${dataBR(t.prazo)}${t.hora ? ` às ${t.hora}${t.horaFim ? `–${t.horaFim}` : ""}` : t.periodo === "TARDE" ? " (tarde)" : t.periodo === "MANHA" ? " (manhã)" : ""}`;
  for (const x of us) {
    await prisma.tarefaConvite.create({ data: { tarefaId: t.id, usuarioId: x.id, usuarioNome: nome(x) } }).catch(() => null);
    await avisar(u.id, x.id, `📅 CONVITE de ${nome(u)}: ${t.titulo} — ${quando}. Confirme aqui mesmo ou pela Agenda.`, { conviteTarefaId: t.id, tarefaId: t.id });
    // v608 — notificação no celular do convidado
    try { const { notificar } = await import("@/lib/push"); await notificar(x.id, { titulo: `📅 Convite: ${t.titulo}`, texto: `${nome(u)} convidou você — ${quando}. Toque para confirmar ou recusar.`, url: "/", tag: `convite-${t.id}` }); } catch {}
    if (x.email && (await emailDisponivel())) await enviarEmail({ para: x.email, assunto: `Convite: ${t.titulo} — ${quando}`,
      html: `<p>Olá, ${x.nome}.</p><p><b>${nome(u)}</b> convidou você para <b>${t.titulo}</b> em <b>${quando}</b>.</p>${t.descricao ? `<p>${String(t.descricao).replace(/</g, "&lt;").replace(/\n/g, "<br>")}</p>` : ""}<p>Abra a Agenda no sistema para <b>confirmar</b>, <b>recusar</b> ou <b>decidir depois</b>.</p>` }).catch(() => null);
  }
}
// pendências que aparecem no popup ao abrir a agenda: convites a responder (1x por dia) e, para o criador, eventos abaixo do efetivo (1x por dia)
export async function pendenciasAgenda(u) {
  const hoje = hojeSP();
  const aberto = { status: { notIn: ["CONCLUIDA", "CANCELADA"] }, excluidaEm: null, prazo: { gte: dUTC(hoje) } };
  const cs = await prisma.tarefaConvite.findMany({ where: { usuarioId: u.id, status: "PENDENTE", OR: [{ perguntadoEm: null }, { perguntadoEm: { not: hoje } }] } });
  const ts = cs.length ? await prisma.tarefa.findMany({ where: { id: { in: cs.map((c) => c.tarefaId) }, ...aberto } }) : [];
  const convites = ts.map((t) => ({ tarefaId: t.id, titulo: t.titulo, prazo: iso(t.prazo), hora: t.hora, horaFim: t.horaFim, periodo: t.periodo, criadoPorNome: t.criadoPorNome, descricao: t.descricao }))
    .sort((a, b) => a.prazo.localeCompare(b.prazo));
  const evs = await prisma.tarefa.findMany({ where: { criadoPorId: u.id, evento: true, efetivo: { gt: 0 }, ...aberto, OR: [{ efetivoAvisoEm: null }, { efetivoAvisoEm: { not: hoje } }] } });
  const cc = evs.length ? await prisma.tarefaConvite.findMany({ where: { tarefaId: { in: evs.map((t) => t.id) } } }) : [];
  const efetivo = evs.map((t) => { const l = cc.filter((c) => c.tarefaId === t.id); return { tarefaId: t.id, titulo: t.titulo, prazo: iso(t.prazo), hora: t.hora, efetivo: t.efetivo,
    confirmados: l.filter((c) => c.status === "CONFIRMADO").length, pendentes: l.filter((c) => c.status === "PENDENTE").map((c) => c.usuarioNome), recusados: l.filter((c) => c.status === "RECUSADO").length }; })
    .filter((x) => x.confirmados < x.efetivo).sort((a, b) => a.prazo.localeCompare(b.prazo));
  return { convites, efetivo };
}
export async function responderConvite(u, tarefaId, resp) {
  const c = await prisma.tarefaConvite.findUnique({ where: { tarefaId_usuarioId: { tarefaId: Number(tarefaId) || 0, usuarioId: u.id } } });
  if (!c) return { error: "Convite não encontrado." };
  if (resp === "DEPOIS") { await prisma.tarefaConvite.update({ where: { id: c.id }, data: { perguntadoEm: hojeSP() } }); return { ok: true }; }
  const status = resp === "CONFIRMAR" ? "CONFIRMADO" : resp === "RECUSAR" ? "RECUSADO" : null;
  if (!status) return { error: "Resposta inválida." };
  await prisma.tarefaConvite.update({ where: { id: c.id }, data: { status, respondidoEm: new Date(), perguntadoEm: hojeSP() } });
  const t = await prisma.tarefa.findUnique({ where: { id: c.tarefaId }, select: { id: true, titulo: true, criadoPorId: true, efetivo: true } });
  if (t) {
    const n = t.efetivo ? await prisma.tarefaConvite.count({ where: { tarefaId: t.id, status: "CONFIRMADO" } }) : 0;
    await avisar(u.id, t.criadoPorId, `${status === "CONFIRMADO" ? "✅" : "❌"} ${nome(u)} ${status === "CONFIRMADO" ? "confirmou presença" : "recusou"} em "${t.titulo}"${t.efetivo ? ` — ${n} de ${t.efetivo} confirmados` : ""}.`, { tarefaId: t.id });
  }
  return { ok: true };
}
export async function efetivoVisto(u, ids) {
  const l = (Array.isArray(ids) ? ids : []).map(Number).filter(Boolean);
  if (l.length) await prisma.tarefa.updateMany({ where: { id: { in: l }, criadoPorId: u.id }, data: { efetivoAvisoEm: hojeSP() } });
  return { ok: true };
}

// v561 — agenda: ordem das demandas no período (manhã/tarde) do dia, arrastando uma sobre a outra
export async function ordenar(ids, u) {
  const l = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(Boolean))].slice(0, 200);
  if (!l.length) return { ok: true };
  const ts = await prisma.tarefa.findMany({ where: { id: { in: l } } });
  const R = await projRestritos();
  const ok = new Set(ts.filter((t) => podeVer(t, u, R)).map((t) => t.id));
  let n = 0;
  for (const id of l) { if (!ok.has(id)) continue; n++; await prisma.tarefa.update({ where: { id }, data: { ordem: n } }); }
  return { ok: true };
}
