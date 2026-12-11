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

/** Os valores que a persona antiga não tinha: o Mac lê a nota sem eles assim. */
export const PADROES_DA_PERSONA = { jeito: "direta e curta", artigo: "o" } as const;

/** Tira as aspas do valor (`"terminal"` é `terminal`). */
function semAspas(valor: string): string {
  const v = valor.trim();
  return v.length >= 2 && (v[0] === '"' || v[0] === "'") && v[v.length - 1] === v[0] ? v.slice(1, -1) : v;
}

/** A chave de primeiro nível da linha; linha recuada (dentro de outro campo) não tem chave. */
function chaveDe(linha: string): string | null {
  if (/^\s/.test(linha)) return null;
  const i = linha.indexOf(":");
  return i < 0 ? null : linha.slice(0, i).trim();
}

function campos(linhas: string[]): Campo[] {
  const lidos: Campo[] = [];
  for (const linha of linhas) {
    const chave = chaveDe(linha);
    if (chave !== null) lidos.push({ chave, valor: semAspas(linha.slice(linha.indexOf(":") + 1)) });
  }
  return lidos;
}

/** Lê a nota com ou sem o nível; o fim de linha do Windows lê igual. */
export function lerPersona(nota: string): Persona {
  const cab = lerCabecalho(semCRLF(nota));
  const lista = cab ? campos(cab.linhas) : [];
  const achado = (chave: string) => lista.find((c) => c.chave === chave)?.valor;
  const valor = (chave: string) => achado(chave) ?? "";
  return {
    nome: valor("nome"),
    jeito: achado("jeito") || PADROES_DA_PERSONA.jeito,
    artigo: achado("artigo") || PADROES_DA_PERSONA.artigo,
    dono: valor("dono"),
    nivel: nivelValido(lista.find((c) => c.chave === "nivel")?.valor),
  };
}

/**
 * Escreve a nota com o nível dado (null tira o campo). Os outros campos e o texto
 * ficam como estavam; o `nivel` vai logo depois do `artigo`, só quando é um dos três.
 * Só a chave `nivel` de primeiro nível muda. Sai sempre com `\n`.
 */
export function escreverPersona(nota: string, nivel: Nivel | null): string {
  const texto = semCRLF(nota);
  const valido = nivelValido(nivel);
  const cab = lerCabecalho(texto);
  // A nota escrita à mão, só com texto livre: ganha o cabeçalho e o texto vira o corpo.
  if (!cab) return valido ? `---\nnivel: ${valido}\n---\n\n${texto}` : texto;
  const linhas = cab.linhas.filter((l) => chaveDe(l) !== "nivel");
  if (valido) {
    const artigo = linhas.findIndex((l) => chaveDe(l) === "artigo");
    linhas.splice(artigo < 0 ? linhas.length : artigo + 1, 0, `nivel: ${valido}`);
  }
  return ["---", ...linhas, "---", cab.resto].join("\n");
}

/** Lê o nível da nota e escreve de volta: o que um app que conhece o campo faz ao guardar. */
export function reescreverPersona(nota: string): string {
  return escreverPersona(nota, lerPersona(nota).nivel);
}
