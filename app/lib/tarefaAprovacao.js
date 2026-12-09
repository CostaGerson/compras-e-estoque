// v757 — demandas para o arte finalista passam por aprovação de quem criou:
//   criamos a demanda (com arquivos) → o arte finalista anexa os arquivos de resposta e envia para aprovação →
//   quem criou recebe uma demanda de APROVAÇÃO no dia (com os arquivos) → aprova (fim) ou reprova com instruções
//   (a demanda original volta a ficar em aberto para o arte finalista) → o processo se repete.
import { prisma } from "@/lib/prisma";

const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
const hojeSP = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const dUTC = (s) => new Date(String(s).slice(0, 10) + "T00:00:00Z");
const msg = (deId, paraId, texto, tarefaId = null) => (deId && paraId && deId !== paraId ? prisma.mensagem.create({ data: { deId, paraId, texto: texto.slice(0, 2000), ...(tarefaId ? { tarefaId } : {}) } }).catch(() => null) : null);   // v918 — tarefaId

// demandas abertas antigas para o arte finalista, criadas por outra pessoa, entram no fluxo (uma vez por processo)
let ajustado = false;
export async function ajustarAprovacoesAntigas() {
  if (ajustado) return; ajustado = true;
  await prisma.$executeRawUnsafe(`UPDATE "Tarefa" t SET "aprovacao" = jsonb_build_object('etapa', 'EXECUCAO', 'solicitanteId', t."criadoPorId", 'solicitanteNome', t."criadoPorNome", 'rodada', 1, 'desdeArquivoId', 0)
    FROM "Usuario" r WHERE r."id" = t."responsavelId" AND r."setor" = 'ARTE' AND t."criadoPorId" IS NOT NULL AND t."criadoPorId" <> t."responsavelId"
      AND t."aprovacao" IS NULL AND t."layout" IS NULL AND t."modelo" = false AND COALESCE(t."evento", false) = false AND t."status" IN ('ABERTA', 'EM_ANDAMENTO')`).catch((e) => console.log("aprovacao/ajuste:", e.message));
}

// arquivos de resposta da rodada: os anexados depois do envio anterior
export async function arquivosDaRodada(t) {
  const desde = Number(t.aprovacao?.desdeArquivoId) || 0;
  // na demanda original, só contam os anexados pelo responsável (os de quem pediu são o briefing)
  const so = t.aprovacao?.etapa === "APROVACAO" ? {} : { criadoPorNome: t.responsavelNome || undefined };
  return prisma.tarefaArquivo.findMany({ where: { tarefaId: t.id, id: { gt: desde }, ...so }, select: { id: true, nome: true, mime: true, tamanho: true, criadoPorNome: true }, orderBy: { id: "asc" } });
}

// v788 — histórico por versão: cada envio para aprovação é uma versão (V1, V2…) com os arquivos enviados e a decisão
export async function versoesAprovacao(t) {
  const origemId = t.aprovacao?.etapa === "APROVACAO" ? Number(t.aprovacao.origemId) || 0 : t.id;
  if (!origemId) return [];
  const l = await prisma.tarefa.findMany({ where: { aprovacao: { path: ["origemId"], equals: origemId } }, orderBy: { id: "asc" },
    select: { id: true, createdAt: true, concluidaEm: true, concluidaPorNome: true, status: true, aprovacao: true,
      arquivos: { select: { id: true, nome: true, mime: true, tamanho: true }, orderBy: { id: "asc" } } } });
  return l.map((x, i) => ({ tarefaId: x.id, versao: Number(x.aprovacao?.rodada) || i + 1, enviadoEm: x.createdAt, enviadoPor: x.aprovacao?.executorNome || null,
    decisao: x.aprovacao?.decisao || null, motivo: x.aprovacao?.motivo || null, decididoEm: x.aprovacao?.decisao ? x.concluidaEm : null,
    decididoPor: x.aprovacao?.decisao ? x.concluidaPorNome : null, arquivos: x.arquivos }));
}

