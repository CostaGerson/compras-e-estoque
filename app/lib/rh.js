// RH (Lorraine): Matriz de pessoal (a mesma da Matriz de custos do financeiro), carômetro,
// documentos mensais ligados ao contas a pagar e calendário de obrigações — Meridian e NORT.
import { prisma } from "@/lib/prisma";
import { nDiaUtil, mesAtual, somaMes } from "@/lib/finTitulos";
import { ehDiaUtil } from "@/lib/recorrencia";
import { veRHCompleto, tem, temAlguma, tipoDe } from "@/lib/acesso";

export const nomeUsuario = (u) => [u?.nome, u?.sobrenome].filter(Boolean).join(" ").toUpperCase();

// v170 — guia RH: master/diretoria e RH veem tudo; quem tem a permissão "documentos de RH" (administrativo) entra só nos documentos e no ponto
const SEL_RH = { id: true, nome: true, sobrenome: true, isMaster: true, setor: true, ativo: true, diretoria: true, permissoes: true };
async function ativo(id) {
  const uid = Number(id);
  if (!uid) return null;
  const u = await prisma.usuario.findUnique({ where: { id: uid }, select: SEL_RH });
  return u && u.ativo ? u : null;
}
export async function usuarioRH(id) {
  const u = await ativo(id);
  return u && (veRHCompleto(u) || tem(u, "docsRH") || tipoDe(u) === "ADMINISTRATIVO") ? u : null;   // v1355
}
// dados de pessoal (salários, carômetro, painel, férias): master, diretoria e RH
export async function usuarioRHCompleto(id) {
  const u = await ativo(id);
  return u && veRHCompleto(u) ? u : null;
}
// importar documento / anexos de contas: documentos de RH, contas ou documentos financeiros
export async function usuarioDocs(id) {
  const u = await ativo(id);
  return u && (veRHCompleto(u) || tipoDe(u) === "ADMINISTRATIVO" || temAlguma(u, "docsRH", "contasPagar", "contasReceber", "docsFinanceiros")) ? u : null;   // v1355
}
export const negadoRH = () => Response.json({ error: "Sem permissão para esta área do RH." }, { status: 403 });

export const empresaDaPessoa = (p) => (p?.depto === "NORT" ? "NORT" : "MERIDIAN");

// Qualquer mudança no quadro: mensagem para o financeiro e para a operação (PCP e administrativo)
export async function notificarQuadro(texto, deId) {
  const destinos = await prisma.usuario.findMany({
    where: { ativo: true, OR: [{ isMaster: true }, { setor: { in: ["FINANCEIRO", "PCP", "ADMINISTRATIVO"] } }] }, select: { id: true },
  });
  const para = destinos.filter((u) => u.id !== deId);
  if (!para.length) return 0;
  await prisma.mensagem.createMany({ data: para.map((u) => ({ deId: deId || para[0].id, paraId: u.id, texto: String(texto).slice(0, 2000) })) });
  return para.length;
}

// Avisos só para o financeiro (master + setor FINANCEIRO)
export async function notificarFinanceiro(texto, deId) {
  const destinos = await prisma.usuario.findMany({ where: { ativo: true, OR: [{ isMaster: true }, { setor: "FINANCEIRO", diretoria: false }] }, select: { id: true } });
  const para = destinos.filter((u) => u.id !== deId);
  if (!para.length) return 0;
  await prisma.mensagem.createMany({ data: para.map((u) => ({ deId: deId || para[0].id, paraId: u.id, texto: String(texto).slice(0, 2000) })) });
  return para.length;
}

// ---------- pessoal (Matriz oficial) ----------
export const CAMPOS_PESSOA = ["nome", "cargo", "depto", "regime", "salario", "bonus", "vt", "descontaVt", "vr", "ps", "assPct",
  "saldoLivre", "rFerias", "adiantamento", "ativo", "obs", "admissao", "demissao", "vtDia", "cesta", "vaDia"];
// v766 — VT e VA por dia: o custo real sai do ponto a cada mês; na Matriz (previsão) vale o dia × 22 dias úteis
export const DIAS_UTEIS_PADRAO = 22;
const ROTULO = { nome: "nome", cargo: "cargo", depto: "setor", regime: "regime", salario: "salário", bonus: "bônus", vt: "VT", descontaVt: "desconta VT",
  vr: "VA/VR", vtDia: "VT por dia", cesta: "cesta básica", vaDia: "VA por dia", ps: "plano de saúde", assPct: "assiduidade", saldoLivre: "saldo livre", rFerias: "reflexo férias", adiantamento: "adiantamento",
  ativo: "ativo", obs: "observação", admissao: "admissão", demissao: "desligamento" };

// v1815 — situação do funcionário no RH. "desconsiderado" é só da Matriz: tira da conta e não muda a situação.
export const situacaoDe = (p) => (["EM_DESLIGAMENTO", "AFASTADO"].includes(p?.situacao) ? p.situacao : p?.ativo === false ? "DESLIGADO" : "ATIVO");

