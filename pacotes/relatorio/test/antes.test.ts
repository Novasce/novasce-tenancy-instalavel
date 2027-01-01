import { expect, it } from "vitest";
import { fraseDoPrecoAntes, mediaPorSessao, usadoDoLimite, type Sessao, type Uso } from "../src";
import { em, H, sessao, soma } from "./ajuda";

const agora = em(2026, 12, 30, 12);
const ha = (dias: number): Sessao["trechos"] => [[agora - dias * 24 * H - H, agora - dias * 24 * H]];
const varias = (n: number, p: Partial<Sessao>, dias = 1) => Array.from({ length: n }, (_, i) => sessao({ id: `s${i}`, trechos: ha(dias), ...p }));
const noSonnet = { "claude-sonnet-5-6": soma({ entrada: 1_000_000, saida: 200_000 }) };
const noOpus = { "claude-opus-5-6": soma({ entrada: 1_000_000, saida: 200_000 }) };

it("a média sai das sessões da pessoa e da tabela do app, e compara com o mais forte", () => {
  const lidas = [...varias(6, { modelos: noSonnet }), ...varias(5, { modelos: noOpus })];
  expect(mediaPorSessao(lidas, "sonnet", agora)).toEqual({ sessoes: 6, dolares: 4 });
  expect(fraseDoPrecoAntes(lidas, "sonnet", agora)).toEqual({ frase: "Suas 6 sessões com o Sonnet nos últimos 30 dias custariam pela API, em média, US$ 4 cada. Com o Opus, US$ 8.", temNumero: true });
  expect(fraseDoPrecoAntes(lidas, "opus", agora).frase).toBe("Suas 5 sessões com o Opus nos últimos 30 dias custariam pela API, em média, US$ 8 cada.");
});

it("sem sessões bastantes não há número, nem do mais forte ao lado", () => {
  const poucas = [...varias(4, { modelos: noSonnet }), ...varias(4, { modelos: noOpus })];
  expect(fraseDoPrecoAntes(poucas, "sonnet", agora)).toEqual({ frase: "Sem número: faltam sessões suas com o Sonnet para tirar uma média.", temNumero: false });
  expect(fraseDoPrecoAntes([...varias(5, { modelos: noSonnet }), ...poucas.slice(4)], "sonnet", agora).frase).not.toContain("Opus");
  expect(fraseDoPrecoAntes([], "haiku", agora).temNumero).toBe(false);
});

it("fica de fora o que não tem preço inteiro, o que é velho e o que não é do Claude", () => {
  const semPreco = varias(9, { modelos: { "claude-sonnet-5-9": soma({ entrada: 1_000_000 }) } });
  const velhas = varias(9, { modelos: noSonnet }, 31);
  const doCodex = varias(9, { fonte: "codex", modelos: noSonnet });
  expect(mediaPorSessao([...semPreco, ...velhas, ...doCodex, ...varias(9, {})], "sonnet", agora)).toBeNull();
});

it("do Haiku só vale o custo gravado, porque a tabela não tem o preço do pedido grande", () => {
  const modelos = { "claude-haiku-5-5": soma({ respostas: 9, entrada: 1_000_000 }) };
  expect(mediaPorSessao(varias(9, { modelos }), "haiku", agora)).toBeNull();
  expect(mediaPorSessao(varias(5, { modelos, custoGravado: 2 }), "haiku", agora)).toEqual({ sessoes: 5, dolares: 2 });
});

it("a sessão é do modelo que mais respondeu", () => {
  const modelos = { "claude-sonnet-5-6": soma({ respostas: 30 }), "claude-opus-5-6": soma({ respostas: 2, entrada: 1_000_000 }) };
  expect(mediaPorSessao(varias(5, { modelos }), "sonnet", agora)).toEqual({ sessoes: 5, dolares: 4 });
  expect(mediaPorSessao(varias(5, { modelos }), "opus", agora)).toBeNull();
});

it("o limite usado é o da conta pedida, e null quando a CLI não diz", () => {
  const janela = (usado: number) => ({ usado, renovaEm: agora + H });
  const uso: Uso = {
    claude: [{ pasta: "", login: "a", ilegivel: false, limites: { lidoEm: agora, login: "a", cincoHoras: janela(34), semana: janela(92) } }, { pasta: "/c", login: null, ilegivel: false, limites: null }],
    codex: { lidoEm: agora, login: null, cincoHoras: null, semana: janela(0) },
  };
  const ler = (id: string) => usadoDoLimite(uso, [{ nome: "Ateliê", pasta: "/c" }], id, agora);
  expect([ler("claude:"), ler("claude:/c"), ler("codex"), ler("agy")]).toEqual([92, null, 0, null]);
  expect(usadoDoLimite(null, [], "claude:", agora)).toBeNull();
});
