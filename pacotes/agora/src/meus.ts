// Os cartões da pessoa em Backlog e Fazendo, no Agora: o que dá para começar daqui e o que
// dá para levar a Feito quando a sessão dele termina. Nada sai daqui sem o toque da pessoa.
import { papelDoRegistro, type Eu } from "@novasce/tenancy";
import { item, type ItemDoAgora } from "./agora";
import { dia, objeto, texto } from "./hora";
import type { Opcao } from "./responder";
import { entregaSimples, fechaNaLinha } from "./review";

export interface Meu {
  id: string;
  titulo: string;
  linha: string | null;
  status: "BACKLOG" | "FAZENDO";
  /** O dia do prazo, AAAA-MM-DD. */
  prazo: string | null;
  /** Nasceu à mão: cartão de fatura, proposta ou cobrança não muda de coluna daqui. */
  livre: boolean;
  /** Livre, e sem as travas de publicação da peça de conteúdo. */
  simples: boolean;
}

/** Quantos cartões aparecem sem sessão: o resto está no Quadro. */
export const CARTOES_A_VISTA = 3;

/** A mesma lista do Quadro, só com os da pessoa que não foram entregues. */
export const rotaDosMeus = (eu: string): string => `/tasks?assigneeId=${encodeURIComponent(eu)}&kindNot=TICKET&page=1&pageSize=50&origem=1&status=BACKLOG%2CFAZENDO&sort=prazo&dir=asc`;

/** O cartão que nasceu de um fato do sistema, ou que a API não diz de onde veio, se resolve na web. */
export const nasceuLivre = (c: Record<string, unknown>): boolean => typeof c.kind === "string" && c.kind !== "TICKET" && c.sourceKey === null;

export function lerMeus(bruto: unknown, eu: string): Meu[] | null {
  if (!Array.isArray(bruto)) return null;
  return bruto.flatMap((b): Meu[] => {
    const c = objeto(b);
    const id = texto(c?.id);
    const status = c?.status;
    if (!c || !id || c.kind === "TICKET" || c.archived === true || (status !== "BACKLOG" && status !== "FAZENDO")) return [];
    // A rota traz também os cartões em que ela só colabora.
    if ((texto(c.assigneeId) ?? texto(objeto(c.assignee)?.id)) !== eu) return [];
    return [{ id, titulo: (texto(c.title) ?? "Sem título").replace(/\s+/g, " "), linha: texto(objeto(objeto(c.product)?.line)?.slug), status, prazo: /^\d{4}-\d{2}-\d{2}/.exec(texto(c.dueAt) ?? "")?.[0] ?? null, livre: nasceuLivre(c), simples: entregaSimples(c) }];
  });
}

/** Os papéis que movem cartão: os mesmos do Quadro (`porQueNaoMove`). Quem autoriza de verdade é a API. */
const MOVEM = ["ADMIN", "FINANCEIRO", "SUPPORT", "DEV", "MARKETING"];
const registro = (c: Meu) => ({ id: c.id, product: c.linha === null ? null : { line: { slug: c.linha } } });

/** Dá para abrir uma sessão deste cartão daqui? */
export const podeComecar = (c: Meu, eu: Eu): boolean => c.livre && MOVEM.includes(papelDoRegistro(eu, registro(c)) ?? "");

/** Levar a Fazendo; null quando já está lá ou não é daqui. */
export const paraFazendo = (c: Meu, eu: Eu): Opcao | null =>
  c.status === "BACKLOG" && podeComecar(c, eu) ? { rotulo: "Levar para Fazendo", oque: c.titulo, vai: "O cartão vai para Fazendo", feito: `Foi para Fazendo: ${c.titulo}.`, resposta: { tipo: "comecar", id: c.id } } : null;

/** Levar a Feito o que está em Fazendo, para quem fecha cartões na linha dele. */
export const paraFeito = (c: Meu, eu: Eu): Opcao | null =>
  c.status === "FAZENDO" && c.simples && fechaNaLinha(c, eu) ? { rotulo: "Levar para Feito", oque: c.titulo, vai: "O cartão vai para Feito", feito: `Foi para Feito: ${c.titulo}. O time já vê na web.`, resposta: { tipo: "feito", id: c.id } } : null;

function prazoEscrito(prazo: string | null, hoje: string): string {
  if (!prazo) return "";
  const dm = `${prazo.slice(8)}/${prazo.slice(5, 7)}`;
  return prazo === hoje ? ", para hoje" : prazo < hoje ? `, venceu em ${dm}` : `, para ${dm}`;
}

/** Um cartão da pessoa na parte Do Quadro. */
export function doMeu(c: Meu, o: { casa: string | null; vistoEm: number | null; semConexao: boolean; agora: number }): ItemDoAgora {
  return item({
    id: `meu-${c.id}`,
    tipo: "cartao",
    linha: c.linha ?? o.casa,
    titulo: c.titulo,
    apoio: `Em ${c.status === "BACKLOG" ? "Backlog" : "Fazendo"}${prazoEscrito(c.prazo, dia(o.agora))}.`,
    verbo: "Abrir o cartão",
    leva: { tipo: "web", rota: `/tarefas/${encodeURIComponent(c.id)}` },
    esperaConexao: o.semConexao,
    vistoEm: o.vistoEm,
  });
}

/**
 * Os que aparecem: todo cartão com sessão e, dos outros, os primeiros até completar três, na ordem da
 * lista. Começar um que já está à vista não muda nenhum de lugar.
 */
export function aVista(cartoes: Meu[], comSessao: ReadonlySet<string>): Meu[] {
  let vagas = CARTOES_A_VISTA - cartoes.filter((c) => comSessao.has(c.id)).length;
  return cartoes.filter((c) => comSessao.has(c.id) || vagas-- > 0);
}

/** O pedido que a sessão recebe: só o título, numa linha, e qual é o cartão. */
export const pedidoDoCartao = (c: Pick<Meu, "id" | "titulo">): string =>
  `Vamos fazer: ${[...c.titulo].slice(0, 200).join("")}\n\nÉ um cartão do Quadro, no Tenancy (${c.id}). Se você alcança o Tenancy, leia o cartão antes de começar; se não, me pergunte o que falta saber. Não mude o cartão de coluna: quem faz isso sou eu.`;
