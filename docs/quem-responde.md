# A IA escolhe quem responde

Só com a cara nova ligada, e nasce desligada. Ligada, a folha Nova sessão ganha a caixa do pedido: o app sugere quem responde, o modelo e o esforço, diz por quê e mostra o preço antes, quando tem de onde tirar. Nada muda sem o toque da pessoa.

## O levantamento, escrito antes de construir

| O que o desenho pede | O que o app já tem | Onde |
|---|---|---|
| Escolher a IA | Sim, na folha Nova sessão e no Para continuar | `bancada/folha-nova.tsx`, `pastas/ParaContinuar.tsx` |
| Escolher o modelo | Sim. Para o Claude, três nomes que a CLI entende (opus, sonnet, haiku); para o ChatGPT e o Gemini, a pessoa escreve o nome | `bancada/folha-nova.tsx` |
| Escolher o esforço | Sim, cinco níveis, e a opção só vai se a ajuda da CLI a aceita | `bancada/modelo.ts`, `CP-CON-04` e `05` |
| Reabrir com a mesma escolha | Sim: modelo e esforço ficam com a sessão | `bancada/banco.ts` |
| O gasto de uma sessão | Só do Claude: os tokens de cada modelo e, quando ele grava, o custo. O ChatGPT e o Gemini não gravam custo | `pacotes/relatorio`, `docs/relatorio.md` |
| De onde vem um preço | A tabela da Anthropic que o Relatório já usa, com o dia em que foi lida. Nada para o ChatGPT e o Gemini | `pacotes/relatorio/src/preco.ts` |
| Quanto do limite já foi | Sim, das contas do Claude e do ChatGPT. O Gemini não diz | `pacotes/relatorio/src/uso.ts` |
| O pedido antes de abrir | Não na folha: a pessoa escreve na CLI. O caminho para entregar um texto à CLI já existe | `bancada/entrega.ts` |
| Saber se uma sessão parecida deu certo | Não. O app não guarda resultado nem lê conversa | |

## O que fica de fora, com o tamanho estimado

| O quê | Por quê | Tamanho |
|---|---|---|
| "Nas últimas 12 assim, 11 saíram certas" | O app não sabe se uma resposta serviu, e não lê o texto das conversas | grande, e pede decisão |
| Trocar quem responde no meio da conversa | Fora do combinado: a escolha é só de sessão que ainda não abriu | grande |
| Subir um degrau sozinha quando a resposta não serve | Mudaria sem o toque da pessoa | grande, e pede decisão |
| O preço de uma volta | O app só tem a soma de cada sessão, não o tamanho do pedido que vem | média |
| Preço do ChatGPT e do Gemini | Não há tabela no app nem custo no registro deles | média, e pede a fonte |
| Mais leve e mais forte no ChatGPT e no Gemini, pelo modelo | O app não conhece a lista de modelos deles. Ali só o esforço muda | pequena, e pede a lista |
| A sugestão no Para continuar | Ali o modelo e o esforço já vêm escritos na pasta, por quem a preparou | pequena |

## Como funciona

1. **Ajustes, A sua IA, Quem responde:** o interruptor e os assuntos que vão sempre no mais forte. De fábrica, Contratos, Dinheiro e O que vai ao ar; Mensagem para cliente a pessoa marca. Só isso se guarda, com as outras escolhas deste computador.
2. **Nova sessão:** a pessoa escreve o pedido. Embaixo aparecem a sugestão, o porquê em uma linha e o preço.
3. **Usar a sugestão** preenche a IA, o modelo e o esforço, os mesmos campos de sempre. Sem o toque, nada muda. Se o pedido mudar depois, a sugestão nova espera outro toque.
4. **Forçar:** escolher nos campos. O que a pessoa escolheu fica, qualquer que seja o pedido, e é com isso que a sessão abre.
5. **Abrir** entrega o pedido à CLI pelo mesmo caminho do Para continuar: como colagem, depois que a caixa dela está livre, e nunca pelos argumentos.

## A regra

