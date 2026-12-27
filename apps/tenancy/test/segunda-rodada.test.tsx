// A segunda rodada da leitura do P3. Cada achado tem o teste que falhava antes, e
// cada espécie que apareceu duas vezes tem um que procura o próximo.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada, viva, type SessaoDaBancada } from "../src/bancada/bancada";
import { bancoNaMemoria, type BancoDeSessoes } from "../src/bancada/banco";
import { colagem, entregar } from "../src/bancada/entrega";
import { abrirEmWorktree, criarWorktree } from "../src/bancada/guardas";
import { lerRegras, revogar } from "../src/bancada/regras";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { maoDeEnsaio, repoNovo, type MaoDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const BRAIN = "/home/lia/Brain";
const REPO = `${BRAIN}/repos/atelie-site`;
const BRANCH = "sessao-1-2026-10-28";
const WT = `${REPO}/.worktrees/${BRANCH}`;
const REGRAS = `${BRAIN}/.claude/settings.local.json`;
const AGORA = Date.parse("2026-10-28T12:00:00-03:00");
const novaBancada = (mao: MaoDeEnsaio, banco?: BancoDeSessoes) => new Bancada(mao, () => AGORA, banco, (ms) => mao.ensaio.esperar(ms));
const abrirApp = async (mao: MaoDeEnsaio, b: Bancada) =>
  (m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true })} bancada={b} criarTerminal={criarHeadless} semRelogio />));
const irPara = async (id: string) => {
  await act(async () => m!.raiz.querySelector<HTMLElement>(`[data-sessao="${id}"]`)!.click());
  await m!.esperar();
};
const comWorktree = () =>
  maoDeEnsaio({
    repos: [
      repoNovo("atelie-site", {
        branches: { main: { commitsForaDaMain: 0, data: 1, assunto: "" }, [BRANCH]: { commitsForaDaMain: 0, data: 2, assunto: "" } },
        worktrees: { [WT]: { head: BRANCH, mergeEmCurso: false, rastreadosMudados: 0, soltos: 0 } },
      }),
    ],
  });
const noWorktree = { programa: "shell" as const, pasta: WT, worktree: { repo: REPO, caminho: WT, branch: BRANCH } };
/** Segura cada terminal que vai abrir até alguém soltar. */
function abrirDevagar(mao: MaoDeEnsaio) {
  const abrir = mao.terminal.abrir;
  const presas: (() => void)[] = [];
  mao.terminal.abrir = async (p) => {
    await new Promise<void>((r) => presas.push(r));
    return abrir(p);
  };
  return { presas, soltar: () => presas.splice(0).forEach((f) => f()) };
}
const volta = () => new Promise((r) => setTimeout(r, 0));
const deTerminalVivo = (mao: MaoDeEnsaio) => mao.ensaio.terminais().filter((t) => t.vivo).map((t) => t.id);

describe("revogar permissões ao mesmo tempo", () => {
  const cena = () => {
    const mao = maoDeEnsaio({ arquivos: { [REGRAS]: JSON.stringify({ permissions: { allow: ["A", "B", "C"], deny: ["D"] } }) } });
    return { mao, b: novaBancada(mao), lido: () => JSON.parse(mao.ensaio.arquivos.ler(REGRAS)!) };
  };
  it("nenhuma revogação traz outra de volta", async () => {
    const { b, lido } = cena();
    expect(await Promise.all(["A", "B", "C"].map((regra) => revogar(b, { regra, pasta: BRAIN })))).toEqual([true, true, true]);
    expect(lido()).toEqual({ permissions: { allow: [], deny: ["D"] } });
  });
  it("o que a CLI gravou no meio fica", async () => {
    const { mao, b, lido } = cena();
    const ler = mao.ensaio.arquivos.lerDentro.bind(mao.ensaio.arquivos);
    let vezes = 0;
    mao.ensaio.arquivos.lerDentro = (r, c) => {
      const texto = ler(r, c);
      if (vezes++ === 0) mao.ensaio.arquivos.gravar(REGRAS, JSON.stringify({ permissions: { allow: ["A", "B", "C", "nova"] } }));
      return texto;
    };
    expect(await revogar(b, { regra: "A", pasta: BRAIN })).toBe(true);
    expect(lido().permissions.allow).toEqual(["B", "C", "nova"]);
  });
  it("arquivo de regras que é atalho para fora não se lê nem se muda, e a tela diz", async () => {
    const mao = maoDeEnsaio({ arquivos: { "/home/lia/outro.json": JSON.stringify({ permissions: { allow: ["A"] } }) }, links: { [REGRAS]: "/home/lia/outro.json" } });
    const b = novaBancada(mao);
    expect(await lerRegras(b)).toEqual({ regras: [], fora: [BRAIN] });
    await expect(revogar(b, { regra: "A", pasta: BRAIN })).rejects.toThrow("atalho para fora");
    const tela = await abrirApp(mao, b);
    await tela.clicar("Ajustes");
    expect(tela.textos()).toContain("o arquivo é um atalho para fora da pasta");
  });
});

