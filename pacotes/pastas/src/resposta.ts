// A resposta de alguém, colada pela pessoa: mora em `resposta.txt` na própria
// pasta, com a data, e vai embaixo do prompt ao copiar e ao abrir.
import { apagarSeAinda, type Arquivos } from "./arquivos";

export const ARQUIVO_DA_RESPOSTA = "resposta.txt";
const TITULO = "RESPOSTA (colada pelo app em ";

/** O prompt tem o bloco "RESPOSTA DELE", "RESPOSTA DA LIA", "RESPOSTA OU PEDIDO DELA". */
export function pedeResposta(prompt: string): boolean {
  return /^RESPOSTA( OU [A-ZÀ-Ú]+)? D(ELE|ELA|ELES|ELAS|O|A|OS|AS)(?![\p{L}\p{N}_])/mu.test(prompt);
}

/** O que a pessoa escreveu, sem a linha da data. */
export function corpoDaResposta(arquivo: string): string {
  return arquivo.startsWith(TITULO) ? arquivo.replace(/^[^\r\n]*/, "").replace(/^[\r\n]+|[\r\n]+$/g, "") : arquivo;
}

/** O arquivo como vai para o disco. `agora` é AAAA-MM-DDTHH:MM. */
export function textoDaResposta(corpo: string, agora: string): string {
  return `${TITULO}${agora.slice(8, 10)}/${agora.slice(5, 7)}/${agora.slice(0, 4)}, ${agora.slice(11, 16)})\n\n${corpo.trim()}\n`;
}

export function juntarResposta(prompt: string, resposta: string | null): string {
  if (!resposta?.trim()) return prompt;
  return `${prompt.replace(/[\r\n]+$/, "")}\n\n${resposta.replace(/^[\r\n]+|[\r\n]+$/g, "")}\n`;
}

export interface RespostaGravada {
  antes: string | null;
  /** Null: a resposta vazia apagou o arquivo. */
  depois: string | null;
}

/**
 * Grava a resposta (vazia apaga), só se o arquivo ainda é o `lido` ao abrir a
 * folha. Null: alguém mexeu nele, e nada mudou.
 */
export async function gravarResposta(arquivos: Arquivos, raiz: string, pasta: string, lido: string | null, corpo: string, agora: string): Promise<RespostaGravada | null> {
  // Gravar criaria a pasta de novo no lugar de onde ela saiu.
  if (!(await arquivos.existe(pasta))) throw new Error("a pasta mudou de lugar");
  if (lido?.includes("\uFFFD")) throw new Error("o resposta.txt tem letra que não dá para ler (não está em UTF-8)");
  const depois = corpo.trim() ? textoDaResposta(corpo, agora) : null;
  return (await trocarOuApagar(arquivos, raiz, `${pasta}/${ARQUIVO_DA_RESPOSTA}`, lido, depois)) ? { antes: lido, depois } : null;
}

/** Volta ao de antes, só se o arquivo ainda é o que foi gravado e a pasta não saiu do lugar. */
export async function desfazerResposta(arquivos: Arquivos, raiz: string, pasta: string, g: RespostaGravada): Promise<boolean> {
  return (await arquivos.existe(pasta)) && trocarOuApagar(arquivos, raiz, `${pasta}/${ARQUIVO_DA_RESPOSTA}`, g.depois, g.antes);
}

async function trocarOuApagar(arquivos: Arquivos, raiz: string, caminho: string, de: string | null, para: string | null): Promise<boolean> {
  if (para !== null) return arquivos.trocarDentro(raiz, caminho, de, para);
  return de === null ? (await arquivos.lerDentro(raiz, caminho)) === null : apagarSeAinda(arquivos, raiz, caminho, de);
}