// v1432 — artes de personalização DTF/SUBLIMAÇÃO (arte de produção para o sistema do Gerson) são aprovadas pelo GERSON,
//   não por quem pediu. O layout do pedido continua com o vendedor (fluxo de layout, à parte).
const semAc = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export async function ehArteDtfSublimacao(t) {
  if (/\(SILK\/BORDADO/.test(semAc(t.titulo))) return false;   // v1433 — demanda separada de silk/bordado: aprova quem pediu
  if (/\(DTF\/SUBLIMA/.test(semAc(t.titulo))) return true;
  const txt = semAc(`${t.titulo || ""} ${t.descricao || ""}`);
  if (/\bDTF\b|SUBLIMA/.test(txt)) return true;
  const nums = [...new Set((txt.match(/\b2\d{7}\b/g) || []))];
  if (!nums.length) return false;
  if (await prisma.personalizacaoDemanda.findFirst({ where: { pedidoNumero: { in: nums } }, select: { id: true } }).catch(() => null)) return true;
  const { metodosDoItem } = await import("@/lib/personalizacaoExt");
  const pps = await prisma.pp.findMany({ where: { numero: { in: nums } }, include: { itens: true } }).catch(() => []);
  const fIds = [...new Set(pps.flatMap((p) => p.itens.map((i) => i.fppId)).filter(Boolean))];
  const F = Object.fromEntries((fIds.length ? await prisma.fpp.findMany({ where: { id: { in: fIds } }, select: { id: true, numero: true, entradas: true } }).catch(() => []) : []).map((f) => [f.id, f]));
  return pps.some((p) => p.itens.some((i) => { try { return metodosDoItem(i, i.fppId ? F[i.fppId] : null).size > 0 || [...metodosDoItem(i, i.fppId ? F[i.fppId] : null)].length > 0; } catch { return false; } }));
}
// v1433 — outras personalizações (silk, bordado…) na mesma demanda: essas continuam com quem pediu (Maycon)
export async function temOutrasPersonalizacoes(t) {
  if (/\(DTF\/SUBLIMA/.test(semAc(t.titulo))) return false;   // v1433 — demanda separada: só DTF/sublimação
  const re = /\bSILK\b|SERIGRAF|BORDAD|TRANSFER|ESTAMPARIA/;
  const txt = semAc(`${t.titulo || ""} ${t.descricao || ""}`);
  if (re.test(txt)) return true;
  const nums = [...new Set((txt.match(/\b2\d{7}\b/g) || []))];
  if (!nums.length) return false;
  const its = await prisma.ppItem.findMany({ where: { pp: { numero: { in: nums } } }, select: { aplicacoes: true, parametrosJson: true } }).catch(() => []);
  return its.some((i) => re.test(semAc(JSON.stringify(i.aplicacoes || "")) + " " + semAc(i.parametrosJson || "")));
}
export async function aprovadorArte(t) {
  if (!(await ehArteDtfSublimacao(t))) return null;
  const us = await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true, ativo: true } });
  return us.find((x) => semAc(x.nome).split(" ")[0] === "GERSON") || null;
}

