# v1284

- **Boletos no e-mail da NF**: o e-mail ao cliente sai **depois** do faturamento e do registro dos boletos, com o PDF de cada boleto gerado para a nota (`Boleto <nº doc> venc DD-MM-AAAA.pdf`) junto do DANFE/DANFSe e do XML. Vale para NF-e (`lib/nfePedido.js`) e NFS-e (`lib/nfsePedido.js`).
- O disparo saiu da autorização (`nfeEmissao.emitir` / `nfseNacional`) e foi para o fim da emissão do pedido; o resultado volta em `r.email` e fica em `dados.envioEmail.boletos`.