export async function lerPessoal() {
  const m = await prisma.finMatriz.findFirst({ where: { oficial: true } });
  const pessoas = m?.dados?.pessoal || [];
  const fichas = await prisma.rhFuncionario.findMany({ select: { pessoaId: true, nomeCompleto: true, foto: true, dados: true, _count: { select: { documentos: true } } } });
  const porId = Object.fromEntries(fichas.map((f) => [f.pessoaId, f]));
  const procs = Object.fromEntries((await prisma.rhProcesso.findMany({ where: { status: "ABERTO" }, orderBy: { id: "asc" } }).catch(() => [])).map((x) => [x.pessoaId, x]));   // v1815
  const { pendencias } = await import("@/lib/rhDesligamento");
  const falta = {};
  for (const p of pessoas) if (procs[p.id]?.tipo === "DESLIGAMENTO") falta[p.id] = await pendencias(procs[p.id], { ...p, empresa: empresaDaPessoa(p) }).catch(() => []);
  return {
    matrizId: m?.id || null, atualizadaEm: m?.updatedAt || null, atualizadaPor: m?.atualizadoPor || null,
    pessoas: pessoas.map((p) => ({
      ...p, empresa: empresaDaPessoa(p), situacao: situacaoDe(p),
      faltaDocs: falta[p.id] || [], nomeCompleto: porId[p.id]?.nomeCompleto || null,
      foto: porId[p.id]?.foto || null, nDocs: porId[p.id]?._count?.documentos || 0, horario: porId[p.id]?.dados?.horario || null, pastaLink: porId[p.id]?.dados?.pastaLink || null,
    })),
  };
}

const limpa = (p) => {
  const o = {};
  for (const k of CAMPOS_PESSOA) if (p[k] !== undefined) o[k] = p[k];
  for (const k of ["salario", "bonus", "vt", "vr", "ps", "assPct", "saldoLivre", "rFerias", "vtDia", "cesta", "vaDia"]) if (o[k] !== undefined) o[k] = Number(o[k]) || 0;
  // v766 — previsão mensal da Matriz a partir dos valores por dia
  const r2 = (v) => Math.round(v * 100) / 100;
  if (o.vtDia !== undefined) o.vt = r2(o.vtDia * DIAS_UTEIS_PADRAO);
  if (o.cesta !== undefined || o.vaDia !== undefined) o.vr = r2((o.cesta || 0) + (o.vaDia || 0) * DIAS_UTEIS_PADRAO);
  for (const k of ["nome", "cargo", "obs"]) if (o[k] !== undefined) o[k] = String(o[k] || "").toUpperCase().trim();
  return o;
};

// acao: EDITAR | ADMITIR | DESCONSIDERAR | CONSIDERAR
// v1815 — desligar, afastar e reativar saíram daqui: são processos do carômetro (lib/rhDesligamento.js)
export async function salvarPessoa({ acao, pessoa, nomeCompleto }, u) {
  const m = await prisma.finMatriz.findFirst({ where: { oficial: true } });
  if (!m) return { error: "Matriz oficial não encontrada." };
  const dados = JSON.parse(JSON.stringify(m.dados));
  dados.pessoal = dados.pessoal || [];
  const quem = nomeUsuario(u);
  let p, antes = null, resumo;
  if (acao === "ADMITIR") {
    const novo = limpa(pessoa || {});
    if (!novo.nome) return { error: "Informe o nome." };
    if (!novo.depto) return { error: "Informe o setor." };
    const ids = dados.pessoal.map((x) => Number(String(x.id).replace(/\D/g, "")) || 0);
    p = {
      id: `p${Math.max(0, ...ids) + 1}`, cargo: "", regime: "CLT", salario: 0, bonus: 0, vt: 287.5, descontaVt: true, vr: 100, ps: 54.9,
      assPct: 0.05, saldoLivre: 0, rFerias: 0, adiantamento: false, obs: "", ...novo, ativo: true,
    };
    dados.pessoal.push(p);
    resumo = `ADMISSÃO de ${p.nome} (${p.cargo || "—"}, setor ${p.depto}, ${empresaDaPessoa(p)})${p.admissao ? ` em ${p.admissao.split("-").reverse().join("/")}` : ""} · salário R$ ${Number(p.salario).toFixed(2).replace(".", ",")}`;
  } else {
    p = dados.pessoal.find((x) => x.id === pessoa?.id);
    if (!p) return { error: "Funcionário não encontrado na Matriz." };
    antes = { ...p };
    if (acao === "DESCONSIDERAR") {
      p.desconsiderado = true;
      resumo = `${p.nome} (${empresaDaPessoa(p)}) DESCONSIDERADO(A) nas contas da Matriz (continua no RH)`;
    } else if (acao === "CONSIDERAR") {
      delete p.desconsiderado;
      resumo = `${p.nome} (${empresaDaPessoa(p)}) voltou a contar na Matriz`;
    } else if (acao !== "EDITAR") {
      return { error: "Desligar, afastar e reativar são feitos na ficha do funcionário, no Carômetro." };
    } else {
      const { ativo: _a, demissao: _d, ...campos } = limpa(pessoa);   // a situação só muda pelo carômetro
      Object.assign(p, campos);
      const mud = CAMPOS_PESSOA.filter((k) => JSON.stringify(antes[k] ?? null) !== JSON.stringify(p[k] ?? null))
        .map((k) => `${ROTULO[k]}: ${antes[k] ?? "—"} → ${p[k] ?? "—"}`);
      if (!mud.length && nomeCompleto === undefined) return { ok: true, semMudanca: true };
      resumo = mud.length ? `ALTERAÇÃO de ${p.nome} (${empresaDaPessoa(p)}): ${mud.join(" · ")}` : null;
    }
  }
  if (nomeCompleto !== undefined) {
    await prisma.rhFuncionario.upsert({ where: { pessoaId: p.id }, create: { pessoaId: p.id, nomeCompleto: String(nomeCompleto || "").toUpperCase() || null, atualizadoPorNome: quem },
      update: { nomeCompleto: String(nomeCompleto || "").toUpperCase() || null, atualizadoPorNome: quem } });
  }
  if (!resumo) return { ok: true, pessoa: p };
  await prisma.finMatrizVersao.create({ data: { matrizId: m.id, dados: m.dados, usuarioNome: m.atualizadoPor, resumo: `antes de: RH · ${resumo}`.slice(0, 300) } });
  await prisma.finMatriz.update({ where: { id: m.id }, data: { dados, atualizadoPor: `${quem} (RH)` } });
  // as contas de pessoal do financeiro acompanham a Matriz na hora
  const { sincronizarPessoal } = await import("@/lib/finMatrizRecDb");
  const contas = await sincronizarPessoal(`${quem} (RH)`).catch((e) => ({ error: e.message }));
  const avisados = await notificarQuadro(`RH · ${resumo}. Matriz de custos e contas de pessoal atualizadas. Por ${quem}.`, u.id);
  return { ok: true, pessoa: p, resumo, contas, avisados };
}

