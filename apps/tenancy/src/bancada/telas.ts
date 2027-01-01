// Os terminais da tela, um por painel aberto, vivos enquanto a sessão vive
// (trocar de página não perde o que já foi desenhado). Ligam a mão do host ao
// xterm e a vigia de cada sessão de agente à Bancada.
import type { Jeito, Pedido } from "@novasce/sessoes";
import { lerJeito, lerPedido, lerTela, linhaDoModo, maisSolto, noMaximo, passoDoJeito, TECLA_DO_JEITO } from "@novasce/sessoes";
import type { Bancada, EstadoDaSessao, SessaoDaBancada } from "./bancada";
import { entregar, type Entrega } from "./entrega";
import { ultimasLinhas } from "./tela";
import type { CriarTerminal, TerminalDaTela } from "./terminal";
import { Vigia } from "./vigia";

interface Painel {
  sessao: string;
  termo: TerminalDaTela;
  vigia: Vigia | null;
  /** O último tamanho mandado ao programa. */
  colunas?: number;
  linhas?: number;
  /** O último jeito que o rodapé da CLI mostrou: um pedido de permissão na frente esconde o rodapé. */
  jeito?: Jeito | null;
  desligar: () => void;
}

/**
 * Como acabou a troca do jeito. `agora` é o que a tela da CLI diz depois dela; quando ela não diz,
 * `noMaximo` é até onde ela pode ter ido, pela ordem dos modos.
 */
export type TrocaDoJeito =
  | { trocou: true; antes: Jeito | null }
  | { trocou: false; porque: "ocupada" | "nao-reconhece" | "saiu" }
  | { trocou: false; porque: "nao-confirmou"; agora: Jeito | null; noMaximo: Jeito | null };

const ESPERA_DO_JEITO_MS = 2_500;
/** Sem ver o modo, a tecla não se confirma: é só o tempo de a CLI a ler. */
const AS_CEGAS_MS = 800;
/** Um modo sem nome no rodapé pode ser a CLI no meio do desenho: espera ela assentar. */
const ASSENTAR_MS = 400;
/** Quantas vezes insistir com a CLI que não responde à tecla num modo mais solto que o de partida. */
const INSISTIR = 3;

const AGENTES = new Set(["claude", "codex", "agy"]);

export class Telas {
  private paineis = new Map<string, Painel>();
  /** O pedido lido na última volta, por sessão: a tecla só vai se a tela ainda for a mesma. */
  readonly pedidos = new Map<string, Pedido>();
  private ouvintes = new Set<() => void>();
  /** As sessões vistas só pelas falas. Fica na memória: o app abre sempre no terminal. */
  private soFalas = new Set<string>();
  /** As que estão trocando de jeito: uma troca por vez. */
  private trocando = new Set<string>();

  constructor(
    private bancada: Bancada,
    private criar: CriarTerminal,
    private escuro: () => boolean,
  ) {
    bancada.ouvir(() => this.sincronizar());
    this.sincronizar();
  }

  ouvir(f: () => void): () => void {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  }

  private avisar() {
    for (const f of this.ouvintes) f();
  }

  painel(terminalId: string): TerminalDaTela | null {
    return this.paineis.get(terminalId)?.termo ?? null;
  }

  /** Cria o terminal de cada painel novo e solta os que fecharam. */
  sincronizar(): void {
    const vivos = new Set<string>();
    for (const s of this.bancada.sessoes()) {
      if (s.terminal) {
        vivos.add(s.terminal.id);
        if (!this.paineis.has(s.terminal.id)) this.ligar(s, s.terminal.id, AGENTES.has(s.programa));
      }
      if (s.extra) {
        vivos.add(s.extra.id);
        if (!this.paineis.has(s.extra.id)) this.ligar(s, s.extra.id, false);
      }
    }
    for (const [id, p] of this.paineis) {
      if (vivos.has(id)) continue;
      p.desligar();
      p.termo.dispose();
      this.paineis.delete(id);
    }
  }

  private ligar(s: SessaoDaBancada, terminalId: string, agente: boolean): void {
    const mao = this.bancada.mao;
    const termo = this.criar({ escuro: this.escuro() });
    const vigia = agente ? new Vigia(termo, this.bancada.agora(), true) : null;
    const fora = mao.terminal.aoReceber(terminalId, (dados) => new Promise<void>((desenhou) => termo.write(dados, desenhou)));
    const dentro = termo.onData((dados) => void mao.terminal.escrever(terminalId, dados).catch(() => {}));
    const sino = termo.onBell(() => vigia?.campainha(this.bancada.agora()));
    this.paineis.set(terminalId, {
      sessao: s.id,
      termo,
      vigia,
      desligar: () => {
        fora();
        dentro.dispose();
        sino.dispose();
      },
    });
  }

