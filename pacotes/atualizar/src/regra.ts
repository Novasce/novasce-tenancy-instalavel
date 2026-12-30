// A regra da atualização, sem tela e sem sistema: em que ponto está, o que cada
// notícia da mão muda e quando a faixa do pé aparece. Nada aqui instala sozinho.
import { maisNova } from "@novasce/tenancy";

/**
 * Como este sistema se atualiza. `ao-fechar` (Windows): baixa em segundo plano e só entra quando a pessoa manda fechar.
 * `ao-lado` (Linux): o app avisa, a pessoa manda, a versão nova fica ao lado da aberta e vale ao reabrir.
 */
export type Modo = "ao-fechar" | "ao-lado";

/** O que esta montagem é. Sem canal (`modo` nulo), ela não recebe versão nova. */
export interface Montagem {
  modo: Modo | null;
  instalada: string;
}

export type Falha =
  | "sem-rede"
  /** A assinatura não confere: o pacote nunca é instalado. */
  | "origem"
  /** A versão nova pede ao sistema mais do que a de agora: só a loja, que mostra o que muda, instala. */
  | "permissao"
  /** O sistema, ou a pessoa na pergunta dele, não deixou. */
  | "negada"
  | "resposta"
  | "instalar";

export type Fase = "sem-canal" | "nao-conferida" | "conferindo" | "em-dia" | "disponivel" | "baixando" | "pronta" | "falhou";

export interface EstadoDaAtualizacao {
  fase: Fase;
  modo: Modo | null;
  instalada: string | null;
  /** A versão nova, de `disponivel` em diante. */
  versao: string | null;
  /** De 0 a 1; nulo enquanto o sistema não diz. */
  parte: number | null;
  falha: Falha | null;
  /** O passo que falhou, para o Tentar de novo. */
  passo: "conferir" | "baixar" | "instalar" | null;
  /** A pessoa pediu este passo: só então a falha comum aparece. */
  pedida: boolean;
  /** A versão que a pessoa deixou para depois: a faixa some, os Ajustes continuam oferecendo. */
  adiada: string | null;
  conferidaEm: number | null;
}

export type Noticia =
  | { tipo: "abriu"; montagem: Montagem }
  | { tipo: "conferindo"; pedida: boolean }
  /** `pronta`: a loja do sistema já a pôs ao lado. */
  | { tipo: "achou"; versao: string; pronta: boolean; em: number }
  | { tipo: "nada"; em: number }
  | { tipo: "baixando"; pedida: boolean }
  | { tipo: "andou"; parte: number | null }
  | { tipo: "baixou" }
  | { tipo: "falhou"; passo: "conferir" | "baixar" | "instalar"; falha: Falha }
  | { tipo: "depois" }
  | { tipo: "mostrar" };

export const POR_ABRIR: EstadoDaAtualizacao = {
  fase: "nao-conferida",
  modo: null,
  instalada: null,
  versao: null,
  parte: null,
  falha: null,
  passo: null,
  pedida: false,
  adiada: null,
  conferidaEm: null,
};

/** Dá para procurar versão nova agora? Pronta não procura de novo: a próxima abertura procura. */
export const podeConferir = (e: EstadoDaAtualizacao): boolean => e.modo !== null && !["conferindo", "baixando", "pronta"].includes(e.fase);
/** Dá para baixar? Pronta não baixa de novo, e a que falhou só com uma versão conhecida. */
export const podeBaixar = (e: EstadoDaAtualizacao): boolean => e.modo !== null && e.versao !== null && (e.fase === "disponivel" || (e.fase === "falhou" && e.passo === "baixar"));

export function passar(e: EstadoDaAtualizacao, n: Noticia): EstadoDaAtualizacao {
  const limpa = { falha: null, passo: null, parte: null };
  switch (n.tipo) {
    case "abriu":
      return { ...POR_ABRIR, ...n.montagem, fase: n.montagem.modo ? "nao-conferida" : "sem-canal" };
    case "conferindo":
      // Em segundo plano, a tela fica como está até a resposta chegar.
      return n.pedida ? { ...e, ...limpa, fase: "conferindo", pedida: true } : { ...e, pedida: false };
    case "achou":
      // Nunca desce, nem quando o canal volta atrás (CP-ATU-01).
      if (!maisNova(n.versao, e.instalada ?? "")) return { ...e, ...limpa, fase: "em-dia", versao: null, conferidaEm: n.em };
      return { ...e, ...limpa, fase: n.pronta ? "pronta" : "disponivel", versao: n.versao, conferidaEm: n.em };
    case "nada":
      return { ...e, ...limpa, fase: "em-dia", versao: null, conferidaEm: n.em };
    case "baixando":
      return { ...e, ...limpa, fase: "baixando", pedida: n.pedida, adiada: n.pedida ? null : e.adiada };
    case "andou":
      return e.fase === "baixando" ? { ...e, parte: n.parte === null ? null : Math.min(1, Math.max(e.parte ?? 0, n.parte)) } : e;
    case "baixou":
      return e.fase === "baixando" ? { ...e, ...limpa, fase: "pronta" } : e;
    case "falhou": {
      // O que a pessoa não pediu falha calado e tenta de novo depois; a origem recusada ela sempre vê.
      if (!e.pedida && n.falha !== "origem" && n.passo !== "instalar") return n.passo === "baixar" ? { ...e, ...limpa, fase: "disponivel" } : e;
      return { ...e, parte: null, fase: "falhou", falha: n.falha, passo: n.passo };
    }
    case "depois":
      return { ...e, adiada: e.versao, pedida: false };
    case "mostrar":
      return { ...e, adiada: null };
  }
}

/** O que a faixa do pé mostra agora; nulo, a faixa não aparece. */
export function faixaDe(e: EstadoDaAtualizacao): "disponivel" | "baixando" | "pronta" | "falhou" | null {
  if (e.versao === null || e.adiada === e.versao) return null;
  if (e.fase === "pronta") return "pronta";
  if (e.fase === "disponivel") return e.modo === "ao-lado" ? "disponivel" : null;
  if (e.fase === "baixando") return e.pedida ? "baixando" : null;
  if (e.fase === "falhou") return e.passo !== "conferir" && (e.pedida || e.passo === "instalar") ? "falhou" : null;
  return null;
}
