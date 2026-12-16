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

// v1578 — NF de remessa (acompanha o transporte): com ela, a entrega é a da remessa; a NF de venda que vier depois não gera outra entrega
const remessasDe = (p) => (Array.isArray(p?.entregaGestao?.remessas) ? p.entregaGestao.remessas.filter((x) => x?.numero) : []);
const nfsDo = (p) => (remessasDe(p).length ? remessasDe(p).map((x) => String(x.numero)) : nfsDoVenda(p));
const nfsDoVenda = (p) => [...new Set([...(Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas.map((x) => x?.numero) : []), ...(Array.isArray(p.kmNfs) ? p.kmNfs.filter((x) => !x?.cancelada).map((x) => x?.numero) : []),
  ...String(p.nfNumero || "").split(/[,\s]+/)].filter(Boolean).map((x) => String(x).replace(/^NF\s*/i, "")))];

// v1649 — entregas já feitas do pedido: as registradas (confirmação com CR) + a rota concluída pelo motorista, que conta como
//   entrega das NFs que ela levava (as definidas na rota ou, sem isso, as emitidas até o dia da rota)
const isoD = (x) => (x ? new Date(x).toISOString().slice(0, 10) : null);
async function rotaConcluidaDe(g, cache = {}) {
  if (g.modo !== "ROTA" || !g.rotaDemandaId || g.crExige) return null;
  const d = cache.rotas?.get(g.rotaDemandaId) ?? await prisma.rotaDemanda.findUnique({ where: { id: g.rotaDemandaId }, select: { id: true, status: true, concluidaEm: true, data: true } }).catch(() => null);
  return d?.status === "CONCLUIDA" ? d : null;
}
function nfsAteData(p, data) {
  const emi = new Map((Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []).filter((x) => x?.numero).map((x) => [String(x.numero).replace(/^NF\s*/i, ""), isoD(x.emissao)]));
  return nfsDo(p).filter((n) => { const e = emi.get(n); return !e || e <= data; });
}
export async function entregasFeitas(p, g, cache = {}) {
  const nfsAt = [...nfsDo(p), ...(p.semNota && !nfsDo(p).length ? ["SEM-NF"] : [])];
  const reg = Array.isArray(g.entregas) && g.entregas.some((e) => (e.nfs || []).length) ? g.entregas.filter((e) => (e.nfs || []).length || e.legado) : g.entregueEm ? [{ data: g.entregueEm, nfs: nfsAt, modo: g.modo || null, legado: true }] : [];
  const rota = await rotaConcluidaDe(g, cache);
  const ents = [...reg];
  if (rota && !reg.some((e) => e.rotaDemandaId === rota.id)) {
    const data = isoD(rota.concluidaEm);
    const nfsR = (Array.isArray(g.nfs) && g.nfs.length ? g.nfs.map(String) : nfsAteData(p, data)).filter((n) => !reg.some((e) => (e.nfs || []).includes(n)));
    ents.push({ data: rota.concluidaEm, nfs: nfsR.length ? nfsR : nfsAt, modo: "ROTA", rotaDemandaId: rota.id, porRota: true });
  }
  return { ents, rota, nfsAt };
}
const resumoEnt = (ents) => ents.map((e) => ({ comprovanteIds: e.comprovanteIds || undefined, data: isoD(e.data), nfs: (e.nfs || []).filter((n) => n !== "SEM-NF"), semNota: (e.nfs || []).includes("SEM-NF") || undefined, modo: e.modo || null, porRota: e.porRota || undefined, comprovanteId: e.comprovanteId || null }));

