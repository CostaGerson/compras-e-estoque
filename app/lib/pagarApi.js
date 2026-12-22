// v1739 — API REST do contas a pagar para agentes externos (ex.: Muse).
//   Só traduz os campos: criar, editar, baixar e anexar passam pelas MESMAS rotas da tela (app/api/fin/titulos), com as regras dela.
//   Token individual no cabeçalho x-api-key (prefixo pag_). Permissões na chave: ler (sempre) · lançar e alterar · dar baixa. Não há exclusão.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { usuarioMaster } from "@/lib/fin";
import { POST as rotaCriar } from "@/app/api/fin/titulos/route";
import { PATCH as rotaMudar } from "@/app/api/fin/titulos/[id]/route";
import { tituloNort } from "@/lib/finNort";
import { hashB64 } from "@/lib/finHash";

export class ErroApi extends Error { constructor(status, msg, extra = {}) { super(msg); this.status = status; this.extra = extra; } }
const falha = (status, msg, extra) => { throw new ErroApi(status, msg, extra); };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const so = (s) => String(s || "").replace(/\D/g, "");
const semAc = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dataOk = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`)) && iso(`${s}T00:00:00Z`) === s;
const dUTC = (s) => new Date(`${s}T00:00:00Z`);
const tem = (b, k) => b[k] !== undefined;
const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const autor = (c) => `${nomeU(c.u)} (API · ${c.t.nome})`.slice(0, 120);

// ---------- tokens ----------
const hashDe = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
export async function gerarToken(usuarioId, { nome, podeAlterar, podeBaixar }) {
  const token = `pag_${crypto.randomBytes(32).toString("base64url")}`;
  await prisma.pagarApiToken.create({ data: { usuarioId, nome: String(nome || "").trim().slice(0, 60) || "Agente externo", hash: hashDe(token), final: token.slice(-4), podeAlterar: podeAlterar === true, podeBaixar: podeBaixar === true } });
  return { token };
}
export async function listarTokens(usuarioId) {
  const l = await prisma.pagarApiToken.findMany({ where: { usuarioId, revogadoEm: null }, orderBy: { id: "desc" } });
  return l.map((t) => ({ id: t.id, nome: t.nome, mascara: `pag_${"•".repeat(16)}${t.final}`, criadoEm: t.criadoEm, usadoEm: t.usadoEm, permissoes: ["ler", ...(t.podeAlterar ? ["lançar e alterar"] : []), ...(t.podeBaixar ? ["dar baixa"] : [])].join(" · ") }));
}
export async function revogarToken(id, usuarioId) {
  return (await prisma.pagarApiToken.updateMany({ where: { id: Number(id) || 0, usuarioId, revogadoEm: null }, data: { revogadoEm: new Date() } })).count > 0;
}
export async function ultimasAcoes(usuarioId) {
  const l = await prisma.pagarApiLog.findMany({ where: { usuarioId }, orderBy: { id: "desc" }, take: 20 });
  return l.map((a) => ({ id: a.id, acao: a.acao, tokenNome: a.tokenNome, em: a.em, alvo: a.tituloId ? ` a conta #${a.tituloId}` : a.comprovanteId ? ` o comprovante #${a.comprovanteId}` : "" }));
}
async function autenticar(req) {
  const k = String(req.headers.get("x-api-key") || "").trim();
  const t = k.length >= 20 ? await prisma.pagarApiToken.findUnique({ where: { hash: hashDe(k) } }) : null;
  const u = t && !t.revogadoEm ? await usuarioMaster(t.usuarioId) : null;
  if (!u) falha(401, "Token inválido, revogado ou ausente. Envie o token de contas a pagar (pag_…) no cabeçalho x-api-key.");
  if (!t.usadoEm || Date.now() - t.usadoEm.getTime() > 60e3) await prisma.pagarApiToken.update({ where: { id: t.id }, data: { usadoEm: new Date() } }).catch(() => null);
  return { u, t };
}
const exigir = (c, perm) => { if (!c.t[perm]) falha(403, `Esta chave não tem a permissão de ${perm === "podeBaixar" ? "dar baixa" : "lançar e alterar"}. Gere outra em Dados › Integrações › Contas a pagar.`); };
const auditar = ({ u, t }, acao, { tituloId, comprovanteId, detalhe } = {}) => prisma.pagarApiLog.create({ data: { usuarioId: u.id, tokenId: t.id, tokenNome: t.nome, acao, tituloId: tituloId || null, comprovanteId: comprovanteId || null, ...(detalhe ? { detalhe } : {}) } }).catch((e) => console.error("[pagar/api] auditoria:", acao, e.message));

