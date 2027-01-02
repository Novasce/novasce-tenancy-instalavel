// Abrir uma sessão de longe, do lado do app: o que é um pedido aqui (uma pasta nova em Para
// continuar), o que dele sai do computador, e como o sim de longe o abre. Quem decide o quê, e em
// que ordem, é o pacote `longe`; a forma de falar com a API é só dele também.
import {
  CADASTROU,
  corpoDoCadastro,
  entender,
  lerCadastro,
  modeloDoPedido,
  PedidosDeLonge,
  PERGUNTAR_A_CADA_MS,
  ROTA_DO_CADASTRO,
  ROTA_DOS_PEDIDOS,
  semOPedido,
  TETO_DO_PORQUE,
  TETO_DO_TITULO,
  textoParaFora,
  type Clique,
  type Lido,
  type Lugar,
  type Registro,
  type Resposta,
} from "@novasce/longe";
import { ARQUIVO_DA_RESPOSTA, juntarResposta, lerLeia, LIMITE_DO_PROMPT, modeloDoLeia, montarBrains, nomeDe, ondeParou, pastasEm, pedeResposta, secao, sozinha, textoOuNada } from "@novasce/pastas";
import type { Conta } from "@novasce/tenancy";
import { useSyncExternalStore } from "react";
import type { Bancada } from "../bancada/bancada";
import { modoQuePergunta, type EscolhaDoModelo } from "../bancada/modelo";
import type { Escolhas } from "../casca/preferencias";
import { abrirDaFila, type Entregar } from "../pastas/abrir";
import { motivoDe } from "../pastas/comum";

export const OLHAR_OS_PEDIDOS_MS = PERGUNTAR_A_CADA_MS;
/** Três voltas sem correr: o computador dormiu. */
const DORMIU_MS = 3 * PERGUNTAR_A_CADA_MS;
/** A CLI que não respondeu só se pergunta de novo depois disto. */
const CLI_DE_NOVO_MS = 60_000;
const SEM_PORQUE = "A IA não escreveu o porquê.";
const SEM_TITULO = "Uma sessão para continuar";

/** O que fica no cofre: o token só vale para esta pessoa e este Tenancy. */
interface DestaMaquina {
  maquina: string;
  pessoa: string;
  api: string;
  token: string;
}

function lerDoCofre(texto: string | null): DestaMaquina | null {
  try {
    const d = JSON.parse(texto ?? "null") as Partial<DestaMaquina> | null;
    return d && [d.maquina, d.pessoa, d.api, d.token].every((x) => typeof x === "string" && x) ? (d as DestaMaquina) : null;
  } catch {
    return null;
  }
}

async function impressaoDe(...partes: (string | null)[]): Promise<string> {
  const soma = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(partes)));
  return Array.from(new Uint8Array(soma), (b) => b.toString(16).padStart(2, "0")).join("");
}

const hora = (quando: string | number): string => {
  const d = new Date(quando);
  return `${d.getHours()}h${String(d.getMinutes()).padStart(2, "0")}`;
};

export class Longe {
  private pedidos: PedidosDeLonge<EscolhaDoModelo> | null = null;
  private carregando: Promise<PedidosDeLonge<EscolhaDoModelo>> | null = null;
  private desta: DestaMaquina | null = null;
  private ouvintes = new Set<() => void>();
  private versao = 0;
  private ultimaVolta = 0;
  private claude: { pergunta: boolean; em: number } | null = null;
  private entregar: Entregar = async () => "saiu";
  /** O que os Ajustes dizem embaixo da chave. */
  private aviso: { texto: string; erro: boolean } | null = null;
  ligando = false;
  /** Quantas sessões o sim de longe já abriu: a fila se lê de novo quando muda. */
  abriram = 0;
  /** O app está saindo: nada mais começa. */
  saindo = false;

