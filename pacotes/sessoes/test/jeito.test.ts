// Se a sessão mostra quando pergunta antes: é o que deixa o app trocar o jeito e confirmar.
import { expect, it } from "vitest";
import { mostraQuandoPergunta } from "../src";

const borda = "─".repeat(40);
const tela = (...rodape: string[]) => ["● Pronto", "", borda, "❯ ", borda, ...rodape.map((l) => `  ${l}`)].join("\n");
const SEGUE = "⏵⏵ accept edits on (shift+tab to cycle)";
const STATUS = "lia, Ateliê de exemplo";

it("a dica dos atalhos e a marca do manual dizem que sim; outra linha sem nenhuma das duas, que não", () => {
  expect(mostraQuandoPergunta(tela("? for shortcuts"))).toBe(true);
  expect(mostraQuandoPergunta(tela(STATUS, "manual mode on (shift+tab to cycle)"))).toBe(true);
  expect(mostraQuandoPergunta(tela(STATUS), true)).toBe(false);
});

it("num modo com marca vale o que já se sabia; sem isso, outra linha no rodapé é sinal de que não mostra", () => {
  expect(mostraQuandoPergunta(tela(SEGUE))).toBe(true);
  expect(mostraQuandoPergunta(tela(STATUS, SEGUE))).toBe(false);
  expect(mostraQuandoPergunta(tela(STATUS, SEGUE), true)).toBe(true);
  expect(mostraQuandoPergunta(tela(SEGUE), false)).toBe(false);
});

it("trabalhando, com o rodapé ainda vazio ou sem a caixa à vista, não muda o que se sabia", () => {
  for (const antes of [true, false, undefined]) {
    expect(mostraQuandoPergunta(tela(), antes)).toBe(antes);
    expect(mostraQuandoPergunta(tela("esc to interrupt"), antes)).toBe(antes);
    expect(mostraQuandoPergunta("Do you want to proceed?\n❯ 1. Yes", antes)).toBe(antes);
  }
});
