import type { Arquivos } from "./arquivos";

const natural = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

/** A ordem do gerenciador de arquivos: "passo 9" antes de "passo 10". */
export function compararNomes(a: string, b: string): number {
  return natural.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

export function nomeDe(caminho: string): string {
  return caminho.slice(caminho.lastIndexOf("/") + 1);
}

export function paiDe(caminho: string): string {
  return caminho.slice(0, caminho.lastIndexOf("/"));
}

/** AAAA-MM-DD com mês de 1 a 12 e dia de 1 a 31. */
export function ehDia(texto: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return false;
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31;
}

/** "2026-10-28 Lia Pereira - proposta" vira a data, o que vem antes do " - " e o que vem depois. */
export function partesDoNome(nome: string): { data: string | null; antes: string; depois: string | null } {
  let data: string | null = null;
  let resto = nome;
  if (ehDia(nome.slice(0, 10)) && nome.slice(10, 11) === " ") {
    data = nome.slice(0, 10);
    resto = nome.slice(11);
  }
  const texto = resto.trim();
  const i = texto.indexOf(" - ");
  if (i < 0) return { data, antes: texto, depois: null };
  return { data, antes: texto.slice(0, i), depois: texto.slice(i + 3) };
}

/** As pastas de um lugar, sem oculta e sem arquivo solto, na ordem natural. */
export async function pastasEm(arquivos: Arquivos, lugar: string): Promise<string[]> {
  return (await arquivos.listar(lugar))
    .filter((e) => e.pasta && !e.nome.startsWith("."))
    .map((e) => e.nome)
    .sort(compararNomes);
}

/** Move para dentro de `pasta`, sem sair de `raiz`; nome tomado ganha " 2", " 3" e assim por diante. Devolve o caminho final. */
export async function moverSemSobrescrever(arquivos: Arquivos, raiz: string, origem: string, pasta: string): Promise<string> {
  const nome = nomeDe(origem);
  let destino = `${pasta}/${nome}`;
  for (let n = 2; await arquivos.existe(destino); n++) destino = `${pasta}/${nome} ${n}`;
  await arquivos.moverDentro(raiz, origem, destino);
  return destino;
}

/** O desfazer de um mover: volta ao caminho exato, ou falha se ele estiver tomado. */
export async function desfazerMover(arquivos: Arquivos, raiz: string, de: string, para: string): Promise<void> {
  if (!(await arquivos.existe(de))) throw new Error(`não existe mais: ${de}`);
  if (await arquivos.existe(para)) throw new Error(`o lugar de antes está tomado: ${para}`);
  await arquivos.moverDentro(raiz, de, para);
}
