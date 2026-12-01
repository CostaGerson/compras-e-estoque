# v1277

- **Rejeição 851** (soma das parcelas ≠ valor líquido da fatura): com entrada já recebida abatida das duplicatas, a fatura mandava `vLiq` = total da nota. Agora `vOrig` = total, `vDesc` = entrada abatida e `vLiq` = soma das duplicatas (`lib/nfeXml.js`).
- **Numeração da NF-e da MERIDIAN em produção**: série **1**, próxima **2121** (o KM foi até a 2120). Campo novo em Tributário › empresa: *Nº mínimo da próxima NF-e* (`numeroInicial`); `proximoNumero` usa o maior entre o último emitido + 1 e esse mínimo. Ajuste aplicado uma vez ao subir (`acertosV1277`).
