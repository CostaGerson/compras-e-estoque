// v1598 — Férias pelos documentos da contabilidade: Recibo de Férias + Relatório de Médias de Férias (PDF)
// analisarFerias: lê os PDFs, junta recibo e médias por pessoa e casa com o funcionário da Matriz
// aplicarFerias: registra as férias no plano (coletiva ou individual), guarda os PDFs nos documentos do funcionário
//                e cria a conta a pagar "PAGAMENTO DE FÉRIAS" com um lançamento por pessoa (líquido do recibo),
//                vencendo 2 dias antes do início do gozo (CLT art. 145)
import { prisma } from "@/lib/prisma";
import { dataUTC, mesDe, r2 } from "@/lib/finTitulos";
import { hashB64 } from "@/lib/finHash";
import { CONTA_DEPTO } from "@/lib/finMatrizRec";
import { nomeUsuario } from "@/lib/rh";
import { CNPJ_EMPRESA, pessoasRH, casarTrct } from "@/lib/rhRescisao";

const num = (s) => { const v = Number(String(s || "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(v) ? v : null; };
const isoBR = (s) => { const m = String(s || "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const dBR = (s) => String(s || "").slice(0, 10).split("-").reverse().join("/");
const dUTC = (s) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
const diasEntre = (a, b) => Math.round((dUTC(b) - dUTC(a)) / 86400000) + 1;

async function linhasPdf(buf) {
  const mod = await import("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js");
  const PDFJS = mod.default || mod;
  PDFJS.disableWorker = true;
  const doc = await PDFJS.getDocument({ data: new Uint8Array(buf) });
  const pg = await doc.getPage(1);
  const c = await pg.getTextContent();
  const its = c.items.filter((x) => String(x.str).trim()).map((x) => ({ x: x.transform[4], y: x.transform[5], s: String(x.str).trim() })).sort((a, b) => b.y - a.y);
  doc.destroy();
  const ls = [];
  for (const i of its) { let l = ls.find((z) => Math.abs(z.y - i.y) <= 2); if (!l) { l = { y: i.y, its: [] }; ls.push(l); } l.its.push(i); }
  return ls.map((l) => l.its.sort((a, b) => a.x - b.x).map((i) => i.s).join(" "));
}

// lê um PDF de férias (recibo ou médias)
export async function lerDocFerias(buf) {
  const L = await linhasPdf(buf);
  const T = L.join("\n");
  const tipo = /RELAT[ÓO]RIO DE M[ÉE]DIAS/i.test(T) ? "MEDIAS" : /RECIBO DE F\s*[ÉE]\s*R\s*I\s*A\s*S/i.test(T) || /F\s*[ÉE]\s*R\s*I\s*A\s*S/.test(L[0] || "") ? "RECIBO" : null;
  if (!tipo) throw new Error("Não é Recibo de Férias nem Relatório de Médias de Férias.");
  const cnpj = ((T.match(/CNPJ\.?:?\s*([\d./-]{14,18})/) || [])[1] || "").replace(/\D/g, "");
  const fl = L.find((l) => /^Funcion[áa]rio:/i.test(l)) || "";
  const nome = fl.replace(/^Funcion[áa]rio:\s*/i, "").replace(/^\d+\s+/, "").replace(/\s*\(.*$/, "").replace(/\s+Fun[çc][ãa]o:.*$/i, "").trim().toUpperCase();
  const r = { tipo, cnpj, empresa: CNPJ_EMPRESA[cnpj] || null, nome, admissao: isoBR((T.match(/Admiss[ãa]o:\s*(\d{2}\/\d{2}\/\d{4})/i) || [])[1]) };
  if (tipo === "RECIBO") {
    const m = T.match(/(\d+)\s+Dias\s+(\d+)\s+Dias\s+(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})\s+(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})/i);
    if (m) Object.assign(r, { dias: Number(m[1]), faltas: Number(m[2]), aquisitivo: [isoBR(m[3]), isoBR(m[4])], inicio: isoBR(m[5]), fim: isoBR(m[6]) });
    const lq = L.find((l) => /L[íi]quido:/i.test(l)) || "";
    r.liquido = num((lq.match(/([\d.]+,\d{2})\s*$/) || [])[1]);
    const ab = L.find((l) => /^\d{3}\s+Abono/i.test(l));
    r.abono = ab ? num((ab.match(/([\d.]+,\d{2})/) || [])[1]) : null;
  } else {
    const m = T.match(/Per[íi]odo de gozo:\s*(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})\s*\((\d+)\s*dias\)/i);
    if (m) Object.assign(r, { inicio: isoBR(m[1]), fim: isoBR(m[2]), dias: Number(m[3]) });
    const aq = T.match(/Per[íi]odo aquisitivo:\s*(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})/i);
    if (aq) r.aquisitivo = [isoBR(aq[1]), isoBR(aq[2])];
  }
  return r;
}

// pagamento até 2 dias antes do início (art. 145 CLT); caindo em fim de semana, volta para sexta
export function vencimentoFerias(inicio) {
  let d = new Date(dUTC(inicio).getTime() - 2 * 86400000);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() - 86400000);
  return iso(d);
}

// ---------- analisar (sem gravar) ----------
// arquivos: [{ nome, conteudo (base64) }]
export async function analisarFerias(arquivos) {
  const pessoas = await pessoasRH();
  const grupos = {};
  const erros = [];
  for (const a of arquivos || []) {
    try {
      const d = await lerDocFerias(Buffer.from(String(a.conteudo || ""), "base64"));
      if (!d.nome) throw new Error("Funcionário não encontrado no PDF.");
      const k = `${semAcento(d.nome)}|${d.inicio || ""}`;
      const g = (grupos[k] ||= { nome: d.nome, empresa: d.empresa, inicio: d.inicio, fim: d.fim, dias: d.dias, admissao: d.admissao, aquisitivo: d.aquisitivo, liquido: null, abono: null, arquivos: [] });
      if (d.tipo === "RECIBO") Object.assign(g, { liquido: d.liquido, abono: d.abono, inicio: d.inicio || g.inicio, fim: d.fim || g.fim, dias: d.dias || g.dias, aquisitivo: d.aquisitivo || g.aquisitivo });
      g.empresa ||= d.empresa;
      g.arquivos.push({ nome: a.nome, conteudo: a.conteudo, tipo: d.tipo });
    } catch (e) { erros.push({ nome: a.nome, erro: e.message }); }
  }
  const itens = [];
  for (const g of Object.values(grupos)) {
    const m = casarTrct({ nome: g.nome }, pessoas);
    const p = m.pessoaId ? pessoas.find((x) => x.id === m.pessoaId) : null;
    const avisos = [];
    const soMedias = !g.arquivos.some((x) => x.tipo === "RECIBO");   // v1633 — médias subidas depois do recibo
    if (soMedias) avisos.push("FALTA O RECIBO DE FÉRIAS: só com o relatório de médias a conta a pagar NÃO é lançada (ele não traz o líquido). Se a conta já existir, o relatório é anexado a ela.");   // v1733
    if (!g.arquivos.some((x) => x.tipo === "MEDIAS")) avisos.push("Sem relatório de médias.");
    if (!m.pessoaId) avisos.push("Funcionário não encontrado na Matriz: escolha na lista.");
    if (m.duvida) avisos.push("Casado só pelo primeiro nome — confira.");
    if (!g.empresa) avisos.push("CNPJ não é da Meridian nem da NORT.");
    let ja = null;
    if (m.pessoaId && g.inicio) {
      const f = await prisma.rhFerias.findFirst({ where: { pessoaId: m.pessoaId, inicio: dUTC(g.inicio), status: { not: "CANCELADA" } }, select: { id: true } });
      const it = await prisma.finSemanaItem.findFirst({ where: { grupo: "FERIAS", nome: semAcento(g.nome), descricao: { contains: dBR(g.inicio) }, titulo: { status: { not: "CANCELADO" } } }, select: { tituloId: true, descricao: true } });
      if (f || it) ja = { ferias: !!f, conta: it?.tituloId || null };
      if (it && /CALCULADO/.test(it.descricao || "")) { if (!soMedias) { ja.conta = null; avisos.push(`A conta #${it.tituloId} está com valor calculado: o recibo corrige o valor.`); } }
      else if (it && !soMedias) avisos.push(`Já está na conta de férias #${it.tituloId}: não lança de novo.`);
    }
    itens.push({ ...g, arquivos: g.arquivos.map(({ nome, tipo, conteudo }) => ({ nome, tipo, conteudo })), pessoaId: m.pessoaId, por: m.por, depto: p?.depto || null,
      vencimento: g.inicio ? vencimentoFerias(g.inicio) : null, ja, soMedias, avisos });
  }
  itens.sort((a, b) => a.nome.localeCompare(b.nome));
  return { itens, erros, pessoas: pessoas.filter((x) => x.ativo).map(({ id, nome, depto, empresa, nomeCompleto }) => ({ id, nome, depto, empresa, nomeCompleto })) };
}

// ---------- aplicar ----------
// b: { coletiva, itens: [{ pessoaId, nome, empresa, inicio, fim, liquido, vencimento, arquivos: [{ nome, conteudo, tipo }] }] }
export async function aplicarFerias(b, u) {
  const quem = nomeUsuario(u);
  const itens = (b.itens || []).filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.inicio || "") && /^\d{4}-\d{2}-\d{2}$/.test(x.fim || ""));
  if (!itens.length) return { error: "Nenhuma férias com início e fim." };
  const pessoas = await pessoasRH();
  const fichas = await prisma.rhFuncionario.findMany({ select: { id: true, pessoaId: true, dados: true } });
  const contas = await prisma.finConta.findMany({ select: { id: true, codigo: true } });
  const idC = Object.fromEntries(contas.map((c) => [c.codigo, c.id]));
  const out = { ferias: 0, documentos: 0, lancamentos: 0, contas: [], semPix: 0, pulados: [], semRecibo: [] };

  // 1) férias no plano
  const coletivaIds = {};
  for (const it of itens) {
    if (!it.pessoaId) { out.pulados.push(`${it.nome}: sem funcionário — férias não registradas`); continue; }
    const data = { inicio: dUTC(it.inicio), fim: dUTC(it.fim), dias: diasEntre(it.inicio, it.fim), status: "CONFIRMADA", criadoPorNome: quem };
    const ja = await prisma.rhFerias.findFirst({ where: { pessoaId: it.pessoaId, inicio: data.inicio, status: { not: "CANCELADA" } } });
    if (ja) { await prisma.rhFerias.update({ where: { id: ja.id }, data }); out.ferias++; continue; }
    let coletivaId = null;
    if (b.coletiva) {
      const k = `${it.inicio}|${it.fim}`;
      coletivaId = coletivaIds[k] ||= (await prisma.rhFerias.findFirst({ where: { tipo: "COLETIVA", inicio: data.inicio, fim: data.fim, status: { not: "CANCELADA" } }, select: { coletivaId: true } }))?.coletivaId || `C${Date.now()}${Object.keys(coletivaIds).length}`;
    }
    await prisma.rhFerias.create({ data: { ...data, pessoaId: it.pessoaId, tipo: b.coletiva ? "COLETIVA" : "INDIVIDUAL", coletivaId, obs: b.coletiva ? "FÉRIAS COLETIVAS" : null } });
    out.ferias++;
  }

  // 2) PDFs nos documentos do funcionário
  for (const it of itens) {
    if (!it.pessoaId) continue;
    const f = fichas.find((x) => x.pessoaId === it.pessoaId) || await prisma.rhFuncionario.upsert({ where: { pessoaId: it.pessoaId }, create: { pessoaId: it.pessoaId }, update: {} });
    for (const a of it.arquivos || []) {
      if (!a.conteudo) continue;
      if (await prisma.rhDocumento.findFirst({ where: { funcionarioId: f.id, nome: a.nome }, select: { id: true } })) continue;
      await prisma.rhDocumento.create({ data: { funcionarioId: f.id, tipo: a.tipo === "MEDIAS" ? "FÉRIAS · MÉDIAS" : "FÉRIAS · RECIBO", nome: String(a.nome).slice(0, 200), mime: "application/pdf",
        tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, criadoPorNome: quem } });
      out.documentos++;
    }
  }

  // 3) conta a pagar: uma por empresa e vencimento, com um lançamento por pessoa
  const comValor = itens.filter((x) => Number(x.liquido) > 0);
  const porConta = {};
  for (const it of comValor) {
    const p = pessoas.find((x) => x.id === it.pessoaId);
    const empresa = it.empresa || p?.empresa || "MERIDIAN";
    const venc = /^\d{4}-\d{2}-\d{2}$/.test(it.vencimento || "") ? it.vencimento : vencimentoFerias(it.inicio);
    (porConta[`${empresa}|${venc}`] ||= { empresa, venc, itens: [] }).itens.push({ ...it, p });
  }
  for (const g of Object.values(porConta)) {
    const nort = g.empresa === "NORT";
    const chave = `FERIAS|${g.empresa}|${g.venc}`;
    const gozos = [...new Set(g.itens.map((x) => `${dBR(x.inicio)} A ${dBR(x.fim)}`))];
    let tit = await prisma.finTitulo.findFirst({ where: { chaveImport: chave, status: { not: "CANCELADO" } } });
    if (!tit) {
      const velha = await prisma.finTitulo.findFirst({ where: { chaveImport: chave }, select: { id: true } });
      if (velha) await prisma.finTitulo.update({ where: { id: velha.id }, data: { chaveImport: `${chave}|CANCELADA|${velha.id}`.slice(0, 190) } });
      tit = await prisma.finTitulo.create({ data: {
        tipo: "PAGAR", titulo: `${nort ? "NORT - " : ""}PAGAMENTO DE FÉRIAS${b.coletiva ? " COLETIVAS" : ""} · GOZO ${gozos[0]}`.slice(0, 190), parceiro: "FUNCIONÁRIOS (FÉRIAS)",
        numeroDoc: "FÉRIAS", valor: 0, vencimento: dataUTC(g.venc), competencia: mesDe(g.venc), previsao: false, valorConfirmado: true, rateio: [], formaPagamento: "PIX",
        observacao: `RECIBOS DE FÉRIAS · PAGAMENTO ATÉ 2 DIAS ANTES DO INÍCIO DO GOZO (ART. 145 CLT) · LANÇADA PELO RH (${quem})`, forma: "RH", chaveImport: chave,
        criadoPorId: u.id, criadoPorNome: quem } });
    }
    const existentes = await prisma.finSemanaItem.findMany({ where: { tituloId: tit.id, grupo: "FERIAS" }, select: { id: true, nome: true, descricao: true, valor: true, pago: true } });
    for (const it of g.itens) {
      const nome = semAcento(it.nome);
      const desc = `FÉRIAS ${dBR(it.inicio)} A ${dBR(it.fim)} (${diasEntre(it.inicio, it.fim)} DIAS) · ${it.calculado ? "LÍQUIDO CALCULADO SEM O RECIBO (CONFERIR)" : "LÍQUIDO DO RECIBO"}`;   // v1734 — calculado: o recibo, quando chegar, corrige o valor
      const jaItem = existentes.find((x) => x.nome === nome && String(x.descricao || "").includes(dBR(it.inicio)));
      if (jaItem && !it.calculado && /CALCULADO/.test(jaItem.descricao || "")) {   // v1734 — chegou o recibo de um valor calculado
        const dif = r2(Number(it.liquido)) - r2(Number(jaItem.valor));
        if (jaItem.pago) out.pulados.push(`${it.nome}: já pago pelo valor calculado (R$ ${r2(jaItem.valor).toFixed(2)})${Math.abs(dif) > 0.009 ? ` — o recibo é de R$ ${r2(it.liquido).toFixed(2)}: ACERTAR A DIFERENÇA` : ""}`);
        await prisma.finSemanaItem.update({ where: { id: jaItem.id }, data: jaItem.pago ? { observacao: Math.abs(dif) > 0.009 ? `RECIBO DE R$ ${r2(it.liquido).toFixed(2)}: ACERTAR DIFERENÇA DE R$ ${r2(dif).toFixed(2)}` : null, descricao: desc } : { valor: r2(Number(it.liquido)), descricao: desc } });
        for (const a of (it.arquivos || []).filter((x) => x.conteudo)) {
          if (await prisma.finTituloAnexo.findFirst({ where: { tituloId: tit.id, nome: a.nome }, select: { id: true } })) continue;
          await prisma.finTituloAnexo.create({ data: { tituloId: tit.id, nome: String(a.nome).slice(0, 200), mime: "application/pdf", tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, hash: hashB64(a.conteudo), criadoPorNome: quem } });
        }
        continue;
      }
      if (jaItem) { out.pulados.push(`${it.nome}: já estava na conta #${tit.id}`); continue; }
      const ficha = fichas.find((x) => x.pessoaId === it.pessoaId);
      const pix = String((ficha?.dados && typeof ficha.dados === "object" ? ficha.dados.pix : "") || "").trim();
      if (!pix) out.semPix++;
      const depto = nort ? "NORT" : it.p?.depto || "ADM";
      await prisma.finSemanaItem.create({ data: {
        tituloId: tit.id, grupo: "FERIAS", prestadorId: null, nome, chavePix: pix, setor: depto, contaId: idC[CONTA_DEPTO[depto]] || idC["2128200"],
        valor: r2(Number(it.liquido)), linhas: [], descricao: desc, observacao: pix ? null : "SEM CHAVE PIX NO CADASTRO DO RH", criadoPorNome: quem } });
      out.lancamentos++;
      for (const a of (it.arquivos || []).filter((x) => x.conteudo)) {
        if (await prisma.finTituloAnexo.findFirst({ where: { tituloId: tit.id, nome: a.nome }, select: { id: true } })) continue;
        await prisma.finTituloAnexo.create({ data: { tituloId: tit.id, nome: String(a.nome).slice(0, 200), mime: "application/pdf", tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, hash: hashB64(a.conteudo), criadoPorNome: quem } });
      }
    }
    const { recalcular } = await import("@/lib/finSemana");
    const rc = await recalcular(tit.id);
    await prisma.rhEnvio.create({ data: { competencia: mesDe(g.venc), empresa: g.empresa, categoria: "FERIAS", arquivo: g.itens.every((x) => x.calculado) ? `${g.itens.length} férias com valor calculado (sem recibo)` : `${g.itens.length} recibo(s) de férias`, tituloId: tit.id, valor: rc.total, criadoPorNome: quem } }).catch(() => null);
    out.contas.push({ id: tit.id, titulo: tit.titulo, vencimento: g.venc, total: rc.total, pessoas: rc.itens });
  }
  // v1687 — quem tem recibo sai da conta de férias estimada (lançada no total / por colaborador)
  try { const { descontarRecibosFerias } = await import("@/lib/finPessoalItens"); await descontarRecibosFerias(); } catch (e) { console.log("férias estimadas:", e.message); }
  // v1633 — relatório de médias subido sem o recibo: anexa na conta de férias já lançada da pessoa
  for (const it of itens.filter((x) => !(Number(x.liquido) > 0))) {
    const fi = await prisma.finSemanaItem.findFirst({ where: { grupo: "FERIAS", nome: semAcento(it.nome), descricao: { contains: dBR(it.inicio) }, titulo: { status: { not: "CANCELADO" } } }, select: { tituloId: true } });
    if (!fi) { out.semRecibo.push(it.nome); continue; }   // v1733 — sem recibo e sem conta: avisa que nada foi para o contas a pagar
    for (const a of (it.arquivos || []).filter((x) => x.conteudo)) {
      if (await prisma.finTituloAnexo.findFirst({ where: { tituloId: fi.tituloId, nome: a.nome }, select: { id: true } })) continue;
      await prisma.finTituloAnexo.create({ data: { tituloId: fi.tituloId, nome: String(a.nome).slice(0, 200), mime: "application/pdf", tamanho: Math.floor(a.conteudo.length * 3 / 4), conteudo: a.conteudo, hash: hashB64(a.conteudo), criadoPorNome: quem } });
      out.anexadas = (out.anexadas || 0) + 1;
    }
  }
  return { ok: true, ...out };
}

