// O que a IA fez, pela tela: o que aparece, e o Desfazer que só toca no que ainda está como
// a IA deixou, caso a caso, com o arquivo conferido no disco de ensaio.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { mexer } from "../src/feitos/desfazer";
import { lerRegistro } from "../src/feitos/ler";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { maoDeEnsaio, repoNovo, type RepoDeEnsaio } from "../src/mao/ensaio";
import { ASSINA, feitosDeEnsaio, type FeitoDeEnsaio } from "../src/mao/feitos-de-ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-12-31T14:05:00-03:00");
const RAIZ = "/home/lia/Brain/repos/atelie-api";
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const feito = (arquivos: FeitoDeEnsaio["arquivos"], mais: Partial<FeitoDeEnsaio> = {}): FeitoDeEnsaio => ({ em: AGORA - 3_600_000, titulo: "Troca a capa", assinatura: ASSINA.claude, arquivos, ...mais });

function preparar(feitos: FeitoDeEnsaio[], arquivos: Record<string, string>, repo: Partial<RepoDeEnsaio> = {}) {
  const mao = maoDeEnsaio({ repos: [repoNovo("atelie-api", { feitos, ...repo })], arquivos: Object.fromEntries(Object.entries(arquivos).map(([k, v]) => [k.startsWith("/") ? k : `${RAIZ}/${k}`, v])) });
  return { mao, disco: mao.ensaio.arquivos, bancada: new Bancada(mao, () => AGORA) };
}
async function cena(feitos: FeitoDeEnsaio[], arquivos: Record<string, string>, caraNova = true) {
  const c = preparar(feitos, arquivos);
  m = await montar(<App mao={c.mao} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova })} bancada={c.bancada} criarTerminal={criarHeadless} semRelogio />);
  if (caraNova) await m.clicar("O que a IA fez");
  return { ...c, m };
}
const linhas = () => Array.from(m!.raiz.querySelectorAll("[data-feito]")).map((l) => [l.getAttribute("data-feito"), l.getAttribute("data-acao"), l.querySelector(".cn-pg-apoio")!.textContent]);
const frases = () => Array.from(m!.raiz.querySelectorAll("h1 .uma-linha")).map((x) => x.textContent);
const recado = () => m!.raiz.querySelector("[data-regiao=recado]")?.textContent ?? "";
const ler = (d: { ler(c: string): string | null }, c: string) => d.ler(`${RAIZ}/${c}`);

