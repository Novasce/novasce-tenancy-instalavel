// O que para quando o aplicativo fecha. Cada sessão é um processo dele: fechar a janela, sair e desligar o
// computador param todas; suspender só as congela. A pergunta de sair e a página Máquinas contam por aqui,
// para as duas nunca discordarem. O levantamento, com a prova: docs/maquinas.md.
import type { Bancada, SessaoDaBancada } from "./bancada";
import { NOME_DO_PROGRAMA } from "./guardas";

export interface OQuePara {
  /** As que têm a IA aberta: são as que fazem o aplicativo perguntar antes de sair. */
  daIA: SessaoDaBancada[];
  /** Terminais, comandos e o que sobrou de uma sessão: param sem pergunta. */
  outras: SessaoDaBancada[];
}

export function oQuePara(bancada: Bancada): OQuePara {
  const vivas = bancada.abertas();
  const comIA = (s: SessaoDaBancada) => s.terminal !== null && !!NOME_DO_PROGRAMA[s.programa];
  return { daIA: vivas.filter(comIA), outras: vivas.filter((s) => !comIA(s)) };
}
