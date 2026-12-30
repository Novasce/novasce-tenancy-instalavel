import { beforeEach, describe, expect, it } from "vitest";
import { ArquivosNaMemoria } from "@novasce/pastas";
import { Caderno, notasNaMemoria, type EditorLigado, type Folha } from "../src";

const R = "/b";
const onde = { raiz: R, pular: [] };

/** Um disco que pode recusar, e que avisa antes de cada troca. */
class Disco extends ArquivosNaMemoria {
  recusa: string | null = null;
  antesDeTrocar: (caminho: string) => void = () => {};
  trocas = 0;
  override trocarDentro(raiz: string, caminho: string, antes: string | null, depois: string): boolean {
    this.antesDeTrocar(caminho);
    if (this.recusa) throw new Error(`${caminho}: ${this.recusa}`);
    this.trocas++;
    return super.trocarDentro(raiz, caminho, antes, depois);
  }
}
class EditorDeTeste implements EditorLigado {
  constructor(public t: string) {}
  texto = () => this.t;
  trocar = (t: string) => void (this.t = t);
}

let disco: Disco, c: Caderno, e: EditorDeTeste, desligar: () => void;
const montar = (arquivos: Record<string, string>) => {
  disco = new Disco(Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [`${R}/${k}`, v])));
  c = new Caderno({ arquivos: disco, mao: notasNaMemoria(disco), sistema: "linux" });
};
const folha = (): Folha => {
  const s = c.ver();
  if (s.fase !== "aberta") throw new Error(`não está aberta: ${s.fase}`);
  return s.folha;
};
const ligar = () => {
  e = new EditorDeTeste(folha().texto);
  desligar = c.ligar(e);
};
const abrir = async (nome: string) => {
  await c.abrir(R, nome);
  ligar();
};
const digitar = async (t: string) => {
  e.t += t;
  c.escreveu(e.t);
  await c.gravar();
};
const no = (nome: string) => disco.ler(`${R}/${nome}`);

beforeEach(() => montar({ "a.md": "um\r\n", "b.md": "[[a]]\n" }));

describe("abrir e gravar", () => {
  it("na primeira tecla deixa de dizer que está gravada, antes de o texto ser enviado", async () => {
    await abrir("a.md");
    e.t += "x";
    c.mexeu();
    expect(folha().situacao).toBe("por-gravar");
    await c.gravar();
    expect([folha().situacao, no("a.md")]).toEqual(["gravada", "um\r\nx"]);
  });

  it("abre, grava no jeito do arquivo e não regrava o que não mudou", async () => {
    await abrir("a.md");
    expect(folha()).toMatchObject({ texto: "um\n", situacao: "gravada" });
    await c.gravar();
    await c.conferir();
    expect(disco.trocas).toBe(0);
    await digitar("dois");
    expect(no("a.md")).toBe("um\r\ndois");
    expect(folha().situacao).toBe("gravada");
  });

  it("trocar de nota leva ao disco a tecla que o editor ainda não mandou", async () => {
    await abrir("a.md");
    e.t += "sem aviso";
    await c.abrir(R, "b.md");
    await c.gravar();
    expect(no("a.md")).toBe("um\r\nsem aviso");
    expect(no("b.md")).toBe("[[a]]\n");
  });

  it("abrir a que já está aberta não desliga o editor", async () => {
    await abrir("a.md");
    await c.abrir(R, "a.md");
    await digitar("x");
    expect(no("a.md")).toBe("um\r\nx");
  });

  it("dois cliques seguidos: vale o último", async () => {
    await Promise.all([c.abrir(R, "a.md"), c.abrir(R, "b.md")]);
    expect(folha().caminho).toBe("b.md");
  });

  it("o aviso atrasado do editor de antes não escreve na nota de agora", async () => {
    await abrir("a.md");
    await c.abrir(R, "b.md");
    c.escreveu("texto da nota a");
    await c.gravar();
    expect(no("b.md")).toBe("[[a]]\n");
    desligar();
    expect(folha().texto).toBe("[[a]]\n");
  });

  it("a nota que não existe, a que não dá para ler e a que sai da raiz", async () => {
    await c.abrir(R, "nada.md");
    expect(c.ver()).toEqual({ fase: "sumiu", raiz: R, caminho: "nada.md" });
    disco = new Disco({ "/fora/x.md": "reservado" }, { "/b/atalho.md": "/fora/x.md" });
    c = new Caderno({ arquivos: disco, mao: notasNaMemoria(disco), sistema: "linux" });
    await c.abrir(R, "atalho.md");
    expect(c.ver()).toMatchObject({ fase: "falhou", motivo: "é um atalho para fora das notas" });
  });

  it("o que não é UTF-8 só se lê", async () => {
    montar({ "t.md": "caf\uFFFD" });
    await abrir("t.md");
    expect(folha().situacao).toBe("so-leitura");
    e.t = "outro";
    await c.gravar();
    expect(no("t.md")).toBe("caf\uFFFD");
  });

  it("quem digita enquanto grava é gravado em seguida", async () => {
    await abrir("a.md");
    let uma = true;
    disco.antesDeTrocar = () => {
      if (uma) c.escreveu((e.t += "!"));
      uma = false;
    };
    await digitar("x");
    await c.gravar();
    expect(no("a.md")).toBe("um\r\nx!");
  });
});

