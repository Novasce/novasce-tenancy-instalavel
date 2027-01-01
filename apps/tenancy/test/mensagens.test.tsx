// As Mensagens na tela: servidor falso, relógio parado, a janela na frente quando o teste diz.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { discoDasMensagens, soDasNotas } from "../src/mensagens/guarda";
import { API_DE_ENSAIO, maoDeEnsaio, novoQuadroDeEnsaio, servidorDeEnsaio, WEB_DE_ENSAIO } from "../src/mao/ensaio";
import { rascunhosNaMemoria } from "@novasce/notas";
import { CARA, criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-12-30T14:05:00-03:00");
const REDE: Resposta = { falhaDeRede: "x" };
const NOVA = "POST /conversas/cv-ana/mensagens";
let m: Montado | null = null;
let frente = true;
beforeEach(() => {
  frente = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => frente);
});
afterEach(() => {
  m?.desmontar();
  m = null;
  vi.restoreAllMocks();
});

const rotaDe = (p: Pedido) => p.url.slice(API_DE_ENSAIO.length).split("?")[0];
const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data }) });
type Troca = Resposta | ((p: Pedido) => Resposta | Promise<Resposta>);

async function cena(trocas: Record<string, Troca> = {}, de: { rascunhos?: Map<string, string[]>; quadro?: ReturnType<typeof novoQuadroDeEnsaio>; semConta?: boolean } = {}) {
  const mao = maoDeEnsaio({ semConta: de.semConta });
  for (const [k, l] of de.rascunhos ?? []) mao.ensaio.rascunhos.set(k, l);
  const quadro = de.quadro ?? novoQuadroDeEnsaio(AGORA);
  mao.ensaio.conta.responder = (p) => {
    const t = trocas[`${p.metodo} ${rotaDe(p)}`] ?? trocas[rotaDe(p)] ?? (rotaDe(p).startsWith("/auth/") ? undefined : trocas["*"]);
    return typeof t === "function" ? t(p) : (t ?? servidorDeEnsaio(p, AGORA, quadro));
  };
  const bancada = new Bancada(mao, () => AGORA, undefined, async () => {});
  m = await montar(<App mao={mao} bancada={bancada} preferencias={preferenciasNaMemoria(CARA)} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  await m.clicar("Mensagens");
  const pedidos = mao.ensaio.conta.pedidos;
  return {
    mao, trocas, pedidos, quadro,
    servir: (p: Pedido) => servidorDeEnsaio(p, AGORA, quadro),
    gravou: (fim: string) => pedidos.filter((p) => p.metodo === "POST" && rotaDe(p).endsWith(fim)).map((p) => [rotaDe(p), JSON.parse(p.corpo!)]),
  };
}

const q = <E extends HTMLElement>(s: string) => m!.raiz.querySelector<E>(s);
const pagina = () => q("[data-pagina=mensagens]")!;
const linhas = () => Array.from(m!.raiz.querySelectorAll<HTMLElement>("[data-conversa]"));
const estado = () => [q("[data-regiao=msg-lugar] [data-regiao=estado]")?.dataset.estado, q("[data-regiao=estado] strong")?.textContent];
const aviso = () => q(".msg-aviso")?.textContent;
const caixa = () => q<HTMLTextAreaElement>("textarea")!;
const falas = () => Array.from(m!.raiz.querySelectorAll<HTMLElement>("[data-mensagem]"));
const evento = async (nome: string) => {
  await act(async () => void window.dispatchEvent(new Event(nome)));
  await m!.esperar();
};
async function abrir(id: string) {
  await act(async () => q(`[data-conversa="${id}"]`)!.click());
  await m!.esperar();
}

describe("a lista", () => {
  it("mostra os grupos, o que espera a pessoa e só lê; os filtros recortam aqui", async () => {
    const { gravou } = await cena();
    expect(Array.from(m!.raiz.querySelectorAll(".msg-lista h2")).map((x) => x.textContent)).toEqual(["Linhas", "Produtos", "Diretas", "Grupos", "De fora da empresa", "Arquivadas"]);
    expect(q(".msg-topo [role=status]")?.textContent).toBe("3 esperam você");
    expect(estado()).toEqual(["vazio", "Escolha uma conversa"]);
    await m!.clicar("Não lidas");
    expect(linhas().map((x) => x.dataset.conversa)).toEqual(["cv-atelie", "cv-vitrine", "cv-ana", "cv-padaria"]);
    await m!.digitar(q<HTMLInputElement>("input[type=search]")!, "atelie");
    expect(linhas().map((x) => x.dataset.conversa)).toEqual(["cv-atelie"]);
    await m!.digitar(q<HTMLInputElement>("input[type=search]")!, "nada disso");
    expect(q(".msg-lista")?.textContent).toBe("Nenhuma conversa com este filtro.");
    expect(gravou("")).toEqual([]);
  });

  it("vazio, sem rede, erro e sem permissão dizem cada um o que é; o 403 diz o porquê e a conta segue", async () => {
    const de = async (r: Troca) => {
      m?.desmontar();
      await cena({ "/conversas": r });
      return [...estado(), q("[data-regiao=estado] p")?.textContent];
    };
    expect((await de(ok({ conversas: [], menu: 0 }))).slice(0, 2)).toEqual(["vazio", "Nenhuma conversa ainda"]);
    expect((await de(REDE)).slice(0, 2)).toEqual(["offline", "Sem conexão"]);
    expect(await de({ status: 500, corpo: "" })).toEqual(["erro", "Não deu para ler", "Isso não quer dizer que não há mensagens: quer dizer que não deu para ler. Tente de novo."]);
    expect(await de({ status: 403, corpo: '{"code":"MODULO_DESLIGADO"}' })).toEqual(["sem-permissao", "Você não alcança isto", "As Mensagens não estão ligadas na sua empresa. Quem administra pode ligar."]);
    expect(m!.temBotao("Lia Pereira")).toBe(true);
    let soltar: (r: Resposta) => void = () => {};
    expect((await de(() => new Promise((f) => (soltar = f)))).slice(0, 2)).toEqual(["carregando", "Lendo as mensagens"]);
    soltar(REDE);
  });

  it("sem conta, pede para entrar e nenhum pedido sai", async () => {
    const { pedidos } = await cena({}, { semConta: true });
    expect(estado()).toEqual(["sem-permissao", "Entre para ver as Mensagens"]);
    expect(pedidos.filter((p) => rotaDe(p).startsWith("/conversas"))).toEqual([]);
  });

  it("a rede cai com tudo na tela: fica, dizendo de quando é; ao voltar, atualiza sozinha", async () => {
    const { trocas } = await cena();
    await abrir("cv-ana");
    trocas["*"] = REDE;
    await evento("online");
    expect([linhas().length, falas().length]).toEqual([9, 3]);
    for (const onde of [".msg-leitura", ".msg-situacao"]) expect(q(onde)?.textContent).toBe("Sem conexão. Lido às 14h05, pode ter mudado");
    delete trocas["*"];
    await evento("online");
    for (const onde of [".msg-leitura", ".msg-situacao"]) expect(q(onde)?.textContent).toBe("Atualizado às 14h05");
  });

  it("aberto sem rede, com a conta ainda por conferir, enche sozinho quando a rede volta", async () => {
    const { trocas } = await cena({ "/auth/me": REDE, "*": REDE });
    expect([estado()[0], linhas().length]).toEqual(["offline", 0]);
    delete trocas["/auth/me"];
    delete trocas["*"];
    await evento("online");
    expect(linhas().length).toBe(9);
  });

  it("em Não lidas, a que se abre continua na lista", async () => {
    await cena();
    await m!.clicar("Não lidas");
    await abrir("cv-ana");
    expect(linhas().map((x) => x.dataset.conversa)).toContain("cv-ana");
    await abrir("cv-atelie");
    expect(linhas().map((x) => x.dataset.conversa)).not.toContain("cv-ana");
  });

  it("as setas andam pela lista", async () => {
    await cena();
    linhas()[0].focus();
    for (const key of ["ArrowDown", "ArrowDown", "ArrowUp"]) await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
    expect((document.activeElement as HTMLElement).dataset.conversa).toBe("cv-loja");
  });
});

describe("a conversa", () => {
  it("abrir com a janela na frente marca como lida até a última que se vê; a lista acompanha", async () => {
    const { gravou } = await cena();
    await abrir("cv-ana");
    expect(gravou("/lido")).toEqual([["/conversas/cv-ana/lido", { ate: new Date(AGORA - 19 * 60_000).toISOString() }]]);
    expect(q('[data-conversa="cv-ana"] .contador')?.textContent).toBe("");
    expect(q("[data-regiao=msg-cabeca]")?.textContent).toContain("A IA de Ana Luz lê esta conversa");
    expect(document.activeElement).toBe(caixa());
  });

  it("com a janela atrás não marca; quando ela vem para a frente, marca", async () => {
    const { gravou } = await cena();
    frente = false;
    await abrir("cv-ana");
    expect([falas().length, gravou("/lido")]).toEqual([3, []]);
    frente = true;
    await evento("focus");
    expect(gravou("/lido").length).toBe(1);
  });

  it("lendo o passado, a que chega não marca nem puxa a tela; o botão leva ao fim, e aí marca", async () => {
    const c = await cena();
    await abrir("cv-atelie");
    const rolo = q("[data-regiao=msg-rolo]")!;
    Object.defineProperties(rolo, { scrollHeight: { value: 2000, configurable: true }, clientHeight: { value: 400, configurable: true } });
    rolo.scrollTop = 100;
    await act(async () => void rolo.dispatchEvent(new Event("scroll")));
    const antes = c.gravou("/lido").length;
    const comMais = (p: Pedido): Resposta => {
      const r = JSON.parse((c.servir(p) as { corpo: string }).corpo);
      r.data.mensagens.push({ ...r.data.mensagens.at(-1), id: "m-nova", texto: "Cheguei agora", em: new Date(AGORA).toISOString() });
      return { status: 200, corpo: JSON.stringify(r) };
    };
    c.trocas["GET /conversas/cv-atelie/mensagens"] = comMais;
    await m!.clicar("Ler de novo");
    expect([falas().at(-1)?.textContent?.includes("Cheguei agora"), rolo.scrollTop, c.gravou("/lido").length - antes]).toEqual([true, 100, 0]);
    expect(m!.botao("Há mensagens novas abaixo").hidden).toBe(false);
    rolo.scrollTop = 1600;
    await act(async () => void rolo.dispatchEvent(new Event("scroll")));
    await m!.esperar();
    expect([m!.botao("Há mensagens novas abaixo").hidden, c.gravou("/lido").at(-1)]).toEqual([true, ["/conversas/cv-atelie/lido", { ate: new Date(AGORA).toISOString() }]]);
  });

  it("a resposta que também foi ao canal abre o fio pela mãe, aqui e na web", async () => {
    const c = await cena();
    c.trocas["GET /conversas/cv-ana/mensagens"] = (p) => {
      const r = JSON.parse((c.servir(p) as { corpo: string }).corpo);
      r.data.mensagens.push({ id: "m-resposta", em: new Date(AGORA).toISOString(), kind: "GENTE", autor: { id: "p-ana", name: "Ana Luz" }, texto: "Eu abro, e aviso aqui também.", parentId: "m-mae", tambemNoCanal: true, respostas: null });
      return { status: 200, corpo: JSON.stringify(r) };
    };
    c.trocas["GET /conversas/mensagens/m-resposta/fio"] = { status: 400, corpo: '{"message":"O fio abre pela mãe."}' };
    c.trocas["GET /conversas/mensagens/m-mae/fio"] = ok({ mae: { id: "m-mae", em: new Date(AGORA - 60_000).toISOString(), kind: "GENTE", autor: { id: "p-rui", name: "Rui Prado" }, texto: "Quem abre?" }, respostas: [] });
    await abrir("cv-ana");
    await act(async () => Array.from(falas().at(-1)!.querySelectorAll("button")).find((b) => b.textContent === "Abrir o fio")!.click());
    await m!.esperar();
    expect(falas().map((x) => x.querySelector(".msg-texto")?.textContent)).toEqual(["Quem abre?"]);
    await m!.clicar("Abrir no Tenancy web");
    expect(c.mao.ensaio.abertos).toEqual([`${WEB_DE_ENSAIO}/conversas/cv-ana?fio=m-mae`]);
  });

  it("texto hostil aparece como texto; o link só abre no clique, no navegador", async () => {
    const mau = '<img src=x onerror="alert(1)"> [clique](javascript:alert(1)) https://exemplo.invalid/a';
    const { mao } = await cena({ "GET /conversas/cv-ana/mensagens": ok({ conversa: null, temMais: false, mensagens: [{ id: "h", em: new Date(AGORA).toISOString(), kind: "GENTE", autor: { id: "p-ana", name: mau }, texto: mau, anexos: [{ id: "a", nome: mau, tamanho: 1, url: "javascript:alert(1)" }], citacao: { id: "z", autor: mau, texto: mau } }] }) });
    await abrir("cv-ana");
    expect(q(".msg-texto")?.textContent).toBe(mau);
    expect([pagina().querySelector("img"), pagina().querySelector("a"), mao.ensaio.abertos]).toEqual([null, null, []]);
    expect(q<HTMLButtonElement>(".msg-anexo")!.disabled).toBe(true);
    await m!.clicar("https://exemplo.invalid/a");
    await m!.clicar("Abrir no Tenancy web");
    expect(mao.ensaio.abertos).toEqual(["https://exemplo.invalid/a", `${WEB_DE_ENSAIO}/conversas/cv-ana`]);
  });

  it("de fora da empresa e arquivada só se leem, com o caminho para a web", async () => {
    const { gravou, mao } = await cena();
    for (const [id, motivo] of [["cv-padaria", "Esta conversa sai da empresa: aqui ela só se lê. Responda no Tenancy web."], ["cv-feira", "Conversa arquivada: ninguém escreve."]]) {
      await abrir(id);
      expect([falas().length, caixa().disabled, caixa().placeholder, m!.botao("Enviar").disabled, m!.botao("Responder").disabled]).toEqual([1, true, motivo, true, true]);
    }
    await abrir("cv-padaria");
    await m!.clicar("Abrir no Tenancy web");
    expect(mao.ensaio.abertos).toEqual([`${WEB_DE_ENSAIO}/conversas/cv-padaria`]);
    expect(gravou("").filter(([r]) => String(r).includes("cv-padaria"))).toEqual([]);
  });

  it("a conversa que saiu do alcance não deixa nada dela na tela", async () => {
    const c = await cena();
    await abrir("cv-ana");
    c.trocas["GET /conversas/cv-ana/mensagens"] = { status: 404, corpo: "{}" };
    await m!.clicar("Ler de novo");
    expect(estado()).toEqual(["sem-permissao", "Você não alcança isto"]);
    expect(q("[data-regiao=msg-lugar]")?.textContent).not.toMatch(/Ana Luz|lista de tamanhos|16h/);
  });
});

describe("escrever", () => {
  it("dois cliques mandam uma vez; a mensagem entra e a caixa limpa", async () => {
    const { gravou } = await cena();
    await abrir("cv-ana");
    await m!.digitar(caixa(), "Pode mandar.");
    await act(async () => (m!.botao("Enviar").click(), m!.botao("Enviar").click()));
    await m!.esperar();
    expect(gravou("/mensagens")).toEqual([["/conversas/cv-ana/mensagens", { text: "Pode mandar.", clientKey: expect.stringMatching(/^[0-9a-f-]{36}$/) }]]);
    expect([caixa().value, falas().at(-1)?.textContent, aviso()]).toEqual(["", expect.stringMatching(/^Você.*Pode mandar\./), "Ctrl+Enter envia."]);
    expect(q('[data-conversa="cv-ana"]')?.textContent).toContain("Pode mandar.");
  });

  it("Ctrl+Enter envia, Enter não; responder cita e o fio leva a mãe", async () => {
    const { gravou } = await cena();
    await abrir("cv-atelie");
    await m!.digitar(caixa(), "Levo");
    const tecla = async (o: object) => {
      await act(async () => void caixa().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...o })));
      await m!.esperar();
    };
    await tecla({});
    await tecla({ ctrlKey: true, repeat: true });
    expect(gravou("/mensagens")).toEqual([]);
    await act(async () => Array.from(falas().at(-1)!.querySelectorAll("button")).find((b) => b.textContent === "Responder")!.click());
    expect(q(".msg-citando")?.textContent).toContain("Respondendo a Rui Prado: @Lia Pereira consegue levar a chave?");
    await tecla({ ctrlKey: true });
    expect(falas().at(-1)?.querySelector(".msg-cita")?.textContent).toContain("Rui Prado");
    await m!.clicar("Ver 2 respostas");
    expect(falas().map((x) => x.querySelector(".msg-texto")?.textContent)).toEqual(["Quem abre a oficina no sábado?", "Eu abro.", "Fechado, levo o café."]);
    await m!.digitar(caixa(), "Combinado");
    await m!.clicar("Enviar");
    expect(falas().at(-1)?.textContent).toContain("Combinado");
    const [cita, noFio] = gravou("/mensagens").map(([, b]) => b);
    expect([cita.citaId !== undefined, cita.parentId, noFio.citaId, noFio.parentId !== undefined]).toEqual([true, undefined, undefined, true]);
    await act(async () => void caixa().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(m!.temBotao("Ver 3 respostas")).toBe(true);
  });

  it("a resposta não chega: a tela diz que não sabe, trava, não repete, e Ler de novo responde", async () => {
    const c = await cena();
    await abrir("cv-ana");
    c.trocas[NOVA] = (p) => (c.servir(p), REDE);
    await m!.digitar(caixa(), "Recebi.");
    await m!.clicar("Enviar");
    expect([aviso(), m!.botao("Enviar").disabled, caixa().value]).toEqual(["Não dá para saber se a mensagem foi gravada: a resposta não chegou. Leia de novo antes de mandar outra vez.", true, "Recebi."]);
    await m!.clicar("Ler de novo");
    expect([aviso(), caixa().value, falas().at(-1)?.textContent, c.gravou("/mensagens").length]).toEqual(["A mensagem foi gravada.", "", expect.stringContaining("Recebi."), 1]);
  });

  it("o texto fica ao trocar de conversa, de página e depois de fechar o app", async () => {
    const c = await cena();
    await abrir("cv-ana");
    await m!.digitar(caixa(), "pela metade");
    await abrir("cv-rui");
    expect(caixa().value).toBe("");
    expect(q('[data-conversa="cv-ana"]')?.textContent).toContain("Rascunho: pela metade");
    await m!.clicar("Notas");
    await m!.clicar("Mensagens");
    await abrir("cv-ana");
    expect(caixa().value).toBe("pela metade");
    await m!.digitar(caixa(), "pela metade, e mais");
    // Fechar logo depois da última tecla: o app espera o disco antes de sair.
    await act(async () => void window.dispatchEvent(new Event("tenancy:sair")));
    await m!.ate("o app saiu", () => c.mao.ensaio.saiu);
    m!.desmontar();
    await cena({}, { rascunhos: c.mao.ensaio.rascunhos, quadro: c.quadro });
    await abrir("cv-ana");
    expect(caixa().value).toBe("pela metade, e mais");
    // As notas não tratam o arquivo como delas.
    expect(m!.textos()).not.toMatch(/rascunho não se leu/);
  });

  it("sem disco, fechar o app diz o que se perde e espera a pessoa escolher", async () => {
    const c = await cena();
    await abrir("cv-ana");
    c.mao.rascunhos.comecar = async () => Promise.reject(new Error("disco cheio"));
    await m!.digitar(caixa(), "texto");
    await act(async () => void window.dispatchEvent(new Event("tenancy:sair")));
    await m!.ate("a faixa", () => q("[data-regiao=nao-gravou]"));
    expect(q("[data-regiao=nao-gravou]")?.textContent).toContain("Há mensagem escrita e não enviada que não foi guardada.Disco cheio. Sair agora perde esse texto.");
    expect([c.mao.ensaio.saiu, aviso()]).toEqual([false, "O texto não enviado não coube no disco deste computador: se o Tenancy fechar agora, ele se perde."]);
    await m!.clicar("Sair sem gravar");
    await m!.ate("o app saiu", () => c.mao.ensaio.saiu);
  });

  it("sair da conta tira as conversas da tela e o texto do disco", async () => {
    const { mao } = await cena();
    await abrir("cv-ana");
    await m!.digitar(caixa(), "segredo meu");
    await m!.clicar("Lia Pereira");
    await m!.clicar("Sair da conta");
    await m!.clicar("Mensagens");
    expect(m!.raiz.innerHTML).not.toMatch(/segredo meu|Ana Luz/);
    await m!.ate("o disco acompanhou", () => !JSON.stringify([...mao.ensaio.rascunhos]).includes("segredo meu"));
  });
});

