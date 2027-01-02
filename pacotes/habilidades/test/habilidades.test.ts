import { describe, expect, it } from "vitest";
import { pedidoFinal, ROTINAS_DO_DIA } from "@novasce/dia";
import { ArquivosNaMemoria } from "@novasce/pastas";
import { caminhoParaAIa, comparar, desinstalar, habilidadesDoAplicativo, instalar, lerHabilidade, LETRAS_PARA_INSTALAR, listarHabilidades, olharDestino, pedidoDaHabilidade, type Habilidade } from "../src/index";

const B = "/casa/Brain";
const S = `${B}/.agents/skills`;
const INTEIRA = "---\nname: conferir-moldura\ndescription: Confere a medida antes do corte.\n---\n# Conferir\n\n1. Ler a **medida**\n2. Ver a [tabela](x.md)\n   com calma\n3. Dizer o que falta\n\n## Notas\n\n1. outra lista\n";
const uma = async (a: ArquivosNaMemoria, pasta: string): Promise<Habilidade> => (await listarHabilidades(a, B, "linux")).habilidades.find((h) => h.pasta === pasta)!;

describe("ler o arquivo", () => {
  it("o nome, a frase e os passos, sem as marcas", () => {
    expect(lerHabilidade(INTEIRA)).toEqual({ nome: "conferir-moldura", frase: "Confere a medida antes do corte.", passos: ["Ler a medida", "Ver a tabela", "Dizer o que falta"], aviso: null });
    expect(lerHabilidade("\uFEFF" + INTEIRA.replace(/\n/g, "\r\n"))).toEqual(lerHabilidade(INTEIRA));
  });
  it("a frase em mais de uma linha e entre aspas", () => {
    const de = (d: string) => lerHabilidade(`---\nname: a\ndescription: ${d}\nlicense: x\n---\n`).frase;
    expect([de(">-\n  Uma frase\n  em duas linhas."), de("|\n  Uma\n  só"), de('"Com: dois pontos"'), de("'d''água'"), de("começa aqui\n  e segue")]).toEqual(["Uma frase em duas linhas.", "Uma só", "Com: dois pontos", "d'água", "começa aqui e segue"]);
  });
  it("os passos em títulos, os que são todos 1, e o que está num bloco de código não conta", () => {
    expect(lerHabilidade("## Passo 1: Ler\n\n1. detalhe\n\n## Passo 2: Fazer\n").passos).toEqual(["Ler", "Fazer"]);
    expect(lerHabilidade("1. a\n1. b\n1. c\n").passos).toEqual(["a", "b", "c"]);
    expect(lerHabilidade("1. a\n2. b\n\ntexto\n\n1. outra\n").passos).toEqual(["a", "b"]);
    expect(lerHabilidade("```\n1. código\n```\n\n1. passo\n").passos).toEqual(["passo"]);
    expect(lerHabilidade("Sem passo nenhum.").passos).toEqual([]);
  });
  it("arquivo torto vira aviso, e mostra o que dá", () => {
    expect(lerHabilidade("")).toMatchObject({ nome: null, frase: "", aviso: "O arquivo está vazio." });
    expect(lerHabilidade("# Solta\n\nFaz uma coisa.\n")).toMatchObject({ nome: null, frase: "Faz uma coisa.", aviso: "O arquivo não tem o cabeçalho com o nome e a frase." });
    expect(lerHabilidade("---\nname: x\n\nsem fim").aviso).toBe("O cabeçalho do arquivo abre e não fecha.");
    expect(lerHabilidade("---\nname: x\n---\n").aviso).toBe("Falta a frase no cabeçalho do arquivo.");
    expect(lerHabilidade("---\n: [\n\t{{\n---\n").aviso).toBe("Falta o nome e a frase no cabeçalho do arquivo.");
  });
});

