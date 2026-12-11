import { describe, expect, it } from "vitest";
import {
  contarEstrutura,
  escreverPersona,
  lerPersona,
  NIVEIS,
  pedidoDeBoasVindas,
  reescreverPersona,
  type ArquivoDaPasta,
  type ContextoDasBoasVindas,
} from "../src/index";

interface Caso {
  id: string;
  relogio: string;
  fuso: string;
  entrada: any;
  esperado: any;
}

const todos = Object.values(
  import.meta.glob<Caso>("../../../casos-de-prova/{estrutura,persona,boas-vindas}/*.json", { eager: true, import: "default" }),
);
const daFamilia = (prefixo: string) => todos.filter((c) => c.id.startsWith(prefixo)).sort((a, b) => a.id.localeCompare(b.id));

const arquivosDoCaso = (c: Caso): ArquivoDaPasta[] =>
  Object.entries(c.entrada.arquivos as Record<string, { texto: string | null; modificado: string }>).map(([caminho, a]) => ({ caminho, ...a }));

describe("estrutura das notas", () => {
  it("lê os quatro casos", () => expect(daFamilia("CP-EST-").length).toBe(4));
  for (const c of daFamilia("CP-EST-")) {
    it(c.id, () => {
      const estrutura = contarEstrutura(arquivosDoCaso(c), c.relogio, c.fuso);
      expect(estrutura).toEqual(c.esperado.estrutura);
      const json = JSON.stringify(estrutura);
      for (const proibido of (c.esperado.naoAparece ?? []) as string[]) expect(json, proibido).not.toContain(proibido);
    });
  }

  it("o caminho decomposto e a barra do Windows depois de trocada são a mesma pasta", () => {
    const e = contarEstrutura(
      [
        { caminho: "Diário/2026-11-28.md", texto: "[[Diário/2026-11-27]]\r\n", modificado: "2026-11-28T10:00:00-03:00" },
        { caminho: "Diário/2026-11-27.md", texto: "", modificado: "2026-11-27T10:00:00-03:00" },
      ],
      "2026-11-29T10:00:00-03:00",
      "America/Maceio",
    );
    expect(e.pastas).toBe(1);
    expect(e.pastasMaisCheias).toEqual([{ pasta: "Diário", notas: 2 }]);
    expect(e.links).toBe(1);
  });
});

describe("persona", () => {
  const [c] = daFamilia("CP-PER-");
  it("CP-PER-01 os três níveis", () => expect([...NIVEIS]).toEqual(c.esperado.niveis));
  for (const nome of Object.keys(c.esperado.lidas)) {
    it(`CP-PER-01 ${nome}`, () => {
      const nota = c.entrada.notas[nome] as string;
      expect(lerPersona(nota)).toEqual(c.esperado.lidas[nome]);
      expect(reescreverPersona(nota)).toBe(c.esperado.escrita[nome]);
    });
  }
  it("trocar o nível põe o campo depois do artigo e tirar o apaga", () => {
    const semNivel = c.entrada.notas.semNivel as string;
    expect(escreverPersona(semNivel, "nuncaUsei")).toBe(c.esperado.escrita.comNivel);
    expect(escreverPersona(c.entrada.notas.comNivel, null)).toBe(semNivel);
  });
});

describe("boas-vindas", () => {
  for (const c of daFamilia("CP-BOA-")) {
    for (const [nome, contexto] of Object.entries(c.entrada.contextos as Record<string, ContextoDasBoasVindas>)) {
      it(`${c.id} ${nome}`, () => {
        expect(pedidoDeBoasVindas(c.entrada.pedido, c.entrada.manual, contexto)).toBe(c.esperado.montados[nome]);
      });
    }
  }
});
