# v1295–v1297

- **v1295/v1296 — diagnóstico do "NF sem contas"**: `GET /api/producao/gestao?diagContas=<pedido>` → por NF, o que há no movimento fiscal (ação, motivo, contas ligadas) e no contas a receber, mais todas as contas a receber do cliente (`diagContasDoPedido` em `lib/pedidos.js`).
- **v1297 — Operação**: chips da posição comercial sempre lado a lado (coluna mais larga, cliente mais estreito); Documentos com uma NF → chip cinza com o nº em verde (abre o PDF); várias → chip "NFS n" que abre um cartão com todas (canceladas foscas). Todas as linhas com a mesma altura.
- **v1297 — Faturar sem NF em pedido interno**: liberado; a janela já vem com "não lançar contas a receber" marcado (pode desmarcar e lançar).
