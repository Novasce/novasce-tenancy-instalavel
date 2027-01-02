// A cara nova: nasce desligada, troca na hora sem fechar sessão, e o Agora novo diz só o
// que as leituras de hoje dizem. O contraste sai das cores do próprio molde.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import { frasesDoAgora, resumoDaLista, type OQueHa } from "../src/agora/frase";
import { Bancada, type EstadoDaSessao } from "../src/bancada/bancada";
import { altura } from "../src/cara/Frequencia";
import css from "../src/cara/molde.css?raw";
import { DE_FABRICA, preferenciasDoNavegador, preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { API_DE_ENSAIO, BRAIN, maoDeEnsaio, servidorDeEnsaio, WEB_DE_ENSAIO } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-11-20T14:05:00-03:00");
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
  localStorage.clear();
});

const rotaDe = (p: Pedido) => p.url.slice(API_DE_ENSAIO.length).split("?")[0];
const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data, message: "ok" }) });
const VAZIO = { "/hoje/fecho": ok({ dia: "2026-11-20", itens: [] }), "/tasks": ok([]), "/tasks/review/blocos": ok({ devolvidos: [] }) };

type Troca = Resposta | Promise<Resposta>;
async function cena(o: { trocas?: Record<string, Troca>; sessoes?: [string, EstadoDaSessao][]; escolhas?: Partial<Escolhas> } = {}) {
  const mao = maoDeEnsaio();
  const trocas: Record<string, Troca> = { ...o.trocas };
  mao.ensaio.conta.responder = (p) => trocas[rotaDe(p)] ?? trocas["*"] ?? servidorDeEnsaio(p, AGORA);
  const bancada = new Bancada(mao, () => AGORA, undefined, async () => {});
  for (const [nome, estado] of o.sessoes ?? []) bancada.mudarEstado((await bancada.abrir({ programa: "claude", pasta: BRAIN, nome })).id, estado);
  const preferencias = preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...o.escolhas });
  m = await montar(<App mao={mao} bancada={bancada} preferencias={preferencias} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  const ler = async () => {
    await act(async () => void window.dispatchEvent(new Event("online")));
    await m!.esperar();
  };
  return { mao, bancada, preferencias, trocas, ler };
}

