// O pedido entra na CLI pelo terminal, como uma colagem, depois que ela mostra a
// caixa livre. Nunca pela linha de comando: ela aparece para qualquer programa do
// computador, tem teto de tamanho e passa pelo `cmd` no Windows.
import { lerTela } from "@novasce/sessoes";
import { ultimasLinhas, type BufferDeTerminal } from "./tela";

export type Entrega =
  /** Entrou e foi enviado. */
  | "entregue"
  /** Está na caixa da CLI, mas o Enter não valeu: falta a pessoa apertar. */
  | "na-caixa"
  /** A CLI saiu, ou a sessão fechou, antes de receber. */
  | "saiu"
  /** A CLI está de pé, mas não aceitou a colagem. */
  | "sem-colar";

export const PASSO_DA_ENTREGA_MS = 100;
/** Quanto a CLI livre tem para pedir a colagem marcada, mostrar o texto e aceitar o Enter. */
export const PRAZO_DA_COLAGEM_MS = 10_000;
/** A mais no prazo, por mil letras: o ConPTY leva 20 s para 256 KB (medido no CI do Windows), e aqui cabem três vezes isso. */
const POR_MIL_LETRAS_MS = 250;
/** Depois disto sem a caixa livre (login, a pergunta de confiar na pasta), a pessoa fica sabendo o que falta. */
export const AVISO_DA_ESPERA_MS = 15_000;

/**
 * O texto como colagem marcada. Os controles saem, menos a quebra e o tab: um ESC
 * fecharia a marca no meio, e o resto do arquivo viraria tecla na CLI.
 */
export function colagem(texto: string): string {
  // eslint-disable-next-line no-control-regex
  const limpo = texto.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
  return `\u001b[200~${limpo.replace(/\n/g, "\r")}\u001b[201~`;
}

export interface DestinoDaEntrega {
  /** O terminal, enquanto a sessão está de pé; null quando ela acabou. */
  termo(): (BufferDeTerminal & { modes: { bracketedPasteMode: boolean } }) | null;
  escrever(dados: string): Promise<void>;
  esperar(ms: number): Promise<void>;
  /** A caixa está demorando: uma vez só. */
  demorou?(): void;
}

export async function entregar(texto: string, d: DestinoDaEntrega): Promise<Entrega> {
  const livre = () => {
    const t = d.termo();
    return t === null ? null : lerTela(ultimasLinhas(t)).promptLivre;
  };
  /** Espera a caixa ficar assim em duas olhadas seguidas; "saiu" ou o fim do prazo. */
  const ate = async (como: (caixaLivre: boolean) => boolean, prazo: number): Promise<"sim" | "saiu" | "prazo"> => {
    let seguidas = 0;
    for (let passou = 0; passou < prazo; passou += PASSO_DA_ENTREGA_MS) {
      await d.esperar(PASSO_DA_ENTREGA_MS);
      const l = livre();
      if (l === null) return "saiu";
      seguidas = como(l) ? seguidas + 1 : 0;
      if (seguidas === 2) return "sim";
    }
    return "prazo";
  };

  // Sem prazo: a pessoa pode estar no login. Quem acaba com a espera é a sessão.
  let r = await ate((l) => l, AVISO_DA_ESPERA_MS);
  if (r === "prazo") {
    d.demorou?.();
    while (r === "prazo") r = await ate((l) => l, AVISO_DA_ESPERA_MS);
  }
  if (r === "saiu") return "saiu";
  // Sem a colagem marcada, cada quebra de linha enviaria um pedaço: não se escreve nada.
  r = await ate((l) => l && !!d.termo()?.modes.bracketedPasteMode, PRAZO_DA_COLAGEM_MS);
  if (r !== "sim") return r === "saiu" ? "saiu" : "sem-colar";
  try {
    await d.escrever(colagem(texto));
    r = await ate((l) => !l, PRAZO_DA_COLAGEM_MS + (texto.length / 1000) * POR_MIL_LETRAS_MS);
    if (r !== "sim") return r === "saiu" ? "saiu" : "sem-colar";
    await d.escrever("\r");
  } catch {
    return "saiu";
  }
  // A caixa esvazia quando a CLI aceita. Se ela saiu agora, já tinha recebido.
  return (await ate((l) => l, PRAZO_DA_COLAGEM_MS)) === "prazo" ? "na-caixa" : "entregue";
}
