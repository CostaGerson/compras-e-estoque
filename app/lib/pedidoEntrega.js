// v1272 — gestão da entrega do pedido faturado (chip no PCP):
//   GERENCIAR (amarelo) → escolher: ROTA de entrega (demanda de rota já preenchida; a conclusão pelo motorista traz a data),
//                         RETIRADA pelo cliente, ou COLETA por transportadora (demanda ADM para a Brenda agendar a coleta da NF)
//   EM_ROTA → ENTREGUE quando o motorista conclui a parada · AGENDAR_COLETA → CONFIRMAR quando a demanda ADM é concluída
//   CONFIRMAR (retirada / coleta agendada) → data da entrega + comprovante → ENTREGUE (vai para a linha do tempo do pedido)
import { prisma } from "@/lib/prisma";

const dig = (s) => String(s || "").replace(/\D/g, "");
const up = (s) => String(s || "").toUpperCase().trim();
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const dUTC = (s) => new Date(`${s}T12:00:00Z`);
const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase() || null;
const juntaEnd = (o) => [[o.logradouro, o.numero].filter(Boolean).join(", "), o.complemento, o.bairro, [o.municipio, o.uf].filter(Boolean).join(" - "), o.cep ? `CEP ${o.cep}` : null].filter(Boolean).join(", ");
const MODO_DA_FORMA = { PROPRIA: "ROTA", TRANSPORTADORA: "COLETA", FRETEBRAS: "COLETA", RETIRADA: "RETIRADA" };
export const ROTULO = { GERENCIAR: "Providenciar entrega", EM_ROTA: "Aguardando rota", AGENDAR_COLETA: "Aguardando coleta", CONFIRMAR: "Aguardando retirada/coleta", ENTREGUE: "Entregue" };

const nfsDo = (p) => [...new Set([...(Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas.map((x) => x?.numero) : []), ...(Array.isArray(p.kmNfs) ? p.kmNfs.filter((x) => !x?.cancelada).map((x) => x?.numero) : []),
  ...String(p.nfNumero || "").split(/[,\s]+/)].filter(Boolean).map((x) => String(x).replace(/^NF\s*/i, "")))];

