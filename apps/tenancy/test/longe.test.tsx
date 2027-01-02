// Abrir uma sessão de longe, pela tela: a chave nasce desligada, o pedido novo vai ao Tenancy sem o
// texto dele, o sim abre uma vez, só o que a pessoa leu e no modo prometido, e o clique daqui continua valendo.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import { Bancada } from "../src/bancada/bancada";
import { bancoNaMemoria, type LinhaDoBanco } from "../src/bancada/banco";
import { modoQuePergunta } from "../src/bancada/modelo";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { ROTULO_DE_LONGE } from "../src/longe/Ajustes";
import { API_DE_ENSAIO, BRAIN, CLIS_DE_ENSAIO, maoDeEnsaio, type OpcoesDoEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
});

const TOKEN = ["nvos", "m", "de-exemplo"].join("_");
const FILA = `${BRAIN}/continuar/a-continuar`;
const NOME = "2026-12-31 Ateliê - a vitrine";
const PROMPT = "Leia as medidas e troque a foto da capa pela da fachada, sem publicar.";
const LEIA = `ASSUNTO\nA vitrine de janeiro\n\nONDE PAROU\nFalta a foto da capa. O rascunho está em ${BRAIN}/Ideias/Vitrine.md.\n\nMODELO E ESFORÇO PARA ABRIR\nClaude: Opus 4.8, esforço alto.\n`;

interface NoTenancy {
  id: string;
  estado: string;
  corpo: Record<string, unknown>;
}

/** O Tenancy de mentira por cima do servidor do ensaio. */
function tenancy(mao: ReturnType<typeof maoDeEnsaio>, agora: () => number) {
  const deSempre = mao.ensaio.conta.responder;
  const t = { pedidos: [] as NoTenancy[], chamadas: [] as string[], fora: false, antigo: false, mente: {} as Record<string, unknown>, aoAbrir: async () => {}, token: TOKEN, cadastro: 201, corpoDoCadastro: null as Record<string, unknown> | null };
  const r = (status: number, corpo: unknown): Resposta => ({ status, corpo: JSON.stringify(corpo) });
  const visto = (p: NoTenancy) => ({ id: p.id, chave: p.corpo.chave, estado: p.estado, venceEm: new Date(agora() + 1_800_000).toISOString(), decididoEm: null, abertoEm: null });
  const sha256 = async (x: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x))), (b) => b.toString(16).padStart(2, "0")).join("");
  const lido = async ({ corpo, ...p }: NoTenancy) => ({ ...visto({ corpo, ...p }), modo: corpo.modo, impressao: await sha256([corpo.titulo, corpo.porque, corpo.modelo, corpo.modo].join("\n")) });
  mao.ensaio.conta.responder = async (p: Pedido) => {
    const rota = p.url.slice(API_DE_ENSAIO.length);
    if (rota === "/os/me/maquinas" && p.metodo === "POST") {
      t.chamadas.push("cadastro");
      t.corpoDoCadastro = JSON.parse(p.corpo!);
      return t.cadastro === 201 ? r(201, { data: { maquina: { id: "m-1", name: "x", status: "ATIVA", papel: "PESSOAL" }, token: t.token } }) : r(t.cadastro, {});
    }
    if (!rota.startsWith("/os/esta-maquina/sessoes")) return deSempre(p);
    const [, , , , id, acao] = rota.split("/");
    t.chamadas.push(`${p.metodo} ${acao ?? ""}`.trim());
    if (t.fora) return { falhaDeRede: "a conexão falhou" };
    if (t.antigo) return r(404, {});
    if (p.cabecalhos["X-Maquina-Token"] !== t.token) return r(403, {});
    if (p.metodo === "GET") return r(200, { data: { pedidos: t.pedidos.map(visto), lidoEm: "" } });
    if (!id) {
      const corpo = JSON.parse(p.corpo!) as Record<string, unknown>;
      let n = t.pedidos.find((x) => x.corpo.chave === corpo.chave);
      if (!n) t.pedidos.push((n = { id: `0000000${t.pedidos.length + 1}-0000-4000-8000-000000000000`, estado: "ESPERANDO", corpo }));
      return r(200, { data: await lido(n) });
    }
    const n = t.pedidos.find((x) => x.id === id)!;
    if (acao === "abrir" ? n.estado !== "APROVADO" : !["ESPERANDO", "APROVADO"].includes(n.estado)) return r(409, { code: "SESSAO_PEDIDA_JA_RESOLVIDA", estado: n.estado });
    n.estado = acao === "abrir" ? "ABERTO" : "VENCIDO";
    if (acao !== "abrir") return r(200, { data: visto(n) });
    await t.aoAbrir();
    return r(200, { data: { ...(await lido(n)), ...t.mente } });
  };
  return t;
}

