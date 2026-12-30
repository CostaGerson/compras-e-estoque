// v404 — Compras: FPP base de cada item de pedido, demanda de matéria-prima e levantamento.
import { prisma } from "./prisma";
import { elasticoCalc, faixaCalc, botaoUnit, nomeFaixaCompra, faixaRefletivaDaMontada, obsBotao, ehPecaAberta, ehRevenda, golaPunhoInfo, ehSobreposto } from "./fppAv";   // v410 · v512

export const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const vazio = (v) => v == null || String(v).trim() === "";
const n0 = (v) => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  let s = String(v).trim().replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
};
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

// papéis de matéria-prima que a FPP descreve
// MALHA: artigo principal em kg (rendimento peças/kg). PLANO: tecido externo em m (consumo m/peça) + forro em m.
// v405 — aviamentos (gola, punho, elástico, faixa, botão e extras) sempre em unidades; botão compra em grosa (144).
export const GROSA = 144;
export const AVIAMENTOS = [
  { chave: "GOLA", campo: "gola", tipo: "MALHA", prefixo: "GOLA" },
  { chave: "PUNHO", campo: "punho", tipo: "MALHA", prefixo: "PUNHO" },
  { chave: "ELASTICO", campo: "elastico", tipo: "PLANO", prefixo: "ELÁSTICO" },
  { chave: "FAIXA", campo: "faixa", prefixo: "FAIXA" },
];
const nomeAv = (pref, v) => { const n = String(v || "").trim().toUpperCase(); return norm(n).startsWith(norm(pref)) ? n : `${pref} ${n}`; };
const ehSem = (v) => vazio(v) || /^SEM\b/.test(norm(v));
// v522 — gola viés sai do próprio tecido da peça: não é aviamento (não entra na compra nem no levantamento)
export const ehGolaVies = (v) => /\bVIES\b/.test(norm(v));

// v911 — gola/punho de ribana na compra: os mesmos parâmetros da FPP (v839) — rendimento da ribana em peças/kg
//   (CONST RIBANA_REND_GOLA 96 · RIBANA_REND_PUNHO 125, com o ajuste da ficha) → consumo = 1 ÷ rendimento (kg/peça);
//   R$/kg = R$/kg da malha × RIBANA_FATOR_CUSTO (1,4). A compra sai em kg, na cor e no fornecedor da malha.
export const ehRibana = (v) => /\bRIBANA\b/.test(norm(v));
export function ribanaCalc(cget, grupo, mpValorKg) {
  const rend = grupo === "PUNHO" ? (cget("RIBANA_REND_PUNHO") || 125) : (cget("RIBANA_REND_GOLA") || 96);
  const fator = cget("RIBANA_FATOR_CUSTO") || 1.4;
  return { rend, consumo: rend > 0 ? 1 / rend : 0, kg: mpValorKg > 0 ? Math.round(mpValorKg * fator * 100) / 100 : 0 };
}

// campos que distinguem um artigo do outro (vazio = não distingue)
export const CAMPOS_ID = ["fornecedorId", "cor", "codigo"];

function paramValor(params, tipo, grupo, chave, overrides) {
  const path = `${grupo}:${chave}:valor`;
  if (overrides && !vazio(overrides[path])) return n0(overrides[path]) || 0;
  const row = params.find((p) => p.tipo === tipo && p.grupo === grupo && p.chave === chave)
    || params.find((p) => p.tipo === "COMUM" && p.grupo === grupo && p.chave === chave)
    || params.find((p) => p.grupo === grupo && p.chave === chave);   // v512 — acessório: aviamento do outro tipo
  return row ? Number(row.valor) || 0 : 0;
}

// v410 — parâmetro qualquer (valor ou campo do extra), com o override da ficha
function paramGet(params, tipo, grupo, chave, campo, overrides) {
  const path = `${grupo}:${chave}:${campo}`;
  if (overrides && !vazio(overrides[path])) return n0(overrides[path]) || 0;
  const row = params.find((p) => p.tipo === tipo && p.grupo === grupo && p.chave === chave)
    || params.find((p) => p.tipo === "COMUM" && p.grupo === grupo && p.chave === chave)
    || params.find((p) => p.grupo === grupo && p.chave === chave);   // v512
  if (!row) return 0;
  return campo === "valor" ? Number(row.valor) || 0 : Number(row.extra?.[campo]) || 0;
}

// matérias-primas da FPP com consumo por peça (na unidade de compra)
// ref diz onde o detalhe mora em entradas: { campo } | { campo, chave } | { campo, idx }
// v664 — FPP com várias cores do mesmo tecido: det.variantes [{ cor, codigo, artigoId }]; corSel escolhe a do pedido
export function detComCor(det, corSel) {
  const d = det || {};
  if (!corSel || !Array.isArray(d.variantes) || !d.variantes.length) return d;
  const n = norm(corSel);
  if (d.cor && norm(d.cor) === n) return d;
  const v = d.variantes.find((x) => x && x.cor && norm(x.cor) === n);
  if (!v) return d;
  const { artigoId, ...resto } = d;
  return { ...resto, cor: v.cor, codigo: v.codigo || null, ...(v.artigoId ? { artigoId: v.artigoId } : {}) };
}
export const coresDoDet = (d) => [d?.cor ? { cor: d.cor, codigo: d.codigo || null } : null, ...((d?.variantes || []).filter((x) => x && x.cor).map((x) => ({ cor: x.cor, codigo: x.codigo || null })))].filter(Boolean);
// v1067 — revenda: a grade do pedido vira uma demanda por tamanho (compra sai certa no fornecedor)
const SEM_TAM = /^(U|UN|UNICO|ÚNICO|TU|TAM UNICO|TAMANHO UNICO)$/;
export function gradeRevenda(grade) {
  const g = (Array.isArray(grade) ? grade : []).map((x) => ({ tam: String(x?.tam || "").trim().toUpperCase(), qtd: Number(x?.qtd) || 0 })).filter((x) => x.tam && x.qtd > 0);
  const junto = {};
  for (const x of g) junto[x.tam] = (junto[x.tam] || 0) + x.qtd;
  const l = Object.entries(junto).map(([tam, qtd]) => ({ tam, qtd }));
  return l.length && !(l.length === 1 && SEM_TAM.test(l[0].tam)) ? l : [];
}
export function materiaisDaFpp(fpp, params = [], corSel = null, grade = null) {
  const e = fpp.entradas || {};
  const r = fpp.resultados || {};
  const ov = fpp.overrides || {};
  // v523 — revenda: a demanda é o próprio produto (1 por peça), a preço de custo, com marca e fornecedor da ficha
  if (ehRevenda(fpp.item, fpp.tipo)) {
    const e0 = fpp.entradas || {};
    const desc = String(e0.revendaDescricao || fpp.nomeComercial || "").trim().toUpperCase();
    if (!desc) return [];
    const marca = String(e0.revendaMarca || "").trim().toUpperCase();
    const forn = String(e0.revendaFornecedor || "").trim().toUpperCase();
    const m0 = { papel: "REVENDA", ref: { campo: "revendaDet" }, categoria: "OUTROS", unidade: "PC", nome: marca ? `${desc} - ${marca}` : desc,
      det: { ...(e0.revendaDet || {}), ...(forn && !e0.revendaDet?.fornecedorId ? { fornecedorNome: forn } : {}), ...(marca ? { obs: `MARCA ${marca}` } : {}) },
      consumoPorPeca: 1, valorUnitario: n0(e0.custoRevenda), base: `produto revenda · 1 por peça${marca ? ` · marca ${marca}` : ""}${forn ? ` · ${forn}` : ""}`, obs: marca ? `MARCA ${marca}` : null };
    const gr = gradeRevenda(grade);
    if (!gr.length) return [m0];
    const tot = gr.reduce((a, x) => a + x.qtd, 0);
    const { artigoId, ...detSem } = m0.det;   // cada tamanho é um artigo próprio (achado/cadastrado pelo nome)
    return gr.map((x) => ({ ...m0, nome: `${m0.nome} - TAM ${x.tam}`, tamanho: x.tam, det: detSem, consumoPorPeca: x.qtd / tot, base: `${m0.base} · tam ${x.tam}: ${x.qtd} pç` }));
  }
  const tipo = fpp.tipo === "PLANO" ? "PLANO" : "MALHA";
  const aberta = ehPecaAberta(fpp.item);   // v512 — acessório: forro e todos os aviamentos
  const rendCons = n0(r.rendCons) ?? paramValor(params, tipo, "PECA", fpp.item, ov);
  const out = [];
  const nomeP = String(e.nomeArtigo || "").trim();
  if (nomeP) {
    const consumo = tipo === "MALHA" ? (rendCons ? 1 / rendCons : 0) : rendCons;
    out.push({ papel: "PRINCIPAL", ref: { campo: "artigoDet" }, categoria: tipo === "MALHA" ? "MALHA" : "TECIDO", unidade: tipo === "MALHA" ? "KG" : "M",
      nome: nomeP.toUpperCase(), det: detComCor(e.artigoDet || {}, corSel), consumoPorPeca: consumo, valorUnitario: n0(e.mpValor),
      base: tipo === "MALHA" ? `${String(Math.round(rendCons * 100) / 100).replace(".", ",")} peças/kg` : `${String(Math.round(rendCons * 1000) / 1000).replace(".", ",")} m/peça` });
  }
  const nomeF = String(e.nomeArtigoForro || "").trim();
  if ((tipo === "PLANO" || (aberta && e.forrada)) && nomeF && e.forrada !== false) {   // v411 — só peça forrada
    const cf = n0(e.consumoForro) || n0(r.consumoForro) || (tipo === "PLANO" ? paramValor(params, "PLANO", "CONST", "FORRO_FATOR", ov) * rendCons : 0);
    out.push({ papel: "FORRO", ref: { campo: "artigoForroDet" }, categoria: "TECIDO", unidade: "M", nome: nomeF.toUpperCase(), det: e.artigoForroDet || {},
      consumoPorPeca: cf, valorUnitario: n0(e.forroValor), base: `${String(r3(cf)).replace(".", ",")} m/peça` });
  }
  // v411 — matérias-primas adicionais: consumo (m/peça → metros) ou rendimento (peças/kg → kg)
  (Array.isArray(e.materiasExtras) ? e.materiasExtras : []).forEach((x, idx) => {
    const nome = String(x.nome || "").trim();
    const q = n0(x.qtd);
    if (!nome || !(q > 0)) return;
    const rend = x.modo === "RENDIMENTO";
    out.push({ papel: `MP${idx}`, ref: { campo: "materiasExtras", idx }, categoria: rend ? "MALHA" : "TECIDO", unidade: rend ? "KG" : "M", nome: nome.toUpperCase(), det: x.det || {},
      consumoPorPeca: rend ? 1 / q : q, valorUnitario: n0(x.custo), base: rend ? `${String(q).replace(".", ",")} peças/kg` : `${String(q).replace(".", ",")} m/peça` });
  });
  const avDet = e.aviamentosDet || {};
  // v911 — consumo (m/pç ou kg/pç): sem consumo no tipo da peça, vale o da mesma aplicação no outro tipo (faixa de plano usa o da malha)
  const get = (g, k, c = "valor") => {
    const v = paramGet(params, tipo, g, k, c, ov);
    if (c !== "consumo" || v > 0) return v;
    const row = params.find((p) => p.grupo === g && p.chave === k && Number(p.extra?.consumo) > 0);
    return row ? Number(row.extra.consumo) : v;
  };
  // v911 — ribana (gola/punho ribana): compra em kg, na cor e no fornecedor da malha principal
  const cget = (k) => paramGet(params, tipo, "CONST", k, "valor", ov);
  const detPrinc = (() => { const d = detComCor(e.artigoDet || {}, corSel); return { ...(d.cor ? { cor: d.cor } : {}), ...(d.fornecedorId ? { fornecedorId: d.fornecedorId } : {}), ...(d.fornecedorNome ? { fornecedorNome: d.fornecedorNome } : {}) }; })();
  // v1125 — gola sobreposta (camiseta) e punho sobreposto (camiseta/polo): ribana (como a gola/punho de ribana) ou a própria malha (consumo kg/peça da ficha)
  if (tipo === "MALHA") {
    const peca = norm(fpp.item);
    // v1126 — mesma malha: peças por metro (gola 35 · punho 45) → kg pela malha (m/kg do artigo ou 1000 ÷ largura × gramatura)
    const ad = e.artigoDet || {};
    let lg = n0(ad.largura) || 0; if (lg > 10) lg /= 100;
    const mkg = n0(ad.rendimento) || (lg > 0 && n0(ad.gramatura) > 0 ? 1000 / (lg * n0(ad.gramatura)) : 0);
    // v1128 — a sobreposição vem no nome (RIBANA SOBREPOSTA, PRÓPRIA MALHA SOBREPOSTA, BAINHA SOBREPOSTO); checkbox da v1125 = legado
    //   gola PRÓPRIA MALHA (sem sobreposição) também sai da malha, com o consumo da própria malha sobreposta
    const sobDe = (v, legOn, legModo, pode, grupo) => {
      const inf = golaPunhoInfo(grupo, v);
      if (inf.sob) return inf.sob;
      if (ehSobreposto(v) || !legOn || !pode) return null;
      return legModo || "RIBANA";
    };
    const camadas = [
      [golaPunhoInfo("GOLA", e.gola).base === "MALHA" ? "MALHA" : null, e.gola2PcsM, "GOLA", "GOLA", "GOLA PRÓPRIA MALHA"],
      [sobDe(e.gola, e.golaSob, e.gola2, /CAMISETA/.test(peca), "GOLA"), e.gola2PcsM, "GOLA2", "GOLA", "GOLA SOBREPOSTA"],
      [sobDe(e.punho, e.punhoSob, e.punho2, /CAMISETA|POLO/.test(peca), "PUNHO"), e.punho2PcsM, "PUNHO2", "PUNHO", "PUNHO SOBREPOSTO"],
    ];
    for (const [modo, pcsM, chave, grupo, rot] of camadas) {
      if (!modo) continue;
      if (modo === "MALHA") {
        const pm = n0(pcsM) || cget(grupo === "PUNHO" ? "SOB_PUNHO_PCS_M" : "SOB_GOLA_PCS_M") || (grupo === "PUNHO" ? 45 : 35);
        const c = pm > 0 && mkg > 0 ? 1 / (pm * mkg) : 0;
        if (c > 0 && nomeP) out.push({ papel: chave, ref: { campo: "artigoDet" }, derivado: true, categoria: "MALHA", unidade: "KG", nome: nomeP.toUpperCase(),
          det: detComCor(e.artigoDet || {}, corSel), consumoPorPeca: c, valorUnitario: n0(e.mpValor), base: `${String(pm).replace(".", ",")} peças/m · ${rot}${/PRÓPRIA/.test(rot) ? "" : " NA MALHA"}` });
        continue;
      }
      const c = ribanaCalc(cget, grupo, n0(e.mpValor) || 0);
      const det = avDet[chave] || {}, proprio = temAlgumDetalhe(det);
      if (c.consumo > 0) out.push({ papel: chave, ref: { campo: "aviamentosDet", chave }, derivado: !proprio, categoria: "MALHA", unidade: "KG", nome: "RIBANA",
        det: proprio ? det : detPrinc, consumoPorPeca: c.consumo, valorUnitario: c.kg || null, base: `${String(c.rend).replace(".", ",")} peças/kg · ${rot}`, obs: det.obs || null });
    }
  }
  for (const a of AVIAMENTOS) {
    if (a.tipo && a.tipo !== tipo && !aberta) continue;
    const v = e[a.campo];
    if (ehSem(v)) continue;
    if (a.chave === "GOLA" && ehGolaVies(v)) continue;   // v522
    // v1128 — bainha (punho) não é aviamento; gola própria malha já saiu acima, em kg da malha
    if ((a.chave === "GOLA" || a.chave === "PUNHO") && tipo === "MALHA" && ["NADA", "MALHA"].includes(golaPunhoInfo(a.chave, v).base)) continue;
    const det = avDet[a.chave] || {};
    if ((a.chave === "GOLA" || a.chave === "PUNHO") && ehRibana(v)) {
      const c = ribanaCalc(cget, a.chave, tipo === "MALHA" ? n0(e.mpValor) || 0 : 0);
      if (c.consumo > 0) {
        const proprio = temAlgumDetalhe(det);
        const dRib = proprio ? det : detPrinc;
        out.push({ papel: a.chave, ref: { campo: "aviamentosDet", chave: a.chave }, derivado: !proprio, categoria: "MALHA", unidade: "KG",
          nome: "RIBANA", det: dRib, consumoPorPeca: c.consumo, valorUnitario: c.kg || null,
          base: `${String(c.rend).replace(".", ",")} peças/kg · ${String(v).toUpperCase()}`, obs: det.obs || null });
        continue;
      }
    }
    // v410 — elástico e faixa com consumo por metro: a compra sai em metros
    if (a.chave === "ELASTICO") {
      const c = elasticoCalc(get, v);
      if (c.consumo > 0) {
        out.push({ papel: a.chave, ref: { campo: "aviamentosDet", chave: a.chave }, categoria: "AVIAMENTO", unidade: "M", nome: nomeAv(a.prefixo, v), det,
          consumoPorPeca: c.consumo, valorUnitario: c.metro || null, base: `${String(r3(c.consumo)).replace(".", ",")} m/peça`, obs: det.obs || null });
        continue;
      }
    }
    if (a.chave === "FAIXA") {
      const c = faixaCalc(get, v, e.faixaTipo);
      if (c.consumo > 0) {
        // v997 — montada: a demanda é da faixa refletiva (simples, mesma largura) — o tactel sai em demanda própria logo abaixo
        const nome = c.montada ? faixaRefletivaDaMontada(e.faixaTipo) : e.faixaTipo ? nomeFaixaCompra(e.faixaTipo, e.faixaCor) : nomeAv(a.prefixo, v);
        out.push({ papel: a.chave, ref: { campo: "aviamentosDet", chave: a.chave }, categoria: "AVIAMENTO", unidade: "M", nome, det,
          consumoPorPeca: c.consumo, valorUnitario: (c.montada ? c.metroFaixa : c.metro) || null, base: `${String(r3(c.consumo)).replace(".", ",")} m/peça · ${String(v).toUpperCase()}${c.montada ? ` · refletiva da ${String(e.faixaTipo).toUpperCase()}` : ""}`, obs: det.obs || null });
        // v506 — faixa montada: o tactel entra como material próprio, com o mesmo consumo
        if (c.montada) out.push({ papel: "FAIXA_TACTEL", ref: { campo: "aviamentosDet", chave: a.chave }, categoria: "AVIAMENTO", unidade: "M", nome: `TACTEL ${String(e.faixaCor || "").toUpperCase()} P/ FAIXA`.replace(/\s+/g, " ").trim(), det,
          consumoPorPeca: c.consumo, valorUnitario: c.metroTactel || null, base: `${String(r3(c.consumo)).replace(".", ",")} m/peça · tactel da faixa montada`, obs: det.obs || null });
        continue;
      }
    }
    const q = n0(det.qtdPeca) || 1;
    const custoPeca = paramValor(params, tipo, a.chave, v, ov);
    out.push({ papel: a.chave, ref: { campo: "aviamentosDet", chave: a.chave }, categoria: "AVIAMENTO", unidade: "UN", nome: nomeAv(a.prefixo, v), det,
      consumoPorPeca: q, valorUnitario: custoPeca ? Math.round((custoPeca / q) * 10000) / 10000 : null, base: `${q} un/peça`, obs: det.obs || null });
  }
  // v922 — sublimação interna: papel (m/peça) por aplicação — "Total" digitado na FPP; demais locais: digitado ou o padrão do local
  {
    const prm = (g, k) => params.find((p) => p.tipo === "COMUM" && p.grupo === g && p.chave === k);
    let papel = 0;
    for (const a of Array.isArray(e.personalizacoes) ? e.personalizacoes : []) {
      if (a?.metodo !== "SUBLIMACAO" || !a.interno) continue;
      papel += n0(a.papel) > 0 ? n0(a.papel) : a.local === "TOTAL" ? 0 : Number(prm("SUB_PAPEL", a.local)?.valor) || 0;
    }
    if (papel > 0) {
      const metro = Number(prm("CONST", "SUB_PAPEL_METRO")?.valor) || null;
      out.push({ papel: "PAPEL_SUB", ref: { campo: "papelSubDet" }, derivado: true, categoria: "OUTROS", unidade: "M", nome: "PAPEL DE SUBLIMAÇÃO", det: e.papelSubDet || {},
        consumoPorPeca: papel, valorUnitario: metro, base: `${String(r3(papel)).replace(".", ",")} m/peça · sublimação`, obs: null });
    }
  }
  const botoes = n0(e.botaoQtd);
  if (botoes > 0) {
    const det = avDet.BOTAO || {};
    out.push({ papel: "BOTAO", ref: { campo: "aviamentosDet", chave: "BOTAO" }, categoria: "AVIAMENTO", unidade: "UN", embalagem: GROSA,
      nome: e.botaoTipo ? `BOTÃO ${String(e.botaoTipo).toUpperCase()}` : "BOTÃO", det,   // v410 — tipo do botão
      consumoPorPeca: botoes, valorUnitario: botaoUnit(get, e.botaoTipo) || null, base: `${botoes} un/peça · grosa de ${GROSA}`, obs: [obsBotao(e.botaoTipo), det.obs].filter(Boolean).join(" · ") || null });   // v413
  }
  (Array.isArray(e.extrasAviamentos) ? e.extrasAviamentos : []).forEach((x, idx) => {
    if (vazio(x.desc)) return;
    const det = x.det || {};
    if (x.unidade) {   // v411 — aviamento adicional: unidade (M/UN), consumo por peça e R$ por unidade
      const qc = n0(x.consumo) || 0;
      if (!(qc > 0)) return;
      out.push({ papel: `EXTRA${idx}`, ref: { campo: "extrasAviamentos", idx }, categoria: "AVIAMENTO", unidade: x.unidade === "M" ? "M" : "UN", nome: String(x.desc).trim().toUpperCase(), det,
        consumoPorPeca: qc, valorUnitario: n0(x.preco), base: `${String(qc).replace(".", ",")} ${x.unidade === "M" ? "m" : "un"}/peça`, obs: det.obs || null });
      return;
    }
    const q = n0(det.qtdPeca) || 1;
    const vp = n0(x.valor);
    out.push({ papel: `EXTRA${idx}`, ref: { campo: "extrasAviamentos", idx }, categoria: "AVIAMENTO", unidade: "UN", nome: String(x.desc).trim().toUpperCase(), det,
      consumoPorPeca: q, valorUnitario: vp ? Math.round((vp / q) * 10000) / 10000 : null, base: `${q} un/peça`, obs: det.obs || null });
  });
  return out;
}

