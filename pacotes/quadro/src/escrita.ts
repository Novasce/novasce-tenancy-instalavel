// O cartão aberto e as duas escritas dele: mover entre Backlog e Fazendo e comentar.
//
// Cada clique manda no máximo um pedido que grava, e nenhum se repete sozinho. Antes de
// gravar, o cartão é lido de novo. Quando a resposta não chega, a tela diz que não sabe
// se gravou, trava as escritas deste cartão e só uma leitura nova desfaz a dúvida.
import type { Fonte } from "@novasce/agora";
import { linhaDoRegistro, papelDoRegistro, problemaAoMover, TODAS, type Eu, type Metodo, type Pessoa, type Resultado } from "@novasce/tenancy";
import { rotuloDoEstado, type Cartao } from "./cartao";
import { COMENTARIO_MAX, lerComentarios, lerFicha, lerMovimentos, POR_VEZ, rotaDaFicha, rotaDoHistorico, rotaDosComentarios, ULTIMOS, type Comentarios, type Ficha, type Movimento } from "./ficha";
import { dados, depois, json, POR_LER } from "./leitura";
import { incerto, porQueNao } from "./textos";

export type Pedir = (metodo: Metodo, rota: string, corpo?: unknown, linha?: string) => Promise<Resultado>;

const ESCREVEM = ["ADMIN", "FINANCEIRO", "SUPPORT", "DEV", "MARKETING"];
const SO_LE = "O seu papel nesta linha só lê este cartão.";

/** Para onde o botão leva: só há duas colunas aqui. */
export const outraColuna = (status: string): "BACKLOG" | "FAZENDO" => (status === "BACKLOG" ? "FAZENDO" : "BACKLOG");

/** Por que a pessoa não move este cartão, ou null. */
export function porQueNaoMove(c: Cartao, eu: Eu): string | null {
  if (!ESCREVEM.includes(papelDoRegistro(eu, c) ?? "")) return SO_LE;
  if (c.kind === "TICKET") return "Chamado muda de coluna pela conversa com o cliente.";
  if (c.arquivado) return "Cartão arquivado volta pelo Tenancy web.";
  return problemaAoMover(c.status, outraColuna(c.status));
}

/** Por que a pessoa não comenta neste cartão, ou null. O sócio da linha comenta; na Casa, não. */
export function porQueNaoComenta(c: Cartao, eu: Eu): string | null {
  const papel = papelDoRegistro(eu, c);
  const casa = eu.linhas.find((l) => l.kind === "CASA")?.slug;
  if (!ESCREVEM.includes(papel ?? "") && !(papel === "SOCIO" && linhaDoRegistro(eu, c) !== casa)) return SO_LE;
  return c.status === "FEITO" ? "Cartão em Feito se comenta no Tenancy web." : null;
}

export type Duvida = { tipo: "mover"; de: string; para: string } | { tipo: "comentar"; texto: string; ultimo: string | null };
export interface Aberto {
  /** O que a lista já sabia: a tela não espera a leitura para dizer qual é. */
  cartao: Cartao;
  ficha: Fonte<Ficha>;
  comentarios: Fonte<Comentarios>;
  historico: Fonte<Movimento[]>;
  rascunho: string;
  indo: "mover" | "comentar" | null;
  aviso: { tom: "ok" | "erro" | "duvida"; texto: string } | null;
  /** O que o Desfazer faz: de onde o app pôs para onde estava. */
  desfazer: { de: string; para: string } | null;
  duvida: Duvida | null;
}

const aberto = (cartao: Cartao): Aberto => ({ cartao, ficha: POR_LER, comentarios: POR_LER, historico: POR_LER, rascunho: "", indo: null, aviso: null, desfazer: null, duvida: null });

export class CartoesAbertos {
  private abertos = new Map<string, Aberto>();
  private vezes = new Map<string, number>();
  private volta = 0;
  private ouvintes = new Set<() => void>();

  constructor(
    private pedir: Pedir,
    private agora: () => number = Date.now,
    /** Gravou (ou pode ter gravado): quem mostra a lista relê. */
    private mudou: () => void = () => {},
  ) {}

  ver = (id: string): Aberto | null => this.abertos.get(id) ?? null;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  private por(id: string, e: Partial<Aberto>) {
    const a = this.abertos.get(id);
    if (!a) return;
    this.abertos.set(id, { ...a, ...e });
    for (const f of [...this.ouvintes]) f();
  }

  /** Saiu da conta: nem os cartões nem os rascunhos ficam. */
  limpar() {
    this.volta += 1;
    if (!this.abertos.size) return;
    this.abertos.clear();
    for (const f of [...this.ouvintes]) f();
  }

  rascunhar = (id: string, texto: string) => this.por(id, { rascunho: texto });

  abrir(cartao: Cartao, eu: Pessoa): Promise<void> {
    const antes = this.abertos.get(cartao.id);
    this.abertos.set(cartao.id, antes ? { ...antes, cartao } : aberto(cartao));
    return this.ler(cartao.id, eu);
  }