describe("worktree que não nasceu", () => {
  it("nada abre na pasta original sem a pessoa escolher", async () => {
    const mao = maoDeEnsaio();
    const git = mao.git;
    mao.git = async (p, a) => (a[0] === "worktree" && a[1] === "add" ? { codigo: 128, saida: "", erro: "fatal: disco cheio" } : git(p, a));
    const b = novaBancada(mao);
    await b.abrir({ programa: "claude", pasta: REPO });
    const tela = await abrirApp(mao, b);
    await tela.clicar("Nova sessão");
    await tela.clicar("Claude");
    await tela.clicar("atelie-site");
    await tela.clicar("Abrir");
    await tela.clicar("worktree");
    expect(mao.ensaio.terminais()).toHaveLength(1);
    expect(tela.raiz.querySelector("[data-regiao=worktree]")?.textContent).toContain("O git não criou o worktree: fatal: disco cheio Nada abriu. Abrir na mesma pasta?");
    await tela.clicar("mesma pasta");
    expect(mao.ensaio.terminais().map((t) => t.pedido.pasta)).toEqual([REPO, REPO]);
  });
  it("repositório sem main nem master também não abre", async () => {
    const mao = maoDeEnsaio({ repos: [repoNovo("atelie-site", { principal: null, branches: {} })] });
    const b = novaBancada(mao);
    expect(await abrirEmWorktree(b, { programa: "shell", repo: REPO })).toHaveProperty("erro");
    expect(b.sessoes()).toEqual([]);
  });
  it("a sessão que não abriu não deixa worktree nem branch para trás", async () => {
    const mao = maoDeEnsaio();
    mao.terminal.abrir = async () => {
      throw new Error("sem terminal");
    };
    const b = novaBancada(mao);
    await expect(abrirEmWorktree(b, { programa: "shell", repo: REPO })).rejects.toThrow("sem terminal");
    expect(mao.ensaio.repos[REPO].worktrees).toEqual({});
    expect(Object.keys(mao.ensaio.repos[REPO].branches)).toEqual(["main"]);
  });
  it("dois worktrees criados juntos gravam o exclude uma vez, sem perder o que havia nele", async () => {
    const mao = maoDeEnsaio({ arquivos: { [`${REPO}/.git/info/exclude`]: "rascunho" } });
    await criarWorktree(novaBancada(mao), REPO);
    await criarWorktree(novaBancada(mao), REPO);
    expect(mao.ensaio.arquivos.ler(`${REPO}/.git/info/exclude`)).toBe("rascunho\n.worktrees/\n");
  });
});

