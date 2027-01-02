// Do cartão nasce a sessão, só com a cara nova: Começar, o cartão em Fazendo, a pergunta do fim e o Fechar o dia.
// O servidor de mentira lembra o que gravaram nele; nada se grava sem o toque da pessoa.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import type { Elo } from "../src/agora/elos";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { API_DE_ENSAIO, maoDeEnsaio, servidorDeEnsaio, WEB_DE_ENSAIO } from "../src/mao/ensaio";
import { CODIGO_DA_QUEDA } from "../src/mao/host";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-11-20T14:05:00-03:00");
const PESSOA_DE_ENSAIO = JSON.parse((servidorDeEnsaio({ metodo: "GET", url: `${API_DE_ENSAIO}/auth/me`, cabecalhos: {} }) as { corpo: string }).corpo).data as { id: string; linhas: { papel: string }[] };
let m: Montado | null = null;
beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => {
  m?.desmontar();
  m = null;
  vi.useRealTimers();
});

const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data, message: "ok" }) });
const umCartao = (id: string, title: string, status: string, mais: object = {}) => ({ id, title, kind: "TAREFA", status, archived: false, sourceKey: null as string | null, dueAt: null, assigneeId: PESSOA_DE_ENSAIO.id, product: { line: { slug: "ATELIE" } }, ...mais });

