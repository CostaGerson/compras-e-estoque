# v1467 — Cadastro de clientes da NORT

- Modelo novo **NortCliente**. Cada cliente é identificado pelo CPF ou CNPJ válido; sem documento, pelo nome completo.
- **Alimentação automática:** entram os pedidos NORT com cliente final (venda NORT e loja no ERP, site com `extRef NORT|`, portal da NORT).
  - Na primeira leitura entram todos os pedidos; depois, só os alterados (marca `NORT_CLIENTES_SYNC` no FinConfig, no máximo a cada 30 s).
  - O pedido mais novo atualiza os dados. Campo vazio ou "não se aplica" não apaga dado já conhecido.
  - "Cliente balcão" e nomes genéricos ficam de fora.
- **Formulário do cliente final** (pedido NORT no ERP e portal da NORT): digitar nome/razão social ou CPF/CNPJ sugere os clientes já cadastrados e preenche tudo.
- **Dados › Clientes NORT:** lista com busca, edição, inclusão manual e inativação.
- O portal de outro cliente (ex.: Loja Way) não vê os clientes da NORT.
- Arquivos: `lib/nortClientes.js`, `api/nort/clientes`, `app/clientesNort.jsx`, `app/clienteFinal.jsx` (prop `cadastroUid`).
