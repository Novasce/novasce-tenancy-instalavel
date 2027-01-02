// Os Ajustes em cinco abas: a tabela de docs/ajustes.md percorrida linha por linha, na cara de
// hoje e na nova. Nenhum ajuste some, muda de valor ou fica a mais de dois cliques.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import tabela from "../../../docs/ajustes.md?raw";
import { App } from "../src/App";
import { Bancada, type PedidoDeSessao } from "../src/bancada/bancada";
import { AJUDA } from "../src/cara/Ajuda";
import css from "../src/cara/ajustes.css?raw";
import { ABAS } from "../src/casca/Ajustes";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { BRAIN, maoDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const HOME = "/home/lia";
const REGRAS = `${BRAIN}/.claude/settings.local.json`;
const DA_PESSOA: Partial<Escolhas> = {
  modoAvancado: true,
  tema: "sistema",
  contasDoClaude: [{ nome: "Ateliê", pasta: `${HOME}/.claude-contas/atelie` }],
  temaDasFerramentas: "ligado",
  diasParaCobrar: 7,
};

async function cena(escolhas: Partial<Escolhas> = {}, semConta = false) {
  const mao = maoDeEnsaio({
    semConta,
    arquivos: { [`${BRAIN}/_meta/grupos.md`]: "# Grupos\n\n## Oficina\ncor: food\n\n## Cadernos\ncor: #2A5BD7\n", [REGRAS]: '{"permissions":{"allow":["Bash(npm test)"]}}' },
  });
  const bancada = new Bancada(mao, () => Date.parse("2026-12-30T12:00:00Z"), undefined, (ms) => mao.ensaio.esperar(ms));
  await bancada.abrir({ programa: "shell", pasta: BRAIN, nome: "Peça A", grupo: "Oficina" } as PedidoDeSessao);
  const preferencias = preferenciasNaMemoria({ ...DA_PESSOA, caraNova: true, ...escolhas });
  m = await montar(<App mao={mao} preferencias={preferencias} bancada={bancada} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  return { mao, bancada, preferencias };
}

const q = <T extends Element = HTMLElement>(s: string) => m!.raiz.querySelector<T>(s);
/** O que a pessoa vê: o que está numa aba fechada não conta. */
const aVista = (s: string) => Array.from(m!.raiz.querySelectorAll<HTMLElement>(s)).filter((e) => !e.closest("[hidden]"));
const botaoAVista = (nome: string, onde = "") => aVista(`${onde} button`).find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim() === nome);
const clicarAVista = async (nome: string, onde = "") => {
  const b = botaoAVista(nome, onde);
  if (!b) throw new Error(`não há à vista o botão ${nome}`);
  await act(async () => b.click());
  await m!.esperar();
};
const abrirAba = (nome: string) => clicarAVista(nome, ".aj-abas");

const interruptor = (nome: string) => () => botaoAVista(nome)?.getAttribute("aria-checked") ?? null;
const campo = (rotulo: string) => () => (aVista(`[aria-label="${rotulo}"]`)[0] as HTMLInputElement | undefined)?.value ?? null;
const texto = (s: string) => () => aVista(s)[0]?.textContent ?? null;

/** Cada linha da tabela: o caminho antigo, o novo, e o que se lê quando se chega. */
const LINHAS: { ajuste: RegExp; antes: string[]; agora: string[]; ler: () => string | null; vale: string | RegExp; soNaNova?: true }[] = [
  { ajuste: /^Modo avançado/, antes: ["Ajustes"], agora: ["Ajustes"], ler: interruptor("Modo avançado"), vale: "true" },
  { ajuste: /^Grupos de sessões/, antes: ["Ajustes"], agora: ["Ajustes"], ler: campo("nome do grupo"), vale: "Oficina" },
  { ajuste: /^O que faz sem perguntar/, antes: ["Ajustes"], agora: ["Ajustes", "A sua IA"], ler: texto(".linha-de-regra code"), vale: "Bash(npm test)" },
  { ajuste: /^Quem responde/, antes: [], agora: ["Ajustes", "A sua IA"], ler: interruptor("A IA escolhe quem responde"), vale: "false", soNaNova: true },
  { ajuste: /^A sessão ajudante/, antes: [], agora: ["Ajustes", "A sua IA"], ler: texto("[data-regiao=ajudante-0] .explica"), vale: "No seu espaço, ela sempre pergunta.", soNaNova: true },
  { ajuste: /^A sessão que caiu/, antes: [], agora: ["Ajustes", "A sua IA"], ler: campo("A sessão que caiu: Pessoal"), vale: "espera", soNaNova: true },
  { ajuste: /^Abrir de longe/, antes: [], agora: ["Ajustes", "A sua IA"], ler: interruptor("Deixar aprovar pelo Tenancy a abertura de sessões neste computador"), vale: "false", soNaNova: true },
  { ajuste: /^Tema: claro/, antes: ["Ajustes"], agora: ["Ajustes", "Geral"], ler: texto("[aria-label=Tema] [aria-pressed=true]"), vale: "Sistema" },
  { ajuste: /^Cara nova/, antes: ["Ajustes"], agora: ["Ajustes", "Geral"], ler: interruptor("Cara nova"), vale: /true|false/ },
  { ajuste: /^Tema da Novasce no Claude/, antes: ["Ajustes"], agora: ["Ajustes", "Geral"], ler: interruptor("Tema da Novasce no Claude e no ChatGPT"), vale: "true" },
  { ajuste: /^Contas do Claude/, antes: ["Ajustes"], agora: ["Ajustes", "Ligações"], ler: () => botaoAVista("Tirar a conta Ateliê")?.textContent ?? null, vale: "Tirar" },
  { ajuste: /^Versão/, antes: ["Ajustes"], agora: ["Ajustes", "Conta"], ler: () => botaoAVista("Procurar agora")?.textContent ?? null, vale: "Procurar agora" },
  { ajuste: /^Entrar, sair/, antes: ["Lia Pereira"], agora: ["Lia Pereira"], ler: () => botaoAVista("Sair da conta")?.textContent ?? null, vale: "Sair da conta" },
  { ajuste: /^Cobrar depois/, antes: ["Envios", "Aguardando"], agora: ["Envios", "Aguardando"], ler: texto("[data-regiao=prazo] strong"), vale: "7" },
  { ajuste: /^Linha escolhida/, antes: ["Agora"], agora: ["Agora"], ler: campo("Linha"), vale: /./ },
  { ajuste: /^Grupo recolhido/, antes: [], agora: [], ler: () => q("[data-grupo=Oficina]")?.getAttribute("aria-expanded") ?? null, vale: "true" },
];

describe("a tabela de-para", () => {
  it("o documento e este teste têm as mesmas linhas, na mesma ordem", () => {
    const nomes = Array.from(tabela.slice(tabela.indexOf("|---"), tabela.indexOf("## Onde está")).matchAll(/^\| (.+?) \|/gm), (x) => x[1]);
    expect(nomes.length).toBe(LINHAS.length);
    nomes.forEach((n, i) => expect(n).toMatch(LINHAS[i].ajuste));
  });

  for (const caraNova of [false, true])
    it(`${caraNova ? "cara nova" : "cara de hoje"}: cada ajuste se alcança em até dois cliques, com o valor da pessoa`, async () => {
      for (const l of LINHAS.filter((x) => caraNova || !x.soNaNova)) {
        await cena({ caraNova });
        const caminho = caraNova ? l.agora : l.antes;
        expect(caminho.length).toBeLessThanOrEqual(2);
        for (const nome of caminho) await clicarAVista(nome);
        expect([l.ajuste.source, l.ler()]).toEqual([l.ajuste.source, typeof l.vale === "string" ? l.vale : expect.stringMatching(l.vale)]);
        m!.desmontar();
        m = null;
      }
    });

  it("nada do que a página antiga oferece fica de fora das abas, nem aparece duas vezes", async () => {
    await cena({ caraNova: false });
    const controles = () =>
      Array.from(m!.raiz.querySelectorAll<HTMLElement>("[data-pagina=ajustes] :is(button, input, select, textarea)"))
        .filter((e) => e.getAttribute("role") !== "tab")
        .map((e) => e.getAttribute("aria-label") ?? e.textContent)
        .sort();
    const secoes = () => Array.from(m!.raiz.querySelectorAll("[data-pagina=ajustes] h2"), (h) => h.textContent).sort();
    await clicarAVista("Ajustes");
    const [antes, partes] = [controles(), secoes()];
    expect(antes.length).toBeGreaterThan(20);
    await clicarAVista("Cara nova");
    expect(controles()).toEqual([...antes, "Abrir a página da Conta", "A sessão que caiu: Pessoal", "A IA escolhe quem responde", "Deixar aprovar pelo Tenancy a abertura de sessões neste computador", "Contratos", "Dinheiro", "Mensagem para cliente", "O que vai ao ar"].sort());
    expect(secoes()).toEqual([...partes, "Sua conta", "A sessão ajudante", "A sessão que caiu", "Abrir de longe", "Quem responde"].sort());
  });

  it("trocar de cara e andar pelas abas não muda escolha nenhuma, nem grava arquivo", async () => {
    const { mao, preferencias } = await cena({ caraNova: false });
    const antes = preferencias.ler();
    await clicarAVista("Ajustes");
    await clicarAVista("Cara nova");
    for (const a of ABAS) await abrirAba(a.rotulo);
    expect(preferencias.ler()).toEqual({ ...antes, caraNova: true });
    await abrirAba("Geral");
    await clicarAVista("Cara nova");
    expect(preferencias.ler()).toEqual(antes);
    expect(mao.ensaio.arquivos.ler(REGRAS)).toBe('{"permissions":{"allow":["Bash(npm test)"]}}');
  });
});

describe("as cinco abas", () => {
  it("são as do desenho, abre em Sessões e só uma aparece por vez", async () => {
    await cena();
    await clicarAVista("Ajustes");
    expect(aVista("[role=tab]").map((t) => t.textContent)).toEqual(["Sessões", "A sua IA", "Geral", "Ligações", "Conta"]);
    for (const a of ABAS) {
      if (a.id !== "sessoes") await abrirAba(a.rotulo);
      expect([aVista("[role=tab][aria-selected=true]").map((t) => t.textContent), aVista("[role=tabpanel]").map((t) => t.getAttribute("data-aba"))]).toEqual([[a.rotulo], [a.id]]);
    }
    // Pelo menu, de novo na primeira.
    await clicarAVista("Agora");
    await clicarAVista("Ajustes");
    expect(aVista("[role=tabpanel]")[0].dataset.aba).toBe("sessoes");
  });

  it("o que se muda na aba nova vale como antes", async () => {
    const { mao, preferencias } = await cena();
    await clicarAVista("Ajustes");
    await abrirAba("A sua IA");
    await clicarAVista("Revogar Bash(npm test)");
    expect(JSON.parse(mao.ensaio.arquivos.ler(REGRAS)!)).toEqual({ permissions: { allow: [] } });
    await abrirAba("Ligações");
    await clicarAVista("Tirar a conta Ateliê");
    expect(preferencias.ler().contasDoClaude).toEqual([]);
    await abrirAba("Sessões");
    await clicarAVista("Modo avançado");
    expect([preferencias.ler().modoAvancado, aVista(".aviso p")[0].textContent]).toEqual([true, expect.stringContaining("1 sessão continua aberta")]);
    await clicarAVista("Esconder as Sessões");
    expect(preferencias.ler().modoAvancado).toBe(false);
  });

  it("sem o modo avançado, a aba diz onde se liga e leva até lá", async () => {
    await cena({ modoAvancado: false });
    for (const nome of ["A sua IA", "Ligações"]) {
      await clicarAVista("Ajustes");
      await abrirAba(nome);
      expect(aVista("[role=tabpanel]")[0].textContent).toContain("com o modo avançado ligado");
      await clicarAVista("Ver o modo avançado");
      expect(botaoAVista("Modo avançado")?.getAttribute("aria-checked")).toBe("false");
    }
  });

  it("um texto pela metade sobrevive à troca de aba, e a volta das Novidades cai na Conta", async () => {
    await cena();
    await clicarAVista("Ajustes");
    await abrirAba("Ligações");
    await m!.digitar(q<HTMLInputElement>("[aria-label='nome da conta']")!, "Pela met");
    await abrirAba("Geral");
    await abrirAba("Ligações");
    expect(q<HTMLInputElement>("[aria-label='nome da conta']")!.value).toBe("Pela met");
    await abrirAba("Conta");
    await clicarAVista("Novidades");
    await clicarAVista("Voltar aos Ajustes");
    expect(aVista("[role=tabpanel]")[0].dataset.aba).toBe("conta");
  });

  it("as setas, Home e End andam pelas abas", async () => {
    await cena();
    await clicarAVista("Ajustes");
    for (const [tecla, id] of [["ArrowRight", "sua-ia"], ["ArrowLeft", "sessoes"], ["ArrowLeft", "conta"], ["Home", "sessoes"], ["End", "conta"]]) {
      await act(async () => void q("[role=tab][aria-selected=true]")!.dispatchEvent(new KeyboardEvent("keydown", { key: tecla, bubbles: true })));
      expect([aVista("[role=tabpanel]")[0].dataset.aba, document.activeElement?.id]).toEqual([id, `aba-${id}`]);
    }
  });

  it("a chave de acesso se troca em passos, e o valor dela nunca chega à tela", async () => {
    const { mao } = await cena();
    await clicarAVista("Ajustes");
    await abrirAba("Conta");
    expect(aVista(".aj-passos li")).toHaveLength(2);
    const chaves = mao.ensaio.conta.pedidos.flatMap((p) => Object.values(p.cabecalhos ?? {})).flatMap((v) => /^Bearer (.+)$/.exec(String(v))?.[1] ?? []);
    expect(chaves.length).toBeGreaterThan(0);
    for (const c of chaves) expect(m!.raiz.outerHTML.includes(c)).toBe(false);
    await clicarAVista("Abrir a página da Conta");
    await clicarAVista("Sair da conta");
    expect(q("[data-regiao=campo-senha]")).not.toBeNull();
  });
});

describe("a ajuda de cada tela", () => {
  const PAGINAS = { Agora: "agora", Quadro: "quadro", Notas: "notas", Mensagens: "mensagens", Agentes: "agentes", Sessões: "bancada", "Para continuar": "para-continuar", Envios: "envios", "Trabalho fora da main": "fora-da-main", Relatório: "relatorio", "O que a IA fez": "o-que-a-ia-fez", Rotinas: "rotinas", Ajustes: "ajustes", "Nova sessão": "nova-sessao", "Lia Pereira": "conta" } as const;

  it("o ? de cada tela abre o texto dela, e trocar de tela fecha", async () => {
    await cena();
    for (const [nome, id] of Object.entries(PAGINAS)) {
      await clicarAVista(nome, ".cn-menu");
      expect(q(".cn-folha-da-ajuda")).toBeNull();
      await clicarAVista("Ajuda desta tela");
      expect(q(".cn-folha-da-ajuda p")?.textContent).toBe(AJUDA[id]);
    }
    await clicarAVista("Ajustes");
    await abrirAba("Conta");
    await clicarAVista("Novidades");
    await clicarAVista("Ajuda desta tela");
    expect(q(".cn-folha-da-ajuda p")?.textContent).toBe(AJUDA.novidades);
  });

  it("diz onde se leva a Feito e o que a Nova sessão mostra com Quem responde ligado", () => {
    expect(AJUDA.quadro).toContain("no Agora ou na página da sessão do cartão que terminou, quando o botão aparece");
    expect(AJUDA["nova-sessao"]).toContain("Com Quem responde ligado nos Ajustes, você também escreve o pedido aqui e vê a sugestão");
  });

  it("são uma ou duas frases, sem travessão nem ponto do meio", () => {
    for (const t of Object.values(AJUDA)) {
      expect(t.match(/\.( |$)/g)!.length).toBeLessThanOrEqual(2);
      expect(t).not.toMatch(/[\u2014\u2013\u00b7]/);
    }
  });

  it("Esc fecha e devolve o foco ao ?", async () => {
    await cena();
    await clicarAVista("Ajuda desta tela");
    expect(document.activeElement?.textContent).toBe("Fechar a ajuda");
    await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect([q(".cn-folha-da-ajuda"), document.activeElement?.getAttribute("aria-label")]).toEqual([null, "Ajuda desta tela"]);
  });

  it("desligada a cara nova, não há ? nem aba, e nenhuma regra de estilo escapa dela", async () => {
    await cena({ caraNova: false });
    await clicarAVista("Ajustes");
    expect(m!.raiz.querySelectorAll(".cn-ajuda, [role=tab], [class*='aj-'], .cara").length).toBe(0);
    const regras = Array.from(css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g), (r) => r[1].trim()).filter((r) => !r.startsWith("@"));
    expect(regras.length).toBeGreaterThan(25);
    expect(regras.filter((r) => !r.split(/,\n/).every((x) => /\.cara\b/.test(x)))).toEqual([]);
  });
});
