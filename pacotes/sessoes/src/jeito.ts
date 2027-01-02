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

/** As linhas abaixo da caixa; null sem a caixa da CLI à vista. */
function rodapeDe(texto: string): string[] | null {
  const { caixa, linhas } = lerTela(texto);
  return caixa && linhas.slice(caixa.base + 1).map((l) => l.trim().toLowerCase()).filter(Boolean);
}

/** Só a linha do modo, que começa pela marca dele: a linha de status da pessoa pode citar qualquer coisa. */
const ehDoModo = (l: string) => /^[⏵⏸▶]/.test(l) || l.startsWith("manual mode on");

/** null sem a caixa da CLI à vista: não há rodapé para ler. */
export function lerJeito(texto: string): LeituraDoJeito | null {
  const rodape = rodapeDe(texto);
  if (!rodape) return null;
  const l = rodape.find(ehDoModo);
  if (l !== undefined) return { jeito: MODOS.find(([frase]) => frase.test(l))?.[1] ?? null, comMarca: true };
  return { jeito: rodape.some((x) => x.startsWith("? for shortcuts")) ? "antes" : null, comMarca: false };
}

/**
 * Se esta sessão escreve no rodapé quando está no modo que pergunta. Quem tem linha de status
 * própria não vê a dica dos atalhos, e ali esse modo fica sem nada escrito: a troca não teria como
 * se confirmar. `antes` é o que se sabia dela; num modo com marca, na falta disso, decide se há
 * outra linha no rodapé. undefined enquanto a tela não diz.
 */
export function mostraQuandoPergunta(texto: string, antes?: boolean): boolean | undefined {
  const lido = lerJeito(texto);
  if (!lido) return antes;
  if (lido.jeito === "antes") return true;
  if (lido.comMarca) return antes ?? rodapeDe(texto)!.every(ehDoModo);
  // Trabalhando, a dica some também de quem a tem. E o rodapé vazio pode ser só a tela pela metade.
  return lerTela(texto).rodape === "trabalhando" || !rodapeDe(texto)!.length ? antes : false;
}

/** Quanto cada jeito faz sem o sim da pessoa: os três primeiros não mudam nada que ela não tenha liberado. */
const FOLGA: Record<Jeito, number> = { antes: 0, "so-planeja": 0, "so-o-liberado": 0, segue: 1, auto: 2, "nunca-pergunta": 3 };

/** Um modo com marca que o app não conhece conta como o mais solto. Sem marca nenhuma não se sabe, e a troca para ali. */
export function folgaDoJeito(lido: LeituraDoJeito): number {
  if (lido.jeito) return FOLGA[lido.jeito];
  return lido.comMarca ? Infinity : 0;
}

/** Shift+Tab: a tecla com que a CLI passa de um modo ao seguinte. */
export const TECLA_DO_JEITO = "\u001b[Z";
