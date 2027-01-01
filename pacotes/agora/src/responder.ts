// Responder do Agora com um toque: o único lugar deste pacote que grava.
//
// A API não desfaz de verdade nenhuma destas respostas: a folga decidida não volta a esperar,
// a resposta da enquete não se apaga, e o cartão que volta à Review perde a prova. Por isso a
// resposta espera aqui antes de sair, e o Desfazer é não mandar. Passada a espera, o que ela
// responde é lido de novo, e só sai se ainda está como a pessoa viu.
//
// Um toque manda no máximo um pedido que grava, e nenhum se repete sozinho. Nada sai da lista
// sem o servidor confirmar; quando a volta não chega, a tela diz que não sabe.
//
// Pagamento e cobrança não têm resposta: `caminhoDe` é a lista fechada do que sai daqui.
import { decodificarEnvelope, TODAS, type Metodo, type Resultado } from "@novasce/tenancy";
import { objeto, texto } from "./hora";
import { nasceuLivre } from "./meus";
import { entregaSimples } from "./review";
import { diaCivil, perguntaDeUmToque } from "./time";

export type Resposta =
  | { tipo: "folga"; id: string; aprovar: boolean; de: string; ate: string }
  | { tipo: "enquete"; id: string; pergunta: string; opcao: string; rotulo: string }
  | { tipo: "aceite"; id: string; enviadaEm: string | null }
  /** O cartão da pessoa: a Fazendo quando a sessão dele abre, a Feito quando ela diz que acabou. */
  | { tipo: "comecar"; id: string }
  | { tipo: "feito"; id: string };

/** Um botão que resolve daqui. */
export interface Opcao {
  rotulo: string;
  /** O que se responde, para o aviso de quem já está em outra página. */
  oque: string;
  /** "Aprova", para dizer o que vai sair. */
  vai: string;
  /** A frase de quando o servidor confirmou. */
  feito: string;
  resposta: Resposta;
}

export const chaveDe = (r: Resposta): string => `${r.tipo}:${r.id}`;

/** Quanto a resposta espera antes de sair: é o tempo do Desfazer. */
export const ESPERA_MS = 10_000;

export interface Andamento {
  /** Esperando para sair, saindo, recusada (os botões voltam) ou sem saber se gravou. */
  fase: "espera" | "indo" | "nao" | "duvida";
  texto: string;
  opcao: Opcao;
}

/** Como está, na API, o que se vai responder. */
type Como = { esta: "igual" } | { esta: "feita" } | { esta: "outra"; frase: string };
interface Caminho {
  ler: string;
  metodo: Metodo;
  rota: string;
  corpo: unknown;
  como: (dados: Record<string, unknown>) => Como;
}
const IGUAL: Como = { esta: "igual" };
const FEITA: Como = { esta: "feita" };
const outra = (frase: string): Como => ({ esta: "outra", frase });

const DECIDIDA: Record<string, string> = { APROVADA: "aprovado", RECUSADA: "recusado", CANCELADA: "cancelado" };

const COLUNA: Record<string, string> = { BACKLOG: "Backlog", FAZENDO: "Fazendo", REVIEW: "Review", FEITO: "Feito" };

/** A lista fechada: o que se lê antes, o que se grava e quando ainda vale. */
function caminhoDe(r: Resposta): Caminho {
  const id = encodeURIComponent(r.id);
  switch (r.tipo) {
    case "folga":
      return {
        ler: `/absences/${id}`,
        metodo: "PATCH",
        rota: `/absences/${id}/decide`,
        corpo: { approve: r.aprovar },
        como: (d) => {
          const a = objeto(d.ausencia);
          const status = String(a?.status);
          if (status === (r.aprovar ? "APROVADA" : "RECUSADA")) return FEITA;
          if (status !== "PENDENTE") return outra(DECIDIDA[status] ? `O pedido já foi ${DECIDIDA[status]}.` : "O pedido não espera mais.");
          if (diaCivil(a?.startsOn) !== r.de || diaCivil(a?.endsOn) !== r.ate) return outra("As datas do pedido mudaram.");
          return d.podeDecidir === true ? IGUAL : outra("Este pedido não é você quem decide.");
        },
      };
    case "enquete":
      return {
        ler: `/team-polls/${id}`,
        metodo: "PUT",
        rota: `/team-polls/${id}/answer`,
        corpo: { answers: { [r.pergunta]: r.opcao } },
        como: (d) => {
          const minha = objeto(objeto(d.myAnswer)?.answers);
          if (minha) return minha[r.pergunta] === r.opcao ? FEITA : outra("Você já respondeu esta enquete no Tenancy web.");
          if (d.canAnswer !== true) return outra("A enquete já fechou.");
          const q = perguntaDeUmToque(d);
          return q?.id === r.pergunta && q.opcoes.some((o) => o.id === r.opcao && o.rotulo === r.rotulo) ? IGUAL : outra("A enquete mudou depois que você viu.");
        },
      };
    case "aceite":
      return {
        ler: `/tasks/${id}`,
        metodo: "PATCH",
        rota: `/tasks/${id}/status`,
        corpo: { status: "FEITO" },
        como: (d) => {
          if (d.status === "FEITO") return FEITA;
          if (d.status !== "REVIEW" || d.archived === true) return outra("O cartão não está mais na Review.");
          if (!entregaSimples(d)) return outra("Este cartão se resolve no Tenancy web.");
          return texto(d.reviewSentAt) === r.enviadaEm ? IGUAL : outra("A entrega mudou depois que você viu.");
        },
      };
    case "comecar":
    case "feito": {
      const [de, para] = r.tipo === "comecar" ? ["BACKLOG", "FAZENDO"] : ["FAZENDO", "FEITO"];
      return {
        ler: `/tasks/${id}`,
        metodo: "PATCH",
        rota: `/tasks/${id}/status`,
        corpo: { status: para },
        como: (d) => {
          if (d.archived === true) return outra("O cartão foi arquivado.");
          if (d.status === para) return FEITA;
          if (d.status !== de) return outra(`O cartão mudou de coluna no Tenancy${Object.hasOwn(COLUNA, String(d.status)) ? `: está em ${COLUNA[String(d.status)]}` : ""}.`);
          return (r.tipo === "comecar" ? nasceuLivre(d) : entregaSimples(d)) ? IGUAL : outra("Este cartão se resolve no Tenancy web.");
        },
      };
    }
  }
}

