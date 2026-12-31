# Tenancy instalável: para quem trabalha neste repositório

**O que é.** O Tenancy para Windows e Linux, do mesmo código: o mesmo produto do Tenancy para Mac (as sessões da IA da pessoa, o Agora, as Mensagens, as Máquinas, as notas), com a pele de cada sistema. A referência de comportamento é o app do Mac; a meta da 0.1 é a paridade com ele, área por área. Negócio, decisões e a ordem dos passos ficam no brain da Novasce, que é privado; aqui fica o que é preciso para mexer no código.

**Repositório público.** Qualquer pessoa lê. Nenhum segredo, token, chave, endereço interno, nome real do time ou de cliente, nem caminho de máquina. Ver [README.md](README.md) e [SEGURANCA.md](SEGURANCA.md).

## Stack

- **Tauri 2.** Tela em React 18 e TypeScript (Vite), Rust por baixo. WebView2 no Windows, WebKitGTK (runtime GNOME) no Linux.
- **Núcleos em TypeScript puro** em `pacotes/` (sem DOM e sem Node), um por contrato, testados com vitest contra os casos de `casos-de-prova/`.
- **Mãos em Rust:** o app em `apps/tenancy/src-tauri`; o que as mãos têm em comum (o protocolo, o servidor das sessões, arquivos, git e CLIs) em `crates/maos-comum`; o que é do Linux (`/proc`, sinais, cofre) em `crates/maos-host`, que só compila no Linux; o que é do Windows (Job Object, ConPTY, Gerenciador de Credenciais) em `crates/maos-windows`, vazio fora do Windows.
- **Pacotes:** NSIS por usuário no Windows (sem pedir administrador); Flatpak no Linux, num remoto próprio da casa (OSTree assinado nas Pages deste repositório). Flathub não serve (o núcleo depende do host).

| Pasta | Para quê |
|---|---|
| `apps/tenancy/` | O app. `src/` é a tela; `src-tauri/` é o Rust do app; `test/` os testes da tela (jsdom) |
| `apps/sonda/` | App de teste das permissões do Flatpak. Nunca vira produto |
| `pacotes/` | Os núcleos: `tenancy` (API e papel), `agora` (o que espera a pessoa, a agenda, a semana, Uma por vez e o plano de Fechar o dia), `relatorio` (as horas, os trechos, o preço e o limite das contas), `quadro` (recorte, vistas, lista, Review, o cartão e as duas escritas dele), `mensagens` (as Conversas da empresa), `atualizar` (a versão nova e as Novidades), `pastas` (Para continuar e Envios), `sessoes` (tela da CLI, git, processos), `vault`, `notas` (a árvore, a busca, renomear com os links e o caderno, que é quem grava), `editor` (o CodeMirror do app do Mac, em JS), `registro`, `listas`, `comecar` (estrutura das notas, persona e pedido de boas-vindas do Começar), `casos` (o conferidor dos casos) e `dia` (caducou). Os testes do `dia` e os do lote no `tenancy` leem os casos de `arquivados/` |
| `casos-de-prova/` | Os casos em JSON que este app e o do Mac passam igual. Formato e famílias no [README da pasta](casos-de-prova/README.md) |
| `crates/maos-comum/` | O protocolo entre a tela e as mãos, o servidor das sessões e o cliente do ajudante |
| `crates/maos-host/` | As mãos do host Linux e o ajudante (`maos-host servir`) |
| `crates/maos-windows/` | As mãos do Windows; os testes em `tests/` são os portões W2, W3, W4 e W7 e as sessões do P3 |
| `scripts/linux/` | As provas no app de verdade, dirigido pelo WebKitWebDriver (as sessões do P3, o entrar com a conta, as Notas e as Mensagens), e a CLI de mentira que as provas usam (também no Windows) |
| `scripts/windows/` | O W1 (instalar, desinstalar e reinstalar) e a atualização, rodados no CI |
| `scripts/publicar/` | A versão que só sobe e o `latest.json` do Windows |
| `flatpak/` | Manifestos, canal de teste e a chave pública do canal |

