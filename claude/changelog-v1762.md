# v1762 (24/12/2026) — PIX e telefone dos cadastros valem na hora no contas a pagar

- **Regra única de chave** (`lib/pixChave.js`): CPF/CNPJ com dígito verificador, celular/fixo com DDD, e-mail, aleatória. Chave nova inválida não salva; a que já estava inválida aparece em vermelho e perde o botão "Copiar PIX".
- **Telefone sem erro:** quem já estava sem PIX ou sem endereço pode salvar os outros campos (antes o PIX obrigatório travava tudo e levou a chaves inventadas).
- **Troca nos dois sentidos** (`lib/pixSync.js`): cadastro (freelancer, terceirizado, fornecedor, vendedor, ficha do RH) → contas em aberto; e lançamento da semana, com a confirmação → cadastro e demais lançamentos. Pago, boleto, copia e cola e já enviado ao banco não mudam. Conferência geral ao subir e de hora em hora.
- **Cadastro repetido:** aviso ao cadastrar e opção **Juntar** na edição.
- A conta da semana recarrega ao voltar para a aba.
