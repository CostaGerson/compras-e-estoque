// v1792 — "Enviar ao ERP" (celular): contratos, aditivos, termos e comprovantes de mútuo reconhecidos e anexados no mútuo certo.
// Entra sozinho só quando não há dúvida: um único contrato, texto igual ao documento gerado pelo sistema (aditivo, termo) e as assinaturas
// digitais das duas partes. Foto, assinatura à mão ou qualquer diferença → fica em Mútuos para confirmar (FinComprovanteEnvio, status MUTUO).
import { createHash } from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { mkdtemp, writeFile, readdir, readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { prisma } from "@/lib/prisma";
import { lerTexto, guardarDoc, anexarAssinado, aplicarAditivo, guardarComprovantes, temComprovantePrincipal, contratosMutuo, contratosDaConta, consolidacoes, finalidadeDaConta, ligacoesDeConta, pagoEmPartes, isoD, dBR, dUTC, hojeSP, TIPOS_DOC } from "@/lib/mutuos";
import { ocrImagem } from "@/lib/finComprovanteTexto";
import { dataExt } from "@/lib/mutuoDocx";

const run = promisify(execFile);
const sem = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const so = (s) => String(s || "").replace(/\D/g, "");
const cola = (s) => sem(s).replace(/[^A-Z0-9]/g, "");            // só letras e números: ignora quebra de linha, pontuação e negrito
const esp = (s) => sem(s).replace(/[^A-Z0-9]+/g, " ").trim();
const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const opDe = (c) => Number((/\bOP[\s_]*0*(\d+)/i.exec(c.nome) || [])[1]) || null;
const dias = (a, b) => Math.abs(Math.round((dUTC(a) - dUTC(b)) / 864e5));

/* ---------- leitura ---------- */
// texto do PDF; PDF escaneado (sem texto) → OCR das primeiras páginas
export async function textoDoArquivo(buf, mime, nome) {
  if (mime !== "application/pdf") return (await ocrImagem(buf)) || "";
  const t = (await lerTexto(buf, nome)) || "";
  if (cola(t).length >= 80) return t;
  const dir = await mkdtemp(join(tmpdir(), "mut-"));
  try {
    await writeFile(join(dir, "a.pdf"), buf);
    await run("pdftoppm", ["-r", "170", "-jpeg", "-f", "1", "-l", "4", join(dir, "a.pdf"), join(dir, "p")], { timeout: 60000 });
    let o = "";
    for (const f of (await readdir(dir)).filter((x) => /^p.*\.jpg$/.test(x)).sort()) o += `${await ocrImagem(await readFile(join(dir, f)))}\n`;
    return o || t;
  } catch { return t; } finally { rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
// que documento de mútuo é (null = não é)
export function tipoDocMutuo(texto) {
  const t = cola(texto), topo = t.slice(0, 600);
  if (topo.slice(0, 220).includes("NOTAPROMISSORIA") && !topo.includes("MUTUANTE")) return "PROMISSORIA";
  if (!t.includes("MUTUANTE") || !/MUTUARI[OA]/.test(t) || !/MUTUO/.test(topo)) return null;
  // vale o que aparece primeiro (o título): o aditivo de um consolidado cita "Termo de Consolidação" no meio do texto
  const l = [["TERMODECONSOLIDACAO", "CONSOLIDACAO"], ["TERMODEQUITACAO", "QUITACAO"], ["ADITIVO", "ADITIVO"], ["CONTRATODEMUTUO", "CONTRATO"]].map(([k, v]) => [topo.indexOf(k), v]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0]);
  return l[0]?.[1] === "CONTRATO" && l.some(([i, v]) => v === "ADITIVO" && i < 120) ? "ADITIVO" : l[0]?.[1] || "CONTRATO";
}
const ehComprovante = (t) => /COMPROVANTE|\bPIX\b|TRANSFERENCIA|AUTENTICACAO|FAVORECIDO|RECEBEDOR/.test(esp(t));
export const assinaturasDigitais = (buf) => (buf.toString("latin1").match(/\/ByteRange\s*\[/g) || []).length;

/* ---------- várias fotos do mesmo documento no mesmo envio → um PDF ---------- */
export async function juntarFotos(arqs, preparar) {
  const fotos = arqs.filter((a) => /^image\//.test(a.tipo));
  if (fotos.length < 2) return arqs;
  for (const a of fotos) { a.buf = await preparar(a.buf, a.tipo); a.tipo = a.mime = "image/jpeg"; a.texto = await ocrImagem(a.buf).catch(() => ""); }
  const out = []; let g = null;
  for (const a of arqs) {
    if (!/^image\//.test(a.tipo)) { g = null; out.push(a); continue; }
    if (tipoDocMutuo(a.texto)) { g = { ...a, paginas: [a] }; out.push(g); }
    else if (g && !ehComprovante(a.texto)) g.paginas.push(a);
    else { g = null; out.push(a); }
  }
  for (const x of out) if (x.paginas?.length > 1) {
    const { PDFDocument } = await import("pdf-lib"), doc = await PDFDocument.create();
    for (const p of x.paginas) { const im = await doc.embedJpg(p.buf), w = 595, h = Math.round((im.height / im.width) * w); doc.addPage([w, h]).drawImage(im, { x: 0, y: 0, width: w, height: h }); }
    x.texto = x.paginas.map((p) => p.texto).join("\n"); x.buf = Buffer.from(await doc.save()); x.tipo = x.mime = "application/pdf"; x.nome = `${String(x.nome).replace(/\.\w{3,4}$/, "")}.pdf`; x.hash = createHash("sha256").update(Buffer.concat(x.paginas.map((p) => p.buf))).digest("hex");
  }
  return out;
}

/* ---------- de qual contrato é ---------- */
const temPessoa = (p, dig, txt) => !!p && ((so(p.doc).length >= 11 && dig.includes(so(p.doc))) || (esp(p.nome).split(" ").length > 1 && txt.includes(cola(p.nome))));
const temData = (d, txt, bruto) => { const s = isoD(d); return !!s && (String(bruto).replace(/\s/g, "").includes(dBR(s)) || txt.includes(cola(dataExt(s)))); };
const MESES = ["JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
const novoPrazo = (txt) => {   // "passa a ser em 27 de dezembro de 2027" · "será restituído ao MUTUANTE até 27 de dezembro de 2027"
  const m = new RegExp(`(?:PASSAASER(?:EM)?|RESTITUIDOAO?MUTUANTEATE|PRORROGAD[OA](?:PARA|ATE)(?:ODIA)?)(\\d{1,2})O?DE(${MESES.join("|")})DE(\\d{4})`).exec(txt);
  return m ? `${m[3]}-${String(MESES.indexOf(m[2]) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};
// o documento gerado (título com o nº da operação, preâmbulo e cláusulas) está inteiro, na ordem e sem nada no meio, no arquivo recebido
export function mesmoTexto(gerado, recebido) {
  const g = cola(gerado), f = g.lastIndexOf("EPORESTAREMASSIM");
  return f > 300 && cola(recebido).includes(g.slice(0, f));
}
export async function identificar(texto, tipo) {
  const contratos = await contratosMutuo(), txt = cola(texto), dig = so(texto), novo = ["ADITIVO", "CONSOLIDACAO"].includes(tipo) ? novoPrazo(txt) : null;
  const das = contratos.filter((c) => c.partes?.mutuante && temPessoa(c.partes.mutuante, dig, txt) && (tipo === "PROMISSORIA" || temPessoa(c.partes.mutuario, dig, txt)));
  const minutas = das.length ? await prisma.finContratoDoc.findMany({ where: { tipo, situacao: "MINUTA" }, select: { id: true, contratoId: true, tipo: true, nome: true, texto: true, novoVencimento: true, dataDoc: true } }) : [];
  const cons = tipo === "CONSOLIDACAO" ? await consolidacoes() : null;
  // 1) documento gerado pelo sistema: o texto é o mesmo
  const ids = new Set(das.map((c) => c.id)), minhas = minutas.filter((m) => (cons ? cons.get(m.id)?.ids.some((i) => ids.has(i)) : ids.has(m.contratoId)));
  const iguais = tipo === "CONTRATO" ? [] : minhas.filter((m) => m.texto && mesmoTexto(m.texto, texto) && (tipo === "CONSOLIDACAO" || pontos(das.find((c) => c.id === m.contratoId), txt, texto).valor));
  if (iguais.length === 1) return { contrato: das.find((c) => c.id === iguais[0].contratoId) || das[0], minuta: iguais[0], certo: true, novo: isoD(iguais[0].novoVencimento) };
  // 2) pelas partes, valor, datas e nº da operação
  const ass = tipo === "CONTRATO" ? await prisma.finContratoDoc.findMany({ where: { tipo: "CONTRATO", situacao: "ASSINADO" }, select: { contratoId: true } }) : [];
  const l = das.map((c) => { const p = pontos(c, txt, texto), falta = tipo === "CONTRATO" && !ass.some((a) => a.contratoId === c.id); return { c, valor: p.valor, n: (p.valor ? 3 : 0) + (p.deposito ? 2 : 0) + (p.op ? 1 : 0) + (p.firmado && tipo !== "CONTRATO" ? 1 : 0) + (falta ? 1 : 0) - (c.quitado && tipo !== "QUITACAO" ? 3 : 0) }; }).sort((a, b) => b.n - a.n);
  const top = l[0], unico = !!top && top.valor && (l.length === 1 || top.n > l[1].n);
  const minuta = top ? minhas.find((m) => m.contratoId === top.c.id || cons?.get(m.id)?.ids.includes(top.c.id)) || null : null;
  return { contrato: top?.c || null, minuta, certo: tipo === "CONTRATO" && unico && !ass.some((a) => a.contratoId === top.c.id), unico, novo };
}
function pontos(c, txt, bruto) {
  if (!c) return {};
  const v = Number(c.capital).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), op = opDe(c);
  return { valor: String(bruto).replace(/\s/g, "").includes(v), deposito: temData(c.dataContrato, txt, bruto), firmado: temData(c.partes?.firmadoEm && dUTC(c.partes.firmadoEm), txt, bruto), op: !!op && new RegExp(`OP0*${op}(?!\\d)`).test(txt.slice(0, 300)) };
}

/* ---------- arquivar ---------- */
async function arquivar({ tipo, contratoId, minutaId, nome, buf, dataDoc, novoVencimento }, quem) {
  const m = minutaId ? await prisma.finContratoDoc.findUnique({ where: { id: minutaId }, select: { id: true, situacao: true, dataDoc: true } }) : null;
  if (m?.situacao === "MINUTA") return anexarAssinado({ minutaId: m.id, nome, buf, dataDoc: dataDoc || isoD(m.dataDoc) || hojeSP() }, quem);
  if (tipo === "CONSOLIDACAO") return { error: "Não há termo de consolidação esperando assinatura. Gere o termo de novo." };
  if (tipo === "QUITACAO") { const k = await guardarComprovantes({ contratoId, comprovantes: [] }, quem); if (k.error) return { error: "Anexe antes o comprovante de pagamento do principal: sem ele a quitação não é arquivada." }; }
  if (tipo === "ADITIVO" && !dUTC(novoVencimento)) return { error: "Informe o novo vencimento do aditivo." };
  const r = await guardarDoc({ contratoId, tipo, nome, buf, dataDoc: dataDoc || hojeSP(), novoVencimento: tipo === "ADITIVO" ? novoVencimento : null }, quem);
  if (r.id && tipo === "ADITIVO") r.aplicado = await aplicarAditivo(r.id);
  return r;
}
const oQue = { CONTRATO: "Contrato", ADITIVO: "Aditivo", CONSOLIDACAO: "Termo de consolidação", QUITACAO: "Termo de quitação", PROMISSORIA: "Nota promissória" };

export async function completarVia({ tipo, texto, buf, nome, n }, quem) {
  const ms = await prisma.finContratoDoc.findMany({ where: { tipo, situacao: "SUBSTITUIDA" }, select: { contratoId: true, texto: true } });
  const ids = [...new Set(ms.filter((m) => m.contratoId && m.texto && mesmoTexto(m.texto, texto)).map((m) => m.contratoId))];
  if (ids.length !== 1) return null;
  const ant = (await prisma.finContratoDoc.findMany({ where: { tipo, situacao: "ASSINADO", contratoId: ids[0] }, select: { id: true, texto: true, conteudo: true, dataDoc: true, novoVencimento: true } }))
    .find((a) => a.texto && ms.some((m) => m.contratoId === ids[0] && m.texto && mesmoTexto(m.texto, a.texto) && mesmoTexto(m.texto, texto)));
  if (!ant || assinaturasDigitais(Buffer.from(ant.conteudo, "base64")) >= n) return null;
  const r = await guardarDoc({ contratoId: ids[0], tipo, nome, buf, dataDoc: isoD(ant.dataDoc), novoVencimento: isoD(ant.novoVencimento) }, quem);
  if (r.error || r.repetido) return null;
  await prisma.finContratoDoc.update({ where: { id: ant.id }, data: { situacao: "SUBSTITUIDA" } });
  return (await prisma.finContrato.findUnique({ where: { id: ids[0] }, select: { nome: true } }))?.nome || "mútuo";
}

// recebe um arquivo do celular: linha de resposta, ou null quando não é documento de mútuo
export async function receberDocMutuo({ buf, mime, nome, texto, hash }, u, quem) {
  const tipo = tipoDocMutuo(texto); if (!tipo) return null;
  const x = await identificar(texto, tipo);
  if (!x.contrato && tipo === "PROMISSORIA") return null;   // promissória de outro assunto
  const nomeOk = `${String(nome || "documento").replace(/\.\w{3,4}$/, "")}.${mime === "application/pdf" ? "pdf" : "jpg"}`, h = createHash("sha256").update(buf).digest("hex");
  const ja = await prisma.finContratoDoc.findFirst({ where: { hash: h, situacao: "ASSINADO" }, select: { nome: true, contratoId: true } });
  if (ja) return `ℹ️ ${oQue[tipo]}: este arquivo já está no mútuo.`;
  if (await prisma.finComprovanteEnvio.findFirst({ where: { hashArquivo: hash || h, status: "MUTUO" }, select: { id: true } })) return `ℹ️ ${oQue[tipo]}: já está em Mútuos, esperando confirmação.`;
  const n = mime === "application/pdf" ? assinaturasDigitais(buf) : 0, motivos = [];
  // v1794 — o documento já foi arquivado com menos assinaturas: a via completa toma o lugar
  if (n >= 2 && tipo !== "CONTRATO") { const r = await completarVia({ tipo, texto, buf, nome: nomeOk, n }, `${quem} (CELULAR)`); if (r) return `✅ ${oQue[tipo]} com as ${n} assinaturas anexado: ${r}. Ficou no lugar da via anterior.`; }
  if (!x.contrato) motivos.push("não identifiquei o mútuo pelas partes e pelo valor");
  else if (!x.certo) motivos.push(x.minuta ? "o texto não é igual ao do documento gerado pelo sistema" : tipo === "CONTRATO" ? (x.unico ? "esse mútuo já tem contrato assinado" : "mais de um mútuo pode ser o deste contrato") : "não há documento gerado esperando esta assinatura");
  if (n < 2) motivos.push(n ? "só encontrei uma assinatura digital" : "não encontrei assinatura digital: confira se está assinado");
  if (tipo === "QUITACAO" && x.contrato && !(await temComprovantePrincipal(x.contrato.id))) motivos.push("falta o comprovante de pagamento do principal");
  if (!motivos.length) {
    const minuta = x.minuta || (tipo === "CONTRATO" ? await prisma.finContratoDoc.findFirst({ where: { contratoId: x.contrato.id, tipo, situacao: "MINUTA" }, select: { id: true } }) : null);
    const r = await arquivar({ tipo, contratoId: x.contrato.id, minutaId: minuta?.id, nome: nomeOk, buf }, `${quem} (CELULAR)`);
    if (!r.error) return `✅ ${oQue[tipo]} assinado anexado: ${r.consolidado || x.contrato.nome}.${r.consolidado ? " As operações viraram um contrato só." : r.aplicado ? ` Novo vencimento: ${dBR(x.novo)}.` : ""}`;
    motivos.push(r.error);
  }
  const motivo = `${motivos.join("; ")}.`, m1 = motivo[0].toUpperCase() + motivo.slice(1);
  await prisma.finComprovanteEnvio.create({ data: { status: "MUTUO", usuarioId: u.id, enviadoPor: quem, nome: nomeOk, mime, tamanho: buf.length, conteudo: buf.toString("base64"), hashArquivo: hash || h, dados: { tipo, contratoId: x.contrato?.id || null, minutaId: x.minuta?.id || null, novo: x.novo || null, assinaturas: n }, motivo: m1 } });
  return `🟡 ${oQue[tipo]}${x.contrato ? ` · ${x.contrato.nome}` : ""}: confirme em Mútuos. ${m1}`;
}

/* ---------- confirmação na página de Mútuos ---------- */
export async function listarDocsCel() {
  const l = await prisma.finComprovanteEnvio.findMany({ where: { status: "MUTUO" }, orderBy: { createdAt: "desc" }, select: { id: true, nome: true, mime: true, dados: true, motivo: true, enviadoPor: true, createdAt: true } });
  return l.map(({ dados, ...x }) => ({ ...x, ...(dados || {}) , id: x.id }));
}
export async function confirmarDocCel(b, quem) {
  const p = await prisma.finComprovanteEnvio.findUnique({ where: { id: Number(b.id) || 0 } });
  if (!p || p.status !== "MUTUO") return { error: "Documento não está mais esperando confirmação." };
  const tipo = b.tipo, contratoId = Number(b.contratoId) || 0;
  if (!oQue[tipo] && tipo !== "OUTRO") return { error: "Escolha o tipo do documento." };
  if (!(await prisma.finContrato.count({ where: { id: contratoId, tipo: "MUTUO" } }))) return { error: "Escolha o mútuo." };
  // minuta do mesmo tipo nesse contrato: o arquivo é ela assinada (aditivo: só se o vencimento for o mesmo)
  const ms = await prisma.finContratoDoc.findMany({ where: { tipo, situacao: "MINUTA" }, select: { id: true, contratoId: true, novoVencimento: true } }), cons = tipo === "CONSOLIDACAO" ? await consolidacoes() : null;
  const m = ms.find((y) => (cons ? cons.get(y.id)?.ids.includes(contratoId) : y.contratoId === contratoId) && (tipo !== "ADITIVO" || !b.novoVencimento || isoD(y.novoVencimento) === String(b.novoVencimento).slice(0, 10)));
  const r = await arquivar({ tipo, contratoId, minutaId: m?.id, nome: p.nome, buf: Buffer.from(p.conteudo, "base64"), dataDoc: b.dataDoc || null, novoVencimento: b.novoVencimento || null }, quem);
  if (r.error) {
    const b2 = Buffer.from(p.conteudo, "base64"), via = p.mime === "application/pdf" && tipo !== "CONTRATO" ? await completarVia({ tipo, texto: await textoDoArquivo(b2, p.mime, p.nome), buf: b2, nome: p.nome, n: assinaturasDigitais(b2) }, quem) : null;
    if (!via) return r;
  }
  await prisma.finComprovanteEnvio.update({ where: { id: p.id }, data: { status: "BAIXADO", conteudo: "", whatsStatus: "IGNORADO", resolvidoPor: quem, resolvidoEm: new Date() } });
  return { ok: true, consolidado: r.consolidado || null, aplicado: !!r.aplicado };
}
export async function rejeitarDocCel(id) {
  const r = await prisma.finComprovanteEnvio.deleteMany({ where: { id: Number(id) || 0, status: "MUTUO" } });
  return r.count ? { ok: true } : { error: "Documento não está mais esperando confirmação." };
}

/* ---------- comprovantes: a conta de mútuo de quem recebeu ---------- */
// o fornecedor da conta é só o primeiro nome ("GABRIEL"); o comprovante traz o nome completo e o CPF (às vezes mascarado)
export function ehDoMutuante(c, p) {
  if (!p?.nome) return false;
  const d = so(c.documento), pd = so(p.doc), a = esp(c.favorecido), b = esp(p.nome);
  if (d.length >= 11 && pd.length >= 11) return d === pd;
  const nome = !!a && !!b && (a === b || (a.split(" ").length > 1 && (` ${b} `.startsWith(` ${a} `) || a.split(" ").every((w) => b.split(" ").includes(w)))));
  if (d.length === 6 && pd.length === 11) return pd.slice(3, 9) === d && (!a || nome || b.split(" ")[0] === a.split(" ")[0]);
  return nome;
}
async function contasDeMutuo(filtro) {
  const contratos = await contratosMutuo(), lig = await ligacoesDeConta(), pagos = await pagoEmPartes(lig), meus = new Set(contratos.filter(filtro).map((x) => x.id));
  if (!meus.size) return [];
  const ts = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", status: { in: ["ABERTO", "PAGO"] }, OR: [{ id: { in: contratos.map((x) => x.quitacaoTituloId).filter(Boolean) } }, { titulo: { contains: "MUTUO", mode: "insensitive" } }, { titulo: { contains: "MÚTUO", mode: "insensitive" } }] }, select: { id: true, tipo: true, titulo: true, parceiro: true, valor: true, vencimento: true, status: true, documento: true, dataPagamento: true }, orderBy: { vencimento: "asc" } });
  return ts.map((t) => ({ t, cs: contratosDaConta(t, contratos, lig).filter((x) => meus.has(x.id)) })).filter((x) => x.cs.length)
    .map(({ t, cs }) => ({ k: `T:${t.id}`, id: t.id, titulo: t.titulo, parceiro: t.parceiro, nomes: [t.parceiro, cs[0].partes?.mutuante?.nome].filter(Boolean), valor: Number(t.valor), vencimento: isoD(t.vencimento), dataPagamento: isoD(t.dataPagamento), status: t.status, finalidade: finalidadeDaConta(t), mutuo: true,
      partes: cs.filter((x) => !x.quitado).map((x) => ({ contratoId: x.id, op: opDe(x), quem: `${pri(x.partes?.mutuante?.nome || x.credor)} → ${pri(x.partes?.mutuario?.nome)}`, falta: Math.round((Number(x.capital) - (pagos.get(x.id) || 0)) * 100) / 100 })) }));
}
const pri = (n) => { const x = String(n || "").trim().split(/\s+/)[0]; return x ? x[0].toUpperCase() + x.slice(1).toLowerCase() : "?"; };
export async function contasDoFavorecido(c) {
  if (!c?.valor || c.propria) return [];
  return (await contasDeMutuo((x) => ehDoMutuante(c, x.partes?.mutuante))).flatMap((o) => porMutuo(o, c));
}
// v1795 — pagamento menor que a conta do principal: uma opção por mútuo, com o que falta em cada um
export function porMutuo(o, c) {
  if (o.finalidade !== "PRINCIPAL" || o.status !== "ABERTO" || !(c.valor < o.valor - 0.005) || o.partes.length < 2) return [o];
  return o.partes.filter((x) => c.valor <= x.falta + 0.005).map((x) => ({ ...o, k: `T:${o.id}:${x.contratoId}`, contratoId: x.contratoId, falta: x.falta, titulo: `${o.titulo} · OP ${String(x.op).padStart(2, "0")} (${x.quem}) · falta ${brl(x.falta)}` }));
}
// destinatário não lido na foto: principal de mútuo em aberto perto da data (para escolher, nunca sozinho)
export async function principaisAbertos(c) {
  if (!c?.valor || !c.data) return [];
  return (await contasDeMutuo(() => true)).filter((o) => o.finalidade === "PRINCIPAL" && o.status === "ABERTO" && c.valor <= o.valor + 0.005 && dias(o.vencimento, c.data) <= 15).flatMap((o) => porMutuo(o, c));
}
export async function principaisDaConta(ids) {
  return (await contasDeMutuo(() => true)).filter((o) => ids.includes(o.id)).flatMap((o) => porMutuo(o, { valor: 0.01 })).filter((o) => o.contratoId);
}
// melhor conta em aberto: mesmo valor (a mais antiga perto da data); senão o mútuo que este pagamento completa;
// senão a única liquidação do principal. Com mais de um mútuo possível, quem confirma escolhe.
export function contaSugerida(c, l) {
  const ab = l.filter((o) => o.status === "ABERTO" && (!c.data || o.vencimento <= isoD(new Date(+dUTC(c.data) + 20 * 864e5)))), pr = ab.filter((o) => o.finalidade === "PRINCIPAL" && c.valor < o.valor - 0.005);
  const igual = ab.find((o) => !o.contratoId && Math.abs(o.valor - c.valor) < 0.005); if (igual) return igual;
  const fecha = pr.filter((o) => o.contratoId && Math.abs(o.falta - c.valor) < 0.005); if (fecha.length === 1) return fecha[0];
  return pr.length === 1 ? pr[0] : null;
}
export const variosMutuos = (c, l) => !contaSugerida(c, l) && l.filter((o) => o.contratoId).length > 1;
// conta já paga com o mesmo valor e data (até 3 dias), ainda sem comprovante: o arquivo só é anexado
export async function pagaSemComprovante(c, l) {
  if (!c.data) return null;
  const ps = l.filter((o) => o.status === "PAGO" && o.dataPagamento && Math.abs(o.valor - c.valor) < 0.005 && dias(o.dataPagamento, c.data) <= 3), out = [];
  for (const o of ps) if (!(await prisma.finTituloAnexo.count({ where: { tituloId: o.id, OR: [{ tipo: "comprovante" }, { nome: { startsWith: "COMPROVANTE" } }] } }))) out.push(o);
  return out.length === 1 ? out[0] : null;
}
// dinheiro que o mutuante depositou: comprovante do depósito, no contrato daquele valor e data
export async function depositoDoMutuo(c, texto) {
  if (!c?.valor || !c.data) return null;
  const txt = cola(texto), dig = so(texto);
  const l = (await contratosMutuo()).filter((x) => x.partes?.mutuante && Math.abs(Number(x.capital) - c.valor) < 0.005 && x.dataContrato && dias(isoD(x.dataContrato), c.data) <= 3 && !ehDoMutuante(c, x.partes.mutuante) && ehDoMutuante(c, x.partes.mutuario) && temPessoa(x.partes.mutuante, dig, txt));
  return l.length === 1 ? l[0] : null;
}
