import { describe, expect, it } from "vitest";
import { ArquivosNaMemoria } from "@novasce/pastas";
import { caminhoDoDia, lerObsidian, linhasDaArvore, montarArvore, notasNaMemoria, pastasAte, porNome, SEM_OBSIDIAN } from "../src";

const R = "/b";
const lista = (caminhos: string[], pastas: string[] = []) => ({ existe: true, notas: caminhos.map((caminho, i) => ({ caminho, mexida: i })), pastas, fechadas: 0, cortou: false });

describe("a árvore", () => {
  it("pastas primeiro, na ordem do português, com a conta das de dentro", () => {
    const a = montarArvore(lista(["Zeta.md", "Ágata.md", "Item 10.md", "Item 2.md", "Ideias/a.md", "Ideias/Balcão/b.md"], ["Ideias", "Ideias/Balcão", "Vazia"]));
    expect(a.total).toBe(6);
    expect(linhasDaArvore(a, new Set()).map((l) => l.nome)).toEqual(["Ideias", "Vazia", "Ágata", "Item 2", "Item 10", "Zeta"]);
    expect(linhasDaArvore(a, new Set(["Ideias"])).slice(0, 3)).toEqual([
      { tipo: "pasta", caminho: "Ideias", nome: "Ideias", nivel: 0, aberta: true, total: 2 },
      { tipo: "pasta", caminho: "Ideias/Balcão", nome: "Balcão", nivel: 1, aberta: false, total: 1 },
      { tipo: "nota", caminho: "Ideias/a.md", nome: "a", nivel: 1 },
    ]);
    expect(pastasAte("Ideias/Balcão/b.md")).toEqual(["Ideias", "Ideias/Balcão"]);
    expect(pastasAte("a.md")).toEqual([]);
  });

  it("procura sem acento: começo do nome, depois o nome, depois a pasta", () => {
    const l = lista(["Reuniões/ata.md", "A reunião.md", "Reunia\u0303o de quinta.md", "Reunião.md", "x.md"]);
    expect(porNome(l.notas, "REUNIAO", 9).achadas.map((n) => n.caminho)).toEqual(["Reunião.md", "Reunia\u0303o de quinta.md", "A reunião.md"]);
    expect(porNome(l.notas, "reuni", 2)).toMatchObject({ quantas: 4, achadas: [{}, {}] });
    expect(porNome(l.notas, "  ", 9).quantas).toBe(0);
  });

  it("a lista da memória pula o oculto, o código e o que a pessoa tirou", async () => {
    const m = notasNaMemoria(new ArquivosNaMemoria({ "/b/a.md": "Reunião\r\nàs 14h", "/b/.obsidian/x.md": "", "/b/repos/s/.git/HEAD": "", "/b/repos/s/LEIA.md": "reuniao", "/b/Fora/x.md": "reuniao", "/b/i/f.png": "" }));
    expect((await m.listar(R, ["Fora"])).notas.map((n) => n.caminho)).toEqual(["a.md"]);
    expect(await m.buscar(R, ["Fora"], "reuniao", 5)).toEqual({ achadas: [{ caminho: "a.md", linha: 1, trecho: "Reunião" }], cortou: false });
  });
});

describe("o que o Obsidian já diz", () => {
  const ler = (app: unknown, diario: unknown) =>
    lerObsidian(new ArquivosNaMemoria({ "/b/.obsidian/app.json": typeof app === "string" ? app : JSON.stringify(app), "/b/.obsidian/daily-notes.json": JSON.stringify(diario) }), R);
  it("a pasta e o formato do dia, e o que ele ignora", async () => {
    const c = await ler({ userIgnoreFilters: ["Velhas/", "../fora", 3], newFileLocation: "folder", newFileFolderPath: "Entrada" }, { folder: "Dias", format: "YYYY.MM.DD" });
    expect(c).toEqual({ ignorar: ["Velhas"], pastaDaNotaNova: "Entrada", pastaDoDiario: "Dias", formatoDoDiario: "YYYY.MM.DD" });
    expect(caminhoDoDia(c, "2026-10-28")).toBe("Dias/2026.10.28.md");
  });
  it("o que não se entende, ou sobe, vira o padrão da casa", async () => {
    expect(await ler("{quebrado", { folder: "../../fora", format: "dddd/../YYYY" })).toEqual(SEM_OBSIDIAN);
    expect(await ler([1], null)).toEqual(SEM_OBSIDIAN);
    expect(caminhoDoDia(SEM_OBSIDIAN, "2026-10-28")).toBe("Diário/2026-10-28.md");
  });
});
