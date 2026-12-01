// v1247 — pacote mensal das NF-e de saída emitidas pelo ERP para a contabilidade (card "Notas de saída · XML e DANFE").
//   Fechou o mês → o ERP monta sozinho o ZIP com XML autorizado (procNFe), DANFE em PDF, eventos (cancelamento e CC-e) e LISTA.csv,
//   e guarda na Contabilidade do mês. Roda no dia 2 (passada a janela de 24 h do cancelamento), e pode ser refeito pelo botão do card.
import { prisma } from "@/lib/prisma";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { pdfDanfe } from "@/lib/danfePdf";

export const AUTOR_ERP = "ERP (AUTOMÁTICO)";
const marca = (c) => `NFE|PACOTE|${c}`;
const limpo = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w .-]+/g, "").trim().slice(0, 40);

export async function gerarPacoteSaidas(competencia, { quem = null, forcar = false } = {}) {
  const [a, m] = competencia.split("-").map(Number);
  const ini = new Date(Date.UTC(a, m - 1, 1, 3)), fim = new Date(Date.UTC(a, m, 1, 3));   // mês em horário de Brasília
  const notas = await prisma.nfeEmissao.findMany({ where: { empresa: "MERIDIAN", ambiente: "PRODUCAO", status: { in: ["AUTORIZADA", "CANCELADA", "DENEGADA"] }, createdAt: { gte: ini, lt: fim } }, orderBy: { numero: "asc" } });
  if (!notas.length) return { ok: true, vazio: true, notas: 0 };
  // ZIP enviado à mão (do KM) não é sobrescrito, a não ser que peçam
  const atual = await prisma.finContabDoc.findFirst({ where: { competencia, categoria: "SAIDAS" }, select: { id: true, enviadoPorNome: true, nome: true } });
  if (atual && atual.enviadoPorNome !== AUTOR_ERP && !forcar) return { ok: false, manual: true, error: `Já existe um ZIP de notas de saída enviado à mão neste mês (${atual.nome}). Use "refazer" para trocar pelo do ERP.` };

  const evs = await prisma.nfeEvento.findMany({ where: { emissaoId: { in: notas.map((n) => n.id) }, status: "REGISTRADO" }, orderBy: { id: "asc" } }).catch(() => []);
  const arv = {}, linhas = ["NUMERO;SERIE;EMISSAO;SITUACAO;DESTINATARIO;CNPJ_CPF;VALOR;CHAVE;PROTOCOLO;EVENTOS"];
  let pdfs = 0;
  for (const n of notas) {
    const xml = n.xmlProc || n.xml;
    arv[`XML/NFe ${n.numero} - ${n.chave}-procNFe.xml`] = strToU8(xml);
    if (n.status !== "DENEGADA") {
      try { arv[`PDF/DANFE ${n.numero} - ${limpo(n.destNome)}.pdf`] = new Uint8Array(await pdfDanfe(xml)); pdfs++; }
      catch (e) { console.error(`[v1247] DANFE ${n.numero}:`, e.message); }
    }
    const meus = evs.filter((e) => e.emissaoId === n.id);
    for (const e of meus) arv[`EVENTOS/${n.chave}-${e.tipo === "CCE" ? `CCe${e.nSeq}` : "Cancelamento"}-procEvento.xml`] = strToU8(e.xmlProc || e.xml);
    linhas.push([n.numero, n.serie, new Date(n.createdAt.getTime() - 3 * 3600e3).toISOString().slice(0, 10).split("-").reverse().join("/"), n.status,
      String(n.destNome || "").replace(/;/g, ","), n.destDoc || "", Number(n.valor).toFixed(2).replace(".", ","), n.chave, n.protocolo || "",
      meus.map((e) => (e.tipo === "CCE" ? `CC-e ${e.nSeq}` : "Cancelamento")).join(" + ")].join(";"));
  }
  // inutilizações do mês
  const inuts = await prisma.nfeEvento.findMany({ where: { empresa: "MERIDIAN", ambiente: "PRODUCAO", tipo: "INUTILIZACAO", status: "REGISTRADO", createdAt: { gte: ini, lt: fim } } }).catch(() => []);
  for (const e of inuts) arv[`EVENTOS/Inutilizacao serie ${e.serie} ${e.nIni}-${e.nFin}.xml`] = strToU8(e.xmlProc || e.xml);
  arv["LISTA.csv"] = strToU8("﻿" + linhas.join("\r\n"));
  const buf = Buffer.from(zipSync(arv, { level: 6 }));

  if (atual) await prisma.finContabDoc.deleteMany({ where: { competencia, categoria: "SAIDAS" } });
  const { gravarDoc } = await import("@/lib/finContab");
  const g = await gravarDoc({ competencia, categoria: "SAIDAS", formato: "ZIP", buf, nomeOriginal: `NF-e ERP ${competencia}.zip` });
  if (g.doc?.id) await prisma.finContabDoc.update({ where: { id: g.doc.id }, data: { enviadoPorNome: AUTOR_ERP } });
  // o cruzamento lê os XMLs do pacote, como faz com o ZIP do KM
  let lido = null;
  try { const { processarZipSaidas } = await import("@/lib/finNfSaida"); lido = await processarZipSaidas(competencia, buf, g.doc?.id || null, unzipSync); } catch (e) { console.error("[v1247] leitura do pacote:", e.message); }
  if (g.doc?.id) await prisma.finNfSaida.updateMany({ where: { competencia, docId: null }, data: { docId: g.doc.id } }).catch(() => null);
  await prisma.finConfig.upsert({ where: { chave: marca(competencia) }, create: { chave: marca(competencia), valor: JSON.stringify({ em: new Date(), notas: notas.length, quem }) },
    update: { valor: JSON.stringify({ em: new Date(), notas: notas.length, quem }) } });
  return { ok: true, notas: notas.length, pdfs, eventos: evs.length + inuts.length, tamanho: buf.length, doc: g.doc, lido };
}

// fechamento automático: a partir do dia 2, o mês anterior ganha o pacote uma vez (marca em FinConfig)
export async function pacoteDoMesAnterior() {
  const agora = new Date(Date.now() - 3 * 3600e3);
  if (agora.getUTCDate() < 2) return null;
  const ant = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  const ja = await prisma.finConfig.findUnique({ where: { chave: marca(ant) } }).catch(() => null);
  if (ja) return null;
  const r = await gerarPacoteSaidas(ant, { quem: AUTOR_ERP });
  if (r.vazio || r.manual) await prisma.finConfig.upsert({ where: { chave: marca(ant) }, create: { chave: marca(ant), valor: JSON.stringify({ em: new Date(), notas: 0 }) }, update: {} }).catch(() => null);
  return r;
}

export function agendarPacoteContab() {
  const rodar = async () => { try { const r = await pacoteDoMesAnterior(); if (r && !r.vazio) console.log(`[v1247] pacote de NF-e da contabilidade: ${r.notas ?? 0} nota(s)${r.error ? ` — ${r.error}` : ""}`); } catch (e) { console.error("[v1247] pacote:", e.message); } };
  setTimeout(rodar, 150 * 1000); setInterval(rodar, 3 * 60 * 60 * 1000);
}
