// Os pedidos de abrir sessão que foram ao Tenancy, e quem vence: o sim de longe ou o clique daqui.
// Sem tela, sem disco e sem rede próprios. A regra que segura tudo é a marca de gasto: ela vai ao
// disco antes de qualquer abertura, e pedido gasto nunca abre por aqui, diga a API o que disser.
import {
  entender,
  ESPERA_DO_RETIRAR_MS,
  lerLista,
  lerPedido,
  MOSTRA_POR_MS,
  PERGUNTAR_A_CADA_MS,
  ROTA_DOS_PEDIDOS,
  rotaDeAbrir,
  rotaDeRetirar,
  type CorpoDoPedido,
  type Estado,
  type Resposta,
} from "./contrato";

/** Onde o pedido está neste computador. Nunca sai daqui. */
export interface Lugar {
  raiz: string;
  item: string;
}

/** O pedido lido do disco. `abrir` é o que a sessão vai ser, decidido aqui e guardado aqui. */
export interface Lido<A> {
  /** Muda se qualquer parte do pedido mudar: o sim vale só para o que foi mandado. */
  impressao: string;
  /** Falso quando só o clique daqui serve (falta a resposta da pessoa, falta a IA). */
  pode: boolean;
  corpo: Omit<CorpoDoPedido, "chave">;
  abrir: A;
}

/**
 * Como acabou. `recusado` e `venceu`: no Tenancy. `abriu`: pelo sim de longe. `aberto-aqui`: pelo clique.
 * `ja-abriu`: o Tenancy diz que já se gastou. `mudou` e `saiu`: o pedido daqui já não é o que foi mandado.
 * `nao-aceito`: o Tenancy não o aceitou. `nao-abriu`: gastou e nada abriu. `desligou`: a chave foi desligada.
 */
export type Fim = "recusado" | "venceu" | "abriu" | "aberto-aqui" | "ja-abriu" | "mudou" | "saiu" | "nao-aceito" | "nao-abriu" | "desligou";
const FINS: readonly unknown[] = ["recusado", "venceu", "abriu", "aberto-aqui", "ja-abriu", "mudou", "saiu", "nao-aceito", "nao-abriu", "desligou"];

export interface Registro<A = unknown> extends Lugar {
  corpo: CorpoDoPedido;
  abrir: A;
  impressao: string;
  /** De quem era a sessão que mandou. Outra conta neste computador não o manda, não o ouve e não o abre. */
  pessoa: string;
  criadoEm: number;
  /** O id na API, depois da primeira resposta. */
  id: string | null;
  /** Já saiu do computador ao menos uma vez, com ou sem resposta. */
  tentado: boolean;
  venceEm: string | null;
  /** A marca. Gravada antes de abrir, por qualquer caminho. */
  gasto: boolean;
  /** Falta avisar o Tenancy de que o pedido deixou de valer aqui. */
  retirar: boolean;
  fim: Fim | null;
}

/** Por que a aprovação de longe parou: só volta quando a pessoa mexe na chave ou entra de novo. */
export type Parada = "sem-prova" | "sem-rota";

export interface Maos<A> {
  /** O id da pessoa, só com a chave ligada por ela e a conta dentro; senão null, e nada sai nem abre. */
  quem(): string | null;
  /** O pedido à API com as duas provas. Nunca falha por exceção. */
  pedir(metodo: "GET" | "POST", rota: string, corpo?: unknown): Promise<Resposta>;
  /** Volta quando está no disco; falha quando não foi. */
  guardar(registros: Registro<A>[]): Promise<void>;
  /** Os pedidos que estão na fila deste computador; null quando não deu para ler. */
  fila(): Promise<Lugar[] | null>;
  ler(l: Lugar): Promise<Lido<A> | null>;
  /** Abre a sessão, como o clique daqui. Devolve se a IA recebeu o pedido. */
  abrir(r: Registro<A>): Promise<boolean>;
  novaChave(): string;
  agora(): number;
  esperar(ms: number): Promise<void>;
  /** A linha que diz como acabou. */
  acabou(r: Registro<A>): void;
}

