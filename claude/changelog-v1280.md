# v1280

- **Tarefa PROVIDENCIAR ENTREGA**: pedido em "Providenciar entrega" (Operação › coluna Entrega) abre uma tarefa para a **Brenda**, criada pelo **Igor** (aparece nas Designadas dele). Uma por pedido (`pcpChave` `ENTREGA|<nº>`).
- **Conclusão automática**: a tarefa só conclui quando o pedido sai de Providenciar entrega (rota, coleta ou retirada definida, ou entregue). Concluir à mão é bloqueado enquanto o pedido estiver nessa etapa; se a rota for cancelada, a tarefa reabre.
- Pedidos no fluxo novo não geram mais a demanda ADM PROGRAMAR ENTREGA; as que estavam abertas para esses pedidos são encerradas ("substituída pela tarefa").
- Sincronização ao abrir a Gestão da produção e ao definir/confirmar a entrega (`sincronizarTarefasEntrega` em `lib/pedidoEntrega.js`).
