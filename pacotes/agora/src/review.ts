// A Review no Agora: o que a pessoa aceita e o que voltou para ela. Aceitar e
// devolver são do Tenancy web; daqui só se vai até lá.
import { linhasAutorizadas, papelDe, type Eu } from "@novasce/tenancy";
import { item, type ItemDoAgora } from "./agora";
import { instante, objeto, texto } from "./hora";

export interface Entrega {
  id: string;
  titulo: string;
  linha: string | null;
}
export interface Devolvida extends Entrega {
  quando: number | null;
  quem: string | null;
  orientacao: string | null;
}

/** Quem leva a Feito: o que a API diz; sem ela dizer, quem é ADMIN em alguma linha. */
export function aceitaEntregas(eu: Eu & { fechaEmFeito?: string }): boolean {
  if (eu.fechaEmFeito === "todas") return true;
  if (eu.fechaEmFeito === "nenhuma") return false;
  return linhasAutorizadas(eu).some((l) => papelDe(l.papel) === "ADMIN");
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
    return c ? [{ id: c.id, titulo: c.titulo, linha: c.linha }] : [];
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
