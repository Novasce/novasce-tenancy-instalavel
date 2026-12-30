import { describe, expect, it } from "vitest";
import { Atualizacao, dataDaNota, lerNotas, lerNovidades, POR_ABRIR, rotaDasNovidades, textoDaAtualizacao, type EstadoDaAtualizacao, type MaoDaAtualizacao } from "../src";

const parada = () => {
  let soltar!: () => void;
  const espera = new Promise<void>((f) => (soltar = f));
  return { espera, soltar };
};
const mao = (m: Partial<MaoDaAtualizacao>): MaoDaAtualizacao => ({
  montagem: async () => ({ modo: "ao-lado", instalada: "0.2.0" }),
  conferir: async () => ({ versao: "0.3.0", pronta: false }),
  baixar: async () => ({ ok: true }),
  instalar: async () => {},
  ...m,
});

describe("um passo por vez", () => {
  it("dois cliques em Atualizar baixam uma vez, e o andamento não volta para trás", async () => {
    const p = parada();
    const partes: (number | null)[] = [];
    let vezes = 0;
    let andou: (x: number | null) => void = () => {};
    const a = new Atualizacao(mao({ baixar: async (f) => (vezes++, (andou = f), await p.espera, { ok: true }) }));
    await a.conferir();
    a.ouvir(() => partes.push(a.ver().parte));
    const primeira = a.baixar();
    await a.baixar();
    await a.conferir(true);
    andou(0.4);
    andou(0.2);
    andou(7);
    expect(a.ver()).toMatchObject({ fase: "baixando", parte: 1 });
    expect(partes).toEqual([null, 0.4, 0.4, 1]);
    p.soltar();
    await primeira;
    expect(vezes).toBe(1);
    expect(a.ver().fase).toBe("pronta");
  });

  it("dois cliques em Fechar e atualizar instalam uma vez", async () => {
    const p = parada();
    let vezes = 0;
    const a = new Atualizacao(mao({ instalar: () => (vezes++, p.espera) }));
    await a.conferir();
    await a.baixar();
    const primeira = a.instalar();
    expect(await a.instalar()).toBe(false);
    p.soltar();
    expect(await primeira).toBe(true);
    expect(vezes).toBe(1);
  });

  it("a mão que quebra não deixa a tela presa", async () => {
    const quebra = () => Promise.reject(new Error("caiu"));
    const a = new Atualizacao(mao({ montagem: quebra }));
    await a.conferir(true);
    expect(a.ver().fase).toBe("sem-canal");
    const b = new Atualizacao(mao({ conferir: quebra }));
    await b.conferir(true);
    expect(b.ver()).toMatchObject({ fase: "falhou", falha: "resposta" });
    const c = new Atualizacao(mao({ baixar: quebra }));
    await c.conferir();
    await c.baixar();
    expect(c.ver()).toMatchObject({ fase: "falhou", falha: "resposta", passo: "baixar" });
    await c.conferir(true);
    expect(c.ver().fase).toBe("disponivel");
  });
});

describe("os textos", () => {
  const estados: Partial<EstadoDaAtualizacao>[] = [
    ...(["sem-canal", "nao-conferida", "conferindo", "em-dia", "disponivel", "baixando", "pronta"] as const).flatMap((fase) => [{ fase, modo: "ao-lado" as const }, { fase, modo: "ao-fechar" as const, parte: 0.437 }]),
    ...(["sem-rede", "origem", "permissao", "negada", "resposta", "instalar"] as const).map((falha) => ({ fase: "falhou" as const, falha })),
  ];
  it("todo estado tem frase, sem travessão, sem ponto do meio e sem número de versão", () => {
    for (const e of estados) {
      const t = textoDaAtualizacao({ ...POR_ABRIR, versao: "0.3.0", instalada: "0.2.0", conferidaEm: Date.parse("2026-12-30T14:05:00-03:00"), ...e }, "America/Maceio");
      expect(t.titulo && t.texto).toBeTruthy();
      expect(`${t.titulo} ${t.texto}`).not.toMatch(/[—–·]|\d+\.\d+/);
    }
  });
  it("a hora e o andamento", () => {
    const em = Date.parse("2026-12-30T00:05:00-03:00");
    expect(textoDaAtualizacao({ ...POR_ABRIR, fase: "em-dia", conferidaEm: em }, "America/Maceio").texto).toBe("Conferido às 00h05.");
    expect(textoDaAtualizacao({ ...POR_ABRIR, fase: "baixando", parte: 0.437 }).texto).toBe("43%. Pode continuar trabalhando: nada fecha.");
  });
});

describe("as Novidades", () => {
  it("pedem o canal deste sistema", () => {
    expect(rotaDasNovidades("linux")).toBe("/apps/tenancy-linux/novidades?take=100");
    expect(rotaDasNovidades("windows")).toBe("/apps/tenancy-windows/novidades?take=100");
  });
  it("cada resposta da API vira o que a tela diz; o canal que ela não conhece é lista vazia", () => {
    const http = (status: number) => ({ tipo: "http" as const, status, mensagem: "x" });
    expect(lerNovidades(http(400), "1")).toEqual({ notas: [] });
    expect(lerNovidades(http(404), "1")).toEqual({ notas: [] });
    expect(lerNovidades(http(500), "1")).toEqual({ falha: "erro" });
    expect(lerNovidades({ tipo: "sem-acesso" }, "1")).toEqual({ falha: "sem-acesso" });
    expect(lerNovidades({ tipo: "rede", detalhe: "x" }, "1")).toEqual({ falha: "sem-rede" });
    expect(lerNovidades({ tipo: "sem-sessao" }, "1")).toEqual({ falha: "sem-conta" });
    expect(lerNovidades({ tipo: "ok", status: 200, corpo: '{"message":"ok"}' }, "1")).toEqual({ falha: "erro" });
  });
  it("as formas da resposta e a data", () => {
    expect(lerNotas('{"data":{"notas":[{"id":"a","title":"A"}]}}')).toHaveLength(1);
    expect(lerNotas('{"data":"texto"}')).toEqual([]);
    expect(lerNotas("não é json")).toBeNull();
    const agora = Date.parse("2026-12-30T12:00:00Z");
    expect(dataDaNota(Date.parse("2026-11-27T01:00:00Z"), agora, "America/Maceio")).toBe("26 de novembro");
    expect(dataDaNota(Date.parse("2025-11-26T15:00:00Z"), agora, "America/Maceio")).toBe("26 de novembro de 2025");
  });
});
