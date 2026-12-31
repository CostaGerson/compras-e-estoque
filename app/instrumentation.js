// Ao subir o servidor: agenda o backup diário (lib/backup.js)
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try { const { converterSenhas } = await import("./lib/senhaHash"); const n = await converterSenhas(); if (n) console.log(`[v1782] ${n} senha(s) convertida(s) para hash`); } catch (e) { console.error("[v1782]", e.message); }
    const { agendarBackup } = await import("./lib/backup");
    agendarBackup();
    const { agendarLembretes } = await import("./lib/lembretesTarefas");   // v551 — aviso no celular 30 min antes da tarefa
    agendarLembretes();
    const { agendarCobrancaSemanal } = await import("./lib/cobrancaSemanal");   // v779 — #33: boletos da semana por e-mail (sexta 17h)
    agendarCobrancaSemanal();
    const { agendarLeituraNort } = await import("./lib/nortLeitura");   // v910 — lê pedidos (10 min) e estoque (1 h) do sistema da NORT
    agendarLeituraNort();
    const { agendarAnalisesPcp } = await import("./lib/pcpAnalises");   // v928 — #90: análises do PCP, dia 1 a 5 de cada mês
    agendarAnalisesPcp();
    const { agendarPrevisaoFaccao } = await import("./lib/faccaoPrevisao");   // previsão das facções do PCP na semana (de hora em hora)
    agendarPrevisaoFaccao();
    // v1038 — layouts/artes em base64 no banco vão para o disco (um por vez), 20 s após subir; repete de hora em hora
    const migrar = async () => { try { const { migrarTarefaArquivos } = await import("./lib/arquivos"); await migrarTarefaArquivos(); } catch (e) { console.error("[v1038]", e.message); } };
    setTimeout(migrar, 20 * 1000); setInterval(migrar, 60 * 60 * 1000);
    // v1165 — Catálogo Meridian no Drive: republica se as cartelas mudaram (depois das cargas de cartela do início)
    const catalogo = async () => { try { const { publicarCatalogo } = await import("./lib/catalogoMeridian"); const r = await publicarCatalogo(); if (!r.igual) console.log(`[v1165] catálogo publicado: ${r.artigos} artigos`); } catch (e) { console.error("[v1165] catálogo:", e.message); } };
    setTimeout(catalogo, 120 * 1000); setInterval(catalogo, 6 * 60 * 60 * 1000);
    // v1178 — 13º salário: recorrências anuais previstas (30/11 e 15/12) pela folha da Matriz
    const decimo = async () => { try { const { sincronizarDecimo } = await import("./lib/finMatrizRecDb"); const r = await sincronizarDecimo(); if (r?.criadas || r?.atualizadas) console.log(`[v1178] 13º: ${r.criadas} criada(s), ${r.atualizadas} atualizada(s)`); } catch (e) { console.error("[v1178] 13º:", e.message); } };
    setTimeout(decimo, 100 * 1000); setInterval(decimo, 24 * 60 * 60 * 1000);
    setTimeout(async () => { try { const { zerarEstoqueInventario } = await import("./lib/estoqueZerar"); await zerarEstoqueInventario(); } catch (e) { console.error("[v1156]", e.message); } }, 45 * 1000);   // v1156 — estoque zerado (inventário 27/11)
    // v1197 — usuário "estoque" (sem senha, só a guia Estoque e as movimentações de lá)
    setTimeout(async () => { try { const { prisma } = await import("./lib/prisma"); if (!(await prisma.usuario.findUnique({ where: { login: "estoque" } }))) { await prisma.usuario.create({ data: { nome: "ESTOQUE", login: "estoque", senha: "", setor: "ESTOQUE", permissoes: ["fme", "SO_ESTOQUE"] } }); console.log("[v1197] usuário estoque criado"); } } catch (e) { console.error("[v1197]", e.message); } }, 30 * 1000);
    const { agendarPendenciasClientes } = await import("./lib/clientePendencias");   // v1148 — vendedor avisado dos cadastros incompletos
    agendarPendenciasClientes();
    const { agendarConferenciaPix } = await import("./lib/pixSync");   // v1762 — PIX do cadastro × contas em aberto
    agendarConferenciaPix();
    const { agendarAvisosMutuos } = await import("./lib/mutuos");   // v1755 — mútuo a vencer, vencido, aditivo sem assinatura e quitação paga
    agendarAvisosMutuos();
    const { agendarVigiaBoletos } = await import("./lib/boletoVigia");   // v1227 — boleto sem remessa / sem registro em 2 dias úteis
    agendarVigiaBoletos();
    setTimeout(async () => { try { const { regularizarHiperativa } = await import("./lib/fixV1440"); await regularizarHiperativa(); } catch (e) { console.error("[v1440]", e.message); } }, 35 * 1000);   // v1440 — Hiperativa: NFs 2100/2104 + sem nota em nov
    setTimeout(async () => { try { const { anacDuplicado } = await import("./lib/fixV1658"); await anacDuplicado(); } catch (e) { console.error("[v1658]", e.message); } }, 45 * 1000);   // v1658 — ANAC: NF 2156 no 26100016, 26100017 duplicado
    setTimeout(async () => { try { const { cadastroWay } = await import("./lib/fixV1635"); await cadastroWay(); } catch (e) { console.error("[v1635]", e.message); } }, 30 * 1000);   // v1635 — dados de NF da Loja Way
    setTimeout(async () => { try { const { corrigirParcelaSeguinte } = await import("./lib/fixV1712"); await corrigirParcelaSeguinte(); } catch (e) { console.error("[v1712]", e.message); } }, 50 * 1000);   // v1712 — pagamento que baixou duas parcelas
    setTimeout(async () => { try { const { desfazerDuplicadas } = await import("./lib/fixV1599"); await desfazerDuplicadas(); } catch (e) { console.error("[v1599]", e.message); } }, 40 * 1000);   // v1599 — comprovante que baixou duas parcelas
    const { agendarApiBradesco } = await import("./lib/bradescoApi");   // v1438 — fila de instruções pela API de Cobrança (quando ligada)
    agendarApiBradesco();
    setTimeout(async () => { try { const { ajustarHonorarios } = await import("./lib/fixV1738"); await ajustarHonorarios(); } catch (e) { console.error("[v1738]", e.message); } }, 40 * 1000);   // v1738 — honorários: dia 1 + boletos em aberto
    setTimeout(async () => { try { const { ajustarValorContabilidade } = await import("./lib/fixV1739"); await ajustarValorContabilidade(); } catch (e) { console.error("[v1739]", e.message); } }, 70 * 1000);   // v1739 — honorários R$ 2.431,50
    setTimeout(async () => { try { const { baixarHonorarios } = await import("./lib/fixV1741"); await baixarHonorarios(); } catch (e) { console.error("[v1741]", e.message); } }, 50 * 1000);   // v1741 — baixa dos honorários de out e nov
    const { agendarPortal } = await import("./lib/guiasPortal");   // v1736 — guias do portal da contabilidade (Onvio), 1x por dia
    agendarPortal();
    const { agendarPacoteContab } = await import("./lib/nfeContabPacote");   // v1247 — fechou o mês: XML + DANFE das NF-e do ERP vão para a Contabilidade
    agendarPacoteContab();
    // v1255 — NFS-e de produção autorizadas com o pedido ainda "a faturar": fatura e acerta o vencimento pela condição (idempotente)
    { const rodar = async () => { try { const { acertarNfsePendentes } = await import("./lib/nfsePedido"); await acertarNfsePendentes(); } catch (e) { console.error("[v1255] nfse:", e.message); } };
      setTimeout(rodar, 90 * 1000); setInterval(rodar, 60 * 60 * 1000); }
    setTimeout(async () => { try { const { trocarRpcPorCenario } = await import("./lib/fixV1264"); await trocarRpcPorCenario(); const { acertosV1266 } = await import("./lib/fixV1264"); await acertosV1266(); const { acertosV1270 } = await import("./lib/fixV1264"); await acertosV1270(); const { acertosV1273 } = await import("./lib/fixV1264"); await acertosV1273(); const { acertosV1276 } = await import("./lib/fixV1264"); await acertosV1276(); const { acertosV1277 } = await import("./lib/fixV1264"); await acertosV1277(); const { acertosV1283 } = await import("./lib/fixV1264"); await acertosV1283(); const { acertosV1286 } = await import("./lib/fixV1264"); await acertosV1286(); const { acertosV1292 } = await import("./lib/fixV1264"); await acertosV1292(); const { acertosV1307 } = await import("./lib/fixV1264"); await acertosV1307(); const { acertosV1308 } = await import("./lib/fixV1264"); await acertosV1308(); const { acertosV1309 } = await import("./lib/fixV1264"); await acertosV1309(); const { acertosV1314 } = await import("./lib/fixV1264"); await acertosV1314(); const { acertosV1315 } = await import("./lib/fixV1264"); await acertosV1315(); } catch (e) { console.error("[v1264]", e.message); } }, 30 * 1000);   // v1264 — RPC → CENARIO (uma vez)
    const { agendarDesligamentos } = await import("./lib/rhDesligamento");   // v1815 — rescisão e FGTS pagos: o funcionário sai da Matriz (a cada 5 min)
    agendarDesligamentos();
    const { agendarArtes } = await import("./lib/artesDrive");   // v1003 — artes e layouts vão para o Google Drive (a cada 5 min)
    agendarArtes();
    // v972 — layouts aprovados com a gravação nos itens pela metade: retoma 1 min após subir e a cada 10 min
    const retomar = async () => { try { const { retomarGravacoesLayout } = await import("./lib/layoutFluxo"); await retomarGravacoesLayout(); } catch (e) { console.error("[v972] layout:", e.message); } };
    setTimeout(retomar, 60 * 1000); setInterval(retomar, 10 * 60 * 1000);
    // v1042 — #91: itens de pedidos antigos sem o prefixo "CLIENTE - " (uma vez só, 40 s após subir)
    setTimeout(async () => { try { const { corrigirPrefixosAntigos } = await import("./lib/nomeItemCliente"); const r = await corrigirPrefixosAntigos(); if (r) console.log(`[v1042] prefixo do cliente em ${r.length} pedido(s): ${r.join(", ")}`); } catch (e) { console.error("[v1042]", e.message); } }, 40 * 1000);
    // v1046 — OCs canceladas antes (só a situação mudava): os itens voltam para a cotação
    setTimeout(async () => { try { const { soltarOcsCanceladas } = await import("./lib/pic"); const r = await soltarOcsCanceladas(); if (r.length) console.log(`[v1046] OCs canceladas soltas: ${r.join(", ")}`); } catch (e) { console.error("[v1046]", e.message); } }, 50 * 1000);
    // v556 — casamento NF ↔ pedido só manual: remove uma vez os casamentos automáticos já feitos
    setTimeout(async () => { try { const { removerCasamentosAutomaticos } = await import("./lib/faturamentoCasamento"); const r = await removerCasamentosAutomaticos(); if (r) console.log(`[v556] casamentos automáticos removidos: ${r.length}`); } catch (e) { console.error("[v556]", e.message); } }, 20 * 1000);
  }
}
