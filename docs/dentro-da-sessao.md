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
- **Só muda no clique da pessoa.** O app manda o Shift+Tab da própria CLI, lê o rodapé depois de cada tecla e para no modo pedido. O que fazer a cada leitura é `passoDoJeito`, sem tela nem relógio.
- **Sem reconhecer o modo no rodapé, nenhuma tecla.** É o caso de quem tem linha de status própria e está no modo que pergunta: a CLI não escreve modo nenhum. O recado diz como trocar no terminal.
- **Nunca termina mais solta do que estava.** Se o modo pedido não aparece, a volta se fecha no de partida. Se a sessão fica ocupada no meio, num modo mais solto, o app avisa, espera sem apertar nada e continua quando ela para.
- **Se o rodapé deixa de dizer o modo no meio da troca,** o app para no primeiro que voltar a aparecer e não for mais solto que o de partida. Se nenhum volta, para pela ordem da CLI (`AS_CEGAS`): a partir de Pergunta antes ou Segue sozinha, em Só planeja; a partir dos modos do fim do ciclo, no máximo em Segue sozinha. O recado diz até onde ela pode ter ido.
- **O limite disso:** quem partiu de Só planeja e perdeu o rodapé de vez pode ficar em Segue sozinha, nunca além. E a conta supõe a ordem de hoje da CLI, um ciclo de três a seis modos e que ela leu cada tecla: sem rodapé não há como conferir.
- **Segue sozinha é o `accept edits`:** muda arquivo da pasta sem perguntar, e o resto segue as regras dela. O app nunca procura os modos que não perguntam nada.
- **Só com a CLI parada e a caixa vazia:** num pedido de edição do Claude, a mesma tecla libera todas as edições. A tela se relê antes de cada tecla, também no clique.
- **Reabrir volta ao de fábrica da CLI:** nenhuma opção de permissão vai na linha de comando.
- Só no Claude. No ChatGPT e no Gemini não há uma tecla que troque e confirme no rodapé.

![O modo que o aplicativo não reconhece](dentro-da-sessao/nao-reconhece.png)

## Desta sessão

`bancada/deixou.ts` compara com o que havia quando a sessão abriu (o campo `antes`, anotado só com a cara nova ligada):

| Grupo | De onde sai |
|---|---|
| Para mandar | pasta nova em `envios/a-enviar` |
| Para olhar | arquivo novo de abrir (página, PDF, imagem, planilha, documento, vídeo), solto no git ou já num commit |
| Para continuar depois | pasta nova em `continuar/`, a mesma conta da passagem ao fechar |
| Para juntar | commits fora da principal, na sessão em worktree |

Pode ter vindo de outra sessão aberta ao mesmo tempo, e a folha diz isso. Pasta sem git, pasta com arquivos demais e sessão aberta antes da cara nova: a folha diz que não dá para separar.
