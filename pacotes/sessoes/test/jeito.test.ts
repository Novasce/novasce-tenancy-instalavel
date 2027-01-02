// Se a sessão mostra quando pergunta antes: é o que deixa o app trocar o jeito e confirmar.
import { expect, it } from "vitest";
import { escreveTodosOsModos, imitaOModo, lerJeito, mostraQuandoPergunta } from "../src";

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

it("a marca do manual existe a partir da 2.1.203; sem versão que se leia, não se conta com ela", () => {
  for (const v of ["2.1.203 (Claude Code)", "2.1.358 (Claude Code)\n", "2.2.0", "3.0.0 (Claude Code)", "9.9.9 (Claude Code, exemplo)"]) expect(escreveTodosOsModos(v), v).toBe(true);
  for (const v of ["2.1.202 (Claude Code)", "2.0.999", "1.9.300", "", "Claude Code", "2.1", "bem-vinda\n2.1.358 (Claude Code)"]) expect(escreveTodosOsModos(v), v).toBe(false);
});

it("a linha de status da pessoa que escreve como a CLI: vale a última, e a troca não se confirma por ela", () => {
  const AUTO = "⏵⏵ auto mode on (shift+tab to cycle)";
  for (const dela of ["⏸ manual mode on", "manual mode on", "⏵⏵ accept edits on", "? for shortcuts"]) {
    expect([imitaOModo(tela(dela, AUTO)), lerJeito(tela(dela, AUTO))], dela).toEqual([true, { jeito: "auto", comMarca: true }]);
  }
  // Citar o nome do modo no meio de outra coisa não é escrever como ela.
  for (const dela of [STATUS, "modo: accept edits on", "lia ⏸ manual mode on", "atalhos: ? for shortcuts"]) {
    expect([imitaOModo(tela(dela, AUTO)), lerJeito(tela(dela, AUTO))?.jeito], dela).toEqual([false, "auto"]);
    expect([imitaOModo(tela(dela)), lerJeito(tela(dela))], dela).toEqual([false, { jeito: null, comMarca: false }]);
  }
});

it("por que a volta completa não confirma: um modo novo que também não escreva nada dá a mesma volta", () => {
  // As duas voltas saem do `segue` e chegam nele, com uma só parada sem marca e o resto do rodapé inteiro.
  const volta = (calado: string) => ["segue", "so-planeja", calado, "segue"].map((m) => lerJeito(tela(STATUS, ...(m === "segue" ? [SEGUE] : m === "so-planeja" ? ["⏸ plan mode on"] : []))));
  expect(volta("o que pergunta antes")).toEqual(volta("um modo novo, mais solto"));
});
