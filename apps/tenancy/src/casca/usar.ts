import { useEffect, useReducer } from "react";
import type { Bancada } from "../bancada/bancada";

/** Redesenha quando o que a tela mostra muda. */
export function useMudancas<T extends { ouvir(f: () => void): () => void }>(fonte: T): T {
  const [, mudou] = useReducer((n: number) => n + 1, 0);
  useEffect(() => fonte.ouvir(mudou), [fonte]);
  return fonte;
}

/** Redesenha quando a Bancada muda. */
export function useBancada(bancada: Bancada): Bancada {
  return useMudancas(bancada);
}
