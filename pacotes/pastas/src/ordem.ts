// A ordem e os grupos do Para continuar, em `continuar/a-continuar/ORDEM.txt`:
// texto que as sessões também editam. Aqui só se lê; mudar é sempre pelo texto
// da linha (`conferir.ts`), nunca pelo número dela.
import { partesDoNome } from "./nome";

export interface OrdemDoContinuar {
  /** As linhas antes do primeiro "## ". */
  cabecalho: string[];
  grupos: { nome: string; linhas: string[] }[];
}

/** Um grupo do arquivo com as pastas dele; `grupo` null é o Sem grupo. */
export interface BlocoDaFila<T> {
  grupo: string | null;
  itens: T[];
}

export function lerOrdem(texto: string): OrdemDoContinuar {
  const ordem: OrdemDoContinuar = { cabecalho: [], grupos: [] };
  let fechou = false;
  for (const linha of texto.split(/\r?\n/)) {
    const t = linha.trim();
    const grupo = ordem.grupos.at(-1);
    if (t.startsWith("## ")) {
      ordem.grupos.push({ nome: t.slice(3).trim(), linhas: [] });
      fechou = false;
    } else if (!grupo) ordem.cabecalho.push(linha);
    else if (t && !fechou) grupo.linhas.push(t);
    // A primeira branca depois de alguma linha fecha o grupo; o resto até o próximo título é texto livre.
    else if (!t && grupo.linhas.length) fechou = true;
  }
  return ordem;
}

/**
 * As pastas nos grupos: a listada fica onde está; a nova entra na linha que perdeu
 * a pasta do mesmo assunto, ou logo abaixo da última dele; sem irmã, Sem grupo,
 * que vem primeiro. Grupo sem pasta não aparece.
 */
export function arranjar(nomes: string[], ordem: OrdemDoContinuar): BlocoDaFila<string>[] {
  const nfc = (s: string) => s.normalize("NFC");
  const assuntos = new Map(nomes.map((n) => [n, partesDoNome(nfc(n)).antes]));
  const assunto = (n: string) => assuntos.get(n) ?? partesDoNome(nfc(n)).antes;
  const porNome = new Map(nomes.map((n) => [nfc(n), n]));
  const listadas = new Set(ordem.grupos.flatMap((g) => g.linhas.map(nfc)));
  let soltas = nomes.filter((n) => !listadas.has(nfc(n)));
  const postas = new Set<string>();
  const blocos = ordem.grupos.map((g) => {
    const itens: string[] = [];
    for (const linha of g.linhas) {
      const nome = porNome.get(nfc(linha)) ?? soltas.find((n) => assunto(n) === assunto(linha));
      if (nome === undefined || postas.has(nome)) continue;
      postas.add(nome);
      soltas = soltas.filter((n) => n !== nome);
      itens.push(nome);
    }
    return { grupo: g.nome as string | null, itens };
  });
  const semGrupo: string[] = [];
  for (const nome of soltas) {
    const irma = (n: string) => assunto(n) === assunto(nome);
    const bloco = blocos.filter((b) => b.itens.some(irma)).at(-1);
    if (bloco) bloco.itens.splice(bloco.itens.map(irma).lastIndexOf(true) + 1, 0, nome);
    else semGrupo.push(nome);
  }
  return [{ grupo: null, itens: semGrupo }, ...blocos].filter((b) => b.itens.length > 0);
}

/** A fila numa olhada: a próxima (a primeira de um grupo que abre) e o que vem depois, por grupo. */
export function resumir<T>(blocos: BlocoDaFila<T>[], podeAbrir: (item: T) => boolean): { destaque: T | null; depois: BlocoDaFila<T>[] } {
  const comGrupo = blocos.filter((b) => b.grupo !== null).flatMap((b) => b.itens);
  const destaque = comGrupo.find(podeAbrir) ?? comGrupo[0] ?? blocos.flatMap((b) => b.itens).find(podeAbrir) ?? blocos[0]?.itens[0] ?? null;
  const depois = blocos.map((b) => ({ ...b, itens: b.itens.filter((i) => i !== destaque) })).filter((b) => b.itens.length > 0);
  return { destaque, depois };
}
