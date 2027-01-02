// O pedido que nomeia o arquivo, como o de uma rotina com habilidade. A IA abre o arquivo pelo
// caminho: por isso vale numa sessão que já estava aberta, sem a ferramenta conhecer a habilidade.
import type { Habilidade } from "./disco";

/** O caminho para quem está em `pasta`: curto quando é a do próprio cérebro, inteiro em qualquer outra. */
export function caminhoParaAIa(raiz: string, pasta: string, caminho: string): string {
  const sem = (p: string) => p.replace(/\/+$/, "");
  return sem(raiz) === sem(pasta) ? caminho : `${sem(raiz)}/${caminho}`;
}

export function pedidoDaHabilidade(h: Pick<Habilidade, "pasta">, caminho: string, mais: string): string {
  return `Use a habilidade ${h.pasta} (${caminho}). ${mais.trim()}`.trim();
}
