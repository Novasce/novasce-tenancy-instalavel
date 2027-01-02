// Os cérebros e as habilidades, pela tela: o que se lê do disco, instalar sem gravar por cima,
// o sim antes de um texto sair do Pessoal, e o pedido numa sessão que já estava aberta.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import css from "../src/cerebros/cerebros.css?raw";
import { BRAIN, maoDeEnsaio, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const ATELIE = "/home/lia/Espaços/Ateliê";
const LOJA = "/home/lia/Espaços/Loja";
const skill = (raiz: string, nome: string) => `${raiz}/.agents/skills/${nome}/SKILL.md`;
const MOLDURA = "---\nname: conferir-moldura\ndescription: Confere a medida antes do corte.\n---\n1. Ler a medida\n2. Dizer o que falta\n";
const ARQUIVOS = { [`${ATELIE}/AGENTS.md`]: "# Regras\n", [`${ATELIE}/Notas/Uma.md`]: "x", [`${LOJA}/Preços.md`]: "x", [skill(BRAIN, "conferir-moldura")]: MOLDURA, [`${BRAIN}/.agents/skills/conferir-moldura/tabela.csv`]: "1", [skill(BRAIN, "torta")]: "sem cabeçalho nenhum" };

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

async function cena(o: { ensaio?: OpcoesDoEnsaio; escolhas?: Partial<Escolhas>; antes?: (b: Bancada) => Promise<unknown> } = {}) {
  const mao = maoDeEnsaio({ espacos: [ATELIE, LOJA], arquivos: ARQUIVOS, ...o.ensaio });
  const bancada = new Bancada(mao, () => Date.parse("2026-12-31T10:00:00-03:00"));
  await o.antes?.(bancada);
  m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...o.escolhas })} bancada={bancada} criarTerminal={criarHeadless} semRelogio />);
  if (m.temBotao("Cérebros e habilidades")) await m.clicar("Cérebros e habilidades");
  return { mao, bancada, disco: mao.ensaio.arquivos };
}
const q = (s: string) => m!.raiz.querySelector(s);
const textos = (s: string) => Array.from(m!.raiz.querySelectorAll(s)).map((x) => x.textContent);
const recado = () => q("[data-regiao=recado]")?.textContent ?? "";
async function escolher(rotulo: string, valor: string) {
  const s = q(`[role=dialog] select[aria-label='${rotulo}'], select[aria-label='${rotulo}']`) as HTMLSelectElement;
  await act(async () => {
    s.value = valor;
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await m!.esperar();
}
const habilidades = () => m!.clicar("Aba Habilidades");

describe("os cérebros", () => {
  it("o Pessoal e os espaços, com as notas, as habilidades e as regras de cada um", async () => {
    await cena();
    expect(textos("h1 .uma-linha")).toEqual(["Os seus cérebros.", "O Pessoal e 2 espaços de trabalho, neste computador."]);
    expect(textos("[data-cerebro] strong")).toEqual(["Pessoal", "Ateliê", "Loja"]);
    expect(textos("[data-regiao=conta-do-cerebro]")).toEqual(["5 notas, 2 habilidades", "2 notas, 0 habilidades", "1 nota, 0 habilidades"]);
    expect(textos("[data-cerebro] .cn-pg-fraco")).toEqual([
      "A sessão começa em ~/Brain. Regras para a IA: CLAUDE.md.",
      "A sessão começa em ~/Espaços/Ateliê. Regras para a IA: AGENTS.md.",
      "A sessão começa em ~/Espaços/Loja. Sem arquivo de regras para a IA.",
    ]);
  });

  it("não promete uma tranca que o aplicativo não tem", async () => {
    await cena();
    const t = q("[data-o-que-le]")!.textContent!;
    expect(t).toContain("O Tenancy não tranca as outras pastas");
    expect(t).toContain("o seu Pessoal também");
  });

  it("um toque abre a sessão na pasta dele, com a IA escolhida e sem pedido nenhum", async () => {
    const { mao, bancada } = await cena();
    await m!.clicar("ChatGPT");
    await m!.clicar("Abrir uma sessão: Ateliê");
    expect(bancada.sessoes().map((s) => [s.programa, s.pasta])).toEqual([["codex", ATELIE]]);
    expect([!!q("[data-regiao=cabeca-da-sessao]"), mao.ensaio.pedidos(mao.ensaio.terminais()[0].id)]).toEqual([true, []]);
  });

  it("sem a ferramenta, diz e não abre; um cérebro que não se lê não esconde os outros", async () => {
    const { bancada } = await cena({ ensaio: { clis: { claude: "ausente" } } });
    await m!.clicar("Abrir uma sessão: Pessoal");
    expect([bancada.sessoes().length, recado()]).toEqual([0, expect.stringContaining("O Claude não respondeu neste computador")]);
    m!.desmontar();
    const mao = maoDeEnsaio({ espacos: [ATELIE], arquivos: ARQUIVOS });
    const a = mao.arquivos.arquivos();
    const notas = mao.arquivos.notas();
    mao.arquivos.arquivos = () => Object.assign(Object.create(a), { listar: async (p: string) => (p.startsWith(BRAIN) ? Promise.reject(new Error("sem permissão")) : a.listar(p)) });
    mao.arquivos.notas = () => ({ ...notas, listar: async (r, x) => (r === BRAIN ? Promise.reject(new Error("sem permissão")) : notas.listar(r, x)) });
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true })} bancada={new Bancada(mao)} criarTerminal={criarHeadless} semRelogio />);
    await m.clicar("Cérebros e habilidades");
    expect(textos("[data-regiao=conta-do-cerebro]")).toEqual(["As notas não se contaram (sem permissão), as habilidades não se leram", "2 notas, 0 habilidades"]);
  });
});

