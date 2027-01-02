# A lateral que se arrasta

Nas duas caras, puxar a borda entre a lateral e a página muda a largura das duas. Quem nunca puxou vê a tela de sempre: nada no estilo muda até a primeira vez.

| No mínimo | De fábrica | No máximo |
|---|---|---|
| ![No mínimo](lateral/minima.png) | ![De fábrica](lateral/fabrica.png) | ![No máximo](lateral/maxima.png) |

| O quê | Como é |
|---|---|
| De fábrica | 228 px na cara de hoje; na nova, 254, e 228 na janela de até 1100 px |
| Mínimo | 200 px. Os nomes do menu se leem, menos o mais comprido, que termina em reticências |
| Máximo | 420 px, se a janela deixa: 391 (cara de hoje) e 417 (nova) na janela de 1264; 228 na de 1024 |
| Voltar | Dois cliques na borda, ou Enter com ela em foco |
| Pelo teclado | Tab até a borda; as setas andam 16 px, Home vai ao mínimo e End ao máximo |
| Para o leitor de tela | um `separator` chamado Largura da lateral, com o mínimo, o máximo e a largura de agora |

## As regras

- **A página nunca fica mais estreita do que já é hoje com o mesmo desenho.** Até 1100 px de janela as páginas têm o desenho estreito, e a menor é a da janela de 1024: 796 px. De 1101 em diante elas contam com mais espaço, e a menor é a de 1101. A conta é a `larguraMaxima`, em `casca/largura.ts`: um corte novo de `@media` na largura precisa entrar nela.
- **A janela pequena faz a lateral ceder, e a escolha fica.** O que se guarda é o que a pessoa soltou, nunca o que coube. Uma largura só, para as duas caras, em `larguraDaLateral` das escolhas deste computador. O que não for um número de 200 a 420 volta à de fábrica.
- **O terminal muda de tamanho uma vez, ao soltar.** Com a borda na mão, `Telas.segurarTamanho` faz cada ajuste esperar; a tecla presa vale como a borda na mão. Só a sessão à vista muda na hora; as outras se ajustam quando a pessoa abre cada uma, como já era ao mudar a janela.
- **Enquanto a pessoa puxa, o app não se redesenha:** a largura vai direto ao estilo da janela (`--lateral` e `--cn-menu`), e o React só a recebe ao soltar.
- **A borda não ocupa lugar na grade.** Ela flutua sobre a divisa: 6 px na cara de hoje e, na nova, o vão entre o menu e o cartão.

## Como se prova

`scripts/linux/lateral-app.mjs`, no app de verdade e nas duas caras, com uma CLI de mentira no meio de uma resposta de 160 linhas. O autoteste de geometria abre as treze páginas com a lateral no mínimo e no máximo, e o `autoteste-conferir.mjs` cobra a largura da página.