export async function responder(req, fn) {
  try {
    const r = await fn(await autenticar(req));
    if (r instanceof Response) return r;
    const { status = 200, ...corpo } = r;
    return Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ErroApi) return Response.json({ error: e.message, ...e.extra }, { status: e.status });
    console.error("[pagar/api]", e);
    return Response.json({ error: "Erro interno. Consulte a conta antes de tentar de novo." }, { status: 500 });
  }
}
export async function corpoJson(req) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) falha(400, "Envie um objeto JSON no corpo da requisição.");
  return b;
}
// chama a rota da tela em nome do dono do token
async function daTela(rota, corpo, params) {
  const r = await rota(new Request("http://interno/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) }), { params });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) falha(r.status >= 500 ? 500 : r.status, j.error || "A operação foi recusada.");
  return j;
}
// uma escrita por vez em cada conta (baixa dupla, edição durante a baixa)
const fila = (globalThis.__pagarApiFila ||= new Set());
async function comTrava(k, fn) {
  if (fila.has(k)) falha(409, "Outra operação nesta conta está em andamento. Consulte a conta e tente de novo.");
  fila.add(k); try { return await fn(); } finally { fila.delete(k); }
}

// ---------- tradução ----------
const FORMA_IN = { PIX: "PIX", BOLETO: "BOLETO", TRANSFERENCIA: "TED", TED: "TED", CARTAO: "CARTAO", DINHEIRO: "DINHEIRO", DEBITO_AUTOMATICO: "DEBITO_AUTOMATICO", CHEQUE: "CHEQUE" };
const FORMA_OUT = { TED: "transferencia" };
const ehNort = (t) => /^NORT - /.test(t || "");
const tipoAnexo = (a) => a.tipo || (/^COMPROVANTE/i.test(a.nome) ? "comprovante" : "outro");
const SEL_ANEXO = { id: true, tituloId: true, nome: true, mime: true, tamanho: true, tipo: true, createdAt: true };

async function saidas(ts) {
  if (!ts.length) return [];
  const ids = ts.map((t) => t.id);
  const [contas, peds, anexos, semana] = await Promise.all([
    prisma.finConta.findMany({ select: { id: true, codigo: true, nome: true } }),
    prisma.finTituloPedido.findMany({ where: { tituloId: { in: ids } }, orderBy: { id: "asc" } }),
    prisma.finTituloAnexo.findMany({ where: { tituloId: { in: ids } }, select: SEL_ANEXO, orderBy: { id: "asc" } }),
    prisma.finSemanaItem.findMany({ where: { tituloId: { in: ids } }, select: { tituloId: true }, distinct: ["tituloId"] }),
  ]);
  const nums = [...new Set(peds.map((p) => p.pedidoNumero))];
  const pv = nums.length ? Object.fromEntries((await prisma.pedidoVenda.findMany({ where: { numero: { in: nums } }, select: { numero: true, cliente: true } })).map((p) => [p.numero, p.cliente])) : {};
  const cx = Object.fromEntries(contas.map((c) => [c.id, c])), sem = new Set(semana.map((s) => s.tituloId)), hoje = hojeSP();
  return ts.map((t) => {
    const valor = Number(t.valor), venc = iso(t.vencimento);
    return {
      id: t.id, empresa: ehNort(t.titulo) ? "NORT" : "MERIDIAN", titulo: t.titulo, fornecedor: { nome: t.parceiro, documento: t.documento || null },
      valor, vencimento: venc, competencia: t.competencia,
      status: t.status === "PAGO" ? "paga" : t.status === "CANCELADO" ? "cancelada" : venc < hoje ? "vencida" : "aberta",
      previsao: !!t.previsao, recorrente: !!t.recorrenciaId, conta_da_semana: sem.has(t.id), protestada: !!t.protesto,
      forma_pagamento: t.formaPagamento ? FORMA_OUT[t.formaPagamento] || t.formaPagamento.toLowerCase() : null, chave_pix: t.chavePix || null, documento: t.numeroDoc || null,
      rateio: (Array.isArray(t.rateio) ? t.rateio : []).map((r) => ({ conta_caixa: cx[r.contaId]?.codigo || String(r.contaId), nome: cx[r.contaId]?.nome || null, percentual: Number(r.pct) })),
      pedidos_vinculados: peds.filter((p) => p.tituloId === t.id).map((p) => ({ numero: p.pedidoNumero, cliente: pv[p.pedidoNumero] || null, valor: Number(p.valor), percentual: valor ? r2((Number(p.valor) / valor) * 100) : 0 })),
      observacao: t.observacao || null, critica: t.critica || null,
      anexos: anexos.filter((a) => a.tituloId === t.id).map((a) => ({ id: a.id, nome: a.nome, tipo: tipoAnexo(a), mime: a.mime, tamanho: a.tamanho, url: `/api/financeiro/contas-pagar/${t.id}/anexos/${a.id}` })),
      pagamento: t.status === "PAGO" ? { data: iso(t.dataPagamento), valor: t.valorPago != null ? Number(t.valorPago) : valor, forma: t.formaPagamento ? FORMA_OUT[t.formaPagamento] || t.formaPagamento.toLowerCase() : null, ...(ehNort(t.titulo) ? { pago_por: t.pagoPor || null } : {}) } : null,
      criado_por: t.criadoPorNome || null, criado_em: t.createdAt, atualizado_por: t.atualizadoPorNome || null, atualizado_em: t.updatedAt,
    };
  });
}
const completa = async (id) => (await saidas([await prisma.finTitulo.findUnique({ where: { id } })]))[0];
async function achar(id) {
  const n = /^\d{1,9}$/.test(String(id)) ? Number(id) : 0;
  const t = n ? await prisma.finTitulo.findUnique({ where: { id: n } }) : null;
  if (!t || t.tipo !== "PAGAR") falha(404, "Conta a pagar não encontrada.");
  return t;
}
const daSemana = (id) => prisma.finSemanaItem.count({ where: { tituloId: id } });

const texto = (b, k, max, obrig) => {
  if (!tem(b, k)) { if (obrig) falha(400, `${k} é obrigatório.`); return undefined; }
  if (b[k] !== null && typeof b[k] !== "string") falha(400, `${k} deve ser texto.`);
  const v = String(b[k] ?? "").trim();
  if (obrig && !v) falha(400, `${k} é obrigatório.`);
  if (v.length > max) falha(400, `${k}: no máximo ${max} caracteres.`);
  return v;
};
const dinheiro = (b, k, { obrig, zero } = {}) => {
  if (!tem(b, k) || b[k] === null) { if (obrig) falha(400, `${k} é obrigatório.`); return undefined; }
  if (typeof b[k] !== "number" || !Number.isFinite(b[k])) falha(400, `${k} deve ser número, com ponto nos centavos (ex.: 1250.5).`);
  if (Math.abs(b[k] - r2(b[k])) > 1e-6) falha(400, `${k}: use no máximo 2 casas decimais.`);
  if (zero ? b[k] < 0 : b[k] <= 0) falha(400, `${k} deve ser maior${zero ? " ou igual a" : " que"} zero.`);
  if (b[k] >= 1e10) falha(400, `${k} fora do limite.`);
  return r2(b[k]);
};
const data = (b, k, obrig) => {
  if (!tem(b, k)) { if (obrig) falha(400, `${k} é obrigatório (AAAA-MM-DD).`); return undefined; }
  if (!dataOk(b[k])) falha(400, `${k} deve ser uma data válida em AAAA-MM-DD.`);
  return b[k];
};
const booleano = (b, k) => { if (!tem(b, k)) return undefined; if (typeof b[k] !== "boolean") falha(400, `${k} deve ser true ou false.`); return b[k]; };
const forma = (b) => {
  if (!tem(b, "forma_pagamento")) return undefined;
  if (b.forma_pagamento === null) return null;
  const f = FORMA_IN[semAc(b.forma_pagamento).replace(/\s+/g, "_")];
  if (!f) falha(400, "forma_pagamento inválida.", { opcoes: ["pix", "boleto", "transferencia", "cartao", "dinheiro", "debito_automatico", "cheque"] });
  return f;
};
function pix(b) {
  const c = texto(b, "chave_pix", 600);
  if (c === undefined || !c) { if (!c && b.tipo_chave_pix) falha(400, "tipo_chave_pix veio sem chave_pix."); return c; }
  const tipo = b.tipo_chave_pix == null ? null : semAc(b.tipo_chave_pix).toLowerCase(), d = so(c);
  if (!tipo) return c;
  const ok = { cpf: d.length === 11, cnpj: d.length === 14, telefone: d.length >= 10 && d.length <= 13, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c), aleatoria: /^[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}$/i.test(c) }[tipo];
  if (ok === undefined) falha(400, "tipo_chave_pix inválido.", { opcoes: ["cpf", "cnpj", "telefone", "email", "aleatoria"] });
  if (!ok) falha(400, `chave_pix não parece ser do tipo ${tipo}.`);
  return tipo === "telefone" ? `+${d.length <= 11 ? "55" : ""}${d}` : tipo === "cpf" || tipo === "cnpj" ? d : c;
}
async function rateioDe(b, obrig) {
  if (!tem(b, "rateio")) { if (obrig) falha(400, "rateio é obrigatório: informe a conta-caixa e o percentual (somando 100). Veja GET /api/financeiro/contas-caixa."); return undefined; }
  if (!Array.isArray(b.rateio) || !b.rateio.length) falha(400, "rateio deve ser uma lista com pelo menos uma conta-caixa. Veja GET /api/financeiro/contas-caixa.");
  const contas = await prisma.finConta.findMany(), out = [];
  for (const r of b.rateio) {
    const cod = String(r?.conta_caixa ?? "").trim(), c = contas.find((x) => x.codigo === cod);
    if (!c) falha(400, `Conta-caixa "${cod}" não existe: envie o código em conta_caixa. Veja GET /api/financeiro/contas-caixa.`);
    if (!c.ativo) falha(400, `A conta-caixa ${c.codigo} ${c.nome} está inativa.`);
    if (out.some((x) => x.contaId === c.id)) falha(400, `A conta-caixa ${c.codigo} está repetida no rateio.`);
    if (typeof r.percentual !== "number" || !(r.percentual > 0)) falha(400, `Informe o percentual (número) da conta-caixa ${c.codigo}.`);
    out.push({ contaId: c.id, pct: r2(r.percentual) });
  }
  const s = r2(out.reduce((a, x) => a + x.pct, 0));
  if (Math.abs(s - 100) > 0.01) falha(400, `O rateio soma ${s}% e precisa somar 100%.`);
  return out;
}
// percentual → valor de cada pedido (os centavos que sobram vão no último)
function pedidosDe(b, total) {
  if (!tem(b, "pedidos")) return undefined;
  if (b.pedidos === null) return [];
  if (!Array.isArray(b.pedidos)) falha(400, "pedidos deve ser uma lista de { numero, percentual }.");
  const l = b.pedidos.map((p) => { const numero = String(p?.numero ?? "").trim(); if (!numero) falha(400, "Informe o numero de cada pedido."); if (typeof p.percentual !== "number" || !(p.percentual > 0)) falha(400, `Informe o percentual (número) do pedido ${numero}.`); return { numero, pct: p.percentual }; });
  if (!l.length) return [];
  const s = r2(l.reduce((a, x) => a + x.pct, 0));
  if (Math.abs(s - 100) > 0.01) falha(400, `Os percentuais dos pedidos somam ${s}% e precisam somar 100%.`);
  let acc = 0;
  return l.map((x, i) => { const valor = i === l.length - 1 ? r2(total - acc) : r2((total * x.pct) / 100); acc = r2(acc + valor); return { numero: x.numero, valor, manual: false }; });
}
async function conferirPedidos(l) {
  if (!l?.length) return;
  const ok = new Set((await prisma.pedidoVenda.findMany({ where: { numero: { in: l.map((x) => x.numero) } }, select: { numero: true } })).map((p) => p.numero));
  const falta = l.filter((x) => !ok.has(x.numero)).map((x) => x.numero);
  if (falta.length) falha(404, `Pedido não encontrado: ${falta.join(", ")}.`);
}
// a chave PIX da conta fica no cadastro do fornecedor: trocar uma chave conhecida exige confirmação
async function conferirPix(b, fornecedor, chave) {
  if (!chave || /^000201/.test(chave.replace(/\s/g, ""))) return;
  const k = (await prisma.finConfig.findUnique({ where: { chave: `PIX|${semEsp(fornecedor)}` } }).catch(() => null))?.valor;
  const n = (s) => (/@/.test(s) ? s.toLowerCase() : s.replace(/[^0-9a-z]/gi, "").toLowerCase().replace(/^55(?=\d{11}$)/, ""));
  if (k && n(k) !== n(chave) && b.confirmar_troca_pix !== true) falha(409, `A chave PIX é diferente da que está no cadastro de ${semEsp(fornecedor)}. Confirme com o usuário e envie confirmar_troca_pix: true.`, { chave_cadastrada: k });
}
const semEsp = (s) => String(s || "").trim().toUpperCase();
const COMUNS = ["titulo", "valor", "vencimento", "documento", "previsao", "forma_pagamento", "chave_pix", "tipo_chave_pix", "confirmar_troca_pix", "rateio", "pedidos", "observacao", "recalcular_frete", "recalcular_comissao"];
const avisosDe = (b, campos) => [
  ...Object.keys(b).filter((k) => !campos.includes(k)).map((k) => `Campo "${k}" ignorado: não existe nesta operação.`),
  ...["recalcular_frete", "recalcular_comissao"].filter((k) => b[k] === true).map((k) => `${k} ignorado: a tela do contas a pagar também não recalcula; o vínculo com o pedido já leva a despesa para a DRE do pedido.`),
];
const comAvisos = (l) => (l.length ? { avisos: l } : {});

// ---------- leitura ----------
export async function listar(c, sp) {
  const st = (sp.get("status") || "todas").toLowerCase(), hoje = hojeSP();
  if (!["aberta", "paga", "vencida", "cancelada", "todas"].includes(st)) falha(400, "status inválido.", { opcoes: ["aberta", "paga", "vencida", "cancelada", "todas"] });
  const w = { tipo: "PAGAR" }, e = [];
  if (st === "aberta" || st === "vencida") w.status = "ABERTO"; else if (st === "paga") w.status = "PAGO"; else if (st === "cancelada") w.status = "CANCELADO"; else w.status = { not: "CANCELADO" };
  if (st === "vencida") e.push({ vencimento: { lt: dUTC(hoje) } });
  for (const [k, op] of [["vencimento_de", "gte"], ["vencimento_ate", "lte"]]) { const v = sp.get(k); if (v) { if (!dataOk(v)) falha(400, `${k} deve ser AAAA-MM-DD.`); e.push({ vencimento: { [op]: dUTC(v) } }); } }
  const emp = sp.get("empresa") && semAc(sp.get("empresa"));
  if (emp) { if (!["MERIDIAN", "NORT"].includes(emp)) falha(400, "empresa deve ser meridian ou nort."); e.push(emp === "NORT" ? { titulo: { startsWith: "NORT - " } } : { NOT: { titulo: { startsWith: "NORT - " } } }); }
  const f = sp.get("fornecedor")?.trim();
  if (f) { const d = so(f); e.push({ OR: [{ parceiro: { contains: f, mode: "insensitive" } }, { titulo: { contains: f, mode: "insensitive" } }, ...(d.length >= 8 ? [{ documento: { contains: d } }] : [])] }); }
  if (sp.get("documento")) e.push({ numeroDoc: { contains: sp.get("documento").trim(), mode: "insensitive" } });
  if (sp.get("pedido")) e.push({ id: { in: (await prisma.finTituloPedido.findMany({ where: { pedidoNumero: sp.get("pedido").trim() }, select: { tituloId: true } })).map((x) => x.tituloId) } });
  if (sp.get("previsao")) { if (!["true", "false"].includes(sp.get("previsao"))) falha(400, "previsao deve ser true ou false."); w.previsao = sp.get("previsao") === "true"; }
  const por = Math.min(200, Math.max(1, Number(sp.get("por_pagina")) || 100)), pag = Math.max(1, Number(sp.get("pagina")) || 1), where = { ...w, AND: e };
  const [total, soma, l] = await Promise.all([prisma.finTitulo.count({ where }), prisma.finTitulo.aggregate({ where, _sum: { valor: true } }), prisma.finTitulo.findMany({ where, orderBy: [{ vencimento: "asc" }, { id: "asc" }], skip: (pag - 1) * por, take: por })]);
  return { total, valor_total: r2(soma._sum.valor), pagina: pag, por_pagina: por, contas: await saidas(l) };
}
export async function ver(c, id) { return { conta: await completa((await achar(id)).id) }; }
export async function contasCaixa(c, sp) {
  const q = semAc(sp.get("busca"));
  const l = await prisma.finConta.findMany({ where: { ativo: true }, orderBy: { codigo: "asc" } });
  return { contas_caixa: l.filter((x) => (sp.get("todas") === "true" || x.codigo.startsWith("2")) && (!q || semAc(`${x.codigo} ${x.nome}`).includes(q))).map((x) => ({ codigo: x.codigo, nome: x.nome })) };
}
export async function verPedido(c, numero) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero).trim() }, select: { numero: true, cliente: true, total: true, status: true, emissao: true } });
  if (!p) falha(404, "Pedido não encontrado.");
  return { pedido: { numero: p.numero, cliente: p.cliente, valor: r2(p.total), status: p.status, emissao: iso(p.emissao) } };
}

