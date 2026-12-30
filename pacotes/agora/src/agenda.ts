// A agenda do dia (`GET /agenda/compromissos`): o próximo pelo relógio daqui, a hora
// no fuso da resposta e o que o clique abre.
import { dia, fusoValido, hora, instante, objeto, texto } from "./hora";

export interface Compromisso {
  id: string;
  fonte: "tenancy" | "google" | "outra";
  titulo: string;
  inicio: number;
  fim: number | null;
  diaInteiro: boolean;
  lugar: string | null;
  link: string | null;
  taskId: string | null;
  reuniao: boolean;
  conflito: boolean;
}
export interface DiaDaAgenda {
  dia: string;
  feriado: string | null;
  itens: Compromisso[];
}
export interface GoogleDaAgenda {
  /** Estado novo no futuro é "outro": nem convite para ligar, nem nota de falha. */
  estado: "sem" | "ligada" | "falhou" | "outro";
  falha: string | null;
  lidoEm: number | null;
}
export interface Agenda {
  fuso: string;
  google: GoogleDaAgenda;
  dias: DiaDaAgenda[];
}

function lerCompromisso(b: unknown): Compromisso[] {
  const i = objeto(b);
  const id = texto(i?.id);
  const inicio = instante(i?.inicio);
  if (!i || !id || inicio === null) return [];
  const link = texto(i.link);
  return [
    {
      id,
      fonte: i.fonte === "tenancy" || i.fonte === "google" ? i.fonte : "outra",
      titulo: texto(i.titulo) ?? "Sem título",
      inicio,
      fim: instante(i.fim),
      diaInteiro: i.diaInteiro === true,
      lugar: texto(i.lugar),
      link: link && hostDoLink(link) ? link : null,
      taskId: texto(i.taskId),
      reuniao: i.reuniao === true,
      conflito: i.conflito === true,
    },
  ];
}

export function lerAgenda(bruto: unknown): Agenda | null {
  const d = objeto(bruto);
  if (!d) return null;
  const g = objeto(d.google);
  const estado = g?.estado;
  return {
    fuso: fusoValido(d.fuso),
    google: {
      estado: estado === "sem" || estado === "ligada" || estado === "falhou" ? estado : "outro",
      falha: texto(g?.falha),
      lidoEm: instante(g?.lidoEm),
    },
    dias: (Array.isArray(d.dias) ? d.dias : []).flatMap((b): DiaDaAgenda[] => {
      const x = objeto(b);
      return x ? [{ dia: texto(x.dia) ?? "", feriado: texto(x.feriado), itens: (Array.isArray(x.itens) ? x.itens : []).flatMap(lerCompromisso) }] : [];
    }),
  };
}

/** Sem hora de fim, o compromisso conta meia hora. */
const SEM_FIM = 30 * 60_000;
const acaba = (i: Compromisso) => i.fim ?? i.inicio + SEM_FIM;

/** O dia de hoje pelo relógio daqui; a leitura de ontem não vira hoje. */
export function hojeNaAgenda(a: Agenda, agora: number): DiaDaAgenda | null {
  const d = dia(agora, a.fuso);
  return a.dias.find((x) => x.dia === d) ?? null;
}

export function ordenados(itens: Compromisso[]): Compromisso[] {
  return [...itens].sort((a, b) => Number(b.diaInteiro) - Number(a.diaInteiro) || a.inicio - b.inicio);
}

export function proximo(itens: Compromisso[], agora: number): Compromisso | null {
  return ordenados(itens).find((i) => !i.diaInteiro && acaba(i) > agora) ?? null;
}

/** "agora", "em 25 min", "em 1h", "em 1h35". */
export function quando(i: Compromisso, agora: number): string {
  if (i.inicio <= agora) return "agora";
  const min = Math.ceil((i.inicio - agora) / 60_000);
  if (min < 60) return `em ${min} min`;
  const m = min % 60;
  return `em ${Math.floor(min / 60)}h${m ? String(m).padStart(2, "0") : ""}`;
}

