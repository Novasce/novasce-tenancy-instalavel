// Os grupos de sessões na tela: a lista de `_meta/grupos.md` do brain, lida ao
// abrir e quando a janela volta à frente, e mudada só por um gesto da pessoa. A
// sessão guarda o nome do grupo; o arquivo guarda o que o grupo é.
import {
  ARQUIVO_DA_ORDEM,
  ARQUIVO_DOS_GRUPOS,
  conferirTexto,
  corDoGrupo,
  criarGrupo,
  desfazerGravacoes,
  grupoDoRepo,
  juntarGrupos,
  lerGrupos,
  mudarGrupos,
  nomesDosGrupos,
  proporGrupos,
  renomearGrupo,
  textoDosGrupos,
  type Gravacao,
  type ListaDeGrupos,
} from "@novasce/pastas";
import type { Bancada } from "./bancada";

export type EstadoDosGrupos = "lendo" | "sem-lista" | "pronta" | "ilegivel";

export interface AvisoDosGrupos {
  texto: string;
  erro: boolean;
  /** Dá para voltar atrás no que o aviso conta. */
  desfaz: boolean;
}

const porque = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class Grupos {
  lista: ListaDeGrupos | null = null;
  estado: EstadoDosGrupos = "lendo";
  aviso: AvisoDosGrupos | null = null;
  private ultima: { gravacoes: Gravacao[]; sessoes: string[]; de: string; para: string } | null = null;
  private ouvintes = new Set<() => void>();

  constructor(private bancada: Bancada) {}

  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => void this.ouvintes.delete(f);
  };

  private avisar(aviso: AvisoDosGrupos | null = this.aviso): void {
    this.aviso = aviso;
    for (const f of this.ouvintes) f();
  }

  private get brain(): string {
    return this.bancada.mao.arquivos.brain();
  }
  private get arquivos() {
    return this.bancada.mao.arquivos.arquivos();
  }
  private get caminho(): string {
    return `${this.brain}/${ARQUIVO_DOS_GRUPOS}`;
  }

  nomes(): string[] {
    return this.lista ? nomesDosGrupos(this.lista) : [];
  }

  cor(nome: string): string | null {
    const g = this.lista?.grupos.find((x) => x.nome === nome);
    return g ? corDoGrupo(g) : null;
  }

  /** O grupo que as regras dizem para a pasta, quando ela é um repositório do brain. */
  sugerido(pasta: string, repos: string[]): string | null {
    const repo = repos.find((r) => pasta === r || pasta.startsWith(`${r}/`));
    const nome = repo && this.lista ? grupoDoRepo(this.lista, repo.slice(repo.lastIndexOf("/") + 1)) : null;
    return nome && this.nomes().includes(nome) ? nome : null;
  }

  /** Lê de novo. Arquivo no meio de uma gravação não apaga da tela a lista que já se leu. */
  ler = async (): Promise<void> => {
    try {
      const texto = await this.arquivos.lerDentro(this.brain, this.caminho);
      const lida = texto === null ? null : lerGrupos(texto);
      if (lida && !lida.grupos.length) throw new Error("a lista está sem nenhum grupo");
      this.lista = lida;
      this.estado = lida ? "pronta" : "sem-lista";
      // O erro de leitura passou; o que conta uma mudança fica até a próxima.
      this.avisar(this.aviso?.erro ? null : this.aviso);
    } catch (e) {
      if (!this.lista) this.estado = "ilegivel";
      this.avisar({ texto: `Não li os grupos: ${porque(e)}.`, erro: true, desfaz: false });
    }
  };

  /** Uma mudança da pessoa. `nomes` diz que um grupo virou outro: as sessões e a ordem vão junto. */
  async mudar(frase: string, f: (l: ListaDeGrupos) => ListaDeGrupos, nomes?: { de: string; em: string }): Promise<boolean> {
    try {
      const raizes = [...new Set([this.brain, ...this.bancada.mao.arquivos.espacos()])];
      const gravacoes = await mudarGrupos(this.arquivos, this.brain, f, nomes && { ...nomes, raizes });
      if (!gravacoes.length) {
        await this.ler();
        this.avisar({ texto: "Nada mudou: o nome já existe, ou o grupo saiu da lista.", erro: true, desfaz: false });
        return false;
      }
      const sessoes = nomes ? this.bancada.trocarGrupo(nomes.de, nomes.em) : [];
      this.ultima = { gravacoes, sessoes, de: nomes?.de ?? "", para: nomes?.em ?? "" };
      await this.ler();
      this.avisar({ texto: frase, erro: false, desfaz: true });
      return true;
    } catch (e) {
      this.avisar({ texto: `Não gravei: ${porque(e)}.`, erro: true, desfaz: false });
      return false;
    }
  }

  criar(nome: string): Promise<boolean> {
    return this.mudar(`${nome.trim()} entrou na lista.`, (l) => criarGrupo(l, nome, "novasce"));
  }

  renomear(de: string, novo: string): Promise<boolean> {
    const em = novo.trim();
    return this.mudar(`${de} agora é ${em}.`, (l) => renomearGrupo(l, de, em), { de, em });
  }

  juntar(de: string, em: string): Promise<boolean> {
    return this.mudar(`${de} se juntou a ${em}.`, (l) => juntarGrupos(l, de, em), { de, em });
  }

  desfazer = async (): Promise<void> => {
    const u = this.ultima;
    if (!u) return;
    this.ultima = null;
    const voltou = await desfazerGravacoes(this.arquivos, u.gravacoes);
    if (voltou) this.bancada.voltarAoGrupo(u.sessoes, u.de, u.para);
    await this.ler();
    this.avisar(voltou ? { texto: "Desfeito.", erro: false, desfaz: false } : { texto: "Não desfiz: outro programa mexeu na lista depois.", erro: true, desfaz: false });
  };

  /** O texto da lista que ainda não existe, com os grupos do ORDEM.txt. Nada se grava aqui. */
  async proposta(): Promise<string> {
    const ordem = await Promise.resolve(this.arquivos.lerDentro(this.brain, `${this.brain}/${ARQUIVO_DA_ORDEM}`)).catch(() => null);
    const hoje = new Date(this.bancada.agora()).toLocaleDateString("pt-BR");
    return textoDosGrupos(proporGrupos(ordem, "", hoje));
  }

  /** A pessoa disse sim ao texto: a lista nasce, se ninguém a criou no meio-tempo. */
  async criarLista(texto: string): Promise<boolean> {
    try {
      const recusa = conferirTexto(texto);
      if (recusa) throw new Error("a lista precisa de um grupo pelo menos, numa linha que começa com ##");
      if (!(await this.arquivos.trocarDentro(this.brain, this.caminho, null, texto.endsWith("\n") ? texto : `${texto}\n`))) throw new Error("a lista já existe");
      this.ultima = null;
      await this.ler();
      this.avisar({ texto: "A lista de grupos nasceu nas suas notas.", erro: false, desfaz: false });
      return true;
    } catch (e) {
      this.avisar({ texto: `Não criei: ${porque(e)}.`, erro: true, desfaz: false });
      return false;
    }
  }
}
