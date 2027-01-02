// A leitura do Agora: cada fonte com o seu estado, e a falha de uma não apaga as
// outras nem o que ela já tinha lido. Só GET: quem lê recebe uma função que não grava.
import { decodificarEnvelope, TODAS, type Pessoa, type Resultado } from "@novasce/tenancy";
import { lerAgenda, type Agenda } from "./agenda";
import type { ItemDoAgora } from "./agora";
import { doHoje, lerHoje, type Hoje } from "./hoje";
import { aceitaEntregas, cadaEntrega, dasDevolvidas, dasEntregas, lerDevolvidas, lerEntregas, type Devolvida, type Entrega } from "./review";
import { lerMeus, rotaDosMeus, type Meu } from "./meus";
import { dasEnquetes, dasFolgas, lerEnquetes, lerFolgas, perguntaDeUmToque, type Enquete, type Folga } from "./time";
import { casaDe, lerSemana, veDinheiro, type Semana } from "./semana";

export type EstadoDaFonte = "carregando" | "ok" | "rede" | "sem-acesso" | "erro" | "nao-pede";
export interface Fonte<T> {
  estado: EstadoDaFonte;
  valor: T | null;
  /** Quando `valor` foi lido. */
  lidoEm: number | null;
}
export interface Lido {
  hoje: Fonte<Hoje>;
  agenda: Fonte<Agenda>;
  entregas: Fonte<Entrega[]>;
  devolvidas: Fonte<Devolvida[]>;
  folgas: Fonte<Folga[]>;
  enquetes: Fonte<Enquete[]>;
  /** Os cartões da pessoa em Backlog e Fazendo. */
  meus: Fonte<Meu[]>;
  semana: Fonte<Semana>;
}

/** Um GET. `linha` diz de qual linha; sem ela, a rota não depende da linha. */
export type Ler = (rota: string, linha?: string) => Promise<Resultado>;

const VAZIA = { estado: "carregando", valor: null, lidoEm: null } as const;
const NAO_PEDE = { estado: "nao-pede", valor: null, lidoEm: null } as const;
const NADA_LIDO: Lido = { hoje: VAZIA, agenda: VAZIA, entregas: VAZIA, devolvidas: VAZIA, folgas: VAZIA, enquetes: VAZIA, meus: VAZIA, semana: VAZIA };
const SEM_RESPOSTAS: Lido = { ...NADA_LIDO, folgas: NAO_PEDE, enquetes: NAO_PEDE, meus: NAO_PEDE };

/** Onde mora cada tipo de resposta: a chave dela é `tipo:id`. */
const FONTE_DA_RESPOSTA: Record<string, "folgas" | "enquetes" | "entregas" | "meus"> = { folga: "folgas", enquete: "enquetes", aceite: "entregas", comecar: "meus", feito: "meus" };
/** Quantas enquetes de uma pergunta se abrem por leitura para mostrar as opções. */
const ENQUETES_ABERTAS = 5;
/** As fontes que só existem para responder daqui. */
const SO_PARA_RESPONDER: readonly (keyof Lido)[] = ["folgas", "enquetes", "meus"];

export class LeituraDoAgora {
  private lido: Lido = NADA_LIDO;
  private de: string | null = null;
  private volta = 0;
  private lendo: Promise<void> | null = null;
  /** A leitura que está no caminho saiu com ou sem o que se responde. */
  private lendoCom = false;
  /** O que já foi respondido daqui, na ordem: uma leitura que saiu antes não o traz de volta. */
  private respondidas: string[] = [];
  private ouvintes = new Set<() => void>();

  constructor(
    private pedir: Ler,
    private agora: () => number = Date.now,
    /** Responder daqui está ligado. Desligado, as folgas e as enquetes não se pedem, e nenhuma entrega se aceita daqui. */
    private responde = true,
  ) {
    this.lido = this.nadaLido();
  }

  private nadaLido = (): Lido => (this.responde ? NADA_LIDO : SEM_RESPOSTAS);

  /** Liga ou desliga o responder. Desligar tira da tela na hora; ligar pede uma leitura nova a quem chama. */
  comRespostas(sim: boolean) {
    if (sim === this.responde) return;
    this.responde = sim;
    const { entregas } = this.lido;
    const f = sim ? VAZIA : NAO_PEDE;
    this.mudar({ folgas: f, enquetes: f, meus: f, entregas: sim || !entregas.valor ? entregas : { ...entregas, valor: entregas.valor.map(soParaVer) } });
  }

  ver = (): Lido => this.lido;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  private mudar(e: Partial<Lido>) {
    this.lido = { ...this.lido, ...e };
    for (const f of [...this.ouvintes]) f();
  }

