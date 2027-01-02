// A lateral no mínimo e no máximo: cada página abre inteira ao lado dela, e trocar de
// página não mexe na lateral. Na largura de fábrica quem mede é o roteiro inteiro.
import { LARGURA_MAXIMA, LARGURA_MINIMA } from "../casca/largura";

export interface MedidaDaLateral {
  /** O que a pessoa escolheu; na janela pequena a lateral cede, e fica com menos. */
  escolhida: number;
  lateral: number;
  pagina: number;
  /** As páginas que passaram da largura delas. */
  passaram: string[];
}

export async function medirALateral(o: {
  montar: (larguraDaLateral: number) => Promise<{ raiz: HTMLElement; desmontar: () => void }>;
  medir: (escopo: () => ParentNode, nome: string, fazer: () => void) => Promise<void>;
  esperar: () => Promise<void>;
  /** O nome de cada página e o toque que a abre. */
  paginas: [nome: string, abrir: (raiz: HTMLElement) => void][];
}): Promise<MedidaDaLateral[]> {
  const medidas: MedidaDaLateral[] = [];
  for (const escolhida of [LARGURA_MINIMA, LARGURA_MAXIMA]) {
    const { raiz, desmontar } = await o.montar(escolhida);
    await o.esperar();
    const lateral = () => raiz.querySelector("[data-regiao=lateral]")!;
    const passaram: string[] = [];
    for (const [nome, abrir] of o.paginas) {
      await o.medir(lateral, `lateral de ${escolhida}: ${nome}`, () => abrir(raiz));
      const conteudo = raiz.querySelector<HTMLElement>(".conteudo")!;
      // Na escala de 1,25 a borda do cartão arredonda em 1 px, também na largura de fábrica.
      const larga = [conteudo, ...conteudo.querySelectorAll<HTMLElement>(".pagina, .bancada, .cn-pagina")].some((e) => e.scrollWidth > e.clientWidth + 1);
      if (larga) passaram.push(nome);
    }
    const da = lateral().getBoundingClientRect();
    medidas.push({ escolhida, lateral: da.width, pagina: innerWidth - da.right, passaram });
    desmontar();
  }
  return medidas;
}
