// A leitura da tela da sessão, como o Mac: as últimas 24 linhas do buffer do
// terminal, a cada 2 s. Serve ao xterm.js da tela e ao headless dos testes.

export interface BufferDeTerminal {
  buffer: {
    active: {
      length: number;
      /** "alternate" é a tela cheia de um programa, que não guarda o que passou. */
      type?: string;
      getLine(y: number): { isWrapped?: boolean; translateToString(trimRight?: boolean): string } | undefined;
    };
  };
}

export const LINHAS_LIDAS = 24;
export const LER_A_CADA_MS = 2_000;
export const PROCESSOS_A_CADA_MS = 5_000;

/** As últimas linhas com texto do buffer, sem as vazias do fim. */
export function ultimasLinhas(t: BufferDeTerminal, quantas = LINHAS_LIDAS): string {
  const b = t.buffer.active;
  let fim = b.length;
  while (fim > 0 && !(b.getLine(fim - 1)?.translateToString(true) ?? "")) fim--;
  const linhas: string[] = [];
  for (let y = Math.max(0, fim - quantas); y < fim; y++) linhas.push(b.getLine(y)?.translateToString(true) ?? "");
  return linhas.join("\n");
}

/** Tudo o que o terminal guarda, com a linha que ele quebrou por largura inteira de novo. */
export function todasAsLinhas(t: BufferDeTerminal): string[] {
  const b = t.buffer.active;
  const linhas: string[] = [];
  for (let y = 0; y < b.length; y++) {
    const l = b.getLine(y);
    // Só a linha que segue na de baixo guarda os espaços do fim.
    const texto = l?.translateToString(!b.getLine(y + 1)?.isWrapped) ?? "";
    if (l?.isWrapped && linhas.length) linhas[linhas.length - 1] += texto;
    else linhas.push(texto);
  }
  while (linhas.length && linhas[linhas.length - 1].trim() === "") linhas.pop();
  return linhas;
}
