# v1606 (14/12/2026) — Portal próprio de antecipação do cliente/grupo

- Cadastro do cliente e do grupo de clientes: chave **Portal próprio de antecipação?** → pede os juros % a.m. cobrados no portal
  (`Cliente.portalAntecipacaoTaxa`, `ClienteGrupo.portalAntecipacaoTaxa`; null = não tem portal).
- FPP: com o cliente (ou o grupo dele, ou o grupo escolhido na FPP) com portal, ligar **Op. título** usa a taxa do portal no lugar de
  banco/factoring (selo "Portal do cliente · x% a.m."); o PDF mostra "Op. título portal do cliente".
- Ordem: grupo escolhido na FPP → taxa do cliente → taxa do grupo do cliente.
- MARTMINAS: taxa calculada pelo extrato de antecipações (16 títulos, abr–dez/2026): desconto ÷ (valor × dias/30), ponderada pelo
  valor × prazo = **2,57% a.m.** (títulos pequenos saem mais caros: R$ 169,20 → 6%, R$ 549,90/888,30 → 3,2%).
