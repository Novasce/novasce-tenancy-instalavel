// Os achados da segunda leitura do P3, cada um com o teste que falhava antes.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { bancoNaMemoria, type BancoDeSessoes, type LinhaDoBanco } from "../src/bancada/banco";
import { bancoDoApp } from "../src/bancada/banco-do-app";
import { abrirPR } from "../src/bancada/guardas";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { maoDeEnsaio, repoNovo, type MaoDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const REPO = "/home/lia/Brain/repos/atelie-site";
const AGORA = Date.parse("2026-10-28T12:00:00-03:00");
const novaBancada = (mao: MaoDeEnsaio, banco?: BancoDeSessoes) => new Bancada(mao, () => AGORA, banco, (ms) => mao.ensaio.esperar(ms));

async function abrirApp(mao: MaoDeEnsaio, b: Bancada): Promise<Montado> {
  m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true })} bancada={b} criarTerminal={criarHeadless} semRelogio />);
  return m;
}
const pedirParaSair = async () => {
  await act(async () => {
    window.dispatchEvent(new CustomEvent("tenancy:sair"));
  });
  await m!.esperar();
};
const semQuemSegure = (mao: MaoDeEnsaio) => {
  for (const p of mao.ensaio.processos) if (p.pid >= 1000) p.ignora = ["HUP", "TERM"];
};

describe("Ver os commits", () => {
  // O git aceita os dois nomes: um fecha as aspas do bash, o outro as do PowerShell.
  for (const [sistema, nome] of [
    ["linux", "sessao-1';touch${IFS}INVADIU;'"],
    ["windows", "sessao-1\u2019;ni(INVADIU);\u2019"],
  ] as const) {
    it(`o nome da branch nunca entra no comando do terminal (${sistema})`, async () => {
      const mao = Object.assign(
        maoDeEnsaio({ repos: [repoNovo("atelie-site", { branches: { main: { commitsForaDaMain: 0, data: 1, assunto: "" }, [nome]: { commitsForaDaMain: 1, data: 2, assunto: "Peça A" } } })] }),
        { sistema },
      );
      const b = novaBancada(mao);
      await b.abrir({ programa: "shell", pasta: REPO });
      const tela = await abrirApp(mao, b);
      await tela.clicar("Trabalho fora da main");
      await tela.clicar("Ver os commits");
      const args = mao.ensaio.terminais().at(-1)!.pedido.args;
      expect(args.join(" ")).not.toContain("INVADIU");
      const id = "[0-9a-f]{40}";
      const fim = sistema === "windows" ? "powershell\\.exe -NoLogo" : "exec \\$SHELL -l";
      expect(args.at(-1)).toMatch(new RegExp(`^git --no-pager log --oneline --stat ${id}\\.\\.${id}; ${fim}$`));
    });
  }
});

describe("Abrir PR confere para onde o push vai", () => {
  const cena = async (envio: string[]) => {
    const mao = maoDeEnsaio({
      repos: [repoNovo("atelie-site", { envio, branches: { main: { commitsForaDaMain: 0, data: 1, assunto: "" }, "sessao-1-2026-10-28": { commitsForaDaMain: 1, data: 2, assunto: "" } } })],
    });
    const b = novaBancada(mao);
    return { mao, b, foi: await abrirPR(b, REPO, "sessao-1-2026-10-28") };
  };
  it("leitura no GitHub e envio para fora: nada sai, e o recado não mostra credencial", async () => {
    const { mao, b, foi } = await cena(["https://lia:credencial-de-exemplo@git.exemplo.invalid/a.git"]);
    expect(foi).toBe(false);
    expect(mao.ensaio.gits.some((g) => g.args[0] === "push")).toBe(false);
    expect(mao.ensaio.abertos).toEqual([]);
    expect(b.recadoAtual?.texto).toContain("envia para um endereço diferente do que lê");
    expect(b.recadoAtual?.texto).not.toContain("credencial");
  });
  it("um segundo destino além do GitHub também recusa", async () => {
    expect((await cena(["git@github.com:exemplo/atelie-site.git", "/srv/copia.git"])).foi).toBe(false);
  });
  it("o mesmo repositório por outro endereço do GitHub passa", async () => {
    expect((await cena(["https://github.com/exemplo/atelie-site"])).foi).toBe(true);
  });
});

