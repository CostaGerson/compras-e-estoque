// v872 — Gmail → solicitação de lançamento de pedido (script do Google na conta do Gmail, etiqueta "Pedidos a Lançar")
// Autenticação: cabeçalho X-Api-Key (o mesmo token das integrações — Dados › Integrações).
//   POST { acao: "criar", tipo?, idEmail, de, assunto, data, corpo, solicitante }  → { tarefaId, ja }   (um e-mail = uma tarefa; repetir não duplica)
//        tipo PEDIDO (padrão) → "LANÇAR PEDIDO" para o Leandro · v873 tipo FATURA → "LANÇAR FATURA/NOTA" para a Brenda (etiqueta "Fatura/nota a lançar")
//   POST { acao: "iniciar", nome, mime, tamanho }                            → { token, parte }  (arquivo grande, em partes)
//   POST { acao: "parte", token, off, conteudo }                             → { recebido, completo }   (conteudo em base64, até 8 MB)
//   POST { acao: "anexar", tarefaId, nome, mime, conteudo | token }          → { ok, id }
//   v969 POST { acao: "nf", idEmail, de, assunto, data, solicitante, arquivos: [{ nome, mime, conteudo | token }] }
//        → etiqueta "NFs a lançar": XML/PDF entram direto no movimento fiscal (lib/nfEmail.js) · { resultados, pendentes, tarefaId }
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
import { prisma } from "@/lib/prisma";
import { tokenExterno } from "@/lib/compras";
import { iniciar, parte, lerMeta, PARTE } from "@/lib/arquivos";
import { criar } from "@/lib/tarefas";
import { setorTarefaDe } from "@/lib/acesso";

const semAc = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
const nomeU = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

// v1533 — sugestão #131: e-mail só em HTML (fatura com link, sem anexo) — o texto vem do HTML e o e-mail inteiro vai anexado como .html
const SO_HTML = /somente dispon[ií]vel em HTML|only available in HTML/i;
const htmlTexto = (h) => String(h || "").replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
  .replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, u, t) => `${t.replace(/<[^>]+>/g, "").trim()} (${u})`).replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
