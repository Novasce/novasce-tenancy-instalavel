import type { Sessao } from "../src";

export const MIN = 60_000;
export const H = 60 * MIN;

/** Uma hora local, para a prova valer em qualquer fuso. */
export const em = (ano: number, mes: number, dia: number, h = 0, m = 0): number => new Date(ano, mes - 1, dia, h, m).getTime();

export function sessao(p: Partial<Sessao>): Sessao {
  return { fonte: "claude", id: "s1", pasta: "/casa/brain", trechos: [], modelos: {}, custoGravado: null, ultima: null, ...p };
}

export const soma = (p: Partial<Sessao["modelos"][string]>) => ({ respostas: 1, entrada: 0, saida: 0, cacheEscrito: 0, cacheLido: 0, ...p });