## Comandos

```bash
npm ci --no-audit --no-fund          # dependências (Node 22)
npm test                             # todos os pacotes e a tela
npm test -w pacotes/casos            # só o conferidor dos casos
npm run typecheck                    # tipos de todos os pacotes
npm run build -w apps/tenancy        # a tela (tsc e vite)
cargo test --locked -p tenancy       # o Rust do app (Linux, Windows e macOS)
cargo test --locked --workspace      # o Rust do app e das mãos (só Linux)
cargo test --locked --no-fail-fast -p maos-windows -- --nocapture --test-threads=1   # W2, W3, W4 e W7 (só Windows)
cd apps/tenancy && npx tauri dev     # o app aberto, com a mão de verdade
cd apps/tenancy && npx tauri dev -- -- --ensaio   # com a mão de ensaio, dados fictícios
cargo build -p maos-host && npm run prova:mao -w apps/tenancy   # a Bancada sobre o ajudante de verdade (só Linux)
xvfb-run -a -s "-screen 0 1700x1100x24" node scripts/linux/p3-app.mjs <pasta das fotos>   # o app de verdade (só Linux)
xvfb-run -a -s "-screen 0 1700x1100x24" dbus-run-session -- node scripts/linux/entrar-app.mjs <pasta das fotos>   # entrar com a conta, com servidor falso (só Linux)
```

## As mãos

A tela fala um protocolo só (`crates/maos-comum/src/protocolo.rs`, `apps/tenancy/src/mao/host.ts`). Quem responde muda com o lugar: no Windows e no Linux fora do Flatpak, o servidor roda dentro do app (`direta`); no Flatpak, o app chama o **ajudante** no sistema pelo `flatpak-spawn --host` (`ajudante`), primeiro o da imagem (`/usr/libexec/novasce/maos-host`), depois o do pacote (`/app/libexec/maos-host`, estático). Os dois dizem o número do protocolo no `maos-host versao`: mudou a forma de um pedido, ou nasceu um, o `PROTOCOLO` sobe. A mão de ensaio fica com `--ensaio`, `--autoteste`, o navegador e os testes.

## A conta e a rede

