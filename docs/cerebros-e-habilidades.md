# Cérebros e habilidades

Uma página da [cara nova](cara-nova.md), com duas abas: os cérebros da pessoa, e o que a IA dela sabe fazer em cada um.

## O que o aplicativo já tinha

Lido no código da `main`, antes de construir.

| Peça | O que já existe | O que não existe |
|---|---|---|
| A lista dos cérebros | `cerebrosDe` (`bancada/cerebros.ts`): o Pessoal (`~/Brain`, ou onde o sistema diz) e cada pasta de `~/Espaços` | Uma página deles |
| De que cérebro é uma pasta | `cerebroDaPasta`, com os atalhos resolvidos. O que fica no Pessoal é do Pessoal | Nada a acrescentar |
| Quantas notas | `notas-listar`, a lista que as Notas já usam, com o que o Obsidian manda ignorar | O número fora das Notas |
| O que uma sessão lê | Ela nasce na pasta escolhida, como um programa da pessoa. **Nada no aplicativo a impede de ler outra pasta do computador**, o Pessoal também; quem pergunta antes, se pergunta, é a ferramenta | Uma tranca por cérebro |
| As regras de cada pasta | O `CLAUDE.md` e o `AGENTS.md`, que as próprias ferramentas procuram ao abrir | O aplicativo dizer quais há |
| Onde mora uma habilidade | `.agents/skills/<nome>/SKILL.md`, dentro do cérebro: é o caminho que o pedido de uma rotina nomeia (`pedidoFinal`, em `pacotes/dia`) | Listar, ler, instalar |
| As que o aplicativo leva | Quatro briefings em `pacotes/dia/src/textos.ts`. Nenhuma tela os usa, e o pacote não entrava no aplicativo | Oferecer |
| As de cada conta do Claude | `~/.claude/skills`, ligada por atalho às outras contas (`crates/maos-comum/src/conta.rs`). Não é de um cérebro: vale em toda sessão da conta | Mostrar |
| Pedir uma habilidade | As Rotinas entregam o pedido como colagem (`Telas.entregar`), e o formato do pedido que nomeia o arquivo existe no pacote `dia` | Pedir numa sessão já aberta |
| Gravar com segurança | `trocarDentro` (só grava se o arquivo ainda é o que se leu) e `apagarSeAinda` | Nada a acrescentar |

## Como funciona

A página se chama **Cérebros e habilidades**, fica no menu depois das Rotinas e só existe com a cara nova e o modo avançado ligados. Fora disso nada dela se lê nem se desenha.

**Cérebros.** Uma linha para o Pessoal e uma para cada espaço: quantas notas, quantas habilidades, em que pasta a sessão começa e que arquivos de regras há nela. "Pelo menos N notas" é quando alguma pasta não abriu, ou há notas demais para contar. **Abrir uma sessão** abre na pasta do cérebro, com a IA escolhida em cima, e não manda nada a ela. O pé da página diz o que o aplicativo não faz: ele não tranca as outras pastas.

**Habilidades.** As de cada cérebro e as que vêm com o aplicativo, com o nome, a frase e quantos passos há. **Ver** mostra os passos e o arquivo inteiro, sempre como texto.

| O arquivo | Aparece | Usa | Instala noutro cérebro |
|---|---|---|---|
| Inteiro | sim | sim | sim |
| Sem cabeçalho, ou com ele incompleto | sim, com o aviso; o nome é o da pasta | sim | sim |
| Vazio, ou a pasta sem `SKILL.md` | sim, com o motivo | não | não |
| Atalho para fora do cérebro | sim, sem ser lido | não | não |
| Com letras que não se leem, ou acima de 256 KB | sim | sim | não: a cópia sairia diferente, ou grande demais |
| Pasta com `#`, `:` e outros sinais no nome | sim | não | não |

A pasta vazia não aparece: é o que sobra de uma instalação desfeita.

## Instalar e desfazer

1. A pessoa escolhe o cérebro. A folha mostra o arquivo que vai nascer e o texto dele.
2. Se já há uma com o mesmo nome, a folha diz se é igual ou mostra a diferença. Não há botão que grave por cima.
3. De um cérebro para um espaço de trabalho, a folha avisa que quem participa do espaço passa a ler, e o botão só acende com o sim. Trocar de espaço pede o sim de novo.
4. O texto gravado é o que a folha mostrou (`trocarDentro` com `null`: só grava se não há nada ali). O que nasce no lugar enquanto a folha está aberta fica, e a folha mostra.
5. **Desfazer** fica no recado, por 30 segundos, e tira o arquivo só se ele ainda é, letra por letra, o instalado. A pasta vazia fica. Depois disso, apagar é pelo gerenciador de arquivos.

