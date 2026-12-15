// Documentos fiscais de cada pedido para a coluna "Documentos" da Operação.
// v1289 — fonte única com o status atual: notas do movimento fiscal ligadas ao pedido (casamento, chave ou número da NF do pedido)
//   + NF-e/NFS-e emitidas pelo ERP (que ainda não estejam no movimento fiscal) + NFs do KM sem registro (chip sem link).
//   Cancelada no movimento fiscal ou na SEFAZ → cancelada: true (chip fosco). PDF: rota do ERP quando emitida aqui, senão a do movimento fiscal.
import { prisma } from "@/lib/prisma";

const semZ = (x) => String(x ?? "").trim().replace(/^NF(S-?E)?\s*/i, "").replace(/^0+(?=\d)/, "");
const dig = (s) => String(s || "").replace(/\D/g, "");

export async function docsDosPedidos(numeros) {
  const ns = [...new Set((numeros || []).map(String).filter(Boolean))];
  if (!ns.length) return {};
  const [nfe, nfse, pvs] = await Promise.all([
    prisma.nfeEmissao.findMany({ where: { pedidoNumero: { in: ns }, ambiente: "PRODUCAO", status: { in: ["AUTORIZADA", "CANCELADA"] } }, select: { id: true, numero: true, status: true, valor: true, pedidoNumero: true, chave: true, modelo: true, empresa: true, origem: true }, orderBy: { numero: "asc" } }).catch(() => []),
    prisma.nfseEmissao.findMany({ where: { pedidoNumero: { in: ns }, ambiente: "PRODUCAO", status: { in: ["AUTORIZADA", "CANCELADA"] } }, select: { id: true, numero: true, status: true, pedidoNumero: true, chaveAcesso: true }, orderBy: { id: "asc" } }).catch(() => []),
    prisma.pedidoVenda.findMany({ where: { numero: { in: ns } }, select: { numero: true, cnpj: true, nfNumero: true, nfsFaturadas: true, kmNfs: true } }).catch(() => []),
  ]);
  // notas do movimento fiscal: pelo pedido, pela chave e pelo número (com o CNPJ do cliente)
  const chaves = new Set(), porNum = [];
  for (const p of pvs) {
    for (const x of Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []) { if (x?.chave) chaves.add(String(x.chave)); if (x?.numero) porNum.push({ ped: p.numero, num: semZ(x.numero), doc: dig(p.cnpj) }); }
    for (const x of Array.isArray(p.kmNfs) ? p.kmNfs : []) if (x?.numero) porNum.push({ ped: p.numero, num: semZ(x.numero), doc: dig(p.cnpj), km: x });
    for (const n of String(p.nfNumero || "").split(/[,\s]+/).filter(Boolean)) porNum.push({ ped: p.numero, num: semZ(n), doc: dig(p.cnpj) });
  }
  for (const x of nfe) if (x.chave) chaves.add(x.chave);
  const nums = [...new Set(porNum.map((x) => x.num).filter(Boolean))];
  const fns = await prisma.fiscalNota.findMany({ where: { tipo: "SAIDA", OR: [{ pedidoNumero: { in: ns } }, ...(chaves.size ? [{ chave: { in: [...chaves] } }] : []), ...(nums.length ? [{ numero: { in: nums } }] : [])] },
    select: { id: true, numero: true, modelo: true, chave: true, chaveRegistro: true, documento: true, pedidoNumero: true, motivo: true, valor: true } }).catch(() => []);

  const out = {};
  const vistos = new Set();
  const add = (ped, d) => {
    const k = `${ped}|${d.tipo}|${semZ(d.numero)}`;
    const l = (out[ped] ||= []);
    const i = l.findIndex((x) => `${ped}|${x.tipo}|${semZ(x.numero)}` === k);
    if (i >= 0) { l[i] = { ...l[i], ...Object.fromEntries(Object.entries(d).filter(([, v]) => v != null)), cancelada: l[i].cancelada || d.cancelada }; return; }
    vistos.add(k); l.push(d);
  };
  // 1) emitidas pelo ERP
  for (const x of nfe) add(x.pedidoNumero, { tipo: x.modelo === 65 ? "NFC-e" : "NF-e", empresa: x.empresa, remessa: x.origem === "PEDIDO_REMESSA" || undefined, id: x.id, numero: String(x.numero), valor: Number(x.valor), cancelada: x.status === "CANCELADA", pdf: { acao: "danfePdf", id: x.id } });
  for (const x of nfse) add(x.pedidoNumero, { tipo: "NFS-e", id: x.id, numero: String(x.numero || ""), cancelada: x.status === "CANCELADA", pdf: { acao: "nfseDanfse", id: x.id } });
  // 2) movimento fiscal (status atual: motivo "NF CANCELADA")
  const pedDaChave = new Map();
  for (const p of pvs) for (const x of Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []) if (x?.chave) pedDaChave.set(String(x.chave), p.numero);
  for (const x of nfe) if (x.chave) pedDaChave.set(x.chave, x.pedidoNumero);
  for (const f of fns) {
    const ped = (f.pedidoNumero && ns.includes(f.pedidoNumero) ? f.pedidoNumero : null) || (f.chave && pedDaChave.get(f.chave))
      || porNum.find((x) => x.num === semZ(f.numero) && (!x.doc || !dig(f.documento) || x.doc === dig(f.documento)))?.ped;
    if (!ped) continue;
    // v1538 — NFC-e (modelo 65 na chave) registrada no movimento fiscal é o mesmo cupom emitido aqui: não vira um "NF" a mais
    const tipo = f.modelo === "NFS-e" ? "NFS-e" : (f.modelo === "NFC-e" || String(f.chave || "").slice(20, 22) === "65") ? "NFC-e" : "NF-e";
    add(ped, { tipo, fiscalId: f.id, numero: semZ(f.numero), valor: Number(f.valor) || null, cancelada: String(f.motivo || "").includes("CANCELADA") });
  }
  // 3) NF do pedido (KM ou casada) sem registro no ERP: chip sem link
  for (const x of porNum) if (x.num && !(out[x.ped] || []).some((d) => semZ(d.numero) === x.num)) add(x.ped, { tipo: "NF-e", numero: x.num, cancelada: !!x.km?.cancelada, km: true });
  // v1648 — peças de cada NF: as que o faturamento do pedido registrou (nfsFaturadas) ou, na emitida pelo ERP, os itens da nota
  const pecasNf = {};
  for (const p of pvs) for (const x of Array.isArray(p.nfsFaturadas) ? p.nfsFaturadas : []) if (x?.numero && Number(x.pecas) > 0) pecasNf[`${p.numero}|${semZ(x.numero)}`] = Number(x.pecas);
  const idsErp = nfe.map((x) => x.id);
  if (idsErp.length) for (const e of await prisma.nfeEmissao.findMany({ where: { id: { in: idsErp } }, select: { numero: true, pedidoNumero: true, dados: true } }).catch(() => [])) {
    const k = `${e.pedidoNumero}|${semZ(e.numero)}`, its = Array.isArray(e.dados?.itensPedido) ? e.dados.itensPedido : [];
    if (!pecasNf[k] && its.length) pecasNf[k] = Math.round(its.reduce((a, i) => a + (Number(i.qtd) || 0), 0));
  }
  for (const [ped, l] of Object.entries(out)) for (const d of l) if (d.tipo !== "CR" && d.tipo !== "NFS-e" && pecasNf[`${ped}|${semZ(d.numero)}`]) d.pecas = pecasNf[`${ped}|${semZ(d.numero)}`];
  // v1430 — CR: comprovante de recebimento (NF escaneada com o recebido / assinada) subido na entrega
  const crs = await prisma.pedidoArquivo.findMany({ where: { pedidoNumero: { in: ns }, tipo: "COMPROVANTE_ENTREGA" }, select: { id: true, pedidoNumero: true, nome: true }, orderBy: { id: "asc" } }).catch(() => []);
  for (const a of crs) (out[a.pedidoNumero] ||= []).push({ tipo: "CR", numero: (String(a.nome || "").match(/NF ([\d, ]+)/) || [])[1]?.trim() || "", arquivoId: a.id, nome: a.nome });
  return out;
}
