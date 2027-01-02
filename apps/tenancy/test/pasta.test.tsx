// O campo da pasta na Nova sessão: quais pastas viram botão e em que ordem, como duas de
// mesmo nome se distinguem, e que nada do que já abria por padrão mudou.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { BOTOES, caminhoDaCasa, ondeFicam, pastasDosBotoes } from "../src/bancada/campo-da-pasta";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { maoDeEnsaio } from "../src/mao/ensaio";
import type { MaoDoHost } from "../src/mao/tipos";
import { criarHeadless, montar, type Montado } from "./montar";

const CASA = "/home/lia";
const BRAIN = `${CASA}/Brain`;
const repo = (n: string) => `${BRAIN}/repos/${n}`;
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

/** Uma mão em que só existem estas pastas. */
function maoCom(existem: string[] | ((p: string) => Promise<boolean>), espacos: string[] = []): MaoDoHost {
  const mao = maoDeEnsaio({ espacos });
  const arquivos = mao.arquivos.arquivos();
  const existe = typeof existem === "function" ? existem : (p: string) => existem.includes(p);
  mao.arquivos.arquivos = () => Object.assign(Object.create(arquivos), { existe });
  return mao;
}

describe("as pastas dos botões", () => {
  it("a última usada, o brain, dois espaços e as mais recentes, até seis e sem repetir", async () => {
    const espacos = ["Oficina", "Loja", "Feira"].map((n) => `${CASA}/Espaços/${n}`);
    const recentes = [repo("c"), espacos[1], repo("a"), BRAIN, `${repo("c")}/`];
    const repos = ["a", "b", "c", "d", "e"].map(repo);
    const todas = [BRAIN, ...espacos, ...repos];
    expect(await pastasDosBotoes(maoCom(todas, espacos), recentes, repos)).toEqual([repo("c"), BRAIN, espacos[1], espacos[0], repo("a"), espacos[2]]);
    expect(await pastasDosBotoes(maoCom(todas), recentes, repos)).toEqual([repo("c"), BRAIN, espacos[1], repo("a"), repo("b"), repo("d")]);
    expect(await pastasDosBotoes(maoCom([BRAIN]), [], [])).toEqual([BRAIN]);
  });

  it("a que não existe mais, e a que não dá para conferir, ficam fora, e outra toma o lugar", async () => {
    const repos = Array.from({ length: 30 }, (_, i) => repo(`r${i}`));
    const perguntadas: string[] = [];
    const existe = async (p: string) => {
      perguntadas.push(p);
      if (p === repo("r1")) throw new Error("sem resposta");
      return p !== repo("r0");
    };
    const achadas = await pastasDosBotoes(maoCom(existe), [repo("r0"), repo("r1")], repos);
    expect(achadas).toEqual([BRAIN, ...[2, 3, 4, 5, 6].map((i) => repo(`r${i}`))]);
    expect(perguntadas.length).toBeLessThanOrEqual(2 * BOTOES);
  });

  it("onde cada uma fica: as de mesmo nome sobem até se separarem, com a diferença no começo", () => {
    const nome = (p: string) => p.split("/").pop()!;
    expect(ondeFicam([BRAIN, repo("site"), `${CASA}/Espaços/Loja`, "/srv"], nome, CASA)).toEqual(["pasta pessoal", "Brain/repos", "~/Espaços", "/"]);
    const iguais = [`${CASA}/a/x/y/site`, `${CASA}/b/x/y/site`, `${CASA}/b/site`];
    expect(ondeFicam(iguais, nome, CASA)).toEqual(["a/x/y", "b/x/y", "b"]);
    expect([CASA, BRAIN, "/home/liana/x"].map((p) => caminhoDaCasa(p, `${CASA}/`))).toEqual(["~", "~/Brain", "/home/liana/x"]);
  });
});

