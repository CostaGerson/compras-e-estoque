# v1440 — Faturamento sem NF nos cards + regularização Hiperativa (nov/2026)

- Cards de Faturamento (R$) e Peças faturadas: pedido faturado **sem nota** entra no mês da marcação com o que falta além
  das NFs dele (valor = total do pedido − NFs; peças = peças do pedido − peças das NFs). Exclamação amarela no card →
  lista dos pedidos, peças e valores sem nota daquele mês.
- NFs ligadas a um pedido não passam das peças do pedido (pedido faturado em várias NFs com a grade repetida).
- `lib/fixV1440.js` (uma vez): pedido 26100046 · HIPERATIVA PROMO ganha as NFs 2100 e 2104 (faturadas a pedido do cliente
  para outros CNPJs; no KM elas estão nos pedidos 26110004/26110005, que viram nº do pedido no KM), fica faturado sem nota
  em 30/11/2026 pelo restante (R$ 87.307,78). Novembro: 7.500 peças e R$ 146.000,00 do pedido.
