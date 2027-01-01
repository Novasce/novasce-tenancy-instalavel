// O banco das sessões do app: lido uma vez ao abrir e gravado pelo Rust em
// SQLite. A mudança de verdade grava na hora; a hora da última vez, que muda a
// cada leitura da tela, só de tempos em tempos.
import { linhaNoDisco, type BancoDeSessoes, type LinhaDoBanco } from "./banco";
import type { SessaoDaBancada } from "./bancada";

/** De quanto em quanto tempo a última vez vai para o disco, se nada mais mudou. */
export const CARIMBO_A_CADA_MS = 30_000;

export function bancoDoApp(
  iniciais: LinhaDoBanco[],
  noDisco: (linhas: LinhaDoBanco[]) => Promise<unknown>,
  relogio: () => number = () => Date.now(),
): BancoDeSessoes {
  let linhas = iniciais.map((l) => ({ ...l }));
  const forma = (ls: LinhaDoBanco[]) => JSON.stringify(ls.map((l) => ({ ...l, ultimaVez: 0 })));
  let gravada = forma(linhas);
  let gravouEm = relogio();
  let pendente = false;
  let falha: Error | null = null;
  let emCurso: Promise<void> | null = null;

  // Uma gravação por vez; o que mudar no meio vai na próxima, com a lista mais nova.
  const tentar = async (): Promise<void> => {
    if (emCurso) {
      await emCurso;
      return tentar();
    }
    if (!pendente) return;
    pendente = false;
    gravada = forma(linhas);
    gravouEm = relogio();
    emCurso = noDisco(linhas)
      .then(
        () => void (falha = null),
        // Disco cheio ou travado: tenta de novo no próximo carimbo.
        (e: unknown) => {
          falha = e instanceof Error ? e : new Error(String(e));
          pendente = true;
        },
      )
      .finally(() => {
        emCurso = null;
      });
    await emCurso;
  };

  return {
    ler: () => linhas.map((l) => ({ ...l })),
    gravar(sessoes: SessaoDaBancada[]) {
      linhas = sessoes.map(linhaNoDisco);
      pendente = true;
      const mudou = !falha && forma(linhas) !== gravada;
      if (mudou || relogio() - gravouEm >= CARIMBO_A_CADA_MS) void tentar();
    },
    async despejar() {
      await tentar();
      if (falha) throw falha;
    },
  };
}
