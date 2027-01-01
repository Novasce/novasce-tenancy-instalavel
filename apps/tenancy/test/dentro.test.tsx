// Dentro da sessão, na cara nova: a mesma sessão nas duas vistas sem perder nada, o
// jeito que só muda no clique da pessoa e o que a sessão deixou. Desligada, a de hoje.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { linhaDe } from "../src/bancada/banco";
import type { CriarTerminal, TerminalDaTela } from "../src/bancada/terminal";
import { todasAsLinhas } from "../src/bancada/tela";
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
    await m!.ate("o aviso", () => recado().includes("não se confirmou"));
    expect(recado()).toContain("A sessão está em: Pergunta antes.");
    expect(teclas(c, id)).toBe(1);
  });

  it("um modo que o app não conhece não vira Pergunta antes, e outra IA não tem o controle", async () => {
    const c = await cena();
    const s = await c.abrir("claude");
    await c.mostrar(s.terminal!.id, telaDeEnsaio("CP-TEL-12-f.txt"));
    expect(todos(".jeito [aria-pressed=true]").length).toBe(0);
    expect(q(".outro-jeito")?.textContent).toBe("O jeito não aparece na tela dela");
    await c.mostrar(s.terminal!.id, SEM_PERGUNTA);
    expect(q(".outro-jeito")?.textContent).toBe("Não pergunta nada");
    await c.abrir("codex", { nome: "Peça B" });
    await act(async () => (q(`[data-sessao="${c.bancada.sessoes().at(-1)!.id}"]`) as HTMLElement).click());
    expect([!!q(".jeito"), m!.temBotao("Ver só as falas")]).toEqual([false, true]);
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
