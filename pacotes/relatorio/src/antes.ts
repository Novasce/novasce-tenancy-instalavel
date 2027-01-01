// O preço antes: quanto as sessões da própria pessoa custaram, em média, em cada modelo do
// Claude. Não é uma previsão: é o que já aconteceu neste computador, pelo preço de tabela
// (`preco.ts`) ou pelo custo que o Claude gravou. Sem sessões bastantes, não há número.
import { custoDaSessao, type Sessao } from "./conta";
import { dinheiro } from "./frases";
import type { Uso } from "./tipos";
import { linhasDasContas } from "./uso";

export const DIAS_DO_PRECO_ANTES = 30;
/** Com menos sessões do que isto, a média é de uma ou outra, e não da pessoa. */
export const SESSOES_PARA_A_MEDIA = 5;

/** O nome que a CLI do Claude entende para cada modelo. */
export type Familia = "opus" | "sonnet" | "haiku";

const NOME: Record<Familia, string> = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" };

/** O modelo que mais respondeu na sessão, pela família; null se não é nenhuma das três. */
function familiaDa(s: Sessao): Familia | null {
  const maior = Object.entries(s.modelos).sort((a, b) => b[1].respostas - a[1].respostas)[0]?.[0] ?? "";
  return (/^claude-(opus|sonnet|haiku)-/.exec(maior)?.[1] as Familia | undefined) ?? null;
}

export interface Media {
  sessoes: number;
  dolares: number;
}

/** A média por sessão nos últimos 30 dias; null com poucas sessões de custo inteiro. */
export function mediaPorSessao(sessoes: Sessao[], familia: Familia, agora: number): Media | null {
  const desde = agora - DIAS_DO_PRECO_ANTES * 86_400_000;
  const custos = sessoes.flatMap((s) => {
    const fim = s.trechos[s.trechos.length - 1]?.[1] ?? 0;
    if (s.fonte !== "claude" || fim < desde || fim > agora || familiaDa(s) !== familia) return [];
    // O Haiku cobra mais caro o pedido grande, e a tabela só tem o preço do pequeno: dele, só vale o custo gravado.
    if (familia === "haiku" && s.custoGravado === null) return [];
    const c = custoDaSessao(s);
    return c.inteiro && c.dolares !== null ? [c.dolares] : [];
  });
  return custos.length < SESSOES_PARA_A_MEDIA ? null : { sessoes: custos.length, dolares: custos.reduce((n, c) => n + c, 0) / custos.length };
}

/** A frase do preço antes, ou por que não há número. O mais forte entra ao lado, para comparar. */
export function fraseDoPrecoAntes(sessoes: Sessao[], familia: Familia, agora: number): { frase: string; temNumero: boolean } {
  const m = mediaPorSessao(sessoes, familia, agora);
  if (!m) return { frase: `Sem número: faltam sessões suas com o ${NOME[familia]} para tirar uma média.`, temNumero: false };
  const forte = familia === "opus" ? null : mediaPorSessao(sessoes, "opus", agora);
  return {
    frase: `Suas ${m.sessoes} sessões com o ${NOME[familia]} nos últimos ${DIAS_DO_PRECO_ANTES} dias custariam pela API, em média, ${dinheiro(m.dolares)} cada.${forte ? ` Com o Opus, ${dinheiro(forte.dolares)}.` : ""}`,
    temNumero: true,
  };
}

/** Quanto do limite uma conta já usou (`claude:<pasta>` ou `codex`), de 0 a 100; null sem leitura que valha. */
export function usadoDoLimite(uso: Uso | null, contas: { nome: string; pasta: string }[], id: string, agora: number): number | null {
  const l = linhasDasContas(uso, contas, agora).find((x) => x.id === id);
  // Sem número, a linha traz uma frase ("sem leitura") no lugar da porcentagem.
  return l?.valor.includes("%") ? l.parte * 100 : null;
}
