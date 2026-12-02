# v1303 (02/12/2026) — FPPs Dry: papel 1,36 camisa/m (rendimento real)

- `app/scripts/fixPapelDry.mjs` (uma vez, flag `AJUSTE|fpp-dry-papel-136-v1303`): nas FPPs 00382–00392, sublimação TOTAL passa de 1,53 para **1,36 pç/m** (papel 0,735294 m/peça).
- Base: 4 pedidos (CFSD BM, LENDAS FC, BEMAD, PCIE), mesma modelagem e malha. Adulto (sem CFSD): 54 camisas em 38,64 m = 0,716 m/camisa + gola (retângulo sublimado, 50 golas/m) 0,02 m = **0,736 m/camisa**.
- Rendimento: texturizado (4,12 m/kg) 5,60 camisas/kg · Sport Elastic (3,26 m/kg) 4,43 camisas/kg.
- Custo e breakeven gravados só atualizam ao abrir a FPP, clicar "usar" na sugestão e salvar.
