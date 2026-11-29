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
| `mac` | `passa`, ou `pendente: <motivo>` quando o Mac ainda não tem o comportamento |

Telas de terminal ficam em `.txt` ao lado do caso que as usa.

O arquivo se chama `<id>.json` e fica na pasta do contrato. O formato está em [esquema.json](esquema.json); a lista de ids que precisam existir, em [ids.json](ids.json), tirada das tabelas de casos da spec.

| Prefixo | Contrato | Pasta |
|---|---|---|
| `CP-API` | `api` | `api/` |
| `CP-PAP` | `papel` | `papel/` |
| `CP-DIA` | `dia` | `dia/` |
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
| `CP-LOT` | `lote` | `lote/` |
| `CP-LNK` | `links` | `links/` |
| `CP-REG` | `registro` | `registro/` |
| `CP-LST` | `lista` | `lista/` |
| `CP-EST` | `estrutura` | `estrutura/` |
| `CP-PER` | `persona` | `persona/` |
| `CP-BOA` | `boas-vindas` | `boas-vindas/` |

## Conferir

`npm test -w pacotes/casos` lê todos os JSON desta pasta e falha com formato errado, nome de arquivo diferente do id, prefixo de outro contrato, id repetido ou id fora do `ids.json`. Cada pacote de núcleo lê os casos da sua pasta e confere o comportamento.

Quando o `esperado` traz `arquivos`, valem os arquivos que o contrato do caso toca. Arquivo que outro contrato grava no mesmo passo (no Mac, a marca `.ia/rotinas-semeadas` e o `rotinas/Leia-me.md` da semeadura das rotinas) fica fora da comparação.

## A família formatos do brain (onboarding conversado)

Os casos `CP-EST`, `CP-PER` e `CP-BOA` são da spec do onboarding conversado (brain da Novasce, `produtos/tenancy-onboarding-conversado-spec.md`, seção 7). A spec chamava o terceiro de `CP-BV-01`; aqui ele é `CP-BOA-01`, porque o id tem três letras. O Mac lê uma cópia deles (`Tests/Referencias/casos-de-prova/` no novasce-tenancy-macos, trazida pelo `Scripts/casos-do-instalavel.sh`).

**Estrutura (`CP-EST`).** O que vai à IA da Novasce quando a pessoa não tem assinatura. A entrada são os arquivos da pasta, com o texto e a hora em que mudaram; a saída é o objeto `estrutura`.
- Entra todo arquivo cujo caminho não tem parte que começa com ponto (`.ia`, `.obsidian`, `.trash`, `.rascunho.md`) nem parte na lista fixa `node_modules`, `.build`, `.next`, `.venv`, `.worktrees`.
- `notas`: os `.md` que entram. `canvas`: os `.canvas` que entram.
- `pastas`: as pastas, em qualquer nível, no caminho de um arquivo que entra (a raiz não conta).
- `pastasMaisCheias`: até 20, com as notas que moram direto na pasta (sem as das pastas de dentro), sem as pastas sem nota; mais notas primeiro e, no empate, o caminho pela ordem dos pontos de código (`Zebra` antes de `abc`, que vem antes de `Água`). O nome é o caminho relativo, com `/`.
- `notasPorMes`: os 12 meses que terminam no mês do relógio, do mais antigo ao mais novo, no fuso do caso, cada nota no mês em que mudou pela última vez; mês sem nota leva 0.
- `links`: os pares distintos (nota de origem, nota de destino) em que a origem liga a outra nota que existe. Vale o link do Obsidian (`[[nome]]`, `[[caminho]]`, `[[nome#seção|apelido]]`, `![[nota]]`) e o de Markdown para `.md`, fora do bloco e do código em linha; o destino se acha pelo caminho, depois pelo nome (o mais perto da raiz) e depois pelo apelido, sem diferença de maiúscula. Link para a própria nota, para anexo ou para nota que não existe não conta.
- `diario`: alguma nota tem o nome `AAAA-MM-DD`.
- Nada mais sai: nenhum nome de arquivo, nenhum texto de nota. O `CP-EST-02` lista em `naoAparece` o que não pode estar no JSON da saída.

**Persona (`CP-PER`).** A nota `.ia/persona.md` ganha o campo `nivel` (`nuncaUsei`, `navegador` ou `terminal`, os do passo 2 do Começar), escrito logo depois do `artigo` e só quando existe. Ler a nota com ou sem ele dá o mesmo nome, jeito, artigo e dono; nível de fora dos três é lido como nenhum e não volta na escrita.

**Boas-vindas (`CP-BOA`).** O pedido que abre a sessão de boas-vindas: o texto da casa (sem os espaços das pontas), uma linha em branco, `## O que o app já sabe` com uma linha por fato (nome, a sua IA pelo nome do produto, as notas novas ou que já existiam, linhas, espaços e sistema) e, havendo seções do manual, `## O manual do Tenancy` com cada seção em `### título`. Sem conta, o nome vira pergunta e linhas e espaços saem numa linha só; com conta e sem nome, o nome também vira pergunta ("a conta do Tenancy não tem nome"). Lista vazia com conta é "nenhuma" (linhas) e "nenhum" (espaços); com dois ou mais, "A, B e C". Termina com uma quebra de linha.

## Regras

- Só nomes fictícios. Nada do time, de cliente ou de sócio.
- Domínio `exemplo.invalid` em todo endereço.
- Relógio e fuso sempre explícitos. Nenhum caso depende da hora da máquina.
- Quando o comportamento muda, o caso muda primeiro e os dois códigos depois.
