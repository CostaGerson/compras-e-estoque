# v1631 — NF-e de devolução pelo Movimento fiscal (Meridian)

- Botão em cada NF-e da Meridian com XML no Movimento fiscal (coluna Arquivos / operações):
  - **NF de entrada** (fornecedor vendeu para a Meridian) → **↩ Devolver ao fornecedor**: NF de SAÍDA de devolução de compra. Escolhe o uso do material (CFOP): industrialização 5201/6201 (padrão), comercialização 5202/6202, uso e consumo 5556/6556, ativo 5553/6553.
  - **NF de saída** (venda da Meridian) → **↩ Devolução do cliente**: NF de ENTRADA de devolução de venda (tpNF 0) quando o cliente devolve sem nota própria. CFOP 1201/2201 (produção) ou 1202/2202 (revenda), pelo CFOP da venda.
- Itens, preço, desconto, frete, ICMS e IPI vêm do XML da nota de origem; quantidade editável (devolução parcial), com saldo descontando as devoluções já autorizadas.
- XML: finNFe 4, NFref com a chave de origem, indPres 0, sem pagamento (tPag 90). ICMS na alíquota da origem (crédito do Simples → pCredSN; sem ICMS → CST 90). PIS/COFINS CST 49 (saída) / 98 (entrada) zerados; IPI NT 53/03; IPI da origem como IPI devolvido (impostoDevol, soma no vNF). Entrada de não contribuinte de outra UF: grupo do DIFAL zerado.
- Motivo obrigatório nas informações complementares.
- Autorizada em produção: entra no Movimento fiscal só como registro (sem contas). Na devolução de venda, ajustar a conta a receber da venda à mão.
- Arquivos: `lib/nfeDevolucao.js`, `lib/nfeXml.js` (it.devol, vIPIDevol), `api/tributario` (devolucao, emitirDevolucao), `app/nfDevolucao.jsx`, `app/adm.jsx`.
- Recomendado: primeira nota de cada tipo em homologação.
