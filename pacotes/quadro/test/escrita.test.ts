// As duas escritas: quem pode, um pedido por clique e o que a tela diz quando não sabe.
import { describe, expect, it } from "vitest";
import { lerCartao, porQueNaoComenta, porQueNaoMove, type Cartao } from "../src";
import { cartao, cena, LINHAS, ok, presa, REDE, voltas, type Responder } from "./servidor";

const eu = { id: "p-lia", casaAccess: true, linhas: LINHAS };
const ler = (mais: object = {}): Cartao => lerCartao(cartao("t", mais))!;
const naLinha = (slug: string) => ({ product: { id: "pr-1", name: "Peça", line: { slug } } });

/** Um cartão e o fio dele num servidor que lembra. */
async function comFio(mais: Record<string, Responder> = {}, de: object = {}) {
  const banco = { status: "FAZENDO", fio: [comentario("c1", "Comecei", "p-rui")] };
  const c = await cena({
    "GET /tasks/t": () => ok(cartao("t", { status: banco.status, description: "- [ ] Pintar", ...de })),
    "GET /tasks/t/comments": (_, q) => ok(banco.fio.slice(-Number(q.ultimos)), { total: banco.fio.length, anteriores: Math.max(0, banco.fio.length - Number(q.ultimos)) }),
    "GET /tasks/t/movimentos": () => ok([]),
    "PATCH /tasks/t/status": (p) => {
      banco.status = JSON.parse(p.corpo!).status;
      return ok({});
    },
    "POST /tasks/t/comments": (p) => {
      banco.fio.push(comentario(`c${banco.fio.length + 1}`, JSON.parse(p.corpo!).content, "p-lia"));
      return ok({});
    },
    ...mais,
  });
  await c.abertos.abrir(ler({ status: "FAZENDO", ...de }), c.eu);
  return { ...c, banco, t: () => c.abertos.ver("t")! };
}
function comentario(id: string, content: string, userId: string) {
  return { id, content, visibility: "INTERNAL", userId, user: { id: userId, name: "Alguém" }, origem: "PESSOA", createdAt: "2026-11-11T10:00:00Z" };
}

describe("quem pode", () => {
  it("move quem escreve na linha do cartão, entre Backlog e Fazendo; chamado, Review e Feito, não", () => {
    expect([ler(), ler({ status: "FAZENDO" }), ler({ product: null })].map((c) => porQueNaoMove(c, eu))).toEqual([null, null, null]);
    expect(porQueNaoMove(ler(naLinha("OFICINA")), eu)).toBe("O seu papel nesta linha só lê este cartão.");
    expect(porQueNaoMove(ler(naLinha("OUTRA")), eu)).toBe("O seu papel nesta linha só lê este cartão.");
    expect(porQueNaoMove(ler({ kind: "TICKET" }), eu)).toMatch(/^Chamado/);
    expect(porQueNaoMove(ler({ status: "REVIEW" }), eu)).toBe("Cartão em Review volta por Devolver com orientação.");
    expect(porQueNaoMove(ler({ status: "FEITO" }), eu)).toBe("Cartão em FEITO volta pelo Tenancy web.");
    expect(porQueNaoMove(ler({ archived: true }), eu)).toMatch(/arquivado/);
    expect(porQueNaoMove(ler({ product: null }), { ...eu, casaAccess: false })).toBe("O seu papel nesta linha só lê este cartão.");
  });

  it("comenta quem escreve e o sócio da linha; na Casa o sócio não, e papel desconhecido nunca", () => {
    const com = (papel: string, kind = "LINHA") => ({ ...eu, linhas: [{ slug: "LOJA", kind, nome: "Loja", papel }] });
    expect(["DEV", "SOCIO", "VENDEDOR", "NOVO"].map((p) => porQueNaoComenta(ler(), com(p)) === null)).toEqual([true, true, false, false]);
    expect(porQueNaoComenta(ler(), com("SOCIO", "CASA"))).not.toBeNull();
    expect(porQueNaoComenta(ler({ status: "FEITO" }), eu)).toMatch(/Feito/);
  });
});

