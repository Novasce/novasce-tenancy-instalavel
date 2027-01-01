# Casos de prova

Um contrato, dois códigos: o Tenancy para Mac (Swift) e este app (TypeScript) passam os mesmos casos. Cada caso é um arquivo JSON nesta pasta, lido pelo vitest aqui e por um teste do Mac.

## Formato

| Campo | O que é |
|---|---|
| `id` | Código do caso, como `CP-ENV-07` |
| `contrato` | O assunto, pelo prefixo do id (tabela abaixo) |
| `regra` | A regra em uma frase |
| `relogio` | A hora do caso, ISO 8601 com fuso |
| `fuso` | O fuso usado nas contas de data |
| `entrada` | Arquivos, respostas de rede e parâmetros |
| `esperado` | O resultado |
| `familia` | Quem lê: `api`, `brain` ou `cli` (as três famílias que o Mac também lê) ou `instalavel` (só este app). Cada contrato tem uma família só |
| `mac` | Nas três famílias comuns: `passa` (o teste do Mac roda e passa) ou `pendente: <motivo>` (o Mac roda e espera a falha). Na `instalavel`: `fora` |

Telas de terminal ficam em `.txt` ao lado do caso que as usa.

O arquivo se chama `<id>.json` e fica na pasta do contrato. O formato está em [esquema.json](esquema.json); a lista de ids que precisam existir, em [ids.json](ids.json), tirada das tabelas de casos da spec.

| Prefixo | Contrato | Pasta |
|---|---|---|
| `CP-API` | `api` | `api/` |
| `CP-PAP` | `papel` | `papel/` |
| `CP-AGO` | `agora` | `agora/` |
| `CP-QUA` | `quadro` | `quadro/` |
| `CP-VLT` | `vault` | `vault/` |
| `CP-ESP` | `espacos` | `espacos/` |
| `CP-CNV` | `canvas` | `canvas/` |
| `CP-TEL` | `tela` | `tela/` |
| `CP-GIT` | `git` | `git/` |
| `CP-PRC` | `processos` | `processos/` |
| `CP-CON` | `continuar` | `continuar/` |
| `CP-ENV` | `envios` | `envios/` |
| `CP-ATU` | `versao` | `versao/` |
| `CP-DES` | `desfazer` | `desfazer/` |
| `CP-LNK` | `links` | `links/` |
| `CP-REG` | `registro` | `registro/` |
| `CP-LST` | `lista` | `lista/` |
| `CP-INS` | `atualizacao` | `atualizacao/` |
| `CP-NOV` | `novidades` | `novidades/` |
| `CP-EST` | `estrutura` | `estrutura/` |
| `CP-PER` | `persona` | `persona/` |
| `CP-BOA` | `boas-vindas` | `boas-vindas/` |
| `CP-GRP` | `grupos` | `grupos/` |
| `CP-MSG` | `mensagens` | `mensagens/` |
| `CP-ESC` | `escolha` | `escolha/` |

## Famílias

Decisão de 28/11/2026 (spec do instalável v0.2, seção 4): só três famílias são comuns ao Tenancy para Mac e a este app, porque mudam pouco e valem igual nos dois códigos.

| Família | Contratos |
|---|---|
| `api` | `api`, `papel`, `agora`, `quadro`, `versao` |
| `brain` | `vault`, `espacos`, `canvas`, `continuar`, `envios`, `links`, `estrutura`, `persona`, `boas-vindas`, `grupos` |
| `cli` | `tela` |
| `instalavel` | `git`, `processos`, `registro`, `desfazer`, `lista`, `atualizacao`, `novidades`, `mensagens`, `escolha` |

O que caducou mora em [arquivados/](arquivados/README.md), fora do conferidor.

## Conferir

`npm test -w pacotes/casos` lê todos os JSON desta pasta, menos os de `arquivados/`, e falha com formato errado, nome de arquivo diferente do id, prefixo de outro contrato, família que não é a do contrato, `mac` que não combina com a família, id repetido ou id fora do `ids.json`. Os arquivados têm conferência própria: cada um leva `familia: "arquivado"` e está no campo `arquivados` do `ids.json`. Cada pacote de núcleo lê os casos da sua pasta e confere o comportamento.

Quando o `esperado` traz `arquivos`, valem os arquivos que o contrato do caso toca. Arquivo que outro contrato grava no mesmo passo (no Mac, a marca `.ia/rotinas-semeadas` e o `rotinas/Leia-me.md` da semeadura das rotinas) fica fora da comparação.

## A família formatos do brain (onboarding conversado)