  /** O terminal ocupa a caixa dele, e o programa recebe o tamanho novo. */
  ajustar(terminalId: string): void {
    const p = this.paineis.get(terminalId);
    const novo = p?.termo.ajustar?.();
    if (!p || !novo || (p.colunas === novo.colunas && p.linhas === novo.linhas)) return;
    Object.assign(p, novo);
    void this.bancada.mao.terminal.redimensionar(terminalId, novo.colunas, novo.linhas).catch(() => {});
  }

  /** Uma volta da leitura (a cada 2 s): estado de cada sessão de agente. */
  ler(ativa: string | null): void {
    const agora = this.bancada.agora();
    this.bancada.carimbar();
    for (const p of this.paineis.values()) {
      if (!p.vigia) continue;
      const s = this.bancada.sessao(p.sessao);
      if (!s?.terminal || s.estado === "encerrando") continue;
      if (p.sessao === ativa) p.vigia.vista(agora);
      const l = p.vigia.ler(agora, 0);
      if (l.pedido && l.estado.estado === "pediu-permissao") this.pedidos.set(s.id, l.pedido);
      else this.pedidos.delete(s.id);
      this.bancada.mudarEstado(s.id, l.estado.estado as EstadoDaSessao);
    }
    this.avisar();
  }

  /**
   * Responde ao pedido com a tecla da CLI, só se a pergunta na tela ainda é a
   * mesma que a pessoa leu. Devolve false quando a pergunta mudou.
   */
  async responder(sessao: string, tecla: string): Promise<boolean> {
    const s = this.bancada.sessao(sessao);
    const lido = this.pedidos.get(sessao);
    if (!s?.terminal || !lido) return false;
    const termo = this.painel(s.terminal.id);
    const agora = termo ? lerPedido(ultimasLinhas(termo)) : null;
    if (!agora || agora.assinatura !== lido.assinatura) return false;
    await this.bancada.mao.terminal.escrever(s.terminal.id, tecla);
    this.pedidos.delete(sessao);
    this.avisar();
    return true;
  }

  /** O pedido inteiro para a CLI desta sessão, quando ela estiver pronta. Sair do app espera. */
  entregar(sessao: string, texto: string, demorou?: () => void): Promise<Entrega> {
    const terminal = this.bancada.sessao(sessao)?.terminal?.id;
    if (!terminal) return Promise.resolve("saiu");
    return entregar(texto, {
      termo: () => {
        const s = this.bancada.sessao(sessao);
        return s?.terminal?.id === terminal && s.estado !== "encerrando" ? this.painel(terminal) : null;
      },
      escrever: (dados) => this.bancada.mao.terminal.escrever(terminal, dados),
      esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
      demorou,
    });
  }

  /** Digitar para a sessão só com a caixa vazia, como o Mac. */
  async digitar(sessao: string, texto: string): Promise<boolean> {
    const s = this.bancada.sessao(sessao);
    const p = s?.terminal ? this.paineis.get(s.terminal.id) : undefined;
    if (!s?.terminal || !p?.vigia) return false;
    const l = p.vigia.ler(this.bancada.agora(), 0);
    if (!l.leitura.promptLivre) return false;
    await this.bancada.mao.terminal.escrever(s.terminal.id, texto);
    return true;
  }

  /** A segunda vista da mesma sessão: o terminal continua vivo por baixo, do mesmo tamanho. */
  soAsFalas(sessao: string): boolean {
    return this.soFalas.has(sessao);
  }

  verSoAsFalas(sessao: string, sim: boolean): void {
    if (sim) this.soFalas.add(sessao);
    else this.soFalas.delete(sessao);
    this.avisar();
  }

  /** O que a tela da CLI diz do jeito dela; undefined enquanto não disse nada, null quando o modo é desconhecido. */
  jeito(sessao: string): Jeito | null | undefined {
    const s = this.bancada.sessao(sessao);
    const p = s?.programa === "claude" && s.terminal ? this.paineis.get(s.terminal.id) : undefined;
    if (!p) return undefined;
    const lido = lerJeito(ultimasLinhas(p.termo));
    if (lido) p.jeito = lido.jeito;
    return p.jeito;
  }

  /**
   * Só com a CLI parada e a caixa vazia. Num pedido de edição do Claude, a mesma
   * tecla libera todas as edições: por isso a tela se relê antes de cada uma.
   */
  podeMudarOJeito(sessao: string): boolean {
    const s = this.bancada.sessao(sessao);
    const termo = s?.programa === "claude" && s.terminal && s.estado !== "encerrando" ? this.painel(s.terminal.id) : null;
    return !!termo && !this.trocando.has(sessao) && livreParaATecla(ultimasLinhas(termo));
  }