// ---------- cadastro automático do artigo a partir da FPP ----------
const chaveDet = (d) => ({
  fornecedorId: d.fornecedorId ? Number(d.fornecedorId) : null,
  cor: vazio(d.cor) ? null : norm(d.cor),
  codigo: vazio(d.codigo) ? null : norm(d.codigo),
});
const temAlgumDetalhe = (d) => d && ["fornecedorId", "cor", "codigo", "largura", "gramatura", "rendimento", "tipoMalha", "obs"].some((k) => !vazio(d[k]));

// procura o artigo idêntico (mesma categoria, nome e mesmos campos de identificação, vazio = vazio); senão cria
export async function artigoDaFpp(m, fpp, db = prisma, { criar = true } = {}) {   // v851 — criar:false só procura (salvar a FPP não cadastra artigo)
  const k = chaveDet(m.det || {});
  // v523 — revenda: fornecedor digitado na ficha → cadastro de fornecedores pelo nome
  if (!k.fornecedorId && m.det?.fornecedorNome) {
    const nm = String(m.det.fornecedorNome).trim();
    const f = await db.fornecedor.findFirst({ where: { OR: [{ nome: { equals: nm, mode: "insensitive" } }, { nomeFantasia: { equals: nm, mode: "insensitive" } }, { razaoSocial: { equals: nm, mode: "insensitive" } }] }, select: { id: true } }).catch(() => null);
    if (f) k.fornecedorId = f.id;
  }
  // v1143 — nome padrão (sem fornecedor/cor dentro) e busca pelo nome normalizado: o mesmo artigo não nasce duas vezes
  const { nomePadrao, chaveNome } = await import("@/lib/artigoPadrao");
  const fornNome = k.fornecedorId ? (await db.fornecedor.findUnique({ where: { id: k.fornecedorId }, select: { nome: true, nomeFantasia: true } }).catch(() => null)) : null;
  const nomeStd = nomePadrao(m.nome, { fornecedor: fornNome?.nome || fornNome?.nomeFantasia || m.det?.fornecedorNome, cor: k.cor });
  const kn = new Set([chaveNome(m.nome), chaveNome(nomeStd)]);
  const cands = (await db.artigo.findMany({ where: { ativo: true, categoria: m.categoria, unidade: m.unidade, ...(k.fornecedorId ? { fornecedorId: k.fornecedorId } : {}) },   // v410 — mesma unidade
    select: { id: true, nome: true, fornecedorId: true, cor: true, codigo: true, origem: true } })).filter((a) => kn.has(chaveNome(a.nome)));
  const igual = cands.find((a) => (a.fornecedorId || null) === k.fornecedorId && (a.cor ? norm(a.cor) : null) === k.cor && (a.codigo ? norm(a.codigo) : null) === k.codigo);
  const d = m.det || {};
  const dados = {
    ...(n0(d.largura) != null ? { largura: n0(d.largura) } : {}),
    ...(n0(d.gramatura) != null ? { gramatura: n0(d.gramatura) } : {}),   // v803
    ...(m.categoria === "MALHA" && n0(d.rendimento) != null ? { rendimento: n0(d.rendimento) } : {}),
    ...(m.categoria === "MALHA" && ["RAMADA", "TUBULAR"].includes(d.tipoMalha) ? { tipoMalha: d.tipoMalha } : {}),
    ...(m.valorUnitario != null ? { valorUnitario: m.valorUnitario } : {}),
  };
  if (igual) {
    if (criar && Object.keys(dados).length) await db.artigo.update({ where: { id: igual.id }, data: dados });
    return igual.id;
  }
  if (!criar) return null;
  const novo = await db.artigo.create({ data: {
    categoria: m.categoria, nome: nomeStd, unidade: m.unidade, fornecedorId: k.fornecedorId, cor: k.cor, codigo: k.codigo,
    ...(m.det?.obs ? { especificacao: String(m.det.obs).toUpperCase() } : {}),
    ...dados, origem: "FPP", origemFppId: fpp.id,
  }, select: { id: true } });
  return novo.id;
}

// chamada depois de salvar a FPP: garante o cadastro de cada artigo e grava o id no detalhe
// v411 — listas (extrasAviamentos, materiasExtras): ref.idx
const lerDet = (e, ref) => (ref.idx != null ? (e[ref.campo]?.[ref.idx]?.det || {}) : ref.chave ? (e[ref.campo]?.[ref.chave] || {}) : (e[ref.campo] || {}));
function gravarDet(e, ref, det) {
  if (ref.idx != null) { const l = [...(e[ref.campo] || [])]; l[ref.idx] = { ...l[ref.idx], det }; return { ...e, [ref.campo]: l }; }
  if (ref.chave) return { ...e, [ref.campo]: { ...(e[ref.campo] || {}), [ref.chave]: det } };
  return { ...e, [ref.campo]: det };
}
export async function sincronizarArtigosFpp(fpp, db = prisma) {
  let novas = { ...(fpp.entradas || {}) };
  let mudou = false;
  const params = await db.fppParam.findMany({ where: { ativo: true }, select: { tipo: true, grupo: true, chave: true, valor: true, extra: true } });
  for (const m of materiaisDaFpp(fpp, params)) {
    // só cadastra quando alguém abriu o "+" e preencheu algo (FPP de proposta não enche o cadastro);
    // sem detalhe, o cadastro pelo nome acontece quando a FPP vira base de um pedido (demandaDoItem)
    if (!temAlgumDetalhe(m.det) || m.derivado) continue;   // v911 — ribana na cor da malha: não grava no detalhe da gola
    // v851 — só liga a FPP a um artigo que já existe; o cadastro novo nasce quando a FPP vira pedido (demandaDoItem)
    const id = await artigoDaFpp(m, fpp, db, { criar: false });
    if (!id) continue;
    let atual = lerDet(novas, m.ref);
    if (atual.artigoId !== id) { atual = { ...atual, artigoId: id }; novas = gravarDet(novas, m.ref, atual); mudou = true; }
    // v664 — demais cores do mesmo tecido também entram no cadastro de artigos
    if (Array.isArray(atual.variantes) && atual.variantes.length) {
      const vs = [];
      for (const v of atual.variantes) {
        if (!v || vazio(v.cor)) { vs.push(v); continue; }
        const vid = await artigoDaFpp({ ...m, det: { ...m.det, cor: v.cor, codigo: v.codigo || null, artigoId: undefined } }, fpp, db, { criar: false });
        if (!vid) { vs.push(v); continue; }
        vs.push({ ...v, artigoId: vid }); if (v.artigoId !== vid) mudou = true;
      }
      novas = gravarDet(novas, m.ref, { ...atual, variantes: vs });
    }
  }
  if (mudou) await db.fpp.update({ where: { id: fpp.id }, data: { entradas: novas } });
  return mudou;
}