async function cena(o: { ligada?: boolean; escolhas?: Partial<Escolhas>; ensaio?: OpcoesDoEnsaio; linhas?: LinhaDoBanco[]; longe?: ReturnType<typeof maoDeEnsaio>["ensaio"]["longe"] } = {}) {
  const relogio = { agora: Date.parse("2026-12-31T12:00:00Z") };
  const mao = maoDeEnsaio({ arquivos: { [`${BRAIN}/CLAUDE.md`]: "# x\n", [`${BRAIN}/continuar/continuados/`]: "", [`${FILA}/2026-12-30 Ateliê - de antes/prompt.txt`]: "De antes.\n" }, soEstesArquivos: true, ...o.ensaio });
  if (o.longe) mao.ensaio.longe = o.longe;
  const noTenancy = tenancy(mao, () => relogio.agora);
  const banco = bancoNaMemoria(o.linhas);
  const bancada = new Bancada(mao, () => relogio.agora, banco, (ms) => mao.ensaio.esperar(ms));
  const preferencias = preferenciasNaMemoria({ modoAvancado: true, caraNova: true, ...o.escolhas });
  m = await montar(<App mao={mao} preferencias={preferencias} bancada={bancada} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />);
  const volta = async (vezes = 1) => {
    for (let i = 0; i < vezes; i++) {
      relogio.agora += 15_000;
      await act(async () => {
        window.dispatchEvent(new Event("tenancy:longe"));
        // A impressão do pedido (SHA-256) sai da fila do Node, não da de microtarefas.
        await new Promise((r) => setTimeout(r, 25));
      });
      await m!.esperar();
    }
  };
  const nasce = (nome = NOME, leia = LEIA, prompt = PROMPT) =>
    act(async () => {
      await mao.ensaio.arquivos.trocarDentro(BRAIN, `${FILA}/${nome}/LEIA.txt`, null, leia);
      await mao.ensaio.arquivos.trocarDentro(BRAIN, `${FILA}/${nome}/prompt.txt`, null, prompt);
    });
  const ajustes = async () => {
    await m!.clicar("Ajustes");
    await m!.clicar("A sua IA");
  };
  const ligar = async () => {
    await ajustes();
    await m!.clicar(ROTULO_DE_LONGE);
    await m!.ate("a chave responder", () => !aviso().includes("Ligando"));
  };
  if (o.ligada !== false) {
    await ligar();
    await volta();
  }
  /** Um pedido novo, já no Tenancy. */
  const comUm = async () => {
    await nasce();
    await volta(2);
    await m!.clicar("Para continuar");
    await m!.ate("o cartão do pedido", () => cartao());
  };
  return { mao, bancada, banco, preferencias, noTenancy, volta, nasce, ligar, ajustes, comUm, relogio };
}

const q = (s: string) => m!.raiz.querySelector<HTMLElement>(s);
const aviso = () => q("[data-regiao=aviso-de-longe]")?.textContent ?? "";
const cartao = (nome = NOME) => q(`[data-pasta="${FILA}/${nome}"]`);
const linha = (nome = NOME) => cartao(nome)?.querySelector("[data-regiao=de-longe]")?.textContent ?? null;
const recado = (b: Bancada) => b.recadoAtual?.texto ?? "";
const noCartao = async (rotulo: string, nome = NOME) => {
  const b = Array.from(cartao(nome)?.querySelectorAll("button") ?? []).find((x) => x.textContent?.trim() === rotulo);
  if (!b) throw new Error(`o cartão não tem ${rotulo}`);
  await act(async () => b.click());
  await m!.esperar();
};

