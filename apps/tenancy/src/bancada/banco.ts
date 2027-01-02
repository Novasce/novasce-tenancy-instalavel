// O banco das sessões, com as colunas do Mac (id, nome, pasta, programa,
// criada_em, ultima_vez, ordem, nome_manual). Na memória para o ensaio e os
// testes; o do app, em SQLite, está em `banco-do-app.ts`.
import type { SessaoDaBancada } from "./bancada";
import type { ContaDoClaude } from "./contas";
import type { EscolhaDoModelo } from "./modelo";

export interface LinhaDoBanco {
  id: string;
  nome: string;
  nomeManual: boolean;
  pasta: string;
  programa: SessaoDaBancada["programa"];
  criadaEm: number;
  ultimaVez: number;
  ordem: number;
  worktree?: SessaoDaBancada["worktree"];
  conta?: ContaDoClaude;
  escolha?: EscolhaDoModelo;
  origem?: string;
  paraContinuarAntes?: string[];
  antes?: SessaoDaBancada["antes"];
  grupo?: string;
  aberta?: true;
  perguntaAntes?: true;
}

export interface BancoDeSessoes {
  ler(): LinhaDoBanco[];
  gravar(sessoes: SessaoDaBancada[]): void;
  /** Espera o que falta ir para o disco, antes de sair; falha quando não foi. */
  despejar?(): Promise<void>;
}

/**
 * O que vai para o disco. O comando livre fica de fora: a pessoa pode ter
 * escrito uma chave nele, e o banco é texto puro.
 */
export function linhaDe(s: SessaoDaBancada): LinhaDoBanco {
  const { id, nome, nomeManual, pasta, programa, criadaEm, ultimaVez, ordem, worktree, conta, escolha, origem, paraContinuarAntes, antes, grupo } = s;
  return { id, nome, nomeManual, pasta, programa, criadaEm, ultimaVez, ordem, worktree, conta, escolha, origem, paraContinuarAntes, antes, grupo, ...(s.perguntaAntes ? { perguntaAntes: true } : {}) };
}

/** A linha com a marca de quem está aberta; sem a marca, a linha é a de sempre. */
export function linhaNoDisco(s: SessaoDaBancada): LinhaDoBanco {
  return s.aberta ? { ...linhaDe(s), aberta: true } : linhaDe(s);
}

export function bancoNaMemoria(inicial: LinhaDoBanco[] = []): BancoDeSessoes & { linhas: LinhaDoBanco[] } {
  const b = {
    linhas: [...inicial],
    ler: () => b.linhas.map((l) => ({ ...l })),
    gravar: (sessoes: SessaoDaBancada[]) => {
      b.linhas = sessoes.map(linhaNoDisco);
    },
  };
  return b;
}