// ---------- itens dos pedidos ----------
export function itensDoPedido(p) {
  const vistos = {};
  return (Array.isArray(p.itens) ? p.itens : []).map((it, i) => {
    const cod = String(it.codigo || `ITEM${i + 1}`).trim();
    vistos[cod] = (vistos[cod] || 0) + 1;
    const qtd = Number(it.qtd) || (it.grade || []).reduce((s, g) => s + (Number(g.qtd) || 0), 0);
    return { chave: vistos[cod] > 1 ? `${cod}#${vistos[cod]}` : cod, codigo: it.codigo || null, descricao: it.descricao || "", qtd, preco: n0(it.preco), grade: it.grade || [], fppId: it.fppId ? Number(it.fppId) : null, corFpp: it.corFpp || null,
      tipoPeca: it.tipoPeca || null, revenda: !!it.revenda || it.tipoPeca === "REVENDA" };   // v1474   // v664   // v612 — FPP indexada no lançamento
  });
}

// ---------- sugestão de FPP ----------
const PARADAS = new Set(["DE", "DA", "DO", "COM", "E", "EM", "SEM", "PARA", "C/", "S/", "-", "/", "MC", "ML"]);
const tokens = (s) => new Set(norm(s).replace(/[^A-Z0-9 ]/g, " ").split(" ").filter((t) => t.length > 1 && !PARADAS.has(t)));
function similaridade(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const t of A) if (B.has(t)) inter++;
  return inter / Math.min(A.size, B.size);
}
const soDig = (s) => String(s || "").replace(/\D/g, "");

// fpps: lista completa; clientes: [{id, cnpj, razaoSocial, nomeFantasia}]
export function sugerirFpps(item, pedido, fpps, clientes, max = 5) {
  const cnpj = soDig(pedido.cnpj);
  const cli = cnpj ? clientes.find((c) => soDig(c.cnpj) === cnpj) : null;
  const nomeCli = norm(pedido.cliente);
  const doCliente = (f) => (cli && f.clienteId === cli.id)
    || (nomeCli && f.clienteNome && (norm(f.clienteNome) === nomeCli || (cli && [cli.razaoSocial, cli.nomeFantasia].some((n) => n && norm(n) === norm(f.clienteNome)))))
    || (nomeCli && f.clienteNome && similaridade(f.clienteNome, pedido.cliente) >= 0.8);
  const base = fpps.filter(doCliente);
  const pontua = (f) => {
    const nome = Math.max(similaridade(item.descricao, f.nomeComercial || ""), similaridade(item.descricao, f.item || "") * 0.8);
    const vp = Number(f.valorProposto) || 0;
    const preco = Number(item.preco) || 0;
    const valor = vp && preco ? Math.max(0, 1 - Math.abs(vp - preco) / preco) : 0;
    return { nome, valor, score: nome * 60 + valor * 40 };
  };
  return base.map((f) => ({ f, ...pontua(f) }))
    .filter((x) => x.nome > 0 || x.valor > 0.9)
    .sort((a, b) => b.score - a.score || new Date(b.f.createdAt) - new Date(a.f.createdAt))
    .slice(0, max)
    .map(({ f, nome, valor, score }) => ({ id: f.id, numero: f.numero, item: f.item, nomeComercial: f.nomeComercial, negociacao: f.negociacao,
      valorProposto: f.valorProposto, createdAt: f.createdAt, score: Math.round(score), nome: Math.round(nome * 100), valor: Math.round(valor * 100) }));
}

// ---------- demanda ----------
// v525 — FPP alterada: refaz a demanda dos itens ainda no levantamento (fornecedor, cor, código, consumo, preço…)
// v1058 — demanda refeita (FPP mudou) herda a equiparação e a dispensa do artigo
export function herdaDem(d, antigas) {
  const x = (Array.isArray(antigas) ? antigas : []).find((y) => y.artigoId === d.artigoId) || {};
  // v1354 — consumo do banco do PCP escolhido no levantamento: continua valendo (a FPP fica guardada para comparar)
  const pcp = x.consumoPcp && x.papel === d.papel && Number(x.consumoPcp.qtdPecas) > 0
    ? { consumoPcp: x.consumoPcp, quantidadeFpp: d.quantidade, consumoFppPorPeca: d.consumoPorPeca, consumoPorPeca: x.consumoPcp.consumoPorPeca, quantidade: r3(x.consumoPcp.consumoPorPeca * (Number(d.consumoPorPeca) > 0 ? d.quantidade / d.consumoPorPeca : x.consumoPcp.qtdPecas)) } : {};
  return { ...pcp, equiparadoA: x.equiparadoA || null, ...(x.dispensado ? { dispensado: true, dispensadoPor: x.dispensadoPor || null, dispensadoEm: x.dispensadoEm || null, dispensadoMotivo: x.dispensadoMotivo || null } : {}) };
}
export async function refazerDemandasDaFpp(fppId, db = prisma) {
  const fpp = await db.fpp.findUnique({ where: { id: Number(fppId) } });
  if (!fpp) return 0;
  const its = await db.compraItem.findMany({ where: { fppId: fpp.id, status: "LEVANTAMENTO" } });
  for (const v of its) {
    const demanda = await demandaDoItem(fpp, Number(v.quantidade), db, null, v.corFpp || null, { pedidoNumero: v.pedidoNumero, chave: v.chave });
    await db.compraItem.update({ where: { id: v.id }, data: { demanda: demanda.map((d) => ({ ...d, ...herdaDem(d, v.demanda) })) } });
  }
  return its.length;
}
// v1304 — FPP alterada com o item já em PIC / cotação / OC: o documento não muda; o item do PIC ganha a crítica
//   "FPP referência atualizada — verificar" (info.alertasFpp), que aparece no PIC, na cotação e na OC até alguém dar visto.
export async function alertarFppAlterada(fppId, quem = null, db = prisma) {
  const fpp = await db.fpp.findUnique({ where: { id: Number(fppId) } });
  if (!fpp) return 0;
  const its = await db.compraItem.findMany({ where: { fppId: fpp.id, status: { in: ["PIC", "OC"] }, picId: { not: null } } });
  if (!its.length) return 0;
  const params = await db.fppParam.findMany({ where: { ativo: true }, select: { tipo: true, grupo: true, chave: true, valor: true, extra: true } });
  const chave = (l) => JSON.stringify((l || []).map((d) => [d.papel, d.artigoId, d.fornecedorId, d.cor, d.codigo, d.quantidade, d.valorUnitario, d.unidade, d.nome]));
  let n = 0;
  for (const v of its) {
    const nova = (await demandaDoItem(fpp, Number(v.quantidade), db, params, v.corFpp || null, { pedidoNumero: v.pedidoNumero, chave: v.chave })).map((d) => ({ ...d, ...herdaDem(d, v.demanda) }));
    if (chave(nova) === chave(v.demanda)) continue;
    const pis = await db.picItem.findMany({ where: { picId: v.picId } });
    for (const pi of pis) {
      const inf = pi.info || {};
      if (!(Array.isArray(inf.pedidos) ? inf.pedidos : []).some((o) => o.pedido === v.pedidoNumero && o.chave === v.chave)) continue;
      const al = (Array.isArray(inf.alertasFpp) ? inf.alertasFpp : []).filter((a) => !(a.pedido === v.pedidoNumero && a.chave === v.chave));
      al.push({ pedido: v.pedidoNumero, chave: v.chave, fppId: fpp.id, fppNumero: fpp.numero, em: new Date().toISOString(), por: quem || null });
      await db.picItem.update({ where: { id: pi.id }, data: { info: { ...inf, alertasFpp: al } } });
      n++;
    }
  }
  return n;
}
export async function vistoAlertaFpp(picItemIds, quem = null, db = prisma) {
  const ids = (Array.isArray(picItemIds) ? picItemIds : [picItemIds]).map(Number).filter(Boolean);
  for (const pi of await db.picItem.findMany({ where: { id: { in: ids } } })) {
    const inf = pi.info || {};
    await db.picItem.update({ where: { id: pi.id }, data: { info: { ...inf, alertasFpp: [], alertasFppVistos: [...(Array.isArray(inf.alertasFppVistos) ? inf.alertasFppVistos : []), ...(inf.alertasFpp || []).map((a) => ({ ...a, vistoPor: quem, vistoEm: new Date().toISOString() }))].slice(-20) } } });
  }
  return { ok: true };
}
// v1067 — grade: lista [{tam, qtd}] ou { pedidoNumero, chave } (busca a grade do item no pedido; só para revenda)
async function gradeDoItem(db, ref) {
  if (Array.isArray(ref) || !ref?.pedidoNumero) return Array.isArray(ref) ? ref : null;
  const p = await db.pedidoVenda.findUnique({ where: { numero: String(ref.pedidoNumero) }, select: { itens: true } }).catch(() => null);
  return p ? itensDoPedido(p).find((i) => i.chave === ref.chave)?.grade || null : null;
}
export async function demandaDoItem(fpp, qtd, db = prisma, params0 = null, corSel = null, grade = null) {
  const params = params0 || await db.fppParam.findMany({ where: { ativo: true }, select: { tipo: true, grupo: true, chave: true, valor: true, extra: true } });
  const gr = ehRevenda(fpp.item, fpp.tipo) && grade ? await gradeDoItem(db, grade) : null;
  const mats = materiaisDaFpp(fpp, params, corSel, gr);
  const ids = mats.map((m) => (m.det || {}).artigoId).filter(Boolean);
  const arts = ids.length ? await db.artigo.findMany({ where: { id: { in: ids } }, include: { fornecedor: { select: { id: true, nome: true, nomeFantasia: true, razaoSocial: true } } } }) : [];
  const porId = Object.fromEntries(arts.map((a) => [a.id, a]));
  const out = [];
  for (const m of mats) {
    let artigoId = (m.det || {}).artigoId;
    // v526 — o artigo gravado no detalhe não bate mais com o detalhe (fornecedor/cor/código mudaram na FPP): procura/cadastra o certo
    const k = chaveDet(m.det || {}), a0 = artigoId ? porId[artigoId] : null;
    const bate = a0 && (a0.fornecedorId || null) === k.fornecedorId && (a0.cor ? norm(a0.cor) : null) === k.cor && (a0.codigo ? norm(a0.codigo) : null) === k.codigo;
    if (!artigoId || !porId[artigoId] || (!bate && !(m.det?.fornecedorNome && !k.fornecedorId))) {   // FPP antiga, sem detalhe: cadastra pelo nome
      artigoId = await artigoDaFpp(m, fpp, db);
      porId[artigoId] = await db.artigo.findUnique({ where: { id: artigoId }, include: { fornecedor: { select: { id: true, nome: true, nomeFantasia: true, razaoSocial: true } } } });
    }
    const a = porId[artigoId];
    out.push({ papel: m.papel, artigoId, nome: a.nome, categoria: a.categoria, unidade: m.unidade,
      fornecedorId: a.fornecedorId, fornecedor: a.fornecedor ? (a.fornecedor.nome || a.fornecedor.nomeFantasia || a.fornecedor.razaoSocial || null) : null, cor: a.cor, codigo: a.codigo,
      largura: a.largura != null ? Number(a.largura) : null, base: m.base,
      consumoPorPeca: Math.round(m.consumoPorPeca * 10000) / 10000, quantidade: r3(m.consumoPorPeca * qtd), valorUnitario: m.valorUnitario,
      embalagem: m.embalagem || null, obs: m.obs || null, equiparadoA: null, ...(m.tamanho ? { tamanho: m.tamanho } : {}) });
  }
  return out;
}

// ---------- levantamento: equiparação e consolidado ----------
// A (menos detalhado) pode juntar ao B quando: mesma categoria, mesmo nome, e todo campo preenchido em A é igual em B,
// com B tendo ao menos um campo a mais preenchido.
export function podeEquiparar(a, b) {
  if (a.artigoId === b.artigoId || a.categoria !== b.categoria || norm(a.nome) !== norm(b.nome) || a.unidade !== b.unidade) return false;
  let aMais = 0;
  for (const k of CAMPOS_ID) {
    const va = vazio(a[k]) ? null : norm(a[k]), vb = vazio(b[k]) ? null : norm(b[k]);
    if (va != null && va !== vb) return false;
    if (va == null && vb != null) aMais++;
  }
  return aMais > 0;
}

export function montarLevantamento(itens) {
  const linhas = [];
  for (const it of itens) (Array.isArray(it.demanda) ? it.demanda : []).forEach((d, idx) => !d?.dispensado && linhas.push({ ...d, itemId: it.id, idx, pedidoNumero: it.pedidoNumero, chave: it.chave, descricao: it.descricao, cliente: it.cliente, entrega: it.entrega, qtdPecas: Number(it.quantidade) }));
  // artigos distintos que aparecem
  const arts = {};
  for (const l of linhas) if (!arts[l.artigoId]) arts[l.artigoId] = { artigoId: l.artigoId, nome: l.nome, categoria: l.categoria, unidade: l.unidade, embalagem: l.embalagem || null, fornecedorId: l.fornecedorId, fornecedor: l.fornecedor, cor: l.cor, codigo: l.codigo, largura: l.largura };
  const lista = Object.values(arts);
  // sugestões: para cada artigo sem equiparação aceita, os mais detalhados compatíveis
  const equiparacoes = [];
  for (const a of lista) {
    const pendentes = linhas.filter((l) => l.artigoId === a.artigoId && !l.equiparadoA);
    if (!pendentes.length) continue;
    const alvos = lista.filter((b) => podeEquiparar(a, b));
    if (alvos.length) equiparacoes.push({ de: a, para: alvos, quantidade: r3(pendentes.reduce((s, l) => s + l.quantidade, 0)), linhas: pendentes.length });
  }
  // consolidado: pelo artigo efetivo (equiparado ou o próprio)
  const cons = {};
  for (const l of linhas) {
    const efetivo = l.equiparadoA || l.artigoId;
    const a = arts[efetivo] || arts[l.artigoId];
    const c = (cons[efetivo] ||= { ...a, artigoId: efetivo, quantidade: 0, pedidos: new Set(), itens: 0, juntados: new Set(), valorEstimado: 0, origens: {} });
    c.quantidade += l.quantidade; c.pedidos.add(l.pedidoNumero); c.itens++;
    // v524 — de onde vem a demanda: pedido, cliente e quanto de cada um
    const o = (c.origens[l.pedidoNumero] ||= { pedido: l.pedidoNumero, cliente: l.cliente || null, entrega: l.entrega || null, quantidade: 0 });
    o.quantidade += Number(l.quantidade) || 0;
    // v996 — itens de origem (pedido + item) para dispensar compras direto na demanda consolidada
    const oi = ((c.origensItens ||= {})[`${l.pedidoNumero}|${l.chave}`] ||= { pedido: l.pedidoNumero, chave: l.chave, cliente: l.cliente || null, avulsa: /^AV\d+$/.test(String(l.pedidoNumero)), quantidade: 0 });
    oi.quantidade += Number(l.quantidade) || 0;
    if (l.equiparadoA) c.juntados.add(l.artigoId);
    if (l.valorUnitario) c.valorEstimado += l.quantidade * l.valorUnitario;
  }
  const consolidado = Object.values(cons).map((c) => ({ ...c, quantidade: r3(c.quantidade),
    compra: c.embalagem ? Math.ceil(r3(c.quantidade) / c.embalagem) : null,   // v405 — botão: grosas inteiras
    valorEstimado: Math.round(c.valorEstimado * 100) / 100,
    pedidos: [...c.pedidos], juntados: [...c.juntados].map((id) => arts[id]),
    origensItens: Object.values(c.origensItens || {}).map((o) => ({ ...o, quantidade: r3(o.quantidade) })),
    origens: Object.values(c.origens).map((o) => ({ ...o, quantidade: r3(o.quantidade) })).sort((a, b) => String(a.entrega ? new Date(a.entrega).toISOString() : "9").localeCompare(String(b.entrega ? new Date(b.entrega).toISOString() : "9")) || String(a.pedido).localeCompare(String(b.pedido))) })).sort((a, b) => a.nome.localeCompare(b.nome));
  return { linhas, equiparacoes, consolidado };
}