// v1733 — férias do mês com o relatório de médias enviado e sem o recibo (nem conta a pagar): ficam pendentes no calendário do RH
//   (dez/2026: as médias do AYRLLON, NORT, entraram sozinhas e a conta de férias dele nunca foi criada)
export async function feriasSemRecibo(comp) {
  const [a, m] = comp.split("-").map(Number);
  const l = await prisma.rhFerias.findMany({ where: { status: "CONFIRMADA", inicio: { gte: new Date(Date.UTC(a, m - 1, 1)), lt: new Date(Date.UTC(a, m, 1)) } } });
  if (!l.length) return [];
  const fichas = await prisma.rhFuncionario.findMany({ where: { pessoaId: { in: l.map((x) => x.pessoaId) } }, select: { pessoaId: true, nomeCompleto: true, documentos: { where: { tipo: { startsWith: "FÉRIAS" } }, select: { tipo: true, nome: true, createdAt: true } } } });
  const pessoas = await pessoasRH();
  const out = [];
  for (const f of l) {
    const ficha = fichas.find((x) => x.pessoaId === f.pessoaId), p = pessoas.find((x) => x.id === f.pessoaId);
    // só documentos destas férias (enviados de 90 dias antes do início em diante)
    const docs = (ficha?.documentos || []).filter((d) => d.createdAt >= new Date(f.inicio.getTime() - 90 * 86400000));
    if (!p || !docs.some((d) => /M[ÉE]DIAS/.test(d.tipo)) || docs.some((d) => /RECIBO/.test(d.tipo))) continue;
    const ini = iso(f.inicio);
    const calc = await prisma.finSemanaItem.findFirst({ where: { grupo: "FERIAS", descricao: { contains: dBR(ini) }, nome: { startsWith: semAcento(ficha?.nomeCompleto || p.nome) }, titulo: { status: { not: "CANCELADO" } } }, select: { tituloId: true, valor: true } });   // v1734
    out.push({ contaId: calc?.tituloId || null, valorCalculado: calc ? Number(calc.valor) : null, id: f.id, nome: ficha?.nomeCompleto || p.nome, empresa: p.empresa || "MERIDIAN", inicio: ini, fim: iso(f.fim), vencimento: vencimentoFerias(ini) });
  }
  return out;
}
