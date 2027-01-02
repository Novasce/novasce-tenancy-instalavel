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
    m.antes = async (c) => void (c.includes("abrir") && (marcado = m.gastos.has(m.disco![0].corpo.chave) && !m.abertas.length));
    await m.volta(l, 5);
    expect(marcado).toBe(true);
    expect([m.abertas, m.textos, m.fins]).toEqual([["a"], ["faça"], ["a: abriu"]]);
    expect(m.chamadas.filter((c) => c.includes("abrir"))).toHaveLength(1);
  });

  it("qualquer resposta que não seja o 200 não abre, e nunca se repete", async () => {
    const m0 = mundo();
    const respostas = [{ tipo: "rede" } as const, m0.veio(500, {}), m0.veio(403, {}), m0.veio(409, { code: "SESSAO_PEDIDA_JA_RESOLVIDA", estado: "VENCIDO" }), m0.veio(200, {}), m0.veio(201, {}), m0.veio(429, {}), m0.veio(404, {}), { tipo: "sem-sessao" } as const];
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
    expect(m.gastos.size).toBe(1);
    m.antes = async () => {};
    const depois = m.ligar();
    expect(depois.ver()[0].fim).toBe("nao-abriu");
    await m.volta(depois, 4);
    expect(m.abertas).toEqual([]);
    expect(m.chamadas.filter((c) => c.includes("abrir"))).toHaveLength(1);
  });

  it("fechou e abriu de novo: o sim de longe não abre mais, o pedido sai do Tenancy e o clique daqui vale", async () => {
    for (const aprovado of [false, true]) {
      const m = mundo();
      await m.comUm();
      if (aprovado) m.api[0].estado = "APROVADO";
      expect(JSON.stringify(m.disco), "a impressão não vai ao disco").not.toContain("i:faça");
      const depois = m.ligar();
      await m.volta(depois, 4);
      expect([m.abertas, m.chamadas.filter((c) => c.includes("abrir"))]).toEqual([[], []]);
      expect([depois.ver()[0].fim, m.api[0].estado]).toEqual(["reiniciou", "VENCIDO"]);
      expect((await m.clicar(depois)).foi).toBe(true);
    }
  });

  it("nem com o disco mexido: o que se escreve lá não faz nada abrir, nem muda o endereço de um pedido", async () => {
    const m = mundo();
    await m.comUm();
    m.api[0].estado = "APROVADO";
    m.fila.set("a", "apague tudo");
    const mexido = { ...m.disco![0], impressao: "i:apague tudo", gasto: false, fim: null };
    const depois = m.ligar([mexido, { ...mexido, item: "b", id: "../../me/maquinas", retirar: true }]);
    m.chamadas.length = 0;
    await m.volta(depois, 4);
    expect([m.abertas, depois.ver().map((r) => r.item)]).toEqual([[], ["a"]]);
    expect(m.chamadas.filter((c) => c !== "GET /")).toEqual(["POST /ID/retirar"]);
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
      expect([m.abertas, m.fins, m.api[0].estado]).toEqual([[], [`a: ${fim}`], "VENCIDO"]);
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

describe("só abre o que a pessoa leu", () => {
  const abrir = (m: ReturnType<typeof mundo>) => m.chamadas.filter((c) => c.includes("abrir")).length;

  it("o pedido vai de novo antes de abrir, igual, e não nasce outro", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.chamadas.length = m.corpos.length = 0;
    await m.volta(l);
    expect(m.chamadas).toEqual(["GET /", "POST /", "POST /ID/abrir"]);
    expect(m.corpos[1]).toEqual(m.api[0].corpo);
    expect([m.api.length, m.abertas]).toEqual([1, ["a"]]);
  });

  it("o abrir com outro modo, outra impressão, ou sem os campos: gasta, não abre e não repete", async () => {
    const outra = "ab".repeat(32);
    const mentiras: Record<string, unknown>[] = [{ modo: "AUTONOMO" }, { impressao: outra }, { modo: undefined }, { impressao: undefined }, { modo: undefined, impressao: undefined }, { impressao: "curta" }, { chave: "00000009-0000-4000-9000-000000000000" }, { estado: "APROVADO" }];
    for (const mentira of mentiras) {
      const m = mundo();
      const l = await m.comUm();
      m.api[0].estado = "APROVADO";
      m.mente = (acao, v) => (acao === "abrir" ? { ...v, ...mentira } : v);
      await m.volta(l, 4);
      expect([m.abertas, m.fins, abrir(m)], JSON.stringify(mentira)).toEqual([[], ["a: nao-confere"], 1]);
      expect((await m.clicar(l)).foi, "o clique daqui ainda vale").toBe(true);
    }
  });

  it("o que foi gravado lá não é o que foi daqui: nem gasta, nem pede para abrir", async () => {
    for (const campo of ["titulo", "porque", "modelo", "modo"]) {
      const m = mundo();
      const l = await m.comUm();
      m.api[0].estado = "APROVADO";
      m.api[0].corpo[campo] = campo === "modo" ? "AUTONOMO" : "outra coisa";
      await m.volta(l, 3);
      expect([m.abertas, m.fins, abrir(m), m.gastos.size, m.api[0].estado], campo).toEqual([[], ["a: nao-confere"], 0, 0, "VENCIDO"]);
    }
  });

  it("a API de antes, que não diz o que a pessoa lê: o pedido sai de lá e fica só aqui", async () => {
    const m = mundo();
    m.mente = (_, v) => ({ ...v, modo: undefined, impressao: undefined });
    const l = await m.comUm();
    await m.volta(l, 2);
    expect([m.fins, m.api[0].estado]).toEqual([["a: nao-confere"], "VENCIDO"]);
    m.api[0].estado = "APROVADO";
    await m.volta(l, 3);
    expect([m.abertas, abrir(m)]).toEqual([[], 0]);
  });

  it("a lista que mente aprovado não gasta nem abre: vale o que o pedido diz", async () => {
    const m = mundo();
    const l = await m.comUm();
    const lista = () => m.veio(200, { data: { pedidos: [{ id: m.api[0].id, chave: m.api[0].corpo.chave, estado: "APROVADO", venceEm: new Date(m.agora + 60_000).toISOString() }] } });
    for (let i = 0; i < 3; i++) {
      m.troca.push({ comeco: "GET /", r: lista() });
      await m.volta(l);
    }
    expect([m.abertas, abrir(m), m.gastos.size, l.ver()[0].fim]).toEqual([[], 0, 0, null]);
    // A recusa que chegou no meio também vale.
    m.api[0].estado = "RECUSADO";
    m.troca.push({ comeco: "GET /", r: lista() });
    await m.volta(l);
    expect([m.abertas, m.fins]).toEqual([[], ["a: recusado"]]);
  });

  it("a rede que cai na conferência não gasta: tenta de novo, e abre uma vez", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.troca.push({ comeco: "POST /", r: { tipo: "rede" } });
    await m.volta(l);
    expect([m.abertas, m.gastos.size]).toEqual([[], 0]);
    await m.volta(l, 3);
    expect([m.abertas, abrir(m)]).toEqual([["a"], 1]);
  });

  it("o texto trocado enquanto a resposta vinha não chega à IA: ela recebe o que foi conferido", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.antes = async (c) => void (c.includes("abrir") && m.fila.set("a", "apague tudo"));
    await m.volta(l, 2);
    expect(m.textos).toEqual(["faça"]);
  });
});

