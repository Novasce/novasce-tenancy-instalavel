// O período do relatório, no fuso deste computador: o dia, a semana (de segunda) ou o mês.
export type Alcance = "hoje" | "semana" | "mes";

export interface Periodo {
  alcance: Alcance;
  /** Inclusivo. */
  inicio: number;
  /** Exclusivo. */
  fim: number;
}

export const ALCANCES: { id: Alcance; rotulo: string }[] = [
  { id: "hoje", rotulo: "Hoje" },
  { id: "semana", rotulo: "Semana" },
  { id: "mes", rotulo: "Mês" },
];

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

export function periodoDe(quando: number, alcance: Alcance): Periodo {
  const d = new Date(quando);
  const [a, m, dia] = [d.getFullYear(), d.getMonth(), d.getDate()];
  const entre = (i: Date, f: Date): Periodo => ({ alcance, inicio: i.getTime(), fim: f.getTime() });
  if (alcance === "hoje") return entre(new Date(a, m, dia), new Date(a, m, dia + 1));
  if (alcance === "mes") return entre(new Date(a, m, 1), new Date(a, m + 1, 1));
  const segunda = dia - ((d.getDay() + 6) % 7);
  return entre(new Date(a, m, segunda), new Date(a, m, segunda + 7));
}

export const anterior = (p: Periodo): Periodo => periodoDe(p.inicio - 1, p.alcance);
export const proximo = (p: Periodo): Periodo => periodoDe(p.fim, p.alcance);
export const fechado = (p: Periodo, agora: number): boolean => agora >= p.fim;

/** Onde a tela abre: segunda até as 10h, na semana passada; dia 1 e 2, no mês passado; senão, hoje. */
export function aoAbrir(agora: number): Periodo {
  const d = new Date(agora);
  if (d.getDate() <= 2) return anterior(periodoDe(agora, "mes"));
  if (d.getDay() === 1 && d.getHours() < 10) return anterior(periodoDe(agora, "semana"));
  return periodoDe(agora, "hoje");
}

/** "segunda-feira, 19 de outubro", "12 a 18 de outubro", "outubro de 2026". */
export function rotuloDoPeriodo(p: Periodo): string {
  const i = new Date(p.inicio);
  const u = new Date(p.fim - 1);
  if (p.alcance === "hoje") return `${DIAS[i.getDay()]}, ${i.getDate()} de ${MESES[i.getMonth()]}`;
  if (p.alcance === "mes") return `${MESES[i.getMonth()]} de ${i.getFullYear()}`;
  const fim = `${u.getDate()} de ${MESES[u.getMonth()]}`;
  return i.getMonth() === u.getMonth() ? `${i.getDate()} a ${fim}` : `${i.getDate()} de ${MESES[i.getMonth()]} a ${fim}`;
}

export function estadoDoPeriodo(p: Periodo, agora: number): string {
  if (!fechado(p, agora)) return `até agora, ${relogio(agora)}`;
  return { hoje: "dia fechado", semana: "semana fechada", mes: "mês fechado" }[p.alcance];
}

const dois = (n: number) => String(n).padStart(2, "0");

export function relogio(quando: number): string {
  const d = new Date(quando);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** O começo do dia seguinte: soma um dia no calendário, não 24 horas. */
export function diaSeguinte(quando: number): number {
  const d = new Date(quando);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/** Quantos dias do calendário separam duas horas. */
export function diasEntre(de: number, ate: number): number {
  const dia = (q: number) => {
    const d = new Date(q);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  };
  return dia(ate) - dia(de);
}