describe("a nota nova", () => {
  it("só nasce com a primeira tecla", async () => {
    c.nova(R, "Ideias/Plano.md", "# Plano\n\n");
    ligar();
    expect(folha().situacao).toBe("nova");
    await c.gravar();
    await c.conferir();
    expect(no("Ideias/Plano.md")).toBeNull();
    c.fechar();
    expect(c.porGravar()).toEqual([]);
    c.nova(R, "Ideias/Plano.md", "# Plano\n\n");
    ligar();
    await digitar("oi");
    expect(no("Ideias/Plano.md")).toBe("# Plano\n\noi");
    expect(folha().situacao).toBe("gravada");
  });

  it("se alguém criou antes, não grava por cima", async () => {
    c.nova(R, "n.md", "# n\n\n");
    ligar();
    disco.gravar(`${R}/n.md`, "de outra pessoa");
    await digitar("meu");
    expect(no("n.md")).toBe("de outra pessoa");
    expect(folha()).toMatchObject({ situacao: "conflito", doDisco: "de outra pessoa", texto: "# n\n\nmeu" });
  });
});

describe("o disco recusa", () => {
  it("sem espaço: o texto fica, o motivo aparece e a conferência tenta de novo", async () => {
    await abrir("a.md");
    disco.recusa = "No space left on device (os error 28)";
    await digitar("importante");
    expect(folha()).toMatchObject({ situacao: "erro", motivo: "o disco está sem espaço", texto: "um\nimportante" });
    expect(no("a.md")).toBe("um\r\n");
    await expect(c.despejar()).rejects.toThrow("a nota a: o disco está sem espaço");
    // Sair da nota e voltar não perde.
    await c.abrir(R, "b.md");
    expect(c.porGravar().map((f) => f.caminho)).toEqual(["a.md"]);
    await abrir("a.md");
    expect(folha().texto).toBe("um\nimportante");
    disco.recusa = null;
    await c.conferir();
    expect(folha().situacao).toBe("gravada");
    expect(no("a.md")).toBe("um\r\nimportante");
    await c.despejar();
  });

  it("a nota presa de outra página também vai quando dá", async () => {
    await abrir("a.md");
    disco.recusa = "Permission denied (os error 13)";
    await digitar("x");
    await c.abrir(R, "b.md");
    disco.recusa = null;
    await c.conferir();
    expect(no("a.md")).toBe("um\r\nx");
  });
});

