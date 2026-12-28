// v1755 — Mútuos: arquivo dos contratos, aditivos, avisos de vencimento e encerramento.
// Os contratos são os de Alavancagem (FinContrato tipo MUTUO); aqui entram os documentos, as partes e os avisos.
// Dados pessoais (CPF, endereço, conta) ficam só no banco: nada disso vai no código.
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";

export const TIPOS_DOC = { CONTRATO: "Contrato", ADITIVO: "Aditivo", CONSOLIDACAO: "Termo de consolidação", PROMISSORIA: "Nota promissória", QUITACAO: "Termo de quitação", COMPROVANTE: "Comprovante", MODELO: "Modelo editável", CONTROLE: "Planilha de controle", OUTRO: "Outro" };
const MS = 864e5;
export const isoD = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export const dUTC = (s) => (/^\d{4}-\d{2}-\d{2}/.test(String(s || "")) ? new Date(`${String(s).slice(0, 10)}T00:00:00Z`) : null);
export const dBR = (s) => (s ? isoD(dUTC(typeof s === "string" ? s : isoD(s))).split("-").reverse().join("/") : "—");
export const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dias = (ate, de = hojeSP()) => Math.round((dUTC(ate) - dUTC(de)) / MS);
const numOp = (s) => { const m = /\bOP[\s_]*0*(\d+)/i.exec(String(s || "")); return m ? Number(m[1]) : null; };

/* ---------- leitura do texto (pdf, docx, planilha) ---------- */
export async function lerTexto(buf, nome) {
  try {
    if (buf.slice(0, 4).toString("latin1") === "%PDF") {
      const mod = await import("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js"); const PDFJS = mod.default || mod; PDFJS.disableWorker = true;
      const doc = await PDFJS.getDocument({ data: new Uint8Array(buf) }); let t = "";
      for (let i = 1; i <= Math.min(12, doc.numPages); i++) {
        const c = await (await doc.getPage(i)).getTextContent(); let y = null, fim = 0;
        // v1792 — texto justificado vem palavra por palavra, sem o espaço: o vão entre elas vira espaço
        for (const x of c.items) { const [, , , alt, x0, y0] = x.transform; if (y !== null && Math.abs(y0 - y) > 2) t += "\n"; else if (y !== null && x0 - fim > Math.abs(alt || 10) * 0.15) t += " "; t += x.str; y = y0; fim = x0 + (x.width || 0); }
        t += "\n";
      }
      doc.destroy(); return t.replace(/[ \t]+/g, " ").trim().slice(0, 60000) || null;
    }
    if (buf.slice(0, 2).toString("latin1") === "PK") {
      const { unzipSync, strFromU8 } = await import("fflate"); const z = unzipSync(new Uint8Array(buf));
      if (z["word/document.xml"]) return strFromU8(z["word/document.xml"]).replace(/<w:tab\/>/g, " ").replace(/<w:noBreakHyphen\/>/g, "-").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim().slice(0, 60000);
      if (z["xl/workbook.xml"]) { const X = await import("xlsx"); const XL = X.default?.read ? X.default : X; const w = XL.read(buf, { type: "buffer", cellDates: true }); return w.SheetNames.map((s) => `## ${s}\n${XL.utils.sheet_to_csv(w.Sheets[s], { FS: ";", blankrows: false })}`).join("\n").slice(0, 60000); }
    }
  } catch (e) { console.log("mutuos/texto", nome, e.message); }
  return null;
}
const mimeDe = (buf, nome) => { const h = buf.slice(0, 4).toString("latin1"); return h === "%PDF" ? "application/pdf" : /\.docx$/i.test(nome) ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : /\.xlsx$/i.test(nome) ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : h.startsWith("\x89PNG") ? "image/png" : h.startsWith("\xff\xd8") ? "image/jpeg" : "application/octet-stream"; };
export const tipoPeloNome = (n) => (/aditivo/i.test(n) ? "ADITIVO" : /^NP[\s_]|promiss/i.test(n) ? "PROMISSORIA" : /quita/i.test(n) ? "QUITACAO" : /comprov/i.test(n) ? "COMPROVANTE" : /contrato|mutuo|mútuo/i.test(n) ? "CONTRATO" : "OUTRO");

