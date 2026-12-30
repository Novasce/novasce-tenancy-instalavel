// Os grupos de `_meta/grupos.md` (CP-GRP): ler, mudar e gravar sem perder linha.
import { describe, expect, it } from "vitest";
import {
  ArquivosNaMemoria,
  artigoDoGrupo,
  avisosDosGrupos,
  caminhoDosBrains,
  corDoGrupo,
  correcoesDoGrupo,
  criarGrupo,
  desfazerGravacoes,
  grupoDoRepo,
  juntarGrupos,
  lerGrupos,
  mudarCor,
  mudarGrupos,
  mudarProduto,
  nomesDosGrupos,
  ordemComGrupo,
  produtoDoGrupo,
  proporGrupos,
  regrasDoGrupo,
  renomearGrupo,
  textoDosGrupos,
  type ListaDeGrupos,
} from "../src/index";
import { idsEsperados, lerCasos } from "./ler-casos";

interface Mudanca {
  acao: "cor" | "produto" | "criar" | "renomear" | "juntar";
  grupo: string;
  valor: string | null;
}
const casos = lerCasos(import.meta.glob("../../../casos-de-prova/grupos/*.json", { eager: true, import: "default" }), "CP-GRP-");

function aplicar(l: ListaDeGrupos, m: Mudanca): ListaDeGrupos {
  switch (m.acao) {
    case "cor":
      return mudarCor(l, m.grupo, m.valor);
    case "produto":
      return mudarProduto(l, m.grupo, m.valor);
    case "criar":
      return criarGrupo(l, m.grupo, m.valor);
    case "renomear":
      return renomearGrupo(l, m.grupo, m.valor ?? "");
    case "juntar":
      return juntarGrupos(l, m.grupo, m.valor ?? "");
  }
}

describe("grupos (CP-GRP)", () => {
  it("todos os casos estão aqui", () => {
    expect(casos.map((c) => c.id)).toEqual(idsEsperados("CP-GRP-", 7));
  });

  for (const c of casos)
    it(`${c.id}: ${c.regra}`, () => {
      const lista = ((c.entrada.mudar ?? []) as Mudanca[]).reduce(aplicar, lerGrupos(c.entrada.texto));
      const e = c.esperado;
      expect(nomesDosGrupos(lista)).toEqual(e.nomes);
      if (e.texto !== undefined) expect(textoDosGrupos(lista)).toBe(e.texto);
      if (e.brains) expect(caminhoDosBrains(lista)).toBe(e.brains);
      if (e.avisos) expect(avisosDosGrupos(lista)).toEqual(e.avisos);
      for (const [repo, grupo] of Object.entries(e.grupoDoRepo ?? {})) expect(grupoDoRepo(lista, repo), repo).toBe(grupo);
      if (e.grupos)
        expect(lista.grupos.map((g) => ({ nome: g.nome, cor: corDoGrupo(g), produto: produtoDoGrupo(g), artigo: artigoDoGrupo(g), regras: regrasDoGrupo(g), correcoes: correcoesDoGrupo(g) }))).toEqual(e.grupos);
    });

  it("a linha conhecida escrita de outro jeito não se reescreve quando outra muda", () => {
    const texto = "## Ateliê\n-  Palavras : ateliê,vitrine   \nregra X: repos `x` e uma nota da pessoa\ncor: food\n";
    expect(textoDosGrupos(mudarCor(lerGrupos(texto), "Ateliê", "legal"))).toBe(texto.replace("food", "legal"));
  });

  it("nome com quebra de linha não vira outra linha do arquivo", () => {
    expect(textoDosGrupos(criarGrupo(lerGrupos(""), "Um\n## Dois", null))).toBe("## Um ## Dois\n");
  });
});

const B = "/b";
const LISTA = `${B}/_meta/grupos.md`;
const ORDEM = `${B}/continuar/a-continuar/ORDEM.txt`;

