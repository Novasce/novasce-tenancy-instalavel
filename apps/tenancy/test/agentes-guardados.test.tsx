// Os agentes guardados, pela tela: a lista, a folha com o que vai e o que fica, cada dado do
// primeiro cliente marcado, e o que nasce no segundo sem uma palavra dele e sem nada ligado.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { lerRotinas, type Rotina } from "@novasce/rotinas";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { BRAIN, maoDeEnsaio } from "../src/mao/ensaio";
import { rotinasNaMemoria } from "../src/rotinas/estado";
import { criarHeadless, montar, type Montado } from "./montar";

const NORTE = "/home/lia/Espaços/Oficina do Norte";
const LOJA = "/home/lia/Espaços/Loja Jatobá";
const skill = (raiz: string, nome: string) => `${raiz}/.agents/skills/${nome}/SKILL.md`;
const TEXTO = `---
name: resumo-de-segunda
description: Lê as visitas da semana da Oficina do Norte e escreve o resumo.
---
# Resumo de segunda

1. Ler Visitas de março.md e a tabela.csv.
2. Separar o que passou de R$ 1.250,00.
3. Escrever para Marina (marina@exemplo.invalid, 79 90000-0000), num tom leve.
`;
const DADOS = ["oficina", "norte", "visitas de março", "tabela.csv", "1.250", "marina", "exemplo.invalid", "90000"];
const rotina = (m: Partial<Rotina> = {}): Rotina => ({ id: "r1", nome: "Resumo da Marina", pedido: "Use a habilidade resumo-de-segunda. Só os da Marina.", dias: [1], hora: "08:00", ia: "codex", pasta: NORTE, ligada: true, desde: "2026-12-01T08:00", atendida: "2026-12-28T08:00", ultima: "Em 28/12, às 8h, abriu a sessão.", ...m });
const ARQUIVOS = {
  [`${NORTE}/Visitas de março.md`]: "x",
  [`${NORTE}/Clientes/Marina Prado.md`]: "x",
  [skill(NORTE, "resumo-de-segunda")]: TEXTO,
  [`${NORTE}/.agents/skills/resumo-de-segunda/tabela.csv`]: "1",
  [skill(NORTE, "sem-rotina")]: "---\nname: sem-rotina\ndescription: Nada a chama.\n---\n",
  [`${LOJA}/Preços.md`]: "x",
};

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});
const q = (s: string) => m!.raiz.querySelector(s);
const textos = (s: string) => Array.from(m!.raiz.querySelectorAll(s)).map((x) => x.textContent);
const recado = () => q("[data-regiao=recado]")?.textContent ?? "";
const campo = (rotulo: string) => q(`[role=dialog] [aria-label='${rotulo}']`) as HTMLInputElement;
const marcas = () => textos(".cn-ag-texto mark");
const campo0 = (rotulo: string) => q(`[aria-label='${rotulo}']`) as HTMLInputElement;
const marcarSim = () => act(async () => (q(".cn-hb-sim input") as HTMLInputElement).click());
const LEVAR = "Criar para este cliente";
const ABRIR = "Usar em outro cliente: resumo-de-segunda, Oficina do Norte";

