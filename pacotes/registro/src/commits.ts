// O que a IA fez, lido do que ela mesma assinou no git: cada commit com o nome dela traz o
// antes e o depois de cada arquivo. Aqui se lê a saída do git e se decide, arquivo por
// arquivo, o que pode voltar. O Desfazer só toca no que ainda está como a IA deixou.

export type Ia = "claude" | "codex" | "agy";

/** Um arquivo mexido, pelos identificadores do git; `null` é o arquivo que não existe. */
export interface ArquivoMexido {
  caminho: string;
  antes: string | null;
  depois: string | null;
}

/** O que volta junto ou não volta: um arquivo, ou os dois nomes de um que só mudou de nome. */
export interface Peca {
  arquivos: ArquivoMexido[];
  /** Falso para o que não volta por aqui: atalho, submódulo, permissão trocada, nome que o git escreve entre aspas, foto e outro binário. */
  porAqui: boolean;
}

export interface Feito {
  /** O identificador do commit. */
  id: string;
  /** O commit de antes; `null` no primeiro da história. */
  pai: string | null;
  em: number;
  ia: Ia;
  titulo: string;
  pecas: Peca[];
}

const REGISTRO = "\u001e";
const CAMPO = "\u001f";
const ASSINATURA = "\u001d";

/** Os argumentos do `git log` que `lerFeitos` entende. `de` é o instante mais antigo que entra. */
export const argumentosDoLog = (de: number, quantos: number, ...onde: string[]): string[] => [
  "-c",
  "core.quotePath=false",
  "-c",
  "log.showRoot=true",
  "log",
  "--no-merges",
  "--no-color",
  "--no-ext-diff",
  "--no-show-signature",
  "--raw",
  "--numstat",
  "--no-abbrev",
  "-M100%",
  `--since=${new Date(de).toISOString()}`,
  `--max-count=${quantos}`,
  "--format=%x1e%H%x1f%P%x1f%ct%x1f%s%x1f%(trailers:key=Co-Authored-By,valueonly,separator=%x1d)%x1f",
  ...onde,
  "--",
];

/** Quem assinou, pelo endereço da ferramenta e não pelo nome: há gente que se chama Claude. */
export function iaDaAssinatura(assinaturas: string): Ia | null {
  for (const a of assinaturas.split(ASSINATURA)) {
    if (/@anthropic\.com>/i.test(a)) return "claude";
    if (/@openai\.com>/i.test(a)) return "codex";
    if (/gemini[\w-]*(\[bot\])?@|gemini@|^\s*gemini[\s-](cli|code[\s-]assist)\b.*<[^>]*noreply/i.test(a)) return "agy";
  }
  return null;
}

const ARQUIVO = /^100(644|755)$/;
const NADA = "000000";

function lerPeca(linha: string): Peca | null {
  const m = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])\d*\t([^]*)$/.exec(linha);
  if (!m) return null;
  const [, modoAntes, modoDepois, antes, depois, tipo, resto] = m;
  const nomes = resto.split("\t");
  // O arquivo que voltaria a existir com a permissão de executar nasceria sem ela.
  const comum = modoAntes === modoDepois ? ARQUIVO.test(modoAntes) : [modoAntes, modoDepois].every((x) => x === NADA || x === "100644");
  const porAqui = comum && nomes.every((n) => !n.startsWith('"'));
  if (tipo === "R") {
    const [de, para] = nomes;
    return {
      arquivos: [
        { caminho: de, antes, depois: null },
        { caminho: para, antes: null, depois },
      ],
      porAqui: porAqui && modoAntes === "100644",
    };
  }
  return { arquivos: [{ caminho: nomes[0], antes: modoAntes === NADA ? null : antes, depois: modoDepois === NADA ? null : depois }], porAqui };
}

/** Só os commits que uma IA assinou, na ordem em que o git os deu. */
export function lerFeitos(saida: string): Feito[] {
  return saida
    .split(REGISTRO)
    .slice(1)
    .flatMap((bloco) => {
      const [id, pais, segundos, titulo, assinaturas, resto = ""] = bloco.split(CAMPO);
      const ia = iaDaAssinatura(assinaturas ?? "");
      if (!ia) return [];
      const linhas = resto.split("\n");
      // O git conta as linhas de cada arquivo na mesma ordem; o traço no lugar do número é o binário.
      const binario = linhas.filter((l) => /^(\d+|-)\t(\d+|-)\t/.test(l)).map((l) => l.startsWith("-"));
      const pecas = linhas.flatMap((l) => lerPeca(l) ?? []).map((p, i) => (binario[i] ? { ...p, porAqui: false } : p));
      return [{ id, pai: pais.split(" ")[0] || null, em: Number(segundos) * 1000, ia, titulo, pecas }];
    });
}

export type Situacao =
  /** O disco está como a IA deixou: o Desfazer volta. */
  | "como-a-ia-deixou"
  /** O disco está como era antes dela: só o Refazer mexe. */
  | "como-era-antes"
  /** Outra mão passou depois: nada aqui toca. */
  | "mudou-depois"
  | "nao-volta-por-aqui";

/** O estado de uma peça. `noDisco` dá o identificador do arquivo de agora, `null` quando ele não existe. */
export function situacaoDaPeca(p: Peca, noDisco: (caminho: string) => string | null): Situacao {
  if (!p.porAqui) return "nao-volta-por-aqui";
  if (p.arquivos.every((a) => noDisco(a.caminho) === a.depois)) return "como-a-ia-deixou";
  if (p.arquivos.every((a) => noDisco(a.caminho) === a.antes)) return "como-era-antes";
  return "mudou-depois";
}

export interface OQueVolta {
  /** O botão que cabe agora; `null` quando nada volta nem se refaz. */
  acao: "desfazer" | "refazer" | null;
  /** Quantas peças o botão mexe, e as que ficam, com o porquê. */
  mexe: number;
  mudou: number;
  naoVolta: number;
}

/** O Desfazer enquanto algo ainda está como a IA deixou; depois dele, o Refazer. */
export function oQueVolta(situacoes: Situacao[]): OQueVolta {
  const n = (s: Situacao) => situacoes.filter((x) => x === s).length;
  const [volta, antes] = [n("como-a-ia-deixou"), n("como-era-antes")];
  return { acao: volta ? "desfazer" : antes ? "refazer" : null, mexe: volta || antes, mudou: n("mudou-depois"), naoVolta: n("nao-volta-por-aqui") };
}

const arquivos = (n: number) => `${n} ${n === 1 ? "arquivo" : "arquivos"}`;

/** O que o clique faz e o que ele deixa, escrito antes do clique. */
export function fraseDoQueVolta(v: OQueVolta): string {
  const fica = [
    v.mudou ? `${v.mexe ? v.mudou : arquivos(v.mudou)} ${v.mudou === 1 ? "mudou" : "mudaram"} depois` : "",
    v.naoVolta ? `${v.mexe || v.mudou ? v.naoVolta : arquivos(v.naoVolta)} não ${v.naoVolta === 1 ? "volta" : "voltam"} por aqui` : "",
  ].filter(Boolean).join(" e ");
  if (!v.acao) return fica ? `Fica como está: ${fica}.` : "Não mexeu em arquivo.";
  const faz = v.acao === "desfazer" ? `${arquivos(v.mexe)} ${v.mexe === 1 ? "volta" : "voltam"} ao que ${v.mexe === 1 ? "era" : "eram"}` : `Desfeito. Refazer devolve ${arquivos(v.mexe)}`;
  return `${faz}${fica ? `; ${fica} e ${v.mudou + v.naoVolta === 1 ? "fica" : "ficam"}` : ""}.`;
}
