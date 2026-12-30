import { expect, it } from "vitest";
import { anterior, aoAbrir, diaSeguinte, diasEntre, estadoDoPeriodo, periodoDe, proximo, rotuloDoPeriodo } from "../src";
import { em } from "./ajuda";

it("a semana vai de segunda a domingo, e o mês até o último dia", () => {
  for (const d of [12, 15, 18]) {
    const s = periodoDe(em(2026, 10, d, 9), "semana");
    expect([s.inicio, s.fim]).toEqual([em(2026, 10, 12), em(2026, 10, 19)]);
  }
  const m = periodoDe(em(2026, 10, 31, 23, 59), "mes");
  expect([m.inicio, m.fim]).toEqual([em(2026, 10, 1), em(2026, 11, 1)]);
});

it("anterior e próximo andam um período, também na virada do ano", () => {
  const d = periodoDe(em(2026, 12, 20), "mes");
  expect(anterior(d)).toEqual(periodoDe(em(2026, 11, 5), "mes"));
  expect(proximo(d)).toEqual(periodoDe(em(2027, 1, 5), "mes"));
  for (const a of ["hoje", "semana", "mes"] as const) {
    const p = periodoDe(em(2026, 10, 19, 10), a);
    expect(proximo(anterior(p))).toEqual(p);
  }
});

it("abre no período que a pessoa quer ver", () => {
  expect(aoAbrir(em(2026, 11, 1, 9))).toEqual(periodoDe(em(2026, 10, 3), "mes"));
  expect(aoAbrir(em(2026, 11, 2, 9))).toEqual(periodoDe(em(2026, 10, 3), "mes"));
  expect(aoAbrir(em(2026, 10, 19, 9, 59))).toEqual(periodoDe(em(2026, 10, 14), "semana"));
  expect(aoAbrir(em(2026, 10, 19, 10))).toEqual(periodoDe(em(2026, 10, 19), "hoje"));
});

it("diz o período por extenso, e se ele fechou", () => {
  const p = (a: "hoje" | "semana" | "mes", d: number) => periodoDe(em(2026, 10, d), a);
  expect(rotuloDoPeriodo(p("semana", 14))).toBe("12 a 18 de outubro");
  expect(rotuloDoPeriodo(p("semana", 28))).toBe("26 de outubro a 1 de novembro");
  expect(rotuloDoPeriodo(p("hoje", 19))).toBe("segunda-feira, 19 de outubro");
  expect(rotuloDoPeriodo(p("mes", 19))).toBe("outubro de 2026");
  const agora = em(2026, 10, 19, 10, 30);
  expect(estadoDoPeriodo(p("semana", 14), agora)).toBe("semana fechada");
  expect(estadoDoPeriodo(p("hoje", 18), agora)).toBe("dia fechado");
  expect(estadoDoPeriodo(p("mes", 19), agora)).toBe("até agora, 10:30");
});

it("os dias se contam no calendário", () => {
  expect(diaSeguinte(em(2026, 10, 31, 15))).toBe(em(2026, 11, 1));
  expect(diasEntre(em(2026, 10, 19, 23, 59), em(2026, 10, 20))).toBe(1);
  expect(diasEntre(em(2026, 12, 31), em(2027, 1, 2, 5))).toBe(2);
});