// estado atual (sem gravar); a rota concluída e a demanda ADM concluída são lidas aqui
export async function estadoEntrega(p, cache = {}) {
  const g = p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {};
  const temNf = p.status === "FATURADO" || !!p.semNota || nfsDo(p).length > 0;   // v1322 — faturado sem nota também entra no fluxo de entrega
  if (!temNf && !g.modo) return null;
  // v1274 — só pedidos faturados a partir da virada do ERP (01/12/2026); os antigos já foram entregues fora do sistema
  const ultFat = [p.faturadoEm, p.semNota ? p.semNotaEm : null, ...(Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas.map((x) => x?.emissao) : [])].filter(Boolean).map((x) => new Date(x).toISOString().slice(0, 10)).sort().pop();
  if (!g.modo && !g.entregueEm && !(ultFat && ultFat >= (process.env.ENTREGA_DESDE || "2026-12-01"))) return null;
  // v1399 — entrega por faturamento: cada entrega cobre as NFs faturadas até então. Faturado parcial entregue → "Parcialmente entregue";
  //   NF nova (restante faturado) → volta a "Providenciar entrega"; tudo faturado e entregue → "Entregue"
  const nfsAt = [...nfsDo(p), ...(p.semNota && !nfsDo(p).length ? ["SEM-NF"] : [])];
  const ents = Array.isArray(g.entregas) && g.entregas.some((e) => (e.nfs || []).length) ? g.entregas.filter((e) => (e.nfs || []).length || e.legado) : g.entregueEm ? [{ data: g.entregueEm, nfs: nfsAt, modo: g.modo || null, legado: true }] : [];
  const feitas = new Set(ents.flatMap((e) => e.nfs || []));
  const pendNf = nfsAt.filter((n) => !feitas.has(n));
  const total = p.status === "FATURADO" || !!p.semNota;   // v1403 — faturado sem nota é faturamento do pedido inteiro
  if (ents.length && !pendNf.length) {
    const ult = ents[ents.length - 1];
    if (total) return { etapa: "ENTREGUE", modo: ult.modo || g.modo || null, entregueEm: ult.data, parciais: ents.length > 1 ? ents.length : undefined, texto: `entregue em ${String(ult.data).slice(0, 10).split("-").reverse().join("/")}${ents.length > 1 ? ` (${ents.length} entregas)` : ""}` };
    return { etapa: "ENTREGUE_PARCIAL", entregueEm: ult.data, entregas: ents.length, texto: `parcialmente entregue (NF ${[...feitas].join(", ")}) em ${String(ult.data).slice(0, 10).split("-").reverse().join("/")} · o restante volta para "Providenciar entrega" quando for faturado` };
  }
  if (ents.length && g.entregueEm && !(Array.isArray(g.entregas) && g.entregas.length)) return { etapa: "GERENCIAR", sugestao: MODO_DA_FORMA[p.formaEntrega] || null, texto: `entrega anterior em ${String(g.entregueEm).slice(0, 10).split("-").reverse().join("/")} · NF ${pendNf.join(", ")} a entregar` };
  if (g.modo === "ROTA" && g.rotaDemandaId) {
    const d = cache.rotas?.get(g.rotaDemandaId) ?? await prisma.rotaDemanda.findUnique({ where: { id: g.rotaDemandaId }, select: { id: true, status: true, concluidaEm: true, data: true } }).catch(() => null);
    if (d?.status === "CONCLUIDA") return { etapa: "ENTREGUE", modo: "ROTA", entregueEm: d.concluidaEm, texto: `entregue pela rota em ${new Date(d.concluidaEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`, rotaDemandaId: d.id };
    if (d && d.status !== "CANCELADA") return { etapa: "EM_ROTA", modo: "ROTA", texto: `rota de entrega em ${new Date(d.data).toISOString().slice(0, 10).split("-").reverse().join("/")}`, rotaDemandaId: d.id };
    return { etapa: "GERENCIAR", sugestao: MODO_DA_FORMA[p.formaEntrega] || null, texto: "a rota de entrega foi cancelada" };
  }
  if (g.modo === "COLETA") {
    const t = g.admDemandaId ? (cache.adm?.get(g.admDemandaId) ?? await prisma.admDemanda.findUnique({ where: { id: g.admDemandaId }, select: { status: true, retorno: true, concluidaEm: true } }).catch(() => null)) : null;
    if (t && t.status !== "CONCLUIDA") return { etapa: "AGENDAR_COLETA", modo: "COLETA", texto: "coleta da transportadora a agendar (ADM)" };
    return { etapa: "CONFIRMAR", modo: "COLETA", texto: `coleta agendada${t?.retorno ? `: ${t.retorno}` : ""}` };
  }
  if (g.modo === "RETIRADA") return { etapa: "CONFIRMAR", modo: "RETIRADA", texto: "retirada pelo cliente" };
  return { etapa: "GERENCIAR", sugestao: MODO_DA_FORMA[p.formaEntrega] || null, texto: p.formaEntrega ? `forma do pedido: ${p.formaEntrega.toLowerCase()}` : null };
}

// lote (lista do PCP): busca rotas e demandas ADM de uma vez
export async function estadosEntrega(ps) {
  const gs = ps.map((p) => (p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {}));
  const rIds = [...new Set(gs.map((g) => g.rotaDemandaId).filter(Boolean))], aIds = [...new Set(gs.map((g) => g.admDemandaId).filter(Boolean))];
  const rotas = new Map((rIds.length ? await prisma.rotaDemanda.findMany({ where: { id: { in: rIds } }, select: { id: true, status: true, concluidaEm: true, data: true } }).catch(() => []) : []).map((x) => [x.id, x]));
  const adm = new Map((aIds.length ? await prisma.admDemanda.findMany({ where: { id: { in: aIds } }, select: { id: true, status: true, retorno: true, concluidaEm: true } }).catch(() => []) : []).map((x) => [x.id, x]));
  const out = {};
  for (const p of ps) { try { out[p.numero] = await estadoEntrega(p, { rotas, adm }); } catch {} }
  return out;
}