describe("processo que não sai nem à força", () => {
  const preso = (mao: MaoDeEnsaio, pai: number) => {
    const p = { pid: 2000, ppid: pai, pgid: 2000, sid: 2000, inicio: "20000", argv: ["servidor"], imortal: true };
    mao.ensaio.processos.push(p);
    return p;
  };
  it("a sessão não larga o que sobrou, o worktree fica e tentar de novo encerra", async () => {
    const mao = comWorktree();
    const b = novaBancada(mao);
    const s = await b.abrir(noWorktree);
    const p = preso(mao, s.terminal!.pid);
    expect(await b.encerrar([s.id])).toEqual({ encerradas: [], ficaram: [s.id] });
    expect(s.pendencia).toEqual({ tipo: "nao-saiu", processos: 1 });
    expect(mao.ensaio.repos[REPO].worktrees[WT]).toBeDefined();
    b.esquecer(s.id);
    expect(b.sessao(s.id)).toBe(s);
    expect(b.abertas()).toEqual([s]);
    const tela = await abrirApp(mao, b);
    await irPara(s.id);
    expect(tela.textos()).toContain("1 processo da sessão não saiu, nem à força. A sessão fica na lista e a pasta dela também.");
    // O pai já saiu: quem é achado de novo é o próprio processo que sobrou.
    await tela.clicar("tentar de novo");
    expect(s.pendencia).toEqual({ tipo: "nao-saiu", processos: 1 });
    p.imortal = false;
    await tela.clicar("tentar de novo");
    expect((await mao.processos.tabela()).some((x) => x.pid === 2000)).toBe(false);
    expect(mao.ensaio.repos[REPO].worktrees).toEqual({});
    expect(b.sessoes()).toEqual([]);
  });
  it("só a sessão dona do que sobrou fica; a outra encerra", async () => {
    const mao = maoDeEnsaio();
    const b = novaBancada(mao);
    const [x, y] = [await b.abrir({ programa: "shell", pasta: REPO }), await b.abrir({ programa: "shell", pasta: BRAIN })];
    preso(mao, y.terminal!.pid);
    expect(await b.encerrar([x.id, y.id])).toEqual({ encerradas: [x.id], ficaram: [y.id] });
    expect([viva(x), viva(y)]).toEqual([false, true]);
  });
  it("no Windows, o terminal que ainda segura processo não é solto", async () => {
    const mao = Object.assign(maoDeEnsaio(), { sistema: "windows" as const });
    const b = novaBancada(mao);
    const [x, y] = [await b.abrir({ programa: "shell", pasta: REPO }), await b.abrir({ programa: "shell", pasta: BRAIN })];
    mao.encerrarPeloSistema = async (ids) => Object.fromEntries(ids.map((id) => [id, id === y.terminal!.id ? 2 : 0]));
    expect(await b.encerrar([x.id, y.id])).toEqual({ encerradas: [x.id], ficaram: [y.id] });
    expect(y.terminal).not.toBeNull();
    expect(y.estado).toBe("terminal");
  });
  it("a mão que falha no meio não dá ninguém por encerrado", async () => {
    const mao = maoDeEnsaio();
    const b = novaBancada(mao);
    const s = await b.abrir({ programa: "shell", pasta: REPO });
    mao.processos.doApp = async () => {
      throw new Error("a mão não respondeu");
    };
    expect(await b.encerrar([s.id])).toEqual({ encerradas: [], ficaram: [s.id] });
    expect([s.estado, s.pendencia]).toEqual(["terminal", { tipo: "nao-saiu", processos: null }]);
    expect(b.recadoAtual?.texto).toBe("Não encerrei: a mão não respondeu.");
  });
});

describe("o painel do lado", () => {
  it("sair durante o dividir espera e encerra os dois", async () => {
    const mao = maoDeEnsaio();
    const b = novaBancada(mao);
    const s = await b.abrir({ programa: "shell", pasta: REPO });
    const d = abrirDevagar(mao);
    const dividindo = b.dividir(s.id);
    await volta();
    const saindo = b.encerrarTudo();
    await volta();
    d.soltar();
    await Promise.all([dividindo, saindo]);
    expect(deTerminalVivo(mao)).toEqual([]);
  });
  it("sair durante a abertura, ou com aberturas na fila, não deixa nada subir depois", async () => {
    const mao = maoDeEnsaio();
    const linha = { nomeManual: false, criadaEm: 1, ultimaVez: 1 };
    const b = novaBancada(mao, bancoNaMemoria([{ ...linha, id: "s1", nome: "a", pasta: REPO, programa: "shell", ordem: 0 }, { ...linha, id: "s2", nome: "b", pasta: BRAIN, programa: "shell", ordem: 1 }]));
    const d = abrirDevagar(mao);
    const restaurando = b.restaurar();
    const abrindo = b.abrir({ programa: "shell", pasta: REPO }).catch(() => null);
    await volta();
    const saindo = b.encerrarTudo();
    d.soltar();
    await Promise.all([restaurando, abrindo, saindo]);
    expect(deTerminalVivo(mao)).toEqual([]);
    expect(d.presas).toHaveLength(0);
    // O app não saiu: volta a abrir.
    b.seguir();
    const de_novo = b.reabrir("s1");
    await volta();
    d.soltar();
    await de_novo;
    expect(b.sessao("s1")!.terminal).not.toBeNull();
  });
  it("com o principal fora e o do lado vivo, a sessão não sai da lista, e fechar leva o do lado", async () => {
    const mao = maoDeEnsaio();
    const b = novaBancada(mao);
    const s = await b.abrir({ programa: "claude", pasta: REPO });
    await b.dividir(s.id);
    mao.ensaio.sair(s.terminal!.id, 0);
    expect([s.terminal, s.estado]).toEqual([null, "encerrada"]);
    b.esquecer(s.id);
    expect(b.sessao(s.id)).toBe(s);
    const tela = await abrirApp(mao, b);
    await irPara(s.id);
    await tela.clicar("Fechar a sessão");
    expect(deTerminalVivo(mao)).toEqual([]);
    b.esquecer(s.id);
    expect(b.sessoes()).toEqual([]);
  });
});

