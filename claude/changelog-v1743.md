# v1743 (23/12/2026) — antecipação de NF cancelada fora da receita · semana com saldo zero fecha como paga

- **Recebimentos:** antecipação de NF cancelada sai do total e vai para "A confirmar", com "NF CANCELADA: NÃO É RECEITA" na OBS (`separarCanceladas`, roda ao gerar a planilha). Depende de a NF estar marcada como cancelada no movimento fiscal.
- **Contrato de desconto (Bradesco):** o leitor aceita "1929-2/2-P"; antes a parcela ficava de fora e o valor dela era rateado nas outras.
- **Contas da semana:** se todos os lançamentos estão pagos e o vencimento chegou, a conta fecha como PAGA mesmo que o último em aberto tenha sido excluído ou movido (`fecharSemanasZeradas`, ao recalcular e ao abrir o Contas a pagar).

## Planilha de recebimentos 10/2026 (corrigida em 23/12)
- Retiradas (lixeira) as antecipações das NFs canceladas 1910 (3 linhas), 1955 e 2010 3/3. Contrato 2026001538816 refeito pelo valor de face, com a NF 1929 2/2-P (R$ 2.075,15).
- Total: R$ 600.398,14 → **R$ 574.600,65** (−R$ 25.797,49).
- Pendente: NF 2010 vigente no ERP (cancelada na SEFAZ), parcelas 1/3 e 2/3 em aberto; recompra da 3/3 (venc. 12/01/2027) no Bradesco.
