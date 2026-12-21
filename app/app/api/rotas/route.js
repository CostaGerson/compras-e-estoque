// v425 — Logística › Rotas
export const dynamic = "force-dynamic";
export const maxDuration = 120;
import { prisma } from "@/lib/prisma";
import { usuarioAtivoFin } from "@/lib/fin";
import { painel, destinos, salvarDemanda, cancelarDemanda, alterarBloco, liberarMotorista, reativarDemanda, concluirDemandaAvulsa, consolidarDemandas, registrarPosicao, aoVivo, salvarFabrica, fabrica, otimizar, avaliarOrdem, salvarBloco, despachar, concluirParada, registrarRetorno, desfazerBloco, medidorRuas, mensagemBloco, minhasRotas, iniciarPerna, quandoSai, tempos, listarDestinatarios, salvarDestinatario, excluirDestinatario, criarRetorno, retornoNaRota, moverDemanda } from "@/lib/rotas";
import { autocompletar, lugar, temGoogle } from "@/lib/googleMaps";   // v427
import { notificar } from "@/lib/push";   // v466

// monta e despacha rotas: master, diretoria, administrativo e logística
const podeMontar = (u) => !!u && (u.isMaster || !!u.diretoria || ["ADMINISTRATIVO", "LOGISTICA", "FINANCEIRO"].includes(u.setor));
async function quem(id) {
  const u = await usuarioAtivoFin(id);
  if (!u) return null;
  const x = await prisma.usuario.findUnique({ where: { id: u.id }, select: { pessoaId: true } });
  return { ...u, pessoaId: x?.pessoaId || null };
}
// v461 — liberar motorista (encerrar rota em curso por engano): master, diretoria e administrativo
const podeLiberar = (u) => !!u && (u.isMaster || !!u.diretoria || u.setor === "ADMINISTRATIVO");
const negado = (m = "Sem acesso.") => Response.json({ error: m }, { status: 403 });

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  // API para agentes externos: token rot_ no x-api-key (a tela manda ?u=)
  if (req.headers.get("x-api-key") && !q.get("u")) { const A = await import("@/lib/rotasApi"); return A.responder(req, (ctx) => A.listarRotas(ctx, q)); }
  const u = await quem(q.get("u"));
  if (!u) return negado();
  if (q.get("destinos")) return Response.json(await destinos());
  if (q.get("anexo")) {   // v788 — #70
    const { arquivoDemanda } = await import("@/lib/rotaAnexos");
    const a = await arquivoDemanda(q.get("anexo"));
    if (!a) return new Response("Não encontrado.", { status: 404 });
    return new Response(Buffer.from(a.conteudo, "base64"), { headers: { "Cache-Control": "no-store", "Content-Type": a.mime || "application/octet-stream", "Content-Disposition": `${q.get("baixar") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.nome)}` } });
  }
  // v1080 — #102: Ver OC (dados atuais da OC da coleta) e Ver OS (PDF do PCP, sem preços)
  if (q.get("ocDemanda")) {
    const { ocDaDemanda } = await import("@/lib/rotaDocs");
    const x = await ocDaDemanda(q.get("ocDemanda"));
    return Response.json(x, { status: x.error ? x.status || 400 : 200 });
  }
  if (q.get("osDemanda")) {
    const { osPdfDaDemanda } = await import("@/lib/rotaDocs");
    const x = await osPdfDaDemanda(q.get("osDemanda"));
    if (x.error) return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:Arial,sans-serif;padding:32px;color:#0c2342"><h2 style="margin:0 0 8px">Não deu para abrir a OS</h2><p>${x.error.replace(/</g, "&lt;")}</p></body>`,
      { status: x.status || 502, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    return new Response(x.pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="OS-${x.os}.pdf"`, "Cache-Control": "no-store" } });
  }
  if (q.get("minhas")) return Response.json({ ...(await minhasRotas(u.pessoaId)), pessoaId: u.pessoaId, nome: u.nome });   // v452 — app do motorista
  // v778 — #67/#68: km atual, checklist de manutenção e abastecimentos do veículo
  if (q.get("ultimoKm")) { const { ultimoKm } = await import("@/lib/rotas"); return Response.json({ km: await ultimoKm(q.get("ultimoKm")) }); }
  if (q.get("manutencao")) { const { manutencao, listarAbastecimentos } = await import("@/lib/rotas"); const v = q.get("manutencao") === "MOTO" ? "MOTO" : "CARRO"; return Response.json({ ...(await manutencao(v)), abastecimentos: await listarAbastecimentos({ veiculo: v, limite: 30 }) }); }
  if (q.get("aovivo")) return Response.json(await aoVivo());   // v463 — motoristas em rota, ao vivo
  if (q.get("destinatarios")) return Response.json(await listarDestinatarios());   // v430
  // v427 — autocomplete de endereço do Google
  if (q.get("auto") != null) { try { return Response.json(await autocompletar(q.get("auto"), q.get("sessao"))); } catch (e) { return Response.json({ error: e.message }, { status: 502 }); } }
  if (q.get("lugar")) { try { return Response.json(await lugar(q.get("lugar"), q.get("sessao"), q.get("digitado"))); } catch (e) { return Response.json({ error: e.message }, { status: 502 }); } }
  const de = q.get("de"), ate = q.get("ate");
  if (!de || !ate) return Response.json({ error: "Período?" }, { status: 400 });
  return Response.json({ ...(await painel({ de, ate })), podeMontar: podeMontar(u), podeLiberar: podeLiberar(u), pessoaId: u.pessoaId, google: temGoogle() });
}

export async function POST(req) {
  if (req.headers.get("x-api-key")) return Response.json({ error: "Para montar rota pela API use POST /api/rotas/montar; demandas em /api/rotas/demandas." }, { status: 405, headers: { Allow: "GET" } });
  const b = await req.json().catch(() => ({}));
  const u = await quem(b.usuarioId);
  if (!u) return negado();
  const r = (x) => Response.json(x, { status: x?.error ? 400 : 200 });
  switch (b.acao) {
    case "demanda": return r(await salvarDemanda(b.demanda || {}, u));
    case "cancelar": return r(await cancelarDemanda(b.id, u));
    case "anexar": { const { anexarDemanda } = await import("@/lib/rotaAnexos"); return r(await anexarDemanda(b, u)); }   // v788 — #70
    case "tirarAnexo": { const { tirarAnexoDemanda } = await import("@/lib/rotaAnexos"); return r(await tirarAnexoDemanda(b.anexoId)); }
    case "confirmar": { const { confirmarDemanda } = await import("@/lib/rotaAnexos"); return r(await confirmarDemanda(b.id, u)); }
    case "destinatario": return r(await salvarDestinatario(b.destinatario || {}, u));   // v430
    case "excluirDestinatario": return r(await excluirDestinatario(b.id));
    case "fabrica": if (!podeMontar(u)) return negado(); return r(await salvarFabrica(b.endereco, b.geo));
    case "otimizar": case "avaliar": {
      if (!podeMontar(u)) return negado();
      const ds = await prisma.rotaDemanda.findMany({ where: { id: { in: (b.ids || []).map(Number) } } });
      const por = Object.fromEntries(ds.map((d) => [d.id, d]));
      const tl = tempos(b.tempos);   // v439
      const seq = (b.ids || []).map((i) => por[Number(i)]).filter(Boolean).map((d) => (tl[d.id] != null ? { ...d, tempoLocal: tl[d.id] } : d));
      const fab = await fabrica();
      const { medir, porRuas, erro } = await medidorRuas([fab, ...seq], b.veiculo, seq[0] ? quandoSai(seq[0].data, b.saida) : null);   // v427 — distância e tempo por ruas
      const o = { saida: b.saida, veiculo: b.veiculo, medir };
      return r({ ...(b.acao === "otimizar" ? otimizar(seq, fab, o) : avaliarOrdem(seq, fab, o)), porRuas: !!porRuas, avisoRuas: erro || null });
    }
    case "bloco": if (!podeMontar(u)) return negado(); return r(await salvarBloco(b, u));
    case "posicao": return r(await registrarPosicao(u.pessoaId, b.lat, b.lng, b.rumo));   // v463 — app do motorista
    case "consolidar": return r(await consolidarDemandas(b.ids, u));   // v467
    case "concluirDemanda": if (!podeMontar(u)) return negado(); return r(await concluirDemandaAvulsa(b.id, u));   // v507
    case "reativar": if (!podeMontar(u)) return negado(); return r(await reativarDemanda(b.id, u));   // v465
    case "liberarMotorista": if (!podeLiberar(u)) return negado("Só master, diretoria ou administrativo."); return r(await liberarMotorista(b.motoristaId, u));   // v461
    case "alterar": if (!podeMontar(u)) return negado(); return r(await alterarBloco(b, u));   // v454
    case "despachar": {
      if (!podeMontar(u)) return negado();
      const x = await despachar(b.id);
      if (x.ok && x.usuarioMotorista && x.usuarioMotorista !== u.id)
        await prisma.mensagem.create({ data: { deId: u.id, paraId: x.usuarioMotorista, texto: x.texto.slice(0, 2000) } }).catch(() => null);
      // v466 — notificação na tela do celular do motorista
      if (x.ok && x.usuarioMotorista) await notificar(x.usuarioMotorista, { titulo: `Nova rota R${x.bloco.numDia ?? x.bloco.id} 🚚`, texto: `${x.nParadas || ""} parada(s)${x.bloco.saida ? ` · saída ${x.bloco.saida}` : ""}. Toque para abrir.`, tag: `rota-${x.bloco.id}` }).catch(() => null);
      return r(x);
    }
    case "criarRetorno": if (!podeMontar(u)) return negado(); return r(await criarRetorno(b, u));   // v521
    case "retornoNaRota": return r(await retornoNaRota(b, u, podeMontar(u)));
    case "inserirNaRota": { if (!podeMontar(u)) return negado(); const { inserirNaRota } = await import("@/lib/rotas"); return r(await inserirNaRota(b, u)); }   // v881 — #84   // v521 — motorista (com justificativa) ou quem monta
    case "mover": if (!podeMontar(u)) return negado(); return r(await moverDemanda(b, u));   // v521 — arrastar entre dias
    case "mensagem": if (!podeMontar(u)) return negado(); return r(await mensagemBloco(b.id));   // v443
    case "linkAcomp": { const { linkAcompanhamento } = await import("@/lib/rotas"); return r(await linkAcompanhamento(b.id, b.dia)); }   // v576
    case "desfazerBloco": if (!podeMontar(u)) return negado(); return r(await desfazerBloco(b.id));
    case "perna": {   // v452 — motorista inicia a perna (até a parada ou a volta)
      const bid = b.volta ? Number(b.blocoId) : (await prisma.rotaDemanda.findUnique({ where: { id: Number(b.id) }, select: { blocoId: true } }))?.blocoId;
      const bl = bid ? await prisma.rotaBloco.findUnique({ where: { id: bid } }) : null;
      if (!bl) return r({ error: "Rota não encontrada." });
      if (!podeMontar(u) && bl.motoristaId !== u.pessoaId) return negado("Só o motorista da rota.");
      return r(await iniciarPerna(b));
    }
    case "parada": case "retorno": {
      // o motorista da rota (pelo usuário ligado à folha) ou quem monta as rotas
      const bl = b.acao === "retorno" ? await prisma.rotaBloco.findUnique({ where: { id: Number(b.id) } })
        : await prisma.rotaBloco.findFirst({ where: { id: (await prisma.rotaDemanda.findUnique({ where: { id: Number(b.id) }, select: { blocoId: true } }))?.blocoId || 0 } });
      if (!bl) return r({ error: "Rota não encontrada." });
      if (!podeMontar(u) && bl.motoristaId !== u.pessoaId) return negado("Só o motorista da rota ou o administrativo.");
      return r(b.acao === "retorno" ? await registrarRetorno(b.id, b.km) : await concluirParada(b.id, u, !!b.desfazer));
    }
    case "abastecer": { const { registrarAbastecimento } = await import("@/lib/rotas"); return r(await registrarAbastecimento(b, u, u.pessoaId)); }   // v778 — #68
    case "manutencao": { if (!podeMontar(u)) return negado(); const { salvarManutencao } = await import("@/lib/rotas"); return r(await salvarManutencao(b, u)); }   // v778 — #67
    default: return r({ error: "Ação?" });
  }
}
