// v1466 — Conector do Claude (servidor MCP remoto, transporte Streamable HTTP, só JSON-RPC por POST).
//   Cada usuário gera no "Meu perfil" um link secreto /api/mcp/<token>; o Claude (app do celular, por voz)
//   usa o link como conector personalizado e age COMO esse usuário: tarefas (listar, ver, criar, adiar,
//   concluir) e caixa de entrada (ler, enviar, marcar como lida). As regras de permissão são as do ERP.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { FERRAMENTAS_GERAL, ehGeral, executarGeral, geralLigado } from "@/lib/mcpGeral";   // v1783

const VERSOES = ["2025-06-18", "2025-03-26", "2024-11-05"];
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somaDia = (s, n) => new Date(new Date(`${s}T00:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10);
const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
const semAc = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
const DATA = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "AAAA-MM-DD" };

// ---------- token do link ----------
export const hashToken = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
export async function gerarToken(usuarioId) {
  const token = crypto.randomBytes(24).toString("base64url");
  await prisma.usuario.update({ where: { id: usuarioId }, data: { mcpTokenHash: hashToken(token), mcpCriadoEm: new Date() } });
  return token;
}
export async function usuarioDoToken(token) {
  if (!token || String(token).length < 20) return null;
  const u = await prisma.usuario.findUnique({ where: { mcpTokenHash: hashToken(token) }, select: { id: true } });
  if (!u) return null;
  const { usuarioAtivo } = await import("@/lib/tarefas");
  return usuarioAtivo(u.id);
}

// ---------- ferramentas ----------
const T = (t, hoje) => ({
  id: t.id, titulo: t.titulo, prazo: t.prazo, ...(t.inicio ? { inicio: t.inicio } : {}), ...(t.hora ? { hora: t.hora } : {}),
  status: t.status, tipo: t.tipo, setor: t.setor, responsavel: t.responsavelNome, criadaPor: t.criadoPorNome,
  ...(t.status !== "CONCLUIDA" && t.prazo < hoje ? { diasAtraso: Math.round((new Date(hoje) - new Date(t.prazo)) / 864e5) } : {}),
  ...(t.recorrenciaTexto ? { recorrencia: t.recorrenciaTexto } : {}), ...(t.bloqueada ? { bloqueada: true } : {}),
});

const FERRAMENTAS = [
  { name: "listar_tarefas", title: "Listar tarefas",
    description: "Lista as tarefas (demandas) do usuário no ERP da Meridian. situacao: 'atrasadas' (abertas com prazo antes de hoje), 'pendentes' (abertas ou em andamento) ou 'todas'. Datas em AAAA-MM-DD; o fuso é o de São Paulo. escopo: 'minhas' (eu sou o responsável), 'agenda' (minhas + que criei para outros), 'todas' (tudo que posso ver, inclusive liderados).",
    inputSchema: { type: "object", properties: { situacao: { type: "string", enum: ["atrasadas", "pendentes", "todas"] }, de: DATA, ate: DATA, escopo: { type: "string", enum: ["minhas", "agenda", "todas"] }, limite: { type: "integer", minimum: 1, maximum: 300 } } },
    annotations: { readOnlyHint: true } },
  { name: "ver_tarefa", title: "Ver tarefa", description: "Detalhes de uma tarefa pelo id: descrição, subtarefas, retorno e dependências.",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] }, annotations: { readOnlyHint: true } },
  { name: "listar_pessoas", title: "Listar pessoas", description: "Usuários ativos do ERP (id, nome, setor) — use para achar o responsável de uma tarefa ou o destinatário de uma mensagem.",
    inputSchema: { type: "object", properties: { busca: { type: "string" } } }, annotations: { readOnlyHint: true } },
  { name: "alterar_tarefa", title: "Alterar tarefa",
    description: "Altera uma tarefa: novo prazo (reagendar), hora, título, descrição, tipo (PADRAO/URGENTE) ou responsável. Só quem criou, o responsável ou o master podem.",
    inputSchema: { type: "object", properties: { id: { type: "integer" }, prazo: DATA, hora: { type: "string", pattern: "^\\d{2}:\\d{2}$" }, titulo: { type: "string" }, descricao: { type: "string" }, tipo: { type: "string", enum: ["PADRAO", "URGENTE"] }, responsavelId: { type: "integer" } }, required: ["id"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true } },
  { name: "concluir_tarefa", title: "Concluir tarefa", description: "Marca a tarefa como concluída, com um retorno opcional (avisa quem criou).",
    inputSchema: { type: "object", properties: { id: { type: "integer" }, retorno: { type: "string" } }, required: ["id"] },
    annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "criar_tarefa", title: "Criar tarefa",
    description: "Cria uma tarefa. Sem responsável, fica para o próprio usuário. setor: GESTAO, COMERCIAL, FINANCEIRO, PRODUCAO, RH ou LOGISTICA (sem informar, usa o do responsável).",
    inputSchema: { type: "object", properties: { titulo: { type: "string" }, prazo: DATA, descricao: { type: "string" }, responsavelId: { type: "integer" }, setor: { type: "string", enum: ["GESTAO", "COMERCIAL", "FINANCEIRO", "PRODUCAO", "RH", "LOGISTICA"] }, tipo: { type: "string", enum: ["PADRAO", "URGENTE"] }, hora: { type: "string", pattern: "^\\d{2}:\\d{2}$" } }, required: ["titulo", "prazo"] },
    annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "caixa_de_entrada", title: "Caixa de entrada", description: "Mensagens recebidas na caixa de entrada do ERP (não arquivadas), das mais novas para as mais antigas.",
    inputSchema: { type: "object", properties: { apenasNaoLidas: { type: "boolean" }, limite: { type: "integer", minimum: 1, maximum: 100 } } }, annotations: { readOnlyHint: true } },
  { name: "enviar_mensagem", title: "Enviar mensagem",
    description: "Envia uma mensagem pela caixa de entrada do ERP, em nome do usuário. Informe paraId (de listar_pessoas) ou o nome do destinatário.",
    inputSchema: { type: "object", properties: { paraId: { type: "integer" }, para: { type: "string", description: "nome do destinatário" }, texto: { type: "string" } }, required: ["texto"] },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
  { name: "marcar_mensagem_lida", title: "Marcar mensagem como lida", description: "Marca uma mensagem recebida como lida.",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true } },
  // v1618 — FPP para a skill de lançamento de pedido (só leitura; sem custos nem margem)
  { name: "buscar_fpp", title: "Buscar FPP",
    description: "Dados de uma ou mais FPPs (fichas de precificação) pelo número: item, cliente, tecido, cor, personalizações, valor unitário proposto, quantidade, condição de pagamento e lead time. Não traz custos nem margem. Só para comercial, diretoria e master.",
    inputSchema: { type: "object", properties: { numeros: { type: "array", items: { type: "integer" }, minItems: 1, maxItems: 30, description: "números das FPPs (ex.: [175, 170])" } }, required: ["numeros"] },
    annotations: { readOnlyHint: true } },
  { name: "listar_fpps", title: "Listar FPPs",
    description: "Procura FPPs por cliente, item ou negociação (as mais novas primeiro). Devolve número, item, cliente, valor proposto e data. Só para comercial, diretoria e master.",
    inputSchema: { type: "object", properties: { busca: { type: "string" }, limite: { type: "integer", minimum: 1, maximum: 50 } }, required: ["busca"] },
    annotations: { readOnlyHint: true } },
];

// ---------- FPP (v1618) ----------
async function podeVerFpp(u) {
  const { gerencial, tipoDe } = await import("@/lib/acesso");
  return gerencial(u) || tipoDe(u) === "COMERCIAL";
}
const SEL_FPP = { numero: true, tipo: true, item: true, nomeComercial: true, clienteNome: true, negociacao: true, qtde: true,
  condicaoPagamento: true, leadTime: true, valorProposto: true, totalItem: true, entradas: true, criadoPorNome: true, createdAt: true };
function fppSaida(f) {
  const e = f.entradas && typeof f.entradas === "object" ? f.entradas : {};
  const pers = (Array.isArray(e.personalizacoes) ? e.personalizacoes : []).filter((p) => p && p.metodo)
    .map((p) => ({ metodo: p.metodo, local: p.local || null, largura: p.largura ?? null, altura: p.altura ?? null, ...(p.obs ? { obs: p.obs } : {}) }));
  return {
    numero: f.numero, numeroFormatado: f.numero ? String(f.numero).padStart(5, "0") : null, tipo: f.tipo, item: f.item,
    nomeComercial: f.nomeComercial, cliente: f.clienteNome, negociacao: f.negociacao,
    tecido: e.nomeArtigo ? String(e.nomeArtigo).toUpperCase() : null, cor: e.artigoDet?.cor || null,
    ...(e.nomeArtigoForro ? { forro: String(e.nomeArtigoForro).toUpperCase() } : {}),
    personalizacoes: pers, qtde: f.qtde, valorUnitario: f.valorProposto, valorTotal: f.totalItem,
    condicaoPagamento: f.condicaoPagamento, leadTimeDias: f.leadTime, criadaPor: f.criadoPorNome, criadaEm: f.createdAt,
  };
}

async function pessoas(busca) {
  const { usuariosParaTarefa } = await import("@/lib/tarefas");
  const l = await usuariosParaTarefa();
  const b = semAc(busca);
  return b ? l.filter((x) => b.split(/\s+/).every((p) => semAc(x.nome).includes(p))) : l;
}

async function executar(nome, a, u) {
  const L = await import("@/lib/tarefas");
  const hoje = hojeSP();
  if (nome === "listar_tarefas") {
    const sit = a.situacao || "pendentes";
    const de = a.de || null, ate = a.ate || (sit === "atrasadas" ? somaDia(hoje, -1) : null);
    let l = await L.listar(u, { de, ate, escopo: a.escopo || "agenda", incluirConcluidas: sit === "todas" });
    if (sit === "atrasadas") l = l.filter((t) => ["ABERTA", "EM_ANDAMENTO"].includes(t.status) && t.prazo < hoje);
    const lim = Math.min(300, Number(a.limite) || 150);
    return { hoje, total: l.length, tarefas: l.slice(0, lim).map((t) => T(t, hoje)), ...(l.length > lim ? { aviso: `Mostrando ${lim} de ${l.length}.` } : {}) };
  }
  if (nome === "ver_tarefa") {
    const t = await L.detalhe(a.id, u);
    if (!t) return { error: "Tarefa não encontrada ou privada." };
    return { ...T(t, hoje), descricao: t.descricao, subtarefas: t.subtarefas, retorno: t.retorno, concluidaEm: t.concluidaEm, concluidaPor: t.concluidaPorNome,
      dependencias: (t.deps || []).map((d) => ({ id: d.id, titulo: d.titulo, status: d.status })), arquivos: (t.arquivos || []).map((x) => x.nome) };
  }
  if (nome === "listar_pessoas") return { pessoas: (await pessoas(a.busca)).map((x) => ({ id: x.id, nome: x.nome, setor: x.setor })) };
  if (nome === "alterar_tarefa") {
    const b = {};
    for (const k of ["prazo", "hora", "titulo", "descricao", "tipo", "responsavelId"]) if (a[k] !== undefined && a[k] !== null && a[k] !== "") b[k] = a[k];
    if (!Object.keys(b).length) return { error: "Nada para alterar." };
    const r = await L.editar(a.id, b, u);
    return r.error ? r : { ok: true, tarefa: T({ ...r.tarefa, prazo: r.tarefa.prazo.toISOString().slice(0, 10), inicio: null }, hoje) };
  }
  if (nome === "concluir_tarefa") return L.concluir(a.id, a.retorno, u);
  if (nome === "criar_tarefa") {
    const respId = Number(a.responsavelId) || u.id;
    const resp = (await pessoas()).find((x) => x.id === respId);
    if (!resp) return { error: "Responsável não encontrado." };
    const r = await L.criar({ titulo: a.titulo, prazo: a.prazo, descricao: a.descricao, responsavelId: respId, setor: a.setor || resp.setorTarefa, tipo: a.tipo, hora: a.hora }, u);
    return r.error ? r : { ok: true, id: r.tarefa?.id, titulo: r.tarefa?.titulo, prazo: a.prazo, responsavel: resp.nome };
  }
  if (nome === "caixa_de_entrada") {
    const l = await prisma.mensagem.findMany({ where: { paraId: u.id, arquivada: false, excluidaEm: null, ...(a.apenasNaoLidas ? { lida: false } : {}) },
      orderBy: { createdAt: "desc" }, take: Math.min(100, Number(a.limite) || 30), include: { de: { select: { nome: true, sobrenome: true } } } });
    const naoLidas = await prisma.mensagem.count({ where: { paraId: u.id, arquivada: false, excluidaEm: null, lida: false } });
    return { naoLidas, mensagens: l.map((m) => ({ id: m.id, de: nomeU(m.de), em: m.createdAt, lida: m.lida, texto: m.texto, ...(m.tarefaId ? { tarefaId: m.tarefaId } : {}) })) };
  }
  if (nome === "enviar_mensagem") {
    const texto = String(a.texto || "").trim();
    if (!texto) return { error: "Escreva a mensagem." };
    let para = null;
    if (a.paraId) para = (await pessoas()).find((x) => x.id === Number(a.paraId)) || null;
    else if (a.para) {
      const l = await pessoas(a.para);
      if (l.length > 1) return { error: "Mais de uma pessoa com esse nome — escolha pelo id.", opcoes: l.map((x) => ({ id: x.id, nome: x.nome, setor: x.setor })) };
      para = l[0] || null;
    }
    if (!para) return { error: "Destinatário não encontrado. Use listar_pessoas." };
    if (para.id === u.id) return { error: "O destinatário é você mesmo." };
    const m = await prisma.mensagem.create({ data: { deId: u.id, paraId: para.id, texto: texto.slice(0, 8000), etiqueta: "COMUNICACAO" } });
    try { const { notificar } = await import("@/lib/push"); await notificar(para.id, { titulo: `💬 ${nomeU(u)}`, texto: texto.slice(0, 180), url: "/", tag: `msg-${m.id}` }); } catch {}
    return { ok: true, id: m.id, para: para.nome };
  }
  if (nome === "marcar_mensagem_lida") {
    const r = await prisma.mensagem.updateMany({ where: { id: Number(a.id) || 0, paraId: u.id }, data: { lida: true } });
    return r.count ? { ok: true } : { error: "Mensagem não encontrada." };
  }
  if (nome === "buscar_fpp" || nome === "listar_fpps") {
    if (!(await podeVerFpp(u))) return { error: "Sem permissão para ver FPPs (só comercial, diretoria e master)." };
    if (nome === "buscar_fpp") {
      const nums = [...new Set((Array.isArray(a.numeros) ? a.numeros : [a.numeros]).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 30);
      if (!nums.length) return { error: "Informe o número da FPP." };
      await (await import("@/lib/fppNumero")).garantirNumeros();
      const l = await prisma.fpp.findMany({ where: { numero: { in: nums } }, select: SEL_FPP });
      const achadas = new Set(l.map((f) => f.numero));
      const faltam = nums.filter((n) => !achadas.has(n));
      return { fpps: nums.filter((n) => achadas.has(n)).map((n) => fppSaida(l.find((f) => f.numero === n))), ...(faltam.length ? { naoEncontradas: faltam } : {}) };
    }
    const b = String(a.busca || "").trim();
    if (!b) return { error: "Informe o que procurar." };
    const ci = { contains: b, mode: "insensitive" };
    const l = await prisma.fpp.findMany({ where: { OR: [{ clienteNome: ci }, { item: ci }, { nomeComercial: ci }, { negociacao: ci }] },
      orderBy: { createdAt: "desc" }, take: Math.min(50, Number(a.limite) || 20),
      select: { numero: true, item: true, nomeComercial: true, clienteNome: true, valorProposto: true, qtde: true, createdAt: true } });
    return { fpps: l.map((f) => ({ numero: f.numero, item: f.item, nomeComercial: f.nomeComercial, cliente: f.clienteNome, valorUnitario: f.valorProposto, qtde: f.qtde, criadaEm: f.createdAt })) };
  }
  return { error: `Ferramenta desconhecida: ${nome}` };
}

// ---------- JSON-RPC ----------
const res = (id, result) => ({ jsonrpc: "2.0", id, result });
const err = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function tratar(msg, u) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(msg?.id, -32600, "Requisição inválida");
  const { id, method, params = {} } = msg;
  if (id === undefined) return null;   // notificação (ex.: notifications/initialized)
  if (method === "initialize") {
    const v = VERSOES.includes(params.protocolVersion) ? params.protocolVersion : VERSOES[0];
    return res(id, { protocolVersion: v, capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "erp-meridian", title: "ERP Meridian", version: "1783" },
      instructions: `Conector do ERP da Meridian, conectado como ${nomeU(u)}. Tarefas (demandas), caixa de entrada e consulta de FPPs (buscar_fpp / listar_fpps, só leitura). Datas em AAAA-MM-DD, fuso de São Paulo. Antes de enviar mensagem, criar, alterar ou concluir tarefa, confirme com o usuário.${(await geralLigado(u)) ? " Acesso geral ligado: consultar_sistema lê qualquer área, alterar_sistema grava, acao_sensivel exclui, cancela ou envia (só depois do sim do usuário)." : ""}` });
  }
  if (method === "ping") return res(id, {});
  if (method === "tools/list") return res(id, { tools: (await geralLigado(u)) ? [...FERRAMENTAS, ...FERRAMENTAS_GERAL] : FERRAMENTAS });
  if (method === "tools/call") {
    if (ehGeral(params.name)) {   // v1783 — só texto: não repete a resposta em structuredContent
      try { const r = await executarGeral(params.name, params.arguments || {}, u); return res(id, { content: [{ type: "text", text: JSON.stringify(r ?? null) }], isError: !!r?.error }); }
      catch (e) { console.log("mcp/", params.name, e); return res(id, { content: [{ type: "text", text: `Erro: ${String(e.message || e).split("\n").filter(Boolean).slice(-1)[0]}` }], isError: true }); }
    }
    if (!FERRAMENTAS.some((f) => f.name === params.name)) return err(id, -32602, `Ferramenta desconhecida: ${params.name}`);
    try {
      const r = await executar(params.name, params.arguments || {}, u);
      return res(id, { content: [{ type: "text", text: JSON.stringify(r) }], structuredContent: r, isError: !!r?.error });
    } catch (e) {
      console.log("mcp/", params.name, e);
      return res(id, { content: [{ type: "text", text: `Erro: ${String(e.message || e).split("\n").filter(Boolean).slice(-1)[0]}` }], isError: true });
    }
  }
  if (method === "resources/list") return res(id, { resources: [] });
  if (method === "prompts/list") return res(id, { prompts: [] });
  return err(id, -32601, `Método não suportado: ${method}`);
}
