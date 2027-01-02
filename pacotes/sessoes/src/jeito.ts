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
const ehADica = (l: string) => l.startsWith("? for shortcuts");

/** null sem a caixa da CLI à vista: não há rodapé para ler. */
export function lerJeito(texto: string): LeituraDoJeito | null {
  const rodape = rodapeDe(texto);
  if (!rodape) return null;
  // A CLI escreve a dela por último: a linha de status da pessoa fica numa linha própria, acima.
  const l = rodape.filter(ehDoModo).at(-1);
  if (l !== undefined) return { jeito: MODOS.find(([frase]) => frase.test(l))?.[1] ?? null, comMarca: true };
  return { jeito: rodape.some(ehADica) ? "antes" : null, comMarca: false };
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

/**
 * A linha de status da pessoa escreve igual à CLI: há mais de uma linha que diria o modo. A última
 * vale para mostrar, mas a troca não se confirma por ela: calada a CLI, sobraria a da pessoa.
 */
export function imitaOModo(texto: string): boolean {
  const rodape = rodapeDe(texto) ?? [];
  return rodape.filter((l) => ehDoModo(l) || ehADica(l)).length > 1;
}

/** Desde a 2.1.203 a CLI escreve "⏸ manual mode on" no modo que pergunta (changelog dela), com ou sem linha de status. */
const MARCA_DO_MANUAL = [2, 1, 203];

/** Se esta versão da CLI diz o modo no rodapé em todos eles, pela saída de `claude --version`. */
export function escreveTodosOsModos(saida: string): boolean {
  const v = /^\s*(\d+)\.(\d+)\.(\d+)\b/.exec(saida)?.slice(1).map(Number);
  if (!v) return false;
  const i = v.findIndex((n, k) => n !== MARCA_DO_MANUAL[k]);
  return i < 0 || v[i] > MARCA_DO_MANUAL[i];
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
