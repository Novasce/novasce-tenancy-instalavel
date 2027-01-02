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
