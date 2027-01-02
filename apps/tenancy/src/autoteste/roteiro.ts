// O autoteste de geometria da 0.1, levado da sonda ao app: todas as telas e
// estados com a mão de ensaio, medindo que nada sai do lugar ao trocar de
// página, de estado, de sessão e ao receber foco. Roda no CI com `--autoteste`
// (WebKitGTK sem tela) e imprime o JSON; no jsdom roda para provar o roteiro.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { comparar, esperarQuadros, retratar, rolagemHorizontal, type ResultadoDaAcao } from "../../../sonda/src/medir";
import { App } from "../App";
import { Bancada, type EstadoDaSessao } from "../bancada/bancada";
import { bancoNaMemoria } from "../bancada/banco";
import type { CriarTerminal } from "../bancada/terminal";
import { prepararLetras } from "../cara/letras";
import { ABAS, type Aba } from "../casca/Ajustes";
import { EstadoDaTela, ESTADOS_DA_TELA } from "../casca/estado";
import { preferenciasNaMemoria, type Escolhas, type Tema } from "../casca/preferencias";
import { Atualizacao, type Conferida, type MaoDaAtualizacao } from "@novasce/atualizar";
import { Conta, type Pedido, type Resposta } from "@novasce/tenancy";
import { filaDeEnsaio, maoDeEnsaio, novoQuadroDeEnsaio, quadroComRespostas, repoNovo, servidorDeEnsaio, telaDeEnsaio } from "../mao/ensaio";
import { feitosDeEnsaio } from "../mao/feitos-de-ensaio";
import { registrosDeEnsaio } from "../mao/registros-de-ensaio";

/** O desenho da janela: o de hoje ou o novo, que é só claro. O roteiro inteiro corre nos dois. */
export type Cara = "hoje" | "nova";

export function roteiroDoAutoteste() {
  return {
    janelas: [
      { largura: 1024, altura: 728 },
      { largura: 1264, altura: 728 },
    ],
    escalas: [1, 1.25],
    temas: ["claro", "escuro"] as Tema[],
    caras: ["hoje", "nova"] as Cara[],
    paginas: ["agora", "quadro", "mensagens", "notas", "agentes", "conta", "ajustes", "bancada", "nova-sessao", "para-continuar", "envios", "fora-da-main", "relatorio"],
    estados: ["abrindo", "trabalhando", "livre", "pediu-permissao", "terminou", "parada", "sem-resposta", "encerrada"] as EstadoDaSessao[],
    estadosDaTela: [...ESTADOS_DA_TELA],
    sessoesNaLista: 300,
    linhasNoTerminal: 10_000,
  };
}

export interface SaidaDoAutoteste extends MedidaDeUmaCara {
  /** O mesmo roteiro com a cara nova ligada. */
  caraNova: MedidaDeUmaCara;
}

interface MedidaDeUmaCara {
  mao: string;
  cara: Cara;
  tema: Tema;
  janela: { largura: number; altura: number };
  escala: number;
  navegador: string;
  maiorDeslocamento: number;
  rolagemHorizontal: boolean;
  acoes: ResultadoDaAcao[];
  lista300: { linhasDesenhadas: number; larguraDaLateral: number; paginaRolou: boolean };
  terminal10k: { linhas: number; ms: number };
  hora: string;
}

interface Opcoes {
  criarTerminal: CriarTerminal;
  esperar?: () => Promise<void>;
  tema: Tema;
}

type OpcoesDeUmaCara = Opcoes & { cara: Cara };

function botao(raiz: ParentNode, nome: string): HTMLButtonElement | null {
  return (
    Array.from(raiz.querySelectorAll<HTMLButtonElement>("button")).find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() === nome) ?? null
  );
}

/** Com a cara nova, o que se mede nos Ajustes precisa da aba aberta: escondido, tudo mede zero. */
function abrirAba(raiz: ParentNode, aba: Aba): void {
  flushSync(() => raiz.querySelector<HTMLElement>(`#aba-${aba}`)?.click());
}

async function montarApp(bancada: Bancada, o: OpcoesDeUmaCara, conta?: Conta, atualizacao?: Atualizacao, escolhas: Partial<Escolhas> = {}) {
  const raiz = document.createElement("div");
  raiz.className = "autoteste-raiz";
  document.body.appendChild(raiz);
  const root = createRoot(raiz);
  flushSync(() =>
    root.render(
      createElement(App, {
        mao: bancada.mao,
        preferencias: preferenciasNaMemoria({ modoAvancado: true, tema: o.tema, caraNova: o.cara === "nova", ...escolhas }),
        bancada,
        conta,
        atualizacao,
        criarTerminal: o.criarTerminal,
        semRelogio: true,
        // Cada tela de ensaio começa sem nenhum cartão ligado a sessão.
        guardaDosElos: { ler: () => null, gravar: () => {} },
      }),
    ),
  );
  return {
    raiz,
    desmontar: () => {
      root.unmount();
      raiz.remove();
    },
  };
}

export async function rodarAutoteste(o: Opcoes): Promise<SaidaDoAutoteste> {
  const hoje = await rodarNumaCara({ ...o, cara: "hoje" });
  await prepararLetras();
  return { ...hoje, caraNova: await rodarNumaCara({ ...o, cara: "nova" }) };
}

