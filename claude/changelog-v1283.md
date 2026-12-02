# v1283

- **NF emitida → e-mail do cliente**: NF-e autorizada em produção vai para o(s) e-mail(s) de NF do cliente com DANFE (PDF) e XML; NFS-e com DANFSe (PDF) e XML. Envio em segundo plano, uma vez por nota; resultado em `dados.envioEmail` (para, em, erro). `lib/nfEnvioCliente.js`, chamado em `nfeEmissao.emitir` e `nfseNacional` (autorização).
- **Sem e-mail de NF**: usa o e-mail que estiver no cadastro (obs., telefones, contato) ou no lançamento do pedido e grava no campo de NF. Na subida, `acertosV1283` copia para todos os clientes sem e-mail de NF.
- **Cadastro do cliente**: campo "E-mails p/ NFs e cobrança" com vários e-mails (botão +, × para remover), salvos em `emailNf` separados por "; " (cobrança já lê assim). Cada e-mail é conferido na hora: formato e domínio que recebe e-mail (MX/A); o servidor confere de novo ao salvar. `POST /api/clientes/emails`.
- Requer o envio de e-mail configurado (Usuários › E-mail · Resend).
