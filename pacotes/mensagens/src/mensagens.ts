// As Mensagens de quem entrou: a lista, a conversa aberta, o fio e a caixa de escrever.
//
// Cada clique manda no máximo um pedido que grava, e nenhum se repete sozinho. Quando a resposta
// não chega, aquela caixa trava até uma leitura nova dizer se a mensagem entrou; mandar de novo o
// mesmo texto leva a mesma chave, e o Tenancy não grava duas vezes. O que está escrito e não foi
// enviado fica guardado neste computador, uma caixa por conversa e por fio.
import { decodificarEnvelope, type Metodo, type Pessoa, type Resultado } from "@novasce/tenancy";
import { daEmpresa, lerConversas, porQueSoLe, type Conversa } from "./conversa";
import { Guarda, type Cita, type DiscoDosRascunhos, type Envio, type Rascunho } from "./guarda";
import { citar, comEsta, juntar, juntarPassado, lerFio, lerMensagem, lerPagina, type Fio, type Mensagem, type Pagina } from "./mensagem";
import { comoGrava } from "./texto";
import { depois, DUVIDA, GRAVOU, incerto, JA_FOI, MENSAGEM_MAX, NAO_ACHOU, NAO_GRAVOU, POR_LER, porQueNao, type Fonte } from "./textos";

export type Pedir = (metodo: Metodo, rota: string, corpo?: unknown) => Promise<Resultado>;

export interface Caixa extends Rascunho {
  indo: boolean;
  aviso: { tom: "ok" | "erro" | "duvida" | "alerta"; texto: string } | null;
}
export interface EstadoDasMensagens {
  lista: Fonte<Conversa[]>;
  /** A conversa aberta e, dentro dela, a mensagem de onde sai o fio aberto. */
  aberta: string | null;
  fio: string | null;
  paginas: Readonly<Record<string, Fonte<Pagina>>>;
  fios: Readonly<Record<string, Fonte<Fio>>>;
  caixas: Readonly<Record<string, Caixa>>;
  /** Até onde a pessoa tinha lido quando abriu a conversa: o que vem depois é novo. */
  novasDesde: string | null;
  lendoAnteriores: boolean;
  /** O texto não enviado não coube no disco: fechar o app agora o perde. */
  semCopia: boolean;
}

export const POR_PAGINA = 50;
const MAIOR_PAGINA = 100;
/** Até onde se procura uma mensagem em dúvida. */
const PAGINAS_DA_DUVIDA = 10;
/** Um fio volta com no máximo tantas respostas, as mais antigas. */
export const RESPOSTAS_POR_FIO = 200;
/** Quanto o envio espera a cópia ir ao disco. Disco parado não segura mais que isto. */
const ESPERAR_A_COPIA_MS = 500;

const id = encodeURIComponent;
export const ROTA_DA_LISTA = "/conversas";
export const rotaDasMensagens = (conversa: string, q: { antes?: string; desde?: string; limite?: number } = {}): string => {
  const pares = Object.entries({ limite: POR_PAGINA, ...q }).map(([c, v]) => `${c}=${id(String(v))}`);
  return `/conversas/${id(conversa)}/mensagens?${pares.join("&")}`;
};
export const rotaDeEscrever = (conversa: string): string => `/conversas/${id(conversa)}/mensagens`;
export const rotaDoFio = (mensagem: string): string => `/conversas/mensagens/${id(mensagem)}/fio`;
export const rotaDeLida = (conversa: string): string => `/conversas/${id(conversa)}/lido`;
/** O caminho no Tenancy web. */
export const noWeb = (conversa: string, fio: string | null = null): string => `/conversas/${id(conversa)}${fio ? `?fio=${id(fio)}` : ""}`;
export const ondeDe = (conversa: string, fio: string | null): string => (fio ? `${conversa}/${fio}` : conversa);

const CAIXA_VAZIA: Caixa = { texto: "", cita: null, envio: null, duvida: false, indo: false, aviso: null };
const NADA: EstadoDasMensagens = { lista: POR_LER, aberta: null, fio: null, paginas: {}, fios: {}, caixas: {}, novasDesde: null, lendoAnteriores: false, semCopia: false };

