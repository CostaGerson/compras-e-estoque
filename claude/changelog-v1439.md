# v1439 — Peças faturadas: só NF de venda + faturamento sem NF

- `lib/kpiAuto.js`: NF com XML conta só os itens com **CFOP de venda** (5/6/7.1xx e 5/6/7.401–405). Remessa para facção
  (ex.: Cacilda, CFOP 5/6.901), conserto, amostra, outras saídas (5/6.9xx) e ativo (5/6.5xx) ficam fora — das peças e do
  faturamento em R$ (card, ranking por cliente e base do ICMS). Sem XML: continua a regra da natureza.
- Peças faturadas = peças das NFs de venda + **pedidos faturados sem nota** (no mês da marcação "sem nota"; o que já saiu em NF do pedido não conta de novo).
