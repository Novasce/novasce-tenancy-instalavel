// A mão de verdade sem o Rust: o que ela faz com os eventos e com a ordem das
// teclas. O protocolo inteiro, com o ajudante de verdade, está em `prova/`.
import { describe, expect, it } from "vitest";
import { Bancada } from "../src/bancada/bancada";
import { linhaDe } from "../src/bancada/banco";
import { bancoDoApp, CARIMBO_A_CADA_MS } from "../src/bancada/banco-do-app";
import { contaNova, contasValidas } from "../src/bancada/contas";
import { CODIGO_DA_QUEDA, maoDoHost, type EventoDaMao, type PonteDaMao } from "../src/mao/host";

const janela = { abrirNoNavegador: async () => {}, copiar: async () => {}, sair: async () => {} };
const volta = () => new Promise((r) => setTimeout(r, 0));

async function cena(sistema: "linux" | "windows" = "linux", respostas: Record<string, (p: any) => unknown> = {}) {
  const pedidos: any[] = [];
  let emitir: (e: EventoDaMao) => void = () => {};
  const quedas: string[] = [];
  const ponte: PonteDaMao = {
    tipo: "direta",
    async ligar(ouvir) {
      emitir = ouvir;
      return { protocolo: 1, sistema, home: "/home/lia", shell: "/bin/bash", brain: "/home/lia/Brain", espacos: [] };
    },
    async pedir(p) {
      pedidos.push(p);
      const r = respostas[p.op];
      if (r) return (await r(p)) as never;
      return (p.op === "abrir" ? { id: "t1", pid: 10, inicio: "a" } : p.op === "listar" ? [] : null) as never;
    },
  };
  const mao = await maoDoHost(ponte, janela, (m) => quedas.push(m));
  return { mao, pedidos, quedas, emitir: (e: EventoDaMao) => emitir(e) };
}

describe("mão de verdade", () => {
  it("o que chega antes de a tela ouvir não se perde, e o crédito só volta depois de desenhar", async () => {
    const { mao, pedidos, emitir } = await cena();
    emitir({ evento: "dados", id: "t1", texto: "antes ", bytes: 6 });
    let desenhou = () => {};
    const recebido: string[] = [];
    mao.terminal.aoReceber("t1", (d) => {
      recebido.push(d);
      return new Promise<void>((r) => (desenhou = r));
    });
    expect(recebido).toEqual(["antes "]);
    await volta();
    expect(pedidos).toEqual([]);
    desenhou();
    await volta();
    expect(pedidos).toEqual([{ op: "recebi", id: "t1", bytes: 6 }]);
  });

  it("as teclas saem na ordem: a próxima leva espera a resposta da anterior", async () => {
    let soltar = () => {};
    let primeira = true;
    const { mao, pedidos } = await cena("linux", { escrever: () => (primeira ? ((primeira = false), new Promise<void>((r) => (soltar = r))) : null) });
    const a = mao.terminal.escrever("t1", "a");
    await volta();
    const resto = [mao.terminal.escrever("t1", "b"), mao.terminal.escrever("t1", "c")];
    await volta();
    expect(pedidos.map((p) => p.dados)).toEqual(["a"]);
    soltar();
    await Promise.all([a, ...resto]);
    expect(pedidos.map((p) => p.dados)).toEqual(["a", "bc"]);
  });

  it("um comando curto que já saiu avisa quem ouviu depois, uma vez", async () => {
    const { mao, emitir } = await cena();
    const t = await mao.terminal.abrir({ programa: "true", args: [], pasta: "/", ambiente: {}, tirar: [], colunas: 80, linhas: 24 });
    emitir({ evento: "saiu", id: t.id, codigo: 3 });
    const codigos: number[] = [];
    mao.terminal.aoSair(t.id, (c) => codigos.push(c));
    await volta();
    emitir({ evento: "saiu", id: t.id, codigo: 3 });
    expect(codigos).toEqual([3]);
    await expect(mao.terminal.escrever(t.id, "x")).rejects.toThrow("terminal fechado");
  });

  it("o ajudante que cai fecha as sessões dele e avisa", async () => {
    const { mao, emitir, quedas } = await cena();
    const bancada = new Bancada(mao, () => 1000);
    const s = await bancada.abrir({ programa: "shell", pasta: "/home/lia" });
    emitir({ evento: "mao-caiu", motivo: "o ajudante do sistema parou" });
    expect(s.terminal).toBeNull();
    expect(s.codigoDeSaida).toBe(CODIGO_DA_QUEDA);
    expect(quedas).toEqual(["o ajudante do sistema parou"]);
  });

  it("no Windows a CLI abre sem shell no meio e o encerrar é do sistema, sem sinal", async () => {
    const { mao, pedidos } = await cena("windows", { encerrar: () => [{ id: "t1", forcou: true, sobraram: 0 }] });
    const b = new Bancada(mao, () => 1000);
    const s = await b.abrir({ programa: "claude", pasta: "C:/Users/Lia/Brain", opcoes: ["--model", "opus"] });
    expect(pedidos.find((p) => p.op === "abrir")).toMatchObject({ programa: "claude", args: ["--model", "opus"] });
    await b.encerrar([s.id]);
    expect(pedidos.filter((p) => p.op === "encerrar")).toEqual([{ op: "encerrar", ids: ["t1"] }]);
    expect(pedidos.some((p) => p.op === "sinal" || p.op === "sinal-ao-grupo")).toBe(false);
    await b.abrir({ programa: "comando", pasta: "C:/", comando: "npm run dev" });
    expect(pedidos.filter((p) => p.op === "abrir").at(-1)).toMatchObject({ programa: "/bin/bash", args: ["-NoLogo", "-Command", "npm run dev"] });
  });
});

