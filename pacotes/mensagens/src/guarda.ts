// A guarda do que a pessoa escreveu e não enviou: um arquivo só, uma linha por rascunho, na pasta de
// dados do app. Cada linha é de uma pessoa; a de outra fica no arquivo e nunca aparece.
import { objeto, texto } from "@novasce/agora";
import type { Mensagem } from "./mensagem";

export type Cita = NonNullable<Mensagem["cita"]>;
/** Uma mensagem que saiu, ou que ia sair. A mesma chave nunca grava duas vezes. */
export interface Envio {
  chave: string;
  texto: string;
  /** O que estava na caixa ao enviar, como a pessoa digitou: é o começo que sai dela quando grava. */
  bruto: string;
  cita: string | null;
  /** O instante da última mensagem que estava na tela: a que entrou vem depois dela. */
  depoisDe: string | null;
}
export interface Rascunho {
  texto: string;
  cita: Cita | null;
  envio: Envio | null;
  /** O envio saiu e não se sabe se gravou. */
  duvida: boolean;
}

export interface DiscoDosRascunhos {
  ler(): Promise<string[]>;
  /** O arquivo inteiro, de uma vez. Sem linhas, ele sai. */
  gravar(linhas: string[]): Promise<void>;
}

const ESPERA_MS = 200;

interface Linha extends Rascunho {
  de: string;
  onde: string;
  quando: number;
}

function lerLinha(bruta: string): Linha | null {
  try {
    const l = objeto(JSON.parse(bruta));
    const de = texto(l?.de);
    const onde = texto(l?.onde);
    if (l?.v !== 1 || !de || !onde || typeof l.texto !== "string" || typeof l.quando !== "number") return null;
    const c = objeto(l.cita);
    const e = objeto(l.envio);
    const envio = e && typeof e.chave === "string" && typeof e.texto === "string" ? { chave: e.chave, texto: e.texto, bruto: typeof e.bruto === "string" ? e.bruto : e.texto, cita: texto(e.cita), depoisDe: texto(e.depoisDe) } : null;
    return {
      de,
      onde,
      texto: l.texto,
      quando: l.quando,
      cita: c && texto(c.id) ? { id: texto(c.id)!, quem: texto(c.quem) ?? "", texto: texto(c.texto) ?? "" } : null,
      envio,
      duvida: l.duvida === true && envio !== null,
    };
  } catch {
    return null;
  }
}

export class Guarda {
  /** A última gravação não foi ao disco: fechar o app agora perde o texto. */
  falhou = false;
  aoMudar: () => void = () => {};
  private linhas = new Map<string, Linha>();
  /** O que este app não conhece fica no arquivo como está. */
  private outras: string[] = [];
  private leu = false;
  private lendo: Promise<void> | null = null;
  private suja = false;
  private esperando = false;
  private fila: Promise<void> = Promise.resolve();

  constructor(
    private disco: DiscoDosRascunhos,
    private agora: () => number,
    private esperar: (ms: number) => Promise<void>,
  ) {}

  /** Os rascunhos de uma pessoa, por conversa ou fio. Se o disco não abre, volta o que há na memória. */
  async de(pessoa: string): Promise<Map<string, Rascunho>> {
    await this.ler().catch(() => this.andou(true));
    return new Map([...this.linhas.values()].filter((l) => l.de === pessoa).map((l) => [l.onde, l]));
  }

  private ler(): Promise<void> {
    if (this.leu) return Promise.resolve();
    return (this.lendo ??= this.disco
      .ler()
      .then((brutas) => {
        for (const b of brutas) {
          const l = lerLinha(b);
          if (!l) {
            this.outras.push(b);
            continue;
          }
          const k = `${l.de} ${l.onde}`;
          const ja = this.linhas.get(k);
          if (!ja || ja.quando < l.quando) this.linhas.set(k, l);
        }
        this.leu = true;
      })
      .finally(() => (this.lendo = null)));
  }

  /** O rascunho de agora. Vazio e sem dúvida, a linha sai. */
  por(pessoa: string, onde: string, r: Rascunho) {
    const k = `${pessoa} ${onde}`;
    if (r.texto || r.cita || r.duvida) this.linhas.set(k, { de: pessoa, onde, texto: r.texto, cita: r.cita, envio: r.envio, duvida: r.duvida, quando: this.agora() });
    else if (!this.linhas.delete(k)) return;
    this.sujou();
  }

  /** A pessoa saiu da conta: nada do que era dela fica neste computador. */
  esquecer(pessoa: string) {
    for (const [k, l] of this.linhas) if (l.de === pessoa) this.linhas.delete(k);
    this.sujou();
  }

  private sujou() {
    this.suja = true;
    if (this.esperando) return;
    this.esperando = true;
    void this.esperar(ESPERA_MS).then(() => {
      this.esperando = false;
      return this.despejar().catch(() => {});
    });
  }

  /** Põe no disco o que falta. Falha com o motivo, e o texto fica para a próxima vez. */
  despejar(): Promise<void> {
    const vez = this.fila.then(async () => {
      if (!this.suja) return;
      try {
        // Sem ler antes, gravar apagaria o que outra abertura deixou.
        await this.ler();
        this.suja = false;
        await this.disco.gravar([...this.outras, ...[...this.linhas.values()].map((l) => JSON.stringify({ v: 1, ...l }))]);
        this.andou(false);
      } catch (e) {
        this.suja = true;
        this.andou(true);
        throw e;
      }
    });
    this.fila = vez.catch(() => {});
    return vez;
  }

  private andou(falhou: boolean) {
    if (this.falhou === falhou) return;
    this.falhou = falhou;
    this.aoMudar();
  }
}
