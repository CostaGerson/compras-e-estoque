# v1437 — Multipag Bradesco: salários em conta-salário

- **Cadastro do funcionário (RH › ficha)**: bloco "Conta-salário Bradesco" (agência, conta, dígito) para quem é da Meridian — `dados.csAgencia / csConta / csDigito`.
- **Transmissão de arquivos** reconhece dois arquivos novos (destino "Multipag Bradesco · salários"):
  - **PDF do lote** ("Comprovante de inclusão de pagamento Multipag"): separa o comprovante de cada funcionário num PDF próprio
    (uma página, mesmo quando passa de uma página para outra), acha a conta a pagar dele (lançamento por pessoa da folha /
    adiantamento / 13º, ou conta avulsa com o nome) e **baixa na data do débito** com o comprovante anexado.
  - **Retorno CNAB 240** (.RET, segmentos A/B/Z): anexa o retorno na conta de cada funcionário e marca o **retorno do banco**
    (00 = pago · BD = agendado · demais = rejeitado com o motivo e a autenticação). Pagamento efetivado que ainda não estava baixado é baixado.
- Funcionário achado pela **conta-salário do cadastro** ou pelo **nome** (o retorno corta o nome em 30 letras); o valor tem de bater —
  valor diferente ou sem conta fica listado e não é baixado. Mesmo comprovante/retorno não entra duas vezes (hash).
- Conta da semana/folha: cada pessoa mostra os anexos dela e a etiqueta MULTIPAG · AGUARDANDO RETORNO / RETORNO OK / REJEITADO.
  Lista de contas: marca "M" (laranja aguardando, verde ok, vermelho rejeitado).
- Schema: `FinSemanaItem.pgtoBanco`, `FinTitulo.pgtoBanco` (Json) e `FinTituloAnexo.semanaItemId`.
- Arquivos: `lib/finMultipag.js`, `api/fin/multipag`, `app/multipag.jsx`.