// ---------- escrita ----------
export async function criar(c, b) {
  exigir(c, "podeAlterar");
  const avisos = avisosDe(b, [...COMUNS, "empresa", "fornecedor_nome", "fornecedor_documento", "client_request_id", "permitir_duplicada"]);
  const crid = b.client_request_id ?? null;
  if (crid !== null && (typeof crid !== "string" || !crid || crid.length > 200)) falha(400, "client_request_id deve ser um texto de até 200 caracteres.");
  const ja = async () => {
    const p = await prisma.pagarApiPedido.findUnique({ where: { usuarioId_clientRequestId: { usuarioId: c.u.id, clientRequestId: crid } } });
    if (!p) return null;
    if (!p.tituloId) falha(409, "Uma criação com este client_request_id ainda está em andamento. Consulte a lista antes de tentar com outro.");
    const t = await prisma.finTitulo.findUnique({ where: { id: p.tituloId }, select: { id: true } });
    if (!t) falha(409, "A conta criada com este client_request_id foi excluída no ERP.");
    return { status: 200, duplicada: true, conta: await completa(t.id) };
  };
  if (crid) { const r = await ja(); if (r) return r; }
  const emp = b.empresa == null ? "MERIDIAN" : semAc(b.empresa);
  if (!["MERIDIAN", "NORT"].includes(emp)) falha(400, "empresa deve ser meridian ou nort.");
  let titulo = texto(b, "titulo", 200, true).toUpperCase(); if (emp === "NORT") titulo = tituloNort(titulo);
  const parceiro = texto(b, "fornecedor_nome", 200, true).toUpperCase(), doc = so(texto(b, "fornecedor_documento", 30));
  if (doc && ![11, 14].includes(doc.length)) falha(400, "fornecedor_documento deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos).");
  const valor = dinheiro(b, "valor", { obrig: true }), vencimento = data(b, "vencimento", true), numeroDoc = texto(b, "documento", 80) || null;
  const rateio = await rateioDe(b, true), pedidos = pedidosDe(b, valor), chavePix = pix(b), formaPagamento = forma(b);
  await conferirPedidos(pedidos); await conferirPix(b, parceiro, chavePix);
  if (b.permitir_duplicada !== true) {
    const igual = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", status: { not: "CANCELADO" }, AND: [{ OR: [{ parceiro: { equals: parceiro, mode: "insensitive" } }, ...(doc ? [{ documento: doc }] : [])] },
      { OR: [{ valor, vencimento: dUTC(vencimento) }, ...(numeroDoc ? [{ numeroDoc, valor }] : [])] }] }, select: { id: true } });
    if (igual) falha(409, `Já existe a conta #${igual.id} deste fornecedor com o mesmo valor e vencimento (ou documento). Atualize a existente ou envie permitir_duplicada: true.`, { conta_existente: await completa(igual.id) });
  }
  let ped = null;
  if (crid) {
    try { ped = await prisma.pagarApiPedido.create({ data: { usuarioId: c.u.id, clientRequestId: crid } }); }
    catch (e) { if (e?.code !== "P2002") throw e; const r = await ja(); if (r) return r; throw e; }
  }
  let n;
  try {
    n = await daTela(rotaCriar, { usuarioId: c.u.id, tipo: "PAGAR", titulo, parceiro, documento: doc || null, valor, vencimento, numeroDoc, previsao: booleano(b, "previsao") === true, rateio, observacao: texto(b, "observacao", 3000) || null, formaPagamento, chavePix, ...(pedidos ? { pedidos } : {}) });
  } catch (e) { if (ped && e instanceof ErroApi && e.status < 500) await prisma.pagarApiPedido.delete({ where: { id: ped.id } }).catch(() => null); throw e; }
  if (ped) await prisma.pagarApiPedido.update({ where: { id: ped.id }, data: { tituloId: n.id } });
  await prisma.finTitulo.update({ where: { id: n.id }, data: { criadoPorNome: autor(c) } });
  await auditar(c, "CRIOU", { tituloId: n.id, detalhe: { valor, vencimento, ...(crid ? { client_request_id: crid } : {}) } });
  return { status: 201, conta: await completa(n.id), ...comAvisos(avisos) };
}