- **Entrar** (`pacotes/tenancy/src/conta.ts`, sem tela; `apps/tenancy/src/conta/`, a tela): login, chave de acesso no cofre, `GET /auth/me`, `GET /lines/minhas`, prazo pelo `exp`, 401 vence a sessão, 403 não desloga. Todo pedido novo à API sai por `Conta.pedir`, que confere o prazo e põe o `X-Linha` só nas rotas de `rotaPorLinha`.
- **A janela não alcança a rede** (CSP): o pedido sai do Rust (`src-tauri/src/api.rs`), só para o endereço da configuração, sem seguir desvio e com os cabeçalhos de uma lista fechada.
- **O endereço da API é configuração,** nesta ordem: a variável `TENANCY_API`; `~/.config/novasce/tenancy.json` (no Windows, `%APPDATA%\Novasce\tenancy.json`) com `{"api": "https://…/api/v1"}`; e o que o pacote trouxer, se foi montado com `TENANCY_API` no ambiente. Nas montagens do CI ele vem da variável `TENANCY_API` do repositório (Settings, Variables), nunca do código; no Flatpak, passa pelo arquivo `flatpak/endereco-da-api`, que o git ignora. O do web segue igual, com `TENANCY_WEB` e `flatpak/endereco-do-web`. Só `https`, ou `http` neste computador. Sem ele, a tela de entrar diz o que falta.
- **O Agora** (`pacotes/agora`, `apps/tenancy/src/agora/`): a página inicial de quem entrou. Só lê: `LeituraDoAgora` recebe uma função que só faz GET, cada fonte tem o seu estado, a falha de uma não apaga as outras, e "Nada espera você" só sai quando tudo respondeu. O que grava se resolve no Tenancy web, aberto no navegador pelo endereço da configuração (`TENANCY_WEB`, ou `web` no mesmo `tenancy.json`, ou o que o pacote trouxer); sem ele, esses botões ficam apagados. `Fechar o dia` só mexe neste computador. O dinheiro da semana (`GET /finance/semanas`) só é pedido para ADMIN ou FINANCEIRO da Casa.
- **O Quadro** (`pacotes/quadro`, `apps/tenancy/src/quadro/`): a lista com vista, filtros e página no servidor, a Review só para ler e o cartão aberto. Só duas escritas, em `escrita.ts`: `PATCH /tasks/:id/status` (entre Backlog e Fazendo, com Desfazer) e `POST /tasks/:id/comments` (sempre `INTERNAL`). Um clique manda no máximo um pedido que grava, nada se repete sozinho, e resposta que não chegou vira dúvida: as escritas daquele cartão travam até uma leitura nova dizer se gravou. Escrita nova segue o mesmo caminho e ganha cena no `CP-QUA-05`.
- **As Mensagens** (`pacotes/mensagens`, `apps/tenancy/src/mensagens/`): [docs/mensagens.md](docs/mensagens.md), com cada pedido e quando sai. Escrever segue o caminho do Quadro, com a `clientKey` da API; lida só com a conversa à vista e o foco na janela; tipo de conversa desconhecido é de fora da empresa e só se lê. O texto de uma mensagem entra na tela só como texto, e nada dele vai para uma sessão sem a pessoa mandar.
- **Os grupos, as contas do Claude e o tema das ferramentas:** [docs/sessoes.md](docs/sessoes.md), com a lista do que a tela grava fora do app. O login de uma conta nunca se lê, copia nem mostra.
- **O Relatório** (`pacotes/relatorio`): [docs/relatorio.md](docs/relatorio.md), com cada campo que se lê dos registros das CLIs. Nunca o texto de uma conversa, e nada se grava.
- **Para continuar e Envios:** [docs/pastas.md](docs/pastas.md), com cada escrita na fila e como se desfaz. O app não manda mensagem a ninguém; linha do `ORDEM.txt` só sai por igualdade de texto, nunca pelo número.
- **As Notas** (`pacotes/notas`, `pacotes/editor`, `apps/tenancy/src/notas/`): [docs/notas.md](docs/notas.md), com cada escrita e como volta. Só o `Caderno` grava nota. O que ainda não foi ao disco tem cópia na pasta de dados do app, para o texto voltar se ele cair. O texto de uma nota é de qualquer origem: entra na tela só por `textContent`, e o clique num link só avisa o app.
- **A atualização e as Novidades:** [docs/atualizacao.md](docs/atualizacao.md). O app nunca instala sozinho, diz o que fecha antes de fechar, não desce de versão e recusa pacote sem origem conferida. Permissão nova no manifesto do Flatpak impede quem já tem o app de atualizar por ele.
- **Duas contas no mesmo cofre** (`novasce`): `tenancy-pessoa` é o login do Novasce OS, que o app só lê; `tenancy-sessao` é a chave da conta do app, a única que os pedidos `cofre-*` alcançam. Uma nunca grava por cima da outra.

## O portão local (o PR se prova com ele)

1. `npm run typecheck` e `npm test` verdes.
2. Mexeu em `casos-de-prova/`: `npm test -w pacotes/casos` verde e o pacote dono do contrato verde.
3. Mexeu no Rust: `cargo test --locked -p tenancy`; no Linux, `--workspace`. Mexeu nas mãos ou nas sessões: também `npm run prova:mao -w apps/tenancy` (Linux). Em `crates/maos-windows`, `cargo check -p maos-windows --tests --target x86_64-pc-windows-gnu` confere a compilação a partir do Linux.
4. `gitleaks` sem vazamento (o CI roda em todo o histórico).
5. Tela mudou: o autoteste de geometria (CI, job `autoteste`) com zero deslocamento, e poucas fotos dos estados no PR.

O CI deste repositório (público, sem custo) roda em todo PR: `segredos`, `web`, `sonda`, `app`, `windows` (testes do Rust e o instalador NSIS sem assinatura, como artefato) e `autoteste`. O PR se prova com o portão local e o CI verde.

