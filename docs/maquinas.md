# Máquinas: onde cada sessão roda

A página só existe na cara nova e só lê. Este documento guarda o que se levantou antes de escrevê-la.

## Onde mora o processo de uma sessão

| Onde o app roda | Quem segura o processo |
|---|---|
| Linux, fora do Flatpak (mão `direta`) | O próprio app: a IA e o terminal são filhos dele, cada um com o seu pseudoterminal e a sua sessão do sistema (`setsid`) |
| Linux, no Flatpak (mão `ajudante`) | O `maos-host servir`, no sistema, ligado ao app pela entrada e pela saída. Quando a entrada acaba, ele solta tudo e sai |
| Windows | O próprio app: ConPTY e um Job Object por sessão, com `KILL_ON_JOB_CLOSE` |

Nenhuma sessão vive fora do aplicativo: não há bandeja, segundo plano nem serviço.

## O que acontece em cada caso

| Caso | O que acontece com a sessão | Linux | Windows |
|---|---|---|---|
| Fechar a janela | É sair do aplicativo. Com IA aberta, ele pergunta; enquanto isso, ela segue | Provado | Lido no código |
| Sair (Encerrar e sair) | Todas param: pedido, 3 s, força. Só com terminal, sai sem perguntar | Provado, também com a que ignora o pedido (3,2 s) | Lido no código: Ctrl+C e `TerminateJobObject` |
| Suspender | O app não trata. Os processos param e seguem de onde estavam, com o mesmo pid | Provado com SIGSTOP e SIGCONT em todos, não com uma suspensão de verdade | Não há nada no código; não provado |
| Desligar | O app não trata. Ele recebe o SIGTERM, sai sem perguntar, e a sessão para com ele. A que ignora o pedido fica até o sistema forçar | Provado com o SIGTERM no app, sem desligar nada | Não há nada no código; não provado |
| O app morto à força | O pseudoterminal fecha e a sessão para. A que ignora isso fica órfã, e a abertura seguinte mostra a faixa | Provado | Lido no código: o job fecha e leva a árvore |

A prova é `scripts/linux/onde-roda-app.mjs`, no app de verdade, com a CLI de mentira. No Flatpak, quem prova é o `g3_o_app_que_some_leva_as_sessoes`, de `crates/maos-host/tests/ajudante.rs`, sem o Flatpak no meio.

O que não se provou: se a IA retoma a conexão depois de uma suspensão longa, e o que o gerenciador de sessão de cada mesa faz ao desligar (um que peça para fechar a janela faz o aplicativo perguntar).

Depois de fechar, a sessão continua na lista. O terminal reabre sozinho, e é outro processo; o Claude e o ChatGPT oferecem retomar a conversa por 7 dias.
