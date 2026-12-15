# v1618 (15/12/2026) — Conector do Claude: consulta de FPP

- Conector do Claude (`/api/mcp/<token>`, link do "Meu perfil") ganha duas ferramentas **só de leitura**:
  - `buscar_fpp` — pelo(s) número(s): item, cliente, tecido, cor, personalizações, valor unitário proposto,
    qtde, condição de pagamento e lead time. **Sem custos nem margem.**
  - `listar_fpps` — procura por cliente, item ou negociação (mais novas primeiro).
- Permissão: master, diretoria e setor COMERCIAL. Os demais recebem "sem permissão".
- Uso: a skill de lançamento de pedido puxa os dados da FPP pelo número em vez de perguntar ao vendedor.
