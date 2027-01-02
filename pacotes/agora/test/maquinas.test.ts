// As outras máquinas da pessoa: só GET nas duas rotas dela, o que não deu para ler nunca vira "nenhuma",
// e notícia velha leva a hora. O formato é o dos testes de contrato da API; os nomes são inventados.
import { describe, expect, it } from "vitest";
import type { Pessoa } from "@novasce/tenancy";
import { lerEsperam, lerMaquinas, LeituraDasMaquinas, linhaDaMaquina, type EsperamLa, type Fonte, type Ler } from "../src";
import { as } from "./cena";

const AGORA = as("14:05");
const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();
const LIA = { id: "p1", linhas: [] } as unknown as Pessoa;
const RUI = { id: "p2", linhas: [] } as unknown as Pessoa;
const ok = (data: unknown) => ({ tipo: "ok", corpo: JSON.stringify({ data, message: "ok" }) });

const maquina = (mais: object = {}) => ({ id: "m1", name: "Mesa da oficina", role: null, sistema: "LINUX", formato: "DESKTOP", papel: "PESSOAL", status: "ATIVA", lastSignalAt: iso(AGORA - MIN), ...mais });
const sessao = (mais: object = {}) => ({ titulo: "Catálogo", restrita: false, estado: "aprovacao", motivo: "licenca", desde: iso(AGORA - 12 * MIN), remoto: false, destaque: true, ...mais });
const dela = (mais: object = {}) => ({ id: "m1", nome: "Mesa da oficina", sede: false, vistoEm: iso(AGORA - MIN), fotoVelha: false, semFotoRecente: false, sessoes: [sessao()], trabalhando: 2, paradas: 0, ...mais });
const esperam = (maquinas: unknown[] = [dela()], lidoEm: unknown = iso(AGORA)) => ({ maquinas, lidoEm });

const fonte = (v: unknown, estado: Fonte<EsperamLa>["estado"] = "ok"): Fonte<EsperamLa> => ({ estado, valor: v === null ? null : lerEsperam(v, AGORA), lidoEm: AGORA });
const linha = (m: object = {}, e: Fonte<EsperamLa> = fonte(esperam()), agora = AGORA) => linhaDaMaquina(lerMaquinas([maquina(m)])![0], e, agora);

function cena() {
  const pedidos: string[] = [];
  const respostas: Record<string, unknown> = { "/os/me/maquinas": ok([maquina()]), "/os/me/esperam-voce": ok(esperam()) };
  let relogio = AGORA;
  const pedir = (async (rota: string) => (pedidos.push(rota), await respostas[rota])) as unknown as Ler;
  return { pedidos, respostas, leitura: new LeituraDasMaquinas(pedir, () => relogio), passar: (ms: number) => (relogio += ms) };
}

describe("a leitura", () => {
  it("pede só as duas rotas da pessoa, uma vez cada, e duas chamadas juntas são uma", async () => {
    const c = cena();
    expect(c.pedidos).toEqual([]);
    await Promise.all([c.leitura.ler(LIA), c.leitura.ler(LIA)]);
    expect(c.pedidos.sort()).toEqual(["/os/me/esperam-voce", "/os/me/maquinas"]);
    expect([c.leitura.ver().maquinas.estado, c.leitura.ver().esperam.estado]).toEqual(["ok", "ok"]);
  });

  it("cada rota tem o seu estado: a queda guarda o que se leu, e o acesso negado apaga", async () => {
    const c = cena();
    await c.leitura.ler(LIA);
    c.respostas["/os/me/maquinas"] = { tipo: "rede" };
    c.respostas["/os/me/esperam-voce"] = { tipo: "sem-acesso" };
    c.passar(5 * MIN);
    await c.leitura.ler(LIA);
    const { maquinas, esperam: e } = c.leitura.ver();
    expect([maquinas.estado, maquinas.valor?.length, maquinas.lidoEm]).toEqual(["rede", 1, AGORA]);
    expect([e.estado, e.valor]).toEqual(["sem-acesso", null]);
  });

  it("resposta torta é erro, nunca lista vazia", async () => {
    for (const torta of [{}, null, [maquina(), { id: "m2" }], "nada"]) {
      const c = cena();
      c.respostas["/os/me/maquinas"] = ok(torta);
      await c.leitura.ler(LIA);
      expect([c.leitura.ver().maquinas.estado, c.leitura.ver().maquinas.valor]).toEqual(["erro", null]);
    }
    expect(lerEsperam(esperam([dela({ sessoes: null })]), AGORA)).toBeNull();
    expect(lerEsperam(esperam([dela({ trabalhando: undefined })]), AGORA)).toBeNull();
    expect(lerEsperam({ lidoEm: iso(AGORA) }, AGORA)).toBeNull();
  });

  it("outra pessoa não herda nada, e a volta atrasada da primeira não entra", async () => {
    const c = cena();
    let soltar = (_: unknown) => {};
    c.respostas["/os/me/maquinas"] = new Promise((f) => (soltar = f));
    const daLia = c.leitura.ler(LIA);
    c.respostas["/os/me/maquinas"] = ok([]);
    await c.leitura.ler(RUI);
    soltar(ok([maquina()]));
    await daLia;
    expect(c.leitura.ver().maquinas.valor).toEqual([]);
    c.leitura.limpar();
    expect(c.leitura.ver().maquinas).toEqual({ estado: "carregando", valor: null, lidoEm: null });
  });
});