export async function guardarDoc({ contratoId = null, tipo, situacao = "ASSINADO", nome, buf, pasta = null, origemId = null, dataDoc = null, novoVencimento = null, vencAnterior = null, observacao = null, finalidade = null }, quem) {
  if (!buf?.length) return { error: "Arquivo vazio." };
  if (buf.length > 15 * 1024 * 1024) return { error: "Arquivo maior que 15 MB." };
  const hash = createHash("sha256").update(buf).digest("hex");
  const ja = await prisma.finContratoDoc.findFirst({ where: { hash, contratoId, tipo, finalidade }, select: { id: true } });
  if (ja) return { id: ja.id, repetido: true };
  const limpo = String(nome || "documento").replace(/[\\/:*?"<>|\r\n]+/g, " ").trim().slice(0, 180);
  const d = await prisma.finContratoDoc.create({ data: { contratoId, tipo: TIPOS_DOC[tipo] ? tipo : "OUTRO", situacao, nome: limpo, mime: mimeDe(buf, limpo), tamanho: buf.length, conteudo: buf.toString("base64"), hash, texto: await lerTexto(buf, limpo),
    pasta, origemId, dataDoc: dUTC(dataDoc), novoVencimento: dUTC(novoVencimento), vencAnterior: dUTC(vencAnterior), observacao, finalidade, criadoPorNome: quem || null }, select: { id: true } });
  return { id: d.id };
}

/* ---------- importação de uma pasta do Google Drive aberta por link ---------- */
async function listarDrive(id, caminho = "", nivel = 0) {
  const h = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}#list`, { signal: AbortSignal.timeout(30000) }).then((r) => { if (!r.ok) throw new Error(`o Drive respondeu ${r.status}: a pasta precisa estar aberta para quem tem o link.`); return r.text(); });
  const out = [];
  for (const m of h.matchAll(/<div class="flip-entry" id="entry-([\w-]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?flip-entry-title">([^<]*)</g)) {
    const nome = m[3].replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    if (/\/folders\//.test(m[2])) { out.push({ pasta: true, id: m[1], nome, caminho }); if (nivel < 6) out.push(...await listarDrive(m[1], `${caminho}/${nome}`, nivel + 1)); }
    else out.push({ id: m[1], nome, caminho, planilha: /\/spreadsheets\//.test(m[2]), docs: /\/document\//.test(m[2]) });
  }
  return out;
}
async function baixarDrive(a) {
  const url = a.planilha ? `https://docs.google.com/spreadsheets/d/${a.id}/export?format=xlsx` : a.docs ? `https://docs.google.com/document/d/${a.id}/export?format=docx` : `https://drive.google.com/uc?export=download&id=${a.id}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
  const buf = Buffer.from(await r.arrayBuffer());
  if (!r.ok || /^\s*<(!doctype|html)/i.test(buf.slice(0, 60).toString("latin1"))) throw new Error("o Drive não liberou o download");
  return buf;
}
export async function importarDrive(link, quem) {
  const id = (/folders\/([\w-]{20,})/.exec(String(link || "")) || /^([\w-]{20,})$/.exec(String(link || "").trim()) || [])[1];
  if (!id) return { error: "Cole o link da pasta do Google Drive." };
  const itens = (await listarDrive(id)).filter((x) => !x.pasta);
  if (!itens.length) return { error: "Nenhum arquivo na pasta (ela precisa estar aberta para quem tem o link)." };
  const contratos = await prisma.finContrato.findMany({ where: { tipo: "MUTUO" }, select: { id: true, nome: true } });
  const porOp = new Map(contratos.map((c) => [numOp(c.nome), c.id]));
  const res = [];
  for (const a of itens) {
    try {
      const modelo = /modelo/i.test(a.caminho), pasta = a.caminho.split("/").filter(Boolean).pop() || null;
      const op = modelo || a.planilha ? null : numOp(pasta), contratoId = op != null ? porOp.get(op) || null : null;
      const buf = await baixarDrive(a);
      let nome = a.nome.replace(/%5B(\d+)%5D/g, "($1)");
      if (!/\.\w{3,4}$/.test(nome)) nome += a.planilha ? ".xlsx" : buf.slice(0, 2).toString("latin1") === "PK" ? ".docx" : "";
      const r = await guardarDoc({ contratoId, tipo: a.planilha ? "CONTROLE" : modelo ? "MODELO" : tipoPeloNome(nome), nome, buf, pasta, origemId: a.id }, quem);
      res.push({ nome, pasta, contratoId, ...r });
    } catch (e) { res.push({ nome: a.nome, pasta: a.caminho, error: e.message }); }
  }
  return { ok: true, arquivos: res.length, novos: res.filter((x) => x.id && !x.repetido).length, repetidos: res.filter((x) => x.repetido).length, erros: res.filter((x) => x.error).map((x) => `${x.nome}: ${x.error}`), semContrato: res.filter((x) => x.id && !x.contratoId).map((x) => `${x.pasta || ""} / ${x.nome}`), res };
}

/* ---------- v1790 — integração com o contas a pagar/receber ----------
   O comprovante anexado à conta de mútuo paga aparece no mútuo, lido da própria conta (sem cópia): vale para qualquer forma de anexar,
   sai se a conta for estornada e volta quando for paga de novo.
   Conta → contratos: 1) a conta da quitação programada; 2) "MÚTUO" no título + o credor, nos contratos em vigor na data;
   3) liquidação sem credor reconhecido, quando só um contrato aberto tem exatamente aquele valor. */
const limpo = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export const finalidadeDaConta = (t) => (t.tipo === "RECEBER" ? "DEPOSITO" : /LIQUIDA|QUITA|PRINCIPAL|AMORTIZ/.test(limpo(t.titulo)) ? "PRINCIPAL" : "JUROS");
// v1795 — pagamento feito em partes: a baixa guarda de qual mútuo é cada parte (FinConfig MUTUO|CONTA|<conta> = id do contrato)
const CH_CONTA = "MUTUO|CONTA|";
export async function ligacoesDeConta() {
  const l = await prisma.finConfig.findMany({ where: { chave: { startsWith: CH_CONTA } } });
  return new Map(l.map((x) => [Number(x.chave.slice(CH_CONTA.length)), Number(x.valor)]));
}
// quanto do principal de cada contrato já foi pago em partes
export async function pagoEmPartes(lig) {
  if (!lig.size) return new Map();
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: [...lig.keys()] }, status: "PAGO" }, select: { id: true, valor: true } }), m = new Map();
  for (const t of ts) m.set(lig.get(t.id), Math.round(((m.get(lig.get(t.id)) || 0) + Number(t.valor)) * 100) / 100);
  return m;
}
// liga a parte paga ao mútuo; quando as partes somam o capital, o mútuo fica quitado (e reabre se a baixa for estornada)
export async function ligarConta(tituloId, contratoId, quem) {
  const c = await prisma.finContrato.findUnique({ where: { id: Number(contratoId) || 0 } });
  if (!c || c.tipo !== "MUTUO") return null;
  const chave = `${CH_CONTA}${tituloId}`, valor = String(c.id);
  await prisma.finConfig.upsert({ where: { chave }, create: { chave, valor }, update: { valor } });
  const pago = (await pagoEmPartes(await ligacoesDeConta())).get(c.id) || 0, completo = pago >= Number(c.capital) - 0.005;
  if (completo && !c.quitado) { await prisma.finContrato.update({ where: { id: c.id }, data: { quitacaoTituloId: Number(tituloId) } }); await conferirQuitacoes(); }
  return { nome: c.nome, pago, falta: Math.max(0, Math.round((Number(c.capital) - pago) * 100) / 100), completo };
}
export function contratosDaConta(t, contratos, ligadas = null) {
  const direto = ligadas?.get(t.id); if (direto) return contratos.filter((c) => c.id === direto);
  const lig = contratos.filter((c) => c.quitacaoTituloId === t.id);
  // conta de vários mútuos cujo valor é exatamente o de um só: é dele
  const soUm = lig.length > 1 ? lig.filter((c) => Math.abs(Number(c.capital) - Number(t.valor)) < 0.01) : [];
  if (soUm.length === 1) return soUm;
  if (lig.length) return lig;
  if (!/\bMUTUOS?\b/.test(limpo(t.titulo))) return [];
  const dia = isoD(t.dataPagamento || t.vencimento), fin = finalidadeDaConta(t), txt = limpo(`${t.titulo} ${t.parceiro || ""}`);
  const vivo = (c) => (!c.dataContrato || isoD(c.dataContrato) <= dia) && !(c.quitado && isoD(c.quitadoEm || c.vencimentoUnico) < dia);
  const doCredor = contratos.filter((c) => c.credor && new RegExp(`\\b${limpo(c.credor).replace(/[^A-Z0-9 ]/g, ".")}\\b`).test(txt)), igual = (c) => Math.abs(Number(c.capital) - Number(t.valor)) < 0.01;
  if (fin === "DEPOSITO") return doCredor.filter(igual).slice(0, 1);
  const v = doCredor.filter(vivo);
  if (fin === "JUROS") {
    if (v.length) return v;
    // v1791 — juros pagos depois da quitação do principal: vão para os últimos contratos do credor encerrados (até 90 dias antes)
    const fim = (c) => isoD(c.quitadoEm), enc = doCredor.filter((c) => c.quitado && c.quitadoEm && !c.partes?.consolidadoEm && fim(c) < dia && dias(dia, fim(c)) <= 90), ult = enc.map(fim).sort().pop();
    return enc.filter((c) => fim(c) === ult);
  }
  const um = (doCredor.length ? v : contratos.filter(vivo)).filter(igual);   // principal: o contrato daquele valor, ou todos os do credor quando o valor é a soma
  if (um.length === 1) return um;
  // v1792 — principal pago em mais de uma vez: a parte "(PARCIAL)" acompanha a quitação programada do credor
  if (/\(PARCIAL\)/.test(limpo(t.titulo))) { const q = v.filter((c) => c.quitacaoTituloId); return q.length ? q : v.length === 1 ? v : []; }
  return v.length && Math.abs(v.reduce((s, c) => s + Number(c.capital), 0) - Number(t.valor)) < 0.01 ? v : [];
}
// contas ligadas a cada contrato e os comprovantes das que estão pagas
async function contasDosMutuos(contratos) {
  const quit = contratos.map((c) => c.quitacaoTituloId).filter(Boolean);
  const ts = await prisma.finTitulo.findMany({ where: { status: { in: ["PAGO", "ABERTO"] }, OR: [{ id: { in: quit } }, { titulo: { contains: "MUTUO", mode: "insensitive" } }, { titulo: { contains: "MÚTUO", mode: "insensitive" } }] }, select: { id: true, tipo: true, titulo: true, parceiro: true, valor: true, vencimento: true, status: true, dataPagamento: true }, orderBy: { vencimento: "desc" } });
  const ligadas = await ligacoesDeConta();
  const lig = ts.map((t) => ({ t, ids: contratosDaConta(t, contratos, ligadas).map((c) => c.id) })).filter((x) => x.ids.length), pagas = lig.filter((x) => x.t.status === "PAGO");
  const anx = pagas.length ? await prisma.finTituloAnexo.findMany({ where: { tituloId: { in: pagas.map((x) => x.t.id) } }, select: { id: true, tituloId: true, nome: true, mime: true, tamanho: true, tipo: true, hash: true, criadoPorNome: true, createdAt: true }, orderBy: { id: "asc" } }) : [];
  const serve = (a) => a.tipo !== "fatura" && a.mime !== "text/plain" && !/^(BOLETO|CONTRATO|REMESSA|PIX_COPIA)/i.test(a.nome);   // boleto e arquivos de remessa não são comprovante
  return {
    contas: (id) => lig.filter((x) => x.ids.includes(id)).map(({ t }) => ({ id: t.id, titulo: t.titulo, valor: Number(t.valor), vencimento: isoD(t.vencimento), dataPagamento: isoD(t.dataPagamento), status: t.status, finalidade: finalidadeDaConta(t) })),
    // hashes = documentos já guardados no próprio mútuo (não mostra o mesmo arquivo duas vezes)
    comprovantes: (id, hashes) => pagas.filter((x) => x.ids.includes(id)).flatMap(({ t }) => anx.filter((a) => a.tituloId === t.id && serve(a) && !hashes.has(a.hash)).map((a) => ({ id: `T${a.id}`, anexoId: a.id, tituloId: t.id, contaTitulo: t.titulo, contaValor: Number(t.valor), contratoId: id, tipo: "COMPROVANTE", situacao: "ASSINADO", nome: a.nome, mime: a.mime, tamanho: a.tamanho, dataDoc: isoD(t.dataPagamento || t.vencimento), vencAnterior: null, novoVencimento: null, finalidade: finalidadeDaConta(t), observacao: null, criadoPorNome: a.criadoPorNome, createdAt: a.createdAt }))),
  };
}
export const contratosMutuo = () => prisma.finContrato.findMany({ where: { tipo: "MUTUO", OR: [{ ativo: true }, { quitado: true }] }, orderBy: { id: "asc" } });
// já há comprovante do principal, no mútuo ou na conta paga?
export async function temComprovantePrincipal(contratoId) {
  const id = Number(contratoId) || 0;
  if (await prisma.finContratoDoc.count({ where: { contratoId: id, tipo: "COMPROVANTE", finalidade: "PRINCIPAL" } })) return true;
  return (await contasDosMutuos(await contratosMutuo())).comprovantes(id, new Set()).some((x) => x.finalidade === "PRINCIPAL");
}
// o comprovante enviado pela página de Mútuos também fica na conta
async function anexarNaConta(tituloId, l, quem) {
  for (const x of l) {
    const hash = createHash("sha256").update(x.buf).digest("hex");
    if (await prisma.finTituloAnexo.findFirst({ where: { tituloId, hash }, select: { id: true } })) continue;
    await prisma.finTituloAnexo.create({ data: { tituloId, nome: String(x.nome || "comprovante").slice(0, 200), mime: mimeDe(x.buf, x.nome), tamanho: x.buf.length, conteudo: x.buf.toString("base64"), hash, tipo: "comprovante", criadoPorNome: quem || null } });
  }
}

/* ---------- painel ---------- */
const SEL_DOC = { id: true, contratoId: true, tipo: true, situacao: true, nome: true, mime: true, tamanho: true, pasta: true, dataDoc: true, vencAnterior: true, novoVencimento: true, finalidade: true, hash: true, observacao: true, criadoPorNome: true, createdAt: true };
export async function painelMutuos() {
  await conferirQuitacoes().catch((e) => console.log("mutuos/quitação:", e.message));
  const cons = await consolidacoes();
  const [todos, docs] = await Promise.all([
    contratosMutuo(),
    prisma.finContratoDoc.findMany({ select: SEL_DOC, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);
  // v1786 — os contratos reunidos em outro saem da lista: aparecem dentro do consolidado
  const cs = todos.filter((c) => !c.partes?.consolidadoEm || !todos.some((x) => x.id === c.partes.consolidadoEm));
  const pend = docs.filter((x) => x.tipo === "CONSOLIDACAO" && x.situacao === "MINUTA" && cons.has(x.id)), pendDe = (id) => pend.find((x) => cons.get(x.id).ids.includes(id));
  const tq = [...new Set(cs.map((c) => c.quitacaoTituloId).filter(Boolean))];
  const tits = tq.length ? await prisma.finTitulo.findMany({ where: { id: { in: tq } }, select: { id: true, titulo: true, valor: true, vencimento: true, status: true } }) : [];
  const celular = await import("@/lib/mutuosCel").then((m) => m.listarDocsCel()).catch(() => []);   // v1792
  const fin = await contasDosMutuos(todos).catch((e) => { console.log("mutuos/contas:", e.message); return { contas: () => [], comprovantes: () => [] }; });
  const daConta = (id) => fin.comprovantes(id, new Set(docs.filter((d) => d.contratoId === id).map((d) => d.hash)));
  const doc = ({ hash, ...d }) => ({ ...d, dataDoc: isoD(d.dataDoc), vencAnterior: isoD(d.vencAnterior), novoVencimento: isoD(d.novoVencimento) });
  return {
    hoje: hojeSP(), tipos: TIPOS_DOC, celular,
    contratos: cs.map((c) => {
      const t = tits.find((x) => x.id === c.quitacaoTituloId), v = isoD(c.vencimentoUnico);
      return { id: c.id, nome: c.nome, op: numOp(c.nome), credor: c.credor, capital: Number(c.capital), taxaMensal: c.taxaMensal == null ? null : Number(c.taxaMensal), jurosMes: Math.round(Number(c.capital) * Number(c.taxaMensal || 0)) / 100,
        dataContrato: isoD(c.dataContrato), vencimento: v, socio: !!c.partes?.socio, semContrato: !c.quitado && !c.partes?.socio && !docs.some((d) => d.contratoId === c.id && ["CONTRATO", "CONSOLIDACAO"].includes(d.tipo) && d.situacao === "ASSINADO"), faltam: v ? dias(v) : null, quitado: c.quitado, quitadoEm: isoD(c.quitadoEm), observacao: c.observacao, partes: c.partes || null,
        quitacao: t ? { id: t.id, titulo: t.titulo, valor: Number(t.valor), vencimento: isoD(t.vencimento), status: t.status } : null, docs: docs.filter((d) => d.contratoId === c.id || (d.id === pendDe(c.id)?.id)).map(doc).concat(daConta(c.id)), contas: fin.contas(c.id),
        consolidacao: pendDe(c.id) ? { docId: pendDe(c.id).id, ...cons.get(pendDe(c.id).id) } : null,
        origem: todos.filter((x) => x.partes?.consolidadoEm === c.id).map((x) => ({ id: x.id, op: numOp(x.nome), nome: x.nome, capital: Number(x.capital), dataContrato: isoD(x.dataContrato), vencimento: isoD(x.vencimentoUnico), docs: docs.filter((d) => d.contratoId === x.id).map(doc).concat(daConta(x.id)) })) };
    }),
    gerais: docs.filter((d) => !todos.some((c) => c.id === d.contratoId)).map(doc),
  };
}

/* ---------- v1786 — consolidação: vários mútuos do mesmo credor viram um só quando o termo assinado é anexado ---------- */
const CH_CONS = "MUTUO|CONSOLIDACAO|";
export async function consolidacoes() {
  const l = await prisma.finConfig.findMany({ where: { chave: { startsWith: CH_CONS } } });
  return new Map(l.map((x) => { try { return [Number(x.chave.slice(CH_CONS.length)), JSON.parse(x.valor)]; } catch { return [0, null]; } }).filter(([k, v]) => k && v));
}
// a minuta nova (ou o aditivo avulso) substitui os aditivos e termos que faltavam assinar nesses contratos
async function substituirPendentes(ids) {
  const cons = await consolidacoes(), termos = [...cons].filter(([, v]) => v.ids.some((i) => ids.includes(i))).map(([k]) => k);
  await prisma.finContratoDoc.updateMany({ where: { situacao: "MINUTA", OR: [{ contratoId: { in: ids }, tipo: "ADITIVO" }, { id: { in: termos }, tipo: "CONSOLIDACAO" }] }, data: { situacao: "SUBSTITUIDA" } });
}
export async function gerarConsolidacao({ contratoIds, novoVencimento, data }, quem) {
  const ids = [...new Set((contratoIds || []).map(Number).filter(Boolean))], novo = dUTC(novoVencimento) ? String(novoVencimento).slice(0, 10) : null, dia = dUTC(data) ? String(data).slice(0, 10) : hojeSP();
  if (!novo) return { error: "Informe o novo vencimento." };
  const cs = await prisma.finContrato.findMany({ where: { id: { in: ids }, tipo: "MUTUO", quitado: false }, orderBy: { id: "asc" } });
  if (cs.length < 2 || cs.length !== ids.length) return { error: "Escolha pelo menos dois mútuos em aberto." };
  if (cs.some((c) => c.quitacaoTituloId)) return { error: "Há contrato com quitação programada." };
  const [nomes, ass] = await Promise.all([prisma.finContrato.findMany({ where: { tipo: "MUTUO" }, select: { nome: true } }), prisma.finContratoDoc.findMany({ where: { contratoId: { in: ids }, tipo: { in: ["CONTRATO", "CONSOLIDACAO"] }, situacao: "ASSINADO" }, select: { contratoId: true } })]);
  const op = 1 + Math.max(0, ...nomes.map((x) => numOp(x.nome) || 0)), nome = `OP ${String(op).padStart(2, "0")} - ${cs[0].credor || "MÚTUO"} - GIRO`;
  const { docxConsolidacao, pdfDe } = await import("@/lib/mutuoDocx");
  let d;
  try { d = docxConsolidacao(cs.map((c) => ({ nome: c.nome, op: numOp(c.nome), capital: Number(c.capital), deposito: isoD(c.dataContrato), vencimento: isoD(c.vencimentoUnico), partes: c.partes, assinado: ass.some((a) => a.contratoId === c.id) })), { nome, op, novo, assinatura: dia }); } catch (e) { return { error: e.message }; }
  const pdf = (await pdfDe(d.blocos, d.titulo)).toString("base64");
  await substituirPendentes(ids);
  const r = await guardarDoc({ contratoId: cs[0].id, tipo: "CONSOLIDACAO", situacao: "MINUTA", nome: d.nome, buf: d.buf, dataDoc: dia, novoVencimento: novo }, quem);
  if (r.error) return r;
  await prisma.finContratoDoc.update({ where: { id: r.id }, data: { situacao: "MINUTA", pdf } });
  const valor = JSON.stringify({ ids, nome, op, novo, capital: cs.reduce((s, c) => s + Number(c.capital), 0) });
  await prisma.finConfig.upsert({ where: { chave: `${CH_CONS}${r.id}` }, create: { chave: `${CH_CONS}${r.id}`, valor }, update: { valor } });
  return { ok: true, id: r.id, nome: d.nome };
}
export async function desfazerConsolidacao(docId) {
  const r = await prisma.finContratoDoc.updateMany({ where: { id: Number(docId) || 0, tipo: "CONSOLIDACAO", situacao: "MINUTA" }, data: { situacao: "SUBSTITUIDA" } });
  return r.count ? { ok: true } : { error: "Termo pendente não encontrado." };
}
async function consolidarAssinado(m, { nome, buf, dataDoc }, quem) {
  const k = (await consolidacoes()).get(m.id);
  if (!k) return { error: "Dados da consolidação não encontrados. Gere o termo de novo." };
  const cs = await prisma.finContrato.findMany({ where: { id: { in: k.ids }, tipo: "MUTUO", quitado: false, quitacaoTituloId: null }, orderBy: { id: "asc" } });
  const total = cs.reduce((s, c) => s + Number(c.capital), 0);
  if (cs.length !== k.ids.length || Math.abs(total - k.capital) > 0.01) return { error: "Os contratos mudaram depois que o termo foi gerado. Gere o termo de novo." };
  const dia = dUTC(dataDoc) || dUTC(hojeSP()), venc = dUTC(k.novo), taxa = (cs.every((c) => c.taxaMensal != null) ? Math.round(cs.reduce((s, c) => s + Number(c.capital) * Number(c.taxaMensal), 0) / total * 1e4) / 1e4 : null);
  const r = await guardarDoc({ contratoId: null, tipo: "CONSOLIDACAO", nome, buf, dataDoc: isoD(dia), novoVencimento: k.novo }, quem);
  if (r.error) return r;
  const p0 = cs[0].partes || {}, ops = cs.map((c) => `OP ${String(numOp(c.nome)).padStart(2, "0")} (${brl(c.capital)})`).join(", ");
  await prisma.$transaction(async (tx) => {
    const n = await tx.finContrato.create({ data: { tipo: "MUTUO", grupo: cs[0].grupo, nome: k.nome, credor: cs[0].credor, capital: total, taxaMensal: taxa, dataContrato: dia, vencimentoUnico: venc, prazoDias: Math.round((venc - dia) / MS), contaCaixa: cs[0].contaCaixa, naMatriz: cs.every((c) => c.naMatriz), criadoPorNome: quem || null, observacao: `CONSOLIDA ${ops}.`,
      partes: { ...p0, titulo: "Termo de Consolidação de Contratos de Mútuo", firmadoEm: isoD(dia), juros: cs.some((c) => c.partes?.juros), promissoria: cs.some((c) => c.partes?.promissoria) } } });
    await tx.finContratoDoc.update({ where: { id: r.id }, data: { contratoId: n.id } });
    await tx.finContratoDoc.update({ where: { id: m.id }, data: { contratoId: n.id, situacao: "SUBSTITUIDA" } });
    for (const c of cs) await tx.finContrato.update({ where: { id: c.id }, data: { quitado: true, quitadoEm: dia, partes: { ...(c.partes || {}), consolidadoEm: n.id }, observacao: [c.observacao, `CONSOLIDADA NA ${k.nome} EM ${dBR(isoD(dia))}.`].filter(Boolean).join(" ") } });
  });
  return { ok: true, id: r.id, consolidado: k.nome };
}
// v1786 — quitação só é arquivada com o(s) comprovante(s) do pagamento: um ou mais, em qualquer formato
// v1788 — também avulsos, pelas ações do mútuo: finalidade JUROS ou PRINCIPAL
export async function guardarComprovantes({ contratoId, comprovantes, dataDoc, finalidade = "PRINCIPAL", avulso = false, tituloId = null }, quem) {
  if (!["JUROS", "PRINCIPAL"].includes(finalidade)) return { error: "Escolha se o pagamento é de juros ou do principal." };
  if (avulso && !(await prisma.finContrato.count({ where: { id: Number(contratoId) || 0, tipo: "MUTUO" } }))) return { error: "Mútuo não encontrado." };
  const l = (Array.isArray(comprovantes) ? comprovantes : []).map((x) => ({ nome: x?.nome, buf: Buffer.from(String(x?.conteudo || ""), "base64") }));
  if (!l.length && !avulso && await temComprovantePrincipal(contratoId)) return { ok: true, total: 0, repetidos: 0 };   // v1790 — já está no mútuo ou na conta paga
  if (!l.length) return { error: avulso ? "Escolha o comprovante." : "Anexe também o comprovante de pagamento: sem ele a quitação não é arquivada." };
  const ruim = l.find((x) => !x.buf.length || x.buf.length > 15 * 1024 * 1024);
  if (ruim) return { error: `Comprovante "${ruim.nome || "sem nome"}" vazio ou maior que 15 MB.` };
  // v1790 — conta a que o pagamento se refere: a escolhida ou a da quitação programada
  let conta = null;
  if (tituloId) { conta = (await contasDosMutuos(await contratosMutuo())).contas(Number(contratoId)).find((t) => t.id === Number(tituloId)); if (!conta) return { error: "Essa conta não é deste mútuo." }; }
  else if (!avulso) conta = await prisma.finContrato.findUnique({ where: { id: Number(contratoId) || 0 }, select: { quitacaoTituloId: true } }).then((c) => (c?.quitacaoTituloId ? { id: c.quitacaoTituloId } : null));
  let repetidos = 0;
  for (const x of l) { const r = await guardarDoc({ contratoId, tipo: "COMPROVANTE", nome: x.nome, buf: x.buf, dataDoc, finalidade, observacao: avulso ? null : "Comprovante de pagamento da quitação" }, quem); if (r.error) return r; if (r.repetido) repetidos++; }
  if (conta) await anexarNaConta(conta.id, l, quem);
  return { ok: true, total: l.length - repetidos, repetidos, naConta: !!conta };
}

// aditivo assinado: o contrato passa a vencer na data nova
export async function aplicarAditivo(docId) {
  const d = await prisma.finContratoDoc.findUnique({ where: { id: Number(docId) }, select: { id: true, tipo: true, situacao: true, contratoId: true, novoVencimento: true } });
  if (!d || d.tipo !== "ADITIVO" || d.situacao !== "ASSINADO" || !d.contratoId || !d.novoVencimento) return false;
  const c = await prisma.finContrato.findUnique({ where: { id: d.contratoId } });
  if (!c || c.quitado || (c.vencimentoUnico && c.vencimentoUnico >= d.novoVencimento)) return false;
  await prisma.finContratoDoc.update({ where: { id: d.id }, data: { vencAnterior: c.vencimentoUnico } });
  // valores "informados" vinham da planilha com o prazo antigo: deixam de valer
  await prisma.finContrato.update({ where: { id: c.id }, data: { vencimentoUnico: d.novoVencimento, prazoDias: c.dataContrato ? Math.round((d.novoVencimento - c.dataContrato) / MS) : c.prazoDias, jurosTotaisInformado: null, valorAPagarInformado: null } });
  return true;
}
// a minuta foi assinada: guarda o arquivo assinado, a minuta fica como substituída e o vencimento novo passa a valer
export async function anexarAssinado({ minutaId, nome, buf, dataDoc, comprovantes }, quem) {
  const m = await prisma.finContratoDoc.findUnique({ where: { id: Number(minutaId) || 0 }, select: SEL_DOC });
  if (!m || m.situacao !== "MINUTA") return { error: "Minuta não encontrada." };
  if (!buf?.length) return { error: "Arquivo vazio." };
  if (m.tipo === "CONSOLIDACAO") return consolidarAssinado(m, { nome, buf, dataDoc }, quem);
  if (m.tipo === "QUITACAO") { const k = await guardarComprovantes({ contratoId: m.contratoId, comprovantes, dataDoc: dataDoc || hojeSP() }, quem); if (k.error) return k; }
  const r = await guardarDoc({ contratoId: m.contratoId, tipo: m.tipo, nome, buf, dataDoc: dataDoc || hojeSP(), novoVencimento: isoD(m.novoVencimento) }, quem);
  if (r.error) return r;
  await prisma.finContratoDoc.update({ where: { id: m.id }, data: { situacao: "SUBSTITUIDA" } });
  return { ok: true, id: r.id, aplicado: await aplicarAditivo(r.id) };
}

/* ---------- encerramento ---------- */
// liga os contratos do credor à conta que os quita e para os juros depois da data (item sai da Matriz; o que venceu até lá continua no contas a pagar)
export async function programarQuitacao({ contratoIds, tituloId }, quem) {
  const ids = (contratoIds || []).map(Number).filter(Boolean);
  const t = await prisma.finTitulo.findUnique({ where: { id: Number(tituloId) || 0 } });
  if (!t || t.tipo !== "PAGAR" || t.status !== "ABERTO") return { error: "Escolha uma conta a pagar em aberto." };
  const cs = await prisma.finContrato.findMany({ where: { id: { in: ids }, tipo: "MUTUO", quitado: false } });
  if (!cs.length) return { error: "Nenhum contrato em aberto." };
  const soma = cs.reduce((s, c) => s + Number(c.capital), 0);
  if (Math.abs(soma - Number(t.valor)) > 0.01) return { error: `A conta é de ${brl(t.valor)} e os contratos somam ${brl(soma)}.` };
  await prisma.finContrato.updateMany({ where: { id: { in: cs.map((c) => c.id) } }, data: { quitacaoTituloId: t.id } });
  const credores = [...new Set(cs.map((c) => String(c.credor || "").toUpperCase()))], resta = await prisma.finContrato.count({ where: { tipo: "MUTUO", ativo: true, quitado: false, credor: { in: cs.map((c) => c.credor) }, id: { notIn: cs.map((c) => c.id) } } });
  let juros = null;
  if (!resta) juros = await encerrarJuros(credores, isoD(t.vencimento), quem);   // todos os contratos do credor serão quitados
  return { ok: true, contratos: cs.length, valor: soma, juros };
}
async function encerrarJuros(credores, ate, quem) {
  const eh = (x) => /^MUTUO\b/i.test(String(x?.natureza || x?.titulo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")) && credores.some((c) => `${x.natureza || x.titulo} ${x.parceiro || ""}`.toUpperCase().includes(c));
  const m = await prisma.finMatriz.findFirst({ where: { oficial: true } });
  if (!m) return { itens: 0 };
  const dados = { ...(m.dados || {}) }, tirados = [];
  for (const k of Object.keys(dados)) if (Array.isArray(dados[k])) dados[k] = dados[k].filter((it) => { if (it && typeof it === "object" && eh(it)) { tirados.push({ area: k, item: it }); return false; } return true; });
  if (!tirados.length) return { itens: 0 };
  // juros que vencem até a quitação continuam devidos: viram pontuais para o espelho da Matriz não apagar
  const recs = await prisma.finRecorrencia.findMany({ where: { chaveOrigem: { in: tirados.map((t) => `MATRIZ|${t.area}|${t.item.id}`) } }, select: { id: true } });
  const abertas = await prisma.finTitulo.findMany({ where: { recorrenciaId: { in: recs.map((r) => r.id) }, status: "ABERTO" } });
  const ficam = abertas.filter((t) => isoD(t.vencimento) <= ate), saem = abertas.filter((t) => isoD(t.vencimento) > ate);
  await prisma.finConfig.create({ data: { chave: `MUTUO|JUROS_ENCERRADOS|${Date.now()}`, valor: JSON.stringify({ quem, ate, tirados, saem: saem.map((t) => ({ id: t.id, titulo: t.titulo, valor: Number(t.valor), vencimento: isoD(t.vencimento) })) }) } });
  if (ficam.length) await prisma.finTitulo.updateMany({ where: { id: { in: ficam.map((t) => t.id) } }, data: { pontual: true } });
  const { excluirTitulo } = await import("@/lib/finLote");
  for (const t of saem) await excluirTitulo(t, quem);   // vai para a lixeira
  await prisma.finMatriz.update({ where: { id: m.id }, data: { dados, atualizadoPor: quem || "MÚTUOS" } });
  const r = await (await import("@/lib/finMatrizRecDb")).sincronizarMatriz(quem).catch((e) => ({ error: e.message }));
  return { itens: tirados.length, retiradas: saem.map((t) => `${t.titulo} ${brl(t.valor)} ${dBR(isoD(t.vencimento))}`), continuam: ficam.map((t) => `${t.titulo} ${brl(t.valor)} ${dBR(isoD(t.vencimento))}`), espelho: r?.error || r?.encerradas || 0 };
}
// a conta da quitação foi baixada: os contratos ligados ficam quitados (estornou: voltam)
export async function conferirQuitacoes() {
  const cs = await prisma.finContrato.findMany({ where: { quitacaoTituloId: { not: null } }, select: { id: true, quitado: true, quitacaoTituloId: true } });
  if (!cs.length) return [];
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: cs.map((c) => c.quitacaoTituloId) } }, select: { id: true, status: true, dataPagamento: true } });
  const novos = [];
  for (const c of cs) {
    const t = ts.find((x) => x.id === c.quitacaoTituloId), pago = t?.status === "PAGO";
    if (pago && !c.quitado) { await prisma.finContrato.update({ where: { id: c.id }, data: { quitado: true, quitadoEm: t.dataPagamento } }); novos.push(c.id); }
    if (!pago && c.quitado) await prisma.finContrato.update({ where: { id: c.id }, data: { quitado: false, quitadoEm: null } });
  }
  return novos;
}

/* ---------- avisos (mensagem no ERP + celular), uma vez por marco ---------- */
export function marco(faltam) {
  if (faltam == null) return null;
  if (faltam < 0) return `V${Math.floor(-faltam / 7)}`;                       // vencido: no dia seguinte e a cada 7 dias
  return faltam === 0 ? "0" : faltam <= 1 ? "1" : faltam <= 7 ? "7" : faltam <= 30 ? "30" : null;
}
export async function avisarMutuos() {
  const novosQuit = await conferirQuitacoes();
  const p = await painelMutuos(), itens = [];
  for (const c of p.contratos) {
    if (c.quitado) { if (novosQuit.includes(c.id)) itens.push({ k: `QUIT|${c.id}`, t: `✅ ${c.nome}: quitado em ${dBR(c.quitadoEm)}. Falta arquivar o termo de quitação assinado${c.partes?.promissoria ? " e pegar de volta a nota promissória" : ""}.` }); continue; }
    if (c.socio) continue;   // v1760 — mútuo de sócio, sem contrato: não cobra vencimento
    if (c.quitacao) { const f = dias(c.quitacao.vencimento), mk = marco(f); if (mk && mk !== "30") itens.push({ k: `PAGQ|${c.quitacao.id}|${c.quitacao.vencimento}|${mk}`, t: `💰 Quitação dos mútuos de ${c.credor}: ${brl(c.quitacao.valor)} ${f < 0 ? `venceu em ${dBR(c.quitacao.vencimento)} e está em aberto` : f === 0 ? "vence HOJE" : `em ${dBR(c.quitacao.vencimento)} (${f} dia${f > 1 ? "s" : ""})`}.` }); continue; }
    const min = c.docs.find((d) => d.situacao === "MINUTA" && ["ADITIVO", "CONSOLIDACAO"].includes(d.tipo));
    const mk = marco(c.faltam);
    if (min) { const h = Math.floor((Date.now() - new Date(min.createdAt)) / MS); if (h >= 3) itens.push({ k: `MIN|${min.id}|${Math.floor((h - 3) / 7)}`, t: `✍️ ${c.consolidacao?.nome || c.nome}: ${c.consolidacao ? "termo de consolidação" : "aditivo"} até ${dBR(min.novoVencimento)} sem assinatura há ${h} dias${c.faltam < 0 ? ` (contrato venceu em ${dBR(c.vencimento)})` : ""}.` }); continue; }
    if (mk) itens.push({ k: `VENC|${c.id}|${c.vencimento}|${mk}`, t: `${c.faltam < 0 ? "🔴" : "🟠"} ${c.nome}: ${brl(c.capital)} ${c.faltam < 0 ? `venceu em ${dBR(c.vencimento)}` : c.faltam === 0 ? "vence HOJE" : `vence em ${dBR(c.vencimento)} (${c.faltam} dia${c.faltam > 1 ? "s" : ""})`}. Pague ou gere o aditivo.` });
  }
  const unicos = [...new Map(itens.map((i) => [i.k, i])).values()], novos = [];
  for (const i of unicos) { try { await prisma.finConfig.create({ data: { chave: `MUTUO|AVISO|${i.k}`, valor: new Date().toISOString() } }); novos.push(i); } catch { /* já avisado */ } }
  if (!novos.length) return 0;
  const us = await prisma.usuario.findMany({ where: { ativo: true, isMaster: true }, select: { id: true } });
  const texto = `📑 MÚTUOS\n${novos.map((i) => i.t).join("\n")}\nFinanceiro › Alavancagem e crédito › Mútuos`.slice(0, 2000);
  if (us.length) await prisma.mensagem.createMany({ data: us.map((u) => ({ deId: u.id, paraId: u.id, texto })) });
  const { notificar } = await import("@/lib/push");
  for (const u of us) await notificar(u.id, { titulo: `📑 Mútuos: ${novos.length} aviso(s)`, texto: novos.map((i) => i.t).join("\n").slice(0, 300), tag: "mutuos" }).catch(() => null);
  return novos.length;
}
export function agendarAvisosMutuos() {
  if (globalThis.__avisosMutuos) return;
  globalThis.__avisosMutuos = true;
  const tick = async () => { const h = new Date(Date.now() - 3 * 3600e3).getUTCHours(); if (h < 8 || h >= 20) return; try { await avisarMutuos(); } catch (e) { console.error("[v1755] mútuos:", e.message); } };
  setTimeout(tick, 15 * 60 * 1000); setInterval(tick, 60 * 60 * 1000);
}

/* ---------- v1787 — revisão: trechos dos documentos em vigor (e dos que faltam assinar) que falam de juros ou de gratuidade ---------- */
export async function revisarJuros() {
  const [docs, cs] = await Promise.all([
    prisma.finContratoDoc.findMany({ where: { situacao: { not: "SUBSTITUIDA" }, tipo: { notIn: ["CONTROLE", "COMPROVANTE"] } }, select: { id: true, contratoId: true, tipo: true, situacao: true, nome: true, texto: true }, orderBy: { id: "asc" } }),
    prisma.finContrato.findMany({ where: { tipo: "MUTUO" }, select: { id: true, nome: true } }),
  ]);
  return { docs: docs.map((d) => {
    const t = String(d.texto || "").replace(/\s+/g, " "), trechos = []; let fim = -1;
    for (const m of t.matchAll(/juros|remunera|gratuit|onero|\d\s*%/gi)) { if (m.index < fim) continue; fim = m.index + 160; trechos.push(t.slice(Math.max(0, m.index - 100), fim)); }
    return { id: d.id, contrato: cs.find((c) => c.id === d.contratoId)?.nome || null, tipo: d.tipo, situacao: d.situacao, nome: d.nome, semTexto: t.length < 100, citaJuros: /juros|remunerat/i.test(t), trechos: trechos.slice(0, 12) };
  }) };
}

/* ---------- minutas ---------- */
export async function gerarMinuta({ contratoId, tipo, novoVencimento, data }, quem) {
  const c = await prisma.finContrato.findUnique({ where: { id: Number(contratoId) || 0 } });
  if (!c || c.tipo !== "MUTUO") return { error: "Contrato não encontrado." };
  if (c.quitado && tipo === "ADITIVO") return { error: "Contrato já quitado." };
  const dia = dUTC(data) ? String(data).slice(0, 10) : hojeSP(), novo = dUTC(novoVencimento) ? String(novoVencimento).slice(0, 10) : null;
  if (tipo === "ADITIVO" && !novo) return { error: "Informe o novo vencimento." };
  const ficha = { nome: c.nome, op: numOp(c.nome), capital: Number(c.capital), vencimento: isoD(c.vencimentoUnico), partes: c.partes };
  const { docxAditivo, docxQuitacao, pdfDe } = await import("@/lib/mutuoDocx");
  let d;
  try {
    const numero = 1 + await prisma.finContratoDoc.count({ where: { contratoId: c.id, tipo: "ADITIVO", situacao: "ASSINADO" } });
    d = tipo === "ADITIVO" ? docxAditivo(ficha, { numero, novo, assinatura: dia }) : docxQuitacao(ficha, { data: dia });
  } catch (e) { return { error: e.message }; }
  if (tipo === "ADITIVO") await substituirPendentes([c.id]);
  else await prisma.finContratoDoc.updateMany({ where: { contratoId: c.id, tipo, situacao: "MINUTA" }, data: { situacao: "SUBSTITUIDA" } });
  const r = await guardarDoc({ contratoId: c.id, tipo, situacao: "MINUTA", nome: d.nome, buf: d.buf, dataDoc: dia, novoVencimento: tipo === "ADITIVO" ? novo : null, vencAnterior: ficha.vencimento }, quem);
  await prisma.finContratoDoc.update({ where: { id: r.id }, data: { situacao: "MINUTA", pdf: (await pdfDe(d.blocos, d.titulo)).toString("base64") } });
  return { ok: true, id: r.id, nome: d.nome };
}
