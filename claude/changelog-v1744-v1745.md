# v1744–v1745 (23/12/2026)

## v1744 — recompra e conta a receber são independentes
Regra do Igor:
- A conta a **receber** fica em aberto até o **cliente** pagar, exista ou não recompra no contas a pagar.
- A recompra pode existir porque o cliente pagou por PIX/TED um boleto antecipado, ou porque não pagou.
- A **recompra** só é baixada quando o banco acusa a cobrança na conta da Meridian (Títulos Baixados).

O que mudou:
- `pagarRecompra` (Títulos Baixados) não desfaz mais o pagamento do cliente nem reabre a conta a receber. Se o próprio banco tinha informado o pagamento do boleto, fica uma crítica para conferir.
- Etiquetas "Em aberto · aguarda cliente (recompra lançada)" / "(recompra paga …)" e textos das críticas, inclusive das recompras já lançadas.
- A conferir: NF 1956-1/2 (Atrativa, R$ 569,25), com baixa do cliente desfeita pela regra antiga.

## v1745 — conferência de NF cancelada na SEFAZ
- `conferirCanceladasSefaz` pulava as notas com `motivo` nulo (todas as vigentes). Agora elas entram na conferência.
- NF 2010: parcelas 1/3 e 2/3 canceladas à mão, com pedido de baixa dos boletos na Remessa. A 3/3 (antecipada) aguarda a recompra.
