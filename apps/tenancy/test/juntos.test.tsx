// O que só existe com as partes juntas: a sessão de um cartão que cai e volta sozinha, a
// sugestão de quem responde ao lado do Começar, e tudo isso gravado com a cara nova desligada.
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Pedido, Resposta } from "@novasce/tenancy";
import { App } from "../src/App";
import type { Elo } from "../src/agora/elos";
import { Bancada } from "../src/bancada/bancada";
import { bancoNaMemoria, type LinhaDoBanco } from "../src/bancada/banco";
import { preferenciasNaMemoria, type Escolhas } from "../src/casca/preferencias";
import { API_DE_ENSAIO, BRAIN, maoDeEnsaio, servidorDeEnsaio } from "../src/mao/ensaio";
import { criarHeadless, montar, type Montado } from "./montar";

const AGORA = Date.parse("2026-12-31T22:00:00-03:00");
const EU = JSON.parse((servidorDeEnsaio({ metodo: "GET", url: `${API_DE_ENSAIO}/auth/me`, cabecalhos: {} }) as { corpo: string }).corpo).data as { id: string; linhas: { linha?: unknown }[] };
let m: Montado | null = null;
afterEach(() => {
  m?.desmontar();
  m = null;
  localStorage.clear();
});

const ok = (data: unknown): Resposta => ({ status: 200, corpo: JSON.stringify({ data, message: "ok" }) });
const CAIDA: LinhaDoBanco = { id: "s1", nome: "Foto da vitrine", nomeManual: true, pasta: BRAIN, programa: "claude", criadaEm: AGORA - 3_600_000, ultimaVez: AGORA - 240_000, ordem: 0, aberta: true };
const ELO: Elo = { sessao: "s1", criadaEm: CAIDA.criadaEm, cartao: "a", pessoa: EU.id, fase: "aberta" };
/** Tudo o que as quatro partes deixam a pessoa ligar, ligado. */
const TUDO: Partial<Escolhas> = { modoAvancado: true, caraNova: true, iaEscolhe: true, porCerebro: { [BRAIN]: { ajudante: "pergunta", caiu: "continua" } } };

async function cena(o: { escolhas?: Partial<Escolhas>; banco?: LinhaDoBanco[]; elos?: Elo[] } = {}) {
  const mao = maoDeEnsaio();
  const cartao = { id: "a", title: "Foto da vitrine", kind: "TAREFA", status: "FAZENDO", archived: false, sourceKey: null, dueAt: null, assigneeId: EU.id, productId: null, product: null, customer: null, assignee: { id: EU.id, name: "Lia Pereira" }, updatedAt: "2026-12-31T20:00:00.000Z" };
  mao.ensaio.conta.responder = (p: Pedido): Resposta => {
    const [rota, query = ""] = p.url.slice(API_DE_ENSAIO.length).split("?");
    if (rota === "/tasks") return ok(query.includes("assigneeId=") ? [cartao] : []);
    return rota === "/tasks/a" ? ok(cartao) : servidorDeEnsaio(p, AGORA);
  };
  const bancada = new Bancada(mao, () => AGORA, bancoNaMemoria(o.banco), async () => {});
  let elos: unknown = o.elos ?? null;
  const preferencias = preferenciasNaMemoria({ ...TUDO, ...o.escolhas });
  m = await montar(
    <App mao={mao} bancada={bancada} preferencias={preferencias} guardaDosElos={{ ler: () => elos, gravar: (e) => void (elos = structuredClone(e)) }} criarTerminal={criarHeadless} semRelogio abrirJanelaDosAgentes={async () => {}} />,
  );
  await m.esperar();
  const gravou = () => mao.ensaio.conta.pedidos.filter((p) => p.metodo !== "GET" && !p.url.endsWith("/auth/login")).map((p) => `${p.metodo} ${p.url.slice(API_DE_ENSAIO.length)}`);
  const pediu = () => mao.ensaio.conta.pedidos.map((p) => `${p.metodo} ${p.url.slice(API_DE_ENSAIO.length)}`);
  return { mao, bancada, gravou, pediu, fases: () => ((elos ?? []) as Elo[]).map((e) => e.fase) };
}

const noPe = () => m!.raiz.querySelector(".pe-da-janela")?.textContent ?? "";

describe("a sessão de um cartão que cai", () => {
  it("volta sozinha pela escolha gravada, sem perguntar nem gravar; a pergunta vem quando ela fecha de verdade", async () => {
    const c = await cena({ banco: [CAIDA], elos: [ELO] });
    expect(c.bancada.sessoes().map((s) => s.terminal !== null)).toEqual([true]);
    expect([c.fases(), c.gravou()]).toEqual([["aberta"], []]);
    await m!.clicar("Sessões");
    expect(noPe()).not.toContain("Feito");
    await act(async () => void (await c.bancada.encerrar(["s1"])));
    await m!.esperar();
    expect(c.fases()).toEqual(["acabou"]);
    expect(noPe()).toContain("O cartão vai para Feito?");
    expect(c.gravou()).toEqual([]);
  });

  it("sem a escolha gravada, espera o clique, e esperar não é ter terminado", async () => {
    const c = await cena({ banco: [CAIDA], elos: [ELO], escolhas: { porCerebro: {} } });
    expect(c.bancada.sessoes().map((s) => [s.terminal, s.pendencia?.tipo])).toEqual([[null, "retomar"]]);
    expect([c.fases(), c.gravou()]).toEqual([["aberta"], []]);
    await m!.clicar("Sessões");
    expect(noPe()).not.toContain("Feito");
  });
});

describe("com a cara nova desligada", () => {
  it("tudo o que as partes guardaram não abre, não lê e não mostra nada", async () => {
    const visto = async (guardado: boolean) => {
      const c = await cena({
        banco: [CAIDA],
        elos: guardado ? [{ ...ELO, fase: "acabou" }] : [],
        escolhas: { caraNova: false, ...(guardado ? {} : { iaEscolhe: false, porCerebro: {} }) },
      });
      expect(c.mao.ensaio.terminais()).toEqual([]);
      const telas: string[] = [];
      for (const nome of ["Agora", "Quadro", "Sessões", "Nova sessão", "Ajustes"]) {
        await m!.clicar(nome);
        telas.push(m!.raiz.innerHTML);
      }
      const r = { telas, pediu: c.pediu(), gravou: c.gravou() };
      m!.desmontar();
      m = null;
      return r;
    };
    const [limpo, guardado] = [await visto(false), await visto(true)];
    expect(guardado).toEqual(limpo);
    expect(guardado.gravou).toEqual([]);
  });
});
