// Dentro da sessão, na cara nova: a mesma sessão nas duas vistas sem perder nada, o
// jeito que só muda no clique da pessoa e o que a sessão deixou. Desligada, a de hoje.
import { act } from "react";
import { folgaDoJeito, lerJeito } from "@novasce/sessoes";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { linhaDe } from "../src/bancada/banco";
import type { CriarTerminal, TerminalDaTela } from "../src/bancada/terminal";
import { todasAsLinhas, ultimasLinhas } from "../src/bancada/tela";
import { Telas } from "../src/bancada/telas";
import cssDaSessao from "../src/cara/sessao.css?raw";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { BRAIN, maoDeEnsaio, telaDeEnsaio, type MaoDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const REPO = `${BRAIN}/repos/atelie-site`;
const SHIFT_TAB = "\u001b[Z";
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});
const q = (s: string) => m!.raiz.querySelector(s);
const todos = (s: string) => Array.from(m!.raiz.querySelectorAll(s));
const recado = () => q("[data-regiao=recado]")?.textContent ?? "";

async function cena(escolhas: Partial<Escolhas> = {}, preparar?: (mao: MaoDeEnsaio) => void) {
  const mao = maoDeEnsaio();
  preparar?.(mao);
  const relogio = { agora: Date.parse("2026-12-31T12:00:00Z") };
  const bancada = new Bancada(mao, () => relogio.agora, undefined, (ms) => mao.ensaio.esperar(ms));
  const termos: TerminalDaTela[] = [];
  const criar: CriarTerminal = (o) => {
    termos.push(criarHeadless(o));
    // As telas dos casos são de 80 colunas.
    termos.at(-1)!.resize(80, 30);
    return termos.at(-1)!;
  };
  m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...escolhas })} bancada={bancada} criarTerminal={criar} semRelogio />);
  const ler = async () => {
    relogio.agora += 2000;
    await act(async () => void window.dispatchEvent(new CustomEvent("tenancy:ler")));
    await m!.esperar();
  };
  const abrir = async (programa: "claude" | "codex" | "shell", mais: Partial<Parameters<Bancada["abrir"]>[0]> = {}) => {
    let s!: Awaited<ReturnType<Bancada["abrir"]>>;
    await act(async () => void (s = await bancada.abrir({ programa, pasta: REPO, nome: "Peça A", ...mais })));
    await m!.clicar("Sessões");
    return s;
  };
  const mostrar = async (id: string, texto: string) => {
    await act(async () => {
      mao.ensaio.mostrar(id, texto);
      await new Promise((r) => setTimeout(r, 20));
    });
    await ler();
  };
  return { mao, bancada, termos, abrir, mostrar, ler };
}

/** A CLI de mentira troca de modo a cada Shift+Tab, na ordem dada, começando no primeiro. */
function modos(c: Awaited<ReturnType<typeof cena>>, id: string, telas: string[]) {
  let i = 0;
  const escrever = c.mao.terminal.escrever.bind(c.mao.terminal);
  c.mao.terminal.escrever = async (t, dados) => {
    await escrever(t, dados);
    if (t === id && dados === SHIFT_TAB) c.mao.ensaio.mostrar(id, telas[(i = (i + 1) % telas.length)]);
  };
}
const teclas = (c: Awaited<ReturnType<typeof cena>>, id: string) => c.mao.ensaio.escrito(id).filter((d) => d.includes("\u001b[Z")).length;
const [MANUAL, SEGUE, PLANO, SEM_PERGUNTA] = ["a", "b", "c", "d"].map((x) => telaDeEnsaio(`CP-TEL-12-${x}.txt`));

describe("a mesma sessão nas duas vistas", () => {
  it("só as falas: nenhuma linha do terminal some, e a CLI não recebe nada", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    const id = s.terminal!.id;
    await c.mostrar(id, telaDeEnsaio("CP-TEL-11-a.txt"));
    const escritoAntes = c.mao.ensaio.escrito(id).length;
    const tamanho = c.mao.ensaio.terminais().at(-1)!.tamanho;
    await m!.clicar("Ver só as falas");
    expect(todos("[data-trecho]").map((x) => x.getAttribute("data-trecho"))).toEqual(["tela", "pessoa", "fala", "etapas", "fala", "etapas", "rodape"]);
    expect(todos(".recolhido button").map((b) => b.textContent)).toEqual(["4 etapas e 1 arquivo mudado", "Worked for 41s", "A caixa de escrever, no terminal"]);
    expect(q(".so-as-falas")!.textContent).not.toContain("npm test");
    for (const b of todos(".recolhido button")) await act(async () => (b as HTMLButtonElement).click());
    // Sem espaço nem marcador, o texto das duas vistas é o mesmo, na mesma ordem.
    const limpo = (t: string) => t.replace(/[\s⏺●❯>]/g, "");
    const daVista = todos("[data-trecho]").map((x) => (x.querySelector("pre") && x.matches(".recolhido") ? x.querySelector("pre")!.textContent : x.textContent)).join("\n");
    expect(limpo(daVista!)).toBe(limpo(todasAsLinhas(c.termos.at(-1)!).join("\n")));
    await m!.clicar("Voltar ao terminal");
    expect([!!q(".so-as-falas"), !!q("[data-falas]"), !!q("[data-regiao=terminal]")]).toEqual([false, false, true]);
    expect([c.mao.ensaio.escrito(id).length, c.mao.ensaio.terminais().at(-1)!.tamanho]).toEqual([escritoAntes, tamanho]);
  });

  it("o pedido de permissão aparece inteiro nas falas, com a resposta no alto", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    await m!.clicar("Ver só as falas");
    await c.mostrar(s.terminal!.id, telaDeEnsaio("CP-TEL-11-c.txt"));
    expect(q("[data-trecho=pedido]")?.textContent).toContain("Do you want to proceed?");
    // A pergunta só conta com a tela parada: a segunda leitura.
    await c.ler();
    expect(q("[data-regiao=sua-vez]")?.querySelectorAll(".resposta").length).toBeGreaterThan(0);
  });

  it("trocar de cara com as falas à vista mostra o terminal de hoje, sem nada da nova", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    await c.mostrar(s.terminal!.id, telaDeEnsaio("CP-TEL-11-a.txt"));
    await m!.clicar("Ver só as falas");
    await m!.clicar("Ajustes");
    await m!.clicar("Cara nova");
    await m!.clicar("Sessões");
    expect([q(".bancada")!.className, q("main")!.className]).toEqual(["bancada", "conteudo"]);
    expect(todos(".so-as-falas, .cabeca-de-dentro, .jeito, .folha-da-sessao, [data-falas], .cara").length).toBe(0);
    expect(["Renomear a sessão", "Dividir o painel", "Fechar a sessão"].every((b) => m!.temBotao(b))).toBe(true);
    expect([s.terminal !== null, c.mao.ensaio.sinais]).toEqual([true, []]);
  });
});