async function clienteDo(p) {
  const cn = dig(p.cnpj); const c14 = cn.length > 11 && cn.length < 14 ? cn.padStart(14, "0") : cn;
  return (cn ? await prisma.cliente.findFirst({ where: { cnpj: { in: [...new Set([cn, c14, cn.replace(/^0+/, "")])] } } }) : null)
    || (p.cliente ? await prisma.cliente.findFirst({ where: { OR: [{ razaoSocial: { equals: p.cliente, mode: "insensitive" } }, { nomeFantasia: { equals: p.cliente, mode: "insensitive" } }] } }) : null);
}

// dados para o card "Gerenciar entrega"
export async function dadosEntrega(numero) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) } });
  if (!p) return { error: "Pedido não encontrado." };
  const c = await clienteDo(p);
  return { estado: await estadoEntrega(p), nfs: nfsDo(p), formaEntrega: p.formaEntrega || null, cliente: p.cliente,
    endereco: c ? juntaEnd(c) : "", contato: c?.preposto || "", telefone: c?.telefones || "", clienteId: c?.id || null, hoje: hojeSP() };
}

// b: { modo: ROTA|RETIRADA|COLETA, data?, endereco?, contato?, telefone?, obs? }
export async function definirEntrega(numero, b, u) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) } });
  if (!p) return { error: "Pedido não encontrado." };
  const g0 = p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {};
  if (g0.entregueEm) return { error: "O pedido já está com a entrega confirmada." };
  const modo = ["ROTA", "RETIRADA", "COLETA"].includes(b.modo) ? b.modo : null;
  if (!modo) return { error: "Escolha: rota de entrega, retirada ou coleta da transportadora." };
  const nfs = nfsDo(p);
  const g = { modo, definidoEm: new Date().toISOString(), definidoPor: nomeU(u), nfs, historico: [...(g0.historico || []), ...(g0.modo ? [{ modo: g0.modo, ate: new Date().toISOString() }] : [])].slice(-10) };
  if (modo === "ROTA") {
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String(b.data || "")) ? b.data : hojeSP();
    const c = await clienteDo(p);
    const { salvarDemanda } = await import("@/lib/rotas");
    const r = await salvarDemanda({ data, objetivo: "ENTREGA", destinoTipo: c ? "CLIENTE" : "OUTRO", destinoId: c?.id || null, destinoNome: up(c ? c.nomeFantasia || c.razaoSocial : p.cliente),
      endereco: String(b.endereco || (c ? juntaEnd(c) : "")).trim(), contato: b.contato ?? c?.preposto ?? "", telefone: b.telefone ?? c?.telefones ?? "",
      tarefa: `ENTREGA PEDIDO ${p.numero}${nfs.length ? ` · NF ${nfs.join(", ")}` : ""}`, horarioTipo: "LIVRE", obs: b.obs || null }, u);
    if (r?.error) return r;
    const d = r.demanda || r.d || r;
    const id = Number(d?.id) || null;
    if (id) await prisma.rotaDemanda.update({ where: { id }, data: { origem: "PEDIDO", origemRef: p.numero } }).catch(() => null);
    g.rotaDemandaId = id;
  } else if (modo === "COLETA") {
    const resp = await prisma.usuario.findFirst({ where: { ativo: true, nome: { contains: "BRENDA", mode: "insensitive" } }, select: { id: true, nome: true, sobrenome: true } })
      || await prisma.usuario.findFirst({ where: { ativo: true, setor: "ADMINISTRATIVO" }, orderBy: { id: "asc" }, select: { id: true, nome: true, sobrenome: true } });
    const desc = [`Agendar com a transportadora a coleta da NF ${nfs.join(", ") || "—"} do pedido ${p.numero} (${p.cliente}).`, b.obs ? `Obs.: ${b.obs}` : null,
      "Ao concluir, escreva no retorno a data e a transportadora: o pedido passa para \"Confirmar entrega\"."].filter(Boolean).join("\n");
    const d = await prisma.admDemanda.create({ data: { titulo: `AGENDAR COLETA · NF ${nfs.join(", ") || "—"} · PEDIDO ${p.numero} · ${up(p.cliente)}`.slice(0, 200), descricao: desc,
      responsavelId: resp?.id || null, responsavelNome: resp ? nomeU(resp) : null, prazo: dUTC(hojeSP()), prioridade: "NORMAL", tipo: "AGENDAR_COLETA", pedidoNumero: p.numero, ref: `NF:${nfs.join(",")}`,
      dados: { nfs, pedido: p.numero }, criadoPorId: u?.id || null, criadoPorNome: nomeU(u) || "SISTEMA" } });
    g.admDemandaId = d.id;
    if (resp?.id) { const m = await prisma.usuario.findFirst({ where: { ativo: true, isMaster: true }, select: { id: true } });
      await prisma.mensagem.create({ data: { deId: u?.id || m?.id || resp.id, paraId: resp.id, texto: `NOVA DEMANDA ADM: ${d.titulo} — ver em ADM › Demandas ADM.` } }).catch(() => null); }
  }
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { entregaGestao: g } });
  const estado = await estadoEntrega({ ...p, entregaGestao: g });
  await sincronizarTarefasEntrega([{ numero: p.numero, cliente: p.cliente, entrega: estado }]).catch(() => null);   // v1280 — tarefa da Brenda acompanha a etapa
  return { ok: true, estado };
}

