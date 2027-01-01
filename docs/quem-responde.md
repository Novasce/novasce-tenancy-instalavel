# A IA escolhe quem responde

Só com a cara nova ligada, e nasce desligada. Ligada, a folha Nova sessão ganha a caixa do pedido: o app sugere quem responde, o modelo e o esforço, diz por quê e mostra o preço antes, quando tem de onde tirar. Nada muda sem o toque da pessoa.

## O levantamento, escrito antes de construir

| O que o desenho pede | O que o app já tem | Onde |
|---|---|---|
| Escolher a IA | Sim, na folha Nova sessão e no Para continuar | `bancada/folha-nova.tsx`, `pastas/ParaContinuar.tsx` |
| Escolher o modelo | Sim. Para o Claude, três nomes que a CLI entende (opus, sonnet, haiku); para o ChatGPT e o Gemini, a pessoa escreve o nome | `bancada/folha-nova.tsx` |
| Escolher o esforço | Sim, cinco níveis, e a opção só vai se a ajuda da CLI a aceita | `bancada/modelo.ts`, `CP-CON-04` e `05` |
| Reabrir com a mesma escolha | Sim: modelo e esforço ficam com a sessão | `bancada/banco.ts` |
| O gasto de uma sessão | Só do Claude: os tokens de cada modelo e, quando ele grava, o custo. O ChatGPT e o Gemini não gravam custo | `pacotes/relatorio`, `docs/relatorio.md` |
| De onde vem um preço | A tabela da Anthropic que o Relatório já usa, com o dia em que foi lida. Nada para o ChatGPT e o Gemini | `pacotes/relatorio/src/preco.ts` |
| Quanto do limite já foi | Sim, das contas do Claude e do ChatGPT. O Gemini não diz | `pacotes/relatorio/src/uso.ts` |
| O pedido antes de abrir | Não na folha: a pessoa escreve na CLI. O caminho para entregar um texto à CLI já existe | `bancada/entrega.ts` |
| Saber se uma sessão parecida deu certo | Não. O app não guarda resultado nem lê conversa | |

## O que fica de fora, com o tamanho estimado

| O quê | Por quê | Tamanho |
|---|---|---|
| "Nas últimas 12 assim, 11 saíram certas" | O app não sabe se uma resposta serviu, e não lê o texto das conversas | grande, e pede decisão |
| Trocar quem responde no meio da conversa | Fora do combinado: a escolha é só de sessão que ainda não abriu | grande |
| Subir um degrau sozinha quando a resposta não serve | Mudaria sem o toque da pessoa | grande, e pede decisão |
| O preço de uma volta | O app só tem a soma de cada sessão, não o tamanho do pedido que vem | média |
| Preço do ChatGPT e do Gemini | Não há tabela no app nem custo no registro deles | média, e pede a fonte |
| Mais leve e mais forte no ChatGPT e no Gemini, pelo modelo | O app não conhece a lista de modelos deles. Ali só o esforço muda | pequena, e pede a lista |
| A sugestão no Para continuar | Ali o modelo e o esforço já vêm escritos na pasta, por quem a preparou | pequena |
