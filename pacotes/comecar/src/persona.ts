// A nota da persona (`.ia/persona.md`) com o campo `nivel` do passo 2 do Começar.
import { lerCabecalho, semCRLF } from "./texto";

export const CAMINHO_DA_PERSONA = ".ia/persona.md";

export const NIVEIS = ["nuncaUsei", "navegador", "terminal"] as const;
export type Nivel = (typeof NIVEIS)[number];

/** Só os três, com a caixa exata; `Terminal` não é nível. */
export function nivelValido(valor: string | null | undefined): Nivel | null {
  return (NIVEIS as readonly string[]).includes(valor ?? "") ? (valor as Nivel) : null;
}

export interface Persona {
  nome: string;
  jeito: string;
  artigo: string;
  dono: string;
  nivel: Nivel | null;
}

interface Campo {
  chave: string;
  valor: string;
}

function campos(linhas: string[]): Campo[] {
  return linhas.map((linha) => {
    const i = linha.indexOf(":");
    return i < 0 ? { chave: linha, valor: "" } : { chave: linha.slice(0, i).trim(), valor: linha.slice(i + 1).trim() };
  });
}

/** Lê a nota com ou sem o nível; o fim de linha do Windows lê igual. */
export function lerPersona(nota: string): Persona {
  const cab = lerCabecalho(semCRLF(nota));
  const lista = cab ? campos(cab.linhas) : [];
  const valor = (chave: string) => lista.find((c) => c.chave === chave)?.valor ?? "";
  return {
    nome: valor("nome"),
    jeito: valor("jeito"),
    artigo: valor("artigo"),
    dono: valor("dono"),
    nivel: nivelValido(lista.find((c) => c.chave === "nivel")?.valor),
  };
}

/**
 * Escreve a nota com o nível dado (null tira o campo). Os outros campos e o texto
 * ficam como estavam; o `nivel` vai logo depois do `artigo`, só quando é um dos três.
 * Sai sempre com `\n`.
 */
export function escreverPersona(nota: string, nivel: Nivel | null): string {
  const texto = semCRLF(nota);
  const cab = lerCabecalho(texto);
  if (!cab) throw new Error("a nota da persona não tem o cabeçalho ---");
  const linhas = cab.linhas.filter((l) => campos([l])[0].chave !== "nivel");
  const valido = nivelValido(nivel);
  if (valido) {
    const artigo = linhas.findIndex((l) => campos([l])[0].chave === "artigo");
    linhas.splice(artigo < 0 ? linhas.length : artigo + 1, 0, `nivel: ${valido}`);
  }
  return ["---", ...linhas, "---", cab.resto].join("\n");
}

/** Lê o nível da nota e escreve de volta: o que um app que conhece o campo faz ao guardar. */
export function reescreverPersona(nota: string): string {
  return escreverPersona(nota, lerPersona(nota).nivel);
}
