# Agentes guardados

O agente de um cliente serve ao próximo, sem levar dado. Uma parte da aba Habilidades, na página [Cérebros e habilidades](cerebros-e-habilidades.md), que só existe com a [cara nova](cara-nova.md) e o modo avançado ligados.

## O que é um agente neste aplicativo, hoje

Lido no código antes de construir. Não há uma peça chamada agente: **é uma habilidade de um cérebro com a rotina que a chama.** A habilidade sozinha é um passo a passo, e já se instala em outro cérebro como está. Com a rotina, ela tem dia e hora.

| Pedaço | Onde mora | É jeito de trabalhar | É dado, ou pode ser |
|---|---|---|---|
| As instruções e os passos | `.agents/skills/<nome>/SKILL.md`, no cérebro | O texto | Nome, contato, valor e arquivo do cliente escritos no meio dele |
| O nome | A pasta da habilidade, e o `name` do cabeçalho | O que ela faz | O nome do cliente, quando a pessoa o pôs ali |
| Os outros arquivos da pasta | Ao lado do `SKILL.md` | Às vezes um molde | Tabelas, listas, exemplos do cliente |
| O dia e a hora | `dias` e `hora` da rotina, na lista guardada neste computador | Os dois | Nada |
| O pedido da rotina | `pedido`, na mesma lista | A parte que nomeia a habilidade | O que a pessoa escreveu a mais |
| O nome da rotina, a pasta, a IA | A mesma lista | A IA, talvez | O nome e a pasta são do primeiro |
| O histórico | `desde`, `atendida` e `ultima` da rotina; as sessões e as conversas da ferramenta | Nada | Tudo |
| As notas | O cérebro | Nada | Tudo |

**O que liga as duas é texto.** A rotina não tem um campo com a habilidade: ela a chama quando o pedido nomeia o arquivo (`.agents/skills/<nome>/SKILL.md`) ou diz "habilidade `<nome>`", e a pasta dela fica naquele cérebro.

**Onde nasceu** é o cérebro em que o arquivo está. O aplicativo não guarda de onde veio uma cópia, de propósito: a anotação levaria o nome do primeiro cliente para o segundo.

## Como funciona

A lista fica no fim da aba Habilidades: o nome, o que o agente faz, onde nasceu e quando roda. Obedece à busca e ao filtro de cérebro. O que não abre não aparece: arquivo vazio, atalho para fora, pasta fechada, rotina cuja pasta não se sabe de quem é. O texto com letras que não se leem, ou acima de 256 KB, aparece com o botão parado.

**Usar em outro cliente** abre a folha:

1. **Vai junto** e **Fica**, em duas colunas.
2. O cliente que recebe, o nome do agente lá, e um campo para outros nomes a procurar (o do cliente, quando não é o do cérebro, e os de pessoas).
3. **Um achado por vez**, sempre no mesmo lugar: a pessoa escreve o que pôr, ou tira. Com um de pé, no texto ou no nome, o sim e o botão ficam parados.
4. O texto inteiro que vai, com todos os achados marcados.
5. O sim de quem leu. Mudar qualquer coisa pede o sim de novo.

Depois do sim nascem o `SKILL.md` e uma rotina para cada horário. **A rotina nasce desligada**, sem histórico, e o pedido dela só nomeia o arquivo novo. A IA é a de toda rotina nova, e a pessoa troca na página das Rotinas. A origem só se lê.

**Desfazer**, no recado, tira o arquivo e as rotinas que nasceram. Se alguém mudou o texto, ligou, mudou ou testou uma das rotinas, nada sai.

## O que vai, e só isto

`oQueVai` (`pacotes/habilidades/src/agente.ts`) monta campo por campo: o nome da pasta, o texto do `SKILL.md`, e o dia e a hora de cada rotina. Campo novo na rotina não vai sozinho. Não vão os outros arquivos da pasta, as notas, as conversas, o histórico, o nome e o pedido da rotina, a pasta, a conta nem a chave.

## O que se procura

`procurarDados` (`pacotes/habilidades/src/dados.ts`), sem tela e sem rede. Na dúvida, marca.