describe("o jeito da sessão", () => {
  it("abrir, ler e olhar nunca mandam a tecla do modo, e a CLI abre sem opção de permissão", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    const id = s.terminal!.id;
    for (const tela of [MANUAL, SEGUE, PLANO, SEM_PERGUNTA, MANUAL]) await c.mostrar(id, tela);
    await m!.clicar("Ver só as falas");
    await m!.clicar("Voltar ao terminal");
    await m!.clicar("Desta sessão");
    expect(teclas(c, id)).toBe(0);
    expect(c.mao.ensaio.terminais().at(-1)!.pedido.args.join(" ")).not.toMatch(/permission|dangerously/);
    expect(q("[data-jeito]")?.getAttribute("data-jeito")).toBe("antes");
  });

  it("Segue sozinha é o clique da pessoa, uma tecla, e só acaba bem quando a CLI confirma", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    const id = s.terminal!.id;
    modos(c, id, [MANUAL, SEGUE, PLANO]);
    await c.mostrar(id, MANUAL);
    expect([m!.botao("Pergunta antes").getAttribute("aria-pressed"), m!.botao("Segue sozinha").getAttribute("aria-pressed")]).toEqual(["true", "false"]);
    await m!.clicar("Segue sozinha");
    await m!.ate("a confirmação", () => recado().includes("sem perguntar"));
    expect([teclas(c, id), m!.botao("Segue sozinha").getAttribute("aria-pressed")]).toEqual([1, "true"]);
    await m!.clicar("Segue sozinha");
    expect(teclas(c, id)).toBe(1);
    await m!.clicar("Pergunta antes");
    await m!.ate("a volta", () => recado().includes("pergunta antes"));
    expect([teclas(c, id), q("[data-jeito]")?.getAttribute("data-jeito")]).toEqual([3, "antes"]);
  });

  it("o modo escolhido não fica guardado: reabrir sobe a CLI do jeito dela", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    await c.mostrar(s.terminal!.id, SEGUE);
    expect(JSON.stringify(linhaDe(s))).not.toMatch(/jeito|segue|permission/i);
    await act(async () => c.mao.ensaio.sair(s.terminal!.id, 0));
    await act(async () => c.bancada.reabrir(s.id));
    await c.ler();
    expect(q("[data-jeito]")?.getAttribute("data-jeito")).not.toBe("segue");
    expect(c.mao.ensaio.terminais().at(-1)!.pedido.args.join(" ")).not.toMatch(/permission|dangerously/);
  });

  it("trabalhando, com um pedido ou com texto na caixa, os dois botões esperam", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    const id = s.terminal!.id;
    const comTexto = MANUAL.replace("❯ ", "❯ meio pedido");
    const trabalhando = MANUAL.replace("● Pronto", "✻ Pensando… (3s · esc to interrupt)\n\n● Pronto").replace("? for shortcuts", "esc to interrupt");
    for (const tela of [comTexto, trabalhando, telaDeEnsaio("CP-TEL-11-c.txt")]) {
      await c.mostrar(id, tela);
      expect([m!.botao("Segue sozinha").disabled, m!.botao("Pergunta antes").disabled]).toEqual([true, true]);
    }
    // O pedido que chega depois da última leitura: o botão ainda parece livre, e o clique relê a tela.
    await c.mostrar(id, MANUAL);
    await act(async () => {
      c.mao.ensaio.mostrar(id, telaDeEnsaio("CP-TEL-11-c.txt"));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(m!.botao("Segue sozinha").disabled).toBe(false);
    await m!.clicar("Segue sozinha");
    expect(recado()).toContain("A sessão está ocupada.");
    expect(teclas(c, id)).toBe(0);
  });

  it("a CLI que não confirma: para, diz em que jeito ficou e não insiste", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    const id = s.terminal!.id;
    await c.mostrar(id, MANUAL);
    await m!.clicar("Segue sozinha");
    expect(q(".outro-jeito")?.textContent).toBe("Trocando");
    await act(async () => void (await new Promise((r) => setTimeout(r, 4_000))));
    await m!.ate("o aviso", () => recado().includes("não se confirmou"));
    expect(recado()).toContain("A sessão está em: Pergunta antes.");
    expect(teclas(c, id)).toBe(1);
  }, 15_000);

  it("um modo que o app não conhece não vira Pergunta antes, e outra IA não tem o controle", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    await c.mostrar(s.terminal!.id, telaDeEnsaio("CP-TEL-12-f.txt"));
    expect(todos(".jeito [aria-pressed=true]").length).toBe(0);
    expect(q(".outro-jeito")?.textContent).toBe("Ela não diz o jeito. Use Shift+Tab no terminal.");
    await c.mostrar(s.terminal!.id, SEM_PERGUNTA);
    expect(q(".outro-jeito")?.textContent).toBe("Não pergunta nada");
    await c.abrir("codex", { nome: "Peça B" });
    await act(async () => (q(`[data-sessao="${c.bancada.sessoes().at(-1)!.id}"]`) as HTMLElement).click());
    expect([!!q(".jeito"), m!.temBotao("Ver só as falas")]).toEqual([false, true]);
  });
});

