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
