// Responder do Agora com um toque, só com a cara nova ligada: a espera com Desfazer, uma gravação só, o que a
// pessoa vê quando não foi, e o servidor de mentira que lembra o que gravaram nele.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { API_DE_ENSAIO, maoDeEnsaio, quadroComRespostas, servidorDeEnsaio, WEB_DE_ENSAIO } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-11-20T14:05:00-03:00");
let m: Montado | null = null;
beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => {
  m?.desmontar();
  m = null;
  vi.useRealTimers();
});

const rotaDe = (p: Pedido) => p.url.slice(API_DE_ENSAIO.length).split("?")[0];
type Troca = Resposta | ((p: Pedido) => Resposta);

async function cena(caraNova: boolean, trocas: Record<string, Troca> = {}) {
  const mao = maoDeEnsaio();
  const servidor = quadroComRespostas(AGORA);
  const servir = (p: Pedido) => servidorDeEnsaio(p, AGORA, servidor);
  mao.ensaio.conta.responder = (p) => {
    const t = trocas[`${p.metodo} ${rotaDe(p)}`] ?? trocas["*"];
    return typeof t === "function" ? t(p) : (t ?? servir(p));
  };
  const bancada = new Bancada(mao, () => AGORA, undefined, async () => {});
  m = await montar(<App mao={mao} bancada={bancada} preferencias={preferenciasNaMemoria({ modoAvancado: false, caraNova })} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  const passar = async (ms: number) => {
    await act(async () => void vi.advanceTimersByTime(ms));
    await m!.esperar();
  };
  const gravacoes = () => mao.ensaio.conta.pedidos.filter((p) => p.metodo !== "GET" && rotaDe(p) !== "/auth/login").map((p) => [p.metodo, rotaDe(p), JSON.parse(p.corpo ?? "null")]);
  /** O que a web leria agora no mesmo servidor. */
  const naWeb = (rota: string) => JSON.parse((servir({ metodo: "GET", url: API_DE_ENSAIO + rota, cabecalhos: {} }) as { corpo: string }).corpo).data;
  return { mao, bancada, trocas, passar, gravacoes, naWeb };
}

const q = (s: string) => m!.raiz.querySelector(s);
const itens = () => Array.from(m!.raiz.querySelectorAll("[data-item]")).map((x) => x.getAttribute("data-item"));
const linha = (id: string) => (q(`[data-item="${id}"]`) ?? q(`[data-cartao="${id}"]`)) as HTMLElement;
const botoes = (id: string) => Array.from(linha(id).querySelectorAll("button")).map((b) => b.textContent);
const apoio = (id: string) => linha(id).querySelector("[role=status]")?.textContent;
const FOLGA = "Folga de Rui Prado: 29/11 a 30/11";

describe("com a cara nova", () => {
  const abrir = async (trocas?: Record<string, Troca>) => {
    const c = await cena(true, trocas);
    for (const b of Array.from(m!.raiz.querySelectorAll("button")).filter((x) => /^Ver mais/.test(x.textContent ?? ""))) await act(async () => b.click());
    await m!.esperar();
    return c;
  };

  it("a folga e a enquete entram na lista, com os botões na linha; o que não cabe abre a web", async () => {
    await abrir();
    expect([...itens()].sort()).toEqual(["enquete-e-1", "enquete-e-2", "folga-f-1", "folga-f-2", "hoje-cartoes", "hoje-chamados", "hoje-dinheiro", "review-ATELIE", "review-LOJA", "voltou-t-3"]);
    expect([botoes("folga-f-1"), botoes("enquete-e-1"), botoes("enquete-e-2"), botoes("review-ATELIE"), botoes("hoje-dinheiro")]).toEqual([["Aprovar", "Recusar", "Abrir"], ["Na sede", "Na praia", "Tanto faz"], ["Abrir a enquete"], ["Aceitar", "Abrir"], ["Abrir a Semana"]]);
    expect(linha("folga-f-1").textContent).toContain("2 dias corridos.");
    // O botão cheio segue sendo o de abrir: nenhuma resposta é empurrada.
    expect(m!.raiz.querySelectorAll(".agora-respostas .primario")).toHaveLength(0);
  });

  it("um toque: espera 10 s, sai uma vez, some da lista e aparece na web", async () => {
    const { passar, gravacoes, naWeb, bancada } = await abrir();
    const antes = itens().length;
    await m!.clicar(`Aprovar: ${FOLGA}`);
    expect([apoio("folga-f-1"), botoes("folga-f-1"), gravacoes(), itens().length]).toEqual(["Aprova em 10 segundos.", ["Desfazer"], [], antes]);
    await passar(9_900);
    expect(gravacoes()).toEqual([]);
    await passar(200);
    expect(gravacoes()).toEqual([["PATCH", "/absences/f-1/decide", { approve: true }]]);
    expect(itens()).not.toContain("folga-f-1");
    expect([itens().length, bancada.recadoAtual?.texto]).toEqual([antes - 1, "A folga de Rui Prado foi aprovada."]);
    expect(naWeb("/absences/f-1").ausencia.status).toBe("APROVADA");
    expect(naWeb("/absences/pending").map((f: { id: string }) => f.id)).toEqual(["f-2"]);
  });

  it("Desfazer antes de sair: nada vai à API, e tudo volta como estava", async () => {
    const { passar, gravacoes, naWeb } = await abrir();
    const antes = linha("folga-f-1").outerHTML;
    await m!.clicar(`Recusar: ${FOLGA}`);
    await passar(5_000);
    await m!.clicar(`Desfazer: ${FOLGA}`);
    expect(linha("folga-f-1").outerHTML).toBe(antes);
    await passar(60_000);
    expect([gravacoes(), naWeb("/absences/f-1").ausencia.status]).toEqual([[], "PENDENTE"]);
  });

  it("a enquete e a entrega também saem uma vez, e a web as mostra", async () => {
    const { passar, gravacoes, naWeb } = await abrir();
    await m!.clicar("Na praia: O encontro do mês: onde vai ser?");
    await m!.clicar("Aceitar: Cartaz da oficina de sábado");
    await passar(10_000);
    expect(gravacoes()).toEqual([["PUT", "/team-polls/e-1/answer", { answers: { q1: "o2" } }], ["PATCH", "/tasks/t-4/status", { status: "FEITO" }]]);
    expect([naWeb("/team-polls/e-1").myAnswer.answers, naWeb("/tasks/t-4").status]).toEqual([{ q1: "o2" }, "FEITO"]);
    for (const id of ["enquete-e-1", "review-ATELIE"]) expect(itens()).not.toContain(id);
    expect(q('[data-cartao="entrega-t-4"]')).toBeNull();
  });

  it("sem resposta do servidor: a pessoa vê que não se sabe, o item fica, e só a leitura nova resolve", async () => {
    const { passar, gravacoes, trocas, bancada } = await abrir({ "PATCH /absences/f-1/decide": { falhaDeRede: "x" } });
    await m!.clicar(`Aprovar: ${FOLGA}`);
    await passar(10_000);
    expect(apoio("folga-f-1")).toMatch(/^Não dá para saber se a resposta foi gravada/);
    expect([botoes("folga-f-1"), bancada.recadoAtual?.erro, gravacoes().length]).toEqual([["Ler de novo"], true, 1]);
    await passar(60_000);
    expect(gravacoes()).toHaveLength(1);
    delete trocas["PATCH /absences/f-1/decide"];
    await m!.clicar(`Ler de novo: ${FOLGA}`);
    expect([apoio("folga-f-1"), botoes("folga-f-1")]).toEqual(["A resposta não foi gravada. Pode responder de novo.", ["Aprovar", "Recusar", "Abrir"]]);
    await m!.clicar(`Aprovar: ${FOLGA}`);
    await passar(10_000);
    expect(itens()).not.toContain("folga-f-1");
  });

  it("recusada pelo servidor ou sem rede: nada fica marcado como feito", async () => {
    const { passar, trocas, gravacoes } = await abrir({ "PATCH /absences/f-1/decide": { status: 403, corpo: "{}" } });
    await m!.clicar(`Aprovar: ${FOLGA}`);
    await passar(10_000);
    expect([apoio("folga-f-1"), botoes("folga-f-1")]).toEqual(["O seu papel não alcança isso. Nada foi alterado.", ["Aprovar", "Recusar", "Abrir"]]);
    trocas["GET /team-polls/e-1"] = { falhaDeRede: "x" };
    await m!.clicar("Na sede: O encontro do mês: onde vai ser?");
    await passar(10_000);
    expect([itens().includes("enquete-e-1"), gravacoes().length]).toEqual([true, 1]);
    expect(apoio("enquete-e-1")).toBe("Sem conexão: nada foi enviado.");
    await m!.clicar(/^Ler de novo$/);
    expect([apoio("folga-f-1"), apoio("enquete-e-1")]).toEqual(["2 dias corridos. Detalhes na web.", "Enquete de Ana Luz. Fecha em 23/11 às 18h00."]);
  });

  it("outra pessoa decidiu enquanto esperava: nada sai, e a lista se acerta", async () => {
    const { passar, gravacoes, mao, bancada } = await abrir();
    await m!.clicar(`Aprovar: ${FOLGA}`);
    await mao.conta.http.pedir({ metodo: "PATCH", url: `${API_DE_ENSAIO}/absences/f-1/decide`, cabecalhos: {}, corpo: '{"approve":false}' });
    await passar(10_000);
    expect([gravacoes().length, bancada.recadoAtual?.texto, itens().includes("folga-f-1")]).toEqual([1, "Folga de Rui Prado. O pedido já foi recusado. Nada foi enviado.", false]);
  });

  it("o foco segue no lugar: quem respondeu pelo teclado cai no Desfazer", async () => {
    await abrir();
    m!.botao(`Recusar: ${FOLGA}`).focus();
    await m!.clicar(`Recusar: ${FOLGA}`);
    expect(document.activeElement?.textContent).toBe("Desfazer");
    await m!.clicar(`Desfazer: ${FOLGA}`);
    expect(document.activeElement?.textContent).toBe("Aprovar");
  });

  it("dinheiro só abre a web, e responder não depende do endereço dela", async () => {
    const { mao, gravacoes } = await abrir();
    await m!.clicar("Abrir a Semana: A fila da semana");
    await m!.clicar(`Abrir o pedido: ${FOLGA}`);
    expect([mao.ensaio.abertos, gravacoes()]).toEqual([[`${WEB_DE_ENSAIO}/financeiro/semana`, `${WEB_DE_ENSAIO}/time?ausencia=f-1`], []]);
  });

  it("trocar de página não cancela; sair da conta cancela e diz", async () => {
    const { passar, gravacoes, bancada } = await abrir();
    await m!.clicar(`Aprovar: ${FOLGA}`);
    await m!.clicar("Quadro");
    await passar(10_000);
    expect([gravacoes().length, bancada.recadoAtual?.texto]).toEqual([1, "A folga de Rui Prado foi aprovada."]);
    await m!.clicar("Agora");
    await m!.clicar("Aprovar: Férias de Ana Luz: 20/12 a 29/12");
    await m!.clicar("Lia Pereira");
    await m!.clicar("Sair da conta");
    await passar(10_000);
    expect([gravacoes().length, bancada.recadoAtual?.texto]).toEqual([1, "A sua conta saiu antes de a resposta sair: nada foi enviado."]);
  });

  it("fechar o app no meio da espera manda agora; sem confirmação, a janela fica", async () => {
    const { mao, gravacoes, trocas, bancada } = await abrir({ "PATCH /absences/f-1/decide": { falhaDeRede: "x" } });
    const sair = vi.spyOn(mao, "sair");
    const pedirParaSair = async () => {
      await act(async () => void window.dispatchEvent(new Event("tenancy:sair")));
      await m!.esperar();
    };
    await m!.clicar(`Aprovar: ${FOLGA}`);
    await pedirParaSair();
    expect([gravacoes().length, sair.mock.calls.length, bancada.recadoAtual?.erro]).toEqual([1, 0, true]);
    delete trocas["PATCH /absences/f-1/decide"];
    await m!.clicar(`Ler de novo: ${FOLGA}`);
    await m!.clicar("Na sede: O encontro do mês: onde vai ser?");
    await pedirParaSair();
    expect([gravacoes().length, sair.mock.calls.length]).toEqual([2, 1]);
  });
});

describe("com mais de uma entrega na mesma linha", () => {
  it("cada uma se aceita na sua, em Do Quadro, e aceitar uma não mexe na outra", async () => {
    const duas = ["a", "b"].map((id) => ({ id, title: `Entrega ${id}`, kind: "TAREFA", status: "REVIEW", archived: false, sourceKey: null, reviewSentAt: null, product: { line: { slug: "ATELIE" } } }));
    const doServidor = (id: string) => (p: Pedido): Resposta => {
      const c = duas.find((x) => x.id === id)!;
      if (p.metodo === "PATCH") c.status = JSON.parse(p.corpo!).status;
      return { status: 200, corpo: JSON.stringify({ data: c }) };
    };
    const { passar, gravacoes } = await cena(true, {
      "GET /tasks": () => ({ status: 200, corpo: JSON.stringify({ data: duas.filter((c) => c.status === "REVIEW") }) }),
      ...Object.fromEntries(["a", "b"].flatMap((id) => [[`GET /tasks/${id}`, doServidor(id)], [`PATCH /tasks/${id}/status`, doServidor(id)]])),
    });
    expect([botoes("review-ATELIE"), botoes("entrega-a"), botoes("entrega-b")]).toEqual([["Ver as 2"], ["Aceitar", "Abrir"], ["Aceitar", "Abrir"]]);
    await m!.clicar("Aceitar: Entrega b");
    expect([botoes("entrega-a"), botoes("entrega-b")]).toEqual([["Aceitar", "Abrir"], ["Desfazer"]]);
    await passar(10_000);
    expect(gravacoes()).toEqual([["PATCH", "/tasks/b/status", { status: "FEITO" }]]);
    expect(botoes("review-ATELIE")).toEqual(["Aceitar", "Abrir"]);
  });
});

describe("com a cara nova desligada, nada muda", () => {
  const SO_DO_RESPONDER = /^\/(absences|team-polls)/;
  const lidas = (mao: Awaited<ReturnType<typeof cena>>["mao"]) => mao.ensaio.conta.pedidos.map(rotaDe).filter((r) => SO_DO_RESPONDER.test(r));
  const daLista = () => Array.from(m!.raiz.querySelectorAll(".agora-item button")).map((b) => b.textContent);

  it("nenhum botão de responder, e a folga e a enquete nem são lidas", async () => {
    const { mao, gravacoes } = await cena(false);
    await m!.clicar(/^Ler de novo$/);
    expect([...new Set(mao.ensaio.conta.pedidos.map(rotaDe))].sort()).toEqual(["/agenda/compromissos", "/auth/me", "/finance/semanas", "/hoje/fecho", "/tasks", "/tasks/review/blocos"]);
    expect([...itens()].sort()).toEqual(["hoje-cartoes", "hoje-chamados", "hoje-dinheiro", "review-ATELIE", "review-LOJA", "voltou-t-3"]);
    expect([...daLista()].sort()).toEqual(["Abrir a Semana", "Abrir o Suporte", "Abrir o cartão", "Ver a entrega", "Ver as 2", "Ver os cartões"]);
    expect([q(".agora-respostas"), q(".agora-responde"), q("[data-cartao]"), gravacoes()]).toEqual([null, null, null, []]);
  });

  it("ligar traz o que se responde; desligar tira, e o que esperava não sai", async () => {
    const { mao, passar, gravacoes, bancada, naWeb } = await cena(false);
    const antes = m!.raiz.querySelector(".conteudo")!.innerHTML;
    const trocarDeCara = async () => {
      await m!.clicar("Ajustes");
      await m!.clicar("Cara nova");
      await m!.clicar("Agora");
    };
    await trocarDeCara();
    await m!.clicar(/^Ver mais/);
    expect(itens()).toContain("folga-f-1");
    await m!.clicar(`Aprovar: ${FOLGA}`);
    await trocarDeCara();
    expect(bancada.recadoAtual?.texto).toBe("Com a cara nova desligada, não se responde daqui: o que esperava não foi enviado.");
    const n = lidas(mao).length;
    await m!.clicar(/^Ler de novo$/);
    await passar(60_000);
    expect([gravacoes(), naWeb("/absences/f-1").ausencia.status, lidas(mao).length - n]).toEqual([[], "PENDENTE", 0]);
    expect(m!.raiz.querySelector(".conteudo")!.innerHTML).toBe(antes);
  });
});