async function rodarNumaCara(o: OpcoesDeUmaCara): Promise<MedidaDeUmaCara> {
  const esperar = o.esperar ?? esperarQuadros;
  const r = roteiroDoAutoteste();
  const acoes: ResultadoDaAcao[] = [];
  const medir = async (escopo: () => ParentNode, nome: string, fazer: () => void | Promise<void>) => {
    const antes = retratar(escopo());
    await fazer();
    await esperar();
    acoes.push({ nome, ...comparar(antes, retratar(escopo())) });
  };

  // 1. A casca, as páginas e o foco, com três sessões de exemplo.
  const mao = maoDeEnsaio();
  const bancada = new Bancada(mao, () => Date.parse("2026-10-28T12:00:00-03:00"), undefined, async () => {});
  // As sessões abrem antes de o App ligar isto: é ele que diz qual é a cara.
  bancada.anotar = o.cara === "nova";
  const claude = await bancada.abrir({ programa: "claude", pasta: "/home/lia/Brain", nome: "Peça A" });
  const codex = await bancada.abrir({ programa: "codex", pasta: "/home/lia/Brain/repos/atelie-api", nome: "Peça B" });
  await bancada.abrir({ programa: "shell", pasta: "/home/lia/Brain/repos/atelie-site", nome: "Terminal" });
  const app = await montarApp(bancada, o);
  await esperar();
  const lateral = () => app.raiz.querySelector("[data-regiao=lateral]") ?? app.raiz;
  const conteudo = () => app.raiz.querySelector(".conteudo") ?? app.raiz;
  const rotulos: Record<string, string> = {
    agora: "Agora",
    quadro: "Quadro",
    mensagens: "Mensagens",
    notas: "Notas",
    agentes: "Agentes",
    conta: "Lia Pereira",
    ajustes: "Ajustes",
    bancada: "Sessões",
    "nova-sessao": "Nova sessão",
    "para-continuar": "Para continuar",
    envios: "Envios",
    "fora-da-main": "Trabalho fora da main",
    relatorio: "Relatório",
  };
  for (const p of r.paginas) await medir(lateral, `pagina: ${p}`, () => flushSync(() => botao(app.raiz, rotulos[p])?.click()));
  for (const nome of ["Agora", "Quadro", "Mensagens", "Notas", "Agentes", "Sessões", "Ajustes", "Para continuar", "Envios", "Trabalho fora da main", "Relatório", "Nova sessão"]) {
    await medir(lateral, `foco: ${nome}`, () => botao(app.raiz, nome)?.focus());
  }

  if (o.cara === "nova") {
    // A ajuda entra por cima: a página atrás dela não se mexe. E as abas dos Ajustes ficam onde estão.
    const apertar = (nome: string) => () => {
      const b = botao(app.raiz, nome);
      if (!b) throw new Error(`falta o botão ${nome}`);
      flushSync(() => b.click());
    };
    for (const p of ["quadro", "ajustes"]) {
      apertar(rotulos[p])();
      await esperar();
      await medir(() => app.raiz, `ajuda: ${p}: abrir`, apertar("Ajuda desta tela"));
      if (!app.raiz.querySelector(".cn-folha-da-ajuda")) throw new Error("a ajuda não abriu");
      await medir(() => app.raiz, `ajuda: ${p}: fechar`, apertar("Fechar a ajuda"));
    }
    const asAbas = () => app.raiz.querySelector(".aj-abas")!;
    for (const a of ABAS.slice(1)) {
      await medir(asAbas, `ajustes: aba ${a.rotulo}`, () => flushSync(() => app.raiz.querySelector<HTMLElement>(`#aba-${a.id}`)!.click()));
      if (!app.raiz.querySelector(`[data-aba=${a.id}]:not([hidden])`)) throw new Error(`a aba ${a.rotulo} não abriu`);
    }
  }

  // A folha com a sugestão de quem responde: o texto muda, as caixas não.
  if (o.cara === "nova") {
    const apertar = (nome: string) => () => {
      const b = botao(app.raiz, nome);
      if (!b) throw new Error(`falta o botão ${nome}`);
      flushSync(() => b.click());
    };
    apertar("Ajustes")();
    abrirAba(app.raiz, "sua-ia");
    await esperar();
    const naAba = () => app.raiz.querySelector("[data-aba=sua-ia]")!;
    await medir(naAba, "quem responde: ligar", apertar("A IA escolhe quem responde"));
    await medir(naAba, "quem responde: marcar um assunto", apertar("Mensagem para cliente"));
    apertar("Nova sessão")();
    await esperar();
    const sugestao = () => app.raiz.querySelector("[data-regiao=sugestao-quem]")?.textContent ?? "";
    const escrever = (texto: string, diz: string) => async () => {
      const campo = app.raiz.querySelector<HTMLTextAreaElement>("textarea[aria-label=pedido]")!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, texto);
      flushSync(() => void campo.dispatchEvent(new Event("input", { bubbles: true })));
      // As CLIs e os registros de ensaio respondem em promessas.
      for (let i = 0; i < 100 && !sugestao().includes(diz); i++) await new Promise((f) => setTimeout(f, 10));
      if (!sugestao().includes(diz)) throw new Error(`a sugestão não chegou a: ${diz}`);
    };
    await medir(conteudo, "quem responde: um pedido pequeno", escrever("Troca a cor do botão", "mais leve"));
    await medir(conteudo, "quem responde: um pedido longo", escrever("Conta a história da oficina. ".repeat(60), "mais forte"));
    await medir(conteudo, "quem responde: um assunto marcado", escrever("Troca o nome no contrato", "Você marcou Contratos"));
    await medir(conteudo, "quem responde: usar a sugestão", apertar("Usar a sugestão"));
    await medir(conteudo, "quem responde: a pessoa troca", apertar("ChatGPT"));
    // Na janela estreita o botão está abaixo da dobra: o foco rolaria a página até ele, como em qualquer campo.
    botao(app.raiz, "Usar a sugestão")?.scrollIntoView?.({ block: "nearest" });
    await esperar();
    await medir(conteudo, "quem responde: foco no botão", () => botao(app.raiz, "Usar a sugestão")?.focus());
    await medir(conteudo, "quem responde: sem pedido", escrever("", "Escreva o pedido"));
    apertar("Ajustes")();
    abrirAba(app.raiz, "sua-ia");
    apertar("A IA escolhe quem responde")();
    await esperar();
  }

  // A folha: trocar de IA troca os campos na mesma área reservada.
  flushSync(() => botao(app.raiz, "Nova sessão")?.click());
  await esperar();
  for (const ia of ["Claude", "ChatGPT", "Gemini", "comando…", "shell"]) await medir(conteudo, `ia: ${ia}`, () => flushSync(() => botao(app.raiz, ia)?.click()));

  // 2. A Bancada: cada estado da sessão da frente e a troca de sessão.
  flushSync(() => botao(app.raiz, "Sessões")?.click());
  await esperar();
  for (const e of r.estados) await medir(conteudo, `estado: ${e}`, () => flushSync(() => bancada.mudarEstado(claude.id, e)));
  if (o.cara === "nova") {
    // Dentro da sessão: o rodapé diz o jeito, as falas entram por cima do terminal e a folha por cima de tudo.
    const terminal = claude.terminal!.id;
    const aTela = (nome: string) => () => mao.ensaio.mostrar(terminal, telaDeEnsaio(`${nome}.txt`));
    const naSessao = async (nome: string, sinal: string, fazer: () => void | Promise<void>) => {
      await medir(conteudo, `dentro da sessão: ${nome}`, async () => {
        await fazer();
        for (let i = 0; i < 100 && !app.raiz.querySelector(sinal); i++) {
          await new Promise((f) => setTimeout(f, 10));
          flushSync(() => window.dispatchEvent(new CustomEvent("tenancy:ler")));
        }
      });
      if (!app.raiz.querySelector(sinal)) throw new Error(`a sessão não chegou a: ${nome}`);
    };
    const apertar = (nome: string) => () => {
      const b = botao(app.raiz, nome);
      if (!b) throw new Error(`a sessão não tem o botão ${nome}`);
      flushSync(() => b.click());
    };
    // A tela com que a CLI abriu chega antes das de baixo.
    await naSessao("a CLI abriu", "[data-jeito=auto]", () => {});
    await naSessao("pergunta antes", "[data-jeito=antes]", aTela("CP-TEL-12-a"));
    await naSessao("só planeja", "[data-jeito=so-planeja]", aTela("CP-TEL-12-c"));
    await naSessao("segue sozinha", "[data-jeito=segue]", aTela("CP-TEL-11-a"));
    for (const nome of ["Pergunta antes", "Ver só as falas", "Desta sessão"]) await naSessao(`foco: ${nome}`, ".jeito", () => botao(app.raiz, nome)?.focus());
    await naSessao("só as falas", "[data-trecho=etapas]", apertar("Ver só as falas"));
    await naSessao("um pedido chega nas falas", "[data-trecho=pedido]", aTela("CP-TEL-11-c"));
    await naSessao("o pedido sai", "[data-trecho=rodape]", aTela("CP-TEL-11-a"));
    await naSessao("voltar ao terminal", ".paineis:not([data-falas])", apertar("Voltar ao terminal"));
    mao.ensaio.arquivos.gravar("/home/lia/Brain/envios/a-enviar/2026-10-28 Ana Luz - a prova/mensagem.txt", "Oi!\n");
    await naSessao("a folha Desta sessão", ".folha-da-sessao", apertar("Desta sessão"));
    await naSessao("o número chega", ".grupo-da-folha", () => {});
    await naSessao("fechar a folha", ".bancada:not(:has(.folha-da-sessao))", apertar("Fechar"));
  }
  await medir(conteudo, "troca de sessão", () => {
    const linha = app.raiz.querySelector<HTMLElement>(`[data-sessao="${codex.id}"]`);
    flushSync(() => linha?.click());
  });
  for (const nome of ["Renomear a sessão", "Dividir o painel", "Fechar a sessão"]) await medir(conteudo, `foco: ${nome}`, () => botao(app.raiz, nome)?.focus());
  const janela = { largura: innerWidth, altura: innerHeight };
  const horizontal = rolagemHorizontal(document);
  app.desmontar();

  // 3. A tela de entrar: cada estado ocupa o mesmo lugar, e a faixa da sessão vencida entra por cima.
  const semConta = maoDeEnsaio({ semConta: true });
  const conta = new Conta(semConta.conta);
  const daEntrada = await montarApp(new Bancada(semConta, () => Date.parse("2026-10-28T12:00:00-03:00"), undefined, async () => {}), o, conta);
  await conta.abrir();
  await esperar();
  const entrada = () => daEntrada.raiz.querySelector(".conteudo") ?? daEntrada.raiz;
  if (!entrada().querySelector("[data-regiao=campo-senha]")) throw new Error("a tela de entrar não abriu");
  let responder: (r: Resposta) => void = () => {};
  semConta.ensaio.conta.responder = () => new Promise<Resposta>((r) => (responder = r));
  let tentativa: Promise<void> = Promise.resolve();
  const tentar = () => void (tentativa = conta.entrar("lia@exemplo.invalid", "senha de ensaio"));
  const ouvir = async (r: Resposta) => {
    responder(r);
    await tentativa;
  };
  await medir(entrada, "entrar: falta o campo", () => conta.entrar("", ""));
  await medir(entrada, "entrar: entrando", tentar);
  await medir(entrada, "entrar: senha errada", () => ouvir({ status: 401, corpo: "{}" }));
  tentar();
  await medir(entrada, "entrar: sem rede", () => ouvir({ falhaDeRede: "ensaio" }));
  tentar();
  await medir(entrada, "entrar: recado de duas linhas", () => ouvir({ status: 423, corpo: JSON.stringify({ message: "Muitas tentativas seguidas com este e-mail. ".repeat(4) }) }));
  daEntrada.desmontar();

  // A sessão que vence com o app aberto: a faixa entra por cima, e a tela de entrar é a mesma.
  const comConta = maoDeEnsaio();
  const outra = new Conta(comConta.conta);
  const vencida = await montarApp(new Bancada(comConta, () => Date.parse("2026-10-28T12:00:00-03:00"), undefined, async () => {}), o, outra);
  await outra.abrir();
  await esperar();
  comConta.ensaio.conta.responder = () => ({ status: 401, corpo: "{}" });
  await medir(() => vencida.raiz, "sessão vencida: a faixa", () => outra.atualizar());
  const aFaixa = vencida.raiz.querySelector("[data-regiao=sessao-vencida]");
  if (!aFaixa) throw new Error("a faixa da sessão vencida não apareceu");
  flushSync(() => botao(vencida.raiz, "Entrar de novo")?.click());
  await esperar();
  await medir(() => vencida.raiz, "sessão vencida: senha errada", () => outra.entrar("lia@exemplo.invalid", "senha de ensaio"));
  vencida.desmontar();

  // 4. O Agora e o Quadro. O Agora: de carregando a cheio, sem rede e de volta; os estados sem lista; Uma por vez e Fechar o dia.
  const as14 = Date.parse("2026-10-28T14:05:00-03:00");
  const doAgora = async (quadro = novoQuadroDeEnsaio(as14)) => {
    const m = maoDeEnsaio();
    const b = new Bancada(m, () => as14, undefined, async () => {});
    const daConta = new Conta(m.conta);
    let soltar = () => {};
    const espera = new Promise<void>((f) => (soltar = f));
    const servir = (p: Pedido): Resposta => servidorDeEnsaio(p, as14, quadro);
    let responde = servir;
    m.ensaio.conta.responder = async (p) => {
      if (!p.url.endsWith("/auth/me")) await espera;
      return responde(p);
    };
    const tela = await montarApp(b, o, daConta);
    await daConta.abrir();
    await esperar();
    const ler = async (r?: (p: Pedido) => Resposta) => {
      if (r) responde = r;
      window.dispatchEvent(new Event("online"));
      soltar();
      await assentar();
    };
    return { m, b, tela, ler, servir, daTela: () => tela.raiz.querySelector(".conteudo") ?? tela.raiz };
  };
  /** As respostas de ensaio chegam em promessas encadeadas: algumas voltas bastam. */
  const assentar = async () => {
    for (let i = 0; i < 5; i++) await new Promise((f) => setTimeout(f, 0));
  };
  const cheio = await doAgora();
  const noAgora = (nome: string, fazer: () => void | Promise<void>) => medir(cheio.daTela, `agora: ${nome}`, fazer);
  const clicar = (nome: string) => async () => {
    const b = botao(cheio.tela.raiz, nome);
    if (!b) throw new Error(`o Agora não tem o botão ${nome}`);
    flushSync(() => b.click());
    await assentar();
  };
  const trabalhando = await cheio.b.abrir({ programa: "claude", pasta: "/home/lia/Brain", nome: "Peça A" });
  await esperar();
  await noAgora("a lista chega", () => cheio.ler());
  if (!cheio.daTela().querySelector("[data-item=review-LOJA]")) throw new Error("a lista do Agora não chegou");
  await noAgora("uma sessão pergunta", () => flushSync(() => cheio.b.mudarEstado(trabalhando.id, "pediu-permissao")));
  await noAgora("sem rede, com o que já leu", () => cheio.ler(() => ({ falhaDeRede: "ensaio" })));
  await noAgora("a rede volta", () => cheio.ler((p) => servidorDeEnsaio(p, as14)));
  await noAgora("foco: Fechar o dia", () => botao(cheio.tela.raiz, "Fechar o dia")?.focus());
  if (o.cara === "nova") {
    await noAgora("uma sessão termina", () => flushSync(() => cheio.b.mudarEstado(trabalhando.id, "terminou")));
    // Pedir a lista inteira é a pessoa que faz a página crescer: o que está acima e ela mesma não andam.
    const acima = () => cheio.daTela().querySelector(".cn-topo")!.parentElement!;
    const partes = () => ["topo", "aviso", "dia", "fios", "espera"].map((x) => acima().querySelector(`[data-regiao=agora-${x}]`)!.getBoundingClientRect());
    const antes = partes();
    await clicar("Ver mais 1")();
    await esperar();
    const mexeu = partes().map((d, i) => Math.max(Math.abs(d.x - antes[i].x), Math.abs(d.y - antes[i].y), Math.abs(d.width - antes[i].width), Math.abs(d.height - antes[i].height)));
    acoes.push({ nome: "agora: a lista inteira", maior: Math.max(...mexeu), mexeram: mexeu.some((x) => x > 0) ? ["o alto do Agora"] : [], rolagemMudou: false });
    await clicar("Ver menos")();
    await esperar();
    await noAgora("uma sessão trabalha", () => flushSync(() => cheio.b.mudarEstado(trabalhando.id, "trabalhando")));
    await noAgora("uma sessão volta a perguntar", () => flushSync(() => cheio.b.mudarEstado(trabalhando.id, "pediu-permissao")));
  }
  await clicar("Uma por vez")();
  await esperar();
  for (const nome of ["Deixar para depois", "Abrir a Semana", "Continuar", "Descartar de hoje", "Deixar para depois"]) await noAgora(`uma por vez: ${nome}`, clicar(nome));
  await clicar("Sair")();
  await clicar("Fechar o dia")();
  await esperar();
  await noAgora("fechar o dia: o plano", assentar);
  cheio.tela.desmontar();

  // Responder com um toque, só na cara nova: cada passo troca os botões e a frase dentro do lugar guardado. Quem confirma
  // tira o item da lista, e aí é a lista que encolhe: o que está acima dela não anda.
  if (o.cara === "nova") {
    const responde = await doAgora(quadroComRespostas(as14));
    await responde.ler();
    // Além das regiões, cada linha da lista, os textos dela e o lugar dos botões.
    const lugares = () => Array.from(responde.daTela().querySelectorAll("[data-item], [data-cartao], [data-item] > span, [data-cartao] > span")).map((x) => x.getBoundingClientRect());
    const naLinha = async (nome: string, fazer: () => void | Promise<void>) => {
      const antes = lugares();
      await medir(responde.daTela, `agora, responder: ${nome}`, fazer);
      const depois = lugares();
      const andou = depois.length === antes.length ? Math.max(...depois.map((d, i) => Math.max(Math.abs(d.x - antes[i].x), Math.abs(d.y - antes[i].y), Math.abs(d.width - antes[i].width), Math.abs(d.height - antes[i].height)))) : Infinity;
      const medida = acoes[acoes.length - 1];
      if (andou > 0) acoes[acoes.length - 1] = { ...medida, maior: Math.max(medida.maior, andou === Infinity ? 9999 : andou), mexeram: [...medida.mexeram, "as linhas do Agora"] };
    };
    const tocarNo = (nome: string) => async () => {
      const b = Array.from(responde.tela.raiz.querySelectorAll<HTMLButtonElement>(".agora-respostas button")).find((x) => (x.getAttribute("aria-label") ?? "").startsWith(nome));
      if (!b) throw new Error(`o Agora não tem a resposta ${nome}`);
      flushSync(() => b.click());
      await assentar();
    };
    for (const nome of ["Aprovar: Folga", "Desfazer: Folga", "Recusar: Férias", "Desfazer: Férias", "Aceitar: ", "Desfazer: "]) await naLinha(nome, tocarNo(nome));
    const topo = () => Array.from(responde.daTela().querySelectorAll("[data-regiao=agora-topo], [data-regiao=agora-aviso], [data-regiao=agora-dia]")).map((x) => x.getBoundingClientRect());
    await tocarNo("Aprovar: Folga")();
    await esperar();
    const alto = topo();
    // Fechar o app manda na hora o que esperava: aqui, sem esperar os dez segundos.
    const semResposta = (p: Pedido): Resposta => (p.metodo === "PATCH" ? { falhaDeRede: "ensaio" } : responde.servir(p));
    await responde.ler(semResposta);
    await naLinha("a volta não chega", async () => {
      window.dispatchEvent(new Event("tenancy:sair"));
      for (let i = 0; i < 4; i++) await assentar();
    });
    if (!responde.daTela().querySelector(".agora-respostas[data-fase=duvida]")) throw new Error("a dúvida da resposta não apareceu");
    const depois = topo();
    const andou = Math.max(...depois.map((d, i) => Math.max(Math.abs(d.y - alto[i].y), Math.abs(d.height - alto[i].height), Math.abs(d.width - alto[i].width))));
    acoes.push({ nome: "agora, responder: o alto não anda", maior: andou, mexeram: andou > 0 ? ["o alto do Agora"] : [], rolagemMudou: false });
    await naLinha("ler de novo", tocarNo("Ler de novo: "));
    responde.tela.desmontar();
  }

  // Do cartão nasce a sessão, só na cara nova: a linha do cartão, a faixa por cima da sessão e a pergunta no Fechar o dia.
  if (o.cara === "nova") {
    const [backlog, fazendo] = ["O caderno abre na última página lida", "Cartaz da porta"];
    const meus = [
      { id: "m-1", title: backlog, status: "BACKLOG", sourceKey: null },
      { id: "m-2", title: fazendo, status: "FAZENDO", sourceKey: null },
      { id: "m-3", title: "Cobrar a fatura vencida", status: "BACKLOG", sourceKey: "invoice_overdue:1" },
    ].map((c) => ({ ...c, kind: "TAREFA", archived: false, dueAt: null, assigneeId: "p-lia", product: { line: { slug: "ATELIE" } } }));
    const doQuadro = novoQuadroDeEnsaio(as14);
    const doCartao = await doAgora((p, rota) => (p.metodo === "GET" && rota.startsWith("/tasks?assigneeId=") ? { status: 200, corpo: JSON.stringify({ data: meus, message: "ok" }) } : doQuadro(p, rota)));
    await doCartao.ler();
    await esperar();
    const lugares = () => Array.from(doCartao.daTela().querySelectorAll("[data-cartao], [data-cartao] > span, .cn-topo, .fecho h2, .fecho-botoes")).map((x) => x.getBoundingClientRect());
    const medirAs = async (nome: string, fazer: () => void | Promise<void>) => {
      const antes = lugares();
      await medir(doCartao.daTela, `do cartão: ${nome}`, fazer);
      const depois = lugares();
      const andou = depois.length === antes.length ? Math.max(0, ...depois.map((d, i) => Math.max(Math.abs(d.x - antes[i].x), Math.abs(d.y - antes[i].y), Math.abs(d.width - antes[i].width), Math.abs(d.height - antes[i].height)))) : 9999;
      const medida = acoes[acoes.length - 1];
      if (andou > 0) acoes[acoes.length - 1] = { ...medida, maior: Math.max(medida.maior, andou), mexeram: [...medida.mexeram, "as linhas dos cartões"] };
    };
    const tocar = (nome: string) => async () => {
      const b = Array.from(doCartao.tela.raiz.querySelectorAll<HTMLButtonElement>("button")).find((x) => (x.getAttribute("aria-label") ?? x.textContent ?? "").trim().startsWith(nome));
      if (!b) throw new Error(`falta o botão ${nome}`);
      flushSync(() => b.click());
      for (let i = 0; i < 3; i++) await assentar();
    };
    await tocar(`Começar: ${backlog}`)();
    await esperar();
    await medirAs("Desfazer, na sessão", tocar("Desfazer"));
    await tocar("Agora")();
    await esperar();
    await medirAs("Levar para Fazendo", tocar("Levar para Fazendo: "));
    await medirAs("Desfazer", tocar("Desfazer: "));
    await tocar(`Começar: ${fazendo}`)();
    await esperar();
    const sessao = doCartao.b.sessoes().find((x) => x.nome === fazendo);
    if (!sessao) throw new Error("a sessão do cartão não abriu");
    // Só há o que perguntar de uma sessão que recebeu o pedido.
    const recebeu = () => doCartao.m.ensaio.terminais().some((t) => t.pedidos.some((x) => x.includes(fazendo)));
    for (let i = 0; i < 200 && !recebeu(); i++) await new Promise((f) => setTimeout(f, 50));
    if (!recebeu()) throw new Error("o pedido do cartão não chegou à sessão");
    await doCartao.b.encerrar([sessao.id]);
    await assentar();
    await esperar();
    if (!doCartao.tela.raiz.querySelector("[data-regiao=cartao-da-sessao]")) throw new Error("a pergunta do fim não apareceu");
    await medirAs("Levar para Feito, na sessão", tocar("Levar para Feito"));
    await medirAs("Desfazer o Feito, na sessão", tocar("Desfazer"));
    await tocar("Agora")();
    await esperar();
    await medirAs("Levar para Feito", tocar("Levar para Feito: "));
    await medirAs("Desfazer o Feito", tocar("Desfazer: "));
    await tocar("Fechar o dia")();
    await esperar();
    await medirAs("Levar para Feito, no fecho", tocar("Levar para Feito: "));
    await medirAs("Desfazer, no fecho", tocar("Desfazer: "));
    await medirAs("Ainda não, no fecho", tocar("Ainda não: "));
    doCartao.tela.desmontar();
  }

  const vazio = await doAgora();
  const nada = (p: Pedido): Resposta => {
    const rota = p.url.split("/api/v1")[1].split("?")[0];
    const dados: Record<string, unknown> = { "/hoje/fecho": { dia: "2026-10-28", itens: [] }, "/tasks": [], "/tasks/review/blocos": { devolvidos: [] } };
    return rota in dados ? { status: 200, corpo: JSON.stringify({ data: dados[rota], message: "ok" }) } : servidorDeEnsaio(p, as14);
  };
  const so = (r: Resposta) => (p: Pedido): Resposta => (p.url.endsWith("/auth/me") ? servidorDeEnsaio(p, as14) : r);
  for (const [nome, r] of [
    ["vazio", nada],
    ["sem rede", so({ falhaDeRede: "ensaio" })],
    ["erro", so({ status: 500, corpo: "{}" })],
    ["sem permissão", so({ status: 403, corpo: "{}" })],
  ] as const) await medir(vazio.daTela, `agora sem lista: ${nome}`, () => vazio.ler(r));
  vazio.tela.desmontar();

  // O Quadro: a lista chega, cai e volta; filtro, página, Review e cada estado sem lista; o cartão aberto e as duas escritas.
  const noApp = (t: typeof cheio, nome: string) => async () => {
    const b = botao(t.tela.raiz, nome);
    if (!b) throw new Error(`o Quadro não tem o botão ${nome}`);
    flushSync(() => b.click());
    await assentar();
  };
  const quadro = await doAgora();
  await noApp(quadro, "Quadro")();
  await esperar();
  const noQuadro = (nome: string, fazer: () => void | Promise<void>) => medir(quadro.daTela, `quadro: ${nome}`, fazer);
  const caiu = (): Resposta => ({ falhaDeRede: "ensaio" });
  await noQuadro("a lista chega", () => quadro.ler());
  const linha = (id: string) => {
    const l = quadro.daTela().querySelector<HTMLElement>(`[data-cartao="${id}"]`);
    if (!l) throw new Error(`o Quadro não mostra o cartão ${id}`);
    return l;
  };
  await noQuadro("foco: uma linha", () => linha("q-3").focus({ preventScroll: true }));
  await noQuadro("sem rede, com o que já leu", () => quadro.ler(caiu));
  await noQuadro("a rede volta", () => quadro.ler(quadro.servir));
  await noQuadro("Próxima", noApp(quadro, "Próxima"));
  await noQuadro("Anterior", noApp(quadro, "Anterior"));
  const filtrar = (valor: string) => async () => {
    const s = quadro.daTela().querySelector<HTMLSelectElement>("[data-regiao=quadro-filtro-prazo]")!;
    s.value = valor;
    flushSync(() => s.dispatchEvent(new Event("change", { bubbles: true })));
    await assentar();
  };
  await noQuadro("um filtro", filtrar("atrasados"));
  await noQuadro("Limpar filtros", noApp(quadro, "Limpar filtros"));
  for (const nome of ["Review", "Cartões"]) {
    const partes = () => quadro.daTela().querySelector("[data-regiao=quadro-topo]") ?? quadro.daTela();
    await medir(partes, `quadro: ${nome}`, noApp(quadro, nome));
  }
  flushSync(() => linha("q-3").click());
  await assentar();
  await esperar();
  await noQuadro("cartão: sem rede", () => quadro.ler(caiu));
  await noQuadro("cartão: a rede volta", () => quadro.ler(quadro.servir));
  await noQuadro("cartão: mover", noApp(quadro, "Mover para Backlog"));
  await noQuadro("cartão: desfazer", noApp(quadro, "Desfazer"));
  await quadro.ler((p) => (p.metodo === "GET" ? quadro.servir(p) : caiu()));
  await esperar();
  await noQuadro("cartão: não sabe se gravou", noApp(quadro, "Mover para Backlog"));
  await noQuadro("cartão: Ler de novo", noApp(quadro, "Ler de novo"));
  await quadro.ler(quadro.servir);
  await esperar();
  const campo = quadro.daTela().querySelector("textarea")!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, "Já avisei o balcão.");
  await noQuadro("cartão: escrever", () => void flushSync(() => campo.dispatchEvent(new Event("input", { bubbles: true }))));
  await noQuadro("cartão: comentar", noApp(quadro, "Comentar"));
  if (campo.value !== "") throw new Error("o comentário de ensaio não gravou");
  quadro.tela.desmontar();

  const semCartoes = await doAgora();
  await noApp(semCartoes, "Quadro")();
  await esperar();
  const listaVazia = (p: Pedido): Resposta => (/\/tasks\?/.test(p.url) ? { status: 200, corpo: JSON.stringify({ data: [], total: 0, page: 1, pageSize: 50, message: "ok" }) } : servidorDeEnsaio(p, as14));
  for (const [nome, r] of [
    ["sem rede", so({ falhaDeRede: "ensaio" })],
    ["erro", so({ status: 500, corpo: "{}" })],
    ["vazio", listaVazia],
    ["sem permissão", so({ status: 403, corpo: "{}" })],
  ] as const) await medir(semCartoes.daTela, `quadro sem lista: ${nome}`, () => semCartoes.ler(r));
  semCartoes.tela.desmontar();

  // As Mensagens: a lista chega, cai e volta; a conversa, o fio, citar, escrever, a dúvida e cada estado sem lista.
  const falas = await doAgora();
  await noApp(falas, "Mensagens")();
  await esperar();
  const nasMensagens = (nome: string, fazer: () => void | Promise<void>) => medir(falas.daTela, `mensagens: ${nome}`, fazer);
  /** As partes fixas: a conversa que se abre traz outras linhas, que não estavam lá. */
  const naMoldura = (nome: string, fazer: () => void | Promise<void>) => medir(() => falas.daTela().querySelector("[data-regiao=msg-lado]")!, `mensagens: ${nome}`, fazer);
  const aConversa = (id: string) => async () => {
    const c = falas.daTela().querySelector<HTMLElement>(`[data-conversa="${id}"]`);
    if (!c) throw new Error(`as Mensagens não mostram a conversa ${id}`);
    flushSync(() => c.click());
    await assentar();
  };
  await nasMensagens("a lista chega", () => falas.ler());
  await naMoldura("abrir uma conversa", aConversa("cv-atelie"));
  if (!falas.daTela().querySelector("[data-mensagem]")) throw new Error("a conversa de ensaio não chegou");
  await naMoldura("outra conversa", aConversa("cv-ana"));
  await nasMensagens("sem rede, com o que já leu", () => falas.ler(caiu));
  await nasMensagens("a rede volta", () => falas.ler(falas.servir));
  await nasMensagens("foco: a conversa", () => falas.daTela().querySelector<HTMLElement>("[data-regiao=msg-rolo]")!.focus({ preventScroll: true }));
  const escreverNaCaixa = (texto: string) => () => {
    const t = falas.daTela().querySelector("textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(t, texto);
    flushSync(() => t.dispatchEvent(new Event("input", { bubbles: true })));
  };
  await nasMensagens("responder", noApp(falas, "Responder"));
  await nasMensagens("escrever", escreverNaCaixa("Combinado. <Amanhã> eu passo aí."));
  await falas.ler((p) => (p.metodo === "GET" ? falas.servir(p) : caiu()));
  await esperar();
  await nasMensagens("não sabe se gravou", noApp(falas, "Enviar"));
  await nasMensagens("Ler de novo", noApp(falas, "Ler de novo"));
  await falas.ler(falas.servir);
  await esperar();
  await naMoldura("enviar", noApp(falas, "Enviar"));
  if (falas.daTela().querySelector("textarea")!.value !== "") throw new Error("a mensagem de ensaio não gravou");
  await naMoldura("abrir o fio", noApp(falas, "Abrir o fio"));
  await naMoldura("voltar do fio", noApp(falas, "Voltar"));
  await naMoldura("de fora da empresa", aConversa("cv-padaria"));
  if (o.cara === "nova") {
    // Os Envios são uma aba da mesma página: a frase, as abas e o fio ficam onde estavam, e a conversa espera.
    const aba = (id: string, chegou: string) => async () => {
      flushSync(() => falas.daTela().querySelector<HTMLElement>(`[data-regiao=aba-${id}]`)!.click());
      await assentar();
      if (!falas.daTela().querySelector(chegou)) throw new Error(`a aba ${id} não abriu`);
    };
    const noAlto = (nome: string, fazer: () => Promise<void>) => medir(() => falas.daTela().querySelector(".cn-pagina")!.querySelector(".cn-cabeca")!, `mensagens: ${nome}`, fazer);
    await noAlto("a aba Envios", aba("envios", "[data-pagina=envios] [data-regiao=corpo-da-fila]"));
    await noAlto("de volta às Conversas", aba("mensagens", "[data-aberta=cv-padaria]"));
  }
  falas.tela.desmontar();

  const semFalas = await doAgora();
  await noApp(semFalas, "Mensagens")();
  await esperar();
  const nenhuma = (p: Pedido): Resposta => (p.url.endsWith("/conversas") ? { status: 200, corpo: JSON.stringify({ data: { conversas: [], menu: 0 } }) } : servidorDeEnsaio(p, as14));
  for (const [nome, r] of [
    ["sem rede", so({ falhaDeRede: "ensaio" })],
    ["erro", so({ status: 500, corpo: "{}" })],
    ["vazio", nenhuma],
    ["sem permissão", so({ status: 403, corpo: "{}" })],
  ] as const) await medir(semFalas.daTela, `mensagens sem lista: ${nome}`, () => semFalas.ler(r));
  semFalas.tela.desmontar();

  // A versão nova, nos dois sistemas: cada ponto cabe no mesmo lugar dos Ajustes, e a faixa entra por cima.
  for (const modo of ["ao-lado", "ao-fechar"] as const) {
    const m = maoDeEnsaio();
    m.ensaio.atualizacao.modo = modo;
    const nova: Conferida = { versao: "0.3.0", pronta: false };
    let andar: (parte: number | null) => void = () => {};
    let acabar: (r: Awaited<ReturnType<MaoDaAtualizacao["baixar"]>>) => void = () => {};
    m.ensaio.atualizacao.baixar = (andou) => ((andar = andou), new Promise((f) => (acabar = f)));
    const b = new Bancada(m, () => as14, undefined, async () => {});
    await b.abrir({ programa: "claude", pasta: "/home/lia/Brain", nome: "Peça A" });
    const daConta = new Conta(m.conta);
    const a = new Atualizacao(m.atualizacao, () => as14);
    const tela = await montarApp(b, o, daConta, a);
    await daConta.abrir();
    flushSync(() => botao(tela.raiz, "Ajustes")?.click());
    abrirAba(tela.raiz, "conta");
    await assentar();
    await esperar();
    const naVersao = (nome: string, fazer: () => void | Promise<void>) =>
      medir(() => tela.raiz, `versão ${modo}: ${nome}`, async () => {
        await fazer();
        await assentar();
      });
    const canal = (r: Conferida) => () => {
      m.ensaio.atualizacao.conferir = () => r;
      return a.conferir(true);
    };
    await naVersao("sem rede", canal({ falha: "sem-rede" }));
    await naVersao("em dia", canal({ nada: true }));
    await naVersao("há uma nova", () => void canal(nova)());
    if (modo === "ao-lado") await naVersao("a pessoa manda baixar", () => void a.baixar());
    await naVersao("baixando", () => andar(0.43));
    await naVersao("origem recusada", () => acabar({ falha: "origem" }));
    await naVersao("de novo", () => void a.baixar());
    // A faixa aparece e muda: o que se mede é o que está atrás dela.
    const faixa = () => tela.raiz.querySelector("[data-regiao=atualizar]");
    if (!faixa()) throw new Error("a faixa da versão não apareceu");
    await medir(() => tela.raiz.querySelector(".conteudo") ?? tela.raiz, `versão ${modo}: pronta`, async () => {
      acabar({ ok: true });
      await assentar();
    });
    if (!faixa()?.textContent?.includes("Peça A")) throw new Error("a faixa da versão não diz o que está aberto");
    flushSync(() => botao(tela.raiz, "Depois")?.click());
    await assentar();
    if (modo === "ao-lado") {
      flushSync(() => botao(tela.raiz, "Novidades")?.click());
      await assentar();
      await esperar();
      if (!tela.raiz.querySelector(".nota-de-versao")) throw new Error("as Novidades de ensaio não vieram");
      await medir(() => tela.raiz.querySelector("[data-regiao=lateral]") ?? tela.raiz, "novidades: voltar", () => flushSync(() => botao(tela.raiz, "Voltar aos Ajustes")?.click()));
    }
    tela.desmontar();
  }

  // Os grupos, as contas e o tema das ferramentas: nos Ajustes, na lateral e na folha.
  const comGrupos = maoDeEnsaio({
    arquivos: {
      "/home/lia/Brain/_meta/grupos.md": "# Grupos\n\n## Ateliê\ncor: food\nrepos: atelie\n\n## Cadernos\ncor: #2A5BD7\n",
      "/home/lia/.claude/settings.json": "{}\n",
      "/home/lia/.codex/config.toml": "",
    },
  });
  const dosGrupos = new Bancada(comGrupos, () => as14, undefined, async () => {});
  const doAtelie = await dosGrupos.abrir({ programa: "claude", pasta: "/home/lia/Brain/repos/atelie-site", nome: "Vitrine", grupo: "Ateliê" });
  await dosGrupos.abrir({ programa: "claude", pasta: "/home/lia/Brain/repos/atelie-api", nome: "Pedidos", grupo: "Ateliê" });
  await dosGrupos.abrir({ programa: "shell", pasta: "/home/lia/Brain", nome: "Terminal" });
  const daConta = new Conta(comGrupos.conta);
  const comEles = await montarApp(dosGrupos, o, daConta, undefined, { contasDoClaude: [{ nome: "Ateliê", pasta: "/home/lia/.claude-contas/atelie" }] });
  await daConta.abrir();
  await assentar();
  const naTela = (nome: string, fazer: () => void | Promise<void>, escopo = () => comEles.raiz as ParentNode) =>
    medir(escopo, `grupos: ${nome}`, async () => {
      await fazer();
      await assentar();
    });
  const achar = <T extends HTMLElement>(seletor: string) => {
    const e = comEles.raiz.querySelector<T>(seletor);
    if (!e) throw new Error(`falta ${seletor}`);
    return e;
  };
  const apertar = (nome: string) => () => {
    const b = botao(comEles.raiz, nome);
    if (!b) throw new Error(`falta o botão ${nome}`);
    flushSync(() => b.click());
  };
  const preencher = (rotulo: string, valor: string) => () => {
    const campo = achar<HTMLInputElement | HTMLSelectElement>(`[aria-label="${rotulo}"]`);
    const lista = campo instanceof HTMLSelectElement;
    Object.getOwnPropertyDescriptor((lista ? HTMLSelectElement : HTMLInputElement).prototype, "value")!.set!.call(campo, valor);
    flushSync(() => void campo.dispatchEvent(new Event(lista ? "change" : "input", { bubbles: true })));
  };
  apertar("Ajustes")();
  await assentar();
  await esperar();
  await naTela("trocar a cor", preencher("cor do grupo", "legal"));
  await naTela("desfazer a cor", () => apertar("Desfazer")());
  await naTela("escolher o outro grupo", () => flushSync(() => achar<HTMLButtonElement>(".lista-de-grupos li:nth-child(2) button").click()));
  preencher("nome do grupo", "Papelaria")();
  await naTela("renomear", apertar("Renomear"));
  abrirAba(comEles.raiz, "geral");
  await esperar();
  await naTela("ligar o tema das ferramentas", apertar("Tema da Novasce no Claude e no ChatGPT"));
  await naTela("desligar com sessão aberta", apertar("Tema da Novasce no Claude e no ChatGPT"));
  abrirAba(comEles.raiz, "ligacoes");
  await esperar();
  preencher("nome da conta", "ateliê")();
  await naTela("conta repetida", apertar("Criar conta"));
  await naTela("estado de uma sessão do grupo", () => flushSync(() => dosGrupos.mudarEstado(doAtelie.id, "pediu-permissao")), () => achar("[data-regiao=lateral]"));
  apertar("Nova sessão")();
  await assentar();
  await esperar();
  await naTela("a folha com um grupo", preencher("grupo", "Ateliê"));
  comEles.desmontar();

  // Por cérebro, só na cara nova: trocar cada escolha não mexe na página, e a que caiu volta sem mexer na lateral.
  if (o.cara === "nova") {
    const atelie = "/home/lia/Espaços/Ateliê";
    const caida = { id: "s1", nome: "Vitrine", nomeManual: true, pasta: `${atelie}/repos/site`, programa: "claude" as const, criadaEm: as14 - 3_600_000, ultimaVez: as14 - 240_000, ordem: 0, aberta: true as const };
    const dosCerebros = new Bancada(maoDeEnsaio({ espacos: [atelie, `${atelie}, a loja da rua de baixo, com um nome comprido que não cabe na linha`] }), () => as14, bancoNaMemoria([caida]), async () => {});
    const tela = await montarApp(dosCerebros, o, undefined, undefined, { porCerebro: { [atelie]: { ajudante: "pergunta", caiu: "continua" } } });
    await assentar();
    await esperar();
    if (!dosCerebros.sessoes()[0].terminal) throw new Error("a sessão que caiu não voltou sozinha");
    flushSync(() => botao(tela.raiz, "Ajustes")?.click());
    await esperar();
    const escolher = (rotulo: string, valor: string) => () => {
      const campo = tela.raiz.querySelector<HTMLSelectElement>(`select[aria-label="${rotulo}"]`);
      if (!campo) throw new Error(`falta ${rotulo}`);
      campo.value = valor;
      flushSync(() => void campo.dispatchEvent(new Event("change", { bubbles: true })));
    };
    for (const [nome, rotulo, valor] of [
      ["a ajudante abre", "A ajudante: Ateliê", "abre"],
      ["a ajudante pergunta", "A ajudante: Ateliê", "pergunta"],
      ["a que caiu espera", "A sessão que caiu: Ateliê", "espera"],
      ["a do Pessoal volta", "A sessão que caiu: Pessoal", "continua"],
    ]) await medir(() => tela.raiz, `por cérebro: ${nome}`, escolher(rotulo, valor));
    // À vista antes de medir: o navegador rola a página até quem ganha o foco fora dela.
    tela.raiz.querySelector("[data-regiao=ajudante-por-cerebro]")?.scrollIntoView?.();
    await esperar();
    await medir(() => tela.raiz, "por cérebro: foco", () => tela.raiz.querySelector<HTMLSelectElement>('select[aria-label="A ajudante: Ateliê"]')?.focus());
    tela.desmontar();
  }

  // O Relatório: cada período e cada estado no mesmo lugar, com duas contas e um arquivo que não abre.
  const lendo = maoDeEnsaio();
  const inteiro = registrosDeEnsaio(as14);
  let soltarLeitura = () => {};
  const leituraPresa = new Promise<void>((f) => (soltarLeitura = f));
  lendo.ensaio.registros = { ...inteiro, ler: async (...a) => (await leituraPresa, inteiro.ler(...a)) };
  const doRelatorio = await montarApp(new Bancada(lendo, () => as14, undefined, async () => {}), o, new Conta(lendo.conta), undefined, { contasDoClaude: [{ nome: "Ateliê", pasta: "/home/lia/.claude-contas/atelie" }] });
  const noRelatorio = (nome: string, fazer: () => void | Promise<void>) =>
    medir(() => doRelatorio.raiz, `relatório: ${nome}`, async () => {
      await fazer();
      await assentar();
    });
  const tocar = (nome: string) => () => {
    const b = botao(doRelatorio.raiz, nome);
    if (!b) throw new Error(`o Relatório não tem o botão ${nome}`);
    flushSync(() => b.click());
  };
  tocar("Relatório")();
  await assentar();
  await esperar();
  if (!doRelatorio.raiz.querySelector("[data-estado=carregando]")) throw new Error("o Relatório não mostrou a leitura");
  // Trocar um estado pela lista tira o cartão do estado: o que se mede são as áreas da página, que ficam.
  const cadaParte = () => ["topo", "frase", "contas", "custo", "corpo", "pe", "fora"].map((x) => doRelatorio.raiz.querySelector<HTMLElement>(`[data-regiao=relatorio-${x}]`)!);
  const pelasPartes = async (nome: string, sinal: string, fazer: () => void) => {
    const antes = cadaParte().map((x) => x.getBoundingClientRect());
    fazer();
    await assentar();
    await esperar();
    if (!doRelatorio.raiz.querySelector(sinal)) throw new Error(`o Relatório não chegou a: ${nome}`);
    const mexeu = cadaParte().map((x, i) => {
      const [a, d] = [antes[i], x.getBoundingClientRect()];
      return { nome: x.dataset.regiao!, px: Math.max(Math.abs(a.x - d.x), Math.abs(a.y - d.y), Math.abs(a.width - d.width), Math.abs(a.height - d.height)) };
    });
    acoes.push({ nome: `relatório: ${nome}`, maior: Math.max(...mexeu.map((m) => m.px)), mexeram: mexeu.filter((m) => m.px > 0).map((m) => m.nome), rolagemMudou: false });
  };
  await pelasPartes("a leitura acaba", ".sessao-do-relatorio", () => soltarLeitura());
  for (const nome of ["Semana", "Mês", "Hoje", "Ler de novo"]) await noRelatorio(nome, tocar(nome));
  await noRelatorio("foco: Período anterior", () => botao(doRelatorio.raiz, "Período anterior")?.focus({ preventScroll: true }));
  const comFalha = { ...inteiro, listar: async (c: string[], d: number) => ({ ...(await inteiro.listar(c, d)), falhas: Array.from({ length: 12 }, (_, i) => ({ caminho: `/home/lia/.claude/projects/exemplo/fechado-${i}.jsonl`, motivo: "sem permissão para ler" })) }) };
  lendo.ensaio.registros = comFalha;
  await noRelatorio("arquivos que não abrem", tocar("Ler de novo"));
  const semLista = (nome: string, listar: typeof inteiro.listar) =>
    pelasPartes(nome, `[data-estado=${nome}]`, () => {
      lendo.ensaio.registros = { ...inteiro, listar };
      tocar("Ler de novo")();
    });
  await semLista("erro", async () => Promise.reject(new Error("a mão caiu")));
  await semLista("vazio", async () => ({ arquivos: [], falhas: [] }));
  doRelatorio.desmontar();

  // Para continuar e Envios: o topo e cada cartão que segue na tela ficam onde estavam.
  const as10 = Date.parse("2026-11-27T10:00:00-03:00");
  const daFila = maoDeEnsaio({ arquivos: filaDeEnsaio(), soEstesArquivos: true });
  let soltarPastas = () => {};
  let pastasPresas: Promise<void> | null = new Promise((f) => (soltarPastas = f));
  let discoFora = false;
  const listarPastas = daFila.ensaio.arquivos.listar.bind(daFila.ensaio.arquivos);
  daFila.ensaio.arquivos.listar = (async (pasta: string) => {
    await pastasPresas;
    if (discoFora) throw new Error("o disco saiu");
    return listarPastas(pasta);
  }) as unknown as typeof daFila.ensaio.arquivos.listar;
  const comFila = await montarApp(new Bancada(daFila, () => as10, undefined, async () => {}), o);
  const pecas = () =>
    new Map(
      Array.from(comFila.raiz.querySelectorAll<HTMLElement>(".da-fila > :not(.sobre-a-pagina), .cn-cabeca [data-regiao], .cn-cabeca > canvas, [data-regiao=lateral], .da-fila article, .da-fila .grupo-da-fila, .da-fila li.linha-da-fila")).map((el, i) => {
        const nome = el.dataset.pasta ?? el.dataset.envio ?? el.dataset.grupo ?? el.dataset.conferir ?? el.dataset.regiao ?? `${el.tagName} ${i}`;
        return [nome, el.getBoundingClientRect()] as const;
      }),
    );
  const naFila = async (nome: string, sinal: string, fazer: () => void) => {
    const antes = pecas();
    const rolou = comFila.raiz.querySelector(".corpo-da-fila")?.scrollTop;
    fazer();
    await assentar();
    await assentar();
    await esperar();
    if (!comFila.raiz.querySelector(sinal)) throw new Error(`a fila não chegou a: ${nome}`);
    const depois = pecas();
    const mexeu = [...antes].flatMap(([k, a]) => {
      const d = depois.get(k);
      return d ? [{ k, px: Math.max(Math.abs(a.x - d.x), Math.abs(a.y - d.y), Math.abs(a.width - d.width), Math.abs(a.height - d.height)) }] : [];
    });
    if (mexeu.length < 5) throw new Error(`a fila só mediu ${mexeu.length} peças em: ${nome}`);
    acoes.push({ nome: `fila: ${nome}`, maior: Math.max(...mexeu.map((m) => m.px)), mexeram: mexeu.filter((m) => m.px > 0).map((m) => m.k), rolagemMudou: rolou !== comFila.raiz.querySelector(".corpo-da-fila")?.scrollTop });
  };
  const apertarNaFila = (nome: string) => () => {
    const b = botao(comFila.raiz.querySelector("[role=dialog]") ?? comFila.raiz.querySelector(".conteudo")!, nome) ?? botao(comFila.raiz, nome);
    if (!b) throw new Error(`a fila não tem o botão ${nome}`);
    flushSync(() => b.click());
  };
  apertarNaFila("Para continuar")();
  await esperar();
  await naFila("a leitura acaba", "article", () => (pastasPresas = null, soltarPastas()));
  await naFila("escolher a IA", "[aria-label='Qual IA']", apertarNaFila("Abrir…"));
  await naFila("trocar de IA", "[aria-label='Qual IA']", apertarNaFila("ChatGPT"));
  await naFila("cancelar", "article", apertarNaFila("Cancelar"));
  await naFila("copiar o pedido", "[data-regiao=recado]", apertarNaFila("Copiar prompt"));
  await naFila("a folha da resposta", "[role=dialog]", apertarNaFila("Colar a resposta"));
  await naFila("fechar a folha", "article", apertarNaFila("Cancelar"));
  await naFila("abrir o último grupo", "article + article, .linhas-da-fila article", () => flushSync(() => Array.from(comFila.raiz.querySelectorAll<HTMLButtonElement>(".grupo-da-fila")).at(-1)?.click()));
  await naFila("em espera", "[data-regiao=dias]", apertarNaFila("Em espera"));
  await naFila("continuados", "article", apertarNaFila("Continuados"));
  discoFora = true;
  await naFila("a releitura falha", ".linha-reservada.alerta-texto", () => window.dispatchEvent(new Event("focus")));
  discoFora = false;
  apertarNaFila("Envios")();
  await assentar();
  await assentar();
  await esperar();
  await naFila("copiar a mensagem", "[data-regiao=recado]", apertarNaFila("Copiar mensagem"));
  await naFila("espera resposta?", "article", apertarNaFila("Enviei"));
  await naFila("cancelar o envio", "article", apertarNaFila("Cancelar"));
  await naFila("aguardando", "[data-regiao=prazo]", apertarNaFila("Aguardando"));
  await naFila("mais um dia de prazo", "[data-regiao=prazo]", apertarNaFila("Mais um dia"));
  await naFila("informar o dia", "input[type=date]", apertarNaFila("Informar o dia"));
  await naFila("cancelar o dia", "article", apertarNaFila("Cancelar"));
  await naFila("enviados", "article", apertarNaFila("Enviados"));
  discoFora = true;
  await naFila("a releitura dos envios falha", ".linha-reservada.alerta-texto", () => window.dispatchEvent(new Event("focus")));
  comFila.desmontar();

  // As Notas: a lista chega, a nota abre, a situação troca e cada faixa entra por cima do pé.
  const dasNotas = maoDeEnsaio({ arquivos: { "/home/lia/Brain/velha.md": "caf\uFFFD\n", ...Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`/home/lia/Brain/Pesquisa/Nota ${i}.md`, "x\n"])) } });
  const disco = dasNotas.ensaio.arquivos;
  let soltarNotas = () => {};
  let notasPresas: Promise<void> | null = new Promise((f) => (soltarNotas = f));
  const maoDasNotas = dasNotas.arquivos.notas();
  dasNotas.arquivos.notas = () => ({ ...maoDasNotas, listar: async (...a) => (await notasPresas, maoDasNotas.listar(...a)) });
  const trocarNota = disco.trocarDentro.bind(disco);
  let discoCheio = false;
  disco.trocarDentro = (...a) => {
    if (discoCheio) throw new Error("sem espaço (os error 28)");
    return trocarNota(...a);
  };
  // Um texto que a abertura de antes não gravou.
  const { linhasDoRascunho } = await import("@novasce/notas");
  const vitrine = disco.ler("/home/lia/Brain/Ideias/Vitrine de novembro.md")!;
  dasNotas.ensaio.rascunhos.set("a", linhasDoRascunho({ raiz: "/home/lia/Brain", caminho: "Ideias/Vitrine de novembro.md", nova: false, base: vitrine }, vitrine, `${vitrine}Pedir a madeira clara.\n`, as14));
  const comNotas = await montarApp(new Bancada(dasNotas, () => as14, undefined, async () => {}), o);
  // A linha leva o nome da nota: outra nota no lugar não é deslocamento.
  const partesDasNotas = () =>
    new Map(
      Array.from(comNotas.raiz.querySelectorAll<HTMLElement>("[data-regiao=lateral], .cn-cabeca, .cn-cabeca > *, .cn-cabeca button, .notas-lado, .notas-lado > :not(.notas-lista), .notas-lista, .notas-folha, .notas-topo, .notas-topo > *, .notas-texto, .notas-editor .cm-editor, .notas-editor .cm-content > *")).map((el, i) => [
        el.closest(".cm-content") ? `${comNotas.raiz.querySelector(".notas-trilha strong")?.textContent}, linha ${Array.from(el.parentElement!.children).indexOf(el)}` : (el.dataset.regiao ?? (el.className.split(" ")[0] || `${el.tagName} ${i}`)) + (el.tagName === "BUTTON" ? ` ${el.textContent}` : ""),
        el.getBoundingClientRect(),
      ] as const),
    );
  const nasNotas = async (nome: string, chegou: () => unknown, fazer: () => void | Promise<void>) => {
    const antes = partesDasNotas();
    await fazer();
    for (let i = 0; i < 200 && !chegou(); i++) await new Promise((f) => setTimeout(f, 10));
    await esperar();
    if (!chegou()) throw new Error(`as Notas não chegaram a: ${nome}`);
    const depois = partesDasNotas();
    const mexeu = [...antes].flatMap(([k, a]) => {
      const d = depois.get(k);
      return d ? [{ k, px: Math.max(Math.abs(a.x - d.x), Math.abs(a.y - d.y), Math.abs(a.width - d.width), Math.abs(a.height - d.height)) }] : [];
    });
    if (mexeu.length < 6) throw new Error(`as Notas só mediram ${mexeu.length} peças em: ${nome}`);
    acoes.push({ nome: `notas: ${nome}`, maior: Math.max(...mexeu.map((m) => m.px)), mexeram: mexeu.filter((m) => m.px > 0).map((m) => m.k), rolagemMudou: false });
  };
  const nota = (seletor: string) => comNotas.raiz.querySelector<HTMLElement>(seletor);
  const situacao = () => nota("[data-regiao=situacao]")?.textContent;
  const apertarNasNotas = (nome: string) => () => {
    const b = botao(nota("[role=dialog]") ?? nota(".notas") ?? comNotas.raiz, nome) ?? botao(comNotas.raiz, nome);
    if (!b) throw new Error(`as Notas não têm o botão ${nome}`);
    flushSync(() => b.click());
  };
  const linhaDaNota = (nome: string) => () => {
    const l = Array.from(comNotas.raiz.querySelectorAll<HTMLElement>("[role=treeitem]")).find((x) => x.title === nome);
    if (!l) throw new Error(`a árvore não mostra ${nome}`);
    flushSync(() => l.click());
  };
  const teclarNaNota = (texto: string) => async () => {
    const { EditorView } = await import("@codemirror/view");
    const view = EditorView.findFromDOM(nota(".cm-editor")!)!;
    view.dispatch({ changes: { from: view.state.doc.length, insert: texto }, userEvent: "input.type" });
  };
  const procurarNota = (texto: string) => () => {
    const campo = nota("[aria-label='Procurar nas notas']") as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, texto);
    flushSync(() => campo.dispatchEvent(new Event("input", { bubbles: true })));
  };
  apertarNasNotas("Notas")();
  await esperar();
  await nasNotas("a lista chega", () => nota("[role=tree]"), () => ((notasPresas = null), soltarNotas()));
  await nasNotas("abrir uma pasta", () => nota("[title='Nota 1']"), linhaDaNota("Pesquisa"));
  await nasNotas("fechar a pasta", () => !nota("[title='Nota 1']"), linhaDaNota("Pesquisa"));
  await nasNotas("a nota abre", () => nota(".cm-content") && situacao() === "Gravada", linhaDaNota("CLAUDE"));
  await nasNotas("escrever", () => disco.ler("/home/lia/Brain/CLAUDE.md")?.endsWith("mais") && situacao() === "Gravada", teclarNaNota("mais"));
  await nasNotas("foco: Renomear", () => true, () => botao(comNotas.raiz, "Renomear")?.focus({ preventScroll: true }));
  await nasNotas("a folha de renomear", () => nota("[role=dialog]"), apertarNasNotas("Renomear"));
  await nasNotas("fechar a folha", () => !nota("[role=dialog]"), apertarNasNotas("Cancelar"));
  await nasNotas("a folha de mover", () => nota("[role=dialog]"), apertarNasNotas("Mover"));
  await nasNotas("fechar a de mover", () => !nota("[role=dialog]"), apertarNasNotas("Cancelar"));
  discoCheio = true;
  await nasNotas("o disco recusa", () => situacao() === "Não gravou", teclarNaNota("!"));
  discoCheio = false;
  await nasNotas("o disco volta", () => situacao() === "Gravada", apertarNasNotas("Tentar agora"));
  await nasNotas("mudou dos dois lados", () => situacao() === "Mudou no disco", async () => {
    disco.gravar("/home/lia/Brain/CLAUDE.md", "# Brain de exemplo\nde fora\n");
    await teclarNaNota("?")();
  });
  await nasNotas("ver a do disco", () => nota("[data-regiao=a-do-disco]"), apertarNasNotas("Ver a do disco"));
  await nasNotas("fica a minha", () => situacao() === "Gravada" && nota("[data-regiao=recado]"), apertarNasNotas("A minha"));
  await nasNotas("a nota some", () => situacao() === "Saiu do lugar", () => {
    disco.apagar("/home/lia/Brain/CLAUDE.md");
    window.dispatchEvent(new Event("focus"));
  });
  await nasNotas("grava de novo", () => situacao() === "Gravada", apertarNasNotas("Gravar de novo"));
  await nasNotas("há texto por recuperar", () => nota("button.notas-aviso"), () => {});
  await nasNotas("o texto que voltou", () => situacao() === "Por recuperar", () => flushSync(() => nota("button.notas-aviso")!.click()));
  await nasNotas("ver a do disco, no recuperado", () => nota("[data-regiao=a-do-disco]"), apertarNasNotas("Ver a do disco"));
  await nasNotas("descartar", () => situacao() === "Gravada", apertarNasNotas("Descartar"));
  await nasNotas("desfazer o descarte", () => situacao() === "Por recuperar", apertarNasNotas("Desfazer"));
  await nasNotas("recuperar", () => situacao() === "Gravada" && disco.ler("/home/lia/Brain/Ideias/Vitrine de novembro.md")?.endsWith("clara.\n"), apertarNasNotas("Recuperar"));
  await nasNotas("procurar no nome", () => nota(".notas-achado"), procurarNota("vitrine"));
  await nasNotas("nada com o nome", () => !nota(".notas-achado"), procurarNota("nada disso"));
  await nasNotas("procurar no texto", () => nota(".notas-achado"), () => (procurarNota("madeira")(), apertarNasNotas("No texto")()));
  await nasNotas("limpar a busca", () => nota("[role=tree]"), procurarNota(""));
  comNotas.desmontar();

  // O que a IA fez e as Rotinas, que só existem na cara nova: o alto, as abas, a barra e as linhas ficam onde estão.
  if (o.cara === "nova") {
    const raizDoRepo = "/home/lia/Brain/repos/atelie-api";
    const e = feitosDeEnsaio(as14, raizDoRepo);
    const branch = { "sessao-1-2026-10-27": { commitsForaDaMain: 2, data: as14 / 1000 - 7200, assunto: "Página de contato" } };
    const dosFeitos = maoDeEnsaio({ repos: [repoNovo("atelie-api", { feitos: e.feitos })], arquivos: e.arquivos });
    Object.assign(dosFeitos.ensaio.repos[raizDoRepo].branches, branch);
    const gitDeSempre = dosFeitos.git;
    let soltarOGit = () => {};
    const gitPreso = new Promise<void>((f) => (soltarOGit = f));
    dosFeitos.git = async (p, a) => (await (a.includes("--raw") ? gitPreso : null), gitDeSempre(p, a));
    const daBancada = new Bancada(dosFeitos, () => as14, undefined, async () => {});
    await daBancada.abrir({ programa: "shell", pasta: raizDoRepo, nome: "Terminal" });
    const nova = await montarApp(daBancada, o);
    const peca = (seletor: string) => nova.raiz.querySelector<HTMLElement>(seletor);
    /** As peças pelo nome: a linha leva o do feito ou o da rotina, e o que troca de lugar com outra não conta. */
    const partes = (seletores: string) =>
      new Map(Array.from(nova.raiz.querySelectorAll<HTMLElement>(seletores)).map((el) => {
        const dono = el.closest<HTMLElement>("[data-feito], [data-branch], [data-rotina]")?.dataset ?? {};
        const irmaos = Array.from(el.parentElement!.children).indexOf(el);
        return [[dono.feito ?? dono.branch ?? dono.rotina ?? "", el.dataset.regiao ?? el.className.split(" ")[0] ?? "", el.tagName, el.parentElement!.className.split(" ")[0], irmaos].join(" "), el.getBoundingClientRect()] as const;
      }));
    const MOLDURA = "[data-regiao=lateral], .cn-pg-topo, .cn-pg-topo h1 > *, .cn-pg-abas, .cn-pg-abas > *, .cn-pg-fio";
    const TUDO = `${MOLDURA}, .cn-pg-barra, .cn-pg-barra .chip, .cn-pg-barra .campo, .cn-pg-nota, .cn-rt-nova, .cn-rt-nova > *, .cn-rt-exemplos, .cn-rt-exemplos > *, .cn-pg-linha, .cn-pg-linha > *, .cn-pg-linha button, .cn-rt-folha, .cn-rt-folha label, .cn-rt-folha fieldset, .cn-rt-folha button, .cn-rt-folha .campo, .cn-rt-falta`;
    const naNova = async (nome: string, chegou: () => unknown, fazer: () => void | Promise<void>, seletores = TUDO) => {
      const antes = partes(seletores);
      await fazer();
      for (let i = 0; i < 200 && !chegou(); i++) await new Promise((f) => setTimeout(f, 10));
      await esperar();
      if (!chegou()) throw new Error(`O que a IA fez e as Rotinas não chegaram a: ${nome}`);
      const depois = partes(seletores);
      const mexeu = [...antes].flatMap(([k, a]) => {
        const d = depois.get(k);
        return d ? [{ k, px: Math.max(Math.abs(a.x - d.x), Math.abs(a.y - d.y), Math.abs(a.width - d.width), Math.abs(a.height - d.height)) }] : [];
      });
      if (mexeu.length < 6) throw new Error(`O que a IA fez e as Rotinas só mediram ${mexeu.length} peças em: ${nome}`);
      const borda = peca(".cn-miolo")?.getBoundingClientRect().right ?? Infinity;
      const passou = Array.from(nova.raiz.querySelectorAll<HTMLElement>(".cn-miolo *")).find((el) => el.getBoundingClientRect().right > borda + 0.5);
      if (passou) throw new Error(`passa ${passou.getBoundingClientRect().right - borda} px da largura em ${nome}: ${passou.tagName} ${passou.className} ${passou.textContent?.slice(0, 30)}`);
      acoes.push({ nome: `feitos e rotinas: ${nome}`, maior: Math.max(...mexeu.map((m) => m.px)), mexeram: mexeu.filter((m) => m.px > 0).map((m) => m.k), rolagemMudou: false });
    };
    const apertar = (nome: string) => () => {
      const b = botao(peca("[role=dialog]") ?? nova.raiz, nome);
      if (!b) throw new Error(`O que a IA fez e as Rotinas não têm o botão ${nome}`);
      flushSync(() => b.click());
    };
    const escreverEm = (seletor: string, valor: string) => () => {
      const campo = peca(seletor) as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, valor);
      flushSync(() => campo.dispatchEvent(new Event("input", { bubbles: true })));
    };
    apertar("O que a IA fez")();
    await esperar();
    await naNova("o registro chega", () => peca("[data-feito]"), soltarOGit);
    const CAPA = "Troca a cor da capa do caderno";
    await naNova("foco: Desfazer", () => true, () => botao(nova.raiz, `Desfazer: ${CAPA}`)?.focus({ preventScroll: true }));
    await naNova("desfazer", () => botao(nova.raiz, `Refazer: ${CAPA}`), apertar(`Desfazer: ${CAPA}`));
    await naNova("refazer", () => botao(nova.raiz, `Desfazer: ${CAPA}`), apertar(`Refazer: ${CAPA}`));
    // Filtrar tira linhas do caminho: o que está acima da lista não anda.
    const ACIMA = `${MOLDURA}, .cn-pg-barra, .cn-pg-barra .chip, .cn-pg-barra .campo, .cn-pg-nota`;
    for (const f of ["Claude", "Gemini", "Dá para desfazer", "Tudo"]) await naNova(`filtro: ${f}`, () => true, apertar(f), ACIMA);
    await naNova("nada com a busca", () => !peca("[data-feito]"), escreverEm("[aria-label='Procurar no que foi feito']", "nada disso"), ACIMA);
    await naNova("limpar a busca", () => peca("[data-feito]"), escreverEm("[aria-label='Procurar no que foi feito']", ""), ACIMA);
    await naNova("Por juntar", () => peca("[data-branch]"), apertar("Aba Por juntar"), MOLDURA);
    await naNova("juntar pede o segundo clique", () => botao(nova.raiz, "Cancelar"), apertar("Juntar sessao-1-2026-10-27 sem revisão"));
    await naNova("cancelar", () => !botao(nova.raiz, "Cancelar"), apertar("Cancelar"));
    await naNova("Horas e contas", () => peca("[data-regiao=relatorio-contas]"), apertar("Aba Horas e contas"), MOLDURA);
    await naNova("de volta ao Registro", () => peca("[data-feito]"), apertar("Aba Registro"), MOLDURA);

    apertar("Rotinas")();
    await esperar();
    await naNova("um exemplo", () => true, apertar("Toda sexta às 16h, junta o que eu escrevi na semana"));
    await naNova("o rascunho nasce", () => peca("[data-rotina]"), apertar("Fazer o rascunho"));
    if (peca("[data-ligada]")) throw new Error("uma rotina nasceu ligada");
    const NOME = peca("[data-rotina]")!.dataset.rotina!;
    await naNova("ligar", () => peca("[data-ligada]"), apertar(`Ligar: ${NOME}`));
    await naNova("desligar", () => !peca("[data-ligada]"), apertar(`Ligar: ${NOME}`));
    await naNova("a folha abre", () => peca("[role=dialog]"), apertar(`Editar: ${NOME}`));
    await naNova("um dia a menos", () => true, apertar("sexta"));
    await naNova("outra IA", () => true, apertar("Gemini"));
    await naNova("sem hora, diz o que falta", () => peca(".cn-rt-falta")?.textContent, escreverEm("[aria-label='A que horas']", ""));
    await naNova("a folha fecha", () => !peca("[role=dialog]"), apertar("Cancelar"));
    nova.desmontar();
  }

  // Máquinas, que também só existe na cara nova: os números, a leitura das outras e a queda não movem nada.
  if (o.cara === "nova") {
    const mao = maoDeEnsaio();
    let soltar = () => {};
    let caiu = false;
    const presa = new Promise<void>((f) => (soltar = f));
    mao.ensaio.conta.responder = async (p) => {
      if (!p.url.includes("/os/me/")) return servidorDeEnsaio(p, as14);
      await presa;
      return caiu ? { falhaDeRede: "sem rede" } : servidorDeEnsaio(p, as14);
    };
    const daBancada = new Bancada(mao, () => as14, undefined, async () => {});
    const [primeira] = [await daBancada.abrir({ programa: "claude", pasta: "/home/lia/Brain", nome: "Catálogo" }), await daBancada.abrir({ programa: "shell", pasta: "/home/lia/Brain", nome: "Terminal" })];
    const nova = await montarApp(daBancada, o, new Conta(mao.conta, () => as14));
    const peca = (seletor: string) => nova.raiz.querySelector<HTMLElement>(seletor);
    for (let i = 0; i < 200 && !botao(nova.raiz, "Máquinas"); i++) await new Promise((f) => setTimeout(f, 10));
    flushSync(() => botao(nova.raiz, "Máquinas")!.click());
    await esperar();
    const pecas = () => new Map(Array.from(nova.raiz.querySelectorAll<HTMLElement>("[data-regiao=lateral], .cn-pg-topo h1 > *, .cn-pg-fio, [data-numero], [data-numero] > *, .cn-mq-casos > div, [data-aberta], [data-aberta] > *, .cn-mq-cabeca, .cn-mq-cabeca > *, .cn-mq-outras, .cn-pg-nota, [data-maquina], [data-maquina] > .cn-pg-linha > *")).map((el, i) => [`${el.closest<HTMLElement>("[data-maquina]")?.dataset.maquina ?? i} ${el.className}`, el.getBoundingClientRect()] as const));
    const emMaquinas = async (nome: string, chegou: () => unknown, fazer: () => void) => {
      const antes = pecas();
      fazer();
      for (let i = 0; i < 200 && !chegou(); i++) await new Promise((f) => setTimeout(f, 10));
      await esperar();
      if (!chegou()) throw new Error(`Máquinas não chegou a: ${nome}`);
      const depois = pecas();
      // A área das outras cresce quando a lista chega: dela conta o lugar, não a altura.
      const mexeu = [...antes].flatMap(([k, a]) => {
        const d = depois.get(k);
        return d ? [{ k, px: Math.max(Math.abs(a.x - d.x), Math.abs(a.y - d.y), Math.abs(a.width - d.width), k.includes("cn-mq-outras") ? 0 : Math.abs(a.height - d.height)) }] : [];
      });
      if (mexeu.length < 20) throw new Error(`Máquinas só mediu ${mexeu.length} peças em: ${nome}`);
      const borda = peca(".cn-miolo")!.getBoundingClientRect().right;
      const passou = Array.from(nova.raiz.querySelectorAll<HTMLElement>(".cn-miolo *")).find((el) => el.getBoundingClientRect().right > borda + 0.5);
      if (passou) throw new Error(`passa da largura em ${nome}: ${passou.className} ${passou.textContent?.slice(0, 30)}`);
      acoes.push({ nome: `máquinas: ${nome}`, maior: Math.max(...mexeu.map((x) => x.px)), mexeram: mexeu.filter((x) => x.px > 0).map((x) => x.k), rolagemMudou: false });
    };
    const lerDeNovo = () => window.dispatchEvent(new Event("online"));
    await emMaquinas("as outras chegam", () => peca("[data-maquina]"), soltar);
    await emMaquinas("uma sessão trabalha", () => peca("[data-numero=trabalham] dd")?.textContent === "1", () => flushSync(() => daBancada.mudarEstado(primeira.id, "trabalhando")));
    await emMaquinas("uma sessão espera", () => peca("[data-numero=esperam] dd")?.textContent === "1", () => flushSync(() => daBancada.mudarEstado(primeira.id, "pediu-permissao")));
    await emMaquinas("foco: a sessão", () => true, () => peca("[data-aberta]")?.focus({ preventScroll: true }));
    await emMaquinas("a rede cai", () => peca(".cn-pg-nota")?.textContent?.startsWith("Sem conexão"), () => ((caiu = true), lerDeNovo()));
    await emMaquinas("a rede volta", () => !peca(".cn-pg-nota")?.textContent?.startsWith("Sem conexão"), () => ((caiu = false), lerDeNovo()));
    nova.desmontar();
  }

  const area = document.createElement("div");
  area.style.cssText = "position:fixed;left:0;top:0;width:600px;height:300px";
  document.body.appendChild(area);
  const raizDosEstados = createRoot(area);
  flushSync(() => raizDosEstados.render(createElement(EstadoDaTela, { estado: "carregando", titulo: "Lendo o seu espaço", texto: "Na primeira leitura, o esqueleto ocupa o lugar do conteúdo." })));
  for (const e of r.estadosDaTela) {
    await medir(() => area, `estado da tela: ${e}`, () =>
      flushSync(() => raizDosEstados.render(createElement(EstadoDaTela, { estado: e, titulo: "Título de exemplo", texto: "Texto de exemplo com uma frase." }))),
    );
  }
  raizDosEstados.unmount();
  area.remove();

  // 5. Trezentas sessões: a lista rola sozinha e só desenha as linhas à vista.
  const muitas = new Bancada(maoDeEnsaio(), () => Date.parse("2026-10-28T12:00:00-03:00"), undefined, async () => {});
  for (let i = 1; i <= r.sessoesNaLista; i++) await muitas.abrir({ programa: i % 2 ? "shell" : "claude", pasta: `/home/lia/Brain/repos/peca-${i}`, nome: `Peça ${i}` });
  const cheia = await montarApp(muitas, o);
  await esperar();
  const larguraAntes = (cheia.raiz.querySelector("[data-regiao=lateral]") as HTMLElement | null)?.getBoundingClientRect().width ?? 0;
  const regiao = cheia.raiz.querySelector<HTMLElement>("[data-rolagem=sessoes]");
  await medir(() => cheia.raiz.querySelector("[data-regiao=lateral]") ?? cheia.raiz, "lista: 300 sessões", async () => {
    if (regiao) regiao.scrollTop = 150 * 32;
    regiao?.dispatchEvent(new Event("scroll"));
  });
  // A rolagem da lista muda por querer: o que conta é a caixa não mexer.
  const ultima = acoes[acoes.length - 1];
  ultima.rolagemMudou = false;
  const lista300 = {
    linhasDesenhadas: cheia.raiz.querySelectorAll("[data-sessao]").length,
    larguraDaLateral: larguraAntes,
    paginaRolou: (document.scrollingElement?.scrollTop ?? 0) !== 0,
  };
  cheia.desmontar();

  // 6. O terminal desenhando 10.000 linhas.
  const termo = o.criarTerminal({ escuro: o.tema === "escuro" });
  const caixa = document.createElement("div");
  caixa.style.cssText = "position:fixed;left:0;top:0;width:800px;height:480px";
  document.body.appendChild(caixa);
  termo.abrirEm(caixa);
  const texto = Array.from({ length: r.linhasNoTerminal }, (_, i) => `linha ${i + 1} de exemplo, com texto para ocupar a largura`).join("\r\n") + "\r\n";
  const comeco = performance.now();
  await new Promise<void>((pronto) => termo.write(texto, pronto));
  await esperar();
  const terminal10k = { linhas: r.linhasNoTerminal, ms: Math.round(performance.now() - comeco) };
  termo.dispose();
  caixa.remove();

  return {
    mao: mao.tipo,
    cara: o.cara,
    tema: o.tema,
    janela,
    escala: devicePixelRatio,
    navegador: navigator.userAgent,
    maiorDeslocamento: Math.max(0, ...acoes.map((a) => a.maior)),
    rolagemHorizontal: horizontal,
    acoes,
    lista300,
    terminal10k,
    hora: new Date().toISOString(),
  };
}
