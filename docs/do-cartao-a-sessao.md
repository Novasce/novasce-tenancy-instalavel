# Do cartão nasce a sessão, e o Fechar o dia

Com a [cara nova](cara-nova.md) ligada, a parte **Do Quadro** do Agora mostra também os cartões da pessoa em Backlog e Fazendo. Começar abre a sessão e leva o cartão para Fazendo; quando a sessão termina, o app pergunta se ele vai para Feito. Desligada, nada disso aparece nem se lê.

![Os cartões da pessoa no Agora](do-cartao-a-sessao/do-quadro.png)

## Como funciona

- **Quais cartões.** Os da pessoa em Backlog e Fazendo, pela mesma rota da lista do Quadro. Aparecem até três, na ordem do prazo, e sempre os que têm sessão; o resto fica no Quadro. A leitura traz os 50 primeiros.
- **Começar** abre a sessão com o nome do cartão, na pasta das notas e na primeira IA instalada (Claude, ChatGPT, Gemini), e entrega o pedido pelo terminal, como o Para continuar. O pedido leva o título e o número do cartão, e diz à IA para não mudar o cartão de coluna.
- **O cartão vai para Fazendo** pelo caminho do responder: espera 10 segundos com Desfazer, lê de novo e grava uma vez. Desfazer não fecha a sessão. Cartão que já está em Fazendo só abre a sessão.
- **No fim, a pergunta.** Quando a sessão do cartão fecha, o app pergunta se ele vai para Feito: na página da sessão, na linha do cartão e no Fechar o dia. Sem resposta, o cartão fica. "Ainda não" encerra a pergunta. A IA terminar uma volta não é o fim, nem sair do app com a sessão aberta.
- **Cair não é terminar.** A sessão que para com erro, sem ninguém mandar encerrar, não pergunta: a linha diz que ela parou antes de terminar, o cartão segue em Fazendo, e Abrir a sessão leva até ela. Reaberta e encerrada, aí ela pergunta.
- **Quem.** Começa quem move cartão na linha dele; leva a Feito quem fecha cartões nela (`fechaEmFeito`). Quem não fecha lê que a entrega é na Review, pelo Tenancy web. A API confere de novo.
- **Dinheiro não.** Cartão que nasceu de fatura, proposta ou cobrança (`sourceKey`), ou que não diz de onde veio, só abre a web. Peça de conteúdo começa daqui, mas vai a Feito na web.
- **O elo entre a sessão e o cartão** fica só neste computador (`elos.ts`): identificadores, nunca texto. Se a sessão fecha antes de a IA receber o pedido, não há o que perguntar e o que esperava não sai.

![A pergunta, quando a sessão fecha](do-cartao-a-sessao/a-pergunta.png)

![Os cartões das sessões no Fechar o dia](do-cartao-a-sessao/fechar-o-dia.png)

## Como se prova

`CP-AGO-08` (quais cartões e quem pode) e `CP-AGO-09` (as duas gravações); `do-cartao.test.tsx`; os passos "do cartão" do autoteste; e o `scripts/linux/do-cartao-app.mjs`, no app de verdade: um dia inteiro sem abrir o Quadro.

## O levantamento, feito antes de construir

| O que o desenho pede | O que este app já tinha | Nesta fatia |
|---|---|---|
| Os cartões da pessoa no Agora | Só os que voltaram da Review e as entregas a aceitar | Entra: uma leitura a mais, `GET /tasks`, a mesma rota da lista do Quadro |
| Começar: a sessão nasce do cartão | A sessão nasce da folha Nova sessão ou de Para continuar, que já entregam o pedido à IA pelo terminal | Entra, pelo mesmo caminho |
| O cartão vai para Fazendo | `PATCH /tasks/:id/status`, no cartão aberto do Quadro, com a regra de quem move | Entra, com os 10 segundos e o Desfazer do responder |
| No fim, perguntar se vai para Feito | A mesma rota, só no Aceitar de uma entrega em Review, com a regra de quem fecha | Entra, só com a resposta da pessoa |
| Saber que a sessão terminou | O app sabe quando a IA acaba uma volta e quando a sessão fecha. Não sabe se o trabalho acabou | Pergunta quando a sessão fecha |
| Fechar o dia | Fecha as sessões que já deixaram a passagem, pede a passagem das paradas, não toca nas que trabalham e leva à web para gravar o fecho | Entra a pergunta do cartão de cada sessão fechada, e a hora do fecho, que o `GET /hoje/fecho` já traz |

**Fica fora, com o tamanho estimado**

| O quê | Por quê | Tamanho |
|---|---|---|
| Gravar o fecho do dia daqui | Há `POST /hoje/fecho`, mas hoje o dia se fecha na web, com o texto e os itens de cada papel | médio |
| Reabrir o dia | A API não tem rota | grande, começa na API |
| Levar à Review com prova, para quem não fecha em Feito | Há rota, mas o app não tem a tela da prova | médio |
| A web mostrar que há uma sessão no cartão | Não há onde gravar isso na API | grande, começa na API |
| Escolher a IA e a pasta no Começar | A folha Nova sessão já faz; o Começar é um clique só | pequeno |
