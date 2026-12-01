# v1276

- **Cliente FLIP** cadastrado (ficha cadastral): INDUSTRIA E COMERCIO FLIP UNIFORMES LTDA · CNPJ 20.972.015/0001-29 · IE 0024243110077 · BH/MG. Roda uma vez ao subir (`acertosV1276`); se o CNPJ já existia, só completa os campos vazios.
- **Identificador do pedido** (pedido de serviço): campo novo no lançamento (`Pp.identificador` → `PedidoVenda.identificador`). Aparece como `CLIENTE - IDENTIFICADOR` na lista de pedidos da Operação, na Gestão da produção e no detalhe.
- **Serviços na mesma peça**: marcar 2+ serviços → *Vincular à mesma peça*. Ordem = ordem da lista (setas ↑↓), com aviso "só começa quando X terminar". Gravado em `parametrosJson` (`PECA_GRUPO`, `PECA_ORDEM`, fora dos parâmetros) e no item do PV (`peca`).
- **PCP** (`/api/ext/compras`): pedido traz `identificador` e `clienteRotulo`; item de serviço traz `peca { grupo, ordem, total, servicos, anterior, proximo }`. Documento para o Maycon: `claude/integracao-pcp-servicos-peca.md`.
- **NF-e › Destinatário**: rótulos numa linha só (campo IE/SEFAZ alinhado com os demais).
