// v420 — Produção › Gestão: pedidos em andamento lidos do PCP do Maycon (a cada 1 min), fase do processo e em dia/atrasado
import { resumoCancelado } from "@/lib/pedidoCancelar";   // v1812
import { prisma } from "@/lib/prisma";
import { sincronizar, pcpDoPedido } from "@/lib/cronograma";
import { itensDoPedido } from "@/lib/compras";

export const FASES = ["DESIGN", "COMPRAS", "PROGRAMAR", "CORTE", "PERSONALIZACAO", "COSTURA", "EXPEDICAO", "REVENDA", "CONCLUIDO"];   // v1560 — #134 Revenda aguardando chegada   // v621 — A programar
export const FASE_TXT = { DESIGN: "Design · layout", COMPRAS: "Compras", PROGRAMAR: "A programar", CORTE: "Corte", PERSONALIZACAO: "Personalização", COSTURA: "Costura", EXPEDICAO: "Expedição", REVENDA: "Revenda · aguardando chegada", CONCLUIDO: "Concluído", FORA: "Fora do PCP" };
const sem = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const somaDias = (d, n) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10);

// fase de um item do PCP pela situação + etapa atual
export function faseDe(situacao, etapa) {
  const s = sem(situacao), e = sem(etapa);
  if (/REVENDA.?AGUARD/.test(s)) return "REVENDA";   // v1560 — #134: revenda ainda não recebida (não está pronta para faturar)
  if (/CONCLU|FINALIZ|ENTREGUE|FATUR|REVENDA/.test(s)) return "CONCLUIDO";
  if (/EXPEDI|EMBAL/.test(e)) return "EXPEDICAO";
  if (/COSTURA|ARREMATE|ACABAMENTO|FACCAO|PASSADORIA/.test(e)) return "COSTURA";
  if (/SILK|DTF|BORDADO|SUBLIMA|PERSONALIZ|ESTAMP|TRANSFER/.test(e)) return "PERSONALIZACAO";
  if (/CORTE/.test(e)) return "CORTE";
  if (/PRODU/.test(s)) return "CORTE";   // v423 — em produção sem etapa informada: já saiu de compras
  if (/PROGRAMAR/.test(s)) return "PROGRAMAR";   // v633 — recebido pelo PCP em A PROGRAMAR continua em "A programar" (não volta para Compras)
  return "COMPRAS";   // levantamento, compras
}