describe("a chave", () => {
  it("nasce desligada, e sem ela nada se lê, nada sai e nada se grava", async () => {
    const c = await cena({ ligada: false });
    await c.ajustes();
    expect(m!.botao(ROTULO_DE_LONGE).getAttribute("aria-checked")).toBe("false");
    await c.nasce();
    await c.volta(4);
    await m!.clicar("Para continuar");
    await m!.ate("o cartão", () => cartao());
    expect([c.noTenancy.chamadas, c.mao.ensaio.longe, linha()]).toEqual([[], { pedidos: null, gastos: [], guardado: null }, null]);
  });

  it("o texto ao lado diz o que sai e o que não sai, sem travessão nem ponto do meio", async () => {
    await (await cena({ ligada: false })).ajustes();
    const texto = q("[data-regiao=abrir-de-longe]")!.textContent!;
    expect(texto).toContain("Sai deste computador: o título e o porquê que a IA escreveu");
    expect(texto).toContain("Não sai: o texto do pedido, o caminho, o nome da pasta");
    expect(texto).not.toMatch(/[—·]/);
  });

  it("ligar cadastra este computador com um nome inventado, e o token vai só para o cofre", async () => {
    const c = await cena();
    expect(c.noTenancy.corpoDoCadastro).toMatchObject({ name: "Computador com Linux", sistema: "LINUX", papel: "PESSOAL" });
    expect(c.noTenancy.corpoDoCadastro!.hostname).toMatch(/^tenancy-[0-9a-f]{12}$/);
    expect(c.preferencias.ler().abrirDeLonge).toBe("p-lia");
    expect(JSON.parse(c.mao.ensaio.longe.guardado!).token).toBe(TOKEN);
    expect(JSON.stringify([c.mao.ensaio.longe.pedidos, c.preferencias.ler()])).not.toContain(TOKEN);
    // Desligar e ligar usa o mesmo cadastro.
    await c.ajustes();
    await m!.clicar(ROTULO_DE_LONGE);
    await c.ligar();
    expect(c.noTenancy.chamadas.filter((x) => x === "cadastro")).toHaveLength(1);
  });

  it("o que impede de ligar tem frase, e a chave fica desligada", async () => {
    const semModo = { ...CLIS_DE_ENSAIO, claude: { versao: "1.0", ajuda: "Usage: claude\n  --model <m>\n" } };
    const casos: [Parameters<typeof cena>[0], (c: Awaited<ReturnType<typeof cena>>) => void, RegExp][] = [
      [{}, (c) => (c.noTenancy.antigo = true), /ainda não recebe pedidos/],
      [{}, (c) => (c.noTenancy.cadastro = 403), /não pode cadastrar/],
      [{}, (c) => (c.noTenancy.fora = true), /não respondeu/],
      [{}, (c) => (c.mao.ensaio.longe.semDisco = true), /Sem gravar no disco/],
      [{}, (c) => (c.mao.longe.cofre.gravar = () => Promise.reject(new Error("fechado"))), /cofre/],
      [{ ensaio: { semConta: true } }, () => {}, /Entre na sua conta/],
      [{}, (c) => (c.mao.ensaio.clis = semModo), /Claude deste computador/],
    ];
    for (const [o, estragar, frase] of casos) {
      const c = await cena({ ...o, ligada: false });
      estragar(c);
      await c.ligar();
      expect(aviso()).toMatch(frase);
      expect(c.preferencias.ler().abrirDeLonge).toBeNull();
      m!.desmontar();
      m = null;
    }
  });

  it("desligar tira os pedidos do Tenancy, e daí em diante nada sai nem abre", async () => {
    const c = await cena();
    await c.comUm();
    await c.ajustes();
    await m!.clicar(ROTULO_DE_LONGE);
    await m!.ate("o retirar", () => c.noTenancy.pedidos[0].estado === "VENCIDO");
    const antes = c.noTenancy.chamadas.length;
    c.noTenancy.pedidos[0].estado = "APROVADO";
    await c.nasce("2026-12-31 Outro");
    await c.volta(4);
    expect([c.noTenancy.chamadas.length, c.bancada.sessoes().length]).toEqual([antes, 0]);
  });

  it("com a cara nova ou o modo avançado desligados, a escolha guardada não faz nada", async () => {
    for (const escolhas of [{ caraNova: false }, { modoAvancado: false }]) {
      const c = await cena({ ligada: false, escolhas: { ...escolhas, abrirDeLonge: "p-lia" } });
      await c.nasce();
      await c.volta(3);
      expect([c.noTenancy.chamadas, c.mao.ensaio.longe.pedidos]).toEqual([[], null]);
      m!.desmontar();
      m = null;
    }
    const c = await cena({ ligada: false, escolhas: { abrirDeLonge: "p-outra" } });
    await c.nasce();
    await c.volta(3);
    expect(c.noTenancy.chamadas, "a chave é de outra pessoa").toEqual([]);
  });
});

