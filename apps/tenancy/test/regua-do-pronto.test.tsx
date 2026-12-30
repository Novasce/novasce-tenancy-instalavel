// O que a terceira leitura do P3 achou e que acontece no primeiro uso: duas
// sessões da mesma IA na mesma pasta, e a mesma branch em dois repositórios.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { bancoNaMemoria, type LinhaDoBanco } from "../src/bancada/banco";
import { listarForaDaMain } from "../src/bancada/guardas";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { maoDeEnsaio, repoNovo } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const BRAIN = "/home/lia/Brain";
const AGORA = Date.parse("2026-10-28T12:00:00-03:00");
const HORA = 3600 * 1000;

describe("retomar com outra sessão da mesma IA na pasta", () => {
  const linha = (id: string, o: Partial<LinhaDoBanco> = {}): LinhaDoBanco => ({
    id,
    nome: `Peça ${id}`,
    nomeManual: true,
    pasta: BRAIN,
    programa: "claude",
    criadaEm: AGORA - 2 * HORA,
    ultimaVez: AGORA - 60_000,
    ordem: Number(id.slice(1)),
    ...o,
  });
  /** Abre o app com estas sessões do disco, clica em retomar em cada uma e devolve o que cada CLI recebeu. */
  async function retomar(banco: LinhaDoBanco[], ids: string[]): Promise<{ faixas: string[]; linhas: string[] }> {
    const mao = maoDeEnsaio();
    const b = new Bancada(mao, () => AGORA, bancoNaMemoria(banco), (ms) => mao.ensaio.esperar(ms));
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true })} bancada={b} criarTerminal={criarHeadless} semRelogio />);
    await m.esperar();
    const faixas: string[] = [];
    const linhas: string[] = [];
    for (const id of ids) {
      await act(async () => m!.raiz.querySelector<HTMLElement>(`[data-sessao="${id}"]`)!.click());
      await m.esperar();
      faixas.push(m.raiz.querySelector("[data-regiao=faixa]")?.textContent ?? "");
      await m.clicar("retomar onde parou");
      linhas.push(mao.ensaio.terminais().at(-1)!.pedido.args.at(-1)!);
    }
    return { faixas, linhas };
  }

  it("as duas abertas juntas: cada uma mostra a lista da CLI, nunca a última conversa", async () => {
    const r = await retomar([linha("s1"), linha("s2")], ["s1", "s2"]);
    expect(r.linhas).toEqual(["exec claude --resume", "exec claude --resume"]);
    expect(r.faixas[0]).toContain("Há outra conversa do Claude nesta pasta: escolha na lista que abre.");
  });
  it("no Codex também", async () => {
    expect((await retomar([linha("s1", { programa: "codex" }), linha("s2", { programa: "codex" })], ["s1", "s2"])).linhas).toEqual(["exec codex resume", "exec codex resume"]);
  });
  it("quem não divide a conversa segue direto: outra IA, outra pasta, ou a que fechou antes desta nascer", async () => {
    const r = await retomar(
      [
        linha("s1"),
        linha("s2", { programa: "codex" }),
        linha("s3", { pasta: `${BRAIN}/repos/atelie-site` }),
        linha("s4", { criadaEm: AGORA - 5 * HORA, ultimaVez: AGORA - 3 * HORA }),
      ],
      ["s1", "s2", "s3", "s4"],
    );
    expect(r.linhas).toEqual(["exec claude --continue", "exec codex resume --last", "exec claude --continue", "exec claude --resume"]);
  });
  it("outra conta do Claude divide a conversa: as conversas são as mesmas, por atalho", async () => {
    const conta = { nome: "Ateliê", pasta: "/home/lia/.claude-contas/atelie" };
    expect((await retomar([linha("s1"), linha("s2", { conta })], ["s1", "s2"])).linhas).toEqual(["exec claude --resume", "exec claude --resume"]);
  });
});

describe("a mesma branch em dois repositórios", () => {
  const BRANCH = "sessao-1-2026-10-28";
  const repo = (nome: string) => {
    const pasta = `${BRAIN}/repos/${nome}`;
    return repoNovo(nome, {
      branches: { main: { commitsForaDaMain: 0, data: 1, assunto: "" }, [BRANCH]: { commitsForaDaMain: 2, data: 2, assunto: `Peça de ${nome}` } },
      worktrees: { [`${pasta}/.worktrees/${BRANCH}`]: { head: BRANCH, mergeEmCurso: false, rastreadosMudados: 0, soltos: 0 } },
    });
  };
  const pedido = (nome: string) => {
    const r = `${BRAIN}/repos/${nome}`;
    const caminho = `${r}/.worktrees/${BRANCH}`;
    return { programa: "shell" as const, pasta: caminho, worktree: { repo: r, caminho, branch: BRANCH } };
  };
  const nova = () => {
    const mao = maoDeEnsaio({ repos: [repo("atelie-site"), repo("atelie-loja")] });
    return new Bancada(mao, () => AGORA, undefined, (ms) => mao.ensaio.esperar(ms));
  };

  it("a aberta num repositório não esconde os commits da outra", async () => {
    const b = nova();
    const fechada = await b.abrir(pedido("atelie-site"));
    await b.abrir(pedido("atelie-loja"));
    await b.encerrarDeixando(fechada.id);
    expect((await listarForaDaMain(b)).map((x) => [x.repo, x.nome])).toEqual([[`${BRAIN}/repos/atelie-site`, BRANCH]]);
  });
  it("um shell na pasta do worktree aberto não o traz para a lista", async () => {
    const b = nova();
    const p = pedido("atelie-site");
    await b.abrir(p);
    await b.abrir({ programa: "shell", pasta: p.pasta });
    expect(await listarForaDaMain(b)).toEqual([]);
  });
});
