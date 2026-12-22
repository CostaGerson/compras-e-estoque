// v628 — Dados › Tributário
export const dynamic = "force-dynamic";
import { prisma } from "@/lib/prisma";
import { gerencial } from "@/lib/acesso";
import { dadosTributarios, salvarEmpresa, salvarNatureza, excluirNatureza, salvarProduto } from "@/lib/tributario";

const usuario = async (id) => { const u = await prisma.usuario.findUnique({ where: { id: Number(id) || 0 } }); return u?.ativo ? u : null; };
const pode = (u) => u && (gerencial(u) || u.setor === "FINANCEIRO");
const podeFaturar = (u) => pode(u) || /ADM/.test(String(u?.setor || ""));   // v1192 — NF-e do pedido: financeiro, gestão e ADM
export async function GET(req) {
  const u = await usuario(new URL(req.url).searchParams.get("u"));
  if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  if (sp.get("acao") === "cceTexto") return Response.json(await (await import("@/lib/nfeTerceiros")).textoCce(sp.get("vendaId")));   // v1363
  if (sp.get("acao") === "conferirContasNf") return Response.json(await conferirContasNf(sp.get("id")));   // v1363
  if (sp.get("acao") === "entregasPedido") return Response.json(await (await import("@/lib/nfeTerceiros")).entregasDoPedido(sp.get("numero")));   // v1357
  if (sp.get("acao") === "levantamento") {   // v936 — o que o KM emitiu (XMLs de saída), para a troca de emissor
    if (!pode(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { levantamentoFiscal } = await import("@/lib/levantamentoFiscal");
    return Response.json(await levantamentoFiscal({ meses: Number(sp.get("meses")) || 12, empresa: sp.get("empresa") === "NORT" ? "NORT" : "MERIDIAN" }));
  }
  // v1267 — contribuinte do ICMS (SEFAZ da UF / SINTEGRA) pelo CNPJ e UF do cliente
  if (sp.get("acao") === "loteReceita") {   // v1330 — progresso do lote
    if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
    return Response.json({ status: await (await import("@/lib/contribuinte")).statusLoteReceita() });
  }
  if (sp.get("acao") === "consultaCnpj") {   // v1328 — cadastro do cliente: dados da Receita sem gravar (a tela preenche e o usuário salva)
    if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
    try { const r = await (await import("@/lib/cnpjConsulta")).consultarReceita(sp.get("cnpj")); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  if (sp.get("acao") === "completarCadastro") {   // v1273
    if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
    try { const { completarCadastro } = await import("@/lib/contribuinte"); const r = await completarCadastro(sp.get("cnpj"), { clienteId: Number(sp.get("clienteId")) || null, nomePedido: sp.get("nome") }); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  if (sp.get("acao") === "situacaoIcms") {
    if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
    try { const { situacaoIcms } = await import("@/lib/contribuinte"); const r = await situacaoIcms({ cnpj: sp.get("cnpj"), uf: sp.get("uf"), clienteId: Number(sp.get("clienteId")) || null, forcar: sp.get("forcar") === "1" }); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  // v1242 — NFS-e (Emissor Nacional) dos pedidos de serviço
  if (String(sp.get("acao") || "").startsWith("nfse")) {
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const N = await import("@/lib/nfsePedido"), X = await import("@/lib/nfseNacional");
    try {
      if (sp.get("acao") === "nfseRascunhos") return Response.json(await N.rascunhosNfse(String(sp.get("numeros") || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50)));
      if (sp.get("acao") === "nfseCnpj") { const r = await N.consultarCnpj(sp.get("cnpj")); return Response.json(r, { status: r.error ? 400 : 200 }); }
      if (sp.get("acao") === "nfseLista") return Response.json({ notas: await X.listarNfse({ pedido: sp.get("pedido") || undefined }) });
      if (sp.get("acao") === "nfseDanfse") {
        const r = await X.danfse(sp.get("id"), { oficial: !!sp.get("oficial") });
        if (r.error) return r.consulta ? Response.redirect(r.consulta, 302) : new Response(r.error, { status: 404 });
        return new Response(r.pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${sp.get("baixar") ? "attachment" : "inline"}; filename="${String(r.nome).normalize("NFD").replace(/[^\x20-\x7E]/g, "")}"; filename*=UTF-8''${encodeURIComponent(r.nome)}` } });
      }
      if (sp.get("acao") === "nfseXml") { const x = await X.xmlNfse(sp.get("id")); return x ? new Response(x.xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${x.nome}"` } }) : new Response("Não encontrada.", { status: 404 }); }
    } catch (e) { console.log("nfse:", e.message); return Response.json({ error: e.message }, { status: 500 }); }
  }
  // v1189 — NF-e emitidas pelo ERP
  if (sp.get("acao") === "nfe") { const { listarEmissoes } = await import("@/lib/nfeEmissao"); return Response.json({ notas: await listarEmissoes(sp.get("empresa") || null) }); }
  // v1245 — transportadoras da NF-e
  if (sp.get("acao") === "transportadoras") { const { transportadoras, ESPECIES } = await import("@/lib/nfeTransp"); return Response.json({ transportadoras: await transportadoras(), especies: ESPECIES }); }
  // v1244 — eventos (cancelamento, CC-e, inutilização)
  if (sp.get("acao") === "nfeEventos") { if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 }); const { listarEventos } = await import("@/lib/nfeEventos"); return Response.json({ eventos: await listarEventos(sp.get("empresa") || null) }); }
  // v1367 — carta de correção para imprimir (DACCe)
  if (sp.get("acao") === "nortFaturaveis") return Response.json(await (await import("@/lib/nortFaturamento")).nortFaturaveis());   // v1381
  if (sp.get("acao") === "ccesDaNota") {   // v1368 — cartas de correção já registradas de uma NF-e emitida pelo ERP
    const { prisma } = await import("@/lib/prisma");
    const l = await prisma.nfeEvento.findMany({ where: { emissaoId: Number(sp.get("id")) || 0, tipo: "CCE", status: "REGISTRADO" }, orderBy: { nSeq: "desc" }, select: { id: true, nSeq: true, texto: true, protocolo: true, createdAt: true, criadoPorNome: true } });
    return Response.json({ cces: l });
  }
  if (sp.get("acao") === "cceImprimir") {
    const { htmlCce } = await import("@/lib/nfeEventos"); const h = await htmlCce(sp.get("id"));
    if (!h) return Response.json({ error: "Carta de correção não encontrada." }, { status: 404 });
    return new Response(h, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  if (sp.get("acao") === "nfeEventoXml") {
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { xmlEvento } = await import("@/lib/nfeEventos"); const x = await xmlEvento(sp.get("id"));
    if (!x) return Response.json({ error: "Evento não encontrado." }, { status: 404 });
    return new Response(x.xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${x.nome}"` } });
  }
  if (sp.get("acao") === "devolucao") {   // v1631 — rascunho da NF de devolução a partir de uma nota do Movimento fiscal
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const r = await (await import("@/lib/nfeDevolucao")).rascunhoDevolucao(sp.get("id"));
    return Response.json(r, { status: r.error ? 400 : 200 });
  }
  if (sp.get("acao") === "pedidosPortal") {   // v1630 — NF da Meridian para o cliente do portal: escolha dos pedidos na tela fiscal
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    return Response.json(await (await import("@/lib/nfePortal")).clientesEPedidosPortal(sp.get("cliente")));
  }
  if (sp.get("acao") === "nfePortal") {   // v1629 — NF única dos pedidos do portal (ex.: Loja Way) pelo CMV
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { rascunhoNfePortal } = await import("@/lib/nfePortal");
    const r = await rascunhoNfePortal(sp.get("cliente"), String(sp.get("pps") || "").split(",").map(Number).filter(Boolean));
    return Response.json(r, { status: r.error ? 404 : 200 });
  }
  if (sp.get("acao") === "fpd") {   // v1735 — chip FPD: o que está pronto e ainda não foi faturado (valores só para quem fatura)
    const { rascunhoNfePedido } = await import("@/lib/nfePedido");
    const r = await rascunhoNfePedido(sp.get("numero"), "MERIDIAN", { soSaldo: true }).catch((e) => ({ error: e.message }));
    if (!r.error && !podeFaturar(u)) r.conferencia = (r.conferencia || []).map(({ unit, total, ...x }) => x);
    return Response.json(r, { status: r.error ? 404 : 200 });
  }
  if (sp.get("acao") === "nfePedido") {   // v1192 — rascunho da NF-e do pedido + NF-e já emitidas para ele
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { rascunhoNfePedido, nfesDoPedido } = await import("@/lib/nfePedido");
    const r = await rascunhoNfePedido(sp.get("numero"), sp.get("empresa") === "NORT" ? "NORT" : "MERIDIAN", { remessa: sp.get("remessa") === "1" });   // v1574
    return Response.json({ ...r, emitidas: await nfesDoPedido(sp.get("numero")) }, { status: r.error ? 404 : 200 });
  }
  if (sp.get("acao") === "danfe") {   // v1190
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { xmlEmissao } = await import("@/lib/nfeEmissao"); const x = await xmlEmissao(sp.get("id"));
    if (!x) return Response.json({ error: "NF-e não encontrada." }, { status: 404 });
    if (/<mod>65<\/mod>/.test(x.xml)) { const { htmlDanfce } = await import("@/lib/danfce"); return new Response(await htmlDanfce(x.xml, { autoPrint: sp.get("imprimir") !== "0" }), { headers: { "Content-Type": "text/html; charset=utf-8" } }); }   // v1382 — NFC-e
    const { htmlDanfe } = await import("@/lib/danfe");
    return new Response(htmlDanfe(x.xml, { autoPrint: sp.get("imprimir") !== "0" }), { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  // v1306 — boletos da NF emitida (um PDF por conta) e documentação de envio: 2 vias do DANFE + 1 de cada boleto
  if (sp.get("acao") === "boletoPdf") {
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const pdf = await (await import("@/lib/boletos")).boletosPdf(String(sp.get("ids") || "").split(","));
    if (!pdf) return new Response("Esta conta não tem boleto (nosso número).", { status: 404 });
    const nomeB = await (await import("@/lib/boletos")).nomeBoleto(String(sp.get("ids") || "").split(","));   // v1314
    return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`${nomeB}.pdf`)}` } });
  }
  if (sp.get("acao") === "docEnvioImprimir") {   // abre já na tela de impressão (o PDF num iframe e print() quando carrega)
    const src = `/api/tributario?u=${encodeURIComponent(sp.get("u") || "")}&acao=docEnvio&id=${encodeURIComponent(sp.get("id") || "")}&boletos=${encodeURIComponent(sp.get("boletos") || "")}`;
    return new Response(`<!doctype html><html><head><meta charset="utf-8"><title>Documentação de envio</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style></head><body><iframe id="f" src="${src}"></iframe><script>document.getElementById("f").addEventListener("load",function(){setTimeout(function(){try{document.getElementById("f").contentWindow.focus();document.getElementById("f").contentWindow.print();}catch(e){window.location.href="${src}";}},600);});</script></body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  if (sp.get("acao") === "docEnvio") {
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { xmlEmissao } = await import("@/lib/nfeEmissao"); const x = await xmlEmissao(sp.get("id"));
    if (!x) return Response.json({ error: "NF-e não encontrada." }, { status: 404 });
    const { PDFDocument } = await import("pdf-lib");
    const out = await PDFDocument.create();
    const juntar = async (buf, vezes = 1) => { if (!buf) return; const src = await PDFDocument.load(buf); for (let k = 0; k < vezes; k++) for (const pg of await out.copyPages(src, src.getPageIndices())) out.addPage(pg); };
    await juntar(await (await import("@/lib/danfePdf")).pdfDanfe(x.xml), 2);
    const ids = String(sp.get("boletos") || "").split(",").map(Number).filter(Boolean);
    for (const id of ids) await juntar(await (await import("@/lib/boletos")).boletosPdf([id]).catch(() => null), 1);
    const st = await prisma.nfeEmissao.findUnique({ where: { id: Number(sp.get("id")) || 0 }, select: { numero: true, destNome: true } }).catch(() => null);
    return new Response(Buffer.from(await out.save()), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`Envio NF ${st?.numero || ""} - ${String(st?.destNome || "").slice(0, 60)}.pdf`)}` } });
  }
  if (sp.get("acao") === "danfePdf") {   // v1247 — DANFE em PDF gerado no servidor
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { xmlEmissao } = await import("@/lib/nfeEmissao"); const x = await xmlEmissao(sp.get("id"));
    if (!x) return Response.json({ error: "NF-e não encontrada." }, { status: 404 });
    const { pdfDanfe } = await import("@/lib/danfePdf");
    const st = await prisma.nfeEmissao.findUnique({ where: { id: Number(sp.get("id")) || 0 }, select: { status: true, numero: true, destNome: true } }).catch(() => null);   // v1269 · v1278 nº e cliente no nome do arquivo
    let pdfB = /<mod>65<\/mod>/.test(x.xml) ? await (await import("@/lib/danfce")).pdfDanfce(x.xml) : await pdfDanfe(x.xml); if (st?.status === "CANCELADA") pdfB = await (await import("@/lib/pdfCancelada")).marcaCancelada(pdfB);
    return new Response(pdfB, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${sp.get("baixar") ? "attachment" : "inline"}; ${(() => { const nm = `${/<mod>65<\/mod>/.test(x.xml) ? "NFC" : "NF"} ${st?.numero || ""} - ${String(st?.destNome || "").replace(/["\\/:*?<>|\r\n]+/g, " ").trim().slice(0, 80)}`.trim(); return `filename="${nm.normalize("NFD").replace(/[^\x20-\x7E]/g, "")}.pdf"; filename*=UTF-8''${encodeURIComponent(nm)}.pdf`; })()}` } });   // v1278 — DANFE 2121 - CLIENTE.pdf
  }
  if (sp.get("acao") === "nfeXml") {
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { xmlEmissao } = await import("@/lib/nfeEmissao"); const x = await xmlEmissao(sp.get("id"));
    if (!x) return Response.json({ error: "NF-e não encontrada." }, { status: 404 });
    return new Response(x.xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${x.nome}"` } });
  }
  return Response.json(await dadosTributarios());
}
export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const u = await usuario(b.usuarioId);
  if (b.acao === "loteReceita") {   // v1330 — completa os cadastros de clientes pela Receita (em segundo plano)
    if (!u) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const r = await (await import("@/lib/contribuinte")).iniciarLoteReceita([u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase(), { todos: !!b.todos });
    return Response.json(r, { status: r.error ? 400 : 200 });
  }
  if (b.acao === "atualizarCadastro") {   // v1302 — destinatário da tela da NF-e → cadastro do cliente e pedidos dele
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const r = await (await import("@/lib/contribuinte")).atualizarCadastroDoDest(b.dest || {}, [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase());
    return Response.json(r, { status: r.error ? 400 : 200 });
  }
  if (b.acao === "emitirNfsePedido") {   // v1242 — NFS-e do pedido de serviço (uma por pedido)
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    try { const { emitirNfsePedido } = await import("@/lib/nfsePedido"); const r = await emitirNfsePedido(b.numero, b.nota || {}, u); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { console.log("nfse emitir:", e); return Response.json({ error: e.message }, { status: 500 }); }
  }
  if (b.acao === "configNfse") {
    if (!pode(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { salvarConfigNfse } = await import("@/lib/nfseNacional"); return Response.json({ ok: true, config: await salvarConfigNfse(b.config || {}) });
  }
  // v1357 — notas de entrega (terceiros envolvidos): emitir a de um local e a CC-e da venda
  if (b.acao === "entregaTerceiro" || b.acao === "cceEntregas") {
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const T = await import("@/lib/nfeTerceiros");
    const r = b.acao === "entregaTerceiro" ? await T.emitirEntrega(b.vendaId, b.local, u, b.transporte || null) : await T.cceSeCompleta(b.vendaId, [u.nome, u.sobrenome].filter(Boolean).join(" "), !!b.forcar, b.texto || null);
    return Response.json(r, { status: r.error ? 400 : 200 });
  }
  if (b.acao === "nortSemNf") {   // v1390
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const r = await (await import("@/lib/nortFaturamento")).faturarNortSemNf(b.numero, [u.nome, u.sobrenome].filter(Boolean).join(" ").toUpperCase());
    return Response.json(r, { status: r.error ? 400 : 200 });
  }
  if (b.acao === "emitirDevolucao") {   // v1631
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    try { const r = await (await import("@/lib/nfeDevolucao")).emitirDevolucao(b.id, b.nota || {}, u); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  if (b.acao === "emitirPortal") {   // v1629
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    try { const { emitirNfePortal } = await import("@/lib/nfePortal"); const r = await emitirNfePortal(b.clienteId, b.ppIds || [], b.nota || {}, u); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  if (b.acao === "emitirPedido") {   // v1192
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    try { const { emitirNfePedido } = await import("@/lib/nfePedido"); const r = await emitirNfePedido(b.numero, b.nota || {}, u); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  // v1401 — carta de correção: também o ADM (Brenda)
  if (!pode(u) && !(b.acao === "cceNfe" && podeFaturar(u))) return Response.json({ error: "Só o financeiro/gestão altera os dados tributários." }, { status: 403 });
  // v1188 — certificado A1 e teste de comunicação com a SEFAZ-MG
  if (b.acao === "certificado") {
    try { const { salvarCertificado } = await import("@/lib/nfeCert"); const r = await salvarCertificado(b.empresa, b.conteudo, b.senha, u.nome); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 400 }); }
  }
  if (b.acao === "excluirCertificado") { const { excluirCertificado } = await import("@/lib/nfeCert"); return Response.json(await excluirCertificado(b.empresa)); }
  if (b.acao === "testarSefaz") {
    try { const { statusServico } = await import("@/lib/nfeSefaz"); return Response.json(await statusServico(b.empresa, b.ambiente)); }
    catch (e) { return Response.json({ ok: false, erro: e.message }); }
  }
  if (b.acao === "transportadoras") {   // v1245
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    const { salvarTransportadoras } = await import("@/lib/nfeTransp"); const r = await salvarTransportadoras(b.lista); return Response.json(r, { status: r.error ? 400 : 200 });
  }
  if (b.acao === "emitirTestesVariados") {   // v1245 — NF-e de teste em homologação: Segura e NORT, pagamentos e fretes variados
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    try { const { emitirTestesVariados } = await import("@/lib/nfeTestes"); return Response.json(await emitirTestesVariados(u.nome)); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  if (b.acao === "cancelarNfse") {   // v1264 — cancelamento da NFS-e na Sefin Nacional
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    { const x = await prisma.nfseEmissao.findUnique({ where: { id: Number(b.id) || 0 }, select: { chaveAcesso: true } }).catch(() => null);   // v1548
      const bl = await (await import("@/lib/nfCancelamento")).bloqueioCancelamento({ chave: x?.chaveAcesso, u }); if (bl) return Response.json({ error: bl }, { status: 403 }); }
    try { const { cancelarNfse } = await import("@/lib/nfseNacional"); const r = await cancelarNfse(b.id, { cMotivo: b.cMotivo, xMotivo: b.justificativa }, u.nome); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  if (["cancelarNfe", "cceNfe", "inutilizarNfe"].includes(b.acao)) {   // v1244
    if (!podeFaturar(u)) return Response.json({ error: "Sem acesso." }, { status: 403 });
    if (b.acao === "cancelarNfe") { const x = await prisma.nfeEmissao.findUnique({ where: { id: Number(b.id) || 0 }, select: { chave: true } }).catch(() => null);   // v1548
      const bl = await (await import("@/lib/nfCancelamento")).bloqueioCancelamento({ chave: x?.chave, u }); if (bl) return Response.json({ error: bl }, { status: 403 }); }
    try {
      const E = await import("@/lib/nfeEventos");
      const r = b.acao === "cancelarNfe" ? await E.cancelar(b.id, b.justificativa, u.nome)
        : b.acao === "cceNfe" ? await E.cartaCorrecao(b.id, b.correcao, u.nome)
        : await E.inutilizarFaixa({ empresa: b.empresa, ambiente: b.ambiente, serie: b.serie, nIni: b.nIni, nFin: b.nFin, justificativa: b.justificativa }, u.nome);
      return Response.json(r, { status: r.error ? 400 : 200 });
    } catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  if (b.acao === "emitirTeste") {
    try { const { emitirTeste } = await import("@/lib/nfeEmissao"); const r = await emitirTeste(b.empresa === "NORT" ? "NORT" : "MERIDIAN", u.nome); return Response.json(r, { status: r.error ? 400 : 200 }); }
    catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
  }
  const r = b.acao === "empresa" ? await salvarEmpresa(b.dados, prisma, b.empresaId) : b.acao === "produto" ? await salvarProduto(b.dados || {}) : b.acao === "excluirNatureza" ? await excluirNatureza(b.id) : await salvarNatureza(b.dados || {});
  return Response.json(r, { status: r.error ? 400 : 200 });
}

// v1363 — fim do faturamento: as contas da NF batem com as duplicatas da nota e com o pedido?
async function conferirContasNf(id) {
  const { prisma } = await import("@/lib/prisma");
  const e = await prisma.nfeEmissao.findUnique({ where: { id: Number(id) }, select: { chave: true, numero: true, pedidoNumero: true, xml: true, valor: true } });
  if (!e) return { error: "NF-e não encontrada." };
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const dups = (String(e.xml || "").match(/<dup>[\s\S]*?<\/dup>/g) || []).map((d) => ({ venc: (d.match(/<dVenc>([^<]*)/) || [])[1], valor: r2((d.match(/<vDup>([^<]*)/) || [])[1]) }));
  const fn = await prisma.fiscalNota.findFirst({ where: { OR: [{ chave: e.chave }, { chaveRegistro: e.chave }] }, select: { id: true, parcelas: true } });
  const ids = (Array.isArray(fn?.parcelas) ? fn.parcelas : []).map((x) => Number(x.tituloId)).filter(Boolean);
  const ts = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } }, select: { id: true, titulo: true, valor: true, vencimento: true, status: true } }) : [];
  const contas = ts.filter((t) => t.status !== "CANCELADO").map((t) => ({ titulo: t.titulo, valor: r2(t.valor), venc: t.vencimento.toISOString().slice(0, 10), status: t.status }));
  const ped = e.pedidoNumero ? await prisma.pedidoVenda.findUnique({ where: { numero: e.pedidoNumero }, select: { numero: true, status: true, total: true, entradaValor: true, faturamentoPendente: true } }) : null;
  const entradas = ped ? await prisma.finTitulo.findMany({ where: { tipo: "RECEBER", chaveImport: `PED|${ped.numero}|ENTRADA`, NOT: { status: "CANCELADO" } }, select: { valor: true, status: true } }) : [];
  const problemas = [];
  if (!fn) problemas.push("a NF não entrou no movimento fiscal");
  const somaD = r2(dups.reduce((s, x) => s + x.valor, 0)), somaC = r2(contas.reduce((s, x) => s + x.valor, 0));
  if (fn && Math.abs(somaD - somaC) > 0.01) problemas.push(`contas da NF somam R$ ${somaC.toFixed(2)} e as duplicatas R$ ${somaD.toFixed(2)}`);
  for (const d of dups) if (!contas.some((c) => Math.abs(c.valor - d.valor) < 0.01 && c.venc === d.venc)) problemas.push(`duplicata de ${d.venc.split("-").reverse().join("/")} (R$ ${d.valor.toFixed(2)}) sem conta igual`);
  const entrada = r2(entradas.reduce((s, x) => s + Number(x.valor), 0));
  if (ped && Math.abs(r2(ped.total) - r2(e.valor)) < 0.05 && Math.abs(r2(entrada + somaC) - r2(Number(e.valor))) > 0.05) problemas.push(`entrada (R$ ${entrada.toFixed(2)}) + contas da NF (R$ ${somaC.toFixed(2)}) diferente do valor da NF (R$ ${Number(e.valor).toFixed(2)})`);
  return { ok: !problemas.length, problemas, contas, entrada, pedido: ped ? { numero: ped.numero, status: ped.status, pendente: !!ped.faturamentoPendente } : null };
}
