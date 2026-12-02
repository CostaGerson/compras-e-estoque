# v1304 — FPP alterada × compras

- **Levantamento** (já existia, v525/v526): ao salvar a FPP, as demandas dos itens ainda em LEVANTAMENTO são refeitas pela FPP atual (fornecedor, cor, código, consumo, preço), herdando equiparação e dispensa; a tela do levantamento também refaz a cada 20 s.
- **Já em PIC / cotação / OC** (status PIC ou OC): o documento **não muda**. Se a demanda calculada pela FPP nova for diferente da gravada, o item do PIC recebe `info.alertasFpp` e aparece a crítica vermelha **"⚠ FPP referência nº X foi atualizada em dd/mm — verificar"** no PIC, na cotação e na OC, com o pedido de origem e o botão **verificado** (guarda o visto em `info.alertasFppVistos`).
- `alertarFppAlterada` / `vistoAlertaFpp` em `lib/compras.js`; `POST /api/compras/alerta-fpp`; chamada no `PATCH /api/fpp/[id]`.
