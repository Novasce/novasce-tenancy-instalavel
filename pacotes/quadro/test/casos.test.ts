// Os casos CP-QUA, os mesmos que o Tenancy para Mac vai ler.
import { describe, expect, it } from "vitest";
import { decodificarEnvelope } from "@novasce/tenancy";
import {
  atrasado, contaDaLista, dividir, faixa, lerCartao, lerComentarios, lerMovimentos, lerPagina, lerVistas, prazoCurto, provaNaLinha, quantasPaginas, quemFez, quemLevou, recorteQueAbre, rotaDaLista, semProva, trechos, verAnteriores, vistaQueBate,
  type Recorte,
} from "../src";
import { idsEsperados, lerCasos } from "./ler-casos";
import { cartao, cena, ok, REDE } from "./servidor";

const casos = new Map(lerCasos(import.meta.glob("../../../casos-de-prova/quadro/*.json", { eager: true, import: "default" }), "CP-QUA-").map((c) => [c.id, c]));
const caso = (n: number) => casos.get(`CP-QUA-0${n}`)!;

describe("CP-QUA", () => {
  it("todos os casos estão aqui", () => expect([...casos.keys()]).toEqual(idsEsperados("CP-QUA-", 5)));

  it(`CP-QUA-01: ${caso(1).regra}`, () => {
    const { entrada: e, esperado } = caso(1);
    const pares = e.recortes.map((r: Recorte) => rotaDaLista(r, e.euId, e.hoje, 1).slice("/tasks?".length).split("&").map((x) => x.split("=").map(decodeURIComponent)));
    expect(pares.map((p: string[][]) => p.sort())).toEqual(esperado.pares.map((p: string[][]) => p.sort()));
    expect(rotaDaLista({ busca: "c++" }, "x", "2026-11-12", 1)).toContain("search=c%2B%2B");
  });

  it(`CP-QUA-02: ${caso(2).regra}`, () => {
    const { entrada: e, esperado } = caso(2);
    const v = lerVistas(decodificarEnvelope(e.resposta))!;
    expect(recorteQueAbre(v)).toEqual(esperado.abre);
    expect(e.recortes.map((r: Recorte) => vistaQueBate(v, r)?.nome ?? null)).toEqual(esperado.nomes);
  });

  it(`CP-QUA-03: ${caso(3).regra}`, () => {
    const { entrada: e, esperado } = caso(3);
    const p = lerPagina(JSON.parse(e.resposta))!;
    const ids = (l: { id: string }[]) => l.map((c) => c.id);
    const d = dividir(p.cartoes, e.euId);
    expect({
      faixa: faixa(p), paginas: quantasPaginas(p), doTime: ids(d.doTime), suas: ids(d.suas), semProva: ids(p.cartoes.filter(semProva)), atrasados: ids(p.cartoes.filter((c) => atrasado(c, e.hoje))),
      provas: p.cartoes.map((c) => provaNaLinha(c).rotulo), prazos: p.cartoes.map((c) => prazoCurto(c, e.hoje)), levou: p.cartoes.slice(0, 3).map(quemLevou),
    }).toEqual(esperado);
  });

  it(`CP-QUA-04: ${caso(4).regra}`, () => {
    const { entrada: e, esperado } = caso(4);
    const c = lerComentarios(JSON.parse(e.comentarios))!;
    const t = trechos(e.descricao);
    expect({
      quem: c.lista.map((x) => quemFez(x.origem, x.autor)), aoCliente: c.lista.map((x) => x.aoCliente), anteriores: verAnteriores(c.anteriores),
      historico: lerMovimentos(decodificarEnvelope(e.movimentos))!.map((m) => [m.texto, m.quem]), conta: contaDaLista(t), trechos: t.map((x) => (x.tipo === "texto" ? x.texto : [x.feito, x.texto, x.nivel])),
    }).toEqual(esperado);
    expect(verAnteriores(1)).toBe("Ver o comentário anterior");
  });

  const cinco = caso(5);
  cinco.entrada.cenas.forEach((x: { nome: string; antes: string; aoGravar: number | "rede"; depois: string }, n: number) => {
    it(`CP-QUA-05: ${x.nome}`, async () => {
      let status = x.antes;
      const c = await cena({
        "GET /tasks/t": () => ok(cartao("t", { status })),
        "GET /tasks/t/comments": () => ok([], { total: 0, anteriores: 0 }),
        "GET /tasks/t/movimentos": () => ok([]),
        "PATCH /tasks/t/status": () => {
          status = x.depois;
          return x.aoGravar === "rede" ? REDE : { status: x.aoGravar, corpo: '{"data":{}}' };
        },
      });
      const f = cinco.esperado.cenas[n];
      void c.abertos.abrir(lerCartao(cartao("t", { status: cinco.entrada.de }))!, c.eu);
      await c.abertos.mover("t", c.eu);
      const logo = c.abertos.ver("t")!;
      expect([c.gravacoes().length, logo.duvida !== null, logo.aviso?.texto]).toEqual([f.gravacoes, f.duvida, f.aviso]);
      await c.abertos.ler("t", c.eu);
      const lido = c.abertos.ver("t")!;
      expect([lido.duvida, lido.aviso?.texto, lido.desfazer !== null, c.gravacoes().length]).toEqual([null, f.aoLer, f.desfaz, f.gravacoes]);
    });
  });
});
