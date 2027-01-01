// A troca do jeito, contra uma CLI de mentira que só conhece a tecla: qualquer ciclo, qualquer
// partida, com o rodapé que se lê, o que não se lê e o que se perde no meio.
import { describe, expect, it } from "vitest";
import { depoisDe, maisSolto, passoDoJeito, type Jeito } from "../src";

const CICLOS: Jeito[][] = [
  ["antes", "segue", "so-planeja"],
  ["antes", "segue", "so-planeja", "auto"],
  ["antes", "segue", "so-planeja", "nunca-pergunta"],
  ["antes", "segue", "so-planeja", "nunca-pergunta", "auto"],
  ["antes", "segue", "so-planeja", "nunca-pergunta", "auto", "so-o-liberado"],
];
/** O que o rodapé mostra de cada modo, dado quantas teclas já foram. */
type Rodape = (real: Jeito, teclas: number) => { agora: Jeito | null; comMarca: boolean };
const inteiro: Rodape = (real) => ({ agora: real, comMarca: real !== "antes" });

function trocar(ciclo: Jeito[], partida: Jeito, para: "antes" | "segue", rodape: Rodape) {
  let i = ciclo.indexOf(partida);
  const antes = rodape(partida, 0).agora;
  let deve = antes;
  for (let teclas = 0; ; teclas++) {
    const { agora, comMarca } = rodape(ciclo[i], teclas);
    if (agora !== null) deve = agora;
    const passo = passoDoJeito({ antes, para, agora, comMarca, deve, teclas });
    if (passo !== "tecla") return { passo, teclas, real: ciclo[i], agora };
    i = (i + 1) % ciclo.length;
    deve = depoisDe(deve);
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
    for (const { ciclo, partida, para } of todas) {
      for (const comMarca of [true, false]) expect(trocar(ciclo, partida, para, () => ({ agora: null, comMarca }))).toEqual({ passo: "nao-reconhece", teclas: 0, real: partida, agora: null });
    }
  });

  it("um modo que não se reconhece no caminho: chega ao pedido ou volta ao de partida", () => {
    let voltas = 0;
    for (const { ciclo, partida, para } of todas) {
      for (const cego of ciclo.filter((x) => x !== partida)) {
        // O modo que pergunta pode não deixar linha nenhuma; os outros deixam, com um nome novo.
        const r = trocar(ciclo, partida, para, (real) => (real === cego ? { agora: null, comMarca: real !== "antes" } : inteiro(real, 0)));
        expect([ciclo, partida, para, cego, r.passo, r.real]).toEqual([ciclo, partida, para, cego, cego === para ? "parar" : "chegou", cego === para ? partida : para]);
        if (r.passo === "parar") voltas++;
      }
    }
    expect(voltas).toBeGreaterThan(10);
  });

  it("o rodapé que se apaga de vez depois da primeira tecla: para em Só planeja, a partir dos dois modos que o app oferece", () => {
    for (const { ciclo, partida, para } of todas.filter((x) => x.partida === "antes" || x.partida === "segue")) {
      const r = trocar(ciclo, partida, para, (real, teclas) => (teclas ? { agora: null, comMarca: false } : inteiro(real, 0)));
      expect([partida, r.passo, r.real, maisSolto(r.real, partida)]).toEqual([partida, "parar", "so-planeja", false]);
    }
  });

  it("o modo que não se conhece conta como o mais solto de todos", () => {
    expect([maisSolto(null, "nunca-pergunta"), maisSolto("nunca-pergunta", null), maisSolto("segue", "antes"), maisSolto("so-planeja", "antes"), maisSolto("antes", "antes")]).toEqual([true, false, true, false, false]);
  });
});
