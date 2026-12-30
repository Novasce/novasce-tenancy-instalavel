// A fila inteira do Para continuar e dos Envios: a ordem, as conferências, a
// espera, a resposta colada, os outros brains e o desfazer de cada gravação.
import { describe, expect, it } from "vitest";
import {
  ArquivosNaMemoria,
  abrirPasta,
  agoraNoFuso,
  arranjar,
  blocosDaMensagem,
  conferenciaFeita,
  copiarPrompt,
  corpoDaResposta,
  desfazerEnviei,
  desfazerGravacoes,
  desfazerResposta,
  destravar,
  diasDesde,
  enviei,
  fecharEnvio,
  gravarResposta,
  hojeNoFuso,
  informarDia,
  juntarResposta,
  lerConferencias,
  lerEnvio,
  lerLeia,
  lerOrdem,
  listarEnvios,
  montarBrains,
  motivoDaEspera,
  pedeResposta,
  resumir,
  sozinha,
  textoDaResposta,
  tirarDaOrdem,
  venceu,
  voltarParaAEspera,
  type Arquivos,
} from "../src/index";
import type { Caso } from "./ler-casos";

const todos = import.meta.glob<Caso>("../../../casos-de-prova/{continuar,envios}/*.json", { eager: true, import: "default" });
const caso = (id: string) => Object.values(todos).find((c) => c.id === id)!;
const agoraDe = (c: Caso) => agoraNoFuso(Date.parse(c.relogio), c.fuso);

const B = "/home/lia/Brain";
const ORDEM = `${B}/continuar/a-continuar/ORDEM.txt`;

/** As mãos com alguém gravando logo depois de uma leitura do app. */
function comAlguem(a: ArquivosNaMemoria, noMeio: () => void): Arquivos {
  const outro = Object.create(a) as ArquivosNaMemoria;
  outro.lerDentro = (raiz, caminho) => {
    const t = a.lerDentro(raiz, caminho);
    noMeio();
    return t;
  };
  return outro;
}

describe("a ordem", () => {
  it("CP-CON-11 arranja as pastas nos grupos e tira a próxima", () => {
    const c = caso("CP-CON-11");
    const blocos = arranjar(c.entrada.pastas, lerOrdem(c.entrada.ordem));
    expect(blocos).toEqual(c.esperado.blocos);
    const r = resumir(blocos, () => true);
    expect(r.destaque).toBe(c.esperado.destaque);
    expect(r.depois).toEqual(c.esperado.depois);
  });

  it("sem arquivo, tudo fica Sem grupo na ordem que veio; a próxima pula a que não abre", () => {
    const blocos = arranjar(["a", "b"], lerOrdem(""));
    expect(blocos).toEqual([{ grupo: null, itens: ["a", "b"] }]);
    expect(resumir(blocos, (x) => x === "b").destaque).toBe("b");
    expect(resumir(blocos, () => false).destaque).toBe("a");
    expect(resumir([], () => true)).toEqual({ destaque: null, depois: [] });
  });

  it("centenas de pastas com acento em NFC e NFD: cada uma aparece uma vez, com o nome do disco", () => {
    const nomes = Array.from({ length: 600 }, (_, i) => `2026-11-20 Ação ${i % 40} - peça ${i}`.normalize(i % 2 ? "NFC" : "NFD"));
    const ordem = ["## Ação", ...nomes.slice(0, 300).map((n) => n.normalize(n.length % 2 ? "NFC" : "NFD"))].join("\r\n");
    const blocos = arranjar(nomes, lerOrdem(ordem));
    expect(blocos.flatMap((b) => b.itens).sort()).toEqual([...nomes].sort());
    expect(blocos.map((b) => b.grupo)).toEqual(["Ação"]);
  });
});