function resumoPedido(p, hoje) {
  const ci = (Array.isArray(p.cronoItens) ? p.cronoItens : []).filter((i) => !i.complemento);
  const cp = Array.isArray(p.cronoCompras) ? p.cronoCompras : [];
  const nz = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  // v633 — pedido do sistema: aviamento pendente no PCP não devolve o item para Compras (só a matéria-prima principal bloqueia, e essa já foi garantida aqui)
  // v1416 — OP agrupada (vários pedidos numa OP): a fase do pedido vem só dos itens dele (ex.: 26100015 — jaqueta Inhaus concluída, mas a OP 26100045 tinha calça Graber na costura)
  const ciF = (() => {
    const its = itensDoPedido(p);
    if (!its.length || !ci.length || ci.every((c) => String(c.itemCode || "").startsWith(`${p.numero}-`))) return ci;
    const usados = new Set(), out = [];
    for (const it of its) {
      const d = nz(it.descricao); if (!d) continue;
      let k = ci.findIndex((c, x) => !usados.has(x) && nz(c.produto) === d);
      if (k < 0) k = ci.findIndex((c, x) => !usados.has(x) && nz(c.produto) && (nz(c.produto).startsWith(d) || d.startsWith(nz(c.produto))));
      if (k >= 0) { usados.add(k); out.push(ci[k]); }
    }
    return out.length ? out : ci;
  })();
  const fases = ciF.map((i) => (p.fonte !== "SISTEMA" && cp.some((c) => nz(c.produto) === nz(i.produto)) && !/CONCLU/i.test(String(i.situacao || "")) ? "COMPRAS" : faseDe(i.situacao, i.etapa)));   // v421
  // v618 — pedido lançado no sistema: até o PCP receber (A PROGRAMAR) a fase vem do nosso sistema = Compras; depois, do PCP do Maycon
  let idx = fases.length ? Math.min(...fases.map((f) => FASES.indexOf(f))) : -1;
  // v1600 — pedido do sistema com item ainda em compras (não liberado nem dispensado) fica em Compras, mesmo que o PCP já tenha
  //   card de outro item (ex.: 26125012/13/15/16 — camisa no PCP em A PROGRAMAR e calça/jaqueta/camisa no PIC)
  if (p.fonte === "SISTEMA" && /^EM COMPRAS/.test(p.sitCompras || "") && (idx < 0 || idx > FASES.indexOf("COMPRAS"))) idx = FASES.indexOf("COMPRAS");
  // v621 — serviço e item liberado (aguardando o PCP receber) = A programar
  if (idx < 0 && p.fonte === "SISTEMA") idx = FASES.indexOf(p.tipoPedido === "SERVIÇO" || (p.sitCompras || p.cronoSituacao || "") === "A PROGRAMAR" || /^LIBERADO/.test(p.cronoSituacao || "") ? "PROGRAMAR" : "COMPRAS");
  // v738 — aguardando layout (criação com o arte finalista ou aprovação com o vendedor): fase Design, enquanto não começou a produção
  // v1428 — aguardando layout não é etapa: o pedido mostra onde está de fato (Compras ou etapa do PCP); o "Aguardando layout" vai como aviso
  if (idx < 0 && p.layoutPendente) idx = FASES.indexOf("COMPRAS");
  const fase = idx >= 0 ? FASES[idx] : "FORA";
  const prazo = iso(p.despacho) || iso(p.cronoPrazo);
  const fimItens = ciF !== ci ? ciF.map((i) => String(i.fimProgramado || "").slice(0, 10)).filter(Boolean).sort().pop() : null;   // v1416 — OP agrupada: término dos itens do pedido
  const previsto = fimItens || iso(p.cronoFimProgramado) || iso(p.entregaPrevista);
  const atrasado = !p.semNota && p.status !== "FATURADO" && fase !== "CONCLUIDO" &&   /* v1418 — faturado (com ou sem NF) não está atrasado */ !!prazo && (prazo < hoje || (!!previsto && previsto > prazo));
  const semana = !!prazo && prazo >= hoje && prazo <= somaDias(hoje, 6);
  const itens = itensDoPedido(p);
  // v450 — concluído na expedição (PCP) = a faturar; NF subida sem contas = aguardando contas;
  // parcial com saldo e o pedido fora do PCP do Maycon = crítica
  const parcial = Array.isArray(p.nfsFaturadas) && p.nfsFaturadas.length > 0;
  const saldoPecas = p.qtEntregar != null ? Number(p.qtEntregar) : null;
  const saldoValor = p.vlEntregar != null ? r2(p.vlEntregar) : r2(p.total);
  // v555 — peças concluídas na expedição sem NF casada
  const ciP0 = ci.filter((i) => Number(i.pecas ?? i.qtd) > 0);
  // v1375 — OP agrupada no PCP (vários pedidos numa ordem só): cada pedido usa só os itens dele, até a quantidade pedida
  const ciP = (() => {
    if (!itens.length || !ciP0.length) return ciP0;
    // v1414 — itens do próprio pedido (código "<nº>-n"): não precisa casar pela descrição (o casamento perdia itens — ex.: 26100035 contava 831 de 1256 prontas)
    if (ciP0.every((c) => String(c.itemCode || "").startsWith(`${p.numero}-`))) return ciP0;
    const usados = new Set(), out = [];
    for (const it of itens) {
      const d = nz(it.descricao); if (!d) continue;
      const k = ciP0.findIndex((c, x) => !usados.has(x) && nz(c.produto) === d);
      const k2 = k >= 0 ? k : ciP0.findIndex((c, x) => !usados.has(x) && nz(c.produto) && (nz(c.produto).startsWith(d) || d.startsWith(nz(c.produto))));
      if (k2 < 0) continue;
      usados.add(k2);
      const c = ciP0[k2];
      out.push({ ...c, pecas: Math.min(Number(c.pecas ?? c.qtd) || 0, Number(it.qtd) || Number(c.pecas ?? c.qtd) || 0) });
    }
    const proprio = ciP0.some((c) => String(c.itemCode || "").startsWith(`${p.numero}-`));
    return out.length ? out : proprio ? ciP0 : [];
  })();
  // v1392 — pedido todo concluído no PCP: todas as peças do pedido estão prontas (o casamento item a item com o cronograma pode não achar todos)
  const pecasPed = Number(p.qtd) || itens.reduce((a, it) => a + (Number(it.qtd) || 0), 0);
  const todoConcl = fase === "CONCLUIDO" || !!p.cronoConcluido;
  const concl = todoConcl && pecasPed ? pecasPed : ciP.filter((i) => faseDe(i.situacao, i.etapa) === "CONCLUIDO").reduce((a, i) => a + (Number(i.pecas ?? i.qtd) || 0), 0);
  // v1271 — NFS-e não traz peças: conta as peças pela fração do valor faturado
  const pecasTot = pecasPed || ciP.reduce((a, i) => a + (Number(i.pecas ?? i.qtd) || 0), 0) || 0;
  const fatPecas = (Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).reduce((a, n) => a + (Number(n.pecas) || (n.modo === "NFSE" && Number(p.total) > 0 ? Math.round(pecasTot * Math.min(1, (Number(n.valor) || 0) / Number(p.total))) : 0)), 0);
  const servico = String(p.tipoPedido || "").trim().toUpperCase() === "SERVIÇO";   // v1659 — pedido de serviço: está no PCP, mas não é peça (não conta peças em andamento nem faturadas)
  const fatTudo = p.status === "FATURADO";   // v1318 — faturado sem nota também não critica NF casada · v1271 — pedido faturado não tem "peças sem NF" nem fica parcial
  const fech = !!p.pagamento?.fechamento;   // v1319 — pedido de fechamento mensal: fatura no fechamento do cliente
  const semNf = !fatTudo && !fech && !p.semNota && !p.faturamentoPendente && concl > fatPecas ? concl - fatPecas : 0;
  const critica = null;   // v1371 — sem crítica no "a faturar" e no faturamento parcial (o FPD mostra as peças prontas sem NF)
  // v1022 — NFs que o KM liga ao pedido (livsaida ou Monta notas): soma da parte do pedido; parcial quando não cobre o total
  const nk = (Array.isArray(p.kmNfs) ? p.kmNfs : []).filter((n) => n?.numero && !n.cancelada);
  const nkSoma = r2(nk.reduce((a, n) => a + (Number(n.valor) || 0), 0));
  const nfKm = nk.length ? { nums: nk.map((n) => n.numero).join(", "), soma: nkSoma, pecas: nk.reduce((a, n) => a + (Number(n.pecas) || 0), 0) || null,
    total: Number(p.total) > 0 && nkSoma >= Number(p.total) * 0.98, falta: r2(Math.max(0, (Number(p.total) || 0) - nkSoma)) } : null;
  // v1261 — parcial = já recebeu alguma NF (no ERP ou no KM) e ainda tem saldo; a faturar = concluído aguardando a 1ª NF
  const temNf = parcial || (!!nfKm && !nfKm.total);
  // v1264 — NF emitida e cancelada: volta para a faturar e o PCP mostra a exclamação amarela com a observação
  const nfCancelada = String(p.obs || "").split(" · ").filter((x) => /EMITIDA E CANCELADA$/.test(x)).map((x) => x.replace(/^NF NFS-E/, "NFS-e")).join(" · ") || null;
  const faturar = fatTudo ? "FATURADO" : p.semNota ? "SEM_NOTA" : fech ? "FECHAMENTO" :   /* v1555 — faturado sem NF (inclusive no fechamento) conta como faturado */ p.semFaturar ? null : p.faturamentoPendente ? "NF_SEM_CONTAS" : temNf ? "PARCIAL" :   /* v1343 — já tem NF e ainda tem saldo: sempre faturamento parcial */ (p.cronoConcluido || nfCancelada || (pecasPed > 0 && semNf >= pecasPed)) ? "A_FATURAR" : null;   /* v1415 — todas as peças do pedido prontas (sem NF ainda) = a faturar, não FPD */   // v1303 — parcial com o resto todo pronto → a faturar   // v794 — interno não fatura
  return {
    // v1271 — números das NFs do pedido (chip "Faturado · NF …")
    nfsTxt: (() => { const l = (Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).map((x) => String(x?.numero || "")).filter(Boolean);
      const b = l.length ? l : nk.length ? nk.map((x) => String(x.numero)) : String(p.nfNumero || "").split(/[,\s]+/).filter(Boolean);
      return [...new Set(b)].map((x) => (/^NF/i.test(x) ? x : `NF ${x}`)).join(", ") || null; })(),
    nfKm, faturar, critica, parcial, nfCancelada, pecasConcluidas: concl, pecasFaturadas: servico ? 0 : fatPecas, servico, pecasSemNf: semNf, pecasTotal: pecasPed,   // v1648 — total do pedido (cartão do FPD)
    // v1300 — itens já concluídos na expedição enquanto o pedido ainda está em produção: faturamento parcial disponível
    // v1375 — também no faturado parcial de pedido já concluído: o saldo continua pronto no PCP (FPD)
    prontos: semNf > 0 && !p.semNota && p.status !== "FATURADO" && faturar !== "A_FATURAR" && ((fase !== "CONCLUIDO" && !p.cronoConcluido) || faturar === "PARCIAL")
      ? (() => { const l = ciP.filter((i) => faseDe(i.situacao, i.etapa) === "CONCLUIDO").map((i) => ({ itemCode: i.itemCode || null, produto: i.produto || null, pecas: Number(i.pecas ?? i.qtd) || 0 }));
        return l.length ? l : [{ itemCode: null, produto: "Saldo do pedido", pecas: semNf, saldo: true }]; })() : null,
    numero: p.numero, lancamento: p.emissao ? iso(p.emissao) : p.createdAt ? iso(p.createdAt) : null,   // v731 — data de lançamento (emissão do pedido)
    cliente: p.cliente, oc: p.oc || null, vendedor: p.vendedor || null, total: r2(p.total),
    aFaturar: p.vlEntregar != null ? r2(p.vlEntregar) : r2(p.total),
    pecas: itens.reduce((s, i) => s + (Number(i.qtd) || 0), 0), nItens: itens.length,
    // v1346 — em operação: só as peças ainda não faturadas (faturado na totalidade ou sem NF = 0; parcial = o saldo)
    pecasAberto: servico || fatTudo || p.semNota ? 0 : Math.max(0, itens.reduce((s, i) => s + (Number(i.qtd) || 0), 0) - fatPecas),
    itensTxt: itens.map((i) => `${i.codigo || ""} ${i.descricao || ""}`).join(" | "),
    // v1424 — peças em aberto por etapa (item a item; o que não está no PCP fica na fase do pedido; o faturado sai primeiro do concluído). Soma = pecasAberto
    pecasPorFase: (() => {
      const aberto = servico || fatTudo || p.semNota ? 0 : Math.max(0, itens.reduce((s, i) => s + (Number(i.qtd) || 0), 0) - fatPecas);
      if (!aberto) return {};
      const etp = (i, f) => { if (f !== "COSTURA") return f; const e = sem(i.etapa); return /ARREMATE|ACABAMENTO|PASSADORIA/.test(e) ? "ARREMATE" : "COSTURA"; };
      const d = {}; const add = (k, n) => { if (n > 0) d[k] = (d[k] || 0) + n; };
      ciF.forEach((i, x) => add(etp(i, fases[x]), Number(i.pecas ?? i.qtd) || 0));
      const somaCi = Object.values(d).reduce((a, n) => a + n, 0), ped = itens.reduce((s, i) => s + (Number(i.qtd) || 0), 0);
      const faseP = idx >= 0 && FASES[idx] !== "DESIGN" ? FASES[idx] : "COMPRAS";   // v1426 — layout corre junto com compras: sem linha própria (cada peça conta uma vez só)
      if (ped > somaCi) add(faseP === "CONCLUIDO" ? "COMPRAS" : faseP, ped - somaCi);
      let tira = Object.values(d).reduce((a, n) => a + n, 0) - aberto;   // faturado (e sobra do casamento) sai do mais adiantado
      for (const k of ["CONCLUIDO", "REVENDA", "EXPEDICAO", "ARREMATE", "COSTURA", "PERSONALIZACAO", "CORTE", "PROGRAMAR", "COMPRAS", "DESIGN"]) { if (tira <= 0) break; const q = Math.min(d[k] || 0, tira); if (q) { d[k] -= q; tira -= q; if (!d[k]) delete d[k]; } }
      if (tira < 0) add(faseP === "CONCLUIDO" ? "CONCLUIDO" : faseP, -tira);
      return d;
    })(),
    // v651 — programado para terminar depois da entrega
    criticaPrazo: !p.semNota && p.status !== "FATURADO" && fase !== "CONCLUIDO" && prazo && previsto && previsto > prazo ? `Previsão de término (${previsto.split("-").reverse().join("/")}) depois da entrega (${prazo.split("-").reverse().join("/")}) · ${Math.round((new Date(previsto) - new Date(prazo)) / 864e5)} dia(s) de atraso previsto` : null,
    prazo, previsto, fase, faseIdx: idx >= 0 ? idx : -1, status: atrasado ? "ATRASADO" : "EM DIA", semana,
    situacaoPcp: p.cronoSituacao || null,
    cancelado: resumoCancelado(p),   // v1812 — { valor, pecas, tipo, motivo } do que já foi cancelado
    layout: p.layoutPendente || null,   // v738 — { etapa: CRIACAO|APROVACAO, com, desde }
    tipoPedido: p.tipoPedido || null,   // v1242 — NFS-e em lote dos pedidos de serviço
  };
}

