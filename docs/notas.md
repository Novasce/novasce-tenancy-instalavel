# As Notas

A árvore das notas da pessoa, a busca e o editor. Nada aqui fala com a API: as notas são arquivos `.md` nas pastas do Pessoal e dos espaços.

| Onde | O quê |
|---|---|
| `pacotes/editor` | O editor, em JavaScript: CodeMirror 6 com a prévia que não esconde o texto, os `[[links]]`, as propriedades, o bloco da IA e o desenho das visões vivas. Veio do app do Mac (1.5.3); mudou a ponte, que agora é uma função dada em `criarEditor` |
| `pacotes/notas` | Sem tela e sem sistema: a árvore e a busca pelo nome, os nomes que o disco aceita, a ida e volta do fim de linha, renomear e mover, e o `Caderno` |
| `pacotes/vault` | Os links: quem aponta para quem e a troca do texto (casos `vault` e `links`) |
| `crates/maos-comum/src/notas.rs` | `notas-listar`, `notas-buscar` e `notas-ler`: a pasta inteira num pedido. Só leem |
| `apps/tenancy/src-tauri/src/rascunhos.rs` | A guarda dos rascunhos, no processo do app |
| `apps/tenancy/src/notas` | A página. O estado mora no App: sair da página e voltar não perde o cursor, o desfazer nem a busca |

## O que se grava, e quando

Toda escrita passa por `trocarDentro` ou `moverDentro` (com a raiz conferida pela mão), vai inteira para um arquivo ao lado e troca de nome, e só acontece se o arquivo ainda é o que foi lido.

| Arquivo | Quando | Como volta |
|---|---|---|
| A nota aberta | 350 ms depois da última tecla, a cada 2 s de quem não para, ao trocar de nota ou de página, ao sair da janela e do app | Ctrl+Z no editor |
| Uma nota nova, ou a de hoje, com a pasta dela (numa conta nova, também a pasta `Brain`) | Na primeira tecla. Aberta e fechada sem escrever, não deixa arquivo | Fica: o app não apaga nota |
| A nota renomeada ou movida, e as que apontam para ela | No botão da folha | Desfazer, por 30 s; só mexe no que ainda está como o app deixou |
| `<nome> (o que escrevi em <dia> <hora>).md` | Em Guardar as duas, no conflito | Fica |

O app nunca apaga nota e nunca grava no `.obsidian`: dele só lê `app.json` (o que ignorar, onde nasce a nota nova) e `daily-notes.json` (a pasta e o formato do dia).

## O caderno

- **Uma operação por vez,** na ordem. O texto do editor e o do disco são duas coisas: o do disco guarda a marca do começo (BOM) e o fim de cada linha, e linha nova ganha o que mais aparece no arquivo.
- **Nada digitado se perde calado.** A nota que não gravou fica presa na memória, aparece no pé da lista, tenta de novo a cada 3 s e segura a saída do app até a pessoa escolher. Se o app cair antes, o texto volta pelo rascunho.
- **Mudou por fora:** sem nada por gravar, a tela acompanha. Com texto dos dois lados, nada se grava até a pessoa escolher: a do disco, a minha ou as duas. Diferença só de fim de linha não é conflito.
- **Sumiu:** não volta sozinha, porque pode ter mudado de nome em outro programa.
- **Não é UTF-8** (a mão devolve U+FFFD): só se lê. Arquivo marcado como só de leitura não se troca.
- **Renomear e mover:** o plano sai sobre uma foto das notas. O disco recusou no meio, tudo volta. A nota que mudou enquanto isso fica com o link antigo, e o recado diz qual.

## O rascunho, se o app cair

A cópia do que a pessoa digitou e ainda não está na nota. O app caiu, travou ou o computador desligou: na abertura seguinte, o texto espera nas Notas.

- **Onde:** `rascunhos/`, na pasta de dados do app deste usuário, nunca nas notas. Windows: `%LOCALAPPDATA%\com.novasce.Tenancy` (a Local, que o perfil móvel não leva para a rede). Flatpak: `~/.var/app/com.novasce.Tenancy/data/com.novasce.Tenancy`. Linux solto: `~/.local/share/com.novasce.Tenancy`. No Linux, pasta 0700 e arquivo 0600; no Windows vale a permissão do perfil. O texto fica sem cifra, como a própria nota, o de um bloco restrito também; não vai para a rede nem para mensagem de erro.
- **O arquivo `mensagens.rascunho` não é de uma nota:** é das [Mensagens](mensagens.md), e as Notas não o leem.
- **Quando se escreve:** 200 ms depois da primeira tecla sem cópia, e assim a cada 200 ms de quem não para; e antes de cada gravação da nota. O arquivo é um diário: a nota como estava no disco e, depois, só o trecho que mudou, cada linha com a sua soma e levada ao disco.
- **Quando some:** a nota gravou, o texto voltou a ser o do disco, ou a pessoa escolheu. Sair sem gravar guarda a cópia. Nenhum rascunho vence por idade nem por tamanho.
- **Na volta, nada se grava sozinho.** A nota ainda passou por aquele texto: Recuperar ou Descartar, os dois com Desfazer. Mudou por fora: o conflito de sempre. Saiu do lugar: Gravar de novo ou fechar. Nota nova que não nasceu: nasce ao recuperar. Pasta fora do ar: o texto se lê e a cópia fica. Já estava na nota: a cópia sai sem perguntar.
- **Dois apps abertos:** cada um tem a sua pasta e uma trava, que o sistema solta quando ele morre. Quem abre fica só com o que não tem dono.
- **Arquivo ruim:** a última linha pela metade não vale, e o resto vale. Linha estragada no meio: o arquivo vira `ilegivel-N.txt`, o app diz o nome, e o começo que se lê volta.
- **Sem espaço para a cópia:** a faixa diz que o texto se perde se o app fechar, e o app tenta de novo a cada 3 s.

## A nota é texto de qualquer origem

- O editor só cria elemento por `textContent`: HTML de dentro da nota aparece como texto. Imagem da web não carrega; a de dentro aparece pelo nome.
- Link só sai pelo clique do botão principal, e a dica mostra o endereço. O app abre `http`, `https` e `mailto`; o relativo vai para a nota, sem sair da raiz. Clicar num link para nota que não existe abre a folha com o nome, sem criar.
- A lista e a busca não seguem atalho de pasta, e o atalho de arquivo para fora não abre.

## Provas

- `npm test -w pacotes/notas`, `-w pacotes/editor` e `test/notas.test.tsx`; na mão de verdade, `prova:mao`.
- No app de verdade, com milhares de notas, disco cheio e nota hostil: `scripts/linux/notas-app.mjs`.
- O app morto no meio da digitação, muitas vezes: `scripts/linux/rascunho-app.mjs`.
- Mexeu no editor: o teste da nota hostil cobra que nada execute nem carregue. Elemento novo com `src`, `href` ou `innerHTML` não entra.

## O que falta em relação ao Mac

As visões vivas (o bloco fica na nota, e o cartão diz que ainda não abre aqui), o Canvas, a Sua IA, as Rotinas, as ligações e menções de uma nota, a lixeira e duplicar, renomear e mover pasta, as imagens, o menu do clique direito, os atalhos de teclado do app, abrir no Obsidian e o aviso do disco na hora (aqui é de 3 em 3 s).
