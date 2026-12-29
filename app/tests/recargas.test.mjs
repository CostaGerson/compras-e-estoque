// v1806 — recargas do iFood: uma conta por recarga. Banco simulado em memória (não toca em banco nenhum).
//   cd app && node --test tests/recargas.test.mjs
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const raiz = pathToFileURL(resolve(import.meta.dirname, "..")).href;
register(`data:text/javascript,${encodeURIComponent(`
export async function resolve(s, c, n) {
  if (s === "@/lib/prisma") return { url: "data:text/javascript," + encodeURIComponent("export const prisma = globalThis.__prisma;"), shortCircuit: true, format: "module" };
  if (s.startsWith("@/")) return n("${raiz}/" + s.slice(2) + (/\\.\\w+$/.test(s) ? "" : ".js"), c);
  return n(s, c);
}`)}`);

let db, seq;
const casa = (x, w = {}) => Object.entries(w).every(([k, v]) => {
  if (v === undefined || k === "OR" || k === "AND" || k === "NOT") return true;
  const a = x[k];
  if (v && typeof v === "object" && !(v instanceof Date)) {
    if ("not" in v) return a !== v.not;
    if ("in" in v) return v.in.includes(a);
    if ("contains" in v) return String(a || "").includes(v.contains);
    if ("startsWith" in v) return String(a || "").startsWith(v.startsWith);
    return casa(db.finTitulo.find((t) => t.id === x.tituloId) || {}, v);   // relação titulo: {...}
  }
  return a === v;
});
const com = (m, x) => x && (m === "finTitulo" ? { ...x, anexos: db.finTituloAnexo.filter((a) => a.tituloId === x.id) } : m === "finTituloAnexo" ? { ...x, titulo: db.finTitulo.find((t) => t.id === x.tituloId) } : { ...x });
const modelo = (m) => {
  const l = () => (db[m] ||= []);
  return {
    findMany: async (a = {}) => l().filter((x) => casa(x, a.where)).map((x) => com(m, x)),
    findFirst: async (a = {}) => com(m, l().find((x) => casa(x, a.where))) || null,
    findUnique: async (a = {}) => com(m, l().find((x) => casa(x, a.where))) || null,
    create: async ({ data }) => { const x = { id: ++seq, status: "ABERTO", createdAt: new Date(), ...data }; l().push(x); return { ...x }; },
    createMany: async ({ data }) => { for (const d of data) l().push({ id: ++seq, ...d }); return { count: data.length }; },
    update: async ({ where, data }) => Object.assign(l().find((x) => casa(x, where)), data),
    deleteMany: async ({ where }) => { db[m] = l().filter((x) => !casa(x, where)); return {}; }, count: async () => 0,
  };
};
globalThis.__prisma = new Proxy({}, { get: (_, m) => modelo(m) });

const F = await import("../lib/finRecargas.js");
const D = await import("../lib/finDocumentos.js");
const R = await import("../lib/rhLancamentos.js");

const conta = (id) => db.finTitulo.find((t) => t.id === id);
const abertas = () => db.finTitulo.filter((t) => t.status === "ABERTO" && t.competencia === "2026-12").map((t) => Number(t.valor)).sort((a, b) => b - a);
const pixDe = (s) => `00020101021226850014br.gov.bcb.pix2563qrcode.exemplo/${s}5204000053039865802BR`;
const recarga = (n, valor, pessoas, extra = {}) => ({ arquivo: `recargas-${n}.pdf`, tipo: "IFOOD", empresa: "MERIDIAN", recarga: n, data: "2026-12-29", valor,
  colaboradores: Array.from({ length: pessoas }, (_, i) => ({ nome: `PESSOA ${n} ${i}`, cpf: `${i}`, mobilidade: 0, total: valor / pessoas })), ...extra });
