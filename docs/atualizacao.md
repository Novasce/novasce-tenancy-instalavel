# A atualização e as Novidades

Três regras que o código não quebra: o app procura e baixa em segundo plano, mas **só instala quando a pessoa manda**; antes de encerrar uma sessão, **diz o que fecha**; e **nunca desce de versão** nem instala pacote sem origem conferida.

| Onde | O quê |
|---|---|
| `pacotes/atualizar` | A regra (`regra.ts`), a ordem dos passos (`maquina.ts`), as frases (`textos.ts`) e a leitura das notas (`novidades.ts`). Sem tela e sem sistema; os casos são os `CP-INS` e os `CP-NOV` |
| `apps/tenancy/src/casca/Versao.tsx`, `atualizar.tsx`, `Novidades.tsx` | O bloco Versão dos Ajustes, as faixas do pé e a página das Novidades |
| `apps/tenancy/src-tauri/src/atualizar/` | As mãos: `tauri_updater.rs` (Windows) e `flatpak.rs` (Linux) |
| `scripts/publicar/` | A versão que só sobe e o `latest.json`, com teste (`npm run test:publicar`) |

## Os dois modos

- **`ao-fechar` (Windows).** Acha, baixa e confere sozinho; o pacote espera na memória. No clique, as sessões se encerram, a lista se grava, o instalador NSIS abre e o app fecha.
- **`ao-lado` (Linux, Flatpak).** Acha e avisa; baixar é um clique, porque o próprio sistema pergunta. A versão nova fica instalada ao lado da aberta, que segue até a pessoa reabrir.
- **Sem canal.** O app montado sem endereço, o Flatpak instalado de um arquivo solto e o app fora do Flatpak no Linux não procuram nada, e os Ajustes dizem isso.

O clique vale para o que a pessoa leu: se uma sessão abriu ou uma pasta mudou desde que a faixa apareceu, a faixa se refaz e pede outro clique.

## Windows

O `tauri-plugin-updater` lê o `latest.json` das versões públicas deste repositório. O endereço (`TENANCY_ATUALIZAR`) e a parte pública da chave (`TENANCY_ATUALIZAR_CHAVE`) entram **na montagem**, nunca no uso: quem muda o ambiente da pessoa não troca a chave que confere o pacote.

- **`requireSignedVersion`** (em `tauri.windows.conf.json`): a versão vai dentro da assinatura. Sem isso, um `latest.json` torto poderia anunciar um número novo e entregar um pacote antigo, assinado de verdade.
- A CLI só assina com a parte pública em `plugins.updater.pubkey`; com ela vazia, a montagem para em "failed to decode pubkey". Por isso o workflow passa um arquivo de configuração a mais.
- A assinatura do atualizador não é a do Windows: sem o certificado, o SmartScreen continua avisando no primeiro instalador.
- Teste e prova que abrem o Tauri inteiro no Windows precisam do manifesto (`provas.manifest`, posto pelo `build.rs` em `tests/` e `examples/`). Dentro da biblioteca o cargo não deixa pôr.
- A prova no CI é o `scripts/windows/atualizar.ps1`: instala a versão de agora, recusa o pacote adulterado, não desce e troca pela nova.

## Linux

**Saber** é perguntar ao remoto pelo `flatpak` do sistema (`info` e `remote-info`, comparando os commits). O portal do Flatpak também avisa, mas só a cada 30 minutos, sem dizer a versão nem que a rede caiu.

**Instalar** é pelo portal (`org.freedesktop.portal.Flatpak`, `CreateUpdateMonitor` e `Update`): ele pergunta à pessoa na primeira vez (e guarda a resposta), confere a assinatura do remoto e recusa a versão que pede permissão a mais. Um `flatpak update -y` pelo sistema aceitaria a permissão nova calado: não usar.

- O `remote-info` não diz a versão. A publicação a escreve no assunto do commit (`--subject="Tenancy 0.2.0"`), que vai assinado, e é dali que o app lê; sem isso, a tela diz que o canal não respondeu direito.
- O remoto precisa conferir a assinatura: com `no-gpg-verify`, o app recusa antes de baixar.
- Permissão nova no manifesto quer dizer que quem já tem o app **não** atualiza por ele, só pela loja, e a tela diz isso. Pense nisso antes de mexer em `finish-args`.
- Reabrir: um `sh` no sistema espera a instância aberta sumir do `flatpak ps` e chama o `flatpak run`. Ele vai solto do `flatpak-spawn`: este mora dentro da instância, e à espera do comando ela nunca sumiria.
- Depois de atualizar, o Flatpak tira a pasta da versão aberta do lugar (vai para `.removed`). O ajudante já aberto continua servindo; um pedido que precisasse abrir outro ajudante falharia até reabrir o app.

## Publicar

Os dois workflows são à mão, só rodam na `main` e param antes de montar quando falta chave, falta endereço ou a versão não sobe.

- **`publicar-windows`**: precisa do segredo `TAURI_SIGNING_PRIVATE_KEY` (e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`) e da variável `TENANCY_ATUALIZAR_CHAVE`. Deixa um **rascunho** de versão; ninguém recebe nada até uma pessoa publicá-lo.
- **`publicar-linux`**: precisa do segredo `FLATPAK_GPG_PRIVADA`. Publica o app no canal, **direto para quem já tem**.

**Perder a chave do atualizador deixa todo app instalado sem atualizar:** ele só aceita a chave com que nasceu. Ela se guarda no gerenciador de senhas antes da primeira versão pública.

As Pages trocam o site inteiro a cada publicação. Por isso `publicar-linux` e `canal-teste` trazem antes o que o canal já tem (`flatpak/trazer-canal.sh`) e andam um por vez (`canal-flatpak`).

A versão que os dois recebem vale só para a montagem: depois de publicar, ela entra também nos dois arquivos do repositório, num PR.

## Novidades

`GET /apps/tenancy-linux/novidades` e `GET /apps/tenancy-windows/novidades`, pela conta. A tela mostra só até a versão instalada, sem número, e o texto da nota nunca vira endereço. O canal que a API ainda não conhece (400 ou 404) aparece como lista vazia.
