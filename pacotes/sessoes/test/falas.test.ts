// Só as falas: nada se perde, seja qual for a tela, e a dúvida é sempre fala.
import { describe, expect, it } from "vitest";
import { arquivosMudados, linhaDasEtapas, paragrafos, separarFalas } from "../src/index";

const telas = import.meta.glob<string>("../../../casos-de-prova/tela/*.txt", { eager: true, import: "default", query: "?raw" });
const tipos = (texto: string) => separarFalas(texto.split("\n")).map((t) => t.tipo);

describe("só as falas", () => {
  it("cada linha de cada tela dos casos cai num trecho só, na ordem", () => {
    for (const [nome, texto] of Object.entries(telas)) {
      const linhas = texto.split("\n");
      expect(separarFalas(linhas).flatMap((t) => t.linhas), nome).toEqual(linhas.map((l) => l.replace(/\u00a0/g, " ").trimEnd()));
    }
  });

  it("nada se perde em telas sorteadas, cortadas em qualquer lugar", () => {
    const todas = Object.values(telas).flatMap((t) => t.split("\n"));
    let semente = 7;
    const sorte = (n: number) => (semente = (semente * 48271) % 2147483647) % n;
    for (let vez = 0; vez < 400; vez++) {
      const linhas = Array.from({ length: sorte(60) }, () => todas[sorte(todas.length)]);
      expect(separarFalas(linhas).flatMap((t) => t.linhas)).toEqual(linhas.map((l) => l.replace(/\u00a0/g, " ").trimEnd()));
    }
  });

  it("uma fala com parêntese, lista, árvore de pastas ou verbo em inglês continua fala", () => {
    for (const t of ["● Pronto (com os testes).", "● As pastas:\n\n  src\n  └── rodape.html", "● Li os três:\n  - um\n  - dois", "• Added é o nome da coluna.", "• Added o rodapé novo"]) expect(tipos(t)).toEqual(["fala"]);
  });

  it("etapa em curso, de conector e recolhida pela própria CLI", () => {
    for (const t of ["● Bash(npm test)\n  ⎿  Running…", "● atelie - buscar (MCP)(nome: \"peça\")\n  ⎿  3 itens", "● Read 3 files (ctrl+o to expand)", "• Running npm test", "✻ Pensando… (12s · esc to interrupt)"]) expect(tipos(t)).toEqual(["etapas"]);
  });

  it("o texto ainda não enviado fica na caixa, com o rodapé", () => {
    const b = "─".repeat(40);
    const t = separarFalas(["● Pronto.", "", b, "❯ e agora arrume", "  o título", b, "  ? for shortcuts"]);
    expect(t.map((x) => [x.tipo, x.linhas.length])).toEqual([["fala", 2], ["rodape", 5]]);
  });

  it("a linha das etapas conta cada arquivo uma vez e, trabalhando, diz o que ela faz agora", () => {
    expect(arquivosMudados(["Update(a.md)", "Update(a.md)", "Write(b.md)", "Read(c.md)", "Edited 2 files (+3 -1)", "Edited d.md (+1 -0)"])).toBe(5);
    const [t] = separarFalas(["● Read(a.md)", "  ⎿  10 lines", "", "● Bash(npm test)", "  ⎿  Running…", "", "✻ Pensando… (3s · esc to interrupt)"]);
    expect([linhaDasEtapas(t, false), linhaDasEtapas(t, true)]).toEqual(["2 etapas", "Agora: Bash(npm test)"]);
  });

  it("a linha que a CLI quebrou por largura se junta; a que a IA quebrou, não", () => {
    const textos = (l: string[], colunas: number) => paragrafos(l, colunas).map((p) => p.texto);
    expect(textos(["● uma frase comprida que a", "  tela quebrou no meio"], 30)).toEqual(["uma frase comprida que a tela quebrou no meio"]);
    expect(textos(["● curta", "  outra linha", "", "  - um item que não coube na", "    linha dele", "  - dois"], 30)).toEqual(["curta", "outra linha", "- um item que não coube na linha dele", "- dois"]);
    expect(paragrafos(["● a tabela que ocupa a linha", "  │ nome │ dia │"], 30).map((p) => p.desenho)).toEqual([false, true]);
  });
});
