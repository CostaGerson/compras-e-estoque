// v1244 — eventos da NF-e emitida pelo ERP: cancelamento (110111), carta de correção (110110) e inutilização de numeração.
//   Cancelamento em PRODUÇÃO desfaz no ERP o que a autorização fez: tira a NF do pedido (volta o saldo para faturar),
//   cancela as contas a receber criadas por ela e deixa a nota no movimento fiscal como "NF CANCELADA" (o SPED a escritura com COD_SIT 02).
import { prisma } from "@/lib/prisma";
import { assinatura, limpa, dhBrasil, NS } from "@/lib/nfeXml";
import { enviarEvento, inutilizar } from "@/lib/nfeSefaz";
import { certificado } from "@/lib/nfeCert";
import { dadosTributarios } from "@/lib/tributario";

const UF_MG = "31";
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const txt = (v, max) => esc(limpa(v, max));
const amb = (a) => (a === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO");
const tp = (a) => (amb(a) === "PRODUCAO" ? 1 : 2);
const so = (s) => String(s || "").replace(/\D/g, "");

export const COND_USO_CCE = "A Carta de Correcao e disciplinada pelo paragrafo 1o-A do art. 7o do Convenio S/N, de 15 de dezembro de 1970 e pode ser utilizada para regularizacao de erro ocorrido na emissao de documento fiscal, desde que o erro nao esteja relacionado com: I - as variaveis que determinam o valor do imposto tais como: base de calculo, aliquota, diferenca de preco, quantidade, valor da operacao ou da prestacao; II - a correcao de dados cadastrais que implique mudanca do remetente ou do destinatario; III - a data de emissao ou de saida.";

// monta e assina o <evento> (XML canônico, sem espaços)
export function montarEvento({ chave, cnpj, ambiente, tpEvento, nSeq, det }, cert, dh = dhBrasil()) {
  const id = `ID${tpEvento}${chave}${String(nSeq).padStart(2, "0")}`;
  const inf = `<infEvento Id="${id}"><cOrgao>${UF_MG}</cOrgao><tpAmb>${tp(ambiente)}</tpAmb><CNPJ>${so(cnpj)}</CNPJ><chNFe>${chave}</chNFe><dhEvento>${dh}</dhEvento>`
    + `<tpEvento>${tpEvento}</tpEvento><nSeqEvento>${nSeq}</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00">${det}</detEvento></infEvento>`;
  return `<evento xmlns="${NS}" versao="1.00">${inf}${assinatura(inf, "infEvento", id, cert)}</evento>`;
}
export function montarInutilizacao({ cnpj, ambiente, ano, serie, nIni, nFin, xJust }, cert) {
  const id = `ID${UF_MG}${String(ano).slice(-2)}${so(cnpj)}55${String(serie).padStart(3, "0")}${String(nIni).padStart(9, "0")}${String(nFin).padStart(9, "0")}`;
  const inf = `<infInut Id="${id}"><tpAmb>${tp(ambiente)}</tpAmb><xServ>INUTILIZAR</xServ><cUF>${UF_MG}</cUF><ano>${String(ano).slice(-2)}</ano><CNPJ>${so(cnpj)}</CNPJ>`
    + `<mod>55</mod><serie>${Number(serie)}</serie><nNFIni>${Number(nIni)}</nNFIni><nNFFin>${Number(nFin)}</nNFFin><xJust>${txt(xJust, 255)}</xJust></infInut>`;
  return `<inutNFe xmlns="${NS}" versao="4.00">${inf}${assinatura(inf, "infInut", id, cert)}</inutNFe>`;
}

const justOk = (t, min = 15) => limpa(t).length >= min;

async function emissaoComEmitente(id) {
  const x = await prisma.nfeEmissao.findUnique({ where: { id: Number(id) || 0 } });
  if (!x) return { error: "NF-e não encontrada." };
  const t = await dadosTributarios();
  return { x, emit: t.empresas[x.empresa] };
}

export async function cancelar(id, justificativa, quem) {
  const { x, emit, error } = await emissaoComEmitente(id);
  if (error) return { error };
  if (x.status !== "AUTORIZADA") return { error: `Só NF-e autorizada pode ser cancelada (situação: ${x.status}).` };
  if (!justOk(justificativa)) return { error: "A justificativa do cancelamento precisa ter pelo menos 15 caracteres." };
  let cert; try { cert = await certificado(x.empresa); } catch (e) { return { error: e.message }; }
  const det = `<descEvento>Cancelamento</descEvento><nProt>${x.protocolo}</nProt><xJust>${txt(justificativa, 255)}</xJust>`;
  const xml = montarEvento({ chave: x.chave, cnpj: emit.cnpj, ambiente: x.ambiente, tpEvento: "110111", nSeq: 1, det }, cert);
  const r = await enviarEvento(x.empresa, x.ambiente, xml, x.modelo || 55).catch((e) => ({ ok: false, erro: e.message }));
  const ev = await prisma.nfeEvento.create({ data: { empresa: x.empresa, ambiente: x.ambiente, tipo: "CANCELAMENTO", emissaoId: x.id, chave: x.chave, nSeq: 1,
    texto: limpa(justificativa, 255), status: r.ok ? "REGISTRADO" : r.erro ? "ERRO" : "REJEITADO", cStat: r.cStat || null, xMotivo: r.xMotivo || r.erro || null,
    protocolo: r.protocolo || null, dhRegistro: r.dhRegistro || null, xml, xmlProc: r.procEvento || null, criadoPorNome: quem || null } });
  if (!r.ok) return { ok: false, evento: resumoEv(ev) };
  await prisma.nfeEmissao.update({ where: { id: x.id }, data: { status: "CANCELADA" } });
  let desfeito = null;
  if (x.ambiente === "PRODUCAO") {
    desfeito = await desfazerNoErp(x, r.procEvento, quem, justificativa).catch((e) => ({ avisos: [`A NF foi cancelada na SEFAZ, mas o ERP não conseguiu desfazer tudo: ${e.message}`] }));
    await prisma.nfeEvento.update({ where: { id: ev.id }, data: { resultado: desfeito } });
    // v1377 — e-mail do cancelamento ao cliente, com a empresa em cópia
    const em = await (await import("@/lib/nfEnvioCliente")).enviarCancelamentoNfe(x.id, { justificativa, procEvento: r.procEvento }).catch((e) => ({ ok: false, erro: e.message }));
    desfeito = { ...(desfeito || {}), avisos: [...(desfeito?.avisos || []), ...(em.ok ? [] : [`E-mail do cancelamento não enviado: ${em.erro}`])], feito: [...(desfeito?.feito || []), ...(em.ok ? [`e-mail do cancelamento enviado para ${em.para.join(", ")}`] : [])] };
  }
  return { ok: true, evento: resumoEv(ev), desfeito };
}

// produção: pedido volta para a faturar (com a exclamação no PCP), contas a receber da nota canceladas, nota fica no movimento fiscal como cancelada
// v1264 — contas canceladas (não excluídas) e a nota continua no movimento fiscal com XML/PDF (lib/nfCancelamento)
async function desfazerNoErp(x, procEvento, quem, justificativa) {
  const C = await import("@/lib/nfCancelamento");
  const fn = await prisma.fiscalNota.findFirst({ where: { OR: [{ chave: x.chave }, { chaveRegistro: x.chave }] } });
  const ped = x.pedidoNumero || fn?.pedidoNumero || null;
  const r1 = await C.cancelarContasDaNota(fn, quem, justificativa).catch((e) => ({ avisos: [`Contas / movimento fiscal: ${e.message}`] }));
  // v1579 — NF de remessa: não faturou o pedido; só sai da entrega do pedido
  const r2 = x.origem === "PEDIDO_REMESSA" ? await (await import("@/lib/pedidoEntrega")).tirarRemessa(ped, String(x.numero)).then(() => ({ feito: [`NF de remessa ${x.numero} retirada da entrega do pedido ${ped}`] })).catch((e) => ({ avisos: [`Pedido ${ped}: ${e.message}`] }))
    : await C.voltarPedidoAFaturar(ped, String(x.numero), quem).catch((e) => ({ avisos: [`Pedido ${ped}: ${e.message}`] }));
  if (!fn) r1.avisos = [...(r1.avisos || []), "A nota não estava no movimento fiscal."];
  if (procEvento) await prisma.finNfSaida.deleteMany({ where: { chave: x.chave } }).catch(() => null);
  return C.juntar(r1, r2);
}

export async function cartaCorrecao(id, correcao, quem) {
  const { x, emit, error } = await emissaoComEmitente(id);
  if (error) return { error };
  if (x.status !== "AUTORIZADA") return { error: `CC-e só para NF-e autorizada (situação: ${x.status}).` };
  if (x.modelo === 65) return { error: "NFC-e (cupom) não aceita carta de correção." };   // v1382
  if (!justOk(correcao)) return { error: "A correção precisa ter pelo menos 15 caracteres." };
  const ult = await prisma.nfeEvento.findFirst({ where: { emissaoId: x.id, tipo: "CCE", status: "REGISTRADO" }, orderBy: { nSeq: "desc" } });
  const nSeq = (ult?.nSeq || 0) + 1;
  if (nSeq > 20) return { error: "Limite de 20 cartas de correção por NF-e." };
  let cert; try { cert = await certificado(x.empresa); } catch (e) { return { error: e.message }; }
  const det = `<descEvento>Carta de Correcao</descEvento><xCorrecao>${txt(correcao, 1000)}</xCorrecao><xCondUso>${COND_USO_CCE}</xCondUso>`;
  const xml = montarEvento({ chave: x.chave, cnpj: emit.cnpj, ambiente: x.ambiente, tpEvento: "110110", nSeq, det }, cert);
  const r = await enviarEvento(x.empresa, x.ambiente, xml).catch((e) => ({ ok: false, erro: e.message }));
  const ev = await prisma.nfeEvento.create({ data: { empresa: x.empresa, ambiente: x.ambiente, tipo: "CCE", emissaoId: x.id, chave: x.chave, nSeq,
    texto: limpa(correcao, 1000), status: r.ok ? "REGISTRADO" : r.erro ? "ERRO" : "REJEITADO", cStat: r.cStat || null, xMotivo: r.xMotivo || r.erro || null,
    protocolo: r.protocolo || null, dhRegistro: r.dhRegistro || null, xml, xmlProc: r.procEvento || null, criadoPorNome: quem || null } });
  return { ok: !!r.ok, evento: resumoEv(ev) };
}

export async function inutilizarFaixa({ empresa, ambiente, serie, nIni, nFin, justificativa }, quem) {
  empresa = empresa === "NORT" ? "NORT" : "MERIDIAN";
  const t = await dadosTributarios();
  const emit = t.empresas[empresa];
  const a = amb(ambiente || emit.ambiente);
  serie = Number(serie || emit.serie || 2); nIni = Number(nIni); nFin = Number(nFin || nIni);
  if (!(nIni > 0 && nFin >= nIni && nFin - nIni < 1000)) return { error: "Faixa inválida (número inicial ≤ final, até 1.000 números)." };
  if (!justOk(justificativa)) return { error: "A justificativa precisa ter pelo menos 15 caracteres." };
  const usadas = await prisma.nfeEmissao.findMany({ where: { empresa, ambiente: a, serie, numero: { gte: nIni, lte: nFin }, status: { in: ["AUTORIZADA", "DENEGADA", "CANCELADA"] } }, select: { numero: true } });
  if (usadas.length) return { error: `Número(s) já usado(s) em NF-e autorizada/cancelada: ${usadas.map((u) => u.numero).join(", ")}.` };
  let cert; try { cert = await certificado(empresa); } catch (e) { return { error: e.message }; }
  const xml = montarInutilizacao({ cnpj: emit.cnpj, ambiente: a, ano: new Date().getFullYear(), serie, nIni, nFin, xJust: justificativa }, cert);
  const r = await inutilizar(empresa, a, xml).catch((e) => ({ ok: false, erro: e.message }));
  const ev = await prisma.nfeEvento.create({ data: { empresa, ambiente: a, tipo: "INUTILIZACAO", serie, nIni, nFin, texto: limpa(justificativa, 255),
    status: r.ok ? "REGISTRADO" : r.erro ? "ERRO" : "REJEITADO", cStat: r.cStat || null, xMotivo: r.xMotivo || r.erro || null,
    protocolo: r.protocolo || null, dhRegistro: r.dhRegistro || null, xml, xmlProc: r.procInut || null, criadoPorNome: quem || null } });
  return { ok: !!r.ok, evento: resumoEv(ev) };
}

const resumoEv = (e) => ({ id: e.id, tipo: e.tipo, empresa: e.empresa, ambiente: e.ambiente, emissaoId: e.emissaoId, nSeq: e.nSeq, serie: e.serie, nIni: e.nIni, nFin: e.nFin,
  texto: e.texto, status: e.status, cStat: e.cStat, xMotivo: e.xMotivo, protocolo: e.protocolo, criadoPorNome: e.criadoPorNome, createdAt: e.createdAt, resultado: e.resultado || null });

export async function listarEventos(empresa) {
  const l = await prisma.nfeEvento.findMany({ where: empresa ? { empresa } : {}, orderBy: { id: "desc" }, take: 60 });
  return l.map(resumoEv);
}
export async function xmlEvento(id) {
  const e = await prisma.nfeEvento.findUnique({ where: { id: Number(id) || 0 } });
  if (!e) return null;
  const nome = e.tipo === "INUTILIZACAO" ? `inut-${e.serie}-${e.nIni}-${e.nFin}` : `${e.chave}-${e.tipo === "CCE" ? `cce${e.nSeq}` : "canc"}`;
  return { nome: `${nome}${e.xmlProc ? "-proc" : ""}.xml`, xml: e.xmlProc || e.xml };
}

// v1367 — carta de correção impressa (DACCe): dados da NF, a correção, o protocolo e as condições de uso
export async function htmlCce(id) {
  const e = await prisma.nfeEvento.findUnique({ where: { id: Number(id) || 0 } });
  if (!e || e.tipo !== "CCE") return null;
  const x = e.emissaoId ? await prisma.nfeEmissao.findUnique({ where: { id: e.emissaoId } }) : null;
  const xml = String(x?.xmlProc || x?.xml || "");
  const g = (s, t) => (String(s).match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1] || "";
  const blk = (s, t) => (String(s).match(new RegExp(`<${t}[\\s>][\\s\\S]*?</${t}>`)) || [])[0] || "";
  const emit = blk(xml, "emit"), dest = blk(xml, "dest"), ee = blk(emit, "enderEmit");
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const doc = (s) => (s.length === 14 ? s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : s);
  const chaveF = String(e.chave || "").replace(/(\d{4})(?=\d)/g, "$1 ");
  let logo = "";
  if (g(emit, "CNPJ") === "48011287000181") { try { const fs = await import("fs"), path = await import("path"); logo = `<img src="data:image/svg+xml;base64,${fs.readFileSync(path.join(process.cwd(), "public", "meridian-logo.svg")).toString("base64")}" style="max-height:50px;filter:brightness(0)">`; } catch {} }
  const quando = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const dh = e.dhRegistro ? String(e.dhRegistro).slice(0, 19).replace("T", " ").split(" ").map((p, i) => (i ? p : p.split("-").reverse().join("/"))).join(" ") : "";
  const cel = (r, v, w = "") => `<td style="border:1px solid #000;padding:3px 5px;vertical-align:top;${w}"><div style="font-size:7px;text-transform:uppercase">${r}</div><div style="font-size:10px;font-weight:bold">${v || "&nbsp;"}</div></td>`;
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>CC-e ${e.nSeq} - NF ${x?.numero || ""}</title><style>@page{size:A4;margin:10mm}body{font-family:Arial,Helvetica,sans-serif;color:#000;margin:0}table{border-collapse:collapse;width:100%;margin-bottom:6px}.rod{font-size:8px;display:flex;justify-content:space-between;border-top:1px solid #000;margin-top:10px;padding-top:3px}</style></head><body>
<table><tr><td style="border:1px solid #000;padding:6px;text-align:center;width:45%">${logo}<div style="font-weight:bold;font-size:12px">${esc(g(emit, "xNome"))}</div><div style="font-size:9px">${esc(g(ee, "xLgr"))}, ${esc(g(ee, "nro"))} · ${esc(g(ee, "xBairro"))} · ${esc(g(ee, "xMun"))} - ${g(ee, "UF")}</div></td>
<td style="border:1px solid #000;padding:6px;text-align:center"><div style="font-size:15px;font-weight:bold">CARTA DE CORREÇÃO ELETRÔNICA</div><div style="font-size:10px">DACCe · Documento auxiliar da CC-e · sequência nº ${e.nSeq}</div><div style="font-size:9px;margin-top:4px">${e.ambiente === "PRODUCAO" ? "" : "<b>HOMOLOGAÇÃO — SEM VALOR FISCAL</b>"}</div></td></tr></table>
<table><tr>${cel("Chave de acesso da NF-e", chaveF, "width:60%")}${cel("NF-e", `${x?.numero || ""} · série ${x?.serie || ""}`)}${cel("Emissão da NF-e", g(blk(xml, "ide"), "dhEmi").slice(0, 10).split("-").reverse().join("/"))}</tr></table>
<table><tr>${cel("Emitente", esc(g(emit, "xNome")), "width:60%")}${cel("CNPJ", doc(g(emit, "CNPJ")))}${cel("Inscrição estadual", g(emit, "IE"))}</tr>
<tr>${cel("Destinatário", esc(g(dest, "xNome")))}${cel("CNPJ / CPF", doc(g(dest, "CNPJ") || g(dest, "CPF")))}${cel("Inscrição estadual", g(dest, "IE"))}</tr></table>
<table><tr>${cel("Protocolo do evento", `${e.protocolo || "—"}${dh ? ` · ${dh}` : ""}`, "width:60%")}${cel("Situação", e.status === "REGISTRADO" ? "REGISTRADA NA SEFAZ" : `${e.status} ${e.cStat || ""} ${esc(e.xMotivo || "")}`)}</tr></table>
<div style="font-size:8px;font-weight:bold;margin:8px 0 2px">CORREÇÃO</div>
<div style="border:1px solid #000;padding:8px;font-size:11px;min-height:140px;white-space:pre-wrap">${esc(e.texto)}</div>
<div style="font-size:8px;font-weight:bold;margin:8px 0 2px">CONDIÇÕES DE USO</div>
<div style="border:1px solid #000;padding:6px;font-size:8.5px">${esc(COND_USO_CCE)}</div>
<div class="rod"><span>Folha 1 de 1</span><span>Registrada por ${esc(e.criadoPorNome || "—")}</span><span>Impresso pelo ERP Meridian em ${quando}</span></div>
<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`;
}