describe("abrir de novo", () => {
  it("dois cliques sobem um processo só, e a saída do terminal velho não fecha o novo", async () => {
    const { maoDeEnsaio } = await import("../src/mao/ensaio");
    const mao = maoDeEnsaio();
    const b = new Bancada(mao, () => 1000, undefined, mao.ensaio.esperar);
    const s = await b.abrir({ programa: "claude", pasta: "/home/lia/Brain", escolha: { modelo: "opus", esforco: null } });
    const velho = mao.ensaio.terminais()[0];
    await b.encerrar([s.id]);
    await Promise.all([b.reabrir(s.id), b.reabrir(s.id)]);
    expect(mao.ensaio.terminais()).toHaveLength(2);
    const novo = s.terminal;
    expect(novo).not.toBeNull();
    for (const f of velho.saidas) f(129);
    expect(s.terminal).toBe(novo);
    expect(s.estado).not.toBe("encerrada");
  });
});

describe("passagem ao fechar", () => {
  it("diz o que apareceu em Para continuar desde que a sessão abriu", async () => {
    const { maoDeEnsaio } = await import("../src/mao/ensaio");
    const mao = maoDeEnsaio();
    const b = new Bancada(mao, () => 1000, undefined, mao.ensaio.esperar);
    const s = await b.abrir({ programa: "claude", pasta: "/home/lia/Brain" });
    await b.fechar(s.id);
    expect(s.pendencia).toEqual({ tipo: "encerrar", passagem: [] });
    mao.ensaio.arquivos.gravar("/home/lia/Brain/continuar/a-continuar/2026-10-29 Ateliê - peça B/prompt.txt", "Siga.\n");
    await b.fechar(s.id);
    expect(s.pendencia).toEqual({ tipo: "encerrar", passagem: ["2026-10-29 Ateliê - peça B"] });
    await b.encerrar([s.id]);
    expect(b.recadoAtual).toEqual({ texto: "A sessão encerrou. Novo em Para continuar: 2026-10-29 Ateliê - peça B.", erro: false });
  });
});

describe("banco do app", () => {
  it("mudança grava na hora; a última vez, de tempos em tempos; a falha tenta de novo", async () => {
    let agora = 0;
    let falhar = false;
    const gravadas: number[][] = [];
    const banco = bancoDoApp([], async (l) => {
      if (falhar) throw new Error("disco cheio");
      gravadas.push(l.map((x) => x.ultimaVez));
    }, () => agora);
    const { maoDeEnsaio } = await import("../src/mao/ensaio");
    const b = new Bancada(maoDeEnsaio(), () => agora, banco);
    await b.abrir({ programa: "shell", pasta: "/home/lia" });
    await banco.despejar!();
    const n = gravadas.length;
    agora = 2000;
    b.carimbar();
    await volta();
    expect(gravadas).toHaveLength(n);
    falhar = true;
    agora += CARIMBO_A_CADA_MS;
    b.carimbar();
    await volta();
    falhar = false;
    b.carimbar();
    await volta();
    expect(gravadas).toHaveLength(n);
    agora += CARIMBO_A_CADA_MS;
    b.carimbar();
    await volta();
    expect(gravadas.at(-1)).toEqual([agora]);
    expect(banco.ler()).toEqual(b.sessoes().map(linhaDe));
  });
});

describe("contas do Claude", () => {
  it("uma pasta por conta, sem repetir; do disco só volta o que vale", () => {
    const r = contaNova(" Conta do Ateliê ", [], "/home/lia");
    expect(r).toEqual({ conta: { nome: "Conta do Ateliê", pasta: "/home/lia/.claude-contas/conta-do-atelie" } });
    // A de uma versão de antes mora em outra pasta, e o nome dela continua tomado.
    expect(contaNova("Loja!", [{ nome: "A da loja", pasta: "/home/lia/.claude-loja" }], "/home/lia")).toEqual({ recusa: "Já existe uma conta com esse nome." });
    expect(contaNova("Principal", [], "/home/lia")).toEqual({ recusa: "Já existe uma conta com esse nome." });
    expect(contaNova("conta do atelie", [(r as any).conta], "/home/lia")).toEqual({ recusa: "Já existe uma conta com esse nome." });
    expect(contaNova("…", [], "/home/lia")).toEqual({ recusa: "Dê um nome com letra ou número." });
    expect(contasValidas([{ nome: "a", pasta: "/x", extra: 1 }, { nome: "b" }, null])).toEqual([{ nome: "a", pasta: "/x" }]);
    expect(contasValidas("x")).toEqual([]);
  });
});
