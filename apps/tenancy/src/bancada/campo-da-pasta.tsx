// O campo da pasta na Nova sessão, com a cara nova: a pasta em que a sessão vai abrir à
// vista, as outras em botões e "outra pasta", que mostra o que for dado em `outra`. Só
// desenha e avisa do toque: trocar o desenho é trocar este arquivo e o pedaço dele em
// `cara/escolha.css`. Quem decide o que vem escolhido é a folha.
import { useEffect, useState } from "react";
import type { MaoDoHost } from "../mao/tipos";
import "../cara/escolha.css";

/** Seis botões, em duas colunas. Mais do que isso já é a lista, em "outra pasta". */
export const BOTOES = 6;
const ESPACOS_GARANTIDOS = 2;

const semBarra = (p: string) => p.replace(/(?<=.)\/+$/, "");

/**
 * As pastas dos botões: a última usada, o brain, os dois espaços usados há menos tempo e
 * as outras, das mais recentes às nunca usadas. Só entra a que ainda existe; na dúvida, fora.
 */
export async function pastasDosBotoes(mao: MaoDoHost, recentes: string[], repos: string[]): Promise<string[]> {
  const usadas = recentes.map(semBarra);
  const vez = (p: string) => (usadas.includes(p) ? usadas.indexOf(p) : usadas.length);
  const espacos = mao.arquivos.espacos().map(semBarra).sort((a, b) => vez(a) - vez(b));
  const todas = [...new Set([...usadas.slice(0, 1), semBarra(mao.arquivos.brain()), ...espacos.slice(0, ESPACOS_GARANTIDOS), ...usadas, ...espacos, ...repos.map(semBarra)])];
  const achadas: string[] = [];
  // De seis em seis: a lista de repositórios pode ser comprida, e só se pergunta pelo que pode aparecer.
  for (let i = 0; i < todas.length && achadas.length < BOTOES; i += BOTOES) {
    const lote = todas.slice(i, i + BOTOES);
    const existem = await Promise.all(lote.map(async (p) => mao.arquivos.arquivos().existe(p)).map((r) => r.catch(() => false)));
    achadas.push(...lote.filter((_, j) => existem[j]));
  }
  return achadas.slice(0, BOTOES);
}

/** O caminho inteiro, com a casa encurtada para `~`. */
export function caminhoDaCasa(pasta: string, home: string): string {
  const casa = semBarra(home);
  return pasta === casa ? "~" : pasta.startsWith(`${casa}/`) ? `~${pasta.slice(casa.length)}` : pasta;
}

/**
 * Onde cada pasta fica, para a segunda linha do botão: as duas pastas de cima. Entre duas com o
 * mesmo nome, sobe até a primeira em que elas se separam, que fica no começo da linha e
 * por isso à vista mesmo quando o resto não cabe.
 */
export function ondeFicam(pastas: string[], nome: (p: string) => string, home: string): string[] {
  const acima = pastas.map((p) => caminhoDaCasa(p, home).split("/").slice(0, -1));
  const ate = (i: number, n: number) => acima[i].slice(-n).join("/").replace(/^~$/, "pasta pessoal") || "/";
  return pastas.map((p, i) => {
    const iguais = pastas.flatMap((q, j) => (j !== i && nome(q) === nome(p) ? [j] : []));
    if (!iguais.length) return ate(i, 2);
    let n = 1;
    while (n < acima[i].length && iguais.some((j) => ate(j, n) === ate(i, n))) n++;
    return ate(i, n);
  });
}

export function CampoDaPasta(p: {
  mao: MaoDoHost;
  /** Onde a sessão vai abrir: a escolha da folha, ou o caminho digitado. */
  pasta: string;
  nome: (pasta: string) => string;
  /** As duas leituras da folha; null enquanto não chegaram. */
  recentes: string[] | null;
  repos: string[] | null;
  escolher: (pasta: string) => void;
  /** O filtro, a lista inteira e o caminho digitado. */
  outra: React.ReactNode;
}) {
  const [lidas, setLidas] = useState<string[] | null>(null);
  const [aberta, setAberta] = useState(false);
  const home = p.mao.arquivos.home();
  useEffect(() => {
    if (!p.recentes || !p.repos) return;
    let vivo = true;
    void pastasDosBotoes(p.mao, p.recentes, p.repos).then((l) => vivo && setLidas(l));
    return () => {
      vivo = false;
    };
  }, [p.mao, p.recentes, p.repos]);

  const escolhida = semBarra(p.pasta);
  // Um botão só, e da pasta que já está escolhida, não oferece nada.
  const pastas = lidas && !(lidas.length === 1 && lidas[0] === escolhida) ? lidas : [];
  const onde = ondeFicam(pastas, p.nome, home);
  const caminho = caminhoDaCasa(escolhida, home);
  return (
    <div className="campo-da-pasta">
      <div className="pasta-escolhida" data-regiao="pasta-escolhida" title={caminho}>
        <strong>{p.nome(escolhida)}</strong>
        <span>{caminho}</span>
      </div>
      <div className="pastas" data-regiao="pastas">
        {aberta ? (
          p.outra
        ) : (
          <div className="pastas-em-botoes" role="group" aria-label="As outras pastas">
            {pastas.map((x, i) => {
              const nome = p.nome(x);
              const repetido = pastas.some((y) => y !== x && p.nome(y) === nome);
              return (
                <button key={x} type="button" aria-label={repetido ? `${nome}, em ${onde[i]}` : nome} aria-pressed={x === escolhida} title={caminhoDaCasa(x, home)} onClick={() => p.escolher(x)}>
                  <span>{nome}</span>
                  <small>{onde[i]}</small>
                </button>
              );
            })}
            {lidas && !pastas.length ? <p className="explica">As pastas que você usar aparecem aqui.</p> : null}
          </div>
        )}
      </div>
      <button type="button" className="secundario" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>
        {aberta ? "voltar aos botões" : "outra pasta"}
      </button>
    </div>
  );
}
