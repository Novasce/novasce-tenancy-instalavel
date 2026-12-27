// O terminal na tela é o xterm.js. A Bancada só usa esta parte dele, para o
// teste poder trocar pelo xterm headless (o mesmo buffer, sem DOM).
import { FitAddon } from "@xterm/addon-fit";
import * as xterm from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import type { BufferDeTerminal } from "./tela";

export interface Desligar {
  dispose(): void;
}

export interface TerminalDaTela extends BufferDeTerminal {
  readonly cols: number;
  readonly rows: number;
  /** O que o programa pediu ao terminal: com a colagem marcada, um texto de várias linhas entra inteiro. */
  readonly modes: { readonly bracketedPasteMode: boolean };
  /** Desenha dentro do elemento, também na volta a uma página; o headless não desenha. */
  abrirEm(el: HTMLElement): void;
  /** Ocupa a caixa e devolve o tamanho; null sem caixa à vista. O headless não tem. */
  ajustar?(): { colunas: number; linhas: number } | null;
  write(dados: string, feito?: () => void): void;
  onData(f: (dados: string) => void): Desligar;
  onBell(f: () => void): Desligar;
  resize(colunas: number, linhas: number): void;
  /** Cola pelo caminho do terminal (bracketed paste quando o programa pediu). */
  paste(texto: string): void;
  focus(): void;
  dispose(): void;
}

export type CriarTerminal = (o: { escuro: boolean }) => TerminalDaTela;

/** O xterm.js de verdade, carregado só na janela do app. */
export const criarTerminalXterm: CriarTerminal = (o) => {
  const { Terminal } = xterm;
  const t = new Terminal({
    fontFamily: 'ui-monospace, "Noto Sans Mono", "DejaVu Sans Mono", monospace',
    fontSize: 13,
    cursorBlink: true,
    allowProposedApi: true,
    scrollback: 10_000,
    theme: o.escuro ? { background: "#1e1e20", foreground: "#f2f2f4" } : { background: "#ffffff", foreground: "#1d1d1f" },
  });
  const caber = new FitAddon();
  t.loadAddon(caber);
  // Ctrl+C é da CLI; copiar a seleção é Ctrl+Shift+C, como nos terminais do Linux. Colar já é do navegador.
  t.attachCustomKeyEventHandler((e) => {
    if (e.type !== "keydown" || !e.ctrlKey || !e.shiftKey || e.code !== "KeyC") return true;
    e.preventDefault();
    if (t.hasSelection()) document.execCommand("copy");
    return false;
  });
  return Object.assign(t, {
    abrirEm: (el: HTMLElement) => {
      // O xterm só desenha uma vez: ao voltar para a página, o desenho dele muda de casa.
      if (t.element) el.appendChild(t.element);
      else t.open(el);
    },
    ajustar: () => {
      const d = caber.proposeDimensions();
      if (!t.element?.isConnected || !d || !Number.isFinite(d.cols) || !Number.isFinite(d.rows)) return null;
      if (d.cols !== t.cols || d.rows !== t.rows) t.resize(d.cols, d.rows);
      return { colunas: d.cols, linhas: d.rows };
    },
  }) as unknown as TerminalDaTela;
};