const pix = (s, arquivo = "PIX_COPIA_E_COLA.txt") => ({ arquivo, tipo: "PIX", pix: pixDe(s), empresa: "MERIDIAN", empresaNoNome: false });
// o que a tela manda: conta sugerida, ou criar
const aplicar = (itens, muda = (x) => x) => D.aplicarDocumentos(itens.map((it) => muda({ ...it, vencimento: it.vencimento || "2026-12-30", hashes: [], ...(it.alvo ? { alvoId: it.alvo.id } : { criar: it.novo }) })), [], { quem: "TESTE" });
const importar = async (docs, muda) => { const itens = await D.analisarDocumentos(docs); return { itens, r: await aplicar(itens.filter((x) => x.alvo || (x.tipo === "IFOOD" && x.novo)), muda) }; };

beforeEach(() => {
  seq = 1000;
  db = {
    finRecorrencia: [{ id: 53, chaveOrigem: "MATRIZ|pessoal|IFOOD" }],
    finConta: [{ id: 1, codigo: "2113700" }, { id: 2, codigo: "2128100" }, { id: 3, codigo: "2113400" }, { id: 4, codigo: "2128300" }],
    finTituloAnexo: [], rhEnvio: [], usuario: [],
    finTitulo: [
      { id: 666, tipo: "PAGAR", titulo: "IFOOD", parceiro: "IFOOD BENEFÍCIOS", valor: 8177.57, vencimento: new Date("2026-12-29"), competencia: "2026-12", status: "ABERTO", previsao: true, recorrenciaId: 53, observacao: "Vale-transporte", chavePix: null, rateio: [{ contaId: 1, pct: 100 }] },
      { id: 667, tipo: "PAGAR", titulo: "IFOOD", parceiro: "IFOOD BENEFÍCIOS", valor: 8177.57, vencimento: new Date("2027-01-29"), competencia: "2027-01", status: "ABERTO", previsao: true, recorrenciaId: 53, observacao: null, chavePix: null, rateio: [{ contaId: 1, pct: 100 }] },
    ],
  };
});

