// A leitura do relatório: lista o que mudou, lê aos poucos e guarda só o resumo, na memória,
// enquanto o app está aberto. Um arquivo já lido volta a ser lido do ponto em que parou.
import type { Sessao } from "./conta";
import { juntarUso } from "./uso";
import type { Arquivo, Falha, Leitura, MaoDosRegistros, Uso } from "./tipos";

/** Um pedido à mão para neste tanto: a tela anda, e trocar de período não espera a leitura inteira. */
export const LEVA_BYTES = 64 * 1024 * 1024;
export const LEVA_ARQUIVOS = 100;

export interface EstadoDoRelatorio {
  fase: "carregando" | "pronto" | "erro";
  /** Quantos arquivos faltam ler e quantos já foram, na leitura em curso. */
  andou: { lidos: number; total: number } | null;
  sessoes: Sessao[];
  falhas: Falha[];
  /** Desde quando o que está aqui foi lido: um período mais antigo ainda não vale. */
  desde: number | null;
  lidoEm: number | null;
  erro: string;
  uso: Uso | null;
}

const NADA: EstadoDoRelatorio = { fase: "carregando", andou: null, sessoes: [], falhas: [], desde: null, lidoEm: null, erro: "", uso: null };

export function emLevas<T extends { faltam: number }>(itens: T[]): T[][] {
  const levas: T[][] = [];
  let bytes = 0;
  for (const i of itens) {
    const atual = levas[levas.length - 1];
    if (!atual || atual.length >= LEVA_ARQUIVOS || bytes + i.faltam > LEVA_BYTES) {
      levas.push([i]);
      bytes = i.faltam;
    } else {
      atual.push(i);
      bytes += i.faltam;
    }
  }
  return levas;
}

export class LeituraDoRelatorio {
  private estado = NADA;
  private lidos = new Map<string, Leitura>();
  private ouvintes = new Set<() => void>();
  private vez = 0;

  constructor(
    private mao: MaoDosRegistros,
    private agora: () => number,
  ) {}

  ver = (): EstadoDoRelatorio => this.estado;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => void this.ouvintes.delete(f);
  };

  private mudar(e: Partial<EstadoDoRelatorio>) {
    this.estado = { ...this.estado, ...e };
    for (const f of [...this.ouvintes]) f();
  }

  /** Para no fim da leva em curso; o que já foi lido fica. */
  parar = (): void => void (this.vez += 1);

  /** Lê o que mudou de `desde` em diante. Uma leitura nova toma o lugar da que está em curso. */
  async ler(contas: string[], desde: number): Promise<void> {
    const vez = ++this.vez;
    const minha = () => vez === this.vez;
    const jaTem = this.estado.desde !== null && this.estado.desde <= desde;
    this.mudar({ fase: jaTem ? "pronto" : "carregando", andou: null, erro: "" });
    void this.lerUso(contas, minha);
    try {
      const { arquivos, falhas } = await this.mao.listar(contas, desde);
      if (!minha()) return;
      const mudou = arquivos.filter((a) => {
        const l = this.lidos.get(a.caminho);
        return !l || l.tamanho !== a.tamanho || l.mudouEm !== a.mudouEm;
      });
      const porLer = mudou.map((a) => {
        const antes = this.lidos.get(a.caminho) ?? null;
        return { a: { ...a, antes }, faltam: Math.max(0, a.tamanho - (antes?.lido ?? 0)) };
      });
      const naoAbriram = [...falhas];
      let lidos = 0;
      for (const leva of emLevas(porLer)) {
        if (!jaTem) this.mudar({ andou: { lidos, total: porLer.length } });
        const r = await this.mao.ler(contas, leva.map((x) => x.a));
        // Mesmo tarde, o que foi lido vale: a próxima leitura parte daqui.
        for (const l of r.leituras) this.lidos.set(l.caminho, l);
        if (!minha()) return;
        naoAbriram.push(...r.falhas);
        lidos += leva.length;
      }
      this.mudar({ fase: "pronto", andou: null, sessoes: this.sessoes(arquivos), falhas: naoAbriram, desde, lidoEm: this.agora() });
    } catch (e) {
      if (minha()) this.mudar({ fase: "erro", andou: null, erro: e instanceof Error ? e.message : String(e) });
    }
  }

  private async lerUso(contas: string[], minha: () => boolean) {
    // Sem o uso das contas o resto do relatório vale igual: a linha diz "sem leitura".
    const uso = await this.mao.uso(contas).catch((): Uso => ({ claude: [], codex: null }));
    if (minha()) this.mudar({ uso: juntarUso(this.estado.uso, uso) });
  }

  private sessoes(arquivos: Arquivo[]): Sessao[] {
    return arquivos.flatMap((a) => this.lidos.get(a.caminho)?.sessoes.map((s) => ({ ...s, fonte: a.fonte })) ?? []);
  }
}
