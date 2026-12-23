# v1751 (23/12/2026) — histórico de NFs do KM e baixa de atrasados pela linha

- **Movimento fiscal › Histórico do KM** (só master): recebe o arquivo `.json.gz` com os XMLs do KM e guarda em `NfHistorico`, tabela à parte.
  - Só consulta: XML, PDF (DANFE gerado do XML, com marca CANCELADA), CC-e e motivo do cancelamento. Não cria nem liga conta e não entra em DRE, SPED, KPIs, pedidos ou estoque.
  - Só aceita NF-e autorizada, em produção, emitida pela Meridian ou contra ela. Nota que já está no Movimento fiscal não aparece duas vezes. Reenviar o arquivo não duplica.
  - Atalho de período **Tudo**.
- Os XMLs **não** ficam no repositório.
- **Cobrança (atrasados):** botão ✓ Baixar em cada linha; o Baixar de cima fica sempre ativo e avisa quando falta marcar a conta.