const dados = (corpo: string): unknown => {
  try {
    return decodificarEnvelope<unknown>(corpo);
  } catch {
    return null;
  }
};

export class Mensagens {
  private estado: EstadoDasMensagens = NADA;
  private eu: Pessoa | null = null;
  /** Sobe quando a pessoa muda: resposta de antes não entra. */
  private volta = 0;
  private vezDaLista = 0;
  /** A última lista que chegou inteira. */
  private listaLida = 0;
  private vezes = new Map<string, number>();
  /** As leituras no caminho: enquanto valem, quem pede a mesma espera por elas. */
  private listando: Promise<void> | null = null;
  private lendo: { onde: string; vez: number; fim: Promise<void> } | null = null;
  private aVista = false;
  /** Até onde este app já marcou cada conversa como lida, e qual era a última lista pedida. */
  private marcadas = new Map<string, { ate: string; lista: number }>();
  private marcando = new Set<string>();
  /** A última resposta de fio que a pessoa viu, por conversa. */
  private doFio = new Map<string, string>();
  private guarda: Guarda;
  private ouvintes = new Set<() => void>();

  constructor(
    private pedir: Pedir,
    disco: DiscoDosRascunhos,
    private meios: { agora(): number; nomeNovo(): string; esperar(ms: number): Promise<void> },
  ) {
    this.guarda = new Guarda(disco, meios.agora, meios.esperar);
    this.guarda.aoMudar = () => this.mudar({ semCopia: this.guarda.falhou });
  }

  ver = (): EstadoDasMensagens => this.estado;
  ouvir = (f: () => void): (() => void) => {
    this.ouvintes.add(f);
    return () => this.ouvintes.delete(f);
  };
  private mudar(e: Partial<EstadoDasMensagens>) {
    this.estado = { ...this.estado, ...e };
    for (const f of [...this.ouvintes]) f();
  }

  caixa = (onde: string): Caixa => this.estado.caixas[onde] ?? CAIXA_VAZIA;
  conversa = (qual: string | null): Conversa | null => this.estado.lista.valor?.find((c) => c.id === qual) ?? null;

  /**
   * Quem está na conta. Outra pessoa não herda nada. `saiu`: a pessoa mandou sair, e o que ela
   * escreveu e não enviou também sai deste computador; sessão vencida guarda.
   */
  async quem(eu: Pessoa | null, saiu = false): Promise<void> {
    const antes = this.eu;
    this.eu = eu;
    if (antes?.id === eu?.id) return;
    this.volta += 1;
    this.aVista = false;
    this.listando = null;
    this.lendo = null;
    this.marcadas.clear();
    this.marcando.clear();
    this.doFio.clear();
    if (antes && !eu && saiu) this.guarda.esquecer(antes.id);
    this.mudar({ ...NADA, semCopia: this.guarda.falhou });
    if (!eu) return;
    const { volta } = this;
    const guardados = await this.guarda.de(eu.id);
    if (this.volta !== volta) return;
    const caixas = { ...this.estado.caixas };
    // O que a pessoa digitou enquanto o disco abria vale mais.
    for (const [onde, r] of guardados) caixas[onde] ??= { texto: r.texto, cita: r.cita, envio: r.envio, duvida: r.duvida, indo: false, aviso: r.duvida ? { tom: "duvida", texto: DUVIDA } : null };
    this.mudar({ caixas });
    // A conversa pode ter sido lida antes de a dúvida voltar do disco.
    if (this.estado.aberta && this.emDuvida(this.estado.aberta).length) await this.ler(true);
  }

  /** Põe no disco o que falta. Falha quando não deu. */
  despejar = (): Promise<void> => this.guarda.despejar();

  private porCaixa(onde: string, e: Partial<Caixa>) {
    const c = { ...this.caixa(onde), ...e };
    this.mudar({ caixas: { ...this.estado.caixas, [onde]: c } });
    // No disco, a que está indo é dúvida: se o app fechar no meio, a volta confere antes de deixar mandar.
    if (this.eu) this.guarda.por(this.eu.id, onde, { ...c, duvida: c.duvida || c.indo });
  }

  private novaVez(conversa: string): number {
    const vez = (this.vezes.get(conversa) ?? 0) + 1;
    this.vezes.set(conversa, vez);
    return vez;
  }