// ---------- calendário de obrigações ----------
// · folha (fopag + resumo de líquidos) do mês anterior: até o 3º dia útil
// · adiantamento do mês: até o dia 17
// · impostos (INSS e FGTS) do mês anterior: até o dia 17
// · relatório de recargas do iFood + boleto (PDF ou PIX copia e cola): até o dia 25
// · v1178 — boleto Colab+ (programa de benefícios do iFood): vence dia 25; enviar até 3 dias úteis antes
const diasUteisAntes = (dia, n) => { const d = new Date(`${dia}T12:00:00Z`); let k = 0; while (k < n) { d.setUTCDate(d.getUTCDate() - 1); if (ehDiaUtil(d.toISOString().slice(0, 10))) k++; } return d; };
const iso = (d) => d.toISOString().slice(0, 10);
// v1816 — de qual obrigação é a conta (null = nenhuma). "Colaboradores" não é Colab+, e a conta do 13º nunca é a folha do mês.
const T13 = /13\s*[º°O]?\s*SAL|D[EÉ]CIMO/;
const COLAB = /COLL?AB(?!ORA)/;
const PISTA = { FOLHA: /SAL[AÁ]RIO|FOLHA 5/, ADIANTAMENTO: /ADIANT/, INSS: /\bINSS\b/, FGTS: /\bFGTS\b/, IFOOD: /IFOOD|BENEF/, COLAB, DECIMO13: T13 };
const CHAVES = {
  MERIDIAN: { FOLHA: "MATRIZ|pessoal|SALARIO", ADIANTAMENTO: "MATRIZ|pessoal|ADIANTAMENTO", INSS: "MATRIZ|pessoal|INSS", FGTS: "MATRIZ|pessoal|FGTS", IFOOD: "MATRIZ|pessoal|IFOOD", COLAB: null },
  NORT: { FOLHA: "NORT|FOLHA5", ADIANTAMENTO: "NORT|ADIANTAMENTO", INSS: "NORT|INSS", FGTS: "NORT|FGTS", IFOOD: "NORT|BENEFICIOS", COLAB: null },
};
async function obrigacaoPorConta() {
  const recs = await prisma.finRecorrencia.findMany({ where: { chaveOrigem: { not: null } }, select: { id: true, chaveOrigem: true, titulo: true } });
  const chave = Object.fromEntries(recs.map((r) => [r.id, r.chaveOrigem]));
  return (t) => {
    const x = String(t.titulo || "").toUpperCase(), emp = /NORT/.test(x) ? "NORT" : "MERIDIAN", k = chave[t.recorrenciaId];
    if (/RESCIS|ATRASAD|SOCIO/.test(x)) return null;
    if (T13.test(x) || /DECIMO13\|/.test(k || "")) return { emp, cat: "DECIMO13" };
    if (/^MATRIZ\|pessoal\|ESTAGIO\|/.test(k || "")) return { emp, cat: "ESTAGIO" };
    for (const e of ["MERIDIAN", "NORT"]) for (const [c, v] of Object.entries(CHAVES[e])) if (v && v === k) return { emp: e, cat: c };
    if (/PAGAMENTO DE F[EÉ]RIAS/.test(x)) return { emp, cat: "FERIAS" };
    if (COLAB.test(x)) return { emp, cat: "COLAB" };
    for (const c of ["FOLHA", "ADIANTAMENTO", "INSS", "FGTS", "IFOOD"]) if (PISTA[c].test(x)) return { emp, cat: c };
    return null;
  };
}
export async function calendario(comp = mesAtual()) {
  try { await corrigirReciboRaul(); } catch (e) { console.log("rh/recibo raul:", e.message); }   // v1393
  try { await corrigir13Socios(); } catch (e) { console.log("rh/13 socios:", e.message); }   // v1603
  try { const { descontarRecibosFerias } = await import("@/lib/finPessoalItens"); await descontarRecibosFerias(); } catch (e) { console.log("rh/ferias estimadas:", e.message); }   // v1711
  const envios = await prisma.rhEnvio.findMany({ where: { competencia: comp } });
  // documento que já entrou por outro caminho (contas a pagar, importação antiga…): a conta do mês tem anexo
  const obrigacaoDe = await obrigacaoPorConta();
  const titulos = await prisma.finTitulo.findMany({
    where: { tipo: "PAGAR", competencia: comp, status: { not: "CANCELADO" } },
    select: { id: true, titulo: true, recorrenciaId: true, _count: { select: { anexos: { where: { OR: [{ tipo: null }, { tipo: { not: "ABATIMENTO" } }] } } } } },   // v1815 — guia de um funcionário não vale como a guia do mês
  });
  const ehDa = (emp, cat) => (t) => { const o = obrigacaoDe(t); return !!o && o.emp === emp && o.cat === cat; };
  const casa = (emp, cat) => (t) => t._count.anexos > 0 && ehDa(emp, cat)(t);
  // o envio pode apontar para a conta do 13º (fopag do 13º enviada como folha): ela só aparece na linha do 13º
  const idsEnv = [...new Set(envios.map((e) => e.tituloId).filter(Boolean))];
  const tit13 = Object.fromEntries((idsEnv.length ? await prisma.finTitulo.findMany({ where: { id: { in: idsEnv } }, select: { id: true, titulo: true } }) : []).map((t) => [t.id, t.titulo.toUpperCase()]));
  const anexado = (emp, cat) => titulos.some(casa(emp, cat));
  // v993 — anexos de cada obrigação (para baixar clicando no card): contas que receberam o envio + contas do mês que casam
  const tituloIdsDe = (emp, cats) => [...new Set([...envios.filter((e) => e.empresa === emp && cats.includes(e.categoria) && e.tituloId && (cats.includes("DECIMO13") || !T13.test(tit13[e.tituloId] || ""))).map((e) => e.tituloId),
    ...cats.flatMap((c) => titulos.filter(casa(emp, c)).map((t) => t.id))])];
  const todosIds = [...new Set(["MERIDIAN", "NORT"].flatMap((emp) => tituloIdsDe(emp, ["FOLHA", "ADIANTAMENTO", "INSS", "FGTS", "IFOOD", "COLAB", "DECIMO13"])))];
  const anexosL = todosIds.length ? await prisma.finTituloAnexo.findMany({ where: { tituloId: { in: todosIds } }, orderBy: { createdAt: "asc" },
    select: { id: true, tituloId: true, nome: true, tipo: true, tamanho: true, criadoPorNome: true, createdAt: true } }) : [];
  // v1816 — contas da obrigação, mesmo sem arquivo ainda (para saber se já foi paga)
  const contasDe = (emp, cats) => [...new Set([...tituloIdsDe(emp, cats), ...cats.flatMap((c) => titulos.filter(ehDa(emp, c)).map((t) => t.id))])];
  const enviado = (emp, c) => envios.some((e) => e.empresa === emp && e.categoria === c) || anexado(emp, c);
  const tem = (emp, cats) => cats.every((c) => enviado(emp, c));
  const [a, mm] = comp.split("-").map(Number);
  const dia17 = `${comp}-17`;
  const terceiro = iso(nDiaUtil(comp, 3));
  const hoje = new Date().toISOString().slice(0, 10);
  const nomeMes = (c) => ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][Number(c.split("-")[1]) - 1];
  const ant = somaMes(comp, -1);
  const out = [];
  for (const emp of ["MERIDIAN", "NORT"]) {
    for (const [ob, prazo, cats, desc] of [
      ["FOLHA", terceiro, ["FOLHA"], `Folha de ${nomeMes(ant)} (fopag + líquidos)`],
      ["ADIANTAMENTO", dia17, ["ADIANTAMENTO"], `Adiantamento de ${nomeMes(comp)}`],
      ["IMPOSTOS", dia17, ["INSS", "FGTS"], `Guias de INSS e FGTS de ${nomeMes(ant)}`],
      ["IFOOD", `${comp}-25`, ["IFOOD"], `Recargas do iFood de ${nomeMes(comp)} + boleto/PIX`],
      ...(comp < "2026-11" ? [] : [["COLAB", iso(diasUteisAntes(`${comp}-25`, 3)), ["COLAB"], `Boleto Colab+ (iFood benefícios) de ${nomeMes(comp)} · vence 25/${String(mm).padStart(2, "0")}`]]),   // v1178 — a obrigação começou em nov/2026
      // v1139 — 13º salário: só em novembro (1ª parcela, vence 30/11) e dezembro (2ª parcela, vence 15/12)
      ...(mm === 11 ? [["DECIMO13", `${a}-11-30`, ["DECIMO13"], `13º salário — 1ª parcela (fopag + líquidos) · vence 30/11`]]
        : mm === 12 ? [["DECIMO13", `${a}-12-15`, ["DECIMO13"], `13º salário — 2ª parcela (fopag + líquidos) · vence 15/12`]] : []),
    ]) {
      const feito = tem(emp, cats);
      const parcial = !feito && cats.length > 1 && cats.some((c) => enviado(emp, c));
      const dias = Math.round((new Date(`${prazo}T12:00:00Z`) - new Date(`${hoje}T12:00:00Z`)) / 86400000);
      out.push({
        empresa: emp, obrigacao: ob, contas: contasDe(emp, cats), descricao: desc, prazo, dias, feito, parcial,
        faltam: cats.filter((c) => !enviado(emp, c)),
        status: feito ? "OK" : dias < 0 ? "ATRASADO" : dias <= 2 ? "VENCENDO" : "PENDENTE",
        enviados: envios.filter((e) => e.empresa === emp && cats.includes(e.categoria)).map((e) => ({ arquivo: e.arquivo, em: e.createdAt, por: e.criadoPorNome })),
        anexos: (() => { const ids = tituloIdsDe(emp, cats); return anexosL.filter((x) => ids.includes(x.tituloId)); })(),   // v993
      });
    }
  }
  // v1393 — estagiários (recorrência "ESTÁGIO …" da Matriz): recibo do mês (bolsa + passagem) no mesmo prazo da folha;
  //   o arquivo entra na conta do estágio do mês (valor total do recibo + anexo)
  const recsEst = await prisma.finRecorrencia.findMany({ where: { chaveOrigem: { startsWith: "MATRIZ|pessoal|ESTAGIO|" }, ativo: true }, select: { id: true, titulo: true, chaveOrigem: true } }).catch(() => []);
  if (recsEst.length) {
    const tEst = await prisma.finTitulo.findMany({ where: { recorrenciaId: { in: recsEst.map((r) => r.id) }, competencia: comp, status: { not: "CANCELADO" } }, select: { id: true, recorrenciaId: true, _count: { select: { anexos: true } } } });
    const anexEst = tEst.length ? await prisma.finTituloAnexo.findMany({ where: { tituloId: { in: tEst.map((t) => t.id) } }, orderBy: { createdAt: "asc" }, select: { id: true, tituloId: true, nome: true, tamanho: true, criadoPorNome: true, createdAt: true } }) : [];
    for (const r of recsEst) {
      const t = tEst.find((x) => x.recorrenciaId === r.id);
      if (!t) continue;
      const emp = /^NORT\b/.test(String(r.titulo || "").toUpperCase()) ? "NORT" : "MERIDIAN";
      const feito = (t._count?.anexos || 0) > 0 || envios.some((e) => e.tituloId === t.id);
      const dias = Math.round((new Date(`${terceiro}T12:00:00Z`) - new Date(`${hoje}T12:00:00Z`)) / 86400000);
      out.push({ empresa: emp, obrigacao: `ESTAGIO|${r.id}`, descricao: `Recibo do ${String(r.titulo || "estágio").replace(/^est[áa]gio/i, "estágio")} (bolsa + passagem) · pago no 5º dia útil`, prazo: terceiro, dias, feito, parcial: false,
        faltam: feito ? [] : ["ESTAGIO"], status: feito ? "OK" : dias < 0 ? "ATRASADO" : dias <= 2 ? "VENCENDO" : "PENDENTE",
        enviados: envios.filter((e) => e.tituloId === t.id).map((e) => ({ arquivo: e.arquivo, em: e.createdAt, por: e.criadoPorNome })), anexos: anexEst.filter((x) => x.tituloId === t.id), tituloId: t.id });
    }
  }
  // v1710 — férias (recibos da contabilidade): cada conta "PAGAMENTO DE FÉRIAS" do mês vira um card, com os recibos para baixar
  try {
    const tFer = await prisma.finTitulo.findMany({ where: { tipo: "PAGAR", competencia: comp, status: { not: "CANCELADO" }, titulo: { contains: "PAGAMENTO DE F" } },
      select: { id: true, titulo: true, vencimento: true, _count: { select: { anexos: true } } } });
    const anexFer = tFer.length ? await prisma.finTituloAnexo.findMany({ where: { tituloId: { in: tFer.map((t) => t.id) } }, orderBy: { createdAt: "asc" }, select: { id: true, tituloId: true, nome: true, tamanho: true, criadoPorNome: true, createdAt: true } }) : [];
    for (const t of tFer) {
      if (!/F[EÉ]RIAS/i.test(t.titulo)) continue;
      const emp = /^NORT\b/i.test(t.titulo) ? "NORT" : "MERIDIAN";
      const env = envios.filter((e) => e.categoria === "FERIAS" && e.tituloId === t.id);
      const prazo = iso(t.vencimento);
      const feito = env.length > 0 || t._count.anexos > 0;
      const dias = Math.round((new Date(`${prazo}T12:00:00Z`) - new Date(`${hoje}T12:00:00Z`)) / 86400000);
      out.push({ empresa: emp, obrigacao: `FERIAS|${t.id}`, descricao: `${t.titulo.replace(/^NORT - /i, "").replace(/^PAGAMENTO DE /i, "Férias: pagamento ").toLowerCase().replace(/^f/, "F")} (recibos)`, prazo, dias, feito, parcial: false,
        faltam: feito ? [] : ["FERIAS"], status: feito ? "OK" : dias < 0 ? "ATRASADO" : dias <= 2 ? "VENCENDO" : "PENDENTE",
        enviados: env.map((e) => ({ arquivo: e.arquivo, em: e.createdAt, por: e.criadoPorNome })), anexos: anexFer.filter((x) => x.tituloId === t.id), tituloId: t.id });
    }
  } catch (e) { console.log("rh/calendario ferias:", e.message); }
  // v1733 — médias de férias enviadas sem o recibo: a conta a pagar não foi criada
  try {
    const { feriasSemRecibo } = await import("@/lib/rhFeriasDoc");
    for (const f of await feriasSemRecibo(comp)) {
      const dias = Math.round((new Date(`${f.vencimento}T12:00:00Z`) - new Date(`${hoje}T12:00:00Z`)) / 86400000), br = (s) => s.split("-").reverse().join("/");
      out.push({ empresa: f.empresa, obrigacao: `FERIASREC|${f.id}`, descricao: `Recibo de férias de ${f.nome} · gozo ${br(f.inicio)} a ${br(f.fim)}`, prazo: f.vencimento, dias, feito: false, parcial: false, faltam: ["recibo"],
        status: dias < 0 ? "ATRASADO" : dias <= 2 ? "VENCENDO" : "PENDENTE", critica: f.contaId ? `Falta o recibo: a conta #${f.contaId} foi lançada com valor calculado (R$ ${f.valorCalculado.toFixed(2).replace(".", ",")}).` : "Só as médias foram enviadas: sem o recibo, a conta a pagar não foi lançada.", enviados: [], anexos: [], onde: "Envie o recibo em RH › Plano de férias › Recibos e médias. A conta a pagar é criada (ou corrigida) com o líquido do recibo." });
    }
  } catch (e) { console.log("rh/calendario ferias sem recibo:", e.message); }
  // v1733 — consultoria de RH (Freccia): fatura + boleto do mês (vence dia 25), a partir de dez/2026; vão para a conta recorrente
  if (comp >= "2026-12") try {
    const { garantirConsultoriaRh, recConsultoria } = await import("@/lib/consultoriaRhDb");
    const { criticaNossa } = await import("@/lib/consultoriaRh");
    await garantirConsultoriaRh();
    const { rec } = await recConsultoria();
    if (rec) {
      const t = await prisma.finTitulo.findFirst({ where: { recorrenciaId: rec.id, competencia: comp, status: { not: "CANCELADO" } }, select: { id: true, critica: true } });
      const env = envios.filter((e) => /^CONSRH_/.test(e.categoria));
      const ids = [...new Set([t?.id, ...env.map((e) => e.tituloId)].filter(Boolean))];
      const anx = ids.length ? await prisma.finTituloAnexo.findMany({ where: { tituloId: { in: ids } }, orderBy: { createdAt: "asc" }, select: { id: true, tituloId: true, nome: true, tamanho: true, criadoPorNome: true, createdAt: true } }) : [];
      const crits = ids.length ? await prisma.finTitulo.findMany({ where: { id: { in: ids } }, select: { critica: true } }) : [];
      // o arquivo excluído pelo card volta a faltar
      const temDoc = (cat) => env.some((e) => e.categoria === cat && anx.some((x) => x.nome === e.arquivo));
      const faltam = [["CONSRH_FATURA", "fatura"], ["CONSRH_BOLETO", "boleto"]].filter(([c]) => !temDoc(c)).map(([, n]) => n);
      const feito = !faltam.length, prazo = iso(diasUteisAntes(`${comp}-25`, 3));
      const dias = Math.round((new Date(`${prazo}T12:00:00Z`) - new Date(`${hoje}T12:00:00Z`)) / 86400000);
      out.push({ empresa: "MERIDIAN", obrigacao: "CONSRH", descricao: `Consultoria RH: fatura de ${nomeMes(ant)} + boleto · vence 25/${String(mm).padStart(2, "0")}`, prazo, dias, feito, parcial: faltam.length === 1, faltam,
        status: feito ? "OK" : dias < 0 ? "ATRASADO" : dias <= 2 ? "VENCENDO" : "PENDENTE", critica: crits.map((x) => criticaNossa(x.critica)).filter(Boolean).join(" ") || null,
        enviados: env.map((e) => ({ arquivo: e.arquivo, em: e.createdAt, por: e.criadoPorNome })), anexos: anx, tituloId: t?.id || null });
    }
  } catch (e) { console.log("rh/calendario consultoria:", e.message); }
  // v1816 — comprovantes: saem da lista de documentos, ganham nome explicativo e definem a situação da linha
  const { lerContas, situacaoObrigacao, demaisComprovantes } = await import("@/lib/rhComprovantes");
  for (const i of out) i.contas = [...new Set([...(i.contas || []), i.tituloId, ...(i.anexos || []).map((x) => x.tituloId)].filter(Boolean))];
  const catDaLinha = {};
  for (const i of out) { const base = i.obrigacao.split("|")[0]; for (const id of i.contas) catDaLinha[id] ||= ["CONSRH", "ESTAGIO", "FERIAS"].includes(base) ? base : null; }
  const lidas = await lerContas(out.flatMap((i) => i.contas), (t) => catDaLinha[t.id] || obrigacaoDe(t)?.cat || null);
  for (const i of out) {
    const cs = i.contas.map((id) => lidas[id]).filter(Boolean);
    const comps = new Set(cs.flatMap((c) => c.comprovantes.map((x) => x.id))), ret = new Set(cs.flatMap((c) => c.retornos)), aba = new Set(cs.flatMap((c) => c.abatimentos));
    i.comprovantes = cs.flatMap((c) => c.comprovantes);
    i.anexos = (i.anexos || []).filter((x) => !comps.has(x.id)).map((x) => ({ ...x, grupo: ret.has(x.id) ? "RETORNO" : aba.has(x.id) ? "ABATIMENTO" : null }));
    i.contas = cs.map(({ comprovantes, retornos, abatimentos, ...c }) => c);
    Object.assign(i, situacaoObrigacao(i, cs.map((c, k) => ({ ...c, ...i.contas[k] }))));
  }
  const nasLinhas = new Set(out.flatMap((i) => i.contas.map((c) => c.id)));
  const consRh = new Set((await prisma.rhEnvio.findMany({ where: { categoria: { startsWith: "CONSRH" } }, select: { tituloId: true } }).catch(() => [])).map((e) => e.tituloId));
  const demais = await demaisComprovantes(comp, (t) => nasLinhas.has(t.id) || consRh.has(t.id) || !!obrigacaoDe(t)).catch((e) => { console.log("rh/demais comprovantes:", e.message); return []; });
  return { competencia: comp, ano: a, mes: mm, itens: out, demais };
}

