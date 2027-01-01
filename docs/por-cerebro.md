# Por cérebro: a ajudante e a sessão que caiu

Duas escolhas da pessoa para cada cérebro, só com a cara nova ligada (Ajustes): se a sessão ajudante pergunta antes de abrir, e se a sessão que caiu volta sozinha. As duas nascem no lado mais conservador: pergunta, e espera.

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
