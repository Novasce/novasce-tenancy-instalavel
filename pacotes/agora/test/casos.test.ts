// Os casos CP-AGO, os mesmos que o Tenancy para Mac vai ler.
import { describe, expect, it } from "vitest";
import {
  dia,
  doHoje,
  ficaDoHoje,
  fraseDoResto,
  hojeNaAgenda,
  hora,
  hostDoLink,
  enderecoSemSegredo,
  lerAgenda,
  lerHoje,
  ordemDaTela,
  porEtapa,
  proximo,
  quando,
  resto,
  item,
  type TipoDoAgora,
} from "../src";
import { decodificarEnvelope } from "@novasce/tenancy";
import { idsEsperados, lerCasos } from "./ler-casos";

const casos = new Map(lerCasos(import.meta.glob("../../../casos-de-prova/agora/*.json", { eager: true, import: "default" }), "CP-AGO-").map((c) => [c.id, c]));
const caso = (n: number) => casos.get(`CP-AGO-0${n}`)!;

describe("CP-AGO", () => {
  it("todos os casos estão aqui", () => expect([...casos.keys()]).toEqual(idsEsperados("CP-AGO-", 5)));

  for (const n of [1, 2]) {
    it(`CP-AGO-0${n}: ${caso(n).regra}`, () => {
      const c = caso(n);
      const h = lerHoje(decodificarEnvelope(c.entrada.resposta))!;
      const linhas = doHoje(h, { casa: "ATELIE", vistoEm: Date.parse(c.relogio), semConexao: false });
      expect(h.fechadoEm !== null).toBe(c.esperado.fechadoHoje);
      expect(linhas.map((i) => ({ id: i.id, tipo: i.tipo, daCasa: i.linha === "ATELIE", titulo: i.titulo, apoio: i.apoio, verbo: i.verbo, endereco: i.leva.tipo === "web" ? i.leva.rota : null }))).toEqual(c.esperado.linhas);
      expect(ficaDoHoje(h)).toEqual(c.esperado.ficam);
    });
  }

  it(`CP-AGO-03: ${caso(3).regra}`, () => {
    const c = caso(3);
    const itens = c.entrada.itens.map((i: { id: string; tipo: TipoDoAgora; linha: string | null; desde?: string; peso?: number }) => item({ ...i, desde: i.desde ? Date.parse(i.desde) : undefined }));
    const ordem = ordemDaTela(itens);
    expect(ordem.map((i) => i.id)).toEqual(c.esperado.ordem);
    expect(porEtapa(ordem).map((s) => [s.etapa, s.itens.length])).toEqual(c.esperado.etapas);
  });

  it(`CP-AGO-04: ${caso(4).regra}`, () => {
    const c = caso(4);
    const a = lerAgenda(decodificarEnvelope(c.entrada.resposta))!;
    const saiu = c.entrada.relogios.map((r: string) => {
      const agora = Date.parse(r);
      const hoje = hojeNaAgenda(a, agora);
      if (!hoje) return { id: null, foraDoDia: true };
      const p = proximo(hoje.itens, agora);
      const baixo = fraseDoResto(resto(hoje.itens, p, agora), hoje.feriado, a.fuso);
      return p ? { id: p.id, quando: quando(p, agora), hora: hora(p.inicio, a.fuso), resto: baixo } : { id: null, resto: baixo };
    });
    expect(saiu).toEqual(c.esperado.proximos);
    expect(dia(Date.parse("2026-11-24T02:30:00Z"), a.fuso)).toBe("2026-11-23");
  });

  it(`CP-AGO-05: ${caso(5).regra}`, () => {
    const c = caso(5);
    expect(c.entrada.links.map(hostDoLink)).toEqual(c.esperado.hosts);
    expect(enderecoSemSegredo(c.entrada.links[0])).toBe(c.esperado.semSegredo);
  });
});