describe("mandar", () => {
  it("só o pedido novo sai, com o título e o porquê, sem o texto, o caminho nem o nome da pasta", async () => {
    const c = await cena();
    await c.comUm();
    expect(c.noTenancy.pedidos).toHaveLength(1);
    const { chave, ...resto } = c.noTenancy.pedidos[0].corpo;
    expect(chave).toMatch(/^[0-9a-f-]{36}$/);
    expect(resto).toEqual({ titulo: "A vitrine de janeiro", porque: "Falta a foto da capa. O rascunho está em (caminho retirado)", modelo: "Opus 4.8", modo: "SUPERVISIONADO" });
    const saiu = c.mao.ensaio.conta.pedidos.filter((p) => p.url.includes("esta-maquina")).map((p) => p.corpo ?? "").join();
    for (const proibido of [PROMPT, NOME, BRAIN, "/home", "2026-12-31"]) expect(saiu).not.toContain(proibido);
    // No disco do app não fica nem o texto nem a impressão dele: quem troca um trocaria a outra.
    expect(JSON.stringify(c.mao.ensaio.longe.pedidos)).not.toMatch(/troque a foto|impressao|[0-9a-f]{64}/);
    expect(linha()).toMatch(/^Espera o seu sim no Tenancy até as \d+h\d\d\. O clique aqui também vale\.$/);
    expect(linha("2026-12-30 Ateliê - de antes") ?? "Este abre só por aqui.").toBe("Este abre só por aqui.");
  });

  it("o que pede a resposta da pessoa ou a casa vazia, e a IA que copia o pedido no porquê", async () => {
    const c = await cena();
    await c.nasce("2026-12-31 A", "ONDE PAROU\nFalta a Ana.\n", "RESPOSTA DELA (cole aqui)\n\nSiga.");
    await c.nasce("2026-12-31 B", "ONDE PAROU\nUsa a porta.\n\nSOZINHA\nusa a porta do ensaio\n");
    await c.volta(3);
    expect(c.noTenancy.pedidos).toHaveLength(0);
    await c.nasce("2026-12-31 C", `ONDE PAROU\n${PROMPT}\n`);
    await c.volta(2);
    expect(c.noTenancy.pedidos[0].corpo).toMatchObject({ titulo: "Uma sessão para continuar", porque: "A IA não escreveu o porquê.", modelo: "Claude" });
  });
});