describe("o worktree que sai", () => {
  it("leva a sessão da lista e do disco, e a cópia que o app reabre não a tem", async () => {
    const mao = comWorktree();
    const banco = bancoNaMemoria();
    const b = novaBancada(mao, banco);
    const s = await b.abrir(noWorktree);
    await b.encerrar([s.id]);
    expect(mao.ensaio.repos[REPO].worktrees).toEqual({});
    expect(banco.linhas).toEqual([]);
  });
  it("não sai debaixo de outra sessão aberta nele", async () => {
    const mao = comWorktree();
    const b = novaBancada(mao);
    const s = await b.abrir(noWorktree);
    await b.abrir({ programa: "comando", pasta: WT, comando: "git diff" });
    await b.encerrar([s.id]);
    expect(mao.ensaio.repos[REPO].worktrees[WT]).toBeDefined();
    expect(b.sessoes()).toHaveLength(2);
  });
  it("fechado junto com a outra sessão que estava nele, sai", async () => {
    const mao = comWorktree();
    const b = novaBancada(mao);
    const s = await b.abrir(noWorktree);
    const diff = await b.abrir({ programa: "comando", pasta: WT, comando: "git diff" });
    await b.encerrar([s.id, diff.id]);
    expect(mao.ensaio.repos[REPO].worktrees).toEqual({});
    expect(b.sessoes()).toEqual([]);
  });
  it("o git que falha ao tirar a pasta não prende as outras do lote no meio", async () => {
    const mao = comWorktree();
    const b = novaBancada(mao);
    const s = await b.abrir(noWorktree);
    const outra = await b.abrir({ programa: "shell", pasta: BRAIN });
    const git = mao.git;
    mao.git = async (p, a) => {
      if (a[0] === "worktree") throw new Error("a mão não respondeu");
      return git(p, a);
    };
    expect(await b.encerrar([s.id, outra.id])).toEqual({ encerradas: [s.id, outra.id], ficaram: [] });
    expect([s.estado, outra.estado]).toEqual(["encerrada", "encerrada"]);
    expect(b.sessoes()).toHaveLength(2);
  });
  it("o que o agente gravou enquanto fechava segura a pasta", async () => {
    const mao = comWorktree();
    const b = novaBancada(mao);
    const s = await b.abrir(noWorktree);
    const doApp = mao.processos.doApp;
    mao.processos.doApp = async () => ((mao.ensaio.repos[REPO].branches[BRANCH].commitsForaDaMain = 1), doApp());
    await b.encerrar([s.id]);
    expect(mao.ensaio.repos[REPO].worktrees[WT]).toBeDefined();
    expect(b.sessao(s.id)).toBe(s);
  });
});

