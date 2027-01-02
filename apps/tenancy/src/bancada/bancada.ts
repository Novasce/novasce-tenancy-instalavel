// O estado da Bancada: as sessões, quem está aberto e a ordem. A tela lê daqui
// e assina as mudanças; a mão do host faz o resto.
import { aoFechar, encerrar, escreveTodosOsModos, type DestinoAoFechar } from "@novasce/sessoes";
import { CODIGO_DA_QUEDA } from "../mao/host";
import type { MaoDoHost, PedidoDeTerminal, TerminalAberto } from "../mao/tipos";
import { bancoNaMemoria, type BancoDeSessoes } from "./banco";
import { antesDaSessao, type AntesDaSessao } from "./deixou";
import { falhaDoPreparo, prepararConta, type ContaDoClaude } from "./contas";
import { ehMotor, opcoesDoModelo, type EscolhaDoModelo } from "./modelo";
import { fraseDaPassagem, paraContinuarDe, passagemDe } from "./passagem";
import { maoDeProcessosDe, protegidosDoHost } from "./processos";
import { principalDe, retratoAoFechar } from "./repos";
import { prepararTema, temTema, type TemaDaSessao } from "./tema-das-ferramentas";

export type Programa = "shell" | "claude" | "codex" | "agy" | "comando";

/** O estado que o ponto da lateral desenha. Os do agente vêm da leitura da tela (UC17). */
export type EstadoDaSessao =
  | "abrindo"
  | "trabalhando"
  | "livre"
  | "pediu-permissao"
  | "terminou"
  | "parada"
  | "sem-resposta"
  | "terminal"
  | "encerrando"
  | "encerrada";

export const ROTULO_DO_ESTADO: Record<EstadoDaSessao, string> = {
  abrindo: "abrindo",
  trabalhando: "trabalhando",
  livre: "livre",
  "pediu-permissao": "pediu permissão",
  terminou: "terminou",
  parada: "parada",
  "sem-resposta": "sem resposta",
  terminal: "terminal",
  encerrando: "encerrando…",
  encerrada: "encerrada",
};

export interface Worktree {
  repo: string;
  caminho: string;
  branch: string;
}

/** O que a sessão espera da pessoa numa faixa (UC20 e UC22). */
export type Pendencia =
  | { tipo: "fora-da-main"; frase: string; commits: number; principal: string; soltos: number }
  | { tipo: "sem-commit"; soltos: number }
  | { tipo: "encerrar"; passagem?: string[] | null }
  | { tipo: "nao-saiu"; processos: number | null }
  | { tipo: "retomar"; fechadaEm: number }
  | { tipo: "do-disco" };

/** Quanto tempo depois de fechada uma sessão de Claude ou Codex ainda oferece retomar. */
export const RETOMAR_ATE_MS = 7 * 24 * 3600 * 1000;

export interface Recado {
  texto: string;
  erro: boolean;
  /** Volta o que a ação gravou e devolve a frase de como ficou. */
  desfazer?: () => Promise<string>;
}

export interface SessaoDaBancada {
  id: string;
  nome: string;
  nomeManual: boolean;
  pasta: string;
  programa: Programa;
  /** O comando livre, quando o programa é "comando". Só na memória: ver `linhaDe`. */
  comando?: string;
  criadaEm: number;
  ultimaVez: number;
  ordem: number;
  /** null quando a sessão está fechada (fica na lista para reabrir). */
  terminal: TerminalAberto | null;
  estado: EstadoDaSessao;
  /** Desde quando está no estado, para o "há N min". */
  estadoDesde: number;
  worktree?: Worktree;
  pendencia?: Pendencia;
  codigoDeSaida?: number;
  /** A última fala do agente, para o nome automático. */
  ultimaFala?: string;
  /** A pasta de continuar/ de onde a sessão nasceu, para avisar se ela voltar. */
  origem?: string;
  /** A conta do Claude da sessão; sem ela, a de sempre da pessoa. */
  conta?: ContaDoClaude;
  /** Modelo e esforço escolhidos, para reabrir igual. */
  escolha?: EscolhaDoModelo;
  /** O que já existia em continuar/ quando a sessão abriu, para a passagem ao fechar. */
  paraContinuarAntes?: string[];
  /** O que já havia para mandar e para olhar quando ela abriu; só com a cara nova. */
  antes?: AntesDaSessao;
  /** O grupo dela, pelo nome em `_meta/grupos.md`; sem ele, a sessão fica solta. */
  grupo?: string;
  /** O segundo painel, um shell na mesma pasta (UC21). */
  extra?: TerminalAberto | null;
  /** Estava aberta na última gravação, ou a mão caiu com ela: sem ninguém a encerrar, ela caiu. Só com a cara nova. */
  aberta?: true;
  /** A pessoa mandou encerrar. Fica também quando o processo não saiu: quem mandou não a quer de volta. */
  mandouEncerrar?: true;
  /** Processos da sessão que não saíram nem à força: ela não os larga, e encerrar tenta de novo. */
  restos?: { pid: number; inicio: string }[];
  /** Se a versão com que o Claude abriu escreve o modo no rodapé em todos eles; null enquanto não respondeu. Só com a cara nova, só na memória. */
  dizTodosOsModos?: boolean | null;
}