  /**
   * Troca o jeito pela tecla da própria CLI, um modo de cada vez, lendo o rodapé
   * depois de cada uma. Só acaba bem quando a CLI diz que está no modo pedido; se
   * não chega lá, não termina num modo mais solto que o de partida (`passoDoJeito`).
   * Ninguém chama isto sozinho: é sempre o clique da pessoa. `demorou` avisa que a
   * sessão ficou ocupada no meio, num modo mais solto: a troca continua quando ela parar.
   */
  async mudarJeito(sessao: string, para: "antes" | "segue", demorou?: (agora: Jeito | null) => void): Promise<TrocaDoJeito> {
    const antes = this.jeito(sessao) ?? null;
    if (!this.podeMudarOJeito(sessao)) return { trocou: false, porque: "ocupada" };
    const terminal = this.bancada.sessao(sessao)!.terminal!.id;
    this.trocando.add(sessao);
    this.avisar();
    try {
      let ultimo = antes;
      let depois = 0;
      let perdeu = false;
      let teclas = 0;
      let semResposta = 0;
      let desdeATecla = Date.now();
      let avisou = false;
      for (;;) {
        const s = this.bancada.sessao(sessao);
        const termo = s?.terminal?.id === terminal && s.estado !== "encerrando" ? this.painel(terminal) : null;
        if (!termo) return { trocou: false, porque: "saiu" };
        const texto = ultimasLinhas(termo);
        // Sem a caixa à vista não há o que ler, e a leitura de antes da tecla já não vale: espera ela voltar.
        const lido = lerJeito(texto);
        const agora = lido?.jeito ?? null;
        if (agora !== null) [ultimo, depois] = [agora, 0];
        else if (lido) perdeu = true;
        const naoConfirmou: TrocaDoJeito = { trocou: false, porque: "nao-confirmou", agora, noMaximo: agora ?? (ultimo && noMaximo(ultimo)) };
        const passo = lido || !teclas ? passoDoJeito({ antes, para, agora, ultimo, depois, perdeu, teclas }) : "tecla";
        if (passo === "chegou") return { trocou: true, antes };
        if (passo === "nao-reconhece") return { trocou: false, porque: "nao-reconhece" };
        if (passo === "parar") return naoConfirmou;
        if (!livreParaATecla(texto)) {
          if (teclas === 0) return { trocou: false, porque: "ocupada" };
          if (!maisSolto(agora, antes)) return naoConfirmou;
          if (!avisou && Date.now() - desdeATecla >= ESPERA_DO_JEITO_MS) {
            avisou = true;
            demorou?.(agora);
          }
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        // A tecla sem resposta, com o modo à vista: num mais solto que o de partida, insiste.
        if (semResposta && agora !== null && (semResposta >= INSISTIR || !maisSolto(agora, antes))) return naoConfirmou;
        desdeATecla = Date.now();
        await this.bancada.mao.terminal.escrever(terminal, TECLA_DO_JEITO);
        teclas++;
        depois++;
        semResposta = (await this.respondeu(terminal, texto, agora === null ? AS_CEGAS_MS : ESPERA_DO_JEITO_MS)) ? 0 : semResposta + 1;
      }
    } finally {
      this.trocando.delete(sessao);
      this.avisar();
    }
  }

  /** A CLI respondeu à tecla: o rodapé mudou, ou ela ocupou a caixa. */
  private async respondeu(terminal: string, antes: string, prazo: number): Promise<boolean> {
    const modo = (texto: string) => JSON.stringify([lerJeito(texto), linhaDoModo(texto)]);
    let semNomeDesde: number | null = null;
    let semCaixa = false;
    for (const fim = Date.now() + prazo; Date.now() < fim; ) {
      await new Promise((r) => setTimeout(r, 60));
      const termo = this.painel(terminal);
      if (!termo) return false;
      const texto = ultimasLinhas(termo);
      const lido = lerJeito(texto);
      semCaixa = !lido;
      if (!lido || modo(texto) === modo(antes)) {
        semNomeDesde = null;
        continue;
      }
      if (lido.jeito !== null) return true;
      semNomeDesde ??= Date.now();
      if (Date.now() - semNomeDesde >= ASSENTAR_MS) return true;
    }
    return semCaixa;
  }
}

function livreParaATecla(texto: string): boolean {
  const l = lerTela(texto);
  return l.promptLivre && l.rodape !== "trabalhando" && lerJeito(texto) !== null;
}