  constructor(
    private bancada: Bancada,
    private conta: Conta,
    private escolhas: () => Escolhas,
  ) {}

  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };
  ver = (): number => this.versao;
  private avisar = () => {
    this.versao += 1;
    for (const f of [...this.ouvintes]) f();
  };

  /** Ligada por quem está dentro agora, com a cara nova e o modo avançado. Senão, nada sai e nada abre. */
  quem = (): string | null => {
    const e = this.escolhas();
    const eu = this.conta.ver().eu?.id ?? null;
    return !this.saindo && e.caraNova && e.modoAvancado && eu && e.abrirDeLonge === eu ? eu : null;
  };

  /** O disco e o cofre só se leem com a chave ligada, uma vez. Sem o disco nada começa: a marca de gasto está nele. */
  private carregar(): Promise<PedidosDeLonge<EscolhaDoModelo>> {
    return (this.carregando ??= (async () => {
      const mao = this.bancada.mao.longe;
      const guardados = await mao.ler();
      this.desta ??= lerDoCofre(await mao.cofre.ler().catch(() => null));
      const p = new PedidosDeLonge<EscolhaDoModelo>(
        {
          quem: this.quem,
          pedir: (metodo, rota, corpo) => this.pedir(metodo, rota, corpo),
          guardar: (registros) => mao.gravar(registros),
          gastar: (chave) => mao.gastar(chave),
          fila: () => this.fila(),
          ler: (l) => this.ler(l),
          abrir: (r, lido) => this.abrir(r, lido),
          novaChave: () => crypto.randomUUID(),
          agora: () => this.bancada.agora(),
          esperar: (ms) => new Promise((f) => setTimeout(f, ms)),
          acabou: (r) => this.acabou(r),
        },
        guardados,
      );
      p.ouvir(this.avisar);
      this.pedidos = p;
      this.avisar();
      return p;
    })().catch((e: unknown) => {
      this.carregando = null;
      throw e;
    }));
  }

  /** Uma volta do relógio. */
  async olhar(entregar: Entregar): Promise<void> {
    this.entregar = entregar;
    // Sem ninguém, a volta só esquece o que já estava na fila: o que nascer agora fica só aqui.
    if (!this.quem()) return this.pedidos?.olhar();
    try {
      const p = await this.carregar();
      const agora = this.bancada.agora();
      if (this.ultimaVolta && agora - this.ultimaVolta > DORMIU_MS) p.acordou();
      this.ultimaVolta = agora;
      await p.olhar();
    } catch (e) {
      this.dizer(`Os pedidos que foram ao Tenancy não se leram neste computador: ${motivoDe(e)}. Nada sai e nada abre de longe.`, true);
    }
  }

  /** A rede voltou. */
  acordou(): void {
    this.pedidos?.acordou();
  }

  private async pedir(metodo: "GET" | "POST", rota: string, corpo?: unknown): Promise<Resposta> {
    const eu = this.conta.ver().eu?.id;
    // Sem o token desta pessoa neste Tenancy, a resposta seria a mesma: falta a prova.
    if (!this.desta || this.desta.pessoa !== eu || this.desta.api !== this.conta.base) return { tipo: "veio", status: 403, corpo: "" };
    return this.conta.pedirCru(metodo, rota, { corpo, tokenDaMaquina: this.desta.token });
  }

  private async fila(): Promise<Lugar[] | null> {
    try {
      const mao = this.bancada.mao.arquivos;
      const arquivos = mao.arquivos();
      const brains = await montarBrains(arquivos, { brain: mao.brain(), espacos: mao.espacos(), home: mao.home() });
      const daPasta = async (raiz: string): Promise<Lugar[]> => (await pastasEm(arquivos, `${raiz}/continuar/a-continuar`)).map((n) => ({ raiz, item: `${raiz}/continuar/a-continuar/${n}` }));
      return (await Promise.all(brains.map((b) => daPasta(b.pasta)))).flat();
    } catch {
      return null;
    }
  }

  /** O Claude está aqui e diz como perguntar antes. Sem isso o modo que iria ao Tenancy seria uma promessa vazia. */
  private async claudePergunta(): Promise<boolean> {
    const agora = this.bancada.agora();
    if (this.claude?.pergunta || (this.claude && agora - this.claude.em < CLI_DE_NOVO_MS)) return this.claude.pergunta;
    const r = await this.bancada.mao.cli.ajuda("claude").catch(() => null);
    const pergunta = !!r && "codigo" in r && r.codigo === 0 && modoQuePergunta(r.saida) !== null;
    this.claude = { pergunta, em: agora };
    return pergunta;
  }

  private async ler(l: Lugar): Promise<Lido<EscolhaDoModelo> | null> {
    const mao = this.bancada.mao.arquivos;
    const arquivos = mao.arquivos();
    const texto = (nome: string) => textoOuNada(arquivos, l.raiz, `${l.item}/${nome}`);
    const [prompt, cru, resposta] = await Promise.all([texto("prompt.txt"), texto("LEIA.txt"), texto(ARQUIVO_DA_RESPOSTA)]).catch(() => [null, null, null]);
    if (!prompt?.trim()) return null;
    const leia = lerLeia(cru ?? "");
    const modelo = modeloDoLeia(leia, "claude");
    const daqui = { caminhos: [l.raiz, mao.brain(), ...mao.espacos(), mao.home()], pastas: [nomeDe(l.item), nomeDe(l.raiz)] };
    const parou = semOPedido(ondeParou(leia), prompt);
    // O nome da pasta não sai: o título é o assunto que a IA escreveu, ou a primeira frase de onde parou.
    const assunto = semOPedido(secao(leia, ["ASSUNTO"])?.linhas ?? [], prompt)[0] ?? parou[0]?.split(/(?<=[.!?])\s/)[0] ?? "";
    const grande = new TextEncoder().encode(prompt).length > LIMITE_DO_PROMPT;
    const inteiro = juntarResposta(prompt, resposta);
    return {
      impressao: await impressaoDe(l.raiz, l.item, inteiro, cru),
      texto: inteiro,
      // O que pede a resposta da pessoa, ou a casa vazia, precisa dela aqui.
      pode: !grande && resposta === null && !pedeResposta(prompt) && sozinha(leia) === null && (await this.claudePergunta()),
      corpo: {
        titulo: textoParaFora(assunto, TETO_DO_TITULO, daqui) || SEM_TITULO,
        porque: textoParaFora(parou.join(" "), TETO_DO_PORQUE, daqui) || SEM_PORQUE,
        modelo: modeloDoPedido(modelo?.rotulo),
        modo: "SUPERVISIONADO",
      },
      abrir: { modelo: modelo?.modelo ?? null, esforco: modelo?.esforco ?? null },
    };
  }

  /** O sim de longe: a mesma abertura do clique, com a leitura que foi conferida, sempre perguntando antes, sem tirar a pessoa da página em que está. */
  private abrir(r: Registro<EscolhaDoModelo>, lido: Lido<EscolhaDoModelo>): Promise<boolean> {
    return abrirDaFila(this.bancada, {
      brain: r.raiz,
      pasta: r.item,
      motor: "claude",
      escolha: lido.abrir,
      entregar: this.entregar,
      perguntaAntes: true,
      // O texto que vai à IA é, letra por letra, o que foi conferido antes de pedir para abrir.
      confere: async (texto) => texto === lido.texto,
    });
  }

  /** O clique daqui, que vale sempre. Quem chega primeiro vence. */
  async daqui<T>(item: string, abrir: () => Promise<T>): Promise<Clique<T>> {
    const p = this.pedidos ?? (this.quem() ? await this.carregar().catch(() => null) : null);
    if (!p) return { foi: true, valor: await abrir() };
    const r = await p.daqui(item, abrir);
    if (!r.foi) {
      this.bancada.recado(
        r.porque === "abrindo" ? "Este pedido já está abrindo: não abri outra sessão." : "O Tenancy diz que este pedido já abriu uma sessão: não abri outra. Se ela não está na lista, abra de novo.",
        false,
      );
    }
    return r;
  }

  private acabou(r: Registro<EscolhaDoModelo>): void {
    if (r.fim === "abriu") this.abriram += 1;
    const nome = `O pedido “${r.corpo.titulo.length > 60 ? `${[...r.corpo.titulo].slice(0, 59).join("").trimEnd()}…` : r.corpo.titulo}”`;
    const fica = "Ele segue na fila, e o seu clique aqui ainda o abre.";
    const diz = {
      recusado: `${nome} foi recusado no Tenancy. ${fica}`,
      venceu: `${nome} venceu no Tenancy. ${fica}`,
      abriu: `${nome} teve o seu sim no Tenancy e abriu a sessão.`,
      "ja-abriu": `${nome} já abriu uma vez, diz o Tenancy. Não abri outra.`,
      mudou: `${nome} mudou depois de ir ao Tenancy: o sim de lá não vale mais. ${fica}`,
      "nao-aceito": `${nome} não foi aceito pelo Tenancy e fica só neste computador.`,
      "sem-vaga": `${nome} não foi ao Tenancy: já há pedidos demais esperando você lá. Abra por aqui.`,
      "nao-confere": `${nome} não confere com o que o Tenancy mostra a você. Não abri nada.`,
      "nao-abriu": `${nome} teve o seu sim no Tenancy, mas não abriu. ${fica}`,
      reiniciou: null,
      saiu: null,
      "aberto-aqui": null,
      desligou: null,
    }[r.fim!];
    // Quem abre já disse por que não deu certo, e o recado de erro à vista fica.
    if (diz && !this.bancada.recadoAtual?.erro) this.bancada.recado(diz, r.fim === "nao-abriu" || r.fim === "nao-confere");
  }

  /** A linha do cartão em Para continuar; null com a chave desligada. */
  linhaDe(item: string): string | null {
    if (!this.quem()) return null;
    const p = this.pedidos;
    const r = [...(p?.ver() ?? [])].reverse().find((x) => x.item === item);
    if (!p || !r) return "Este abre só por aqui.";
    if (r.fim)
      return {
        recusado: "Recusado no Tenancy. O clique aqui ainda abre.",
        venceu: "Venceu no Tenancy sem o seu sim. O clique aqui ainda abre.",
        abriu: "Abriu pelo seu sim no Tenancy.",
        "aberto-aqui": "Aberto por aqui.",
        "ja-abriu": "O Tenancy diz que já abriu uma vez.",
        mudou: "Mudou depois de ir ao Tenancy. Agora abre só por aqui.",
        saiu: "Este abre só por aqui.",
        "nao-aceito": "O Tenancy não aceitou este pedido. Abre só por aqui.",
        "sem-vaga": "O Tenancy já tem pedidos demais esperando você. Este abre só por aqui.",
        "nao-confere": "Não confere com o que o Tenancy mostra a você. Abra por aqui, se for o caso.",
        reiniciou: "O aplicativo fechou depois de mandar: o sim de longe não vale mais. Abra por aqui.",
        "nao-abriu": "Teve o seu sim no Tenancy, mas não abriu. Abra por aqui.",
        desligou: "Este abre só por aqui.",
      }[r.fim];
    if (r.gasto) return "Com o seu sim no Tenancy: abrindo.";
    if (p.parou()) return "O Tenancy não aceita pedidos deste computador agora. Abra por aqui.";
    if (r.id) return p.semResposta() ? "O Tenancy não responde agora. O clique aqui vale." : `Espera o seu sim no Tenancy até as ${hora(r.venceEm!)}. O clique aqui também vale.`;
    if (p.cheioAte()) return `O Tenancy recebeu pedidos demais: este vai depois das ${hora(p.cheioAte())}. O clique aqui vale.`;
    return "Ainda não chegou ao Tenancy. O clique aqui vale.";
  }

  /** O que os Ajustes dizem agora. */
  situacao(): { texto: string; erro: boolean } | null {
    if (this.ligando) return { texto: "Ligando…", erro: false };
    const parou = this.quem() ? this.pedidos?.parou() : null;
    if (parou === "sem-rota") return { texto: "O Tenancy não conhece mais este caminho. Os pedidos abrem só por aqui.", erro: true };
    if (parou === "sem-prova") return { texto: "O Tenancy não reconheceu este computador. Desligue e ligue a chave para tentar de novo.", erro: true };
    return this.aviso;
  }

  private dizer(texto: string | null, erro = false) {
    if (this.aviso?.texto === texto) return;
    this.aviso = texto === null ? null : { texto, erro };
    this.avisar();
  }

  /** Cadastra este computador, se ainda não está, e devolve o id de quem ligou; null com a frase de por que não. */
  async ligar(): Promise<string | null> {
    const eu = this.conta.ver().eu?.id;
    if (this.ligando) return null;
    if (!eu || !this.conta.base) {
      this.dizer("Entre na sua conta do Tenancy antes de ligar.", true);
      return null;
    }
    this.ligando = true;
    this.avisar();
    try {
      const falha = await this.preparar(eu, this.conta.base);
      if (falha || this.conta.ver().eu?.id !== eu) {
        this.dizer(falha ?? "A conta mudou no meio. Ligue de novo.", true);
        return null;
      }
      this.pedidos?.recomecar();
      this.dizer("Ligada. Só os pedidos que nascerem daqui em diante vão ao Tenancy.");
      return eu;
    } catch (e) {
      this.dizer(`Não liguei: ${motivoDe(e)}.`, true);
      return null;
    } finally {
      this.ligando = false;
      this.avisar();
    }
  }

  /** A frase do que impede de ligar, ou null quando está pronto. */
  private async preparar(eu: string, api: string): Promise<string | null> {
    const mao = this.bancada.mao.longe;
    if (!(await this.claudePergunta())) return "O Claude deste computador não está instalado, ou é de uma versão que não diz como perguntar antes de agir. Atualize o Claude e ligue de novo.";
    try {
      await mao.gravar((await mao.ler()) ?? []);
    } catch {
      return "Sem gravar no disco deste computador não dá para garantir que um pedido abra uma vez só. Nada foi ligado.";
    }
    this.desta = lerDoCofre(await mao.cofre.ler().catch(() => null));
    const agora = this.bancada.agora();
    // O token que o Tenancy já não aceita se troca por um cadastro novo; o que ele aceita se usa de novo.
    const daqui = this.desta?.pessoa === eu && this.desta.api === api ? this.desta.token : null;
    const sonda = entender(await this.conta.pedirCru("GET", ROTA_DOS_PEDIDOS, { tokenDaMaquina: daqui }), () => true, agora);
    if (sonda.tipo === "nao-achou") return "Este Tenancy ainda não recebe pedidos de abrir sessão. Nada foi ligado.";
    if (sonda.tipo === "ok") return null;
    if (sonda.tipo !== "sem-prova") return "O Tenancy não respondeu. Confira a internet e ligue de novo.";
    const sistema = this.bancada.mao.sistema;
    const sorteio = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const corpo = corpoDoCadastro({ nome: sistema === "windows" ? "Computador com Windows" : "Computador com Linux", sistema, sorteio });
    const r = entender(await this.conta.pedirCru("POST", ROTA_DO_CADASTRO, { corpo }), lerCadastro, agora, CADASTROU);
    if (r.tipo === "sem-prova") return "A sua conta não pode cadastrar um computador no Tenancy. Peça a quem administra.";
    if (r.tipo !== "ok") return "O Tenancy não cadastrou este computador. Tente de novo daqui a pouco.";
    const desta: DestaMaquina = { maquina: r.valor.id, pessoa: eu, api, token: r.valor.token };
    try {
      await mao.cofre.gravar(JSON.stringify(desta));
    } catch {
      return "O cofre deste computador não guardou a prova de que os pedidos saem daqui. Nada foi ligado.";
    }
    this.desta = desta;
    await this.pedidos?.trocouOToken();
    return null;
  }

  /** Chamar depois de a escolha mudar: daí em diante `quem()` já diz que não. Os pedidos vivos saem do Tenancy. */
  async desligar(): Promise<void> {
    this.dizer(null);
    const p = this.pedidos ?? (await this.carregar().catch(() => null));
    await p?.desligar();
  }
}

const PARADO = () => () => {};
/** Muda a cada sessão que o sim de longe abre. */
export const useAbriram = (l: Longe | undefined): number => useSyncExternalStore(l?.ouvir ?? PARADO, () => l?.abriram ?? 0);

/** Redesenha quando um pedido muda. */
export function useLonge(l: Longe): Longe {
  useSyncExternalStore(l.ouvir, l.ver);
  return l;
}

