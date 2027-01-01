# A cara nova

O desenho novo da janela e do Agora, atrás do interruptor **Cara nova** (Ajustes, Aparência). Nasce desligado, fica guardado neste computador (`caraNova`, nas escolhas da pessoa) e vale na hora, sem fechar sessão.

![O Agora com a cara nova](cara-nova/agora.png)

## Onde está cada coisa

| O quê | Onde |
|---|---|
| Letras, cores, medidas e movimentos | `apps/tenancy/src/cara/molde.css`, e só lá. Nenhum outro arquivo escreve cor ou letra solta |
| A janela e o menu | `cara/janela.css` e `cara/Menu.tsx` |
| O Agora | `agora/nova.tsx` (a forma), `agora/frase.ts` (as duas frases do alto) e `cara/agora.css` |
| Dentro da sessão | `bancada/dentro.tsx` (a cabeça, só as falas e a folha) e `cara/sessao.css`, com o porquê em [dentro-da-sessao.md](dentro-da-sessao.md) |
| Os Ajustes em cinco abas e o ? de cada tela | `casca/Ajustes.tsx`, `cara/Ajuda.tsx` e `cara/ajustes.css`, com a tabela em [ajustes.md](ajustes.md) |
| A IA escolhe quem responde | `bancada/quem-responde.tsx` e `cara/escolha.css`, com a regra em [quem-responde.md](quem-responde.md) |
| O que as duas caras do Agora dividem | `agora/partes.ts`; as leituras e os botões continuam em `agora/pagina.tsx` |
| A frequência | `cara/Frequencia.tsx` |
| As letras livres e as licenças | `apps/tenancy/public/letras/` (Inter Tight e Instrument Serif, OFL) |

## As regras

- **Desligada, nada muda.** Todo estilo novo depende de `data-cara="nova"` na janela, e o `estilo.css` não sabe da cara nova.
- **Página inteira ou nada.** A página que ainda não mudou abre no cartão novo com as cores e a letra de hoje. Ao trocar uma página, ela recebe a classe `cara` na raiz, e o `<main>` a classe `clara`.
- **Só há a versão clara.** Ligada, o tema escolhido espera; desligada, ele volta.
- **Uma frequência por tela, e nada mais se mexe.** Ela acorda com quem trabalha (ou com a leitura, quando não há sessão à vista) e para de se redesenhar quando descansa. Não responde a tecla nem a ponteiro.
- **O que muda de conteúdo tem altura guardada;** o que cresce, como os cartões do Quadro, fica no fim da página.
- **O que ainda não tem dado não aparece,** nem apagado.
- **O número ao lado de Agora e a tela contam a mesma coisa** (`oQueEspera`, em `agora/daqui.ts`): as sessões e o que é da empresa, na linha escolhida. Enquanto a empresa não respondeu inteira, ele sai com um `+` ("pelo menos 2") e, sem nada contado, fica vazio.
- **"Nenhum cartão" só quando não há em linha nenhuma.** Se há em outra, a parte Do Quadro diz que não há nesta e onde estão.
- **Contraste:** o `cara.test.tsx` mede cada par de letra e fundo nas cores do molde e exige 4,5.

## Como se prova

O autoteste de geometria corre o roteiro inteiro duas vezes, uma em cada cara, e o `autoteste-conferir.mjs` cobra as duas. No app de verdade, no Linux: `scripts/linux/cara-app.mjs` liga e desliga com uma sessão aberta, confere os processos e reabre o app; `scripts/linux/dentro-app.mjs` lê a mesma sessão nas duas vistas e nas duas caras, e cobra que o jeito só mude no clique.

Camada que entra por cima (a folha, as falas) não leva `data-regiao`: o medidor conta a região que some como deslocamento. Quem leva é o que fica na tela e poderia ser empurrado.
