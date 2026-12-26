// A passagem ao fechar: o que apareceu em `continuar/` desde que a sessão abriu.
// Pode ter vindo de outra sessão aberta ao mesmo tempo, então a tela diz só isso.
import { pastasEm } from "@novasce/pastas";
import type { MaoDoHost } from "../mao/tipos";

/** O brain dono de `continuar/`: o espaço em que a sessão está, senão o da pessoa. */
export function brainDaPasta(mao: MaoDoHost, pasta: string): string {
  const dentro = (b: string) => pasta === b || pasta.startsWith(`${b}/`);
  return mao.arquivos.espacos().find(dentro) ?? mao.arquivos.brain();
}

export async function paraContinuarDe(mao: MaoDoHost, pasta: string): Promise<string[]> {
  const brain = brainDaPasta(mao, pasta);
  const arquivos = mao.arquivos.arquivos();
  const [prontas, espera] = await Promise.all([pastasEm(arquivos, `${brain}/continuar/a-continuar`), pastasEm(arquivos, `${brain}/continuar/em-espera`)]);
  return [...prontas, ...espera];
}

/** As pastas novas desde a abertura; null quando não dá para saber. */
export async function passagemDe(mao: MaoDoHost, s: { pasta: string; paraContinuarAntes?: string[] }): Promise<string[] | null> {
  if (!s.paraContinuarAntes) return null;
  const antes = new Set(s.paraContinuarAntes);
  return paraContinuarDe(mao, s.pasta).then(
    (agora) => agora.filter((n) => !antes.has(n)),
    () => null,
  );
}

export function fraseDaPassagem(novas: string[] | null | undefined): string {
  if (!novas) return "";
  if (novas.length === 0) return " Nada novo em Para continuar desde que ela abriu.";
  if (novas.length === 1) return ` Em Para continuar apareceu: ${novas[0]}.`;
  return ` Em Para continuar apareceram ${novas.length} pastas.`;
}