  /** `deNovo`: a que está no caminho não serve (saiu antes do que mudou, ou ficou presa na queda da rede). */
  lerLista(deNovo = false): Promise<void> {
    if (!this.eu) return Promise.resolve();
    if (this.listando && !deNovo) return this.listando;
    const vez = ++this.vezDaLista;
    const fim: Promise<void> = this.lerListaJa(vez).finally(() => {
      if (this.listando === fim) this.listando = null;
    });
    return (this.listando = fim);
  }
  private async lerListaJa(vez: number): Promise<void> {
    const { volta } = this;
    const r = await this.pedir("GET", ROTA_DA_LISTA);
    if (this.volta !== volta || this.vezDaLista !== vez) return;
    const lista = depois(this.estado.lista, r, (c) => lerConversas(dados(c)), this.meios.agora());
    if (lista.estado === "ok") this.listaLida = vez;
    this.mudar({ lista });
    // Marcar não segura a próxima leitura.
    this.listando = null;
    await this.marcar();
  }

  /** Abre, ou abre de novo. A que a pessoa marcou como não lida na web volta a contar como nova, e daqui sai lida. */
  abrir(conversa: string): Promise<void> {
    const marcada = this.marcadas.get(conversa);
    // Uma lista pedida depois da marca já a traz: dali em diante vale o que ela diz.
    if (marcada && this.listaLida > marcada.lista) this.marcadas.delete(conversa);
    if (this.estado.aberta === conversa && !this.estado.fio) return this.ler();
    this.aVista = false;
    this.mudar({ aberta: conversa, fio: null, novasDesde: this.lidoAte(conversa) });
    return this.ler();
  }
  abrirFio(mensagem: string): Promise<void> {
    if (!this.estado.aberta) return Promise.resolve();
    this.aVista = false;
    this.mudar({ fio: mensagem });
    return this.ler();
  }
  fecharFio() {
    this.aVista = false;
    this.mudar({ fio: null });
  }

  /** Lê a conversa aberta e o fio aberto. Se havia dúvida, é aqui que ela se resolve. `deNovo`, como na lista. */
  ler(deNovo = false): Promise<void> {
    const { aberta, fio } = this.estado;
    if (!this.eu || !aberta) return Promise.resolve();
    const onde = ondeDe(aberta, fio);
    if (this.lendo && !deNovo && this.lendo.onde === onde && this.lendo.vez === this.vezes.get(aberta)) return this.lendo.fim;
    const vez = this.novaVez(aberta);
    const fim: Promise<void> = this.lerJa(aberta, fio, vez).finally(() => {
      if (this.lendo?.fim === fim) this.lendo = null;
    });
    this.lendo = { onde, vez, fim };
    return fim;
  }
  private async lerJa(aberta: string, fio: string | null, vez: number): Promise<void> {
    const { volta } = this;
    const velha = () => this.volta !== volta || this.vezes.get(aberta) !== vez;
    for (const onde of this.emDuvida(aberta)) {
      await this.resolver(aberta, onde);
      if (velha()) return;
    }
    // O fio vem antes: assim toda mensagem do canal até a última resposta já está na tela ao marcar como lida.
    if (fio) {
      const r = await this.pedir("GET", rotaDoFio(fio));
      if (velha()) return;
      this.mudar({ fios: { ...this.estado.fios, [fio]: depois(this.estado.fios[fio] ?? POR_LER, r, (c) => lerFio(dados(c)), this.meios.agora()) } });
    }
    const tem = this.estado.paginas[aberta]?.valor?.mensagens.length ?? 0;
    const r = await this.pedir("GET", rotaDasMensagens(aberta, { limite: Math.min(MAIOR_PAGINA, Math.max(POR_PAGINA, tem)) }));
    if (velha()) return;
    const antes = this.estado.paginas[aberta] ?? POR_LER;
    let dela: Conversa | null = null;
    const pagina = depois<Pagina>(antes, r, (c) => {
      const p = lerPagina(dados(c));
      dela = p?.conversa ?? null;
      return p && juntar(antes.valor, p);
    }, this.meios.agora());
    this.mudar({ paginas: { ...this.estado.paginas, [aberta]: pagina }, ...this.comOCabecalho(dela) });
    // Sem alcançar a conversa, os fios dela também saem.
    if (pagina.estado === "sem-acesso" && fio) this.mudar({ fios: { ...this.estado.fios, [fio]: pagina as Fonte<never> } });
    // Marcar não segura a próxima leitura.
    if (this.lendo?.onde === ondeDe(aberta, fio) && this.lendo.vez === vez) this.lendo = null;
    await this.marcar();
  }

