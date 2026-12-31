// O servidor de mentira das Conversas: guarda, na memória, o que gravaram nele, com as regras da API
// que o app usa. É o do ensaio do app e o dos testes; o app de verdade não o importa.
import type { Pedido, Resposta } from "@novasce/tenancy";

export interface MensagemDeEnsaio {
  id: string;
  conversaId: string;
  kind: string;
  autor: { id: string; name: string } | null;
  texto: string;
  em: string;
  parentId: string | null;
  /** Resposta de um fio que também foi mandada ao canal. */
  tambemNoCanal?: boolean;
  citacao: { id: string; autor: string; texto: string; apagada: boolean } | null;
  clientKey?: string;
  /** Menciona quem usa o ensaio. */
  mencionada?: boolean;
  [mais: string]: unknown;
}
export interface ConversaDeEnsaio {
  id: string;
  kind: string;
  nome: string;
  [mais: string]: unknown;
}

const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data }) });
const nao = (status: number, message: string): Resposta => ({ status, corpo: JSON.stringify({ message }) });

export class ServidorDasMensagens {
  mensagens: MensagemDeEnsaio[] = [];
  lidas: Record<string, string> = {};
  conversas: ConversaDeEnsaio[];
  private eu: { id: string; name: string };
  private agora: () => number;
  private n = 0;

  // Sem o atalho do construtor: o Node carrega este arquivo direto, na prova do app de verdade.
  constructor(conversas: ConversaDeEnsaio[], eu: { id: string; name: string }, agora: () => number) {
    this.conversas = conversas;
    this.eu = eu;
    this.agora = agora;
  }

  por(conversaId: string, autor: { id: string; name: string } | null, texto: string, haMs: number, mais: Partial<MensagemDeEnsaio> = {}): MensagemDeEnsaio {
    const m: MensagemDeEnsaio = { id: `m-${++this.n}`, conversaId, kind: autor ? "GENTE" : "AUTOMATICA", autor, texto, em: new Date(this.agora() - haMs).toISOString(), parentId: null, citacao: null, ...mais };
    this.mensagens.push(m);
    return m;
  }

  private de = (conversa: string) => this.mensagens.filter((m) => m.conversaId === conversa).sort((a, b) => (a.em < b.em ? -1 : a.em > b.em ? 1 : 0));
  /** O que se vê na conversa: tudo, menos a resposta que ficou só no fio. */
  private doCanal = (conversa: string) => this.de(conversa).filter((m) => !m.parentId || m.tambemNoCanal === true);
  private mostrar(m: MensagemDeEnsaio) {
    const { clientKey: _chave, ...resto } = m;
    const fio = this.mensagens.filter((x) => x.parentId === m.id);
    return { ...resto, respostas: fio.length ? { n: fio.length, ultimaEm: fio.at(-1)!.em, autores: [] } : null };
  }
  private cabecalho(c: ConversaDeEnsaio) {
    const lidoAte = this.lidas[c.id] ?? null;
    const doCanal = this.doCanal(c.id);
    const novas = doCanal.filter((m) => m.autor?.id !== this.eu.id && (!lidoAte || m.em > lidoAte));
    const u = doCanal.at(-1);
    return {
      linha: null, arquivada: false, online: null, nivel: "MENCOES", silenciadaAte: null, ...c, lidoAte, naoLidas: novas.length,
      mencoes: novas.filter((m) => m.mencionada === true).length,
      ultima: u ? { id: u.id, kind: u.kind, texto: u.texto.replace(/@\[([^\]]+)\]\([^)]+\)/g, "@$1").slice(0, 140), autor: u.autor?.name ?? null, em: u.em } : null,
    };
  }

  /** A resposta da rota (sem a base), ou null quando não é das Conversas. */
  responder(p: Pedido, rota: string): Resposta | null {
    const [caminho, query = ""] = rota.split("?");
    const partes = caminho.split("/").slice(1).map(decodeURIComponent);
    if (partes[0] !== "conversas") return null;
    const q = Object.fromEntries(query.split("&").filter(Boolean).map((x) => x.split("=").map(decodeURIComponent)));
    const corpo = JSON.parse(p.corpo ?? "{}") as Record<string, string | undefined>;
    if (partes.length === 1) return ok({ conversas: this.conversas.map((c) => this.cabecalho(c)), menu: 0 });
    if (partes[1] === "mensagens" && partes[3] === "fio") {
      const mae = this.mensagens.find((m) => m.id === partes[2]);
      if (mae?.parentId) return nao(400, "O fio abre pela mensagem de onde ele sai, não por uma resposta.");
      return mae ? ok({ mae: this.mostrar(mae), respostas: this.de(mae.conversaId).filter((m) => m.parentId === mae.id).slice(0, 200).map((m) => this.mostrar(m)) }) : nao(404, "Mensagem não encontrada.");
    }
    const c = this.conversas.find((x) => x.id === partes[1]);
    if (!c) return nao(404, "Conversa não encontrada.");
    if (p.metodo === "POST" && partes[2] === "lido") {
      this.lidas[c.id] = corpo.ate ?? new Date(this.agora()).toISOString();
      return ok({ conversaId: c.id, lidoAte: this.lidas[c.id] });
    }
    if (partes[2] !== "mensagens") return nao(404, "Not Found");
    if (p.metodo === "POST") {
      if (c.arquivada || c.saiuEm) return nao(409, "Conversa arquivada: ninguém escreve.");
      const ja = this.mensagens.find((m) => m.clientKey && m.clientKey === corpo.clientKey && m.conversaId === c.id);
      if (ja) return ok(this.mostrar(ja));
      const texto = (corpo.text ?? "").replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
      if (!texto) return nao(400, "Mensagem vazia.");
      if (this.mensagens.find((m) => m.id === corpo.parentId)?.parentId) return nao(400, "Resposta não abre outro fio.");
      const citada = this.mensagens.find((m) => m.id === corpo.citaId);
      // Nunca no mesmo instante da última: a ordem é a do relógio do servidor.
      const depois = Math.max(this.agora(), Date.parse(this.de(c.id).at(-1)?.em ?? "1970-01-01T00:00:00Z") + 1);
      const m = this.por(c.id, this.eu, texto, this.agora() - depois, { parentId: corpo.parentId ?? null, clientKey: corpo.clientKey, citacao: citada ? { id: citada.id, autor: citada.autor?.name ?? "Tenancy", texto: citada.texto, apagada: false } : null });
      this.lidas[c.id] = m.em;
      return ok(this.mostrar(m));
    }
    const limite = Number(q.limite ?? 50);
    const canal = this.doCanal(c.id).filter((m) => (!q.desde || m.em > q.desde) && (!q.antes || m.em < q.antes));
    const pagina = q.desde ? canal.slice(0, limite) : canal.slice(-limite);
    return ok({ conversa: this.cabecalho(c), mensagens: pagina.map((m) => this.mostrar(m)), fixadas: [], fios: [], presenca: { digitando: [], participantes: null }, temMais: canal.length > limite });
  }
}
