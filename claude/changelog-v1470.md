# v1470 — Tarefa de arte ligada às personalizações do item do pedido

- **Tarefa de arte**: DESENVOLVIMENTO DE ARTE, ARTES DE DTF/SUBLIMAÇÃO, as APROVAÇÕES delas e tarefas manuais com esse título e o nº do pedido.
- Ao gerar uma tarefa de arte, o sistema lê as aplicações dos itens do pedido (`PpItem.aplicacoes`: método e local) e faz duas coisas:
  - grava a lista em `Tarefa.arte`;
  - escreve no fim da descrição o bloco "🎨 ARTES DESTA DEMANDA (do pedido)", por exemplo "• SILK PEITO ESQ. · CAMISA POLO · 10 × 8 cm · 2 cores (item 1)".
- A lista é filtrada pelo método do título (serigrafia/silk, bordado, DTF, sublimação; DTF/SUBLIMAÇÃO e SILK/BORDADO separados) e pelo "ITEM n".
- **Cada arquivo anexado** ganha a arte a que se refere (`TarefaArquivo.aplicacao`):
  - é marcado sozinho quando a demanda tem uma arte só ou quando o nome do arquivo indica o local;
  - na tarefa, um seletor "qual arte?" ao lado de cada arquivo permite corrigir; a cópia na aprovação acompanha.
- **Artes e layouts** usa essa marcação para o nome da arte (agrupado por item). Sem marcação, usa o palpite pelo nome do arquivo.
- **Pedidos antigos:** a varredura a cada 5 minutos liga todas as tarefas de arte existentes, inclusive as já concluídas e aprovadas, e marca os arquivos delas. A tarefa também é religada quando o título muda.
- Pontos de ligação: `criarDemandaArte`, `tarefaArteProducao`, `enviarParaAprovacao`, `criar` e `anexar` em tarefas, e `registrar` em artesDrive.