// v1603 — a fopag da 2ª parcela do 13º da Meridian (R$ 11.910,92, 19 pessoas) foi aplicada na conta "13° SOCIOS" (#4460):
//   os lançamentos por pessoa, o PDF e o registro do RH vão para "13º SALÁRIO — 2ª PARCELA" (#4252); a dos sócios volta ao valor da recorrência
async function corrigir13Socios() {
  const K = "FIX|v1603|13-SOCIOS-4460";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return;
  const soc = await prisma.finTitulo.findUnique({ where: { id: 4460 }, select: { id: true, titulo: true, status: true, observacao: true, recorrencia: { select: { valor: true, rateio: true } } } });
  const dec = await prisma.finTitulo.findUnique({ where: { id: 4252 }, select: { id: true, titulo: true, status: true, competencia: true, observacao: true } });
  if (soc?.status === "ABERTO" && /SOCIO/.test(soc.titulo) && dec?.status === "ABERTO" && /13/.test(dec.titulo) && dec.competencia === "2026-12") {
    const itens = await prisma.finSemanaItem.findMany({ where: { tituloId: 4460, grupo: "FOLHA" }, select: { id: true } });
    if (itens.length) {
      await prisma.finSemanaItem.deleteMany({ where: { tituloId: 4252, grupo: "FOLHA", pago: false } });
      await prisma.finSemanaItem.updateMany({ where: { id: { in: itens.map((i) => i.id) } }, data: { tituloId: 4252 } });
      const anx = await prisma.finTituloAnexo.findMany({ where: { tituloId: 4460, nome: { contains: "13" } }, select: { id: true } });
      if (anx.length) await prisma.finTituloAnexo.updateMany({ where: { id: { in: anx.map((a) => a.id) } }, data: { tituloId: 4252 } });
      const { recalcular } = await import("@/lib/finSemana");
      await recalcular(4252);
      const obsFopag = String(soc.observacao || "").match(/13º salário 2026 · 2ª parcela — MERIDIAN[^]*$/)?.[0] || "13º salário 2026 · 2ª parcela — MERIDIAN · fopag do RH";
      await prisma.finTitulo.update({ where: { id: 4252 }, data: { previsao: false, valorConfirmado: true, pontual: true, atualizadoPorNome: "SISTEMA (v1603)",
        observacao: [dec.observacao, obsFopag].filter(Boolean).join(" · ").slice(0, 500) } });
      const rec = soc.recorrencia;
      await prisma.finTitulo.update({ where: { id: 4460 }, data: { valor: Number(rec?.valor) || 18000, ...(Array.isArray(rec?.rateio) && rec.rateio.length ? { rateio: rec.rateio } : {}),
        previsao: false, atualizadoPorNome: "SISTEMA (v1603)", observacao: String(soc.observacao || "").replace(/\s*·?\s*13º salário 2026 · 2ª parcela — MERIDIAN[^]*$/, "").trim() || null } });
      const env = await prisma.rhEnvio.updateMany({ where: { tituloId: 4460 }, data: { tituloId: 4252, competencia: "2026-12", empresa: "MERIDIAN", categoria: "DECIMO13" } });
      if (!env.count) await prisma.rhEnvio.create({ data: { competencia: "2026-12", empresa: "MERIDIAN", categoria: "DECIMO13", arquivo: "Fopag Segunda Parcela 13.pdf", tituloId: 4252, valor: 11910.92, criadoPorNome: "SISTEMA (v1603)" } });
    }
  }
  await prisma.finConfig.create({ data: { chave: K, valor: new Date().toISOString() } }).catch(() => null);
}

