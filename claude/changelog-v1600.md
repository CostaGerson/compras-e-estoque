# v1600 — pedido com item em compras não aparece como "A programar" (14/12/2026)

- Caso: os pedidos 26125012, 26125013, 26125015 e 26125016 apareciam como "A programar" na Gestão da produção, mas todos os itens estão no PIC 0024 sem OC.
  - O PCP do Maycon tem só o card da CAMISA de cada um (26125012-1, 26125013-1, 26125015-1 e 26125016-1), em A PROGRAMAR, com início em 06/01 ou 12/01.
  - A fase do pedido era calculada só pelos itens que estão no PCP. Calça e jaqueta, que estão em compras, não contavam.
  - As compras das camisas foram refeitas (ids novos 225–228; no 26125027 o id é 219, anterior). Ou seja, a camisa já tinha saído para o PCP por uma liberação ou dispensa anterior e depois voltou para compras, mas o card continuou no PCP.
- Regra nova (`resumoPedido`): pedido do sistema com algum item ainda em compras (sem liberação e sem dispensa) fica na fase **Compras**, mesmo que o PCP tenha card de outro item. O detalhe do pedido usa a mesma regra (`situacaoComprasSistema`).
