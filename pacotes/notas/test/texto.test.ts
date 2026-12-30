import { describe, expect, it } from "vitest";
import { ForaDaRaiz } from "@novasce/pastas";
import { fraseDoErro, naoEhUtf8, nomeQueVale, paraODisco, paraOEditor, pastaQueVale } from "../src";

describe("ida e volta entre o disco e o editor", () => {
  const casos: Record<string, string> = {
    LF: "a\nb\n",
    CRLF: "a\r\nb\r\n\r\nc",
    CR: "a\rb\r",
    BOM: "\uFEFF# T\r\noi\r\n",
    misturado: "a\r\nb\nc\r\nd\re",
    vazio: "",
    "NFD e NFC": "Cafe\u0301 Café\r\n",
  };
  for (const [nome, bruto] of Object.entries(casos)) {
    it(`sem mexer, volta byte por byte: ${nome}`, () => expect(paraODisco(bruto, paraOEditor(bruto))).toBe(bruto));
  }

  it("a linha nova ganha o fim de linha do arquivo", () => {
    expect(paraODisco("\uFEFFa\r\nb\r\n", "a\nnova\nb\n")).toBe("\uFEFFa\r\nnova\r\nb\r\n");
    expect(paraODisco("a\nb\n", "a\nb\nc")).toBe("a\nb\nc");
    expect(paraODisco("", "a\nb")).toBe("a\nb");
  });

  it("num arquivo misturado, só a linha mexida muda", () => {
    const bruto = "um\r\ndois\ntres\r\nquatro\ncinco\r\n";
    expect(paraODisco(bruto, "um\ndois\nTRES\nquatro\ncinco\n")).toBe("um\r\ndois\nTRES\r\nquatro\ncinco\r\n");
    expect(paraODisco(bruto, "um\ndois\ntres\nno meio\nquatro\ncinco\n")).toBe("um\r\ndois\ntres\r\nno meio\r\nquatro\ncinco\r\n");
    expect(paraODisco(bruto, "um\nquatro\ncinco\n")).toBe("um\r\nquatro\ncinco\r\n");
  });

  it("reconhece o que não é UTF-8", () => {
    expect(naoEhUtf8("caf\uFFFD")).toBe(true);
    expect(naoEhUtf8("café")).toBe(false);
  });
});

describe("as frases", () => {
  it("o erro do sistema vira português, sem o caminho da máquina", () => {
    const e = (n: number) => new Error(`/casa/ana/Brain/a.md: No space left on device (os error ${n})`);
    expect(fraseDoErro(e(28))).toBe("o disco está sem espaço");
    expect(fraseDoErro(e(13))).toBe("o sistema não deixa mexer neste arquivo");
    expect(fraseDoErro(e(2))).toBe("a pasta ou o arquivo não está mais lá");
    expect(fraseDoErro(e(3), "windows")).toBe("a pasta ou o arquivo não está mais lá");
    expect(fraseDoErro(e(112), "windows")).toBe("o disco está sem espaço");
    expect(fraseDoErro(e(32), "windows")).toBe("outro programa está com o arquivo aberto");
    expect(fraseDoErro(e(99))).toBe("o sistema recusou (erro 99)");
    expect(fraseDoErro("/casa/ana/Brain/a.md: passa de 8 MB")).toBe("passa de 8 MB");
    expect(fraseDoErro("C:/Users/ana/a.md: passa de 8 MB", "windows")).toBe("passa de 8 MB");
    expect(fraseDoErro("já existe: /casa/ana/a.md")).toBe("já existe outro com esse nome");
    expect(fraseDoErro(new ForaDaRaiz("/casa/ana/a.md"))).toBe("é um atalho para fora das notas");
  });
});

describe("nomes", () => {
  it("limpa o que o link e o disco não aceitam", () => {
    expect(nomeQueVale("  Plano: a/b [1] #2 ", "linux")).toEqual({ nome: "Plano a b 1 2" });
    expect(nomeQueVale("Reunia\u0303o", "linux")).toEqual({ nome: "Reunião" });
    expect(nomeQueVale("a\nb\u0000c", "linux")).toEqual({ nome: "a b c" });
    expect(nomeQueVale("../../etc", "linux")).toEqual({ recusa: expect.stringContaining("ponto") });
    expect(nomeQueVale("Qual é?", "linux")).toEqual({ nome: "Qual é?" });
    expect(nomeQueVale('Qual "é"? *', "windows")).toEqual({ nome: "Qual é" });
    expect(nomeQueVale("fim. ", "windows")).toEqual({ nome: "fim" });
    expect(nomeQueVale("CON", "windows")).toHaveProperty("recusa");
    expect(nomeQueVale("Contas", "windows")).toEqual({ nome: "Contas" });
  });
  it("a pasta não sobe nem se esconde", () => {
    expect(pastaQueVale("/Ideias//Balcão/", "linux")).toEqual({ pasta: "Ideias/Balcão" });
    expect(pastaQueVale("", "linux")).toEqual({ pasta: "" });
    expect(pastaQueVale("Ideias/../..", "linux")).toHaveProperty("recusa");
    expect(pastaQueVale(".trash", "linux")).toHaveProperty("recusa");
  });
});