Os casos `CP-EST`, `CP-PER` e `CP-BOA` são da spec do onboarding conversado (brain da Novasce, `produtos/tenancy-onboarding-conversado-spec.md`, seção 7). A spec chamava o terceiro de `CP-BV-01`; aqui ele é `CP-BOA-01`, porque o id tem três letras. O Mac lê uma cópia deles (`Tests/Referencias/casos-de-prova/` no novasce-tenancy-macos, trazida pelo `Scripts/casos-do-instalavel.sh`).

**Estrutura (`CP-EST`).** O que vai à IA da Novasce quando a pessoa não tem assinatura. A entrada são todos os arquivos da pasta (não só os que o índice das notas conhece), com o texto e a hora em que mudaram; a saída é o objeto `estrutura`.
- O caminho chega relativo à pasta, sempre com `/` (a casca do Windows troca a `\`), e se compara em NFC: o disco pode devolver o nome decomposto (`Dia\u0301rio`), e ele é a mesma pasta que `Diário`. O alvo do link também se compara em NFC.
- O fim de linha `\r\n` vale como `\n` antes de ler a nota.
- Entra todo arquivo cujo caminho não tem parte que começa com ponto (`.ia`, `.obsidian`, `.trash`, `.rascunho.md`) nem parte igual a `node_modules`. A lista é desta regra e só muda aqui.
- `notas`: os arquivos que entram com a extensão `.md`, em qualquer caixa (`Outra.MD` conta). `canvas`: os `.canvas`.
- `pastas`: as pastas, em qualquer nível, no caminho de um arquivo que entra (a raiz não conta).
- `pastasMaisCheias`: até 20, com as notas que moram direto na pasta (sem as das pastas de dentro), sem as pastas sem nota; mais notas primeiro e, no empate, o caminho pela ordem dos pontos de código (`Zebra` antes de `abc`, que vem antes de `Água`). O nome é o caminho relativo, com `/`.
- `notasPorMes`: os 12 meses que terminam no mês do relógio, do mais antigo ao mais novo, no fuso do caso, cada nota no mês em que mudou pela última vez; mês sem nota leva 0.
- `links`: os pares distintos (nota de origem, nota de destino), com destino diferente da origem, entre notas que entram. Vale o link do Obsidian (`[[alvo]]`, `[[alvo#seção|apelido]]`, `![[alvo]]`) e o de Markdown `[texto](caminho.md)` sem `://`, com o `%20` decodificado. Não vale o que está no cabeçalho `---`, no bloco entre linhas de três crases nem no código em linha.
- O alvo do link (sem a seção, sem o apelido, sem o `.md`, sem os espaços das pontas) acha a nota sem diferença de maiúscula, nesta ordem: o caminho inteiro a partir da raiz; senão, as notas com o nome do arquivo igual à última parte do alvo e, quando o alvo tem `/`, só as que terminam com `/alvo.md` (`[[Ateliê/Peças]]` acha `Projetos/Ateliê/Peças.md`; `[[eria/Peças]]` não acha `Projetos/Galeria/Peças.md`), ficando a de menos pastas e, no empate, o caminho menor; senão, o apelido da propriedade `aliases`, ficando, no apelido repetido, a nota de caminho menor. O caminho do link de Markdown é lido a partir da raiz: `../` não acha nada.
- `diario`: alguma nota tem o nome `AAAA-MM-DD`.
- Nada mais sai: nenhum nome de arquivo, nenhum texto de nota. Só o nome de pasta sai, como a spec permite. O `CP-EST-02` lista em `naoAparece` o que não pode estar no JSON da saída.

**Persona (`CP-PER`).** A nota `.ia/persona.md` ganha o campo `nivel` (`nuncaUsei`, `navegador` ou `terminal`, os do passo 2 do Começar, com a caixa exata), escrito logo depois do `artigo` e só quando existe. Ler a nota com ou sem ele dá o mesmo nome, jeito, artigo e dono; nível de fora dos três (`Terminal` também) é lido como nenhum e não volta na escrita. A nota com `\r\n` lê igual e se escreve com `\n`. Até a 1.5.3, guardar a persona pelos Ajustes apaga o `nivel`: só as versões que leem o campo o guardam.

**Boas-vindas (`CP-BOA`).** O pedido que abre a sessão de boas-vindas: o texto da casa (sem os espaços das pontas), uma linha em branco, `## O que o app já sabe` com uma linha por fato e, havendo seções do manual, uma linha em branco e `## O manual do Tenancy` com cada seção em `### título` (o texto dela sem os espaços das pontas). Termina com uma quebra de linha. As linhas dos fatos, na ordem:
- Nome: `- Nome: <nome>, da conta do Tenancy.`; sem conta, `- Nome: sem conta do Tenancy; pergunte o nome.`; com conta e nome vazio, `- Nome: a conta do Tenancy não tem nome; pergunte o nome.`
- `- A sua IA: <produto>.`, com `claude` como Claude, `codex` como ChatGPT, `agy` como Gemini e outro id como veio.
- Notas: `novas` é `- Suas notas: a pasta Pessoal foi criada agora e ainda não tem notas.`; `existentes` é `- Suas notas: a pasta Pessoal já existia, com as notas da pessoa.`
- Com conta, `- Linhas: <lista>.` e `- Espaços: <lista>.`, com a lista vazia como `nenhuma` (linhas) e `nenhum` (espaços), um item sozinho e dois ou mais como `A, B e C`; sem conta, uma linha só: `- Linhas e espaços: nenhum, sem conta do Tenancy.`
- `- Sistema: <sistema>.`

## Os grupos (`CP-GRP`)

O `_meta/grupos.md` do brain, a lista de grupos que o Tenancy para Mac e este app leem e gravam. A entrada é o texto do arquivo e, quando há, as mudanças em ordem (`mudar`: `cor`, `produto`, `criar`, `renomear` e `juntar`, com o grupo e o valor); a saída é o texto inteiro depois delas, os nomes na ordem e, no `CP-GRP-01` e no `CP-GRP-07`, o que se lê dele. Mudança que não vale não muda nada, sem erro. Linha que o app não conhece fica como está e no mesmo lugar.

As regras saem em minúsculas e sem acento, com os caracteres especiais escapados como o Mac escapa (`/` vira `\/`). Os textos dos casos já estão na forma que o Mac escreve: onde a linha conhecida veio escrita de outro jeito (um espaço a mais, um `- ` na frente), o Mac a reescreve ao gravar, e este app a deixa como veio.

## O Agora (`CP-AGO`)

O que a API manda e o Agora mostra. A frente do Mac é, aqui, a linha da pessoa (o `slug` que a API devolve): `linha` nula é o que não é de nenhuma e aparece com qualquer escolha, no fim da etapa. Nas linhas do dia, `daCasa` diz o que é sempre da linha da Casa (o dinheiro e o funil); `endereco` é o caminho no Tenancy web. O item `espera` não vira linha: a Review vem do quadro. No `CP-AGO-08`, cada cartão diz o que se faz com ele daqui, e `comSessao` são os que têm sessão neste computador; no `CP-AGO-09`, `antes` e `depois` são como o cartão aparece na leitura.

## O Quadro (`CP-QUA`)

O recorte usa as chaves que o Tenancy web guarda numa vista (`pessoa`, `tipo`, `produto`, `cliente`, `etiqueta`, `prazo`, `prazoAte`, `repete`, `chamados`, `busca`); `pares` são os pares da query, em qualquer ordem. O dia do prazo é o do texto da API. No `CP-QUA-05`, `aoGravar` é a resposta ao pedido que grava e `depois` é como o cartão aparece na leitura seguinte: resposta que não chega nunca vira novo pedido, e só a leitura diz se gravou.

## As Mensagens (`CP-MSG`)

As Conversas da empresa. No `CP-MSG-01`, `CLIENTE` é um tipo que o app não conhece: conversa de tipo desconhecido vale como de fora da empresa e só se lê. No `CP-MSG-04`, `aoGravar` é a resposta ao pedido que grava e `gravou` diz se a mensagem ficou no servidor: resposta que não chega nunca vira novo pedido, e só a leitura diz se gravou. No `CP-MSG-07`, cada linha é um rascunho no disco (`onde` é a conversa, ou a conversa e a mensagem do fio); linha que o app não conhece fica como está.

## A escolha de quem responde (`CP-ESC`)

A tabela da regra que sugere a IA, o modelo e o esforço. `ias` diz quais estão instaladas e quanto do limite cada uma já usou (`usado` nulo: a CLI não diz); `sempreNoForte` são os assuntos que a pessoa marcou. `modelo` nulo é o padrão da CLI. A regra só sugere: que nada abre sem o toque da pessoa se prova na tela (`escolha.test.tsx`).

## Regras

- Só nomes fictícios. Nada do time, de cliente ou de sócio.
- Domínio `exemplo.invalid` em todo endereço.
- Relógio e fuso sempre explícitos. Nenhum caso depende da hora da máquina.
- Quando o comportamento muda, o caso muda primeiro e os dois códigos depois.
