// A leitura com um servidor falso: papéis, linhas, falhas e o que nunca sai do computador.
import { describe, expect, it } from "vitest";
import { Conta, TODAS, type Pedido, type Pessoa, type Resposta } from "@novasce/tenancy";
import { cartoesDoTenancy, desatualizado, estadoDaLista, itensDoTenancy, leituraInteira, LeituraDoAgora, lerSemana, reais, veDinheiro, aceitaEntregas } from "../src";
import { linhas } from "./cena";

const AGORA = Date.parse("2026-11-20T08:10:00-03:00");
const base = "https://tenancy.exemplo.invalid/api/v1";
const b64 = (o: unknown) => btoaDe(JSON.stringify(o));
function btoaDe(s: string): string {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let saida = "";
  for (let i = 0; i < s.length; i += 3) {
    const n = (s.charCodeAt(i) << 16) | ((s.charCodeAt(i + 1) || 0) << 8) | (s.charCodeAt(i + 2) || 0);
    saida += abc[n >> 18] + abc[(n >> 12) & 63] + (i + 1 < s.length ? abc[(n >> 6) & 63] : "") + (i + 2 < s.length ? abc[n & 63] : "");
  }
  return saida;
}
const token = `${b64({ alg: "none" })}.${b64({ sub: "p1", exp: AGORA / 1000 + 3600 })}.x`;
const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data, message: "ok" }) });

const cartao = (id: string, mais: object = {}) => ({ id, title: `Peça ${id}`, kind: "TAREFA", status: "REVIEW", archived: false, assignee: { id: "p2", name: "Rui" }, product: { line: { slug: "LOJA" } }, ...mais });
const RESPOSTAS: Record<string, unknown> = {
  "/hoje/fecho": { dia: "2026-11-20", fechadoEm: null, itens: [{ id: "dinheiro", titulo: "A fila da semana", texto: "fica: 2 vencem hoje" }] },
  "/agenda/compromissos": { fuso: "America/Maceio", google: { estado: "sem" }, dias: [{ dia: "2026-11-20", feriado: null, itens: [] }] },
  "/tasks": [cartao("a"), cartao("b"), cartao("c", { product: null }), cartao("t", { kind: "TICKET" }), cartao("z", { status: "FEITO" })],
  "/tasks/review/blocos": {
    devolvidos: [
      { task: cartao("d", { status: "FAZENDO", assignee: { id: "p1", name: "Lia" } }), quando: "2026-11-19T12:00:00Z", quem: { id: "p3", name: "Ana" }, orientacao: "Troque\n a foto" },
      { task: cartao("e", { status: "FAZENDO" }), quando: "2026-11-19T12:00:00Z", quem: null, orientacao: null },
    ],
    aceitas: [], aceitas7d: 0,
  },
  "/finance/semanas": { caixa: { semPontoZero: false }, semanas: [{ inicio: "2026-11-16T00:00:00.000Z", fim: "2026-11-22T00:00:00.000Z", entra: 420000, sai: 187050, saldoFim: 1532910, itens: [{ vencido: true }, { vencido: false }] }] },
};

function cena(eu: object = {}, trocas: Record<string, () => Resposta | Promise<Resposta>> = {}) {
  const pedidos: Pedido[] = [];
  let relogio = AGORA;
  const responder = { ...trocas };
  const conta = new Conta(
    {
      baseDaApi: base,
      http: {
        pedir: async (p) => {
          pedidos.push(p);
          const rota = p.url.slice(base.length).split("?")[0];
          if (rota === "/auth/me") return ok({ id: "p1", name: "Lia Pereira", email: "lia@exemplo.invalid", casaAccess: true, linhas: linhas.map((l) => ({ ...l, papel: l.papel })), ...eu });
          if (responder[rota]) return responder[rota]();
          return rota in RESPOSTAS ? ok(RESPOSTAS[rota]) : { status: 404, corpo: "{}" };
        },
      },
      cofre: { ler: async () => token, gravar: async () => {}, apagar: async () => {} },
    },
    () => relogio,
  );
  const leitura = new LeituraDoAgora((rota, linha) => conta.pedir("GET", rota, undefined, linha), () => relogio);
  const rotas = () => pedidos.map((p) => p.url.slice(base.length)).filter((r) => r !== "/auth/me");
  return { conta, leitura, pedidos, rotas, responder, passar: (ms: number) => (relogio += ms), eu: () => conta.ver().eu as Pessoa };
}

