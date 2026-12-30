// Quanto o mesmo uso custaria pela API da Anthropic, em dólares por milhão de tokens.
// A tabela é a do Tenancy para Mac (AgentesCore/UsoDasContas.swift), com o dia em que foi
// lida; quem mudar lá muda aqui. Modelo fora dela fica sem preço, nunca com um palpite.
import type { Soma } from "./tipos";

export interface Preco {
  entrada: number;
  saida: number;
  /** 1,25 vez a entrada (o cache de 5 minutos). */
  cacheEscrito: number;
  cacheLido: number;
}

export const TABELA: Record<string, Preco> = {
  "claude-opus-5-6": { entrada: 4, saida: 20, cacheEscrito: 5, cacheLido: 0.2 },
  "claude-opus-5-5": { entrada: 4, saida: 20, cacheEscrito: 5, cacheLido: 0.2 },
  "claude-opus-5": { entrada: 5, saida: 25, cacheEscrito: 6.25, cacheLido: 0.5 },
  "claude-sonnet-5-6": { entrada: 2, saida: 10, cacheEscrito: 2.5, cacheLido: 0.1 },
  "claude-sonnet-5-5": { entrada: 2, saida: 10, cacheEscrito: 2.5, cacheLido: 0.1 },
  "claude-sonnet-5": { entrada: 2, saida: 10, cacheEscrito: 2.5, cacheLido: 0.2 },
  "claude-haiku-5-5": { entrada: 0.1, saida: 0.5, cacheEscrito: 0.125, cacheLido: 0.01 },
  "claude-fable-5-2": { entrada: 8, saida: 40, cacheEscrito: 10, cacheLido: 0.2 },
};

export const TABELA_LIDA_EM = "25/11/2026, com o Opus 5.6 e o Sonnet 5.6 lidos em 25/12/2026";

/**
 * O nome pode trazer a data da versão (`-20261201`) e o tamanho do contexto (`[1m]`).
 * Qualquer outro final é outro modelo: um `claude-opus-5-9` não herda o preço do Opus 5.
 */
export function precoDe(modelo: string): Preco | null {
  const nome = modelo.replace(/\[[^\]]*\]$/, "").replace(/-\d{8}$/, "");
  return Object.hasOwn(TABELA, nome) ? TABELA[nome] : null;
}

export function custoDaSoma(s: Soma, p: Preco): number {
  return (s.entrada * p.entrada + s.saida * p.saida + s.cacheEscrito * p.cacheEscrito + s.cacheLido * p.cacheLido) / 1_000_000;
}