  /** Lê o cartão, os comentários e o histórico. Se havia dúvida, é aqui que ela se resolve. */
  async ler(id: string, eu: Pessoa): Promise<void> {
    const a = this.abertos.get(id);
    if (!a || a.indo) return;
    const volta = this.volta;
    const vez = this.novaVez(id);
    const linha = linhaDoRegistro(eu, a.cartao) ?? TODAS;
    const quantos = a.duvida?.tipo === "comentar" ? POR_VEZ : Math.min(100, Math.max(ULTIMOS, a.comentarios.valor?.lista.length ?? 0));
    const [f, c, h] = await Promise.all([this.pedir("GET", rotaDaFicha(id), undefined, linha), this.pedir("GET", rotaDosComentarios(id, quantos), undefined, linha), this.pedir("GET", rotaDoHistorico(id), undefined, linha)]);
    const agora = this.abertos.get(id);
    // Uma escrita ou outra leitura passou na frente: esta resposta é velha.
    if (!agora || this.volta !== volta || this.vezes.get(id) !== vez) return;
    const ficha = depois(agora.ficha, f, (x) => lerFicha(dados(x)), this.agora());
    // Sem alcançar o cartão, os comentários e o histórico dele também saem.
    const fora = ficha.estado === "sem-acesso";
    const comentarios = fora ? { ...POR_LER, estado: "sem-acesso" as const } : depois(agora.comentarios, c, (x) => lerComentarios(json(x)), this.agora());
    const historico = fora ? { ...POR_LER, estado: "sem-acesso" as const } : depois(agora.historico, h, (x) => lerMovimentos(dados(x)), this.agora());
    const resposta = resolver(agora, ficha, comentarios, eu.id);
    this.por(id, { ficha, comentarios, historico, ...(ficha.valor ? { cartao: ficha.valor } : {}), ...resposta });
    if (resposta.duvida === null) this.mudou();
  }

  private novaVez(id: string): number {
    const vez = (this.vezes.get(id) ?? 0) + 1;
    this.vezes.set(id, vez);
    return vez;
  }

  /** Os comentários antes do primeiro que está na tela, 20 por vez. */
  async verAnteriores(id: string, eu: Pessoa): Promise<void> {
    const a = this.abertos.get(id);
    const primeiro = a?.comentarios.valor?.lista[0];
    if (!a || !primeiro) return;
    const volta = this.volta;
    const r = await this.pedir("GET", rotaDosComentarios(id, POR_VEZ, primeiro.id), undefined, linhaDoRegistro(eu, a.cartao) ?? TODAS);
    const valor = this.abertos.get(id)?.comentarios.valor;
    if (this.volta !== volta || !valor || valor.lista[0]?.id !== primeiro.id) return;
    const mais = r.tipo === "ok" ? lerComentarios(json(r.corpo)) : null;
    if (!mais) return this.por(id, { aviso: { tom: "erro", texto: "Não deu para ler os comentários anteriores." } });
    this.por(id, { comentarios: { estado: "ok", lidoEm: this.agora(), valor: { ...valor, lista: [...mais.lista, ...valor.lista], anteriores: mais.anteriores } } });
  }

  /** Começa uma escrita, se nenhuma outra deste cartão está indo ou em dúvida. */
  private comecar(id: string, indo: "mover" | "comentar"): Aberto | null {
    const a = this.abertos.get(id);
    if (!a || a.indo || a.duvida) return null;
    this.novaVez(id);
    this.por(id, { indo, aviso: null, desfazer: null });
    return a;
  }

  private async parar(id: string, eu: Pessoa, e: Partial<Aberto>, reler: boolean) {
    this.por(id, { indo: null, ...e });
    if (!reler) return;
    this.mudou();
    await this.ler(id, eu);
  }

  /** Move de onde a tela mostra para a outra coluna. */
  mover(id: string, eu: Pessoa): Promise<void> {
    const c = this.abertos.get(id)?.cartao;
    return c ? this.levar(id, eu, c.status, outraColuna(c.status), false) : Promise.resolve();
  }

  desfazer(id: string, eu: Pessoa): Promise<void> {
    const d = this.abertos.get(id)?.desfazer;
    return d ? this.levar(id, eu, d.de, d.para, true) : Promise.resolve();
  }

