// O Quadro na tela: servidor falso, relógio parado, e cada clique manda no máximo um pedido que grava.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { API_DE_ENSAIO, maoDeEnsaio, novoQuadroDeEnsaio, servidorDeEnsaio, WEB_DE_ENSAIO, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-11-20T14:05:00-03:00");
const REDE: Resposta = { falhaDeRede: "x" };
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const rotaDe = (p: Pedido) => p.url.slice(API_DE_ENSAIO.length).split("?")[0];
const ok = (data: unknown, mais: object = {}): Resposta => ({ status: 200, corpo: JSON.stringify({ data, ...mais, message: "ok" }) });

/** `trocas` responde no lugar do ensaio, por "MÉTODO rota", por rota ou "*" (menos a conta). */
async function cena(trocas: Record<string, Resposta | ((p: Pedido) => Resposta | Promise<Resposta>)> = {}, ensaio: OpcoesDoEnsaio = {}) {
  const mao = maoDeEnsaio(ensaio);
  const quadro = novoQuadroDeEnsaio(AGORA);
  mao.ensaio.conta.responder = (p) => {
    const t = trocas[`${p.metodo} ${rotaDe(p)}`] ?? trocas[rotaDe(p)] ?? (rotaDe(p).startsWith("/auth/") ? undefined : trocas["*"]);
    return typeof t === "function" ? t(p) : (t ?? servidorDeEnsaio(p, AGORA, quadro));
  };
  const bancada = new Bancada(mao, () => AGORA, undefined, async () => {});
  m = await montar(<App mao={mao} bancada={bancada} preferencias={preferenciasNaMemoria()} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  await m.clicar("Quadro");
  const pedidos = mao.ensaio.conta.pedidos;
  return {
    mao,
    trocas,
    pedidos,
    servir: (p: Pedido) => servidorDeEnsaio(p, AGORA, quadro),
    gravacoes: () => pedidos.filter((p) => p.metodo !== "GET").map((p) => [p.metodo, rotaDe(p), p.corpo]),
    voltou: async () => {
      await act(async () => void window.dispatchEvent(new Event("online")));
      await m!.esperar();
    },
  };
}

const q = <E extends HTMLElement>(s: string) => m!.raiz.querySelector<E>(s);
const linhas = () => Array.from(m!.raiz.querySelectorAll<HTMLElement>("[data-cartao]"));
const pe = () => q("[data-regiao=quadro-pe] [role=status]")?.textContent;
const leitura = () => q("[data-regiao=quadro-aviso] [role=status]")?.textContent;
const estado = () => [q("[data-pagina=quadro]")?.dataset.estado, q("[data-regiao=estado] strong")?.textContent];
const aviso = () => q("[data-regiao=cartao-acoes] [role=status]")?.textContent;
const coluna = () => q("[data-regiao=cartao-dados] dd")?.textContent;
const caixa = () => q<HTMLTextAreaElement>("textarea")!;
async function escolher(nome: string, valor: string) {
  await act(async () => {
    const s = q<HTMLSelectElement>(`select[aria-label="${nome}"]`)!;
    s.value = valor;
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await m!.esperar();
}
async function abrir(id: string) {
  await act(async () => q(`[data-cartao="${id}"]`)!.click());
  await m!.esperar();
}
async function tecla(key: string) {
  await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
  await m!.esperar();
}

describe("a lista", () => {
  it("abre cheia, com 50 por página, e só lê", async () => {
    const { gravacoes } = await cena();
    expect([linhas().length, pe(), leitura()]).toEqual([50, "1 a 50 de 241", "Atualizado às 14h05"]);
    expect(linhas()[0].textContent).toContain("Trocar a foto de abertura da vitrine");
    expect(m!.botao("Anterior").disabled).toBe(true);
    await m!.clicar("Próxima");
    expect([linhas().length, pe()]).toEqual([50, "51 a 100 de 241"]);
    expect(gravacoes()).toEqual([]);
  });

  it("filtros, vista e linha recortam no servidor; Limpar volta a Tudo", async () => {
    const { pedidos } = await cena();
    const ultima = () => pedidos.filter((p) => p.url.includes("page=")).at(-1)!;
    await m!.clicar("Próxima");
    await escolher("Tipo", "BUG");
    expect(ultima().url).toContain("kind=BUG");
    expect(ultima().url).toContain("page=1&");
    expect(q<HTMLSelectElement>("select[aria-label=Vista]")!.selectedOptions[0].textContent).toBe("Sem nome");
    await escolher("Vista", "v-1");
    expect([q<HTMLSelectElement>("select[aria-label=Produto]")!.value, q<HTMLSelectElement>("select[aria-label=Tipo]")!.value]).toEqual(["pr-3", "BUG"]);
    await escolher("Linha", "LOJA");
    expect(ultima().cabecalhos["X-Linha"]).toBe("LOJA");
    expect(estado()).toEqual(["vazio", "Nenhum cartão com estes filtros"]);
    await m!.clicar("Limpar filtros");
    expect(q<HTMLSelectElement>("select[aria-label=Vista]")!.selectedOptions[0].textContent).toBe("Tudo");
    expect(linhas().length).toBeGreaterThan(0);
  });

  it("a busca espera a pessoa parar de digitar e pede uma vez só", async () => {
    const { pedidos } = await cena();
    const antes = pedidos.length;
    const campo = q<HTMLInputElement>("input[type=search]")!;
    for (const t of ["pad", "padaria", "padaria "]) await m!.digitar(campo, t);
    await m!.ate("a busca saiu", () => pedidos.length > antes);
    expect(pedidos.slice(antes).map((p) => /search=([^&]*)/.exec(p.url)?.[1])).toEqual(["padaria"]);
    expect(campo.value).toBe("padaria ");
  });

  it("vazio, sem rede, erro e sem permissão têm cada um a sua frase", async () => {
    const de = async (r: Resposta) => {
      m?.desmontar();
      await cena({ "/tasks": r });
      return estado();
    };
    expect(await de(ok([], { total: 0, page: 1, pageSize: 50 }))).toEqual(["vazio", "Nenhum cartão aberto"]);
    expect(await de(REDE)).toEqual(["sem-rede", "Sem conexão"]);
    expect(await de({ status: 500, corpo: "" })).toEqual(["erro", "Não deu para carregar os cartões"]);
    expect(await de({ status: 403, corpo: "{}" })).toEqual(["sem-permissao", "O Quadro não é do seu papel nesta linha."]);
  });

  it("a rede cai com a lista na tela: ela fica, dizendo de quando é; ao voltar, atualiza", async () => {
    const { trocas, voltou } = await cena();
    trocas["*"] = REDE;
    await voltou();
    expect([linhas().length, leitura()]).toEqual([50, "Lido às 14h05: não deu para atualizar, pode ter mudado"]);
    delete trocas["*"];
    await voltou();
    expect(leitura()).toBe("Atualizado às 14h05");
  });

  it("aberto sem rede, com a conta ainda por conferir, enche sozinho quando a rede volta", async () => {
    const { trocas, voltou } = await cena({ "/auth/me": REDE, "*": REDE });
    expect([estado(), linhas().length]).toEqual([["sem-rede", "Sem conexão"], 0]);
    delete trocas["/auth/me"];
    delete trocas["*"];
    await voltou();
    expect([linhas().length, pe()]).toEqual([50, "1 a 50 de 241"]);
  });

  it("as setas andam, Enter abre, Esc volta para a mesma linha", async () => {
    await cena();
    linhas()[0].focus();
    await tecla("ArrowDown");
    await tecla("ArrowDown");
    const id = (document.activeElement as HTMLElement).dataset.cartao!;
    expect(id).toBe(linhas()[2].dataset.cartao);
    await abrir(id);
    await tecla("Escape");
    expect((document.activeElement as HTMLElement).dataset.cartao).toBe(id);
  });
});

it("a Review mostra os três blocos, com a prova, e aceitar é no Tenancy web", async () => {
  const { mao, gravacoes } = await cena();
  await m!.clicar("Review");
  expect(Array.from(m!.raiz.querySelectorAll("section h2 span:first-child")).map((x) => x.textContent)).toEqual(["A aceitar, do time, 2", "Devolvidos, 1", "Aceitas em 7 dias, 0"]);
  expect(linhas().map((x) => x.textContent)).toEqual([
    "Página de contatolevada pela IA de Rui, Peçacodigo.exemplo.invalid/…/pull/8",
    "Fotos da vitrinelevada por Rui, Peçasem prova",
    "Etiqueta da peça BAna: Troque o tamanho da letra e mande de novo.Liahá 5 h",
  ]);
  await m!.clicar("Aceitar no Tenancy web");
  expect(mao.ensaio.abertos).toEqual([`${WEB_DE_ENSAIO}/tarefas/review`]);
  await abrir("t-1");
  await m!.clicar("codigo.exemplo.invalid/…/pull/8");
  expect(mao.ensaio.abertos.at(-1)).toBe("https://codigo.exemplo.invalid/loja/site/pull/8");
  expect(gravacoes()).toEqual([]);
});

describe("o cartão aberto", () => {
  it("mostra a descrição com a lista de tarefas, os três últimos comentários e o histórico", async () => {
    const { mao } = await cena();
    await abrir("q-3");
    expect(q("h1")?.textContent).toBe("Botão de pagar some em tela estreita");
    expect(q("section[aria-label=Descrição] h2")?.textContent).toBe("Descrição 2 de 5 feitos");
    expect(Array.from(m!.raiz.querySelectorAll<HTMLInputElement>(".quadro-item input")).every((x) => x.disabled)).toBe(true);
    const fio = () => m!.raiz.querySelectorAll("[data-comentario]").length;
    expect(fio()).toBe(3);
    await m!.clicar("Ver os 2 anteriores");
    expect(fio()).toBe(5);
    expect(q("section[aria-label=Histórico]")?.textContent).toContain("Backlog → Fazendo pela IA de Rui");
    await m!.clicar("Abrir no Tenancy web");
    expect(mao.ensaio.abertos).toEqual([`${WEB_DE_ENSAIO}/tarefas/q-3`]);
  });

  it("mover grava uma vez, a lista acompanha, e Desfazer volta", async () => {
    const { gravacoes } = await cena();
    await abrir("q-3");
    expect(coluna()).toBe("Fazendo");
    await act(async () => {
      const b = m!.botao("Mover para Backlog");
      b.click();
      b.click();
    });
    await m!.esperar();
    expect([gravacoes(), coluna(), aviso()]).toEqual([[["PATCH", "/tasks/q-3/status", '{"status":"BACKLOG"}']], "Backlog", "Foi para Backlog."]);
    await m!.clicar("Desfazer");
    expect([gravacoes().length, coluna(), aviso()]).toEqual([2, "Fazendo", "Voltou para Fazendo."]);
    await m!.clicar("Mover para Backlog");
    await m!.clicar("Voltar ao Quadro");
    expect(q('[data-cartao="q-3"]')?.textContent).toContain("Backlog");
  });

  it("a rede cai no meio de mover: a tela diz que não sabe, trava, não repete, e Ler de novo responde", async () => {
    const c = await cena();
    await abrir("q-3");
    // O servidor gravou, mas a resposta se perdeu.
    c.trocas["PATCH /tasks/q-3/status"] = (p) => (c.servir(p), REDE);
    await m!.clicar("Mover para Backlog");
    expect(aviso()).toBe("Não dá para saber se o cartão foi para Backlog: a resposta não chegou. Leia de novo antes de mover.");
    expect([m!.botao(/^Mover para/).disabled, m!.temBotao("Desfazer"), c.gravacoes().length]).toEqual([true, false, 1]);
    await m!.clicar("Ler de novo");
    expect([aviso(), coluna(), c.gravacoes().length]).toEqual(["A mudança foi gravada: o cartão está em Backlog.", "Backlog", 1]);
  });

  it("comentar vai interno e limpa a caixa; na falha o texto fica, mesmo saindo e voltando", async () => {
    const c = await cena();
    await abrir("q-3");
    expect(m!.botao("Comentar").disabled).toBe(true);
    await m!.digitar(caixa(), "Já avisei o balcão.");
    c.trocas["POST /tasks/q-3/comments"] = { status: 403, corpo: "{}" };
    await m!.clicar("Comentar");
    expect([aviso(), caixa().value]).toEqual(["O seu papel não alcança isso neste cartão. Nada foi alterado.", "Já avisei o balcão."]);
    await m!.clicar("Voltar ao Quadro");
    await m!.clicar("Agora");
    await m!.clicar("Quadro");
    await abrir("q-3");
    expect(caixa().value).toBe("Já avisei o balcão.");
    delete c.trocas["POST /tasks/q-3/comments"];
    await m!.clicar("Comentar");
    expect([aviso(), caixa().value]).toEqual(["Comentário gravado.", ""]);
    expect(m!.raiz.querySelector("[data-comentario]:last-of-type")?.textContent).toContain("Já avisei o balcão.");
    expect(c.gravacoes().at(-1)).toEqual(["POST", "/tasks/q-3/comments", '{"content":"Já avisei o balcão.","visibility":"INTERNAL"}']);
  });

  it("o sócio da linha comenta mas não move, e a tela diz por quê", async () => {
    await cena();
    await escolher("Linha", "LOJA");
    const id = linhas()[0].dataset.cartao!;
    await abrir(id);
    expect(m!.botao(/^Mover para/).disabled).toBe(true);
    expect(aviso()).toBe("O seu papel nesta linha só lê este cartão.");
    await m!.digitar(caixa(), "Oi");
    expect(m!.botao("Comentar").disabled).toBe(false);
  });

  it("texto vindo da API nunca vira página: marcação aparece como texto", async () => {
    const mau = '<img src=x onerror="alert(1)"> [clique](javascript:alert(1))';
    await cena({ "/tasks/q-3": (p) => (p.metodo === "GET" ? ok({ id: "q-3", title: mau, status: "FAZENDO", kind: "TAREFA", description: mau, reviewProof: "javascript:alert(1)", labels: [], assigneeId: null }) : REDE) });
    await abrir("q-3");
    expect(q("h1")?.textContent).toBe(mau);
    expect([m!.raiz.querySelector("[data-pagina=quadro] img"), m!.raiz.querySelector("[data-pagina=quadro] a"), m!.temBotao(/javascript/)]).toEqual([null, null, false]);
  });

  it("cartão que saiu do alcance não deixa nada dele na tela", async () => {
    const c = await cena();
    await abrir("q-3");
    c.trocas["/tasks/q-3"] = { status: 404, corpo: "{}" };
    await m!.clicar("Ler de novo");
    expect(estado()).toEqual(["sem-permissao", "Este cartão não está ao seu alcance"]);
    for (const dele of ["Botão de pagar", "balcão", "Vitrine", "Caderno", "Ana"]) expect(q("[data-pagina=quadro]")?.textContent).not.toContain(dele);
  });
});

it("sair da conta tira os cartões, o filtro e o rascunho", async () => {
  await cena();
  await abrir("q-3");
  await m!.digitar(caixa(), "rascunho meu");
  await m!.clicar("Lia Pereira");
  await m!.clicar("Sair da conta");
  await m!.clicar("Quadro");
  expect(estado()).toEqual(["fora", "Entre para ver o Quadro"]);
  expect(m!.raiz.innerHTML).not.toMatch(/rascunho meu|Botão de pagar/);
});

it("nenhum texto da tela usa travessão nem ponto do meio", async () => {
  await cena();
  const tudo = [m!.raiz.innerHTML];
  await m!.clicar("Review");
  tudo.push(m!.raiz.innerHTML);
  await abrir("t-1");
  tudo.push(m!.raiz.innerHTML);
  expect(tudo.join("")).not.toMatch(/[—–·]/);
});