| O quê | Como |
|---|---|
| Nome do cliente | O do cérebro e os que a pessoa escreveu, em qualquer caixa, com ou sem acento, juntos ou com sinais no meio, e cada palavra deles |
| Arquivo ou pasta | O nome de tudo o que há no cérebro, com e sem a extensão; a palavra com maiúscula no meio da frase que está no nome de um arquivo; `[[nota]]`, link, e qualquer `nome.extensão`. Os outros cérebros contam aqui |
| E-mail, perfil, site | Pela arroba, pelo `://`, pelo `www.` e pelo ponto seguido de letras |
| Caminho | O que começa com `/`, `~/`, `./` ou letra de disco, e o que tem duas barras |
| Documento, telefone, número | CPF, CNPJ (também com letras), RG, e qualquer número de cinco algarismos ou mais |
| Valor | Com a moeda, com centavos, com "mil", e por extenso |
| Chave, letra escondida | Palavra comprida com letras e números, `senha: …`, e letra que não aparece na tela |

Os nomes saem do disco na hora em que a folha abre. Se uma pasta não abre, ou são mais de 5.000, o agente não vai: a procura não cobriria tudo.

**O que passa, e por isso a pessoa lê:** uma história do cliente contada sem nome; um nome que não está em arquivo nenhum, nem foi escrito no campo; um número de até quatro algarismos; uma data; um endereço de rua; o que há dentro de um repositório de código, que entra só pelo nome.

**O que incomoda:** uma pasta chamada "Visitas" faz a palavra "visitas" ser marcada, e a pessoa tem de trocá-la. Os nomes que o próprio aplicativo põe em todo cérebro (`CLAUDE.md`, `continuar`, `LEIA.txt`) não contam.

## Onde está

- `pacotes/habilidades/src/dados.ts` e `agente.ts`: as regras, com os testes ao lado.
- `apps/tenancy/src/cerebros/agentes.ts`: a lista, levar e desfazer. Só `levar` grava, e confere de novo antes.
- `apps/tenancy/src/cerebros/folha-do-agente.tsx`: a folha.
- `scripts/linux/agentes-app.mjs`: a prova no aplicativo de verdade, que procura cada dado do primeiro em tudo o que nasceu no segundo.

## Quanto custou cada agente: por que ainda não

O Relatório tem o custo de cada sessão, pelo registro que a ferramenta grava. Mas **o aplicativo não sabe qual registro é de qual sessão que ele abriu**: a rotina abre a ferramenta na pasta, a ferramenta escolhe o identificador, e nada o devolve. Pasta e hora não bastam, porque duas sessões cabem na mesma pasta ao mesmo tempo. Hoje toda linha diria "não dá para saber", e uma parte inteira assim não ajuda ninguém. Por isso ela não foi desenhada.

O que falta, na ordem:

1. Abrir a sessão da rotina com um identificador escolhido pelo aplicativo, na ferramenta que aceita um (a ajuda da CLI diz se aceita, como já se confere para retomar).
2. Guardar, na rotina, os identificadores das sessões que ela abriu.
3. No Relatório, juntar por identificador com o que `pacotes/relatorio` já lê: as vezes, o custo de tabela e, ao lado, a frase de que assinatura não é gasto. A sessão de antes, a da ferramenta que não aceita identificador e a que a pessoa abriu à mão ficam em "não dá para saber".

Nenhum campo novo se lê das conversas: o identificador do arquivo já vem.

## O que ficou de fora

| O quê | Por quê | Tamanho estimado |
|---|---|---|
| De quem é o agente, pelo contrato | O aplicativo não lê contrato: a folha lembra a pessoa de conferir. Faltaria uma rota que dissesse, por cliente, se o jeito de trabalhar é da casa, com quem pode ver | Médio, e pede a API |
| O nome do cliente pelo cadastro | O cérebro não diz de que cliente é. Com essa ligação, o nome, as pessoas e os contatos do cadastro entrariam na procura | Médio |
| Os outros arquivos da pasta do agente | Cada um teria de passar pela mesma procura, e há os que não são texto | Médio |
| Escolher um espaço na lista de pastas da rotina | A página das Rotinas só oferece o Pessoal, os repositórios e as pastas recentes: a de um espaço aparece depois da primeira sessão nele | Pequeno |

## As telas

![A lista](agentes-guardados/lista.png)
![Cada dado do primeiro, marcado](agentes-guardados/marcado.png)
![Pronto para o sim](agentes-guardados/pronto.png)
