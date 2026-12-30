// A Review em três blocos: a aceitar, o que voltou e o que foi aceito em 7 dias.
import { instante, objeto, texto } from "@novasce/agora";
import { lerCartao, lerLista, primeiroNome, resumido, type Cartao } from "./cartao";
import { quemFez } from "./ficha";

export interface Devolvido {
  cartao: Cartao;
  quando: number | null;
  quem: string | null;
  orientacao: string | null;
}
export interface Aceita {
  cartao: Cartao;
  quando: number | null;
  pelaIA: boolean;
}
export interface Blocos {
  devolvidos: Devolvido[];
  aceitas: Aceita[];
  /** A conta do time vem do servidor, não da lista. */
  aceitas7d: number;
}

export const ROTA_A_ACEITAR = "/tasks?status=REVIEW&kindNot=TICKET&origem=1";
export const ROTA_DOS_BLOCOS = "/tasks/review/blocos";

/** "Do time" é o que alguém levou e espera resposta; o resto é da pessoa ou está sem responsável. */
export function dividir(cartoes: Cartao[], euId: string): { doTime: Cartao[]; suas: Cartao[] } {
  const naFila = cartoes.filter((c) => c.status === "REVIEW" && c.kind !== "TICKET" && !c.arquivado);
  const doTime = (c: Cartao) => !!c.assigneeId && c.assigneeId !== euId;
  return { doTime: naFila.filter(doTime), suas: naFila.filter((c) => !doTime(c)) };
}

export function lerBlocos(bruto: unknown): Blocos | null {
  const d = objeto(bruto);
  const com = <T>(ler: (b: Record<string, unknown>, cartao: Cartao) => T) => (b: unknown): T | null => {
    const x = objeto(b);
    const cartao = lerCartao(x?.task);
    return x && cartao ? ler(x, cartao) : null;
  };
  const devolvidos = lerLista(d?.devolvidos, com((x, cartao) => ({ cartao, quando: instante(x.quando), quem: resumido(x.quem)?.nome ?? null, orientacao: texto(x.orientacao)?.replace(/\s+/g, " ") ?? null })));
  const aceitas = lerLista(d?.aceitas, com((x, cartao) => ({ cartao, quando: instante(x.quando), pelaIA: x.origemDaEntrega === "IA" })));
  if (!d || !devolvidos || !aceitas) return null;
  return { devolvidos, aceitas, aceitas7d: typeof d.aceitas7d === "number" ? d.aceitas7d : aceitas.length };
}

export type Prova = { tipo: "link"; rotulo: string; url: string } | { tipo: "texto" | "anexos" | "sem"; rotulo: string };

/** O link encurtado, o texto, os anexos ou "sem prova". Só http e https viram link. */
export function provaNaLinha(c: Cartao): Prova {
  if (c.prova) {
    const url = /^https?:\/\/\S+$/i.test(c.prova) ? encurtar(c.prova) : null;
    return url ? { tipo: "link", rotulo: url, url: c.prova } : { tipo: "texto", rotulo: c.prova.replace(/\s+/g, " ") };
  }
  if (!c.anexos) return { tipo: "sem", rotulo: "sem prova" };
  return { tipo: "anexos", rotulo: c.anexos === 1 ? "1 anexo" : `${c.anexos} anexos` };
}

/** "github.com/…/pull/8": o domínio e o fim do caminho. */
function encurtar(endereco: string): string | null {
  const m = /^https?:\/\/(?:[^/?#@]*@)?([^/?#:@]+)(?::\d+)?([^?#]*)/i.exec(endereco);
  if (!m) return null;
  const host = m[1].toLowerCase().replace(/^www\./, "");
  const partes = m[2].split("/").filter(Boolean);
  return partes.length <= 2 ? [host, ...partes].join("/") : `${host}/…/${partes.slice(-2).join("/")}`;
}

/** "levada por Rui" ou "levada pela IA de Rui". */
export function quemLevou(c: Cartao): string {
  if (c.levouOrigem === "IA") return `levada ${quemFez("IA", c.responsavel?.nome ?? null)}`;
  return c.responsavel ? `levada por ${primeiroNome(c.responsavel.nome)}` : "sem responsável";
}

/** "há 5 min", "há 3 h", "há 1 dia". */
export function desde(quando: number | null, agora: number): string {
  if (quando === null) return "";
  const min = Math.max(1, Math.floor((agora - quando) / 60_000));
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.floor(min / 60)} h`;
  const dias = Math.floor(min / 1440);
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}
