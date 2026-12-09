# v1481 — Análise profunda: contas a pagar da semana em primeiro lugar

- **Antes:** freelancers e terceirizados são pagos pelas contas da semana (FREELANCERS/TERCEIRIZADOS DA SEMANA, pagamento excepcional), um título com vários itens. Cada PIX do extrato não batia com o título inteiro e caía no histórico.
- **Agora, 1º critério:** cada PIX de saída casa com o **item da pessoa** (`FinSemanaItem`) das contas com vencimento ou pagamento no mês (±7 dias nas pontas).
  - Valor igual ou até 1% de diferença.
  - Nome: a maioria das palavras do nome do item no histórico, ou a chave PIX igual.
  - Conta-caixa = a conta do item (setor). Confiança ALTA com valor exato e um só candidato.
- A sugestão mostra o título, a data, a pessoa, o setor e o valor (fonte "CONTAS A PAGAR (SEMANA)"). Se for recusada, vale a do histórico.
- Depois vêm os outros títulos pagos do mês (regra v944) e só então o histórico.
