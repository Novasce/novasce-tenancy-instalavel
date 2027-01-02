// Atualizar sem fechar (UC50) e o roteiro do autoteste (E9).
import { act } from "react";
import { Atualizacao, type Conferida, type Modo } from "@novasce/atualizar";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { roteiroDoAutoteste, rodarAutoteste } from "../src/autoteste/roteiro";
import { Bancada } from "../src/bancada/bancada";
import { preferenciasNaMemoria } from "../src/casca/preferencias";
import { maoDeEnsaio, repoNovo } from "../src/mao/ensaio";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

describe("atualizar sem fechar (UC50)", () => {
  it("a versão nova diz quantas sessões terminam e o que tem mudança não gravada; Depois não fecha nada", async () => {
    const REPO = "/home/lia/Brain/repos/atelie-site";
    const mao = maoDeEnsaio({ repos: [repoNovo("atelie-site", { soltos: 2 }), repoNovo("atelie-api")] });
    const bancada = new Bancada(mao, () => Date.parse("2026-10-28T12:00:00-03:00"));
    await bancada.abrir({ programa: "claude", pasta: REPO });
    await bancada.abrir({ programa: "shell", pasta: "/home/lia/Brain/repos/atelie-api" });
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true })} bancada={bancada} criarTerminal={criarHeadless} semRelogio />);
    await act(async () => {
      window.dispatchEvent(new CustomEvent("tenancy:versao-nova"));
    });
    await m.esperar();
    const faixa = m.raiz.querySelector("[data-regiao=atualizar]")?.textContent ?? "";
    expect(faixa).toContain("Há uma versão nova pronta. Reabrir encerra 2 sessões.");
    expect(faixa).toContain("Abertas: repos/atelie-site e repos/atelie-api. Mudança não gravada em repos/atelie-site.");
    expect(faixa).not.toMatch(/\d+\.\d+/);
    await m.clicar("Depois");
    expect(m.raiz.querySelector("[data-regiao=atualizar]")).toBeNull();
    expect(bancada.abertas()).toHaveLength(2);
    expect(mao.ensaio.saiu).toBe(false);
  });

  it("no caminho da imagem do sistema, vale depois de reiniciar o computador", async () => {
    const mao = maoDeEnsaio();
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria()} criarTerminal={criarHeadless} semRelogio />);
    await act(async () => {
      window.dispatchEvent(new CustomEvent("tenancy:versao-nova", { detail: { aoReiniciar: true } }));
    });
    await m.esperar();
    expect(m.raiz.querySelector("[data-regiao=atualizar]")?.textContent).toContain("A versão nova vale quando o computador reiniciar.");
    expect(m.temBotao("Encerrar e reabrir")).toBe(false);
  });
});