async function lida(...a: Parameters<typeof cena>) {
  const c = cena(...a);
  await c.conta.abrir();
  await c.leitura.ler(c.eu());
  return c;
}

describe("a leitura do Agora", () => {
  it("lê as oito fontes só com GET, e a Review de todas as linhas mesmo com uma escolhida", async () => {
    const c = cena();
    await c.conta.abrir();
    c.conta.escolher("LOJA");
    await c.leitura.ler(c.eu());
    expect(new Set(c.pedidos.map((p) => p.metodo))).toEqual(new Set(["GET"]));
    expect(c.rotas().sort()).toEqual(["/absences/pending", "/agenda/compromissos", "/finance/semanas?weeks=4", "/hoje/fecho", "/tasks/review/blocos", "/tasks?assigneeId=p1&kindNot=TICKET&page=1&pageSize=50&origem=1&status=BACKLOG%2CFAZENDO&sort=prazo&dir=asc", "/tasks?status=REVIEW&kindNot=TICKET&origem=1", "/team-polls"]);
    expect(c.pedidos.filter((p) => "X-Linha" in p.cabecalhos).map((p) => [p.url.slice(base.length).split("?")[0], p.cabecalhos["X-Linha"]])).toEqual([
      ["/tasks", TODAS],
      ["/tasks/review/blocos", TODAS],
      ["/tasks", TODAS],
    ]);
    expect(c.conta.ver().escolha).toBe("LOJA");
  });

  it("o que veio vira linha: o dia, a Review por linha e só o que voltou para a pessoa", async () => {
    const c = await lida();
    const itens = itensDoTenancy(c.leitura.ver(), c.eu());
    expect(itens.map((i) => [i.id, i.linha, i.titulo, i.apoio, i.verbo])).toEqual([
      ["hoje-dinheiro", "ATELIE", "A fila da semana", "2 vencem hoje.", "Abrir a Semana"],
      ["review-LOJA", "LOJA", "2 entregas para aceitar", "Na Review: Peça a, Peça b", "Ver as 2"],
      ["review-ATELIE", "ATELIE", "1 entrega para aceitar", "Na Review: Peça c", "Ver a entrega"],
      ["voltou-d", "LOJA", "Voltou da Review: Peça d", "Ana: Troque a foto", "Abrir o cartão"],
    ]);
    expect(itens.every((i) => i.vistoEm === AGORA && !i.esperaConexao)).toBe(true);
    expect(desatualizado(c.leitura.ver())).toBeNull();
    // As mesmas leituras, um cartão por linha.
    expect(cartoesDoTenancy(c.leitura.ver(), c.eu()).map((i) => [i.id, i.linha, i.titulo, i.leva])).toEqual([
      ["voltou-d", "LOJA", "Voltou da Review: Peça d", { tipo: "web", rota: "/tarefas/d" }],
      ["entrega-a", "LOJA", "Peça a", { tipo: "web", rota: "/tarefas/a" }],
      ["entrega-b", "LOJA", "Peça b", { tipo: "web", rota: "/tarefas/b" }],
      ["entrega-c", "ATELIE", "Peça c", { tipo: "web", rota: "/tarefas/c" }],
    ]);
  });

  it("sem o papel, o pedido do dinheiro e o da Review nem saem", async () => {
    const c = await lida({ linhas: linhas.map((l) => ({ ...l, papel: "DEV" })) });
    expect(c.rotas().sort()).toEqual(["/absences/pending", "/agenda/compromissos", "/hoje/fecho", "/tasks/review/blocos", "/tasks?assigneeId=p1&kindNot=TICKET&page=1&pageSize=50&origem=1&status=BACKLOG%2CFAZENDO&sort=prazo&dir=asc", "/team-polls"]);
    expect([c.leitura.ver().semana.estado, c.leitura.ver().entregas.estado]).toEqual(["nao-pede", "nao-pede"]);
  });

  it("quem vê dinheiro: ADMIN ou FINANCEIRO na Casa, com acesso à Casa", () => {
    const eu = (papel: string, casaAccess = true) => ({ id: "x", casaAccess, linhas: [{ ...linhas[0], papel }, { ...linhas[1], papel: "ADMIN" }] });
    expect(["ADMIN", "FINANCEIRO", "SOCIO", "DEV", "NOVO"].map((p) => veDinheiro(eu(p)))).toEqual([true, true, false, false, false]);
    expect(veDinheiro(eu("ADMIN", false))).toBe(false);
  });

  it("quem aceita entregas: a API diz; sem ela, ADMIN em alguma linha", () => {
    const eu = (papel: string, fechaEmFeito?: string) => ({ id: "x", casaAccess: true, linhas: [{ ...linhas[1], papel }], fechaEmFeito });
    expect([aceitaEntregas(eu("DEV", "todas")), aceitaEntregas(eu("ADMIN", "nenhuma")), aceitaEntregas(eu("ADMIN")), aceitaEntregas(eu("DEV"))]).toEqual([true, false, true, false]);
  });

  it("a fechaEmFeito do /auth/me chega à pessoa", async () => {
    const c = await lida({ fechaEmFeito: "nenhuma" });
    expect(c.leitura.ver().entregas.estado).toBe("nao-pede");
  });

  it("sem rede, o que foi lido fica, com a hora, e nada se perde", async () => {
    const c = await lida();
    for (const r of Object.keys(RESPOSTAS)) c.responder[r] = () => ({ falhaDeRede: "caiu" });
    c.passar(600_000);
    await c.leitura.ler(c.eu());
    const l = c.leitura.ver();
    expect(itensDoTenancy(l, c.eu())).toHaveLength(4);
    expect(itensDoTenancy(l, c.eu()).every((i) => i.esperaConexao)).toBe(true);
    expect([l.semana.valor?.entra, desatualizado(l)]).toEqual([420000, { motivo: "rede", desde: AGORA }]);
  });

  it("nunca diz que nada espera quando uma leitura falhou", async () => {
    const vazio = { "/hoje/fecho": () => ok({ dia: "2026-11-20", itens: [] }), "/tasks": () => ok([]), "/tasks/review/blocos": () => ok({ devolvidos: [] }) };
    const estado = async (t: Record<string, () => Resposta>) => {
      const c = await lida({}, { ...vazio, ...t });
      return estadoDaLista(c.leitura.ver(), itensDoTenancy(c.leitura.ver(), c.eu()).length);
    };
    expect(await estado({})).toBe("vazio");
    expect(await estado({ "/tasks": () => ({ falhaDeRede: "caiu" }) })).toBe("sem-rede");
    expect(await estado({ "/hoje/fecho": () => ({ status: 500, corpo: "x" }) })).toBe("erro");
    expect(await estado({ "/tasks": () => ok({ nao: "lista" }) })).toBe("erro");
    expect(await estado({ "/hoje/fecho": () => ({ status: 403, corpo: "{}" }) })).toBe("sem-permissao");
    // A folga e a enquete também são da lista; sem acesso a elas, não há o que esperar delas.
    for (const r of ["/absences/pending", "/team-polls"]) {
      expect(await estado({ [r]: () => ({ falhaDeRede: "caiu" }) })).toBe("sem-rede");
      expect(await estado({ [r]: () => ok({ nao: "lista" }) })).toBe("erro");
      expect(await estado({ [r]: () => ({ status: 403, corpo: "{}" }) })).toBe("vazio");
    }
    // A agenda ou o dinheiro fora do ar não escondem que nada espera.
    expect(await estado({ "/agenda/compromissos": () => ({ status: 500, corpo: "" }) })).toBe("vazio");
    expect(estadoDaLista(cena().leitura.ver(), 0)).toBe("carregando");
  });

  it("perdeu o papel: o que estava na tela sai", async () => {
    const c = await lida();
    c.responder["/finance/semanas"] = () => ({ status: 403, corpo: "{}" });
    await c.leitura.ler(c.eu());
    expect(c.leitura.ver().semana).toEqual({ estado: "sem-acesso", valor: null, lidoEm: null });
  });

  it("sem acesso às folgas, a rede que cai depois não faz a leitura parecer pela metade", async () => {
    const c = await lida({}, { "/absences/pending": () => ({ status: 403, corpo: "{}" }) });
    expect(leituraInteira(c.leitura.ver())).toBe(true);
    for (const r of [...Object.keys(RESPOSTAS), "/absences/pending", "/team-polls"]) c.responder[r] = () => ({ falhaDeRede: "caiu" });
    await c.leitura.ler(c.eu());
    expect([leituraInteira(c.leitura.ver()), c.leitura.ver().folgas.estado]).toEqual([true, "sem-acesso"]);
    expect(estadoDaLista(c.leitura.ver(), 0)).toBe("sem-rede");
  });

  it("saiu da conta no meio da leitura: a resposta atrasada não volta para a tela", async () => {
    let soltar = (_: Resposta) => {};
    const c = cena({}, { "/finance/semanas": () => new Promise<Resposta>((f) => (soltar = f)) });
    await c.conta.abrir();
    const lendo = c.leitura.ler(c.eu());
    await Promise.resolve();
    c.leitura.limpar();
    soltar(ok(RESPOSTAS["/finance/semanas"]));
    await lendo;
    expect(Object.values(c.leitura.ver()).every((f) => f.valor === null)).toBe(true);
  });

  it("outra pessoa começa do zero, e duas leituras juntas são uma", async () => {
    const c = await lida();
    const n = c.pedidos.length;
    await Promise.all([c.leitura.ler(c.eu()), c.leitura.ler(c.eu())]);
    expect(c.pedidos.length - n).toBe(8);
    const outra = c.leitura.ler({ ...c.eu(), id: "p9" });
    expect(c.leitura.ver().hoje.valor).toBeNull();
    await outra;
  });

  it("dinheiro sem valor é erro, nunca zero", () => {
    const boa = RESPOSTAS["/finance/semanas"] as { semanas: object[] };
    expect(lerSemana(boa)).toEqual({ periodo: "16/11 a 22/11", entra: 420000, sai: 187050, saldoFim: 1532910, vencidos: 1, semPontoZero: false });
    for (const torto of [{}, { semanas: [] }, { semanas: [{ ...boa.semanas[0], sai: null }] }, { semanas: [{ ...boa.semanas[0], entra: "10" }] }]) expect(lerSemana(torto)).toBeNull();
    expect([reais(123456), reais(-1000), reais(0)]).toEqual(["R$ 1.234,56", "-R$ 10,00", "R$ 0,00"]);
  });

  it("o que foi respondido sai na hora, e a leitura que já estava no caminho não o traz de volta", async () => {
    const pedido = (id: string) => ({ id, kind: "FOLGA", status: "PENDENTE", startsOn: "2026-12-07T00:00:00.000Z", endsOn: "2026-12-07T00:00:00.000Z", days: 1, person: { name: "Rui Prado" } });
    const c = await lida({}, { "/absences/pending": () => ok([pedido("f1"), pedido("f2")]) });
    const folgas = () => c.leitura.ver().folgas.valor!.map((f) => f.id);
    expect(folgas()).toEqual(["f1", "f2"]);
    let soltar = (_: Resposta) => {};
    c.responder["/absences/pending"] = () => new Promise<Resposta>((f) => (soltar = f));
    const lendo = c.leitura.ler(c.eu());
    for (let i = 0; i < 10; i++) await Promise.resolve();
    c.leitura.respondeu("folga:f1");
    expect(folgas()).toEqual(["f2"]);
    soltar(ok([pedido("f1"), pedido("f2")]));
    await lendo;
    expect(folgas()).toEqual(["f2"]);
    // A leitura seguinte é a verdade: se o pedido voltou a esperar, ele volta.
    c.responder["/absences/pending"] = () => ok([pedido("f1")]);
    await c.leitura.ler(c.eu());
    expect(folgas()).toEqual(["f1"]);
  });

  it("com o responder desligado, a folga e a enquete nem são pedidas, e nenhuma entrega se aceita daqui", async () => {
    const entrega = { id: "a", title: "Página de contato", kind: "TAREFA", status: "REVIEW", archived: false, sourceKey: null, product: { line: { slug: linhas[0].slug } } };
    const pedido = { id: "f1", kind: "FOLGA", status: "PENDENTE", startsOn: "2026-12-07T00:00:00.000Z", endsOn: "2026-12-07T00:00:00.000Z", days: 1, person: { name: "Rui Prado" } };
    const c = cena({}, { "/tasks": () => ok([entrega]), "/absences/pending": () => ok([pedido]), "/team-polls": () => ok([]) });
    await c.conta.abrir();
    const comResposta = () => cartoesDoTenancy(c.leitura.ver(), c.eu()).concat(itensDoTenancy(c.leitura.ver(), c.eu())).filter((i) => i.respostas.length).map((i) => i.id);
    const doTime = () => c.rotas().filter((r) => /absences|team-polls/.test(r)).length;
    c.leitura.comRespostas(false);
    await c.leitura.ler(c.eu());
    expect([doTime(), comResposta(), leituraInteira(c.leitura.ver()), c.leitura.ver().folgas.estado]).toEqual([0, [], true, "nao-pede"]);
    // Ligar com uma leitura no caminho: a que saiu sem as folgas não vale por inteira.
    const velha = c.leitura.ler(c.eu());
    c.leitura.comRespostas(true);
    expect(leituraInteira(c.leitura.ver())).toBe(false);
    await Promise.all([velha, c.leitura.ler(c.eu())]);
    expect([doTime(), comResposta().sort(), leituraInteira(c.leitura.ver())]).toEqual([2, ["entrega-a", "folga-f1", `review-${linhas[0].slug}`], true]);
    // Desligar com uma leitura no caminho: o que ela traz para responder não entra.
    const indo = c.leitura.ler(c.eu());
    c.leitura.comRespostas(false);
    expect(comResposta()).toEqual([]);
    await indo;
    expect([comResposta(), c.leitura.ver().folgas, c.leitura.ver().enquetes.estado]).toEqual([[], { estado: "nao-pede", valor: null, lidoEm: null }, "nao-pede"]);
  });

  it("a enquete que não abre segue na lista; a que já tinha as opções não as perde", async () => {
    const enquete = { id: "e1", title: "Onde vai ser?", status: "open", isParticipant: true, myAnswerAt: null, questionCount: 1, closesAt: "2026-11-27T21:00:00.000Z" };
    const aberta = { canAnswer: true, myAnswer: null, config: { context: [], questions: [{ id: "q", kind: "single", title: "Onde vai ser?", options: [{ id: "a", label: "Sede" }, { id: "b", label: "Praia" }] }] } };
    const c = await lida({}, { "/team-polls": () => ok([enquete]), "/team-polls/e1": () => ({ status: 500, corpo: "" }) });
    const opcoes = () => itensDoTenancy(c.leitura.ver(), c.eu()).find((i) => i.id === "enquete-e1")!.respostas.map((r) => r.rotulo);
    expect(opcoes()).toEqual([]);
    c.responder["/team-polls/e1"] = () => ok(aberta);
    await c.leitura.ler(c.eu());
    expect(opcoes()).toEqual(["Sede", "Praia"]);
    c.responder["/team-polls/e1"] = () => ({ falhaDeRede: "caiu" });
    await c.leitura.ler(c.eu());
    expect(opcoes()).toEqual(["Sede", "Praia"]);
  });
});