Uma conta sobre o texto, feita no computador da pessoa. Não chama IA, não usa a rede e não custa nada. Mora em `pacotes/sessoes/src/escolha.ts`, e a tabela de casos em `casos-de-prova/escolha/` (`CP-ESC-01` a `03`). Vale a primeira linha que servir:

| O pedido | Força | Claude | Esforço |
|---|---|---|---|
| Fala de um assunto marcado pela pessoa | mais forte | opus | alto |
| Fala de algo difícil de desfazer ou de acertar: arquitetura, migração, segurança, apagar, banco de dados e parecidos | mais forte | opus | alto |
| Passa de 120 palavras, ou tem 4 itens ou mais | mais forte | opus | alto |
| Até 16 palavras, começa por uma mudança pequena (troca, corrige, traduz, resume e parecidas) e não fala de defeito | mais leve | haiku | baixo |
| O resto, e toda dúvida | médio | sonnet | médio |

- **Qual IA:** a primeira instalada, na ordem Claude, ChatGPT, Gemini. Passa para outra só quando o limite da primeira chegou a 80% e a outra diz que tem folga. Não há dado no app para dizer que uma é melhor do que a outra num assunto, e a sugestão não diz.
- **Assunto marcado não muda de IA** por causa do limite.
- **Palavras não entendem contexto.** "Muda a cor da página do contrato" vai no mais forte. O erro cai para o lado de gastar mais, a sugestão diz o motivo e a pessoa troca.
- **Palavra nova na regra** entra primeiro num caso.

## O preço antes

Não é previsão: é a média do que as sessões da pessoa com aquele modelo custariam pela API nos últimos 30 dias, com a do mais forte ao lado. Sai de `pacotes/relatorio/src/antes.ts`, pela tabela do Relatório ou pelo custo que o Claude gravou. Nenhum valor está escrito na tela nem nesta regra.

- Com menos de 5 sessões de custo inteiro, não há número.
- ChatGPT e Gemini não gravam custo: não há número.
- **Haiku:** só com custo gravado. Ele cobra mais caro o pedido acima de 100 mil tokens, a tabela só tem o preço do pedido pequeno, e a conta sairia baixa. O Relatório tem hoje esse mesmo limite.
- A leitura é a do Relatório, só com a escolha ligada e a folha aberta. Nenhum campo novo se lê.

## Medir o mês

A pergunta do mês é se seguir a sugestão gasta menos sem piorar a resposta. O app ainda não responde.

| O que se precisa saber | Hoje |
|---|---|
| IA, modelo, esforço, conta e dia de cada sessão aberta pelo app | guardado, na lista de sessões |
| Tokens e custo de cada conversa do Claude | nos registros da CLI, até ela apagar os antigos |
| O gasto de um mês por modelo, antes e depois de ligar | dá para comparar à mão, pelo Relatório e pelos registros |
| Se a escolha foi a sugerida ou da pessoa | não se guarda |
| Que sessão do app é que conversa da CLI | não se guarda |
| Se a resposta serviu, ou se a pessoa refez com um modelo mais forte | não se guarda |

As três últimas pedem guardar coisa nova da pessoa. Ficam descritas aqui, e não feitas: por sessão, a força sugerida, a escolhida, o identificador da conversa e um "serviu" ou "refiz" que ela toca se quiser. O texto do pedido nunca.

## O que não se grava

O texto do pedido fica na memória do app até a sessão abrir, e volta para a folha se a IA não o receber. Se o app fechar antes disso, ele se perde.

## Como se prova

`pacotes/sessoes/test/escolha.test.ts` percorre a tabela; `pacotes/relatorio/test/antes.test.ts`, o preço; `apps/tenancy/test/escolha.test.tsx`, a tela: desligada é igual à de antes, nada muda sem o toque e o que a pessoa fixa vence. O autoteste mede a folha e a aba com a escolha ligada. No app de verdade, `scripts/linux/quem-responde-app.mjs`.

![A sugestão na Nova sessão](quem-responde/sugestao.png)

![A escolha da pessoa vence](quem-responde/fixada.png)

![Quem responde, nos Ajustes](quem-responde/ajustes.png)
