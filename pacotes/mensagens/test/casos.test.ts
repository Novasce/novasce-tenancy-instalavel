// Os casos CP-MSG.
import { describe, expect, it } from "vitest";
import { decodificarEnvelope } from "@novasce/tenancy";
import { agrupar, esperaVoce, Guarda, juntar, juntarPassado, lerConversas, lerMensagem, motivoDo403, porQueSoLe, total, trechos, verRespostas, type Mensagem, type Pagina } from "../src";
import { idsEsperados, lerCasos } from "./ler-casos";
import { cena, discoNaMemoria, REDE, RUI, T } from "./servidor";

const casos = new Map(lerCasos(import.meta.glob("../../../casos-de-prova/mensagens/*.json", { eager: true, import: "default" }), "CP-MSG-").map((c) => [c.id, c]));
const caso = (n: number) => casos.get(`CP-MSG-0${n}`)!;
const titulo = (n: number) => `CP-MSG-0${n}: ${caso(n).regra}`;
const falsa = ([id, min, texto]: [string, number, string?]): Mensagem => lerMensagem({ id, em: T(min), kind: "GENTE", autor: RUI, texto: texto ?? `Texto ${id}` })!;

describe("CP-MSG", () => {
  it("todos os casos estão aqui", () => expect([...casos.keys()]).toEqual(idsEsperados("CP-MSG-", 8)));

  it(titulo(1), () => {
    const { entrada: e, esperado } = caso(1);
    const l = lerConversas(decodificarEnvelope(e.resposta))!;
    const ids = (f?: { busca: string; soNaoLidas: boolean }) => agrupar(l, f).map((g) => [g.titulo, g.conversas.map((c) => c.id)]);
    expect({
      grupos: ids(), esperam: l.map(esperaVoce), total: total(l), soLe: l.map(porQueSoLe),
      naoLidas: ids({ busca: "", soNaoLidas: true }).flatMap((g) => g[1]), daBusca: ids({ busca: e.busca, soNaoLidas: false }).flatMap((g) => g[1]),
    }).toEqual(esperado);
  });

  it(titulo(2), () => {
    const { entrada: e, esperado } = caso(2);
    const l: Mensagem[] = e.mensagens.map(lerMensagem);
    const so = <V>(f: (m: Mensagem) => V | null) => Object.fromEntries(l.flatMap((m) => (f(m) === null ? [] : [[m.id, f(m)]])));
    expect({
      quem: l.map((m) => m.quem), textos: l.map((m) => m.texto), apagadas: l.map((m) => m.apagada), editadas: l.filter((m) => m.editada).map((m) => m.id),
      citadas: so((m) => m.cita && [m.cita.quem, m.cita.texto]), encaminhadas: so((m) => m.encaminhada && [m.encaminhada.de, m.encaminhada.quem, m.encaminhada.texto]),
      anexos: so((m) => (m.anexos.length ? m.anexos.map((a) => [a.nome, a.tamanho]) : null)), respostas: so((m) => (m.respostas ? verRespostas(m.respostas) : null)),
    }).toEqual(esperado);
    expect(JSON.stringify(l)).not.toMatch(/não pode aparecer|segredo/);
  });

  it(titulo(3), () => {
    const { entrada: e, esperado } = caso(3);
    expect(e.textos.map((t: string) => trechos(t).map((x) => (x.tipo === "texto" ? x.texto : { [x.tipo]: x.texto })))).toEqual(esperado.trechos);
  });

  const quatro = caso(4);
  quatro.entrada.cenas.forEach((x: { nome: string; aoGravar: number | "rede"; gravou: boolean }, n: number) => {
    it(`CP-MSG-04: ${x.nome}`, async () => {
      const f = quatro.esperado.cenas[n];
      const c = await cena();
      c.servidor.por("c", RUI, "Bom dia", 60_000);
      await c.abrir();
      c.m.rascunhar(quatro.entrada.texto);
      c.trocas["POST /conversas/c/mensagens"] = (_p, servir) => {
        const certa = x.gravou ? servir() : null;
        if (x.aoGravar === "rede") return REDE;
        return x.aoGravar === 201 ? certa! : { status: x.aoGravar, corpo: JSON.stringify(x.aoGravar === 409 ? { message: "Conversa arquivada: ninguém escreve." } : {}) };
      };
      await c.m.enviar();
      const logo = c.m.caixa("c");
      expect([c.corpos("/mensagens").length, logo.duvida, logo.aviso?.texto ?? null]).toEqual([f.gravacoes, f.duvida, f.aviso]);
      // Enquanto há dúvida, clicar não manda nada.
      if (f.duvida) await c.m.enviar();
      await c.m.ler();
      const lida = c.m.caixa("c");
      expect([lida.duvida, lida.aviso?.texto ?? null, lida.texto, c.corpos("/mensagens").length]).toEqual([false, f.aoLer, f.caixa, f.gravacoes]);
      expect(c.textos()).toEqual(x.gravou ? ["Bom dia", quatro.entrada.texto] : ["Bom dia"]);
      if (x.gravou) return;
      // Mandar de novo o mesmo texto leva a mesma chave.
      delete c.trocas["POST /conversas/c/mensagens"];
      await c.m.enviar();
      const chaves = c.corpos("/mensagens").map((b) => b.clientKey);
      expect([chaves.length, new Set(chaves).size, c.m.caixa("c").texto]).toEqual([2, 1, ""]);
    });
  });

  const cinco = caso(5);
  cinco.entrada.cenas.forEach((x: { nome: string; vista: boolean; lidoAte: string | null }, n: number) => {
    it(`CP-MSG-05: ${x.nome}`, async () => {
      const c = await cena();
      for (const em of cinco.entrada.mensagens) c.servidor.por("c", RUI, "Oi", 0, { em });
      if (x.lidoAte) c.servidor.lidas.c = x.lidoAte;
      await c.abrir();
      await c.m.vista(x.vista);
      await c.m.ler();
      await c.m.lerLista();
      expect(c.corpos("/lido").map((b) => b.ate)).toEqual(cinco.esperado.ate[n]);
    });
  });

  it(titulo(6), () => {
    const { entrada: e, esperado } = caso(6);
    const saida = e.cenas.map((x: any) => {
      const antes: Pagina = { mensagens: x.antes.map(falsa), anteriores: x.anteriores };
      const p = x.passado ? juntarPassado(antes, { mensagens: x.passado.map(falsa), anteriores: x.temMais }) : juntar(antes, { mensagens: x.nova.map(falsa), anteriores: x.temMais });
      return { ids: p.mensagens.map((m) => m.id), textos: p.mensagens.map((m) => m.texto), anteriores: p.anteriores };
    });
    expect(saida).toEqual(esperado.cenas);
  });

  it(titulo(7), async () => {
    const { entrada: e, esperado } = caso(7);
    const disco = discoNaMemoria(e.linhas);
    const g = new Guarda(disco, () => 9, async () => {});
    for (const pessoa of ["p-lia", "p-rui"]) expect(Object.fromEntries([...(await g.de(pessoa))].map(([k, r]) => [k, [r.texto, r.duvida]]))).toEqual(esperado[pessoa]);
    g.por("p-lia", "c", { texto: "meu rascunho novo", cita: null, envio: null, duvida: false });
    await g.despejar();
    expect(disco.linhas).toHaveLength(esperado.linhasDepois);
    expect(disco.linhas.slice(0, 2)).toEqual(e.linhas.slice(4));
  });

  it(titulo(8), () => expect(caso(8).entrada.codigos.map(motivoDo403)).toEqual(caso(8).esperado.motivos));
});
