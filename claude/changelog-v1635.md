# v1635 — NF da Loja Way: cadastro e preço

- Cadastro da Loja Way (cliente do portal) atualizado uma vez ao subir o servidor (`lib/fixV1635.js`, FinConfig `FIX|V1635|CADASTRO_WAY`):
  66.277.010 GABRIEL TAKASHI LACERDA NUNES HORI · LOJA WAY · CNPJ 66.277.010/0001-87 · IE 159.279.058.115 · Rua do Comércio, 144, Casa,
  Jardim dos Olivas, Guarulhos/SP, CEP 07263-560 · lojaway.br@gmail.com · (11) 97709-5293. Se o CNPJ já estiver em outro cliente, não troca o CNPJ (log).
- NF dos pedidos do portal sai pelo valor da FPP × peças, sem os custos adicionais do portal (Way: R$ 34,64 por peça, 226 peças = R$ 7.828,64). A janela de escolha mostra os adicionais como "fora da NF".
