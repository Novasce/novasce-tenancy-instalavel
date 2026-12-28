// Modelo e esforço de uma sessão (CP-CON-04 e 05): o que a pessoa escolheu vira
// opção da CLI só se o --help dela aceita; senão a sessão abre no padrão e avisa.
import { avisoDaAbertura, conferirAjuda, opcoesDaCli, textoDoAviso, type Esforco, type Motor } from "@novasce/pastas";
import type { MaoDoHost } from "../mao/tipos";

export interface EscolhaDoModelo {
  modelo: string | null;
  esforco: Esforco | null;
}

export const ESFORCOS: Esforco[] = ["baixo", "médio", "alto", "altíssimo", "máximo"];

/** O nome de cada CLI na tela, como no Mac. */
export const NOME_DA_IA: Record<Motor, string> = { claude: "Claude", codex: "ChatGPT", agy: "Gemini" };

export function ehMotor(programa: string): programa is Motor {
  return programa in NOME_DA_IA;
}

/** Id de modelo: nada que comece com hífen, para nunca virar outra opção da CLI. */
export function modeloVale(texto: string): boolean {
  return /^[A-Za-z0-9][\w.:/[\]-]*$/.test(texto);
}

export async function opcoesDoModelo(mao: MaoDoHost, motor: Motor, escolha: EscolhaDoModelo | undefined): Promise<{ opcoes: string[]; aviso: string | null }> {
  if (!escolha?.modelo && !escolha?.esforco) return { opcoes: [], aviso: null };
  const aceita = await conferirAjuda(motor, motor, () => mao.cli.ajuda(motor));
  const aviso = avisoDaAbertura(escolha, aceita);
  return { opcoes: opcoesDaCli(motor, escolha, aceita), aviso: aviso ? textoDoAviso(aviso, NOME_DA_IA[motor]) : null };
}
