// O que os casos não cobrem: a ordem das respostas, o fio, a guarda no disco e a troca de pessoa.
import { describe, expect, it } from "vitest";
import { DUVIDA, FORA_DO_ALCANCE, GRAVOU, NAO_ACHOU, NAO_GRAVOU, porQueNao, trechos } from "../src";
import { cena, discoNaMemoria, LIA, presa, REDE, RUI, voltas } from "./servidor";

const NOVA = "POST /conversas/c/mensagens";

describe("ler", () => {
  it("nenhum pedido leva a linha escolhida: a lista já é de tudo o que a pessoa alcança", async () => {
    const c = await cena();
    c.servidor.por("c", RUI, "Oi", 1000);
    await c.abrir();
    await c.m.vista(true);
    expect(c.pedidos.map((p) => p.cabecalhos["X-Linha"])).toEqual(c.pedidos.map(() => undefined));
  });

  it("a falha guarda o que já se leu; o 403 e o 404 tiram, dizem o porquê e não deslogam", async () => {
    const c = await cena();
    c.servidor.por("c", RUI, "Oi", 1000);
    await c.abrir();
    c.trocas["*"] = REDE;
    await c.m.ler();
    expect([c.m.ver().paginas.c.estado, c.textos()]).toEqual(["rede", ["Oi"]]);
    c.trocas["*"] = { status: 500, corpo: "" };
    await c.m.ler();
    expect([c.m.ver().paginas.c.estado, c.textos()]).toEqual(["erro", ["Oi"]]);
    c.trocas["*"] = { status: 403, corpo: '{"code":"MODULO_DESLIGADO"}' };
    await c.m.ler();
    expect(c.m.ver().paginas.c).toMatchObject({ estado: "sem-acesso", valor: null, motivo: "As Mensagens não estão ligadas na sua empresa. Quem administra pode ligar." });
    c.trocas["*"] = { status: 404, corpo: "{}" };
    await c.m.ler();
    expect(c.m.ver().paginas.c.motivo).toBe(FORA_DO_ALCANCE);
    expect(c.conta.ver().fase).toBe("dentro");
  });

  it("resposta velha não pisa na nova, nem a de uma conversa entra em outra", async () => {
    const c = await cena();
    c.servidor.por("c", RUI, "primeira", 2000);
    c.servidor.por("d", RUI, "direta", 2000);
    await c.m.lerLista();
    const p = presa();
    c.trocas["GET /conversas/c/mensagens"] = () => p.espera;
    const lenta = c.m.abrir("c");
    await voltas();
    delete c.trocas["GET /conversas/c/mensagens"];
    await c.m.abrir("d");
    c.servidor.por("c", RUI, "segunda", 1000);
    await c.m.abrir("c");
    p.soltar({ status: 200, corpo: '{"data":{"mensagens":[],"temMais":false}}' });
    await lenta;
    expect([c.textos(), c.textos("d")]).toEqual([["primeira", "segunda"], ["direta"]]);
  });

  it("as anteriores chegam 50 por vez, sem repetir, até acabar", async () => {
    const c = await cena();
    for (let i = 0; i < 120; i++) c.servidor.por("c", RUI, `n${i}`, 200_000 - i * 1000);
    await c.abrir();
    expect([c.textos()!.length, c.m.ver().paginas.c.valor!.anteriores]).toEqual([50, true]);
    await Promise.all([c.m.lerAnteriores(), c.m.lerAnteriores()]);
    expect(c.textos()!.length).toBe(100);
    c.trocas["*"] = REDE;
    await c.m.lerAnteriores();
    expect([c.textos()!.length, c.m.caixa("c").aviso?.texto]).toEqual([100, "Não deu para ler as mensagens anteriores."]);
    delete c.trocas["*"];
    await c.m.lerAnteriores();
    // A leitura de rotina não perde o passado.
    c.servidor.por("c", RUI, "n120", 0);
    await c.m.ler();
    expect([c.textos(), c.m.ver().paginas.c.valor!.anteriores]).toEqual([Array.from({ length: 121 }, (_, i) => `n${i}`), false]);
  });

  it("lista ou mensagem fora do formato é erro, nunca lista menor", async () => {
    const c = await cena();
    c.trocas["GET /conversas"] = { status: 200, corpo: '{"data":{"conversas":[{"id":"a","kind":"LINHA"},{"nome":"sem id"}]}}' };
    await c.m.lerLista();
    expect(c.m.ver().lista).toMatchObject({ estado: "erro", valor: null });
  });
});