describe("as conferências", () => {
  it("CP-CON-12 lê a data, a hora e o que conferir", () => {
    const c = caso("CP-CON-12");
    const lidas = lerConferencias(c.entrada.ordem, agoraDe(c));
    expect(lidas).toEqual(c.esperado.conferencias);
    expect(lidas.filter((x) => venceu(x, agoraDe(c))).map((x) => x.linha)).toEqual(c.esperado.vencidas);
  });

  it("CP-CON-13 tira só a linha, e o resto fica byte a byte", () => {
    const c = caso("CP-CON-13");
    for (const [i, v] of c.entrada.variantes.entries()) expect(tirarDaOrdem(v.linha, v.texto), v.nome).toBe(c.esperado.variantes[i].texto);
  });

  it("Fiz com outra sessão gravando no meio: a gravação dela fica, e o desfazer não passa por cima", async () => {
    const a = new ArquivosNaMemoria({ [ORDEM]: "CONFERIR já: x\n\n## G\numa\n" });
    let vez = 0;
    const g = await conferenciaFeita(comAlguem(a, () => void (vez++ === 0 && a.gravar(ORDEM, "CONFERIR já: x\n\n## G\numa\nduas\n"))), B, "CONFERIR já: x");
    expect(a.ler(ORDEM)).toBe("\n## G\numa\nduas\n");
    expect(await conferenciaFeita(a, B, "CONFERIR já: x")).toBeNull();
    a.gravar(ORDEM, "\n## G\numa\nduas\ntrês\n");
    expect(await desfazerGravacoes(a, [g!])).toBe(false);
    expect(a.ler(ORDEM)).toContain("três");
    a.gravar(ORDEM, g!.depois);
    expect(await desfazerGravacoes(a, [g!])).toBe(true);
    expect(a.ler(ORDEM)).toBe("CONFERIR já: x\n\n## G\numa\nduas\n");
  });

  it("dois Fiz ao mesmo tempo: as duas linhas saem", async () => {
    const a = new ArquivosNaMemoria({ [ORDEM]: "CONFERIR já: x\nCONFERIR já: y\n\n## G\numa\n" });
    const mao: Arquivos = Object.create(a, { lerDentro: { value: async (r: string, p: string) => (await null, a.lerDentro(r, p)) } });
    await Promise.all(["CONFERIR já: x", "CONFERIR já: y"].map((l) => conferenciaFeita(mao, B, l)));
    expect(a.ler(ORDEM)).toBe("\n## G\numa\n");
  });

  it("ordem com letra que não se lê não é regravada", async () => {
    const a = new ArquivosNaMemoria({ [ORDEM]: "CONFERIR já: x\n\uFFFD\n" });
    await expect(conferenciaFeita(a, B, "CONFERIR já: x")).rejects.toThrow("UTF-8");
    expect(a.ler(ORDEM)).toContain("CONFERIR");
  });
});

describe("em espera", () => {
  it("CP-CON-14 diz o motivo e destrava com volta", async () => {
    const c = caso("CP-CON-14");
    expect(c.entrada.leias.map((l: string) => motivoDaEspera(lerLeia(l)))).toEqual(c.esperado.motivos);
    for (const [i, v] of c.entrada.variantes.entries()) {
      const e = c.esperado.variantes[i];
      const a = new ArquivosNaMemoria(v.arquivos);
      const d = await destravar(a, c.entrada.brain, v.pasta);
      expect({ pasta: d.para, trocou: d.gravacao !== null }, v.nome).toEqual({ pasta: e.pasta, trocou: e.trocou });
      expect(a.ler(`${e.pasta}/prompt.txt`), v.nome).toBe(e.prompt);
      expect(await voltarParaAEspera(a, c.entrada.brain, d), v.nome).toBe(true);
      expect(a.todos(), v.nome).toEqual(v.arquivos);
    }
  });

  it("pedido mexido depois do Destravou: a pasta volta, e o texto novo fica", async () => {
    const c = caso("CP-CON-14");
    const v = c.entrada.variantes[0];
    const a = new ArquivosNaMemoria(v.arquivos);
    const d = await destravar(a, B, v.pasta);
    a.gravar(`${d.para}/prompt.txt`, "Mudei.\n");
    expect(await voltarParaAEspera(a, B, d)).toBe(false);
    expect(a.ler(`${v.pasta}/prompt.txt`)).toBe("Mudei.\n");
  });

  it("os dias em espera e o pedido de abrir sozinha", () => {
    expect(diasDesde("2026-11-10", "2026-11-27")).toBe(17);
    expect(diasDesde(null, "2026-11-27")).toBeNull();
    expect(sozinha(lerLeia("SOZINHA: usa a porta do ensaio\n"))).toBe("usa a porta do ensaio");
    expect(sozinha(lerLeia("SOZINHA\n"))).toBe("sem outra sessão rodando");
    expect(sozinha(lerLeia("ONDE PAROU\nNada.\n"))).toBeNull();
  });
});