async function cena(o: { caraNova?: boolean; modoAvancado?: boolean; guardados?: Elo[]; pessoa?: object; cartoes?: ReturnType<typeof umCartao>[]; semIa?: boolean } = {}) {
  const mao = maoDeEnsaio();
  const cartoes = o.cartoes ?? [umCartao("a", "Foto da vitrine", "BACKLOG"), umCartao("b", "Cartaz da porta", "FAZENDO"), umCartao("f", "Cobrar a fatura", "BACKLOG", { sourceKey: "invoice_overdue:1" }), umCartao("z", "Mesa nova", "BACKLOG")];
  const trocas: Record<string, Resposta> = {};
  let fechadoEm: string | null = null;
  const servir = (p: Pedido): Resposta => {
    const [rota, query = ""] = p.url.slice(API_DE_ENSAIO.length).split("?");
    if (trocas[`${p.metodo} ${rota}`]) return trocas[`${p.metodo} ${rota}`];
    if (rota === "/auth/me") return ok({ ...PESSOA_DE_ENSAIO, ...o.pessoa });
    if (rota === "/hoje/fecho") return ok({ dia: "2026-11-20", itens: [], fechadoEm });
    if (rota === "/tasks/review/blocos") return ok({ devolvidos: [] });
    if (rota === "/tasks") return ok(query.includes("assigneeId=") ? cartoes.filter((c) => c.status === "BACKLOG" || c.status === "FAZENDO") : []);
    const c = cartoes.find((x) => rota === `/tasks/${x.id}` || rota === `/tasks/${x.id}/status`);
    if (!c) return servidorDeEnsaio(p, AGORA);
    if (p.metodo === "PATCH") c.status = JSON.parse(p.corpo!).status;
    return ok(c);
  };
  mao.ensaio.conta.responder = servir;
  if (o.semIa) for (const k of ["claude", "codex", "agy"]) mao.ensaio.clis[k] = "ausente";
  const bancada = new Bancada(mao, () => AGORA, undefined, async () => {});
  let guardados: unknown = o.guardados ?? null;
  const guardaDosElos = { ler: () => guardados, gravar: (e: Elo[]) => void (guardados = structuredClone(e)) };
  m = await montar(<App mao={mao} bancada={bancada} guardaDosElos={guardaDosElos} preferencias={preferenciasNaMemoria({ modoAvancado: o.modoAvancado ?? true, caraNova: o.caraNova ?? true })} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  const passar = async (ms: number) => {
    // Em passos: a entrega do pedido olha a tela várias vezes.
    for (let falta = ms; falta > 0; falta -= 500) {
      await act(async () => void vi.advanceTimersByTime(Math.min(500, falta)));
      await m!.esperar();
    }
  };
  const gravacoes = () => mao.ensaio.conta.pedidos.filter((p) => p.metodo !== "GET" && !p.url.endsWith("/auth/login")).map((p) => `${p.metodo} ${p.url.slice(API_DE_ENSAIO.length)} ${p.corpo}`);
  const encerrar = async (id: string) => {
    await act(async () => void bancada.encerrar([id]));
    await passar(4_000);
  };
  const irAoAgora = async () => m!.clicar("Agora");
  return { mao, bancada, passar, gravacoes, trocas, cartoes, encerrar, irAoAgora, guardados: () => (guardados ?? []) as Elo[], fecharNaWeb: () => void (fechadoEm = "2026-11-20T16:40:00.000Z") };
}

const q = (s: string) => m!.raiz.querySelector(s);
const linha = (id: string) => q(`[data-cartao="meu-${id}"]`) as HTMLElement;
const botoes = (id: string) => Array.from(linha(id).querySelectorAll("button")).map((b) => b.textContent);
const diz = (id: string) => linha(id).querySelector("[role=status]")?.textContent;
const noPe = () => q(".pe-da-janela")?.textContent ?? "";
const PARA_FAZENDO = 'PATCH /tasks/a/status {"status":"FAZENDO"}';
const PARA_FEITO = 'PATCH /tasks/a/status {"status":"FEITO"}';

describe("Começar", () => {
  it("só nos cartões que nasceram à mão; o de fatura abre a web", async () => {
    const { mao, bancada, gravacoes } = await cena();
    expect([botoes("a"), botoes("b"), botoes("f")]).toEqual([["Começar", "Abrir"], ["Começar", "Abrir"], ["Abrir o cartão"]]);
    expect([diz("a"), diz("b"), linha("z"), m!.textos().includes("Há mais cartões seus no Quadro.")]).toEqual(["Em Backlog.", "Em Fazendo.", null, true]);
    await m!.clicar("Abrir o cartão: Cobrar a fatura");
    expect([mao.ensaio.abertos, bancada.sessoes().length, gravacoes()]).toEqual([[`${WEB_DE_ENSAIO}/tarefas/f`], 0, []]);
  });

  it("um clique abre a sessão com o nome do cartão, entrega o pedido e, dez segundos depois, leva a Fazendo", async () => {
    const { bancada, mao, passar, gravacoes, irAoAgora, guardados } = await cena();
    await m!.clicar("Começar: Foto da vitrine");
    expect([bancada.sessoes().map((s) => s.nome), q("[data-regiao=cabeca-da-sessao] .nome")?.textContent]).toEqual([["Foto da vitrine"], "Foto da vitrine"]);
    expect([noPe(), gravacoes()]).toEqual(["O cartão vai para Fazendo em 10 segundos.Desfazer", []]);
    await passar(10_500);
    expect(gravacoes()).toEqual([PARA_FAZENDO]);
    const recebido = mao.ensaio.terminais().flatMap((t) => t.pedidos);
    expect([recebido.length, recebido[0].startsWith("Vamos fazer: Foto da vitrine\n")]).toEqual([1, true]);
    expect(guardados()).toEqual([{ sessao: bancada.sessoes()[0].id, criadaEm: AGORA, cartao: "a", pessoa: PESSOA_DE_ENSAIO.id, fase: "aberta" }]);
    await irAoAgora();
    expect([diz("a"), botoes("a")]).toEqual(["Em Fazendo.", ["Abrir a sessão", "Abrir"]]);
    await passar(60_000);
    expect(gravacoes()).toHaveLength(1);
  });

  it("dois cliques seguidos abrem uma sessão só", async () => {
    const { bancada, passar } = await cena();
    const b = m!.botao("Começar: Foto da vitrine");
    await act(async () => (b.click(), b.click()));
    await passar(1_000);
    expect(bancada.sessoes()).toHaveLength(1);
  });

  it("Desfazer: nada sai, a sessão fica, e dá para levar depois", async () => {
    const { bancada, passar, gravacoes, irAoAgora } = await cena();
    await m!.clicar("Começar: Foto da vitrine");
    await m!.clicar("Desfazer");
    await passar(20_000);
    expect([gravacoes(), bancada.abertas().length]).toEqual([[], 1]);
    await irAoAgora();
    expect([diz("a"), botoes("a")]).toEqual(["Em Backlog.", ["Levar para Fazendo", "Abrir a sessão"]]);
    await m!.clicar("Levar para Fazendo: Foto da vitrine");
    await passar(10_500);
    expect(gravacoes()).toEqual([PARA_FAZENDO]);
  });

  it("já em Fazendo: só abre a sessão", async () => {
    const { bancada, passar, gravacoes } = await cena();
    await m!.clicar("Começar: Cartaz da porta");
    await passar(12_000);
    expect([bancada.sessoes().length, gravacoes()]).toEqual([1, []]);
  });

  it("sem IA no computador: diz, nada abre e o cartão não se mexe", async () => {
    const { bancada, passar, gravacoes } = await cena({ semIa: true });
    await m!.clicar("Começar: Foto da vitrine");
    await passar(12_000);
    expect([bancada.sessoes().length, gravacoes(), bancada.recadoAtual?.erro]).toEqual([0, [], true]);
  });

  it("sem o papel de mover cartão, ou sem as sessões à vista, não há Começar", async () => {
    const soLe = PESSOA_DE_ENSAIO.linhas.map((l) => ({ ...l, papel: "SOCIO" }));
    await cena({ pessoa: { linhas: soLe } });
    expect(botoes("a")).toEqual(["Abrir o cartão"]);
    m!.desmontar();
    await cena({ modoAvancado: false });
    expect(botoes("a")).toEqual(["Abrir o cartão"]);
  });
});

describe("o fim da sessão", () => {
  const ateOFim = async (o?: Parameters<typeof cena>[0]) => {
    const c = await cena(o);
    await m!.clicar("Começar: Foto da vitrine");
    await c.passar(10_500);
    await c.encerrar(c.bancada.sessoes()[0].id);
    return c;
  };

  it("pergunta na página da sessão e no Agora; sem resposta, o cartão fica", async () => {
    const { passar, gravacoes, irAoAgora } = await ateOFim();
    expect(noPe()).toBe("Foto da vitrineA sessão terminou. O cartão vai para Feito?Ainda nãoLevar para Feito");
    await irAoAgora();
    expect([diz("a"), botoes("a")]).toEqual(["A sessão terminou. O cartão vai para Feito?", ["Levar para Feito", "Ainda não"]]);
    await passar(120_000);
    expect(gravacoes()).toEqual([PARA_FAZENDO]);
    // Nas outras páginas a pergunta não cobre o que a pessoa usa.
    await m!.clicar("Notas");
    expect(noPe()).not.toContain("Feito?");
  });

  it("Levar para Feito: espera, grava uma vez e sai da lista", async () => {
    const { passar, gravacoes, irAoAgora, guardados } = await ateOFim();
    await irAoAgora();
    await m!.clicar("Levar para Feito: Foto da vitrine");
    expect([diz("a"), botoes("a"), gravacoes().length]).toEqual(["O cartão vai para Feito em 10 segundos.", ["Desfazer"], 1]);
    await passar(10_500);
    expect([gravacoes(), linha("a"), guardados()]).toEqual([[PARA_FAZENDO, PARA_FEITO], null, []]);
  });

  it("Desfazer volta à pergunta; Ainda não encerra a pergunta, e o cartão segue em Fazendo", async () => {
    const { passar, gravacoes, irAoAgora, bancada } = await ateOFim();
    await irAoAgora();
    await m!.clicar("Levar para Feito: Foto da vitrine");
    await m!.clicar("Desfazer: Foto da vitrine");
    await passar(12_000);
    expect(botoes("a")).toEqual(["Levar para Feito", "Ainda não"]);
    await m!.clicar("Ainda não: Foto da vitrine");
    expect([bancada.recadoAtual?.texto, gravacoes()]).toEqual(["Certo. O cartão segue em Fazendo, no seu Quadro.", [PARA_FAZENDO]]);
    expect(botoes("a")[0]).not.toBe("Levar para Feito");
  });

  it("a IA acabar uma volta não é o fim: só a sessão fechada pergunta", async () => {
    const { bancada, passar, irAoAgora } = await cena();
    await m!.clicar("Começar: Foto da vitrine");
    await passar(10_500);
    await act(async () => bancada.mudarEstado(bancada.sessoes()[0].id, "terminou"));
    await irAoAgora();
    expect(botoes("a")).toEqual(["Abrir a sessão", "Abrir"]);
  });

  it("cair não é terminar: a que para com erro não pergunta; reaberta e encerrada, pergunta", async () => {
    const { mao, bancada, passar, irAoAgora, encerrar, guardados, gravacoes } = await cena();
    for (const codigo of [1, CODIGO_DA_QUEDA]) {
      await m!.clicar("Começar: Foto da vitrine");
      await passar(10_500);
      const s = bancada.sessoes().at(-1)!;
      await act(async () => mao.ensaio.sair(s.terminal!.id, codigo));
      await m!.esperar();
      expect([guardados().map((e) => e.fase), noPe().includes("Feito?")]).toEqual([["caiu"], false]);
      await irAoAgora();
      expect([diz("a"), botoes("a")]).toEqual(["A sessão parou antes de terminar. O cartão segue em Fazendo.", ["Abrir a sessão", "Abrir"]]);
      await m!.clicar("Fechar o dia");
      await passar(500);
      expect(q('[data-cartao="fecho-a"]')!.textContent).toBe("Foto da vitrineA sessão parou antes de terminar. O cartão segue em Fazendo.");
      await act(async () => bancada.reabrir(s.id));
      expect([guardados()[0].fase, q('[data-cartao="fecho-a"]')!.textContent]).toEqual(["aberta", "Foto da vitrineSegue em Fazendo, com a sessão aberta."]);
      await encerrar(s.id);
      expect(guardados().map((e) => e.fase)).toEqual(["acabou"]);
      await m!.clicar("Agora não");
      await m!.clicar("Ainda não: Foto da vitrine");
      await act(async () => bancada.esquecer(s.id));
      await irAoAgora();
    }
    expect(gravacoes()).toEqual([PARA_FAZENDO]);
  });

  it("a que a pessoa fecha por dentro da CLI terminou, e pergunta", async () => {
    const { mao, bancada, passar } = await cena();
    await m!.clicar("Começar: Foto da vitrine");
    await passar(10_500);
    await act(async () => mao.ensaio.sair(bancada.sessoes()[0].terminal!.id, 0));
    await m!.esperar();
    expect(noPe()).toContain("O cartão vai para Feito?");
  });

  it("quem não fecha em Feito não tem o botão: a entrega é na web", async () => {
    const { irAoAgora } = await ateOFim({ pessoa: { fechaEmFeito: "nenhuma" } });
    expect(noPe()).not.toContain("Feito?");
    await irAoAgora();
    expect([diz("a"), botoes("a").includes("Levar para Feito")]).toEqual(["A sessão terminou. Feito é de quem fecha: entregue na Review, pelo Tenancy web.", false]);
  });

  it("a pergunta sobrevive a fechar o app; a de outra conta não aparece", async () => {
    const elo = (pessoa: string): Elo => ({ sessao: "s-9", criadaEm: 1, cartao: "b", pessoa, fase: "acabou" });
    await cena({ guardados: [elo(PESSOA_DE_ENSAIO.id)] });
    expect(botoes("b")).toEqual(["Levar para Feito", "Ainda não"]);
    m!.desmontar();
    await cena({ guardados: [elo("p-outra")] });
    expect(botoes("b")).toEqual(["Começar", "Abrir"]);
  });
});

describe("sair do app com a sessão do cartão aberta", () => {
  it("não é o fim do trabalho: nada se pergunta, e o elo fica", async () => {
    const { passar, guardados, gravacoes } = await cena();
    await m!.clicar("Começar: Foto da vitrine");
    await passar(10_500);
    await act(async () => void window.dispatchEvent(new Event("tenancy:sair")));
    await m!.esperar();
    await m!.clicar("Encerrar e sair");
    await passar(4_000);
    expect([guardados().map((e) => e.fase), gravacoes()]).toEqual([["aberta"], [PARA_FAZENDO]]);
  });
});

describe("Fechar o dia", () => {
  it("o dia inteiro sem abrir o Quadro: começar, terminar, responder no fecho, e a hora do fecho da web", async () => {
    const { bancada, passar, gravacoes, encerrar, irAoAgora, fecharNaWeb } = await cena();
    await m!.clicar("Começar: Foto da vitrine");
    await passar(10_500);
    await irAoAgora();
    await m!.clicar("Começar: Cartaz da porta");
    await passar(10_500);
    await encerrar(bancada.sessoes().find((s) => s.nome === "Foto da vitrine")!.id);
    await irAoAgora();
    await m!.clicar("Fechar o dia");
    await passar(500);
    const noFecho = (id: string) => q(`[data-cartao="fecho-${id}"]`)!;
    expect(noFecho("a").textContent).toBe("Foto da vitrineA sessão terminou. O cartão vai para Feito?Levar para FeitoAinda não");
    expect(noFecho("b").textContent).toBe("Cartaz da portaSegue em Fazendo, com a sessão aberta.");
    expect(m!.textos()).toContain("O dia do Tenancy se fecha no Tenancy web.");
    await m!.clicar("Levar para Feito: Foto da vitrine");
    fecharNaWeb();
    await passar(10_500);
    expect(gravacoes()).toEqual([PARA_FAZENDO, PARA_FEITO]);
    expect(q('[data-cartao="fecho-a"]')).toBeNull();
    expect(m!.textos()).toContain("O seu dia fechou às 13h40, no Tenancy web.");
  });
});

describe("com a cara nova desligada", () => {
  it("nada se lê a mais, nada aparece, e uma pergunta guardada espera calada", async () => {
    const { mao, gravacoes, guardados } = await cena({ caraNova: false, guardados: [{ sessao: "s-9", criadaEm: 1, cartao: "b", pessoa: PESSOA_DE_ENSAIO.id, fase: "acabou" }] });
    expect(mao.ensaio.conta.pedidos.filter((p) => p.url.includes("assigneeId="))).toEqual([]);
    expect([q("[data-cartao]"), noPe(), gravacoes()]).toEqual([null, "", []]);
    await m!.clicar("Fechar o dia");
    expect([q(".fecho-cartao"), m!.textos().includes("Os cartões das sessões"), guardados().length]).toEqual([null, false, 1]);
  });

  it("desligar com a sessão do cartão aberta: ela segue, e fechá-la não lê nem pergunta nada", async () => {
    const { mao, bancada, passar, encerrar, gravacoes } = await cena();
    await m!.clicar("Começar: Foto da vitrine");
    await passar(3_000);
    await m!.clicar("Ajustes");
    await m!.clicar("Cara nova");
    await m!.clicar("Sessões");
    const pedidos = mao.ensaio.conta.pedidos.length;
    await encerrar(bancada.sessoes()[0].id);
    await passar(12_000);
    expect([mao.ensaio.conta.pedidos.length - pedidos, gravacoes(), noPe().includes("Feito?")]).toEqual([0, [], false]);
  });
});
