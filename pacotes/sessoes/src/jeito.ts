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
function rodapeDaCaixa(texto: string): string[] | null {
  const { caixa, linhas } = lerTela(texto);
  return caixa ? linhas.slice(caixa.base + 1).map((l) => l.trim().toLowerCase()) : null;
}

/** Só a linha do modo, que começa pela marca dele: a linha de status da pessoa pode citar qualquer coisa. */
const ehDoModo = (l: string) => /^[⏵⏸▶]/.test(l) || l.startsWith("manual mode on");

/** A linha do modo como está escrita, conhecido ou não; null sem ela. Serve para saber se a CLI andou. */
export function linhaDoModo(texto: string): string | null {
  return rodapeDaCaixa(texto)?.find(ehDoModo) ?? null;
}

/** null sem a caixa da CLI à vista: não há rodapé para ler. */
export function lerJeito(texto: string): LeituraDoJeito | null {
  const rodape = rodapeDaCaixa(texto);
  if (!rodape) return null;
  const modo = rodape.find(ehDoModo);
  if (modo !== undefined) return { jeito: MODOS.find(([frase]) => frase.test(modo))?.[1] ?? null, comMarca: true };
  return { jeito: rodape.some((l) => l.startsWith("? for shortcuts")) ? "antes" : null, comMarca: false };
}

/** Shift+Tab: a tecla com que a CLI passa de um modo ao seguinte. */
export const TECLA_DO_JEITO = "\u001b[Z";

/** Quanto a sessão faz sem a pessoa: do que não muda nada ao que não pergunta nem o perigoso. */
const FOLGA: Record<Jeito, number> = { "so-planeja": 0, antes: 1, "so-o-liberado": 1, segue: 2, auto: 3, "nunca-pergunta": 4 };

/** O modo que não se conhece conta como mais solto que qualquer outro. */
export function maisSolto(a: Jeito | null, b: Jeito | null): boolean {
  return (a === null ? 5 : FOLGA[a]) > (b === null ? 5 : FOLGA[b]);
}

/** A volta inteira pelos modos da CLI, com folga: são seis. */
const VOLTA = 8;

/**
 * Onde parar quem perdeu o rodapé de vista: quantas teclas depois do último modo lido. A ordem da CLI
 * começa sempre por pergunta antes, segue sozinha e só planeja; os modos que vêm depois mudam com a
 * conta, e o ciclo tem de três a seis. Com estas contas a sessão cai, em qualquer um deles, em Só planeja
 * ou, a partir de um modo do fim do ciclo, num que não passa de Segue sozinha.
 */
const AS_CEGAS: Record<Jeito, number> = { antes: 2, segue: 1, "so-planeja": 4, auto: 2, "nunca-pergunta": 2, "so-o-liberado": 3 };

/** Onde a sessão deve estar, no máximo, quando a troca para sem ver o modo. */
export function noMaximo(ultimo: Jeito): "so-planeja" | "segue" {
  return ultimo === "antes" || ultimo === "segue" || ultimo === "so-o-liberado" ? "so-planeja" : "segue";
}

export interface TrocaEmCurso {
  /** O modo de partida, lido no rodapé. */
  antes: Jeito | null;
  para: "antes" | "segue";
  /** O que o rodapé diz agora; null quando não diz, ou diz um nome que não se conhece. */
  agora: Jeito | null;
  /** O último modo lido, e quantas teclas foram depois dele. */
  ultimo: Jeito | null;
  depois: number;
  /** Alguma leitura desta troca não disse o modo. */
  perdeu: boolean;
  teclas: number;
}

/**
 * O que fazer a cada leitura do rodapé durante a troca. Sem reconhecer o modo de partida, nenhuma
 * tecla. Depois da primeira, só para no modo pedido ou num que não seja mais solto que o de partida:
 * o próprio, quando a volta se fecha, ou o primeiro que aparecer depois de se perder. Sem ver mais
 * nada, para pela conta de `AS_CEGAS`.
 */
export function passoDoJeito(t: TrocaEmCurso): "chegou" | "nao-reconhece" | "tecla" | "parar" {
  if (t.agora === t.para) return "chegou";
  if (t.teclas === 0) return t.antes === null ? "nao-reconhece" : "tecla";
  if (t.agora === t.antes) return "parar";
  if (t.agora === null) return t.ultimo === null || t.depois >= AS_CEGAS[t.ultimo] ? "parar" : "tecla";
  if ((t.perdeu || t.teclas >= VOLTA) && !maisSolto(t.agora, t.antes)) return "parar";
  return t.teclas < 2 * VOLTA ? "tecla" : "parar";
}
