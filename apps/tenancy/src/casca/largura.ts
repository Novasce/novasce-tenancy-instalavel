// A largura da lateral: a de fábrica em cada cara, a que a pessoa arrastou e até onde ela
// vai em cada janela. Quem arrasta é a `BordaDaLateral`.
import { useEffect, useState } from "react";

/** A janela menor que o app aceita; nela a página tem 796 px, e nunca menos do que isso. */
const JANELA_MINIMA = 1024;
/** Até aqui as páginas usam o desenho da janela estreita. */
const JANELA_ESTREITA = 1100;
const ESTREITA_DE_FABRICA = 228;

/** Com menos do que isto, o nome de uma sessão já não se lê. */
export const LARGURA_MINIMA = 200;
/** Com isto um nome de 45 letras aparece inteiro; mais largo, só tiraria lugar da página. */
export const LARGURA_MAXIMA = 420;

/** A largura de quem nunca arrastou: a de hoje, em cada cara. */
export function larguraDeFabrica(nova: boolean, janela: number): number {
  return nova && janela > JANELA_ESTREITA ? 254 : ESTREITA_DE_FABRICA;
}

/**
 * Até onde a lateral vai nesta janela. A página ao lado nunca fica mais estreita do que já
 * é hoje com o mesmo desenho: 796 px até 1100 de janela, e daí em diante a que ela tem em
 * 1101, porque dali para cima as páginas contam com esse espaço.
 */
export function larguraMaxima(nova: boolean, janela: number): number {
  const pagina = JANELA_ESTREITA + 1 - larguraDeFabrica(nova, JANELA_ESTREITA + 1);
  return Math.min(LARGURA_MAXIMA, Math.max(ESTREITA_DE_FABRICA, Math.max(JANELA_MINIMA, janela) - pagina));
}

/** A escolha guardada, cedendo à janela; sem escolha, null, e vale o estilo de fábrica. */
export function larguraQueCabe(escolhida: number | undefined, maxima: number): number | null {
  return escolhida === undefined ? null : Math.min(escolhida, maxima);
}

/** O que se lê do disco: o que não é uma largura possível volta à de fábrica. */
export function larguraValida(bruto: unknown): number | undefined {
  return typeof bruto === "number" && bruto >= LARGURA_MINIMA && bruto <= LARGURA_MAXIMA ? Math.round(bruto) : undefined;
}

/** A largura de fábrica e a maior nesta janela. Só redesenha quando uma das duas muda. */
export function useLimites(nova: boolean): { fabrica: number; maxima: number } {
  const [janela, setJanela] = useState(() => innerWidth);
  const fabrica = larguraDeFabrica(nova, janela);
  const maxima = larguraMaxima(nova, janela);
  useEffect(() => {
    const mudou = () =>
      setJanela((antes) => (larguraDeFabrica(nova, antes) === larguraDeFabrica(nova, innerWidth) && larguraMaxima(nova, antes) === larguraMaxima(nova, innerWidth) ? antes : innerWidth));
    mudou();
    window.addEventListener("resize", mudou);
    return () => window.removeEventListener("resize", mudou);
  }, [nova]);
  return { fabrica, maxima };
}

/** O estilo da janela com a lateral nesta largura; null deixa o de fábrica. */
export function estiloDaLargura(largura: number | null): React.CSSProperties | undefined {
  return largura === null ? undefined : ({ "--lateral": `${largura}px`, "--cn-menu": `${largura}px` } as React.CSSProperties);
}
