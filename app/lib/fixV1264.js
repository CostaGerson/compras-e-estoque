// v1264 — uma vez: os pedidos de serviço lançados para a RPC CONFECCAO são da CENARIO COMERCIAL (ficha de inscrição da PBH).
//   Exclui o cadastro da RPC, cadastra a Cenário e troca o cliente dos pedidos (as NFS-e da RPC são canceladas pelo movimento fiscal).
import { prisma } from "@/lib/prisma";

const CHAVE = "FIX|v1264|RPC_CENARIO";
const PEDIDOS = ["26115029", "26115038", "26115039", "26115045", "26115057"];
const RPC = ["07073508000169", "7073508000169"];
const CENARIO = { razaoSocial: "CENARIO COMERCIAL LTDA", nomeFantasia: "CENARIO COMERCIAL", cnpj: "22108377000100", logradouro: "RUA RIO GRANDE DO SUL", numero: "259",
  bairro: "CENTRO", municipio: "BELO HORIZONTE", uf: "MG", cep: "30170110", obs: "INSCRIÇÃO MUNICIPAL (PBH) 0.343.726/001-6 · responsável PATRICIA LODI CARSALADE VON GOSSLER KUBITZ" };

export async function trocarRpcPorCenario() {
  if (await prisma.finConfig.findUnique({ where: { chave: CHAVE } })) return null;
  const log = [];
  const c = await prisma.cliente.upsert({ where: { cnpj: CENARIO.cnpj }, create: CENARIO, update: CENARIO });
  log.push(`cliente ${c.id} CENARIO cadastrado`);
  const ps = await prisma.pedidoVenda.updateMany({ where: { numero: { in: PEDIDOS } }, data: { cliente: CENARIO.razaoSocial, cnpj: CENARIO.cnpj, atualizadoPorNome: "SISTEMA (v1264)" } });
  log.push(`${ps.count} pedido(s) trocados para a CENARIO`);
  const pp = await prisma.pp.updateMany({ where: { numero: { in: PEDIDOS } }, data: { clienteNome: CENARIO.razaoSocial, clienteCnpj: CENARIO.cnpj, clienteEndereco: "RUA RIO GRANDE DO SUL, 259 - CENTRO - BELO HORIZONTE/MG - 30170-110" } }).catch((e) => ({ count: `erro ${e.message}` }));
  log.push(`${pp.count} PP(s) trocados`);
  const outros = await prisma.pedidoVenda.findMany({ where: { cnpj: { in: RPC } }, select: { numero: true } });
  if (outros.length) log.push(`ainda com o CNPJ da RPC: ${outros.map((x) => x.numero).join(", ")}`);
  const del = await prisma.cliente.deleteMany({ where: { cnpj: { in: RPC } } }).catch((e) => ({ count: `erro ${e.message}` }));
  log.push(`${del.count} cadastro(s) da RPC excluído(s)`);
  await prisma.finConfig.create({ data: { chave: CHAVE, valor: JSON.stringify({ em: new Date().toISOString(), log }) } });
  console.log("[v1264]", log.join(" · "));
  return log;
}

// v1266 — inscrição municipal da Cenário e o pedido 26115037 (estava como IMAGEM UNIFORMES) passa para a Cenário
export async function acertosV1266() {
  const K = "FIX|v1266|CENARIO";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const log = [];
  const c = await prisma.cliente.updateMany({ where: { cnpj: CENARIO.cnpj }, data: { inscricaoMunicipal: "03437260016" } });
  log.push(`IM na Cenário: ${c.count}`);
  const p = await prisma.pedidoVenda.updateMany({ where: { numero: "26115037" }, data: { cliente: CENARIO.razaoSocial, cnpj: CENARIO.cnpj, atualizadoPorNome: "SISTEMA (v1266)" } });
  const pp = await prisma.pp.updateMany({ where: { numero: "26115037" }, data: { clienteNome: CENARIO.razaoSocial, clienteCnpj: CENARIO.cnpj, clienteEndereco: "RUA RIO GRANDE DO SUL, 259 - CENTRO - BELO HORIZONTE/MG - 30170-110" } }).catch((e) => ({ count: `erro ${e.message}` }));
  log.push(`26115037 → Cenário: pedido ${p.count}, PP ${pp.count}`);
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), log }) } });
  console.log("[v1266]", log.join(" · "));
  return log;
}