describe("a versão nova", () => {
  const NOVA: Conferida = { versao: "0.3.0", pronta: false };
  async function abrir(modo: Modo | null, conferir: () => Conferida = () => NOVA) {
    const mao = maoDeEnsaio();
    Object.assign(mao.ensaio.atualizacao, { modo, conferir });
    const bancada = new Bancada(mao, () => Date.parse("2026-12-30T12:00:00-03:00"));
    const a = new Atualizacao(mao.atualizacao, () => bancada.agora());
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria({ modoAvancado: true })} bancada={bancada} atualizacao={a} criarTerminal={criarHeadless} semRelogio />);
    const faixa = () => m!.raiz.querySelector("[data-regiao=atualizar]")?.textContent ?? null;
    const procurar = async () => {
      await act(() => a.conferir());
      await m!.esperar();
    };
    return { mao, bancada, a, faixa, procurar, u: m };
  }
  const bloco = () => m!.raiz.querySelector("[data-regiao=versao-textos]")?.textContent ?? "";

  it("no Linux avisa, a pessoa manda, e só o segundo clique encerra; o app reabre uma vez", async () => {
    const { mao, bancada, faixa, procurar, u } = await abrir("ao-lado");
    await bancada.abrir({ programa: "claude", pasta: "/home/lia/Brain", nome: "Peça A" });
    await procurar();
    expect(faixa()).toContain("Há uma versão nova.");
    expect(mao.ensaio.atualizacao.instalou).toBe(0);
    await u.clicar("Atualizar");
    expect(faixa()).toContain("Há uma versão nova pronta. Reabrir encerra 1 sessão.Aberta: Peça A.");
    expect(bancada.abertas()).toHaveLength(1);
    expect(mao.ensaio.atualizacao.instalou).toBe(0);
    await u.clicar("Encerrar e reabrir");
    await u.ate("o app reabrir", () => mao.ensaio.saiu);
    expect(mao.ensaio.atualizacao.instalou).toBe(1);
    expect(bancada.abertas()).toHaveLength(0);
  });

  it("no Windows baixa calado e espera; Depois guarda o botão nos Ajustes", async () => {
    const { mao, faixa, procurar, u } = await abrir("ao-fechar");
    await procurar();
    expect(faixa()).toContain("Atualizar não encerra nenhuma sessão.");
    await u.clicar("Depois");
    expect(faixa()).toBeNull();
    await u.clicar("Ajustes");
    expect(bloco()).toContain("A versão nova está pronta.");
    await u.clicar("Fechar e atualizar");
    expect(faixa()).toContain("Há uma versão nova pronta.");
    expect(mao.ensaio.atualizacao.instalou).toBe(0);
  });

  it("uma sessão que abriu depois da faixa não fecha sem ser dita", async () => {
    const { mao, bancada, faixa, procurar, u } = await abrir("ao-fechar");
    await procurar();
    const botao = u.botao("Fechar e atualizar");
    const abrindo = bancada.abrir({ programa: "claude", pasta: "/home/lia/Brain", nome: "Peça B" });
    await act(async () => {
      await abrindo;
      botao.click();
    });
    await u.esperar();
    expect(mao.ensaio.atualizacao.instalou).toBe(0);
    expect(faixa()).toContain("Aberta: Peça B.");
    expect(bancada.abertas()).toHaveLength(1);
  });

  it("a troca que falha diz, deixa tentar de novo e deixa abrir sessão", async () => {
    const { mao, bancada, faixa, procurar, u } = await abrir("ao-fechar");
    mao.ensaio.atualizacao.instalar = () => Promise.reject(new Error("não entrou"));
    await procurar();
    await u.clicar("Fechar e atualizar");
    await u.ate("a falha aparecer", () => faixa()?.includes("A versão nova não entrou."));
    expect(mao.ensaio.saiu).toBe(false);
    await bancada.abrir({ programa: "shell", pasta: "/home/lia/Brain", nome: "Terminal" });
    expect(bancada.abertas()).toHaveLength(1);
    mao.ensaio.atualizacao.instalar = async () => {};
    await u.clicar("Tentar de novo");
    expect(faixa()).toContain("Aberta: Terminal.");
    await u.clicar("Fechar e atualizar");
    await u.ate("o app sair", () => mao.ensaio.saiu);
    expect(mao.ensaio.atualizacao.instalou).toBe(2);
  });

  it("o pacote recusado diz por quê nos Ajustes; a montagem sem canal também, e não procura", async () => {
    const { mao, a, faixa, procurar, u } = await abrir("ao-fechar");
    mao.ensaio.atualizacao.baixar = async () => ({ falha: "origem" });
    await procurar();
    expect(faixa()).toBeNull();
    await u.clicar("Ajustes");
    expect(bloco()).toContain("a assinatura da Novasce não confere. Nada foi trocado.");
    expect(await a.instalar()).toBe(false);
    m!.desmontar();
    await abrir(null);
    await m!.clicar("Ajustes");
    expect(bloco()).toContain("Esta montagem não recebe versões novas.");
    expect(m!.botao("Procurar agora").disabled).toBe(true);
  });
});

