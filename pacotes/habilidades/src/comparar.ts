// A diferença entre duas habilidades de mesmo nome, linha a linha, para a pessoa ver antes de decidir.

export interface LinhaComparada {
  /** `la`: só na que já está no cérebro; `aqui`: só na que se quer instalar; `pulo`: linhas iguais que não aparecem. */
  onde: "igual" | "la" | "aqui" | "pulo";
  texto: string;
}

export interface Comparacao {
  /** As linhas são as mesmas: muda só o fim delas, ou a marca do começo do arquivo. */
  soFimDeLinha: boolean;
  linhas: LinhaComparada[];
  /** A lista foi cortada: há mais diferença do que aparece. */
  cortou: boolean;
}

const EM_VOLTA = 2;
const LINHAS_NO_MAXIMO = 400;
/** Acima disto, a conta de linha com linha demora: as do meio saem todas como diferentes. */
const CONTAS_NO_MAXIMO = 4_000_000;

const linhasDe = (t: string): string[] => t.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);

function meio(a: string[], b: string[]): LinhaComparada[] {
  const la = (texto: string): LinhaComparada => ({ onde: "la", texto });
  const aqui = (texto: string): LinhaComparada => ({ onde: "aqui", texto });
  if (a.length * b.length > CONTAS_NO_MAXIMO) return [...a.map(la), ...b.map(aqui)];
  const n = b.length + 1;
  const maior = new Uint32Array((a.length + 1) * n);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) maior[i * n + j] = a[i] === b[j] ? maior[(i + 1) * n + j + 1] + 1 : Math.max(maior[(i + 1) * n + j], maior[i * n + j + 1]);
  const saida: LinhaComparada[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      saida.push({ onde: "igual", texto: a[i++] });
      j++;
    } else if (i < a.length && (j === b.length || maior[(i + 1) * n + j] >= maior[i * n + j + 1])) saida.push(la(a[i++]));
    else saida.push(aqui(b[j++]));
  }
  return saida;
}

export function comparar(la: string, aqui: string): Comparacao {
  const a = linhasDe(la);
  const b = linhasDe(aqui);
  let comeco = 0;
  while (comeco < a.length && comeco < b.length && a[comeco] === b[comeco]) comeco++;
  let fim = 0;
  while (fim < a.length - comeco && fim < b.length - comeco && a[a.length - 1 - fim] === b[b.length - 1 - fim]) fim++;
  const igual = (texto: string): LinhaComparada => ({ onde: "igual", texto });
  const todas = [...a.slice(0, comeco).map(igual), ...meio(a.slice(comeco, a.length - fim), b.slice(comeco, b.length - fim)), ...a.slice(a.length - fim).map(igual)];
  const perto = todas.map(() => false);
  todas.forEach((l, i) => {
    if (l.onde !== "igual") for (let k = Math.max(0, i - EM_VOLTA); k <= Math.min(todas.length - 1, i + EM_VOLTA); k++) perto[k] = true;
  });
  const linhas: LinhaComparada[] = [];
  todas.forEach((l, i) => {
    if (perto[i]) linhas.push(l);
    else if (linhas.at(-1)?.onde !== "pulo") linhas.push({ onde: "pulo", texto: "" });
  });
  const mudou = todas.some((l) => l.onde !== "igual");
  return { soFimDeLinha: !mudou && la !== aqui, linhas: mudou ? linhas.slice(0, LINHAS_NO_MAXIMO) : [], cortou: mudou && linhas.length > LINHAS_NO_MAXIMO };
}
