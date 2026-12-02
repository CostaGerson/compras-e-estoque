# v1300 — Faturamento parcial disponível

- **Operação › Status PCP**: quando o pedido ainda está em produção mas há itens concluídos na expedição sem NF, aparece ao lado da fase o chip verde **"Fat. parcial · N pç"** (`prontos` em `resumoPedido`, a partir de `cronoItens` concluídos; só quando a fase do pedido não é Concluído).
- **Clique no chip**: janela com os itens prontos (código, produto, peças) e a pergunta "Deseja criar um monta notas com esses itens?". Sim → abre o pedido já com a **Emitir NF-e** montada só com esses itens (os demais com quantidade 0, duplicatas recalculadas pela condição do pedido) — `soItens` em `NfePedidoModal`.
- Itens prontos casados com o rascunho da NF pelo código do produto (itemCode do PCP) ou, sem código, pelo início da descrição.
