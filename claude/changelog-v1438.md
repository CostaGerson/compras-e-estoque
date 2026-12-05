# v1438 — API de Cobrança Bradesco (base da integração direta)

- `lib/bradescoApi.js`: credenciais do Bradesco Developers (client ID e secret cifrado), ambiente homologação/produção,
  token OAuth2 por TLS mútuo com o **certificado A1 da NF-e** (mesmo cadastro), log de cada chamada (`BancoApiLog`).
- Fila: as instruções do boleto (`BoletoInstrucao` PENDENTE) são as mesmas da remessa. Com a API ligada, saem na hora
  (e a cada 5 min); o que falhar continua para a remessa CNAB (plano B).
- Webhook `/api/ext/bradesco/cobranca?t=TOKEN` guarda os avisos do banco (`BancoEvento`) — precisa de domínio com HTTPS.
- Tela: Cobrança Bradesco › "API de Cobrança Bradesco" (configurar, testar conexão, log).
- `LAYOUT_PRONTO = false`: o corpo de cada operação (registro, alteração, baixa…) entra com o manual da homologação.
  Até lá nada é enviado — a cobrança segue 100% pela remessa.
