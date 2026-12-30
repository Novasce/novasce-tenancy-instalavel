// A pasta de cada conta do Claude e o tema da Novasce nas ferramentas (A7).
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada, type Programa } from "../src/bancada/bancada";
import { prepararConta } from "../src/bancada/contas";
import { gravarTema, pastasDoTema, temaDaSessao, temTema, tirarTema } from "../src/bancada/tema-das-ferramentas";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { BRAIN, HOME, maoDeEnsaio, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const CLAUDE = `${HOME}/.claude/themes`;
const CODEX = `${HOME}/.codex/themes`;
const PASTAS = { [`${HOME}/.claude/settings.json`]: '{"theme":"dark"}\n', [`${HOME}/.codex/config.toml`]: 'model = "x"\n' };
const ATELIE = { nome: "Ateliê", pasta: `${HOME}/.claude-contas/atelie` };

async function cena(o: OpcoesDoEnsaio = {}, escolhas: Partial<Escolhas> = {}) {
  const mao = maoDeEnsaio(o);
  const bancada = new Bancada(mao, undefined, undefined, (ms) => mao.ensaio.esperar(ms));
  const preferencias = preferenciasNaMemoria({ modoAvancado: true, ...escolhas });
  m = await montar(<App mao={mao} preferencias={preferencias} bancada={bancada} criarTerminal={criarHeadless} semRelogio />);
  await m.clicar("Ajustes");
  const linha = async (programa: Programa, mais: object = {}) => {
    await act(async () => void (await bancada.abrir({ programa, pasta: BRAIN, ...mais })));
    return mao.ensaio.terminais().at(-1)!.pedido.args.at(-1)!;
  };
  const ler = (caminho: string) => mao.ensaio.arquivos.lerDentro(HOME, caminho);
  return { mao, bancada, preferencias, m, linha, ler };
}
const texto = (regiao: string) => m!.raiz.querySelector(`[data-regiao=${regiao}]`)!.textContent!;
const INTERRUPTOR = "Tema da Novasce no Claude e no ChatGPT";

describe("a pasta de cada conta", () => {
  const nomear = () => m!.digitar(m!.raiz.querySelector<HTMLInputElement>("[aria-label='nome da conta']")!, "Ateliê");

  it("criar prepara a pasta e diz o que fazer; abrir confere de novo", async () => {
    const c = await cena();
    await nomear();
    await c.m.clicar("Criar conta");
    await c.m.esperar();
    expect(c.preferencias.ler().contasDoClaude).toEqual([ATELIE]);
    expect(texto("aviso-da-conta")).toBe("Conta Ateliê pronta. Abra uma sessão nela e faça o login.");
    await c.linha("claude", { conta: ATELIE });
    expect(c.mao.ensaio.contas.preparadas).toEqual([".claude-contas/atelie", ".claude-contas/atelie"]);
    await c.linha("claude");
    await c.linha("codex", { conta: ATELIE });
    expect(c.mao.ensaio.contas.preparadas).toHaveLength(2);
  });

  it("o que não ligou aparece com o motivo, e a sessão abre assim mesmo, dizendo uma vez", async () => {
    const c = await cena();
    c.mao.ensaio.contas.responder = () => [{ nome: "projects", estado: { falhou: "sem permissão" } }, { nome: "skills", estado: "criado" }];
    await nomear();
    await c.m.clicar("Criar conta");
    await c.m.esperar();
    expect(texto("aviso-da-conta")).toBe("Não vieram da conta de sempre: conversas (sem permissão).");
    await c.linha("claude", { conta: ATELIE });
    expect(c.bancada.recadoAtual).toEqual({ texto: "Não vieram da conta de sempre: conversas (sem permissão).", erro: true });
    c.bancada.limparRecado();
    await c.linha("claude", { conta: ATELIE });
    expect(c.bancada.recadoAtual).toBeNull();
    expect(c.bancada.abertas()).toHaveLength(2);
  });

  it("a pasta que não nasce não vira conta", async () => {
    const c = await cena();
    c.mao.ensaio.contas.responder = () => {
      throw new Error("disco cheio");
    };
    await nomear();
    await c.m.clicar("Criar conta");
    await c.m.esperar();
    expect(c.preferencias.ler().contasDoClaude).toEqual([]);
    expect(texto("aviso-da-conta")).toBe("A conta não foi criada: disco cheio.");
  });

  it("pasta fora da casa é só da pessoa: nada se prepara", async () => {
    const mao = maoDeEnsaio();
    expect(await prepararConta(mao, { nome: "x", pasta: "/mnt/x" })).toEqual([]);
    expect(mao.ensaio.contas.preparadas).toEqual([]);
  });
});

describe("o tema nas ferramentas", () => {
  it("de fábrica nada se grava e a linha é a de sempre", async () => {
    const c = await cena({ arquivos: PASTAS });
    expect(await c.linha("claude")).toBe("exec claude");
    expect(await c.ler(`${CLAUDE}/novasce-claro.json`)).toBeNull();
  });

  it("ligar grava os dois de cada ferramenta e da conta, sem tocar no resto; desligar tira", async () => {
    const c = await cena({ arquivos: { ...PASTAS, [`${ATELIE.pasta}/x`]: "" } }, { contasDoClaude: [ATELIE] });
    await c.m.clicar(INTERRUPTOR);
    await c.m.esperar();
    expect(texto("tema-das-ferramentas")).toContain("Ligado. Vale nas próximas sessões que você abrir.");
    const todos = [CLAUDE, `${ATELIE.pasta}/themes`].flatMap((p) => ["claro", "escuro"].map((e) => `${p}/novasce-${e}.json`)).concat(["claro", "escuro"].map((e) => `${CODEX}/novasce-${e}.tmTheme`));
    for (const t of todos) expect(await c.ler(t), t).toMatch(/Novasce \((claro|escuro)\)/);
    expect(JSON.parse((await c.ler(`${CLAUDE}/novasce-escuro.json`))!)).toMatchObject({ base: "dark", overrides: { claude: "#00C4CC" } });
    expect(await c.ler(`${HOME}/.claude/settings.json`)).toBe(PASTAS[`${HOME}/.claude/settings.json`]);
    expect(await c.ler(`${HOME}/.codex/config.toml`)).toBe(PASTAS[`${HOME}/.codex/config.toml`]);
    await c.m.clicar(INTERRUPTOR);
    await c.m.esperar();
    for (const t of todos) expect(await c.ler(t), t).toBeNull();
    expect(c.preferencias.ler().temaDasFerramentas).toBe("desligado");
    expect(await c.linha("claude")).toBe("exec claude");
  });

  it("a opção entra na frente, só nas duas ferramentas, e não aparece no comando que a pessoa copia", async () => {
    const c = await cena({ arquivos: PASTAS }, { temaDasFerramentas: "ligado" });
    const { conferencia } = temaDaSessao("claude", false);
    expect(await c.linha("claude", { escolha: { modelo: "opus", esforco: null }, opcoes: ["Siga d'água"] })).toBe(
      `exec /bin/sh -c '${conferencia}' sh claude --settings '{"theme":"custom:novasce-claro"}' --model opus 'Siga d'\\''água'`,
    );
    expect(await c.linha("codex", { opcoes: ["resume", "--last"], escuro: true })).toContain(` sh codex -c 'tui.theme="novasce-escuro"' resume --last`);
    expect(await c.linha("shell")).toBe("-l");
    expect(await c.linha("comando", { comando: "claude" })).toBe("claude");
  });

  it("sem a pasta da ferramenta o app não cria nada; sem a opção na CLI a linha é a de sempre", async () => {
    const c = await cena({ clis: { codex: { versao: "1", ajuda: "Usage: codex" } }, arquivos: { [`${HOME}/.codex/x`]: "" } });
    await c.m.clicar(INTERRUPTOR);
    await c.m.esperar();
    expect(texto("tema-das-ferramentas")).toContain("O Claude ainda não abriu neste computador");
    expect(await c.linha("claude")).toBe("exec claude");
    expect(await c.mao.ensaio.arquivos.existe(`${HOME}/.claude`)).toBe(false);
    expect(await c.linha("codex")).toBe("exec codex");
  });

  it("com sessão aberta, os arquivos só saem quando ela fecha, também depois de reabrir o app", async () => {
    const c = await cena({ arquivos: PASTAS }, { temaDasFerramentas: "ligado" });
    await c.linha("claude");
    await c.m.clicar(INTERRUPTOR);
    await c.m.esperar();
    expect(texto("tema-das-ferramentas")).toContain("Os arquivos saem quando as sessões");
    expect(await c.ler(`${CLAUDE}/novasce-claro.json`)).not.toBeNull();
    expect(c.preferencias.ler().temaDasFerramentas).toBe("saindo");
    await act(async () => void (await c.bancada.encerrarTudo()));
    await c.m.esperar();
    expect(await c.ler(`${CLAUDE}/novasce-claro.json`)).toBeNull();
    expect(c.preferencias.ler().temaDasFerramentas).toBe("desligado");
  });

  it("um arquivo com o nome do tema e outro texto é da pessoa: não se troca nem se apaga", async () => {
    const meu = `${CLAUDE}/novasce-claro.json`;
    const a = maoDeEnsaio({ arquivos: { [meu]: "o meu" } }).ensaio.arquivos;
    const pastas = pastasDoTema(HOME, []);
    expect(await gravarTema(a, pastas[0])).toBe("pronto");
    expect(await a.lerDentro(HOME, `${CLAUDE}/novasce-escuro.json`)).toContain("Novasce (escuro)");
    expect(await tirarTema(a, pastas)).toEqual([]);
    expect(await a.lerDentro(HOME, meu)).toBe("o meu");
    expect(await a.lerDentro(HOME, `${CLAUDE}/novasce-escuro.json`)).toBeNull();
  });

  it("no Windows e no Gemini não há tema", () => {
    expect(temTema("windows", "claude")).toBe(false);
    expect(temTema("linux", "agy")).toBe(false);
    expect(temTema("linux", "constructor")).toBe(false);
  });
});

it("nenhum texto das Sessões, de Para continuar e dos Ajustes tem ponto do meio ou travessão", () => {
  const telas = import.meta.glob<string>("../src/{bancada,pastas,casca}/**/*.tsx", { eager: true, import: "default", query: "?raw" });
  const guardas = import.meta.glob<string>("../src/bancada/guardas.ts", { eager: true, import: "default", query: "?raw" });
  const todas = Object.entries({ ...telas, ...guardas });
  expect(todas.length).toBeGreaterThan(15);
  expect(todas.filter(([, t]) => /[·—]/.test(t)).map(([n]) => n)).toEqual([]);
});
