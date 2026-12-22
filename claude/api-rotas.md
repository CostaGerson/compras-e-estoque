# API das rotas (agente externo, ex.: Muse)

- Endereço base: `https://erp.meridianpro.com.br`. Autenticação: cabeçalho `x-api-key` com token próprio `rot_…` (separado do token da agenda `agd_…` e do token do PCP).
- Token: Dados → Integrações → Rotas (gerar pede a senha do ERP; aparece uma vez; o banco guarda só o hash). Revogar vale na hora. O token age em nome de quem o gerou.
- Demandas: `GET /api/rotas/demandas?data_inicio&data_fim&periodo=manha|tarde&status=` · `GET /{id}` · `POST` · `PATCH /{id}` (campos e/ou `status: concluida|aberta`) · `DELETE /{id}` (= Cancelar da tela; o registro fica).
- Rotas: `GET /api/rotas?data=` (com `x-api-key`; a tela continua usando `?u=`) · `POST /api/rotas/montar` (= Montar rota + Salvar; não despacha; `salvar:false` só calcula; `ordem: manter`; `rota_id` remonta uma em montagem).
- Montar, concluir e reabrir exigem a mesma permissão da tela (master, diretoria, administrativo, logística, financeiro).
- `pendencia` (texto, até 120): como na tela, só existe em demanda estimada; mandar texto marca `estimada: true` (a resposta avisa); `null`/`""` limpa o texto.
- `frete` (checkbox "Frete (contratado à parte)" da tela; colunas `frete`/`freteTipo`/`freteValorMax`/`freteVolumes`):
  - Formato (POST, PATCH e leitura): `"frete": {"tipo": "uber_carro", "valor_max": null, "volumes": null}`; na leitura vem também `cotacao_adm` (id da demanda de cotação no ADM, só transportadora).
  - `tipo`: `transportadora` | `fretebras` | `uber_carro` | `uber_moto`. Fretebras exige `valor_max` (reais) e `volumes`. Transportadora abre a cotação no ADM, como na tela.
  - Atalho: `"frete_tipo": "uber_moto"` (não junto com `frete`). `"frete": null` (ou `false`, ou `"frete_tipo": null`) tira o frete: volta a ser rota própria, com o motorista padrão.
  - Com frete, motorista e veículo ficam vazios (se vierem, são ignorados com aviso). Demanda com frete não entra em `POST /api/rotas/montar` (409). Demanda numa rota montada não vira frete (409: tire da rota antes).
  - No PATCH, mandar só `{"frete": {"tipo": "..."}}` mantém volumes (e o valor máximo, se o tipo for o mesmo).
  - Exemplos: criar `{"tipo":"entrega","destinatario":"Cliente X","titulo":"Levar 3 caixas","dia":"2026-12-23","endereco":"Rua Y, 10, BH","frete":{"tipo":"fretebras","valor_max":350.5,"volumes":3}}` · alterar `PATCH {"frete":{"tipo":"uber_moto"}}` · tirar `PATCH {"frete":null}`.
- Campos seguem o formulário real: tipo entrega|coleta|coleta_entrega|compra; veículo carro|moto; não há checklist (vira aviso).
- `client_request_id` na criação: repetir devolve a mesma demanda (200, `duplicada: true`).
- Auditoria: `RotaApiLog` (as 20 últimas aparecem na tela). Idempotência: `RotaApiPedido`.
- Arquivos: `lib/rotasApi.js` (só traduz; regras em `lib/rotas.js`), `api/rotas/{demandas,montar,tokens}`, tela em `app/integracaoAgenda.jsx` (reaproveitada com props).