## Como sobe

- **Merge** é de quem é dono do produto, com o OK no contexto do PR.
- **Canal de teste:** o workflow `canal-teste` (à mão) publica a sonda no canal assinado. O `pacote-linux-teste` (à mão) monta o `.flatpak` do app como artefato, sem assinar nem publicar.
- **Versão pública:** `publicar-windows` (deixa um rascunho) e `publicar-linux` (vai direto ao canal), à mão, só da `main`. O que cada um precisa está em [docs/atualizacao.md](docs/atualizacao.md).
- **Windows:** o instalador NSIS sai como artefato do job `windows`. Assinado só quando o certificado existir; até lá, o SmartScreen avisa.
- **Versão:** em `apps/tenancy/src-tauri/tauri.conf.json` e no `metainfo.xml` do Flatpak.

## Armadilhas

- **Caso muda primeiro.** Quando um comportamento comum muda, o JSON em `casos-de-prova/` muda primeiro, os dois códigos depois. O repositório do Mac guarda uma cópia fixada das famílias comuns: mudou caso de `api`, `brain` ou `cli`, o PR diz que a cópia do Mac precisa ser puxada.
- **Família e `mac` andam juntos.** `api`, `brain` e `cli` levam `mac: passa` ou `pendente: <motivo>`; `instalavel` leva `mac: fora`. O conferidor recusa a mistura. Caso que caducou vai para `casos-de-prova/arquivados/`, nunca é apagado.
- **"Caminho menor" nos casos é pela ordem dos pontos de código, não pelo tamanho:** no `CP-EST-04`, o apelido repetido acha `Guias/Guia velha.md` (o espaço vem antes do ponto), não `Guias/Guia.md`. O `pacotes/comecar` usa `porPontosDeCodigo` em todo desempate.
- **Os testes leem os casos por `import.meta.glob`,** sem `fs` do Node: pasta nova de contrato precisa entrar no glob do pacote que a lê.
- **`crates/maos-host` é só Linux** (`/proc`, `libc::kill`, permissão 0600). No Windows, `cargo test --workspace` não compila: use `-p tenancy`.
- **Config do Windows:** o `tauri.windows.conf.json` liga o empacotamento só no Windows (o Tauri junta esse arquivo sozinho). No Linux o app sai com `--no-bundle` e o pacote é o Flatpak. O NSIS precisa do `icons/icon.ico`.
- **O SDK do Flatpak não traz a `libm` estática:** o ajudante (`crt-static`) liga contra uma vazia, feita no manifesto. O `cargo build` fora do Flatpak não acusa isso; mexeu nas mãos ou no manifesto, rode o `pacote-linux-teste`.
- **Flatpak no contêiner do CI:** `--disable-rofiles-fuse`; o `xdg-state` não existe lá (use `~/.local/state/...`).
- **WebKitGTK sem tela (xvfb):** `WEBKIT_DISABLE_DMABUF_RENDERER=1` e `LIBGL_ALWAYS_SOFTWARE=1`, senão a janela sai preta.
- **Nome na tela é o do Mac de hoje:** Agora, Sessões, Mensagens, Máquinas, Ferramentas, Começar. No código, `bancada` continua o nome interno das sessões (como no Mac).
- **Fim de linha:** o `.gitattributes` força LF em todo checkout, também no Windows; sem ele, o git do Windows troca para `\r\n` e os testes que leem arquivo do repositório (`include_str!`, as telas `.txt` dos casos) quebram.
- **Texto e caminho:** fim de linha `\r\n` conta como uma quebra; nomes em NFC antes de comparar; caminho com espaço e acento em todo teste de arquivo.
- **Arquivo se lê e se muda sempre com a raiz** (`crates/maos-comum/src/dentro.rs`; `lerDentro`, `trocarDentro`, `moverDentro` e `apagarDentro` em `pacotes/pastas`): a mão abre, confere pelo que está aberto e faz, num pedido só. Resolver o caminho num pedido e usar em outro deixa trocar o atalho no meio. Mudar um arquivo que outro também muda (as regras, o exclude, o dia do envio) é `alterarDentro`, que recomeça se alguém gravou antes. Não criar pedido de arquivo sem raiz.
- **A sessão tem uma vez** (`naVez`, em `bancada.ts`): abrir, reabrir, dividir e encerrar passam por ela. "Ainda tem algo rodando?" é `viva(s)` (o painel principal, o do lado e o que não saiu nem à força), nunca `s.terminal`. O teste das ordens sorteadas (`segunda-rodada.test.tsx`) cobra que nada fique rodando sem uma sessão que o encerre: ação nova da Bancada entra no sorteio.
- **"A última conversa" da CLI é da pasta, não da sessão** (`--continue`, `resume --last`): com outra sessão da mesma IA, conta e pasta, retomar abre a lista da CLI (`divideAConversa`, em `guardas.ts`).
- **Nome de branch de sessão se repete entre repositórios** (`sessao-1-<dia>`): comparar sempre junto com o repositório (`repositorioDe`, a pasta `.git` comum).
- **O pedido entra pelo terminal, como colagem marcada** (`entrega.ts`), depois que a CLI mostra a caixa livre; nunca pelos argumentos. A pasta só fica em `continuados` se a CLI recebeu. O Claude Code troca o tab por quatro espaços ao colar, e o ConPTY leva 20 s para 256 KB (no Linux, 1 s).
- **Pid se confere e se usa pelo mesmo descritor:** `pidfd` no Linux, o handle do `OpenProcess` no Windows. Conferir o início e depois agir pelo número deixa pegar outro processo.
- **ConPTY pergunta pelo cursor ao abrir** (`ESC [ 6 n`) e não segue até ouvir a resposta: quem lê a saída responde `ESC [ 1 ; 1 R` (`maos_windows::terminal`). Sem isso, nada chega do programa.
- **Início do processo no Linux é o `boot_id` mais os jiffies,** nunca o `btime`: ele muda de um segundo quando o relógio é acertado, e o sinal seria recusado. Zumbi (`Z`) não conta como vivo. Órfão, numa sessão gráfica, é adotado pelo `systemd --user`, não pelo pid 1.
- **A leitura do terminal espera a tela desenhar** (até 1 MB sem o `recebi`): quem escreve um ouvinte de `aoReceber` devolve a promessa de quando desenhou, senão o programa para. As teclas vão uma leva por vez, porque os pedidos do Tauri não têm ordem garantida.
- **O xterm só desenha uma vez:** ao voltar para a página, o elemento dele muda de casa (`abrirEm`); um segundo `open` não faz nada e o painel fica vazio.
- **O Codex deixa um servidor ao fundo** (`codex app-server`, compartilhado entre as sessões): fechar a sessão não o encerra, de propósito, e ele não é órfão do app.
- **Um app por pessoa** (`tauri-plugin-single-instance`): duas janelas gravariam a lista de sessões uma por cima da outra. No Flatpak, o nome no D-Bus precisa estar no manifesto (`--own-name`). O `--ensaio` abre ao lado.
- **Argumento acima de 128 KB no Linux (32 mil caracteres na linha do Windows) falha calado** no exec: a mão confere antes (`preparar`) e diz por quê.
- **App dirigido por WebDriver no Linux:** o `WebKitWebDriver` só entra com `TAURI_AUTOMATION=true` no ambiente; sem isso, criar a sessão trava calado.
- **CLI do npm no Windows é `.cmd`:** o `cmd` lê a linha de novo, então pedido com aspas ou mais de uma linha é recusado com a frase do porquê; com o `.exe` do instalador oficial passa inteiro.
- **Sessão no Windows é um Job Object:** pelo terminal, a raiz entra no job logo depois de nascer e os filhos que já houver entram atrás (o `portable-pty` não deixa nascer suspenso); fora do terminal (`SessaoNoJob`), o processo nasce suspenso (`CREATE_SUSPENDED`), entra no job e só então anda; o Ctrl+Break chega ao grupo (`CREATE_NEW_PROCESS_GROUP`), mas o PowerShell e o `ping` não saem com ele, e o prazo de 3 s força pelo `TerminateJobObject`. O Ctrl+Break só chega a quem divide o console: o app (sem console) pede pelo terminal da sessão, o Ctrl+C escrito no ConPTY (P3).
- **Nome de branch não entra em comando de shell:** o git aceita `'`, `$`, `;` e as aspas curvas, que o PowerShell lê como aspas. Vai o identificador do commit (`commitDaBranch`); pelo `mao.git`, que não tem shell, o nome passa.
- **O endereço de envio do git não é o de leitura** (`pushurl`, `pushInsteadOf`, mais de um destino): antes de um push, `git remote get-url --push --all origin`.
- **Ler arquivo segue atalho.** O que vai para a IA ou para a área de transferência sai de `lerDentro` (pacote `pastas`), que recusa o que aponta para fora do brain.
- **Senha e chave de acesso** não vão a log, arquivo nem argumento de processo: o `secret-tool` recebe o valor pela entrada, o `Debug` do pedido não o mostra (`Segredo`) e os erros da rede têm frases fixas. A prova que olha isso no app de verdade é o `entrar-app.mjs`.
- **O efeito do filho corre antes do efeito do pai:** a página lê no `useEffect` dela, e quem diz à fonte quem está na conta (no App) precisa ser `useLayoutEffect`; com `useEffect`, a conta que só se confirma quando a rede volta deixa a página vazia.
- **A pasta `rascunhos/` tem dois donos,** as Notas e as Mensagens (`mensagens.rascunho`): cada um filtra o seu (`mensagens/guarda.ts`). Quem lê tudo sem filtrar põe de lado o arquivo do outro como ilegível.
- **O CSS de página perde para o `estilo.css`,** que o `main.tsx` importa depois do App: regra que muda o que `.pagina` já define precisa das duas classes (`.pagina.mensagens`).
- **O `secret-tool` prefere calar:** sem chaveiro, trancado ou sem nada guardado, ele sai com 1 do mesmo jeito. Por isso o cofre grava e confere lendo de volta, e só então apaga a cópia antiga; a reserva 0600 vale quando o chaveiro não guarda.
- **O Gerenciador de Credenciais do Windows guarda até 2.560 bytes** (1.280 letras em UTF-16): uma chave de acesso maior não entra, e a pessoa fica dentro até fechar o app, com o aviso.
- **O banco das sessões é texto puro:** comando livre não vai para o disco (`linhaDe`), porque pode ter uma chave.
- **Pasta acima de 260 caracteres:** criar, gravar e ler passam (o Rust usa o caminho longo sozinho), mas um programa não abre com a pasta de trabalho lá dentro (`os error 267`, medido no W7): a sessão abre pelo nome curto (8.3) da pasta e, no disco que não tem, diz por que não abre (`sistema::pasta_que_abre`).
- **O instalador por outra conta no CI** (`Start-Process -Credential`) herda o ambiente do runner: o `LOCALAPPDATA` aponta para a pasta dele e o NSIS sai com 0 sem instalar ("Access is denied"). O W1 confere pela conta do runner (manifesto `asInvoker`, só HKCU, desinstalar e reinstalar) e por uma conta padrão com acento, com o ambiente dela posto à mão antes do instalador.
- **No CI do Windows, `--no-fail-fast`:** sem ele, o cargo para no primeiro arquivo de teste que falha e os outros portões nem rodam.

## Convenções

- Português do Brasil no código que a pessoa lê e nos comentários. Na tela: sem travessão nem ponto do meio, fato antes de metáfora, sem número de versão.
- Trocar de estado não muda a geometria: reservar espaço, preferir cor, fundo, contorno e sombra.
- Nomes fictícios em caso, ensaio e teste; domínio `exemplo.invalid` em todo endereço; relógio e fuso explícitos em todo caso.
- Endereço de serviço (a API do Tenancy, o canal) é configuração, nunca constante.
- Lição técnica nova deste código entra aqui, no mesmo PR.
