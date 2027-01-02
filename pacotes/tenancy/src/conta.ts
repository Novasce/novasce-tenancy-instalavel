// A conta de quem usa: entrar, a sessão guardada no cofre, quem é, as linhas e a
// sessão que vence. Sem tela e sem rede própria: o HTTP, o cofre e o relógio vêm
// de fora. A senha só passa por aqui; não é guardada em lugar nenhum.
import { ClienteTenancy, decodificarEnvelope, type Resultado } from "./api";
import { TODAS, escolhaValida, type Escolha } from "./escopo";
import type { Http, Metodo } from "./http";
import { linhasAutorizadas, type Eu, type Linha } from "./papel";
import { portao, sessaoDoToken } from "./token";

/** Onde a chave de acesso dorme: o cofre do sistema. */
export interface CofreDaSessao {
  ler(): Promise<string | null>;
  gravar(token: string): Promise<void>;
  apagar(): Promise<void>;
}

/** A linha escolhida, lembrada neste computador como `<id da pessoa>.<escolha>`. */
export interface LembrancaDaLinha {
  ler(): string | null;
  gravar(valor: string): void;
}

export interface Pessoa extends Eu {
  nome: string;
  email: string;
  /** Onde a pessoa aceita entregas, como a API manda: "todas", "nenhuma" ou outro valor. */
  fechaEmFeito?: string;
}

export interface EstadoDaConta {
  fase: "conferindo" | "fora" | "entrando" | "dentro";
  /** A sessão venceu e a pessoa ainda não entrou de novo. */
  venceu: boolean;
  /** O último pedido não teve resposta. */
  semRede: boolean;
  eu: Pessoa | null;
  linhas: Linha[];
  escolha: Escolha;
  /** A frase do que deu errado, na tela de entrar ou na da conta. */
  recado: string | null;
  /** O cofre não guardou, não abriu ou não apagou. */
  avisoDoCofre: string | null;
}

export const FRASES = {
  faltaCampo: "Preencha e-mail e senha.",
  credenciais: "E-mail ou senha incorretos.",
  desativada: "Conta desativada.",
  muitas: "Muitas tentativas. Tente mais tarde.",
  semToken: "O login voltou sem a chave de acesso. Entre de novo.",
  semPrazo: "A chave de acesso do login veio sem prazo legível. Entre de novo.",
  jaVencida: "A chave de acesso do login já veio vencida. Confira a data e a hora deste computador.",
  semRede: "Sem resposta do Tenancy. Confira a internet e tente de novo.",
  semBase: "Falta o endereço do Tenancy neste computador. Peça a quem administra.",
  venceu: "Sua sessão venceu. Entre de novo.",
  formato: "O Tenancy respondeu fora do formato. Tente de novo.",
  semLinha: "Sua conta não alcança nenhuma linha agora. Fale com quem administra.",
  cofreNaoLeu: "O cofre deste computador não abriu. Entre de novo.",
  cofreNaoGuardou: "O cofre deste computador não guardou a chave de acesso. Esta entrada vale até você fechar o Tenancy.",
  cofreNaoApagou: "Você saiu, mas o cofre deste computador não apagou a chave de acesso. Entre e saia de novo para apagar.",
} as const;

const FORA: EstadoDaConta = { fase: "fora", venceu: false, semRede: false, eu: null, linhas: [], escolha: TODAS, recado: null, avisoDoCofre: null };