// ---------- v406 — cruzamento com o estoque ----------
const efetivo = (d) => d.equiparadoA || d.artigoId;
// necessidade de um item por artigo efetivo
export function necessidade(item) {
  const n = {};
  for (const d of Array.isArray(item.demanda) ? item.demanda : []) if (!d?.dispensado) n[efetivo(d)] = r3((n[efetivo(d)] || 0) + (Number(d.quantidade) || 0));   // v1058 — artigo dispensado não conta
  return n;
}
const cabe = (nec, disp) => Object.entries(nec).every(([a, q]) => (disp[a] || 0) + 1e-9 >= q);
const tira = (nec, disp) => { for (const [a, q] of Object.entries(nec)) disp[a] = r3((disp[a] || 0) - q); };
const ordemEntrega = (a, b) => String(a.entrega ? new Date(a.entrega).toISOString() : "9999").localeCompare(String(b.entrega ? new Date(b.entrega).toISOString() : "9999")) || String(a.pedidoNumero).localeCompare(String(b.pedidoNumero));

// itens: [{ id, pedidoNumero, entrega, demanda }]; disponivel: { artigoId: qtd }
// 1º atende pedidos inteiros (todos os itens), em ordem de entrega; 2º, com o que sobrou, itens inteiros em ordem de entrega.
// Item nunca é atendido pela metade: ou sai 100% do estoque ou vai para compra.
export const aDefinir = (i) => (Array.isArray(i?.demanda) ? i.demanda : []).some((d) => d && d.aDefinir);   // v592 — avulsa sem quantidade: vai para compra
export function cruzarEstoque(itens, disponivel) {
  const disp = Object.fromEntries(Object.entries(disponivel).map(([k, v]) => [k, Math.max(0, Number(v) || 0)]));
  const comDemanda = itens.filter((i) => Object.keys(necessidade(i)).length && !aDefinir(i));
  const pedidos = {};
  for (const i of comDemanda) (pedidos[i.pedidoNumero] ||= { pedidoNumero: i.pedidoNumero, entrega: i.entrega, itens: [] }).itens.push(i);
  const lista = Object.values(pedidos).sort(ordemEntrega);
  const atendidos = new Set();
  const completos = new Set();
  for (const p of lista) {
    const nec = {};
    for (const i of p.itens) for (const [a, q] of Object.entries(necessidade(i))) nec[a] = r3((nec[a] || 0) + q);
    if (cabe(nec, disp)) { tira(nec, disp); p.itens.forEach((i) => atendidos.add(i.id)); completos.add(p.pedidoNumero); }
  }
  for (const i of [...comDemanda].sort(ordemEntrega)) {
    if (atendidos.has(i.id)) continue;
    const nec = necessidade(i);
    if (cabe(nec, disp)) { tira(nec, disp); atendidos.add(i.id); }
  }
  return { atendidos: [...atendidos], completos: [...completos], sobra: disp };
}

