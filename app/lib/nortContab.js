// v1383 — Contabilidade da NORT: NFs do mês (emitidas pelo ERP e as do movimento fiscal da NORT), extratos Bradesco e C6,
//   contato da contabilidade, relatório (planilha) e pacote ZIP para enviar no fim do mês.
import { prisma } from "@/lib/prisma";

export const CFG_CONTATO = "NORT|CONTABILIDADE";
export const TIPOS = {
  BRADESCO_PDF: { rot: "Extrato Bradesco (PDF)", banco: "BRADESCO", formato: "PDF" },
  BRADESCO_OFX: { rot: "Extrato Bradesco (OFX)", banco: "BRADESCO", formato: "OFX" },
  C6_PDF: { rot: "Extrato C6 (PDF)", banco: "C6", formato: "PDF" },
  C6_OFX: { rot: "Extrato C6 (OFX)", banco: "C6", formato: "OFX" },
  OUTRO: { rot: "Outro arquivo", banco: null, formato: null },
};
const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
export const mesAno = (c) => `${MESES[Number(c.slice(5, 7)) - 1]} ${c.slice(2, 4)}`;
const limite = (c) => { const [a, m] = c.split("-").map(Number); return { gte: new Date(Date.UTC(a, m - 1, 1, 3)), lt: new Date(Date.UTC(m === 12 ? a + 1 : a, m === 12 ? 0 : m, 1, 3)) }; };
const dUTC = (c) => { const [a, m] = c.split("-").map(Number); return { gte: new Date(Date.UTC(a, m - 1, 1)), lt: new Date(Date.UTC(m === 12 ? a + 1 : a, m === 12 ? 0 : m, 1)) }; };
const limpo = (s) => String(s || "").replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

export async function lerContato() {
  const r = await prisma.finConfig.findUnique({ where: { chave: CFG_CONTATO } }).catch(() => null);
  try { return { nome: "", email: "", telefone: "", obs: "", ...JSON.parse(r?.valor || "{}") }; } catch { return { nome: "", email: "", telefone: "", obs: "" }; }
}
export async function salvarContato(c) {
  const v = { nome: String(c?.nome || "").trim(), email: String(c?.email || "").trim(), telefone: String(c?.telefone || "").trim(), obs: String(c?.obs || "").trim() };
  await prisma.finConfig.upsert({ where: { chave: CFG_CONTATO }, create: { chave: CFG_CONTATO, valor: JSON.stringify(v) }, update: { valor: JSON.stringify(v) } });
  return v;
}

// NFs do mês: emitidas pelo ERP (NF-e e NFC-e da NORT, produção) e as do movimento fiscal da NORT (entradas e saídas de fora do ERP)
export async function nfsDoMes(competencia) {
  const em = await prisma.nfeEmissao.findMany({ where: { empresa: "NORT", ambiente: "PRODUCAO", status: { in: ["AUTORIZADA", "CANCELADA"] }, createdAt: limite(competencia) },
    orderBy: [{ modelo: "asc" }, { numero: "asc" }], select: { id: true, modelo: true, serie: true, numero: true, chave: true, status: true, natOp: true, destNome: true, destDoc: true, valor: true, createdAt: true, dhRecbto: true } });
  const chavesErp = new Set(em.map((x) => x.chave));
  const fs = await prisma.fiscalNota.findMany({ where: { empresa: "NORT", emissao: dUTC(competencia) }, orderBy: [{ tipo: "asc" }, { emissao: "asc" }],
    select: { id: true, tipo: true, modelo: true, numero: true, serie: true, chave: true, emissao: true, parceiro: true, documento: true, natureza: true, valor: true, acao: true, motivo: true, temXml: true } });
  return {
    emitidas: em.map((x) => ({ id: x.id, modelo: x.modelo === 65 ? "NFC-e" : "NF-e", serie: x.serie, numero: x.numero, chave: x.chave, situacao: x.status === "CANCELADA" ? "CANCELADA" : "AUTORIZADA",
      natureza: x.natOp, parceiro: x.destNome || "CONSUMIDOR NÃO IDENTIFICADO", documento: x.destDoc || "", valor: Number(x.valor), data: (x.dhRecbto || x.createdAt.toISOString()).slice(0, 10) })),
    movimento: fs.filter((n) => !chavesErp.has(n.chave)).map((n) => ({ id: n.id, tipo: n.tipo, modelo: n.modelo, serie: n.serie, numero: n.numero, chave: n.chave, parceiro: n.parceiro, documento: n.documento || "",
      natureza: n.natureza, valor: Number(n.valor), data: n.emissao ? n.emissao.toISOString().slice(0, 10) : "", situacao: /CANCELADA/.test(n.motivo || "") ? "CANCELADA" : n.acao, temXml: !!n.temXml })),
  };
}