/** O clique daqui: abriu, ou por que não pode. */
export type Clique<T> = { foi: true; valor: T } | { foi: false; porque: "abrindo" | "ja-abriu" };

const MAIOR_ESPERA_MS = 60_000;
/** O relógio do app não cai no milissegundo: a volta que chega um pouco antes não perde a vez. */
const FOLGA_MS = 1_000;

function valido<A>(b: unknown): b is Registro<A> {
  const r = (b ?? {}) as Partial<Registro<A>>;
  const textos = [r.raiz, r.item, r.impressao, r.pessoa, r.corpo?.chave, r.corpo?.titulo, r.corpo?.porque, r.corpo?.modelo, r.corpo?.modo];
  return (
    textos.every((t) => typeof t === "string") &&
    typeof r.criadoEm === "number" &&
    (r.id === null || typeof r.id === "string") &&
    [r.tentado, r.gasto, r.retirar].every((x) => typeof x === "boolean") &&
    (r.fim === null || FINS.includes(r.fim))
  );
}

export class PedidosDeLonge<A> {
  private registros: Registro<A>[];
  private retrato: readonly Registro<A>[] = [];
  private ouvintes = new Set<() => void>();
  /** O que já estava na fila quando a chave ligou ou o app abriu: fica só aqui. Quem entrou uma vez não volta a ser novo. */
  private conhecidos: Set<string> | null = null;
  /** Quem estava dentro quando os conhecidos foram anotados: entrou outra pessoa, ou ninguém, e a conta recomeça. */
  private deQuem: string | null = null;
  /** O pedido novo só vale quando duas leituras seguidas o acham igual: a IA pode estar no meio de escrevê-lo. */
  private vistos = new Map<string, string>();
  /** Abrindo agora, por qualquer caminho: o outro espera. */
  private abrindo = new Set<string>();
  private emVolta: Promise<void> | null = null;
  private perguntarApos = 0;
  private mandarApos = 0;
  private redeApos = 0;
  private falhas = 0;
  private parada: Parada | null = null;

  /** `guardados` é o que estava no disco. O que gastou e não acabou foi interrompido: não abre mais por aqui. */
  constructor(
    private maos: Maos<A>,
    guardados: unknown,
  ) {
    this.registros = (Array.isArray(guardados) ? guardados : []).filter(valido<A>).map((r) => (r.gasto && !r.fim ? { ...r, fim: "nao-abriu" as const, retirar: r.tentado } : { ...r }));
    this.retrato = this.registros.map((r) => ({ ...r }));
  }

  ver = (): readonly Registro<A>[] => this.retrato;
  parou = (): Parada | null => this.parada;
  /** Até quando o Tenancy pediu para não mandar mais; zero quando pode. */
  cheioAte = (): number => (this.mandarApos > this.maos.agora() ? this.mandarApos : 0);
  semResposta = (): boolean => this.falhas > 0;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  private avisar() {
    this.retrato = this.registros.map((r) => ({ ...r }));
    for (const f of [...this.ouvintes]) f();
  }

  private async guardar(): Promise<void> {
    this.avisar();
    await this.maos.guardar(this.registros.map((r) => ({ ...r })));
  }

  /** Grava o que não decide uma abertura: se falhar, a próxima gravação leva. */
  private async anotar(): Promise<void> {
    await this.guardar().catch(() => {});
  }

  private acabar(r: Registro<A>, fim: Fim, retirar = false) {
    if (r.fim) return;
    r.fim = fim;
    r.retirar = retirar && r.tentado;
    this.maos.acabou({ ...r });
  }

  /** O computador acordou ou a rede voltou: pergunta já, sem esperar a vez. */
  acordou() {
    this.perguntarApos = 0;
    this.redeApos = 0;
  }

  /** Quem entrou de novo, ou ligou a chave, tenta outra vez o que tinha parado. */
  recomecar() {
    this.parada = null;
    this.falhas = 0;
    this.acordou();
    this.avisar();
  }

  /** Uma volta: olha a fila daqui e, quando há o que dizer ou perguntar, fala com o Tenancy. Uma por vez. */
  olhar(): Promise<void> {
    return (this.emVolta ??= this.volta().finally(() => (this.emVolta = null)));
  }