describe("mudou por fora", () => {
  it("sem nada por gravar, a tela acompanha o disco", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "um\r\ndo Obsidian\r\n");
    await c.conferir();
    expect(e.t).toBe("um\ndo Obsidian\n");
    expect(folha().situacao).toBe("gravada");
  });

  it("só o fim de linha mudou: não é conflito, e vale o do disco", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "um\n");
    await digitar("x");
    expect(no("a.md")).toBe("um\nx");
  });

  it("dos dois lados: nada é gravado até escolher", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "de lá");
    await digitar("meu");
    expect(folha()).toMatchObject({ situacao: "conflito", doDisco: "de lá", texto: "um\nmeu" });
    await digitar(" e mais");
    await c.conferir();
    expect(no("a.md")).toBe("de lá");
    expect(folha().texto).toBe("um\nmeu e mais");
    await expect(c.despejar()).rejects.toThrow("falta escolher");
    await c.abrir(R, "b.md");
    await abrir("a.md");
    expect(folha().situacao).toBe("conflito");
  });

  it("a do disco, com volta", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "de lá");
    await digitar("meu");
    const desfazer = c.ficarComADoDisco();
    expect(e.t).toBe("de lá");
    expect(folha().situacao).toBe("gravada");
    expect(await desfazer()).toBe("O seu texto voltou para a nota.");
    expect(no("a.md")).toBe("um\nmeu");
  });

  it("a minha, com volta", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "de lá\r\n");
    await digitar("meu");
    const desfazer = await c.ficarComAMinha();
    expect(no("a.md")).toBe("um\r\nmeu");
    expect(await desfazer()).toBe("O texto do disco voltou para a nota.");
    expect(no("a.md")).toBe("de lá\r\n");
    expect(e.t).toBe("de lá\n");
  });

  it("a minha, se o disco mudou de novo, não grava por cima", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "de lá");
    await digitar("meu");
    disco.gravar(`${R}/a.md`, "de lá, outra vez");
    await expect(c.ficarComAMinha()).rejects.toThrow("mudou de novo");
    expect(no("a.md")).toBe("de lá, outra vez");
    expect(folha().doDisco).toBe("de lá, outra vez");
  });

  it("a minha não passa por cima do que não é UTF-8", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "caf\uFFFD");
    await digitar("meu");
    await expect(c.ficarComAMinha()).rejects.toThrow("UTF-8");
    expect(no("a.md")).toBe("caf\uFFFD");
  });

  it("as duas: a minha vai para uma nota ao lado", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "de lá");
    await digitar("meu");
    const nome = await c.guardarAsDuas("28-10 14h05");
    expect(nome).toBe("a (o que escrevi em 28-10 14h05).md");
    expect(no(nome)).toBe("um\r\nmeu");
    expect([no("a.md"), e.t, folha().situacao]).toEqual(["de lá", "de lá", "gravada"]);
  });

  it("sumiu: o texto fica aqui, não volta sozinho, e grava de novo quando a pessoa manda", async () => {
    await abrir("a.md");
    disco.apagar(`${R}/a.md`);
    await c.conferir();
    expect(folha().situacao).toBe("sumiu");
    await digitar("mais");
    expect(no("a.md")).toBeNull();
    await c.gravarDeNovo();
    expect(no("a.md")).toBe("um\r\nmais");
    expect(folha().situacao).toBe("gravada");
  });

  it("largar joga fora só depois de a pessoa mandar", async () => {
    await abrir("a.md");
    disco.apagar(`${R}/a.md`);
    await digitar("mais");
    c.descartar();
    expect(c.ver()).toEqual({ fase: "nada" });
    expect(c.porGravar()).toEqual([]);
    expect(no("a.md")).toBeNull();
  });
});