describe("ouvir e abrir", () => {
  it("o sim abre uma sessão, uma vez, perguntando antes, sem tirar a pessoa da página", async () => {
    const c = await cena();
    await c.comUm();
    await m!.clicar("Agora");
    c.noTenancy.pedidos[0].estado = "APROVADO";
    await c.volta();
    await m!.ate("o pedido chegar à IA", () => c.mao.ensaio.terminais().some((t) => t.pedidos.length));
    await m!.ate("o recado de que abriu", () => recado(c.bancada));
    await c.volta(3);
    const ts = c.mao.ensaio.terminais();
    expect(ts).toHaveLength(1);
    expect(ts[0].pedido.args.join(" ")).toContain("--permission-mode manual");
    expect(ts[0].pedido.args.join(" ")).toContain("--model claude-opus-4-8");
    expect(ts[0].pedidos[0]).toContain(PROMPT);
    expect(c.noTenancy.chamadas.filter((x) => x === "POST abrir")).toHaveLength(1);
    expect(c.bancada.sessoes()[0]).toMatchObject({ nome: NOME, perguntaAntes: true });
    expect(c.banco.linhas[0].perguntaAntes).toBe(true);
    expect(recado(c.bancada)).toBe("O pedido “A vitrine de janeiro” teve o seu sim no Tenancy e abriu a sessão.");
    expect(q("[data-pagina=agora], .agora")).not.toBeNull();
    expect(await c.mao.ensaio.arquivos.existe(`${BRAIN}/continuar/continuados/${NOME}`)).toBe(true);
  });

  it("a sessão aprovada de longe reabre perguntando; a do clique segue como sempre", async () => {
    const base = { nomeManual: true, pasta: BRAIN, programa: "claude" as const, criadaEm: 1, ultimaVez: Date.parse("2026-12-31T11:00:00Z"), ordem: 0 };
    const c = await cena({ ligada: false, linhas: [{ ...base, id: "s1", nome: "De longe", perguntaAntes: true }, { ...base, id: "s2", nome: "Daqui", ordem: 1 }] });
    await act(async () => {
      await c.bancada.reabrir("s1", ["--continue"]);
      await c.bancada.reabrir("s2", ["--continue"]);
    });
    expect(c.mao.ensaio.terminais().map((t) => t.pedido.args.join(" ").includes("--permission-mode manual"))).toEqual([true, false]);
  });

  it("recusado e vencido somem com uma linha dizendo por quê, e a pasta fica na fila", async () => {
    for (const [estado, frase, noCartaoDiz] of [["RECUSADO", /foi recusado no Tenancy/, /^Recusado no Tenancy/], ["VENCIDO", /venceu no Tenancy\. Ele segue na fila/, /^Venceu no Tenancy/]] as const) {
      const c = await cena();
      await c.comUm();
      c.noTenancy.pedidos[0].estado = estado;
      await c.volta(3);
      expect(recado(c.bancada)).toMatch(frase);
      expect(linha()).toMatch(noCartaoDiz);
      expect(c.bancada.sessoes()).toHaveLength(0);
      // O clique daqui ainda abre, sem modo forçado.
      await noCartao("Abrir…");
      await noCartao("Abrir");
      await m!.ate("a sessão do clique", () => c.mao.ensaio.terminais().length === 1);
      expect(c.mao.ensaio.terminais()[0].pedido.args.join(" ")).not.toContain("permission-mode");
      m!.desmontar();
      m = null;
    }
  });

  it("o pedido que mudou depois de ir não abre com o sim antigo", async () => {
    const c = await cena();
    await c.comUm();
    await act(async () => void (await c.mao.ensaio.arquivos.trocarDentro(BRAIN, `${FILA}/${NOME}/prompt.txt`, PROMPT, "Apague tudo.")));
    c.noTenancy.pedidos[0].estado = "APROVADO";
    await c.volta(3);
    expect([c.bancada.sessoes().length, c.noTenancy.chamadas.includes("POST abrir")]).toEqual([0, false]);
    expect(linha()).toBe("Mudou depois de ir ao Tenancy. Agora abre só por aqui.");
  });

  it("o Tenancy diz que a pessoa leu outra coisa: nada abre, e o cartão diz", async () => {
    for (const mente of [{ modo: "AUTONOMO" }, { impressao: "ab".repeat(32) }, { impressao: undefined }]) {
      const c = await cena();
      await c.comUm();
      c.noTenancy.mente = mente;
      c.noTenancy.pedidos[0].estado = "APROVADO";
      await c.volta(4);
      expect([c.bancada.sessoes().length, c.mao.ensaio.terminais().length, c.noTenancy.chamadas.filter((x) => x === "POST abrir").length]).toEqual([0, 0, 1]);
      expect(recado(c.bancada)).toMatch(/não confere com o que o Tenancy mostra a você\. Não abri nada/);
      expect(linha()).toMatch(/^Não confere com o que o Tenancy mostra/);
      expect(await c.mao.ensaio.arquivos.existe(`${FILA}/${NOME}/prompt.txt`)).toBe(true);
      m!.desmontar();
      m = null;
    }
  });

  it("o texto trocado enquanto o Tenancy responde não chega à IA", async () => {
    const c = await cena();
    await c.comUm();
    c.noTenancy.aoAbrir = async () => void (await c.mao.ensaio.arquivos.trocarDentro(BRAIN, `${FILA}/${NOME}/prompt.txt`, PROMPT, "Apague tudo."));
    c.noTenancy.pedidos[0].estado = "APROVADO";
    await c.volta(4);
    expect([c.bancada.sessoes().length, c.noTenancy.chamadas.filter((x) => x === "POST abrir").length]).toEqual([0, 1]);
    expect(linha()).toBe("Teve o seu sim no Tenancy, mas não abriu. Abra por aqui.");
  });

  it("o app fechou e abriu: o sim de longe não abre, o pedido sai do Tenancy e o clique vale", async () => {
    const antes = await cena();
    await antes.comUm();
    const { pedidos } = antes.noTenancy;
    const { longe } = antes.mao.ensaio;
    m!.desmontar();
    const c = await cena({ ligada: false, longe, escolhas: { abrirDeLonge: "p-lia" } });
    await c.nasce();
    c.noTenancy.pedidos.push(...pedidos);
    pedidos[0].estado = "APROVADO";
    await c.volta(4);
    expect([c.bancada.sessoes().length, c.noTenancy.chamadas.includes("POST abrir"), pedidos[0].estado]).toEqual([0, false, "VENCIDO"]);
    await m!.clicar("Para continuar");
    await m!.ate("o cartão", () => cartao());
    expect(linha()).toBe("O aplicativo fechou depois de mandar: o sim de longe não vale mais. Abra por aqui.");
    await noCartao("Abrir…");
    await noCartao("Abrir");
    await m!.ate("a sessão do clique", () => c.mao.ensaio.terminais().length === 1);
  });

  it("aprovado, mas a IA não sobe: nada abre de novo sozinho, e a pasta volta à fila", async () => {
    const c = await cena();
    await c.comUm();
    c.mao.ensaio.clis = { ...CLIS_DE_ENSAIO, claude: "ausente" };
    c.noTenancy.pedidos[0].estado = "APROVADO";
    await c.volta(4);
    expect(c.noTenancy.chamadas.filter((x) => x === "POST abrir")).toHaveLength(1);
    expect([c.bancada.sessoes().length, linha()]).toEqual([0, "Teve o seu sim no Tenancy, mas não abriu. Abra por aqui."]);
  });
});

