# PCP × NORT — acompanhamento do DTF e da sublimação

> **Para quem é:** o PCP do Maycon e quem for mexer nele.
> **Estado:** ERP v1239 (30/11/2026). Do lado do ERP e do sistema da NORT já está no ar. Nada muda no que o PCP lê hoje: os campos novos vêm **a mais**.

---

## 1. Como funciona

1. O pedido é lançado no ERP, por qualquer canal: Meridian, Pedido NORT, frente de caixa da loja ou Loja Way.
2. Cada item com **DTF** ou **sublimação** vira uma **demanda** que o sistema de produção da NORT (o do Gerson, `producao.nortsports.com.br`) lê a cada 1 minuto. Ela vira um pedido de produção lá, com número `PED-AAAAMMDD-NNN`.
3. A cada etapa marcada lá, o sistema da NORT **avisa o ERP**, que repassa ao PCP.

```
ERP (pedido) ──demanda──▶ NORT produção ──status + etapas──▶ ERP ──▶ PCP (Maycon)
```

O PCP **só lê**: quem muda o status é a NORT. O item continua na etapa DTF ou sublimação do PCP, e o PCP mostra o andamento informado pela NORT.

---

## 2. Os status

| `status` | `statusTexto` | O que significa para o PCP |
|---|---|---|
| `NOVA` | AGUARDANDO A NORT RECEBER | O ERP criou a demanda, mas a NORT ainda não leu. Normal por até 1 a 2 minutos. Se passar disso, a integração parou. |
| `RECEBIDA` | RECEBIDA NA NORT | O pedido já existe na produção da NORT; `refNort` traz o número dele lá. |
| `EM_PRODUCAO` | EM PRODUÇÃO NA NORT | Pelo menos uma etapa foi feita. O detalhe está em `obs`. |
| `PRONTA` | PRONTA NA NORT | Todas as etapas foram feitas: a personalização está pronta. **Pode programar o passo seguinte** (costura/expedição). |
| `ENTREGUE` | ENTREGUE PELA NORT | A NORT deu baixa e devolveu as peças para a fábrica ou para o cliente. |
| `PROBLEMA` | PROBLEMA NA NORT | Algo impede a produção, como arte faltando ou peça errada. O motivo está em `obs`, e o ERP já mandou mensagem para a gestão e para os usuários do setor PCP. |
| `CANCELADA` | CANCELADA | O pedido foi cancelado no ERP, ou o item deixou de ter DTF/sublimação. Não programar. |

**Etapas em `obs`** (enquanto `RECEBIDA`, `EM_PRODUCAO` ou `PRONTA`):
- DTF: `DTF impresso pendente` → `DTF impresso ✓`
- Sublimação: `Impressão ✓ · Calandra ✓ · Laser pendente`

---

## 3. Onde os dados chegam

O token é o mesmo de hoje: cabeçalho `X-Api-Key`, de Compras › Levantamento › Integração PCP. Endereço base: `https://erp.meridianpro.com.br`.

### 3.1 No que o PCP já lê: `GET /api/ext/compras`

Cada item com DTF ou sublimação traz o campo `personalizacao`, com um elemento por método. Um item pode ter DTF **e** sublimação.
- Vale para os itens liberados (`pedidos[].itens[]`).
- A partir da v1239, vale também para os itens ainda em compras (`emCompras[].itens[]`), para o PCP já ver a NORT andando antes da malha chegar.

```json
"personalizacao": [{
  "metodo": "DTF", "etapa": "DTF", "sistema": "NORT",
  "status": "EM_PRODUCAO", "statusTexto": "EM PRODUÇÃO NA NORT",
  "statusEm": "2026-11-30T19:40:00.000Z",
  "obs": "DTF impresso ✓",
  "por": "SISTEMA NORT",
  "refNort": "PED-20261130-002",
  "versao": 1,
  "atualizadoEm": "2026-11-30T19:40:02.000Z",
  "historico": [
    { "em": "2026-11-30T19:15:10.000Z", "por": "SISTEMA NORT", "txt": "RECEBIDA · DTF impresso pendente" },
    { "em": "2026-11-30T19:40:00.000Z", "por": "SISTEMA NORT", "txt": "EM_PRODUCAO · DTF impresso ✓" }
  ]
}]
```