  private async volta(): Promise<void> {
    const quem = this.maos.quem();
    if (quem !== this.deQuem) {
      this.deQuem = quem;
      this.conhecidos = null;
      this.vistos.clear();
    }
    if (!quem) return;
    const vale = () => this.maos.quem() === quem && !this.parada && this.maos.agora() >= this.redeApos - FOLGA_MS;
    await this.olharAFila(quem);
    if (vale()) await this.mandar(quem, vale);
    if (vale()) await this.perguntar(quem, vale);
    if (vale()) await this.retirarOQueFicou(quem, vale);
  }

  private vivos(quem: string) {
    return this.registros.filter((r) => r.pessoa === quem && !r.fim);
  }

  private async olharAFila(quem: string): Promise<void> {
    const fila = await this.maos.fila();
    if (!fila || this.maos.quem() !== quem) return;
    const naFila = new Set(fila.map((l) => l.item));
    this.conhecidos ??= new Set(naFila);
    let mudou = false;
    for (const r of this.vivos(quem)) {
      if (r.gasto) continue;
      const lido = naFila.has(r.item) ? await this.maos.ler(r) : null;
      if (r.fim || r.gasto || (lido && lido.impressao === r.impressao)) continue;
      this.acabar(r, lido ? "mudou" : "saiu", true);
      mudou = true;
    }
    for (const l of fila) {
      if (this.conhecidos?.has(l.item) || this.abrindo.has(l.item)) continue;
      const lido = await this.maos.ler(l);
      if (!lido?.pode || this.vistos.get(l.item) !== lido.impressao) {
        if (lido) this.vistos.set(l.item, lido.impressao);
        continue;
      }
      if (this.maos.quem() !== quem || !this.conhecidos) return;
      this.conhecidos.add(l.item);
      this.vistos.delete(l.item);
      this.registros.push({
        ...l,
        corpo: { chave: this.maos.novaChave().toLowerCase(), ...lido.corpo },
        abrir: lido.abrir,
        impressao: lido.impressao,
        pessoa: quem,
        criadoEm: this.maos.agora(),
        id: null,
        tentado: false,
        venceEm: null,
        gasto: false,
        retirar: false,
        fim: null,
      });
      mudou = true;
    }
    // O que acabou fica enquanto o pedido está na fila, para a linha dizer por quê.
    const ficam = this.registros.filter((r) => !r.fim || r.retirar || this.abrindo.has(r.item) || naFila.has(r.item));
    if (ficam.length !== this.registros.length) mudou = true;
    this.registros = ficam;
    if (mudou) await this.anotar();
  }

  private falhou() {
    this.falhas += 1;
    this.redeApos = this.maos.agora() + Math.min(MAIOR_ESPERA_MS, PERGUNTAR_A_CADA_MS * 2 ** (this.falhas - 1));
    this.avisar();
  }

  private respondeu() {
    if (!this.falhas) return;
    this.falhas = 0;
    this.avisar();
  }

  private parar(por: Parada) {
    this.parada = por;
    this.avisar();
  }

  private async mandar(quem: string, vale: () => boolean): Promise<void> {
    for (const r of this.vivos(quem).filter((x) => !x.id)) {
      if (!vale() || this.maos.agora() < this.mandarApos || r.fim) return;
      if (!r.tentado) {
        r.tentado = true;
        try {
          await this.guardar();
        } catch {
          // Sem disco não há onde marcar o gasto: o pedido não sai, e a próxima volta tenta de novo.
          r.tentado = false;
          return;
        }
        if (!vale() || r.fim) return;
      }
      const e = entender(await this.maos.pedir("POST", ROTA_DOS_PEDIDOS, r.corpo), lerPedido, this.maos.agora());
      if (e.tipo === "sem-sessao") return;
      if (e.tipo === "duvida" || (e.tipo === "ok" && e.valor.chave !== r.corpo.chave)) return this.falhou();
      this.respondeu();
      if (e.tipo === "sem-prova") return this.parar("sem-prova");
      if (e.tipo === "nao-achou") return this.parar("sem-rota");
      if (e.tipo === "espere") {
        this.mandarApos = e.ate;
        return this.avisar();
      }
      if (e.tipo === "ok") {
        r.id = e.valor.id;
        r.venceEm = e.valor.venceEm;
        this.perguntarApos = this.maos.agora() + PERGUNTAR_A_CADA_MS;
        await this.anotar();
        await this.aplicar(r, e.valor.estado, quem);
      } else {
        this.acabar(r, "nao-aceito");
        await this.anotar();
      }
    }
  }

