// Os grupos de sessões (A7): a lateral, a folha e os Ajustes sobre `_meta/grupos.md`.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { Bancada, type PedidoDeSessao } from "../src/bancada/bancada";
import { bancoNaMemoria } from "../src/bancada/banco";
import { corDaTela } from "../src/bancada/Aro";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { BRAIN, maoDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const LISTA = `${BRAIN}/_meta/grupos.md`;
const ORDEM = `${BRAIN}/continuar/a-continuar/ORDEM.txt`;
const TEXTO = "# Grupos\n\n## Ateliê\ncor: food\nnota da Lia\nrepos: atelie\n\n## Cadernos\ncor: #2A5BD7\n";

async function cena(o: { lista?: string | null; ordem?: string; sessoes?: [string, string?][]; recolhidos?: string[] } = {}) {
  const lista = o.lista === undefined ? TEXTO : o.lista;
  const mao = maoDeEnsaio({ arquivos: { ...(lista === null ? {} : { [LISTA]: lista }), ...(o.ordem ? { [ORDEM]: o.ordem } : {}) } });
  const banco = bancoNaMemoria();
  const bancada = new Bancada(mao, () => Date.parse("2026-12-30T12:00:00Z"), banco, (ms) => mao.ensaio.esperar(ms));
  for (const [nome, grupo] of o.sessoes ?? []) await bancada.abrir({ programa: "shell", pasta: BRAIN, nome, grupo } as PedidoDeSessao);
  const preferencias = preferenciasNaMemoria({ modoAvancado: true, gruposRecolhidos: o.recolhidos });
  m = await montar(<App mao={mao} preferencias={preferencias} bancada={bancada} criarTerminal={criarHeadless} semRelogio />);
  return { mao, banco, bancada, preferencias, arquivos: mao.ensaio.arquivos, m };
}

const lateral = () => Array.from(m!.raiz.querySelectorAll<HTMLElement>("[data-sessao], [data-grupo]")).map((l) => (l.dataset.grupo ? `[${l.dataset.grupo}]` : l.querySelector(".nome-da-sessao")!.textContent));
const nomes = (b: Bancada) => b.sessoes().map((s) => s.nome).join(" ");
const campo = (rotulo: string) => m!.raiz.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label='${rotulo}']`)!;
const aviso = () => m!.raiz.querySelector("[data-regiao=aviso-dos-grupos]")!.textContent;
async function menuDe(seletor: string) {
  await act(async () => void m!.raiz.querySelector(seletor)!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })));
}
async function escolher(rotulo: string, valor: string) {
  const s = m!.raiz.querySelector<HTMLSelectElement>(`select[aria-label='${rotulo}']`)!;
  await act(async () => {
    s.value = valor;
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await m!.esperar();
}

describe("a ordem com grupos", () => {
  it("as do grupo ficam juntas no lugar da primeira; dentro param nas pontas, soltas pulam o grupo inteiro", async () => {
    const { bancada: b } = await cena({ sessoes: [["a"], ["g1", "Ateliê"], ["b"], ["g2", "Ateliê"], ["c"]] });
    expect(nomes(b)).toBe("a g1 g2 b c");
    const id = (nome: string) => b.sessoes().find((s) => s.nome === nome)!.id;
    expect(b.mover(id("g1"), -1)).toBe(false);
    expect(b.mover(id("g1"), 1)).toBe(true);
    expect(nomes(b)).toBe("a g2 g1 b c");
    expect(b.mover(id("b"), -1)).toBe(true);
    expect(nomes(b)).toBe("a b g2 g1 c");
    expect(b.moverGrupo("Ateliê", -1)).toBe(true);
    expect(b.moverGrupo("Ateliê", -1)).toBe(true);
    expect(b.moverGrupo("Ateliê", -1)).toBe(false);
    expect(nomes(b)).toBe("g2 g1 a b c");
    b.porNoGrupo(id("c"), "Ateliê");
    expect(nomes(b)).toBe("g2 g1 c a b");
    b.porNoGrupo(id("g2"), null);
    expect(nomes(b)).toBe("g1 c g2 a b");
    b.porNoGrupo(id("b"), "Cadernos");
    expect(nomes(b)).toBe("g1 c g2 a b");
    b.porNoGrupo(id("c"), "Cadernos");
    expect(nomes(b)).toBe("g1 g2 a b c");
    const foram = b.trocarGrupo("Cadernos", "Ateliê");
    expect(nomes(b)).toBe("g1 b c g2 a");
    b.voltarAoGrupo(foram, "Cadernos", "Ateliê");
    expect(b.sessoes().map((s) => s.grupo ?? "")).toEqual(["Ateliê", "Cadernos", "Cadernos", "", ""]);
  });
});

describe("a lateral", () => {
  it("a faixa leva a cor, o nome e a contagem; recolhida diz quem espera; a busca abre", async () => {
    const { bancada, preferencias } = await cena({ sessoes: [["g1", "Ateliê"], ["g2", "Ateliê"], ["solta"]] });
    expect(lateral()).toEqual(["[Ateliê]", "g1", "g2", "solta"]);
    const faixa = () => m!.raiz.querySelector<HTMLElement>("[data-grupo]")!;
    expect(faixa().querySelector(".direita")!.textContent).toBe("2");
    expect(faixa().querySelector<HTMLElement>(".aro")!.style.borderColor).toBe("var(--nv-grupo-food)");
    await act(async () => faixa().click());
    expect(lateral()).toEqual(["[Ateliê]", "solta"]);
    expect(preferencias.ler().gruposRecolhidos).toEqual(["Ateliê"]);
    await act(async () => bancada.mudarEstado(bancada.sessoes()[0].id, "terminou"));
    expect(faixa().querySelector(".direita")!.textContent).toBe("espera você");
    await m!.digitar(campo("Buscar sessão") as HTMLInputElement, "g2");
    expect(lateral()).toEqual(["[Ateliê]", "g2"]);
  });

  it("pôr, criar um grupo e tirar pelo menu, gravado no banco e na lista", async () => {
    const { bancada, banco, arquivos } = await cena({ sessoes: [["a"], ["b"]] });
    const [a, b] = bancada.sessoes();
    await menuDe(`[data-sessao=${a.id}]`);
    await m!.clicar("Pôr num grupo");
    await act(async () => Array.from(m!.raiz.querySelectorAll<HTMLElement>("[role=menuitemradio]")).find((x) => x.textContent === "Cadernos")!.click());
    expect(banco.linhas.find((l) => l.id === a.id)!.grupo).toBe("Cadernos");
    expect(arquivos.ler(LISTA)).toBe(TEXTO);
    await menuDe(`[data-sessao=${b.id}]`);
    await m!.clicar("Pôr num grupo");
    await m!.digitar(campo("grupo novo") as HTMLInputElement, "Oficina");
    await m!.clicar("Criar e pôr");
    expect(lateral()).toEqual(["[Cadernos]", "a", "[Oficina]", "b"]);
    expect(arquivos.ler(LISTA)).toBe(`${TEXTO}\n## Oficina\ncor: novasce\n`);
    await menuDe(`[data-sessao=${b.id}]`);
    await m!.clicar("Pôr num grupo");
    await m!.clicar("Tirar do grupo");
    expect(lateral()).toEqual(["[Cadernos]", "a", "b"]);
    await menuDe("[data-grupo=Cadernos]");
    await m!.clicar("Soltar as sessões");
    expect(lateral()).toEqual(["a", "b"]);
  });

  it("a sessão volta do banco no grupo dela, também quando ele saiu da lista", async () => {
    const mao = maoDeEnsaio({ arquivos: { [LISTA]: TEXTO } });
    const linha = { id: "s1", nome: "a", nomeManual: true, pasta: BRAIN, programa: "claude" as const, criadaEm: 0, ultimaVez: 0, ordem: 0, grupo: "Sumiu" };
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true })} bancada={new Bancada(mao, () => 0, bancoNaMemoria([linha]))} criarTerminal={criarHeadless} semRelogio />);
    expect(lateral()).toEqual(["[Sumiu]", "a"]);
    expect(m.raiz.querySelector<HTMLElement>(".aro")!.style.borderColor).toBe("transparent");
  });
});

