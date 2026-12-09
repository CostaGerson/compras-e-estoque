# v1469 — Artes e layouts: só a versão final, com o nome da arte

- O campo **versao** do ArteArquivo é calculado a cada sincronização (`lib/artesClassificar.js`, a cada 5 min):
  - **Layout final:** a imagem que está hoje no item do pedido, onde o layout aprovado é gravado. Imagens antigas vão para o histórico.
  - **Arte final:** arquivo da tarefa de APROVAÇÃO com decisão APROVADO, uma cópia só quando há dois aprovadores. Mostra data e quem aprovou.
  - Vão para o **histórico** os arquivos da tarefa de desenvolvimento, as rodadas reprovadas ou ainda em aprovação e as tarefas de criação/aprovação de layout.
  - Envio manual continua como final.
- **Nome da arte** (coluna Item / tarefa): método e local das personalizações do item mais o item. Exemplo: "SILK PEITO ESQ. · CT.1 CAMISA POLO".
  - Usa o método do título da demanda (serigrafia/silk, bordado, DTF, sublimação) e o "ITEM n" das tarefas ARTES DE DTF/SUBLIMAÇÃO.
  - Casa pelo nome do arquivo quando dá: costas, peito/frente, manga, bolso, esq/dir.
  - O lápis corrige à mão; o automático não sobrescreve. Deixar vazio volta ao automático.
- **Tela:** filtro Versão (Finais, Histórico ou Todas), com Finais como padrão. A busca também procura no nome da arte. Pedido e cliente são preenchidos pela tarefa.