Vai só o `SKILL.md`. Se a pasta da habilidade tem outros arquivos, a folha diz quantos ficam.

## Usar na mesma sessão

O pedido nomeia o arquivo, no formato das rotinas: `Use a habilidade <nome> (.agents/skills/<nome>/SKILL.md). <o que a pessoa quis dizer>`. A IA abre o arquivo pelo caminho, e por isso vale numa sessão que já estava aberta. Numa sessão em outra pasta do mesmo cérebro, o caminho vai inteiro.

- A folha mostra o pedido como ele sai, e só o toque em **Mandar o pedido** o manda.
- Só se oferecem as sessões daquele cérebro, ou uma nova nele.
- O pedido entra pela colagem das Rotinas (`Telas.entregar`): espera a caixa da IA ficar livre, e uma sessão recebe um de cada vez.

Chamar a habilidade **pelo nome**, dentro da ferramenta, é outra coisa. A documentação do Claude Code lista as pastas em que ele procura, e `.agents/skills` não está entre elas. As outras duas ferramentas não foram conferidas. A tela diz que isso depende da ferramenta e pode pedir uma sessão nova.

No fim da aba Habilidades ficam os [agentes guardados](agentes-guardados.md): a habilidade com a rotina que a chama, para usar em outro cliente sem levar dado.

## Onde está

- `pacotes/habilidades`: ler, listar, comparar, instalar, desfazer e montar o pedido, sem tela.
- `apps/tenancy/src/cerebros/`: a página, as folhas e a entrega.
- `apps/tenancy/src/autoteste/cerebros.ts`: os passos `cérebros e habilidades:` do autoteste de geometria.
- `scripts/linux/cerebros-app.mjs`: a prova no aplicativo de verdade. As fotos do fim saem dela, com dados fictícios.

## O que ficou de fora

| O quê | Por quê | Tamanho estimado |
|---|---|---|
| As de `.claude/skills`, do cérebro e da conta | O aplicativo usa `.agents/skills`; duas pastas com o mesmo nome pedem dizer qual vale | Pequeno para mostrar e usar; médio para instalar nas duas |
| Levar a pasta inteira da habilidade | Pede gravar várias coisas ou nenhuma, e desfazer do mesmo jeito | Médio |
| Uma tranca por cérebro | Nada no aplicativo limita o que uma sessão lê. Pede isolar o processo em cada sistema | Grande |
| Criar habilidade de uma frase ou de uma sessão | Pede a IA escrever, a pessoa revisar e o arquivo nascer pelo mesmo caminho de instalar | Médio para a frase; grande para a sessão |
| Dois dos quatro briefings de `pacotes/dia` | Falam da rotina de uma empresa só | Pequeno: reescrever os dois sem isso |

## O catálogo da empresa, quando existir

A API não tem de onde tirar as habilidades de uma empresa, e nenhuma rota foi criada. Para a aba mostrá-las, o catálogo precisaria dizer:

- **de quem é**: a empresa, a linha e quem responde pelo texto;
- **que versão**: um número e a marca do conteúdo, para saber se a instalada é a de hoje, uma anterior ou uma que a pessoa mudou;
- **quem pode ver**: por papel e por linha, decidido no servidor, e o que fazer com a já instalada quando o acesso acaba;
- **o texto**, só para quem pode ver, e o que mais vai na pasta;
- **o que mudou**, em uma frase, para a pessoa decidir se atualiza.

Instalar continuaria sendo o mesmo caminho: a pessoa vê o texto, toca, e nada se grava por cima.

## As telas

![Os cérebros, com a conta de cada um](cerebros-e-habilidades/cerebros.png)
![As habilidades, na janela estreita](cerebros-e-habilidades/habilidades-estreita.png)
![Do Pessoal para um espaço, com o sim](cerebros-e-habilidades/o-sim.png)
![Já existe outra com o mesmo nome](cerebros-e-habilidades/a-diferenca.png)
![O pedido, antes de sair](cerebros-e-habilidades/usar.png)
