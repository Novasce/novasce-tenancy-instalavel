// O texto do disco e o do editor. O editor só conhece "\n" e não vê a marca do começo do
// arquivo (BOM); o disco volta byte por byte ao que era, menos o que a pessoa mudou.

const QUEBRA = /\r\n?|\n/g;
const BOM = "\uFEFF";

/** A mão troca por U+FFFD o byte que não é UTF-8: gravar de volta perderia a letra de verdade. */
export const naoEhUtf8 = (bruto: string): boolean => bruto.includes("\uFFFD");

export function paraOEditor(bruto: string): string {
  return (bruto.startsWith(BOM) ? bruto.slice(1) : bruto).replace(QUEBRA, "\n");
}

/** O fim de linha que mais aparece; arquivo sem nenhum nasce com "\n". */
function oDeSempre(quebras: string[]): string {
  const contas = new Map<string, number>();
  for (const q of quebras) contas.set(q, (contas.get(q) ?? 0) + 1);
  let melhor = "\n";
  for (const [q, n] of contas) if (n > (contas.get(melhor) ?? 0)) melhor = q;
  return melhor;
}

/**
 * O texto do editor com o jeito do arquivo: a marca do começo, e em cada linha o fim que ela
 * tinha. Linha nova ganha o que mais aparece no arquivo.
 */
export function paraODisco(bruto: string, texto: string): string {
  const marca = bruto.startsWith(BOM) ? BOM : "";
  const quebras = bruto.match(QUEBRA) ?? [];
  if (quebras.every((q) => q === "\n")) return marca + texto;
  const padrao = oDeSempre(quebras);
  if (quebras.every((q) => q === padrao)) return marca + texto.replace(/\n/g, padrao);
  // Misturado: as linhas do começo e do fim que não mudaram guardam o fim de linha delas.
  const antes = paraOEditor(bruto).split("\n");
  const agora = texto.split("\n");
  const menor = Math.min(antes.length, agora.length);
  let doComeco = 0;
  while (doComeco < menor && antes[doComeco] === agora[doComeco]) doComeco++;
  let doFim = 0;
  while (doFim < menor - doComeco && antes[antes.length - 1 - doFim] === agora[agora.length - 1 - doFim]) doFim++;
  const mesmoTanto = antes.length === agora.length;
  let saida = marca;
  agora.forEach((linha, i) => {
    saida += linha;
    if (i === agora.length - 1) return;
    const deAntes = mesmoTanto || i < doComeco ? i : i >= agora.length - doFim ? i - agora.length + antes.length : -1;
    saida += quebras[deAntes] ?? padrao;
  });
  return saida;
}
