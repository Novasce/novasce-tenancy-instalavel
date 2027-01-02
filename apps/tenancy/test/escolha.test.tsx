// A IA escolhe quem responde, na tela: nasce desligada, sugere sem mexer em nada, o toque
// preenche, o que a pessoa fixa vence, o preço só aparece com fonte e o pedido chega à CLI.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Sessao } from "@novasce/relatorio";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import css from "../src/cara/escolha.css?raw";
import { DE_FABRICA, preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { maoDeEnsaio, type ClisDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const AGORA = Date.parse("2027-01-04T12:00:00Z");
const LIGADA: Partial<Escolhas> = { caraNova: true, iaEscolhe: true };
const MODELO = { opus: "claude-opus-5-6", sonnet: "claude-sonnet-5-6" };
/** Sessões de ensaio com um milhão de tokens de entrada cada: o valor sai da tabela do app. */
const sessoes = (familia: keyof typeof MODELO, n: number): Sessao[] =>
  Array.from({ length: n }, (_, i) => ({
    fonte: "claude", id: `${familia}-${i}`, pasta: "/x", trechos: [[AGORA - 7_200_000, AGORA - 3_600_000]], custoGravado: null, ultima: null,
    modelos: { [MODELO[familia]]: { respostas: 9, entrada: 1_000_000, saida: 0, cacheEscrito: 0, cacheLido: 0 } },
  }));

async function cena(escolhas: Partial<Escolhas> = LIGADA, o: { clis?: ClisDeEnsaio; lidas?: Sessao[]; claudeUsou?: number } = {}) {
  const mao = maoDeEnsaio({ clis: o.clis });
  const leituras: string[] = [];
  const arquivo = { fonte: "claude" as const, raiz: "/x", caminho: "/x/a.jsonl", tamanho: 10, mudouEm: AGORA };
  mao.ensaio.registros = {
    listar: async () => (leituras.push("listar"), { arquivos: [arquivo], falhas: [] }),
    ler: async () => ({ leituras: [{ ...arquivo, lido: 10, cabeca: "x", sessoes: o.lidas ?? [] }], falhas: [] }),
    uso: async () => ({
      claude: [{ pasta: "", login: "a", ilegivel: false, limites: { lidoEm: AGORA, login: "a", cincoHoras: null, semana: { usado: o.claudeUsou ?? 20, renovaEm: AGORA + 9e7 } } }],
      codex: { lidoEm: AGORA, login: null, cincoHoras: null, semana: { usado: 6, renovaEm: AGORA + 9e7 } },
    }),
  };
  const bancada = new Bancada(mao, () => AGORA, undefined, (ms) => mao.ensaio.esperar(ms));
  const preferencias = preferenciasNaMemoria({ modoAvancado: true, ...escolhas });
  m = await montar(<App mao={mao} preferencias={preferencias} bancada={bancada} criarTerminal={criarHeadless} semRelogio />);
  await m.clicar("Nova sessão");
  return { mao, bancada, preferencias, leituras };
}

const q = <T extends Element = HTMLElement>(s: string) => m!.raiz.querySelector<T>(s);
const regiao = (nome: string) => q(`[data-regiao=${nome}]`)?.textContent ?? null;
const caixa = () => q<HTMLTextAreaElement>("textarea[aria-label=pedido]")!;
const campo = (nome: string) => q<HTMLInputElement | HTMLSelectElement>(`[aria-label='${nome}']`);
const escrever = async (texto: string) => {
  await m!.digitar(caixa(), texto);
  await m!.esperar();
};
/** O que a folha vai abrir: a IA marcada, o modelo e o esforço. */
const folha = () => [q("[role=radio][aria-checked=true]")?.textContent, campo("modelo")?.value, campo("esforço")?.value];
const mudarEsforco = async (valor: string) => {
  await act(async () => {
    const e = campo("esforço") as HTMLSelectElement;
    e.value = valor;
    e.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await m!.esperar();
};

describe("nasce desligada", () => {
  it("de fábrica está desligada, e lixo no disco não liga nem marca assunto", () => {
    expect([DE_FABRICA.iaEscolhe, DE_FABRICA.sempreNoForte]).toEqual([false, ["contratos", "dinheiro", "no-ar"]]);
    expect(preferenciasNaMemoria({ iaEscolhe: "sim", sempreNoForte: ["x", "cliente", 3] } as unknown as Partial<Escolhas>).ler()).toMatchObject({ iaEscolhe: false, sempreNoForte: ["cliente"] });
    expect(preferenciasNaMemoria({ sempreNoForte: [] }).ler().sempreNoForte).toEqual([]);
  });

  it("sem o interruptor ou sem a cara nova, a folha é a de antes e nenhum registro é lido", async () => {
    const inteiras: string[] = [];
    const semAPasta: string[] = [];
    for (const e of [{ caraNova: false }, { caraNova: false, iaEscolhe: true }, { caraNova: true }]) {
      const { leituras } = await cena(e);
      expect([caixa(), q(".quem-responde"), leituras]).toEqual([null, null, []]);
      const pagina = q("[data-pagina=nova-sessao]")!.cloneNode(true) as HTMLElement;
      inteiras.push(pagina.outerHTML);
      // O campo da pasta é outro na cara nova (`pasta.test.tsx`); do "2. qual ia" em diante, e antes do "1. onde", nada muda.
      const partes = [...pagina.querySelector(".folha")!.children];
      const rotulo = (n: string) => partes.findIndex((x) => x.textContent!.startsWith(n));
      for (const x of partes.slice(rotulo("1. onde"), rotulo("2. qual ia"))) x.remove();
      expect(pagina.querySelectorAll(".folha > *").length).toBeGreaterThan(8);
      semAPasta.push(pagina.outerHTML);
      m!.desmontar();
      m = null;
    }
    expect([new Set(inteiras.slice(0, 2)).size, new Set(semAPasta).size]).toEqual([1, 1]);
  });

  it("nenhuma regra de estilo escapa da cara nova", () => {
    const regras = Array.from(css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g), (r) => r[1].trim()).filter((r) => !r.startsWith("@"));
    expect(regras.length).toBeGreaterThan(5);
    expect(regras.filter((r) => !r.startsWith('.janela[data-cara="nova"] '))).toEqual([]);
  });
});

describe("sugere sem decidir", () => {
  it("escrever mostra a sugestão com o porquê e não muda a folha; o toque preenche", async () => {
    await cena();
    const antes = folha();
    expect([q<HTMLButtonElement>("[data-regiao=usar-a-sugestao]")!.disabled, regiao("sugestao-quem")]).toEqual([true, "Escreva o pedido para ver a sugestão. Sem pedido, a sessão abre como sempre."]);
    await escrever("Troca a cor do botão");
    expect(regiao("sugestao-quem")).toBe("Sugestão: Claude, mais leve (haiku), esforço baixo. É uma mudança pequena, dita em poucas palavras.");
    expect([folha(), regiao("sugestao-vale")]).toEqual([antes, "Nada muda sem o seu toque."]);
    await m!.clicar("Usar a sugestão");
    expect([folha(), regiao("sugestao-vale")]).toEqual([["Claude", "haiku", "baixo"], "É assim que vai abrir."]);
    // O pedido muda depois do toque: a sugestão nova espera outro toque.
    await escrever("Troca a arquitetura da busca");
    expect(regiao("sugestao-quem")).toContain("mais forte (opus), esforço alto");
    expect(folha()).toEqual(["Claude", "haiku", "baixo"]);
  });

  it("com o pedido escrito e sem IA escolhida, a sessão não abre", async () => {
    const { mao } = await cena();
    await escrever("Troca a cor do botão");
    expect([m!.botao("Abrir").disabled, regiao("aviso-da-folha")]).toEqual([true, "O pedido vai para uma IA: use a sugestão ou escolha quem responde. Para abrir sem IA, apague o pedido."]);
    await act(async () => void caixa().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await m!.clicar("Claude");
    await act(async () => void caixa().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    await m!.esperar();
    expect(mao.ensaio.terminais()).toEqual([]);
    expect(m!.botao("Abrir").disabled).toBe(false);
  });

  it("apagar o pedido libera o shell, e ele abre sem receber nada", async () => {
    const { mao } = await cena();
    await escrever("Troca a cor do botão");
    expect(m!.botao("Abrir").disabled).toBe(true);
    await escrever("");
    expect([m!.botao("Abrir").disabled, regiao("aviso-da-folha")]).toEqual([false, ""]);
    await m!.clicar("Abrir");
    await m!.esperar();
    const [t] = mao.ensaio.terminais();
    expect([mao.ensaio.terminais().length, mao.ensaio.escrito(t.id)]).toEqual([1, []]);
  });

  it("uma sessão que já abriu não muda com a sugestão", async () => {
    const { mao, bancada } = await cena();
    const s = await bancada.abrir({ programa: "claude", pasta: "/home/lia/Brain", escolha: { modelo: "sonnet", esforco: null } });
    const [escrito, args] = [mao.ensaio.escrito(s.terminal!.id).length, mao.ensaio.terminais()[0].pedido.args.join(" ")];
    await escrever("Troca a arquitetura da busca");
    await m!.clicar("Usar a sugestão");
    expect(bancada.sessao(s.id)?.escolha).toEqual({ modelo: "sonnet", esforco: null });
    expect([mao.ensaio.escrito(s.terminal!.id).length, mao.ensaio.terminais().length, mao.ensaio.terminais()[0].pedido.args.join(" ")]).toEqual([escrito, 1, args]);
  });
});

describe("o que a pessoa fixa vence", () => {
  it("a escolha à mão fica, qualquer que seja o pedido, e é com ela que a sessão abre", async () => {
    const { mao } = await cena();
    await m!.clicar("Claude");
    await m!.digitar(campo("modelo") as HTMLInputElement, "opus");
    await mudarEsforco("máximo");
    for (const pedido of ["Troca a cor do botão", "Troca o nome no contrato", "Faz um app de caderno", "Apague o banco de dados"]) {
      await escrever(pedido);
      expect([pedido, folha(), regiao("sugestao-vale")]).toEqual([pedido, ["Claude", "opus", "máximo"], "Vale o que você escolheu."]);
    }
    await m!.clicar("Abrir");
    expect(mao.ensaio.terminais().at(-1)!.pedido.args[2]).toBe("exec claude --model opus --effort max");
  });

  it("trocar depois de usar a sugestão também vence, e o modelo de uma IA não vai para a outra", async () => {
    await cena();
    await escrever("Troca a cor do botão");
    await m!.clicar("Usar a sugestão");
    await m!.clicar("ChatGPT");
    await escrever("Troca a cor do título");
    expect([folha(), regiao("sugestao-vale")]).toEqual([["ChatGPT", "", "baixo"], "Vale o que você escolheu."]);
  });

  it("o assunto marcado nos Ajustes vai no mais forte, também com o limite quase cheio", async () => {
    const { preferencias } = await cena(LIGADA, { claudeUsou: 95 });
    await escrever("Escreve para a cliente da oficina");
    expect(regiao("sugestao-quem")).toBe("Sugestão: ChatGPT, médio, esforço médio. É um pedido comum, nem pequeno nem difícil. O Claude já usou 95% do limite, e o ChatGPT tem folga.");
    await m!.clicar("Ajustes");
    await m!.clicar("Mensagem para cliente");
    expect(preferencias.ler().sempreNoForte).toEqual(["contratos", "dinheiro", "cliente", "no-ar"]);
    await m!.clicar("Nova sessão");
    // O pedido ainda está lá.
    expect(regiao("sugestao-quem")).toBe("Sugestão: Claude, mais forte (opus), esforço alto. Você marcou Mensagem para cliente para ir sempre no mais forte.");
  });
});

describe("o preço antes", () => {
  it("com sessões bastantes, a média delas pela tabela do app, e diz que não é cobrança", async () => {
    await cena(LIGADA, { lidas: [...sessoes("sonnet", 5), ...sessoes("opus", 6)] });
    await escrever("Faz um app de caderno");
    expect(regiao("sugestao-preco")).toBe("Suas 5 sessões com o Sonnet nos últimos 30 dias custariam pela API, em média, US$ 2 cada. Com o Opus, US$ 4. Não é uma cobrança: quem usa por assinatura paga só a mensalidade.");
    expect(q("[data-regiao=sugestao-preco]")!.title).toMatch(/tabela/i);
  });

  it("sem fonte não há número nenhum", async () => {
    await cena(LIGADA, { lidas: sessoes("sonnet", 4) });
    await escrever("Faz um app de caderno");
    expect(regiao("sugestao-preco")).toBe("Sem número: faltam sessões suas com o Sonnet para tirar uma média.");
    m!.desmontar();
    await cena(LIGADA, { clis: { claude: "ausente" }, lidas: sessoes("opus", 9) });
    await escrever("Faz um app de caderno");
    expect(regiao("sugestao-quem")).toContain("Sugestão: ChatGPT, médio, esforço médio.");
    expect(regiao("sugestao-preco")).toBe("Sem número: o ChatGPT não grava custo. O modelo é o padrão dele, e só o esforço muda.");
  });
});

describe("o pedido chega a quem responde", () => {
  it("abre com a sugestão usada e entrega o texto uma vez, fora dos argumentos e do disco", async () => {
    const { mao, preferencias } = await cena();
    await escrever("Troca a cor do botão\nsegredo-de-exemplo");
    await m!.clicar("Usar a sugestão");
    await m!.clicar("Abrir");
    await m!.ate("o pedido", () => mao.ensaio.pedidos("t1").length);
    expect(mao.ensaio.pedidos("t1")).toEqual(["Troca a cor do botão\nsegredo-de-exemplo"]);
    const t = mao.ensaio.terminais()[0].pedido;
    expect(t.args[2]).toBe("exec claude --model haiku --effort low");
    expect(JSON.stringify([t, preferencias.ler(), { ...localStorage }])).not.toContain("segredo-de-exemplo");
    await m!.clicar("Nova sessão");
    expect(caixa().value).toBe("");
  });

  it("a IA que fecha antes devolve o texto à folha", async () => {
    const { mao, bancada } = await cena();
    const abrirTerminal = mao.terminal.abrir;
    mao.terminal.abrir = async (p) => {
      const t = await abrirTerminal(p);
      setTimeout(() => mao.ensaio.sair(t.id, 127), 0);
      return t;
    };
    await escrever("Troca a cor do botão");
    await m!.clicar("Usar a sugestão");
    await m!.clicar("Abrir");
    await m!.ate("o recado", () => bancada.recadoAtual?.texto.includes("voltou"));
    expect(bancada.recadoAtual?.texto).toBe("O Claude fechou antes de receber o pedido. O texto voltou para a Nova sessão.");
    await m!.clicar("Nova sessão");
    expect(caixa().value).toBe("Troca a cor do botão");
  });
});

it("os textos não têm travessão nem ponto do meio", async () => {
  await cena();
  await escrever("Faz um app de caderno");
  const daFolha = q(".quem-responde")!.textContent!;
  await m!.clicar("Ajustes");
  expect(daFolha + regiao("quem-responde")).not.toMatch(/[\u2014\u2013\u00b7]/);
});
