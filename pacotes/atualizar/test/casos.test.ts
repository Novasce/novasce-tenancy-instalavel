// Os casos CP-INS (a regra da atualização) e CP-NOV (as Novidades).
import { describe, expect, it } from "vitest";
import { Atualizacao, ateAInstalada, blocos, faixaDe, lerNotas, type Conferida, type MaoDaAtualizacao, type Montagem } from "../src";
import { idsEsperados, lerCasos } from "./ler-casos";

const daPasta = (arquivos: Record<string, unknown>, prefixo: string) => new Map(lerCasos(arquivos, prefixo).map((c) => [c.id, c]));
const atualizacao = daPasta(import.meta.glob("../../../casos-de-prova/atualizacao/*.json", { eager: true, import: "default" }), "CP-INS-");
const novidades = daPasta(import.meta.glob("../../../casos-de-prova/novidades/*.json", { eager: true, import: "default" }), "CP-NOV-");

type Baixada = Awaited<ReturnType<MaoDaAtualizacao["baixar"]>>;
interface Cena {
  nome: string;
  montagem: Montagem;
  passos: { conferir?: Conferida; aoBaixar?: Baixada; baixar?: null; pedida?: boolean; instalar?: "ok" | "falha"; depois?: true; mostrar?: true }[];
}

/** Roda os passos da cena numa mão de mentira e conta o que ela fez. */
async function rodar(cena: Cena) {
  const fez = { conferiu: 0, baixou: 0, instalou: 0 };
  let conferida: Conferida = { nada: true };
  let baixada: Baixada = { ok: true };
  let troca = "ok";
  const a = new Atualizacao({
    montagem: async () => cena.montagem,
    conferir: async () => (fez.conferiu++, conferida),
    baixar: async () => (fez.baixou++, baixada),
    instalar: async () => {
      fez.instalou++;
      if (troca === "falha") throw new Error("não entrou");
    },
  });
  await a.abrir();
  for (const p of cena.passos) {
    if (p.aoBaixar) baixada = p.aoBaixar;
    if (p.conferir) await ((conferida = p.conferir), a.conferir(p.pedida));
    if (p.baixar === null) await a.baixar();
    if (p.instalar) await ((troca = p.instalar), a.instalar());
    if (p.depois) a.depois();
    if (p.mostrar) a.mostrar();
  }
  return { ...a.ver(), faixa: faixaDe(a.ver()), ...fez };
}

describe("CP-INS", () => {
  it("todos os casos estão aqui", () => expect([...atualizacao.keys()]).toEqual(idsEsperados("CP-INS-", 6)));
  for (const c of atualizacao.values()) {
    (c.entrada.cenas as Cena[]).forEach((cena, i) => it(`${c.id}: ${cena.nome}`, async () => expect(await rodar(cena)).toMatchObject(c.esperado.cenas[i])));
  }
});

describe("CP-NOV", () => {
  it("todos os casos estão aqui", () => expect([...novidades.keys()]).toEqual(idsEsperados("CP-NOV-", 2)));
  it("CP-NOV-01: a ordem e o recorte", () => {
    const { entrada: e, esperado } = novidades.get("CP-NOV-01")!;
    expect(ateAInstalada(lerNotas(e.corpo)!, e.instalada).map((n) => n.id)).toEqual(esperado.ids);
  });
  it("CP-NOV-02: o corpo", () => {
    const { entrada: e, esperado } = novidades.get("CP-NOV-02")!;
    expect(blocos(e.corpo).map((b) => ("texto" in b ? [b.tipo, b.texto] : [b.tipo]))).toEqual(esperado.blocos);
  });
});
