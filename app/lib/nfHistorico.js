// v1751 — histórico de NFs do KM: guarda XML (o PDF sai do XML) só para consulta no Movimento fiscal.
// Não cria nem liga conta, não mexe em FiscalNota, estoque, pedido, críticas ou relatórios.
import { prisma } from "@/lib/prisma";

const MERIDIAN = "48011287000181";
const un = (s) => String(s ?? "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&(apos|#39);/g, "'").replace(/&amp;/g, "&").trim();
const blk = (x, t) => (String(x || "").match(new RegExp(`<${t}[\\s>][\\s\\S]*?</${t}>`)) || [])[0] || "";
const v = (x, t) => un((String(x || "").match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1]);
const dia = (s) => (/^\d{4}-\d{2}-\d{2}/.test(String(s || "")) ? new Date(`${String(s).slice(0, 10)}T00:00:00Z`) : null);
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

// lê a nota do próprio XML; lança erro se não for NF-e autorizada da Meridian
export function lerNota({ xml, canceladaEm, motivo, eventos } = {}) {
  const x = String(xml || "");
  const inf = blk(x, "infNFe"), chave = (inf.match(/Id="NFe(\d{44})"/) || [])[1];
  if (!chave) throw new Error("XML sem NF-e");
  const ide = blk(inf, "ide"), emit = blk(inf, "emit"), dest = blk(inf, "dest"), prot = blk(x, "infProt");
  if (v(prot, "chNFe") !== chave || !["100", "150"].includes(v(prot, "cStat")) || v(ide, "tpAmb") !== "1") throw new Error(`NF ${v(ide, "nNF")} sem autorização da SEFAZ no XML`);
  const saida = v(emit, "CNPJ") === MERIDIAN;
  if (!saida && v(dest, "CNPJ") !== MERIDIAN) throw new Error(`NF ${v(ide, "nNF")} não é da Meridian`);
  const p = saida ? dest : emit, emissao = dia(v(ide, "dhEmi"));
  if (!emissao) throw new Error(`NF ${v(ide, "nNF")} sem data de emissão`);
  return {
    chave, tipo: saida ? "SAIDA" : "ENTRADA", modelo: "NF-e", numero: v(ide, "nNF").replace(/^0+(?=\d)/, ""), serie: v(ide, "serie") || null, emissao,
    parceiro: v(p, "xNome").toUpperCase() || "SEM NOME", documento: v(p, "CNPJ") || v(p, "CPF") || null, natureza: v(ide, "natOp").replace(/^\d+ - /, "").toUpperCase() || null,
    valor: v(blk(inf, "ICMSTot"), "vNF") || "0", canceladaEm: dia(canceladaEm), motivo: String(motivo || "").trim().slice(0, 500) || null, xml: x,
    eventos: (Array.isArray(eventos) ? eventos : []).filter((e) => String(e?.xml || "").includes(chave)).map((e) => ({ tipo: e.tipo === "CCE" ? "CCE" : "CANCELAMENTO", seq: Number(e.seq) || 1, em: String(e.em || "").slice(0, 10), texto: e.texto ? un(e.texto) : null, xml: String(e.xml) })),
  };
}

export async function importarHistorico(notas, quem) {
  const ok = [], erros = [];
  for (const n of Array.isArray(notas) ? notas : []) { try { ok.push({ ...lerNota(n), importadoPor: quem || null }); } catch (e) { erros.push(e.message); } }
  const r = ok.length ? await prisma.nfHistorico.createMany({ data: ok, skipDuplicates: true }) : { count: 0 };
  return { novas: r.count, repetidas: ok.length - r.count, erros };
}

// linhas para o Movimento fiscal: só as que ainda não estão lá (mesma chave)
export async function historicoMovimento({ de, ate, tipo } = {}) {
  const where = {};
  if (de || ate) where.emissao = { ...(de ? { gte: dia(de) } : {}), ...(ate ? { lte: dia(ate) } : {}) };
  if (tipo === "ENTRADA" || tipo === "SAIDA") where.tipo = tipo;
  const l = await prisma.nfHistorico.findMany({ where, orderBy: [{ emissao: "desc" }, { id: "desc" }], 
    select: { id: true, chave: true, tipo: true, modelo: true, numero: true, serie: true, emissao: true, parceiro: true, documento: true, natureza: true, valor: true, canceladaEm: true, motivo: true, eventos: true } });
  if (!l.length) return [];
  const ja = new Set((await prisma.fiscalNota.findMany({ where: { chave: { in: l.map((n) => n.chave) } }, select: { chave: true } })).map((n) => n.chave));
  return l.filter((n) => !ja.has(n.chave)).map((n) => ({
    id: `H${n.id}`, historico: true, tipo: n.tipo, empresa: "MERIDIAN", modelo: n.modelo, chave: n.chave, numero: n.numero, serie: n.serie, emissao: iso(n.emissao),
    parceiro: n.parceiro, documento: n.documento, natureza: n.natureza, valor: Number(n.valor), acao: "REGISTRADA", motivo: "HISTÓRICO DO KM: SÓ CONSULTA", temXml: true, temPdf: true,
    parcelas: [], boletos: [], critica: null, origem: "HISTÓRICO KM", pedido: null, erp: null,
    cancelada: !!n.canceladaEm, obsCancel: n.canceladaEm ? n.motivo || "motivo não registrado" : null,
    cces: (Array.isArray(n.eventos) ? n.eventos : []).filter((e) => e.tipo === "CCE").map((e) => ({ seq: e.seq, em: e.em, texto: e.texto })),
  }));
}

// arquivo da nota: xml | pdf (DANFE gerado do XML) | cce (XML da carta de correção)
export async function arquivoHistorico(id, arq, seq) {
  const n = await prisma.nfHistorico.findUnique({ where: { id: Number(String(id).replace(/^H/, "")) || 0 } });
  if (!n) return null;
  const nome = `NF ${n.numero} - ${n.parceiro.replace(/["\\/:*?<>|\r\n]+/g, " ").trim().slice(0, 70)}`;
  if (arq === "cce") {
    const e = (Array.isArray(n.eventos) ? n.eventos : []).find((x) => x.tipo === "CCE" && x.seq === (Number(seq) || 1));
    return e ? { nome: `CC-e ${e.seq} ${nome}.xml`, tipo: "application/xml; charset=utf-8", corpo: Buffer.from(e.xml, "utf8") } : null;
  }
  if (arq !== "pdf") return { nome: `${n.chave}.xml`, tipo: "application/xml; charset=utf-8", corpo: Buffer.from(n.xml, "utf8") };
  let b = await (await import("@/lib/danfePdf")).pdfDanfe(n.xml);
  if (n.canceladaEm) b = await (await import("@/lib/pdfCancelada")).marcaCancelada(b);
  return { nome: `${nome}.pdf`, tipo: "application/pdf", corpo: b };
}
