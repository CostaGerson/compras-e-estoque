// v1212 — cadastro de parceiros (factorings, FIDCs, gestoras, bancos…)
import { prisma } from "@/lib/prisma";

export const AREAS = { FACTORING: "Factoring / fomento", FIDC: "FIDC", GESTORA: "Gestora", ADMINISTRADORA: "Administradora / corretora", CONSULTORIA: "Consultoria de crédito", BANCO: "Banco", LOGISTICA: "Logística / frete", CONTABILIDADE: "Contabilidade", OUTRO: "Outro" };
const so = (s) => String(s || "").replace(/\D/g, "");
const fmt = (d) => (d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d || null);

// pré-cadastro (borderô LA ROSSI 5486, termo de cessão CREDX 30/10/2026, termo aditivo AZUL CAPITAL BD 1267)
// v1217 — bancos da Meridian
const BANCOS = [
  { nome: "BANCO BRADESCO S.A.", cnpj: "60746948000112", area: "BANCO", obs: "Banco 237" },
  { nome: "ITAÚ UNIBANCO S.A.", cnpj: "60701190000104", area: "BANCO", obs: "Banco 341" },
  { nome: "BANCO DO BRASIL S.A.", cnpj: "00000000000191", area: "BANCO", obs: "Banco 001" },
  { nome: "BANCO C6 S.A.", cnpj: "31872495000172", area: "BANCO", obs: "Banco 336" },
  { nome: "BANCO INTER S.A.", cnpj: "00416968000101", area: "BANCO", obs: "Banco 077" },
  { nome: "CAIXA ECONÔMICA FEDERAL", cnpj: "00360305000104", area: "BANCO", obs: "Banco 104" },
];
const INICIAIS = [
  { nome: "LA ROSSI FACTOR", cnpj: "26879432000108", area: "FACTORING", obs: "Borderô de cheques nº 5486 (20/10/2026) · fator 3,50%" },
  { nome: "AZUL CAPITAL EMPRESA SIMPLES DE CREDITO LTDA", cnpj: "47750524000163", area: "FACTORING", obs: "Contrato de fomento mercantil de 06/08/2025 · termo aditivo BD 1267 · fator 3,50%" },
  { nome: "CREDX FUNDO DE INVESTIMENTO EM DIREITOS CREDITORIOS", cnpj: "48313744000192", area: "FIDC", obs: "Cessão sem coobrigação · contrato de 30/10/2026 · gestora KÖLI CAPITAL, administradora QI CORRETORA" },
  { nome: "KOLI CAPITAL GESTORA DE RECURSOS S.A", cnpj: "26198955000199", area: "GESTORA", obs: "Gestora do CREDX FIDC" },
  { nome: "QI CORRETORA DE TITULOS E VALORES MOBILIARIOS S.A.", cnpj: "62285390000140", area: "ADMINISTRADORA", obs: "Administradora do CREDX FIDC" },
  { nome: "KOLI CRED CREDITO E FOMENTO LTDA", cnpj: null, contato: "RODRIGO VARELLA RIBEIRO / ALCINDO LUIZ DA COSTA FRANÇA", email: "rodrigo.varella@kolicred.com.br", area: "CONSULTORIA", obs: "Consultoria especializada da cessão CREDX · também alcindo.franca@kolicred.com.br" },
];
export async function semearParceiros() {
  for (const [flag, lista] of [["PARCEIROS|SEED|1", INICIAIS], ["PARCEIROS|SEED|BANCOS", BANCOS], ["PARCEIROS|SEED|DECTA", [{ nome: "DECTA ASSESSORIA LTDA", cnpj: "21867809000195", area: "CONTABILIDADE", contato: "Mariana Mendes", email: "mariana.mendes@dectaweb.com.br", telefone: "(31) 3292-7400", obs: "Decta Gestão Contábil — Belo Horizonte/MG · e-mail de envio da documentação contábil do mês" }]], ["PARCEIROS|SEED|MELHORENVIO", [{ nome: "MELHOR ENVIO LTDA", cnpj: "15165312000122", area: "LOGISTICA", obs: "Plataforma de fretes · Av. República do Líbano, 849 — Pelotas/RS" }]]]) {
    if (await prisma.finConfig.findUnique({ where: { chave: flag } }).catch(() => null)) continue;
    for (const p of lista) {
      const ja = p.cnpj ? await prisma.parceiro.findFirst({ where: { cnpj: p.cnpj } }) : await prisma.parceiro.findFirst({ where: { nome: p.nome } });
      if (!ja) await prisma.parceiro.create({ data: { ...p, criadoPorNome: "SISTEMA" } });
    }
    await prisma.finConfig.create({ data: { chave: flag, valor: new Date().toISOString() } }).catch(() => null);
  }
}
export async function listarParceiros(todos = false) {
  await semearParceiros().catch(() => null);
  const l = await prisma.parceiro.findMany({ where: todos ? {} : { ativo: true }, orderBy: { nome: "asc" } });
  return l.map((p) => ({ ...p, cnpj: p.cnpj ? fmt(so(p.cnpj)) : null }));
}
export async function salvarParceiro(b, quem) {
  const nome = String(b.nome || "").trim().toUpperCase();
  if (!nome) return { error: "Informe o nome." };
  const cnpj = so(b.cnpj);
  if (cnpj && ![11, 14].includes(cnpj.length)) return { error: "CNPJ/CPF inválido." };
  const data = { nome, cnpj: cnpj || null, contato: String(b.contato || "").trim().toUpperCase() || null, email: String(b.email || "").trim().toLowerCase() || null,
    telefone: String(b.telefone || "").trim() || null, area: AREAS[b.area] ? b.area : "OUTRO", obs: String(b.obs || "").trim() || null, ativo: b.ativo !== false };
  if (cnpj) { const d = await prisma.parceiro.findFirst({ where: { cnpj, ...(b.id ? { id: { not: Number(b.id) } } : {}) } }); if (d) return { error: `Já existe parceiro com esse CNPJ: ${d.nome}.` }; }
  const p = b.id ? await prisma.parceiro.update({ where: { id: Number(b.id) }, data }) : await prisma.parceiro.create({ data: { ...data, criadoPorNome: quem || null } });
  return { ok: true, parceiro: p };
}
export async function excluirParceiro(id) {
  await prisma.parceiro.delete({ where: { id: Number(id) || 0 } }).catch(() => null);
  return { ok: true };
}