describe("a linha de cada máquina", () => {
  it("com notícia fresca diz agora, e conta quem espera e quem trabalha", () => {
    const l = linha();
    expect([l.noticia, l.fresca, l.resumo]).toEqual(["Deu notícia agora", true, "1 sessão espera você, 2 trabalhando."]);
    expect(l.sessoes).toEqual([{ titulo: "Catálogo", quer: "licenca", desde: AGORA - 12 * MIN }]);
  });

  it("a mesma leitura envelhece na tela: passados três minutos, diz a hora", () => {
    const l = linha({}, fonte(esperam()), AGORA + 4 * MIN);
    expect([l.noticia, l.fresca, l.resumo]).toEqual(["Última notícia às 14h04", false, "1 sessão espera você, 2 trabalhando, pela lista que chegou às 14h04."]);
  });

  it("notícia de outro dia leva o dia, e a lista velha diz quando parou", () => {
    const ontem = AGORA - 26 * 60 * MIN;
    const l = linha({ lastSignalAt: iso(ontem) }, fonte(esperam([dela({ vistoEm: iso(ontem), semFotoRecente: true, sessoes: [], trabalhando: 0 })])));
    expect([l.noticia, l.resumo]).toEqual(["Última notícia em 19/11 às 12h05", "A lista de sessões dela parou de chegar. A última veio em 19/11 às 12h05."]);
  });

  it("o sinal de vida não empresta a hora dele à lista", () => {
    const l = linha({}, fonte(esperam([dela({ vistoEm: iso(AGORA - 20 * MIN), fotoVelha: true })])));
    expect([l.noticia, l.resumo]).toEqual(["Deu notícia agora", "1 sessão espera você, 2 trabalhando, pela lista que chegou às 13h45."]);
  });

  it("nenhuma só se diz com uma lista recente na mão", () => {
    expect(linha({}, fonte(esperam([dela({ sessoes: [], trabalhando: 0 })]))).resumo).toBe("Nenhuma sessão espera você.");
    const resumos = [
      linha({}, fonte(esperam([]))),
      linha({}, fonte(esperam([dela({ vistoEm: null, semFotoRecente: true, sessoes: [], trabalhando: 0 })]))),
      linha({}, fonte(null, "carregando")),
      linha({}, fonte(null, "rede")),
      linha({}, fonte(null, "erro")),
      linha({}, fonte(null, "sem-acesso")),
      ...["PERDIDA", "ESPERANDO_DEVOLUCAO", "A_CONFIRMAR"].map((status) => linha({ status })),
    ].map((l) => l.resumo);
    expect(resumos).toEqual([
      "O Tenancy não mostra as sessões dela para você.",
      "Ainda não mandou a lista de sessões.",
      "Lendo as sessões dela…",
      "Não deu para ler as sessões dela.",
      "Não deu para ler as sessões dela.",
      "As sessões dela não estão liberadas para a sua conta.",
      "Marcada como perdida no Tenancy.",
      "Espera a devolução.",
      "Espera a confirmação de quem cuida das máquinas.",
    ]);
  });

  it("com o relógio daqui torto, vale o do Tenancy; sem ele ou sem conexão, nunca diz agora", () => {
    const adiantado = AGORA + 90 * MIN;
    const certo: Fonte<EsperamLa> = { estado: "ok", valor: lerEsperam(esperam(), adiantado), lidoEm: adiantado };
    expect(linha({}, certo, adiantado).noticia).toBe("Deu notícia agora");
    expect(linha({}, fonte(esperam([dela()], null))).noticia).toBe("Última notícia às 14h04");
    expect(linha({}, fonte(esperam(), "rede")).noticia).toBe("Última notícia às 14h04");
    expect(linha({ lastSignalAt: null }, fonte(null, "rede")).noticia).toBe("Ainda não deu notícia");
  });

  it("a restrita não mostra nome, e o motivo que não se conhece cai no estado", () => {
    const sessoes = [sessao({ titulo: "segredo", restrita: true }), sessao({ titulo: null, estado: "pergunta", motivo: "novo" }), sessao({ estado: "parada", motivo: null, desde: null }), sessao({ estado: "parada", motivo: "caiu" })];
    const l = linha({}, fonte(esperam([dela({ sessoes, trabalhando: 0 })])));
    expect(l.sessoes.map((s) => [s.titulo, s.quer])).toEqual([["Uma sessão restrita", "licenca"], ["Sessão sem nome", "pergunta"], ["Catálogo", "parada"], ["Catálogo", "caiu"]]);
    expect(l.resumo).toBe("3 sessões esperam você, 1 parada.");
  });
});