// v1270 — NF 2053 (ECA) é do pedido 26100047 (ligada no KM); o casamento por itens tinha usado a mesma NF para o 26100048
export async function acertosV1270() {
  const K = "FIX|v1270|ECA_2053";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const log = [];
  const p48 = await prisma.pedidoVenda.findUnique({ where: { numero: "26100048" }, select: { nfsFaturadas: true } });
  const ent = (Array.isArray(p48?.nfsFaturadas) ? p48.nfsFaturadas : []).find((x) => String(x.numero) === "2053");
  if (ent) {
    const { descasarNf } = await import("@/lib/faturamentoCasamento");
    const d = await descasarNf({ pedidoNumero: "26100048", numero: "2053", quem: "SISTEMA (v1270)" });
    log.push(`26100048: ${d.error || "NF 2053 descasada, volta para a faturar"}`);
    const p47 = await prisma.pedidoVenda.findUnique({ where: { numero: "26100047" }, select: { id: true, nfsFaturadas: true } });
    if (p47 && !(Array.isArray(p47.nfsFaturadas) ? p47.nfsFaturadas : []).some((x) => String(x.numero) === "2053")) {
      await prisma.pedidoVenda.update({ where: { id: p47.id }, data: { nfsFaturadas: [...(Array.isArray(p47.nfsFaturadas) ? p47.nfsFaturadas : []), { ...ent, modo: "KM", casadoPor: "SISTEMA (v1270)", casadoEm: new Date().toISOString() }] } });
      log.push("26100047: NF 2053 registrada no faturamento");
    }
    if (ent.fiscalNotaId) await prisma.fiscalNota.update({ where: { id: ent.fiscalNotaId }, data: { pedidoNumero: "26100047" } }).catch(() => null);
    else await prisma.fiscalNota.updateMany({ where: { tipo: "SAIDA", numero: "2053" }, data: { pedidoNumero: "26100047" } }).catch(() => null);
  } else log.push("26100048 sem a NF 2053");
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), log }) } });
  console.log("[v1270]", log.join(" · "));
  return log;
}

// v1273 — emissão de NF-e da Meridian em PRODUÇÃO (pedido do Igor em 01/12/2026)
export async function acertosV1273() {
  const K = "FIX|v1273|NFE_PRODUCAO";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const { dadosTributarios, salvarEmpresa } = await import("@/lib/tributario");
  const T = await dadosTributarios();
  const e = T.empresas?.MERIDIAN || T.empresa;
  if (e && e.ambiente !== "PRODUCAO") await salvarEmpresa({ ...e, ambiente: "PRODUCAO" }, prisma, "MERIDIAN");
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), antes: e?.ambiente || null }) } });
  console.log("[v1273] NF-e MERIDIAN em PRODUÇÃO");
  return true;
}