// itens no levantamento de pedidos ainda em andamento
// v417 — fase do pedido no PCP do Maycon: só LEVANTAMENTO e COMPRAS estão em compras; programado, em produção ou concluído
//   já tem a matéria-prima comprada. Sem informação do PCP (não está no cronograma) → "FORA"
const semAc = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
// v421 — compra pendente no PCP (coluna Compras): casa o item pelo nome do produto
const compraPendente = (p, produto) => (Array.isArray(p.cronoCompras) ? p.cronoCompras : []).some((c) => !produto || semAc(c.produto) === semAc(produto));
export function faseCompraPcp(p) {
  if (compraPendente(p)) return "COMPRAS";
  const its = (Array.isArray(p.cronoItens) ? p.cronoItens : []).filter((i) => !i.complemento);
  const txt = (i) => `${i.situacao || ""} ${i.etapa || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (its.length) return its.some((i) => /LEVANTAMENTO|COMPRA/.test(txt(i))) ? "COMPRAS" : "PRODUCAO";
  const sit = String(p.cronoSituacao || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (!sit || /NAO ESTA NO CRONOGRAMA/.test(sit)) return "FORA";
  return /LEVANTAMENTO|COMPRA/.test(sit) ? "COMPRAS" : "PRODUCAO";
}

// v418 — fase de um item no PCP (casado pelo código do item = itemCode); sem o item no PCP, vale a fase do pedido
export function faseItemPcp(p, chave) {
  const cod = String(chave || "").split("#")[0];
  const ci = (Array.isArray(p.cronoItens) ? p.cronoItens : []).find((x) => String(x.itemCode || "") === cod);
  if (!ci) return { fase: faseCompraPcp(p), coluna: null };
  if (compraPendente(p, ci.produto)) return { fase: "COMPRAS", coluna: "COMPRAS" };   // v421
  const t = `${ci.situacao || ""} ${ci.etapa || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  return { fase: /LEVANTAMENTO|COMPRA/.test(t) ? "COMPRAS" : "PRODUCAO", coluna: /LEVANTAMENTO/.test(t) ? "LEVANTAMENTO" : /COMPRA/.test(t) ? "COMPRAS" : String(ci.situacao || "").toUpperCase() };
}

// v496 — pedido de um item da avulsa: o do próprio item; o do cabeçalho só vale para avulsa antiga (itens sem o campo)
export function pedidoDoItemAvulsa(c, i) {
  const temCampo = (Array.isArray(c.itens) ? c.itens : []).some((x) => x && Object.prototype.hasOwnProperty.call(x, "pedidoRef"));
  if (temCampo) return i.pedidoRef || null;
  return c.destino === "PEDIDO" ? c.pedidoRef || null : null;
}
// v1604 — sugestão #136 (Leandro): um item da avulsa pode servir a 2+ pedidos (pedidoRef + pedidosExtra)
export function pedidosDoItemAvulsa(c, i) {
  const p = pedidoDoItemAvulsa(c, i);
  if (!p) return [];
  const ex = (Array.isArray(i?.pedidosExtra) ? i.pedidosExtra : []).map((x) => String(x?.pedidoRef || "").trim()).filter(Boolean);
  return [...new Set([p, ...ex])];
}
export const ehAvulsa = (num) => /^AV\d+$/.test(String(num || ""));   // v419 — itens de compra avulsa (pedidoNumero "AV<id>")
// v862 — itens com compras dispensadas: Set "pedido|chave"
export async function itensDispensados(db = prisma, pedidos = null) {
  const l = await db.compraDispensaItem.findMany({ where: pedidos ? { pedidoNumero: { in: pedidos } } : {} }).catch(() => []);
  const s = new Set(l.map((x) => `${x.pedidoNumero}|${x.chave}`));
  s.lista = l;
  return s;
}
export async function pedidosDispensados(db = prisma) {
  return new Set((await db.compraDispensa.findMany({ select: { pedidoNumero: true } }).catch(() => [])).map((x) => x.pedidoNumero));
}

// v419 — compra avulsa → itens no levantamento (um por linha), com artigo achado ou criado pelo nome + unidade (+ fornecedor)
export async function sincronizarAvulsa(c, db = prisma) {
  const num = `AV${c.id}`;
  const atuais = await db.compraItem.findMany({ where: { pedidoNumero: num } });
  if (c.status === "CANCELADA") { await db.compraItem.deleteMany({ where: { pedidoNumero: num } }); return; }
  const statusDe = { ABERTA: "LEVANTAMENTO", COMPRADA: "OC", RECEBIDA: "ENTREGUE" }[c.status] || "LEVANTAMENTO";
  // v685 — linha com a demanda excluída (removidaCompras) não volta; a chave segue a posição original da linha
  const its = (Array.isArray(c.itens) ? c.itens : []).map((i, idx) => ({ i, idx })).filter(({ i }) => i.nome && !i.removidaCompras);   // v592 — quantidade em branco = a definir pelo comprador
  const chaves = new Set();
  for (const { i, idx } of its) {
    const chave = `ITEM${idx + 1}`; chaves.add(chave);
    const unidade = (await import("@/lib/unidades")).UNIDADES_COMPRA_COD.includes(i.unidade) ? i.unidade : "UN";   // v1650
    const forn = i.fornecedorId ? Number(i.fornecedorId) : null;
    let art = await db.artigo.findFirst({ where: { ativo: true, unidade, fornecedorId: forn, nome: { equals: i.nome, mode: "insensitive" } }, select: { id: true, categoria: true } });
    if (!art) art = await db.artigo.create({ data: { categoria: "OUTROS", nome: i.nome, unidade, fornecedorId: forn, origem: "AVULSA" }, select: { id: true, categoria: true } });
    const refs = pedidosDoItemAvulsa(c, i);   // v475 — pedido por item · v496 — sem herdar o do cabeçalho · v1604 — 2+ pedidos
    const destino = refs.length ? `PEDIDO${refs.length > 1 ? "S" : ""} ${refs.join(", ")}` : "OPERAÇÃO";
    const dados = { descricao: i.nome, quantidade: Number(i.quantidade) || 0, cliente: `AVULSA ${c.numero || `#${c.id}`} · ${destino}`,
      entrega: i.bomPara ? new Date(`${i.bomPara}T00:00:00Z`) : null, status: statusDe,
      demanda: [{ papel: "AVULSA", artigoId: art.id, nome: i.nome, categoria: art.categoria, unidade, fornecedorId: forn, fornecedor: i.fornecedorNome || null,
        cor: null, codigo: null, largura: null, consumoPorPeca: 1, quantidade: Number(i.quantidade) || 0, valorUnitario: null, embalagem: null, obs: i.obs || null, equiparadoA: null, ...(Number(i.quantidade) > 0 ? {} : { aDefinir: true }) }] };
    const ex = atuais.find((x) => x.chave === chave);
    if (ex) { if (ex.status === "LEVANTAMENTO" || ["OC", "ENTREGUE", "LEVANTAMENTO"].includes(ex.status)) await db.compraItem.update({ where: { id: ex.id }, data: dados }); }
    else await db.compraItem.create({ data: { pedidoNumero: num, chave, ...dados } });
  }
  const sobra = atuais.filter((x) => !chaves.has(x.chave)).map((x) => x.id);
  if (sobra.length) await db.compraItem.deleteMany({ where: { id: { in: sobra } } });
}

// v522 — uma vez: tira a gola viés da demanda dos itens que ainda estão no levantamento
const K_VIES = "COMPRAS_GOLA_VIES_V522";
async function limparGolaVies(db) {
  if (await db.finConfig.findUnique({ where: { chave: K_VIES } }).catch(() => null)) return;
  const l = await db.compraItem.findMany({ where: { status: "LEVANTAMENTO" }, select: { id: true, demanda: true } });
  let n = 0;
  for (const i of l) {
    const d = Array.isArray(i.demanda) ? i.demanda : [];
    const f = d.filter((m) => !(m?.papel === "GOLA" && ehGolaVies(m.nome)));
    if (f.length !== d.length) { await db.compraItem.update({ where: { id: i.id }, data: { demanda: f } }); n++; }
  }
  await db.finConfig.create({ data: { chave: K_VIES, valor: JSON.stringify({ em: new Date().toISOString(), itens: n }) } }).catch(() => null);
}

// v526 — demandas do levantamento sempre conforme a FPP atual (no máx. a cada 20 s)
let _refeitoEm = 0;
export async function refazerLevantamento(db = prisma, forcar = false) {
  if (!forcar && Date.now() - _refeitoEm < 20000) return 0;
  _refeitoEm = Date.now();
  const its = await db.compraItem.findMany({ where: { status: "LEVANTAMENTO", fppId: { not: null } } });
  if (!its.length) return 0;
  const fpps = Object.fromEntries((await db.fpp.findMany({ where: { id: { in: [...new Set(its.map((i) => i.fppId))] } } })).map((f) => [f.id, f]));
  const params = await db.fppParam.findMany({ where: { ativo: true }, select: { tipo: true, grupo: true, chave: true, valor: true, extra: true } });
  const chave = (l) => JSON.stringify((l || []).map((d) => [d.papel, d.artigoId, d.fornecedorId, d.cor, d.codigo, d.quantidade, d.valorUnitario, d.unidade, d.nome]));
  let n = 0;
  for (const v of its) {
    const fpp = fpps[v.fppId]; if (!fpp) continue;
    const nova = (await demandaDoItem(fpp, Number(v.quantidade), db, params, v.corFpp || null, { pedidoNumero: v.pedidoNumero, chave: v.chave })).map((d) => ({ ...d, ...herdaDem(d, v.demanda) }));
    if (chave(nova) !== chave(v.demanda)) { await db.compraItem.update({ where: { id: v.id }, data: { demanda: nova } }); n++; }
  }
  return n;
}

export async function itensAbertos(db = prisma) {
  try { await limparGolaVies(db); } catch (e) { console.log("compras/gola viés:", e.message); }
  try { await refazerLevantamento(db); } catch (e) { console.log("compras/refazer levantamento:", e.message); }
  const dispensados = await pedidosDispensados(db);   // v419
  const dItens = await itensDispensados(db);   // v862
  const itens = (await db.compraItem.findMany({ where: { status: "LEVANTAMENTO" }, orderBy: [{ entrega: "asc" }, { pedidoNumero: "asc" }] })).filter((i) => !dispensados.has(i.pedidoNumero) && !dItens.has(`${i.pedidoNumero}|${i.chave}`));
  const peds = await db.pedidoVenda.findMany({ where: { numero: { in: [...new Set(itens.map((i) => i.pedidoNumero))] }, status: "ANDAMENTO" }, select: { numero: true, cliente: true, fonte: true, cronoItens: true, cronoSituacao: true, cronoCompras: true } });
  const porNum = Object.fromEntries(peds.map((p) => [p.numero, p]));
  for (const i of itens) if (!i.cliente && porNum[i.pedidoNumero]?.cliente) i.cliente = porNum[i.pedidoNumero].cliente;   // v524 — nome do cliente sempre presente
  // v417/v418 — item programado/em produção no PCP sai do levantamento
  // v1053 — pedido lançado no sistema: o item no levantamento ainda não foi para o PCP (mesma regra da Sincronização de pedidos);
  //   antes, pedido já "em produção" no PCP (outros itens) escondia do levantamento os itens que ganharam FPP depois
  const abertos = itens.filter((i) => ehAvulsa(i.pedidoNumero) || (porNum[i.pedidoNumero] && (porNum[i.pedidoNumero].fonte === "SISTEMA" || faseItemPcp(porNum[i.pedidoNumero], i.chave).fase !== "PRODUCAO")));
  try { await equipararPeloEstoque(abertos, db); } catch (e) { console.log("compras/equiparar estoque:", e.message); }   // v625
  return abertos;
}

// v625/v626 — demanda × estoque pelo ARTIGO INTERNO (tipo de malha/tecido) + COR (fornecedor e código podem variar):
// a demanda sem estoque próprio passa a usar (em memória) o artigo do estoque equivalente com saldo; grava ao autorizar/gerar PIC.
export async function equipararPeloEstoque(itens, db = prisma) {
  const { tiposInternos, casaEstoque, CATS_TIPO } = await import("@/lib/artigosInternos");
  const dems = itens.flatMap((i) => (Array.isArray(i.demanda) ? i.demanda : []).filter((d) => !d.equiparadoA && CATS_TIPO.includes(d.categoria)));
  if (!dems.length) return itens;
  const tipos = await tiposInternos(db);
  const est = await db.artigo.findMany({ where: { ativo: true, categoria: { in: CATS_TIPO }, quantidade: { gt: 0 } },
    select: { id: true, categoria: true, nome: true, artigoInterno: true, cor: true, codigo: true, unidade: true, quantidade: true } });
  if (!est.length) return itens;
  const proprios = Object.fromEntries((await db.artigo.findMany({ where: { id: { in: [...new Set(dems.map((d) => d.artigoId))] } },
    select: { id: true, artigoInterno: true, nome: true, quantidade: true } })).map((a) => [a.id, a]));
  for (const d of dems) {
    const a = proprios[d.artigoId];
    if (a && Number(a.quantidade) > 0) continue;   // o próprio artigo tem estoque: fica com ele
    const dem = { categoria: d.categoria, nome: d.nome || a?.nome, artigoInterno: a?.artigoInterno || null, cor: d.cor, codigo: d.codigo, unidade: d.unidade };
    const c = est.filter((e) => e.id !== d.artigoId && casaEstoque(dem, e, tipos)).sort((x, y) => Number(y.quantidade) - Number(x.quantidade))[0];
    if (c) { d.equiparadoA = c.id; d.autoEstoque = true; }
  }
  return itens;
}
// grava a equiparação automática (ao autorizar o atendimento pelo estoque ou gerar o PIC)
export async function gravarEquiparacaoAuto(itens, db = prisma) {
  for (const i of itens) {
    const dem = Array.isArray(i.demanda) ? i.demanda : [];
    if (!dem.some((d) => d.autoEstoque)) continue;
    await db.compraItem.update({ where: { id: i.id }, data: { demanda: dem.map(({ autoEstoque, ...d }) => d) } }).catch(() => null);
  }
}

// reservas do estoque: itens atendidos pelo estoque cujo material ainda não seguiu para a produção.
// Libera sozinho quando o pedido saiu do andamento ou o item já está EM PRODUÇÃO/CONCLUÍDO no cronograma do Maycon.
export async function reservasEstoque(db = prisma) {
  const res = await db.compraItem.findMany({ where: { status: "ESTOQUE", reservaLiberada: false } });
  if (!res.length) return {};
  const peds = Object.fromEntries((await db.pedidoVenda.findMany({ where: { numero: { in: [...new Set(res.map((r) => r.pedidoNumero))] } }, select: { numero: true, status: true, cronoItens: true, cronoSituacao: true } })).map((p) => [p.numero, p]));
  const seguiu = (sit) => /PRODU|CONCLU|FATURAD/i.test(String(sit || ""));
  const out = {};
  for (const r of res) {
    const p = peds[r.pedidoNumero];
    const cod = r.chave.split("#")[0];
    const ci = p && Array.isArray(p.cronoItens) ? p.cronoItens.find((x) => String(x.itemCode || "") === cod) : null;
    if (!p || p.status !== "ANDAMENTO" || (ci ? seguiu(ci.situacao) : false)) { await db.compraItem.update({ where: { id: r.id }, data: { reservaLiberada: true } }); continue; }
    for (const [a, q] of Object.entries(necessidade(r))) out[a] = r3((out[a] || 0) + q);
  }
  return out;
}

export async function disponivelEstoque(artigoIds, db = prisma) {
  const ids = [...new Set(artigoIds.map(Number))];
  const arts = await db.artigo.findMany({ where: { id: { in: ids } }, select: { id: true, quantidade: true } });
  const reservas = await reservasEstoque(db);
  const saldo = Object.fromEntries(arts.map((a) => [a.id, Number(a.quantidade) || 0]));
  const disp = Object.fromEntries(ids.map((id) => [id, r3(Math.max(0, (saldo[id] || 0) - (reservas[id] || 0)))]));
  return { saldo, reservas, disponivel: disp };
}


// v469 — saiu da rota /api/compras/cruzar para ser usada também na geração do PIC
export async function simularCruzamento() {
  const itens = await itensAbertos();
  const lev = montarLevantamento(itens);
  const ids = lev.consolidado.map((c) => c.artigoId);
  const { saldo, reservas, disponivel } = await disponivelEstoque(ids);
  const { atendidos, completos, sobra } = cruzarEstoque(itens, disponivel);
  const at = new Set(atendidos);
  // por artigo: demanda, saldo, reservado, disponível, atendido pelo estoque, a comprar (demanda dos itens não atendidos − sobra)
  const artigos = lev.consolidado.map((c) => {
    let atendido = 0, paraCompra = 0;
    for (const i of itens) { const q = necessidade(i)[c.artigoId] || 0; if (at.has(i.id)) atendido += q; else paraCompra += q; }
    const comprar = r3(Math.max(0, paraCompra - (sobra[c.artigoId] || 0)));
    return { ...c, saldo: r3(saldo[c.artigoId] || 0), reservado: r3(reservas[c.artigoId] || 0), disponivel: r3(disponivel[c.artigoId] || 0),
      atendido: r3(atendido), paraCompra: r3(paraCompra), sobra: r3(sobra[c.artigoId] || 0), comprar, comprarEmb: c.embalagem && comprar ? Math.ceil(comprar / c.embalagem) : null };
  });
  const peds = {};
  for (const i of itens) {
    const p = (peds[i.pedidoNumero] ||= { numero: i.pedidoNumero, cliente: i.cliente, entrega: i.entrega, itens: [] });
    p.itens.push({ id: i.id, chave: i.chave, descricao: i.descricao, quantidade: Number(i.quantidade), fppNumero: i.fppNumero, atendido: at.has(i.id), semDemanda: !Object.keys(necessidade(i)).length,
      demanda: (i.demanda || []).map((d) => ({ nome: d.nome, cor: d.cor, codigo: d.codigo, fornecedor: d.fornecedor, quantidade: d.quantidade, unidade: d.unidade, artigoId: d.equiparadoA || d.artigoId })) });
  }
  const pedidos = Object.values(peds).map((p) => {
    const n = p.itens.filter((x) => !x.semDemanda);
    const a = n.filter((x) => x.atendido).length;
    return { ...p, completo: completos.includes(p.numero), situacao: !n.length ? "SEM DEMANDA" : a === n.length ? "COMPLETO" : a ? "PARCIAL" : "COMPRA" };
  }).sort((a, b) => String(a.entrega ? new Date(a.entrega).toISOString() : "9").localeCompare(String(b.entrega ? new Date(b.entrega).toISOString() : "9")));
  return { pedidos, artigos, atendidos, itens };
}


// ---------- v406 — integração com o PCP do Maycon (ele lê; nada é gravado no banco dele) ----------
const K_EXT = "COMPRAS|EXT_TOKEN";
export async function tokenExterno(db = prisma, renovar = false) {
  if (process.env.COMPRAS_EXT_TOKEN && process.env.COMPRAS_EXT_TOKEN.length >= 16) return process.env.COMPRAS_EXT_TOKEN;
  const atual = (await db.finConfig.findUnique({ where: { chave: K_EXT } }).catch(() => null))?.valor;
  if (atual && !renovar) return atual;
  const novo = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await db.finConfig.upsert({ where: { chave: K_EXT }, create: { chave: K_EXT, valor: novo }, update: { valor: novo } });
  return novo;
}

// v627 — situação em compras dos pedidos lançados no sistema (direto das compras, sem esperar a leitura do PCP):
// todos os itens liberados (material principal garantido) ou serviço → A PROGRAMAR; senão EM COMPRAS
export async function situacaoComprasSistema(peds, db = prisma) {
  const sis = (peds || []).filter((p) => p.fonte === "SISTEMA");
  if (!sis.length) return {};
  const cis = await db.compraItem.findMany({ where: { pedidoNumero: { in: sis.map((p) => p.numero) }, OR: [{ liberadoEm: { not: null } }, { status: { in: ["ESTOQUE", "ENTREGUE"] } }] }, select: { pedidoNumero: true, chave: true } });
  const disp = new Set((await dispensasParaPcp(db)).map((d) => d.pedidoNumero));   // v759
  const dItens = await itensDispensados(db, sis.map((p) => p.numero));   // v862 — item dispensado conta como liberado
  const out = {};
  for (const p of sis) {
    if (p.tipoPedido === "SERVIÇO" || disp.has(p.numero)) { out[p.numero] = "A PROGRAMAR"; continue; }
    const chaves = itensDoPedido(p).map((i) => i.chave);
    const lib = new Set([...cis.filter((c) => c.pedidoNumero === p.numero).map((c) => c.chave), ...chaves.filter((c) => dItens.has(`${p.numero}|${c}`))]);
    out[p.numero] = chaves.length && chaves.every((c) => lib.has(c)) ? "A PROGRAMAR" : lib.size ? "EM COMPRAS · PARTE A PROGRAMAR" : "EM COMPRAS";
  }
  return out;
}

// v759 — item com a compra resolvida (liberado, atendido pelo estoque ou tudo recebido) e pedidos com compras dispensadas
// vão para o PCP independentemente do layout
const RESOLVIDO = ["ESTOQUE", "ENTREGUE"];
export const compraResolvida = (c) => !!c && (!!c.liberadoEm || RESOLVIDO.includes(c.status));
async function dispensasParaPcp(db = prisma) {
  return (await db.compraDispensa.findMany().catch(() => [])).filter((d) => d.motivo !== "PEDIDO EXCLUÍDO (LIXEIRA)");
}

// v622 — só para conhecimento do PCP: pedidos lançados no sistema com itens ainda em compras (não liberados)
const ETAPA_COMPRA = { LEVANTAMENTO: "LEVANTAMENTO", REPROVADO: "LEVANTAMENTO", PIC: "PIC", OC: "ORDEM_DE_COMPRA", NF: "AGUARDANDO_RECEBIMENTO" };
export async function emComprasParaPcp({ pedido } = {}, db = prisma) {
  const ps = await db.pedidoVenda.findMany({ where: { fonte: "SISTEMA", status: "ANDAMENTO", NOT: { tipoPedido: "SERVIÇO" }, ...(pedido ? { numero: String(pedido) } : {}) } });
  if (!ps.length) return [];
  const cis = await db.compraItem.findMany({ where: { pedidoNumero: { in: ps.map((p) => p.numero) } } });
  const disp = new Set((await dispensasParaPcp(db)).map((d) => d.pedidoNumero));   // v759 — dispensado já vai nos liberados
  const dItens = await itensDispensados(db, ps.map((p) => p.numero));   // v862
  let perso = {};   // v1239 — DTF/sublimação na NORT também nos itens ainda em compras
  try { perso = await (await import("@/lib/personalizacaoExt")).statusParaPcp(ps.map((p) => p.numero)); } catch (e) { console.log("perso/emCompras:", e.message); }
  const out = [];
  for (const p of ps) {
    if (disp.has(p.numero)) continue;
    const itens = itensDoPedido(p).map((i, k) => {
      const c = cis.find((x) => x.pedidoNumero === p.numero && x.chave === i.chave);
      const pz = perso[`${p.numero}|${k + 1}`];   // v1239
      if (!(i.qtd > 0) || compraResolvida(c) || dItens.has(`${p.numero}|${i.chave}`)) return null;   // v1812 — item todo cancelado não vai ao PCP    // já está nos liberados (A PROGRAMAR)
      return { chave: i.chave, codigo: i.codigo, descricao: i.descricao, quantidade: i.qtd, tipoPeca: i.tipoPeca, revenda: i.revenda,   // v1474 grade: (Array.isArray(p.itens) ? p.itens : []).find((x) => String(x.codigo || "") === String(i.codigo || ""))?.grade || [],
        etapaCompras: c ? ETAPA_COMPRA[c.status] || c.status : "SINCRONIZACAO", fppNumero: c?.fppNumero || null, entrega: (Array.isArray(p.itens) ? p.itens : []).find((x) => String(x.codigo || "") === String(i.codigo || ""))?.entrega || null,
        materialPrincipal: (Array.isArray(c?.demanda) ? c.demanda : []).filter((d) => ["PRINCIPAL", "REVENDA"].includes(d.papel)).map((d) => ({ nome: d.nome, cor: d.cor, codigo: d.codigo, quantidade: d.quantidade, unidade: d.unidade })), ...(pz ? { item: k + 1, personalizacao: pz } : {}) };
    }).filter(Boolean);
    if (!itens.length) continue;
    out.push({ pedido: p.numero, cliente: p.cliente, emissao: p.emissao, entrega: p.despacho, vendedor: p.vendedor, tipoPedido: p.tipoPedido, interno: p.interno, oc: p.oc, fonte: "SISTEMA",
      situacao: "EM_COMPRAS", itens });
  }
  return out;
}

// itens liberados para programar, com o pedido completo (cabeçalho, grade, parâmetros da OP, FPP e materiais)
export async function liberadosParaPcp({ desde, pedido } = {}, db = prisma) {
  // v613 — liberado = matéria-prima principal garantida (aviamentos podem estar pendentes)
  // v759 — também o item com a compra resolvida sem data de liberação (atendido pelo estoque / tudo recebido)
  const dt = desde ? new Date(desde) : null;
  // v792c — leitura com "desde": também volta o item já liberado cujo PEDIDO foi alterado depois (grade, detalhes, descrição…)
  const alterados = dt ? (await db.pedidoVenda.findMany({ where: { updatedAt: { gte: dt } }, select: { numero: true } })).map((p) => p.numero) : [];
  // v1239 — personalização (DTF/sublimação) que mudou no sistema da NORT também traz o pedido de volta
  if (dt) { try { for (const n of await (await import("@/lib/personalizacaoExt")).pedidosPersoDesde(dt)) if (!alterados.includes(n)) alterados.push(n); } catch (e) { console.log("perso/desde:", e.message); } }
  // PCP — layout trocado/incluído (lançamento salvo ou layout anexado no pedido) também traz o pedido de volta
  if (dt) { try {
    const ppsAlt = await db.pp.findMany({ where: { numero: { not: null }, OR: [{ updatedAt: { gte: dt } }, { anexos: { some: { categoria: "LAYOUT", createdAt: { gte: dt } } } }] }, select: { numero: true } });
    for (const x of ppsAlt) if (!alterados.includes(x.numero)) alterados.push(x.numero);
  } catch (e) { console.log("layout/desde:", e.message); } }
  const where = { status: { notIn: ["LEVANTAMENTO", "REPROVADO"] }, OR: [
    { liberadoEm: dt ? { gte: dt } : { not: null } },
    { liberadoEm: null, status: { in: ["ESTOQUE", "ENTREGUE"] }, ...(dt ? { updatedAt: { gte: dt } } : {}) },
    ...(alterados.length ? [{ pedidoNumero: { in: alterados }, OR: [{ liberadoEm: { not: null } }, { status: { in: ["ESTOQUE", "ENTREGUE"] } }] }] : []),
  ] };
  if (pedido) where.pedidoNumero = String(pedido);
  const itens = (await db.compraItem.findMany({ where, orderBy: { liberadoEm: "asc" } })).filter((i) => !ehAvulsa(i.pedidoNumero));
  const peds = Object.fromEntries((await db.pedidoVenda.findMany({ where: { numero: { in: [...new Set(itens.map((i) => i.pedidoNumero))] } } })).map((p) => [p.numero, p]));
  const out = {};
  for (const i of itens) {
    const p = peds[i.pedidoNumero];
    if (!p || p.status === "CANCELADO") continue;   // v1812
    const doPedido = itensDoPedido(p);
    const idx = doPedido.findIndex((x) => x.chave === i.chave);
    if (idx >= 0 && !(doPedido[idx].qtd > 0)) continue;   // v1812 — item todo cancelado
    const bruto = idx >= 0 ? (p.itens || [])[idx] || {} : {};
    const o = (out[p.numero] ||= {
      pedido: p.numero, cliente: p.cliente, cnpj: p.cnpj, emissao: p.emissao, entrega: p.despacho, oc: p.oc, vendedor: p.vendedor, tipoPedido: p.tipoPedido,
      condicao: p.condicao, obs: p.obs, interno: p.interno, totalItens: doPedido.length, itens: [],
      fonte: p.fonte === "SISTEMA" ? "SISTEMA" : "KM", destino: "A_PROGRAMAR",   // v612 — o PCP recebe os itens liberados em A PROGRAMAR
    });
    o.itens.push({ _n: idx + 1,
      chave: i.chave, codigo: bruto.codigo || i.chave.split("#")[0], descricao: bruto.descricao || i.descricao, quantidade: Number(bruto.qtd) || Number(i.quantidade),   // v792c — quantidade atual do pedido
      grade: bruto.grade || [], op: bruto.op || null, parametros: bruto.parametros || [],
      entrega: bruto.entrega || null,   // v869 — data de entrega do item (pedido sem data única); vazio = a do pedido
      origemMaterial: i.status === "ESTOQUE" ? "ESTOQUE" : "OC", liberadoEm: i.liberadoEm || i.updatedAt, fppNumero: i.fppNumero, _fppId: idx >= 0 ? doPedido[idx].fppId : null,
      aviamentosPendentes: !["ESTOQUE", "ENTREGUE"].includes(i.status),   // v613 — principal ok; aviamento ainda chegando
      materiais: (i.demanda || []).map((d) => ({ nome: d.nome, categoria: d.categoria, fornecedor: d.fornecedor, cor: d.cor, codigo: d.codigo, quantidade: d.quantidade, unidade: d.unidade, obs: d.obs || null })),
    });
  }
  // v759 — compras dispensadas: o pedido vai inteiro para o PCP (itens que ainda não vieram), com a data da dispensa
  const disps = (await dispensasParaPcp(db)).filter((d) => (!pedido || d.pedidoNumero === String(pedido)) && (!dt || new Date(d.createdAt) >= dt));
  const pDisp = disps.length ? await db.pedidoVenda.findMany({ where: { numero: { in: disps.map((d) => d.pedidoNumero) }, fonte: "SISTEMA", status: "ANDAMENTO", NOT: { tipoPedido: "SERVIÇO" } } }) : [];
  for (const p of pDisp) {
    const d = disps.find((x) => x.pedidoNumero === p.numero);
    const doPedido = itensDoPedido(p);
    const cis = await db.compraItem.findMany({ where: { pedidoNumero: p.numero } });
    const o = (out[p.numero] ||= { pedido: p.numero, cliente: p.cliente, cnpj: p.cnpj, emissao: p.emissao, entrega: p.despacho, oc: p.oc, vendedor: p.vendedor, tipoPedido: p.tipoPedido,
      condicao: p.condicao, obs: p.obs, interno: p.interno, totalItens: doPedido.length, itens: [], fonte: "SISTEMA", destino: "A_PROGRAMAR" });
    o.comprasDispensadas = true;
    doPedido.forEach((it, idx) => {
      if (!(it.qtd > 0) || o.itens.some((x) => x.chave === it.chave)) return;
      const bruto = (p.itens || [])[idx] || {};
      const c = cis.find((x) => x.chave === it.chave);
      o.itens.push({ _n: idx + 1, chave: it.chave, codigo: bruto.codigo || it.codigo || it.chave.split("#")[0], descricao: bruto.descricao || it.descricao, quantidade: Number(it.qtd),
        grade: bruto.grade || [], op: bruto.op || null, parametros: bruto.parametros || [], origemMaterial: "DISPENSADO", liberadoEm: d.createdAt, entrega: bruto.entrega || null,
        fppNumero: c?.fppNumero || null, _fppId: it.fppId || null, aviamentosPendentes: false,
        materiais: (c?.demanda || []).map((m) => ({ nome: m.nome, categoria: m.categoria, fornecedor: m.fornecedor, cor: m.cor, codigo: m.codigo, quantidade: m.quantidade, unidade: m.unidade, obs: m.obs || null })) });
    });
  }
  // v862 — item com compras dispensadas: vai para o PCP como o pedido dispensado, só aquele item
  const dLista = (await itensDispensados(db)).lista.filter((d) => (!pedido || d.pedidoNumero === String(pedido)) && (!dt || new Date(d.createdAt) >= dt));
  const pDi = dLista.length ? await db.pedidoVenda.findMany({ where: { numero: { in: [...new Set(dLista.map((d) => d.pedidoNumero))] }, fonte: "SISTEMA", status: "ANDAMENTO", NOT: { tipoPedido: "SERVIÇO" } } }) : [];
  for (const p of pDi) {
    const doPedido = itensDoPedido(p);
    const cis = await db.compraItem.findMany({ where: { pedidoNumero: p.numero } });
    const o = (out[p.numero] ||= { pedido: p.numero, cliente: p.cliente, cnpj: p.cnpj, emissao: p.emissao, entrega: p.despacho, oc: p.oc, vendedor: p.vendedor, tipoPedido: p.tipoPedido,
      condicao: p.condicao, obs: p.obs, interno: p.interno, totalItens: doPedido.length, itens: [], fonte: "SISTEMA", destino: "A_PROGRAMAR" });
    doPedido.forEach((it, idx) => {
      const d = dLista.find((x) => x.pedidoNumero === p.numero && x.chave === it.chave);
      if (!d || !(it.qtd > 0) || o.itens.some((x) => x.chave === it.chave)) return;
      const bruto = (p.itens || [])[idx] || {};
      const c = cis.find((x) => x.chave === it.chave);
      o.itens.push({ _n: idx + 1, chave: it.chave, codigo: bruto.codigo || it.codigo || it.chave.split("#")[0], descricao: bruto.descricao || it.descricao, quantidade: Number(it.qtd),
        grade: bruto.grade || [], op: bruto.op || null, parametros: bruto.parametros || [], origemMaterial: "DISPENSADO", liberadoEm: d.createdAt, entrega: bruto.entrega || null,
        fppNumero: c?.fppNumero || null, _fppId: it.fppId || null, aviamentosPendentes: false,
        materiais: (c?.demanda || []).map((m) => ({ nome: m.nome, categoria: m.categoria, fornecedor: m.fornecedor, cor: m.cor, codigo: m.codigo, quantidade: m.quantidade, unidade: m.unidade, obs: m.obs || null })) });
    });
  }
  // v621 — pedido de serviço lançado no sistema: vai direto para o PCP em A PROGRAMAR (não passa por compras)
  const servs = await db.pedidoVenda.findMany({ where: { fonte: "SISTEMA", tipoPedido: "SERVIÇO", status: "ANDAMENTO", ...(pedido ? { numero: String(pedido) } : {}), ...(desde ? { updatedAt: { gte: new Date(desde) } } : {}) } }).catch(() => []);   // v792c — alteração do pedido também volta
  for (const p of servs) {
    if (out[p.numero]) continue;
    const its = itensDoPedido(p);
    const pecas = pecasDoServico(p.itens || [], its);   // v1276 — serviços na mesma peça: sequência de execução
    out[p.numero] = { pedido: p.numero, cliente: p.cliente, cnpj: p.cnpj, emissao: p.emissao, entrega: p.despacho, oc: p.oc, vendedor: p.vendedor, tipoPedido: p.tipoPedido,
      condicao: p.condicao, obs: p.obs, interno: p.interno, totalItens: its.length, fonte: "SISTEMA", destino: "A_PROGRAMAR", servico: true,
      itens: its.map((i, k) => ({ _n: k + 1, chave: i.chave, codigo: i.codigo, descricao: i.descricao, quantidade: i.qtd,
        grade: (p.itens || [])[k]?.grade || [], op: null, parametros: (p.itens || [])[k]?.parametros || [], origemMaterial: "SERVICO",   // v792c — serviço também manda grade e detalhes
        liberadoEm: p.createdAt, fppNumero: null, materiais: [], aviamentosPendentes: false, peca: pecas[k] || null })) };
  }
  // v1430/v1431 — item sem FPP na compra (ex.: compras dispensadas): usa a FPP indexada no item do pedido
  const semFpp = Object.values(out).flatMap((p) => p.itens).filter((i) => !(Number(i.fppNumero) > 0) && i._fppId);
  if (semFpp.length) {
    const fpI = await db.fpp.findMany({ where: { id: { in: [...new Set(semFpp.map((i) => Number(i._fppId)))] } }, select: { id: true, numero: true } }).catch(() => []);
    const porId = Object.fromEntries(fpI.map((f) => [f.id, f.numero]));
    for (const i of semFpp) if (porId[Number(i._fppId)]) i.fppNumero = porId[Number(i._fppId)];
  }
  // v1431 — ainda sem FPP: usa a FPP do item padrão do cadastro (pelo código do item: código padrão ou código do KM)
  const semFpp2 = Object.values(out).flatMap((p) => p.itens).filter((i) => !(Number(i.fppNumero) > 0) && String(i.codigo || "").trim());
  if (semFpp2.length) {
    const cods = [...new Set(semFpp2.map((i) => String(i.codigo).trim()))];
    const ips = await db.itemPadrao.findMany({ where: { fppNumero: { not: null }, OR: [{ codigoPadrao: { in: cods } }, { codigo: { in: cods } }] }, select: { codigo: true, codigoPadrao: true, fppNumero: true } }).catch(() => []);
    const porCod = {};
    for (const x of ips) { if (x.codigoPadrao) porCod[x.codigoPadrao] = x.fppNumero; if (x.codigo && !porCod[x.codigo]) porCod[x.codigo] = x.fppNumero; }
    for (const i of semFpp2) { const n = porCod[String(i.codigo).trim()]; if (n) i.fppNumero = n; }
  }
  // PCP: preço de facção sugerido na FPP do item (R$/peça), para vir pré-preenchido na OS de costura
  const nums = [...new Set(Object.values(out).flatMap((p) => p.itens.map((i) => Number(i.fppNumero)).filter((n) => n > 0)))];
  const facFpp = {};
  if (nums.length) {
    const fpps = await db.fpp.findMany({ where: { numero: { in: nums } }, select: { numero: true, entradas: true } }).catch(() => []);
    for (const f of fpps) { const t = String((f.entradas && f.entradas.faccao) ?? "").trim(); const v = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); if (v > 0) facFpp[f.numero] = Math.round(v * 100) / 100; }
  }
  // v1085 — DTF/sublimação feitos no sistema da NORT (Gerson): status de cada item (o PCP segue lendo que o item está nessa etapa)
  let perso = {};
  try { perso = await (await import("@/lib/personalizacaoExt")).statusParaPcp(Object.keys(out)); } catch (e) { console.log("perso/pcp:", e.message); }
  // v1276 — identificador do pedido: "CLIENTE - IDENTIFICADOR" (clienteRotulo) para diferenciar pedidos do mesmo cliente
  const idents = Object.keys(out).length ? await db.pedidoVenda.findMany({ where: { numero: { in: Object.keys(out) } }, select: { numero: true, identificador: true } }).catch(() => []) : [];
  for (const x of idents) if (out[x.numero]) { out[x.numero].identificador = x.identificador || null; }
  for (const o of Object.values(out)) { o.identificador ??= null; o.clienteRotulo = o.identificador ? `${o.cliente} - ${o.identificador}` : o.cliente; }
  // v1474 — produto de revenda: o PCP recebe a marcação (tipoPeca REVENDA, revenda: true) e deixa fora das métricas de produção
  const pvR = Object.keys(out).length ? Object.fromEntries((await db.pedidoVenda.findMany({ where: { numero: { in: Object.keys(out) } }, select: { numero: true, itens: true } }).catch(() => [])).map((p) => [p.numero, p.itens])) : {};
  const revendaDe = (num, n) => { const it = n ? (Array.isArray(pvR[num]) ? pvR[num] : [])[n - 1] : null; return it ? { tipoPeca: it.tipoPeca || null, revenda: !!it.revenda || it.tipoPeca === "REVENDA" } : {}; };
  // PCP — assinatura do layout de cada item (foto do item ou layout anexado no pedido): o PCP avisa troca/inclusão de layout
  let lay = null;
  try { lay = await assinaturasLayout(Object.keys(out), db); } catch (e) { console.log("layout/assinatura:", e.message); }
  // v775 — #59: cada item traz o endereço dos arquivos (layout e detalhes de personalização) — GET /api/ext/arquivos, mesmo X-Api-Key
  return Object.values(out).map((p) => ({ ...p, liberadosItens: p.itens.length, pedidoCompleto: p.itens.length >= p.totalItens,
    itens: p.itens.map(({ _n, _fppId, ...i }) => ({ ...i, ...revendaDe(p.pedido, _n), faccaoFpp: facFpp[Number(i.fppNumero)] || null, ...(_n && perso[`${p.pedido}|${_n}`] ? { personalizacao: perso[`${p.pedido}|${_n}`] } : {}), ...(_n && lay ? { layoutAss: lay[`${p.pedido}|${_n}`] || "" } : {}), ...(_n ? { item: _n, arquivos: `/api/ext/arquivos?pedido=${encodeURIComponent(p.pedido)}&item=${_n}` } : {}) })) }));
}