describe("mover", () => {
  it("lê, grava uma vez sem X-Linha e relê; Desfazer é outro clique e volta", async () => {
    const c = await comFio();
    await c.abertos.mover("t", c.eu);
    expect(c.gravacoes().map((p) => [p.metodo, p.rota, p.corpo, p.cabecalhos["X-Linha"]])).toEqual([["PATCH", "/tasks/t/status", '{"status":"BACKLOG"}', undefined]]);
    expect([c.t().cartao.status, c.t().aviso?.texto, c.mudou.length]).toEqual(["BACKLOG", "Foi para Backlog.", 1]);
    await c.abertos.desfazer("t", c.eu);
    expect([c.banco.status, c.t().aviso?.texto, c.t().desfazer]).toEqual(["FAZENDO", "Voltou para Fazendo.", null]);
  });

  it("Desfazer não pisa em quem moveu depois", async () => {
    const c = await comFio();
    await c.abertos.mover("t", c.eu);
    c.banco.status = "REVIEW";
    await c.abertos.desfazer("t", c.eu);
    expect(c.gravacoes()).toHaveLength(1);
    expect(c.t().aviso?.texto).toBe("O cartão mudou de coluna no Tenancy: está em Review. Nada foi alterado.");
  });

  it("cliques seguidos são um pedido só, e a dúvida trava até a leitura", async () => {
    const lenta = presa();
    const c = await comFio({ "PATCH /tasks/t/status": () => lenta.espera });
    const um = c.abertos.mover("t", c.eu);
    await Promise.all([c.abertos.mover("t", c.eu), c.abertos.mover("t", c.eu)]);
    lenta.soltar(REDE);
    await um;
    expect([c.gravacoes().length, c.t().duvida?.tipo]).toEqual([1, "mover"]);
    await c.abertos.mover("t", c.eu);
    c.abertos.rascunhar("t", "oi");
    await c.abertos.comentar("t", c.eu);
    expect(c.gravacoes()).toHaveLength(1);
    // Ainda sem rede, a dúvida continua.
    const boa = c.respostas["GET /tasks/t"];
    c.respostas["GET /tasks/t"] = () => REDE;
    await c.abertos.ler("t", c.eu);
    expect(c.t().duvida?.tipo).toBe("mover");
    c.respostas["GET /tasks/t"] = boa;
    await c.abertos.ler("t", c.eu);
    expect([c.t().duvida, c.t().aviso?.texto, c.mudou.length]).toEqual([null, "A mudança não foi gravada: o cartão continua em Fazendo.", 1]);
  });

  it("sem rede antes de gravar, nada é enviado; a recusa da API aparece com as palavras dela", async () => {
    const c = await comFio();
    c.respostas["GET /tasks/t"] = () => REDE;
    await c.abertos.mover("t", c.eu);
    expect([c.gravacoes().length, c.t().aviso?.texto, c.t().duvida]).toEqual([0, "Sem conexão: nada foi enviado.", null]);
    const d = await comFio({ "PATCH /tasks/t/status": () => ({ status: 400, corpo: '{"message":"Use Devolver"}' }) });
    await d.abertos.mover("t", d.eu);
    expect([d.t().aviso?.texto, d.t().cartao.status]).toEqual(["Use Devolver. Nada foi alterado.", "FAZENDO"]);
  });

  it("a leitura que começou antes da gravação não traz a coluna velha de volta", async () => {
    const c = await comFio();
    const lenta = presa();
    const boa = c.respostas["GET /tasks/t"];
    c.respostas["GET /tasks/t"] = () => lenta.espera;
    const velha = c.abertos.ler("t", c.eu);
    await voltas();
    c.respostas["GET /tasks/t"] = boa;
    await c.abertos.mover("t", c.eu);
    lenta.soltar(ok(cartao("t", { status: "FAZENDO" })));
    await velha;
    expect(c.t().cartao.status).toBe("BACKLOG");
  });
});

