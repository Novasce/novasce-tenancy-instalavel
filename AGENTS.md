# Tenancy instalável: para quem trabalha neste repositório

**O que é.** O Tenancy para Windows e Linux, do mesmo código: o mesmo produto do Tenancy para Mac (as sessões da IA da pessoa, o Agora, as Mensagens, as Máquinas, as notas), com a pele de cada sistema. A referência de comportamento é o app do Mac; a meta da 0.1 é a paridade com ele, área por área. Negócio, decisões e a ordem dos passos ficam no brain da Novasce, que é privado; aqui fica o que é preciso para mexer no código.

**Repositório público.** Qualquer pessoa lê. Nenhum segredo, token, chave, endereço interno, nome real do time ou de cliente, nem caminho de máquina. Ver [README.md](README.md) e [SEGURANCA.md](SEGURANCA.md).

## Stack

- **Tauri 2.** Tela em React 18 e TypeScript (Vite), Rust por baixo. WebView2 no Windows, WebKitGTK (runtime GNOME) no Linux.
- **Núcleos em TypeScript puro** em `pacotes/` (sem DOM e sem Node), um por contrato, testados com vitest contra os casos de `casos-de-prova/`.
- **Mãos em Rust:** o app em `apps/tenancy/src-tauri`; as mãos do host Linux (pty, processos por `/proc`, git, cofre) em `crates/maos-host`, que só compila no Linux; as do Windows (Job Object, ConPTY, Gerenciador de Credenciais) em `crates/maos-windows`, vazio fora do Windows.
- **Pacotes:** NSIS por usuário no Windows (sem pedir administrador); Flatpak no Linux, num remoto próprio da casa (OSTree assinado nas Pages deste repositório). Flathub não serve (o núcleo depende do host).

