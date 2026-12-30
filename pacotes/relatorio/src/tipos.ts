// O que a mão devolve dos arquivos que as CLIs gravam (crates/maos-comum/src/registros.rs):
// horas, pasta, tokens e custo. Nunca o texto de uma conversa. Horas em milissegundos.
export type Fonte = "claude" | "codex" | "agy";

export interface Arquivo {
  fonte: Fonte;
  raiz: string;
  caminho: string;
  tamanho: number;
  mudouEm: number;
}

export interface Falha {
  caminho: string;
  motivo: string;
}

export interface Soma {
  respostas: number;
  entrada: number;
  saida: number;
  cacheEscrito: number;
  cacheLido: number;
}

export type Trecho = [inicio: number, fim: number];

export interface SessaoLida {
  id: string;
  pasta: string;
  trechos: Trecho[];
  modelos: Record<string, Soma>;
  custoGravado: number | null;
  ultima: string | null;
}

export interface Leitura extends Arquivo {
  lido: number;
  cabeca: string;
  sessoes: SessaoLida[];
}

export interface Janela {
  usado: number;
  renovaEm: number | null;
}

export interface Limites {
  lidoEm: number;
  login: string | null;
  cincoHoras: Janela | null;
  semana: Janela | null;
}

export interface UsoDaConta {
  pasta: string;
  /** Uma marca do login, só para comparar. Não vai para a tela. */
  login: string | null;
  limites: Limites | null;
  ilegivel: boolean;
}

export interface Uso {
  claude: UsoDaConta[];
  codex: Limites | null;
}

/** A mão que lê. `contas` são as pastas das outras contas do Claude. */
export interface MaoDosRegistros {
  listar(contas: string[], desde: number): Promise<{ arquivos: Arquivo[]; falhas: Falha[] }>;
  ler(contas: string[], arquivos: (Arquivo & { antes: Leitura | null })[]): Promise<{ leituras: Leitura[]; falhas: Falha[] }>;
  uso(contas: string[]): Promise<Uso>;
}
