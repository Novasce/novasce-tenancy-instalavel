# Abrir uma sessão de longe

Com a chave ligada, o pedido que a IA deixa em Para continuar também aparece no Tenancy da própria pessoa. O sim dela lá abre a sessão aqui. Nasce desligada, e só existe com a cara nova, o modo avançado e a pessoa que a ligou dentro da conta.

## O que é um pedido aqui

Neste app a IA não tem por onde pedir uma sessão ao app (ver [por-cerebro.md](por-cerebro.md)). O que ela faz é deixar uma pasta em `continuar/a-continuar/`, e essa pasta só abre com o clique da pessoa. **Esse é o pedido.** O dia em que houver outro caminho, ele entra por `fila` e `ler`, em `longe/estado.ts`.

- **Só vai o que nasce com a chave ligada e o app aberto.** O que já estava na fila, ou chegou com o app fechado, abre só por aqui.
- **Fechou o app, o sim de longe não abre mais o que foi antes.** O pedido sai do Tenancy na volta, e a pasta espera o clique.
- **A pasta precisa estar igual em duas voltas seguidas** (15 s cada): a IA pode estar no meio de escrevê-la.
- **Fica só aqui** o pedido que espera a resposta da pessoa, o que tem a seção SOZINHA, o que passa de 256 KB, e todos, se o Claude deste computador não diz como perguntar antes.

## O que sai do computador

| Sai | De onde |
|---|---|
| O título | A primeira linha de ASSUNTO no LEIA; sem ela, a primeira frase de ONDE PAROU |
| O porquê | O ONDE PAROU do LEIA |
| O modelo | O que o LEIA pede; sem ele, `Claude` |
| O modo | Sempre `SUPERVISIONADO` |
| Uma chave sorteada | O app a inventa, para mandar de novo sem duplicar |
| O cadastro do computador, uma vez, ao ligar | Nome inventado (`tenancy-` e doze letras), sistema, `DESKTOP` e `PESSOAL` |

Não saem o texto do pedido, o caminho, o nome da pasta nem o nome do computador na rede. O título e o porquê são escritos pela IA: `texto.ts` tira caminho, nome de pasta, letra invisível, o que parece chave e toda frase copiada do pedido, e corta no teto da API. Uma frase reescrita com outras palavras passa: o filtro não lê sentido.

**Campo novo no contrato muda o texto dos Ajustes no mesmo PR.**

## Uma vez só

Cada pedido tem uma **marca de gasto**, no disco, posta antes de qualquer abertura. Ela entra numa operação só (`longe_gastar`), e só quem a pôs segue: entre o clique daqui e o sim de longe, um dos dois perde. Gasto, o pedido nunca mais abre pelo sim de longe.

1. **O clique daqui:** gasta, chama `retirar` e espera até 3 s. Só um "já abriu" do Tenancy o segura; sem rede, abre.
2. **O app morreu no meio:** ao voltar, nada do que estava no disco abre de longe. A pasta segue na fila para o clique.

## Só o que a pessoa leu

O Tenancy limpa o título e o porquê antes de mostrar, e devolve o modo e uma impressão digital do que mostrou. O app só compara, nunca troca o pedido dele pelo que veio. Quando o sim chega, nesta ordem, e **qualquer passo que falhe termina sem abrir**:

1. Lê a pasta uma vez e confere que é, letra por letra, a que foi: o texto, o LEIA, o lugar dela e os quatro campos que saíram.
2. Manda o pedido de novo, com a mesma chave. Não nasce outro; a resposta diz o que a pessoa leu e o estado de verdade. Se a lista dizia aprovado e o pedido não está, não gasta nada.
3. Gasta. Quem clicou aqui enquanto o passo 2 ia e voltava já ganhou.
4. Chama `abrir`. Só serve o 200 com a mesma chave, o mesmo id, o modo que foi daqui e a impressão do passo 2. Resposta sem esses campos (uma API de antes) não abre.
5. Abre com a leitura do passo 1. O texto que vai à IA se compara com ela antes de a pasta sair do lugar.

**A impressão do texto e da pasta mora só na memória do app** (`impressoes`, em `pedidos.ts`). O Tenancy não conhece nenhum dos dois, e no disco, quem trocasse o texto trocaria a impressão junto. Por isso o sim de longe não atravessa o fechar do app, e o que está na tabela `longe` nunca faz nada abrir.

