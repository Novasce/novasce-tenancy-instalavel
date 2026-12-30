import { describe, expect, it } from "vitest";
import { TODAS } from "@novasce/tenancy";
import { estadoDaArea, semFiltro } from "../src";
import { cartao, cena, ok, presa, REDE, type Responder } from "./servidor";

const VISTAS = { prontas: [], guardadas: [{ id: "v-1", nome: "Bugs", filtros: { tipo: "BUG" } }], abreSempre: "v-1" };
/** 120 cartões, com a página cortada como a API corta. */
const muitos = (total: { n: number }): Responder => (_, q) => {
  const [page, tam] = [Number(q.page), Number(q.pageSize)];
  const todos = Array.from({ length: total.n }, (_x, i) => cartao(`c${i + 1}`, { labels: i % 2 ? ["loja"] : [], customer: { id: "cl-1", name: "Padaria" } }));
  return ok(q.status === "REVIEW" ? [] : todos.slice((page - 1) * tam, page * tam), { total: total.n, page, pageSize: tam });
};
const rotas = (total = { n: 120 }): Record<string, Responder> => ({
  "GET /task-views": () => ok(VISTAS),
  "GET /tasks": muitos(total),
  "GET /tasks/review/blocos": () => ok({ devolvidos: [], aceitas: [], aceitas7d: 0 }),
  "GET /tasks/team": () => ok([{ id: "p-rui", name: "Rui Prado", role: "DEV" }]),
  "GET /products": () => ok([{ id: "pr-1", name: "Vitrine" }]),
});
const listas = (c: Awaited<ReturnType<typeof cena>>) => c.pedidos.filter((p) => p.rota === "/tasks" && p.url.includes("page="));

