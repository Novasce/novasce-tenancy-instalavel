// As Novidades: as notas de versão do canal deste sistema, lidas da API do
// Tenancy. O recorte e a ordem são os do Mac (`Novidades.swift`).
import { decodificarEnvelope, maisNova, type Resultado } from "@novasce/tenancy";

export interface NotaDeVersao {
  id: string;
  /** Vazia quando a nota veio sem versão: ela fica no fim. */
  versao: string;
  titulo: string;
  corpo: string;
  /** Em ms; nulo quando a data não se lê. */
  data: number | null;
}

/** O teto da rota. */
export const TETO = 100;
export const canalDe = (sistema: "linux" | "windows"): string => `tenancy-${sistema}`;
export const rotaDasNovidades = (sistema: "linux" | "windows"): string => `/apps/${canalDe(sistema)}/novidades?take=${TETO}`;

const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function lerNota(bruta: unknown): NotaDeVersao | null {
  const n = (bruta ?? {}) as Record<string, unknown>;
  const id = texto(n.id);
  const titulo = texto(n.title);
  if (!id || !titulo) return null;
  const data = typeof n.createdAt === "string" ? Date.parse(n.createdAt) : NaN;
  return { id, titulo, versao: texto(n.version), corpo: typeof n.body === "string" ? n.body : "", data: Number.isNaN(data) ? null : data };
}

/** O `data` da rota, item a item: o torto cai sozinho. Sem `data`, nulo: a resposta não é a da rota. */
export function lerNotas(corpo: string): NotaDeVersao[] | null {
  let d: unknown;
  try {
    d = decodificarEnvelope<unknown>(corpo);
  } catch {
    return null;
  }
  if (d === null || d === undefined) return null;
  const lista = Array.isArray(d) ? d : (d as { notas?: unknown }).notas;
  return Array.isArray(lista) ? lista.flatMap((n) => lerNota(n) ?? []) : [];
}

const dobrar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/\s+/).filter(Boolean).join(" ");

/** Da versão mais nova para a mais antiga; na mesma, a registrada por último; sem versão, no fim. Repetida sai uma vez. */
export function ordenadas(notas: NotaDeVersao[]): NotaDeVersao[] {
  const emOrdem = [...notas].sort((a, b) => {
    if (!a.versao !== !b.versao) return a.versao ? -1 : 1;
    if (a.versao && maisNova(a.versao, b.versao)) return -1;
    if (a.versao && maisNova(b.versao, a.versao)) return 1;
    return (b.data ?? -Infinity) === (a.data ?? -Infinity) ? 0 : (b.data ?? -Infinity) - (a.data ?? -Infinity);
  });
  const mesma = (a: string, b: string) => !a === !b && !maisNova(a, b) && !maisNova(b, a);
  return emOrdem.filter((n, i) => !emOrdem.slice(0, i).some((x) => mesma(x.versao, n.versao) && dobrar(x.titulo) === dobrar(n.titulo)));
}

/** Tudo até a instalada: a nota de uma versão que este computador ainda não tem fica fora. */
export const ateAInstalada = (notas: NotaDeVersao[], instalada: string): NotaDeVersao[] => ordenadas(notas).filter((n) => !n.versao || !maisNova(n.versao, instalada));

export type Bloco = { tipo: "titulo" | "linha" | "item"; texto: string } | { tipo: "espaco" };

/** Cada linha do corpo é uma linha na tela; marcador vira item, `#` vira título. O texto sai cru: nada vira endereço. */
export function blocos(corpo: string): Bloco[] {
  const saida: Bloco[] = [];
  for (const crua of corpo.split(/\r\n|\r|\n/)) {
    const linha = crua.trim();
    if (!linha) {
      if (saida.length && saida.at(-1)!.tipo !== "espaco") saida.push({ tipo: "espaco" });
      continue;
    }
    const titulo = /^#{1,6} +(.+)$/.exec(linha);
    const item = /^[-*+•] +(.+)$/.exec(linha);
    saida.push(titulo ? { tipo: "titulo", texto: titulo[1] } : item ? { tipo: "item", texto: item[1] } : { tipo: "linha", texto: linha });
  }
  if (saida.at(-1)?.tipo === "espaco") saida.pop();
  return saida;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "26 de novembro"; de outro ano, com o ano. */
export function dataDaNota(em: number, agora: number, fuso?: string): string {
  const partes = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(t).split("-").map(Number);
  const [ano, mes, dia] = partes(em);
  return `${dia} de ${MESES[mes - 1]}${ano === partes(agora)[0] ? "" : ` de ${ano}`}`;
}

export type LidaDasNovidades = { notas: NotaDeVersao[] } | { falha: "sem-rede" | "sem-acesso" | "sem-conta" | "erro" };

/** O canal que a API ainda não conhece (400 ou 404) conta como lista vazia, sem alarme; o 403 tem frase própria. */
export function lerNovidades(r: Resultado, instalada: string): LidaDasNovidades {
  switch (r.tipo) {
    case "ok": {
      const notas = lerNotas(r.corpo);
      return notas ? { notas: ateAInstalada(notas, instalada) } : { falha: "erro" };
    }
    case "rede":
      return { falha: "sem-rede" };
    case "sem-acesso":
      return { falha: "sem-acesso" };
    case "http":
      return r.status === 400 || r.status === 404 ? { notas: [] } : { falha: "erro" };
    default:
      return { falha: "sem-conta" };
  }
}
