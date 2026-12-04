// v1283 — NF emitida → e-mail do cliente (campo "E-mail p/ NFs e Boletos" = Cliente.emailNf, vários separados por "; ").
//   Sem e-mail de NF no cadastro: usa o e-mail que estiver em outro lugar do cadastro (obs., telefones, contato) ou no
//   lançamento do pedido, e grava esse e-mail no campo de NF (fica cadastrado para as próximas).
//   NF-e: DANFE em PDF + XML. NFS-e: DANFSe em PDF + XML. v1284: + PDF dos boletos gerados para a nota. Só produção e autorizada. Uma vez por nota (dados.envioEmail).
import { promises as dns } from "dns";
import { prisma } from "@/lib/prisma";

const RE_EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const RE_ACHAR = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const dig = (s) => String(s || "").replace(/\D/g, "");

export const separarEmails = (s) => [...new Set(String(s || "").split(/[;,\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
export const juntarEmails = (l) => separarEmails((l || []).join(";")).join("; ") || null;

// valida formato e se o domínio recebe e-mail (registro MX; sem MX, aceita domínio com endereço A, como manda a RFC 5321)
const cacheDom = new Map();
let dnsOk = null, dnsOkEm = 0;
async function dnsFunciona() {   // sem DNS no servidor, não dá para reprovar domínio: confere só o formato
  if (dnsOk !== null && Date.now() - dnsOkEm < 10 * 60e3) return dnsOk;
  dnsOk = await Promise.race([dns.resolveMx("gmail.com").then((l) => l.length > 0, () => false), new Promise((r) => setTimeout(() => r(false), 5000))]);
  dnsOkEm = Date.now();
  return dnsOk;
}
async function dominioRecebe(dom) {
  if (cacheDom.has(dom)) return cacheDom.get(dom);
  if (!(await dnsFunciona())) return null;
  const comTempo = (p) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("tempo")), 5000))]);
  let ok;
  try { ok = (await comTempo(dns.resolveMx(dom))).length > 0; }
  catch (e) {
    if (!["ENOTFOUND", "ENODATA", "ENODOMAIN"].includes(e.code)) ok = null;   // DNS lento/fora: não barra o cadastro
    else { try { ok = (await comTempo(dns.resolve4(dom))).length > 0; } catch (e2) { ok = ["ENOTFOUND", "ENODATA", "ENODOMAIN"].includes(e2.code) ? false : null; } }
  }
  if (ok !== null) cacheDom.set(dom, ok);
  return ok;
}
export async function validarEmails(lista) {
  const erros = [];
  for (const e of separarEmails(Array.isArray(lista) ? lista.join(";") : lista)) {
    if (!RE_EMAIL.test(e)) { erros.push(`${e}: formato inválido`); continue; }
    const ok = await dominioRecebe(e.split("@")[1]);
    if (ok === false) erros.push(`${e}: o domínio "${e.split("@")[1]}" não existe ou não recebe e-mail`);
  }
  return erros;
}

