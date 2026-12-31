# O Agora: ler e responder

O Agora lê o que espera a pessoa e deixa responder, com um toque, o que já tem caminho pronto na API. O código da leitura é `pacotes/agora/src/leitura.ts`; o da resposta, `pacotes/agora/src/responder.ts`, o único lugar do pacote que grava.

## O que se responde daqui

| Tipo | O que o Agora lê | Como responde | Dá para voltar atrás na API? | Daqui |
|---|---|---|---|---|
| Folga | `GET /absences/pending` | `PATCH /absences/:id/decide` | não: decidida, não volta a esperar | Aprovar, Recusar |
| Enquete | `GET /team-polls` e `GET /team-polls/:id` | `PUT /team-polls/:id/answer` | não: a resposta se troca, mas não se apaga | as opções, quando cabem na linha |
| Cartão na Review | `GET /tasks?status=REVIEW` | `PATCH /tasks/:id/status` | só em parte: voltar à Review apaga a prova de quem entregou | Aceitar |
| Peça do Marketing | vem junto dos cartões | ainda não há rota própria de aprovar | não há | abre na web |
| Sugestão de mudança numa nota | nada | não há rota | não há | fora |
| Pagamento e cobrança | `GET /hoje/fecho` | nunca pelo aplicativo | não se aplica | abre na web |
