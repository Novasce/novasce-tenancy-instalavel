// O que AgoraTests cobra no Mac, com a linha da pessoa no lugar da frente.
import { describe, expect, it } from "vitest";
import { TODAS } from "@novasce/tenancy";
import { agrupar, contaPorLinha, ETAPAS, foraDaLinha, item, LIMITE_DA_LISTA, ordemDaTela, ordenar, porEtapa, primario, ROTULO_DA_ETAPA, titulo, visiveis } from "../src";
import { as, linhas, sexta } from "./cena";

const ids = (l: { id: string }[]) => l.map((i) => i.id);

describe("a ordem do Agora", () => {
  it("três etapas: destravar (o merge antes da permissão), dinheiro, pessoas e trabalho longo", () => {
    expect(ids(ordenar(sexta))).toEqual(["merge", "pergunta", "pix", "zap", "envio", "destravou", "review"]);
    expect(porEtapa(ordenar(sexta)).map((s) => [s.etapa, s.itens.length])).toEqual([["destravar", 2], ["dinheiro", 1], ["pessoas", 4]]);
    expect(ETAPAS.map((e) => ROTULO_DA_ETAPA[e])).toEqual(["Destravar quem trabalha", "Dinheiro", "Pessoas e trabalho longo"]);
  });

  it("dentro do tipo, a mais antiga primeiro, e o peso sobe", () => {
    const d = (id: string, h: string, peso = 0) => item({ id, tipo: "dinheiro", linha: "ATELIE", desde: as(h), peso });
    expect(ids(ordenar([d("a", "07:00"), d("b", "06:00"), d("c", "08:00")]))).toEqual(["b", "a", "c"]);
    expect(ids(ordenar([d("a", "07:00"), d("b", "06:00"), d("c", "08:00", 1)]))).toEqual(["c", "b", "a"]);
  });

  it("empate mantém a ordem de chegada, e ordenar não mexe na lista de quem chamou", () => {
    const l = ["x", "y", "z"].map((id) => item({ id, tipo: "chamado", linha: null }));
    expect(ids(ordenar(l))).toEqual(["x", "y", "z"]);
    const antes = ids(sexta);
    ordenar(sexta);
    expect(ids(sexta)).toEqual(antes);
  });
});

describe("a linha escolhida", () => {
  it("recorta a lista; o que não tem linha aparece com qualquer escolha", () => {
    const solto = item({ id: "solto", tipo: "chamado", linha: null });
    expect(visiveis([...sexta, solto], TODAS)).toHaveLength(8);
    expect(ids(visiveis([...sexta, solto], "LOJA"))).toEqual(["merge", "pergunta", "review", "solto"]);
  });

  it("diz quantos esperam nas outras, com a conta de cada uma", () => {
    expect(contaPorLinha(sexta)).toEqual(new Map([["LOJA", 3], ["ATELIE", 3], ["OFICINA", 1]]));
    expect(foraDaLinha(sexta, "LOJA", linhas)).toBe("Fora de Loja, 4 esperam você: Ateliê 3, Oficina 1.");
    expect(foraDaLinha(sexta.filter((i) => i.linha !== "ATELIE"), "LOJA", linhas)).toBe("Fora de Loja, 1 espera você: Oficina 1.");
    expect(foraDaLinha(sexta, TODAS, linhas)).toBeNull();
    expect(foraDaLinha([], "LOJA", linhas)).toBeNull();
  });

  it("sem linha vai para o fim da etapa dele, não da lista", () => {
    const solto = item({ id: "solto", tipo: "mesclar", linha: null, alcance: "a" });
    const v = visiveis([...sexta, solto], TODAS);
    expect(ids(v).slice(0, 3)).toEqual(["merge", "pergunta", "solto"]);
    expect(primario(v)).toBe("merge");
  });
});

it("o título conta", () => {
  expect([0, 1, 7].map(titulo)).toEqual(["Nada espera você", "1 espera você", "7 esperam você"]);
});

it("o Agora cheio se agrupa por tipo e mostra as 2 mais antigas de cada", () => {
  const muitos = [...sexta, ...[0, 1, 2, 3, 4, 5].map((n) => item({ id: `e${n}`, tipo: "envio", linha: "ATELIE", desde: as(`05:0${n}`) }))];
  expect(muitos.length).toBeGreaterThan(LIMITE_DA_LISTA);
  const g = agrupar(ordenar(muitos));
  expect(g.map((x) => x.rotulo)).toEqual(["Sessões perguntam", "Dinheiro", "Gente escreveu", "Envios e fila", "Review e cartões"]);
  expect(g[3].itens).toHaveLength(8);
  expect(ids(g[3].aVista)).toEqual(["e0", "e1"]);
});

it("o botão cheio é o do primeiro que se faz daqui, não o que espera a conexão", () => {
  const itens = ordemDaTela(sexta);
  expect(primario(itens)).toBe("merge");
  expect(primario([{ ...itens[0], esperaConexao: true }, ...itens.slice(1)])).toBe("pergunta");
  expect(primario([])).toBeNull();
});
