// As duas frases do alto do Agora na cara nova: o que pede a pessoa e, embaixo, o resto.
// Conta em palavras até dez. "Nada espera você" só sai quando tudo o que se pede respondeu.
import type { EstadoDaLista } from "@novasce/agora";
import type { EstadoDaSessao } from "../bancada/bancada";

const NUMEROS = ["nenhuma", "uma", "duas", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];
const emPalavras = (n: number) => NUMEROS[n] ?? String(n);
const maiuscula = (t: string) => t.slice(0, 1).toUpperCase() + t.slice(1);
const conta = (n: number, um: string, varios: string) => `${emPalavras(n)} ${n === 1 ? um : varios}`;

/** A palavra do meio vai na letra de destaque. */
export type Destaque = [antes: string, destaque: string, depois: string];

export const TRABALHA: ReadonlySet<EstadoDaSessao> = new Set(["trabalhando", "abrindo"]);

const DE_CADA_ESTADO: Record<EstadoDaLista | "fora", Destaque> = {
  lista: ["", "Agora", "."],
  vazio: ["", "Nada", " espera você."],
  carregando: ["", "Lendo", " o seu dia."],
  "sem-rede": ["Sem ", "conexão", "."],
  erro: ["O Tenancy não ", "respondeu", "."],
  "sem-permissao": ["O que é ", "daqui", "."],
  fora: ["Entre para ver o seu ", "dia", "."],
};

export interface OQueHa {
  estado: EstadoDaLista | "fora";
  /** Quantos itens a lista tem, e quantos deles são sessões daqui. */
  itens: number;
  daqui: number;
  /** O estado de cada sessão aberta; null quando as sessões não aparecem. */
  sessoes: EstadoDaSessao[] | null;
}

export function frasesDoAgora(o: OQueHa): { primeira: Destaque; segunda: string } {
  const quantas = (f: (e: EstadoDaSessao) => boolean) => o.sessoes?.filter(f).length ?? 0;
  const perguntam = quantas((e) => e === "pediu-permissao");
  const trabalham = quantas((e) => TRABALHA.has(e));
  const terminaram = quantas((e) => e === "terminou");
  const empresa = o.itens - o.daqui;
  const primeira: Destaque = perguntam
    ? ["", maiuscula(emPalavras(perguntam)), perguntam === 1 ? " sessão pergunta." : " sessões perguntam."]
    : o.itens
      ? ["", maiuscula(emPalavras(o.itens)), o.itens === 1 ? " coisa espera você." : " coisas esperam você."]
      : DE_CADA_ESTADO[o.estado];
  if (!o.sessoes) return { primeira, segunda: "" };
  // Depois de "Uma sessão pergunta", a segunda frase já não precisa dizer de quem fala.
  const de = (n: number, primeiro: boolean) => (primeiro && !perguntam ? (n === 1 ? "sessão " : "sessões ") : "");
  const partes = [
    ...(trabalham ? [conta(trabalham, `${de(1, true)}trabalha`, `${de(2, true)}trabalham`)] : []),
    ...(terminaram ? [conta(terminaram, `${de(1, !trabalham)}terminou`, `${de(2, !trabalham)}terminaram`)] : []),
  ];
  const segunda = partes.length
    ? maiuscula(`${partes.join(", e ")}.`)
    : perguntam
      ? empresa
        ? `Da empresa, ${conta(empresa, "coisa espera", "coisas esperam")} você.`
        : ""
      : o.sessoes.length
        ? "Nenhuma sessão trabalha agora."
        : "Nenhuma sessão aberta.";
  return { primeira, segunda };
}

/** "Esperam você: uma sessão e cinco coisas da empresa". Sem nada, só o nome da lista. */
export function resumoDaLista(itens: number, daqui: number): string {
  const empresa = itens - daqui;
  if (!itens) return "O que espera você";
  return `${itens === 1 ? "Espera" : "Esperam"} você: ${[...(daqui ? [conta(daqui, "sessão", "sessões")] : []), ...(empresa ? [conta(empresa, "coisa da empresa", "coisas da empresa")] : [])].join(" e ")}`;
}