describe("a resposta colada", () => {
  const P = `${B}/continuar/a-continuar/2026-11-26 Ateliê - capa`;

  it("CP-CON-15 grava com a data e vai embaixo do prompt", async () => {
    const c = caso("CP-CON-15");
    expect(c.entrada.pede.map(pedeResposta)).toEqual(c.esperado.pede);
    expect(textoDaResposta(c.entrada.corpo, agoraDe(c))).toBe(c.esperado.arquivo);
    expect(corpoDaResposta(c.esperado.arquivo)).toBe(c.esperado.corpo);
    expect(juntarResposta(c.entrada.prompt, c.esperado.arquivo)).toBe(c.esperado.junto);
    expect(juntarResposta(c.entrada.prompt, null)).toBe(c.entrada.prompt);

    const a = new ArquivosNaMemoria({ [`${P}/prompt.txt`]: c.entrada.prompt });
    const g = await gravarResposta(a, B, P, null, c.entrada.corpo, agoraDe(c));
    expect(a.ler(`${P}/resposta.txt`)).toBe(c.esperado.arquivo);
    expect(await copiarPrompt(a, B, P)).toBe(c.esperado.junto);
    let enviado = "";
    const r = await abrirPasta(a, { brain: B, pasta: P, app: "Tenancy", cliExiste: async () => true, iniciar: async (t) => ((enviado = t), true) });
    expect(enviado.endsWith(c.esperado.junto)).toBe(true);
    expect(a.ler(`${r.pasta}/prompt.txt`)).toBe(c.entrada.prompt);
    expect(await desfazerResposta(a, B, P, g!)).toBe(false);
  });

  it("arquivo mudado por fora não se atropela; vazio apaga; desfazer devolve o de antes", async () => {
    const a = new ArquivosNaMemoria({ [`${P}/prompt.txt`]: "Siga.\n", [`${P}/resposta.txt`]: "de outra sessão\n" });
    expect(await gravarResposta(a, B, P, null, "minha", "2026-11-27T10:00")).toBeNull();
    expect(a.ler(`${P}/resposta.txt`)).toBe("de outra sessão\n");
    const g = await gravarResposta(a, B, P, "de outra sessão\n", "  \n", "2026-11-27T10:00");
    expect(a.existe(`${P}/resposta.txt`)).toBe(false);
    expect(await desfazerResposta(a, B, P, g!)).toBe(true);
    expect(a.ler(`${P}/resposta.txt`)).toBe("de outra sessão\n");
  });

  it("pasta que sumiu não renasce por causa da resposta", async () => {
    const a = new ArquivosNaMemoria({ [`${B}/x`]: "" });
    await expect(gravarResposta(a, B, P, null, "oi", "2026-11-27T10:00")).rejects.toThrow("mudou de lugar");
    expect(a.existe(P)).toBe(false);
  });

  it("prompt e resposta juntos passam do limite: não abre nem move", async () => {
    const a = new ArquivosNaMemoria({ [`${P}/prompt.txt`]: "a".repeat(200 * 1024), [`${P}/resposta.txt`]: "b".repeat(60 * 1024) });
    const r = await abrirPasta(a, { brain: B, pasta: P, app: "Tenancy", cliExiste: async () => true, iniciar: async () => true });
    expect(r).toEqual({ abriu: false, motivo: "prompt-grande", pasta: P });
  });
});

describe("os outros brains", () => {
  it("CP-CON-16 lê a tabela e fica só com quem tem fila", async () => {
    const c = caso("CP-CON-16");
    expect(await montarBrains(new ArquivosNaMemoria(c.entrada.arquivos, c.entrada.links), c.entrada)).toEqual(c.esperado.brains);
  });

  it("sem a tabela, ou com um atalho para fora no lugar dela, ficam a casa e os espaços", async () => {
    const p = { brain: B, espacos: ["/home/lia/Espaços/Ateliê"], home: "/home/lia" };
    const so = [{ nome: "Brain", pasta: B }, { nome: "Ateliê", pasta: "/home/lia/Espaços/Ateliê" }];
    expect(await montarBrains(new ArquivosNaMemoria({}), p)).toEqual(so);
    const fora = new ArquivosNaMemoria({ "/etc/x.md": "Brains: y.md\n" }, { [`${B}/_meta/grupos.md`]: "/etc/x.md" });
    expect(await montarBrains(fora, p)).toEqual(so);
  });
});

