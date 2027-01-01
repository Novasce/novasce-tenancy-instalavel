// O Agora na tela: servidor falso, relógio parado e nenhum pedido que grave.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import { arrumar, fraseDoResultado, lerPlano } from "../src/agora/daqui";
import { Bancada, type EstadoDaSessao } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { API_DE_ENSAIO, BRAIN, maoDeEnsaio, servidorDeEnsaio, WEB_DE_ENSAIO, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-11-20T14:05:00-03:00");
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const rotaDe = (p: Pedido) => p.url.slice(API_DE_ENSAIO.length).split("?")[0];
const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data, message: "ok" }) });
const VAZIO: Record<string, unknown> = { "/hoje/fecho": { dia: "2026-11-20", itens: [] }, "/tasks": [], "/tasks/review/blocos": { devolvidos: [] } };

async function cena(o: { ensaio?: OpcoesDoEnsaio; trocas?: Record<string, Resposta>; avancado?: boolean } = {}) {
  const mao = maoDeEnsaio(o.ensaio);
  let relogio = AGORA;
  const trocas = { ...o.trocas };
  mao.ensaio.conta.responder = (p) => trocas[rotaDe(p)] ?? trocas["*"] ?? servidorDeEnsaio(p, relogio);
  const bancada = new Bancada(mao, () => relogio, undefined, async () => {});
  m = await montar(<App mao={mao} bancada={bancada} preferencias={preferenciasNaMemoria({ modoAvancado: o.avancado ?? false })} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  const ler = async () => {
    await act(async () => void window.dispatchEvent(new Event("online")));
    await m!.esperar();
  };
  return { mao, bancada, trocas, ler, abertos: mao.ensaio.abertos, pedidos: mao.ensaio.conta.pedidos, passar: (ms: number) => (relogio += ms) };
}

const q = (s: string) => m!.raiz.querySelector(s);
const h1 = () => q("h1")?.textContent;
const itens = () => Array.from(m!.raiz.querySelectorAll("[data-item]")).map((x) => x.getAttribute("data-item"));
const caixas = () => Array.from(m!.raiz.querySelectorAll(".agora-caixa")).map((x) => x.textContent);
const aviso = () => q("[data-regiao=agora-aviso] [role=status]")?.textContent;
const estado = () => q("[data-regiao=estado]")?.getAttribute("data-estado");
async function tecla(key: string, o: KeyboardEventInit = {}, alvo: EventTarget = document.body) {
  await act(async () => void alvo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...o })));
  await m!.esperar();
}

