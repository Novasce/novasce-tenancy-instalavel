import { ForaDaRaiz } from "@novasce/pastas";

export type Sistema = "linux" | "windows";

const SEM_ESPACO = "o disco está sem espaço";
const SEM_PERMISSAO = "o sistema não deixa mexer neste arquivo";
const NAO_ESTA = "a pasta ou o arquivo não está mais lá";
const DO_LINUX: Record<string, string> = { 1: SEM_PERMISSAO, 2: NAO_ESTA, 13: SEM_PERMISSAO, 28: SEM_ESPACO, 30: "a pasta é só de leitura", 36: "o nome é comprido demais", 122: SEM_ESPACO };
const DO_WINDOWS: Record<string, string> = { 2: NAO_ESTA, 3: NAO_ESTA, 5: SEM_PERMISSAO, 19: "a pasta é só de leitura", 32: "outro programa está com o arquivo aberto", 33: "outro programa está com o arquivo aberto", 39: SEM_ESPACO, 112: SEM_ESPACO, 123: "o nome tem letra que o Windows não aceita", 206: "o nome é comprido demais" };

/** O erro da mão numa frase que a pessoa entende, sem o caminho nem o inglês do sistema. */
export function fraseDoErro(e: unknown, sistema: Sistema = "linux"): string {
  if (e instanceof ForaDaRaiz) return "é um atalho para fora das notas";
  const texto = e instanceof Error ? e.message : String(e);
  const numero = /\(os error (\d+)\)/.exec(texto)?.[1];
  const daqui = numero && (sistema === "windows" ? DO_WINDOWS : DO_LINUX)[numero];
  if (daqui) return daqui;
  if (numero) return `o sistema recusou (erro ${numero})`;
  if (texto.startsWith("não existe: ")) return "o arquivo não está mais lá";
  if (texto.startsWith("já existe: ")) return "já existe outro com esse nome";
  // A mão diz "caminho: motivo". O caminho é desta máquina, e a pessoa já sabe de que nota se fala.
  return texto.replace(/^(?:[A-Za-z]:)?[^:]*\/[^:]*: /, "");
}
