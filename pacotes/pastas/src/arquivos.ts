// As mãos de arquivo do núcleo: o app passa as de verdade, os testes passam as da memória.
export interface Entrada {
  nome: string;
  pasta: boolean;
}

/**
 * A mão responde já (na memória) ou depois (a de verdade fala com o host): quem
 * usa sempre espera com `await`.
 */
type Talvez<T> = T | Promise<T>;

export interface Arquivos {
  /** As entradas diretas de uma pasta; pasta que não existe dá lista vazia. */
  listar(pasta: string): Talvez<Entrada[]>;
  /** Arquivo ou pasta existe. */
  existe(caminho: string): Talvez<boolean>;
  /** O caminho com os atalhos resolvidos, para comparar pastas; nunca para decidir o que ler ou gravar. */
  caminhoReal(caminho: string): Talvez<string>;
  // Tudo o que lê ou muda leva a raiz autorizada (as notas, a pasta da sessão), e
  // falha com `ForaDaRaiz` quando um atalho leva para fora dela. Conferir e fazer é
  // um pedido só, na mão: conferir aqui e fazer depois deixaria trocar o atalho no meio.
  /** O texto do arquivo, ou null quando ele não existe. */
  lerDentro(raiz: string, caminho: string): Talvez<string | null>;
  /** Troca o arquivo só se o texto dele ainda é `antes` (null: ele não existe). Devolve se trocou. */
  trocarDentro(raiz: string, caminho: string, antes: string | null, depois: string): Talvez<boolean>;
  apagarDentro(raiz: string, caminho: string): Talvez<void>;
  /** Move arquivo ou pasta; cria a pasta de destino; nunca sobrescreve (erro se o destino existe). */
  moverDentro(raiz: string, origem: string, destino: string): Talvez<void>;
}

export interface OpcoesDaMemoria {
  /** Toda chamada a mover falha, para provar o caminho de volta. */
  falhaAoMover?: boolean;
}

/** Um atalho no caminho leva para fora da pasta autorizada. Nada foi lido nem mudado. */
export class ForaDaRaiz extends Error {
  constructor(caminho: string) {
    super(`${caminho.slice(caminho.lastIndexOf("/") + 1)} é um atalho para fora das notas`);
  }
}

/**
 * Muda um arquivo que outro também pode estar mudando: lê, calcula e troca só se
 * ninguém gravou no meio; senão, começa de novo do texto novo. `mudar` devolve o
 * texto inteiro, ou null para não mexer. Devolve se mudou.
 */
export async function alterarDentro(arquivos: Arquivos, raiz: string, caminho: string, mudar: (texto: string | null) => string | null): Promise<boolean> {
  for (let vez = 0; vez < 50; vez++) {
    const antes = await arquivos.lerDentro(raiz, caminho);
    const depois = mudar(antes);
    if (depois === null) return false;
    if (await arquivos.trocarDentro(raiz, caminho, antes, depois)) return true;
  }
  throw new Error("outro programa não para de gravar neste arquivo");
}

/** Apaga o arquivo só se ele ainda tem este texto: esvazia por troca, e só o vazio que é nosso se apaga. */
export async function apagarSeAinda(arquivos: Arquivos, raiz: string, caminho: string, texto: string): Promise<boolean> {
  if (!(await arquivos.trocarDentro(raiz, caminho, texto, ""))) return false;
  if ((await arquivos.lerDentro(raiz, caminho)) === "") await arquivos.apagarDentro(raiz, caminho);
  return true;
}

/**
 * Arquivos na memória para os testes. Chave terminada em "/" é pasta vazia; `links` leva o
 * caminho do atalho ao caminho real. `ler`, `gravar`, `apagar` e `mover` são só do teste,
 * para montar e olhar a cena: o app só vê `Arquivos`.
 */
export class ArquivosNaMemoria implements Arquivos {
  private arquivos = new Map<string, string>();
  private pastasVazias = new Set<string>();

  constructor(
    inicial: Record<string, string> = {},
    private links: Record<string, string> = {},
    private opcoes: OpcoesDaMemoria = {},
  ) {
    for (const [caminho, texto] of Object.entries(inicial)) {
      if (caminho.endsWith("/")) this.pastasVazias.add(caminho.slice(0, -1));
      else this.arquivos.set(caminho, texto);
    }
  }