describe("a lista de um cérebro", () => {
  it("uma torta não esconde as outras, e cada uma diz o que tem", async () => {
    const a = new ArquivosNaMemoria(
      { [`${S}/inteira/SKILL.md`]: INTEIRA, [`${S}/inteira/tabela.csv`]: "1", [`${S}/vazia/SKILL.md`]: " \n", [`${S}/sem arquivo/leia.md`]: "x", [`${S}/desfeita/`]: "", [`${S}/fora/SKILL.md`]: "x", [`${S}/solto.md`]: "x", [`${S}/.oculta/SKILL.md`]: "x", [`${S}/com#sinal/SKILL.md`]: INTEIRA, [`${S}/letras/SKILL.md`]: "ol\uFFFD" },
      { [`${S}/fora/SKILL.md`]: "/outra/SKILL.md" },
    );
    const { habilidades, cortou } = await listarHabilidades(a, B, "linux");
    expect(cortou).toBe(false);
    expect(Object.fromEntries(habilidades.map((h) => [h.pasta, [h.outros, h.naoUsa, h.naoInstala]]))).toEqual({
      "com#sinal": [0, "O nome da pasta tem sinais que o pedido não leva.", "O nome da pasta tem sinais que o pedido não leva."],
      fora: [0, "É um atalho para fora deste cérebro, e o Tenancy não lê.", "É um atalho para fora deste cérebro, e o Tenancy não lê."],
      inteira: [1, null, null],
      letras: [0, null, "O arquivo tem letras que não se leem, e a cópia sairia diferente."],
      "sem arquivo": [1, "A pasta não tem o arquivo SKILL.md.", "A pasta não tem o arquivo SKILL.md."],
      vazia: [0, "O arquivo está vazio.", "O arquivo está vazio."],
    });
  });
  it("sem a pasta, a lista é vazia; a grande demais se usa e não se copia", async () => {
    expect(await listarHabilidades(new ArquivosNaMemoria(), B, "linux")).toEqual({ habilidades: [], cortou: false });
    const h = await uma(new ArquivosNaMemoria({ [`${S}/g/SKILL.md`]: "a".repeat(LETRAS_PARA_INSTALAR + 1) }), "g");
    expect([h.naoUsa, h.naoInstala]).toEqual([null, "O arquivo passa de 256 KB."]);
  });
  it("as do aplicativo estão inteiras, com nome, frase e passos", () => {
    const todas = habilidadesDoAplicativo("windows");
    expect(todas.map((h) => [h.pasta, h.lida.nome, h.lida.passos.length, h.lida.aviso, h.naoInstala])).toEqual([["briefing-do-dia", "briefing-do-dia", 5, null, null], ["briefing-de-vendas", "briefing-de-vendas", 5, null, null]]);
    expect(todas.map((h) => h.texto).join()).not.toMatch(/SOPEC|NOVASCE|Food/i);
  });
});

