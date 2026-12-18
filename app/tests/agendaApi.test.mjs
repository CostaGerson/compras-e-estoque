// Testes da API da agenda, por HTTP, contra um banco SÓ de teste (o nome do banco precisa ter "teste").
//   DATABASE_URL=postgresql://…/erp_teste npx next start -p 3999
//   DATABASE_URL=postgresql://…/erp_teste BASE=http://localhost:3999 node --test tests/agendaApi.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const BASE = process.env.BASE || "http://localhost:3999";
if (!/\/[^/]*teste[^/]*$/.test((process.env.DATABASE_URL || "").split("?")[0])) throw new Error("Use um banco de teste em DATABASE_URL.");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const dia = (n) => new Date(Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())) + n * 864e5).toISOString().slice(0, 10);
const S = Date.now().toString(36);
let ana, bia, tkAna, tkBia;
const call = async (metodo, caminho, { tk, body, h = {} } = {}) => {
  const r = await fetch(BASE + caminho, { method: metodo, headers: { "content-type": "application/json", ...(tk ? { "x-api-key": tk } : {}), ...h }, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
  return { s: r.status, j: await r.json() };
};
const A = "/api/agenda/tarefas";
const criar = (b, tk = tkAna) => call("POST", A, { tk, body: { titulo: "Teste", data: dia(1), ...b } });
const usuario = async (nome, dir) => (await db.query(`INSERT INTO "Usuario" (nome, sobrenome, login, senha, setor, diretoria, "updatedAt") VALUES ($1,$2,$3,'segredo','COMERCIAL',$4, now()) RETURNING id`, [nome, S, `${nome}${S}`.toLowerCase(), dir])).rows[0].id;
const gerar = (u, senha = "segredo") => call("POST", "/api/agenda/tokens", { h: { "x-usuario-id": String(u) }, body: { nome: "Muse", senha } });

before(async () => {
  await db.connect();
  ana = await usuario("ANA", true); bia = await usuario("BIA", true);
  tkAna = (await gerar(ana)).j.token; tkBia = (await gerar(bia)).j.token;
});
after(() => db.end());

test("token: exige senha, guarda só o hash e aparece mascarado", async () => {
  assert.equal((await gerar(ana, "errada")).s, 403);
  assert.match(tkAna, /^agd_.{40,}/);
  const r = await call("GET", "/api/agenda/tokens", { h: { "x-usuario-id": String(ana) } });
  assert.ok(!JSON.stringify(r.j).includes(tkAna)); assert.ok(r.j.tokens[0].mascara.endsWith(tkAna.slice(-4)));
  assert.equal((await db.query(`SELECT count(*)::int n FROM "AgendaToken" WHERE hash = $1`, [tkAna])).rows[0].n, 0);
});
test("autenticação inválida: 401 em todas as operações", async () => {
  for (const [m, c, b] of [["GET", A], ["POST", A, {}], ["PATCH", `${A}/1`, {}], ["DELETE", `${A}/1`]]) {
    assert.equal((await call(m, c, { body: b })).s, 401); assert.equal((await call(m, c, { tk: "agd_" + "x".repeat(43), body: b })).s, 401);
  }
  assert.equal((await call("GET", `${A}?token=${tkAna}`)).s, 401);
});
test("token revogado e usuário inativo param de funcionar", async () => {
  const t = (await gerar(ana)).j; const id = t.tokens[0].id;
  assert.equal((await call("GET", A, { tk: t.token })).s, 200);
  assert.equal((await call("DELETE", "/api/agenda/tokens", { h: { "x-usuario-id": String(bia) }, body: { id } })).s, 404);
  assert.equal((await call("DELETE", "/api/agenda/tokens", { h: { "x-usuario-id": String(ana) }, body: { id } })).s, 200);
  assert.equal((await call("GET", A, { tk: t.token })).s, 401);
  const x = await usuario("INATIVO", true), tk = (await gerar(x)).j.token;
  await db.query(`UPDATE "Usuario" SET ativo = false WHERE id = $1`, [x]);
  assert.equal((await call("GET", A, { tk })).s, 401);
});
test("criar com todos os campos", async () => {
  const pid = (await db.query(`INSERT INTO "TarefaProjeto" (nome, "donoId", "updatedAt") VALUES ($1,$2,now()) RETURNING id`, [`MERIDIAN LTDA ${S}`, ana])).rows[0].id;
  const r = await criar({ titulo: "Ligar", descricao: "Falar do prazo", hora: "09:30", hora_fim: "10:00", responsavel: `Bia ${S}`, projeto: `Meridian Ltda ${S}`, lembrete_min: 15, urgente: true });
  assert.equal(r.s, 201); const t = r.j.tarefa;
  assert.deepEqual([t.titulo, t.status, t.data, t.hora, t.hora_fim, t.responsavel.id, t.criado_por.id, t.projeto.id, t.lembrete_min, t.urgente, t.tipo, t.recorrencia], ["LIGAR", "pendente", dia(1), "09:30", "10:00", bia, ana, pid, 15, true, "funcional", null]);
  const p = (await criar({ tipo: "pessoal", periodo: "manhã" })).j.tarefa;
  assert.deepEqual([p.tipo, p.periodo, p.hora], ["pessoal", "manha", null]);
});
test("criar: entradas inválidas dão 400 com mensagem", async () => {
  for (const b of [{ titulo: " " }, { data: "2026-02-30" }, { data: undefined }, { hora: "25:00" }, { hora_fim: "10:00" }, { hora: "10:00", periodo: "tarde" }, { tipo: "x" }, { periodo: "noite" }, { recorrencia: "x" }, { repetir_ate: dia(5) },
    { recorrencia: "semanal", repetir_ate: dia(0) }, { responsavel: "Ninguem" }, { projeto: 999999 }, { lembrete_min: -1 }, { tipo: "pessoal", responsavel: bia }, { urgente: "sim" }]) {
    const r = await criar(b); assert.equal(r.s, 400, JSON.stringify(b)); assert.ok(r.j.error);
  }
  assert.equal((await call("POST", A, { tk: tkAna, body: "{" })).s, 400); assert.equal((await call("POST", A, { tk: tkAna, body: "[]" })).s, 400);
});
test("campo que o ERP não tem: cria e avisa", async () => {
  const r = await criar({ etiquetas: ["a"], notificar_email: true });
  assert.equal(r.s, 201); assert.equal(r.j.avisos.length, 2);
  assert.equal((await criar({ etiquetas: [], notificar_email: false })).j.avisos, undefined);
});
test("client_request_id não duplica, nem em chamadas simultâneas", async () => {
  const b = { titulo: "Idem", client_request_id: `x-${S}` };
  const rs = await Promise.all(Array.from({ length: 6 }, () => criar(b)));
  assert.equal(rs.filter((r) => r.s === 201).length, 1); assert.ok(rs.every((r) => [200, 201, 409].includes(r.s)));
  const r = await criar(b); assert.equal(r.s, 200); assert.equal(r.j.duplicada, true); assert.equal(r.j.tarefa.id, rs.find((x) => x.s === 201).j.tarefa.id);
  assert.equal((await db.query(`SELECT count(*)::int n FROM "Tarefa" WHERE titulo = 'IDEM' AND "criadoPorId" = $1`, [ana])).rows[0].n, 1);
  assert.equal((await criar(b, tkBia)).s, 201);
  const k = `erro-${S}`; assert.equal((await criar({ client_request_id: k, hora: "9" })).s, 400); assert.equal((await criar({ client_request_id: k })).s, 201);
});
test("listar por período e status", async () => {
  const a = (await criar({ titulo: "Dentro", data: dia(20) })).j.tarefa, f = (await criar({ titulo: "Fora", data: dia(30) })).j.tarefa;
  await call("PATCH", `${A}/${a.id}`, { tk: tkAna, body: { status: "concluida" } });
  const ids = async (q) => (await call("GET", `${A}?de=${dia(20)}&ate=${dia(25)}${q}`, { tk: tkAna })).j.tarefas.map((t) => t.id);
  assert.ok(!(await ids("")).includes(a.id)); assert.ok((await ids("&status=concluidas")).includes(a.id));
  const todas = await ids("&status=todas"); assert.ok(todas.includes(a.id) && !todas.includes(f.id)); assert.equal(new Set(todas).size, todas.length);
  for (const q of ["de=x", `de=${dia(5)}&ate=${dia(1)}`, "status=abertas", "ate=2999-01-01"]) assert.equal((await call("GET", `${A}?${q}`, { tk: tkAna })).s, 400, q);
});
test("cada token só alcança as tarefas do dono; designada aparece para os dois", async () => {
  const priv = (await criar({ titulo: "So da Ana" })).j.tarefa, des = (await criar({ titulo: "Para Bia", responsavel: bia })).j.tarefa;
  const l = (await call("GET", A, { tk: tkBia })).j.tarefas.map((t) => t.id);
  assert.ok(!l.includes(priv.id) && l.includes(des.id));
  for (const [m, b] of [["PATCH", { titulo: "x" }], ["DELETE"]]) assert.equal((await call(m, `${A}/${priv.id}`, { tk: tkBia, body: b })).s, 404);
  assert.equal((await call("DELETE", `${A}/${des.id}`, { tk: tkBia })).s, 403);
  // gestor não passa a ver pela API as tarefas do liderado
  await db.query(`UPDATE "Usuario" SET "gestorId" = $1 WHERE id = $2`, [bia, ana]);
  assert.ok(!(await call("GET", A, { tk: tkBia })).j.tarefas.some((t) => t.id === priv.id));
  await db.query(`UPDATE "Usuario" SET "gestorId" = NULL WHERE id = $1`, [ana]);
});
test("concluir, repetir e reabrir", async () => {
  const { id } = (await criar({ responsavel: bia })).j.tarefa;
  const p = (b) => call("PATCH", `${A}/${id}`, { tk: tkBia, body: b });
  const c = await p({ status: "concluida", retorno: "Feito" }); assert.equal(c.s, 200);
  assert.deepEqual([c.j.tarefa.status, c.j.tarefa.retorno], ["concluida", "Feito"]); assert.ok(c.j.tarefa.concluida_em);
  assert.equal((await p({ status: "concluida" })).s, 200);
  assert.equal((await db.query(`SELECT count(*)::int n FROM "Mensagem" WHERE "tarefaId" = $1 AND texto LIKE '%CONCLUÍDA%'`, [id])).rows[0].n, 1);
  assert.equal((await p({ status: "pendente" })).j.tarefa.status, "pendente");
  assert.equal((await p({ status: "x" })).s, 400);
});
test("editar só o que foi enviado", async () => {
  const { id } = (await criar({ descricao: "d", hora: "08:00", lembrete_min: null })).j.tarefa;
  const p = (b) => call("PATCH", `${A}/${id}`, { tk: tkAna, body: b });
  let t = (await p({ data: dia(3), hora: "14:00" })).j.tarefa; assert.deepEqual([t.data, t.hora, t.descricao, t.titulo, t.lembrete_min], [dia(3), "14:00", "d", "TESTE", null]);
  t = (await p({ periodo: "tarde" })).j.tarefa; assert.deepEqual([t.hora, t.periodo], [null, "tarde"]);
  t = (await p({ tipo: "pessoal" })).j.tarefa; assert.equal(t.tipo, "pessoal");
  assert.equal((await p({})).s, 400); assert.equal((await call("PATCH", `${A}/99999999`, { tk: tkAna, body: { titulo: "x" } })).s, 404); assert.equal((await call("PATCH", `${A}/abc`, { tk: tkAna, body: { titulo: "x" } })).s, 404);
});
test("recorrência: cria, muda o fim, encerra e apaga as seguintes", async () => {
  const r = await criar({ titulo: "Semanal", recorrencia: "semanal", repetir_ate: dia(29) }); assert.equal(r.s, 201);
  const t = r.j.tarefa; assert.equal(t.recorrencia.tipo, "semanal"); assert.equal(t.recorrencia.repetir_ate, dia(29));
  const n = async () => (await call("GET", `${A}?de=${dia(0)}&ate=${dia(60)}`, { tk: tkAna })).j.tarefas.filter((x) => x.recorrencia?.serie_id === t.recorrencia.serie_id).length;
  assert.equal(await n(), 5);
  const e = await call("PATCH", `${A}/${t.id}`, { tk: tkAna, body: { repetir_ate: dia(15) } }); assert.equal(e.j.tarefa.recorrencia.repetir_ate, dia(15)); assert.equal(await n(), 3);
  assert.equal((await call("PATCH", `${A}/${t.id}`, { tk: tkAna, body: { data: dia(8) } })).s, 409);
  assert.equal((await call("DELETE", `${A}/${t.id}?seguintes=1`, { tk: tkAna })).s, 200); assert.equal(await n(), 0);
  const longe = await criar({ titulo: "Longe", data: dia(100), recorrencia: "mensal" }); assert.equal(longe.s, 201); assert.equal(longe.j.tarefa.data, dia(100));
  const u = await criar({ titulo: "Uteis", recorrencia: { tipo: "dias_uteis", repetir_ate: dia(10) } }); assert.equal(u.j.tarefa.recorrencia.tipo, "dias_uteis");
  const fim = await call("PATCH", `${A}/${u.j.tarefa.id}`, { tk: tkAna, body: { recorrencia: "nao_repete" } }); assert.equal(fim.s, 200);
  assert.equal((await call("GET", `${A}?de=${dia(0)}&ate=${dia(20)}`, { tk: tkAna })).j.tarefas.filter((x) => x.titulo === "UTEIS").length, 1);
});
test("apagar vai para a lixeira e some da API", async () => {
  const { id } = (await criar({})).j.tarefa;
  assert.equal((await call("DELETE", `${A}/${id}`, { tk: tkAna })).s, 200); assert.equal((await call("DELETE", `${A}/${id}`, { tk: tkAna })).s, 404);
  assert.ok((await db.query(`SELECT "excluidaEm" e FROM "Tarefa" WHERE id = $1`, [id])).rows[0].e);
});
test("auditoria: ação, tarefa, token e data", async () => {
  const { id } = (await criar({})).j.tarefa;
  await call("PATCH", `${A}/${id}`, { tk: tkAna, body: { descricao: "y", status: "concluida" } }); await call("PATCH", `${A}/${id}`, { tk: tkAna, body: { status: "pendente" } }); await call("DELETE", `${A}/${id}`, { tk: tkAna });
  const l = (await db.query(`SELECT acao, "tokenNome", "tokenId", em FROM "AgendaApiLog" WHERE "tarefaId" = $1 ORDER BY id`, [id])).rows;
  assert.deepEqual(l.map((x) => x.acao), ["CRIOU", "EDITOU", "CONCLUIU", "REABRIU", "APAGOU"]); assert.ok(l.every((x) => x.tokenNome === "Muse" && x.tokenId && x.em));
});
