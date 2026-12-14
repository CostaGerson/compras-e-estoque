# v1603 (14/12/2026) — Fopag do 13º caía na conta errada

- Importar documento (RH/financeiro): a fopag do 13º procura primeiro a conta da recorrência do 13º da Matriz
  (`MATRIZ|pessoal|DECIMO13|n` / `NORT|DECIMO13|n`); na falta dela, uma conta de 13º da **mesma parcela**, nunca a de sócios/pró-labore.
  Antes pegava a primeira conta com "13°" no nome: a 2ª parcela da Meridian (R$ 11.910,92, 19 pessoas) foi parar na "13° SOCIOS" (#4460)
  e o calendário de obrigações do RH ficou pendente.
- Correção única (`FIX|v1603|13-SOCIOS-4460`, roda ao abrir o calendário do RH): lançamentos por pessoa, PDF e registro do envio
  vão de #4460 para "13º SALÁRIO — 2ª PARCELA" (#4252); a "13° SOCIOS" volta ao valor da recorrência (R$ 18.000).