const corpoDe = (b) => { const c = String(b.corpo || "").trim(); return (!c || SO_HTML.test(c)) && b.html ? htmlTexto(b.html) : c; };
async function anexarHtml(tarefaId, b) {
  if (!b.html || !b.semAnexos) return;
  const nome = `e-mail ${String(b.assunto || "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 80) || "sem assunto"}.html`;
  if (await prisma.tarefaArquivo.findFirst({ where: { tarefaId, nome }, select: { id: true } })) return;
  const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${String(b.assunto || "").replace(/</g, "&lt;")}</title></head><body>${String(b.html)}</body></html>`;
  const b64 = Buffer.from(doc, "utf8").toString("base64");
  const { paraDisco, LIM_TAREFA } = await import("@/lib/arquivos");
  const conteudo = await paraDisco(b64, { nome, mime: "text/html", quem: "E-MAIL", limite: LIM_TAREFA });
  await prisma.tarefaArquivo.create({ data: { tarefaId, nome, mime: "text/html", tamanho: Buffer.byteLength(doc), conteudo, criadoPorNome: "E-MAIL" } });
}

export async function POST(req) {
  const tk = req.headers.get("x-api-key") || "";
  if (!tk || tk !== (await tokenExterno())) return Response.json({ error: "Token inválido." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  try {
    if (b.acao === "criar") {
      const id = String(b.idEmail || "").trim();
      if (!id) return Response.json({ error: "idEmail?" }, { status: 400 });
      const fatura = b.tipo === "FATURA";   // v873
      const chave = `gmail-solicitacao:${fatura ? "FATURA:" : ""}${id}`.slice(0, 190);
      const ja = await prisma.finConfig.findUnique({ where: { chave } });
      if (ja && (await prisma.tarefa.findUnique({ where: { id: Number(ja.valor) || 0 }, select: { id: true } }))) return Response.json({ tarefaId: Number(ja.valor), ja: true });
      const us = await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true, email: true, setor: true, isMaster: true, diretoria: true } });
      const leandro = fatura ? us.find((u) => semAc(u.nome).startsWith("BRENDA"))
        : us.find((u) => semAc(u.nome).startsWith("LEANDRO") && u.setor === "PCP") || us.find((u) => semAc(u.nome).startsWith("LEANDRO"));
      if (!leandro) return Response.json({ error: `${fatura ? "Brenda" : "Leandro"} não encontrado(a) no cadastro de usuários.` }, { status: 400 });
      const em = String(b.solicitante || "").toLowerCase().trim();
      const quem = (em && us.find((u) => String(u.email || "").toLowerCase().trim() === em)) || us.find((u) => u.isMaster) || leandro;
      const assunto = String(b.assunto || "(sem assunto)").replace(/^\s*((ENC|FWD?|RES|RE)\s*:\s*)+/i, "").trim();
      const descricao = [`E-MAIL de ${b.de || "—"}${b.data ? ` · ${b.data}` : ""}`, `Assunto: ${b.assunto || "—"}`, "", corpoDe(b).slice(0, 6000)].join("\n");
      const r = await criar({ titulo: `${fatura ? "LANÇAR FATURA/NOTA" : "LANÇAR PEDIDO"} · solicitado por ${nomeU(quem)} · e-mail: ${assunto}`.slice(0, 200), descricao,
        setor: setorTarefaDe(leandro), responsavelId: leandro.id, prazo: hojeSP(), tipo: "PADRAO" }, quem);
      if (r.error) return Response.json({ error: r.error }, { status: 400 });
      await prisma.finConfig.upsert({ where: { chave }, create: { chave, valor: String(r.tarefa.id) }, update: { valor: String(r.tarefa.id) } });
      await anexarHtml(r.tarefa.id, b).catch((e) => console.log("solicitacao/html:", e.message));
      return Response.json({ tarefaId: r.tarefa.id, ja: false });
    }
    // v1372 — resposta nova numa conversa já enviada: texto vai para a tarefa (ou nova tarefa, se já concluída) e os anexos dela seguem com "anexar"
    //   POST { acao: "complemento", tipo?, idEmail, msgId, de, assunto, data, dataIso, corpo, solicitante } → { tarefaId, pular? }
    if (b.acao === "complemento") {
      const id = String(b.idEmail || "").trim(), mid = String(b.msgId || "").trim();
      if (!id || !mid) return Response.json({ error: "idEmail/msgId?" }, { status: 400 });
      const fatura = b.tipo === "FATURA";
      const chave = `gmail-solicitacao:${fatura ? "FATURA:" : ""}${id}`.slice(0, 190), chaveM = `gmail-msg:${mid}`.slice(0, 190);
      const feito = await prisma.finConfig.findUnique({ where: { chave: chaveM } });
      if (feito) return Response.json({ tarefaId: Number(feito.valor), ja: true });
      const ref = await prisma.finConfig.findUnique({ where: { chave } });
      const t = ref ? await prisma.tarefa.findUnique({ where: { id: Number(ref.valor) || 0 }, select: { id: true, descricao: true, status: true, createdAt: true, excluidaEm: true, responsavelId: true, setor: true, titulo: true } }) : null;
      const quando = b.dataIso ? new Date(b.dataIso) : null;
      // mensagem que já existia quando a tarefa nasceu: já foi junto (texto citado e anexos) — não repete
      if (t && quando && !isNaN(quando) && quando <= t.createdAt) { await prisma.finConfig.create({ data: { chave: chaveM, valor: String(t.id) } }).catch(() => null); return Response.json({ tarefaId: t.id, pular: true }); }
      const bloco = [`——— RESPOSTA NO E-MAIL · ${b.de || "—"}${b.data ? ` · ${b.data}` : ""} ———`, corpoDe(b).slice(0, 6000)].join("\n");
      let tarefaId;
      if (t && !t.excluidaEm && t.status !== "CONCLUIDA" && t.status !== "CANCELADA") {
        await prisma.tarefa.update({ where: { id: t.id }, data: { descricao: `${t.descricao || ""}\n\n${bloco}`.slice(0, 60000) } });
        tarefaId = t.id;
      } else {
        // tarefa concluída/excluída (ou nunca criada): nova tarefa para o Leandro com a resposta
        const us = await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true, email: true, setor: true, isMaster: true, diretoria: true } });
        const resp = fatura ? us.find((u) => semAc(u.nome).startsWith("BRENDA")) : us.find((u) => semAc(u.nome).startsWith("LEANDRO") && u.setor === "PCP") || us.find((u) => semAc(u.nome).startsWith("LEANDRO"));
        if (!resp) return Response.json({ error: "Responsável não encontrado." }, { status: 400 });
        const em = String(b.solicitante || "").toLowerCase().trim();
        const quem = (em && us.find((u) => String(u.email || "").toLowerCase().trim() === em)) || us.find((u) => u.isMaster) || resp;
        const assunto = String(b.assunto || "(sem assunto)").replace(/^\s*((ENC|FWD?|RES|RE)\s*:\s*)+/i, "").trim();
        const r = await criar({ titulo: `${fatura ? "LANÇAR FATURA/NOTA" : "LANÇAR PEDIDO"} · ${t ? "nova resposta" : `solicitado por ${nomeU(quem)}`} · e-mail: ${assunto}`.slice(0, 200),
          descricao: [`E-MAIL de ${b.de || "—"}${b.data ? ` · ${b.data}` : ""}`, `Assunto: ${b.assunto || "—"}`, t ? `(continuação da demanda #${t.id})` : "", "", corpoDe(b).slice(0, 6000)].filter((x, i) => x || i === 3).join("\n"),
          setor: setorTarefaDe(resp), responsavelId: resp.id, prazo: hojeSP(), tipo: "PADRAO" }, quem);
        if (r.error) return Response.json({ error: r.error }, { status: 400 });
        tarefaId = r.tarefa.id;
        await prisma.finConfig.upsert({ where: { chave }, create: { chave, valor: String(tarefaId) }, update: { valor: String(tarefaId) } });
      }
      await anexarHtml(tarefaId, b).catch((e) => console.log("solicitacao/html:", e.message));
      await prisma.finConfig.create({ data: { chave: chaveM, valor: String(tarefaId) } }).catch(() => null);
      return Response.json({ tarefaId });
    }
    if (b.acao === "nf") { const { nfDoEmail } = await import("@/lib/nfEmail"); const r = await nfDoEmail(b); return Response.json(r, { status: r.error ? 400 : 200 }); }   // v969
    if (b.acao === "iniciar") return Response.json({ token: await iniciar({ nome: b.nome, mime: b.mime, tamanho: b.tamanho, quem: "GMAIL" }), parte: PARTE });
    if (b.acao === "parte") return Response.json(await parte(b.token, Number(b.off) || 0, Buffer.from(String(b.conteudo || ""), "base64")));
    if (b.acao === "anexar") {
      const t = await prisma.tarefa.findUnique({ where: { id: Number(b.tarefaId) || 0 }, select: { id: true, responsavelNome: true } });
      if (!t) return Response.json({ error: "Tarefa não encontrada." }, { status: 404 });
      const nome = String(b.nome || "arquivo").slice(0, 250);
      if (await prisma.tarefaArquivo.findFirst({ where: { tarefaId: t.id, nome }, select: { id: true } })) return Response.json({ ok: true, ja: true });   // reenvio não duplica
      let conteudo, tamanho;
      if (b.token) { const m = await lerMeta(b.token); if (!m?.completo) return Response.json({ error: "Arquivo incompleto." }, { status: 400 }); conteudo = `arq:${b.token}`; tamanho = m.tamanho; }
      else { conteudo = String(b.conteudo || ""); tamanho = Math.floor(conteudo.length * 3 / 4); const { paraDisco, LIM_TAREFA } = await import("@/lib/arquivos"); conteudo = await paraDisco(conteudo, { nome, mime: b.mime, quem: "E-MAIL", limite: LIM_TAREFA }); }   // v1038
      const a = await prisma.tarefaArquivo.create({ data: { tarefaId: t.id, nome, mime: b.mime || null, tamanho, conteudo, criadoPorNome: "E-MAIL" } });
      return Response.json({ ok: true, id: a.id });
    }
    return Response.json({ error: "Ação inválida." }, { status: 400 });
  } catch (e) { console.log("ext/solicitacao:", e.message); return Response.json({ error: e.message }, { status: 500 }); }
}