  private async perguntar(quem: string, vale: () => boolean): Promise<void> {
    const dele = this.registros.filter((r) => r.pessoa === quem && r.tentado);
    if (!dele.some((r) => (!r.fim && !r.gasto) || (r.retirar && !r.id)) || this.maos.agora() < this.perguntarApos - FOLGA_MS) return;
    this.perguntarApos = this.maos.agora() + PERGUNTAR_A_CADA_MS;
    const e = entender(await this.maos.pedir("GET", ROTA_DOS_PEDIDOS), lerLista, this.maos.agora());
    if (e.tipo === "sem-sessao") return;
    if (e.tipo === "sem-prova") return this.parar("sem-prova");
    if (e.tipo === "nao-achou") return this.parar("sem-rota");
    if (e.tipo === "espere") return void (this.redeApos = e.ate);
    if (e.tipo !== "ok") return this.falhou();
    this.respondeu();
    for (const r of dele) {
      if (!vale()) return;
      // Só vale a resposta a um pedido que saiu daqui: a mesma chave e, sabido o id, o mesmo id.
      const p = e.valor.find((x) => x.chave === r.corpo.chave && (!r.id || x.id === r.id));
      if (p) {
        r.id = p.id;
        r.venceEm = p.venceEm;
        if (!r.fim) await this.aplicar(r, p.estado, quem);
      } else if (r.fim && !r.id) r.retirar = false;
      // Passou da hora em que a API ainda o mostra.
      else if (!r.fim && !r.gasto && r.id) this.acabar(r, "venceu");
    }
    await this.anotar();
  }

  private async aplicar(r: Registro<A>, estado: Estado, quem: string): Promise<void> {
    if (r.fim || r.gasto || estado === "ESPERANDO") return;
    if (estado === "APROVADO") return this.aprovado(r, quem);
    this.acabar(r, estado === "RECUSADO" ? "recusado" : estado === "VENCIDO" ? "venceu" : "ja-abriu");
    await this.anotar();
  }

  /** O sim chegou. Confere o pedido, marca gasto no disco, pede para abrir, e só com o 200 abre. */
  private async aprovado(r: Registro<A>, quem: string): Promise<void> {
    const lido = await this.maos.ler(r);
    if (r.fim || r.gasto || this.maos.quem() !== quem) return;
    if (!lido?.pode || lido.impressao !== r.impressao) {
      this.acabar(r, lido ? "mudou" : "saiu", true);
      return this.anotar();
    }
    r.gasto = true;
    this.abrindo.add(r.item);
    let abriu = false;
    try {
      try {
        await this.guardar();
      } catch {
        // Sem a marca no disco nada abre de longe. O clique daqui continua.
        return this.acabar(r, "nao-abriu", true);
      }
      if (this.maos.quem() !== quem) return this.acabar(r, "desligou", true);
      const e = entender(await this.maos.pedir("POST", rotaDeAbrir(r.id!)), lerPedido, this.maos.agora());
      const autorizou = e.tipo === "ok" && e.valor.id === r.id && e.valor.chave === r.corpo.chave && e.valor.estado === "ABERTO";
      if (!autorizou) {
        if (e.tipo === "sem-prova") this.parar("sem-prova");
        const estado = e.tipo === "resolvido" ? e.estado : null;
        return this.acabar(r, estado === "VENCIDO" ? "venceu" : estado === "RECUSADO" ? "recusado" : "nao-abriu");
      }
      // Desligou ou saiu da conta enquanto a resposta vinha: gastou, e nada abre.
      if (this.maos.quem() !== quem) return this.acabar(r, "desligou");
      abriu = true;
    } finally {
      if (!abriu) this.abrindo.delete(r.item);
      await this.anotar();
    }
    // A IA pode demorar a receber: a volta não espera por ela.
    void this.maos
      .abrir({ ...r })
      .catch(() => false)
      .then((recebeu) => {
        this.abrindo.delete(r.item);
        this.acabar(r, recebeu ? "abriu" : "nao-abriu");
        return this.anotar();
      });
  }

