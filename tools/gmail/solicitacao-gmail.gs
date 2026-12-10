/**
 * ERP Meridian — e-mails do Gmail viram tarefas no ERP (v873)
 *
 *  · etiqueta "Pedidos a Lançar"      → tarefa "LANÇAR PEDIDO" do Leandro
 *  · etiqueta "Fatura/nota a lançar"  → tarefa "LANÇAR FATURA/NOTA" da Brenda
 *  · etiqueta "NFs a lançar" (v969)   → os XML/PDF entram DIRETO no movimento fiscal e as contas são lançadas;
 *                                       o que precisar de conferência vira a tarefa "CONFERIR NF" da Brenda
 *
 * A cada 5 minutos o script olha cada etiqueta, manda para o ERP o que ainda não foi enviado
 * (assunto, remetente, texto e TODOS os anexos) e põe a etiqueta "feito" na conversa.
 * v1372 — RESPOSTA nova numa conversa já enviada (pedidos e faturas): o texto entra na mesma tarefa
 *         (ou numa nova, se ela já foi concluída) e os anexos da resposta vão junto.
 * v1534 — "Fatura/nota a lançar" com XML/PDF: importa a NF como a etiqueta de NFs (contas, PDF junto da nota da SEFAZ, tarefa de estoque).
 * v1533 — e-mail só em HTML (ex.: fatura com link, sem anexo): o e-mail inteiro vai como arquivo .html na tarefa.
 * As suas etiquetas continuam como estão. O que já estava na etiqueta quando ela foi ligada fica de fora.
 */
const ERP_URL = "https://erp.meridianpro.com.br/api/ext/solicitacao";
const TOKEN = "COLE_AQUI_O_TOKEN";                       // Dados › Integrações no ERP (X-Api-Key)
const PARTE = 8 * 1024 * 1024;

// origem: nome exato da etiqueta OU um padrão (/.../i) para achar pelo nome · feito: o script cria se não existir
const FLUXOS = [
  { tipo: "PEDIDO", origem: "1. Pedidos/Pedidos a Lançar", feito: "1. Pedidos/Enviado ao ERP" },
  { tipo: "FATURA", origem: /fatura\/nota a lan[çc]ar/i, feito: "Enviado ao ERP/Faturas e notas" },
  { tipo: "NF", origem: /(^|\/)nfs? a lan[çc]ar$/i, feito: "Enviado ao ERP/NFs lançadas" },   // v969
];

function acharEtiqueta(origem) {
  if (typeof origem === "string") return GmailApp.getUserLabelByName(origem);
  return GmailApp.getUserLabels().find((l) => origem.test(l.getName())) || null;
}

function enviarSolicitacoes() {
  const props = PropertiesService.getScriptProperties();
  for (const f of FLUXOS) {
    const origem = acharEtiqueta(f.origem);
    if (!origem) { console.log("Etiqueta não encontrada: " + f.origem); continue; }
    if (!props.getProperty("instalado:" + f.tipo)) { ignorarExistentes(f, origem); continue; }   // etiqueta nova: só guarda o que já tem
    const feito = GmailApp.getUserLabelByName(f.feito) || GmailApp.createLabel(f.feito);
    for (const th of origem.getThreads(0, 50)) {
      if (props.getProperty("ign:" + th.getId())) continue;   // já estava na etiqueta quando ela foi ligada
      try {
        if (th.getLabels().some((l) => l.getName() === f.feito)) { if (f.tipo !== "NF") enviarRespostas(th, f.tipo); continue; }   // v1372
        enviarConversa(th, f.tipo); th.addLabel(feito);
        if (f.tipo !== "NF") th.getMessages().forEach((m) => props.setProperty("msg:" + m.getId(), "1"));
      }
      catch (e) { console.log("Falhou (" + f.tipo + "): " + th.getFirstMessageSubject() + " — " + e.message); }
    }
  }
}

