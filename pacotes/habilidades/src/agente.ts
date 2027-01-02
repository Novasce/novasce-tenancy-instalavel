// Um agente, aqui, é uma habilidade de um cérebro com a rotina que a chama. Levar a outro cérebro é
// fazer nascer lá o texto e a hora, e mais nada: o que vai se monta campo por campo, nunca por cópia.
import type { Arquivos } from "@novasce/pastas";
import { procurarDados, type Achado, type DoPrimeiro } from "./dados";
import { PASTA_DAS_HABILIDADES, type Habilidade } from "./disco";

/** O que se olha de uma rotina para saber se ela chama a habilidade. */
export interface RotinaQueChama {
  pedido: string;
  dias: number[];
  hora: string | null;
}

export interface Horario {
  dias: number[];
  hora: string | null;
}

export interface OQueVai {
  /** O nome da pasta que vai nascer. */
  pasta: string;
  texto: string;
  horarios: Horario[];
}

const escapar = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** O pedido nomeia o arquivo deste cérebro, ou diz "habilidade <nome>". */
export function chamaAHabilidade(pedido: string, raiz: string, h: Pick<Habilidade, "pasta" | "caminho">): boolean {
  const p = pedido.normalize("NFC");
  const caminho = h.caminho.normalize("NFC");
  for (let i = p.indexOf(caminho); i >= 0; i = p.indexOf(caminho, i + 1)) if (p[i - 1] !== "/" || p.slice(0, i - 1).endsWith(raiz.normalize("NFC"))) return true;
  // Com o caminho de outro lugar no pedido, o nome sozinho não basta.
  return !p.includes(`${PASTA_DAS_HABILIDADES}/`) && new RegExp(`(?<!\\p{L})habilidade\\s+["'“\`]?${escapar(h.pasta.normalize("NFC"))}(?![\\p{L}\\p{N}_-])`, "iu").test(p);
}

/** Só isto vai: o texto do SKILL.md, e o dia e a hora de cada rotina. */
export function oQueVai(h: Pick<Habilidade, "pasta" | "texto">, rotinas: RotinaQueChama[]): OQueVai {
  return { pasta: h.pasta, texto: h.texto ?? "", horarios: rotinas.map((r) => ({ dias: [...r.dias], hora: r.hora })) };
}

export interface Conferido {
  noNome: Achado[];
  noTexto: Achado[];
  /** Nada marcado, e há o que levar. */
  limpo: boolean;
}

export function conferir(vai: OQueVai, de: DoPrimeiro): Conferido {
  const noNome = procurarDados(vai.pasta, de);
  const noTexto = procurarDados(vai.texto, de);
  return { noNome, noTexto, limpo: !noNome.length && !noTexto.length && vai.pasta.trim() !== "" && vai.texto.trim() !== "" };
}

/** Com mais pastas que isto, olhar os nomes demora demais: a resposta diz que não está inteira. */
export const PASTAS_NO_MAXIMO = 5_000;
const DE_UMA_VEZ = 16;

export interface NomesDoCerebro {
  nomes: string[];
  /** Falso quando alguma pasta não abriu, ou há pastas demais: a procura não cobre tudo. */
  inteiro: boolean;
}

/**
 * Os nomes de tudo o que há no cérebro: arquivos, pastas, as outras habilidades e o que mais há na
 * pasta desta. `lista` é a das Notas, sem nada a ignorar; repositório de código entra só pelo nome.
 */
export async function nomesDoCerebro(arquivos: Arquivos, raiz: string, pasta: string, lista: { pastas: string[]; fechadas: number; cortou: boolean }): Promise<NomesDoCerebro> {
  const nomes = new Set<string>();
  let inteiro = lista.fechadas === 0 && !lista.cortou && lista.pastas.length <= PASTAS_NO_MAXIMO;
  const dela = `${PASTA_DAS_HABILIDADES}/${pasta}`;
  const olhar = ["", PASTA_DAS_HABILIDADES, dela, ...lista.pastas.slice(0, PASTAS_NO_MAXIMO)];
  for (let i = 0; i < olhar.length; i += DE_UMA_VEZ) {
    await Promise.all(
      olhar.slice(i, i + DE_UMA_VEZ).map(async (rel) => {
        try {
          for (const e of await arquivos.listar(rel ? `${raiz}/${rel}` : raiz)) if (!e.nome.startsWith(".") && !(rel === PASTA_DAS_HABILIDADES && e.nome === pasta)) nomes.add(e.nome);
        } catch {
          inteiro = false;
        }
      }),
    );
  }
  return { nomes: [...nomes], inteiro };
}