const q = (s: string) => m!.raiz.querySelector(s);
const todos = (s: string) => Array.from(m!.raiz.querySelectorAll(s));
const frases = () => todos("h1 .uma-linha").map((x) => x.textContent);
const itens = () => todos("[data-item]").map((x) => x.getAttribute("data-item"));
const numero = () => q("[data-regiao=contador-agora]")?.textContent;
const escolherLinha = async (slug: string) => {
  const seletor = q("select[aria-label=Linha]") as HTMLSelectElement;
  await act(async () => {
    seletor.value = slug;
    seletor.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await m!.esperar();
};

describe("o interruptor", () => {
  it("nasce desligado, fica guardado neste computador e um valor torto conta como desligado", () => {
    expect(DE_FABRICA.caraNova).toBe(false);
    const p = preferenciasDoNavegador();
    expect(p.ler().caraNova).toBe(false);
    p.gravar({ ...DE_FABRICA, caraNova: true });
    expect(preferenciasDoNavegador().ler().caraNova).toBe(true);
    localStorage.setItem("tenancy.escolhas", '{"caraNova":"sim"}');
    expect(p.ler().caraNova).toBe(false);
  });

  it("desligado, a janela é a de hoje, sem nenhuma peça da nova", async () => {
    await cena({ escolhas: { caraNova: false } });
    expect(q(".janela")!.outerHTML.startsWith('<div class="janela">')).toBe(true);
    expect([!!q(".lateral"), !!q(".agora"), todos(".cara, [class^=cn-], [class*=' cn-'], canvas").length]).toEqual([true, true, 0]);
  });

  it("liga e desliga na hora: as sessões, os terminais e a página seguem os mesmos", async () => {
    const { mao, bancada, preferencias } = await cena({ sessoes: [["Peça A", "trabalhando"]], escolhas: { caraNova: false, tema: "escuro" } });
    const terminal = bancada.sessoes()[0].terminal!.id;
    await m!.clicar("Ajustes");
    const pagina = q("[data-pagina=ajustes]");
    expect(document.documentElement.dataset.tema).toBe("escuro");
    await m!.clicar("Cara nova");
    expect([!!q(".cn-menu"), !!q(".lateral"), preferencias.ler().caraNova]).toEqual([true, false, true]);
    expect(q("[data-pagina=ajustes]")).toBe(pagina);
    // Só há a versão clara: o tema escolhido espera, sem se perder.
    expect([document.documentElement.dataset.tema, preferencias.ler().tema, bancada.escuro, m!.botao("Escuro").disabled]).toEqual(["claro", "escuro", false, true]);
    await m!.clicar("Cara nova");
    expect([!!q(".cn-menu"), !!q(".lateral"), document.documentElement.dataset.tema, bancada.escuro]).toEqual([false, true, "escuro", true]);
    expect(q("[data-pagina=ajustes]")).toBe(pagina);
    expect([bancada.sessoes()[0].terminal!.id, mao.ensaio.vivo(terminal), mao.ensaio.sinais]).toEqual([terminal, true, []]);
  });
});

describe("a janela nova", () => {
  it("leva a todas as páginas: a que já mudou abre inteira na cara nova, e a outra, com o desenho de hoje", async () => {
    await cena();
    const paginas = { Quadro: "quadro", Notas: "notas", Mensagens: "mensagens", Agentes: "agentes", "Para continuar": "para-continuar", Envios: "envios", "Trabalho fora da main": "fora-da-main", Relatório: "relatorio", Ajustes: "ajustes", "Lia Pereira": "conta" };
    // O que falta juntar e as horas são abas de O que a IA fez, já na cara nova.
    const mudaram = ["notas", "mensagens", "para-continuar", "envios", "fora-da-main", "relatorio", "ajustes"];
    for (const [nome, id] of Object.entries(paginas)) {
      await m!.clicar(nome);
      expect(q("[data-pagina]")?.getAttribute("data-pagina")).toBe(id);
      const mudou = mudaram.includes(id);
      // Inteira ou nada: a classe está na raiz da página, e uma vez só.
      expect([id, q("main")!.className, q("main > .cara") !== null, todos("main .cara").length, todos(".cn-menu [aria-current]").length]).toEqual([id, mudou ? "conteudo clara" : "conteudo", mudou, Number(mudou), 1]);
      // Os Ajustes não têm frequência: nada neles trabalha.
      expect(todos("main canvas").length).toBe(Number(mudou && id !== "ajustes"));
    }
    await m!.clicar("Agora");
    expect(q("main")!.className).toBe("conteudo clara");
  });

  it("toda página que se desenha com a cara nova tem o fundo claro, também as sessões e as três que só existem nela", async () => {
    await cena({ sessoes: [["Peça A", "trabalhando"]] });
    const visto: Record<string, [string, boolean]> = {};
    for (const nome of ["Agora", "Sessões", "Notas", "Mensagens", "Para continuar", "Envios", "Trabalho fora da main", "Relatório", "O que a IA fez", "Rotinas", "Máquinas", "Quadro", "Agentes", "Ajustes"]) {
      await m!.clicar(nome);
      // A classe da página nova e o fundo claro andam juntos: uma sem a outra é meia página.
      visto[q("[data-pagina]")!.getAttribute("data-pagina")!] = [q("main")!.className, q("main > .cara") !== null];
    }
    const nova = ["conteudo clara", true];
    const deHoje = ["conteudo", false];
    expect(visto).toEqual({ agora: nova, bancada: nova, notas: nova, mensagens: nova, "para-continuar": nova, envios: nova, "fora-da-main": nova, relatorio: nova, "o-que-a-ia-fez": nova, rotinas: nova, maquinas: nova, quadro: deHoje, agentes: deHoje, ajustes: nova });
  });

  it("sem o modo avançado, nem o menu nem o Agora falam de sessão", async () => {
    await cena({ sessoes: [["Peça A", "pediu-permissao"]], escolhas: { modoAvancado: false } });
    expect(todos("[data-regiao=navegacao] button").map((b) => b.getAttribute("aria-label"))).toEqual(["Agora", "Quadro", "Notas", "Mensagens", "Agentes"]);
    expect(m!.temBotao("Nova sessão")).toBe(false);
    expect(frases()).toEqual(["Cinco coisas esperam você.", "Sexta-feira, 20 de novembro."]);
    expect(q("main")!.textContent).not.toMatch(/sess(ão|ões)|Peça A/);
  });

  it("não promete o que ainda não existe, e o nome do app é o de hoje", async () => {
    await cena();
    expect(q(".cn-marca")?.textContent).toBe("Tenancy");
    for (const t of ["Cérebros", "Habilidades", "em breve"]) expect(m!.textos()).not.toContain(t);
  });
});

describe("as Mensagens na cara nova", () => {
  it("o item fica entre Notas e Agentes, com ícone, e trocar de cara não perde a conversa aberta nem o que se escreveu", async () => {
    const { mao } = await cena();
    const nomes = () => todos("[data-regiao=navegacao] button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(nomes()).toEqual(["Agora", "Quadro", "Notas", "Mensagens", "Agentes", "Sessões"]);
    await m!.clicar("Mensagens");
    const [item, vizinho] = [m!.botao("Mensagens"), m!.botao("Notas")];
    expect([item.getAttribute("aria-current"), item.className, item.querySelectorAll("svg path").length]).toEqual(["page", vizinho.className, 1]);
    expect([q("[data-pagina]")?.getAttribute("data-pagina"), q("[data-regiao=faixa]")?.textContent]).toEqual(["mensagens", "Mensagens"]);
    const abrir = async () => {
      await act(async () => (q('[data-conversa="cv-ana"]') as HTMLButtonElement).click());
      await m!.esperar();
    };
    await abrir();
    await m!.digitar(q("textarea") as HTMLTextAreaElement, "pela metade");
    for (const menu of [".lateral", ".cn-menu"]) {
      await m!.clicar("Ajustes");
      await m!.clicar("Cara nova");
      await m!.clicar("Mensagens");
      expect([!!q(menu), q("[data-aberta]")?.getAttribute("data-aberta"), (q("textarea") as HTMLTextAreaElement).value]).toEqual([true, "cv-ana", "pela metade"]);
    }
    await m!.clicar("Enviar");
    const mandou = mao.ensaio.conta.pedidos.filter((p) => p.metodo === "POST" && rotaDe(p) === "/conversas/cv-ana/mensagens").map((p) => JSON.parse(p.corpo!).text);
    expect([(q("textarea") as HTMLTextAreaElement).value, mandou]).toEqual(["", ["pela metade"]]);
  });
});

describe("os Envios, uma aba das Mensagens", () => {
  const abas = () => todos("[data-regiao=abas-da-pagina] [role=tab]").map((b) => [b.textContent, b.getAttribute("aria-selected")]);
  const aba = async (id: string) => {
    await act(async () => (q(`[data-regiao=aba-${id}]`) as HTMLButtonElement).click());
    await m!.esperar();
  };

  it("as abas levam de uma à outra com o número de cada uma, e a conversa aberta espera na volta", async () => {
    await cena();
    await m!.clicar("Mensagens");
    // Um para enviar e um para cobrar, pelo que está nas pastas de ensaio.
    expect([q("h1")?.textContent, abas()]).toEqual(["Quem falou com você", [["Conversas3", "true"], ["Envios2", "false"]]]);
    await act(async () => (q('[data-conversa="cv-ana"]') as HTMLButtonElement).click());
    await m!.esperar();
    await m!.digitar(q("textarea") as HTMLTextAreaElement, "pela metade");
    await aba("envios");
    expect([q("h1")?.textContent, q("[data-pagina]")?.getAttribute("data-pagina"), abas().map((x) => x[1])]).toEqual(["O que você tem para mandar", "envios", ["false", "true"]]);
    expect([todos("[data-envio]").length, m!.botao("Envios").getAttribute("aria-current"), todos("[data-conversa]").length]).toEqual([1, "page", 0]);
    await aba("mensagens");
    expect([q("[data-aberta]")?.getAttribute("data-aberta"), (q("textarea") as HTMLTextAreaElement).value]).toEqual(["cv-ana", "pela metade"]);
  });

  it("enviar numa aba acerta o número dela na hora, e desfazer volta", async () => {
    await cena();
    await m!.clicar("Envios");
    await m!.clicar("Enviei");
    if (m!.temBotao("Espera")) await m!.clicar("Espera");
    expect([todos("[data-envio]").length, abas()[1][0]]).toEqual([0, "Envios1"]);
    await m!.clicar("Desfazer");
    expect([todos("[data-envio]").length, abas()[1][0]]).toEqual([1, "Envios2"]);
  });

  it("são deste computador: sem conta e sem rede abrem igual, e as Conversas ficam sem número", async () => {
    await cena({ trocas: { "*": { falhaDeRede: "x" } } });
    await m!.clicar("Envios");
    expect([todos("[data-envio]").length, abas().map((x) => x[0])]).toEqual([1, ["Conversas", "Envios2"]]);
  });

  it("nos Envios só a lista das Conversas se lê, sem abrir nem marcar nenhuma", async () => {
    const { mao } = await cena();
    const antes = mao.ensaio.conta.pedidos.length;
    await m!.clicar("Envios");
    expect(mao.ensaio.conta.pedidos.slice(antes).map((p) => `${p.metodo} ${rotaDe(p)}`)).toEqual(["GET /conversas"]);
    expect(abas()[0][0]).toBe("Conversas3");
  });

  it("sem o modo avançado não há Envios, como hoje: nem aba, nem leitura das pastas", async () => {
    const { mao } = await cena({ escolhas: { modoAvancado: false } });
    const listar = vi.spyOn(mao.ensaio.arquivos, "listar");
    await m!.clicar("Mensagens");
    expect([q("h1")?.textContent, abas(), listar.mock.calls.filter(([p]) => String(p).includes("/envios")).length]).toEqual(["Quem falou com você", [], 0]);
  });

  it("não fala dos e-mails, que o app ainda não tem, e com a cara de hoje não há aba", async () => {
    await cena();
    await m!.clicar("Mensagens");
    expect(q("main")!.textContent).not.toMatch(/e-?mails/i);
    m!.desmontar();
    await cena({ escolhas: { caraNova: false } });
    await m!.clicar("Mensagens");
    expect([q("h1")?.textContent, abas(), todos("main .cara, main [class^=cn-], main canvas").length]).toEqual(["Mensagens", [], 0]);
  });
});

describe("o Agora na cara nova", () => {
  it("junta as sessões, o que espera a pessoa e os cartões, com as mesmas leituras e a mesma ordem", async () => {
    const { mao } = await cena({ sessoes: [["Peça A", "trabalhando"], ["Peça B", "pediu-permissao"], ["Peça C", "terminou"]] });
    expect(frases()).toEqual(["Uma sessão pergunta.", "Uma trabalha, e uma terminou."]);
    expect(q("h1 em")?.textContent).toBe("Uma");
    expect(todos(".cn-fios li").map((x) => x.textContent)).toEqual(["Peça Atrabalhando", "Peça Bpergunta", "Peça Cterminou"]);
    expect(q("[data-regiao=agora-espera]")?.textContent).toBe("Esperam você: duas sessões e cinco coisas da empresaVer mais 2");
    expect(itens().slice(2)).toEqual(["hoje-dinheiro", "review-LOJA", "voltou-t-3"]);
    await m!.clicar("Ver mais 2");
    expect(itens().slice(2)).toEqual(["hoje-dinheiro", "review-LOJA", "voltou-t-3", "hoje-chamados", "hoje-cartoes"]);
    expect(todos("[data-cartao]").map((x) => x.getAttribute("data-cartao")!.split("-")[0])).toEqual(["voltou", "meu", "meu", "meu", "entrega", "entrega"]);
    expect(m!.raiz.querySelectorAll(".cn-agora .primario")).toHaveLength(1);
    const pedidos = mao.ensaio.conta.pedidos.map((p) => `${p.metodo} ${rotaDe(p)}`);
    expect([...new Set(pedidos)].sort()).toEqual(["GET /absences/pending", "GET /agenda/compromissos", "GET /auth/me", "GET /finance/semanas", "GET /hoje/fecho", "GET /tasks", "GET /tasks/review/blocos", "GET /team-polls"]);
  });

  it("os botões levam aonde levam hoje, e nada além de GET sai para a API", async () => {
    const { mao } = await cena();
    for (const b of todos(".cn-dia button, .cn-linha button") as HTMLButtonElement[]) await act(async () => b.click());
    expect(mao.ensaio.abertos.slice(0, 7)).toEqual(["/tarefas/t-oficina", "/financeiro/semana", "/financeiro/semana", "/tarefas/review", "/tarefas/t-3", "/support", "/tarefas?pessoa=eu&de=hoje"].map((r) => WEB_DE_ENSAIO + r));
    expect(mao.ensaio.abertos.slice(7).every((u) => u.startsWith(`${WEB_DE_ENSAIO}/tarefas/`))).toBe(true);
    expect(new Set(mao.ensaio.conta.pedidos.map((p) => p.metodo))).toEqual(new Set(["GET"]));
  });

  it("o clique no fio e no cartão abre a sessão", async () => {
    const { bancada } = await cena({ sessoes: [["Peça A", "livre"], ["Peça B", "pediu-permissao"]] });
    await m!.clicar("Abrir a sessão Peça B, pergunta");
    expect([q("[data-regiao=cabeca-da-sessao] .nome")?.textContent, bancada.sessoes().length]).toEqual(["Peça B", 2]);
    await m!.clicar("Agora");
    await m!.clicar("Abrir a sessão Peça A");
    expect(q("[data-regiao=cabeca-da-sessao] .nome")?.textContent).toBe("Peça A");
  });

  it("'Nada espera você' só quando tudo respondeu", async () => {
    const de = async (trocas: Record<string, Resposta>) => {
      m?.desmontar();
      await cena({ trocas });
      return [frases()[0], q("[data-regiao=estado]")?.getAttribute("data-estado"), q(".cn-sem-cartao")?.textContent];
    };
    expect(await de(VAZIO)).toEqual(["Nada espera você.", "vazio", "Nenhum cartão seu está aberto, nenhum espera o seu aceite e nenhum voltou para você."]);
    expect(await de({ ...VAZIO, "/tasks": { status: 500, corpo: "" } })).toEqual(["O Tenancy não respondeu.", "erro", "Os cartões não vieram nesta leitura."]);
    expect(await de({ ...VAZIO, "/hoje/fecho": { falhaDeRede: "x" } })).toEqual(["Sem conexão.", "offline", "Nenhum cartão seu está aberto, nenhum espera o seu aceite e nenhum voltou para você."]);
    expect((await de({ ...VAZIO, "/hoje/fecho": { status: 403, corpo: "{}" } })).slice(0, 2)).toEqual(["O que é daqui.", "sem-permissao"]);
  });

  it("a rede cai com a lista na tela: tudo fica, com a hora, e os botões do web esperam", async () => {
    const { trocas, ler } = await cena();
    trocas["*"] = { falhaDeRede: "x" };
    await ler();
    expect(itens()).toHaveLength(5);
    expect(q("[data-regiao=agora-aviso] [role=status]")?.textContent).toBe("Sem conexão. O que aparece foi visto às 14h05.");
    expect((todos(".cn-linha button") as HTMLButtonElement[]).every((b) => b.disabled)).toBe(true);
  });

  it("Uma por vez, Fechar o dia e a linha escolhida seguem funcionando", async () => {
    await cena();
    await escolherLinha("LOJA");
    expect(itens()).toEqual(["review-LOJA", "hoje-chamados", "hoje-cartoes"]);
    expect(q(".agora-fora")?.textContent).toBe("Fora de Loja, 2 esperam você: Ateliê 2.");
    expect(todos("[data-cartao]").map((x) => x.getAttribute("data-cartao")!.split("-")[0])).toEqual(["meu", "meu", "meu", "entrega", "entrega"]);
    await m!.clicar("Uma por vez");
    expect(q("[data-modo=uma-por-vez] h1")?.textContent).toBe("2 entregas para aceitar");
    await m!.clicar("Sair");
    await m!.clicar("Fechar o dia");
    expect(q("[data-modo=fechar-o-dia]")).not.toBeNull();
  });

  it("cartões só em outra linha: diz que não há nesta e onde estão, nunca que nenhum espera", async () => {
    const { trocas, ler } = await cena({ trocas: { "/tasks": ok([]) } });
    await escolherLinha("LOJA");
    const semCartao = () => [todos("[data-cartao]").length, q(".cn-sem-cartao")?.textContent];
    expect(semCartao()).toEqual([0, "Nenhum cartão nesta linha. Fora de Loja, 1 espera você: Ateliê 1."]);
    // Com uma das leituras em falta, não dá para dizer nem isso.
    trocas["/tasks"] = { status: 500, corpo: "" };
    await ler();
    expect(semCartao()).toEqual([0, "Os cartões não vieram nesta leitura."]);
    Object.assign(trocas, VAZIO);
    await ler();
    expect(semCartao()).toEqual([0, "Nenhum cartão seu está aberto, nenhum espera o seu aceite e nenhum voltou para você."]);
    await escolherLinha("ATELIE");
    expect(semCartao()[1]).toBe("Nenhum cartão seu está aberto, nenhum espera o seu aceite e nenhum voltou para você.");
  });

  it("sair da conta tira da tela o que veio dela", async () => {
    const { bancada } = await cena({ sessoes: [["Peça A", "livre"]] });
    await m!.clicar("Lia Pereira");
    await m!.clicar("Sair da conta");
    await m!.clicar("Agora");
    expect([frases()[0], itens(), todos("[data-cartao]").length]).toEqual(["Entre para ver o seu dia.", [], 0]);
    // Com uma sessão à espera a lista não está vazia, e os cartões seguem pedindo a conta.
    await act(async () => bancada.mudarEstado(bancada.sessoes()[0].id, "terminou"));
    expect([itens().length, q(".cn-sem-cartao")?.textContent]).toEqual([1, "Entre para ver os seus cartões."]);
    for (const dela of ["R$", "Oficina", "entregas"]) expect(m!.textos()).not.toContain(dela);
  });

  it("texto da API entra como texto, nunca como marcação", async () => {
    await cena({ trocas: { ...VAZIO, "/hoje/fecho": ok({ dia: "2026-11-20", itens: [{ id: "fila", titulo: "<img src=x onerror=alert(1)>", texto: "fica: <b>1</b>" }] }) } });
    expect(m!.textos()).toContain("<img src=x onerror=alert(1)>");
    expect(q("main img, main b")).toBeNull();
  });
});

describe("o número ao lado de Agora", () => {
  const duas: [string, EstadoDaSessao][] = [["Peça A", "trabalhando"], ["Peça B", "pediu-permissao"], ["Peça C", "terminou"]];

  it("conta o mesmo que a tela: as sessões e as coisas da empresa, na linha escolhida", async () => {
    await cena({ sessoes: duas });
    expect([numero(), q("[data-regiao=agora-espera] span")?.textContent]).toEqual(["7", "Esperam você: duas sessões e cinco coisas da empresa"]);
    await escolherLinha("LOJA");
    expect([numero(), itens().length]).toEqual(["5", 5]);
    await m!.clicar("Quadro");
    expect(numero()).toBe("5");
  });

  it("sem o modo avançado conta só a empresa, como a tela", async () => {
    await cena({ sessoes: duas, escolhas: { modoAvancado: false } });
    expect([numero(), itens().length]).toEqual(["5", 5]);
  });

  it("enquanto a empresa não respondeu inteira, não finge que é o total", async () => {
    let soltar: (r: Resposta) => void = () => {};
    await cena({ sessoes: duas, trocas: { ...VAZIO, "/tasks": new Promise((f) => (soltar = f)) } });
    expect([numero(), q("[data-regiao=contador-agora]")?.getAttribute("title")]).toEqual(["2+", "Pelo menos 2: a leitura da empresa ainda não veio inteira."]);
    await act(async () => soltar(ok([])));
    await m!.esperar();
    expect([numero(), q("[data-regiao=contador-agora]")?.getAttribute("title")]).toEqual(["2", null]);
    m!.desmontar();
    // Sem nada contado, o lugar fica vazio: não há zero que se possa afirmar.
    await cena({ trocas: { "*": { falhaDeRede: "x" }, "/auth/me": ok({ id: "p-lia", name: "Lia Pereira", email: "lia@exemplo.invalid", role: "ADMIN", casaAccess: true, linhas: [] }) } });
    expect(numero()).toBe("");
  });

  it("a rede cai depois de lida: o número segue o que está na tela", async () => {
    const { trocas, ler } = await cena({ sessoes: duas });
    trocas["*"] = { falhaDeRede: "x" };
    await ler();
    expect([numero(), frases()[0]]).toEqual(["7", "Uma sessão pergunta."]);
  });

  it("fora da conta não há empresa a esperar: conta as sessões", async () => {
    await cena({ sessoes: duas });
    await m!.clicar("Lia Pereira");
    await m!.clicar("Sair da conta");
    expect(numero()).toBe("2");
  });
});

describe("as frases do alto", () => {
  const de = (o: Partial<OQueHa>) => {
    const f = frasesDoAgora({ estado: o.itens ? "lista" : "vazio", itens: 0, daqui: 0, sessoes: [], ...o });
    return `${f.primeira.join("")} | ${f.segunda}`;
  };
  it("dizem em palavras o que há, no singular e no plural", () => {
    expect(de({})).toBe("Nada espera você. | Nenhuma sessão aberta.");
    expect(de({ sessoes: ["livre", "terminal"] })).toBe("Nada espera você. | Nenhuma sessão trabalha agora.");
    expect(de({ itens: 1, sessoes: ["trabalhando"] })).toBe("Uma coisa espera você. | Uma sessão trabalha.");
    expect(de({ itens: 3, daqui: 2, sessoes: ["terminou", "terminou"] })).toBe("Três coisas esperam você. | Duas sessões terminaram.");
    expect(de({ itens: 12, daqui: 1, sessoes: ["trabalhando", "abrindo", "terminou"] })).toBe("12 coisas esperam você. | Duas sessões trabalham, e uma terminou.");
    expect(de({ itens: 6, daqui: 1, sessoes: ["pediu-permissao"] })).toBe("Uma sessão pergunta. | Da empresa, cinco coisas esperam você.");
    expect(de({ itens: 2, daqui: 2, sessoes: ["pediu-permissao", "pediu-permissao", "trabalhando"] })).toBe("Duas sessões perguntam. | Uma trabalha.");
    expect(de({ itens: 1, daqui: 1, sessoes: ["pediu-permissao"] })).toBe("Uma sessão pergunta. | ");
    expect(de({ itens: 2, sessoes: null })).toBe("Duas coisas esperam você. | ");
    expect([resumoDaLista(0, 0), resumoDaLista(1, 1), resumoDaLista(2, 0)]).toEqual(["O que espera você", "Espera você: uma sessão", "Esperam você: duas coisas da empresa"]);
  });
  it("sem resposta, nenhuma diz que nada espera", () => {
    for (const estado of ["carregando", "sem-rede", "erro", "sem-permissao", "fora"] as const) expect(de({ estado })).not.toContain("Nada");
  });
});

describe("a frequência", () => {
  it("deitada quando descansa, e dentro da linha dela quando acorda", () => {
    for (let n = 0; n < 120; n++) {
      expect(altura(n, 120, 3.7, 0, 0, 7) + 0).toBe(0);
      for (const t of [0, 1.3, 40]) expect(Math.abs(altura(n, 120, t, 2, 1, 7))).toBeLessThanOrEqual(7);
    }
  });
});

describe("o molde", () => {
  const cor = (nome: string) => new RegExp(`--cn-${nome}: (#[0-9a-f]{6});`).exec(css)![1];
  const luz = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a: string, b: string) => {
    const [x, y] = [luz(cor(a)), luz(cor(b))].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  it("todo par de letra e fundo passa de 4,5", () => {
    const pares = [
      ["preto", "branco"], ["preto", "chao"], ["preto", "aberto"], ["preto", "passa"],
      ["chumbo", "branco"], ["chumbo", "chao"], ["chumbo", "passa"], ["chumbo", "aberto"],
      ["fraco", "branco"], ["fraco", "chao"], ["fraco", "passa"], ["fraco", "aberto"], ["chumbo", "verde-claro"],
      ["verde", "branco"], ["verde", "chao"], ["verde", "passa"], ["verde", "aberto"], ["verde", "verde-claro"],
      ["branco", "verde"],
    ];
    expect(pares.map(([a, b]) => `${a} em ${b}: ${contraste(a, b).toFixed(2)}`).filter((x) => Number(x.split(": ")[1]) < 4.5)).toEqual([]);
  });
  it("as páginas de lista só usam os nomes dele: nenhuma cor nem letra solta, e nada fora da cara nova", () => {
    const folhas = import.meta.glob(["../src/*/cara.css", "../src/cara/pagina.css"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    expect(Object.keys(folhas).sort()).toEqual(["../src/cara/pagina.css", "../src/mensagens/cara.css", "../src/notas/cara.css", "../src/pastas/cara.css"]);
    for (const [nome, texto] of Object.entries(folhas)) {
      const limpo = texto.replace(/\/\*[\s\S]*?\*\//g, "");
      expect([nome, limpo.length > 500, limpo.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|font-family:/gi)]).toEqual([nome, true, null]);
      // Todo seletor parte de uma classe que só existe com a cara nova ligada.
      const seletores = [...limpo.matchAll(/([^{}]+)\{/g)].map((x) => x[1].trim()).filter((x) => !x.startsWith("@"));
      expect(seletores.flatMap((x) => x.split(/,(?![^(]*\))/)).filter((x) => !/\.cn-/.test(x))).toEqual([]);
    }
  });
  it("nenhuma folha da cara nova alcança a de hoje: todo seletor diz de qual cara é", () => {
    const folhas = import.meta.glob("../src/cara/*.css", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    expect(Object.keys(folhas).sort()).toEqual(["agora", "ajustes", "escolha", "janela", "molde", "pagina", "sessao"].map((x) => `../src/cara/${x}.css`));
    const soltos = Object.entries(folhas).flatMap(([nome, texto]) => {
      const limpo = texto.replace(/\/\*[\s\S]*?\*\//g, "");
      expect([nome, limpo.length > 500]).toEqual([nome, true]);
      const seletores = [...limpo.matchAll(/([^{};]+)\{/g)].map((x) => x[1].trim()).filter((x) => !/^(@|from$|to$|\d+%)/.test(x));
      return seletores.flatMap((x) => x.split(/,(?![^(]*\))/)).map((x) => `${nome.replace("../src/cara/", "")}: ${x.trim()}`).filter((x) => !/\.cn-|\.cara\b|\[data-cara="nova"\]/.test(x));
    });
    expect(soltos).toEqual([]);
  });
  it("as quatro cores são as da marca, e as letras vêm do pacote com a licença ao lado", () => {
    expect(["branco", "preto", "chumbo", "verde"].map(cor)).toEqual(["#ffffff", "#060808", "#3a4245", "#00666c"]);
    const letras = Object.keys(import.meta.glob("../public/letras/*", { query: "?url" })).map((x) => x.replace("../public", ""));
    const usadas = [...css.matchAll(/url\("([^"]+)"\)/g)].map((x) => x[1]);
    expect([...usadas, "/letras/OFL-instrument-serif.txt", "/letras/OFL-inter-tight.txt"].sort()).toEqual(letras.sort());
  });
});
