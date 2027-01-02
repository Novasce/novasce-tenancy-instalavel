// A página Máquinas: conta as sessões daqui com a mesma conta da pergunta de sair, não muda nenhuma, não
// manda nada ao Tenancy, e o que não deu para ler nunca vira "nenhuma".
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import { Bancada, type EstadoDaSessao, type Programa } from "../src/bancada/bancada";
import { perguntaDeSair } from "../src/bancada/pe";
import { oQuePara } from "../src/bancada/param";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { API_DE_ENSAIO, BRAIN, maoDeEnsaio, servidorDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-11-20T14:05:00-03:00");
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
  localStorage.clear();
});

const rotaDe = (p: Pedido) => p.url.slice(API_DE_ENSAIO.length).split("?")[0];
const CAIU: Resposta = { falhaDeRede: "sem rede" };
type Aberta = [nome: string, estado: EstadoDaSessao, programa?: Programa, pasta?: string];

async function cena(o: { sessoes?: Aberta[]; trocas?: Record<string, Resposta>; escolhas?: Partial<Escolhas> } = {}) {
  const mao = maoDeEnsaio();
  let relogio = AGORA;
  const trocas = { ...o.trocas };
  const pedidos: Pedido[] = [];
  mao.ensaio.conta.responder = (p) => {
    pedidos.push(p);
    return trocas[rotaDe(p)] ?? servidorDeEnsaio(p, relogio);
  };
  const bancada = new Bancada(mao, () => relogio, undefined, async () => {});
  for (const [nome, estado, programa = "claude", pasta = BRAIN] of o.sessoes ?? []) bancada.mudarEstado((await bancada.abrir({ programa, pasta, nome })).id, estado);
  m = await montar(<App mao={mao} bancada={bancada} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...o.escolhas })} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  const doTenancy = () => pedidos.map(rotaDe).filter((r) => r.startsWith("/os/"));
  return { mao, bancada, trocas, pedidos, doTenancy, passar: (ms: number) => (relogio += ms) };
}
const q = (s: string) => m!.raiz.querySelector(s);
const texto = (s: string) => Array.from(m!.raiz.querySelectorAll(s)).map((x) => x.textContent);
const numeros = () => texto("[data-numero] dd").map(Number);
const voltarDaRede = async () => {
  await act(async () => void window.dispatchEvent(new Event("online")));
  await m!.esperar();
};

