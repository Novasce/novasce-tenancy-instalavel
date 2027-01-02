// O elo entre uma sessão e o cartão de onde ela nasceu, só neste computador: qual é o cartão, e se
// a sessão já terminou sem a pessoa dizer se ele vai para Feito. Guarda identificadores, nunca texto.
import { parouSozinha, viva, type Bancada } from "../bancada/bancada";

export interface Elo {
  sessao: string;
  /** O id da sessão pode se repetir depois que ela sai da lista; a hora em que nasceu, não. */
  criadaEm: number;
  cartao: string;
  /** De quem é: outra conta neste computador não vê a pergunta. */
  pessoa: string;
  /** "acabou": espera a resposta. "respondida": a pessoa disse que ainda não. "caiu": parou sem terminar, e nada se pergunta. */
  fase: "aberta" | "acabou" | "respondida" | "caiu";
}

export interface GuardaDosElos {
  ler(): unknown;
  gravar(elos: Elo[]): void;
}

const CHAVE = "tenancy.sessoes-dos-cartoes";
/** Sem armazenamento, os elos valem até fechar o app. */
export const guardaDoNavegador: GuardaDosElos = {
  ler() {
    try {
      return JSON.parse(localStorage.getItem(CHAVE) ?? "null");
    } catch {
      return null;
    }
  },
  gravar(elos) {
    try {
      if (elos.length) localStorage.setItem(CHAVE, JSON.stringify(elos));
      else localStorage.removeItem(CHAVE);
    } catch {
      // vale até fechar
    }
  },
};

const FASES: readonly unknown[] = ["aberta", "acabou", "respondida", "caiu"];
function valido(b: unknown): b is Elo {
  const e = (b ?? {}) as Partial<Elo>;
  return typeof e.sessao === "string" && typeof e.criadaEm === "number" && typeof e.cartao === "string" && typeof e.pessoa === "string" && FASES.includes(e.fase);
}

export class Elos {
  private elos: readonly Elo[];
  /** As que este app viu de pé: só delas se sabe que terminaram. */
  private dePe = new Set<Elo["sessao"]>();
  private parado = false;
  private ouvintes = new Set<() => void>();

  constructor(
    private bancada: Bancada,
    private guarda: GuardaDosElos = guardaDoNavegador,
    /** Uma sessão de cartão terminou: a pergunta vale para o cartão como ele está agora. */
    private acabou: () => void = () => {},
  ) {
    const lidos = guarda.ler();
    this.elos = Array.isArray(lidos) ? lidos.filter(valido) : [];
  }

  ver = (): readonly Elo[] => this.elos;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  private mudar(elos: readonly Elo[]) {
    this.elos = elos;
    this.guarda.gravar([...elos]);
    for (const f of [...this.ouvintes]) f();
  }

  /** A sessão nasceu deste cartão. Um cartão tem um elo só: o da última sessão. */
  ligar(sessao: { id: string; criadaEm: number }, cartao: string, pessoa: string) {
    this.dePe.add(sessao.id);
    this.mudar([...this.elos.filter((e) => e.cartao !== cartao && e.sessao !== sessao.id), { sessao: sessao.id, criadaEm: sessao.criadaEm, cartao, pessoa, fase: "aberta" }]);
  }

  /** O cartão não tem mais o que perguntar: foi para Feito, ou a sessão não chegou a receber o pedido. */
  soltar(cartao: string) {
    if (this.elos.some((e) => e.cartao === cartao)) this.mudar(this.elos.filter((e) => e.cartao !== cartao));
  }

  aindaNao(cartao: string) {
    this.mudar(this.elos.map((e) => (e.cartao === cartao && e.fase === "acabou" ? { ...e, fase: "respondida" } : e)));
  }

  /** O app está saindo: as sessões fecham porque ele fecha, e isso não é o fim do trabalho. */
  sairDoApp(saindo: boolean) {
    this.parado = saindo;
    if (saindo) this.dePe.clear();
  }

  /** Chamado a cada mudança da Bancada. */
  conferir = () => {
    if (!this.elos.length || this.parado) return;
    let terminou = false;
    const novos = this.elos.flatMap((e): Elo[] => {
      const s = this.bancada.sessao(e.sessao);
      const mesma = s?.criadaEm === e.criadaEm ? s : undefined;
      if (mesma && viva(mesma)) {
        this.dePe.add(e.sessao);
        return [e.fase === "aberta" ? e : { ...e, fase: "aberta" }];
      }
      if (e.fase === "aberta" && this.dePe.has(e.sessao) && (!mesma || mesma.estado === "encerrada")) {
        this.dePe.delete(e.sessao);
        if (mesma && parouSozinha(mesma)) return [{ ...e, fase: "caiu" }];
        terminou = true;
        return [{ ...e, fase: "acabou" }];
      }
      // Saiu da lista sem nada a perguntar: o elo não leva a lugar nenhum.
      return !mesma && e.fase !== "acabou" && !this.dePe.has(e.sessao) ? [] : [e];
    });
    if (novos.length === this.elos.length && novos.every((e, i) => e === this.elos[i])) return;
    this.mudar(novos);
    if (terminou) this.acabou();
  };
}
