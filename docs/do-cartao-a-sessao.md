# Do cartão nasce a sessão, e o Fechar o dia

Com a [cara nova](cara-nova.md) ligada, a parte **Do Quadro** do Agora mostra também os cartões da pessoa em Backlog e Fazendo. Começar abre a sessão e leva o cartão para Fazendo; quando a sessão termina, o app pergunta se ele vai para Feito. Desligada, nada disso aparece nem se lê.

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