// e-mails de NF do cliente; sem nenhum, procura outro e-mail no cadastro/pedido e grava no campo de NF
export async function emailsNfDoCliente({ doc, extras = [] }) {
  const d = dig(doc);
  const c = d ? await prisma.cliente.findFirst({ where: { OR: [{ cnpj: d }, { cnpj: { contains: d } }] } }).catch(() => null) : null;
  let l = separarEmails(c?.emailNf).filter((e) => RE_EMAIL.test(e));
  if (l.length) return { emails: l, cliente: c, copiado: false };
  const achados = [c?.obs, c?.telefones, c?.preposto, ...extras].flatMap((t) => String(t || "").match(RE_ACHAR) || []).map((e) => e.toLowerCase()).filter((e) => RE_EMAIL.test(e));
  l = [...new Set(achados)];
  if (l.length && c) await prisma.cliente.update({ where: { id: c.id }, data: { emailNf: juntarEmails(l) } }).catch(() => null);
  return { emails: l, cliente: c, copiado: l.length > 0 };
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const limpo = (s) => String(s || "").replace(/["\\/:*?<>|\r\n]+/g, " ").trim().slice(0, 80);

async function extrasDoPedido(numero) {
  if (!numero) return [];
  const pp = await prisma.pp.findFirst({ where: { numero: String(numero) }, select: { clienteContato: true, obs: true } }).catch(() => null);
  return [pp?.clienteContato, pp?.obs];
}

// v1284 — PDF de cada boleto gerado para a nota (um arquivo por boleto, com vencimento e valor no nome)
async function anexosBoletos(ids, pedidoNumero, chave) {
  let l = [...new Set((ids || []).map(Number).filter(Boolean))];
  if (!l.length && chave) {   // sem a lista: contas da nota no movimento fiscal que já têm boleto
    const fn = await prisma.fiscalNota.findFirst({ where: { OR: [{ chave }, { chaveRegistro: chave }] }, select: { parcelas: true } }).catch(() => null);
    l = [...new Set((Array.isArray(fn?.parcelas) ? fn.parcelas : []).map((p) => Number(p.tituloId)).filter(Boolean))];
  }
  if (!l.length) return [];
  const ts = await prisma.finTitulo.findMany({ where: { id: { in: l }, tipo: "RECEBER", nossoNumero: { not: null } }, select: { id: true, numeroDoc: true, vencimento: true, valor: true }, orderBy: { vencimento: "asc" } });
  const { boletosPdf } = await import("@/lib/boletos");
  const out = [];
  for (const t of ts) {
    try {
      const pdf = await boletosPdf([t.id]);
      const venc = t.vencimento ? new Date(t.vencimento).toISOString().slice(0, 10).split("-").reverse().join("-") : "";
      if (pdf) out.push({ filename: `${await (await import("@/lib/boletos")).nomeBoleto([t.id])}${venc ? ` VENC ${venc}` : ""}.pdf`, content: Buffer.from(pdf).toString("base64") });   // v1314
    } catch (e) { console.log("email/boleto:", e.message); }
  }
  return out;
}

// v1435 — e-mails da Meridian na identidade visual (lib/emailMeridian); NORT segue no modelo simples
async function corpo({ tipo, numero, emitente, cliente, valor, pedido, boletos = 0, empresa = "MERIDIAN" }) {
  if (empresa === "MERIDIAN") {
    const { emailMeridian } = await import("@/lib/emailMeridian");
    const anexo = ["o PDF (DANFE" + (tipo === "NFS-e" ? "SE" : "") + ")", "o arquivo XML", boletos ? (boletos === 1 ? "o boleto para pagamento" : `os ${boletos} boletos para pagamento`) : null].filter(Boolean);
    const corpoHtml = `<p style="margin:0 0 12px 0">Prezados${cliente ? `, <b>${esc(cliente)}</b>` : ""},</p>
<p style="margin:0 0 12px 0">Encaminhamos a <b>${tipo} nº ${esc(numero)}</b>${valor ? `, no valor de <b>${brl(valor)}</b>` : ""}${pedido ? `, referente ao pedido <b>${esc(pedido)}</b>` : ""}.</p>
<p style="margin:0">Seguem anexos ${anexo.length > 1 ? anexo.slice(0, -1).join(", ") + " e " + anexo[anexo.length - 1] : anexo[0]}.</p>`;
    return emailMeridian({ titulo: tipo === "NFS-e" ? "Nota fiscal de serviço" : "Nota fiscal eletrônica", corpoHtml });
  }
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2a37">
<p>Olá${cliente ? `, ${esc(cliente)}` : ""}.</p>
<p>Segue em anexo a <b>${tipo} nº ${esc(numero)}</b> emitida por <b>${esc(emitente)}</b>${valor ? `, no valor de <b>${brl(valor)}</b>` : ""}${pedido ? ` (pedido ${esc(pedido)})` : ""}, com o PDF e o XML${boletos ? ` e ${boletos === 1 ? "o boleto" : `os ${boletos} boletos`} para pagamento` : ""}.</p>
<p>Em caso de dúvida, basta responder este e-mail.</p>
<p style="color:#6b7280;font-size:12px">Mensagem automática do ERP ${esc(emitente)}.</p></div>`;
}

async function registrar(tabela, x, info) {
  await prisma[tabela].update({ where: { id: x.id }, data: { dados: { ...(x.dados && typeof x.dados === "object" ? x.dados : {}), envioEmail: info } } }).catch(() => null);
}

// NF-e autorizada em produção → DANFE + XML para o cliente
export async function enviarNfeAoCliente(id, { forcar = false, boletoIds = [] } = {}) {
  const x = await prisma.nfeEmissao.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || x.status !== "AUTORIZADA" || x.ambiente !== "PRODUCAO") return { ok: false, erro: "Só NF-e autorizada em produção." };
  if (x.dados?.envioEmail?.em && !x.dados.envioEmail.erro && !forcar) return { ok: true, jaEnviado: true };
  let { emails, copiado } = x.origem === "PEDIDO_ENTREGA" ? { emails: [], copiado: false } : await emailsNfDoCliente({ doc: x.destDoc, extras: await extrasDoPedido(x.pedidoNumero) });
  // v1366 — nota de envio (entrega com terceiros): vai para o destinatário da entrega e para o cliente que comprou (o da NF de venda)
  if (x.origem === "PEDIDO_ENTREGA") {
    const ped = x.pedidoNumero ? await prisma.pedidoVenda.findUnique({ where: { numero: x.pedidoNumero }, select: { cnpj: true, entregas: true } }) : null;
    const loc = Array.isArray(ped?.entregas) ? ped.entregas[Number(x.dados?.local)] : null;
    const dest = [...separarEmails(loc?.destinatario?.email), ...(await emailsNfDoCliente({ doc: x.destDoc })).emails];
    const comprador = ped?.cnpj ? (await emailsNfDoCliente({ doc: ped.cnpj, extras: await extrasDoPedido(x.pedidoNumero) })).emails : [];
    emails = [...new Set([...dest, ...comprador].map((e) => String(e).toLowerCase()).filter((e) => RE_EMAIL.test(e)))];
  }
  if (!emails.length) { await registrar("nfeEmissao", x, { em: new Date().toISOString(), para: [], erro: "Cliente sem e-mail cadastrado para NF." }); return { ok: false, erro: "Cliente sem e-mail cadastrado para NF." }; }
  try {
    const { enviarEmail } = await import("@/lib/email");
    const { pdfDanfe } = await import("@/lib/danfePdf");
    const xml = x.xmlProc || x.xml;
    const emitente = String((xml.match(/<emit>[\s\S]*?<xNome>([^<]*)</) || [])[1] || x.empresa);
    const nome = `${x.numero} - ${limpo(x.destNome)}`;
    const bol = await anexosBoletos(boletoIds, x.pedidoNumero, x.chave);
    const cc = (await import("@/lib/email")).EMAIL_EMPRESA[x.empresa] || null;   // v1285 — emissor em cópia
    await enviarEmail({ cc, responderPara: cc || undefined, para: emails, assunto: `NF-e ${x.numero} - ${emitente}`, html: await corpo({ empresa: x.empresa, tipo: "NF-e", numero: x.numero, emitente, cliente: x.destNome, valor: x.valor, pedido: x.pedidoNumero, boletos: bol.length }),
      anexos: [{ filename: `NF ${nome}.pdf`, content: Buffer.from(await pdfDanfe(xml)).toString("base64") }, { filename: `NFe ${nome}.xml`, content: Buffer.from(xml, "utf8").toString("base64") }, ...bol] });
    await registrar("nfeEmissao", x, { em: new Date().toISOString(), para: emails, copiado, boletos: bol.map((b) => b.filename) });
    return { ok: true, para: emails };
  } catch (e) {
    await registrar("nfeEmissao", x, { em: new Date().toISOString(), para: emails, erro: e.message });
    return { ok: false, erro: e.message };
  }
}

// NFS-e autorizada em produção → DANFSe + XML para o tomador
export async function enviarNfseAoCliente(id, { forcar = false, boletoIds = [] } = {}) {
  const x = await prisma.nfseEmissao.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || x.status !== "AUTORIZADA" || x.ambiente !== "PRODUCAO") return { ok: false, erro: "Só NFS-e autorizada em produção." };
  if (x.dados?.envioEmail?.em && !x.dados.envioEmail.erro && !forcar) return { ok: true, jaEnviado: true };
  const { emails, copiado } = await emailsNfDoCliente({ doc: x.tomadorDoc, extras: await extrasDoPedido(x.pedidoNumero) });
  if (!emails.length) { await registrar("nfseEmissao", x, { em: new Date().toISOString(), para: [], erro: "Cliente sem e-mail cadastrado para NF." }); return { ok: false, erro: "Cliente sem e-mail cadastrado para NF." }; }
  try {
    const { enviarEmail } = await import("@/lib/email");
    const { danfse } = await import("@/lib/nfseNacional");
    const d = await danfse(x.id);
    const xml = x.xmlNfse || x.xmlDps;
    const emitente = String((xml.match(/<emit>[\s\S]*?<xNome>([^<]*)</) || [])[1] || x.empresa);
    const valor = Number((xml.match(/<vServ>([^<]*)</) || [])[1]) || null;
    const nome = `${x.numero || x.nDps} - ${limpo(x.tomadorNome)}`;
    const anexos = [{ filename: `NFSe ${nome}.xml`, content: Buffer.from(xml, "utf8").toString("base64") }];
    if (d?.pdf) anexos.unshift({ filename: `NFS-e ${nome}.pdf`, content: Buffer.from(d.pdf).toString("base64") });
    const bol = await anexosBoletos(boletoIds, x.pedidoNumero, x.chaveAcesso);
    anexos.push(...bol);
    const cc = (await import("@/lib/email")).EMAIL_EMPRESA[x.empresa] || null;   // v1285 — emissor em cópia
    await enviarEmail({ cc, responderPara: cc || undefined, para: emails, assunto: `NFS-e ${x.numero || x.nDps} - ${emitente}`, html: await corpo({ empresa: x.empresa, tipo: "NFS-e", numero: x.numero || x.nDps, emitente, cliente: x.tomadorNome, valor, pedido: x.pedidoNumero, boletos: bol.length }), anexos });
    await registrar("nfseEmissao", x, { em: new Date().toISOString(), para: emails, copiado, boletos: bol.map((b) => b.filename) });
    return { ok: true, para: emails };
  } catch (e) {
    await registrar("nfseEmissao", x, { em: new Date().toISOString(), para: emails, erro: e.message });
    return { ok: false, erro: e.message };
  }
}

// v1377 — NF-e cancelada (produção): avisa o cliente (os mesmos e-mails que receberam a nota) com o XML do evento, emissor em cópia
export async function enviarCancelamentoNfe(id, { justificativa = "", procEvento = null } = {}) {
  const x = await prisma.nfeEmissao.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || x.ambiente !== "PRODUCAO") return { ok: false, erro: "Só NF-e de produção." };
  let emails = Array.isArray(x.dados?.envioEmail?.para) ? x.dados.envioEmail.para : [];
  if (!emails.length && x.origem !== "PEDIDO_ENTREGA") emails = (await emailsNfDoCliente({ doc: x.destDoc, extras: await extrasDoPedido(x.pedidoNumero) })).emails;
  const { enviarEmail, EMAIL_EMPRESA } = await import("@/lib/email");
  const cc = EMAIL_EMPRESA[x.empresa] || null;
  const xml = x.xmlProc || x.xml || "";
  const emitente = String((xml.match(/<emit>[\s\S]*?<xNome>([^<]*)</) || [])[1] || x.empresa);
  const para = emails.length ? emails : cc ? [cc] : [];
  if (!para.length) return { ok: false, erro: "Sem e-mail do cliente nem da empresa." };
  try {
    await enviarEmail({ cc: emails.length ? cc : null, responderPara: cc || undefined, para, assunto: `CANCELAMENTO da NF-e ${x.numero} - ${emitente}`,
      html: x.empresa === "MERIDIAN" ? await (await import("@/lib/emailMeridian")).emailMeridian({ titulo: "Cancelamento de nota fiscal", corpoHtml: `<p style="margin:0 0 12px 0">Prezados${x.destNome ? `, <b>${esc(x.destNome)}</b>` : ""},</p>
<p style="margin:0 0 12px 0">Informamos que a <b>NF-e nº ${esc(x.numero)}</b>${x.valor ? `, no valor de <b>${brl(x.valor)}</b>` : ""}${x.pedidoNumero ? `, referente ao pedido <b>${esc(x.pedidoNumero)}</b>` : ""}, foi <b>cancelada</b> junto à SEFAZ.${justificativa ? `<br>Motivo: ${esc(justificativa)}` : ""}</p>
<p style="margin:0">Por gentileza, desconsiderem a nota e os boletos que a acompanharam. Segue anexo o XML do evento de cancelamento.</p>` })
        : `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2a37">
<p>Olá${x.destNome ? `, ${esc(x.destNome)}` : ""}.</p>
<p>Informamos que a <b>NF-e nº ${esc(x.numero)}</b> emitida por <b>${esc(emitente)}</b>${x.valor ? `, no valor de <b>${brl(x.valor)}</b>` : ""}${x.pedidoNumero ? ` (pedido ${esc(x.pedidoNumero)})` : ""}, foi <b>CANCELADA</b> na SEFAZ.${justificativa ? `<br>Motivo: ${esc(justificativa)}` : ""}</p>
<p>Desconsidere a nota e os boletos que a acompanharam. Segue em anexo o XML do evento de cancelamento.</p>
<p>Em caso de dúvida, basta responder este e-mail.</p>
<p style="color:#6b7280;font-size:12px">Mensagem automática do ERP ${esc(emitente)}.</p></div>`,
      anexos: procEvento ? [{ filename: `Cancelamento NFe ${x.numero} - ${limpo(x.destNome)}.xml`, content: Buffer.from(procEvento, "utf8").toString("base64") }] : [] });
    await registrar("nfeEmissao", x, { ...(x.dados?.envioEmail || {}), cancelamento: { em: new Date().toISOString(), para } });
    return { ok: true, para };
  } catch (e) { return { ok: false, erro: e.message }; }
}
