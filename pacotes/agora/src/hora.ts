// O dia e a hora no fuso que a API manda. Sem dependência do fuso do computador.
export const FUSO_DA_CASA = "America/Maceio";

export function fusoValido(fuso: unknown): string {
  if (typeof fuso !== "string" || !fuso) return FUSO_DA_CASA;
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: fuso });
    return fuso;
  } catch {
    return FUSO_DA_CASA;
  }
}

const formatos = new Map<string, Intl.DateTimeFormat>();
function partes(ms: number, fuso: string): Record<string, string> {
  let f = formatos.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: fuso, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    formatos.set(fuso, f);
  }
  return Object.fromEntries(f.formatToParts(ms).map((p) => [p.type, p.value]));
}

/** "2026-11-23". */
export function dia(ms: number, fuso = FUSO_DA_CASA): string {
  const p = partes(ms, fuso);
  return `${p.year}-${p.month}-${p.day}`;
}

/** "14h30". */
export function hora(ms: number, fuso = FUSO_DA_CASA): string {
  const p = partes(ms, fuso);
  return `${p.hour}h${p.minute}`;
}

/** Quando uma leitura foi feita: "às 13h10", ou com o dia quando não é de hoje. */
export function vistoAs(ms: number, agora: number, fuso = FUSO_DA_CASA): string {
  const d = dia(ms, fuso);
  return d === dia(agora, fuso) ? `às ${hora(ms, fuso)}` : `em ${d.slice(8)}/${d.slice(5, 7)} às ${hora(ms, fuso)}`;
}

/** O instante de um texto da API, ou null. */
export function instante(bruto: unknown): number | null {
  if (typeof bruto !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(bruto)) return null;
  const ms = Date.parse(bruto);
  return Number.isFinite(ms) ? ms : null;
}

export function objeto(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** O texto aparado, ou null quando falta, está vazio ou não é texto. */
export function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
