// Uma mensagem, a página de uma conversa e o fio.
import { objeto, texto } from "@novasce/agora";
import { instanteTexto, lerConversa, lerTodos, type Conversa } from "./conversa";
import { corrido } from "./texto";

export interface Anexo {
  id: string;
  nome: string;
  tamanho: string;
  /** O endereço assinado, que vence em minutos; null quando a API não mandou. */
  url: string | null;
}
export interface Mensagem {
  id: string;
  /** Quando, no texto da API: é ele que volta nos pedidos. */
  em: string;
  autorId: string | null;
  quem: string;
  /** Uma pessoa escreveu; não a IA dela nem o Tenancy. */
  dePessoa: boolean;
  texto: string;
  /** "Mensagem apagada por Ana.", ou null. */
  apagada: string | null;
  editada: boolean;
  cita: { id: string; quem: string; texto: string } | null;
  encaminhada: { de: string; quem: string; texto: string } | null;
  anexos: Anexo[];
  respostas: number;
  /** De qual mensagem esta é resposta, quando também foi mandada ao canal: o fio abre por ela. */
  mae: string | null;
}

export function tamanhoLegivel(bytes: unknown): string {
  if (typeof bytes !== "number" || !(bytes >= 0)) return "";
  if (bytes < 1024) return `${bytes} B`;
  const [n, u] = bytes < 1024 * 1024 ? [bytes / 1024, "KB"] : [bytes / 1024 / 1024, "MB"];
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${u}`;
}

function quemFala(m: Record<string, unknown>): string {
  if (m.kind === "AUTOMATICA") return "Tenancy";
  const nome = texto(objeto(m.autor)?.name) ?? "Alguém";
  return m.kind === "IA" ? `${texto(m.agentName) ?? "IA"} (${m.agenteDaCasa === true ? "agente" : "IA"} de ${nome})` : nome;
}

export function lerMensagem(bruto: unknown): Mensagem | null {
  const m = objeto(bruto);
  const id = texto(m?.id);
  const em = instanteTexto(m?.em);
  if (!m || !id || !em) return null;
  const apagada = m.apagada === true;
  const c = objeto(m.citacao);
  const e = apagada ? null : objeto(m.encaminhada);
  const n = objeto(m.respostas)?.n;
  return {
    id,
    em,
    autorId: texto(objeto(m.autor)?.id),
    quem: quemFala(m),
    dePessoa: m.kind === "GENTE",
    texto: !apagada && typeof m.texto === "string" ? m.texto.replace(/\r\n?/g, "\n").trim() : "",
    apagada: apagada ? `Mensagem apagada por ${texto(objeto(m.apagadaPor)?.nome) ?? "alguém"}.` : null,
    editada: !apagada && texto(m.editadaEm) !== null,
    cita: !apagada && c && texto(c.id) ? { id: texto(c.id)!, quem: texto(c.autor) ?? "Alguém", texto: c.apagada === true ? "Mensagem apagada." : corrido(texto(c.texto) ?? "") } : null,
    encaminhada: e ? { de: texto(e.de) ?? "outra conversa", quem: texto(e.autor) ?? "Alguém", texto: texto(e.texto) ?? "" } : null,
    anexos: apagada || !Array.isArray(m.anexos) ? [] : m.anexos.flatMap((b): Anexo[] => {
      const a = objeto(b);
      const chave = texto(a?.id);
      return a && chave ? [{ id: chave, nome: texto(a.nome) ?? "arquivo", tamanho: tamanhoLegivel(a.tamanho), url: texto(a.url) }] : [];
    }),
    respostas: !apagada && typeof n === "number" && n > 0 ? n : 0,
    mae: texto(m.parentId),
  };
}

export const verRespostas = (n: number): string => (n === 0 ? "Abrir o fio" : n === 1 ? "Ver 1 resposta" : `Ver ${n} respostas`);

/** O que a citação mostra de uma mensagem. */
export const citar = (m: Mensagem): NonNullable<Mensagem["cita"]> => ({ id: m.id, quem: m.quem, texto: corrido(m.texto || m.encaminhada?.texto || m.anexos.map((a) => a.nome).join(", ")).slice(0, 200) });

export interface Pagina {
  mensagens: Mensagem[];
  /** Há mensagens antes da primeira. */
  anteriores: boolean;
}

/** O `data` do `GET /conversas/:id/mensagens`, com o que ele diz da própria conversa. */
export function lerPagina(bruto: unknown): (Pagina & { conversa: Conversa | null }) | null {
  const d = objeto(bruto);
  const mensagens = lerTodos(d?.mensagens, lerMensagem);
  return d && mensagens ? { mensagens, anteriores: d.temMais === true, conversa: lerConversa(d.conversa) } : null;
}

/**
 * A leitura nova do fim da conversa sobre o que já estava na tela. O passado fica se as duas se
 * encostam; se chegou mais do que cabe numa página, ele sai, para não haver buraco no meio.
 */
export function juntar(antes: Pagina | null, nova: Pagina): Pagina {
  const primeira = nova.mensagens[0];
  if (!antes || !nova.anteriores || !primeira) return { mensagens: nova.mensagens, anteriores: nova.anteriores };
  const ids = new Set(nova.mensagens.map((m) => m.id));
  if (!antes.mensagens.some((m) => ids.has(m.id))) return { mensagens: nova.mensagens, anteriores: true };
  const passado = antes.mensagens.filter((m) => !ids.has(m.id) && m.em <= primeira.em);
  return { mensagens: [...passado, ...nova.mensagens], anteriores: passado.length ? antes.anteriores : true };
}

/** A página de antes da primeira que está na tela. */
export function juntarPassado(antes: Pagina, passado: Pagina): Pagina {
  const ids = new Set(antes.mensagens.map((m) => m.id));
  return { mensagens: [...passado.mensagens.filter((m) => !ids.has(m.id)), ...antes.mensagens], anteriores: passado.anteriores };
}

/** A mensagem que a API acabou de devolver, no lugar dela. */
export function comEsta(l: Mensagem[], m: Mensagem): Mensagem[] {
  return [...l.filter((x) => x.id !== m.id), m].sort((a, b) => (a.em < b.em ? -1 : a.em > b.em ? 1 : 0));
}

export interface Fio {
  mae: Mensagem;
  respostas: Mensagem[];
}
/** O `data` do `GET /conversas/mensagens/:id/fio`. */
export function lerFio(bruto: unknown): Fio | null {
  const d = objeto(bruto);
  const mae = lerMensagem(d?.mae);
  const respostas = lerTodos(d?.respostas, lerMensagem);
  return mae && respostas ? { mae, respostas } : null;
}
