# Abrir uma sessão de longe

Com a chave ligada, o pedido que a IA deixa em Para continuar também aparece no Tenancy da própria pessoa. O sim dela lá abre a sessão aqui. Nasce desligada, e só existe com a cara nova, o modo avançado e a pessoa que a ligou dentro da conta.

## O que é um pedido aqui

Neste app a IA não tem por onde pedir uma sessão ao app (ver [por-cerebro.md](por-cerebro.md)). O que ela faz é deixar uma pasta em `continuar/a-continuar/`, e essa pasta só abre com o clique da pessoa. **Esse é o pedido.** O dia em que houver outro caminho, ele entra por `fila` e `ler`, em `longe/estado.ts`.

- **Só vai o que nasce com a chave ligada e o app aberto.** O que já estava na fila, ou chegou com o app fechado, abre só por aqui.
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

Cada pedido tem uma **marca de gasto**, no disco, gravada antes de qualquer abertura. Gasto, ele nunca mais abre pelo sim de longe.

1. **O sim chegou:** confere a chave, o id e a impressão (SHA-256 do pedido e do LEIA), grava gasto, chama `abrir` e só com o 200 abre. Qualquer outra resposta, ou nenhuma, não abre e não se repete.
2. **O clique daqui:** grava gasto, chama `retirar` e espera até 3 s. Só um "já abriu" do Tenancy o segura; sem rede, abre.
3. **O app morreu no meio:** ao voltar, o que estava gasto e sem fim conta como "não abriu". A pasta segue na fila para o clique.

Recusado, vencido ou mudado, o pedido de longe acaba, com uma frase no pé e outra no cartão. **A pasta não se apaga:** continua em Para continuar.

O sim não muda o modo: a sessão aprovada de longe sobe com `--permission-mode` no valor que pergunta antes (`manual`; `default` nas versões de antes), lido do `--help`, e reabre assim também. Se a CLI não o tem, ela não abre.

## Onde está cada coisa

| O quê | Onde |
|---|---|
| **O contrato com a API**, inteiro: rotas, campos, tetos, ritmos e o que cada resposta quer dizer | `pacotes/longe/src/contrato.ts`. Mudou lá, muda só aqui |
| O que se limpa do título e do porquê | `pacotes/longe/src/texto.ts` |
| A ordem: mandar, ouvir, abrir, quem chega primeiro, desligar | `pacotes/longe/src/pedidos.ts`, sem tela, disco nem rede próprios |
| A pasta que vira pedido, as frases e o cadastro | `apps/tenancy/src/longe/estado.ts` |
| A chave e o que ela diz | `apps/tenancy/src/longe/Ajustes.tsx` |
| Abrir a sessão, igual para o clique e para o sim | `apps/tenancy/src/pastas/abrir.ts` |
| Os pedidos no disco | tabela `longe` do banco das sessões (`banco.rs`), que só nasce ao ligar |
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