// PCP — assinatura do layout por item ("pedido|n" → hash). Mesma regra do /api/ext/arquivos:
//   a foto do item; sem foto, o 1º layout anexado no pedido (geral ou "Item n · …"). Vazio = sem layout.
async function assinaturasLayout(nums, db = prisma) {
  if (!nums.length) return {};
  const pps = await db.pp.findMany({ where: { numero: { in: nums } }, select: { id: true, numero: true } });
  if (!pps.length) return {};
  const ids = pps.map((x) => x.id);
  const its = await db.$queryRawUnsafe(`SELECT "id", "ppId", CASE WHEN coalesce("fotoBase64", '') = '' THEN '' ELSE md5(regexp_replace("fotoBase64", '^data:[^,]*,', '')) END AS h
    FROM "PpItem" WHERE "ppId" = ANY($1::int[]) ORDER BY "ppId", "id"`, ids);
  const anx = await db.ppAnexo.findMany({ where: { ppId: { in: ids }, categoria: "LAYOUT" }, orderBy: { id: "asc" }, select: { id: true, ppId: true, nome: true } });
  const r = {};
  for (const pp of pps) {
    its.filter((i) => i.ppId === pp.id).forEach((i, k) => {
      const n = k + 1;
      if (i.h) { r[`${pp.numero}|${n}`] = i.h; return; }
      const a = anx.find((x) => x.ppId === pp.id && (() => { const m = String(x.nome || "").match(/^Item (\d+) · /); return !m || Number(m[1]) === n; })());
      r[`${pp.numero}|${n}`] = a ? "anexo:" + a.id : "";
    });
  }
  return r;
}

