# A cara nova

O desenho novo da janela, do Agora, da sessão da frente, das Notas, das Mensagens, dos Envios, do Para continuar, de O que a IA fez, das Rotinas, dos Cérebros e habilidades e dos Ajustes, atrás do interruptor **Cara nova** (Ajustes, Aparência). Nasce desligado, fica guardado neste computador (`caraNova`, nas escolhas da pessoa) e vale na hora, sem fechar sessão.

![O Agora com a cara nova](cara-nova/agora.png)

## Onde está cada coisa

| O quê | Onde |
|---|---|
| Letras, cores, medidas e movimentos | `apps/tenancy/src/cara/molde.css`, e só lá. Nenhum outro arquivo escreve cor ou letra solta |
| A janela e o menu | `cara/janela.css` e `cara/Menu.tsx` |
| O Agora | `agora/nova.tsx` (a forma), `agora/frase.ts` (as duas frases do alto) e `cara/agora.css` |
| Dentro da sessão | `bancada/dentro.tsx` (a cabeça, só as falas e a folha) e `cara/sessao.css`, com o porquê em [dentro-da-sessao.md](dentro-da-sessao.md) |
| O que as duas caras do Agora dividem | `agora/partes.ts`; as leituras e os botões continuam em `agora/pagina.tsx`. Responder com um toque é só da cara nova: `agora/respostas.tsx` ([docs/agora.md](agora.md)) |
| O alto das páginas de lista, as abas e as folhas | `cara/Pagina.tsx` e `cara/pagina.css` |
| As Notas | `notas/cara.css`; a página é a mesma nas duas caras (`notas/pagina.tsx`, com `nova`) |
| As Mensagens, com as Conversas e os Envios em abas | `mensagens/nova.tsx`, que junta `Conversas` (`mensagens/pagina.tsx`) e `ListaDosEnvios` (`pastas/Envios.tsx`); `mensagens/cara.css` |
| O Para continuar e a lista dos Envios | `pastas/cara.css`; as páginas são as mesmas nas duas caras |
| Os Ajustes em cinco abas e o ? de cada tela | `casca/Ajustes.tsx`, `cara/Ajuda.tsx` e `cara/ajustes.css`, com a tabela em [ajustes.md](ajustes.md) |
| A IA escolhe quem responde | `bancada/quem-responde.tsx` e `cara/escolha.css`, com a regra em [quem-responde.md](quem-responde.md) |
| A frequência | `cara/Frequencia.tsx` |
| Os Cérebros e habilidades | `cerebros/`, com o guia em [cerebros-e-habilidades.md](cerebros-e-habilidades.md), e os [agentes guardados](agentes-guardados.md) |
| As escolhas por cérebro, nos Ajustes | `casca/PorCerebro.tsx`; a regra em [por-cerebro.md](por-cerebro.md) |
| As letras livres e as licenças | `apps/tenancy/public/letras/` (Inter Tight e Instrument Serif, OFL) |

## As regras

- **Desligada, nada muda.** Todo estilo novo depende de `data-cara="nova"` na janela, e o `estilo.css` não sabe da cara nova.
- **Página inteira ou nada.** A página que ainda não mudou abre no cartão novo com as cores e a letra de hoje. Ao trocar uma página, ela recebe a classe `cara` na raiz, e o `<main>` a classe `clara`.
- **Já mudaram** (a lista `NA_CARA_NOVA`, no `App.tsx`): o Agora, as Sessões, as Notas, as Mensagens com os Envios, o Para continuar, [O que a IA fez](o-que-a-ia-fez.md) (com o Trabalho fora da main e o Relatório), as Rotinas, os [Cérebros e habilidades](cerebros-e-habilidades.md) e os [Ajustes](ajustes.md). Página que entra na cara nova sem entrar na lista perde o fundo claro, e o `cara.test.tsx` acusa.
- **Só há a versão clara.** Ligada, o tema escolhido espera; desligada, ele volta.
- **Uma frequência por tela, e nada mais se mexe.** Ela acorda com quem trabalha (ou com a leitura, quando não há sessão à vista) e para de se redesenhar quando descansa. Não responde a tecla nem a ponteiro.
- **O que muda de conteúdo tem altura guardada;** o que cresce, como os cartões do Quadro, fica no fim da página.
- **O que ainda não tem dado não aparece,** nem apagado.
- **O número ao lado de Agora e a tela contam a mesma coisa** (`oQueEspera`, em `agora/daqui.ts`): as sessões e o que é da empresa, na linha escolhida. Enquanto a empresa não respondeu inteira, ele sai com um `+` ("pelo menos 2") e, sem nada contado, fica vazio.
- **"Nenhum cartão" só quando não há em linha nenhuma.** Se há em outra, a parte Do Quadro diz que não há nesta e onde estão.
- **Contraste:** o `cara.test.tsx` mede cada par de letra e fundo nas cores do molde e exige 4,5.

## As Notas, as Mensagens e a fila

- **Muda a forma, e só ela.** As leituras, os botões, as escritas e o texto que volta são os de hoje, no mesmo código. Botão novo nasce nas duas caras.
- **Os Envios são uma aba das Mensagens,** e a aba é uma página do app: `mensagens` e `envios` abrem a mesma tela, e o item Envios do menu leva à aba. Sem o modo avançado não há aba, como hoje não há a página.
- **O número da aba:** nas Conversas, o que espera a pessoa; nos Envios, o que está para enviar mais o que já é hora de cobrar. O lugar dele é guardado. Com os Envios abertos, a lista das Conversas ainda se lê, uma vez por minuto; nenhuma conversa se lê nem se marca.
- **A frequência acorda com a primeira leitura,** nunca com a tecla: o desenho move a linha enquanto a pessoa escreve, e a regra daqui não deixa.
- **Na nota, o negrito é de quem escreveu,** e código continua em letra de largura fixa (`--cn-codigo`).
- **A linha da árvore tem 32 px na cara nova e 26 na de hoje:** o `Arvore` conta a rolagem por essa altura, então ela muda junto no CSS e no `ALTURA`.

| As Notas | Os Envios |
|---|---|
| ![As Notas](cara-nova/notas.png) | ![Os Envios](cara-nova/envios.png) |

## Como se prova

`apps/tenancy/test/na-cara-nova/` corre outra vez, com a cara nova ligada, as provas inteiras das Notas, das Mensagens, da fila e do Para continuar. No app de verdade, `CARA=nova` faz o mesmo no `notas-app.mjs`, no `rascunho-app.mjs` e no `mensagens-app.mjs`.

O autoteste de geometria corre o roteiro inteiro duas vezes, uma em cada cara, e o `autoteste-conferir.mjs` cobra as duas. No app de verdade, no Linux: `scripts/linux/cara-app.mjs` liga e desliga com uma sessão aberta, confere os processos, envia e desfaz pela aba dos Envios e reabre o app; `scripts/linux/dentro-app.mjs` lê a mesma sessão nas duas vistas e nas duas caras, e cobra que o jeito só mude no clique.

Camada que entra por cima (a folha, as falas) não leva `data-regiao`: o medidor conta a região que some como deslocamento. Quem leva é o que fica na tela e poderia ser empurrado.