export async function painel(competencia) {
  const [docs, contato, nfs] = await Promise.all([
    prisma.nortContabDoc.findMany({ where: { competencia }, orderBy: [{ tipo: "asc" }, { nome: "asc" }], select: { id: true, tipo: true, formato: true, nome: true, nomeOriginal: true, tamanho: true, enviadoPorNome: true, createdAt: true } }),
    lerContato(), nfsDoMes(competencia),
  ]);
  const envios = await prisma.finConfig.findMany({ where: { chave: { startsWith: `NORT|CONTAB|ENVIO|${competencia}|` } }, orderBy: { chave: "desc" }, take: 5 }).catch(() => []);
  return { competencia, mesAno: mesAno(competencia), docs, contato, ...nfs, tipos: TIPOS, envios: envios.map((e) => { try { return JSON.parse(e.valor); } catch { return null; } }).filter(Boolean) };
}

export async function gravarDoc({ competencia, tipo, nome, conteudo }, quem) {
  const T = TIPOS[tipo] ? tipo : "OUTRO";
  const ext = (String(nome || "").match(/\.([a-z0-9]{2,4})$/i) || [])[1]?.toUpperCase() || "BIN";
  const formato = TIPOS[T].formato || ext;
  if (TIPOS[T].formato && ext !== TIPOS[T].formato) return { error: `${nome}: o card espera um arquivo ${TIPOS[T].formato}.` };
  const final = T === "OUTRO" ? limpo(nome) : `EXTRATO ${TIPOS[T].banco} ${mesAno(competencia)} ${formato}.${formato.toLowerCase()}`;
  const tamanho = Math.floor(String(conteudo || "").length * 3 / 4);
  if (T !== "OUTRO") await prisma.nortContabDoc.deleteMany({ where: { competencia, tipo: T } });   // um extrato de cada por mês (o novo substitui)
  const d = await prisma.nortContabDoc.create({ data: { competencia, tipo: T, formato, nome: final, nomeOriginal: String(nome || "").slice(0, 200), tamanho, conteudo: String(conteudo || ""), enviadoPorNome: quem || null } });
  return { ok: true, id: d.id, nome: final };
}

// planilha do mês (relatório) + pacote ZIP com relatório, XMLs/DANFEs das NFs, eventos e extratos
export async function relatorioXlsx(competencia) {
  const XLSX = await import("xlsx");
  const { emitidas, movimento } = await nfsDoMes(competencia);
  const brl = (v) => Math.round(Number(v || 0) * 100) / 100;
  const wb = XLSX.utils.book_new();
  const emi = emitidas.map((x) => ({ Modelo: x.modelo, Série: x.serie, Número: x.numero, Data: x.data.split("-").reverse().join("/"), Destinatário: x.parceiro, "CPF/CNPJ": x.documento, Natureza: x.natureza, Valor: brl(x.valor), Situação: x.situacao, Chave: x.chave }));
  const ent = movimento.filter((x) => x.tipo === "ENTRADA").map((x) => ({ Modelo: x.modelo, Série: x.serie, Número: x.numero, Data: x.data.split("-").reverse().join("/"), Emitente: x.parceiro, "CPF/CNPJ": x.documento, Natureza: x.natureza, Valor: brl(x.valor), Situação: x.situacao, Chave: x.chave || "" }));
  const sai = movimento.filter((x) => x.tipo === "SAIDA").map((x) => ({ Modelo: x.modelo, Série: x.serie, Número: x.numero, Data: x.data.split("-").reverse().join("/"), Destinatário: x.parceiro, "CPF/CNPJ": x.documento, Natureza: x.natureza, Valor: brl(x.valor), Situação: x.situacao, Chave: x.chave || "" }));
  const soma = (l) => brl(l.filter((x) => x.Situação !== "CANCELADA").reduce((a, x) => a + x.Valor, 0));
  const resumo = [
    { Item: "NFs emitidas pelo ERP (NF-e e NFC-e)", Quantidade: emi.length, "Valor (sem canceladas)": soma(emi) },
    { Item: "Outras NFs de saída (movimento fiscal)", Quantidade: sai.length, "Valor (sem canceladas)": soma(sai) },
    { Item: "NFs de entrada (recebidas)", Quantidade: ent.length, "Valor (sem canceladas)": soma(ent) },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo), "Resumo");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(emi.length ? emi : [{ Aviso: "Nenhuma NF emitida pelo ERP no mês" }]), "Emitidas ERP");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sai.length ? sai : [{ Aviso: "Nenhuma" }]), "Outras saídas");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ent.length ? ent : [{ Aviso: "Nenhuma" }]), "Entradas");
  return Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