describe("o registro", () => {
  it("mostra o que a IA assinou, por dia, com o que o Desfazer faz antes do clique", async () => {
    const e = feitosDeEnsaio(AGORA, RAIZ);
    await cena(e.feitos, e.arquivos);
    expect(frases()).toEqual(["Três coisas feitas hoje.", "Duas voltam com um clique."]);
    expect(Array.from(m!.raiz.querySelectorAll(".cn-pg-dia")).map((x) => x.textContent)).toEqual(["Hoje", "Ontem"]);
    expect(linhas()).toEqual([
      ["Troca a cor da capa do caderno", "desfazer", "1 arquivo volta ao que era; 1 mudou depois e fica."],
      ["Escreve a lista de materiais", "desfazer", "1 arquivo volta ao que era."],
      ["Ajusta a tabela de preços", null, "Fica como está: 1 arquivo mudou depois."],
      ["Junta as medidas da vitrine", "refazer", "Desfeito. Refazer devolve 1 arquivo."],
      ["Prepara a página de contato", null, "Está numa branch que falta juntar."],
    ]);
    // O commit da pessoa não é da IA.
    expect(m!.textos()).not.toContain("Acerto à mão");
  });

  it("procura e filtra sem acento, e diz quando não há nada com aquilo", async () => {
    const e = feitosDeEnsaio(AGORA, RAIZ);
    await cena(e.feitos, e.arquivos);
    const busca = m!.raiz.querySelector<HTMLInputElement>("[aria-label='Procurar no que foi feito']")!;
    await m!.digitar(busca, "precos");
    expect(linhas().map((l) => l[0])).toEqual(["Ajusta a tabela de preços"]);
    await m!.digitar(busca, "");
    await m!.clicar("ChatGPT");
    expect(linhas().map((l) => l[0])).toEqual(["Escreve a lista de materiais"]);
    await m!.clicar("Dá para desfazer");
    expect(linhas()).toHaveLength(2);
    await m!.digitar(busca, "nada disso");
    expect(m!.textos()).toContain("Nada com isso nos últimos sete dias");
  });

  it("vazio, e o git que não responde, dizem o que houve", async () => {
    await cena([], {});
    expect(frases()).toEqual(["Nada feito hoje.", "Nem nos últimos sete dias."]);
    m!.desmontar();
    const c = await cena([], {});
    const git = c.mao.git;
    c.mao.git = async (p, a) => (a.includes("--raw") ? { codigo: 124, saida: "", erro: "o git não respondeu em 120 s" } : git(p, a));
    await act(async () => void window.dispatchEvent(new Event("focus")));
    await m!.esperar();
    expect(m!.raiz.querySelector("[data-regiao=feitos-nota]")?.textContent).toMatch(/^O git não respondeu em .*atelie-api/);
  });

  it("na cara de hoje, o trabalho fora da main segue olhando só as pastas das sessões", async () => {
    const mao = maoDeEnsaio();
    mao.ensaio.repos[RAIZ].branches["sessao-1-2026-12-30"] = { commitsForaDaMain: 2, data: AGORA / 1000 - 3600, assunto: "Página de contato" };
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true })} bancada={new Bancada(mao, () => AGORA)} criarTerminal={criarHeadless} semRelogio />);
    await m.clicar("Trabalho fora da main");
    expect(m.textos()).not.toContain("Página de contato");
    // Ligar traz as pastas do brain; desligar volta a só as das sessões.
    await m.clicar("Ajustes");
    for (const quantos of ["1", "0"]) {
      await m.clicar("Cara nova");
      await m.ate(`o contador em "${quantos}"`, () => (m!.raiz.querySelector("[data-regiao=contador-fora-da-main]")?.textContent ?? "") === quantos);
    }
  });

  it("desligada a cara nova, a página não existe e o git não é perguntado por ela", async () => {
    const { mao } = await cena([], {}, false);
    expect([m!.temBotao("O que a IA fez"), m!.temBotao("Rotinas")]).toEqual([false, false]);
    await m!.clicar("Relatório");
    expect(m!.raiz.querySelector("[data-pagina=relatorio] h1")?.textContent).toBe("Relatório");
    await m!.clicar("Trabalho fora da main");
    expect(m!.raiz.querySelectorAll(".cara")).toHaveLength(0);
    expect(mao.ensaio.gits.some((g) => g.args.includes("--raw"))).toBe(false);
  });
});

