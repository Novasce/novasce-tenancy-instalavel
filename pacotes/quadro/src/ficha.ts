// O cartão aberto: a descrição com a lista de tarefas, os comentários e o histórico.
import { instante, objeto, texto } from "@novasce/agora";
import { lerCartao, lerLista, primeiroNome, resumido, rotuloDoEstado, type Cartao } from "./cartao";

export interface Ficha extends Cartao {
  descricao: string | null;
}
export interface Comentario {
  id: string;
  texto: string;
  quando: number | null;
  autorId: string | null;
  autor: string | null;
  origem: string | null;
  /** O cliente leu ou vai ler. */
  aoCliente: boolean;
}
export interface Comentarios {
  lista: Comentario[];
  total: number;
  /** Quantos ficaram antes do primeiro da lista. */
  anteriores: number;
}
export interface Movimento {
  id: string;
  texto: string;
  quando: number | null;
  quem: string;
}

export const ULTIMOS = 3;
export const POR_VEZ = 20;
export const COMENTARIO_MAX = 4000;

const id = encodeURIComponent;
export const rotaDaFicha = (cartao: string): string => `/tasks/${id(cartao)}`;
export const rotaDoHistorico = (cartao: string): string => `/tasks/${id(cartao)}/movimentos`;
export const rotaDosComentarios = (cartao: string, ultimos = ULTIMOS, antesDe?: string): string =>
  `/tasks/${id(cartao)}/comments?ultimos=${ultimos}&origem=1${antesDe ? `&antesDe=${id(antesDe)}` : ""}`;

export function lerFicha(bruto: unknown): Ficha | null {
  const c = lerCartao(bruto);
  if (!c) return null;
  const d = objeto(bruto)?.description;
  return { ...c, descricao: typeof d === "string" && d.trim() ? d.replace(/\r\n?/g, "\n").trimEnd() : null };
}

/** A pessoa, ou a IA dela: "pela IA de Lia". */
export function quemFez(origem: string | null, nome: string | null): string {
  if (origem === "IA") return nome ? `pela IA de ${primeiroNome(nome)}` : "pela IA";
  return nome ?? (origem === "PRODUTO" ? "de fora (cliente ou produto)" : "o sistema");
}

function lerComentario(bruto: unknown): Comentario | null {
  const c = objeto(bruto);
  const chave = texto(c?.id);
  if (!c || !chave || typeof c.content !== "string") return null;
  const autor = resumido(c.user) ?? resumido(c.author);
  return { id: chave, texto: c.content, quando: instante(c.createdAt), autorId: texto(c.userId) ?? autor?.id ?? null, autor: autor?.nome ?? null, origem: texto(c.origem), aoCliente: c.visibility === "CUSTOMER" };
}

/** O corpo inteiro do `GET /tasks/:id/comments?ultimos=N`. */
export function lerComentarios(corpo: unknown): Comentarios | null {
  const d = objeto(corpo);
  const lista = lerLista(d?.data, lerComentario);
  if (!d || !lista) return null;
  return { lista, total: typeof d.total === "number" ? d.total : lista.length, anteriores: typeof d.anteriores === "number" ? d.anteriores : 0 };
}

export const verAnteriores = (n: number): string => (n === 1 ? "Ver o comentário anterior" : `Ver os ${n} anteriores`);

/** "Fazendo → Review" ou "Nasceu em Backlog". */
export function lerMovimentos(bruto: unknown): Movimento[] | null {
  return lerLista(bruto, (b) => {
    const m = objeto(b);
    const chave = texto(m?.id);
    const para = texto(m?.para);
    if (!m || !chave || !para) return null;
    const de = texto(m.de);
    return { id: chave, texto: de ? `${rotuloDoEstado(de)} → ${rotuloDoEstado(para)}` : `Nasceu em ${rotuloDoEstado(para)}`, quando: instante(m.quando), quem: quemFez(texto(m.origem), resumido(m.quem)?.nome ?? null) };
  });
}

export type Trecho = { tipo: "texto"; texto: string } | { tipo: "item"; feito: boolean; texto: string; nivel: number };

/** A descrição em trechos: as linhas `- [ ]` e `- [x]` são a lista de tarefas; o resto é texto como veio. */
export function trechos(descricao: string): Trecho[] {
  const saida: Trecho[] = [];
  for (const linha of descricao.split("\n")) {
    const m = /^([ \t]*)[-*+] \[([ xX])\][ \t]+(.*)$/.exec(linha);
    const antes = saida[saida.length - 1];
    if (m) saida.push({ tipo: "item", feito: m[2] !== " ", texto: m[3].trim(), nivel: Math.min(3, Math.floor(m[1].replace(/\t/g, "  ").length / 2)) });
    else if (antes?.tipo === "texto") antes.texto += `\n${linha}`;
    else saida.push({ tipo: "texto", texto: linha });
  }
  return saida.flatMap((t): Trecho[] => {
    if (t.tipo === "item") return [t];
    const x = t.texto.replace(/^\n+|\s+$/g, "");
    return x ? [{ ...t, texto: x }] : [];
  });
}

/** "2 de 5 feitos", ou vazio quando não há lista. */
export function contaDaLista(t: Trecho[]): string {
  const itens = t.filter((x) => x.tipo === "item");
  return itens.length ? `${itens.filter((x) => x.feito).length} de ${itens.length} ${itens.length === 1 ? "feito" : "feitos"}` : "";
}
