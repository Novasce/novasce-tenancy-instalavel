// A ajudante e a sessão que caiu, por cérebro: as duas nascem no lado conservador, no
// Pessoal a ajudante pergunta por qualquer caminho, e nada volta sozinho sem a escolha
// gravada para aquele cérebro. Desligada a cara nova, nada disto existe.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { bancoNaMemoria, type LinhaDoBanco } from "../src/bancada/banco";
import { ajudantePergunta, cerebroDaPasta, cerebrosDe, comEscolha, escolhaDe, porCerebroValido, type EscolhaDoCerebro, type PorCerebro } from "../src/bancada/cerebros";
import { DE_FABRICA, preferenciasDoNavegador, preferenciasNaMemoria, type Escolhas, type Preferencias } from "../src/casca/preferencias";
import { CODIGO_DA_QUEDA } from "../src/mao/host";
import { BRAIN, maoDeEnsaio, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-12-31T22:00:00-03:00");
const ATELIE = "/home/lia/Espaços/Ateliê";
const LOJA = "/home/lia/Espaços/Loja";
const SOLTO: EscolhaDoCerebro = { ajudante: "abre", caiu: "continua" };

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
  localStorage.clear();
});

const q = (s: string) => m!.raiz.querySelector(s);
const campo = (rotulo: string) => q(`select[aria-label="${rotulo}"]`) as HTMLSelectElement | null;
async function escolher(rotulo: string, valor: string) {
  await act(async () => {
    campo(rotulo)!.value = valor;
    campo(rotulo)!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await m!.esperar();
}

interface Cena extends OpcoesDoEnsaio {
  banco?: LinhaDoBanco[];
  escolhas?: Partial<Escolhas>;
  preferencias?: Preferencias;
}
async function cena({ banco, escolhas, preferencias: dadas, ...ensaio }: Cena = {}) {
  const mao = maoDeEnsaio({ espacos: [ATELIE, LOJA], ...ensaio });
  const disco = bancoNaMemoria(banco);
  const bancada = new Bancada(mao, () => AGORA, disco, async () => {});
  const preferencias = dadas ?? preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...escolhas });
  m = await montar(<App mao={mao} bancada={bancada} preferencias={preferencias} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  await m.esperar();
  return { mao, bancada, disco, preferencias };
}
type NaCena = Awaited<ReturnType<typeof cena>>;
const args = (c: NaCena) => c.mao.ensaio.terminais().map((t) => t.pedido.args.at(-1));

describe("a regra", () => {
  it("sem escolha, cérebro novo, fora de todos ou valor torto: pergunta, e espera", async () => {
    const mao = maoDeEnsaio({ espacos: [ATELIE, LOJA] });
    const conservadora = { ajudante: "pergunta", caiu: "espera" };
    expect(DE_FABRICA.porCerebro).toEqual({});
    for (const c of [...cerebrosDe(mao), null]) expect(escolhaDe({}, c)).toEqual(conservadora);
    expect(escolhaDe({ [ATELIE]: SOLTO }, cerebrosDe(mao)[2])).toEqual(conservadora);
    expect(escolhaDe({ [ATELIE]: SOLTO }, await cerebroDaPasta(mao, "/home/lia/Downloads/obra"))).toEqual(conservadora);
    for (const torto of [null, 3, "abre", [SOLTO], { [ATELIE]: null }, { [ATELIE]: { ajudante: true, caiu: "sim" } }, { [ATELIE]: "continua" }]) expect(porCerebroValido(torto)).toEqual({});
    expect(escolhaDe({}, { raiz: "constructor", nome: "x", pessoal: false })).toEqual(conservadora);
  });

  it("a pasta é do cérebro mais de dentro, nome parecido não engana, e o que está no Pessoal é dele", async () => {
    const mao = maoDeEnsaio({ espacos: [ATELIE, `${ATELIE}/Dentro`, `${BRAIN}/Dentro`] });
    const nome = async (p: string) => (await cerebroDaPasta(mao, p))?.nome ?? null;
    expect([await nome(ATELIE), await nome(`${ATELIE}/repos/site/`), await nome(`${ATELIE} velho`), await nome(BRAIN), await nome(`${BRAIN}/repos/x`), await nome(`${BRAIN}/Dentro/a`), await nome(`${ATELIE}/Dentro/a`)]).toEqual(["Ateliê", "Ateliê", null, "Pessoal", "Pessoal", "Pessoal", "Dentro"]);
  });

  it("quando a mão não diz o caminho de verdade, vale o conservador", async () => {
    const mao = maoDeEnsaio({ espacos: [ATELIE] });
    mao.ensaio.arquivos.caminhoReal = () => {
      throw new Error("a mão caiu");
    };
    expect(await cerebroDaPasta(mao, ATELIE)).toBeNull();
    expect(await ajudantePergunta(mao, { caraNova: true, porCerebro: { [ATELIE]: SOLTO } }, ATELIE)).toBe(true);
  });
});

describe("no Pessoal a ajudante sempre pergunta", () => {
  const pergunta = (mao: ReturnType<typeof maoDeEnsaio>, porCerebro: PorCerebro, pasta: string, caraNova = true) => ajudantePergunta(mao, { caraNova, porCerebro }, pasta);

  it("num cérebro de trabalho a escolha vale; no Pessoal, nem gravada", async () => {
    const mao = maoDeEnsaio({ espacos: [ATELIE] });
    const tudoSolto = { [ATELIE]: SOLTO, [BRAIN]: SOLTO, [`${BRAIN}/`]: SOLTO };
    expect(await pergunta(mao, tudoSolto, `${ATELIE}/repos/site`)).toBe(false);
    for (const pasta of [BRAIN, `${BRAIN}/`, `${BRAIN}/repos/atelie-site`]) expect(await pergunta(mao, tudoSolto, pasta)).toBe(true);
    expect(await pergunta(mao, tudoSolto, ATELIE, false), "com a cara nova desligada").toBe(true);
  });

  it("gravar para o Pessoal não entra, e leva só a outra escolha", () => {
    const [pessoal] = cerebrosDe(maoDeEnsaio());
    expect(comEscolha({}, pessoal, { ajudante: "abre" })).toEqual({});
    expect(comEscolha({}, pessoal, SOLTO)).toEqual({ [BRAIN]: { ajudante: "pergunta", caiu: "continua" } });
  });

  it("um espaço que é atalho para o Pessoal é o Pessoal", async () => {
    const mao = maoDeEnsaio({ espacos: [ATELIE, LOJA], links: { [ATELIE]: BRAIN, [LOJA]: `${BRAIN}/loja` } });
    const solto = { [ATELIE]: SOLTO, [LOJA]: SOLTO };
    for (const pasta of [`${ATELIE}/repos/site`, LOJA, `${LOJA}/repos/x`, BRAIN]) expect(await pergunta(mao, solto, pasta)).toBe(true);
  });

  it("na tela não há o que desligar, e o arquivo de ajuste mexido à mão também não desliga", async () => {
    localStorage.setItem("tenancy.escolhas", JSON.stringify({ modoAvancado: true, caraNova: true, porCerebro: { [BRAIN]: SOLTO } }));
    const c = await cena({ preferencias: preferenciasDoNavegador() });
    await m!.clicar("Ajustes");
    expect(campo("A ajudante: Pessoal")).toBeNull();
    const linha = q("[data-regiao=ajudante-por-cerebro] li")!;
    expect(linha.textContent).toBe("PessoalNo seu espaço, ela sempre pergunta.");
    expect(linha.querySelectorAll("button, input, select, a, [tabindex]")).toHaveLength(0);
    expect(await ajudantePergunta(c.mao, c.preferencias.ler(), BRAIN)).toBe(true);
    // A próxima escolha da pessoa limpa o que foi posto à mão.
    await escolher("A sessão que caiu: Pessoal", "espera");
    expect(c.preferencias.ler().porCerebro).toEqual({});
  });
});

describe("nos Ajustes", () => {
  it("cada cérebro nasce perguntando e esperando; a escolha é de um só, fica guardada e volta", async () => {
    const c = await cena({ preferencias: (localStorage.setItem("tenancy.escolhas", '{"modoAvancado":true,"caraNova":true}'), preferenciasDoNavegador()) });
    await m!.clicar("Ajustes");
    const valores = () => ["A ajudante: Ateliê", "A ajudante: Loja", "A sessão que caiu: Pessoal", "A sessão que caiu: Ateliê", "A sessão que caiu: Loja"].map((r) => campo(r)!.value);
    expect(valores()).toEqual(["pergunta", "pergunta", "espera", "espera", "espera"]);
    await escolher("A ajudante: Ateliê", "abre");
    await escolher("A sessão que caiu: Loja", "continua");
    expect(valores()).toEqual(["abre", "pergunta", "espera", "espera", "continua"]);
    expect(preferenciasDoNavegador().ler().porCerebro).toEqual({ [ATELIE]: { ajudante: "abre", caiu: "espera" }, [LOJA]: { ajudante: "pergunta", caiu: "continua" } });
    await escolher("A ajudante: Ateliê", "pergunta");
    await escolher("A sessão que caiu: Loja", "espera");
    expect(c.preferencias.ler().porCerebro).toEqual({});
  });

  it("diz que a ajudante ainda não existe aqui, sem travessão nem ponto do meio", async () => {
    await cena();
    await m!.clicar("Ajustes");
    const texto = `${q("[data-regiao=ajudante-por-cerebro]")!.textContent}${q("[data-regiao=caiu-por-cerebro]")!.textContent}`;
    expect(texto).toContain("Este aplicativo ainda não abre ajudantes");
    expect(texto).not.toMatch(/[—–·]/);
  });

  it("sem a cara nova, ou sem as Sessões, a parte não existe", async () => {
    for (const escolhas of [{ caraNova: false }, { modoAvancado: false }]) {
      await cena({ escolhas: { ...escolhas, porCerebro: { [ATELIE]: SOLTO } } });
      await m!.clicar("Ajustes");
      expect(q("[data-regiao$=por-cerebro]")).toBeNull();
      m!.desmontar();
      m = null;
    }
  });
});

describe("a sessão que caiu", () => {
  const caida = (o: Partial<LinhaDoBanco> = {}): LinhaDoBanco => ({ id: "s1", nome: "Vitrine", nomeManual: true, pasta: `${ATELIE}/repos/site`, programa: "claude", criadaEm: AGORA - 3_600_000, ultimaVez: AGORA - 240_000, ordem: 0, aberta: true, ...o });
  const continua = (...raizes: string[]): Partial<Escolhas> => ({ porCerebro: Object.fromEntries(raizes.map((r) => [r, { ajudante: "pergunta", caiu: "continua" }])) });
  const espera = (c: NaCena) => c.bancada.sessoes().map((s) => [s.terminal !== null, s.pendencia?.tipo]);

  it("com a escolha do cérebro dela, volta na última conversa da pasta e diz isso, sem nada escrito na CLI", async () => {
    const c = await cena({ banco: [caida()], escolhas: continua(ATELIE) });
    expect(args(c)).toEqual(["exec claude --continue"]);
    expect(espera(c)).toEqual([[true, undefined]]);
    expect(c.bancada.recadoAtual).toMatchObject({ texto: "Vitrine tinha caído e voltou sozinha, na última conversa da pasta dela. Confira se é a mesma.", erro: false });
    expect(c.mao.ensaio.escrito(c.bancada.sessoes()[0].terminal!.id)).toEqual([]);
  });

  it("o ChatGPT também, e a do Pessoal quando a pessoa escolheu para o Pessoal", async () => {
    const c = await cena({ banco: [caida({ programa: "codex" }), caida({ id: "s2", nome: "Ideias", pasta: BRAIN, ordem: 1 })], escolhas: continua(ATELIE, BRAIN) });
    expect(args(c)).toEqual(["exec codex resume --last", "exec claude --continue"]);
    expect(c.bancada.recadoAtual?.texto).toBe("2 sessões tinham caído e voltaram sozinhas, cada uma na última conversa da pasta dela. Confira se são as mesmas.");
  });

  const esperam: [string, Cena][] = [
    ["sem escolha nenhuma", { banco: [caida()] }],
    ["com a escolha só de outro cérebro", { banco: [caida()], escolhas: continua(LOJA, BRAIN) }],
    ["fora de todos os cérebros", { banco: [caida({ pasta: "/home/lia/obra" })], escolhas: continua(ATELIE, BRAIN) }],
    ["a que a pessoa encerrou", { banco: [caida({ aberta: undefined })], escolhas: continua(ATELIE) }],
    ["com a cara nova desligada", { banco: [caida()], escolhas: { ...continua(ATELIE), caraNova: false } }],
    ["com as Sessões escondidas", { banco: [caida()], escolhas: { ...continua(ATELIE), modoAvancado: false } }],
    ["quando a CLI não aceita retomar", { banco: [caida()], escolhas: continua(ATELIE), clis: { claude: { versao: "9.9.9", ajuda: "--model" } } }],
    ["com um processo de antes ainda de pé", { banco: [caida()], escolhas: continua(ATELIE), processos: [{ pid: 700, ppid: 1, pgid: 700, sid: 700, inicio: "9", argv: ["claude"], ambiente: { TENANCY_SESSAO: "s1" } }] }],
  ];
  it.each(esperam)("espera o clique %s", async (_, o) => {
    const c = await cena(o);
    expect(args(c)).toEqual([]);
    expect(espera(c)).toEqual([[false, "retomar"]]);
  });

  it("espera também a velha e a do Gemini, com a faixa de sempre", async () => {
    const c = await cena({ banco: [caida({ ultimaVez: AGORA - 8 * 86_400_000, criadaEm: 0 }), caida({ id: "s2", programa: "agy", ordem: 1 })], escolhas: continua(ATELIE) });
    expect(espera(c)).toEqual([[false, "do-disco"], [false, "do-disco"]]);
  });

  it("duas conversas da mesma IA na pasta: nenhuma volta sozinha na conversa da outra", async () => {
    const c = await cena({ banco: [caida(), caida({ id: "s2", nome: "Fotos", ordem: 1 })], escolhas: continua(ATELIE) });
    expect(args(c)).toEqual([]);
    expect(espera(c)).toEqual([[false, "retomar"], [false, "retomar"]]);
  });

  it("a que não abre fica com a faixa, e o pé diz por quê", async () => {
    const mao = maoDeEnsaio({ espacos: [ATELIE] });
    mao.terminal.abrir = async () => Promise.reject(new Error("a pasta não existe"));
    const bancada = new Bancada(mao, () => AGORA, bancoNaMemoria([caida()]), async () => {});
    m = await montar(<App mao={mao} bancada={bancada} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...continua(ATELIE) })} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
    await m.esperar();
    expect(bancada.sessoes()[0]).toMatchObject({ terminal: null, pendencia: { tipo: "retomar" } });
    expect(bancada.recadoAtual).toMatchObject({ erro: true, texto: "A sessão não abriu de novo: a pasta não existe." });
  });

  it("o banco sabe quem caiu: aberta tem a marca; encerrada, ou fechada junto com o app, não", async () => {
    const c = await cena();
    const marcas = () => c.disco.linhas.map((l) => l.aberta);
    await act(async () => {
      for (const nome of ["A", "B", "C"]) await c.bancada.abrir({ programa: "claude", pasta: `${ATELIE}/repos/${nome}`, nome });
      await c.bancada.abrir({ programa: "shell", pasta: ATELIE });
    });
    expect(marcas()).toEqual([true, true, true, undefined]);
    const [a, b] = c.bancada.sessoes();
    await act(async () => void (await c.bancada.encerrar([a.id])));
    expect(marcas()).toEqual([undefined, true, true, undefined]);
    // A CLI que a pessoa fechou por dentro não caiu; a que foi junto com a mão, sim.
    await act(async () => c.mao.ensaio.sair(b.terminal!.id, 0));
    expect(marcas()).toEqual([undefined, undefined, true, undefined]);
    const ultima = c.bancada.sessoes()[2];
    await act(async () => c.mao.ensaio.sair(ultima.terminal!.id, CODIGO_DA_QUEDA));
    expect(marcas()).toEqual([undefined, undefined, true, undefined]);
    await act(async () => void (await c.bancada.reabrir(ultima.id)));
    await act(async () => void (await c.bancada.encerrarTudo()));
    expect(marcas()).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("a que a pessoa mandou encerrar e não saiu nem à força não volta sozinha depois de o app cair", async () => {
    const c = await cena({ escolhas: continua(ATELIE) });
    await act(async () => void (await c.bancada.abrir({ programa: "claude", pasta: `${ATELIE}/repos/site`, nome: "Vitrine" })));
    const s = c.bancada.sessoes()[0];
    const processo = c.mao.ensaio.processos.find((p) => p.pid === s.terminal!.pid)!;
    processo.imortal = true;
    await act(async () => void (await c.bancada.encerrar([s.id])));
    c.bancada.carimbar();
    expect([s.terminal !== null, s.pendencia?.tipo, c.disco.linhas[0].aberta]).toEqual([true, "nao-saiu", undefined]);
    // "ficar" só fecha a faixa: quem mandou encerrar não pediu a sessão de volta.
    await act(async () => c.bancada.ficar(s.id));
    expect(c.disco.linhas[0].aberta).toBeUndefined();
    const noDisco = c.disco.linhas;
    m!.desmontar();
    const depois = await cena({ banco: noDisco, escolhas: continua(ATELIE) });
    expect([args(depois), espera(depois)]).toEqual([[], [[false, "retomar"]]]);
    // Reaberta pela pessoa, volta a contar como qualquer outra.
    await act(async () => void (await depois.bancada.reabrir(s.id)));
    expect(depois.disco.linhas[0].aberta).toBe(true);
  });

  it("com a cara nova desligada o banco grava a linha de sempre, e desligar tira a marca", async () => {
    const c = await cena({ escolhas: { caraNova: false } });
    await act(async () => void (await c.bancada.abrir({ programa: "claude", pasta: ATELIE, nome: "A" })));
    expect("aberta" in c.disco.linhas[0]).toBe(false);
    await m!.clicar("Ajustes");
    await m!.clicar("Cara nova");
    c.bancada.carimbar();
    expect(c.disco.linhas[0].aberta).toBe(true);
    await m!.clicar("Cara nova");
    c.bancada.carimbar();
    expect("aberta" in c.disco.linhas[0]).toBe(false);
  });
});
