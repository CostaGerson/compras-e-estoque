# v1750 (23/12/2026) — editar FME e texto da tarefa sem rolagem

- **FME:** lápis nas ações da lista e botões Editar / Excluir no histórico. Edita retirado, devolvido e pedido de cada material, ou tira o material da FME. No histórico, cada movimento tem corrigir e excluir.
  - `lib/fmeEdicao.js` (PATCH `/api/fme/[id]`): o estoque recebe só a diferença, não deixa saldo negativo, e o valor anterior fica na observação do movimento com quem mudou e quando.
- **Tarefa:** os campos da demanda e dos detalhes crescem com o texto; quem rola é a janela.