  /** O que a leitura da conversa diz dela mesma: o nome, se foi arquivada e se a pessoa saiu. */
  private comOCabecalho(c: Conversa | null): Partial<EstadoDasMensagens> {
    const { lista } = this.estado;
    if (!c || !lista.valor) return {};
    const { nome, arquivada, saiu, iaLe } = c;
    return { lista: { ...lista, valor: lista.valor.map((x) => (x.id === c.id ? { ...x, nome, arquivada, saiu, iaLe } : x)) } };
  }

  async lerAnteriores(): Promise<void> {
    const { aberta } = this.estado;
    const primeira = aberta ? this.estado.paginas[aberta]?.valor?.mensagens[0] : undefined;
    if (!aberta || !primeira || this.estado.lendoAnteriores) return;
    const { volta } = this;
    this.mudar({ lendoAnteriores: true });
    const r = await this.pedir("GET", rotaDasMensagens(aberta, { antes: primeira.em }));
    if (this.volta !== volta) return;
    const agora = this.estado.paginas[aberta];
    const passado = r.tipo === "ok" ? lerPagina(dados(r.corpo)) : null;
    this.mudar({
      lendoAnteriores: false,
      ...(passado && agora?.valor?.mensagens[0]?.id === primeira.id ? { paginas: { ...this.estado.paginas, [aberta]: { ...agora, valor: juntarPassado(agora.valor, passado) } } } : {}),
    });
    if (!passado) this.porAviso(aberta, "Não deu para ler as mensagens anteriores.");
  }
  private porAviso(onde: string, texto: string) {
    if (!this.caixa(onde).duvida) this.porCaixa(onde, { aviso: { tom: "erro", texto } });
  }

  // ───────── escrever ─────────

  private get onde(): string | null {
    return this.estado.aberta && ondeDe(this.estado.aberta, this.estado.fio);
  }

  rascunhar = (texto: string) => {
    if (this.onde) this.porCaixa(this.onde, { texto });
  };
  citar = (m: Mensagem | null) => {
    if (this.onde) this.porCaixa(this.onde, { cita: m && citar(m) });
  };

  /** Por que o botão de enviar está apagado, ou null. */
  porQueNaoEnvia(): string | null {
    const { aberta, fio, paginas, fios } = this.estado;
    if (!aberta || !this.onde) return "Escolha uma conversa.";
    const c = this.conversa(aberta);
    const soLe = c && porQueSoLe(c);
    if (soLe) return soLe;
    const caixa = this.caixa(this.onde);
    if (caixa.indo) return "Espere a mensagem de agora sair.";
    if (caixa.duvida) return "Leia de novo antes: não dá para saber se a última mensagem gravou.";
    if (!c || !paginas[aberta]?.valor || (fio && !fios[fio]?.valor)) return "Espere a conversa ser lida.";
    return null;
  }

