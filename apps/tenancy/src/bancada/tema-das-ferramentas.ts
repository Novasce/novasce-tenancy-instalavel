// O tema da Novasce no Claude e no ChatGPT, nas sessões que o app abre. Só com o
// sim da pessoa, nos Ajustes: o app grava dois arquivos (claro e escuro) na pasta
// `themes` de cada ferramenta e abre a sessão nova com a opção que os usa. O resto
// da configuração da pessoa não muda, e a ferramenta aberta fora do app fica como
// estava. Desligar tira só os arquivos que ainda são iguais aos do app.
//
// Os quatro textos em `tema/` saíram do código do Tenancy para Mac: não se editam à mão.
import type { Arquivos } from "@novasce/pastas";
import type { MaoDoHost } from "../mao/tipos";
import type { ContaDoClaude } from "./contas";
import claudeClaro from "./tema/novasce-claro.json?raw";
import claudeEscuro from "./tema/novasce-escuro.json?raw";
import codexClaro from "./tema/novasce-claro.tmTheme?raw";
import codexEscuro from "./tema/novasce-escuro.tmTheme?raw";

/** O Gemini segue as cores do terminal do app: não precisa de arquivo. */
export type FerramentaComTema = "claude" | "codex";

/** Saindo: desligado, com os arquivos ainda em uso por uma sessão aberta. */
export type EscolhaDoTema = "desligado" | "ligado" | "saindo";

const TEXTOS: Record<FerramentaComTema, Record<string, string>> = {
  claude: { "novasce-claro.json": claudeClaro, "novasce-escuro.json": claudeEscuro },
  codex: { "novasce-claro.tmTheme": codexClaro, "novasce-escuro.tmTheme": codexEscuro },
};

export interface PastaDoTema {
  ferramenta: FerramentaComTema;
  pasta: string;
}

/** As pastas de configuração que ganham o tema: as duas de sempre e a de cada conta do Claude. */
export function pastasDoTema(home: string, contas: ContaDoClaude[]): PastaDoTema[] {
  return [{ ferramenta: "claude", pasta: `${home}/.claude` }, { ferramenta: "codex", pasta: `${home}/.codex` }, ...contas.map((c) => ({ ferramenta: "claude" as const, pasta: c.pasta }))];
}

/** `sem-pasta`: a ferramenta nunca abriu neste computador, e o app não cria a pasta dela. */
export type TemaGravado = "pronto" | "sem-pasta" | "falhou";

/** Grava o que falta. Um arquivo com o mesmo nome e outro texto é da pessoa: fica, e vale. */
export async function gravarTema(a: Arquivos, { ferramenta, pasta }: PastaDoTema): Promise<TemaGravado> {
  try {
    if (!(await a.existe(pasta))) return "sem-pasta";
    for (const [nome, texto] of Object.entries(TEXTOS[ferramenta])) {
      const caminho = `${pasta}/themes/${nome}`;
      if ((await a.lerDentro(pasta, caminho)) === null && !(await a.trocarDentro(pasta, caminho, null, texto))) return "falhou";
    }
    return "pronto";
  } catch {
    return "falhou";
  }
}

/** Apaga os arquivos do app; devolve os que não deu para tirar. O que a pessoa mudou fica. */
export async function tirarTema(a: Arquivos, pastas: PastaDoTema[]): Promise<string[]> {
  const ficaram: string[] = [];
  for (const { ferramenta, pasta } of pastas) {
    for (const [nome, texto] of Object.entries(TEXTOS[ferramenta])) {
      const caminho = `${pasta}/themes/${nome}`;
      try {
        if ((await a.lerDentro(pasta, caminho)) === texto) await a.apagarDentro(pasta, caminho);
      } catch {
        ficaram.push(caminho);
      }
    }
  }
  return ficaram;
}

/** O que entra na linha da sessão: a opção (duas palavras) e a conferência que roda antes da ferramenta. */
export interface TemaDaSessao {
  opcoes: [string, string];
  conferencia: string;
}

/**
 * A opção vale só nesta sessão. A conferência roda no /bin/sh com o ambiente que a
 * ferramenta vai ver: o perfil do shell da pessoa pode apontar para outra pasta, e
 * o Claude sem o arquivo cai calado no tema escuro. Sem ele, sobe sem a opção.
 */
export function temaDaSessao(ferramenta: FerramentaComTema, escuro: boolean): TemaDaSessao {
  const nome = escuro ? "novasce-escuro" : "novasce-claro";
  const [antes, arquivo] =
    ferramenta === "claude"
      ? ['[ -z "${CLAUDE_CODE_SAFE_MODE-}" ] && ', `\${CLAUDE_CONFIG_DIR-$HOME/.claude}/themes/${nome}.json`]
      : ["", `\${CODEX_HOME:-$HOME/.codex}/themes/${nome}.tmTheme`];
  return {
    opcoes: ferramenta === "claude" ? ["--settings", `{"theme":"custom:${nome}"}`] : ["-c", `tui.theme="${nome}"`],
    conferencia: `if ${antes}[ -f "${arquivo}" ]; then exec "$@"; fi; t=$1; shift 3; exec "$t" "$@"`,
  };
}

/** Só no Linux: no Windows não há /bin/sh para conferir, e o `.cmd` do npm não recebe aspas. */
export function temTema(sistema: MaoDoHost["sistema"], programa: string): programa is FerramentaComTema {
  return sistema === "linux" && Object.hasOwn(TEXTOS, programa);
}

/** O tema pronto para uma sessão que sobe; null quando não há pasta, arquivo ou opção na CLI. */
export async function prepararTema(mao: MaoDoHost, ferramenta: FerramentaComTema, escuro: boolean, conta?: ContaDoClaude): Promise<TemaDaSessao | null> {
  const pasta = conta?.pasta ?? `${mao.arquivos.home()}/.${ferramenta}`;
  if ((await gravarTema(mao.arquivos.arquivos(), { ferramenta, pasta })) !== "pronto") return null;
  const ajuda = await mao.cli.ajuda(ferramenta).catch(() => null);
  if (!ajuda || !("codigo" in ajuda) || ajuda.codigo !== 0) return null;
  return (ferramenta === "claude" ? /(^|\s)--settings\b/ : /(^|\s)-c\b/).test(ajuda.saida) ? temaDaSessao(ferramenta, escuro) : null;
}
