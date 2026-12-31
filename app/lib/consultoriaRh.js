// v1733 — consultoria de RH (Freccia): mensalidade fixa (custo administrativo) + valor por colaborador e por sócio (custo do funcionário).
//   · parâmetros na Matriz: parametros.consultoriaRH = { fixo de referência no item da Administração, porColaborador, porSocio }
//   · previsão do mês = fixo + soma do valor de cada pessoa ativa (muda sozinha com admissão/desligamento)
//   · fatura (PDF) lida e conferida com a Matriz; boleto (PDF) conferido com a fatura; os dois vão para a conta recorrente do mês
import { calcFuncionario } from "@/lib/matriz";

export const CNPJ_CONSULTORIA = "66889589";
export const PADRAO_CONSULTORIA = { porColaborador: 30, porSocio: 25 };
export const FIXO_INICIAL = 1621;
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const num = (s) => Number(String(s || "").replace(/\./g, "").replace(",", ".")) || 0;
const so = (s) => String(s || "").replace(/\D/g, "");
const rs = (v) => `R$ ${Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dBR = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "?");
const isoBR = (s) => { const m = String(s || "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const nrm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const cap = (s) => String(s || "").replace(/\s+/g, " ").trim();

export const itemConsultoria = (dados) => (dados?.administracao || []).find((i) => i.consultoriaRH) || null;

// conta-caixa da parte variável: a mesma dos benefícios (plano de saúde) de cada setor
export const contaVariavel = (depto) => (depto === "NORT" ? "2156000" : depto === "DIR" || depto === "ADM" ? "2128100" : "2113700");
export const CONTA_FIXO = "2122000";

// ---------------- leitura ----------------
export const ehFatura = (L) => L.some((l) => so(l).includes(CNPJ_CONSULTORIA)) && L.some((l) => /DEPARTAMENTO PESSOAL|POR COLABORADOR/i.test(l)) && L.some((l) => /TOTAL GERAL DA FATURA|^FATURA/i.test(l));
export const ehBoleto = (L) => L.some((l) => so(l).includes(CNPJ_CONSULTORIA)) && L.some((l) => /Local de Pagamento|linha digit[aá]vel|C[oó]digo de pagamento/i.test(l)) && !ehFatura(L);

export function lerFatura(L) {
  const cab = L.map((l) => l.match(/^(\d{2})\/(\d{4})\s+(\d{2}\/\d{2}\/\d{4})$/)).find(Boolean);
  const cp = L.join("\n").match(/Compet[eê]ncia[^\d]*(\d{2})\/(\d{4})/i);
  const ref = cp ? `${cp[2]}-${cp[1]}` : cab ? `${cab[2]}-${cab[1]}` : null;
  const fixos = [], colaboradores = [], totais = [];
  let bloco = "", empresa = "MERIDIAN", total = null;
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (/^SERVI[CÇ]OS FIXOS/i.test(l)) { bloco = "FIXO"; continue; }
    if (/^DEPARTAMENTO PESSOAL/i.test(l)) { bloco = "DP"; continue; }
    if (/^TOTAL GERAL/i.test(l)) { const v = `${l} ${L[i + 1] || ""}`.match(/R\$\s*([\d.]+,\d{2})/); total = v ? num(v[1]) : null; bloco = "FIM"; continue; }
    if (bloco === "DP" && /CNPJ/i.test(l)) { empresa = so(l).includes("55116246") ? "NORT" : "MERIDIAN"; continue; }
    const m = l.match(/^(.*?)\s*R\$\s*([\d.]+,\d{2})$/);
    if (!m) continue;
    if (bloco === "DP" && /^Total\b/i.test(m[1])) { totais.push({ empresa, valor: num(m[2]) }); continue; }
    if (bloco === "FIXO") fixos.push({ desc: cap(m[1]), valor: num(m[2]) });
    if (bloco === "DP") {
      const c = m[1].match(/^(\d{2})\/(\d{4})\s+(.+?)(?:\s*\(([^)]*)\))?$/);
      if (c) colaboradores.push({ comp: `${c[2]}-${c[1]}`, nome: cap(c[3]), obs: c[4] || "", socio: /s[oó]ci/i.test(c[4] || ""), valor: num(m[2]), empresa });
    }
  }
  return { numero: cab ? `${cab[1]}/${cab[2]}` : null, ref, vencimento: cab ? isoBR(cab[3]) : null, fixos, colaboradores, totais, valor: total ?? 0, empresa: "MERIDIAN" };
}

export function lerBoletoRh(L) {
  // a ficha de compensação sai com os dígitos espaçados: junta e pega os 47 da linha digitável
  let linha = null;
  for (const l of L) { const d = so(l); if (d.length >= 47 && d.length <= 52 && !/[A-Za-z]/.test(l)) { linha = d.slice(-47); break; } }
  const t = L.join("\n");
  let vencimento = null, valor = 0;
  if (linha) {
    valor = Number(linha.slice(-10)) / 100;
    const f = Number(linha.slice(33, 37));
    // fator de vencimento: recomeçou em 1000 no dia 22/02/2025
    if (f >= 1000) vencimento = new Date(Date.UTC(2025, 1, 22) + (f - 1000) * 86400000).toISOString().slice(0, 10);
  }
  const imp = t.match(/Valor\s+Vencimento\s*\n\s*R\$\s*([\d.]+,\d{2})\s+(\d{2}\/\d{2}\/\d{4})/i);
  const valorImpresso = imp ? num(imp[1]) : null, vencImpresso = imp ? isoBR(imp[2]) : null;
  const iP = L.findIndex((l) => /^Pagador/i.test(l));
  const pagador = iP >= 0 ? `${L[iP]} ${L[iP + 1] || ""}` : "";
  return { linha, valor: valor || valorImpresso || 0, vencimento: vencimento || vencImpresso, valorImpresso, vencImpresso,
    pagadorCnpj: (pagador.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/) || [])[0] || null, empresa: "MERIDIAN" };
}

// ---------------- nomes: fatura × Matriz ----------------
const PARADAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);
const toks = (s) => nrm(s).split(" ").filter((w) => w && !PARADAS.has(w));
function sim(a, b) {   // iguais ou com 1 letra de diferença (REZENDE = RESENDE, JHONNY = JHONY)
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1;
}
function nota(col, p) {
  const F = toks(col.nome), P = toks(p.nomeCompleto), N = toks(p.nome);
  if (!F.length) return 0;
  const extra = ((p.depto === "NORT") === (col.empresa === "NORT") ? 0.3 : 0) + ((p.regime === "DIRETOR") === col.socio ? 0.3 : 0) + (p.ativo !== false ? 0.1 : 0);
  if (P.length > 1) {
    if (!sim(F[0], P[0])) return 0;
    const n = P.filter((w) => F.some((x) => sim(w, x))).length;
    return n >= 2 ? 5 + (5 * n) / Math.max(F.length, P.length) + extra : 0;
  }
  return N.length && sim(N[0], F[0]) && N.every((w) => F.some((x) => sim(w, x))) ? 3 + N.length * 0.2 + extra : 0;
}
export function casarColaboradores(colaboradores, pessoas) {
  const pares = [];
  colaboradores.forEach((c, i) => pessoas.forEach((p) => { const n = nota(c, p); if (n) pares.push({ i, p, n }); }));
  pares.sort((a, b) => b.n - a.n);
  const de = {}, usados = new Set();
  for (const x of pares) if (!de[x.i] && !usados.has(x.p.id)) { de[x.i] = x.p; usados.add(x.p.id); }
  return { de, usados };
}

// ---------------- conferência ----------------
// fat: lerFatura · bol: { valor, vencimento, pagadorCnpj, valorImpresso, vencImpresso } | null · dados: Matriz oficial · pessoas: pessoal com nomeCompleto
// erros = crítica na conta · avisos = só para conferir
export function conferirConsultoria({ fat, bol, dados, pessoas }) {
  const erros = [], avisos = [];
  const par = dados?.parametros || {}, cr = par.consultoriaRH || PADRAO_CONSULTORIA;
  const taxa = (p) => calcFuncionario(p, { ...par, consultoriaRH: cr }).consRh;
  let resumo = null, porSetor = null;
  if (fat) {
    if (!fat.colaboradores.length || !fat.valor) erros.push("Não consegui ler a fatura por inteiro (colaboradores ou total): confira à mão.");
    const fixo = r2(fat.fixos.reduce((a, x) => a + x.valor, 0)), varia = r2(fat.colaboradores.reduce((a, x) => a + x.valor, 0));
    if (fat.valor && Math.abs(fixo + varia - fat.valor) > 0.01) erros.push(`A soma da fatura não fecha: fixo ${rs(fixo)} + colaboradores ${rs(varia)} = ${rs(fixo + varia)}, mas o total cobrado é ${rs(fat.valor)}.`);
    for (const t of fat.totais) {
      const s = r2(fat.colaboradores.filter((c) => c.empresa === t.empresa).reduce((a, c) => a + c.valor, 0));
      if (Math.abs(s - t.valor) > 0.01) erros.push(`Subtotal ${t.empresa}: ${rs(t.valor)} na fatura, ${rs(s)} somando as linhas.`);
    }
    const item = itemConsultoria(dados), fixoM = r2(item?.valor);
    if (item && Math.abs(fixo - fixoM) > 0.01) erros.push(`Mensalidade fixa de ${rs(fixo)}, na Matriz está ${rs(fixoM)}. Se foi reajuste combinado, atualize o item da Administração na Matriz.`);
    const ref = fat.ref;
    if (ref && fat.vencimento) {
      const [a, m] = fat.vencimento.split("-").map(Number), ant = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
      if (ref !== ant && ref !== fat.vencimento.slice(0, 7)) erros.push(`A fatura é da competência ${ref.split("-").reverse().join("/")} e vence em ${dBR(fat.vencimento)}: confira se é a do mês certo.`);
    }
    const foraMes = fat.colaboradores.filter((c) => ref && c.comp !== ref);
    if (foraMes.length) erros.push(`Linhas de outro mês na fatura: ${foraMes.map((c) => `${c.nome} (${c.comp.split("-").reverse().join("/")})`).join(", ")}.`);
    // quadro no mês da fatura
    const ini = ref ? `${ref}-01` : null, fim = ref ? `${ref}-31` : null;
    const saiuAntes = (p) => p.ativo === false && (!p.demissao || (ini && p.demissao < ini));
    const entrouDepois = (p) => !!(p.admissao && fim && p.admissao > fim);
    const { de, usados } = casarColaboradores(fat.colaboradores, pessoas);
    porSetor = {};
    const vistos = {};
    fat.colaboradores.forEach((c, i) => {
      const k = nrm(c.nome), p = de[i];
      porSetor[contaVariavel(p ? p.depto : c.empresa === "NORT" ? "NORT" : c.socio ? "DIR" : "COS")] = r2((porSetor[contaVariavel(p ? p.depto : c.empresa === "NORT" ? "NORT" : c.socio ? "DIR" : "COS")] || 0) + c.valor);
      if (vistos[k]) { erros.push(`${c.nome} foi cobrado(a) mais de uma vez.`); return; }
      vistos[k] = true;
      if (!p) { erros.push(`${c.nome} (${rs(c.valor)}) não está na Matriz.`); return; }
      if (saiuAntes(p)) erros.push(`${c.nome} (${rs(c.valor)}) está ${p.situacao === "AFASTADO" ? "afastado(a)" : "desligado(a)"}${p.demissao ? ` desde ${dBR(p.demissao)}` : ""} e foi cobrado(a).`);
      else if (entrouDepois(p)) erros.push(`${c.nome} (${rs(c.valor)}) só entrou em ${dBR(p.admissao)}, depois do mês da fatura.`);
      if ((p.depto === "NORT") !== (c.empresa === "NORT")) erros.push(`${c.nome} foi cobrado(a) na ${c.empresa}, mas na Matriz está na ${p.depto === "NORT" ? "NORT" : "MERIDIAN"}.`);
      const esp = r2(taxa(p));
      if (Math.abs(esp - c.valor) > 0.009) erros.push(`${c.nome}: cobrado ${rs(c.valor)}, o combinado na Matriz é ${rs(esp)}.`);
    });
    // na Matriz e fora da fatura
    const naFat = fat.colaboradores.map((c) => toks(c.nome));
    const sobra = pessoas.filter((p) => !usados.has(p.id) && p.ativo !== false && !entrouDepois(p) && taxa(p) > 0);
    const dobro = sobra.filter((p) => { const N = toks(p.nomeCompleto || p.nome); return N.length > 1 && naFat.some((F) => N.every((w) => F.some((x) => sim(w, x)))); });
    const falta = sobra.filter((p) => !dobro.includes(p));
    if (dobro.length) avisos.push(`Parece cadastro em dobro na Matriz: ${dobro.map((p) => p.nome).join(", ")}. Isso aumenta a previsão e o custo de pessoal.`);
    if (falta.length) avisos.push(`Na Matriz e fora da fatura: ${falta.map((p) => `${p.nome || p.cargo}${p.admissao ? "" : " (sem data de admissão)"}`).join(", ")}. Confira se entrou depois do mês da fatura.`);
    const doMes = pessoas.filter((p) => !dobro.includes(p) && !entrouDepois(p) && !saiuAntes(p));
    const esperado = r2((item ? fixoM : fixo) + doMes.reduce((a, p) => a + taxa(p), 0));
    resumo = { numero: fat.numero, ref, fixo, variavel: varia, qtd: fat.colaboradores.length, valor: r2(fat.valor), esperado, qtdEsperada: doMes.filter((p) => taxa(p) > 0).length, dif: r2(fat.valor - esperado) };
    porSetor[CONTA_FIXO] = r2((porSetor[CONTA_FIXO] || 0) + fixo);
  }
  if (bol) {
    if (!(bol.valor > 0)) erros.push("Não consegui ler o valor do boleto.");
    if (bol.linha && bol.valorImpresso != null && Math.abs(bol.valorImpresso - bol.valor) > 0.009) erros.push(`O boleto mostra ${rs(bol.valorImpresso)}, mas o código de barras cobra ${rs(bol.valor)}. Não pague antes de conferir.`);
    if (bol.linha && bol.vencImpresso && bol.vencimento && bol.vencImpresso !== bol.vencimento) avisos.push(`O vencimento impresso no boleto (${dBR(bol.vencImpresso)}) difere do código de barras (${dBR(bol.vencimento)}).`);
    if (bol.pagadorCnpj && !["48011287", "55116246"].includes(so(bol.pagadorCnpj).slice(0, 8))) erros.push(`O pagador do boleto (CNPJ ${bol.pagadorCnpj}) não é a Meridian nem a NORT.`);
  }
  if (fat && bol) {
    if (Math.abs(r2(fat.valor) - r2(bol.valor)) > 0.009) erros.push(`Boleto de ${rs(bol.valor)} diferente da fatura de ${rs(fat.valor)}.`);
    if (fat.vencimento && bol.vencimento && fat.vencimento !== bol.vencimento) erros.push(`Boleto vence em ${dBR(bol.vencimento)} e a fatura em ${dBR(fat.vencimento)}.`);
  }
  return { erros, avisos, resumo, porSetor };
}

// valores por conta → rateio em % fechando 100 (contas: { codigo: id })
export function rateioConsultoria(porConta, idConta) {
  const l = Object.entries(porConta || {}).filter(([c, v]) => v > 0 && idConta[c]).sort((a, b) => b[1] - a[1]);
  const tot = l.reduce((a, [, v]) => a + v, 0);
  if (!tot) return null;
  const out = l.map(([c, v]) => ({ contaId: idConta[c], pct: r2((v / tot) * 100) }));
  out[0].pct = r2(out[0].pct + 100 - out.reduce((a, x) => a + x.pct, 0));
  return out;
}

// ---------------- texto da crítica na conta ----------------
const MARCA = "CONSULTORIA RH: ";
export const criticaNossa = (t) => { const p = String(t || "").split(" ‖ ").find((x) => x.startsWith(MARCA)); return p ? p.slice(MARCA.length) : null; };
export function juntarCritica(atual, erros, { troca } = {}) {
  const outras = String(atual || "").split(" ‖ ").filter((x) => x && !x.startsWith(MARCA));
  const antes = troca ? null : criticaNossa(atual);
  const nossa = [antes, ...erros.filter((e) => !antes?.includes(e))].filter(Boolean).join(" ");
  return [nossa ? `${MARCA}${nossa}`.slice(0, 900) : null, ...outras].filter(Boolean).join(" ‖ ") || null;
}
