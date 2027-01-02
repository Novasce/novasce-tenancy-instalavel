import { expect, it } from "vitest";
import { contar, cortar, custoDaSessao, custoDaSoma, duracaoDe, fraseDoCusto, nomeDaPasta, periodoDe, precoDe, uniao, type Sessao, type Trecho } from "../src";
import { em, H, MIN, sessao, soma } from "./ajuda";

const semana = periodoDe(em(2026, 10, 14), "semana");
const depois = em(2026, 10, 25);
const trecho = (dia: number, h: number, horas: number): Trecho => [em(2026, 10, dia, h), em(2026, 10, dia, h) + horas * H];

it("corta na janela e soma sem sobrepor", () => {
  expect(duracaoDe(cortar([[0, 1200]], 300, 900))).toBe(600);
  expect(cortar([[0, 10], [900, 950]], 300, 900)).toEqual([]);
  expect(uniao([[0, 100], [50, 200], [300, 310]])).toBe(210);
  expect(uniao([[0, 100], [10, 20], [100, 110]])).toBe(110);
});

it("o preço é o da tabela, com a data e o contexto no nome; outro modelo não herda", () => {
  const um = soma({ saida: 1_000_000, cacheLido: 1_000_000 });
  expect(custoDaSoma(um, precoDe("claude-opus-5-5")!)).toBeCloseTo(20.2);
  expect(precoDe("claude-opus-5-5[1m]")).toBe(precoDe("claude-opus-5-5"));
  expect(precoDe("claude-sonnet-5-6-20261201")?.cacheLido).toBe(0.1);
  expect(precoDe("claude-sonnet-5-6-20261201[1m]")?.cacheLido).toBe(0.1);
  for (const m of ["modelo-desconhecido", "claude-opus-5-9", "claude-opus-5-fast", "constructor", ""]) expect(precoDe(m), m).toBeNull();
});

// O caso conhecido do Haiku: o pedido acima de 100 mil tokens custa mais, e aqui conta com o preço do pequeno.
// Faltam duas coisas: o preço do pedido grande, com fonte, e o tamanho de cada pedido, que a soma por modelo não guarda.
it("o Haiku conta igual em pedidos pequenos e grandes: a tabela só tem o preço do pequeno", () => {
  const pequenos = soma({ respostas: 50, entrada: 1_000_000 });
  const grandes = soma({ respostas: 5, entrada: 1_000_000 });
  expect([pequenos, grandes].map((s) => s.entrada / s.respostas > 100_000)).toEqual([false, true]);
  const custo = (s: typeof grandes) => custoDaSessao(sessao({ modelos: { "claude-haiku-5-5": s } }));
  expect(custo(grandes)).toEqual(custo(pequenos));
  // Com o custo gravado pela CLI, o número é o dela, e o caso não acontece.
  expect(custoDaSessao(sessao({ modelos: { "claude-haiku-5-5": grandes }, custoGravado: 3 })).dolares).toBe(3);
});

it("o custo gravado vence a soma; modelo sem preço deixa o número parcial", () => {
  const modelos = { "claude-opus-5": soma({ entrada: 1_000_000 }), "modelo-novo": soma({ saida: 9 }) };
  expect(custoDaSessao(sessao({ modelos, custoGravado: 12.5 }))).toEqual({ dolares: 12.5, inteiro: true, semPreco: [] });
  expect(custoDaSessao(sessao({ modelos }))).toEqual({ dolares: 5, inteiro: false, semPreco: ["modelo-novo"] });
  expect(custoDaSessao(sessao({}))).toEqual({ dolares: null, inteiro: true, semPreco: [] });
});

