// Freelancers e terceirizados: cadastro e os catálogos que ligam cada serviço à sua conta-caixa.
// Tudo que entra aqui é CMV — varia com a produção.
import { prisma } from "@/lib/prisma";

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const semAcento = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

// ---- freelancer: um setor por pessoa, cada setor tem a sua conta-caixa ----
export const SETORES_FREELANCER = [
  { k: "CORTE", n: "Corte", conta: "2117200" },
  { k: "COSTURA", n: "Costura", conta: "2117400" },
  { k: "EXPEDICAO", n: "Expedição", conta: "2117300" },
  { k: "SILK", n: "Silk", conta: "2117510" },
  { k: "BORDADO", n: "Bordado", conta: "2117520" },
  { k: "LOGISTICA", n: "Logística", conta: "2117600" },
];

// ---- facção: uma conta-caixa por tipo de peça ----
export const TIPOS_FACCAO = [
  { k: "CAMISETA", n: "Camiseta", conta: "2114610" },
  { k: "POLO", n: "Polo", conta: "2114620" },
  { k: "MOLETOM", n: "Moletom", conta: "2114630" },
  { k: "JAQUETA", n: "Jaqueta", conta: "2114640" },
  { k: "CAMISA_SOCIAL", n: "Camisa social", conta: "2114650" },
  { k: "JALECO_OPERACIONAL", n: "Jaleco operacional", conta: "2114660" },
  { k: "CALCA_OPERACIONAL", n: "Calça operacional", conta: "2114670" },
  { k: "CALCA_JEANS", n: "Calça jeans", conta: "2114680" },
  { k: "CALCA_SOCIAL", n: "Calça social", conta: "2114690" },
];

// ---- serviço terceirizado: cada um é um grupo próprio, com uma conta só ----
// (aparecem como botões na primeira tela da semana, ao lado de Facção)
export const SERVICOS_TERCEIRIZADOS = [
  { k: "CORTE", n: "Corte", conta: "2114700" },
  { k: "BORDADO", n: "Bordado", conta: "2114100" },
  { k: "SILK", n: "Silk", conta: "2114200" },
  { k: "SUBLIMACAO", n: "Sublimação", conta: "2114300" },
  { k: "DTF", n: "DTF", conta: "2114930" },
  { k: "OUTRO", n: "Outro serviço", conta: "2114990" },
];
export const GRUPO_DESCREVE = "OUTRO";   // exige descrever o que foi feito

// contas-caixa que este módulo precisa que existam (todas CMV)
export const CONTAS_PRESTADORES = [
  ...TIPOS_FACCAO.map((t) => [t.conta, `FACÇÃO ${t.n.toUpperCase()}`]),
  ["2114930", "DTF"],
  ["2114990", "OUTROS SERVIÇOS DE PRODUÇÃO"],
];

// Cada serviço simples vira um grupo com um único setor (ele mesmo).
const grupoSimples = (s) => [s.k, { n: s.n, catalogo: [{ k: s.k, n: s.n, conta: s.conta }] }];
export const GRUPOS_ITEM = {
  FREELANCER: { n: "Freelancer", catalogo: SETORES_FREELANCER },
  FACCAO: { n: "Facção", catalogo: TIPOS_FACCAO },
  ...Object.fromEntries(SERVICOS_TERCEIRIZADOS.map(grupoSimples)),
};
// os botões da primeira tela de cada semana
export const GRUPOS_POR_TIPO = {
  FREELANCER: ["FREELANCER"],
  TERCEIRIZADO: ["FACCAO", ...SERVICOS_TERCEIRIZADOS.map((s) => s.k)],
};
export const GRUPOS_SERVICO = SERVICOS_TERCEIRIZADOS.map((s) => s.k);
export const ehServico = (grupo) => GRUPOS_SERVICO.includes(grupo);

