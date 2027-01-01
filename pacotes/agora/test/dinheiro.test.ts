// Pagamento e cobrança nunca se confirmam no aplicativo: só abrem a web. Provado pelos dois lados,
// o que sai para a API e o que o código deste pacote sabe pedir.
import { describe, expect, it } from "vitest";
import type { Metodo, Pessoa, Resultado } from "@novasce/tenancy";
import { cartoesDoTenancy, ETAPAS, etapaDe, item, itensDoTenancy, LeituraDoAgora, Respostas, type TipoDoAgora } from "../src";
import { linhas } from "./cena";

const eu: Pessoa = { id: "p1", nome: "Lia Pereira", email: "lia@exemplo.invalid", casaAccess: true, fechaEmFeito: "todas", linhas };
const ok = (data: unknown): Resultado => ({ tipo: "ok", status: 200, corpo: JSON.stringify({ data, message: "ok" }) });
const cartao = (id: string, mais: object) => ({ id, title: `Cartão ${id}`, kind: "TAREFA", status: "REVIEW", archived: false, sourceKey: null, product: null, ...mais });

/** Tudo o que o Agora pode receber que fala de dinheiro, mais uma coisa de cada tipo que se responde daqui. */
const RESPOSTAS: Record<string, unknown> = {
  "/hoje/fecho": { dia: "2026-11-20", itens: ["dinheiro", "chamados", "fila", "funil", "cartoes", "missao", "conciliar", "extrato", "espera"].map((id) => ({ id, titulo: id, texto: "fica: 1 pagamento para confirmar" })) },
  "/absences/pending": [{ id: "f1", kind: "FOLGA", status: "PENDENTE", startsOn: "2026-12-07T00:00:00.000Z", endsOn: "2026-12-07T00:00:00.000Z", days: 1, person: { name: "Rui Prado" } }],
  "/team-polls": [{ id: "e1", title: "Onde?", status: "open", isParticipant: true, myAnswerAt: null, questionCount: 1 }],
  "/team-polls/e1": { canAnswer: true, myAnswer: null, config: { context: [], questions: [{ id: "q", kind: "single", title: "Onde?", options: [{ id: "a", label: "Sede" }, { id: "b", label: "Praia" }] }] } },
  "/tasks": [cartao("simples", {}), ...["invoice_overdue:1", "proposal_bill:2", "contract_sign:3", "followup:4", "chave-nova:5"].map((sourceKey, n) => cartao(`fato-${n}`, { sourceKey })), cartao("sem-origem", { sourceKey: undefined }), cartao("peca", { kind: "CONTEUDO" }), cartao("chamado", { kind: "TICKET" })],
  "/tasks/review/blocos": { devolvidos: [] },
};