/** Com linha de status própria, a CLI não mostra a dica dos atalhos: no modo que pergunta, o rodapé fica sem marca. */
describe("o clique em Pergunta antes nunca solta a sessão", () => {
  const NO_RODAPE = { antes: "", segue: "⏵⏵ accept edits on (shift+tab to cycle)", "so-planeja": "⏸ plan mode on (shift+tab to cycle)", auto: "⏵⏵ auto mode on (shift+tab to cycle)", "nunca-pergunta": "⏵⏵ bypass permissions on (shift+tab to cycle)", outro: "⏵⏵ outro modo on (shift+tab to cycle)" };
  type Modo = keyof typeof NO_RODAPE;
  const CICLOS: Modo[][] = [
    ["antes", "segue", "so-planeja"],
    ["antes", "segue", "so-planeja", "auto"],
    ["antes", "segue", "so-planeja", "nunca-pergunta", "auto"],
    ["antes", "segue", "outro", "so-planeja"],
    // Uma CLI em que a volta não passa pelo modo que pergunta.
    ["segue", "nunca-pergunta", "auto"],
  ];
  /** `status` é a linha da pessoa. `diz`: a CLI que escreve a marca também no modo que pergunta. */
  const tela = (modo: Modo, status: boolean | string, diz = false) => {
    const sem = MANUAL.slice(0, MANUAL.indexOf("  ? for shortcuts"));
    const marca = NO_RODAPE[modo] || (diz ? "⏸ manual mode on" : "");
    const linhas = status ? [`  ${status === true ? "lia, Ateliê de exemplo" : status}`, marca && `  ${marca}`] : [`  ${marca || "? for shortcuts"}`];
    return sem + linhas.filter(Boolean).join("\n");
  };

  /** Com a versão, o app lê a da CLI ao abrir, como na cara nova. */
  async function bancadaComTelas(versao?: string) {
    const mao = maoDeEnsaio();
    if (versao) mao.ensaio.clis.claude = { versao, ajuda: "" };
    // A tela com que a CLI de ensaio abre chegaria por cima da do ciclo.
    mao.ensaio.telaInicial.claude = "";
    const bancada = new Bancada(mao, () => Date.now(), undefined, (ms) => mao.ensaio.esperar(ms));
    bancada.anotar = !!versao;
    const telas = new Telas(bancada, (o) => {
      const t = criarHeadless(o);
      t.resize(80, 30);
      return t;
    }, () => false);
    const ciclos = new Map<string, { modos: Modo[]; i: number; status: boolean | string; diz: boolean; teclas: number; recebido: string[]; semRodapeDepoisDe?: number; rodapeVoltaEm?: number; antesDeMostrar?: () => Promise<void> }>();
    const escrever = mao.terminal.escrever.bind(mao.terminal);
    mao.terminal.escrever = async (t, dados) => {
      await escrever(t, dados);
      const c = ciclos.get(t);
      if (!c) return;
      c.recebido.push(dados);
      if (dados !== SHIFT_TAB) return;
      c.teclas += 1;
      await c.antesDeMostrar?.();
      c.i = (c.i + 1) % c.modos.length;
      const calada = c.teclas >= (c.semRodapeDepoisDe ?? Infinity);
      mao.ensaio.mostrar(t, calada ? tela("antes", c.status || true) : tela(c.modos[c.i], c.status, c.diz));
      if (calada && c.rodapeVoltaEm) {
        c.semRodapeDepoisDe = undefined;
        setTimeout(() => mao.ensaio.mostrar(t, tela(c.modos[c.i], c.status, c.diz)), c.rodapeVoltaEm);
      }
    };
    const abrir = async (modos: Modo[], i: number, status: boolean | string, diz = false) => {
      const s = await bancada.abrir({ programa: "claude", pasta: REPO, nome: "Peça" });
      const c = { modos, i, status, diz, teclas: 0, recebido: [] as string[], semRodapeDepoisDe: undefined as number | undefined, rodapeVoltaEm: undefined as number | undefined, antesDeMostrar: undefined as (() => Promise<void>) | undefined };
      ciclos.set(s.terminal!.id, c);
      mao.ensaio.mostrar(s.terminal!.id, tela(modos[i], status, diz));
      const noCiclo = () => JSON.stringify(lerJeito(ultimasLinhas(telas.painel(s.terminal!.id)!))) === JSON.stringify(lerJeito(tela(modos[i], status, diz)));
      for (let n = 0; n < 50 && !noCiclo(); n++) await new Promise((r) => setTimeout(r, 20));
      expect(noCiclo()).toBe(true);
      return { id: s.id, terminal: s.terminal!.id, c };
    };
    return { telas, abrir };
  }
  const folga = (m: Modo) => folgaDoJeito({ jeito: m === "outro" ? null : m, comMarca: m !== "antes" });

  it.concurrent("em todo ciclo, de toda partida, com e sem linha de status", async () => {
    const { telas, abrir } = await bancadaComTelas();
    const rodadas: { nome: string; partida: Modo; r: ReturnType<Telas["mudarJeito"]>; s: Awaited<ReturnType<typeof abrir>>; status: boolean }[] = [];
    for (const modos of CICLOS)
      for (const status of [true, false])
        for (let i = 0; i < modos.length; i++) {
          const s = await abrir(modos, i, status);
          rodadas.push({ nome: `${modos.join(">")} de ${modos[i]}${status ? ", com status" : ""}`, partida: modos[i], r: telas.mudarJeito(s.id, "antes"), s, status });
        }
    expect(rodadas.length).toBe(38);
    for (const { nome, partida, r, s, status } of rodadas) {
      const fim = await r;
      const parou = s.c.modos[s.c.i];
      expect(folga(parou), nome).toBeLessThanOrEqual(folga(partida));
      // Sem ler a partida, ou sem ter como ler o modo que pergunta, nenhuma tecla; sem chegar, nunca diz que chegou.
      if (partida === "outro" || (partida === "antes" && status)) expect([s.c.teclas, fim], nome).toEqual([0, { trocou: false, porque: "nao-le", agora: null }]);
      else if (status) expect([s.c.teclas, fim], nome).toEqual([0, { trocou: false, porque: "nao-mostra", agora: partida }]);
      else if (s.c.modos.includes("antes")) expect([parou, fim.trocou], nome).toEqual(["antes", true]);
      else expect(fim, nome).toMatchObject({ trocou: false, porque: "nao-confirmou" });
    }
  }, 30_000);

  it.concurrent("o rodapé que chega em pedaços não para a volta num modo solto", async () => {
    const { telas, abrir } = await bancadaComTelas();
    const s = await abrir(["antes", "segue", "so-planeja", "nunca-pergunta", "auto"], 1, false);
    const termo = telas.painel(s.terminal)!;
    // Antes de cada modo novo, a linha dele some por um instante: parece o modo sem marca.
    s.c.antesDeMostrar = async () => {
      termo.write(`\u001b[2J\u001b[H${tela("antes", true).replace(/\n/g, "\r\n")}`);
      await new Promise((r) => setTimeout(r, 300));
    };
    expect(await telas.mudarJeito(s.id, "antes")).toMatchObject({ trocou: true });
    expect(s.c.modos[s.c.i]).toBe("antes");
  }, 15_000);

  it.concurrent("o rodapé que para de dizer o modo, em qualquer tecla da volta: nenhuma tecla a mais, e não diz que trocou", async () => {
    const { telas, abrir } = await bancadaComTelas();
    const rodadas = [];
    for (const modos of CICLOS.slice(0, 3))
      for (const calaEm of [1, 2, 3].filter((n) => n < modos.length)) {
        const s = await abrir(modos, 1, false);
        s.c.semRodapeDepoisDe = calaEm;
        rodadas.push({ s, calaEm, r: telas.mudarJeito(s.id, "antes") });
      }
    expect(rodadas.length).toBe(8);
    for (const { s, calaEm, r } of rodadas) {
      expect(await r).toEqual({ trocou: false, porque: "sem-marca", agora: null });
      expect(s.c.teclas).toBe(calaEm);
      // Calada, ela não recebe tecla nenhuma depois.
      telas.ler(null);
      expect(s.c.teclas).toBe(calaEm);
    }
  }, 20_000);

  it.concurrent("o modo que volta a aparecer solto, depois de sumir no meio da troca, não fica", async () => {
    const { telas, abrir } = await bancadaComTelas();
    const s = await abrir(["antes", "segue", "so-planeja", "nunca-pergunta", "auto"], 1, false);
    s.c.semRodapeDepoisDe = 2;
    s.c.rodapeVoltaEm = 7_000;
    expect(await telas.mudarJeito(s.id, "antes")).toMatchObject({ trocou: false, porque: "sem-marca" });
    expect(s.c.modos[s.c.i]).toBe("nunca-pergunta");
    for (let i = 0; i < 60 && s.c.modos[s.c.i] !== "antes"; i++) {
      telas.ler(null);
      await new Promise((x) => setTimeout(x, 200));
    }
    expect(lerJeito(ultimasLinhas(telas.painel(s.terminal)!))?.jeito).toBe("antes");
  }, 30_000);

  it.concurrent("quem ganha linha de status no meio do caminho: a volta para onde o modo some, e o app passa a saber", async () => {
    const { telas, abrir } = await bancadaComTelas();
    const s = await abrir(["antes", "segue", "so-planeja"], 0, false);
    expect(await telas.mudarJeito(s.id, "segue")).toMatchObject({ trocou: true });
    s.c.status = true;
    expect(await telas.mudarJeito(s.id, "antes")).toMatchObject({ trocou: false, porque: "sem-marca" });
    // Dali em diante ela não mostra, e o app sabe disso.
    expect(await telas.mudarJeito(s.id, "antes")).toEqual({ trocou: false, porque: "nao-le", agora: null });
  }, 20_000);

  it.concurrent("o que a pessoa digita no meio da troca espera a volta acabar, e chega inteiro", async () => {
    const { telas, abrir } = await bancadaComTelas();
    const s = await abrir(["antes", "segue", "so-planeja", "nunca-pergunta", "auto"], 1, false);
    const r = telas.mudarJeito(s.id, "antes");
    await new Promise((x) => setTimeout(x, 100));
    (telas.painel(s.terminal) as unknown as { input(x: string): void }).input("oi");
    (telas.painel(s.terminal) as unknown as { input(x: string): void }).input("\u001b[1;1R");
    expect(await r).toMatchObject({ trocou: true });
    expect(s.c.recebido.filter((x) => x !== SHIFT_TAB)).toEqual(["\u001b[1;1R", "oi"]);
    expect([s.c.recebido.at(-1), s.c.modos[s.c.i]]).toEqual(["oi", "antes"]);
  }, 15_000);

  const DIZ_TODOS = "2.1.203 (Claude Code)";
  const TRES_A_CINCO = CICLOS.slice(0, 4);

  it.concurrent("com linha de status e a CLI que diz todos os modos, calando em qualquer tecla da volta: nunca acaba mais solta do que estava", async () => {
    const { telas, abrir } = await bancadaComTelas(DIZ_TODOS);
    const rodadas = [];
    for (const modos of CICLOS)
      for (let i = 0; i < modos.length; i++)
        for (let calaEm = 0; calaEm <= modos.length; calaEm++) {
          const s = await abrir(modos, i, true, true);
          if (calaEm) s.c.semRodapeDepoisDe = calaEm;
          rodadas.push({ nome: `${modos.join(">")} de ${modos[i]}, calada na tecla ${calaEm}`, partida: modos[i], calaEm, s, r: telas.mudarJeito(s.id, "antes") });
        }
    expect(rodadas.length).toBe(94);
    for (const { nome, partida, calaEm, s, r } of rodadas) {
      const fim = await r;
      const parou = s.c.modos[s.c.i];
      expect(folga(parou), nome).toBeLessThanOrEqual(folga(partida));
      if (partida === "antes") expect([s.c.teclas, fim], nome).toEqual([0, { trocou: true, antes: "antes" }]);
      else if (partida === "outro") expect([s.c.teclas, fim], nome).toEqual([0, { trocou: false, porque: "nao-le", agora: null }]);
      // Dali a volta passaria por um modo mais solto, e esta sessão ainda não mostrou quando pergunta antes.
      else if (partida === "segue" || partida === "so-planeja") expect([s.c.teclas, fim], nome).toEqual([0, { trocou: false, porque: "nao-mostra", agora: partida }]);
      else {
        const faltam = (s.c.modos.indexOf("antes") - s.c.modos.indexOf(partida) + s.c.modos.length) % s.c.modos.length;
        const chega = s.c.modos.includes("antes") && (calaEm === 0 || calaEm > faltam);
        expect([fim.trocou, parou === "antes" || !chega], nome).toEqual([chega, true]);
      }
    }
  }, 60_000);

  it.concurrent("a linha de status que imita a CLI, e a versão que não diz todos os modos: nenhuma tecla, e nunca diz que trocou", async () => {
    for (const [versao, diz, dela] of [
      ...["⏸ manual mode on", "manual mode on (shift+tab to cycle)", "⏵⏵ accept edits on", "? for shortcuts"].map((x) => [DIZ_TODOS, true, x] as const),
      ...["lia, Ateliê de exemplo", "modo: manual mode on", "lia ⏵⏵ accept edits on"].map((x) => ["2.1.202 (Claude Code)", false, x] as const),
    ]) {
      const { telas, abrir } = await bancadaComTelas(versao);
      for (const modos of TRES_A_CINCO)
        for (let i = 0; i < modos.length; i++) {
          const s = await abrir(modos, i, dela, diz);
          for (const para of ["antes", "segue"] as const) expect([(await telas.mudarJeito(s.id, para)).trocou, s.c.teclas], `${dela}, de ${modos[i]} para ${para}`).toEqual([false, 0]);
          expect(["nao-le", "nao-mostra"]).toContain(telas.comoTrocar(s.id));
        }
    }
  }, 30_000);

  it.concurrent("a linha de status que só cita um modo no meio do texto não atrapalha quem diz todos", async () => {
    const { telas, abrir } = await bancadaComTelas(DIZ_TODOS);
    for (const dela of ["modo: manual mode on", "lia ⏵⏵ bypass permissions on", "shift+tab, accept edits on"]) {
      const s = await abrir(["antes", "segue", "so-planeja", "nunca-pergunta", "auto"], 4, dela, true);
      expect([await telas.mudarJeito(s.id, "antes"), s.c.teclas, s.c.modos[s.c.i]], dela).toEqual([{ trocou: true, antes: "auto" }, 1, "antes"]);
      // Mostrou quando pergunta: daqui em diante é uma sessão como as outras, de ida e de volta.
      expect([await telas.mudarJeito(s.id, "segue"), s.c.modos[s.c.i]], dela).toEqual([{ trocou: true, antes: "antes" }, "segue"]);
      expect([await telas.mudarJeito(s.id, "antes"), s.c.modos[s.c.i]], dela).toEqual([{ trocou: true, antes: "segue" }, "antes"]);
    }
  }, 30_000);

  it.concurrent("a CLI que promete e cala: a promessa cai, e os botões se apagam", async () => {
    const { telas, abrir } = await bancadaComTelas(DIZ_TODOS);
    const s = await abrir(["antes", "segue", "so-planeja", "auto"], 3, true, false);
    expect(telas.comoTrocar(s.id)).toBe("pode");
    expect(await telas.mudarJeito(s.id, "antes")).toMatchObject({ trocou: false, porque: "sem-marca" });
    expect([s.c.teclas, telas.comoTrocar(s.id)]).toEqual([1, "nao-le"]);
    // De volta ao modo que a IA decide, pela pessoa, ela não promete mais nada.
    telas.painel(s.terminal)!.write(`\u001b[2J\u001b[H${tela("auto", true).replace(/\n/g, "\r\n")}`);
    await new Promise((x) => setTimeout(x, 50));
    expect(telas.comoTrocar(s.id)).toBe("nao-mostra");
  }, 20_000);

  // O limite que já havia, e que a cabeça do recado diz: quem parte de um modo menos solto passa
  // pelos mais soltos, e a CLI que calasse de vez bem num deles ficaria nele.
  it.concurrent("o limite: só quem já mostrou que pergunta, partindo do segue ou do planeja, e só se a CLI calar de vez num modo mais solto", async () => {
    const { telas, abrir } = await bancadaComTelas(DIZ_TODOS);
    const rodadas = [];
    for (const modos of CICLOS.slice(0, 3))
      for (let i = 0; i < modos.length; i++)
        for (let calaEm = 1; calaEm < modos.length; calaEm++) {
          const s = await abrir(modos, i, false, true);
          s.c.semRodapeDepoisDe = calaEm;
          rodadas.push({ partida: modos[i], s, r: telas.mudarJeito(s.id, "antes") });
        }
    const soltas = new Set<string>();
    for (const { partida, s, r } of rodadas) {
      const fim = await r;
      const parou = s.c.modos[s.c.i];
      if (folga(parou) <= folga(partida)) continue;
      soltas.add(`de ${partida} em ${parou}`);
      expect(fim).toEqual({ trocou: false, porque: "sem-marca", agora: null });
    }
    expect([...soltas].sort()).toEqual(["de segue em auto", "de segue em nunca-pergunta", "de so-planeja em auto", "de so-planeja em nunca-pergunta"]);
  }, 30_000);

  const digitar = (telas: Telas, terminal: string, x: string) => (telas.painel(terminal) as unknown as { input(x: string): void }).input(x);

  it.concurrent("a troca falha com o modo à vista: o que a pessoa digitou volta à caixa, sem o Enter", async () => {
    const { telas, abrir } = await bancadaComTelas();
    // A volta inteira não acha o modo que pergunta, e para no de partida ou num menos solto.
    const s = await abrir(["segue", "nunca-pergunta", "auto"], 0, false);
    const r = telas.mudarJeito(s.id, "antes");
    await new Promise((x) => setTimeout(x, 100));
    for (const x of ["apague", " tudo\r"]) digitar(telas, s.terminal, x);
    expect(await r).toMatchObject({ trocou: false, porque: "nao-confirmou", agora: "segue", escrito: "na-caixa" });
    expect(s.c.recebido.filter((x) => x !== SHIFT_TAB)).toEqual(["apague tudo"]);
    expect([s.c.recebido.at(-1), telas.escrito(s.id)]).toEqual(["apague tudo", null]);
  }, 15_000);

  it.concurrent("duas linhas, sem a colagem marcada, não voltam à caixa: ficam à vista", async () => {
    const { telas, abrir } = await bancadaComTelas();
    for (const colagem of [false, true]) {
      const s = await abrir(["segue", "nunca-pergunta", "auto"], 0, false);
      if (colagem) await new Promise<void>((x) => telas.painel(s.terminal)!.write("\u001b[?2004h", x));
      const r = telas.mudarJeito(s.id, "antes");
      await new Promise((x) => setTimeout(x, 100));
      digitar(telas, s.terminal, "um\rdois\r");
      expect(await r).toMatchObject({ trocou: false, escrito: colagem ? "na-caixa" : "a-vista" });
      expect(s.c.recebido.filter((x) => x !== SHIFT_TAB)).toEqual(colagem ? ["\u001b[200~um\rdois\u001b[201~"] : []);
      expect(telas.escrito(s.id)).toBe(colagem ? null : "um\ndois");
    }
  }, 30_000);

  it.concurrent("o modo sumiu, em qualquer tecla da volta: nada do que foi digitado chega à CLI, nem o que vem até ela parar de escrever", async () => {
    const { telas, abrir } = await bancadaComTelas();
    const rodadas = [];
    for (const calaEm of [1, 2, 3]) {
      const s = await abrir(["antes", "segue", "so-planeja", "nunca-pergunta", "auto"], 1, false);
      s.c.semRodapeDepoisDe = calaEm;
      rodadas.push({ s, r: telas.mudarJeito(s.id, "antes") });
    }
    await new Promise((x) => setTimeout(x, 100));
    // Quem escreve devagar atravessa o fim da troca: o resto da frase também não vai com o Enter.
    const letras = [..."apague o que sobrou"];
    for (let i = 0; i < letras.length; i++) {
      for (const { s } of rodadas) digitar(telas, s.terminal, letras[i]);
      await new Promise((x) => setTimeout(x, 420));
    }
    for (const { s } of rodadas) digitar(telas, s.terminal, "\r");
    for (const { s, r } of rodadas) {
      expect(await r).toEqual({ trocou: false, porque: "sem-marca", agora: null, escrito: "a-vista" });
      expect([s.c.recebido.filter((x) => x !== SHIFT_TAB), telas.escrito(s.id)]).toEqual([[], "apague o que sobrou"]);
      // Com a tela de volta, é a pessoa que põe na caixa, e ainda sem o Enter.
      expect(telas.porOEscritoNaCaixa(s.id)).toBe(true);
      await new Promise((x) => setTimeout(x, 20));
      expect([s.c.recebido.at(-1), telas.escrito(s.id)]).toEqual(["apague o que sobrou", null]);
    }
  }, 40_000);

  it.concurrent("a tecla que só vale depois de a CLI destravar não deixa a sessão solta", async () => {
    const { telas, abrir } = await bancadaComTelas();
    const s = await abrir(["antes", "segue", "so-planeja", "nunca-pergunta", "auto"], 2, false);
    let destravar!: () => void;
    const travada = new Promise<void>((r) => (destravar = r));
    s.c.antesDeMostrar = () => travada;
    const r = telas.mudarJeito(s.id, "antes");
    setTimeout(() => {
      s.c.antesDeMostrar = undefined;
      destravar();
    }, 7_000);
    expect(await Promise.race([r, new Promise((x) => setTimeout(() => x("travou"), 20_000))])).toBeTruthy();
    for (let i = 0; i < 40 && s.c.modos[s.c.i] !== "antes" && s.c.modos[s.c.i] !== "so-planeja"; i++) {
      telas.ler(null);
      await new Promise((x) => setTimeout(x, 200));
    }
    expect(lerJeito(ultimasLinhas(telas.painel(s.terminal)!))?.jeito).toBe("antes");
  }, 30_000);

  it("na tela: o que foi digitado na troca que falhou fica acima do terminal, e é a pessoa que manda", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    const id = s.terminal!.id;
    await c.mostrar(id, MANUAL);
    const aoTerminal = () => c.mao.ensaio.escrito(id).filter((x) => !x.includes(SHIFT_TAB)).join("");
    const antes = aoTerminal();
    await m!.clicar("Segue sozinha");
    (c.termos.at(-1) as unknown as { input(x: string): void }).input("monte a página\r");
    await act(async () => void (await new Promise((r) => setTimeout(r, 4_000))));
    await m!.ate("o aviso", () => recado().includes("não se confirmou"));
    expect(recado()).toContain("O que você escreveu não foi enviado: está acima do terminal.");
    expect([q("[data-regiao=nao-enviado] .texto-da-faixa")?.textContent, aoTerminal()]).toEqual(["monte a página", antes]);
    await m!.clicar("copiar");
    expect(q("[data-regiao=nao-enviado]")).not.toBeNull();
    // Com um pedido na tela, pôr na caixa seria responder a ele.
    await c.mostrar(id, telaDeEnsaio("CP-TEL-11-c.txt"));
    await m!.clicar("pôr na caixa");
    expect([recado().includes("não está livre"), aoTerminal()]).toEqual([true, antes]);
    await c.mostrar(id, MANUAL);
    await m!.clicar("pôr na caixa");
    expect([q("[data-regiao=nao-enviado]"), aoTerminal()]).toEqual([null, `${antes}monte a página`]);
  }, 15_000);

  const apagados = () => ["Pergunta antes", "Segue sozinha"].map((b) => m!.botao(b).disabled);

  it("na tela: o rodapé que não diz o jeito apaga os dois botões, com o porquê e o outro caminho", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    await c.mostrar(s.terminal!.id, telaDeEnsaio("CP-TEL-12-e.txt"));
    expect(apagados()).toEqual([true, true]);
    expect(q(".outro-jeito")?.textContent).toBe("Ela não diz o jeito. Use Shift+Tab no terminal.");
    expect(m!.botao("Pergunta antes").title).toContain("No terminal dela, Shift+Tab troca.");
    for (const botao of ["Pergunta antes", "Segue sozinha"]) await m!.clicar(botao);
    expect([teclas(c, s.terminal!.id), recado()]).toEqual([0, ""]);
  });

  it.each([
    ["2.1.202 (Claude Code)", true],
    ["2.1.203 (Claude Code)", false],
    [null, true],
  ])("na tela: com linha de status, num modo que a IA decide, a versão %s deixa os botões apagados: %s", async (versao, apaga) => {
    const c = await cena({}, (mao) => void (mao.ensaio.clis.claude = versao ? { versao, ajuda: "" } : "nao-responde"));
    const s = await c.abrir("claude");
    await c.mostrar(s.terminal!.id, tela("auto", true));
    expect([q("[data-jeito]")?.getAttribute("data-jeito"), ...apagados()]).toEqual(["auto", apaga, apaga]);
    expect(q(".outro-jeito")?.textContent).toBe(apaga ? "A IA decide. Aqui a troca não se confirma. Use Shift+Tab no terminal." : "A IA decide");
  });

  it("com a cara nova desligada, abrir a sessão não pergunta a versão", async () => {
    for (const [anotar, vezes] of [[false, 0], [true, 1]] as const) {
      const mao = maoDeEnsaio();
      const versao = vi.spyOn(mao.cli, "versao");
      const bancada = new Bancada(mao, () => 0, undefined, (ms) => mao.ensaio.esperar(ms));
      bancada.anotar = anotar;
      const s = await bancada.abrir({ programa: "claude", pasta: REPO, nome: "Peça" });
      await Promise.resolve();
      expect([versao.mock.calls.length, s.dizTodosOsModos]).toEqual([vezes, anotar || undefined]);
      expect(JSON.stringify(linhaDe(s))).not.toContain("dizTodosOsModos");
    }
  });

  it("na tela: com a CLI que diz todos os modos, quem tem linha de status tem o botão de volta", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    const id = s.terminal!.id;
    modos(c, id, (["auto", "antes", "segue", "so-planeja"] as const).map((x) => tela(x, true, true)));
    await c.mostrar(id, tela("auto", true, true));
    await m!.clicar("Pergunta antes");
    await m!.ate("a confirmação", () => recado().includes("agora pergunta antes"));
    expect([teclas(c, id), m!.botao("Pergunta antes").getAttribute("aria-pressed"), ...apagados()]).toEqual([1, "true", false, false]);
  });

  it("na tela: a linha de status que escreve igual à CLI apaga os botões, e sozinha não vira o jeito da sessão", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    const dela = "⏸ manual mode on";
    await c.mostrar(s.terminal!.id, tela("auto", dela, true));
    expect([q("[data-jeito]")?.getAttribute("data-jeito"), ...apagados()]).toEqual(["auto", true, true]);
    await c.ler();
    // A CLI calou: sobra a linha dela, que diz outra coisa.
    await c.mostrar(s.terminal!.id, tela("antes", dela));
    expect([q("[data-jeito]"), ...apagados()]).toEqual([null, true, true]);
  });
});