// v1276 — cadastro da FLIP UNIFORMES (ficha cadastral enviada pelo Igor em 01/12/2026). Idempotente pelo CNPJ.
export async function acertosV1276() {
  const K = "FIX|v1276|CLIENTE_FLIP";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const FLIP = { razaoSocial: "INDUSTRIA E COMERCIO FLIP UNIFORMES LTDA", nomeFantasia: "FLIP UNIFORMES FITNESS", cnpj: "20972015000129", inscricaoEstadual: "0024243110077",
    logradouro: "RUA FRANCISCO BICALHO", numero: "782", bairro: "PADRE EUSTAQUIO", municipio: "BELO HORIZONTE", uf: "MG", cep: "30720412",
    preposto: "FILIPE SALVADOR F COSTA", telefones: "(31) 3412-8113 · WhatsApp (31) 99863-3818", emailNf: "flipsalvador@gmail.com",
    obs: "Responsável: FILIPE SALVADOR F COSTA (RG MG 10634952 · CPF 072.852.896-71) · Instagram @flipuniformes · www.flipuniformes.com.br\n" +
      "Ref. bancária: ITAÚ ag. 5435 c/c 27830-3\nRef. comerciais: RVB MALHAS (31) 99173-5408 GRACY · SANTA CONSTÂNCIA TECELAGEM (31) 99982-7882 MURILO · ALPINO LINHAS (31) 2102-7400 JUNIOR" };
  const atual = await prisma.cliente.findFirst({ where: { OR: [{ cnpj: FLIP.cnpj }, { cnpj: "20.972.015/0001-29" }] } });
  const c = atual
    ? await prisma.cliente.update({ where: { id: atual.id }, data: Object.fromEntries(Object.entries(FLIP).filter(([k, v]) => k === "cnpj" ? false : !atual[k] || k === "obs" ? v : false).map(([k, v]) => [k, k === "obs" && atual.obs ? `${atual.obs}\n${v}` : v])) })
    : await prisma.cliente.create({ data: { ...FLIP, ativo: true } });
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), clienteId: c.id, jaExistia: !!atual }) } });
  console.log(`[v1276] FLIP ${atual ? "atualizada" : "cadastrada"} (cliente ${c.id})`);
  return c.id;
}

// v1277 — NF-e da MERIDIAN em produção continua a numeração do KM: série 1, próxima 2121 (o KM foi até a 2120)
export async function acertosV1277() {
  const K = "FIX|v1277|NFE_SERIE1_2121";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const { dadosTributarios, salvarEmpresa } = await import("@/lib/tributario");
  const T = await dadosTributarios();
  const e = T.empresas?.MERIDIAN || T.empresa;
  await salvarEmpresa({ ...e, serie: "1", numeroInicial: "2121" }, prisma, "MERIDIAN");
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), antes: { serie: e?.serie, numeroInicial: e?.numeroInicial || null } }) } });
  console.log("[v1277] NF-e MERIDIAN: série 1, próxima 2121");
  return true;
}

// v1283 — cliente sem e-mail de NF: copia o e-mail que estiver em outro campo do cadastro (obs., telefones, contato)
export async function acertosV1283() {
  const K = "FIX|v1283|EMAIL_NF_COPIA";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const re = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  const cs = await prisma.cliente.findMany({ where: { OR: [{ emailNf: null }, { emailNf: "" }] }, select: { id: true, obs: true, telefones: true, preposto: true } });
  let n = 0;
  for (const c of cs) {
    const l = [...new Set([c.obs, c.telefones, c.preposto].flatMap((t) => String(t || "").match(re) || []).map((e) => e.toLowerCase()))];
    if (l.length) { await prisma.cliente.update({ where: { id: c.id }, data: { emailNf: l.join("; ") } }); n++; }
  }
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), semEmail: cs.length, copiados: n }) } });
  console.log(`[v1283] e-mail de NF copiado em ${n} de ${cs.length} cliente(s) sem e-mail de NF`);
  return n;
}

// v1286 — v1276 deixou a emissão de fora ao efetivar (pedidos lançados de 01/12 em diante ficaram sem data de emissão)
export async function acertosV1286() {
  const K = "FIX|v1286|EMISSAO_PV";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const pvs = await prisma.pedidoVenda.findMany({ where: { emissao: null, createdAt: { gte: new Date("2026-12-01T00:00:00Z") } }, select: { id: true, numero: true, createdAt: true } });
  let n = 0;
  for (const v of pvs) {
    const pp = await prisma.pp.findFirst({ where: { numero: v.numero }, select: { emissao: true } }).catch(() => null);
    const ok = /^\d{4}-\d{2}-\d{2}/.test(String(pp?.emissao || ""));
    const d = new Date(`${ok ? String(pp.emissao).slice(0, 10) : new Date(v.createdAt.getTime() - 3 * 3600e3).toISOString().slice(0, 10)}T12:00:00Z`);
    await prisma.pedidoVenda.update({ where: { id: v.id }, data: { emissao: d } }); n++;
  }
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), corrigidos: n, pedidos: pvs.map((v) => v.numero) }) } });
  console.log(`[v1286] emissão preenchida em ${n} pedido(s)`);
  return n;
}