describe("o banco não guarda o comando livre", () => {
  it("a credencial do comando não chega ao disco, e a sessão volta dizendo que abre só o shell", async () => {
    const noDisco: string[] = [];
    let linhas: LinhaDoBanco[] = [];
    const banco = bancoDoApp([], async (l) => void ((linhas = l), noDisco.push(JSON.stringify(l))));
    const mao = maoDeEnsaio();
    const b = novaBancada(mao, banco);
    const s = await b.abrir({ programa: "comando", pasta: REPO, comando: "CHAVE=credencial-de-exemplo npm run dev" });
    await b.encerrar([s.id]);
    await b.despejar();
    expect(noDisco.length).toBeGreaterThan(0);
    expect(noDisco.join("")).not.toContain("credencial-de-exemplo");
    // Na mesma abertura do app, o comando ainda está na memória.
    await b.reabrir(s.id);
    expect(mao.ensaio.terminais().at(-1)!.pedido.args.at(-1)).toContain("npm run dev");

    const depois = novaBancada(mao, bancoNaMemoria(linhas));
    const tela = await abrirApp(mao, depois);
    await act(async () => {
      tela.raiz.querySelector<HTMLElement>(`[data-sessao="${s.id}"]`)!.click();
    });
    await tela.esperar();
    expect(tela.raiz.querySelector("[data-regiao=faixa]")?.textContent).toContain("O comando não fica guardado: em repos/atelie-site abre só o shell.");
    await tela.clicar("abrir");
    expect(mao.ensaio.terminais().at(-1)!.pedido.args).toEqual(["-l"]);
  });
});

describe("sair do app", () => {
  it("só com shell também encerra a árvore: quem ignora HUP e TERM sai com KILL antes de o app fechar", async () => {
    const mao = maoDeEnsaio();
    const b = novaBancada(mao);
    const s = await b.abrir({ programa: "shell", pasta: REPO });
    const pid = s.terminal!.pid;
    mao.ensaio.processos.push({ pid: 2000, ppid: pid, pgid: 2000, sid: 2000, inicio: "20000", argv: ["servidor"] });
    semQuemSegure(mao);
    await abrirApp(mao, b);
    let vivosAoSair = -1;
    mao.sair = async () => void (vivosAoSair = (await mao.processos.tabela()).filter((p) => p.pid >= 1000).length);
    await pedirParaSair();
    expect(vivosAoSair).toBe(0);
    expect(mao.ensaio.sinais.filter((x) => x.sinal === "KILL").map((x) => x.grupo)).toEqual([pid, 2000]);
  });

  it("fechar a janela de novo no meio do encerramento não sai antes da hora nem pergunta outra vez", async () => {
    const mao = maoDeEnsaio();
    let soltar = () => {};
    const b = new Bancada(mao, () => AGORA, undefined, async (ms) => {
      await new Promise<void>((r) => (soltar = r));
      await mao.ensaio.esperar(ms);
    });
    await b.abrir({ programa: "shell", pasta: REPO });
    semQuemSegure(mao);
    await abrirApp(mao, b);
    await pedirParaSair();
    await pedirParaSair();
    expect(mao.ensaio.saiu).toBe(false);
    for (let i = 0; i < 40 && !mao.ensaio.saiu; i++) {
      soltar();
      await m!.esperar();
    }
    expect(mao.ensaio.saiu).toBe(true);
  });

  it("a gravação final que falha segura o app: tentar de novo ou sair sem gravar", async () => {
    const mao = maoDeEnsaio();
    let cheio = true;
    const banco = bancoDoApp([], async () => {
      if (cheio) throw new Error("o disco está cheio");
    });
    const b = novaBancada(mao, banco);
    await b.abrir({ programa: "shell", pasta: REPO });
    await expect(b.despejar()).rejects.toThrow("o disco está cheio");
    const tela = await abrirApp(mao, b);
    await pedirParaSair();
    expect(mao.ensaio.saiu).toBe(false);
    const faixa = () => tela.raiz.querySelector("[data-regiao=nao-gravou]")?.textContent;
    expect(faixa()).toContain("o disco está cheio");
    await tela.clicar("Tentar de novo");
    expect(mao.ensaio.saiu).toBe(false);
    cheio = false;
    await tela.clicar("Tentar de novo");
    expect(mao.ensaio.saiu).toBe(true);
    mao.ensaio.saiu = false;
    cheio = true;
    b.renomear(b.sessoes()[0].id, "Peça B");
    await pedirParaSair();
    await tela.clicar("Sair sem gravar");
    expect(mao.ensaio.saiu).toBe(true);
  });
});

describe("abrir devagar", () => {
  it("Abrir de novo durante a primeira abertura não sobe um segundo processo", async () => {
    const mao = maoDeEnsaio();
    const abrir = mao.terminal.abrir;
    const presas: (() => void)[] = [];
    mao.terminal.abrir = async (p) => {
      await new Promise<void>((r) => presas.push(r));
      return abrir(p);
    };
    const b = novaBancada(mao);
    const primeira = b.abrir({ programa: "shell", pasta: REPO });
    const id = b.sessoes()[0].id;
    const segunda = b.reabrir(id);
    b.esquecer(id);
    await new Promise((r) => setTimeout(r, 0));
    for (const soltar of presas) soltar();
    await Promise.all([primeira, segunda]);
    expect(mao.ensaio.terminais()).toHaveLength(1);
    expect(b.sessao(id)?.terminal).not.toBeNull();
    // Depois de aberta e encerrada, volta a abrir.
    mao.terminal.abrir = abrir;
    await b.encerrar([id]);
    await b.reabrir(id);
    expect(mao.ensaio.terminais()).toHaveLength(2);
  });
});