export async function alterar(c, id, b) {
  exigir(c, "podeAlterar");
  const t0 = await achar(id);
  return comTrava(t0.id, async () => {
    const t = await achar(id), avisos = avisosDe(b, [...COMUNS]);
    if (tem(b, "status") || tem(b, "pagamento")) falha(400, "Para registrar o pagamento use POST /api/financeiro/contas-pagar/{id}/baixar.");
    const usados = Object.keys(b).filter((k) => COMUNS.includes(k) && !["confirmar_troca_pix", "tipo_chave_pix", "recalcular_frete", "recalcular_comissao"].includes(k));
    if (!usados.length) falha(400, "Nenhum campo para alterar.");
    if (t.status !== "ABERTO" && !(t.status === "PAGO" && usados.every((k) => k === "observacao"))) falha(409, t.status === "PAGO" ? "Conta já paga: pela API só dá para mudar a observação e anexar documentos." : `Conta ${t.status.toLowerCase()}: não pode ser alterada pela API.`);
    const d = {}, set = (k, v) => { if (v !== undefined) d[k] = v; };
    if (tem(b, "titulo")) { const x = texto(b, "titulo", 200, true).toUpperCase(); d.titulo = ehNort(t.titulo) ? tituloNort(x) : x; }
    set("valor", dinheiro(b, "valor")); set("numeroDoc", texto(b, "documento", 80)); set("previsao", booleano(b, "previsao")); set("formaPagamento", forma(b)); set("observacao", texto(b, "observacao", 3000));
    const ch = pix(b); await conferirPix(b, t.parceiro, ch); set("chavePix", ch);
    set("rateio", await rateioDe(b, false));
    const v = data(b, "vencimento");
    if (d.valor !== undefined && d.valor !== r2(t.valor)) {
      if (t.protesto) falha(409, "Conta protestada: o valor é ajustado pela tela do contas a pagar.");
      if (await daSemana(t.id)) falha(409, "Conta da semana (freelancers/terceirizados): o valor vem dos lançamentos de cada pessoa. Ajuste pela tela.");
    }
    const ps = pedidosDe(b, d.valor ?? Number(t.valor)); await conferirPedidos(ps); set("pedidos", ps);
    // recorrente mantém a competência (senão o mês seria recriado) e conta já reprogramada guarda o histórico
    if (v && v !== iso(t.vencimento)) { if (t.vencimentoOriginal || (t.recorrenciaId && v.slice(0, 7) !== t.competencia)) d.reprogramado = v; else d.vencimento = v; }
    if (Object.keys(d).length) await daTela(rotaMudar, { usuarioId: c.u.id, acao: "editar", ...d }, { id: String(t.id) });
    await prisma.finTitulo.update({ where: { id: t.id }, data: { atualizadoPorNome: autor(c) } });
    await auditar(c, "EDITOU", { tituloId: t.id, detalhe: { campos: usados, antes: { valor: Number(t.valor), vencimento: iso(t.vencimento), documento: t.numeroDoc, previsao: t.previsao } } });
    return { conta: await completa(t.id), ...comAvisos(avisos) };
  });
}

