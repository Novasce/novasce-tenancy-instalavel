import { beforeEach, describe, expect, it } from "vitest";
import { ArquivosNaMemoria } from "@novasce/pastas";
import { Caderno, Copia, lerRascunho, NaoGravou, notasNaMemoria, rascunhosNaMemoria, trechoQueMudou, type EditorLigado, type Folha, type MaoDosRascunhos } from "../src";

const R = "/b";
const T0 = 1_793_000_000_000;

class Disco extends ArquivosNaMemoria {
  recusa: string | null = null;
  /** O app cai no meio: a troca acontece, e nada depois dela. */
  depoisDeTrocar: () => void = () => {};
  override trocarDentro(raiz: string, caminho: string, antes: string | null, depois: string): boolean {
    if (this.recusa) throw new Error(`${caminho}: ${this.recusa}`);
    const trocou = super.trocarDentro(raiz, caminho, antes, depois);
    this.depoisDeTrocar();
    return trocou;
  }
}
class EditorDeTeste implements EditorLigado {
  constructor(public t: string) {}
  texto = () => this.t;
  trocar = (t: string) => void (this.t = t);
}

let disco: Disco, linhas: Map<string, string[]>, mao: MaoDosRascunhos & { separados: string[] }, c: Caderno, e: EditorDeTeste, relogio: number, nomes: number, recusa: string | null, cortarEm: number | null;
const abrirApp = () => {
  const memoria = rascunhosNaMemoria(linhas);
  const pode = <A extends unknown[], B>(f: (...a: A) => Promise<B>) => async (...a: A) => {
    if (recusa) throw new Error(recusa);
    return f(...a);
  };
  mao = { ...memoria, comecar: pode(memoria.comecar), somar: pode(memoria.somar) };
  mao.ler = async () => [...linhas].map(([id, l]) => ({ id, linhas: l.slice(0, cortarEm ?? undefined), inteiro: cortarEm === null }));
  c = new Caderno({ arquivos: disco, mao: notasNaMemoria(disco), sistema: "linux" }, { mao, agora: () => ++relogio, nomeNovo: () => `n${++nomes}`, esperar: () => new Promise(() => {}) });
};
const montar = (arquivos: Record<string, string>) => {
  disco = new Disco(Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [`${R}/${k}`, v])));
  linhas = new Map();
  relogio = T0;
  nomes = 0;
  recusa = cortarEm = null;
  abrirApp();
};
const folha = (): Folha => {
  const s = c.ver();
  if (s.fase !== "aberta") throw new Error(`não está aberta: ${s.fase}`);
  return s.folha;
};
const assentar = async () => {
  for (let i = 0; i < 60; i++) await Promise.resolve();
};
const abrir = async (nome: string) => {
  await c.abrir(R, nome);
  c.ligar((e = new EditorDeTeste(folha().texto)));
};
/** Digita e a cópia vai, mas a nota não chega a gravar. */
const digitarSemGravar = async (t: string) => {
  e.t += t;
  c.mexeu();
  c.rascunhar();
  await assentar();
};
/** O app morre: só o disco e os rascunhos ficam, e outro app abre. */
const cair = async () => {
  abrirApp();
  return c.trazerRascunhos();
};
const no = (nome: string) => disco.ler(`${R}/${nome}`);

beforeEach(() => montar({ "a.md": "\uFEFFum\r\ndois\r\n", "b.md": "bê\n" }));

describe("o trecho que mudou", () => {
  it("volta ao texto certo em qualquer mudança, também partindo um emoji", () => {
    const grande = Array.from({ length: 3000 }, (_, i) => `linha ${i} 🙂`).join("\n");
    const casos: [string, string][] = [["", "a"], ["a", ""], ["aaa", "aa"], ["aa", "aaa"], ["🙂", "🙃"], [grande, grande.slice(0, 20_000) + "x" + grande.slice(20_000)], [grande, grande.replaceAll("linha", "l")], ["ab".repeat(5000), "ab".repeat(5001)]];
    for (const [a, b] of casos) {
      const [de, ate, novo] = JSON.parse(JSON.stringify(trechoQueMudou(a, b)));
      expect(a.slice(0, de) + novo + a.slice(ate) === b).toBe(true);
    }
    expect(trechoQueMudou(grande, grande)).toBeNull();
    expect(trechoQueMudou(grande, grande + "fim")![2]).toBe("fim");
  });
});