// catálogo de um grupo, ou todos juntos
export const catalogoDe = (grupo) => (GRUPOS_ITEM[grupo] || {}).catalogo || [];
export function contaDoSetor(grupo, setor) {
  const c = catalogoDe(grupo).find((x) => x.k === setor);
  return c ? c.conta : null;
}
export function nomeSetor(grupo, setor) {
  const c = catalogoDe(grupo).find((x) => x.k === setor);
  return c ? c.n : setor;
}
// o que um terceirizado pode prestar: facção por tipo de peça + cada serviço
export const SERVICOS_DE_TERCEIRIZADO = [
  ...TIPOS_FACCAO.map((t) => ({ ...t, grupo: "FACCAO", n: `Facção · ${t.n}` })),
  ...SERVICOS_TERCEIRIZADOS.map((t) => ({ ...t, grupo: t.k, n: `Serviço · ${t.n}` })),
];
// cadastro antigo guardava "SERVICO:SILK"; hoje é "SILK:SILK"
export const normalizarServico = (s) => {
  const t = String(s || "");
  return t.startsWith("SERVICO:") ? `${t.slice(8)}:${t.slice(8)}` : t;
};

// ---------------- cadastro ----------------
const TIPOS = ["FREELANCER", "TERCEIRIZADO"];
const limpaPix = (t) => String(t || "").trim();

export function validar(tipo, c) {
  if (!TIPOS.includes(tipo)) return "Tipo inválido.";
  if (!String(c.nome || "").trim()) return "O nome é obrigatório.";
  if (!limpaPix(c.chavePix)) return "A chave PIX é obrigatória.";
  if (!Array.isArray(c.servicos) || !c.servicos.length) {
    return tipo === "FREELANCER" ? "Escolha o setor em que ele trabalha." : "Escolha pelo menos um serviço prestado.";
  }
  const validos = tipo === "FREELANCER" ? SETORES_FREELANCER.map((s) => s.k) : SERVICOS_DE_TERCEIRIZADO.map((s) => `${s.grupo}:${s.k}`);
  const fora = c.servicos.map(normalizarServico).filter((s) => !validos.includes(s));
  if (fora.length) return `Serviço desconhecido: ${fora.join(", ")}.`;
  if (tipo === "TERCEIRIZADO" && !String(c.endereco || "").trim()) return "O endereço do terceirizado é obrigatório.";
  return null;
}

const saida = (p) => ({ ...p, capacidade: p.capacidade == null ? null : Number(p.capacidade), servicos: (p.servicos || []).map(normalizarServico) });

export async function listar(tipo) {
  const where = TIPOS.includes(tipo) ? { tipo } : {};
  const l = await prisma.prestador.findMany({ where, orderBy: [{ ativo: "desc" }, { nome: "asc" }] });
  return l.map(saida);
}