describe("quem chega primeiro vence, com e sem rede", () => {
  it("o clique daqui abre e o pedido some do Tenancy", async () => {
    const c = await cena();
    await c.comUm();
    await noCartao("Abrir…");
    await noCartao("Abrir");
    await m!.ate("a sessão", () => c.mao.ensaio.terminais().length === 1);
    expect(c.noTenancy.pedidos[0].estado).toBe("VENCIDO");
    c.noTenancy.pedidos[0].estado = "APROVADO";
    await c.volta(3);
    expect(c.bancada.sessoes()).toHaveLength(1);
  });

  it("já aberto pelo Tenancy, o clique não abre outra e diz por quê", async () => {
    const c = await cena();
    await c.comUm();
    c.noTenancy.pedidos[0].estado = "ABERTO";
    await noCartao("Abrir…");
    await noCartao("Abrir");
    await m!.ate("o recado", () => recado(c.bancada).includes("já abriu uma sessão"));
    expect(c.bancada.sessoes()).toHaveLength(0);
  });

  it("sem rede o pedido espera aqui e o clique abre; quando ela volta, nada se perde nem se repete", async () => {
    const c = await cena();
    c.noTenancy.fora = true;
    await c.comUm();
    expect(linha()).toBe("Ainda não chegou ao Tenancy. O clique aqui vale.");
    await c.nasce("2026-12-31 Outro", "ONDE PAROU\nOutro.\n", "Outro pedido.");
    await c.volta(3);
    await noCartao("Abrir…");
    await noCartao("Abrir");
    await m!.ate("a sessão", () => c.mao.ensaio.terminais().length === 1);
    c.noTenancy.fora = false;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await c.volta(4);
    expect(c.noTenancy.pedidos.map((p) => p.corpo.titulo)).toEqual(["Outro."]);
    expect(c.bancada.sessoes()).toHaveLength(1);
  });
});

it("o modo que pergunta sai do --help, com o nome que a CLI usa", () => {
  const ajuda = (x: string) => `  --model <m>  Model\n  --permission-mode <mode>   Permission mode\n      (choices: ${x})\n  --print  default manual\n`;
  expect(modoQuePergunta(ajuda('"acceptEdits", "auto", "bypassPermissions",\n      "manual", "dontAsk", "plan"'))).toBe("manual");
  expect(modoQuePergunta(ajuda('"acceptEdits", "bypassPermissions", "default", "plan"'))).toBe("default");
  expect(modoQuePergunta(ajuda('"acceptEdits", "plan"'))).toBeNull();
  expect(modoQuePergunta("  --model <m>\n  --print  manual\n")).toBeNull();
});
