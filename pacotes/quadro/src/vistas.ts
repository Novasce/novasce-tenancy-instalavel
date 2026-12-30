// As vistas do Quadro: as prontas da casa e as que a pessoa guardou no Tenancy web.
import { objeto, texto } from "@novasce/agora";
import { bate, limpo, type Recorte } from "./recorte";

export interface Vista {
  /** A chave da pronta ou o id da guardada. */
  id: string;
  nome: string;
  filtros: Recorte;
}
export interface Vistas {
  prontas: Vista[];
  guardadas: Vista[];
  abreSempre: string | null;
}

/** As mesmas da API: a tela não espera a leitura para mostrá-las. */
export const PRONTAS: Vista[] = [
  { id: "tudo", nome: "Tudo", filtros: {} },
  { id: "meus", nome: "Meus cartões", filtros: { pessoa: "eu" } },
  { id: "atrasados", nome: "Atrasados", filtros: { prazo: "atrasados" } },
  { id: "sem-responsavel", nome: "Sem responsável", filtros: { pessoa: "ninguem" } },
];
export const SO_AS_PRONTAS: Vistas = { prontas: PRONTAS, guardadas: [], abreSempre: "tudo" };

function lista(bruto: unknown, id: "chave" | "id"): Vista[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((b) => {
    const v = objeto(b);
    const chave = texto(v?.[id]);
    const nome = texto(v?.nome);
    return v && chave && nome ? [{ id: chave, nome, filtros: limpo(v.filtros) }] : [];
  });
}

/** O `data` do `GET /task-views`. */
export function lerVistas(bruto: unknown): Vistas | null {
  const d = objeto(bruto);
  if (!d) return null;
  const prontas = lista(d.prontas, "chave");
  return { prontas: prontas.length ? prontas : PRONTAS, guardadas: lista(d.guardadas, "id"), abreSempre: texto(d.abreSempre) };
}

/** A vista que bate com o recorte: a guardada primeiro, porque a pessoa deu nome a ela. */
export function vistaQueBate(v: Vistas, r: Recorte): Vista | null {
  return [...v.guardadas, ...v.prontas].find((x) => bate(x.filtros, r)) ?? null;
}

/** O recorte com que o Quadro abre. */
export function recorteQueAbre(v: Vistas): Recorte {
  return [...v.prontas, ...v.guardadas].find((x) => x.id === v.abreSempre)?.filtros ?? {};
}