describe("este computador", () => {
  it("responde no alto: abertas, trabalham, esperam e param", async () => {
    await cena({ sessoes: [["Catálogo", "trabalhando"], ["Vitrine", "pediu-permissao"], ["Etiquetas", "terminou", "codex"], ["Terminal", "terminal", "shell"]] });
    await m!.clicar("Máquinas");
    expect(texto("h1 .uma-linha")).toEqual(["4 sessões abertas aqui.", "Se você sair ou desligar, as 4 param: 3 da IA e 1 de terminal."]);
    expect(numeros()).toEqual([4, 1, 2, 4]);
    expect(texto("[data-regiao=os-casos] dt")).toEqual(["Fechar a janela", "Desligar o computador", "Suspender"]);
  });

  it("com uma e com nenhuma, a frase é a certa", async () => {
    const { bancada } = await cena({ sessoes: [["Catálogo", "livre"]] });
    await m!.clicar("Máquinas");
    expect(texto("h1 .uma-linha")).toEqual(["1 sessão aberta aqui.", "Se você sair ou desligar, ela para."]);
    await act(async () => void (await bancada.encerrar([bancada.sessoes()[0].id])));
    await m!.esperar();
    expect(texto("h1 .uma-linha")).toEqual(["Nenhuma sessão aberta aqui.", "Sair ou desligar não para nada aqui."]);
    expect(numeros()).toEqual([0, 0, 0, 0]);
  });

  it("sessão por sessão: o cérebro, o que faz e há quanto tempo, e o toque leva a ela", async () => {
    const c = await cena({ sessoes: [["Catálogo", "trabalhando"], ["Terminal", "terminal", "shell"]] });
    c.passar(12 * 60_000);
    await m!.clicar("Máquinas");
    expect(texto("[data-aberta] .cn-pg-textos > *")).toEqual(["Catálogo", "Pessoal", "Trabalhando há 12 min", "Claude", "Terminal", "Pessoal", "Terminal aberto há 12 min", "O aplicativo não sabe se algo roda nele"]);
    await m!.clicar("Ir para Terminal");
    expect(q("[data-pagina]")?.getAttribute("data-pagina")).toBe("bancada");
    expect(q(".linha-da-sessao.ativa")?.textContent).toContain("Terminal");
  });

  it("nada da conversa aparece", async () => {
    const c = await cena({ sessoes: [["Catálogo", "terminou"]] });
    c.bancada.sessoes()[0].ultimaFala = "o texto que é só da conversa";
    await m!.clicar("Máquinas");
    expect(q("[data-pagina=maquinas]")!.textContent).not.toContain("só da conversa");
  });

  it("a conta é a mesma da pergunta de sair, também com o painel do lado e o que não saiu", async () => {
    const c = await cena({ sessoes: [["Catálogo", "livre"], ["Vitrine", "livre", "codex"], ["Terminal", "terminal", "shell"]] });
    const [a] = c.bancada.sessoes();
    a.terminal = null;
    a.restos = [{ pid: 9, inicio: "1" }];
    const { daIA, outras } = oQuePara(c.bancada);
    expect([daIA.map((s) => s.nome), outras.map((s) => s.nome)]).toEqual([["Vitrine"], ["Catálogo", "Terminal"]]);
    expect(daIA.length + outras.length).toBe(c.bancada.abertas().length);
    expect(perguntaDeSair(c.bancada)).toBe("Sair encerra o ChatGPT que está aberto.");
    await m!.clicar("Máquinas");
    expect(numeros()[3]).toBe(3);
    expect(q("[data-regiao=o-que-para]")?.textContent).toBe("Se você sair ou desligar, as 3 param: 1 da IA e 2 de terminal.");
  });
});

