// v1682 — TROCAR ARTIGO em qualquer etapa de Compras (levantamento, PIC, cotação, OC ainda aberta).
// A FPP que gerou a demanda passa a usar o artigo novo (detalhe do material: artigo, fornecedor, cor, código),
// a demanda do item do pedido troca o artigo e o PIC/cotação/OC aberta acompanham (a linha do artigo antigo sai, a do novo entra).
import { prisma } from "./prisma";
import { materiaisDaFpp, necessidade, ajustarPicDoItem, ehAvulsa, itensDoPedido } from "./compras";
import { ehRevenda } from "./fppAv";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const efetivo = (d) => d.equiparadoA || d.artigoId;

function lerDet(e, ref) {
  return ref.idx != null ? (e[ref.campo]?.[ref.idx]?.det || {}) : ref.chave ? (e[ref.campo]?.[ref.chave] || {}) : (e[ref.campo] || {});
}
function gravarDet(e, ref, det) {
  if (ref.idx != null) { const l = [...(e[ref.campo] || [])]; l[ref.idx] = { ...l[ref.idx], det }; return { ...e, [ref.campo]: l }; }
  if (ref.chave) return { ...e, [ref.campo]: { ...(e[ref.campo] || {}), [ref.chave]: det } };
  return { ...e, [ref.campo]: det };
}

