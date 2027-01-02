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

  it("desligar enquanto a resposta vem não abre", async () => {
    const m = mundo();
    const l = await m.comUm();
    m.api[0].estado = "APROVADO";
    m.antes = async (c) => void (c.includes("abrir") && (m.quem = null));
    await m.volta(l, 3);
    expect([m.abertas, m.fins]).toEqual([[], ["a: desligou"]]);
  });
});
