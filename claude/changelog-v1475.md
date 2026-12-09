# v1475 — Financeiro › Pedidos em andamento refeito a partir da Operação

- **Fonte:** a própria Operação (`gestaoProducao`, cache curto compartilhado em `lib/finAndamento.operacaoAtual`).
  - Os pedidos são os em andamento da Operação, na mesma ordem: etapa do PCP e depois prazo.
  - Ficam de fora NORT, loja física, site e portal da NORT (`ehInterno`, `canalVenda`, `extRef NORT|`, portal NORT).
- **Colunas:** pedido · lançamento · cliente · peças a faturar · valor a faturar · entrega prevista · condição · já recebido · a receber no mês · fora do mês · situação.
  - Entrega prevista = "prev. término" da Operação (fim da programação do PCP).
  - Situação = chip do status PCP da Operação.
- **Valores com detalhe ao clicar:**
  - Já recebido: contas PAGAS do pedido (do pedido, das NFs dele e as vinculadas), com data de recebimento.
  - A receber no mês e fora do mês: contas em aberto (as vencidas entram no mês) mais as parcelas previstas e ainda não lançadas (`preverPedido`), com a data prevista.
- **Cards** no mesmo estilo da Operação (`CardKpi`, agora exportado e com `pct`): em andamento · a faturar, a receber no mês, fora do mês.
  - Saíram os cards de entradas lançadas e a lançar e o "mostrar faturados e cancelados".
  - A busca fica acima da lista, à esquerda. A previsão por mês continua.
- **Atualização:** a tela relê sozinha a cada 60 s e quando a Operação fatura. Clicar no pedido abre o card do pedido da Operação.
- `app/pedidosAndamento.jsx` (tela antiga) não está mais ligada ao menu. `api/fin/andamento` é a rota nova.
