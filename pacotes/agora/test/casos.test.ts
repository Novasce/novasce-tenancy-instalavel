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
  aVista,
  doMeu,
  lerMeus,
  paraFazendo,
  paraFeito,
  podeComecar,
  item,
  cartoesDoTenancy,
  chaveDe,
  itensDoTenancy,
  LeituraDoAgora,
  Respostas,
  type Opcao,
  type TipoDoAgora,
} from "../src";
import { decodificarEnvelope, type Metodo, type Pessoa, type Resultado } from "@novasce/tenancy";
import { idsEsperados, lerCasos } from "./ler-casos";

const casos = new Map(lerCasos(import.meta.glob("../../../casos-de-prova/agora/*.json", { eager: true, import: "default" }), "CP-AGO-").map((c) => [c.id, c]));
const caso = (n: number) => casos.get(`CP-AGO-0${n}`)!;

describe("CP-AGO", () => {
  it("todos os casos estão aqui", () => expect([...casos.keys()]).toEqual(idsEsperados("CP-AGO-", 9)));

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

  it(`CP-AGO-06: ${caso(6).regra}`, async () => {
    const c = caso(6);
    const l = new LeituraDoAgora(async (rota): Promise<Resultado> => {
      const corpo = c.entrada.respostas[rota.split("?")[0]];
      return corpo ? { tipo: "ok", status: 200, corpo } : { tipo: "http", status: 404, mensagem: "" };
    });
    const eu: Pessoa = { nome: "Lia Pereira", email: "lia@exemplo.invalid", ...c.entrada.eu };
    await l.ler(eu);
    const itens = itensDoTenancy(l.ver(), eu).filter((i) => i.tipo !== "review");
    expect(itens.map((i) => ({ id: i.id, titulo: i.titulo, apoio: i.apoio, respostas: i.respostas.map((r) => r.rotulo), rota: i.leva.tipo === "web" ? i.leva.rota : null }))).toEqual(c.esperado.itens);
    expect(cartoesDoTenancy(l.ver(), eu).map((i) => ({ id: i.id, respostas: i.respostas.map((r) => r.rotulo) }))).toEqual(c.esperado.cartoes);
    expect(JSON.stringify(itens)).not.toContain("Texto que não aparece");
    const rotas: string[] = [];
    const semResponder = new LeituraDoAgora(
      async (rota): Promise<Resultado> => {
        rotas.push(rota.split("?")[0]);
        const corpo = c.entrada.respostas[rota.split("?")[0]];
        return corpo ? { tipo: "ok", status: 200, corpo } : { tipo: "http", status: 404, mensagem: "" };
      },
      undefined,
      false,
    );
    await semResponder.ler(eu);
    const { naoLe, comResposta } = c.esperado.desligado;
    expect([rotas.length > 0, rotas.filter((r) => naoLe.some((x: string) => r.startsWith(x)))]).toEqual([true, []]);
    expect([...itensDoTenancy(semResponder.ver(), eu), ...cartoesDoTenancy(semResponder.ver(), eu)].filter((i) => i.respostas.length)).toEqual(comResposta);
  });

  it(`CP-AGO-07: ${caso(7).regra}`, async () => {
    const c = caso(7);
    const ok = (data: unknown): Resultado => ({ tipo: "ok", status: 200, corpo: JSON.stringify({ data, message: "ok" }) });
    const opcoes: Record<string, Opcao> = {
      folga: { rotulo: "Aprovar", oque: "Folga de Rui Prado", vai: "Aprova", feito: "A folga de Rui Prado foi aprovada.", resposta: { tipo: "folga", id: "f1", aprovar: true, de: "2027-01-07", ate: "2027-01-08" } },
      enquete: { rotulo: "Na sede", oque: "Onde vai ser?", vai: "Responde “Na sede”", feito: "Enquete respondida: Na sede.", resposta: { tipo: "enquete", id: "e1", pergunta: "q1", opcao: "o1", rotulo: "Na sede" } },
      aceite: { rotulo: "Aceitar", oque: "Página de contato", vai: "Aceita", feito: "Entrega aceita: Página de contato.", resposta: { tipo: "aceite", id: "a", enviadaEm: "2027-01-05T10:00:00.000Z" } },
    };
    const como = (tipo: string, e: string): Resultado => {
      if (e === "rede") return { tipo: "rede", detalhe: "x" };
      if (tipo === "folga") return ok({ ausencia: { status: e, startsOn: "2027-01-07T00:00:00.000Z", endsOn: "2027-01-08T00:00:00.000Z" }, podeDecidir: e === "PENDENTE" });
      if (tipo === "enquete") {
        const minha = /^o\d$/.test(e) ? { answers: { q1: e } } : null;
        return ok({ canAnswer: e !== "fechada", myAnswer: minha, config: { questions: [{ id: "q1", kind: "single", title: "Onde vai ser?", options: [{ id: "o1", label: "Na sede" }, { id: "o2", label: "Na praia" }] }], context: [] } });
      }
      const nova = e === "outra entrega";
      return ok({ id: "a", kind: "TAREFA", status: nova ? "REVIEW" : e, archived: false, sourceKey: null, reviewSentAt: nova ? "2027-01-05T11:30:00.000Z" : "2027-01-05T10:00:00.000Z" });
    };
    await conferirCenas(c, opcoes, como);
  });

  it(`CP-AGO-08: ${caso(8).regra}`, () => {
    const c = caso(8);
    const { eu } = c.entrada;
    const meus = lerMeus(c.entrada.cartoes, eu.id)!;
    const o = { casa: null, vistoEm: null, semConexao: false, agora: Date.parse(c.relogio!) };
    expect(meus.map((x) => ({ id: x.id, apoio: doMeu(x, o).apoio, comeca: podeComecar(x, eu), paraFazendo: !!paraFazendo(x, eu), paraFeito: !!paraFeito(x, eu) }))).toEqual(c.esperado.cartoes);
    expect(aVista(meus, new Set(c.entrada.comSessao)).map((x) => x.id)).toEqual(c.esperado.aVista);
    expect(lerMeus({ nao: "lista" }, eu.id)).toBeNull();
  });

  it(`CP-AGO-09: ${caso(9).regra}`, async () => {
    const opcoes: Record<string, Opcao> = {
      comecar: { rotulo: "Levar para Fazendo", oque: "Foto da vitrine", vai: "O cartão vai para Fazendo", feito: "Foi para Fazendo: Foto da vitrine.", resposta: { tipo: "comecar", id: "a" } },
      feito: { rotulo: "Levar para Feito", oque: "Foto da vitrine", vai: "O cartão vai para Feito", feito: "Foi para Feito: Foto da vitrine. O time já vê na web.", resposta: { tipo: "feito", id: "a" } },
    };
    await conferirCenas(caso(9), opcoes, (_, e) => {
      if (e === "rede") return { tipo: "rede", detalhe: "x" };
      const data = { id: "a", kind: "TAREFA", status: /^[A-Z]+$/.test(e) ? e : "BACKLOG", archived: e === "arquivado", sourceKey: e === "de fatura" ? "invoice_overdue:1" : null };
      return { tipo: "ok", status: 200, corpo: JSON.stringify({ data, message: "ok" }) };
    });
  });
});

