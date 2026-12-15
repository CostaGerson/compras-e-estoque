# v1645 — NF de devolução: saldo conferido no ERP e na SEFAZ

- `jaDevolvido(o)` em `lib/nfeDevolucao.js` soma, item a item e em valor, tudo o que já foi devolvido da NF de origem:
  1. NF de devolução emitidas pelo ERP (autorizadas ou pendentes, mesmo ambiente);
  2. Movimento fiscal: qualquer NF com finNFe 4 que referencia a chave (devolução do KM/Bling ou a NF de devolução emitida pelo cliente/fornecedor), menos as canceladas;
  3. SEFAZ (Distribuição DF-e, atualizada antes respeitando o intervalo da SEFAZ): NF emitidas contra a Meridian que referenciam a chave, menos as canceladas.
  Itens casados por código + descrição (senão código, senão descrição); o que não casa conta só no valor.
- Situação da NF de origem na SEFAZ (NFeConsultaProtocolo): cancelada → não deixa emitir; sem resposta → em produção a emissão não sai (tenta de novo).
- Saldo por item (quantidade) e saldo em valor (vNF da origem − devoluções). Emissão recusada se passar de qualquer um.
- Editor: faixa com valor da origem, já devolvido, saldo devolvível e situação da consulta à SEFAZ.
- Limite: documento da distribuição que veio só como resumo (sem XML completo) não mostra a referência; ele conta quando o XML completo for baixado/importado.
