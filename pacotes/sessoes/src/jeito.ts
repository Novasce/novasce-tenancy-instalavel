// O jeito da sessão do Claude: se ela pergunta antes ou segue sozinha. Quem sabe é
// a CLI, que escreve o modo no rodapé; o app lê, e troca pela tecla dela.
import { lerTela } from "./tela";

export type Jeito =
  /** Pergunta antes de mudar um arquivo ou de rodar um comando. */
  | "antes"
  /** Muda os arquivos da pasta sem perguntar. */
  | "segue"
  /** A própria CLI decide o que precisa perguntar. */
  | "auto"
  | "so-planeja"
  /** Não pergunta: o que não está liberado, não faz. */
  | "so-o-liberado"
  /** Não pergunta nada, nem o perigoso. */
  | "nunca-pergunta";

const MODOS: [RegExp, Jeito][] = [
  [/\bmanual mode on\b/, "antes"],
  [/\baccept edits on\b/, "segue"],
  [/\bauto mode on\b/, "auto"],
  [/\bplan mode on\b/, "so-planeja"],
  [/\bdon.t ask on\b/, "so-o-liberado"],
  [/\bbypass permissions on\b/, "nunca-pergunta"],
];

export interface LeituraDoJeito {
  /** null quando o rodapé não diz. */
  jeito: Jeito | null;
  /** O rodapé traz a marca de um modo, conhecido ou não. No manual a CLI não escreve nenhuma. */
  comMarca: boolean;
}

/** null sem a caixa da CLI à vista: não há rodapé para ler. */
export function lerJeito(texto: string): LeituraDoJeito | null {
  const { caixa, linhas } = lerTela(texto);
  if (!caixa) return null;
  const rodape = linhas.slice(caixa.base + 1).map((l) => l.trim().toLowerCase());
  for (const l of rodape) {
    // Só a linha do modo, que começa pela marca dele: a linha de status da pessoa pode citar qualquer coisa.
    if (!/^[⏵⏸▶]/.test(l) && !l.startsWith("manual mode on")) continue;
    return { jeito: MODOS.find(([frase]) => frase.test(l))?.[1] ?? null, comMarca: true };
  }
  return { jeito: rodape.some((l) => l.startsWith("? for shortcuts")) ? "antes" : null, comMarca: false };
}

/** Quanto cada jeito faz sem o sim da pessoa: os três primeiros não mudam nada que ela não tenha liberado. */
const FOLGA: Record<Jeito, number> = { antes: 0, "so-planeja": 0, "so-o-liberado": 0, segue: 1, auto: 2, "nunca-pergunta": 3 };

/** Um modo com marca que o app não conhece conta como o mais solto. Sem marca nenhuma, a CLI está no que pergunta. */
export function folgaDoJeito(lido: LeituraDoJeito): number {
  if (lido.jeito) return FOLGA[lido.jeito];
  return lido.comMarca ? Infinity : 0;
}

/** Shift+Tab: a tecla com que a CLI passa de um modo ao seguinte. */
export const TECLA_DO_JEITO = "\u001b[Z";
