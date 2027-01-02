// Os terminais da tela, um por painel aberto, vivos enquanto a sessão vive
// (trocar de página não perde o que já foi desenhado). Ligam a mão do host ao
// xterm e a vigia de cada sessão de agente à Bancada.
import type { Jeito, LeituraDoJeito, Pedido } from "@novasce/sessoes";
import { folgaDoJeito, imitaOModo, lerJeito, lerPedido, lerTela, mostraQuandoPergunta, TECLA_DO_JEITO, textoDigitado } from "@novasce/sessoes";
import type { Bancada, EstadoDaSessao, SessaoDaBancada } from "./bancada";
import { colagem, entregar, type Entrega } from "./entrega";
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
  /** Se o rodapé dela diz quando está no modo que pergunta: sem isso, a troca não se confirma. */
  mostraQuandoPergunta?: boolean;
  /** Desde quando há mais de uma linha que diria o modo. */
  imitouEm?: number;
  /** A linha de status da pessoa escreve igual à CLI: nenhuma troca se confirma nesta sessão. */
  imita?: boolean;
  desligar: () => void;
}

/**
 * Como acabou a troca do jeito; `agora` é o que a tela da CLI diz depois dela.
 * `nao-le`: o rodapé não diz o jeito. `nao-mostra`: não há como confirmar por ele quando a
 * sessão pergunta antes. Nos dois, nenhuma tecla saiu. `sem-marca`: o modo sumiu do rodapé no meio da volta,
 * e ela parou ali, sem saber em qual. `escrito` é onde ficou o que a pessoa digitou durante a
 * troca que falhou: nunca com o Enter.
 */
export type TrocaDoJeito = { trocou: true; antes: Jeito | null } | { trocou: false; porque: "ocupada" | "nao-le" | "nao-mostra" | "sem-marca" | "nao-confirmou"; agora: Jeito | null; escrito?: Escrito };

/** Se os botões do jeito valem agora, e por que não. `esperando`: o app ainda não sabe, e não há o que dizer. */
export type ComoTrocar = "pode" | "trocando" | "ocupada" | "esperando" | "nao-le" | "nao-mostra";

/** Voltou para a caixa da CLI, ou ficou à vista, acima do terminal, para a pessoa mandar. */
export type Escrito = "na-caixa" | "a-vista";