export async function baixar(c, id, b) {
  exigir(c, "podeBaixar");
  const t0 = await achar(id);
  return comTrava(t0.id, async () => {
    const t = await achar(id), avisos = avisosDe(b, ["data_pagamento", "valor_pago", "forma_pagamento", "conta_bancaria", "observacao", "multa", "juros", "desconto", "pago_por"]);
    if (t.status === "PAGO") falha(409, `Conta já baixada em ${iso(t.dataPagamento)} por R$ ${brl(t.valorPago ?? t.valor)}.`);
    if (t.status !== "ABERTO") falha(409, `Conta ${t.status.toLowerCase()}: não pode ser baixada.`);
    if (await daSemana(t.id)) falha(409, "Conta da semana (freelancers/terceirizados): a baixa é por pessoa. Use os comprovantes pendentes ou a tela.");
    const dt = data(b, "data_pagamento", true); if (dt > hojeSP()) falha(400, "data_pagamento não pode ser futura.");
    const multa = dinheiro(b, "multa", { zero: true }) || 0, juros = dinheiro(b, "juros", { zero: true }) || 0, desconto = dinheiro(b, "desconto", { zero: true }) || 0;
    const devido = r2(Number(t.valor) + multa + juros - desconto), pago = dinheiro(b, "valor_pago", { obrig: true }), f = forma(b);
    if (!(devido > 0)) falha(400, "O desconto é maior que o valor da conta.");
    if (Math.abs(pago - devido) > 0.005) falha(400, `valor_pago (R$ ${brl(pago)}) não fecha com a conta: valor R$ ${brl(t.valor)} + multa R$ ${brl(multa)} + juros R$ ${brl(juros)} − desconto R$ ${brl(desconto)} = R$ ${brl(devido)}. A API não aceita baixa parcial; informe a diferença em multa, juros ou desconto.`, { valor_devido: devido });
    let pagoPor;
    if (ehNort(t.titulo)) { pagoPor = semAc(b.pago_por); if (!["MERIDIAN", "NORT"].includes(pagoPor)) falha(400, "Conta da NORT: informe pago_por (meridian = empréstimo à NORT, ou nort)."); }
    const banco = texto(b, "conta_bancaria", 80), obs = texto(b, "observacao", 500);
    await daTela(rotaMudar, { usuarioId: c.u.id, acao: "baixar", dataPagamento: dt, valorPago: pago, ...(pagoPor ? { pagoPor } : {}) }, { id: String(t.id) });
    const nota = [`BAIXA PELA API EM ${dt.split("-").reverse().join("/")}`, multa && `MULTA R$ ${brl(multa)}`, juros && `JUROS R$ ${brl(juros)}`, desconto && `DESCONTO R$ ${brl(desconto)}`, banco && `CONTA ${banco.toUpperCase()}`, obs].filter(Boolean).join(", ");
    await prisma.finTitulo.update({ where: { id: t.id }, data: { atualizadoPorNome: autor(c), observacao: [t.observacao, nota].filter(Boolean).join(" · ").slice(0, 4000), ...(f ? { formaPagamento: f } : {}) } });
    await auditar(c, "BAIXOU", { tituloId: t.id, detalhe: { data: dt, valor: Number(t.valor), valor_pago: pago, multa, juros, desconto, conta_bancaria: banco || null } });
    return { conta: await completa(t.id), ...comAvisos(avisos) };
  });
}