  /**
   * O clique daqui. Quem chega primeiro vence: se o sim de longe já está abrindo, o clique não abre outra;
   * senão o pedido se gasta aqui, o Tenancy fica sabendo e `abrir` corre. Sem rede, abre igual.
   */
  async daqui<T>(item: string, abrir: () => Promise<T>): Promise<Clique<T>> {
    if (this.abrindo.has(item)) return { foi: false, porque: "abrindo" };
    this.abrindo.add(item);
    try {
      const r = this.registros.find((x) => x.item === item && !x.fim);
      if (r) {
        r.gasto = true;
        r.fim = "aberto-aqui";
        r.retirar = r.tentado;
        await this.anotar();
        if (r.retirar && r.id && this.maos.quem() === r.pessoa && !(await this.avisarQueSaiu(r))) return { foi: false, porque: "ja-abriu" };
      }
      return { foi: true, valor: await abrir() };
    } finally {
      this.abrindo.delete(item);
      this.avisar();
    }
  }

  /** O `retirar`, com prazo. Falso só quando o Tenancy diz que o pedido já abriu. */
  private async avisarQueSaiu(r: Registro<A>): Promise<boolean> {
    const resposta = await Promise.race([this.maos.pedir("POST", rotaDeRetirar(r.id!)), this.maos.esperar(ESPERA_DO_RETIRAR_MS).then(() => null)]);
    if (!resposta) return true;
    const e = entender(resposta, lerPedido, this.maos.agora());
    // Sem resposta que sirva, o aviso fica para depois; qualquer outra encerra o assunto.
    if (e.tipo !== "duvida" && e.tipo !== "espere" && e.tipo !== "sem-sessao") r.retirar = false;
    const jaAbriu = e.tipo === "resolvido" && e.estado === "ABERTO";
    if (jaAbriu) r.fim = "ja-abriu";
    await this.anotar();
    return !jaAbriu;
  }

  private async retirarOQueFicou(quem: string, vale: () => boolean): Promise<void> {
    for (const r of this.registros.filter((x) => x.pessoa === quem && x.retirar)) {
      if (!vale()) return;
      if (this.maos.agora() - r.criadoEm > MOSTRA_POR_MS * 2) r.retirar = false;
      else if (r.id) {
        // Só informa: nada que volte daqui abre uma sessão.
        const e = entender(await this.maos.pedir("POST", rotaDeRetirar(r.id)), lerPedido, this.maos.agora());
        if (e.tipo === "sem-sessao") return;
        if (e.tipo === "duvida") return this.falhou();
        if (e.tipo === "espere") return void (this.redeApos = e.ate);
        r.retirar = false;
      }
    }
    await this.anotar();
  }

  /**
   * A chave foi desligada, e `quem()` já diz null. Os pedidos vivos se gastam aqui, o Tenancy é avisado
   * uma vez, e daí em diante nada mais sai. O que esperava na fila fica onde estava.
   */
  async desligar(): Promise<void> {
    this.conhecidos = null;
    this.vistos.clear();
    this.parada = null;
    const avisar: Registro<A>[] = [];
    for (const r of this.registros.filter((x) => !x.fim && !x.gasto)) {
      r.gasto = true;
      r.fim = "desligou";
      if (r.id) avisar.push(r);
    }
    for (const r of this.registros) {
      if (r.retirar && r.id) avisar.push(r);
      r.retirar = false;
    }
    await this.anotar();
    await Promise.race([Promise.all(avisar.map((r) => this.maos.pedir("POST", rotaDeRetirar(r.id!)))), this.maos.esperar(ESPERA_DO_RETIRAR_MS)]);
  }
}
