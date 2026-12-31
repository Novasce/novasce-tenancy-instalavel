// As Notas do app: as listas de cada espaço, o que está aberto na árvore, a busca, o caderno
// (quem grava) e o editor. Mora no App: sair da página e voltar não perde nada disso.
import {
  Caderno,
  caminhoDoDia,
  juntar,
  lerObsidian,
  linhasDaArvore,
  mesmoLugar,
  montarArvore,
  nomeDaNota,
  Nomes,
  nomeQueVale,
  pastaDaNota,
  pastaQueVale,
  pastasAte,
  porNome,
  SEM_OBSIDIAN,
  type ConfigDoObsidian,
  type Linha,
  type ListaDeNotas,
  type Mudou,
  type NotaNaLista,
  type Pasta,
  type RaizDasNotas,
} from "@novasce/notas";
import { diaDaCasa, tituloDaNota } from "@novasce/vault";
import type { Aviso, Editor } from "@novasce/editor";
import type { Bancada } from "../bancada/bancada";
import { soDasNotas } from "../mensagens/guarda";
import { motivoDe, type Leitura } from "../pastas/comum";

export const CONFERIR_A_NOTA_MS = 3_000;
export const LETRAS_PARA_O_TEXTO = 3;
const NO_NOME = 30;
const NO_TEXTO = 50;

export interface Espaco {
  raiz: string;
  nome: string;
  pessoal: boolean;
}

export interface DoEspaco {
  lista: ListaDeNotas;
  arvore: Pasta;
  config: ConfigDoObsidian;
  nomes: Nomes;
}

export type LinhaDaTela = { chave: string; raiz: string } & ({ tipo: "espaco"; nome: string; aberta: boolean; total: number | null; aviso: string | null } | Linha);

export interface Achado {
  raiz: string;
  caminho: string;
  linha: number | null;
  /** Onde a nota está, ou o trecho do texto. */
  sobre: string;
}

export interface Achados {
  de: string;
  itens: Achado[];
  /** Há mais do que cabe. */
  mais: boolean;
}

const chaveDe = (raiz: string, pasta: string): string => `${raiz}\n${pasta}`;

export class Notas {
  readonly caderno: Caderno;
  readonly espacos: Espaco[];
  readonly leituras = new Map<string, Leitura<DoEspaco>>();
  readonly abertas = new Set<string>();
  busca = "";
  onde: "nome" | "texto" = "nome";
  /** O que a busca no texto achou; o resultado de antes fica até o novo chegar. */
  noTexto: Achados | null = null;
  /** A linha onde o editor deve parar ao abrir a nota. */
  irPara: number | null = null;
  /** O editor e a nota que ele mostra; nasce na primeira nota aberta. */
  editor: { editor: Editor; mostra: number | null } | null = null;
  /** Quem ouve o editor: a página que está na tela. */
  aoAvisar: (a: Aviso) => void = () => {};
  /** Muda quando alguma lista muda: o editor recebe os nomes de novo. */
  geracao = 0;
  private versao = 0;
  private ouvintes = new Set<() => void>();
  private vez = 0;
  private vezDaBusca = 0;

