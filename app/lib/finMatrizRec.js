// Propostas de contas recorrentes a partir da Matriz de custos oficial.
// · itens marcados como CDB + provisões do pessoal → UMA conta "PROVISÃO GERAL (CDB)" no dia 30
// · demais custos → uma conta recorrente cada (pessoal: salário por pessoa + guias/benefícios com rateio por área)
// · faturas de cartão (Bradesco, BB, Itaú, Caixa) com valor zero
import { calcularMatriz } from "@/lib/matriz";
import { CONTA_FIXO, contaVariavel } from "@/lib/consultoriaRh";

const N = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

// conta-caixa sugerida por área/nome (o usuário ajusta depois)
function contaItem(area, nome) {
  const n = N(nome);
  if (area === "vidaVegetativa") return "2121000";
  if (area === "sistemas") return "2122000";
  if (area === "logistica") {
    if (n.includes("PARCELA")) return "2131100";
    if (n.includes("IPVA")) return "2134000";
    if (n.includes("ELEVADOR")) return "2121000";
    return "2116200";
  }
  if (area === "administracao") {
    if (/SINDICAL|TFLF|TFLS|TX |TAXA/.test(n)) return "2134000";
    if (/TAR\.? |TARIFA/.test(n)) return "2132000";
    if (/SEGURO VIDA|PCMSO|ASO|PLANO/.test(n)) return "2128100";
    if (/CONFRATERNIZ|NATALINO/.test(n)) return "2124000";
    if (/FIEMG|JOVEM|EDUCA/.test(n)) return "2125000";
    return "2122000";
  }
  if (area === "dividas") {
    if (/MAYCON|MUTUO|SOCIO/.test(n)) return "2131200";
    if (/TRIBUT/.test(n)) return "2115110";   // parcelamento de tributos = impostos sobre vendas
    if (/MAQ|WELLTEC/.test(n)) return "2133300";
    return "2131100";
  }
  return "2220000";
}
export const CONTA_DEPTO = { NORT: "2154000", DIR: "2126000", ADM: "2128200", COR: "2113100", SIL: "2113310", BOR: "2113320", COS: "2113500", EXP: "2113200", LOG: "2113600" };
const ADM = (d) => d === "DIR" || d === "ADM";
// Adiantamento salarial: 40% do salário base, pago no dia 20 e abatido do salário do dia 5.
export const PCT_ADIANTAMENTO = 0.4;
// Pró-labore dos sócios (IGOR, PEDRO, MAYCON): fixo por mês
export const PRO_LABORE_FIXO = 6000;

const soma0 = (m, k, v) => { if (v) m[k] = (m[k] || 0) + v; };
// soma por conta → rateio em % (fecha 100 no último)
function rateioDe(mapa) {
  const tot = Object.values(mapa).reduce((s, v) => s + v, 0);
  const ents = Object.entries(mapa).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!tot || !ents.length) return [];
  let acc = 0;
  return ents.map(([codigo, v], i) => {
    const pct = i === ents.length - 1 ? r2(100 - acc) : r2((v / tot) * 100);
    acc = r2(acc + pct);
    return { codigo, pct };
  });
}