describe("Para continuar entrega o pedido pelo terminal", () => {
  const P = `${BRAIN}/continuar/a-continuar/2026-10-28 Peça A`;
  const C = `${BRAIN}/continuar/continuados/2026-10-28 Peça A`;
  const cena = async (prompt = "Siga a peça A.\nDuas linhas.\n") => {
    const mao = maoDeEnsaio({ arquivos: { [`${P}/prompt.txt`]: prompt }, soEstesArquivos: true });
    const b = novaBancada(mao);
    const tela = await abrirApp(mao, b);
    const abrir = async () => {
      await tela.clicar("Para continuar");
      await tela.clicar("Abrir…");
      await tela.clicar("Abrir");
    };
    return { mao, b, tela, abrir, onde: () => [P, C].filter((x) => mao.ensaio.arquivos.existe(x)), recado: () => b.recadoAtual?.texto };
  };

  it("256 KB com aspas e quebras chegam inteiros, e nada do texto vai nos argumentos nem no ambiente", async () => {
    const prompt = "conteudo-reservado-de-exemplo \"aspas\" & 100%\n".repeat(6_000).slice(0, 256 * 1024 - 1) + "\n";
    const { mao, tela, abrir, onde } = await cena(prompt);
    await abrir();
    await tela.ate("o pedido", () => mao.ensaio.pedidos("t1").length);
    expect(mao.ensaio.pedidos("t1")).toEqual([`(O Tenancy já moveu esta pasta para continuar/continuados/2026-10-28 Peça A/: o primeiro passo está feito.)\n\n${prompt}`]);
    expect(JSON.stringify(mao.ensaio.terminais()[0].pedido)).not.toContain("reservado");
    expect(onde()).toEqual([C]);
  });

  it("a CLI que sai na hora com 127 devolve a pasta e diz por quê", async () => {
    const { mao, tela, abrir, onde, recado } = await cena();
    const abrirTerminal = mao.terminal.abrir;
    mao.terminal.abrir = async (p) => {
      const t = await abrirTerminal(p);
      setTimeout(() => mao.ensaio.sair(t.id, 127), 0);
      return t;
    };
    await abrir();
    await tela.ate("a pasta voltar", () => onde()[0] === P);
    await tela.ate("o recado", () => recado()?.includes("voltou"));
    expect(recado()).toBe("O Claude fechou antes de receber o pedido. A pasta voltou para a-continuar.");
  });

  it("a CLI parada no login não recebe nada; sair do app devolve a pasta antes de fechar", async () => {
    const { mao, b, abrir, onde } = await cena();
    mao.ensaio.telaInicial.claude = "Select login method:\n\n❯ 1. Claude account\n  2. Console account\n";
    await abrir();
    await act(async () => void (await new Promise((r) => setTimeout(r, 400))));
    expect(mao.ensaio.escrito("t1").join("")).not.toContain("Siga");
    expect(onde()).toEqual([C]);
    await act(async () => b.encerrarTudo());
    expect(onde()).toEqual([P]);
  });

  /** Uma CLI de mentira só para a entrega, com o relógio na mão. */
  const cli = (o: { marcada?: boolean; mostra?: boolean; envia?: boolean }) => {
    let tela = "❯ ";
    const escrito: string[] = [];
    return {
      escrito,
      termo: () => ({ modes: { bracketedPasteMode: o.marcada ?? true }, buffer: { active: { length: 1, getLine: () => ({ translateToString: () => tela }) } } }),
      async escrever(d: string) {
        escrito.push(d);
        if (d === "\r") tela = o.envia === false ? tela : "❯ ";
        else if (o.mostra !== false) tela = "❯ [Pasted text #1]";
      },
      esperar: async () => {},
    };
  };
  it("sem a colagem marcada nada é escrito; sem o texto na caixa, sem Enter; Enter que não vale é dito", async () => {
    const crua = cli({ marcada: false });
    expect(await entregar("a\nb", crua)).toBe("sem-colar");
    expect(crua.escrito).toEqual([]);
    const muda = cli({ mostra: false });
    expect(await entregar("a\nb", muda)).toBe("sem-colar");
    expect(muda.escrito).not.toContain("\r");
    expect(await entregar("a", cli({ envia: false }))).toBe("na-caixa");
    expect(await entregar("a", cli({}))).toBe("entregue");
  });
  it("o pedido grande que entra devagar (20 s para 256 KB no ConPTY) não é dado por recusado", async () => {
    let passou = 0;
    let colou = Infinity;
    let enviou = false;
    const linha = () => (enviou || passou < colou + 20_000 ? "❯ " : "❯ [Pasted text #1]");
    const r = await entregar("a".repeat(256 * 1024), {
      termo: () => ({ modes: { bracketedPasteMode: true }, buffer: { active: { length: 1, getLine: () => ({ translateToString: linha }) } } }),
      escrever: async (d) => void (d === "\r" ? (enviou = true) : (colou = passou)),
      esperar: async (ms) => void (passou += ms),
    });
    expect([r, enviou]).toEqual(["entregue", true]);
  });
  it("o texto do arquivo não consegue virar tecla na CLI", () => {
    expect(colagem("a\r\nb\tc\u001b[201~\u0003\u001b[Z\u009b201~\r")).toBe("\u001b[200~a\rb\tc[201~[Z201~\r\u001b[201~");
  });
});

