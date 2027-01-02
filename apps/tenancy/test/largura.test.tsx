// A lateral que se arrasta, nas duas caras: a conta da largura, o ponteiro, o teclado, o
// que fica guardado e quantos tamanhos cada terminal recebe.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import type { CriarTerminal } from "../src/bancada/terminal";
import { larguraDeFabrica, larguraMaxima, larguraQueCabe, larguraValida } from "../src/casca/largura";
import { preferenciasDoNavegador, preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { maoDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
const DE_ANTES = innerWidth;
const janela = (largura: number) =>
  act(async () => {
    Object.defineProperty(window, "innerWidth", { value: largura, configurable: true, writable: true });
    window.dispatchEvent(new Event("resize"));
  });
afterEach(async () => {
  m?.desmontar();
  m = null;
  localStorage.clear();
  await janela(DE_ANTES);
});

describe("a conta", () => {
  it("de fábrica, a largura é a de hoje em cada cara", () => {
    expect([1024, 1100, 1101, 1264, 1920].map((j) => [larguraDeFabrica(false, j), larguraDeFabrica(true, j)])).toEqual([[228, 228], [228, 228], [228, 254], [228, 254], [228, 254]]);
  });

  it("a página nunca fica mais estreita do que já é hoje com o mesmo desenho", () => {
    for (const nova of [false, true]) {
      const hoje = (j: number) => j - larguraDeFabrica(nova, j);
      for (let j = 1024; j <= 2000; j++) {
        const pagina = j - larguraMaxima(nova, j);
        expect(pagina).toBeGreaterThanOrEqual(j <= 1100 ? hoje(1024) : hoje(1101));
        expect(larguraMaxima(nova, j)).toBeGreaterThanOrEqual(larguraDeFabrica(nova, j));
      }
    }
    expect([1024, 1264, 1920].map((j) => [larguraMaxima(false, j), larguraMaxima(true, j)])).toEqual([[228, 228], [391, 417], [420, 420]]);
  });

  it("a escolha cede à janela; sem escolha, vale o estilo", () => {
    expect([larguraQueCabe(400, 420), larguraQueCabe(400, 228), larguraQueCabe(200, 228), larguraQueCabe(undefined, 420)]).toEqual([400, 228, 200, null]);
  });

  it("valor torto guardado volta à de fábrica", () => {
    for (const torto of [undefined, null, "300", NaN, Infinity, -1, 0, 199, 421, 9999, {}, [300], true]) expect(larguraValida(torto)).toBeUndefined();
    expect([200, 300.4, 420].map(larguraValida)).toEqual([200, 300, 420]);
    localStorage.setItem("tenancy.escolhas", JSON.stringify({ tema: "escuro", larguraDaLateral: 9999 }));
    expect([preferenciasDoNavegador().ler().larguraDaLateral, preferenciasDoNavegador().ler().tema]).toEqual([undefined, "escuro"]);
  });
});

describe.each([
  ["hoje", false, 228, 391],
  ["nova", true, 254, 417],
] as const)("a borda, na cara %s", (_, caraNova, fabrica, maxima) => {
  const abrir = async (escolhas: Partial<Escolhas> = {}) => {
    await janela(1264);
    const mao = maoDeEnsaio();
    const bancada = new Bancada(mao);
    await bancada.abrir({ programa: "claude", pasta: "/home/lia/Brain" });
    const tamanhos: number[] = [];
    mao.terminal.redimensionar = async (_id, colunas) => void tamanhos.push(colunas);
    // Uma caixa de mentira: as colunas seguem a largura da lateral, como no app.
    const criarTerminal: CriarTerminal = (o) => Object.assign(criarHeadless(o), { ajustar: () => ({ colunas: 1264 - agora(), linhas: 30 }) });
    const preferencias = preferenciasNaMemoria({ modoAvancado: true, caraNova, ...escolhas });
    const gravadas: (number | undefined)[] = [];
    const gravar = preferencias.gravar;
    preferencias.gravar = (e) => (gravadas.push(e.larguraDaLateral), gravar(e));
    m = await montar(<App mao={mao} bancada={bancada} preferencias={preferencias} criarTerminal={criarTerminal} semRelogio />);
    await m.clicar("Sessões");
    tamanhos.length = 0;
    return { tamanhos, preferencias, gravadas };
  };
  const borda = () => m!.raiz.querySelector<HTMLElement>("[role=separator]")!;
  const estilo = () => m!.raiz.querySelector<HTMLElement>(".janela")!.style;
  const agora = () => Number(estilo()?.getPropertyValue("--lateral").replace("px", "") || fabrica);
  const ponteiro = (tipo: string, x: number, buttons = 1) => act(async () => void borda().dispatchEvent(new MouseEvent(tipo, { clientX: x, button: 0, buttons, bubbles: true, cancelable: true })));
  const tecla = (tipo: string, key: string) => act(async () => void borda().dispatchEvent(new KeyboardEvent(tipo, { key, bubbles: true, cancelable: true })));
  const diz = () => ["aria-valuemin", "aria-valuenow", "aria-valuemax"].map((a) => Number(borda().getAttribute(a)));

  it("nasce sem nada no estilo, e o leitor de tela diz o que ela é", async () => {
    const { gravadas } = await abrir();
    expect([estilo().length, gravadas]).toEqual([0, []]);
    expect([borda().getAttribute("aria-label"), borda().getAttribute("aria-orientation"), borda().tabIndex, diz()]).toEqual(["Largura da lateral", "vertical", 0, [200, fabrica, maxima]]);
  });

  it("puxar muda na hora, e nada se guarda nem vai ao terminal antes de soltar", async () => {
    const { tamanhos, preferencias, gravadas } = await abrir();
    await ponteiro("pointerdown", fabrica);
    for (let i = 1; i <= 40; i++) await ponteiro("pointermove", fabrica + i * 2);
    // O ajuste de cada quadro, que o ResizeObserver pediria, espera.
    expect([agora(), estilo().getPropertyValue("--cn-menu"), diz()[1], tamanhos, gravadas]).toEqual([fabrica + 80, `${fabrica + 80}px`, fabrica + 80, [], []]);
    await ponteiro("pointerup", fabrica + 80, 0);
    await ponteiro("lostpointercapture", fabrica + 80, 0);
    expect([agora(), gravadas, preferencias.ler().larguraDaLateral]).toEqual([fabrica + 80, [fabrica + 80], fabrica + 80]);
  });

  it("para no mínimo e no máximo, e um clique com a mão tremendo não muda nada", async () => {
    const { gravadas } = await abrir();
    await ponteiro("pointerdown", fabrica);
    await ponteiro("pointermove", fabrica + 2);
    await ponteiro("pointerup", fabrica + 2, 0);
    expect([estilo().length, gravadas]).toEqual([0, []]);
    await ponteiro("pointerdown", fabrica);
    await ponteiro("pointermove", 3);
    expect(agora()).toBe(200);
    await ponteiro("pointermove", 1200);
    expect(agora()).toBe(maxima);
    await ponteiro("pointerup", 1200, 0);
    expect(gravadas).toEqual([maxima]);
  });

  it("dois cliques e o Enter voltam à de fábrica, com a tela limpa", async () => {
    const { gravadas } = await abrir({ larguraDaLateral: 300 });
    expect([agora(), diz()[1]]).toEqual([300, 300]);
    await ponteiro("dblclick", 300, 0);
    expect([estilo().length, diz()[1], gravadas]).toEqual([0, fabrica, [undefined]]);
    await tecla("keydown", "End");
    await tecla("keyup", "End");
    await tecla("keydown", "Enter");
    await tecla("keyup", "Enter");
    expect([estilo().length, gravadas]).toEqual([0, [undefined, maxima, undefined]]);
  });

  it("pelo teclado: um passo por seta, e a tecla presa guarda uma vez, ao soltar", async () => {
    const { gravadas } = await abrir();
    for (let i = 0; i < 3; i++) await tecla("keydown", "ArrowRight");
    expect([agora(), gravadas]).toEqual([fabrica + 48, []]);
    await tecla("keyup", "ArrowRight");
    for (const k of ["ArrowLeft", "Home", "End"]) {
      await tecla("keydown", k);
      await tecla("keyup", k);
    }
    expect(gravadas).toEqual([fabrica + 48, fabrica + 32, 200, maxima]);
  });

  it("a janela que perde a vez com a tecla presa não deixa os terminais esperando", async () => {
    const { gravadas } = await abrir();
    await tecla("keydown", "ArrowRight");
    await act(async () => void window.dispatchEvent(new Event("blur")));
    expect(gravadas).toEqual([fabrica + 16]);
  });

  it("na janela pequena a escolha cede sem se apagar, e volta com a janela", async () => {
    const { preferencias, gravadas } = await abrir({ larguraDaLateral: 380 });
    await janela(1024);
    expect([agora(), diz()]).toEqual([228, [200, 228, 228]]);
    // Tocar na borda sem mudar nada também não apaga.
    await tecla("keydown", "End");
    await tecla("keyup", "End");
    expect([preferencias.ler().larguraDaLateral, gravadas]).toEqual([380, []]);
    await janela(1264);
    expect(agora()).toBe(380);
  });
});

it("com a borda na mão, o terminal espera e recebe um tamanho só, o último", async () => {
  const { Telas } = await import("../src/bancada/telas");
  const mao = maoDeEnsaio();
  const bancada = new Bancada(mao);
  const s = await bancada.abrir({ programa: "claude", pasta: "/home/lia/Brain" });
  const mandados: string[] = [];
  mao.terminal.redimensionar = async (_id, colunas, linhas) => void mandados.push(`${colunas}x${linhas}`);
  let colunas = 100;
  const telas = new Telas(bancada, (o) => Object.assign(criarHeadless(o), { ajustar: () => ({ colunas, linhas: 30 }) }), () => false);
  const id = s.terminal!.id;
  telas.ajustar(id);
  telas.segurarTamanho(true);
  for (colunas = 99; colunas > 80; colunas--) telas.ajustar(id);
  expect(mandados).toEqual(["100x30"]);
  telas.segurarTamanho(false);
  telas.ajustar(id);
  expect(mandados).toEqual(["100x30", "80x30"]);
  // Solta sem nada na mão, e a volta ao mesmo tamanho: nada sai.
  telas.segurarTamanho(false);
  telas.segurarTamanho(true);
  telas.ajustar(id);
  telas.segurarTamanho(false);
  expect(mandados).toHaveLength(2);
  telas.segurarTamanho(true);
  telas.segurarTamanho(false);
  colunas = 70;
  telas.ajustar(id);
  expect(mandados.at(-1)).toBe("70x30");
});
