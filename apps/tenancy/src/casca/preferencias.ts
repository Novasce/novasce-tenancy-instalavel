// As escolhas da pessoa neste computador: modo avançado e tema. Guardadas na
// janela local; leitura que falha volta ao de fábrica.
import { porCerebroValido, type PorCerebro } from "../bancada/cerebros";
import { contasValidas, type ContaDoClaude } from "../bancada/contas";
import { ASSUNTOS, type AssuntoForte } from "@novasce/sessoes";
import type { EscolhaDoTema } from "../bancada/tema-das-ferramentas";

export type Tema = "claro" | "escuro" | "sistema";

export interface Escolhas {
  /** De fábrica desligado (IN04): sem Bancada. */
  modoAvancado: boolean;
  tema: Tema;
  /** O desenho novo da janela e do Agora, só neste computador. De fábrica desligado. */
  caraNova: boolean;
  /** As contas do Claude além da de sempre: o nome e a pasta de cada uma. */
  contasDoClaude: ContaDoClaude[];
  /** Os grupos de sessões recolhidos na lateral, pelo nome. */
  gruposRecolhidos: string[];
  /** O tema da Novasce no Claude e no ChatGPT. De fábrica desligado: ligar grava arquivos fora do app. */
  temaDasFerramentas: EscolhaDoTema;
  /** Depois de quantos dias úteis um envio sem resposta pede cobrança (1 a 10). */
  diasParaCobrar: number;
  /** A ajudante e a sessão que caiu, pela pasta de cada cérebro. Sem escolha, pergunta e espera. */
  porCerebro: PorCerebro;
  /** A sugestão de quem responde, na Nova sessão. De fábrica desligada, e só vale com a cara nova. */
  iaEscolhe: boolean;
  /** Os assuntos em que a sugestão é sempre a mais forte. */
  sempreNoForte: AssuntoForte[];
  /** O id de quem deixou aprovar pelo Tenancy a abertura de sessões daqui. De fábrica ninguém, e só vale com a cara nova e com essa pessoa dentro. */
  abrirDeLonge: string | null;
}

export const DE_FABRICA: Escolhas = { modoAvancado: false, tema: "claro", caraNova: false, contasDoClaude: [], gruposRecolhidos: [], temaDasFerramentas: "desligado", diasParaCobrar: 3, porCerebro: {}, iaEscolhe: false, sempreNoForte: ["contratos", "dinheiro", "no-ar"], abrirDeLonge: null };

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
    caraNova: e.caraNova === true,
    contasDoClaude: contasValidas(e.contasDoClaude),
    gruposRecolhidos: Array.isArray(e.gruposRecolhidos) ? e.gruposRecolhidos.filter((n) => typeof n === "string") : [],
    temaDasFerramentas: e.temaDasFerramentas === "ligado" || e.temaDasFerramentas === "saindo" ? e.temaDasFerramentas : "desligado",
    diasParaCobrar: Number.isInteger(e.diasParaCobrar) ? Math.min(10, Math.max(1, e.diasParaCobrar!)) : 3,
    porCerebro: porCerebroValido(e.porCerebro),
    iaEscolhe: e.iaEscolhe === true,
    sempreNoForte: Array.isArray(e.sempreNoForte) ? ASSUNTOS.map((a) => a.id).filter((id) => e.sempreNoForte!.includes(id)) : DE_FABRICA.sempreNoForte,
    abrirDeLonge: typeof e.abrirDeLonge === "string" && e.abrirDeLonge ? e.abrirDeLonge : null,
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
