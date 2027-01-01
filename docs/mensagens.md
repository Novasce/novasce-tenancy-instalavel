# As Mensagens

As Conversas da empresa dentro do app: a lista, a conversa aberta, o fio, escrever e responder. É a mesma conversa do Tenancy web: o que se escreve aqui aparece lá, e o que se lê aqui fica lido lá.

| Onde | O quê |
|---|---|
| `pacotes/mensagens` | Sem tela: ler a lista e a conversa, dividir o texto em pedaços, escrever, marcar como lida e a guarda do que não foi enviado. Casos `CP-MSG` |
| `pacotes/mensagens/src/ensaio.ts` | O servidor de mentira do ensaio e dos testes. O índice do pacote não o exporta |
| `apps/tenancy/src/mensagens` | A página, o estilo dela e a ligação com o disco. O estado mora no App: sair da página e voltar não perde a conversa aberta |

## Os pedidos

Só rotas que já existem na API. Nenhum leva o `X-Linha`: a lista é de tudo o que a pessoa alcança, com qualquer linha escolhida.

| Pedido | Quando |
|---|---|
| `GET /conversas` | Ao abrir a página, ao voltar à janela ou à rede, depois de escrever e a cada 60 s |
| `GET /conversas/:id/mensagens` | Ao abrir a conversa e a cada 10 s, a página inteira do fim: assim a edição e a que foi apagada aparecem. Com `antes`, o passado, 50 por vez; com `desde`, só para resolver uma dúvida |
| `GET /conversas/mensagens/:id/fio` | Com o fio aberto, sempre antes da conversa |
| `POST /conversas/:id/mensagens` | No clique em Enviar ou no Ctrl+Enter. Leva `clientKey`; `citaId` quando responde citando; `parentId` no fio |
| `POST /conversas/:id/lido` | Quando a pessoa viu, com `ate` |

Os relógios só leem com a janela à vista. Fora da página, nada se lê; na aba Envios da cara nova, que é a mesma página, só a lista. Enquanto uma leitura está no caminho, a volta do relógio e o clique esperam por ela, em vez de começar outra: senão a que demora mais de 10 s nunca apareceria. Começa outra só quando a de antes não serve: a pessoa abriu outro lugar, uma mensagem saiu no meio ou a rede voltou.

A resposta de um fio que também foi mandada ao canal aparece na conversa com o `parentId` da mãe. A API recusa abrir o fio por ela (400): o app abre pela mãe.

## Escrever

- **Um clique, um pedido.** Enquanto ele vai, a caixa não manda outro. Nada se repete sozinho.
- **A resposta não chegou** (rede, prazo, 5xx, a sessão trocou no meio): é dúvida. Aquela caixa trava, as outras não, e a leitura seguinte procura a mensagem entre as que entraram depois da última que estava na tela: da pessoa, com o mesmo texto e a mesma citação.
- **Quem segue digitando enquanto a mensagem vai** fica só com o que escreveu a mais: ao gravar, sai da caixa o começo que já foi (`envio.bruto`, o texto como estava na caixa). Se a pessoa mudou o que tinha mandado, nada se adivinha: fica tudo, com o aviso de que a mensagem já foi.
- **Mandar de novo o mesmo texto leva a mesma `clientKey`.** Se o primeiro pedido chegar atrasado, a API devolve a mensagem que já existe, e entra uma só. Mudou o texto ou a citação, a chave é outra.
- **O texto vai como a API grava:** ela tira o que fica entre `<` e `>` e os próprios sinais. A caixa avisa antes, e a procura da dúvida compara já sem eles.
- **Só dentro da empresa.** Tipo de conversa que o app não conhece vale como de fora: só se lê, nem o "lida" sai, e o caminho é a web. A arquivada e a de quem saiu do grupo também só se leem.

## Lida

A marca sai quando as três coisas valem: a página mostra a conversa, o fim dela está à vista e a janela tem o foco. Vai até a última mensagem que está na tela, nunca "até agora": a que chegou depois da leitura continua nova. A marca da API é uma só por conversa, e o fio cobre a conversa: com o fio aberto, mensagem nova por trás segura a marca até a pessoa voltar.

**Marcada como não lida na web:** o número volta, e a tela que já estava aberta aqui não o desfaz sozinha. Abrir a conversa de novo, com um clique na lista, marca como lida.

## O texto não enviado

- **Onde:** na pasta dos rascunhos das notas (`rascunhos/`, ver [notas.md](notas.md)), no arquivo `mensagens.rascunho`: uma linha por caixa, com o id de quem escreveu, o da conversa e o do fio. No Linux, só o usuário lê. Sem cifra, e nunca vai a log nem a mensagem de erro.
- **Quando:** 200 ms depois da tecla, antes de cada envio e ao sair do app, que espera o disco. Se o disco recusar, o app diz o que se perde e a pessoa escolhe.
- **O app fechou com a mensagem indo:** no disco ela é dúvida desde o clique, mesmo que a pessoa siga digitando. Volta como dúvida, e só a leitura libera a caixa.
- **Some** quando a mensagem grava, quando a pessoa apaga o texto ou quando ela sai da conta. Sessão vencida guarda. O texto de uma pessoa nunca aparece para outra.
- As Notas não veem este arquivo (`soDasNotas`), e as Mensagens não veem os delas.

## O texto de uma mensagem é de qualquer origem

Entra na tela só como texto do React. Só `https`, sem usuário antes do host, vira link, e o que se vê é o endereço inteiro: `[banco](https://…)` aparece como foi escrito. Clicar abre o navegador. O endereço do anexo é assinado e vence em minutos: só abre no clique e nunca aparece na tela. Nada daqui vai para uma sessão nem para uma IA.

## Armadilhas

- **O efeito do filho corre antes do efeito do pai:** a página lê no `useEffect` dela, e quem diz à fonte quem está na conta (no App) precisa ser `useLayoutEffect`; com `useEffect`, a conta que só se confirma quando a rede volta deixa a página vazia.
- **A pasta `rascunhos/` tem dois donos,** as Notas e as Mensagens (`mensagens.rascunho`): cada um filtra o seu (`mensagens/guarda.ts`). Quem lê tudo sem filtrar põe de lado o arquivo do outro como ilegível.
- **O CSS de página perde para o `estilo.css`,** que o `main.tsx` importa depois do App: regra que muda o que `.pagina` já define precisa das duas classes (`.pagina.mensagens`).

## Provas

- `npm test -w pacotes/mensagens` (os casos e as ordens sorteadas, com a rede caindo e o app fechando no meio) e `test/mensagens.test.tsx`.
- No app de verdade, com a rede do Rust e o disco: `scripts/linux/mensagens-app.mjs`. A resposta que se perde, o app morto com a mensagem indo, o texto que volta, o texto hostil e o 403.
- Mexeu na tela: o autoteste de geometria tem as ações `mensagens:`.

## O que falta

Mencionar alguém com a lista de nomes (o `@Nome` digitado à mão não avisa ninguém), mandar anexo, editar, apagar, fixar, encaminhar, marcar como não lida, silenciar, começar uma direta ou um grupo, a presença ("escrevendo" e quem está com o Tenancy aberto), as ações dos avisos automáticos, a procura no texto e o aviso do sistema quando chega mensagem. Tudo isso continua no Tenancy web.