/**
 * O que pega o próximo: sorteia a ordem de abrir, dividir, reabrir, fechar, esquecer
 * e processos que saem sozinhos ou ficam presos, com os terminais demorando, e cobra
 * duas regras. Tudo o que está de pé tem uma sessão na lista que o encerra. Depois
 * de sair, só fica de pé o que nem o KILL tira.
 */
describe("a vida das sessões, em qualquer ordem", () => {
  const sorteio = (semente: number) => () => {
    semente = (semente * 1103515245 + 12345) % 2147483648;
    return semente / 2147483648;
  };
  const donas = (b: Bancada, pid: number, tabela: { pid: number; ppid: number }[]): SessaoDaBancada[] => {
    const acima = new Set<number>();
    for (let p: number | undefined = pid; p && !acima.has(p); p = tabela.find((x) => x.pid === p)?.ppid) acima.add(p);
    return b.sessoes().filter((s) => [s.terminal, s.extra, ...(s.restos ?? [])].some((t) => t && acima.has(t.pid)));
  };

  it("nada fica rodando sem uma sessão que o encerre", async () => {
    for (let semente = 1; semente <= 150; semente++) {
      const acaso = sorteio(semente);
      const um = <T,>(l: T[]): T | undefined => l[Math.floor(acaso() * l.length)];
      const mao = comWorktree();
      const abrir = mao.terminal.abrir;
      mao.terminal.abrir = async (p) => {
        for (let n = Math.floor(acaso() * 4); n > 0; n--) await volta();
        if (acaso() < 0.1) throw new Error("não abriu");
        return abrir(p);
      };
      const b = novaBancada(mao);
      const feitos: string[] = [];
      const soltas: Promise<unknown>[] = [];
      let pid = 5000;
      for (let passo = 0; passo < 25; passo++) {
        const id = um(b.sessoes())?.id ?? "s0";
        const t = um(mao.ensaio.terminais().filter((x) => x.vivo));
        const [nome, fazer] = um<[string, () => unknown]>([
          ["abrir", () => b.abrir({ programa: um(["shell", "claude"] as const)!, pasta: REPO })],
          ["abrir no worktree", () => mao.ensaio.repos[REPO].worktrees[WT] && b.abrir(noWorktree)],
          ["dividir", () => b.dividir(id)],
          ["reabrir", () => b.reabrir(id)],
          ["encerrar", () => b.encerrar([id])],
          ["fechar", () => b.fechar(id)],
          ["deixar", () => b.encerrarDeixando(id)],
          ["esquecer", () => b.esquecer(id)],
          ["sair sozinho", () => t && mao.ensaio.sair(t.id, 1)],
          ["prender um filho", () => t && mao.ensaio.processos.push({ pid: ++pid, ppid: t.pid, pgid: pid, sid: pid, inicio: String(pid), argv: ["servidor"], imortal: true })],
        ])!;
        feitos.push(`${nome} ${id}`);
        const p = Promise.resolve(fazer()).catch(() => {});
        if (acaso() < 0.5) await p;
        else soltas.push(p);
      }
      await Promise.all(soltas);
      const onde = `semente ${semente}: ${feitos.join(", ")}`;
      for (const t of mao.ensaio.terminais()) if (t.vivo) expect(b.sessoes().filter((s) => s.terminal?.id === t.id || s.extra?.id === t.id), onde).toHaveLength(1);
      // Uma última encerrada geral, com mais aberturas no meio.
      const noMeio = [b.abrir({ programa: "shell", pasta: REPO }).catch(() => {}), ...b.sessoes().flatMap((s) => [b.reabrir(s.id), b.dividir(s.id)])];
      const antes = await mao.processos.tabela();
      await b.encerrarTudo();
      await Promise.all(noMeio);
      expect(deTerminalVivo(mao), onde).toEqual([]);
      const tabela = await mao.processos.tabela();
      // Quem perdeu o pai sozinho, antes de alguém encerrar, vira órfão (CP-PRC-03): não é desta conta.
      for (const p of tabela) if (p.pid >= 1000 && antes.some((x) => x.pid === p.ppid)) expect(donas(b, p.pid, [...tabela, ...antes]), `${onde}; processo ${p.pid}`).not.toHaveLength(0);
    }
  }, 60_000);
});