describe("o Desfazer só volta o que ainda está como a IA deixou", () => {
  it("volta o arquivo dela, deixa o que a pessoa mexeu, e o Refazer devolve", async () => {
    const { disco } = await cena([feito({ "a.md": { antes: "um\n", depois: "dois\n" }, "b.md": { antes: "um\n", depois: "dois\n" } })], { "a.md": "dois\n", "b.md": "dois, e o meu\n" });
    await m!.clicar("Desfazer: Troca a capa");
    expect([ler(disco, "a.md"), ler(disco, "b.md")]).toEqual(["um\n", "dois, e o meu\n"]);
    expect(recado()).toContain("1 arquivo voltou ao que era, sem commit.");
    expect(linhas()[0].slice(1)).toEqual(["refazer", "Desfeito. Refazer devolve 1 arquivo; 1 mudou depois e fica."]);
    await m!.clicar("Refazer: Troca a capa");
    expect([ler(disco, "a.md"), ler(disco, "b.md")]).toEqual(["dois\n", "dois, e o meu\n"]);
  });

  it("o Desfazer do recado volta só o que o clique mudou", async () => {
    const { disco } = await cena([feito({ "a.md": { antes: "um\n", depois: "dois\n" }, "c.md": { antes: "x\n", depois: "y\n" } })], { "a.md": "dois\n", "c.md": "x\n" });
    await m!.clicar("Desfazer: Troca a capa");
    expect(ler(disco, "a.md")).toBe("um\n");
    await m!.clicar("Desfazer");
    // O c.md já estava como era antes da IA: não é deste clique, e fica.
    expect([ler(disco, "a.md"), ler(disco, "c.md")]).toEqual(["dois\n", "x\n"]);
  });

  it("a pessoa grava entre a leitura e o clique: nada se pisa", async () => {
    const { disco } = await cena([feito({ "a.md": { antes: "um\n", depois: "dois\n" } })], { "a.md": "dois\n" });
    disco.gravar(`${RAIZ}/a.md`, "a minha versão\n");
    await m!.clicar("Desfazer: Troca a capa");
    expect(ler(disco, "a.md")).toBe("a minha versão\n");
    expect(recado()).toContain("Nada mudou");
    expect(linhas()[0][1]).toBeNull();
  });

  it("a pessoa grava no meio do clique, depois de o texto antigo já ter sido lido: nada se pisa", async () => {
    const { mao, bancada, disco } = preparar([feito({ "a.md": { antes: "um\n", depois: "dois\n" } })], { "a.md": "dois\n" });
    const [f] = (await lerRegistro(bancada)).feitos;
    const git = mao.git;
    mao.git = async (p, a) => {
      const s = await git(p, a);
      if (a[0] === "cat-file") disco.gravar(`${RAIZ}/a.md`, "no meio\n");
      return s;
    };
    expect(await mexer(mao, f, "desfazer")).toEqual({ mexeu: [], pecas: [], ficou: ["a.md"] });
    expect(ler(disco, "a.md")).toBe("no meio\n");
  });

  const casos: [string, FeitoDeEnsaio, Record<string, string>, Record<string, string | null>][] = [
    ["o arquivo criado sai", feito({ "n.md": { antes: null, depois: "novo\n" } }), { "n.md": "novo\n" }, { "n.md": null }],
    ["o criado e vazio sai", feito({ "n.md": { antes: null, depois: "" } }), { "n.md": "" }, { "n.md": null }],
    ["o criado e mexido fica", feito({ "n.md": { antes: null, depois: "novo\n" } }), { "n.md": "novo e meu\n" }, { "n.md": "novo e meu\n" }],
    ["o criado que a pessoa já apagou segue apagado", feito({ "n.md": { antes: null, depois: "novo\n" } }), {}, { "n.md": null }],
    ["o apagado volta", feito({ "v.md": { antes: "velho\n", depois: null } }), {}, { "v.md": "velho\n" }],
    ["o apagado com outro no lugar fica com o outro", feito({ "v.md": { antes: "velho\n", depois: null } }), { "v.md": "outro\n" }, { "v.md": "outro\n" }],
    ["o que mudou de nome volta inteiro", feito({}, { nomes: [["de.md", "para.md", "texto\n"]] }), { "para.md": "texto\n" }, { "de.md": "texto\n", "para.md": null }],
    ["o que mudou de nome e foi mexido fica", feito({}, { nomes: [["de.md", "para.md", "texto\n"]] }), { "para.md": "texto meu\n" }, { "de.md": null, "para.md": "texto meu\n" }],
    ["o que mudou de nome com outro no nome velho fica", feito({}, { nomes: [["de.md", "para.md", "texto\n"]] }), { "para.md": "texto\n", "de.md": "outro\n" }, { "de.md": "outro\n", "para.md": "texto\n" }],
    ["texto que o git não devolve como texto fica", feito({ "f.bin": { antes: "a\u0000b", depois: "c\n" } }), { "f.bin": "c\n" }, { "f.bin": "c\n" }],
  ];
  for (const [nome, f, antes, depois] of casos)
    it(nome, async () => {
      const { mao, bancada, disco } = preparar([f], antes);
      const [lido] = (await lerRegistro(bancada)).feitos;
      await mexer(mao, lido, "desfazer");
      expect(Object.fromEntries(Object.keys(depois).map((c) => [c, ler(disco, c)]))).toEqual(depois);
    });

  it("dois feitos no mesmo arquivo: o de baixo espera o de cima", async () => {
    const { disco } = await cena([feito({ "a.md": { antes: "1\n", depois: "2\n" } }, { titulo: "Um", em: AGORA - 7_200_000 }), feito({ "a.md": { antes: "2\n", depois: "3\n" } }, { titulo: "Dois" })], { "a.md": "3\n" });
    expect(linhas().map((l) => l[1])).toEqual(["desfazer", null]);
    await m!.clicar("Desfazer: Dois");
    expect(linhas().map((l) => l[1])).toEqual(["refazer", "desfazer"]);
    await m!.clicar("Desfazer: Um");
    expect(ler(disco, "a.md")).toBe("1\n");
  });

  it("o atalho que leva para fora da pasta não se segue", async () => {
    const mao = maoDeEnsaio({ repos: [repoNovo("atelie-api", { feitos: [feito({ "fora/a.md": { antes: "um\n", depois: "dois\n" } })] })], arquivos: { "/home/lia/outra/a.md": "dois\n" }, links: { [`${RAIZ}/fora`]: "/home/lia/outra" } });
    const f = { ...feito({}), id: "c".repeat(39) + "1", pai: "d" + "c".repeat(38) + "1", ia: "claude" as const, pasta: RAIZ, repo: RAIZ, pecas: [{ arquivos: [{ caminho: "fora/a.md", antes: "x", depois: "y" }], porAqui: true }], situacoes: ["como-a-ia-deixou" as const], volta: { acao: "desfazer" as const, mexe: 1, mudou: 0, naoVolta: 0 } };
    expect((await mexer(mao, f, "desfazer")).mexeu).toEqual([]);
    expect(mao.ensaio.arquivos.ler("/home/lia/outra/a.md")).toBe("dois\n");
  });
});

