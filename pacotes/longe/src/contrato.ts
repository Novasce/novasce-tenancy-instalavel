// Abrir uma sessão de longe: o contrato com a API do Tenancy, inteiro neste arquivo. As rotas, os
// nomes dos campos, os tetos, os ritmos e o que cada resposta quer dizer. Mudou lá, muda só aqui.

export const ROTA_DOS_PEDIDOS = "/os/esta-maquina/sessoes";
export const rotaDeAbrir = (id: string) => `${ROTA_DOS_PEDIDOS}/${id}/abrir`;
export const rotaDeRetirar = (id: string) => `${ROTA_DOS_PEDIDOS}/${id}/retirar`;
/** Onde o computador se cadastra e recebe o token dele, uma vez. */
export const ROTA_DO_CADASTRO = "/os/me/maquinas";
/** A segunda prova, ao lado da sessão da pessoa. */
export const CABECALHO_DA_MAQUINA = "X-Maquina-Token";

export const TETO_DO_TITULO = 120;
export const TETO_DO_PORQUE = 300;
const FORMA_DO_MODELO = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,29}$/;

/** De quanto em quanto se pergunta, só enquanto há pedido vivo. */
export const PERGUNTAR_A_CADA_MS = 15_000;
/** O clique da pessoa espera no máximo isto pela resposta do `retirar`. */
export const ESPERA_DO_RETIRAR_MS = 3_000;
/** O freio geral da API, que não diz quando volta. */
export const ESPERA_DO_FREIO_MS = 60_000;
/** Depois disto a API já não mostra o pedido. */
export const MOSTRA_POR_MS = 60 * 60_000;

export type Estado = "ESPERANDO" | "APROVADO" | "RECUSADO" | "VENCIDO" | "ABERTO";
const ESTADOS: readonly unknown[] = ["ESPERANDO", "APROVADO", "RECUSADO", "VENCIDO", "ABERTO"];

/** "SUPERVISIONADO": a sessão pergunta antes. Quem diz é o app, pelo que vai abrir. */
export type Modo = "SUPERVISIONADO" | "AUTONOMO";

/** Tudo o que sai do computador por causa de um pedido. Campo novo aqui muda a frase dos Ajustes. */
export interface CorpoDoPedido {
  chave: string;
  titulo: string;
  porque: string;
  modelo: string;
  modo: Modo;
}

export interface PedidoNaApi {
  id: string;
  chave: string;
  estado: Estado;
  venceEm: string;
}

/** A resposta crua, ou por que não houve uma. */
export type Resposta = { tipo: "veio"; status: number; corpo: string } | { tipo: "rede" } | { tipo: "sem-sessao" };

/** O que a resposta quer dizer para o app. */
export type Entendida<T> =
  | { tipo: "ok"; valor: T }
  /** Sem resposta, erro do servidor ou resposta torta: não se sabe o que houve lá. */
  | { tipo: "duvida" }
  | { tipo: "sem-sessao" }
  /** Sem as duas provas, ou o módulo desligado: não insistir. */
  | { tipo: "sem-prova" }
  | { tipo: "nao-achou" }
  /** Já se resolveu; `estado` diz como, quando a API disse. */
  | { tipo: "resolvido"; estado: Estado | null }
  | { tipo: "conflito" }
  /** Pedidos demais: só depois de `ate`. */
  | { tipo: "espere"; ate: number }
  /** O corpo não serve: mandar igual não adianta. */
  | { tipo: "recusou" };

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(corpo: string): Record<string, unknown> | null {
  try {
    return objeto(JSON.parse(corpo));
  } catch {
    return null;
  }
}

/** Um pedido como a API o devolve; torto conta como nenhum. O id entra em endereço: só vale um UUID. */
export function lerPedido(bruto: unknown): PedidoNaApi | null {
  const p = objeto(bruto);
  if (!p || typeof p.id !== "string" || !UUID.test(p.id) || typeof p.chave !== "string" || !ESTADOS.includes(p.estado)) return null;
  if (typeof p.venceEm !== "string" || Number.isNaN(Date.parse(p.venceEm))) return null;
  return { id: p.id, chave: p.chave.toLowerCase(), estado: p.estado as Estado, venceEm: p.venceEm };
}

/** A lista do `GET`; null quando a resposta não é uma lista. */
export function lerLista(bruto: unknown): PedidoNaApi[] | null {
  const lista = objeto(bruto)?.pedidos;
  return Array.isArray(lista) ? lista.map(lerPedido).filter((p) => p !== null) : null;
}

/** `deu`: o status de quando deu certo. Os pedidos de sessão respondem 200; o cadastro, 201. */
export function entender<T>(r: Resposta, ler: (data: unknown) => T | null, agora: number, deu = 200): Entendida<T> {
  if (r.tipo === "rede") return { tipo: "duvida" };
  if (r.tipo === "sem-sessao") return r;
  const corpo = json(r.corpo);
  if (r.status === deu) {
    const valor = corpo ? ler(corpo.data) : null;
    return valor === null ? { tipo: "duvida" } : { tipo: "ok", valor };
  }
  if (r.status === 401) return { tipo: "sem-sessao" };
  if (r.status === 403) return { tipo: "sem-prova" };
  if (r.status === 404) return { tipo: "nao-achou" };
  if (r.status === 409) {
    if (corpo?.code !== "SESSAO_PEDIDA_JA_RESOLVIDA") return { tipo: "conflito" };
    return { tipo: "resolvido", estado: ESTADOS.includes(corpo.estado) ? (corpo.estado as Estado) : null };
  }
  if (r.status === 429) {
    const volta = typeof corpo?.voltaEm === "string" ? Date.parse(corpo.voltaEm) : Number.NaN;
    return { tipo: "espere", ate: volta > agora ? volta : agora + ESPERA_DO_FREIO_MS };
  }
  return r.status >= 400 && r.status < 500 ? { tipo: "recusou" } : { tipo: "duvida" };
}

/** O nome do modelo como a API o aceita. O que não serve vira só o nome da IA. */
export function modeloDoPedido(rotulo: string | null | undefined): string {
  return rotulo && FORMA_DO_MODELO.test(rotulo) ? rotulo : "Claude";
}

/** O cadastro deste computador. O nome na rede é inventado pelo app: o de verdade não sai. */
export function corpoDoCadastro(p: { nome: string; sistema: "linux" | "windows"; sorteio: string }) {
  const nome = p.nome.trim();
  return {
    ...(nome.length >= 2 ? { name: [...nome].slice(0, 60).join("") } : {}),
    hostname: `tenancy-${p.sorteio}`,
    sistema: p.sistema === "windows" ? "WINDOWS" : "LINUX",
    // A API exige um; o app não sabe qual é, e não olha.
    formato: "DESKTOP",
    papel: "PESSOAL",
  };
}

/** O status do cadastro que deu certo. */
export const CADASTROU = 201;

/** O token sai uma vez só, nesta resposta. */
export function lerCadastro(bruto: unknown): { id: string; token: string } | null {
  const d = objeto(bruto);
  const id = objeto(d?.maquina)?.id;
  const token = d?.token;
  return typeof id === "string" && typeof token === "string" && /^nvos_m_[\w-]+$/.test(token) ? { id, token } : null;
}
