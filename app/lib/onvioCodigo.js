// v1742 — código de verificação do Onvio lido do e-mail da Meridian (contato@), por um script do Google que roda dentro da própria conta.
//   O ERP não guarda senha de e-mail. O script pergunta a cada minuto se há login esperando código; só então procura a mensagem de
//   access.info@thomsonreuters.com e manda APENAS os 6 dígitos. Token próprio: não serve para mais nada no ERP.
import crypto from "crypto";
import { lerCfg, gravarCfg, cifrar, decifrar } from "@/lib/onvio";

const VALE = 10 * 60e3;   // o código do portal vence em poucos minutos
export async function tokenCodigo() {
  const c = await lerCfg();
  if (c.tokenCodigo) { try { return decifrar(c.tokenCodigo); } catch { /* chave do servidor mudou: gera outro */ } }
  const t = `onv_${crypto.randomBytes(24).toString("base64url")}`;
  await gravarCfg({ tokenCodigo: cifrar(t) });
  return t;
}
export async function tokenConfere(t) {
  const c = await lerCfg(); if (!c.tokenCodigo || !t) return false;
  let s; try { s = decifrar(c.tokenCodigo); } catch { return false; }
  const a = Buffer.from(String(t)), b = Buffer.from(s);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const pontoAtivo = (c, agora = Date.now()) => !!c.emailVistoEm && agora - Date.parse(c.emailVistoEm) < 10 * 60e3;
export const esperando = (c, agora = Date.now()) => c.situacao === "CODIGO" && !!c.pendente && !!c.pendenteEm && agora - Date.parse(c.pendenteEm) < VALE;

export async function perguntar() {
  const c = await lerCfg();
  if (!c.emailVistoEm || Date.now() - Date.parse(c.emailVistoEm) > 4 * 60e3) await gravarCfg({ emailVistoEm: new Date().toISOString() });
  // o e-mail sai alguns segundos antes de o ERP registrar o pedido
  return esperando(c) ? { esperando: true, desde: new Date(Date.parse(c.pendenteEm) - 60e3).toISOString() } : { esperando: false };
}
export async function receber(codigo) {
  const n = String(codigo || "").trim();
  if (!/^\d{6}$/.test(n)) return { ok: false, error: "código inválido" };
  if (!esperando(await lerCfg())) return { ok: false, error: "nenhum login esperando código" };
  const { sincronizarPortal } = await import("@/lib/guiasPortal");
  sincronizarPortal({ codigo: n, automatico: true }).catch((e) => console.error("[v1742] código do e-mail:", e.message));   // a leitura segue no servidor
  return { ok: true };
}

export const SCRIPT = `/**
 * ERP Meridian — código de verificação do portal da contabilidade (Onvio) · v1742
 * Instale na conta contato@meridianpro.com.br, num projeto NOVO do Apps Script (não mexa no script de pedidos/NFs).
 * A cada minuto pergunta ao ERP se há login esperando código. Só então procura a mensagem da Thomson Reuters
 * e envia os 6 dígitos. Nenhum outro e-mail é lido ou enviado.
 */
const ERP = "https://erp.meridianpro.com.br/api/ext/onvio-codigo";
const TOKEN = "COLE_AQUI_O_TOKEN";
const REMETENTE = "access.info@thomsonreuters.com";

function chamar(corpo) {
  const r = UrlFetchApp.fetch(ERP, { method: "post", contentType: "application/json", headers: { "X-Api-Key": TOKEN }, payload: JSON.stringify(corpo), muteHttpExceptions: true });
  if (r.getResponseCode() >= 300) throw new Error("ERP respondeu " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}
function verificarCodigo() {
  const p = chamar({ acao: "perguntar" });
  if (!p.esperando) return;
  const props = PropertiesService.getScriptProperties(), desde = new Date(p.desde), usado = props.getProperty("ultima");
  for (let i = 0; i < 4; i++) {   // a mensagem pode demorar alguns segundos
    let melhor = null;
    GmailApp.search("from:" + REMETENTE + " newer_than:1d", 0, 10).forEach((th) => th.getMessages().forEach((m) => {
      if (m.getFrom().toLowerCase().indexOf(REMETENTE) < 0 || m.getDate() < desde || m.getId() === usado) return;
      if (!melhor || m.getDate() > melhor.getDate()) melhor = m;
    }));
    if (melhor) {
      const texto = melhor.getPlainBody() || melhor.getBody().replace(/<[^>]+>/g, " ");
      const c = texto.match(/Portal do Cliente:[^0-9]{0,200}([0-9]{6})(?![0-9])/i);
      if (!c) { console.log("Mensagem encontrada, mas sem código no formato esperado."); return; }
      props.setProperty("ultima", melhor.getId());
      const r = chamar({ acao: "codigo", codigo: c[1] });
      console.log(r.ok ? "Código enviado ao ERP." : "O ERP não aceitou: " + r.error);
      return;
    }
    Utilities.sleep(10000);
  }
}
/** Rode UMA vez para ligar. */
function instalar() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("verificarCodigo").timeBased().everyMinutes(1).create();
  verificarCodigo();
  console.log("Ligado: o ERP já reconheceu esta conta.");
}
/** Rode para desligar. */
function desinstalar() { ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t)); }
`;