// origens: [{ pedido, chave }] · artigoIds: ids do artigo de hoje (o efetivo e os juntados) · artigoNovoId
export async function trocarArtigoDemanda({ origens, artigoIds, artigoNovoId, quem, motivo }) {
  const novo = await prisma.artigo.findUnique({ where: { id: Number(artigoNovoId) || 0 }, include: { fornecedor: { select: { id: true, nome: true, nomeFantasia: true, razaoSocial: true } } } });
  if (!novo || novo.ativo === false) return { error: "Artigo novo não encontrado." };
  const velhos = new Set((Array.isArray(artigoIds) ? artigoIds : [artigoIds]).map(Number).filter(Boolean));
  if (!velhos.size) return { error: "Artigo de hoje não informado." };
  if (velhos.has(novo.id)) return { error: "É o mesmo artigo." };
  const params = await prisma.fppParam.findMany({ where: { ativo: true }, select: { tipo: true, grupo: true, chave: true, valor: true, extra: true } });
  const fornNome = novo.fornecedor ? (novo.fornecedor.nome || novo.fornecedor.nomeFantasia || novo.fornecedor.razaoSocial || null) : null;
  const fpps = {};   // id -> fpp (entradas acumuladas)
  const feitos = [], erros = [], fppsMudadas = new Set();
  for (const o of origens || []) {
    const rot = `${o.pedido} ${o.chave}`;
    if (ehAvulsa(o.pedido)) { erros.push(`${rot}: compra avulsa não tem FPP (use dispensar e lance a avulsa de novo)`); continue; }
    const v = await prisma.compraItem.findUnique({ where: { pedidoNumero_chave: { pedidoNumero: String(o.pedido), chave: String(o.chave) } } });
    if (!v) { erros.push(`${rot}: demanda não encontrada`); continue; }
    if (v.liberadoEm || ["ENTREGUE", "NF"].includes(v.status) || (v.status === "ESTOQUE" && v.autorizadoEm)) { erros.push(`${rot}: material já atendido`); continue; }
    const dem = Array.isArray(v.demanda) ? v.demanda : [];
    const alvo = dem.map((d, i) => ({ d, i })).filter(({ d }) => !d.dispensado && (velhos.has(Number(d.artigoId)) || velhos.has(Number(d.equiparadoA))));
    if (!alvo.length) { erros.push(`${rot}: o artigo não está nesta demanda`); continue; }
    // OC já enviada com este artigo: não troca (comprar o novo duplicaria a compra)
    if (v.picId) {
      const pis = await prisma.picItem.findMany({ where: { picId: v.picId, artigoId: { in: [...velhos] } }, include: { ocItens: { select: { oc: { select: { numero: true, status: true } } } } } });
      const trav = pis.flatMap((p) => p.ocItens.map((x) => x.oc)).filter((x) => x && !["ABERTA", "CANCELADA"].includes(x.status));
      if (trav.length) { erros.push(`${rot}: a ${[...new Set(trav.map((x) => x.numero))].join(", ")} já foi enviada ao fornecedor (cancele o item na OC ou use Devolver itens)`); continue; }
    }
    // FPP de origem: grava o artigo novo no detalhe do material
    let fppOk = false;
    const fppId = v.fppId || (await (async () => { const p = await prisma.pedidoVenda.findUnique({ where: { numero: String(o.pedido) }, select: { itens: true } }).catch(() => null);
      return p ? itensDoPedido(p).find((i) => i.chave === o.chave)?.fppId || null : null; })());
    if (fppId) {
      const fpp = fpps[fppId] || (fpps[fppId] = await prisma.fpp.findUnique({ where: { id: Number(fppId) } }));
      if (fpp && !ehRevenda(fpp.item, fpp.tipo)) {
        const mats = materiaisDaFpp(fpp, params, v.corFpp || null);
        for (const { d } of alvo) {
          const m = mats.find((x) => x.papel === d.papel && (!d.tamanho || x.tamanho === d.tamanho));
          if (!m || m.derivado) continue;   // material derivado (ex.: ribana na cor da malha) segue o principal
          let e = fpp.entradas || {}, det = { ...lerDet(e, m.ref) };
          const vs = Array.isArray(det.variantes) ? det.variantes : [];
          const iv = v.corFpp ? vs.findIndex((x) => x && norm(x.cor) === norm(v.corFpp)) : vs.findIndex((x) => x && velhos.has(Number(x.artigoId)));
          if (vs.length && iv >= 0) det = { ...det, variantes: vs.map((x, j) => (j === iv ? { ...x, cor: novo.cor || x.cor, codigo: novo.codigo || null, artigoId: novo.id } : x)) };
          else det = { ...det, artigoId: novo.id, fornecedorId: novo.fornecedorId || null, fornecedorNome: null, cor: novo.cor || null, codigo: novo.codigo || null,
            ...(novo.largura != null ? { largura: String(novo.largura) } : {}), ...(novo.gramatura != null ? { gramatura: String(novo.gramatura) } : {}),
            trocas: [...(Array.isArray(det.trocas) ? det.trocas : []), { de: d.nome, para: novo.nome, em: new Date().toISOString(), por: quem || null, motivo: motivo || null, pedido: o.pedido }].slice(-10) };
          fpp.entradas = gravarDet(e, m.ref, det);
          fppsMudadas.add(fpp.id); fppOk = true;
        }
      }
    }
    // demanda do item: as linhas do artigo antigo passam a ser do novo
    const novaDem = dem.map((d, i) => (!alvo.some((x) => x.i === i) ? d : { ...d, artigoId: novo.id, equiparadoA: null, nome: novo.nome, categoria: novo.categoria,
      fornecedorId: novo.fornecedorId || null, fornecedor: fornNome, cor: novo.cor || null, codigo: novo.codigo || null, largura: novo.largura != null ? Number(novo.largura) : d.largura ?? null,
      trocadoDe: { artigoId: d.artigoId, nome: d.nome, cor: d.cor || null, em: new Date().toISOString(), por: quem || null, motivo: motivo || null } }));
    const antes = necessidade(v), depois = necessidade({ ...v, demanda: novaDem });
    await prisma.compraItem.update({ where: { id: v.id }, data: { demanda: novaDem } });
    // PIC / cotação / OC aberta acompanham: sai a linha do artigo antigo, entra a do novo no mesmo PIC
    if (v.picId) await ajustarPicDoItem({ ...v, demanda: novaDem }, antes, depois).catch((e) => console.log("troca/pic:", e.message));
    feitos.push({ pedido: o.pedido, chave: o.chave, fpp: fppOk });
  }
  for (const id of fppsMudadas) await prisma.fpp.update({ where: { id }, data: { entradas: fpps[id].entradas } });
  return { ok: feitos.length > 0, feitos: feitos.length, fpps: fppsMudadas.size, erros, artigo: novo.nome, ...(feitos.length ? {} : { error: erros.join(" · ") || "Nada trocado." }) };
}
