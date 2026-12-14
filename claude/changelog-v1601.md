# v1601 — AAF que voltava depois de o vendedor liberar (14/12/2026)

- Caso: o Tavares liberou os pedidos 26115054 (SIGNPRINT) e 26125029 (NORT - VICTOR MINELLI), mas eles continuaram em AAF. O Igor autorizou os dois na mão.
- **Concluir** a tarefa "DELIBERAR FATURAMENTO" sem decidir fechava a tarefa e deixava o pedido em AAF sem tarefa nenhuma. Agora concluir é bloqueado, com a mensagem "use Autorizar ou Negar faturamento".
- A deliberação era refeita quando a situação mudava (PARCIAL autorizado → TOTAL). Agora, sem NF nova desde a autorização, a deliberação nova já nasce AUTORIZADA ("FULANO (autorizou o PARCIAL)"). Não cria tarefa nova.
