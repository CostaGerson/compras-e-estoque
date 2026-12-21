# API das rotas (agente externo, ex.: Muse)

- Endereço base: `https://erp.meridianpro.com.br`. Autenticação: cabeçalho `x-api-key` com token próprio `rot_…` (separado do token da agenda `agd_…` e do token do PCP).
- Token: Dados → Integrações → Rotas (gerar pede a senha do ERP; aparece uma vez; o banco guarda só o hash). Revogar vale na hora. O token age em nome de quem o gerou.
- Demandas: `GET /api/rotas/demandas?data_inicio&data_fim&periodo=manha|tarde&status=` · `GET /{id}` · `POST` · `PATCH /{id}` (campos e/ou `status: concluida|aberta`) · `DELETE /{id}` (= Cancelar da tela; o registro fica).
- Rotas: `GET /api/rotas?data=` (com `x-api-key`; a tela continua usando `?u=`) · `POST /api/rotas/montar` (= Montar rota + Salvar; não despacha; `salvar:false` só calcula; `ordem: manter`; `rota_id` remonta uma em montagem).
- Montar, concluir e reabrir exigem a mesma permissão da tela (master, diretoria, administrativo, logística, financeiro).
- `pendencia` (texto, até 120): como na tela, só existe em demanda estimada; mandar texto marca `estimada: true` (a resposta avisa); `null`/`""` limpa o texto.
- Campos seguem o formulário real: tipo entrega|coleta|coleta_entrega|compra; veículo carro|moto; não há checklist (vira aviso).
- `client_request_id` na criação: repetir devolve a mesma demanda (200, `duplicada: true`).
- Auditoria: `RotaApiLog` (as 20 últimas aparecem na tela). Idempotência: `RotaApiPedido`.
- Arquivos: `lib/rotasApi.js` (só traduz; regras em `lib/rotas.js`), `api/rotas/{demandas,montar,tokens}`, tela em `app/integracaoAgenda.jsx` (reaproveitada com props).