/**
 * A sessão ainda tem algo rodando: o painel principal, o do lado ou um resto.
 * Quem encerra, esquece, apaga pasta ou conta o que está aberto pergunta por
 * aqui; `terminal` sozinho só diz se o painel principal está à vista.
 */
export function viva(s: SessaoDaBancada): boolean {
  return !!(s.terminal || s.extra || s.restos?.length);
}

/** Parou com erro, ou com a mão, sem ninguém mandar encerrar. A CLI que a pessoa fecha por dentro sai com zero. */
export function parouSozinha(s: SessaoDaBancada): boolean {
  return !s.terminal && !s.mandouEncerrar && !!s.codigoDeSaida;
}

export interface PedidoDeSessao {
  programa: Programa;
  pasta: string;
  nome?: string;
  comando?: string;
  /** Opções a mais para a CLI (modelo, esforço, retomar). */
  opcoes?: string[];
  /** O tema escolhe o COLORFGBG. */
  escuro?: boolean;
  worktree?: Worktree;
  conta?: ContaDoClaude;
  escolha?: EscolhaDoModelo;
  grupo?: string;
}

/** O que sai do ambiente antes da CLI subir: uma sessão do Claude dentro de outra se confunde. */
export const AMBIENTE_QUE_SAI = ["CLAUDECODE", "CLAUDE_CODE*"];
export const MARCA = "TENANCY_SESSAO";
const AGENTES = new Set<Programa>(["claude", "codex", "agy"]);

export function aspas(s: string): string {
  return /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}

/** A linha que a CLI recebe: o programa e as opções, ou o comando livre. */
export function linhaDaCli(s: { programa: Programa; comando?: string; opcoes?: string[] }): string | null {
  if (s.programa === "shell") return null;
  if (s.programa === "comando") return (s.comando ?? "").trim() || null;
  return [s.programa, ...(s.opcoes ?? []).map(aspas)].join(" ");
}

/** O fim de um comando que mostra algo e deixa a pessoa num shell. */
export function seguirNoShell(sistema: MaoDoHost["sistema"]): string {
  return sistema === "windows" ? "powershell.exe -NoLogo" : "exec $SHELL -l";
}

/** O programa e os argumentos: no Linux pelo shell de login; no Windows a CLI direto. */
function programaDaSessao(s: { programa: Programa; comando?: string; opcoes?: string[]; tema?: TemaDaSessao | null }, o: { shell: string; sistema?: "linux" | "windows" }): { programa: string; args: string[] } {
  const cli = linhaDaCli(s.tema ? { ...s, opcoes: [...s.tema.opcoes, ...(s.opcoes ?? [])] } : s);
  if (o.sistema === "windows") {
    if (!cli) return { programa: o.shell, args: ["-NoLogo"] };
    // Sem shell no meio: o PowerShell mudaria as aspas do pedido, e a política dele barra o .ps1 do npm.
    return s.programa === "comando" ? { programa: o.shell, args: ["-NoLogo", "-Command", cli] } : { programa: s.programa, args: s.opcoes ?? [] };
  }
  // A CLI troca o shell (exec): fechar o agente fecha a aba. O comando livre roda inteiro no shell.
  const conferida = s.tema ? `/bin/sh -c ${aspas(s.tema.conferencia)} sh ${cli}` : cli;
  return { programa: o.shell, args: cli ? ["-l", "-c", s.programa === "comando" ? cli : `exec ${conferida}`] : ["-l"] };
}

/** `$SHELL -l -c "exec <cli>"` na pasta, com a marca da sessão e o terminal de cores. */
export function pedidoDeTerminal(
  s: { id: string; programa: Programa; pasta: string; comando?: string; opcoes?: string[]; conta?: ContaDoClaude; tema?: TemaDaSessao | null },
  o: { shell: string; escuro: boolean; colunas: number; linhas: number; sistema?: "linux" | "windows" },
): PedidoDeTerminal {
  return {
    ...programaDaSessao(s, o),
    pasta: s.pasta,
    ambiente: {
      TERM: "xterm-256color",
      COLORTERM: "truecolor",
      COLORFGBG: o.escuro ? "15;0" : "0;15",
      ...(s.programa === "claude" && s.conta ? { CLAUDE_CONFIG_DIR: s.conta.pasta } : {}),
      [MARCA]: s.id,
    },
    tirar: AMBIENTE_QUE_SAI,
    colunas: o.colunas,
    linhas: o.linhas,
  };
}

/** O nome que a sessão ganha sem a pessoa dar um: os dois últimos trechos do caminho, a partir da home. */
export function nomeDaPasta(pasta: string, home = ""): string {
  const limpa = pasta.replace(/\/+$/, "");
  const casa = home.replace(/\/+$/, "");
  if (casa && limpa === casa) return "~";
  const relativa = casa && limpa.startsWith(casa + "/") ? limpa.slice(casa.length + 1) : limpa;
  const partes = relativa.split("/").filter(Boolean);
  return partes.slice(-2).join("/") || pasta;
}

