// O RASCUNHO: a cópia do que a pessoa digitou e ainda não está na nota, para o texto voltar se o
// app cair. Mora na pasta de dados do app, nunca nas notas. Existe só enquanto há o que gravar.
//
// O arquivo é um diário: a primeira linha diz de que nota ele é e como ela estava no disco; cada
// linha seguinte é o trecho que mudou. Quem grava, confere cada linha e guarda é a mão.
import { paraOEditor } from "./texto";

/** Um rascunho como a mão o leu. */
export interface RascunhoLido {
  id: string;
  linhas: string[];
  /** false: uma linha do meio não se leu, e o que vem depois dela não vale. */
  inteiro: boolean;
}

export interface MaoDosRascunhos {
  /** Os rascunhos que outra abertura do app deixou. Os de um app que ainda está aberto não entram. */
  ler(): Promise<RascunhoLido[]>;
  /** O arquivo inteiro, de uma vez: ou o de antes, ou o novo. */
  comecar(id: string, linhas: string[]): Promise<void>;
  /** Mais uma linha no fim. */
  somar(id: string, linha: string): Promise<void>;
  apagar(id: string): Promise<void>;
  /** Tira do caminho o que não se lê, sem apagar. Devolve o nome com que ficou guardado. */
  separar(id: string): Promise<string>;
}

/** O que o rascunho usa de fora do núcleo. */
export interface MeiosDoRascunho {
  mao: MaoDosRascunhos;
  agora(): number;
  /** Um nome que não se repete, só com letras minúsculas e algarismos. */
  nomeNovo(): string;
  esperar(ms: number): Promise<void>;
}

/** De que nota é, e como ela estava no disco quando a pessoa começou a digitar. */
export interface DaNota {
  raiz: string;
  caminho: string;
  /** A nota ainda não existia no disco. */
  nova: boolean;
  /** O arquivo byte por byte, com o fim de linha dele; na nota nova, o texto com que ela abriu. */
  base: string;
}

type Trecho = [de: number, ate: number, novo: string];

const FOLEGO = 4096;
const LINHAS_ATE_RECOMECAR = 500;
const LETRAS_ATE_RECOMECAR = 1_000_000;

/** O trecho que separa dois textos, ou null. Compara aos blocos: nota grande não pesa na digitação. */
export function trechoQueMudou(antes: string, depois: string): Trecho | null {
  if (antes === depois) return null;
  const menor = Math.min(antes.length, depois.length);
  let a = 0;
  while (a + FOLEGO <= menor && antes.slice(a, a + FOLEGO) === depois.slice(a, a + FOLEGO)) a += FOLEGO;
  while (a < menor && antes.charCodeAt(a) === depois.charCodeAt(a)) a++;
  const sobra = menor - a;
  const doFim = (t: string, b: number) => t.slice(t.length - b - FOLEGO, t.length - b);
  let b = 0;
  while (b + FOLEGO <= sobra && doFim(antes, b) === doFim(depois, b)) b += FOLEGO;
  while (b < sobra && antes.charCodeAt(antes.length - 1 - b) === depois.charCodeAt(depois.length - 1 - b)) b++;
  return [a, antes.length - b, depois.slice(a, depois.length - b)];
}

const aplicar = (texto: string, [de, ate, novo]: Trecho): string => texto.slice(0, de) + novo + texto.slice(ate);

/** O arquivo inteiro de um rascunho: a nota como estava no disco, e o trecho que mudou. */
export function linhasDoRascunho(nota: DaNota, noDisco: string, texto: string, quando: number): string[] {
  const { raiz, caminho, nova, base } = nota;
  const trecho = trechoQueMudou(noDisco, texto);
  return [JSON.stringify({ v: 1, raiz, caminho, nova, quando, base }), ...(trecho ? [JSON.stringify([...trecho, quando])] : [])];
}

/** Um rascunho pronto para a pessoa decidir. */
export interface Rascunho extends DaNota {
  id: string;
  texto: string;
  quando: number;
  /** A nota já teve este texto do editor: o do começo, ou um que o app gravou antes de cair. */
  passouPor(texto: string): boolean;
}

/** Refaz o texto do diário. null: nem a primeira linha se lê. */
export function lerRascunho(lido: RascunhoLido): Rascunho | null {
  try {
    const c = JSON.parse(lido.linhas[0]) as Partial<DaNota> & { v?: number; quando?: number };
    if (c.v !== 1 || typeof c.raiz !== "string" || typeof c.caminho !== "string" || typeof c.base !== "string" || typeof c.quando !== "number") return null;
    const { raiz, caminho, base } = c;
    const comeco = paraOEditor(base);
    let texto = comeco;
    let quando = c.quando;
    const trechos: Trecho[] = [];
    for (const l of lido.linhas.slice(1)) {
      const [de, ate, novo, q] = JSON.parse(l) as [...Trecho, number];
      trechos.push([de, ate, novo]);
      texto = aplicar(texto, [de, ate, novo]);
      quando = q;
    }
    const passouPor = (outro: string): boolean => {
      let t = comeco;
      return t === outro || trechos.some((x) => (t = aplicar(t, x)) === outro);
    };
    return { id: lido.id, raiz, caminho, nova: c.nova === true, base, texto, quando, passouPor };
  } catch {
    return null;
  }
}

