// A mão do host: tudo o que a tela pede fora dela (terminal, processos, git,
// cofre, arquivos e as CLIs). A de verdade está em `host.ts` (dentro do app ou
// pelo ajudante); a de ensaio, com dados fictícios, é a do CI.
import type { MaoDaAtualizacao } from "@novasce/atualizar";
import type { MaoDasNotas, MaoDosRascunhos } from "@novasce/notas";
import type { Arquivos, RespostaDaAjuda } from "@novasce/pastas";
import type { MaoDosRegistros } from "@novasce/relatorio";
import type { Processo, Sinal } from "@novasce/sessoes";
import type { CofreDaSessao, Http } from "@novasce/tenancy";

export interface PedidoDeTerminal {
  /** O programa e os argumentos, já montados (por exemplo `$SHELL -l -c "exec claude"`). */
  programa: string;
  args: string[];
  pasta: string;
  /** O que entra no ambiente, além do que o host já tem. */
  ambiente: Record<string, string>;
  /** Nomes (ou prefixos terminados em `*`) que saem do ambiente. */
  tirar: string[];
  colunas: number;
  linhas: number;
}

export interface TerminalAberto {
  id: string;
  /** O processo que a mão subiu, com o início, para nunca sinalizar um pid reaproveitado. */
  pid: number;
  inicio: string;
}

export interface MaoDeTerminal {
  abrir(p: PedidoDeTerminal): Promise<TerminalAberto>;
  escrever(id: string, dados: string): Promise<void>;
  redimensionar(id: string, colunas: number, linhas: number): Promise<void>;
  /** O fluxo de saída. Devolve a função que desliga. */
  aoReceber(id: string, f: (dados: string) => void | Promise<void>): () => void;
  /** A saída do processo, com o código. Devolve a função que desliga. */
  aoSair(id: string, f: (codigo: number) => void): () => void;
}

export interface MaoDeProcessosDoHost {
  /** A tabela do host: pid, ppid, pgid, sid, início, argv, marca e memória. */
  tabela(): Promise<Processo[]>;
  /** Sinal para uma lista de processos; quem tem início diferente (pid reaproveitado) não recebe. */
  sinal(alvos: { pid: number; inicio: string }[], sinal: Sinal): Promise<void>;
  /** Sinal ao grupo inteiro (o líder confere o início). */
  sinalAoGrupo(lider: { pid: number; inicio: string }, sinal: Sinal): Promise<void>;
  /** O pid e o grupo do próprio app, para nunca entrar nos alvos. */
  doApp(): Promise<{ pid: number; pgid: number }>;
}

export interface SaidaDoGit {
  codigo: number;
  saida: string;
  erro: string;
}

export type TrocaDoLogin =
  | { codigo: string; validoAte: string }
  | { falha: "sem-login" | "sessao-vencida" | "sem-rede" | "recusado" };

export interface MaoDoCofre {
  /** Existe o login do OS. Só presença, nunca o valor. */
  temLogin(): Promise<boolean>;
  /**
   * Troca o token do OS por um código de uso único e curto (decisão 8). O token
   * é lido e enviado do lado do host; a tela só recebe o código.
   */
  trocar(): Promise<TrocaDoLogin>;
}

/** O que a conta do app usa: a rede até a API e o cofre da chave de acesso (outra conta, nunca o login do OS). */
export interface MaoDaConta {
  /** O endereço da API, da configuração deste computador; null quando não há um que valha. */
  baseDaApi: string | null;
  /** O endereço do Tenancy web, da mesma configuração; null deixa apagados os botões que levam a ele. */
  baseDoWeb: string | null;
  http: Http;
  cofre: CofreDaSessao;
}