// v1276 — serviços vinculados à mesma peça (item.peca = { grupo, ordem } no pedido): cada um sabe qual vem antes e depois.
//   O PCP só inicia um serviço quando o anterior da mesma peça termina.
export function pecasDoServico(itensPv, its) {
  const grupos = {};
  itensPv.forEach((it, k) => { const g = Number(it?.peca?.grupo) || 0; if (g > 0) (grupos[g] ||= []).push({ k, ordem: Number(it.peca.ordem) || 1 }); });
  const r = {};
  for (const [g, l] of Object.entries(grupos)) {
    if (l.length < 2) continue;   // peça com um serviço só não tem sequência
    l.sort((a, b) => a.ordem - b.ordem || a.k - b.k);
    l.forEach((x, i) => { r[x.k] = { grupo: `PECA${g}`, ordem: i + 1, total: l.length, servicos: l.map((y) => its[y.k]?.chave).filter(Boolean),
      anterior: i > 0 ? its[l[i - 1].k]?.chave || null : null, proximo: i < l.length - 1 ? its[l[i + 1].k]?.chave || null : null }; });
  }
  return r;
}

// ---------- v685 — excluir demanda de compra em qualquer etapa e gerar de novo as demandas de um pedido ----------
// v734 — excluir demanda: só o master ou quem lançou a compra avulsa; justificativa obrigatória, que vai para as mensagens de quem incluiu
const semAcN = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const nomeDe = (u) => `${u?.nome || ""} ${u?.sobrenome || ""}`.trim();
export async function excluirDemandas(ids, quem, db = prisma, { usuario = null, justificativa = "" } = {}) {
  const just = String(justificativa || "").trim();
  if (just.length < 3) return { error: "Escreva a justificativa da exclusão." };
  if (!usuario) return { error: "Usuário inválido." };
  const l = await db.compraItem.findMany({ where: { id: { in: (ids || []).map(Number).filter(Boolean) } } });
  if (!l.length) return { ok: true, excluidos: 0, etapas: [] };
  const avIds = [...new Set(l.filter((v) => /^AV\d+$/.test(v.pedidoNumero)).map((v) => Number(v.pedidoNumero.slice(2))))];
  const AV = Object.fromEntries((avIds.length ? await db.compraAvulsa.findMany({ where: { id: { in: avIds } } }) : []).map((c) => [c.id, c]));
  const eu = semAcN(nomeDe(usuario));
  const autorDe = (v) => (/^AV\d+$/.test(v.pedidoNumero) ? AV[Number(v.pedidoNumero.slice(2))]?.criadoPorNome : v.vinculadoPorNome) || null;
  if (!usuario.isMaster) {
    const sem = l.filter((v) => !(/^AV\d+$/.test(v.pedidoNumero) && eu && semAcN(autorDe(v)) === eu));
    if (sem.length) return { error: `Só o master ou quem lançou a compra avulsa exclui a demanda. Sem permissão: ${sem.map((v) => `${v.pedidoNumero} ${v.chave}`).join(", ")}.` };
  }
  const quemNome = quem || nomeDe(usuario);
  for (const v of l) {
    if (/^AV\d+$/.test(v.pedidoNumero)) {   // compra avulsa: a linha fica marcada para não voltar
      const c = await db.compraAvulsa.findUnique({ where: { id: Number(v.pedidoNumero.slice(2)) } }).catch(() => null);
      const k = Number(String(v.chave).replace(/\D/g, "")) - 1;
      if (c && Array.isArray(c.itens) && c.itens[k]) await db.compraAvulsa.update({ where: { id: c.id }, data: { itens: c.itens.map((x, j) => (j === k ? { ...x, removidaCompras: true, removidaPor: quemNome, removidaMotivo: just } : x)) } }).catch(() => null);
    }
    await db.compraItem.delete({ where: { id: v.id } });
  }
  // mensagem para quem incluiu cada demanda (uma por pessoa, com as linhas excluídas)
  const us = await db.usuario.findMany({ where: { ativo: true }, select: { id: true, nome: true, sobrenome: true } }).catch(() => []);
  const porAutor = {};
  for (const v of l) {
    const a = semAcN(autorDe(v)); if (!a) continue;
    const dest = us.find((x) => semAcN(nomeDe(x)) === a) || us.find((x) => semAcN(x.nome) === a);
    if (!dest || dest.id === usuario.id) continue;
    const c = AV[Number(v.pedidoNumero.slice(2))];
    const rot = /^AV\d+$/.test(v.pedidoNumero) ? `AVULSA ${c?.numero || v.pedidoNumero} · ${v.descricao || v.chave}` : `PEDIDO ${v.pedidoNumero} · ${v.chave.replace(/^ITEM(\d)/i, "ITEM $1")}${v.descricao ? ` ${v.descricao}` : ""}`;
    (porAutor[dest.id] ||= []).push(rot);
  }
  for (const [paraId, rots] of Object.entries(porAutor))
    await db.mensagem.create({ data: { deId: usuario.id, paraId: Number(paraId), texto: `🗑 DEMANDA DE COMPRA EXCLUÍDA por ${quemNome}: ${rots.join("; ")}. Justificativa: ${just}`.slice(0, 2000) } }).catch(() => null);
  return { ok: true, excluidos: l.length, etapas: l.map((v) => ({ pedido: v.pedidoNumero, chave: v.chave, status: v.status })) };
}
// apaga as demandas do pedido (em qualquer etapa) e gera de novo, no levantamento, pelos itens com FPP
export async function regerarDemandasPedido(numero, quem, db = prisma) {
  const p = await db.pedidoVenda.findUnique({ where: { numero: String(numero) } });
  if (!p) return { error: "Pedido não encontrado." };
  const antes = await db.compraItem.findMany({ where: { pedidoNumero: p.numero } });
  const fppAntes = Object.fromEntries(antes.map((v) => [v.chave, v.fppId]));
  await db.compraItem.deleteMany({ where: { pedidoNumero: p.numero } });
  await db.compraDispensa.deleteMany({ where: { pedidoNumero: p.numero } }).catch(() => null);
  const params = await db.fppParam.findMany({ where: { ativo: true }, select: { tipo: true, grupo: true, chave: true, valor: true, extra: true } });
  let gerados = 0; const semFpp = [];
  const dItens = await itensDispensados(db, [p.numero]);   // v862 — item com compras dispensadas não volta a gerar demanda
  for (const it of itensDoPedido(p)) {
    if (dItens.has(`${p.numero}|${it.chave}`)) continue;
    const fppId = it.fppId || fppAntes[it.chave] || null;
    if (!fppId) { semFpp.push(it.chave); continue; }
    const fpp = await db.fpp.findUnique({ where: { id: Number(fppId) } });
    if (!fpp) { semFpp.push(it.chave); continue; }
    const demanda = await demandaDoItem(fpp, it.qtd, db, params, it.corFpp || null, it.grade);
    await db.compraItem.create({ data: { pedidoNumero: p.numero, chave: it.chave, descricao: it.descricao, quantidade: it.qtd, valorUnitario: it.preco || null, cliente: p.cliente, entrega: p.despacho,
      fppId: fpp.id, fppNumero: fpp.numero, corFpp: it.corFpp || null, status: "LEVANTAMENTO", demanda, vinculadoPorNome: quem || null } });
    gerados++;
  }
  return { ok: true, apagados: antes.length, gerados, semFpp };
}

