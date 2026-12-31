// A leitura do Agora: cada fonte com o seu estado, e a falha de uma não apaga as
// outras nem o que ela já tinha lido. Só GET: quem lê recebe uma função que não grava.
import { decodificarEnvelope, TODAS, type Pessoa, type Resultado } from "@novasce/tenancy";
import { lerAgenda, type Agenda } from "./agenda";
import type { ItemDoAgora } from "./agora";
import { doHoje, lerHoje, type Hoje } from "./hoje";
import { aceitaEntregas, cadaEntrega, dasDevolvidas, dasEntregas, lerDevolvidas, lerEntregas, type Devolvida, type Entrega } from "./review";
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
  semana: Fonte<Semana>;
}

/** Um GET. `linha` diz de qual linha; sem ela, a rota não depende da linha. */
export type Ler = (rota: string, linha?: string) => Promise<Resultado>;

const VAZIA = { estado: "carregando", valor: null, lidoEm: null } as const;
const NADA_LIDO: Lido = { hoje: VAZIA, agenda: VAZIA, entregas: VAZIA, devolvidas: VAZIA, semana: VAZIA };

export class LeituraDoAgora {
  private lido: Lido = NADA_LIDO;
  private de: string | null = null;
  private volta = 0;
  private lendo: Promise<void> | null = null;
  private ouvintes = new Set<() => void>();

  constructor(
    private pedir: Ler,
    private agora: () => number = Date.now,
  ) {}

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
    if (this.lido !== NADA_LIDO) this.mudar(NADA_LIDO);
  }

  /** Lê tudo o que a pessoa pode ver. Duas chamadas juntas são uma leitura só. */
  ler(eu: Pessoa): Promise<void> {
    if (this.de !== eu.id) {
      this.limpar();
      this.de = eu.id;
    }
    if (this.lendo) return this.lendo;
    const volta = this.volta;
    const uma = this.lerTudo(eu, volta).finally(() => {
      if (this.volta === volta) this.lendo = null;
    });
    return (this.lendo = uma);
  }

  private async lerTudo(eu: Pessoa, volta: number): Promise<void> {
    const fonte = async <C extends keyof Lido>(campo: C, pede: boolean, rota: string, ler: (dados: unknown) => Lido[C]["valor"], linha?: string) => {
      const por = (f: Fonte<unknown>) => {
        if (this.volta === volta) this.mudar({ [campo]: f } as Partial<Lido>);
      };
      if (!pede) return por({ estado: "nao-pede", valor: null, lidoEm: null });
      const r = await this.pedir(rota, linha);
      const antes = this.lido[campo];
      if (r.tipo === "ok") {
        const valor = lerDados(r.corpo, ler);
        return por(valor === null ? { ...antes, estado: "erro" } : { estado: "ok", valor, lidoEm: this.agora() });
      }
      // Sem acesso, o que estava na tela sai: a pessoa pode ter perdido o papel.
      if (r.tipo === "sem-acesso" || (r.tipo === "http" && r.status === 404)) return por({ estado: "sem-acesso", valor: null, lidoEm: null });
      por({ ...antes, estado: r.tipo === "rede" ? "rede" : "erro" });
    };
    await Promise.all([
      fonte("hoje", true, "/hoje/fecho", lerHoje),
      fonte("agenda", true, "/agenda/compromissos", lerAgenda),
      fonte("entregas", aceitaEntregas(eu), "/tasks?status=REVIEW&kindNot=TICKET&origem=1", lerEntregas, TODAS),
      fonte("devolvidas", true, "/tasks/review/blocos", (d) => lerDevolvidas(d, eu.id), TODAS),
      fonte("semana", veDinheiro(eu), "/finance/semanas?weeks=4", lerSemana),
    ]);
  }
}

function lerDados<T>(corpo: string, ler: (dados: unknown) => T | null): T | null {
  try {
    return ler(decodificarEnvelope<unknown>(corpo));
  } catch {
    return null;
  }
}

/** Tudo o que veio do Tenancy e espera a pessoa, sem ordem. */
export function itensDoTenancy(l: Lido, eu: Pessoa): ItemDoAgora[] {
  const o = (f: Fonte<unknown>) => ({ casa: casaDe(eu), vistoEm: f.lidoEm, semConexao: f.estado === "rede" });
  return [
    ...(l.hoje.valor ? doHoje(l.hoje.valor, o(l.hoje)) : []),
    ...(l.entregas.valor ? dasEntregas(l.entregas.valor, o(l.entregas)) : []),
    ...(l.devolvidas.valor ? dasDevolvidas(l.devolvidas.valor, o(l.devolvidas)) : []),
  ];
}

/** Os cartões que já vieram nessas mesmas leituras, um a um: os que voltaram para a pessoa e os que ela aceita. */
export function cartoesDoTenancy(l: Lido, eu: Pessoa): ItemDoAgora[] {
  const o = (f: Fonte<unknown>) => ({ casa: casaDe(eu), vistoEm: f.lidoEm, semConexao: f.estado === "rede" });
  return [...(l.devolvidas.valor ? dasDevolvidas(l.devolvidas.valor, o(l.devolvidas)) : []), ...(l.entregas.valor ? cadaEntrega(l.entregas.valor, o(l.entregas)) : [])];
}

export type EstadoDaLista = "carregando" | "lista" | "vazio" | "sem-rede" | "erro" | "sem-permissao";

/** O que a lista mostra. "Nada espera você" só quando tudo o que se pede respondeu. */
export function estadoDaLista(l: Lido, quantos: number): EstadoDaLista {
  if (quantos > 0) return "lista";
  const estados = [l.hoje, l.entregas, l.devolvidas].map((f) => f.estado);
  if (estados.includes("rede")) return "sem-rede";
  if (estados.includes("erro")) return "erro";
  if (estados.includes("carregando")) return "carregando";
  return l.hoje.estado === "sem-acesso" ? "sem-permissao" : "vazio";
}

/** Tudo o que se pede para a lista já respondeu ao menos uma vez. Sem isto, contar os itens não dá o total. */
export const leituraInteira = (l: Lido): boolean => [l.hoje, l.entregas, l.devolvidas].every((f) => f.valor !== null || f.estado === "sem-acesso" || f.estado === "nao-pede");

/** A mais antiga leitura que ainda está na tela depois de uma falha; null quando tudo está em dia. */
export function desatualizado(l: Lido): { motivo: "rede" | "erro"; desde: number | null } | null {
  const falhas = Object.values(l).filter((f: Fonte<unknown>) => f.estado === "rede" || f.estado === "erro");
  if (!falhas.length) return null;
  const lidas = falhas.flatMap((f) => (f.lidoEm === null ? [] : [f.lidoEm]));
  return { motivo: falhas.some((f) => f.estado === "rede") ? "rede" : "erro", desde: lidas.length ? Math.min(...lidas) : null };
}
