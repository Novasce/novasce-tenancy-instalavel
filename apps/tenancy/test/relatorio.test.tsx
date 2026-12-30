// O Relatório (A20): o que as CLIs gravaram vira horas, trechos, "a partir de" e o uso de cada conta.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { maoDeEnsaio, type MaoDeEnsaio } from "../src/mao/ensaio";
import { registrosDeEnsaio } from "../src/mao/registros-de-ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = new Date(2026, 9, 28, 14, 5).getTime(); // uma quarta-feira
let mao: MaoDeEnsaio;
let m: Montado;

async function abrir(escolhas: Partial<Escolhas> = {}) {
  m = await montar(<App mao={mao} bancada={new Bancada(mao, () => AGORA, undefined, async () => {})} preferencias={preferenciasNaMemoria({ modoAvancado: true, ...escolhas })} criarTerminal={criarHeadless} semRelogio />);
  await m.clicar("Relatório");
}
const parte = (nome: string) => m.raiz.querySelector<HTMLElement>(`[data-regiao=relatorio-${nome}]`)!;
const linhas = (nome: string) => [...parte(nome).querySelectorAll("li")].map((l) => l.textContent);

beforeEach(() => {
  mao = maoDeEnsaio();
  mao.ensaio.registros = registrosDeEnsaio(AGORA);
});
afterEach(() => m.desmontar());

it("abre em hoje, com as horas, as pastas e os trechos de cada sessão", async () => {
  await abrir();
  expect(parte("topo").textContent).toContain("quarta-feira, 28 de outubro");
  expect(parte("topo").textContent).toContain("até agora, 14:05");
  expect(parte("frase").textContent).toMatch(/^\d+ h.* de IA em 4 sessões e 3 pastas/);
  expect(linhas("pastas")[0]).toContain("oficina");
  expect(parte("sessoes").querySelectorAll("li")).toHaveLength(4);
  const linha = parte("sessoes").querySelector("li")!;
  expect(linha.querySelectorAll(".trecho").length).toBeGreaterThan(1);
  expect(linha.querySelector(".trechos")!.getAttribute("aria-label")).toMatch(/^Trechos: \d\d:\d\d às \d\d:\d\d/);
});

it("o valor pela API nunca aparece como gasto, e diz quando é o mínimo", async () => {
  await abrir();
  const custo = parte("custo").textContent!;
  expect(custo).toContain("O mesmo uso pela API");
  expect(custo).toMatch(/a partir de US\$ \d/);
  expect(custo).toContain("Não é uma cobrança");
  expect(custo).toContain("lido em 25/11/2026");
  expect(custo).toContain("modelo sem preço na tabela: modelo-de-exemplo");
  expect(linhas("pastas").some((l) => l!.includes("sem preço"))).toBe(true);
  expect(m.textos()).not.toMatch(/gastou|gasto|custou/i);
});

it("uma linha por conta, com a conta que ninguém usou e a que pede atenção", async () => {
  await abrir({ contasDoClaude: [{ nome: "Ateliê", pasta: "/home/lia/.claude-contas/atelie" }] });
  const contas = [...parte("contas").querySelectorAll("li")];
  expect(contas.map((c) => c.textContent)).toEqual([
    expect.stringMatching(/^Claude, Principal5 h 34%, semana 82%renova /),
    "Claude, Ateliêsem login",
    expect.stringMatching(/^ChatGPTsemana 6%/),
  ]);
  expect(contas[0].dataset.atencao).toBe("sim");
});

it("trocar de período relê só o que falta e refaz a conta", async () => {
  const listar = vi.spyOn(mao.ensaio.registros, "listar");
  const ler = vi.spyOn(mao.ensaio.registros, "ler");
  await abrir();
  const deHoje = ler.mock.calls.flatMap((c) => c[1]).length;
  await m.clicar("Semana");
  expect(parte("topo").textContent).toContain("26 de outubro a 1 de novembro");
  expect(listar.mock.calls.at(-1)![1]).toBe(new Date(2026, 9, 26).getTime());
  expect(ler.mock.calls.flatMap((c) => c[1]).length).toBeGreaterThan(deHoje);
  expect(new Set(ler.mock.calls.flatMap((c) => c[1].map((a) => a.caminho))).size).toBe(ler.mock.calls.flatMap((c) => c[1]).length);
  expect(m.botao("Próximo período").disabled).toBe(true);
  await m.clicar("Período anterior");
  expect(parte("topo").textContent).toContain("semana fechada");
  expect(m.botao("Próximo período").disabled).toBe(false);
});

it("carregando diz quantos arquivos faltam, e a tela já está no lugar", async () => {
  let soltar = () => {};
  const preso = new Promise<void>((ok) => (soltar = ok));
  const { ler } = mao.ensaio.registros;
  mao.ensaio.registros.ler = async (...a) => (await preso, ler(...a));
  await abrir();
  expect(m.raiz.querySelector("[data-estado=carregando]")!.textContent).toMatch(/0 de \d+ arquivos/);
  expect(parte("contas").textContent).toContain("semana 82%");
  await act(async () => soltar());
  await m.esperar();
  expect(m.raiz.querySelector("[data-estado]")).toBeNull();
});

it("vazio e erro têm o próprio estado, e tentar de novo lê", async () => {
  mao.ensaio.registros.listar = async () => ({ arquivos: [], falhas: [] });
  await abrir();
  expect(m.raiz.querySelector("[data-estado=vazio]")!.textContent).toContain("Nenhuma sessão neste período");
  mao.ensaio.registros.listar = async () => Promise.reject(new Error("a mão caiu"));
  await m.clicar("Ler de novo");
  expect(m.raiz.querySelector("[data-estado=erro]")!.textContent).toContain("a mão caiu");
  mao.ensaio.registros = registrosDeEnsaio(AGORA);
  await m.clicar("Tentar de novo");
  expect(parte("sessoes").querySelectorAll("li")).toHaveLength(4);
});

it("o arquivo que não abriu aparece com o motivo, e a conta vira o mínimo", async () => {
  const { ler } = mao.ensaio.registros;
  mao.ensaio.registros.ler = async (c, a) => {
    const r = await ler(c, a);
    return { leituras: r.leituras.slice(1), falhas: [{ caminho: "/home/lia/.claude/projects/-x/fechado.jsonl", motivo: "sem permissão para ler" }] };
  };
  await abrir();
  expect(parte("fora").textContent).toContain("1 arquivo não abriu");
  expect(parte("fora").textContent).toContain("fechado.jsonl");
  expect(parte("fora").textContent).toContain("sem permissão para ler");
  expect(parte("custo").textContent).toContain("1 arquivo que não abriu");
  expect(parte("custo").textContent).toContain("a partir de");
});

it("nada do que se leu vai para o banco nem para a rede, e sem o modo avançado o item não aparece", async () => {
  await abrir();
  expect(mao.ensaio.conta.pedidos.filter((p) => /relat|registro|uso/i.test(p.url))).toEqual([]);
  expect(m.textos()).toContain("Nada sai deste computador");
  m.desmontar();
  m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: false })} criarTerminal={criarHeadless} semRelogio />);
  expect(m.temBotao("Relatório")).toBe(false);
});

it("a tela não usa travessão nem ponto do meio", async () => {
  await abrir();
  for (const p of ["Hoje", "Semana", "Mês"]) {
    await m.clicar(p);
    expect(m.raiz.querySelector(".relatorio")!.textContent).not.toMatch(/[—–·]/);
  }
});