describe("renomear e mover", () => {
  it("grava antes, leva a nota, acerta os links e o título, e desfaz", async () => {
    montar({ "Plano.md": "# Plano\r\n", "b.md": "[[Plano#x|ver]] ![[Plano]] `[[Plano]]` [p](Plano.md)\n", "P/c.md": "[[plano]]" });
    const antes = { ...disco.todos(), "/b/Plano.md": "# Plano\r\nfim" };
    await abrir("Plano.md");
    e.t += "fim";
    const m = await c.mudar({ nome: "Rumo" }, onde, []);
    expect(m).toMatchObject({ acertadas: 2, ficaram: [] });
    expect(disco.todos()).toEqual({ "/b/Rumo.md": "# Rumo\r\nfim", "/b/b.md": "[[Rumo#x|ver]] ![[Rumo]] `[[Plano]]` [p](Rumo.md)\n", "/b/P/c.md": "[[Rumo]]" });
    expect([e.t, folha().caminho, folha().situacao, folha().mudando]).toEqual(["# Rumo\nfim", "Rumo.md", "gravada", false]);
    expect(await c.desfazerMudanca(m.mudanca)).toEqual([]);
    expect(disco.todos()).toEqual(antes);
    expect([e.t, folha().caminho]).toEqual(["# Plano\nfim", "Plano.md"]);
  });

  it("mover para uma pasta que existe com outra forma de acento usa a do disco", async () => {
    montar({ "a.md": "x", "Balca\u0303o/z.md": "[a](../a.md) [[a]]" });
    await abrir("a.md");
    const m = await c.mudar({ pasta: "Balcão" }, onde, []);
    expect(m.mudanca.para).toBe("Balca\u0303o/a.md");
    expect(no("Balca\u0303o/a.md")).toBe("x");
  });

  it("recusa o destino que existe, o mesmo nome e o que sai da pasta", async () => {
    await abrir("a.md");
    await expect(c.mudar({ nome: "b" }, onde, [])).rejects.toThrow("Já existe uma nota com esse nome");
    await expect(c.mudar({ nome: "a" }, onde, [])).rejects.toThrow("O nome é o mesmo");
    await expect(c.mudar({ pasta: "../fora" }, onde, [])).rejects.toThrow("ponto");
    await expect(c.mudar({ pasta: "" }, onde, [])).rejects.toThrow("Já está nessa pasta");
    expect(Object.keys(disco.todos())).toEqual(["/b/a.md", "/b/b.md"]);
    expect(folha().mudando).toBe(false);
  });

  it("a nota que mudou no meio e a que não é UTF-8 ficam como estavam, e são ditas", async () => {
    montar({ "a.md": "x", "b.md": "[[a]]", "c.md": "[[a]]", "t.md": "[[a]] caf\uFFFD" });
    await abrir("a.md");
    disco.antesDeTrocar = (caminho) => caminho.endsWith("/b.md") && disco.gravar(caminho, "[[a]] e mais");
    const m = await c.mudar({ nome: "z" }, onde, []);
    expect(m).toMatchObject({ acertadas: 1, ficaram: ["t.md", "b.md"] });
    expect([no("b.md"), no("c.md"), no("t.md")]).toEqual(["[[a]] e mais", "[[z]]", "[[a]] caf\uFFFD"]);
  });

  it("o disco recusa no meio: tudo volta", async () => {
    montar({ "a.md": "x", "b.md": "[[a]]", "c.md": "[[a]]" });
    const antes = disco.todos();
    await abrir("a.md");
    let n = 0;
    disco.antesDeTrocar = () => void (disco.recusa = ++n === 2 ? "No space left on device (os error 28)" : null);
    await expect(c.mudar({ nome: "z" }, onde, [])).rejects.toThrow("o disco está sem espaço. Nada mudou.");
    expect(disco.todos()).toEqual(antes);
    expect(folha().caminho).toBe("a.md");
  });

  it("do lado do Pessoal, o link para a nota de um espaço também se acerta", async () => {
    disco = new Disco({ "/p/dia.md": "[[Plano]]", "/s/Plano.md": "x" });
    c = new Caderno({ arquivos: disco, mao: notasNaMemoria(disco), sistema: "linux" });
    await c.abrir("/s", "Plano.md");
    ligar();
    expect((await c.mudar({ nome: "Rumo" }, { raiz: "/s", pular: [] }, [{ raiz: "/p", pular: [] }])).acertadas).toBe(1);
    expect(disco.ler("/p/dia.md")).toBe("[[Rumo]]");
  });

  it("com conflito aberto, não muda de lugar", async () => {
    await abrir("a.md");
    disco.gravar(`${R}/a.md`, "de lá");
    e.t += "meu";
    await expect(c.mudar({ nome: "z" }, onde, [])).rejects.toThrow("ainda não está gravada");
    expect(folha().situacao).toBe("conflito");
  });

  it("cinco mil notas em menos de 3 s", async () => {
    const muitas: Record<string, string> = { "Alvo.md": "# Alvo\n" };
    for (let i = 0; i < 5000; i++) muitas[`p${i % 80}/nota ${i}.md`] = `# Nota ${i}\n\n${"texto ".repeat(80)}${i % 10 === 0 ? "[[Alvo]]" : `[[nota ${i + 1}]]`}\n`;
    const d = new ArquivosNaMemoria(Object.fromEntries(Object.entries(muitas).map(([k, v]) => [`${R}/${k}`, v])));
    c = new Caderno({ arquivos: d, mao: notasNaMemoria(d), sistema: "linux" });
    await c.abrir(R, "Alvo.md");
    const t = Date.now();
    expect((await c.mudar({ nome: "Rumo" }, onde, [])).acertadas).toBe(500);
    expect(Date.now() - t).toBeLessThan(3000);
  });
});
