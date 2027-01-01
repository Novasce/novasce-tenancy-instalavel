import { describe, expect, it } from "vitest";
import { ASSUNTOS, sugerir, type AssuntoForte, type IaDisponivel } from "../src/index";
import { idsEsperados, lerCasos } from "./ler-casos";

const casos = lerCasos(import.meta.glob("../../../casos-de-prova/escolha/*.json", { eager: true, import: "default" }), "CP-ESC-");
const por = Object.fromEntries(casos.map((c) => [c.id, c]));
interface Cena {
  ias: IaDisponivel[];
  pedido: string;
  sempreNoForte: AssuntoForte[];
}

describe("quem responde (CP-ESC)", () => {
  it("todos os casos estão aqui", () => expect(casos.map((c) => c.id)).toEqual(idsEsperados("CP-ESC-", 3)));

  const cenas: Record<string, Cena[]> = {
    "CP-ESC-01": por["CP-ESC-01"].entrada.pedidos.map((pedido: string) => ({ ...por["CP-ESC-01"].entrada, pedido })),
    "CP-ESC-02": por["CP-ESC-02"].entrada.pares.map((p: object) => ({ ias: por["CP-ESC-02"].entrada.ias, ...p })),
    "CP-ESC-03": por["CP-ESC-03"].entrada.cenas,
  };
  for (const [id, lista] of Object.entries(cenas)) {
    it(`${id}: tem um esperado por linha`, () => expect(por[id].esperado.sugestoes).toHaveLength(lista.length));
    lista.forEach((c, i) => it(`${id}, linha ${i + 1}: ${c.pedido.trim().slice(0, 50) || "sem texto"}`, () => expect(sugerir(c.pedido, c.ias, c.sempreNoForte)).toEqual(por[id].esperado.sugestoes[i])));
  }

  it("cada assunto marcado vence o pedido mais leve, com ou sem limite cheio", () => {
    const frase: Record<AssuntoForte, string> = { contratos: "contrato", dinheiro: "pagamento", cliente: "cliente", "no-ar": "deploy" };
    for (const a of ASSUNTOS)
      for (const usado of [null, 10, 99]) {
        const ias: IaDisponivel[] = [{ quem: "claude", instalada: true, usado }, { quem: "codex", instalada: true, usado: 0 }];
        expect(sugerir(`Troca o ${frase[a.id]}`, ias, [a.id])).toMatchObject({ quem: "claude", forca: "forte", modelo: "opus", esforco: "alto" });
      }
  });
});
