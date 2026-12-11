# v1598 — Férias pelos recibos da contabilidade

- RH › Plano de férias: botão **Recibos de férias** (e atalho dentro de Férias coletivas). Sobe vários PDFs de
  Recibo de Férias e Relatório de Médias; o sistema lê nome, CNPJ, período de gozo e líquido, junta recibo e médias
  por pessoa e casa com a Matriz.
- Ao lançar: férias confirmadas no plano (coletiva com o mesmo grupo), PDFs nos documentos do funcionário e conta a
  pagar **PAGAMENTO DE FÉRIAS** (uma por empresa e vencimento) com um lançamento por pessoa (grupo FERIAS, líquido do
  recibo, PIX da ficha, conta do setor). Vencimento: 2 dias antes do início do gozo (art. 145 CLT), voltando p/ sexta.
- Lançar férias (individual): anexo do recibo e das médias; o recibo preenche funcionário, início, dias, líquido e
  vencimento e cria a conta automaticamente.
- Itens FERIAS entram como folha por pessoa no contas a pagar, baixas e Multipag.
- Lib: `lib/rhFeriasDoc.js` (lerDocFerias, analisarFerias, aplicarFerias, vencimentoFerias). Rota `api/rh/ferias`
  com `acao: analisarDocs | aplicarDocs`.