O que isto não cobre: um Tenancy que minta por inteiro, com o estado, o modo e a impressão combinando. Mesmo assim, o que abre é o pedido que saiu daqui, e a sessão pergunta antes de agir.

## O sim só vem do navegador

O computador em que a IA roda não aprova o pedido dela. O app não tem caminho para aprovar (`api.rs` recusa a rota), e diz quem é:

- **Em todo pedido à API,** o `User-Agent` é `novasce-tenancy-<sistema>/<versão>` (`apresentacao`, em `api.rs`). Os cabeçalhos que só o login do web usa não estão na lista fechada do que pode sair.
- **Na janela que mostra o Tenancy web dentro do app** (`janela_web.rs`), o nome do app vem antes do nome do motor. A sessão que nascer ali fica marcada como a de um aplicativo, e o sim dado nela não vale. O login do web também não abre nessa janela: a navegação para `/login` é barrada, também por desvio. Uma troca de página feita por dentro do web não passa por essa barreira; aí vale o nome.

## Quando o Tenancy diz que não

| O quê | O que acontece com o pedido |
|---|---|
| O token do computador mudou | O que foi com o de antes venceu. A IA pede de novo, com outra chave |
| Já há pedidos demais esperando a pessoa | Este fica só aqui. Outro vai quando um dos que esperam sair, ou na hora que a API disse |
| Pedidos demais numa hora | Espera a hora que a API disse, e vai |
| A chave já é de outro conteúdo | Acaba, sem abrir |

Recusado, vencido ou mudado, o pedido de longe acaba, com uma frase no pé e outra no cartão. **A pasta não se apaga:** continua em Para continuar.

O sim não muda o modo: a sessão aprovada de longe sobe com `--permission-mode` no valor que pergunta antes (`manual`; `default` nas versões de antes), lido do `--help`, e reabre assim também. Se a CLI não o tem, ela não abre.

## Onde está cada coisa

| O quê | Onde |
|---|---|
| **O contrato com a API**, inteiro: rotas, campos, tetos, ritmos e o que cada resposta quer dizer | `pacotes/longe/src/contrato.ts`. Mudou lá, muda só aqui |
| O que se limpa do título e do porquê | `pacotes/longe/src/texto.ts` |
| A ordem: mandar, ouvir, conferir, abrir, quem chega primeiro, desligar | `pacotes/longe/src/pedidos.ts`, sem tela, disco nem rede próprios |
| A pasta que vira pedido, as frases e o cadastro | `apps/tenancy/src/longe/estado.ts` |
| A chave e o que ela diz | `apps/tenancy/src/longe/Ajustes.tsx` |
| Abrir a sessão, igual para o clique e para o sim | `apps/tenancy/src/pastas/abrir.ts` |
| Os pedidos e a marca de gasto no disco | tabelas `longe` e `longe_gastos` do banco das sessões (`banco.rs`), que só nascem ao ligar |
| O token do computador | conta `tenancy-maquina` do cofre, pelos pedidos `cofre-da-maquina-*` |

## As armadilhas

- **Sem disco, nada vai.** Com o banco só na memória, `longe_gravar` falha de propósito: a marca não sobreviveria.
- **Comando novo do Rust** entra no `invoke_handler`, no `build.rs` e em `capabilities/principal.json`. Faltou um, os testes da tela passam e o app responde que não deixa: só a prova no app de verdade acusa.
- **O token só sai nas rotas `/os/esta-maquina/`.** O `api.rs` recusa o cabeçalho em qualquer outra.
- **403 não desloga** e para tudo até a pessoa mexer na chave. Só o 401 vence a sessão.
- **`POST /os/me/maquinas/:id/token` não se usa:** troca o token do computador e derrubaria outro programa que o tenha.
- **Os registros são da pessoa que mandou.** Outra conta no mesmo computador não os manda, não os ouve e não os abre.

## Como se prova

`npm test -w pacotes/longe`, `test/longe.test.tsx` no app e, no app de verdade, com um Tenancy de mentira que fala o contrato:

```bash
xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/abrir-de-longe-app.mjs <pasta das fotos>
```

| A chave ligada | Espera o sim | Recusado |
|---|---|---|
| ![A chave nos Ajustes](abrir-de-longe/chave.png) | ![A linha no cartão](abrir-de-longe/espera.png) | ![Recusado, com o porquê](abrir-de-longe/recusado.png) |
