// A Review no Agora: o que a pessoa aceita e o que voltou para ela. A entrega simples se
// aceita daqui; devolver pede orientação escrita e é do Tenancy web.
import { linhasAutorizadas, papelDe, papelDoRegistro, type Eu } from "@novasce/tenancy";
import { item, type ItemDoAgora } from "./agora";
import { instante, objeto, texto } from "./hora";
import type { Opcao } from "./responder";

export interface Entrega {
  id: string;
  titulo: string;
  linha: string | null;
  /** Pode ser aceita daqui, por quem fecha (`entregaSimples`). */
  simples?: boolean;
  /** Quando foi entregue: outra entrega do mesmo cartão tem outra hora. */
  enviadaEm?: string | null;
}
export interface Devolvida extends Entrega {
  quando: number | null;
  quem: string | null;
  orientacao: string | null;
}

type QuemFecha = Eu & { fechaEmFeito?: string };

/** Quem leva a Feito: o que a API diz; sem ela dizer, quem é ADMIN em alguma linha. */
export function aceitaEntregas(eu: QuemFecha): boolean {
  if (eu.fechaEmFeito === "todas") return true;
  if (eu.fechaEmFeito === "nenhuma") return false;
  return linhasAutorizadas(eu).some((l) => papelDe(l.papel) === "ADMIN");
}

/**
 * O cartão que se aceita com um toque. Fica para a web a peça de conteúdo (aprovar é pôr no ar, com
 * as travas dela) e todo cartão que nasceu de um fato do sistema (`sourceKey`): a fatura vencida, a
 * proposta a cobrar. Se a API não disser de onde ele veio, também fica para a web.
 */
export function entregaSimples(c: Record<string, unknown>): boolean {
  return typeof c.kind === "string" && c.kind !== "TICKET" && c.kind !== "CONTEUDO" && c.sourceKey === null;
}

/** Esta pessoa leva a Feito um cartão desta linha? */
export function fechaNaLinha(c: { id: string; linha: string | null }, eu: QuemFecha): boolean {
  if (eu.fechaEmFeito === "nenhuma") return false;
  return eu.fechaEmFeito === "todas" || papelDoRegistro(eu, { id: c.id, product: c.linha === null ? null : { line: { slug: c.linha } } }) === "ADMIN";
}

/** O Aceitar, se esta pessoa fecha cartões na linha dele. Quem autoriza de verdade é a API. */
function aceitar(e: Entrega, eu: QuemFecha | null): Opcao[] {
  if (!e.simples || !eu || !fechaNaLinha(e, eu)) return [];
  return [{ rotulo: "Aceitar", oque: e.titulo, vai: "Aceita", feito: `Entrega aceita: ${e.titulo}.`, resposta: { tipo: "aceite", id: e.id, enviadaEm: e.enviadaEm ?? null } }];
}

function cartao(b: unknown, estados: string[]): (Entrega & { dono: string | null }) | null {
  const c = objeto(b);
  const id = texto(c?.id);
  if (!c || !id || c.kind === "TICKET" || c.archived === true || !estados.includes(String(c.status))) return null;
  return {
    id,
    titulo: texto(c.title) ?? "Sem título",
    linha: texto(objeto(objeto(c.product)?.line)?.slug),
    dono: texto(objeto(c.assignee)?.id) ?? texto(c.assigneeId),
  };
}

/** `GET /tasks?status=REVIEW`: o que espera o aceite. */
export function lerEntregas(bruto: unknown): Entrega[] | null {
  if (!Array.isArray(bruto)) return null;
  return bruto.flatMap((b) => {
    const c = cartao(b, ["REVIEW"]);
    return c ? [{ id: c.id, titulo: c.titulo, linha: c.linha, simples: entregaSimples(b as Record<string, unknown>), enviadaEm: texto((b as Record<string, unknown>).reviewSentAt) }] : [];
  });
}

/** `GET /tasks/review/blocos`: os devolvidos que são da pessoa. */
export function lerDevolvidas(bruto: unknown, eu: string): Devolvida[] | null {
  const d = objeto(bruto);
  if (!d || !Array.isArray(d.devolvidos)) return null;
  return d.devolvidos.flatMap((b) => {
    const x = objeto(b);
    const c = cartao(x?.task, ["BACKLOG", "FAZENDO"]);
    if (!x || !c || c.dono !== eu) return [];
    return [{ id: c.id, titulo: c.titulo, linha: c.linha, quando: instante(x.quando), quem: texto(objeto(x.quem)?.name), orientacao: texto(x.orientacao) }];
  });
}

interface Leitura {
  casa: string | null;
  vistoEm: number | null;
  semConexao: boolean;
  /** Quem lê: sem ela, ninguém aceita daqui. */
  eu?: QuemFecha;
}

/** Uma linha por linha da casa: "3 entregas para aceitar". Sem produto, a entrega é da Casa. */
export function dasEntregas(entregas: Entrega[], o: Leitura): ItemDoAgora[] {
  const porLinha = new Map<string | null, Entrega[]>();
  for (const e of entregas) {
    const slug = e.linha ?? o.casa;
    porLinha.set(slug, [...(porLinha.get(slug) ?? []), e]);
  }
  return [...porLinha].map(([slug, lista]) => {
    const n = lista.length;
    return item({
      id: `review-${slug ?? "sem"}`,
      tipo: "review",
      linha: slug,
      titulo: n === 1 ? "1 entrega para aceitar" : `${n} entregas para aceitar`,
      apoio: `Na Review: ${lista.slice(0, 3).map((e) => e.titulo).join(", ")}${n > 3 ? ` e mais ${n - 3}` : ""}`,
      verbo: n === 1 ? "Ver a entrega" : `Ver as ${n}`,
      leva: { tipo: "web", rota: "/tarefas/review" },
      esperaConexao: o.semConexao,
      vistoEm: o.vistoEm,
      respostas: n === 1 ? aceitar(lista[0], o.eu ?? null) : [],
    });
  });
}

/** As mesmas entregas, um cartão por linha. */
export function cadaEntrega(entregas: Entrega[], o: Leitura): ItemDoAgora[] {
  return entregas.map((e) =>
    item({
      id: `entrega-${e.id}`,
      tipo: "review",
      linha: e.linha ?? o.casa,
      titulo: e.titulo,
      apoio: "Na Review, espera o seu aceite.",
      verbo: "Abrir o cartão",
      leva: { tipo: "web", rota: `/tarefas/${encodeURIComponent(e.id)}` },
      esperaConexao: o.semConexao,
      vistoEm: o.vistoEm,
      respostas: aceitar(e, o.eu ?? null),
    }),
  );
}

export function dasDevolvidas(devolvidas: Devolvida[], o: Leitura): ItemDoAgora[] {
  return devolvidas.map((d) =>
    item({
      id: `voltou-${d.id}`,
      tipo: "cartao",
      linha: d.linha ?? o.casa,
      titulo: `Voltou da Review: ${d.titulo}`,
      apoio: d.orientacao ? `${d.quem ?? "Orientação"}: ${d.orientacao.replace(/\s+/g, " ")}` : "Voltou sem orientação escrita.",
      verbo: "Abrir o cartão",
      leva: { tipo: "web", rota: `/tarefas/${encodeURIComponent(d.id)}` },
      desde: d.quando ?? undefined,
      esperaConexao: o.semConexao,
      vistoEm: o.vistoEm,
    }),
  );
}