describe("o Agora (A5)", () => {
  it("é a página inicial de quem entrou, na ordem, com a agenda e o dinheiro da semana", async () => {
    await cena();
    expect(q("[data-pagina]")?.getAttribute("data-pagina")).toBe("agora");
    expect([q("header .explica")?.textContent, h1()]).toEqual(["Sexta-feira, 20 de novembro", "5 esperam você"]);
    expect(itens()).toEqual(["hoje-dinheiro", "review-LOJA", "voltou-t-3", "hoje-chamados", "hoje-cartoes"]);
    expect(caixas()).toEqual([
      "AGENDA14h30 Conversa com a Oficina, em 25 minSala 2Abrir",
      "SEMANAEntra R$ 4.200,00, sai R$ 1.870,50De 20/11 a 26/11, termina em R$ 15.329,50Abrir",
    ]);
    expect(aviso()).toBe("Visto às 14h05.");
    expect(m!.raiz.querySelectorAll(".agora-item .primario")).toHaveLength(1);
  });

  it("cada botão só abre o Tenancy web; nada além de GET sai para a API", async () => {
    const { abertos, pedidos } = await cena();
    for (const b of Array.from(m!.raiz.querySelectorAll<HTMLButtonElement>(".agora-item button, .agora-caixa button"))) await act(async () => b.click());
    expect(abertos).toEqual(["/tarefas/t-oficina", "/financeiro/semana", "/financeiro/semana", "/tarefas/review", "/tarefas/t-3", "/support", "/tarefas?pessoa=eu&de=hoje"].map((r) => WEB_DE_ENSAIO + r));
    await m!.clicar("Fechar o dia");
    await m!.clicar("Fechar o dia no Tenancy web");
    expect(abertos.at(-1)).toBe(`${WEB_DE_ENSAIO}/meu-dia?fechar=1`);
    expect(new Set(pedidos.map((p) => p.metodo))).toEqual(new Set(["GET"]));
  });

  it("a linha escolhida recorta a lista, diz o que ficou fora e guarda o dinheiro da casa", async () => {
    await cena();
    const seletor = q("select") as HTMLSelectElement;
    await act(async () => {
      seletor.value = "LOJA";
      seletor.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await m!.esperar();
    expect(itens()).toEqual(["review-LOJA", "hoje-chamados", "hoje-cartoes"]);
    expect(q(".agora-fora")?.textContent).toBe("Fora de Loja, 2 esperam você: Ateliê 2.");
    expect(caixas()[1]).toContain("O dinheiro da semana é de Ateliê");
    expect(caixas()[1]).not.toContain("R$");
  });

  it("sem o papel, o dinheiro nem é pedido, e a caixa mostra o resto do dia", async () => {
    const eu = { id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", casaAccess: false, linhas: [{ slug: "LOJA", kind: "LINHA", nome: "Loja", papel: "DEV" }] };
    const { pedidos } = await cena({ trocas: { "/auth/me": ok(eu) } });
    expect(pedidos.map(rotaDe).sort()).toEqual(["/absences/pending", "/agenda/compromissos", "/auth/me", "/hoje/fecho", "/tasks/review/blocos", "/team-polls"]);
    expect(caixas()[1]).toBe("DEPOIS16h00 Revisão do site");
    expect(q("select")).toBeNull();
  });

  it("vazio, erro, sem rede e sem permissão: cada um com a sua frase, e só o vazio diz que nada espera", async () => {
    const de = async (trocas: Record<string, Resposta>) => {
      m?.desmontar();
      await cena({ trocas });
      return [h1(), estado()];
    };
    const vazio = Object.fromEntries(Object.entries(VAZIO).map(([r, d]) => [r, ok(d)]));
    expect(await de(vazio)).toEqual(["Nada espera você", "vazio"]);
    expect(await de({ ...vazio, "/tasks": { status: 500, corpo: "" } })).toEqual(["O Tenancy não respondeu", "erro"]);
    expect(m!.temBotao("Tentar de novo")).toBe(true);
    expect(await de({ ...vazio, "/hoje/fecho": { falhaDeRede: "x" } })).toEqual(["Sem conexão", "offline"]);
    expect(await de({ ...vazio, "/hoje/fecho": { status: 403, corpo: "{}" } })).toEqual(["Agora", "sem-permissao"]);
    expect(await de({ "*": { falhaDeRede: "x" } })).toEqual(["Sem conexão", "offline"]);
  });

  it("a rede cai com a lista na tela: tudo fica, com a hora, e os botões esperam; ao voltar, religam", async () => {
    const { trocas, ler, passar } = await cena();
    trocas["*"] = { falhaDeRede: "x" };
    passar(12 * 60_000);
    await ler();
    expect(itens()).toHaveLength(5);
    expect(aviso()).toBe("Sem conexão. O que aparece foi visto às 14h05.");
    expect(m!.botao("Ver as 2: 2 entregas para aceitar").disabled).toBe(true);
    expect(caixas()[1]).toContain("R$ 4.200,00");
    expect(m!.botao("Abrir a Semana").disabled).toBe(true);
    delete trocas["*"];
    await ler();
    expect(aviso()).toBe("Visto às 14h17.");
    expect(m!.botao("Ver as 2: 2 entregas para aceitar").disabled).toBe(false);
  });

  it("sair da conta tira da tela tudo o que veio dela", async () => {
    await cena();
    await m!.clicar("Lia Pereira");
    await m!.clicar("Sair da conta");
    await m!.clicar("Agora");
    expect([itens(), estado()]).toEqual([[], "sem-permissao"]);
    for (const dela of ["R$", "Oficina", "entregas"]) expect(m!.textos()).not.toContain(dela);
    expect(m!.botao("Ler de novo").disabled).toBe(true);
  });

  it("sem o endereço do web os botões ficam apagados e a tela diz por quê", async () => {
    const mao = maoDeEnsaio();
    mao.conta.baseDoWeb = null;
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria()} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
    expect(itens()).toHaveLength(10);
    // O que vai à API, e não ao navegador, segue respondendo.
    const acesos = Array.from(m.raiz.querySelectorAll<HTMLButtonElement>(".agora-item button")).filter((b) => !b.disabled);
    expect([...new Set(acesos.map((b) => b.textContent))].sort()).toEqual(["Aceitar", "Aprovar", "Na praia", "Na sede", "Recusar", "Tanto faz"]);
    expect(aviso()).toContain("Falta o endereço do Tenancy web");
  });

  it("texto da API entra como texto, nunca como marcação", async () => {
    await cena({ trocas: { "/hoje/fecho": ok({ dia: "2026-11-20", itens: [{ id: "fila", titulo: "<img src=x onerror=alert(1)>", texto: "fica: <b>1</b>" }] }) } });
    expect(m!.textos()).toContain("<img src=x onerror=alert(1)>");
    expect(q(".agora-item img, .agora-item b")).toBeNull();
  });
});

describe("Uma por vez", () => {
  it("pelo teclado: adiar, descartar, desfazer, abrir e continuar; Esc volta com tudo no lugar", async () => {
    const { abertos } = await cena();
    await m!.clicar("Uma por vez");
    expect(h1()).toBe("A fila da semana");
    await tecla("ArrowRight");
    expect(h1()).toBe("2 entregas para aceitar");
    await tecla("Backspace");
    expect(h1()).toBe("Voltou da Review: Etiqueta da peça B");
    await tecla("z", { ctrlKey: true });
    expect(h1()).toBe("2 entregas para aceitar");
    await tecla("Enter");
    expect([h1(), abertos]).toEqual(["Aberto para você resolver", [`${WEB_DE_ENSAIO}/tarefas/review`]]);
    await tecla("Enter");
    expect(h1()).toBe("Voltou da Review: Etiqueta da peça B");
    await tecla("Escape");
    expect(itens()).toHaveLength(5);
  });

  it("o fim conta o que foi feito, e o que ficou para depois volta", async () => {
    const { passar } = await cena();
    await m!.clicar("Uma por vez");
    await tecla("ArrowRight");
    for (let i = 0; i < 4; i++) await tecla("Backspace");
    expect(h1()).toBe("Falta 1 que você deixou para depois");
    await m!.clicar("Ver agora");
    passar(75_000);
    await m!.clicar("Abrir a Semana");
    expect(m!.textos()).toContain("Os 5 em 1 min 15 s: 1 decidido, 4 descartados de hoje.");
    await m!.clicar("Voltar ao Agora");
    expect(h1()).toBe("5 esperam você");
  });

  it("Enter com o foco num botão é só o clique dele, e segurar a tecla não decide a fila", async () => {
    const { abertos } = await cena();
    await m!.clicar("Uma por vez");
    await tecla("Enter", {}, m!.botao("Deixar para depois"));
    await tecla("ArrowRight", { repeat: true });
    expect([h1(), abertos]).toEqual(["A fila da semana", []]);
  });

  it("o navegador que não abre não conta como feito", async () => {
    const { mao } = await cena();
    mao.abrirNoNavegador = async () => Promise.reject(new Error("x"));
    await m!.clicar("Uma por vez");
    await tecla("Enter");
    expect(h1()).toBe("A fila da semana");
    expect(m!.textos()).toContain("O navegador não abriu.");
  });

  it("o que foi resolvido fora sai da fila na leitura seguinte", async () => {
    const { trocas, ler } = await cena();
    await m!.clicar("Uma por vez");
    trocas["/hoje/fecho"] = ok(VAZIO["/hoje/fecho"]);
    // A passada não lê sozinha: a leitura é da página, que segue montada.
    await ler();
    expect(h1()).toBe("2 entregas para aceitar");
  });
});

describe("Fechar o dia neste computador", () => {
  async function comSessoes() {
    const mao = maoDeEnsaio({ arquivos: { [`${BRAIN}/envios/a-enviar/peca/LEIA.txt`]: "x" } });
    const bancada = new Bancada(mao, () => AGORA, undefined, async () => {});
    const abrir = async (nome: string, estado: EstadoDaSessao) => {
      const s = await bancada.abrir({ programa: "claude", pasta: BRAIN, nome });
      bancada.mudarEstado(s.id, estado);
      return s;
    };
    return { mao, bancada, abrir };
  }

  it("o plano separa o que faz, o que fica e o que segue rodando, sem mexer em nada", async () => {
    const { mao, bancada, abrir } = await comSessoes();
    await abrir("Trabalha", "trabalhando");
    await abrir("Pergunta", "pediu-permissao");
    await abrir("Terminou", "terminou");
    const antes = mao.ensaio.sinais.length;
    const plano = await lerPlano(bancada);
    expect(plano.rodando.map((s) => s.nome)).toEqual(["Trabalha"]);
    expect(plano.fica.map((l) => l.titulo)).toEqual(expect.arrayContaining(["Espera a sua resposta: Pergunta", "2 envios a sair"]));
    expect(plano.faz).toHaveLength(1);
    expect([mao.ensaio.sinais.length, bancada.abertas().length]).toEqual([antes, 3]);
  });

  it("faz só o marcado, e quem voltou a trabalhar entre o plano e o botão não se toca", async () => {
    const { bancada, abrir } = await comSessoes();
    const pronta = await abrir("Pronta", "livre");
    pronta.paraContinuarAntes = [];
    const parada = await abrir("Parada", "livre");
    parada.paraContinuarAntes = undefined;
    const outra = await abrir("Outra", "livre");
    outra.paraContinuarAntes = [];
    const plano = await lerPlano(bancada);
    expect(plano.faz.map((l) => l.acao.tipo)).toEqual(["fechar", "fechar", "pedir-passagem"]);
    bancada.mudarEstado(outra.id, "trabalhando");
    const pedidos: string[] = [];
    const r = await arrumar(bancada, { entregar: async (id) => (pedidos.push(id), "entregue") }, plano.faz);
    expect([r, pedidos]).toEqual([{ fechadas: 1, pedidas: 1, ficaram: ["Outra"] }, [parada.id]]);
    expect(bancada.abertas().map((s) => s.nome).sort()).toEqual(["Outra", "Parada"]);
    expect(fraseDoResultado(r)).toBe("1 sessão fechada e 1 passagem pedida. Ficou como estava: Outra.");
  });

  it("sem sessão, a folha diz que não há nada, e Esc volta", async () => {
    await cena({ ensaio: { repos: [] } as OpcoesDoEnsaio });
    await m!.clicar("Fechar o dia");
    expect(m!.botao("Arrumar este computador").disabled).toBe(true);
    await tecla("Escape");
    expect(h1()).toBe("5 esperam você");
  });
});

it("com o modo avançado, a sessão que pergunta entra no alto e o botão vai até ela", async () => {
  const { bancada } = await cena({ avancado: true });
  await act(async () => {
    const s = await bancada.abrir({ programa: "claude", pasta: BRAIN, nome: "Peça A" });
    bancada.mudarEstado(s.id, "pediu-permissao");
  });
  await m!.esperar();
  expect(itens()[0]).toMatch(/^sessao-/);
  await m!.clicar("Responder na sessão: Peça A pergunta");
  expect(q("[data-item]")).toBeNull();
});