export async function enviarParaAprovacao(t, u) {
  const A = t.aprovacao || {};
  if (A.etapa !== "EXECUCAO") return { error: "Esta demanda não está aguardando envio para aprovação." };
  if (t.responsavelId !== u.id && !u.isMaster) return { error: "Só o responsável envia para aprovação." };
  await (await import("@/lib/arquivos")).garantirDiscoTarefa({ tarefaId: t.id });   // v1038 — a cópia leva só a marca arq:
  const arqs = await prisma.tarefaArquivo.findMany({ where: { tarefaId: t.id, id: { gt: Number(A.desdeArquivoId) || 0 }, criadoPorNome: t.responsavelNome || undefined }, orderBy: { id: "asc" } });   // só os do responsável
  if (!arqs.length) return { error: "Anexe os arquivos de resposta antes de enviar para aprovação." };
  const solicit = await prisma.usuario.findUnique({ where: { id: Number(A.solicitanteId) || 0 }, select: { id: true, nome: true, sobrenome: true, ativo: true } });
  // v1432/v1433 — DTF/sublimação: o Gerson aprova essa parte; silk, bordado e o resto continuam com quem pediu (Maycon)
  const gerson = await aprovadorArte(t).catch(() => null);
  const outros = gerson ? await temOutrasPersonalizacoes(t).catch(() => false) : false;
  const aprovadores = gerson ? [{ u: gerson, parte: "DTF/SUBLIMAÇÃO" }, ...(outros && solicit?.ativo && solicit.id !== gerson.id ? [{ u: solicit, parte: "SILK/BORDADO E DEMAIS" }] : [])] : [{ u: solicit, parte: null }];
  if (aprovadores.some((x) => !x.u?.ativo)) return { error: "Quem pediu a demanda não está mais ativo." };
  const rodada = Number(A.rodada) || 1;
  const varios = aprovadores.length > 1;
  const ids = [];
  for (const { u: sol, parte } of aprovadores) {
    const ap = await prisma.tarefa.create({ data: {
      titulo: `APROVAÇÃO${parte && (varios || gerson) ? ` (${parte})` : ""} · ${t.titulo}`.slice(0, 200),
      descricao: `${nomeU(u)} enviou ${arqs.length} arquivo(s) de resposta${rodada > 1 ? ` (rodada ${rodada})` : ""}.${parte ? ` Aprove a parte de ${parte}${varios ? ` (a outra parte é aprovada por ${aprovadores.filter((x) => x.u.id !== sol.id).map((x) => nomeU(x.u)).join(", ")})` : ""}.` : ""} Confira e aprove ou reprove (com as instruções).`,
      setor: t.setor, responsavelId: sol.id, responsavelNome: nomeU(sol), criadoPorId: u.id, criadoPorNome: nomeU(u),
      prazo: dUTC(hojeSP()), tipo: t.tipo === "URGENTE" ? "URGENTE" : "PADRAO", publica: false, natureza: "FUNCIONAL", lembreteMin: null, projetoId: t.projetoId || null,
      aprovacao: { etapa: "APROVACAO", origemId: t.id, rodada, solicitanteId: sol.id, solicitanteNome: nomeU(sol), executorId: u.id, executorNome: nomeU(u), parte: parte || null },
    } });
    for (const a2 of arqs) await prisma.tarefaArquivo.create({ data: { tarefaId: ap.id, nome: a2.nome, mime: a2.mime, tamanho: a2.tamanho, conteudo: a2.conteudo, criadoPorNome: a2.criadoPorNome, aplicacao: a2.aplicacao || null } });   // v1470 — leva a arte de cada arquivo
    ids.push(ap.id);
    try { await (await import("@/lib/tarefaArte")).vincularArte(ap.id); } catch (e) { console.log("aprovação/vincular arte:", e.message); }   // v1470
    await msg(u.id, sol.id, `🖼 ${nomeU(u)} enviou para aprovação${parte ? ` (${parte})` : ""}: ${t.titulo} (${arqs.length} arquivo(s)). Está na sua agenda de hoje.`, ap.id);
  }
  try { const { fecharSessoes } = await import("@/lib/tarefas"); await fecharSessoes({ tarefaId: t.id }); } catch {}
  await prisma.tarefa.update({ where: { id: t.id }, data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: nomeU(u), emAndamentoDesde: null,
    retorno: `Enviado para aprovação de ${aprovadores.map((x) => `${nomeU(x.u)}${x.parte && varios ? ` (${x.parte})` : ""}`).join(" e ")}${rodada > 1 ? ` (rodada ${rodada})` : ""}.`, aprovacao: { ...A, etapa: "AGUARDANDO", aprovacaoId: ids[0], aprovacaoIds: ids } } });
  return { ok: true, aprovacaoId: ids[0], aprovacaoIds: ids };
}