const TIPOS_ARQ = [["application/pdf", (h) => h.startsWith("25504446")], ["image/jpeg", (h) => h.startsWith("ffd8ff")], ["image/png", (h) => h.startsWith("89504e47")], ["image/webp", (h) => h.startsWith("52494646") && h.slice(16, 24) === "57454250"], ["image/heic", (h) => h.slice(8, 16) === "66747970"]];
export async function anexar(c, id, req) {
  exigir(c, "podeAlterar");
  const t = await achar(id);
  let nome, tipo, buf;
  if (/multipart\/form-data/i.test(req.headers.get("content-type") || "")) {
    const fd = await req.formData().catch(() => falha(400, "Formulário inválido.")), a = fd.get("arquivo");
    if (!a || typeof a.arrayBuffer !== "function") falha(400, "Envie o arquivo no campo arquivo.");
    nome = fd.get("nome") || a.name; tipo = fd.get("tipo"); buf = Buffer.from(await a.arrayBuffer());
  } else {
    const b = await corpoJson(req); nome = b.nome; tipo = b.tipo;
    if (typeof b.conteudo_base64 !== "string") falha(400, "Envie nome, tipo e conteudo_base64 (ou multipart com o campo arquivo).");
    buf = Buffer.from(b.conteudo_base64.split(",").pop(), "base64");
  }
  nome = String(nome || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").trim().slice(0, 180); tipo = String(tipo || "outro").toLowerCase();
  if (!nome) falha(400, "Informe o nome do arquivo.");
  if (!["fatura", "comprovante", "outro"].includes(tipo)) falha(400, "tipo deve ser fatura, comprovante ou outro.");
  if (!buf.length) falha(400, "Arquivo vazio."); if (buf.length > 15 * 1048576) falha(413, "Arquivo maior que 15 MB.");
  const mime = TIPOS_ARQ.find(([, f]) => f(buf.subarray(0, 16).toString("hex")))?.[0]; if (!mime) falha(400, "Envie PDF ou imagem (JPG, PNG, WEBP ou HEIC).");
  if (tipo === "comprovante" && !/^COMPROVANTE /i.test(nome)) nome = `COMPROVANTE ${nome}`;   // mesmo nome da tela: sai junto se o pagamento for estornado
  const conteudo = buf.toString("base64"), hash = hashB64(conteudo);
  const igual = await prisma.finTituloAnexo.findFirst({ where: { tituloId: t.id, hash }, select: { id: true } });
  const a = igual || await prisma.finTituloAnexo.create({ data: { tituloId: t.id, nome, tipo, mime, tamanho: buf.length, conteudo, hash, criadoPorNome: autor(c) }, select: { id: true } });
  if (!igual) await auditar(c, "ANEXOU", { tituloId: t.id, detalhe: { anexo: a.id, nome, tipo } });
  return { status: igual ? 200 : 201, anexo_id: a.id, ...(igual ? { duplicado: true } : {}), conta: await completa(t.id) };
}
export async function anexos(c, id) { return { anexos: (await completa((await achar(id)).id)).anexos }; }
export async function baixarAnexo(c, id, anexoId) {
  const t = await achar(id), a = /^\d{1,9}$/.test(String(anexoId)) ? await prisma.finTituloAnexo.findFirst({ where: { id: Number(anexoId), tituloId: t.id } }) : null;
  if (!a) falha(404, "Anexo não encontrado.");
  return new Response(Buffer.from(a.conteudo, "base64"), { headers: { "Content-Type": a.mime || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.nome)}` } });
}

// ---------- comprovantes do celular ----------
const numPend = (id) => (/^\d{1,9}$/.test(String(id)) ? Number(id) : 0);
async function pendente(id) {
  const p = await prisma.finComprovanteEnvio.findUnique({ where: { id: numPend(id) }, select: { id: true, status: true, dados: true } });
  if (!p) falha(404, "Comprovante não encontrado (já foi rejeitado ou não existe).");
  if (p.status !== "PENDENTE") falha(409, "Este comprovante já foi resolvido.");
  return p;
}
export async function pendentes() {
  const l = await (await import("@/lib/finComprovanteCel")).listarPendentes();
  const s = (o) => (o ? { alvo: o.k, conta_id: o.id, titulo: o.titulo, fornecedor: o.parceiro, valor: Number(o.valor), vencimento: o.vencimento || null, status: String(o.status || "ABERTO").toLowerCase() } : null);
  return { pendentes: l.map((p) => ({ id: p.id, valor: p.dados?.valor ?? null, data: p.dados?.data ?? null, favorecido: p.dados?.favorecido ?? null, tipo: p.dados?.tipo ?? null, enviado_por: p.enviadoPor, enviado_em: p.em, motivo: p.motivo, conta_sugerida: s(p.sugerida), opcoes: (p.opcoes || []).map(s) })) };
}
export async function rejeitar(c, id) {
  exigir(c, "podeAlterar");
  const p = await pendente(id);
  await comTrava(`c${p.id}`, async () => (await import("@/lib/finComprovanteCel")).rejeitarPendente(p.id));
  await auditar(c, "REJEITOU", { comprovanteId: p.id, detalhe: { valor: p.dados?.valor ?? null, data: p.dados?.data ?? null, favorecido: p.dados?.favorecido ?? null } });
  return { ok: true, id: p.id, situacao: "rejeitado" };
}
export async function confirmar(c, id, b) {
  exigir(c, "podeBaixar");
  const p = await pendente(id), dt = data(b, "data"), valor = dinheiro(b, "valor");
  let alvo = b.alvo;
  if (alvo != null) { if (!/^[TI]:\d{1,9}$/.test(String(alvo))) falha(400, "alvo inválido: use o que veio em conta_sugerida ou opcoes."); }
  else { if (!Number.isInteger(b.conta_id)) falha(400, "Informe conta_id (ou o alvo que veio em conta_sugerida)."); alvo = `T:${b.conta_id}`; }
  if (alvo.startsWith("T:")) { const t = await achar(alvo.slice(2)); if (t.status === "CANCELADO") falha(409, "Conta cancelada."); }
  return comTrava(`c${p.id}`, async () => {
    let r; try { r = await (await import("@/lib/finComprovanteCel")).confirmarPendente(p.id, { alvo, data: dt, valor }, c.u); } catch (e) { falha(400, e.message); }
    const tid = (await prisma.finComprovanteEnvio.findUnique({ where: { id: p.id }, select: { tituloId: true } }))?.tituloId;
    await auditar(c, "CONFIRMOU", { comprovanteId: p.id, tituloId: tid, detalhe: { alvo } });
    return { ok: true, mensagem: r.texto, conta: tid ? await completa(tid) : null };
  });
}

// documentação mostrada em Dados → Integrações → Contas a pagar
const B = "/api/financeiro";
export const ENDPOINTS = [
  { metodo: "GET", caminho: `${B}/contas-pagar`, query: "?fornecedor=copasa&previsao=true&vencimento_de=2027-01-01&vencimento_ate=2027-01-31", desc: "Lista. Filtros: empresa, status (aberta, paga, vencida, cancelada, todas), fornecedor, documento, vencimento_de/ate, pedido, previsao, pagina, por_pagina (até 200)" },
  { metodo: "GET", caminho: `${B}/contas-pagar/{id}`, desc: "Uma conta completa" },
  { metodo: "POST", caminho: `${B}/contas-pagar`, desc: "Lança uma conta (permissão: lançar e alterar). Com client_request_id, repetir o envio não duplica", corpo: { client_request_id: "frete-26115015-1", titulo: "Frete pedido 26115015", fornecedor_nome: "Transportadora X", valor: 350.5, vencimento: "2027-01-05", forma_pagamento: "pix", rateio: [{ conta_caixa: "2111320", percentual: 100 }], pedidos: [{ numero: "26115015", percentual: 100 }] } },
  { metodo: "PATCH", caminho: `${B}/contas-pagar/{id}`, desc: "Muda só os campos enviados (permissão: lançar e alterar). Conta paga: só observacao", corpo: { valor: 512.33, vencimento: "2027-01-10", documento: "FAT-123", previsao: false } },
  { metodo: "POST", caminho: `${B}/contas-pagar/{id}/baixar`, desc: "Registra o pagamento total (permissão: dar baixa). Diferença só com multa, juros ou desconto", corpo: { data_pagamento: "2026-12-22", valor_pago: 520.33, multa: 8, forma_pagamento: "pix", conta_bancaria: "Bradesco" } },
  { metodo: "POST", caminho: `${B}/contas-pagar/{id}/anexos`, desc: "Anexa PDF ou imagem até 15 MB: JSON como no exemplo, ou multipart (arquivo, tipo). tipo: fatura, comprovante ou outro. GET lista; GET …/anexos/{anexo_id} baixa o arquivo", corpo: { nome: "fatura.pdf", tipo: "fatura", conteudo_base64: "JVBERi0x..." } },
  { metodo: "GET", caminho: `${B}/comprovantes-pendentes`, desc: "Comprovantes do celular aguardando confirmação, com a conta sugerida" },
  { metodo: "POST", caminho: `${B}/comprovantes-pendentes/{id}/confirmar`, desc: "Baixa a conta com o comprovante (permissão: dar baixa)", corpo: { conta_id: 1234 } },
  { metodo: "POST", caminho: `${B}/comprovantes-pendentes/{id}/rejeitar`, desc: "Exclui o comprovante pendente, sem mexer em conta (permissão: lançar e alterar)" },
  { metodo: "GET", caminho: `${B}/contas-caixa`, query: "?busca=frete", desc: "Contas-caixa ativas para o rateio (todas=true inclui as de receita)" },
  { metodo: "GET", caminho: `${B}/pedidos/{numero}`, desc: "Confere se o pedido existe: cliente, valor e situação" },
];
export const CAMPOS_DOC = [
  ["titulo", "obrigatório ao criar"], ["fornecedor_nome", "obrigatório ao criar; não precisa ter cadastro"], ["fornecedor_documento", "CPF ou CNPJ, opcional"], ["empresa", "meridian (padrão) ou nort"],
  ["valor", "número com ponto: 1250.5"], ["vencimento", "AAAA-MM-DD"], ["rateio", "obrigatório ao criar: [{ conta_caixa: código, percentual }], somando 100"], ["pedidos", "[{ numero, percentual }], somando 100; [] tira o vínculo"],
  ["forma_pagamento", "pix, boleto, transferencia, cartao, dinheiro, debito_automatico ou cheque"], ["chave_pix", "com tipo_chave_pix (cpf, cnpj, telefone, email, aleatoria). Diferente da cadastrada → 409 até enviar confirmar_troca_pix: true"],
  ["documento", "número da fatura ou NF"], ["previsao", "true ou false"], ["observacao", "texto; no PATCH substitui a anterior"], ["permitir_duplicada", "true para lançar mesmo havendo conta igual"], ["pago_por", "na baixa de conta da NORT: meridian ou nort"],
];