describe("escrever", () => {
  it("dois cliques mandam uma vez, com o texto como o Tenancy grava; o que se digitou no meio fica", async () => {
    const c = await cena();
    await c.abrir();
    c.m.rascunhar("  a <b>b</b> c < d  ");
    const p = presa();
    c.trocas[NOVA] = () => p.espera;
    const idas = [c.m.enviar(), c.m.enviar()];
    await voltas();
    c.m.rascunhar("outra coisa");
    p.soltar({ status: 201, corpo: JSON.stringify({ data: { id: "m-9", em: "2026-12-30T12:00:00.000Z", kind: "GENTE", autor: LIA, texto: "a b c  d" } }) });
    await Promise.all(idas);
    expect([c.corpos("/mensagens"), c.m.caixa("c").texto]).toEqual([[{ text: "a b c  d", clientKey: "chave-1" }], "outra coisa"]);
  });

  it("texto que some inteiro, vazio ou grande demais nem sai", async () => {
    const c = await cena();
    await c.abrir();
    for (const [t, aviso] of [["   ", undefined], ["<oi>", "O Tenancy tira o que fica entre < e >, e não sobrou texto. Nada foi enviado."], ["x".repeat(4001), "A mensagem vai até 4.000 letras; esta tem 4.001. Nada foi enviado."]] as const) {
      c.m.rascunhar(t);
      await c.m.enviar();
      expect(c.m.caixa("c").aviso?.texto).toBe(aviso);
      expect(c.m.caixa("c").texto).toBe(t);
    }
    expect(c.corpos("/mensagens")).toEqual([]);
  });

  it("conversa de fora da empresa, arquivada ou de que a pessoa saiu: nada sai, nem o visto", async () => {
    const c = await cena();
    c.servidor.conversas.push({ id: "a", kind: "GRUPO", nome: "Feira", arquivada: true });
    for (const id of ["x", "a"]) {
      c.servidor.por(id, RUI, "Oi", 1000);
      await c.abrir(id);
      c.m.rascunhar("resposta");
      await c.m.enviar();
      expect(c.corpos("/mensagens")).toEqual([]);
    }
    await c.m.abrir("x");
    await c.m.vista(true);
    expect(c.corpos("/lido")).toEqual([]);
  });

  it("responder cita a mensagem; no fio, a resposta vai com a mãe e tem a caixa dela", async () => {
    const c = await cena();
    const mae = c.servidor.por("c", RUI, "Quem vai?", 5000);
    await c.abrir();
    c.m.citar(c.m.ver().paginas.c.valor!.mensagens[0]);
    c.m.rascunhar("Eu vou");
    await c.m.abrirFio(mae.id);
    expect(c.m.caixa(`c/${mae.id}`).texto).toBe("");
    c.m.rascunhar("No fio");
    await c.m.enviar();
    expect(c.m.ver().fios[mae.id].valor!.respostas.map((r) => r.texto)).toEqual(["No fio"]);
    c.m.fecharFio();
    expect(c.m.caixa("c")).toMatchObject({ texto: "Eu vou", cita: { id: mae.id, quem: "Rui Prado", texto: "Quem vai?" } });
    await c.m.enviar();
    expect(c.corpos("/mensagens")).toEqual([{ text: "No fio", clientKey: "chave-1", parentId: mae.id }, { text: "Eu vou", clientKey: "chave-2", citaId: mae.id }]);
    expect(c.m.caixa("c")).toMatchObject({ texto: "", cita: null });
    expect(c.m.ver().paginas.c.valor!.mensagens.map((x) => [x.texto, x.respostas])).toEqual([["Quem vai?", 1], ["Eu vou", 0]]);
  });

  it("a dúvida no fio se resolve pelo fio; com o fio cheio, a tela diz e deixa mandar com a mesma chave", async () => {
    const c = await cena();
    const mae = c.servidor.por("c", RUI, "Quem vai?", 900_000);
    await c.abrir();
    await c.m.abrirFio(mae.id);
    c.m.rascunhar("Eu");
    c.trocas[NOVA] = (_p, servir) => (servir(), REDE);
    await c.m.enviar();
    expect(c.m.caixa(`c/${mae.id}`).aviso?.texto).toBe(DUVIDA);
    c.m.fecharFio();
    await c.m.ler();
    expect(c.m.caixa(`c/${mae.id}`)).toMatchObject({ duvida: false, texto: "", aviso: { texto: GRAVOU } });
    for (let i = 0; i < 250; i++) c.servidor.por("c", RUI, `r${i}`, 600_000 - i * 1000, { parentId: mae.id });
    await c.m.abrirFio(mae.id);
    c.m.rascunhar("Eu também");
    await c.m.enviar();
    await c.m.ler();
    expect(c.m.caixa(`c/${mae.id}`)).toMatchObject({ duvida: false, texto: "Eu também", aviso: { texto: NAO_ACHOU } });
    delete c.trocas[NOVA];
    await c.m.enviar();
    expect(new Set(c.corpos("/mensagens").map((b) => b.clientKey))).toEqual(new Set(["chave-1", "chave-2"]));
    expect(c.servidor.mensagens.filter((x) => x.texto === "Eu também")).toHaveLength(1);
  });

  it("a mensagem em dúvida se acha mesmo com centenas de outras depois, e a igual de antes não conta", async () => {
    const c = await cena();
    c.servidor.por("c", LIA, "ok", 9_000_000);
    await c.abrir();
    c.m.rascunhar("ok");
    c.trocas[NOVA] = REDE;
    await c.m.enviar();
    await c.m.ler();
    expect(c.m.caixa("c").aviso?.texto).toBe(NAO_GRAVOU);
    for (let i = 0; i < 230; i++) c.servidor.por("c", RUI, `r${i}`, 8_000_000 - i * 1000);
    c.trocas[NOVA] = (_p, servir) => (servir(), REDE);
    await c.m.enviar();
    for (let i = 0; i < 30; i++) c.servidor.por("c", RUI, `s${i}`, -1000 - i * 1000);
    await c.m.ler();
    expect(c.m.caixa("c")).toMatchObject({ duvida: false, texto: "", aviso: { texto: GRAVOU } });
  });

  it("sem rede para conferir, a dúvida continua e segue travada", async () => {
    const c = await cena();
    await c.abrir();
    c.m.rascunhar("Oi");
    c.trocas["*"] = REDE;
    await c.m.enviar();
    await c.m.ler();
    await c.m.enviar();
    expect([c.m.caixa("c").duvida, c.corpos("/mensagens").length, c.m.porQueNaoEnvia()]).toEqual([true, 1, "Leia de novo antes: não dá para saber se a última mensagem gravou."]);
    // A outra conversa não trava.
    delete c.trocas["*"];
    await c.m.abrir("d");
    expect(c.m.porQueNaoEnvia()).toBeNull();
  });

  it("página de erro no lugar da frase não vai à tela", () => {
    expect(porQueNao({ tipo: "http", status: 400, mensagem: "<html>nginx</html>" })).toBe("O Tenancy recusou a mensagem. Nada foi enviado.");
    expect(porQueNao({ tipo: "sessao-vencida" })).toBe("Sua sessão venceu. Entre de novo. Nada foi enviado.");
  });
});

