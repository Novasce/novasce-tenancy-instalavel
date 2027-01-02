import { describe, expect, it } from "vitest";
import { mundo, passo } from "./de-mentira";

describe("mandar", () => {
  it("só o que nasce com a chave ligada sai, uma vez, e só com os campos do contrato", async () => {
    const m = mundo();
    m.fila.set("velho", "de antes");
    const l = m.ligar();
    await m.volta(l, 3);
    expect(m.chamadas).toEqual([]);
    m.fila.set("novo", "o texto inteiro do pedido");
    await m.volta(l);
    expect(m.chamadas, "a IA ainda pode estar escrevendo").toEqual([]);
    await m.volta(l);
    expect(m.chamadas.filter((c) => c === "POST /")).toHaveLength(1);
    expect(Object.keys(m.corpos[0] as object).sort()).toEqual(["chave", "modelo", "modo", "porque", "titulo"]);
    expect(JSON.stringify(m.corpos)).not.toMatch(/texto inteiro|brain/);
    await m.volta(l, 3);
    expect(m.chamadas.filter((c) => c === "POST /")).toHaveLength(1);
  });

  it("com a chave desligada nada se lê nem sai", async () => {
    const m = mundo();
    m.quem = null;
    const l = m.ligar();
    m.fila.set("a", "faça");
    await m.volta(l, 4);
    expect([m.chamadas, m.disco, l.ver()]).toEqual([[], null, []]);
  });

  it("o que só o clique resolve fica aqui", async () => {
    const m = mundo();
    m.pode = false;
    const l = await m.comUm();
    await m.volta(l, 3);
    expect(m.chamadas).toEqual([]);
  });

  it("sem resposta, repete com a mesma chave e não duplica", async () => {
    const m = mundo();
    m.troca.push({ comeco: "POST /", r: { tipo: "rede" }, grava: true });
    const l = await m.comUm();
    expect(l.semResposta()).toBe(true);
    await m.volta(l, 2);
    expect(m.api).toHaveLength(1);
    const chaves = m.corpos.filter(Boolean).map((c) => (c as { chave: string }).chave);
    expect(new Set(chaves).size).toBe(1);
    expect(l.ver()[0].id).toBe(m.api[0].id);
    expect(l.semResposta()).toBe(false);
  });

  it("o teto, a falta de prova e a API antiga param de mandar, cada um do seu jeito", async () => {
    const m = mundo();
    m.troca.push({ comeco: "POST /", r: m.veio(429, { code: "SESSAO_PEDIDA_DEMAIS", voltaEm: new Date(m.agora + 600_000).toISOString() }) });
    const l = await m.comUm();
    expect(l.cheioAte()).toBeGreaterThan(m.agora);
    await m.volta(l, 5);
    expect(m.chamadas.filter((c) => c === "POST /")).toHaveLength(1);
    m.agora += 600_000;
    await m.volta(l);
    expect(m.api).toHaveLength(1);

    for (const [status, por] of [[403, "sem-prova"], [404, "sem-rota"]] as const) {
      const n = mundo();
      n.troca.push({ comeco: "POST /", r: n.veio(status, {}) });
      const x = await n.comUm();
      await n.volta(x, 4);
      expect([x.parou(), n.chamadas.length]).toEqual([por, 1]);
      x.recomecar();
      await n.volta(x);
      expect(n.api).toHaveLength(1);
    }
  });

  it("o que a API não aceita fica só aqui", async () => {
    const m = mundo();
    m.troca.push({ comeco: "POST /", r: m.veio(400, {}) });
    const l = await m.comUm();
    await m.volta(l, 3);
    expect([m.fins, m.chamadas]).toEqual([["a: nao-aceito"], ["POST /"]]);
  });

  it("sem disco, o pedido não sai", async () => {
    const m = mundo();
    m.discoFalha = true;
    const l = await m.comUm();
    await m.volta(l, 2);
    expect(m.chamadas).toEqual([]);
    m.discoFalha = false;
    await m.volta(l);
    expect(m.api).toHaveLength(1);
  });
});

describe("ouvir", () => {
  it("pergunta a cada 15 segundos só enquanto há pedido vivo", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.chamadas.length = 0;
    await l.olhar();
    expect(m.chamadas, "antes da vez").toEqual([]);
    await m.volta(l, 3);
    expect(m.chamadas).toEqual(["GET /", "GET /", "GET /"]);
    m.api[0].estado = "RECUSADO";
    await m.volta(l, 4);
    expect(m.chamadas).toHaveLength(4);
    expect(m.fins).toEqual(["a: recusado"]);
    expect(m.abertas).toEqual([]);
  });

  it("vencido diz que venceu, também quando já saiu da lista", async () => {
    for (const some of [false, true]) {
      const m = mundo();
      const l = await m.comUm();
      if (some) m.api.length = 0;
      else m.api[0].estado = "VENCIDO";
      await m.volta(l, 2);
      expect([m.fins, m.abertas]).toEqual([["a: venceu"], []]);
    }
  });

  it("resposta a pedido que não saiu daqui não abre nada", async () => {
    const m = mundo();
    const l = await m.comUm();
    const dele = m.api[0];
    m.api = [
      { id: "00000099-0000-4000-8000-000000000000", estado: "APROVADO", corpo: { chave: "00000099-0000-4000-9000-000000000000" } },
      { ...dele, id: "00000098-0000-4000-8000-000000000000", estado: "APROVADO" },
      dele,
    ];
    await m.volta(l, 2);
    expect([m.abertas, m.chamadas.filter((c) => c.includes("abrir"))]).toEqual([[], []]);
  });

  it("outra conta neste computador não manda, não ouve e não abre o pedido", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.quem = "pessoa-rui";
    m.chamadas.length = 0;
    await m.volta(l, 4);
    expect([m.chamadas, m.abertas]).toEqual([[], []]);
  });
});