/** A cópia de uma nota. As escritas vão em fila, uma por vez; a que falha recomeça inteira na próxima. */
export class Copia {
  /** A última escrita não foi ao disco. */
  falhou = false;
  /** Chamada quando a fila esvazia (`mudou` false) e quando `falhou` muda. */
  aoAndar: (mudou: boolean) => void = () => {};
  private id: string;
  private de: DaNota | null = null;
  private texto = "";
  private linhas = 0;
  private letras = 0;
  private fila: Promise<void> = Promise.resolve();
  private naFila = 0;
  /** Sobe a cada arquivo novo ou apagado: a falha de um não derruba o seguinte. */
  private vez = 0;
  /** O arquivo pode ter ficado pela metade: só um inteiro vale agora. */
  private quebrada = false;

  constructor(
    private meios: MeiosDoRascunho,
    lido?: Rascunho,
  ) {
    this.id = lido?.id ?? meios.nomeNovo();
    if (!lido) return;
    this.de = lido;
    this.texto = lido.texto;
    // O fim dele pode estar cortado: a próxima escrita refaz o arquivo, nunca emenda.
    this.linhas = LINHAS_ATE_RECOMECAR;
  }

  get ocupada(): boolean {
    return this.naFila > 0;
  }
  /** Há um arquivo, ou vai haver quando a fila andar. */
  get existe(): boolean {
    return this.de !== null;
  }

  private por(f: () => Promise<void>): Promise<void> {
    const vez = this.vez;
    this.naFila++;
    this.fila = this.fila.then(f).then(
      () => this.andou(false),
      () => {
        this.quebrada = true;
        if (vez === this.vez) this.de = null;
        this.andou(true);
      },
    );
    return this.fila;
  }
  private andou(falhou: boolean): void {
    this.naFila--;
    const mudou = this.falhou !== falhou;
    this.falhou = falhou;
    if (mudou || this.naFila === 0) this.aoAndar(mudou);
  }

  /**
   * Põe no disco o texto de agora, que no começo era `noDisco`. A promessa acaba quando ele está
   * lá, ou quando não deu.
   */
  guardar(nota: DaNota, noDisco: string, texto: string): Promise<void> {
    const d = this.de;
    const mesma = d && d.raiz === nota.raiz && d.caminho === nota.caminho && d.nova === nota.nova && d.base === nota.base;
    if (mesma && this.linhas < LINHAS_ATE_RECOMECAR && this.letras < LETRAS_ATE_RECOMECAR) {
      const trecho = trechoQueMudou(this.texto, texto);
      if (!trecho) return this.fila;
      const linha = JSON.stringify([...trecho, this.meios.agora()]);
      this.texto = texto;
      this.linhas++;
      this.letras += linha.length;
      return this.por(async () => {
        if (this.quebrada) throw new Error("a linha de antes não foi");
        await this.meios.mao.somar(this.id, linha);
      });
    }
    const { raiz, caminho, nova, base } = nota;
    const linhas = linhasDoRascunho(nota, noDisco, texto, this.meios.agora());
    this.vez++;
    this.de = { raiz, caminho, nova, base };
    this.texto = texto;
    this.linhas = linhas.length;
    this.letras = 0;
    return this.por(async () => {
      await this.meios.mao.comecar(this.id, linhas);
      this.quebrada = false;
    });
  }

  apagar(): Promise<void> {
    if (!this.de && !this.falhou) return this.fila;
    this.vez++;
    this.de = null;
    return this.por(() => this.meios.mao.apagar(this.id));
  }

  /** Espera a fila, até um limite: disco parado não segura quem grava a nota. */
  assentar(ateMs: number): Promise<void> {
    return this.ocupada ? Promise.race([this.fila, this.meios.esperar(ateMs)]) : Promise.resolve();
  }
}

/** Os rascunhos na memória, para o ensaio e os testes. `linhas` é o "disco". */
export function rascunhosNaMemoria(linhas: Map<string, string[]> = new Map()): MaoDosRascunhos & { linhas: Map<string, string[]>; separados: string[] } {
  const separados: string[] = [];
  return {
    linhas,
    separados,
    ler: async () => [...linhas].map(([id, l]) => ({ id, linhas: [...l], inteiro: true })),
    comecar: async (id, l) => void linhas.set(id, [...l]),
    async somar(id, linha) {
      const l = linhas.get(id);
      if (!l) throw new Error("não existe");
      l.push(linha);
    },
    apagar: async (id) => void linhas.delete(id),
    async separar(id) {
      linhas.delete(id);
      separados.push(id);
      return `ilegivel-${separados.length}.txt`;
    },
  };
}