// v1393 — o recibo do Raul de dez/2026 (referência jan/2027, passagem antecipada) entrou na conta de janeiro: vai para a de dezembro (pago no 5º dia útil de dezembro)
async function corrigirReciboRaul() {
  const K = "FIX|v1393|RECIBO-RAUL-12-2026";
  if (await prisma.finConfig.findUnique({ where: { chave: K } })) return;
  const jan = await prisma.finTitulo.findUnique({ where: { id: 1138 }, select: { id: true, titulo: true, competencia: true, recorrenciaId: true, valor: true, recorrencia: { select: { valor: true } } } });
  const dez = await prisma.finTitulo.findUnique({ where: { id: 1137 }, select: { id: true, titulo: true, competencia: true, recorrenciaId: true, status: true } });
  if (jan?.competencia === "2027-01" && dez?.competencia === "2026-12" && jan.recorrenciaId === dez.recorrenciaId && dez.status === "ABERTO") {
    const anx = await prisma.finTituloAnexo.findMany({ where: { tituloId: 1138, nome: { contains: "Recibo" } }, select: { id: true } });
    if (anx.length) {
      await prisma.finTituloAnexo.updateMany({ where: { id: { in: anx.map((a) => a.id) } }, data: { tituloId: 1137 } });
      await prisma.finTitulo.update({ where: { id: 1137 }, data: { valor: 1003, previsao: false, valorConfirmado: true, pontual: true, atualizadoPorNome: "SISTEMA",
        observacao: "Estagiário: bolsa + passagem pagas por recibo — vence junto com o salário (5º dia útil, sábado conta) · Recibo de RAUL NOLASCO COUTO GUIMARÃES (dez/2026; passagem de jan/2027) · R$ 1.003,00" } });
      await prisma.finTitulo.update({ where: { id: 1138 }, data: { valor: Number(jan.recorrencia?.valor) || 1038, previsao: true, valorConfirmado: false, pontual: false, atualizadoPorNome: "SISTEMA" } });
      await prisma.rhEnvio.updateMany({ where: { tituloId: 1138 }, data: { tituloId: 1137, competencia: "2026-12", categoria: "ESTAGIO" } });
    }
  }
  await prisma.finConfig.create({ data: { chave: K, valor: new Date().toISOString() } }).catch(() => null);
}

