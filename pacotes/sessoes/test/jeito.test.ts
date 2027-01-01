// A troca do jeito, contra uma CLI de mentira que só conhece a tecla: qualquer ciclo, qualquer
// partida, com o rodapé que se lê, o que não se lê e o que se perde no meio.
import { describe, expect, it } from "vitest";
import { maisSolto, noMaximo, passoDoJeito, type Jeito } from "../src";

const CICLOS: Jeito[][] = [
  ["antes", "segue", "so-planeja"],
  ["antes", "segue", "so-planeja", "auto"],
  ["antes", "segue", "so-planeja", "nunca-pergunta"],
  ["antes", "segue", "so-planeja", "nunca-pergunta", "auto"],
  ["antes", "segue", "so-planeja", "nunca-pergunta", "auto", "so-o-liberado"],
];
/** O que o rodapé mostra de cada modo, dado quantas teclas já foram. */
type Rodape = (real: Jeito, teclas: number) => Jeito | null;
const inteiro: Rodape = (real) => real;

function trocar(ciclo: Jeito[], partida: Jeito, para: "antes" | "segue", rodape: Rodape) {
  let i = ciclo.indexOf(partida);
  const antes = rodape(partida, 0);
  let [ultimo, depois, perdeu] = [antes, 0, false];
  for (let teclas = 0; ; teclas++, depois++) {
    const agora = rodape(ciclo[i], teclas);
    if (agora !== null) [ultimo, depois] = [agora, 0];
    else perdeu = true;
    const passo = passoDoJeito({ antes, para, agora, ultimo, depois, perdeu, teclas });
    if (passo !== "tecla") return { passo, teclas, real: ciclo[i], agora, noMaximo: ultimo && noMaximo(ultimo) };
    i = (i + 1) % ciclo.length;
  }
}
const todas = CICLOS.flatMap((ciclo) => ciclo.flatMap((partida) => (["antes", "segue"] as const).filter((para) => para !== partida).map((para) => ({ ciclo, partida, para }))));

describe("a troca do jeito", () => {
  it("com o rodapé que se lê, chega sempre ao modo pedido, em menos de uma volta", () => {
    for (const { ciclo, partida, para } of todas) {
      const r = trocar(ciclo, partida, para, inteiro);
      expect([ciclo.length, partida, para, r.passo, r.real, r.teclas < ciclo.length]).toEqual([ciclo.length, partida, para, "chegou", para, true]);
    }
  });

  it("sem reconhecer o modo de partida, não aperta nada", () => {
    for (const { ciclo, partida, para } of todas) expect(trocar(ciclo, partida, para, () => null)).toMatchObject({ passo: "nao-reconhece", teclas: 0, real: partida });
  });

  it("um modo que não se reconhece no caminho: chega ao pedido, ou para num que não é mais solto que o de partida", () => {
    let [chegou, parou] = [0, 0];
    for (const { ciclo, partida, para } of todas) {
      for (const cego of ciclo.filter((x) => x !== partida)) {
        const r = trocar(ciclo, partida, para, (real) => (real === cego ? null : real));
        expect([ciclo, partida, para, cego, r.passo === "chegou" ? r.real === para : !maisSolto(r.real, partida)]).toEqual([ciclo, partida, para, cego, true]);
        if (r.passo === "chegou") chegou++;
        else parou++;
      }
    }
    expect([chegou > 20, parou > 20]).toEqual([true, true]);
  });

  it("o rodapé que se apaga de vez, em qualquer ponto: nunca acaba mais solto, e diz até onde pode ter ido", () => {
    let perdidas = 0;
    for (const { ciclo, partida, para } of todas) {
      for (let apaga = 1; apaga <= ciclo.length; apaga++) {
        const r = trocar(ciclo, partida, para, (real, teclas) => (teclas >= apaga ? null : real));
        if (r.passo === "chegou") continue;
        perdidas++;
        expect([ciclo, partida, para, apaga, maisSolto(r.real, r.noMaximo)]).toEqual([ciclo, partida, para, apaga, false]);
        // Quem partiu do modo que não muda nada pode ficar, no pior caso, em Segue sozinha; os outros, não passam do de partida.
        expect([ciclo, partida, para, apaga, maisSolto(r.real, partida === "so-planeja" ? "segue" : partida)]).toEqual([ciclo, partida, para, apaga, false]);
      }
    }
    expect(perdidas).toBeGreaterThan(40);
  });

  it("o modo que não se conhece conta como o mais solto de todos", () => {
    expect([maisSolto(null, "nunca-pergunta"), maisSolto("nunca-pergunta", null), maisSolto("segue", "antes"), maisSolto("so-planeja", "antes"), maisSolto("antes", "antes")]).toEqual([true, false, true, false, false]);
  });
});
