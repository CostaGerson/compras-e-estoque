// v1196 — cobrança Bradesco pelo ERP: instruções do boleto, remessa e impressão
export const dynamic = "force-dynamic";
import { usuarioSoMaster, soMaster } from "@/lib/fin";
import { nomeU } from "@/lib/finTitulos";
import { painelCobranca, solicitar, cancelarInstrucao, gerarRemessaPendentes, arquivoRemessa, boletosHtml, salvarConfig, boletosPdf, listaRemessa } from "@/lib/boletos";

export async function GET(req) {
  const sp = new URL(req.url).searchParams;
  const u = await usuarioSoMaster(sp.get("u"), "contasReceber");
  if (!u) return soMaster();
  if (sp.get("remessa")) {
    const r = await arquivoRemessa(sp.get("remessa"));
    if (!r) return Response.json({ error: "Remessa não encontrada." }, { status: 404 });
    return new Response(Buffer.from(r.conteudo, "latin1"), { headers: { "Content-Type": "text/plain; charset=iso-8859-1", "Content-Disposition": `attachment; filename="${r.arquivo}"` } });
  }
  if (sp.get("boletosPdf")) {   // v1275 — boletos em PDF (download)
    const pdf = await boletosPdf(sp.get("boletosPdf").split(","));
    if (!pdf) return new Response("Nenhuma das contas tem boleto (nosso número).", { status: 404 });
    const nome = await (await import("@/lib/boletos")).nomeBoleto(sp.get("boletosPdf").split(","));   // v1314 — BOLETO REF NF … - CLIENTE
    const ascii = nome.normalize("NFD").replace(/[^\x20-\x7E]/g, "");
    return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${sp.get("baixar") ? "attachment" : "inline"}; filename="${ascii}.pdf"; filename*=UTF-8''${encodeURIComponent(nome)}.pdf` } });
  }
  if (sp.get("operacoes")) { const r = await (await import("@/lib/boletos")).operacoesRemessa(sp.get("operacoes")); return Response.json(r, { status: r.error ? 404 : 200 }); }   // v1754
  if (sp.get("lista") === "remessa") return Response.json(await listaRemessa());
  if (sp.get("lista") === "lixeira") return Response.json(await (await import("@/lib/boletos")).lixeiraRemessa());   // v1448   // v1275 — guia Remessa
  if (sp.get("boletos")) {
    const h = await boletosHtml(sp.get("boletos").split(","));
    if (!h) return new Response("Nenhuma das contas tem boleto (nosso número).", { status: 404 });
    return new Response(h, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  if (sp.get("apiCert")) {   // v1805 — certificado público para mandar ao banco
    const c = await (await import("@/lib/bradescoApi")).certificadoPublico(sp.get("apiCert")).catch((e) => ({ error: e.message }));
    if (!c || c.error) return Response.json({ error: c?.error || "Gere o certificado primeiro." }, { status: 404 });
    return new Response(c.pem, { headers: { "Content-Type": "application/x-pem-file", "Content-Disposition": `attachment; filename="${c.arquivo}"` } });
  }
  if (sp.get("api")) return Response.json(await (await import("@/lib/bradescoApi")).configApi());   // v1438
  return Response.json(await painelCobranca());
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuarioSoMaster(b.usuarioId, "contasReceber");
  if (!u) return soMaster();
  const quem = nomeU(u);
  try {
    if (b.acao === "instrucao") {
      const ids = Array.isArray(b.ids) ? b.ids : [b.tituloId];
      const res = [];
      for (const id of ids) res.push({ id, ...(await solicitar(id, b.tipo, b.dados || {}, quem)) });
      const erros = res.filter((x) => x.error).map((x) => `conta ${x.id}: ${x.error}`);
      (await import("@/lib/bradescoApi")).enviarPendentes({ quem }).catch(() => null);   // v1438 — API ligada: sai na hora
      return Response.json({ ok: res.some((x) => x.ok), feitas: res.filter((x) => x.ok).length, erros }, { status: res.some((x) => x.ok) ? 200 : 400 });
    }
    if (b.acao === "cancelar") return Response.json(await cancelarInstrucao(b.id, quem));
    if (b.acao === "restaurarLixeira") { const r = await (await import("@/lib/boletos")).restaurarLixeiraRemessa(b.tipo, b.id); return Response.json(r, { status: r.error ? 400 : 200 }); }   // v1448
    if (b.acao === "remessa") { const r = await gerarRemessaPendentes(quem, b.ids); return Response.json(r, { status: r.error ? 400 : 200 }); }
    if (b.acao === "reprocessar") { const r = await (await import("@/lib/boletos")).reprocessarBoletos({ executar: !!b.executar, seq: b.seq, incluirIds: b.incluirIds || [], excluirIds: b.excluirIds || [], quem }); return Response.json(r, { status: r.error ? 400 : 200 }); }   // v1325
    if (b.acao === "vistar") { const r = await (await import("@/lib/boletos")).vistar({ instrucaoId: b.instrucaoId, remessaId: b.remessaId }, quem); return Response.json(r, { status: r.error ? 400 : 200 }); }   // v1420
    if (b.acao === "refazerRemessa") { const r = await (await import("@/lib/boletos")).refazerRemessa(b.id, quem); return Response.json(r, { status: r.error ? 400 : 200 }); }   // v1324
    // v1438 — API de Cobrança Bradesco
    if (b.acao === "apiConfig") { const r = await (await import("@/lib/bradescoApi")).salvarConfigApi(b.dados || {}, quem); return Response.json(r, { status: r.error ? 400 : 200 }); }
    if (b.acao === "apiCertGerar") { const r = await (await import("@/lib/bradescoApi")).gerarCertificadoHml({ substituir: b.substituir === true, quem }); return Response.json(r, { status: r.error ? 409 : 200 }); }   // v1805
    if (b.acao === "apiTestar") return Response.json(await (await import("@/lib/bradescoApi")).testarConexao(quem));
    if (b.acao === "config") { const r = await salvarConfig(b.dados || {}); return Response.json(r, { status: r.error ? 400 : 200 }); }
    return Response.json({ error: "Ação inválida." }, { status: 400 });
  } catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
}