describe("abrir", () => {
  it("o sim abre uma vez, com a marca no disco antes de chamar", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    let marcado: boolean | undefined;
    m.antes = async (c) => void (c.includes("abrir") && (marcado = m.disco![0].gasto && !m.abertas.length));
    await m.volta(l, 5);
    expect(marcado).toBe(true);
    expect([m.abertas, m.fins]).toEqual([["a"], ["a: abriu"]]);
    expect(m.chamadas.filter((c) => c.includes("abrir"))).toHaveLength(1);
  });

  it("qualquer resposta que não seja o 200 não abre, e nunca se repete", async () => {
    const m0 = mundo();
    const respostas = [{ tipo: "rede" } as const, m0.veio(500, {}), m0.veio(403, {}), m0.veio(409, { code: "SESSAO_PEDIDA_JA_RESOLVIDA", estado: "VENCIDO" }), m0.veio(200, {}), m0.veio(201, {}), m0.veio(429, {})];
    for (const r of respostas) {
      const m = mundo();
      const l = await m.comUm();
      m.api[0].estado = "APROVADO";
      m.troca.push({ comeco: "POST /ID/abrir", r });
      await m.volta(l, 6);
      l.recomecar();
      await m.volta(l, 2);
      expect(m.abertas, JSON.stringify(r)).toEqual([]);
      expect(m.chamadas.filter((c) => c.includes("abrir"))).toHaveLength(1);
      // O pedido segue na fila, e o clique daqui ainda o abre.
      expect((await m.clicar(l)).foi).toBe(true);
    }
  });

  it("o app que caiu depois da marca não abre de novo ao voltar", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.antes = (c) => (c.includes("abrir") ? new Promise(() => {}) : Promise.resolve());
    m.agora += 15_000;
    void l.olhar();
    await passo();
    expect(m.disco![0].gasto).toBe(true);
    m.antes = async () => {};
    const depois = m.ligar();
    await m.volta(depois, 4);
    expect(m.abertas).toEqual([]);
    expect(m.chamadas.filter((c) => c.includes("abrir"))).toHaveLength(1);
  });

  it("o pedido vivo atravessa o fechar do app e abre uma vez", async () => {
    const m = mundo();
    await m.comUm();
    m.api[0].estado = "APROVADO";
    const depois = m.ligar();
    await m.volta(depois, 3);
    expect(m.abertas).toEqual(["a"]);
  });

  it("sem a marca no disco nada abre de longe", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.discoFalha = true;
    await m.volta(l, 4);
    expect([m.abertas, m.chamadas.filter((c) => c.includes("abrir"))]).toEqual([[], []]);
  });

  it("o sim vale para o pedido que foi mandado: mudou ou saiu, não abre", async () => {
    for (const [fazer, fim] of [[(m: ReturnType<typeof mundo>) => m.fila.set("a", "outra coisa"), "mudou"], [(m: ReturnType<typeof mundo>) => m.fila.delete("a"), "saiu"]] as const) {
      const m = mundo();
      const l = await m.comUm();
      m.api[0].estado = "APROVADO";
      fazer(m);
      await m.volta(l, 3);
      expect([m.abertas, m.fins, m.api[0].estado]).toEqual([[], [`a: ${fim}`], "RECUSADO"]);
    }
  });

  it("desligar enquanto a resposta vem não abre", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.antes = async (c) => void (c.includes("abrir") && (m.quem = null));
    await m.volta(l, 3);
    expect([m.abertas, m.fins]).toEqual([[], ["a: desligou"]]);
  });
});