// b: { data: AAAA-MM-DD, comprovante?: { nome, mime, base64 }, obs? }
export async function confirmarEntrega(numero, b, u) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) } });
  if (!p) return { error: "Pedido não encontrado." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.data || ""))) return { error: "Informe a data da entrega." };
  if (b.data > hojeSP()) return { error: "A data da entrega não pode ser futura." };
  // v1336 — pedido vendido só conclui (entregue) com contas a receber que cubram o total
  const pendentes = (() => {   /* v1413 — não depende do estado (pedido faturado antes da virada do ERP não tem estado e a entrega ficava sem NF) */ const g0 = p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {}; const at = [...nfsDo(p), ...(p.semNota && !nfsDo(p).length ? ["SEM-NF"] : [])];
    const ja = new Set((Array.isArray(g0.entregas) ? g0.entregas : g0.entregueEm ? [{ nfs: at }] : []).flatMap((e) => e.nfs || [])); return at.filter((n) => !ja.has(n)); })() || [];
  const ehTotal = p.status === "FATURADO" || !!p.semNota;   // v1403   // v1399 — entrega de faturamento parcial não exige as contas do pedido inteiro
  if (ehTotal && !p.interno && !b.dispensarContas) { const c = await (await import("@/lib/pedidoContas")).contasDosPedidos([p]).catch(() => null); const x = c?.[p.numero];
    if (x && !x.cobre) return { error: `O pedido ${p.numero} não tem contas a receber que cubram o total (R$ ${x.soma.toFixed(2).replace(".", ",")} de R$ ${(x.alvo ?? x.total).toFixed(2).replace(".", ",")}). Lance as contas (card do pedido › Faturar) ou dispense as contas para concluir.`, semContas: true }; }
  const g = { ...(p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {}) };
  let comprovanteId = null;
  if (b.comprovante?.base64) {
    const a = await prisma.pedidoArquivo.create({ data: { pedidoNumero: p.numero, tipo: "COMPROVANTE_ENTREGA", nome: String(b.comprovante.nome || "comprovante").slice(0, 200), mime: b.comprovante.mime || null,
      conteudo: String(b.comprovante.base64).replace(/^data:[^,]*,/, ""), criadoPorNome: nomeU(u) } });
    comprovanteId = a.id;
  }
  // v1397 — concluída sem contas a receber cobrindo o total (dispensado por quem confirmou)
  if (b.dispensarContas) await prisma.pedidoVenda.update({ where: { id: p.id }, data: { obs: [p.obs, `ENTREGA CONCLUÍDA COM CONTAS A RECEBER DISPENSADAS · ${nomeU(u)} · ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`].filter(Boolean).join(" · ").slice(0, 2000) } }).catch(() => null);
  // v1399 — registra a entrega desta(s) NF(s); a próxima (restante faturado) começa do zero (forma de entrega nova)
  const entregas = [...(Array.isArray(g.entregas) ? g.entregas : g.entregueEm ? [{ data: g.entregueEm, nfs: [...nfsDo(p)].filter((n) => !pendentes.includes(n)), modo: g.modo || null, legado: true }] : []),
    { data: b.data, nfs: pendentes, modo: g.modo || null, por: nomeU(u), em: new Date().toISOString(), comprovanteId: null, obs: b.obs || null }];
  for (const k of ["modo", "rotaDemandaId", "admDemandaId", "dataRota", "endereco", "contato", "telefone"]) if (!ehTotal) delete g[k];
  g.entregas = entregas;
  Object.assign(g, { entregueEm: ehTotal ? b.data : null, confirmadoPor: nomeU(u), confirmadoEm: new Date().toISOString(), comprovanteId, obsEntrega: b.obs || null, contasDispensadas: !!b.dispensarContas || undefined, ...(ehTotal ? { modo: g.modo || "RETIRADA" } : {}) });
  g.entregas[g.entregas.length - 1].comprovanteId = comprovanteId;
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { entregaGestao: g } });
  if (ehTotal) await prisma.pp.updateMany({ where: { numero: p.numero, entregueEm: null }, data: { entregueEm: dUTC(b.data), entreguePor: nomeU(u) } }).catch(() => null);
  const estado = await estadoEntrega({ ...p, entregaGestao: g });
  await sincronizarTarefasEntrega([{ numero: p.numero, cliente: p.cliente, entrega: estado }]).catch(() => null);   // v1280 — tarefa da Brenda acompanha a etapa
  return { ok: true, estado };
}