// v1286 — "CLIENTE - CLIENTE FINAL" sem repetir: pedido da Nort já gravado como "NORT - SARGENTO X" saía "NORT - SARGENTO X - SARGENTO X"
const comFinal = (cliente, rot) => {
  const fin = rot.split(" - ").slice(1).join(" - ").trim(), base = String(cliente || rot.split(" - ")[0]).trim();
  return !fin || base.toUpperCase().includes(fin.toUpperCase()) ? base : `${base} - ${fin}`;
};
// v1276 — identificador do pedido logo após o cliente: "FLIP - TURMA 3º ANO"
// v1545 — nome curto na Operação e nos Pedidos em andamento (ex.: "INDUSTRIA E COMERCIO FLIP UNIFORMES LTDA" → "FLIP")
const NOMES_CURTOS = [[/\bFLIP\b/i, "FLIP"]];
const nomeCurto = (c) => { const t = String(c || ""); for (const [re, n] of NOMES_CURTOS) if (re.test(t)) return n; return t; };
const comIdent = (p) => { if (!p) return p; const base = nomeCurto(p.cliente); if (base !== p.cliente && !(p.identificador && String(p.cliente).endsWith(` - ${p.identificador}`))) p.cliente = base;
  if (p.identificador && !String(p.cliente || "").endsWith(` - ${p.identificador}`)) p.cliente = `${p.cliente || ""} - ${p.identificador}`;
  else if (p.identificador) p.cliente = `${nomeCurto(String(p.cliente).slice(0, -(` - ${p.identificador}`).length))} - ${p.identificador}`;
  return p; };
