import { expect, it } from "vitest";
import * as r from "../src";
import { em, H, MIN, sessao, soma } from "./ajuda";

it("horas e dinheiro como a tela mostra", () => {
  expect([38_000, 41 * MIN, 4.5 * H, 22 * H + 40 * MIN, 3 * H].map(r.duracao)).toEqual(["38 s", "41 min", "4 h 30", "22 h 40", "3 h"]);
  expect([4.5 * H, 213 * H, 1200 * H].map(r.horas)).toEqual(["4 h 30", "213 h", "1.200 h"]);
  expect([0, 0.4, 1018.3].map(r.dinheiro)).toEqual(["US$ 0", "menos de US$ 1", "US$ 1.018"]);
  expect(r.fraseDoCusto({ dolares: 43.9, inteiro: false })).toBe("a partir de US$ 43");
});

it("a frase do período conta sessões, pastas e o que correu junto", () => {
  const p = r.periodoDe(em(2026, 10, 14), "semana");
  const t: r.Trecho = [em(2026, 10, 14, 9), em(2026, 10, 14, 11)];
  const uma = r.contar([sessao({ trechos: [t] })], p, p.fim);
  expect(r.fraseDoPeriodo(uma)).toBe("2 h de IA em 1 sessão e 1 pasta, ao longo de 2 h.");
  const duas = r.contar([sessao({ trechos: [t] }), sessao({ id: "b", pasta: "/x/y", trechos: [t] })], p, p.fim);
  expect(r.fraseDoPeriodo(duas)).toBe("4 h de IA em 2 sessões e 2 pastas, ao longo de 2 h, em média 2,0 sessões ao mesmo tempo.");
  expect(r.fraseDoPeriodo(r.contar([], p, p.fim))).toBe("Nenhuma sessão neste período.");
});

it("a hora de cada trecho segue o período", () => {
  const t: r.Trecho = [em(2026, 10, 19, 9, 12), em(2026, 10, 19, 10, 40)];
  expect((["hoje", "semana", "mes"] as const).map((a) => r.trechosPorExtenso([t], a))).toEqual(["09:12 às 10:40", "seg 09:12 às 10:40", "19/10 09:12 às 10:40"]);
  expect(r.trechosPorExtenso(Array.from({ length: 14 }, () => t), "hoje")).toMatch(/10:40 e mais 2$/);
});

it("diz o que falta na conta", () => {
  const p = r.periodoDe(em(2026, 10, 14), "semana");
  const c = r.contar([sessao({ trechos: [[em(2026, 10, 14, 9), em(2026, 10, 14, 11)]], modelos: { novo: soma({}) } })], p, p.fim);
  expect(r.porQueAPartirDe(c, [{ caminho: "/x", motivo: "y" }])).toBe("Falta na conta: modelo sem preço na tabela: novo; 1 arquivo que não abriu.");
  expect(r.porQueAPartirDe(r.contar([], p, p.fim), [])).toBe("");
});

it("nenhuma frase usa travessão nem ponto do meio, e o equivalente não se chama gasto", () => {
  const fixas = [r.NAO_E_GASTO, r.DE_ONDE_VEM_O_PRECO, ...r.ALCANCES.map((a) => a.rotulo), ...Object.values(r.PRODUTO)].join(" ");
  expect(fixas).not.toMatch(/[—–·]/);
  expect(r.NAO_E_GASTO).toContain("Não é uma cobrança");
  expect(r.DE_ONDE_VEM_O_PRECO).toContain("25/11/2026");
});