describe("só lê", () => {
  it("abrir, ler de novo e esperar não abre, não fecha e não escreve em sessão nenhuma", async () => {
    const c = await cena({ sessoes: [["Catálogo", "pediu-permissao"]] });
    const t = c.bancada.sessoes()[0].terminal!.id;
    await m!.clicar("Máquinas");
    await m!.clicar("Ler de novo");
    expect([c.mao.ensaio.terminais().length, c.mao.ensaio.vivo(t), c.mao.ensaio.sinais, c.mao.ensaio.escrito(t), c.bancada.sessoes().length]).toEqual([1, true, [], [], 1]);
    // Os botões da página são os das sessões e a leitura, e mais nenhum.
    expect(Array.from(m!.raiz.querySelectorAll("[data-pagina=maquinas] button")).map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Ir para Catálogo", "Ler de novo"]);
  });

  it("só lê as duas rotas da pessoa, com a página aberta, e nada vai com o pedido", async () => {
    const c = await cena({ sessoes: [["Nome da sessão", "trabalhando"]] });
    await voltarDaRede();
    expect(c.doTenancy()).toEqual([]);
    await m!.clicar("Máquinas");
    expect(c.doTenancy().sort()).toEqual(["/os/me/esperam-voce", "/os/me/maquinas"]);
    await voltarDaRede();
    expect(c.doTenancy()).toHaveLength(4);
    await m!.clicar("Notas");
    await voltarDaRede();
    expect(c.doTenancy()).toHaveLength(4);
    const dela = c.pedidos.filter((p) => rotaDe(p).startsWith("/os/"));
    expect(dela.every((p) => p.metodo === "GET" && !p.corpo && !p.url.includes("?"))).toBe(true);
    expect(JSON.stringify(dela)).not.toContain("Nome da sessão");
  });

  it("com a cara de hoje, ou sem o modo avançado, a página não existe e nada se lê", async () => {
    for (const escolhas of [{ caraNova: false }, { modoAvancado: false }]) {
      const c = await cena({ escolhas });
      expect(m!.temBotao("Máquinas")).toBe(false);
      await voltarDaRede();
      expect(c.doTenancy()).toEqual([]);
      m!.desmontar();
      m = null;
    }
  });
});

describe("as outras máquinas", () => {
  const resumos = () => texto("[data-regiao=resumo-da-maquina]");
  const cheio = () => q("[data-regiao=outras-maquinas] [data-regiao=estado] strong")?.textContent;

  it("o nome, a última notícia e quem espera", async () => {
    await cena();
    await m!.clicar("Máquinas");
    expect(texto("[data-maquina] strong")).toEqual(["Mesa da oficina", "Notebook de viagem", "Computador da estante", "Mesa nova"]);
    expect(texto(".cn-mq-noticia")).toEqual(["Deu notícia agora", "Última notícia às 13h18", "Última notícia em 18/11 às 13h45", "Ainda não deu notícia"]);
    expect(resumos()).toEqual(["2 sessões esperam você, 2 trabalhando.", "1 sessão espera você, pela lista que chegou às 13h18.", "A lista de sessões dela parou de chegar. A última veio em 18/11 às 13h45.", "Espera a confirmação de quem cuida das máquinas."]);
    expect(texto(".cn-mq-esperam li")).toEqual(["Catálogo de outonopede licença, desde 13h53", "Uma sessão restritafez uma pergunta, desde 13h35", "Página de contatoterminou, desde 13h05"]);
  });

  it("sem rede, com erro ou sem acesso, diz isso, e a parte daqui continua inteira", async () => {
    for (const [troca, titulo] of [
      [CAIU, "Sem conexão"],
      [{ status: 500, corpo: "{}" }, "O Tenancy não respondeu"],
      [{ status: 403, corpo: "{}" }, "A sua conta não mostra máquinas"],
    ] as const) {
      await cena({ sessoes: [["Catálogo", "trabalhando"]], trocas: { "/os/me/maquinas": troca, "/os/me/esperam-voce": troca } });
      await m!.clicar("Máquinas");
      expect([cheio(), numeros(), texto("[data-aberta] strong")]).toEqual([titulo, [1, 1, 0, 1], ["Catálogo"]]);
      expect(q("[data-regiao=outras-maquinas]")!.textContent).not.toMatch(/nenhuma/i);
      m!.desmontar();
      m = null;
    }
  });

  it("a rede cai depois: fica o que se leu, com a hora; e uma rota não derruba a outra", async () => {
    const c = await cena();
    await m!.clicar("Máquinas");
    c.trocas["/os/me/maquinas"] = c.trocas["/os/me/esperam-voce"] = CAIU;
    c.passar(10 * 60_000);
    await voltarDaRede();
    expect(q("[data-regiao=outras-maquinas] [role=status]")?.textContent).toBe("Sem conexão. O que está aqui foi lido às 14h05.");
    expect(texto("[data-maquina]")).toHaveLength(4);
    expect(texto(".cn-mq-noticia")).not.toContain("Deu notícia agora");
    c.trocas["/os/me/esperam-voce"] = { status: 403, corpo: "{}" };
    await voltarDaRede();
    expect(resumos()[0]).toBe("As sessões dela não estão liberadas para a sua conta.");
  });

  it("nenhuma só quando o Tenancy respondeu que não há; sem conta, o botão leva a entrar", async () => {
    await cena({ trocas: { "/os/me/maquinas": { status: 200, corpo: '{"data":[],"message":"ok"}' } } });
    await m!.clicar("Máquinas");
    expect(cheio()).toBe("Nenhuma máquina sua no Tenancy");
    m!.desmontar();
    const c = await cena({ sessoes: [["Catálogo", "livre"]], trocas: { "/auth/me": { status: 401, corpo: "{}" } } });
    await m!.clicar("Máquinas");
    expect([cheio(), numeros()[0], c.doTenancy()]).toEqual(["Entre para ver as outras", 1, []]);
    await m!.clicar("Entrar");
    expect(q("[data-pagina]")?.getAttribute("data-pagina")).toBe("conta");
  });
});