// v969 — NFs: sobe os anexos e pede ao ERP para lançar no movimento fiscal (um pedido por conversa)
function enviarNfs(th) {
  const msgs = th.getMessages();
  const ult = msgs[msgs.length - 1];
  const arquivos = [], vistos = {};
  for (const m of msgs) {
    for (const a of m.getAttachments({ includeInlineImages: false })) {
      const nome = a.getName(), bytes = a.getBytes(), mime = a.getContentType();
      if (!/\.(xml|pdf)$/i.test(nome) && !/xml|pdf/i.test(mime)) continue;
      const chave = nome + "|" + bytes.length;
      if (vistos[chave]) continue; vistos[chave] = true;
      if (bytes.length <= PARTE) { arquivos.push({ nome, mime, conteudo: Utilities.base64Encode(bytes) }); continue; }
      const ini = chamar({ acao: "iniciar", nome, mime, tamanho: bytes.length });
      let off = 0;
      while (off < bytes.length) { const p = chamar({ acao: "parte", token: ini.token, off, conteudo: Utilities.base64Encode(bytes.slice(off, off + PARTE)) }); off = p.recebido; }
      arquivos.push({ nome, mime, token: ini.token });
    }
  }
  const r = chamar({ acao: "nf", idEmail: th.getId(), de: ult.getFrom(), assunto: ult.getSubject(),
    data: Utilities.formatDate(ult.getDate(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm"), solicitante: Session.getActiveUser().getEmail(), arquivos });
  console.log(th.getFirstMessageSubject() + " → " + (r.resultados || []).map((x) => "NF " + x.numero + " " + x.situacao).join(", ") +
    ((r.pendentes || []).length ? " · para conferir: " + r.pendentes.map((x) => "NF " + x.numero).join(", ") : ""));
}

function enviarConversa(th, tipo) {
  if (tipo === "NF") return enviarNfs(th);
  const msgs = th.getMessages();
  // v1534 — fatura/nota com XML ou PDF anexo: a NF é importada no movimento fiscal (contas lançadas; se a SEFAZ já trouxe, só completa o PDF)
  //         e a NF de compra gera a tarefa de sincronização do estoque. Sem XML/PDF, segue como antes (tarefa LANÇAR FATURA/NOTA).
  if (tipo === "FATURA" && msgs.some((m) => m.getAttachments({ includeInlineImages: false }).some((a) => /\.(xml|pdf)$/i.test(a.getName()) || /xml|pdf/i.test(a.getContentType())))) return enviarNfs(th);
  const ult = msgs[msgs.length - 1];
  const r = chamar({ acao: "criar", tipo, idEmail: th.getId(), de: ult.getFrom(), assunto: ult.getSubject(),
    data: Utilities.formatDate(ult.getDate(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm"),
    corpo: ult.getPlainBody(), solicitante: Session.getActiveUser().getEmail(),
    html: ult.getBody().slice(0, 1500000), semAnexos: !msgs.some((m) => m.getAttachments({ includeInlineImages: false }).length) });
  const vistos = {};
  for (const m of msgs) {
    for (const a of m.getAttachments({ includeInlineImages: false })) {
      const nome = a.getName(), bytes = a.getBytes();
      const chave = nome + "|" + bytes.length;
      if (vistos[chave]) continue; vistos[chave] = true;
      const mime = a.getContentType();
      if (bytes.length <= PARTE) { chamar({ acao: "anexar", tarefaId: r.tarefaId, nome, mime, conteudo: Utilities.base64Encode(bytes) }); continue; }
      const ini = chamar({ acao: "iniciar", nome, mime, tamanho: bytes.length });
      let off = 0;
      while (off < bytes.length) {
        const p = chamar({ acao: "parte", token: ini.token, off, conteudo: Utilities.base64Encode(bytes.slice(off, off + PARTE)) });
        off = p.recebido;
      }
      chamar({ acao: "anexar", tarefaId: r.tarefaId, nome, mime, token: ini.token });
    }
  }
}

// v1372 — mensagens novas de uma conversa já enviada: texto na tarefa + anexos (o ERP ignora as que já foram com a tarefa)
function enviarRespostas(th, tipo) {
  const props = PropertiesService.getScriptProperties();
  for (const m of th.getMessages()) {
    if (props.getProperty("msg:" + m.getId())) continue;
    const r = chamar({ acao: "complemento", tipo, idEmail: th.getId(), msgId: m.getId(), de: m.getFrom(), assunto: m.getSubject(),
      data: Utilities.formatDate(m.getDate(), "America/Sao_Paulo", "dd/MM/yyyy HH:mm"), dataIso: m.getDate().toISOString(),
      corpo: m.getPlainBody(), solicitante: Session.getActiveUser().getEmail(),
      html: m.getBody().slice(0, 1500000), semAnexos: !m.getAttachments({ includeInlineImages: false }).length });
    if (!r.pular && !r.ja) enviarAnexos(m, r.tarefaId);
    props.setProperty("msg:" + m.getId(), "1");
    if (!r.pular && !r.ja) console.log(th.getFirstMessageSubject() + " → resposta de " + m.getFrom() + " na tarefa " + r.tarefaId);
  }
}
function enviarAnexos(m, tarefaId) {
  for (const a of m.getAttachments({ includeInlineImages: false })) {
    const nome = a.getName(), bytes = a.getBytes(), mime = a.getContentType();
    if (bytes.length <= PARTE) { chamar({ acao: "anexar", tarefaId, nome, mime, conteudo: Utilities.base64Encode(bytes) }); continue; }
    const ini = chamar({ acao: "iniciar", nome, mime, tamanho: bytes.length });
    let off = 0;
    while (off < bytes.length) { const p = chamar({ acao: "parte", token: ini.token, off, conteudo: Utilities.base64Encode(bytes.slice(off, off + PARTE)) }); off = p.recebido; }
    chamar({ acao: "anexar", tarefaId, nome, mime, token: ini.token });
  }
}

function chamar(corpo) {
  const resp = UrlFetchApp.fetch(ERP_URL, { method: "post", contentType: "application/json", headers: { "X-Api-Key": TOKEN },
    payload: JSON.stringify(corpo), muteHttpExceptions: true });
  const j = JSON.parse(resp.getContentText() || "{}");
  if (resp.getResponseCode() >= 300) throw new Error(j.error || ("HTTP " + resp.getResponseCode()));
  return j;
}

// guarda as conversas que já estão na etiqueta (já lançadas) para nunca enviar
function ignorarExistentes(f, origem) {
  const props = PropertiesService.getScriptProperties();
  let n = 0, inicio = 0, lote;
  do { lote = origem.getThreads(inicio, 100); lote.forEach((th) => { props.setProperty("ign:" + th.getId(), "1"); n++; }); inicio += 100; } while (lote.length === 100);
  props.setProperty("instalado:" + f.tipo, new Date().toISOString());
  console.log(origem.getName() + ": " + n + " conversa(s) que já estavam na etiqueta ficaram de fora. Daqui em diante, só as novas vão para o ERP.");
}

/** Rode UMA vez (ou de novo depois de colar uma versão nova): liga a verificação a cada 5 minutos.
 *  Etiqueta que já estava ligada não muda; etiqueta nova guarda o que já tem e só envia o que entrar depois. */
function instalar() {
  const props = PropertiesService.getScriptProperties();
  if (props.getKeys().some((k) => k.startsWith("ign:")) && !props.getProperty("instalado:PEDIDO"))
    props.setProperty("instalado:PEDIDO", new Date().toISOString());   // instalação da versão anterior (só pedidos): mantém
  for (const f of FLUXOS) {
    if (props.getProperty("instalado:" + f.tipo)) { console.log(f.tipo + ": já estava ligada."); continue; }
    const origem = acharEtiqueta(f.origem);
    if (!origem) { console.log("Etiqueta não encontrada: " + f.origem + " — confira o nome em FLUXOS."); continue; }
    ignorarExistentes(f, origem);
  }
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("enviarSolicitacoes").timeBased().everyMinutes(5).create();
}