/** Cada cena de responder: o toque, a espera, a leitura, a gravação e o que a pessoa vê. */
async function conferirCenas(c: ReturnType<typeof caso>, opcoes: Record<string, Opcao>, como: (tipo: string, estado: string) => Resultado) {
  const saiu = [];
  for (const cena of c.entrada.cenas) {
    const gravacoes: [Metodo, string][] = [];
    const avisos: string[] = [];
    const sairam: string[] = [];
    let marcado: { f: () => void; ms: number } | null = null;
    const r = new Respostas(
      async (metodo, rota) => {
        if (metodo === "GET") return como(cena.resposta, gravacoes.length ? cena.depois : cena.antes);
        gravacoes.push([metodo, rota]);
        if (cena.aoGravar === "rede") return { tipo: "rede", detalhe: "x" };
        if (cena.aoGravar === 403) return { tipo: "sem-acesso" };
        return cena.aoGravar === 200 ? { tipo: "ok", status: 200, corpo: "{}" } : { tipo: "http", status: cena.aoGravar, mensagem: "Recusado pelo Tenancy" };
      },
      (f, ms) => ((marcado = { f, ms }), () => (marcado = null)),
      (t) => avisos.push(t),
      (chave, respondida) => respondida && sairam.push(chave),
    );
    const chave = chaveDe(opcoes[cena.resposta].resposta);
    const assentar = async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
    };
    r.responder(opcoes[cena.resposta]);
    expect([marcado!.ms, r.ver().get(chave)?.fase, gravacoes.length]).toEqual([c.entrada.esperaMs, "espera", 0]);
    if (cena.desfazAntes) r.desfazer(chave);
    (marcado as { f: () => void } | null)?.f();
    await assentar();
    const [fase, aviso] = [r.ver().get(chave)?.fase ?? null, avisos.at(-1) ?? null];
    let aoLerDeNovo: string | null = null;
    if (fase === "duvida") {
      await r.lerDeNovo(chave);
      aoLerDeNovo = avisos.at(-1)!;
    }
    saiu.push({ gravacoes: gravacoes.length, fase, aviso, aoLerDeNovo, saiDaLista: sairam.length > 0 });
  }
  expect(saiu).toEqual(c.esperado.cenas);
}