export type PedirQueGrava = (metodo: Metodo, rota: string, corpo?: unknown, linha?: string) => Promise<Resultado>;

const DUVIDA = "Não dá para saber se a resposta foi gravada: a volta do Tenancy não chegou. Leia de novo antes de responder outra vez.";
const FORA_DO_FORMATO = "O Tenancy respondeu fora do formato. Nada foi enviado.";

export class Respostas {
  private andamentos: ReadonlyMap<string, Andamento> = new Map();
  private parar = new Map<string, () => void>();
  private saindo = new Set<Promise<void>>();
  private volta = 0;
  private ouvintes = new Set<() => void>();

  constructor(
    private pedir: PedirQueGrava,
    /** Chama depois de `ms`; o que volta cancela. */
    private depoisDe: (f: () => void, ms: number) => () => void,
    /** Diz o desfecho a quem já saiu da página. */
    private avisar: (texto: string, erro: boolean) => void,
    /** O servidor confirmou (`true`), ou recusou porque o que está lá é outra coisa: a lista relê. */
    private mudou: (chave: string, respondida: boolean) => void,
  ) {}

  ver = (): ReadonlyMap<string, Andamento> => this.andamentos;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  private por(chave: string, a: Andamento | null) {
    const novo = new Map(this.andamentos);
    if (a) novo.set(chave, a);
    else novo.delete(chave);
    this.andamentos = novo;
    for (const f of [...this.ouvintes]) f();
  }

  /** O toque: nada sai ainda. */
  responder(opcao: Opcao) {
    const chave = chaveDe(opcao.resposta);
    const antes = this.andamentos.get(chave);
    if (antes && antes.fase !== "nao") return;
    this.parar.set(
      chave,
      this.depoisDe(() => this.sair(chave), ESPERA_MS),
    );
    this.por(chave, { fase: "espera", texto: `${opcao.vai} em ${ESPERA_MS / 1000} segundos.`, opcao });
  }

  /** Só enquanto espera: como nada saiu, o que está no Tenancy segue como estava. */
  desfazer(chave: string) {
    if (this.andamentos.get(chave)?.fase !== "espera") return;
    this.parar.get(chave)?.();
    this.parar.delete(chave);
    this.por(chave, null);
  }

  /** A pessoa pediu para ler de novo: a frase do que não foi dá lugar ao que o item diz. */
  esquecerRecusas() {
    for (const [chave, a] of this.andamentos) if (a.fase === "nao") this.por(chave, null);
  }

  private sair(chave: string) {
    this.parar.delete(chave);
    const p: Promise<void> = this.mandar(chave).finally(() => this.saindo.delete(p));
    this.saindo.add(p);
  }

  /**
   * O app vai fechar: o que esperava sai agora. Verdadeiro quando o servidor confirmou tudo; senão a
   * janela fica, com a frase do que não foi. O que já estava recusado ou em dúvida não segura a saída.
   */
  async despejar(): Promise<boolean> {
    const indo = [...this.andamentos].flatMap(([chave, a]) => (a.fase === "espera" || a.fase === "indo" ? [chave] : []));
    for (const chave of indo) {
      if (this.andamentos.get(chave)?.fase !== "espera") continue;
      this.parar.get(chave)?.();
      this.sair(chave);
    }
    await Promise.all(this.saindo);
    return indo.every((chave) => !this.andamentos.has(chave));
  }

