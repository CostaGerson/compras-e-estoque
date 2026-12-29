// Lançamentos do RH direto no contas a pagar: recargas do iFood (relatório + boleto/PIX) e contas avulsas
import { prisma } from "@/lib/prisma";
import { dataUTC, mesDe, r2, mesAtual } from "@/lib/finTitulos";
import { hashB64, jaImportados } from "@/lib/finHash";
import { notificarFinanceiro, nomeUsuario } from "@/lib/rh";
import { temOutraRecarga, ehComplementar, tituloRecarga } from "@/lib/finRecargas";

const dBR = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function anexar(tituloId, arqs, quem) {
  let n = 0;
  for (const a of arqs) {
    if (!a?.conteudo) continue;
    const hash = hashB64(a.conteudo);
    if (await prisma.finTituloAnexo.findFirst({ where: { tituloId, hash }, select: { id: true } })) continue;
    await prisma.finTituloAnexo.create({ data: { tituloId, nome: String(a.nome).slice(0, 200), mime: a.mime || "application/pdf",
      tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, hash, criadoPorNome: quem } });
    n++;
  }
  return n;
}

// iFood: { empresa, valor, vencimento, pix?, relatorio:{nome,conteudo}, boleto?:{nome,conteudo} }
export async function lancarIfood(b, u) {
  const quem = nomeUsuario(u);
  const nort = b.empresa === "NORT";
  const valor = r2(b.valor);
  if (!b.relatorio?.conteudo) return { error: "Anexe o relatório de recargas do iFood." };
  if (!b.boleto?.conteudo && !String(b.pix || "").trim()) return { error: "Anexe o boleto em PDF ou cole o código PIX copia e cola." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.vencimento || "")) return { error: "Informe a data de vencimento." };
  if (!(valor > 0)) return { error: "Informe o valor." };
  const hashes = [b.relatorio, b.boleto].filter((a) => a?.conteudo).map((a) => hashB64(a.conteudo));
  const ja = await jaImportados(hashes);
  if (ja[hashes[0]]) return { error: `Este relatório já foi enviado (conta "${ja[hashes[0]].titulo}").` };
  const comp = mesDe(b.vencimento);
  // a conta do iFood do mês: recorrência da Matriz (Meridian) ou NORT - VT / VA / BENEFÍCIOS
  const rec = await prisma.finRecorrencia.findUnique({ where: { chaveOrigem: nort ? "NORT|BENEFICIOS" : "MATRIZ|pessoal|IFOOD" } });
  let t = rec ? await prisma.finTitulo.findFirst({ where: { recorrenciaId: rec.id, competencia: comp, status: "ABERTO" } }) : null;
  if (!t) {
    const l = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", competencia: comp, status: "ABERTO" } });
    t = l.find((x) => /IFOOD|BENEF/.test(x.titulo) && !/COLAB/.test(x.titulo) && nort === /NORT/.test(x.titulo)) || null;
  }
  const pix = String(b.pix || "").trim();
  if (/^000201/.test(pix)) {
    const dup = await prisma.finTitulo.findFirst({ where: { tipo: "PAGAR", chavePix: pix, status: { not: "CANCELADO" } }, select: { id: true, titulo: true } });
    if (dup) return { error: `Este PIX já está na conta "${dup.titulo}" (#${dup.id}). Cada recarga tem o próprio PIX: confira qual é o desta.` };
  }
  // v1806 — uma conta por recarga: se a do mês já tem uma (ou esta é complementar), entra em conta separada
  if (t) {
    const anexos = await prisma.finTituloAnexo.findMany({ where: { tituloId: t.id }, select: { nome: true } });
    if (temOutraRecarga({ ...t, anexos }, null) || ehComplementar(t, valor)) t = null;
  }
  const obs = `IFOOD RECARGAS · R$ ${brl(valor)} · VENCE ${dBR(b.vencimento)}${pix ? ` · PIX: ${pix}` : " · BOLETO EM PDF"} · ENVIADO PELO RH (${quem})`;
  if (t) {
    t = await prisma.finTitulo.update({ where: { id: t.id }, data: {
      valor, vencimento: dataUTC(b.vencimento), previsao: false, valorConfirmado: true, atualizadoPorNome: quem,
      ...(pix ? { chavePix: pix, formaPagamento: "PIX" } : { formaPagamento: "BOLETO" }),   // v1178 — PIX copiável no contas a pagar
      observacao: [t.observacao, obs].filter(Boolean).join(" · ").slice(0, 1000),
    } });
  } else {
    t = await prisma.finTitulo.create({ data: {
      tipo: "PAGAR", titulo: tituloRecarga({ nort }), parceiro: "IFOOD BENEFÍCIOS", valor,
      vencimento: dataUTC(b.vencimento), competencia: comp, previsao: false, valorConfirmado: true,
      rateio: rec?.rateio || [], observacao: obs.slice(0, 1000), forma: "RH", ...(pix ? { chavePix: pix, formaPagamento: "PIX" } : { formaPagamento: "BOLETO" }), criadoPorId: u.id, criadoPorNome: quem,
    } });
  }
  const arqs = [{ ...b.relatorio, nome: b.relatorio.nome || "relatorio-ifood.pdf" }];
  if (b.boleto?.conteudo) arqs.push({ ...b.boleto, nome: b.boleto.nome || "boleto-ifood.pdf" });
  if (pix) arqs.push({ nome: "PIX_COPIA_E_COLA.txt", mime: "text/plain", conteudo: Buffer.from(pix, "utf8").toString("base64") });
  const anexos = await anexar(t.id, arqs, quem);
  await prisma.rhEnvio.create({ data: { competencia: mesAtual(), empresa: nort ? "NORT" : "MERIDIAN", categoria: "IFOOD", arquivo: b.relatorio.nome || "relatorio-ifood.pdf",
    tituloId: t.id, valor, hash: hashes[0], criadoPorNome: quem } });
  if (!nort) await ifoodParaImplantacao({ nome: b.relatorio.nome, conteudo: b.relatorio.conteudo, competencia: comp, u }).catch((e) => console.log("ifood/implantação:", e.message));   // v1454
  await notificarFinanceiro(`RH · iFood ${nort ? "NORT" : "MERIDIAN"}: recargas de R$ ${brl(valor)}, vencimento ${dBR(b.vencimento)}. `
    + `${pix ? `PIX copia e cola: ${pix}` : "Boleto em PDF anexado"} · conta "${t.titulo}". Por ${quem}.`, u.id);
  return { ok: true, tituloId: t.id, titulo: t.titulo, anexos };
}

