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

## A conta do que para

`oQuePara` (`apps/tenancy/src/bancada/param.ts`) separa as sessões vivas em duas: as que têm a IA aberta, que fazem o aplicativo perguntar antes de sair, e as outras (terminal, comando, o painel do lado e o que não saiu nem à força), que param sem pergunta. A pergunta de sair (`perguntaDeSair`) e a página usam a mesma função: conta nova do que fecha passa por ela.

"Trabalha" e "espera você" são as contas do Agora (`TRABALHA` e `esperaVoce`). Num terminal, o aplicativo não sabe se algo roda, e a linha diz isso. Uma pasta fora dos cérebros, ou que não deu para ler, aparece pelo nome dela. O nome da sessão é o da lateral; a última fala e o texto da conversa nunca entram aqui.

## As outras máquinas

Só duas leituras, `GET /os/me/maquinas` e `GET /os/me/esperam-voce`, em `pacotes/agora/src/maquinas.ts`, com a página aberta e no ritmo do Agora: ao abrir, ao voltar à janela (folga de 60 s) ou à rede, e a cada 5 minutos. Este computador não manda nada: nem nome, nem lista, nem cadastro. A prova é `scripts/linux/maquinas-app.mjs`, com um servidor de mentira que anota tudo o que chega.

- A base é a lista das máquinas da pessoa. A sede, que a segunda rota também traz a quem tem o acesso de máquinas, só entra se a máquina for dela.
- Cada rota tem o seu estado. "Nenhuma" só sai com uma lista recente na mão; sem ela, a linha diz o que houve.
- "Agora" vale até 3 minutos, pela hora do Tenancy (`lidoEm`), e só enquanto a última leitura respondeu. Depois, a hora. A lista de sessões tem a hora dela, que não é a do sinal de vida.
- Um item fora do formato derruba a leitura inteira para erro, em vez de sumir calado.

O que a API não conta, e a tela não inventa: qual das máquinas da lista é este computador; as sessões de uma máquina sem lista na última hora; e o que para se ela desligar.

![Este computador e as outras](maquinas/este-computador.png)
![As outras máquinas](maquinas/as-outras.png)
![Sem conexão](maquinas/sem-conexao.png)
![Na janela de 1024x728](maquinas/janela-baixa.png)