export async function pacoteZip(competencia) {
  const { zipSync, strToU8 } = await import("fflate");
  const arq = {};
  const add = (caminho, buf) => { let c = caminho, k = 2; while (arq[c]) c = caminho.replace(/(\.[^.]+)$/, ` (${k++})$1`); arq[c] = buf instanceof Uint8Array ? buf : new Uint8Array(buf); };
  add(`RELATORIO NFS NORT ${mesAno(competencia)}.xlsx`, await relatorioXlsx(competencia));
  const { emitidas, movimento } = await nfsDoMes(competencia);
  const { pdfDanfe } = await import("@/lib/danfePdf");
  for (const x of emitidas) {
    const e = await prisma.nfeEmissao.findUnique({ where: { id: x.id }, select: { xml: true, xmlProc: true } });
    const xml = e?.xmlProc || e?.xml; if (!xml) continue;
    const pasta = x.modelo === "NFC-e" ? "NFC-e emitidas" : "NF-e emitidas";
    add(`${pasta}/${x.chave}-procNFe.xml`, strToU8(xml));
    if (x.modelo === "NF-e") { try { add(`${pasta}/NF ${x.numero} - ${limpo(x.parceiro)}.pdf`, await pdfDanfe(xml)); } catch {} }
    const evs = await prisma.nfeEvento.findMany({ where: { emissaoId: x.id, status: "REGISTRADO", xmlProc: { not: null } }, select: { tipo: true, nSeq: true, xmlProc: true } });
    for (const v of evs) add(`${pasta}/eventos/${x.chave}-${v.tipo}-${v.nSeq || 1}.xml`, strToU8(v.xmlProc));
  }
  for (const n of movimento) {
    const f = await prisma.fiscalNota.findUnique({ where: { id: n.id }, select: { xml: true } });
    if (f?.xml) add(`${n.tipo === "ENTRADA" ? "NFs recebidas" : "Outras NFs de saída"}/${n.chave || `${n.numero} - ${limpo(n.parceiro)}`}.xml`, strToU8(f.xml));
  }
  const docs = await prisma.nortContabDoc.findMany({ where: { competencia }, select: { tipo: true, nome: true, conteudo: true } });
  for (const d of docs) add(`${d.tipo === "OUTRO" ? "Outros" : "Extratos"}/${d.nome}`, Buffer.from(d.conteudo, "base64"));
  return { buf: Buffer.from(zipSync(arq, { level: 6 })), nome: `CONTABILIDADE NORT ${mesAno(competencia)}.zip`, arquivos: Object.keys(arq).length };
}

export async function enviarPacote(competencia, { email, mensagem }, quem) {
  const contato = await lerContato();
  const para = String(email || contato.email || "").split(/[;,\s]+/).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  if (!para.length) return { error: "Informe o e-mail da contabilidade da NORT." };
  const z = await pacoteZip(competencia);
  const { enviarEmail, EMAIL_EMPRESA } = await import("@/lib/email");
  await enviarEmail({ para, cc: EMAIL_EMPRESA.NORT, responderPara: EMAIL_EMPRESA.NORT, assunto: `NORT SPORTS - Documentos contábeis ${mesAno(competencia)}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2a37"><p>Olá${contato.nome ? `, ${contato.nome}` : ""}.</p><p>Segue o pacote contábil da <b>NORT SPORTS LTDA</b> de <b>${mesAno(competencia)}</b>: relatório das notas fiscais, XMLs (emitidas e recebidas), DANFEs, eventos e extratos bancários.</p>${mensagem ? `<p>${String(mensagem).replace(/</g, "&lt;").replace(/\n/g, "<br>")}</p>` : ""}<p style="color:#6b7280;font-size:12px">Mensagem automática do ERP.</p></div>`,
    anexos: [{ filename: z.nome, content: z.buf.toString("base64") }] });
  const reg = { em: new Date().toISOString(), para, arquivos: z.arquivos, tamanho: z.buf.length, por: quem || null };
  await prisma.finConfig.create({ data: { chave: `NORT|CONTAB|ENVIO|${competencia}|${Date.now()}`, valor: JSON.stringify(reg) } }).catch(() => null);
  return { ok: true, ...reg };
}