/**
 * O nome pela última fala do agente, como o Mac: sem marcador nem aspas no
 * começo, a primeira frase se ela tem 8 caracteres ou mais, teto de 38 com a
 * última palavra inteira e reticências. Menos de 8 caracteres não vira nome.
 */
export function nomeDaFala(fala: string): string | null {
  let t = fala.trim().replace(/^[⏺✻✽·●—\-*>\s]+/u, "").replace(/^["'`“”]+|["'`“”]+$/gu, "").trim();
  if (t.length < 8) return null;
  const fim = /(\n|;|[.:](\s|$))/.exec(t);
  if (fim && fim.index >= 8) t = t.slice(0, fim.index);
  t = t.replace(/\s+/g, " ").trim();
  if (t.length <= 38) return t;
  const corte = t.slice(0, 38);
  const espaco = corte.lastIndexOf(" ");
  return (espaco > 0 ? corte.slice(0, espaco) : corte).replace(/[\s,;:.]+$/, "") + "…";
}

/** Quem espera a pessoa: viva e terminou ou pediu permissão. */
export function esperaVoce(s: SessaoDaBancada): boolean {
  return s.terminal !== null && (s.estado === "terminou" || s.estado === "pediu-permissao");
}

export interface ResultadoDoEncerrar {
  encerradas: string[];
  /** As que ficaram abertas por uma guarda, com a faixa na sessão. */
  ficaram: string[];
}

/** O que ficou de pé numa sessão; `processos` null quando o encerrar falhou sem dizer. */
interface Sobras {
  processos: number | null;
  /** Quem são, no Linux. No Windows, o terminal da sessão ainda os segura. */
  restos?: { pid: number; inicio: string }[];
}

export class Bancada {
  private lista: SessaoDaBancada[] = [];
  private ouvintes = new Set<() => void>();
  private proximo = 1;
  readonly banco: BancoDeSessoes;
  /** O recado do pé: sucesso some em 12 s (30 s com Desfazer), falha fica até "Entendi". */
  recadoAtual: Recado | null = null;
  private restaurada = false;
  /** As que caíram desde a última abertura do app; quem as olha as tira daqui. */
  readonly cairam = new Set<string>();
  /** Com a cara nova: o banco guarda quem está aberta, para saber quem caiu. */
  lembrarAbertas = false;
  /**
   * A vez de cada sessão. Abrir, reabrir, dividir e encerrar passam todos por aqui,
   * um de cada vez: ninguém decide olhando uma sessão no meio de outra mudança.
   */
  private vez = new Map<string, Promise<void>>();
  /** O app está saindo: nada mais sobe, nem o que já estava na fila. */
  private saindo = false;
  /** O que ainda depende de uma sessão (o pedido a entregar, a pasta a devolver): sair espera. */
  private pendentes = new Set<Promise<unknown>>();

  constructor(
    readonly mao: MaoDoHost,
    private relogio: () => number = () => Date.now(),
    banco?: BancoDeSessoes,
    private esperar?: (ms: number) => Promise<void>,
  ) {
    this.banco = banco ?? bancoNaMemoria();
    for (const s of this.banco.ler()) {
      const { aberta, ...linha } = s;
      if (aberta) this.cairam.add(s.id);
      this.lista.push({ ...linha, terminal: null, estado: "encerrada", estadoDesde: s.ultimaVez });
      this.proximo = Math.max(this.proximo, Number(s.id.replace(/\D/g, "")) + 1 || this.proximo);
    }
  }

  agora(): number {
    return this.relogio();
  }

  /** Na ordem da pessoa; as de um grupo ficam juntas, no lugar da primeira delas. */
  sessoes(): SessaoDaBancada[] {
    return this.blocos().flat();
  }

  /** Cada grupo é um bloco, e cada sessão solta é outro. */
  private blocos(): SessaoDaBancada[][] {
    const blocos = new Map<string, SessaoDaBancada[]>();
    for (const s of [...this.lista].sort((a, b) => a.ordem - b.ordem)) {
      const chave = s.grupo ? `g:${s.grupo}` : `s:${s.id}`;
      blocos.set(chave, [...(blocos.get(chave) ?? []), s]);
    }
    return [...blocos.values()];
  }

  private reordenar(ordem: SessaoDaBancada[]): void {
    ordem.forEach((s, n) => (s.ordem = n));
    this.avisar();
  }

  /** As que têm algo rodando, também quando só o painel do lado ficou. */
  abertas(): SessaoDaBancada[] {
    return this.sessoes().filter(viva);
  }

  /** Espera a vez em todas estas sessões e segura a vez até `f` acabar. Quem chega depois espera. */
  private async naVez<T>(ids: string[], f: () => Promise<T>): Promise<T> {
    const antes = ids.map((id) => this.vez.get(id));
    let soltar = () => {};
    const minha = new Promise<void>((r) => (soltar = r));
    for (const id of ids) this.vez.set(id, minha);
    try {
      await Promise.all(antes);
      return await f();
    } finally {
      for (const id of ids) if (this.vez.get(id) === minha) this.vez.delete(id);
      soltar();
    }
  }

  /** Sair do app espera isto acabar, depois que as sessões encerram. */
  acompanhar<T>(p: Promise<T>): Promise<T> {
    this.pendentes.add(p);
    const acabou = () => void this.pendentes.delete(p);
    p.then(acabou, acabou);
    return p;
  }

  sessao(id: string): SessaoDaBancada | undefined {
    return this.lista.find((s) => s.id === id);
  }

  ouvir(f: () => void): () => void {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  }

  /** A que a pessoa mandou encerrar já não conta como aberta, nem se não saiu; a que caiu com a mão continua contando. */
  private contaComoAberta(s: SessaoDaBancada): boolean {
    if (!this.lembrarAbertas || !AGENTES.has(s.programa) || s.mandouEncerrar) return false;
    return !!s.terminal || (!!s.aberta && s.codigoDeSaida === CODIGO_DA_QUEDA);
  }

  private gravar(): void {
    for (const s of this.lista) s.aberta = this.contaComoAberta(s) || undefined;
    this.banco.gravar(this.lista);
  }

  avisar(): void {
    this.gravar();
    for (const f of this.ouvintes) f();
  }

  /** A cada leitura: as vivas carimbam a última vez, para o retomar contar de quando fecharam mesmo se o app cair. */
  carimbar(): void {
    const agora = this.relogio();
    for (const s of this.lista) if (s.terminal) s.ultimaVez = agora;
    this.gravar();
  }

  recado(texto: string, erro: boolean, desfazer?: Recado["desfazer"]): void {
    this.recadoAtual = { texto, erro, desfazer };
    this.avisar();
  }

  /** Uma vez só: o recado sai antes de o desfazer correr. */
  async desfazerORecado(): Promise<void> {
    const desfazer = this.recadoAtual?.desfazer;
    if (!desfazer) return;
    this.limparRecado();
    try {
      this.recado(await desfazer(), false);
    } catch (e) {
      this.recado(`Não deu para desfazer: ${e instanceof Error ? e.message : String(e)}.`, true);
    }
  }

  /** Espera o banco ir para o disco, antes de o app fechar. Falha com o porquê quando não foi. */
  async despejar(): Promise<void> {
    await this.banco.despejar?.();
  }

  /** As pastas das sessões, a mais nova primeiro, e depois as que a mão conhece. */
  async recentes(): Promise<string[]> {
    const das = [...this.lista].sort((a, b) => b.ultimaVez - a.ultimaVez).map((s) => s.worktree?.repo ?? s.pasta);
    return [...new Set([...das, ...(await this.mao.arquivos.recentes())])];
  }

  limparRecado(): void {
    this.recadoAtual = null;
    this.avisar();
  }

  /**
   * As sessões do banco ao abrir o app. Só o shell sobe sozinho; Claude e Codex
   * fechados há menos de 7 dias oferecem retomar; o resto, abrir de novo.
   */
  async restaurar(): Promise<void> {
    if (this.restaurada) return;
    this.restaurada = true;
    const agora = this.relogio();
    for (const s of this.sessoes()) {
      if (viva(s) || this.saindo) continue;
      if (s.programa === "shell") await this.reabrir(s.id);
      else if ((s.programa === "claude" || s.programa === "codex") && agora - s.ultimaVez < RETOMAR_ATE_MS) s.pendencia = { tipo: "retomar", fechadaEm: s.ultimaVez };
      else s.pendencia = { tipo: "do-disco" };
    }
    this.avisar();
  }

  /**
   * Fechar pela tela: worktree passa pela guarda; agente vivo pergunta numa
   * faixa; shell sem nada sai direto.
   */
  async fechar(id: string): Promise<void> {
    const s = this.sessao(id);
    if (!s || !viva(s) || s.estado === "encerrando") return;
    if (s.worktree) {
      const d = aoFechar({ ...(await retratoAoFechar(this.mao, s.worktree)), branch: s.worktree.branch });
      if (d.tipo !== "apagar" || !AGENTES.has(s.programa) || !s.terminal) {
        await this.encerrar([id]);
        return;
      }
    }
    if (AGENTES.has(s.programa) && s.terminal) {
      s.pendencia = { tipo: "encerrar", passagem: await passagemDe(this.mao, s) };
      this.avisar();
      return;
    }
    await this.encerrar([id]);
  }

  /**
   * Sair do app: encerra todas; worktree fica como está, a branch nunca sai. Vai
   * por todas as da lista, não só as abertas: a que está subindo ainda não
   * parece aberta, e a vez dela faz esperar. Dali em diante nada mais sobe, até `seguir`.
   */
  async encerrarTudo(): Promise<void> {
    this.saindo = true;
    await this.encerrar(
      this.lista.map((s) => s.id),
      { semGuarda: true },
    );
    await Promise.allSettled(this.pendentes);
  }

  /** O app não saiu (a lista não foi gravada): volta a poder abrir. */
  seguir(): void {
    this.saindo = false;
  }

  mudarEstado(id: string, estado: EstadoDaSessao): void {
    const s = this.sessao(id);
    if (!s || s.estado === estado) return;
    s.estado = estado;
    s.estadoDesde = this.relogio();
    this.avisar();
  }

  async abrir(p: PedidoDeSessao): Promise<SessaoDaBancada> {
    const agora = this.relogio();
    const id = `s${this.proximo++}`;
    const sessao: SessaoDaBancada = {
      id,
      nome: p.nome?.trim() || nomeDaPasta(p.pasta, this.mao.arquivos.home()),
      nomeManual: !!p.nome?.trim(),
      pasta: p.pasta,
      programa: p.programa,
      comando: p.comando,
      criadaEm: agora,
      ultimaVez: agora,
      ordem: this.lista.length ? Math.max(...this.lista.map((s) => s.ordem)) + 1 : 0,
      terminal: null,
      estado: p.programa === "shell" || p.programa === "comando" ? "terminal" : "abrindo",
      estadoDesde: agora,
      worktree: p.worktree,
      conta: p.programa === "claude" ? p.conta : undefined,
      escolha: p.escolha,
      grupo: p.grupo,
    };
    this.lista.push(sessao);
    // Enquanto sobe, a tela a mostra sem terminal: "Abrir de novo" espera a vez e acha a sessão aberta.
    try {
      await this.naVez([id], () => this.subir(sessao, p));
    } catch (e) {
      // Não subiu: a sessão sai da lista e a pessoa sabe por quê.
      this.lista = this.lista.filter((x) => x !== sessao);
      this.recado(`A sessão não abriu: ${e instanceof Error ? e.message : String(e)}.`, true);
      throw e;
    }
    return sessao;
  }

  /** Abre de novo uma sessão fechada, na mesma pasta e com o mesmo programa. */
  async reabrir(id: string, opcoes?: string[]): Promise<void> {
    await this.naVez([id], async () => {
      const s = this.sessao(id);
      if (!s || s.terminal || this.saindo) return;
      s.pendencia = undefined;
      s.estado = s.programa === "shell" || s.programa === "comando" ? "terminal" : "abrindo";
      s.estadoDesde = this.relogio();
      s.codigoDeSaida = undefined;
      s.mandouEncerrar = undefined;
      try {
        await this.subir(s, { programa: s.programa, pasta: s.pasta, comando: s.comando, opcoes, escuro: this.escuro });
      } catch (e) {
        s.estado = "encerrada";
        this.recado(`A sessão não abriu de novo: ${e instanceof Error ? e.message : String(e)}.`, true);
      }
    });
  }

  /** O tema da janela, para a sessão que reabre sem passar pela folha. */
  escuro = false;
  /** O sim da pessoa ao tema da Novasce no Claude e no ChatGPT. */
  comTema = false;
  /** Com a cara nova: anota o que já havia na pasta antes de a sessão abrir, para Desta sessão. */
  anotar = false;
  /** As contas que já disseram o que não ligou: uma vez por abertura do app basta. */
  private avisadas = new Set<string>();

  /** O preparo que falha não impede a sessão: a conta abre sem os atalhos, como antes. */
  private async preparar(conta: ContaDoClaude): Promise<void> {
    const falha = await prepararConta(this.mao, conta).then(falhaDoPreparo, (e) => `A pasta da conta ${conta.nome} não foi preparada: ${e instanceof Error ? e.message : String(e)}.`);
    if (!falha || this.avisadas.has(conta.pasta)) return;
    this.avisadas.add(conta.pasta);
    this.recado(falha, true);
  }

  private opcoesDoTerminal(escuro: boolean) {
    return { shell: this.mao.cli.shell(), sistema: this.mao.sistema, escuro, colunas: 80, linhas: 24 };
  }

  private async subir(sessao: SessaoDaBancada, p: PedidoDeSessao): Promise<void> {
    const opcoes = [...(p.opcoes ?? [])];
    if (ehMotor(sessao.programa)) {
      const m = await opcoesDoModelo(this.mao, sessao.programa, sessao.escolha);
      if (m.aviso) this.recado(m.aviso, true);
      opcoes.unshift(...m.opcoes);
      [sessao.paraContinuarAntes, sessao.antes] = await Promise.all([
        paraContinuarDe(this.mao, sessao.pasta).catch(() => undefined),
        this.anotar ? antesDaSessao(this.mao, sessao.pasta) : undefined,
      ]);
    }
    if (sessao.programa === "claude" && sessao.conta) await this.preparar(sessao.conta);
    const tema = this.comTema && temTema(this.mao.sistema, sessao.programa) ? await prepararTema(this.mao, sessao.programa, !!p.escuro, sessao.conta) : null;
    if (this.saindo) throw new Error("o app está saindo");
    // Antes de abrir: a CLI pode se atualizar com a sessão de pé, e a versão instalada deixa de ser a dela.
    const versao = this.anotar && sessao.programa === "claude" ? this.mao.cli.versao("claude").catch(() => null) : null;
    sessao.dizTodosOsModos = versao ? null : undefined;
    sessao.terminal = await this.mao.terminal.abrir(pedidoDeTerminal({ ...sessao, opcoes, tema }, this.opcoesDoTerminal(!!p.escuro)));
    sessao.ultimaVez = this.relogio();
    const este = sessao.terminal.id;
    const desligar = this.mao.terminal.aoSair(este, (codigo) => {
      desligar();
      if (sessao.terminal?.id !== este) return;
      sessao.terminal = null;
      sessao.codigoDeSaida = codigo;
      sessao.ultimaVez = this.relogio();
      sessao.estado = "encerrada";
      sessao.estadoDesde = this.relogio();
      this.avisar();
    });
    void versao?.then((r) => {
      if (sessao.terminal?.id !== este) return;
      sessao.dizTodosOsModos = !!r && "codigo" in r && r.codigo === 0 && escreveTodosOsModos(r.saida);
      this.avisar();
    });
    this.avisar();
  }

  /** Vazio volta ao automático (a última fala, senão a pasta); preenchido fixa. */
  renomear(id: string, nome: string): void {
    const s = this.sessao(id);
    if (!s) return;
    const limpo = nome.trim();
    s.nome = limpo || (s.ultimaFala && nomeDaFala(s.ultimaFala)) || nomeDaPasta(s.pasta, this.mao.arquivos.home());
    s.nomeManual = !!limpo;
    this.avisar();
  }

  /** O nome automático pela última fala; nunca por cima de um nome dado pela pessoa, nunca para shell. */
  nomeAutomatico(id: string, fala: string): void {
    const s = this.sessao(id);
    if (!s || s.programa === "shell" || s.programa === "comando") return;
    s.ultimaFala = fala;
    const nome = nomeDaFala(fala);
    if (s.nomeManual || !nome || nome === s.nome) return;
    s.nome = nome;
    this.avisar();
  }

  /** Dividir: um shell na mesma pasta, ao lado. Só um painel a mais por sessão. */
  async dividir(id: string, escuro = false): Promise<void> {
    await this.naVez([id], async () => {
      const s = this.sessao(id);
      if (!s?.terminal || s.extra || this.saindo) return;
      try {
        s.extra = await this.mao.terminal.abrir(pedidoDeTerminal({ id: s.id, programa: "shell", pasta: s.pasta }, this.opcoesDoTerminal(escuro)));
      } catch (e) {
        this.recado(`O painel não abriu: ${e instanceof Error ? e.message : String(e)}.`, true);
        return;
      }
      const este = s.extra.id;
      const desligar = this.mao.terminal.aoSair(este, () => {
        desligar();
        if (s.extra?.id !== este) return;
        s.extra = null;
        this.avisar();
      });
      this.avisar();
    });
  }

  /**
   * Para onde a sessão (ou o grupo) iria: dentro do grupo ela troca com a vizinha e
   * para nas pontas; solta, pula o grupo inteiro. Null quando não há para onde.
   */
  private movida(alvo: { sessao: string } | { grupo: string }, passo: -1 | 1): SessaoDaBancada[] | null {
    const blocos = this.blocos();
    const i = blocos.findIndex((b) => ("grupo" in alvo ? b[0].grupo === alvo.grupo : b.some((s) => s.id === alvo.sessao)));
    if (i < 0) return null;
    const dentro = "sessao" in alvo && blocos[i][0].grupo ? blocos[i] : null;
    const onde: unknown[] = dentro ?? blocos;
    const de = dentro ? dentro.findIndex((s) => s.id === (alvo as { sessao: string }).sessao) : i;
    const para = de + passo;
    if (para < 0 || para >= onde.length) return null;
    [onde[de], onde[para]] = [onde[para], onde[de]];
    return blocos.flat();
  }

  podeMover(alvo: { sessao: string } | { grupo: string }, passo: -1 | 1): boolean {
    return this.movida(alvo, passo) !== null;
  }

  /** Sobe ou desce uma posição na ordem livre. Devolve se andou. */
  mover(id: string, passo: -1 | 1): boolean {
    return this.andar({ sessao: id }, passo);
  }

  /** O grupo sobe ou desce inteiro. */
  moverGrupo(grupo: string, passo: -1 | 1): boolean {
    return this.andar({ grupo }, passo);
  }

  private andar(alvo: { sessao: string } | { grupo: string }, passo: -1 | 1): boolean {
    const ordem = this.movida(alvo, passo);
    if (ordem) this.reordenar(ordem);
    return !!ordem;
  }

  /** Põe a sessão no fim do grupo, ou a tira dele: solta, ela fica logo depois. */
  porNoGrupo(id: string, grupo: string | null): void {
    const s = this.sessao(id);
    if (!s || (s.grupo ?? null) === grupo) return;
    const outras = this.sessoes().filter((x) => x !== s);
    const fimDo = (g: string | null | undefined) => (g ? outras.map((x) => x.grupo).lastIndexOf(g) : -1);
    const depoisDe = fimDo(grupo) >= 0 ? fimDo(grupo) : fimDo(s.grupo);
    const lugar = depoisDe >= 0 ? depoisDe + 1 : this.sessoes().indexOf(s);
    s.grupo = grupo ?? undefined;
    outras.splice(lugar, 0, s);
    this.reordenar(outras);
  }

  /** O grupo mudou de nome, se juntou a outro ou se desfez (null). Devolve as sessões que foram. */
  trocarGrupo(de: string, para: string | null): string[] {
    const vao = this.sessoes().filter((s) => s.grupo === de);
    if (!vao.length) return [];
    // As de quem recebe ficam; as que chegam vão para o fim delas.
    const ordem = this.sessoes().filter((s) => s.grupo !== de);
    const fim = para ? ordem.map((s) => s.grupo).lastIndexOf(para) + 1 : 0;
    const lugar = fim || this.sessoes().indexOf(vao[0]);
    for (const s of vao) s.grupo = para ?? undefined;
    ordem.splice(lugar, 0, ...vao);
    this.reordenar(ordem);
    return vao.map((s) => s.id);
  }

  /** Volta uma troca de nome ou uma junção: só as que foram, se ainda estão lá. */
  voltarAoGrupo(ids: string[], de: string, para: string): void {
    for (const s of this.lista) if (ids.includes(s.id) && s.grupo === para) s.grupo = de;
    this.reordenar(this.sessoes());
  }

  /** Tira da lista uma sessão fechada, sem nada rodando e sem nada no meio. */
  esquecer(id: string): void {
    const s = this.sessao(id);
    if (!s || viva(s) || this.vez.has(id)) return;
    this.lista = this.lista.filter((x) => x.id !== id);
    this.avisar();
  }

  /**
   * Encerrar, pela guarda do UC20: um worktree com commit fora da principal ou
   * com arquivo solto não encerra; ganha a faixa e fica aberto. Os outros
   * recebem HUP e TERM, 3 s, e KILL (UC22). Worktree limpo sai com a branch, e a
   * sessão dele com ele. Quem não saiu nem à força fica na sessão, com a faixa.
   */
  async encerrar(ids: string[], o: { semGuarda?: boolean } = {}): Promise<ResultadoDoEncerrar> {
    const estas = [...new Set(ids)];
    return this.naVez(estas, () => this.encerrarEstas(estas, o));
  }

  private async encerrarEstas(ids: string[], o: { semGuarda?: boolean }): Promise<ResultadoDoEncerrar> {
    const r: ResultadoDoEncerrar = { encerradas: [], ficaram: [] };
    const vao: { s: SessaoDaBancada; estado: EstadoDaSessao; apagar: boolean }[] = [];
    for (const id of ids) {
      const s = this.sessao(id);
      if (!s || !viva(s)) continue;
      s.pendencia = undefined;
      let apagar = false;
      if (s.worktree && !o.semGuarda) {
        const principal = (await principalDe(this.mao, s.worktree.repo)) ?? "main";
        const retrato = await retratoAoFechar(this.mao, s.worktree);
        const d = aoFechar({ ...retrato, branch: s.worktree.branch, principal });
        if (d.tipo === "perguntar") {
          s.pendencia = { tipo: "fora-da-main", frase: d.frase, commits: d.commits, principal, soltos: retrato.soltos };
          r.ficaram.push(id);
          continue;
        }
        if (d.tipo === "ficar") {
          s.pendencia = { tipo: "sem-commit", soltos: retrato.soltos };
          r.ficaram.push(id);
          continue;
        }
        apagar = d.tipo === "apagar";
      }
      vao.push({ s, estado: s.estado, apagar });
    }
    for (const { s } of vao) {
      s.estado = "encerrando";
      s.mandouEncerrar = true;
      s.estadoDesde = this.relogio();
    }
    this.avisar();
    if (!vao.length) return r;
    const passagens = await Promise.all(vao.map(({ s }) => (AGENTES.has(s.programa) ? passagemDe(this.mao, s) : null)));
    let sobras: Map<string, Sobras>;
    let falha: string | null = null;
    try {
      sobras = await this.encerrarArvores(vao.map(({ s }) => s));
    } catch (e) {
      // Não dá para saber quem saiu: ninguém é dado por encerrado.
      falha = e instanceof Error ? e.message : String(e);
      sobras = new Map(vao.map(({ s }) => [s.id, { processos: null, restos: s.restos }]));
    }
    let sobraram = 0;
    const recolher: SessaoDaBancada[] = [];
    for (const { s, estado, apagar } of vao) {
      const sobra = sobras.get(s.id);
      s.estadoDesde = this.relogio();
      s.pendencia = undefined;
      s.restos = sobra?.restos;
      // A mão que caiu leva os terminais junto: sem nada de pé, não há o que segurar.
      if (sobra && viva(s)) {
        s.estado = s.terminal ? estado : "encerrada";
        s.pendencia = { tipo: "nao-saiu", processos: sobra.processos };
        sobraram += sobra.processos ?? 0;
        r.ficaram.push(s.id);
        continue;
      }
      s.terminal = null;
      s.extra = null;
      s.ultimaVez = this.relogio();
      s.estado = "encerrada";
      if (apagar && !sobra) recolher.push(s);
      r.encerradas.push(s.id);
    }
    // Só depois de todas: a pasta de uma pode ter outra do lote aberta nela.
    for (const s of recolher) await this.recolherWorktree(s, ids).catch(() => {});
    const novas = [...new Set(passagens.flatMap((x) => x ?? []))];
    if (falha !== null && r.ficaram.length) this.recado(`Não encerrei: ${falha}.`, true);
    else if (sobraram) this.recado(sobraram === 1 ? "1 processo da sessão não saiu, nem à força." : `${sobraram} processos da sessão não saíram, nem à força.`, true);
    else if (novas.length) this.recado(`A sessão encerrou.${fraseDaPassagem(novas)}`, false);
    this.avisar();
    return r;
  }

  /** Encerra a árvore inteira de cada sessão e devolve, por sessão, o que sobrou. */
  private async encerrarArvores(sessoes: SessaoDaBancada[]): Promise<Map<string, Sobras>> {
    const sobras = new Map<string, Sobras>();
    const paineis = (s: SessaoDaBancada) => [s.terminal, s.extra].filter((t): t is TerminalAberto => !!t);
    if (this.mao.encerrarPeloSistema) {
      const porTerminal = await this.mao.encerrarPeloSistema(sessoes.flatMap((s) => paineis(s).map((t) => t.id)));
      for (const s of sessoes) {
        const n = paineis(s).reduce((x, t) => x + (porTerminal[t.id] ?? 0), 0);
        if (n) sobras.set(s.id, { processos: n });
      }
      return sobras;
    }
    const app = await this.mao.processos.doApp();
    const raizes = sessoes.flatMap((s) => [...paineis(s), ...(s.restos ?? [])].map((t) => ({ sessao: s.id, pid: t.pid, inicio: t.inicio })));
    const r = await encerrar(raizes, maoDeProcessosDe(this.mao, this.esperar), { protegidos: await protegidosDoHost(this.mao), grupoDoApp: app.pgid, pidDoApp: app.pid });
    for (const p of r.sobrou) {
      const id = raizes.find((x) => x.pid === p.raiz)!.sessao;
      const restos = [...(sobras.get(id)?.restos ?? []), { pid: p.pid, inicio: p.inicio }];
      sobras.set(id, { processos: restos.length, restos });
    }
    return sobras;
  }

  /**
   * Worktree e branch saem depois que a sessão encerrou, se ainda não há nada a
   * perder: o agente pode ter gravado algo enquanto fechava. Com a pasta fora do
   * disco, a sessão sai da lista: reabrir não teria onde.
   */
  private async recolherWorktree(s: SessaoDaBancada, lote: string[]): Promise<void> {
    const w = s.worktree!;
    const nele = (x: SessaoDaBancada) => x.pasta === w.caminho || x.pasta.startsWith(`${w.caminho}/`);
    // Outra sessão aberta ali (o "ver o diff", um shell) ficaria sem pasta.
    if (this.lista.some((x) => x !== s && nele(x) && (viva(x) || (this.vez.has(x.id) && !lote.includes(x.id))))) return;
    if (aoFechar({ ...(await retratoAoFechar(this.mao, w)), branch: w.branch }).tipo !== "apagar") return;
    if ((await this.mao.git(w.repo, ["worktree", "remove", w.caminho])).codigo !== 0) return;
    const saiu = (await this.mao.git(w.repo, ["branch", "-d", w.branch])).codigo === 0;
    // Com a branch de pé, a sessão fica: é por ela que o Trabalho fora da main acha o repositório.
    this.lista = this.lista.filter((x) => (x === s ? !saiu : !nele(x)));
    if (!saiu) this.recado(`A pasta de ${s.nome} saiu, mas a branch ${w.branch} ficou: o git não a apagou.`, true);
  }

  /** O worktree de uma sessão que não chegou a abrir: sai se nada foi escrito nele. */
  async desfazerWorktree(w: Worktree): Promise<void> {
    if ((await this.mao.git(w.repo, ["worktree", "remove", w.caminho])).codigo === 0) await this.mao.git(w.repo, ["branch", "-d", w.branch]);
  }

  /** "deixar" na faixa: a sessão encerra e a branch fica, para o Trabalho fora da main. */
  async encerrarDeixando(id: string): Promise<void> {
    await this.encerrar([id], { semGuarda: true });
  }

  ficar(id: string): void {
    const s = this.sessao(id);
    if (!s) return;
    s.pendencia = undefined;
    this.avisar();
  }
}

export type { DestinoAoFechar };
