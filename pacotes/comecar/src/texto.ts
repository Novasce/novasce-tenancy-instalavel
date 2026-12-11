// Pequenas regras de texto comuns aos três contratos do Começar.

/** O fim de linha do Windows vale como `\n`. */
export function semCRLF(texto: string): string {
  return texto.replace(/\r\n/g, "\n");
}

/** Compara pela ordem dos pontos de código (`Zebra` antes de `abc`, antes de `Água`). */
export function porPontosDeCodigo(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

export interface CabecalhoLido {
  /** As linhas entre os dois `---`, na ordem, sem o fim de linha. */
  linhas: string[];
  /** O que vem depois do `---` de fechar (com a quebra dele já tirada). */
  resto: string;
}

/** O cabeçalho `---` do começo da nota, quando existe. O texto já chega sem `\r\n`. */
export function lerCabecalho(texto: string): CabecalhoLido | null {
  if (!texto.startsWith("---\n")) return null;
  const linhas = texto.split("\n");
  for (let i = 1; i < linhas.length; i++) {
    if (linhas[i].trimEnd() === "---") {
      return { linhas: linhas.slice(1, i), resto: linhas.slice(i + 1).join("\n") };
    }
  }
  return null;
}
