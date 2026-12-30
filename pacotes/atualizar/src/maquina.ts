// Quem conduz a atualização: pede à mão do sistema e passa cada resposta pela
// regra. Um passo por vez; instalar só sai do clique da pessoa.
import { passar, podeBaixar, podeConferir, POR_ABRIR, type EstadoDaAtualizacao, type Falha, type Montagem, type Noticia } from "./regra";

export type Conferida = { versao: string; pronta: boolean } | { nada: true } | { falha: Falha };

/** O que cada sistema faz. Nenhum passo encerra o app, menos `instalar`. */
export interface MaoDaAtualizacao {
  montagem(): Promise<Montagem>;
  conferir(): Promise<Conferida>;
  /** Traz a versão nova e confere a origem. No Linux, ela já fica ao lado. */
  baixar(andou: (parte: number | null) => void): Promise<{ falha: Falha } | { ok: true }>;
  /** Com as sessões já encerradas: troca (Windows) ou abre a nova (Linux) e fecha o app. Só volta se falhar. */
  instalar(): Promise<void>;
}

/** O app aberto procura versão nova ao abrir e a cada 6 horas. */
export const CONFERIR_A_CADA_MS = 6 * 60 * 60_000;

export class Atualizacao {
  private estado: EstadoDaAtualizacao = POR_ABRIR;
  private ouvintes = new Set<() => void>();
  private ocupada = false;
  private abrindo: Promise<void> | null = null;

  constructor(
    private mao: MaoDaAtualizacao,
    private agora: () => number = Date.now,
  ) {}

  ver = (): EstadoDaAtualizacao => this.estado;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  private dizer(n: Noticia) {
    const novo = passar(this.estado, n);
    if (novo === this.estado) return;
    this.estado = novo;
    for (const f of [...this.ouvintes]) f();
  }

  /** Lê o que esta montagem é, uma vez. */
  abrir = (): Promise<void> =>
    (this.abrindo ??= this.mao
      .montagem()
      .catch(() => ({ modo: null, instalada: "" }))
      .then((montagem) => this.dizer({ tipo: "abriu", montagem })));

  /** Procura versão nova. No modo `ao-fechar`, a que achar já baixa em segundo plano. */
  conferir = async (pedida = false): Promise<void> => {
    await this.abrir();
    if (this.ocupada || !podeConferir(this.estado)) return;
    this.ocupada = true;
    this.dizer({ tipo: "conferindo", pedida });
    const r = await this.mao.conferir().catch((): Conferida => ({ falha: "resposta" }));
    this.ocupada = false;
    if ("falha" in r) return this.dizer({ tipo: "falhou", passo: "conferir", falha: r.falha });
    this.dizer("nada" in r ? { tipo: "nada", em: this.agora() } : { tipo: "achou", ...r, em: this.agora() });
    if (this.estado.fase === "disponivel" && this.estado.modo === "ao-fechar") await this.baixar(false);
  };

  baixar = async (pedida = true): Promise<void> => {
    if (this.ocupada || !podeBaixar(this.estado)) return;
    this.ocupada = true;
    this.dizer({ tipo: "baixando", pedida });
    const r = await this.mao.baixar((parte) => this.dizer({ tipo: "andou", parte })).catch(() => ({ falha: "resposta" as const }));
    this.ocupada = false;
    this.dizer("falha" in r ? { tipo: "falhou", passo: "baixar", falha: r.falha } : { tipo: "baixou" });
  };

  /** Só com a versão pronta, e só pelo clique. Devolve se o app deve estar fechando. */
  instalar = async (): Promise<boolean> => {
    if (this.ocupada || !(this.estado.fase === "pronta" || (this.estado.fase === "falhou" && this.estado.passo === "instalar"))) return false;
    this.ocupada = true;
    try {
      await this.mao.instalar();
      return true;
    } catch {
      this.dizer({ tipo: "falhou", passo: "instalar", falha: "instalar" });
      return false;
    } finally {
      this.ocupada = false;
    }
  };

  /** "Depois": a faixa some; os Ajustes continuam oferecendo. */
  depois = () => this.dizer({ tipo: "depois" });
  mostrar = () => this.dizer({ tipo: "mostrar" });
}