export function propostasDaMatriz(dados) {
  const calc = calcularMatriz(dados);
  const out = [];
  const add = (o) => out.push({ dia: 10, parceiro: "A DEFINIR", ...o, valor: r2(o.valor) });

  for (const [area, grupo] of [["vidaVegetativa", "Vida vegetativa"], ["logistica", "Logística/Manutenção"], ["administracao", "Administração"], ["sistemas", "Sistemas"], ["dividas", "Dívidas"]]) {
    for (const it of dados[area] || []) {
      if (it.ativo === false || it.cdb) continue; // CDB entra na provisão geral
      if (it.semRecorrencia) continue;           // v198: parcelamento com parcelas lançadas uma a uma (não gera recorrência)
      // o item pode definir dia próprio e periodicidade; num item periódico o `valor` da Matriz
      // é o peso MENSAL e `valorParcela` é o que sai do caixa de fato naquele mês
      const per = Math.max(1, Number(it.periodicidade) || 1);
      // v1733 — consultoria de RH: um boleto só = mensalidade fixa + valor de cada pessoa ativa; o rateio separa por setor
      if (area === "administracao" && it.consultoriaRH) {
        const m = { [CONTA_FIXO]: Number(it.valor) || 0 };
        for (const p of calc.pessoas) soma0(m, contaVariavel(p.depto), p.c.consRh);
        const cob = calc.pessoas.filter((p) => p.c.consRh > 0), tot0 = Object.values(m).reduce((s, v) => s + v, 0);
        add({ chave: `MATRIZ|${area}|${it.id}`, grupo, titulo: it.natureza, valor: tot0, pesoMensal: r2(tot0), periodicidade: 1, inicio: it.inicio || null,
          ...(it.dia ? { dia: Number(it.dia) } : {}), ...(it.parceiro ? { parceiro: String(it.parceiro).toUpperCase() } : {}),
          rateio: rateioDe(m), espelhaRateio: true,
          obs: `Fixo R$ ${r2(it.valor).toFixed(2).replace(".", ",")} + ${cob.length} pessoa(s) ativa(s) na Matriz (R$ ${r2(tot0 - (Number(it.valor) || 0)).toFixed(2).replace(".", ",")}) · a fatura enviada pelo RH atualiza o valor do mês` });
        continue;
      }
      add({
        chave: `MATRIZ|${area}|${it.id}`, grupo, titulo: it.natureza,
        valor: per > 1 ? (it.valorParcela ?? r2(Number(it.valor) * per)) : it.valor,
        pesoMensal: r2(it.valor), periodicidade: per, inicio: it.inicio || null,
        ...(it.dia ? { dia: Number(it.dia) } : {}),
        ...(it.parceiro ? { parceiro: String(it.parceiro).toUpperCase() } : {}),
        rateio: [{ codigo: contaItem(area, it.natureza), pct: 100 }],
      });
    }
  }

  // Pessoal, um pagamento por data:
  //   SALÁRIO (5º dia útil)  = salário líquido − adiantamento + bônus + assiduidade
  //                            (o desconto de 6% do VT não sai daqui: sai do iFood)
  //   ADIANTAMENTO (dia 20)  = 40% do salário base de quem tem a caixa marcada na matriz
  //   IFOOD (dia 29)         = VT já líquido dos 6% + VA + saldo livre
  //   INSS e FGTS (dia 20)   · PLANO DE SAÚDE (dia 10) · provisões → PROVISÃO GERAL (CDB)
  // A soma das linhas dá exatamente o custo de pessoal da Matriz.
  const sal = {}, adi = {}, inss = {}, fgts = {}, ifood = {}, ps = {};
  const soma = (m, k, v) => { if (v) m[k] = (m[k] || 0) + v; };
  const quemAdi = [];
  const socios = [];   // pró-labore: conta própria por sócio, mesmo vencimento do salário (5º dia útil com sábado)
  const estagios = []; // estagiário: recibo próprio (bolsa + passagem), mesmo vencimento do salário
  // NORT: o pessoal do setor NORT vai para as contas da loja (folha 5º dia útil, adiantamento, benefícios, INSS/FGTS)
  const nort = { folha: 0, adi: 0, benef: 0, inss: 0, fgts: 0, n: 0 };
  // v1178 — 13º salário pela folha: 1ª parcela (30/11) = 50% do salário · 2ª (15/12) = o resto − INSS do funcionário
  //   proporcional aos meses do ano (avos: mês de admissão conta se entrou até o dia 15)
  const agora = new Date(), anoA = agora.getUTCFullYear();
  const ano13 = anoA;   // em dezembro a 1ª parcela do ano já passou: a recorrência anual segue para o próximo ano
  const avos = (p) => {
    const a = String(p.admissao || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || Number(a.slice(0, 4)) < ano13) return 12;
    if (Number(a.slice(0, 4)) > ano13) return 0;
    return Math.max(0, Math.min(12, 12 - Number(a.slice(5, 7)) + (Number(a.slice(8, 10)) <= 15 ? 1 : 0)));
  };
  const d1 = {}, d2 = {}, nort13 = { p1: 0, p2: 0, n: 0 };
  let n13 = 0;
  for (const p of calc.pessoas) {
    const c = p.c;
    if (p.regime !== "ESTAGIO" && p.regime !== "DIRETOR" && p.depto !== "DIR" && c.F > 0) {
      const fat = avos(p) / 12;
      const p1 = r2(c.F * 0.5 * fat), p2 = r2(c.F * fat - c.F * 0.5 * fat - c.inssFunc * fat);
      if (p.depto === "NORT") { nort13.p1 += p1; nort13.p2 += p2; if (fat) nort13.n++; }
      else { const k = CONTA_DEPTO[p.depto] || "2128200"; soma(d1, k, p1); soma(d2, k, p2); if (fat) n13++; }
    }
    if (p.depto === "NORT") {
      const adiant = p.adiantamento ? r2(c.F * PCT_ADIANTAMENTO) : 0;
      nort.n++; nort.adi += adiant;
      nort.folha += c.liquido - c.vtDesc + c.G + c.ass - adiant;
      nort.benef += c.vt + c.vtDesc + c.vr + c.saldoLivre + c.ps;
      nort.inss += c.inssPatronal + c.inssFunc; nort.fgts += c.fgts;
      continue;
    }
    if (p.regime === "DIRETOR" || p.depto === "DIR") socios.push(p);
    if (p.regime === "ESTAGIO") {   // fora da folha: bolsa + passagem no recibo, conta do setor dele
      estagios.push({ p, valor: r2(c.liquido - c.vtDesc + c.G + c.ass + c.vt + c.vtDesc), conta: CONTA_DEPTO[p.depto] || "2128200" });
      soma(inss, CONTA_DEPTO[p.depto] || "2128200", c.inssPatronal + c.inssFunc);
      soma(fgts, CONTA_DEPTO[p.depto] || "2128200", c.fgts);
      soma(ifood, ADM(p.depto) ? "2128100" : "2113700", c.vr + c.saldoLivre);
      soma(ps, ADM(p.depto) ? "2128100" : "2113700", c.ps);
      continue;
    }
    const conta = CONTA_DEPTO[p.depto] || "2128200";
    const adiant = p.adiantamento ? r2(c.F * PCT_ADIANTAMENTO) : 0;   // 40% do salário base
    if (adiant) quemAdi.push(p.nome || p.cargo);
    soma(adi, conta, adiant);
    // c.liquido já traz o desconto do VT (c.vtDesc, negativo); aqui ele volta, porque
    // quem fica com esse desconto é o iFood, não a folha do dia 5
    if (!(p.regime === "DIRETOR" || p.depto === "DIR")) soma(sal, conta, c.liquido - c.vtDesc + c.G + c.ass - adiant);
    // encargos dos sócios: IMPOSTOS SOBRE PESSOAL ADM (não no pró-labore)
    const contaEnc = p.regime === "DIRETOR" || p.depto === "DIR" ? "2115121" : conta;
    soma(inss, contaEnc, c.inssPatronal + c.inssFunc);
    soma(fgts, contaEnc, c.fgts);
    soma(ifood, ADM(p.depto) ? "2128300" : "2113400", c.vt + c.vtDesc);   // VT líquido dos 6%
    soma(ifood, ADM(p.depto) ? "2128100" : "2113700", c.vr + c.saldoLivre);
    soma(ps, ADM(p.depto) ? "2128100" : "2113700", c.ps);
  }
  const tot = (m) => Object.values(m).reduce((s, v) => s + v, 0);
  if (nort.n) {
    const obs = `NORT — ${nort.n} funcionário(s) da Matriz (setor NORT)`;
    add({ chave: "NORT|FOLHA5", grupo: "Pessoal", titulo: "NORT - FOLHA 5º DIA ÚTIL", parceiro: "FOLHA DE PAGAMENTO NORT", valor: nort.folha, dia: 5, util: true, rateio: [{ codigo: "2154000", pct: 100 }], obs });
    add({ chave: "NORT|ADIANTAMENTO", grupo: "Pessoal", titulo: "NORT - FOLHA ADIANTAMENTO", parceiro: "FOLHA DE PAGAMENTO NORT", valor: nort.adi, dia: 20, rateio: [{ codigo: "2155000", pct: 100 }], obs });
    add({ chave: "NORT|BENEFICIOS", grupo: "Pessoal", titulo: "NORT - VT / VA / BENEFÍCIOS", parceiro: "BENEFÍCIOS NORT", valor: nort.benef, dia: 29, rateio: [{ codigo: "2156000", pct: 100 }], obs });
    // uma guia de cada: DARF (INSS) e GFD (FGTS) — dia 20
    if (nort.inss) add({ chave: "NORT|INSS", grupo: "Pessoal", titulo: "NORT - INSS", parceiro: "RECEITA FEDERAL", valor: nort.inss, dia: 20, rateio: [{ codigo: "2157000", pct: 100 }], obs });
    if (nort.fgts) add({ chave: "NORT|FGTS", grupo: "Pessoal", titulo: "NORT - FGTS", parceiro: "CAIXA ECONÔMICA FEDERAL", valor: nort.fgts, dia: 20, rateio: [{ codigo: "2157000", pct: 100 }], obs });
  }
  for (const { p, valor, conta } of estagios) {
    add({ chave: `MATRIZ|pessoal|ESTAGIO|${p.id}`, grupo: "Pessoal", titulo: `ESTÁGIO ${p.nome || p.cargo}`, parceiro: p.nome || p.cargo,
      valor, dia: 5, util: true, rateio: [{ codigo: conta, pct: 100 }],
      obs: "Estagiário: bolsa + passagem pagas por recibo — vence junto com o salário (5º dia útil, sábado conta)" });
  }
  for (const p of socios) {
    add({ chave: `MATRIZ|pessoal|PROLABORE|${p.id}`, grupo: "Pessoal", titulo: `PRÓ-LABORE ${p.nome || p.cargo}`, parceiro: p.nome || p.cargo,
      valor: PRO_LABORE_FIXO, dia: 5, util: true, rateio: [{ codigo: "2126000", pct: 100 }],
      obs: "Pró-labore fixo do sócio — vence junto com o salário (5º dia útil, sábado conta)" });
  }
  add({ chave: "MATRIZ|pessoal|SALARIO", grupo: "Pessoal", titulo: "SALÁRIO", parceiro: "FOLHA DE PAGAMENTO", valor: tot(sal), dia: 5, util: true, rateio: rateioDe(sal),
    obs: `Líquido de ${calc.pessoas.length - socios.length - estagios.length - nort.n} funcionário(s) + bônus + assiduidade − adiantamento do dia 20 · sócios no pró-labore`
      + ` · VT, VA e saldo livre vão no iFood (dia 29); encargos, plano de saúde e provisões têm linha própria` });
  add({ chave: "MATRIZ|pessoal|ADIANTAMENTO", grupo: "Pessoal", titulo: "ADIANTAMENTO SALARIAL", parceiro: "FOLHA DE PAGAMENTO", valor: tot(adi), dia: 20,
    rateio: tot(adi) ? rateioDe(adi) : [{ codigo: "2128200", pct: 100 }],
    obs: quemAdi.length ? `40% do salário base: ${quemAdi.join(", ")}` : "Ninguém marcado com adiantamento na matriz" });
  if (tot(inss)) add({ chave: "MATRIZ|pessoal|INSS", grupo: "Pessoal", titulo: "INSS (GPS) — PATRONAL + FUNCIONÁRIOS", parceiro: "RECEITA FEDERAL", valor: tot(inss), dia: 20, rateio: rateioDe(inss) });
  if (tot(fgts)) add({ chave: "MATRIZ|pessoal|FGTS", grupo: "Pessoal", titulo: "FGTS", parceiro: "CAIXA ECONÔMICA FEDERAL", valor: tot(fgts), dia: 20, rateio: rateioDe(fgts) });
  if (tot(ifood)) add({ chave: "MATRIZ|pessoal|IFOOD", grupo: "Pessoal", titulo: "IFOOD", parceiro: "IFOOD BENEFÍCIOS", valor: tot(ifood), dia: 29, rateio: rateioDe(ifood),
    obs: "Vale-transporte já líquido do desconto de 6%, vale-alimentação e saldo livre" });
  // v1178 — 13º: contas anuais previstas (30/11 e 15/12); a folha do 13º enviada pelo RH atualiza valor e lança por pessoa com o PIX
  const obs13 = (n, p) => `13º salário ${p}ª parcela pela folha da Matriz: ${n} funcionário(s), proporcional aos meses do ano · ${p === 1 ? "50% do salário" : "restante − INSS do funcionário"} · a fopag do 13º enviada pelo RH atualiza o valor`;
  if (tot(d1)) {
    add({ chave: "MATRIZ|pessoal|DECIMO13|1", grupo: "Pessoal", titulo: "13º SALÁRIO — 1ª PARCELA", parceiro: "FOLHA DE PAGAMENTO", valor: tot(d1), dia: 30, periodicidade: 12, inicio: `${ano13}-11`, rateio: rateioDe(d1), obs: obs13(n13, 1) });
    add({ chave: "MATRIZ|pessoal|DECIMO13|2", grupo: "Pessoal", titulo: "13º SALÁRIO — 2ª PARCELA", parceiro: "FOLHA DE PAGAMENTO", valor: tot(d2), dia: 15, periodicidade: 12, inicio: `${ano13}-12`, rateio: rateioDe(d2), obs: obs13(n13, 2) });
  }
  if (nort13.p1) {
    add({ chave: "NORT|DECIMO13|1", grupo: "Pessoal", titulo: "NORT - 13º SALÁRIO — 1ª PARCELA", parceiro: "FOLHA DE PAGAMENTO NORT", valor: nort13.p1, dia: 30, periodicidade: 12, inicio: `${ano13}-11`, rateio: [{ codigo: "2154000", pct: 100 }], obs: obs13(nort13.n, 1) });
    add({ chave: "NORT|DECIMO13|2", grupo: "Pessoal", titulo: "NORT - 13º SALÁRIO — 2ª PARCELA", parceiro: "FOLHA DE PAGAMENTO NORT", valor: nort13.p2, dia: 15, periodicidade: 12, inicio: `${ano13}-12`, rateio: [{ codigo: "2154000", pct: 100 }], obs: obs13(nort13.n, 2) });
  }
  if (tot(ps)) add({ chave: "MATRIZ|pessoal|PS", grupo: "Pessoal", titulo: "PLANO DE SAÚDE", valor: tot(ps), dia: 10, rateio: rateioDe(ps) });

  // provisão geral (CDB)
  add({
    chave: "MATRIZ|CDB", grupo: "Provisão (CDB)", titulo: "PROVISÃO GERAL (CDB)", parceiro: "MERIDIAN (APLICAÇÃO CDB)", valor: calc.cdb, dia: 30,
    rateio: [{ codigo: "2133100", pct: 100 }],
    obs: `Provisões do pessoal ${r2(calc.cdbPessoal)} + ${calc.cdbItens.map((i) => i.natureza).join(", ")}`,
  });

  // v212 — faturas de cartão NÃO são da Matriz: são recorrências próprias de valor zero (CARTAO|…, já cadastradas),
  // o valor do mês é lançado direto no contas a pagar
  return { propostas: out, totalMatriz: calc.custoNegocio };
}
