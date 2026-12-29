# v1806 (29/12/2026) — iFood: uma conta por recarga

- **Problema:** a segunda recarga do mês substituía o valor e o PIX da primeira (conta #666: 7.987,04 virou 1.307,86; conta #665, em novembro, 642,20 virou 6.401,81).
- A conta do mês (recorrência IFOOD) recebe só uma recarga. A seguinte vira conta separada (`IFOOD — RECARGA #9050 · NOME`), com valor, PIX/boleto e rateio próprios. Vale no Importar documento e no envio do RH.
- Recarga abaixo de 50% da previsão do mês é tratada como complementar, mesmo que chegue antes da principal. No Importar documento dá para trocar a conta.
- O mesmo número de recarga (relatório corrigido) atualiza a própria conta.
- Trava no servidor: conta com outra recarga não é sobrescrita; PIX já usado em outra conta é recusado antes de gravar.
- Com vários PIX no mesmo envio, casa pelo valor ou pelo número no nome do arquivo (`PIX 9050.txt`); na dúvida pede para colar.
- Dois `PIX_COPIA_E_COLA.txt` no mesmo envio não se substituem mais.
- Memória de cálculo e afins do iFood vão anexados na recarga, sem mexer no valor.
- Número de recarga com letras (`#964d`) passa a ser lido (saía `#?`).
- As contas antigas não são corrigidas sozinhas.

Regras em `lib/finRecargas.js`; testes: `cd app && node --test tests/recargas.test.mjs`.
