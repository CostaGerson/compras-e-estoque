# v1629 — NF única dos pedidos do portal (Loja Way)

- Portal Loja Way (acesso interno, Gestão › S): botão **Emitir NF dos pedidos** na lista. Escolhe os pedidos (padrão: os da lista, sem cancelado/em aberto) e abre o editor de NF-e.
- Uma NF-e da Meridian para o cliente do portal: uma linha por item de cada pedido ("… - PEDIDO WAY 0012"), pelo CMV do portal (FPP × peças + custos adicionais rateados). Unitário com 4 casas fecha o centavo de cada linha.
- Destinatário = cadastro do cliente do portal; natureza VENDA; pagamento PIX (tPag 17).
- Contas a receber: se os pedidos já têm contas na Meridian (PED|nº|…), a NF entra no movimento fiscal sem criar contas; senão, cria uma conta à vista.
- Guarda os pedidos em `NfeEmissao.dados.portal` (origem PORTAL) e avisa se algum pedido já está numa NF autorizada. Não muda o status dos pedidos.
- Arquivos: `lib/nfePortal.js`, `api/tributario` (nfePortal, emitirPortal), `nfePedido.jsx` (prop `portal`), `portalCliente.jsx`.
