// A leitura do Quadro: a lista paginada no servidor, as vistas da pessoa e a Review.
// Só GET. Resposta velha nunca pisa na nova: cada pedido confere se ainda é a vez dele.
import { dia, type Fonte, type Ler } from "@novasce/agora";
import { decodificarEnvelope, type Escolha, type Pessoa, type Resultado } from "@novasce/tenancy";
import { lerCartao, lerLista, lerPagina, quantasPaginas, resumido, type Cartao, type Pagina, type Resumido } from "./cartao";
import { bate, limpo, rotaDaLista, type Recorte } from "./recorte";
import { lerBlocos, ROTA_A_ACEITAR, ROTA_DOS_BLOCOS, type Blocos } from "./review";
import { lerVistas, recorteQueAbre, SO_AS_PRONTAS, type Vistas } from "./vistas";

export interface EstadoDoQuadro {
  recorte: Recorte;
  pagina: number;
  lista: Fonte<Pagina>;
  vistas: Vistas;
  aAceitar: Fonte<Cartao[]>;
  blocos: Fonte<Blocos>;
  /** As opções dos filtros. Cliente e etiqueta vêm dos cartões já lidos. */
  time: Resumido[];
  produtos: Resumido[];
  clientes: Resumido[];
  etiquetas: string[];
}

export const POR_LER = { estado: "carregando", valor: null, lidoEm: null } as const;
const NADA: EstadoDoQuadro = { recorte: {}, pagina: 1, lista: POR_LER, vistas: SO_AS_PRONTAS, aAceitar: POR_LER, blocos: POR_LER, time: [], produtos: [], clientes: [], etiquetas: [] };

export const json = (corpo: string): unknown => {
  try {
    return JSON.parse(corpo);
  } catch {
    return null;
  }
};
export const dados = (corpo: string): unknown => {
  try {
    return decodificarEnvelope<unknown>(corpo);
  } catch {
    return null;
  }
};

/** A fonte depois de uma resposta. A falha guarda o que já estava lido; perder o acesso, não. */
export function depois<T>(antes: Fonte<T>, r: Resultado, ler: (corpo: string) => T | null, agora: number): Fonte<T> {
  if (r.tipo === "ok") {
    const valor = ler(r.corpo);
    return valor === null ? { ...antes, estado: "erro" } : { estado: "ok", valor, lidoEm: agora };
  }
  if (r.tipo === "sem-acesso" || (r.tipo === "http" && r.status === 404)) return { estado: "sem-acesso", valor: null, lidoEm: null };
  return { ...antes, estado: r.tipo === "rede" ? "rede" : "erro" };
}

export class LeituraDoQuadro {
  private estado: EstadoDoQuadro = NADA;
  private eu: Pessoa | null = null;
  private linha: Escolha = "";
  private volta = 0;
  private vez = 0;
  private vezes = { aAceitar: 0, blocos: 0 };
  private leuVistas = false;
  private ouvintes = new Set<() => void>();

  constructor(
    private pedir: Ler,
    private agora: () => number = Date.now,
  ) {}

  ver = (): EstadoDoQuadro => this.estado;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  private mudar(e: Partial<EstadoDoQuadro>) {
    this.estado = { ...this.estado, ...e };
    for (const f of [...this.ouvintes]) f();
  }

  /** Saiu da conta: nada do que era dela fica na memória nem na tela. */
  limpar() {
    this.volta += 1;
    this.vez += 1;
    this.eu = null;
    this.linha = "";
    this.leuVistas = false;
    if (this.estado !== NADA) this.mudar(NADA);
  }

  /** Quem está na conta agora. O que foi lido por outra pessoa sai; o dela, que pode já estar chegando, fica. */
  so(quem: string | null) {
    if (this.eu && this.eu.id !== quem) this.limpar();
  }

