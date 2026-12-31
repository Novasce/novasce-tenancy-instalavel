// A lista das Conversas da empresa: o que veio, em que grupo fica, o que espera a pessoa e onde ela escreve.
import { objeto, texto } from "@novasce/agora";

/** Os quatro tipos que ficam dentro da empresa. Qualquer outro vale como de fora: só se lê. */
const DA_EMPRESA = ["LINHA", "PRODUTO", "DIRETA", "GRUPO"];

export interface Conversa {
  id: string;
  tipo: string;
  nome: string;
  /** A linha do canal, pelo nome; null na direta e no grupo. */
  linha: string | null;
  arquivada: boolean;
  /** A pessoa saiu do grupo: lê até a saída. */
  saiu: boolean;
  naoLidas: number;
  mencoes: number;
  /** Até onde a pessoa leu, no texto da API. */
  lidoAte: string | null;
  nivel: string;
  ultima: { quem: string | null; texto: string; em: string } | null;
  /** A outra pessoa da direta está com o Tenancy aberto. */
  online: boolean;
  /** Quem deixou a própria IA ler esta direta. */
  iaLe: string[];
}

/** Uma lista em que todo item se lê, ou null: item torto não some calado. */
export function lerTodos<T>(bruto: unknown, ler: (b: unknown) => T | null): T[] | null {
  if (!Array.isArray(bruto)) return null;
  const lidos = bruto.map(ler);
  return lidos.every((x) => x !== null) ? (lidos as T[]) : null;
}

const conta = (v: unknown): number => (typeof v === "number" && v > 0 ? Math.floor(v) : 0);
/** Um instante da API, como ela escreve. */
export const instanteTexto = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v)) ? v : null);

export function lerConversa(bruto: unknown): Conversa | null {
  const c = objeto(bruto);
  const id = texto(c?.id);
  const tipo = texto(c?.kind);
  if (!c || !id || !tipo) return null;
  const u = objeto(c.ultima);
  const em = instanteTexto(u?.em);
  return {
    id,
    tipo,
    nome: texto(c.nome) ?? "Conversa sem nome",
    linha: texto(objeto(c.linha)?.nome),
    arquivada: c.arquivada === true,
    saiu: texto(c.saiuEm) !== null,
    naoLidas: conta(c.naoLidas),
    mencoes: conta(c.mencoes),
    lidoAte: instanteTexto(c.lidoAte),
    nivel: texto(c.nivel) ?? "MENCOES",
    ultima: u && em ? { quem: texto(u.autor), texto: texto(u.texto) ?? "", em } : null,
    online: c.online === true,
    iaLe: Array.isArray(c.iaLe) ? c.iaLe.flatMap((p) => texto(objeto(p)?.name) ?? []) : [],
  };
}

/** O `data` do `GET /conversas`. */
export const lerConversas = (bruto: unknown): Conversa[] | null => lerTodos(objeto(bruto)?.conversas, lerConversa);

export const daEmpresa = (c: Conversa): boolean => DA_EMPRESA.includes(c.tipo);

/** Quantas mensagens daqui esperam a pessoa, pela regra do Tenancy: a direta conta inteira; o canal e o grupo, só a menção. */
export function esperaVoce(c: Conversa): number {
  if (!daEmpresa(c) || c.nivel === "NADA") return 0;
  return c.nivel === "TUDO" || c.tipo === "DIRETA" ? Math.max(c.naoLidas, c.mencoes) : c.mencoes;
}
export const total = (l: Conversa[]): number => l.reduce((n, c) => n + esperaVoce(c), 0);

/** Por que a pessoa só lê esta conversa, ou null. */
export function porQueSoLe(c: Conversa): string | null {
  if (!daEmpresa(c)) return "Esta conversa sai da empresa: aqui ela só se lê. Responda no Tenancy web.";
  if (c.saiu) return "Você saiu desta conversa: dá para ler, não para escrever.";
  return c.arquivada ? "Conversa arquivada: ninguém escreve." : null;
}

export interface Filtro {
  busca: string;
  soNaoLidas: boolean;
  /** A aberta fica em "Não lidas" mesmo depois de lida: não some debaixo do clique. */
  aberta?: string | null;
}
export interface Grupo {
  titulo: string;
  conversas: Conversa[];
}

const simples = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const TITULOS: Record<string, string> = { LINHA: "Linhas", PRODUTO: "Produtos", DIRETA: "Diretas", GRUPO: "Grupos" };
const FORA = "De fora da empresa";
const ARQUIVADAS = "Arquivadas";

/** Os grupos da lista, na ordem da API. Grupo vazio não aparece. */
export function agrupar(l: Conversa[], f: Filtro = { busca: "", soNaoLidas: false }): Grupo[] {
  const busca = simples(f.busca.trim());
  const passam = l.filter((c) => (!busca || simples(`${c.nome} ${c.linha ?? ""}`).includes(busca)) && (!f.soNaoLidas || c.naoLidas + c.mencoes > 0 || c.id === f.aberta));
  const tituloDe = (c: Conversa) => (c.arquivada || c.saiu ? ARQUIVADAS : (TITULOS[c.tipo] ?? FORA));
  return [...Object.values(TITULOS), FORA, ARQUIVADAS].flatMap((titulo) => {
    const conversas = passam.filter((c) => tituloDe(c) === titulo);
    return conversas.length ? [{ titulo, conversas }] : [];
  });
}
