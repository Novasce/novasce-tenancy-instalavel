// A árvore das notas: as pastas, as notas de cada uma e as linhas que a tela mostra.
import type { ListaDeNotas, NotaNaLista } from "./mao";
import { dobrar, nomeDaNota, pastaDaNota } from "./nomes";

export interface Pasta {
  caminho: string;
  nome: string;
  pastas: Pasta[];
  notas: NotaNaLista[];
  /** Quantas notas há aqui e nas de dentro. */
  total: number;
}

export type Linha =
  | { tipo: "pasta"; caminho: string; nome: string; nivel: number; aberta: boolean; total: number }
  | { tipo: "nota"; caminho: string; nome: string; nivel: number };

const ordem = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

export function montarArvore(lista: ListaDeNotas): Pasta {
  const raiz: Pasta = { caminho: "", nome: "", pastas: [], notas: [], total: 0 };
  const todas = new Map<string, Pasta>([["", raiz]]);
  const pasta = (caminho: string): Pasta => {
    const ja = todas.get(caminho);
    if (ja) return ja;
    const nova: Pasta = { caminho, nome: caminho.slice(caminho.lastIndexOf("/") + 1), pastas: [], notas: [], total: 0 };
    todas.set(caminho, nova);
    pasta(pastaDaNota(caminho)).pastas.push(nova);
    return nova;
  };
  for (const p of lista.pastas) pasta(p);
  for (const n of lista.notas) pasta(pastaDaNota(n.caminho)).notas.push(n);
  const arrumar = (p: Pasta): number => {
    p.pastas.sort((a, b) => ordem.compare(a.nome, b.nome));
    p.notas.sort((a, b) => ordem.compare(nomeDaNota(a.caminho), nomeDaNota(b.caminho)));
    return (p.total = p.notas.length + p.pastas.reduce((n, x) => n + arrumar(x), 0));
  };
  arrumar(raiz);
  return raiz;
}

/** O que aparece, de cima para baixo, com as pastas abertas dadas. */
export function linhasDaArvore(raiz: Pasta, abertas: ReadonlySet<string>): Linha[] {
  const saida: Linha[] = [];
  const andar = (p: Pasta, nivel: number) => {
    for (const x of p.pastas) {
      const aberta = abertas.has(x.caminho);
      saida.push({ tipo: "pasta", caminho: x.caminho, nome: x.nome, nivel, aberta, total: x.total });
      if (aberta) andar(x, nivel + 1);
    }
    for (const n of p.notas) saida.push({ tipo: "nota", caminho: n.caminho, nome: nomeDaNota(n.caminho), nivel });
  };
  andar(raiz, 0);
  return saida;
}

/** As pastas de cima de uma nota, para a árvore abrir até ela. */
export function pastasAte(caminho: string): string[] {
  const saida: string[] = [];
  for (let i = caminho.indexOf("/"); i >= 0; i = caminho.indexOf("/", i + 1)) saida.push(caminho.slice(0, i));
  return saida;
}

/** Pelo nome e pelo caminho, sem acento: o nome que começa com o termo primeiro, depois a mexida por último. */
export function porNome(notas: NotaNaLista[], termo: string, limite: number): { achadas: NotaNaLista[]; quantas: number } {
  const t = dobrar(termo.trim());
  if (!t) return { achadas: [], quantas: 0 };
  const peso = (n: NotaNaLista) => {
    const nome = dobrar(nomeDaNota(n.caminho));
    return nome.startsWith(t) ? 0 : nome.includes(t) ? 1 : 2;
  };
  const achadas = notas.filter((n) => dobrar(n.caminho).includes(t)).map((n) => ({ n, p: peso(n) }));
  achadas.sort((a, b) => a.p - b.p || b.n.mexida - a.n.mexida || ordem.compare(a.n.caminho, b.n.caminho));
  return { achadas: achadas.slice(0, limite).map((a) => a.n), quantas: achadas.length };
}