  /** Abre ou relê o Quadro da pessoa na linha escolhida. Trocar de linha começa da página 1, com os mesmos filtros. */
  async ler(eu: Pessoa, linha: Escolha): Promise<void> {
    if (this.eu?.id !== eu.id) this.limpar();
    this.eu = eu;
    if (this.linha !== linha) {
      const { recorte, vistas } = this.estado;
      this.linha = linha;
      this.volta += 1;
      this.vez += 1;
      this.mudar({ ...NADA, recorte, vistas });
    }
    const volta = this.volta;
    const daqui = <C extends "aAceitar" | "blocos">(campo: C, rota: string, ler: (corpo: string) => EstadoDoQuadro[C]["valor"]) => {
      const vez = ++this.vezes[campo];
      return this.pedir(rota, linha).then((r) => {
        if (this.volta === volta && this.vezes[campo] === vez) this.mudar({ [campo]: depois(this.estado[campo] as Fonte<unknown>, r, ler, this.agora()) } as Partial<EstadoDoQuadro>);
      });
    };
    const opcoes = (campo: "time" | "produtos", rota: string) =>
      this.pedir(rota, linha).then((r) => {
        const lidos = r.tipo === "ok" ? lerLista(dados(r.corpo), resumido) : null;
        if (lidos && this.volta === volta) this.mudar({ [campo]: lidos });
      });
    await Promise.all([
      this.lerVistasELista(volta),
      daqui("aAceitar", ROTA_A_ACEITAR, (c) => lerLista(dados(c), lerCartao)),
      daqui("blocos", ROTA_DOS_BLOCOS, (c) => lerBlocos(dados(c))),
      opcoes("time", "/tasks/team"),
      opcoes("produtos", "/products"),
    ]);
  }

  /** As vistas vêm antes da lista: a que abre sempre decide o que se pede. */
  private async lerVistasELista(volta: number) {
    const vez = this.vez;
    const r = await this.pedir("/task-views");
    if (this.volta !== volta) return;
    const vistas = r.tipo === "ok" ? lerVistas(dados(r.corpo)) : null;
    if (vistas) {
      const primeira = !this.leuVistas && this.vez === vez && this.estado.lista.lidoEm === null;
      this.leuVistas = true;
      this.mudar(primeira ? { vistas, recorte: recorteQueAbre(vistas) } : { vistas });
    }
    // A pessoa filtrou enquanto as vistas chegavam: a lista dela já foi pedida.
    if (this.vez === vez) await this.lerLista();
  }

  private async lerLista(): Promise<void> {
    const { eu, linha } = this;
    if (!eu) return;
    const vez = ++this.vez;
    const { recorte, pagina } = this.estado;
    const r = await this.pedir(rotaDaLista(recorte, eu.id, dia(this.agora()), pagina), linha);
    if (this.vez !== vez) return;
    const lista = depois(this.estado.lista, r, (c) => lerPagina(json(c)), this.agora());
    // A lista encolheu e a página pedida não existe mais: vai para a última.
    if (lista.estado === "ok" && lista.valor && !lista.valor.cartoes.length && pagina > 1) {
      const ultima = quantasPaginas(lista.valor);
      this.mudar({ pagina: Math.min(ultima, pagina - 1) });
      return this.lerLista();
    }
    const cartoes = lista.valor?.cartoes ?? [];
    this.mudar({
      lista,
      clientes: juntar(this.estado.clientes, cartoes.flatMap((c) => c.cliente ?? [])),
      etiquetas: [...new Set([...this.estado.etiquetas, ...cartoes.flatMap((c) => c.etiquetas)])].sort((a, b) => a.localeCompare(b, "pt-BR")),
    });
  }

  /** Filtro novo volta à página 1. O que estava na tela sai: era de outro recorte. */
  filtrar(recorte: Recorte): Promise<void> {
    const novo = limpo(recorte);
    if (bate(novo, this.estado.recorte)) return Promise.resolve();
    this.mudar({ recorte: novo, pagina: 1, lista: POR_LER });
    return this.lerLista();
  }

  irPara(pagina: number): Promise<void> {
    const { valor } = this.estado.lista;
    if (!valor || pagina < 1 || pagina > quantasPaginas(valor) || pagina === this.estado.pagina) return Promise.resolve();
    this.mudar({ pagina, lista: POR_LER });
    return this.lerLista();
  }

  /** Depois de uma escrita: a lista e a Review, sem apagar o que está na tela. */
  reler(): Promise<void> {
    return this.eu ? this.ler(this.eu, this.linha) : Promise.resolve();
  }
}

function juntar(a: Resumido[], b: Resumido[]): Resumido[] {
  return [...new Map([...a, ...b].map((x) => [x.id, x])).values()].sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
}
