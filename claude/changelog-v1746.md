# v1746 (23/12/2026) — menus suspensos sempre inteiros na tela

- `app/menuNaTela.jsx` (no layout): todo menu flutuante (`fixed`/`absolute` com sombra) que passaria do fim da janela abre para cima do botão; sem espaço em cima, sobe só o necessário. Também corrige o que passa da borda direita e o menu que cresce depois de aberto.
- Não vale para modais (`inset-0`) nem botões redondos. Menu novo com as mesmas classes já entra na regra.
- Origem: menu do AAF cortado no fim da lista da Operação.
