# v1474 — Tipo de peça REVENDA (produto pronto)

- **Lançamento do pedido:** a opção "REVENDA (produto pronto)" aparece em Tipo de peça. O item fica sem componentes e sem layout (`dispensaDesign`), não vira tarefa de layout para o arte-finalista e não vai para a produção de DTF/sublimação.
- **PedidoVenda.itens:** grava `tipoPeca: "REVENDA"` e `revenda: true`.
- **PCP (Maycon):** os itens vêm com `tipoPeca` e `revenda: true` em `GET /api/ext/compras`, tanto nos `pedidos` liberados quanto em `emCompras`. Com isso o PCP pode tratar o item como revenda e deixá-lo fora das métricas de produção.
- **Compras:** sem mudança. O produto pronto é comprado pela FPP do item (material com papel REVENDA), como já acontecia.
