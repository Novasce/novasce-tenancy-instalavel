// Montagem pequena para os testes da tela, sem biblioteca: React no jsdom com act.
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Terminal } from "@xterm/headless";
import type { CriarTerminal, TerminalDaTela } from "../src/bancada/terminal";

/** O xterm headless no lugar do xterm.js: o mesmo buffer, sem canvas. */
export const criarHeadless: CriarTerminal = () => {
  const t = new Terminal({ cols: 100, rows: 30, allowProposedApi: true });
  return Object.assign(t, { abrirEm: () => {}, focus: () => {}, paste: (x: string) => t.input(x) }) as unknown as TerminalDaTela;
};

/** Ligada pelos arquivos de `na-cara-nova/`: a mesma prova corre outra vez com a cara nova. */
export const CARA = { caraNova: (globalThis as { provaNaCaraNova?: boolean }).provaNaCaraNova === true };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export interface Montado {
  raiz: HTMLElement;
  textos(): string;
  botao(nome: string | RegExp): HTMLButtonElement;
  temBotao(nome: string | RegExp): boolean;
  clicar(nome: string | RegExp): Promise<void>;
  digitar(campo: HTMLInputElement | HTMLTextAreaElement, valor: string): Promise<void>;
  esperar(): Promise<void>;
  /** Espera de relógio, para o que corre em segundo plano (a entrega do pedido). */
  ate(o: string, f: () => unknown): Promise<void>;
  desmontar(): void;
}

function bate(texto: string, nome: string | RegExp): boolean {
  const t = texto.replace(/\s+/g, " ").trim();
  return typeof nome === "string" ? t === nome : nome.test(t);
}

export async function montar(elemento: ReactElement): Promise<Montado> {
  const raiz = document.createElement("div");
  document.body.appendChild(raiz);
  let root: Root;
  await act(async () => {
    root = createRoot(raiz);
    root.render(elemento);
  });
  const botoes = () => Array.from(raiz.querySelectorAll<HTMLButtonElement>("button"));
  const rotulo = (b: HTMLButtonElement) => b.getAttribute("aria-label") ?? b.textContent ?? "";
  const m: Montado = {
    raiz,
    textos: () => raiz.textContent ?? "",
    botao(nome) {
      const b = botoes().find((x) => bate(rotulo(x), nome));
      if (!b) throw new Error(`sem o botão ${String(nome)}; há: ${botoes().map(rotulo).join(" | ")}`);
      return b;
    },
    temBotao: (nome) => botoes().some((x) => bate(rotulo(x), nome)),
    async clicar(nome) {
      const b = m.botao(nome);
      await act(async () => {
        b.click();
      });
      await m.esperar();
    },
    async digitar(campo, valor) {
      await act(async () => {
        const proto = Object.getPrototypeOf(campo);
        Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(campo, valor);
        campo.dispatchEvent(new Event("input", { bubbles: true }));
      });
    },
    async ate(o, f) {
      for (const fim = Date.now() + 5_000; !f(); ) {
        if (Date.now() > fim) throw new Error(`não aconteceu: ${o}; a tela: ${raiz.textContent}`);
        await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
      }
      await m.esperar();
    },
    async esperar() {
      for (let i = 0; i < 30; i++) await act(async () => { await Promise.resolve(); });
    },
    desmontar() {
      act(() => root.unmount());
      raiz.remove();
    },
  };
  await m.esperar();
  return m;
}