async function cena(o: { arquivos?: Record<string, string>; rotinas?: Rotina[]; links?: Record<string, string>; espacos?: string[] } = {}) {
  const mao = maoDeEnsaio({ espacos: o.espacos ?? [NORTE, LOJA], arquivos: { ...ARQUIVOS, ...o.arquivos } });
  const guarda = rotinasNaMemoria(JSON.stringify(o.rotinas ?? [rotina()]));
  const bancada = new Bancada(mao, () => Date.parse("2026-12-31T10:00:00-03:00"));
  m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true })} bancada={bancada} guardaDasRotinas={guarda} criarTerminal={criarHeadless} semRelogio />);
  await m.clicar("Cérebros e habilidades");
  await m.clicar("Aba Habilidades");
  return { mao, bancada, disco: mao.ensaio.arquivos, rotinas: () => lerRotinas(guarda.ler()) };
}
async function abrir(destino = LOJA) {
  await m!.clicar(ABRIR);
  const s = campo("Para qual cliente") as unknown as HTMLSelectElement;
  await act(async () => {
    s.value = destino;
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await m!.ate("o destino olhado", () => q("[data-olhou]")?.getAttribute("data-destino-do-agente"));
}
/** Resolve o primeiro achado da lista. */
async function resolver(por: string) {
  const b = (s: string) => q(`[data-achado] ${s}`) as HTMLElement;
  if (por) {
    await m!.digitar(b("input") as HTMLInputElement, por);
    await act(async () => b("button").click());
  } else await act(async () => b("button:last-of-type").click());
  await m!.esperar();
}
async function limpar() {
  for (let i = 0; i < 40 && q("[data-achado]"); i++) await resolver(i % 2 ? "" : "o que pediram");
  expect(q("[data-achado]")).toBeNull();
}

describe("a lista", () => {
  it("cada agente diz o que faz, onde nasceu e quando roda; a habilidade sem rotina não é um", async () => {
    await cena();
    expect(textos("[data-agente] .uma-linha")).toEqual(["resumo-de-segunda", "Lê as visitas da semana da Oficina do Norte e escreve o resumo.", "Nasceu em Oficina do Norte. Toda segunda, às 8h."]);
  });

  it("o que não abre não aparece, nem a rotina que chama de outro cérebro", async () => {
    await cena({ rotinas: [rotina({ pasta: LOJA }), rotina({ id: "r2", pedido: "Use a habilidade vazia" }), rotina({ id: "r3", pasta: "/fora" })], arquivos: { [skill(NORTE, "vazia")]: " " } });
    expect([textos("[data-agente]"), q("[data-agentes]")?.textContent]).toEqual([[], expect.stringContaining("Nenhum ainda.")]);
  });

  it("a busca vale para eles", async () => {
    await cena();
    await m!.digitar(campo0("Procurar uma habilidade"), "sem-rotina");
    expect(q("[data-agentes]")).toBeNull();
    await m!.digitar(campo0("Procurar uma habilidade"), "SEGUNDA");
    expect(textos("[data-agente] strong")).toEqual(["resumo-de-segunda"]);
  });
});

describe("levar", () => {
  it("nenhuma palavra do primeiro em nada do que nasceu, nenhuma rotina ligada, e a origem igual", async () => {
    const { disco, rotinas } = await cena();
    const antes = disco.todos();
    await abrir();
    expect([textos("[aria-label='Vai junto'] li"), textos("[aria-label='Fica em Oficina do Norte'] li")]).toEqual([
      ["As instruções e os 3 passos, com o jeito de escrever", "Toda segunda, às 8h, desligado"],
      ["As notas, os arquivos e as conversas", "O que a rotina já fez, e o que ela pedia a mais", "1 outro item da pasta do agente"],
    ]);
    expect(q(".cn-ag-texto")?.textContent).toBe(TEXTO);
    for (const d of DADOS) expect(marcas().join("\n").toLowerCase()).toContain(d);
    await limpar();
    await marcarSim();
    const vai = q(".cn-ag-texto")!.textContent!;
    await m!.clicar(LEVAR);
    await m!.esperar();
    const nasceu = Object.entries(disco.todos()).filter(([c]) => !Object.hasOwn(antes, c));
    expect(nasceu).toEqual([[skill(LOJA, "resumo-de-segunda"), vai]]);
    expect(Object.fromEntries(Object.entries(disco.todos()).filter(([c]) => Object.hasOwn(antes, c)))).toEqual(antes);
    const [nova, ...outras] = rotinas();
    expect(outras).toEqual([rotina()]);
    expect(nova).toEqual({ id: expect.any(String), nome: "resumo-de-segunda", pedido: "Use a habilidade resumo-de-segunda (.agents/skills/resumo-de-segunda/SKILL.md).", dias: [1], hora: "08:00", ia: "claude", pasta: LOJA, ligada: false, desde: null, atendida: null, ultima: null });
    const tudo = JSON.stringify([nasceu, nova]).toLowerCase();
    for (const d of DADOS) expect(tudo).not.toContain(d);
    expect(recado()).toContain("resumo-de-segunda já existe em Loja Jatobá. Começa vazio, e espera você ligar.");
    expect(textos("[data-agente] strong")).toHaveLength(2);
  });

  it("com um achado de pé o botão não leva, e o que se põe no lugar também se procura", async () => {
    const { disco } = await cena();
    const antes = disco.todos();
    await abrir();
    const sim = () => q(".cn-hb-sim input") as HTMLInputElement;
    for (let n = 40; n && q("[data-achado]"); n--) {
      expect([m!.botao(LEVAR).disabled, sim().disabled]).toEqual([true, true]);
      await resolver("");
    }
    expect([m!.botao(LEVAR).disabled, sim().disabled]).toEqual([true, false]);
    await m!.digitar(campo("Procurar também"), "tom leve, Ana");
    expect([marcas(), sim().disabled]).toEqual([["tom leve"], true]);
    await resolver("com a Oficina");
    expect(marcas()).toEqual(["Oficina"]);
    expect(disco.todos()).toEqual(antes);
  });

  it("um de cada vez: resolver um deixa os outros iguais marcados", async () => {
    await cena({ arquivos: { [skill(NORTE, "resumo-de-segunda")]: "---\nname: resumo-de-segunda\ndescription: y\n---\n1. Avisa o Norte\n2. Volta ao Norte\n" } });
    await abrir();
    expect(marcas()).toEqual(["Norte", "Norte"]);
    await resolver("cliente");
    expect([marcas(), q(".cn-ag-texto")?.textContent]).toEqual([["Norte"], expect.stringContaining("1. Avisa o cliente\n2. Volta ao Norte")]);
  });

  it("o nome da pasta também se confere, e mudar qualquer coisa pede o sim de novo", async () => {
    const limpa = "---\nname: x\ndescription: y\n---\n1. Ler\n";
    const { disco, rotinas } = await cena({ arquivos: { [skill(NORTE, "resumo do norte")]: limpa }, rotinas: [rotina({ pedido: "Use a habilidade resumo do norte" })] });
    await m!.clicar("Usar em outro cliente: x, Oficina do Norte");
    await m!.ate("os nomes lidos", () => q("[data-olhou]"));
    expect([q(".cn-ag-estado")?.textContent, m!.botao(LEVAR).disabled]).toEqual(["O nome do agente traz algo do primeiro cliente: norte. Escreva outro.", true]);
    for (const ruim of ["../../fora", "a/b", "com#sinal"]) {
      await m!.digitar(campo("O nome do agente lá"), ruim);
      await m!.esperar();
      expect([(q(".cn-hb-sim input") as HTMLInputElement).disabled, q(".cn-ag-estado")?.textContent]).toEqual([true, expect.stringMatching(ruim.startsWith("..") ? /^O nome do agente traz algo/ : /^O nome da pasta tem sinais/)]);
    }
    await m!.digitar(campo("O nome do agente lá"), "resumo");
    await m!.ate("o lugar livre", () => q("[data-destino-do-agente=livre]"));
    await marcarSim();
    expect(m!.botao(LEVAR).disabled).toBe(false);
    await m!.digitar(campo("O nome do agente lá"), " resumo bom ");
    await m!.ate("o lugar livre", () => q("[data-destino-do-agente=livre]"));
    expect(m!.botao(LEVAR).disabled).toBe(true);
    await marcarSim();
    await m!.clicar(LEVAR);
    expect([disco.ler(skill(BRAIN, "resumo bom")), rotinas()[0].nome, rotinas()[0].ligada]).toEqual([limpa, "resumo bom", false]);
  });

  it("nunca por cima: o que já há lá fica, e o que nasce com a folha aberta também", async () => {
    const { disco, rotinas } = await cena({ arquivos: { [skill(LOJA, "resumo-de-segunda")]: "minha\n" } });
    await abrir();
    expect(q(".cn-ag-estado")?.textContent).toContain("Nada se grava por cima");
    await limpar();
    expect(m!.botao(LEVAR).disabled).toBe(true);
    await m!.digitar(campo("O nome do agente lá"), "outro");
    await m!.ate("o lugar livre", () => q("[data-destino-do-agente=livre]"));
    await marcarSim();
    disco.gravar(skill(LOJA, "outro"), "de outro programa\n");
    await m!.clicar(LEVAR);
    expect([disco.ler(skill(LOJA, "outro")), disco.ler(skill(LOJA, "resumo-de-segunda")), rotinas()]).toEqual(["de outro programa\n", "minha\n", [rotina()]]);
  });

  it("sem ler todos os nomes do primeiro, não leva", async () => {
    const mao = maoDeEnsaio({ espacos: [NORTE, LOJA], arquivos: ARQUIVOS });
    const notas = mao.arquivos.notas();
    mao.arquivos.notas = () => ({ ...notas, listar: async (r, x) => ({ ...(await notas.listar(r, x)), fechadas: 1 }) });
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true })} bancada={new Bancada(mao)} guardaDasRotinas={rotinasNaMemoria(JSON.stringify([rotina()]))} criarTerminal={criarHeadless} semRelogio />);
    await m.clicar("Cérebros e habilidades");
    await m.clicar("Aba Habilidades");
    await abrir();
    await limpar();
    expect([q(".cn-ag-estado")?.textContent, m.botao(LEVAR).disabled]).toEqual([expect.stringContaining("o agente não vai"), true]);
  });
});

