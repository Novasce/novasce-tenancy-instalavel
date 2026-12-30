import { describe, expect, it } from "vitest";
import { alvoRelativo, Nomes } from "../src";

describe("para onde um link vai", () => {
  const n = new Nomes(["a/b/Plano.md", "a/Plano.md", "Reunia\u0303o.md", "x/y/Ata.md"].map((caminho) => ({ caminho })));
  it("pelo nome a mais rasa ganha; pelo caminho, a do caminho", () => {
    expect(n.achar("plano")).toBe("a/Plano.md");
    expect(n.achar("a/b/Plano.md")).toBe("a/b/Plano.md");
    expect(n.achar("y/Ata")).toBe("x/y/Ata.md");
    expect(n.achar("Reunião")).toBe("Reunia\u0303o.md");
    expect(n.achar("nada")).toBeNull();
    expect(n.achar(" ")).toBeNull();
    expect(n.achar("__proto__")).toBeNull();
  });
  it("o relativo não sai da raiz", () => {
    expect(alvoRelativo("a/b/Plano.md", "../Ata%20de%20hoje.md#fim")).toBe("a/Ata de hoje.md");
    expect(alvoRelativo("a/b/Plano.md", "/x/y/Ata.md")).toBe("x/y/Ata.md");
    expect(alvoRelativo("a/Plano.md", "../../fora.md")).toBeNull();
    expect(alvoRelativo("a/Plano.md", "50%.md")).toBe("a/50%.md");
    expect(alvoRelativo("a/Plano.md", "#secao")).toBe("a");
  });
});
