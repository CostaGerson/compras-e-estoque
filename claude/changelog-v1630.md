# v1630 — NF para o cliente do portal sai da tela fiscal da Meridian

- O fluxo da v1629 saiu do Portal Loja Way e foi para **Dados › Tributário › NF-e emitidas pelo ERP** (empresa MERIDIAN): botão **NF para cliente do portal (Loja Way)**.
- Janela de escolha: cliente do portal (Way primeiro), pedidos com data, nº do portal, PV Meridian, cliente final, peças, CMV (com adicionais) e a NF em que o pedido já entrou. Já vêm marcados os que ainda não têm NF. "Montar a NF-e" abre o editor de NF-e (emitente Meridian, destinatário o cliente do portal).
- Portal Loja Way volta a ser como antes (sem botão de NF).
- `GET /api/tributario?acao=pedidosPortal[&cliente=]` → `clientesEPedidosPortal` em `lib/nfePortal.js`.
