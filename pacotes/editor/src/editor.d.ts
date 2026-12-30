/** O que o editor avisa ao app. */
export type Aviso =
  /** A primeira tecla depois do último texto enviado. */
  | { tipo: "mexeu" }
  | { tipo: "mudou"; texto: string }
  /** Há tecla ainda não enviada: é hora de copiar o rascunho. */
  | { tipo: "rascunho" }
  /** Clicaram num [[link]]. */
  | { tipo: "link"; alvo: string }
  /** Clicaram num link de Markdown. O endereço vem cru da nota: quem confere é o app. */
  | { tipo: "url"; href: string }
  | { tipo: "criar"; nome: string }
  | { tipo: "pedirVisao"; chave: string; parametros: string }
  | { tipo: "visao"; chave: string; acao: string; item: string | null }
  | { tipo: "menu"; chave: string; item: string; x: number; y: number }
  | { tipo: "erro"; texto: string };

export interface NotaParaOLink {
  nome: string;
  caminho: string;
  pasta?: string;
  apelidos?: string[];
}

export interface AcaoDaVisao {
  id: string;
  rotulo: string;
  principal?: boolean;
}

export interface ItemDaVisao {
  id: string;
  titulo: string;
  meta?: string;
  estado?: string;
  tom?: string;
  cartao?: boolean;
  /** Tarefa restrita: o cadeado aparece no lugar reservado da linha. */
  restrita?: boolean;
  acoes?: AcaoDaVisao[];
}

export interface ModeloDaVisao {
  estado: "carregando" | "conteudo" | "vazio" | "erro" | "offline" | "semPermissao" | "desatualizado";
  titulo?: string;
  fonte?: string;
  atualizado?: string;
  recado?: string;
  acaoDoEstado?: AcaoDaVisao;
  numeros?: { valor: string; rotulo: string }[];
  grupos?: { titulo: string; itens: ItemDaVisao[] }[];
  acoes?: AcaoDaVisao[];
  rodape?: string;
}

export interface Editor {
  readonly elemento: HTMLElement;
  mostrarEm(casa: HTMLElement): void;
  ia(quem: { nome?: string; noComeco?: string }): void;
  abrir(texto: string, soLeitura?: boolean): void;
  trocar(texto: string): void;
  soLeitura(sim: boolean): void;
  notas(lista: NotaParaOLink[]): void;
  visoes(pares: [string, ModeloDaVisao | null][]): void;
  texto(): string;
  focar(): void;
  irPara(linha: number): void;
  medir(n: number): Promise<{ p50: number; p95: number; max: number }>;
  fechar(): void;
}

export const PAUSA_MS: number;
export const NO_MAXIMO_MS: number;
export const RASCUNHO_MS: number;
export const DICA_DO_CADEADO: string;
export function desenharVisao(chave: string, modelo: ModeloDaVisao | null): HTMLElement;
export function criarEditor(ouvir: (aviso: Aviso) => void): Editor;
