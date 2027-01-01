// As duas escolhas de cada cérebro: a ajudante pergunta ou abre; a sessão que caiu
// espera ou volta sozinha. Quem vai abrir ou continuar algo sem um clique pergunta
// aqui, e só aqui: sem escolha gravada, a resposta é sempre a mais conservadora.
import type { MaoDoHost } from "../mao/tipos";

export interface Cerebro {
  /** A pasta dele, como a mão a diz; é a chave da escolha. */
  raiz: string;
  nome: string;
  /** O da pessoa. Nele a ajudante sempre pergunta. */
  pessoal: boolean;
}

export interface EscolhaDoCerebro {
  ajudante: "pergunta" | "abre";
  caiu: "espera" | "continua";
}

/** Pela pasta do cérebro. Só fica aqui o que a pessoa tirou do lado conservador. */
export type PorCerebro = Record<string, EscolhaDoCerebro>;

export const CONSERVADORA: EscolhaDoCerebro = { ajudante: "pergunta", caiu: "espera" };

const semBarra = (p: string) => p.replace(/\/+$/, "");
const dentroDe = (pasta: string, raiz: string) => pasta === raiz || pasta.startsWith(`${raiz}/`);

/** O Pessoal primeiro, e os espaços de trabalho, como nas Notas. */
export function cerebrosDe(mao: MaoDoHost): Cerebro[] {
  const pessoal = semBarra(mao.arquivos.brain());
  const outros = mao.arquivos.espacos().map(semBarra).filter((r) => r !== pessoal);
  return [{ raiz: pessoal, nome: "Pessoal", pessoal: true }, ...outros.map((raiz) => ({ raiz, nome: raiz.slice(raiz.lastIndexOf("/") + 1), pessoal: false }))];
}

/**
 * O cérebro de uma pasta, com os atalhos resolvidos. O que fica no Pessoal é do
 * Pessoal, também por dentro de um espaço que é atalho para lá. Null fora de todos, ou
 * quando não dá para saber.
 */
export async function cerebroDaPasta(mao: MaoDoHost, pasta: string): Promise<Cerebro | null> {
  try {
    const real = async (p: string) => semBarra(await mao.arquivos.arquivos().caminhoReal(semBarra(p)));
    const onde = await real(pasta);
    const todos = await Promise.all(cerebrosDe(mao).map(async (c) => ({ c, real: await real(c.raiz) })));
    const donos = todos.filter((t) => dentroDe(onde, t.real)).sort((a, b) => b.real.length - a.real.length);
    return (donos.find((t) => t.c.pessoal) ?? donos[0])?.c ?? null;
  } catch {
    return null;
  }
}

/** O que vale para um cérebro. No Pessoal a ajudante pergunta, esteja o que estiver gravado. */
export function escolhaDe(porCerebro: PorCerebro, c: Cerebro | null): EscolhaDoCerebro {
  if (!c || !Object.hasOwn(porCerebro, c.raiz)) return CONSERVADORA;
  const gravada = porCerebro[c.raiz];
  return { ajudante: gravada.ajudante === "abre" && !c.pessoal ? "abre" : "pergunta", caiu: gravada.caiu === "continua" ? "continua" : "espera" };
}

/** A escolha nova da pessoa. O que volta ao conservador sai da lista; no Pessoal, abrir sem perguntar não entra. */
export function comEscolha(porCerebro: PorCerebro, c: Cerebro, muda: Partial<EscolhaDoCerebro>): PorCerebro {
  const { [c.raiz]: _, ...outras } = porCerebro;
  const nova = escolhaDe({ [c.raiz]: { ...escolhaDe(porCerebro, c), ...muda } }, c);
  return nova.ajudante === "pergunta" && nova.caiu === "espera" ? outras : { ...outras, [c.raiz]: nova };
}

/** O que se lê do disco: o que não tem a forma certa conta como sem escolha. */
export function porCerebroValido(bruto: unknown): PorCerebro {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {};
  const validas = Object.entries(bruto).flatMap(([raiz, e]): [string, EscolhaDoCerebro][] => {
    const { ajudante, caiu } = (e ?? {}) as Partial<EscolhaDoCerebro>;
    const nova: EscolhaDoCerebro = { ajudante: ajudante === "abre" ? "abre" : "pergunta", caiu: caiu === "continua" ? "continua" : "espera" };
    return nova.ajudante === "abre" || nova.caiu === "continua" ? [[raiz, nova]] : [];
  });
  return Object.fromEntries(validas);
}

/**
 * A porta por onde a sessão ajudante vai passar quando existir neste app: só abre sem
 * perguntar com a cara nova ligada e a escolha gravada para aquele cérebro.
 */
export async function ajudantePergunta(mao: MaoDoHost, o: { caraNova: boolean; porCerebro: PorCerebro }, pasta: string): Promise<boolean> {
  return !o.caraNova || escolhaDe(o.porCerebro, await cerebroDaPasta(mao, pasta)).ajudante !== "abre";
}