export async function salvar(tipo, campos, { id, quem } = {}) {
  const erro = validar(tipo, campos);
  if (erro) return { ok: false, erro };
  const data = {
    tipo,
    nome: String(campos.nome).trim().toUpperCase(),
    telefone: campos.telefone ? String(campos.telefone).trim() : null,
    chavePix: limpaPix(campos.chavePix),
    servicos: campos.servicos.map(normalizarServico),
    capacidade: campos.capacidade == null || campos.capacidade === "" ? null : Math.max(0, Number(campos.capacidade) || 0),
    endereco: campos.endereco ? String(campos.endereco).trim().toUpperCase() : null,
    documento: campos.documento ? String(campos.documento).replace(/\D/g, "") || null : null,
    observacao: campos.observacao ? String(campos.observacao).trim().toUpperCase() : null,
    // v175 — freelancer: função e diárias por turno
    funcao: tipo === "FREELANCER" && campos.funcao ? String(campos.funcao).trim().toUpperCase() : null,
    diarias: tipo === "FREELANCER" && Array.isArray(campos.diarias)
      ? campos.diarias.filter((d) => Number(d.diaria) > 0).map((d) => ({ turno: String(d.turno || "ÚNICO").toUpperCase(), diaria: r2(d.diaria), passagem: r2(d.passagem) }))
      : null,
    // v209 — terceirizado: prazo de pagamento combinado e nome no KM
    prazoDias: tipo === "TERCEIRIZADO" && campos.prazoDias !== "" && campos.prazoDias != null ? Math.max(0, Math.trunc(Number(campos.prazoDias) || 0)) : null,
    // v940 — pagamento mensal num dia fixo (1 a 31); vazio = semanal (sexta)
    pagamentoDiaMes: tipo === "TERCEIRIZADO" && Number(campos.pagamentoDiaMes) >= 1 && Number(campos.pagamentoDiaMes) <= 31 ? Math.trunc(Number(campos.pagamentoDiaMes)) : null,
    ...(campos.nomeKm !== undefined ? { nomeKm: String(campos.nomeKm || "").trim().toUpperCase() || null } : {}),
    ...(campos.ativo === undefined ? {} : { ativo: !!campos.ativo }),
  };
  // mesmo nome e mesmo tipo = a mesma pessoa; não deixo cadastrar duas vezes
  const igual = await prisma.prestador.findFirst({ where: { tipo, nome: data.nome, ...(id ? { NOT: { id: Number(id) } } : {}) } });
  if (igual) return { ok: false, erro: `Já existe um ${tipo === "FREELANCER" ? "freelancer" : "terceirizado"} chamado ${data.nome}.` };

  // v1435 — PIX do cadastro só muda com confirmação explícita (trocar telefone ou outro campo nunca mexe no PIX)
  if (id) {
    const ant = await prisma.prestador.findUnique({ where: { id: Number(id) }, select: { chavePix: true, observacao: true } });
    if (ant && String(ant.chavePix || "").trim() && String(ant.chavePix).trim() !== data.chavePix) {
      if (String(campos.confirmaPix || "").trim() !== data.chavePix) {
        return { ok: false, erro: `A chave PIX mudaria de ${ant.chavePix} para ${data.chavePix}. Marque a confirmação da troca do PIX para salvar.` };
      }
      const quando = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      data.observacao = [data.observacao, `PIX ALTERADO DE ${ant.chavePix} PARA ${data.chavePix} POR ${quem || "?"} EM ${quando}`].filter(Boolean).join(" · ");
    }
  }
  const p = id
    ? await prisma.prestador.update({ where: { id: Number(id) }, data })
    : await prisma.prestador.create({ data: { ...data, criadoPorNome: quem || null } });
  await pixNosAbertos(p.id).catch((e) => console.log("prestadores/pix abertos:", e.message));   // v1597
  // terceirizado: prazo ou dia de pagamento pode ter mudado → a previsão das facções se refaz já (não espera a próxima hora)
  if (tipo === "TERCEIRIZADO") import("@/lib/faccaoPrevisao").then((m) => m.sincronizarPrevisao({ quem })).catch(() => null);
  return { ok: true, prestador: saida(p), novo: !id };
}

// v1597 — o PIX do cadastro vale para os pagamentos ainda não pagos (a linha guarda a chave do momento do lançamento)
export async function pixNosAbertos(id) {
  const ps = await prisma.prestador.findMany({ where: id ? { id: Number(id) } : {}, select: { id: true, chavePix: true } });
  let n = 0;
  for (const p of ps) {
    const pix = String(p.chavePix || "").trim();
    if (!pix || pix === "-") continue;
    const its = await prisma.finSemanaItem.findMany({ where: { prestadorId: p.id, pago: false, NOT: { chavePix: pix } }, select: { id: true, pgtoBanco: true } });
    const ids = its.filter((x) => !x.pgtoBanco).map((x) => x.id);   // já mandado ao banco (Multipag): não mexe
    if (ids.length) n += (await prisma.finSemanaItem.updateMany({ where: { id: { in: ids } }, data: { chavePix: pix } })).count;
  }
  return n;
}

export async function excluir(id) {
  const n = await prisma.finSemanaItem.count({ where: { prestadorId: Number(id) } }).catch(() => 0);
  if (n) {
    // já tem lançamento no nome dele: desativa em vez de apagar, para não perder histórico
    const p = await prisma.prestador.update({ where: { id: Number(id) }, data: { ativo: false } });
    return { ok: true, desativado: true, prestador: saida(p), lancamentos: n };
  }
  await prisma.prestador.delete({ where: { id: Number(id) } }).catch(() => null);
  return { ok: true, desativado: false };
}

// garante as contas-caixa dos tipos de facção e do DTF
export async function garantirContasPrestadores() {
  const codigos = CONTAS_PRESTADORES.map(([c]) => c);
  const tem = new Set((await prisma.finConta.findMany({ where: { codigo: { in: codigos } }, select: { codigo: true } })).map((c) => c.codigo));
  const faltam = CONTAS_PRESTADORES.filter(([c]) => !tem.has(c));
  if (faltam.length) {
    await prisma.finConta.createMany({ data: faltam.map(([codigo, nome]) => ({ codigo, nome })), skipDuplicates: true });
  }
  return faltam.length;
}

export { r2 };