- **Leitura com `?desde=`:** a partir da v1239, o pedido também volta quando **só a personalização mudou** na NORT. Basta continuar a leitura periódica de hoje para o status se manter atualizado.
- O item é identificado pelo campo `item` (posição no pedido: 1, 2…), o mesmo que já aparece em `arquivos`.

### 3.2 Leitura própria (opcional): `GET /api/ext/pcp/personalizacao`

Uma lista só com a personalização, inclusive de pedidos que ainda não foram liberados para o PCP. Serve para um painel "DTF/Sublimação na NORT".

| Parâmetro | Uso |
|---|---|
| `desde` | ISO 8601: o que mudou desde essa hora, em qualquer status. |
| `pedido` | Só um pedido (todas as demandas dele). |
| `status` | Lista separada por vírgula, por exemplo `PROBLEMA` ou `PRONTA,ENTREGUE`. |
| *(nenhum)* | Todas as **abertas** (sem ENTREGUE e CANCELADA). |

```json
{
  "ok": true, "versao": 1, "geradoEm": "2026-11-30T19:41:00.000Z", "total": 1,
  "itens": [{
    "id": 52, "chave": "26115060|1|DTF", "pedido": "26115060", "item": 1, "canal": "NORT",
    "descricao": "CAMISETA NATAL FAMILIA LT MARFIM", "quantidade": 12, "entrega": "2026-12-10",
    "aplicacoes": [{ "local": "PEITO_E", "larguraCm": 8, "alturaCm": 6, "cores": 1, "obs": "NATAL LT" }],
    "metodo": "DTF", "etapa": "DTF", "sistema": "NORT",
    "status": "RECEBIDA", "statusTexto": "RECEBIDA NA NORT", "statusEm": "2026-11-30T19:15:10.000Z",
    "obs": "DTF impresso pendente", "por": "SISTEMA NORT", "refNort": "PED-20261130-002",
    "versao": 1, "atualizadoEm": "2026-11-30T19:15:11.000Z", "historico": [ … ]
  }]
}
```

**Leitura recomendada:** a cada 1 a 2 minutos, com `desde = geradoEm da leitura anterior − 5 min`. Atualize pelo campo `chave`, que é único e não muda. Uma vez por dia, leia sem `desde` para acertar a lista de abertas.

---

## 4. O que o PCP deve fazer com isso

1. **Mostrar no item** o `statusTexto` e o `obs`, por exemplo um selo "NORT: Em produção · Impressão ✓ · Calandra pendente".
2. **Liberar o passo seguinte** só quando o status for `PRONTA` ou `ENTREGUE`.
3. **`PROBLEMA`:** destacar em vermelho com o `obs`. Quem resolve é o comercial ou a NORT. Quando a NORT voltar a andar, o status muda sozinho.
4. **`CANCELADA`:** tirar da programação de DTF/sublimação.
5. **`versao` subiu:** o pedido mudou no ERP (grade, arte, personalização ou prazo). A NORT recebe a mudança sozinha e comenta no pedido dela. Vale reler o pedido.
6. **`NOVA` por mais de 10 minutos:** a NORT não está lendo. Avisar a TI (Igor/Gerson).

---

## 5. Teste rápido (curl)

```bash
curl -H "X-Api-Key: $TOKEN_PCP" "https://erp.meridianpro.com.br/api/ext/pcp/personalizacao"
curl -H "X-Api-Key: $TOKEN_PCP" "https://erp.meridianpro.com.br/api/ext/pcp/personalizacao?pedido=26115060"
curl -H "X-Api-Key: $TOKEN_PCP" "https://erp.meridianpro.com.br/api/ext/compras?pedido=26115060"
```

Documento da outra ponta (ERP ↔ NORT): `claude/integracao-dtf-sublimacao.md`.