it("a guarda junta o que duas quedas deixaram, separa o torto e não aparece para as notas", async () => {
  const mao = rascunhosNaMemoria(new Map([["mensagens", ["um"]], ["mensagens1", ["dois"]], ["abc123", ["da nota"]]]));
  const { ler } = mao;
  const comTorto = { ...mao, ler: async () => (await ler()).map((r) => ({ ...r, inteiro: r.id !== "mensagens" })) };
  expect((await soDasNotas(comTorto).ler()).map((r) => r.id)).toEqual(["abc123"]);
  const disco = discoDasMensagens(comTorto);
  expect(await disco.ler()).toEqual(["um", "dois"]);
  expect([...mao.linhas]).toEqual([["abc123", ["da nota"]], ["mensagens", ["um", "dois"]]]);
  expect(mao.separados).toEqual(["mensagens"]);
  await disco.gravar([]);
  expect([...mao.linhas.keys()]).toEqual(["abc123"]);
});

it("nenhum texto da tela usa travessão nem ponto do meio", async () => {
  await cena();
  const tudo = [m!.raiz.innerHTML];
  for (const id of ["cv-atelie", "cv-loja", "cv-padaria"]) {
    await abrir(id);
    tudo.push(m!.raiz.innerHTML);
  }
  expect(tudo.join("")).not.toMatch(/[—–·]/);
});