  private async levar(id: string, eu: Pessoa, de: string, para: string, volta: boolean): Promise<void> {
    const a = this.comecar(id, "mover");
    if (!a) return;
    const sessao = this.volta;
    const parar = (e: Partial<Aberto>, reler = false) => (this.volta === sessao ? this.parar(id, eu, e, reler) : Promise.resolve());
    const nao = (texto: string, mais: Partial<Aberto> = {}) => parar({ ...mais, aviso: { tom: "erro", texto } });
    const lido = await this.pedir("GET", rotaDaFicha(id), undefined, linhaDoRegistro(eu, a.cartao) ?? TODAS);
    if (this.volta !== sessao) return;
    if (lido.tipo !== "ok") return nao(porQueNao(lido));
    const ficha = lerFicha(dados(lido.corpo));
    if (!ficha) return nao("O Tenancy respondeu fora do formato. Nada foi alterado.");
    const nova = { cartao: ficha, ficha: { estado: "ok" as const, valor: ficha, lidoEm: this.agora() } };
    if (ficha.status !== de) return nao(`O cartão mudou de coluna no Tenancy: está em ${rotuloDoEstado(ficha.status)}. Nada foi alterado.`, nova);
    const impede = porQueNaoMove(ficha, eu) ?? problemaAoMover(de, para);
    if (impede) return nao(impede, nova);
    const r = await this.pedir("PATCH", `${rotaDaFicha(id)}/status`, { status: para });
    if (incerto(r)) {
      return parar({ ...nova, duvida: { tipo: "mover", de, para }, aviso: { tom: "duvida", texto: `Não dá para saber se o cartão foi para ${rotuloDoEstado(para)}: a resposta não chegou. Leia de novo antes de mover.` } });
    }
    if (r.tipo !== "ok") return nao(porQueNao(r), nova);
    const la = { ...ficha, status: para };
    return parar({ cartao: la, ficha: { ...nova.ficha, valor: la }, aviso: { tom: "ok", texto: `${volta ? "Voltou" : "Foi"} para ${rotuloDoEstado(para)}.` }, desfazer: volta ? null : { de: para, para: de } }, true);
  }

  /** O rascunho vira comentário interno. Só sai da caixa quando a API diz que gravou. */
  async comentar(id: string, eu: Pessoa): Promise<void> {
    const escrito = this.abertos.get(id)?.rascunho.trim() ?? "";
    if (!escrito) return;
    if (escrito.length > COMENTARIO_MAX) return this.por(id, { aviso: { tom: "erro", texto: `O comentário vai até ${COMENTARIO_MAX.toLocaleString("pt-BR")} letras; este tem ${escrito.length.toLocaleString("pt-BR")}.` } });
    const a = this.comecar(id, "comentar");
    if (!a) return;
    const sessao = this.volta;
    const parar = (e: Partial<Aberto>, reler = false) => (this.volta === sessao ? this.parar(id, eu, e, reler) : Promise.resolve());
    const linha = linhaDoRegistro(eu, a.cartao) ?? TODAS;
    // O último comentário de antes: se a resposta se perder, é por ele que se sabe se o novo entrou.
    const antes = await this.pedir("GET", rotaDosComentarios(id), undefined, linha);
    if (this.volta !== sessao) return;
    const lidos = antes.tipo === "ok" ? lerComentarios(json(antes.corpo)) : null;
    if (!lidos) return parar({ aviso: { tom: "erro", texto: antes.tipo === "ok" ? "O Tenancy respondeu fora do formato. Nada foi enviado." : porQueNao(antes) } });
    const r = await this.pedir("POST", `${rotaDaFicha(id)}/comments`, { content: escrito, visibility: "INTERNAL" }, linha);
    if (incerto(r)) {
      return parar({ duvida: { tipo: "comentar", texto: escrito, ultimo: lidos.lista.at(-1)?.id ?? null }, aviso: { tom: "duvida", texto: "Não dá para saber se o comentário foi gravado: a resposta não chegou. Leia de novo antes de mandar outra vez." } });
    }
    if (r.tipo !== "ok") return parar({ aviso: { tom: "erro", texto: porQueNao(r) } });
    return parar({ ...semOEnviado(this.abertos.get(id), escrito), aviso: { tom: "ok", texto: "Comentário gravado." } }, true);
  }
}

/** O que a pessoa escreveu a mais enquanto o comentário ia fica na caixa. */
const semOEnviado = (a: Aberto | undefined, enviado: string): Partial<Aberto> => (a?.rascunho.trim() === enviado ? { rascunho: "" } : {});

/** A dúvida depois de uma leitura que deu certo. Sem leitura, ela continua. */
function resolver(a: Aberto, ficha: Fonte<Ficha>, comentarios: Fonte<Comentarios>, euId: string): Partial<Aberto> {
  const d = a.duvida;
  if (!d) return {};
  if (d.tipo === "mover") {
    if (ficha.estado !== "ok" || !ficha.valor) return {};
    const s = ficha.valor.status;
    if (s === d.para) return { duvida: null, desfazer: { de: d.para, para: d.de }, aviso: { tom: "ok", texto: `A mudança foi gravada: o cartão está em ${rotuloDoEstado(s)}.` } };
    return { duvida: null, aviso: { tom: "erro", texto: s === d.de ? `A mudança não foi gravada: o cartão continua em ${rotuloDoEstado(s)}.` : `O cartão está em ${rotuloDoEstado(s)}.` } };
  }
  if (comentarios.estado !== "ok" || !comentarios.valor) return {};
  const { lista } = comentarios.valor;
  const novos = lista.slice(lista.findIndex((c) => c.id === d.ultimo) + 1);
  const entrou = novos.some((c) => c.autorId === euId && c.texto.trim() === d.texto);
  return entrou
    ? { duvida: null, ...semOEnviado(a, d.texto), aviso: { tom: "ok", texto: "O comentário foi gravado." } }
    : { duvida: null, aviso: { tom: "erro", texto: "O comentário não foi gravado. O texto continua na caixa." } };
}
