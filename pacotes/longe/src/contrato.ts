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
/** Sem ponto seguido de espaço: o nome sai fora das aspas, e não pode começar outra frase. */
const FORMA_DO_MODELO = /^(?!.*\. )[A-Za-z0-9][A-Za-z0-9 ._-]{0,29}$/;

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
  /** Como foi mandada, letra por letra: é por ela que o app acha o pedido dele. */
  chave: string;
  estado: Estado;
  venceEm: string;
  /**
   * O modo e a impressão digital do que a pessoa lê. Só vêm ao mandar e ao abrir, e só servem para
   * comparar: nulos quando a resposta não os traz, e sem eles nada abre de longe.
   */
  modo: Modo | null;
  impressao: string | null;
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
  /** A chave já é de um pedido com outro conteúdo; `estado` é o dele, quando a API disse. */
  | { tipo: "conflito"; estado: Estado | null }
  /** Pedidos demais na hora, ou o freio geral: só depois de `ate`. */
  | { tipo: "espere"; ate: number }
  /** A pessoa já tem pedidos demais esperando: este não vai; outro, quando um sair ou depois de `ate`. */
  | { tipo: "sem-vaga"; ate: number }
  /** O corpo não serve: mandar igual não adianta. */
  | { tipo: "recusou" };

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const IMPRESSAO = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(corpo: string): Record<string, unknown> | null {
  try {
    return objeto(JSON.parse(corpo));
  } catch {
    return null;
  }
}

/** O id entra em endereço: venha da rede ou do disco, só vale um UUID. */
export const idQueVale = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

const estadoDe = (v: unknown): Estado | null => (ESTADOS.includes(v) ? (v as Estado) : null);

/** Um pedido como a API o devolve; torto conta como nenhum. */
export function lerPedido(bruto: unknown): PedidoNaApi | null {
  const p = objeto(bruto);
  const estado = estadoDe(p?.estado);
  if (!p || !estado || !idQueVale(p.id) || typeof p.chave !== "string") return null;
  if (typeof p.venceEm !== "string" || Number.isNaN(Date.parse(p.venceEm))) return null;
  return {
    id: p.id,
    chave: p.chave,
    estado,
    venceEm: p.venceEm,
    modo: p.modo === "SUPERVISIONADO" || p.modo === "AUTONOMO" ? p.modo : null,
    impressao: typeof p.impressao === "string" && IMPRESSAO.test(p.impressao) ? p.impressao : null,
  };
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
    return { tipo: corpo?.code === "SESSAO_PEDIDA_JA_RESOLVIDA" ? "resolvido" : "conflito", estado: estadoDe(corpo?.estado) };
  }
  if (r.status === 429) {
    const volta = typeof corpo?.voltaEm === "string" ? Date.parse(corpo.voltaEm) : Number.NaN;
    return { tipo: corpo?.code === "SESSAO_PEDIDA_ESPERANDO_DEMAIS" ? "sem-vaga" : "espere", ate: volta > agora ? volta : agora + ESPERA_DO_FREIO_MS };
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
