# Para continuar e Envios

A fila do brain, dos espaços e dos outros brains da tabela `_meta/brains.md`. Ler não grava nada; toda escrita sai de um clique e tem Desfazer no aviso do pé, por 30 segundos.

| Escrita | Quando | Volta |
|---|---|---|
| A pasta vai de `continuar/a-continuar/` para `continuados/` | Abrir, antes de a CLI subir | Sozinha, se a CLI não recebeu o pedido; Voltar para a-continuar |
| A pasta vai de `continuados/` para `a-continuar/` | Voltar para a-continuar | Desfazer |
| A pasta vai de `em-espera/` para `a-continuar/`, e a primeira linha do `prompt.txt` passa a apontar para lá | Destravou | Desfazer; o pedido mexido depois fica como está |
| Uma linha `CONFERIR` sai do `continuar/a-continuar/ORDEM.txt` | Fiz | Desfazer, se ninguém gravou na ordem depois |
| `resposta.txt` na pasta do pedido ou do envio | Gravar, na folha de colar a resposta; texto vazio apaga | Desfazer, se a resposta ainda é a gravada |
| `enviado-em.txt` com o dia, e a pasta vai de `envios/a-enviar/` para `aguardando-resposta/` ou `enviados/` | Enviei; o dia que já estava na pasta fica | Desfazer tira só o dia que o app pôs |
| `enviado-em.txt` com o dia informado | Gravar o dia, num envio sem data | Desfazer |
| A pasta vai de `aguardando-resposta/` para `enviados/` | Respondeu, Encerrar sem resposta | Desfazer |

O prazo do Cobrar? (1 a 10 dias úteis, 3 de fábrica) fica nas preferências do app, não nas notas.

Com a aprovação de longe ligada, a primeira linha também sai do sim da pessoa no Tenancy: [abrir-de-longe.md](abrir-de-longe.md).

## As regras

- **O app não manda mensagem.** Copia o texto e o lembrete, e abre a pasta (`abrir-pasta`: `xdg-open` no Linux, Explorer no Windows, sempre com a raiz). Copiar não move nada.
- **Mover não sobrescreve:** nome ocupado no destino ganha um número (`moverSemSobrescrever`).
- **Gravar confere antes:** só troca se o texto ainda é o que foi lido (`trocarDentro`). Mudou por fora, a tela diz e o que a pessoa escreveu continua na folha.
- **`ORDEM.txt` é de várias sessões:** a linha se acha pelo texto inteiro, nunca pelo número. A que o app não entende fica byte por byte, com o fim de linha dela.
- **`enviado-em.txt` que não diz um dia** não se troca: a tela pede para corrigir o arquivo.
- **Texto com byte que não é UTF-8** não se regrava.
- **Enviei pergunta** se espera resposta só quando o LEIA não diz (`PRECISA VOLTAR`).

Com a [cara nova](cara-nova.md), os Envios são uma aba das Mensagens; as escritas são estas mesmas.

## A ordem na tela

"A próxima" é a primeira pasta que se pode abrir, na ordem do `ORDEM.txt` de cada brain; pasta fora da ordem vem antes, em Sem grupo. O resto é uma linha por grupo. Conferência vencida aparece em cima; as outras, recolhidas.

A tela relê ao abrir, ao voltar para a janela e de minuto em minuto. Se a releitura falha, a lista de antes fica, com o aviso. O app não puxa os outros brains pelo git: mostra o que já está no disco.

Os casos são `CP-CON` e `CP-ENV`, em `casos-de-prova/`.