describe("as Novidades", () => {
  const abrir = async (responder?: (p: Pedido) => Resposta) => {
    const mao = maoDeEnsaio();
    const deFabrica = mao.ensaio.conta.responder;
    if (responder) mao.ensaio.conta.responder = (p) => (p.url.includes("/novidades") ? responder(p) : deFabrica(p));
    m = await montar(<App mao={mao} preferencias={preferenciasNaMemoria()} criarTerminal={criarHeadless} semRelogio />);
    await m.clicar("Ajustes");
    await m.clicar("Novidades");
    return mao;
  };
  it("mostram as notas até a versão instalada, da mais nova para a mais antiga, sem número de versão", async () => {
    const mao = await abrir();
    expect([...m!.raiz.querySelectorAll(".nota-de-versao h2")].map((h) => h.textContent)).toEqual(["A versão nova chega sozinha", "O Agora e o Quadro"]);
    expect(m!.textos()).not.toMatch(/\d+\.\d+\.\d+/);
    expect(mao.ensaio.conta.pedidos.at(-1)).toMatchObject({ metodo: "GET", url: expect.stringMatching(/\/apps\/tenancy-linux\/novidades\?take=100$/) });
    await m!.clicar("Voltar aos Ajustes");
    expect(m!.temBotao("Procurar agora")).toBe(true);
  });
  it("cada resposta tem a sua frase; o canal que a API não conhece é lista vazia", async () => {
    for (const [r, frase] of [
      [{ status: 400, corpo: "{}" }, "Ainda não há novidades"],
      [{ status: 403, corpo: "{}" }, "Esta conta não lê as novidades"],
      [{ status: 500, corpo: "{}" }, "As novidades não vieram"],
      [{ falhaDeRede: "x" }, "Sem conexão"],
    ] as [Resposta, string][]) {
      await abrir(() => r);
      expect(m!.textos()).toContain(frase);
      m!.desmontar();
    }
    m = null;
  });
});

// O jsdom não mede texto: o editor das notas só precisa que a pergunta tenha resposta.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const DA_AJUDA_E_DAS_ABAS = [
  "ajuda: quadro: abrir",
  "ajuda: quadro: fechar",
  "ajuda: ajustes: abrir",
  "ajuda: ajustes: fechar",
  "ajustes: aba A sua IA",
  "ajustes: aba Geral",
  "ajustes: aba Ligações",
  "ajustes: aba Conta",
];
const DE_QUEM_RESPONDE = [
  "quem responde: ligar",
  "quem responde: marcar um assunto",
  "quem responde: um pedido pequeno",
  "quem responde: um pedido longo",
  "quem responde: um assunto marcado",
  "quem responde: usar a sugestão",
  "quem responde: a pessoa troca",
  "quem responde: foco no botão",
  "quem responde: sem pedido",
  // Logo depois, na mesma folha, o campo da pasta.
  ...["atelie-api", "Brain", "outra pasta", "recentes", "escrever o caminho", "brain e repos", "voltar aos botões"].map((n) => `pasta: ${n}`),
];
const DENTRO_DA_SESSAO = [
  "dentro da sessão: a CLI abriu",
  "dentro da sessão: pergunta antes",
  "dentro da sessão: só planeja",
  "dentro da sessão: segue sozinha",
  "dentro da sessão: foco: Pergunta antes",
  "dentro da sessão: foco: Ver só as falas",
  "dentro da sessão: foco: Desta sessão",
  "dentro da sessão: só as falas",
  "dentro da sessão: um pedido chega nas falas",
  "dentro da sessão: o pedido sai",
  "dentro da sessão: voltar ao terminal",
  "dentro da sessão: a folha Desta sessão",
  "dentro da sessão: o número chega",
  "dentro da sessão: fechar a folha",
];