// Conta avulsa lançada pelo RH: sem rateio (o financeiro preenche) e com aviso ao financeiro
export async function lancarContaRH(b, u) {
  const quem = nomeUsuario(u);
  const valor = r2(b.valor);
  const titulo = String(b.titulo || "").toUpperCase().trim();
  if (!titulo) return { error: "Informe o título da conta." };
  if (!(valor > 0)) return { error: "Informe o valor." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.vencimento || "")) return { error: "Informe o vencimento." };
  const arqs = (b.arquivos || []).filter((a) => a?.conteudo);
  const ja = await jaImportados(arqs.map((a) => hashB64(a.conteudo)));
  const dup = Object.values(ja)[0];
  if (dup) return { error: `O arquivo já está anexado na conta "${dup.titulo}" — essa conta parece já ter sido lançada.` };
  const nort = b.empresa === "NORT";
  const t = await prisma.finTitulo.create({ data: {
    tipo: "PAGAR", titulo: nort && !/^NORT - /.test(titulo) ? `NORT - ${titulo}` : titulo, parceiro: String(b.parceiro || "").toUpperCase().trim() || "SEM PARCEIRO",
    documento: String(b.documento || "").replace(/\D/g, "") || null, valor, vencimento: dataUTC(b.vencimento), competencia: mesDe(b.vencimento),
    previsao: false, valorConfirmado: true, rateio: [], observacao: [String(b.observacao || "").toUpperCase(), `LANÇADA PELO RH (${quem})`].filter(Boolean).join(" · ").slice(0, 1000),
    forma: "RH", criadoPorId: u.id, criadoPorNome: quem,
  } });
  const anexos = await anexar(t.id, arqs, quem);
  await notificarFinanceiro(`RH · conta a pagar lançada: "${t.titulo}" · ${t.parceiro} · R$ ${brl(valor)} · vence ${dBR(b.vencimento)}${anexos ? ` · ${anexos} anexo(s)` : ""}. `
    + `Falta a conta-caixa (rateio). Por ${quem}.`, u.id);
  return { ok: true, tituloId: t.id, titulo: t.titulo };
}