it("o que falta aparece como mínimo, e ChatGPT e Gemini nunca deixam parcial", () => {
  const t = [trecho(14, 9, 1)];
  const lista: Sessao[] = [
    sessao({ id: "a", pasta: "/x/oficina", trechos: t, custoGravado: 40 }),
    sessao({ id: "b", pasta: "/x/oficina", trechos: t, modelos: { "claude-opus-5": soma({ entrada: 600_000 }), novo: soma({}) } }),
    sessao({ id: "c", pasta: "/x/atelie", trechos: t, custoGravado: 7 }),
    sessao({ id: "d", pasta: "/x/atelie", trechos: t, fonte: "codex" }),
    sessao({ id: "e", pasta: "/x/cadernos", trechos: t, fonte: "agy" }),
    sessao({ id: "f", pasta: "/x/novo", trechos: t, modelos: { novo: soma({}) } }),
  ];
  const c = contar(lista, semana, depois);
  const custo = Object.fromEntries(c.pastas.map((p) => [p.nome, fraseDoCusto(p.custo)]));
  expect(custo).toEqual({ oficina: "a partir de US$ 43", atelie: "US$ 7", cadernos: null, novo: "sem preço" });
  expect(fraseDoCusto(c.custo)).toBe("a partir de US$ 50");
  expect(c.semPreco).toEqual(["novo"]);
});

it("horas de IA somam, as da pessoa são a união, e a ordem é por tempo", () => {
  const c = contar(
    [
      sessao({ id: "a", pasta: "/x/oficina", trechos: [trecho(14, 9, 2)] }),
      sessao({ id: "b", pasta: "/x/oficina", fonte: "codex", trechos: [trecho(14, 10, 2)] }),
      sessao({ id: "c", pasta: "/x/atelie", trechos: [trecho(15, 9, 5)] }),
      sessao({ id: "fora", trechos: [trecho(20, 9, 5)] }),
    ],
    semana,
    depois,
  );
  expect([c.msDeIA, c.msDaPessoa]).toEqual([9 * H, 8 * H]);
  expect(c.porFonte).toEqual({ claude: 7 * H, codex: 2 * H, agy: 0 });
  expect(c.pastas.map((p) => [p.nome, p.ms, p.sessoes])).toEqual([["atelie", 5 * H, 1], ["oficina", 4 * H, 2]]);
  expect(c.sessoes.map((s) => s.chave)).toEqual(["claude:c", "claude:a", "codex:b"]);
});

it("a sessão que atravessa a semana deixa em cada uma a sua parte do custo", () => {
  const s = sessao({ custoGravado: 40, trechos: [[em(2026, 10, 18, 23), em(2026, 10, 19, 3)]] });
  const uma = contar([s], semana, depois);
  const outra = contar([s], periodoDe(em(2026, 10, 20), "semana"), depois);
  expect([uma.msDeIA, uma.custo.dolares]).toEqual([H, 10]);
  expect([outra.msDeIA, outra.custo.dolares]).toEqual([3 * H, 30]);
});

it("nada passa do agora, e um registro só conta pelo dia dele", () => {
  const s = sessao({ trechos: [trecho(14, 9, 4)] });
  expect(contar([s], semana, em(2026, 10, 14, 10)).msDeIA).toBe(H);
  expect(contar([s], semana, em(2026, 10, 1)).sessoes).toEqual([]);
  const so = sessao({ custoGravado: 3, trechos: [trecho(14, 9, 0)] });
  const c = contar([so], semana, depois);
  expect([c.msDeIA, c.sessoes.length, c.custo.dolares]).toEqual([0, 1, 3]);
  expect(contar([so], periodoDe(em(2026, 10, 20), "semana"), depois).sessoes).toEqual([]);
});

it("o agy ganha cinco minutos depois do último pedido", () => {
  const s = sessao({ fonte: "agy", trechos: [trecho(14, 9, 0), [em(2026, 10, 14, 12), em(2026, 10, 14, 12, 10)]] });
  expect(contar([s], semana, depois).msDeIA).toBe(15 * MIN);
});

it("a pasta é o repositório, quando há um", () => {
  expect(nomeDaPasta("/casa/brain")).toBe("brain");
  expect(nomeDaPasta("/casa/brain/repos/oficina/pacotes/ui")).toBe("oficina");
  expect(nomeDaPasta("C:\\Casa\\brain\\repos\\atelie")).toBe("atelie");
  expect(nomeDaPasta("/casa/repos")).toBe("repos");
  expect(nomeDaPasta("")).toBe("sem pasta");
});
