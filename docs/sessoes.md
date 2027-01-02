# Sessões: os grupos, as contas do Claude e o tema das ferramentas

O que a tela grava fora do app, quando e como se desfaz.

| Arquivo | Quando | Volta |
|---|---|---|
| `<brain>/_meta/grupos.md` | Criar a lista, criar grupo, trocar cor, renomear, juntar (Ajustes) | Desfazer, ao lado do aviso |
| `<brain>/continuar/a-continuar/ORDEM.txt`, também o dos espaços | Renomear ou juntar um grupo que tem título `## ` lá | O mesmo Desfazer: volta tudo ou nada |
| `~/.claude-contas/<conta>/` e os atalhos dentro dela | Criar a conta e abrir sessão nela | Tirar a conta só a tira da lista; a pasta fica |
| `~/.claude/themes/`, `~/.codex/themes/` e `themes/` de cada conta: `novasce-claro` e `novasce-escuro` | Ligar o tema (desligado de fábrica) e abrir sessão com ele ligado | Desligar apaga os arquivos ainda iguais aos do app |

## Os grupos

`pacotes/pastas/src/grupos.ts` lê e grava no formato do Tenancy para Mac (casos `CP-GRP`). A linha que o app não entende fica como está, byte por byte. A troca é a de sempre, só se o texto ainda é o que foi lido. O grupo de cada sessão mora no banco das sessões, pelo nome; a cor e o nome vêm das notas. Sem a lista, nada se grava até Criar a lista.

## A conta do Claude

Uma pasta por conta, dada à CLI pelo `CLAUDE_CONFIG_DIR`. Quem prepara é a mão (`crates/maos-comum/src/conta.rs`, pedido `preparar-conta`), que recebe só o nome da pasta relativo à casa e recusa qualquer outro caminho.

- **Por atalho para `~/.claude`:** `projects`, `settings.json`, `plugins`, `skills`, `agents`, `commands`, `output-styles` e os `.md` do topo. As conversas são as mesmas nas contas: retomar com outra sessão da mesma pasta mostra a lista da CLI, também entre contas.
- **Só acrescenta:** arquivo, pasta ou atalho que funciona fica como está. Só o atalho quebrado volta a apontar.
- **O login nunca:** a mão não abre arquivo nenhum, e os ocultos (onde a CLI guarda o login) nem entram na lista. Os `mcpServers` do `~/.claude.json` também não vêm, porque podem levar chave.
- **Contas de antes:** as de `~/.claude-<apelido>` seguem na pasta delas e ganham os atalhos que faltam.
- **Windows:** o atalho pede o Modo de Desenvolvedor. Sem ele a conta abre, e a tela diz o que não veio.

## O tema nas ferramentas

`apps/tenancy/src/bancada/tema-das-ferramentas.ts`; os quatro textos em `tema/` saíram do código do Mac e não se editam à mão.

- A opção vale só na sessão que o app abre: `--settings '{"theme":"custom:novasce-claro"}'` no Claude, `-c 'tui.theme="novasce-claro"'` no Codex. Só entra se a ajuda da CLI a aceita, e não aparece em "o comando por trás".
- Antes da ferramenta, o `/bin/sh` confere o arquivo na pasta que ela vai ler, já com o perfil da pessoa: sem ele, a sessão abre sem a opção. O Claude sem o arquivo cairia calado no tema escuro.
- O app não cria a pasta de uma ferramenta que nunca abriu, nem mexe num arquivo com o mesmo nome e outro texto.
- Com sessão aberta, desligar espera: o arquivo só sai depois dela.
- Com qualquer `-c`, o Codex sobe sem o servidor compartilhado e avisa. A tela diz isso antes.
- Só no Linux. No Windows não há `/bin/sh` para conferir, e a CLI do npm (`.cmd`) não recebe aspas. O Gemini segue as cores do terminal.

## A pasta da Nova sessão

Na cara nova, a pasta em que a sessão vai abrir fica à vista, com o nome grande e o caminho embaixo, e as outras viram botões: um toque troca. Na cara de hoje a folha é a de sempre.

| Uma pasta | Três | Muitas |
|---|---|---|
| ![Uma pasta](sessoes/pasta-uma.png) | ![Três pastas](sessoes/pasta-tres.png) | ![Muitas pastas](sessoes/pasta-muitas.png) |

- **O que vem escolhido não mudou: é o brain.** A última usada é o primeiro botão, e nunca se escolhe sozinha.
- **Até seis botões,** nesta ordem: a última usada, o brain, os dois espaços usados há menos tempo e as outras, das mais recentes às nunca usadas.
- **Pasta que não existe mais não vira botão,** nem a que a mão não conseguiu conferir. Ela continua nas recentes, como antes.
- **Duas com o mesmo nome** mostram o caminho a partir de onde se separam, que fica no começo da linha.
- **Outra pasta** abre, no lugar dos botões, o que já havia: o filtro com a lista, as recentes e o caminho escrito.
- **Trocar o desenho** é trocar `bancada/campo-da-pasta.tsx` e o pedaço dele em `cara/escolha.css`: quem guarda a escolha e abre a sessão é a folha.

A prova no app de verdade é o `scripts/linux/pasta-app.mjs`; a ordem e os nomes, no `test/pasta.test.tsx`.
