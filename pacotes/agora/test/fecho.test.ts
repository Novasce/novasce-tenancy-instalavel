// Fechar o dia, só o aparelho: o plano de AgoraTests.
import { describe, expect, it } from "vitest";
import { fraseDoFecho, planoDoFecho, type SessaoNoFecho } from "../src";

const s = (id: string, situacao: SessaoNoFecho["situacao"]): SessaoNoFecho => ({ id, nome: `Peça ${id}`, situacao, motor: "Claude" });

describe("fechar o dia", () => {
  it("o que faz vem marcado, o que fica só informa, e quem trabalha segue", () => {
    const p = planoDoFecho({
      sessoes: [s("2", "trabalhando"), s("3", "pronta"), s("6", "parada"), s("8", "esperando"), s("9", "pediu-permissao"), s("7", "terminal")],
      notasSemVersao: 6,
      foraDaPrincipal: [{ repo: "atelie-site", branch: "peca-1", commits: 4 }],
      enviosASair: 1,
    });
    expect(p.faz.map((l) => [l.titulo, l.apoio, l.acao])).toEqual([
      ["Fechar Peça 3", "Pronta para continuar.", { tipo: "fechar", sessao: "3" }],
      ["Deixar pronta para continuar: Peça 6", "Parada, ainda não está pronta para continuar.", { tipo: "pedir-passagem", sessao: "6" }],
      ["Deixar pronta para continuar: Peça 8", "Espera você. Ao ficar pronta para continuar, a sessão anota onde parou.", { tipo: "pedir-passagem", sessao: "8" }],
    ]);
    expect(p.fica.map((l) => [l.titulo, l.apoio])).toEqual([
      ["Espera a sua resposta: Peça 9", "Pediu permissão: responda na sessão."],
      ["Suas notas têm 6 arquivos sem versão salva", "Peça à sua IA para conferir e salvar."],
      ["Fora da principal, fica: atelie-site", "peca-1, 4 versões salvas que a versão principal não tem."],
      ["1 envio a sair", "Mandar é com você."],
    ]);
    expect(p.rodando.map((x) => x.id)).toEqual(["2"]);
  });

  it("nada aberto, nada a fazer", () => {
    expect(planoDoFecho({ sessoes: [], notasSemVersao: 0, foraDaPrincipal: [], enviosASair: 0 })).toEqual({ faz: [], fica: [], rodando: [] });
    expect(planoDoFecho({ sessoes: [], notasSemVersao: 1, foraDaPrincipal: [{ repo: "a", branch: "b", commits: 1 }], enviosASair: 2 }).fica.map((l) => l.titulo + l.apoio)).toEqual([
      "Suas notas têm 1 arquivo sem versão salvaPeça à sua IA para conferir e salvar.",
      "Fora da principal, fica: ab, 1 versão salva que a versão principal não tem.",
      "2 envios a sairMandar é com você.",
    ]);
  });

  it("a frase do botão", () => {
    expect(fraseDoFecho(4, 3)).toBe("Arrumar este computador faz os 4 marcados e deixa os 3 rodando.");
    expect(fraseDoFecho(1, 1)).toBe("Arrumar este computador faz o marcado e deixa 1 rodando.");
    expect(fraseDoFecho(0, 0)).toBe("Nada marcado para fazer neste computador.");
  });
});