const CAMPOS_LISTA = { identificador: true, faturadoEm: true, status: true, entregaGestao: true, formaEntrega: true, obs: true, nfNumero: true, semNota: true, semNotaEm: true, numero: true, cliente: true, oc: true, vendedor: true, total: true, vlEntregar: true, itens: true, despacho: true, cronoPrazo: true,
  cronoFimProgramado: true, entregaPrevista: true, cronoItens: true, cronoSituacao: true, cronoCompras: true, createdAt: true, emissao: true,
  cronoConcluido: true, nfsFaturadas: true, qtEntregar: true, faturamentoPendente: true, fonte: true, tipoPedido: true, interno: true, kmNfs: true, pagamento: true, cnpj: true, contasVinculadas: true, cancelamento: true };   // v1319 pagamento (fechamento)   // v794 interno   // v450 · v618 fonte

// v738 — pedidos com tarefa de layout em aberto (criação ou aprovação) → { numero: { etapa, com, desde, texto } }
export async function layoutsPendentes() {
  const l = await prisma.tarefa.findMany({ where: { status: { in: ["ABERTA", "EM_ANDAMENTO"] }, modelo: false, OR: [{ titulo: { startsWith: "CRIAÇÃO DE LAYOUT" } }, { titulo: { startsWith: "APROVAÇÃO DE LAYOUT" } }] },
    select: { id: true, layout: true, responsavelNome: true, createdAt: true, titulo: true }, orderBy: { id: "desc" } }).catch((e) => { console.log("producao/layoutTarefas:", e.message); return []; });
  const m = {};
  for (const t of l) {
    const n = t.layout?.numero; if (!n || m[n]) continue;
    const etapa = t.layout?.etapa === "APROVACAO" || /^APROVA/.test(t.titulo) ? "APROVACAO" : "CRIACAO";
    m[n] = { etapa, com: t.responsavelNome || null, desde: t.createdAt, tarefaId: t.id,
      texto: etapa === "APROVACAO" ? `Layout aguardando aprovação${t.responsavelNome ? ` de ${t.responsavelNome}` : ""}` : `Aguardando layout${t.responsavelNome ? ` (${t.responsavelNome})` : ""}` };
  }
  try { await (await import("@/lib/contribuinte")).restaurarNomesNort(); } catch (e) { console.log("producao/nomes NORT:", e.message); }   // v1402
  try { await (await import("@/lib/nortFaturamento")).garantirAcertosNort(); } catch (e) { console.log("producao/acertos NORT:", e.message); }   // v1380
  try { await (await import("@/lib/layoutFluxo")).varrerItensSemLayout(); } catch (e) { console.log("producao/varrer layout:", e.message); }   // v1358
  // v745 — também o pedido lançado no sistema com item sem layout, mesmo sem tarefa (ex.: lançado antes do fluxo de layout)
  const sem = await prisma.$queryRawUnsafe(`SELECT p."numero" AS numero, COUNT(*)::int AS n FROM "PpItem" i JOIN "Pp" p ON p."id" = i."ppId"
    WHERE p."numero" IS NOT NULL AND p."efetivadoEm" IS NOT NULL AND p."kmAssumidoEm" IS NULL AND COALESCE(p."tipoPedido", '') <> 'SERVIÇO'
      AND COALESCE(i."tipoPecaNome", '') <> 'SERVIÇO' AND COALESCE(i."fotoBase64", '') = '' AND NOT i."dispensaDesign"
      AND NOT EXISTS (SELECT 1 FROM "PedidoVenda" v WHERE v."numero" = p."numero" AND (v."cronoConcluido" OR v."status" <> 'ANDAMENTO' OR COALESCE(v."cronoSituacao", '') ~* '(PRODU|CONCLU|EXPEDI|ENTREG)'))
    GROUP BY p."numero"`).catch((e) => { console.log("producao/semLayout:", e.message); return []; });
  for (const r of sem) if (!m[r.numero]) m[r.numero] = { etapa: "SEM_LAYOUT", com: null, desde: null, tarefaId: null, texto: `${r.n} item(ns) sem layout` };
  return m;
}