describe("lida", () => {
  it("a que chega depois da leitura continua nova; vista ao ler de novo, marca", async () => {
    const c = await cena();
    const a = c.servidor.por("c", RUI, "a", 5000);
    await c.abrir();
    const b = c.servidor.por("c", RUI, "b", 1000);
    await c.m.vista(true);
    expect(c.corpos("/lido")).toEqual([{ ate: a.em }]);
    expect(c.m.conversa("c")!.naoLidas).toBe(1);
    await c.m.ler();
    expect(c.corpos("/lido")).toEqual([{ ate: a.em }, { ate: b.em }]);
    expect(c.m.conversa("c")!.naoLidas).toBe(0);
  });

  it("a janela foi para trás: o que chegou não marca, e a outra conversa espera a tela dizer que está à vista", async () => {
    const c = await cena();
    c.servidor.por("c", RUI, "a", 5000);
    c.servidor.por("d", RUI, "z", 5000);
    await c.abrir();
    await c.m.vista(true);
    await c.m.vista(false);
    c.servidor.por("c", RUI, "b", 1000);
    await c.m.ler();
    await c.m.vista(true);
    await c.m.abrir("d");
    expect(c.corpos("/lido").length).toBe(2);
    await c.m.vista(true);
    expect(c.pedidos.filter((p) => p.rota === "/conversas/d/lido")).toHaveLength(1);
  });

  it("não marcou: fica nova e a próxima leitura tenta outra vez", async () => {
    const c = await cena();
    c.servidor.por("c", RUI, "a", 5000);
    await c.abrir();
    c.trocas["POST /conversas/c/lido"] = REDE;
    await c.m.vista(true);
    expect(c.m.conversa("c")!.naoLidas).toBe(1);
    delete c.trocas["POST /conversas/c/lido"];
    await c.m.ler();
    expect([c.corpos("/lido").length, c.m.conversa("c")!.naoLidas]).toEqual([2, 0]);
  });
});