| Pasta | Para quê |
|---|---|
| `apps/tenancy/` | O app. `src/` é a tela; `src-tauri/` é o Rust do app; `test/` os testes da tela (jsdom) |
| `apps/sonda/` | App de teste das permissões do Flatpak. Nunca vira produto |
| `pacotes/` | Os núcleos: `tenancy` (API e papel), `pastas` (Para continuar e Envios), `sessoes` (tela da CLI, git, processos), `vault`, `registro`, `listas`, `comecar` (estrutura das notas, persona e pedido de boas-vindas do Começar), `casos` (o conferidor dos casos) e `dia` (caducou). Os testes do `dia` e os do lote no `tenancy` leem os casos de `arquivados/` |
| `casos-de-prova/` | Os casos em JSON que este app e o do Mac passam igual. Formato e famílias no [README da pasta](casos-de-prova/README.md) |
| `crates/maos-host/` | As mãos do host Linux |
| `crates/maos-windows/` | As mãos do Windows; os testes em `tests/` são os portões W2, W3, W4 e W7 |
| `scripts/windows/` | O roteiro do W1 (instalar, desinstalar e reinstalar), rodado no CI |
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
cd apps/tenancy && npx tauri dev     # o app aberto; hoje sempre com a mão de ensaio (a de verdade entra no P3)
```

## O portão local (o PR se prova com ele)

1. `npm run typecheck` e `npm test` verdes.
2. Mexeu em `casos-de-prova/`: `npm test -w pacotes/casos` verde e o pacote dono do contrato verde.
3. Mexeu no Rust: `cargo test --locked -p tenancy`; no Linux, `--workspace`.
4. `gitleaks` sem vazamento (o CI roda em todo o histórico).
5. Tela mudou: o autoteste de geometria (CI, job `autoteste`) com zero deslocamento, e poucas fotos dos estados no PR.

O CI deste repositório (público, sem custo) roda em todo PR: `segredos`, `web`, `sonda`, `app`, `windows` (testes do Rust e o instalador NSIS sem assinatura, como artefato) e `autoteste`. O PR se prova com o portão local e o CI verde.

## Como sobe

- **Merge** é de quem é dono do produto, com o OK no contexto do PR.
- **Canal de teste:** o workflow `canal-teste` (à mão) publica a sonda no canal assinado. O `pacote-linux-teste` (à mão) monta o `.flatpak` do app como artefato, sem assinar nem publicar.
- **Windows:** o instalador NSIS sai como artefato do job `windows`. Assinado só quando o certificado existir; até lá, o SmartScreen avisa.
- **Versão:** em `apps/tenancy/src-tauri/tauri.conf.json` e no `metainfo.xml` do Flatpak.

## Armadilhas

- **Caso muda primeiro.** Quando um comportamento comum muda, o JSON em `casos-de-prova/` muda primeiro, os dois códigos depois. O repositório do Mac guarda uma cópia fixada das famílias comuns: mudou caso de `api`, `brain` ou `cli`, o PR diz que a cópia do Mac precisa ser puxada.
- **Família e `mac` andam juntos.** `api`, `brain` e `cli` levam `mac: passa` ou `pendente: <motivo>`; `instalavel` leva `mac: fora`. O conferidor recusa a mistura. Caso que caducou vai para `casos-de-prova/arquivados/`, nunca é apagado.
- **"Caminho menor" nos casos é pela ordem dos pontos de código, não pelo tamanho:** no `CP-EST-04`, o apelido repetido acha `Guias/Guia velha.md` (o espaço vem antes do ponto), não `Guias/Guia.md`. O `pacotes/comecar` usa `porPontosDeCodigo` em todo desempate.
- **Os testes leem os casos por `import.meta.glob`,** sem `fs` do Node: pasta nova de contrato precisa entrar no glob do pacote que a lê.
- **`crates/maos-host` é só Linux** (`/proc`, `libc::kill`, permissão 0600). No Windows, `cargo test --workspace` não compila: use `-p tenancy`.
- **Config do Windows:** o `tauri.windows.conf.json` liga o empacotamento só no Windows (o Tauri junta esse arquivo sozinho). No Linux o app sai com `--no-bundle` e o pacote é o Flatpak. O NSIS precisa do `icons/icon.ico`.
- **Flatpak no contêiner do CI:** `--disable-rofiles-fuse`; o `xdg-state` não existe lá (use `~/.local/state/...`).
- **WebKitGTK sem tela (xvfb):** `WEBKIT_DISABLE_DMABUF_RENDERER=1` e `LIBGL_ALWAYS_SOFTWARE=1`, senão a janela sai preta.
- **Nome na tela é o do Mac de hoje:** Agora, Sessões, Mensagens, Máquinas, Ferramentas, Começar. No código, `bancada` continua o nome interno das sessões (como no Mac).
- **Fim de linha:** o `.gitattributes` força LF em todo checkout, também no Windows; sem ele, o git do Windows troca para `\r\n` e os testes que leem arquivo do repositório (`include_str!`, as telas `.txt` dos casos) quebram.
- **Texto e caminho:** fim de linha `\r\n` conta como uma quebra; nomes em NFC antes de comparar; caminho com espaço e acento em todo teste de arquivo.
- **ConPTY pergunta pelo cursor ao abrir** (`ESC [ 6 n`) e não segue até ouvir a resposta: quem lê a saída responde `ESC [ 1 ; 1 R` (`maos_windows::terminal`). Sem isso, nada chega do programa.
- **Sessão no Windows é um Job Object:** o processo nasce suspenso (`CREATE_SUSPENDED`), entra no job e só então anda; o Ctrl+Break chega ao grupo (`CREATE_NEW_PROCESS_GROUP`), mas o PowerShell e o `ping` não saem com ele, e o prazo de 3 s força pelo `TerminateJobObject`. O Ctrl+Break só chega a quem divide o console: o app (sem console) pede pelo terminal da sessão, o Ctrl+C escrito no ConPTY (P3).
- **Pasta acima de 260 caracteres:** criar, gravar e ler passam (o Rust usa o caminho longo sozinho), mas um programa não abre com a pasta de trabalho lá dentro (`os error 267`, medido no W7): a sessão precisa de outro jeito para essas pastas.
- **O instalador por outra conta no CI** (`Start-Process -Credential`) herda o ambiente do runner: o `LOCALAPPDATA` aponta para a pasta dele e o NSIS sai com 0 sem instalar ("Access is denied"). O W1 confere pela conta do runner (manifesto `asInvoker`, só HKCU, desinstalar e reinstalar) e por uma conta padrão com acento, com o ambiente dela posto à mão antes do instalador.
- **No CI do Windows, `--no-fail-fast`:** sem ele, o cargo para no primeiro arquivo de teste que falha e os outros portões nem rodam.

## Convenções

- Português do Brasil no código que a pessoa lê e nos comentários. Na tela: sem travessão nem ponto do meio, fato antes de metáfora, sem número de versão.
- Trocar de estado não muda a geometria: reservar espaço, preferir cor, fundo, contorno e sombra.
- Nomes fictícios em caso, ensaio e teste; domínio `exemplo.invalid` em todo endereço; relógio e fuso explícitos em todo caso.
- Endereço de serviço (a API do Tenancy, o canal) é configuração, nunca constante.
- Lição técnica nova deste código entra aqui, no mesmo PR.
