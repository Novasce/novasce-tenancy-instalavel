import { expect, it } from "vitest";
import { emLevas, LEVA_ARQUIVOS, LEVA_BYTES, LeituraDoRelatorio, type Arquivo, type Leitura, type MaoDosRegistros, type Uso } from "../src";
import { sessao } from "./ajuda";

const arquivo = (n: number, p: Partial<Arquivo> = {}): Arquivo => ({ fonte: "claude", raiz: "/r", caminho: `/r/${n}.jsonl`, tamanho: 100, mudouEm: 1, ...p });
const lida = (a: Arquivo): Leitura => ({ ...a, lido: a.tamanho, cabeca: "x", sessoes: [sessao({ id: a.caminho })] });

function mao(arquivos: Arquivo[], p: Partial<MaoDosRegistros> = {}) {
  const pedidos: (Arquivo & { antes: Leitura | null })[][] = [];
  const m: MaoDosRegistros = {
    listar: async () => ({ arquivos, falhas: [] }),
    ler: async (_, l) => (pedidos.push(l), { leituras: l.map(({ antes: _a, ...a }) => lida(a)), falhas: [] }),
    uso: async () => ({ claude: [], codex: null }),
    ...p,
  };
  return { m, pedidos };
}

it("divide por bytes e por quantidade, e o arquivo enorme vai sozinho", () => {
  const l = (faltam: number) => ({ faltam });
  expect(emLevas([l(LEVA_BYTES), l(1), l(LEVA_BYTES * 3), l(1), l(1)]).map((x) => x.length)).toEqual([1, 1, 1, 2]);
  expect(emLevas(Array.from({ length: LEVA_ARQUIVOS + 1 }, () => l(1))).map((x) => x.length)).toEqual([LEVA_ARQUIVOS, 1]);
  expect(emLevas([])).toEqual([]);
});

it("só volta a ler o que mudou, a partir do que já sabia", async () => {
  const lista = [arquivo(1), arquivo(2)];
  const { m, pedidos } = mao(lista);
  const r = new LeituraDoRelatorio(m, () => 7);
  await r.ler([], 0);
  expect(r.ver()).toMatchObject({ fase: "pronto", andou: null, desde: 0, lidoEm: 7 });
  expect(r.ver().sessoes).toHaveLength(2);
  await r.ler([], 0);
  expect(pedidos).toHaveLength(1);
  lista[1] = arquivo(2, { tamanho: 150 });
  await r.ler([], 0);
  expect(pedidos[1].map((a) => [a.caminho, a.antes?.lido])).toEqual([["/r/2.jsonl", 100]]);
});

it("carregando só na primeira vez ou num período mais antigo", async () => {
  const fases: string[] = [];
  const r = new LeituraDoRelatorio(mao([arquivo(1)]).m, () => 7);
  r.ouvir(() => fases.push(r.ver().fase));
  await r.ler([], 10);
  fases.length = 0;
  await r.ler([], 20);
  expect(fases).not.toContain("carregando");
  await r.ler([], 5);
  expect(fases).toContain("carregando");
});

it("a leitura nova toma o lugar da que estava em curso", async () => {
  let soltar = () => {};
  const preso = new Promise<void>((ok) => (soltar = ok));
  let vez = 0;
  const { m } = mao([], { listar: async () => (vez++ === 0 ? (await preso, { arquivos: [arquivo(1)], falhas: [] }) : { arquivos: [arquivo(2)], falhas: [] }) });
  const r = new LeituraDoRelatorio(m, () => 7);
  const velha = r.ler([], 0);
  await r.ler([], 0);
  soltar();
  await velha;
  expect(r.ver().sessoes.map((s) => s.id)).toEqual(["/r/2.jsonl"]);
});

it("o arquivo que não abre não segura os outros, e o erro da mão aparece", async () => {
  const falha = { caminho: "/r/2.jsonl", motivo: "sem permissão para ler" };
  const { m } = mao([arquivo(1), arquivo(2)], { ler: async (_, l) => ({ leituras: [lida(l[0])], falhas: [falha] }) });
  const r = new LeituraDoRelatorio(m, () => 7);
  await r.ler([], 0);
  expect([r.ver().fase, r.ver().sessoes.length, r.ver().falhas]).toEqual(["pronto", 1, [falha]]);
  const ruim = new LeituraDoRelatorio(mao([], { listar: async () => Promise.reject(new Error("a mão caiu")) }).m, () => 7);
  await ruim.ler([], 0);
  expect(ruim.ver()).toMatchObject({ fase: "erro", erro: "a mão caiu" });
});

it("sem o uso das contas o relatório sai do mesmo jeito, e o uso de antes fica", async () => {
  const bom: Uso = { claude: [{ pasta: "", login: "a", limites: null, ilegivel: false }], codex: null };
  let vez = 0;
  const { m } = mao([arquivo(1)], { uso: async () => (vez++ === 0 ? bom : Promise.reject(new Error("x"))) });
  const r = new LeituraDoRelatorio(m, () => 7);
  await r.ler([], 0);
  await Promise.resolve();
  expect(r.ver().uso).toEqual(bom);
  await r.ler([], 0);
  await Promise.resolve();
  expect(r.ver().fase).toBe("pronto");
  expect(r.ver().uso?.claude).toEqual(bom.claude);
});