describe("lida com o fio aberto", () => {
  it("marca a resposta que se viu; a que chegou na conversa por trás espera a pessoa voltar", async () => {
    const c = await cena();
    const mae = c.servidor.por("c", RUI, "Quem vai?", 9000);
    await c.abrir();
    await c.m.vista(true);
    const r1 = c.servidor.por("c", RUI, "eu", 7000, { parentId: mae.id });
    await c.m.abrirFio(mae.id);
    await c.m.vista(true);
    expect(c.corpos("/lido").map((b) => b.ate)).toEqual([mae.em, r1.em]);
    const porTras = c.servidor.por("c", RUI, "outro assunto", 5000);
    const r2 = c.servidor.por("c", RUI, "eu também", 3000, { parentId: mae.id });
    await c.m.ler();
    await c.m.lerLista();
    expect([c.corpos("/lido").length, c.m.conversa("c")!.naoLidas]).toEqual([2, 1]);
    c.m.fecharFio();
    await c.m.vista(true);
    // Agora as duas foram vistas: a de trás e a resposta do fio, que é mais nova.
    expect(porTras.em < r2.em).toBe(true);
    expect(c.corpos("/lido").at(-1)).toEqual({ ate: r2.em });
  });
});

describe("a guarda", () => {
  it("fechar e abrir traz o texto e a resposta que se escrevia", async () => {
    const c = await cena();
    c.servidor.por("c", RUI, "Quem vai?", 5000);
    await c.abrir();
    c.m.citar(c.m.ver().paginas.c.valor!.mensagens[0]);
    c.m.rascunhar("Eu, se chover não");
    await c.m.despejar();
    const outra = await cena({ disco: c.disco, servidor: c.servidor });
    expect(outra.m.caixa("c")).toMatchObject({ texto: "Eu, se chover não", cita: { quem: "Rui Prado" }, duvida: false });
  });

  it("o app fechou com a mensagem indo: volta como dúvida, e a leitura responde sem mandar outra", async () => {
    for (const gravou of [true, false]) {
      const c = await cena();
      await c.abrir();
      c.m.rascunhar("Chegou");
      c.trocas[NOVA] = (_p, servir) => (gravou && servir(), new Promise(() => {}));
      void c.m.enviar();
      await voltas();
      const outra = await cena({ disco: c.disco, servidor: c.servidor });
      expect(outra.m.caixa("c")).toMatchObject({ duvida: true, texto: "Chegou" });
      await outra.abrir();
      expect([outra.m.caixa("c").aviso?.texto, outra.m.caixa("c").texto, outra.corpos("/mensagens").length]).toEqual(gravou ? [GRAVOU, "", 0] : [NAO_GRAVOU, "Chegou", 0]);
    }
  });

  it("sessão vencida guarda; sair da conta apaga; outra pessoa não vê", async () => {
    const c = await cena();
    await c.abrir();
    c.m.rascunhar("meu");
    await c.m.quem(null);
    expect(c.m.ver()).toMatchObject({ aberta: null, caixas: {}, paginas: {} });
    await c.m.quem({ ...c.eu, id: "p-rui" });
    expect(c.m.ver().caixas).toEqual({});
    await c.m.quem(c.eu);
    expect(c.m.caixa("c").texto).toBe("meu");
    await c.m.quem(null, true);
    await c.m.despejar();
    expect(c.disco.linhas).toEqual([]);
  });

  it("disco que não grava avisa, não segura o envio e tenta de novo; o que não se leu não se apaga", async () => {
    const disco = discoNaMemoria(['{"v":1,"de":"p-lia","onde":"d","texto":"de antes","cita":null,"quando":1,"envio":null,"duvida":false}']);
    disco.recusa = true;
    const c = await cena({ disco });
    await c.abrir();
    c.m.rascunhar("Oi");
    await expect(c.m.despejar()).rejects.toThrow("sem disco");
    expect(c.m.ver().semCopia).toBe(true);
    await c.m.enviar();
    expect(c.textos()).toEqual(["Oi"]);
    disco.recusa = false;
    c.m.rascunhar("depois");
    await c.m.despejar();
    expect(c.m.ver().semCopia).toBe(false);
    expect(disco.linhas.map((l) => JSON.parse(l).texto).sort()).toEqual(["de antes", "depois"]);
  });
});

