// As teclas que o terminal mandaria à CLI, de volta ao texto que a pessoa vê: para devolver o
// que ela escreveu sem o Enter que o enviaria.

export interface Digitado {
  /** Sem os Enter das pontas; os do meio viram quebra de linha. */
  texto: string;
  /** false quando houve tecla que não é texto (seta, Tab, Ctrl): o texto pode não ser o que ela via. */
  inteiro: boolean;
}

// Uma colagem marcada, uma sequência de tecla, ou uma letra.
// eslint-disable-next-line no-control-regex
const PECA = /\u001b\[200~([^]*?)\u001b\[201~|\u001b(?:\[[0-?]*[ -/]*[@-~]|O[^]|[^[O])?|[^\u001b]/gu;
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g;

export function textoDigitado(teclas: string): Digitado {
  let texto = "";
  let inteiro = true;
  for (const [peca, colado] of teclas.matchAll(PECA)) {
    if (colado !== undefined) texto += colado.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").replace(CONTROLE, "");
    // Alt+Enter é a quebra de linha da CLI.
    else if (/^\u001b?[\r\n]$/.test(peca)) texto += "\n";
    else if (peca === "\u007f" || peca === "\b") texto = [...texto].slice(0, -1).join("");
    else if (peca.replace(CONTROLE, "") !== peca) inteiro = false;
    else texto += peca;
  }
  return { texto: texto.replace(/^\n+|\n+$/g, ""), inteiro };
}
