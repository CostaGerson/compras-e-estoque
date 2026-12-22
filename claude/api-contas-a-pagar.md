# API do contas a pagar (agente externo, ex.: Muse) — v1739

- **Base:** `https://erp.meridianpro.com.br/api/financeiro` · **Autenticação:** cabeçalho `x-api-key` com token próprio `pag_…`.
- **Token:** Dados → Integrações → Contas a pagar. Gerar pede a senha do ERP; o token aparece uma vez; o banco guarda só o hash. Age em nome de quem gerou, que precisa ter acesso ao financeiro.
- **Permissões da chave** (desmarcadas por padrão): *lançar e alterar* (criar, alterar, anexar, rejeitar comprovante) e *dar baixa* (baixar, confirmar comprovante). Ler está sempre incluído. **Não existe exclusão pela API.**
- **Autoria:** "IGOR COSTA (API · nome da chave)" na conta e registro em `PagarApiLog`.
- Toda escrita devolve `conta` completa. Campo desconhecido não quebra: volta em `avisos`.

## Endpoints

| Método | Caminho | Permissão |
|---|---|---|
| GET | `/contas-pagar?empresa&status&fornecedor&documento&vencimento_de&vencimento_ate&pedido&previsao&pagina&por_pagina` | ler |
| GET | `/contas-pagar/{id}` | ler |
| POST | `/contas-pagar` | lançar e alterar |
| PATCH | `/contas-pagar/{id}` | lançar e alterar |
| POST | `/contas-pagar/{id}/baixar` | dar baixa |
| GET / POST | `/contas-pagar/{id}/anexos` | ler / lançar e alterar |
| GET | `/contas-pagar/{id}/anexos/{anexo_id}` (o arquivo) | ler |
| GET | `/comprovantes-pendentes` | ler |
| POST | `/comprovantes-pendentes/{id}/confirmar` | dar baixa |
| POST | `/comprovantes-pendentes/{id}/rejeitar` | lançar e alterar |
| GET | `/contas-caixa?busca=` | ler |
| GET | `/pedidos/{numero}` | ler |

`status`: aberta (inclui vencidas), vencida, paga, cancelada, todas (padrão; sem as canceladas).

## Formato da conta

```json
{ "id": 4711, "empresa": "MERIDIAN", "titulo": "FRETE PEDIDO 26115015", "fornecedor": { "nome": "TRANSPORTADORA X", "documento": null },
  "valor": 350.5, "vencimento": "2027-01-05", "competencia": "2027-01", "status": "aberta", "previsao": false,
  "recorrente": false, "conta_da_semana": false, "protestada": false, "forma_pagamento": "pix", "chave_pix": null, "documento": null,
  "rateio": [{ "conta_caixa": "2111320", "nome": "FRETEBRAS", "percentual": 100 }],
  "pedidos_vinculados": [{ "numero": "26115015", "cliente": "VGR", "valor": 350.5, "percentual": 100 }],
  "observacao": null, "critica": null, "anexos": [{ "id": 9, "nome": "fatura.pdf", "tipo": "fatura", "mime": "application/pdf", "tamanho": 1000, "url": "/api/financeiro/contas-pagar/4711/anexos/9" }],
  "pagamento": null, "criado_por": "IGOR COSTA (API · Contas a pagar — Muse Igor)", "criado_em": "…", "atualizado_por": null, "atualizado_em": "…" }
```

## Exemplos

Criar:
```json
{ "client_request_id": "frete-26115015-1", "titulo": "Frete pedido 26115015", "fornecedor_nome": "Transportadora X", "valor": 350.5, "vencimento": "2027-01-05",
  "forma_pagamento": "pix", "chave_pix": "11999998888", "tipo_chave_pix": "telefone",
  "rateio": [{ "conta_caixa": "2111320", "percentual": 100 }], "pedidos": [{ "numero": "26115015", "percentual": 100 }] }
```
Previsão → fatura: `PATCH { "valor": 512.33, "vencimento": "2027-01-10", "documento": "FAT-123", "previsao": false }`
Baixar com multa: `POST …/baixar { "data_pagamento": "2026-12-22", "valor_pago": 520.33, "multa": 8, "forma_pagamento": "pix", "conta_bancaria": "Bradesco" }` (conta de 512,33)
Anexar: JSON `{ "nome", "tipo": "fatura|comprovante|outro", "conteudo_base64" }` ou multipart com `arquivo` e `tipo`. PDF, JPG, PNG, WEBP ou HEIC até 15 MB.

## Erros

400 campo inválido · 401 token · 403 sem permissão · 404 conta, pedido ou comprovante inexistente · 409 conflito (duplicada, já paga, em andamento, troca de PIX) · 413 arquivo grande. Corpo: `{ "error": "mensagem" }`, às vezes com `opcoes`, `conta_existente`, `valor_devido` ou `chave_cadastrada`.

## Armadilhas

1. **Procure antes de lançar:** `GET ?fornecedor=…&vencimento_de=…&vencimento_ate=…`. Se já existe previsão, use PATCH.
2. **Rateio é obrigatório** ao criar. Sem ele: 400. Pergunte ao usuário; não chute a conta-caixa.
3. **Duplicidade:** mesmo fornecedor com mesmo valor e vencimento (ou mesmo documento e valor) → 409 com `conta_existente`. Só com autorização do usuário: `permitir_duplicada: true`.
4. **Troca de PIX:** chave diferente da cadastrada → 409. Confirme com o usuário fora do documento recebido e envie `confirmar_troca_pix: true`. A chave nova passa a ser a do fornecedor.
5. **Sem baixa parcial:** `valor_pago` tem de ser valor + multa + juros − desconto.
6. **Conta paga** só aceita `observacao` e anexos. Desfazer a baixa é pela tela.
7. **Recorrente:** mudar o vencimento para outro mês mantém a competência (o mês não é recriado). O PATCH vale só para aquele mês; a Matriz não muda.
8. **Conta da semana** (`conta_da_semana: true`, freelancers e terceirizados): valor e baixa são por pessoa, na tela ou pelo comprovante pendente (`alvo` "I:…").
9. **NORT:** a baixa exige `pago_por`: `meridian` (vira empréstimo à NORT) ou `nort`.
10. **Confirmar comprovante** pode enviar o comprovante ao favorecido pelo WhatsApp da empresa, igual à tela. Se a conta já está paga, só anexa.
11. `recalcular_frete` e `recalcular_comissao` são aceitos e ignorados (com aviso): a tela também não recalcula.
12. `valor` é número com ponto (1250.5), não texto. `observacao` no PATCH substitui a anterior.
13. **Guias de tributos e honorários da contabilidade** já entram pela rotina do Onvio: consulte antes para não alterar em duplicidade.

Arquivos: `lib/pagarApi.js` (traduz; as regras são das rotas da tela `api/fin/titulos`), `api/financeiro/**`, tela em `app/integracaoAgenda.jsx`. Modelos: `PagarApiToken`, `PagarApiLog`, `PagarApiPedido`.