it("nas ordens sorteadas, cada clique grava no máximo uma vez, nada entra em dobro e nenhum texto some", async () => {
  let semente = 7;
  const sorte = (n: number) => (semente = (semente * 48271) % 2147483647) % n;
  for (let rodada = 0; rodada < 60; rodada++) {
    let c = await cena();
    await c.abrir();
    const escritos: string[] = [];
    let cliques = 0;
    let mandou = 0;
    for (let passo = 0; passo < 40; passo++) {
      const s = sorte(8);
      const modo = sorte(4);
      c.trocas[NOVA] = (_p, servir) => (modo === 0 ? REDE : modo === 1 ? (servir(), REDE) : modo === 2 ? { status: 503, corpo: "" } : servir());
      if (s === 0 && !c.m.caixa("c").texto) {
        escritos.push(`t${rodada}-${passo}`);
        c.m.rascunhar(escritos.at(-1)!);
      } else if (s < 4) {
        cliques++;
        await c.m.enviar();
      } else if (s < 6) await c.m.ler();
      else if (s === 6) c.passar(1000);
      else {
        // O app fecha e abre.
        await c.m.despejar();
        mandou += c.corpos("/mensagens").length;
        c = await cena({ disco: c.disco, servidor: c.servidor });
        await c.abrir();
      }
    }
    mandou += c.corpos("/mensagens").length;
    expect(mandou).toBeLessThanOrEqual(cliques);
    await c.m.ler();
    const gravados = c.servidor.mensagens.map((m) => m.texto);
    expect(new Set(gravados).size).toBe(gravados.length);
    const naCaixa = c.m.caixa("c").texto;
    expect(escritos.filter((t) => !gravados.includes(t) && t !== naCaixa)).toEqual([]);
  }
});

it("texto comprido e torto se divide depressa", () => {
  const t = `${"https://a.b".repeat(400)}${"((((".repeat(500)}@[${"x".repeat(2000)}`;
  const antes = Date.now();
  expect(trechos(t).map((x) => x.texto).join("")).toBe(t);
  expect(Date.now() - antes).toBeLessThan(200);
});