describe("as habilidades", () => {
  it("as de cada cérebro e as do aplicativo; a torta aparece como está", async () => {
    await cena();
    await habilidades();
    expect(textos("h1 .uma-linha")).toEqual(["O que a sua IA sabe fazer.", "2 habilidades em 1 cérebro."]);
    expect(textos("[data-grupo] h2")).toEqual(["Pessoal", "Ateliê", "Loja", "Com o aplicativo"]);
    expect(textos("[data-habilidade] strong")).toEqual(["conferir-moldura", "torta", "briefing-do-dia", "briefing-de-vendas"]);
    expect(textos("[data-regiao=estado-da-habilidade]")).toEqual(["2 passos.", "O arquivo não tem o cabeçalho com o nome e a frase.", "5 passos.", "5 passos."]);
    await m!.clicar("Ver: conferir-moldura");
    expect([textos("[role=dialog] ol li"), q("[role=dialog] pre")?.textContent]).toEqual([["Ler a medida", "Dizer o que falta"], MOLDURA]);
    await m!.clicar("Fechar");
    await m!.digitar(q("[aria-label='Procurar uma habilidade']") as HTMLInputElement, "MANHÃ");
    expect(textos("[data-habilidade] strong")).toEqual(["briefing-do-dia", "briefing-de-vendas"]);
  });

  it("instala a do aplicativo e a usa na sessão que já estava aberta, só com os toques", async () => {
    const { mao, bancada, disco } = await cena({ antes: (b) => b.abrir({ programa: "claude", pasta: BRAIN, nome: "Peça A" }) });
    const terminal = mao.ensaio.terminais()[0].id;
    await habilidades();
    expect(m!.botao("Usar: briefing-do-dia").disabled).toBe(true);
    await m!.clicar("Instalar: briefing-do-dia");
    expect(q("[data-destino]")?.textContent).toBe("Vai nascer o arquivo ~/Brain/.agents/skills/briefing-do-dia/SKILL.md");
    expect(disco.ler(skill(BRAIN, "briefing-do-dia"))).toBeNull();
    const vai = q("[role=dialog] .cn-hb-texto")!.textContent;
    await m!.clicar("Instalar");
    expect([disco.ler(skill(BRAIN, "briefing-do-dia")), q("[role=dialog]")]).toEqual([vai, null]);
    expect(q("[data-grupo='Com o aplicativo'] [data-regiao=estado-da-habilidade]")?.textContent).toBe("5 passos. Já está em Pessoal.");
    expect(mao.ensaio.pedidos(terminal)).toEqual([]);
    await m!.clicar("Usar: briefing-do-dia");
    expect(q("[role=radio][aria-checked=true][aria-label='Peça A']")).toBeTruthy();
    await m!.digitar(q("[aria-label='O que mais dizer']") as HTMLTextAreaElement, "Só os de hoje.");
    await m!.esperar();
    const pedido = "Use a habilidade briefing-do-dia (.agents/skills/briefing-do-dia/SKILL.md). Só os de hoje.";
    expect(q("[data-pedido]")?.textContent).toBe(pedido);
    expect(mao.ensaio.pedidos(terminal)).toEqual([]);
    await m!.clicar("Mandar o pedido");
    await m!.ate("o pedido entregue", () => mao.ensaio.pedidos(terminal).length);
    expect([mao.ensaio.pedidos(terminal), mao.ensaio.terminais().length, bancada.sessoes().length]).toEqual([[pedido], 1, 1]);
  });

  it("numa sessão nova, abre no cérebro dela e entrega; numa pasta de dentro, o caminho vai inteiro", async () => {
    const { mao, bancada } = await cena({ antes: (b) => b.abrir({ programa: "codex", pasta: `${BRAIN}/repos/atelie-site`, nome: "Site" }) });
    await habilidades();
    await m!.clicar("Usar: conferir-moldura");
    expect(q("[data-pedido]")?.textContent).toBe(`Use a habilidade conferir-moldura (${skill(BRAIN, "conferir-moldura")}).`);
    await m!.clicar("Uma sessão nova com o Claude");
    await m!.clicar("Mandar o pedido");
    await m!.ate("o pedido na nova", () => mao.ensaio.terminais()[1] && mao.ensaio.pedidos(mao.ensaio.terminais()[1].id).length);
    expect(bancada.sessoes().map((s) => [s.nome, s.pasta])).toEqual([["Site", `${BRAIN}/repos/atelie-site`], ["conferir-moldura", BRAIN]]);
    expect(mao.ensaio.pedidos(mao.ensaio.terminais()[0].id)).toEqual([]);
  });

  it("a sessão de um espaço não é oferecida para uma habilidade do Pessoal", async () => {
    await cena({ antes: (b) => b.abrir({ programa: "claude", pasta: ATELIE, nome: "No Ateliê" }) });
    await habilidades();
    await m!.clicar("Usar: conferir-moldura");
    expect(textos("[role=dialog] [role=radio] .uma-linha")).toEqual(["Uma sessão nova com o Claude", "Uma sessão nova com o ChatGPT", "Uma sessão nova com o Gemini"]);
  });
});