/** A volta inteira pelos modos da CLI, com folga: são seis. */
const VOLTAS_DO_JEITO = 8;
/** Quanto se espera a CLI mostrar o efeito de uma tecla. */
const ESPERA_DO_JEITO_MS = 6_000;
/** A leitura nova só vale parada: o rodapé pode chegar em pedaços. */
const ASSENTA_MS = 150;
/** A tecla que a CLI não mostrou ainda pode valer, se ela estava travada. */
const TECLA_ATRASADA_MS = 30_000;
/** Duas linhas que diriam o modo, por mais do que um quadro pela metade. */
const IMITA_DEPOIS_DE_MS = 2_000;
/** A troca falhou com a pessoa escrevendo: só se devolve o texto quando ela para, senão o resto dele iria com o Enter. */
const PAUSA_DE_QUEM_ESCREVE_MS = 1_000;
const TETO_DA_PAUSA_MS = 20_000;
/** O que o próprio terminal responde à CLI (cursor, aparelho, foco, cores): não é a pessoa. */
const RESPOSTA_DO_TERMINAL = /^\u001b(\[[?>=]?[\d;]*[Rcny]|\[[IO]$|[\]P])/;

type FimDaVolta = "chegou" | "sem-marca" | "nao-confirmou";

export const ONDE_FICOU_O_ESCRITO: Record<Escrito, string> = {
  "na-caixa": "O que você escreveu voltou para a caixa, sem enviar.",
  "a-vista": "O que você escreveu não foi enviado: está acima do terminal.",
};

const AGENTES = new Set(["claude", "codex", "agy"]);

export class Telas {
  private paineis = new Map<string, Painel>();
  /** O pedido lido na última volta, por sessão: a tecla só vai se a tela ainda for a mesma. */
  readonly pedidos = new Map<string, Pedido>();
  private ouvintes = new Set<() => void>();
  /** As sessões vistas só pelas falas. Fica na memória: o app abre sempre no terminal. */
  private soFalas = new Set<string>();
  /** As que estão trocando de jeito, uma troca por vez, com o que a pessoa digitou enquanto isso. */
  private trocando = new Map<string, { teclas: string[]; em: number }>();
  /** O que ela digitou numa troca que falhou e não coube devolver à caixa: fica à vista até ela decidir. */
  private escritos = new Map<string, string>();
  /** A última tecla do jeito não apareceu: se ela valer atrasada e soltar a sessão, a volta se completa. */
  private atrasadas = new Map<string, { teto: number; ate: number }>();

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
    for (const id of this.escritos.keys()) if (!this.bancada.sessao(id)) this.escritos.delete(id);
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
    const dentro = termo.onData((dados) => {
      const daPessoa = !RESPOSTA_DO_TERMINAL.test(dados);
      // Texto na caixa esconde o modo no meio da troca: o que a pessoa digita espera a volta acabar.
      const guardado = agente && daPessoa ? this.trocando.get(s.id) : undefined;
      if (guardado) {
        guardado.em = Date.now();
        return void guardado.teclas.push(dados);
      }
      if (agente && daPessoa) this.atrasadas.delete(s.id);
      void mao.terminal.escrever(terminalId, dados).catch(() => {});
    });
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
      if (this.atrasadas.has(s.id)) void this.conferirAtrasada(s.id);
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
    if (!s?.terminal || !p?.vigia || this.trocando.has(sessao)) return false;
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
    const lido = this.lerOJeito(s!.terminal!.id);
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

  /** O que a tela diz antes do clique: sem poder confirmar a troca, os botões nascem apagados. */
  comoTrocar(sessao: string): ComoTrocar {
    if (this.trocando.has(sessao)) return "trocando";
    const jeito = this.jeito(sessao);
    const s = this.bancada.sessao(sessao);
    if (!s?.terminal || jeito === undefined) return "esperando";
    const livre = this.podeMudarOJeito(sessao);
    // Trabalhando, a dica dos atalhos some, e com ela o jeito: não é a sessão que não mostra.
    if (jeito === null) return livre ? "nao-le" : "ocupada";
    if (!this.confirma(sessao, s.terminal.id, jeito)) return s.dizTodosOsModos === null ? "esperando" : "nao-mostra";
    return livre ? "pode" : "ocupada";
  }

  /**
   * Se a volta tem como se confirmar: esta sessão já mostrou quando pergunta antes, ou a versão
   * dela escreve o modo em todos eles. A versão é só uma promessa: até a sessão a cumprir, o app só
   * sai dos modos de onde a volta não passa por um mais solto, e uma CLI que calasse não a soltaria.
   */
  private confirma(sessao: string, terminal: string, jeito: Jeito | null): boolean {
    const p = this.paineis.get(terminal);
    if (!p || p.imita || p.imitouEm !== undefined) return false;
    return !!p.mostraQuandoPergunta || (!!this.bancada.sessao(sessao)?.dizTodosOsModos && (jeito === "auto" || jeito === "nunca-pergunta"));
  }

  /**
   * Troca o jeito pela tecla da própria CLI, um modo de cada vez, lendo o rodapé
   * depois de cada uma. Só acaba bem quando a CLI diz que está no modo pedido.
   * Ninguém chama isto sozinho: é sempre o clique da pessoa.
   *
   * Sem ler o jeito de partida, ou numa sessão em que a troca não se confirma, nenhuma
   * tecla sai. Depois de cada uma o modo tem de estar escrito: se sumiu, a volta para ali.
   * E ela não para num modo mais solto do que o de partida (ou do que o pedido): se não
   * chegou aonde a pessoa quis, segue até um que não seja.
   */
  async mudarJeito(sessao: string, para: "antes" | "segue"): Promise<TrocaDoJeito> {
    const antes = this.jeito(sessao) ?? null;
    if (!this.podeMudarOJeito(sessao)) return { trocou: false, porque: "ocupada", agora: antes };
    const terminal = this.bancada.sessao(sessao)!.terminal!.id;
    const partida = this.lerOJeito(terminal);
    if (!partida?.jeito) return { trocou: false, porque: "nao-le", agora: null };
    // As duas voltas passam pelo modo que pergunta, e ali não haveria o que ler.
    if (!this.confirma(sessao, terminal, partida.jeito)) return { trocou: false, porque: "nao-mostra", agora: partida.jeito };
    const teto = Math.max(folgaDoJeito(partida), para === "segue" ? folgaDoJeito({ jeito: "segue", comMarca: true }) : 0);
    const { como, agora, escrito } = await this.girar(sessao, terminal, partida, teto, para);
    return como === "chegou" ? { trocou: true, antes } : { trocou: false, porque: como, agora, ...(escrito && { escrito }) };
  }

  /** Uma tecla por vez, até o modo pedido; sem modo pedido, até um que não seja mais solto que o teto. */
  private async girar(sessao: string, terminal: string, partida: LeituraDoJeito, teto: number, para?: Jeito): Promise<{ como: FimDaVolta; agora: Jeito | null; escrito?: Escrito }> {
    const guardado = { teclas: [] as string[], em: 0 };
    this.trocando.set(sessao, guardado);
    this.atrasadas.delete(sessao);
    this.avisar();
    const como = await this.volta(sessao, terminal, partida, teto, para).catch((): FimDaVolta => "nao-confirmou");
    if (como === "sem-marca") this.calou(sessao, terminal);
    // O Enter só vai junto quando a sessão está no modo que a pessoa pediu. A volta que só sai de um modo solto não conta.
    const vale = para !== undefined && como === "chegou";
    if (!vale) for (const fim = Date.now() + TETO_DA_PAUSA_MS; Date.now() - guardado.em < PAUSA_DE_QUEM_ESCREVE_MS && Date.now() < fim; ) await pausa(50);
    const agora = this.lerOJeito(terminal)?.jeito ?? null;
    const escrito = vale ? undefined : this.devolver(sessao, terminal, guardado.teclas.join(""), teto);
    if (vale && guardado.teclas.length) void this.bancada.mao.terminal.escrever(terminal, guardado.teclas.join("")).catch(() => {});
    this.trocando.delete(sessao);
    this.avisar();
    return { como, agora, escrito };
  }

  /**
   * O que a pessoa digitou volta à caixa como texto, sem o Enter. Só com o modo escrito, não mais
   * solto que o teto, e sem tecla do jeito por responder: o texto na caixa esconderia o modo, e a
   * volta não teria como se completar. Fora disso, ou se houve tecla que não é texto, fica à vista.
   */
  private devolver(sessao: string, terminal: string, teclas: string, teto: number): Escrito | undefined {
    const { texto, inteiro } = textoDigitado(teclas);
    if (!texto) return undefined;
    const lido = this.lerSemImitacao(terminal);
    const seguro = inteiro && !this.escritos.has(sessao) && !this.atrasadas.has(sessao) && !!lido?.jeito && folgaDoJeito(lido) <= teto;
    if (seguro && this.porTexto(sessao, terminal, texto)) return "na-caixa";
    this.guardar(sessao, texto);
    return "a-vista";
  }

  private guardar(sessao: string, texto: string): void {
    this.escritos.set(sessao, [this.escritos.get(sessao), texto].filter(Boolean).join("\n"));
  }

  /** Só com a caixa vazia. Mais de uma linha, só como colagem marcada: sem ela, cada quebra seria um Enter. */
  private porTexto(sessao: string, terminal: string, texto: string): boolean {
    const termo = this.painel(terminal);
    const linhas = texto.includes("\n");
    if (!termo || !livreParaATecla(ultimasLinhas(termo)) || (linhas && !termo.modes.bracketedPasteMode)) return false;
    void this.bancada.mao.terminal.escrever(terminal, linhas ? colagem(texto) : texto).catch(() => {
      this.guardar(sessao, texto);
      this.avisar();
    });
    return true;
  }

  /** O que a pessoa escreveu durante uma troca que falhou, e que ainda não foi a lugar nenhum. */
  escrito(sessao: string): string | null {
    return this.escritos.get(sessao) ?? null;
  }

  esquecerOEscrito(sessao: string): void {
    this.escritos.delete(sessao);
    this.avisar();
  }

  /** No clique da pessoa. Devolve false com a caixa ocupada, e o texto segue à vista. */
  porOEscritoNaCaixa(sessao: string): boolean {
    const texto = this.escritos.get(sessao);
    const terminal = this.bancada.sessao(sessao)?.terminal?.id;
    if (!texto || !terminal || this.trocando.has(sessao)) return false;
    this.escritos.delete(sessao);
    const foi = this.porTexto(sessao, terminal, texto);
    if (!foi) this.escritos.set(sessao, texto);
    this.avisar();
    return foi;
  }

  private async volta(sessao: string, terminal: string, partida: LeituraDoJeito, teto: number, para?: Jeito): Promise<FimDaVolta> {
    let onde = partida;
    let mudas = 0;
    for (let teclas = 0; teclas < 2 * VOLTAS_DO_JEITO; teclas++) {
      const solta = folgaDoJeito(onde) > teto;
      if (para ? onde.jeito === para : !solta) return "chegou";
      // Passada a volta inteira sem achar o pedido, só se anda para sair de um modo solto.
      if (!solta && teclas >= VOLTAS_DO_JEITO) break;
      // A cada modo, e não só no clique: a volta que não passou pelo modo que pergunta não provou nada.
      if (!solta && !this.confirma(sessao, terminal, onde.jeito)) break;
      if (!(await this.prontaParaATecla(terminal, solta))) break;
      await this.bancada.mao.terminal.escrever(terminal, TECLA_DO_JEITO);
      const novo = await this.novoModo(terminal, onde);
      if (novo) {
        onde = novo;
        continue;
      }
      const lido = this.lerSemImitacao(terminal);
      const sumiu = !lido?.jeito && !lido?.comMarca;
      // Num modo solto, tenta mais uma vez; fora dele, uma tecla sem resposta já para a volta.
      // Sem modo escrito, nenhuma tecla a mais em caso nenhum. Se ele voltar a aparecer solto, a volta se completa.
      if (sumiu || !solta || ++mudas > 1) {
        this.atrasadas.set(sessao, { teto, ate: Date.now() + TECLA_ATRASADA_MS });
        if (sumiu) return "sem-marca";
        break;
      }
    }
    return "nao-confirmou";
  }

  private lerOJeito(terminal: string): LeituraDoJeito | null {
    const p = this.paineis.get(terminal);
    if (!p) return null;
    const texto = ultimasLinhas(p.termo);
    const lido = lerJeito(texto);
    if (imitaOModo(texto)) {
      p.imitouEm ??= this.bancada.agora();
      if (this.bancada.agora() - p.imitouEm >= IMITA_DEPOIS_DE_MS) p.imita = true;
      return lido;
    }
    p.imitouEm = undefined;
    // A linha que sobrou pode ser a da pessoa.
    if (p.imita) return lido && { jeito: null, comMarca: false };
    const mostra = mostraQuandoPergunta(texto, p.mostraQuandoPergunta);
    // Numa CLI que diz todos os modos, um rodapé calado é um aviso que passa na frente, e não um modo sem nome.
    if (mostra !== false || !this.bancada.sessao(p.sessao)?.dizTodosOsModos) p.mostraQuandoPergunta = mostra;
    return lido;
  }

  /** Para a volta: com duas linhas que diriam o modo, nenhuma confirma. */
  private lerSemImitacao(terminal: string): LeituraDoJeito | null {
    const lido = this.lerOJeito(terminal);
    const p = this.paineis.get(terminal);
    return p?.imita || p?.imitouEm !== undefined ? null : lido;
  }

  /** O modo sumiu no meio de uma volta: a promessa da versão não vale mais, e a sessão tem de mostrar de novo. */
  private calou(sessao: string, terminal: string): void {
    const s = this.bancada.sessao(sessao);
    const p = this.paineis.get(terminal);
    if (!s?.dizTodosOsModos || !p) return;
    s.dizTodosOsModos = false;
    p.mostraQuandoPergunta = undefined;
  }

  /** A tecla só sai com o modo escrito na tela. Num modo solto, espera ela voltar a dizer; senão, ou está pronta agora, ou a volta para. */
  private async prontaParaATecla(terminal: string, esperar: boolean): Promise<boolean> {
    for (const fim = Date.now() + ESPERA_DO_JEITO_MS; ; await pausa(60)) {
      const termo = this.painel(terminal);
      if (!termo) return false;
      const lido = this.lerSemImitacao(terminal);
      if ((lido?.jeito || lido?.comMarca) && livreParaATecla(ultimasLinhas(termo))) return true;
      if (!esperar || Date.now() > fim) return false;
    }
  }

  /** O modo depois da tecla, escrito no rodapé e parado; null se a CLI não mostrou outro. */
  private async novoModo(terminal: string, antes: LeituraDoJeito): Promise<LeituraDoJeito | null> {
    const igual = (a: LeituraDoJeito | null, b: LeituraDoJeito | null) => a?.jeito === b?.jeito && a?.comMarca === b?.comMarca;
    let visto: LeituraDoJeito | null = null;
    let desde = 0;
    for (const fim = Date.now() + ESPERA_DO_JEITO_MS; Date.now() < fim; ) {
      await pausa(50);
      const lido = this.lerSemImitacao(terminal);
      if (!lido || (!lido.jeito && !lido.comMarca) || igual(lido, antes)) visto = null;
      else if (!visto || !igual(lido, visto)) {
        visto = lido;
        desde = Date.now();
      } else if (Date.now() - desde >= ASSENTA_MS) return lido;
    }
    return null;
  }

  private async conferirAtrasada(sessao: string): Promise<void> {
    const { teto, ate } = this.atrasadas.get(sessao)!;
    const terminal = this.bancada.sessao(sessao)?.terminal?.id;
    if (!terminal || Date.now() > ate) return void this.atrasadas.delete(sessao);
    const lido = this.lerSemImitacao(terminal);
    if (!lido || folgaDoJeito(lido) <= teto || this.trocando.has(sessao)) return;
    const { escrito } = await this.girar(sessao, terminal, lido, teto);
    if (escrito) this.bancada.recado(ONDE_FICOU_O_ESCRITO[escrito], true);
  }
}

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

function livreParaATecla(texto: string): boolean {
  const l = lerTela(texto);
  return l.promptLivre && l.rodape !== "trabalhando" && lerJeito(texto) !== null;
}
