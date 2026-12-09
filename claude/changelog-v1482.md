# v1482 — Análises operacionais ↔ PCP sempre atualizadas

- A cada 15 min (6h–22h) o ERP confere o custo de cada setor (pessoal da Matriz + freelancers identificados no extrato) nos 3 últimos meses.
- Custo mudou (lançamento identificado, reclassificado ou valor manual) → grava o custo novo no PCP, relê as análises do PCP e recalcula a FPP.
- Sem mudança: mês atual e anterior são relidos do PCP a cada 3 h (peças concluídas também mudam), sem regravar o custo.
- Substitui a leitura só do dia 1 ao 5. As telas de Análises e a Reunião já leem o custo ao vivo; agora PCP e FPP acompanham.
