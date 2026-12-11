// v1437 — Multipag Bradesco: pagamento de salários em conta-salário.
//   1) PDF "Comprovante de inclusão de pagamento Multipag" (lote enviado pelo Net Empresa): separa o comprovante de cada
//      funcionário, baixa a conta dele (lançamento por pessoa da folha / adiantamento / 13º) e anexa o comprovante.
//   2) Retorno CNAB 240 do Multipag (.RET, segmentos A/B/Z): confirma cada pagamento, anexa o retorno na conta da pessoa
//      e marca "retorno do banco recebido" (ou rejeitado, com o motivo).
import { createHash } from "crypto";
import { prisma } from "@/lib/prisma";
import { normRegra } from "@/lib/fin";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sha = (s) => createHash("sha256").update(s).digest("hex");
const brl = (v) => `R$ ${r2(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const num = (s) => { const t = String(s || "").replace(/[^\d,.-]/g, ""); return r2(Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t)); };
const dataBR = (s) => { const m = String(s || "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const ddmmaaaa = (s) => (/^\d{8}$/.test(s) && s !== "00000000" ? `${s.slice(4, 8)}-${s.slice(2, 4)}-${s.slice(0, 2)}` : null);
const dataUTC = (iso) => new Date(`${iso}T00:00:00.000Z`);

// chave da conta bancária: agência + número da conta, sem zeros à esquerda e sem dígito ("1408|63164")
export function chaveConta(agencia, conta) {
  const a = String(agencia || "").replace(/\D/g, ""), c = String(conta || "").split("-")[0].replace(/\D/g, "");
  return a && c ? `${Number(a)}|${Number(c)}` : null;
}
const palavras = (s) => normRegra(s).split(" ").filter((w) => w.length >= 3 && !["DOS", "DAS", "DES"].includes(w));
// mesmo nome: todas as palavras de um aparecem no outro (nome da folha pode ser o completo ou o reduzido)
export function mesmoNome(a, b) {
  const pa = palavras(a), pb = palavras(b);
  if (!pa.length || !pb.length) return false;
  // o retorno corta o nome em 30 letras ("DE CARVALH"): palavra cortada vale como começo da outra
  const igual = (w, x) => w === x || (w.length >= 4 && x.startsWith(w)) || (x.length >= 4 && w.startsWith(x));
  return pa.every((w) => pb.some((x) => igual(w, x))) || pb.every((w) => pa.some((x) => igual(w, x)));
}

// ---------- identificação ----------
export const ehMultipagPdf = (t) => /Comprovante\s+de\s+inclus[ãa]o\s+de\s+pagamento\s+Multipag/i.test(String(t || ""));
const linhasDe = (txt) => String(txt || "").split(/\r?\n/).map((l) => l.replace(/\r$/, "")).filter((l) => l.trim());
export function ehRetornoMultipag(txt) {
  const ls = linhasDe(txt);
  const h = ls[0] || "";
  return /^\d{3}0000/.test(h) && h[7] === "0" && h[142] === "2" && ls.some((l) => l[7] === "3" && l[13] === "A");
}

// ---------- PDF do lote ----------
const RX_LINHA = /^(.+?)\s+(\d{3,5})\s*\|\s*(\d+)\s*-\s*(\d+)\s+R\$\s*([\d.]+,\d{2})\s*$/;
const MARGEM = 14;   // a faixa cinza da linha do nome começa ~14 pt acima da linha de base

// texto do PDF em linhas posicionadas: [{ p, y, t }] na ordem de leitura
async function linhasPosicionadas(buf) {
  const { linhasPdf, col } = await import("@/lib/finParse");
  const pags = await linhasPdf(buf);
  const seq = [];
  pags.forEach((ls, p) => ls.forEach((l) => seq.push({ p, y: l.y, t: col(l, -1e9, 1e9) })));
  return { seq, nPags: pags.length };
}

// lê o lote: [{ nome, agencia, conta, dv, valor, finalidade, dataDebito, operacao, tipoConta, inicio:{p,y}, fim:{p,y}|null }]
export async function lerMultipagPdf(buf) {
  const { seq } = await linhasPosicionadas(buf);
  const ini = seq.map((l, i) => (RX_LINHA.test(l.t) ? i : -1)).filter((i) => i >= 0);
  const out = [];
  ini.forEach((i0, k) => {
    const i1 = k + 1 < ini.length ? ini[k + 1] : seq.length;
    const m = seq[i0].t.match(RX_LINHA);
    const corpo = seq.slice(i0 + 1, i1).map((l) => l.t);
    const campo = (rx) => { for (const t of corpo) { const x = t.match(rx); if (x) return x[1].trim(); } return null; };
    const valorCorpo = campo(/^Valor:\s*R\$\s*([\d.]+,\d{2})/i);
    out.push({
      nome: (campo(/^Nome:\s*(.+)$/i) || m[1]).toUpperCase().trim(),
      agencia: m[2], conta: m[3], dv: m[4],
      valor: num(valorCorpo || m[5]),
      valorLinha: num(m[5]),
      finalidade: campo(/^Finalidade:\s*(.+)$/i) || null,
      dataDebito: dataBR(campo(/^Data do d[ée]bito:\s*(.+)$/i)),
      operacao: (campo(/^Data da Opera[çc][ãa]o:\s*(.+)$/i) || "").trim() || null,
      tipoConta: campo(/Tipo:\s*(.+)$/i) || null,
      inicio: { p: seq[i0].p, y: seq[i0].y },
      fim: k + 1 < ini.length ? { p: seq[i1].p, y: seq[i1].y } : null,
    });
  });
  return out;
}

// recorta o comprovante de cada pagamento num PDF próprio (uma página só, mesmo quando ele passa de uma página para outra)
export async function recortarComprovantes(buf, pagamentos) {
  const { PDFDocument } = await import("pdf-lib");
  const src = await PDFDocument.load(buf, { ignoreEncryption: true });
  const pages = src.getPages();
  const res = [];
  for (const pg of pagamentos) {
    try {
      const partes = [];
      const pFim = pg.fim ? pg.fim.p : pages.length - 1;
      for (let p = pg.inicio.p; p <= pFim; p++) {
        const mb = pages[p].getMediaBox();
        const top = p === pg.inicio.p ? Math.min(mb.y + mb.height, pg.inicio.y + MARGEM) : mb.y + mb.height;
        const bottom = pg.fim && p === pg.fim.p ? pg.fim.y + MARGEM : mb.y;
        if (top - bottom > 4) partes.push({ p, box: { left: mb.x, right: mb.x + mb.width, bottom, top } });
      }
      const out = await PDFDocument.create();
      const W = Math.max(...partes.map((x) => x.box.right - x.box.left));
      const H = partes.reduce((s, x) => s + (x.box.top - x.box.bottom), 0);
      const folha = out.addPage([W, H]);
      let y = H;
      for (const x of partes) {
        const emb = await out.embedPage(pages[x.p], x.box);
        const h = x.box.top - x.box.bottom;
        y -= h;
        folha.drawPage(emb, { x: 0, y, width: x.box.right - x.box.left, height: h });
      }
      res.push(Buffer.from(await out.save()).toString("base64"));
    } catch { res.push(null); }
  }
  return res;
}

// ---------- retorno CNAB 240 ----------
export const OCORRENCIAS = {
  "00": "Crédito ou débito efetivado", "01": "Insuficiência de fundos", "02": "Crédito ou débito cancelado pelo pagador", "03": "Débito autorizado pela agência",
  AA: "Controle inválido", AB: "Tipo de operação inválido", AC: "Tipo de serviço inválido", AD: "Forma de lançamento inválida", AE: "Tipo/número de inscrição inválido",
  AF: "Código de convênio inválido", AG: "Agência/conta corrente/DV inválido", AH: "Nº sequencial do registro no lote inválido", AI: "Código de segmento de detalhe inválido",
  AJ: "Tipo de movimento inválido", AK: "Código da câmara de compensação do favorecido inválido", AL: "Código do banco favorecido inválido",
  AM: "Agência do favorecido inválida", AN: "Conta corrente/DV do favorecido inválido", AO: "Nome do favorecido não informado", AP: "Data do lançamento inválida",
  AQ: "Tipo/quantidade da moeda inválido", AR: "Valor do lançamento inválido", AS: "Aviso ao favorecido — identificação inválida", AT: "Tipo/número de inscrição do favorecido inválido",
  BD: "Inclusão efetuada com sucesso (agendado)", BE: "Alteração efetuada com sucesso", BF: "Exclusão efetuada com sucesso",
  HA: "Lote não aceito", HB: "Inscrição da empresa inválida para o contrato", HC: "Convênio com a empresa inexistente/inválido para o contrato",
  HD: "Agência/conta corrente da empresa inexistente/inválido para o contrato", HE: "Tipo de serviço inválido para o contrato", HF: "Conta corrente da empresa com saldo insuficiente",
  ZA: "Agência/conta do favorecido substituída", ZF: "Conta salário — favorecido não é funcionário da empresa",
};
const codigos = (s) => (String(s || "").match(/.{1,2}/g) || []).map((x) => x.trim()).filter(Boolean);
export function situacaoRetorno(oc) {
  const cs = codigos(oc);
  if (cs.includes("00")) return "PAGO";
  if (cs.length && cs.every((c) => ["BD", "BE", "03"].includes(c))) return "AGENDADO";
  return "REJEITADO";
}
export const descOcorrencias = (oc) => codigos(oc).map((c) => `${c} ${OCORRENCIAS[c] || "ocorrência não cadastrada"}`).join(" · ");

export function lerRetornoMultipag(txt) {
  const ls = linhasDe(txt);
  const h = ls[0] || "";
  const r = {
    banco: h.slice(0, 3), cnpj: h.slice(18, 32), empresa: h.slice(72, 102).trim(), dataArquivo: ddmmaaaa(h.slice(143, 151)),
    hora: /^\d{6}$/.test(h.slice(151, 157)) ? `${h.slice(151, 153)}:${h.slice(153, 155)}` : null, nsa: String(Number(h.slice(157, 163)) || ""), pagamentos: [],
  };
  let atual = null;
  for (const l of ls) {
    if (l[7] !== "3") continue;
    const seg = l[13];
    if (seg === "A") {
      const oc = l.slice(230, 240);
      atual = {
        lote: l.slice(3, 7), registro: l.slice(8, 13), banco: l.slice(20, 23), agencia: String(Number(l.slice(23, 28))), conta: String(Number(l.slice(29, 41))),
        dv: `${l.slice(41, 42)}${l.slice(42, 43)}`.trim(), nome: l.slice(43, 73).trim(), seuNumero: l.slice(73, 93).trim(),
        dataPagamento: ddmmaaaa(l.slice(93, 101)), valor: r2(Number(l.slice(119, 134)) / 100), nossoNumero: l.slice(134, 154).trim(),
        dataReal: ddmmaaaa(l.slice(154, 162)), valorReal: r2(Number(l.slice(162, 177)) / 100),
        ocorrencias: codigos(oc).join(""), situacao: situacaoRetorno(oc), descricao: descOcorrencias(oc), cpf: null, autenticacao: null,
      };
      r.pagamentos.push(atual);
    } else if (seg === "B" && atual) {
      const d = l.slice(18, 32).replace(/\D/g, "");
      atual.cpf = l[17] === "1" ? d.slice(-11) : d;
    } else if (seg === "Z" && atual) {
      atual.autenticacao = l.slice(78, 103).trim() || l.slice(14, 78).trim() || null;
    }
  }
  return r;
}

// ---------- casamento com as contas ----------
const PREFIXO_13 = /13\s*[º°O]?\s*SAL|D[EÉ]CIMO/;
// a finalidade do Multipag combina com a conta? (13º ↔ conta do 13º; adiantamento ↔ adiantamento; salário ↔ folha)
function combinaFinalidade(fin, tituloNome, grupo) {
  const f = normRegra(fin || ""), t = normRegra(tituloNome || "").replace(/º/g, "O");
  if (!f) return 0;
  const t13 = PREFIXO_13.test(t) || /13/.test(t);
  if (/13|DECIMO/.test(f)) return t13 ? 2 : -2;
  if (/ADIANT/.test(f)) return !t13 && (grupo === "ADIANTAMENTO" || /ADIANT/.test(t)) ? 2 : -1;
  if (/SALARIO|FOLHA|PAGAMENTO/.test(f)) return !t13 && grupo === "FOLHA" ? 1 : 0;
  return 0;
}

async function fichasPorConta() {
  const fichas = await prisma.rhFuncionario.findMany({ select: { pessoaId: true, nomeCompleto: true, dados: true } }).catch(() => []);
  const m = {};
  for (const f of fichas) {
    const d = f.dados && typeof f.dados === "object" ? f.dados : {};
    const k = chaveConta(d.csAgencia, d.csConta);
    if (k) m[k] = f;
  }
  return m;
}

const SEL_ITEM = { id: true, tituloId: true, grupo: true, nome: true, valor: true, pago: true, dataPagamento: true, pgtoBanco: true,
  titulo: { select: { id: true, titulo: true, vencimento: true, status: true, competencia: true } } };

async function candidatos(data) {
  const d = data ? dataUTC(data) : new Date();
  const de = new Date(d.getTime() - 50 * 864e5), ate = new Date(d.getTime() + 50 * 864e5);
  const itens = await prisma.finSemanaItem.findMany({
    where: { grupo: { in: ["FOLHA", "ADIANTAMENTO", "FERIAS"] }, titulo: { tipo: "PAGAR", status: { not: "CANCELADO" }, vencimento: { gte: de, lte: ate } } },
    select: SEL_ITEM,
  });
  const titulos = await prisma.finTitulo.findMany({
    where: { tipo: "PAGAR", status: { not: "CANCELADO" }, vencimento: { gte: de, lte: ate }, semanaItens: { none: {} } },
    select: { id: true, titulo: true, parceiro: true, valor: true, vencimento: true, status: true, pgtoBanco: true },
  });
  return { itens, titulos };
}

// melhor conta para um pagamento { nome, agencia, conta, valor, data, finalidade }
function escolher(pg, nomes, { itens, titulos }, usados) {
  const dias = (v) => (pg.data && v ? Math.abs(+dataUTC(pg.data) - +new Date(v)) / 864e5 : 30);
  const ck = chaveConta(pg.agencia, pg.conta);
  const notaI = (it) => {
    const pb = it.pgtoBanco && typeof it.pgtoBanco === "object" ? it.pgtoBanco : null;
    const mesmaConta = pb && pb.chave === ck && Math.abs(Number(pb.valor) - pg.valor) < 0.005;
    if (!mesmaConta && !nomes.some((n) => mesmoNome(n, it.nome))) return -99;
    let n = mesmaConta ? 6 : 3;
    if (Math.abs(Number(it.valor) - pg.valor) < 0.005) n += 3; else n -= 2;
    n += combinaFinalidade(pg.finalidade, it.titulo?.titulo, it.grupo);
    if (!it.pago) n += 0.5;
    return n - dias(it.titulo?.vencimento) / 100;
  };
  const i = itens.filter((x) => !usados.has(`I${x.id}`)).map((x) => ({ x, n: notaI(x) })).filter((o) => o.n > 0).sort((a, b) => b.n - a.n)[0];
  if (i) return { tipo: "ITEM", item: i.x, valorBate: Math.abs(Number(i.x.valor) - pg.valor) < 0.005 };
  const t = titulos.filter((x) => !usados.has(`T${x.id}`) && Math.abs(Number(x.valor) - pg.valor) < 0.005 && nomes.some((n) => mesmoNome(n, x.parceiro) || mesmoNome(n, x.titulo)))
    .sort((a, b) => dias(a.vencimento) - dias(b.vencimento))[0];
  if (t) return { tipo: "TITULO", titulo: t, valorBate: true };
  return null;
}

const saidaAlvo = (a) => !a ? null : a.tipo === "ITEM"
  ? { tipo: "ITEM", itemId: a.item.id, tituloId: a.item.tituloId, conta: a.item.titulo?.titulo, pessoa: a.item.nome, valor: Number(a.item.valor), pago: a.item.pago, vencimento: a.item.titulo?.vencimento, valorBate: a.valorBate }
  : { tipo: "TITULO", tituloId: a.titulo.id, conta: a.titulo.titulo, pessoa: a.titulo.parceiro, valor: Number(a.titulo.valor), pago: a.titulo.status === "PAGO", vencimento: a.titulo.vencimento, valorBate: true };

// ---------- PDF: analisar / aplicar ----------
const chavePdf = (p) => `MULTIPAG|${chaveConta(p.agencia, p.conta)}|${p.valor.toFixed(2)}|${p.dataDebito}|${normRegra(p.finalidade || "")}`;

export async function processarPdf(arquivo, { aplicar = false, quem } = {}) {
  const buf = Buffer.from(arquivo.conteudo, "base64");
  const pags = await lerMultipagPdf(buf);
  if (!pags.length) return { ok: false, erro: "Não achei nenhum pagamento no PDF do Multipag." };
  const { chaveHash } = await import("@/lib/finComprovantes");
  const porConta = await fichasPorConta();
  const cands = await candidatos(pags.find((p) => p.dataDebito)?.dataDebito);
  const recortes = aplicar ? await recortarComprovantes(buf, pags) : [];
  const usados = new Set(), linhas = [];
  for (const [k, p] of pags.entries()) {
    const ficha = porConta[chaveConta(p.agencia, p.conta)] || null;
    const nomes = [p.nome, ficha?.nomeCompleto].filter(Boolean);
    const alvo = escolher({ ...p, data: p.dataDebito }, nomes, cands, usados);
    if (alvo) usados.add(alvo.tipo === "ITEM" ? `I${alvo.item.id}` : `T${alvo.titulo.id}`);
    const hash = chaveHash(chavePdf(p));
    const ja = await prisma.finTituloAnexo.findFirst({ where: { hash, titulo: { status: { not: "CANCELADO" } } }, select: { id: true } });
    const ln = { nome: p.nome, agencia: p.agencia, conta: `${p.conta}-${p.dv}`, valor: p.valor, finalidade: p.finalidade, dataDebito: p.dataDebito,
      cadastro: ficha ? "CONTA DO CADASTRO" : "SEM CONTA NO CADASTRO", alvo: saidaAlvo(alvo), situacao: "", obs: "" };
    if (ja) ln.situacao = "JÁ IMPORTADO";
    else if (!alvo) { ln.situacao = "SEM CONTA"; ln.obs = "Nenhuma conta a pagar (salário, adiantamento ou 13º) dessa pessoa perto dessa data."; }
    else if (!alvo.valorBate) { ln.situacao = "VALOR DIFERENTE"; ln.obs = `Conta de ${brl(saidaAlvo(alvo).valor)} — confira e baixe à mão.`; }
    else ln.situacao = saidaAlvo(alvo).pago ? "SÓ ANEXAR" : "BAIXAR";
    if (aplicar && ["BAIXAR", "SÓ ANEXAR"].includes(ln.situacao)) {
      try {
        const conteudo = recortes[k] || arquivo.conteudo;
        const nomeArq = `MULTIPAG ${String(p.dataDebito || "").split("-").reverse().join("-")} ${p.nome.slice(0, 50)}.pdf`.replace(/[\\/:*?"<>|]/g, "");
        const pgto = { via: "MULTIPAG", banco: "BRADESCO", chave: chaveConta(p.agencia, p.conta), agencia: p.agencia, conta: p.conta, dv: p.dv, nome: p.nome,
          valor: p.valor, finalidade: p.finalidade, dataDebito: p.dataDebito, operacao: p.operacao, incluidoEm: new Date().toISOString(), incluidoPor: quem || null, retorno: null };
        if (alvo.tipo === "ITEM") {
          const it = alvo.item;
          if (!it.pago) {
            const { baixarItemPorValor } = await import("@/lib/finSemana");
            const r = await baixarItemPorValor({ itemId: it.id, data: p.dataDebito, valor: p.valor, observacao: `MULTIPAG CONTA SALÁRIO ${p.agencia}/${p.conta}-${p.dv}`, quem });
            if (!r.ok) throw new Error(r.erro || "não consegui baixar");
          }
          await prisma.finSemanaItem.update({ where: { id: it.id }, data: { pgtoBanco: { ...(it.pgtoBanco || {}), ...pgto, retorno: it.pgtoBanco?.retorno || null } } });
          await prisma.finTituloAnexo.create({ data: { tituloId: it.tituloId, semanaItemId: it.id, nome: nomeArq, mime: "application/pdf", tamanho: Math.floor(conteudo.length * 3 / 4), conteudo, hash, criadoPorNome: quem || null } });
          ln.situacao = it.pago ? "ANEXADO" : "BAIXADO";
        } else {
          const t = alvo.titulo;
          if (t.status === "ABERTO") {
            const { baixarComprovantes } = await import("@/lib/finComprovantes");
            const r = await baixarComprovantes([{ tituloId: t.id, arquivo: nomeArq, pagina: 1, data: p.dataDebito, valor: p.valor, tipo: "MULTIPAG", favorecido: p.nome, chave: chavePdf(p) }],
              [{ nome: nomeArq, conteudo, mime: "application/pdf", separado: true }], { quem });
            if (!r.baixadas) throw new Error(r.erros[0] || r.linhas[0] || "não consegui baixar");
          } else {
            await prisma.finTituloAnexo.create({ data: { tituloId: t.id, nome: nomeArq, mime: "application/pdf", tamanho: Math.floor(conteudo.length * 3 / 4), conteudo, hash, criadoPorNome: quem || null } });
          }
          await prisma.finTitulo.update({ where: { id: t.id }, data: { pgtoBanco: pgto } });
          ln.situacao = t.status === "ABERTO" ? "BAIXADO" : "ANEXADO";
        }
      } catch (e) { ln.situacao = "ERRO"; ln.obs = e.message; }
    }
    linhas.push(ln);
  }
  return { ok: true, tipo: "PDF", arquivo: arquivo.nome, total: r2(pags.reduce((s, p) => s + p.valor, 0)), linhas };
}

// ---------- retorno: analisar / aplicar ----------
export async function processarRetorno(arquivo, { aplicar = false, quem } = {}) {
  const buf = Buffer.from(arquivo.conteudo, "base64");
  let txt = buf.toString("utf8");
  if (txt.includes("\uFFFD")) txt = buf.toString("latin1");
  if (!ehRetornoMultipag(txt)) return { ok: false, erro: "O arquivo não é um retorno de pagamentos (CNAB 240 do Multipag)." };
  const ret = lerRetornoMultipag(txt);
  const { chaveHash } = await import("@/lib/finComprovantes");
  const hArq = sha(buf.toString("base64"));
  const porConta = await fichasPorConta();
  const cands = await candidatos(ret.pagamentos.find((p) => p.dataReal || p.dataPagamento)?.dataReal || ret.dataArquivo);
  const usados = new Set(), linhas = [];
  for (const p of ret.pagamentos) {
    const ficha = porConta[chaveConta(p.agencia, p.conta)] || null;
    const nomes = [p.nome, ficha?.nomeCompleto].filter(Boolean);
    const data = p.dataReal || p.dataPagamento;
    const alvo = escolher({ ...p, data, finalidade: null }, nomes, cands, usados);
    if (alvo) usados.add(alvo.tipo === "ITEM" ? `I${alvo.item.id}` : `T${alvo.titulo.id}`);
    const sa = saidaAlvo(alvo);
    const hash = chaveHash(`MULTIPAGRET|${hArq}|${p.lote}|${p.registro}`);
    const ja = await prisma.finTituloAnexo.findFirst({ where: { hash }, select: { id: true } });
    const ln = { nome: p.nome, agencia: p.agencia, conta: `${p.conta}${p.dv ? `-${p.dv}` : ""}`, valor: p.valorReal || p.valor, data, ocorrencias: p.ocorrencias,
      retorno: p.situacao, descricao: p.descricao, autenticacao: p.autenticacao, alvo: sa, situacao: "", obs: "" };
    if (ja) ln.situacao = "JÁ IMPORTADO";
    else if (!alvo) { ln.situacao = "SEM CONTA"; ln.obs = "Nenhuma conta a pagar dessa pessoa perto dessa data."; }
    else if (!alvo.valorBate) { ln.situacao = "VALOR DIFERENTE"; ln.obs = `Conta de ${brl(sa.valor)}.`; }
    else ln.situacao = p.situacao === "PAGO" && !sa.pago ? "BAIXAR E CONFIRMAR" : "CONFIRMAR";
    if (aplicar && ["BAIXAR E CONFIRMAR", "CONFIRMAR"].includes(ln.situacao)) {
      try {
        const retorno = { arquivo: arquivo.nome, nsa: ret.nsa, dataArquivo: ret.dataArquivo, hora: ret.hora, dataReal: p.dataReal, valorReal: p.valorReal,
          ocorrencias: p.ocorrencias, situacao: p.situacao, descricao: p.descricao, autenticacao: p.autenticacao, nossoNumero: p.nossoNumero, cpf: p.cpf,
          em: new Date().toISOString(), por: quem || null };
        const base = { via: "MULTIPAG", banco: "BRADESCO", chave: chaveConta(p.agencia, p.conta), agencia: p.agencia, conta: p.conta, dv: p.dv, nome: p.nome, valor: p.valor, dataDebito: p.dataPagamento };
        const nomeArq = `RETORNO MULTIPAG ${String(data || "").split("-").reverse().join("-")} ${p.nome.slice(0, 40)}.ret`.replace(/[\\/:*?"<>|]/g, "");
        const anexo = (tituloId, semanaItemId) => prisma.finTituloAnexo.create({ data: { tituloId, semanaItemId: semanaItemId || null, nome: nomeArq, mime: "text/plain",
          tamanho: buf.length, conteudo: buf.toString("base64"), hash, criadoPorNome: quem || null } });
        const obsB = `MULTIPAG CONTA SALÁRIO ${p.agencia}/${p.conta} · RETORNO ${p.ocorrencias}${p.autenticacao ? ` · AUT ${p.autenticacao}` : ""}`;
        if (alvo.tipo === "ITEM") {
          const it = alvo.item;
          if (p.situacao === "PAGO" && !it.pago) {
            const { baixarItemPorValor } = await import("@/lib/finSemana");
            const r = await baixarItemPorValor({ itemId: it.id, data, valor: p.valorReal || p.valor, observacao: obsB, quem });
            if (!r.ok) throw new Error(r.erro || "não consegui baixar");
          }
          const pb = it.pgtoBanco && typeof it.pgtoBanco === "object" ? it.pgtoBanco : {};
          await prisma.finSemanaItem.update({ where: { id: it.id }, data: { pgtoBanco: { ...base, ...pb, retorno } } });
          await anexo(it.tituloId, it.id);
        } else {
          const t = alvo.titulo;
          if (p.situacao === "PAGO" && t.status === "ABERTO") {
            await prisma.finTitulo.update({ where: { id: t.id }, data: { status: "PAGO", dataPagamento: dataUTC(data), valorPago: p.valorReal || p.valor, previsao: false, valorConfirmado: true, atualizadoPorNome: quem || null } });
          }
          const pb = t.pgtoBanco && typeof t.pgtoBanco === "object" ? t.pgtoBanco : {};
          await prisma.finTitulo.update({ where: { id: t.id }, data: { pgtoBanco: { ...base, ...pb, retorno } } });
          await anexo(t.id, null);
        }
        ln.situacao = p.situacao === "PAGO" ? "RETORNO OK" : p.situacao === "AGENDADO" ? "AGENDADO" : "REJEITADO";
      } catch (e) { ln.situacao = "ERRO"; ln.obs = e.message; }
    }
    linhas.push(ln);
  }
  return { ok: true, tipo: "RETORNO", arquivo: arquivo.nome, nsa: ret.nsa, dataArquivo: ret.dataArquivo, total: r2(ret.pagamentos.reduce((s, p) => s + (p.valorReal || p.valor), 0)), linhas };
}

