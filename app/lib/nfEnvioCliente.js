// v1283 — NF emitida → e-mail do cliente (campo "E-mail p/ NFs e Boletos" = Cliente.emailNf, vários separados por "; ").
//   Sem e-mail de NF no cadastro: usa o e-mail que estiver em outro lugar do cadastro (obs., telefones, contato) ou no
//   lançamento do pedido, e grava esse e-mail no campo de NF (fica cadastrado para as próximas).
//   NF-e: DANFE em PDF + XML. NFS-e: DANFSe em PDF + XML. Só produção e autorizada. Uma vez por nota (dados.envioEmail).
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

function corpo({ tipo, numero, emitente, cliente, valor, pedido }) {
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2a37">
<p>Olá${cliente ? `, ${esc(cliente)}` : ""}.</p>
<p>Segue em anexo a <b>${tipo} nº ${esc(numero)}</b> emitida por <b>${esc(emitente)}</b>${valor ? `, no valor de <b>${brl(valor)}</b>` : ""}${pedido ? ` (pedido ${esc(pedido)})` : ""}, com o PDF e o XML.</p>
<p>Em caso de dúvida, basta responder este e-mail.</p>
<p style="color:#6b7280;font-size:12px">Mensagem automática do ERP ${esc(emitente)}.</p></div>`;
}

async function registrar(tabela, x, info) {
  await prisma[tabela].update({ where: { id: x.id }, data: { dados: { ...(x.dados && typeof x.dados === "object" ? x.dados : {}), envioEmail: info } } }).catch(() => null);
}

// NF-e autorizada em produção → DANFE + XML para o cliente
export async function enviarNfeAoCliente(id, { forcar = false } = {}) {
  const x = await prisma.nfeEmissao.findUnique({ where: { id: Number(id) || 0 } });
  if (!x || x.status !== "AUTORIZADA" || x.ambiente !== "PRODUCAO") return { ok: false, erro: "Só NF-e autorizada em produção." };
  if (x.dados?.envioEmail?.em && !x.dados.envioEmail.erro && !forcar) return { ok: true, jaEnviado: true };
  const { emails, copiado } = await emailsNfDoCliente({ doc: x.destDoc, extras: await extrasDoPedido(x.pedidoNumero) });
  if (!emails.length) { await registrar("nfeEmissao", x, { em: new Date().toISOString(), para: [], erro: "Cliente sem e-mail cadastrado para NF." }); return { ok: false, erro: "Cliente sem e-mail cadastrado para NF." }; }
  try {
    const { enviarEmail } = await import("@/lib/email");
    const { pdfDanfe } = await import("@/lib/danfePdf");
    const xml = x.xmlProc || x.xml;
    const emitente = String((xml.match(/<emit>[\s\S]*?<xNome>([^<]*)</) || [])[1] || x.empresa);
    const nome = `${x.numero} - ${limpo(x.destNome)}`;
    await enviarEmail({ para: emails, assunto: `NF-e ${x.numero} - ${emitente}`, html: corpo({ tipo: "NF-e", numero: x.numero, emitente, cliente: x.destNome, valor: x.valor, pedido: x.pedidoNumero }),
      anexos: [{ filename: `DANFE ${nome}.pdf`, content: Buffer.from(await pdfDanfe(xml)).toString("base64") }, { filename: `NFe ${nome}.xml`, content: Buffer.from(xml, "utf8").toString("base64") }] });
    await registrar("nfeEmissao", x, { em: new Date().toISOString(), para: emails, copiado });
    return { ok: true, para: emails };
  } catch (e) {
    await registrar("nfeEmissao", x, { em: new Date().toISOString(), para: emails, erro: e.message });
    return { ok: false, erro: e.message };
  }
}

// NFS-e autorizada em produção → DANFSe + XML para o tomador
export async function enviarNfseAoCliente(id, { forcar = false } = {}) {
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
    if (d?.pdf) anexos.unshift({ filename: `DANFSe ${nome}.pdf`, content: Buffer.from(d.pdf).toString("base64") });
    await enviarEmail({ para: emails, assunto: `NFS-e ${x.numero || x.nDps} - ${emitente}`, html: corpo({ tipo: "NFS-e", numero: x.numero || x.nDps, emitente, cliente: x.tomadorNome, valor, pedido: x.pedidoNumero }), anexos });
    await registrar("nfseEmissao", x, { em: new Date().toISOString(), para: emails, copiado });
    return { ok: true, para: emails };
  } catch (e) {
    await registrar("nfseEmissao", x, { em: new Date().toISOString(), para: emails, erro: e.message });
    return { ok: false, erro: e.message };
  }
}
