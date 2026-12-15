# v1636 — custos adicionais na NF como outras despesas acessórias

- `lib/nfeXml.js`: item com `outros` → `<vOutro>` no item e no total; soma no vNF (já entrava na base do ICMS).
- NF dos pedidos do portal: peças pelo valor da FPP (Way R$ 34,64) e os custos adicionais de cada pedido como vOutro nas linhas dele, rateados; texto nas informações complementares com pedido, descrição e valor de cada adicional.
- Way, 7 pedidos: produtos R$ 7.828,64 + outras despesas R$ 230,82 (0005 R$ 61,06 · 0004 R$ 169,76) = NF R$ 8.059,46.
- Editor da NF-e: total e duplicatas contam o vOutro; a linha mostra "+ R$ … adic.".