// categoria do documento pela conta que recebeu (para o calendário)
export function categoriaEnvio(it, titulo) {
  if (it.tipo === "FOLHA") return it.decimo ? "DECIMO13" : it.adiantamento ? "ADIANTAMENTO" : "FOLHA";   // v1079 · v1139 — 13º
  if (it.tipo === "COLAB") return "COLAB";   // v1178
  if (it.tipo === "IFOOD") return "IFOOD";
  if (it.tipo === "GUIA" && ["INSS", "FGTS"].includes(it.guia)) return it.guia === "FGTS" && /RESCIS/.test(String(it.descricao)) ? "RESCISAO" : it.guia;
  const t = String(`${titulo?.titulo || ""} ${it.descricao || ""}`).toUpperCase();
  if (/13\s*[º°O]?\s*SAL|D[EÉ]CIMO/.test(t)) return "DECIMO13";   // v1139
  if (/ADIANT/.test(t)) return "ADIANTAMENTO";
  if (/COLAB/.test(t)) return "COLAB";
  if (/IFOOD|BENEF/.test(t)) return "IFOOD";
  if (/RESCIS/.test(t)) return "RESCISAO";
  if (/ESTAGI/.test(t)) return "ESTAGIO";
  if (/SAL[AÁ]RIO|FOLHA/.test(t)) return "FOLHA";
  return "OUTRO";
}