test("dezembro: mensal e depois a do Franklin = duas contas, cada uma com valor e PIX", async () => {
  await importar([recarga("964d", 7987.04, 17), pix("A")]);
  await importar([recarga("9050", 1307.86, 1), pix("B")]);
  assert.deepEqual(abertas(), [7987.04, 1307.86]);
  assert.equal(conta(666).chavePix, pixDe("A"));
  const nova = db.finTitulo.find((t) => t.valor === 1307.86);
  assert.equal(nova.chavePix, pixDe("B"));
  assert.match(nova.titulo, /^IFOOD — RECARGA #9050 · PESSOA/);
  assert.equal(nova.vencimento.toISOString().slice(0, 10), "2026-12-30");
  assert.equal(conta(667).valor, 8177.57, "janeiro não é tocado");
});
test("novembro: a pequena chega primeiro e não ocupa a conta do mês", async () => {
  const { itens } = await importar([recarga("8533", 642.2, 1), pix("A")]);
  assert.equal(itens[0].alvo, null);
  assert.equal(conta(666).valor, 8177.57);
  await importar([recarga("964d", 6401.81, 17), pix("B")]);
  assert.deepEqual(abertas(), [6401.81, 642.2]);
});
test("as duas no mesmo envio: PIX pelo número no nome; sem pista não adivinha", async () => {
  const a = [recarga("9050", 1307.86, 1), recarga("964d", 7987.04, 17)];
  const duvida = await D.analisarDocumentos([...a, pix("A"), pix("B", "PIX_COPIA_E_COLA 2.txt")]);
  const rec = duvida.filter((x) => x.tipo === "IFOOD");
  assert.ok(rec.every((x) => x.pix === null && x.avisos.some((v) => /mais de um PIX/.test(v))));
  assert.ok(duvida.filter((x) => x.tipo === "OUTRO").every((x) => !x.alvo), "PIX solto não vai para conta nenhuma");
  await importar([...a, pix("B", "PIX 9050.txt"), pix("A", "PIX 964d.txt")]);
  assert.deepEqual(abertas(), [7987.04, 1307.86]);
  assert.equal(conta(666).chavePix, pixDe("A"));
});
test("trava do servidor: tela antiga apontando para a conta ocupada não sobrescreve", async () => {
  await importar([recarga("964d", 7987.04, 17), pix("A")]);
  await importar([recarga("9050", 1307.86, 1), pix("B")], (x) => ({ ...x, criar: undefined, alvoId: 666 }));
  assert.equal(conta(666).valor, 7987.04);
  assert.deepEqual(abertas(), [7987.04, 1307.86]);
});
test("mesmo PIX em outra recarga: para antes de gravar", async () => {
  await importar([recarga("964d", 7987.04, 17), pix("A")]);
  await assert.rejects(importar([recarga("9050", 1307.86, 1), pix("A")]), /já está na conta/);
  assert.deepEqual(abertas(), [7987.04]);
});
test("relatório corrigido da mesma recarga atualiza a própria conta", async () => {
  await importar([recarga("964d", 7987.04, 17), pix("A")]);
  await importar([recarga("964d", 8000, 17), pix("A")]);
  assert.deepEqual(abertas(), [8000]);
});
test("mês pago: a complementar não cai na conta de janeiro", async () => {
  await importar([recarga("964d", 7987.04, 17), pix("A")]);
  conta(666).status = "PAGO";
  const { itens } = await importar([recarga("9050", 6000, 5), pix("B")]);
  assert.equal(itens[0].alvo, null);
  assert.equal(conta(667).valor, 8177.57);
});
test("documentos de apoio vão anexados na recarga, sem mudar valor", async () => {
  const apoio = { arquivo: "Memoria de Calculo iFood Franklin.pdf", tipo: "DESCONHECIDO", texto: ["TOTAL 1.307,86"] };
  const itens = await D.analisarDocumentos([recarga("9050", 1307.86, 1), pix("B"), apoio]);
  assert.equal(itens.length, 1);
  assert.ok(itens[0].arquivos.includes(apoio.arquivo));
  await importar([recarga("964d", 7987.04, 17), pix("A")]);
  const [o] = await D.analisarDocumentos([{ ...apoio, tipo: "DESCONHECIDO" }]);
  assert.equal(o.atualizarValor, false);
});
test("envio pelo RH segue a mesma regra", async () => {
  const b64 = (s) => Buffer.from(s).toString("base64");
  const envia = (n, valor, p) => R.lancarIfood({ empresa: "MERIDIAN", valor, vencimento: "2026-12-30", pix: pixDe(p), relatorio: { nome: `recargas-${n}.pdf`, conteudo: b64(n) } }, { id: 1, nome: "RH" });
  assert.ok((await envia("964d", 7987.04, "A")).ok);
  assert.ok((await envia("9050", 5000, "B")).ok);
  assert.match((await envia("9999", 10, "B")).error, /já está na conta/);
  assert.deepEqual(abertas(), [7987.04, 5000]);
});
test("leitura: número com letras, PIX com valor e conta sem recarga", () => {
  assert.deepEqual(F.lerCabecalho("#964d 27/11/2026 48.011.287/0001-81"), { recarga: "964d", data: "27/11/2026", cnpj: "48.011.287/0001-81" });
  assert.equal(F.lerCabecalho("#8533 27/11/2026 48.011.287/0001-81").recarga, "8533");
  assert.equal(F.valorPix("00020153039865407" + "1307.86" + "5802BR"), 1307.86);
  assert.equal(F.valorPix(pixDe("A")), null);
  assert.equal(F.temOutraRecarga({ observacao: "Vale-transporte já líquido" }, "9050"), false);
  assert.equal(F.temOutraRecarga({ observacao: "iFood — recarga #? de ? — MERIDIAN · 17 colaborador(es) · R$ 7987,04" }, "9050"), true);
});