// v1454 — o relatório de recarga do iFood enviado pelo RH entra sozinho no card "IFOOD BENEFÍCIOS · Relatórios de recarga"
//   da implantação do mês (Financeiro › Importação), como se o financeiro tivesse subido o PDF lá
async function ifoodParaImplantacao({ nome, conteudo, competencia, u }) {
  if (!conteudo || Buffer.from(String(conteudo), "base64").slice(0, 5).toString() !== "%PDF-") return { pulou: "não é PDF" };
  const { garantirTipos, abrirPdf, classificarTexto } = await import("@/lib/fin");
  const lido = await abrirPdf(Buffer.from(String(conteudo), "base64"), []).catch(() => null);
  if (!lido?.ok || classificarTexto(lido.texto).codigo !== "IFOOD_RECARGA") return { pulou: "não é o relatório de recarga" };   // boleto/PIX do mesmo envio ficam de fora
  const cnpj = ((String(lido.texto).match(/CNPJ pagador:[\s\S]*?(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/) || [])[1] || "").replace(/\D/g, "");
  if (cnpj && cnpj !== "48011287000181") return { pulou: "recarga de outra empresa" };   // v1460 — recarga da NORT marcada como Meridian não vai para a importação da Meridian
  await garantirTipos();
  const tipo = await prisma.finDocTipo.findUnique({ where: { codigo: "IFOOD_RECARGA" } });
  if (!tipo) return { pulou: "sem o documento IFOOD_RECARGA" };
  const { importarArquivoAnalise } = await import("@/lib/finImportArquivo");
  return importarArquivoAnalise({ u, competencia, tipoId: tipo.id, nome: nome || "relatorio-ifood.pdf", conteudo, senha: null });
}
// relatórios já enviados pelo RH (antes da v1454 ou que falharam): leva para a implantação do mês do vencimento da conta
export async function sincronizarIfoodImplantacao(competencia) {
  const ini = new Date(`${competencia}-01T00:00:00Z`), fim = new Date(ini.getTime()); fim.setUTCMonth(fim.getUTCMonth() + 1);
  const envs = await prisma.rhEnvio.findMany({ where: { categoria: "IFOOD", empresa: "MERIDIAN", tituloId: { not: null }, hash: { not: null } }, orderBy: { id: "desc" }, take: 60 });
  let n = 0;
  for (const e of envs) {
    if (await prisma.finArquivo.findUnique({ where: { hash: e.hash }, select: { id: true } })) continue;
    const t = await prisma.finTitulo.findUnique({ where: { id: e.tituloId }, select: { vencimento: true } });
    if (!t?.vencimento || t.vencimento < ini || t.vencimento >= fim) continue;
    const a = await prisma.finTituloAnexo.findFirst({ where: { tituloId: e.tituloId, OR: [{ hash: e.hash }, { nome: e.arquivo }] }, select: { nome: true, conteudo: true } });
    if (!a) continue;
    const quem = String(e.criadoPorNome || "RH");
    const r = await ifoodParaImplantacao({ nome: a.nome, conteudo: a.conteudo, competencia, u: { id: null, nome: quem, sobrenome: "" } }).catch((x) => ({ erro: x.message }));
    if (r && !r.erro && !r.pulou) n++;
  }
  return n;
}