// ---------- v911 — dispensa em qualquer etapa e ajuste do PIC ----------
// muda a parte do item no PIC: necAntes → necDepois (por artigo efetivo).
// v913 — o ajuste segue para a cotação (não cancelada, sem OC) e para a OC ainda ABERTA; OC já enviada/faturada não muda
export async function ajustarPicDoItem(item, necAntes, necDepois = {}, db = prisma) {
  if (!item?.picId) return { mudou: 0, travadas: [] };
  const linhas = await db.picItem.findMany({ where: { picId: item.picId }, include: { ocItens: { select: { id: true, ocId: true, quantidade: true, oc: { select: { id: true, numero: true, status: true } } } } } });
  const arts = new Set([...Object.keys(necAntes || {}), ...Object.keys(necDepois || {})]);
  let mudou = 0; const travadas = [];
  for (const a of arts) {
    const antes = Number(necAntes?.[a]) || 0, depois = Number(necDepois?.[a]) || 0;
    const delta = r3(depois - antes);
    if (!delta) continue;
    const l = linhas.find((x) => String(x.artigoId) === String(a));
    const ocs = (l?.ocItens || []).filter((o) => o.oc?.status !== "CANCELADA");
    const trav = ocs.filter((o) => o.oc?.status !== "ABERTA");
    if (trav.length) { travadas.push(...trav.map((o) => o.oc.numero)); continue; }
    const inf = l?.info || {};
    const outros = (Array.isArray(inf.pedidos) ? inf.pedidos : []).filter((o) => !(o.pedido === item.pedidoNumero && o.chave === item.chave));
    const meus = depois > 0 ? [{ pedido: item.pedidoNumero, chave: item.chave, cliente: item.cliente || null, quantidade: r3(depois), avulsa: ehAvulsa(item.pedidoNumero), reprovado: false }] : [];
    if (l) {
      const qtd = r3(Math.max(0, Number(l.quantidade) + delta));
      const apagar = (!outros.length && !meus.length) || qtd <= 0;
      // OC aberta: o item da OC acompanha (sem nada, sai da OC; OC vazia é cancelada)
      for (const o of ocs) {
        const qo = r3(Math.max(0, Number(o.quantidade) + delta));
        if (apagar || qo <= 0) {
          await db.ocItem.delete({ where: { id: o.id } }).catch(() => null);
          if (!(await db.ocItem.count({ where: { ocId: o.ocId } }).catch(() => 1))) await db.ordemCompra.update({ where: { id: o.ocId }, data: { status: "CANCELADA" } }).catch(() => null);
        } else await db.ocItem.update({ where: { id: o.id }, data: { quantidade: qo } }).catch(() => null);
      }
      await ajustarCotacoes(l.id, delta, apagar, db);
      if (apagar) await db.picItem.delete({ where: { id: l.id } }).catch(() => null);
      else await db.picItem.update({ where: { id: l.id }, data: { quantidade: qtd, info: { ...inf, demanda: r3(Math.max(0, (Number(inf.demanda) || 0) + delta)), pedidos: [...outros, ...meus] } } });
      mudou++;
    } else if (depois > 0) {
      const art = await db.artigo.findUnique({ where: { id: Number(a) } });
      if (!art) continue;
      const d = (item.demanda || []).find((x) => String(efetivo(x)) === String(a)) || {};
      await db.picItem.create({ data: { picId: item.picId, artigoId: art.id, quantidade: r3(depois), fornecedorId: art.fornecedorId || d.fornecedorId || null, valorUnitario: art.valorUnitario ?? null,
        info: { nome: art.nome, cor: art.cor || null, codigo: art.codigo || null, largura: art.largura != null ? Number(art.largura) : null, unidade: d.unidade || art.unidade, embalagem: d.embalagem || null, demanda: r3(depois), sobra: 0, pedidos: meus } } });
      mudou++;
    }
  }
  return { mudou, travadas: [...new Set(travadas)] };
}
// v913 — cotações ainda em aberto que pedem a linha do PIC: quantidade acompanha; linha que sai some da cotação (cotação vazia é cancelada)
async function ajustarCotacoes(picItemId, delta, apagar, db = prisma) {
  const cs = (await db.cotacao.findMany({ where: { status: { in: ["GERADA", "ENVIADA", "RESPONDIDA"] } } }).catch(() => []))
    .filter((c) => (Array.isArray(c.itens) ? c.itens : []).some((i) => (i.picItemIds || []).includes(picItemId)));
  for (const c of cs) {
    const its = [];
    for (const i of c.itens) {
      if (!(i.picItemIds || []).includes(picItemId)) { its.push(i); continue; }
      const ids = (i.picItemIds || []).filter((x) => x !== picItemId);
      const q = r3(Math.max(0, (Number(i.quantidade) || 0) + delta));
      if ((apagar && !ids.length) || q <= 0) continue;
      its.push({ ...i, quantidade: q, picItemIds: apagar ? ids : i.picItemIds });
    }
    await db.cotacao.update({ where: { id: c.id }, data: its.length ? { itens: its } : { itens: its, status: "CANCELADA" } }).catch(() => null);
  }
}
// v1058 — dispensar só UM artigo de um item (o resto do item segue em compras). Antes o "D" de uma linha de artigo
//   (levantamento consolidado, PIC, OC) tirava o item inteiro de compras, com todos os artigos dele.
export async function dispensarArtigoDoItem({ pedidoNumero, chave, artigoId, artigoIds = null, quem = null, motivo = null }, db = prisma) {
  const v = await db.compraItem.findUnique({ where: { pedidoNumero_chave: { pedidoNumero: String(pedidoNumero), chave: String(chave) } } });
  // v1668 — a demanda já saiu de compras (ex.: linha de compra avulsa) mas a linha continua pendurada no PIC/OC: tira só a origem
  if (!v) {
    const r = await tirarOrigemDoPic({ pedidoNumero: String(pedidoNumero), chave: String(chave), artigoId }, db).catch(() => ({ n: 0 }));
    if (r.n || r.travadas?.length) return { ok: true, itemInteiro: false, travadas: r.travadas, soPic: true };
    if (ehAvulsa(pedidoNumero)) { const t = await tirarDeCompras({ pedidoNumero: String(pedidoNumero), chave: String(chave) }, db, { quem, motivo }); return { ok: true, itemInteiro: true, travadas: t.travadas || [] }; }
    return { error: "Demanda não encontrada." };
  }
  // v1233 — item já liberado/entregue (ex.: pedido dispensado) que ficou pendurado no PIC: tira a origem dele da linha do artigo
  if (v.status === "ENTREGUE" || v.liberadoEm) {
    const r = await tirarOrigemDoPic({ pedidoNumero: v.pedidoNumero, chave: v.chave, artigoId }, db);
    return r.n ? { ok: true, itemInteiro: false, travadas: r.travadas, soPic: true } : { error: "Item já liberado/entregue e fora do PIC: nada a dispensar." };
  }
  let a = String(artigoId);
  const dem = Array.isArray(v.demanda) ? v.demanda : [];
  // v1588 — linha consolidada do levantamento: o id é o do artigo efetivo e os juntados a ele vêm em artigoIds
  const ids = new Set([artigoId, ...(artigoIds || [])].filter(Boolean).map(String));
  const doGrupo = dem.find((d) => !d?.dispensado && (ids.has(String(efetivo(d))) || ids.has(String(d.artigoId))));
  if (doGrupo) a = String(efetivo(doGrupo));
  // v1585 — a linha da tela pode trazer outro id do mesmo artigo (levantamento antigo, artigo recriado ou juntado):
  //   casa pelo artigo em si (nome + cor + fornecedor) antes de desistir
  if (!dem.some((d) => !d?.dispensado && String(efetivo(d)) === a)) {
    const art = await db.artigo.findUnique({ where: { id: Number(artigoId) || 0 }, select: { nome: true, cor: true, fornecedorId: true, artigoInterno: true } }).catch(() => null);
    const nz = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
    const igual = (d) => art && (nz(d.nome) === nz(art.nome) || (art.artigoInterno && nz(d.nome) === nz(art.artigoInterno))) && nz(d.cor) === nz(art.cor);
    const achado = dem.find((d) => !d?.dispensado && igual(d));
    if (achado) a = String(efetivo(achado));
    else {
      // já dispensado na demanda mas ainda pendurado no PIC: tira só a origem do PIC
      const r = await tirarOrigemDoPic({ pedidoNumero: v.pedidoNumero, chave: v.chave, artigoId }, db);
      if (r.n) return { ok: true, itemInteiro: false, travadas: r.travadas, soPic: true };
      return { error: `Este artigo não está na demanda do item (o item pede: ${dem.filter((d) => !d?.dispensado).map((d) => d.nome).join(", ") || "nada"}).` };
    }
  }
  const antes = necessidade(v);
  const nova = dem.map((d) => (!d?.dispensado && String(efetivo(d)) === a ? { ...d, dispensado: true, dispensadoPor: quem, dispensadoEm: new Date().toISOString(), dispensadoMotivo: motivo || null } : d));
  const depois = necessidade({ ...v, demanda: nova });
  let travadas = [];
  if (v.picId && ["PIC", "OC", "NF"].includes(v.status)) travadas = (await ajustarPicDoItem(v, antes, depois, db)).travadas || [];
  await db.compraItem.update({ where: { id: v.id }, data: { demanda: nova } });
  // sem nenhum artigo para comprar: o item inteiro sai de compras (vai para o PCP), como o dispensar do item
  if (!Object.keys(depois).length) {
    if (!ehAvulsa(v.pedidoNumero)) await db.compraDispensaItem.upsert({ where: { pedidoNumero_chave: { pedidoNumero: v.pedidoNumero, chave: v.chave } }, create: { pedidoNumero: v.pedidoNumero, chave: v.chave, motivo: motivo || "todos os artigos dispensados", porNome: quem }, update: {} });
    const r = await tirarDeCompras({ pedidoNumero: v.pedidoNumero, chave: v.chave }, db, { quem, motivo });
    return { ok: true, itemInteiro: true, travadas: [...new Set([...travadas, ...(r.travadas || [])])] };
  }
  return { ok: true, itemInteiro: false, travadas };
}
// v1233 — tira do PIC a origem (pedido/item) de um artigo — ou de todos, sem artigoId; linha sem origem sai do PIC (OC enviada não muda)
export async function tirarOrigemDoPic({ pedidoNumero, chave = null, artigoId = null }, db = prisma) {
  const travadas = []; let n = 0;
  const pis = await db.picItem.findMany({ where: { ...(artigoId ? { artigoId: Number(artigoId) } : {}), info: { path: ["pedidos"], array_contains: [{ pedido: String(pedidoNumero) }] } },
    include: { ocItens: { select: { id: true, ocId: true, quantidade: true, oc: { select: { numero: true, status: true } } } } } }).catch(() => []);
  const ehDele = (o) => o && String(o.pedido) === String(pedidoNumero) && (!chave || String(o.chave) === String(chave));
  for (const pi of pis) {
    const peds = Array.isArray(pi.info?.pedidos) ? pi.info.pedidos : [];
    const meus = peds.filter(ehDele);
    if (!meus.length) continue;
    const ocs = (pi.ocItens || []).filter((o) => o.oc?.status !== "CANCELADA");
    const trav = ocs.filter((o) => o.oc?.status !== "ABERTA");
    if (trav.length) { travadas.push(...trav.map((o) => o.oc.numero)); continue; }
    const resto = peds.filter((o) => !ehDele(o));
    const tira = meus.reduce((s, o) => s + (Number(o.quantidade) || 0), 0);
    const qtd = r3(Math.max(0, Number(pi.quantidade) - tira));
    if (!resto.length || qtd <= 0) {
      for (const o of ocs) { await db.ocItem.delete({ where: { id: o.id } }).catch(() => null); if (!(await db.ocItem.count({ where: { ocId: o.ocId } }).catch(() => 1))) await db.ordemCompra.update({ where: { id: o.ocId }, data: { status: "CANCELADA" } }).catch(() => null); }
      await ajustarCotacoes(pi.id, 0, true, db).catch(() => null);
      await db.picItem.delete({ where: { id: pi.id } }).catch(() => null);
    } else {
      for (const o of ocs) await db.ocItem.update({ where: { id: o.id }, data: { quantidade: r3(Math.max(0, Number(o.quantidade) - tira)) } }).catch(() => null);
      await ajustarCotacoes(pi.id, -tira, false, db).catch(() => null);
      await db.picItem.update({ where: { id: pi.id }, data: { quantidade: qtd, info: { ...pi.info, demanda: r3(Math.max(0, (Number(pi.info?.demanda) || 0) - tira)), pedidos: resto } } }).catch(() => null);
    }
    n++;
  }
  return { n, travadas: [...new Set(travadas)] };
}
// tira os itens de compras (dispensa) em qualquer etapa: levantamento, PIC, cotação e OC ainda aberta.
// O que já foi entregue ou liberado fica. Compra avulsa: a linha fica marcada para não voltar.
export async function tirarDeCompras(where, db = prisma, { quem = null, motivo = null } = {}) {
  const l = await db.compraItem.findMany({ where });
  let n = 0; const travadas = [];
  for (const v of l) {
    if (v.status === "ENTREGUE" || v.liberadoEm || (v.status === "ESTOQUE" && v.reservaLiberada)) continue;
    if (v.picId && ["PIC", "OC", "NF"].includes(v.status)) {
      const r = await Promise.resolve().then(() => ajustarPicDoItem(v, necessidade(v), {}, db)).catch((e) => { console.log("compras/ajustar PIC:", e.message); return null; });
      if (r?.travadas?.length) travadas.push(...r.travadas);
    }
    if (ehAvulsa(v.pedidoNumero)) {
      const c = await db.compraAvulsa.findUnique({ where: { id: Number(v.pedidoNumero.slice(2)) } }).catch(() => null);
      const k = Number(String(v.chave).replace(/\D/g, "")) - 1;
      if (c && Array.isArray(c.itens) && c.itens[k]) await db.compraAvulsa.update({ where: { id: c.id }, data: { itens: c.itens.map((x, j) => (j === k ? { ...x, removidaCompras: true, removidaPor: quem, removidaMotivo: motivo ? `DISPENSADA · ${motivo}` : "DISPENSADA" } : x)) } }).catch(() => null);
    }
    await db.compraItem.delete({ where: { id: v.id } }).catch(() => null);
    n++;
  }
  // v1000 — sobra no PIC: linha que ainda cita este pedido/item (ex.: avulsa sem quantidade, que não mexe na quantidade da linha,
  //   ou item já dispensado antes) perde a origem; sem nenhuma origem, a linha sai do PIC (OC enviada não muda)
  try {
    const alvo = l.length ? l.map((v) => ({ pedido: v.pedidoNumero, chave: v.chave })) : where.chave ? [{ pedido: where.pedidoNumero, chave: where.chave }] : [];
    const ehDele = (o) => o && String(o.pedido) === String(where.pedidoNumero) && (!where.chave ? true : alvo.some((x) => String(x.chave) === String(o.chave)));
    const pis = (await db.picItem.findMany({ where: { info: { path: ["pedidos"], array_contains: [{ pedido: String(where.pedidoNumero) }] } },
      include: { ocItens: { select: { id: true, ocId: true, oc: { select: { numero: true, status: true } } } } } }).catch(() => []));
    for (const pi of pis) {
      const peds = Array.isArray(pi.info?.pedidos) ? pi.info.pedidos : [];
      if (!peds.some(ehDele)) continue;
      const ocs = (pi.ocItens || []).filter((o) => o.oc?.status !== "CANCELADA");
      const trav = ocs.filter((o) => o.oc?.status !== "ABERTA");
      if (trav.length) { travadas.push(...trav.map((o) => o.oc.numero)); continue; }
      const resto = peds.filter((o) => !ehDele(o));
      if (!resto.length) {
        for (const o of ocs) { await db.ocItem.delete({ where: { id: o.id } }).catch(() => null); if (!(await db.ocItem.count({ where: { ocId: o.ocId } }).catch(() => 1))) await db.ordemCompra.update({ where: { id: o.ocId }, data: { status: "CANCELADA" } }).catch(() => null); }
        await ajustarCotacoes(pi.id, 0, true, db).catch(() => null);
        await db.picItem.delete({ where: { id: pi.id } }).catch(() => null);
      } else await db.picItem.update({ where: { id: pi.id }, data: { info: { ...pi.info, pedidos: resto } } }).catch(() => null);
      n++;
    }
  } catch (e) { console.log("compras/tirar do PIC:", e.message); }
  return { n, travadas: [...new Set(travadas)] };
}

// v911 — uma vez: ribana (kg) no lugar da gola/punho ribana em unidade, nos itens ainda no levantamento ou no PIC
const K_RIB = "COMPRAS_RIBANA_V911";
export async function corrigirRibanaFaixa(db = prisma) {
  if (globalThis.__ribV911) return null;
  globalThis.__ribV911 = true;
  if (await db.finConfig.findUnique({ where: { chave: K_RIB } }).catch(() => null)) return null;
  // faixa já lançada fica como está (as faixas desses pedidos foram compradas por compra avulsa); vale para as demandas novas
  const velho = (d) => d && d.unidade === "UN" && ["GOLA", "PUNHO"].includes(d.papel) && ehRibana(d.nome);
  const l = (await db.compraItem.findMany({ where: { status: { in: ["LEVANTAMENTO", "REPROVADO", "PIC"] }, fppId: { not: null } } })).filter((v) => (v.demanda || []).some(velho));
  const params = await db.fppParam.findMany({ where: { ativo: true }, select: { tipo: true, grupo: true, chave: true, valor: true, extra: true } });
  const log = [];
  for (const v of l) {
    const fpp = await db.fpp.findUnique({ where: { id: v.fppId } });
    if (!fpp) continue;
    const nova = (await demandaDoItem(fpp, Number(v.quantidade), db, params, v.corFpp || null, { pedidoNumero: v.pedidoNumero, chave: v.chave })).map((d) => ({ ...d, ...herdaDem(d, v.demanda) }));
    if (v.status === "PIC") {
      // no PIC: troca só os aviamentos corrigidos (o resto do item segue como está)
      const antigos = (v.demanda || []).filter(velho);
      const papeis = new Set(antigos.map((d) => d.papel));
      const novos = nova.filter((d) => papeis.has(d.papel) && d.unidade === "KG");
      const dem = [...(v.demanda || []).filter((d) => !velho(d)), ...novos];
      const sub = { ...v, demanda: antigos }, add = { ...v, demanda: novos };
      await ajustarPicDoItem({ ...v, demanda: dem }, necessidade(sub), necessidade(add), db);
      await db.compraItem.update({ where: { id: v.id }, data: { demanda: dem } });
    } else await db.compraItem.update({ where: { id: v.id }, data: { demanda: nova } });
    log.push(`${v.pedidoNumero} ${v.chave}`);
  }
  const valor = JSON.stringify({ em: new Date().toISOString(), itens: log });
  await db.finConfig.upsert({ where: { chave: K_RIB }, create: { chave: K_RIB, valor }, update: { valor } }).catch(() => null);
  return log;
}
