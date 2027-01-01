# O Relatório: o que ele lê, o que conta e o que não faz

Quanto a IA trabalhou no dia, na semana ou no mês, em que pastas e em que horas, quanto o mesmo uso custaria pela API e quanto do limite de cada conta já foi. Abre pela lateral, no bloco das sessões (modo avançado).

As regras ficam em `pacotes/relatorio` (sem tela), a leitura em `crates/maos-comum/src/registros.rs` e a tela em `apps/tenancy/src/relatorio/`. A referência é o Relatório do Tenancy para Mac.

## O que lê, campo por campo

Os arquivos das CLIs têm conversas, e nelas pode haver uma chave. A mão lê linha por linha e só entrega estes campos; o resto é pulado sem virar valor, e nenhum erro leva pedaço da linha.

| Arquivo | Campos |
|---|---|
| `~/.claude/projects/<pasta>/<sessão>.jsonl`, e o `projects` de cada conta do Claude | `type`, `timestamp`, `cwd`, `requestId`, `totalCostUSD`, `message.id`, `message.model` e as quatro contagens de `message.usage` |
| `~/.codex/sessions/**/*.jsonl` | `type`, `timestamp`, `payload.type`, `payload.cwd` (na abertura) e `payload.rate_limits` |
| `~/.gemini/antigravity-cli/history.jsonl` | `type`, `timestamp`, `conversationId`, `workspace` |
| `~/.claude.json`, e o `.claude.json` de cada conta | `oauthAccount.accountUuid` e `cachedUsageUtilization` |

O identificador da conta não sai da mão: vira uma marca, que só serve para saber se duas pastas têm o mesmo login. Título de sessão (`ai-title`) não se lê, porque resume a conversa. Campo novo lido entra nesta tabela.

## O que grava

Nada. O resumo fica na memória enquanto o app está aberto, e se refaz na próxima abertura. A consequência: quando a CLI apaga um registro antigo, as horas dele somem do Relatório.

## A leitura

- `registros-listar` devolve os arquivos em que se mexeu do começo do período em diante; `registros-ler` lê cada um a partir do byte em que parou. Arquivo menor, ou com outro começo (um resumo dos primeiros 256 bytes), se lê do zero. A linha que ainda está sendo escrita fica para depois.
- A mão não guarda nada entre um pedido e outro: a leitura anterior volta no pedido.
- A tela pede em levas de até 64 MB ou 100 arquivos, e trocar de período não espera a leitura acabar.
- Só se lê `.jsonl` dentro das pastas das CLIs, conferido pelo arquivo aberto (`dentro.rs`). Atalho para fora não entra. As contas que dividem as conversas por atalho contam uma vez.
- Para medir: `cargo test --release -p maos-comum medida_da_leitura -- --ignored --nocapture`, com arquivos inventados numa pasta temporária.

## A conta

- Até 20 minutos entre dois registros, o mesmo trecho. O Gemini só grava o pedido da pessoa: ganha 5 minutos depois do último.
- As horas de IA somam as sessões; "ao longo de" é a união delas.
- O custo gravado pelo próprio Claude vence a soma dos tokens. Uma sessão que atravessa o período deixa nele a parte das horas que fez ali.
- Preço: a tabela de `pacotes/relatorio/src/preco.ts`, a mesma do Mac, com o dia em que foi lida à vista. Modelo fora dela aparece como sem preço, e o total vira "a partir de". Só a data da versão (`-20261201`) e o contexto (`[1m]`) podem vir depois do nome: um modelo novo não herda o preço do antigo.
- O cache escrito vale 1,25 vez a entrada (o de 5 minutos), como no Mac. O de 1 hora custa mais, e a diferença não aparece.
- O Haiku cobra mais caro o pedido acima de 100 mil tokens, e a tabela só tem o preço do menor: sem o custo gravado pela CLI, o número dele pode sair baixo. Faltam o preço do pedido grande, com fonte, e a contagem por tamanho de pedido na leitura dos registros, que hoje soma por modelo.
- Uso por assinatura não é gasto, e a tela diz isso ao lado do número.
- O limite de cada conta é o último número que a CLI guardou. Vale só para quem está logado, e até a hora em que renova.

## O que o do Mac tem e este não

O tempo esperando a pessoa, o projeto pelo nome (com a correção por clique), o título da sessão, os PRs, o que ficou solto, guardar o relatório nas notas, anexar ao cartão (PDF A4), o limite do Gemini (o Mac roda a CLI para saber), o aviso perto do limite e o ano de histórico.
