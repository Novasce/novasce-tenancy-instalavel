# Dentro da sessão, na cara nova

A sessão da frente no desenho novo: o que ela deixou para a pessoa, as falas sem as etapas no meio, e o jeito dela (pergunta antes ou segue sozinha). Só existe com a cara nova ligada; desligada, a tela é a de antes.

A sessão é a CLI de verdade num terminal, e o app nunca lê do disco o texto de uma conversa. As três coisas saem do que a CLI já desenhou e do que apareceu nas pastas.

![Só as falas](dentro-da-sessao/so-as-falas.png)

## Só as falas

- **Onde:** `separarFalas`, em `pacotes/sessoes/src/falas.ts`; a tela é `SoAsFalas`, em `bancada/dentro.tsx`.
- **Nada se perde:** cada linha do terminal cai num trecho, e só num. O teste junta os trechos de todas as telas dos casos, e de telas sorteadas, e cobra a tela inteira de volta.
- **Na dúvida é fala.** Uma etapa à vista só ocupa espaço; uma fala recolhida some de quem lê. O que o app não conhece aparece como está.
- **O pedido de permissão nunca se recolhe.**
- **O terminal continua por baixo, do mesmo tamanho:** trocar de vista não manda nada à CLI, nem o tamanho. Para escrever, volta-se a ele.
- **IA de tela cheia** (o buffer alternativo do terminal) só guarda a tela de agora, e a vista diz isso.

## O jeito

- **Quem sabe é a CLI.** O app lê a linha do modo no rodapé dela (`lerJeito`, em `pacotes/sessoes/src/jeito.ts`) e não guarda nada. Modo que ele não conhece aparece como desconhecido, nunca como Pergunta antes.
- **Só muda no clique da pessoa.** O app manda o Shift+Tab da própria CLI, uma vez, lê o rodapé e repete até o modo pedido aparecer. Se não confirma, para e diz em que jeito ela ficou.
- **Sem poder confirmar, nenhuma tecla sai.** Vale quando o rodapé não diz o jeito de partida e quando a sessão não mostra que pergunta antes, que é o que acontece com quem tem linha de status própria (`mostraQuandoPergunta`). A tela diz isso, e a troca fica no terminal dela.
- **Depois de cada tecla, o modo tem de estar escrito.** Com ele escrito, o clique em Pergunta antes não termina num modo mais solto do que o de partida: se o pedido não aparece, a volta segue até um que não seja. Se o modo some, a volta para ali, sem supor qual é, e o recado avisa que a sessão pode estar num modo que não pergunta. Se ele reaparece solto em até 30 segundos, sem a pessoa ter digitado, a volta se completa.
- **O que a tecla não alcança:** a CLI que calasse de vez bem num modo solto ficaria nele, com o aviso. Hoje ela escreve a marca em todos eles.
- **No meio da troca, o que a pessoa digita espera:** texto na caixa esconde o modo. Chega à CLI inteiro, logo depois.
- **O que o app não controla:** um aviso da própria CLI que entre na frente do modo no meio da volta. Aí ela para, e o recado diz em que modo ficou.
- **Segue sozinha é o `accept edits`:** muda arquivo da pasta sem perguntar, e o resto segue as regras dela. O app nunca procura os modos que não perguntam nada.
- **Só com a CLI parada e a caixa vazia:** num pedido de edição do Claude, a mesma tecla libera todas as edições. A tela se relê antes de cada tecla, também no clique.
- **Reabrir volta ao de fábrica da CLI:** nenhuma opção de permissão vai na linha de comando.
- Só no Claude. No ChatGPT e no Gemini não há uma tecla que troque e confirme no rodapé.

- **Como se prova:** `dentro.test.tsx` corre os ciclos de toda partida, com e sem linha de status, e cala o rodapé em cada tecla da volta; `scripts/linux/jeito-app.mjs` faz o mesmo no app de verdade, com 3, 4 e 5 modos, e mede o cartão de Quem espera com a cara nova desligada.

![Sem ler o jeito, nenhuma tecla](dentro-da-sessao/sem-ler-o-jeito.png)

## Desta sessão

`bancada/deixou.ts` compara com o que havia quando a sessão abriu (o campo `antes`, anotado só com a cara nova ligada):

| Grupo | De onde sai |
|---|---|
| Para mandar | pasta nova em `envios/a-enviar` |
| Para olhar | arquivo novo de abrir (página, PDF, imagem, planilha, documento, vídeo), solto no git ou já num commit |
| Para continuar depois | pasta nova em `continuar/`, a mesma conta da passagem ao fechar |
| Para juntar | commits fora da principal, na sessão em worktree |

Pode ter vindo de outra sessão aberta ao mesmo tempo, e a folha diz isso. Pasta sem git, pasta com arquivos demais e sessão aberta antes da cara nova: a folha diz que não dá para separar.