export async function comprovante(numero) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numero) }, select: { entregaGestao: true } });
  const id = p?.entregaGestao?.comprovanteId;
  return id ? prisma.pedidoArquivo.findUnique({ where: { id } }) : null;
}

// ---------- v1280 — tarefa "PROVIDENCIAR ENTREGA" para a Brenda, designada pelo Igor ----------
// Abre quando o pedido está em Providenciar entrega (GERENCIAR) e só conclui sozinha quando sai dessa etapa
// (rota, coleta ou retirada definida, ou entregue). Uma por pedido (pcpChave ENTREGA|<nº>); volta a abrir se a rota for cancelada.
const semAcE = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
async function usuarioPorNome(prefixo, extra = {}) {
  const us = await prisma.usuario.findMany({ where: { ativo: true, ...extra }, select: { id: true, nome: true, sobrenome: true, setor: true }, orderBy: { id: "asc" } });
  return us.find((u) => semAcE(u.nome).startsWith(prefixo)) || null;
}
export const chaveTarefaEntrega = (numero) => `ENTREGA|${numero}`;
export async function sincronizarTarefasEntrega(lista) {
  const ps = (lista || []).filter((p) => p?.numero);
  if (!ps.length) return { abertas: 0, concluidas: 0 };
  const ts = await prisma.tarefa.findMany({ where: { pcpChave: { in: ps.map((p) => chaveTarefaEntrega(p.numero)) } } });
  const porChave = new Map(ts.map((t) => [t.pcpChave, t]));
  let brenda, igor, abertas = 0, concluidas = 0;
  for (const p of ps) {
    const t = porChave.get(chaveTarefaEntrega(p.numero));
    const providenciar = p.entrega?.etapa === "GERENCIAR";
    if (providenciar) {
      if (t && ["ABERTA", "EM_ANDAMENTO"].includes(t.status) && !t.excluidaEm) continue;
      if (t && !t.excluidaEm) { await prisma.tarefa.update({ where: { id: t.id }, data: { status: "ABERTA", concluidaEm: null, concluidaPorNome: null, retorno: null, prazo: dUTC(hojeSP()) } }); abertas++; continue; }
      if (t) continue;   // excluída à mão: não recria
      brenda ??= await usuarioPorNome("BRENDA"); igor ??= await usuarioPorNome("IGOR", { isMaster: true }) || await usuarioPorNome("IGOR");
      if (!brenda) continue;
      const nfs = (p.docs || []).filter((d) => !d.cancelada).map((d) => d.numero);
      await prisma.tarefa.create({ data: {
        titulo: `PROVIDENCIAR ENTREGA · PEDIDO ${p.numero} · ${up(p.cliente)}`.slice(0, 200),
        descricao: [`Pedido ${p.numero} faturado${nfs.length ? ` (NF ${nfs.join(", ")})` : p.semNota ? " sem nota" : ""}: definir a entrega em Operação › coluna Entrega › "Providenciar entrega".`,
          "Rota (entrega própria), coleta (transportadora) ou retirada pelo cliente.", "Esta tarefa conclui sozinha quando o pedido sai de \"Providenciar entrega\"."].join("\n"),
        setor: "GESTAO", responsavelId: brenda.id, responsavelNome: nomeU(brenda), criadoPorId: igor?.id || brenda.id, criadoPorNome: igor ? nomeU(igor) : "SISTEMA",
        prazo: dUTC(hojeSP()), tipo: "PADRAO", publica: true, pcpChave: chaveTarefaEntrega(p.numero) } }).then(() => abertas++).catch((e) => console.log("entrega/tarefa:", e.message));
      // a demanda ADM antiga de entrega do mesmo pedido (PROGRAMAR ENTREGA…) sai do caminho: vale a tarefa
      await prisma.admDemanda.updateMany({ where: { pedidoNumero: p.numero, status: { not: "CONCLUIDA" }, tipo: { in: ["PROGRAMAR_ENTREGA", "ENTREGA_TRANSPORTADORA", "ENTREGA_FRETEBRAS", "PROGRAMAR_RETIRADA"] } },
        data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: "SISTEMA", retorno: "SUBSTITUÍDA PELA TAREFA PROVIDENCIAR ENTREGA (Operação › coluna Entrega)" } }).catch(() => null);
    } else if (t && ["ABERTA", "EM_ANDAMENTO"].includes(t.status) && p.entrega) {
      await prisma.tarefa.update({ where: { id: t.id }, data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: "SISTEMA", emAndamentoDesde: null,
        retorno: `ENTREGA: ${String(p.entrega.texto || p.entrega.etapa).toUpperCase()}`.slice(0, 4000) } });
      concluidas++;
    }
  }
  return { abertas, concluidas };
}
// a Brenda não conclui à mão enquanto o pedido estiver em Providenciar entrega
export async function tarefaEntregaBloqueada(t) {
  const m = /^ENTREGA\|(.+)$/.exec(String(t?.pcpChave || ""));
  if (!m) return null;
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: m[1] } });
  const e = p ? await estadoEntrega(p).catch(() => null) : null;
  return e?.etapa === "GERENCIAR" ? "Esta tarefa conclui sozinha: defina a entrega do pedido em Operação › coluna Entrega (rota, coleta ou retirada)." : null;
}