describe("pagamento e cobrança", () => {
  it("nenhum item da etapa Dinheiro, nem cartão nascido de um fato, tem resposta daqui: todos abrem a web", async () => {
    const l = new LeituraDoAgora(async (rota) => (rota.split("?")[0] in RESPOSTAS ? ok(RESPOSTAS[rota.split("?")[0]]) : { tipo: "http", status: 404, mensagem: "" }));
    await l.ler(eu);
    const todos = [...itensDoTenancy(l.ver(), eu), ...cartoesDoTenancy(l.ver(), eu)];
    expect(todos.filter((i) => i.respostas.length).map((i) => i.id)).toEqual(["folga-f1", "enquete-e1", "entrega-simples"]);
    const dinheiro = todos.filter((i) => etapaDe(i) === "dinheiro" || i.id === "hoje-funil" || i.id.startsWith("entrega-fato"));
    expect(dinheiro.map((i) => [i.id, i.leva])).toEqual([
      ["hoje-dinheiro", { tipo: "web", rota: "/financeiro/semana" }],
      ["hoje-funil", { tipo: "web", rota: "/comercial/funil" }],
      ...[0, 1, 2, 3, 4].map((n) => [`entrega-fato-${n}`, { tipo: "web", rota: `/tarefas/fato-${n}` }]),
    ]);
  });

  it("respondendo tudo o que se responde, só saem as três rotas da lista fechada", async () => {
    const l = new LeituraDoAgora(async (rota) => (rota.split("?")[0] in RESPOSTAS ? ok(RESPOSTAS[rota.split("?")[0]]) : { tipo: "http", status: 404, mensagem: "" }));
    await l.ler(eu);
    const gravou: [Metodo, string, unknown][] = [];
    const AGORA: Record<string, unknown> = {
      "/absences/f1": { ausencia: { status: "PENDENTE", startsOn: "2026-12-07T00:00:00.000Z", endsOn: "2026-12-07T00:00:00.000Z" }, podeDecidir: true },
      "/team-polls/e1": RESPOSTAS["/team-polls/e1"],
      "/tasks/simples": cartao("simples", {}),
    };
    const prontas: (() => void)[] = [];
    const r = new Respostas(
      async (metodo, rota, corpo) => {
        if (metodo === "GET") return ok(AGORA[rota]);
        gravou.push([metodo, rota, corpo]);
        return ok({});
      },
      (f) => (prontas.push(f), () => {}),
      () => {},
      () => {},
    );
    for (const i of [...itensDoTenancy(l.ver(), eu), ...cartoesDoTenancy(l.ver(), eu)]) for (const o of i.respostas) r.responder(o);
    prontas.forEach((f) => f());
    for (let i = 0; i < 40; i++) await Promise.resolve();
    expect(gravou).toEqual([
      ["PATCH", "/absences/f1/decide", { approve: true }],
      ["PUT", "/team-polls/e1/answer", { answers: { q: "a" } }],
      ["PATCH", "/tasks/simples/status", { status: "FEITO" }],
    ]);
  });

  it("o cartão que virou cobrança enquanto a resposta esperava não é aceito", async () => {
    const gravou: string[] = [];
    let sair = () => {};
    const avisos: string[] = [];
    const r = new Respostas(async (m, rota) => (m === "GET" ? ok(cartao("a", { sourceKey: "invoice_overdue:9" })) : (gravou.push(rota), ok({}))), (f) => ((sair = f), () => {}), (t) => avisos.push(t), () => {});
    r.responder({ rotulo: "Aceitar", oque: "Cartão a", vai: "Aceita", feito: "x", resposta: { tipo: "aceite", id: "a", enviadaEm: null } });
    sair();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect([gravou, avisos]).toEqual([[], ["Cartão a. Este cartão se resolve no Tenancy web. Nada foi enviado."]]);
  });

  it("uma resposta posta à mão num item de dinheiro não entra", () => {
    const opcao = { rotulo: "Pagar", oque: "x", vai: "Paga", feito: "x", resposta: { tipo: "aceite", id: "a", enviadaEm: null } } as const;
    expect(item({ id: "x", tipo: "dinheiro", linha: null, respostas: [opcao] }).respostas).toEqual([]);
    const tipos: TipoDoAgora[] = ["mesclar", "pergunta", "sessao", "dinheiro", "mensagem", "chamado", "folga", "enquete", "envio", "destravou", "review", "cartao"];
    expect(ETAPAS.length).toBe(3);
    expect(tipos.filter((tipo) => item({ id: "x", tipo, linha: null, respostas: [opcao] }).respostas.length)).toEqual(["folga", "enquete", "review"]);
  });

  it("neste pacote, só `responder.ts` sabe gravar, e nele não há rota de dinheiro", () => {
    const fontes = import.meta.glob<string>("../src/*.ts", { eager: true, query: "?raw", import: "default" });
    const semComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const gravam = Object.entries(fontes).filter(([, s]) => /["'](POST|PUT|PATCH|DELETE)["']/.test(semComentarios(s)));
    expect(gravam.map(([f]) => f)).toEqual(["../src/responder.ts"]);
    const rotas = [...semComentarios(gravam[0][1]).matchAll(/[`"'](\/[a-z][^`"']*)[`"']/g)].map((m) => m[1]);
    expect(new Set(rotas)).toEqual(new Set(["/absences/${id}", "/absences/${id}/decide", "/team-polls/${id}", "/team-polls/${id}/answer", "/tasks/${id}", "/tasks/${id}/status"]));
  });
});