describe("a cópia vive só enquanto há o que perder", () => {
  it("nasce com a primeira tecla que não foi ao disco e some quando a nota grava", async () => {
    await abrir("a.md");
    await assentar();
    expect(linhas.size).toBe(0);
    await digitarSemGravar("três");
    await digitarSemGravar(" e quatro");
    expect(linhas.size).toBe(1);
    // A nota inteira vai uma vez; depois, só o que mudou.
    expect([...linhas.values()][0].slice(1).map((l) => JSON.parse(l)[2])).toEqual(["três", " e quatro"]);
    expect(folha().comCopia).toBe(true);
    await c.gravar();
    await assentar();
    expect([linhas.size, no("a.md")]).toEqual([0, "\uFEFFum\r\ndois\r\ntrês e quatro"]);
  });

  it("voltar ao que estava no disco também acaba com ela", async () => {
    await abrir("b.md");
    await digitarSemGravar("x");
    e.t = "bê\n";
    c.escreveu(e.t);
    await c.gravar();
    await assentar();
    expect(linhas.size).toBe(0);
  });

  it("digitou enquanto gravava: a cópia recomeça da nota que foi ao disco", async () => {
    await abrir("b.md");
    disco.depoisDeTrocar = () => {
      disco.recusa = "x (os error 28)";
      e.t += " no meio";
      c.rascunhar();
    };
    e.t += "um";
    c.escreveu(e.t);
    await assentar();
    expect(JSON.parse([...linhas.values()][0][0]).base).toBe("bê\num");
    disco.recusa = null;
    await cair();
    await abrir("b.md");
    expect([no("b.md"), folha().situacao, folha().texto]).toEqual(["bê\num", "recuperada", "bê\num no meio"]);
  });

  it("a cópia que falha diz que não há cópia, e a seguinte vai inteira", async () => {
    await abrir("b.md");
    disco.recusa = "x (os error 28)";
    await digitarSemGravar("um");
    recusa = "sem espaço";
    await digitarSemGravar("dois");
    expect(folha().comCopia).toBe(false);
    await expect(c.despejar()).rejects.toMatchObject({ comCopia: false });
    recusa = null;
    await c.conferir();
    await assentar();
    expect(folha()).toMatchObject({ situacao: "erro", comCopia: true });
    const recusou = await c.despejar().catch((x: unknown) => x);
    expect(recusou).toBeInstanceOf(NaoGravou);
    expect((recusou as NaoGravou).comCopia).toBe(true);
    await cair();
    await abrir("b.md");
    expect(folha().texto).toBe("bê\numdois");
  });

  it("disco de rascunho parado não segura a gravação da nota", async () => {
    abrirApp();
    c = new Caderno({ arquivos: disco, mao: notasNaMemoria(disco), sistema: "linux" }, { mao: { ...mao, comecar: () => new Promise(() => {}) }, agora: () => T0, nomeNovo: () => "p", esperar: async () => {} });
    await abrir("b.md");
    e.t += "x";
    c.escreveu(e.t);
    await c.gravar();
    expect(no("b.md")).toBe("bê\nx");
  });

  it("quinhentas mudanças sem gravar recomeçam o arquivo, e nada se perde", async () => {
    const meios = { mao, agora: () => T0, nomeNovo: () => "x", esperar: async () => {} };
    const copia = new Copia(meios);
    const nota = { raiz: R, caminho: "b.md", nova: false, base: "bê\r\n" };
    let t = "bê\n";
    for (let i = 0; i < 1200; i++) await copia.guardar(nota, "bê\n", (t += `${i} `));
    expect(linhas.get("x")!.length).toBeLessThan(502);
    expect(lerRascunho({ id: "x", linhas: linhas.get("x")!, inteiro: true })).toMatchObject({ texto: t, base: "bê\r\n" });
  });

  it("falhar com escritas na fila não estraga a que vem depois", async () => {
    const copia = new Copia({ mao, agora: () => T0, nomeNovo: () => "x", esperar: async () => {} });
    const nota = { raiz: R, caminho: "b.md", nova: false, base: "" };
    await copia.guardar(nota, "", "a");
    recusa = "cheio";
    const duas = [copia.guardar(nota, "", "ab"), copia.guardar(nota, "", "abc")];
    await Promise.all(duas);
    expect([copia.falhou, copia.existe]).toEqual([true, false]);
    recusa = null;
    void copia.apagar();
    await copia.guardar(nota, "", "abcd");
    expect([copia.falhou, copia.existe, lerRascunho({ id: "x", linhas: linhas.get("x")!, inteiro: true })!.texto]).toEqual([false, true, "abcd"]);
  });
});