describe("autoteste de geometria (E9)", () => {
  it("o roteiro cobre todas as telas e estados da 0.1, as quatro medidas e os dois temas", () => {
    const r = roteiroDoAutoteste();
    expect(r.janelas).toEqual([
      { largura: 1024, altura: 728 },
      { largura: 1264, altura: 728 },
    ]);
    expect(r.escalas).toEqual([1, 1.25]);
    expect(r.temas).toEqual(["claro", "escuro"]);
    expect(r.caras).toEqual(["hoje", "nova"]);
    for (const p of ["agora", "quadro", "mensagens", "notas", "agentes", "ajustes", "bancada", "nova-sessao", "para-continuar", "fora-da-main", "relatorio"]) expect(r.paginas).toContain(p);
    for (const e of ["abrindo", "trabalhando", "livre", "pediu-permissao", "terminou", "parada", "sem-resposta", "encerrada"]) expect(r.estados).toContain(e);
    for (const e of ["carregando", "vazio", "erro", "sem-permissao", "offline", "desatualizado"]) expect(r.estadosDaTela).toContain(e);
    expect(r.sessoesNaLista).toBe(300);
    expect(r.linhasNoTerminal).toBe(10_000);
  });

  it("roda no jsdom com a mão de ensaio e devolve o JSON com cada ação medida", async () => {
    const saida = await rodarAutoteste({ criarTerminal: criarHeadless, esperar: async () => {}, tema: "claro" });
    expect(saida.mao).toBe("ensaio");
    expect(saida.acoes.length).toBe(218);
    // As treze páginas, com a lateral no mínimo e no máximo.
    expect(saida.acoes.filter((a) => /^lateral de (200|420): /.test(a.nome))).toHaveLength(26);
    expect([saida, saida.caraNova].map((x) => x.arrastada.map((m) => m.escolhida))).toEqual([[200, 420], [200, 420]]);
    for (const nome of ["pagina: bancada", "entrar: senha errada", "sessão vencida: a faixa", "estado: pediu-permissao", "troca de sessão", "foco: Nova sessão", "lista: 300 sessões", "estado da tela: offline", "agora: sem rede, com o que já leu", "agora sem lista: vazio", "agora: uma por vez: Continuar", "agora: fechar o dia: o plano", "quadro: cartão: não sabe se gravou", "quadro sem lista: vazio", "mensagens: não sabe se gravou", "mensagens: abrir o fio", "mensagens sem lista: vazio", "versão ao-lado: baixando", "versão ao-fechar: origem recusada", "novidades: voltar", "relatório: a leitura acaba", "relatório: Semana", "relatório: arquivos que não abrem", "relatório: erro", "notas: o disco recusa", "notas: mudou dos dois lados"]) {
      expect(saida.acoes.map((a: { nome: string }) => a.nome)).toContain(nome);
    }
    expect(saida.lista300.linhasDesenhadas).toBeLessThan(60);
    expect(saida.terminal10k.linhas).toBe(10_000);
    expect(typeof saida.terminal10k.ms).toBe("number");
    expect(saida.maiorDeslocamento).toBe(0);
    // O mesmo roteiro inteiro com a cara nova, e os passos que só ela tem.
    const nova = saida.caraNova;
    const passos = (x: { acoes: { nome: string }[] }) => x.acoes.map((a) => a.nome);
    expect([saida.cara, nova.cara, nova.maiorDeslocamento]).toEqual(["hoje", "nova", 0]);
    const soNaNova = passos(nova).filter((n) => !passos(saida).includes(n));
    const daFatia = soNaNova.filter((n) => n.startsWith("feitos e rotinas: "));
    expect(daFatia).toHaveLength(24);
    for (const n of ["o registro chega", "desfazer", "refazer", "juntar pede o segundo clique", "o rascunho nasce", "ligar", "a folha abre"]) expect(daFatia).toContain(`feitos e rotinas: ${n}`);
    const responder = ["Aprovar: Folga", "Desfazer: Folga", "Recusar: Férias", "Desfazer: Férias", "Aceitar: ", "Desfazer: ", "a volta não chega", "o alto não anda", "ler de novo"].map((x) => `agora, responder: ${x}`);
    const doCartao = ["Desfazer, na sessão", "Levar para Fazendo", "Desfazer", "Levar para Feito, na sessão", "Desfazer o Feito, na sessão", "Levar para Feito", "Desfazer o Feito", "Levar para Feito, no fecho", "Desfazer, no fecho", "Ainda não, no fecho"].map((x) => `do cartão: ${x}`);
    const porCerebro = ["a ajudante abre", "a ajudante pergunta", "a que caiu espera", "a do Pessoal volta", "foco"].map((n) => `por cérebro: ${n}`);
    expect(soNaNova.filter((n) => n.startsWith("por cérebro: "))).toEqual(porCerebro);
    expect(soNaNova.filter((n) => !daFatia.includes(n) && !porCerebro.includes(n))).toEqual([...DA_AJUDA_E_DAS_ABAS, ...DE_QUEM_RESPONDE, ...DENTRO_DA_SESSAO, "agora: uma sessão termina", "agora: a lista inteira", "agora: uma sessão trabalha", "agora: uma sessão volta a perguntar", ...responder, ...doCartao, "mensagens: a aba Envios", "mensagens: de volta às Conversas"]);
    expect(passos(saida).filter((n) => !passos(nova).includes(n))).toEqual([]);
  }, 30_000);
});
