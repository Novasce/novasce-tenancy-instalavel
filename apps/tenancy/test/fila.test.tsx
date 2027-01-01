// A fila numa olhada, as conferências, a espera, a resposta colada e os Envios, pela tela.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { BRAIN as B, maoDeEnsaio, type MaoDeEnsaio } from "../src/mao/ensaio";
import { CARA, criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const A = `${B}/continuar/a-continuar`;
const ORDEM = `${A}/ORDEM.txt`;
type Arquivos = Record<string, string>;

async function cena(pagina: string, arquivos: Arquivos, antes: (mao: MaoDeEnsaio) => void = () => {}) {
  const mao = maoDeEnsaio({ arquivos, soEstesArquivos: true });
  antes(mao);
  const bancada = new Bancada(mao, () => Date.parse("2026-11-27T10:00:00-03:00"));
  const preferencias = preferenciasNaMemoria({ ...CARA, modoAvancado: true });
  const montado = (m = await montar(<App mao={mao} preferencias={preferencias} bancada={bancada} criarTerminal={criarHeadless} semRelogio />));
  await montado.clicar(pagina);
  const recado = () => montado.raiz.querySelector("[data-regiao=recado]")?.textContent ?? "";
  const em = async (seletor: string, rotulo: string) => {
    const b = Array.from(montado.raiz.querySelectorAll<HTMLElement>(`${seletor} button, button${seletor}`)).find((x) => x.textContent === rotulo || x.getAttribute("aria-label") === rotulo);
    if (!b) throw new Error(`sem ${rotulo} em ${seletor}: ${montado.raiz.querySelector(seletor)?.textContent}`);
    await act(async () => b.click());
    await montado.esperar();
  };
  return { mao, bancada, m: montado, recado, em, disco: mao.ensaio.arquivos, preferencias };
}

const pasta = (nome: string, mais: Arquivos = {}): Arquivos => ({ [`${nome}/prompt.txt`]: "Siga.\n", ...Object.fromEntries(Object.entries(mais).map(([k, v]) => [`${nome}/${k}`, v])) });
const lista = (raiz: HTMLElement, q: string, a: string) => Array.from(raiz.querySelectorAll(`[${q}]`)).map((x) => x.getAttribute(a));

describe("a fila numa olhada", () => {
  const arquivos: Arquivos = {
    [ORDEM]: "Legenda.\r\nCONFERIR em 26/11, à tarde: a prova da capa\r\nCONFERIR em 30/11 às 14h: a tela\r\nCONFERIR no próximo ensaio: uma pergunta\r\n\r\n## Ateliê\r\n2026-11-20 Ateliê - capa\r\n2026-11-21 Ateliê - miolo\r\n\r\n## Loja\r\n2026-11-22 Loja - vitrine\r\n",
    ...pasta(`${A}/2026-11-20 Ateliê - capa`),
    ...pasta(`${A}/2026-11-21 Ateliê - miolo`),
    ...pasta(`${A}/2026-11-22 Loja - vitrine`),
    ...pasta(`${A}/2026-11-23 Cadernos - novo`),
  };

  it("mostra a próxima inteira e uma linha por grupo, que abre os cartões ali", async () => {
    const { m, em } = await cena("Para continuar", arquivos);
    expect(lista(m.raiz, "data-pasta", "data-pasta")).toEqual([`${A}/2026-11-20 Ateliê - capa`]);
    expect(lista(m.raiz, "data-grupo", "data-grupo")).toEqual(["Sem grupo", "Ateliê", "Loja"]);
    await em("[data-grupo=Loja]", "Loja: 1 pasta");
    expect(lista(m.raiz, "data-pasta", "data-pasta")).toEqual([`${A}/2026-11-20 Ateliê - capa`, `${A}/2026-11-22 Loja - vitrine`]);
  });

  it("Fiz tira só a linha vencida, com Desfazer; a que outra sessão tirou não muda nada", async () => {
    const { m, em, disco, recado } = await cena("Para continuar", arquivos);
    expect(lista(m.raiz, "data-conferir", "data-conferir")).toEqual(["CONFERIR em 26/11, à tarde: a prova da capa"]);
    expect(m.raiz.querySelector("[data-conferir] .quando")?.textContent).toBe("26/11 às 12h");
    await em("[data-conferir]", "Fiz");
    expect(disco.ler(ORDEM)).toBe(arquivos[ORDEM].replace("CONFERIR em 26/11, à tarde: a prova da capa\r\n", ""));
    expect(m.raiz.querySelector("[data-conferir]")).toBeNull();
    await m.clicar("Desfazer");
    expect(disco.ler(ORDEM)).toBe(arquivos[ORDEM]);
    expect(recado()).toBe("A linha voltou para a ordem.");
    disco.gravar(ORDEM, "## Ateliê\n");
    await em("[data-conferir]", "Fiz");
    expect(recado()).toContain("já tinha saído da ordem");
    expect(disco.ler(ORDEM)).toBe("## Ateliê\n");
  });

  it("os outros brains da tabela entram com o nome deles", async () => {
    const outro = "/home/lia/brains/loja";
    const { m } = await cena("Para continuar", {
      ...arquivos,
      [`${B}/_meta/grupos.md`]: "Brains: _meta/brains.md\n",
      [`${B}/_meta/brains.md`]: "| Brain | Pasta |\n|---|---|\n| Casa | ~/Brain |\n| Loja | ~/brains/loja |\n",
      ...pasta(`${outro}/continuar/a-continuar/2026-11-25 Loja - estoque`),
      [`${outro}/continuar/a-continuar/ORDEM.txt`]: "## Loja\n2026-11-25 Loja - estoque\n",
    });
    expect(Array.from(m.raiz.querySelectorAll("[data-grupo]")).map((x) => x.getAttribute("aria-label"))).toEqual(["Sem grupo, Casa: 1 pasta", "Ateliê, Casa: 1 pasta", "Loja, Casa: 1 pasta", "Loja, Loja: 1 pasta"]);
    expect(m.raiz.querySelector("[data-pasta] .etiqueta")?.textContent).toBe("Casa");
  });

  it("abrir sozinha avisa quando há sessão aberta", async () => {
    const { m, bancada, em } = await cena("Para continuar", pasta(`${A}/2026-11-20 Ateliê - capa`, { "LEIA.txt": "SOZINHA: usa a porta do ensaio\n" }));
    await act(async () => void (await bancada.abrir({ programa: "claude", pasta: B, nome: "outra" })));
    await em("[data-pasta]", "Abrir…");
    expect(m.raiz.querySelector("[data-regiao=sozinha]")?.textContent).toBe("Há 1 sessão aberta. Abrir sozinha: usa a porta do ensaio");
    expect(m.temBotao("Abrir assim mesmo")).toBe(true);
  });

  it("carregando, erro com Tentar de novo, e a releitura que falha guarda a lista", async () => {
    let falha: Error | null = null;
    let soltar = () => {};
    let presa: Promise<void> | null = new Promise((r) => (soltar = r));
    const { m } = await cena("Para continuar", arquivos, (mao) => {
      const a = mao.ensaio.arquivos;
      const listar = a.listar.bind(a);
      a.listar = (async (p: string) => {
        await presa;
        if (falha) throw falha;
        return listar(p);
      }) as unknown as typeof a.listar;
    });
    const estado = () => m.raiz.querySelector("[data-pagina=para-continuar] [data-estado]")?.getAttribute("data-estado");
    expect(estado()).toBe("carregando");
    falha = new Error("sem permissão");
    presa = null;
    soltar();
    await m.esperar();
    expect(estado()).toBe("erro");
    falha = null;
    await m.clicar("Tentar de novo");
    expect(lista(m.raiz, "data-pasta", "data-pasta")).toHaveLength(1);
    falha = new Error("o disco saiu");
    await act(async () => void window.dispatchEvent(new Event("focus")));
    await m.esperar();
    expect(lista(m.raiz, "data-pasta", "data-pasta")).toHaveLength(1);
    expect(m.raiz.querySelector("[data-regiao=releitura]")?.textContent).toContain("o disco saiu");
  });
});

describe("em espera e a resposta colada", () => {
  const E = `${B}/continuar/em-espera/2026-11-10 Ateliê - espera a foto`;
  const D = `${A}/2026-11-10 Ateliê - espera a foto`;

  it("diz o que falta e há quantos dias; Destravou leva para a fila, com volta", async () => {
    const pedido = "Mova continuar/em-espera/2026-11-10 Ateliê - espera a foto/ antes.\n";
    const { m, em, disco, recado } = await cena("Para continuar", { [`${E}/LEIA.txt`]: "EM ESPERA ATÉ\nA foto chegar.\n", [`${E}/prompt.txt`]: pedido });
    await m.clicar("Em espera");
    expect(m.raiz.querySelector("[data-regiao=espera]")?.textContent).toBe("A foto chegar.");
    expect(m.raiz.querySelector("[data-regiao=dias]")?.className).toContain("ambar");
    await em("[data-pasta]", "Destravou");
    expect(disco.ler(`${D}/prompt.txt`)).toBe("Mova continuar/a-continuar/2026-11-10 Ateliê - espera a foto/ antes.\n");
    await m.clicar("Desfazer");
    expect(disco.ler(`${E}/prompt.txt`)).toBe(pedido);
    expect(recado()).toBe("A pasta voltou para Em espera.");
  });

  it("cola, vai junto ao copiar, desfaz; arquivo mudado por fora não se atropela", async () => {
    const P = `${A}/2026-11-20 Ateliê - capa`;
    const { mao, m, em, disco } = await cena("Para continuar", { [`${P}/prompt.txt`]: "Siga.\n\nRESPOSTA DELA\n" });
    await em("[data-pasta]", "Colar a resposta");
    const campo = () => m.raiz.querySelector("textarea")!;
    await m.digitar(campo(), "Pode ser azul.");
    await m.clicar("Gravar");
    expect(m.raiz.querySelector("[role=dialog]")).toBeNull();
    expect(disco.ler(`${P}/resposta.txt`)).toMatch(/^RESPOSTA \(colada pelo app em 27\/11\/2026, \d\d:00\)\n\nPode ser azul\.\n$/);
    await em("[data-pasta]", "Copiar prompt");
    expect(mao.ensaio.copiado).toMatch(/^Siga\.\n\nRESPOSTA DELA\n\nRESPOSTA \(colada[^]*azul\.\n$/);
    await em("[data-pasta]", "Ver a resposta");
    expect(campo().value).toBe("Pode ser azul.");
    disco.gravar(`${P}/resposta.txt`, "de outra sessão");
    await m.digitar(campo(), "Verde.");
    await m.clicar("Gravar");
    expect(m.raiz.querySelector("[role=alert]")?.textContent).toContain("mudou enquanto a folha estava aberta");
    expect(campo().value).toBe("Verde.");
    expect(disco.ler(`${P}/resposta.txt`)).toBe("de outra sessão");
  });
});

describe("Envios", () => {
  const S = `${B}/envios`;
  const N = "2026-11-25 Lia Pereira - proposta";
  const LEIA = "PRA QUEM\nLia Pereira\n\nPOR ONDE\nWhatsApp\n";

  it("Enviei com o LEIA calado pergunta; a data nasce, a pasta anda, e Desfazer volta tudo", async () => {
    const inicial = { [`${S}/a-enviar/${N}/LEIA.txt`]: LEIA, [`${S}/a-enviar/${N}/mensagem.txt`]: "Oi!\n", [`${S}/a-enviar/${N}/tabela.csv`]: "a" };
    const { mao, m, em, disco } = await cena("Envios", inicial);
    expect(m.raiz.querySelector("[data-regiao=detalhe]")?.textContent).toBe("Para Lia Pereira, por WhatsApp, 1 anexo: tabela.csv");
    await em("[data-envio]", "Copiar mensagem");
    expect(mao.ensaio.copiado).toBe("Oi!");
    await em("[data-envio]", "Abrir a pasta");
    expect(mao.ensaio.pastasAbertas).toEqual([`${S}/a-enviar/${N}`]);
    expect(disco.todos()).toEqual(inicial);
    await em("[data-envio]", "Enviei");
    expect(disco.todos()).toEqual(inicial);
    await em("[data-envio]", "Espera");
    expect(disco.ler(`${S}/aguardando-resposta/${N}/enviado-em.txt`)).toBe("2026-11-27\n");
    expect(m.textos()).toContain("Nada para enviar.");
    await m.clicar("Desfazer");
    expect(disco.todos()).toEqual(inicial);
    expect(m.raiz.querySelector(`[data-envio="${S}/a-enviar/${N}"]`)).not.toBeNull();
  });

  it("mensagem em blocos: escolhe qual copiar", async () => {
    const { mao, m, em } = await cena("Envios", { [`${S}/a-enviar/${N}/mensagem.txt`]: "MENSAGEM 1\r\nOi!\r\n\r\nMENSAGEM 2\r\nSexta.\r\n" });
    await em("[data-envio]", "Copiar mensagem");
    const escolha = m.raiz.querySelector<HTMLSelectElement>("[aria-label='Qual mensagem copiar']")!;
    await act(async () => {
      escolha.value = "1";
      escolha.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await m.esperar();
    expect(mao.ensaio.copiado).toBe("Sexta.");
  });

  it("Aguardando: Cobrar? pelo prazo, que se ajusta e fica guardado; Respondeu fecha, com volta", async () => {
    const W = `${S}/aguardando-resposta/${N}`;
    const { mao, m, em, disco, preferencias } = await cena("Envios", { [`${W}/LEIA.txt`]: LEIA, [`${W}/enviado-em.txt`]: "2026-11-24\n" });
    await m.clicar("Aguardando");
    await em("[data-envio]", "Copiar lembrete");
    expect(mao.ensaio.copiado).toBe("Oi, Lia Pereira! Voltando à minha mensagem de terça, 24/11. Conseguiu ver? Fico no aguardo.");
    await m.clicar("Mais um dia");
    expect(m.raiz.querySelector("[data-regiao=cobrar]")?.textContent).toBe("Saiu há 3 dias, em 24/11. Cobrar? em 1 dia útil.");
    expect(preferencias.ler().diasParaCobrar).toBe(4);
    await em("[data-envio]", "Respondeu");
    expect(disco.existe(`${S}/enviados/${N}/LEIA.txt`)).toBe(true);
    await m.clicar("Desfazer");
    expect(disco.existe(`${W}/LEIA.txt`)).toBe(true);
  });

  it("a resposta colada no envio fica na pasta dele, segue com ele, e fechar não apaga", async () => {
    const W = `${S}/aguardando-resposta/${N}`;
    const { m, em, disco } = await cena("Envios", { [`${W}/LEIA.txt`]: LEIA, [`${W}/enviado-em.txt`]: "2026-11-26\n" });
    await m.clicar("Aguardando");
    await em("[data-envio]", "Colar a resposta");
    await m.digitar(m.raiz.querySelector("textarea")!, "Fechado.");
    await m.clicar("Gravar");
    expect(disco.ler(`${W}/resposta.txt`)).toContain("\n\nFechado.\n");
    expect(m.raiz.querySelector("[data-envio]")?.textContent).toContain("Com resposta");
    await em("[data-envio]", "Respondeu");
    expect(disco.ler(`${S}/enviados/${N}/resposta.txt`)).toContain("Fechado.");
    await m.clicar("Enviados");
    await em("[data-envio]", "Ver a resposta");
    expect(m.raiz.querySelector("textarea")!.value).toBe("Fechado.");
  });

  it("sem data: informa o dia, sem passar de hoje, com volta; a data que não se lê não se troca", async () => {
    const W = `${S}/aguardando-resposta`;
    const { m, em, disco, recado } = await cena("Envios", { [`${W}/${N}/LEIA.txt`]: LEIA, [`${W}/2026-11-26 Rui - x/enviado-em.txt`]: "ontem\n" });
    await m.clicar("Aguardando");
    const c = `[data-envio="${W}/${N}"]`;
    expect(m.raiz.querySelector(`[data-envio="${W}/2026-11-26 Rui - x"]`)?.textContent).toContain("não diz um dia");
    await em(c, "Informar o dia");
    await m.digitar(m.raiz.querySelector<HTMLInputElement>("input[type=date]")!, "2026-11-28");
    await em(c, "Gravar o dia");
    expect(recado()).toContain("não pode ser depois de hoje");
    await m.digitar(m.raiz.querySelector<HTMLInputElement>("input[type=date]")!, "2026-11-25");
    await em(c, "Gravar o dia");
    expect(disco.ler(`${W}/${N}/enviado-em.txt`)).toBe("2026-11-25\n");
    await m.clicar("Desfazer");
    expect(disco.ler(`${W}/${N}/enviado-em.txt`)).toBeNull();
  });

  it("clique duplo no Enviei move uma vez; pasta que sumiu vira recado e nada nasce", async () => {
    const { m, disco, recado, em } = await cena("Envios", { [`${S}/a-enviar/${N}/LEIA.txt`]: "PRECISA VOLTAR\nNada.\n", [`${S}/a-enviar/2026-11-26 Rui - y/LEIA.txt`]: "PRECISA VOLTAR\nO sim.\n" });
    const mover = vi.spyOn(disco, "moverDentro");
    const b = m.botao("Enviei");
    await act(async () => (b.click(), b.click()));
    await m.esperar();
    expect(mover).toHaveBeenCalledTimes(1);
    disco.apagar(`${S}/a-enviar/2026-11-26 Rui - y/LEIA.txt`);
    const antes = disco.todos();
    await em("[data-envio]", "Enviei");
    expect(recado()).toContain("a pasta mudou de lugar");
    expect(disco.todos()).toEqual(antes);
  });
});