describe("grupos no disco", () => {
  it("grava só a mudança e desfaz só se ninguém mexeu depois", async () => {
    const texto = "# Grupos\n\n## Ateliê\ncor: food\nnota da pessoa\n";
    const a = new ArquivosNaMemoria({ [LISTA]: texto });
    const g = await mudarGrupos(a, B, (l) => mudarCor(l, "Ateliê", "legal"));
    expect(a.ler(LISTA)).toBe(texto.replace("food", "legal"));
    expect(await desfazerGravacoes(a, g)).toBe(true);
    expect(a.ler(LISTA)).toBe(texto);
    const outra = await mudarGrupos(a, B, (l) => mudarCor(l, "Ateliê", "legal"));
    a.gravar(LISTA, "## Outro\n");
    expect(await desfazerGravacoes(a, outra)).toBe(false);
    expect(a.ler(LISTA)).toBe("## Outro\n");
  });

  it("mudança que não muda nada não regrava o arquivo, nem a forma dele", async () => {
    const texto = "## Ateliê\r\n\r\ncor: food\r\n\r\n\r\n";
    const a = new ArquivosNaMemoria({ [LISTA]: texto });
    expect(await mudarGrupos(a, B, (l) => renomearGrupo(l, "Ateliê", "Ateliê"))).toEqual([]);
    expect(a.ler(LISTA)).toBe(texto);
  });

  it("sem arquivo não cria; vazio, sem grupo ou fora de UTF-8 não grava por cima", async () => {
    const criar = (l: ListaDeGrupos) => criarGrupo(l, "Novo");
    const sem = new ArquivosNaMemoria({ [`${B}/CLAUDE.md`]: "" });
    expect(await mudarGrupos(sem, B, criar)).toEqual([]);
    expect(sem.ler(LISTA)).toBeNull();
    for (const ruim of ["", "# Grupos\n", "## Ateli\uFFFD\ncor: food\n"]) {
      const a = new ArquivosNaMemoria({ [LISTA]: ruim });
      await expect(mudarGrupos(a, B, criar)).rejects.toThrow("a lista de grupos");
      expect(a.ler(LISTA)).toBe(ruim);
    }
  });

  it("quem gravou no meio não se perde: a mudança recomeça do texto novo", async () => {
    const a = new ArquivosNaMemoria({ [LISTA]: "## Ateliê\n" });
    const trocar = a.trocarDentro.bind(a);
    let vez = 0;
    a.trocarDentro = (...x) => {
      if (vez++ === 0) a.gravar(LISTA, "## Ateliê\nnota de outra sessão\n");
      return trocar(...x);
    };
    await mudarGrupos(a, B, (l) => criarGrupo(l, "Novo", "food"));
    expect(a.ler(LISTA)).toBe("## Ateliê\nnota de outra sessão\n\n## Novo\ncor: food\n");
  });

  it("renomear leva o título do ORDEM.txt; se ele não grava, a lista volta", async () => {
    const ordem = "CABEÇALHO\r\n\r\n## Ateliê\r\n1. peça A\r\n\r\n## Cadernos\r\n";
    const a = new ArquivosNaMemoria({ [LISTA]: "## Ateliê\n", [ORDEM]: ordem });
    const nomes = { de: "Ateliê", em: "Oficina", raizes: [B] };
    const f = (l: ListaDeGrupos) => renomearGrupo(l, "Ateliê", "Oficina");
    const g = await mudarGrupos(a, B, f, nomes);
    expect(a.ler(ORDEM)).toBe(ordem.replace("## Ateliê", "## Oficina"));
    expect(await desfazerGravacoes(a, g)).toBe(true);
    expect([a.ler(LISTA), a.ler(ORDEM)]).toEqual(["## Ateliê\n", ordem]);
    const trocar = a.trocarDentro.bind(a);
    a.trocarDentro = (raiz, caminho, ...x) => {
      if (caminho === ORDEM) throw new Error("disco cheio");
      return trocar(raiz, caminho, ...x);
    };
    await expect(mudarGrupos(a, B, f, nomes)).rejects.toThrow("disco cheio");
    expect([a.ler(LISTA), a.ler(ORDEM)]).toEqual(["## Ateliê\n", ordem]);
  });

  it("juntar leva as linhas do ORDEM.txt para o fim da outra seção", () => {
    expect(ordemComGrupo("topo\n## A\na1\na2\n\n## B\nb1\n\n## C\nc1", "A", "B")).toBe("topo\n## B\nb1\na1\na2\n\n## C\nc1");
    expect(ordemComGrupo("## B\nb1\n\n## A\na1", "A", "B")).toBe("## B\nb1\na1\n\n");
    expect(ordemComGrupo("## B\nb1", "A", "B")).toBe("## B\nb1");
  });

  it("a proposta sai dos nomes do ORDEM.txt e só dele", () => {
    const l = proporGrupos("CONFERIR x\n## Ateliê\n- peça\n## Pessoal\n## Ateliê\n", "Lia", "30/12/2026");
    expect(nomesDosGrupos(l)).toEqual(["Ateliê", "Pessoal"]);
    expect(l.grupos.map(corDoGrupo)).toEqual(["novasce", "pessoal"]);
    expect(textoDosGrupos(l)).toContain("Dono: Lia\n");
    expect(nomesDosGrupos(proporGrupos(null, "", "30/12/2026"))).toEqual([]);
  });
});
