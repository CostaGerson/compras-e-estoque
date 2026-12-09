# v1479 — Recarga iFood só entra na DRE com débito de mesmo valor no extrato

- **Regra do Igor (09/12/2026):** o relatório de recarga não comprova o débito. Os itens da recarga só entram na DRE e na identificação depois que aparece no extrato um débito do iFood com o **mesmo valor** da recarga.
- `conciliar` (IFOOD): aceita só o lançamento de valor exato, na janela normal ou na estendida. Não soma dois lançamentos nem casa pagamento dividido.
- `conciliarCompetencia`:
  - recarga sem débito igual fica como crítica ("aguardando no extrato um débito do iFood com o mesmo valor"), sem lançamento. Saiu da regra v1457 de lançar pelo documento;
  - grupos iFood já lançados por aproximação (débito de outro valor, mais de um débito ou "pagamento não localizado") são desfeitos e refeitos na próxima conciliação.

## v1480
- Recarga sem débito de mesmo valor no mês fica marcada para o mês seguinte (`proximoMes`). Quando o débito aparece no extrato do mês seguinte, o relatório passa para esse mês e os itens entram lá, na data do débito.