  /** A caixa aberta vira mensagem. Um pedido, uma vez. O texto só sai da caixa quando a API diz que gravou. */
  async enviar(): Promise<void> {
    const { aberta, fio } = this.estado;
    const { onde, eu, volta } = this;
    if (!eu || !aberta || !onde || this.porQueNaoEnvia()) return;
    const caixa = this.caixa(onde);
    const texto = comoGrava(caixa.texto);
    const recusar = (t: string) => this.porCaixa(onde, { aviso: { tom: "erro", texto: `${t} Nada foi enviado.` } });
    if (!texto) return caixa.texto.trim() ? recusar("O Tenancy tira o que fica entre < e >, e não sobrou texto.") : undefined;
    if (texto.length > MENSAGEM_MAX) return recusar(`A mensagem vai até ${MENSAGEM_MAX.toLocaleString("pt-BR")} letras; esta tem ${texto.length.toLocaleString("pt-BR")}.`);
    const cita = caixa.cita?.id ?? null;
    const lidas = fio ? this.estado.fios[fio].valor!.respostas : this.estado.paginas[aberta].valor!.mensagens;
    // O mesmo texto que não gravou vai com a mesma chave: se o primeiro pedido chegar atrasado, entra um só.
    const envio: Envio = caixa.envio?.texto === texto && caixa.envio.cita === cita ? { ...caixa.envio, bruto: caixa.texto } : { chave: this.meios.nomeNovo(), texto, bruto: caixa.texto, cita, depoisDe: lidas.at(-1)?.em ?? null };
    this.porCaixa(onde, { envio, indo: true, aviso: null });
    await Promise.race([this.guarda.despejar().catch(() => {}), this.meios.esperar(ESPERAR_A_COPIA_MS)]);
    if (this.volta !== volta) return;
    const r = await this.pedir("POST", rotaDeEscrever(aberta), { text: texto, clientKey: envio.chave, ...(fio ? { parentId: fio } : {}), ...(cita ? { citaId: cita } : {}) });
    // A pessoa saiu no meio: a dúvida está no disco e se resolve quando ela voltar.
    if (this.volta !== volta) return;
    // Uma leitura que saiu antes de a mensagem entrar não a traz: ela não vale mais.
    if (incerto(r) || r.tipo === "ok") this.novaVez(aberta);
    if (incerto(r)) return this.porCaixa(onde, { indo: false, duvida: true, aviso: { tom: "duvida", texto: DUVIDA } });
    if (r.tipo !== "ok") return this.porCaixa(onde, { indo: false, aviso: { tom: "erro", texto: porQueNao(r) } });
    this.porCaixa(onde, { indo: false, ...this.semOEnviado(onde, envio, null) });
    const nova = lerMensagem(dados(r.corpo));
    if (nova) this.entrou(aberta, fio, nova);
    // Quem escreve já leu até ali, também para a API; as que chegaram no meio aparecem agora.
    await Promise.all([this.estado.aberta === aberta ? this.ler() : undefined, this.lerLista(true)]);
  }

  /**
   * A mensagem gravou: sai da caixa o começo que já foi, e fica o que a pessoa escreveu a mais. Se ela
   * mudou o que tinha mandado, nada se adivinha: fica tudo, com o aviso de que a mensagem já foi.
   */
  private semOEnviado(onde: string, e: Envio, aviso: Caixa["aviso"]): Partial<Caixa> {
    const c = this.caixa(onde);
    const foi = { envio: null, duvida: false };
    const mandado = e.bruto.trimEnd();
    const sobra = !c.texto.trim() || comoGrava(c.texto) === e.texto ? "" : c.texto.startsWith(mandado) ? c.texto.slice(mandado.length).trimStart() : null;
    if (sobra === null) return { ...foi, aviso: { tom: "alerta", texto: JA_FOI } };
    return { ...foi, texto: sobra, ...((c.cita?.id ?? null) === e.cita ? { cita: null } : {}), aviso };
  }

  private entrou(conversa: string, fio: string | null, m: Mensagem) {
    const f = fio ? this.estado.fios[fio] : undefined;
    const p = this.estado.paginas[conversa];
    if (fio && f?.valor) this.mudar({ fios: { ...this.estado.fios, [fio]: { ...f, valor: { ...f.valor, respostas: comEsta(f.valor.respostas, m) } } } });
    else if (!fio && p?.valor) this.mudar({ paginas: { ...this.estado.paginas, [conversa]: { ...p, valor: { ...p.valor, mensagens: comEsta(p.valor.mensagens, m) } } } });
  }

  private emDuvida(conversa: string): string[] {
    return Object.entries(this.estado.caixas).flatMap(([onde, c]) => (c.duvida && !c.indo && (onde === conversa || onde.startsWith(`${conversa}/`)) ? [onde] : []));
  }