describe("a folha", () => {
  const q = (s: string) => m!.raiz.querySelector<HTMLElement>(s);
  const todos = (s: string) => [...m!.raiz.querySelectorAll<HTMLElement>(s)];
  const campo = () => [...q(".pasta-escolhida")!.children].map((e) => e.textContent);
  const abrirFolha = async (caraNova: boolean, recentes: string[] = []) => {
    const mao = maoDeEnsaio();
    mao.ensaio.recentes = recentes;
    const bancada = new Bancada(mao);
    m = await montar(<App mao={mao} bancada={bancada} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova })} criarTerminal={criarHeadless} semRelogio />);
    await m.clicar("Nova sessão");
    return bancada;
  };
  const enter = async () => {
    await act(async () => void q("input[aria-label=nome]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await m!.esperar();
  };

  it.each([false, true])("abrir e apertar Enter abre o shell no brain, mesmo com outra usada por último (cara nova: %s)", async (caraNova) => {
    const bancada = await abrirFolha(caraNova, [repo("atelie-api")]);
    const comando = q("[data-regiao=comando]")!.textContent;
    await enter();
    expect(bancada.abertas().map((s) => [s.programa, s.pasta, s.nome, s.grupo ?? null])).toEqual([["shell", BRAIN, "Brain", null]]);
    expect(comando).toBe("cd ~/Brain && bash -l");
  });

  it("com a cara nova desligada, a folha é a de antes", async () => {
    await abrirFolha(false);
    expect([q(".campo-da-pasta"), q(".vai-abrir")?.textContent, todos(".folha > .segmentado .seg").slice(0, 3).map((b) => b.textContent)]).toEqual([null, "vai abrir em Brain", ["brain e repos", "recentes", "outra pasta"]]);
    expect(todos(".lugar[title]")).toEqual([]);
  });

  it("a última usada é o primeiro botão, a um toque; o que vem escolhido é o brain", async () => {
    const bancada = await abrirFolha(true, [repo("atelie-api")]);
    const botoes = todos(".pastas-em-botoes button");
    expect([campo(), botoes[0].querySelector("span")!.textContent, botoes.map((b) => b.getAttribute("aria-pressed")).filter((x) => x === "true").length]).toEqual([["Brain", "~/Brain"], "atelie-api", 1]);
    await m!.clicar("atelie-api");
    expect([campo(), botoes[0].getAttribute("aria-pressed")]).toEqual([["atelie-api", "~/Brain/repos/atelie-api"], "true"]);
    await enter();
    expect(bancada.abertas().map((s) => s.pasta)).toEqual([repo("atelie-api")]);
  });

  it("outra pasta tem o filtro, a lista, as recentes e o caminho escrito, e um botão desfaz o que foi escrito", async () => {
    const bancada = await abrirFolha(true, [repo("atelie-api")]);
    await m!.clicar("outra pasta");
    expect([q("input[aria-label=filtrar]") !== null, todos(".lugar").length > 1, q(".pastas-em-botoes")]).toEqual([true, true, null]);
    await m!.clicar("recentes");
    expect(todos(".lugar").map((b) => b.textContent)).toEqual(["repos/atelie-api"]);
    await m!.clicar("repos/atelie-api");
    await m!.clicar("escrever o caminho");
    // Sem nada escrito, vale a que já estava escolhida.
    expect(campo()[0]).toBe("atelie-api");
    await m!.digitar(q("input[aria-label=pasta]") as HTMLInputElement, "~/Projetos/vitrine");
    expect(campo()).toEqual(["vitrine", "~/Projetos/vitrine"]);
    await m!.clicar("voltar aos botões");
    expect([campo()[0], todos("[aria-pressed=true]").length]).toEqual(["vitrine", 0]);
    await m!.clicar("Brain");
    expect(campo()).toEqual(["Brain", "~/Brain"]);
    await enter();
    expect(bancada.abertas().map((s) => s.pasta)).toEqual([BRAIN]);
  });
});