describe("o desenho", () => {
  it("só usa os nomes do molde, e nada vale fora da cara nova", () => {
    const [css] = Object.values(import.meta.glob("../src/feitos/feitos.css", { query: "?raw", import: "default", eager: true }) as Record<string, string>);
    const limpo = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect([limpo.length > 500, limpo.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|font-family:/gi)]).toEqual([true, null]);
    const seletores = [...limpo.matchAll(/([^{}]+)\{/g)].map((x) => x[1].trim()).filter((x) => !x.startsWith("@"));
    expect(seletores.flatMap((x) => x.split(/,(?![^(]*\))/)).filter((x) => !/\.cn-/.test(x))).toEqual([]);
  });
});

describe("o que falta juntar e as horas", () => {
  it("são abas da mesma página, e juntar pede o segundo clique", async () => {
    const mao = maoDeEnsaio();
    const bancada = new Bancada(mao, () => AGORA);
    const repo = Object.values(mao.ensaio.repos).find((r) => r.pasta === RAIZ)!;
    repo.branches["sessao-1-2026-12-30"] = { commitsForaDaMain: 2, data: AGORA / 1000 - 3600, assunto: "Página de contato" };
    // Sem nenhuma sessão aberta: o que o Registro diz que falta juntar está mesmo lá.
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true })} bancada={bancada} criarTerminal={criarHeadless} semRelogio />);
    await m.clicar("O que a IA fez");
    await m.clicar("Aba Por juntar");
    expect([frases()[0], m.raiz.querySelector("[data-branch] strong")?.textContent]).toEqual(["Um trabalho por juntar.", "Página de contato"]);
    await m.clicar("Juntar sessao-1-2026-12-30 sem revisão");
    expect([repo.branches["sessao-1-2026-12-30"].commitsForaDaMain, m.textos().includes("sem revisão?")]).toEqual([2, true]);
    await m.clicar("Confirmar e juntar sessao-1-2026-12-30");
    expect(repo.branches["sessao-1-2026-12-30"].commitsForaDaMain).toBe(0);
    expect(frases()[0]).toBe("Nada por juntar.");
    await m.clicar("Aba Horas e contas");
    expect(m.raiz.querySelector("[data-pagina=relatorio] [data-regiao=relatorio-contas]")).toBeTruthy();
    expect(m.raiz.querySelectorAll("h1")).toHaveLength(1);
  });
});
