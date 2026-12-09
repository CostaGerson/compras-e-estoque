# v1472 — Artes e layouts: pedidos excluídos, método divergente e layout que sumia

- **Layout do item sumia dos finais** (ex.: 26115050). Ao salvar o pedido, os itens são recriados, e a chave do repetido retirado prendia o item novo. Agora o registro é religado ao item atual do mesmo pedido com a mesma imagem, e as chaves dos repetidos retirados ficam livres.
- **Pedido na lixeira:** layouts e artes de pedido excluído saem dos finais e vão para o histórico. Exemplo: o 26115060, excluído em 02/12 como "PEDIDO TESTE, INCORRETO", com a demanda de arte ainda aberta com esse número.
- **Corrigir o pedido de uma arte:** o lápis na coluna Pedido grava o pedido certo (`pedidoManual`). O nome da arte e o cliente passam a vir do pedido corrigido; deixar vazio volta ao pedido do título da tarefa.
- **Método divergente:** quando a demanda pede SILK e o pedido registra DTF, o nome não é mais trocado pelo método do pedido. Fica "SILK (o pedido registra DTF PEITO ESQ. + …) · item", e a descrição da tarefa avisa a divergência.
- `Tarefa.arte.v = 2`: as tarefas de arte já ligadas são recalculadas na próxima varredura.