  /** O responder foi desligado: sem botão não há Desfazer, então o que esperava não sai, e a pessoa fica sabendo. */
  cancelar() {
    const esperando = [...this.andamentos].filter(([, a]) => a.fase === "espera");
    for (const [chave] of esperando) this.desfazer(chave);
    if (esperando.length) this.avisar("Com a cara nova desligada, não se responde daqui: o que esperava não foi enviado.", true);
  }

  /** Saiu da conta: o que esperava não sai, e a pessoa fica sabendo. */
  limpar() {
    this.volta += 1;
    for (const f of this.parar.values()) f();
    this.parar.clear();
    const fases = [...this.andamentos.values()].map((a) => a.fase);
    if (!fases.length) return;
    this.andamentos = new Map();
    for (const f of [...this.ouvintes]) f();
    if (fases.includes("indo") || fases.includes("duvida")) this.avisar("A sua conta saiu antes de o Tenancy confirmar a resposta. Entre de novo e confira o Agora.", true);
    else if (fases.includes("espera")) this.avisar("A sua conta saiu antes de a resposta sair: nada foi enviado.", true);
  }

  /** O que não foi, na linha e no aviso; no aviso, com o nome do que era. */
  private falhou(chave: string, a: Andamento, fase: "nao" | "duvida", texto: string) {
    this.por(chave, { ...a, fase, texto });
    const { oque } = a.opcao;
    this.avisar(`${oque}${/[.!?]$/.test(oque) ? "" : "."} ${texto}`, true);
  }

  private nao(chave: string, a: Andamento, texto: string, reler = false) {
    this.falhou(chave, a, "nao", texto);
    if (reler) this.mudou(chave, false);
  }

  private acabou(chave: string, a: Andamento) {
    this.por(chave, null);
    this.avisar(a.opcao.feito, false);
    this.mudou(chave, true);
  }

  private async como(c: Caminho): Promise<Como | { falha: Resultado } | null> {
    const r = await this.pedir("GET", c.ler, undefined, TODAS);
    if (r.tipo !== "ok") return { falha: r };
    try {
      const d = objeto(decodificarEnvelope<unknown>(r.corpo));
      return d && c.como(d);
    } catch {
      return null;
    }
  }

  private async mandar(chave: string): Promise<void> {
    const a = this.andamentos.get(chave);
    if (a?.fase !== "espera") return;
    const volta = this.volta;
    this.por(chave, { ...a, fase: "indo", texto: "Enviando…" });
    const c = caminhoDe(a.opcao.resposta);
    const antes = await this.como(c);
    if (this.volta !== volta) return;
    if (!antes) return this.nao(chave, a, FORA_DO_FORMATO);
    if ("falha" in antes) return this.nao(chave, a, porQueNao(antes.falha));
    if (antes.esta === "feita") return this.acabou(chave, a);
    if (antes.esta === "outra") return this.nao(chave, a, `${antes.frase} Nada foi enviado.`, true);
    const r = await this.pedir(c.metodo, c.rota, c.corpo);
    if (this.volta !== volta) return;
    if (r.tipo === "ok") return this.acabou(chave, a);
    if (!incerto(r)) return this.nao(chave, a, porQueNao(r), true);
    this.falhou(chave, a, "duvida", DUVIDA);
  }

  /** A dúvida só acaba com uma leitura que diz como ficou. */
  async lerDeNovo(chave: string): Promise<void> {
    const a = this.andamentos.get(chave);
    if (a?.fase !== "duvida") return;
    const volta = this.volta;
    this.por(chave, { ...a, fase: "indo", texto: "Lendo de novo…" });
    const agora = await this.como(caminhoDe(a.opcao.resposta));
    if (this.volta !== volta) return;
    if (!agora || "falha" in agora) return this.por(chave, a);
    if (agora.esta === "feita") return this.acabou(chave, a);
    this.nao(chave, a, agora.esta === "igual" ? "A resposta não foi gravada. Pode responder de novo." : `${agora.frase} A sua resposta não foi gravada.`, agora.esta === "outra");
  }
}

/** Depois de mandar gravar, a volta que não diz se gravou. */
const incerto = (r: Resultado): boolean => r.tipo === "rede" || r.tipo === "sem-sessao" || (r.tipo === "http" && (r.status >= 500 || r.status === 408));

function porQueNao(r: Resultado): string {
  if (r.tipo === "rede") return "Sem conexão: nada foi enviado.";
  if (r.tipo === "sem-acesso") return "O seu papel não alcança isso. Nada foi alterado.";
  if (r.tipo !== "http") return "Sua sessão venceu. Entre de novo: nada foi alterado.";
  if (r.status === 404) return "Isto não está mais ao seu alcance. Nada foi alterado.";
  const m = [...r.mensagem.replace(/\s+/g, " ").trim()].slice(0, 200).join("");
  const frase = !m || m.startsWith("<") ? "O Tenancy não respondeu como devia." : /[.!?]$/.test(m) ? m : `${m}.`;
  return `${frase} Nada foi alterado.`;
}
