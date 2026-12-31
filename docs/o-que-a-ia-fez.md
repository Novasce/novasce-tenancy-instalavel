# O que a IA fez e as Rotinas

Duas páginas da [cara nova](cara-nova.md), só com o modo avançado. Com a cara nova desligada, nada disto existe, e nenhuma rotina roda.

## O que já havia, antes desta fatia

| O quê | Como estava |
|---|---|
| O registro (`pacotes/registro`) | As regras (quem pode desfazer, a reversão como entrada nova, exportar), com casos e testes. Nenhuma tela usa, e nada grava nele |
| O que falta juntar (`bancada/fora-da-main.tsx`) | Pronto: as branches de sessão fora da principal, ver os commits, abrir o PR e mesclar |
| As horas (`pacotes/relatorio`, `relatorio/pagina.tsx`) | Prontas: períodos, pastas, trechos, custo pela API e limite de cada conta |
| As rotinas (`pacotes/dia/src/rotina.ts`) | Só o formato do arquivo `rotinas/<nome>.md`, o mesmo do Mac. Nenhuma tela, nenhum relógio, nada roda |

## O que a IA fez

Uma página, três abas. Na cara nova, "Trabalho fora da main" e "Relatório" abrem a mesma página, na aba certa; na cara de hoje, as duas páginas antigas seguem como eram.

**De onde sai.** Só do git, nada se grava: os commits dos últimos sete dias que uma IA assinou (o endereço do `Co-Authored-By`), nas pastas das sessões, no brain e nos repositórios dele, até 200 por pasta. O que a IA mudou sem commit não aparece, e a página diz isso. O que está numa branch `sessao-*` sem pasta aberta aparece sem Desfazer.

**O Desfazer volta só o que ainda está como a IA deixou.** Vale por arquivo:

| O arquivo no disco | O que acontece |
|---|---|
| Igual ao que a IA deixou | Volta ao que era antes do commit |
| Já está como era antes | O botão vira Refazer |
| Qualquer outra coisa (a pessoa mexeu, outro commit veio depois) | Fica como está, e a linha diz quantos ficam |
| Imagem ou outro binário, atalho, submódulo, permissão trocada | Não volta por aqui |

- A situação sai de `git hash-object` (o texto do disco pelas regras do repositório) contra o identificador do commit.
- No clique, cada troca é um `trocarDentro`: compara com o texto da IA e grava num pedido só. Quem salvou depois da leitura, até no meio do clique, não perde nada.
- Quem mudou de nome volta inteiro ou não volta: nasce no lugar antigo antes de sair do novo.
- Arquivo acima de 2 MB, ou que não se lê como texto, é recusado.
- O git não muda: nem commit, nem índice, nem branch. A volta aparece como mudança por gravar.
- O Desfazer do recado mexe só nas peças que aquele clique mudou.

**Por juntar** usa a mesma lista, o mesmo PR e a mesma mescla do Trabalho fora da main. Na cara nova ela olha também o brain e os repositórios dele, para o que o Registro diz que falta juntar estar mesmo lá; na cara de hoje, só as pastas das sessões, como antes. **Horas e contas** é a página do [Relatório](relatorio.md), inteira.

![O registro do que a IA fez](o-que-a-ia-fez/registro.png)

## As Rotinas

A frase vira um rascunho (nome, pedido, dias, hora); o que ela não diz fica em branco, e a tela diz o que falta. **Nenhuma nasce ligada**: nem a da frase, nem a cópia, nem a que volta do Esquecer.

- **Rodar** é abrir uma sessão à vista, na pasta e com a IA escolhidas, e entregar o pedido como colagem. A licença é a da própria CLI: quem a configurou para não perguntar tem a rotina sem pergunta também, e a tela diz isso.
- **Ligada**, ela roda com o app aberto: o `App` olha a hora a cada 20 segundos, e a hora marcada vale por 10 minutos. App fechado ou computador dormindo na hora: espera a próxima vez, sem recuperar.
- Cada hora marcada se atende uma vez, mesmo quando a sessão não abre. Se a sessão da vez anterior ainda está aberta, não abre outra, e a linha diz.
- Ligar, ou mudar a hora de uma ligada, não roda a hora que já passou.
- A lista mora no armazenamento da janela (`tenancy.rotinas`), só neste computador. O arquivo `rotinas/<nome>.md` do Mac ainda não se lê nem se grava aqui.
- Desligar a cara nova ou o modo avançado para o relógio.

![As Rotinas, com uma ligada](o-que-a-ia-fez/rotinas.png)

Rodar com o app fechado pede uma peça do sistema (um agendador, e no Flatpak uma permissão nova, que impediria a atualização de quem já tem o app): não existe.

## Como se prova

```bash
npm test -w pacotes/registro && npm test -w pacotes/rotinas
cd apps/tenancy && npx vitest run test/feitos.test.tsx test/rotinas.test.tsx
cargo build -p maos-host && npm run prova:mao -w apps/tenancy     # prova/desfazer.prova.ts: git e disco de verdade
xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/feitos-app.mjs <pasta das fotos>
```

As fotos em `docs/o-que-a-ia-fez/` saem da última, com dados fictícios. O autoteste de geometria mede as duas páginas nos passos `feitos e rotinas:`.
