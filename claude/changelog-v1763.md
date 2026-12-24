# v1763 (24/12/2026) — Comprovantes no WhatsApp: telefone sempre do cadastro

- A fila guardava o número da tentativa que deu erro e ignorava o cadastro corrigido. Agora, enquanto o comprovante não foi enviado, vale o telefone do cadastro; se ele mudou, o erro antigo some e volta para "A ENVIAR".
- Telefone digitado na tela é salvo no cadastro ao sair do campo (ou Enter), sem precisar enviar (`acao: "telefone"` em `/api/fin/whats`).
- Tela aberta com número antigo não o devolve mais ao cadastro ao enviar; ela recarrega ao voltar para a aba.
