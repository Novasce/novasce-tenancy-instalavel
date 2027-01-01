// O Agora: o que espera a pessoa, em três etapas, na ordem em que se resolve.
import { TODAS, type Escolha, type Linha } from "@novasce/tenancy";
import type { Opcao } from "./responder";

export const ETAPAS = ["destravar", "dinheiro", "pessoas"] as const;
export type Etapa = (typeof ETAPAS)[number];
export const ROTULO_DA_ETAPA: Record<Etapa, string> = {
  destravar: "Destravar quem trabalha",
  dinheiro: "Dinheiro",
  pessoas: "Pessoas e trabalho longo",
};

const FAMILIAS = ["Sessões perguntam", "Dinheiro", "Gente escreveu", "Envios e fila", "Review e cartões"] as const;

/** Etapa, ordem dentro da etapa e família de cada tipo. */
const TIPOS = {
  mesclar: ["destravar", 0, 0],
  pergunta: ["destravar", 1, 0],
  sessao: ["destravar", 3, 0],
  dinheiro: ["dinheiro", 0, 1],
  mensagem: ["pessoas", 0, 2],
  chamado: ["pessoas", 1, 2],
  folga: ["pessoas", 2, 2],
  enquete: ["pessoas", 3, 2],
  envio: ["pessoas", 4, 3],
  destravou: ["pessoas", 5, 3],
  review: ["pessoas", 6, 4],
  cartao: ["pessoas", 7, 4],
} as const satisfies Record<string, readonly [Etapa, number, number]>;
export type TipoDoAgora = keyof typeof TIPOS;

/** Para onde o botão leva: o Tenancy web ou a sessão daqui. O que se resolve sem sair do Agora está em `respostas`. */
export type Leva = { tipo: "web"; rota: string } | { tipo: "sessao"; id: string } | { tipo: "nada" };

export interface ItemDoAgora {
  id: string;
  tipo: TipoDoAgora;
  /** O `slug` da linha; null não é de nenhuma e aparece com qualquer escolha. */
  linha: string | null;
  titulo: string;
  apoio: string;
  verbo: string;
  leva: Leva;
  desde: number | null;
  peso: number;
  /** O que não volta atrás, em palavras. Quem tem não se descarta. */
  alcance: string | null;
  /** Resolve neste computador, sem o Tenancy. */
  local: boolean;
  esperaConexao: boolean;
  vistoEm: number | null;
  /** O que se responde com um toque, daqui. Vazio, só se resolve onde `leva` diz. */
  respostas: Opcao[];
}

/** Os tipos que podem ter resposta daqui. Dinheiro não está, e um item dele com resposta a perde. */
const RESPONDE_DAQUI: readonly TipoDoAgora[] = ["folga", "enquete", "review"];

export function item(o: Pick<ItemDoAgora, "id" | "tipo" | "linha"> & Partial<ItemDoAgora>): ItemDoAgora {
  const { desde, respostas = [], ...resto } = o;
  return { titulo: "", apoio: "", verbo: "", leva: { tipo: "nada" }, peso: 0, alcance: null, local: false, esperaConexao: false, vistoEm: null, ...resto, desde: desde ?? null, respostas: RESPONDE_DAQUI.includes(o.tipo) ? respostas : [] };
}

export const etapaDe = (i: ItemDoAgora): Etapa => TIPOS[i.tipo][0];

/** A etapa, o tipo, o peso maior e a mais antiga; no empate, a ordem de chegada. */
export function ordenar(itens: ItemDoAgora[]): ItemDoAgora[] {
  return [...itens].sort(
    (a, b) =>
      ETAPAS.indexOf(etapaDe(a)) - ETAPAS.indexOf(etapaDe(b)) ||
      TIPOS[a.tipo][1] - TIPOS[b.tipo][1] ||
      b.peso - a.peso ||
      Math.sign((a.desde ?? Number.MAX_SAFE_INTEGER) - (b.desde ?? Number.MAX_SAFE_INTEGER)),
  );
}

/** Ordenados, com o que não é de nenhuma linha no fim da etapa dele. */
export function ordemDaTela(itens: ItemDoAgora[]): ItemDoAgora[] {
  const ordem = ordenar(itens);
  return ETAPAS.flatMap((e) => {
    const daEtapa = ordem.filter((i) => etapaDe(i) === e);
    return [...daEtapa.filter((i) => i.linha !== null), ...daEtapa.filter((i) => i.linha === null)];
  });
}

export function visiveis(itens: ItemDoAgora[], escolha: Escolha): ItemDoAgora[] {
  return ordemDaTela(itens.filter((i) => escolha === TODAS || i.linha === null || i.linha === escolha));
}

export function porEtapa(itens: ItemDoAgora[]): { etapa: Etapa; itens: ItemDoAgora[] }[] {
  return ETAPAS.map((etapa) => ({ etapa, itens: itens.filter((i) => etapaDe(i) === etapa) })).filter((s) => s.itens.length > 0);
}

/** Acima disto a lista se agrupa por tipo, com as mais antigas de cada grupo à vista. */
export const LIMITE_DA_LISTA = 10;
export const POR_GRUPO = 2;

export interface Grupo {
  rotulo: string;
  itens: ItemDoAgora[];
  aVista: ItemDoAgora[];
}

export function agrupar(itens: ItemDoAgora[]): Grupo[] {
  return FAMILIAS.map((rotulo, n) => {
    const doGrupo = itens.filter((i) => TIPOS[i.tipo][2] === n);
    return { rotulo, itens: doGrupo, aVista: doGrupo.slice(0, POR_GRUPO) };
  }).filter((g) => g.itens.length > 0);
}

export function contaPorLinha(itens: ItemDoAgora[]): Map<string, number> {
  const conta = new Map<string, number>();
  for (const i of itens) if (i.linha !== null) conta.set(i.linha, (conta.get(i.linha) ?? 0) + 1);
  return conta;
}

export function titulo(n: number): string {
  return n === 0 ? "Nada espera você" : n === 1 ? "1 espera você" : `${n} esperam você`;
}

/** "Fora de Loja, 4 esperam você: Ateliê 3, Oficina 1.", ou null quando não há nada fora. */
export function foraDaLinha(itens: ItemDoAgora[], escolha: Escolha, linhas: Linha[]): string | null {
  if (escolha === TODAS) return null;
  const nome = (slug: string) => linhas.find((l) => l.slug === slug)?.nome ?? slug;
  const fora = [...contaPorLinha(itens)].filter(([slug]) => slug !== escolha).sort((a, b) => b[1] - a[1]);
  if (!fora.length) return null;
  const n = fora.reduce((s, [, x]) => s + x, 0);
  return `Fora de ${nome(escolha)}, ${titulo(n)}: ${fora.map(([slug, x]) => `${nome(slug)} ${x}`).join(", ")}.`;
}

/** O botão cheio é um só: o do primeiro que se resolve agora. */
export function primario(itens: ItemDoAgora[]): string | null {
  return itens.find((i) => !i.esperaConexao)?.id ?? null;
}