// v1292 — pedidos com faturamento completo em 02/12/2026 → entrega "Entregue" (decisão do Igor); conclui a tarefa PROVIDENCIAR ENTREGA
export async function acertosV1292() {
  const K = "FIX|v1292|FATURADOS_ENTREGUES";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const ps = await prisma.pedidoVenda.findMany({ where: { status: "FATURADO" }, select: { id: true, numero: true, cliente: true, entregaGestao: true } });
  const { sincronizarTarefasEntrega } = await import("@/lib/pedidoEntrega");
  const feitos = [];
  for (const p of ps) {
    const g = p.entregaGestao && typeof p.entregaGestao === "object" ? p.entregaGestao : {};
    if (g.entregueEm) continue;
    await prisma.pedidoVenda.update({ where: { id: p.id }, data: { entregaGestao: { ...g, entregueEm: "2026-12-02", confirmadoPor: "SISTEMA (v1292 · faturados até 02/12/2026)", confirmadoEm: new Date().toISOString() } } });
    await prisma.pp.updateMany({ where: { numero: p.numero, entregueEm: null }, data: { entregueEm: new Date("2026-12-02T12:00:00Z"), entreguePor: "SISTEMA (v1292)" } }).catch(() => null);
    feitos.push(p.numero);
  }
  await sincronizarTarefasEntrega(ps.filter((p) => feitos.includes(p.numero)).map((p) => ({ numero: p.numero, cliente: p.cliente, entrega: { etapa: "ENTREGUE", texto: "entregue (faturado até 02/12/2026)" } }))).catch(() => null);
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), n: feitos.length, pedidos: feitos }) } });
  console.log(`[v1292] ${feitos.length} pedido(s) faturado(s) marcados como entregues`);
  return feitos.length;
}

// v1307 — notas já emitidas pelo ERP (produção): DANFE / DANFSe nos anexos das contas a receber que faltam
export async function acertosV1307() {
  const K = "FIX|v1307|PDF_NF_CONTAS";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const { pdfNfeNasContas, pdfNfseNasContas } = await import("@/lib/nfPdfContas");
  let n = 0;
  for (const x of await prisma.nfeEmissao.findMany({ where: { ambiente: "PRODUCAO", status: "AUTORIZADA" }, select: { id: true } })) n += await pdfNfeNasContas(x.id, "SISTEMA (v1307)").catch(() => 0);
  for (const x of await prisma.nfseEmissao.findMany({ where: { ambiente: "PRODUCAO", status: "AUTORIZADA" }, select: { id: true, numero: true, chaveAcesso: true } })) {
    const fn = await prisma.fiscalNota.findFirst({ where: { tipo: "SAIDA", modelo: "NFS-e", OR: [{ chave: x.chaveAcesso }, { chaveRegistro: { contains: String(x.chaveAcesso || "-").slice(9, 23) }, numero: String(x.numero || "").replace(/^0+(?=\d)/, "") }] }, select: { id: true } }).catch(() => null);
    if (fn) n += await pdfNfseNasContas(x.id, fn.id, "SISTEMA (v1307)").catch(() => 0);
  }
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), anexos: n }) } });
  console.log(`[v1307] PDF da NF anexado em ${n} conta(s) a receber`);
  return n;
}