describe("a folha Nova sessão", () => {
  it("sugere o grupo da regra do repositório, à vista; o que a pessoa escolhe manda", async () => {
    const { bancada } = await cena();
    await m!.clicar("Nova sessão");
    const grupo = () => m!.raiz.querySelector<HTMLSelectElement>("select[aria-label='grupo']")!.value;
    expect(grupo()).toBe("");
    await m!.clicar("atelie-site");
    expect(grupo()).toBe("Ateliê");
    await m!.clicar("cadernos");
    expect(grupo()).toBe("");
    await escolher("grupo", "Cadernos");
    await m!.clicar("atelie-site");
    expect(grupo()).toBe("Cadernos");
    await m!.clicar("Abrir");
    expect(bancada.sessoes().map((s) => s.grupo)).toEqual(["Cadernos"]);
  });
});

describe("os grupos nos Ajustes", () => {
  it("sem a lista, mostra o texto e só o sim da pessoa grava", async () => {
    const { arquivos } = await cena({ lista: null, ordem: "CONFERIR nada\n\n## Ateliê\n1. peça\n" });
    await m!.clicar("Ajustes");
    const texto = campo("texto da lista de grupos");
    expect(texto.value).toContain("## Ateliê\ncor: novasce\n");
    expect(arquivos.ler(LISTA)).toBeNull();
    await m!.digitar(texto, "sem grupo nenhum");
    expect(m!.botao("Criar a lista").disabled).toBe(true);
    await m!.digitar(texto, "# Grupos\n\n## Oficina");
    await m!.clicar("Criar a lista");
    expect(arquivos.ler(LISTA)).toBe("# Grupos\n\n## Oficina\n");
    expect(aviso()).toBe("A lista de grupos nasceu nas suas notas.");
  });

  it("renomear leva as sessões e o ORDEM.txt; Desfazer traz tudo de volta", async () => {
    const ordem = "## Ateliê\n1. peça\n";
    const { arquivos, bancada } = await cena({ ordem, sessoes: [["a", "Ateliê"]] });
    await m!.clicar("Ajustes");
    await m!.digitar(campo("nome do grupo") as HTMLInputElement, "Oficina");
    await m!.clicar("Renomear");
    expect(arquivos.ler(LISTA)).toBe(TEXTO.replace("## Ateliê", "## Oficina"));
    expect(arquivos.ler(ORDEM)).toBe("## Oficina\n1. peça\n");
    expect(bancada.sessoes()[0].grupo).toBe("Oficina");
    expect(aviso()).toBe("Ateliê agora é Oficina.Desfazer");
    await m!.clicar("Desfazer");
    expect([arquivos.ler(LISTA), arquivos.ler(ORDEM), bancada.sessoes()[0].grupo]).toEqual([TEXTO, ordem, "Ateliê"]);
  });

  it("pintar muda uma linha só; se outro mexeu depois, Desfazer não passa por cima", async () => {
    const { arquivos } = await cena();
    await m!.clicar("Ajustes");
    await escolher("cor do grupo", "legal");
    expect(arquivos.ler(LISTA)).toBe(TEXTO.replace("cor: food", "cor: legal"));
    const outro = "## Ateliê\ncor: pessoal\n";
    arquivos.gravar(LISTA, outro);
    await m!.clicar("Desfazer");
    expect(arquivos.ler(LISTA)).toBe(outro);
    expect(aviso()).toBe("Não desfiz: outro programa mexeu na lista depois.");
  });

  it("juntar leva as sessões; nome que já existe não muda nada", async () => {
    const { arquivos, bancada } = await cena({ sessoes: [["a", "Ateliê"], ["b", "Cadernos"]] });
    await m!.clicar("Ajustes");
    await m!.digitar(campo("nome do grupo") as HTMLInputElement, "Cadernos");
    await m!.clicar("Renomear");
    expect(arquivos.ler(LISTA)).toBe(TEXTO);
    expect(aviso()).toContain("Nada mudou");
    await escolher("juntar a", "Cadernos");
    await m!.clicar("Juntar");
    expect(arquivos.ler(LISTA)).toBe("# Grupos\n\n## Cadernos\ncor: #2A5BD7\nregra Ateliê: repos `(?:atelie)`\nnota da Lia\n");
    expect(bancada.sessoes().map((s) => s.grupo)).toEqual(["Cadernos", "Cadernos"]);
  });

  it("lista vazia no meio de uma gravação não apaga a da tela, e a janela de volta relê", async () => {
    const { arquivos } = await cena();
    await m!.clicar("Ajustes");
    const lidos = () => Array.from(m!.raiz.querySelectorAll(".lista-de-grupos .nome-da-sessao")).map((x) => x.textContent);
    const foco = async () => {
      await act(async () => void window.dispatchEvent(new Event("focus")));
      await m!.esperar();
    };
    arquivos.gravar(LISTA, "");
    await foco();
    expect(lidos()).toEqual(["Ateliê", "Cadernos"]);
    expect(aviso()).toContain("Não li os grupos");
    arquivos.gravar(LISTA, "## Novo\n");
    await foco();
    expect(lidos()).toEqual(["Novo"]);
    expect(aviso()).toBe("");
  });

  it("as cores do arquivo são as do Mac; a que não vale não pinta", () => {
    expect(["Food", "#2A5BD7", "2a5bd7", "laranja", "", null].map(corDaTela)).toEqual(["var(--nv-grupo-food)", "#2a5bd7", "#2a5bd7", "transparent", "transparent", "transparent"]);
  });
});