describe("comentar", () => {
  it("vai interno, uma vez, com a linha do cartão, e a caixa só esvazia quando gravou", async () => {
    const c = await comFio();
    c.abertos.rascunhar("t", "  Ficou bom  ");
    await Promise.all([c.abertos.comentar("t", c.eu), c.abertos.comentar("t", c.eu)]);
    expect(c.gravacoes().map((p) => [p.metodo, p.rota, p.corpo, p.cabecalhos["X-Linha"]])).toEqual([["POST", "/tasks/t/comments", '{"content":"Ficou bom","visibility":"INTERNAL"}', "LOJA"]]);
    expect([c.t().rascunho, c.t().aviso?.texto, c.t().comentarios.valor?.lista.map((x) => x.texto)]).toEqual(["", "Comentário gravado.", ["Comecei", "Ficou bom"]]);
  });

  it("vazio não vai, longo demais é dito, e a recusa deixa o texto na caixa", async () => {
    const c = await comFio({ "POST /tasks/t/comments": () => ({ status: 403, corpo: "{}" }) });
    c.abertos.rascunhar("t", "   ");
    await c.abertos.comentar("t", c.eu);
    c.abertos.rascunhar("t", "a".repeat(4001));
    await c.abertos.comentar("t", c.eu);
    expect([c.gravacoes().length, c.t().aviso?.texto]).toEqual([0, "O comentário vai até 4.000 letras; este tem 4.001."]);
    c.abertos.rascunhar("t", "Ficou bom");
    await c.abertos.comentar("t", c.eu);
    expect([c.t().rascunho, c.t().aviso?.tom]).toEqual(["Ficou bom", "erro"]);
  });

  for (const gravou of [true, false]) {
    it(`a resposta não chegou e ${gravou ? "tinha" : "não tinha"} gravado: só a leitura diz, mesmo com um igual de antes`, async () => {
      const c = await comFio();
      const boa = c.respostas["POST /tasks/t/comments"];
      c.banco.fio.push(comentario("c2", "Ficou bom", "p-lia"));
      c.respostas["POST /tasks/t/comments"] = (p, q) => {
        if (gravou) void boa(p, q);
        return REDE;
      };
      c.abertos.rascunhar("t", "Ficou bom");
      await c.abertos.comentar("t", c.eu);
      expect([c.t().duvida?.tipo, c.t().rascunho]).toEqual(["comentar", "Ficou bom"]);
      await c.abertos.ler("t", c.eu);
      expect([c.gravacoes().length, c.t().duvida, c.t().rascunho, c.t().aviso?.texto]).toEqual([
        1, null, gravou ? "" : "Ficou bom", gravou ? "O comentário foi gravado." : "O comentário não foi gravado. O texto continua na caixa.",
      ]);
    });
  }

  it("os anteriores entram antes, 20 por vez, e reler guarda o que estava aberto", async () => {
    const c = await comFio();
    c.banco.fio = Array.from({ length: 6 }, (_, i) => comentario(`c${i + 1}`, `n${i + 1}`, "p-rui"));
    await c.abertos.ler("t", c.eu);
    expect(c.t().comentarios.valor).toMatchObject({ total: 6, anteriores: 3 });
    const todos = c.respostas["GET /tasks/t/comments"];
    c.respostas["GET /tasks/t/comments"] = (_, q) => ok(c.banco.fio.slice(0, 3), { total: 6, anteriores: 0, q });
    await c.abertos.verAnteriores("t", c.eu);
    expect(c.pedidos.at(-1)!.url).toContain("ultimos=20&origem=1&antesDe=c4");
    expect(c.t().comentarios.valor?.lista.map((x) => x.texto)).toEqual(["n1", "n2", "n3", "n4", "n5", "n6"]);
    c.respostas["GET /tasks/t/comments"] = todos;
    await c.abertos.ler("t", c.eu);
    expect(c.t().comentarios.valor?.lista).toHaveLength(6);
  });
});

it("perdeu o acesso ou saiu da conta: nada do cartão fica", async () => {
  const c = await comFio();
  c.respostas["GET /tasks/t"] = () => ({ status: 404, corpo: "{}" });
  await c.abertos.ler("t", c.eu);
  expect([c.t().ficha, c.t().comentarios.valor]).toEqual([{ estado: "sem-acesso", valor: null, lidoEm: null }, null]);
  c.abertos.limpar();
  expect(c.abertos.ver("t")).toBeNull();
});

it("saiu da conta no meio de uma gravação: a resposta não traz o cartão de volta", async () => {
  const lenta = presa();
  const c = await comFio({ "PATCH /tasks/t/status": () => lenta.espera });
  const indo = c.abertos.mover("t", c.eu);
  await voltas();
  c.abertos.limpar();
  lenta.soltar(ok({}));
  await indo;
  expect([c.abertos.ver("t"), c.mudou.length]).toEqual([null, 0]);
});