function objeto(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** As linhas da resposta; a que vier sem slug ou nome fica de fora. */
export function lerLinhas(bruto: unknown): Linha[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.flatMap((b): Linha[] => {
    const l = objeto(b);
    if (!l || typeof l.slug !== "string" || typeof l.nome !== "string") return [];
    return [
      {
        slug: l.slug,
        nome: l.nome,
        ...(typeof l.kind === "string" ? { kind: l.kind } : {}),
        papel: typeof l.papel === "string" ? l.papel : null,
        produtos: Array.isArray(l.produtos) ? l.produtos.filter((p): p is string => typeof p === "string") : [],
      },
    ];
  });
}

/** O `data` do `GET /auth/me`, ou null quando falta o que identifica a pessoa. */
export function lerPessoa(bruto: unknown): Pessoa | null {
  const e = objeto(bruto);
  if (!e || typeof e.id !== "string" || typeof e.name !== "string" || typeof e.email !== "string") return null;
  return { id: e.id, nome: e.name, email: e.email, casaAccess: e.casaAccess === true, linhas: lerLinhas(e.linhas), ...(typeof e.fechaEmFeito === "string" ? { fechaEmFeito: e.fechaEmFeito } : {}) };
}

function dados(corpo: string): unknown {
  try {
    return decodificarEnvelope<unknown>(corpo);
  } catch {
    return undefined;
  }
}

export class Conta {
  private estado: EstadoDaConta = { ...FORA, fase: "conferindo" };
  private token: string | null = null;
  private ouvintes = new Set<() => void>();
  private filaDoCofre: Promise<unknown> = Promise.resolve();
  private abriu: Promise<void> | null = null;
  private cliente: ClienteTenancy | null;
  /** O e-mail de quem entrou por último nesta abertura, para não digitar de novo quando a sessão vence. */
  ultimoEmail = "";

  constructor(
    private mao: { baseDaApi: string | null; http: Http; cofre: CofreDaSessao; lembranca?: LembrancaDaLinha },
    private agora: () => number = Date.now,
  ) {
    this.cliente = mao.baseDaApi ? new ClienteTenancy(mao.http, { baseDaApi: mao.baseDaApi }, () => this.token) : null;
  }

  /** O retrato de agora. Muda de objeto a cada mudança. */
  ver = (): EstadoDaConta => this.estado;

  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };

  /** Sem o endereço da API não há onde entrar. */
  get temEndereco(): boolean {
    return this.cliente !== null;
  }

  private mudar(e: Partial<EstadoDaConta>) {
    this.estado = { ...this.estado, ...e };
    for (const f of [...this.ouvintes]) f();
  }

  /** Um pedido ao cofre por vez, na ordem: o apagar de sair nunca passa na frente do gravar de entrar. */
  private noCofre<T>(f: () => Promise<T>): Promise<T> {
    const r = this.filaDoCofre.then(f);
    this.filaDoCofre = r.catch(() => {});
    return r;
  }

  /** Lê a chave guardada, uma vez por abertura do app. */
  abrir(): Promise<void> {
    return (this.abriu ??= this.lerGuardada());
  }

  private async lerGuardada(): Promise<void> {
    if (!this.cliente) return this.mudar({ ...FORA, recado: FRASES.semBase });
    let guardada: string | null;
    try {
      guardada = await this.noCofre(() => this.mao.cofre.ler());
    } catch {
      if (this.estado.fase === "conferindo") this.mudar({ ...FORA, avisoDoCofre: FRASES.cofreNaoLeu });
      return;
    }
    // A pessoa entrou enquanto o cofre respondia: a sessão nova vale.
    if (this.estado.fase !== "conferindo") return;
    const p = portao(guardada, this.agora());
    if (p === "sem-sessao") return this.mudar(FORA);
    if (p === "sessao-vencida") return this.vencer();
    this.token = guardada!.trim();
    this.mudar({ ...FORA, fase: "dentro" });
    await this.atualizar();
  }

  async entrar(email: string, senha: string): Promise<void> {
    if (this.estado.fase === "entrando" || this.estado.fase === "dentro") return;
    if (!this.cliente) return this.mudar({ recado: FRASES.semBase });
    const mail = email.trim();
    if (!mail || !senha) return this.mudar({ recado: FRASES.faltaCampo });
    this.mudar({ fase: "entrando", recado: null });
    const r = await this.cliente.entrar(mail, senha);
    if (r.tipo !== "ok") return this.mudar({ fase: "fora", semRede: r.tipo === "rede", recado: fraseDoLogin(r) });
    const bruto = objeto(dados(r.corpo))?.token;
    if (typeof bruto !== "string" || !bruto.trim()) return this.mudar({ fase: "fora", semRede: false, recado: FRASES.semToken });
    const sessao = sessaoDoToken(bruto);
    if (!sessao) return this.mudar({ fase: "fora", semRede: false, recado: FRASES.semPrazo });
    if (portao(sessao.token, this.agora()) !== "entra") return this.mudar({ fase: "fora", semRede: false, recado: FRASES.jaVencida });
    this.token = sessao.token;
    this.ultimoEmail = mail;
    this.mudar({ ...FORA, fase: "dentro" });
    // O cofre pode esperar a pessoa destrancar: a entrada não espera por ele.
    const guardar = this.noCofre(() => this.mao.cofre.gravar(sessao.token)).catch(() => {
      if (this.token === sessao.token) this.mudar({ avisoDoCofre: FRASES.cofreNaoGuardou });
    });
    await Promise.all([guardar, this.atualizar()]);
  }

  /** Sai na hora, aqui; o cofre apaga em seguida. */
  async sair(): Promise<void> {
    this.token = null;
    this.ultimoEmail = "";
    this.mudar(FORA);
    await this.apagarDoCofre();
  }

  private async apagarDoCofre(): Promise<void> {
    try {
      await this.noCofre(() => this.mao.cofre.apagar());
    } catch {
      if (!this.token) this.mudar({ avisoDoCofre: FRASES.cofreNaoApagou });
    }
  }

  private async vencer(): Promise<void> {
    this.token = null;
    this.mudar({ ...FORA, venceu: true, recado: FRASES.venceu });
    // A chave vencida não abre mais nada: se o cofre falhar, a próxima abertura a recusa igual.
    await this.noCofre(() => this.mao.cofre.apagar()).catch(() => {});
  }

  /** Confere o prazo da chave sem chamar a API: o portão olha a validade, não a presença. */
  async conferir(): Promise<void> {
    if (this.token && portao(this.token, this.agora()) !== "entra") await this.vencer();
  }

  /**
   * Um pedido com a conta. Fora do prazo, nada sai; 401 vence a sessão; 403 não
   * desloga. A linha escolhida vai no X-Linha só nas rotas que dependem dela;
   * `linha` troca a escolhida por outra só neste pedido.
   */
  async pedir(metodo: Metodo, rota: string, corpo?: unknown, linha: Escolha = this.estado.escolha): Promise<Resultado> {
    await this.conferir();
    const token = this.token;
    if (!token || !this.cliente) return { tipo: this.estado.venceu ? "sessao-vencida" : "sem-sessao" };
    const r = await this.cliente.pedir(metodo, rota, { linha, corpo });
    // A resposta de uma sessão que já saiu não mexe na de agora.
    if (this.token !== token) return { tipo: "sem-sessao" };
    if (r.tipo === "sessao-vencida") await this.vencer();
    else if (this.estado.semRede !== (r.tipo === "rede")) this.mudar({ semRede: r.tipo === "rede" });
    return r;
  }

  /**
   * Como `pedir`, para quem precisa do corpo do erro e do token deste computador. O 401 vence a
   * sessão; o 403 não desloga; a falta de resposta não mexe no aviso de sem rede, que é das telas.
   */
  async pedirCru(metodo: Metodo, rota: string, op: { corpo?: unknown; tokenDaMaquina?: string | null } = {}): Promise<{ tipo: "veio"; status: number; corpo: string } | { tipo: "rede" } | { tipo: "sem-sessao" }> {
    await this.conferir();
    const token = this.token;
    const r = token && this.cliente ? await this.cliente.pedirCru(metodo, rota, op) : null;
    if (!r || this.token !== token) return { tipo: "sem-sessao" };
    if ("falhaDeRede" in r) return { tipo: "rede" };
    if (r.status === 401) {
      await this.vencer();
      return { tipo: "sem-sessao" };
    }
    return { tipo: "veio", status: r.status, corpo: r.corpo };
  }

  /** O endereço da API, para saber se o que está no cofre é deste Tenancy. */
  get base(): string | null {
    return this.mao.baseDaApi;
  }

  /** Quem é e o que alcança, pelo `GET /auth/me`. */
  async atualizar(): Promise<void> {
    const r = await this.pedir("GET", "/auth/me");
    if (r.tipo === "sessao-vencida" || r.tipo === "sem-sessao") return;
    if (r.tipo !== "ok") return this.mudar({ recado: fraseDoPedido(r) });
    const eu = lerPessoa(dados(r.corpo));
    if (!eu) return this.mudar({ recado: FRASES.formato });
    this.comLinhas(eu);
  }

  /** Só as linhas, pelo `GET /lines/minhas`, sem ler a conta inteira de novo. */
  async atualizarLinhas(): Promise<void> {
    if (!this.estado.eu) return this.atualizar();
    const r = await this.pedir("GET", "/lines/minhas");
    if (r.tipo === "sessao-vencida" || r.tipo === "sem-sessao") return;
    if (r.tipo !== "ok") return this.mudar({ recado: fraseDoPedido(r) });
    const bruto = dados(r.corpo);
    if (!Array.isArray(bruto)) return this.mudar({ recado: FRASES.formato });
    this.comLinhas({ ...this.estado.eu, linhas: lerLinhas(bruto) });
  }

  private comLinhas(eu: Pessoa) {
    this.ultimoEmail = eu.email;
    const linhas = linhasAutorizadas(eu);
    const escolha = escolhaValida(this.escolhaGuardada(eu.id), linhas);
    this.mudar({ eu, linhas, escolha, recado: linhas.length || eu.casaAccess ? null : FRASES.semLinha });
  }

  /** A escolha só vale para a mesma pessoa: outra conta aqui não herda a de quem entrou antes. */
  private escolhaGuardada(id: string): Escolha | null {
    const guardada = this.mao.lembranca?.ler() ?? null;
    return guardada?.startsWith(`${id}.`) ? guardada.slice(id.length + 1) : null;
  }

  /** Trocar de linha não concede nada: recorta a tela e o próximo pedido. */
  escolher(escolha: Escolha) {
    const { eu, linhas } = this.estado;
    if (!eu) return;
    const nova = escolhaValida(escolha, linhas);
    this.mao.lembranca?.gravar(`${eu.id}.${nova}`);
    this.mudar({ escolha: nova });
  }
}

function fraseDoLogin(r: Exclude<Resultado, { tipo: "ok" }>): string {
  if (r.tipo === "credenciais") return FRASES.credenciais;
  if (r.tipo === "sem-acesso") return FRASES.desativada;
  if (r.tipo === "http" && r.status === 423) return curta(r.mensagem) || FRASES.muitas;
  return fraseDoPedido(r);
}

function fraseDoPedido(r: Exclude<Resultado, { tipo: "ok" }>): string {
  if (r.tipo === "rede") return FRASES.semRede;
  if (r.tipo === "sem-acesso") return FRASES.semLinha;
  if (r.tipo === "http") return r.status >= 500 ? `O Tenancy está com problema agora (erro ${r.status}). Tente de novo daqui a pouco.` : `O Tenancy não aceitou o pedido (erro ${r.status}).`;
  return FRASES.formato;
}

function curta(texto: string): string {
  return [...texto.replace(/\s+/g, " ").trim()].slice(0, 140).join("");
}
