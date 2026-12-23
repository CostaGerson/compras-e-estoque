# v1755–v1756 (23/12/2026) — Mútuos

- **Financeiro › Alavancagem e crédito › Mútuos** (master e diretoria): contratos da Alavancagem com documentos, partes, aditivos e quitação.
- Modelo `FinContratoDoc` (arquivo e texto no banco); `FinContrato` ganhou `partes`, `quitacaoTituloId`, `quitadoEm`.
- **Importar do Drive:** pasta aberta por link; o nº da OP no nome da pasta escolhe o contrato. Reimportar não duplica.
- **Aditivo e termo de quitação** em .docx (`lib/mutuoDocx.js`). Vencido na assinatura: o texto diz que as condições valem desde o vencimento. O vencimento do contrato só muda quando o assinado é anexado.
- **Programar quitação:** liga contratos a uma conta a pagar; baixou a conta, ficam quitados. Se forem todos do credor, os juros posteriores saem do contas a pagar (lixeira) e da Matriz (cópia em `FinConfig` `MUTUO|JUROS_ENCERRADOS|…`).
- **Avisos** (caixa de entrada + celular, masters): 30, 7 e 1 dia, no dia, e semanal depois de vencido; aditivo há 3 dias sem assinatura; quitação paga.
- v1757: assinaturas das testemunhas mais compactas (aditivo em uma página).
- v1758: situação junto do nome da operação.
- v1759: uma faixa de quitação programada por conta (credores diferentes não se misturam).
- v1760: PDF de cada minuta (`pdfDe`), botões Abrir aditivo / Anexar assinado na linha e zip de todos; termo de quitação com ressalva dos juros a vencer; mútuo de sócio sem contrato não gera crítica nem aviso.
- v1761: botões do aditivo junto do nome da operação (não ficam cortados em tela menor).
- O repositório é público: dados pessoais e link da pasta ficam só no banco.
