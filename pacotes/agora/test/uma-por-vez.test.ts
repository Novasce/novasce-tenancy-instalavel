// Uma por vez: as mesmas provas de AgoraTests.
import { describe, expect, it } from "vitest";
import { fraseDoFim, item, ordenar, UmaPorVez } from "../src";
import { sexta } from "./cena";

const tres = sexta.slice(0, 3); // pergunta, pix, review na ordem do Agora
const formas = (u: UmaPorVez) => u.passos.map((p) => p.forma);

describe("uma por vez", () => {
  it("anda na ordem do Agora e acende uma pá por etapa fechada", () => {
    const u = new UmaPorVez(sexta);
    expect([u.atual, u.contagem]).toEqual(["merge", "1 de 7"]);
    expect(formas(u)).toEqual(["vez", ...Array(6).fill("falta")]);
    u.fazer();
    expect([u.atual, u.pasAcesas]).toEqual(["pergunta", 0]);
    u.fazer();
    expect([u.pasAcesas, formas(u)[0]]).toEqual([1, "feito"]);
  });

  it("o que não volta atrás tem outra forma e não se descarta", () => {
    const u = new UmaPorVez(sexta);
    expect(u.descartar()).toBe(false);
    expect(u.atual).toBe("merge");
    u.adiar();
    expect(formas(u).slice(0, 2)).toEqual(["depois", "vez"]);
    const conferir = item({ id: "conferir", tipo: "dinheiro", linha: "ATELIE", alcance: "Dinheiro" });
    expect(formas(new UmaPorVez([sexta[2], conferir]))).toEqual(["vez", "falta-trava"]);
  });

  it("descartar se desfaz uma vez", () => {
    const u = new UmaPorVez(sexta);
    for (let i = 0; i < 3; i++) u.fazer();
    expect(u.atual).toBe("zap");
    expect(u.descartar()).toBe(true);
    expect(u.atual).toBe("envio");
    expect(u.desfazer()).toBe(true);
    expect(u.atual).toBe("zap");
    expect(u.desfazer()).toBe(false);
  });

  it("o que ficou para depois volta na segunda volta", () => {
    expect(ordenar(tres).map((i) => i.id)).toEqual(["pergunta", "pix", "review"]);
    const u = new UmaPorVez(tres);
    u.adiar();
    u.fazer();
    u.fazer();
    expect([u.atual, u.terminou, u.faltamOsDeDepois]).toEqual([null, false, 1]);
    u.segundaVolta();
    expect([u.atual, u.volta]).toEqual(["pergunta", 2]);
    u.fazer();
    expect(u.terminou).toBe(true);
  });

  it("o que chega no meio não fura a vez: a permissão logo depois, o resto no fim, uma vez só", () => {
    const u = new UmaPorVez(tres);
    const envio = item({ id: "novo", tipo: "envio", linha: "ATELIE" });
    u.chegou(envio);
    u.chegou(item({ id: "perg", tipo: "pergunta", linha: "LOJA" }));
    u.chegou(envio);
    expect(u.atual).toBe("pergunta");
    expect(u.fila).toEqual(["pergunta", "perg", "pix", "review", "novo"]);
    expect(u.passos.find((p) => p.id === "novo")!.novo).toBe(true);
  });

  it("resolvido fora conta como feito, e a fila pula", () => {
    const u = new UmaPorVez(tres);
    u.sumiu("pix");
    expect(u.atual).toBe("pergunta");
    u.sumiu("pergunta");
    expect(u.atual).toBe("review");
  });

  it("o adiado resolvido fora não volta; a sessão que pergunta de novo entra no fim, com novo", () => {
    const u = new UmaPorVez(tres);
    u.adiar();
    u.sumiu("pergunta");
    u.fazer();
    u.fazer();
    expect(u.terminou).toBe(true);
    const v = new UmaPorVez(tres);
    v.sumiu("pergunta");
    v.chegouDeNovo(item({ id: "pergunta", tipo: "pergunta", linha: "LOJA" }));
    expect([v.atual, v.fila.includes("pergunta"), v.passos.find((p) => p.id === "pergunta")!.novo, v.decididas]).toEqual(["pix", true, true, 0]);
  });

  it("uma leitura nova: o que saiu é feito, o que chega entra, e o que voltou pede de novo", () => {
    const [review, pix, pergunta] = tres;
    const u = new UmaPorVez(tres);
    u.fazer();
    u.sincronizar([review, pergunta, item({ id: "novo", tipo: "envio", linha: "ATELIE" })]);
    expect([u.atual, u.decididas, u.fila]).toEqual(["review", 2, ["pergunta", "pix", "review", "novo"]]);
    u.sincronizar([review, pix]);
    expect([u.atual, u.decididas, u.fila]).toEqual(["review", 2, ["pergunta", "review", "novo", "pix"]]);
  });

  it("no máximo quinze por passada", () => {
    const u = new UmaPorVez(Array.from({ length: 20 }, (_, i) => item({ id: `i${i}`, tipo: "envio", linha: "ATELIE" })));
    expect([u.fila.length, u.deFora]).toEqual([15, 5]);
  });

  it("o fim diz o fato", () => {
    expect(fraseDoFim({ feitos: 6, descartados: 1, ms: 460_000 })).toBe("Os 7 em 7 min 40 s: 6 decididos, 1 descartado de hoje.");
    expect(fraseDoFim({ feitos: 1, descartados: 0, ms: 40_900 })).toBe("1 em 40 s: 1 decidido.");
  });
});