// estado atual (sem gravar); a rota concluída e a demanda ADM concluída são lidas aqui
export async function estadoEntrega(p, cache = {}) {
  const e = await estadoEntrega0(p, cache);
  return e;
}
async function estadoEntrega0(p, cache = {}) {
  const g = p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {};
  const temNf = p.status === "FATURADO" || !!p.semNota || nfsDo(p).length > 0;   // v1322 — faturado sem nota também entra no fluxo de entrega
  if (!temNf && !g.modo) return null;
  // v1274 — só pedidos faturados a partir da virada do ERP (01/12/2026); os antigos já foram entregues fora do sistema
  const ultFat = [p.faturadoEm, p.semNota ? p.semNotaEm : null, ...remessasDe(p).map((x) => x.emissao), ...(Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas.map((x) => x?.emissao) : [])].filter(Boolean).map((x) => new Date(x).toISOString().slice(0, 10)).sort().pop();
  if (!g.modo && !g.entregueEm && !(ultFat && ultFat >= (process.env.ENTREGA_DESDE || "2026-12-01"))) return null;
  // v1399 — entrega por faturamento: cada entrega cobre as NFs faturadas até então. Faturado parcial entregue → "Parcialmente entregue";
  //   NF nova (restante faturado) → volta a "Providenciar entrega"; tudo faturado e entregue → "Entregue"
  const { ents, rota, nfsAt } = await entregasFeitas(p, g, cache);
  const feitas = new Set(ents.flatMap((e) => e.nfs || []));
  const pendNf = nfsAt.filter((n) => !feitas.has(n));
  const total = p.status === "FATURADO" || !!p.semNota || remessasDe(p).length > 0;   // v1403 · v1578 remessa = entrega do pedido — faturado sem nota é faturamento do pedido inteiro
  const lista = resumoEnt(ents);
  if (ents.length && !pendNf.length) {
    const ult = ents[ents.length - 1];
    if (total) return { etapa: "ENTREGUE", modo: ult.modo || g.modo || null, entregueEm: ult.data, parciais: ents.length > 1 ? ents.length : undefined, lista, texto: `entregue em ${String(ult.data).slice(0, 10).split("-").reverse().join("/")}${ents.length > 1 ? ` (${ents.length} entregas)` : ""}` };
    return { etapa: "ENTREGUE_PARCIAL", entregueEm: ult.data, entregas: ents.length, lista, pendentes: [], texto: `parcialmente entregue (NF ${[...feitas].filter((n) => n !== "SEM-NF").join(", ")}) · o restante volta para "Providenciar entrega" quando for faturado` };
  }
  // v1649 — já houve entrega e há NF nova a entregar: mostra "entregue parcialmente" e o andamento da entrega que falta
  const parc = (x) => (ents.length ? { ...x, parcialEntregue: true, entregas: ents.length, lista, pendentes: pendNf.filter((n) => n !== "SEM-NF"), entregueEm: ents[ents.length - 1].data } : x);
  if (ents.length && (rota || (g.entregueEm && !(Array.isArray(g.entregas) && g.entregas.length)) || !g.modo)) return parc({ etapa: "GERENCIAR", sugestao: MODO_DA_FORMA[p.formaEntrega] || null, texto: `entregue parcialmente · NF ${pendNf.join(", ")} a entregar` });
  return parc(await fluxoEntrega(p, g, cache));
}
async function fluxoEntrega(p, g, cache) {
  if (g.modo === "ROTA" && g.rotaDemandaId) {
    const d = cache.rotas?.get(g.rotaDemandaId) ?? await prisma.rotaDemanda.findUnique({ where: { id: g.rotaDemandaId }, select: { id: true, status: true, concluidaEm: true, data: true } }).catch(() => null);
    // v1430 — rota concluída pelo motorista: falta a Brenda subir a NF assinada (CR) para ficar entregue
    if (d?.status === "CONCLUIDA" && g.crExige) return { etapa: "CONFIRMAR", modo: "ROTA", rotaConcluida: true, concluidaEm: d.concluidaEm, tarefaEntregarId: g.tarefaEntregarId || null,
      texto: `rota concluída em ${new Date(d.concluidaEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · aguardando a NF assinada (CR)` };
    if (d?.status === "CONCLUIDA") return { etapa: "ENTREGUE", modo: "ROTA", entregueEm: d.concluidaEm, texto: `entregue pela rota em ${new Date(d.concluidaEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`, rotaDemandaId: d.id };
    if (d && d.status !== "CANCELADA") return { etapa: "EM_ROTA", modo: "ROTA", texto: `rota de entrega em ${new Date(d.data).toISOString().slice(0, 10).split("-").reverse().join("/")}`, rotaDemandaId: d.id };
    return { etapa: "GERENCIAR", sugestao: MODO_DA_FORMA[p.formaEntrega] || null, texto: "a rota de entrega foi cancelada" };
  }
  const prev = g.dataPrevista ? String(g.dataPrevista).slice(0, 10).split("-").reverse().join("/") : null;
  if (g.modo === "COLETA" && g.crExige) return { etapa: "CONFIRMAR", modo: "COLETA", dataPrevista: g.dataPrevista || null, tarefaEntregarId: g.tarefaEntregarId || null, texto: `coleta da transportadora prevista em ${prev || "—"} · concluir com a NF escaneada (CR)` };
  if (g.modo === "RETIRADA" && g.crExige) return { etapa: "CONFIRMAR", modo: "RETIRADA", dataPrevista: g.dataPrevista || null, tarefaEntregarId: g.tarefaEntregarId || null, texto: `retirada prevista em ${prev || "—"} · concluir com a NF assinada (CR)` };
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
    endereco: c ? juntaEnd(c) : "", contato: c?.preposto || "", telefone: c?.telefones || "", clienteId: c?.id || null, hoje: hojeSP(),
    comprovantes: await prisma.pedidoArquivo.findMany({ where: { pedidoNumero: p.numero, tipo: "COMPROVANTE_ENTREGA" }, select: { id: true, nome: true }, orderBy: { id: "asc" } }).catch(() => []) };   // v1663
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
  const dataPrev = /^\d{4}-\d{2}-\d{2}$/.test(String(b.data || "")) ? b.data : null;
  if (modo !== "ROTA" && !dataPrev) return { error: modo === "RETIRADA" ? "Informe a data prevista da retirada." : "Informe a data prevista da coleta." };
  // v1649 — entregas anteriores (inclusive a rota já concluída) ficam registradas; esta entrega leva só as NFs que faltam
  const { ents: ants } = await entregasFeitas(p, g0);
  const jaEnt = new Set(ants.flatMap((e) => e.nfs || []));
  const nfsNovas = nfs.filter((n) => !jaEnt.has(n));
  const g = { modo, crExige: true, definidoEm: new Date().toISOString(), definidoPor: nomeU(u), nfs: nfsNovas.length ? nfsNovas : nfs, ...(ants.length ? { entregas: ants.map(({ porRota, ...e }) => e) } : {}), historico: [...(g0.historico || []), ...(g0.modo ? [{ modo: g0.modo, ate: new Date().toISOString() }] : [])].slice(-10) };
  if (modo === "ROTA") {
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String(b.data || "")) ? b.data : hojeSP();
    const c = await clienteDo(p);
    const { salvarDemanda } = await import("@/lib/rotas");
    const r = await salvarDemanda({ data, objetivo: "ENTREGA", destinoTipo: c ? "CLIENTE" : "OUTRO", destinoId: c?.id || null, destinoNome: up(c ? c.nomeFantasia || c.razaoSocial : p.cliente),
      endereco: String(b.endereco || (c ? juntaEnd(c) : "")).trim(), contato: b.contato ?? c?.preposto ?? "", telefone: b.telefone ?? c?.telefones ?? "",
      tarefa: `ENTREGA PEDIDO ${p.numero}${g.nfs.length ? ` · NF ${g.nfs.join(", ")}` : ""}`, horarioTipo: "LIVRE", obs: b.obs || null }, u);
    if (r?.error) return r;
    const d = r.demanda || r.d || r;
    const id = Number(d?.id) || null;
    if (id) await prisma.rotaDemanda.update({ where: { id }, data: { origem: "PEDIDO", origemRef: p.numero } }).catch(() => null);
    g.rotaDemandaId = id;
  } else {   // v1430 — retirada ou coleta: tarefa da Brenda na data prevista; conclui subindo a NF escaneada com o recebido (CR)
    g.dataPrevista = dataPrev;
    const t = await tarefaEntregar({ ...p, entregaGestao: g }, modo, dataPrev, u, b.obs);
    if (t?.id) g.tarefaEntregarId = t.id;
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
  const g00 = p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {};
  const { ents: entsAnt, nfsAt: at0 } = await entregasFeitas(p, g00);   // v1649 — inclui a rota já concluída
  const pendentes = (() => { const ja = new Set(entsAnt.flatMap((e) => e.nfs || [])); return at0.filter((n) => !ja.has(n)); })() || [];
  const ehTotal = p.status === "FATURADO" || !!p.semNota || remessasDe(p).length > 0;   // v1403   // v1399 — entrega de faturamento parcial não exige as contas do pedido inteiro
  if (ehTotal && !remessasDe(p).length && !p.interno && !b.dispensarContas && !b.porTarefa) {   /* v1430 — CR subido na tarefa: a crítica de contas fica na Operação */ const c = await (await import("@/lib/pedidoContas")).contasDosPedidos([p]).catch(() => null); const x = c?.[p.numero];
    if (x && !x.cobre) return { error: `O pedido ${p.numero} não tem contas a receber que cubram o total (R$ ${x.soma.toFixed(2).replace(".", ",")} de R$ ${(x.alvo ?? x.total).toFixed(2).replace(".", ",")}). Lance as contas (card do pedido › Faturar) ou dispense as contas para concluir.`, semContas: true }; }
  const g = { ...(p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {}) };
  // v1663 — o CR pode ter vários arquivos (b.comprovantes: [{ nome, mime, base64 }]); o primeiro continua sendo o comprovanteId
  const arqs = [...(Array.isArray(b.comprovantes) ? b.comprovantes : []), ...(b.comprovante ? [b.comprovante] : [])].filter((x) => x?.base64);
  const nfTxt = pendentes.filter((n) => n !== "SEM-NF").length ? `NF ${pendentes.filter((n) => n !== "SEM-NF").join(", ")}` : "SEM NF";
  const comprovanteIds = [];
  for (const [k, x] of arqs.entries()) {
    const ext = (String(x.nome || "").match(/\.[a-z0-9]+$/i) || [".pdf"])[0];
    const a = await prisma.pedidoArquivo.create({ data: { pedidoNumero: p.numero, tipo: "COMPROVANTE_ENTREGA", nome: `CR ${nfTxt} - PEDIDO ${p.numero}${arqs.length > 1 ? ` (${k + 1} de ${arqs.length})` : ""}${ext}`.slice(0, 200),   /* v1430 — CR com a NF */ mime: x.mime || null,
      conteudo: String(x.base64).replace(/^data:[^,]*,/, ""), criadoPorNome: nomeU(u) } });
    comprovanteIds.push(a.id);
  }
  const comprovanteId = comprovanteIds[0] || null;
  // v1397 — concluída sem contas a receber cobrindo o total (dispensado por quem confirmou)
  if (b.dispensarContas) await prisma.pedidoVenda.update({ where: { id: p.id }, data: { obs: [p.obs, `ENTREGA CONCLUÍDA COM CONTAS A RECEBER DISPENSADAS · ${nomeU(u)} · ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`].filter(Boolean).join(" · ").slice(0, 2000) } }).catch(() => null);
  // v1399 — registra a entrega desta(s) NF(s); a próxima (restante faturado) começa do zero (forma de entrega nova)
  const entregas = [...entsAnt.map(({ porRota, ...e }) => e),
    { data: b.data, nfs: pendentes, modo: g.modo || null, por: nomeU(u), em: new Date().toISOString(), comprovanteId: null, obs: b.obs || null }];
  for (const k of ["modo", "rotaDemandaId", "admDemandaId", "dataRota", "endereco", "contato", "telefone", "tarefaEntregarId", "dataPrevista", "crExige"]) if (!ehTotal) delete g[k];
  g.entregas = entregas;
  Object.assign(g, { entregueEm: ehTotal ? b.data : null, confirmadoPor: nomeU(u), confirmadoEm: new Date().toISOString(), comprovanteId, obsEntrega: b.obs || null, contasDispensadas: !!b.dispensarContas || undefined, ...(ehTotal ? { modo: g.modo || "RETIRADA" } : {}) });
  g.entregas[g.entregas.length - 1].comprovanteId = comprovanteId;
  if (comprovanteIds.length > 1) { g.comprovanteIds = comprovanteIds; g.entregas[g.entregas.length - 1].comprovanteIds = comprovanteIds; }
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { entregaGestao: g } });
  if (ehTotal) await prisma.pp.updateMany({ where: { numero: p.numero, entregueEm: null }, data: { entregueEm: dUTC(b.data), entreguePor: nomeU(u) } }).catch(() => null);
  const estado = await estadoEntrega({ ...p, entregaGestao: g });
  await sincronizarTarefasEntrega([{ numero: p.numero, cliente: p.cliente, entrega: estado }]).catch(() => null);   // v1280 — tarefa da Brenda acompanha a etapa
  if (!b.porTarefa) await prisma.tarefa.updateMany({ where: { pcpChave: { startsWith: `ENTREGAR|${p.numero}|` }, status: { in: ["ABERTA", "EM_ANDAMENTO"] } },   // v1430 — confirmada pela tela
    data: { status: "CONCLUIDA", concluidaEm: new Date(), concluidaPorNome: nomeU(u) || "SISTEMA", retorno: "ENTREGA CONFIRMADA NA OPERAÇÃO (COM O CR)" } }).catch(() => null);
  return { ok: true, estado };
}