  constructor(readonly bancada: Bancada) {
    const { arquivos, sistema } = bancada.mao;
    const brain = arquivos.brain();
    this.espacos = [
      { raiz: brain, nome: "Pessoal", pessoal: true },
      ...arquivos.espacos().filter((r) => r !== brain).map((raiz) => ({ raiz, nome: raiz.slice(raiz.lastIndexOf("/") + 1), pessoal: false })),
    ].filter((e) => e.raiz !== "");
    if (brain) this.abertas.add(chaveDe(brain, ""));
    this.caderno = new Caderno(
      { arquivos: arquivos.arquivos(), mao: arquivos.notas(), sistema },
      {
        mao: soDasNotas(bancada.mao.rascunhos),
        agora: () => bancada.agora(),
        nomeNovo: () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join(""),
        esperar: (ms) => new Promise((f) => setTimeout(f, ms)),
      },
    );
    let vista = "";
    this.caderno.ouvir(() => {
      // Uma nota que acabou de nascer entra na lista sem esperar o minuto.
      const e = this.caderno.ver();
      if (e.fase === "aberta" && e.folha.situacao === "gravada") {
        const chave = chaveDe(e.folha.raiz, e.folha.caminho);
        if (chave !== vista && !this.naLista(e.folha.raiz, e.folha.caminho)) void this.reler();
        vista = chave;
      }
      this.avisar();
    });
  }

  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => void this.ouvintes.delete(f);
  };
  ver = (): number => this.versao;
  private avisar(): void {
    this.versao++;
    for (const f of [...this.ouvintes]) f();
  }

  espaco(raiz: string): Espaco {
    return this.espacos.find((e) => e.raiz === raiz) ?? { raiz, nome: raiz.slice(raiz.lastIndexOf("/") + 1), pessoal: false };
  }
  do(raiz: string): DoEspaco | null {
    const l = this.leituras.get(raiz);
    return l?.fase === "pronta" ? l.valor : null;
  }
  private pular = (raiz: string): RaizDasNotas => ({ raiz, pular: this.do(raiz)?.config.ignorar ?? [] });
  private naLista(raiz: string, caminho: string): boolean {
    return this.do(raiz)?.lista.notas.some((n) => n.caminho === caminho) ?? true;
  }

  /** Na abertura do app: o texto que não chegou às notas da outra vez. Devolve o que dizer, ou null. */
  async trazerRascunhos(): Promise<string | null> {
    try {
      const { ilegiveis } = await this.caderno.trazerRascunhos();
      const ha = this.caderno.porRecuperar();
      const frases = [
        ha.length === 1 ? `O Tenancy fechou antes de gravar o que você escreveu em ${nomeDaNota(ha[0].caminho)}. O texto espera por você nas Notas.` : "",
        ha.length > 1 ? `O Tenancy fechou antes de gravar o que você escreveu em ${ha.length} notas. Os textos esperam por você nas Notas.` : "",
        ilegiveis.length ? `Um rascunho não se leu inteiro e ficou guardado na pasta de dados do Tenancy: ${ilegiveis.join(", ")}.` : "",
      ];
      return frases.filter(Boolean).join(" ") || null;
    } catch (e) {
      return `Não consegui ver se há texto por recuperar: ${motivoDe(e)}.`;
    }
  }

  /** Lê as listas de novo. A leitura atrasada não vale; a que falha guarda a lista de antes. */
  async reler(): Promise<void> {
    const minha = ++this.vez;
    const { arquivos } = this.bancada.mao;
    await Promise.all(
      this.espacos.map(async ({ raiz }) => {
        const antes = this.leituras.get(raiz);
        if (!antes) this.leituras.set(raiz, { fase: "carregando" });
        try {
          const config = await lerObsidian(arquivos.arquivos(), raiz);
          const lista = await arquivos.notas().listar(raiz, config.ignorar);
          if (minha !== this.vez) return;
          this.leituras.set(raiz, { fase: "pronta", valor: { lista, config, arvore: montarArvore(lista), nomes: new Nomes(lista.notas) }, falhou: null });
          this.geracao++;
        } catch (e) {
          if (minha !== this.vez) return;
          this.leituras.set(raiz, antes?.fase === "pronta" ? { ...antes, falhou: motivoDe(e) } : { fase: "erro", motivo: motivoDe(e) });
        }
      }),
    );
    if (minha === this.vez) this.avisar();
  }

  linhas(): LinhaDaTela[] {
    return this.espacos.flatMap((e): LinhaDaTela[] => {
      const l = this.leituras.get(e.raiz);
      const aberta = this.abertas.has(chaveDe(e.raiz, ""));
      const aviso = l?.fase === "erro" ? "não abriu" : l?.fase === "pronta" && !l.valor.lista.existe ? (e.pessoal ? "a criar" : "não existe") : null;
      const cabeca: LinhaDaTela = { chave: chaveDe(e.raiz, ""), raiz: e.raiz, tipo: "espaco", nome: e.nome, aberta, total: l?.fase === "pronta" ? l.valor.arvore.total : null, aviso };
      if (!aberta || l?.fase !== "pronta") return [cabeca];
      const daqui = new Set([...this.abertas].filter((c) => c.startsWith(`${e.raiz}\n`)).map((c) => c.slice(e.raiz.length + 1)));
      return [cabeca, ...linhasDaArvore(l.valor.arvore, daqui).map((x) => ({ ...x, raiz: e.raiz, chave: chaveDe(e.raiz, x.caminho) + (x.tipo === "nota" ? "\n" : "") }))];
    });
  }

  alternar(raiz: string, pasta: string, aberta = !this.abertas.has(chaveDe(raiz, pasta))): void {
    if (aberta) this.abertas.add(chaveDe(raiz, pasta));
    else this.abertas.delete(chaveDe(raiz, pasta));
    this.avisar();
  }

  /** Abre as pastas até a nota, para ela aparecer na árvore. */
  mostrarNaArvore(raiz: string, caminho: string): void {
    for (const p of ["", ...pastasAte(caminho)]) this.abertas.add(chaveDe(raiz, p));
    this.avisar();
  }

  procurar(busca: string, onde = this.onde): void {
    this.busca = busca;
    this.onde = onde;
    if (onde === "nome" || busca.trim().length < LETRAS_PARA_O_TEXTO) {
      this.vezDaBusca++;
      this.noTexto = null;
    }
    this.avisar();
  }

  achadosPeloNome(): Achados {
    const por = this.espacos.flatMap((e) => {
      const d = this.do(e.raiz);
      if (!d) return [];
      const r = porNome(d.lista.notas, this.busca, NO_NOME);
      return [{ e, ...r }];
    });
    const itens = por.flatMap(({ e, achadas }) => achadas.map((n: NotaNaLista): Achado => ({ raiz: e.raiz, caminho: n.caminho, linha: null, sobre: this.lugar(e.raiz, n.caminho) })));
    return { de: this.busca, itens: itens.slice(0, NO_NOME), mais: por.reduce((n, p) => n + p.quantas, 0) > NO_NOME };
  }

  /** "Pessoal / Ideias", para dizer onde a nota está. */
  lugar(raiz: string, caminho: string): string {
    return [this.espaco(raiz).nome, ...pastaDaNota(caminho).split("/").filter(Boolean)].join(" / ");
  }

  async procurarNoTexto(): Promise<void> {
    const termo = this.busca.trim();
    if (this.onde !== "texto" || termo.length < LETRAS_PARA_O_TEXTO) return;
    const minha = ++this.vezDaBusca;
    // O que está no editor também se procura.
    await this.caderno.gravar();
    const itens: Achado[] = [];
    let mais = false;
    for (const e of this.espacos) {
      if (itens.length >= NO_TEXTO) break;
      const { raiz, pular } = this.pular(e.raiz);
      const r = await this.bancada.mao.arquivos.notas().buscar(raiz, pular, termo, NO_TEXTO - itens.length);
      if (minha !== this.vezDaBusca) return;
      mais ||= r.cortou;
      itens.push(...r.achadas.map((a) => ({ raiz, caminho: a.caminho, linha: a.linha, sobre: a.trecho })));
    }
    this.noTexto = { de: termo, itens, mais };
    this.avisar();
  }

  async abrir(raiz: string, caminho: string, linha: number | null = null): Promise<void> {
    this.irPara = linha;
    await this.caderno.abrir(raiz, caminho);
    this.avisar();
  }

  /** Para onde um `[[alvo]]` vai: no espaço da nota; do Pessoal, também nos outros. */
  acharAlvo(raiz: string, alvo: string): { raiz: string; caminho: string } | null {
    for (const r of [raiz, ...(this.espaco(raiz).pessoal ? this.espacos.map((e) => e.raiz) : [])]) {
      const caminho = this.do(r)?.nomes.achar(alvo);
      if (caminho) return { raiz: r, caminho };
    }
    return null;
  }

  /** Onde nasce a nota nova: a pasta que o Obsidian já usa, ou a da nota aberta. */
  pastaDaNova(): { raiz: string; pasta: string } {
    const e = this.caderno.ver();
    const raiz = e.fase === "aberta" ? e.folha.raiz : (this.espacos[0]?.raiz ?? "");
    return { raiz, pasta: this.do(raiz)?.config.pastaDaNotaNova ?? (e.fase === "aberta" ? pastaDaNota(e.folha.caminho) : "") };
  }

  /** A pasta como ela está no disco: a mesma, com outra forma de acento, não vira uma segunda. */
  private pastaNoDisco(raiz: string, pasta: string): string {
    const { sistema } = this.bancada.mao;
    const partes = pasta.split("/").filter(Boolean);
    const pastas = new Map((this.do(raiz)?.lista.pastas ?? []).map((p) => [mesmoLugar(p, sistema), p]));
    for (let i = partes.length; i > 0; i--) {
      const achada = pastas.get(mesmoLugar(partes.slice(0, i).join("/"), sistema));
      if (achada) return [achada, ...partes.slice(i)].join("/");
    }
    return pasta;
  }

  /** Abre uma nota nova, ainda só na tela. Devolve a recusa, ou null. */
  criar(raiz: string, nome: string, pasta: string): string | null {
    const { sistema } = this.bancada.mao;
    if (nome.trim() === "") return "Dê um nome à nota.";
    const n = nomeQueVale(nome, sistema);
    if ("recusa" in n) return n.recusa;
    const p = pastaQueVale(pasta, sistema);
    if ("recusa" in p) return p.recusa;
    const caminho = juntar(this.pastaNoDisco(raiz, p.pasta), `${n.nome}.md`);
    const lugar = mesmoLugar(caminho, sistema);
    if (this.do(raiz)?.lista.notas.some((x) => mesmoLugar(x.caminho, sistema) === lugar)) return `Já existe uma nota chamada ${n.nome} nessa pasta.`;
    this.irPara = null;
    this.caderno.nova(raiz, caminho, `# ${n.nome}\n\n`);
    return null;
  }

  /** A nota de hoje: a que existe, ou uma nova na tela, que só vai ao disco com a primeira tecla. */
  async abrirHoje(): Promise<void> {
    const raiz = this.espacos[0]?.raiz;
    if (!raiz) return;
    const agora = new Date(this.bancada.agora()).toISOString();
    const fuso = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const { sistema } = this.bancada.mao;
    const pedido = caminhoDoDia(this.do(raiz)?.config ?? SEM_OBSIDIAN, diaDaCasa(agora, fuso));
    const noDisco = this.do(raiz)?.lista.notas.find((n) => mesmoLugar(n.caminho, sistema) === mesmoLugar(pedido, sistema))?.caminho;
    const caminho = noDisco ?? juntar(this.pastaNoDisco(raiz, pastaDaNota(pedido)), `${nomeDaNota(pedido)}.md`);
    await this.abrir(raiz, caminho);
    const e = this.caderno.ver();
    if (e.fase === "sumiu" && e.raiz === raiz && e.caminho === caminho) this.caderno.nova(raiz, caminho, `${tituloDaNota(agora, fuso)}\n\n`);
  }

  /** Leva a nota aberta para outro nome ou pasta. O Pessoal cita os espaços: os links dele entram. */
  async mudar(para: { nome: string } | { pasta: string }): Promise<Mudou> {
    const e = this.caderno.ver();
    if (e.fase !== "aberta") throw new Error("nenhuma nota aberta");
    const { raiz } = e.folha;
    const vizinhos = this.espacos.filter((x) => x.pessoal && x.raiz !== raiz).map((x) => this.pular(x.raiz));
    const m = await this.caderno.mudar(para, this.pular(raiz), vizinhos);
    await this.reler();
    this.mostrarNaArvore(raiz, m.mudanca.para);
    return m;
  }

  /** O relógio do App: confere a nota que está à vista e tenta de novo o que não gravou. */
  tique(aVista: boolean): void {
    if (aVista || this.caderno.porGravar().length) void this.caderno.conferir();
  }
}