export async function gestaoProducao() {
  setTimeout(() => { import("@/lib/nfCancelamento").then((m) => m.conferirCanceladasSefaz()).catch((e) => console.log("nfcanc/sefaz:", e.message)); }, 3000);   // v1548 — NF cancelada fora do ERP
  let sync = null; try { sync = await sincronizar({ intervaloMs: 60 * 1000 }); } catch (e) { sync = { ok: false, erro: e.message }; }
  // v554 — confere o faturamento com o movimento de saída e as NFs do KM (no máximo a cada 3 min)
  // v556 — casamento automático desligado: só remove (uma vez) os que foram feitos sozinhos
  try { await (await import("@/lib/faturamentoCasamento")).removerCasamentosAutomaticos(); } catch (e) { console.log("producao/remover-auto:", e.message); }
  try { await (await import("@/lib/faturamentoCasamento")).autoCasarPelaOrigem(); } catch (e) { console.log("producao/origem nf:", e.message); }   // v1346
  const hoje = hojeBR();
  // v790 — pedido do portal (Loja Way) aparece mesmo marcado como interno: é produção para cliente
  const ppsPortal = await prisma.pp.findMany({ where: { portalClienteId: { not: null }, numero: { not: null } }, select: { numero: true, clienteNome: true, clienteFinal: true } }).catch(() => []);
  const doPortal = ppsPortal.map((x) => x.numero);
  const { clienteRotulo } = await import("@/lib/layoutFluxo");   // v896 — "LOJA WAY - CLIENTE FINAL" na lista
  const ppsNort = await prisma.pp.findMany({ where: { extRef: { startsWith: "NORT|" }, numero: { not: null } }, select: { numero: true, clienteNome: true, clienteFinal: true } }).catch(() => []);   // v906
  const rotPortal = Object.fromEntries([...ppsPortal, ...ppsNort].map((x) => [x.numero, clienteRotulo({ clienteNome: x.clienteNome, clienteFinal: x.clienteFinal })]));
  // v794 — todo pedido aparece, inclusive o interno (antes sumia da Produção); o interno só não entra no "a faturar"
  const agrupPcp = new Set(sync?.agrupamentos || []);   // v1428 — OP de agrupamento do PCP não é pedido
  const ps = (await prisma.pedidoVenda.findMany({ where: { status: "ANDAMENTO" }, select: CAMPOS_LISTA, orderBy: [{ despacho: "asc" }, { numero: "asc" }] })).filter((p) => !agrupPcp.has(String(p.numero)));
  // v1364 — pedido da NORT (canal NORT/loja ou do sistema da NORT) é faturado pela Meridian (NF com metade do custo)
  const doNort = await (await import("@/lib/nortFaturamento")).numerosPedidosNort().catch(() => new Set());
  for (const p of ps) if (p.interno && !doPortal.includes(p.numero) && !doNort.has(p.numero)) p.semFaturar = true;
  for (const p of ps) { const r = rotPortal[p.numero]; if (r && r.includes(" - ")) p.cliente = comFinal(p.cliente, r); }   // v896 · v1286 sem repetir
  for (const p of ps) comIdent(p);   // v1276
  // pedido antigo que não está no PCP (antes da integração com o KM) fica de fora, como no painel de pedidos
  const desde = process.env.KM_ENTRADA_DESDE || "2026-10-22";
  // v627 — situação em compras dos pedidos do sistema lida na hora (atendido pelo estoque → A programar sem esperar o PCP)
  try { const { situacaoComprasSistema } = await import("@/lib/compras"); const sc = await situacaoComprasSistema(ps); for (const p of ps) if (sc[p.numero]) p.sitCompras = sc[p.numero]; } catch (e) { console.log("producao/sitCompras:", e.message); }
  try { const lp = await layoutsPendentes(); for (const p of ps) if (lp[p.numero]) p.layoutPendente = lp[p.numero]; } catch (e) { console.log("producao/layout:", e.message); }   // v738
  // v995 — mesma regra do Financeiro (lib/pedidos foraPcpAntigo): antes contava a partir da meia-noite e 6 pedidos da 1ª carga do KM apareciam aqui e não lá
  const { foraPcpAntigo } = await import("@/lib/pedidos");
  const lista = ps.filter((p) => !foraPcpAntigo({ ...p, status: "ANDAMENTO" }))
    .map((p) => resumoPedido(p, hoje));
  // v1556 — AAF: pedido a faturar / com faturamento parcial disponível espera a autorização do vendedor
  try { await (await import("@/lib/autFat")).aplicarAutFat(lista, ps); } catch (e) { console.log("producao/autFat:", e.message); }
  // v1241 — pedido NORT / loja pronto (expedição ou concluído): lança a conta do restante no financeiro NORT/LOJA
  try { await (await import("@/lib/entradaPedido")).liberarRestantesDaLista(lista); } catch (e) { console.log("producao/restante:", e.message); }
  const total = lista.length;
  const cont = (f) => lista.filter(f).length;
  // v1255 — pedidos faturados nos últimos 30 dias continuam na lista (status "Faturado", fora dos KPIs) e todos mostram as NF-e/NFS-e emitidas pelo ERP
  try {
    const desde30 = new Date(Date.now() - 30 * 86400e3);
    // v1258 — faturamento antecipado (NF na venda, ex.: 26100048): fica na lista enquanto a produção não termina e até 30 dias depois do fim programado
    const fs = await prisma.pedidoVenda.findMany({ where: { status: "FATURADO", OR: [{ faturadoEm: { gte: desde30 } },
      { emissao: { gte: new Date(`${process.env.KM_ENTRADA_DESDE || "2026-10-22"}T00:00:00Z`) }, OR: [{ cronoConcluido: false }, { cronoFimProgramado: { gte: desde30 } }] }] },
      select: CAMPOS_LISTA, orderBy: { faturadoEm: "desc" }, take: 400 });
    for (const p of fs) { comIdent(p); const r = resumoPedido({ ...p, status: "ANDAMENTO" }, hoje); lista.push({ ...r, faturado: true, faturar: "FATURADO", status: "FATURADO", semana: false, critica: null, criticaPrazo: null, nfNumero: p.nfNumero || null, prontos: null, pecasSemNf: 0 }); }   // v1726 — faturado na totalidade não tem FPD (nada disponível para faturar)
    // v1336 — todo pedido vendido faturado precisa de contas a receber que cubram o total
    try {
      const alvo = lista.filter((p) => ["FATURADO", "SEM_NOTA", "NF_SEM_CONTAS"].includes(p.faturar) && !p.semFaturar && !p.interno).map((p) => p.numero);
      const brutos = [...ps, ...fs].filter((p) => alvo.includes(p.numero) && !p.interno);
      const { contasDosPedidos } = await import("@/lib/pedidoContas");
      const cc = await contasDosPedidos(brutos);
      const semContasOk = new Set(brutos.filter((b) => /FATURADO SEM NF E SEM CONTAS A RECEBER/.test(b.obs || "") || b.pagamento?.fechamento).map((b) => b.numero));   // v1339 · v1557 — pedido no fechamento do cliente: as contas saem no fechamento
      for (const p of lista) { const c = cc[p.numero]; if (c && !c.cobre && p.faturar !== "NF_SEM_CONTAS" && !semContasOk.has(p.numero)) {   // v1339 — sem contas por escolha não vira crítica
      p.semContasReceber = true; p.contasSoma = c.soma; p.critica = p.critica || `Faturado sem contas a receber que cubram o total (contas: R$ ${c.soma.toFixed(2).replace(".", ",")} de R$ ${c.total.toFixed(2).replace(".", ",")})`; } }
    } catch (e) { console.log("producao/contas:", e.message); }
    const { docsDosPedidos } = await import("@/lib/pedidoDocs");
    const docs = await docsDosPedidos(lista.map((p) => p.numero));
    for (const p of lista) if (docs[p.numero]) p.docs = docs[p.numero];
    // v1272 — chip de entrega (gerenciar / em rota / coleta / confirmar / entregue)
    try { const { estadosEntrega, sincronizarTarefasEntrega } = await import("@/lib/pedidoEntrega"); const est = await estadosEntrega([...ps, ...fs]); for (const p of lista) if (est[p.numero]) p.entrega = est[p.numero];
      await sincronizarTarefasEntrega(lista).catch((e) => console.log("producao/tarefa entrega:", e.message)); await (await import("@/lib/pedidoEntrega")).tarefasRotasConcluidas(lista).catch((e) => console.log("producao/tarefa rota:", e.message));   /* v1430 */ } catch (e) { console.log("producao/entrega:", e.message); }   // v1280
  } catch (e) { console.log("producao/faturados:", e.message); }
  try { await (await import("@/lib/grupoPedidos")).anexarGrupos(lista); } catch {}   // v1609 — busca pelo grupo de clientes
  return {
    hoje, sync: sync ? { ok: sync.ok !== false, erro: sync.erro || null, em: sync.em || null } : null, pcp: sync?.pcp || null,   // v1419 — em produção pelas regras do quadro do PCP
    // v1417 — todos os cards contam sobre o mesmo conjunto (em andamento): em dia + atrasados = andamento.
    //   Fora do andamento: faturado (com ou sem NF) e pedido concluído que não fatura (interno / NORT antigo do KM)
    kpis: (() => { for (const p of lista) p.emAndamento = !p.faturado && p.faturar !== "SEM_NOTA" && p.status !== "FATURADO" && !(p.fase === "CONCLUIDO" && !p.faturar);
      const ca = (f) => lista.filter((p) => p.emAndamento && f(p)).length;
      return { andamento: ca(() => true), emDia: ca((p) => p.status === "EM DIA"), atrasados: ca((p) => p.status === "ATRASADO"), semana: ca((p) => p.semana),
        faturar: ca((p) => p.faturar === "A_FATURAR"), criticas: ca((p) => !!p.critica) }; })(),   // v450
    pedidos: lista,
  };
}

