# API da agenda (agente externo, ex.: Muse)

- Endereço: `https://erp.meridianpro.com.br/api/agenda/tarefas`. Autenticação: cabeçalho `x-api-key` com o token individual.
- Token: Dados → Integrações → Agenda (gerar pede a senha do ERP; aparece uma vez; o banco guarda só o hash). Revogar vale na hora.
- `GET ?de&ate&status=pendentes|concluidas|todas` · `POST` · `PATCH /{id}` (campos e/ou `status`) · `DELETE /{id}` (lixeira de 30 dias; `?seguintes=1` na recorrente).
- Alcance: tarefas em que o dono é responsável ou que ele criou; convites de evento aparecem só na lista. Não inclui liderados nem tarefas de terceiros, mesmo para master.
- `client_request_id`: repetir a criação devolve a mesma tarefa (200, `duplicada: true`).
- Auditoria: tabela `AgendaApiLog` (as 20 últimas aparecem na tela).
- `etiquetas` e `notificar_email` não existem na agenda do ERP: a tarefa é criada e a resposta traz `avisos`.
- Arquivos: `lib/agendaApi.js` (só traduz campos; as regras são as de `lib/tarefas.js`), `api/agenda/*`, `app/integracaoAgenda.jsx`.
- Testes: `app/tests/agendaApi.test.mjs` (instruções no topo; só roda em banco com "teste" no nome).
- O Conector do Claude (`/api/mcp/<token>`, v1466) continua igual. Ele lista, vê, cria, altera e conclui, mas não apaga, não reabre e não trata recorrência.
