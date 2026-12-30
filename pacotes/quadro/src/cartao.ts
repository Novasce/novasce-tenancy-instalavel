// O cartão como o `GET /tasks` o devolve, e o que a linha dele mostra.
import { instante, objeto, texto } from "@novasce/agora";
import type { Cartao as DoPapel } from "@novasce/tenancy";
import { POR_PAGINA } from "./recorte";

export interface Resumido {
  id: string;
  nome: string;
}
export interface Cartao extends DoPapel {
  titulo: string;
  status: string;
  kind: string;
  responsavel: Resumido | null;
  produto: Resumido | null;
  cliente: Resumido | null;
  etiquetas: string[];
  /** O dia do prazo, AAAA-MM-DD. */
  prazo: string | null;
  /** O começo da reunião. */
  inicio: number | null;
  prioridade: string | null;
  prova: string | null;
  anexos: number;
  levouOrigem: string | null;
  arquivado: boolean;
}

export const ROTULO_DO_ESTADO: Record<string, string> = { BACKLOG: "Backlog", FAZENDO: "Fazendo", REVIEW: "Review", FEITO: "Feito" };
export const rotuloDoEstado = (s: string): string => ROTULO_DO_ESTADO[s] ?? "outra coluna";

/** Os tipos do filtro, na ordem do web, com o mesmo rótulo. */
export const TIPOS: Record<string, string> = {
  TAREFA: "Tarefa",
  FEATURE: "Feature",
  BUG: "Bug",
  MARKETING: "Marketing",
  CONTEUDO: "Conteúdo",
  REUNIAO: "Reunião",
  MARCO: "Marco",
  LEMBRETE: "Lembrete",
  TICKET: "Ticket",
  DEMO: "Demo",
  SITE: "Site",
  CONSULTORIA: "Consultoria",
  ERRO: "Erro",
};
export const rotuloDoTipo = (k: string): string => TIPOS[k] ?? (k ? k[0].toUpperCase() + k.slice(1).toLowerCase() : "Tarefa");

const PRIORIDADES: Record<string, string> = { URGENTE: "Urgente", ALTA: "Alta", NORMAL: "Normal", BAIXA: "Baixa" };
/** Sem prioridade é Normal, como no web. */
export const rotuloDaPrioridade = (p: string | null): string => PRIORIDADES[p ?? "NORMAL"] ?? "Normal";

export function resumido(bruto: unknown): Resumido | null {
  const o = objeto(bruto);
  const id = texto(o?.id);
  return o && id ? { id, nome: texto(o.name) ?? "sem nome" } : null;
}

/** Um cartão, ou null quando falta o que o identifica. */
export function lerCartao(bruto: unknown): Cartao | null {
  const c = objeto(bruto);
  const id = texto(c?.id);
  const status = texto(c?.status);
  if (!c || !id || !status) return null;
  const produto = resumido(c.product);
  const slug = texto(objeto(objeto(c.product)?.line)?.slug);
  const responsavel = resumido(c.assignee);
  const anexos = objeto(c._count)?.attachments;
  return {
    id,
    titulo: texto(c.title) ?? "Sem título",
    status,
    kind: texto(c.kind) ?? "TAREFA",
    responsavel,
    assigneeId: texto(c.assigneeId) ?? responsavel?.id ?? null,
    produto,
    product: produto ? { id: produto.id, ...(slug ? { line: { slug } } : {}) } : null,
    cliente: resumido(c.customer),
    etiquetas: Array.isArray(c.labels) ? c.labels.flatMap((e) => texto(e) ?? []) : [],
    prazo: instante(c.dueAt) === null ? null : String(c.dueAt).slice(0, 10),
    inicio: instante(c.startAt),
    prioridade: texto(c.priority),
    prova: texto(c.reviewProof),
    anexos: typeof anexos === "number" ? anexos : 0,
    levouOrigem: texto(c.reviewSentOrigem),
    arquivado: c.archived === true,
    visibleToUserIds: Array.isArray(c.visibleToUserIds) ? c.visibleToUserIds.filter((x): x is string => typeof x === "string") : [],
  };
}

/** Uma lista em que um item não se lê é resposta fora do formato, nunca uma lista menor. */
export function lerLista<T>(bruto: unknown, ler: (b: unknown) => T | null): T[] | null {
  if (!Array.isArray(bruto)) return null;
  const lidos = bruto.map(ler);
  return lidos.every((x) => x !== null) ? (lidos as T[]) : null;
}

export interface Pagina {
  cartoes: Cartao[];
  total: number;
  pagina: number;
  porPagina: number;
}

/** O corpo inteiro do `GET /tasks` com página: o total vem ao lado do `data`. */
export function lerPagina(corpo: unknown): Pagina | null {
  const d = objeto(corpo);
  const cartoes = lerLista(d?.data, lerCartao);
  if (!d || !cartoes) return null;
  const n = (v: unknown, senao: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : senao);
  return { cartoes, total: n(d.total, cartoes.length), pagina: Math.max(1, n(d.page, 1)), porPagina: Math.max(1, n(d.pageSize, POR_PAGINA)) };
}

export const quantasPaginas = (p: Pagina): number => Math.max(1, Math.ceil(p.total / p.porPagina));

/** "51 a 100 de 252"; vazia, "0 de 0". */
export function faixa(p: Pagina): string {
  if (!p.total || !p.cartoes.length) return `0 de ${p.total}`;
  const de = (p.pagina - 1) * p.porPagina + 1;
  return `${de} a ${de + p.cartoes.length - 1} de ${p.total}`;
}

export const atrasado = (c: Cartao, hoje: string): boolean => c.status !== "FEITO" && c.prazo !== null && c.prazo < hoje;

/** "24/11", com o ano quando não é o de agora, ou "sem prazo". */
export function prazoCurto(c: Cartao, hoje: string): string {
  if (!c.prazo) return "sem prazo";
  const [ano, mes, dia] = c.prazo.split("-");
  return ano === hoje.slice(0, 4) ? `${dia}/${mes}` : `${dia}/${mes}/${ano}`;
}

export const primeiroNome = (nome: string): string => nome.trim().split(/\s+/)[0];

/** Em Review, sem prova escrita e sem anexo. */
export const semProva = (c: Cartao): boolean => c.status === "REVIEW" && c.prova === null && c.anexos === 0;
