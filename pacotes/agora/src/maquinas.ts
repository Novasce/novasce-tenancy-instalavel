// As outras máquinas da própria pessoa, como o Tenancy as conta: o nome, quando deu notícia
// pela última vez e as sessões que pedem a pessoa. Só GET, das duas rotas que são da pessoa.
// O que não deu para ler nunca vira "nenhuma", e notícia velha leva a hora, nunca "agora".
import type { Pessoa } from "@novasce/tenancy";
import { instante, objeto, texto, vistoAs } from "./hora";
import { lerDados, type Fonte, type Ler } from "./leitura";

export interface MaquinaDaPessoa {
  id: string;
  nome: string;
  status: string;
  /** O último sinal de vida da máquina, ou null se ela nunca deu. */
  sinalEm: number | null;
}

export type OQueQuer = "licenca" | "pergunta" | "login" | "erro" | "caiu" | "terminou" | "parada";

export interface SessaoDeLa {
  titulo: string;
  quer: OQueQuer;
  desde: number | null;
}

export interface SessoesDeLa {
  /** Quando a lista de sessões dela chegou ao Tenancy. */
  vistoEm: number | null;
  /** O Tenancy não recebeu lista dela na última hora: as de antes ele já não conta. */
  semLista: boolean;
  /** As que pedem a pessoa e as paradas, na ordem do Tenancy. */
  sessoes: SessaoDeLa[];
  trabalhando: number;
}

export interface EsperamLa {
  porMaquina: ReadonlyMap<string, SessoesDeLa>;
  /** Quanto o relógio do Tenancy está à frente do daqui; null se ele não disse a hora. */
  relogio: number | null;
}

export interface MaquinasLidas {
  maquinas: Fonte<MaquinaDaPessoa[]>;
  esperam: Fonte<EsperamLa>;
}

/** Até aqui a notícia é de agora; é a mesma régua do Tenancy. */
export const NOTICIA_FRESCA_MS = 3 * 60_000;
const QUER: readonly OQueQuer[] = ["licenca", "pergunta", "login", "erro", "caiu", "terminou"];

/** Cada item tem de ter a forma certa: um torto derruba a leitura, em vez de sumir calado. */
function cada<T>(lista: unknown, ler: (o: Record<string, unknown>) => T | null): T[] | null {
  if (!Array.isArray(lista)) return null;
  const lidos = lista.map((x) => {
    const o = objeto(x);
    return o && ler(o);
  });
  return lidos.includes(null) ? null : (lidos as T[]);
}

export const lerMaquinas = (dados: unknown): MaquinaDaPessoa[] | null =>
  cada(dados, (o) => {
    const [id, nome, status] = [texto(o.id), texto(o.name), texto(o.status)];
    return id && nome && status ? { id, nome, status, sinalEm: instante(o.lastSignalAt) } : null;
  });

function lerSessaoDeLa(o: Record<string, unknown>): SessaoDeLa | null {
  const estado = texto(o.estado);
  if (!estado) return null;
  const quer = QUER.find((q) => q === o.motivo) ?? (estado === "aprovacao" ? "licenca" : estado === "pergunta" ? "pergunta" : "parada");
  // A restrita vem sem o nome; se um dia ele vier, não aparece.
  return { titulo: o.restrita === true ? "Uma sessão restrita" : (texto(o.titulo) ?? "Sessão sem nome"), quer, desde: instante(o.desde) };
}

export function lerEsperam(dados: unknown, agora: number): EsperamLa | null {
  const o = objeto(dados);
  const maquinas = cada(o?.maquinas, (m): [string, SessoesDeLa] | null => {
    const id = texto(m.id);
    const sessoes = cada(m.sessoes, lerSessaoDeLa);
    if (!id || !sessoes || typeof m.trabalhando !== "number") return null;
    const vistoEm = instante(m.vistoEm);
    return [id, { vistoEm, semLista: m.semFotoRecente === true || vistoEm === null, sessoes, trabalhando: m.trabalhando }];
  });
  if (!maquinas) return null;
  const la = instante(o?.lidoEm);
  return { porMaquina: new Map(maquinas), relogio: la === null ? null : la - agora };
}

const VAZIA = { estado: "carregando", valor: null, lidoEm: null } as const;
const NADA_LIDO: MaquinasLidas = { maquinas: VAZIA, esperam: VAZIA };

export class LeituraDasMaquinas {
  private lido = NADA_LIDO;
  private de: string | null = null;
  private volta = 0;
  private lendo: Promise<void> | null = null;
  private ouvintes = new Set<() => void>();

  constructor(
    private pedir: Ler,
    private agora: () => number = Date.now,
  ) {}

  ver = (): MaquinasLidas => this.lido;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  private mudar(e: Partial<MaquinasLidas>) {
    this.lido = { ...this.lido, ...e };
    for (const f of [...this.ouvintes]) f();
  }