export async function decidirAprovacao(t, u, aprovar, motivo) {
  const A = t.aprovacao || {};
  if (A.etapa !== "APROVACAO") return { error: "Esta demanda não é de aprovação." };
  if (t.status === "CONCLUIDA") return { error: "Aprovação já decidida." };
  if (t.responsavelId !== u.id && !u.isMaster) return { error: "Só quem pediu decide a aprovação." };
  const orig = await prisma.tarefa.findUnique({ where: { id: Number(A.origemId) || 0 } });
  const inst = String(motivo || "").trim();
  if (!aprovar && inst.length < 3) return { error: "Escreva as instruções para o arte finalista." };
  if (aprovar) {
    await prisma.tarefa.update({ where: { id: t.id }, data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: nomeU(u), retorno: "APROVADO", aprovacao: { ...A, decisao: "APROVADO" } } });
    // v1433 — com mais de um aprovador (DTF/sublimação × silk/bordado), só fica aprovado quando todos aprovarem
    const outrasAbertas = orig ? (Array.isArray(orig.aprovacao?.aprovacaoIds) ? orig.aprovacao.aprovacaoIds : []).filter((x) => Number(x) !== t.id) : [];
    const pend = outrasAbertas.length ? await prisma.tarefa.findMany({ where: { id: { in: outrasAbertas.map(Number) }, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, select: { id: true, responsavelNome: true } }) : [];
    if (orig && pend.length) {
      await prisma.tarefa.update({ where: { id: orig.id }, data: { retorno: `${String(orig.retorno || "").split(" · ")[0]} · aprovado${A.parte ? ` (${A.parte})` : ""} por ${nomeU(u)}; aguardando ${pend.map((x) => x.responsavelNome).join(", ")}.`.slice(0, 4000) } });
      await msg(u.id, orig.responsavelId || A.executorId, `✅ APROVADO${A.parte ? ` (${A.parte})` : ""} por ${nomeU(u)}: ${orig.titulo} — falta ${pend.map((x) => x.responsavelNome).join(", ")}.`, orig.id);
      return { ok: true, aguardando: pend.length };
    }
    if (orig) await prisma.tarefa.update({ where: { id: orig.id }, data: { retorno: `Aprovado por ${nomeU(u)}${Number(A.rodada) > 1 ? ` (rodada ${A.rodada})` : ""}.`, aprovacao: { ...(orig.aprovacao || {}), etapa: "APROVADO", aprovadoEm: new Date().toISOString() } } });
    await msg(u.id, orig?.responsavelId || A.executorId, `✅ APROVADO por ${nomeU(u)}: ${orig?.titulo || t.titulo}`, orig?.id || t.id);
    return { ok: true };
  }
  await prisma.tarefa.update({ where: { id: t.id }, data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: nomeU(u), retorno: `REPROVADO: ${inst}`, aprovacao: { ...A, decisao: "REPROVADO", motivo: inst } } });
  if (orig) {
    // v1433 — reprovou uma parte: a outra aprovação da mesma rodada sai da agenda (a rodada volta inteira para o arte finalista)
    const outras = (Array.isArray(orig.aprovacao?.aprovacaoIds) ? orig.aprovacao.aprovacaoIds : []).map(Number).filter((x) => x !== t.id);
    if (outras.length) await prisma.tarefa.updateMany({ where: { id: { in: outras }, status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, data: { status: "CANCELADA", retorno: `RODADA REPROVADA POR ${nomeU(u)}${A.parte ? ` (${A.parte})` : ""}: ${inst}`.slice(0, 4000) } }).catch(() => null);
    const ultimo = await prisma.tarefaArquivo.findFirst({ where: { tarefaId: orig.id }, orderBy: { id: "desc" }, select: { id: true } });
    const Ao = orig.aprovacao || {};
    const rod = (Number(Ao.rodada) || 1) + 1;
    await prisma.tarefa.update({ where: { id: orig.id }, data: {
      status: "ABERTA", concluidaEm: null, concluidaPorNome: null, retorno: null, prazo: dUTC(hojeSP()),
      descricao: `${String(orig.descricao || "").split("\n⚠ REPROVADO")[0]}\n⚠ REPROVADO por ${nomeU(u)} (rodada ${rod - 1}): ${inst}`.slice(0, 5000),
      aprovacao: { ...Ao, etapa: "EXECUCAO", rodada: rod, desdeArquivoId: ultimo?.id || 0, motivo: inst, aprovacaoId: null, aprovacaoIds: [] },
    } });
    await msg(u.id, orig.responsavelId, `↩ REPROVADO por ${nomeU(u)}: ${orig.titulo} — ${inst}. A demanda voltou para a sua agenda de hoje.`, orig.id);
  }
  return { ok: true };
}