// v1308 — NF-e da MERIDIAN: o número 2125 (série 1) não pode ser usado pelo ERP
export async function acertosV1308() {
  const K = "FIX|v1308|NFE_BLOQ_2125";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const { dadosTributarios, salvarEmpresa } = await import("@/lib/tributario");
  const T = await dadosTributarios();
  const e = T.empresas?.MERIDIAN || T.empresa;
  const l = [...new Set([...String(e?.numerosBloqueados || "").split(/[^\d]+/).filter(Boolean), "2125"])].join(", ");
  await salvarEmpresa({ ...e, numerosBloqueados: l }, prisma, "MERIDIAN");
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), numerosBloqueados: l }) } });
  console.log(`[v1308] NF-e MERIDIAN: números bloqueados ${l}`);
  return true;
}

// v1309 — demandas duplicadas no levantamento: item do pedido que mudou de chave (ITEM1 → código) deixou a demanda antiga.
//   Só pedidos lançados no sistema, só itens ainda no LEVANTAMENTO.
export async function acertosV1309() {
  const K = "FIX|v1309|LEVANTAMENTO_CHAVES_ANTIGAS";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const { itensDoPedido } = await import("@/lib/compras");
  const its = await prisma.compraItem.findMany({ where: { status: "LEVANTAMENTO" }, select: { id: true, pedidoNumero: true, chave: true } });
  const nums = [...new Set(its.map((i) => i.pedidoNumero))];
  const pvs = await prisma.pedidoVenda.findMany({ where: { numero: { in: nums }, fonte: "SISTEMA" }, select: { numero: true, itens: true } });
  const vivas = Object.fromEntries(pvs.map((p) => [p.numero, new Set(itensDoPedido(p).map((x) => x.chave))]));
  const sobra = its.filter((i) => vivas[i.pedidoNumero] && !vivas[i.pedidoNumero].has(i.chave));
  if (sobra.length) await prisma.compraItem.deleteMany({ where: { id: { in: sobra.map((i) => i.id) } } });
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), apagados: sobra.map((i) => `${i.pedidoNumero}|${i.chave}`) }) } });
  console.log(`[v1309] ${sobra.length} demanda(s) duplicada(s) tirada(s) do levantamento`);
  return sobra.length;
}

// v1314 — anexos de boleto já gravados ("Boleto 2122-1/1.pdf") passam para "BOLETO REF NF 2122 - CLIENTE.pdf"
export async function acertosV1314() {
  const K = "FIX|v1314|NOME_BOLETOS";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const { nomeBoleto } = await import("@/lib/boletos");
  const as = await prisma.finTituloAnexo.findMany({ where: { nome: { startsWith: "Boleto " }, mime: "application/pdf" }, select: { id: true, tituloId: true } });
  let n = 0;
  for (const a of as) { const nm = await nomeBoleto([a.tituloId]).catch(() => null); if (nm && nm.startsWith("BOLETO REF NF")) { await prisma.finTituloAnexo.update({ where: { id: a.id }, data: { nome: `${nm}.pdf` } }); n++; } }
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), renomeados: n }) } });
  console.log(`[v1314] ${n} anexo(s) de boleto renomeado(s)`);
  return n;
}

// v1315 — anexos "DANFE 2122 - X.pdf" / "DANFSe 11 - X.pdf" passam para "NF 2122 - X.pdf" / "NFS-e 11 - X.pdf"
export async function acertosV1315() {
  const K = "FIX|v1315|NOME_NF";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return null;
  const as = await prisma.finTituloAnexo.findMany({ where: { OR: [{ nome: { startsWith: "DANFE " } }, { nome: { startsWith: "DANFSe " } }] }, select: { id: true, nome: true } });
  for (const a of as) await prisma.finTituloAnexo.update({ where: { id: a.id }, data: { nome: a.nome.replace(/^DANFSe /, "NFS-e ").replace(/^DANFE /, "NF ") } });
  await prisma.finConfig.create({ data: { chave: K, valor: JSON.stringify({ em: new Date().toISOString(), renomeados: as.length }) } });
  return as.length;
}
