# Integração ERP → PCP · Identificador do pedido e serviços na mesma peça

**Para:** Maycon (PCP / Cronograma)
**De:** ERP Meridian (Compras & Estoque)
**Versão do ERP:** v1276 — 01/12/2026
**Endpoint:** o mesmo de sempre — `GET https://erp.meridianpro.com.br/api/ext/compras` (cabeçalho `X-Api-Key`).
Nada muda no que já existe; só entram campos novos.

---

## 1. Identificador do pedido

No lançamento do **pedido de serviço** agora existe o campo **Identificador do pedido** (texto livre, ex.: `TURMA 3º ANO`, `EVENTO JUNHO`, `LOTE 2`).
Serve para diferenciar pedidos do **mesmo cliente** (ex.: vários pedidos da FLIP abertos ao mesmo tempo).

Campos novos em cada pedido de `pedidos[]`:

| Campo | Tipo | Descrição |
|---|---|---|
| `identificador` | string \| null | O identificador digitado no lançamento. `null` quando não tem. |
| `clienteRotulo` | string | `cliente` + `" - "` + `identificador`. Sem identificador, igual a `cliente`. |

**O que pedimos no PCP:** nas listagens, mostrar `clienteRotulo` no lugar de `cliente`
(fica `FLIP - TURMA 3º ANO`). O campo `cliente` continua só com o nome, como antes.

---

## 2. Serviços vinculados à mesma peça (sequência de execução)

No pedido de serviço, o lançador marca 2 ou mais serviços e clica em **Vincular à mesma peça**.
Isso quer dizer: **os serviços são feitos na mesma peça física, um depois do outro, na ordem indicada.**
Exemplo: peça 1 = `BORDADO DO LOGO` (1º) → `SILK COSTAS` (2º). O silk **só pode começar quando o bordado terminar**.

Um pedido pode ter mais de uma peça (PECA1, PECA2…) e serviços soltos (sem vínculo).

Campo novo em cada item de `pedidos[].itens[]` (só em pedido de serviço):

| Campo | Tipo | Descrição |
|---|---|---|
| `peca` | objeto \| null | `null` = serviço independente (como hoje). |
| `peca.grupo` | string | Identificador da peça dentro do pedido: `PECA1`, `PECA2`… Use `pedido + grupo` como chave. |
| `peca.ordem` | number | Posição do serviço na sequência (1 = primeiro). |
| `peca.total` | number | Quantos serviços a peça tem. |
| `peca.servicos` | string[] | `chave` de todos os serviços da peça, já na ordem de execução. |
| `peca.anterior` | string \| null | `chave` do serviço que precisa **terminar antes** deste. `null` no primeiro. |
| `peca.proximo` | string \| null | `chave` do serviço que vem depois. `null` no último. |

### Regras para o PCP

1. **Só liberar para iniciar** o serviço com `peca.anterior = null` (o primeiro da peça).
2. Um serviço com `peca.anterior` preenchido fica **aguardando** até o item `anterior` (mesmo pedido) estar **CONCLUÍDO** no PCP.
   Ao concluir, liberar o `proximo`.
3. Na programação, mostrar os serviços da mesma peça **agrupados** (ex.: "Peça 1 · 1/2 · Bordado → 2/2 · Silk")
   para o setor saber que é a mesma peça passando de um setor para o outro.
4. A data de entrega do pedido vale para o **último** serviço da peça; os anteriores precisam terminar antes dele.
5. Se o pedido for alterado no ERP, ele volta na leitura (`desde`) com o vínculo novo. **Sempre sobrescrever** o vínculo
   pelo que veio na última leitura — inclusive `peca: null` (vínculo desfeito).

---

## 3. Exemplo

```json
{
  "pedido": "26125012", "servico": true, "tipoPedido": "SERVIÇO",
  "cliente": "INDUSTRIA E COMERCIO FLIP UNIFORMES LTDA",
  "identificador": "TURMA 3º ANO",
  "clienteRotulo": "INDUSTRIA E COMERCIO FLIP UNIFORMES LTDA - TURMA 3º ANO",
  "itens": [
    { "chave": "ITEM1", "item": 1, "descricao": "BORDADO DO LOGO NO PEITO", "quantidade": 300,
      "peca": { "grupo": "PECA1", "ordem": 1, "total": 2, "servicos": ["ITEM1", "ITEM2"], "anterior": null, "proximo": "ITEM2" } },
    { "chave": "ITEM2", "item": 2, "descricao": "SILK COSTAS 2 CORES", "quantidade": 300,
      "peca": { "grupo": "PECA1", "ordem": 2, "total": 2, "servicos": ["ITEM1", "ITEM2"], "anterior": "ITEM1", "proximo": null } },
    { "chave": "ITEM3", "item": 3, "descricao": "COSTURA DE FAIXA", "quantidade": 50, "peca": null }
  ]
}
```

*(valores ilustrativos; os demais campos continuam como no contrato v2 — `integracao-pcp-pedidos.md`)*

Leitura: ITEM1 começa já. ITEM2 só começa quando ITEM1 for concluído. ITEM3 é independente.
