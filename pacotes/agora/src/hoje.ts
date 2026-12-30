// O dia do Tenancy web (`GET /hoje/fecho`): o que ainda pede a pessoa vira linha do Agora.
import { item, type ItemDoAgora, type TipoDoAgora } from "./agora";
import { instante, objeto, texto } from "./hora";

export interface ItemDoHoje {
  id: string;
  titulo: string;
  fechado: boolean;
  texto: string;
}
export interface Hoje {
  dia: string;
  itens: ItemDoHoje[];
  fechadoEm: number | null;
}

/** O `data` da resposta; campo torto cai no padrão, item sem id cai sozinho. */
export function lerHoje(bruto: unknown): Hoje | null {
  const d = objeto(bruto);
  if (!d) return null;
  const itens = Array.isArray(d.itens) ? d.itens : [];
  return {
    dia: texto(d.dia) ?? "",
    fechadoEm: instante(d.fechadoEm),
    itens: itens.flatMap((b): ItemDoHoje[] => {
      const i = objeto(b);
      const id = texto(i?.id);
      return i && id ? [{ id, titulo: texto(i.titulo) ?? id, fechado: i.fechado === true, texto: typeof i.texto === "string" ? i.texto : "" }] : [];
    }),
  };
}

/** O que ficou, sem o "fica:" que a API põe na frente. */
function restoDe(i: ItemDoHoje): string {
  return i.texto.trim().replace(/^fica:/i, "").trim();
}

/** O que cada item do dia é no Agora. A espera fica fora (a Review vem do quadro), e o que o app não conhece também. */
const DO_DIA: Record<string, { tipo: TipoDoAgora; daCasa: boolean; verbo: string; rota: string }> = {
  dinheiro: { tipo: "dinheiro", daCasa: true, verbo: "Abrir a Semana", rota: "/financeiro/semana" },
  chamados: { tipo: "chamado", daCasa: false, verbo: "Abrir o Suporte", rota: "/support" },
  fila: { tipo: "chamado", daCasa: false, verbo: "Abrir o Suporte", rota: "/support" },
  funil: { tipo: "chamado", daCasa: true, verbo: "Abrir o Funil", rota: "/comercial/funil" },
  cartoes: { tipo: "cartao", daCasa: false, verbo: "Ver os cartões", rota: "/tarefas?pessoa=eu&de=hoje" },
  missao: { tipo: "cartao", daCasa: false, verbo: "Abrir o Quadro", rota: "/tarefas" },
};

export function doHoje(h: Hoje, o: { casa: string | null; vistoEm: number | null; semConexao: boolean }): ItemDoAgora[] {
  return h.itens.flatMap((i) => {
    const d = Object.hasOwn(DO_DIA, i.id) ? DO_DIA[i.id] : null;
    const resto = restoDe(i);
    if (!d || i.fechado || !resto) return [];
    const frase = resto[0].toUpperCase() + resto.slice(1);
    return [
      item({
        id: `hoje-${i.id}`,
        tipo: d.tipo,
        linha: d.daCasa ? o.casa : null,
        titulo: i.titulo,
        apoio: /[.!?]$/.test(frase) ? frase : `${frase}.`,
        verbo: d.verbo,
        leva: { tipo: "web", rota: d.rota },
        esperaConexao: o.semConexao,
        vistoEm: o.vistoEm,
      }),
    ];
  });
}

/** Os itens do dia que ainda não fecharam. */
export function ficaDoHoje(h: Hoje): string[] {
  return h.itens.filter((i) => !i.fechado).map((i) => i.id);
}