  /** Procura, no que entrou depois, a mensagem que não se sabe se gravou. Sem leitura, a dúvida continua. */
  private async resolver(conversa: string, onde: string): Promise<void> {
    const { volta, eu } = this;
    const { envio } = this.caixa(onde);
    if (!envio || !eu) return;
    const fio = onde === conversa ? null : onde.slice(conversa.length + 1);
    const achou = (l: Mensagem[]) => l.some((m) => m.dePessoa && m.autorId === eu.id && comoGrava(m.texto) === envio.texto && (m.cita?.id ?? null) === envio.cita && (!envio.depoisDe || m.em > envio.depoisDe));
    let resposta: boolean | null = null;
    let desde = envio.depoisDe;
    for (let n = 0; n < PAGINAS_DA_DUVIDA && resposta === null; n++) {
      const r = await this.pedir("GET", fio ? rotaDoFio(fio) : rotaDasMensagens(conversa, { limite: MAIOR_PAGINA, ...(desde ? { desde } : {}) }));
      if (this.volta !== volta || r.tipo !== "ok") return;
      const f = fio ? lerFio(dados(r.corpo)) : null;
      const p = fio ? null : lerPagina(dados(r.corpo));
      const lidas = f?.respostas ?? p?.mensagens;
      if (!lidas) return;
      if (achou(lidas)) resposta = true;
      else if (fio ? lidas.length < RESPOSTAS_POR_FIO : !p!.anteriores) resposta = false;
      else if (fio || !desde || !lidas.length) break;
      else desde = lidas.at(-1)!.em;
    }
    if (this.caixa(onde).envio?.chave !== envio.chave || !this.caixa(onde).duvida) return;
    if (resposta) this.porCaixa(onde, this.semOEnviado(onde, envio, { tom: "ok", texto: GRAVOU }));
    else this.porCaixa(onde, { duvida: false, aviso: { tom: "erro", texto: resposta === false ? NAO_GRAVOU : NAO_ACHOU } });
  }

  // ───────── lida ─────────

  private lidoAte(conversa: string): string | null {
    const daqui = this.marcadas.get(conversa)?.ate ?? null;
    const daApi = this.conversa(conversa)?.lidoAte ?? null;
    return daqui && (!daApi || daqui > daApi) ? daqui : daApi;
  }

  /** A pessoa está vendo o fim do que está aberto, com a janela na frente. */
  vista(sim: boolean): Promise<void> {
    this.aVista = sim;
    return this.marcar();
  }

  /** Marca até a última mensagem que está na tela, nunca até agora: a que chegou depois continua nova. */
  private async marcar(): Promise<void> {
    const { aberta, fio, paginas, fios, lista } = this.estado;
    if (!this.aVista || !aberta || !lista.valor || this.marcando.has(aberta)) return;
    // Para fora da empresa não sai nada, nem o "visto".
    const c = this.conversa(aberta);
    if (!c || !daEmpresa(c)) return;
    const pagina = paginas[aberta];
    if (pagina?.estado !== "ok" || !pagina.valor) return;
    const lido = this.lidoAte(aberta);
    let ate = this.doFio.get(aberta) ?? null;
    if (fio) {
      const resposta = fios[fio]?.estado === "ok" ? fios[fio].valor?.respostas.at(-1)?.em : undefined;
      if (!resposta) return;
      if (!ate || resposta > ate) this.doFio.set(aberta, (ate = resposta));
      // O fio cobre a conversa: o que chegou nela não foi visto, e a marca é uma só. Espera a pessoa voltar.
      const fim = ate;
      if (pagina.valor.mensagens.some((m) => m.autorId !== this.eu?.id && (!lido || m.em > lido) && m.em <= fim)) return;
    } else {
      const ultima = pagina.valor.mensagens.at(-1)?.em;
      if (ultima && (!ate || ultima > ate)) ate = ultima;
    }
    if (!ate || (lido && ate <= lido)) return;
    const { volta } = this;
    this.marcando.add(aberta);
    const r = await this.pedir("POST", rotaDeLida(aberta), { ate });
    if (this.volta !== volta) return;
    this.marcando.delete(aberta);
    // Não marcou: a próxima leitura da conversa tenta de novo.
    if (r.tipo !== "ok") return;
    this.marcadas.set(aberta, { ate, lista: this.vezDaLista });
    await this.lerLista(true);
  }
}

export type { Cita };