describe("a leitura do Quadro", () => {
  it("abre na vista que abre sempre, só com GET, e a linha escolhida vai em tudo menos nas vistas", async () => {
    const c = await cena(rotas());
    await c.leitura.ler(c.eu, "LOJA");
    const e = c.leitura.ver();
    expect([e.recorte, e.lista.valor?.total, e.lista.valor?.cartoes.length, e.time, e.produtos.length]).toEqual([{ tipo: "BUG" }, 120, 50, [{ id: "p-rui", nome: "Rui Prado" }], 1]);
    expect([e.clientes, e.etiquetas]).toEqual([[{ id: "cl-1", nome: "Padaria" }], ["loja"]]);
    expect(listas(c)).toHaveLength(1);
    expect(listas(c)[0].url).toContain("kind=BUG");
    expect(c.gravacoes()).toEqual([]);
    expect(Object.fromEntries(c.pedidos.map((p) => [p.rota, p.cabecalhos["X-Linha"]]))).toEqual({ "/task-views": undefined, "/tasks": "LOJA", "/tasks/review/blocos": "LOJA", "/tasks/team": "LOJA", "/products": "LOJA" });
  });

  it("filtrar volta à página 1; reler não mexe no filtro nem na página", async () => {
    const c = await cena(rotas());
    await c.leitura.ler(c.eu, TODAS);
    await c.leitura.irPara(3);
    expect(c.leitura.ver().lista.valor?.cartoes).toHaveLength(20);
    await c.leitura.reler();
    expect([c.leitura.ver().pagina, c.leitura.ver().recorte]).toEqual([3, { tipo: "BUG" }]);
    await c.leitura.irPara(4);
    expect(c.leitura.ver().pagina).toBe(3);
    await c.leitura.filtrar({ pessoa: "eu" });
    expect(c.leitura.ver().pagina).toBe(1);
    expect(listas(c).at(-1)!.url).toContain("assigneeId=p-lia");
    await c.leitura.filtrar({});
    expect(semFiltro(c.leitura.ver().recorte)).toBe(true);
  });

  it("a página que deixou de existir vira a última", async () => {
    const total = { n: 120 };
    const c = await cena(rotas(total));
    await c.leitura.ler(c.eu, TODAS);
    await c.leitura.irPara(3);
    total.n = 60;
    await c.leitura.reler();
    expect([c.leitura.ver().pagina, c.leitura.ver().lista.valor?.cartoes.length]).toEqual([2, 10]);
  });

  it("a resposta do filtro de antes, atrasada, não pisa na do filtro novo", async () => {
    const c = await cena(rotas());
    await c.leitura.ler(c.eu, TODAS);
    const lenta = presa();
    const boa = c.respostas["GET /tasks"];
    c.respostas["GET /tasks"] = () => lenta.espera;
    const primeira = c.leitura.filtrar({ busca: "velha" });
    await Promise.resolve();
    c.respostas["GET /tasks"] = boa;
    await c.leitura.filtrar({ busca: "nova" });
    lenta.soltar(ok([cartao("velho")], { total: 1, page: 1, pageSize: 50 }));
    await primeira;
    expect([c.leitura.ver().recorte.busca, c.leitura.ver().lista.valor?.total]).toEqual(["nova", 120]);
  });

  it("filtrar antes de as vistas chegarem vale: a vista que abre sempre não troca o filtro da pessoa", async () => {
    const lenta = presa();
    const c = await cena({ ...rotas(), "GET /task-views": () => lenta.espera });
    const lendo = c.leitura.ler(c.eu, TODAS);
    await c.leitura.filtrar({ prazo: "hoje" });
    lenta.soltar(ok(VISTAS));
    await lendo;
    expect(c.leitura.ver().recorte).toEqual({ prazo: "hoje" });
    expect(c.leitura.ver().vistas.guardadas).toHaveLength(1);
  });

  it("trocar de linha tira os cartões da outra na hora e guarda o filtro", async () => {
    const c = await cena(rotas());
    await c.leitura.ler(c.eu, "LOJA");
    const lendo = c.leitura.ler(c.eu, "OFICINA");
    expect([c.leitura.ver().lista.valor, c.leitura.ver().recorte]).toEqual([null, { tipo: "BUG" }]);
    await lendo;
    expect(listas(c).at(-1)!.cabecalhos["X-Linha"]).toBe("OFICINA");
  });

  it("sem rede com a lista na tela: ela fica, com a hora; sem nada lido, diz que não sabe", async () => {
    const c = await cena(rotas());
    await c.leitura.ler(c.eu, TODAS);
    const lidoEm = c.leitura.ver().lista.lidoEm;
    for (const r of Object.keys(c.respostas)) c.respostas[r] = () => REDE;
    c.passar(60_000);
    await c.leitura.reler();
    const { lista } = c.leitura.ver();
    expect([lista.estado, lista.valor?.total, lista.lidoEm]).toEqual(["rede", 120, lidoEm]);
    await c.leitura.filtrar({ tipo: "MARCO" });
    expect(estadoDaArea(c.leitura.ver().lista, () => true)).toBe("sem-rede");
  });

  it("um cartão fora do formato é erro, nunca lista vazia; 403 é falta de papel e tira o que havia", async () => {
    const c = await cena(rotas());
    await c.leitura.ler(c.eu, TODAS);
    c.respostas["GET /tasks"] = () => ok([{ sem: "id" }], { total: 3 });
    await c.leitura.reler();
    expect([c.leitura.ver().lista.estado, c.leitura.ver().aAceitar.estado]).toEqual(["erro", "erro"]);
    expect(c.leitura.ver().lista.valor?.total).toBe(120);
    c.respostas["GET /tasks"] = () => ({ status: 403, corpo: "{}" });
    await c.leitura.reler();
    expect(c.leitura.ver().lista).toEqual({ estado: "sem-acesso", valor: null, lidoEm: null });
  });

  it("saiu da conta: tudo some, e a resposta atrasada não volta", async () => {
    const lenta = presa();
    const c = await cena({ ...rotas(), "GET /tasks/review/blocos": () => lenta.espera });
    const lendo = c.leitura.ler(c.eu, TODAS);
    c.leitura.limpar();
    lenta.soltar(ok({ devolvidos: [], aceitas: [], aceitas7d: 9 }));
    await lendo;
    const e = c.leitura.ver();
    expect([e.lista.valor, e.blocos.valor, e.time, e.recorte]).toEqual([null, null, [], {}]);
  });
});
