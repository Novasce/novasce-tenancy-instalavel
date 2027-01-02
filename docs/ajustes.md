# Os Ajustes em cinco abas, e a ajuda de cada tela

Só com a cara nova ligada. Desligada, os Ajustes são a página única de antes.

## De-para

Todo ajuste que o app tem, onde estava e onde fica. Nenhum muda de nome, de valor ou de lugar no disco: as abas desenham as mesmas seções sobre as mesmas escolhas.

| Ajuste | Antes | Agora | Cliques |
|---|---|---|---|
| Modo avançado (mostrar as Sessões) | Ajustes, Sessões | aba **Sessões** | 2 |
| Grupos de sessões: criar a lista e o grupo, nome, cor, outra cor, juntar, Desfazer | Ajustes, Grupos de sessões | aba **Sessões** | 2 |
| O que faz sem perguntar: ver e revogar | Ajustes | aba **A sua IA** | 2 |
| Quem responde: ligar a sugestão e dizer o que vai sempre no mais forte | não existia | aba **A sua IA** | 2 |
| A sessão ajudante: em cada cérebro, perguntar ou abrir | não existia | aba **A sua IA** | 2 |
| A sessão que caiu: em cada cérebro, esperar o clique ou voltar sozinha | não existia | aba **A sua IA** | 2 |
| Abrir de longe: deixar aprovar pelo Tenancy a abertura de sessões neste computador | não existia | aba **A sua IA** | 2 |
| Tema: claro, escuro, sistema | Ajustes, Aparência | aba **Geral** | 2 |
| Cara nova | Ajustes, Aparência | aba **Geral** | 2 |
| Tema da Novasce no Claude e no ChatGPT (só no Linux) | Ajustes, Cores das ferramentas | aba **Geral** | 2 |
| Contas do Claude: criar e tirar | Ajustes, Contas do Claude | aba **Ligações** | 2 |
| Versão: Novidades, Procurar agora, baixar, trocar | Ajustes, Versão | aba **Conta** | 2 |
| Entrar, sair, atualizar e o que você alcança | página da conta, no pé do menu | no mesmo lugar, e a aba **Conta** leva até ela | 1 |
| Cobrar depois de quantos dias úteis | Envios, Aguardando | no mesmo lugar | 2 |
| Linha escolhida | Agora e Quadro | no mesmo lugar | 1 |
| Grupo recolhido na lista | a lista de sessões, no menu | no mesmo lugar | 1 |

## Onde está cada coisa

| O quê | Onde |
|---|---|
| A página, nas duas caras | `apps/tenancy/src/casca/Ajustes.tsx`. As seções são as mesmas; a cara só decide onde cada uma fica |
| Quem entrou e a troca da chave de acesso | `conta/nos-ajustes.tsx` |
| O ? e o texto de cada tela | `cara/Ajuda.tsx`. Página nova sem texto não compila |
| O desenho | `cara/ajustes.css`, com toda regra presa a `.cara` |

## As regras

- **Ajuste novo entra numa aba e na tabela.** O `ajustes.test.tsx` compara as linhas daqui com as dele e cobra, nas duas caras, no máximo dois cliques e o valor da pessoa.
- **As cinco abas ficam montadas e só uma aparece:** um texto pela metade sobrevive à troca. Quem procura um botão num teste confere se ele está à vista.
- **Pelo menu abre em Sessões;** a volta das Novidades cai em Conta; quem liga a cara nova cai em Geral, diante do interruptor.
- **Sem o modo avançado,** A sua IA e Ligações dizem onde ele se liga.
- **Chave:** o app guarda uma só, a de acesso da conta, no cofre. Ela se troca saindo e entrando, em passos, e o valor nunca vai para a tela. O login de cada conta do Claude é da própria CLI.
- **O texto do ?** sai do que a tela faz neste app, em uma ou duas frases, e entra por cima: nada atrás dele se mexe.

## Como se prova

`scripts/linux/ajustes-app.mjs` faz o caminho no app de verdade: cada parte na aba da tabela, os controles da página antiga todos presentes, as escolhas iguais antes e depois, a ajuda de cada tela e a volta à página única. Nas regras de O que faz sem perguntar, mede em 1024, 1264 e 1600 que nenhum texto fica por cima de outro e que o clique em cada Revogar pega o da sua regra.

![A aba Sessões](ajustes/sessoes.png)

![A aba Conta](ajustes/conta.png)

![A ajuda de uma tela](ajustes/ajuda.png)