  /** Saiu da conta: nada do que era dela fica na memória nem na tela. */
  limpar() {
    this.volta += 1;
    this.lendo = null;
    this.de = null;
    if (this.lido !== NADA_LIDO) this.mudar(NADA_LIDO);
  }

  /** Duas chamadas juntas são uma leitura só. */
  ler(eu: Pessoa): Promise<void> {
    if (this.de !== eu.id) {
      this.limpar();
      this.de = eu.id;
    }
    if (this.lendo) return this.lendo;
    const volta = this.volta;
    const uma = Promise.all([this.fonte(volta, "maquinas", "/os/me/maquinas", lerMaquinas), this.fonte(volta, "esperam", "/os/me/esperam-voce", (d) => lerEsperam(d, this.agora()))]).then(() => {
      if (this.volta === volta) this.lendo = null;
    });
    return (this.lendo = uma);
  }

  private async fonte<C extends keyof MaquinasLidas>(volta: number, campo: C, rota: string, ler: (dados: unknown) => MaquinasLidas[C]["valor"]) {
    const r = await this.pedir(rota);
    if (this.volta !== volta) return;
    const por = (f: Fonte<unknown>) => this.mudar({ [campo]: f } as Partial<MaquinasLidas>);
    if (r.tipo === "ok") {
      const valor = lerDados(r.corpo, ler);
      return por(valor === null ? { ...this.lido[campo], estado: "erro" } : { estado: "ok", valor, lidoEm: this.agora() });
    }
    // Sem acesso, o que estava na tela sai: a pessoa pode ter perdido o papel.
    if (r.tipo === "sem-acesso" || (r.tipo === "http" && r.status === 404)) return por({ estado: "sem-acesso", valor: null, lidoEm: null });
    por({ ...this.lido[campo], estado: r.tipo === "rede" ? "rede" : "erro" });
  }
}

const NAO_ATIVA: Record<string, string> = {
  PERDIDA: "Marcada como perdida no Tenancy.",
  ESPERANDO_DEVOLUCAO: "Espera a devolução.",
  A_CONFIRMAR: "Espera a confirmação de quem cuida das máquinas.",
};
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Uma máquina pronta para a tela: cada frase já diz até onde se sabe. */
export interface LinhaDaMaquina {
  id: string;
  nome: string;
  noticia: string;
  /** A notícia é de agora. */
  fresca: boolean;
  resumo: string;
  sessoes: SessaoDeLa[];
}

export function linhaDaMaquina(m: MaquinaDaPessoa, esperam: Fonte<EsperamLa>, daqui: number): LinhaDaMaquina {
  const de = esperam.valor?.porMaquina.get(m.id);
  const relogio = esperam.valor?.relogio ?? null;
  const agora = daqui + (relogio ?? 0);
  // "Agora" só sai de uma leitura que respondeu e que trouxe a hora do Tenancy: o relógio daqui pode estar
  // torto, e sem conexão ninguém sabe do agora. Fora disso, a hora da notícia.
  const deAgora = (ms: number) => esperam.estado === "ok" && relogio !== null && Math.abs(agora - ms) <= NOTICIA_FRESCA_MS;
  const ultima = Math.max(m.sinalEm ?? 0, de?.vistoEm ?? 0) || null;
  const fresca = ultima !== null && deAgora(ultima);
  const noticia = ultima === null ? "Ainda não deu notícia" : fresca ? "Deu notícia agora" : `Última notícia ${vistoAs(ultima, agora)}`;
  const linha = (resumo: string, sessoes: SessaoDeLa[] = []) => ({ id: m.id, nome: m.nome, noticia, fresca, resumo, sessoes });

  if (Object.hasOwn(NAO_ATIVA, m.status)) return linha(NAO_ATIVA[m.status]);
  if (!esperam.valor) return linha(esperam.estado === "carregando" ? "Lendo as sessões dela…" : esperam.estado === "sem-acesso" ? "As sessões dela não estão liberadas para a sua conta." : "Não deu para ler as sessões dela.");
  if (!de) return linha("O Tenancy não mostra as sessões dela para você.");
  if (de.vistoEm === null) return linha("Ainda não mandou a lista de sessões.");
  if (de.semLista) return linha(`A lista de sessões dela parou de chegar. A última veio ${vistoAs(de.vistoEm, agora)}.`);
  const paradas = de.sessoes.filter((s) => s.quer === "parada").length;
  const pedem = de.sessoes.length - paradas;
  const partes = [pedem ? plural(pedem, "sessão espera você", "sessões esperam você") : "Nenhuma sessão espera você", ...(de.trabalhando ? [`${de.trabalhando} trabalhando`] : []), ...(paradas ? [plural(paradas, "parada", "paradas")] : [])];
  return linha(`${partes.join(", ")}${deAgora(de.vistoEm) ? "" : `, pela lista que chegou ${vistoAs(de.vistoEm, agora)}`}.`, de.sessoes);
}
