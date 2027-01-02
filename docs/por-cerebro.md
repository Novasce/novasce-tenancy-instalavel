# Por cérebro: a ajudante e a sessão que caiu

Duas escolhas da pessoa para cada cérebro, só com a cara nova ligada (Ajustes, aba A sua IA): se a sessão ajudante pergunta antes de abrir, e se a sessão que caiu volta sozinha. As duas nascem no lado mais conservador: pergunta, e espera.

![As duas escolhas nos Ajustes](por-cerebro/ajustes.png)

## Como funciona

| O quê | Onde |
|---|---|
| A regra: de que cérebro é uma pasta, e o que vale nele | `apps/tenancy/src/bancada/cerebros.ts`, e só lá |
| A volta da sessão que caiu | `bancada/caiu.ts`, chamada pelo `App.tsx` depois de `restaurar` |
| Quem estava aberta na hora da queda | A marca `aberta` na linha do banco das sessões (`linhaNoDisco`, em `bancada/banco.ts`) |
| A tela | `casca/PorCerebro.tsx`, na aba A sua IA dos [Ajustes](ajustes.md) |
| A escolha guardada | `porCerebro`, nas escolhas da pessoa neste computador, pela pasta de cada cérebro |

- **Sem escolha, o lado conservador.** Cérebro novo, pasta fora de todos, valor torto no disco, mão que não responde: pergunta, e espera. Só o que saiu do conservador fica gravado. Cérebro que muda de pasta volta a perguntar.
- **No Pessoal a ajudante sempre pergunta.** Quem decide é a regra na leitura, e não a tela: valor posto à mão no arquivo de ajuste não vale. O que fica dentro do Pessoal é do Pessoal, também por um atalho em `Espaços`.
- **A ajudante ainda não existe aqui.** A escolha fica guardada, e a tela diz isso. Quando ela existir, só abre passando por `ajudantePergunta`.
- **Cair é parar com a sessão aberta:** o app, o computador ou a mão. A que a pessoa encerrou, a CLI que ela fechou por dentro e a que fechou junto com o app não caíram. Mandar encerrar vale mesmo que o processo não saia nem à força: ela não volta sozinha.
- **Voltar é reabrir a última conversa da pasta** (`--continue`, `resume --last`). Costuma ser a mesma, mas quem usou a mesma IA ali por fora do app deixou outra, e o app não tem como saber: o recado diz que é a última da pasta e pede para conferir. Nada se escreve na CLI: o próximo pedido é da pessoa.
- **Na dúvida, a faixa de retomar.** Outra conversa da mesma IA na mesma pasta, CLI que não aceita retomar, mais de 7 dias ou um processo de antes ainda de pé: a sessão espera o clique.
- **Desligada a cara nova, nada disto existe:** a parte some dos Ajustes, a linha do banco é a de antes, e a escolha gravada não faz nada. Com as Sessões escondidas (modo avançado desligado), também nada volta sozinho.

## Como se prova

`apps/tenancy/test/por-cerebro.test.tsx` cobre a regra, a tela e cada caso em que a sessão espera. No app de verdade, no Linux, `scripts/linux/caiu-app.mjs` derruba o app com `kill -9` e reabre. O autoteste de geometria troca cada escolha na cara nova.

## O que o aplicativo já tinha

Lido no código da `main`, antes de construir.

| Peça | O que já existe | O que não existe |
|---|---|---|
| Os cérebros | O Pessoal (`arquivos.brain()`) e os espaços de trabalho (`arquivos.espacos()`), como as Notas e o Para continuar os usam | Uma lista única deles, e qualquer ajuste por cérebro |
| A ajudante (outra sessão, com um papel e uma tarefa) | Nada. O "ajudante" do código é o programa das mãos no Flatpak, outra coisa | O pedido, a sessão filha, o limite de três e o aviso à sessão mãe |
| A sessão que cai | Ao reabrir o app, Claude e ChatGPT fechados há menos de 7 dias oferecem "retomar onde parou", num clique | Saber se ela caiu ou se a pessoa a encerrou, e voltar sem o clique |
| A internet que cai | Quem percebe e tenta de novo é a própria CLI | O app não vê isso na sessão |

## O que fica de fora, com o tamanho estimado

| O quê | Por quê | Tamanho |
|---|---|---|
| A sessão ajudante inteira: o pedido, a sessão filha, o limite de três, a resposta à mãe | Não existe aqui, e a CLI não tem por onde pedir ao app | grande |
| Mandar a sessão que voltou seguir o trabalho, sem a pessoa escrever | Escreveria na CLI sozinha, e gastaria sem ninguém olhando | pequena, e pede decisão |
| Perceber que a internet caiu no meio da sessão | A CLI já tenta de novo; o app teria de ler isso na tela dela | média |
| O Gemini que cai | A CLI dele não tem, neste app, um retomar conhecido | pequena |