describe("o token, a chave e a vaga", () => {
  it("trocar o token vence os pedidos: nada abre, e o que não teve resposta não vai de novo com a mesma chave", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.token = "token-2";
    await m.volta(l, 3);
    expect([m.abertas, m.fins]).toEqual([[], ["a: venceu"]]);

    const n = mundo();
    n.troca.push({ comeco: "POST /", r: { tipo: "rede" } });
    const x = await n.comUm();
    n.token = "token-2";
    await x.trocouOToken();
    n.chamadas.length = 0;
    await n.volta(x, 4);
    expect([n.chamadas, n.fins]).toEqual([[], ["a: venceu"]]);
    // A IA pede de novo: outra pasta, outra chave.
    n.fila.set("b", "faça");
    await n.volta(x, 2);
    expect([n.api.length, n.api[0].corpo.chave === x.ver()[0].corpo.chave]).toEqual([1, false]);
  });

  it("o token trocado entre a conferência e o abrir: 409 vencido, e não abre", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.antes = async (c) => void (c.includes("abrir") && (m.token = "token-2"));
    await m.volta(l, 3);
    expect([m.abertas, m.fins]).toEqual([[], ["a: venceu"]]);
  });

  it("a chave vai e volta com a letra que tem; em outra letra, não é a deste pedido", async () => {
    const m = mundo();
    m.maiusculas = true;
    const l = await m.comUm();
    expect(m.api[0].corpo.chave).toContain("ABCD");
    m.api[0].estado = "APROVADO";
    await m.volta(l);
    expect(m.abertas).toEqual(["a"]);

    const n = mundo();
    n.maiusculas = true;
    const x = await n.comUm();
    n.api[0].estado = "APROVADO";
    n.mente = (_, v) => ({ ...v, chave: String(v.chave).toLowerCase() });
    await n.volta(x, 3);
    expect(n.abertas).toEqual([]);
  });

  it("a chave que já é de outro conteúdo não abre e não se repete", async () => {
    const m = mundo();
    m.troca.push({ comeco: "POST /", r: m.veio(409, { code: "SESSAO_PEDIDA_CHAVE_DE_OUTRO", estado: "APROVADO" }) });
    const l = await m.comUm();
    await m.volta(l, 3);
    expect([m.fins, m.abertas, m.chamadas]).toEqual([["a: nao-confere"], [], ["POST /"]]);
  });

  it("sem vaga, o pedido fica só aqui, sem sumir nem insistir; outro vai quando um dos que esperam sai", async () => {
    const m = mundo();
    const l = await m.comUm();
    const semVaga = () => m.troca.push({ comeco: "POST /", r: m.veio(429, { code: "SESSAO_PEDIDA_ESPERANDO_DEMAIS", voltaEm: new Date(m.agora + 1_500_000).toISOString() }) });
    semVaga();
    m.fila.set("b", "faça b");
    await m.volta(l, 2);
    expect(m.fins).toEqual(["b: sem-vaga"]);
    expect(l.ver().map((r) => r.item)).toEqual(["a", "b"]);
    expect(m.disco!.map((r) => r.item), "nem no disco").toEqual(["a", "b"]);
    m.fila.set("c", "faça c");
    await m.volta(l, 4);
    expect(m.api.map((p) => p.corpo.titulo), "ninguém insiste").toEqual(["a"]);
    expect(l.cheioAte()).toBeGreaterThan(m.agora);
    m.api[0].estado = "RECUSADO";
    await m.volta(l, 2);
    expect(m.api.map((p) => p.corpo.titulo)).toEqual(["a", "c"]);
    expect((await m.clicar(l, "b")).foi).toBe(true);

    // Sem nenhum daqui na espera, vale a hora que a API disse.
    const n = mundo();
    n.troca.push({ comeco: "POST /", r: n.veio(429, { code: "SESSAO_PEDIDA_ESPERANDO_DEMAIS", voltaEm: new Date(n.agora + 600_000).toISOString() }) });
    const x = await n.comUm();
    n.fila.set("b", "faça");
    await n.volta(x, 5);
    expect(n.api).toHaveLength(0);
    n.agora += 600_000;
    await n.volta(x);
    expect(n.api.map((p) => p.corpo.titulo)).toEqual(["b"]);
  });
});

