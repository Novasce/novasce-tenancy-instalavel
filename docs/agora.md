# O Agora: ler e responder

O Agora lê o que espera a pessoa e deixa responder, com um toque, o que já tem caminho pronto na API. A leitura é `pacotes/agora/src/leitura.ts` e só faz GET; a resposta é `pacotes/agora/src/responder.ts`, o único lugar do pacote que grava. Vale nas duas caras.

![Responder na lista do Agora](agora/responder.png)

## O que se responde daqui

| Tipo | O que o Agora lê | Como responde | Dá para voltar atrás na API? | Daqui |
|---|---|---|---|---|
| Folga | `GET /absences/pending` | `PATCH /absences/:id/decide` | não: decidida, não volta a esperar | Aprovar, Recusar |
| Enquete | `GET /team-polls` e `GET /team-polls/:id` | `PUT /team-polls/:id/answer` | não: a resposta se troca, mas não se apaga | as opções, quando a enquete inteira cabe na linha |
| Entrega na Review | `GET /tasks?status=REVIEW` | `PATCH /tasks/:id/status` | só em parte: voltar à Review apaga a prova de quem entregou | Aceitar |
| Peça de conteúdo | vem junto dos cartões | ainda não há rota própria de aprovar | não há | abre na web |
| Sugestão de mudança numa nota | nada | não há rota | não há | fora |
| Pagamento e cobrança | `GET /hoje/fecho` | nunca pelo aplicativo | não se aplica | abre na web |

## As regras

- **A resposta espera 10 segundos antes de sair, e o Desfazer é não mandar.** Como a API não desfaz nenhuma delas de verdade, um Desfazer depois de gravar mentiria. Depois de sair, muda-se na web.
- **Antes de gravar, o app lê de novo.** Só grava se ainda está como a pessoa viu: o pedido espera, com as mesmas datas; a enquete está aberta e sem resposta dela; a entrega é a mesma, na Review.
- **Um toque grava no máximo uma vez, e nada se repete sozinho.** Volta que não chega vira dúvida: o item fica, só com Ler de novo.
- **Nada sai da lista sem o servidor confirmar.** Enquanto a resposta espera, o item conta, na tela e no número ao lado de Agora. O que não foi aparece na linha e no aviso do pé, com o nome do que era.
- **Trocar de página não cancela.** Sair da conta cancela e avisa. Fechar o app manda na hora o que esperava; se o Tenancy não confirmar, a janela fica.
- **Pagamento e cobrança nunca se confirmam aqui.** `caminhoDe` é a lista fechada do que sai. Cartão que nasceu de um fato do sistema (`sourceKey`: fatura vencida, proposta a cobrar) não se aceita daqui, nem o que a API não disser de onde veio. O `dinheiro.test.ts` cobra os dois lados.
- **Quem aceita entrega** é quem a API diz (`fechaEmFeito` do `/auth/me`): todas, ou só as linhas em que a pessoa é ADMIN. Mover entre colunas segue outra regra, a do `CP-PAP-06`.
- **O tipo da ausência só aparece quando não é de saúde** (folga, férias, provas); o motivo, nunca: a tela fica à vista de quem passa.
- **"Nada espera você" só quando tudo respondeu,** agora com a folga e a enquete na conta. O dinheiro da semana (`GET /finance/semanas`) só é pedido para ADMIN ou FINANCEIRO da Casa.
- **O endereço do web** é o da configuração (`TENANCY_WEB`, ou `web` no mesmo `tenancy.json`, ou o que o pacote trouxer). Sem ele, os botões que abrem a web ficam apagados, e os de responder seguem.

Uma por vez continua abrindo a tela que resolve: responder com um toque é só na lista.

## Tipo novo

Entra em `Resposta` e em `caminhoDe`, com o que se lê antes e quando ainda vale, em `RESPONDE_DAQUI` (`agora.ts`), em `FONTE_DA_RESPOSTA` (`leitura.ts`), com cena no `CP-AGO-07` e, na lista, no `CP-AGO-06`.

## Como se prova

`CP-AGO-06` (o que se responde) e `CP-AGO-07` (a espera, a gravação e a dúvida); `responder.test.tsx`, nas duas caras; o autoteste mede cada linha a cada passo; e o `scripts/linux/responder-app.mjs`, no app de verdade, confere que quem lê o mesmo servidor já vê a resposta.
