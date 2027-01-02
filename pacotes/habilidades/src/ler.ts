// O que um SKILL.md diz: o nome, a frase e os passos. O arquivo é de qualquer origem, e quase
// sempre escrito à mão: o que não tem a forma esperada vira um aviso, nunca um erro.

export interface Lida {
  /** O `name` do cabeçalho; null quando não há. */
  nome: string | null;
  /** A `description`, ou o primeiro parágrafo do texto. */
  frase: string;
  /** Os passos numerados, quando o arquivo os traz. */
  passos: string[];
  /** O que o arquivo não tem, dito para a pessoa; null quando está inteiro. */
  aviso: string | null;
}

export const PASSOS_NO_MAXIMO = 20;
const LETRAS_DO_PASSO = 180;

const umaLinha = (t: string): string => t.replace(/\s+/g, " ").trim();
const cortado = (t: string, letras: number): string => ([...t].length > letras ? `${[...t].slice(0, letras - 1).join("").trimEnd()}…` : t);

/** Sem as marcas do Markdown que só enfeitam: negrito, código e o endereço do link. */
const semMarcas = (t: string): string => umaLinha(t.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|`/g, ""));

function valorDe(primeira: string, resto: string[]): string {
  const v = primeira.trim();
  const inteiro = umaLinha([/^[>|][+-]?$/.test(v) ? "" : v, ...resto].join(" "));
  if (/^".*"$/.test(inteiro)) {
    try {
      return umaLinha(String(JSON.parse(inteiro)));
    } catch {
      return inteiro.slice(1, -1);
    }
  }
  return /^'.*'$/.test(inteiro) ? inteiro.slice(1, -1).replace(/''/g, "'") : inteiro;
}

/** Os campos de primeiro nível do cabeçalho. O recuo continua o campo de cima. */
function campos(linhas: string[]): Map<string, string> {
  const achados = new Map<string, { primeira: string; resto: string[] }>();
  let atual: { primeira: string; resto: string[] } | null = null;
  for (const l of linhas) {
    const m = /^([A-Za-z][\w-]*):(?:\s+(.*))?$/.exec(l);
    if (m) {
      atual = { primeira: m[2] ?? "", resto: [] };
      if (!achados.has(m[1].toLowerCase())) achados.set(m[1].toLowerCase(), atual);
    } else if (/^\s/.test(l) && atual) atual.resto.push(l);
  }
  return new Map([...achados].map(([k, v]) => [k, valorDe(v.primeira, v.resto)]));
}

/** A primeira lista numerada do texto, ou os títulos numerados, quando são eles os passos. */
function passosDe(linhas: string[]): string[] {
  const daLista: string[] = [];
  const dosTitulos: string[] = [];
  let acabou = false;
  let todosUm = false;
  let cerca: string | null = null;
  for (const l of linhas) {
    const marca = /^\s*(```+|~~~+)/.exec(l)?.[1].slice(0, 3);
    if (marca && (cerca === null || cerca === marca)) {
      cerca = cerca ? null : marca;
      continue;
    }
    if (cerca) continue;
    const titulo = /^#{2,4}\s+(?:passo\s+)?\d+\s*[.:)]?\s+(.+)$/i.exec(l);
    if (titulo) dosTitulos.push(titulo[1]);
    if (/^#{1,6}\s/.test(l)) acabou = acabou || daLista.length > 0;
    const item = /^ {0,3}(\d+)[.)]\s+(.+)$/.exec(l);
    if (!item || acabou) continue;
    // Outro 1 depois do primeiro é outra lista, menos quando todos são 1, que o Markdown conta sozinho.
    if (item[1] === "1" && daLista.length > 1 && !todosUm) acabou = true;
    else {
      todosUm = item[1] === "1" && (daLista.length === 0 || todosUm);
      daLista.push(item[2]);
    }
  }
  return (dosTitulos.length > 1 ? dosTitulos : daLista).slice(0, PASSOS_NO_MAXIMO).map((p) => cortado(semMarcas(p), LETRAS_DO_PASSO));
}

export function lerHabilidade(texto: string): Lida {
  const linhas = texto.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const abre = linhas[0]?.trimEnd() === "---";
  const fecha = abre ? linhas.findIndex((l, i) => i > 0 && l.trimEnd() === "---") : -1;
  const cabeca = fecha > 0 ? campos(linhas.slice(1, fecha)) : new Map<string, string>();
  const corpo = fecha > 0 ? linhas.slice(fecha + 1) : linhas;
  const nome = cabeca.get("name") || null;
  const descricao = cabeca.get("description") || "";
  const paragrafo = corpo.find((l) => l.trim() && !/^\s*(#|---|```|~~~|[-*>]\s|\d+[.)]\s)/.test(l)) ?? "";
  const falta = [nome ? "" : "o nome", descricao ? "" : "a frase"].filter(Boolean).join(" e ");
  return {
    nome,
    frase: semMarcas(descricao || paragrafo),
    passos: passosDe(corpo),
    aviso: !texto.trim() ? "O arquivo está vazio." : abre && fecha < 0 ? "O cabeçalho do arquivo abre e não fecha." : !abre ? "O arquivo não tem o cabeçalho com o nome e a frase." : falta ? `Falta ${falta} no cabeçalho do arquivo.` : null,
  };
}
