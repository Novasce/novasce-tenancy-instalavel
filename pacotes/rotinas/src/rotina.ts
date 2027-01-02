// A rotina: um pedido à IA com dia e hora. Nenhuma nasce ligada, e só quem a pessoa ligou
// tem hora de rodar. Aqui é só a conta; o relógio e a sessão são do app, com ele aberto.

export type IaDaRotina = "claude" | "codex" | "agy";

export interface Rotina {
  id: string;
  nome: string;
  /** O pedido, como a pessoa escreveria à IA. */
  pedido: string;
  /** Os dias da semana, 0 é domingo. */
  dias: number[];
  /** HH:MM; `null` enquanto a pessoa não disse. */
  hora: string | null;
  ia: IaDaRotina;
  /** A pasta em que a sessão abre. */
  pasta: string;
  ligada: boolean;
  /** Desde quando está ligada neste horário, AAAA-MM-DDTHH:MM: o que passou antes não roda. */
  desde: string | null;
  /** A última hora marcada que já foi atendida, para não rodar duas vezes. */
  atendida: string | null;
  /** O que aconteceu na última vez, para a tela. */
  ultima: string | null;
}

export const NOMES_DOS_DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;
export const UTEIS = [1, 2, 3, 4, 5];
export const TODOS = [0, 1, 2, 3, 4, 5, 6];
/** Quanto depois da hora marcada ela ainda roda; passou disso, espera a próxima. */
export const TOLERANCIA_MIN = 10;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATA = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
const iguais = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const diaDaSemana = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay();
const somar = (dia: string, n: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const diasEmOrdem = (dias: number[]) => [...new Set(dias)].filter((d) => TODOS.includes(d)).sort((a, b) => a - b);

/** O que falta para ligar; vazio quando ela está pronta. */
export function faltaPara(r: Rotina): string[] {
  return [...(r.pedido.trim() ? [] : ["o pedido"]), ...(r.dias.length ? [] : ["o dia"]), ...(r.hora ? [] : ["a hora"])];
}

/** Ligar é só daqui, e só pronta: sem o que falta, ela fica como está. */
export function ligar(r: Rotina, agora: string): Rotina {
  return faltaPara(r).length ? r : { ...r, ligada: true, desde: agora };
}

export const desligar = (r: Rotina): Rotina => ({ ...r, ligada: false, desde: null });

/** Mudar uma rotina ligada recomeça a conta: a hora nova que já passou hoje não roda. O que a deixa incompleta desliga. */
export function mudar(r: Rotina, m: Partial<Pick<Rotina, "nome" | "pedido" | "dias" | "hora" | "ia" | "pasta">>, agora: string): Rotina {
  const nova = { ...r, ...m, dias: diasEmOrdem(m.dias ?? r.dias) };
  if (!r.ligada) return nova;
  return faltaPara(nova).length ? desligar(nova) : { ...nova, desde: agora };
}

/** A cópia nasce desligada e sem história. */
export const duplicar = (r: Rotina, id: string): Rotina => ({ ...desligar(r), id, nome: `${r.nome}, cópia`, atendida: null, ultima: null });

/** A rotina de um agente levado a outro cérebro: do primeiro só vêm o dia e a hora. Nasce desligada e sem história. */
export const nascida = (r: Pick<Rotina, "id" | "nome" | "pedido" | "dias" | "hora" | "pasta">): Rotina => ({ id: r.id, nome: r.nome, pedido: r.pedido, dias: diasEmOrdem(r.dias), hora: r.hora, ia: "claude", pasta: r.pasta, ligada: false, desde: null, atendida: null, ultima: null });

/** A hora marcada que pede para rodar agora, ou `null`. `agora` é a hora da parede, AAAA-MM-DDTHH:MM. */
export function horaDeRodar(r: Rotina, agora: string): string | null {
  if (!r.ligada || !r.hora || !r.desde || faltaPara(r).length) return null;
  const dia = agora.slice(0, 10);
  const passou = minutos(agora.slice(11)) - minutos(r.hora);
  const marcada = `${dia}T${r.hora}`;
  if (!r.dias.includes(diaDaSemana(dia)) || passou < 0 || passou >= TOLERANCIA_MIN) return null;
  return marcada > r.desde && marcada !== r.atendida ? marcada : null;
}

/** A próxima hora marcada de uma rotina ligada. */
export function proximaVez(r: Rotina, agora: string): string | null {
  if (!r.ligada || !r.hora) return null;
  const hoje = agora.slice(0, 10);
  for (let n = 0; n <= 7; n++) {
    const dia = somar(hoje, n);
    if (r.dias.includes(diaDaSemana(dia)) && `${dia}T${r.hora}` > agora) return `${dia}T${r.hora}`;
  }
  return null;
}

export const horaCurta = (hora: string) => `${Number(hora.slice(0, 2))}h${hora.slice(3, 5) === "00" ? "" : hora.slice(3, 5)}`;

export function diasPorExtenso(dias: number[]): string {
  const d = diasEmOrdem(dias);
  if (!d.length) return "Sem dia";
  if (iguais(d, TODOS)) return "Todo dia";
  if (iguais(d, UTEIS)) return "Dias úteis";
  if (iguais(d, [0, 6])) return "Fim de semana";
  const nomes = d.map((x) => NOMES_DOS_DIAS[x]);
  if (nomes.length === 1) return `${d[0] === 0 || d[0] === 6 ? "Todo" : "Toda"} ${nomes[0]}`;
  const junto = `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
  return junto[0].toUpperCase() + junto.slice(1);
}

/** "hoje, às 9h", "amanhã, às 9h", "na sexta, às 16h30". */
export function quandoRoda(vez: string, agora: string): string {
  const dia = vez.slice(0, 10);
  const hoje = agora.slice(0, 10);
  const semana = diaDaSemana(dia);
  const nome = dia === hoje ? "hoje" : dia === somar(hoje, 1) ? "amanhã" : `${semana === 0 || semana === 6 ? "no" : "na"} ${NOMES_DOS_DIAS[semana]}`;
  return `${nome}, às ${horaCurta(vez.slice(11))}`;
}

/** As rotinas guardadas, com o que não se entende de fora. Só `true` de verdade conta como ligada. */
export function lerRotinas(texto: string | null): Rotina[] {
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(bruto)) return [];
  const t = (v: unknown) => (typeof v === "string" ? v : "");
  const data = (v: unknown) => (DATA.test(t(v)) ? t(v) : null);
  const vistos = new Set<string>();
  return bruto.flatMap((x): Rotina[] => {
    const o = (x ?? {}) as Record<string, unknown>;
    const id = t(o.id);
    if (!id || vistos.has(id) || !t(o.pasta)) return [];
    vistos.add(id);
    const r: Rotina = {
      id,
      nome: t(o.nome) || "Rotina",
      pedido: t(o.pedido),
      dias: Array.isArray(o.dias) ? diasEmOrdem(o.dias as number[]) : [],
      hora: HORA.test(t(o.hora)) ? t(o.hora) : null,
      ia: o.ia === "codex" || o.ia === "agy" ? o.ia : "claude",
      pasta: t(o.pasta),
      ligada: o.ligada === true,
      desde: data(o.desde),
      atendida: data(o.atendida),
      ultima: t(o.ultima) || null,
    };
    return [r.ligada && (!r.desde || faltaPara(r).length) ? desligar(r) : r];
  });
}
