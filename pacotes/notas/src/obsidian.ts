// O que o Obsidian já diz desta pasta, lido de `.obsidian/`: o que ele ignora, onde nasce a nota
// nova e onde mora a do dia. Aqui só se lê; sem ele, valem os padrões da casa.
import type { Arquivos } from "@novasce/pastas";

export interface ConfigDoObsidian {
  ignorar: string[];
  pastaDaNotaNova: string | null;
  pastaDoDiario: string;
  formatoDoDiario: string;
}

export const SEM_OBSIDIAN: ConfigDoObsidian = { ignorar: [], pastaDaNotaNova: null, pastaDoDiario: "Diário", formatoDoDiario: "YYYY-MM-DD" };

/** Pasta que sobe ou se esconde não vale: a configuração pode ter vindo de fora. */
function pastaLimpa(v: unknown): string {
  if (typeof v !== "string") return "";
  const p = v.trim().replace(/^\/+|\/+$/g, "");
  return p.split("/").some((x) => x === "" || x.startsWith(".") || /[\\:]/.test(x)) ? "" : p;
}

export async function lerObsidian(arquivos: Arquivos, raiz: string): Promise<ConfigDoObsidian> {
  const json = async (nome: string): Promise<Record<string, unknown>> => {
    try {
      const v: unknown = JSON.parse((await arquivos.lerDentro(raiz, `${raiz}/.obsidian/${nome}`)) ?? "{}");
      return v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };
  const [app, diario] = await Promise.all([json("app.json"), json("daily-notes.json")]);
  const filtros = Array.isArray(app.userIgnoreFilters) ? app.userIgnoreFilters.map(pastaLimpa).filter(Boolean) : [];
  const formato = typeof diario.format === "string" && /^[YMD\-_. ]+$/.test(diario.format) && diario.format.includes("YYYY") ? diario.format : SEM_OBSIDIAN.formatoDoDiario;
  return {
    ignorar: filtros,
    pastaDaNotaNova: app.newFileLocation === "folder" ? pastaLimpa(app.newFileFolderPath) || null : null,
    pastaDoDiario: pastaLimpa(diario.folder) || SEM_OBSIDIAN.pastaDoDiario,
    formatoDoDiario: formato,
  };
}

/** "Diário/2026-10-28.md": o dia (AAAA-MM-DD) no lugar e no formato desta pasta. */
export function caminhoDoDia(c: ConfigDoObsidian, dia: string): string {
  const [a, m, d] = dia.split("-");
  return `${c.pastaDoDiario}/${c.formatoDoDiario.replace(/YYYY/g, a).replace(/MM/g, m).replace(/DD/g, d)}.md`;
}
