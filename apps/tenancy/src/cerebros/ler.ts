// O que a página dos cérebros mostra, lido do disco a cada abertura. Nada aqui grava.
import { listarHabilidades, type DoCerebro } from "@novasce/habilidades";
import { lerObsidian } from "@novasce/notas";
import type { Bancada } from "../bancada/bancada";
import { cerebrosDe, type Cerebro } from "../bancada/cerebros";
import { motivoDe } from "../pastas/comum";

/** Os arquivos de regras que as ferramentas procuram na pasta em que abrem. */
const DE_REGRAS = ["CLAUDE.md", "AGENTS.md", "GEMINI.md"];

export interface CerebroLido {
  c: Cerebro;
  /** A pasta existe no disco. */
  existe: boolean;
  /** `aoMenos`: há pastas que não abriram, ou notas demais para contar. */
  notas: { n: number; aoMenos: boolean } | { falhou: string };
  regras: string[];
  habilidades: DoCerebro | { falhou: string };
}

const ou = <T,>(p: Promise<T>): Promise<T | { falhou: string }> => p.catch((e: unknown) => ({ falhou: motivoDe(e) }));

async function lerUm(bancada: Bancada, c: Cerebro): Promise<CerebroLido> {
  const mao = bancada.mao.arquivos;
  const arquivos = mao.arquivos();
  const [lista, habilidades, regras] = await Promise.all([
    ou(lerObsidian(arquivos, c.raiz).then((o) => mao.notas().listar(c.raiz, o.ignorar))),
    ou(listarHabilidades(arquivos, c.raiz, bancada.mao.sistema)),
    Promise.all(DE_REGRAS.map(async (r) => ((await Promise.resolve(arquivos.existe(`${c.raiz}/${r}`)).catch(() => false)) ? [r] : []))),
  ]);
  const notas = "falhou" in lista ? lista : { n: lista.notas.length, aoMenos: lista.cortou || lista.fechadas > 0 };
  return { c, existe: "falhou" in lista || lista.existe, notas, regras: regras.flat(), habilidades };
}

/** Um cérebro que não se lê diz por quê, e os outros aparecem. */
export const lerCerebros = (bancada: Bancada): Promise<CerebroLido[]> => Promise.all(cerebrosDe(bancada.mao).filter((c) => c.raiz !== "").map((c) => lerUm(bancada, c)));

/** O caminho como a pessoa o lê, com a casa dela encurtada. */
export function comTil(caminho: string, home: string): string {
  const casa = home.replace(/\/+$/, "");
  return casa && (caminho === casa || caminho.startsWith(`${casa}/`)) ? `~${caminho.slice(casa.length)}` : caminho;
}

/** "a, b e c". */
export const emLista = (l: string[]): string => (l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l.at(-1)}` : (l[0] ?? ""));

/** "no Pessoal", "em Ateliê"; "do Pessoal", "de Ateliê". */
export const noCerebro = (c: Cerebro): string => (c.pessoal ? "no Pessoal" : `em ${c.nome}`);
export const doCerebro = (c: Cerebro): string => (c.pessoal ? "do Pessoal" : `de ${c.nome}`);
