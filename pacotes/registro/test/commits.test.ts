// O que a IA fez, lido do git: quem assinou, o que cada linha diz e o que pode voltar.
import { describe, expect, it } from "vitest";
import { argumentosDoLog, fraseDoQueVolta, iaDaAssinatura, lerFeitos, oQueVolta, situacaoDaPeca } from "../src/index";
import { lerCasos } from "./ler-casos";

const casos = lerCasos(import.meta.glob("../../../casos-de-prova/desfazer/*.json", { eager: true, import: "default" }), "CP-DES-").filter((c) => c.entrada.mudancas);
const CLAUDE = "Claude <noreply@anthropic.com>";
const bloco = (id: string, assinaturas: string, linhas: string[], pai = "p1", titulo = "Troca a capa") => `\u001e${id}\u001f${pai}\u001f1798700000\u001f${titulo}\u001f${assinaturas}\u001f\n\n${linhas.join("\n")}\n`;

describe("o Desfazer, caso a caso", () => {
  it("são os cinco casos do que a IA fez", () => expect(casos.map((c) => c.id)).toEqual(["CP-DES-05", "CP-DES-06", "CP-DES-07", "CP-DES-08", "CP-DES-09"]));
  for (const c of casos)
    it(`${c.id} ${c.regra}`, () => {
      const [f] = lerFeitos(bloco("c1", CLAUDE, c.entrada.mudancas));
      const situacoes = f.pecas.map((p) => situacaoDaPeca(p, (x) => c.entrada.noDisco[x] ?? null));
      const v = oQueVolta(situacoes);
      expect({ situacoes, acao: v.acao, frase: fraseDoQueVolta(v) }).toEqual(c.esperado);
    });
});

describe("a leitura do git", () => {
  it("só entra o commit que uma IA assinou, pelo endereço e não pelo nome", () => {
    expect(iaDaAssinatura(CLAUDE)).toBe("claude");
    expect(iaDaAssinatura("Lia <lia@exemplo.invalid>\u001dCodex <noreply@openai.com>")).toBe("codex");
    expect(iaDaAssinatura("gemini-code-assist[bot] <1+gemini-code-assist[bot]@users.noreply.github.com>")).toBe("agy");
    for (const gente of ["", "Claude Dias <claude@exemplo.invalid>", "Gemini Souza <g@exemplo.invalid>"]) expect(iaDaAssinatura(gente)).toBeNull();
    const saida = bloco("c2", "Claude Dias <claude@exemplo.invalid>", []) + bloco("c1", CLAUDE, [":000000 100644 0000 bbbb A\tPeça A.md"], "");
    expect(lerFeitos(saida)).toEqual([{ id: "c1", pai: null, em: 1798700000000, ia: "claude", titulo: "Troca a capa", pecas: [{ arquivos: [{ caminho: "Peça A.md", antes: null, depois: "bbbb" }], porAqui: true }] }]);
  });

  it("nome que o git põe entre aspas não volta por aqui, e saída vazia não tem feito", () => {
    const [f] = lerFeitos(bloco("c1", CLAUDE, [':100644 100644 aaaa bbbb M\t"com\\taspas.md"']));
    expect(f.pecas[0].porAqui).toBe(false);
    expect(lerFeitos("")).toEqual([]);
    expect(fraseDoQueVolta(oQueVolta([]))).toBe("Não mexeu em arquivo.");
  });

  it("a foto não volta por aqui, e a contagem casa com o arquivo certo", () => {
    const [f] = lerFeitos(bloco("c1", CLAUDE, [":100644 100644 aaaa bbbb M\tcapa.md", ":100644 100644 aaaa bbbb M\tcapa.png", ":100644 100644 aaaa aaaa R100\tde.png\tpara.png", "3\t1\tcapa.md", "-\t-\tcapa.png", "-\t-\tde.png => para.png"]));
    expect(f.pecas.map((p) => p.porAqui)).toEqual([true, false, false]);
  });

  it("o pedido ao git não depende da configuração da pessoa e diz desde quando", () => {
    const a = argumentosDoLog(Date.parse("2026-12-24T12:00:00Z"), 200, "HEAD");
    expect(a).toContain("--since=2026-12-24T12:00:00.000Z");
    expect(a.slice(-2)).toEqual(["HEAD", "--"]);
  });
});
