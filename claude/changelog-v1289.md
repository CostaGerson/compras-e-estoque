# v1289

- **Operação › Posição comercial**: "Faturado" e "Faturado parcial" sem o número da NF (saldo no tooltip).
- **Operação › coluna Documentos** (à esquerda de Entrega): um chip por NF/NFS-e do pedido; clique abre o PDF em outra guia. Nota cancelada aparece fosca e riscada; a nova, normal. XML, cancelamento e CC-e saíram da Operação (inclusive o cancelamento em lote) e ficam só no Movimento fiscal.
- **`lib/pedidoDocs.js`** reescrito: junta NF-e/NFS-e emitidas pelo ERP, notas do movimento fiscal ligadas ao pedido (pedido, chave ou número + CNPJ) e NFs do KM sem arquivo (chip sem link). Cancelada = status CANCELADA na emissão **ou** motivo "NF CANCELADA" no movimento fiscal.
- **Movimento fiscal › coluna Obs.** (à direita de Arquivos): nota cancelada mostra "CANCELADA · motivo". O motivo passa a ser gravado no cancelamento (`motivo` = "NF CANCELADA · justificativa"); nas canceladas antes, é lido do evento de cancelamento (NF-e) ou da emissão (NFS-e).