  /** Saiu da conta: nada do que era dela fica na memória nem na tela. */
  limpar() {
    this.volta += 1;
    this.lendo = null;
    this.de = null;
    this.respondidas = [];
    const nada = this.nadaLido();
    if (this.lido !== nada) this.mudar(nada);
  }

  /** O servidor confirmou a resposta: o item sai da lista agora, sem esperar a leitura. */
  respondeu(chave: string) {
    this.respondidas.push(chave);
    const [tipo] = chave.split(":");
    const campo = Object.hasOwn(FONTE_DA_RESPOSTA, tipo) ? FONTE_DA_RESPOSTA[tipo] : null;
    if (campo) this.mudar({ [campo]: { ...this.lido[campo], valor: semAs([chave], campo, this.lido[campo].valor) } } as Partial<Lido>);
  }

  /** Lê tudo o que a pessoa pode ver. Duas chamadas juntas são uma leitura só. */
  ler(eu: Pessoa): Promise<void> {
    if (this.de !== eu.id) {
      this.limpar();
      this.de = eu.id;
    }
    if (this.lendo && (this.lendoCom || !this.responde)) return this.lendo;
    // A que está no caminho saiu antes de ligar o responder: falta nela o que se responde.
    if (this.lendo) this.volta += 1;
    const volta = this.volta;
    this.lendoCom = this.responde;
    const uma = this.lerTudo(eu, volta).finally(() => {
      if (this.volta === volta) this.lendo = null;
    });
    return (this.lendo = uma);
  }

  private async lerTudo(eu: Pessoa, volta: number): Promise<void> {
    const jaRespondidas = this.respondidas.length;
    const fonte = async <C extends keyof Lido>(campo: C, pede: boolean, rota: string, ler: (dados: unknown) => Lido[C]["valor"], linha?: string, completar?: (v: NonNullable<Lido[C]["valor"]>) => Promise<Lido[C]["valor"]>) => {
      const por = (f: Fonte<unknown>) => {
        // Desligou no meio: o que só serve para responder não volta para a tela.
        if (!this.responde && SO_PARA_RESPONDER.includes(campo)) return;
        if (this.volta === volta) this.mudar({ [campo]: f } as Partial<Lido>);
      };
      if (!pede) return por(NAO_PEDE);
      const r = await this.pedir(rota, linha);
      if (r.tipo === "ok") {
        const cru = lerDados(r.corpo, ler);
        const lido = cru !== null && completar ? await completar(cru) : cru;
        const valor = semAs(this.respondidas.slice(jaRespondidas), campo, lido);
        return por(valor === null ? { ...this.lido[campo], estado: "erro" } : { estado: "ok", valor, lidoEm: this.agora() });
      }
      // Sem acesso, o que estava na tela sai: a pessoa pode ter perdido o papel.
      if (r.tipo === "sem-acesso" || (r.tipo === "http" && r.status === 404)) return por({ estado: "sem-acesso", valor: null, lidoEm: null });
      // Quem não tem acesso continua sem: a falha de agora não vira algo que faltou ler.
      if (this.responde && this.lido[campo].estado === "sem-acesso") return;
      por({ ...this.lido[campo], estado: r.tipo === "rede" ? "rede" : "erro" });
    };
    await Promise.all([
      fonte("hoje", true, "/hoje/fecho", lerHoje),
      fonte("agenda", true, "/agenda/compromissos", lerAgenda),
      fonte("entregas", aceitaEntregas(eu), "/tasks?status=REVIEW&kindNot=TICKET&origem=1", (d) => (this.responde ? lerEntregas(d) : (lerEntregas(d)?.map(soParaVer) ?? null)), TODAS),
      fonte("devolvidas", true, "/tasks/review/blocos", (d) => lerDevolvidas(d, eu.id), TODAS),
      fonte("folgas", this.responde, "/absences/pending", lerFolgas),
      fonte("enquetes", this.responde, "/team-polls", lerEnquetes, undefined, (e) => this.comAsOpcoes(e)),
      fonte("meus", this.responde, rotaDosMeus(eu.id), (d) => lerMeus(d, eu.id), TODAS),
      fonte("semana", veDinheiro(eu), "/finance/semanas?weeks=4", lerSemana),
    ]);
  }

  /** As opções das enquetes de uma pergunta só. Se uma não vier, vale o que já se tinha dela; sem nada, ela abre na web. */
  private async comAsOpcoes(enquetes: Enquete[]): Promise<Enquete[]> {
    const abrir = new Set(enquetes.filter((e) => e.perguntas === 1).slice(0, ENQUETES_ABERTAS));
    return Promise.all(
      enquetes.map(async (e) => {
        if (!abrir.has(e)) return e;
        const r = await this.pedir(`/team-polls/${encodeURIComponent(e.id)}`);
        const antes = this.lido.enquetes.valor?.find((x) => x.id === e.id)?.toque ?? null;
        return { ...e, toque: r.tipo === "ok" ? lerDados(r.corpo, perguntaDeUmToque) : antes };
      }),
    );
  }
}