export async function comprovante(numero, arquivoId) {
  if (arquivoId) return prisma.pedidoArquivo.findFirst({ where: { id: Number(arquivoId) || 0, pedidoNumero: String(numero), tipo: "COMPROVANTE_ENTREGA" } });   // v1430 — CR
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
      const nfs = (p.docs || []).filter((d) => !d.cancelada && d.tipo !== "CR").map((d) => d.numero);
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


// ---------- v1430 — tarefas de entrega da Brenda com o CR (NF escaneada com o recebido) ----------
//   RETIRADA → "ENTREGAR AO CLIENTE" na data prevista · COLETA → "ENTREGAR À TRANSPORTADORA" na data prevista
//   ROTA → quando o motorista conclui a parada: "CONFIRMAR ENTREGA" no mesmo dia. Conclui só com o PDF anexado na tarefa:
//   o arquivo vai para os documentos do pedido (chip CR) e o pedido fica Entregue.
export const chaveTarefaEntregar = (numero, nfs, modo) => `ENTREGAR|${numero}|${(nfs || []).join(",") || "SEM-NF"}|${modo}`;
const TIT_ENTREGAR = { RETIRADA: "ENTREGAR AO CLIENTE", COLETA: "ENTREGAR À TRANSPORTADORA", ROTA: "CONFIRMAR ENTREGA" };
export async function tarefaEntregar(p, modo, data, u, obs) {
  const brenda = await usuarioPorNome("BRENDA");
  if (!brenda) return null;
  const igor = await usuarioPorNome("IGOR", { isMaster: true }) || await usuarioPorNome("IGOR");
  const nfs = nfsDo(p);
  const nfTxt = nfs.length ? `NF ${nfs.join(", ")}` : "SEM NF";
  const chave = chaveTarefaEntregar(p.numero, nfs, modo);
  const titulo = `${TIT_ENTREGAR[modo]} · ${nfTxt} · PEDIDO ${p.numero} · ${up(p.cliente)}`.slice(0, 200);
  const descricao = [
    modo === "RETIRADA" ? `O cliente ${up(p.cliente)} retira o pedido ${p.numero} (${nfTxt}) em ${String(data).split("-").reverse().join("/")}.`
      : modo === "COLETA" ? `A transportadora coleta o pedido ${p.numero} (${nfTxt}) de ${up(p.cliente)} em ${String(data).split("-").reverse().join("/")}.`
      : `O motorista concluiu a entrega do pedido ${p.numero} (${nfTxt}) para ${up(p.cliente)}.`,
    modo === "ROTA" ? "Para concluir: anexe nesta tarefa a NF assinada pelo cliente (PDF ou foto; pode ser mais de um arquivo)." : "Para concluir: anexe nesta tarefa a NF com o recebido (assinatura de quem retirou/coletou) — PDF ou foto; pode ser mais de um arquivo.",
    "O arquivo vai para os documentos do pedido na Operação (chip CR) e o pedido passa para Entregue.",
    obs ? `Obs.: ${obs}` : null].filter(Boolean).join("\n");
  const ja = await prisma.tarefa.findUnique({ where: { pcpChave: chave } }).catch(() => null);
  if (ja) return prisma.tarefa.update({ where: { id: ja.id }, data: { titulo, descricao, prazo: dUTC(data), ...(["CANCELADA"].includes(ja.status) ? { status: "ABERTA", concluidaEm: null } : {}) } });
  return prisma.tarefa.create({ data: { titulo, descricao, setor: "GESTAO", responsavelId: brenda.id, responsavelNome: nomeU(brenda), criadoPorId: igor?.id || u?.id || brenda.id,
    criadoPorNome: igor ? nomeU(igor) : nomeU(u) || "SISTEMA", prazo: dUTC(data), tipo: "PADRAO", publica: true, pcpChave: chave } });
}
// rota concluída pelo motorista → tarefa CONFIRMAR ENTREGA no mesmo dia (uma vez)
export async function tarefasRotasConcluidas(ps) {
  for (const p of ps || []) {
    const e = p.entrega; if (!(e?.etapa === "CONFIRMAR" && e.rotaConcluida && !e.tarefaEntregarId)) continue;
    const pv = await prisma.pedidoVenda.findFirst({ where: { numero: String(p.numero) } }); if (!pv) continue;
    const g = { ...(pv.entregaGestao || {}) }; if (g.tarefaEntregarId) continue;
    const dia = new Date(new Date(e.concluidaEm || Date.now()).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
    const t = await tarefaEntregar(pv, "ROTA", dia, null).catch((x) => { console.log("entrega/tarefa rota:", x.message); return null; });
    if (t?.id) await prisma.pedidoVenda.update({ where: { id: pv.id }, data: { entregaGestao: { ...g, tarefaEntregarId: t.id } } });
  }
}
// conclusão da tarefa: exige o PDF; ao concluir, o PDF vira o CR do pedido e a entrega é confirmada
export async function bloqueioTarefaEntregar(t) {
  if (!String(t?.pcpChave || "").startsWith("ENTREGAR|")) return null;
  // v1664 — vale PDF ou foto (PNG/JPG) da NF com o recebido
  const a = await prisma.tarefaArquivo.findFirst({ where: { tarefaId: t.id, OR: [{ mime: { contains: "pdf" } }, { mime: { startsWith: "image/" } }, ...[".pdf", ".png", ".jpg", ".jpeg", ".webp", ".heic"].map((e) => ({ nome: { endsWith: e, mode: "insensitive" } }))] }, select: { id: true } });
  return a ? null : "Para concluir, anexe nesta tarefa a NF com o recebido (assinada) — PDF ou foto. Vai para os documentos do pedido (CR).";
}
export async function aoConcluirTarefaEntregar(t, u) {
  const m = /^ENTREGAR\|([^|]+)\|/.exec(String(t?.pcpChave || "")); if (!m) return null;
  // v1663 — todos os PDFs e imagens da tarefa viram o CR do pedido (antes só o último PDF)
  const as = await prisma.tarefaArquivo.findMany({ where: { tarefaId: t.id, OR: [{ mime: { contains: "pdf" } }, { mime: { startsWith: "image/" } }, ...[".pdf", ".png", ".jpg", ".jpeg", ".webp", ".heic"].map((e) => ({ nome: { endsWith: e, mode: "insensitive" } }))] }, orderBy: { id: "asc" } });
  if (!as.length) return null;
  return confirmarEntrega(m[1], { data: hojeSP(), porTarefa: true, comprovantes: as.map((a) => ({ nome: a.nome, mime: a.mime || (/\.(png|jpe?g|webp|heic)$/i.test(a.nome || "") ? `image/${(a.nome.match(/\.(\w+)$/)[1] || "png").toLowerCase().replace("jpg", "jpeg")}` : "application/pdf"), base64: a.conteudo })),
    obs: `CR SUBIDO NA TAREFA "${t.titulo}"` }, u);
}

// v1578 — NF de remessa autorizada: entra na entrega do pedido (Providenciar entrega)
export async function registrarRemessa(numeroPedido, nf) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numeroPedido) } });
  if (!p) return null;
  const g = p.entregaGestao && typeof p.entregaGestao === "object" ? { ...p.entregaGestao } : {};
  const l = Array.isArray(g.remessas) ? g.remessas : [];
  if (l.some((x) => String(x.numero) === String(nf.numero))) return g;
  g.remessas = [...l, { numero: String(nf.numero), emissao: nf.emissao || hojeSP(), id: nf.id || null }];
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { entregaGestao: g } });
  try { const estado = await estadoEntrega({ ...p, entregaGestao: g }); await sincronizarTarefasEntrega([{ numero: p.numero, cliente: p.cliente, entrega: estado, docs: g.remessas.map((x) => ({ tipo: "NF-e", numero: x.numero })) }]); } catch (e) { console.log("remessa/entrega:", e.message); }
  return g;
}
// remessas já autorizadas que ainda não entraram na entrega
export async function remessasPendentes() {
  const l = await prisma.nfeEmissao.findMany({ where: { origem: "PEDIDO_REMESSA", ambiente: "PRODUCAO", status: "AUTORIZADA", pedidoNumero: { not: null } }, select: { id: true, numero: true, pedidoNumero: true, createdAt: true } });
  const out = [];
  for (const x of l) { await registrarRemessa(x.pedidoNumero, { numero: x.numero, id: x.id, emissao: new Date(x.createdAt - 3 * 3600e3).toISOString().slice(0, 10) }); out.push(`${x.pedidoNumero}: NF ${x.numero}`); }
  return out;
}
// v1579 — NF de remessa cancelada: sai da entrega do pedido
export async function tirarRemessa(numeroPedido, numeroNf) {
  const p = await prisma.pedidoVenda.findFirst({ where: { numero: String(numeroPedido || "") } });
  if (!p) return null;
  const g = p.entregaGestao && typeof p.entregaGestao === "object" ? { ...p.entregaGestao } : {};
  g.remessas = (Array.isArray(g.remessas) ? g.remessas : []).filter((x) => String(x.numero) !== String(numeroNf));
  await prisma.pedidoVenda.update({ where: { id: p.id }, data: { entregaGestao: g } });
  return g;
}
