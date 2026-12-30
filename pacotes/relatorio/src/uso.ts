// Quanto do limite do plano cada conta já usou, pelo último número que a CLI guardou.
import { diasEntre, relogio } from "./periodo";
import type { Janela, Limites, Uso, UsoDaConta } from "./tipos";

/** A partir daqui a linha pede atenção. */
export const ATENCAO = 80;

export interface LinhaDaConta {
  id: string;
  nome: string;
  valor: string;
  detalhe: string;
  /** De 0 a 1, da janela mais cheia. */
  parte: number;
  atencao: boolean;
}

/** A janela que já renovou não vale mais: o número é da anterior. */
function valendo(j: Janela | null | undefined, agora: number): Janela | null {
  return j && !(j.renovaEm !== null && j.renovaEm <= agora) ? { ...j, usado: Math.min(100, Math.max(0, j.usado)) } : null;
}

/** O número guardado só vale para quem está logado: trocar de login (ou sair) deixa ali o da conta de antes. */
export function limitesDaConta(u: UsoDaConta): Limites | null {
  return u.login !== null && u.limites?.login === u.login ? u.limites : null;
}

/** O que não deu para ler agora fica com a leitura de antes: a CLI pode estar gravando o arquivo. */
export function juntarUso(antes: Uso | null, agora: Uso): Uso {
  return { claude: agora.claude.map((u) => (u.ilegivel ? (antes?.claude.find((a) => a.pasta === u.pasta) ?? u) : u)), codex: agora.codex ?? antes?.codex ?? null };
}

/** "há 3 h", "há 2 dias"; vazio abaixo de uma hora. */
export function idade(lidoEm: number, agora: number): string {
  const horas = Math.floor((agora - lidoEm) / 3_600_000);
  if (horas < 1) return "";
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}

const SEMANA = ["no domingo", "na segunda", "na terça", "na quarta", "na quinta", "na sexta", "no sábado"];

/** "hoje às 14:00", "amanhã às 05:00", "na terça às 14:00", "em 3/12 às 14:00". */
export function quandoRenova(renovaEm: number, agora: number): string {
  const dias = diasEntre(agora, renovaEm);
  const d = new Date(renovaEm);
  const dia = dias <= 0 ? "hoje" : dias === 1 ? "amanhã" : dias <= 6 ? SEMANA[d.getDay()] : `em ${d.getDate()}/${d.getMonth() + 1}`;
  return `${dia} às ${relogio(renovaEm)}`;
}

function linha(id: string, nome: string, l: Limites | null, agora: number, semNumero: string): LinhaDaConta {
  const cinco = valendo(l?.cincoHoras, agora);
  const semana = valendo(l?.semana, agora);
  const maior = [cinco, semana].filter((j) => j !== null).sort((a, b) => b.usado - a.usado)[0];
  if (!l || !maior) return { id, nome, valor: semNumero, detalhe: "", parte: 0, atencao: false };
  const numeros = [cinco && `5 h ${Math.round(cinco.usado)}%`, semana && `semana ${Math.round(semana.usado)}%`, idade(l.lidoEm, agora)];
  return {
    id,
    nome,
    valor: numeros.filter(Boolean).join(", "),
    detalhe: maior.renovaEm === null ? "" : `renova ${quandoRenova(maior.renovaEm, agora)}`,
    parte: maior.usado / 100,
    atencao: maior.usado >= ATENCAO,
  };
}

/**
 * Uma linha por conta do Claude, a de sempre primeiro, e a do ChatGPT. O mesmo login em
 * duas pastas é uma conta só: a leitura mais nova vale para as duas.
 */
export function linhasDasContas(uso: Uso | null, contas: { nome: string; pasta: string }[], agora: number): LinhaDaConta[] {
  const limites = (u: UsoDaConta | undefined): Limites | null => {
    if (!u?.login) return null;
    const mesmas = uso!.claude.filter((x) => x.login === u.login).flatMap((x) => limitesDaConta(x) ?? []);
    return mesmas.sort((a, b) => b.lidoEm - a.lidoEm)[0] ?? null;
  };
  const doClaude = [{ nome: "Principal", pasta: "" }, ...contas].map((c) => {
    const u = uso?.claude.find((x) => x.pasta === c.pasta);
    const semNumero = !uso ? "lendo" : u && !u.login && !u.ilegivel ? "sem login" : "sem leitura";
    return linha(`claude:${c.pasta}`, contas.length ? `Claude, ${c.nome}` : "Claude", limites(u), agora, semNumero);
  });
  return [...doClaude, linha("codex", "ChatGPT", uso?.codex ?? null, agora, uso ? "sem leitura" : "lendo")];
}