describe("o app caiu", () => {
  const cairDigitando = async (nome: string, t = "três") => {
    await abrir(nome);
    await digitarSemGravar(t);
    await cair();
  };

  it("oferece o texto e não grava nada até a pessoa dizer", async () => {
    await cairDigitando("a.md");
    expect(c.porRecuperar()).toEqual([{ raiz: R, caminho: "a.md", quando: expect.any(Number) }]);
    await abrir("a.md");
    expect(folha()).toMatchObject({ situacao: "recuperada", texto: "um\ndois\ntrês", doDisco: "um\ndois\n", recuperada: expect.any(Number) });
    await c.conferir();
    await c.gravar();
    e.t += " e mais";
    c.escreveu(e.t);
    await c.gravar();
    await c.despejar();
    expect(no("a.md")).toBe("\uFEFFum\r\ndois\r\n");
    // Caiu de novo sem escolher: volta de novo, com o que se digitou depois.
    await cair();
    await abrir("a.md");
    expect(folha().texto).toBe("um\ndois\ntrês e mais");
  });

  it("recuperar grava no jeito do arquivo, apaga a cópia e tem volta", async () => {
    await cairDigitando("a.md");
    await abrir("a.md");
    const desfazer = await c.recuperar();
    await assentar();
    expect([no("a.md"), folha().situacao, linhas.size, c.porRecuperar().length]).toEqual(["\uFEFFum\r\ndois\r\ntrês", "gravada", 0, 0]);
    await desfazer!();
    expect(no("a.md")).toBe("\uFEFFum\r\ndois\r\n");
    expect(folha()).toMatchObject({ situacao: "recuperada", texto: "um\ndois\ntrês" });
    await assentar();
    expect(linhas.size).toBe(1);
  });

  it("descartar reabre a do disco, e o Desfazer traz o texto de volta, com cópia", async () => {
    await cairDigitando("a.md");
    await abrir("a.md");
    const desfazer = c.descartar();
    await assentar();
    expect([folha().texto, folha().situacao, linhas.size]).toEqual(["um\ndois\n", "gravada", 0]);
    await desfazer();
    expect(folha()).toMatchObject({ situacao: "recuperada", texto: "um\ndois\ntrês" });
    await cair();
    expect(c.porRecuperar().length).toBe(1);
    expect(no("a.md")).toBe("\uFEFFum\r\ndois\r\n");
  });

  it("mudou por fora: cai no conflito, e as três saídas valem", async () => {
    for (const saida of ["disco", "minha", "duas"]) {
      montar({ "a.md": "um\n" });
      await cairDigitando("a.md", "meu");
      disco.gravar(`${R}/a.md`, "outro\n");
      await abrir("a.md");
      expect(folha()).toMatchObject({ situacao: "conflito", doDisco: "outro\n", texto: "um\nmeu" });
      await c.conferir();
      expect(no("a.md")).toBe("outro\n");
      if (saida === "disco") c.ficarComADoDisco();
      else if (saida === "minha") await c.ficarComAMinha();
      else expect(no(await c.guardarAsDuas("30-12 14h05"))).toBe("um\nmeu");
      await assentar();
      expect([no("a.md"), linhas.size, folha().recuperada]).toEqual([saida === "minha" ? "um\nmeu" : "outro\n", 0, null]);
    }
  });

  it("mudou por fora e voltou: deixa de ser conflito, mas continua a perguntar", async () => {
    await cairDigitando("b.md", "x");
    disco.gravar(`${R}/b.md`, "outro\n");
    await abrir("b.md");
    disco.gravar(`${R}/b.md`, "bê\n");
    await c.conferir();
    expect([folha().situacao, no("b.md")]).toEqual(["recuperada", "bê\n"]);
  });

  it("caiu entre gravar a nota e apagar a cópia: não pergunta nada", async () => {
    await abrir("b.md");
    let copiaNaQueda = new Map<string, string[]>();
    disco.depoisDeTrocar = () => (copiaNaQueda = new Map([...linhas].map(([k, v]) => [k, [...v]])));
    e.t += "x";
    c.escreveu(e.t);
    await c.gravar();
    expect(copiaNaQueda.size).toBe(1);
    linhas = copiaNaQueda;
    await cair();
    expect([c.porRecuperar(), linhas.size, no("b.md")]).toEqual([[], 0, "bê\nx"]);
  });

  it("gravou uma parte e a pessoa seguiu digitando: a parte gravada não é conflito", async () => {
    await abrir("b.md");
    await digitarSemGravar("um");
    await digitarSemGravar(" dois");
    disco.gravar(`${R}/b.md`, "bê\num");
    await cair();
    await abrir("b.md");
    expect(folha()).toMatchObject({ situacao: "recuperada", texto: "bê\num dois", doDisco: "bê\num" });
  });

  const abrirNova = async () => {
    c.nova(R, "Ideias/luz.md", "# luz\n\n");
    await assentar();
    c.ligar((e = new EditorDeTeste("# luz\n\n")));
  };
  it("nota nova que não nasceu: recuperar cria, descartar não deixa arquivo", async () => {
    await abrirNova();
    await digitarSemGravar("spot");
    await cair();
    c.nova(R, "Ideias/luz.md", "# luz\n\n");
    await assentar();
    expect(folha()).toMatchObject({ situacao: "recuperada", texto: "# luz\n\nspot", doDisco: null });
    c.descartar();
    await assentar();
    expect([no("Ideias/luz.md"), linhas.size, c.ver().fase]).toEqual([null, 0, "nada"]);
    await abrirNova();
    await digitarSemGravar("spot");
    await cair();
    await abrir("Ideias/luz.md");
    expect(await c.recuperar()).toBeNull();
    expect(no("Ideias/luz.md")).toBe("# luz\n\nspot");
  });

  it("nota apagada, renomeada ou movida depois: não volta sozinha, e gravar de novo é da pessoa", async () => {
    await cairDigitando("a.md");
    disco.mover(`${R}/a.md`, `${R}/outra.md`);
    await abrir("a.md");
    expect(folha()).toMatchObject({ situacao: "sumiu", texto: "um\ndois\ntrês" });
    await c.conferir();
    expect(no("a.md")).toBeNull();
    await c.gravarDeNovo();
    await assentar();
    expect([no("a.md"), linhas.size]).toEqual(["\uFEFFum\r\ndois\r\ntrês", 0]);
  });

  it("a pasta das notas fora do ar: o texto se lê, nada se grava e a cópia fica", async () => {
    await cairDigitando("b.md", "x");
    const antes = disco;
    disco = new Disco({ "/outra/c.md": "c" });
    await cair();
    await abrir("b.md");
    expect(folha()).toMatchObject({ situacao: "recuperada", texto: "bê\nx", motivo: "a pasta dela não está neste computador agora", doDisco: null });
    await expect(c.recuperar()).rejects.toThrow("a pasta dela não está neste computador agora");
    expect(linhas.size).toBe(1);
    disco = antes;
    await cair();
    await abrir("b.md");
    await c.recuperar();
    expect(no("b.md")).toBe("bê\nx");
  });

  it("conta nova, sem a pasta das notas: o texto da nota que não nasceu volta e pode ser gravado", async () => {
    montar({});
    c.nova(R, "teste.md", "# teste\n\n");
    c.ligar((e = new EditorDeTeste(folha().texto)));
    disco.recusa = "No such file or directory (os error 2)";
    await digitarSemGravar("umas linhas");
    await c.gravar();
    expect(folha()).toMatchObject({ motivo: "a pasta ou o arquivo não está mais lá", comCopia: true });
    await cair();
    await abrir("teste.md");
    expect(folha()).toMatchObject({ situacao: "recuperada", motivo: null, texto: "# teste\n\numas linhas" });
    disco.recusa = null;
    await c.recuperar();
    expect(disco.ler(`${R}/teste.md`)).toBe("# teste\n\numas linhas");
  });

  it("estragado: guarda o arquivo, diz o nome e aproveita o começo que se lê", async () => {
    await abrir("b.md");
    await digitarSemGravar("um");
    await digitarSemGravar(" dois");
    cortarEm = 2;
    abrirApp();
    expect(await c.trazerRascunhos()).toEqual({ ilegiveis: ["ilegivel-1.txt"] });
    cortarEm = null;
    await abrir("b.md");
    expect(folha().texto).toBe("bê\num");
    expect(mao.separados.length).toBe(1);
    // Só a nota como estava se leu: não há texto para oferecer.
    montar({ "b.md": "bê\n" });
    await abrir("b.md");
    await digitarSemGravar("um");
    cortarEm = 1;
    abrirApp();
    expect(await c.trazerRascunhos()).toEqual({ ilegiveis: ["ilegivel-1.txt"] });
    expect(c.porRecuperar()).toEqual([]);
    montar({ "b.md": "bê\n" });
    linhas.set("q", ["{quebrado"]);
    expect(await c.trazerRascunhos()).toEqual({ ilegiveis: ["ilegivel-1.txt"] });
    expect(c.porRecuperar()).toEqual([]);
  });

  it("quem segue escrevendo no que voltou refaz o arquivo: o fim cortado não recebe emenda", async () => {
    await cairDigitando("b.md", "um");
    const somadas: string[] = [];
    const somar = mao.somar;
    mao.somar = async (id, l) => (somadas.push(l), somar(id, l));
    await abrir("b.md");
    await digitarSemGravar(" dois");
    expect([somadas, lerRascunho({ id: "", linhas: [...linhas.values()][0], inteiro: true })!.texto]).toEqual([[], "bê\num dois"]);
  });

  it("dois rascunhos da mesma nota: o mais novo primeiro, e o outro continua à espera", async () => {
    await abrir("b.md");
    await digitarSemGravar("velho");
    const velho = [...linhas.values()][0];
    linhas = new Map();
    abrirApp();
    await abrir("b.md");
    await digitarSemGravar("novo");
    linhas.set("v", velho);
    await cair();
    await abrir("b.md");
    expect(folha().texto).toBe("bê\nnovo");
    await c.recuperar();
    await abrir("b.md");
    expect(folha()).toMatchObject({ situacao: "conflito", texto: "bê\nvelho", doDisco: "bê\nnovo" });
  });

  it("a mesma nota já aberta e limpa: abrir de novo mostra o texto que voltou", async () => {
    await cairDigitando("b.md", "x");
    const pronta = c.porRecuperar();
    abrirApp();
    await abrir("b.md");
    await c.trazerRascunhos();
    expect(c.porRecuperar().length).toBe(pronta.length);
    await abrir("b.md");
    expect(folha().situacao).toBe("recuperada");
  });
});