// detalhe: dados do pedido, itens (com a FPP base de compras), ocorrências (lançamento, compras, etapas do PCP), faturamento e comentários
export async function detalhePedido(numero) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) } });
  if (!p) return null;
  const hoje = hojeBR();
  try { const lp = await layoutsPendentes(); if (lp[p.numero]) p.layoutPendente = lp[p.numero]; } catch {}   // v738
  try {   // v896 — pedido do portal: cliente final junto ao nome
    const pp = await prisma.pp.findFirst({ where: { numero: p.numero, OR: [{ portalClienteId: { not: null } }, { extRef: { startsWith: "NORT|" } }] }, select: { clienteNome: true, clienteFinal: true } });
    const r = pp ? (await import("@/lib/layoutFluxo")).clienteRotulo(pp) : "";
    if (r.includes(" - ")) p.cliente = comFinal(p.cliente, r);   // v1286
  } catch {}
  comIdent(p);   // v1276
  try { const { situacaoComprasSistema } = await import("@/lib/compras"); const sc = await situacaoComprasSistema([p]); if (sc[p.numero]) p.sitCompras = sc[p.numero]; } catch {}   // v1600 — detalhe igual à lista
  const r = resumoPedido(p, hoje);
  const itens = itensDoPedido(p);
  const vinc = await prisma.compraItem.findMany({ where: { pedidoNumero: p.numero } });
  const porChave = Object.fromEntries(vinc.map((v) => [v.chave, v]));
  const ci = Array.isArray(p.cronoItens) ? p.cronoItens : [];
  // v638 — guia OP: parâmetros de produção, tipo de peça e foto de cada item (a foto vem do lançamento) + anexos do lançamento
  const pp = await prisma.pp.findFirst({ where: { numero: p.numero }, orderBy: { id: "desc" },
    select: { id: true, origem: true, arquivoPedidoPdf: true, arquivoOpPdf: true, portalClienteId: true, portalNumero: true, clienteFinal: true, custosExtras: true, rastreio: true, despachadoEm: true, despachadoPor: true, entregueEm: true, entreguePor: true, itens: { select: { id: true, codigo: true, fotoBase64: true, anexosJson: true, fppId: true, fppNumero: true }, orderBy: { id: "asc" } },
      anexos: { select: { id: true, nome: true, tipo: true, categoria: true, tamanho: true, criadoPorNome: true, createdAt: true }, orderBy: { id: "asc" } } } }).catch(() => null);
  const brutos = Array.isArray(p.itens) ? p.itens : [];
  const ppIts = pp?.itens || [];
  const ppItDe = (idx, cod) => (ppIts.length === brutos.length ? ppIts[idx] : ppIts.find((x) => cod && x.codigo === cod)) || null;
  const fotoDe = (idx, cod) => ppItDe(idx, cod)?.fotoBase64 || null;
  // v650 — arquivos do item: só nome/tipo (o arquivo vem por /api/pp/:id?item=&k=)
  const anexosItemDe = (idx, cod) => { const x = ppItDe(idx, cod); return x && Array.isArray(x.anexosJson) ? x.anexosJson.map((a, k) => ({ itemId: x.id, k, nome: a.nome, mime: a.mime || null })) : []; };
  const itensOut = itens.map((i, idx) => {
    const v = porChave[i.chave];
    const bruto = brutos[idx] || {};
    const c = ci.find((x) => String(x.itemCode || "") === String(i.chave).split("#")[0]);
    return { chave: i.chave, codigo: i.codigo, descricao: i.descricao, qtd: i.qtd, preco: i.preco, grade: i.grade,
      fppId: v?.fppId || ppItDe(idx, i.codigo)?.fppId || null, fppNumero: v?.fppId ? v?.fppNumero || null : ppItDe(idx, i.codigo)?.fppNumero || null, compra: v?.status || null,   // v1608 — sem item de compras (ex.: compras dispensadas), a FPP vem do lançamento
      fase: c ? faseDe(c.situacao, c.etapa) : null, etapa: c?.etapa || null, situacao: c?.situacao || null,
      tipoPeca: bruto.tipoPeca || null, parametros: Array.isArray(bruto.parametros) ? bruto.parametros.filter((x) => x && x.t && x.v) : [], foto: fotoDe(idx, i.codigo), anexos: anexosItemDe(idx, i.codigo),
      op: c?.op || null, previsto: c?.fimProgramado || c?.entrega || null };
  });
  // ocorrências
  const oc = [];
  oc.push({ tipo: "LANCAMENTO", titulo: "Lançamento do pedido", inicio: p.createdAt, quem: p.criadoPorNome || null, obs: p.fonte ? `origem: ${p.fonte}` : null });
  if (vinc.length) {
    const ini = vinc.map((v) => v.createdAt).sort((a, b) => a - b)[0];
    const fins = vinc.map((v) => v.autorizadoEm || (["OC", "NF", "ENTREGUE"].includes(v.status) ? v.updatedAt : null));
    const fim = fins.every(Boolean) ? fins.sort((a, b) => b - a)[0] : null;
    oc.push({ tipo: "COMPRAS", titulo: "Compras", inicio: ini, fim, quem: vinc.find((v) => v.vinculadoPorNome)?.vinculadoPorNome || null,
      obs: `${vinc.length} item(ns) com FPP base · ${vinc.filter((v) => v.status === "ESTOQUE").length} atendido(s) pelo estoque` });
  }
  if (p.layoutPendente) oc.push({ tipo: "DESIGN", titulo: "Design · layout", inicio: p.layoutPendente.desde, fim: null, emCurso: true, quem: p.layoutPendente.com, obs: p.layoutPendente.texto });   // v738
  let pcp = null, erroPcp = null;
  try { pcp = await pcpDoPedido(p.numero); } catch (e) { erroPcp = e.message; }
  if (pcp) {
    const porFase = {};
    for (const e of pcp.etapas || []) {
      const f = faseDe("", e.etapa);
      const g = (porFase[f] ||= { inicio: null, fim: null, abertas: 0, etapas: new Set(), prestadores: new Set() });
      const fechada = e.concluida || !!e.saida;   // v423 — etapa com saída registrada está encerrada
      const ini = e.entrada || e.inicio; const fim = fechada ? (e.saida || e.planejadoFim) : null;
      if (ini && (!g.inicio || ini < g.inicio)) g.inicio = ini;
      if (fim && (!g.fim || fim > g.fim)) g.fim = fim;
      if (!fechada) { g.abertas++; if (e.planejadoFim && (!g.prev || e.planejadoFim > g.prev)) g.prev = e.planejadoFim; }
      if (e.etapa) g.etapas.add(e.etapa);
      if (e.prestador) g.prestadores.add(e.prestador);
    }
    for (const f of FASES) {
      const g = porFase[f]; if (!g) continue;
      oc.push({ tipo: f, titulo: FASE_TXT[f], inicio: g.inicio, fim: g.abertas ? null : g.fim, previsto: g.abertas ? g.prev || null : null,
        obs: [[...g.etapas].join(", "), g.prestadores.size ? `prestador: ${[...g.prestadores].join(", ")}` : ""].filter(Boolean).join(" · ") || null, emCurso: g.abertas > 0 });
    }
  }
  const nfs = Array.isArray(p.nfsFaturadas) && p.nfsFaturadas.length ? p.nfsFaturadas.map((n) => ({ numero: n.numero, emissao: n.emissao ? iso(n.emissao) : null, valor: r2(n.valor), pecas: n.pecas || null }))
    : Array.isArray(p.kmNfs) ? p.kmNfs.map((n) => ({ numero: n.numero, emissao: n.emissao ? String(n.emissao).slice(0, 10) : null, valor: r2(n.valor), pecas: n.pecas || null })) : [];
  let fin = null; try { fin = await (await import("@/lib/faturamentoCasamento")).financeiroPedido(p); } catch (e) { console.log("producao/financeiro:", e.message); }   // v555
  let despesas = null; try { despesas = await (await import("@/lib/finTituloPedidos")).despesasDoPedido(p.numero); } catch (e) { console.log("producao/despesas:", e.message); }   // v1131
  const comentarios = await prisma.pedidoComentario.findMany({ where: { pedidoNumero: p.numero }, orderBy: { createdAt: "asc" } });
  // v1272 — linha do tempo completa (compras, produção, faturamento, transporte, contas) e entrega
  let entrega = null, ciclo = null, marcos = null;
  try { entrega = await (await import("@/lib/pedidoEntrega")).estadoEntrega(p); } catch (e) { console.log("producao/entrega:", e.message); }
  try { const lt = await (await import("@/lib/pedidoLinhaTempo")).linhaDoTempo(p, { vinc, pcp, fin, entrega }); marcos = lt.marcos; ciclo = lt.ciclo;
    const design = oc.find((o) => o.tipo === "DESIGN"); if (design) marcos.splice(1, 0, design);
  } catch (e) { console.log("producao/linha do tempo:", e.message); }
  const pecasTotal = itens.reduce((s, i) => s + (Number(i.qtd) || 0), 0);
  return {
    ...r, emissao: iso(p.emissao), obs: p.obs || "", condicao: p.condicao || null, criadoPorNome: p.criadoPorNome || null,
    itens: itensOut, ocorrencias: marcos || oc, ciclo, entrega, erroPcp, fonte: p.fonte || null, tipoPedido: p.tipoPedido || null, nfObs: p.nfObs || null, entregaModo: p.entregaModo || null,
    pp: pp ? { id: pp.id, origem: pp.origem || null, temPv: !!pp.arquivoPedidoPdf, temOp: !!pp.arquivoOpPdf } : null,
    // v1074 — pedido do portal (Loja Way): rastreio do envio e entrega marcada pelo cliente
    portal: pp?.portalClienteId ? { numero: pp.portalNumero ? String(pp.portalNumero).padStart(4, "0") : null, clienteFinal: pp.clienteFinal || null, custosExtras: Array.isArray(pp.custosExtras) ? pp.custosExtras : [], rastreio: pp.rastreio || null, despachadoEm: pp.despachadoEm || null, despachadoPor: pp.despachadoPor || null, entregueEm: pp.entregueEm || null, entreguePor: pp.entreguePor || null } : null,
    statusPedido: p.status, interno: !!p.interno,
    anexos: pp?.anexos || [],
    faturamento: { nfs, faturado: r2(nfs.reduce((s, n) => s + n.valor, 0)), pecasPendentes: p.qtEntregar != null ? p.qtEntregar : pecasTotal,
      valorPendente: p.vlEntregar != null ? r2(p.vlEntregar) : r2(p.total), pecasTotal, pecasConcluidas: r.pecasConcluidas, pecasFaturadas: r.pecasFaturadas,
      casadas: fin?.nfs || [], fretes: fin?.fretes || [], entrada: fin?.entrada || null, contasTotal: fin?.contasTotal || 0, recebido: fin?.recebido || 0, emAberto: fin?.emAberto || 0 },
    comentarios,
    despesas: despesas || { itens: [], total: 0, pago: 0, emAberto: 0 },   // v1131 — contas a pagar lançadas para o pedido
  };
}