describe("desligada, o estilo da sessão não alcança a cara de hoje", () => {
  it("toda regra do arquivo está presa à cara nova, e .fala só vale dentro das falas", () => {
    const partir = (x: string) => x.split(/,(?![^(]*\))/).map((y) => y.trim());
    const regras = Array.from(cssDaSessao.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g), (r) => r[1].trim()).filter((r) => !r.startsWith("@"));
    expect(regras.length).toBeGreaterThan(50);
    expect(regras.flatMap(partir).filter((r) => !/^(:where\(\.cara\)|\.cara|\.janela\[data-cara="nova"\]) /.test(r))).toEqual([]);
    expect(regras.flatMap(partir).filter((r) => /\.fala\b/.test(r) && !r.includes(".so-as-falas .fala"))).toEqual([]);
  });
});

describe("Desta sessão", () => {
  const antes = (mao: MaoDeEnsaio) => {
    mao.ensaio.arquivos.gravar(`${BRAIN}/envios/a-enviar/2026-12-30 Bia - o papel/mensagem.txt`, "Oi!\n");
    mao.ensaio.repos[REPO].novos = ["velho.html"];
  };

  it("mostra só o que apareceu depois de abrir, com o número no botão", async () => {
    const c = await cena({}, antes);
    await c.abrir("claude");
    expect(m!.botao("Desta sessão")).toBeTruthy();
    c.mao.ensaio.arquivos.gravar(`${BRAIN}/envios/a-enviar/2026-12-31 Ana Luz - a prova/mensagem.txt`, "Oi!\n");
    c.mao.ensaio.arquivos.gravar(`${BRAIN}/continuar/a-continuar/2026-12-31 Ateliê - a capa/LEIA.txt`, "ONDE PAROU\nFalta a cor.\n");
    c.mao.ensaio.repos[REPO].novos = ["velho.html", "provas/capa.pdf", "src/capa.ts", ".cache/x.png"];
    c.mao.ensaio.repos[REPO].gravados = ["pagina.html"];
    await m!.clicar("Desta sessão");
    expect(m!.botao("Desta sessão, 4")).toBeTruthy();
    expect(todos(".grupo-da-folha h3").map((x) => x.textContent)).toEqual(["Para mandar", "Para olhar", "Para continuar depois"]);
    expect(todos(".grupo-da-folha li .uma-linha").map((x) => x.textContent)).toEqual(["2026-12-31 Ana Luz - a prova", "pagina.html", "provas/capa.pdf", "2026-12-31 Ateliê - a capa"]);
    c.mao.ensaio.arquivos.gravar(`${REPO}/provas/capa.pdf`, "x");
    await m!.clicar("Mostrar na pasta: provas/capa.pdf");
    expect(c.mao.ensaio.pastasAbertas).toEqual([`${REPO}/provas`]);
    await m!.clicar("Abrir: 2026-12-31 Ana Luz - a prova");
    expect(q("[data-pagina]")?.getAttribute("data-pagina")).toBe("envios");
  });

  it("sem nada novo diz isso, o nome se troca ali e Esc fecha", async () => {
    const c = await cena({}, antes);
    const s = await c.abrir("claude");
    await m!.clicar("Desta sessão");
    expect(q(".folha-da-sessao")?.textContent).toContain("Esta sessão ainda não deixou nada para você.");
    const campo = q(".campo-do-nome input") as HTMLInputElement;
    await m!.digitar(campo, "A capa");
    await act(async () => void campo.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect([s.nome, s.nomeManual]).toEqual(["A capa", true]);
    await act(async () => void campo.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(q(".folha-da-sessao")).toBeNull();
  });

  it("a sessão que abriu antes da cara nova diz que não dá para separar, e a de hoje não anota nada", async () => {
    const c = await cena({ caraNova: false }, antes);
    const s = await c.abrir("claude");
    expect(s.antes).toBeUndefined();
    expect(c.mao.ensaio.gits.filter((g) => ["ls-files", "diff"].includes(g.args[0]))).toEqual([]);
    await m!.clicar("Ajustes");
    await m!.clicar("Cara nova");
    await m!.clicar("Sessões");
    await m!.clicar("Desta sessão");
    expect(q(".folha-da-sessao")?.textContent).toContain("não dá para separar");
    expect(q(".folha-da-sessao")?.textContent).not.toContain("ainda não deixou nada");
  });

  it("no worktree, diz quantos commits faltam juntar", async () => {
    const c = await cena();
    const caminho = `${REPO}/.worktrees/sessao-1-2026-12-31`;
    const branch = "sessao-1-2026-12-31";
    c.mao.ensaio.repos[REPO].worktrees[caminho] = { head: branch, mergeEmCurso: false, rastreadosMudados: 0, soltos: 0 };
    c.mao.ensaio.repos[REPO].branches[branch] = { commitsForaDaMain: 3, data: 1, assunto: "A capa" };
    await c.abrir("claude", { pasta: caminho, worktree: { repo: REPO, caminho, branch } });
    await m!.clicar(/^Desta sessão/);
    expect(q(".grupo-da-folha")?.textContent).toContain("3 commits fora da principal");
  });

  it("copiar a última resposta leva só a fala, com as linhas juntas", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    await c.mostrar(s.terminal!.id, MANUAL.replace("● Pronto: três notas resumidas.", ""));
    await m!.clicar("Desta sessão");
    await m!.clicar("Copiar a última resposta");
    expect(recado()).toContain("Ainda não há resposta");
    await c.mostrar(s.terminal!.id, telaDeEnsaio("CP-TEL-11-a.txt"));
    await m!.clicar("Copiar a última resposta");
    expect(c.mao.ensaio.copiado).toBe("O rodapé agora tem o nome inteiro e os dias em que o ateliê abre. Os testes passaram.\n- o nome: Ateliê de exemplo\n- os dias: de terça a sábado");
  });
});