describe("instalar", () => {
  it("do Pessoal para um espaço pede o sim, e trocar de espaço pede de novo; vai só o SKILL.md", async () => {
    const { disco } = await cena();
    await habilidades();
    await m!.clicar("Instalar: conferir-moldura");
    expect(q(".cn-hb-sim")?.textContent).toContain("Este texto sai do seu Pessoal, e quem participa de Ateliê passa a poder ler.");
    expect(q(".cn-hb-outros")?.textContent).toBe("Vai só o SKILL.md. Outro item da pasta dela fica onde está.");
    expect(m!.botao("Instalar").disabled).toBe(true);
    const marcar = () => act(async () => (q(".cn-hb-sim input") as HTMLInputElement).click());
    await marcar();
    expect(m!.botao("Instalar").disabled).toBe(false);
    await escolher("Em qual cérebro", LOJA);
    expect(m!.botao("Instalar").disabled).toBe(true);
    const antes = disco.todos();
    await marcar();
    await m!.clicar("Instalar");
    expect(disco.todos()).toEqual({ ...antes, [skill(LOJA, "conferir-moldura")]: MOLDURA });
    await m!.clicar("Desfazer");
    expect([disco.todos(), recado()]).toEqual([antes, expect.stringContaining("conferir-moldura saiu de Loja.")]);
  });

  it("com o nome ocupado, compara e mostra, e não há o que apertar; igual, diz que já está", async () => {
    const outra = MOLDURA.replace("Ler a medida", "Ler a medida duas vezes");
    const { disco } = await cena({ ensaio: { arquivos: { ...ARQUIVOS, [skill(ATELIE, "conferir-moldura")]: outra, [skill(LOJA, "conferir-moldura")]: MOLDURA } } });
    const antes = disco.todos();
    await habilidades();
    await m!.clicar("Instalar: conferir-moldura");
    expect(q("[data-destino]")?.textContent).toBe("Já existe uma com este nome, e é diferente. Nada se grava por cima.");
    expect([textos("[data-onde=la]"), textos("[data-onde=aqui]")]).toEqual([["- 1. Ler a medida duas vezes"], ["+ 1. Ler a medida"]]);
    await act(async () => (q(".cn-hb-sim input") as HTMLInputElement).click());
    expect(m!.botao("Instalar").disabled).toBe(true);
    await escolher("Em qual cérebro", LOJA);
    expect([q("[data-destino]")?.textContent, m!.botao("Instalar").disabled]).toEqual(["Ela já está lá, igual. Não há o que instalar.", true]);
    expect(disco.todos()).toEqual(antes);
  });

  it("o que nasceu no lugar com a folha aberta fica, e a folha mostra; a que mudou depois não sai no Desfazer", async () => {
    const { disco } = await cena();
    await habilidades();
    await m!.clicar("Instalar: briefing-do-dia");
    disco.gravar(skill(BRAIN, "briefing-do-dia"), "de outro programa\n");
    await m!.clicar("Instalar");
    expect([q("[data-destino]")?.getAttribute("data-destino"), disco.ler(skill(BRAIN, "briefing-do-dia"))]).toEqual(["diferente", "de outro programa\n"]);
    await escolher("Em qual cérebro", LOJA);
    await m!.clicar("Instalar");
    disco.gravar(skill(LOJA, "briefing-do-dia"), "mexi\n");
    await m!.clicar("Desfazer");
    expect([disco.ler(skill(LOJA, "briefing-do-dia")), recado()]).toEqual(["mexi\n", expect.stringContaining("mudou depois de instalada, e ficou em Loja como está")]);
  });

  it("Cancelar e Esc não gravam nada", async () => {
    const { disco } = await cena();
    const antes = disco.todos();
    await habilidades();
    await m!.clicar("Instalar: briefing-do-dia");
    await m!.clicar("Cancelar");
    await m!.clicar("Instalar: briefing-do-dia");
    await act(async () => void q("[role=dialog]")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect([q("[role=dialog]"), disco.todos()]).toEqual([null, antes]);
  });
});

it("com a cara nova ou o modo avançado desligado, a página não existe e a pasta das habilidades nem se lê", async () => {
  for (const escolhas of [{ caraNova: false }, { modoAvancado: false }]) {
    const mao = maoDeEnsaio({ espacos: [ATELIE], arquivos: ARQUIVOS });
    const a = mao.arquivos.arquivos();
    const pedidos: string[] = [];
    mao.arquivos.arquivos = () => new Proxy(a, { get: (alvo, k) => { const f = Reflect.get(alvo, k); return typeof f === "function" ? (...x: unknown[]) => (pedidos.push(x.join(" ")), f.apply(alvo, x)) : f; } });
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...escolhas })} bancada={new Bancada(mao)} criarTerminal={criarHeadless} semRelogio />);
    expect([m.temBotao("Cérebros e habilidades"), pedidos.filter((x) => x.includes(".agents"))]).toEqual([false, []]);
    m.desmontar();
  }
  m = null;
});

it("o estilo só usa os nomes do molde, e nenhum seletor alcança a cara de hoje", () => {
  const limpo = css.replace(/\/\*[\s\S]*?\*\//g, "");
  expect([limpo.length > 500, limpo.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|font-family:/gi)]).toEqual([true, null]);
  expect([...limpo.matchAll(/([^{}]+)\{/g)].flatMap((x) => x[1].split(",")).filter((x) => !/\.cn-/.test(x))).toEqual([]);
});