/** Os outros do dia que ainda não acabaram. */
export function resto(itens: Compromisso[], p: Compromisso | null, agora: number): Compromisso[] {
  return ordenados(itens).filter((i) => i.id !== p?.id && (i.diaInteiro || acaba(i) > agora));
}

export function fraseDoResto(itens: Compromisso[], feriado: string | null, fuso: string): string {
  return [...(feriado ? [`Feriado: ${feriado}`] : []), ...itens.map((i) => (i.diaInteiro ? `Dia inteiro: ${i.titulo}` : `${hora(i.inicio, fuso)} ${i.titulo}`))].join(", ");
}

export function semProximo(itens: Compromisso[]): string {
  if (!itens.length) return "Nada marcado hoje";
  return itens.every((i) => i.diaInteiro) ? "Nada com hora hoje" : "Nada mais marcado hoje";
}

/**
 * O host de um link que pode abrir: só https, sem usuário antes do host (o golpe do
 * `https://conhecido@outro`), sem barra invertida, espaço nem caractere de controle.
 */
export function hostDoLink(link: string): string | null {
  const m = /^https:\/\/([^/?#]+)(?:[/?#]|$)/i.exec(link);
  // eslint-disable-next-line no-control-regex
  if (!m || /[\\\s\u0000-\u001f\u007f]/.test(link) || !/^[a-z0-9.-]+(:\d+)?$/i.test(m[1])) return null;
  return m[1].toLowerCase();
}

/** O endereço sem a parte que costuma levar a senha da sala. */
export function enderecoSemSegredo(link: string): string {
  return link.split(/[?#]/)[0];
}

export function onde(i: Compromisso): string {
  return [i.lugar, i.link ? hostDoLink(i.link) : null].filter(Boolean).join(", ");
}

/** O cartão do Tenancy abre a ficha no web; o de fora, o link dele. */
export function toque(i: Compromisso): { tipo: "web"; rota: string } | { tipo: "link"; url: string } | null {
  if (i.fonte === "tenancy" && i.taskId) return { tipo: "web", rota: `/tarefas/${encodeURIComponent(i.taskId)}` };
  return i.link && hostDoLink(i.link) ? { tipo: "link", url: i.link } : null;
}

const FALHAS: Record<string, [curta: string, inteira: string, pedeTroca: boolean]> = {
  "nao-achou": ["O Google não achou a agenda", "O Google não achou a sua agenda: o endereço mudou ou foi redefinido. Copie o endereço de novo em Minha conta.", true],
  recusou: ["O Google recusou o endereço", "O Google recusou o endereço da sua agenda. Copie o endereço secreto de novo em Minha conta.", true],
  formato: ["O endereço não é de uma agenda", "O endereço ligado não devolveu uma agenda no formato iCal. Copie o Endereço secreto no formato iCal em Minha conta.", true],
  demorou: ["O Google demorou", "O Google demorou a responder. A próxima leitura tenta de novo.", false],
  grande: ["A agenda do Google é grande demais", "A agenda do Google passou do tamanho que o Tenancy lê.", false],
};
const FALHA_GENERICA: (typeof FALHAS)[string] = ["A agenda do Google não respondeu agora", "A agenda do Google não respondeu agora.", false];

/** A falha do Google curta (a linha) e inteira (a dica), e se o conserto é trocar o endereço em Minha conta. */
export function falhaDoGoogle(g: GoogleDaAgenda, fuso: string): { curta: string; inteira: string; pedeTroca: boolean } | null {
  if (g.estado !== "falhou") return null;
  const [curta, inteira, pedeTroca] = g.falha && Object.hasOwn(FALHAS, g.falha) ? FALHAS[g.falha] : FALHA_GENERICA;
  return { curta, inteira: inteira + (g.lidoEm === null ? "" : ` O que aparece do Google é da leitura das ${hora(g.lidoEm, fuso)}.`), pedeTroca };
}
