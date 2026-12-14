# v1604 (14/12/2026) — Compra avulsa: um item para 2+ pedidos (sugestão #136 do Leandro)

- Nova compra avulsa / editar: depois de escolher o pedido do item, **+ outro pedido** acrescenta mais pedidos ao mesmo item
  (ex.: 60 grossas de botão para a Roscoe e a Graber). Cada pedido extra tem o "x" para tirar.
- Guardado no item como `pedidosExtra: [{ pedidoRef, pedidoCliente }]`; `pedidoRef` continua sendo o principal (compatível com o que já existe).
- `pedidosDoItemAvulsa()` (lib/compras.js) devolve todos os pedidos do item: levantamento ("AVULSA x · PEDIDOS a, b"),
  destinos do painel de compras/PIC (um "PED n" por pedido), aviso de avulsa recebida e lista das avulsas (um selo "Ped." por pedido).