describe("os envios", () => {
  it("CP-ENV-08 desfaz o Enviei", async () => {
    const c = caso("CP-ENV-08");
    for (const [i, v] of c.entrada.variantes.entries()) {
      const a = new ArquivosNaMemoria(v.arquivos);
      const r = await enviei(a, c.entrada.pasta, hojeNoFuso(c.relogio, c.fuso));
      expect(r.pasta, v.nome).toBe(c.esperado.foiPara);
      if (v.mudar) a.gravar(`${r.pasta}/enviado-em.txt`, v.mudar);
      await desfazerEnviei(a, c.entrada.pasta, r);
      expect(a.existe(r.pasta), v.nome).toBe(false);
      expect(a.ler(`${c.entrada.pasta}/enviado-em.txt`), v.nome).toBe(c.esperado.variantes[i].data);
    }
  });

  it("CP-ENV-09 não conta o que não sai como anexo", async () => {
    const c = caso("CP-ENV-09");
    expect((await lerEnvio(new ArquivosNaMemoria(c.entrada.arquivos), c.entrada.pasta)).anexos).toEqual(c.esperado.anexos);
  });

  it("pasta que sumiu: Enviei, o dia e o fechar dizem, e nada nasce no lugar", async () => {
    const a = new ArquivosNaMemoria({ [`${B}/x`]: "" });
    await expect(enviei(a, `${B}/envios/a-enviar/2026-11-26 Lia - x`, "2026-11-27", true)).rejects.toThrow("mudou de lugar");
    expect(await informarDia(a, `${B}/envios/aguardando-resposta/2026-11-26 Lia - x`, "2026-11-26", "2026-11-27")).toEqual({ recusa: "a pasta mudou de lugar" });
    await expect(fecharEnvio(a, `${B}/envios/aguardando-resposta/2026-11-26 Lia - x`)).rejects.toThrow("mudou de lugar");
    expect(Object.keys(a.todos())).toEqual([`${B}/x`]);
  });

  it("lista os três estados: o que espera há mais tempo primeiro, e os 60 enviados mais novos", async () => {
    const inicial: Record<string, string> = {};
    for (let i = 1; i <= 300; i++) inicial[`${B}/envios/enviados/2026-10-01 Lia - aviso ${i}/LEIA.txt`] = "";
    inicial[`${B}/envios/aguardando-resposta/2026-11-01 Rui - b/enviado-em.txt`] = "2026-11-20\n";
    inicial[`${B}/envios/aguardando-resposta/2026-11-02 Ana - a/enviado-em.txt`] = "2026-11-10\r\n";
    inicial[`${B}/envios/aguardando-resposta/2026-11-03 Bia - c/enviado-em.txt`] = "ontem\n";
    inicial[`${B}/envios/a-enviar/2026-11-03 Bia - d/mensagem.txt`] = "Oi\n";
    inicial[`${B}/envios/a-enviar/LEIA-ME.txt`] = "solto";
    const l = await listarEnvios(new ArquivosNaMemoria(inicial), [B]);
    expect(l["a-enviar"].map((e) => e.pessoa)).toEqual(["Bia"]);
    expect(l["aguardando-resposta"].map((e) => [e.pessoa, e.enviadaEm, e.dataIlegivel])).toEqual([["Ana", "2026-11-10", false], ["Rui", "2026-11-20", false], ["Bia", null, true]]);
    expect(l.enviados).toHaveLength(60);
    expect(l.enviados[0].assunto).toBe("aviso 300");
    expect(l.quantosEnviados).toBe(300);
  });

  it("mensagem com CRLF separa os blocos sem sobrar \\r", () => {
    expect(blocosDaMensagem("MENSAGEM 1\r\n-----\r\nOi!\r\nTudo?\r\n\r\nMENSAGEM 2\r\nSexta.\r\n")).toEqual([
      { titulo: "Mensagem 1", texto: "Oi!\nTudo?" },
      { titulo: "Mensagem 2", texto: "Sexta." },
    ]);
  });
});