/** A entrega sem o que a deixa ser aceita daqui. */
const soParaVer = ({ id, titulo, linha }: Entrega): Entrega => ({ id, titulo, linha });

/** A lista de uma fonte sem o que já foi respondido. O cartão que foi para Fazendo continua nela, na coluna nova. */
function semAs<T>(chaves: string[], campo: keyof Lido, valor: T): T {
  if (!chaves.length || !Array.isArray(valor)) return valor;
  const fora = new Set(chaves.filter((c) => FONTE_DA_RESPOSTA[c.split(":")[0]] === campo).map((c) => c.slice(c.indexOf(":") + 1)));
  const ficam = new Set(campo === "meus" ? chaves.filter((c) => c.startsWith("comecar:")).map((c) => c.slice("comecar:".length)) : []);
  return valor.flatMap((x: { id: string }) => (ficam.has(x.id) && !chaves.includes(`feito:${x.id}`) ? [{ ...x, status: "FAZENDO" }] : fora.has(x.id) ? [] : [x])) as T;
}

export function lerDados<T>(corpo: string, ler: (dados: unknown) => T | null): T | null {
  try {
    return ler(decodificarEnvelope<unknown>(corpo));
  } catch {
    return null;
  }
}

/** Tudo o que veio do Tenancy e espera a pessoa, sem ordem. */
export function itensDoTenancy(l: Lido, eu: Pessoa): ItemDoAgora[] {
  const o = (f: Fonte<unknown>) => ({ casa: casaDe(eu), vistoEm: f.lidoEm, semConexao: f.estado === "rede", eu });
  return [
    ...(l.hoje.valor ? doHoje(l.hoje.valor, o(l.hoje)) : []),
    ...(l.folgas.valor ? dasFolgas(l.folgas.valor, o(l.folgas)) : []),
    ...(l.enquetes.valor ? dasEnquetes(l.enquetes.valor, o(l.enquetes)) : []),
    ...(l.entregas.valor ? dasEntregas(l.entregas.valor, o(l.entregas)) : []),
    ...(l.devolvidas.valor ? dasDevolvidas(l.devolvidas.valor, o(l.devolvidas)) : []),
  ];
}

/** Os cartões que já vieram nessas mesmas leituras, um a um: os que voltaram para a pessoa e os que ela aceita. */
export function cartoesDoTenancy(l: Lido, eu: Pessoa): ItemDoAgora[] {
  const o = (f: Fonte<unknown>) => ({ casa: casaDe(eu), vistoEm: f.lidoEm, semConexao: f.estado === "rede", eu });
  return [...(l.devolvidas.valor ? dasDevolvidas(l.devolvidas.valor, o(l.devolvidas)) : []), ...(l.entregas.valor ? cadaEntrega(l.entregas.valor, o(l.entregas)) : [])];
}

/** As fontes de que a lista é feita. A agenda e o dinheiro da semana ficam ao lado dela. */
const daLista = (l: Lido): Fonte<unknown>[] => [l.hoje, l.entregas, l.devolvidas, l.folgas, l.enquetes];

export type EstadoDaLista = "carregando" | "lista" | "vazio" | "sem-rede" | "erro" | "sem-permissao";

/** O que a lista mostra. "Nada espera você" só quando tudo o que se pede respondeu. */
export function estadoDaLista(l: Lido, quantos: number): EstadoDaLista {
  if (quantos > 0) return "lista";
  const estados = daLista(l).map((f) => f.estado);
  if (estados.includes("rede")) return "sem-rede";
  if (estados.includes("erro")) return "erro";
  if (estados.includes("carregando")) return "carregando";
  return l.hoje.estado === "sem-acesso" ? "sem-permissao" : "vazio";
}

/** Tudo o que se pede para a lista já respondeu ao menos uma vez. Sem isto, contar os itens não dá o total. */
export const leituraInteira = (l: Lido): boolean => daLista(l).every((f) => f.valor !== null || f.estado === "sem-acesso" || f.estado === "nao-pede");

/** A mais antiga leitura que ainda está na tela depois de uma falha; null quando tudo está em dia. */
export function desatualizado(l: Lido): { motivo: "rede" | "erro"; desde: number | null } | null {
  const falhas = Object.values(l).filter((f: Fonte<unknown>) => f.estado === "rede" || f.estado === "erro");
  if (!falhas.length) return null;
  const lidas = falhas.flatMap((f) => (f.lidoEm === null ? [] : [f.lidoEm]));
  return { motivo: falhas.some((f) => f.estado === "rede") ? "rede" : "erro", desde: lidas.length ? Math.min(...lidas) : null };
}
