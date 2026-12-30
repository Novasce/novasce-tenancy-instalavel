// As escolhas da pessoa neste computador: modo avançado e tema. Guardadas na
// janela local; leitura que falha volta ao de fábrica.
import { contasValidas, type ContaDoClaude } from "../bancada/contas";

export type Tema = "claro" | "escuro" | "sistema";

export interface Escolhas {
  /** De fábrica desligado (IN04): sem Bancada. */
  modoAvancado: boolean;
  tema: Tema;
  /** As contas do Claude além da de sempre: o nome e a pasta de cada uma. */
  contasDoClaude: ContaDoClaude[];
  /** Os grupos de sessões recolhidos na lateral, pelo nome. */
  gruposRecolhidos: string[];
}

export const DE_FABRICA: Escolhas = { modoAvancado: false, tema: "claro", contasDoClaude: [], gruposRecolhidos: [] };

export interface Preferencias {
  ler(): Escolhas;
  gravar(e: Escolhas): void;
}

const CHAVE = "tenancy.escolhas";

function validas(bruto: unknown): Escolhas {
  const e = (bruto ?? {}) as Partial<Escolhas>;
  return {
    modoAvancado: e.modoAvancado === true,
    tema: e.tema === "escuro" || e.tema === "sistema" ? e.tema : "claro",
    contasDoClaude: contasValidas(e.contasDoClaude),
    gruposRecolhidos: Array.isArray(e.gruposRecolhidos) ? e.gruposRecolhidos.filter((n) => typeof n === "string") : [],
  };
}

export function preferenciasNaMemoria(inicial: Partial<Escolhas> = {}): Preferencias {
  let atual = validas({ ...DE_FABRICA, ...inicial });
  return {
    ler: () => atual,
    gravar: (e) => {
      atual = validas(e);
    },
  };
}

export function preferenciasDoNavegador(): Preferencias {
  return {
    ler() {
      try {
        return validas(JSON.parse(localStorage.getItem(CHAVE) ?? "null"));
      } catch {
        return DE_FABRICA;
      }
    },
    gravar(e) {
      try {
        localStorage.setItem(CHAVE, JSON.stringify(validas(e)));
      } catch {
        // Sem armazenamento, a escolha vale até fechar.
      }
    },
  };
}