describe("quem chega primeiro vence", () => {
  it("o clique daqui gasta o pedido, avisa o Tenancy e abre", async () => {
    const m = mundo();
    const l = await m.comUm();
    expect(await m.clicar(l)).toEqual({ foi: true, valor: "abriu" });
    expect([m.abertas, m.api[0].estado]).toEqual([["a daqui"], "RECUSADO"]);
    m.api[0].estado = "APROVADO";
    await m.volta(l, 3);
    expect(m.abertas).toEqual(["a daqui"]);
  });

  it("o sim já abrindo segura o clique, e o clique já abrindo segura o sim", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    let soltar = (_: boolean) => {};
    m.abre = () => new Promise((r) => (soltar = r));
    await m.volta(l);
    expect(await m.clicar(l)).toEqual({ foi: false, porque: "abrindo" });
    soltar(true);
    await m.volta(l);
    expect(m.abertas).toEqual(["a"]);

    const n = mundo();
    const x = await n.comUm();
    let segue = () => {};
    const clique = x.daqui("a", () => new Promise<void>((r) => (segue = r)).then(() => n.abertas.push("daqui")));
    await passo();
    n.api[0].estado = "APROVADO";
    await n.volta(x, 3);
    segue();
    await clique;
    expect(n.abertas).toEqual(["daqui"]);
  });

  it("dois cliques juntos abrem uma", async () => {
    const m = mundo();
    const l = await m.comUm();
    const r = await Promise.all([m.clicar(l), m.clicar(l)]);
    expect(r.map((x) => x.foi)).toEqual([true, false]);
  });

  it("o Tenancy diz que já abriu: o clique não abre outra", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "ABERTO";
    expect(await m.clicar(l)).toEqual({ foi: false, porque: "ja-abriu" });
    expect(m.abertas).toEqual([]);
  });

  it("sem rede ou com o Tenancy calado, o clique abre em até 3 segundos, e o aviso vai depois", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.semRede = true;
    expect((await m.clicar(l)).foi).toBe(true);
    expect(m.api[0].estado).toBe("ESPERANDO");
    m.semRede = false;
    await m.volta(l, 2);
    expect(m.api[0].estado).toBe("RECUSADO");

    const n = mundo();
    const x = await n.comUm();
    const esperas: number[] = [];
    n.esperar = async (ms) => void esperas.push(ms);
    n.antes = () => new Promise(() => {});
    expect((await n.clicar(x)).foi).toBe(true);
    expect(esperas).toEqual([3_000]);
  });

  it("o pedido cuja resposta se perdeu também sai do Tenancy depois do clique", async () => {
    const m = mundo();
    m.troca.push({ comeco: "POST /", r: { tipo: "rede" }, grava: true });
    const l = await m.comUm();
    await m.clicar(l);
    await m.volta(l, 4);
    expect([m.api[0].estado, m.abertas]).toEqual(["RECUSADO", ["a daqui"]]);
  });
});

describe("desligar e falhar", () => {
  it("desligar retira os vivos uma vez, e nada mais sai nem abre", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.quem = null;
    await l.desligar();
    expect([m.api[0].estado, m.disco![0].fim]).toEqual(["RECUSADO", "desligou"]);
    m.chamadas.length = 0;
    m.fila.set("b", "outro");
    await m.volta(l, 3);
    expect(m.chamadas).toEqual([]);
    // Ligar de novo não manda o que ficou na fila.
    m.quem = "pessoa-lia";
    l.recomecar();
    await m.volta(l, 3);
    expect(m.chamadas).toEqual([]);
  });

  it("sem rede a pergunta se espaça até um minuto, e volta quando a rede volta", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.semRede = true;
    m.chamadas.length = 0;
    await m.volta(l, 40);
    expect(m.chamadas.length).toBeGreaterThan(5);
    expect(m.chamadas.length).toBeLessThan(15);
    expect(l.ver()).toHaveLength(1);
    m.semRede = false;
    m.api[0].estado = "APROVADO";
    l.acordou();
    await m.volta(l);
    expect(m.abertas).toEqual(["a"]);
  });

  it("a sessão da pessoa que caiu no meio não perde nem duplica", async () => {
    const m = mundo();
    m.troca.push({ comeco: "POST /", r: { tipo: "sem-sessao" } });
    const l = await m.comUm();
    await m.volta(l, 2);
    expect([m.api.length, l.ver().length]).toEqual([1, 1]);
  });

  it("disco com lixo começa do zero; a fila que não se lê não mexe em nada", async () => {
    const m = mundo();
    expect(m.ligar([{ chave: "x" }, null, 3]).ver()).toEqual([]);
    expect(m.ligar("torto").ver()).toEqual([]);
    const l = await m.comUm();
    m.filaQuebrada = true;
    await m.volta(l, 2);
    expect(l.ver()[0].fim).toBeNull();
  });

  it("trocou a pessoa, a conta recomeça: o que nasceu com a outra, ou sem ninguém, não sai", async () => {
    const m = mundo();
    const l = m.ligar();
    await m.volta(l, 2);
    m.quem = null;
    await m.volta(l);
    m.fila.set("sem ninguém", "faça");
    await m.volta(l, 2);
    m.quem = "pessoa-rui";
    await m.volta(l, 3);
    m.quem = "pessoa-lia";
    await m.volta(l, 3);
    expect(m.chamadas).toEqual([]);
    m.fila.set("dela", "faça");
    await m.volta(l, 2);
    expect(m.api.map((p) => p.corpo.titulo)).toEqual(["dela"]);
  });
});