  todos(): Record<string, string> {
    return Object.fromEntries(this.arquivos);
  }

  listar(pasta: string): Entrada[] {
    const prefixo = pasta.replace(/\/+$/, "") + "/";
    const vistos = new Map<string, boolean>();
    for (const caminho of [...this.arquivos.keys(), ...[...this.pastasVazias].map((p) => p + "/")]) {
      if (!caminho.startsWith(prefixo)) continue;
      const resto = caminho.slice(prefixo.length);
      const barra = resto.indexOf("/");
      if (barra === 0 || resto === "") continue;
      const nome = barra < 0 ? resto : resto.slice(0, barra);
      vistos.set(nome, (vistos.get(nome) ?? false) || barra > 0);
    }
    return [...vistos].map(([nome, ehPasta]) => ({ nome, pasta: ehPasta }));
  }

  ler(caminho: string): string | null {
    return this.arquivos.get(this.caminhoReal(caminho)) ?? null;
  }

  existe(caminho: string): boolean {
    if (caminho in this.links) return true;
    caminho = this.caminhoReal(caminho);
    if (this.arquivos.has(caminho) || this.pastasVazias.has(caminho)) return true;
    const prefixo = caminho + "/";
    for (const c of this.arquivos.keys()) if (c.startsWith(prefixo)) return true;
    for (const p of this.pastasVazias) if (p.startsWith(prefixo)) return true;
    return false;
  }

  gravar(caminho: string, texto: string): void {
    this.arquivos.set(caminho, texto);
  }

  apagar(caminho: string): void {
    this.arquivos.delete(caminho);
  }

  mover(origem: string, destino: string): void {
    if (this.opcoes.falhaAoMover) throw new Error("mover falhou");
    if (!this.existe(origem)) throw new Error(`não existe: ${origem}`);
    if (this.existe(destino)) throw new Error(`já existe: ${destino}`);
    const trocar = (c: string) => (c === origem ? destino : c.startsWith(origem + "/") ? destino + c.slice(origem.length) : null);
    for (const [c, texto] of [...this.arquivos]) {
      const novo = trocar(c);
      if (novo !== null) {
        this.arquivos.delete(c);
        this.arquivos.set(novo, texto);
      }
    }
    for (const p of [...this.pastasVazias]) {
      const novo = trocar(p);
      if (novo !== null) {
        this.pastasVazias.delete(p);
        this.pastasVazias.add(novo);
      }
    }
  }

  private dentro(raiz: string, caminho: string): string {
    const real = this.caminhoReal(caminho);
    if (!real.startsWith(this.caminhoReal(raiz).replace(/\/+$/, "") + "/")) throw new ForaDaRaiz(caminho);
    return real;
  }

  /** O lugar de um nome: os atalhos valem até a pasta dele; o próprio nome fica. */
  private lugarDentro(raiz: string, caminho: string): string {
    const barra = caminho.lastIndexOf("/");
    const pai = caminho.slice(0, barra);
    return (pai === raiz ? this.caminhoReal(pai) : this.dentro(raiz, pai)) + caminho.slice(barra);
  }

  lerDentro(raiz: string, caminho: string): string | null {
    return this.existe(caminho) ? this.ler(this.dentro(raiz, caminho)) : null;
  }

  trocarDentro(raiz: string, caminho: string, antes: string | null, depois: string): boolean {
    const real = this.dentro(raiz, caminho);
    if (this.ler(real) !== antes) return false;
    this.gravar(real, depois);
    return true;
  }

  apagarDentro(raiz: string, caminho: string): void {
    this.apagar(this.lugarDentro(raiz, caminho));
  }

  moverDentro(raiz: string, origem: string, destino: string): void {
    this.mover(this.lugarDentro(raiz, origem), this.lugarDentro(raiz, destino));
  }

  caminhoReal(caminho: string): string {
    for (const [atalho, real] of Object.entries(this.links)) {
      if (caminho === atalho || caminho.startsWith(atalho + "/")) return real + caminho.slice(atalho.length);
    }
    return caminho;
  }
}