/** O que aprovar de longe guarda neste computador. Só se usa com a chave ligada. */
export interface MaoDeLonge {
  /** Os pedidos que foram ao Tenancy; null quando nunca houve um. */
  ler(): Promise<unknown>;
  /** Volta quando está no disco; falha quando não há disco. */
  gravar(pedidos: unknown): Promise<void>;
  /** A marca de gasto de um pedido, numa operação só: verdadeiro só para quem a pôs. Falha quando não há disco. */
  gastar(chave: string): Promise<boolean>;
  /** O token deste computador, noutra conta do cofre. */
  cofre: CofreDaSessao;
}

export interface MaoDeArquivos {
  home(): string;
  /** O brain da pessoa (a herança do OS diz onde). */
  brain(): string;
  /** Os repos com `.git` dentro do brain (`repos/`). */
  repos(): Promise<string[]>;
  /** Pastas recentes que a mão conhece; as das sessões quem sabe é a Bancada. */
  recentes(): Promise<string[]>;
  /** As mãos de arquivo do pacote `pastas`, para ler e mover em `continuar/`. */
  arquivos(): Arquivos;
  /** A lista, a busca pelo texto e a leitura em lote das notas. Só leem. */
  notas(): MaoDasNotas;
  /** As pastas dos espaços registrados, que também têm `continuar/`. */
  espacos(): string[];
}

export interface MaoDasClis {
  /** O shell de login da pessoa (`$SHELL`). */
  shell(): string;
  /** `<cli> --version`, com prazo de 5 s. */
  versao(cli: string): Promise<RespostaDaAjuda>;
  /** `<cli> --help`, com prazo de 5 s. */
  ajuda(cli: string): Promise<RespostaDaAjuda>;
}

/** Um item da conta de sempre que a pasta de outra conta usa por atalho. `proprio`: ela tem o dela, e nada mudou. */
export interface ItemDaConta {
  nome: string;
  estado: "certo" | "criado" | "proprio" | { falhou: string };
}

export interface MaoDoHost {
  /** Qual mão é: a de ensaio, a de dentro do app ou a do ajudante no sistema. */
  readonly tipo: "ensaio" | "ajudante" | "direta";
  readonly sistema: "linux" | "windows";
  terminal: MaoDeTerminal;
  processos: MaoDeProcessosDoHost;
  /**
   * Encerra a árvore de cada terminal pelo sistema e devolve, por terminal,
   * quantos processos sobraram. Só no Windows, que não tem sinal; sem ela valem os sinais (CP-PRC).
   */
  encerrarPeloSistema?(ids: string[]): Promise<Record<string, number>>;
  git(pasta: string, args: string[]): Promise<SaidaDoGit>;
  cofre: MaoDoCofre;
  conta: MaoDaConta;
  longe: MaoDeLonge;
  /** A versão nova do app: saber, baixar, conferir a origem e trocar. */
  atualizacao: MaoDaAtualizacao;
  arquivos: MaoDeArquivos;
  /** A cópia do que ainda não foi às notas, na pasta de dados do app. */
  rascunhos: MaoDosRascunhos;
  cli: MaoDasClis;
  /** Cria a pasta de uma conta do Claude (relativa à casa) e liga o que falta. Nunca lê nem copia o login. */
  prepararConta(pasta: string): Promise<ItemDaConta[]>;
  /** O que as CLIs já gravaram: horas, pasta, tokens e limite. Nunca o texto de uma conversa. */
  registros: MaoDosRegistros;
  /** A base do Tenancy web, herdada do OS (o mesmo endereço do Começar); null no ensaio. */
  baseDoWeb(): string | null;
  /** Abre um endereço no navegador do sistema (o PR, um link de fora). */
  abrirNoNavegador(url: string): Promise<void>;
  /** Mostra uma pasta de dentro da raiz no gerenciador de arquivos do sistema. */
  abrirPasta(raiz: string, caminho: string): Promise<void>;
  /** Põe o texto na área de transferência. */
  copiar(texto: string): Promise<void>;
  /** Fecha o app, depois que a pessoa disse "Encerrar e sair". */
  sair(): Promise<void>;
}