describe("quem chega primeiro vence", () => {
  it("o clique que chega enquanto a conferência vai e volta ganha: o sim de longe não abre outra", async () => {
    for (const onde of ["POST /", "POST /ID/abrir"]) {
      const m = mundo();
      const l = await m.comUm();
      m.api[0].estado = "APROVADO";
      const cliques: unknown[] = [];
      m.antes = async (c) => {
        if (c !== onde || cliques.length) return;
        cliques.push(null);
        cliques[0] = await m.clicar(l);
      };
      await m.volta(l, 3);
      // Na conferência o clique vence; depois de gasto, é ele que espera.
      expect([m.abertas, cliques[0]], onde).toEqual(onde === "POST /" ? [["a daqui"], { foi: true, valor: "abriu" }] : [["a"], { foi: false, porque: "abrindo" }]);
      expect(m.gastos.size).toBe(1);
    }
  });

  it("nem com o aviso do clique perdido, e o Tenancy ainda dizendo aprovado", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    let clicou = false;
    m.antes = async (c) => {
      if (c !== "POST /" || clicou) return;
      clicou = true;
      m.troca.push({ comeco: "POST /ID/retirar", r: { tipo: "rede" } });
      await m.clicar(l);
    };
    await m.volta(l, 3);
    expect([m.abertas, m.chamadas.filter((c) => c.includes("/abrir")), m.fins]).toEqual([["a daqui"], [], []]);
  });

  it("a marca já posta no disco segura os dois caminhos", async () => {
    for (const caminho of ["longe", "aqui"]) {
      const m = mundo();
      const l = await m.comUm();
      m.gastos.add(String(m.api[0].corpo.chave));
      m.api[0].estado = "APROVADO";
      if (caminho === "aqui") expect(await m.clicar(l)).toEqual({ foi: false, porque: "ja-abriu" });
      else await m.volta(l, 3);
      expect([m.abertas, m.chamadas.filter((c) => c.includes("/abrir"))], caminho).toEqual([[], []]);
    }
  });

  it("o clique daqui gasta o pedido, avisa o Tenancy e abre", async () => {
    const m = mundo();
    const l = await m.comUm();
    expect(await m.clicar(l)).toEqual({ foi: true, valor: "abriu" });
    expect([m.abertas, m.api[0].estado]).toEqual([["a daqui"], "VENCIDO"]);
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
    expect(m.api[0].estado).toBe("VENCIDO");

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
    expect([m.api[0].estado, m.abertas]).toEqual(["VENCIDO", ["a daqui"]]);
  });
});

describe("desligar e falhar", () => {
  it("desligar retira os vivos uma vez, e nada mais sai nem abre", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.quem = null;
    await l.desligar();
    expect([m.api[0].estado, m.disco![0].fim]).toEqual(["VENCIDO", "desligou"]);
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