describe("desfazer", () => {
  const levar = async () => {
    await abrir();
    await limpar();
    await marcarSim();
    await m!.clicar(LEVAR);
    await m!.esperar();
  };
  it("tira o arquivo e a rotina que nasceram, e só eles", async () => {
    const { disco, rotinas } = await cena();
    const antes = disco.todos();
    await levar();
    expect(rotinas()).toHaveLength(2);
    await m!.clicar("Desfazer");
    expect([disco.todos(), rotinas(), recado()]).toEqual([antes, [rotina()], expect.stringContaining("resumo-de-segunda saiu de Loja Jatobá.")]);
  });
  it("com o texto mexido, os dois ficam", async () => {
    const { disco, rotinas } = await cena();
    await levar();
    disco.gravar(skill(LOJA, "resumo-de-segunda"), "mexi\n");
    await m!.clicar("Desfazer");
    expect([disco.ler(skill(LOJA, "resumo-de-segunda")), rotinas().length, recado()]).toEqual(["mexi\n", 2, expect.stringContaining("Alguém já mexeu em resumo-de-segunda")]);
  });
  it("com a rotina ligada, os dois ficam, e a pessoa é quem a ligou", async () => {
    const { disco, rotinas } = await cena();
    await levar();
    await m!.clicar("Rotinas");
    await act(async () => (q("[aria-label='Ligar: resumo-de-segunda']") as HTMLElement).click());
    expect(rotinas()[0].ligada).toBe(true);
    await m!.clicar("Desfazer");
    expect([disco.ler(skill(LOJA, "resumo-de-segunda")) !== null, rotinas().length]).toEqual([true, 2]);
  });
});
