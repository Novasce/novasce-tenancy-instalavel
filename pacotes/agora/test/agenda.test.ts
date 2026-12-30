// O que AgendaTests cobra no Mac, além dos casos CP-AGO.
import { describe, expect, it } from "vitest";
import { falhaDoGoogle, FUSO_DA_CASA, hora, hostDoLink, lerAgenda, onde, ordenados, quando, semProximo, toque, type Compromisso } from "../src";
import { as } from "./cena";

const D = "2026-11-23";
const c = (o: Partial<Compromisso> & { id: string; inicio: number }): Compromisso => ({ fonte: "google", titulo: o.id, fim: null, diaInteiro: false, lugar: null, link: null, taskId: null, reuniao: false, conflito: false, ...o });

describe("a agenda", () => {
  it("campo torto cai no padrão sem derrubar o resto", () => {
    const a = lerAgenda({
      fuso: "Lugar/Nenhum", cor: "azul", de: D, ate: D, google: { estado: "desligada", falha: 7 },
      dias: [
        { dia: D, feriado: "  ", itens: [
          { id: "x1", fonte: "outlook", titulo: "   ", inicio: "2026-11-23T17:00:00.000Z", fim: "ontem", link: "http://inseguro.exemplo.invalid/sala", conflito: "sim", reuniao: null },
          { id: "x2", fonte: "tenancy", titulo: "Sem começo", inicio: "logo mais" },
          { id: "x3", fonte: "google", titulo: "Dentista", inicio: "2026-11-23T19:00:00Z", link: "javascript:alert(1)" },
          "lixo",
        ] },
        { dia: 5 },
      ],
    })!;
    expect([a.fuso, a.google.estado, a.google.falha]).toEqual([FUSO_DA_CASA, "outro", null]);
    expect(a.dias.map((d) => [d.dia, d.feriado, d.itens.map((i) => i.id)])).toEqual([[D, null, ["x1", "x3"]], ["", null, []]]);
    const x1 = a.dias[0].itens[0];
    expect([x1.fonte, x1.titulo, x1.fim, x1.conflito, toque(x1)]).toEqual(["outra", "Sem título", null, false, null]);
  });

  it("sem dados não há agenda; a lista torta vira vazia", () => {
    expect(lerAgenda(null)).toBeNull();
    expect(lerAgenda({ dias: "x" })).toMatchObject({ dias: [], google: { estado: "outro" }, fuso: FUSO_DA_CASA });
  });

  it("em quanto tempo, sem nunca dizer 0 min", () => {
    const x = c({ id: "x", inicio: as("14:30", D) });
    expect([["14:05", 0], ["14:29", 30_000], ["14:30", 0], ["14:50", 0], ["13:30", 0], ["12:55", 0], ["12:25", 0]].map(([h, mais]) => quando(x, as(h as string, D) + (mais as number)))).toEqual(["em 25 min", "em 1 min", "agora", "agora", "em 1h", "em 1h35", "em 2h05"]);
  });

  it("dia inteiro primeiro, depois pelo início", () => {
    const l = [c({ id: "b", inicio: as("16:00", D) }), c({ id: "a", inicio: as("09:00", D) }), c({ id: "dia", inicio: as("00:00", D), diaInteiro: true })];
    expect(ordenados(l).map((i) => i.id)).toEqual(["dia", "a", "b"]);
    expect([semProximo([]), semProximo([l[2]]), semProximo(l)]).toEqual(["Nada marcado hoje", "Nada com hora hoje", "Nada mais marcado hoje"]);
  });

  it("o cartão do Tenancy abre a ficha; o de fora, o link inteiro; sem link, nada", () => {
    const sala = "https://sala.exemplo.invalid/j/1?pwd=SEGREDO";
    expect(toque(c({ id: "t", inicio: 0, fonte: "tenancy", taskId: "9f1c", link: sala }))).toEqual({ tipo: "web", rota: "/tarefas/9f1c" });
    expect(toque(c({ id: "g", inicio: 0, taskId: "nao-vale", link: sala }))).toEqual({ tipo: "link", url: sala });
    expect(toque(c({ id: "n", inicio: 0 }))).toBeNull();
    expect(onde(c({ id: "o", inicio: 0, lugar: "Sala 2", link: sala }))).toBe("Sala 2, sala.exemplo.invalid");
    expect(toque(c({ id: "m", inicio: 0, fonte: "tenancy", taskId: "../financeiro" }))).toEqual({ tipo: "web", rota: "/tarefas/..%2Ffinanceiro" });
  });

  it("a hora sai no fuso da resposta", () => {
    const i = Date.parse("2026-11-23T17:00:00Z");
    expect([hora(i, "America/Fortaleza"), hora(i, "America/Manaus")]).toEqual(["14h00", "13h00"]);
    expect(hora(Date.parse("2026-11-23T03:05:00Z"), "America/Fortaleza")).toBe("00h05");
  });

  it("a falha do Google numa frase; código desconhecido, a genérica", () => {
    const f = (falha: string | null, estado: "falhou" | "ligada" | "sem" = "falhou") => falhaDoGoogle({ estado, falha, lidoEm: as("13:10", D) }, "America/Fortaleza");
    expect([f(null, "ligada"), f(null, "sem")]).toEqual([null, null]);
    expect(f("nao-achou")).toMatchObject({ curta: "O Google não achou a agenda", pedeTroca: true });
    expect(["recusou", "formato", "demorou", "grande", "cofre"].map((x) => f(x)!.pedeTroca)).toEqual([true, true, false, false, false]);
    expect(f("cofre")!.inteira).toBe("A agenda do Google não respondeu agora. O que aparece do Google é da leitura das 13h10.");
    for (const x of ["nao-achou", "recusou", "formato", "demorou", "grande", "cofre", "outra"]) expect(f(x)!.curta + f(x)!.inteira).not.toMatch(/[—·]/);
  });

  it("host com letra maiúscula e porta", () => {
    expect(hostDoLink("HTTPS://Sala.Exemplo.Invalid:8443/x")).toBe("sala.exemplo.invalid:8443");
    expect(hostDoLink("https://sala.exemplo.invalid/a b")).toBeNull();
  });
});
