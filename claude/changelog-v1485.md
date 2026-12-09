# v1485 — Comprovantes de boletos pagos do Bradesco (card obrigatório)

- Importação mensal: card novo **Bradesco · Comprovantes de boletos pagos** (relatório do Net Empresa, 1 comprovante por página). Reconhecido sozinho pelo texto.
- Ao processar, cada comprovante:
  - conta a pagar em aberto com confiança ALTA → **baixada** com a página do comprovante anexada (juros/multa explicados);
  - conta já baixada sem comprovante → só **anexa** a página; já tinha o comprovante → nada;
  - sem conta → **crítica em Contas a pagar** ("pagamentos dos comprovantes … sem conta a pagar").
- Crítica: selecionar e **Criar conta** abre a conta já preenchida (valor do título, vencimento do boleto, beneficiário pelo cadastro de fornecedores via CNPJ, conta-caixa pela última conta do mesmo CNPJ/nome ou pelo extrato) e, ao salvar, baixa com o comprovante. Também: "Baixar nesta" (conta parecida em aberto), "Dispensar" e "Reconferir".
- Extrato: lançamentos **PAGTO ELETRON COBRANCA** do Bradesco a identificar, de mesmo valor e data, recebem a conta-caixa da conta a pagar (refeito a cada processamento do mês).
- O PDF vai também para a guia Contabilidade (caixa nova "Comprovantes de boletos pagos").
- Correção: chave do comprovante usa o nº do documento ("| Documento: 0001905"); antes, comprovantes do mesmo relatório com mesma data e valor colidiam.
- Arquivos: `lib/finComprovantesMes.js`, `api/fin/comprovantes-banco`, `lib/fin.js`, `lib/finContab.js`, `app/contas.jsx`.