describe("instalar", () => {
  const nova = habilidadesDoAplicativo("linux")[0];
  const onde = ".agents/skills/briefing-do-dia/SKILL.md";

  it("nasce igual, letra por letra; de novo, já está lá; e desfazer tira", async () => {
    const a = new ArquivosNaMemoria();
    expect(await olharDestino(a, B, nova, "linux")).toEqual({ tipo: "livre", caminho: onde });
    expect(await instalar(a, B, nova, "linux")).toEqual({ instalou: true, caminho: onde });
    expect(a.todos()).toEqual({ [`${B}/${onde}`]: nova.texto });
    expect(await instalar(a, B, nova, "linux")).toEqual({ instalou: false, ha: { tipo: "igual", caminho: onde } });
    expect(await desinstalar(a, B, onde, nova.texto!)).toBe("saiu");
    expect(a.todos()).toEqual({});
    expect(await desinstalar(a, B, onde, nova.texto!)).toBe("nao-esta");
  });
  it("nunca grava por cima, e a mudada depois de instalar não sai", async () => {
    const a = new ArquivosNaMemoria({ [`${B}/${onde}`]: "minha\n" });
    expect(await instalar(a, B, nova, "linux")).toEqual({ instalou: false, ha: { tipo: "diferente", caminho: onde, texto: "minha\n" } });
    expect(await desinstalar(a, B, onde, nova.texto!)).toBe("mudou");
    expect(a.todos()).toEqual({ [`${B}/${onde}`]: "minha\n" });
  });
  it("o arquivo que nasce entre a leitura e a gravação fica, e a resposta diz o que há", async () => {
    const a = new ArquivosNaMemoria();
    const trocar = a.trocarDentro.bind(a);
    a.trocarDentro = (...x) => (a.gravar(`${B}/${onde}`, "de outro\n"), trocar(...x));
    expect(await instalar(a, B, nova, "linux")).toEqual({ instalou: false, ha: { tipo: "diferente", caminho: onde, texto: "de outro\n" } });
  });
  it("a pasta com outras coisas, o arquivo no lugar da pasta e o atalho para fora não recebem", async () => {
    const porque = async (arquivos: Record<string, string>, links: Record<string, string> = {}) => {
      const a = new ArquivosNaMemoria(arquivos, links);
      const r = await instalar(a, B, nova, "linux");
      expect(a.todos()).toEqual(arquivos);
      return "ha" in r && r.ha.tipo === "ocupado" ? r.ha.porque : r;
    };
    expect(await porque({ [`${S}/briefing-do-dia/outra.md`]: "x" })).toBe("Já existe uma pasta com este nome, com outras coisas dentro.");
    expect(await porque({ [`${S}/briefing-do-dia`]: "x" })).toBe("Já existe um arquivo com este nome, no lugar da pasta.");
    expect(await porque({}, { [`${S}/briefing-do-dia`]: "/fora/x" })).toBe("Já existe um atalho com este nome, que não abre.");
    expect(await porque({ [`${S}/briefing-do-dia/SKILL.md`]: "x" }, { [`${S}/briefing-do-dia/SKILL.md`]: "/fora/SKILL.md" })).toBe("O lugar é um atalho para fora deste cérebro.");
  });
  it("o nome é o mesmo com o acento de outra forma, e no Windows também com outra caixa", async () => {
    const h = { ...nova, pasta: "Lição" };
    const nfd = "Lição".normalize("NFD");
    expect(await olharDestino(new ArquivosNaMemoria({ [`${S}/${nfd}/SKILL.md`]: "x" }), B, h, "linux")).toMatchObject({ tipo: "diferente", caminho: `.agents/skills/${nfd}/SKILL.md` });
    const a = new ArquivosNaMemoria({ [`${S}/LIÇÃO/SKILL.md`]: "x" });
    expect([(await olharDestino(a, B, h, "windows")).tipo, (await olharDestino(a, B, h, "linux")).tipo]).toEqual(["diferente", "livre"]);
  });
  it("a que não se leva não vai, mesmo pedida", async () => {
    const a = new ArquivosNaMemoria({ [`${S}/letras/SKILL.md`]: "ol\uFFFD" });
    expect(await instalar(a, "/casa/Espaços/Ateliê", await uma(a, "letras"), "linux")).toMatchObject({ instalou: false });
    expect(Object.keys(a.todos())).toHaveLength(1);
  });
});

describe("comparar", () => {
  const onde = (la: string, aqui: string) => comparar(la, aqui).linhas.map((l) => `${{ igual: " ", la: "-", aqui: "+", pulo: "~" }[l.onde]}${l.texto}`);
  it("mostra o que muda, com duas linhas em volta", () => {
    expect(onde("a\nb\nc\nd\ne\nf", "a\nb\nc\nX\ne\nf")).toEqual(["~", " b", " c", "-d", "+X", " e", " f"]);
    expect(onde("a\nb", "a\nn\nb")).toEqual([" a", "+n", " b"]);
  });
  it("só o fim da linha é dito à parte, e igual não tem linha", () => {
    expect(comparar("a\r\nb", "a\nb")).toEqual({ soFimDeLinha: true, linhas: [], cortou: false });
    expect(comparar("a", "a")).toEqual({ soFimDeLinha: false, linhas: [], cortou: false });
  });
  it("dois textos enormes e diferentes não travam, e a lista se corta", () => {
    const grande = (x: string) => Array.from({ length: 5_000 }, (_, i) => `${x}${i}`).join("\n");
    const r = comparar(grande("a"), grande("b"));
    expect([r.linhas.length, r.cortou]).toEqual([400, true]);
  });
});

it("o pedido é o mesmo de uma rotina com habilidade; fora da pasta do cérebro, o caminho vai inteiro", () => {
  const r = ROTINAS_DO_DIA.time;
  const h = { pasta: r.habilidade! };
  const caminho = `.agents/skills/${h.pasta}/SKILL.md`;
  expect(pedidoDaHabilidade(h, caminhoParaAIa(B, `${B}/`, caminho), r.pedido)).toBe(pedidoFinal(r));
  expect(pedidoDaHabilidade(h, caminhoParaAIa(B, `${B}/repos/atelie`, caminho), " ")).toBe(`Use a habilidade briefing-do-dia (${B}/${caminho}).`);
});
